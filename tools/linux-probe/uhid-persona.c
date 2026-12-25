/* A uhid copy of one controller, made from a persona file that persona.py
   (tools/usb-gadget) compiled from HIDMaestro's profile data, so a board can
   read that controller through the kernel's own HID drivers with nothing
   plugged in. The program holds no controller bytes of its own: the report
   descriptor, the feature answers and the idle input report come from the
   file, as they do for persona.c, which serves the same file to a USB host.

   The device is made with UHID_CREATE2 (include/uapi/linux/uhid.h) on the
   USB bus, or on the Bluetooth bus where the file has a "bus bluetooth"
   line, with the vendor and product of the file's device descriptor. Its
   version and country code are the HID descriptor's bcdHID and
   bCountryCode, and its name is the manufacturer string, a space and the
   product string, which is what usbhid gives a USB HID device
   (usbhid_probe and usbhid_parse in drivers/hid/usbhid/hid-core.c, where
   the parse step replaces the probe's bcdDevice with bcdHID). The kernel
   then binds the driver that claims those IDs, as for the real controller.

   Feature reads (UHID_GET_REPORT) are answered from the file's feature
   lines. uhid passes no length, so the answer is the entry's full data and
   the kernel keeps as much as the reader asked for (uhid_hid_get_report in
   drivers/hid/uhid.c). FeatureStubTable answers a list of sizes with the
   largest that fits the request, and the answer's bytes are the same, so
   only its refusal of a request shorter than the entry is not kept here. A
   report with no answer in the file gets an error, as a stall would. A read
   of the input report gets the current one. Writes (UHID_SET_REPORT) are
   taken.

   The input report goes to the kernel once each period of the input
   endpoint's bInterval, at the speed the file names (USB 2.0, 9.6.6), and
   only while the device is open, since usbhid polls a device only while it
   is open (usbhid_open). The file's counters are applied before each send,
   as persona.c applies them: the rolling byte, the sensor clock in its ticks
   since the first report, and the report counter.

   A reply line answers an output report: "reply N" and then hex bytes,
   the first N of them a prefix and the rest an input report. Each output
   report that begins with a reply's prefix, byte 0 included, which uhid
   passes as the writer gave it (uhid_hid_output_raw in drivers/hid/uhid.c),
   is answered with that reply's input report at once, the first matching
   line winning. A pad that answers its commands on its input endpoint,
   such as a Flydigi Apex 6 Pro on its receiver, is made this way.

   It prints the kernel's events: START with its flags, OPEN, CLOSE and STOP,
   each feature read with its report ID and the length answered, each write
   with its ID and length, and for each output report the bytes that changed
   since the last report with the same ID (every nonzero byte the first
   time), as offset=value pairs in hex, and REPLY with the reply line's
   number for each answer sent. Feature data and replies are never
   printed, since a feature answer can carry a device address. A "log whole"
   line prints each write as persona.c prints it instead, whole and with the
   boot clock's time, so a stream of reports can be read back: "out" for an
   output report and "set 03" or "set 02" for a feature or output report
   sent by SET_REPORT, byte 0 as uhid passes it.

   Usage: uhid-persona FILE SECONDS [pulse OFFSET MASK [HALVES] | stroke OFFSET]
   (needs write access to /dev/uhid). With pulse, MASK's bits in the input
   report's byte at OFFSET are set for half a second and cleared for half a
   second, over and over, from the first report on. HALVES makes the round
   that many half seconds long, the first of them set. With stroke, the four
   bytes from OFFSET carry one finger on a DualSense's touchpad, as SDL reads
   touch 1 of its USB report (SDL_hidapi_ps5.c 124-125 and 1424-1427 at
   7bd9f13988, one place on for the report ID): a byte whose bit 7 is clear
   while the finger is down and whose low bits count the touches, then X and
   Y in 12 bits each. Every 1.5 s from the first report on, the finger comes
   down at 20 percent of the pad's 1920 by 1070 (1418-1419) and moves in a
   straight line to 80 percent over 0.6 s, then lifts. SIGINT or SIGTERM
   ends it early. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/uhid.h>
#include <poll.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

#define MAX_FEATURES 64
#define MAX_REPORT 1024
#define MAX_COUNTERS 8
#define MAX_REPLIES 32

struct blob {
    uint8_t *b;
    size_t n;
};

struct feature {
    int id, size;
    uint8_t data[256];
};

struct reply {
    size_t match, size;
    uint8_t prefix[MAX_REPORT], report[MAX_REPORT];
};

enum counter_kind { ROLLING, CLOCK, COUNT, SPLIT12 };

struct counter {
    enum counter_kind kind;
    int off, width;
    unsigned long long ticks, initial;
};

/* The persona, as loaded from the file. */
static struct blob device, cfg_fs, cfg_hs, hid_class, report_desc;
static struct blob strings[256];
static int speed_high, numbered;
static struct feature features[MAX_FEATURES];
static int nfeatures;
static int in_addr = -1, in_rid = -1; /* in_rid -1: no report IDs */
static uint8_t report[MAX_REPORT];
static size_t report_len;
static struct counter counters[MAX_COUNTERS];
static int ncounters;
static struct reply replies[MAX_REPLIES];
static int nreplies;
static int log_whole, bus = BUS_USB;

