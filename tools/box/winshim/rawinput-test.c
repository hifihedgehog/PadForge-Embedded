/* rawinput-test.c drives winshim.c's Raw Input over evdev the way
   PadForge's RawInputListener calls it, with uinput keyboards and mice, and
   checks each answer against the values Wine gives. On the board, build the
   library as install.sh does and the test against it, then run the test as
   root, which /dev/uinput needs:

     gcc -O2 -Wall -fvisibility=hidden -shared -fPIC -o libwinshim-test.so winshim.c -lpthread
     gcc -O2 -Wall -o rawinput-test rawinput-test.c ./libwinshim-test.so -lpthread
     sudo ./rawinput-test

   Its keys reach the Linux console in front, so switch first to a console
   with no login prompt (sudo chvt 8) and back after. It prints product
   names, codes and results only: no device path, and no vendor or product
   id but the test devices' own. It exits 0 when every check passes.

   Its low-level hooks grab every keyboard and mouse of the board while they
   are set, the board's own keyboard among them, whose keys reach the
   console through the copy winshim makes of it. */
#define _GNU_SOURCE
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/uinput.h>
#include <pthread.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <time.h>
#include <uchar.h>
#include <unistd.h>

typedef void *HANDLE;

/* PadForge's declarations, RawInputListener.cs 83-206, on a 64-bit build. */
typedef struct
{
    uint16_t usUsagePage, usUsage;
    uint32_t dwFlags;
    HANDLE hwndTarget;
} RAWINPUTDEVICE;
typedef struct
{
    uint32_t dwType, dwSize;
    HANDLE hDevice;
    intptr_t wParam;
} RAWINPUTHEADER;
typedef struct
{
    uint16_t MakeCode, Flags, Reserved, VKey;
    uint32_t Message, ExtraInformation;
} RAWKEYBOARD;
typedef struct
{
    uint16_t usFlags, unused;
    uint16_t usButtonFlags, usButtonData;
    uint32_t ulRawButtons;
    int32_t lLastX, lLastY;
    uint32_t ulExtraInformation;
} RAWMOUSE;
typedef intptr_t (*WNDPROC)(HANDLE, uint32_t, intptr_t, intptr_t);
typedef struct
{
    uint32_t cbSize, style;
    WNDPROC lpfnWndProc;
    int32_t cbClsExtra, cbWndExtra;
    HANDLE hInstance, hIcon, hCursor, hbrBackground;
    const char16_t *lpszMenuName, *lpszClassName;
    HANDLE hIconSm;
} WNDCLASSEXW;
typedef struct
{
    HANDLE hwnd;
    uint32_t message;
    intptr_t wParam, lParam;
    uint32_t time;
    int32_t pt_x, pt_y;
} MSG;
typedef struct
{
    HANDLE hDevice;
    uint32_t dwType;
} RAWINPUTDEVICELIST;
typedef struct
{
    uint32_t cbSize, dwType;
    union
    {
        struct
        {
            uint32_t dwId, dwNumberOfButtons, dwSampleRate;
            int32_t fHasHorizontalWheel;
        } mouse;
        struct
        {
            uint32_t dwType, dwSubType, dwKeyboardMode, dwNumberOfFunctionKeys, dwNumberOfIndicators,
                dwNumberOfKeysTotal;
        } keyboard;
        struct
        {
            uint32_t dwVendorId, dwProductId, dwVersionNumber;
            uint16_t usUsagePage, usUsage;
        } hid;
    } u;
} RID_DEVICE_INFO;
typedef struct
{
    uint32_t Size;
    uint16_t VendorID, ProductID, VersionNumber;
} HIDD_ATTRIBUTES;

_Static_assert(sizeof(RAWINPUTDEVICE) == 16, "RAWINPUTDEVICE");
_Static_assert(sizeof(RAWINPUTHEADER) == 24, "RAWINPUTHEADER");
_Static_assert(sizeof(RAWKEYBOARD) == 16, "RAWKEYBOARD");
_Static_assert(offsetof(RAWMOUSE, usButtonFlags) == 4 && offsetof(RAWMOUSE, usButtonData) == 6 &&
                   offsetof(RAWMOUSE, ulRawButtons) == 8 && offsetof(RAWMOUSE, lLastX) == 12 &&
                   offsetof(RAWMOUSE, lLastY) == 16 && offsetof(RAWMOUSE, ulExtraInformation) == 20 &&
                   sizeof(RAWMOUSE) == 24,
               "RAWMOUSE");
_Static_assert(sizeof(WNDCLASSEXW) == 80, "WNDCLASSEXW");
_Static_assert(sizeof(MSG) == 48, "MSG");
_Static_assert(sizeof(RAWINPUTDEVICELIST) == 16, "RAWINPUTDEVICELIST");
_Static_assert(sizeof(RID_DEVICE_INFO) == 32, "RID_DEVICE_INFO");
_Static_assert(sizeof(HIDD_ATTRIBUTES) == 12, "HIDD_ATTRIBUTES");

/* PadForge's hook structures, InputHookManager.cs 192-211. */
typedef struct
{
    uint32_t vkCode, scanCode, flags, time;
    uintptr_t dwExtraInfo;
} KBDLLHOOKSTRUCT;
typedef struct
{
    int32_t pt_x, pt_y;
    uint32_t mouseData, flags, time;
    uintptr_t dwExtraInfo;
} MSLLHOOKSTRUCT;
_Static_assert(sizeof(KBDLLHOOKSTRUCT) == 24, "KBDLLHOOKSTRUCT");
_Static_assert(sizeof(MSLLHOOKSTRUCT) == 32, "MSLLHOOKSTRUCT");

uint16_t RegisterClassExW(const WNDCLASSEXW *);
int UnregisterClassW(const char16_t *, HANDLE);
HANDLE CreateWindowExW(uint32_t, const char16_t *, const char16_t *, uint32_t, int, int, int, int, HANDLE, HANDLE,
                       HANDLE, void *);
int DestroyWindow(HANDLE);
intptr_t DefWindowProcW(HANDLE, uint32_t, intptr_t, intptr_t);
int GetMessageW(MSG *, HANDLE, uint32_t, uint32_t);
intptr_t DispatchMessageW(const MSG *);
int TranslateMessage(const MSG *);
int PostMessageW(HANDLE, uint32_t, intptr_t, intptr_t);
int PostThreadMessage(uint32_t, uint32_t, intptr_t, intptr_t);
int PostThreadMessageW(uint32_t, uint32_t, intptr_t, intptr_t);
HANDLE SetWindowsHookExW(int, intptr_t (*)(int, intptr_t, intptr_t), HANDLE, uint32_t);
int UnhookWindowsHookEx(HANDLE);
intptr_t CallNextHookEx(HANDLE, int, intptr_t, intptr_t);
uint32_t GetCurrentThreadId(void);
uint32_t GetTickCount(void);
uint32_t GetWindowThreadProcessId(HANDLE, uint32_t *);
HANDLE GetModuleHandleW(const char16_t *);
int RegisterRawInputDevices(const RAWINPUTDEVICE *, uint32_t, uint32_t);
uint32_t GetRawInputData(HANDLE, uint32_t, void *, uint32_t *, uint32_t);
uint32_t GetRawInputDeviceList(RAWINPUTDEVICELIST *, uint32_t *, uint32_t);
uint32_t GetRawInputDeviceInfoW(HANDLE, uint32_t, void *, uint32_t *);
HANDLE CreateFile(const char16_t *, uint32_t, uint32_t, void *, uint32_t, uint32_t, HANDLE);
int CloseHandle(HANDLE);
int HidD_GetAttributes(HANDLE, HIDD_ATTRIBUTES *);
int HidD_GetProductString(HANDLE, void *, uint32_t);
int16_t GetAsyncKeyState(int);

#define WM_QUIT 0x0012u
#define WM_INPUT 0x00FFu
#define WM_KEYDOWN 0x0100u
#define WM_KEYUP 0x0101u
#define WM_SYSKEYDOWN 0x0104u
#define WM_SYSKEYUP 0x0105u
#define WM_APP_MOUSE 0x8001u
#define WM_RBUTTONDOWN 0x0204u
#define WM_RBUTTONUP 0x0205u
#define WM_XBUTTONDOWN 0x020Bu
#define WM_XBUTTONUP 0x020Cu
#define HWND_MESSAGE ((HANDLE)(intptr_t)-3)
#define INVALID_HANDLE_VALUE ((HANDLE)(intptr_t)-1)
#define RIDEV_REMOVE 0x1u
#define RIDEV_INPUTSINK 0x100u
#define RIDEV_DEVNOTIFY 0x2000u
#define RID_INPUT 0x10000003u
#define RID_HEADER 0x10000005u
#define RIDI_DEVICENAME 0x20000007u
#define RIDI_DEVICEINFO 0x2000000Bu
#define RIM_TYPEMOUSE 0u
#define RIM_TYPEKEYBOARD 1u
#define RIM_TYPEHID 2u
#define RIM_INPUTSINK 1
#define NO_ANSWER 0xFFFFFFFFu

#define TEST_VENDOR 0x1209
#define TEST_PRODUCT 0x0001
#define TEST_VERSION 0x0111
#define KEYBOARD_GUID "{884b96c3-56ef-11d1-bc8c-00a0c91405dd}"
#define MOUSE_GUID "{378de44c-56ef-11d1-bc8c-00a0c91405dd}"
#define HID_GUID "{4d1e55b2-f16f-11cf-88cb-001111000030}"

static int failures, passes;

static void check(int ok, const char *what, long got, long want)
{
    if (ok) {
        passes++;
        return;
    }
    failures++;
    printf("FAIL %s: got %ld (0x%lX), want %ld (0x%lX)\n", what, got, (unsigned long)got, want, (unsigned long)want);
}

/* Evaluates got once, so a call in it runs once. */
#define EQ(what, got, want)                                                                                        \
    do {                                                                                                           \
        long got_ = (long)(got), want_ = (long)(want);                                                             \
        check(got_ == want_, what, got_, want_);                                                                   \
    } while (0)

static void sleep_ms(long ms)
{
    struct timespec t = { ms / 1000, (ms % 1000) * 1000000L };
    nanosleep(&t, NULL);
}

/* ---- The records the window procedure takes ---- */

struct rec
{
    RAWINPUTHEADER h;
    union
    {
        RAWKEYBOARD k;
        RAWMOUSE m;
    } u;
    intptr_t wparam;
    HANDLE hwnd;
};

static pthread_mutex_t log_lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t log_cond = PTHREAD_COND_INITIALIZER;
static struct rec records[4096];
static unsigned rec_count;
static int mouse_reg_result = -1, mouse_reg_errno;
static int data_checks_done;
static intptr_t last_lparam;

