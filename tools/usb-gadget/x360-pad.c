/* Presents the board to a USB host as a wired Xbox 360 controller. It writes a
   still pad report carrying a report counter as fast as the host takes it, and
   prints the raw bytes of every control request the host sends and of every
   packet on the OUT endpoint. Once a second it prints how many reports the host
   took and the spread of the gaps between them, in the format test-pad uses.

   The controller is driven through gadgetfs (drivers/usb/gadget/legacy/inode.c),
   which takes the descriptors as raw bytes. The configfs HID function cannot
   carry them, since the pad's interface is vendor class 0xFF, and FunctionFS
   refuses a 0x21 descriptor outside HID, CCID and DFU interfaces (f_fs.c).

   The device and configuration descriptors are OGX-Mini's one-interface XInput
   pad (Firmware/RP2040/src/Descriptors/XInput.h). The report layout matches
   GP2040-CE's XInputReport (headers/drivers/xinput/XInputDescriptors.h) and the
   Linux xpad driver's parser (xpad360_process_packet). The vendor and product
   IDs are Microsoft's, which the in-box Windows driver file xusb22.inf matches
   by name. They are for tests only. The strings are neutral.

   The counter goes into the left stick, 12 bits per axis around center, so the
   stick never moves more than 2048 of 32767 from center:
   X = (count & 0xfff) - 2048 and Y = ((count >> 12) & 0xfff) - 2048.
   No buttons are pressed and the triggers stay at zero.

   Usage: x360-pad [--high IN_INTERVAL]
   Run as root, with gadgetfs mounted at /dev/gadget and no other gadget bound to
   the controller. Without --high only the full-speed configuration is written,
   and gadgetfs then holds the controller to full speed (dev_config in inode.c,
   dwc2_gadget_set_speed in drivers/usb/dwc2/gadget.c). With --high a high-speed
   copy follows, whose IN endpoint uses IN_INTERVAL and whose OUT endpoint uses
   7, the same 8 ms as at full speed. Neither reference has a high-speed
   configuration, so those two values are this program's own.
   SIGINT or SIGTERM ends the program, and closing the device file disconnects
   the pad. */
#define _GNU_SOURCE
#include <dirent.h>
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
#include <time.h>
#include <unistd.h>
#include <linux/usb/ch9.h>
#include <linux/usb/gadgetfs.h>

#define GADGET_DIR "/dev/gadget"
#define REPORT_BYTES 20
#define PACKET_BYTES 32
#define HIST_US 10000 /* gaps of 10 ms or more share the last bin */

/* OGX-Mini DESC_DEVICE: class FF/FF/FF, 64-byte ep0, 045E:028E, bcdDevice
   0x0114, strings 1 to 3, one configuration. */
static const uint8_t device_desc[USB_DT_DEVICE_SIZE] = {
    0x12, 0x01, 0x00, 0x02, 0xFF, 0xFF, 0xFF, 0x40, 0x5E,
    0x04, 0x8E, 0x02, 0x14, 0x01, 0x01, 0x02, 0x03, 0x01,
};

/* OGX-Mini DESC_CONFIGURATION: one interface, FF/5D/01, its 16-byte 0x21
   descriptor, then interrupt IN 0x81 and interrupt OUT 0x01 of 32 bytes each.
   bmAttributes 0x80 carries no remote wakeup bit, which gadgetfs refuses
   (is_valid_config in inode.c). */
#define CONFIG_BYTES 48
#define IN_DESC 34  /* offset of the IN endpoint descriptor */
#define OUT_DESC 41 /* offset of the OUT endpoint descriptor */
static const uint8_t config_desc[CONFIG_BYTES] = {
    0x09, 0x02, 0x30, 0x00, 0x01, 0x01, 0x00, 0x80, 0xFA,
    0x09, 0x04, 0x00, 0x00, 0x02, 0xFF, 0x5D, 0x01, 0x00,
    0x10, 0x21, 0x00, 0x01, 0x01, 0x24, 0x81, 0x14, 0x03, 0x00, 0x03, 0x13, 0x01, 0x00, 0x03, 0x00,
    0x07, 0x05, 0x81, 0x03, 0x20, 0x00, 0x01,
    0x07, 0x05, 0x01, 0x03, 0x20, 0x00, 0x08,
};
static uint8_t hs_config_desc[CONFIG_BYTES];
static int high_speed;

