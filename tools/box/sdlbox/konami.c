/* Konami's P3IO, the I/O board of the DDR SuperNova 2 and DDR X cabinets,
   and the P4IO, that of jubeat and of the DDR White cabinet. On Windows the
   SDL fork reads them through libusb (src/joystick/hidapi/
   SDL_hidapi_konami_p3io.c and SDL_hidapi_konami_p4io.c at a322fcfced), and
   its rules for them are for Windows alone (src/hidapi/
   SDL_hidapi_vendorusb.c 137, 144 and 257). This file does those drivers'
   work on the box, around the same protocol sources,
   SDL_hidapi_konami_p3io_proto.c and SDL_hidapi_konami_p4io_proto.c, which
   make no system call.

   Both boards send their inputs with no request on an interrupt endpoint and
   take commands on another. The drivers run the commands on threads of their
   own, since the read of a reply blocks there. Here each look takes the
   transfers the kernel has finished and starts the next ones. The kernel's
   own USB calls (linux/usbdevice_fs.h) return at once, so there is no
   thread.

   Neither driver writes to a lamp (p3io.c 455-483 and p4io.c 298-326), so
   nothing here does.

   udev opens a board's node to the box (70-padforge-embedded.rules). */
#include "sdlbox.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <linux/usb/ch9.h>
#include <linux/usbdevice_fs.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/inotify.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>

#include "SDL_hidapi_konami_p3io_proto.h"
#include "SDL_hidapi_konami_p4io_proto.h"

#define KONAMI 0x1CCF
#define P3IO 0x8008
#define P4IO 0x8010

/* SDL_hints.h 3472, 3494 and 3520, and SDL_joystick.h 124-137. */
#define SDL_HINT_JOYSTICK_HIDAPI_KONAMI_P3IO "SDL_JOYSTICK_HIDAPI_KONAMI_P3IO"
#define SDL_HINT_JOYSTICK_HIDAPI_KONAMI_P4IO "SDL_JOYSTICK_HIDAPI_KONAMI_P4IO"
#define SDL_HINT_JOYSTICK_HIDAPI_KONAMI_P4IO_LAYOUT "SDL_JOYSTICK_HIDAPI_KONAMI_P4IO_LAYOUT"
#define SDL_JOYSTICK_TYPE_UNKNOWN 0
#define SDL_JOYSTICK_TYPE_DANCE_PAD 5

/* The largest packet at high speed, an interrupt endpoint's. */
#define PACKET 1024
/* Reads of the inputs that wait in the kernel, so no report is lost between
   two looks. */
#define READS 8
#define ENDPOINTS 32

#define MILLISECOND 1000000ULL
/* The drivers' own limits on a transfer (p3io.c 51 and p4io.c 52). */
#define P3IO_REQUEST_ENDS (100 * MILLISECOND)
#define P4IO_TRANSFER_ENDS (1000 * MILLISECOND)
/* The most a P3IO session's clock moves in one look. */
#define LONGEST_STEP (100 * MILLISECOND)
/* A board's node can be there before its interface is and before udev has
   opened it to the box, so a board that does not open is tried again. */
#define RETRY (100 * MILLISECOND)
#define RETRY_FOR (2000 * MILLISECOND)

struct player
{
    struct pad pad;        /* its first member, so a pad's pointer is its player's */
    uint32_t buttons;      /* bit i is button i, pressed */
    SDL_Joystick *at_rest; /* the open joystick last given nothing pressed */
};

/* A command, or the read of its reply. */
struct transfer
{
    struct usbdevfs_urb urb;
    bool out;      /* the kernel has it */
    uint64_t ends; /* it is called back at this time */
    uint8_t data[PACKET];
};