static intptr_t wndproc(HANDLE hwnd, uint32_t message, intptr_t wparam, intptr_t lparam)
{
    if (message == WM_INPUT) {
        uint32_t header = sizeof(RAWINPUTHEADER), size = 0;
        uint8_t buffer[64];
        errno = 0;
        uint32_t asked = GetRawInputData((HANDLE)lparam, RID_INPUT, NULL, &size, header);
        int asked_errno = errno;
        uint32_t got = size <= sizeof buffer ? GetRawInputData((HANDLE)lparam, RID_INPUT, buffer, &size, header)
                                             : NO_ANSWER;
        struct rec r;
        memset(&r, 0, sizeof r);
        if (got != NO_ANSWER && got >= sizeof r.h)
            memcpy(&r, buffer, got < sizeof r.h + sizeof r.u ? got : sizeof r.h + sizeof r.u);
        r.wparam = wparam;
        r.hwnd = hwnd;
        EQ("size ask returns 0", asked, 0);
        EQ("size ask sets no error", asked_errno, 0);
        EQ("record read returns its size", got, size);
        if (!data_checks_done) {
            /* Once: the header alone, a short buffer, a wrong header size and
               the last message's record, which is no longer the thread's. */
            data_checks_done = 1;
            uint32_t s = sizeof buffer;
            EQ("RID_HEADER returns the header's size", GetRawInputData((HANDLE)lparam, RID_HEADER, buffer, &s, header),
               sizeof(RAWINPUTHEADER));
            s = 8;
            errno = 0;
            EQ("short buffer fails", GetRawInputData((HANDLE)lparam, RID_INPUT, buffer, &s, header), NO_ANSWER);
            EQ("short buffer error", errno, 122);
            s = sizeof buffer;
            errno = 0;
            EQ("wrong header size fails", GetRawInputData((HANDLE)lparam, RID_INPUT, buffer, &s, header - 1), NO_ANSWER);
            EQ("wrong header size error", errno, 87);
            if (last_lparam) {
                s = sizeof buffer;
                errno = 0;
                EQ("last record fails", GetRawInputData((HANDLE)last_lparam, RID_INPUT, buffer, &s, header), NO_ANSWER);
                EQ("last record error", errno, 6);
            } else {
                data_checks_done = 0;
            }
        }
        last_lparam = lparam;
        pthread_mutex_lock(&log_lock);
        if (rec_count < sizeof records / sizeof records[0])
            records[rec_count++] = r;
        pthread_cond_broadcast(&log_cond);
        pthread_mutex_unlock(&log_lock);
        return 0;
    }
    if (message == WM_APP_MOUSE) {
        RAWINPUTDEVICE d = { 1, 2, wparam ? RIDEV_INPUTSINK : RIDEV_REMOVE, wparam ? hwnd : NULL };
        errno = 0;
        int ok = RegisterRawInputDevices(&d, 1, sizeof d);
        pthread_mutex_lock(&log_lock);
        mouse_reg_result = ok;
        mouse_reg_errno = errno;
        pthread_cond_broadcast(&log_cond);
        pthread_mutex_unlock(&log_lock);
        return 0;
    }
    return DefWindowProcW(hwnd, message, wparam, lparam);
}

/* The next record from one device, or NULL after ms. Records of other
   devices, such as the board's own keyboard, are passed over. */
static unsigned rec_read;

static int next_record(HANDLE device, long ms, struct rec *out)
{
    struct timespec until;
    clock_gettime(CLOCK_REALTIME, &until);
    until.tv_sec += ms / 1000;
    until.tv_nsec += (ms % 1000) * 1000000L;
    if (until.tv_nsec >= 1000000000L) {
        until.tv_sec++;
        until.tv_nsec -= 1000000000L;
    }
    pthread_mutex_lock(&log_lock);
    for (;;) {
        while (rec_read < rec_count) {
            struct rec *r = &records[rec_read++];
            if (r->h.hDevice == device) {
                *out = *r;
                pthread_mutex_unlock(&log_lock);
                return 1;
            }
        }
        if (pthread_cond_timedwait(&log_cond, &log_lock, &until) == ETIMEDOUT) {
            int got = 0;
            while (!got && rec_read < rec_count) {
                struct rec *r = &records[rec_read++];
                if (r->h.hDevice == device) {
                    *out = *r;
                    got = 1;
                }
            }
            pthread_mutex_unlock(&log_lock);
            return got;
        }
    }
}

/* ---- The pump, as RawInputListener.MessagePumpThread runs it ---- */

struct pump
{
    pthread_t thread;
    pthread_mutex_t lock;
    pthread_cond_t cond;
    int ready, unregister;
    uint16_t atom;
    int atom_errno, reg, reg_errno, destroyed, unregistered, unregister_errno;
    uint32_t tid, quit_message;
    HANDLE hwnd;
};

static const char16_t class_name[] = u"ShimTestRawInput";

static void *pump_main(void *arg)
{
    struct pump *p = arg;
    HANDLE instance = GetModuleHandleW(NULL);
    WNDCLASSEXW wc;
    memset(&wc, 0, sizeof wc);
    wc.cbSize = sizeof wc;
    wc.lpfnWndProc = wndproc;
    wc.hInstance = instance;
    wc.lpszClassName = class_name;
    errno = 0;
    p->atom = RegisterClassExW(&wc);
    p->atom_errno = errno;
    const char16_t *id = p->atom ? (const char16_t *)(uintptr_t)p->atom : class_name;
    p->hwnd = CreateWindowExW(0, id, NULL, 0, 0, 0, 0, 0, HWND_MESSAGE, NULL, instance, NULL);
    RAWINPUTDEVICE devices[] = {
        { 1, 6, RIDEV_INPUTSINK, p->hwnd },
        { 1, 2, RIDEV_INPUTSINK, p->hwnd },
        { 0x0C, 1, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, p->hwnd },
        { 1, 4, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, p->hwnd },
        { 1, 5, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, p->hwnd },
        { 1, 8, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, p->hwnd },
    };
    errno = 0;
    p->reg = p->hwnd ? RegisterRawInputDevices(devices, 6, sizeof devices[0]) : 0;
    p->reg_errno = errno;
    p->tid = GetCurrentThreadId();
    pthread_mutex_lock(&p->lock);
    p->ready = 1;
    pthread_cond_broadcast(&p->cond);
    pthread_mutex_unlock(&p->lock);
    if (!p->reg)
        return NULL;
    MSG m;
    memset(&m, 0, sizeof m);
    while (GetMessageW(&m, NULL, 0, 0)) {
        TranslateMessage(&m);
        DispatchMessageW(&m);
    }
    p->quit_message = m.message;
    p->destroyed = DestroyWindow(p->hwnd);
    if (p->unregister) {
        errno = 0;
        p->unregistered = UnregisterClassW(class_name, instance);
        p->unregister_errno = errno;
    }
    return NULL;
}

static void pump_start(struct pump *p, int unregister)
{
    memset(p, 0, sizeof *p);
    pthread_mutex_init(&p->lock, NULL);
    pthread_cond_init(&p->cond, NULL);
    p->unregister = unregister;
    pthread_create(&p->thread, NULL, pump_main, p);
    pthread_mutex_lock(&p->lock);
    while (!p->ready)
        pthread_cond_wait(&p->cond, &p->lock);
    pthread_mutex_unlock(&p->lock);
}

static int pump_join(struct pump *p)
{
    struct timespec until;
    clock_gettime(CLOCK_REALTIME, &until);
    until.tv_sec += 2;
    return pthread_timedjoin_np(p->thread, NULL, &until) == 0;
}

/* ---- uinput devices ---- */

static void emit(int fd, int type, int code, int value)
{
    struct input_event e;
    memset(&e, 0, sizeof e);
    e.type = (uint16_t)type;
    e.code = (uint16_t)code;
    e.value = value;
    if (write(fd, &e, sizeof e) != (ssize_t)sizeof e)
        perror("uinput write");
}

static void syn(int fd)
{
    emit(fd, EV_SYN, SYN_REPORT, 0);
}

static void key(int fd, int code, int value)
{
    emit(fd, EV_KEY, code, value);
    syn(fd);
}

enum { KEYS = 1, REL = 2, HIRES = 4, ABSOLUTE = 8, LEDS = 16, STICK = 32, NOBUTTONS = 64, REMOTEKEYS = 128, GAMEPAD = 256,
       BELL = 512, MEDIAKEYS = 1024 };

static int make_device(const char *name, int caps)
{
    int fd = open("/dev/uinput", O_RDWR | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0) {
        perror("open /dev/uinput");
        exit(2);
    }
    ioctl(fd, UI_SET_EVBIT, EV_KEY);
    if (caps & KEYS) {
        /* Codes 1 to 31, the keyboard test, and the keys this test presses.
           No power, sleep, SysRq or Delete key, so no console or logind
           action can follow. */
        for (int c = 1; c <= 31; c++)
            ioctl(fd, UI_SET_KEYBIT, c);
        static const int more[] = { KEY_LEFTSHIFT, KEY_RIGHTSHIFT, KEY_LEFTALT, KEY_NUMLOCK, KEY_KP7,
                                    KEY_F10,       KEY_KPENTER,    KEY_RIGHTCTRL, KEY_PAUSE };
        for (unsigned i = 0; i < sizeof more / sizeof more[0]; i++)
            ioctl(fd, UI_SET_KEYBIT, more[i]);
    }
    if (caps & REMOTEKEYS) {
        static const int remote[] = { KEY_ENTER, KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT };
        for (unsigned i = 0; i < sizeof remote / sizeof remote[0]; i++)
            ioctl(fd, UI_SET_KEYBIT, remote[i]);
    }
    if (caps & MEDIAKEYS) {
        static const int media[] = { KEY_MUTE, KEY_VOLUMEDOWN, KEY_VOLUMEUP, KEY_PLAYPAUSE };
        for (unsigned i = 0; i < sizeof media / sizeof media[0]; i++)
            ioctl(fd, UI_SET_KEYBIT, media[i]);
    }
    if (caps & STICK)
        ioctl(fd, UI_SET_PROPBIT, INPUT_PROP_POINTING_STICK);
    if (caps & GAMEPAD)
        ioctl(fd, UI_SET_KEYBIT, BTN_SOUTH);
    if (caps & LEDS) {
        ioctl(fd, UI_SET_EVBIT, EV_LED);
        ioctl(fd, UI_SET_LEDBIT, LED_NUML);
        ioctl(fd, UI_SET_LEDBIT, LED_CAPSL);
        ioctl(fd, UI_SET_LEDBIT, LED_SCROLLL);
    }
    if (caps & BELL) {
        ioctl(fd, UI_SET_EVBIT, EV_SND);
        ioctl(fd, UI_SET_SNDBIT, SND_BELL);
    }
    if ((caps & (REL | ABSOLUTE)) && !(caps & NOBUTTONS)) {
        static const int buttons[] = { BTN_LEFT, BTN_RIGHT, BTN_MIDDLE, BTN_SIDE, BTN_EXTRA };
        for (unsigned i = 0; i < sizeof buttons / sizeof buttons[0]; i++)
            ioctl(fd, UI_SET_KEYBIT, buttons[i]);
    }
    if (caps & REL) {
        ioctl(fd, UI_SET_EVBIT, EV_REL);
        ioctl(fd, UI_SET_RELBIT, REL_X);
        ioctl(fd, UI_SET_RELBIT, REL_Y);
        ioctl(fd, UI_SET_RELBIT, REL_WHEEL);
        ioctl(fd, UI_SET_RELBIT, REL_HWHEEL);
        if (caps & HIRES) {
            ioctl(fd, UI_SET_RELBIT, REL_WHEEL_HI_RES);
            ioctl(fd, UI_SET_RELBIT, REL_HWHEEL_HI_RES);
        }
    }
    if (caps & ABSOLUTE) {
        ioctl(fd, UI_SET_EVBIT, EV_ABS);
        for (int axis = ABS_X; axis <= ABS_Y; axis++) {
            struct uinput_abs_setup a;
            memset(&a, 0, sizeof a);
            a.code = (uint16_t)axis;
            a.absinfo.minimum = 0;
            a.absinfo.maximum = 32767;
            ioctl(fd, UI_SET_ABSBIT, axis);
            ioctl(fd, UI_ABS_SETUP, &a);
        }
    }
    struct uinput_setup s;
    memset(&s, 0, sizeof s);
    s.id.bustype = BUS_USB;
    s.id.vendor = TEST_VENDOR;
    s.id.product = TEST_PRODUCT;
    s.id.version = TEST_VERSION;
    snprintf(s.name, sizeof s.name, "%s", name);
    if (ioctl(fd, UI_DEV_SETUP, &s) < 0 || ioctl(fd, UI_DEV_CREATE) < 0) {
        perror("uinput create");
        exit(2);
    }
    return fd;
}

static void destroy_device(int fd)
{
    ioctl(fd, UI_DEV_DESTROY);
    close(fd);
}

/* ---- The device list ---- */

struct listed
{
    HANDLE handle;
    uint32_t type;
    char path[300], product[128];
    int path_ok, opened;
    HIDD_ATTRIBUTES attributes;
};

static void narrow(const char16_t *in, char *out, size_t n)
{
    size_t i = 0;
    for (; in[i] && i + 1 < n; i++)
        out[i] = in[i] < 0x80 ? (char)in[i] : '?';
    out[i] = 0;
}

static int hex_run(const char *p, int n, int upper)
{
    for (int i = 0; i < n; i++) {
        char c = p[i];
        int ok = (c >= '0' && c <= '9') || (upper ? (c >= 'A' && c <= 'F') : (c >= 'a' && c <= 'f'));
        if (!ok)
            return 0;
    }
    return 1;
}

