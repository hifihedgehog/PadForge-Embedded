/* Runs the gadget bridge (../usb-gadget/usbip-gadget.c) with no board. This
   program plays the device on the bridge's USB/IP socket and the computer
   behind Raw Gadget, both from persona files (../usb-gadget/persona.py), one
   for each device on the cable. A session ends with a stop at a random
   moment, as the box stops the bridge when a controller comes or goes.

   The device behaves in one of four ways:
     fair   it answers every command as HIDMaestro's device does
     quiet  from a random moment on it answers nothing and stays connected
     cut    it closes the connection at a random moment, now and then inside
            an answer
     wild   some of its answers carry random lengths, numbers, statuses and
            commands, or come twice, and in one session of three its
            descriptors have wrong bytes
   Every session has to end within a second of the stop, with no report of a
   sanitizer. A session of cut has to end by itself. The computer enumerates
   the device, asks random things, resets, unplugs and goes quiet, and now and
   then the bridge's main thread loses the core just before it blocks.

   gcc -g -O1 -fsanitize=address,undefined -fno-sanitize-recover=undefined \
       -pthread -o bridge-play bridge-play.c
   ASAN_OPTIONS=detect_leaks=0 ./bridge-play fair|quiet|cut|wild SECONDS SEED PERSONA...

   A persona is a file, gamepad:FILE for an Xbox 360 pad in a composite, or
   midi for a MIDI function.

   With the thread sanitizer, whose sessions end with threads still running:
   gcc -g -O1 -fsanitize=thread -pthread -o bridge-play-tsan bridge-play.c
   TSAN_OPTIONS=report_thread_leaks=0:atexit_sleep_ms=0 setarch -R ./bridge-play-tsan ...

   A line that starts with "bad" names the session that failed, what was wrong
   and its log. After five of them, or when the time is up, a last line counts
   the sessions, and the exit status is 1 when any failed. */
#define _GNU_SOURCE
#include <endian.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>

static FILE *rig_fopen(const char *path, const char *mode);
static int rig_open(const char *path, int flags);
static int rig_ioctl(int fd, unsigned long request, void *arg);
static int rig_close(int fd);

#define main bridge_main
#define fopen(path, mode) rig_fopen(path, mode)
#define open(path, flags) rig_open(path, flags)
#define ioctl(fd, request, arg) rig_ioctl(fd, request, (void *)(uintptr_t)(arg))
#define close(fd) rig_close(fd)
#include "../usb-gadget/usbip-gadget.c"
#undef main
#undef fopen
#undef open
#undef ioctl
#undef close

enum how { FAIR, QUIET, CUT, WILD };
static const char *const hows[] = { "fair", "quiet", "cut", "wild" };
static enum how how;

/* What the parent reads of a session. */
struct shared {
    _Atomic long long asked; /* when the stop was sent */
    atomic_int configured, reports, sounds, unlinks, disabled_busy;
};
static struct shared *shared;

static __thread uint64_t dice;

static uint32_t roll(void)
{
    dice ^= dice << 13;
    dice ^= dice >> 7;
    dice ^= dice << 17;
    return (uint32_t)(dice >> 16);
}

static int below(int n)
{
    return (int)(roll() % (uint32_t)n);
}

static void nap_us(int us)
{
    struct timespec t = { us / 1000000, us % 1000000 * 1000L };
    nanosleep(&t, NULL);
}

/* ---- the personas ---- */

struct persona {
    const char *prefix; /* what the bridge takes ahead of the socket: midi:, gamepad: or nothing */
    int speed, midi;
    uint8_t device[18], config[MAX_XFER], strings[32][256], report[8][MAX_XFER];
    int config_len, string_len[32], report_len[8];
};
static struct persona personas[MAX_MEMBERS];
static int npersonas;

static int hex(const char *s, uint8_t *b, int cap)
{
    int n = 0, used;
    unsigned v;
    while (n < cap && sscanf(s, " %2x%n", &v, &used) == 1) {
        b[n++] = (uint8_t)v;
        s += used;
    }
    return n;
}

