// Runs usb-gadget/usbip-gadget.c, unedited, against a made-up Raw Gadget and
// made-up USB/IP devices, all of which misbehave on purpose. bridge-fuzz.sh
// builds and runs it.
//
//   usage: bridge-fuzz [OPTION=N]...
//
//   seed     where the random numbers start (1)
//   seconds  how long the host asks (20)
//   members  the devices on the port, 1 to 3 (1)
//   busy     1 for a host that asks without a pause (0)
//   rude     0 for a host and a device that make no mistake (1)
//   odd      one in N of the host's sound packets ends inside a frame, and 0
//            has none do so (1)
//   never    1 for a device that leaves some transfers unanswered (1)
//   cuts     1 for a device whose connection ends inside an answer, which
//            ends the bridge (0)
//
// Each device is a sound card with a pad: four channels out, two in, and an
// interrupt endpoint each way. The host turns the sound on and off, asks and
// sends reports, and resets the port. Each frame of its sound carries a mark
// in the first and the last channel, and the device counts the frames where
// they are elsewhere. A transfer on an endpoint that is off, a second disable
// of one and a packet longer than its endpoint end the run at once. The last
// line on the standard error stream, HARNESS, has the counts.
#define _GNU_SOURCE
#include <errno.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>
#include <pthread.h>
#include <signal.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <time.h>
#include <unistd.h>

int gadget_main(int argc, char **argv);

static long long now_us(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1000000LL + t.tv_nsec / 1000;
}

// ---- options ----
static unsigned seed = 1;
static int seconds = 20, rude = 1, odd = 1, members = 1, never = 1, cuts = 0, busy;
static long long t0;

static unsigned rnd(void)
{
    static __thread unsigned s;
    if (!s) {
        static atomic_uint n;
        s = seed * 2654435761u + atomic_fetch_add(&n, 1) * 40503u + 7;
    }
    s ^= s << 13;
    s ^= s >> 17;
    s ^= s << 5;
    return s;
}
static int one_in(int n) { return n > 0 && rnd() % (unsigned)n == 0; }

// ---- the device's descriptors: a sound card with 4 channels out and 2 in, and a pad ----
static const uint8_t dev_desc[18] = { 18, 1, 0, 2, 0, 0, 0, 64, 0x4c, 0x05, 0xe6, 0x0c, 0, 1, 1, 2, 0, 1 };
static const uint8_t cfg[] = {
    9, 2, 0, 0, 4, 1, 0, 0xc0, 0xfa,
    9, 4, 0, 0, 0, 1, 1, 0, 0,
    10, 0x24, 1, 0, 1, 10, 0, 2, 1, 2,
    9, 4, 1, 0, 0, 1, 2, 0, 0,
    9, 4, 1, 1, 1, 1, 2, 0, 0,
    7, 0x24, 1, 1, 1, 1, 0,
    11, 0x24, 2, 1, 4, 2, 16, 1, 0x80, 0xbb, 0,
    9, 5, 0x01, 0x09, 0x88, 0x01, 4, 0, 0,
    7, 0x25, 1, 0, 0, 0, 0,
    9, 4, 2, 0, 0, 1, 2, 0, 0,
    9, 4, 2, 1, 1, 1, 2, 0, 0,
    7, 0x24, 1, 6, 1, 1, 0,
    11, 0x24, 2, 1, 2, 2, 16, 1, 0x80, 0xbb, 0,
    9, 5, 0x82, 0x05, 0xc4, 0x00, 4, 0, 0,
    7, 0x25, 1, 0, 0, 0, 0,
    9, 4, 3, 0, 2, 3, 0, 0, 0,
    9, 0x21, 0x11, 1, 0, 1, 0x22, 8, 0,
    7, 5, 0x84, 3, 64, 0, 6,
    7, 5, 0x03, 3, 64, 0, 6,
};
static const uint8_t hid_desc[8] = { 5, 1, 9, 5, 0xa1, 1, 0xc0, 0 };

// ---- counters ----
static atomic_ullong out_packets, out_bytes, out_bad, out_frames, in_packets, in_bytes, submits, unlinks, controls, settings,
    odd_packets, refused_iso, resets, enables, disables;

// ---- the USB/IP device ----
struct pend { uint32_t seq; int ep, in, packets, length; long long due; int used; uint8_t setup[8]; };
struct dev {
    int sock;
    pthread_mutex_t lock, send;
    struct pend p[256];
    atomic_int over;
};

