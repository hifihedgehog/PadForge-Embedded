/* winshim-fuzz.c feeds winshim.c's HID code broken input: report descriptors
   with hostile items, reports of the wrong length and ID, and events of
   keyboards, mice and touchpads out of their ranges. It builds winshim.c
   into itself and opens no device:

     gcc -g -O1 -fsanitize=address,undefined -o winshim-fuzz winshim-fuzz.c -lpthread
     ./winshim-fuzz SECONDS SEED [DESCRIPTOR...]

   A descriptor file holds a report descriptor's bytes, such as a copy of a
   report_descriptor of /sys/bus/hid/devices. Each is changed at random, and
   others are made from nothing. Every buffer is on the heap at the size the
   call is told, so the address check sees a byte too many. The program
   prints how much it did, and a finding is the sanitizer's own report. */
#include "../box/winshim/winshim.c"

#include <sys/socket.h>

static uint64_t state;

static uint32_t any(uint32_t below)
{
    state ^= state << 13;
    state ^= state >> 7;
    state ^= state << 17;
    return below ? (uint32_t)((state >> 16) % below) : 0;
}

/* A number that a parser may stumble on. */
static uint32_t odd(void)
{
    static const uint32_t some[] = { 0, 1, 2, 7, 8, 9, 15, 16, 31, 32, 33, 63, 64, 127, 128, 255, 256, 0x7FFF, 0x8000,
                                     0xFFFF, 0x10000, 0x7FFFFFFF, 0x80000000u, 0xFFFFFFFFu };
    return any(3) ? some[any(sizeof some / sizeof some[0])] : any(0) ^ (uint32_t)state;
}

static size_t item(uint8_t *to, uint8_t tag, uint32_t value)
{
    static const size_t bytes[4] = { 0, 1, 2, 4 };
    unsigned size = value > 0xFFFF ? 3 : value > 0xFF ? 2 : 1;
    if (!any(20))
        size = any(4);
    to[0] = (uint8_t)(tag | size);
    for (size_t k = 0; k < bytes[size]; k++)
        to[1 + k] = (uint8_t)(value >> (8 * k));
    return 1 + bytes[size];
}

/* A descriptor of whole items. Most of its collections close, and most of
   its reports have a few small fields, so that it often parses. */
static size_t make_descriptor(uint8_t *d, size_t room)
{
    static const uint8_t main_items[] = { 0x80, 0x80, 0x80, 0x90, 0xB0 };
    size_t n = 0;
    int open = 0, items = 5 + (int)any(120);
    for (int i = 0; i < items && n + 24 < room; i++) {
        switch (any(16)) {
        case 0:
            n += item(d + n, 0x04, any(4) ? any(16) : odd());
            break;
        case 1: case 2:
            n += item(d + n, 0x08, any(4) ? 1 + any(300) : odd());
            break;
        case 3:
            n += item(d + n, 0x18, any(4) ? 1 + any(40) : odd());
            n += item(d + n, 0x28, any(4) ? 1 + any(80) : odd());
            break;
        case 4:
            n += item(d + n, 0x14, odd());
            n += item(d + n, 0x24, odd());
            break;
        case 5:
            n += item(d + n, 0x34, odd());
            n += item(d + n, 0x44, odd());
            break;
        case 6: case 7:
            n += item(d + n, 0x74, any(6) ? 1 + any(33) : odd());
            break;
        case 8: case 9:
            n += item(d + n, 0x94, any(6) ? any(40) : odd());
            break;
        case 10:
            n += item(d + n, 0x84, any(6) ? any(5) : odd());
            break;
        case 11:
            n += item(d + n, any(2) ? 0xA4 : 0xB4, 0);
            break;
        case 12:
            n += item(d + n, 0xA0, any(3));
            open++;
            break;
        case 13:
            if (open || !any(30)) {
                n += item(d + n, 0xC0, 0);
                open--;
            }
            break;
        default:
            n += item(d + n, main_items[any(5)], any(0x100));
            break;
        }
    }
    while (open-- > 0 && n + 1 < room)
        d[n++] = 0xC0;
    if (!any(10))
        n = any((uint32_t)n + 1);
    return n;
}

