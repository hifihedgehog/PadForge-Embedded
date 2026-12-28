/* hid-test.c checks winshim.c's HID layer: the calls PadForge's HID
   channels make on a hidraw node (HidReportChannel.cs, VendorHidRuntime.cs,
   HapticToneService.cs and the headset jack watch in
   AudioPassthroughService.cs). It builds winshim.c into itself, so it
   reaches the descriptor parser as well as the exports.

   Its first part parses three report descriptors and compares each
   report's length with the length Windows gives it. It runs anywhere:

     gcc -O2 -Wall -o hid-test hid-test.c -lpthread
     ./hid-test

   Its second part makes uhid devices 1209:0001 to 1209:0009, one at a
   time but for the last ones, which no HID driver of the kernel's claims but the generic one,
   opens their hidraw nodes through CreateFileW and makes the calls,
   answering them on the device side. It needs /dev/uhid, which root may open:

     sudo ./hid-test --uhid

   The last part queues reports for a device with a slow OUT endpoint when
   linux-probe/uhid-vhci.c makes it (UHID_VHCI_TURN_US=2000), and then it
   also counts how many of the endpoint's turns the queue misses.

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

/* ---- Part 1b: the caps HidP_GetValueCaps and HidP_InitializeReportForID read ---- */

/* The caps agree with the counts HidP_GetCaps gives from parse_layout:
   value caps, button caps and data indices for each report type. */
static void check_counts(const char *name, const uint8_t *d, size_t n)
{
    struct hid_layout l;
    struct hid_caps *c = calloc(1, sizeof *c);
    if (!c || parse_layout(d, n, &l) != 0 || parse_caps(d, n, c) != 0) {
        check(0, "%s: caps parse", name);
        free_caps(c);
        return;
    }
    for (int t = 0; t < 3; t++) {
        unsigned values = 0, buttons = 0, indices = 0;
        for (size_t k = 0; k < c->count[t]; k++) {
            const struct hid_cap *cap = &c->cap[t][k];
            if (cap->button)
                buttons++;
            else
                values++;
            indices += (uint16_t)(cap->index_max - cap->index_min + 1);
        }
        check(values == l.values[t] && buttons == l.buttons[t] && indices == l.indices[t],
              "%s: %s caps %u values, %u buttons, %u indices as HidP_GetCaps counts (%u, %u, %u)", name, type_name[t],
              values, buttons, indices, l.values[t], l.buttons[t], l.indices[t]);
    }
    free_caps(c);
}

/* A RongYuan keyboard's stream collection as HallJoy's stream route asks
   for it (rongyuan_stream_backend.cpp 150-153, PadForge's
   RongYuanRoutes.cs 159-170): usage FFFF:0001, input report 5 of 31
   bytes after its ID, and no other report. */
static const char stream[] = "06ffff0901a10185050901150026ff007508951f8102c0";

static void caps_part(void)
{
    uint8_t d[512], junk[sizeof(struct preparsed) + 8];
    char report[64];
    HIDP_VALUE_CAPS v[16];
    uint16_t count;
    size_t n;
    memset(junk, 0x41, sizeof junk);

    n = unhex(stream, d, sizeof d);
    struct preparsed *p = make_preparsed(d, n);
    check(p && p->caps.InputReportByteLength == 32, "stream: parses, input length 32");
    if (p) {
        count = 16;
        check(HidP_GetValueCaps(HID_IN, v, &count, p) == HIDP_STATUS_SUCCESS && count == 1, "stream: one input value cap");
        check(v[0].ReportID == 5 && v[0].UsagePage == 0xFFFF && v[0].BitSize == 8 && v[0].ReportCount == 31
                  && !v[0].IsRange && v[0].UsageMin == 1 && v[0].DataIndexMin == 0 && v[0].UsageMax == 1,
              "stream: report 5, FFFF:0001, 8 bits, 31 fields, data index 0");
        check(v[0].LogicalMin == 0 && v[0].LogicalMax == 255 && v[0].IsAbsolute && !v[0].HasNull && v[0].BitField == 2,
              "stream: logical 0 to 255, absolute, no null, bit field 2");
        check(v[0].LinkCollection == 0 && v[0].LinkUsagePage == 0xFFFF && v[0].LinkUsage == 1,
              "stream: link collection 0, FFFF:0001");
        count = 0;
        check(HidP_GetValueCaps(HID_IN, NULL, &count, p) == HIDP_STATUS_BUFFER_TOO_SMALL && count == 1,
              "stream: no room gives BUFFER_TOO_SMALL and the count");
        count = 16;
        check(HidP_GetValueCaps(HID_OUT, v, &count, p) == HIDP_STATUS_USAGE_NOT_FOUND && count == 0,
              "stream: no output value cap gives USAGE_NOT_FOUND");
        count = 16;
        check(HidP_GetValueCaps(3, v, &count, p) == HIDP_STATUS_INVALID_REPORT_TYPE, "stream: report type 3 is refused");
        memset(report, 0x55, sizeof report);
        check(HidP_InitializeReportForID(HID_IN, 5, p, report, 32) == HIDP_STATUS_SUCCESS && report[0] == 5
                  && report[1] == 0 && report[31] == 0 && report[32] == 0x55,
              "stream: input report 5 is declared, and is zeroed to its length");
        check(HidP_InitializeReportForID(HID_IN, 4, p, report, 32) == HIDP_STATUS_REPORT_DOES_NOT_EXIST,
              "stream: input report 4 is not");
        check(HidP_InitializeReportForID(HID_IN, 5, p, report, 31) == HIDP_STATUS_INVALID_REPORT_LENGTH
                  && HidP_InitializeReportForID(HID_IN, 5, p, report, 0) == HIDP_STATUS_INVALID_REPORT_LENGTH,
              "stream: another length or none is refused");
        check(HidP_InitializeReportForID(HID_FEATURE, 5, p, report, 32) == HIDP_STATUS_INVALID_REPORT_LENGTH,
              "stream: a feature report of 32 bytes is refused, the collection having none");
        check(HidP_InitializeReportForID(3, 5, p, report, 32) == HIDP_STATUS_INVALID_REPORT_TYPE,
              "stream: report type 3 is refused");
        count = 16;
        check(HidP_GetValueCaps(HID_IN, v, &count, junk) == HIDP_STATUS_INVALID_PREPARSED_DATA
                  && HidP_InitializeReportForID(HID_IN, 5, junk, report, 32) == HIDP_STATUS_INVALID_PREPARSED_DATA,
              "stream: other memory is refused");
        check(HidD_FreePreparsedData(p), "stream: freed");
    }

    n = unhex(apex4, d, sizeof d);
    p = make_preparsed(d, n);
    check(p != NULL, "apex4: caps parse");
    if (p) {
        count = 16;
        check(HidP_GetValueCaps(HID_IN, v, &count, p) == HIDP_STATUS_SUCCESS && count == 1 && v[0].ReportID == 4
                  && v[0].UsagePage == 0xFFA0 && v[0].UsageMin == 3 && v[0].BitSize == 8 && v[0].ReportCount == 31,
              "apex4: input value cap, report 4, FFA0:0003, 31 bytes");
        check(v[0].LogicalMin == -128 && v[0].LogicalMax == 127 && v[0].PhysicalMin == 0 && v[0].PhysicalMax == -1,
              "apex4: limits read signed, logical -128 to 127, physical 0 to -1");
        count = 16;
        check(HidP_GetValueCaps(HID_OUT, v, &count, p) == HIDP_STATUS_SUCCESS && count == 1 && v[0].ReportID == 5
                  && v[0].UsageMin == 5 && v[0].DataIndexMin == 0,
              "apex4: output value cap, report 5, usage 5, data index 0");
        check(HidP_InitializeReportForID(HID_IN, 4, p, report, 32) == HIDP_STATUS_SUCCESS
                  && HidP_InitializeReportForID(HID_IN, 5, p, report, 32) == HIDP_STATUS_REPORT_DOES_NOT_EXIST
                  && HidP_InitializeReportForID(HID_OUT, 5, p, report, 32) == HIDP_STATUS_SUCCESS,
              "apex4: input report 4 and output report 5, and no input report 5");
        HidD_FreePreparsedData(p);
    }
    check_counts("apex4", d, n);

    n = unhex(dualsense, d, sizeof d);
    p = make_preparsed(d, n);
    check(p != NULL, "dualsense: caps parse");
    if (p) {
        count = 16;
        uint32_t status = HidP_GetValueCaps(HID_IN, v, &count, p);
        check(status == HIDP_STATUS_SUCCESS && count == 9, "dualsense: nine input value caps (got %u)", count);
        /* One Input item names X, Y, Z, Rz, Rx and Ry: its caps come
           last usage first, each one field, with data indices 0 to 5. */
        static const uint16_t axes[] = { 0x34, 0x33, 0x35, 0x32, 0x31, 0x30 };
        int in_order = status == HIDP_STATUS_SUCCESS;
        for (int k = 0; in_order && k < 6; k++)
            in_order = v[k].ReportID == 1 && v[k].UsagePage == 1 && v[k].UsageMin == axes[k] && v[k].ReportCount == 1
                       && v[k].DataIndexMin == k;
        check(in_order, "dualsense: the six axes' caps, Ry first, data indices 0 to 5");
        check(status == HIDP_STATUS_SUCCESS && v[7].UsageMin == 0x39 && v[7].BitSize == 4 && v[7].HasNull
                  && v[7].LogicalMax == 7 && v[7].PhysicalMax == 315 && v[7].Units == 0x14 && v[7].DataIndexMin == 7,
              "dualsense: the hat's cap, 4 bits with a null state, 0 to 315 in unit 0x14, data index 7");
        check(status == HIDP_STATUS_SUCCESS && v[8].UsagePage == 0xFF00 && v[8].UsageMin == 0x22
                  && v[8].ReportCount == 52 && v[8].DataIndexMin == 24,
              "dualsense: FF00:0022's cap, 52 fields, data index 24 after the 15 buttons and FF00:0021");
        check(HidP_InitializeReportForID(HID_FEATURE, 0x05, p, report, 64) == HIDP_STATUS_SUCCESS
                  && HidP_InitializeReportForID(HID_FEATURE, 0x06, p, report, 64) == HIDP_STATUS_REPORT_DOES_NOT_EXIST,
              "dualsense: feature report 5 is declared and 6 is not");
        HidD_FreePreparsedData(p);
    }
    check_counts("dualsense", d, n);
    n = unhex(apex6, d, sizeof d);
    check_counts("apex6", d, n);
}

/* ---- Part 1c: the HidP_ calls that read and write a report ---- */

/* A made device. Input report 1: X, 8 bits signed, 4 bits of padding, Y,
   12 bits signed with physical limits of -100 and 100, then buttons 1 to 3
   and 5 bits of padding. Input report 2: 0x40, three fields of 16 bits,
   then an array of two 8-bit fields over the keyboard usages 4 to 0x32.
   Output report 1: usages 0x41, 0x42 and 0x43 in one array field of 2
   bits, then 6 bits that hold a value of 0 to 63 scaled to 10 to 100.
   Windows' hid.dll gives every answer below for the same caps. */
static const char fields[] = "05010904a101850109301581257f750895018102750495018103093116"
                             "00f826ff07359c4564750c9501810235004500050919012903150025017501950381027505950181030501850209401600"
                             "8026ff7f7510950381020507190429321501252f750895028100850106"
                             "00ff0941094209431501250375029501910009441500253f350a4564750691"
                             "02c0";

