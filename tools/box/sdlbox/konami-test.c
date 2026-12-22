/* Checks the reader of Konami's P3IO and P4IO (konami.c) against the box's
   own SDL, without the box's program. In one folder: libsdlbox.so as
   install.sh builds it, libSDL3.so.0, and

     gcc -Wall -Wextra -rdynamic -o konami-test konami-test.c -L. -l:libsdlbox.so -l:libSDL3.so.0 -lpthread -ldl -Wl,-rpath,'$ORIGIN'
     gcc -pthread -o konami-board konami-board.c

   ./konami-test host makes up the boards and the kernel's USB calls in this
   program, so it needs no root and touches no device. The program's own
   open, opendir, inotify_add_watch, ioctl, close and clock_gettime stand
   before the C library's for the layer, and a folder in /tmp holds what
   /sys/bus/usb/devices and /dev/bus/usb would. Its clock runs a millisecond
   ahead at each update, so the waits cost no time.

   ./konami-test board runs as root with raw_gadget and dummy_hcd loaded,
   against the stand-ins on the board's own USB host
   (tools/linux-probe/konami-board.c). ./konami-test two connects two boards
   of a kind at once, which takes tools/linux-probe/konami-vhci.c built as
   konami-board and vhci_hcd in place of the two modules.

   The frames and the reports are those of the fork's own tests
   (test/testkonamip3io.c 97-100 and 203, test/testkonamip4io.c 48-60 at
   a322fcfced), and the inputs' bits those of its protocol headers. */
#define _GNU_SOURCE
#include "sdlbox.h"

#include <dirent.h>
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/usb/ch9.h>
#include <linux/usbdevice_fs.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/inotify.h>
#include <sys/ioctl.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>

typedef struct SDL_Gamepad SDL_Gamepad;
bool SDL_Init(uint32_t flags);
void SDL_Quit(void);
void SDL_UpdateJoysticks(void);
void SDL_PumpEvents(void);
SDL_JoystickID *SDL_GetJoysticks(int *count);
const char *SDL_GetJoystickNameForID(SDL_JoystickID id);
const char *SDL_GetJoystickPathForID(SDL_JoystickID id);
uint16_t SDL_GetJoystickVendorForID(SDL_JoystickID id);
uint16_t SDL_GetJoystickProductForID(SDL_JoystickID id);
int SDL_GetJoystickTypeForID(SDL_JoystickID id);
bool SDL_IsGamepad(SDL_JoystickID id);
SDL_Gamepad *SDL_OpenGamepad(SDL_JoystickID id);
void SDL_CloseGamepad(SDL_Gamepad *gamepad);
SDL_Joystick *SDL_GetGamepadJoystick(SDL_Gamepad *gamepad);
bool SDL_GetGamepadButton(SDL_Gamepad *gamepad, int button);
char *SDL_GetGamepadMapping(SDL_Gamepad *gamepad);
SDL_Joystick *SDL_OpenJoystick(SDL_JoystickID id);
void SDL_CloseJoystick(SDL_Joystick *joystick);
bool SDL_JoystickConnected(SDL_Joystick *joystick);
bool SDL_GetJoystickButton(SDL_Joystick *joystick, int button);
int SDL_GetNumJoystickAxes(SDL_Joystick *joystick);
int SDL_GetNumJoystickButtons(SDL_Joystick *joystick);
int SDL_GetNumJoystickHats(SDL_Joystick *joystick);
bool SDL_SetHint(const char *name, const char *value);
bool SDL_ResetHint(const char *name);
void SDL_SetLogPriority(int category, int priority);
void SDL_SetLogOutputFunction(void (*callback)(void *, int, int, const char *), void *userdata);

#define JOYSTICK_AND_GAMEPAD 0x00002200u
#define LOG_DEBUG 3
#define P3IO_HINT "SDL_JOYSTICK_HIDAPI_KONAMI_P3IO"
#define P4IO_HINT "SDL_JOYSTICK_HIDAPI_KONAMI_P4IO"
#define LAYOUT_HINT "SDL_JOYSTICK_HIDAPI_KONAMI_P4IO_LAYOUT"
#define P1 "Konami P3IO DDR P1"
#define P2 "Konami P3IO DDR P2"

static int passed, failed;

#define CHECK(condition) check(condition, #condition, __LINE__)
static bool check(bool ok, const char *what, int line)
{
    if (ok)
        passed++;
    else {
        failed++;
        printf("FAILED at %d: %s\n", line, what);
    }
    return ok;
}

/* The made-up host. */

#define DEVICES "/sys/bus/usb/devices"
#define NODES "/dev/bus/usb"
#define OUT 0x02
#define REPLIES 0x81
#define INPUTS 0x83

struct packet
{
    int length;
    uint8_t data[64];
};

struct pipe
{
    uint8_t interface, address, type, size;
    int waiting, errors; /* packets not read yet, and reads that fail next */
    struct packet packets[64];
};

struct command
{
    double at;
    int length;
    uint8_t data[64];
};

struct device
{
    bool there;
    char name[16];
    int product, bus, number, fd;
    unsigned int claimed;
    struct pipe pipes[4];
    int count;
    struct usbdevfs_urb *queued[32], *done[64];
    int queue, finished;
    /* How it behaves: answers nothing, takes nothing, refuses a claim, says
       so to INIT, answers a byte at a time, fills a P4IO reply to 64 bytes. */
    bool mute, hold, refuse, split, fill;
    uint8_t status;
    struct command commands[128];
    int sent, opened;
    int wrong; /* calls the kernel would refuse */
};

static bool made_up;
static char tree[] = "/tmp/konami-XXXXXX";
static struct device devices[2];
static uint64_t ahead;
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;

static double now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec * 1000 + (double)t.tv_nsec / 1e6;
}

int clock_gettime(clockid_t clock, struct timespec *t)
{
    int result = (int)syscall(SYS_clock_gettime, clock, t);
    if (!result && clock == CLOCK_MONOTONIC) {
        uint64_t ns = (uint64_t)t->tv_nsec + __atomic_load_n(&ahead, __ATOMIC_RELAXED);
        t->tv_sec += (time_t)(ns / 1000000000);
        t->tv_nsec = (long)(ns % 1000000000);
    }
    return result;
}

static const char *moved(const char *path, char room[512])
{
    if (made_up && !strncmp(path, DEVICES, strlen(DEVICES)))
        snprintf(room, 512, "%s/devices%s", tree, path + strlen(DEVICES));
    else if (made_up && !strncmp(path, NODES, strlen(NODES)))
        snprintf(room, 512, "%s/nodes%s", tree, path + strlen(NODES));
    else
        return path;
    return room;
}

static struct pipe *pipe_of(struct device *d, uint8_t address)
{
    for (int i = 0; i < d->count; i++)
        if (d->pipes[i].address == address)
            return &d->pipes[i];
    return NULL;
}

