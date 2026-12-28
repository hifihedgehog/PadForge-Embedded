/* Serves one controller to a USB host from a persona file that persona.py
   compiled from HIDMaestro's profile data. The program holds no controller
   bytes of its own: the descriptors, strings, feature answers and the idle
   input report all come from the file.

   It runs on Raw Gadget (drivers/usb/gadget/legacy/raw_gadget.c), which hands
   every control request to this program, as HIDMaestro's USB/IP backend gets
   every request from the host. gadgetfs cuts each control request to 256
   bytes (gadgetfs_setup and RBUF_SIZE in inode.c), and the DualSense's report
   descriptor is 273 bytes.

   Control requests are answered by the rules of HIDMaestro's
   UsbipEmulatedDevice.HandleControl and HandleHidClassRequest, with feature
   reads answered as FeatureStubTable.Lookup answers them
   (sdk/HIDMaestro.Core/Internal/Usbip). dwc2 answers SET_ADDRESS, GET_STATUS
   and the standard feature requests itself and stalls the feature requests it
   does not know (dwc2_hsotg_process_control, dwc2_hsotg_process_req_status
   and dwc2_hsotg_process_req_feature in drivers/usb/dwc2/gadget.c), so those
   reach this program only on another controller. The order of work on
   SET_CONFIGURATION, and stopping the endpoint threads with SIGUSR1 before
   disabling their endpoints on a reset, follow the Raw Gadget keyboard
   example (examples/keyboard.c, ep0_request and ep0_loop) and usb-proxy
   (proxy.cpp, terminate_eps and ep0_loop). dwc2 reports a bus reset as a
   disconnect, so both events are handled alike, as usb-proxy does.

   The streaming IN endpoint gets a report each time the host takes the last
   one: a blocking write returns once the host has the report. Before each
   write the file's counters are applied: a rolling byte, the sensor clock in
   its ticks since the first report, and the test report counter. Every OUT
   endpoint is read and logged in hex. Other IN endpoints are enabled and
   send nothing, so the host's polls of them are answered with NAKs.

   A reply line answers a report on an OUT endpoint: "reply N" and then hex
   bytes, of which the report has to begin with the first N. The IN endpoint
   then sends the rest once, at its own length, before the next streamed
   report. Each reply line that fits answers. An "out-every US" line makes
   the OUT endpoints slow: after each report they take none for that many
   microseconds, as a pad does whose radio passes a report only so often.

   A "connect full" line makes a high-speed device connect at full speed, as
   it would on a full-speed port: the init call asks for full speed, and dwc2
   runs the port at the speed the gadget driver asks for
   (dwc2_gadget_set_speed in drivers/usb/dwc2/gadget.c). The host then gets
   the full-speed configuration, and the qualifier and the other-speed
   configuration describe the high-speed one.

   Usage: persona UDC FILE [FEED]
   UDC is the controller's name under /sys/class/udc. The init call takes it
   as the device name, and as the driver name the gadget's own name, which
   the controller's uevent gives as USB_UDC_NAME (the Raw Gadget README,
   drivers/usb/gadget/udc/core.c 1926) and Raw Gadget's bind compares
   (raw_gadget.c 290). dwc2 names its gadget after the device (gadget.c
   5020), so both fields hold fe980000.usb on a Pi 4. dummy_hcd's
   controller dummy_udc.0 has the gadget name dummy_udc (dummy_hcd.c 59 and
   1113). Run as root with raw_gadget.ko loaded and no other gadget bound to
   the controller. SIGINT or SIGTERM ends
   the program, and closing the Raw Gadget file disconnects the device. Once a
   second it prints the reports the host took and the spread of the gaps
   between them.

   FEED names a Unix datagram socket the program binds. A datagram of exactly
   the input report's length replaces the report the IN endpoint streams,
   from the next write on, and the counters are still applied at send time.
   The sender must bind its own socket: the data of each OUT endpoint read
   and of each SET_REPORT goes back to the latest sender as one datagram,
   'O' and the endpoint address, or 'S' and wValue's low and high bytes,
   then the data. */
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
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/un.h>
#include <time.h>
#include <unistd.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>

#define MAX_CONFIG 1024
#define MAX_DESC 4096
#define MAX_REPORT 1024
#define MAX_FEATURES 64
#define MAX_SIZES 8
#define MAX_IFACES 16
#define MAX_COUNTERS 8
#define MAX_EPS 16
#define HIST_US 10000 /* gaps of 10 ms or more share the last bin */

struct blob {
    uint8_t *b;
    size_t n;
};

struct feature {
    int id, size, min_length, nsizes;
    int sizes[MAX_SIZES]; /* largest first, as FeatureStubTable orders them */
    uint8_t data[256];
};

enum counter_kind { ROLLING, CLOCK, COUNT, SPLIT12 };

struct counter {
    enum counter_kind kind;
    int off, width;
    unsigned long long ticks, initial;
};

struct endpoint {
    int addr, handle, maxp, thread_on;
    pthread_t thread;
};

/* The persona, as loaded from the file. */
static uint8_t device[USB_DT_DEVICE_SIZE];
static struct blob cfg_fs, cfg_hs; /* cfg_hs.n is 0 for a full-speed device */
static int speed_high, connect_full;
static struct blob strings[256];
static struct blob hid_class[MAX_IFACES], hid_report[MAX_IFACES];
static int report_ids[MAX_IFACES];
static int xusb_iface = -1;
static struct feature features[MAX_FEATURES];
static int nfeatures;
static int in_addr = -1, in_iface = -1, in_rid = -1; /* in_rid -1: no report IDs */
static uint8_t idle_report[MAX_REPORT];

/* The reply lines, and those that wait for the IN endpoint (report_lock). */
#define MAX_REPLIES 8
static struct reply {
    size_t match, size;
    uint8_t prefix[64], report[MAX_REPORT];
} replies[MAX_REPLIES];
static int nreplies, ndue;
static const struct reply *due[2 * MAX_REPLIES];
static long out_every_us;