/* \\?\HID#VID_vvvv&PID_pppp#hhhhhhhh&0&0000#{guid}, the shape Wine's
   keyboard and mouse paths take (rawinput.c 229-243). A HID collection's
   has &ColNN after the product when its device holds several. */
static int path_shape(const char *p, uint32_t type)
{
    const char *guid = type == RIM_TYPEKEYBOARD ? KEYBOARD_GUID : type == RIM_TYPEHID ? HID_GUID : MOUSE_GUID;
    if (strncmp(p, "\\\\?\\HID#VID_", 12) || !hex_run(p + 12, 4, 1) || strncmp(p + 16, "&PID_", 5) ||
        !hex_run(p + 21, 4, 1))
        return 0;
    p += 25;
    if (type == RIM_TYPEHID && !strncmp(p, "&Col", 4) && hex_run(p + 4, 2, 1))
        p += 6;
    return p[0] == '#' && hex_run(p + 1, 8, 0) && !strncmp(p + 9, "&0&0000#", 8) && !strcmp(p + 17, guid);
}

static unsigned list_devices(struct listed *out, unsigned max)
{
    uint32_t n = 0;
    errno = 0;
    EQ("count ask returns 0", GetRawInputDeviceList(NULL, &n, sizeof(RAWINPUTDEVICELIST)), 0);
    RAWINPUTDEVICELIST list[64];
    if (n > 64)
        n = 64;
    uint32_t count = n;
    uint32_t got = GetRawInputDeviceList(list, &count, sizeof list[0]);
    if (got == NO_ANSWER)
        return 0;
    unsigned k = 0;
    for (uint32_t i = 0; i < got && k < max; i++, k++) {
        struct listed *d = &out[k];
        memset(d, 0, sizeof *d);
        d->handle = list[i].hDevice;
        d->type = list[i].dwType;
        uint32_t chars = 0;
        if (GetRawInputDeviceInfoW(d->handle, RIDI_DEVICENAME, NULL, &chars) != 0 || chars == 0 || chars > 300)
            continue;
        char16_t name[300];
        if (GetRawInputDeviceInfoW(d->handle, RIDI_DEVICENAME, name, &chars) != chars)
            continue;
        narrow(name, d->path, sizeof d->path);
        d->path_ok = path_shape(d->path, d->type);
        HANDLE f = CreateFile(name, 0, 3, NULL, 3, 0, NULL);
        if (f == INVALID_HANDLE_VALUE || !f)
            continue;
        d->opened = 1;
        d->attributes.Size = sizeof d->attributes;
        HidD_GetAttributes(f, &d->attributes);
        uint8_t buffer[512];
        memset(buffer, 0, sizeof buffer);
        if (HidD_GetProductString(f, buffer, sizeof buffer))
            narrow((const char16_t *)buffer, d->product, sizeof d->product);
        CloseHandle(f);
    }
    return k;
}

static struct listed *find_listed(struct listed *list, unsigned n, const char *product, uint32_t type)
{
    struct listed *found = NULL;
    int count = 0;
    for (unsigned i = 0; i < n; i++)
        if (list[i].type == type && !strcmp(list[i].product, product)) {
            found = &list[i];
            count++;
        }
    return count == 1 ? found : NULL;
}

/* Waits up to ms for a test device of a type to come or go. */
static struct listed wait_listed(const char *product, uint32_t type, int present, long ms)
{
    struct listed none;
    memset(&none, 0, sizeof none);
    for (long t = 0; t <= ms; t += 50) {
        struct listed list[64];
        unsigned n = list_devices(list, 64);
        struct listed *d = find_listed(list, n, product, type);
        if (present && d)
            return *d;
        if (!present && !d)
            return none;
        sleep_ms(50);
    }
    return present ? none : (struct listed){ .handle = (HANDLE)1 };
}

/* ---- Expectations ---- */

static void expect_key(const char *what, HANDLE device, int make, int flags, int vkey, uint32_t message)
{
    struct rec r;
    char label[160];
    if (!next_record(device, 1000, &r)) {
        snprintf(label, sizeof label, "%s: a record arrives", what);
        check(0, label, 0, 1);
        return;
    }
    snprintf(label, sizeof label, "%s: type", what);
    EQ(label, r.h.dwType, RIM_TYPEKEYBOARD);
    snprintf(label, sizeof label, "%s: size", what);
    EQ(label, r.h.dwSize, sizeof(RAWINPUTHEADER) + sizeof(RAWKEYBOARD));
    snprintf(label, sizeof label, "%s: header wParam", what);
    EQ(label, r.h.wParam, 0);
    snprintf(label, sizeof label, "%s: message wParam", what);
    EQ(label, r.wparam, RIM_INPUTSINK);
    snprintf(label, sizeof label, "%s: make code", what);
    EQ(label, r.u.k.MakeCode, make);
    snprintf(label, sizeof label, "%s: flags", what);
    EQ(label, r.u.k.Flags, flags);
    snprintf(label, sizeof label, "%s: virtual key", what);
    EQ(label, r.u.k.VKey, vkey);
    snprintf(label, sizeof label, "%s: message", what);
    EQ(label, r.u.k.Message, message);
    snprintf(label, sizeof label, "%s: extra information", what);
    EQ(label, r.u.k.ExtraInformation, 0);
}

static void expect_mouse(const char *what, HANDLE device, int usflags, int buttons, int data, int x, int y)
{
    struct rec r;
    char label[160];
    if (!next_record(device, 1000, &r)) {
        snprintf(label, sizeof label, "%s: a record arrives", what);
        check(0, label, 0, 1);
        return;
    }
    snprintf(label, sizeof label, "%s: type", what);
    EQ(label, r.h.dwType, RIM_TYPEMOUSE);
    snprintf(label, sizeof label, "%s: size", what);
    EQ(label, r.h.dwSize, sizeof(RAWINPUTHEADER) + sizeof(RAWMOUSE));
    snprintf(label, sizeof label, "%s: message wParam", what);
    EQ(label, r.wparam, RIM_INPUTSINK);
    snprintf(label, sizeof label, "%s: usFlags", what);
    EQ(label, r.u.m.usFlags, usflags);
    snprintf(label, sizeof label, "%s: button flags", what);
    EQ(label, r.u.m.usButtonFlags, buttons);
    snprintf(label, sizeof label, "%s: button data", what);
    EQ(label, r.u.m.usButtonData, (uint16_t)data);
    snprintf(label, sizeof label, "%s: x", what);
    EQ(label, r.u.m.lLastX, x);
    snprintf(label, sizeof label, "%s: y", what);
    EQ(label, r.u.m.lLastY, y);
    snprintf(label, sizeof label, "%s: raw buttons", what);
    EQ(label, r.u.m.ulRawButtons, 0);
}

static void expect_none(const char *what, HANDLE device, long ms)
{
    struct rec r;
    char label[160];
    snprintf(label, sizeof label, "%s: no record", what);
    int got = next_record(device, ms, &r);
    check(!got, label, got, 0);
}

static void expect_listed(const char *what, struct listed *d, uint32_t type)
{
    char label[160];
    snprintf(label, sizeof label, "%s: listed once", what);
    check(d && d->handle, label, d && d->handle, 1);
    if (!d || !d->handle)
        return;
    snprintf(label, sizeof label, "%s: path shape", what);
    check(d->path_ok, label, d->path_ok, 1);
    char ids[32];
    snprintf(ids, sizeof ids, "VID_%04X&PID_%04X", TEST_VENDOR, TEST_PRODUCT);
    snprintf(label, sizeof label, "%s: ids in the path", what);
    check(strstr(d->path, ids) != NULL, label, 0, 1);
    snprintf(label, sizeof label, "%s: opens", what);
    check(d->opened, label, d->opened, 1);
    snprintf(label, sizeof label, "%s: attribute size", what);
    EQ(label, d->attributes.Size, sizeof(HIDD_ATTRIBUTES));
    snprintf(label, sizeof label, "%s: vendor", what);
    EQ(label, d->attributes.VendorID, TEST_VENDOR);
    snprintf(label, sizeof label, "%s: product", what);
    EQ(label, d->attributes.ProductID, TEST_PRODUCT);
    snprintf(label, sizeof label, "%s: version", what);
    EQ(label, d->attributes.VersionNumber, TEST_VERSION);
    RID_DEVICE_INFO info;
    memset(&info, 0, sizeof info);
    info.cbSize = sizeof info;
    uint32_t size = sizeof info;
    snprintf(label, sizeof label, "%s: device information", what);
    EQ(label, GetRawInputDeviceInfoW(d->handle, RIDI_DEVICEINFO, &info, &size), sizeof info);
    snprintf(label, sizeof label, "%s: information type", what);
    EQ(label, info.dwType, type);
    if (type == RIM_TYPEKEYBOARD) {
        /* Wine's keyboard_info (rawinput.c 74). */
        check(info.u.keyboard.dwType == 0 && info.u.keyboard.dwSubType == 0 && info.u.keyboard.dwKeyboardMode == 1 &&
                  info.u.keyboard.dwNumberOfFunctionKeys == 12 && info.u.keyboard.dwNumberOfIndicators == 3 &&
                  info.u.keyboard.dwNumberOfKeysTotal == 101,
              "keyboard information is Wine's", 0, 1);
    } else {
        /* Wine's mouse_info (rawinput.c 75). */
        check(info.u.mouse.dwId == 1 && info.u.mouse.dwNumberOfButtons == 5 && info.u.mouse.dwSampleRate == 0 &&
                  info.u.mouse.fHasHorizontalWheel == 0,
              "mouse information is Wine's", 0, 1);
    }
}

static void post_mouse(HANDLE hwnd, int listen)
{
    pthread_mutex_lock(&log_lock);
    mouse_reg_result = -1;
    pthread_mutex_unlock(&log_lock);
    EQ(listen ? "post mouse listen" : "post mouse pause", PostMessageW(hwnd, WM_APP_MOUSE, listen, 0), 1);
    struct timespec until;
    clock_gettime(CLOCK_REALTIME, &until);
    until.tv_sec += 1;
    pthread_mutex_lock(&log_lock);
    while (mouse_reg_result < 0)
        if (pthread_cond_timedwait(&log_cond, &log_lock, &until) == ETIMEDOUT)
            break;
    int result = mouse_reg_result, error = mouse_reg_errno;
    pthread_mutex_unlock(&log_lock);
    EQ(listen ? "mouse usage registered again" : "mouse usage removed", result, 1);
    EQ(listen ? "mouse registration error" : "mouse removal error", error, 0);
}

/* A first hook thread, before any device: three hooks asked for that Wine
   refuses (hook.c 78-116), the start signaled, then a pump until WM_QUIT.
   It waits after the signal until the test lets it go, so the WM_QUIT is
   posted before its first GetMessageW. */
struct hook_thread {
    pthread_t thread;
    pthread_mutex_t lock;
    pthread_cond_t cond;
    int ready, go;
    uint32_t tid;
    HANDLE keyboard, mouse, other;
    int keyboard_errno, mouse_errno, other_errno;
    int messages;
};

static intptr_t hook_proc(int code, intptr_t wparam, intptr_t lparam)
{
    (void)code;
    (void)wparam;
    (void)lparam;
    return 0;
}

static void *hook_main(void *arg)
{
    struct hook_thread *h = arg;
    h->tid = GetCurrentThreadId();
    HANDLE module = GetModuleHandleW(NULL);
    errno = 0;
    h->keyboard = SetWindowsHookExW(13 /* WH_KEYBOARD_LL */, NULL, module, 0);
    h->keyboard_errno = errno;
    errno = 0;
    h->mouse = SetWindowsHookExW(14 /* WH_MOUSE_LL */, hook_proc, module, h->tid);
    h->mouse_errno = errno;
    errno = 0;
    h->other = SetWindowsHookExW(2 /* WH_KEYBOARD */, hook_proc, module, 0);
    h->other_errno = errno;
    pthread_mutex_lock(&h->lock);
    h->ready = 1;
    pthread_cond_broadcast(&h->cond);
    while (!h->go)
        pthread_cond_wait(&h->cond, &h->lock);
    pthread_mutex_unlock(&h->lock);
    MSG msg;
    while (GetMessageW(&msg, NULL, 0, 0))
        h->messages++;
    return NULL;
}

