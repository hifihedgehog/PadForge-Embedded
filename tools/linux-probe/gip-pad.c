/* A stand-in for a wired Microsoft Xbox One, Elite or Series pad. Raw Gadget
   serves it on a loopback controller (dummy_hcd or the lab's copy of it),
   which connects it to the board's own USB host, and it logs every packet the
   host sends, so a test reads the motor levels and the light from the wire.

   What it copies, and from where:
     The device and configuration descriptors of a 1914 come from a
     dump of a real one.
     Those of a 1797 and a 1698 come from ControllersInfo's dumps
     (xboxone/DescriptorDump_Controller for each model). All three carry
     interface 0 for the pad, 1 for audio and 2 for an accessory, and only
     the 1914's interface 0 has a second setting.
     The start-up is HIDMaestro's profile (profiles/models/gip-gamepad.json,
     protocol). A Hello goes out every 500 ms until the host answers with an
     identify request or a power packet. The Hello's version words are laid
     out as the SDL fork reads them (SDL_hidapi_xboxone.c 1838-1866).
     Identification goes out in acknowledged chunks as the fork puts them
     together (the same file, 1944-2010). Its content is zeros, since neither
     the fork's Xbox One driver nor xpad reads it.
     The input reports have the lengths the fork tells the models by (the
     same file, 1101-1250): 44 bytes for a 1914, 47 for a 1797, 29 for a
     1698. A pad sends one when something changes.
     A USB reset or a power packet with 07 takes the pad back to its Hello.

   Lines on standard input drive it, with every byte in hex:

     state OFFSET BYTE...   writes bytes into the report and sends it
     guide 0|1              sends the Guide button's own message
     stream 0|1|PERIOD      sends a report whenever the host takes one, or one
                            every PERIOD microseconds with a line for each.
                            The left stick's X counts them in steps of 64,
                            since the kernel drops a step within xpad's fuzz
                            of 16 (xpad.c 1948, input.c 71-86)
     quit

   Usage: gip-pad MODEL CONTROLLER [SERIAL [MAJOR.MINOR]]
   MODEL is series, elite2 or elite1. Run as root with raw_gadget loaded. The
   program ends when its input does, and the pad disconnects. */
#include <errno.h>
#include <fcntl.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>
#include <pthread.h>
#include <signal.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>

struct io
{
    struct usb_raw_ep_io head;
    uint8_t data[1024];
};

struct model
{
    const char *name;
    uint16_t product, version;
    uint8_t out, in; /* interface 0's endpoints */
    int report;      /* the input report's length */
    int alternate;   /* interface 0 has a setting 1 with a 2 ms IN */
    int major, minor;
};

static const struct model models[] = {
    { "series", 0x0B12, 0x0517, 0x02, 0x82, 44, 1, 5, 23 },
    { "elite2", 0x0B00, 0x0407, 0x02, 0x82, 47, 0, 5, 17 },
    { "elite1", 0x02E3, 0x0203, 0x01, 0x81, 29, 0, 3, 1 },
};

static const struct model *pad;
static const char *serial = "0000000000A1";
static int version_major, version_minor;
static int gadget, out_ep = -1, in_ep = -1;
static uint8_t configuration[256];
static int configuration_length;

/* Everything below is guarded by the lock. */
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t wake;
static int configured, answered, started, streaming, dirty, guide = -1, identifying;
static int status_left;
static uint8_t report[64];
static uint8_t sequence, input_sequence;
static uint8_t replies[8][64];
static int reply_lengths[8], reply_count;

static double now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec + (double)t.tv_nsec / 1e9;
}

static void say(const char *format, ...)
{
    char line[512];
    va_list list;
    va_start(list, format);
    vsnprintf(line, sizeof line, format, list);
    va_end(list);
    printf("%.4f %s\n", now(), line);
}

static void die(const char *what)
{
    perror(what);
    exit(1);
}

static uint8_t *put(uint8_t *at, const void *bytes, int length)
{
    memcpy(at, bytes, (size_t)length);
    return at + length;
}

static uint8_t *interface(uint8_t *at, int number, int setting, int endpoints)
{
    const uint8_t bytes[9] = { 9, USB_DT_INTERFACE, (uint8_t)number, (uint8_t)setting, (uint8_t)endpoints, 0xFF, 0x47, 0xD0, 0 };
    return put(at, bytes, 9);
}

