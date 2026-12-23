/* /dev/raw-gadget for a kernel that has no raw_gadget and no dummy_hcd, and
   has the USB/IP host controller (vhci_hcd, drivers/usb/usbip), such as the
   Linux that runs inside Windows. The stand-ins that serve a USB device
   through Raw Gadget run on it unchanged, those of this folder and persona.c
   (tools/usb-gadget):

       gcc -O1 -shared -fPIC -o raw-gadget-vhci.so raw-gadget-vhci.c -pthread
       LD_PRELOAD=./raw-gadget-vhci.so ./usio-board

   A program that opens /dev/raw-gadget gets one end of a socket pair. RUN
   hands the other end to the host controller, which asks for transfers on it
   (Documentation/usb/usbip_protocol.rst), and a thread sorts them by
   endpoint. The calls answer as drivers/usb/gadget/legacy/raw_gadget.c does:
   EVENT_FETCH gives CONNECT and then each control request, EP0_WRITE,
   EP0_READ and EP0_STALL end the last one fetched, and EP_WRITE and EP_READ
   wait for a transfer of their endpoint. A signal ends a wait with EINTR.
   GET_STATUS and the feature requests are answered here, as the kernel's
   device controllers answer them (dummy_hcd.c, handle_control_request).

   An interrupt endpoint ends one transfer in each interval of its
   descriptor, as a host polls it.

   What differs from Raw Gadget: the names of the controller and its driver
   are not looked at. There are no reset, suspend and resume events. A write
   of either side ends the other side's read even when its last packet is
   full. Isochronous endpoints, SuperSpeed and halting are not made.

   Run as root with vhci-hcd loaded. The device goes when the program ends or
   closes its gadget. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <endian.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/eventfd.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

#define VHCI "/sys/devices/platform/vhci_hcd.0/"
#define MAX_GADGETS 8
#define MAX_ENDPOINTS 31
#define MAX_TRANSFER 65536

struct header
{
    uint32_t command, number, device, in, endpoint;
    union
    {
        struct
        {
            uint32_t flags, length, start, packets, interval;
            uint8_t setup[8];
        } submit;
        struct
        {
            uint32_t status, length;
        } result;
        uint32_t unlinked, unlink_status;
        uint8_t all[28];
    };
};

struct transfer
{
    struct transfer *next;
    uint32_t number;
    int length, at;
    uint8_t setup[8];
    uint8_t data[];
};

/* The transfers that wait on one endpoint. WAKE counts them. */
struct queue
{
    int wake;
    struct transfer *first, **last;
};

struct endpoint
{
    struct queue waiting;
    uint8_t address;
    bool on;
    long long period, next;
};

struct gadget
{
    int host, peer, speed;
    bool running;
    struct queue events;
    struct transfer *asked; /* the control request the program has fetched */
    struct endpoint endpoints[MAX_ENDPOINTS];
    int count;
    pthread_mutex_t lock, sending;
};

static struct gadget *gadgets[MAX_GADGETS];
static pthread_mutex_t table = PTHREAD_MUTEX_INITIALIZER;

static struct gadget *gadget_of(int fd)
{
    struct gadget *g = NULL;
    pthread_mutex_lock(&table);
    for (int i = 0; i < MAX_GADGETS && !g; i++)
        if (gadgets[i] && gadgets[i]->host == fd)
            g = gadgets[i];
    pthread_mutex_unlock(&table);
    return g;
}

static long long now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1000000000LL + t.tv_nsec;
}

static void queue_init(struct queue *q)
{
    q->wake = eventfd(0, EFD_SEMAPHORE | EFD_NONBLOCK | EFD_CLOEXEC);
    q->first = NULL;
    q->last = &q->first;
}

static void wake(struct queue *q)
{
    uint64_t one = 1;
    if (write(q->wake, &one, sizeof one) < 0)
        perror("raw-gadget-vhci: eventfd");
}

static void put(struct queue *q, struct transfer *t)
{
    t->next = NULL;
    *q->last = t;
    q->last = &t->next;
    wake(q);
}

/* Takes one transfer out of a queue, by its number or the first one. */
static struct transfer *pull(struct queue *q, const uint32_t *number)
{
    for (struct transfer **at = &q->first; *at; at = &(*at)->next) {
        struct transfer *t = *at;
        if (number && t->number != *number)
            continue;
        *at = t->next;
        if (!*at)
            q->last = at;
        return t;
    }
    return NULL;
}