/* Bytes the device sends, in packets of its endpoint. */
static void send(struct device *d, uint8_t address, const void *data, int length)
{
    struct pipe *p = pipe_of(d, address);
    int most = d->split && address == REPLIES ? 1 : p->size, at = 0;
    do {
        struct packet *packet = &p->packets[p->waiting++];
        packet->length = length - at < most ? length - at : most;
        memcpy(packet->data, (const uint8_t *)data + at, (size_t)packet->length);
        at += packet->length;
    } while (at < length);
}

static void answer(struct device *d, const uint8_t *c, int length)
{
    struct command *kept = &d->commands[d->sent++ % 128];
    kept->at = now();
    kept->length = length;
    memcpy(kept->data, c, (size_t)length);
    if (d->mute)
        return;
    if (d->product == 0x8008) {
        uint8_t reply[11] = { 0xAA, 0x03, c[2], c[3], c[3] == 0x2F ? d->status : c[4] };
        if (c[3] == 0x01) {
            static const uint8_t version[7] = { 0x47, 0x33, 0x32, 0x00, 0x02, 0x02, 0x06 };
            reply[1] = 0x09;
            memcpy(reply + 4, version, sizeof version);
        }
        send(d, REPLIES, reply, c[3] == 0x01 ? 11 : 5);
    } else {
        uint8_t reply[64] = { 0xAA, c[1], c[2], 0x00 };
        static const uint8_t info[12] = { 0x00, 0x00, 0x00, 0x0B, 0x00, 0x01, 0x01, 0x02, 0x42, 0x4D, 0x50, 0x55 };
        int size = 4;
        if (c[1] == 0x01) {
            reply[3] = 0x2C;
            memcpy(reply + 4, info, sizeof info);
            memcpy(reply + 16, "Jun 12 2013", 11);
            memcpy(reply + 32, "19:24:19", 8);
            size = 48;
        }
        send(d, 0x82, reply, d->fill ? 64 : size);
    }
}

static void finish(struct device *d, int at, int status)
{
    d->queued[at]->status = status;
    d->done[d->finished++] = d->queued[at];
    memmove(d->queued + at, d->queued + at + 1, (size_t)(--d->queue - at) * sizeof *d->queued);
}

/* Moves what can move. A read ends on a short packet or when it is full. */
static void run(struct device *d)
{
    for (int i = 0; i < d->queue; i++) {
        struct usbdevfs_urb *urb = d->queued[i];
        struct pipe *p = pipe_of(d, urb->endpoint);
        bool earlier = false;
        for (int k = 0; k < i; k++)
            earlier = earlier || d->queued[k]->endpoint == urb->endpoint;
        if (earlier)
            continue;
        if (!(p->address & USB_DIR_IN)) {
            if (d->hold)
                continue;
            urb->actual_length = urb->buffer_length;
            answer(d, urb->buffer, urb->buffer_length);
            finish(d, i, 0);
            i = -1;
            continue;
        }
        if (p->errors) {
            p->errors--;
            finish(d, i, -EPIPE);
            i = -1;
            continue;
        }
        while (p->waiting) {
            struct packet packet = p->packets[0];
            int room = urb->buffer_length - urb->actual_length;
            memmove(p->packets, p->packets + 1, (size_t)--p->waiting * sizeof packet);
            memcpy((uint8_t *)urb->buffer + urb->actual_length, packet.data,
                   (size_t)(packet.length < room ? packet.length : room));
            urb->actual_length += packet.length < room ? packet.length : room;
            if (packet.length > room || packet.length < p->size || urb->actual_length == urb->buffer_length) {
                finish(d, i, packet.length > room ? -EOVERFLOW : 0);
                i = -1;
                break;
            }
        }
    }
}

static int refused(int error)
{
    errno = error;
    return -1;
}

static int call(struct device *d, unsigned long request, void *data)
{
    if (request == USBDEVFS_DISCONNECT_CLAIM) {
        struct usbdevfs_disconnect_claim *c = data;
        d->wrong += c->flags != USBDEVFS_DISCONNECT_CLAIM_EXCEPT_DRIVER || strcmp(c->driver, "usbfs");
        if (!d->there)
            return refused(ENODEV);
        if (d->refuse || d->claimed >> c->interface & 1)
            return refused(EBUSY);
        d->claimed |= 1u << c->interface;
        return 0;
    }
    if (request == USBDEVFS_SUBMITURB) {
        struct usbdevfs_urb *urb = data;
        struct pipe *p = pipe_of(d, urb->endpoint);
        if (!d->there)
            return refused(ENODEV);
        if (!p || !(d->claimed >> p->interface & 1) || urb->buffer_length <= 0 ||
            urb->type != (p->type == USB_ENDPOINT_XFER_INT ? USBDEVFS_URB_TYPE_INTERRUPT : USBDEVFS_URB_TYPE_BULK)) {
            d->wrong++;
            return refused(EINVAL);
        }
        for (int i = 0; i < d->queue; i++)
            d->wrong += d->queued[i] == urb;
        urb->actual_length = 0;
        d->queued[d->queue++] = urb;
        run(d);
        return 0;
    }
    if (request == USBDEVFS_REAPURBNDELAY) {
        run(d);
        if (!d->finished)
            return refused(d->there ? EAGAIN : ENODEV);
        (*(struct usbdevfs_urb **)data) = d->done[0];
        memmove(d->done, d->done + 1, (size_t)--d->finished * sizeof *d->done);
        return 0;
    }
    if (request == USBDEVFS_DISCARDURB) {
        for (int i = 0; i < d->queue; i++)
            if (d->queued[i] == data) {
                finish(d, i, -ENOENT);
                return 0;
            }
        return refused(EINVAL);
    }
    d->wrong++;
    return refused(ENOTTY);
}

int ioctl(int fd, unsigned long request, ...)
{
    static int (*next)(int, unsigned long, ...);
    va_list list;
    va_start(list, request);
    void *data = va_arg(list, void *);
    va_end(list);
    for (int i = 0; i < 2 && made_up; i++)
        if (devices[i].fd == fd) {
            pthread_mutex_lock(&lock);
            int result = call(&devices[i], request, data);
            pthread_mutex_unlock(&lock);
            return result;
        }
    if (!next)
        next = (int (*)(int, unsigned long, ...))dlsym(RTLD_NEXT, "ioctl");
    return next(fd, request, data);
}

int open(const char *path, int flags, ...)
{
    static int (*next)(const char *, int, ...);
    char room[512];
    va_list list;
    va_start(list, flags);
    int mode = flags & (O_CREAT | __O_TMPFILE) ? va_arg(list, int) : 0;
    va_end(list);
    if (!next)
        next = (int (*)(const char *, int, ...))dlsym(RTLD_NEXT, "open");
    int fd = next(moved(path, room), flags, mode);
    for (int i = 0; i < 2 && made_up && fd >= 0; i++) {
        char node[64];
        snprintf(node, sizeof node, NODES "/%03d/%03d", devices[i].bus, devices[i].number);
        if (devices[i].there && !strcmp(node, path)) {
            devices[i].wrong += devices[i].fd >= 0;
            devices[i].fd = fd;
            devices[i].opened++;
        }
    }
    return fd;
}

