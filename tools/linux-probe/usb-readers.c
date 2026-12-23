/* Runs the box's readers beside SDL (box/sdlbox) against made-up USB
   devices, for the sanitizers. The linker hands the readers' system calls to
   this file: a made-up sysfs lists the devices, a made-up usbfs carries their
   transfers, and the clock moves as this file moves it. The devices answer as
   the real ones do, or cut short, with other bytes, with errors, late or not
   at all. They leave and come back, and one system call of a run can fail.

   The made-up kernel also checks the readers: a transfer handed over twice,
   two transfers over the same bytes, a buffer larger than the reader has, a
   byte read past what a transfer brought, and a file left open.

   readers-check.sh builds and runs it. Its arguments are a seed, the number of
   episodes, and how many more threads update SDL at the same time. */
#define _GNU_SOURCE
#include "sdlbox.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/usbdevice_fs.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#if __has_include(<sanitizer/asan_interface.h>) && defined(__SANITIZE_ADDRESS__)
#include <sanitizer/asan_interface.h>
#else
#define ASAN_POISON_MEMORY_REGION(p, n) ((void)(p), (void)(n))
#define ASAN_UNPOISON_MEMORY_REGION(p, n) ((void)(p), (void)(n))
#endif

#include "SDL_dji_duml.h"
#include "SDL_hidapi_konami_p3io_proto.h"
#include "SDL_hidapi_konami_p4io_proto.h"
#include "SDL_hidapi_tacx_proto.h"

bool SDL_Init(uint32_t flags);
void SDL_Quit(void);
void SDL_UpdateJoysticks(void);
SDL_JoystickID *SDL_GetJoysticks(int *count);
SDL_Joystick *SDL_OpenJoystick(SDL_JoystickID id);
void SDL_CloseJoystick(SDL_Joystick *joystick);
const char *SDL_GetJoystickPathForID(SDL_JoystickID id);
const char *SDL_GetError(void);

static unsigned long long rng = 1;
static pthread_mutex_t kernel = PTHREAD_RECURSIVE_MUTEX_INITIALIZER_NP;
static unsigned rnd(unsigned n)
{
    unsigned long long r = __atomic_load_n(&rng, __ATOMIC_RELAXED);
    r ^= r << 13;
    r ^= r >> 7;
    r ^= r << 17;
    __atomic_store_n(&rng, r, __ATOMIC_RELAXED);
    return n ? (unsigned)((r >> 11) % n) : 0;
}
static bool chance(unsigned per_mille) { return rnd(1000) < per_mille; }

static void fail(const char *what)
{
    fprintf(stderr, "FAILED: %s\n", what);
    abort();
}

/* ---- one call of a run fails ---- */

static long calls, fail_at;
static bool fails(int error)
{
    if (__atomic_add_fetch(&calls, 1, __ATOMIC_RELAXED) != fail_at)
        return false;
    errno = error;
    return true;
}

/* ---- the clock ---- */

static uint64_t now_ns = 1000000000ULL;
int __wrap_clock_gettime(clockid_t id, struct timespec *t)
{
    (void)id;
    uint64_t n = __atomic_load_n(&now_ns, __ATOMIC_RELAXED);
    t->tv_sec = (time_t)(n / 1000000000ULL);
    t->tv_nsec = (long)(n % 1000000000ULL);
    return 0;
}
int __wrap_nanosleep(const struct timespec *t, struct timespec *left)
{
    (void)left;
    __atomic_add_fetch(&now_ns, (uint64_t)t->tv_sec * 1000000000ULL + (uint64_t)t->tv_nsec, __ATOMIC_RELAXED);
    return 0;
}

/* ---- the devices ---- */

enum kind { BOARD, GUN, P3, P4, DX1, PANEL, TRAINER, CAMERA, REMOTE };
struct endpoint { uint8_t address, attributes; int packet; };
struct device
{
    const char *folder;
    enum kind kind;
    int vendor, product, interface, class, subclass, most; /* MOST is the longest buffer its reader has */
    struct endpoint endpoints[4];

    bool there;
    int fd, open;
    int odd;             /* 0, or a way in which its description is wrong */
    struct urb { struct usbdevfs_urb *urb; bool done; } urbs[48];
    int count;
    uint8_t queue[4096]; /* what a request brought, waiting for a read */
    int queued;
    uint8_t queue_from;
    uint8_t sequence;
};