static uint8_t *endpoint(uint8_t *at, int address, int type, int size, int interval)
{
    const uint8_t bytes[7] = { 7, USB_DT_ENDPOINT, (uint8_t)address, (uint8_t)type, (uint8_t)size, (uint8_t)(size >> 8), (uint8_t)interval };
    return put(at, bytes, 7);
}

static void build(void)
{
    uint8_t *at = configuration + 9;
    int audio = pad->out + 1, accessory = pad->out + 2, i;
    for (i = 0; i <= pad->alternate; i++) {
        at = interface(at, 0, i, 2);
        at = endpoint(at, pad->out, USB_ENDPOINT_XFER_INT, 64, 4);
        at = endpoint(at, pad->in, USB_ENDPOINT_XFER_INT, 64, i ? 2 : 4);
    }
    at = interface(at, 1, 0, 0);
    at = interface(at, 1, 1, 2);
    at = endpoint(at, audio, USB_ENDPOINT_XFER_ISOC, 228, 1);
    at = endpoint(at, 0x80 | audio, USB_ENDPOINT_XFER_ISOC, pad->out == 1 ? 228 : 64, 1);
    at = interface(at, 2, 0, 0);
    at = interface(at, 2, 1, 2);
    at = endpoint(at, accessory, USB_ENDPOINT_XFER_BULK, 64, 0);
    at = endpoint(at, 0x80 | accessory, USB_ENDPOINT_XFER_BULK, 64, 0);
    configuration_length = (int)(at - configuration);
    const uint8_t head[9] = { 9, USB_DT_CONFIG, (uint8_t)configuration_length, 0, 3, 1, 0, 0xA0, 250 };
    put(configuration, head, 9);
}

static int enable(int address, int interval)
{
    struct usb_endpoint_descriptor descriptor;
    memset(&descriptor, 0, sizeof descriptor);
    endpoint((uint8_t *)&descriptor, address, USB_ENDPOINT_XFER_INT, 64, interval);
    int handle = ioctl(gadget, USB_RAW_IOCTL_EP_ENABLE, &descriptor);
    if (handle < 0)
        die("endpoint");
    return handle;
}

static uint8_t next(uint8_t *counter)
{
    if (!++*counter)
        ++*counter;
    return *counter;
}

/* The lock is held. */
static void queue(const uint8_t *bytes, int length)
{
    if (reply_count == 8) {
        say("a reply was dropped");
        return;
    }
    memcpy(replies[reply_count], bytes, (size_t)length);
    reply_lengths[reply_count++] = length;
}

static int variable(uint8_t *at, unsigned value)
{
    int n = 0;
    do {
        at[n] = (uint8_t)(value & 0x7F);
        value >>= 7;
        if (value)
            at[n] |= 0x80;
        n++;
    } while (value);
    return n;
}

/* One chunk of the identification. A header is padded to an even length
   inside its length field (SDL_hidapi_xboxone.c, HIDAPI_GIP_EncodeHeader). */
static void chunk(int options, int length, unsigned offset)
{
    uint8_t packet[64] = { 0x04, (uint8_t)options, sequence }, place[4];
    int offset_bytes = variable(place, offset), n = 4;
    packet[3] = (uint8_t)length;
    if ((3 + 1 + offset_bytes) % 2) {
        packet[3] |= 0x80;
        packet[n++] = 0;
    }
    memcpy(packet + n, place, (size_t)offset_bytes);
    queue(packet, n + offset_bytes + length);
}

enum { IDENTIFICATION = 186, CHUNK = 58 };

