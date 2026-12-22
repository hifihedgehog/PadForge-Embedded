/* The P5 Glove, 0D7F:0100, as the SDL fork's driver reads it on Windows
   (src/joystick/hidapi/SDL_hidapi_p5glove.c at a322fcfced): the bends of
   five fingers as axes, and four buttons. The glove is never written to, so
   its mouse mode and its settings stay as they are.

   The glove is a HID device that Linux leaves to other programs
   (hid_ignore_list, drivers/hid/hid-quirks.c 806 at raspberrypi-linux
   c9052a6), so neither its own reports nor its mouse get an input node or a
   hidraw node. Once its USB node is open to the box, SDL would read it
   through libusb, which gip.c opens to every HID device. libusb gives no
   usage (src/hidapi/libusb/hid.c 1326-1349) and SDL's driver goes by the
   IDs alone, so the glove's mouse would be a second glove. SDL also takes
   one packet for a whole report there (hid.c 1506-1535). So sdlbox.c turns
   that driver off, and this file does its work around the same protocol
   source.

   No source records which of the glove's two interfaces has its own reports,
   or the size of their packets. The reports are 24 bytes long and come on
   endpoint 0x81 (libp5glove 039ee24, src/p5glove.c 644 and
   src/usb_hid_libusb.c 112), and the glove's descriptors give the rest. */
#include "vendorusb.h"

#include <string.h>

#include "SDL_hidapi_p5glove_proto.h"

struct glove
{
    SDL_P5GloveState now;
    bool reported; /* a report has come */
    uint8_t report[SDL_P5GLOVE_REPORT_LENGTH];
    size_t length; /* how much of it is here */
};

static void glove_open(struct vendor_device *d, uint64_t now)
{
    (void)now;
    vendor_joystick(d, "P5 Glove", SDL_P5GLOVE_FINGERS, SDL_P5GLOVE_BUTTONS);
}

/* A read holds one packet, and a report can take more than one. The glove's
   three reports are of one length and begin with their ID, 1, 3 or 8
   (libp5glove, doc/usb-dump.txt 41). A packet that begins with anything else
   is the rest of a report whose start an earlier reader took. */
static void glove_read(struct vendor_device *d, const uint8_t *data, size_t length, uint64_t now)
{
    struct glove *glove = d->state;
    (void)now;
    if (!glove->length && data[0] != 1 && data[0] != 3 && data[0] != 8)
        return;
    if (length > sizeof glove->report - glove->length) {
        glove->length = 0;
        return;
    }
    memcpy(glove->report + glove->length, data, length);
    glove->length += length;
    if (glove->length < sizeof glove->report)
        return;
    glove->length = 0;
    if (SDL_P5Glove_DecodeReport(glove->report, sizeof glove->report, &glove->now))
        glove->reported = true;
}

/* An axis is in the middle until the first report, as SDL has it on
   Windows. */
static void glove_give(const struct vendor_device *d, SDL_Joystick *joystick)
{
    const struct glove *glove = d->state;
    if (!glove->reported)
        return;
    for (int i = 0; i < SDL_P5GLOVE_FINGERS; i++)
        SDL_SetJoystickVirtualAxis(joystick, i, SDL_P5Glove_FingerAxis(glove->now.fingers[i]));
    for (int i = 0; i < SDL_P5GLOVE_BUTTONS; i++)
        SDL_SetJoystickVirtualButton(joystick, i, glove->now.buttons >> i & 1);
}

const struct vendor_driver vendor_p5glove = {
    .hint = SDL_HINT_JOYSTICK_HIDAPI, /* its own is the one that is off */
    .vendor = 0x0D7F,
    .products = { 0x0100 },
    .interface = VENDOR_INTERFACE_OF_IN,
    .class = 3,
    .in = 0x81,
    .reads = VENDOR_READS,
    .state = sizeof(struct glove),
    .open = glove_open,
    .read = glove_read,
    .give = glove_give,
};
