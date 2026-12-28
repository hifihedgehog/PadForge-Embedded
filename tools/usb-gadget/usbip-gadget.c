/* Bridges one HIDMaestro USB/IP device to a USB host through Raw Gadget.

   The device is HIDMaestro's own UsbipEmulatedDevice, made by the box's
   program (model/shims/BoundaryHidMaestro.cs) and served on a
   Unix stream socket in the USB/IP wire protocol. This program imports it as
   usbip-win2's host controller imports a device on Windows, then hands every
   request the USB host on the cable makes to the device, and the device's
   answer back to the host. It holds no controller bytes of its own: the
   descriptors, the reports and every answer are the device's. The USB/IP
   headers are usbip-win2's (drivers/ude/proto.cpp and proto_op.h, and the
   field layout HIDMaestro parses in UsbipProtocol.ParseHeader).

   The Raw Gadget side is the init call, the event loop and the
   endpoint threads, which are stopped with SIGUSR1 before their endpoints are
   disabled (raw-gadget examples/keyboard.c, usb-proxy proxy.cpp
   terminate_eps). Control requests are handed on as usb-proxy hands them to a
   real device (proxy.cpp ep0_loop). An IN request goes to the device, and the
   answer is written to the host, or the request stalls when the device
   answers with an error. A request without data is acked or stalled by the
   device's answer. A request with OUT data is read first, which acks it,
   since the gadget layer gives no data without acking, then handed on.
   bMaxPacketSize0 is served as 64, the packet size of dwc2's control
   endpoint, in the device descriptor and the qualifier, as usb-proxy serves
   it. SET_CONFIGURATION goes to the device, then the configuration's alt-0
   endpoints are enabled, and the request is acked once their threads run, as
   usb-proxy acks it.

   dwc2 answers SET_ADDRESS, GET_STATUS and the standard feature requests
   itself (drivers/usb/dwc2/gadget.c dwc2_hsotg_process_control), so those
   never reach the device, as UDE answers SET_ADDRESS itself on Windows. dwc2
   reports a bus reset as a disconnect. Either event stops the endpoints,
   cancels the reads still waiting at the device with CMD_UNLINK, and resets
   the device with the hub request usbip-win2 sends on a port reset,
   SET_FEATURE(PORT_RESET) to USB_RT_PORT (device_ioctl.cpp make_reset_port).
   The device answers it by going back to its unconfigured state
   (UsbipEmulatedDevice.HandleControl and ResetDeviceState).

   One thread per IN endpoint submits a read to the device, waits for the
   answer, and writes it to the host. The write returns once the host has
   taken it. A read waits at the device until the device has something to
   send, as a URB waits at a real device. One thread per OUT endpoint reads
   what the host sends and submits it to the device. A host that sleeps
   suspends the bus, and both wait for it to come back (bus_wait).

   A sound card's isochronous endpoints belong to alternate settings. The
   host's SET_INTERFACE stops the interface's endpoints, goes to the device,
   and starts the endpoints of the setting it names. Each has two threads:
   one that only takes the host's packets, or gives it packets, on time, and
   one that carries them to or from the device (struct stream).

   The bridge declares the PID Block Load and Pool reports that Linux's PID
   driver needs in the report descriptor it serves (pid_patch_at), unless
   PADFORGE_PID_REPORTS=0 is in its environment.

   Usage: usbip-gadget UDC {[gamepad:]SOCKET[,BUSID] | midi:PATH,NAME}... [--trace FILE]
   A socket argument midi:PATH,NAME is a MIDI function the bridge serves,
   and gamepad:PATH[,BUSID] an Xbox 360 pad that presents its game
   controller interface alone (strip_to_gamepad).
          usbip-gadget --probe SOCKET
          usbip-gadget --rest UDC
   UDC is the controller's name under /sys/class/udc. Raw Gadget binds to
   it under the gadget name in its uevent file (read_udc_driver). Run it with
   Raw Gadget loaded and no other gadget bound to the controller, as root or as
   any user who can open /dev/raw-gadget (tools/box-install). The
   device's speed from the import reply is the speed the gadget asks dwc2
   for. SIGINT or SIGTERM ends the program, and so does the end of the
   connection to the device, which disconnects the gadget from the host.

   With --trace each IN endpoint that sent reports prints once a second how
   many, the spread of the gaps between them, and how long the device took to
   answer each read, and a sound endpoint prints what it moved. The box keeps
   the bridge's lines on its card, so without --trace a quiet controller
   prints none. --trace /dev/null gives these lines alone.

   --trace also writes a line to FILE for each report the host takes: the
   CLOCK_BOOTTIME time in nanoseconds when the write returned, the endpoint,
   the length and the first 16 bytes. A sender that logs its send times on the
   same clock gives the other half of the time from a reading to the host's
   read of the report that carries it.

   --probe imports the device and prints its descriptors, strings, HID report
   descriptors and the reports of its interrupt IN endpoints, without Raw
   Gadget (see probe() for its summary line and exit status).

   --rest takes the controller's data line off the bus after a boot (rest()). */
#define _GNU_SOURCE
#include <endian.h>
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <poll.h>
#include <sched.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <time.h>
#include <unistd.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>

#define MAX_XFER 4096 /* the longest answer the device gives: a descriptor */
#define MAX_SLOTS 64
#define MAX_EPS 16
#define IN_LENGTH 1024 /* the buffer each IN read offers the device */
#define CONTROL_TIMEOUT_MS 5000 /* Windows' and Linux's control transfer timeout */
#define HIST_US 10000 /* times of 10 ms or more share the last bin */

/* USB/IP, as usbip-win2's proto.h and proto_op.h number it. */
#define USBIP_VERSION 0x0111
#define OP_REQ_IMPORT 0x8003
#define OP_REP_IMPORT 0x0003
#define CMD_SUBMIT 1
#define CMD_UNLINK 2
#define RET_SUBMIT 3
#define RET_UNLINK 4
#define HEADER_SIZE 48
#define DEVICE_BLOCK 312 /* usbip_usb_device */
#define URB_DIR_IN 0x200
#define NON_ISOCH 0xffffffffu /* number_of_packets of a transfer that is not isochronous */
#define URB_ISO_ASAP 0x2      /* its first packet goes in the next free interval (usb.h) */
#define PACKET_SIZE 16        /* a packet's descriptor: offset, length, actual length, status */
#define MAX_PACKETS 16        /* the packets of one isochronous transfer */
#define NO_ANSWER (-1000)

static long long now_ns(void)
{
    struct timespec t;
    clock_gettime(CLOCK_BOOTTIME, &t);
    return (long long)t.tv_sec * 1000000000LL + t.tv_nsec;
}

static double now_s(void)
{
    return now_ns() / 1e9;
}

static void die(const char *what, const char *detail)
{
    fprintf(stderr, "usbip-gadget: %s%s%s\n", what, detail ? ": " : "", detail ? detail : "");
    exit(1);
}

static void put32(uint8_t *p, uint32_t v)
{
    p[0] = (uint8_t)(v >> 24);
    p[1] = (uint8_t)(v >> 16);
    p[2] = (uint8_t)(v >> 8);
    p[3] = (uint8_t)v;
}

static uint32_t get32(const uint8_t *p)
{
    return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3];
}

static uint16_t get16(const uint8_t *p)
{
    return (uint16_t)(p[0] << 8 | p[1]);
}

static void hexline(const char *what, const uint8_t *b, size_t n)
{
    char text[3 * 256 + 1] = "";
    size_t k = 0;
    for (size_t i = 0; i < n && i < 256; i++)
        k += (size_t)snprintf(text + k, sizeof text - k, " %02x", b[i]);
    printf("%.6f %s%s%s\n", now_s(), what, text, n > 256 ? " ..." : "");
}

/* ---- the USB/IP client ---- */

/* An imported device, one for each socket on the command line. With more
   than one the host gets one composite device that carries them all. Each
   has its own connection, reader and send lock. Sequence numbers come from
   one counter, so a number names its slot among all of them. */
#define MAX_MEMBERS 7
struct member {
    int index, sock;
    int midi;          /* a USB MIDI function the bridge serves itself (midi_member) */
    int gamepad_alone; /* an Xbox 360 pad's game controller interface alone (strip_to_gamepad) */
    char name[64];     /* a MIDI function's product string */
    uint32_t devid;
    int speed;
    pthread_mutex_t send_lock;
    uint8_t device_desc[USB_DT_DEVICE_SIZE];
    uint8_t config_desc[MAX_XFER];
    int config_len;
};
static struct member members[MAX_MEMBERS];
static int nmembers;
static int device_speed; /* the speed the gadget asks the controller for */
static pthread_t main_thread;
static atomic_int stop; /* set by the signal handler and by the reader threads */

/* A command sent to the device and not yet answered. The table, the
   sequence numbers and link_down are guarded by table_lock. The reader thread
   writes a slot's data while it is outstanding and nobody else reads it until
   done is set. */
enum slot_kind { FREE, SUBMIT, UNLINK };

struct slot {
    enum slot_kind kind;
    struct member *m;
    uint32_t seqnum, victim;
    int ep, in, done, dropped;
    int status, actual, stored;
    pthread_cond_t cond;
    uint8_t data[MAX_XFER];
};

static struct slot slots[MAX_SLOTS];
static pthread_mutex_t table_lock = PTHREAD_MUTEX_INITIALIZER;
static uint32_t next_seq = 1;
static int link_down;

static void slots_init(void)
{
    pthread_condattr_t a;
    pthread_condattr_init(&a);
    pthread_condattr_setclock(&a, CLOCK_MONOTONIC);
    for (int i = 0; i < MAX_SLOTS; i++)
        pthread_cond_init(&slots[i].cond, &a);
    pthread_condattr_destroy(&a);
}

static int send_all(struct member *m, const uint8_t *b, size_t n)
{
    while (n) {
        ssize_t k = send(m->sock, b, n, MSG_NOSIGNAL);
        if (k < 0) {
            if (errno == EINTR)
                continue;
            return -1;
        }
        b += k;
        n -= (size_t)k;
    }
    return 0;
}

static int read_all(struct member *m, uint8_t *b, size_t n)
{
    while (n) {
        ssize_t k = read(m->sock, b, n);
        if (k < 0 && errno == EINTR)
            continue;
        if (k <= 0)
            return -1;
        b += k;
        n -= (size_t)k;
    }
    return 0;
}

/* Caller holds table_lock. */
static struct slot *slot_free_locked(void)
{
    for (int i = 0; i < MAX_SLOTS; i++)
        if (slots[i].kind == FREE)
            return &slots[i];
    return NULL;
}

/* Caller holds table_lock. */
static struct slot *slot_find_locked(uint32_t seqnum)
{
    for (int i = 0; i < MAX_SLOTS; i++)
        if (slots[i].kind != FREE && slots[i].seqnum == seqnum)
            return &slots[i];
    return NULL;
}

/* Caller holds table_lock. */
static void link_lost_locked(void)
{
    if (link_down)
        return;
    link_down = 1;
    for (int i = 0; i < MAX_SLOTS; i++)
        pthread_cond_broadcast(&slots[i].cond);
}

/* Sends CMD_SUBMIT: the 48-byte header, then the OUT data. A transfer that is
   not isochronous carries number_of_packets -1, which HIDMaestro's command
   loop tells apart from an isochronous one (UsbipServer.Connection
   CommandLoop), and an IN transfer carries URB_DIR_IN in its flags, as
   usbip-win2 sends them. With PACKETS above 0 the transfer is isochronous:
   that many packets of one length, whose descriptors follow the data.
   Returns the slot the answer lands in, or NULL. */
static struct slot *submit_packets(struct member *m, int ep, int in, const uint8_t setup[8], const uint8_t *out,
                                   int length, int interval, int packets)
{
    static const uint8_t no_setup[8];
    uint8_t h[HEADER_SIZE + MAX_XFER + MAX_PACKETS * PACKET_SIZE];
    struct slot *s;
    if ((!in && length > MAX_XFER) || packets > MAX_PACKETS)
        return NULL;
    pthread_mutex_lock(&table_lock);
    if (link_down || !(s = slot_free_locked())) {
        if (!link_down)
            printf("%.6f no free slot for a transfer on endpoint %d\n", now_s(), ep);
        pthread_mutex_unlock(&table_lock);
        return NULL;
    }
    s->kind = SUBMIT;
    s->m = m;
    s->seqnum = next_seq++;
    s->ep = ep;
    s->in = in;
    s->done = s->dropped = 0;
    s->status = s->actual = s->stored = 0;
    put32(h, CMD_SUBMIT);
    put32(h + 4, s->seqnum);
    put32(h + 8, m->devid);
    put32(h + 12, in ? 1 : 0);
    put32(h + 16, (uint32_t)ep);
    pthread_mutex_unlock(&table_lock);
    put32(h + 20, (in ? URB_DIR_IN : 0) | (packets > 0 ? URB_ISO_ASAP : 0));
    put32(h + 24, (uint32_t)length);
    put32(h + 28, 0);
    put32(h + 32, packets > 0 ? (uint32_t)packets : NON_ISOCH);
    put32(h + 36, (uint32_t)interval);
    memcpy(h + 40, setup ? setup : no_setup, 8);
    size_t n = HEADER_SIZE;
    if (!in && length > 0) {
        memcpy(h + n, out, (size_t)length);
        n += (size_t)length;
    }
    for (int i = 0; i < packets; i++, n += PACKET_SIZE) {
        put32(h + n, (uint32_t)(i * (length / packets)));
        put32(h + n + 4, (uint32_t)(length / packets));
        put32(h + n + 8, 0);
        put32(h + n + 12, 0);
    }
    pthread_mutex_lock(&m->send_lock);
    int r = send_all(m, h, n);
    pthread_mutex_unlock(&m->send_lock);
    if (r < 0) {
        pthread_mutex_lock(&table_lock);
        link_lost_locked();
        pthread_mutex_unlock(&table_lock);
    }
    return s;
}

static struct slot *submit(struct member *m, int ep, int in, const uint8_t setup[8], const uint8_t *out, int length,
                           int interval)
{
    return submit_packets(m, ep, in, setup, out, length, interval, 0);
}

/* Waits for a slot's answer. With keep, the wait also ends when *keep goes to
   0, and with timeout_ms above 0 when the time is up. Without keep it ends
   when the bridge is told to stop, which it looks at every 100 ms: a device
   the box takes away in the middle of a control transfer never answers, and
   the bridge then held up the slot's next device for the whole 5 s. Returns
   0 with the answer, or -1 when the wait ended first: the slot is then left
   to the reader, which frees it when the answer comes, and the caller may
   cancel it with cancel(). */
static int await(struct slot *s, const atomic_int *keep, int timeout_ms, int *status, uint8_t *data, int cap, int *actual)
{
    struct timespec until;
    if (timeout_ms > 0) {
        clock_gettime(CLOCK_MONOTONIC, &until);
        until.tv_sec += timeout_ms / 1000;
        until.tv_nsec += (long)(timeout_ms % 1000) * 1000000L;
        if (until.tv_nsec >= 1000000000L) {
            until.tv_sec++;
            until.tv_nsec -= 1000000000L;
        }
    }
    pthread_mutex_lock(&table_lock);
    while (!s->done && !link_down && (keep ? atomic_load(keep) : !stop)) {
        struct timespec look;
        int last = timeout_ms > 0;
        if (!keep) {
            clock_gettime(CLOCK_MONOTONIC, &look);
            look.tv_nsec += 100000000L;
            if (look.tv_nsec >= 1000000000L) {
                look.tv_sec++;
                look.tv_nsec -= 1000000000L;
            }
            last = last && (until.tv_sec < look.tv_sec
                            || (until.tv_sec == look.tv_sec && until.tv_nsec <= look.tv_nsec));
        }
        int r = last  ? pthread_cond_timedwait(&s->cond, &table_lock, &until)
                : keep ? pthread_cond_wait(&s->cond, &table_lock)
                       : pthread_cond_timedwait(&s->cond, &table_lock, &look);
        if (r == ETIMEDOUT && last)
            break;
    }
    if (!s->done) {
        s->dropped = 1;
        pthread_mutex_unlock(&table_lock);
        return -1;
    }
    int n = s->stored < cap ? s->stored : cap;
    if (data && n > 0)
        memcpy(data, s->data, (size_t)n);
    *status = s->status;
    if (actual)
        *actual = data ? n : s->actual;
    s->kind = FREE;
    pthread_mutex_unlock(&table_lock);
    return 0;
}

static int slot_done(struct slot *s)
{
    pthread_mutex_lock(&table_lock);
    int done = s->done;
    pthread_mutex_unlock(&table_lock);
    return done;
}

/* Sends CMD_UNLINK for a transfer whose waiter gave up, as a host controller
   cancels a URB. The device answers -ECONNRESET when the transfer was still
   waiting, and then sends no RET_SUBMIT for it, or 0 after the RET_SUBMIT it
   already sent (UsbipEmulatedDevice.HandleUnlink, usbip_protocol.rst). */