/* A packet from the host. The lock is held. */
static void take(const uint8_t *data, int n)
{
    if (n < 4)
        return;
    if (data[1] & 0x10) {
        const uint8_t reply[13] = { 0x01, 0x20, data[2], 0x09, 0x00, data[0], (uint8_t)(data[1] & 0x20), data[3] };
        queue(reply, 13);
    }
    if (data[0] == 0x04 && (data[1] & 0x20)) {
        answered = 1;
        identifying = 1;
        next(&sequence);
        chunk(0xF0, CHUNK, IDENTIFICATION);
    } else if (data[0] == 0x01 && identifying == 1) {
        int at = CHUNK;
        for (; at + CHUNK < IDENTIFICATION; at += CHUNK)
            chunk(0xA0, CHUNK, (unsigned)at);
        chunk(0xB0, IDENTIFICATION - at, (unsigned)at);
        identifying = 2;
    } else if (data[0] == 0x01 && identifying == 2) {
        chunk(0xA0, 0, IDENTIFICATION);
        identifying = 0;
    } else if (data[0] == 0x05 && n >= 5 && data[4] == 0x00) {
        if (!started)
            say("started");
        answered = started = dirty = 1;
        status_left = 10;
    } else if (data[0] == 0x05 && n >= 5 && data[4] == 0x07) {
        say("sent back to its Hello");
        answered = started = 0;
    }
}

static void *read_host(void *unused)
{
    (void)unused;
    for (;;) {
        pthread_mutex_lock(&lock);
        while (!configured)
            pthread_cond_wait(&wake, &lock);
        pthread_mutex_unlock(&lock);
        struct io io = { .head = { .ep = (uint16_t)out_ep, .length = 64 } };
        int n = ioctl(gadget, USB_RAW_IOCTL_EP_READ, &io);
        if (n < 0) {
            usleep(2000);
            continue;
        }
        char hex[64 * 3 + 1];
        for (int i = 0; i < n; i++)
            sprintf(hex + i * 3, "%02x ", io.data[i]);
        say("out %s", n ? hex : "nothing");
        pthread_mutex_lock(&lock);
        take(io.data, n);
        pthread_cond_broadcast(&wake);
        pthread_mutex_unlock(&lock);
    }
    return NULL;
}

/* Sends what is due, one packet at a time. A packet waits here until the host
   asks for it. */
static void *write_host(void *unused)
{
    double hello = 0, status = 0, due = 0;
    unsigned count = 0;
    char counted[24];
    (void)unused;
    for (;;) {
        struct io io = { .head = { .flags = 0 } };
        const char *what = NULL;
        pthread_mutex_lock(&lock);
        for (;;) {
            double t = now(), until = t + 0.5;
            if (!configured) {
                hello = 0;
                status = 0;
            } else if (reply_count) {
                memcpy(io.data, replies[0], sizeof replies[0]);
                io.head.length = (uint32_t)reply_lengths[0];
                memmove(replies, replies + 1, sizeof replies - sizeof replies[0]);
                memmove(reply_lengths, reply_lengths + 1, sizeof reply_lengths - sizeof reply_lengths[0]);
                reply_count--;
                break;
            } else if (!answered) {
                if (!hello)
                    hello = t + 0.5;
                if (t >= hello) {
                    const uint8_t head[12] = { 0x02, 0x20, next(&sequence), 0x1C, 0xA1, 0, 0, 0, 0xFB, 0xFF, 0, 0 };
                    const uint8_t rest[20] = { 0x5E, 0x04, (uint8_t)pad->product, (uint8_t)(pad->product >> 8),
                        (uint8_t)version_major, 0, (uint8_t)version_minor, 0, 6, 0, 0, 0, 8, 4, 1, 0, 1, 0, 1, 0 };
                    memcpy(io.data, head, 12);
                    memcpy(io.data + 12, rest, 20);
                    io.head.length = 32;
                    hello = t + 0.5;
                    what = "hello taken";
                    break;
                }
                until = hello;
            } else if (started && guide >= 0) {
                const uint8_t message[6] = { 0x07, 0x20, next(&sequence), 0x02, (uint8_t)guide, 0x5B };
                memcpy(io.data, message, 6);
                io.head.length = 6;
                guide = -1;
                break;
            } else if (started && (dirty || streaming == 1 || (streaming > 1 && t >= due))) {
                const uint8_t head[4] = { 0x20, 0x00, next(&input_sequence), (uint8_t)pad->report };
                memcpy(io.data, head, 4);
                memcpy(io.data + 4, report, (size_t)pad->report);
                if (streaming) {
                    count = (count + 1) & 0x1FF;
                    io.data[4 + 6] = (uint8_t)(count << 6);
                    io.data[4 + 7] = (uint8_t)(count >> 2);
                }
                if (streaming > 1) {
                    due = (t - due < 0.05 ? due : t) + streaming / 1e6;
                    snprintf(counted, sizeof counted, "count %u", count);
                    what = counted;
                }
                io.head.length = (uint32_t)(4 + pad->report);
                dirty = 0;
                break;
            } else if (started) {
                if (!status)
                    status = t;
                if (t >= status) {
                    const uint8_t message[8] = { 0x03, 0x20, next(&sequence), 0x04, 0x80, 0, 0, 0 };
                    memcpy(io.data, message, 8);
                    io.head.length = 8;
                    status = t + (status_left > 0 ? 1 : 20);
                    status_left--;
                    break;
                }
                until = streaming > 1 && due < status ? due : status;
            }
            struct timespec deadline = { (time_t)until, (long)((until - (double)(time_t)until) * 1e9) };
            pthread_cond_timedwait(&wake, &lock, &deadline);
        }
        pthread_mutex_unlock(&lock);
        io.head.ep = (uint16_t)in_ep;
        if (ioctl(gadget, USB_RAW_IOCTL_EP_WRITE, &io) < 0)
            usleep(2000);
        else if (what)
            say("%s", what);
    }
    return NULL;
}