/* The device as it runs. */
static int fd = -1;
static volatile sig_atomic_t stop;
static unsigned long long seq;
static long long first_report_ns;
static uint8_t last_out[256][MAX_REPORT];
static size_t last_out_len[256];
static unsigned long outputs[256], writes, reads;

static void on_signal(int sig)
{
    (void)sig;
    stop = 1;
}

static void die(const char *what, const char *detail)
{
    fprintf(stderr, "uhid-persona: %s%s%s\n", what, detail ? ": " : "", detail ? detail : "");
    exit(1);
}

static long long now_ns(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1000000000LL + t.tv_nsec;
}

/* ---- loading the persona file, in persona.c's way ---- */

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
        if (!strcmp(key, "speed")) {
            speed_high = !strcmp(rest, "high");
        } else if (!strcmp(key, "device")) {
            device = hex_blob(rest, 18, "device");
            if (device.n != 18 || device.b[0] != 18 || device.b[1] != 1)
                die("the device line is not a device descriptor", NULL);
        } else if (!strcmp(key, "fs-config") || !strcmp(key, "hs-config")) {
            if (key[0] == 'f')
                cfg_fs = hex_blob(rest, 4096, key);
            else
                cfg_hs = hex_blob(rest, 4096, key);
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
            if (text[0] != '@') /* @hostname is a serial number, which the name does not use */
                strings[index] = hex_blob(text, 253, "string");
        } else if (!strcmp(key, "hid") || !strcmp(key, "report") || !strcmp(key, "report-ids")) {
            int n = 0;
            if (sscanf(rest, "%63s%n", a1, &n) != 1)
                die("bad interface line", line);
            const char *tail = rest + n;
            while (*tail == ' ')
                tail++;
            if (number(a1, "interface") != 0)
                die("only interface 0 is made into a device", a1);
            if (key[0] == 'h')
                hid_class = hex_blob(tail, 255, "hid");
            else if (!strcmp(key, "report"))
                report_desc = hex_blob(tail, HID_MAX_DESCRIPTOR_SIZE, "report");
            else
                numbered = !strcmp(tail, "yes");
        } else if (!strcmp(key, "feature")) {
            int n = 0;
            if (nfeatures == MAX_FEATURES || sscanf(rest, "%63s %63s %63s %63s%n", a1, a2, a3, a4, &n) != 4)
                die("bad feature line", line);
            struct feature *e = &features[nfeatures++];
            e->id = (int)number(a1, "feature id");
            e->size = (int)number(a2, "feature size");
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
            if (number(a2, "input interface") != 0)
                die("only interface 0 is made into a device", a2);
            in_rid = strcmp(a3, "none") ? (int)number(a3, "input report ID") : -1;
            struct blob r = hex_blob(rest + n, MAX_REPORT, "input report");
            memcpy(report, r.b, r.n);
            report_len = r.n;
            free(r.b);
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
                c->initial |= (unsigned long long)report[c->off + i] << (8 * i);
        } else if (!strcmp(key, "reply")) {
            int n = 0;
            if (nreplies == MAX_REPLIES || sscanf(rest, "%63s%n", a1, &n) != 1)
                die("bad reply line", line);
            long match = number(a1, "reply prefix length");
            struct blob b = hex_blob(rest + n, 2 * MAX_REPORT, "reply");
            if (match < 1 || match > MAX_REPORT || (size_t)match >= b.n || b.n - (size_t)match > MAX_REPORT)
                die("a reply needs its prefix and then a report", line);
            struct reply *r = &replies[nreplies++];
            r->match = (size_t)match;
            r->size = b.n - (size_t)match;
            memcpy(r->prefix, b.b, r->match);
            memcpy(r->report, b.b + r->match, r->size);
            free(b.b);
        } else if (!strcmp(key, "bus")) {
            if (strcmp(rest, "bluetooth"))
                die("bus takes only bluetooth", rest);
            bus = BUS_BLUETOOTH;
        } else if (!strcmp(key, "log")) {
            if (strcmp(rest, "whole"))
                die("log takes only whole", rest);
            log_whole = 1;
        }
        /* identity, connect, xusb and the msos lines describe the USB side
           only, which a uhid device does not have. */
    }
    free(line);
    fclose(f);
    if (!device.n || !report_desc.n || hid_class.n < 6 || hid_class.b[1] != 0x21 || in_addr < 0 || !report_len)
        die("the file lacks a device, a report descriptor, a HID descriptor or an input line", path);
    if (in_rid >= 0 && report[0] != in_rid)
        die("the input report does not start with its report ID", path);
}