static void cancel(struct slot *s)
{
    uint8_t h[HEADER_SIZE];
    struct slot *u;
    struct member *m;
    memset(h, 0, sizeof h);
    pthread_mutex_lock(&table_lock);
    if (link_down || s->kind != SUBMIT || s->done || !s->dropped || !(u = slot_free_locked())) {
        pthread_mutex_unlock(&table_lock);
        return;
    }
    /* Once the lock is free the reader may free the slot, and another device
       of the port may take it, so the device is noted here. */
    u->kind = UNLINK;
    u->m = m = s->m;
    u->seqnum = next_seq++;
    u->victim = s->seqnum;
    u->done = u->dropped = 0;
    put32(h, CMD_UNLINK);
    put32(h + 4, u->seqnum);
    put32(h + 8, m->devid);
    put32(h + 12, (uint32_t)s->in);
    put32(h + 16, (uint32_t)s->ep);
    put32(h + 20, s->seqnum);
    pthread_mutex_unlock(&table_lock);
    pthread_mutex_lock(&m->send_lock);
    int r = send_all(m, h, sizeof h);
    pthread_mutex_unlock(&m->send_lock);
    if (r < 0) {
        pthread_mutex_lock(&table_lock);
        link_lost_locked();
        pthread_mutex_unlock(&table_lock);
    }
}

/* Reads and drops N bytes of an answer. */
static int skip(struct member *m, int n)
{
    uint8_t spill[512];
    while (n > 0) {
        int k = n < (int)sizeof spill ? n : (int)sizeof spill;
        if (read_all(m, spill, (size_t)k) < 0)
            return -1;
        n -= k;
    }
    return 0;
}

/* Reads the device's answers. RET_SUBMIT carries the IN data after its
   header, actual_length bytes, and nothing for OUT (UsbipServer.Connection
   SendRetSubmitNonIso). An isochronous one ends with its packets'
   descriptors both ways, the IN data ahead of them without gaps
   (SendRetSubmitIso), and number_of_packets is -1 in any other. The end of
   the connection ends the program. */
static void *reader(void *arg)
{
    struct member *m = arg;
    uint8_t h[HEADER_SIZE];
    unsigned unknown = 0;
    for (;;) {
        if (read_all(m, h, sizeof h) < 0)
            break;
        uint32_t command = get32(h), seqnum = get32(h + 4);
        int status = (int32_t)get32(h + 20), actual = (int32_t)get32(h + 24);
        int packets = (int32_t)get32(h + 32);
        pthread_mutex_lock(&table_lock);
        struct slot *s = slot_find_locked(seqnum);
        if (s && s->done)
            s = NULL; /* answered already, and its waiter may be copying the data */
        pthread_mutex_unlock(&table_lock);
        if (command == RET_SUBMIT) {
            int in = s && s->kind == SUBMIT && s->in;
            if (!s || s->kind != SUBMIT) {
                if (unknown++ < 8)
                    printf("%.6f an answer to %u, which is not outstanding\n", now_s(), seqnum);
            }
            int length = in && actual > 0 ? actual : 0, stored = 0;
            if (length > 0) {
                stored = length < MAX_XFER ? length : MAX_XFER;
                if (read_all(m, s->data, (size_t)stored) < 0 || skip(m, length - stored) < 0)
                    break;
            }
            if (packets > 0 && skip(m, packets * PACKET_SIZE) < 0)
                break;
            if (!s || s->kind != SUBMIT)
                continue;
            pthread_mutex_lock(&table_lock);
            if (s->dropped) {
                s->kind = FREE;
            } else {
                s->status = status;
                s->actual = actual;
                s->stored = stored;
                s->done = 1;
                pthread_cond_broadcast(&s->cond);
            }
            pthread_mutex_unlock(&table_lock);
        } else if (command == RET_UNLINK) {
            /* A RET_SUBMIT the device sent for the transfer comes ahead of
               the RET_UNLINK (UsbipEmulatedDevice.HandleUnlink holds the send
               lock from the read's answer on), so a victim still here gets no
               RET_SUBMIT, whatever the status: a parked bulk read is removed
               with status 0 (HandleUnlink, _parkedBulkLength). */
            pthread_mutex_lock(&table_lock);
            if (s && s->kind == UNLINK) {
                struct slot *v = slot_find_locked(s->victim);
                if (v && v->kind == SUBMIT && !v->done) {
                    if (v->dropped) {
                        v->kind = FREE;
                    } else {
                        v->status = status ? status : -ECONNRESET;
                        v->done = 1;
                        pthread_cond_broadcast(&v->cond);
                    }
                }
                s->kind = FREE;
            }
            pthread_mutex_unlock(&table_lock);
        } else {
            printf("%.6f unexpected command %u from the device\n", now_s(), command);
            break;
        }
    }
    printf("%.6f the connection to device %d ended\n", now_s(), m->index);
    pthread_mutex_lock(&table_lock);
    link_lost_locked();
    pthread_mutex_unlock(&table_lock);
    stop = 1;
    /* A signal that comes just before the main thread blocks is lost, and the
       port then kept a device that is gone until the host's next request. So
       it is sent again every 20 ms until the program ends, as join() does. */
    for (;;) {
        pthread_kill(main_thread, SIGTERM);
        usleep(20000);
    }
    return NULL;
}

/* OP_REQ_IMPORT for BUS, the bus ID HIDMaestro gives the device at its
   index, 1-1 at index 0 (UsbipEmulatedDevice BusIdFor), and its reply: the
   op header, then usbip_usb_device, whose speed, IDs and codes follow its
   path and bus ID (UsbipProtocol.WriteUsbipUsbDevice). */
static void import_device(struct member *m, const char *path, const char *bus)
{
    struct sockaddr_un a;
    uint8_t req[8 + 32], rep[8 + DEVICE_BLOCK];
    if (strlen(path) >= sizeof a.sun_path)
        die("socket path too long", path);
    if (strlen(bus) >= 32)
        die("bus ID too long", bus);
    pthread_mutex_init(&m->send_lock, NULL);
    m->sock = socket(AF_UNIX, SOCK_STREAM, 0);
    if (m->sock < 0)
        die("socket", strerror(errno));
    memset(&a, 0, sizeof a);
    a.sun_family = AF_UNIX;
    strcpy(a.sun_path, path);
    if (connect(m->sock, (struct sockaddr *)&a, sizeof a) < 0)
        die("cannot reach the device", strerror(errno));
    memset(req, 0, sizeof req);
    req[0] = USBIP_VERSION >> 8;
    req[1] = USBIP_VERSION & 0xff;
    req[2] = OP_REQ_IMPORT >> 8;
    req[3] = OP_REQ_IMPORT & 0xff;
    strcpy((char *)req + 8, bus);
    if (send_all(m, req, sizeof req) < 0)
        die("import request", strerror(errno));
    /* A device that is being unplugged never answers, and the box asks the
       bridge to stop then. read_all goes on after a signal, so the wait for
       the answer's first byte is here. */
    struct pollfd answer = { .fd = m->sock, .events = POLLIN };
    while (!stop) {
        int k = poll(&answer, 1, 100);
        if (k > 0 || (k < 0 && errno != EINTR))
            break;
    }
    if (stop)
        die("import reply", "stopped before the device answered");
    if (read_all(m, rep, 8) < 0)
        die("import reply", "the connection closed");
    if (get16(rep + 2) != OP_REP_IMPORT || get32(rep + 4) != 0) {
        fprintf(stderr, "usbip-gadget: import refused: code %04x, status %u\n", get16(rep + 2), get32(rep + 4));
        exit(1);
    }
    if (read_all(m, rep + 8, DEVICE_BLOCK) < 0)
        die("import reply", "the connection closed");
    const uint8_t *d = rep + 8;
    m->devid = get32(d + 288) << 16 | (get32(d + 292) & 0xffff);
    m->speed = (int)get32(d + 296);
    printf("%.6f imported %.32s: %04x:%04x, bcdDevice %04x, speed %d, class %02x/%02x/%02x, "
           "configuration %d of %d, %d interfaces\n",
           now_s(), (const char *)d + 256, get16(d + 300), get16(d + 302), get16(d + 304), m->speed, d[306], d[307],
           d[308], d[309], d[310], d[311]);
}

static void reader_start(struct member *m)
{
    pthread_t t;
    sigset_t block, old;
    sigemptyset(&block);
    sigaddset(&block, SIGINT);
    sigaddset(&block, SIGTERM);
    sigaddset(&block, SIGUSR1);
    pthread_sigmask(SIG_BLOCK, &block, &old);
    if (pthread_create(&t, NULL, reader, m) != 0)
        die("reader thread", NULL);
    pthread_detach(t);
    pthread_sigmask(SIG_SETMASK, &old, NULL);
}

/* One control transfer to the device. Returns its status, 0 or a negative
   errno, or NO_ANSWER when none came in time, and the IN data in buf. */
static int midi_control(struct member *m, const uint8_t setup[8], uint8_t *buf, int cap, int *actual);

static int control_xfer(struct member *m, const uint8_t setup[8], const uint8_t *out, int out_len, uint8_t *buf,
                        int cap, int *actual, int timeout_ms)
{
    if (m->midi)
        return midi_control(m, setup, buf, cap, actual);
    int in = (setup[0] & USB_DIR_IN) != 0, length = setup[6] | setup[7] << 8, status = 0, n = 0;
    struct slot *s = submit(m, 0, in, setup, out, in ? length : out_len, 0);
    if (!s)
        return NO_ANSWER;
    if (await(s, NULL, timeout_ms, &status, in ? buf : NULL, cap, &n) < 0) {
        cancel(s);
        return NO_ANSWER;
    }
    if (actual)
        *actual = n;
    return status;
}

static const char *status_text(int status, char *text, size_t size)
{
    if (status == NO_ANSWER)
        snprintf(text, size, "no answer");
    else
        snprintf(text, size, "the device answered %d (%s)", status, strerror(-status));
    return text;
}

/* ---- the device's descriptors ---- */

static uint8_t device_desc[USB_DT_DEVICE_SIZE];
static uint8_t config_desc[MAX_XFER];
static int config_len;

static int get_descriptor(struct member *m, int type, int index, int windex, int recipient, uint8_t *buf, int length)
{
    uint8_t setup[8] = { (uint8_t)(USB_DIR_IN | recipient), USB_REQ_GET_DESCRIPTOR, (uint8_t)index, (uint8_t)type,
                         (uint8_t)windex, (uint8_t)(windex >> 8), (uint8_t)length, (uint8_t)(length >> 8) };
    int n = 0, status = control_xfer(m, setup, NULL, 0, buf, length, &n, CONTROL_TIMEOUT_MS);
    return status == 0 ? n : -1;
}

/* A member's device and configuration descriptors, read once. */
static void read_descriptors(struct member *m)
{
    if (get_descriptor(m, USB_DT_DEVICE, 0, 0, USB_RECIP_DEVICE, m->device_desc, sizeof m->device_desc)
        != USB_DT_DEVICE_SIZE)
        die("the device gave no device descriptor", NULL);
    if (get_descriptor(m, USB_DT_CONFIG, 0, 0, USB_RECIP_DEVICE, m->config_desc, USB_DT_CONFIG_SIZE)
        != USB_DT_CONFIG_SIZE)
        die("the device gave no configuration descriptor", NULL);
    int total = m->config_desc[2] | m->config_desc[3] << 8;
    if (total < USB_DT_CONFIG_SIZE || total > MAX_XFER)
        die("the configuration descriptor's total length is out of range", NULL);
    m->config_len = get_descriptor(m, USB_DT_CONFIG, 0, 0, USB_RECIP_DEVICE, m->config_desc, total);
    if (m->config_len != total)
        die("the device gave a short configuration descriptor", NULL);
}

/* gamepad:PATH: an Xbox 360 pad that presents its game controller interface
   alone, the layout the user picks for it beside a retail pad's four
   interfaces: 1 IN and 1 OUT endpoint, where the four take 4 IN and 3 OUT.
   The member's configuration keeps interface 0, with the
   class descriptor and the two endpoints after it, and drops the headset,
   plug-in module and security interfaces: the one-interface layout
   OGX-Mini presents (Firmware/RP2040/src/Descriptors/XInput.h). The device
   still holds all four, and the host never names the other three. Every copy
   of the configuration the bridge makes is made from this one, so the port's
   endpoint count is the layout's. */
static void strip_to_gamepad(struct member *m)
{
    uint8_t out[MAX_XFER];
    int n = USB_DT_CONFIG_SIZE, keep = 0, gamepad = 0;
    memcpy(out, m->config_desc, USB_DT_CONFIG_SIZE);
    for (int i = m->config_desc[0]; i + 2 <= m->config_len && m->config_desc[i] >= 2
         && i + m->config_desc[i] <= m->config_len; i += m->config_desc[i]) {
        const uint8_t *d = m->config_desc + i;
        if (d[1] == USB_DT_INTERFACE && d[0] >= USB_DT_INTERFACE_SIZE) {
            keep = d[2] == 0;
            if (keep && d[3] == 0)
                gamepad = d[4] == 2 && d[5] == USB_CLASS_VENDOR_SPEC && d[6] == 0x5d && d[7] == 0x01;
        }
        if (keep) {
            memcpy(out + n, d, d[0]);
            n += d[0];
        }
    }
    if (!gamepad)
        die("gamepad: the device's first interface is not an Xbox 360 game controller interface", NULL);
    out[2] = (uint8_t)n;
    out[3] = (uint8_t)(n >> 8);
    out[4] = 1;
    memcpy(m->config_desc, out, (size_t)n);
    m->config_len = n;
}

/* Which member owns each interface and endpoint the host sees, and that
   interface's or endpoint's own number there. */
static struct {
    struct member *m;
    int number;
} iface_map[256], ep_map[2][16]; /* ep_map[1] is IN */

/* The descriptors the host gets when there is one member: its own, every
   interface and endpoint under its own number. The endpoints a
   configuration enables come from this copy. */
static void present_member(struct member *m)
{
    memcpy(device_desc, m->device_desc, sizeof device_desc);
    memcpy(config_desc, m->config_desc, (size_t)m->config_len);
    config_len = m->config_len;
    device_speed = m->speed;
    for (int i = config_desc[0]; i + 2 < config_len && config_desc[i] >= 2; i += config_desc[i]) {
        const uint8_t *d = config_desc + i;
        if (d[1] == USB_DT_INTERFACE) {
            iface_map[d[2]].m = m;
            iface_map[d[2]].number = d[2];
        } else if (d[1] == USB_DT_ENDPOINT) {
            ep_map[(d[2] & USB_DIR_IN) != 0][d[2] & 0x0f].m = m;
            ep_map[(d[2] & USB_DIR_IN) != 0][d[2] & 0x0f].number = d[2];
        }
    }
}

/* ---- a USB MIDI function ---- */

/* A socket argument midi:PATH,NAME makes a member the bridge serves itself:
   a USB MIDI 1.0 function, which needs nothing installed on Windows 11
   (usbmidi2.inf) or Linux (sound/usb/card.c 287-289 at c9052a6). Its
   descriptors are TinyUSB's template for one cable (tinyusb 3af1bec, MIT,
   src/device/usbd.h 326-372): an Audio Control interface whose header names
   the MIDI Streaming interface, the streaming interface with an embedded
   and an external IN jack and OUT jack, and a bulk OUT and a bulk IN
   endpoint, each followed by its class descriptor naming its embedded jack.
   The box writes 4-byte USB-MIDI event packets to PATH, where it listens,
   and the host's bulk IN reads take them. What the host sends is dropped.
   Alone on the port it is BEEF:F100, beside HIDMaestro's BEEF:F000 for an
   Extended controller, and NAME is its product string. */
static const uint8_t midi_config[] = {
    9, USB_DT_CONFIG, 101, 0, 2, 1, 0, 0x80, 50,
    /* Audio Control interface and its header, naming interface 1 */
    9, USB_DT_INTERFACE, 0, 0, 0, USB_CLASS_AUDIO, 1, 0, 0,
    9, 0x24, 1, 0x00, 0x01, 9, 0, 1, 1,
    /* MIDI Streaming interface and its header */
    9, USB_DT_INTERFACE, 1, 0, 2, USB_CLASS_AUDIO, 3, 0, 0,
    7, 0x24, 1, 0x00, 0x01, 65, 0,
    /* jacks: IN embedded 1, IN external 2, OUT embedded 3 from 2, OUT external 4 from 1 */
    6, 0x24, 2, 1, 1, 0,
    6, 0x24, 2, 2, 2, 0,
    9, 0x24, 3, 1, 3, 1, 2, 1, 0,
    9, 0x24, 3, 2, 4, 1, 1, 1, 0,
    /* bulk OUT, its class descriptor naming jack 1 */
    9, USB_DT_ENDPOINT, 0x01, USB_ENDPOINT_XFER_BULK, 64, 0, 0, 0, 0,
    5, 0x25, 1, 1, 1,
    /* bulk IN, its class descriptor naming jack 3 */
    9, USB_DT_ENDPOINT, 0x81, USB_ENDPOINT_XFER_BULK, 64, 0, 0, 0, 0,
    5, 0x25, 1, 1, 3,
};

