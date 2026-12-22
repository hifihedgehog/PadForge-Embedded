/* The DJI RC (RM330) on USB, over its DUML bulk interface. On Windows the
   SDL fork reads it through libusb (src/joystick/hidapi/
   SDL_hidapi_djiremote.c at a322fcfced). Its rule is for Windows alone
   (src/hidapi/SDL_hidapi_vendorusb.c 71-80), and so is the build of its
   driver (src/joystick/hidapi/SDL_hidapijoystick_c.h 69-73). This file does
   that driver's work on the box, around the same protocol source,
   SDL_dji_remote_proto.c, which makes no system call.

   Each look takes the transfers the kernel has finished, gives them to the
   protocol and sends its next write, as the driver's update does. The
   kernel's own USB calls (linux/usbdevice_fs.h) return at once, so there is
   no thread here, where the driver has one for its writes.

   udev opens the remote's node to the box (70-padforge-embedded.rules). */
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

#include "SDL_dji_remote_proto.h"

#define MODULE SDL_DJIRemoteBulkModule

#define DJI 0x2CA3
#define DJI_RC 0x1023
#define REQUESTS 0x02 /* bulk OUT */
#define REPLIES 0x83  /* bulk IN */
/* The interface is known by its class and subclass, whatever its number. */
#define DUML_CLASS 0xFF
#define DUML_SUBCLASS 0x43
#define INTERFACES 32

/* A read holds one packet, as the fork's rule reads it. */
#define PACKET SDL_DJI_BULK_READ_SIZE
#define READS 8

/* The driver's guard on one pass (DJI_MAX_ACTIONS). */
#define MAX_ACTIONS 16
/* In ms. hid_write waits this long for a write to go out (src/hidapi/
   libusb/hid.c). */
#define WRITE_TIMEOUT 1000
/* A remote's node can be there before its interfaces are and before udev has
   opened it to the box, so one that does not open is tried again. */
#define RETRY 100
#define RETRY_FOR 2000

struct remote
{
    struct pad pad; /* its first member, so a pad's pointer is its remote's */
    struct remote *next;
    int fd;
    char device[64];       /* its folder in /sys/bus/usb/devices */
    const char *path;      /* its interface there, which is also libusb's path of it */
    SDL_Joystick *at_rest; /* the open joystick last given nothing held */
    SDL_DJIRemoteState state;
    uint8_t frame[SDL_SERIAL_MAX_WRITE];
    bool writing;
    uint64_t write_ends;
    uint8_t packets[READS][PACKET];
    struct usbdevfs_urb reads[READS], write;
};

/* Under SDL's joystick lock. */
static struct remote *remotes;
static bool enabled;
static uint64_t retry_until, retry_at;

/* The folders of /dev/bus/usb, one for each USB bus, watched for a node
   that comes and for one whose permissions change. The watch is read this
   often, since a read of it costs more than the rest of a look. */
#define WATCH_EVERY 10
static int watch = -1;
static uint64_t watch_at;
/* Set by a hint's callback and by the watch, on whichever thread. */
static int changed;
/* 1 while a remote is open or being tried. Written under the lock. */
static int busy;

static uint64_t now_ms(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000 + (uint64_t)t.tv_nsec / 1000000;
}

/* A number the kernel gives for a USB device, or -1. */
static int read_number(const char *folder, const char *file, int base)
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

/* Gives SDL the remote's controls. While something is held it does so at
   each update, so a joystick PadForge closes and opens again shows it. */
static void give_controls(struct pad *pad, SDL_Joystick *joystick)
{
    struct remote *r = (struct remote *)pad;
    const SDL_SerialControls *c = &MODULE.GetSnapshot(&r->state, 0)->controls;
    bool held = false;
    for (int i = 0; i < pad->axes; i++)
        held |= c->axes[i] != 0;
    for (int i = 0; i < pad->buttons; i++)
        held |= SDL_Serial_GetButton(c, i);
    if (!held && r->at_rest == joystick)
        return;
    r->at_rest = held ? NULL : joystick;
    for (int i = 0; i < pad->axes; i++)
        SDL_SetJoystickVirtualAxis(joystick, i, c->axes[i]);
    for (int i = 0; i < pad->buttons; i++)
        SDL_SetJoystickVirtualButton(joystick, i, SDL_Serial_GetButton(c, i));
}

/* The protocol's sink: the first stick report brings the joystick, a second
   without one takes it, and a line goes to the log. */