static struct device devices[] = {
    { "1-1", BOARD, 0x0B9A, 0x0910, 0, 0, 0, 512, { { 0x01, 2, 64 }, { 0x82, 2, 64 } } },
    { "1-2", BOARD, 0x0B9A, 0x0900, 0, 0, 0, 512, { { 0x01, 2, 512 }, { 0x82, 2, 512 } } },
    { "1-3", GUN, 0x0B9A, 0x016A, 0, 0xFF, 0, 64, { { 0x81, 3, 8 } } },
    { "1-4", P3, 0x1CCF, 0x8008, 0, 0xFF, 0, 1024, { { 0x02, 2, 64 }, { 0x81, 2, 64 }, { 0x83, 3, 16 } } },
    { "2-1", P4, 0x1CCF, 0x8010, 0, 0xFF, 0, 1024, { { 0x02, 2, 64 }, { 0x81, 2, 64 }, { 0x83, 3, 16 } } },
    { "2-1.1", DX1, 0x1603, 0x0002, 1, 0xFF, 0, 16, { { 0x82, 3, 16 }, { 0x02, 3, 16 } } },
    { "2-1.2", PANEL, 0x068E, 0x00F0, 0, 0xFF, 0, 8, { { 0x81, 3, 8 } } },
    { "2-1.3", TRAINER, 0x3561, 0x1932, 0, 0xFF, 0, 64, { { 0x82, 2, 64 }, { 0x02, 2, 64 } } },
    { "2-1.4", CAMERA, 0x131D, 0x0150, 0, 0xFF, 0, 16384, { { 0x82, 2, 64 }, { 0x02, 2, 64 } } },
    { "2-2", CAMERA, 0x131D, 0x0155, 0, 0xFF, 0, 16384, { { 0x82, 2, 64 }, { 0x02, 2, 64 } } },
    { "2-3", REMOTE, 0x2CA3, 0x1023, 3, 0xFF, 0x43, 1024, { { 0x02, 2, 512 }, { 0x83, 2, 512 } } },
};
#define DEVICES (int)(sizeof devices / sizeof *devices)

static unsigned wrong, errors; /* per mille of transfers with other bytes, and with an error */
static int watch_in[8], watches;
static struct { long urbs, reads, bytes, joysticks, opened, left, outs, called_back, failed_calls; } did;

static void put(uint8_t *b, unsigned v) { b[0] = (uint8_t)v; b[1] = (uint8_t)(v >> 8); }

static struct device *of_fd(int fd)
{
    for (int i = 0; i < DEVICES; i++)
        if (devices[i].open && devices[i].fd == fd)
            return &devices[i];
    return NULL;
}

/* Sends what a request brings */
static void queue(struct device *d, uint8_t from, const uint8_t *data, int n)
{
    if (d->queued + n > (int)sizeof d->queue)
        d->queued = 0;
    memcpy(d->queue + d->queued, data, (size_t)n);
    d->queued += n;
    d->queue_from = from;
}