/* Connects to the box's MIDI socket and fills the member's descriptors. */
static void midi_member(struct member *m, const char *path, const char *name)
{
    struct sockaddr_un a;
    static const uint8_t device[USB_DT_DEVICE_SIZE] = { USB_DT_DEVICE_SIZE, USB_DT_DEVICE, 0x00, 0x02, 0, 0, 0, 64,
                                                        0xEF, 0xBE, 0x00, 0xF1, 0x00, 0x01, 0, 2, 0, 1 };
    if (strlen(path) >= sizeof a.sun_path)
        die("socket path too long", path);
    m->midi = 1;
    snprintf(m->name, sizeof m->name, "%s", name && name[0] ? name : "MIDI");
    pthread_mutex_init(&m->send_lock, NULL);
    m->sock = socket(AF_UNIX, SOCK_STREAM, 0);
    if (m->sock < 0)
        die("socket", strerror(errno));
    memset(&a, 0, sizeof a);
    a.sun_family = AF_UNIX;
    strcpy(a.sun_path, path);
    if (connect(m->sock, (struct sockaddr *)&a, sizeof a) < 0)
        die("cannot reach the box's MIDI socket", strerror(errno));
    memcpy(m->device_desc, device, sizeof device);
    memcpy(m->config_desc, midi_config, sizeof midi_config);
    m->config_len = (int)sizeof midi_config;
    m->speed = USB_SPEED_FULL;
    printf("%.6f MIDI function \"%s\" on %s\n", now_s(), m->name, path);
}

/* A control request to a MIDI member, answered by the bridge as the device
   would: its descriptors and strings, and acks for the configuration and
   alternate setting. Anything else stalls. */
static int midi_control(struct member *m, const uint8_t setup[8], uint8_t *buf, int cap, int *actual)
{
    int in = (setup[0] & USB_DIR_IN) != 0, type = setup[0] & USB_TYPE_MASK, request = setup[1];
    int kind = setup[3], index = setup[2], length = setup[6] | setup[7] << 8, n = 0;
    uint8_t s[2 + 2 * 64];
    const uint8_t *answer_bytes = NULL;
    static const uint8_t zero = 0;
    if (type != USB_TYPE_STANDARD)
        return -EPIPE;
    if (request == USB_REQ_GET_DESCRIPTOR && in) {
        if (kind == USB_DT_DEVICE) {
            answer_bytes = m->device_desc;
            n = USB_DT_DEVICE_SIZE;
        } else if (kind == USB_DT_CONFIG && index == 0) {
            answer_bytes = m->config_desc;
            n = m->config_len;
        } else if (kind == USB_DT_STRING && index <= 2) {
            const char *text = index == 1 ? "PadForge" : m->name;
            if (index == 0) {
                s[2] = 0x09;
                s[3] = 0x04;
                n = 4;
            } else {
                n = 2;
                for (const char *c = text; *c && n + 2 <= (int)sizeof s; c++) {
                    s[n++] = (uint8_t)(*c & 0x7f);
                    s[n++] = 0;
                }
            }
            s[0] = (uint8_t)n;
            s[1] = USB_DT_STRING;
            answer_bytes = s;
        } else {
            return -EPIPE;
        }
    } else if (request == USB_REQ_GET_INTERFACE && in) {
        answer_bytes = &zero;
        n = 1;
    } else if (!in && (request == USB_REQ_SET_CONFIGURATION || request == USB_REQ_SET_INTERFACE
                       || request == USB_REQ_CLEAR_FEATURE)) {
        n = 0;
    } else {
        return -EPIPE;
    }
    if (n > length)
        n = length;
    if (n > cap)
        n = cap;
    if (answer_bytes && buf && n > 0)
        memcpy(buf, answer_bytes, (size_t)n);
    if (actual)
        actual[0] = n;
    return 0;
}

/* The next packets for the host's bulk IN read: whole 4-byte packets the box
   wrote, as many as wait, up to CAP. -1 when *KEEP goes to 0 or the box
   closed its socket. */
static int midi_next(struct member *m, uint8_t *buf, int cap, const atomic_int *keep)
{
    cap -= cap % 4;
    while (atomic_load(keep)) {
        struct pollfd p = { .fd = m->sock, .events = POLLIN };
        int r = poll(&p, 1, 100);
        if (r < 0 && errno != EINTR)
            return -1;
        if (r <= 0)
            continue;
        ssize_t k = read(m->sock, buf, (size_t)cap);
        if (k <= 0)
            return -1;
        if (k % 4 && read_all(m, buf + k, (size_t)(4 - k % 4)) < 0)
            return -1;
        return (int)(k + (k % 4 ? 4 - k % 4 : 0));
    }
    return -1;
}

/* ---- several devices as one ---- */

/* The composite the host gets when the command line names several devices: a
   device of class 00 with
   member 0's IDs, strings and USB version, and one configuration that holds
   every member's interfaces one after another under new numbers, with their
   endpoints under new numbers, IN and OUT counted apart. Windows takes a
   class 00 device with more than one interface and one configuration as
   composite and gives each interface a child of its own
   (learn.microsoft.com, "Enumeration of USB composite devices" and
   "Enumeration of Interfaces on USB Composite Devices"), and Linux binds a
   driver to each interface. A string index s of member k above 0 is served
   as 0x40 + 16 * (k - 1) + s. The members are of one speed, and each
   interface is HID or audio, as BoxGadget puts them on one port together. A
   HID interface's class descriptor names no other interface or endpoint. An
   Audio 1.0 function's header names its streaming interfaces, which the
   composite renumbers, and its other class descriptors name only the
   function's own terminals, units and jacks (the Pi kernel's
   include/uapi/linux/usb/audio.h 155-164, 180-219, 257-362 and 490-497, and
   midi.h 48-99, at c9052a6). An audio endpoint's bSynchAddress names another
   endpoint (ch9.h 427), so the composite refuses one that is set, and the
   members' descriptors need no other rewriting. A DualSense's audio
   interfaces come with it, and its isochronous endpoints are served as when
   it is alone.

   A vendor interface joins a composite only when it is one of a retail
   Xbox 360 pad's four, and only while the bridge plays the composite on
   the board's own loopback host (on_loopback). No Windows host has been
   given such a composite, so the bridge refuses it anywhere else.
   A GIP gamepad's vendor interface joins none: Windows 11 25H2
   (OS build 26200.9974) binds its Xbox One driver (dc1-controller.sys) to
   a composite's child that claims the compatible ID XGIP10 through
   Microsoft OS descriptors, and the driver's start on that child stops the
   system with bugcheck 7E, an access violation in
   Wdf01000!FxSystemThread::QueueWorkItem under
   FxPkgPnp::_PowerThreadEnqueue. A composite of two GIP gamepads under the
   test IDs BEEF:F200 did it both times it was tried, as the device arrived.

   An Xbox 360 interface's class descriptor names the interface's own
   endpoints (xusb_interfaces), and the composite writes their new numbers
   there. Linux's xpad binds each game controller interface by the device's
   vendor ID and the interface's codes, and reads no class descriptor
   (xpad.c, XPAD_XBOX360_VENDOR and xpad_probe, at c9052a6), so a pad
   reaches xpad only when member 0's vendor is one xpad lists. Windows'
   xusb22.inf binds the hardware ID USB\Vid_045E&Pid_028E and the
   compatible ID USB\MS_COMP_XUSB10 (DriverVer 10.0.26100.9818), so the
   composite serves the Microsoft OS string and a compatible ID section
   naming XUSB10 for each game controller interface (xusb_compat). A
   composite under 045E:028E itself carries the inbox hardware ID, which
   Windows matches on the whole device before it reads the sections. */
#define MAX_PORT_EPS 7 /* dwc2's IN and OUT endpoints beside endpoint 0 on a Pi */
#define STRING_BASE 0x40
#define STRING_SPAN 16

/* A retail wired Xbox 360 pad's four interfaces under class FF, by subclass
   and protocol: the game controller (5D/01), the headset (5D/03), the
   plug-in module (5D/02) and the security interface (FD/13), each with the
   one class descriptor it carries, its type and length (HIDMaestro's
   profiles/models/xusb-companion.json, function "wired", a retail pad's
   descriptors, and Santroller's include/emulation/usb/usb_descriptors.h
   168-214). The type 0x21 descriptors name the interface's endpoints at
   fixed bytes: the game controller's IN at 6 and OUT at 13 (GP2040-CE's
   headers/drivers/xinput/XInputDescriptors.h, DEVICE_EPADDR_IN and
   DEVICE_EPADDR_OUT, and Santroller's TUD_XINPUT_GAMEPAD_DESCRIPTOR), the
   headset's two INs and two OUTs at 6, 9, 12 and 20
   (TUD_XINPUT_AUDIO_DESCRIPTOR) and the plug-in module's IN at 6
   (TUD_XINPUT_PLUGIN_MODULE_DESCRIPTOR). The security interface's type
   0x41 descriptor names none (TUD_XINPUT_SECURITY_DESCRIPTOR). */
static const struct {
    uint8_t subclass, protocol, type, length, count, at[4];
} xusb_interfaces[] = {
    { 0x5d, 0x01, 0x21, 17, 2, { 6, 13 } },
    { 0x5d, 0x03, 0x21, 27, 4, { 6, 9, 12, 20 } },
    { 0x5d, 0x02, 0x21, 9, 1, { 6 } },
    { 0xfd, 0x13, 0x41, 6, 0, { 0 } },
};
#define XUSB_ROWS ((int)(sizeof xusb_interfaces / sizeof xusb_interfaces[0]))

/* The row of xusb_interfaces for a class FF interface, or -1. Row 0 is the
   game controller. */
static int xusb_row(int subclass, int protocol)
{
    for (int r = 0; r < XUSB_ROWS; r++)
        if (xusb_interfaces[r].subclass == subclass && xusb_interfaces[r].protocol == protocol)
            return r;
    return -1;
}

static int on_loopback(void);

/* The Microsoft OS 1.0 string and the extended compatible ID descriptor the
   composite serves when it carries a game controller interface. The string
   is MSFT100 with vendor code 0x20, which Windows puts in its feature
   request, and the descriptor holds one 24-byte section naming XUSB10 for
   each game controller interface, at its number in the composite: the
   bytes of HIDMaestro's wired function (xusb-companion.json, microsoftOs),
   with a section for each pad, as Santroller builds its descriptor from
   each device's section (src/emulation/usb/usb_descriptors.cpp,
   tud_vendor_control_xfer_cb, and xinput_device.cpp,
   compatible_section_descriptor). xusb_compat_len is 0 for a composite
   with no such interface, which stalls string 0xEE as before. */
#define XUSB_VENDOR_CODE 0x20
static const uint8_t xusb_os_string[18] = { 18, USB_DT_STRING, 'M', 0, 'S', 0, 'F', 0, 'T', 0, '1', 0, '0', 0, '0', 0,
                                            XUSB_VENDOR_CODE, 0 };
static uint8_t xusb_compat[16 + 24 * MAX_MEMBERS];
static int xusb_compat_len;

/* Why the members cannot make one composite, or NULL. */
static const char *composite_refusal(void)
{
    int ins = 0, outs = 0;
    for (int k = 0; k < nmembers; k++) {
        struct member *m = &members[k];
        if (m->speed != members[0].speed)
            return "the devices differ in speed";
        int seen[2][16] = { { 0 } }, named[2][16] = { { 0 } }, cls = -1, subclass = -1, row = -1;
        for (int i = m->config_desc[0]; i + 2 <= m->config_len && m->config_desc[i] >= 2
             && i + m->config_desc[i] <= m->config_len; i += m->config_desc[i]) {
            const uint8_t *d = m->config_desc + i;
            if (d[1] == USB_DT_INTERFACE && d[0] >= USB_DT_INTERFACE_SIZE) {
                cls = d[5];
                subclass = d[6];
                row = cls == USB_CLASS_VENDOR_SPEC && on_loopback() ? xusb_row(d[6], d[7]) : -1;
                if (cls != USB_CLASS_HID && cls != USB_CLASS_AUDIO && row < 0)
                    return "a device has an interface that is neither HID nor audio";
            }
            if (row >= 0 && d[1] != USB_DT_INTERFACE && d[1] != USB_DT_ENDPOINT) {
                if (d[1] != xusb_interfaces[row].type || d[0] != xusb_interfaces[row].length)
                    return "a device has an Xbox 360 class descriptor the composite does not rewrite";
                for (int j = 0; j < xusb_interfaces[row].count; j++) {
                    uint8_t a = d[xusb_interfaces[row].at[j]];
                    named[(a & USB_DIR_IN) != 0][a & 0x0f] = 1;
                }
            }
            if (row < 0 && d[1] != USB_DT_INTERFACE && d[1] != USB_DT_ENDPOINT && d[1] != 0x21
                && !(cls == USB_CLASS_AUDIO && (d[1] == 0x24 || d[1] == 0x25)))
                return "a device carries a descriptor a composite does not rewrite";
            /* present_composite rewrites an Audio 1.0 header: bcdADC 1.00,
               bInCollection at byte 7 and the interface numbers after it. */
            if (cls == USB_CLASS_AUDIO && subclass == 1 && d[1] == 0x24 && d[0] >= 3 && d[2] == 1
                && (d[0] < 8 || d[3] != 0x00 || d[4] != 0x01 || d[0] < 8 + d[7]))
                return "a device has an audio header that is not Audio 1.0's";
            if (d[1] == USB_DT_ENDPOINT && d[0] >= 9 && d[8])
                return "a device has an endpoint that names a sync endpoint";
            if (d[1] == USB_DT_ENDPOINT && d[0] >= USB_DT_ENDPOINT_SIZE && !seen[(d[2] & USB_DIR_IN) != 0][d[2] & 0x0f]++) {
                if (d[2] & USB_DIR_IN)
                    ins++;
                else
                    outs++;
            }
        }
        for (int in = 0; in < 2; in++)
            for (int e = 0; e < 16; e++)
                if (named[in][e] && !seen[in][e])
                    return "a device's Xbox 360 class descriptor names an endpoint it does not have";
    }
    if (ins > MAX_PORT_EPS || outs > MAX_PORT_EPS)
        return "the devices need more endpoints than the port has";
    return NULL;
}

/* Builds the composite's descriptors and maps from the members. */
static void present_composite(void)
{
    uint8_t *c = config_desc;
    int n = USB_DT_CONFIG_SIZE, ifaces = 0, next[2] = { 1, 1 }, power = 0, attributes = 0x80, sections = 0;
    memset(iface_map, 0, sizeof iface_map);
    memset(ep_map, 0, sizeof ep_map);
    for (int k = 0; k < nmembers; k++) {
        struct member *m = &members[k];
        int base = ifaces, count = 0, numbered[2][16] = { { 0 } }, subclass = -1, row = -1, fix[16], nfix = 0;
        attributes |= m->config_desc[7] & 0x60;
        power += m->config_desc[8];
        for (int i = m->config_desc[0]; i + 2 <= m->config_len && m->config_desc[i] >= 2; i += m->config_desc[i]) {
            const uint8_t *d = m->config_desc + i;
            if (i + d[0] > m->config_len || n + d[0] > MAX_XFER)
                die("the composite's configuration descriptor is too long", NULL);
            uint8_t *o = c + n;
            memcpy(o, d, d[0]);
            if (d[1] == 0x24 && d[0] >= 8 && d[2] == 1 && subclass == 1) {
                /* An Audio Control header names its streaming interfaces,
                   bInCollection of them from byte 8 (TinyUSB's AC header). */
                for (int j = 0; j < d[7] && 8 + j < d[0]; j++)
                    o[8 + j] = (uint8_t)(base + d[8 + j]);
            }
            if (row >= 0 && d[1] == xusb_interfaces[row].type) {
                /* The endpoint bytes, written once the member's endpoints
                   have their numbers. */
                for (int j = 0; j < xusb_interfaces[row].count && nfix < 16; j++)
                    fix[nfix++] = n + xusb_interfaces[row].at[j];
            }
            if (d[1] == USB_DT_INTERFACE && d[0] >= USB_DT_INTERFACE_SIZE) {
                subclass = d[6];
                row = d[5] == USB_CLASS_VENDOR_SPEC ? xusb_row(d[6], d[7]) : -1;
                o[2] = (uint8_t)(base + d[2]);
                if (row == 0 && d[3] == 0 && sections < MAX_MEMBERS) {
                    uint8_t *s = xusb_compat + 16 + 24 * sections++;
                    memset(s, 0, 24);
                    s[0] = o[2];
                    s[1] = 0x01;
                    memcpy(s + 2, "XUSB10", 6);
                }
                if (d[2] + 1 > count)
                    count = d[2] + 1;
                iface_map[o[2]].m = m;
                iface_map[o[2]].number = d[2];
                if (k > 0)
                    o[8] = d[8] && d[8] < STRING_SPAN ? (uint8_t)(STRING_BASE + STRING_SPAN * (k - 1) + d[8]) : 0;
            } else if (d[1] == USB_DT_ENDPOINT && d[0] >= USB_DT_ENDPOINT_SIZE) {
                int in = (d[2] & USB_DIR_IN) != 0, number = numbered[in][d[2] & 0x0f];
                if (!number) {
                    number = numbered[in][d[2] & 0x0f] = next[in]++;
                    ep_map[in][number].m = m;
                    ep_map[in][number].number = d[2];
                }
                o[2] = (uint8_t)((d[2] & USB_DIR_IN) | number);
            }
            n += d[0];
        }
        for (int j = 0; j < nfix; j++) {
            uint8_t a = c[fix[j]];
            c[fix[j]] = (uint8_t)((a & USB_DIR_IN) | numbered[(a & USB_DIR_IN) != 0][a & 0x0f]);
        }
        ifaces += count;
        printf("%.6f composite: device %d is interfaces %d to %d\n", now_s(), k, base, ifaces - 1);
    }
    c[0] = USB_DT_CONFIG_SIZE;
    c[1] = USB_DT_CONFIG;
    c[2] = (uint8_t)n;
    c[3] = (uint8_t)(n >> 8);
    c[4] = (uint8_t)ifaces;
    c[5] = 1;
    c[6] = 0;
    c[7] = (uint8_t)attributes;
    c[8] = (uint8_t)(power < 250 ? power : 250);
    config_len = n;
    xusb_compat_len = sections ? 16 + 24 * sections : 0;
    if (sections) {
        memset(xusb_compat, 0, 16);
        xusb_compat[0] = (uint8_t)xusb_compat_len; /* dwLength, little-endian */
        xusb_compat[1] = (uint8_t)(xusb_compat_len >> 8);
        xusb_compat[5] = 0x01; /* bcdVersion 1.00 */
        xusb_compat[6] = 0x04; /* wIndex 4, the extended compatible ID */
        xusb_compat[8] = (uint8_t)sections;
    }
    memcpy(device_desc, members[0].device_desc, sizeof device_desc);
    device_desc[4] = device_desc[5] = device_desc[6] = 0;
    device_desc[7] = 64;
    device_desc[17] = 1;
    device_speed = members[0].speed;
}

