/* Microsoft's wired Xbox One, Elite and Series pads, given to SDL's own Xbox
   One driver. The kernel's xpad would read them otherwise. It sends a pad's
   two main motors with both trigger motors at 0 and has no command for the
   Guide light's level or the firmware version (drivers/input/joystick/xpad.c
   1633-1649 at raspberrypi-linux c9052a6). SDL's driver has the trigger
   motors, the Elite's paddles, the light and the version
   (src/joystick/hidapi/SDL_hidapi_xboxone.c at the SDL fork's a322fcfced).

   SDL reaches a device that is not HID through libusb. On Linux it does so
   only for a list these pads are not on, unless SDL_HIDAPI_LIBUSB_WHITELIST
   is 0 (src/hidapi/SDL_hidapi_vendorusb.c 261-316). A device on that list
   goes through libusb whatever the hint says, and any other HID device stays
   with its hidraw node (src/hidapi/SDL_hidapi.c 1400-1424). The fork's newer
   GIP driver asks for these pads before the Xbox One driver does
   (SDL_hidapijoystick.c 121-126). It has no hint for the Guide light, so
   SDL_JOYSTICK_HIDAPI_GIP is 0 here. Both hints can be set in the
   environment, which SDL puts first.

   70-padforge-embedded.rules opens these pads' nodes to the box. A pad whose
   node it cannot open stays with xpad, as does every other maker's.
   libusb takes a pad from xpad as SDL opens it.

   A pad names its firmware version once, in the packet it sends until a host
   answers it (SDL_hidapi_xboxone.c 1839-1866), and xpad answers it as soon as
   the pad's event node is opened (xpad.c 1822-1836). So before SDL starts,
   each pad already plugged in is detached from xpad and reset, after which it
   announces itself again. For one that comes later,
   padforge-embedded-pads.rules keeps its nodes closed until SDL has it. A
   Series pad's Share key makes the kernel's keyboard handler open the pad as
   it appears, so its packet is still spent, and gip_version answers from the
   device descriptor. */
#include "sdlbox.h"

#include <dirent.h>
#include <fcntl.h>
#include <linux/usbdevice_fs.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>

#define MICROSOFT 0x045E
#define ELITE_SERIES_2 0x0B00
#define SERIES 0x0B12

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

/* PadForge's pads with trigger motors (XboxControllerIdentity.cs at
   the time of writing) that connect by cable. 02D1 and 02DD are the first Xbox One pad
   before and after its 2015 firmware, 02E3 the Elite and 02EA the One S. */
static bool is_pad(int vendor, int product)
{
    switch (product) {
    case 0x02D1:
    case 0x02DD:
    case 0x02E3:
    case 0x02EA:
    case ELITE_SERIES_2:
    case SERIES:
        return vendor == MICROSOFT;
    }
    return false;
}

/* Whether a program or a driver other than xpad holds the pad's first
   interface. */
static bool is_held(const char *device)
{
    char path[320], driver[256];
    snprintf(path, sizeof path, "/sys/bus/usb/devices/%s:1.0/driver", device);
    ssize_t n = readlink(path, driver, sizeof driver - 1);
    if (n < 0)
        return false;
    driver[n] = 0;
    const char *name = strrchr(driver, '/');
    return strcmp(name ? name + 1 : driver, "xpad") != 0;
}

/* Runs one of usbfs's driver requests on a pad's first interface. */
static void ask_driver(int node, int request)
{
    struct usbdevfs_ioctl on_first = { .ifno = 0, .ioctl_code = request };
    ioctl(node, USBDEVFS_IOCTL, &on_first);
}

static void announce_again(int node, const char *device)
{
    if (is_held(device))
        return;
    ask_driver(node, USBDEVFS_DISCONNECT);
    ioctl(node, USBDEVFS_RESET);
}

/* The kernel refuses this while any driver holds the interface, SDL's hold
   through usbfs among them (drivers/usb/core/devio.c 2366-2371). */
static void give_back(int node, const char *device)
{
    (void)device;
    ask_driver(node, USBDEVFS_CONNECT);
}

/* Each of these pads that the box may open. Every one has three interfaces,
   for the pad, its audio and an accessory (ControllersInfo's five dumps in
   xboxone/), where the pad the box presents has one. */
static void each_pad(void (*act)(int node, const char *device))
{
    DIR *folder = opendir("/sys/bus/usb/devices");
    if (!folder)
        return;
    for (struct dirent *entry; (entry = readdir(folder));) {
        const char *device = entry->d_name;
        if (!strchr(device, '-') || strchr(device, ':') || strlen(device) > 200)
            continue;
        if (!is_pad(read_number(device, "idVendor", 16), read_number(device, "idProduct", 16)) ||
            read_number(device, "bNumInterfaces", 10) != 3)
            continue;
        char path[64];
        snprintf(path, sizeof path, "/dev/bus/usb/%03d/%03d", read_number(device, "busnum", 10), read_number(device, "devnum", 10));
        int node = open(path, O_RDWR | O_CLOEXEC);
        if (node < 0)
            continue;
        act(node, device);
        close(node);
    }
    closedir(folder);
}

void gip_start(void)
{
    SDL_SetHint(SDL_HINT_HIDAPI_LIBUSB_WHITELIST, "0");
    SDL_SetHint(SDL_HINT_JOYSTICK_HIDAPI_GIP, "0");
    if (!SDL_GetHintBoolean(SDL_HINT_HIDAPI_LIBUSB_WHITELIST, true))
        each_pad(announce_again);
}

void gip_settle(void)
{
    each_pad(give_back);
}

/* The Elite Series 2 and the Series pad carry their firmware version in the
   device descriptor's release number. xpad picks an Elite Series 2's packet
   by it (xpad.c 2203-2227), and a Series pad gave 0x0517 there and
   announced 5.23. No source says so of
   the older pads, so they answer 0 here. */
uint16_t gip_version(SDL_Joystick *joystick)
{
    uint16_t product = SDL_GetJoystickProduct(joystick);
    if (SDL_GetJoystickVendor(joystick) != MICROSOFT || (product != ELITE_SERIES_2 && product != SERIES))
        return 0;
    return SDL_GetJoystickProductVersion(joystick);
}