static size_t change(uint8_t *d, size_t n, size_t room)
{
    for (uint32_t k = 1 + any(6); k && n; k--) {
        size_t at = any((uint32_t)n), length = 1 + any(12);
        switch (any(5)) {
        case 0:
            d[at] = (uint8_t)any(256);
            break;
        case 1:
            d[at] ^= (uint8_t)(1u << any(8));
            break;
        case 2:
            n = at;
            break;
        case 3: /* a piece again */
            if (at + length <= n && n + length <= room) {
                memmove(d + at + length, d + at, n - at);
                n += length;
            }
            break;
        default: /* a piece left out */
            if (at + length <= n) {
                memmove(d + at, d + at + length, n - at - length);
                n -= length;
            }
            break;
        }
    }
    return n;
}

static void *exact(size_t n)
{
    uint8_t *p = malloc(n ? n : 1);
    for (size_t k = 0; k < n; k++)
        p[k] = (uint8_t)any(256);
    return p;
}

/* Every call that reads or writes a report, with the caps' own usages and
   others, and a report of the right length or not. */
static void ask(const struct preparsed *p, const struct hid_layout *l)
{
    for (int type = -1; type < 4; type++) {
        uint16_t length = type < 0 || type > 2 ? 9 : caps_length(p, type), n = 0;
        uint32_t bytes = any(8) ? length : any(80);
        char *report = exact(bytes);
        uint32_t caps = type < 0 || type > 2 ? 0 : p->count[type];
        if (bytes && any(3))
            report[0] = (char)(caps && any(4) ? caps_of(p, type)[any(caps)].id : 0);
        for (int pass = 0; pass < 2; pass++) {
            n = pass ? n : (uint16_t)any(4);
            uint16_t had = n;
            HIDP_VALUE_CAPS *v = exact(n * sizeof *v);
            HidP_GetValueCaps(type, v, &n, p);
            HIDP_BUTTON_CAPS *b = exact(had * sizeof *b);
            uint16_t buttons = had;
            HidP_GetButtonCaps(type, b, &buttons, p);
            free(v);
            free(b);
        }
        for (int k = 0; k < 24; k++) {
            const struct hid_cap *c = caps ? &caps_of(p, type)[any(caps)] : NULL;
            uint16_t page = c && any(8) ? c->page : (uint16_t)odd(), link = c && any(3) ? c->link : (uint16_t)odd();
            uint16_t usage = c && any(8) ? (uint16_t)(c->usage_min + any((uint32_t)(uint16_t)(c->usage_max - c->usage_min) + 1))
                                         : (uint16_t)odd();
            uint32_t value = 0;
            int32_t scaled = 0;
            HidP_GetUsageValue(type, page, link, usage, &value, p, report, bytes);
            HidP_GetScaledUsageValue(type, page, link, usage, &scaled, p, report, bytes);
            uint16_t room = (uint16_t)(c && any(4) ? (c->bit_size * c->report_count + 7) / 8 : any(70));
            char *array = exact(room);
            HidP_GetUsageValueArray(type, page, link, usage, array, room, p, report, bytes);
            HidP_SetUsageValueArray(type, page, link, usage, array, room, p, report, bytes);
            free(array);
            HidP_SetScaledUsageValue(type, page, link, usage, (int32_t)odd(), p, report, bytes);
            HidP_SetUsageValue(type, page, link, usage, odd(), p, report, bytes);
            uint32_t some = any(3) ? any(12) : HidP_MaxUsageListLength(type, page, p), held = some;
            if (some > 100000)
                some = held = 100000;
            uint16_t *usages = exact(some * sizeof *usages);
            HidP_GetUsages(type, page, link, usages, &held, p, report, bytes);
            held = some < 12 ? some : 12;
            for (uint32_t u = 0; u < held; u++)
                if (c && any(4))
                    usages[u] = (uint16_t)(c->usage_min + any(4));
            HidP_SetUsages(type, page, link, usages, &held, p, report, bytes);
            free(usages);
            held = some = any(3) ? any(12) : HidP_MaxDataListLength(type, p);
            if (some > 100000)
                some = held = 100000;
            HIDP_DATA *data = exact(some * sizeof *data);
            HidP_GetData(type, data, &held, p, report, bytes);
            held = some < 12 ? some : 12;
            HidP_SetData(type, data, &held, p, report, bytes);
            free(data);
        }
        HidP_InitializeReportForID(type, (uint8_t)any(6), p, report, bytes);
        int numbered;
        if (type >= 0 && type <= 2)
            report_length(l, type, (uint8_t)any(256), &numbered);
        free(report);
    }
}