static void persona_read(const char *path)
{
    static char line[3 * MAX_XFER + 64];
    struct persona *p = &personas[npersonas++];
    p->speed = USB_SPEED_FULL;
    p->prefix = "";
    if (!strcmp(path, "midi")) {
        p->prefix = "midi:";
        p->midi = 1;
        return;
    }
    if (!strncmp(path, "gamepad:", 8)) {
        p->prefix = "gamepad:";
        path += 8;
    }
    FILE *f = fopen(path, "r");
    if (!f) {
        perror(path);
        exit(2);
    }
    while (fgets(line, sizeof line, f)) {
        int k, used = 0;
        if (!strncmp(line, "speed high", 10))
            p->speed = USB_SPEED_HIGH;
        else if (!strncmp(line, "device ", 7))
            hex(line + 7, p->device, sizeof p->device);
        else if (!strncmp(line, p->speed == USB_SPEED_HIGH ? "hs-config " : "fs-config ", 10))
            p->config_len = hex(line + 10, p->config, sizeof p->config);
        else if (sscanf(line, "string %d %n", &k, &used) == 1 && used && k >= 0 && k < 32) {
            p->string_len[k] = 2 + hex(line + used, p->strings[k] + 2, 253);
            p->strings[k][0] = (uint8_t)p->string_len[k];
            p->strings[k][1] = 3;
        } else if (sscanf(line, "report %d %n", &k, &used) == 1 && used && k >= 0 && k < 8)
            p->report_len[k] = hex(line + used, p->report[k], MAX_XFER);
    }
    fclose(f);
    if (p->config_len < 9) {
        fprintf(stderr, "%s has no configuration for its speed\n", path);
        exit(2);
    }
}

/* Descriptors with wrong bytes and wrong lengths. */
static void persona_spoil(struct persona *p)
{
    if (p->midi)
        return;
    for (int n = 1 + below(8); n > 0; n--) {
        int iface = below(8);
        p->config[below(p->config_len)] = (uint8_t)(below(2) ? roll() : (uint32_t)below(12));
        if (p->report_len[iface])
            p->report[iface][below(p->report_len[iface])] = (uint8_t)roll();
    }
    if (below(8) == 0)
        p->config_len = 9 + below(p->config_len - 8);
}

/* ---- the device ---- */

struct parked {
    uint32_t seq;
    int ep, in, length, packets;
    long long due;
};
struct device {
    struct persona *p;
    int listener, sock, silent, nparked;
    struct parked parked[128];
    uint64_t seed;
    long long turn; /* when quiet and cut begin */
};

static int device_send(struct device *d, const uint8_t *b, size_t n)
{
    if (how == CUT && now_ns() >= d->turn) {
        if (send(d->sock, b, (size_t)below((int)n), MSG_NOSIGNAL) < 0) { }
        return -1;
    }
    return send(d->sock, b, n, MSG_NOSIGNAL) == (ssize_t)n ? 0 : -1;
}

static int device_answer(struct device *d, uint32_t seq, int status, int actual, const uint8_t *data, int n, int packets)
{
    static __thread uint8_t b[HEADER_SIZE + 70000];
    if (d->silent)
        return 0;
    memset(b, 0, HEADER_SIZE);
    int command = RET_SUBMIT, twice = 0;
    if (how == WILD && below(200) == 0) {
        switch (below(8)) {
        case 0: actual = (int)roll(); n = below(2000); break;
        case 1: actual = n = below(70000 - 4096); break;
        case 2: seq = roll(); break;
        case 3: seq -= (uint32_t)below(8); break;
        case 4: twice = 1; break;
        case 5: packets = below(2) ? below(4) : (int)roll(); break;
        case 6: status = (int)roll(); break;
        case 7: command = below(6); break;
        }
    }
    put32(b, (uint32_t)command);
    put32(b + 4, seq);
    put32(b + 20, (uint32_t)status);
    put32(b + 24, (uint32_t)actual);
    put32(b + 32, packets ? (uint32_t)packets : NON_ISOCH);
    for (int i = 0; i < n; i++)
        b[HEADER_SIZE + i] = data ? data[i] : (uint8_t)i;
    size_t total = (size_t)(HEADER_SIZE + n);
    if (packets > 0 && packets <= MAX_PACKETS) {
        memset(b + total, 0, (size_t)packets * PACKET_SIZE);
        total += (size_t)packets * PACKET_SIZE;
    }
    if (twice && device_send(d, b, total) < 0)
        return -1;
    return device_send(d, b, total);
}

