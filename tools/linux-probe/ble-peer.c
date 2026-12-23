/* Runs the box's Bluetooth LE transport (box/sdlble/gatt.c) against a
   made-up device, for the sanitizers. One end of a socket pair stands in for
   the kernel's Attribute Protocol socket, and a thread at the other end plays
   the device: it answers right, late, twice, cut short, with other bytes or
   not at all, sends values nobody asked for, and hangs up.

   Time runs fast: SCALE of its milliseconds pass in one real one.

   readers-check.sh builds and runs it. Its arguments are a seed, the number of
   episodes, and 0 for a device that keeps to the protocol, 1 for one that
   breaks it, 2 for both by turns, or 3 for one that keeps to it and often
   stops reading, so that the socket is full. */
#define _GNU_SOURCE
#include "ble.h"

#include <dirent.h>
#include <errno.h>
#include <poll.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

#include "joystick/windows/SDL_ble_gatt.h"
#include "winrt/winrt.h"

#define SCALE 40
#define ADDRESS 0x112233445566ULL

static __thread unsigned long long rng;
static unsigned long long more;   /* for the threads gatt.c starts */
static unsigned rnd(unsigned n)
{
    if (!rng)
        rng = __atomic_add_fetch(&more, 0x9E3779B97F4A7C15ULL, __ATOMIC_RELAXED) | 1;
    rng ^= rng << 13;
    rng ^= rng >> 7;
    rng ^= rng << 17;
    return n ? (unsigned)((rng >> 11) % n) : 0;
}
static bool chance(unsigned per_mille) { return rnd(1000) < per_mille; }

static void fail(const char *what)
{
    fprintf(stderr, "FAILED: %s\n", what);
    abort();
}

/* ---- the clock, faster ---- */

Uint64 ble_ticks(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return ((Uint64)t.tv_sec * 1000000 + (Uint64)t.tv_nsec / 1000) * SCALE / 1000;
}

void SDL_Delay(Uint32 ms) { usleep(ms * 1000 / SCALE + 1); }

bool __real_SDL_WaitConditionTimeout(SDL_Condition *c, SDL_Mutex *m, Sint32 ms);
bool __wrap_SDL_WaitConditionTimeout(SDL_Condition *c, SDL_Mutex *m, Sint32 ms)
{
    return __real_SDL_WaitConditionTimeout(c, m, ms / SCALE + 1);
}

int __real_poll(struct pollfd *p, nfds_t n, int ms);
int __wrap_poll(struct pollfd *p, nfds_t n, int ms) { return __real_poll(p, n, ms < 0 ? ms : ms / SCALE + 1); }

/* SDL's atomics are inside the library, where the thread sanitizer sees none
   of them. These are the same calls, where it does. */
int SDL_SetAtomicInt(SDL_AtomicInt *a, int v) { return __atomic_exchange_n(&a->value, v, __ATOMIC_SEQ_CST); }
int SDL_GetAtomicInt(SDL_AtomicInt *a) { return __atomic_load_n(&a->value, __ATOMIC_SEQ_CST); }
void SDL_LockSpinlock(SDL_SpinLock *l)
{
    while (__atomic_exchange_n(l, 1, __ATOMIC_ACQUIRE))
        usleep(1);
}
void SDL_UnlockSpinlock(SDL_SpinLock *l) { __atomic_store_n(l, 0, __ATOMIC_RELEASE); }

/* ---- what bus.c gives ---- */

static int quiet;
bool ble_bus_peer(Uint64 address, struct ble_peer *peer)
{
    struct ble_peer p = { address, 0xAABBCCDDEEFFULL, true, false, false };
    if (chance(20))
        return false;
    p.paired = chance(300);
    (*peer) = p;
    return true;
}
void ble_bus_quiet(bool q) { __atomic_add_fetch(&quiet, q ? 1 : -1, __ATOMIC_SEQ_CST); }
bool ble_bus_pair(Uint64 a, int ms, SDL_AtomicInt *c) { (void)a, (void)ms, (void)c; return true; }
bool ble_bus_unpair(Uint64 a, SDL_AtomicInt *c) { (void)a, (void)c; return true; }
bool ble_bus_disconnect(Uint64 a, SDL_AtomicInt *c) { (void)a, (void)c; return true; }