/* The device takes an output */
static void take_output(struct device *d, const uint8_t *data, int n)
{
    uint8_t a[1024];
    did.outs++;
    volatile uint8_t sum = 0;
    for (int i = 0; i < n; i++)
        sum = (uint8_t)(sum + data[i]);
    if (chance(20))
        return; /* no answer */
    if (d->kind == BOARD && n == 6 && data[0] == 0x10) {
        int length = data[4] | data[5] << 8, reg = data[2] | data[3] << 8;
        if (length > (int)sizeof a)
            fail("a read of more than the board has");
        for (int i = 0; i < length; i++)
            a[i] = chance(100) ? (uint8_t)rnd(256) : 0;
        if (reg == 0x1800 && !chance(100))
            memcpy(a, "NBGI.;USIO01;Ver1.00;JPN,Multipurpose with PPG.", 47);
        queue(d, 0x82, a, length);
    } else if (d->kind == P3) {
        static SDL_P3IOParser p;
        SDL_P3IO_ResetParser(&p);
        for (int i = 0; i < n; i++)
            if (SDL_P3IO_ParseByte(&p, data[i])) {
                uint8_t body[16] = { 0 }, length = p.body[2] == SDL_P3IO_CMD_GET_VERSION ? 9 : 3;
                body[0] = length;
                body[1] = p.body[1];
                body[2] = p.body[2];
                if (p.body[2] == SDL_P3IO_CMD_GET_VERSION)
                    memcpy(body + 3, "HDX\0\1\2\3", 7);
                int m = 0;
                a[m++] = SDL_P3IO_START;
                for (int k = 0; k <= length; k++) {
                    if (body[k] == SDL_P3IO_START || body[k] == SDL_P3IO_ESCAPE) {
                        a[m++] = SDL_P3IO_ESCAPE;
                        a[m++] = (uint8_t)~body[k];
                    } else {
                        a[m++] = body[k];
                    }
                }
                queue(d, 0x81, a, m);
            }
    } else if (d->kind == P4) {
        memset(a, 0, sizeof a);
        a[0] = 0xAA;
        a[1] = data[1];
        a[2] = data[2];
        a[3] = data[1] == 1 ? 44 : 0;
        memcpy(a + 12, "JDX\0Jan  1 2010\0\0\0\0\0\0\0\0\0\0", 24);
        queue(d, 0x81, a, 4 + a[3]);
    } else if (d->kind == DX1) {
        memset(a, 0, 16);
        a[0] = data[0] == 0x0A ? 0x0A : 0x01;
        a[4] = (uint8_t)rnd(4);
        queue(d, 0x82, a, 16);
    } else if (d->kind == TRAINER) {
        memset(a, 0, 64);
        for (int i = 0; i < 64; i++)
            a[i] = chance(300) ? (uint8_t)rnd(256) : 0;
        unsigned header = n == 4 ? 0x0C03 : 0x1303;
        put(a + 24, header);
        put(a + 26, n == 4 ? 0 : 2);
        queue(d, 0x82, a, chance(500) ? 48 : 64);
    } else if (d->kind == CAMERA && data[0] == 0x17) {
        memset(a, 0, 16);
        a[0] = 9;
        a[1] = 0x40;
        queue(d, 0x82, a, 9);
    } else if (d->kind == REMOTE) {
        SDL_DJIFrame f;
        if (!SDL_DJI_CheckFrame(data, (size_t)n, &f))
            return;
        uint8_t payload[40] = { 0 };
        for (int i = 0; i < 6; i++)
            put(payload + 1 + (f.id == 0xF5 ? 2 : 3) * i, 1024 + rnd(1300) - 650);
        size_t length = f.id == 0x01 ? 19 : f.id == 0xF5 ? 13 : rnd(40); /* whole frames of 32 and 26 bytes */
        if (chance(20))
            length = rnd(40);
        size_t m = SDL_DJI_BuildFrame(a, sizeof a, f.receiver, f.sender, f.sequence, 0x80, f.set, f.id, payload, length);
        queue(d, 0x83, a, (int)m);
    }
}

/* What the device sends into B, or -1 */
static int make_input(struct device *d, uint8_t endpoint, uint8_t *b, int size)
{
    if (d->queued && d->queue_from == endpoint) {
        int n = d->queued < size ? d->queued : size;
        if (d->kind == BOARD || d->kind == REMOTE)
            n = n > 64 && chance(500) ? 64 : n; /* the board sends 64 bytes at a time */
        memcpy(b, d->queue, (size_t)n);
        memmove(d->queue, d->queue + n, (size_t)(d->queued - n));
        d->queued -= n;
        return n;
    }
    if (chance(600))
        return -1;
    int n = 0;
    switch (d->kind) {
    case GUN:
        n = 6;
        for (int i = 0; i < n; i++)
            b[i] = (uint8_t)rnd(256);
        return n;
    case P3:
        if (endpoint != 0x83)
            return -1;
        n = chance(500) ? 12 : 4;
        for (int i = 0; i < n; i++)
            b[i] = (uint8_t)rnd(256);
        if (n == 12 || chance(300))
            b[0] = 0x80;
        return n;
    case P4:
        if (endpoint != 0x83)
            return -1;
        n = 16;
        for (int i = 0; i < n; i++)
            b[i] = (uint8_t)rnd(256);
        return n;
    case DX1:
        memset(b, 0, 16);
        b[0] = (uint8_t)(1 + rnd(3));
        for (int i = 3; i < 9; i++)
            b[i] = (uint8_t)rnd(60);
        return 16;
    case PANEL:
        memset(b, 0, 8);
        b[rnd(8)] = (uint8_t)(1 << rnd(3));
        return 8;
    case CAMERA: {
        /* Packets of stripes, some of them cut by the end of the read */
        const int stride = d->product == 0x0155 ? 4 : 3;
        int packets = 1 + (int)rnd(chance(50) ? 260 : 4), line = 0;
        for (int p = 0; p < packets && n < size; p++) {
            int stripes = 1 + (int)rnd(20), length = 2 + stripes * stride;
            uint8_t packet[256];
            packet[0] = (uint8_t)length;
            packet[1] = 0x1C;
            for (int s = 0; s < stripes; s++) {
                uint8_t *t = packet + 2 + s * stride;
                int first = (int)rnd(200);
                line += (int)rnd(2);
                t[0] = (uint8_t)line;
                t[1] = (uint8_t)first;
                t[2] = (uint8_t)(first + (int)rnd(40));
                if (stride == 4)
                    t[3] = chance(300) ? (uint8_t)rnd(256) : 0;
                if (chance(30))
                    memset(t, 0, (size_t)stride);
            }
            int take = length < size - n ? length : size - n;
            memcpy(b + n, packet, (size_t)take);
            n += take;
        }
        return n;
    }
    default:
        return -1;
    }
}

