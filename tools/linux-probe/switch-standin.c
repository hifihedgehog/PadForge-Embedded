/* A uhid stand-in for a Switch Joy-Con or Pro Controller, for a board with
   none. SDL's Switch driver has to take it as the real pad, so it answers
   the questions that driver asks while it opens one, and it logs every
   output report it gets, with its time, for hd-rumble-read.py.

   Facts used, and where each was read:
   - The Bluetooth report descriptor, 170 bytes, the same for a Joy-Con and a
     Pro Controller: HIDMaestro's profiles joycon-l and switch-pro, the
     second read from a live pad's SDP cache. Output reports 0x01, 0x10,
     0x11 and 0x12 are 49 bytes with their ID. The USB one, 203 bytes, is
     shinyquagsire23's rdesc of a charging grip, which HIDMaestro's
     switch-pro-usb carries too. Its output reports are 64 bytes.
   - The IDs 057E:2006, 2007 and 2009 and the bus, Bluetooth for a Joy-Con
     (SDL usb_ids.h, the kernel's hid-nintendo.c 2801-2825 at c9052a6).
   - A command is output report 0x01: a packet number, 8 bytes of rumble, the
     subcommand at byte 10 and its data from byte 11
     (Nintendo_Switch_Reverse_Engineering bluetooth_hid_notes.md 5-23). Its
     answer is input report 0x21: the pad's state to byte 12, the ack with
     bit 7 set at byte 13, the subcommand at 14 and its data from 15
     (SwitchSubcommandInputPacket_t, SDL_hidapi_switch.c 219-262 and
     ReadSubcommandReply 470-503 at 7bd9f13988).
   - Subcommand 0x02 answers the version, the kind (1 left, 2 right, 3 Pro)
     and the address, 0x10 repeats the address and length it was asked for
     and then the flash's bytes (BReadDeviceInfo 745-777, LoadStickCalibration
     2322-2433). The flash here reads FF everywhere, an erased one, for which
     SDL takes its default calibration (2394-2407 and 2510-2530).
   - Report 0x30 carries the state 60 times a second or more once subcommand
     0x03 asked for it, and in mode 0x3F a pad sends only when a button
     changes (bluetooth_hid_notes.md, input reports 0x3F and 0x30). SDL
     closes a Bluetooth pad in mode 0x30 that sends nothing for 3 s
     (SDL_hidapi_switch.c 4391-4403).
   - On USB the pad answers 80 01, 80 02 and 80 03 with 81 and the same
     byte, the first with its kind and address, and 80 04 with nothing
     (ReadProprietaryReply 505-525, BTrySetupUSB 779-801).

   The address is made up, 02 and zeros and the kind's number, and is never
   printed. Sticks rest at their center and no button is ever pressed.

   Usage: switch-standin left|right|pro|pro-usb SECONDS LOGFILE [NUMBER]
   (needs write access to /dev/uhid). NUMBER is the address's last byte, the
   kind's own unless given. Each output report is one line of the log: the
   time of day, the milliseconds since the first line, OUT, the length and
   the first 12 bytes in hex. SIGINT or SIGTERM ends it early, which takes
   the pad away as a lost link does. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/input.h>
#include <linux/uhid.h>
#include <poll.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

static const uint8_t bt_descriptor[] = {
    0x05, 0x01, 0x09, 0x05, 0xa1, 0x01, 0x06, 0x01, 0xff, 0x85, 0x21, 0x09, 0x21, 0x75, 0x08, 0x95, 0x30, 0x81, 0x02,
    0x85, 0x30, 0x09, 0x30, 0x75, 0x08, 0x95, 0x30, 0x81, 0x02, 0x85, 0x31, 0x09, 0x31, 0x75, 0x08, 0x96, 0x69, 0x01,
    0x81, 0x02, 0x85, 0x32, 0x09, 0x32, 0x75, 0x08, 0x96, 0x69, 0x01, 0x81, 0x02, 0x85, 0x33, 0x09, 0x33, 0x75, 0x08,
    0x96, 0x69, 0x01, 0x81, 0x02, 0x85, 0x3f, 0x05, 0x09, 0x19, 0x01, 0x29, 0x10, 0x15, 0x00, 0x25, 0x01, 0x75, 0x01,
    0x95, 0x10, 0x81, 0x02, 0x05, 0x01, 0x09, 0x39, 0x15, 0x00, 0x25, 0x07, 0x75, 0x04, 0x95, 0x01, 0x81, 0x42, 0x05,
    0x09, 0x75, 0x04, 0x95, 0x01, 0x81, 0x01, 0x05, 0x01, 0x09, 0x30, 0x09, 0x31, 0x09, 0x33, 0x09, 0x34, 0x16, 0x00,
    0x00, 0x27, 0xff, 0xff, 0x00, 0x00, 0x75, 0x10, 0x95, 0x04, 0x81, 0x02, 0x06, 0x01, 0xff, 0x85, 0x01, 0x09, 0x01,
    0x75, 0x08, 0x95, 0x30, 0x91, 0x02, 0x85, 0x10, 0x09, 0x10, 0x75, 0x08, 0x95, 0x30, 0x91, 0x02, 0x85, 0x11, 0x09,
    0x11, 0x75, 0x08, 0x95, 0x30, 0x91, 0x02, 0x85, 0x12, 0x09, 0x12, 0x75, 0x08, 0x95, 0x30, 0x91, 0x02, 0xc0,
};

static const uint8_t usb_descriptor[] = {
    0x05, 0x01, 0x15, 0x00, 0x09, 0x04, 0xa1, 0x01, 0x85, 0x30, 0x05, 0x01, 0x05, 0x09, 0x19, 0x01, 0x29, 0x0a, 0x15,
    0x00, 0x25, 0x01, 0x75, 0x01, 0x95, 0x0a, 0x55, 0x00, 0x65, 0x00, 0x81, 0x02, 0x05, 0x09, 0x19, 0x0b, 0x29, 0x0e,
    0x15, 0x00, 0x25, 0x01, 0x75, 0x01, 0x95, 0x04, 0x81, 0x02, 0x75, 0x01, 0x95, 0x02, 0x81, 0x03, 0x0b, 0x01, 0x00,
    0x01, 0x00, 0xa1, 0x00, 0x0b, 0x30, 0x00, 0x01, 0x00, 0x0b, 0x31, 0x00, 0x01, 0x00, 0x0b, 0x32, 0x00, 0x01, 0x00,
    0x0b, 0x35, 0x00, 0x01, 0x00, 0x15, 0x00, 0x27, 0xff, 0xff, 0x00, 0x00, 0x75, 0x10, 0x95, 0x04, 0x81, 0x02, 0xc0,
    0x0b, 0x39, 0x00, 0x01, 0x00, 0x15, 0x00, 0x25, 0x07, 0x35, 0x00, 0x46, 0x3b, 0x01, 0x65, 0x14, 0x75, 0x04, 0x95,
    0x01, 0x81, 0x02, 0x05, 0x09, 0x19, 0x0f, 0x29, 0x12, 0x15, 0x00, 0x25, 0x01, 0x75, 0x01, 0x95, 0x04, 0x81, 0x02,
    0x75, 0x08, 0x95, 0x34, 0x81, 0x03, 0x06, 0x00, 0xff, 0x85, 0x21, 0x09, 0x01, 0x75, 0x08, 0x95, 0x3f, 0x81, 0x03,
    0x85, 0x81, 0x09, 0x02, 0x75, 0x08, 0x95, 0x3f, 0x81, 0x03, 0x85, 0x01, 0x09, 0x03, 0x75, 0x08, 0x95, 0x3f, 0x91,
    0x83, 0x85, 0x10, 0x09, 0x04, 0x75, 0x08, 0x95, 0x3f, 0x91, 0x83, 0x85, 0x80, 0x09, 0x05, 0x75, 0x08, 0x95, 0x3f,
    0x91, 0x83, 0x85, 0x82, 0x09, 0x06, 0x75, 0x08, 0x95, 0x3f, 0x91, 0x83, 0xc0,
};

_Static_assert(sizeof bt_descriptor == 170, "the Bluetooth descriptor");
_Static_assert(sizeof usb_descriptor == 203, "the USB descriptor");

static const struct kind
{
    const char *word, *name;
    uint16_t product;
    uint8_t type; /* the kind subcommand 0x02 answers */
    int usb;
} kinds[] = {
    { "left", "Joy-Con (L)", 0x2006, 1, 0 },
    { "right", "Joy-Con (R)", 0x2007, 2, 0 },
    { "pro", "Pro Controller", 0x2009, 3, 0 },
    { "pro-usb", "Nintendo Co., Ltd. Pro Controller", 0x2009, 3, 1 },
};