/* Waits until the queue may hold a transfer. False with errno at a signal. */
static bool wait_for(struct queue *q)
{
    uint64_t one;
    struct pollfd p = { q->wake, POLLIN, 0 };
    if (poll(&p, 1, -1) < 0)
        return false;
    if (read(q->wake, &one, sizeof one) < 0 && errno != EAGAIN)
        return false;
    return true;
}

static bool all_of(int fd, void *data, size_t length)
{
    for (size_t at = 0; at < length;) {
        ssize_t n = read(fd, (uint8_t *)data + at, length - at);
        if (n < 0 && errno == EINTR)
            continue;
        if (n <= 0)
            return false;
        at += (size_t)n;
    }
    return true;
}

static void give(struct gadget *g, const void *data, size_t length)
{
    for (size_t at = 0; at < length;) {
        ssize_t n = send(g->host, (const uint8_t *)data + at, length - at, MSG_NOSIGNAL);
        if (n < 0 && errno == EINTR)
            continue;
        if (n <= 0)
            return;
        at += (size_t)n;
    }
}

/* Ends one transfer. LENGTH is what came in, or what was taken. */
static void answer(struct gadget *g, uint32_t number, int status, const void *data, int length)
{
    struct header h = { .command = htobe32(3), .number = htobe32(number) };
    h.result.status = htobe32((uint32_t)status);
    h.result.length = htobe32((uint32_t)length);
    pthread_mutex_lock(&g->sending);
    give(g, &h, sizeof h);
    if (data && length)
        give(g, data, (size_t)length);
    pthread_mutex_unlock(&g->sending);
}

/* ---- the host's side ---- */

static struct endpoint *endpoint_at(struct gadget *g, int address)
{
    for (int i = 0; i < g->count; i++)
        if (g->endpoints[i].on && g->endpoints[i].address == address)
            return &g->endpoints[i];
    return NULL;
}

/* A transfer for an endpoint the program has not enabled yet waits in the
   place of that address. */
static struct queue *queue_at(struct gadget *g, int address)
{
    struct endpoint *e = endpoint_at(g, address);
    if (e)
        return &e->waiting;
    for (int i = 0; i < g->count; i++)
        if (g->endpoints[i].address == address)
            return &g->endpoints[i].waiting;
    if (g->count == MAX_ENDPOINTS)
        return NULL;
    e = &g->endpoints[g->count++];
    memset(e, 0, sizeof *e);
    queue_init(&e->waiting);
    e->address = (uint8_t)address;
    return &e->waiting;
}

/* The requests a device controller answers without its driver. */
static bool answered_here(struct gadget *g, const struct transfer *t)
{
    if ((t->setup[0] & USB_TYPE_MASK) != USB_TYPE_STANDARD)
        return false;
    if (t->setup[1] == USB_REQ_GET_STATUS)
        answer(g, t->number, 0, (t->setup[0] & USB_RECIP_MASK) == USB_RECIP_DEVICE ? "\1\0" : "\0\0", 2);
    else if (t->setup[1] == USB_REQ_SET_FEATURE || t->setup[1] == USB_REQ_CLEAR_FEATURE)
        answer(g, t->number, 0, NULL, 0);
    else
        return false;
    return true;
}

static void take_back(struct gadget *g, uint32_t request, uint32_t number)
{
    struct header h = { .command = htobe32(4), .number = htobe32(request) };
    struct transfer *t = pull(&g->events, &number);
    if (!t && g->asked && g->asked->number == number) {
        t = g->asked;
        g->asked = NULL;
    }
    for (int i = 0; i < g->count && !t; i++)
        t = pull(&g->endpoints[i].waiting, &number);
    if (t)
        h.unlink_status = htobe32((uint32_t)-ECONNRESET);
    free(t);
    pthread_mutex_lock(&g->sending);
    give(g, &h, sizeof h);
    pthread_mutex_unlock(&g->sending);
}

