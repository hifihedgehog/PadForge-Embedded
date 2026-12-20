/* hid-test.c checks winshim.c's HID layer: the calls PadForge's HID
   channels make on a hidraw node (HidReportChannel.cs, VendorHidRuntime.cs,
   HapticToneService.cs and the headset jack watch in
   AudioPassthroughService.cs). It builds winshim.c into itself, so it
   reaches the descriptor parser as well as the exports.

   Its first part parses three report descriptors and compares each
   report's length with the length Windows gives it. It runs anywhere:

     gcc -O2 -Wall -o hid-test hid-test.c -lpthread
     ./hid-test

   Its second part makes two uhid devices, 1209:0001 and 1209:0002, which
   no HID driver of the kernel's claims but the generic one, opens their
   hidraw nodes through CreateFileW and makes the calls, answering them on
   the device side. It needs /dev/uhid, which root may open:

     sudo ./hid-test --uhid

   Neither device has an input node, so nothing on the board reads them but
   this test. The test prints each check's name and result. It exits 0
   when every check passes. */
#include "winshim.c"

#include <linux/uhid.h>
#include <stdarg.h>

static int checks, failures;

static void check(int ok, const char *format, ...)
{
    va_list a;
    va_start(a, format);
    checks++;
    failures += !ok;
    printf("%s ", ok ? "pass" : "FAIL");
    vprintf(format, a);
    printf("\n");
    va_end(a);
}

static size_t unhex(const char *s, uint8_t *out, size_t max)
{
    size_t n = 0;
    int high = -1;
    for (; *s; s++) {
        int v = *s >= '0' && *s <= '9' ? *s - '0' : *s >= 'a' && *s <= 'f' ? *s - 'a' + 10 : -1;
        if (v < 0)
            continue;
        if (high < 0)
            high = v;
        else {
            if (n < max)
                out[n] = (uint8_t)(high << 4 | v);
            n++;
            high = -1;
        }
    }
    return n;
}

/* ---- Part 1: report lengths ---- */

/* The Apex 6 Pro's receiver, 37d7:2502, as openflydigi read it from the
   device (tests/fixtures/apex6-hardware.json at ae1a6f0): one collection
   on page 0xFFA0 with a 32-byte input and a 32-byte output report and no
   Report ID. */
static const char apex6[] = "06a0ff0901a1010903150026ff007508952081020905150026ff00750895209102c0";

/* The Apex 4's vendor interface, interface 2 of its dongle and of the
   wired pad (flydigi-apex4-linux docs/PROTOCOL.md 280-285 at afd2e43):
   input report 4 and output report 5, 31 bytes each after the ID. */
static const char apex4[] = "06a0ff0901a101090385041580257f350045ff7508951f8102"
                            "090585051580257f350045ff7508951f9102c0";

/* The DualSense's USB descriptor, 054c:0ce6 (ControllersInfo
   dualsense/dualsense_hid_report_descriptor.bin at bfc11b8, the bytes
   HIDMaestro's profiles/sony/dualsense.json carries). */
static const char dualsense[] =
    "05010905a1018501093009310932093509330934150026ff007508950681020600ff0920950181020501093915002507"
    "3500463b016514750495018142650005091901290f150025017501950f81020600ff0921950d81020600ff0922150026"
    "ff0075089534810285020923952f9102850509339528b10285080934952fb102850909249513b102850a0925951ab102"
    "85200926953fb102852109279504b10285220940953fb10285800928953fb10285810929953fb1028582092a9509b102"
    "8583092b953fb1028584092c953fb1028585092d9502b10285a0092e9501b10285e0092f953fb10285f00930953fb102"
    "85f10931953fb10285f20932950fb10285f40935953fb10285f509369503b102c0";

struct expect
{
    int type, id, length;
};

/* The DualSense's reports with their lengths, the ID byte counted, as
   ControllersInfo's decoding of the descriptor lays them out
   (dualsense/dualsense_hid_report_descriptor.txt at bfc11b8). */