#define SEND_MS 15

static volatile sig_atomic_t stop;
static int uhid = -1;
static FILE *out;
static const struct kind *me;
static uint8_t address[6] = { 0x02 };
static uint8_t mode, timer;

static void on_signal(int n)
{
    (void)n;
    stop = 1;
}

static double now_ms(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1000.0 + t.tv_nsec / 1e6;
}

/* One line of the log, its first field the time of day. */
static void say(const char *what)
{
    static double first = -1;
    double at = now_ms();
    if (first < 0)
        first = at;
    struct timespec t;
    struct tm day;
    clock_gettime(CLOCK_REALTIME, &t);
    localtime_r(&t.tv_sec, &day);
    fprintf(out, "%02d:%02d:%02d.%03ld %.2f %s\n", day.tm_hour, day.tm_min, day.tm_sec, t.tv_nsec / 1000000, at - first,
            what);
    fflush(out);
}

static int send_event(const struct uhid_event *ev)
{
    return write(uhid, ev, sizeof *ev) == (ssize_t)sizeof *ev ? 0 : -1;
}

/* The state every full report begins with: a counter, the battery full and
   no cable, no button, and both sticks at 0x800, their center. */
static void state(uint8_t *r, uint8_t id)
{
    r[0] = id;
    r[1] = timer++;
    r[2] = 0x8e;
    r[7] = r[10] = 0x08;
    r[8] = r[11] = 0x80;
}