static int ep0 = -1, in_fd = -1, out_fd = -1;
static pthread_t in_thread, out_thread;
static atomic_int io_on;
static volatile sig_atomic_t stop;
static unsigned seq, total; /* changed only by the IN thread */
static char serial[64];
static unsigned hist[HIST_US + 1];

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

static void hexline(const char *what, const uint8_t *b, size_t n)
{
    char text[3 * 256 + 1] = "";
    size_t k = 0;
    for (size_t i = 0; i < n && i < 256; i++)
        k += snprintf(text + k, sizeof text - k, " %02x", b[i]);
    printf("%.6f %s%s\n", now_s(), what, text);
}

static void on_stop(int s)
{
    (void)s;
    stop = 1;
}

static void on_wake(int s)
{
    (void)s; /* only interrupts a blocked read or write */
}

/* String descriptors in UTF-16LE. Index 0 lists US English as the only language. */
static int string_desc(unsigned index, uint8_t *out)
{
    static const char *const text[] = { NULL, "PadForge", "Test pad", serial };
    if (index == 0) {
        static const uint8_t languages[] = { 4, USB_DT_STRING, 0x09, 0x04 };
        memcpy(out, languages, sizeof languages);
        return sizeof languages;
    }
    if (index >= sizeof text / sizeof text[0])
        return -1;
    size_t n = strlen(text[index]);
    if (n > 126)
        n = 126;
    out[0] = (uint8_t)(2 + 2 * n);
    out[1] = USB_DT_STRING;
    for (size_t i = 0; i < n; i++) {
        out[2 + 2 * i] = (uint8_t)text[index][i];
        out[3 + 2 * i] = 0;
    }
    return out[0];
}

/* While a control request is open, gadgetfs reads ep0 i/o this way (ep0_read
   and ep0_write in inode.c): a write() sends the IN data stage, a read() of zero
   bytes acknowledges a request that has no data stage, and an i/o call in the
   wrong direction stalls the request and fails with EL2HLT. */
static void reply(const uint8_t *buf, size_t n)
{
    if (write(ep0, buf, n) < 0)
        printf("%.6f reply failed: %s\n", now_s(), strerror(errno));
}

static void ack(void)
{
    uint8_t none;
    if (read(ep0, &none, 0) < 0)
        printf("%.6f ack failed: %s\n", now_s(), strerror(errno));
}

static void stall(const struct usb_ctrlrequest *c)
{
    uint8_t none;
    ssize_t r = (c->bRequestType & USB_DIR_IN) ? read(ep0, &none, 0) : write(ep0, &none, 0);
    if (r < 0 && errno == EL2HLT)
        printf("%.6f stalled\n", now_s());
    else
        printf("%.6f stall failed: %s\n", now_s(), r < 0 ? strerror(errno) : "the call succeeded");
}

/* ep_config in inode.c: tag 1, the full-speed endpoint descriptor, then the
   high-speed one. The kernel enables the endpoint with the descriptor for the
   speed the host connected at. */
static int open_endpoint(const char *name, const uint8_t *fs, const uint8_t *hs)
{
    char path[64];
    uint8_t msg[4 + 2 * USB_DT_ENDPOINT_SIZE];
    const uint32_t tag = 1;
    snprintf(path, sizeof path, GADGET_DIR "/%s", name);
    int fd = open(path, O_RDWR);
    if (fd < 0) {
        printf("%.6f open %s failed: %s\n", now_s(), path, strerror(errno));
        return -1;
    }
    memcpy(msg, &tag, sizeof tag);
    memcpy(msg + 4, fs, USB_DT_ENDPOINT_SIZE);
    memcpy(msg + 4 + USB_DT_ENDPOINT_SIZE, hs, USB_DT_ENDPOINT_SIZE);
    if (write(fd, msg, sizeof msg) != (ssize_t)sizeof msg) {
        printf("%.6f configuring %s failed: %s\n", now_s(), name, strerror(errno));
        close(fd);
        return -1;
    }
    return fd;
}

