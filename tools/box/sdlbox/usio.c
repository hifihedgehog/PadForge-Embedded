/* The Namco USIO, the I/O board of the System 357 and 369 cabinets, and the
   H050 USJ(C), which may be one under another product ID. On Windows the
   SDL fork reads them through libusb (src/joystick/hidapi/
   SDL_hidapi_usio.c at 7bd9f13988), and its rule for them is for Windows
   alone (src/hidapi/SDL_hidapi_vendorusb.c 123-130). This file does that
   driver's work on the box, around the same protocol source,
   SDL_hidapi_usio_proto.c, which makes no system call.

   A board answers only when asked. Each look takes the transfers the kernel
   has finished, gives them to the protocol and sends its next command, as
   the driver's update does. The kernel's own USB calls
   (linux/usbdevice_fs.h) return at once, so there is no thread here, where
   the driver has one for its writes.

   udev opens a board's node to the box (70-padforge-embedded.rules). */
#include "sdlbox.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <linux/usbdevice_fs.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/inotify.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>

#include "SDL_hidapi_usio_proto.h"

#define NAMCO 0x0B9A
#define USIO 0x0910
#define H050_USJC 0x0900
#define COMMANDS 0x01 /* bulk OUT */
#define REPLIES 0x82  /* bulk IN */

/* The largest bulk packet at high speed, as the driver takes it. A read
   holds one packet, since a reply can end on a full packet and then ends no
   longer read. */
#define PACKET 512
/* The longest reply is six packets at full speed. With eight reads out, all
   of it is taken before the next look. */
#define READS 8

#define MILLISECOND 1000000ULL
/* hid_write waits this long for a command to go out (src/hidapi/libusb/
   hid.c). */
#define WRITE_TIMEOUT (1000 * MILLISECOND)
/* A board's node can be there before its interface is and before udev has
   opened it to the box, so a board that does not open is tried again. */
#define RETRY (100 * MILLISECOND)
#define RETRY_FOR (2000 * MILLISECOND)

struct board;

struct player
{
    struct pad pad; /* its first member, so a pad's pointer is its player's */
    const struct board *board;
    int number;
    bool unshown;          /* the controls changed, and SDL has not taken them */
    SDL_Joystick *at_rest; /* the open joystick last given nothing held */
};

struct board
{
    struct board *next;
    int fd;
    char device[64];  /* its folder in /sys/bus/usb/devices */
    const char *path; /* its interface there, which is also libusb's path of it */
    uint16_t product;
    struct player players[SDL_USIO_MAX_PLAYERS];
    SDL_USIOState state;
    uint8_t command[SDL_USIO_COMMAND_SIZE];
    bool writing;
    uint64_t write_ends;
    uint8_t packets[READS][PACKET];
    struct usbdevfs_urb reads[READS], write;
};

/* Under SDL's joystick lock. */
static struct board *boards;
static bool enabled;
static uint64_t retry_until, retry_at;

/* The folders of /dev/bus/usb, one for each USB bus, watched for a node
   that comes and for one whose permissions change, for this reader and the
   other USB readers. The watch is read this often, since a read of it costs
   more than the rest of a look. */
#define WATCH_EVERY (10 * MILLISECOND)
static int watch = -1;
static uint64_t watch_at;
/* Set by a hint's callback and by the watch, on whichever thread. */
static int changed;
/* One more for each change, once the folder of a new bus is watched. A reader
   that searches at the count before that could miss a device on the new bus. */
uint32_t usb_changes;
/* 1 while a board is open or being tried. Written under the lock. */
static int busy;

uint64_t clock_now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000000000ULL + (uint64_t)t.tv_nsec;
}

