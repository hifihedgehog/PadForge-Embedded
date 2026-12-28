/* /dev/uhid for a kernel that has none and has the USB/IP host controller
   (vhci_hcd, drivers/usb/usbip), such as the Linux that runs inside Windows.
   The stand-ins of this folder that make their device with uhid run on it
   unchanged:

       gcc -O1 -shared -fPIC -o uhid-vhci.so uhid-vhci.c -pthread
       LD_PRELOAD=./uhid-vhci.so ./uhid-persona FILE SECONDS

   A program that opens /dev/uhid gets one end of a socket pair. A thread
   reads the program's events on the other end and connects a USB device
   through the host controller, which gets one end of a second pair
   (Documentation/usb/usbip_protocol.rst). The device has the program's IDs,
   name, serial number and report descriptor. The program gets the events that
   drivers/hid/uhid.c would send it: START with its flags once the kernel has
   read the report descriptor, OPEN and CLOSE as usbhid starts and ends its
   reads, OUTPUT, GET_REPORT, SET_REPORT and STOP.

   What a reader of the device finds is what it finds with uhid, but for
   this. The device is on the USB bus even when the program asks for
   Bluetooth, and a line on stderr says so. The kernel polls a USB device
   only while it is open, so an input report sent before that is dropped.
   A report longer than the read that takes it is cut to the read's length.
   A close that falls between two reads leaves nothing to see here, so while
   reports stream, a few closes in a hundred go untold.

   usbhid takes a report number of 0 off what it writes and puts it back on
   what it reads (usbhid_output_report, usbhid_set_raw_report and
   usbhid_get_raw_report in drivers/hid/usbhid/hid-core.c). uhid passes it
   both ways, so it is added and taken off again here.

   UHID_VHCI_TURN_US=2000 gives the device a slow OUT endpoint: it takes one
   report every 2,000 microseconds, if one waits at that moment, as a host
   controller serves an interrupt endpoint. Without it a report is taken at
   once.

   Run as root with vhci-hcd loaded. The device goes when the program ends. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <endian.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/uhid.h>
#include <linux/usb/ch9.h>
#include <poll.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/timerfd.h>
#include <unistd.h>

#define VHCI "/sys/devices/platform/vhci_hcd.0/"
#define MAX_INPUTS 64
#define MAX_READS 8
#define MAX_ASKED 16
#define MAX_WAITING 16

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

struct device
{
    int program, host;
    uint8_t descriptor[18], configuration[41], report[HID_MAX_DESCRIPTOR_SIZE];
    size_t report_size;
    char name[129], serial[65];
    unsigned flags;
    bool started, open;
    struct
    {
        uint32_t number;
        int length;
    } reads[MAX_READS];
    int read_count;
    uint32_t last_read; /* the read that was answered last */
    struct
    {
        int size;
        uint8_t data[UHID_DATA_MAX];
    } inputs[MAX_INPUTS];
    int input_count;
    struct
    {
        uint32_t id, number;
        int length, report;
        bool in;
    } asked[MAX_ASKED];
    int asked_count;
    uint32_t last_id;
    int turns; /* a timer that ends at each turn of the OUT endpoint, or -1 */
    struct
    {
        uint32_t number;
        int length;
        uint8_t data[UHID_DATA_MAX];
    } waiting[MAX_WAITING];
    int waiting_count;
};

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

/* Hands the program one event. A program that reads none loses the newest,
   as uhid_queue loses it. */
static void tell(struct device *d, const struct uhid_event *event)
{
    if (send(d->program, event, sizeof *event, MSG_DONTWAIT | MSG_NOSIGNAL) < 0 && errno == EAGAIN)
        fprintf(stderr, "uhid-vhci: the program's queue is full\n");
}

static void tell_type(struct device *d, uint32_t type)
{
    struct uhid_event event = { .type = type };
    if (type == UHID_START)
        event.u.start.dev_flags = d->flags;
    tell(d, &event);
}

/* Ends one transfer. LENGTH is what came in, or what was taken. */
static void answer(struct device *d, uint32_t number, int status, const void *data, int length, bool in)
{
    uint8_t message[48 + UHID_DATA_MAX];
    struct header h = { .command = htobe32(3), .number = htobe32(number) };
    size_t size = 48 + (size_t)(in ? length : 0);
    h.result.status = htobe32((uint32_t)status);
    h.result.length = htobe32((uint32_t)length);
    memcpy(message, &h, 48);
    if (in && length)
        memcpy(message + 48, data, (size_t)length);
    if (send(d->host, message, size, MSG_NOSIGNAL) < 0)
        perror("uhid-vhci: the host controller");
}