static void fields_part(void)
{
    uint8_t d[512];
    size_t n = unhex(fields, d, sizeof d);
    struct preparsed *made = make_preparsed(d, n);
    check(made && made->caps.InputReportByteLength == 9 && made->caps.OutputReportByteLength == 2,
          "fields: parses, input length 9, output length 2");
    if (!made)
        return;
    /* The preparsed data stands alone: a copy of its size works as it does. */
    struct preparsed *p = malloc(made->size);
    memcpy(p, made, made->size);
    HidD_FreePreparsedData(made);
    char one[9] = { 1, (char)0x80, 0x50, (char)0x81, 5, 0, 0, 0, 0 }, two[9] = { 2, 1, 2, 3, 4, 5, 6, 0, 3 }, r[9];
    uint32_t v = 7, count;
    int32_t s = 7;
    uint16_t u[8], some = 8;
    HIDP_DATA list[16];
    HIDP_BUTTON_CAPS b[8];

    check(HidP_GetUsageValue(HID_IN, 1, 0, 0x30, &v, p, one, 9) == HIDP_STATUS_SUCCESS && v == 0x80, "X reads 0x80, not signed");
    check(HidP_GetUsageValue(HID_IN, 1, 0, 0x31, &v, p, one, 9) == HIDP_STATUS_SUCCESS && v == 0x815, "Y reads 0x815 across two bytes");
    check(HidP_GetScaledUsageValue(HID_IN, 1, 0, 0x30, &s, p, one, 9) == HIDP_STATUS_VALUE_OUT_OF_RANGE && s == 0,
          "X scaled: -128 is under its minimum of -127");
    check(HidP_GetScaledUsageValue(HID_IN, 1, 0, 0x31, &s, p, one, 9) == HIDP_STATUS_SUCCESS && s == -99, "Y scaled: -2027 is -99");
    check(HidP_GetUsageValue(HID_IN, 1, 0, 0x40, &v, p, one, 9) == HIDP_STATUS_INCOMPATIBLE_REPORT_ID
              && HidP_GetUsageValue(HID_IN, 1, 0, 0x30, &v, p, two, 9) == HIDP_STATUS_INCOMPATIBLE_REPORT_ID,
          "a usage of another report ID gives INCOMPATIBLE_REPORT_ID");
    check(HidP_GetUsageValue(HID_IN, 1, 0, 0x32, &v, p, one, 9) == HIDP_STATUS_USAGE_NOT_FOUND
              && HidP_GetUsageValue(HID_IN, 1, 9, 0x30, &v, p, one, 9) == HIDP_STATUS_USAGE_NOT_FOUND,
          "a usage of no report, or of another link collection, gives USAGE_NOT_FOUND");
    check(HidP_GetUsageValue(HID_IN, 1, 0, 0x30, &v, p, one, 8) == HIDP_STATUS_INVALID_REPORT_LENGTH
              && HidP_GetUsageValue(3, 1, 0, 0x30, &v, p, one, 9) == HIDP_STATUS_INVALID_REPORT_TYPE
              && HidP_GetUsageValue(HID_IN, 1, 0, 0x30, &v, d, one, 9) == HIDP_STATUS_INVALID_PREPARSED_DATA,
          "another length, report type 3 and other memory are refused");

    count = 8;
    check(HidP_GetUsages(HID_IN, 9, 0, u, &count, p, one, 9) == HIDP_STATUS_SUCCESS && count == 2 && u[0] == 1 && u[1] == 3,
          "buttons 1 and 3 are pressed");
    count = 1;
    check(HidP_GetUsages(HID_IN, 9, 0, u, &count, p, one, 9) == HIDP_STATUS_BUFFER_TOO_SMALL && count == 2, "room for one gives the count");
    count = 8;
    check(HidP_GetUsages(HID_IN, 7, 0, u, &count, p, two, 9) == HIDP_STATUS_SUCCESS && count == 1 && u[0] == 6,
          "the array field of 3 is its third usage, and one of 0 is none");
    count = 8;
    check(HidP_GetUsages(HID_IN, 7, 0, u, &count, p, one, 9) == HIDP_STATUS_INCOMPATIBLE_REPORT_ID && count == 0,
          "the array is not in report 1");

    count = 16;
    check(HidP_GetData(HID_IN, list, &count, p, one, 9) == HIDP_STATUS_SUCCESS && count == 4 && list[0].DataIndex == 0
              && list[0].RawValue == 0x80 && list[1].DataIndex == 1 && list[1].RawValue == 0x815 && list[2].DataIndex == 2
              && list[2].RawValue == 1 && list[3].DataIndex == 4,
          "report 1 as data: X, Y and buttons 1 and 3");
    count = 16;
    check(HidP_GetData(HID_IN, list, &count, p, two, 9) == HIDP_STATUS_SUCCESS && count == 1 && list[0].DataIndex == 8,
          "report 2 as data: no entry for the three fields, and the array's third usage");
    check(HidP_MaxDataListLength(HID_IN, p) == 8 && HidP_MaxUsageListLength(HID_IN, 9, p) == 3
              && HidP_MaxUsageListLength(HID_IN, 0, p) == 5 && HidP_MaxUsageListLength(HID_FEATURE, 0, p) == 0,
          "at most 8 entries, 3 buttons, 5 pressed usages");

    char a[6] = { 0 };
    check(HidP_GetUsageValueArray(HID_IN, 1, 0, 0x40, a, 6, p, two, 9) == HIDP_STATUS_SUCCESS && !memcmp(a, two + 1, 6),
          "the three fields of 0x40 come as 6 bytes");
    check(HidP_GetUsageValueArray(HID_IN, 1, 0, 0x40, a, 5, p, two, 9) == HIDP_STATUS_BUFFER_TOO_SMALL
              && HidP_GetUsageValueArray(HID_IN, 1, 0, 0x30, a, 6, p, two, 9) == HIDP_STATUS_NOT_VALUE_ARRAY,
          "5 bytes are too few, and X is no value array");

    memset(r, 0, sizeof r);
    check(HidP_SetUsageValue(HID_IN, 1, 0, 0x31, 0xFFABC, p, r, 9) == HIDP_STATUS_SUCCESS && r[0] == 1 && (uint8_t)r[2] == 0xC0
              && (uint8_t)r[3] == 0xAB && !r[1] && !r[4],
          "Y is set across two bytes, cut to 12 bits, and the report's ID with it");
    check(HidP_SetScaledUsageValue(HID_IN, 1, 0, 0x31, 100, p, r, 9) == HIDP_STATUS_SUCCESS && (uint8_t)r[2] == 0xB0 && (uint8_t)r[3] == 0x7E
              && HidP_SetScaledUsageValue(HID_IN, 1, 0, 0x31, 101, p, r, 9) == HIDP_STATUS_VALUE_OUT_OF_RANGE,
          "Y scaled: 100 is 0x7EB, and 101 is out of range");
    u[0] = 1, u[1] = 3, u[2] = 9, count = 3;
    check(HidP_SetUsages(HID_IN, 9, 0, u, &count, p, r, 9) == HIDP_STATUS_USAGE_NOT_FOUND && count == 2 && r[4] == 5,
          "buttons 1 and 3 are pressed, and the count stops at 9");

    memset(r, 0, sizeof r);
    check(HidP_SetUsageValueArray(HID_IN, 1, 0, 0x40, "\1\2\3\4\5\6", 6, p, r, 9) == HIDP_STATUS_SUCCESS && !memcmp(r, two, 7),
          "the three fields of 0x40 are set from 6 bytes");
    u[0] = 6, u[1] = 0x32, u[2] = 5, count = 3;
    check(HidP_SetUsages(HID_IN, 7, 0, u, &count, p, r, 9) == HIDP_STATUS_BUFFER_TOO_SMALL && count == 2 && r[7] == 3 && r[8] == 47,
          "the array takes two usages and has no room for a third");

    memset(r, 0, sizeof r);
    u[0] = 0x43, count = 1;
    check(HidP_SetUsages(HID_OUT, 0xFF00, 0, u, &count, p, r, 2) == HIDP_STATUS_SUCCESS
              && HidP_SetScaledUsageValue(HID_OUT, 0xFF00, 0, 0x44, 55, p, r, 2) == HIDP_STATUS_SUCCESS && r[0] == 1
              && (uint8_t)r[1] == (31 << 2 | 3),
          "an array field of 2 bits and a value of 6 share a byte");
    list[0] = (HIDP_DATA){ 0, 0, 1 }, list[1] = (HIDP_DATA){ 3, 0, 0x2A }, count = 2;
    memset(r, 0, sizeof r);
    check(HidP_SetData(HID_OUT, list, &count, p, r, 2) == HIDP_STATUS_SUCCESS && (uint8_t)r[1] == (0x2A << 2 | 1), "both set as data");
    list[0].RawValue = 0, count = 1;
    check(HidP_SetData(HID_OUT, list, &count, p, r, 2) == HIDP_STATUS_SUCCESS && (uint8_t)r[1] == 0x2A << 2 && count == 1
              && HidP_SetData(HID_OUT, list, &count, p, r, 2) == HIDP_STATUS_BUTTON_NOT_PRESSED && count == 0,
          "the array's usage is released once");
    list[0].DataIndex = 9, count = 1;
    check(HidP_SetData(HID_OUT, list, &count, p, r, 2) == HIDP_STATUS_DATA_INDEX_NOT_FOUND, "data index 9 is not found");

    check(HidP_GetButtonCaps(HID_IN, b, &some, p) == HIDP_STATUS_SUCCESS && some == 2 && b[0].UsagePage == 9 && b[0].ReportID == 1
              && b[0].IsRange && b[0].UsageMin == 1 && b[0].UsageMax == 3 && b[0].DataIndexMin == 2 && b[0].DataIndexMax == 4
              && b[1].UsagePage == 7 && b[1].ReportID == 2 && b[1].UsageMin == 4 && b[1].UsageMax == 0x32 && b[1].DataIndexMin == 6,
          "two button caps: buttons 1 to 3, and the keyboard's");
    check(HidD_FreePreparsedData(p), "fields: freed");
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
    int out_of_order, last_order; /* of reports that begin with a number of 4 bytes after their ID */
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
            if (ev.u.output.size >= 5) {
                int order;
                memcpy(&order, ev.u.output.data + 1, sizeof order);
                s->out_of_order += order <= s->last_order;
                s->last_order = order;
            }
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
    int done;
};