/* ---- the device ---- */

struct entry { unsigned handle, end; unsigned type; Uint8 uuid[16]; int uuid_size; Uint8 properties; unsigned value; };
#define ENTRIES 24
static struct entry table[ENTRIES];
static int entries;
static int broken_now;   /* the device breaks the protocol */
static bool full;        /* it often stops reading */
#define broken __atomic_load_n(&broken_now, __ATOMIC_RELAXED)
static __thread int slow; /* per mille of answers given late */

static const Uint8 services16[3] = { 0xA0, 0xA1, 0xA2 };

static void put(Uint8 *b, unsigned v) { b[0] = (Uint8)v; b[1] = (Uint8)(v >> 8); }
static unsigned get(const Uint8 *b) { return b[0] | b[1] << 8; }

/* Three services of four characteristics each. Some UUIDs are of 16 bytes,
   and one characteristic of each service has no client configuration. */
static void make_table(void)
{
    unsigned h = 1;
    for (int s = 0; s < 3; s++) {
        struct entry *service = &table[entries++];
        service->handle = h++;
        service->type = 0x2800;
        service->uuid_size = s == 1 ? 16 : 2;
        for (int i = 0; i < 16; i++)
            service->uuid[i] = (Uint8)(0x30 + i + s);
        if (s != 1) {
            service->uuid[0] = services16[s];
            service->uuid[1] = 0xFE;
        }
        for (int c = 0; c < 4; c++) {
            struct entry *e = &table[entries++];
            e->handle = h++;
            e->type = 0x2803;
            e->value = h++;
            e->uuid_size = c & 1 ? 16 : 2;
            for (int i = 0; i < 16; i++)
                e->uuid[i] = (Uint8)(0x80 + i + 16 * s + c);
            e->properties = c == 0 ? 0x10 : c == 1 ? 0x08 | 0x10 : c == 2 ? 0x02 | 0x04 : 0x3A;
            if (c != 2) {
                e = &table[entries++];
                e->handle = h++;
                e->type = 0x2902;
            }
        }
        service->end = s == 2 ? 0xFFFF : h - 1;
    }
}

/* What a value reads as: its handle, four times */
static int value_of(unsigned handle, Uint8 *out)
{
    int n = 8;
    for (int i = 0; i < n; i += 2)
        put(out + i, handle);
    return n;
}

static int right_answer(const Uint8 *q, int n, Uint8 *a, int mtu)
{
    unsigned start = n >= 5 ? get(q + 1) : 0, end = n >= 5 ? get(q + 3) : 0;
    int size = 0;
    a[0] = 0x01;
    a[1] = q[0];
    put(a + 2, start);
    a[4] = 0x0A;
    if (q[0] == 0x02) {
        a[0] = 0x03;
        put(a + 1, (unsigned)mtu);
        return 3;
    }
    if (q[0] == 0x10 || q[0] == 0x08) {
        size = 2;
        int each = 0;
        for (int i = 0; i < entries; i++) {
            const struct entry *e = &table[i];
            if (e->handle < start || e->handle > end || e->type != get(q + 5))
                continue;
            int want = (q[0] == 0x10 ? 4 : 5) + e->uuid_size;
            if (each && (want != each || size + each > mtu))
                break;
            each = want;
            put(a + size, e->handle);
            if (q[0] == 0x10) {
                put(a + size + 2, e->end);
                memcpy(a + size + 4, e->uuid, (size_t)e->uuid_size);
            } else {
                a[size + 2] = e->properties;
                put(a + size + 3, e->value);
                memcpy(a + size + 5, e->uuid, (size_t)e->uuid_size);
            }
            size += each;
        }
        if (!each)
            return 5;
        a[0] = (Uint8)(q[0] + 1);
        a[1] = (Uint8)each;
        return size;
    }
    if (q[0] == 0x04) {
        size = 2;
        for (int i = 0; i < entries && size + 4 <= mtu; i++)
            if (table[i].type == 0x2902 && table[i].handle >= start && table[i].handle <= end) {
                put(a + size, table[i].handle);
                put(a + size + 2, 0x2902);
                size += 4;
            }
        if (size == 2)
            return 5;
        a[0] = 0x05;
        a[1] = 1;
        return size;
    }
    if (q[0] == 0x0A) {
        a[0] = 0x0B;
        return 1 + value_of(start ? start : get(q + 1), a + 1);
    }
    if (q[0] == 0x0C) {
        a[4] = 0x07;
        return 5;
    }
    if (q[0] == 0x12) {
        a[0] = 0x13;
        return 1;
    }
    a[4] = 0x06;
    return 5;
}