/* Reports as a hidraw node gives them: to a program that reads the node,
   and to Raw Input's reader. */
static void read_reports(const struct hid_layout *l, struct preparsed *p, int number)
{
    int ends[2];
    if (socketpair(AF_UNIX, SOCK_SEQPACKET | SOCK_NONBLOCK, 0, ends) != 0)
        return;
    struct hidnode *h = calloc(1, sizeof *h + sizeof h->collection[0]);
    h->fd = -1;
    h->numbered = l->numbered;
    h->count = 1;
    h->collection[0].page = 0x0C;
    h->collection[0].usage = 1;
    h->collection[0].number = number;
    h->collection[0].handle = (HANDLE)0x4321;
    h->collection[0].preparsed = p;
    memcpy(h->collection[0].length, l->length[HID_IN], sizeof h->collection[0].length);
    for (int k = 0; k < 8; k++) {
        uint8_t first = (uint8_t)(any(3) ? any(5) : any(256));
        size_t right = l->length[HID_IN][first], n = any(3) && right ? right - (l->numbered ? 0 : 1) + (any(3) ? 0 : any(9))
                                                                       : any(4) ? any(100) : any(16384);
        if (n > 16384)
            n = 16384;
        uint8_t *sent = exact(n);
        if (n)
            sent[0] = first;
        hid_report(h, sent, n);
        if (send(ends[1], sent, n, 0) >= 0) {
            uint8_t *out = exact(l->longest[HID_IN]);
            take_report(ends[0], l, out);
            free(out);
        }
        free(sent);
    }
    free(h);
    close(ends[0]);
    close(ends[1]);
}

static intptr_t quiet(HANDLE w, uint32_t m, intptr_t a, intptr_t b)
{
    return DefWindowProcW(w, m, a, b);
}

static HANDLE listen_all(void)
{
    static const WCHAR name[] = { 'f', 'u', 'z', 'z', 0 };
    WNDCLASSEXW c;
    memset(&c, 0, sizeof c);
    c.cbSize = sizeof c;
    c.lpfnWndProc = quiet;
    c.lpszClassName = name;
    RegisterClassExW(&c);
    HANDLE window = CreateWindowExW(0, name, NULL, 0, 0, 0, 0, 0, HWND_MESSAGE, NULL, NULL, NULL);
    static const uint16_t usages[][2] = { { 1, 6 }, { 1, 2 }, { 0x0C, 1 } };
    /* The registrations alone. RegisterRawInputDevices would start the
       reader on this computer's own devices. */
    pthread_mutex_lock(&ui);
    for (unsigned i = 0; i < 3; i++)
        registrations[registration_count++] = (RAWINPUTDEVICE){ usages[i][0], usages[i][1], RIDEV_INPUTSINK, window };
    pthread_mutex_unlock(&ui);
    return window;
}

/* Takes what waits, reading each record at its size and at less. */
static uint32_t drain(HANDLE window)
{
    uint32_t records = 0;
    PostMessageW(window, 0x8000, 0, 0);
    MSG m;
    while (GetMessageW(&m, NULL, 0, 0) && m.message != 0x8000) {
        if (m.message == WM_INPUT) {
            uint32_t size = 0, less = any(48);
            GetRawInputData((HANDLE)m.lParam, 0x10000003, NULL, &size, sizeof(RAWINPUTHEADER));
            uint8_t *record = exact(size), *cut = exact(less);
            GetRawInputData((HANDLE)m.lParam, any(8) ? 0x10000003 : 0x10000005, record, &size, sizeof(RAWINPUTHEADER));
            GetRawInputData((HANDLE)m.lParam, 0x10000003, cut, &less, sizeof(RAWINPUTHEADER));
            free(record);
            free(cut);
            records++;
        }
        DispatchMessageW(&m);
    }
    return records;
}

/* A device's events in any order. The kernel gives a code of its type's
   range and a slot the device has. */