static int send_input(struct device *d, uint8_t endpoint, uint8_t *b, int size)
{
    static uint8_t made[16384 + 256];
    int n = make_input(d, endpoint, made, size);
    if (n > size)
        n = size;
    if (n > 0)
        memcpy(b, made, (size_t)n);
    return n;
}

static void finish(struct device *d, int at, int status, int length)
{
    struct usbdevfs_urb *u = d->urbs[at].urb;
    if (length > u->buffer_length)
        fail("the harness gave more than was asked");
    u->status = status;
    u->actual_length = length;
    d->urbs[at].done = true;
    /* What the transfer did not bring may not be read */
    if (u->endpoint & 0x80)
        ASAN_POISON_MEMORY_REGION((uint8_t *)u->buffer + length, (size_t)(u->buffer_length - length));
}

/* The bus runs: transfers end */
static void run_bus(void)
{
    pthread_mutex_lock(&kernel);
    for (int i = 0; i < DEVICES; i++) {
        struct device *d = &devices[i];
        if (!d->open)
            continue;
        for (int k = 0; k < d->count; k++) {
            struct usbdevfs_urb *u = d->urbs[k].urb;
            if (d->urbs[k].done)
                continue;
            if (!d->there) {
                finish(d, k, -108, 0); /* ESHUTDOWN */
                continue;
            }
            if (errors && chance(errors)) {
                static const int status[] = { -71, -32, -75, -84, -110 };
                int n = u->endpoint & 0x80 ? (int)rnd((unsigned)u->buffer_length + 1) : 0;
                if (n)
                    memset(u->buffer, 0xEE, (size_t)n);
                finish(d, k, status[rnd(5)], n);
                continue;
            }
            if (!(u->endpoint & 0x80)) {
                if (chance(30))
                    continue; /* the device takes it later, or never */
                int skip = u->type == USBDEVFS_URB_TYPE_CONTROL ? 8 : 0;
                int n = wrong && chance(wrong) ? (int)rnd((unsigned)u->buffer_length + 1) : u->buffer_length;
                take_output(d, u->buffer, u->buffer_length);
                finish(d, k, 0, n - skip > 0 ? n - skip : 0);
                continue;
            }
            uint8_t *b = u->buffer;
            int n = send_input(d, u->endpoint, b, u->buffer_length);
            if (wrong && chance(wrong)) {
                n = chance(300) ? u->buffer_length : (int)rnd((unsigned)u->buffer_length + 1);
                if (chance(500))
                    for (int j = 0; j < n; j++)
                        b[j] = (uint8_t)rnd(256);
                else if (n)
                    b[rnd((unsigned)n)] ^= (uint8_t)(1 << rnd(8));
            }
            if (n < 0)
                continue;
            did.reads++;
            did.bytes += n;
            finish(d, k, 0, n);
        }
    }
    pthread_mutex_unlock(&kernel);
}

/* ---- usbfs ---- */