/* Which of the three kinds of report carry a number, as uhid_hid_start
   tells the program. */
static unsigned numbered(const uint8_t *r, size_t size)
{
    unsigned flags = 0;
    bool number = false;
    for (size_t i = 0; i < size;) {
        unsigned item = r[i] & 0xFC, length = (r[i] & 3) == 3 ? 4 : r[i] & 3;
        if (r[i] == 0xFE)
            length = i + 1 < size ? 2 + r[i + 1] : 0;
        else if (item == 0x84)
            number = true;
        else if (number && item == 0x80)
            flags |= UHID_DEV_NUMBERED_INPUT_REPORTS;
        else if (number && item == 0x90)
            flags |= UHID_DEV_NUMBERED_OUTPUT_REPORTS;
        else if (number && item == 0xB0)
            flags |= UHID_DEV_NUMBERED_FEATURE_REPORTS;
        i += 1 + length;
    }
    return flags;
}

/* The first free port of the high-speed hub takes the device. */
static bool attach(struct device *d)
{
    int pair[2], port, state, free_port = -1;
    char line[256];
    FILE *status = fopen(VHCI "status", "re"), *file = fopen(VHCI "attach", "we");
    if (!status || !file || socketpair(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, pair)) {
        perror("uhid-vhci: vhci_hcd");
        return false;
    }
    while (free_port < 0 && fgets(line, sizeof line, status))
        if (sscanf(line, "hs %d %d", &port, &state) == 2 && state == 4)
            free_port = port;
    fclose(status);
    fprintf(file, "%d %d %d %d", free_port, pair[1], 0x10001 + free_port, USB_SPEED_HIGH);
    if (fclose(file) || free_port < 0) {
        perror("uhid-vhci: attach");
        close(pair[0]);
        close(pair[1]);
        return false;
    }
    close(pair[1]);
    d->host = pair[0];
    return true;
}

static void create(struct device *d, const uint8_t *name, const uint8_t *serial, const uint8_t *report, size_t size,
                   unsigned bus, uint32_t vendor, uint32_t product, uint32_t version, uint32_t country)
{
    if (d->host >= 0 || !size || size > sizeof d->report) {
        fprintf(stderr, "uhid-vhci: no device from this event\n");
        return;
    }
    if (bus != BUS_USB)
        fprintf(stderr, "uhid-vhci: the program asks for bus %u and gets a USB device\n", bus);
    snprintf(d->name, sizeof d->name, "%.128s", (const char *)name);
    snprintf(d->serial, sizeof d->serial, "%.64s", (const char *)serial);
    memcpy(d->report, report, size);
    d->report_size = size;
    d->flags = numbered(report, size);
    d->started = d->open = false;
    d->read_count = d->input_count = d->asked_count = d->waiting_count = 0;
    d->last_read = 0;
    memcpy(d->descriptor,
           (uint8_t[18]){ 18, USB_DT_DEVICE, 0, 2, 0, 0, 0, 64, (uint8_t)vendor, (uint8_t)(vendor >> 8), (uint8_t)product,
                          (uint8_t)(product >> 8), 0, 1, 0, d->name[0] ? 1 : 0, d->serial[0] ? 2 : 0, 1 },
           18);
    memcpy(d->configuration,
           (uint8_t[41]){ 9, USB_DT_CONFIG, 41, 0, 1, 1, 0, 0x80, 50,
                          9, USB_DT_INTERFACE, 0, 0, 2, USB_CLASS_HID, 0, 0, 0,
                          9, 0x21, (uint8_t)version, (uint8_t)(version >> 8), (uint8_t)country, 1, 0x22, (uint8_t)size, (uint8_t)(size >> 8),
                          7, USB_DT_ENDPOINT, 0x81, USB_ENDPOINT_XFER_INT, 64, 0, 4,
                          7, USB_DT_ENDPOINT, 0x02, USB_ENDPOINT_XFER_INT, 64, 0, 4 },
           41);
    attach(d);
}

/* Ends what is out and takes the device away. */
static void destroy(struct device *d)
{
    if (d->host < 0)
        return;
    close(d->host);
    d->host = -1;
    tell_type(d, UHID_STOP);
}

/* Gives each waiting read the oldest input report. The host controller drops
   the connection at an answer longer than its read (usbip_recv_xbuff). */
