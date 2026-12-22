/* Reads the USB devices that SDL's Windows build reads through libusb and
   its Linux build leaves out (vendorusb.h), and the P5 glove (p5glove.c).
   This file finds them, claims their interface and carries their reads and
   writes, in place of libusb and of the fork's libusb backend
   (src/hidapi/libusb/hid.c at a322fcfced).

   The kernel's own USB calls (linux/usbdevice_fs.h) return at once, so there
   is no thread. Each look takes the transfers the kernel has finished, gives
   them to the device's driver and sends the driver's next output, as the
   fork's UpdateDevice does. The other interfaces of a device stay with the
   system, such as the Ergodex DX1's keyboard.

   udev opens the devices' nodes to the box (70-padforge-embedded.rules). */
#include "vendorusb.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <linux/usb/ch9.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/inotify.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>

/* hid_write waits this long for an output to go out (hid.c 2161-2173). */
#define WRITE_TIMEOUT 1000
/* A device's node can be there before its interface is and before udev has
   opened it to the box, so a device that does not open is tried again. */
#define RETRY (100 * MILLISECOND)
#define RETRY_FOR (2000 * MILLISECOND)
/* A read of the watch costs more than the rest of an idle look. */
#define WATCH_EVERY (10 * MILLISECOND)

static const struct vendor_driver *const drivers[] = { &vendor_ergodex, &vendor_chmfp, &vendor_tacx, &vendor_trackir,
                                                       &vendor_p5glove };
#define DRIVERS (sizeof drivers / sizeof drivers[0])

/* Under SDL's joystick lock. */
static struct vendor_device *devices;
static bool enabled[DRIVERS];
static uint64_t retry_until, retry_at;

/* The folders of /dev/bus/usb, one for each USB bus, watched for a node
   that comes and for one whose permissions change. */
static int watch = -1;
static uint64_t watch_at;
/* Set by a hint's callback and by the watch, on whichever thread. */
static int changed;
/* 1 while a device is open or being tried. Written under the lock. */
static int busy;

uint64_t vendor_clock(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000000000ULL + (uint64_t)t.tv_nsec;
}

static void give_controls(struct pad *pad, SDL_Joystick *joystick)
{
    struct vendor_device *d = (struct vendor_device *)pad;
    bool rests = d->driver->held && !d->driver->held(d);
    if (rests && d->at_rest == joystick)
        return;
    d->at_rest = rests ? joystick : NULL;
    d->driver->give(d, joystick);
}

/* The type is SDL's unknown, as the drivers set it, so SDL makes no gamepad
   mapping for the joystick (SDL_virtualjoystick.c 706-714). */
void vendor_joystick(struct vendor_device *d, const char *name, int axes, int buttons)
{
    snprintf(d->pad.name, sizeof d->pad.name, "%s", name);
    d->pad.vendor = d->driver->vendor;
    d->pad.product = d->product;
    d->pad.axes = (uint16_t)axes;
    d->pad.buttons = (uint16_t)buttons;
    d->pad.update = give_controls;
    d->at_rest = NULL;
    pad_attach(&d->pad);
}

void vendor_no_joystick(struct vendor_device *d)
{
    pad_detach(&d->pad);
}

/* USBDEVFS_BULK serves an interrupt endpoint as well (do_proc_bulk in
   drivers/usb/core/devio.c). */
bool vendor_write(struct vendor_device *d, const uint8_t *data, size_t length)
{
    struct usbdevfs_bulktransfer transfer = { d->driver->out, (unsigned int)length, WRITE_TIMEOUT, (void *)data };
    return ioctl(d->fd, USBDEVFS_BULK, &transfer) == (int)length;
}

/* Hands the kernel a transfer. A failure means the device is gone, as it
   does for the fork's libusb backend (hid.c, read_callback). */
static bool submit(struct vendor_device *d, struct usbdevfs_urb *urb, uint64_t now)
{
    if (urb != &d->write)
        d->read_since = now;
    return ioctl(d->fd, USBDEVFS_SUBMITURB, urb) == 0;
}