static int submit(struct device *d, struct usbdevfs_urb *u)
{
    if (!d->there) {
        errno = ENODEV;
        return -1;
    }
    if (u->buffer_length < 0 || u->buffer_length > d->most)
        fail("a transfer larger than the reader's buffer");
    for (int i = 0; i < d->count; i++) {
        const struct usbdevfs_urb *o = d->urbs[i].urb;
        if (o == u)
            fail("a transfer handed over twice");
        const uint8_t *a = o->buffer, *b = u->buffer;
        if (a < b + u->buffer_length && b < a + o->buffer_length)
            fail("two transfers over the same bytes");
    }
    if (d->count == 48)
        fail("too many transfers");
    ASAN_UNPOISON_MEMORY_REGION(u->buffer, (size_t)u->buffer_length);
    /* The whole buffer is the reader's */
    if (u->endpoint & 0x80)
        memset(u->buffer, 0xDD, (size_t)u->buffer_length);
    else
        for (volatile int i = 0; i < u->buffer_length; i++)
            (void)((volatile uint8_t *)u->buffer)[i];
    d->urbs[d->count].urb = u;
    d->urbs[d->count++].done = false;
    did.urbs++;
    return 0;
}

int __real_ioctl(int fd, unsigned long request, void *arg);
int __wrap_ioctl(int fd, unsigned long request, ...)
{
    va_list values;
    va_start(values, request);
    void *arg = va_arg(values, void *);
    va_end(values);
    int result = -1;
    pthread_mutex_lock(&kernel);
    struct device *d = of_fd(fd);
    if (!d) {
        pthread_mutex_unlock(&kernel);
        return __real_ioctl(fd, request, arg);
    }
    if (fails(ENODEV)) {
        did.failed_calls++;
    } else if (request == USBDEVFS_SUBMITURB) {
        result = submit(d, arg);
    } else if (request == USBDEVFS_REAPURBNDELAY) {
        errno = d->there ? EAGAIN : ENODEV;
        for (int i = 0; i < d->count; i++)
            if (d->urbs[i].done) {
                (*(struct usbdevfs_urb **)arg) = d->urbs[i].urb;
                memmove(&d->urbs[i], &d->urbs[i + 1], sizeof d->urbs[0] * (size_t)(d->count - i - 1));
                d->count--;
                result = 0;
                break;
            }
    } else if (request == USBDEVFS_DISCARDURB) {
        errno = EINVAL;
        for (int i = 0; i < d->count; i++)
            if (d->urbs[i].urb == arg && !d->urbs[i].done) {
                struct usbdevfs_urb *u = arg;
                int n = 0;
                if (u->endpoint & 0x80 && d->queued && d->queue_from == u->endpoint)
                    n = send_input(d, u->endpoint, u->buffer, u->buffer_length);
                finish(d, i, -ENOENT, n > 0 ? n : 0);
                did.called_back++;
                result = 0;
                break;
            }
    } else if (request == USBDEVFS_BULK) {
        struct usbdevfs_bulktransfer *t = arg;
        if (!d->there) {
            errno = ENODEV;
        } else if (chance(30)) {
            errno = ETIMEDOUT;
        } else {
            take_output(d, t->data, (int)t->len);
            result = (int)t->len;
        }
    } else if (request == USBDEVFS_CLAIMINTERFACE || request == USBDEVFS_DISCONNECT_CLAIM) {
        if (!d->there)
            errno = ENODEV;
        else if (chance(50))
            errno = EBUSY;
        else
            result = 0;
    } else {
        fail("another ioctl");
    }
    pthread_mutex_unlock(&kernel);
    return result;
}

/* ---- files ---- */

static int text_file(const void *data, size_t n)
{
    int fd = memfd_create("made-up", MFD_CLOEXEC);
    if (fd < 0 || write(fd, data, n) != (ssize_t)n || lseek(fd, 0, SEEK_SET) != 0)
        fail("memfd");
    return fd;
}

static int number_file(int base, int value)
{
    char text[16];
    return text_file(text, (size_t)snprintf(text, sizeof text, base == 16 ? "%04x\n" : "%d\n", value));
}

static int descriptors(const struct device *d)
{
    uint8_t b[256] = { 18, 1 };
    int n = 18;
    uint8_t config[9] = { 9, 2, 0, 0, 1, 1 }, interface[9] = { 9, 4, (uint8_t)d->interface, 0, 3, (uint8_t)d->class };
    memcpy(b + n, config, 9);
    n += 9;
    memcpy(b + n, interface, 9);
    n += 9;
    for (int i = 0; i < 4 && d->endpoints[i].packet; i++) {
        uint8_t e[7] = { 7, 5, d->endpoints[i].address, d->endpoints[i].attributes };
        put(e + 4, (unsigned)d->endpoints[i].packet);
        memcpy(b + n, e, 7);
        n += 7;
    }
    if (d->odd == 5)
        for (int i = 0; i < 6; i++)
            b[rnd((unsigned)n)] = (uint8_t)rnd(256);
    if (d->odd == 6)
        n = (int)rnd((unsigned)n + 1);
    return text_file(b, (size_t)n);
}

