/* What the box's reader of vendor USB devices (vendorusb.c) shares with the
   files that each know one device: ergodex.c, chmfp.c, tacx.c, trackir.c
   and p5glove.c, which says why the glove is here.

   On Windows the SDL fork reads the others through libusb, and its rule
   for each is for Windows alone (SDL_VENDORUSB_WINDOWS_ONLY in
   src/hidapi/SDL_hidapi_vendorusb.c 146-191 and 255-259 at a322fcfced), so
   SDL's Linux build reads none of them. Each file here does its driver's
   work around the fork's own protocol source, compiled unchanged, and
   vendorusb.c does libusb's. */
#ifndef VENDORUSB_H
#define VENDORUSB_H

#include "sdlbox.h"

#include <linux/usbdevice_fs.h>

#define MILLISECOND 1000000ULL

/* The longest output, an Ergodex request (SDL_hidapi_ergodex_proto.h). */
#define VENDOR_OUTPUT 16
#define VENDOR_READS 8

/* In place of an interface's number, the one that has the input endpoint. */
#define VENDOR_INTERFACE_OF_IN 0xFF

struct vendor_device;

struct vendor_driver
{
    const char *hint; /* turns the driver off, as in the fork */

    /* The fork's rule: the IDs, the interface and its endpoints. */
    uint16_t vendor, products[2];
    uint8_t interface;
    int class; /* the interface's, or -1 where no source records it */
    uint8_t in, out;           /* endpoint addresses, with out 0 for a device never written to */
    uint16_t in_size, out_size; /* their packet sizes, or 0 for any */
    int reads;                 /* reads kept out at once, VENDOR_READS at most */
    int bulk_read;             /* the bytes a read of a bulk endpoint takes, or 0 for one packet */
    int report;                /* the longest report of an interrupt endpoint, or 0 where a packet holds it */
    uint64_t read_for;         /* a read out this long ends with what it holds, or 0 to wait. With reads 1 alone */

    size_t state; /* the size of the driver's own state */

    /* The device opened. The state is zeroed. */
    void (*open)(struct vendor_device *d, uint64_t now);
    /* A read ended with LENGTH bytes, never 0. */
    void (*read)(struct vendor_device *d, const uint8_t *data, size_t length, uint64_t now);
    /* Each look, after its reads. May be NULL. */
    void (*tick)(struct vendor_device *d, uint64_t now);
    /* Writes the output due now into OUT and returns its length, or 0. It is
       asked while no output is on its way. NULL with out 0. */
    size_t (*next)(struct vendor_device *d, uint64_t now, uint8_t *out);
    /* An output ended with WRITTEN bytes taken, or -1. May be NULL. */
    void (*written)(struct vendor_device *d, int written, uint64_t now);
    /* Gives SDL's open joystick every control. */
    void (*give)(const struct vendor_device *d, SDL_Joystick *joystick);
    /* Whether a control is held. A joystick with none held is given its
       controls once. NULL gives them at each update. */
    bool (*held)(const struct vendor_device *d);
    /* The box closes a device that is still there. May be NULL. */
    void (*close)(struct vendor_device *d);
};

struct vendor_device
{
    struct pad pad; /* its first member, so a pad's pointer is its device's */
    struct vendor_device *next;
    const struct vendor_driver *driver;
    uint16_t product;
    void *state;

    /* vendorusb.c's own */
    int fd;
    char device[64]; /* its folder in /sys/bus/usb/devices */
    SDL_Joystick *at_rest;
    bool writing;
    uint64_t write_ends, read_since;
    uint8_t output[VENDOR_OUTPUT];
    struct usbdevfs_urb reads[VENDOR_READS], write;
};

extern const struct vendor_driver vendor_ergodex, vendor_chmfp, vendor_tacx, vendor_trackir, vendor_p5glove;

/* Gives SDL a joystick for the device, with no gamepad mapping, or takes it
   away again. */
void vendor_joystick(struct vendor_device *d, const char *name, int axes, int buttons);
void vendor_no_joystick(struct vendor_device *d);

/* Writes to the device and waits, for close alone. */
bool vendor_write(struct vendor_device *d, const uint8_t *data, size_t length);

uint64_t vendor_clock(void);

#endif