/* The input endpoint's period in nanoseconds: bInterval milliseconds at full
   speed, 2^(bInterval-1) microframes of 125 us at high speed (USB 2.0,
   9.6.6, Table 9-13). */
static long long input_period_ns(void)
{
    const struct blob *c = speed_high && cfg_hs.n ? &cfg_hs : &cfg_fs;
    for (size_t i = 0; i + 1 < c->n && c->b[i] >= 2; i += c->b[i]) {
        if (c->b[i + 1] != 5 || i + 7 > c->n || c->b[i + 2] != in_addr)
            continue;
        int interval = c->b[i + 6];
        if (interval < 1)
            interval = 1;
        if (!speed_high)
            return interval * 1000000LL;
        if (interval > 16)
            interval = 16;
        return (125000LL << (interval - 1));
    }
    die("the configuration has no descriptor for the input endpoint", NULL);
    return 0;
}

/* A string descriptor's UTF-16 as ASCII, '?' for what is not ASCII. */
static void ascii_string(int index, char *out, size_t cap)
{
    const struct blob *s = index > 0 ? &strings[index] : NULL;
    size_t k = 0;
    for (size_t i = 0; s && i + 1 < s->n && k + 1 < cap; i += 2)
        out[k++] = s->b[i + 1] == 0 && s->b[i] >= 0x20 && s->b[i] < 0x7f ? (char)s->b[i] : '?';
    out[k] = 0;
}

/* ---- the device ---- */

static void put_le(uint8_t *p, int width, unsigned long long v)
{
    for (int i = 0; i < width; i++)
        p[i] = (uint8_t)(v >> (8 * i));
}

/* The stroke's finger at MS milliseconds from the first report, written
   into the four bytes at P (see the usage above). */
static void put_stroke(uint8_t *p, long long ms)
{
    uint8_t touch = (uint8_t)((ms / 1500) & 0x7f);
    long long in = ms % 1500;
    if (in >= 600) {
        p[0] = (uint8_t)(0x80 | touch);
        return;
    }
    int x = 384 + (int)(1152 * in / 600), y = 214 + (int)(642 * in / 600);
    p[0] = touch;
    p[1] = (uint8_t)(x & 0xff);
    p[2] = (uint8_t)(((x >> 8) & 0x0f) | ((y & 0x0f) << 4));
    p[3] = (uint8_t)((y >> 4) & 0xff);
}