/* Closing a node ends its transfers and gives the interfaces back. */
int close(int fd)
{
    static int (*next)(int);
    if (!next)
        next = (int (*)(int))dlsym(RTLD_NEXT, "close");
    for (int i = 0; i < 2 && made_up; i++)
        if (devices[i].fd == fd) {
            devices[i].fd = -1;
            devices[i].queue = devices[i].finished = 0;
            devices[i].claimed = 0;
        }
    return next(fd);
}

DIR *opendir(const char *path)
{
    static DIR *(*next)(const char *);
    char room[512];
    if (!next)
        next = (DIR *(*)(const char *))dlsym(RTLD_NEXT, "opendir");
    return next(moved(path, room));
}

int inotify_add_watch(int fd, const char *path, uint32_t events)
{
    static int (*next)(int, const char *, uint32_t);
    char room[512];
    if (!next)
        next = (int (*)(int, const char *, uint32_t))dlsym(RTLD_NEXT, "inotify_add_watch");
    return next(fd, moved(path, room), events);
}

static void put(const char *folder, const char *name, const void *data, size_t length)
{
    char path[512];
    snprintf(path, sizeof path, "%s/%s", folder, name);
    FILE *file = fopen(path, "w");
    if (!file || fwrite(data, 1, length, file) != length) {
        perror(path);
        exit(2);
    }
    fclose(file);
}

static void put_number(const char *folder, const char *name, const char *format, int number)
{
    char text[16];
    put(folder, name, text, (size_t)snprintf(text, sizeof text, format, number));
}

/* Connects a device. Its node comes last, as udev's change of it does. */
static void connect_device(int which, const char *name, int number)
{
    struct device *d = &devices[which];
    char folder[512], node[512];
    uint8_t all[256] = { USB_DT_DEVICE_SIZE, USB_DT_DEVICE, 0x00, 0x02, 0, 0, 0, 64, 0xCF, 0x1C,
                         (uint8_t)d->product, (uint8_t)(d->product >> 8), 0, 1, 0, 0, 0, 1 };
    size_t at = USB_DT_DEVICE_SIZE, start = at, interfaces = 0;
    static const uint8_t config[USB_DT_CONFIG_SIZE] = { USB_DT_CONFIG_SIZE, USB_DT_CONFIG, 0, 0, 0, 1, 0, 0xC0, 50 };
    memcpy(all + at, config, sizeof config);
    at += sizeof config;
    for (int i = 0; i < d->count; i++) {
        const struct pipe *p = &d->pipes[i];
        if (!i || p->interface != d->pipes[i - 1].interface) {
            uint8_t endpoints = 0;
            for (int k = i; k < d->count && d->pipes[k].interface == p->interface; k++)
                endpoints++;
            uint8_t interface[USB_DT_INTERFACE_SIZE] = { USB_DT_INTERFACE_SIZE, USB_DT_INTERFACE, p->interface, 0,
                                                         endpoints, 0xFF, 0, 0, 0 };
            memcpy(all + at, interface, sizeof interface);
            at += sizeof interface;
            interfaces++;
        }
        uint8_t endpoint[USB_DT_ENDPOINT_SIZE] = { USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, p->address, p->type,
                                                   p->size, 0, 1 };
        memcpy(all + at, endpoint, sizeof endpoint);
        at += sizeof endpoint;
    }
    all[start + 2] = (uint8_t)(at - start);
    all[start + 4] = (uint8_t)interfaces;
    snprintf(d->name, sizeof d->name, "%s", name);
    d->bus = 1;
    d->number = number;
    d->fd = -1;
    d->claimed = 0;
    d->queue = d->finished = d->sent = d->opened = 0;
    for (int i = 0; i < d->count; i++)
        d->pipes[i].waiting = d->pipes[i].errors = 0;
    snprintf(folder, sizeof folder, "%s/devices/%s", tree, name);
    mkdir(folder, 0755);
    put_number(folder, "idVendor", "%04x\n", 0x1CCF);
    put_number(folder, "idProduct", "%04x\n", d->product);
    put_number(folder, "busnum", "%d\n", d->bus);
    put_number(folder, "devnum", "%d\n", number);
    put_number(folder, "bConfigurationValue", "%d\n", 1);
    put(folder, "descriptors", all, at);
    d->there = true;
    snprintf(folder, sizeof folder, "%s/nodes/001", tree);
    snprintf(node, sizeof node, "%03d", number);
    put(folder, node, "", 0);
}

/* The kernel ends a gone device's transfers before its node goes. */
static void disconnect_device(int which)
{
    struct device *d = &devices[which];
    char command[600];
    d->there = false;
    while (d->queue)
        finish(d, 0, -ESHUTDOWN);
    snprintf(command, sizeof command, "rm -r %s/devices/%s %s/nodes/001/%03d", tree, d->name, tree, d->number);
    CHECK(system(command) == 0);
}

static void make(int which, int product, const struct pipe *pipes, int count)
{
    struct device *d = &devices[which];
    memset(d, 0, sizeof *d);
    d->product = product;
    d->fd = -1;
    d->count = count;
    memcpy(d->pipes, pipes, (size_t)count * sizeof *pipes);
}

#define BULK USB_ENDPOINT_XFER_BULK
#define INTERRUPT USB_ENDPOINT_XFER_INT
static const struct pipe p3io_pipes[3] = {
    { .address = OUT, .type = BULK, .size = 64 },
    { .address = REPLIES, .type = BULK, .size = 64 },
    { .address = INPUTS, .type = INTERRUPT, .size = 16 },
};
static const struct pipe p4io_pipes[3] = {
    { .address = 0x01, .type = BULK, .size = 64 },
    { .address = 0x82, .type = BULK, .size = 64 },
    { .address = INPUTS, .type = INTERRUPT, .size = 16 },
};

/* The log. */
static char lines[64][200];
static int line_count;

static void keep_line(void *unused, int category, int priority, const char *line)
{
    (void)unused;
    (void)category;
    (void)priority;
    if (strstr(line, "Konami"))
        snprintf(lines[line_count++ % 64], sizeof lines[0], "%s", line);
}

static int logged(const char *line)
{
    int n = 0;
    for (int i = 0; i < line_count && i < 64; i++)
        n += !strcmp(lines[i], line);
    return n;
}

/* SDL_Quit puts the log's levels back, so each start sets them. */
static bool start_sdl(void)
{
    bool ok = SDL_Init(JOYSTICK_AND_GAMEPAD);
    SDL_SetLogPriority(SDL_LOG_CATEGORY_INPUT, LOG_DEBUG);
    return ok;
}

/* What SDL shows. */

static int count_joysticks(void)
{
    int n = 0;
    SDL_free(SDL_GetJoysticks(&n));
    return n;
}