static void send_input(const uint8_t *r, size_t bytes)
{
    struct uhid_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_INPUT2;
    ev.u.input2.size = (uint16_t)bytes;
    memcpy(ev.u.input2.data, r, bytes);
    send_event(&ev);
}

static void answer(const uint8_t *r, size_t n)
{
    uint8_t in[64] = { 0 };
    size_t bytes = me->usb ? 64 : 49;
    if (me->usb && r[0] == 0x80 && n > 1) {
        if (r[1] < 1 || r[1] > 3)
            return;
        in[0] = 0x81;
        in[1] = r[1];
        if (r[1] == 1) {
            in[3] = me->type;
            for (int i = 0; i < 6; i++)
                in[4 + i] = address[5 - i];
        }
        send_input(in, bytes);
        return;
    }
    if (r[0] != 0x01 || n < 11)
        return;
    uint8_t sub = r[10];
    state(in, 0x21);
    in[13] = 0x80;
    in[14] = sub;
    if (sub == 0x02) {
        in[13] = 0x82;
        in[15] = 0x04;
        in[16] = 0x33;
        in[17] = me->type;
        in[18] = 0x02;
        memcpy(in + 19, address, 6);
        in[25] = 0x01;
        in[26] = 0x01;
    } else if (sub == 0x03 && n > 11) {
        mode = r[11];
    } else if (sub == 0x10 && n > 15) {
        uint8_t length = r[15] > 29 ? 29 : r[15];
        in[13] = 0x90;
        memcpy(in + 15, r + 11, 5);
        memset(in + 20, 0xff, length);
    }
    send_input(in, bytes);
}

static void output(const uint8_t *r, size_t n, const char *how)
{
    char line[128];
    int at = snprintf(line, sizeof line, "%s %zu", how, n);
    for (size_t i = 0; i < n && i < 12; i++)
        at += snprintf(line + at, sizeof line - (size_t)at, " %02x", r[i]);
    say(line);
    if (n)
        answer(r, n);
}