static int device_control(struct device *d, uint32_t seq, const uint8_t *s, int length)
{
    struct persona *p = d->p;
    int wlength = s[6] | s[7] << 8, kind = s[3], index = s[2], recipient = s[0] & 0x1f;
    const uint8_t *data = NULL;
    static const uint8_t zero[2];
    int n = -1;
    if (s[0] == 0x23)
        d->nparked = 0; /* a port reset drops the reads (UsbipEmulatedDevice.ResetDeviceState) */
    if ((s[0] & 0x60) == 0 && s[1] == USB_REQ_GET_DESCRIPTOR) {
        if (recipient == 0 && kind == USB_DT_DEVICE)
            data = p->device, n = 18;
        else if (recipient == 0 && (kind == USB_DT_CONFIG || kind == USB_DT_OTHER_SPEED_CONFIG))
            data = p->config, n = p->config_len;
        else if (recipient == 0 && kind == USB_DT_STRING && index < 32 && p->string_len[index])
            data = p->strings[index], n = p->string_len[index];
        else if (recipient == 1 && kind == 0x22 && s[4] < 8 && p->report_len[s[4]])
            data = p->report[s[4]], n = p->report_len[s[4]];
    } else if (s[0] & 0x80) {
        if (s[1] == USB_REQ_GET_STATUS || s[1] == USB_REQ_GET_CONFIGURATION || s[1] == USB_REQ_GET_INTERFACE)
            data = zero, n = 2;
        else if (s[1] == 1) /* GET_REPORT */
            n = below(MAX_XFER);
    } else {
        n = 0;
    }
    if (n < 0)
        return device_answer(d, seq, -EPIPE, 0, NULL, 0, 0);
    if (n > wlength)
        n = wlength;
    return s[0] & 0x80 ? device_answer(d, seq, 0, n, data, n, 0) : device_answer(d, seq, 0, length, NULL, 0, 0);
}

static int device_command(struct device *d)
{
    static __thread uint8_t h[HEADER_SIZE], data[MAX_XFER + MAX_PACKETS * PACKET_SIZE];
    if (recv(d->sock, h, sizeof h, MSG_WAITALL) != sizeof h)
        return -1;
    uint32_t command = get32(h), seq = get32(h + 4);
    int in = get32(h + 12) != 0, ep = (int)get32(h + 16), length = (int)get32(h + 24), packets = (int)get32(h + 32);
    if (command == CMD_UNLINK) {
        uint32_t victim = get32(h + 20);
        int found = 0;
        atomic_fetch_add(&shared->unlinks, 1);
        for (int i = 0; i < d->nparked; i++)
            if (d->parked[i].seq == victim) {
                d->parked[i] = d->parked[--d->nparked];
                found = 1;
                break;
            }
        uint8_t r[HEADER_SIZE];
        memset(r, 0, sizeof r);
        put32(r, RET_UNLINK);
        put32(r + 4, how == WILD && below(100) == 0 ? roll() : seq);
        put32(r + 20, found ? (uint32_t)-ECONNRESET : 0);
        return d->silent ? 0 : device_send(d, r, sizeof r);
    }
    if (command != CMD_SUBMIT) {
        printf("rig: the bridge sent command %u\n", command);
        abort();
    }
    if (packets == -1)
        packets = 0;
    int follow = (in ? 0 : length) + packets * PACKET_SIZE;
    if (length < 0 || packets < 0 || follow > (int)sizeof data) {
        printf("rig: the bridge sent a transfer of %d bytes and %d packets\n", length, packets);
        abort();
    }
    if (follow && recv(d->sock, data, (size_t)follow, MSG_WAITALL) != follow)
        return -1;
    if (ep == 0)
        return device_control(d, seq, h + 40, length);
    if (d->nparked == 128) {
        printf("rig: the bridge keeps 128 transfers at the device\n");
        abort();
    }
    long long after = packets ? packets * 1000000LL : !in ? 0 : below(3) ? below(2000) * 1000LL : below(40) * 1000000LL;
    d->parked[d->nparked++] = (struct parked){ seq, ep, in, length, packets, now_ns() + after };
    return 0;
}