static void *blocking_read_main(void *arg)
{
    struct blocking_read *b = arg;
    b->result = ReadFile(b->h, b->buffer, sizeof b->buffer, &b->count, NULL);
    b->error = (DWORD)errno;
    __atomic_store_n(&b->done, 1, __ATOMIC_RELEASE);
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
    /* uhid's device has no USB device above it. The one that
       linux-probe/uhid-vhci.c makes has, two folders up. */
    char above[128];
    unsigned version = 0;
    snprintf(above, sizeof above, "/sys/class/hidraw/%s/device/../../bcdDevice", node + 5);
    FILE *f = fopen(above, "r");
    if (f && fscanf(f, "%x", &version) != 1)
        version = 0x10000;
    check(HidD_GetAttributes(h, &a) && a.VendorID == 0x1209 && a.ProductID == 0x0001 && a.VersionNumber == version,
          "unnumbered: attributes 1209:0001, version %04x %s a USB device above", version, f ? "of" : "without");
    if (f)
        fclose(f);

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
    HIDP_VALUE_CAPS v[4];
    uint16_t count = 4;
    char declared[17];
    check(HidP_GetValueCaps(HID_IN, v, &count, pp) == HIDP_STATUS_SUCCESS && count == 1 && v[0].ReportID == 1
              && v[0].UsagePage == 0xFF00 && v[0].BitSize == 8 && v[0].ReportCount == 8,
          "numbered: one input value cap, report 1, 8 bytes");
    check(HidP_InitializeReportForID(HID_IN, 1, pp, declared, 9) == HIDP_STATUS_SUCCESS && declared[0] == 1
              && HidP_InitializeReportForID(HID_IN, 2, pp, declared, 9) == HIDP_STATUS_REPORT_DOES_NOT_EXIST
              && HidP_InitializeReportForID(HID_FEATURE, 3, pp, declared, 17) == HIDP_STATUS_SUCCESS,
          "numbered: input report 1 and feature report 3 are declared, input report 2 is not");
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

    /* IOCTL_HID_SET_FEATURE and IOCTL_HID_SET_OUTPUT_REPORT as PadForge's
       analog keyboard channel sends them, the report padded past its length
       (AnalogKeyboardHid.cs 738-751): the device gets the report at its own
       length, and the count is 0. */
    uint8_t padded[32];
    memset(padded, 0xEE, sizeof padded);
    for (int i = 0; i < 17; i++)
        padded[i] = (uint8_t)(i ? 0x80 + i : 3);
    int sets = s.sets;
    back = 7;
    check(DeviceIoControl(h, IOCTL_HID_SET_FEATURE, padded, sizeof padded, NULL, 0, &back, NULL) && back == 0,
          "numbered: IOCTL_HID_SET_FEATURE succeeds and counts 0 (%u)", back);
    check(s.sets == sets + 1 && s.set_number == 3 && s.set_type == UHID_FEATURE_REPORT && s.set_size == 17
              && !memcmp(s.set, padded, 17),
          "numbered: the device got feature report 3 at 17 bytes (%d bytes)", s.set_size);
    memset(&ov, 0, sizeof ov);
    n = 7;
    r = DeviceIoControl(h, IOCTL_HID_SET_FEATURE, padded, sizeof padded, NULL, 0, NULL, &ov);
    check(r && GetOverlappedResult(h, &ov, &n, 0) && n == 0 && s.sets == sets + 2,
          "numbered: with an OVERLAPPED the set's result counts 0 (%u)", n);
    sets = s.sets;
    check(!DeviceIoControl(h, IOCTL_HID_SET_FEATURE, padded, 16, NULL, 0, &back, NULL) && errno == ERROR_INVALID_PARAMETER,
          "numbered: a 16-byte feature report to set is refused");
    padded[0] = 1;
    check(!DeviceIoControl(h, IOCTL_HID_SET_FEATURE, padded, sizeof padded, NULL, 0, &back, NULL)
              && errno == ERROR_INVALID_PARAMETER,
          "numbered: there is no feature report 1 to set");
    check(!DeviceIoControl(h, IOCTL_HID_SET_FEATURE, NULL, 0, NULL, 0, &back, NULL) && errno == ERROR_INVALID_USER_BUFFER,
          "numbered: a set with no buffer is refused");
    check(s.sets == sets, "numbered: no refused set reached the device");
    memset(padded, 0xEE, sizeof padded);
    for (int i = 0; i < 9; i++)
        padded[i] = (uint8_t)(i ? 0x90 + i : 2);
    outputs = s.outputs;
    back = 7;
    check(DeviceIoControl(h, IOCTL_HID_SET_OUTPUT_REPORT, padded, sizeof padded, NULL, 0, &back, NULL) && back == 0,
          "numbered: IOCTL_HID_SET_OUTPUT_REPORT succeeds and counts 0 (%u)", back);
    check(wait_for(&s, &s.outputs, outputs + 1, 1000) && s.output_type == UHID_OUTPUT_REPORT && s.output_size == 9
              && !memcmp(s.output, padded, 9),
          "numbered: the device got output report 2 at 9 bytes (%d bytes)", s.output_size);
    /* Same window: a get still answers as before the sets, and any other
       request is still refused. */
    for (int i = 0; i < 17; i++)
        s.answer[i] = (uint8_t)(i ? 0x30 + i : 3);
    s.answer_size = 17;
    memset(feature, 0, sizeof feature);
    feature[0] = 3;
    back = 0;
    check(DeviceIoControl(h, IOCTL_HID_GET_FEATURE, NULL, 0, feature, 17, &back, NULL) && back == 17
              && !memcmp(feature, s.answer, 17),
          "numbered: after the sets IOCTL_HID_GET_FEATURE still gives 17 bytes (%u)", back);
    check(!DeviceIoControl(h, 0x000B0003u, NULL, 0, feature, sizeof feature, &back, NULL) && errno == ERROR_NOT_SUPPORTED,
          "numbered: any other request is still refused");

    /* The input queue: a count must be 2 to 512, a flush drops the
       reports that wait, and a read pending when a report came keeps it. */
    check(!HidD_SetNumInputBuffers(h, 1) && errno == ERROR_INVALID_PARAMETER && !HidD_SetNumInputBuffers(h, 513)
              && errno == ERROR_INVALID_PARAMETER,
          "numbered: 1 or 513 input buffers are refused");
    report[1] = 31;
    side_input(&s, report, 9);
    report[1] = 32;
    side_input(&s, report, 9);
    usleep(20000);
    memset(&ov, 0, sizeof ov);
    r = ReadFile(h, buffer, sizeof buffer, &n, &ov);
    check(r && n == 9 && buffer[1] == 31, "numbered: of two reports sent, a read gets the first (result %d, byte 1 %u)", r,
          buffer[1]);
    check(HidD_FlushQueue(h), "numbered: the queue flushes");
    memset(&ov, 0, sizeof ov);
    r = ReadFile(h, buffer, sizeof buffer, &n, &ov);
    e = (DWORD)errno;
    check(!r && e == ERROR_IO_PENDING, "numbered: after the flush a read waits (result %d, error %u)", r, e);
    report[1] = 33;
    side_input(&s, report, 9);
    usleep(20000);
    check(HidD_SetNumInputBuffers(h, 64), "numbered: 64 input buffers");
    r = GetOverlappedResult(h, &ov, &n, 0);
    check(r && n == 9 && buffer[1] == 33,
          "numbered: the read pending when a report came keeps it, and the flushed second report is gone (result %d, %u bytes, byte 1 %u)",
          r, n, buffer[1]);
    memset(&ov, 0, sizeof ov);
    r = ReadFile(h, buffer, sizeof buffer, &n, &ov);
    e = (DWORD)errno;
    check(!r && e == ERROR_IO_PENDING, "numbered: no other report waits (result %d, error %u)", r, e);
    check(CancelIoEx(h, &ov), "numbered: the last read cancels");

    check(CloseHandle(h), "numbered: closed");
    side_destroy(&s);
}

/* How many of this process's descriptors name a path. */
static int fd_links(const char *path)
{
    DIR *dir = opendir("/proc/self/fd");
    if (!dir)
        return -1;
    int n = 0;
    for (struct dirent *e = readdir(dir); e; e = readdir(dir)) {
        char link[PATH_MAX], target[PATH_MAX];
        if (e->d_name[0] == '.')
            continue;
        snprintf(link, sizeof link, "/proc/self/fd/%s", e->d_name);
        ssize_t k = readlink(link, target, sizeof target - 1);
        if (k <= 0)
            continue;
        target[k] = 0;
        n += !strcmp(target, path);
    }
    closedir(dir);
    return n;
}

static int all_bytes(const void *p, int value, size_t n)
{
    const uint8_t *b = p;
    for (size_t i = 0; i < n; i++)
        if (b[i] != (uint8_t)value)
            return 0;
    return 1;
}

/* Reads whose number closed under them, under 1209:0003 with the Apex 6
   receiver's descriptor. .NET closes a SafeFileHandle with close() and
   never calls CloseHandle (dotnet/runtime release/10.0 at 77a1a81,
   SafeFileHandle.Unix.cs 126-152 and System.Native pal_io.c 344-349), so
   HidReportChannel's number can close while a read is pending and come
   back for another file. Each case here closes the number with close(), as
   .NET does. A read left that way must not be written to, must let its
   node go and must not answer for a later read. A read on a handle of its
   own runs through the cases as the control. */
static void closed_number_part(void)
{
    struct side s;
    char uniq[32], node[64];
    snprintf(uniq, sizeof uniq, "hidtest-%d-c", (int)getpid());
    uint8_t report[32], second[32];
    for (int i = 0; i < 32; i++) {
        report[i] = (uint8_t)(0xC0 + i);
        second[i] = (uint8_t)(0x30 + i);
    }
    if (side_create(&s, apex6, 0x0003, uniq) != 0 || node_of(uniq, node, sizeof node) != 0
        || side_settle(&s, node, report, 32) != 0) {
        check(0, "closed: the uhid device and its node");
        return;
    }
    int closes = s.closes;
    DWORD n = 0;
    HANDLE live = open_node(node, GENERIC_READ_ACCESS);
    OVERLAPPED live_ov, other;
    memset(&live_ov, 0, sizeof live_ov);
    memset(&other, 0, sizeof other);
    uint8_t live_buffer[64];
    check(valid(live) && !ReadFile(live, live_buffer, sizeof live_buffer, NULL, &live_ov) && errno == ERROR_IO_PENDING,
          "closed: the control's read pends on a handle of its own");
    OVERLAPPED *ov = calloc(1, sizeof *ov);
    uint8_t *old = malloc(64);

    /* The number stays closed. */
    HANDLE h = open_node(node, GENERIC_READ_ACCESS);
    int fd = (int)(intptr_t)h;
    check(valid(h) && !ReadFile(h, old, 64, NULL, ov) && errno == ERROR_IO_PENDING, "closed: a read pends");
    close(fd);
    memset(ov, 0x5C, sizeof *ov);
    memset(old, 0x5C, 64);
    check(!CancelIoEx(live, &other) && errno == ERROR_NOT_FOUND, "closed: a cancel naming another OVERLAPPED finds nothing");
    /* The control and the duplicate its pending read holds. */
    int links = fd_links(node);
    check(links == 2, "closed: the read lets its node go (%d descriptors on the node)", links);
    side_input(&s, report, 32);
    check(BoxWaitIo(live, &live_ov, 1000) && GetOverlappedResult(live, &live_ov, &n, 0) && n == 33
              && !memcmp(live_buffer + 1, report, 32),
          "closed: the control's read gets the report");
    check(all_bytes(ov, 0x5C, sizeof *ov) && all_bytes(old, 0x5C, 64), "closed: the read's OVERLAPPED and buffer are untouched");

    /* The number comes back for another file. */
    h = open_node(node, GENERIC_READ_ACCESS);
    fd = (int)(intptr_t)h;
    memset(ov, 0, sizeof *ov);
    check(valid(h) && !ReadFile(h, old, 64, NULL, ov) && errno == ERROR_IO_PENDING, "closed: a second read pends");
    int null = open("/dev/null", O_RDONLY | O_CLOEXEC);
    check(null >= 0 && dup2(null, fd) == fd, "closed: its number now names /dev/null");
    close(null);
    memset(ov, 0x5C, sizeof *ov);
    memset(old, 0x5C, 64);
    BOOL r = CancelIoEx(h, NULL);
    DWORD e = (DWORD)errno;
    check(!r && e == ERROR_NOT_FOUND, "closed: a cancel on that number finds no read (result %d, error %u)", r, r ? 0 : e);
    check(all_bytes(ov, 0x5C, sizeof *ov) && all_bytes(old, 0x5C, 64), "closed: the read it left is untouched");
    links = fd_links(node);
    check(links == 1, "closed: and its node is let go (%d descriptors on the node)", links);
    close(fd);

    /* The number comes back for the same node, and a new read takes the
       same OVERLAPPED, as a block freed and allocated again can. */
    h = open_node(node, GENERIC_READ_ACCESS);
    fd = (int)(intptr_t)h;
    memset(ov, 0, sizeof *ov);
    check(valid(h) && !ReadFile(h, old, 64, NULL, ov) && errno == ERROR_IO_PENDING, "closed: a third read pends");
    close(fd);
    HANDLE again = open_node(node, GENERIC_READ_ACCESS);
    if (valid(again) && (int)(intptr_t)again != fd) {
        dup2((int)(intptr_t)again, fd);
        close((int)(intptr_t)again);
        again = (HANDLE)(intptr_t)fd;
    }
    check(valid(again) && (int)(intptr_t)again == fd, "closed: a new open of the node has the number");
    memset(old, 0x5C, 64);
    uint8_t fresh[64];
    memset(fresh, 0, sizeof fresh);
    memset(ov, 0, sizeof *ov);
    check(!ReadFile(again, fresh, sizeof fresh, NULL, ov) && errno == ERROR_IO_PENDING,
          "closed: a read on it pends under the same OVERLAPPED");
    side_input(&s, second, 32);
    check(BoxWaitIo(again, ov, 1000), "closed: its wait ends");
    n = 0;
    r = GetOverlappedResult(again, ov, &n, 0);
    e = (DWORD)errno;
    check(r && n == 33 && fresh[0] == 0 && !memcmp(fresh + 1, second, 32),
          "closed: it gets the report (result %d, error %u, %u bytes)", r, r ? 0 : e, n);
    check(all_bytes(old, 0x5C, 64), "closed: the read the close left is untouched");
    check(CloseHandle(again), "closed: the new handle closes");

    /* A read with no OVERLAPPED waits on another thread while its number
       closes. It ends as canceled, as CloseHandle ends it. */
    h = open_node(node, GENERIC_READ_ACCESS);
    fd = (int)(intptr_t)h;
    struct blocking_read b;
    memset(&b, 0, sizeof b);
    b.h = h;
    pthread_t t;
    pthread_create(&t, NULL, blocking_read_main, &b);
    usleep(100000);
    close(fd);
    int64_t t0 = mono_ns();
    while (!__atomic_load_n(&b.done, __ATOMIC_ACQUIRE) && mono_ns() - t0 < 500000000)
        usleep(5000);
    int ended = __atomic_load_n(&b.done, __ATOMIC_ACQUIRE);
    if (!ended)
        side_input(&s, report, 32);
    pthread_join(t, NULL);
    check(ended && !b.result && b.error == ERROR_OPERATION_ABORTED,
          "closed: a waiting read with no OVERLAPPED ends canceled within 500 ms (ended %d, result %d, error %u)", ended,
          b.result, b.error);

    free(ov);
    free(old);
    check(CloseHandle(live), "closed: the control's handle closes");
    links = fd_links(node);
    check(links == 0, "closed: no descriptor on the node is left (%d)", links);
    check(wait_for(&s, &s.closes, closes + 1, 1000), "closed: the device sees its last close");
    side_destroy(&s);
}