static void remote_changed(void *userdata, int sub, const SDL_SerialSnapshot *snapshot)
{
    struct remote *r = userdata;
    if (sub != 0)
        return;
    if (!snapshot->present) {
        pad_detach(&r->pad);
        return;
    }
    if (r->pad.id)
        return;
    memset(&r->pad, 0, sizeof r->pad);
    r->at_rest = NULL;
    snprintf(r->pad.name, sizeof r->pad.name, "%s", snapshot->identity.name);
    snprintf(r->pad.mapping, sizeof r->pad.mapping, "%s", SDL_DJI_BULK_MAPPING);
    r->pad.path = r->path;
    r->pad.vendor = DJI;
    r->pad.product = DJI_RC;
    r->pad.type = SDL_JOYSTICK_TYPE_GAMEPAD;
    r->pad.axes = snapshot->identity.naxes;
    r->pad.buttons = snapshot->identity.nbuttons;
    r->pad.update = give_controls;
    pad_attach(&r->pad);
}

static void log_line(void *userdata, const char *text)
{
    (void)userdata;
    SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "DJI remote: %s", text);
}

/* Hands the kernel a transfer. A failure means the remote is gone, as it
   does for the fork's libusb backend (hid.c, read_callback). */
static bool submit(struct remote *r, struct usbdevfs_urb *urb)
{
    return ioctl(r->fd, USBDEVFS_SUBMITURB, urb) == 0;
}

/* Runs the protocol's actions in order. The line action has nothing to do
   on USB, and the action after a write waits until the protocol has that
   write's completion. */
static bool run_actions(struct remote *r, uint64_t now)
{
    SDL_SerialAction action;
    for (int i = 0; i < MAX_ACTIONS && !r->writing && MODULE.NextAction(&r->state, &action); i++) {
        if (action.kind != SDL_SERIAL_ACTION_WRITE) {
            MODULE.ActionDone(&r->state, true, now);
            continue;
        }
        memcpy(r->frame, action.data, action.length);
        r->write.buffer_length = (int)action.length;
        if (!submit(r, &r->write))
            return false;
        r->writing = true;
        r->write_ends = now + WRITE_TIMEOUT;
    }
    return true;
}

/* One look at an open remote, in the order of the driver's update
   (HIDAPI_DriverDJIRemote_UpdateDevice). False when the remote left. */
static bool step(struct remote *r, uint64_t now)
{
    struct usbdevfs_urb *finished[READS];
    int count = 0;
    uint64_t deadline;
    for (;;) {
        struct usbdevfs_urb *urb;
        if (ioctl(r->fd, USBDEVFS_REAPURBNDELAY, &urb) < 0) {
            if (errno == EAGAIN)
                break;
            return false;
        }
        if (urb == &r->write) {
            r->writing = false;
            MODULE.ActionDone(&r->state, !urb->status && urb->actual_length == urb->buffer_length, now);
        } else {
            if (!urb->status)
                MODULE.Feed(&r->state, urb->buffer, (size_t)urb->actual_length, now);
            finished[count++] = urb;
        }
        if (!run_actions(r, now))
            return false;
    }
    for (int i = 0; i < count; i++)
        if (!submit(r, finished[i]))
            return false;
    if (MODULE.GetDeadline(&r->state, &deadline) && now >= deadline)
        MODULE.Tick(&r->state, now);
    /* The kernel finishes a transfer called back, and the next look reports
       it to the protocol as failed. */
    if (r->writing && now >= r->write_ends)
        ioctl(r->fd, USBDEVFS_DISCARDURB, &r->write);
    return run_actions(r, now);
}

/* Closing the node gives the interface back and ends every transfer. */
static void close_remote(struct remote *r)
{
    pad_detach(&r->pad);
    close(r->fd);
    free(r);
}