/* What composite_route answers itself: the length of the answer it put in
   DATA, or why the request stalls. */
static int route_length;
static const char *route_refusal;

/* The member a request goes to in a composite, with its interface, endpoint
   or string number put back to the member's own in ROUTED. NULL when the
   bridge answers the request itself from the composite's descriptors, put in
   DATA, or when it names nothing the composite has (route_refusal). */
static struct member *composite_route(const struct usb_ctrlrequest *c, uint8_t routed[8], uint8_t *data)
{
    int recipient = c->bRequestType & USB_RECIP_MASK, type = c->bRequestType & USB_TYPE_MASK;
    int kind = le16toh(c->wValue) >> 8, index = le16toh(c->wValue) & 0xff, w = le16toh(c->wIndex) & 0xff;
    memcpy(routed, c, 8);
    route_refusal = NULL;
    route_length = 0;
    if (type == USB_TYPE_STANDARD && c->bRequest == USB_REQ_GET_DESCRIPTOR && recipient == USB_RECIP_DEVICE) {
        if (kind == USB_DT_DEVICE) {
            memcpy(data, device_desc, sizeof device_desc);
            route_length = (int)sizeof device_desc;
            return NULL;
        }
        if (kind == USB_DT_CONFIG) {
            memcpy(data, config_desc, (size_t)config_len);
            route_length = config_len;
            return NULL;
        }
        if (kind == USB_DT_OTHER_SPEED_CONFIG) {
            route_refusal = "the composite has no other-speed configuration";
            return NULL;
        }
        if (kind == USB_DT_STRING && index == 0xee && xusb_compat_len) {
            memcpy(data, xusb_os_string, sizeof xusb_os_string);
            route_length = (int)sizeof xusb_os_string;
            return NULL;
        }
        if (kind == USB_DT_STRING && index >= STRING_BASE) {
            int k = 1 + (index - STRING_BASE) / STRING_SPAN, s = (index - STRING_BASE) % STRING_SPAN;
            if (k >= nmembers || !s) {
                route_refusal = "no device has that string";
                return NULL;
            }
            routed[2] = (uint8_t)s;
            return &members[k];
        }
        return &members[0];
    }
    if (type == USB_TYPE_VENDOR && recipient == USB_RECIP_DEVICE && (c->bRequestType & USB_DIR_IN)
        && c->bRequest == XUSB_VENDOR_CODE && le16toh(c->wIndex) == 4 && xusb_compat_len) {
        memcpy(data, xusb_compat, (size_t)xusb_compat_len);
        route_length = xusb_compat_len;
        return NULL;
    }
    if (recipient == USB_RECIP_INTERFACE) {
        if (!iface_map[w].m) {
            route_refusal = "no device has that interface";
            return NULL;
        }
        routed[4] = (uint8_t)iface_map[w].number;
        return iface_map[w].m;
    }
    if (recipient == USB_RECIP_ENDPOINT && (w & 0x0f)) {
        int in = (w & USB_DIR_IN) != 0;
        if (!ep_map[in][w & 0x0f].m) {
            route_refusal = "no device has that endpoint";
            return NULL;
        }
        routed[4] = (uint8_t)ep_map[in][w & 0x0f].number;
        return ep_map[in][w & 0x0f].m;
    }
    return &members[0];
}

/* ---- Raw Gadget: the control endpoint ---- */

static int fd = -1;
static char udc[UDC_NAME_LENGTH_MAX];
static char udc_driver[UDC_NAME_LENGTH_MAX];
static int configured;

/* The controller's gadget name, USB_UDC_NAME in its uevent, or its device
   name when the file has none. Raw Gadget binds only when the init call's
   driver name is the gadget's name (raw_gadget.c 290), and the uevent carries
   that name (udc/core.c 1926). dwc2 names its gadget after its device
   (dwc2/gadget.c 5020), dummy_hcd names it dummy_udc (dummy_hcd.c 59), and
   the Raw Gadget README lists dwc3 and musb boards where the two differ. */
static void read_udc_driver(void)
{
    char path[300], line[256];
    snprintf(udc_driver, sizeof udc_driver, "%s", udc);
    snprintf(path, sizeof path, "/sys/class/udc/%s/uevent", udc);
    FILE *f = fopen(path, "r");
    if (!f)
        return;
    while (fgets(line, sizeof line, f)) {
        if (strncmp(line, "USB_UDC_NAME=", 13) != 0)
            continue;
        line[strcspn(line, "\n")] = 0;
        if (line[13] && strlen(line + 13) < sizeof udc_driver)
            snprintf(udc_driver, sizeof udc_driver, "%s", line + 13);
        break;
    }
    fclose(f);
}

/* Whether the bridge plays its device on the board's loopback host:
   dummy_hcd's controller, whose gadget is named dummy_udc (dummy_hcd.c 59),
   whose host side is the board's own. */
static int on_loopback(void)
{
    return !strcmp(udc_driver, "dummy_udc");
}

static struct {
    struct usb_raw_ep_io io;
    uint8_t data[MAX_XFER];
} ep0;

/* The lines the host's reports have in the log. A game sends a rumble or a
   wheel's force up to 1,000 times a second for hours, and the log is kept on
   the card. So each OUT endpoint, and the control pipe for its class and
   vendor requests, has OUT_LINES lines to spend, one on each report, and gets
   one back every ten minutes. The next report with a line tells how many went
   without. PadForge keeps such reports out of its own diagnostics too, since a
   rumble pushed out the lines they are kept for
   (HMaestroVirtualController.cs 2221-2224). */
#define OUT_LINES 200
#define OUT_BACK_NS 600000000000LL
struct out_lines {
    int left;
    unsigned untold;
    long long since;
};

static void out_untold(struct out_lines *l, const char *what)
{
    if (l->untold)
        printf("%.6f %s: %u reports without a line\n", now_s(), what, l->untold);
    l->untold = 0;
}

/* 1 when the next report may have a line, which this counts. */
static int out_spend(struct out_lines *l, const char *what)
{
    long long back = (now_ns() - l->since) / OUT_BACK_NS;
    if (back > 0) {
        l->since += back * OUT_BACK_NS;
        l->left = back < OUT_LINES - l->left ? l->left + (int)back : OUT_LINES;
    }
    if (!l->left) {
        l->untold++;
        return 0;
    }
    l->left--;
    out_untold(l, what);
    return 1;
}

static struct out_lines control_lines = { .left = OUT_LINES }; /* the main thread's alone */

static void outcome(const struct usb_ctrlrequest *c, const char *text)
{
    const uint8_t *s = (const uint8_t *)c;
    printf("%.6f setup %02x %02x %02x %02x %02x %02x %02x %02x -> %s\n", now_s(), s[0], s[1], s[2], s[3], s[4], s[5],
           s[6], s[7], text);
}

/* What a control answer's failure was, with the request let go when a
   suspended bus refused it. Raw Gadget then still holds the request as
   unanswered and stalls every later one, also after a reset, until the
   program stalls it (raw_gadget.c gadget_setup, raw_process_ep0_io and
   raw_ioctl_ep0_stall). On any other failure the request is over, and a
   stall could hit the host's next one. */
static const char *ep0_failure(void)
{
    int err = errno;
    if (err == EAGAIN)
        ioctl(fd, USB_RAW_IOCTL_EP0_STALL, 0);
    return strerror(err);
}

/* The status stage of a request without a data stage. */
static void ack(const struct usb_ctrlrequest *c, const char *what)
{
    char text[160];
    ep0.io.ep = 0;
    ep0.io.flags = 0;
    ep0.io.length = 0;
    if (ioctl(fd, USB_RAW_IOCTL_EP0_READ, &ep0) < 0)
        snprintf(text, sizeof text, "ack failed: %s", ep0_failure());
    else
        snprintf(text, sizeof text, "ack%s%s", *what ? ", " : "", what);
    outcome(c, text);
}

static void stall(const struct usb_ctrlrequest *c, const char *why)
{
    char text[160];
    if (ioctl(fd, USB_RAW_IOCTL_EP0_STALL, 0) < 0)
        snprintf(text, sizeof text, "stall failed: %s", strerror(errno));
    else
        snprintf(text, sizeof text, "stall, %s", why);
    outcome(c, text);
}

/* The IN data stage from ep0.data, cut to wLength. A shorter answer carries
   the zero flag, so a transfer that fills its last packet ends with a
   zero-length packet (inode.c ep0_write). */
static void answer(const struct usb_ctrlrequest *c, size_t n)
{
    char text[64];
    size_t length = le16toh(c->wLength);
    if (n > length)
        n = length;
    ep0.io.ep = 0;
    ep0.io.flags = n < length ? USB_RAW_IO_FLAGS_ZERO : 0;
    ep0.io.length = (uint32_t)n;
    int r = ioctl(fd, USB_RAW_IOCTL_EP0_WRITE, &ep0);
    if (r < 0)
        snprintf(text, sizeof text, "%zu bytes, write failed: %s", n, ep0_failure());
    else
        snprintf(text, sizeof text, "%d bytes", r);
    if (r < 0 || (c->bRequestType & USB_TYPE_MASK) == USB_TYPE_STANDARD || out_spend(&control_lines, "control"))
        outcome(c, text);
}

static int at_high_speed(void)
{
    char path[256], text[32] = "";
    snprintf(path, sizeof path, "/sys/class/udc/%s/current_speed", udc);
    FILE *f = fopen(path, "r");
    if (f) {
        if (!fgets(text, sizeof text, f))
            text[0] = 0;
        fclose(f);
    }
    return strncmp(text, "high-speed", 10) == 0;
}

/* ---- the PID reports Linux's driver needs ---- */

/* HIDMaestro's PID block declares Create New Effect as its one feature
   report and answers Block Load and Pool reads that its descriptor does not
   declare (HidDescriptorBuilder.cs 855-866, UsbipEmulatedDevice.Pid.cs
   221-293), since declaring them crashed Windows' pid.dll against
   HIDMaestro's own driver. Linux's PID driver takes a device only when its
   descriptor declares both (hid-pidff.c 27-36, 1164-1172 and 1557-1561 at
   6.18), so a Linux host would get the device with no force feedback. The
   bridge declares them in the report descriptor it serves, just past the
   Create New Effect collection, and raises the report length in each answer
   that carries it. The items are vJoy's (hidReportDescFfb.h 600-667) with
   HIDMaestro's block index range of 1 to 40 (HidDescriptorBuilder.cs 954),
   under the report IDs the device answers, 0x12 and 0x13
   (UsbipEmulatedDevice.Pid.cs 65-66 and 238-240), in the layouts of its
   answers (UsbipEmulatedDevice.Pid.cs 254-274). Push and Pop around them
   keep the global state that the items after them were written against (HID
   1.11's Push and Pop items). Windows takes the patched device: pid.dll on
   Windows 11 reads Pool, makes each effect with Create New Effect and a Block
   Load read on the control pipe, and frees it with Block Free, and the
   constant forces SDL plays reach PadForge.
   PADFORGE_PID_REPORTS=0 in the environment serves the device's own
   descriptor. */
static const uint8_t pid_reports[] = {
    0xA4,                         /* Push */
    0x05, 0x0F,                   /* Usage Page (PID) */
    0x55, 0x00,                   /* Unit Exponent (0) */
    0x65, 0x00,                   /* Unit (none) */
    0x09, 0x89,                   /* Usage (Block Load Report) */
    0xA1, 0x02,                   /* Collection (Logical) */
    0x85, 0x12,                   /*   Report ID (0x12) */
    0x09, 0x22,                   /*   Usage (Effect Block Index) */
    0x15, 0x01,                   /*   Logical Minimum (1) */
    0x25, 0x28,                   /*   Logical Maximum (40) */
    0x35, 0x01,                   /*   Physical Minimum (1) */
    0x45, 0x28,                   /*   Physical Maximum (40) */
    0x75, 0x08,                   /*   Report Size (8) */
    0x95, 0x01,                   /*   Report Count (1) */
    0xB1, 0x02,                   /*   Feature (Data, Variable) */
    0x09, 0x8B,                   /*   Usage (Block Load Status) */
    0xA1, 0x02,                   /*   Collection (Logical) */
    0x09, 0x8C,                   /*     Usage (Block Load Success) */
    0x09, 0x8D,                   /*     Usage (Block Load Full) */
    0x09, 0x8E,                   /*     Usage (Block Load Error) */
    0x15, 0x01,                   /*     Logical Minimum (1) */
    0x25, 0x03,                   /*     Logical Maximum (3) */
    0x35, 0x01,                   /*     Physical Minimum (1) */
    0x45, 0x03,                   /*     Physical Maximum (3) */
    0x75, 0x08,                   /*     Report Size (8) */
    0x95, 0x01,                   /*     Report Count (1) */
    0xB1, 0x00,                   /*     Feature (Data, Array) */
    0xC0,                         /*   End Collection */
    0x09, 0xAC,                   /*   Usage (RAM Pool Available) */
    0x15, 0x00,                   /*   Logical Minimum (0) */
    0x27, 0xFF, 0xFF, 0x00, 0x00, /*   Logical Maximum (65535) */
    0x35, 0x00,                   /*   Physical Minimum (0) */
    0x47, 0xFF, 0xFF, 0x00, 0x00, /*   Physical Maximum (65535) */
    0x75, 0x10,                   /*   Report Size (16) */
    0x95, 0x01,                   /*   Report Count (1) */
    0xB1, 0x00,                   /*   Feature (Data, Array) */
    0xC0,                         /* End Collection */
    0x09, 0x7F,                   /* Usage (PID Pool Report) */
    0xA1, 0x02,                   /* Collection (Logical) */
    0x85, 0x13,                   /*   Report ID (0x13) */
    0x09, 0x80,                   /*   Usage (RAM Pool Size) */
    0x75, 0x10,                   /*   Report Size (16) */
    0x95, 0x01,                   /*   Report Count (1) */
    0x15, 0x00,                   /*   Logical Minimum (0) */
    0x35, 0x00,                   /*   Physical Minimum (0) */
    0x27, 0xFF, 0xFF, 0x00, 0x00, /*   Logical Maximum (65535) */
    0x47, 0xFF, 0xFF, 0x00, 0x00, /*   Physical Maximum (65535) */
    0xB1, 0x02,                   /*   Feature (Data, Variable) */
    0x09, 0x83,                   /*   Usage (Simultaneous Effects Max) */
    0x26, 0xFF, 0x00,             /*   Logical Maximum (255) */
    0x46, 0xFF, 0x00,             /*   Physical Maximum (255) */
    0x75, 0x08,                   /*   Report Size (8) */
    0x95, 0x01,                   /*   Report Count (1) */
    0xB1, 0x02,                   /*   Feature (Data, Variable) */
    0x09, 0xA9,                   /*   Usage (Device Managed Pool) */
    0x09, 0xAA,                   /*   Usage (Shared Parameter Blocks) */
    0x75, 0x01,                   /*   Report Size (1) */
    0x95, 0x02,                   /*   Report Count (2) */
    0x15, 0x00,                   /*   Logical Minimum (0) */
    0x25, 0x01,                   /*   Logical Maximum (1) */
    0x35, 0x00,                   /*   Physical Minimum (0) */
    0x45, 0x01,                   /*   Physical Maximum (1) */
    0xB1, 0x02,                   /*   Feature (Data, Variable) */
    0x75, 0x06,                   /*   Report Size (6) */
    0x95, 0x01,                   /*   Report Count (1) */
    0xB1, 0x03,                   /*   Feature (Constant, Variable) */
    0xC0,                         /* End Collection */
    0xB4,                         /* Pop */
};

static struct pid_patch {
    int iface;              /* the member's HID interface patched, by its number there, or -1 */
    int ids;                /* its descriptor numbers its reports */
    int length;             /* the patched report descriptor's length */
    uint8_t desc[MAX_XFER]; /* the patched report descriptor */
} pids[MAX_MEMBERS]; /* one for each member, by its index */

/* Why pid_patch_at found no place for the reports, and whether the
   descriptor it walked has a Report ID item. */
static const char *pid_why;
static int pid_ids;

/* Where the two reports go in report descriptor D of N bytes: just past the
   End Collection that closes the Create New Effect collection (usage 0xAB on
   the PID page, 0x0F). -1, with the reason in pid_why, when it has none, when
   it declares Block Load (0x89) or Pool (0x7F) already, when report ID 0x12
   or 0x13 carries a feature report already, or when the walk cannot follow an
   item. Items are read as HID 1.11 section 6.2.2 lays them out, long items
   skipped, and a collection takes the first usage before it, as Linux's
   parser gives it (hid-core.c open_collection). */