static void feed(struct device *d)
{
    while (d->read_count && d->input_count) {
        int most = d->reads[0].length, size = d->inputs[0].size;
        d->last_read = d->reads[0].number;
        answer(d, d->last_read, 0, d->inputs[0].data, size < most ? size : most, true);
        memmove(d->reads, d->reads + 1, (size_t)--d->read_count * sizeof *d->reads);
        memmove(d->inputs, d->inputs + 1, (size_t)--d->input_count * sizeof *d->inputs);
    }
}

static void input(struct device *d, const uint8_t *data, size_t size)
{
    if (!d->open || size > UHID_DATA_MAX || d->input_count == MAX_INPUTS)
        return;
    d->inputs[d->input_count].size = (int)size;
    memcpy(d->inputs[d->input_count++].data, data, size);
    feed(d);
}

/* The program's answer to a GET_REPORT or a SET_REPORT ends its transfer. */
static void reply(struct device *d, uint32_t id, uint16_t error, const uint8_t *data, size_t size)
{
    for (int i = 0; i < d->asked_count; i++) {
        if (d->asked[i].id != id)
            continue;
        if (d->asked[i].in && !d->asked[i].report && size) {
            data++;
            size--;
        }
        if (error)
            answer(d, d->asked[i].number, -EPIPE, NULL, 0, d->asked[i].in);
        else if (d->asked[i].in)
            answer(d, d->asked[i].number, 0, data, (int)size < d->asked[i].length ? (int)size : d->asked[i].length, true);
        else
            answer(d, d->asked[i].number, 0, NULL, d->asked[i].length, false);
        memmove(d->asked + i, d->asked + i + 1, (size_t)(--d->asked_count - i) * sizeof *d->asked);
        return;
    }
}

/* One event of the program. False when the program is gone. */
static bool from_program(struct device *d)
{
    struct uhid_event e;
    memset(&e, 0, sizeof e);
    ssize_t n = recv(d->program, &e, sizeof e, 0);
    if (n < 0 && errno == EINTR)
        return true;
    if (n < (ssize_t)sizeof e.type)
        return false;
    switch (e.type) {
    case UHID_CREATE2:
        create(d, e.u.create2.name, e.u.create2.uniq, e.u.create2.rd_data, e.u.create2.rd_size, e.u.create2.bus,
               e.u.create2.vendor, e.u.create2.product, e.u.create2.version, e.u.create2.country);
        break;
    case UHID_DESTROY:
        destroy(d);
        break;
    case UHID_INPUT2:
        input(d, e.u.input2.data, e.u.input2.size);
        break;
    case UHID_INPUT:
        input(d, e.u.input.data, e.u.input.size);
        break;
    case UHID_GET_REPORT_REPLY:
        reply(d, e.u.get_report_reply.id, e.u.get_report_reply.err, e.u.get_report_reply.data, e.u.get_report_reply.size);
        break;
    case UHID_SET_REPORT_REPLY:
        reply(d, e.u.set_report_reply.id, e.u.set_report_reply.err, NULL, 0);
        break;
    default:
        fprintf(stderr, "uhid-vhci: event %u is not handled\n", e.type);
    }
    return true;
}

static void text(struct device *d, uint32_t number, const char *s, int most)
{
    uint8_t out[254] = { 0, USB_DT_STRING };
    int n = 2;
    for (; *s && n + 2 <= (int)sizeof out; s++, n += 2)
        out[n] = (uint8_t)*s;
    out[0] = (uint8_t)n;
    answer(d, number, 0, out, n < most ? n : most, true);
}

/* Asks the program about a report and keeps the transfer open for its answer. */
static void ask(struct device *d, uint32_t number, const uint8_t *setup, const uint8_t *data, int length, bool in)
{
    static const uint8_t kinds[4] = { UHID_FEATURE_REPORT, UHID_INPUT_REPORT, UHID_OUTPUT_REPORT, UHID_FEATURE_REPORT };
    struct uhid_event e;
    if (d->asked_count == MAX_ASKED || length > UHID_DATA_MAX - 1) {
        answer(d, number, -EPIPE, NULL, 0, in);
        return;
    }
    memset(&e, 0, sizeof e);
    d->asked[d->asked_count].id = ++d->last_id;
    d->asked[d->asked_count].number = number;
    d->asked[d->asked_count].length = length;
    d->asked[d->asked_count].report = setup[2];
    d->asked[d->asked_count++].in = in;
    if (in) {
        e.type = UHID_GET_REPORT;
        e.u.get_report.id = d->last_id;
        e.u.get_report.rnum = setup[2];
        e.u.get_report.rtype = kinds[setup[3] & 3];
    } else {
        int at = setup[2] ? 0 : 1;
        e.type = UHID_SET_REPORT;
        e.u.set_report.id = d->last_id;
        e.u.set_report.rnum = setup[2];
        e.u.set_report.rtype = kinds[setup[3] & 3];
        e.u.set_report.size = (uint16_t)(length + at);
        memcpy(e.u.set_report.data + at, data, (size_t)length);
    }
    tell(d, &e);
}