static void *serve(void *argument)
{
    struct gadget *g = argument;
    struct header h;
    while (all_of(g->host, &h, sizeof h)) {
        uint32_t number = be32toh(h.number);
        if (be32toh(h.command) != 1) {
            pthread_mutex_lock(&g->lock);
            take_back(g, number, be32toh(h.unlinked));
            pthread_mutex_unlock(&g->lock);
            continue;
        }
        int length = (int)be32toh(h.submit.length), endpoint = (int)be32toh(h.endpoint);
        bool in = h.in != 0;
        uint32_t packets = be32toh(h.submit.packets);
        if (length < 0 || length > MAX_TRANSFER || (packets && packets != UINT32_MAX)) {
            fprintf(stderr, "raw-gadget-vhci: a transfer of %d bytes in %u packets is not made\n", length, packets);
            break;
        }
        struct transfer *t = calloc(1, sizeof *t + (size_t)(in ? 0 : length));
        if (!t || (!in && !all_of(g->host, t->data, (size_t)length)))
            break;
        t->number = number;
        t->length = length;
        memcpy(t->setup, h.submit.setup, 8);
        pthread_mutex_lock(&g->lock);
        struct queue *q = endpoint ? queue_at(g, endpoint | (in ? USB_DIR_IN : 0)) : &g->events;
        if (!endpoint && answered_here(g, t))
            free(t);
        else if (q)
            put(q, t);
        pthread_mutex_unlock(&g->lock);
    }
    fprintf(stderr, "raw-gadget-vhci: the host controller is gone\n");
    return NULL;
}

/* The first free port of the high-speed hub takes the device. */
static int run(struct gadget *g)
{
    int port, state, free_port = -1;
    char line[256];
    pthread_t thread;
    sigset_t every, old;
    FILE *status = fopen(VHCI "status", "re"), *file = fopen(VHCI "attach", "we");
    if (!status || !file) {
        perror("raw-gadget-vhci: vhci_hcd");
        return -1;
    }
    while (free_port < 0 && fgets(line, sizeof line, status))
        if (sscanf(line, "hs %d %d", &port, &state) == 2 && state == 4)
            free_port = port;
    fclose(status);
    struct transfer *connect = calloc(1, sizeof *connect);
    if (!connect)
        return -1;
    put(&g->events, connect);
    fprintf(file, "%d %d %d %d", free_port, g->peer, 0x10001 + free_port, g->speed);
    if (fclose(file) || free_port < 0) {
        perror("raw-gadget-vhci: attach");
        return -1;
    }
    close(g->peer);
    g->peer = -1;
    g->running = true;
    /* The program's signals are for its own threads. */
    sigfillset(&every);
    pthread_sigmask(SIG_BLOCK, &every, &old);
    int failed = pthread_create(&thread, NULL, serve, g);
    pthread_sigmask(SIG_SETMASK, &old, NULL);
    if (failed)
        return -1;
    pthread_detach(thread);
    return 0;
}

/* ---- the program's side ---- */

/* CONNECT is the transfer with no number, which the host controller never
   gives one of its own. */
static int fetch(struct gadget *g, struct usb_raw_event *event)
{
    for (;;) {
        if (!wait_for(&g->events))
            return -1;
        pthread_mutex_lock(&g->lock);
        struct transfer *t = pull(&g->events, NULL);
        if (t && t->number) {
            uint32_t n = event->length < 8 ? event->length : 8;
            event->type = USB_RAW_EVENT_CONTROL;
            event->length = n;
            memcpy(event->data, t->setup, n);
            free(g->asked);
            g->asked = t;
        } else if (t) {
            event->type = USB_RAW_EVENT_CONNECT;
            event->length = 0;
            free(t);
        }
        pthread_mutex_unlock(&g->lock);
        if (t)
            return 0;
    }
}

static int end_control(struct gadget *g, struct usb_raw_ep_io *io, bool in, bool stall)
{
    pthread_mutex_lock(&g->lock);
    struct transfer *t = g->asked;
    if (!t || (!stall && in != ((t->setup[0] & USB_DIR_IN) != 0))) {
        pthread_mutex_unlock(&g->lock);
        errno = EBUSY;
        return -1;
    }
    g->asked = NULL;
    pthread_mutex_unlock(&g->lock);
    int n = 0;
    if (stall) {
        answer(g, t->number, -EPIPE, NULL, 0);
    } else {
        n = (int)io->length < t->length ? (int)io->length : t->length;
        if (!in)
            memcpy(io->data, t->data, (size_t)n);
        answer(g, t->number, 0, in ? io->data : NULL, in ? n : t->length);
    }
    free(t);
    return n;
}