static void *device_run(void *arg)
{
    struct device *d = arg;
    dice = d->seed;
    d->sock = accept4(d->listener, NULL, NULL, SOCK_CLOEXEC);
    if (d->sock < 0)
        return NULL;
    uint8_t req[40], rep[8 + DEVICE_BLOCK];
    if (recv(d->sock, req, sizeof req, MSG_WAITALL) != sizeof req)
        goto out;
    if (how != FAIR && below(20) == 0) { /* now and then the import itself goes wrong */
        memset(rep, 0xff, sizeof rep);
        if (how == QUIET)
            pause();
        if (how == WILD && send(d->sock, rep, (size_t)below(sizeof rep), MSG_NOSIGNAL) < 0) { }
        goto out;
    }
    memset(rep, 0, sizeof rep);
    rep[0] = 1, rep[1] = 0x11, rep[3] = 3;
    memcpy(rep + 8, "/play", 5);
    memcpy(rep + 8 + 256, req + 8, 32);
    put32(rep + 8 + 288, 1);
    put32(rep + 8 + 292, (uint32_t)(d - (struct device *)0) & 0xff);
    put32(rep + 8 + 296, (uint32_t)d->p->speed);
    if (send(d->sock, rep, sizeof rep, MSG_NOSIGNAL) != sizeof rep)
        goto out;
    for (;;) {
        long long now = now_ns(), next = now + 1000000000LL;
        if (how == QUIET && now >= d->turn)
            d->silent = 1;
        if (how == CUT && now >= d->turn && below(2))
            break;
        for (int i = 0; i < d->nparked; i++) {
            struct parked k = d->parked[i];
            if (k.due > now) {
                if (k.due < next)
                    next = k.due;
                continue;
            }
            d->parked[i--] = d->parked[--d->nparked];
            int n = k.in ? (k.packets ? k.length : below(64) + 1) : 0;
            if (device_answer(d, k.seq, 0, k.in ? n : k.length, NULL, n, k.packets) < 0)
                goto out;
        }
        if (how != FAIR && how != WILD && next > now + 1000000)
            next = now + 1000000;
        struct pollfd p = { .fd = d->sock, .events = POLLIN };
        struct timespec t = { 0, (long)((next - now) % 1000000000LL) };
        if (ppoll(&p, 1, &t, NULL) > 0 && device_command(d) < 0)
            break;
    }
out:
    if (how != FAIR) {
        long long none = 0;
        atomic_compare_exchange_strong(&shared->asked, &none, now_ns());
    }
    close(d->sock);
    return NULL;
}

/* The box's end of a MIDI function: 4-byte event packets, now and then in
   two pieces. The bridge stays when it closes. */
static void *midi_run(void *arg)
{
    struct device *d = arg;
    dice = d->seed;
    d->sock = accept4(d->listener, NULL, NULL, SOCK_CLOEXEC);
    while (d->sock >= 0 && !(how == CUT && now_ns() >= d->turn)) {
        uint8_t b[256];
        int n = 4 * (1 + below(64)), first = below(4) ? n : 1 + below(n);
        for (int i = 0; i < n; i++)
            b[i] = (uint8_t)roll();
        if (send(d->sock, b, (size_t)first, MSG_NOSIGNAL) < 0)
            break;
        nap_us(below(3000));
        if (first < n && send(d->sock, b + first, (size_t)(n - first), MSG_NOSIGNAL) < 0)
            break;
    }
    if (d->sock >= 0)
        close(d->sock);
    return NULL;
}

/* ---- the computer behind Raw Gadget ---- */

#define RIG_FD 1000
#define RIG_EPS 30
static struct {
    pthread_mutex_t lock;
    int events[2];
    int answered; /* the bridge has done the control request's data or status stage */
    pthread_cond_t cond;
    int gone[RIG_EPS], used[RIG_EPS], busy[RIG_EPS]; /* gone: the host reset the bus since the endpoint came on */
    struct usb_endpoint_descriptor desc[RIG_EPS];
    int ctrl_length;
    uint64_t dice; /* the main thread's */
} rig = { .lock = PTHREAD_MUTEX_INITIALIZER, .cond = PTHREAD_COND_INITIALIZER };

/* The controller's files: a loopback, where Xbox 360 pads join a composite
   (on_loopback), at the speed the first device has. */