int __real_open(const char *path, int flags, ...);
int __wrap_open(const char *path, int flags, ...)
{
    int bus, number;
    const char *sys = "/sys/bus/usb/devices/";
    if (!strncmp(path, sys, strlen(sys))) {
        char folder[64] = "", rest[128] = "";
        if (fails(ENOENT))
            return did.failed_calls++, -1;
        if (sscanf(path + strlen(sys), "%63[^:/]%127s", folder, rest) < 1)
            fail(path);
        for (int i = 0; i < DEVICES; i++) {
            const struct device *d = &devices[i];
            char inside[32];
            if (strcmp(d->folder, folder) || !__atomic_load_n(&d->there, __ATOMIC_RELAXED))
                continue;
            if (d->odd == 1 && chance(200))
                break; /* not there yet */
            if (!strcmp(rest, "/idVendor"))
                return number_file(16, d->vendor);
            if (!strcmp(rest, "/idProduct"))
                return number_file(16, d->product);
            if (!strcmp(rest, "/busnum"))
                return number_file(10, 1);
            if (!strcmp(rest, "/devnum"))
                return number_file(10, i + 1);
            if (!strcmp(rest, "/bConfigurationValue"))
                return number_file(10, 1);
            if (!strcmp(rest, "/descriptors"))
                return descriptors(d);
            int n = snprintf(inside, sizeof inside, ":1.%d/", d->interface);
            if (strncmp(rest, inside, (size_t)n))
                break;
            if (!strcmp(rest + n, "bInterfaceClass"))
                return number_file(16, d->odd == 2 ? 3 : d->class);
            if (!strcmp(rest + n, "bInterfaceSubClass"))
                return number_file(16, d->subclass);
            unsigned address;
            char what[32] = "";
            if (sscanf(rest + n, "ep_%x/%31s", &address, what) != 2)
                break;
            for (int e = 0; e < 4 && d->endpoints[e].packet; e++) {
                if (d->endpoints[e].address != address)
                    continue;
                if (!strcmp(what, "bmAttributes"))
                    return number_file(16, d->odd == 3 ? (int)rnd(4) : d->endpoints[e].attributes);
                static const int sizes[] = { 0, 1, 7, 512, 1024, 2047 };
                return number_file(16, d->odd == 4 ? sizes[rnd(6)] : d->endpoints[e].packet);
            }
        }
        errno = ENOENT;
        return -1;
    }
    if (sscanf(path, "/dev/bus/usb/%d/%d", &bus, &number) == 2) {
        if (fails(EACCES))
            return did.failed_calls++, -1;
        struct device *d = &devices[number - 1];
        if (number < 1 || number > DEVICES || !d->there || chance(100)) {
            errno = EACCES;
            return -1;
        }
        int fd = __real_open("/dev/null", O_RDWR | O_CLOEXEC);
        pthread_mutex_lock(&kernel);
        if (d->open)
            fail("a device opened twice");
        d->open = 1;
        d->fd = fd;
        d->count = d->queued = 0;
        pthread_mutex_unlock(&kernel);
        did.opened++;
        return fd;
    }
    va_list values;
    va_start(values, flags);
    int mode = flags & (O_CREAT | O_TMPFILE) ? va_arg(values, int) : 0;
    va_end(values);
    return __real_open(path, flags, mode);
}

int __real_close(int fd);
int __wrap_close(int fd)
{
    pthread_mutex_lock(&kernel);
    struct device *d = of_fd(fd);
    if (d) {
        for (int i = 0; i < d->count; i++)
            ASAN_UNPOISON_MEMORY_REGION(d->urbs[i].urb->buffer, (size_t)d->urbs[i].urb->buffer_length);
        d->open = d->count = 0;
        did.left++;
    }
    pthread_mutex_unlock(&kernel);
    if (__real_close(fd) != 0)
        fail("a file closed twice");
    return 0;
}