static void w32(uint8_t *p, uint32_t v) { p[0] = v >> 24; p[1] = v >> 16; p[2] = v >> 8; p[3] = v; }
static uint32_t r32(const uint8_t *p) { return (uint32_t)p[0] << 24 | p[1] << 16 | p[2] << 8 | p[3]; }
static int rd(int s, void *b, size_t n)
{
    uint8_t *p = b;
    while (n) {
        ssize_t k = read(s, p, n);
        if (k <= 0) {
            if (k < 0 && errno == EINTR) continue;
            return -1;
        }
        p += k;
        n -= (size_t)k;
    }
    return 0;
}
static int wr(int s, const void *b, size_t n)
{
    const uint8_t *p = b;
    while (n) {
        ssize_t k = send(s, p, n, MSG_NOSIGNAL);
        if (k <= 0) {
            if (k < 0 && errno == EINTR) continue;
            return -1;
        }
        p += k;
        n -= (size_t)k;
    }
    return 0;
}

static void reply(struct dev *d, uint32_t seq, int status, int actual, const uint8_t *data, int n, int packets)
{
    static __thread uint8_t b[48 + 9000 + 64 * 16];
    memset(b, 0, 48);
    w32(b, 3);
    w32(b + 4, seq);
    w32(b + 20, (uint32_t)status);
    w32(b + 24, (uint32_t)actual);
    w32(b + 32, packets > 0 ? (uint32_t)packets : 0xffffffffu);
    if (n > 0) memcpy(b + 48, data, (size_t)n);
    size_t len = 48 + (size_t)(n > 0 ? n : 0);
    if (packets > 0) {
        memset(b + len, 0, (size_t)packets * 16);
        len += (size_t)packets * 16;
    }
    if (rude && n <= 0 && one_in(4000)) seq ^= 0x40000000u, w32(b + 4, seq); // an answer to nothing
    pthread_mutex_lock(&d->send);
    if (cuts && one_in(3000)) {
        wr(d->sock, b, len / 2);
        shutdown(d->sock, SHUT_RDWR);
    } else {
        // In two pieces now and then, as a stream socket may bring it.
        size_t first = one_in(8) ? rnd() % len : len;
        wr(d->sock, b, first);
        if (first < len) {
            if (one_in(4)) usleep(200);
            wr(d->sock, b + first, len - first);
        }
    }
    pthread_mutex_unlock(&d->send);
}

static void do_control(struct dev *d, struct pend *q)
{
    const uint8_t *s = q->setup;
    int len = s[6] | s[7] << 8;
    uint8_t b[4096];
    atomic_fetch_add(&controls, 1);
    if (s[0] == 0x80 && s[1] == 6 && s[3] == 1) { reply(d, q->seq, 0, len < 18 ? len : 18, dev_desc, len < 18 ? len : 18, 0); return; }
    if (s[0] == 0x80 && s[1] == 6 && s[3] == 2) {
        memcpy(b, cfg, sizeof cfg);
        b[2] = sizeof cfg & 0xff;
        b[3] = sizeof cfg >> 8;
        int n = len < (int)sizeof cfg ? len : (int)sizeof cfg;
        reply(d, q->seq, 0, n, b, n, 0);
        return;
    }
    if (s[0] == 0x81 && s[1] == 6 && s[3] == 0x22) { reply(d, q->seq, 0, 8, hid_desc, 8, 0); return; }
    if (s[0] & 0x80) {
        for (unsigned i = 0; i < sizeof b; i++) b[i] = (uint8_t)rnd();
        int n = len < (int)sizeof b ? len : (int)sizeof b;
        if (rude && one_in(6)) reply(d, q->seq, -32, 0, NULL, 0, 0);
        else reply(d, q->seq, 0, n, b, n, 0);
        return;
    }
    if (s[0] == 0x01 && s[1] == 11) {
        atomic_fetch_add(&settings, 1);
        if (rude && now_us() - t0 > 1000000 && one_in(5)) { reply(d, q->seq, -32, 0, NULL, 0, 0); return; }
        if (rude && one_in(12)) usleep(rnd() % 60000);
    }
    reply(d, q->seq, 0, 0, NULL, 0, 0);
}