static FILE *rig_fopen(const char *path, const char *mode)
{
    static char speed[2][16] = { "full-speed\n", "high-speed\n" }, name[] = "USB_UDC_NAME=dummy_udc\n";
    char *text = strstr(path, "uevent") ? name : speed[personas[0].speed == USB_SPEED_HIGH];
    return strncmp(path, "/sys/", 5) ? fopen(path, mode) : fmemopen(text, strlen(text), "r");
}

static int rig_open(const char *path, int flags)
{
    (void)flags;
    if (strcmp(path, "/dev/raw-gadget"))
        return -1;
    return RIG_FD;
}

static int rig_close(int fd)
{
    return fd == RIG_FD ? 0 : close(fd);
}

static void rig_answered(void)
{
    pthread_mutex_lock(&rig.lock);
    rig.answered = 1;
    pthread_cond_broadcast(&rig.cond);
    pthread_mutex_unlock(&rig.lock);
}

/* A transfer the host makes: the wait for its poll, then its bytes. */
static int rig_transfer(struct usb_raw_ep_io *io, int in)
{
    static __thread uint64_t sown;
    if (!sown) {
        sown = 1;
        dice = (uint64_t)now_ns() | 1;
    }
    int h = io->ep;
    pthread_mutex_lock(&rig.lock);
    if (h >= RIG_EPS || !rig.used[h] || rig.busy[h]) {
        printf("rig: a transfer on endpoint %d, which is %s\n", h, h < RIG_EPS && rig.busy[h] ? "busy" : "off");
        abort();
    }
    int iso = (rig.desc[h].bmAttributes & 3) == USB_ENDPOINT_XFER_ISOC, address_in = (rig.desc[h].bEndpointAddress & 0x80) != 0;
    if (address_in != in) {
        printf("rig: endpoint %d moves the other way\n", h);
        abort();
    }
    rig.busy[h] = 1;
    pthread_mutex_unlock(&rig.lock);
    int err = 0, us = iso ? 1000 : in ? below(1500) : below(3000);
    if (!in && !iso && below(50) == 0)
        us = 200000; /* the host sends nothing for a while */
    while (us > 0 && !err) {
        int step = us < 500 ? us : 500;
        struct timespec t = { 0, step * 1000L };
        if (nanosleep(&t, NULL) < 0)
            err = EINTR;
        us -= step;
        pthread_mutex_lock(&rig.lock);
        if (!err && rig.gone[h])
            err = ESHUTDOWN;
        pthread_mutex_unlock(&rig.lock);
    }
    if (!err && iso && below(40) == 0)
        err = ENODATA;
    int n = (int)io->length;
    if (!err && in) {
        volatile uint8_t sum = 0;
        for (int i = 0; i < n; i++)
            sum = (uint8_t)(sum + io->data[i]);
        atomic_fetch_add(iso ? &shared->sounds : &shared->reports, 1);
    } else if (!err) {
        n = iso ? (n / 8) * 8 : below(n + 1);
        for (int i = 0; i < n; i++)
            io->data[i] = (uint8_t)roll();
        atomic_fetch_add(iso ? &shared->sounds : &shared->reports, 1);
    }
    pthread_mutex_lock(&rig.lock);
    rig.busy[h] = 0;
    pthread_mutex_unlock(&rig.lock);
    if (err) {
        errno = err;
        return -1;
    }
    return n;
}