/* A blocking write on an endpoint file returns once the host has taken the
   report (ep_io in inode.c), so one report is in flight at a time and the count
   of completed writes is the count the host received. */
static void *in_loop(void *unused)
{
    uint8_t report[REPORT_BYTES] = { 0x00, REPORT_BYTES };
    unsigned written = 0, gaps = 0;
    long long window = now_ns(), last = 0, gap_min = 0, gap_max = 0;
    (void)unused;
    memset(hist, 0, sizeof hist);
    while (atomic_load(&io_on)) {
        uint16_t x = (uint16_t)((seq & 0xfff) - 0x800), y = (uint16_t)(((seq >> 12) & 0xfff) - 0x800);
        report[6] = x & 0xff;
        report[7] = x >> 8;
        report[8] = y & 0xff;
        report[9] = y >> 8;
        ssize_t n = write(in_fd, report, sizeof report);
        long long t = now_ns();
        if (n == (ssize_t)sizeof report) {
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
            continue; /* the loop test sees whether the program is stopping */
        } else {
            printf("%.6f in: write returned %zd, %s\n", t / 1e9, n, n < 0 ? strerror(errno) : "short write");
            break;
        }
        if (t - window >= 1000000000LL) {
            printf("%.3f written=%u", t / 1e9, written);
            if (gaps)
                printf(" gap_us min=%.1f p50=%d p99=%d p999=%d max=%.1f", gap_min / 1e3,
                       percentile_us(gaps, 0.5), percentile_us(gaps, 0.99), percentile_us(gaps, 0.999), gap_max / 1e3);
            printf(" seq=%u\n", seq & 0xffffff);
            memset(hist, 0, sizeof hist);
            written = gaps = 0;
            gap_min = gap_max = 0;
            window = t;
        }
    }
    return NULL;
}

/* Keeps one 32-byte read pending on the OUT endpoint. A rumble or LED packet is
   shorter than that, so it completes the read on arrival. */
static void *out_loop(void *unused)
{
    uint8_t packet[PACKET_BYTES];
    (void)unused;
    while (atomic_load(&io_on)) {
        ssize_t n = read(out_fd, packet, sizeof packet);
        if (n >= 0)
            hexline("out", packet, (size_t)n);
        else if (errno != EINTR) {
            printf("%.6f out: read failed, %s\n", now_s(), strerror(errno));
            break;
        }
    }
    return NULL;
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
    if (in_fd < 0)
        return;
    atomic_store(&io_on, 0);
    join(in_thread);
    join(out_thread);
    close(in_fd);
    close(out_fd);
    in_fd = out_fd = -1;
    printf("%.6f endpoints off, %u reports taken so far\n", now_s(), total);
}

static void endpoints_start(void)
{
    const uint8_t *hs = high_speed ? hs_config_desc : config_desc;
    sigset_t block, old;
    in_fd = open_endpoint("ep1in", config_desc + IN_DESC, hs + IN_DESC);
    out_fd = open_endpoint("ep1out", config_desc + OUT_DESC, hs + OUT_DESC);
    if (in_fd < 0 || out_fd < 0) {
        if (in_fd >= 0)
            close(in_fd);
        if (out_fd >= 0)
            close(out_fd);
        in_fd = out_fd = -1;
        return;
    }
    /* The threads start with SIGINT and SIGTERM blocked, so those reach the
       main thread and interrupt its wait for ep0 events. */
    sigemptyset(&block);
    sigaddset(&block, SIGINT);
    sigaddset(&block, SIGTERM);
    pthread_sigmask(SIG_BLOCK, &block, &old);
    atomic_store(&io_on, 1);
    pthread_create(&in_thread, NULL, in_loop, NULL);
    pthread_create(&out_thread, NULL, out_loop, NULL);
    pthread_sigmask(SIG_SETMASK, &old, NULL);
    printf("%.6f endpoints on\n", now_s());
}