/* persona.c's apply_counters. */
static void apply_counters(uint8_t *r, long long t)
{
    for (int i = 0; i < ncounters; i++) {
        const struct counter *c = &counters[i];
        uint8_t *p = r + c->off;
        switch (c->kind) {
        case ROLLING:
            put_le(p, c->width, c->initial + seq);
            break;
        case CLOCK:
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

static void send_event(struct uhid_event *ev)
{
    if (write(fd, ev, sizeof *ev) != (ssize_t)sizeof *ev)
        fprintf(stderr, "uhid-persona: write of event %u: %s\n", ev->type, strerror(errno));
}

static const struct feature *feature_for(int id)
{
    for (int i = 0; i < nfeatures; i++)
        if (features[i].id == id)
            return &features[i];
    return NULL;
}

static void answer_get_report(const struct uhid_get_report_req *q, const uint8_t *now)
{
    struct uhid_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_GET_REPORT_REPLY;
    ev.u.get_report_reply.id = q->id;
    const char *kind = q->rtype == UHID_FEATURE_REPORT ? "feature" : q->rtype == UHID_INPUT_REPORT ? "input" : "output";
    if (q->rtype == UHID_FEATURE_REPORT) {
        const struct feature *e = feature_for(numbered ? q->rnum : 0);
        if (e) {
            ev.u.get_report_reply.size = (uint16_t)e->size;
            memcpy(ev.u.get_report_reply.data, e->data, (size_t)e->size);
        }
    } else if (q->rtype == UHID_INPUT_REPORT && (in_rid < 0 ? q->rnum == 0 : q->rnum == in_rid)) {
        ev.u.get_report_reply.size = (uint16_t)report_len;
        memcpy(ev.u.get_report_reply.data, now, report_len);
    }
    if (!ev.u.get_report_reply.size)
        ev.u.get_report_reply.err = EIO;
    reads++;
    printf("GET_REPORT %s 0x%02x %s %u\n", kind, q->rnum, ev.u.get_report_reply.err ? "refused" : "answered",
           ev.u.get_report_reply.size);
    fflush(stdout);
    send_event(&ev);
}

/* Sends the input report of the first reply whose prefix the output report
   begins with. */
static void answer_output(const struct uhid_output_req *o)
{
    for (int i = 0; i < nreplies; i++) {
        const struct reply *r = &replies[i];
        if (o->size < r->match || memcmp(o->data, r->prefix, r->match))
            continue;
        struct uhid_event in;
        memset(&in, 0, sizeof in);
        in.type = UHID_INPUT2;
        in.u.input2.size = (uint16_t)r->size;
        memcpy(in.u.input2.data, r->report, r->size);
        send_event(&in);
        printf("REPLY %d\n", i + 1);
        return;
    }
}

/* One write whole, as persona.c's hexline prints it. */
static void print_whole(const char *what, const uint8_t *b, size_t n)
{
    struct timespec t;
    clock_gettime(CLOCK_BOOTTIME, &t);
    printf("%lld.%06ld %s", (long long)t.tv_sec, t.tv_nsec / 1000, what);
    for (size_t i = 0; i < n; i++)
        printf(" %02x", b[i]);
    printf("\n");
}

static void answer_set_report(const struct uhid_set_report_req *q)
{
    struct uhid_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_SET_REPORT_REPLY;
    ev.u.set_report_reply.id = q->id;
    writes++;
    if (log_whole)
        print_whole(q->rtype == UHID_FEATURE_REPORT ? "set 03" : "set 02", q->data, q->size);
    else
        printf("SET_REPORT %s 0x%02x %u bytes\n", q->rtype == UHID_FEATURE_REPORT ? "feature" : "output", q->rnum, q->size);
    fflush(stdout);
    send_event(&ev);
}

/* An output report's bytes that differ from the last one with its ID. */
static void log_output(const struct uhid_output_req *o, unsigned dev_flags)
{
    size_t n = o->size < MAX_REPORT ? o->size : MAX_REPORT;
    int rid = (dev_flags & UHID_DEV_NUMBERED_OUTPUT_REPORTS) && n ? o->data[0] : 0;
    if (log_whole) {
        outputs[rid]++;
        print_whole("out", o->data, n);
        return;
    }
    uint8_t *last = last_out[rid];
    int first = outputs[rid]++ == 0, any = 0, resized = n != last_out_len[rid];
    char line[8192]; /* room for every byte of a 992-byte screen frame */
    int k = snprintf(line, sizeof line, "OUTPUT 0x%02x %zu bytes%s", rid, n, first ? " first:" : ":");
    for (size_t i = 0; i < n && k < (int)sizeof line - 16; i++) {
        uint8_t was = i < last_out_len[rid] ? last[i] : 0;
        if (first ? o->data[i] != 0 : o->data[i] != was) {
            k += snprintf(line + k, sizeof line - k, " %zu=%02x", i, o->data[i]);
            any = 1;
        }
    }
    memcpy(last, o->data, n);
    last_out_len[rid] = n;
    if (any || first || resized) {
        printf("%s\n", line);
        fflush(stdout);
    }
}

int main(int argc, char **argv)
{
    if (argc < 3)
        die("usage: uhid-persona FILE SECONDS [pulse OFFSET MASK [HALVES] | stroke OFFSET]", NULL);
    int seconds = (int)number(argv[2], "seconds");
    int pulse_off = -1, pulse_mask = 0, pulse_every = 2, stroke_off = -1;
    if ((argc == 6 || argc == 7) && !strcmp(argv[3], "pulse")) {
        pulse_off = (int)number(argv[4], "pulse offset");
        pulse_mask = (int)number(argv[5], "pulse mask");
        if (argc == 7 && (pulse_every = (int)number(argv[6], "pulse halves")) < 2)
            die("a pulse takes 2 half seconds at least", NULL);
    } else if (argc == 5 && !strcmp(argv[3], "stroke")) {
        stroke_off = (int)number(argv[4], "stroke offset");
    } else if (argc != 3) {
        die("usage: uhid-persona FILE SECONDS [pulse OFFSET MASK [HALVES] | stroke OFFSET]", NULL);
    }
    load(argv[1]);
    if (pulse_off >= 0 && (pulse_off < 1 || (size_t)pulse_off >= report_len || pulse_mask < 1 || pulse_mask > 0xff))
        die("the pulse is outside the input report", NULL);
    if (stroke_off >= 0 && (stroke_off < 1 || (size_t)stroke_off + 4 > report_len))
        die("the stroke is outside the input report", NULL);
    long long period = input_period_ns();

    struct uhid_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_CREATE2;
    char manufacturer[128], product[128];
    char *name = (char *)ev.u.create2.name;
    ascii_string(device.b[14], manufacturer, sizeof manufacturer);
    ascii_string(device.b[15], product, sizeof product);
    /* Cut to the name's 128 bytes, as usbhid's strscpy and strlcat cut it. */
    size_t at = 0;
    const char *parts[3] = { manufacturer, manufacturer[0] && product[0] ? " " : "", product };
    for (int p = 0; p < 3; p++)
        for (const char *c = parts[p]; *c && at + 1 < sizeof ev.u.create2.name; c++)
            name[at++] = *c;
    name[at] = 0;
    if (!name[0])
        snprintf((char *)ev.u.create2.name, sizeof ev.u.create2.name, "HID %02x%02x:%02x%02x", device.b[9],
                 device.b[8], device.b[11], device.b[10]);
    snprintf((char *)ev.u.create2.phys, sizeof ev.u.create2.phys, "uhid-persona/input0");
    ev.u.create2.rd_size = (uint16_t)report_desc.n;
    ev.u.create2.bus = (uint16_t)bus;
    ev.u.create2.vendor = device.b[8] | device.b[9] << 8;
    ev.u.create2.product = device.b[10] | device.b[11] << 8;
    ev.u.create2.version = hid_class.b[2] | hid_class.b[3] << 8;
    ev.u.create2.country = hid_class.b[4];
    memcpy(ev.u.create2.rd_data, report_desc.b, report_desc.n);

    fd = open("/dev/uhid", O_RDWR | O_CLOEXEC);
    if (fd < 0)
        die("open /dev/uhid", strerror(errno));
    if (write(fd, &ev, sizeof ev) != (ssize_t)sizeof ev)
        die("create", strerror(errno));
    signal(SIGTERM, on_signal);
    signal(SIGINT, on_signal);
    struct timespec wall;
    clock_gettime(CLOCK_REALTIME, &wall);
    printf("CREATED \"%s\" report %zu bytes, %d features, %d replies, input every %lld us, for %d s at %ld.%03ld\n",
           (const char *)ev.u.create2.name, report_desc.n, nfeatures, nreplies, period / 1000, seconds,
           (long)wall.tv_sec, wall.tv_nsec / 1000000);
    fflush(stdout);

    unsigned dev_flags = 0;
    int open_now = 0;
    uint8_t now[MAX_REPORT];
    memcpy(now, report, report_len);
    long long end = now_ns() + seconds * 1000000000LL, next = 0;
    while (!stop && now_ns() < end) {
        long long t = now_ns();
        if (open_now && t >= next) {
            if (!first_report_ns)
                first_report_ns = t;
            memcpy(now, report, report_len);
            if (pulse_off >= 0 && ((t - first_report_ns) / 500000000LL) % pulse_every == 0)
                now[pulse_off] |= (uint8_t)pulse_mask;
            if (stroke_off >= 0)
                put_stroke(now + stroke_off, (t - first_report_ns) / 1000000LL);
            apply_counters(now, t);
            struct uhid_event in;
            memset(&in, 0, sizeof in);
            in.type = UHID_INPUT2;
            in.u.input2.size = (uint16_t)report_len;
            memcpy(in.u.input2.data, now, report_len);
            send_event(&in);
            seq++;
            /* On an absolute clock so the reports do not drift, and with no
               catching up after a stall. */
            next = next && t - next < period ? next + period : t + period;
        }
        long long wait = open_now ? next - now_ns() : 100000000LL;
        if (wait < 0)
            wait = 0;
        struct timespec ts = { (time_t)(wait / 1000000000LL), (long)(wait % 1000000000LL) };
        struct pollfd p = { fd, POLLIN, 0 };
        int got = ppoll(&p, 1, &ts, NULL);
        if (got < 0 && errno != EINTR)
            die("poll", strerror(errno));
        if (got <= 0 || !(p.revents & POLLIN))
            continue;
        struct uhid_event k;
        memset(&k, 0, sizeof k);
        ssize_t n = read(fd, &k, sizeof k);
        if (n < (ssize_t)sizeof k.type)
            continue;
        switch (k.type) {
        case UHID_START:
            dev_flags = (unsigned)k.u.start.dev_flags;
            printf("START flags 0x%x\n", dev_flags);
            break;
        case UHID_STOP:
            printf("STOP\n");
            break;
        case UHID_OPEN:
            open_now = 1;
            next = 0;
            printf("OPEN\n");
            break;
        case UHID_CLOSE:
            open_now = 0;
            printf("CLOSE\n");
            break;
        case UHID_OUTPUT:
            log_output(&k.u.output, dev_flags);
            answer_output(&k.u.output);
            break;
        case UHID_GET_REPORT:
            answer_get_report(&k.u.get_report, now);
            break;
        case UHID_SET_REPORT:
            answer_set_report(&k.u.set_report);
            break;
        default:
            printf("EVENT %u\n", k.type);
            break;
        }
        fflush(stdout);
    }
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_DESTROY;
    send_event(&ev);
    close(fd);
    unsigned long out_total = 0;
    for (int i = 0; i < 256; i++)
        out_total += outputs[i];
    printf("DESTROYED after %llu input reports, %lu output reports, %lu reads, %lu writes\n", seq, out_total, reads,
           writes);
    return 0;
}
