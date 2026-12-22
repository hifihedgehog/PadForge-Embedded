/* konami-board.c's two boards for a computer with no USB device controller,
   and for two boards at once, since dummy_hcd has one controller to spare on
   the box. The kernel's USB/IP host controller connects them (vhci_hcd,
   drivers/usb/usbip): this program hands it one end of a socket pair and
   answers its requests on the other (Documentation/usb/usbip_protocol.rst).

   The descriptors, the answers and the lines on standard input are
   konami-board.c's, so konami-test runs against either under the name
   konami-board. Usage: konami-board PRODUCT [IGNORED [mute]].

   Run as root with vhci-hcd loaded. The program ends when its input does,
   and the board disconnects. */
#include <endian.h>
#include <errno.h>
#include <linux/usb/ch9.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#define VHCI "/sys/devices/platform/vhci_hcd.0/"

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
    uint32_t number;
    int endpoint, length;
    bool in;
    uint8_t data[64];
};

static int host;
static bool p4io, mute, hold, split, chunks;
static uint8_t report[16];
static struct transfer waiting[64];
static struct
{
    int length;
    uint8_t data[64];
} replies[64];
static int waits, answers, chunk;
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;

static uint8_t device[USB_DT_DEVICE_SIZE] = { USB_DT_DEVICE_SIZE, USB_DT_DEVICE, 0x10, 0x01, 0, 0, 0, 64,
                                              0xCF, 0x1C, 0, 0x80, 0, 1, 0, 0, 0, 1 };
static uint8_t configuration[39] = {
    9, USB_DT_CONFIG, 39, 0, 1, 1, 0, 0xC0, 50,
    9, USB_DT_INTERFACE, 0, 0, 3, 0xFF, 0, 0, 0,
    7, USB_DT_ENDPOINT, 0x02, USB_ENDPOINT_XFER_BULK, 64, 0, 0,
    7, USB_DT_ENDPOINT, 0x81, USB_ENDPOINT_XFER_BULK, 64, 0, 0,
    7, USB_DT_ENDPOINT, 0x83, USB_ENDPOINT_XFER_INT, 16, 0, 1,
};

static void all_of(void *data, size_t length)
{
    for (size_t at = 0; at < length;) {
        ssize_t n = read(host, (uint8_t *)data + at, length - at);
        if (n <= 0)
            exit(0);
        at += (size_t)n;
    }
}

static void answer(uint32_t number, int status, const void *data, int length, bool in)
{
    uint8_t message[48 + 256];
    struct header h = { .command = htobe32(3), .number = htobe32(number) };
    h.result.status = htobe32((uint32_t)status);
    h.result.length = htobe32((uint32_t)length);
    memcpy(message, &h, 48);
    if (in && length)
        memcpy(message + 48, data, (size_t)length);
    if (write(host, message, 48 + (size_t)(in ? length : 0)) < 0)
        exit(0);
}

static void reply(const uint8_t *data, int length)
{
    for (int at = 0, n; at < length; at += n) {
        n = split ? 1 : length;
        memcpy(replies[answers].data, data + at, (size_t)n);
        replies[answers++].length = n;
    }
}

/* The commands, as konami-board.c answers them. */
static void take(const uint8_t *c, int n)
{
    static const uint8_t version[7] = { 0x47, 0x33, 0x32, 0x00, 0x02, 0x02, 0x06 };
    static const uint8_t info[12] = { 0x00, 0x00, 0x00, 0x0B, 0x00, 0x01, 0x01, 0x02, 0x42, 0x4D, 0x50, 0x55 };
    uint8_t r[48] = { 0xAA };
    if (mute)
        return;
    if (p4io && n == 4) {
        r[1] = c[1];
        r[2] = c[2];
        r[3] = c[1] ? 44 : 0;
        memcpy(r + 4, info, sizeof info);
        memcpy(r + 16, "Jun 12 2013", 11);
        memcpy(r + 32, "19:24:19", 8);
        reply(r, c[1] ? 48 : 4);
    } else if (!p4io && n >= 4) {
        r[1] = c[3] == 0x01 ? 9 : 3;
        r[2] = c[2];
        r[3] = c[3];
        r[4] = c[3] == 0x05 ? c[4] : 0;
        if (c[3] == 0x01)
            memcpy(r + 4, version, sizeof version);
        reply(r, r[1] + 2);
    }
}

/* Ends what can end. REPORTS is true once a millisecond, for one report. */
static void serve(bool reports)
{
    for (int i = 0; i < waits; i++) {
        struct transfer t = waiting[i];
        if (!t.in) {
            if (hold)
                continue;
            take(t.data, t.length);
            answer(t.number, 0, NULL, t.length, false);
        } else if (t.endpoint == 3) {
            if (!reports)
                continue;
            reports = false;
            int n = p4io ? 16 : chunks ? 4 : 12;
            answer(t.number, 0, report + (n == 4 ? 4 * chunk : 0), n, true);
            chunk = n == 4 ? (chunk + 1) % 3 : 0;
        } else {
            if (!answers)
                continue;
            answer(t.number, 0, replies[0].data, replies[0].length, true);
            memmove(replies, replies + 1, (size_t)--answers * sizeof *replies);
        }
        memmove(waiting + i, waiting + i + 1, (size_t)(--waits - i) * sizeof *waiting);
        i--;
    }
}