/* ---- Low-level hooks, as InputHookManager sets them ---- */

/* One call of a test hook: the keyboard's vkCode, scanCode and flags, or
   the mouse's mouseData, flags and point. */
struct hook_call
{
    int code;
    intptr_t wparam;
    uint32_t a, b, c;
};

static pthread_mutex_t call_lock = PTHREAD_MUTEX_INITIALIZER;
static struct hook_call calls[512];
static unsigned call_count, call_read;
static HANDLE live_keyboard, live_mouse;
static volatile int late_ms; /* the next keyboard call answers this late */

static void note_call(int code, intptr_t wparam, uint32_t a, uint32_t b, uint32_t c)
{
    pthread_mutex_lock(&call_lock);
    if (call_count < sizeof calls / sizeof calls[0])
        calls[call_count++] = (struct hook_call){ code, wparam, a, b, c };
    pthread_mutex_unlock(&call_lock);
}

/* PadForge's callbacks hold an event back by answering 1 and pass the rest
   through CallNextHookEx (InputHookManager.cs 691-705 and 780-794 at bb59658c8). These
   hold back S and the right button. */
/* The age of the oldest key by GetTickCount, whose clock the events have. */
static uint32_t oldest_key;

static intptr_t live_keyboard_proc(int code, intptr_t wparam, intptr_t lparam)
{
    const KBDLLHOOKSTRUCT *k = (const KBDLLHOOKSTRUCT *)lparam;
    uint32_t age = GetTickCount() - k->time;
    if (age > oldest_key)
        oldest_key = age;
    note_call(code, wparam, k->vkCode, k->scanCode, k->flags);
    if (late_ms) {
        int ms = late_ms;
        late_ms = 0;
        sleep_ms(ms);
    }
    if (code == 0 && k->vkCode == 0x53)
        return 1;
    return CallNextHookEx(live_keyboard, code, wparam, lparam);
}

static intptr_t live_mouse_proc(int code, intptr_t wparam, intptr_t lparam)
{
    const MSLLHOOKSTRUCT *m = (const MSLLHOOKSTRUCT *)lparam;
    note_call(code, wparam, m->mouseData, m->flags, (uint32_t)(m->pt_x | m->pt_y));
    if (code == 0 && (wparam == WM_RBUTTONDOWN || wparam == WM_RBUTTONUP))
        return 1;
    return CallNextHookEx(live_mouse, code, wparam, lparam);
}

/* The thread, as HookThreadProc runs it (InputHookManager.cs 648-685 at bb59658c8): both
   hooks set, a pump until WM_QUIT, then both removed. */
struct live_hooks {
    pthread_t thread;
    pthread_mutex_t lock;
    pthread_cond_t cond;
    int ready;
    uint32_t tid;
    HANDLE keyboard, mouse;
    int keyboard_errno, mouse_errno, unhooked_keyboard, unhooked_mouse, again, again_errno;
};

static void *live_main(void *arg)
{
    struct live_hooks *h = arg;
    h->tid = GetCurrentThreadId();
    HANDLE module = GetModuleHandleW(NULL);
    errno = 0;
    h->keyboard = live_keyboard = SetWindowsHookExW(13, live_keyboard_proc, module, 0);
    h->keyboard_errno = errno;
    errno = 0;
    h->mouse = live_mouse = SetWindowsHookExW(14, live_mouse_proc, module, 0);
    h->mouse_errno = errno;
    pthread_mutex_lock(&h->lock);
    h->ready = 1;
    pthread_cond_broadcast(&h->cond);
    pthread_mutex_unlock(&h->lock);
    MSG msg;
    while (GetMessageW(&msg, NULL, 0, 0))
        ;
    h->unhooked_keyboard = UnhookWindowsHookEx(h->keyboard);
    h->unhooked_mouse = UnhookWindowsHookEx(h->mouse);
    errno = 0;
    h->again = UnhookWindowsHookEx(h->keyboard);
    h->again_errno = errno;
    return NULL;
}

static int next_call(struct hook_call *out, long ms)
{
    for (long waited = 0;; waited += 5) {
        pthread_mutex_lock(&call_lock);
        int got = call_read < call_count;
        if (got)
            out[0] = calls[call_read++];
        pthread_mutex_unlock(&call_lock);
        if (got)
            return 1;
        if (waited >= ms)
            return 0;
        sleep_ms(5);
    }
}

static void expect_key_call(const char *what, intptr_t message, uint32_t vk, uint32_t scan, uint32_t flags)
{
    struct hook_call k;
    char label[160];
    snprintf(label, sizeof label, "%s: the keyboard hook is called", what);
    int got = next_call(&k, 1000);
    check(got, label, got, 1);
    if (!got)
        return;
    snprintf(label, sizeof label, "%s: code", what);
    EQ(label, k.code, 0);
    snprintf(label, sizeof label, "%s: message", what);
    EQ(label, k.wparam, message);
    snprintf(label, sizeof label, "%s: vkCode", what);
    EQ(label, k.a, vk);
    snprintf(label, sizeof label, "%s: scanCode", what);
    EQ(label, k.b, scan);
    snprintf(label, sizeof label, "%s: flags", what);
    EQ(label, k.c, flags);
}

static void expect_mouse_call(const char *what, intptr_t message, uint32_t data)
{
    struct hook_call m;
    char label[160];
    snprintf(label, sizeof label, "%s: the mouse hook is called", what);
    int got = next_call(&m, 1000);
    check(got, label, got, 1);
    if (!got)
        return;
    snprintf(label, sizeof label, "%s: code", what);
    EQ(label, m.code, 0);
    snprintf(label, sizeof label, "%s: message", what);
    EQ(label, m.wparam, message);
    snprintf(label, sizeof label, "%s: mouseData", what);
    EQ(label, m.a, data);
    snprintf(label, sizeof label, "%s: flags", what);
    EQ(label, m.b, 0);
    snprintf(label, sizeof label, "%s: point", what);
    EQ(label, m.c, 0);
}

static void expect_no_call(const char *what, long ms)
{
    struct hook_call k;
    char label[160];
    snprintf(label, sizeof label, "%s: no hook call", what);
    int got = next_call(&k, ms);
    check(!got, label, got, 0);
}

/* The event node of the named device, opened for reading and writing: the
   copy winshim makes of it when copy is set, which its physical path marks,
   or else the device itself. -1 when none is there within ms. */
static int open_node(const char *name, int copy, long ms)
{
    for (long waited = 0;; waited += 50) {
        DIR *dir = opendir("/dev/input");
        struct dirent *e;
        while (dir && (e = readdir(dir))) {
            if (strncmp(e->d_name, "event", 5))
                continue;
            char node[300];
            snprintf(node, sizeof node, "/dev/input/%s", e->d_name);
            int fd = open(node, O_RDWR | O_NONBLOCK | O_CLOEXEC);
            if (fd < 0)
                continue;
            char n[256] = "", phys[64] = "";
            ioctl(fd, EVIOCGNAME(sizeof n - 1), n);
            ioctl(fd, EVIOCGPHYS(sizeof phys - 1), phys);
            if (!strcmp(n, name) && (strcmp(phys, "winshim-copy") == 0) == (copy != 0)) {
                closedir(dir);
                return fd;
            }
            close(fd);
        }
        if (dir)
            closedir(dir);
        if (waited >= ms)
            return -1;
        sleep_ms(50);
    }
}

static void node_drain(int fd)
{
    struct input_event e;
    while (read(fd, &e, sizeof e) == (ssize_t)sizeof e)
        ;
}

/* Whether node fd gives the event within ms. Other events are passed over. */
static int node_saw(int fd, int type, int code, int value, long ms)
{
    for (long waited = 0;; waited += 10) {
        struct input_event e;
        while (read(fd, &e, sizeof e) == (ssize_t)sizeof e)
            if (e.type == type && e.code == code && e.value == value)
                return 1;
        if (waited >= ms)
            return 0;
        sleep_ms(10);
    }
}

/* How many events of a type a node gives in ms. */
static int count_type(int fd, int type, long ms)
{
    int n = 0;
    for (long waited = 0;; waited += 10) {
        struct input_event e;
        while (read(fd, &e, sizeof e) == (ssize_t)sizeof e)
            n += e.type == type;
        if (waited >= ms)
            return n;
        sleep_ms(10);
    }
}

static long since_ms(const struct timespec *t0)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (t.tv_sec - t0->tv_sec) * 1000L + (t.tv_nsec - t0->tv_nsec) / 1000000L;
}

/* ---- The list for the program itself (winshim_input_listen) ---- */

struct box_input
{
    uint16_t step, flags, code, scan;
    int32_t x, y;
};
void winshim_input_listen(int);
int winshim_input_read(struct box_input *, int);

static pthread_mutex_t list_lock = PTHREAD_MUTEX_INITIALIZER;
static char list_text[8192];

/* Each entry is one word: K is a key with its flags, virtual key and scan
   code, B a button, M motion, P a place, W a wheel, D the devices and L that
   something was missed. */
static void *list_main(void *arg)
{
    (void)arg;
    for (;;) {
        struct box_input all[16];
        int n = winshim_input_read(all, 16);
        pthread_mutex_lock(&list_lock);
        for (int i = 0; i < n; i++) {
            const struct box_input *e = &all[i];
            size_t at = strlen(list_text);
            char *to = list_text + at;
            size_t room = sizeof list_text - at;
            if (e->step == 1)
                snprintf(to, room, "K%d:%x:%x ", e->flags, e->code, e->scan);
            else if (e->step == 2)
                snprintf(to, room, "B%d:%d ", e->flags, e->code);
            else if (e->step == 6)
                snprintf(to, room, "D ");
            else if (e->step == 7)
                snprintf(to, room, "L ");
            else
                snprintf(to, room, "%c%d,%d ", e->step == 3 ? 'M' : e->step == 4 ? 'P' : 'W', e->x, e->y);
        }
        pthread_mutex_unlock(&list_lock);
    }
    return NULL;
}

/* What the list said since the last call, some time after it last said
   anything. */
static void expect_list(const char *what, const char *want)
{
    sleep_ms(150);
    pthread_mutex_lock(&list_lock);
    int same = !strcmp(list_text, want);
    if (!same)
        printf("  the list said \"%s\", and \"%s\" is wanted\n", list_text, want);
    list_text[0] = 0;
    pthread_mutex_unlock(&list_lock);
    check(same, what, same, 1);
}

/* While the hooks above hold back S and the right button and have the devices
   grabbed. */