static void *dev_answers(void *arg)
{
    struct dev *d = arg;
    uint8_t b[9000];
    unsigned t = 0;
    while (!atomic_load(&d->over)) {
        struct pend q = { 0 };
        long long now = now_us();
        pthread_mutex_lock(&d->lock);
        int best = -1;
        for (int i = 0; i < 256; i++)
            if (d->p[i].used && d->p[i].due <= now && (best < 0 || d->p[i].due < d->p[best].due)) best = i;
        if (best >= 0) {
            q = d->p[best];
            d->p[best].used = 0;
            // Answers and unlink answers leave in the order they are made.
            if (q.ep == 0) { pthread_mutex_unlock(&d->lock); do_control(d, &q); continue; }
            if (!q.in) {
                int st = rude && one_in(40) ? -71 : 0;
                if (st) atomic_fetch_add(&refused_iso, 1);
                reply(d, q.seq, st, st ? 0 : q.length, NULL, 0, q.packets);
            } else {
                int n = q.length;
                if (q.packets > 0) {
                    if (rude && one_in(10)) n = (int)(rnd() % (unsigned)(q.length + 1));
                    for (int i = 0; i < n; i++) b[i] = (uint8_t)(t++);
                } else {
                    n = 64;
                    for (int i = 0; i < n; i++) b[i] = (uint8_t)rnd();
                }
                int actual = n;
                if (rude && one_in(300)) actual = n = (int)(rnd() % 8900); // more than was asked for
                if (rude && one_in(300)) { actual = -(int)(rnd() % 100); n = 0; }
                int st = rude && one_in(60) ? -71 : 0;
                reply(d, q.seq, st, actual, b, n, q.packets);
            }
        }
        pthread_mutex_unlock(&d->lock);
        if (best < 0) usleep(100);
    }
    return NULL;
}

static void take_sound(const uint8_t *b, int n)
{
    // Four samples of 16 bits: a mark, a count over two of them, and a mark.
    int bad = 0, frames = 0;
    for (int i = 0; i + 8 <= n; i += 8, frames++) {
        unsigned a = b[i] | b[i + 1] << 8, z = b[i + 6] | b[i + 7] << 8;
        if (a == 0 && z == 0) continue; // silence
        if (a != 0x1111 || z != 0x4444) bad++;
    }
    if (n % 8) bad++;
    atomic_fetch_add(&out_frames, (unsigned)frames);
    atomic_fetch_add(&out_bad, (unsigned)bad);
}

static void *dev_serve(void *arg)
{
    struct dev *d = arg;
    uint8_t req[40], rep[8 + 312], h[48], b[70000];
    if (rd(d->sock, req, sizeof req) < 0) return NULL;
    memset(rep, 0, sizeof rep);
    rep[0] = 1;
    rep[1] = 0x11;
    rep[3] = 3;
    w32(rep + 8 + 288, 1);
    w32(rep + 8 + 292, 1);
    w32(rep + 8 + 296, 3); // high speed
    wr(d->sock, rep, sizeof rep);
    pthread_t t;
    pthread_create(&t, NULL, dev_answers, d);
    while (rd(d->sock, h, sizeof h) == 0) {
        uint32_t cmd = r32(h), seq = r32(h + 4);
        if (cmd == 1) {
            int in = r32(h + 12) == 1, ep = (int)r32(h + 16), len = (int)r32(h + 24), pk = (int)r32(h + 32);
            atomic_fetch_add(&submits, 1);
            if (!in && len > 0 && rd(d->sock, b, (size_t)len) < 0) break;
            if (pk > 0 && rd(d->sock, b + 65536 > b ? b + 60000 : b, (size_t)pk * 16) < 0) break;
            if (!in && ep == 1) take_sound(b, len);
            long long due = now_us();
            if (ep == 1) due += 4000;
            else if (ep == 2) due += 4000;
            else if (ep) due += rnd() % 8000;
            if (rude && one_in(200)) due += rnd() % 200000;
            if (never && ep && one_in(700)) due += 3600 * 1000000LL; // it waits until it is unlinked
            pthread_mutex_lock(&d->lock);
            for (int i = 0; i < 256; i++)
                if (!d->p[i].used) {
                    d->p[i] = (struct pend){ seq, ep, in, pk > 0 && pk < 1000 ? pk : 0, len, due, 1, { 0 } };
                    memcpy(d->p[i].setup, h + 40, 8);
                    break;
                }
            pthread_mutex_unlock(&d->lock);
        } else if (cmd == 2) {
            uint32_t victim = r32(h + 20);
            int found = 0;
            atomic_fetch_add(&unlinks, 1);
            pthread_mutex_lock(&d->lock);
            for (int i = 0; i < 256; i++)
                if (d->p[i].used && d->p[i].seq == victim) d->p[i].used = 0, found = 1;
            uint8_t r[48];
            memset(r, 0, sizeof r);
            w32(r, 4);
            w32(r + 4, seq);
            w32(r + 20, found ? (uint32_t)-104 : 0);
            pthread_mutex_lock(&d->send);
            wr(d->sock, r, sizeof r);
            pthread_mutex_unlock(&d->send);
            pthread_mutex_unlock(&d->lock);
        } else {
            printf("HARNESS: command %u at the device\n", cmd);
            abort();
        }
    }
    atomic_store(&d->over, 1);
    pthread_join(t, NULL);
    return NULL;
}