static void control(struct device *d, uint32_t number, const uint8_t *setup, const uint8_t *data, int length, bool in)
{
    int most = setup[6] | setup[7] << 8;
    const void *give = NULL;
    int size = 0;
    if ((setup[0] & USB_TYPE_MASK) == USB_TYPE_CLASS && (setup[1] == 0x01 || setup[1] == 0x09)) {
        ask(d, number, setup, data, in ? most : length, in);
        return;
    }
    if (setup[1] == USB_REQ_GET_DESCRIPTOR && in) {
        if (setup[3] == USB_DT_DEVICE) {
            give = d->descriptor;
            size = sizeof d->descriptor;
        } else if (setup[3] == USB_DT_CONFIG) {
            give = d->configuration;
            size = sizeof d->configuration;
        } else if (setup[3] == USB_DT_STRING && !setup[2]) {
            give = "\4\3\x09\4";
            size = 4;
        } else if (setup[3] == USB_DT_STRING && setup[2] <= 2) {
            text(d, number, setup[2] == 1 ? d->name : d->serial, most);
            return;
        } else if (setup[3] == 0x21) {
            give = d->configuration + 18;
            size = 9;
        } else if (setup[3] == 0x22) {
            give = d->report;
            size = (int)d->report_size;
        }
        answer(d, number, give ? 0 : -EPIPE, give, size < most ? size : most, true);
        if (setup[3] == 0x22 && !d->started) {
            d->started = true;
            tell_type(d, UHID_START);
        }
    } else if (setup[1] == USB_REQ_GET_STATUS && in) {
        answer(d, number, 0, "\0\0", 2, true);
    } else {
        answer(d, number, in ? -EPIPE : 0, NULL, in ? 0 : length, in);
    }
}

static void output(struct device *d, const uint8_t *data, int length)
{
    struct uhid_event e;
    int at = d->flags & UHID_DEV_NUMBERED_OUTPUT_REPORTS ? 0 : 1;
    memset(&e, 0, sizeof e);
    e.type = UHID_OUTPUT;
    e.u.output.size = (uint16_t)(length + at);
    e.u.output.rtype = UHID_OUTPUT_REPORT;
    memcpy(e.u.output.data + at, data, (size_t)length);
    tell(d, &e);
}

/* A turn of the OUT endpoint: the oldest report that waits is taken. */
static void turn(struct device *d)
{
    uint64_t times;
    if (read(d->turns, &times, sizeof times) < 0 || !d->waiting_count)
        return;
    output(d, d->waiting[0].data, d->waiting[0].length);
    answer(d, d->waiting[0].number, 0, NULL, d->waiting[0].length, false);
    memmove(d->waiting, d->waiting + 1, (size_t)--d->waiting_count * sizeof *d->waiting);
}

/* usbhid has ended its reads. */
static void closed(struct device *d)
{
    d->open = false;
    d->input_count = 0;
    tell_type(d, UHID_CLOSE);
}

/* The host controller takes a transfer back. A read taken back is usbhid's
   close, since it keeps one read out while the device is open. So is a read
   taken back while its answer is on the way, with no new one after it. */
static void unlink_transfer(struct device *d, uint32_t request, uint32_t number)
{
    struct header h = { .command = htobe32(4), .number = htobe32(request) };
    if (d->open && !d->read_count && number == d->last_read)
        closed(d);
    for (int i = 0; i < d->read_count; i++)
        if (d->reads[i].number == number) {
            memmove(d->reads + i, d->reads + i + 1, (size_t)(--d->read_count - i) * sizeof *d->reads);
            h.unlink_status = htobe32((uint32_t)-ECONNRESET);
            if (!d->read_count)
                closed(d);
            break;
        }
    for (int i = 0; i < d->asked_count; i++)
        if (d->asked[i].number == number) {
            memmove(d->asked + i, d->asked + i + 1, (size_t)(--d->asked_count - i) * sizeof *d->asked);
            h.unlink_status = htobe32((uint32_t)-ECONNRESET);
            break;
        }
    for (int i = 0; i < d->waiting_count; i++)
        if (d->waiting[i].number == number) {
            memmove(d->waiting + i, d->waiting + i + 1, (size_t)(--d->waiting_count - i) * sizeof *d->waiting);
            h.unlink_status = htobe32((uint32_t)-ECONNRESET);
            break;
        }
    if (send(d->host, &h, sizeof h, MSG_NOSIGNAL) < 0)
        perror("uhid-vhci: the host controller");
}