static const struct expect dualsense_reports[] = {
    { HID_IN, 0x01, 64 },      { HID_OUT, 0x02, 48 },     { HID_FEATURE, 0x05, 41 }, { HID_FEATURE, 0x08, 48 },
    { HID_FEATURE, 0x09, 20 }, { HID_FEATURE, 0x0A, 27 }, { HID_FEATURE, 0x20, 64 }, { HID_FEATURE, 0x21, 5 },
    { HID_FEATURE, 0x22, 64 }, { HID_FEATURE, 0x80, 64 }, { HID_FEATURE, 0x81, 64 }, { HID_FEATURE, 0x82, 10 },
    { HID_FEATURE, 0x83, 64 }, { HID_FEATURE, 0x84, 64 }, { HID_FEATURE, 0x85, 3 },  { HID_FEATURE, 0xA0, 2 },
    { HID_FEATURE, 0xE0, 64 }, { HID_FEATURE, 0xF0, 64 }, { HID_FEATURE, 0xF1, 64 }, { HID_FEATURE, 0xF2, 16 },
    { HID_FEATURE, 0xF4, 64 }, { HID_FEATURE, 0xF5, 4 },
};

static const char *type_name[] = { "input", "output", "feature" };

/* Every report the layout holds must be one the list names, at its
   length, and every report the list names must be there. */
static void check_reports(const char *name, const struct hid_layout *l, const struct expect *e, size_t n)
{
    int extra = 0;
    for (int t = 0; t < 3; t++)
        for (int id = 0; id < 256; id++) {
            if (!l->length[t][id])
                continue;
            size_t k = 0;
            while (k < n && (e[k].type != t || e[k].id != id))
                k++;
            if (k == n)
                extra++;
        }
    check(!extra, "%s: no report the list leaves out", name);
    for (size_t k = 0; k < n; k++)
        check(l->length[e[k].type][e[k].id] == e[k].length, "%s: %s report %u is %d bytes (got %u)", name,
              type_name[e[k].type], e[k].id, e[k].length, l->length[e[k].type][e[k].id]);
}

static void parse_part(void)
{
    uint8_t d[512];
    struct hid_layout l;
    size_t n;

    n = unhex(apex6, d, sizeof d);
    check(n == 34 && parse_layout(d, n, &l) == 0, "apex6: parses");
    check(!l.numbered, "apex6: no Report ID");
    check(l.usage_page == 0xFFA0 && l.usage == 1, "apex6: usage FFA0:0001");
    check(l.collections == 1, "apex6: one collection");
    static const struct expect apex6_reports[] = { { HID_IN, 0, 33 }, { HID_OUT, 0, 33 } };
    check_reports("apex6", &l, apex6_reports, 2);
    check(l.longest[HID_IN] == 33 && l.longest[HID_OUT] == 33 && l.longest[HID_FEATURE] == 0,
          "apex6: caps lengths 33, 33, 0");
    int numbered;
    check(report_length(&l, HID_OUT, 0x5a, &numbered) == 33 && !numbered, "apex6: any byte 0 names the output report");

    n = unhex(apex4, d, sizeof d);
    check(n == 44 && parse_layout(d, n, &l) == 0, "apex4: parses");
    check(l.numbered, "apex4: Report IDs");
    check(l.usage_page == 0xFFA0 && l.usage == 1, "apex4: usage FFA0:0001");
    static const struct expect apex4_reports[] = { { HID_IN, 4, 32 }, { HID_OUT, 5, 32 } };
    check_reports("apex4", &l, apex4_reports, 2);
    check(l.longest[HID_IN] == 32 && l.longest[HID_OUT] == 32, "apex4: caps lengths 32, 32");
    check(report_length(&l, HID_OUT, 5, &numbered) == 32 && numbered, "apex4: byte 0 of 5 names output report 5");
    check(report_length(&l, HID_OUT, 4, &numbered) == 0, "apex4: there is no output report 4");

    n = unhex(dualsense, d, sizeof d);
    check(n == 273 && parse_layout(d, n, &l) == 0, "dualsense: parses");
    check(l.numbered, "dualsense: Report IDs");
    check(l.usage_page == 1 && l.usage == 5, "dualsense: usage 0001:0005");
    check_reports("dualsense", &l, dualsense_reports, sizeof dualsense_reports / sizeof dualsense_reports[0]);
    check(l.longest[HID_IN] == 64 && l.longest[HID_OUT] == 48 && l.longest[HID_FEATURE] == 64,
          "dualsense: caps lengths 64, 48, 64");

    /* A descriptor cut short, an End Collection with none open and a Pop
       with nothing pushed each fail, as Wine's parser fails them. */
    static const uint8_t cut[] = { 0x05, 0x01, 0x09, 0x05, 0xA1, 0x01, 0x75 };
    check(parse_layout(cut, sizeof cut, &l) != 0, "a cut descriptor fails");
    static const uint8_t end[] = { 0xC0 };
    check(parse_layout(end, sizeof end, &l) != 0, "an End Collection with none open fails");
    static const uint8_t pop[] = { 0xB4 };
    check(parse_layout(pop, sizeof pop, &l) != 0, "a Pop with nothing pushed fails");
}