/* gadgetfs answers the device and configuration descriptors and SET_ADDRESS
   itself, and dwc2 answers GET_STATUS and the feature requests. The rest come
   here (gadgetfs_setup in inode.c). */
static void setup(const struct usb_ctrlrequest *c)
{
    uint16_t value = le16toh(c->wValue), index = le16toh(c->wIndex), length = le16toh(c->wLength);
    uint8_t buf[256];
    hexline("setup", (const uint8_t *)c, sizeof *c);
    if (c->bRequestType == USB_DIR_IN && c->bRequest == USB_REQ_GET_DESCRIPTOR && (value >> 8) == USB_DT_STRING) {
        int n = string_desc(value & 0xff, buf);
        if (n < 0)
            stall(c);
        else
            reply(buf, (size_t)n < length ? (size_t)n : length);
        return;
    }
    if (c->bRequestType == USB_RECIP_DEVICE && c->bRequest == USB_REQ_SET_CONFIGURATION) {
        /* gadgetfs has already accepted the value and holds the status stage
           until the ack, so the endpoints are ready before the host sees it. */
        endpoints_stop();
        if (value == config_desc[5])
            endpoints_start();
        ack();
        return;
    }
    if (c->bRequestType == (USB_DIR_IN | USB_RECIP_INTERFACE) && c->bRequest == USB_REQ_GET_INTERFACE && index == 0) {
        buf[0] = 0;
        reply(buf, length < 1 ? length : 1);
        return;
    }
    if (c->bRequestType == USB_RECIP_INTERFACE && c->bRequest == USB_REQ_SET_INTERFACE && index == 0 && value == 0) {
        ack();
        return;
    }
    if (!(c->bRequestType & USB_DIR_IN) && length) {
        /* gadgetfs queued this OUT data stage on arrival and cannot stall it,
           so the data is read and logged. */
        ssize_t n = read(ep0, buf, length < sizeof buf ? length : sizeof buf);
        if (n >= 0)
            hexline("setup data", buf, (size_t)n);
        else
            printf("%.6f setup data read failed: %s\n", now_s(), strerror(errno));
        return;
    }
    /* Both references stall every vendor request outside console
       authentication (GP2040-CE XInputDriver::vendor_control_xfer_cb, OGX-Mini
       XInputDevice::vendor_control_xfer_cb). */
    stall(c);
}

static const char *speed_name(int s)
{
    switch (s) {
    case USB_SPEED_LOW:
        return "low";
    case USB_SPEED_FULL:
        return "full";
    case USB_SPEED_HIGH:
        return "high";
    default:
        return "other";
    }
}

static void list_files(void)
{
    DIR *d = opendir(GADGET_DIR);
    char names[1024] = "";
    size_t k = 0;
    if (!d)
        return;
    for (struct dirent *e; (e = readdir(d));)
        if (e->d_name[0] != '.' && k < sizeof names - 64)
            k += snprintf(names + k, sizeof names - k, " %s", e->d_name);
    closedir(d);
    printf("%.6f files in %s:%s\n", now_s(), GADGET_DIR, names);
}