/* A number the kernel gives for a USB device, or -1. */
int read_number(const char *folder, const char *file, int base)
{
    char path[512], text[16];
    snprintf(path, sizeof path, "/sys/bus/usb/devices/%s/%s", folder, file);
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

/* Gives SDL a player's controls. While something is held it does so at each
   update, so a joystick PadForge closes and opens again shows it. */
static void give_controls(struct pad *pad, SDL_Joystick *joystick)
{
    struct player *p = (struct player *)pad;
    const SDL_USIOControls *c = SDL_USIO_GetControls(&p->board->state, p->number);
    if (!c)
        return;
    p->unshown = false;
    bool held = c->buttons || c->hat;
    for (int i = 0; i < pad->axes; i++)
        held |= c->axes[i] != 0;
    if (!held && p->at_rest == joystick)
        return;
    p->at_rest = held ? NULL : joystick;
    for (int i = 0; i < pad->axes; i++)
        SDL_SetJoystickVirtualAxis(joystick, i, c->axes[i]);
    for (int i = 0; i < pad->buttons; i++)
        SDL_SetJoystickVirtualButton(joystick, i, c->buttons >> i & 1);
    for (int i = 0; i < pad->hats; i++)
        SDL_SetJoystickVirtualHat(joystick, i, c->hat);
}

/* The protocol's sink: the board is confirmed, it stopped answering, a
   player's controls changed, and a line for the log. */
static void players_come(void *userdata)
{
    struct board *b = userdata;
    const char *mapping = SDL_USIO_GetMapping(SDL_USIO_GUIDByte(b->state.layout));
    SDL_USIOJoystickInfo info;
    for (int i = 0; SDL_USIO_GetJoystickInfo(b->state.layout, i, &info); i++) {
        struct player *p = &b->players[i];
        memset(p, 0, sizeof *p);
        p->board = b;
        p->number = i;
        snprintf(p->pad.name, sizeof p->pad.name, "%s", info.name);
        if (mapping)
            snprintf(p->pad.mapping, sizeof p->pad.mapping, "%s", mapping);
        p->pad.path = b->path;
        p->pad.vendor = NAMCO;
        p->pad.product = b->product;
        p->pad.type = SDL_USIO_JoystickType(b->state.layout);
        p->pad.axes = (uint16_t)info.naxes;
        p->pad.buttons = (uint16_t)info.nbuttons;
        p->pad.hats = (uint16_t)info.nhats;
        p->pad.update = give_controls;
        pad_attach(&p->pad);
    }
}

static void players_go(void *userdata)
{
    struct board *b = userdata;
    for (int i = 0; i < SDL_USIO_MAX_PLAYERS; i++)
        pad_detach(&b->players[i].pad);
}

static void controls_changed(void *userdata, int player, const SDL_USIOControls *controls)
{
    (void)controls;
    ((struct board *)userdata)->players[player].unshown = true;
}

static void log_line(void *userdata, const char *text)
{
    (void)userdata;
    SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "Namco USIO: %s", text);
}

static SDL_USIOSink sink_of(struct board *b)
{
    SDL_USIOSink sink = { b, players_come, players_go, controls_changed, log_line };
    return sink;
}

/* Hands the kernel a transfer. A failure means the board is gone, as it does
   for the fork's libusb backend (hid.c, read_callback). */
static bool submit(struct board *b, struct usbdevfs_urb *urb)
{
    return ioctl(b->fd, USBDEVFS_SUBMITURB, urb) == 0;
}

/* One look at an open board, in the order of the driver's update
   (HIDAPI_DriverUSIO_UpdateDevice). False when the board left. */
static bool step(struct board *b, uint64_t now)
{
    SDL_USIOSink sink = sink_of(b);
    struct usbdevfs_urb *finished[READS];
    int count = 0;
    /* A coin holds its button for one reply. Until SDL has taken the last
       reply's controls, the next one waits. */
    for (int i = 0; i < SDL_USIO_MAX_PLAYERS; i++)
        if (b->players[i].unshown && SDL_GetJoystickFromID(b->players[i].pad.id))
            return true;
    for (;;) {
        struct usbdevfs_urb *urb;
        if (ioctl(b->fd, USBDEVFS_REAPURBNDELAY, &urb) < 0) {
            if (errno == EAGAIN)
                break;
            return false;
        }
        if (urb == &b->write) {
            b->writing = false;
            SDL_USIO_CommandDone(&b->state, urb->status ? -1 : urb->actual_length, now, &sink);
        } else {
            if (!urb->status)
                SDL_USIO_Feed(&b->state, urb->buffer, (size_t)urb->actual_length, now, &sink);
            finished[count++] = urb;
        }
    }
    for (int i = 0; i < count; i++)
        if (!submit(b, finished[i]))
            return false;
    SDL_USIO_Tick(&b->state, now, &sink);
    if (b->writing) {
        /* The kernel finishes a transfer called back, and the next look
           reports it to the protocol as failed. */
        if (now >= b->write_ends)
            ioctl(b->fd, USBDEVFS_DISCARDURB, &b->write);
    } else if (SDL_USIO_NextCommand(&b->state, now, b->command)) {
        b->writing = true;
        b->write_ends = now + WRITE_TIMEOUT;
        return submit(b, &b->write);
    }
    return true;
}

/* Closing the node gives the interface back and ends every transfer. */
static void close_board(struct board *b)
{
    SDL_USIOSink sink = sink_of(b);
    SDL_USIO_Detach(&b->state, &sink);
    close(b->fd);
    free(b);
}

/* The layout is read here, once, as the driver reads it. 0900 is used only
   when its identification block names a USIO. The joysticks come once the
   board has answered with that block. */