/* ---- Part 2: the calls on uhid devices ---- */

/* A uhid device and the thread that answers for it. The thread records
   what the kernel sends and answers each GET_REPORT with answer and each
   SET_REPORT with success. */
struct side
{
    int fd;
    pthread_t thread;
    volatile int stop;
    pthread_mutex_t m;
    pthread_cond_t c;
    int started, opens, closes;
    int outputs, output_type;
    uint8_t output[UHID_DATA_MAX];
    size_t output_size;
    int gets, get_number, get_type;
    int sets, set_number, set_type;
    uint8_t set[UHID_DATA_MAX];
    size_t set_size;
    uint8_t answer[UHID_DATA_MAX];
    size_t answer_size;
};

static void *answer_main(void *arg)
{
    struct side *s = arg;
    static struct uhid_event ev;
    while (!s->stop) {
        struct pollfd p = { s->fd, POLLIN, 0 };
        if (poll(&p, 1, 50) <= 0)
            continue;
        memset(&ev, 0, sizeof ev);
        if (read(s->fd, &ev, sizeof ev) <= 0)
            continue;
        struct uhid_event reply;
        memset(&reply, 0, sizeof reply);
        pthread_mutex_lock(&s->m);
        switch (ev.type) {
        case UHID_START:
            s->started = 1;
            break;
        case UHID_OPEN:
            s->opens++;
            break;
        case UHID_CLOSE:
            s->closes++;
            break;
        case UHID_OUTPUT:
            s->outputs++;
            s->output_type = ev.u.output.rtype;
            s->output_size = ev.u.output.size;
            memcpy(s->output, ev.u.output.data, ev.u.output.size);
            break;
        case UHID_GET_REPORT:
            s->gets++;
            s->get_number = ev.u.get_report.rnum;
            s->get_type = ev.u.get_report.rtype;
            reply.type = UHID_GET_REPORT_REPLY;
            reply.u.get_report_reply.id = ev.u.get_report.id;
            reply.u.get_report_reply.size = (uint16_t)s->answer_size;
            memcpy(reply.u.get_report_reply.data, s->answer, s->answer_size);
            break;
        case UHID_SET_REPORT:
            s->sets++;
            s->set_number = ev.u.set_report.rnum;
            s->set_type = ev.u.set_report.rtype;
            s->set_size = ev.u.set_report.size;
            memcpy(s->set, ev.u.set_report.data, ev.u.set_report.size);
            reply.type = UHID_SET_REPORT_REPLY;
            reply.u.set_report_reply.id = ev.u.set_report.id;
            break;
        default:
            break;
        }
        pthread_cond_broadcast(&s->c);
        pthread_mutex_unlock(&s->m);
        if (reply.type && write(s->fd, &reply, sizeof reply) < 0)
            perror("uhid reply");
    }
    return NULL;
}

/* Waits up to ms for *field to reach at least value. */
static int wait_for(struct side *s, int *field, int value, int ms)
{
    struct timespec t;
    clock_gettime(CLOCK_REALTIME, &t);
    t.tv_sec += ms / 1000;
    t.tv_nsec += (long)(ms % 1000) * 1000000;
    if (t.tv_nsec >= 1000000000) {
        t.tv_sec++;
        t.tv_nsec -= 1000000000;
    }
    pthread_mutex_lock(&s->m);
    while (*field < value)
        if (pthread_cond_timedwait(&s->c, &s->m, &t) != 0)
            break;
    int ok = *field >= value;
    pthread_mutex_unlock(&s->m);
    return ok;
}