static void *take_lines(void *unused)
{
    char line[1024];
    (void)unused;
    while (fgets(line, sizeof line, stdin)) {
        pthread_mutex_lock(&lock);
        if (!strncmp(line, "state ", 6)) {
            char *rest = line + 6, *end;
            unsigned long at = strtoul(rest, &end, 16);
            for (rest = end; at < sizeof report; rest = end) {
                unsigned long value = strtoul(rest, &end, 16);
                if (end == rest)
                    break;
                report[at++] = (uint8_t)value;
            }
            dirty = 1;
        } else if (!strncmp(line, "guide ", 6)) {
            guide = atoi(line + 6);
        } else if (!strncmp(line, "stream ", 7)) {
            streaming = atoi(line + 7);
            dirty = 1;
        } else if (!strncmp(line, "quit", 4)) {
            exit(0);
        } else {
            say("not a line the pad knows: %s", line);
        }
        pthread_cond_broadcast(&wake);
        pthread_mutex_unlock(&lock);
    }
    exit(0);
}

/* One control request. The controller answers SET_ADDRESS, GET_STATUS and
   the feature requests itself (dummy_hcd.c, handle_control_request). */
static void control(const struct usb_ctrlrequest *request)
{
    static const uint8_t languages[4] = { 4, USB_DT_STRING, 0x09, 0x04 };
    struct io io = { .head = { 0 } };
    uint8_t device[18] = { 18, USB_DT_DEVICE, 0x00, 0x02, 0xFF, 0x47, 0xD0, 64, 0x5E, 0x04, (uint8_t)pad->product, (uint8_t)(pad->product >> 8),
        (uint8_t)pad->version, (uint8_t)(pad->version >> 8), 1, 2, 3, 1 };
    uint8_t text[128];
    const uint8_t *with = NULL;
    int length = 0, ok = 1;
    int standard = (request->bRequestType & USB_TYPE_MASK) == USB_TYPE_STANDARD;
    if (standard && request->bRequest == USB_REQ_GET_DESCRIPTOR && request->wValue >> 8 == USB_DT_DEVICE) {
        with = device;
        length = sizeof device;
    } else if (standard && request->bRequest == USB_REQ_GET_DESCRIPTOR && request->wValue >> 8 == USB_DT_CONFIG) {
        with = configuration;
        length = configuration_length;
    } else if (standard && request->bRequest == USB_REQ_GET_DESCRIPTOR && request->wValue == USB_DT_STRING << 8) {
        with = languages;
        length = 4;
    } else if (standard && request->bRequest == USB_REQ_GET_DESCRIPTOR && request->wValue >> 8 == USB_DT_STRING && (request->wValue & 0xFF) <= 3) {
        const char *texts[] = { "", "Microsoft", "Controller", serial };
        const char *from = texts[request->wValue & 0xFF];
        length = 2;
        for (; *from && length < 126; from++) {
            text[length++] = (uint8_t)*from;
            text[length++] = 0;
        }
        text[0] = (uint8_t)length;
        text[1] = USB_DT_STRING;
        with = text;
    } else if (standard && request->bRequest == USB_REQ_SET_CONFIGURATION) {
        if (out_ep < 0) {
            out_ep = enable(pad->out, 4);
            in_ep = enable(pad->in, 4);
        }
        if (ioctl(gadget, USB_RAW_IOCTL_VBUS_DRAW, 250) < 0 || ioctl(gadget, USB_RAW_IOCTL_CONFIGURE, 0) < 0)
            perror("configure");
        pthread_mutex_lock(&lock);
        configured = 1;
        pthread_cond_broadcast(&wake);
        pthread_mutex_unlock(&lock);
        say("configured");
    } else if (standard && request->bRequest == USB_REQ_SET_INTERFACE) {
        say("interface %d takes setting %d", request->wIndex, request->wValue);
    } else {
        say("refused request %02x %02x value %04x index %04x length %d", request->bRequestType, request->bRequest, request->wValue, request->wIndex, request->wLength);
        ok = 0;
    }
    if (!ok) {
        ioctl(gadget, USB_RAW_IOCTL_EP0_STALL, 0);
        return;
    }
    io.head.length = (uint32_t)(length < request->wLength ? length : request->wLength);
    if (with)
        memcpy(io.data, with, io.head.length);
    if (ioctl(gadget, request->bRequestType & USB_DIR_IN ? USB_RAW_IOCTL_EP0_WRITE : USB_RAW_IOCTL_EP0_READ, &io) < 0)
        perror("control");
}