static void *dev_listen(void *arg)
{
    static struct dev devs[8];
    int l = (int)(intptr_t)arg;
    for (int k = 0;; k++) {
        int s = accept(l, NULL, NULL);
        if (s < 0) return NULL;
        struct dev *d = &devs[k];
        d->sock = s;
        pthread_mutex_init(&d->lock, NULL);
        pthread_mutex_init(&d->send, NULL);
        pthread_t t;
        pthread_create(&t, NULL, dev_serve, d);
        pthread_detach(t);
    }
}

// ---- the made-up Raw Gadget ----
static struct { atomic_int on; int addr, iso, maxp; } ep[32];
static pthread_mutex_t ep_lock = PTHREAD_MUTEX_INITIALIZER;
static int event_n, alt_now[8][8];

static int nap(long us)
{
    struct timespec t = { us / 1000000, us % 1000000 * 1000 };
    return nanosleep(&t, NULL);
}

static void setup(struct usb_raw_event *e, int type, int req, int value, int index, int length)
{
    struct usb_ctrlrequest *c = (void *)e->data;
    e->type = USB_RAW_EVENT_CONTROL;
    e->length = sizeof *c;
    c->bRequestType = (uint8_t)type;
    c->bRequest = (uint8_t)req;
    c->wValue = (uint16_t)value;
    c->wIndex = (uint16_t)index;
    c->wLength = (uint16_t)length;
}

static int fetch(struct usb_raw_event *e)
{
    int n = event_n++;
    if (now_us() - t0 > seconds * 1000000LL) {
        kill(getpid(), SIGTERM);
        nap(2000000);
        errno = EINTR;
        return -1;
    }
    if (n == 0) { e->type = USB_RAW_EVENT_CONNECT; e->length = 0; return 0; }
    if (n < 6) nap(1000);
    else if (nap(busy ? 200 : (long)(rnd() % (one_in(10) ? 900000 : 30000))) < 0) { errno = EINTR; return -1; }
    switch (n) {
    case 1: setup(e, 0x80, 6, 0x100, 0, 64); return 0;
    case 2: setup(e, 0x80, 6, 0x200, 0, 255); return 0;
    case 3: setup(e, 0x00, 9, 1, 0, 0); return 0;
    }
    int m = members > 1 ? (int)(rnd() % (unsigned)members) : 0, r = (int)(rnd() % 40);
    if (r < 26) {
        int i = 1 + (int)(rnd() & 1);
        alt_now[m][i] = one_in(6) ? alt_now[m][i] : !alt_now[m][i];
        setup(e, 0x01, 11, one_in(30) ? 7 : alt_now[m][i], m * 4 + i, 0);
    } else if (r < 28) setup(e, 0xa1, 1, 0x0305, m * 4 + 3, 64);
    else if (r < 30) setup(e, 0x21, 9, 0x0205, m * 4 + 3, 48);
    else if (r < 32) setup(e, 0xa1, 0x81, 0x0100, 0x0200 | (m * 4), 2);
    else if (r < 33) setup(e, 0x80, 6, 0x0300 | (int)(rnd() % 256), 0x409, 255);
    else if (r < 34) setup(e, 0x81, 10, 0, m * 4 + 1, 1);
    else if (r < 35) { setup(e, 0x00, 9, (int)(rnd() % 2), 0, 0); memset(alt_now, 0, sizeof alt_now); }
    else if (r == 35) { atomic_fetch_add(&resets, 1); e->type = one_in(2) ? USB_RAW_EVENT_RESET : USB_RAW_EVENT_DISCONNECT; e->length = 0; memset(alt_now, 0, sizeof alt_now); }
    else if (r == 36) { e->type = USB_RAW_EVENT_SUSPEND; e->length = 0; }
    else { setup(e, 0x00, 9, 1, 0, 0); memset(alt_now, 0, sizeof alt_now); }
    return 0;
}