static int bad_answer(const Uint8 *q, int n, Uint8 *a, int size, int mtu)
{
    static const Uint8 codes[] = { 0x01, 0x03, 0x05, 0x07, 0x09, 0x0B, 0x0D, 0x0F, 0x11, 0x13, 0x17, 0x19, 0x1B, 0x1D, 0x23,
                                   0x02, 0x04, 0x08, 0x10, 0x00, 0x1E, 0x52, 0xFF };
    (void)n;
    switch (rnd(12)) {
    case 0: return 1 + (int)rnd((unsigned)size);                     /* cut short */
    case 1: a[rnd((unsigned)size)] ^= (Uint8)(1 << rnd(8)); return size;
    case 2: if (size > 1) a[1] = (Uint8)rnd(256); return size;        /* another entry length */
    case 3: if (size > 1) a[1] = (Uint8)rnd(8); return size;
    case 4: for (int i = 2; i < size; i++) a[i] = 0; return size;     /* handles of 0 */
    case 5: for (int i = 2; i < size; i++) a[i] = 0xFF; return size;  /* handles of FFFF */
    case 6: a[0] = codes[rnd(sizeof codes)]; return size;
    case 7: a[0] = 0x01; a[1] = q[0]; return (int)(1 + rnd(5));       /* an error cut short */
    case 8: size = 1 + (int)rnd(600); for (int i = 1; i < size; i++) a[i] = (Uint8)rnd(256); return size;
    case 9: size = mtu; for (int i = 5; i < size; i++) a[i] = (Uint8)rnd(256); return size; /* always a full packet */
    case 10: if (size > 5) { put(a + 2, rnd(65536)); } return size;
    default: return 0;                                               /* no answer */
    }
}

struct peer { int fd; unsigned long long seed; };

static unsigned tags;            /* one for each write, in its first bytes */
static unsigned heard[1 << 16];  /* those the device has read */
static int links_made;

static void push(int fd, const Uint8 *p, int n)
{
    struct pollfd w = { fd, POLLOUT, 0 };
    while (send(fd, p, (size_t)n, MSG_NOSIGNAL | MSG_DONTWAIT) < 0 && errno == EAGAIN)
        __real_poll(&w, 1, 5);
}

static void tell_value(int fd)
{
    Uint8 v[700];
    const struct entry *e;
    do
        e = &table[rnd(chance(700) ? 8 : (unsigned)entries)];   /* mostly of the first service, the one in use */
    while (e->type != 0x2803);
    if (chance(200)) {                       /* several at once */
        int n = 1;
        v[0] = 0x23;
        for (int i = 0; i < 3; i++) {
            put(v + n, e->value);
            put(v + n + 2, 8);
            n += 4 + value_of(e->value, v + n + 4);
        }
        if (broken && chance(300))
            n = 1 + (int)rnd((unsigned)n);
        if (broken && chance(300))
            put(v + 3, rnd(65536));
        push(fd, v, n);
        return;
    }
    v[0] = chance(300) ? 0x1D : 0x1B;
    put(v + 1, e->value);
    int n = 3 + value_of(e->value, v + 3);
    if (broken && chance(200))
        n = 1 + (int)rnd((unsigned)n);
    if (broken && chance(100))
        n = 3 + (int)rnd(600);
    push(fd, v, n);
}