static int pid_patch_at(const uint8_t *d, int n)
{
    uint32_t page = 0, pages[8], usage = 0;
    uint8_t id = 0, ids[8];
    int have_usage = 0, depth = 0, create_depth = -1, at = -1, pushed = 0;
    for (int i = 0; i < n;) {
        uint8_t b = d[i];
        if (b == 0xFE) { /* a long item: its data size, its tag, its data */
            if (i + 1 >= n)
                break;
            i += 3 + d[i + 1];
            continue;
        }
        int size = (b & 3) == 3 ? 4 : (b & 3);
        if (i + 1 + size > n) {
            pid_why = "the descriptor ends inside an item";
            return -1;
        }
        uint32_t v = 0;
        for (int k = 0; k < size; k++)
            v |= (uint32_t)d[i + 1 + k] << (8 * k);
        switch (b & 0xFC) {
        case 0x04: /* Usage Page */
            page = v;
            break;
        case 0x84: /* Report ID */
            id = (uint8_t)v;
            pid_ids = 1;
            break;
        case 0xA4: /* Push */
            if (pushed == 8) {
                pid_why = "Push nests deeper than the walk follows";
                return -1;
            }
            pages[pushed] = page;
            ids[pushed++] = id;
            break;
        case 0xB4: /* Pop */
            if (!pushed) {
                pid_why = "a Pop has no Push";
                return -1;
            }
            page = pages[--pushed];
            id = ids[pushed];
            break;
        case 0x08: /* Usage */
            if (!have_usage) {
                usage = size == 4 ? v : (page & 0xFFFF) << 16 | v;
                have_usage = 1;
            }
            break;
        case 0xA0: /* Collection */
            depth++;
            if (have_usage && (usage == 0x000F0089 || usage == 0x000F007F)) {
                pid_why = "Block Load or Pool is declared already";
                return -1;
            }
            if (have_usage && usage == 0x000F00AB && create_depth < 0)
                create_depth = depth;
            have_usage = 0;
            break;
        case 0xC0: /* End Collection */
            if (depth == create_depth && at < 0)
                at = i + 1;
            depth--;
            have_usage = 0;
            break;
        case 0xB0: /* Feature */
            if (id == 0x12 || id == 0x13) {
                pid_why = "report ID 0x12 or 0x13 carries a feature report already";
                return -1;
            }
            have_usage = 0;
            break;
        case 0x80: /* Input */
        case 0x90: /* Output */
            have_usage = 0;
            break;
        }
        i += 1 + size;
    }
    if (at < 0)
        pid_why = "no Create New Effect collection closes in it";
    return at;
}

/* Unless PADFORGE_PID_REPORTS=0, reads each HID interface's report
   descriptor of a member once, as the probe does, and keeps the patched copy
   of the first one that takes the patch. Its new length goes into the
   member's configuration, which a composite is made from. A MIDI function
   has no HID interface. */
static void pid_patch_prepare(struct member *m)
{
    const char *flag = getenv("PADFORGE_PID_REPORTS");
    struct pid_patch *p = &pids[m->index];
    int iface = -1, iface_class = -1;
    p->iface = -1;
    if (m->midi || (flag && !strcmp(flag, "0")))
        return;
    for (int i = m->config_desc[0]; i + 1 < m->config_len && m->config_desc[i] >= 2; i += m->config_desc[i]) {
        uint8_t *d = m->config_desc + i;
        if (d[1] == USB_DT_INTERFACE && i + 5 < m->config_len) {
            iface = d[3] == 0 ? d[2] : -1;
            iface_class = d[5];
        }
        if (!(d[1] == 0x21 && iface >= 0 && iface_class == 3 && d[0] >= 9 && i + 9 <= m->config_len && d[6] == 0x22))
            continue;
        static uint8_t b[MAX_XFER];
        int length = d[7] | d[8] << 8, at = -1;
        pid_why = "the device gave no whole report descriptor";
        pid_ids = 0;
        if (length > 0 && length + (int)sizeof pid_reports <= MAX_XFER
            && get_descriptor(m, 0x22, 0, iface, USB_RECIP_INTERFACE, b, length) == length)
            at = pid_patch_at(b, length);
        if (at < 0) {
            printf("%.6f PID reports: device %d's interface %d is served as the device gives it: %s\n", now_s(),
                   m->index, iface, pid_why);
            continue;
        }
        memcpy(p->desc, b, (size_t)at);
        memcpy(p->desc + at, pid_reports, sizeof pid_reports);
        memcpy(p->desc + at + sizeof pid_reports, b + at, (size_t)(length - at));
        p->length = length + (int)sizeof pid_reports;
        p->iface = iface;
        p->ids = pid_ids;
        d[7] = (uint8_t)p->length;
        d[8] = (uint8_t)(p->length >> 8);
        printf("%.6f PID reports: Block Load and Pool declared in device %d's interface %d's report descriptor at "
               "byte %d, %d bytes to %d\n", now_s(), m->index, iface, at, length, p->length);
        return;
    }
}

/* The patched copy in each answer that carries the report descriptor or its
   length: the configuration descriptor and its other-speed form, the
   interface's HID descriptor, and its report descriptor. SETUP is the
   request as member M got it, with the interface's number there, and the
   answer is in ep0.data. Returns the answer's length, which the report
   descriptor changes. */
static int pid_patch_answer(const struct member *m, const uint8_t setup[8], int n)
{
    const struct pid_patch *p = &pids[m->index];
    int kind = setup[3], index = setup[4] | setup[5] << 8, recipient = setup[0] & USB_RECIP_MASK;
    if (p->iface < 0)
        return n;
    if (recipient == USB_RECIP_DEVICE && (kind == USB_DT_CONFIG || kind == USB_DT_OTHER_SPEED_CONFIG)) {
        int iface = -1, iface_class = -1;
        for (int i = 0; i + 1 < n && ep0.data[i] >= 2; i += ep0.data[i]) {
            uint8_t *d = ep0.data + i;
            if (d[1] == USB_DT_INTERFACE && i + 5 < n) {
                iface = d[3] == 0 ? d[2] : -1;
                iface_class = d[5];
            } else if (d[1] == 0x21 && iface == p->iface && iface_class == 3 && d[0] >= 9 && i + 9 <= n
                       && d[6] == 0x22) {
                d[7] = (uint8_t)p->length;
                d[8] = (uint8_t)(p->length >> 8);
            }
        }
    } else if (recipient == USB_RECIP_INTERFACE && index == p->iface) {
        if (kind == 0x21 && n >= 9 && ep0.data[6] == 0x22) {
            ep0.data[7] = (uint8_t)p->length;
            ep0.data[8] = (uint8_t)(p->length >> 8);
        } else if (kind == 0x22) {
            memcpy(ep0.data, p->desc, (size_t)p->length);
            return p->length;
        }
    }
    return n;
}

/* ---- Raw Gadget: the other endpoints ---- */

struct stream;
struct endpoint {
    int used, addr, handle, maxp, interval, thread_on, carry_on, iface;
    atomic_int on; /* its threads run while it is 1 */
    struct member *m; /* the member it belongs to */
    int maddr, miface; /* its address and its interface's number there */
    int gip; /* its interface is a GIP gamepad's */
    long long period_ns; /* the host's poll period of an interrupt IN endpoint, 0 for others */
    pthread_t thread, carry;
    unsigned *gaps, *waits; /* microsecond histograms, HIST_US + 1 bins */
    struct stream *stream; /* an isochronous endpoint's sound */
};

/* How long before the host's next poll an IN endpoint asks the device for
   its report. The device answers a read at once when it has a report, in
   about 150 microseconds on a Pi 400, so a millisecond leaves room. */
#define READ_LEAD_NS 1000000LL

/* The period a host polls an interrupt endpoint at: 2^(bInterval-1)
   microframes at high speed, and bInterval frames at full speed cut down to
   a power of two, at most 128, as Linux's xHCI driver schedules it
   (drivers/usb/host/xhci-mem.c, xhci_parse_frame_interval). */
static long long poll_period_ns(const uint8_t *d, int high)
{
    int interval = d[6];
    if ((d[3] & USB_ENDPOINT_XFERTYPE_MASK) != USB_ENDPOINT_XFER_INT || interval < 1)
        return 0;
    if (high)
        return 125000LL << ((interval > 16 ? 16 : interval) - 1);
    int frames = 1;
    while (frames * 2 <= interval && frames < 128)
        frames *= 2;
    return frames * 1000000LL;
}

static struct endpoint eps[MAX_EPS]; /* the entries with used set are enabled endpoints */
static uint8_t setting_now[256]; /* the alternate setting each interface has */
static FILE *trace; /* --trace: one line for each report the host takes, and more in the log (tell) */

static void note(unsigned *hist, long long ns)
{
    long long us = ns / 1000;
    hist[us < 0 ? 0 : us > HIST_US ? HIST_US : us]++;
}

static int percentile_us(const unsigned *hist, unsigned count, double fraction)
{
    unsigned want = (unsigned)(count * fraction), seen = 0;
    for (int us = 0; us <= HIST_US; us++) {
        seen += hist[us];
        if (seen > want)
            return us;
    }
    return HIST_US;
}

/* The bus while the host sleeps. dwc2 refuses every new request then with
   EAGAIN and keeps the ones it has, which the host takes after it wakes
   (dwc2/gadget.c dwc2_hsotg_ep_queue). A host that wakes without a reset
   sends no SET_CONFIGURATION, so nothing would start an endpoint's thread
   again that ended on the refusal. The thread keeps its report, waits here,
   and asks again. bus_asleep is set from the SUSPEND event to the RESUME,
   RESET or DISCONNECT event. It says when to ask again and never keeps a
   thread from asking: a bus in link power management's L1 raises SUSPEND too,
   and there the request itself wakes it. */
static pthread_mutex_t bus_lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t bus_cond = PTHREAD_COND_INITIALIZER;
static int bus_asleep;

static void bus_state(int asleep)
{
    pthread_mutex_lock(&bus_lock);
    bus_asleep = asleep;
    pthread_cond_broadcast(&bus_cond);
    pthread_mutex_unlock(&bus_lock);
}

/* Waits after a refusal until the endpoint may ask again or is to stop. The
   pause at the start covers a SUSPEND event the main thread has not fetched
   yet, and a RESUME event, which dwc2 raises just before it takes requests
   (dwc2/gadget.c dwc2_gadget_exit_clock_gating). Raw Gadget writes a line to
   the kernel's log for each refusal, so while the bus sleeps the endpoint asks
   no more than every 10 s, which it does in case an event was lost. */
static void bus_wait(struct endpoint *e)
{
    struct timespec until;
    usleep(100000);
    clock_gettime(CLOCK_MONOTONIC, &until);
    until.tv_sec += 10;
    pthread_mutex_lock(&bus_lock);
    while (bus_asleep && atomic_load(&e->on))
        if (pthread_cond_clockwait(&bus_cond, &bus_lock, CLOCK_MONOTONIC, &until) == ETIMEDOUT)
            break;
    pthread_mutex_unlock(&bus_lock);
}

/* One IN endpoint: read the device, write the answer to the host, repeat.
   On a periodic endpoint the read waits until READ_LEAD_NS before the host's
   next poll, the write's return being the poll that took the last report, so
   the host reads the device's newest report, as a real device's firmware
   loads its newest state for the next poll. A device with nothing new keeps
   the read until it has, and the poll that follows takes it. A report that a
   sleeping host's bus refuses is written again once the bus is back, since a
   device that reports on change sends a state once, and a key would stay down
   at the host.

   The period comes from the descriptor. A host that polls faster would lose
   polls to the wait unseen, so the first second of writes and one second in
   every 30 run without it. When reports were ready for back-to-back polls in
   such a second, the median of the gaps between them becomes the period, or
   the descriptor's period when the median is no shorter. A thread that wakes
   late sees one long gap and then a short one, so the shortest gap says
   nothing about the host, and each such second decides anew. */
static void *in_loop(void *arg)
{
    struct endpoint *e = arg;
    struct {
        struct usb_raw_ep_io io;
        uint8_t data[MAX_XFER];
    } w;
    unsigned written = 0, ngaps = 0, nwaits = 0, errors = 0, windows = 0, ready_gaps = 0;
    long long window = now_ns(), last = 0, gap_max = 0, wait_max = 0, described = e->period_ns;
    while (atomic_load(&e->on)) {
        int calibrating = windows % 30 == 0;
        if (last && e->period_ns > READ_LEAD_NS && !calibrating) {
            long long due = last + e->period_ns - READ_LEAD_NS;
            struct timespec until = { (time_t)(due / 1000000000LL), (long)(due % 1000000000LL) };
            while (clock_nanosleep(CLOCK_BOOTTIME, TIMER_ABSTIME, &until, NULL) == EINTR && atomic_load(&e->on))
                ;
            if (!atomic_load(&e->on))
                break;
        }
        long long asked = now_ns();
        int status = 0, n = 0;
        if (e->m->midi) {
            if ((n = midi_next(e->m, w.data, e->maxp, &e->on)) < 0)
                break;
        } else {
            struct slot *s = submit(e->m, e->maddr & 0x0f, 1, NULL, NULL, IN_LENGTH, e->interval);
            if (!s) {
                printf("%.6f in 0x%02x: no read could be sent, the endpoint stops\n", now_s(), e->addr);
                break;
            }
            if (await(s, &e->on, 0, &status, w.data, sizeof w.data, &n) < 0)
                break;
        }
        long long got = now_ns();
        if (status != 0) {
            if (errors++ < 8)
                printf("%.6f in 0x%02x: the device answered a read with %d\n", now_s(), e->addr, status);
            usleep(100000);
            continue;
        }
        note(e->waits, got - asked);
        if (got - asked > wait_max)
            wait_max = got - asked;
        nwaits++;
        w.io.ep = (uint16_t)e->handle;
        w.io.flags = 0;
        w.io.length = (uint32_t)n;
        int r, err = 0;
        while ((r = ioctl(fd, USB_RAW_IOCTL_EP_WRITE, &w)) < 0) {
            err = errno;
            if ((err != EINTR && err != EAGAIN) || !atomic_load(&e->on))
                break;
            if (err == EAGAIN)
                bus_wait(e);
        }
        long long t = now_ns();
        if (r < 0) {
            if (err != EINTR && err != EAGAIN)
                printf("%.6f in 0x%02x: write failed, %s\n", t / 1e9, e->addr, strerror(err));
            break;
        }
        if (trace) {
            flockfile(trace); /* the other endpoints write to it too, and stdio locks each call alone */
            fprintf(trace, "%lld %02x %d", t, e->addr, n);
            for (int i = 0; i < n && i < 16; i++)
                fprintf(trace, " %02x", w.data[i]);
            fputc('\n', trace);
            funlockfile(trace);
        }
        if (last) {
            note(e->gaps, t - last);
            if (t - last > gap_max)
                gap_max = t - last;
            /* A report that was ready when the last poll ended: the gap to
               its own poll is the host's period, or a multiple of it. */
            if (calibrating && got - asked < 300000)
                ready_gaps++;
            ngaps++;
        }
        last = t;
        written++;
        if (t - window >= 1000000000LL) {
            if (calibrating && described && ready_gaps >= 8) {
                /* A gap to a report that was not ready is a period or longer,
                   so the shortest READY_GAPS of all stand for the ready ones. The
                   histogram's last bin holds every longer gap and says no
                   period. */
                long long usual = percentile_us(e->gaps, ready_gaps, 0.5) * 1000LL;
                if (usual >= HIST_US * 1000LL || usual + 100000 > described)
                    usual = described;
                if (llabs(usual - e->period_ns) > 100000)
                    printf("%.3f in 0x%02x: the host polls every %.3f ms, not %.3f\n", t / 1e9, e->addr, usual / 1e6,
                           e->period_ns / 1e6);
                e->period_ns = usual;
            }
            windows++;
            ready_gaps = 0;
            if (trace) {
                printf("%.3f in 0x%02x written=%u", t / 1e9, e->addr, written);
                if (ngaps)
                    printf(" gap_us p50=%d p99=%d max=%.1f", percentile_us(e->gaps, ngaps, 0.5),
                           percentile_us(e->gaps, ngaps, 0.99), gap_max / 1e3);
                if (nwaits)
                    printf(" answer_us p50=%d p99=%d max=%.1f", percentile_us(e->waits, nwaits, 0.5),
                           percentile_us(e->waits, nwaits, 0.99), wait_max / 1e3);
                printf("\n");
            }
            memset(e->gaps, 0, sizeof(unsigned) * (HIST_US + 1));
            memset(e->waits, 0, sizeof(unsigned) * (HIST_US + 1));
            written = ngaps = nwaits = 0;
            gap_max = wait_max = 0;
            window = t;
        }
    }
    return NULL;
}

/* Reports out_loop has handed to the device as SET_REPORT that the device
   has not answered yet. control() waits for them before it hands on the
   host's next request, so the device takes the host's requests in the order
   the host made them, as on the one control pipe HidD_SetOutputReport uses.
   The host's OUT transfer ends when out_loop reads it, so without the wait
   a Create New Effect that followed a Block Free could reach the device
   first. */
static pthread_mutex_t reroute_lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t reroute_cond = PTHREAD_COND_INITIALIZER;
static int reroutes;