static int iso_fault(void)
{
    static const int all[] = { ENODATA, EXDEV, EOVERFLOW, EILSEQ, EPROTO, ENODATA, EXDEV };
    if (rude && one_in(60)) { errno = all[rnd() % 7]; return -1; }
    if (rude && one_in(20000)) { errno = EAGAIN; return -1; }
    if (rude && one_in(60000)) { errno = ESHUTDOWN; return -1; }
    return 0;
}

int fake_ioctl(int fd, unsigned long req, ...)
{
    va_list a;
    va_start(a, req);
    void *p = va_arg(a, void *);
    va_end(a);
    (void)fd;
    if (req == USB_RAW_IOCTL_INIT || req == USB_RAW_IOCTL_RUN || req == USB_RAW_IOCTL_CONFIGURE || req == USB_RAW_IOCTL_VBUS_DRAW
        || req == USB_RAW_IOCTL_EP0_STALL) return 0;
    if (req == USB_RAW_IOCTL_EPS_INFO) return 0;
    if (req == USB_RAW_IOCTL_EVENT_FETCH) return fetch(p);
    if (req == USB_RAW_IOCTL_EP0_READ) {
        struct usb_raw_ep_io *io = p;
        for (unsigned i = 0; i < io->length; i++) io->data[i] = (uint8_t)rnd();
        return (int)io->length;
    }
    if (req == USB_RAW_IOCTL_EP0_WRITE) {
        struct usb_raw_ep_io *io = p;
        unsigned sum = 0;
        for (unsigned i = 0; i < io->length; i++) sum += io->data[i]; // the sanitizers see each byte read
        return sum == 0xffffffffu ? -1 : (int)io->length;
    }
    if (req == USB_RAW_IOCTL_EP_ENABLE) {
        const struct usb_endpoint_descriptor *d = p;
        pthread_mutex_lock(&ep_lock);
        if (rude && one_in(50)) { pthread_mutex_unlock(&ep_lock); errno = EBUSY; return -1; }
        for (int i = 0; i < 32; i++)
            if (!atomic_load(&ep[i].on)) {
                ep[i].addr = d->bEndpointAddress;
                ep[i].iso = (d->bmAttributes & 3) == 1;
                ep[i].maxp = d->wMaxPacketSize & 0x7ff;
                atomic_store(&ep[i].on, 1);
                pthread_mutex_unlock(&ep_lock);
                atomic_fetch_add(&enables, 1);
                return i;
            }
        pthread_mutex_unlock(&ep_lock);
        errno = EBUSY;
        return -1;
    }
    if (req == USB_RAW_IOCTL_EP_DISABLE) {
        int i = (int)(intptr_t)p;
        if (i < 0 || i > 31 || !atomic_load(&ep[i].on)) { printf("HARNESS: a disable of %d, which is off\n", i); abort(); }
        atomic_store(&ep[i].on, 0);
        atomic_fetch_add(&disables, 1);
        return 0;
    }
    if (req == USB_RAW_IOCTL_EP_READ || req == USB_RAW_IOCTL_EP_WRITE) {
        struct usb_raw_ep_io *io = p;
        int i = io->ep;
        if (i > 31 || !atomic_load(&ep[i].on)) { printf("HARNESS: a transfer on %d, which is off\n", i); abort(); }
        if (!ep[i].iso) {
            long us = req == USB_RAW_IOCTL_EP_READ ? (long)(rnd() % 300000) : 4000;
            if (nap(us) < 0) return -1;
            if (req == USB_RAW_IOCTL_EP_WRITE) return (int)io->length;
            for (unsigned k = 0; k < 48 && k < io->length; k++) io->data[k] = (uint8_t)rnd();
            return 48;
        }
        // A frame is a millisecond, and the harness runs four times as fast.
        if (nap(rude && one_in(500) ? (long)(rnd() % 20000) : 250) < 0) return -1;
        if (iso_fault() < 0) return -1;
        if (req == USB_RAW_IOCTL_EP_WRITE) {
            unsigned sum = 0;
            for (unsigned k = 0; k < io->length; k++) sum += io->data[k];
            if ((int)io->length > ep[i].maxp) { printf("HARNESS: %u bytes on a %d byte endpoint\n", io->length, ep[i].maxp); abort(); }
            atomic_fetch_add(&in_packets, 1);
            atomic_fetch_add(&in_bytes, io->length);
            return sum == 0xffffffffu ? -1 : (int)io->length;
        }
        int frames = rude && one_in(50) ? (int)(rnd() % 50) : 48, n = 0;
        static __thread uint32_t count;
        for (int f = 0; f < frames && n + 8 <= (int)io->length; f++, n += 8) {
            count++;
            const uint8_t one[8] = { 0x11, 0x11, (uint8_t)count, (uint8_t)(count >> 8), (uint8_t)(count >> 16), (uint8_t)(count >> 24), 0x44, 0x44 };
            memcpy(io->data + n, one, 8);
        }
        if (odd && one_in(odd) && n > 8) { n -= 1 + (int)(rnd() % 7); atomic_fetch_add(&odd_packets, 1); }
        atomic_fetch_add(&out_packets, 1);
        atomic_fetch_add(&out_bytes, (unsigned)n);
        return n;
    }
    printf("HARNESS: request %lx\n", req);
    abort();
}