static void *play(void *data)
{
    struct peer *p = data;
    int fd = p->fd, mtu = 23;
    rng = p->seed;
    free(p);
    slow = chance(500) ? 0 : 60;
    const unsigned talk = chance(500) ? 0 : 1 + rnd(400);
    const unsigned wrong = broken ? 20 + rnd(400) : 0;
    const unsigned leave = chance(500) ? 0 : 1 + rnd(30);
    const unsigned deaf = full ? 60 + rnd(100) : chance(200) ? 10 + rnd(50) : 0;
    const int asked = chance(200) ? 23 : chance(500) ? 247 : 185;
    for (;;) {
        Uint8 q[700], a[900];
        struct pollfd w = { fd, POLLIN, 0 };
        if (leave && chance(leave))
            break;
        if (deaf && chance(deaf))
            usleep((3000 / SCALE + rnd(full ? 200 : 60)) * 1000);       /* it reads nothing, and the socket fills */
        while (talk && chance(talk))
            tell_value(fd);
        if (broken && chance(5)) {
            int n = 1 + (int)rnd(300);
            for (int i = 0; i < n; i++)
                a[i] = (Uint8)rnd(256);
            push(fd, a, n);
        }
        if (chance(5)) {
            const Uint8 ask[] = { 0x10, 1, 0, 0xFF, 0xFF, 0, 0x28 };   /* it asks this end too */
            push(fd, ask, chance(500) ? 7 : 1 + (int)rnd(7));
        }
        int ready = __real_poll(&w, 1, 2);
        if (ready <= 0)
            continue;
        ssize_t n = recv(fd, q, sizeof q, MSG_DONTWAIT);
        if (n < 0 && errno == EAGAIN)
            continue;
        if (n <= 0)
            break;
        if ((q[0] == 0x12 || q[0] == 0x52) && n >= 7) {
            unsigned tag = get(q + 3) | get(q + 5) << 16;
            __atomic_store_n(&heard[tag & 0xFFFF], tag, __ATOMIC_SEQ_CST);
        }
        if (q[0] & 0x40 || q[0] & 1 || q[0] == 0x1E)   /* a command, an answer or a confirmation */
            continue;
        int size = right_answer(q, (int)n, a, q[0] == 0x02 ? asked : mtu);
        if (q[0] == 0x02)
            mtu = asked < 247 ? asked : 247;
        if (slow && chance((unsigned)slow))
            usleep((3000 / SCALE + rnd(60)) * 1000);       /* past the request's end */
        if (wrong && chance(wrong)) {
            size = bad_answer(q, (int)n, a, size, mtu);
            if (!size)
                continue;
            if (chance(200))
                push(fd, a, size);
        }
        push(fd, a, size);
    }
    close(fd);
    return NULL;
}

/* ---- the socket ---- */

#define FDS 4096
static int other_end[FDS];

int __real_setsockopt(int fd, int level, int name, const void *v, socklen_t n);

int __wrap_socket(int domain, int type, int protocol)
{
    int pair[2];
    (void)domain, (void)type, (void)protocol;
    if (chance(5)) {
        errno = EMFILE;
        return -1;
    }
    if (socketpair(AF_UNIX, SOCK_SEQPACKET | SOCK_CLOEXEC | SOCK_NONBLOCK, 0, pair) < 0)
        fail("socketpair");
    if (chance(full ? 900 : 300)) {
        int small = 1;
        __real_setsockopt(pair[0], SOL_SOCKET, SO_SNDBUF, &small, sizeof small);
    }
    other_end[pair[0]] = pair[1];
    return pair[0];
}

int __wrap_bind(int fd, const struct sockaddr *a, socklen_t n)
{
    (void)a, (void)n;
    if (chance(5)) {
        close(other_end[fd]);
        errno = EADDRNOTAVAIL;
        return -1;
    }
    return 0;
}

int __wrap_setsockopt(int fd, int level, int name, const void *v, socklen_t n)
{
    (void)fd, (void)level, (void)name, (void)v, (void)n;
    return 0;
}