/* One look at an open device. False when it left. */
static bool step(struct vendor_device *d, uint64_t now)
{
    const struct vendor_driver *driver = d->driver;
    struct usbdevfs_urb *finished[VENDOR_READS];
    int count = 0;
    /* A transfer called back ends in the kernel before the call returns and
       is taken below with the bytes it holds. */
    if (driver->read_for && now - d->read_since >= driver->read_for)
        ioctl(d->fd, USBDEVFS_DISCARDURB, &d->reads[0]);
    if (d->writing && now >= d->write_ends)
        ioctl(d->fd, USBDEVFS_DISCARDURB, &d->write);
    for (;;) {
        struct usbdevfs_urb *urb;
        if (ioctl(d->fd, USBDEVFS_REAPURBNDELAY, &urb) < 0) {
            if (errno == EAGAIN)
                break;
            return false;
        }
        if (urb == &d->write) {
            d->writing = false;
            if (driver->written)
                driver->written(d, urb->status ? -1 : urb->actual_length, now);
            continue;
        }
        /* ENOENT is a read called back. Any other error drops the read's
           bytes, and the read goes out again, as read_callback has it. */
        if (urb->actual_length > 0 && (!urb->status || (driver->read_for && urb->status == -ENOENT)))
            driver->read(d, urb->buffer, (size_t)urb->actual_length, now);
        finished[count++] = urb;
    }
    for (int i = 0; i < count; i++)
        if (!submit(d, finished[i], now))
            return false;
    if (driver->tick)
        driver->tick(d, now);
    if (driver->next && !d->writing) {
        size_t length = driver->next(d, now, d->output);
        if (length) {
            d->write.buffer_length = (int)length;
            d->writing = true;
            d->write_ends = now + WRITE_TIMEOUT * MILLISECOND;
            return submit(d, &d->write, now);
        }
    }
    return true;
}

/* Closing the node gives the interface back and ends every transfer. */
static void close_device(struct vendor_device *d, bool there)
{
    if (there && d->driver->close) {
        if (d->writing)
            ioctl(d->fd, USBDEVFS_DISCARDURB, &d->write);
        d->driver->close(d);
    }
    vendor_no_joystick(d);
    close(d->fd);
    free(d);
}

/* Whether the interface at PATH has the driver's endpoint as the fork's rule
   wants it, and a transfer's type and length on it. The packet size is the
   rule's where it names one, and a bulk read holds a whole number of
   packets (SDL_VendorUSB_SelectEndpoints, SDL_hidapi_vendorusb.c 411-493).
   With a REPORT, a read of an interrupt endpoint holds as many packets as
   one report takes, as the kernel's HID driver reads one
   (drivers/hid/usbhid/hid-core.c 1102 and 1159 at raspberrypi-linux
   c9052a6). */
static bool take_endpoint(const char *path, uint8_t address, uint16_t size, int bulk_read, int report, struct usbdevfs_urb *urb)
{
    char folder[96];
    snprintf(folder, sizeof folder, "%s/ep_%02x", path, address);
    int packet = read_number(folder, "wMaxPacketSize", 16), attributes = read_number(folder, "bmAttributes", 16);
    int type = attributes & USB_ENDPOINT_XFERTYPE_MASK;
    if (packet <= 0 || attributes < 0 || (size && packet != size) ||
        (type != USB_ENDPOINT_XFER_BULK && type != USB_ENDPOINT_XFER_INT))
        return false;
    int length = type == USB_ENDPOINT_XFER_BULK ? bulk_read : (report + packet - 1) / packet * packet;
    if (!length)
        length = packet;
    urb->type = type == USB_ENDPOINT_XFER_BULK ? USBDEVFS_URB_TYPE_BULK : USBDEVFS_URB_TYPE_INTERRUPT;
    urb->endpoint = address;
    urb->buffer_length = length;
    return length % packet == 0;
}

/* The number of the interface the driver reads, or -1 while no interface has
   the driver's input endpoint. */
static int find_interface(const struct vendor_driver *driver, const char *device, int configuration)
{
    char endpoint[96];
    if (driver->interface != VENDOR_INTERFACE_OF_IN)
        return driver->interface;
    for (int i = read_number(device, "bNumInterfaces", 10) - 1; i >= 0; i--) {
        snprintf(endpoint, sizeof endpoint, "%.40s:%d.%d/ep_%02x", device, configuration, i, driver->in);
        if (read_number(endpoint, "bEndpointAddress", 16) == driver->in)
            return i;
    }
    return -1;
}

/* False when the device did not open and still may. Another interface class
   under the same IDs is another device, and it is left alone. An interface
   that a kernel driver holds does not open. The fork's backend takes it from
   the driver first (hid.c 1775-1790), and this does not. It would matter for a
   Tacx or a TrackIR of the HID class, which no source records. */
static bool open_device(const struct vendor_driver *driver, const char *device, uint16_t product, uint64_t now)
{
    char path[64], node[64];
    struct usbdevfs_urb in = { 0 }, out = { 0 };
    int bus = read_number(device, "busnum", 10), number = read_number(device, "devnum", 10);
    int configuration = read_number(device, "bConfigurationValue", 10), interface = find_interface(driver, device, configuration);
    if (interface < 0)
        return false;
    snprintf(path, sizeof path, "%.40s:%d.%d", device, configuration, interface);
    int class = read_number(path, "bInterfaceClass", 16);
    if (class >= 0 && driver->class >= 0 && class != driver->class)
        return true;
    if (bus < 0 || number < 0 || class < 0 || !take_endpoint(path, driver->in, driver->in_size, driver->bulk_read, driver->report, &in) ||
        (driver->out && !take_endpoint(path, driver->out, driver->out_size, 0, 0, &out)))
        return false;
    snprintf(node, sizeof node, "/dev/bus/usb/%03d/%03d", bus, number);
    int fd = open(node, O_RDWR | O_CLOEXEC);
    if (fd < 0)
        return false;
    size_t length = (size_t)in.buffer_length;
    struct vendor_device *d = ioctl(fd, USBDEVFS_CLAIMINTERFACE, &interface) == 0
                                  ? calloc(1, sizeof *d + driver->state + (size_t)driver->reads * length) : NULL;
    if (!d) {
        close(fd);
        return false;
    }
    d->driver = driver;
    d->product = product;
    d->fd = fd;
    d->state = d + 1;
    snprintf(d->device, sizeof d->device, "%.63s", device);
    d->pad.path = keep_text(path);
    d->write = out;
    d->write.buffer = d->output;
    for (int i = 0; i < driver->reads; i++) {
        d->reads[i] = in;
        d->reads[i].buffer = (uint8_t *)d->state + driver->state + (size_t)i * length;
        if (!submit(d, &d->reads[i], now)) {
            close_device(d, false);
            return false;
        }
    }
    d->next = devices;
    devices = d;
    driver->open(d, now);
    return true;
}