/* The joystick of a name, and of a path when one is given. */
static SDL_JoystickID find(const char *name, const char *path)
{
    int n = 0;
    SDL_JoystickID found = 0, *all = SDL_GetJoysticks(&n);
    for (int i = 0; i < n && !found; i++) {
        const char *is = SDL_GetJoystickPathForID(all[i]);
        if (!strcmp(SDL_GetJoystickNameForID(all[i]), name) && (!path || (is && !strcmp(is, path))))
            found = all[i];
    }
    SDL_free(all);
    return found;
}

static void update(void)
{
    if (made_up)
        __atomic_add_fetch(&ahead, 1000000, __ATOMIC_RELAXED);
    else
        usleep(1000);
    SDL_UpdateJoysticks();
}

#define UNTIL(condition, milliseconds) ({                                   \
    double end_ = now() + (milliseconds);                                   \
    bool met_ = false;                                                      \
    while (!(met_ = (condition)) && now() < end_)                           \
        update();                                                           \
    met_; })

static void updates(int milliseconds)
{
    UNTIL(false, milliseconds);
}

static uint32_t held(SDL_Joystick *joystick)
{
    uint32_t buttons = 0;
    for (int i = 0; i < SDL_GetNumJoystickButtons(joystick); i++)
        buttons |= (uint32_t)SDL_GetJoystickButton(joystick, i) << i;
    return buttons;
}

static void check_identity(SDL_JoystickID id, uint16_t product, int type, int buttons, const char *path)
{
    const char *is = SDL_GetJoystickPathForID(id);
    CHECK(SDL_GetJoystickVendorForID(id) == 0x1CCF && SDL_GetJoystickProductForID(id) == product);
    CHECK(SDL_GetJoystickTypeForID(id) == type);
    CHECK(path ? is && !strcmp(is, path) : is && strstr(is, ":1.0"));
    SDL_Joystick *j = SDL_OpenJoystick(id);
    CHECK(SDL_GetNumJoystickButtons(j) == buttons && !SDL_GetNumJoystickAxes(j) && !SDL_GetNumJoystickHats(j));
    SDL_CloseJoystick(j);
}

/* A P3IO report: 80, player 1, player 2 and the operator, active low. */
static void report(struct device *d, int p1, int p2, int operator)
{
    uint8_t r[12] = { 0x80, (uint8_t)~p1, (uint8_t)~p2, (uint8_t)~operator, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF };
    send(d, INPUTS, r, sizeof r);
}

static void word(struct device *d, uint32_t value)
{
    uint8_t r[16] = { (uint8_t)value, (uint8_t)(value >> 8), (uint8_t)(value >> 16), (uint8_t)(value >> 24) };
    send(d, INPUTS, r, 15);
    d->pipes[2].packets[d->pipes[2].waiting - 1].length = 16;
}

struct input
{
    int p1, p2, operator;
    uint32_t first, second; /* what each side shows */
};

static const struct input inputs[] = {
    { 0x01, 0, 0, 1u << 0, 0 }, { 0x02, 0, 0, 1u << 1, 0 }, { 0x04, 0, 0, 1u << 2, 0 }, { 0x08, 0, 0, 1u << 3, 0 },
    { 0x10, 0, 0, 1u << 4, 0 }, { 0x40, 0, 0, 1u << 5, 0 }, { 0x80, 0, 0, 1u << 6, 0 }, { 0, 0, 0x01, 1u << 7, 0 },
    { 0, 0, 0x02, 1u << 8, 0 }, { 0, 0, 0x10, 1u << 9, 0 }, { 0, 0, 0x40, 1u << 10, 0 }, { 0, 0, 0x20, 1u << 11, 0 },
    { 0, 0x01, 0, 0, 1u << 0 }, { 0, 0x02, 0, 0, 1u << 1 }, { 0, 0x04, 0, 0, 1u << 2 }, { 0, 0x08, 0, 0, 1u << 3 },
    { 0, 0x10, 0, 0, 1u << 4 }, { 0, 0x40, 0, 0, 1u << 5 }, { 0, 0x80, 0, 0, 1u << 6 }, { 0, 0, 0x04, 0, 1u << 7 },
    { 0, 0, 0x08, 0, 1u << 8 }, { 0x20, 0x20, 0x80, 0, 0 }, { 0x06, 0x18, 0, 0x06, 0x18 },
    { 0xDF, 0xDF, 0x7F, 0xFFF, 0x1FF }, { 0, 0, 0, 0, 0 },
};
#define INPUT_COUNT (int)(sizeof inputs / sizeof *inputs)

static bool sent_is(const struct device *d, int at, const char *bytes, int length)
{
    return d->sent > at && d->commands[at].length == length && !memcmp(d->commands[at].data, bytes, (size_t)length);
}

static bool both(void)
{
    return find(P1, NULL) && find(P2, NULL);
}

static bool neither(void)
{
    return !find(P1, NULL) && !find(P2, NULL);
}