/* The Apex 6 receiver's descriptor with a 16-byte feature report and no
   Report ID, under 1209:0004. usbhid counts byte 0 in a GET_REPORT of a
   report with no ID and puts the report after it (drivers/hid/usbhid/
   hid-core.c, usbhid_get_raw_report), so the device side answers 0 and
   the 16 bytes, as a USB device reaches hidraw. Windows leaves byte 0 out
   of IOCTL_HID_GET_FEATURE's count for such a report, and hidapi adds it
   back (the SDL fork's src/hidapi/windows/hid.c 1987-1992 at 7bd9f13988),
   as PadForge's HidReportChannel.GetFeatureCounted does. */
static const char unnumbered_feature_rd[] = "06a0ff0901a1010903150026ff007508952081020905150026ff00750895209102"
                                            "09099510b102c0";

static void unnumbered_feature_part(void)
{
    struct side s;
    char uniq[32], node[64];
    snprintf(uniq, sizeof uniq, "hidtest-%d-d", (int)getpid());
    uint8_t report[32];
    for (int i = 0; i < 32; i++)
        report[i] = (uint8_t)(0x90 + i);
    if (side_create(&s, unnumbered_feature_rd, 0x0004, uniq) != 0 || node_of(uniq, node, sizeof node) != 0
        || side_settle(&s, node, report, 32) != 0) {
        check(0, "feature: the uhid device and its node");
        return;
    }
    HANDLE h = open_node(node, GENERIC_READ_ACCESS | GENERIC_WRITE_ACCESS);
    void *pp = NULL;
    HIDP_CAPS caps;
    memset(&caps, 0, sizeof caps);
    check(valid(h) && HidD_GetPreparsedData(h, &pp) && HidP_GetCaps(pp, &caps) == HIDP_STATUS_SUCCESS
              && caps.InputReportByteLength == 33 && caps.OutputReportByteLength == 33 && caps.FeatureReportByteLength == 17,
          "feature: caps 33, 33, 17");
    HidD_FreePreparsedData(pp);
    s.answer[0] = 0;
    for (int i = 1; i < 17; i++)
        s.answer[i] = (uint8_t)(0x70 + i);
    s.answer_size = 17;
    uint8_t feature[32];
    memset(feature, 0xEE, sizeof feature);
    feature[0] = 0;
    DWORD back = 0;
    check(DeviceIoControl(h, IOCTL_HID_GET_FEATURE, NULL, 0, feature, 17, &back, NULL) && back == 16
              && !memcmp(feature, s.answer, 17),
          "feature: IOCTL_HID_GET_FEATURE counts 16, byte 0 left out (%u)", back);
    check(s.gets == 1 && s.get_number == 0 && s.get_type == UHID_FEATURE_REPORT, "feature: the device was asked for feature 0");
    OVERLAPPED ov;
    memset(&ov, 0, sizeof ov);
    DWORD n = 0;
    memset(feature, 0xEE, sizeof feature);
    feature[0] = 0;
    BOOL r = DeviceIoControl(h, IOCTL_HID_GET_FEATURE, NULL, 0, feature, 17, NULL, &ov);
    check(r && GetOverlappedResult(h, &ov, &n, 1) && n == 16 && !memcmp(feature, s.answer, 17),
          "feature: with an OVERLAPPED its result counts 16 (%u)", n);
    memset(feature, 0xEE, sizeof feature);
    feature[0] = 0;
    check(HidD_GetFeature(h, feature, 17) && !memcmp(feature, s.answer, 17), "feature: HidD_GetFeature gives 0 then the 16 bytes");
    check(!HidD_GetFeature(h, feature, 16) && errno == ERROR_INVALID_PARAMETER, "feature: a 16-byte buffer is refused");
    /* Byte 0 that names no report on a device that numbers none: the
       device is asked for report 0 and the caller's byte comes back as it
       went in, as Wine's hidraw bridge leaves it (bus_udev.c 402-410). */
    int asked = s.gets;
    memset(feature, 0xEE, sizeof feature);
    feature[0] = 0x07;
    check(HidD_GetFeature(h, feature, 17) && feature[0] == 0x07 && !memcmp(feature + 1, s.answer + 1, 16),
          "feature: byte 0 of 7 is kept and the 16 bytes follow it");
    check(s.gets == asked + 1 && s.get_number == 0, "feature: the device was asked for feature 0 again");
    memset(feature, 0xEE, sizeof feature);
    feature[0] = 0x07;
    back = 0;
    check(DeviceIoControl(h, IOCTL_HID_GET_FEATURE, NULL, 0, feature, 17, &back, NULL) && back == 16
              && feature[0] == 0x07 && !memcmp(feature + 1, s.answer + 1, 16),
          "feature: IOCTL_HID_GET_FEATURE keeps byte 0 of 7 and counts 16 (%u)", back);
    check(CloseHandle(h), "feature: closed");
    side_destroy(&s);
}

/* Two top-level collections under 1209:0005: FF00:0001 with input report 1
   and output report 2 of 8 bytes, and FF01:0002 with input report 3 of 4
   bytes and feature report 4 of 16. Windows opens each collection on a
   path of its own with its own lengths (Wine's hidparse.sys builds one
   preparsed data per collection, and hidclass.sys gives each collection's
   reads that collection's input length, device.c 217-290). The box opens
   the one hidraw node. Opened by the node's own path, its caps are the
   first collection's usage with the longest report of each type in the
   node, and a read gives every collection's reports at the longest input
   length. Opened by a collection's path, the node's with &col and the
   collection's place, it is that collection alone, as Windows opens it.
   These checks hold the box to both. */
static const char two_collections_rd[] = "0600ff0901a10185010901150026ff007508950881028502090295089102c0"
                                         "0601ff0902a10185030903150026ff00750895048102850409049510b102c0";

static void two_collections_part(void)
{
    struct side s;
    char uniq[32], node[64];
    snprintf(uniq, sizeof uniq, "hidtest-%d-e", (int)getpid());
    uint8_t first[9] = { 1, 11, 12, 13, 14, 15, 16, 17, 18 }, third[5] = { 3, 31, 32, 33, 34 };
    if (side_create(&s, two_collections_rd, 0x0005, uniq) != 0 || node_of(uniq, node, sizeof node) != 0
        || side_settle(&s, node, first, 9) != 0) {
        check(0, "collections: the uhid device and its node");
        return;
    }
    HANDLE h = open_node(node, GENERIC_READ_ACCESS | GENERIC_WRITE_ACCESS);
    void *pp = NULL;
    HIDP_CAPS caps;
    memset(&caps, 0, sizeof caps);
    check(valid(h) && HidD_GetPreparsedData(h, &pp) && HidP_GetCaps(pp, &caps) == HIDP_STATUS_SUCCESS,
          "collections: preparsed data and caps");
    HidD_FreePreparsedData(pp);
    check(caps.UsagePage == 0xFF00 && caps.Usage == 1, "collections: the first collection's usage, FF00:0001 (%04X:%04X)",
          caps.UsagePage, caps.Usage);
    check(caps.InputReportByteLength == 9 && caps.OutputReportByteLength == 9 && caps.FeatureReportByteLength == 17,
          "collections: the node's longest reports, 9, 9, 17 (%u, %u, %u)", caps.InputReportByteLength,
          caps.OutputReportByteLength, caps.FeatureReportByteLength);
    check(caps.NumberLinkCollectionNodes == 2 && caps.NumberInputValueCaps == 2 && caps.NumberOutputValueCaps == 1
              && caps.NumberFeatureValueCaps == 1,
          "collections: two collections, input values 2, output 1, feature 1");

    uint8_t buffer[64];
    DWORD n = 0;
    OVERLAPPED ov;
    memset(&ov, 0, sizeof ov);
    side_input(&s, third, 5);
    usleep(20000);
    memset(buffer, 0xEE, sizeof buffer);
    BOOL r = ReadFile(h, buffer, sizeof buffer, &n, &ov);
    check(r && n == 9 && !memcmp(buffer, third, 5) && all_bytes(buffer + 5, 0, 4),
          "collections: report 3 reads as 9 bytes, the report then zeros (result %d, %u bytes)", r, n);
    side_input(&s, first, 9);
    usleep(20000);
    memset(buffer, 0xEE, sizeof buffer);
    r = ReadFile(h, buffer, sizeof buffer, &n, &ov);
    check(r && n == 9 && !memcmp(buffer, first, 9), "collections: report 1 reads as its 9 bytes");
    check(!ReadFile(h, buffer, 8, NULL, &ov) && errno == ERROR_INVALID_USER_BUFFER, "collections: an 8-byte buffer is refused");

    for (int i = 0; i < 17; i++)
        s.answer[i] = (uint8_t)(i ? 0x50 + i : 4);
    s.answer_size = 17;
    uint8_t feature[32];
    memset(feature, 0, sizeof feature);
    feature[0] = 4;
    check(HidD_GetFeature(h, feature, 17) && !memcmp(feature, s.answer, 17), "collections: feature report 4 on the same handle");
    uint8_t out[9] = { 2, 21, 22, 23, 24, 25, 26, 27, 28 };
    DWORD written = 0;
    check(WriteFile(h, out, 9, &written, NULL) && written == 9 && wait_for(&s, &s.outputs, 1, 1000) && s.output_size == 9
              && !memcmp(s.output, out, 9),
          "collections: output report 2 goes out at 9 bytes");
    check(CloseHandle(h), "collections: closed");

    char one[80];
    snprintf(one, sizeof one, "%s&col02", node);
    h = open_node(one, GENERIC_READ_ACCESS | GENERIC_WRITE_ACCESS);
    pp = NULL;
    memset(&caps, 0, sizeof caps);
    check(valid(h) && HidD_GetPreparsedData(h, &pp) && HidP_GetCaps(pp, &caps) == HIDP_STATUS_SUCCESS,
          "collections: the second by its own path, preparsed data and caps");
    HidD_FreePreparsedData(pp);
    check(caps.UsagePage == 0xFF01 && caps.Usage == 2 && caps.InputReportByteLength == 5 && caps.OutputReportByteLength == 0
              && caps.FeatureReportByteLength == 17,
          "collections: the second's usage and lengths, FF01:0002, 5, 0, 17 (%04X:%04X, %u, %u, %u)", caps.UsagePage,
          caps.Usage, caps.InputReportByteLength, caps.OutputReportByteLength, caps.FeatureReportByteLength);
    memset(feature, 0, sizeof feature);
    feature[0] = 4;
    check(HidD_GetFeature(h, feature, 17) && !memcmp(feature, s.answer, 17), "collections: the second's feature report 4");
    check(!WriteFile(h, out, 9, &written, NULL) && errno == ERROR_INVALID_PARAMETER,
          "collections: the second refuses the first's output report 2");
    CloseHandle(h);
    snprintf(one, sizeof one, "%s&col01", node);
    h = open_node(one, GENERIC_READ_ACCESS | GENERIC_WRITE_ACCESS);
    pp = NULL;
    memset(&caps, 0, sizeof caps);
    check(valid(h) && HidD_GetPreparsedData(h, &pp) && HidP_GetCaps(pp, &caps) == HIDP_STATUS_SUCCESS,
          "collections: the first by its own path, preparsed data and caps");
    check(caps.UsagePage == 0xFF00 && caps.Usage == 1 && caps.InputReportByteLength == 9 && caps.OutputReportByteLength == 9
              && caps.FeatureReportByteLength == 0,
          "collections: the first's usage and lengths, FF00:0001, 9, 9, 0 (%04X:%04X, %u, %u, %u)", caps.UsagePage,
          caps.Usage, caps.InputReportByteLength, caps.OutputReportByteLength, caps.FeatureReportByteLength);
    HidD_FreePreparsedData(pp);
    CloseHandle(h);
    snprintf(one, sizeof one, "%s&col03", node);
    check(!valid(open_node(one, GENERIC_READ_ACCESS)) && errno == ERROR_FILE_NOT_FOUND,
          "collections: a third, which the node has not, does not open");
    side_destroy(&s);
}