static int side_create(struct side *s, const char *rd_hex, uint32_t product, const char *uniq)
{
    memset(s, 0, sizeof *s);
    pthread_mutex_init(&s->m, NULL);
    pthread_cond_init(&s->c, NULL);
    s->fd = open("/dev/uhid", O_RDWR | O_CLOEXEC);
    if (s->fd < 0) {
        perror("/dev/uhid");
        return -1;
    }
    static struct uhid_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_CREATE2;
    snprintf((char *)ev.u.create2.name, sizeof ev.u.create2.name, "winshim hid test");
    snprintf((char *)ev.u.create2.uniq, sizeof ev.u.create2.uniq, "%s", uniq);
    ev.u.create2.rd_size = (uint16_t)unhex(rd_hex, ev.u.create2.rd_data, sizeof ev.u.create2.rd_data);
    ev.u.create2.bus = BUS_USB;
    ev.u.create2.vendor = 0x1209;
    ev.u.create2.product = product;
    ev.u.create2.version = 0x0111;
    if (write(s->fd, &ev, sizeof ev) < 0) {
        perror("UHID_CREATE2");
        close(s->fd);
        return -1;
    }
    pthread_create(&s->thread, NULL, answer_main, s);
    return wait_for(s, &s->started, 1, 2000) ? 0 : -1;
}

static void side_input(struct side *s, const uint8_t *data, size_t n)
{
    static struct uhid_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_INPUT2;
    ev.u.input2.size = (uint16_t)n;
    memcpy(ev.u.input2.data, data, n);
    if (write(s->fd, &ev, sizeof ev) < 0)
        perror("UHID_INPUT2");
}

static void side_destroy(struct side *s)
{
    struct uhid_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_DESTROY;
    if (write(s->fd, &ev, sizeof ev) < 0)
        perror("UHID_DESTROY");
    s->stop = 1;
    pthread_join(s->thread, NULL);
    close(s->fd);
}

/* Sends a report until a read of the node gets it, and waits for the
   device side to see that read's close. The kernel drops a report while
   the driver it binds probes the device, which holds the device's input
   lock (drivers/hid/hid-core.c 2131-2137 and 2867-2882), and uhid does not
   say so (drivers/hid/uhid.c 604-613). A report sent soon after the node
   appears can be lost that way. */
static int side_settle(struct side *s, const char *node, const uint8_t *report, size_t n)
{
    int fd = open(node, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0)
        return -1;
    int got = 0;
    for (int tries = 0; tries < 200 && !got; tries++) {
        side_input(s, report, n);
        usleep(10000);
        uint8_t back[64];
        while (read(fd, back, sizeof back) > 0)
            got = 1;
    }
    close(fd);
    return got && wait_for(s, &s->closes, 1, 1000) ? 0 : -1;
}

/* The node of the hidraw device whose uevent carries uniq, waited for up
   to 2 s, as the kernel adds it after UHID_START. */
static int node_of(const char *uniq, char *node, size_t size)
{
    char want[96];
    snprintf(want, sizeof want, "HID_UNIQ=%s", uniq);
    for (int tries = 0; tries < 200; tries++) {
        DIR *dir = opendir("/sys/class/hidraw");
        for (struct dirent *e = dir ? readdir(dir) : NULL; e; e = readdir(dir)) {
            if (strncmp(e->d_name, "hidraw", 6) || strlen(e->d_name) + 6 > size)
                continue;
            char folder[PATH_MAX], text[4096];
            snprintf(folder, sizeof folder, "/sys/class/hidraw/%s/device", e->d_name);
            if (read_sysfs_line(folder, "uevent", text, sizeof text) > 0 && has_line(text, want)) {
                snprintf(node, size, "/dev/%s", e->d_name);
                closedir(dir);
                if (access(node, R_OK | W_OK) == 0)
                    return 0;
                dir = NULL;
                break;
            }
        }
        if (dir)
            closedir(dir);
        usleep(10000);
    }
    return -1;
}

static HANDLE open_node(const char *node, DWORD access)
{
    WCHAR w[64];
    size_t i = 0;
    for (; node[i] && i < 63; i++)
        w[i] = (WCHAR)node[i];
    w[i] = 0;
    return CreateFileW(w, access, 3, NULL, 3, 0x40000000u, NULL);
}