static int rig_ioctl(int fd, unsigned long request, void *arg)
{
    struct usb_raw_ep_io *io = arg;
    int h, n;
    (void)fd;
    switch (request) {
    case USB_RAW_IOCTL_EVENT_FETCH:
        if (rig.dice % (how == CUT ? 4 : 64) == 0)
            nap_us(how == CUT ? 20000 : 2000); /* another thread has the core before the call begins */
        rig.dice = rig.dice * 6364136223846793005u + 1442695040888963407u;
        rig.dice ^= rig.dice >> 29;
        n = (int)read(rig.events[0], arg, sizeof(struct usb_raw_event) + sizeof(struct usb_ctrlrequest));
        if (n > 0 && ((struct usb_raw_event *)arg)->type == USB_RAW_EVENT_CONTROL) {
            pthread_mutex_lock(&rig.lock);
            rig.ctrl_length = le16toh(((struct usb_ctrlrequest *)((struct usb_raw_event *)arg)->data)->wLength);
            pthread_mutex_unlock(&rig.lock);
        }
        return n < 0 ? -1 : 0;
    case USB_RAW_IOCTL_EP0_READ:
        n = (int)io->length < rig.ctrl_length ? (int)io->length : rig.ctrl_length;
        for (int i = 0; i < n; i++)
            io->data[i] = (uint8_t)i;
        rig_answered();
        return n;
    case USB_RAW_IOCTL_EP0_WRITE:
        n = (int)io->length;
        if (n > rig.ctrl_length || n > 4096) {
            printf("rig: %d bytes for a request of %d\n", n, rig.ctrl_length);
            abort();
        }
        {
            volatile uint8_t sum = 0;
            for (int i = 0; i < n; i++)
                sum = (uint8_t)(sum + io->data[i]);
        }
        rig_answered();
        return n;
    case USB_RAW_IOCTL_EP0_STALL:
        rig_answered();
        return 0;
    case USB_RAW_IOCTL_EP_ENABLE:
        if (!usb_endpoint_maxp(arg)) { /* usb_ep_enable refuses it (udc/core.c) */
            errno = EINVAL;
            return -1;
        }
        pthread_mutex_lock(&rig.lock);
        for (h = 0; h < RIG_EPS && rig.used[h]; h++)
            ;
        if (h < RIG_EPS) {
            memcpy(&rig.desc[h], arg, USB_DT_ENDPOINT_SIZE);
            rig.used[h] = 1;
            rig.gone[h] = rig.busy[h] = 0;
        }
        pthread_mutex_unlock(&rig.lock);
        atomic_fetch_add(&shared->configured, 1);
        errno = EBUSY;
        return h < RIG_EPS ? h : -1;
    case USB_RAW_IOCTL_EP_DISABLE:
        h = (int)(intptr_t)arg;
        pthread_mutex_lock(&rig.lock);
        if (h < 0 || h >= RIG_EPS || !rig.used[h])
            printf("rig: endpoint %d is off already\n", h), abort();
        if (rig.busy[h])
            atomic_fetch_add(&shared->disabled_busy, 1);
        rig.used[h] = 0;
        pthread_mutex_unlock(&rig.lock);
        return 0;
    case USB_RAW_IOCTL_EP_WRITE:
        return rig_transfer(io, 1);
    case USB_RAW_IOCTL_EP_READ:
        return rig_transfer(io, 0);
    default: /* init, run, configure, the bus power and the endpoints' names */
        return 0;
    }
}

static void host_event(uint32_t type, const uint8_t *setup)
{
    struct {
        struct usb_raw_event e;
        uint8_t setup[8];
    } ev;
    memset(&ev, 0, sizeof ev);
    ev.e.type = type;
    ev.e.length = setup ? 8 : 0;
    if (setup)
        memcpy(ev.setup, setup, 8);
    if (type == USB_RAW_EVENT_RESET || type == USB_RAW_EVENT_DISCONNECT) {
        pthread_mutex_lock(&rig.lock);
        for (int h = 0; h < RIG_EPS; h++)
            rig.gone[h] = 1;
        pthread_mutex_unlock(&rig.lock);
    }
    if (write(rig.events[1], &ev, sizeof ev) < 0) { }
}

static void host_request(int type, int request, int value, int index, int length)
{
    uint8_t s[8] = { (uint8_t)type, (uint8_t)request, (uint8_t)value, (uint8_t)(value >> 8), (uint8_t)index,
                     (uint8_t)(index >> 8), (uint8_t)length, (uint8_t)(length >> 8) };
    struct timespec until;
    pthread_mutex_lock(&rig.lock);
    rig.answered = 0;
    pthread_mutex_unlock(&rig.lock);
    host_event(USB_RAW_EVENT_CONTROL, s);
    clock_gettime(CLOCK_REALTIME, &until);
    until.tv_sec += 7;
    pthread_mutex_lock(&rig.lock);
    while (!rig.answered)
        if (pthread_cond_timedwait(&rig.cond, &rig.lock, &until) == ETIMEDOUT)
            break;
    pthread_mutex_unlock(&rig.lock);
}