static int enable(struct gadget *g, const struct usb_endpoint_descriptor *d)
{
    pthread_mutex_lock(&g->lock);
    int handle = -1;
    if (queue_at(g, d->bEndpointAddress))
        for (int i = 0; i < g->count; i++)
            if (g->endpoints[i].address == d->bEndpointAddress)
                handle = i;
    if (handle >= 0) {
        struct endpoint *e = &g->endpoints[handle];
        int interval = d->bInterval < 1 ? 1 : d->bInterval;
        e->on = true;
        e->next = 0;
        e->period = (d->bmAttributes & USB_ENDPOINT_XFERTYPE_MASK) != USB_ENDPOINT_XFER_INT ? 0
                    : g->speed == USB_SPEED_HIGH ? 125000LL << ((interval > 16 ? 16 : interval) - 1)
                                                 : interval * 1000000LL;
    }
    pthread_mutex_unlock(&g->lock);
    if (handle < 0)
        errno = EBUSY;
    return handle;
}

static struct endpoint *endpoint_for(struct gadget *g, unsigned handle)
{
    if (handle < (unsigned)g->count && g->endpoints[handle].on)
        return &g->endpoints[handle];
    errno = EINVAL;
    return NULL;
}

/* Waits for the endpoint's next interval. False with errno at a signal. */
static bool pace(struct endpoint *e)
{
    long long left = e->next - now();
    struct timespec t = { left / 1000000000LL, left % 1000000000LL };
    if (e->period && left > 0 && ppoll(NULL, 0, &t, NULL) < 0)
        return false;
    e->next = e->period ? now() + e->period - (left < 0 && left > -e->period ? -left : 0) : 0;
    return true;
}

/* One write fills as many of the host's reads as it needs, and one read
   takes no more than one of the host's writes. */
static int move(struct gadget *g, struct usb_raw_ep_io *io, bool in)
{
    struct endpoint *e = endpoint_for(g, io->ep);
    int done = 0;
    if (!e || in != ((e->address & USB_DIR_IN) != 0)) {
        errno = EINVAL;
        return -1;
    }
    if (!pace(e))
        return -1;
    for (;;) {
        if (!wait_for(&e->waiting))
            return -1;
        pthread_mutex_lock(&g->lock);
        if (!e->on) {
            pthread_mutex_unlock(&g->lock);
            errno = ESHUTDOWN;
            return -1;
        }
        struct transfer *t = pull(&e->waiting, NULL);
        if (t && !in && t->length - t->at > (int)io->length) {
            /* The rest waits for the next read. */
            memcpy(io->data, t->data + t->at, io->length);
            t->at += (int)io->length;
            t->next = e->waiting.first;
            e->waiting.first = t;
            if (!t->next)
                e->waiting.last = &t->next;
            wake(&e->waiting);
            pthread_mutex_unlock(&g->lock);
            return (int)io->length;
        }
        pthread_mutex_unlock(&g->lock);
        if (!t)
            continue;
        if (!in) {
            int n = t->length - t->at;
            memcpy(io->data, t->data + t->at, (size_t)n);
            answer(g, t->number, 0, NULL, t->length);
            free(t);
            return n;
        }
        int n = (int)io->length - done < t->length ? (int)io->length - done : t->length;
        answer(g, t->number, 0, io->data + done, n);
        free(t);
        done += n;
        if (done == (int)io->length)
            return done;
    }
}

static int disable(struct gadget *g, unsigned handle)
{
    struct endpoint *e = endpoint_for(g, handle);
    if (!e)
        return -1;
    pthread_mutex_lock(&g->lock);
    e->on = false;
    wake(&e->waiting);
    pthread_mutex_unlock(&g->lock);
    return 0;
}

/* The endpoints a controller could give, each address once. */
static int list(struct usb_raw_eps_info *info)
{
    memset(info, 0, sizeof *info);
    for (int i = 0; i < USB_RAW_EPS_NUM_MAX; i++) {
        struct usb_raw_ep_info *e = &info->eps[i];
        bool in = i % 2 == 0;
        snprintf((char *)e->name, sizeof e->name, "ep%d%s", i / 2 + 1, in ? "in" : "out");
        e->addr = (uint32_t)(i / 2 + 1);
        e->caps.type_bulk = e->caps.type_int = 1;
        e->caps.dir_in = in;
        e->caps.dir_out = !in;
        e->limits.maxpacket_limit = 1024;
    }
    return USB_RAW_EPS_NUM_MAX;
}