/* Answers to vendor reads that HIDMaestro's rules leave to a stall, each a
   persona file's vendor-in line: bmRequestType, bRequest, wValue, wIndex
   and the answer in hex. A fixture gives one where a Linux driver reads the
   device before it binds, as hid-tmff2 reads a T300RS's firmware version
   (hid-tmt300rs.c 74-80 and 1328-1340 at 8187920) and fails its probe on a
   stall. */
#define MAX_VENDOR_IN 8
static struct vendor_in {
    uint8_t type, request;
    uint16_t value, index;
    struct blob data;
} vendor_in[MAX_VENDOR_IN];
static int vendor_in_count;
static size_t report_len;
static struct counter counters[MAX_COUNTERS];
static int ncounters;
static struct blob msos_string, msos_feature[6];

/* The device as it runs. */
static int fd = -1;
static char udc[UDC_NAME_LENGTH_MAX];
static char udc_driver[UDC_NAME_LENGTH_MAX];
static volatile sig_atomic_t stop;
static atomic_int io_on;
static int configured;
static struct endpoint eps[MAX_EPS];
static int neps;
static pthread_mutex_t report_lock = PTHREAD_MUTEX_INITIALIZER;
static uint8_t current_report[MAX_REPORT];
static unsigned seq, total; /* changed only by the IN thread */
static long long first_report_ns;
static unsigned hist[HIST_US + 1];

/* The feed. The report, its count and the sender are guarded by report_lock. */
static int feed_fd = -1;
static uint8_t feed_report[MAX_REPORT];
static unsigned feed_seq;
static struct sockaddr_un feed_peer;
static socklen_t feed_peer_len;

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
    fprintf(stderr, "persona: %s%s%s\n", what, detail ? ": " : "", detail ? detail : "");
    exit(1);
}

static void hexline(const char *what, const uint8_t *b, size_t n)
{
    char text[3 * 256 + 1] = "";
    size_t k = 0;
    for (size_t i = 0; i < n && i < 256; i++)
        k += snprintf(text + k, sizeof text - k, " %02x", b[i]);
    printf("%.6f %s%s\n", now_s(), what, text);
}

/* ---- the feed ---- */

/* Sends output data back to the feed's latest sender, if there is one. */
static void feed_send(uint8_t kind, uint8_t a, uint8_t b, const uint8_t *data, size_t n)
{
    uint8_t buf[3 + 1024];
    struct sockaddr_un peer;
    socklen_t len;
    if (feed_fd < 0)
        return;
    pthread_mutex_lock(&report_lock);
    peer = feed_peer;
    len = feed_peer_len;
    pthread_mutex_unlock(&report_lock);
    if (!len)
        return;
    if (n > 1024)
        n = 1024;
    buf[0] = kind;
    buf[1] = a;
    buf[2] = b;
    memcpy(buf + 3, data, n);
    if (sendto(feed_fd, buf, 3 + n, MSG_DONTWAIT, (struct sockaddr *)&peer, len) < 0)
        printf("%.6f feed: output not sent: %s\n", now_s(), strerror(errno));
}

static void *feed_loop(void *arg)
{
    uint8_t buf[MAX_REPORT];
    unsigned taken = 0, wrong = 0;
    (void)arg;
    for (;;) {
        struct sockaddr_un from;
        socklen_t from_len = sizeof from;
        ssize_t n = recvfrom(feed_fd, buf, sizeof buf, 0, (struct sockaddr *)&from, &from_len);
        if (n < 0) {
            if (errno == EINTR)
                continue;
            printf("%.6f feed: receive failed: %s\n", now_s(), strerror(errno));
            return NULL;
        }
        if ((size_t)n != report_len) {
            if (wrong++ < 8)
                printf("%.6f feed: %zd bytes, the input report is %zu, dropped\n", now_s(), n, report_len);
            continue;
        }
        pthread_mutex_lock(&report_lock);
        memcpy(feed_report, buf, report_len);
        feed_seq++;
        if (from_len > sizeof(sa_family_t)) {
            feed_peer = from;
            feed_peer_len = from_len;
        }
        pthread_mutex_unlock(&report_lock);
        if (!taken++)
            hexline("feed: first report", buf, (size_t)n);
    }
}

static void feed_open(const char *path)
{
    struct sockaddr_un a;
    if (strlen(path) >= sizeof a.sun_path)
        die("feed path too long", path);
    feed_fd = socket(AF_UNIX, SOCK_DGRAM, 0);
    if (feed_fd < 0)
        die("feed socket", strerror(errno));
    memset(&a, 0, sizeof a);
    a.sun_family = AF_UNIX;
    strcpy(a.sun_path, path);
    unlink(path);
    if (bind(feed_fd, (struct sockaddr *)&a, sizeof a) < 0)
        die("feed bind", strerror(errno));
    /* The feed runs as a normal user, this program as root. */
    chmod(path, 0666);
}

/* ---- loading the persona file ---- */

static long number(const char *s, const char *what)
{
    char *end;
    errno = 0;
    long v = strtol(s, &end, 0);
    if (errno || end == s || *end)
        die("not a number", what);
    return v;
}

/* Reads space-separated hex bytes into a new blob. */
static struct blob hex_blob(const char *s, size_t max, const char *what)
{
    struct blob out = { malloc(max), 0 };
    if (!out.b)
        die("out of memory", what);
    while (*s) {
        while (*s == ' ')
            s++;
        if (!*s)
            break;
        char *end;
        unsigned long v = strtoul(s, &end, 16);
        if (end == s || (*end && *end != ' ') || v > 0xff || out.n == max)
            die("bad hex bytes", what);
        out.b[out.n++] = (uint8_t)v;
        s = end;
    }
    return out;
}