int fake_open(const char *path, int flags, ...)
{
    if (strcmp(path, "/dev/raw-gadget")) { printf("HARNESS: open %s\n", path); abort(); }
    (void)flags;
    return 1000;
}

FILE *fake_fopen(const char *path, const char *mode)
{
    if (strstr(path, "/current_speed")) { static char hs[] = "high-speed\n"; return fmemopen(hs, sizeof hs - 1, "r"); }
    if (strstr(path, "/uevent")) return NULL;
    return fopen(path, mode);
}

int fake_close(int f) { return f == 1000 ? 0 : close(f); }

int main(int argc, char **argv)
{
    for (int i = 1; i < argc; i++) {
        char *v = strchr(argv[i], '=');
        int n = v ? atoi(v + 1) : 0;
        if (!strncmp(argv[i], "seed=", 5)) seed = (unsigned)n;
        else if (!strncmp(argv[i], "seconds=", 8)) seconds = n;
        else if (!strncmp(argv[i], "rude=", 5)) rude = n;
        else if (!strncmp(argv[i], "odd=", 4)) odd = n;
        else if (!strncmp(argv[i], "never=", 6)) never = n;
        else if (!strncmp(argv[i], "cuts=", 5)) cuts = n;
        else if (!strncmp(argv[i], "members=", 8)) members = n;
        else if (!strncmp(argv[i], "busy=", 5)) busy = n;
        else { fprintf(stderr, "what is %s\n", argv[i]); return 2; }
    }
    static char path[108], one[8][140];
    snprintf(path, sizeof path, "/tmp/bridge-fuzz.%d.sock", (int)getpid());
    unlink(path);
    struct sockaddr_un a = { .sun_family = AF_UNIX };
    strcpy(a.sun_path, path);
    int l = socket(AF_UNIX, SOCK_STREAM, 0);
    if (bind(l, (struct sockaddr *)&a, sizeof a) < 0 || listen(l, 8) < 0) { perror("listen"); return 2; }
    sigset_t all, old;
    sigemptyset(&all);
    sigaddset(&all, SIGTERM);
    sigaddset(&all, SIGINT);
    sigaddset(&all, SIGUSR1);
    pthread_sigmask(SIG_BLOCK, &all, &old);
    pthread_t t;
    pthread_create(&t, NULL, dev_listen, (void *)(intptr_t)l);
    pthread_sigmask(SIG_SETMASK, &old, NULL);
    char *args[12] = { "usbip-gadget", "fuzz.udc" };
    int n = 2;
    for (int k = 0; k < members; k++) { snprintf(one[k], sizeof one[k], "%s,1-%d", path, k + 1); args[n++] = one[k]; }
    args[n] = NULL;
    t0 = now_us();
    int rc = gadget_main(n, args);
    unlink(path);
    fprintf(stderr, "HARNESS seed %u rc %d after %.1f s: settings %llu controls %llu resets %llu enables %llu disables %llu submits %llu unlinks %llu "
            "out %llu packets %llu bytes (%llu odd), %llu frames at the device, %llu of them wrong, refused %llu, in %llu packets %llu bytes\n",
            seed, rc, (now_us() - t0) / 1e6, atomic_load(&settings), atomic_load(&controls), atomic_load(&resets), atomic_load(&enables), atomic_load(&disables),
            atomic_load(&submits), atomic_load(&unlinks), atomic_load(&out_packets), atomic_load(&out_bytes), atomic_load(&odd_packets), atomic_load(&out_frames),
            atomic_load(&out_bad), atomic_load(&refused_iso), atomic_load(&in_packets), atomic_load(&in_bytes));
    _exit(rc);
}