static void *host_run(void *arg)
{
    dice = *(uint64_t *)arg;
    host_event(USB_RAW_EVENT_CONNECT, NULL);
    for (;;) {
        if (below(2))
            host_event(USB_RAW_EVENT_RESET, NULL);
        host_request(0x80, 6, 0x0100, 0, below(2) ? 64 : 18);
        host_request(0x80, 6, 0x0200, 0, 9);
        host_request(0x80, 6, 0x0200, 0, below(3) ? 4096 : below(600));
        host_request(0x80, 6, 0x0300 + below(4), 0x0409, 255);
        host_request(0x00, 9, 1, 0, 0);
        for (int i = 0; i < 4; i++)
            host_request(0x81, 6, 0x2200, i, 4096);
        for (int turns = below(40); turns > 0; turns--) {
            nap_us(below(4) ? below(300) : below(30000));
            switch (below(12)) {
            case 0: host_request(0x01, 11, below(2), 1 + below(2), 0); break; /* a sound interface's setting */
            case 1: host_request(0xa1, 1, 0x0300 | below(256), below(4), below(4097)); break;
            case 2: host_request(0x21, 9, 0x0200 | below(256), below(4), 1 + below(64)); break;
            case 3: host_request(below(256), below(256), (int)(roll() & 0xffff), (int)(roll() & 0xffff), below(5000)); break;
            case 4: host_request(0x80, 6, 0x0300 + below(256), 0x0409, 255); break;
            case 5: host_request(0x02, 1, 0, below(256), 0); break; /* an endpoint's halt cleared */
            case 6: host_request(0x01, 11, below(4), below(256), 0); break;
            case 7: host_event(USB_RAW_EVENT_SUSPEND, NULL); host_event(USB_RAW_EVENT_RESUME, NULL); break;
            case 8: host_request(0xc0, 0x20, 0, 4, below(256)); break;
            case 9: nap_us(below(4) ? 0 : 3000000); break; /* a game runs: the computer polls and asks nothing else */
            default: break;
            }
        }
        if (below(4) == 0)
            host_event(USB_RAW_EVENT_DISCONNECT, NULL);
        else if (below(4) == 0)
            host_request(0x00, 9, 0, 0, 0);
    }
    return NULL;
}

/* ---- a session ---- */

static void *stop_run(void *arg)
{
    nap_us(*(int *)arg);
    atomic_store(&shared->asked, now_ns());
    kill(getpid(), SIGTERM);
    return NULL;
}

static int session(uint64_t seed, int length_us)
{
    static struct device devices[MAX_MEMBERS];
    static char args[MAX_MEMBERS][160], udc_name[] = "dummy_udc.0";
    static uint64_t host_seed;
    char *argv[MAX_MEMBERS + 3] = { "usbip-gadget", udc_name };
    pthread_t t;
    sigset_t all, old;
    dice = seed;
    sigfillset(&all);
    pthread_sigmask(SIG_BLOCK, &all, &old);
    if (pipe2(rig.events, O_CLOEXEC) < 0)
        return 2;
    int only_midi = 1, spoil = how == WILD && below(3) == 0;
    for (int k = 0; k < npersonas; k++) {
        only_midi &= personas[k].midi;
        if (spoil)
            persona_spoil(&personas[k]);
        struct sockaddr_un a = { .sun_family = AF_UNIX };
        struct device *d = &devices[k];
        snprintf(a.sun_path, sizeof a.sun_path, "/tmp/bridge-play-%d-%d", getpid(), k);
        unlink(a.sun_path);
        d->p = &personas[k];
        d->seed = roll() | 1;
        d->turn = how == QUIET || how == CUT ? now_ns() + below(length_us) * 1000LL : 0;
        d->listener = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
        if (bind(d->listener, (struct sockaddr *)&a, sizeof a) < 0 || listen(d->listener, 4) < 0)
            return 2;
        snprintf(args[k], sizeof args[k], "%s%s%s", d->p->prefix, a.sun_path, d->p->midi ? ",Keys" : "");
        argv[2 + k] = args[k];
        pthread_create(&t, NULL, d->p->midi ? midi_run : device_run, d);
    }
    host_seed = roll() | 1;
    rig.dice = seed;
    pthread_create(&t, NULL, host_run, &host_seed);
    if (how != CUT || only_midi) /* a cut has to end the bridge by itself, and a MIDI function's end does not */
        pthread_create(&t, NULL, stop_run, &length_us);
    pthread_sigmask(SIG_SETMASK, &old, NULL);
    int status = bridge_main(2 + npersonas, argv);
    for (int k = 0; k < npersonas; k++) {
        char path[80];
        snprintf(path, sizeof path, "/tmp/bridge-play-%d-%d", getpid(), k);
        unlink(path);
    }
    fflush(NULL);
    return status;
}