int __wrap_connect(int fd, const struct sockaddr *a, socklen_t n)
{
    (void)a, (void)n;
    if (chance(100)) {
        close(other_end[fd]);
        errno = chance(500) ? EBUSY : ECONNREFUSED;
        return -1;
    }
    __atomic_add_fetch(&links_made, 1, __ATOMIC_SEQ_CST);
    struct peer *p = malloc(sizeof *p);
    pthread_t thread;
    pthread_attr_t detached;
    p->fd = other_end[fd];
    p->seed = (rng ^ ((unsigned long long)rnd(1u << 30) << 20)) | 1;
    pthread_attr_init(&detached);
    pthread_attr_setdetachstate(&detached, PTHREAD_CREATE_DETACHED);
    if (pthread_create(&thread, &detached, play, p))
        fail("pthread_create");
    pthread_attr_destroy(&detached);
    if (chance(500)) {
        errno = EINPROGRESS;
        return -1;
    }
    return 0;
}

/* ---- the driver's side ---- */

static struct { long opened, found, subscribed, reads, read_ok, writes, write_ok, values, remade, wrong_read; } did;
#define COUNT(field) __atomic_add_fetch(&did.field, 1, __ATOMIC_RELAXED)

struct inbox { SDL_BLEGATTDevice *device; int calls; };

static void take_value(void *userdata, int index, const Uint8 *data, size_t length)
{
    volatile Uint8 sum = 0;
    struct inbox *inbox = userdata;
    __atomic_add_fetch(&inbox->calls, 1, __ATOMIC_SEQ_CST);
    for (size_t i = 0; i < length; i++)
        sum = (Uint8)(sum + data[i]);
    /* The thread that calls this is the one that takes the link down */
    if (inbox->device && !SDL_BLEGATT_IsConnected(inbox->device))
        fail("a value reaches the driver while its link is down");
    if (index < 0 || index >= SDL_BLE_MAX_CHARS)
        fail("a value for a characteristic that is not");
    if (!broken && length != 8)
        fail("a value of another length");
    COUNT(values);
}

static void *cancel_later(void *data)
{
    SDL_AtomicInt *cancel = data;
    struct timespec t = { 0, 1000000 + (long)((uintptr_t)cancel % 97) * 700000 };
    nanosleep(&t, NULL);
    SDL_SetAtomicInt(cancel, 1);
    return NULL;
}

static SDL_BLEFamily family;

static void make_family(void)
{
    /* The UUIDs as written, the first byte first, from the table's */
    family.name = "made-up";
    family.nservices = 3;
    family.has_alternate = true;
    SDL_BLEUUID alternate = SDL_BLE_UUID16_INIT(0xFD, 0x01);
    family.alternate = alternate;
    int s = -1, c = 0;
    for (int i = 0; i < entries; i++) {
        const struct entry *e = &table[i];
        SDL_BLEUUID u = SDL_BLE_UUID16_INIT(e->uuid[1], e->uuid[0]);
        if (e->uuid_size == 16)
            for (int b = 0; b < 16; b++)
                u.bytes[b] = e->uuid[15 - b];
        if (e->type == 0x2800)
            family.services[++s] = u;
        if (e->type == 0x2803 && c < SDL_BLE_MAX_CHARS) {
            family.characteristics[c].service = (uint8_t)s;
            family.characteristics[c++].uuid = u;
        }
    }
    family.ncharacteristics = c;
}

struct writer { SDL_BLEGATTLink *link; SDL_AtomicInt *cancel; unsigned long long seed; };

static void *write_on(void *data)
{
    struct writer *w = data;
    rng = w->seed;
    for (int i = 0; i < 20; i++) {
        Uint8 bytes[300];
        size_t n = rnd(20);
        if (chance(100))
            n = rnd(sizeof bytes);
        memset(bytes, i, sizeof bytes);
        COUNT(writes);
        if (SDL_BLEGATT_Write(w->link, (int)rnd(10) - 1, bytes, n, chance(500), w->cancel))
            COUNT(write_ok);
    }
    return NULL;
}