static void the_list(int keyboard, int mouse)
{
    pthread_t thread;
    pthread_create(&thread, NULL, list_main, NULL);
    pthread_detach(thread);
    key(keyboard, KEY_A, 1);
    key(keyboard, KEY_A, 0);
    expect_list("the list says nothing before somebody listens", "");
    winshim_input_listen(1);
    expect_list("it begins with the devices", "L D ");
    for (int i = 0; i < 3; i++) {
        key(keyboard, KEY_A, 1);
        key(keyboard, KEY_A, 0);
    }
    expect_list("three quick taps", "K1:41:1e K0:41:1e K1:41:1e K0:41:1e K1:41:1e K0:41:1e ");
    key(keyboard, KEY_S, 1);
    key(keyboard, KEY_S, 0);
    expect_list("a key the hook holds back", "K1:53:1f K0:53:1f ");
    key(keyboard, KEY_RIGHTCTRL, 1);
    key(keyboard, KEY_RIGHTCTRL, 2);
    key(keyboard, KEY_PAUSE, 1);
    key(keyboard, KEY_PAUSE, 0);
    key(keyboard, KEY_RIGHTCTRL, 0);
    expect_list("the flags of a scan code, and a repeat", "K1:a3:11d K3:a3:11d K1:13:21d K0:13:21d K0:a3:11d ");
    emit(mouse, EV_KEY, BTN_RIGHT, 1);
    emit(mouse, EV_REL, REL_X, 7);
    emit(mouse, EV_REL, REL_Y, -3);
    emit(mouse, EV_REL, REL_WHEEL, -1);
    syn(mouse);
    key(mouse, BTN_RIGHT, 0);
    expect_list("a frame is motion, then buttons, then the wheel", "M7,-3 B1:3 W0,-120 B0:3 ");
    for (int i = 0; i < 5; i++) {
        key(mouse, BTN_SIDE, 1);
        key(mouse, BTN_SIDE, 0);
        emit(mouse, EV_REL, REL_HWHEEL, 1);
        syn(mouse);
    }
    expect_list("no click and no step is missed", "B1:4 B0:4 W120,0 B1:4 B0:4 W120,0 B1:4 B0:4 W120,0 B1:4 B0:4 W120,0 "
                                                 "B1:4 B0:4 W120,0 ");
    int fd = make_device("shimtest second hook mouse", ABSOLUTE);
    expect_list("a device comes", "D ");
    emit(fd, EV_ABS, ABS_X, 32767);
    emit(fd, EV_ABS, ABS_Y, 16384);
    emit(fd, EV_KEY, BTN_LEFT, 1);
    syn(fd);
    expect_list("a pointer that says places", "P65535,32768 B1:1 ");
    destroy_device(fd);
    expect_list("a device that goes lets go of what it holds", "B0:1 D ");
    /* Most keyboards have their media keys on a node of their own. Raw Input
       and the hooks do not see it, and it is not grabbed. */
    pthread_mutex_lock(&call_lock);
    int calls = call_count;
    pthread_mutex_unlock(&call_lock);
    pthread_mutex_lock(&log_lock);
    int records = rec_count;
    pthread_mutex_unlock(&log_lock);
    uint32_t listed = 0, still = 0;
    GetRawInputDeviceList(NULL, &listed, sizeof(RAWINPUTDEVICELIST));
    fd = make_device("shimtest keyboard Consumer Control", MEDIAKEYS);
    expect_list("a node of media keys comes", "D ");
    key(fd, KEY_VOLUMEUP, 1);
    key(fd, KEY_VOLUMEUP, 2);
    key(fd, KEY_VOLUMEUP, 0);
    key(fd, KEY_PLAYPAUSE, 1);
    key(fd, KEY_PLAYPAUSE, 0);
    expect_list("its keys", "K1:af:130 K3:af:130 K0:af:130 K1:b3:122 K0:b3:122 ");
    GetRawInputDeviceList(NULL, &still, sizeof(RAWINPUTDEVICELIST));
    pthread_mutex_lock(&call_lock);
    calls = call_count - calls;
    pthread_mutex_unlock(&call_lock);
    pthread_mutex_lock(&log_lock);
    records = rec_count - records;
    pthread_mutex_unlock(&log_lock);
    check(!calls && !records && still == listed, "nobody else sees that node", calls + records, 0);
    key(fd, KEY_MUTE, 1);
    destroy_device(fd);
    expect_list("a key of it is down as it goes", "K1:ad:120 K0:ad:120 D ");
    fd = make_device("shimtest second hook mouse", REL | MEDIAKEYS);
    expect_list("a mouse with such keys", "D ");
    key(fd, KEY_MUTE, 1);
    key(fd, KEY_MUTE, 0);
    destroy_device(fd);
    expect_list("and what it sent before it went", "K1:ad:120 K0:ad:120 D ");
    fd = make_device("shimtest pad", GAMEPAD | MEDIAKEYS);
    key(fd, KEY_MUTE, 1);
    key(fd, KEY_MUTE, 0);
    destroy_device(fd);
    fd = make_device("shimtest remote", STICK | REL | NOBUTTONS | REMOTEKEYS);
    key(fd, KEY_ENTER, 1);
    key(fd, KEY_ENTER, 0);
    destroy_device(fd);
    expect_list("a controller's keys and a remote control's are not a keyboard's", "");
    key(keyboard, KEY_A, 1);
    expect_list("a key is down", "K1:41:1e ");
    winshim_input_listen(0);
    key(keyboard, KEY_A, 0);
    expect_list("and nobody listens any more", "");
    pthread_mutex_lock(&log_lock);
    rec_read = rec_count;
    pthread_mutex_unlock(&log_lock);
    pthread_mutex_lock(&call_lock);
    call_read = call_count;
    pthread_mutex_unlock(&call_lock);
}

static uint32_t idle_tid;

static void *tid_thread(void *arg)
{
    (void)arg;
    idle_tid = GetCurrentThreadId();
    sleep_ms(400);
    return NULL;
}