static struct blob string_desc(const uint8_t *utf16, size_t n)
{
    struct blob d = { malloc(2 + n), 2 + n };
    if (!d.b || n > 253 || n % 2)
        die("bad string", NULL);
    d.b[0] = (uint8_t)d.n;
    d.b[1] = USB_DT_STRING;
    memcpy(d.b + 2, utf16, n);
    return d;
}

static void load(const char *path)
{
    FILE *f = fopen(path, "r");
    char *line = NULL;
    size_t cap = 0;
    if (!f)
        die("cannot open", path);
    while (getline(&line, &cap, f) >= 0) {
        line[strcspn(line, "\r\n")] = 0;
        if (!line[0] || line[0] == '#')
            continue;
        char key[32], a1[64] = "", a2[64] = "", a3[64] = "", a4[64] = "", a5[64] = "";
        int used = 0;
        if (sscanf(line, "%31s%n", key, &used) != 1)
            continue;
        const char *rest = line + used;
        while (*rest == ' ')
            rest++;
        if (!strcmp(key, "identity")) {
            continue; /* the IDs are read from the device descriptor */
        } else if (!strcmp(key, "speed")) {
            if (!strcmp(rest, "high"))
                speed_high = 1;
            else if (strcmp(rest, "full"))
                die("speed is neither full nor high", rest);
        } else if (!strcmp(key, "connect")) {
            if (strcmp(rest, "full"))
                die("connect takes only full", rest);
            connect_full = 1;
        } else if (!strcmp(key, "device")) {
            struct blob d = hex_blob(rest, MAX_DESC, "device");
            if (d.n != USB_DT_DEVICE_SIZE || d.b[0] != USB_DT_DEVICE_SIZE || d.b[1] != USB_DT_DEVICE)
                die("the device line is not a device descriptor", NULL);
            memcpy(device, d.b, d.n);
            free(d.b);
        } else if (!strcmp(key, "fs-config") || !strcmp(key, "hs-config")) {
            struct blob c = hex_blob(rest, MAX_CONFIG, key);
            if (c.n < USB_DT_CONFIG_SIZE || c.b[1] != USB_DT_CONFIG || (size_t)(c.b[2] | c.b[3] << 8) != c.n)
                die("not a configuration descriptor", key);
            *(key[0] == 'f' ? &cfg_fs : &cfg_hs) = c;
        } else if (!strcmp(key, "string")) {
            int n = 0;
            if (sscanf(rest, "%63s%n", a1, &n) != 1)
                die("bad string line", line);
            int index = (int)number(a1, "string index");
            const char *text = rest + n;
            while (*text == ' ')
                text++;
            if (index < 1 || index > 255)
                die("string index out of range", a1);
            if (!strcmp(text, "@hostname")) {
                char host[64] = "";
                uint8_t u[126];
                if (gethostname(host, sizeof host - 1) < 0)
                    strcpy(host, "padforge");
                size_t k = strlen(host);
                for (size_t i = 0; i < k && i < 63; i++) {
                    u[2 * i] = (uint8_t)host[i];
                    u[2 * i + 1] = 0;
                }
                strings[index] = string_desc(u, 2 * (k < 63 ? k : 63));
            } else {
                struct blob u = hex_blob(text, 253, "string");
                strings[index] = string_desc(u.b, u.n);
                free(u.b);
            }
        } else if (!strcmp(key, "vendor-in")) {
            int n = 0;
            if (vendor_in_count >= MAX_VENDOR_IN || sscanf(rest, "%63s %63s %63s %63s%n", a1, a2, a3, a4, &n) != 4)
                die("bad vendor-in line", line);
            struct vendor_in *v = &vendor_in[vendor_in_count++];
            v->type = (uint8_t)number(a1, "bmRequestType");
            v->request = (uint8_t)number(a2, "bRequest");
            v->value = (uint16_t)number(a3, "wValue");
            v->index = (uint16_t)number(a4, "wIndex");
            const char *tail = rest + n;
            while (*tail == ' ')
                tail++;
            v->data = hex_blob(tail, MAX_REPORT, "vendor-in");
        } else if (!strcmp(key, "hid") || !strcmp(key, "report") || !strcmp(key, "report-ids") || !strcmp(key, "xusb")) {
            int n = 0;
            if (sscanf(rest, "%63s%n", a1, &n) != 1)
                die("bad interface line", line);
            int iface = (int)number(a1, "interface");
            const char *tail = rest + n;
            while (*tail == ' ')
                tail++;
            if (iface < 0 || iface >= MAX_IFACES)
                die("interface out of range", a1);
            if (key[0] == 'h')
                hid_class[iface] = hex_blob(tail, 255, "hid");
            else if (!strcmp(key, "report"))
                hid_report[iface] = hex_blob(tail, MAX_DESC, "report");
            else if (key[0] == 'r')
                report_ids[iface] = !strcmp(tail, "yes");
            else
                xusb_iface = iface;
        } else if (!strcmp(key, "feature")) {
            int n = 0;
            if (nfeatures == MAX_FEATURES || sscanf(rest, "%63s %63s %63s %63s%n", a1, a2, a3, a4, &n) != 4)
                die("bad feature line", line);
            struct feature *e = &features[nfeatures++];
            e->id = (int)number(a1, "feature id");
            e->size = (int)number(a2, "feature size");
            e->min_length = (int)number(a3, "feature minimum");
            if (strcmp(a4, "-")) {
                for (char *tok = strtok(a4, ","); tok; tok = strtok(NULL, ",")) {
                    if (e->nsizes == MAX_SIZES)
                        die("too many sizes", line);
                    e->sizes[e->nsizes++] = (int)number(tok, "feature size");
                }
            }
            struct blob d = hex_blob(rest + n, sizeof e->data, "feature data");
            if ((int)d.n != e->size || e->size < 1)
                die("feature data does not fill its size", a1);
            memcpy(e->data, d.b, d.n);
            free(d.b);
        } else if (!strcmp(key, "input")) {
            int n = 0;
            if (in_addr >= 0 || sscanf(rest, "%63s %63s %63s%n", a1, a2, a3, &n) != 3)
                die("bad or second input line", line);
            in_addr = (int)number(a1, "input endpoint");
            in_iface = (int)number(a2, "input interface");
            in_rid = strcmp(a3, "none") ? (int)number(a3, "input report ID") : -1;
            struct blob r = hex_blob(rest + n, MAX_REPORT, "input report");
            memcpy(idle_report, r.b, r.n);
            report_len = r.n;
            free(r.b);
        } else if (!strcmp(key, "reply")) {
            int n = 0;
            if (nreplies == MAX_REPLIES || sscanf(rest, "%63s%n", a1, &n) != 1)
                die("bad reply line", line);
            struct reply *r = &replies[nreplies++];
            struct blob b = hex_blob(rest + n, sizeof r->prefix + MAX_REPORT, "reply");
            long match = number(a1, "reply prefix length");
            if (match < 1 || match > (long)sizeof r->prefix || (size_t)match >= b.n || b.n - (size_t)match > MAX_REPORT)
                die("a reply needs its prefix and then a report", line);
            r->match = (size_t)match;
            r->size = b.n - (size_t)match;
            memcpy(r->prefix, b.b, r->match);
            memcpy(r->report, b.b + r->match, r->size);
            free(b.b);
        } else if (!strcmp(key, "out-every")) {
            out_every_us = number(rest, "out-every");
        } else if (!strcmp(key, "counter")) {
            int got = sscanf(rest, "%63s %63s %63s %63s %63s", a1, a2, a3, a4, a5);
            if (ncounters == MAX_COUNTERS || got < 3 || number(a1, "counter endpoint") != in_addr)
                die("bad counter line", line);
            struct counter *c = &counters[ncounters++];
            c->off = (int)number(a3, "counter offset");
            if (!strcmp(a2, "rolling") && got == 4) {
                c->kind = ROLLING;
                c->width = (int)number(a4, "counter width");
            } else if (!strcmp(a2, "clock") && got == 5) {
                c->kind = CLOCK;
                c->width = (int)number(a4, "counter width");
                c->ticks = (unsigned long long)number(a5, "ticks a second");
            } else if (!strcmp(a2, "count") && got == 4) {
                c->kind = COUNT;
                c->width = (int)number(a4, "counter width");
            } else if (!strcmp(a2, "split12") && got == 3) {
                c->kind = SPLIT12;
                c->width = 4;
            } else {
                die("unknown counter", line);
            }
            if (c->width < 1 || c->width > 8 || c->off < 1 || (size_t)(c->off + c->width) > report_len)
                die("counter outside the report", line);
            for (int i = 0; i < c->width && c->kind == ROLLING; i++)
                c->initial |= (unsigned long long)idle_report[c->off + i] << (8 * i);
        } else if (!strcmp(key, "msos-string")) {
            msos_string = hex_blob(rest, 255, "msos-string");
        } else if (!strcmp(key, "msos-feature")) {
            int n = 0;
            if (sscanf(rest, "%63s%n", a1, &n) != 1)
                die("bad msos-feature line", line);
            int w = (int)number(a1, "msos feature index");
            if (w != 4 && w != 5)
                die("msos feature index is neither 4 nor 5", a1);
            msos_feature[w] = hex_blob(rest + n, MAX_DESC, "msos-feature");
        } else {
            die("unknown line", key);
        }
    }
    free(line);
    fclose(f);
    if (!device[0] || !cfg_fs.n || in_addr < 0 || !report_len)
        die("the file lacks a device, a full-speed configuration or an input line", path);
    if (speed_high != (cfg_hs.n > 0))
        die("a high-speed device needs a high-speed configuration, and a full-speed one has none", path);
    if (connect_full && !speed_high)
        die("connect full is for a high-speed device", path);
}