struct board
{
    struct board *next;
    int fd;
    char device[64];  /* its folder in /sys/bus/usb/devices */
    const char *path; /* its interface there, which is also libusb's path of it */
    uint16_t product;
    struct player players[SDL_P3IO_PLAYERS]; /* the P4IO has the first alone */
    struct transfer request, reply;
    uint8_t packets[READS][PACKET];
    struct usbdevfs_urb reads[READS];
    /* The P3IO's. */
    SDL_P3IOSession session;
    SDL_P3IOInput input;
    SDL_P3IOState state;
    uint64_t clock, looked; /* the session's time, and when it last moved */
    bool up, version_logged;
    /* The P4IO's. */
    SDL_KonamiP4IOStartup startup;
    int layout;
};

/* An endpoint of the configuration in use, at alternate setting 0. */
struct endpoint
{
    uint8_t interface, address, attributes;
    uint16_t packet;
};

/* Under SDL's joystick lock. */
static struct board *boards;
static bool p3io_on, p4io_on;
static uint64_t retry_until, retry_at;

/* The folders of /dev/bus/usb, one for each USB bus, watched as usio.c
   watches them. */
#define WATCH_EVERY (10 * MILLISECOND)
static int watch = -1;
static uint64_t watch_at;
/* Set by a hint's callback and by the watch, on whichever thread. */
static int changed;
/* 1 while a board is open or being tried. Written under the lock. */
static int busy;

static uint64_t clock_now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000000000ULL + (uint64_t)t.tv_nsec;
}

/* A number the kernel gives for a USB device, or -1. */
static int read_number(const char *device, const char *file, int base)
{
    char path[512], text[16];
    snprintf(path, sizeof path, "/sys/bus/usb/devices/%s/%s", device, file);
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0)
        return -1;
    ssize_t n = read(fd, text, sizeof text - 1);
    close(fd);
    if (n <= 0)
        return -1;
    text[n] = 0;
    return (int)strtol(text, NULL, base);
}

/* The endpoints in the order of the board's descriptors, which the kernel
   gives as one file: the device's, then each configuration's. */
static int read_endpoints(const char *device, struct endpoint list[ENDPOINTS])
{
    uint8_t d[4096];
    char path[512];
    int count = 0, set = read_number(device, "bConfigurationValue", 10);
    snprintf(path, sizeof path, "/sys/bus/usb/devices/%s/descriptors", device);
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0)
        return 0;
    ssize_t n = read(fd, d, sizeof d);
    close(fd);
    bool in_use = false, first = false;
    uint8_t interface = 0;
    for (ssize_t i = 0; i + 2 <= n && d[i] >= 2 && i + d[i] <= n; i += d[i]) {
        if (d[i + 1] == USB_DT_CONFIG && d[i] >= USB_DT_CONFIG_SIZE) {
            in_use = d[i + 5] == set;
            first = false;
        } else if (d[i + 1] == USB_DT_INTERFACE && d[i] >= USB_DT_INTERFACE_SIZE) {
            interface = d[i + 2];
            first = in_use && !d[i + 3];
        } else if (d[i + 1] == USB_DT_ENDPOINT && d[i] >= USB_DT_ENDPOINT_SIZE && first && count < ENDPOINTS) {
            struct endpoint e = { interface, d[i + 2], d[i + 3], (uint16_t)((d[i + 4] | d[i + 5] << 8) & 0x7FF) };
            list[count++] = e;
        }
    }
    return count;
}

/* The endpoint the inputs come on, as the fork's rule picks it: on
   interface 0, the P3IO's 83 and the P4IO's first interrupt IN. */
static const struct endpoint *inputs_of(uint16_t product, const struct endpoint *list, int count)
{
    for (int i = 0; i < count; i++) {
        int type = list[i].attributes & USB_ENDPOINT_XFERTYPE_MASK;
        if (!list[i].interface && list[i].address & USB_DIR_IN &&
            (type == USB_ENDPOINT_XFER_INT ||
             (product == P3IO && type == USB_ENDPOINT_XFER_BULK)) &&
            (product == P4IO || list[i].address == SDL_P3IO_INPUT_IN))
            return &list[i];
    }
    return NULL;
}