int main(void)
{
    if (geteuid() != 0) {
        fprintf(stderr, "shimtest needs root for /dev/uinput\n");
        return 2;
    }
    setvbuf(stdout, NULL, _IOLBF, 0);

    /* A thread that made no user32 call has no queue, so a thread message
       to it fails (queue.c 3147-3162). Checked first, before this process
       made any queue. */
    pthread_t idle;
    pthread_create(&idle, NULL, tid_thread, NULL);
    sleep_ms(100);
    errno = 0;
    EQ("thread message to a thread with no queue fails", PostThreadMessage(idle_tid, 0x400, 0, 0), 0);
    EQ("thread message to a thread with no queue error", errno, 87);
    pthread_join(idle, NULL);

    /* Three hooks Wine refuses (hook.c 78-116): no procedure, a low-level
       hook for one thread, and a kind the box does not keep. Each refusal
       makes the thread's queue, so Stop's WM_QUIT (InputHookManager.cs
       505-517 at bb59658c8) reaches the thread even before its first GetMessageW. None
       starts the reader, so the keyboard below is still found by its first
       scan. */
    struct hook_thread h = {0};
    pthread_mutex_init(&h.lock, NULL);
    pthread_cond_init(&h.cond, NULL);
    pthread_create(&h.thread, NULL, hook_main, &h);
    pthread_mutex_lock(&h.lock);
    while (!h.ready)
        pthread_cond_wait(&h.cond, &h.lock);
    pthread_mutex_unlock(&h.lock);
    check(h.keyboard == NULL, "a hook with no procedure is refused", h.keyboard != NULL, 0);
    EQ("a hook with no procedure error", h.keyboard_errno, 1427);
    check(h.mouse == NULL, "a low-level hook for one thread is refused", h.mouse != NULL, 0);
    EQ("a low-level hook for one thread error", h.mouse_errno, 1429);
    check(h.other == NULL, "a WH_KEYBOARD hook is refused", h.other != NULL, 0);
    EQ("a WH_KEYBOARD hook error", h.other_errno, 50);
    errno = 0;
    EQ("quit posted to the hook thread before its pump", PostThreadMessageW(h.tid, WM_QUIT, 0, 0), 1);
    EQ("quit to the hook thread error", errno, 0);
    pthread_mutex_lock(&h.lock);
    h.go = 1;
    pthread_cond_broadcast(&h.cond);
    pthread_mutex_unlock(&h.lock);
    struct timespec until;
    clock_gettime(CLOCK_REALTIME, &until);
    until.tv_sec += 2;
    check(pthread_timedjoin_np(h.thread, NULL, &until) == 0, "the hook thread ends", 0, 1);
    EQ("the hook thread's pump saw only the quit", h.messages, 0);
    errno = 0;
    EQ("thread message to the ended hook thread fails", PostThreadMessageW(h.tid, 0x400, 0, 0), 0);
    EQ("thread message to the ended hook thread error", errno, 87);

    /* The keyboard is made before the first Raw Input call, so the reader's
       first scan finds it. */
    int kfd = make_device("shimtest keyboard", KEYS | LEDS | BELL);
    sleep_ms(300);

    struct pump p;
    pump_start(&p, 0);
    check(p.atom >= 0xC001, "class atom", p.atom, 0xC001);
    check(p.hwnd != NULL, "message window made", p.hwnd != NULL, 1);
    EQ("six usages registered", p.reg, 1);
    if (!p.reg) {
        printf("registration failed, error %d\n", p.reg_errno);
        destroy_device(kfd);
        return 1;
    }

    /* Windows and classes, from a thread that is not the window's. */
    errno = 0;
    check(CreateWindowExW(0, class_name, NULL, 0, 0, 0, 0, 0, NULL, NULL, NULL, NULL) == NULL,
          "a window with no message parent is refused", 0, 1);
    EQ("a window with no message parent error", errno, 50);
    WNDCLASSEXW again;
    memset(&again, 0, sizeof again);
    again.cbSize = sizeof again;
    again.lpfnWndProc = wndproc;
    again.lpszClassName = class_name;
    errno = 0;
    EQ("a class registered twice is refused", RegisterClassExW(&again), 0);
    EQ("a class registered twice error", errno, 1410);
    errno = 0;
    EQ("another thread's window is not destroyed", DestroyWindow(p.hwnd), 0);
    EQ("another thread's window error", errno, 5);
    uint32_t owner = 1;
    errno = 0;
    EQ("no window has no thread", GetWindowThreadProcessId(NULL, &owner), 0);
    EQ("and the error for it", errno, 1400);
    EQ("and leaves the process as it was", owner, 1);
    EQ("a window's thread", GetWindowThreadProcessId(p.hwnd, &owner), p.tid);
    EQ("and its process", owner, (uint32_t)getpid());
    EQ("the thread alone", GetWindowThreadProcessId(p.hwnd, NULL), p.tid);
    errno = 0;
    EQ("a class with a window is not unregistered", UnregisterClassW(class_name, NULL), 0);
    EQ("a class with a window error", errno, 1412);

    /* Registration checks Wine makes (rawinput.c 627-700). */
    RAWINPUTDEVICE bad = { 1, 6, RIDEV_INPUTSINK, NULL };
    errno = 0;
    EQ("an input sink with no window is refused", RegisterRawInputDevices(&bad, 1, sizeof bad), 0);
    EQ("an input sink with no window error", errno, 87);
    bad.dwFlags = RIDEV_REMOVE;
    bad.hwndTarget = p.hwnd;
    errno = 0;
    EQ("a removal with a window is refused", RegisterRawInputDevices(&bad, 1, sizeof bad), 0);
    EQ("a removal with a window error", errno, 87);
    errno = 0;
    EQ("a wrong element size is refused", RegisterRawInputDevices(&bad, 1, sizeof bad - 1), 0);
    EQ("a wrong element size error", errno, 87);

    /* The list. */
    struct listed list[64];
    unsigned n = list_devices(list, 64);
    int order_ok = 1, builtin = 0;
    for (unsigned i = 0; i < n; i++) {
        if (i && list[i].type < list[i - 1].type)
            order_ok = 0;
        check(list[i].path_ok, "every listed path has Wine's shape", list[i].path_ok, 1);
        check(list[i].type <= RIM_TYPEHID, "every listed type is a mouse, a keyboard or HID", list[i].type, 2);
        printf("LISTED %s \"%s\"\n",
               list[i].type == RIM_TYPEKEYBOARD ? "keyboard" : list[i].type == RIM_TYPEHID ? "HID" : "mouse",
               list[i].product);
        if (list[i].type == RIM_TYPEKEYBOARD && strstr(list[i].product, "Raspberry Pi Internal Keyboard"))
            builtin = 1;
        check(strncmp(list[i].product, "vc4-hdmi", 8) != 0, "no HDMI CEC input is listed", 1, 0);
    }
    check(order_ok, "mice are listed before keyboards, and HID collections last", order_ok, 1);
    check(builtin, "the board's own keyboard is listed", builtin, 1);
    struct listed *kb = find_listed(list, n, "shimtest keyboard", RIM_TYPEKEYBOARD);
    expect_listed("test keyboard", kb, RIM_TYPEKEYBOARD);
    if (!kb) {
        destroy_device(kfd);
        printf("RESULT %d passed, %d failed\n", passes, failures);
        return 1;
    }
    HANDLE K = kb->handle;
    if (n > 1) {
        uint32_t small = 1;
        RAWINPUTDEVICELIST one[1];
        errno = 0;
        EQ("a short list fails", GetRawInputDeviceList(one, &small, sizeof one[0]), NO_ANSWER);
        EQ("a short list error", errno, 122);
        EQ("a short list gives the count", small, n);
    }
    {
        char16_t name[8];
        uint32_t chars = 8;
        errno = 0;
        EQ("a short name buffer fails", GetRawInputDeviceInfoW(K, RIDI_DEVICENAME, name, &chars), NO_ANSWER);
        EQ("a short name buffer error", errno, 122);
        check(chars > 8, "a short name buffer gives the length", chars, 9);
    }

    /* Keys, as Wine's queue_keyboard_message and rawkeyboard_init give them
       (queue.c 2329-2466 and 2039-2076). */
    key(kfd, KEY_A, 1);
    expect_key("A make", K, 0x1E, 0, 0x41, WM_KEYDOWN);
    int16_t s1 = GetAsyncKeyState(0x41), s2 = GetAsyncKeyState(0x41);
    EQ("A held: first ask", (uint16_t)s1, 0x8001);
    EQ("A held: second ask", (uint16_t)s2, 0x8000);
    key(kfd, KEY_A, 2);
    expect_key("A repeat", K, 0x1E, 0, 0x41, WM_KEYDOWN);
    key(kfd, KEY_A, 0);
    expect_key("A break", K, 0x1E, 1, 0x41, WM_KEYUP);
    EQ("A up", (uint16_t)GetAsyncKeyState(0x41) & 0x8000, 0);

    key(kfd, KEY_RIGHTCTRL, 1);
    expect_key("RCtrl make", K, 0x1D, 2, 0x11, WM_KEYDOWN);
    check((GetAsyncKeyState(0xA3) & 0x8000) && (GetAsyncKeyState(0x11) & 0x8000), "RCtrl and Ctrl down", 0, 1);
    key(kfd, KEY_RIGHTCTRL, 0);
    expect_key("RCtrl break", K, 0x1D, 3, 0x11, WM_KEYUP);
    check(!(GetAsyncKeyState(0x11) & 0x8000), "Ctrl up", 1, 0);

    key(kfd, KEY_KPENTER, 1);
    expect_key("KP Enter make", K, 0x1C, 2, 0x0D, WM_KEYDOWN);
    key(kfd, KEY_KPENTER, 0);
    expect_key("KP Enter break", K, 0x1C, 3, 0x0D, WM_KEYUP);

    key(kfd, KEY_PAUSE, 1);
    expect_key("Pause make", K, 0x1D, 4, 0x13, WM_KEYDOWN);
    key(kfd, KEY_PAUSE, 0);
    expect_key("Pause break", K, 0x1D, 5, 0x13, WM_KEYUP);

    key(kfd, KEY_LEFTSHIFT, 1);
    expect_key("LShift make", K, 0x2A, 0, 0x10, WM_KEYDOWN);
    key(kfd, KEY_RIGHTSHIFT, 1);
    expect_key("RShift make", K, 0x36, 0, 0x10, WM_KEYDOWN);
    key(kfd, KEY_LEFTSHIFT, 0);
    expect_key("LShift break", K, 0x2A, 1, 0x10, WM_KEYUP);
    check(GetAsyncKeyState(0x10) & 0x8000, "Shift down while RShift is", 0, 1);
    key(kfd, KEY_RIGHTSHIFT, 0);
    expect_key("RShift break", K, 0x36, 1, 0x10, WM_KEYUP);
    check(!(GetAsyncKeyState(0x10) & 0x8000), "Shift up", 1, 0);

    key(kfd, KEY_LEFTALT, 1);
    expect_key("Alt alone make", K, 0x38, 0, 0x12, WM_SYSKEYDOWN);
    key(kfd, KEY_LEFTALT, 0);
    expect_key("Alt alone break", K, 0x38, 1, 0x12, WM_SYSKEYUP);

    key(kfd, KEY_LEFTALT, 1);
    expect_key("Alt+A: Alt make", K, 0x38, 0, 0x12, WM_SYSKEYDOWN);
    key(kfd, KEY_A, 1);
    expect_key("Alt+A: A make", K, 0x1E, 0, 0x41, WM_SYSKEYDOWN);
    key(kfd, KEY_A, 0);
    expect_key("Alt+A: A break", K, 0x1E, 1, 0x41, WM_SYSKEYUP);
    key(kfd, KEY_LEFTALT, 0);
    expect_key("Alt+A: Alt break", K, 0x38, 1, 0x12, WM_KEYUP);

    key(kfd, KEY_LEFTCTRL, 1);
    expect_key("Ctrl+Alt: Ctrl make", K, 0x1D, 0, 0x11, WM_KEYDOWN);
    key(kfd, KEY_LEFTALT, 1);
    expect_key("Ctrl+Alt: Alt make", K, 0x38, 0, 0x12, WM_KEYDOWN);
    key(kfd, KEY_LEFTALT, 0);
    expect_key("Ctrl+Alt: Alt break", K, 0x38, 1, 0x12, WM_KEYUP);
    key(kfd, KEY_LEFTCTRL, 0);
    expect_key("Ctrl+Alt: Ctrl break", K, 0x1D, 1, 0x11, WM_KEYUP);

    key(kfd, KEY_F10, 1);
    expect_key("F10 make", K, 0x44, 0, 0x79, WM_SYSKEYDOWN);
    key(kfd, KEY_F10, 0);
    expect_key("F10 break", K, 0x44, 1, 0x79, WM_SYSKEYUP);

    /* NumLock turns numpad 7 from Home into its digit. Two NumLock presses
       leave the console's state as it was. */
    struct rec r;
    key(kfd, KEY_KP7, 1);
    int first = next_record(K, 1000, &r) ? r.u.k.VKey : -1;
    key(kfd, KEY_KP7, 0);
    next_record(K, 1000, &r);
    key(kfd, KEY_NUMLOCK, 1);
    expect_key("NumLock make", K, 0x45, 0, 0x90, WM_KEYDOWN);
    key(kfd, KEY_NUMLOCK, 0);
    expect_key("NumLock break", K, 0x45, 1, 0x90, WM_KEYUP);
    key(kfd, KEY_KP7, 1);
    int second = next_record(K, 1000, &r) ? r.u.k.VKey : -1;
    key(kfd, KEY_KP7, 0);
    next_record(K, 1000, &r);
    check((first == 0x24 && second == 0x67) || (first == 0x67 && second == 0x24), "NumLock flips numpad 7",
          first * 256 + second, 0x2467);
    /* With NumLock on, numpad 7 is its digit, and Shift changes nothing in
       it. NumLock is turned on for this if it is off now, and the state the
       test began in is put back after. */
    if (first == 0x67 || second == 0x67) {
        if (second == 0x24) {
            key(kfd, KEY_NUMLOCK, 1);
            key(kfd, KEY_NUMLOCK, 0);
            next_record(K, 1000, &r);
            next_record(K, 1000, &r);
        }
        key(kfd, KEY_LEFTSHIFT, 1);
        next_record(K, 1000, &r);
        key(kfd, KEY_KP7, 1);
        expect_key("Shift+numpad 7 with NumLock on", K, 0x47, 0, 0x67, WM_KEYDOWN);
        check(GetAsyncKeyState(0x10) & 0x8000, "Shift stays down for it", 0, 1);
        key(kfd, KEY_KP7, 0);
        expect_key("Shift+numpad 7 break", K, 0x47, 1, 0x67, WM_KEYUP);
        key(kfd, KEY_LEFTSHIFT, 0);
        next_record(K, 1000, &r);
        key(kfd, KEY_KP7, 1);
        expect_key("numpad 7 with NumLock on", K, 0x47, 0, 0x67, WM_KEYDOWN);
        key(kfd, KEY_KP7, 0);
        next_record(K, 1000, &r);
        if (first == 0x24) {
            key(kfd, KEY_NUMLOCK, 1);
            key(kfd, KEY_NUMLOCK, 0);
            next_record(K, 1000, &r);
            next_record(K, 1000, &r);
        }
    }
    printf("NUMLOCK seed: %s\n", first == 0x67 ? "on" : first == 0x24 ? "off" : "unknown");

    /* A mouse that arrives after the start, with high-resolution wheels. */
    int mfd = make_device("shimtest mouse", REL | HIRES);
    struct listed m = wait_listed("shimtest mouse", RIM_TYPEMOUSE, 1, 3000);
    expect_listed("hot-plugged mouse", m.handle ? &m : NULL, RIM_TYPEMOUSE);
    HANDLE M = m.handle;
    if (M) {
        emit(mfd, EV_REL, REL_X, 5);
        emit(mfd, EV_REL, REL_Y, -3);
        syn(mfd);
        expect_mouse("motion", M, 0, 0, 0, 5, -3);
        key(mfd, BTN_LEFT, 1);
        expect_mouse("left down", M, 0, 0x0001, 0, 0, 0);
        check(GetAsyncKeyState(0x01) & 0x8000, "left button down", 0, 1);
        key(mfd, BTN_LEFT, 0);
        expect_mouse("left up", M, 0, 0x0002, 0, 0, 0);
        check(!(GetAsyncKeyState(0x01) & 0x8000), "left button up", 1, 0);
        key(mfd, BTN_MIDDLE, 1);
        expect_mouse("middle down", M, 0, 0x0010, 0, 0, 0);
        key(mfd, BTN_MIDDLE, 0);
        expect_mouse("middle up", M, 0, 0x0020, 0, 0, 0);
        key(mfd, BTN_SIDE, 1);
        expect_mouse("side down", M, 0, 0x0040, 0, 0, 0);
        check(GetAsyncKeyState(0x05) & 0x8000, "XBUTTON1 down", 0, 1);
        key(mfd, BTN_SIDE, 0);
        expect_mouse("side up", M, 0, 0x0080, 0, 0, 0);
        key(mfd, BTN_EXTRA, 1);
        expect_mouse("extra down", M, 0, 0x0100, 0, 0, 0);
        key(mfd, BTN_EXTRA, 0);
        expect_mouse("extra up", M, 0, 0x0200, 0, 0, 0);
        emit(mfd, EV_REL, REL_WHEEL, 1);
        emit(mfd, EV_REL, REL_WHEEL_HI_RES, 120);
        syn(mfd);
        expect_mouse("wheel notch, high resolution", M, 0, 0x0400, 120, 0, 0);
        emit(mfd, EV_REL, REL_WHEEL_HI_RES, -60);
        syn(mfd);
        expect_mouse("half notch back", M, 0, 0x0400, -60, 0, 0);
        emit(mfd, EV_REL, REL_HWHEEL, 1);
        emit(mfd, EV_REL, REL_HWHEEL_HI_RES, 120);
        syn(mfd);
        expect_mouse("horizontal notch", M, 0, 0x0800, 120, 0, 0);
        emit(mfd, EV_REL, REL_X, 2);
        emit(mfd, EV_KEY, BTN_RIGHT, 1);
        emit(mfd, EV_REL, REL_WHEEL_HI_RES, 120);
        emit(mfd, EV_REL, REL_HWHEEL_HI_RES, -120);
        syn(mfd);
        expect_mouse("one frame: motion, right down, wheel", M, 0, 0x0404, 120, 2, 0);
        expect_mouse("one frame: its horizontal wheel", M, 0, 0x0800, -120, 0, 0);
        key(mfd, BTN_RIGHT, 0);
        expect_mouse("right up", M, 0, 0x0008, 0, 0, 0);

        /* The mouse usage taken away and given back on the pump, as
           ApplyMouseListening does, with a key as the positive control in
           the same window. */
        post_mouse(p.hwnd, 0);
        emit(mfd, EV_REL, REL_X, 7);
        syn(mfd);
        key(kfd, KEY_A, 1);
        expect_key("control key while the mice are not listened to", K, 0x1E, 0, 0x41, WM_KEYDOWN);
        key(kfd, KEY_A, 0);
        expect_key("control key break", K, 0x1E, 1, 0x41, WM_KEYUP);
        expect_none("motion while the mice are not listened to", M, 300);
        post_mouse(p.hwnd, 1);
        emit(mfd, EV_REL, REL_Y, 4);
        syn(mfd);
        expect_mouse("motion after listening again", M, 0, 0, 0, 0, 4);
    }

    /* A mouse with no high-resolution wheel, and one with absolute
       position. */
    int pfd = make_device("shimtest plain mouse", REL);
    struct listed pm = wait_listed("shimtest plain mouse", RIM_TYPEMOUSE, 1, 3000);
    expect_listed("plain mouse", pm.handle ? &pm : NULL, RIM_TYPEMOUSE);
    if (pm.handle) {
        emit(pfd, EV_REL, REL_WHEEL, 1);
        syn(pfd);
        expect_mouse("plain wheel notch", pm.handle, 0, 0x0400, 120, 0, 0);
        emit(pfd, EV_REL, REL_HWHEEL, -1);
        syn(pfd);
        expect_mouse("plain horizontal notch", pm.handle, 0, 0x0800, -120, 0, 0);
    }
    int afd = make_device("shimtest absolute mouse", ABSOLUTE);
    struct listed am = wait_listed("shimtest absolute mouse", RIM_TYPEMOUSE, 1, 3000);
    expect_listed("absolute mouse", am.handle ? &am : NULL, RIM_TYPEMOUSE);
    if (am.handle) {
        emit(afd, EV_ABS, ABS_X, 16384);
        emit(afd, EV_ABS, ABS_Y, 32767);
        syn(afd);
        expect_mouse("absolute position", am.handle, 1, 0, 0, 32768, 65535);
        key(afd, BTN_LEFT, 1);
        expect_mouse("absolute left down", am.handle, 1, 0x0001, 0, 32768, 65535);
        key(afd, BTN_LEFT, 0);
        expect_mouse("absolute left up", am.handle, 1, 0x0002, 0, 32768, 65535);
    }

    /* One node that is a keyboard and a mouse: two handles, two paths. */
    int cfd = make_device("shimtest combo", KEYS | REL);
    struct listed ck = wait_listed("shimtest combo", RIM_TYPEKEYBOARD, 1, 3000);
    struct listed cm = wait_listed("shimtest combo", RIM_TYPEMOUSE, 1, 3000);
    expect_listed("combo as keyboard", ck.handle ? &ck : NULL, RIM_TYPEKEYBOARD);
    expect_listed("combo as mouse", cm.handle ? &cm : NULL, RIM_TYPEMOUSE);
    check(ck.handle != cm.handle, "combo handles differ", 0, 1);
    if (ck.handle && cm.handle) {
        key(cfd, KEY_Q, 1);
        expect_key("combo Q make", ck.handle, 0x10, 0, 0x51, WM_KEYDOWN);
        key(cfd, KEY_Q, 0);
        expect_key("combo Q break", ck.handle, 0x10, 1, 0x51, WM_KEYUP);
        emit(cfd, EV_REL, REL_X, -9);
        syn(cfd);
        expect_mouse("combo motion", cm.handle, 0, 0, 0, -9, 0);
        /* Shift held when the device leaves is let go. */
        key(cfd, KEY_LEFTSHIFT, 1);
        expect_key("combo Shift make", ck.handle, 0x2A, 0, 0x10, WM_KEYDOWN);
        check(GetAsyncKeyState(0x10) & 0x8000, "Shift down before the combo leaves", 0, 1);
    }

    /* Pointing sticks: one with no button, as the kernel makes every remote
       control receiver, is no mouse, and one with full keys is a keyboard;
       one with buttons, a trackpoint, is a mouse. The trackpoint is the
       positive control for the two that are not listed. */
    int rfd = make_device("shimtest remote", STICK | REL | NOBUTTONS | REMOTEKEYS);
    int kpfd = make_device("shimtest remote keyboard", STICK | REL | NOBUTTONS | KEYS);
    int tfd = make_device("shimtest trackpoint", STICK | REL);
    struct listed tp = wait_listed("shimtest trackpoint", RIM_TYPEMOUSE, 1, 3000);
    expect_listed("trackpoint", tp.handle ? &tp : NULL, RIM_TYPEMOUSE);
    struct listed rk = wait_listed("shimtest remote keyboard", RIM_TYPEKEYBOARD, 1, 3000);
    expect_listed("remote with full keys", rk.handle ? &rk : NULL, RIM_TYPEKEYBOARD);
    {
        struct listed all[64];
        unsigned count = list_devices(all, 64);
        int remote_listed = 0, remote_keyboard_as_mouse = 0;
        for (unsigned i = 0; i < count; i++) {
            if (!strcmp(all[i].product, "shimtest remote"))
                remote_listed = 1;
            if (!strcmp(all[i].product, "shimtest remote keyboard") && all[i].type == RIM_TYPEMOUSE)
                remote_keyboard_as_mouse = 1;
        }
        check(!remote_listed, "a pointing stick with no button is not listed", remote_listed, 0);
        check(!remote_keyboard_as_mouse, "a remote with full keys is not a mouse", remote_keyboard_as_mouse, 0);
    }
    if (tp.handle) {
        emit(tfd, EV_REL, REL_X, 3);
        syn(tfd);
        expect_mouse("trackpoint motion", tp.handle, 0, 0, 0, 3, 0);
    }
    if (rk.handle) {
        key(kpfd, KEY_Q, 1);
        expect_key("remote keyboard Q make", rk.handle, 0x10, 0, 0x51, WM_KEYDOWN);
        key(kpfd, KEY_Q, 0);
        expect_key("remote keyboard Q break", rk.handle, 0x10, 1, 0x51, WM_KEYUP);
    }
    destroy_device(rfd);
    destroy_device(kpfd);
    destroy_device(tfd);

    /* Removal. */
    char old_path[300];
    snprintf(old_path, sizeof old_path, "%s", m.path);
    destroy_device(mfd);
    struct listed gone = wait_listed("shimtest mouse", RIM_TYPEMOUSE, 0, 3000);
    check(!gone.handle, "the removed mouse leaves the list", gone.handle != NULL, 0);
    if (M) {
        char16_t wide[300], scratch[300];
        size_t i = 0;
        for (; old_path[i] && i + 1 < 300; i++)
            wide[i] = (char16_t)old_path[i];
        wide[i] = 0;
        uint32_t chars = 300;
        errno = 0;
        EQ("the removed mouse's handle fails", GetRawInputDeviceInfoW(M, RIDI_DEVICENAME, scratch, &chars), NO_ANSWER);
        EQ("the removed mouse's handle error", errno, 6);
        errno = 0;
        check(CreateFile(wide, 0, 3, NULL, 3, 0, NULL) == INVALID_HANDLE_VALUE, "the removed mouse's path fails to open",
              0, 1);
        EQ("the removed mouse's path error", errno, 2);
    }
    destroy_device(cfd);
    gone = wait_listed("shimtest combo", RIM_TYPEKEYBOARD, 0, 3000);
    check(!gone.handle, "the removed combo leaves the list", gone.handle != NULL, 0);
    check(!(GetAsyncKeyState(0x10) & 0x8000), "Shift let go when the combo left", 1, 0);
    destroy_device(pfd);
    destroy_device(afd);

    /* Low-level hooks, set and removed as InputHookManager does. While they
       are set, each keyboard and mouse is grabbed and given a copy, once no
       key is held on it, and the hooks' answers decide what reaches the
       records and the copy. */
    {
        int real = open_node("shimtest keyboard", 0, 1000);
        check(real >= 0, "the test keyboard's node opens", real >= 0, 1);
        int gfd = make_device("shimtest gamepad keys", KEYS | GAMEPAD);
        struct listed gk = wait_listed("shimtest gamepad keys", RIM_TYPEKEYBOARD, 1, 3000);
        expect_listed("keyboard with a gamepad button", gk.handle ? &gk : NULL, RIM_TYPEKEYBOARD);
        int greal = open_node("shimtest gamepad keys", 0, 1000);
        int hfd = make_device("shimtest hook mouse", REL);
        struct listed hm = wait_listed("shimtest hook mouse", RIM_TYPEMOUSE, 1, 3000);
        expect_listed("hook mouse", hm.handle ? &hm : NULL, RIM_TYPEMOUSE);
        key(kfd, KEY_W, 1);
        expect_key("W held before the hooks", K, 0x11, 0, 0x57, WM_KEYDOWN);

        struct live_hooks lh;
        memset(&lh, 0, sizeof lh);
        pthread_mutex_init(&lh.lock, NULL);
        pthread_cond_init(&lh.cond, NULL);
        pthread_create(&lh.thread, NULL, live_main, &lh);
        pthread_mutex_lock(&lh.lock);
        while (!lh.ready)
            pthread_cond_wait(&lh.cond, &lh.lock);
        pthread_mutex_unlock(&lh.lock);
        check(lh.keyboard != NULL, "the keyboard hook is set", lh.keyboard != NULL, 1);
        EQ("the keyboard hook error", lh.keyboard_errno, 0);
        check(lh.mouse != NULL, "the mouse hook is set", lh.mouse != NULL, 1);
        EQ("the mouse hook error", lh.mouse_errno, 0);
        int copy = open_node("shimtest keyboard", 1, 2000);
        check(copy >= 0, "the test keyboard gets a copy", copy >= 0, 1);
        int mcopy = open_node("shimtest hook mouse", 1, 2000);
        check(mcopy >= 0, "the hook mouse gets a copy", mcopy >= 0, 1);
        int gcopy = open_node("shimtest gamepad keys", 1, 300);
        check(gcopy < 0, "a keyboard with a gamepad button gets no copy", gcopy >= 0, 0);
        if (gcopy >= 0)
            close(gcopy);
        {
            struct listed all[64];
            unsigned count = list_devices(all, 64), copies = 0;
            for (unsigned i = 0; i < count; i++)
                if (!strcmp(all[i].product, "shimtest keyboard"))
                    copies++;
            EQ("the copy is not listed", copies, 1);
        }

        /* W was held when the hooks were set, so its node is not grabbed
           yet, and W's break reaches another reader of the node. */
        if (real >= 0)
            node_drain(real);
        key(kfd, KEY_W, 0);
        expect_key_call("W break", WM_KEYUP, 0x57, 0x11, 0x80);
        expect_key("W break under the hooks", K, 0x11, 1, 0x57, WM_KEYUP);
        check(real >= 0 && node_saw(real, EV_KEY, KEY_W, 0, 500), "W's break reaches the node's other reader", 0, 1);
        sleep_ms(200);

        /* A goes on to its record, the copy and the hook. The grabbed node's
           other reader sees none of it. */
        if (real >= 0)
            node_drain(real);
        if (copy >= 0)
            node_drain(copy);
        key(kfd, KEY_A, 1);
        expect_key_call("A make", WM_KEYDOWN, 0x41, 0x1E, 0);
        expect_key("A make under the hooks", K, 0x1E, 0, 0x41, WM_KEYDOWN);
        check(copy >= 0 && node_saw(copy, EV_KEY, KEY_A, 1, 500), "A's make reaches the copy", 0, 1);
        key(kfd, KEY_A, 2);
        expect_key_call("A repeat", WM_KEYDOWN, 0x41, 0x1E, 0);
        expect_key("A repeat under the hooks", K, 0x1E, 0, 0x41, WM_KEYDOWN);
        check(copy >= 0 && node_saw(copy, EV_KEY, KEY_A, 2, 500), "A's repeat reaches the copy", 0, 1);
        key(kfd, KEY_A, 0);
        expect_key_call("A break", WM_KEYUP, 0x41, 0x1E, 0x80);
        expect_key("A break under the hooks", K, 0x1E, 1, 0x41, WM_KEYUP);
        check(copy >= 0 && node_saw(copy, EV_KEY, KEY_A, 0, 500), "A's break reaches the copy", 0, 1);
        check(real >= 0 && !node_saw(real, EV_KEY, KEY_A, 1, 100), "the grabbed node's other reader sees no A", 1, 0);

        /* S is held back: no record, no key state, nothing on the copy. */
        key(kfd, KEY_S, 1);
        expect_key_call("S make", WM_KEYDOWN, 0x53, 0x1F, 0);
        expect_none("S make held back", K, 200);
        check(!(GetAsyncKeyState(0x53) & 0x8000), "S held back is not down", 1, 0);
        key(kfd, KEY_S, 0);
        expect_key_call("S break", WM_KEYUP, 0x53, 0x1F, 0x80);
        expect_none("S break held back", K, 200);
        check(copy >= 0 && !node_saw(copy, EV_KEY, KEY_S, 1, 100), "S does not reach the copy", 1, 0);

        /* Right Ctrl: the hook sees the right key itself, with
           LLKHF_EXTENDED, and the record the plain key. */
        key(kfd, KEY_RIGHTCTRL, 1);
        expect_key_call("RCtrl make", WM_KEYDOWN, 0xA3, 0x1D, 0x01);
        expect_key("RCtrl make under the hooks", K, 0x1D, 2, 0x11, WM_KEYDOWN);
        key(kfd, KEY_RIGHTCTRL, 0);
        expect_key_call("RCtrl break", WM_KEYUP, 0xA3, 0x1D, 0x81);
        expect_key("RCtrl break under the hooks", K, 0x1D, 3, 0x11, WM_KEYUP);

        /* Three keys have other codes for a hook than for Raw Input: the
           right Shift and Num Lock are extended there, and Pause is scan
           code 0x45. Num Lock is pressed twice, which leaves its state as it
           was. */
        key(kfd, KEY_RIGHTSHIFT, 1);
        expect_key_call("RShift make", WM_KEYDOWN, 0xA1, 0x36, 0x01);
        expect_key("RShift make under the hooks", K, 0x36, 0, 0x10, WM_KEYDOWN);
        key(kfd, KEY_RIGHTSHIFT, 0);
        expect_key_call("RShift break", WM_KEYUP, 0xA1, 0x36, 0x81);
        expect_key("RShift break under the hooks", K, 0x36, 1, 0x10, WM_KEYUP);
        for (int turn = 0; turn < 2; turn++) {
            key(kfd, KEY_NUMLOCK, 1);
            expect_key_call("NumLock make", WM_KEYDOWN, 0x90, 0x45, 0x01);
            expect_key("NumLock make under the hooks", K, 0x45, 0, 0x90, WM_KEYDOWN);
            key(kfd, KEY_NUMLOCK, 0);
            expect_key_call("NumLock break", WM_KEYUP, 0x90, 0x45, 0x81);
            expect_key("NumLock break under the hooks", K, 0x45, 1, 0x90, WM_KEYUP);
        }
        key(kfd, KEY_PAUSE, 1);
        expect_key_call("Pause make", WM_KEYDOWN, 0x13, 0x45, 0);
        expect_key("Pause make under the hooks", K, 0x1D, 4, 0x13, WM_KEYDOWN);
        key(kfd, KEY_PAUSE, 0);
        expect_key_call("Pause break", WM_KEYUP, 0x13, 0x45, 0x80);
        expect_key("Pause break under the hooks", K, 0x1D, 5, 0x13, WM_KEYUP);

        /* The keyboard with a gamepad button is not grabbed: the hook sees
           its keys, and so does another reader of its node. */
        if (greal >= 0 && gk.handle) {
            node_drain(greal);
            key(gfd, KEY_Q, 1);
            expect_key_call("gamepad keyboard Q make", WM_KEYDOWN, 0x51, 0x10, 0);
            expect_key("gamepad keyboard Q make", gk.handle, 0x10, 0, 0x51, WM_KEYDOWN);
            check(node_saw(greal, EV_KEY, KEY_Q, 1, 500), "the ungrabbed node's other reader sees Q", 0, 1);
            key(gfd, KEY_Q, 0);
            expect_key_call("gamepad keyboard Q break", WM_KEYUP, 0x51, 0x10, 0x80);
            expect_key("gamepad keyboard Q break", gk.handle, 0x10, 1, 0x51, WM_KEYUP);
        }

        /* The mouse: the right button is held back, the side button goes on
           with its X number, and motion calls no hook. */
        if (mcopy >= 0 && hm.handle) {
            node_drain(mcopy);
            key(hfd, BTN_RIGHT, 1);
            expect_mouse_call("right down", WM_RBUTTONDOWN, 0);
            expect_none("right down held back", hm.handle, 200);
            key(hfd, BTN_RIGHT, 0);
            expect_mouse_call("right up", WM_RBUTTONUP, 0);
            expect_none("right up held back", hm.handle, 200);
            check(!node_saw(mcopy, EV_KEY, BTN_RIGHT, 1, 100), "the right button does not reach the copy", 1, 0);
            key(hfd, BTN_SIDE, 1);
            expect_mouse_call("side down", WM_XBUTTONDOWN, 1u << 16);
            expect_mouse("side down under the hooks", hm.handle, 0, 0x0040, 0, 0, 0);
            check(node_saw(mcopy, EV_KEY, BTN_SIDE, 1, 500), "the side button reaches the copy", 0, 1);
            key(hfd, BTN_SIDE, 0);
            expect_mouse_call("side up", WM_XBUTTONUP, 1u << 16);
            expect_mouse("side up under the hooks", hm.handle, 0, 0x0080, 0, 0, 0);
            emit(hfd, EV_REL, REL_X, 5);
            syn(hfd);
            expect_mouse("motion under the hooks", hm.handle, 0, 0, 0, 5, 0);
            check(node_saw(mcopy, EV_REL, REL_X, 5, 500), "motion reaches the copy", 0, 1);
            expect_no_call("motion", 100);
        }

        /* A light set on the copy reaches the keyboard. */
        if (copy >= 0 && real >= 0) {
            unsigned long on_copy = 0, on_real = 0;
            ioctl(copy, EVIOCGLED(sizeof on_copy), &on_copy);
            ioctl(real, EVIOCGLED(sizeof on_real), &on_real);
            EQ("the copy's lights are the keyboard's", on_copy & 7, on_real & 7);
            int was = (int)((on_copy >> LED_CAPSL) & 1);
            node_drain(kfd);
            emit(copy, EV_LED, LED_CAPSL, !was);
            check(node_saw(kfd, EV_LED, LED_CAPSL, !was, 1000), "Caps Lock set on the copy reaches the keyboard", 0, 1);
            emit(copy, EV_LED, LED_CAPSL, was);
            check(node_saw(kfd, EV_LED, LED_CAPSL, was, 1000), "Caps Lock put back on the copy reaches the keyboard", 0,
                  1);
        }

        /* A bell sounded on the copy, as the console sounds one
           (drivers/tty/vt/keyboard.c 247-263), reaches the keyboard once.
           A sound passes on each time it is sent (input.c 288-295), so
           its echo from the keyboard must not go back to the copy. The
           kernel hands what was sent to a node to the node's readers at
           its next report (input.c 318-343), so three empty reports give
           an echo three chances to come round. */
        if (copy >= 0) {
            for (int value = 1; value >= 0; value--) {
                node_drain(kfd);
                emit(copy, EV_SND, SND_BELL, value);
                check(node_saw(kfd, EV_SND, SND_BELL, value, 1000),
                      value ? "a bell sounded on the copy reaches the keyboard" : "the bell's end reaches the keyboard", 0,
                      1);
                for (int i = 0; i < 3; i++) {
                    syn(kfd);
                    sleep_ms(50);
                }
                int again = count_type(kfd, EV_SND, 300);
                check(again == 0, value ? "the bell reaches it once" : "the end reaches it once", again, 0);
            }
        }

        the_list(kfd, hfd);

        /* A hook that answers late is waited for 2 s, its event goes on,
           and until it answers the thread's hooks are passed over. */
        late_ms = 2600;
        struct timespec t0;
        clock_gettime(CLOCK_MONOTONIC, &t0);
        key(kfd, KEY_E, 1);
        struct rec late;
        int got = next_record(K, 3500, &late);
        long took = since_ms(&t0);
        check(got && late.u.k.VKey == 0x45 && late.u.k.Flags == 0, "E goes on when its hook answers late", got, 1);
        check(took >= 1900 && took <= 2500, "the late hook is waited for 2 s", took, 2000);
        expect_key_call("E make, answered late", WM_KEYDOWN, 0x45, 0x12, 0);
        clock_gettime(CLOCK_MONOTONIC, &t0);
        key(kfd, KEY_E, 0);
        expect_key("E break while the hook is late", K, 0x12, 1, 0x45, WM_KEYUP);
        took = since_ms(&t0);
        check(took < 300, "a hook still late is passed over at once", took, 0);
        expect_no_call("E break while the hook is late", 100);
        sleep_ms(800);
        key(kfd, KEY_A, 1);
        expect_key_call("A make after the late hook", WM_KEYDOWN, 0x41, 0x1E, 0);
        expect_key("A make after the late hook", K, 0x1E, 0, 0x41, WM_KEYDOWN);
        key(kfd, KEY_A, 0);
        expect_key_call("A break after the late hook", WM_KEYUP, 0x41, 0x1E, 0x80);
        expect_key("A break after the late hook", K, 0x1E, 1, 0x41, WM_KEYUP);

        /* Stop: the pump ends, the hooks go, and the copies with them. */
        EQ("quit posted to the hook thread", PostThreadMessageW(lh.tid, WM_QUIT, 0, 0), 1);
        struct timespec until;
        clock_gettime(CLOCK_REALTIME, &until);
        until.tv_sec += 2;
        check(pthread_timedjoin_np(lh.thread, NULL, &until) == 0, "the hook thread ends", 0, 1);
        check(oldest_key < 5000, "a key's event has the time that GetTickCount says", oldest_key, 0);
        EQ("the keyboard hook is removed", lh.unhooked_keyboard, 1);
        EQ("the mouse hook is removed", lh.unhooked_mouse, 1);
        EQ("a removed hook is not removed again", lh.again, 0);
        EQ("a removed hook error", lh.again_errno, 1404);
        int left = 0;
        for (int i = 0; i < 40 && !left; i++) {
            int fd = open_node("shimtest keyboard", 1, 0);
            if (fd >= 0) {
                close(fd);
                sleep_ms(50);
            } else {
                left = 1;
            }
        }
        check(left, "the copy goes with the hooks", left, 1);
        if (real >= 0)
            node_drain(real);
        key(kfd, KEY_A, 1);
        check(real >= 0 && node_saw(real, EV_KEY, KEY_A, 1, 500), "the node's other reader sees A again", 0, 1);
        expect_key("A make after the hooks", K, 0x1E, 0, 0x41, WM_KEYDOWN);
        key(kfd, KEY_A, 0);
        expect_key("A break after the hooks", K, 0x1E, 1, 0x41, WM_KEYUP);
        expect_no_call("A after the hooks", 100);
        if (copy >= 0)
            close(copy);
        if (mcopy >= 0)
            close(mcopy);
        if (real >= 0)
            close(real);
        if (greal >= 0)
            close(greal);
        destroy_device(gfd);
        destroy_device(hfd);
    }

    /* Stop, as RawInputListener.Stop posts WM_QUIT to the window. */
    EQ("quit posted to the window", PostMessageW(p.hwnd, WM_QUIT, 0, 0), 1);
    check(pump_join(&p), "the pump ends", 0, 1);
    EQ("the pump's last message", p.quit_message, WM_QUIT);
    EQ("the pump destroys its window", p.destroyed, 1);

    /* A key between the two runs goes to no window. */
    key(kfd, KEY_A, 1);
    key(kfd, KEY_A, 0);
    sleep_ms(200);

    /* Start again: the class stays registered, so the window is made by
       its name, as MessagePumpThread does after a Stop. This run ends by
       thread message, as PrecisionTouchpadReader ends its pump. */
    struct pump q;
    pump_start(&q, 1);
    EQ("the second run's class is refused", q.atom, 0);
    EQ("the second run's class error", q.atom_errno, 1410);
    check(q.hwnd != NULL, "the second run's window is made by name", q.hwnd != NULL, 1);
    EQ("the second run registers", q.reg, 1);
    expect_none("the key between runs", K, 100);
    key(kfd, KEY_A, 1);
    expect_key("A make in the second run", K, 0x1E, 0, 0x41, WM_KEYDOWN);
    key(kfd, KEY_A, 0);
    expect_key("A break in the second run", K, 0x1E, 1, 0x41, WM_KEYUP);
    EQ("quit posted to the thread", PostThreadMessage(q.tid, WM_QUIT, 0, 0), 1);
    check(pump_join(&q), "the second pump ends", 0, 1);
    EQ("the second pump destroys its window", q.destroyed, 1);
    EQ("the class is unregistered", q.unregistered, 1);
    errno = 0;
    EQ("an unregistered class is not found", UnregisterClassW(class_name, NULL), 0);
    EQ("an unregistered class error", errno, 1411);

    destroy_device(kfd);
    printf("RESULT %d passed, %d failed\n", passes, failures);
    return failures ? 1 : 0;
}