static int open_gadget(void)
{
    int pair[2], at = 0;
    struct gadget *g = calloc(1, sizeof *g);
    if (!g || socketpair(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, pair)) {
        free(g);
        return -1;
    }
    g->host = pair[0];
    g->peer = pair[1];
    g->speed = USB_SPEED_HIGH;
    queue_init(&g->events);
    pthread_mutex_init(&g->lock, NULL);
    pthread_mutex_init(&g->sending, NULL);
    pthread_mutex_lock(&table);
    while (at < MAX_GADGETS && gadgets[at])
        at++;
    if (at < MAX_GADGETS)
        gadgets[at] = g;
    pthread_mutex_unlock(&table);
    if (at < MAX_GADGETS)
        return g->host;
    close(pair[0]);
    close(pair[1]);
    free(g);
    errno = EBUSY;
    return -1;
}

int ioctl(int fd, unsigned long request, ...)
{
    static int (*next)(int, unsigned long, ...);
    va_list more;
    va_start(more, request);
    void *with = va_arg(more, void *);
    va_end(more);
    struct gadget *g = gadget_of(fd);
    if (!g) {
        if (!next)
            next = (int (*)(int, unsigned long, ...))dlsym(RTLD_NEXT, "ioctl");
        return next(fd, request, with);
    }
    if (!g->running && request != USB_RAW_IOCTL_INIT && request != USB_RAW_IOCTL_RUN) {
        errno = EINVAL;
        return -1;
    }
    switch (request) {
    case USB_RAW_IOCTL_INIT:
        g->speed = ((struct usb_raw_init *)with)->speed;
        if (g->speed == USB_SPEED_FULL || g->speed == USB_SPEED_HIGH || g->speed == USB_SPEED_LOW)
            return 0;
        break;
    case USB_RAW_IOCTL_RUN:
        return run(g);
    case USB_RAW_IOCTL_EVENT_FETCH:
        return fetch(g, with);
    case USB_RAW_IOCTL_EP0_WRITE:
        return end_control(g, with, true, false);
    case USB_RAW_IOCTL_EP0_READ:
        return end_control(g, with, false, false);
    case USB_RAW_IOCTL_EP0_STALL:
        return end_control(g, NULL, false, true);
    case USB_RAW_IOCTL_EP_ENABLE:
        return enable(g, with);
    case USB_RAW_IOCTL_EP_DISABLE:
        return disable(g, (unsigned)(uintptr_t)with);
    case USB_RAW_IOCTL_EP_WRITE:
        return move(g, with, true);
    case USB_RAW_IOCTL_EP_READ:
        return move(g, with, false);
    case USB_RAW_IOCTL_CONFIGURE:
    case USB_RAW_IOCTL_VBUS_DRAW:
        return 0;
    case USB_RAW_IOCTL_EPS_INFO:
        return list(with);
    }
    errno = EINVAL;
    return -1;
}

int close(int fd)
{
    static int (*next)(int);
    if (!next)
        next = (int (*)(int))dlsym(RTLD_NEXT, "close");
    /* The thread still reads the socket, so its end is what tells the host
       controller. */
    if (gadget_of(fd)) {
        shutdown(fd, SHUT_RDWR);
        pthread_mutex_lock(&table);
        for (int i = 0; i < MAX_GADGETS; i++)
            if (gadgets[i] && gadgets[i]->host == fd)
                gadgets[i] = NULL;
        pthread_mutex_unlock(&table);
        return 0;
    }
    return next(fd);
}

#define OPENS(name)                                                                                                    \
    int name(const char *path, int flags, ...)                                                                        \
    {                                                                                                                  \
        static int (*next)(const char *, int, ...);                                                                    \
        va_list more;                                                                                                  \
        va_start(more, flags);                                                                                         \
        mode_t mode = flags & (O_CREAT | O_TMPFILE) ? va_arg(more, mode_t) : 0;                                        \
        va_end(more);                                                                                                  \
        if (!strcmp(path, "/dev/raw-gadget"))                                                                          \
            return open_gadget();                                                                                      \
        if (!next)                                                                                                     \
            next = (int (*)(const char *, int, ...))dlsym(RTLD_NEXT, #name);                                           \
        return next(path, flags, mode);                                                                                \
    }

OPENS(open)
OPENS(open64)

int __open_2(const char *path, int flags)
{
    return open(path, flags);
}

int __open64_2(const char *path, int flags)
{
    return open64(path, flags);
}