int main(int argc, char **argv)
{
    int interval = 0, entries = 0;
    char chip[256] = "", path[300];
    uint8_t msg[4 + 2 * CONFIG_BYTES + USB_DT_DEVICE_SIZE];
    size_t len = 0;
    const uint32_t tag = 0;
    struct sigaction sa;
    DIR *d;

    setvbuf(stdout, NULL, _IOLBF, 0);
    if (argc == 3 && strcmp(argv[1], "--high") == 0) {
        high_speed = 1;
        interval = atoi(argv[2]);
    }
    if ((argc != 1 && !high_speed) || (high_speed && (interval < 1 || interval > 16))) {
        fprintf(stderr, "usage: x360-pad [--high IN_INTERVAL], with IN_INTERVAL from 1 to 16\n");
        return 2;
    }
    if (gethostname(serial, sizeof serial - 1) < 0)
        strcpy(serial, "padforge");
    memcpy(hs_config_desc, config_desc, CONFIG_BYTES);
    hs_config_desc[IN_DESC + 6] = (uint8_t)interval;
    hs_config_desc[OUT_DESC + 6] = 7;

    memset(&sa, 0, sizeof sa); /* no SA_RESTART, so the signals interrupt blocked calls */
    sa.sa_handler = on_stop;
    sigaction(SIGINT, &sa, NULL);
    sigaction(SIGTERM, &sa, NULL);
    sa.sa_handler = on_wake;
    sigaction(SIGUSR1, &sa, NULL);

    /* Until it is bound, the gadgetfs mount holds one file, named after the
       controller (CHIP in inode.c). */
    d = opendir(GADGET_DIR);
    if (!d) {
        perror(GADGET_DIR);
        return 1;
    }
    for (struct dirent *e; (e = readdir(d));)
        if (e->d_name[0] != '.') {
            entries++;
            snprintf(chip, sizeof chip, "%s", e->d_name);
        }
    closedir(d);
    if (entries != 1) {
        fprintf(stderr, "expected one file in %s, found %d\n", GADGET_DIR, entries);
        return 1;
    }
    snprintf(path, sizeof path, GADGET_DIR "/%s", chip);
    ep0 = open(path, O_RDWR);
    if (ep0 < 0) {
        perror(path);
        return 1;
    }

    /* dev_config in inode.c: tag 0, the full-speed configuration, the optional
       high-speed configuration, then the device descriptor. The write binds the
       controller and the host can enumerate from then on. */
    memcpy(msg, &tag, sizeof tag);
    len = sizeof tag;
    memcpy(msg + len, config_desc, CONFIG_BYTES);
    len += CONFIG_BYTES;
    if (high_speed) {
        memcpy(msg + len, hs_config_desc, CONFIG_BYTES);
        len += CONFIG_BYTES;
    }
    memcpy(msg + len, device_desc, USB_DT_DEVICE_SIZE);
    len += USB_DT_DEVICE_SIZE;
    if (write(ep0, msg, len) != (ssize_t)len) {
        fprintf(stderr, "writing the descriptors to %s failed: %s\n", path, strerror(errno));
        return 1;
    }
    printf("%.6f start: %s, serial %s, %s\n", now_s(), path, serial,
           high_speed ? "full- and high-speed configurations" : "full-speed configuration only");
    if (high_speed)
        printf("high-speed bInterval: IN %d, OUT 7\n", interval);
    list_files();

    /* The first read of ep0 is what turns on delivery of control requests to
       this program (usermode_setup in ep0_read), so it starts at once. One read
       can return several events, and a SETUP event always comes last. */
    while (!stop) {
        struct usb_gadgetfs_event ev[8];
        ssize_t n = read(ep0, ev, sizeof ev);
        if (n < 0) {
            if (errno == EINTR)
                continue;
            if (errno == EIDRM) {
                printf("%.6f the host abandoned a control request\n", now_s());
                continue;
            }
            printf("%.6f ep0 read failed: %s\n", now_s(), strerror(errno));
            break;
        }
        for (size_t i = 0; i < (size_t)n / sizeof ev[0]; i++) {
            switch (ev[i].type) {
            case GADGETFS_CONNECT:
                printf("%.6f connect, %s speed\n", now_s(), speed_name(ev[i].u.speed));
                break;
            case GADGETFS_DISCONNECT:
                printf("%.6f disconnect or bus reset\n", now_s());
                endpoints_stop();
                break;
            case GADGETFS_SUSPEND:
                printf("%.6f suspend\n", now_s());
                break;
            case GADGETFS_SETUP:
                setup(&ev[i].u.setup);
                break;
            default:
                break;
            }
        }
    }
    endpoints_stop();
    close(ep0);
    printf("%.6f stop: %u reports taken in all\n", now_s(), total);
    return 0;
}