static void check_p3io(void)
{
    struct device *d = &devices[0];
    int before;
    CHECK(start_sdl());
    before = count_joysticks();
    SDL_Quit();

    /* A board that is there when SDL starts. */
    make(0, 0x8008, p3io_pipes, 3);
    connect_device(0, "1-1.3", 5);
    line_count = 0;
    CHECK(start_sdl());
    CHECK(d->fd >= 0 && neither());
    CHECK(UNTIL(both(), 20));
    CHECK(count_joysticks() == before + 2 && !d->wrong && d->claimed == 1);
    SDL_JoystickID p1 = find(P1, NULL), p2 = find(P2, NULL);
    check_identity(p1, 0x8008, 5, 12, "1-1.3:1.0");
    check_identity(p2, 0x8008, 5, 9, "1-1.3:1.0");
    CHECK(SDL_IsGamepad(p1) && SDL_IsGamepad(p2));
    SDL_Gamepad *g1 = SDL_OpenGamepad(p1), *g2 = SDL_OpenGamepad(p2);
    SDL_Joystick *j1 = SDL_GetGamepadJoystick(g1), *j2 = SDL_GetGamepadJoystick(g2);
    char *mapping = SDL_GetGamepadMapping(g2);
    CHECK(mapping && strstr(mapping, "a:b8,") && strstr(mapping, "dpdown:b2,") && strstr(mapping, "dpleft:b3,") &&
          strstr(mapping, "dpright:b4,") && strstr(mapping, "dpup:b1,") && strstr(mapping, "leftshoulder:b5,") &&
          strstr(mapping, "rightshoulder:b6,") && strstr(mapping, "start:b0,") && strstr(mapping, "y:b7,"));
    SDL_free(mapping);

    /* The commands, and one each second from then on. */
    updates(20500);
    CHECK(sent_is(d, 0, "\xAA\x02\x00\x2F", 4) && sent_is(d, 1, "\xAA\x03\x01\x05\x00", 5));
    CHECK(d->sent >= 22 && d->sent <= 23);
    for (int i = 2; i < d->sent; i++) {
        uint8_t version[4] = { 0xAA, 0x02, (uint8_t)(i % 16), 0x01 };
        double gap = d->commands[i].at - d->commands[i - 1].at;
        CHECK(sent_is(d, i, (const char *)version, 4) && gap >= 999 && gap < 1010);
    }
    CHECK(logged("Konami P3IO: G32 2.2.6") == 1 && SDL_JoystickConnected(j1) && SDL_JoystickConnected(j2));

    /* The HD cabinet's menu bits press nothing before they have read
       released, then every input moves its own button and no other. */
    report(d, 0x01, 0, 0x0F);
    updates(3);
    CHECK(held(j1) == 1 && !held(j2));
    report(d, 0, 0, 0);
    updates(3);
    CHECK(!held(j1) && !held(j2));
    for (int whole = 1; whole >= 0; whole--)
        for (int i = 0; i < INPUT_COUNT; i++) {
            report(d, inputs[i].p1, inputs[i].p2, inputs[i].operator);
            if (!whole) {
                struct pipe *p = &d->pipes[2];
                p->waiting--;
                struct packet r = p->packets[p->waiting];
                for (int k = 0; k < 3; k++)
                    send(d, INPUTS, r.data + 4 * k, 4);
            }
            updates(3);
            CHECK(held(j1) == inputs[i].first && held(j2) == inputs[i].second);
        }
    /* A jump: down on the first side, and up on the second. */
    report(d, 0x04, 0x02, 0);
    updates(3);
    CHECK(SDL_GetGamepadButton(g1, 12) && !SDL_GetGamepadButton(g1, 11) && SDL_GetGamepadButton(g2, 11) &&
          !SDL_GetGamepadButton(g2, 12));

    /* A held arrow shows after the joystick is opened again. */
    SDL_CloseGamepad(g1);
    updates(3);
    g1 = SDL_OpenGamepad(p1);
    j1 = SDL_GetGamepadJoystick(g1);
    updates(3);
    CHECK(held(j1) == 4);
    /* Reports of another length or start change nothing. */
    send(d, INPUTS, "\x80\xFE\xFE\xFF\xFF\xFF\xFF", 7);
    send(d, INPUTS, "\x81\xFE\xFE\xFF\xFF\xFF\xFF\xFF\xFF\xFF\xFF\xFF", 12);
    updates(3);
    CHECK(held(j1) == 4);
    /* 60 reports between two updates are all taken, eight at each. */
    for (int i = 0; i < 60; i++)
        report(d, i % 2 ? 0x01 : 0, 0, 0);
    updates(10);
    CHECK(held(j1) == 1 && !d->pipes[2].waiting);
    report(d, 0, 0, 0);
    updates(3);

    /* A read of the inputs that fails is made again. */
    d->pipes[2].errors = 3;
    updates(3);
    report(d, 0x10, 0, 0);
    updates(3);
    CHECK(held(j1) == 0x10 && !d->pipes[2].errors && d->fd >= 0);
    report(d, 0, 0, 0);

    /* Replies a byte at a time. */
    d->split = true;
    updates(5000);
    CHECK(SDL_JoystickConnected(j1));
    d->split = false;

    /* The program stops for five seconds. An answer that came meanwhile
       counts, and nothing leaves. */
    int sent = d->sent;
    CHECK(UNTIL(d->sent > sent, 1100));
    __atomic_add_fetch(&ahead, 5000000000ULL, __ATOMIC_RELAXED);
    updates(300);
    CHECK(SDL_JoystickConnected(j1));

    /* A board that stops answering: its joysticks leave with nothing held,
       INIT goes out every two seconds, and they are back once it answers. */
    updates(50);
    report(d, 0x02, 0x02, 0);
    updates(3);
    CHECK(held(j1) == 2 && held(j2) == 2);
    d->mute = true;
    double start = now();
    CHECK(UNTIL(neither(), 2100) && now() - start >= 990);
    CHECK(!SDL_JoystickConnected(j1) && !SDL_JoystickConnected(j2) && !held(j1) && !held(j2));
    SDL_CloseGamepad(g1);
    SDL_CloseGamepad(g2);
    sent = d->sent;
    updates(8000);
    CHECK(d->sent - sent == 4 && sent_is(d, d->sent - 1, "\xAA\x02\x00\x2F", 4) && neither());
    d->mute = false;
    CHECK(UNTIL(both(), 2100));
    j1 = SDL_OpenJoystick(find(P1, NULL));
    updates(3);
    CHECK(held(j1) == 2);

    /* A board that takes no command: the write ends after 100 ms. */
    d->hold = true;
    start = now();
    CHECK(UNTIL(neither(), 1300) && now() - start >= 90);
    d->hold = false;
    CHECK(UNTIL(both(), 1300));
    SDL_CloseJoystick(j1);
    /* A read of a reply that fails ends the session, for a second. */
    updates(100);
    d->mute = true;
    sent = d->sent;
    CHECK(UNTIL(d->sent > sent, 1100));
    d->mute = false;
    d->pipes[1].errors = 1;
    CHECK(UNTIL(neither(), 5) && UNTIL(both(), 1100));
    /* One that fails while none is awaited does not. */
    updates(100);
    d->pipes[1].errors = 1;
    updates(3000);
    CHECK(!d->pipes[1].errors && both() && !d->wrong);
    CHECK(logged("Konami P3IO: G32 2.2.6") == 1);

    /* The board is unplugged with its reads out, and comes back. */
    p1 = find(P1, NULL);
    j1 = SDL_OpenJoystick(p1);
    disconnect_device(0);
    CHECK(UNTIL(neither(), 2) && d->fd < 0 && !SDL_JoystickConnected(j1));
    SDL_CloseJoystick(j1);
    updates(3000);
    connect_device(0, "1-1.3", 6);
    CHECK(UNTIL(both(), 50) && find(P1, NULL) != p1);

    /* INIT's refusal: the joysticks never come. */
    disconnect_device(0);
    CHECK(UNTIL(neither(), 2));
    d->status = 1;
    connect_device(0, "1-1.3", 7);
    updates(3500);
    CHECK(neither() && d->sent == 4);
    d->status = 0;
    CHECK(UNTIL(both(), 1100));

    /* A second board. */
    make(1, 0x8008, p3io_pipes, 3);
    connect_device(1, "1-1.4", 8);
    CHECK(UNTIL(count_joysticks() == before + 4, 50));
    SDL_Joystick *a1 = SDL_OpenJoystick(find(P1, "1-1.3:1.0")), *b1 = SDL_OpenJoystick(find(P1, "1-1.4:1.0"));
    SDL_Joystick *b2 = SDL_OpenJoystick(find(P2, "1-1.4:1.0"));
    CHECK(a1 && b1 && b2);
    report(&devices[1], 0x08, 0x10, 0);
    updates(3);
    CHECK(!held(a1) && held(b1) == 8 && held(b2) == 0x10);
    report(&devices[0], 0x01, 0, 0);
    updates(3);
    CHECK(held(a1) == 1 && held(b1) == 8);
    disconnect_device(0);
    CHECK(UNTIL(!SDL_JoystickConnected(a1), 2) && SDL_JoystickConnected(b1) && held(b1) == 8);
    updates(3000);
    CHECK(count_joysticks() == before + 2 && devices[1].fd >= 0 && !devices[1].wrong);
    SDL_CloseJoystick(a1);
    SDL_CloseJoystick(b1);
    SDL_CloseJoystick(b2);

    /* The hints. */
    d = &devices[1];
    SDL_SetHint(P3IO_HINT, "0");
    CHECK(UNTIL(neither(), 2) && d->fd < 0);
    SDL_SetHint(P3IO_HINT, "1");
    CHECK(UNTIL(both(), 50));
    SDL_SetHint("SDL_JOYSTICK_HIDAPI", "0");
    updates(20);
    CHECK(both());
    SDL_ResetHint(P3IO_HINT);
    CHECK(UNTIL(neither(), 2));
    SDL_ResetHint("SDL_JOYSTICK_HIDAPI");
    CHECK(UNTIL(both(), 50));

    /* SDL stops while a reply is waited for, and while a command waits. */
    d->mute = true;
    sent = d->sent;
    CHECK(UNTIL(d->sent > sent, 1100) && d->queue > 8);
    SDL_Quit();
    CHECK(d->fd < 0 && !d->claimed);
    d->mute = false;
    d->hold = true;
    CHECK(start_sdl());
    CHECK(UNTIL(d->queue == 10, 5) && d->queued[8]->endpoint == OUT);
    SDL_Quit();
    CHECK(d->fd < 0 && !d->claimed);
    d->hold = false;

    /* A claim that is refused is tried for two seconds, and again when the
       device's node changes. */
    line_count = 0;
    d->refuse = true;
    d->opened = 0;
    CHECK(start_sdl());
    updates(5000);
    CHECK(neither() && d->opened >= 20 && d->opened <= 22 && d->fd < 0);
    CHECK(logged("Konami P3IO and P4IO: a board is connected and does not open") == 1);
    d->refuse = false;
    disconnect_device(1);
    connect_device(1, "1-1.4", 9);
    CHECK(UNTIL(both(), 50));
    disconnect_device(1);
    updates(5);

    /* The commands on an interface of their own, on interrupt endpoints. */
    static const struct pipe apart[3] = {
        { .address = INPUTS, .type = INTERRUPT, .size = 16 },
        { .interface = 1, .address = OUT, .type = INTERRUPT, .size = 8 },
        { .interface = 1, .address = REPLIES, .type = INTERRUPT, .size = 8 },
    };
    make(1, 0x8008, apart, 3);
    connect_device(1, "1-1.4", 10);
    CHECK(UNTIL(both(), 50) && d->claimed == 3);
    updates(3000);
    CHECK(both() && !d->wrong && find(P1, "1-1.4:1.0"));
    disconnect_device(1);
    CHECK(UNTIL(neither(), 2));
    /* No endpoint for commands: no joystick, as on Windows. */
    make(1, 0x8008, p3io_pipes + 2, 1);
    connect_device(1, "1-1.4", 11);
    updates(3000);
    CHECK(neither() && !d->sent && d->fd < 0 && count_joysticks() == before);
    disconnect_device(1);
    SDL_Quit();
}