/* Gives SDL a player's buttons. While one is pressed it does so at each
   update, so a joystick PadForge closes and opens again shows it. */
static void give_buttons(struct pad *pad, SDL_Joystick *joystick)
{
    struct player *p = (struct player *)pad;
    if (!p->buttons && p->at_rest == joystick)
        return;
    p->at_rest = p->buttons ? NULL : joystick;
    for (int i = 0; i < pad->buttons; i++)
        SDL_SetJoystickVirtualButton(joystick, i, p->buttons >> i & 1);
}

static void name_player(struct board *b, int number, const char *name, uint16_t type, int buttons, const char *mapping)
{
    struct pad *pad = &b->players[number].pad;
    snprintf(pad->name, sizeof pad->name, "%s", name);
    snprintf(pad->mapping, sizeof pad->mapping, "%s", mapping);
    pad->path = b->path;
    pad->vendor = KONAMI;
    pad->product = b->product;
    pad->type = type;
    pad->buttons = (uint16_t)buttons;
    pad->update = give_buttons;
}

static void prepare(struct usbdevfs_urb *urb, uint8_t address, bool interrupt, void *data)
{
    urb->type = interrupt ? USBDEVFS_URB_TYPE_INTERRUPT : USBDEVFS_URB_TYPE_BULK;
    urb->endpoint = address;
    urb->buffer = data;
}

static bool submit(struct board *b, struct usbdevfs_urb *urb)
{
    return ioctl(b->fd, USBDEVFS_SUBMITURB, urb) == 0;
}

static bool start(struct board *b, struct transfer *t, int length, uint64_t ends)
{
    t->urb.buffer_length = length;
    t->ends = ends;
    t->out = submit(b, &t->urb);
    return t->out;
}

/* Calls back a transfer that is past its time. The kernel has finished it
   when the call returns (drivers/usb/core/devio.c, proc_unlinkurb), with
   the bytes that came and the status -ENOENT. */
static bool call_back(struct board *b, struct transfer *t, uint64_t now)
{
    return t->out && now >= t->ends && ioctl(b->fd, USBDEVFS_DISCARDURB, &t->urb) == 0;
}

/* The P3IO, as its driver's command thread and update run it. */

static uint64_t session_time(const struct board *b)
{
    return b->clock / MILLISECOND;
}

static void p3io_sent(struct board *b)
{
    if (b->request.urb.status || b->request.urb.actual_length != b->request.urb.buffer_length)
        SDL_P3IO_SessionFailed(&b->session, session_time(b));
}

/* The driver reads only while a reply is awaited, so a read that fails
   after its session has ended fails nothing. */
static void p3io_answered(struct board *b)
{
    bool awaited = SDL_P3IO_SessionAwaiting(&b->session);
    if (b->reply.urb.actual_length > 0)
        SDL_P3IO_SessionReceive(&b->session, b->reply.data, (size_t)b->reply.urb.actual_length, session_time(b));
    if (b->reply.urb.status && awaited)
        SDL_P3IO_SessionFailed(&b->session, session_time(b));
}

/* The board's version in the log, once, as the driver writes it. */
static void p3io_log_version(struct board *b)
{
    static const uint8_t none[SDL_P3IO_VERSION_LENGTH];
    const uint8_t *v = b->session.version;
    char product[5] = "";
    if (b->version_logged || !memcmp(v, none, sizeof none))
        return;
    for (int i = 0; i < 4 && v[i]; i++)
        product[i] = v[i] >= 0x20 && v[i] <= 0x7E ? (char)v[i] : '?';
    SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "Konami P3IO: %s %d.%d.%d", product, v[4], v[5], v[6]);
    b->version_logged = true;
}

/* The two sides of the cabinet are there while the session is up. A read of
   a reply holds one packet, since a reply can end on a full packet and then
   ends no longer read, and it waits in the kernel for as long as it takes. */