int main(int argc, char **argv)
{
    int seconds = argc > 4 ? atoi(argv[2]) : 0, sessions = 0, bad = 0;
    uint64_t seed = argc > 4 ? strtoull(argv[3], NULL, 0) : 0;
    long long slowest = 0, took_all = 0, total_reports = 0, total_sounds = 0, total_unlinks = 0;
    char log[64];
    for (how = FAIR; how <= WILD && (argc < 5 || strcmp(argv[1], hows[how])); how++)
        ;
    if (argc < 5 || how > WILD || argc - 4 > MAX_MEMBERS) {
        fprintf(stderr, "usage: bridge-play fair|quiet|cut|wild SECONDS SEED PERSONA...\n");
        return 2;
    }
    for (int i = 4; i < argc; i++)
        persona_read(argv[i]);
    shared = mmap(NULL, sizeof *shared, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
    long long end = now_ns() + seconds * 1000000000LL;
    for (; now_ns() < end && bad < 5; sessions++) {
        uint64_t one = seed * 1000003u + (uint64_t)sessions * 7919u + 1;
        memset(shared, 0, sizeof *shared);
        dice = one;
        int length_us = below(3) ? below(60000) : below(16) ? below(1500000) : below(5000000);
        snprintf(log, sizeof log, "/tmp/bridge-play-%d-%d.log", getpid(), sessions);
        fflush(NULL);
        pid_t child = fork();
        if (!child) {
            int out = open(log, O_WRONLY | O_CREAT | O_TRUNC, 0644);
            dup2(out, 1);
            dup2(out, 2);
            exit(session(one, length_us));
        }
        int status = 0, only_midi = 1;
        long long began = now_ns(), over = 0, again = 0;
        for (int k = 0; k < npersonas; k++)
            only_midi &= personas[k].midi;
        while (waitpid(child, &status, WNOHANG) == 0) {
            long long asked = atomic_load(&shared->asked), now = now_ns();
            over = asked ? now - asked : 0;
            if (over > again + 200000000LL && (how != CUT || only_midi)) {
                again = over; /* the box sends its stop again every 200 ms (BoxGadget.StopBridge) */
                kill(child, SIGTERM);
            }
            if (over > 8000000000LL && asked) {
                printf("bad: session %d is still there after 8 s\n", sessions);
                kill(child, SIGKILL);
                waitpid(child, &status, 0);
                break;
            }
            nap_us(1000);
        }
        if (over > slowest)
            slowest = over;
        took_all += now_ns() - began;
        total_reports += shared->reports;
        total_sounds += shared->sounds;
        total_unlinks += shared->unlinks;
        /* 1 is die()'s, for a device that went before the port was up, and a
           stop that comes before the bridge has its handler ends it as well. */
        int died = !(WIFEXITED(status) && WEXITSTATUS(status) <= 1) && !(WIFSIGNALED(status) && WTERMSIG(status) == SIGTERM);
        int late = over > 1000000000LL;
        if (died || late || shared->disabled_busy) {
            bad++;
            printf("bad: %s, session %d, %s%s%s, status %x, %.0f ms after the stop, log %s\n", hows[how], sessions,
                   died ? "it died" : "", late ? " the stop was late" : "",
                   shared->disabled_busy ? " an endpoint was turned off while it moved data" : "", (unsigned)status,
                   over / 1e6, log);
        } else {
            unlink(log);
        }
    }
    printf("%s: %d sessions in %.0f s, %lld reports, %lld sound packets, %lld unlinks, the slowest stop %.0f ms, %d bad\n",
           hows[how], sessions, took_all / 1e9, total_reports, total_sounds, total_unlinks, slowest / 1e6, bad);
    return bad != 0;
}