/* The joystick comes once the remote has sent its sticks. */
static bool open_remote(const char *device)
{
    char folder[128], path[64];
    int bus = read_number(device, "busnum", 10), number = read_number(device, "devnum", 10);
    int configuration = read_number(device, "bConfigurationValue", 10);
    unsigned int interface = 0;
    for (;; interface++) {
        if (interface == INTERFACES)
            return false;
        snprintf(path, sizeof path, "%.40s:%d.%u", device, configuration, interface);
        if (read_number(path, "bInterfaceClass", 16) == DUML_CLASS &&
            read_number(path, "bInterfaceSubClass", 16) == DUML_SUBCLASS)
            break;
    }
    snprintf(folder, sizeof folder, "%s/ep_%02x", path, REPLIES);
    int packet = read_number(folder, "wMaxPacketSize", 16), replies = read_number(folder, "bmAttributes", 16);
    snprintf(folder, sizeof folder, "%s/ep_%02x", path, REQUESTS);
    int requests = read_number(folder, "bmAttributes", 16);
    if (bus < 0 || number < 0 || replies != 2 || requests != 2 || packet <= 0 || packet > PACKET)
        return false;
    snprintf(folder, sizeof folder, "/dev/bus/usb/%03d/%03d", bus, number);
    int fd = open(folder, O_RDWR | O_CLOEXEC);
    if (fd < 0)
        return false;
    struct remote *r = ioctl(fd, USBDEVFS_CLAIMINTERFACE, &interface) == 0 ? calloc(1, sizeof *r) : NULL;
    if (!r) {
        close(fd);
        return false;
    }
    r->fd = fd;
    snprintf(r->device, sizeof r->device, "%.63s", device);
    r->path = keep_text(path);
    r->write.type = USBDEVFS_URB_TYPE_BULK;
    r->write.endpoint = REQUESTS;
    r->write.buffer = r->frame;
    for (int i = 0; i < READS; i++) {
        r->reads[i].type = USBDEVFS_URB_TYPE_BULK;
        r->reads[i].endpoint = REPLIES;
        r->reads[i].buffer = r->packets[i];
        r->reads[i].buffer_length = packet;
        if (!submit(r, &r->reads[i])) {
            close_remote(r);
            return false;
        }
    }
    SDL_SerialSink sink = { r, remote_changed, log_line };
    uint64_t now = now_ms();
    MODULE.Reset(&r->state, &sink, now);
    if (!run_actions(r, now)) {
        close_remote(r);
        return false;
    }
    r->next = remotes;
    remotes = r;
    return true;
}

static bool is_open(const char *device)
{
    for (const struct remote *r = remotes; r; r = r->next)
        if (!strcmp(r->device, device))
            return true;
    return false;
}

/* Opens the remotes that are there. False when one did not open. */
static bool open_remotes(void)
{
    bool all = true;
    DIR *devices = opendir("/sys/bus/usb/devices");
    if (!devices)
        return true;
    for (struct dirent *e; (e = readdir(devices));) {
        /* A device is named for its bus and ports, 1-1.3, and an interface
           adds a colon. */
        if (strchr(e->d_name, '-') && !strchr(e->d_name, ':') && read_number(e->d_name, "idVendor", 16) == DJI &&
            read_number(e->d_name, "idProduct", 16) == DJI_RC && !is_open(e->d_name) && !open_remote(e->d_name))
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
   the remotes there now. SDL_Quit drops the callbacks. */
void djirc_start(void)
{
    if (watch < 0)
        watch = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
    if (watch < 0) {
        SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "DJI RC: no watch on the USB devices, so none is read");
        return;
    }
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_HIDAPI_DJI_REMOTE, hint_changed, NULL);
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_HIDAPI, hint_changed, NULL);
    djirc_look();
}

/* With no remote and nothing new, this is one read of the clock. The hint is
   read as the driver's IsEnabled reads it. */
void djirc_look(void)
{
    char events[4096] __attribute__((aligned(__alignof__(struct inotify_event))));
    if (watch < 0)
        return;
    uint64_t now = now_ms();
    if (now >= __atomic_load_n(&watch_at, __ATOMIC_RELAXED)) {
        __atomic_store_n(&watch_at, now + WATCH_EVERY, __ATOMIC_RELAXED);
        while (read(watch, events, sizeof events) > 0)
            __atomic_store_n(&changed, 1, __ATOMIC_RELEASE);
    }
    if (!__atomic_load_n(&changed, __ATOMIC_ACQUIRE) && !__atomic_load_n(&busy, __ATOMIC_RELAXED))
        return;
    SDL_LockJoysticks();
    if (__atomic_exchange_n(&changed, 0, __ATOMIC_ACQ_REL)) {
        enabled = SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI_DJI_REMOTE,
                                     SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI, true));
        watch_buses();
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    for (struct remote **p = &remotes; *p;) {
        struct remote *r = *p;
        if (enabled && step(r, now)) {
            p = &r->next;
            continue;
        }
        (*p) = r->next;
        close_remote(r);
        /* It may still be there, after an error or a reset. */
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    if (!enabled) {
        retry_until = 0;
    } else if (retry_until && now >= retry_at) {
        retry_at = now + RETRY;
        if (open_remotes()) {
            retry_until = 0;
        } else if (now >= retry_until) {
            retry_until = 0;
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "DJI RC: a remote is connected and its interface does not open");
        }
    }
    __atomic_store_n(&busy, remotes || retry_until, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}

void djirc_stop(void)
{
    SDL_LockJoysticks();
    while (remotes) {
        struct remote *r = remotes;
        remotes = r->next;
        close_remote(r);
    }
    retry_until = 0;
    __atomic_store_n(&busy, 0, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}