struct folder { int at; struct dirent entry; };
static int folders;
DIR *__real_opendir(const char *path);
DIR *__wrap_opendir(const char *path)
{
    if (strcmp(path, "/sys/bus/usb/devices") && strcmp(path, "/dev/bus/usb"))
        return __real_opendir("/proc/self/task/none");
    if (fails(EMFILE))
        return did.failed_calls++, NULL;
    struct folder *f = calloc(1, sizeof *f);
    f->at = strcmp(path, "/dev/bus/usb") ? 0 : 1000;
    __atomic_add_fetch(&folders, 1, __ATOMIC_RELAXED);
    return (DIR *)f;
}
struct dirent *__wrap_readdir(DIR *dir)
{
    struct folder *f = (struct folder *)dir;
    if (f->at >= 1000) {
        static const char *const buses[] = { ".", "..", "001", "002" };
        if (f->at >= 1004)
            return NULL;
        strcpy(f->entry.d_name, buses[f->at++ - 1000]);
        return &f->entry;
    }
    while (f->at < DEVICES + 2) {
        int i = f->at++;
        if (i == 0) {
            strcpy(f->entry.d_name, "usb1");
            return &f->entry;
        }
        if (i == 1) {
            strcpy(f->entry.d_name, "1-1:1.0");
            return &f->entry;
        }
        if (__atomic_load_n(&devices[i - 2].there, __ATOMIC_RELAXED)) {
            strcpy(f->entry.d_name, devices[i - 2].folder);
            return &f->entry;
        }
    }
    return NULL;
}
int __wrap_closedir(DIR *dir)
{
    __atomic_add_fetch(&folders, -1, __ATOMIC_RELAXED);
    free(dir);
    return 0;
}

int __wrap_inotify_init1(int flags)
{
    int ends[2];
    (void)flags;
    if (pipe2(ends, O_NONBLOCK | O_CLOEXEC) < 0)
        fail("pipe");
    watch_in[watches++] = ends[1];
    return ends[0];
}
int __wrap_inotify_add_watch(int fd, const char *path, uint32_t mask)
{
    (void)fd, (void)path, (void)mask;
    return 1;
}

static void tell_watches(void)
{
    static const uint8_t event[32]; /* an event of no name */
    for (int i = 0; i < watches; i++)
        if (write(watch_in[i], event, 16) < 0 && errno != EAGAIN)
            fail("the watch");
}

/* ---- SDL is asked for nothing it does not have ---- */

bool __real_SDL_SetJoystickVirtualAxis(SDL_Joystick *j, int i, int16_t v);
bool __wrap_SDL_SetJoystickVirtualAxis(SDL_Joystick *j, int i, int16_t v)
{
    if (!__real_SDL_SetJoystickVirtualAxis(j, i, v))
        fail("an axis SDL does not have");
    return true;
}
bool __real_SDL_SetJoystickVirtualButton(SDL_Joystick *j, int i, bool v);
bool __wrap_SDL_SetJoystickVirtualButton(SDL_Joystick *j, int i, bool v)
{
    if (!__real_SDL_SetJoystickVirtualButton(j, i, v))
        fail("a button SDL does not have");
    return true;
}
bool __real_SDL_SetJoystickVirtualHat(SDL_Joystick *j, int i, uint8_t v);
bool __wrap_SDL_SetJoystickVirtualHat(SDL_Joystick *j, int i, uint8_t v)
{
    if (!__real_SDL_SetJoystickVirtualHat(j, i, v))
        fail("a hat SDL does not have");
    return true;
}

/* ---- the program ---- */

static void change_a_hint(void)
{
    static const char *const switches[] = { "SDL_JOYSTICK_HIDAPI_USIO", "SDL_JOYSTICK_HIDAPI_KONAMI_P3IO",
                                            "SDL_JOYSTICK_HIDAPI_KONAMI_P4IO", "SDL_JOYSTICK_HIDAPI_ERGODEX",
                                            "SDL_JOYSTICK_HIDAPI_CHMFP", "SDL_JOYSTICK_HIDAPI_TACX",
                                            "SDL_JOYSTICK_HIDAPI_TRACKIR", "SDL_JOYSTICK_HIDAPI_DJI_REMOTE",
                                            "SDL_JOYSTICK_HIDAPI" };
    static const char *const layouts[] = { "taiko", "tekken", "jubeat", "ddr", "raw", "" };
    if (chance(300)) {
        SDL_SetHint(chance(500) ? "SDL_JOYSTICK_HIDAPI_USIO_LAYOUT" : "SDL_JOYSTICK_HIDAPI_KONAMI_P4IO_LAYOUT",
                    layouts[rnd(6)]);
        return;
    }
    const char *name = switches[rnd(chance(100) ? 9 : 8)];
    SDL_SetHint(name, chance(300) ? "0" : "1");
}