static void control(uint32_t number, const uint8_t *setup, bool in)
{
    int most = setup[6] | setup[7] << 8;
    if (setup[1] == USB_REQ_GET_DESCRIPTOR && setup[3] == USB_DT_DEVICE)
        answer(number, 0, device, most < 18 ? most : 18, in);
    else if (setup[1] == USB_REQ_GET_DESCRIPTOR && setup[3] == USB_DT_CONFIG)
        answer(number, 0, configuration, most < 39 ? most : 39, in);
    else if (setup[1] == USB_REQ_GET_STATUS)
        answer(number, 0, "\1\0", 2, in);
    else if (setup[1] == USB_REQ_GET_DESCRIPTOR)
        answer(number, -EPIPE, NULL, 0, in);
    else
        answer(number, 0, NULL, 0, in);
}

static void *send_reports(void *unused)
{
    (void)unused;
    for (;;) {
        usleep(1000);
        pthread_mutex_lock(&lock);
        serve(true);
        pthread_mutex_unlock(&lock);
    }
    return NULL;
}

static void *take_lines(void *unused)
{
    static const struct
    {
        const char *word;
        bool *flag;
    } flags[] = { { "mute ", &mute }, { "hold ", &hold }, { "split ", &split }, { "chunks ", &chunks } };
    char line[1024];
    (void)unused;
    while (fgets(line, sizeof line, stdin)) {
        pthread_mutex_lock(&lock);
        for (size_t i = 0; i < sizeof flags / sizeof *flags; i++)
            if (!strncmp(line, flags[i].word, strlen(flags[i].word)))
                (*flags[i].flag) = atoi(line + strlen(flags[i].word));
        if (!strncmp(line, "set ", 4)) {
            char *rest = line + 4, *end;
            for (size_t at = 0; at < sizeof report; rest = end) {
                unsigned long value = strtoul(rest, &end, 16);
                if (end == rest)
                    break;
                report[at++] = (uint8_t)value;
            }
        }
        pthread_mutex_unlock(&lock);
    }
    exit(0);
}

/* The first free port of the full-speed hub takes the board. */
static void attach(void)
{
    int pair[2], port, state, free_port = -1;
    char line[128];
    FILE *status = fopen(VHCI "status", "r"), *file = fopen(VHCI "attach", "w");
    if (!status || !file || socketpair(AF_UNIX, SOCK_STREAM, 0, pair)) {
        perror("vhci_hcd");
        exit(1);
    }
    while (free_port < 0 && fgets(line, sizeof line, status))
        if (sscanf(line, "hs %d %d", &port, &state) == 2 && state == 4)
            free_port = port;
    fclose(status);
    fprintf(file, "%d %d %d %d", free_port, pair[1], 0x10001 + free_port, USB_SPEED_FULL);
    if (free_port < 0 || fclose(file)) {
        perror("attach");
        exit(1);
    }
    close(pair[1]);
    host = pair[0];
}

int main(int argc, char **argv)
{
    pthread_t threads[2];
    setvbuf(stdout, NULL, _IOLBF, 0);
    p4io = argc > 1 && !strcmp(argv[1], "8010");
    mute = argc > 3 && !strcmp(argv[3], "mute");
    device[10] = p4io ? 0x10 : 0x08;
    if (p4io) {
        configuration[20] = 0x01;
        configuration[27] = 0x82;
    } else {
        memset(report, 0xFF, sizeof report);
        report[0] = 0x80;
    }
    attach();
    if (pthread_create(&threads[0], NULL, send_reports, NULL) || pthread_create(&threads[1], NULL, take_lines, NULL))
        return 1;
    for (;;) {
        struct header h;
        struct transfer t = { 0 };
        all_of(&h, sizeof h);
        t.number = be32toh(h.number);
        t.endpoint = (int)be32toh(h.endpoint);
        t.in = h.in != 0;
        pthread_mutex_lock(&lock);
        if (be32toh(h.command) == 1) {
            t.length = (int)be32toh(h.submit.length);
            if (!t.in && t.length > (int)sizeof t.data)
                return 1;
            if (!t.in && t.length)
                all_of(t.data, (size_t)t.length);
            if (!t.endpoint)
                control(t.number, h.submit.setup, t.in);
            else if (waits < 64)
                waiting[waits++] = t;
        } else {
            struct header r = { .command = htobe32(4), .number = h.number };
            for (int i = 0; i < waits; i++)
                if (waiting[i].number == be32toh(h.unlinked)) {
                    memmove(waiting + i, waiting + i + 1, (size_t)(--waits - i) * sizeof *waiting);
                    r.unlink_status = htobe32((uint32_t)-ECONNRESET);
                    break;
                }
            if (write(host, &r, sizeof r) < 0)
                return 0;
        }
        serve(false);
        pthread_mutex_unlock(&lock);
    }
}