static bool open_board(const char *device, uint16_t product)
{
    char folder[128], path[64];
    int bus = read_number(device, "busnum", 10), number = read_number(device, "devnum", 10);
    snprintf(path, sizeof path, "%.40s:%d.0", device, read_number(device, "bConfigurationValue", 10));
    snprintf(folder, sizeof folder, "%s/ep_%02x", path, REPLIES);
    int packet = read_number(folder, "wMaxPacketSize", 16), replies = read_number(folder, "bmAttributes", 16);
    snprintf(folder, sizeof folder, "%s/ep_%02x", path, COMMANDS);
    int commands = read_number(folder, "bmAttributes", 16);
    if (bus < 0 || number < 0 || replies != 2 || commands != 2 || packet <= 0 || packet > PACKET)
        return false;
    snprintf(folder, sizeof folder, "/dev/bus/usb/%03d/%03d", bus, number);
    int fd = open(folder, O_RDWR | O_CLOEXEC);
    if (fd < 0)
        return false;
    unsigned int interface = 0;
    struct board *b = ioctl(fd, USBDEVFS_CLAIMINTERFACE, &interface) == 0 ? calloc(1, sizeof *b) : NULL;
    if (!b) {
        close(fd);
        return false;
    }
    b->fd = fd;
    b->product = product;
    snprintf(b->device, sizeof b->device, "%.63s", device);
    b->path = keep_text(path);
    SDL_USIO_Init(&b->state, SDL_USIO_LayoutFromHint(SDL_GetHint(SDL_HINT_JOYSTICK_HIDAPI_USIO_LAYOUT)),
                  product == H050_USJC);
    b->write.type = USBDEVFS_URB_TYPE_BULK;
    b->write.endpoint = COMMANDS;
    b->write.buffer = b->command;
    b->write.buffer_length = sizeof b->command;
    for (int i = 0; i < READS; i++) {
        b->reads[i].type = USBDEVFS_URB_TYPE_BULK;
        b->reads[i].endpoint = REPLIES;
        b->reads[i].buffer = b->packets[i];
        b->reads[i].buffer_length = packet;
        if (!submit(b, &b->reads[i])) {
            close_board(b);
            return false;
        }
    }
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
        if (!strchr(e->d_name, '-') || strchr(e->d_name, ':') || read_number(e->d_name, "idVendor", 16) != NAMCO)
            continue;
        int product = read_number(e->d_name, "idProduct", 16);
        if ((product == USIO || product == H050_USJC) && !is_open(e->d_name) &&
            !open_board(e->d_name, (uint16_t)product))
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
void usio_start(void)
{
    if (watch < 0)
        watch = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
    if (watch < 0)
        SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "USB readers: no watch on the USB devices, so one plugged in later is not found");
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_HIDAPI_USIO, hint_changed, NULL);
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_HIDAPI, hint_changed, NULL);
    usio_look();
}

/* With no board and nothing new, this is one read of the clock, and one of
   the watch every 10 ms. The hint is read as the driver's IsEnabled reads
   it. */
void usio_look(void)
{
    char events[4096] __attribute__((aligned(__alignof__(struct inotify_event))));
    uint64_t now = clock_now();
    if (watch >= 0 && now >= __atomic_load_n(&watch_at, __ATOMIC_RELAXED)) {
        __atomic_store_n(&watch_at, now + WATCH_EVERY, __ATOMIC_RELAXED);
        while (read(watch, events, sizeof events) > 0)
            __atomic_store_n(&changed, 1, __ATOMIC_RELEASE);
    }
    if (!__atomic_load_n(&changed, __ATOMIC_ACQUIRE) && !__atomic_load_n(&busy, __ATOMIC_RELAXED))
        return;
    SDL_LockJoysticks();
    if (__atomic_exchange_n(&changed, 0, __ATOMIC_ACQ_REL)) {
        enabled = SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI_USIO, SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI, true));
        watch_buses();
        __atomic_add_fetch(&usb_changes, 1, __ATOMIC_RELEASE);
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    for (struct board **p = &boards; *p;) {
        struct board *b = *p;
        if (enabled && step(b, now)) {
            p = &b->next;
            continue;
        }
        (*p) = b->next;
        close_board(b);
        /* It may still be there, after an error or a reset. */
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    if (!enabled) {
        retry_until = 0;
    } else if (retry_until && now >= retry_at) {
        retry_at = now + RETRY;
        if (open_boards()) {
            retry_until = 0;
        } else if (now >= retry_until) {
            retry_until = 0;
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "Namco USIO: a board is connected and does not open");
        }
    }
    __atomic_store_n(&busy, boards || retry_until, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}

void usio_stop(void)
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