/* ---- the control endpoint ---- */

static struct {
    struct usb_raw_ep_io io;
    uint8_t data[MAX_DESC];
} ep0;

static void outcome(const struct usb_ctrlrequest *c, const char *text)
{
    const uint8_t *s = (const uint8_t *)c;
    printf("%.6f setup %02x %02x %02x %02x %02x %02x %02x %02x -> %s\n", now_s(),
           s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], text);
}

/* The IN data stage, cut to wLength. A shorter answer carries the zero flag,
   so the controller ends a transfer that fills its last packet with a
   zero-length packet, as gadgetfs and FunctionFS do for their answers
   (ep0_write in inode.c, __ffs_ep0_queue_wait in f_fs.c). */
static void ack(const struct usb_ctrlrequest *c);

static void answer(const struct usb_ctrlrequest *c, const uint8_t *b, size_t n, const char *what)
{
    char text[128];
    size_t length = le16toh(c->wLength);
    if (!length) {
        ack(c);
        return;
    }
    if (n > length)
        n = length;
    ep0.io.ep = 0;
    ep0.io.flags = n < length ? USB_RAW_IO_FLAGS_ZERO : 0;
    ep0.io.length = (uint32_t)n;
    memcpy(ep0.data, b, n);
    int r = ioctl(fd, USB_RAW_IOCTL_EP0_WRITE, &ep0);
    if (r < 0)
        snprintf(text, sizeof text, "%zu bytes%s%s failed: %s", n, *what ? ", " : "", what, strerror(errno));
    else
        snprintf(text, sizeof text, "%d bytes%s%s", r, *what ? ", " : "", what);
    outcome(c, text);
}

/* The status stage of a request without a data stage. Raw Gadget treats an
   IN request with wLength 0 as one without a data stage too (gadget_setup). */