static void p3io_step(struct board *b, uint64_t now)
{
    if (!b->request.out) {
        size_t length = SDL_P3IO_SessionPoll(&b->session, session_time(b), b->request.data, SDL_P3IO_REQUEST_SIZE);
        if (length && !start(b, &b->request, (int)length, now + P3IO_REQUEST_ENDS))
            SDL_P3IO_SessionFailed(&b->session, session_time(b));
    }
    if (!b->reply.out && SDL_P3IO_SessionAwaiting(&b->session) &&
        !start(b, &b->reply, b->reply.urb.buffer_length, UINT64_MAX))
        SDL_P3IO_SessionFailed(&b->session, session_time(b));
    p3io_log_version(b);
    if (b->up == SDL_P3IO_SessionUp(&b->session))
        return;
    b->up = !b->up;
    for (int i = 0; i < SDL_P3IO_PLAYERS; i++) {
        if (b->up)
            pad_attach(&b->players[i].pad);
        else
            pad_detach(&b->players[i].pad);
    }
}

static bool p3io_open(struct board *b, const struct endpoint *list, int count, unsigned int claims[2])
{
    SDL_P3IOEndpoint all[ENDPOINTS];
    SDL_P3IOCommandEndpoints commands;
    for (int i = 0; i < count; i++) {
        SDL_P3IOEndpoint e = { list[i].interface, list[i].address, list[i].attributes };
        all[i] = e;
    }
    if (!SDL_P3IO_FindCommandEndpoints(all, (size_t)count, &commands))
        return false;
    claims[0] = commands.out_interface;
    claims[1] = commands.in_interface;
    prepare(&b->request.urb, SDL_P3IO_COMMAND_OUT, commands.out_interrupt, b->request.data);
    prepare(&b->reply.urb, SDL_P3IO_COMMAND_IN, commands.in_interrupt, b->reply.data);
    for (int i = 0; i < count; i++)
        if (list[i].interface == commands.in_interface && list[i].address == SDL_P3IO_COMMAND_IN)
            b->reply.urb.buffer_length = list[i].packet;
    SDL_P3IO_SessionInit(&b->session, 0);
    SDL_P3IO_InputInit(&b->input, &b->state);
    name_player(b, 0, "Konami P3IO DDR P1", SDL_JOYSTICK_TYPE_DANCE_PAD, SDL_P3IO_P1_BUTTONS, SDL_P3IO_MAPPING);
    name_player(b, 1, "Konami P3IO DDR P2", SDL_JOYSTICK_TYPE_DANCE_PAD, SDL_P3IO_P2_BUTTONS, SDL_P3IO_MAPPING);
    return b->reply.urb.buffer_length > 0 && b->reply.urb.buffer_length <= PACKET;
}

/* The P4IO, as its driver's start-up thread and update run it. */

static void p4io_result(struct board *b, bool exchanged)
{
    const SDL_KonamiP4IODeviceInfo *info = &b->startup.info;
    SDL_KonamiP4IO_StartupResult(&b->startup, exchanged, b->reply.data,
                                 exchanged ? (size_t)b->reply.urb.actual_length : 0);
    if (b->startup.step != SDL_KONAMI_P4IO_STARTUP_DONE)
        return;
    if (b->startup.identified)
        SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "Konami P4IO: %s %d.%d.%d, built %s %s", info->product, info->major,
                     info->minor, info->revision, info->date, info->time);
    else
        SDL_LogDebug(SDL_LOG_CATEGORY_INPUT,
                     "Konami P4IO: no answer to GET DEVICE INFO, the inputs are read without it");
}

static void p4io_sent(struct board *b, uint64_t now)
{
    if (b->request.urb.status || b->request.urb.actual_length != b->request.urb.buffer_length ||
        !start(b, &b->reply, SDL_KONAMI_P4IO_READ_LENGTH, now + P4IO_TRANSFER_ENDS))
        p4io_result(b, false);
}

/* A read that was called back can hold bytes, which count. */
static void p4io_answered(struct board *b)
{
    int status = b->reply.urb.status;
    p4io_result(b, !status || (status == -ENOENT && b->reply.urb.actual_length > 0));
}