int main(int argc, char **argv)
{
    struct usb_raw_init init = { .speed = USB_SPEED_FULL };
    pthread_condattr_t monotonic;
    pthread_t thread;
    size_t i;
    setvbuf(stdout, NULL, _IOLBF, 0);
    for (i = 0; argc > 2 && i < sizeof models / sizeof models[0]; i++)
        if (!strcmp(argv[1], models[i].name))
            pad = &models[i];
    if (!pad) {
        fprintf(stderr, "gip-pad series|elite2|elite1 CONTROLLER [SERIAL [MAJOR.MINOR]]\n");
        return 2;
    }
    if (argc > 3)
        serial = argv[3];
    version_major = pad->major;
    version_minor = pad->minor;
    if (argc > 4)
        sscanf(argv[4], "%d.%d", &version_major, &version_minor);
    build();
    pthread_condattr_init(&monotonic);
    pthread_condattr_setclock(&monotonic, CLOCK_MONOTONIC);
    pthread_cond_init(&wake, &monotonic);
    strcpy((char *)init.driver_name, "dummy_udc");
    snprintf((char *)init.device_name, sizeof init.device_name, "%s", argv[2]);
    gadget = open("/dev/raw-gadget", O_RDWR);
    if (gadget < 0)
        die("/dev/raw-gadget");
    if (ioctl(gadget, USB_RAW_IOCTL_INIT, &init) < 0)
        die("init");
    if (ioctl(gadget, USB_RAW_IOCTL_RUN, 0) < 0)
        die("run");
    if (pthread_create(&thread, NULL, take_lines, NULL) || pthread_create(&thread, NULL, read_host, NULL) || pthread_create(&thread, NULL, write_host, NULL))
        die("thread");
    say("plugged in as %s, %04x, firmware %d.%d", pad->name, pad->product, version_major, version_minor);
    for (;;) {
        struct
        {
            struct usb_raw_event head;
            struct usb_ctrlrequest request;
        } event = { .head = { .length = sizeof event.request } };
        if (ioctl(gadget, USB_RAW_IOCTL_EVENT_FETCH, &event) < 0) {
            if (errno == EINTR)
                continue;
            die("event");
        }
        if (event.head.type == USB_RAW_EVENT_CONTROL)
            control(&event.request);
        else if (event.head.type == USB_RAW_EVENT_RESET || event.head.type == USB_RAW_EVENT_DISCONNECT) {
            pthread_mutex_lock(&lock);
            configured = answered = started = identifying = reply_count = 0;
            pthread_mutex_unlock(&lock);
            say("%s", event.head.type == USB_RAW_EVENT_RESET ? "bus reset" : "bus disconnect");
        }
    }
}