static void events(void)
{
    struct node *d = calloc(1, sizeof *d);
    d->fd = d->mirror = -1;
    d->keyboard_handle = (HANDLE)0x5001;
    if (any(2)) {
        struct pad *p = d->pad = calloc(1, sizeof *p);
        p->click_pad = (int)any(2);
        p->min_x = (int32_t)odd();
        p->min_y = (int32_t)odd();
        p->units_x = any(2) ? 12 : 1;
        p->units_y = any(2) ? 12 : 1;
        p->width = any(200);
        p->height = any(120);
        for (int i = 0; i < PAD_SLOTS; i++)
            p->touch[i].id = p->touch[i].last_id = -1;
    } else {
        d->keyboard = d->mouse = 1;
        d->mouse_handle = (HANDLE)0x5005;
        d->absolute = (int)any(2);
        d->high_res_wheel = (int)any(2);
        d->ax_min = (int32_t)odd();
        d->ax_max = (int32_t)odd();
        d->ay_min = (int32_t)odd();
        d->ay_max = (int32_t)odd();
    }
    pthread_mutex_lock(&ui);
    for (int k = 0; k < 400; k++) {
        static const uint16_t abs_codes[] = { ABS_X, ABS_Y, ABS_MT_SLOT, ABS_MT_TRACKING_ID, ABS_MT_POSITION_X,
                                              ABS_MT_POSITION_Y };
        struct input_event ev;
        memset(&ev, 0, sizeof ev);
        ev.value = any(3) ? (int32_t)any(2000) - 500 : (int32_t)odd();
        switch (any(6)) {
        case 0:
            ev.type = EV_KEY;
            ev.code = (uint16_t)(any(3) ? any(256) : any(2) ? BTN_LEFT + any(8) : any(KEY_CNT));
            ev.value = (int32_t)any(3);
            break;
        case 1:
            ev.type = EV_REL;
            ev.code = (uint16_t)any(REL_CNT);
            break;
        case 2: case 3:
            ev.type = EV_ABS;
            ev.code = abs_codes[any(6)];
            if (ev.code == ABS_MT_SLOT)
                ev.value = (int32_t)any(any(4) ? PAD_SLOTS : 60);
            break;
        case 4:
            ev.type = EV_SYN;
            ev.code = any(60) ? SYN_REPORT : SYN_DROPPED;
            break;
        default:
            ev.type = (uint16_t)any(EV_CNT);
            ev.code = (uint16_t)any(16);
            break;
        }
        node_event(d, &ev);
    }
    pthread_mutex_unlock(&ui);
    free(d->pad);
    free(d);
}

int main(int argc, char **argv)
{
    if (argc < 3) {
        fprintf(stderr, "winshim-fuzz SECONDS SEED [DESCRIPTOR...]\n");
        return 2;
    }
    state = strtoull(argv[2], NULL, 0) * 0x9E3779B97F4A7C15ull + 1;
    HANDLE window = listen_all();
    static uint8_t whole[HID_MAX_DESCRIPTOR_SIZE], part[HID_MAX_DESCRIPTOR_SIZE];
    uint64_t rounds = 0, parsed = 0, cuts = 0, records = 0;
    int64_t end = mono_ns() + (int64_t)atoi(argv[1]) * 1000000000;
    for (; mono_ns() < end; rounds++) {
        size_t n = 0;
        if (argc > 3 && any(2)) {
            n = sysfs_descriptor(argv[3 + any((uint32_t)argc - 3)], whole, sizeof whole);
            if (any(8))
                n = change(whole, n, sizeof whole);
        } else if (any(8))
            n = make_descriptor(whole, any(4) ? 200 : sizeof whole);
        else
            for (uint32_t bytes = any(any(4) ? 60 : sizeof whole); n < bytes; n++)
                whole[n] = (uint8_t)any(256);
        for (int number = 0; number < 5; number++) {
            uint8_t *d = exact(n);
            memcpy(d, whole, n);
            size_t size = number ? cut_collection(d, n, number) : n;
            memcpy(part, d, size);
            free(d);
            if (number && !size)
                break;
            cuts += number != 0;
            d = exact(size);
            memcpy(d, part, size);
            struct hid_layout *l = malloc(sizeof *l);
            int good = !parse_layout(d, size, l);
            struct preparsed *p = make_preparsed(d, size);
            if (good != (p != NULL)) {
                printf("one parser took what the other refused\n");
                abort();
            }
            free(d);
            if (p) {
                parsed++;
                ask(p, l);
                read_reports(l, p, number);
                has_relative(p);
                HidD_FreePreparsedData(p);
            }
            free(l);
        }
        events();
        records += drain(window);
    }
    printf("%llu descriptors, %llu cut collections, %llu parsed, %llu records read\n", (unsigned long long)rounds,
           (unsigned long long)cuts, (unsigned long long)parsed, (unsigned long long)records);
    return 0;
}