/* ---- Part 3: Raw Input's HID collections ---- */

/* The touchpad of a Dell XPS 13 9360 and an XP-Pen Artist Pro 16 (Gen 2),
   as hid-tools recorded them (tests_kernel/test_multitouch.py 3094-3130 and
   tests_kernel/test_tablet.py 2067-2080 at f4a3253). The touchpad has a
   mouse (report 2), the touchpad (report 3: five contacts of five bytes,
   then the scan time, the contact count and the button), its configuration
   and a vendor collection. */
static const char xps_touchpad[] =
    "05010902a10185020901a100050919012902150025017501950281029506810105010930"
    "09311581257f750895028106c0c0050d0905a1018503050d0922a1021500250109470942"
    "950275018102950175032505095181027501950381030501150026c0047510550e651109"
    "30350046f5039501810246360226a80209318102c0050d0922a102150025010947094295"
    "0275018102950175032505095181027501950381030501150026c0047510550e65110930"
    "350046f5039501810246360226a80209318102c0050d0922a10215002501094709429502"
    "75018102950175032505095181027501950381030501150026c0047510550e6511093035"
    "0046f5039501810246360226a80209318102c0050d0922a1021500250109470942950275"
    "018102950175032505095181027501950381030501150026c0047510550e651109303500"
    "46f5039501810246360226a80209318102c0050d0922a102150025010947094295027501"
    "8102950175032505095181027501950381030501150026c0047510550e65110930350046"
    "f5039501810246360226a80209318102c0050d550c66011047ffff000027ffff00007510"
    "9501095681020954257f95017508810205090901250175019501810295078103050d8508"
    "0955095975049502250fb102850d09607501950115002501b1029507b10385070600ff09"
    "c5150026ff007508960001b102c0050d090ea10185040922a10209521500250a75089501"
    "b102c00922a100850609570958750195022501b1029506b103c0c00600ff0901a1018509"
    "0902150026ff00750895149102850a0903150026ff00750895149102850b0904150026ff"
    "007508953d8102850c0905150026ff007508953d8102850f0906150026ff0075089503b1"
    "02850e0907150026ff0075089501b102c0";
static const char xppen_pen[] =
    "050d0902a10185070920a100094209440945093c15002501750195048102950181030932"
    "150025019501810295028103751095013500a4050109306513550d46ff3426ff7f810209"
    "3146202126ff7f8102b40930450026ff3f8142093d1581257f750895018102093e158125"
    "7f8102c0c0";
/* A keyboard's media keys alone: hid-tools' ITE keyboard's Consumer Control
   collection (tests_kernel/test_ite_keyboard.py 61-73) without its Report
   ID, so the device numbers no reports. */
static const char media_keys[] = "050c0901a10119002a3c021500263c027510950181" "00c0";

/* Each top-level collection cut from the touchpad's descriptor parses to
   its own usage and its own reports. */
static void cut_part(void)
{
    static const struct
    {
        uint16_t page, usage, input, feature;
        int report;
    } want[] = { { 0x01, 0x02, 4, 0, 2 }, { 0x0D, 0x05, 30, 257, 3 }, { 0x0D, 0x0E, 0, 2, 0 }, { 0xFF00, 0x01, 62, 4, 11 } };
    uint8_t whole[HID_MAX_DESCRIPTOR_SIZE], part[HID_MAX_DESCRIPTOR_SIZE];
    size_t n = unhex(xps_touchpad, whole, sizeof whole);
    static struct hid_layout l;
    for (int k = 0; k < 4; k++) {
        memcpy(part, whole, n);
        size_t size = cut_collection(part, n, k + 1);
        int bad = parse_layout(part, size, &l);
        check(size && !bad && l.usage_page == want[k].page && l.usage == want[k].usage &&
                  l.longest[HID_IN] == want[k].input && l.longest[HID_FEATURE] == want[k].feature &&
                  (!want[k].report || l.length[HID_IN][want[k].report] == want[k].input),
              "collection %d: page %x usage %x, input %d, feature %d", k + 1, l.usage_page, l.usage, l.longest[HID_IN],
              l.longest[HID_FEATURE]);
    }
    memcpy(part, whole, n);
    check(!cut_collection(part, n, 5), "there is no fifth collection");
    memcpy(part, whole, n);
    check(!cut_collection(part, n / 2, 3), "a descriptor cut short has no third one");
}

static double now_ms(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec * 1000 + (double)t.tv_nsec / 1e6;
}

/* A stream of reports, as PadForge sends samples to a controller's grips
   (TritonPcmSupport.cs, TritonPcmWriteRing): eight buffers with an event
   each, handed over and collected. */
enum { RING = 8 };

struct ring
{
    HANDLE h;
    OVERLAPPED ov[RING];
    uint8_t report[RING][33];
    int busy[RING], ended, failed, order;
};

/* The reports on their way, after the ended ones are taken out. */
static int ring_left(struct ring *r)
{
    int left = 0;
    for (int i = 0; i < RING; i++) {
        if (!r->busy[i])
            continue;
        if (WaitForSingleObject(r->ov[i].hEvent, 0) != 0) {
            left++;
            continue;
        }
        DWORD count = 0;
        r->busy[i] = 0;
        r->ended++;
        r->failed += !GetOverlappedResult(r->h, &r->ov[i], &count, 0) || count != 33;
    }
    return left;
}

/* Hands over the next report in order. 0 when all buffers are out. */
static int ring_put(struct ring *r)
{
    if (ring_left(r) == RING)
        return 0;
    int i = 0;
    while (r->busy[i])
        i++;
    int order = r->order + 1;
    memcpy(r->report[i] + 1, &order, sizeof order);
    ResetEvent(r->ov[i].hEvent);
    if (BoxQueueWrite(r->h, r->report[i], 33, &r->ov[i]) || errno != ERROR_IO_PENDING)
        return 0;
    r->order = order;
    return r->busy[i] = 1;
}

/* Opens the node again and again. Each open holds up every write to every
   node (drivers/hid/hidraw.c, hidraw_open), so it shows an order that a
   queue does not keep. */
static void *open_often(void *argument)
{
    const char *node = argument;
    while (node[0]) {
        int fd = open(node, O_RDWR | O_CLOEXEC);
        usleep(3000);
        if (fd >= 0)
            close(fd);
        usleep(3000);
    }
    return NULL;
}

/* Reports through the queue: their order, their ends, a WriteFile among
   them, a close and a device that goes. */
static void stream_part(void)
{
    static struct side s;
    static struct ring r;
    const char *every = getenv("UHID_VHCI_TURN_US");
    int turn_us = every ? atoi(every) : 0;
    char uniq[32], node[64];
    snprintf(uniq, sizeof uniq, "hidtest-%d-i", (int)getpid());
    if (side_create(&s, apex6, 0x0009, uniq) != 0 || node_of(uniq, node, sizeof node) != 0) {
        check(0, "stream: the uhid device and its node");
        return;
    }
    memset(&r, 0, sizeof r);
    r.h = open_node(node, 0xC0000000u);
    check(valid(r.h), "stream: %s opens", node);
    for (int i = 0; i < RING; i++)
        r.ov[i].hEvent = CreateEventW(NULL, 1, 0, NULL);

    uint8_t out[33] = { 0 };
    check(!BoxQueueWrite(r.h, out, 20, &r.ov[0]) && errno == ERROR_INVALID_PARAMETER
              && WaitForSingleObject(r.ov[0].hEvent, 0) != 0,
          "stream: a buffer shorter than the report fails at once");
    check(!BoxQueueWrite((HANDLE)(intptr_t)0x7FF0, out, 33, &r.ov[0]) && errno == ERROR_INVALID_HANDLE
              && !BoxQueueWrite(r.h, out, 33, NULL) && errno == ERROR_INVALID_PARAMETER,
          "stream: no handle and no OVERLAPPED are refused");

    double begin = now_ms();
    int handed = 0;
    while (handed < RING && ring_put(&r))
        handed++;
    double took = now_ms() - begin;
    int out_now = ring_left(&r);
    check(handed == RING && took < 5, "stream: eight reports are handed over in %.2f ms", took);
    if (turn_us)
        check(out_now >= RING - 1 - (int)(took * 1000 / turn_us) && !GetOverlappedResult(r.h, &r.ov[RING - 1], NULL, 0)
                  && errno == ERROR_IO_INCOMPLETE,
              "stream: %d of them are on their way then", out_now);
    int order = r.order + 1;
    memcpy(out + 1, &order, sizeof order);
    DWORD count = 0;
    OVERLAPPED own = { 0 };
    own.hEvent = CreateEventW(NULL, 1, 0, NULL);
    BOOL went = WriteFile(r.h, out, 33, &count, &own);
    r.order = order;
    check(went && count == 33 && WaitForSingleObject(own.hEvent, 0) == 0 && ring_left(&r) == 0,
          "stream: a WriteFile returns behind the eight, whose events are all set");
    check(wait_for(&s, &s.outputs, RING + 1, 1000) && !s.out_of_order && s.last_order == order && !r.failed && r.ended == RING,
          "stream: the nine arrive in their order");
    check(s.output_size == 33 && s.output[0] == 0, "stream: at their length, with 0 for no report ID");

    ring_put(&r);
    int last = 0;
    while (!r.busy[last])
        last++;
    count = 0;
    check(GetOverlappedResult(r.h, &r.ov[last], &count, 1) && count == 33 && ring_left(&r) == 0,
          "stream: GetOverlappedResult waits for a queued report");

    /* A second and more of them, as fast as the endpoint takes them. */
    int before = s.outputs, many = turn_us ? 1000000 / turn_us : 2000;
    double from = now_ms();
    pthread_t opener;
    pthread_create(&opener, NULL, open_often, node);
    for (int i = 0; i < many;) {
        if (ring_put(&r)) {
            if (++i == 1)
                from = now_ms();
        } else
            usleep(200);
    }
    while (ring_left(&r) && now_ms() - from < 20000)
        usleep(200);
    double span = now_ms() - from;
    char kept[64];
    memcpy(kept, node, sizeof kept);
    node[0] = 0;
    pthread_join(opener, NULL);
    memcpy(node, kept, sizeof node);
    check(wait_for(&s, &s.outputs, before + many, 2000) && !s.out_of_order && !r.failed,
          "stream: %d more arrive in their order (%d not)", many, s.out_of_order);
    if (turn_us) {
        double turns = span * 1000 / turn_us;
        check(turns < many * 1.02 + 2, "stream: %d reports take %.0f turns of the endpoint", many, turns);
        /* The same with one write after the other, for comparison. */
        HANDLE plain = open_node(node, 0xC0000000u);
        from = now_ms();
        for (int i = 0; i < 200; i++) {
            order = ++r.order;
            memcpy(out + 1, &order, sizeof order);
            WriteFile(plain, out, 33, &count, NULL);
        }
        printf("     200 reports, each after the end of the one before, take %.0f turns\n",
               (now_ms() - from) * 1000 / turn_us);
        CloseHandle(plain);
    }

    /* What a close leaves behind, and what a device that went does. */
    handed = 0;
    while (handed < RING && ring_put(&r))
        handed++;
    before = s.outputs;
    begin = now_ms();
    check(CloseHandle(r.h), "stream: the handle closes with %d out", ring_left(&r));
    took = now_ms() - begin;
    int canceled = 0, ended = 0;
    for (int i = 0; i < RING; i++)
        if (WaitForSingleObject(r.ov[i].hEvent, 1000) == 0) {
            ended++;
            canceled += (uint32_t)r.ov[i].Internal == status_of(ERROR_OPERATION_ABORTED);
        }
    check(took < 5 && ended == RING && (!turn_us || canceled >= RING - 3),
          "stream: it takes %.2f ms, and every event is set, %d for a canceled report", took, canceled);
    memset(r.busy, 0, sizeof r.busy);

    r.h = open_node(node, 0xC0000000u);
    check(ring_put(&r) && WaitForSingleObject(r.ov[0].hEvent, 1000) == 0 && !ring_left(&r), "stream: a new handle has a queue of its own");
    side_destroy(&s);
    usleep(100000);
    r.failed = 0;
    int gone = ring_put(&r) || errno == ERROR_DEVICE_NOT_CONNECTED;
    WaitForSingleObject(r.ov[0].hEvent, 1000);
    ring_left(&r);
    check(gone && r.failed <= 1 && (uint32_t)r.ov[0].Internal == status_of(ERROR_DEVICE_NOT_CONNECTED),
          "stream: a report for a device that went ends with that error");
    CloseHandle(r.h);
    usleep(100000);
    int threads = 0;
    DIR *dir = opendir("/proc/self/task");
    for (struct dirent *e = dir ? readdir(dir) : NULL; e; e = readdir(dir)) {
        char folder[64], name[32];
        snprintf(folder, sizeof folder, "/proc/self/task/%.20s", e->d_name);
        threads += e->d_name[0] != '.' && read_sysfs_line(folder, "comm", name, sizeof name) > 0 && !strncmp(name, "hid writes", 10);
    }
    if (dir)
        closedir(dir);
    check(!threads && !write_queues, "stream: its threads are gone");
    for (int i = 0; i < RING; i++)
        CloseHandle(r.ov[i].hEvent);
    CloseHandle(own.hEvent);
}