static void p4io_step(struct board *b, uint64_t now)
{
    if (b->request.out || b->reply.out)
        return;
    size_t length = SDL_KonamiP4IO_StartupNext(&b->startup, b->request.data);
    if (length && !start(b, &b->request, (int)length, now + P4IO_TRANSFER_ENDS))
        p4io_result(b, false);
}

static bool p4io_open(struct board *b, const struct endpoint *list, int count)
{
    SDL_KonamiP4IOEndpoint first[ENDPOINTS];
    SDL_KonamiP4IOEndpoints commands;
    SDL_KonamiP4IOIdentity identity;
    int n = 0;
    b->layout = SDL_KonamiP4IO_ParseLayout(SDL_GetHint(SDL_HINT_JOYSTICK_HIDAPI_KONAMI_P4IO_LAYOUT));
    if (!SDL_KonamiP4IO_GetIdentity(b->layout, &identity))
        return false;
    name_player(b, 0, identity.name, SDL_JOYSTICK_TYPE_UNKNOWN, identity.nbuttons, "");
    for (int i = 0; i < count; i++)
        if (!list[i].interface) {
            SDL_KonamiP4IOEndpoint e = { list[i].address, list[i].attributes };
            first[n++] = e;
        }
    SDL_KonamiP4IO_StartupInit(&b->startup);
    if (SDL_KonamiP4IO_FindEndpoints(first, n, &commands)) {
        prepare(&b->request.urb, commands.bulk_out, false, b->request.data);
        prepare(&b->reply.urb, commands.bulk_in, false, b->reply.data);
    } else {
        b->startup.step = SDL_KONAMI_P4IO_STARTUP_DONE;
        SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "Konami P4IO: the interface is not bulk OUT, bulk IN and interrupt IN, "
                                             "so no command is sent");
    }
    return true;
}

static void take_report(struct board *b, const uint8_t *data, size_t length)
{
    if (b->product == P3IO) {
        if (SDL_P3IO_InputFeed(&b->input, data, length, &b->state))
            for (int i = 0; i < SDL_P3IO_PLAYERS; i++)
                b->players[i].buttons = b->state.buttons[i];
    } else {
        SDL_KonamiP4IOState state;
        if (SDL_KonamiP4IO_Decode(b->layout, data, length, &state))
            b->players[0].buttons = state.buttons;
    }
}

/* Takes every transfer the kernel has finished. False when the board left.
   A read of the inputs that failed is made again, as the fork's libusb
   backend does (src/hidapi/libusb/hid.c, read_callback), and one that
   cannot be made means the board is gone. */
static bool take_finished(struct board *b, uint64_t now)
{
    struct usbdevfs_urb *finished[READS];
    int count = 0;
    for (;;) {
        struct usbdevfs_urb *urb;
        if (ioctl(b->fd, USBDEVFS_REAPURBNDELAY, &urb) < 0) {
            if (errno == EAGAIN)
                break;
            return false;
        }
        if (urb == &b->request.urb) {
            b->request.out = false;
            if (b->product == P3IO)
                p3io_sent(b);
            else
                p4io_sent(b, now);
        } else if (urb == &b->reply.urb) {
            b->reply.out = false;
            if (b->product == P3IO)
                p3io_answered(b);
            else
                p4io_answered(b);
        } else {
            if (!urb->status)
                take_report(b, urb->buffer, (size_t)urb->actual_length);
            finished[count++] = urb;
        }
    }
    for (int i = 0; i < count; i++)
        if (!submit(b, finished[i]))
            return false;
    return true;
}

/* One look at an open board. False when the board left. What the kernel has
   finished is taken before a transfer's time is read, so a look that comes
   late takes no answer for a missing one. The P3IO session's clock moves a
   tenth of a second at most in one look for the same reason: in the driver
   a thread reads the replies while the program waits elsewhere. */