static void ack(const struct usb_ctrlrequest *c)
{
    ep0.io.ep = 0;
    ep0.io.flags = 0;
    ep0.io.length = 0;
    if (ioctl(fd, USB_RAW_IOCTL_EP0_READ, &ep0) < 0) {
        char text[96];
        snprintf(text, sizeof text, "ack failed: %s", strerror(errno));
        outcome(c, text);
    } else {
        outcome(c, "ack");
    }
}

/* The OUT data stage, logged in hex. */
static void take_data(const struct usb_ctrlrequest *c)
{
    char text[3 * 256 + 64];
    size_t length = le16toh(c->wLength);
    if (!length) {
        ack(c);
        return;
    }
    ep0.io.ep = 0;
    ep0.io.flags = 0;
    ep0.io.length = (uint32_t)(length < sizeof ep0.data ? length : sizeof ep0.data);
    int r = ioctl(fd, USB_RAW_IOCTL_EP0_READ, &ep0);
    if (r < 0) {
        snprintf(text, sizeof text, "data read failed: %s", strerror(errno));
    } else {
        size_t k = (size_t)snprintf(text, sizeof text, "data %d:", r);
        for (int i = 0; i < r && i < 256; i++)
            k += (size_t)snprintf(text + k, sizeof text - k, " %02x", ep0.data[i]);
        feed_send('S', (uint8_t)le16toh(c->wValue), (uint8_t)(le16toh(c->wValue) >> 8), ep0.data, (size_t)r);
    }
    outcome(c, text);
}

static void stall_why(const struct usb_ctrlrequest *c, const char *why)
{
    char text[128];
    if (ioctl(fd, USB_RAW_IOCTL_EP0_STALL, 0) < 0)
        snprintf(text, sizeof text, "stall failed: %s", strerror(errno));
    else
        snprintf(text, sizeof text, "stall%s%s", *why ? ", " : "", why);
    outcome(c, text);
}

static void stall(const struct usb_ctrlrequest *c)
{
    stall_why(c, "");
}

/* The controller's gadget name, USB_UDC_NAME in its uevent, or its device
   name when the file has none. */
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

/* The configuration for the speed the host connected at, and the other one. */
static const struct blob *config_now(int other)
{
    int high = cfg_hs.n && at_high_speed();
    if (other)
        high = !high;
    return high ? &cfg_hs : &cfg_fs;
}

/* ---- endpoints ---- */

static void put_le(uint8_t *p, int width, unsigned long long v)
{
    for (int i = 0; i < width; i++)
        p[i] = (uint8_t)(v >> (8 * i));
}

static void apply_counters(uint8_t *report, long long t)
{
    for (int i = 0; i < ncounters; i++) {
        const struct counter *c = &counters[i];
        uint8_t *p = report + c->off;
        switch (c->kind) {
        case ROLLING:
            put_le(p, c->width, c->initial + seq);
            break;
        case CLOCK:
            /* HIDMaestro's sensor clock: ticks since the controller's first report
               (HMGamepadState.cs, SensorTimestamp), cut to the field's width. */
            put_le(p, c->width, (unsigned long long)(((unsigned __int128)(t - first_report_ns) * c->ticks) / 1000000000u));
            break;
        case COUNT:
            put_le(p, c->width, seq);
            break;
        case SPLIT12:
            put_le(p, 2, (uint16_t)((seq & 0xfff) - 0x800));
            put_le(p + 2, 2, (uint16_t)(((seq >> 12) & 0xfff) - 0x800));
            break;
        }
    }
}

static int percentile_us(unsigned count, double fraction)
{
    unsigned want = (unsigned)(count * fraction), seen = 0;
    for (int us = 0; us <= HIST_US; us++) {
        seen += hist[us];
        if (seen > want)
            return us;
    }
    return HIST_US;
}

static void *in_loop(void *arg)
{
    const struct endpoint *e = arg;
    static struct {
        struct usb_raw_ep_io io;
        uint8_t data[MAX_REPORT];
    } w;
    uint8_t report[MAX_REPORT];
    unsigned written = 0, gaps = 0, used = 0;
    long long window = now_ns(), last = 0, gap_min = 0, gap_max = 0;
    memcpy(report, idle_report, report_len);
    memset(hist, 0, sizeof hist);
    while (atomic_load(&io_on)) {
        long long t = now_ns();
        pthread_mutex_lock(&report_lock);
        const struct reply *r = ndue ? due[0] : NULL;
        if (r)
            memmove(due, due + 1, (size_t)--ndue * sizeof *due);
        pthread_mutex_unlock(&report_lock);
        if (r) {
            w.io.ep = (uint16_t)e->handle;
            w.io.flags = 0;
            w.io.length = (uint32_t)r->size;
            memcpy(w.data, r->report, r->size);
            if (ioctl(fd, USB_RAW_IOCTL_EP_WRITE, &w) >= 0)
                hexline("reply", r->report, r->size);
            continue;
        }
        if (!first_report_ns)
            first_report_ns = t;
        pthread_mutex_lock(&report_lock);
        if (feed_seq != used) {
            memcpy(report, feed_report, report_len);
            used = feed_seq;
        }
        pthread_mutex_unlock(&report_lock);
        apply_counters(report, t);
        pthread_mutex_lock(&report_lock);
        memcpy(current_report, report, report_len);
        pthread_mutex_unlock(&report_lock);
        w.io.ep = (uint16_t)e->handle;
        w.io.flags = 0;
        w.io.length = (uint32_t)report_len;
        memcpy(w.data, report, report_len);
        int n = ioctl(fd, USB_RAW_IOCTL_EP_WRITE, &w);
        t = now_ns();
        if (n == (int)report_len) {
            if (last) {
                long long gap = t - last, us = gap / 1000;
                hist[us > HIST_US ? HIST_US : us]++;
                if (!gaps || gap < gap_min)
                    gap_min = gap;
                if (gap > gap_max)
                    gap_max = gap;
                gaps++;
            }
            last = t;
            written++;
            seq++;
            total++;
        } else if (n < 0 && errno == EINTR) {
            continue; /* the loop test sees whether the endpoints are stopping */
        } else {
            printf("%.6f in 0x%02x: write returned %d, %s\n", t / 1e9, e->addr, n,
                   n < 0 ? strerror(errno) : "short write");
            break;
        }
        if (t - window >= 1000000000LL) {
            printf("%.3f written=%u", t / 1e9, written);
            if (gaps)
                printf(" gap_us min=%.1f p50=%d p99=%d p999=%d max=%.1f", gap_min / 1e3,
                       percentile_us(gaps, 0.5), percentile_us(gaps, 0.99), percentile_us(gaps, 0.999), gap_max / 1e3);
            printf(" seq=%u\n", seq);
            memset(hist, 0, sizeof hist);
            written = gaps = 0;
            gap_min = gap_max = 0;
            window = t;
        }
    }
    return NULL;
}