static intptr_t quiet_proc(HANDLE window, uint32_t message, intptr_t wparam, intptr_t lparam)
{
    (void)window, (void)message, (void)wparam, (void)lparam;
    return 0;
}

/* This thread's next message within MS, or message 0. */
static MSG message_within(int ms)
{
    MSG m;
    memset(&m, 0, sizeof m);
    for (int t = 0; t <= ms; t += 5) {
        pthread_mutex_lock(&ui);
        struct queue *q = own_queue(1);
        int waiting = q && q->head;
        pthread_mutex_unlock(&ui);
        if (waiting) {
            GetMessageW(&m, NULL, 0, 0);
            return m;
        }
        usleep(5000);
    }
    return m;
}

static int register_usage(uint16_t page, uint16_t usage, uint32_t flags, HANDLE window)
{
    RAWINPUTDEVICE d = { page, usage, flags, window };
    return RegisterRawInputDevices(&d, 1, sizeof d);
}

/* The handles of the HID collections on a list with this product, and
   their usages in the order of the list. */
static int listed(uint32_t product, HANDLE *handle, uint16_t *page, uint16_t *usage, int max)
{
    RAWINPUTDEVICELIST list[256];
    uint32_t count = 256;
    uint32_t n = GetRawInputDeviceList(list, &count, sizeof list[0]);
    int found = 0;
    for (uint32_t i = 0; n != (uint32_t)-1 && i < n; i++) {
        RID_DEVICE_INFO info;
        uint32_t size = sizeof info;
        info.cbSize = sizeof info;
        if (list[i].dwType != RIM_TYPEHID ||
            GetRawInputDeviceInfoW(list[i].hDevice, RIDI_DEVICEINFO, &info, &size) != sizeof info ||
            info.dwType != RIM_TYPEHID || info.u.hid.dwVendorId != 0x1209 || info.u.hid.dwProductId != product)
            continue;
        if (found < max) {
            handle[found] = list[i].hDevice;
            page[found] = info.u.hid.usUsagePage;
            usage[found] = info.u.hid.usUsage;
        }
        found++;
    }
    return found;
}

/* Whether the handle's preparsed data says what the one from the path
   says. */
static void check_preparsed(const char *name, HANDLE device, uint16_t input, uint16_t feature)
{
    uint32_t size = 0;
    check(GetRawInputDeviceInfo(device, RIDI_PREPARSEDDATA, NULL, &size) == 0 && size > sizeof(struct preparsed),
          "%s: no buffer asks the preparsed data's size (%u)", name, size);
    uint32_t less = size - 1;
    char *data = malloc(size + 16);
    memset(data + size, 0x5A, 16);
    check(GetRawInputDeviceInfo(device, RIDI_PREPARSEDDATA, data, &less) == (uint32_t)-1 &&
              errno == ERROR_INSUFFICIENT_BUFFER,
          "%s: a short buffer fails", name);
    check(GetRawInputDeviceInfo(device, RIDI_PREPARSEDDATA, data, &size) == size && all_bytes(data + size, 0x5A, 16),
          "%s: the preparsed data fits its size", name);
    HIDP_CAPS caps, other;
    check(HidP_GetCaps(data, &caps) == HIDP_STATUS_SUCCESS && caps.InputReportByteLength == input &&
              caps.FeatureReportByteLength == feature,
          "%s: input length %d, feature length %d", name, caps.InputReportByteLength, caps.FeatureReportByteLength);
    WCHAR path[256];
    uint32_t chars = 256;
    GetRawInputDeviceInfoW(device, RIDI_DEVICENAME, path, &chars);
    HANDLE file = CreateFileW(path, 0, 3, NULL, 3, 0, NULL);
    void *again = NULL;
    check(valid(file) && HidD_GetPreparsedData(file, &again) && HidP_GetCaps(again, &other) == HIDP_STATUS_SUCCESS &&
              !memcmp(&caps, &other, sizeof caps),
          "%s: its name opens, with the same caps", name);
    HIDP_VALUE_CAPS mine[256], theirs[256];
    uint16_t n = 256, k = 256;
    memset(mine, 0, sizeof mine);
    memset(theirs, 0, sizeof theirs);
    uint32_t a = HidP_GetValueCaps(HID_IN, mine, &n, data), b = again ? HidP_GetValueCaps(HID_IN, theirs, &k, again) : 0;
    check(a == b && n == k && !memcmp(mine, theirs, sizeof mine), "%s: and the same value caps (%d)", name, n);
    if (again)
        HidD_FreePreparsedData(again);
    HIDD_ATTRIBUTES id;
    check(valid(file) && HidD_GetAttributes(file, &id) && id.VendorID == 0x1209, "%s: and its ids", name);
    if (valid(file))
        CloseHandle(file);
    free(data);
}

/* Reads a WM_INPUT message's record and compares its report. */
static void check_record(const char *name, const MSG *m, HANDLE device, const uint8_t *report, uint32_t n)
{
    uint8_t data[512];
    uint32_t size = 0;
    int asked = GetRawInputData((HANDLE)m->lParam, RID_INPUT, NULL, &size, sizeof(RAWINPUTHEADER)) == 0;
    uint32_t want = (uint32_t)sizeof(RAWINPUTHEADER) + 8 + n;
    check(m->message == WM_INPUT && asked && size == want, "%s: a record of %u bytes (%u)", name, want, size);
    if (size != want || GetRawInputData((HANDLE)m->lParam, RID_INPUT, data, &size, sizeof(RAWINPUTHEADER)) != want) {
        check(0, "%s: the record reads", name);
        return;
    }
    RAWINPUTHEADER h;
    uint32_t of[2];
    memcpy(&h, data, sizeof h);
    memcpy(of, data + sizeof h, sizeof of);
    check(h.dwType == RIM_TYPEHID && h.dwSize == want && h.hDevice == device && of[0] == n && of[1] == 1,
          "%s: from its device, one report of %u bytes", name, of[0]);
    check(!memcmp(data + sizeof h + sizeof of, report, n), "%s: the report's own bytes", name);
}

/* The next mouse record's motion and buttons, or -1 in flags when none
   comes. */
static int next_mouse(int ms, int *dx, int *dy, HANDLE *device)
{
    MSG m = message_within(ms);
    uint8_t data[64];
    uint32_t size = sizeof data;
    if (m.message != WM_INPUT ||
        GetRawInputData((HANDLE)m.lParam, RID_INPUT, data, &size, sizeof(RAWINPUTHEADER)) == (uint32_t)-1)
        return -1;
    RAWINPUTHEADER h;
    RAWMOUSE r;
    memcpy(&h, data, sizeof h);
    memcpy(&r, data + sizeof h, sizeof r);
    device[0] = h.hDevice;
    dx[0] = r.lLastX;
    dy[0] = r.lLastY;
    return h.dwType == RIM_TYPEMOUSE ? r.usButtonFlags : -1;
}

static void feed(struct node *d, uint16_t type, uint16_t code, int32_t value)
{
    struct input_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = type;
    ev.code = code;
    ev.value = value;
    pthread_mutex_lock(&ui);
    node_event(d, &ev);
    pthread_mutex_unlock(&ui);
}

/* A finger in a slot, or its lift with id -1. */
static void finger(struct node *d, int slot, int id, int x, int y)
{
    feed(d, EV_ABS, ABS_MT_SLOT, slot);
    feed(d, EV_ABS, ABS_MT_TRACKING_ID, id);
    if (id >= 0) {
        feed(d, EV_ABS, ABS_MT_POSITION_X, x);
        feed(d, EV_ABS, ABS_MT_POSITION_Y, y);
    }
}

/* The wheel's units in the list for the program itself, and in how many
   entries. Empties the list, whose reader would wait for one. */
static int list_wheel(int *turns)
{
    int units = 0;
    *turns = 0;
    pthread_mutex_lock(&told_lock);
    for (; told_count; told_count--) {
        if (told[told_first].step == INPUT_WHEEL) {
            units += told[told_first].y;
            ++*turns;
        }
        told_first = (told_first + 1) % INPUT_ROOM;
    }
    pthread_mutex_unlock(&told_lock);
    return units;
}

/* A touchpad's pointer, from the kernel's events: a pad of 101 by 57 mm at
   12 units to a millimeter, with no device behind it. */