static void reroute_add(int k)
{
    pthread_mutex_lock(&reroute_lock);
    reroutes += k;
    if (!reroutes)
        pthread_cond_broadcast(&reroute_cond);
    pthread_mutex_unlock(&reroute_lock);
}

/* Waits for the rerouted reports, at most a control transfer's timeout and a
   second, and no longer than the bridge is to run, which it looks at every
   100 ms as await() does: a device the box takes away never answers its
   report. The condition variable keeps its default clock, CLOCK_REALTIME. */
static void reroute_wait(void)
{
    struct timespec until;
    pthread_mutex_lock(&reroute_lock);
    for (int looks = CONTROL_TIMEOUT_MS / 100 + 10; reroutes > 0 && !stop && looks > 0; looks--) {
        clock_gettime(CLOCK_REALTIME, &until);
        until.tv_nsec += 100000000L;
        if (until.tv_nsec >= 1000000000L) {
            until.tv_sec++;
            until.tv_nsec -= 1000000000L;
        }
        while (reroutes > 0 && pthread_cond_timedwait(&reroute_cond, &reroute_lock, &until) != ETIMEDOUT)
            ;
    }
    pthread_mutex_unlock(&reroute_lock);
}

static void *out_loop(void *arg)
{
    struct endpoint *e = arg;
    struct {
        struct usb_raw_ep_io io;
        uint8_t data[MAX_XFER];
    } r;
    char what[48];
    /* The PID interface's reports go to the device as SET_REPORT(Output)
       on the control pipe, the request DirectInput's HidD_SetOutputReport
       makes (UsbipEmulatedDevice.Pid.cs 6-10). The device's PID block acts
       on that request and hands the report to the program, and hands an
       interrupt OUT report to the program alone (UsbipEmulatedDevice.Pid.cs
       30-32). Linux's PID driver sends its output reports on the interrupt
       OUT pipe when the device has one (usbhid/hid-core.c 534), so without
       this the device never saw its Block Free or Device Control, and every
       effect a Linux host made took a block that was never freed. A
       numbered report's first byte is its ID (hid-core.c 1891-1892, which
       usbhid's OUT queue fills at usbhid/hid-core.c 545). */
    const struct pid_patch *p = &pids[e->m->index];
    int as_set_report = p->iface >= 0 && e->miface == p->iface && p->ids;
    struct out_lines lines = { OUT_LINES, 0, now_ns() };
    unsigned errors = 0;
    snprintf(what, sizeof what, "out 0x%02x", e->addr);
    if (as_set_report)
        printf("%.6f %s: interface %d's reports go to the device as SET_REPORT(Output)\n", now_s(), what, e->iface);
    while (atomic_load(&e->on)) {
        r.io.ep = (uint16_t)e->handle;
        r.io.flags = 0;
        r.io.length = (uint32_t)e->maxp;
        int n = ioctl(fd, USB_RAW_IOCTL_EP_READ, &r);
        if (n < 0) {
            if (errno == EINTR)
                continue;
            if (errno == EAGAIN) {
                bus_wait(e);
                continue;
            }
            printf("%.6f %s: read failed, %s\n", now_s(), what, strerror(errno));
            break;
        }
        /* Counted before anything else, so control() cannot pass its wait
           between the read and the submit. */
        int status = 0, rerouted = as_set_report && n > 0;
        if (rerouted)
            reroute_add(1);
        if (out_spend(&lines, what))
            hexline(what, r.data, (size_t)n);
        if (e->m->midi)
            continue; /* what the host sends a MIDI function is dropped */
        /* The four motor levels of a GIP gamepad's rumble command go from 0
           to 100 (xone, driver/gamepad.c 17 and 133). Linux's xpad driver
           sends the strength / 512, up to 127 (xpad.c 1604-1605). PadForge
           multiplies the byte by 655 into 16 bits, so from 101 on a strong
           rumble came out as a weak one (HMaestroVirtualController.cs
           2142-2145 at bb59658c8). SDL sends 100 at most (SDL_hidapi_xboxone.c 665-667). */
        if (e->gip && n >= 10 && r.data[0] == 0x09 /* rumble */)
            for (int i = 6; i < 10; i++)
                if (r.data[i] > 100)
                    r.data[i] = 100;
        struct slot *s;
        if (rerouted) {
            const uint8_t setup[8] = { USB_DIR_OUT | USB_TYPE_CLASS | USB_RECIP_INTERFACE, 0x09 /* SET_REPORT */,
                                       r.data[0], 2 /* Output */, (uint8_t)e->miface, 0, (uint8_t)n, (uint8_t)(n >> 8) };
            s = submit(e->m, 0, 0, setup, r.data, n, 0);
        } else
            s = submit(e->m, e->maddr & 0x0f, 0, NULL, r.data, n, e->interval);
        if (!s) {
            if (rerouted)
                reroute_add(-1);
            printf("%.6f %s: the data could not be sent, the endpoint stops\n", now_s(), what);
            break;
        }
        int waited = await(s, &e->on, 0, &status, NULL, 0, NULL);
        if (rerouted)
            reroute_add(-1);
        if (waited < 0)
            break;
        if (status != 0 && errors++ < 8)
            printf("%.6f %s: the device answered %d\n", now_s(), what, status);
    }
    out_untold(&lines, what);
    return NULL;
}

/* ---- Raw Gadget: the isochronous endpoints ---- */

/* A sound card's endpoint moves one packet in each interval on the host's
   clock. A packet the host sends while no request waits is lost, and none is
   told (dwc2/gadget.c dwc2_gadget_handle_out_token_ep_disabled), and a
   request whose interval passed ends with ENODATA, or EXDEV on dwc3
   (dwc2/gadget.c dwc2_hsotg_ep_queue and dwc2_gadget_handle_incomplete_isoc_out,
   usb-proxy host-raw-gadget.cpp 143-145). Raw Gadget holds one request for
   an endpoint (raw_gadget.c 1094-1098). So the thread that waits on the
   endpoint does no more than take or give a packet and ask again, and a
   second one carries the sound to or from the device, BATCH_NS of it in a
   transfer. The ring between them is in whole audio frames.

   The device paces isochronous transfers by its own clock, one interval for
   each packet a transfer has, and starts that count anew when it lags by
   50 ms (UsbAudioEngine.SubmitIso). What the host plays goes to it as one
   packet a batch, so the count never gets ahead of the clock and a host
   whose clock runs faster than the box's builds up no delay. The reads of
   the microphone are of BATCH_NS each, two at a time. The ring gathers
   MIC_HELD batches before the first packet and after it ran dry, and the
   packets that leave for the host are a frame longer or shorter now and then
   to keep it there, as an asynchronous source sets its own rate (USB 2.0,
   chapter 5, Synchronization Type). */
#define BATCH_NS 4000000LL
#define STREAM_BYTES 32768
#define STREAM_MAXP 1024 /* the longest packet of one transaction */
#define PLAY_PENDING 8   /* what the device may hold of the host's sound, in batches */
#define MIC_PENDING 2
#define MIC_HELD 3       /* the batches that cover a device that answers late */

struct stream {
    pthread_mutex_t lock;
    pthread_cond_t cond;
    int batch;          /* the packets of BATCH_NS */
    int frame, nominal; /* the bytes of an audio frame, and of one interval */
    int head, bytes;    /* the ring's oldest byte and how many it holds */
    int packets;        /* the packets put in since the last batch was taken */
    unsigned sent, held, dropped, refused; /* counted by the carrying thread, printed by the other */
    uint8_t ring[STREAM_BYTES];
};

/* Puts N bytes in the ring. A full ring loses its oldest. Caller holds the lock. */
static void stream_put(struct stream *s, const uint8_t *data, int n)
{
    if (n > STREAM_BYTES - s->bytes) {
        int lose = n - (STREAM_BYTES - s->bytes);
        lose += (s->frame - lose % s->frame) % s->frame;
        s->head = (s->head + lose) % STREAM_BYTES;
        s->bytes -= lose;
        s->dropped += (unsigned)lose;
    }
    int at = (s->head + s->bytes) % STREAM_BYTES, first = STREAM_BYTES - at;
    if (first > n)
        first = n;
    memcpy(s->ring + at, data, (size_t)first);
    memcpy(s->ring, data + first, (size_t)(n - first));
    s->bytes += n;
}

/* Takes up to CAP bytes, whole frames. Caller holds the lock. */
static int stream_take(struct stream *s, uint8_t *data, int cap)
{
    int n = s->bytes < cap ? s->bytes : cap;
    n -= n % s->frame;
    int first = STREAM_BYTES - s->head;
    if (first > n)
        first = n;
    memcpy(data, s->ring + s->head, (size_t)first);
    memcpy(data + first, s->ring, (size_t)(n - first));
    s->head = (s->head + n) % STREAM_BYTES;
    s->bytes -= n;
    return n;
}

/* An isochronous endpoint's service interval: 2^(bInterval-1) microframes at
   high speed and frames at full speed (USB 2.0, 9.6.6). */
static long long service_period_ns(const uint8_t *d, int high)
{
    int interval = d[6] < 1 ? 1 : d[6] > 16 ? 16 : d[6];
    return (high ? 125000LL : 1000000LL) << (interval - 1);
}

/* The stream of an endpoint, its frame and rate read from the Type I format
   descriptor of the alternate setting it belongs to (Audio Data Formats 1.0,
   2.2.5: channels, bytes of a sample, then the rate at byte 8). */
static struct stream *stream_new(const uint8_t *format, long long period_ns)
{
    struct stream *s = calloc(1, sizeof *s);
    pthread_condattr_t a;
    if (!s)
        die("out of memory", NULL);
    pthread_mutex_init(&s->lock, NULL);
    pthread_condattr_init(&a);
    pthread_condattr_setclock(&a, CLOCK_MONOTONIC);
    pthread_cond_init(&s->cond, &a);
    pthread_condattr_destroy(&a);
    s->frame = 1;
    if (format && format[0] >= 11 && format[3] == 1 && format[4] && format[5]) {
        int rate = format[8] | format[9] << 8 | format[10] << 16;
        s->frame = format[4] * format[5];
        s->nominal = (int)(rate * period_ns / 1000000000LL) * s->frame;
    }
    s->batch = (int)(BATCH_NS / period_ns);
    s->batch = s->batch < 1 ? 1 : s->batch > MAX_PACKETS ? MAX_PACKETS : s->batch;
    return s;
}

/* Puts the thread ahead of the ordinary ones, so its next request is in
   place before the next interval. Without the right to it the thread goes on
   as it is (LimitRTPRIO in the box's unit). */
static void run_ahead(const char *what)
{
    struct sched_param p = { .sched_priority = 20 };
    int r = pthread_setschedparam(pthread_self(), SCHED_FIFO, &p);
    if (r)
        printf("%.6f %s: no real-time priority, %s\n", now_s(), what, strerror(r));
}

/* What an isochronous endpoint did in a second. */
struct tally {
    unsigned packets, bytes, missed, lost, dry;
    long long window, last, gap_max, turn_max;
};

/* With --trace, one line a second while packets move. missed counts the requests whose
   interval passed, and turn_us is the longest time the endpoint had no
   request, which has to stay under the interval. */
static void tell(struct endpoint *e, struct tally *y, long long t)
{
    struct stream *s = e->stream;
    if (t - y->window < 1000000000LL)
        return;
    if (y->packets) {
        pthread_mutex_lock(&s->lock);
        if (trace)
            printf("%.3f %s 0x%02x packets=%u bytes=%u missed=%u lost=%u gap_us max=%.1f turn_us max=%.1f transfers=%u "
                   "held=%u dropped=%u refused=%u dry=%u ring=%d\n",
                   t / 1e9, e->addr & USB_DIR_IN ? "in" : "out", e->addr, y->packets, y->bytes, y->missed, y->lost,
                   y->gap_max / 1e3, y->turn_max / 1e3, s->sent, s->held, s->dropped, s->refused, y->dry, s->bytes);
        s->sent = s->held = s->dropped = s->refused = 0;
        pthread_mutex_unlock(&s->lock);
    }
    long long last = y->last;
    memset(y, 0, sizeof *y);
    y->window = t;
    y->last = last;
}

/* What a request that failed means: 1 to ask again, 0 to end. A missed
   interval is counted. A suspended bus refuses the request, and the next try
   waits for the bus. */
static int iso_error(struct endpoint *e, struct tally *y, int err)
{
    if (err == EINTR)
        return 1;
    if (err == ENODATA || err == EXDEV || err == EOVERFLOW || err == EILSEQ || err == EPROTO) {
        if (++y->missed % 64 == 0)
            usleep(1000); /* a stream that is on with nothing in it */
        return 1;
    }
    if (err == EAGAIN) {
        bus_wait(e);
        return 1;
    }
    printf("%.6f %s 0x%02x: %s\n", now_s(), e->addr & USB_DIR_IN ? "in" : "out", e->addr, strerror(err));
    return 0;
}

/* Counts a packet and returns how many intervals passed without one since
   the last, 0 when none did or when the stream had stopped. A thread that
   wakes late by less than an interval has lost nothing, and an eighth of one
   allows for the time a wake takes. */
#define PAUSE_INTERVALS 64
static int tally_packet(struct endpoint *e, struct tally *y, long long asked, long long got, int n)
{
    long long passed = 0;
    if (y->last) {
        passed = (got - y->last + e->period_ns / 8) / e->period_ns - 1;
        if (passed >= PAUSE_INTERVALS)
            passed = 0;
        else if (got - y->last > y->gap_max)
            y->gap_max = got - y->last;
        if (passed >= 0 && asked - y->last > y->turn_max)
            y->turn_max = asked - y->last;
    }
    y->last = got;
    y->packets++;
    y->bytes += (unsigned)n;
    if (passed < 0)
        passed = 0;
    y->lost += (unsigned)passed;
    return (int)passed;
}

/* Takes what the host plays, one packet an interval. Silence goes in the
   place of a lost packet, so the sound after it keeps its time and nothing
   down the line runs short. */
static void *iso_out_loop(void *arg)
{
    static const uint8_t silence[STREAM_MAXP];
    struct endpoint *e = arg;
    struct stream *s = e->stream;
    struct {
        struct usb_raw_ep_io io;
        uint8_t data[STREAM_MAXP];
    } r;
    struct tally y;
    char what[48];
    memset(&y, 0, sizeof y);
    y.window = now_ns();
    snprintf(what, sizeof what, "out 0x%02x", e->addr);
    run_ahead(what);
    while (atomic_load(&e->on)) {
        r.io.ep = (uint16_t)e->handle;
        r.io.flags = 0;
        r.io.length = (uint32_t)e->maxp;
        long long asked = now_ns();
        int n = ioctl(fd, USB_RAW_IOCTL_EP_READ, &r), err = errno;
        long long got = now_ns();
        if (n < 0) {
            if (!iso_error(e, &y, err))
                break;
        } else if (n > 0) {
            int lost = tally_packet(e, &y, asked, got, n);
            n -= n % s->frame; /* a part of a frame would move every channel after it */
            pthread_mutex_lock(&s->lock);
            for (int i = 0; i < lost; i++, s->packets++)
                stream_put(s, silence, n);
            stream_put(s, r.data, n);
            if (++s->packets >= s->batch)
                pthread_cond_signal(&s->cond);
            pthread_mutex_unlock(&s->lock);
        }
        tell(e, &y, got);
    }
    return NULL;
}

/* Hands the host's sound to the device, a batch in a transfer. The device
   holds a transfer until its handler has it, so up to PLAY_PENDING of them
   wait there, and more stays in the ring until the ring is full. */
static void *iso_out_carry(void *arg)
{
    struct endpoint *e = arg;
    struct stream *s = e->stream;
    struct slot *sent[PLAY_PENDING];
    int first = 0, count = 0, status;
    uint8_t data[MAX_XFER];
    while (atomic_load(&e->on)) {
        struct timespec until;
        clock_gettime(CLOCK_MONOTONIC, &until);
        until.tv_nsec += 3 * BATCH_NS;
        if (until.tv_nsec >= 1000000000L) {
            until.tv_sec++;
            until.tv_nsec -= 1000000000L;
        }
        pthread_mutex_lock(&s->lock);
        /* The last packets of a stream that stopped are no whole batch, and
           they go when the wait is up. */
        while (s->packets < s->batch && atomic_load(&e->on))
            if (pthread_cond_timedwait(&s->cond, &s->lock, &until) == ETIMEDOUT)
                break;
        int n = stream_take(s, data, sizeof data);
        s->packets = 0;
        pthread_mutex_unlock(&s->lock);
        unsigned held = 0, refused = 0;
        while (count && (count == PLAY_PENDING || slot_done(sent[first]))) {
            if (count == PLAY_PENDING)
                held++;
            if (await(sent[first], &e->on, 0, &status, NULL, 0, NULL) < 0)
                n = 0; /* the stream stops, and the stop cancels the transfer */
            else if (status)
                refused++;
            first = (first + 1) % PLAY_PENDING;
            count--;
        }
        if (n <= 0 || !atomic_load(&e->on))
            continue;
        struct slot *q = submit_packets(e->m, e->maddr & 0x0f, 0, NULL, data, n, e->interval, 1);
        if (!q) {
            printf("%.6f out 0x%02x: the sound could not be sent, the endpoint stops\n", now_s(), e->addr);
            break;
        }
        sent[(first + count++) % PLAY_PENDING] = q;
        pthread_mutex_lock(&s->lock);
        s->sent++;
        s->held += held;
        s->refused += refused;
        pthread_mutex_unlock(&s->lock);
    }
    for (; count; count--, first = (first + 1) % PLAY_PENDING)
        await(sent[first], &e->on, 1, &status, NULL, 0, NULL);
    return NULL;
}