static void check_p4io(void)
{
    static const uint8_t panels[16] = { 5, 1, 13, 9, 6, 2, 14, 10, 7, 3, 15, 11, 16, 4, 20, 12 };
    static const uint8_t ddr[13] = { 0, 1, 2, 3, 4, 8, 9, 10, 11, 12, 24, 25, 28 };
    struct device *d = &devices[0];
    CHECK(start_sdl());
    int before = count_joysticks();
    SDL_Quit();

    /* Its joystick is there when SDL_Init returns, before any answer. */
    make(0, 0x8010, p4io_pipes, 3);
    d->mute = true;
    connect_device(0, "1-1.3", 21);
    line_count = 0;
    CHECK(start_sdl());
    SDL_JoystickID id = find("Konami P4IO", NULL);
    CHECK(id && count_joysticks() == before + 1 && !SDL_IsGamepad(id));
    check_identity(id, 0x8010, 0, 32, "1-1.3:1.0");
    SDL_Joystick *j = SDL_OpenJoystick(id);
    /* A board that never answers is still read. */
    word(d, 0x00000001);
    updates(3);
    CHECK(held(j) == 1);
    updates(3000);
    CHECK(d->sent == 2 && sent_is(d, 0, "\xAA\x00\x00\x00", 4) && sent_is(d, 1, "\xAA\x01\x01\x00", 4));
    CHECK(d->commands[1].at - d->commands[0].at >= 999 && d->commands[1].at - d->commands[0].at < 1010);
    CHECK(logged("Konami P4IO: no answer to GET DEVICE INFO, the inputs are read without it") == 1);
    CHECK(held(j) == 1);
    for (int i = 0; i < 32; i++) {
        word(d, 1u << i);
        updates(3);
        CHECK(held(j) == 1u << i);
    }
    word(d, 0xA5C3F00F);
    updates(3);
    CHECK(held(j) == 0xA5C3F00F);
    send(d, INPUTS, "\0\0\0\0\0\0\0\0", 8);
    updates(3);
    CHECK(held(j) == 0xA5C3F00F);
    disconnect_device(0);
    CHECK(UNTIL(!SDL_JoystickConnected(j), 2) && !held(j) && d->fd < 0 && !d->wrong);
    SDL_CloseJoystick(j);

    /* A board that answers. */
    d->mute = false;
    connect_device(0, "1-1.3", 22);
    CHECK(UNTIL(find("Konami P4IO", NULL), 50));
    updates(5);
    CHECK(logged("Konami P4IO: BMPU 1.1.2, built Jun 12 2013 19:24:19") == 1);
    updates(5000);
    CHECK(d->sent == 2 && d->queue == 8);
    /* One whose replies fill a packet, so their reads end by time. */
    disconnect_device(0);
    updates(5);
    line_count = 0;
    d->fill = true;
    connect_device(0, "1-1.3", 23);
    updates(1500);
    CHECK(d->sent == 2 && !logged("Konami P4IO: BMPU 1.1.2, built Jun 12 2013 19:24:19"));
    updates(1000);
    CHECK(logged("Konami P4IO: BMPU 1.1.2, built Jun 12 2013 19:24:19") == 1);
    d->fill = false;
    /* One that takes no command: each write ends after a second. */
    disconnect_device(0);
    updates(5);
    line_count = 0;
    d->hold = true;
    connect_device(0, "1-1.3", 24);
    updates(1900);
    CHECK(!line_count && d->queue == 9);
    updates(200);
    CHECK(logged("Konami P4IO: no answer to GET DEVICE INFO, the inputs are read without it") == 1 && d->queue == 8);
    j = SDL_OpenJoystick(find("Konami P4IO", NULL));
    word(d, 6);
    updates(3);
    CHECK(held(j) == 6);
    SDL_CloseJoystick(j);
    /* It leaves while a command waits, and SDL stops while one does. */
    disconnect_device(0);
    updates(5);
    connect_device(0, "1-1.3", 25);
    CHECK(UNTIL(d->queue == 9, 50));
    disconnect_device(0);
    CHECK(UNTIL(!find("Konami P4IO", NULL), 2) && d->fd < 0);
    connect_device(0, "1-1.3", 26);
    CHECK(UNTIL(d->queue == 9, 50));
    SDL_Quit();
    CHECK(d->fd < 0 && !d->claimed && !d->wrong);
    d->hold = false;

    /* The layouts, which are read as a board opens. */
    SDL_SetHint(LAYOUT_HINT, "JuBeat");
    CHECK(start_sdl());
    id = find("Konami jubeat", NULL);
    CHECK(id && count_joysticks() == before + 1 && !SDL_IsGamepad(id));
    check_identity(id, 0x8010, 0, 18, "1-1.3:1.0");
    j = SDL_OpenJoystick(id);
    uint32_t rest = 0;
    for (int i = 0; i < 16; i++)
        rest |= 1u << panels[i];
    updates(3);
    CHECK(!held(j));
    for (int i = 0; i < 16; i++) {
        word(d, rest & ~(1u << panels[i]));
        updates(3);
        CHECK(held(j) == 1u << i);
    }
    word(d, rest | 1u << 28);
    updates(3);
    CHECK(held(j) == 1u << 16);
    word(d, rest | 1u << 25);
    updates(3);
    CHECK(held(j) == 1u << 17);
    word(d, rest);
    updates(3);
    CHECK(!held(j));
    SDL_CloseJoystick(j);
    SDL_Quit();
    SDL_SetHint(LAYOUT_HINT, "ddr");
    CHECK(start_sdl());
    id = find("Konami P4IO DDR", NULL);
    check_identity(id, 0x8010, 0, 13, "1-1.3:1.0");
    j = SDL_OpenJoystick(id);
    for (int i = 0; i < 13; i++) {
        word(d, 1u << ddr[i]);
        updates(3);
        CHECK(held(j) == 1u << i);
    }
    SDL_CloseJoystick(j);
    SDL_ResetHint(LAYOUT_HINT);

    /* Another board of the kind, and a P3IO, which its own hint turns off. */
    make(1, 0x8010, p4io_pipes, 3);
    connect_device(1, "1-1.4", 27);
    CHECK(UNTIL(find("Konami P4IO", "1-1.4:1.0"), 50) && find("Konami P4IO DDR", "1-1.3:1.0"));
    disconnect_device(0);
    updates(5);
    make(0, 0x8008, p3io_pipes, 3);
    connect_device(0, "1-1.3", 28);
    CHECK(UNTIL(both(), 50) && count_joysticks() == before + 3);
    SDL_SetHint(P4IO_HINT, "0");
    CHECK(UNTIL(!find("Konami P4IO", NULL), 2) && both() && devices[1].fd < 0);
    SDL_ResetHint(P4IO_HINT);
    CHECK(UNTIL(find("Konami P4IO", NULL), 50) && both());
    disconnect_device(0);
    disconnect_device(1);
    updates(5);

    /* Endpoints in another order: the joystick, and no command. */
    static const struct pipe turned[3] = {
        { .address = 0x82, .type = BULK, .size = 64 },
        { .address = 0x01, .type = BULK, .size = 64 },
        { .address = INPUTS, .type = INTERRUPT, .size = 16 },
    };
    line_count = 0;
    make(0, 0x8010, turned, 3);
    connect_device(0, "1-1.3", 29);
    CHECK(UNTIL(find("Konami P4IO", NULL), 50));
    j = SDL_OpenJoystick(find("Konami P4IO", NULL));
    word(d, 8);
    updates(3000);
    CHECK(held(j) == 8 && !d->sent && !d->wrong);
    CHECK(logged("Konami P4IO: the interface is not bulk OUT, bulk IN and interrupt IN, so no command is sent") == 1);
    SDL_CloseJoystick(j);
    disconnect_device(0);
    updates(5);
    SDL_Quit();
}