static bool is_open(const char *device)
{
    for (const struct vendor_device *d = devices; d; d = d->next)
        if (!strcmp(d->device, device))
            return true;
    return false;
}

/* Opens the devices that are there. False when one did not open. */
static bool open_devices(uint64_t now)
{
    bool all = true;
    DIR *folder = opendir("/sys/bus/usb/devices");
    if (!folder)
        return true;
    for (struct dirent *e; (e = readdir(folder));) {
        /* A device is named for its bus and ports, 1-1.3, and an interface
           adds a colon. */
        if (!strchr(e->d_name, '-') || strchr(e->d_name, ':'))
            continue;
        int vendor = read_number(e->d_name, "idVendor", 16), product = read_number(e->d_name, "idProduct", 16);
        for (size_t i = 0; i < DRIVERS; i++)
            if (enabled[i] && vendor == drivers[i]->vendor && product > 0 &&
                (product == drivers[i]->products[0] || product == drivers[i]->products[1]) && !is_open(e->d_name) &&
                !open_device(drivers[i], e->d_name, (uint16_t)product, now))
                all = false;
    }
    closedir(folder);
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
   the devices there now. SDL_Quit drops the callbacks. */
void vendorusb_start(void)
{
    if (watch < 0)
        watch = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
    if (watch < 0) {
        SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "Vendor USB: no watch on the USB devices, so none is read");
        return;
    }
    for (size_t i = 0; i < DRIVERS; i++)
        SDL_AddHintCallback(drivers[i]->hint, hint_changed, NULL);
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_HIDAPI, hint_changed, NULL);
    vendorusb_look();
}

/* With no device and nothing new, this is one read of the clock, and one of
   the watch every 10 ms. The hints are read as the drivers' IsEnabled reads
   them. */
void vendorusb_look(void)
{
    char events[4096] __attribute__((aligned(__alignof__(struct inotify_event))));
    if (watch < 0)
        return;
    uint64_t now = vendor_clock();
    if (now >= __atomic_load_n(&watch_at, __ATOMIC_RELAXED)) {
        __atomic_store_n(&watch_at, now + WATCH_EVERY, __ATOMIC_RELAXED);
        while (read(watch, events, sizeof events) > 0)
            __atomic_store_n(&changed, 1, __ATOMIC_RELEASE);
    }
    if (!__atomic_load_n(&changed, __ATOMIC_ACQUIRE) && !__atomic_load_n(&busy, __ATOMIC_RELAXED))
        return;
    SDL_LockJoysticks();
    /* Another thread's look can have held the lock past the clock above. */
    now = vendor_clock();
    if (__atomic_exchange_n(&changed, 0, __ATOMIC_ACQ_REL)) {
        bool all = SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI, true);
        for (size_t i = 0; i < DRIVERS; i++)
            enabled[i] = SDL_GetHintBoolean(drivers[i]->hint, all);
        watch_buses();
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    for (struct vendor_device **p = &devices; *p;) {
        struct vendor_device *d = *p;
        bool on = true;
        for (size_t i = 0; i < DRIVERS; i++)
            on &= enabled[i] || drivers[i] != d->driver;
        if (on && step(d, now)) {
            p = &d->next;
            continue;
        }
        (*p) = d->next;
        close_device(d, !on);
        /* It may still be there, after an error or a reset. */
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    if (retry_until && now >= retry_at) {
        retry_at = now + RETRY;
        if (open_devices(now)) {
            retry_until = 0;
        } else if (now >= retry_until) {
            retry_until = 0;
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "Vendor USB: a device is connected and does not open");
        }
    }
    __atomic_store_n(&busy, devices || retry_until, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}

void vendorusb_stop(void)
{
    SDL_LockJoysticks();
    while (devices) {
        struct vendor_device *d = devices;
        devices = d->next;
        close_device(d, true);
    }
    retry_until = 0;
    __atomic_store_n(&busy, 0, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}