static bool step(struct board *b, uint64_t now)
{
    uint64_t passed = now - b->looked;
    b->clock += passed < LONGEST_STEP ? passed : LONGEST_STEP;
    b->looked = now;
    if (!take_finished(b, now))
        return false;
    bool sent = call_back(b, &b->request, now), answered = call_back(b, &b->reply, now);
    if ((sent || answered) && !take_finished(b, now))
        return false;
    if (b->product == P3IO)
        p3io_step(b, now);
    else
        p4io_step(b, now);
    return true;
}

/* Closing the node gives the interfaces back and ends every transfer. */
static void close_board(struct board *b)
{
    for (int i = 0; i < SDL_P3IO_PLAYERS; i++)
        pad_detach(&b->players[i].pad);
    close(b->fd);
    free(b);
}

/* Takes an interface from any driver of the kernel's that has it, but not
   from another program (libusb's detach and claim, os/linux_usbfs.c). No
   source records the boards' interface class, and the kernel gives an
   interface of the HID class to its own driver. */
static bool claim(int fd, unsigned int interface)
{
    struct usbdevfs_disconnect_claim c = { interface, USBDEVFS_DISCONNECT_CLAIM_EXCEPT_DRIVER, "usbfs" };
    return ioctl(fd, USBDEVFS_DISCONNECT_CLAIM, &c) == 0;
}

/* The P3IO's joysticks come once the board has answered, and the P4IO's is
   there from the start. */
static bool open_board(const char *device, uint16_t product)
{
    struct endpoint list[ENDPOINTS];
    int count = read_endpoints(device, list);
    const struct endpoint *inputs = inputs_of(product, list, count);
    int bus = read_number(device, "busnum", 10), number = read_number(device, "devnum", 10);
    char path[64];
    if (bus < 0 || number < 0 || !inputs || !inputs->packet || inputs->packet > PACKET)
        return false;
    snprintf(path, sizeof path, "/dev/bus/usb/%03d/%03d", bus, number);
    int fd = open(path, O_RDWR | O_CLOEXEC);
    if (fd < 0)
        return false;
    struct board *b = calloc(1, sizeof *b);
    if (!b) {
        close(fd);
        return false;
    }
    snprintf(path, sizeof path, "%.40s:%d.0", device, read_number(device, "bConfigurationValue", 10));
    b->fd = fd;
    b->product = product;
    snprintf(b->device, sizeof b->device, "%.63s", device);
    b->path = keep_text(path);
    b->looked = clock_now();
    unsigned int more[2] = { 0, 0 }; /* the interfaces beside 0 */
    bool opened = product == P3IO ? p3io_open(b, list, count, more) : p4io_open(b, list, count);
    opened = opened && claim(fd, 0) && (!more[0] || claim(fd, more[0])) &&
             (!more[1] || more[1] == more[0] || claim(fd, more[1]));
    for (int i = 0; i < READS && opened; i++) {
        prepare(&b->reads[i], inputs->address,
                (inputs->attributes & USB_ENDPOINT_XFERTYPE_MASK) == USB_ENDPOINT_XFER_INT, b->packets[i]);
        b->reads[i].buffer_length = inputs->packet;
        opened = submit(b, &b->reads[i]);
    }
    if (!opened) {
        close_board(b);
        return false;
    }
    if (product == P4IO)
        pad_attach(&b->players[0].pad);
    b->next = boards;
    boards = b;
    return true;
}

static bool is_open(const char *device)
{
    for (const struct board *b = boards; b; b = b->next)
        if (!strcmp(b->device, device))
            return true;
    return false;
}

static bool is_on(int product)
{
    return (product == P3IO && p3io_on) || (product == P4IO && p4io_on);
}