/* Two threads update at once, as the box's do, while a board comes, sends
   and goes. */
static int stop;

static void *pump(void *unused)
{
    (void)unused;
    while (!__atomic_load_n(&stop, __ATOMIC_ACQUIRE)) {
        SDL_PumpEvents();
        usleep(50);
    }
    return NULL;
}

static void check_threads(void)
{
    pthread_t threads[2];
    make(0, 0x8008, p3io_pipes, 3);
    make(1, 0x8010, p4io_pipes, 3);
    CHECK(start_sdl());
    for (int i = 0; i < 2; i++)
        pthread_create(&threads[i], NULL, pump, NULL);
    for (int i = 0; i < 40; i++) {
        SDL_LockJoysticks();
        connect_device(0, "1-1.3", 40 + 2 * i);
        connect_device(1, "1-1.4", 41 + 2 * i);
        SDL_UnlockJoysticks();
        CHECK(UNTIL(both() && find("Konami P4IO", NULL), 200));
        SDL_LockJoysticks();
        report(&devices[0], 0x01, 0x02, 0);
        word(&devices[1], 5);
        SDL_UnlockJoysticks();
        updates(5);
        SDL_LockJoysticks();
        disconnect_device(0);
        disconnect_device(1);
        SDL_UnlockJoysticks();
        CHECK(UNTIL(neither() && !find("Konami P4IO", NULL), 50));
    }
    __atomic_store_n(&stop, 1, __ATOMIC_RELEASE);
    for (int i = 0; i < 2; i++)
        pthread_join(threads[i], NULL);
    CHECK(!devices[0].wrong && !devices[1].wrong);
    SDL_Quit();
}

static void time_updates(const char *what)
{
    struct timespec from, to;
    clock_gettime(CLOCK_MONOTONIC_RAW, &from);
    for (int i = 0; i < 20000; i++)
        SDL_UpdateJoysticks();
    clock_gettime(CLOCK_MONOTONIC_RAW, &to);
    printf("%s: %.2f us an update\n", what,
           ((double)(to.tv_sec - from.tv_sec) * 1e9 + (double)(to.tv_nsec - from.tv_nsec)) / 20000 / 1000);
}

/* The stand-ins on the board's own USB host. */
static FILE *board;

static void plug(const char *product)
{
    char line[64];
    snprintf(line, sizeof line, "./konami-board %s", product);
    board = popen(line, "w");
    setvbuf(board, NULL, _IOLBF, 0);
}