static int valid(HANDLE h)
{
    return h && h != (HANDLE)(intptr_t)-1;
}

static int wide_is(const WCHAR *w, const char *s)
{
    size_t i = 0;
    for (; s[i]; i++)
        if (w[i] != (WCHAR)(unsigned char)s[i])
            return 0;
    return w[i] == 0;
}

struct blocking_read
{
    HANDLE h;
    BOOL result;
    DWORD error, count;
    uint8_t buffer[64];
};

static void *blocking_read_main(void *arg)
{
    struct blocking_read *b = arg;
    b->result = ReadFile(b->h, b->buffer, sizeof b->buffer, &b->count, NULL);
    b->error = (DWORD)errno;
    return NULL;
}

/* The Apex 6 receiver's descriptor under 1209:0001: reads, writes, the
   waits, the cancels, a close and an unplug. */
static void unnumbered_part(void)
{
    struct side s;
    char uniq[32], node[64];
    snprintf(uniq, sizeof uniq, "hidtest-%d-a", (int)getpid());
    uint8_t buffer[64], report[32];
    for (int i = 0; i < 32; i++)
        report[i] = (uint8_t)(0xA0 + i);
    if (side_create(&s, apex6, 0x0001, uniq) != 0 || node_of(uniq, node, sizeof node) != 0
        || side_settle(&s, node, report, 32) != 0) {
        check(0, "unnumbered: the uhid device and its node");
        return;
    }
    char input[96];
    snprintf(input, sizeof input, "/sys/class/hidraw/%s/device/input", node + 5);
    check(access(input, F_OK) != 0, "unnumbered: the device has no input node");
    HANDLE h = open_node(node, GENERIC_READ_ACCESS | GENERIC_WRITE_ACCESS);
    check(valid(h), "unnumbered: CreateFileW opens the node");
    check(wait_for(&s, &s.opens, 2, 1000), "unnumbered: the device sees the open");

    HIDD_ATTRIBUTES a;
    memset(&a, 0, sizeof a);
    check(HidD_GetAttributes(h, &a) && a.VendorID == 0x1209 && a.ProductID == 0x0001 && a.VersionNumber == 0,
          "unnumbered: attributes 1209:0001, version 0 with no USB device above");

    void *pp = NULL;
    HIDP_CAPS caps;
    memset(&caps, 0, sizeof caps);
    check(HidD_GetPreparsedData(h, &pp) && HidP_GetCaps(pp, &caps) == HIDP_STATUS_SUCCESS,
          "unnumbered: preparsed data and caps");
    check(caps.UsagePage == 0xFFA0 && caps.Usage == 1 && caps.InputReportByteLength == 33
              && caps.OutputReportByteLength == 33 && caps.FeatureReportByteLength == 0,
          "unnumbered: caps FFA0:0001, 33, 33, 0");
    check(HidD_FreePreparsedData(pp), "unnumbered: preparsed data freed");
    uint8_t junk[sizeof(HIDP_CAPS) + 8];
    memset(junk, 0x41, sizeof junk);
    check(HidP_GetCaps(junk, &caps) == HIDP_STATUS_INVALID_PREPARSED_DATA, "unnumbered: other memory is refused");

    WCHAR w[128];
    check(HidD_GetProductString(h, w, sizeof w) && wide_is(w, "winshim hid test"), "unnumbered: product string");
    check(HidD_GetManufacturerString(h, w, sizeof w) && wide_is(w, ""), "unnumbered: empty manufacturer string");
    check(HidD_GetSerialNumberString(h, w, sizeof w) && wide_is(w, uniq), "unnumbered: serial number string");
    check(!HidD_GetProductString(h, w, 4) && errno == ERROR_INSUFFICIENT_BUFFER, "unnumbered: short string buffer");

    OVERLAPPED ov;
    memset(&ov, 0, sizeof ov);
    ov.hEvent = CreateEventW(NULL, 1, 1, NULL);
    DWORD n = 0;

    BOOL r = ReadFile(h, buffer, sizeof buffer, NULL, &ov);
    check(!r && errno == ERROR_IO_PENDING, "unnumbered: a read with no report is pending");
    check(WaitForSingleObject(ov.hEvent, 0) == WAIT_TIMEOUT, "unnumbered: its event is cleared");
    check(!GetOverlappedResult(h, &ov, &n, 0) && errno == ERROR_IO_INCOMPLETE, "unnumbered: result incomplete");
    check(!BoxWaitIo(h, &ov, 50), "unnumbered: a 50 ms wait runs out");
    side_input(&s, report, 32);
    check(BoxWaitIo(h, &ov, 1000), "unnumbered: the wait ends with the report");
    check(GetOverlappedResult(h, &ov, &n, 0) && n == 33 && buffer[0] == 0 && !memcmp(buffer + 1, report, 32),
          "unnumbered: 33 bytes, 0 then the report");
    check(WaitForSingleObject(ov.hEvent, 0) == WAIT_OBJECT_0, "unnumbered: its event is set");

    side_input(&s, report, 32);
    usleep(20000);
    n = 0;
    memset(buffer, 0xEE, sizeof buffer);
    r = ReadFile(h, buffer, sizeof buffer, &n, &ov);
    check(r && n == 33 && buffer[0] == 0 && !memcmp(buffer + 1, report, 32),
          "unnumbered: a read with a report waiting ends at once");
    check(GetOverlappedResult(h, &ov, &n, 0) && n == 33, "unnumbered: its result is 33 bytes");

    r = ReadFile(h, buffer, 32, NULL, &ov);
    check(!r && errno == ERROR_INVALID_USER_BUFFER, "unnumbered: a 32-byte buffer is refused");

    r = ReadFile(h, buffer, sizeof buffer, NULL, &ov);
    check(!r && errno == ERROR_IO_PENDING, "unnumbered: another pending read");
    check(CancelIoEx(h, &ov), "unnumbered: CancelIoEx finds it");
    check(!GetOverlappedResult(h, &ov, &n, 0) && errno == ERROR_OPERATION_ABORTED, "unnumbered: it ends canceled");
    check(WaitForSingleObject(ov.hEvent, 0) == WAIT_OBJECT_0, "unnumbered: a canceled read sets its event");
    check(!CancelIoEx(h, &ov) && errno == ERROR_NOT_FOUND, "unnumbered: a second cancel finds nothing");

    struct blocking_read b;
    memset(&b, 0, sizeof b);
    b.h = h;
    pthread_t t;
    pthread_create(&t, NULL, blocking_read_main, &b);
    usleep(100000);
    int64_t t0 = mono_ns();
    check(CancelIoEx(h, NULL), "unnumbered: CancelIoEx ends a read with no OVERLAPPED");
    pthread_join(t, NULL);
    check(!b.result && b.error == ERROR_OPERATION_ABORTED && mono_ns() - t0 < 200000000,
          "unnumbered: that read fails as canceled within 200 ms");

    memset(&b, 0, sizeof b);
    b.h = h;
    pthread_create(&t, NULL, blocking_read_main, &b);
    usleep(50000);
    side_input(&s, report, 32);
    pthread_join(t, NULL);
    check(b.result && b.count == 33 && !memcmp(b.buffer + 1, report, 32), "unnumbered: a read with no OVERLAPPED gets the report");

    uint8_t out[40];
    out[0] = 0x5A;
    memcpy(out + 1, report, 32);
    DWORD written = 0;
    check(WriteFile(h, out, 33, &written, &ov) && written == 33, "unnumbered: a 33-byte write sends 33");
    check(wait_for(&s, &s.outputs, 1, 1000) && s.output_type == UHID_OUTPUT_REPORT && s.output_size == 33 && s.output[0] == 0
              && !memcmp(s.output + 1, report, 32),
          "unnumbered: the device gets 0 then the report");
    check(!WriteFile(h, out, 32, &written, &ov) && errno == ERROR_INVALID_PARAMETER, "unnumbered: a 32-byte write is refused");
    check(WriteFile(h, out, 40, &written, &ov) && written == 33, "unnumbered: a 40-byte write sends 33");

    uint8_t feature[64] = { 0 };
    check(!HidD_GetFeature(h, feature, sizeof feature) && errno == ERROR_INVALID_PARAMETER,
          "unnumbered: no feature report to get");
    DWORD back = 0;
    check(!DeviceIoControl(h, 0x000B0003u, NULL, 0, feature, sizeof feature, &back, NULL) && errno == ERROR_NOT_SUPPORTED,
          "unnumbered: another request is not supported");

    HANDLE reader = open_node(node, GENERIC_READ_ACCESS);
    check(valid(reader), "unnumbered: a read-only open");
    check(!WriteFile(reader, out, 33, &written, NULL) && errno == ERROR_ACCESS_DENIED, "unnumbered: it cannot write");
    r = ReadFile(reader, buffer, sizeof buffer, NULL, &ov);
    check(!r && errno == ERROR_IO_PENDING, "unnumbered: a pending read on it");
    check(CloseHandle(reader), "unnumbered: CloseHandle closes it");
    check(!GetOverlappedResult(reader, &ov, &n, 0) && errno == ERROR_OPERATION_ABORTED, "unnumbered: the close cancels the read");

    HANDLE none = open_node(node, 0);
    check(valid(none) && HidD_GetAttributes(none, &a) && a.ProductID == 0x0001, "unnumbered: an open with no access reads attributes");
    check(CloseHandle(none), "unnumbered: and closes");

    r = ReadFile(h, buffer, sizeof buffer, NULL, &ov);
    check(!r && errno == ERROR_IO_PENDING, "unnumbered: a pending read before the unplug");
    struct uhid_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_DESTROY;
    check(write(s.fd, &ev, sizeof ev) > 0, "unnumbered: the device is unplugged");
    check(BoxWaitIo(h, &ov, 1000), "unnumbered: the wait ends");
    check(!GetOverlappedResult(h, &ov, &n, 0) && errno == ERROR_DEVICE_NOT_CONNECTED,
          "unnumbered: the read fails as not connected");
    check(!ReadFile(h, buffer, sizeof buffer, NULL, &ov) && errno == ERROR_DEVICE_NOT_CONNECTED,
          "unnumbered: a new read fails as not connected");
    check(!HidD_GetAttributes(h, &a) && errno == ERROR_DEVICE_NOT_CONNECTED, "unnumbered: attributes fail as not connected");
    check(!HidD_GetProductString(h, w, sizeof w) && errno == ERROR_DEVICE_NOT_CONNECTED, "unnumbered: strings fail as not connected");
    int fd = (int)(intptr_t)h;
    check(CloseHandle(h), "unnumbered: CloseHandle closes the unplugged node");
    check(fcntl(fd, F_GETFD) < 0 && errno == EBADF, "unnumbered: its descriptor is closed");
    CloseHandle(ov.hEvent);
    s.stop = 1;
    pthread_join(s.thread, NULL);
    close(s.fd);
}