static SDL_Joystick *held[64];
static int stop_threads;

static void use_joysticks(void)
{
    int count = 0;
    SDL_JoystickID *ids = SDL_GetJoysticks(&count);
    for (int i = 0; i < count; i++) {
        int slot = (int)rnd(64);
        const char *path = SDL_GetJoystickPathForID(ids[i]);
        if (path && strlen(path) > 60)
            fail("a path");
        if (held[slot] && chance(300)) {
            SDL_CloseJoystick(held[slot]);
            held[slot] = NULL;
        } else if (!held[slot]) {
            held[slot] = SDL_OpenJoystick(ids[i]);
            did.joysticks += held[slot] != NULL;
        }
    }
    SDL_free(ids);
}

static void *update_too(void *unused)
{
    while (!__atomic_load_n(&stop_threads, __ATOMIC_ACQUIRE)) {
        SDL_UpdateJoysticks();
        usleep(rnd(200));
    }
    return unused;
}

static int open_files(void)
{
    int n = 0;
    for (int fd = 0; fd < 1024; fd++)
        n += fcntl(fd, F_GETFD) != -1;
    return n;
}

int main(int argc, char **argv)
{
    unsigned long long seed = argc > 1 ? strtoull(argv[1], NULL, 0) : 1;
    int episodes = argc > 2 ? atoi(argv[2]) : 20, threads = argc > 3 ? atoi(argv[3]) : 0, before = 0;
    long longest = 0;
    for (int e = 0; e < episodes; e++) {
        rng = (seed * 1000003ULL + (unsigned)e) * 0x9E3779B97F4A7C15ULL | 1;
        rnd(1);
        calls = 0;
        fail_at = chance(700) ? 1 + rnd((unsigned)(longest ? longest : 2000)) : -1;
        wrong = chance(400) ? 0 : 1 + rnd(300);
        errors = chance(500) ? 0 : 1 + rnd(60);
        for (int i = 0; i < DEVICES; i++) {
            devices[i].there = chance(700);
            devices[i].odd = chance(150) ? 1 + (int)rnd(6) : 0;
            devices[i].sequence = 0;
        }
        if (!SDL_Init(0x200))
            fail(SDL_GetError());
        pthread_t other[2];
        stop_threads = 0;
        for (int t = 0; t < threads; t++)
            pthread_create(&other[t], NULL, update_too, NULL);
        int steps = threads ? 400 : 200 + (int)rnd(1500);
        for (int s = 0; s < steps; s++) {
            uint64_t passed = chance(20) ? rnd(3000) * 1000000ULL : rnd(4000) * 1000ULL;
            __atomic_add_fetch(&now_ns, passed, __ATOMIC_RELAXED);
            run_bus();
            if (chance(8)) {
                struct device *d = &devices[rnd(DEVICES)];
                pthread_mutex_lock(&kernel);
                if (!d->open || d->there)
                    __atomic_store_n(&d->there, !d->there, __ATOMIC_RELAXED);
                pthread_mutex_unlock(&kernel);
                tell_watches();
            }
            if (chance(8))
                change_a_hint();
            SDL_UpdateJoysticks();
            if (chance(100))
                use_joysticks();
        }
        __atomic_store_n(&stop_threads, 1, __ATOMIC_RELEASE);
        for (int t = 0; t < threads; t++)
            pthread_join(other[t], NULL);
        for (int i = 0; i < 64; i++) {
            if (held[i])
                SDL_CloseJoystick(held[i]);
            held[i] = NULL;
        }
        SDL_Quit();
        for (int i = 0; i < DEVICES; i++)
            if (devices[i].open)
                fail("a device stays open");
        if (folders)
            fail("a folder stays open");
        if (calls > longest)
            longest = calls;
        if (e == 1)
            before = open_files();
        else if (e > 1 && open_files() != before)
            fail("a file stays open");
    }
    printf("seed %llu: %d episodes, opened %ld, closed %ld, transfers %ld, reads %ld of %ld bytes, outputs %ld, called back %ld, "
           "joysticks opened %ld, calls failed %ld\n",
           seed, episodes, did.opened, did.left, did.urbs, did.reads, did.bytes, did.outs, did.called_back, did.joysticks,
           did.failed_calls);
    return 0;
}