/* Gives the host the microphone's sound, one packet an interval. */
static void *iso_in_loop(void *arg)
{
    struct endpoint *e = arg;
    struct stream *s = e->stream;
    struct {
        struct usb_raw_ep_io io;
        uint8_t data[STREAM_MAXP];
    } w;
    struct tally y;
    int seen = 0, low = 0, bend = 0, gathering = 1, batch = s->batch * s->nominal;
    char what[48];
    memset(&y, 0, sizeof y);
    y.window = now_ns();
    snprintf(what, sizeof what, "in 0x%02x", e->addr);
    run_ahead(what);
    while (atomic_load(&e->on)) {
        /* Every 16 packets the ring's lowest level says whether the host
           takes sound faster or slower than the device gives it. A device
           that was held up gives what it owes in one go, which is more than
           a clock's drift, and what is over the held batches goes. */
        int want = s->nominal + bend, n = 0;
        bend = 0;
        if (want > e->maxp)
            want = e->maxp - e->maxp % s->frame;
        pthread_mutex_lock(&s->lock);
        if (gathering && s->bytes >= MIC_HELD * batch)
            gathering = seen = 0;
        if (!gathering) {
            if (!seen || s->bytes < low)
                low = s->bytes;
            if (++seen == 16) {
                if (low > 2 * MIC_HELD * batch) {
                    s->head = (s->head + low - MIC_HELD * batch) % STREAM_BYTES;
                    s->bytes -= low - MIC_HELD * batch;
                    s->dropped += (unsigned)(low - MIC_HELD * batch);
                } else {
                    bend = low < (MIC_HELD - 1) * batch ? -s->frame : low > MIC_HELD * batch ? s->frame : 0;
                }
                seen = 0;
            }
            n = stream_take(s, w.data, want);
        }
        pthread_mutex_unlock(&s->lock);
        if (n < want) {
            memset(w.data + n, 0, (size_t)(want - n));
            y.dry++;
            gathering = 1;
        }
        w.io.ep = (uint16_t)e->handle;
        w.io.flags = 0;
        w.io.length = (uint32_t)want;
        long long asked = now_ns();
        int k = ioctl(fd, USB_RAW_IOCTL_EP_WRITE, &w), err = errno;
        long long got = now_ns();
        if (k < 0) {
            if (!iso_error(e, &y, err))
                break;
        } else {
            tally_packet(e, &y, asked, got, k);
        }
        tell(e, &y, got);
    }
    return NULL;
}

/* Keeps MIC_PENDING reads of the microphone at the device and puts what they
   bring in the ring. */
static void *iso_in_carry(void *arg)
{
    struct endpoint *e = arg;
    struct stream *s = e->stream;
    struct slot *asked[MIC_PENDING];
    int first = 0, count = 0, status, n;
    uint8_t data[MAX_XFER];
    while (atomic_load(&e->on)) {
        while (count < MIC_PENDING) {
            struct slot *q = submit_packets(e->m, e->maddr & 0x0f, 1, NULL, NULL, s->batch * s->nominal, e->interval,
                                            s->batch);
            if (!q)
                break;
            asked[(first + count++) % MIC_PENDING] = q;
        }
        if (!count) {
            printf("%.6f in 0x%02x: no read could be sent, the endpoint stops\n", now_s(), e->addr);
            break;
        }
        int r = await(asked[first], &e->on, 0, &status, data, sizeof data, &n);
        first = (first + 1) % MIC_PENDING;
        count--;
        if (r < 0)
            break;
        pthread_mutex_lock(&s->lock);
        s->sent++;
        if (status)
            s->refused++;
        else
            stream_put(s, data, n - n % s->frame);
        pthread_mutex_unlock(&s->lock);
        if (status)
            usleep(100000);
    }
    for (; count; count--, first = (first + 1) % MIC_PENDING)
        await(asked[first], &e->on, 1, &status, NULL, 0, NULL);
    return NULL;
}

static void on_signal(int s)
{
    if (s != SIGUSR1)
        stop = 1; /* SIGUSR1 only interrupts a blocked ioctl */
}

/* Signals the thread until it exits. A signal sent just before the thread
   blocks would be missed, so it is sent again every 20 ms. */
static void join(pthread_t t)
{
    for (;;) {
        struct timespec until;
        pthread_kill(t, SIGUSR1);
        clock_gettime(CLOCK_REALTIME, &until);
        until.tv_nsec += 20000000;
        if (until.tv_nsec >= 1000000000) {
            until.tv_sec++;
            until.tv_nsec -= 1000000000;
        }
        if (pthread_timedjoin_np(t, NULL, &until) == 0)
            return;
    }
}

/* Stops the endpoints of interface IFACE, or of every interface with -1:
   ends their threads, cancels the transfers they left waiting at the device,
   and disables them. */
static void endpoints_stop(int iface)
{
    struct endpoint *ending[MAX_EPS];
    int n = 0;
    for (int i = 0; i < MAX_EPS; i++)
        if (eps[i].used && (iface < 0 || eps[i].iface == iface)) {
            atomic_store(&eps[i].on, 0);
            ending[n++] = &eps[i];
        }
    if (!n)
        return;
    pthread_mutex_lock(&table_lock);
    for (int i = 0; i < MAX_SLOTS; i++)
        pthread_cond_broadcast(&slots[i].cond);
    pthread_mutex_unlock(&table_lock);
    pthread_mutex_lock(&bus_lock);
    pthread_cond_broadcast(&bus_cond); /* for the ones that wait in bus_wait */
    pthread_mutex_unlock(&bus_lock);
    for (int i = 0; i < n; i++) {
        struct stream *s = ending[i]->stream;
        if (s) {
            pthread_mutex_lock(&s->lock);
            pthread_cond_broadcast(&s->cond);
            pthread_mutex_unlock(&s->lock);
        }
        if (ending[i]->thread_on)
            join(ending[i]->thread);
        if (ending[i]->carry_on)
            join(ending[i]->carry);
    }
    /* Only a transfer whose waiter gave up is canceled, and the other
       endpoints' waiters have not. */
    for (int i = 0; i < MAX_SLOTS; i++)
        cancel(&slots[i]);
    for (int i = 0; i < n; i++) {
        struct endpoint *e = ending[i];
        if (ioctl(fd, USB_RAW_IOCTL_EP_DISABLE, e->handle) < 0)
            printf("%.6f disabling 0x%02x failed: %s\n", now_s(), e->addr, strerror(errno));
        free(e->gaps);
        free(e->waits);
        if (e->stream) {
            pthread_mutex_destroy(&e->stream->lock);
            pthread_cond_destroy(&e->stream->cond);
            free(e->stream);
        }
        e->gaps = e->waits = NULL;
        e->stream = NULL;
        e->used = 0;
    }
    if (iface < 0)
        printf("%.6f endpoints off\n", now_s());
    else
        printf("%.6f interface %d's endpoints off\n", now_s(), iface);
}

/* Enables the endpoints of interface IFACE's alternate setting ALT, or with
   IFACE -1 those of every interface's first setting, then starts the threads.
   Raw Gadget picks the controller endpoint whose number the descriptor names
   (raw_ioctl_ep_enable), so the host sees the device's own addresses. */
static void endpoints_start(int want_iface, int want_alt)
{
    char text[512] = "";
    size_t k = 0;
    int alt = 0, iface = -1, gip = 0, high = at_high_speed(), n = 0;
    const uint8_t *format = NULL; /* the setting's sound format */
    struct endpoint *starting[MAX_EPS];
    sigset_t block, old;
    if (want_iface < 0)
        memset(setting_now, 0, sizeof setting_now);
    else
        setting_now[want_iface & 0xff] = (uint8_t)want_alt;
    for (int i = config_desc[0]; i + 1 < config_len && config_desc[i] >= 2 && i + config_desc[i] <= config_len;
         i += config_desc[i]) {
        const uint8_t *d = config_desc + i;
        struct endpoint *e = NULL;
        if (d[1] == USB_DT_INTERFACE && d[0] >= USB_DT_INTERFACE_SIZE) {
            alt = d[3];
            iface = d[2];
            format = NULL;
            gip = d[5] == 0xFF && d[6] == 0x47 && d[7] == 0xD0;
        }
        if (d[1] == 0x24 && d[0] >= 3 && d[2] == 2)
            format = d;
        if (d[1] != USB_DT_ENDPOINT || d[0] < USB_DT_ENDPOINT_SIZE)
            continue;
        if (want_iface < 0 ? alt != 0 : iface != want_iface || alt != want_alt)
            continue;
        for (int j = 0; j < MAX_EPS && !e; j++)
            if (!eps[j].used)
                e = &eps[j];
        int iso = (d[3] & USB_ENDPOINT_XFERTYPE_MASK) == USB_ENDPOINT_XFER_ISOC, maxp = (d[4] | d[5] << 8) & 0x7ff;
        if (!e || maxp > MAX_XFER)
            continue;
        memset(e, 0, sizeof *e);
        if (iso) {
            /* No device HIDMaestro has names a feedback endpoint, and the
               bridge has nothing to say on one (USB 2.0, 9.6.6, usage 01).
               Usage 10 is data that carries the feedback by its amount. */
            const char *why = (d[3] & 0x30) == 0x10   ? "a feedback endpoint"
                              : maxp > STREAM_MAXP || d[5] & 0x18 ? "more than one transaction an interval"
                                                      : NULL;
            e->period_ns = service_period_ns(d, high);
            if (!why) {
                e->stream = stream_new(format, e->period_ns);
                /* A full ring loses whole frames (stream_put), so a frame has
                   to fit in a packet. */
                if (((d[2] & USB_DIR_IN) && !e->stream->nominal) || e->stream->frame > maxp)
                    why = "no sound format";
            }
            if (why) {
                printf("%.6f 0x%02x is not served: %s\n", now_s(), d[2], why);
                free(e->stream);
                e->stream = NULL;
                continue;
            }
        } else {
            e->period_ns = (d[2] & USB_DIR_IN) ? poll_period_ns(d, high) : 0;
        }
        struct usb_endpoint_descriptor ed;
        memset(&ed, 0, sizeof ed);
        memcpy(&ed, d, USB_DT_ENDPOINT_SIZE);
        int h = ioctl(fd, USB_RAW_IOCTL_EP_ENABLE, &ed);
        if (h < 0) {
            printf("%.6f enabling 0x%02x failed: %s\n", now_s(), d[2], strerror(errno));
            free(e->stream);
            e->stream = NULL;
            continue;
        }
        e->addr = d[2];
        e->handle = h;
        e->maxp = maxp;
        e->interval = d[6];
        e->iface = iface;
        e->gip = gip;
        e->m = ep_map[(d[2] & USB_DIR_IN) != 0][d[2] & 0x0f].m;
        e->maddr = ep_map[(d[2] & USB_DIR_IN) != 0][d[2] & 0x0f].number;
        e->miface = iface >= 0 ? iface_map[iface].number : -1;
        e->gaps = calloc(HIST_US + 1, sizeof(unsigned));
        e->waits = calloc(HIST_US + 1, sizeof(unsigned));
        if (!e->gaps || !e->waits)
            die("out of memory", NULL);
        e->used = 1;
        atomic_store(&e->on, 1);
        starting[n++] = e;
        if (k + 40 < sizeof text)
            k += (size_t)snprintf(text + k, sizeof text - k, " 0x%02x/%d%s", d[2], d[6], iso ? "(sound)" : "");
    }
    if (want_iface < 0)
        printf("%.6f endpoints on at %s speed, address/bInterval:%s\n", now_s(), high ? "high" : "full", text);
    else
        printf("%.6f interface %d setting %d, address/bInterval:%s\n", now_s(), want_iface, want_alt,
               n ? text : " none");
    /* The threads start with SIGINT and SIGTERM blocked, so those reach the
       main thread and interrupt its wait for events. */
    sigemptyset(&block);
    sigaddset(&block, SIGINT);
    sigaddset(&block, SIGTERM);
    pthread_sigmask(SIG_BLOCK, &block, &old);
    for (int i = 0; i < n; i++) {
        struct endpoint *e = starting[i];
        int in = (e->addr & USB_DIR_IN) != 0;
        if (e->stream && pthread_create(&e->carry, NULL, in ? iso_in_carry : iso_out_carry, e) == 0)
            e->carry_on = 1;
        if (pthread_create(&e->thread, NULL,
                           e->stream ? (in ? iso_in_loop : iso_out_loop) : in ? in_loop : out_loop, e) == 0)
            e->thread_on = 1;
    }
    pthread_sigmask(SIG_SETMASK, &old, NULL);
}

/* The alternate settings the host can choose for an interface. */
static int settings_of(int iface)
{
    int n = 0;
    for (int i = config_desc[0]; i + 1 < config_len && config_desc[i] >= 2; i += config_desc[i])
        n += config_desc[i + 1] == USB_DT_INTERFACE && i + 3 < config_len && config_desc[i + 2] == iface;
    return n;
}

/* SET_FEATURE(PORT_RESET) to USB_RT_PORT for port 1. */
static void device_reset(void)
{
    static const uint8_t port_reset[8] = { 0x23, USB_REQ_SET_FEATURE, 4, 0, 1, 0, 0, 0 };
    char text[96];
    for (int k = 0; k < nmembers; k++) {
        if (members[k].midi)
            continue; /* the bridge's own function has no state to reset */
        int status = control_xfer(&members[k], port_reset, NULL, 0, NULL, 0, NULL, CONTROL_TIMEOUT_MS);
        if (nmembers == 1)
            printf("%.6f device reset: %s\n", now_s(), status == 0 ? "done" : status_text(status, text, sizeof text));
        else
            printf("%.6f device %d reset: %s\n", now_s(), k,
                   status == 0 ? "done" : status_text(status, text, sizeof text));
    }
}

static void control(const struct usb_ctrlrequest *c)
{
    const uint8_t *setup = (const uint8_t *)c;
    int type = c->bRequestType & USB_TYPE_MASK, in = (c->bRequestType & USB_DIR_IN) != 0;
    uint16_t value = le16toh(c->wValue), length = le16toh(c->wLength);
    int status, n = 0;
    char text[160];

    struct member *cm = &members[0]; /* the member the request goes to */
    uint8_t routed[8];
    reroute_wait();
    if (nmembers > 1) {
        cm = composite_route(c, routed, ep0.data);
        if (!cm) {
            if (route_refusal)
                stall(c, route_refusal);
            else
                answer(c, (size_t)route_length);
            return;
        }
        setup = routed;
    } else if (cm->gamepad_alone && type == USB_TYPE_STANDARD && c->bRequest == USB_REQ_GET_DESCRIPTOR
               && (c->bRequestType & USB_RECIP_MASK) == USB_RECIP_DEVICE && (value >> 8) == USB_DT_CONFIG) {
        /* The device holds four interfaces, and the host gets the one. */
        memcpy(ep0.data, config_desc, (size_t)config_len);
        answer(c, (size_t)config_len);
        return;
    }
    if (in && length) {
        status = control_xfer(cm, setup, NULL, 0, ep0.data, sizeof ep0.data, &n, CONTROL_TIMEOUT_MS);
        if (status != 0) {
            stall(c, status_text(status, text, sizeof text));
            return;
        }
        if (type == USB_TYPE_STANDARD && c->bRequest == USB_REQ_GET_DESCRIPTOR && n >= 8 && ep0.data[7] < 64
            && ((value >> 8) == USB_DT_DEVICE || (value >> 8) == USB_DT_DEVICE_QUALIFIER))
            ep0.data[7] = 64;
        if (type == USB_TYPE_STANDARD && c->bRequest == USB_REQ_GET_DESCRIPTOR)
            n = pid_patch_answer(cm, setup, n);
        answer(c, (size_t)n);
        return;
    }

    if (type == USB_TYPE_STANDARD && c->bRequest == USB_REQ_SET_CONFIGURATION && !in) {
        if (nmembers > 1) {
            /* Each member takes its own configuration, or none. */
            status = 0;
            for (int k = 0; k < nmembers && status == 0; k++) {
                uint8_t each[8] = { 0, USB_REQ_SET_CONFIGURATION, (value & 0xff) ? members[k].config_desc[5] : 0, 0, 0, 0,
                                    0, 0 };
                status = control_xfer(&members[k], each, NULL, 0, NULL, 0, NULL, CONTROL_TIMEOUT_MS);
            }
        } else {
            status = control_xfer(cm, setup, NULL, 0, NULL, 0, NULL, CONTROL_TIMEOUT_MS);
        }
        if (status != 0) {
            stall(c, status_text(status, text, sizeof text));
            return;
        }
        endpoints_stop(-1);
        configured = value & 0xff;
        if (configured && configured == config_desc[5]) {
            if (ioctl(fd, USB_RAW_IOCTL_VBUS_DRAW, (unsigned long)config_desc[8]) < 0)
                printf("%.6f vbus draw failed: %s\n", now_s(), strerror(errno));
            if (ioctl(fd, USB_RAW_IOCTL_CONFIGURE, 0) < 0)
                printf("%.6f configure failed: %s\n", now_s(), strerror(errno));
            endpoints_start(-1, 0);
        }
        ack(c, "configuration set");
        return;
    }

    if (type == USB_TYPE_STANDARD && c->bRequest == USB_REQ_SET_INTERFACE && !in && !length) {
        /* The interface's endpoints end, the device takes the setting, and
           the setting's own endpoints start before the ack, since the host
           may send to them at once after it. An interface with one setting
           keeps its endpoints, as before, and one whose device refuses the
           setting goes on with the one it had. */
        int iface = le16toh(c->wIndex) & 0xff, several = configured && settings_of(iface) > 1;
        if (several)
            endpoints_stop(iface);
        status = control_xfer(cm, setup, NULL, 0, NULL, 0, NULL, CONTROL_TIMEOUT_MS);
        if (several)
            endpoints_start(iface, status == 0 ? value & 0xff : setting_now[iface]);
        if (status != 0) {
            stall(c, status_text(status, text, sizeof text));
            return;
        }
        ack(c, "");
        return;
    }

    if (!length) {
        status = control_xfer(cm, setup, NULL, 0, NULL, 0, NULL, CONTROL_TIMEOUT_MS);
        if (status != 0) {
            stall(c, status_text(status, text, sizeof text));
            return;
        }
        ack(c, "");
        return;
    }

    /* OUT data: read first, which acks the request, then handed on. */
    ep0.io.ep = 0;
    ep0.io.flags = 0;
    ep0.io.length = length < sizeof ep0.data ? length : sizeof ep0.data;
    int r = ioctl(fd, USB_RAW_IOCTL_EP0_READ, &ep0);
    if (r < 0) {
        snprintf(text, sizeof text, "data read failed: %s", ep0_failure());
        outcome(c, text);
        return;
    }
    status = control_xfer(cm, setup, ep0.data, r, NULL, 0, NULL, CONTROL_TIMEOUT_MS);
    if (status == 0 && type != USB_TYPE_STANDARD && !out_spend(&control_lines, "control"))
        return;
    size_t k = (size_t)snprintf(text, sizeof text, "data %d%s", r, status == 0 ? ":" : ", refused:");
    for (int i = 0; i < r && k + 4 < sizeof text; i++)
        k += (size_t)snprintf(text + k, sizeof text - k, " %02x", ep0.data[i]);
    outcome(c, text);
}