/* One request of the host controller. False when it is gone. */
static bool from_host(struct device *d)
{
    struct header h;
    uint8_t data[UHID_DATA_MAX];
    if (!all_of(d->host, &h, sizeof h))
        return false;
    uint32_t number = be32toh(h.number);
    bool in = h.in != 0;
    if (be32toh(h.command) != 1) {
        unlink_transfer(d, number, be32toh(h.unlinked));
        return true;
    }
    int length = (int)be32toh(h.submit.length), endpoint = (int)be32toh(h.endpoint);
    if (!in && (length > (int)sizeof data - 1 || !all_of(d->host, data, (size_t)length)))
        return false;
    if (!endpoint) {
        control(d, number, h.submit.setup, data, length, in);
    } else if (in) {
        if (d->read_count == MAX_READS) {
            answer(d, number, -EPIPE, NULL, 0, true);
            return true;
        }
        d->reads[d->read_count].number = number;
        d->reads[d->read_count++].length = length;
        if (!d->open) {
            d->open = true;
            tell_type(d, UHID_OPEN);
        }
        feed(d);
    } else if (d->turns < 0) {
        output(d, data, length);
        answer(d, number, 0, NULL, length, false);
    } else if (d->waiting_count == MAX_WAITING) {
        answer(d, number, -EPIPE, NULL, 0, false);
    } else {
        d->waiting[d->waiting_count].number = number;
        d->waiting[d->waiting_count].length = length;
        memcpy(d->waiting[d->waiting_count++].data, data, (size_t)length);
    }
    return true;
}

static void *serve(void *argument)
{
    struct device *d = argument;
    for (;;) {
        struct pollfd p[3] = { { d->program, POLLIN, 0 }, { d->host, POLLIN, 0 }, { d->turns, POLLIN, 0 } };
        if (poll(p, 3, -1) < 0 && errno != EINTR)
            break;
        if (p[2].revents)
            turn(d);
        if (p[1].revents && !from_host(d))
            destroy(d);
        if (p[0].revents && !from_program(d))
            break;
    }
    destroy(d);
    close(d->program);
    if (d->turns >= 0)
        close(d->turns);
    free(d);
    return NULL;
}

/* One end of the pair, or -1 as open gives it. */
static int open_uhid(int flags)
{
    int pair[2];
    pthread_t thread;
    struct device *d = calloc(1, sizeof *d);
    if (!d || socketpair(AF_UNIX, SOCK_SEQPACKET | SOCK_CLOEXEC, 0, pair)) {
        free(d);
        return -1;
    }
    d->host = d->turns = -1;
    d->program = pair[1];
    const char *every = getenv("UHID_VHCI_TURN_US");
    long us = every ? atol(every) : 0;
    if (us > 0) {
        struct timespec t = { us / 1000000, us % 1000000 * 1000 };
        d->turns = timerfd_create(CLOCK_MONOTONIC, TFD_CLOEXEC);
        timerfd_settime(d->turns, 0, &(struct itimerspec){ t, t }, NULL);
    }
    if (flags & O_NONBLOCK)
        fcntl(pair[0], F_SETFL, O_NONBLOCK);
    if (pthread_create(&thread, NULL, serve, d)) {
        close(pair[0]);
        close(pair[1]);
        if (d->turns >= 0)
            close(d->turns);
        free(d);
        errno = EAGAIN;
        return -1;
    }
    pthread_detach(thread);
    return pair[0];
}

#define OPENS(name)                                                                                                    \
    int name(const char *path, int flags, ...)                                                                        \
    {                                                                                                                  \
        static int (*next)(const char *, int, ...);                                                                    \
        va_list more;                                                                                                  \
        va_start(more, flags);                                                                                         \
        mode_t mode = flags & (O_CREAT | O_TMPFILE) ? va_arg(more, mode_t) : 0;                                        \
        va_end(more);                                                                                                  \
        if (!strcmp(path, "/dev/uhid"))                                                                                \
            return open_uhid(flags);                                                                                   \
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
