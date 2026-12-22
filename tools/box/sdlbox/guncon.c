/* The Namco GunCon 2, the PlayStation 2's light gun. The SDL fork's driver
   for it (src/joystick/hidapi/SDL_hidapi_guncon.c at a322fcfced) runs on
   Linux, and PadForge gets no aim through it. SDL gives out an axis's first
   value until the axis has moved more than 409 counts from it
   (src/joystick/SDL_joystick.c 3773-3784). The gun counts the picture's
   lines, about 20 to 240 from top to bottom, so its Y never moves that far
   and PadForge takes every shot for one off the screen. The fork's drivers
   of other small axes call SDL_SeedJoystickDataAxis against that rule, and
   this one does not.

   SDL leaves virtual joysticks out of the rule. So this file does that
   driver's work on the box, around the same protocol source,
   SDL_hidapi_guncon_proto.c, and sdlbox.c turns the driver off. PadForge
   and SDL do not change.

   The kernel's own USB calls (linux/usbdevice_fs.h) return at once, as in
   usio.c, which watches for new USB devices. udev opens the gun's node to
   the box (70-padforge-embedded.rules). */
#include "sdlbox.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/usbdevice_fs.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>

#include "SDL_hidapi_guncon_proto.h"

#define NAMCO 0x0B9A
#define GUNCON2 0x016A
#define SETUP 8 /* the bytes of a control transfer's setup packet */

/* The reads the kernel holds, and the largest packet of a full speed
   interrupt endpoint. The gun sends 6 bytes every 8 ms. */
#define READS 4
#define PACKET 64

#define MILLISECOND 1000000ULL
/* A gun's node can be there before its interface is and before udev has
   opened it to the box, so a gun that does not open is tried again. */
#define RETRY (100 * MILLISECOND)
#define RETRY_FOR (2000 * MILLISECOND)

struct gun
{
    struct pad pad; /* its first member, so a pad's pointer is its gun's */
    struct gun *next;
    int fd;
    char device[64]; /* its folder in /sys/bus/usb/devices */
    SDL_GunCon2State state;
    uint8_t request[SETUP + SDL_GUNCON2_MODE_LENGTH - 1], packets[READS][PACKET];
    struct usbdevfs_urb mode, reads[READS];
};

/* Under SDL's joystick lock. */
static struct gun *guns;
static uint64_t retry_until, retry_at;
/* usb_changes when guns were last looked for, and 1 while a gun is open or
   being tried. Written under the lock, but for the first value of seen,
   which guncon_start sets before any look. */
static uint32_t seen;
static int busy;

/* The driver's HIDAPI_DriverGunCon_Post. */
static void give_aim(struct pad *pad, SDL_Joystick *joystick)
{
    const SDL_GunCon2State *s = &((struct gun *)pad)->state;
    for (int i = 0; i < SDL_GUNCON2_AXES; i++)
        SDL_SetJoystickVirtualAxis(joystick, i, s->axes[i]);
    for (int i = 0; i < SDL_GUNCON2_BUTTONS; i++)
        SDL_SetJoystickVirtualButton(joystick, i, s->buttons >> i & 1);
    SDL_SetJoystickVirtualHat(joystick, 0, s->hat);
}

/* Hands the kernel a transfer. It fails once the gun is gone. */
static bool submit(struct gun *g, struct usbdevfs_urb *urb)
{
    return ioctl(g->fd, USBDEVFS_SUBMITURB, urb) == 0;
}

/* The driver's hid_write. The gun has no OUT endpoint, so SDL's libusb
   backend sends it SET_REPORT of an output report, without the report number
   (src/hidapi/libusb/hid.c 2140-2148). */
static bool write_mode(void *userdata, const uint8_t *data, size_t length)
{
    struct gun *g = userdata;
    const uint8_t setup[SETUP] = { 0x21, 0x09, data[0], 0x02, 0, 0, (uint8_t)(length - 1), 0 };
    memcpy(g->request, setup, SETUP);
    memcpy(g->request + SETUP, data + 1, length - 1);
    g->mode.type = USBDEVFS_URB_TYPE_CONTROL;
    g->mode.buffer = g->request;
    g->mode.buffer_length = (int)(SETUP + length - 1);
    return submit(g, &g->mode);
}

/* One look at an open gun. False when it left. The mode request is sent once
   and a failed one stays so, as in the driver. */
static bool step(struct gun *g)
{
    struct usbdevfs_urb *urb, *finished[READS];
    int count = 0;
    while (ioctl(g->fd, USBDEVFS_REAPURBNDELAY, &urb) == 0) {
        if (urb == &g->mode)
            continue;
        if (!urb->status)
            SDL_GunCon2_Decode(urb->buffer, (size_t)urb->actual_length, &g->state);
        finished[count++] = urb;
    }
    if (errno != EAGAIN)
        return false;
    for (int i = 0; i < count; i++)
        if (!submit(g, finished[i]))
            return false;
    return true;
}