/* ---- the probe ---- */

static void print_string(int index)
{
    uint8_t b[256];
    char text[128];
    int n = get_descriptor(&members[0], USB_DT_STRING, index, 0x0409, USB_RECIP_DEVICE, b, 255);
    if (n < 2) {
        printf("string %d: none\n", index);
        return;
    }
    size_t k = 0;
    for (int i = 2; i + 1 < n && k < sizeof text - 1; i += 2)
        text[k++] = b[i + 1] == 0 && b[i] >= 0x20 && b[i] < 0x7f ? (char)b[i] : '?';
    text[k] = 0;
    printf("string %d: \"%s\"\n", index, text);
}

/* Prints what a host would read from the device, then one summary line that
   starts with "probe:". Exit status 0 when a report came, 3 when none came on
   any interrupt IN endpoint within 3 s, 4 when the device has no interrupt IN
   endpoint, 5 when a HID report descriptor did not come whole. A device that
   waits for a host's handshake before it reports gives status 3 here. */
static int probe(const char *path)
{
    uint8_t b[MAX_XFER];
    int iface = -1, iface_class = -1, nin = 0, hid = 0, short_report_desc = 0;
    int in_eps[MAX_EPS], in_intervals[MAX_EPS];
    double report_desc_ms = 0;
    char summary[256];
    nmembers = 1;
    members[0].index = 0;
    import_device(&members[0], path, "1-1");
    reader_start(&members[0]);
    read_descriptors(&members[0]);
    present_member(&members[0]);
    hexline("device", device_desc, sizeof device_desc);
    hexline("configuration", config_desc, (size_t)config_len);
    int n = get_descriptor(&members[0], USB_DT_STRING, 0, 0, USB_RECIP_DEVICE, b, 255);
    if (n > 0)
        hexline("languages", b, (size_t)n);
    for (int i = 14; i <= 16; i++)
        if (device_desc[i])
            print_string(device_desc[i]);
    for (int i = config_desc[0]; i + 1 < config_len && config_desc[i] >= 2; i += config_desc[i]) {
        const uint8_t *d = config_desc + i;
        if (d[1] == USB_DT_INTERFACE) {
            iface = d[3] == 0 ? d[2] : -1;
            iface_class = d[5];
        }
        /* A HID interface's class descriptor. An XUSB interface's type 0x21
           descriptor is another layout and is skipped by the class test. */
        if (d[1] == 0x21 && iface >= 0 && iface_class == 3 && d[0] >= 9 && d[6] == 0x22) {
            int length = d[7] | d[8] << 8;
            long long t = now_ns();
            int got = get_descriptor(&members[0], 0x22, 0, iface, USB_RECIP_INTERFACE, b, length);
            double ms = (now_ns() - t) / 1e6;
            char what[64];
            if (ms > report_desc_ms)
                report_desc_ms = ms;
            hid++;
            if (got != length)
                short_report_desc = 1;
            snprintf(what, sizeof what, "interface %d report descriptor (%d of %d, %.1f ms)", iface, got, length, ms);
            hexline(what, b, got > 0 ? (size_t)got : 0);
        }
        if (d[1] == USB_DT_ENDPOINT && iface >= 0 && nin < MAX_EPS && (d[2] & USB_DIR_IN)
            && (d[3] & USB_ENDPOINT_XFERTYPE_MASK) == USB_ENDPOINT_XFER_INT) {
            in_eps[nin] = d[2];
            in_intervals[nin] = d[6];
            nin++;
        }
    }
    uint8_t set_config[8] = { 0, USB_REQ_SET_CONFIGURATION, config_desc[5], 0, 0, 0, 0, 0 };
    int status = control_xfer(&members[0], set_config, NULL, 0, NULL, 0, NULL, CONTROL_TIMEOUT_MS);
    printf("set configuration %d: %d\n", config_desc[5], status);
    int k = snprintf(summary, sizeof summary, "probe: %04x:%04x speed %d, configuration %d bytes, %d HID interface%s",
                     device_desc[8] | device_desc[9] << 8, device_desc[10] | device_desc[11] << 8, device_speed,
                     config_len, hid, hid == 1 ? "" : "s");
    if (hid)
        k += snprintf(summary + k, sizeof summary - (size_t)k, ", report descriptor %s%.1f ms",
                      short_report_desc ? "SHORT " : "", report_desc_ms);
    if (!nin) {
        printf("%s, no interrupt IN endpoint\n", summary);
        return 4;
    }

    /* One read on each interrupt IN endpoint. The first to answer is the
       endpoint the device reports on. */
    struct slot *reads[MAX_EPS];
    long long asked = now_ns();
    int first = -1, actual = 0;
    for (int i = 0; i < nin; i++)
        reads[i] = submit(&members[0], in_eps[i] & 0x0f, 1, NULL, NULL, IN_LENGTH, in_intervals[i]);
    while (first < 0 && now_ns() - asked < 3000000000LL) {
        for (int i = 0; i < nin && first < 0; i++)
            if (reads[i] && slot_done(reads[i]))
                first = i;
        if (first < 0)
            usleep(1000);
    }
    double first_ms = (now_ns() - asked) / 1e6;
    for (int i = 0; i < nin; i++) {
        if (!reads[i])
            continue;
        if (i == first) {
            await(reads[i], NULL, 1, &status, b, sizeof b, &actual);
        } else {
            int ignored;
            if (await(reads[i], NULL, 1, &ignored, NULL, 0, NULL) < 0)
                cancel(reads[i]);
        }
    }
    if (first < 0) {
        printf("%s, no report on %d interrupt IN endpoint%s in 3 s\n", summary, nin, nin == 1 ? "" : "s");
        return short_report_desc ? 5 : 3;
    }
    char what[64];
    snprintf(what, sizeof what, "in 0x%02x status %d after %.3f ms:", in_eps[first], status, first_ms);
    hexline(what, b, (size_t)actual);

    /* Reports in the next second on that endpoint. */
    int count = 0, last_len = actual;
    long long start = now_ns();
    while (now_ns() - start < 1000000000LL) {
        int got = 0;
        struct slot *s = submit(&members[0], in_eps[first] & 0x0f, 1, NULL, NULL, IN_LENGTH, in_intervals[first]);
        if (!s)
            break;
        if (await(s, NULL, 1000, &status, b, sizeof b, &got) < 0) {
            cancel(s);
            break;
        }
        if (status == 0) {
            count++;
            last_len = got;
        }
    }
    printf("%s, first report on 0x%02x: %d bytes after %.1f ms, %d reports in the next second, last %d bytes\n",
           summary, in_eps[first], actual, first_ms, count, last_len);
    usleep(50000); /* lets the unlink answers arrive before the connection closes */
    return short_report_desc ? 5 : 0;
}

static void list_endpoints(void)
{
    static struct usb_raw_eps_info info;
    char text[1024];
    size_t k = 0;
    memset(&info, 0, sizeof info);
    int n = ioctl(fd, USB_RAW_IOCTL_EPS_INFO, &info);
    for (int i = 0; i < n && k < sizeof text - 32; i++)
        k += (size_t)snprintf(text + k, sizeof text - k, " %s", (const char *)info.eps[i].name);
    printf("%.6f controller endpoints (%d):%s\n", now_s(), n, n > 0 ? text : "");
}

/* Binds a gadget to the controller and lets it go again, which leaves the port
   quiet. dwc2 sets its soft disconnect bit once a gadget driver binds or
   leaves (drivers/usb/dwc2/gadget.c, dwc2_hsotg_init and dwc2_hsotg_pullup)
   and not before, so from the boot on the port's data line says that a
   device is there while nothing answers behind it. Windows then lists an
   unknown USB device whose descriptor request failed, until the first
   controller is presented. Where another gadget holds the controller, it
   keeps it. */
static int rest(const char *name)
{
    struct usb_raw_init init;
    if (strlen(name) >= sizeof udc)
        die("the controller's name is too long", name);
    strcpy(udc, name);
    read_udc_driver();
    fd = open("/dev/raw-gadget", O_RDWR);
    if (fd < 0)
        die("cannot open /dev/raw-gadget", strerror(errno));
    memset(&init, 0, sizeof init);
    strcpy((char *)init.driver_name, udc_driver);
    strcpy((char *)init.device_name, udc);
    init.speed = USB_SPEED_HIGH;
    if (ioctl(fd, USB_RAW_IOCTL_INIT, &init) < 0)
        die("init failed", strerror(errno));
    if (ioctl(fd, USB_RAW_IOCTL_RUN, 0) < 0)
        die("run failed", strerror(errno));
    close(fd);
    printf("%.6f %s is quiet until a device is presented\n", now_s(), udc);
    return 0;
}

int main(int argc, char **argv)
{
    static const char *const names[] = { "invalid", "connect", "control", "suspend", "resume", "reset", "disconnect" };
    struct usb_raw_init init;
    struct {
        struct usb_raw_event e;
        struct usb_ctrlrequest ctrl;
    } ev;
    struct sigaction sa;

    setvbuf(stdout, NULL, _IOLBF, 0);
    main_thread = pthread_self();
    memset(&sa, 0, sizeof sa); /* no SA_RESTART, so the signals interrupt blocked ioctls */
    sa.sa_handler = on_signal;
    sigaction(SIGINT, &sa, NULL);
    sigaction(SIGTERM, &sa, NULL);
    sigaction(SIGUSR1, &sa, NULL);
    slots_init();

    if (argc == 3 && !strcmp(argv[1], "--probe"))
        return probe(argv[2]);
    if (argc == 3 && !strcmp(argv[1], "--rest"))
        return rest(argv[2]);
    int nsockets = argc - 2;
    if (argc >= 5 && !strcmp(argv[argc - 2], "--trace"))
        nsockets -= 2;
    if (argc < 3 || nsockets < 1 || nsockets > MAX_MEMBERS || strlen(argv[1]) >= sizeof udc) {
        fprintf(stderr, "usage: usbip-gadget UDC {[gamepad:]SOCKET[,BUSID] | midi:PATH,NAME}... [--trace FILE]\n       usbip-gadget --probe SOCKET\n       usbip-gadget --rest UDC\n");
        return 2;
    }
    if (nsockets < argc - 2) {
        if (!(trace = fopen(argv[argc - 1], "w")))
            die("cannot open the trace file", argv[argc - 1]);
        setvbuf(trace, NULL, _IOLBF, 0); /* readable while the program runs */
    }
    strcpy(udc, argv[1]);
    read_udc_driver();
    for (int k = 0; k < nsockets; k++) {
        struct member *m = &members[nmembers];
        m->index = nmembers++;
        /* PATH or PATH,BUSID: the device's bus ID on its socket, 1-1 when
           none is given. midi:PATH,NAME: a MIDI function the bridge serves. */
        static char path[sizeof ((struct sockaddr_un *)0)->sun_path];
        const char *arg = argv[2 + k], *comma = strrchr(arg, ',');
        if (!strncmp(arg, "midi:", 5)) {
            const char *first = strchr(arg + 5, ',');
            size_t span = first ? (size_t)(first - arg - 5) : strlen(arg + 5);
            if (span >= sizeof path)
                die("socket path too long", arg);
            memcpy(path, arg + 5, span);
            path[span] = 0;
            midi_member(m, path, first ? first + 1 : "");
            continue;
        }
        /* gamepad:PATH[,BUSID]: an Xbox 360 pad that presents its game
           controller interface alone (strip_to_gamepad). */
        if (!strncmp(arg, "gamepad:", 8)) {
            m->gamepad_alone = 1;
            arg += 8;
        }
        size_t length = comma ? (size_t)(comma - arg) : strlen(arg);
        if (length >= sizeof path)
            die("socket path too long", arg);
        memcpy(path, arg, length);
        path[length] = 0;
        import_device(m, path, comma ? comma + 1 : "1-1");
        reader_start(m);
        read_descriptors(m);
        if (m->gamepad_alone)
            strip_to_gamepad(m);
    }
    for (int k = 0; k < nmembers; k++)
        pid_patch_prepare(&members[k]);
    /* Those reads look to a device like a host that has set it up, and
       HIDMaestro gives such a host another serial number than the one that
       names the device (UsbDescriptorSet.ServesOwnSerial). The computer's own
       first reset may come before the bridge hears of it. */
    device_reset();
    if (nmembers > 1) {
        const char *refusal = composite_refusal();
        if (refusal)
            die("the devices cannot share the port", refusal);
        present_composite();
        printf("%.6f composite: %d devices, %d interfaces, %d bytes of configuration\n", now_s(), nmembers,
               config_desc[4], config_len);
    } else {
        present_member(&members[0]);
    }
    if (device_speed != USB_SPEED_FULL && device_speed != USB_SPEED_HIGH)
        die("the device's speed is neither full nor high", NULL);

    fd = open("/dev/raw-gadget", O_RDWR);
    if (fd < 0)
        die("cannot open /dev/raw-gadget", strerror(errno));
    memset(&init, 0, sizeof init);
    strcpy((char *)init.driver_name, udc_driver);
    strcpy((char *)init.device_name, udc);
    init.speed = (uint8_t)device_speed;
    if (ioctl(fd, USB_RAW_IOCTL_INIT, &init) < 0)
        die("init failed", strerror(errno));
    if (ioctl(fd, USB_RAW_IOCTL_RUN, 0) < 0)
        die("run failed", strerror(errno));
    printf("%.6f start: %04x:%04x on %s at %s speed, configuration %d, %d bytes\n", now_s(),
           device_desc[8] | device_desc[9] << 8, device_desc[10] | device_desc[11] << 8, udc,
           device_speed == USB_SPEED_HIGH ? "high" : "full", config_desc[5], config_len);

    while (!stop) {
        ev.e.type = 0;
        ev.e.length = sizeof ev.ctrl;
        if (ioctl(fd, USB_RAW_IOCTL_EVENT_FETCH, &ev) < 0) {
            if (errno == EINTR)
                continue;
            printf("%.6f event fetch failed: %s\n", now_s(), strerror(errno));
            break;
        }
        switch (ev.e.type) {
        case USB_RAW_EVENT_CONTROL:
            control(&ev.ctrl);
            break;
        case USB_RAW_EVENT_CONNECT:
            printf("%.6f connect (bound to the controller)\n", now_s());
            list_endpoints();
            break;
        case USB_RAW_EVENT_RESET:
        case USB_RAW_EVENT_DISCONNECT:
            printf("%.6f %s\n", now_s(), names[ev.e.type]);
            bus_state(0);
            endpoints_stop(-1);
            configured = 0;
            device_reset();
            break;
        case USB_RAW_EVENT_SUSPEND:
        case USB_RAW_EVENT_RESUME:
            bus_state(ev.e.type == USB_RAW_EVENT_SUSPEND);
            printf("%.6f %s\n", now_s(), names[ev.e.type]);
            break;
        default:
            printf("%.6f %s\n", now_s(), ev.e.type < sizeof names / sizeof names[0] ? names[ev.e.type] : "other event");
            break;
        }
    }
    endpoints_stop(-1);
    out_untold(&control_lines, "control");
    close(fd);
    if (trace)
        fclose(trace);
    printf("%.6f stop\n", now_s());
    return 0;
}