/* Puts the reports of the reply lines that fit in line. */
static void reply_to(const uint8_t *data, size_t n)
{
    pthread_mutex_lock(&report_lock);
    for (int i = 0; i < nreplies; i++)
        if (n >= replies[i].match && !memcmp(data, replies[i].prefix, replies[i].match)
            && ndue < (int)(sizeof due / sizeof *due))
            due[ndue++] = &replies[i];
    pthread_mutex_unlock(&report_lock);
}

static void *out_loop(void *arg)
{
    const struct endpoint *e = arg;
    struct {
        struct usb_raw_ep_io io;
        uint8_t data[1024];
    } r;
    char what[32];
    snprintf(what, sizeof what, "out 0x%02x", e->addr);
    while (atomic_load(&io_on)) {
        r.io.ep = (uint16_t)e->handle;
        r.io.flags = 0;
        r.io.length = (uint32_t)e->maxp;
        int n = ioctl(fd, USB_RAW_IOCTL_EP_READ, &r);
        if (n >= 0) {
            hexline(what, r.data, (size_t)n);
            reply_to(r.data, (size_t)n);
            feed_send('O', (uint8_t)e->addr, 0, r.data, (size_t)n);
            if (out_every_us)
                usleep((useconds_t)out_every_us);
        } else if (errno != EINTR) {
            printf("%.6f %s: read failed, %s\n", now_s(), what, strerror(errno));
            break;
        }
    }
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

static void endpoints_stop(void)
{
    if (!neps)
        return;
    atomic_store(&io_on, 0);
    for (int i = 0; i < neps; i++)
        if (eps[i].thread_on)
            join(eps[i].thread);
    for (int i = 0; i < neps; i++)
        if (ioctl(fd, USB_RAW_IOCTL_EP_DISABLE, eps[i].handle) < 0)
            printf("%.6f disabling 0x%02x failed: %s\n", now_s(), eps[i].addr, strerror(errno));
    neps = 0;
    printf("%.6f endpoints off, %u reports taken so far\n", now_s(), total);
}

/* Enables the endpoints of every interface's first alternate setting in the
   configuration for the current speed, then starts the threads. Raw Gadget
   picks the controller endpoint whose number the descriptor names
   (raw_ioctl_ep_enable), so the host sees the addresses the file gives. */
static void endpoints_start(const struct blob *cfg)
{
    char text[512] = "";
    size_t k = 0;
    int alt = 0;
    sigset_t block, old;
    for (size_t i = cfg->b[0]; i + 1 < cfg->n && cfg->b[i] >= 2 && i + cfg->b[i] <= cfg->n; i += cfg->b[i]) {
        const uint8_t *d = cfg->b + i;
        if (d[1] == USB_DT_INTERFACE && d[0] >= USB_DT_INTERFACE_SIZE)
            alt = d[3];
        if (d[1] != USB_DT_ENDPOINT || d[0] < USB_DT_ENDPOINT_SIZE || alt != 0 || neps == MAX_EPS)
            continue;
        struct usb_endpoint_descriptor ed;
        memset(&ed, 0, sizeof ed);
        memcpy(&ed, d, USB_DT_ENDPOINT_SIZE);
        int h = ioctl(fd, USB_RAW_IOCTL_EP_ENABLE, &ed);
        if (h < 0) {
            printf("%.6f enabling 0x%02x failed: %s\n", now_s(), d[2], strerror(errno));
            continue;
        }
        eps[neps].addr = d[2];
        eps[neps].handle = h;
        eps[neps].maxp = (d[4] | d[5] << 8) & 0x7ff;
        eps[neps].thread_on = 0;
        neps++;
        k += (size_t)snprintf(text + k, sizeof text - k, " 0x%02x/%d", d[2], d[6]);
    }
    printf("%.6f endpoints on at %s speed, address/bInterval:%s\n", now_s(), cfg == &cfg_hs ? "high" : "full", text);
    /* The threads start with SIGINT and SIGTERM blocked, so those reach the
       main thread and interrupt its wait for events. */
    sigemptyset(&block);
    sigaddset(&block, SIGINT);
    sigaddset(&block, SIGTERM);
    pthread_sigmask(SIG_BLOCK, &block, &old);
    atomic_store(&io_on, 1);
    for (int i = 0; i < neps; i++) {
        void *(*loop)(void *) = eps[i].addr == in_addr ? in_loop : (eps[i].addr & USB_DIR_IN) ? NULL : out_loop;
        if (loop && pthread_create(&eps[i].thread, NULL, loop, &eps[i]) == 0)
            eps[i].thread_on = 1;
    }
    pthread_sigmask(SIG_SETMASK, &old, NULL);
}

/* ---- requests ---- */

/* FeatureStubTable.Lookup: the answer's length, -1 with no entry, -2 when the
   request is shorter than the entry serves. */
static int feature_lookup(int id, int requested, const struct feature **out)
{
    for (int i = 0; i < nfeatures; i++) {
        const struct feature *e = &features[i];
        if (e->id != id)
            continue;
        *out = e;
        if (e->nsizes) {
            for (int s = 0; s < e->nsizes; s++)
                if (e->sizes[s] <= requested)
                    return e->sizes[s];
            return -2;
        }
        if (requested < e->min_length)
            return -2;
        return e->size < requested ? e->size : requested;
    }
    return -1;
}

static void hid_class_request(const struct usb_ctrlrequest *c, int iface)
{
    int in = (c->bRequestType & USB_DIR_IN) != 0;
    uint16_t value = le16toh(c->wValue), length = le16toh(c->wLength);
    int report_type = value >> 8, report_id = value & 0xff;
    uint8_t copy[MAX_REPORT], zero = 0;
    switch (c->bRequest) {
    case 0x01: /* GET_REPORT */
        if (!in)
            break;
        if (report_type == 0x01) {
            /* A report ID the descriptor does not declare stalls (USB 2.0 9.2.7). */
            if (iface != in_iface || (in_rid < 0 ? report_id != 0 : report_id != in_rid))
                break;
            pthread_mutex_lock(&report_lock);
            memcpy(copy, current_report, report_len);
            pthread_mutex_unlock(&report_lock);
            answer(c, copy, report_len, "input report");
            return;
        }
        if (report_type == 0x03) {
            const struct feature *e = NULL;
            int n = feature_lookup(report_ids[iface] ? report_id : 0, length, &e);
            if (n < 0) {
                stall_why(c, n == -1 ? "no feature answer" : "request shorter than the answer");
                return;
            }
            answer(c, e->data, (size_t)n, "feature");
            return;
        }
        break;
    case 0x09: /* SET_REPORT */
        if (in)
            break;
        take_data(c);
        return;
    case 0x0A: /* SET_IDLE */
        if (in)
            break;
        ack(c);
        return;
    case 0x02: /* GET_IDLE: an idle rate of 0 */
        if (!in)
            break;
        answer(c, &zero, 1, "");
        return;
    }
    /* GET_PROTOCOL, SET_PROTOCOL and the rest: the pad is not a boot device. */
    stall(c);
}

static void control(const struct usb_ctrlrequest *c)
{
    int type = (c->bRequestType >> 5) & 3, recipient = c->bRequestType & 0x1f;
    int in = (c->bRequestType & USB_DIR_IN) != 0;
    uint16_t value = le16toh(c->wValue), index = le16toh(c->wIndex);
    uint8_t buf[MAX_CONFIG];

    if (type == 0) {
        switch (c->bRequest) {
        case USB_REQ_GET_DESCRIPTOR: {
            int dtype = value >> 8, dindex = value & 0xff;
            const struct blob *d = NULL;
            struct blob q = { buf, 0 };
            if (!in)
                break;
            if (recipient == USB_RECIP_INTERFACE) {
                int iface = index & 0xff;
                if (iface < MAX_IFACES && hid_report[iface].n)
                    d = dtype == 0x22 ? &hid_report[iface] : dtype == 0x21 ? &hid_class[iface] : NULL;
                if (d && d->n) {
                    answer(c, d->b, d->n, dtype == 0x22 ? "report descriptor" : "HID descriptor");
                    return;
                }
                break;
            }
            switch (dtype) {
            case USB_DT_DEVICE:
                answer(c, device, sizeof device, "device");
                return;
            case USB_DT_CONFIG:
            case USB_DT_OTHER_SPEED_CONFIG:
                if (dindex != 0 || (dtype == USB_DT_OTHER_SPEED_CONFIG && !cfg_hs.n))
                    break;
                d = config_now(dtype == USB_DT_OTHER_SPEED_CONFIG);
                memcpy(buf, d->b, d->n);
                buf[1] = (uint8_t)dtype;
                answer(c, buf, d->n, d == &cfg_hs ? "high-speed configuration" : "full-speed configuration");
                return;
            case USB_DT_STRING:
                if (dindex == 0) {
                    static const uint8_t languages[] = { 4, USB_DT_STRING, 0x09, 0x04 };
                    answer(c, languages, sizeof languages, "languages");
                    return;
                }
                d = dindex == 0xee && msos_string.n ? &msos_string : &strings[dindex];
                if (!d->n)
                    break;
                answer(c, d->b, d->n, "string");
                return;
            case USB_DT_DEVICE_QUALIFIER:
                /* A high-speed device answers it, a full-speed one stalls it
                   (USB 2.0 9.6.2, UsbDescriptorSet.GetDescriptor). */
                if (!cfg_hs.n)
                    break;
                q.n = 10;
                buf[0] = 10;
                buf[1] = USB_DT_DEVICE_QUALIFIER;
                memcpy(buf + 2, device + 2, 6); /* bcdUSB, class, subclass, protocol, bMaxPacketSize0 */
                buf[8] = device[17];
                buf[9] = 0;
                answer(c, q.b, q.n, "qualifier");
                return;
            }
            break;
        }
        case USB_REQ_GET_STATUS: {
            /* dwc2 answers this itself. Elsewhere: self-powered for an authored
               pad, and the configuration's bit for the XUSB function. */
            uint8_t status[2] = { 0, 0 };
            if (!in)
                break;
            if (recipient == USB_RECIP_DEVICE)
                status[0] = xusb_iface < 0 || (cfg_fs.b[7] & USB_CONFIG_ATT_SELFPOWER);
            answer(c, status, 2, "status");
            return;
        }
        case USB_REQ_SET_CONFIGURATION: {
            /* HIDMaestro takes any value. The endpoints run only for the
               configuration the descriptor gives. */
            const struct blob *cfg = config_now(0);
            if (in)
                break;
            endpoints_stop();
            configured = value & 0xff;
            if (configured && configured == cfg->b[5]) {
                if (ioctl(fd, USB_RAW_IOCTL_VBUS_DRAW, (unsigned long)cfg->b[8]) < 0)
                    printf("%.6f vbus draw failed: %s\n", now_s(), strerror(errno));
                if (ioctl(fd, USB_RAW_IOCTL_CONFIGURE, 0) < 0)
                    printf("%.6f configure failed: %s\n", now_s(), strerror(errno));
                endpoints_start(cfg);
            }
            ack(c);
            return;
        }
        case USB_REQ_GET_CONFIGURATION: {
            uint8_t v = (uint8_t)configured;
            if (!in)
                break;
            answer(c, &v, 1, "");
            return;
        }
        case USB_REQ_GET_INTERFACE: {
            uint8_t v = 0;
            if (!in)
                break;
            answer(c, &v, 1, "");
            return;
        }
        case USB_REQ_SET_INTERFACE:
        case USB_REQ_CLEAR_FEATURE:
        case USB_REQ_SET_FEATURE:
        case USB_REQ_SET_ADDRESS:
            if (in)
                break;
            ack(c);
            return;
        }
        stall(c);
        return;
    }

    if (type == 1 && recipient == USB_RECIP_INTERFACE) {
        int iface = index & 0xff;
        if (iface < MAX_IFACES && hid_report[iface].n) {
            hid_class_request(c, iface);
            return;
        }
        /* An XUSB interface keeps GET_REPORT(Input) and SET_REPORT(Output) and
           stalls the rest ([MS-XUSBI] 2.2.8.1, as HandleControl cites it). */
        if (iface == xusb_iface) {
            int report_type = value >> 8;
            int kept = c->bRequest == 0x01 ? in && report_type == 0x01 : c->bRequest == 0x09 && !in && report_type == 0x02;
            if (kept) {
                hid_class_request(c, iface);
                return;
            }
        }
        stall(c);
        return;
    }

    /* A vendor read a vendor-in line answers, cut to wLength. */
    if (type == 2 && in) {
        for (int i = 0; i < vendor_in_count; i++) {
            const struct vendor_in *v = &vendor_in[i];
            if (v->type == c->bRequestType && v->request == c->bRequest && v->value == value && v->index == index) {
                answer(c, v->data.b, v->data.n, "vendor");
                return;
            }
        }
    }

    /* Microsoft OS 1.0 feature descriptors by wIndex, for any vendor code:
       Windows reuses the code it stored for this VID, PID and revision. */
    if (type == 2 && in && (index == 4 || index == 5) && msos_feature[index].n) {
        answer(c, msos_feature[index].b, msos_feature[index].n, "Microsoft OS feature");
        return;
    }
    stall(c);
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

int main(int argc, char **argv)
{
    static const char *const names[] = { "invalid", "connect", "control", "suspend", "resume", "reset", "disconnect" };
    struct usb_raw_init init;
    struct {
        struct usb_raw_event e;
        struct usb_ctrlrequest ctrl;
    } ev;
    struct sigaction sa;

    if ((argc != 3 && argc != 4) || strlen(argv[1]) >= sizeof udc) {
        fprintf(stderr, "usage: persona UDC FILE [FEED]\n");
        return 2;
    }
    setvbuf(stdout, NULL, _IOLBF, 0);
    strcpy(udc, argv[1]);
    read_udc_driver();
    load(argv[2]);

    memset(&sa, 0, sizeof sa); /* no SA_RESTART, so the signals interrupt blocked ioctls */
    sa.sa_handler = on_signal;
    sigaction(SIGINT, &sa, NULL);
    sigaction(SIGTERM, &sa, NULL);
    sigaction(SIGUSR1, &sa, NULL);

    if (argc == 4) {
        pthread_t feed_thread;
        sigset_t block, old;
        feed_open(argv[3]);
        /* As the endpoint threads: SIGINT and SIGTERM stay with the main thread. */
        sigemptyset(&block);
        sigaddset(&block, SIGINT);
        sigaddset(&block, SIGTERM);
        pthread_sigmask(SIG_BLOCK, &block, &old);
        if (pthread_create(&feed_thread, NULL, feed_loop, NULL) != 0)
            die("feed thread", NULL);
        pthread_detach(feed_thread);
        pthread_sigmask(SIG_SETMASK, &old, NULL);
        printf("%.6f feed: listening on %s\n", now_s(), argv[3]);
    }

    fd = open("/dev/raw-gadget", O_RDWR);
    if (fd < 0)
        die("cannot open /dev/raw-gadget", strerror(errno));
    memset(&init, 0, sizeof init);
    strcpy((char *)init.driver_name, udc_driver);
    strcpy((char *)init.device_name, udc);
    init.speed = speed_high && !connect_full ? USB_SPEED_HIGH : USB_SPEED_FULL;
    if (ioctl(fd, USB_RAW_IOCTL_INIT, &init) < 0)
        die("init failed", strerror(errno));
    if (ioctl(fd, USB_RAW_IOCTL_RUN, 0) < 0)
        die("run failed", strerror(errno));
    printf("%.6f start: %s on %s, %04x:%04x, %s speed%s, %zu-byte reports on 0x%02x, %d feature answers\n", now_s(),
           argv[2], udc, device[8] | device[9] << 8, device[10] | device[11] << 8, speed_high ? "high" : "full",
           connect_full ? ", connecting at full speed" : "", report_len, in_addr, nfeatures);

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
            endpoints_stop();
            configured = 0;
            break;
        default:
            printf("%.6f %s\n", now_s(), ev.e.type < sizeof names / sizeof names[0] ? names[ev.e.type] : "other event");
            break;
        }
    }
    endpoints_stop();
    close(fd);
    printf("%.6f stop: %u reports taken in all\n", now_s(), total);
    return 0;
}