/* Closing the node gives the interface back and ends every transfer. */
static void close_gun(struct gun *g)
{
    pad_detach(&g->pad);
    close(g->fd);
    free(g);
}

/* Opens the gun in the folder DEVICE. False when it is to be tried again.
   The driver reads interface 0 when its class is FF, by its first interrupt
   IN endpoint. The EMS TopGun has the gun's ID, and one with another class
   is left alone. */
static bool open_gun(const char *device)
{
    char folder[128], path[64];
    int bus = read_number(device, "busnum", 10), number = read_number(device, "devnum", 10);
    snprintf(path, sizeof path, "%.40s:%d.0", device, read_number(device, "bConfigurationValue", 10));
    int class = read_number(path, "bInterfaceClass", 16), endpoint = 0, packet = 0;
    if (class >= 0 && class != 0xFF)
        return true;
    for (int e = 0x81; e <= 0x8F && !endpoint; e++) {
        snprintf(folder, sizeof folder, "%s/ep_%02x", path, e);
        if (read_number(folder, "bmAttributes", 16) == 3) {
            endpoint = e;
            packet = read_number(folder, "wMaxPacketSize", 16);
        }
    }
    if (bus < 0 || number < 0 || packet <= 0 || packet > PACKET)
        return false;
    snprintf(folder, sizeof folder, "/dev/bus/usb/%03d/%03d", bus, number);
    int fd = open(folder, O_RDWR | O_CLOEXEC);
    if (fd < 0)
        return false;
    unsigned int interface = 0;
    struct gun *g = ioctl(fd, USBDEVFS_CLAIMINTERFACE, &interface) == 0 ? calloc(1, sizeof *g) : NULL;
    if (!g) {
        close(fd);
        return false;
    }
    g->fd = fd;
    snprintf(g->device, sizeof g->device, "%.63s", device);
    snprintf(g->pad.name, sizeof g->pad.name, "Namco GunCon 2");
    g->pad.path = keep_text(path);
    g->pad.vendor = NAMCO;
    g->pad.product = GUNCON2;
    g->pad.axes = SDL_GUNCON2_AXES;
    g->pad.buttons = SDL_GUNCON2_BUTTONS;
    g->pad.hats = 1;
    g->pad.update = give_aim;
    SDL_GunCon2_ResetState(&g->state);
    SDL_GunConSink sink = { g, write_mode };
    SDL_GunCon2_Open(&sink);
    bool reading = true;
    for (int i = 0; i < READS && reading; i++) {
        g->reads[i].type = USBDEVFS_URB_TYPE_INTERRUPT;
        g->reads[i].endpoint = (unsigned char)endpoint;
        g->reads[i].buffer = g->packets[i];
        g->reads[i].buffer_length = packet;
        reading = submit(g, &g->reads[i]);
    }
    if (!reading || !pad_attach(&g->pad)) {
        close_gun(g);
        return false;
    }
    g->next = guns;
    guns = g;
    return true;
}

static bool is_open(const char *device)
{
    for (const struct gun *g = guns; g; g = g->next)
        if (!strcmp(g->device, device))
            return true;
    return false;
}

/* Opens the guns that are there. False when one did not open. */
static bool open_guns(void)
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
        if (read_number(e->d_name, "idProduct", 16) == GUNCON2 && !is_open(e->d_name) && !open_gun(e->d_name))
            all = false;
    }
    closedir(devices);
    return all;
}

/* The first look opens the guns there now. */
void guncon_start(void)
{
    __atomic_store_n(&seen, __atomic_load_n(&usb_changes, __ATOMIC_ACQUIRE) - 1, __ATOMIC_RELAXED);
    guncon_look();
}

/* With no gun and nothing new, this is three reads of memory. */
void guncon_look(void)
{
    uint32_t changes = __atomic_load_n(&usb_changes, __ATOMIC_ACQUIRE);
    if (changes == __atomic_load_n(&seen, __ATOMIC_RELAXED) && !__atomic_load_n(&busy, __ATOMIC_RELAXED))
        return;
    SDL_LockJoysticks();
    uint64_t now = clock_now();
    if (changes != seen) {
        __atomic_store_n(&seen, changes, __ATOMIC_RELAXED);
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    for (struct gun **p = &guns; *p;) {
        struct gun *g = *p;
        if (step(g)) {
            p = &g->next;
            continue;
        }
        (*p) = g->next;
        close_gun(g);
        /* It may still be there, after an error or a reset. */
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    if (retry_until && now >= retry_at) {
        retry_at = now + RETRY;
        if (open_guns()) {
            retry_until = 0;
        } else if (now >= retry_until) {
            retry_until = 0;
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "Namco GunCon 2: a gun is connected and does not open");
        }
    }
    __atomic_store_n(&busy, guns || retry_until, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}

void guncon_stop(void)
{
    SDL_LockJoysticks();
    while (guns) {
        struct gun *g = guns;
        guns = g->next;
        close_gun(g);
    }
    retry_until = 0;
    __atomic_store_n(&busy, 0, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}