static void generic_episode(void)
{
    SDL_AtomicInt *lost = calloc(2, sizeof *lost), *cancel = lost + 1;
    struct inbox *inbox = calloc(1, sizeof *inbox);
    bool bonded, retained, found[SDL_BLE_MAX_CHARS];
    Uint8 properties[SDL_BLE_MAX_CHARS];
    pthread_t canceler;
    const bool cancels = chance(300);
    if (cancels)
        pthread_create(&canceler, NULL, cancel_later, cancel);
    SDL_BLEGATTLink *link = SDL_BLEGATT_Open(ADDRESS, lost, cancel, &bonded, &retained);
    if (link) {
        COUNT(opened);
        for (int round = 0; round < 3 && !SDL_GetAtomicInt(lost); round++) {
            if (!SDL_BLEGATT_Discover(link, &family, found, properties, cancel))
                break;
            COUNT(found);
            for (int i = 0; i < family.ncharacteristics; i++) {
                Uint8 error;
                if (SDL_BLEGATT_Subscribe(link, i, 1, &error, take_value, inbox, cancel) == SDL_BLE_STATUS_SUCCESS)
                    COUNT(subscribed);
            }
            struct writer w = { link, cancel, rng ^ 0x5555 };
            pthread_t writing;
            pthread_create(&writing, NULL, write_on, &w);
            for (int i = 0; i < 20; i++) {
                Uint8 value[64];
                size_t n = rnd(sizeof value + 1);
                int index = (int)rnd(8);
                COUNT(reads);
                if (SDL_BLEGATT_Read(link, index, value, &n, cancel)) {
                    COUNT(read_ok);
                    if (n > sizeof value)
                        fail("a read of more than its room");
                    if (!broken) {
                        /* The value names its handle, so an answer of another request shows */
                        unsigned handle = 0;
                        for (int e = 0, c = 0; e < entries; e++)
                            if (table[e].type == 0x2803 && c++ == index)
                                handle = table[e].value;
                        if (n != 8 || get(value) != handle)
                            fail("the answer of another request");
                    }
                }
            }
            pthread_join(writing, NULL);
        }
        if (chance(500))
            ble_bus_pair(ADDRESS, 1, cancel);
        SDL_BLEGATT_Close(link);
    }
    if (cancels)
        pthread_join(canceler, NULL);
    while (ble_linked(ADDRESS))
        usleep(200);
    free(lost);        /* gatt.c writes to it no more once the link has closed */
    free(inbox);
}

typedef __x_ABI_CWindows_CDevices_CBluetooth_CIBluetoothLEDevice Device;
typedef __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattDeviceService3 Service;
typedef __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattCharacteristic Characteristic;

static GUID guid_of(const SDL_BLEUUID *u)
{
    GUID g;
    g.Data1 = (Uint32)u->bytes[0] << 24 | (Uint32)u->bytes[1] << 16 | (Uint32)u->bytes[2] << 8 | u->bytes[3];
    g.Data2 = (Uint16)(u->bytes[4] << 8 | u->bytes[5]);
    g.Data3 = (Uint16)(u->bytes[6] << 8 | u->bytes[7]);
    memcpy(g.Data4, &u->bytes[8], 8);
    return g;
}

/* As the Switch 2 driver goes: a session keeps the link, a lost one is made
   again, and the services are found anew with the same callbacks */