static void pointer_part(void)
{
    WNDCLASSEXW c;
    memset(&c, 0, sizeof c);
    c.cbSize = sizeof c;
    c.lpfnWndProc = quiet_proc;
    static const WCHAR name[] = { 'p', 'a', 'd', 0 };
    c.lpszClassName = name;
    RegisterClassExW(&c);
    HANDLE window = CreateWindowExW(0, name, NULL, 0, 0, 0, 0, 0, HWND_MESSAGE, NULL, NULL, NULL), device = window;
    check(register_usage(0x01, 0x02, RIDEV_INPUTSINK, window), "pointer: the mouse registers");
    struct node *d = calloc(1, sizeof *d);
    struct pad *p = d->pad = calloc(1, sizeof *p);
    d->fd = d->mirror = -1;
    p->click_pad = 1;
    p->units_x = p->units_y = 12;
    p->width = 1216 / 12.0;
    p->height = 680 / 12.0;
    for (int i = 0; i < PAD_SLOTS; i++)
        p->touch[i].id = p->touch[i].last_id = -1;
    pthread_mutex_lock(&ui);
    d->id = next_node++;
    struct node **tail = &nodes;
    while (*tail)
        tail = &(*tail)->next;
    (*tail) = d;
    pthread_mutex_unlock(&ui);
    int dx = 0, dy = 0;
    finger(d, 0, 1, 300, 200);
    feed(d, EV_SYN, SYN_REPORT, 0);
    check(next_mouse(50, &dx, &dy, &device) == -1, "pointer: a finger that lands moves nothing");
    finger(d, 0, 1, 324, 188);
    feed(d, EV_SYN, SYN_REPORT, 0);
    int flags = next_mouse(200, &dx, &dy, &device);
    check(flags == 0 && dx == 78 && dy == -39 && !device, "pointer: 2 mm right and 1 mm up are 78 and -39 counts (%d %d)", dx, dy);
    feed(d, EV_KEY, BTN_LEFT, 1);
    feed(d, EV_SYN, SYN_REPORT, 0);
    flags = next_mouse(200, &dx, &dy, &device);
    check(flags == 1 && !device, "pointer: a press clicks left, from no device (%d)", flags);
    feed(d, EV_KEY, BTN_LEFT, 0);
    feed(d, EV_SYN, SYN_REPORT, 0);
    check(next_mouse(200, &dx, &dy, &device) == 2, "pointer: and its release lets go");
    finger(d, 1, 2, 500, 240);
    feed(d, EV_SYN, SYN_REPORT, 0);
    feed(d, EV_KEY, BTN_LEFT, 1);
    feed(d, EV_SYN, SYN_REPORT, 0);
    check(next_mouse(200, &dx, &dy, &device) == 4, "pointer: two fingers press right");
    feed(d, EV_KEY, BTN_LEFT, 0);
    feed(d, EV_SYN, SYN_REPORT, 0);
    check(next_mouse(200, &dx, &dy, &device) == 8, "pointer: and let go");
    winshim_input_listen(1);
    finger(d, 0, 1, 336, 200);
    finger(d, 1, 2, 512, 252);
    feed(d, EV_SYN, SYN_REPORT, 0);
    check(next_mouse(50, &dx, &dy, &device) == -1, "pointer: two fingers that slide send nothing");
    int turns = 0, wheel = list_wheel(&turns);
    check(wheel == 12 && turns == 1, "list: a slide of 1 mm toward the user turns the wheel by 12 (%d in %d)", wheel, turns);
    finger(d, 0, 1, 340, 199);
    feed(d, EV_SYN, SYN_REPORT, 0);
    wheel = list_wheel(&turns);
    check(!wheel && !turns, "list: half a unit away waits (%d in %d)", wheel, turns);
    finger(d, 1, 2, 520, 245);
    feed(d, EV_SYN, SYN_REPORT, 0);
    wheel = list_wheel(&turns);
    check(wheel == -4 && turns == 1, "list: and is not lost (%d in %d)", wheel, turns);
    feed(d, EV_KEY, BTN_LEFT, 1);
    finger(d, 0, 1, 340, 299);
    finger(d, 1, 2, 520, 345);
    feed(d, EV_SYN, SYN_REPORT, 0);
    feed(d, EV_KEY, BTN_LEFT, 0);
    feed(d, EV_SYN, SYN_REPORT, 0);
    finger(d, 1, -1, 0, 0);
    feed(d, EV_SYN, SYN_REPORT, 0);
    finger(d, 0, 1, 340, 399);
    feed(d, EV_SYN, SYN_REPORT, 0);
    finger(d, 1, 9, 600, 100);
    feed(d, EV_SYN, SYN_REPORT, 0);
    wheel = list_wheel(&turns);
    check(!wheel && !turns, "list: neither a press, one finger nor one that lands turns it (%d in %d)", wheel, turns);
    winshim_input_listen(0);
    while (next_mouse(50, &dx, &dy, &device) != -1) {
    }
    finger(d, 0, -1, 0, 0);
    finger(d, 1, -1, 0, 0);
    feed(d, EV_SYN, SYN_REPORT, 0);
    check(next_mouse(300, &dx, &dy, &device) == -1, "pointer: nor does their lift");
    finger(d, 0, 3, 1000, 650);
    feed(d, EV_SYN, SYN_REPORT, 0);
    feed(d, EV_KEY, BTN_LEFT, 1);
    feed(d, EV_SYN, SYN_REPORT, 0);
    check(next_mouse(200, &dx, &dy, &device) == 4, "pointer: one finger in the bottom right area presses right");
    feed(d, EV_KEY, BTN_LEFT, 0);
    finger(d, 0, -1, 0, 0);
    feed(d, EV_SYN, SYN_REPORT, 0);
    check(next_mouse(200, &dx, &dy, &device) == 8 && next_mouse(300, &dx, &dy, &device) == -1,
          "pointer: and lets go with no tap after it");
    int64_t before = pad_now();
    finger(d, 0, 4, 400, 300);
    feed(d, EV_SYN, SYN_REPORT, 0);
    usleep(40000);
    finger(d, 0, -1, 0, 0);
    feed(d, EV_SYN, SYN_REPORT, 0);
    wake_reader();
    check(next_mouse(200, &dx, &dy, &device) == 1, "pointer: a tap clicks left");
    flags = next_mouse(600, &dx, &dy, &device);
    int held = (int)(pad_now() - before) - 40;
    check(flags == 2 && held >= PAD_DRAG_HOLD_MS && held < PAD_DRAG_HOLD_MS + 60, "pointer: for %d ms", held);
    for (int k = 0; k < 2; k++)
        finger(d, k, 5 + k, 400 + 100 * k, 300);
    feed(d, EV_SYN, SYN_REPORT, 0);
    finger(d, 0, -1, 0, 0);
    finger(d, 1, -1, 0, 0);
    feed(d, EV_SYN, SYN_REPORT, 0);
    wake_reader();
    check(next_mouse(200, &dx, &dy, &device) == 4 && next_mouse(300, &dx, &dy, &device) == 8,
          "pointer: a tap of two fingers clicks right");
    usleep(200000);
    pthread_mutex_lock(&ui);
    p->tap = p->sent = PAD_LEFT;
    p->tap_until = pad_now() - 1;
    int late = pad_wait();
    p->tap = p->sent = 0;
    int none = pad_wait();
    pthread_mutex_unlock(&ui);
    check(late == 0 && none == -1, "pointer: a click whose time ran out is let go at once (%d %d)", late, none);
    finger(d, 0, 8, 400, 300);
    feed(d, EV_KEY, BTN_LEFT, 1);
    feed(d, EV_SYN, SYN_REPORT, 0);
    check(next_mouse(200, &dx, &dy, &device) == 1, "pointer: a press");
    pthread_mutex_lock(&ui);
    pad_leaves(d);
    for (tail = &nodes; *tail != d;)
        tail = &(*tail)->next;
    (*tail) = d->next;
    pthread_mutex_unlock(&ui);
    check(next_mouse(200, &dx, &dy, &device) == 2, "pointer: that a touchpad which leaves lets go of");
    register_usage(0x01, 0x02, RIDEV_REMOVE, NULL);
}

/* The reports press no button and no key, since the board's own programs
   read the devices as well. */
/* PadForge's walk of the HID interfaces (TabletNative.cs 83-117). Returns
   how many it gives, and checks the one it finds against PEN's Raw Input
   name. */
static int walk_pens(HANDLE pen)
{
    GUID hid;
    HidD_GetHidGuid(&hid);
    HANDLE set = SetupDiGetClassDevsW(&hid, NULL, NULL, 0x12);
    int found = 0;
    for (DWORD index = 0;; index++) {
        SP_DEVICE_INTERFACE_DATA item = { .cbSize = sizeof item };
        if (!SetupDiEnumDeviceInterfaces(set, NULL, &hid, index, &item)) {
            check(errno == ERROR_NO_MORE_ITEMS, "the walk ends with no more items");
            break;
        }
        found++;
        SP_DEVINFO_DATA device = { .cbSize = sizeof device };
        DWORD need = 0;
        check(item.Flags == SPINT_ACTIVE &&
                  !SetupDiGetDeviceInterfaceDetailW(set, &item, NULL, 0, &need, &device) &&
                  errno == ERROR_INSUFFICIENT_BUFFER && need >= 6,
              "an interface's length");
        uint32_t *detail = calloc(1, need + sizeof *detail);
        WCHAR name[256] = { 0 }, id[256] = { 0 };
        uint32_t size = 256;
        char text[256] = "";
        detail[0] = 6;
        check(!SetupDiGetDeviceInterfaceDetailW(set, &item, detail, need, NULL, &device) &&
                  errno == ERROR_INVALID_USER_BUFFER,
              "a detail of the 32-bit size is refused");
        detail[0] = 8;
        check(!SetupDiGetDeviceInterfaceDetailW(set, &item, detail, need - 2, NULL, &device) &&
                  errno == ERROR_INSUFFICIENT_BUFFER,
              "and a short one");
        check(SetupDiGetDeviceInterfaceDetailW(set, &item, detail, need, NULL, &device) &&
                  GetRawInputDeviceInfoW(pen, RIDI_DEVICENAME, name, &size) != (uint32_t)-1 &&
                  !memcmp((char *)detail + 4, name, need - 4),
              "its path is the Raw Input name");
        check(SetupDiGetDeviceInstanceIdW(set, &device, id, 256, &need) && need == wide_len(id) + 1,
              "its instance ID");
        for (size_t i = 0; id[i] && i + 1 < sizeof text; i++)
            text[i] = (char)id[i];
        check(!strncmp(text, "HID\\VID_1209&PID_0008\\", 22) && !strcmp(text + 30, "&0&0000"),
              "has Windows' form");
        check(!SetupDiGetDeviceInstanceIdW(set, &device, id, need - 1, NULL) && errno == ERROR_INSUFFICIENT_BUFFER,
              "and no short buffer takes it");
        check(SetupDiEnumDeviceInterfaces(set, &device, &hid, 0, &item) &&
                  !SetupDiEnumDeviceInterfaces(set, &device, &hid, 1, &item) && errno == ERROR_NO_MORE_ITEMS,
              "the device has that interface alone");
        free(detail);
    }
    check(SetupDiDestroyDeviceInfoList(set), "the set is freed");
    if (found)
        check(!SetupDiDestroyDeviceInfoList(set) && errno == ERROR_INVALID_HANDLE, "once");
    return found;
}