/* A device with numbered reports under 1209:0002: input report 1 of 8
   bytes, output report 2 of 8 and feature report 3 of 16, on page 0xFF00. */
static const char numbered_rd[] = "0600ff0901a10185010901150026ff00750895088102"
                                  "8502090295089102850309039510b102c0";

static void numbered_part(void)
{
    struct side s;
    char uniq[32], node[64];
    snprintf(uniq, sizeof uniq, "hidtest-%d-b", (int)getpid());
    uint8_t buffer[64], report[9] = { 1, 11, 12, 13, 14, 15, 16, 17, 18 };
    if (side_create(&s, numbered_rd, 0x0002, uniq) != 0 || node_of(uniq, node, sizeof node) != 0
        || side_settle(&s, node, report, 9) != 0) {
        check(0, "numbered: the uhid device and its node");
        return;
    }
    char input[96];
    snprintf(input, sizeof input, "/sys/class/hidraw/%s/device/input", node + 5);
    check(access(input, F_OK) != 0, "numbered: the device has no input node");
    HANDLE h = open_node(node, GENERIC_READ_ACCESS | GENERIC_WRITE_ACCESS);
    check(valid(h), "numbered: CreateFileW opens the node");
    void *pp = NULL;
    HIDP_CAPS caps;
    memset(&caps, 0, sizeof caps);
    check(HidD_GetPreparsedData(h, &pp) && HidP_GetCaps(pp, &caps) == HIDP_STATUS_SUCCESS && caps.UsagePage == 0xFF00
              && caps.InputReportByteLength == 9 && caps.OutputReportByteLength == 9 && caps.FeatureReportByteLength == 17,
          "numbered: caps FF00, 9, 9, 17");
    HidD_FreePreparsedData(pp);

    OVERLAPPED ov;
    memset(&ov, 0, sizeof ov);
    DWORD n = 0;
    side_input(&s, report, 9);
    usleep(20000);
    BOOL r = ReadFile(h, buffer, sizeof buffer, &n, &ov);
    DWORD e = (DWORD)errno;
    check(r && n == 9 && !memcmp(buffer, report, 9), "numbered: a read gives the report with its ID (result %d, error %u, %u bytes, byte 0 %u)",
          r, r ? 0 : e, n, buffer[0]);

    uint8_t out[9] = { 2, 21, 22, 23, 24, 25, 26, 27, 28 };
    DWORD written = 0;
    check(WriteFile(h, out, 9, &written, NULL) && written == 9, "numbered: a write of report 2");
    check(wait_for(&s, &s.outputs, 1, 1000) && s.output_size == 9 && !memcmp(s.output, out, 9),
          "numbered: the device gets it with its ID");
    out[0] = 3;
    check(!WriteFile(h, out, 9, &written, NULL) && errno == ERROR_INVALID_PARAMETER, "numbered: there is no output report 3");

    for (int i = 0; i < 17; i++)
        s.answer[i] = (uint8_t)(i ? 0x30 + i : 3);
    s.answer_size = 17;
    uint8_t feature[32];
    memset(feature, 0, sizeof feature);
    feature[0] = 3;
    check(HidD_GetFeature(h, feature, 17) && !memcmp(feature, s.answer, 17), "numbered: feature report 3");
    check(s.gets == 1 && s.get_number == 3 && s.get_type == UHID_FEATURE_REPORT, "numbered: the device was asked for feature 3");
    feature[0] = 3;
    check(!HidD_GetFeature(h, feature, 16) && errno == ERROR_INVALID_PARAMETER, "numbered: a 16-byte feature buffer is refused");
    feature[0] = 1;
    check(!HidD_GetFeature(h, feature, 32) && errno == ERROR_INVALID_PARAMETER, "numbered: there is no feature report 1");

    memset(feature, 0, sizeof feature);
    feature[0] = 3;
    DWORD back = 0;
    check(DeviceIoControl(h, IOCTL_HID_GET_FEATURE, NULL, 0, feature, 17, &back, NULL) && back == 17
              && !memcmp(feature, s.answer, 17),
          "numbered: IOCTL_HID_GET_FEATURE gives 17 bytes");

    uint8_t set[17];
    for (int i = 0; i < 17; i++)
        set[i] = (uint8_t)(i ? 0x60 + i : 3);
    check(HidD_SetFeature(h, set, 17), "numbered: feature report 3 set");
    check(s.sets == 1 && s.set_number == 3 && s.set_type == UHID_FEATURE_REPORT && s.set_size == 17 && !memcmp(s.set, set, 17),
          "numbered: the device got the 17 bytes");

    for (int i = 0; i < 9; i++)
        s.answer[i] = (uint8_t)(i ? 0x40 + i : 1);
    s.answer_size = 9;
    memset(buffer, 0, sizeof buffer);
    buffer[0] = 1;
    check(HidD_GetInputReport(h, buffer, 9) && !memcmp(buffer, s.answer, 9), "numbered: input report 1 by request");
    check(s.get_type == UHID_INPUT_REPORT && s.get_number == 1, "numbered: the device was asked for input 1");

    int outputs = s.outputs;
    out[0] = 2;
    check(HidD_SetOutputReport(h, out, 9), "numbered: output report 2 by request");
    check(wait_for(&s, &s.outputs, outputs + 1, 1000) && s.output_size == 9 && !memcmp(s.output, out, 9),
          "numbered: the device got it on its output path");

    check(CloseHandle(h), "numbered: closed");
    side_destroy(&s);
}

int main(int argc, char **argv)
{
    parse_part();
    if (argc > 1 && !strcmp(argv[1], "--uhid")) {
        unnumbered_part();
        numbered_part();
    }
    printf("%d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