int main(int argc, char **argv)
{
    for (size_t i = 0; argc > 3 && i < sizeof kinds / sizeof kinds[0]; i++)
        if (!strcmp(argv[1], kinds[i].word))
            me = &kinds[i];
    if (!me) {
        fprintf(stderr, "usage: %s left|right|pro|pro-usb SECONDS LOGFILE [NUMBER]\n", argv[0]);
        return 2;
    }
    double end = now_ms() + atof(argv[2]) * 1000;
    address[5] = argc > 4 ? (uint8_t)atoi(argv[4]) : (uint8_t)(me - kinds + 1);
    mode = me->usb ? 0x30 : 0x3f;
    out = fopen(argv[3], "w");
    uhid = open("/dev/uhid", O_RDWR | O_CLOEXEC);
    if (!out || uhid < 0) {
        fprintf(stderr, "cannot open %s: %s\n", out ? "/dev/uhid" : argv[3], strerror(errno));
        return 1;
    }
    signal(SIGINT, on_signal);
    signal(SIGTERM, on_signal);

    struct uhid_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_CREATE2;
    struct uhid_create2_req *c = &ev.u.create2;
    snprintf((char *)c->name, sizeof c->name, "%s", me->name);
    snprintf((char *)c->uniq, sizeof c->uniq, "%02x:%02x:%02x:%02x:%02x:%02x", address[0], address[1], address[2],
             address[3], address[4], address[5]);
    c->bus = me->usb ? BUS_USB : BUS_BLUETOOTH;
    c->vendor = 0x057e;
    c->product = me->product;
    c->rd_size = me->usb ? sizeof usb_descriptor : sizeof bt_descriptor;
    memcpy(c->rd_data, me->usb ? usb_descriptor : bt_descriptor, c->rd_size);
    if (send_event(&ev) != 0) {
        fprintf(stderr, "UHID_CREATE2: %s\n", strerror(errno));
        return 1;
    }
    say("CREATED");

    double next = now_ms();
    int started = 0;
    while (!stop && now_ms() < end) {
        double wait = next - now_ms();
        struct pollfd p = { .fd = uhid, .events = POLLIN };
        int ready = poll(&p, 1, wait > 0 ? (int)wait + 1 : 0);
        if (ready > 0 && (p.revents & POLLIN) && read(uhid, &ev, sizeof ev) > 0) {
            struct uhid_event back;
            switch (ev.type) {
            case UHID_START:
                started = 1;
                say("START");
                break;
            case UHID_STOP:
                started = 0;
                say("STOP");
                break;
            case UHID_OPEN:
                say("OPEN");
                break;
            case UHID_CLOSE:
                say("CLOSE");
                break;
            case UHID_OUTPUT:
                output(ev.u.output.data, ev.u.output.size, "OUT");
                break;
            case UHID_SET_REPORT:
                memset(&back, 0, sizeof back);
                back.type = UHID_SET_REPORT_REPLY;
                back.u.set_report_reply.id = ev.u.set_report.id;
                send_event(&back);
                output(ev.u.set_report.data, ev.u.set_report.size, "SET");
                break;
            case UHID_GET_REPORT:
                memset(&back, 0, sizeof back);
                back.type = UHID_GET_REPORT_REPLY;
                back.u.get_report_reply.id = ev.u.get_report.id;
                back.u.get_report_reply.err = EIO;
                send_event(&back);
                say("GET");
                break;
            default:
                break;
            }
        }
        double at = now_ms();
        if (at >= next) {
            next = at - next > 100 ? at + SEND_MS : next + SEND_MS;
            if (started && mode != 0x3f) {
                uint8_t in[64] = { 0 };
                state(in, 0x30);
                send_input(in, me->usb ? 64 : 49);
            }
        }
    }
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_DESTROY;
    say("GONE");
    send_event(&ev);
    fclose(out);
    return 0;
}