/* Opens the boards that are there. False when one did not open. */
static bool open_boards(void)
{
    bool all = true;
    DIR *devices = opendir("/sys/bus/usb/devices");
    if (!devices)
        return true;
    for (struct dirent *e; (e = readdir(devices));) {
        /* A device is named for its bus and ports, 1-1.3, and an interface
           adds a colon. */
        if (!strchr(e->d_name, '-') || strchr(e->d_name, ':') || read_number(e->d_name, "idVendor", 16) != KONAMI)
            continue;
        int product = read_number(e->d_name, "idProduct", 16);
        if (is_on(product) && !is_open(e->d_name) && !open_board(e->d_name, (uint16_t)product))
            all = false;
    }
    closedir(devices);
    return all;
}

/* A bus can come later than the box, so its folder is looked for at each
   change. Watching a folder twice is one watch. */
static void watch_buses(void)
{
    const uint32_t events = IN_CREATE | IN_ATTRIB | IN_ONLYDIR;
    inotify_add_watch(watch, "/dev/bus/usb", events);
    DIR *buses = opendir("/dev/bus/usb");
    if (!buses)
        return;
    for (struct dirent *e; (e = readdir(buses));) {
        char path[32 + NAME_MAX];
        snprintf(path, sizeof path, "/dev/bus/usb/%s", e->d_name);
        if (e->d_name[0] != '.')
            inotify_add_watch(watch, path, events);
    }
    closedir(buses);
}

static void hint_changed(void *userdata, const char *name, const char *old_value, const char *new_value)
{
    (void)userdata;
    (void)name;
    (void)old_value;
    (void)new_value;
    __atomic_store_n(&changed, 1, __ATOMIC_RELEASE);
}

/* The hints' callbacks run once as they are added, so the first look opens
   the boards there now. SDL_Quit drops the callbacks. */
void konami_start(void)
{
    if (watch < 0)
        watch = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
    if (watch < 0) {
        SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "Konami P3IO and P4IO: no watch on the USB devices, so none is read");
        return;
    }
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_HIDAPI_KONAMI_P3IO, hint_changed, NULL);
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_HIDAPI_KONAMI_P4IO, hint_changed, NULL);
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_HIDAPI, hint_changed, NULL);
    konami_look();
}

/* With no board and nothing new, this is one read of the clock. The hints
   are read as the drivers' IsEnabled read them. */
void konami_look(void)
{
    char events[4096] __attribute__((aligned(__alignof__(struct inotify_event))));
    if (watch < 0)
        return;
    uint64_t now = clock_now();
    if (now >= __atomic_load_n(&watch_at, __ATOMIC_RELAXED)) {
        __atomic_store_n(&watch_at, now + WATCH_EVERY, __ATOMIC_RELAXED);
        while (read(watch, events, sizeof events) > 0)
            __atomic_store_n(&changed, 1, __ATOMIC_RELEASE);
    }
    if (!__atomic_load_n(&changed, __ATOMIC_ACQUIRE) && !__atomic_load_n(&busy, __ATOMIC_RELAXED))
        return;
    SDL_LockJoysticks();
    /* Another thread's look can have run since the clock was read. */
    now = clock_now();
    if (__atomic_exchange_n(&changed, 0, __ATOMIC_ACQ_REL)) {
        bool hidapi = SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI, true);
        p3io_on = SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI_KONAMI_P3IO, hidapi);
        p4io_on = SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI_KONAMI_P4IO, hidapi);
        watch_buses();
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    for (struct board **p = &boards; *p;) {
        struct board *b = *p;
        if (is_on(b->product) && step(b, now)) {
            p = &b->next;
            continue;
        }
        (*p) = b->next;
        close_board(b);
        /* It may still be there, after an error or a reset. */
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    if (retry_until && now >= retry_at) {
        retry_at = now + RETRY;
        if (open_boards()) {
            retry_until = 0;
        } else if (now >= retry_until) {
            retry_until = 0;
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "Konami P3IO and P4IO: a board is connected and does not open");
        }
    }
    __atomic_store_n(&busy, boards || retry_until, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}

void konami_stop(void)
{
    SDL_LockJoysticks();
    while (boards) {
        struct board *b = boards;
        boards = b->next;
        close_board(b);
    }
    retry_until = 0;
    __atomic_store_n(&busy, 0, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}