/* Two boards of a kind on one kernel. */
static void check_two(void)
{
    CHECK(start_sdl());
    int before = count_joysticks();
    plug("8008");
    CHECK(UNTIL(both(), 5000));
    FILE *first = board;
    SDL_JoystickID a = find(P1, NULL);
    char path[128];
    snprintf(path, sizeof path, "%s", SDL_GetJoystickPathForID(a));
    plug("8008");
    CHECK(UNTIL(count_joysticks() == before + 4, 5000));
    int n = 0;
    SDL_JoystickID b = 0, *all = SDL_GetJoysticks(&n);
    for (int i = 0; i < n; i++)
        if (all[i] != a && !strcmp(SDL_GetJoystickNameForID(all[i]), P1))
            b = all[i];
    SDL_free(all);
    CHECK(b && strcmp(SDL_GetJoystickPathForID(b), path));
    SDL_Joystick *j1 = SDL_OpenJoystick(a), *j2 = SDL_OpenJoystick(b);
    fprintf(first, "set 80 fe ff ff\n");
    CHECK(UNTIL(held(j1) == 1, 300) && !held(j2));
    fprintf(board, "set 80 fd ff ff\n");
    CHECK(UNTIL(held(j2) == 2, 300) && held(j1) == 1);
    updates(3000);
    CHECK(count_joysticks() == before + 4);
    pclose(first);
    CHECK(UNTIL(!SDL_JoystickConnected(j1), 500) && SDL_JoystickConnected(j2) && held(j2) == 2);
    updates(3000);
    CHECK(count_joysticks() == before + 2);
    pclose(board);
    CHECK(UNTIL(count_joysticks() == before, 500));
    SDL_CloseJoystick(j1);
    SDL_CloseJoystick(j2);
    plug("8010");
    first = board;
    CHECK(UNTIL(count_joysticks() == before + 1, 5000));
    plug("8010");
    CHECK(UNTIL(count_joysticks() == before + 2, 5000));
    pclose(first);
    pclose(board);
    CHECK(UNTIL(count_joysticks() == before, 500));
    SDL_Quit();
}

static void check_board(void)
{
    CHECK(start_sdl());
    int before = count_joysticks();
    time_updates("with no board");
    plug("8008");
    CHECK(UNTIL(both(), 5000) && count_joysticks() == before + 2);
    SDL_JoystickID p1 = find(P1, NULL), p2 = find(P2, NULL);
    check_identity(p1, 0x8008, 5, 12, NULL);
    check_identity(p2, 0x8008, 5, 9, NULL);
    CHECK(SDL_IsGamepad(p1) && SDL_IsGamepad(p2));
    SDL_Joystick *j1 = SDL_OpenJoystick(p1), *j2 = SDL_OpenJoystick(p2);
    for (int chunks = 0; chunks < 2; chunks++) {
        fprintf(board, "chunks %d\nset 80 ff ff ff\n", chunks);
        updates(100);
        for (int i = 0; i < INPUT_COUNT; i++) {
            fprintf(board, "set 80 %x %x %x\n", ~inputs[i].p1 & 0xFF, ~inputs[i].p2 & 0xFF, ~inputs[i].operator & 0xFF);
            CHECK(UNTIL(held(j1) == inputs[i].first && held(j2) == inputs[i].second, 300));
        }
    }
    time_updates("with a P3IO at rest");
    fprintf(board, "split 1\n");
    updates(4000);
    CHECK(SDL_JoystickConnected(j1) && SDL_JoystickConnected(j2));
    fprintf(board, "split 0\nset 80 fd ff ff\nmute 1\n");
    CHECK(UNTIL(neither(), 2500));
    CHECK(!SDL_JoystickConnected(j1) && !held(j1));
    fprintf(board, "mute 0\n");
    CHECK(UNTIL(both(), 2500));
    SDL_CloseJoystick(j1);
    j1 = SDL_OpenJoystick(find(P1, NULL));
    CHECK(UNTIL(held(j1) == 2, 300));
    fprintf(board, "hold 1\n");
    CHECK(UNTIL(neither(), 3000));
    fprintf(board, "hold 0\n");
    CHECK(UNTIL(both(), 3000));
    pclose(board);
    CHECK(UNTIL(neither(), 500));
    plug("8008");
    CHECK(UNTIL(both(), 5000));
    fprintf(board, "mute 1\n");
    updates(1500);
    SDL_Quit();
    CHECK(start_sdl());
    fprintf(board, "mute 0\n");
    CHECK(UNTIL(both(), 3000));
    pclose(board);
    CHECK(UNTIL(neither(), 500));

    line_count = 0;
    plug("8010");
    CHECK(UNTIL(find("Konami P4IO", NULL), 5000));
    SDL_JoystickID id = find("Konami P4IO", NULL);
    check_identity(id, 0x8010, 0, 32, NULL);
    j1 = SDL_OpenJoystick(id);
    CHECK(UNTIL(logged("Konami P4IO: BMPU 1.1.2, built Jun 12 2013 19:24:19") == 1, 3000));
    for (int i = 0; i < 32; i++) {
        uint32_t w = 1u << i;
        fprintf(board, "set %x %x %x %x\n", w & 0xFF, w >> 8 & 0xFF, w >> 16 & 0xFF, w >> 24);
        CHECK(UNTIL(held(j1) == w, 300));
    }
    time_updates("with a P4IO");
    pclose(board);
    CHECK(UNTIL(!find("Konami P4IO", NULL), 500) && !SDL_JoystickConnected(j1));
    SDL_CloseJoystick(j1);
    line_count = 0;
    plug("8010 dummy_udc.1 mute");
    CHECK(UNTIL(find("Konami P4IO", NULL), 5000));
    j1 = SDL_OpenJoystick(find("Konami P4IO", NULL));
    fprintf(board, "set 0 1 0 0\n");
    CHECK(UNTIL(held(j1) == 0x100, 300));
    CHECK(UNTIL(line_count, 3000) &&
          logged("Konami P4IO: no answer to GET DEVICE INFO, the inputs are read without it") == 1);
    CHECK(held(j1) == 0x100);
    pclose(board);
    CHECK(UNTIL(!SDL_JoystickConnected(j1), 500));
    plug("8010 dummy_udc.1 mute");
    CHECK(UNTIL(find("Konami P4IO", NULL), 5000));
    SDL_Quit();
    pclose(board);
}

int main(int argc, char **argv)
{
    char path[64];
    setvbuf(stdout, NULL, _IOLBF, 0);
    SDL_SetHint("SDL_HIDAPI_LIBUSB", "0");
    SDL_SetLogOutputFunction(keep_line, NULL);
    if (argc > 1 && !strcmp(argv[1], "host")) {
        CHECK(mkdtemp(tree) != NULL);
        for (int i = 0; i < 3; i++) {
            snprintf(path, sizeof path, "%s%s", tree, i == 0 ? "/devices" : i == 1 ? "/nodes" : "/nodes/001");
            CHECK(mkdir(path, 0755) == 0);
        }
        devices[0].fd = devices[1].fd = -1;
        made_up = true;
        check_p3io();
        check_p4io();
        check_threads();
        made_up = false;
        snprintf(path, sizeof path, "rm -r %s", tree);
        CHECK(system(path) == 0);
    } else if (argc > 1 && !strcmp(argv[1], "board")) {
        check_board();
    } else if (argc > 1 && !strcmp(argv[1], "two")) {
        check_two();
    } else {
        printf("usage: konami-test host|board|two\n");
        return 2;
    }
    printf("%d passed, %d failed\n", passed, failed);
    return failed != 0;
}