static void raw_input_part(void)
{
    WNDCLASSEXW c;
    memset(&c, 0, sizeof c);
    c.cbSize = sizeof c;
    c.lpfnWndProc = quiet_proc;
    static const WCHAR name[] = { 'r', 'a', 'w', 0 };
    c.lpszClassName = name;
    RegisterClassExW(&c);
    HANDLE window = CreateWindowExW(0, name, NULL, 0, 0, 0, 0, 0, HWND_MESSAGE, NULL, NULL, NULL);
    check(window != NULL, "a message-only window");

    /* A precision touchpad that is there before anything registers. */
    struct side pad;
    char node[64];
    int made = side_create(&pad, xps_touchpad, 0x0006, "winshim-pad") == 0;
    /* The kernel's generic driver has the device until hid-multitouch is
       loaded for it, which makes its nodes again. */
    if (made)
        usleep(2000000);
    if (!made || node_of("winshim-pad", node, sizeof node) != 0) {
        check(0, "the touchpad's node");
        return;
    }
    check(register_usage(0x0D, 0x05, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, window), "touchpads register");
    MSG m = message_within(1000);
    HANDLE handle[8];
    uint16_t page[8], usage[8];
    int n = listed(0x0006, handle, page, usage, 8);
    check(n == 3 && page[0] == 0x0D && usage[0] == 0x05 && page[1] == 0x0D && usage[1] == 0x0E && page[2] == 0xFF00,
          "the touchpad's collections without its mouse (%d)", n);
    if (n != 3)
        return;
    check(m.message == WM_INPUT_DEVICE_CHANGE && m.wParam == GIDC_ARRIVAL && m.lParam == (intptr_t)handle[0],
          "a registration hears of the touchpad already there");
    WCHAR path[256];
    uint32_t chars = 256;
    char text[256] = "";
    GetRawInputDeviceInfoW(handle[0], RIDI_DEVICENAME, path, &chars);
    for (uint32_t i = 0; i < chars && i < 255; i++)
        text[i] = (char)path[i];
    check(!strncmp(text, "\\\\?\\HID#VID_1209&PID_0006&Col02#", 32) &&
              strstr(text, "#{4d1e55b2-f16f-11cf-88cb-001111000030}"),
          "its name has Windows' form");
    char back[64] = "";
    check(BoxRawInputNode(path, back, sizeof back) && !strcmp(back, node), "its name leads to its hidraw node");
    check_preparsed("touchpad", handle[0], 30, 257);
    check_preparsed("configuration", handle[1], 0, 2);

    uint8_t touch[30] = { 3, 0x03, 0x60, 0x02, 0x54, 0x01, 0x07, 0x10, 0x00, 0x20, 0x00 };
    touch[28] = 2;
    m.message = 0;
    for (int tries = 0; tries < 100 && !m.message; tries++) {
        side_input(&pad, touch, sizeof touch);
        m = message_within(50);
    }
    check_record("touchpad", &m, handle[0], touch, sizeof touch);
    while (message_within(100).message)
        ;
    uint8_t mouse[4] = { 2 }, cut[12] = { 3, 0x03 };
    side_input(&pad, mouse, sizeof mouse);
    side_input(&pad, cut, sizeof cut);
    check(!message_within(150).message, "a mouse report and a cut one bring no record");
    side_input(&pad, touch, sizeof touch);
    m = message_within(500);
    check(m.message == WM_INPUT, "the next touch does");

    /* PadForge lets go of the touchpads it reads no more: DEVNOTIFY alone. */
    check(register_usage(0x0D, 0x05, RIDEV_DEVNOTIFY, window), "touchpads register for changes alone");
    m = message_within(500);
    check(m.message == WM_INPUT_DEVICE_CHANGE && m.wParam == GIDC_ARRIVAL, "that registration hears of it too");
    usleep(100000);
    pthread_mutex_lock(&ui);
    struct hidnode *h = NULL;
    find_collection(handle[0], &h);
    int shut = h && h->fd < 0;
    pthread_mutex_unlock(&ui);
    check(shut, "its node is let go");
    side_input(&pad, touch, sizeof touch);
    check(!message_within(150).message, "and a touch brings no record");

    /* A media keyboard plugged in after its usage registered. */
    check(register_usage(0x0C, 0x01, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, window), "media keys register");
    while (message_within(100).message)
        ;
    struct side keys;
    if (side_create(&keys, media_keys, 0x0007, "winshim-keys") != 0) {
        check(0, "the media keys' device");
        return;
    }
    m = message_within(3000);
    HANDLE key[2];
    n = listed(0x0007, key, page, usage, 2);
    check(n == 1 && m.message == WM_INPUT_DEVICE_CHANGE && m.wParam == GIDC_ARRIVAL && m.lParam == (intptr_t)key[0],
          "media keys that come are told");
    check_preparsed("media keys", key[0], 3, 0);
    uint8_t none[2] = { 0, 0 }, record[3] = { 0, 0, 0 };
    m.message = 0;
    for (int tries = 0; tries < 100 && !m.message; tries++) {
        side_input(&keys, none, sizeof none);
        m = message_within(50);
    }
    check_record("media keys", &m, key[0], record, sizeof record);
    while (message_within(100).message)
        ;
    side_destroy(&keys);
    m = message_within(2000);
    check(m.message == WM_INPUT_DEVICE_CHANGE && m.wParam == GIDC_REMOVAL && m.lParam == (intptr_t)key[0],
          "media keys that leave are told");
    uint32_t size = 0;
    check(GetRawInputDeviceInfoW(key[0], RIDI_DEVICENAME, NULL, &size) == (uint32_t)-1 && errno == ERROR_INVALID_HANDLE,
          "and their handle ends");
    side_destroy(&pad);
    m = message_within(2000);
    check(m.message == WM_INPUT_DEVICE_CHANGE && m.wParam == GIDC_REMOVAL && m.lParam == (intptr_t)handle[0],
          "the touchpad's leaving is told");

    /* A pen, by its name. */
    struct side pen;
    if (side_create(&pen, xppen_pen, 0x0008, "winshim-pen") != 0 || node_of("winshim-pen", node, sizeof node) != 0) {
        check(0, "the pen's node");
        return;
    }
    check(register_usage(0x0D, 0x02, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, window), "pens register");
    m = message_within(3000);
    n = listed(0x0008, key, page, usage, 2);
    check(n == 1 && page[0] == 0x0D && usage[0] == 0x02 && m.message == WM_INPUT_DEVICE_CHANGE, "a pen is listed");
    check_preparsed("pen", key[0], 10, 0);
    check(walk_pens(key[0]) == 1, "the interface walk holds the pen and nothing else");
    side_destroy(&pen);
    message_within(2000);
    check(walk_pens(NULL) == 0, "and nothing once it left");
}

/* UTF-8 names as UTF-16. Bytes that UTF-8 does not allow give U+FFFD, so no
   name ends early or holds half a character. */
static void names_part(void)
{
    static const struct {
        const char *what, *text;
        WCHAR wide[8];
    } names[] = {
        { "one to four bytes", "A\xC3\xA9\xE2\x82\xAC\xF0\x9F\x98\x80", { 'A', 0xE9, 0x20AC, 0xD83D, 0xDE00, 0 } },
        { "an overlong null", "\xC0\x80-", { 0xFFFD, '-', 0 } },
        { "an overlong letter", "\xE0\x81\x81-", { 0xFFFD, '-', 0 } },
        { "half a surrogate pair", "\xED\xA0\x80-", { 0xFFFD, '-', 0 } },
        { "a number past U+10FFFF", "\xF5\x80\x80\x80-", { 0xFFFD, '-', 0 } },
        { "a character cut short", "-\xE2\x82", { '-', 0xFFFD, 0 } },
    };
    for (size_t i = 0; i < sizeof names / sizeof names[0]; i++) {
        WCHAR *w = widen(names[i].text);
        check(w && wide_len(w) == wide_len(names[i].wide)
                  && !memcmp(w, names[i].wide, (wide_len(w) + 1) * sizeof *w),
              "names: %s", names[i].what);
        free(w);
    }
}

static char added[64];

static void note_added(const char *name)
{
    if (name[0] != '.')
        snprintf(added + strlen(added), sizeof added - strlen(added), "%s ", name);
}

/* Raw Input's names for the interfaces of one device, which all have its one
   serial number, and the order the nodes are added in. A name must not
   depend on which interface came first, since PadForge keeps a keyboard's
   assignment by it. */
static void paths_part(void)
{
    static const struct input_id id = { BUS_USB, 0x320F, 0x5055, 0x0111 };
    static const char at[] = "usb-0000:01:00.0-1.3/";
    WCHAR *path[5];
    static const char *const ends[] = { "input0", "input1", "input2:1", "input", "" };
    for (int i = 0; i < 5; i++) {
        char phys[64];
        snprintf(phys, sizeof phys, "%s%s", at, ends[i]);
        path[i] = device_path(&id, "S1", phys, "A Keyboard", 0);
    }
    check(!wide_equal(path[0], path[1]), "paths: two keyboards of one device, serial number and name have paths of their own");
    check(wide_equal(path[0], path[2]) && wide_equal(path[0], path[3]) && wide_equal(path[0], path[4]),
          "paths: interface 0, a receiver's child and a place with no interface are not told apart by it");
    WCHAR *moved = device_path(&id, "S1", "usb-0000:01:00.0-2/input1", "A Keyboard", 0);
    check(wide_equal(moved, path[1]), "paths: a device with a serial number keeps its path in another port");
    free(moved);
    for (int i = 0; i < 5; i++)
        free(path[i]);
    struct hid_sysfs s = { .bus = BUS_USB, .vid = 0x056A, .pid = 0x0357, .name = "A Tablet", .uniq = "S1", .phys = "usb-1/input0" };
    WCHAR *first = collection_path(&s, 1, 0);
    snprintf(s.phys, sizeof s.phys, "usb-1/input1");
    WCHAR *second = collection_path(&s, 1, 0);
    check(!wide_equal(first, second), "paths: and so have the collections of two interfaces");
    free(first);
    free(second);

    char folder[] = "/tmp/hid-test-XXXXXX", file[64];
    static const char *const names[] = { "event10", "event2", "event1", "event9" };
    if (!mkdtemp(folder)) {
        check(0, "paths: a folder to list");
        return;
    }
    for (int i = 0; i < 4; i++) {
        snprintf(file, sizeof file, "%s/%s", folder, names[i]);
        close(open(file, O_CREAT | O_WRONLY, 0600));
    }
    add_in_order(folder, note_added);
    check(!strcmp(added, "event1 event2 event9 event10 "), "paths: nodes are added in the order of their numbers (%s)", added);
    for (int i = 0; i < 4; i++) {
        snprintf(file, sizeof file, "%s/%s", folder, names[i]);
        unlink(file);
    }
    rmdir(folder);
}

/* What PadForge sends is taken by the box's own keyboard and mouse before
   the call, so all of it counts as taken. PadForge gives the releases that
   were not taken again until they are. */
static void send_part(void)
{
    char inputs[3 * 40] = { 0 };
    check(SendInput(3, inputs, 40) == 3, "send: three events are taken as three");
    check(SendInput(1, inputs, 40) == 1, "send: one event is taken as one");
    check(SendInput(0, inputs, 40) == 0, "send: no event is taken as none");
}

/* The US layout with Caps Lock on, which turns Shift around on the letters
   and on nothing else. */
static void caps_lock_part(void)
{
    static const struct { DWORD vk; int shift, caps; WCHAR types; } keys[] = {
        { 'A', 0, 0, 'a' }, { 'A', 1, 0, 'A' }, { 'A', 0, 1, 'A' }, { 'A', 1, 1, 'a' }, { '1', 0, 1, '1' }, { '1', 1, 1, '!' },
    };
    for (size_t i = 0; i < sizeof keys / sizeof *keys; i++) {
        uint8_t state[256] = { 0 };
        WCHAR text[4] = { 0 };
        state[0x10] = keys[i].shift ? 0x80 : 0;
        state[0x14] = keys[i].caps;
        int n = ToUnicodeEx(keys[i].vk, 0, state, text, 4, 0, NULL);
        check(n == 1 && text[0] == keys[i].types, "caps lock: %c with Shift %d and Caps Lock %d types %c (%c)",
              (int)keys[i].vk, keys[i].shift, keys[i].caps, keys[i].types, text[0]);
    }
}

int main(int argc, char **argv)
{
    parse_part();
    names_part();
    caps_part();
    fields_part();
    cut_part();
    pointer_part();
    paths_part();
    send_part();
    caps_lock_part();
    if (argc > 1 && !strcmp(argv[1], "--uhid")) {
        unnumbered_part();
        numbered_part();
        closed_number_part();
        unnumbered_feature_part();
        two_collections_part();
        stream_part();
        raw_input_part();
    }
    printf("%d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