static void session_episode(void)
{
    SDL_AtomicInt *lost = calloc(2, sizeof *lost), *cancel = lost + 1;
    struct inbox *inbox = calloc(1, sizeof *inbox);
    pthread_t canceler;
    const bool cancels = chance(300);
    if (cancels)
        pthread_create(&canceler, NULL, cancel_later, cancel);
    Device *device = SDL_BLEGATT_OpenDevice(ADDRESS, cancel);
    if (device) {
        void *third = NULL, *handler = NULL;
        EventRegistrationToken status = { 0 }, token = { 0 };
        SDL_BLEGATTSession *session = SDL_BLEGATT_OpenSession(device, cancel);
        ble_device_interface(device, &third);
        SDL_BLEGATT_AddStatusHandler(device, lost, &status);
        COUNT(opened);
        inbox->device = device;
        for (int round = 0; round < 4 && !SDL_GetAtomicInt(cancel); round++) {
            GUID service_id[2] = { guid_of(&family.alternate), guid_of(&family.services[0]) };
            const unsigned which = rnd(4);   /* 1 and 3 take a write with an answer */
            GUID id = guid_of(&family.characteristics[which].uuid);
            const int made = __atomic_load_n(&links_made, __ATOMIC_SEQ_CST);   /* what is found goes with its link */
            Service *service = SDL_BLEGATT_FindService(third, service_id, 2, 3, "the device", cancel);
            Characteristic *c = service ? SDL_BLEGATT_FindCharacteristic(service, &id, cancel) : NULL;
            if (c) {
                COUNT(found);
                bool on = handler ? SDL_BLEGATT_ReAddValueHandler(c, handler, &token)
                                  : (handler = SDL_BLEGATT_AddValueHandler(c, take_value, inbox, 0, &token)) != NULL;
                if (on && SDL_BLEGATT_EnableNotifications(c, cancel))
                    COUNT(subscribed);
                for (int i = 0; i < 10; i++) {
                    Uint8 bytes[100] = { 0 };
                    const unsigned tag = __atomic_add_fetch(&tags, 1, __ATOMIC_SEQ_CST);
                    const bool whole = chance(700), ask = chance(500);
                    put(bytes, tag);
                    put(bytes + 2, tag >> 16);
                    COUNT(writes);
                    if (!SDL_BLEGATT_WriteCharacteristic(c, bytes, whole ? 4 + (int)rnd(17) : (int)rnd(100), ask, cancel))
                        continue;
                    COUNT(write_ok);
                    if (!whole || !ask || !(which & 1) || broken || !SDL_BLEGATT_IsConnected(device) ||
                        __atomic_load_n(&heard[tag & 0xFFFF], __ATOMIC_SEQ_CST) == tag)
                        continue;
                    usleep(50000);   /* a hang-up counts as completed, once the reading thread sees it */
                    if (SDL_BLEGATT_IsConnected(device) && __atomic_load_n(&links_made, __ATOMIC_SEQ_CST) == made)
                        fail("a write is called completed that the device never got");
                }
                /* The driver keeps it until it has the link again, half the time here */
                if (on && chance(500))
                    ble_characteristic_unwatch(c, token.value);
            }
            ble_service_release(service);
            /* A lost link is up again within the time the driver gives it */
            if (SDL_SetAtomicInt(lost, 0)) {
                Uint64 end = ble_ticks() + 12000;
                while (!SDL_BLEGATT_IsConnected(device) && ble_ticks() < end && !SDL_GetAtomicInt(cancel))
                    SDL_Delay(50);
                if (SDL_BLEGATT_IsConnected(device))
                    COUNT(remade);
            }
            ble_characteristic_unwatch(c, token.value);
            ble_characteristic_release(c);
        }
        ble_device_unwatch(device, status.value);
        SDL_BLEGATT_CloseSession(session);
        ble_device_release(third);
        ble_device_release(device);
    }
    if (cancels)
        pthread_join(canceler, NULL);
    while (ble_linked(ADDRESS))
        usleep(200);
    free(lost);
    free(inbox);
}

static int open_files(void)
{
    int n = 0;
    DIR *d = opendir("/proc/self/fd");
    while (readdir(d))
        n++;
    closedir(d);
    return n;
}

int main(int argc, char **argv)
{
    unsigned long long seed = argc > 1 ? strtoull(argv[1], NULL, 0) : 1;
    int episodes = argc > 2 ? atoi(argv[2]) : 100, mode = argc > 3 ? atoi(argv[3]) : 2;
    full = mode == 3;
    rng = seed * 0x9E3779B97F4A7C15ULL | 1;
    more = rng;
    make_table();
    make_family();
    const int before = open_files();
    for (int i = 0; i < episodes; i++) {
        __atomic_store_n(&broken_now, mode == 2 ? i & 1 : mode == 1, __ATOMIC_RELAXED);
        if (chance(500))
            generic_episode();
        else
            session_episode();
        if (__atomic_load_n(&quiet, __ATOMIC_SEQ_CST) != 0)
            fail("the search stays off");
        /* The device's threads end by themselves once the socket closes */
        for (int waited = 0; open_files() != before; waited++) {
            if (waited > 5000)
                fail("a file stays open");
            usleep(1000);
        }
    }
    printf("seed %llu: %d episodes, opened %ld, found %ld, subscribed %ld, reads %ld of %ld, writes %ld of %ld, values %ld, "
           "links made again %ld\n",
           seed, episodes, did.opened, did.found, did.subscribed, did.read_ok, did.reads, did.write_ok, did.writes, did.values,
           did.remade);
    return 0;
}
