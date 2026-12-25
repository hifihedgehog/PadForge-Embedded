/* The CH Products Multi-Function Panel, as the SDL fork's driver reads it on
   Windows (src/joystick/hidapi/SDL_hidapi_chmfp.c at 7bd9f13988). Its one
   interface is of the vendor class, so the kernel's HID driver leaves it
   alone. The panel is never written to. */
#include "vendorusb.h"

#include "SDL_hidapi_chmfp_proto.h"

static void chmfp_open(struct vendor_device *d, uint64_t now)
{
    (void)now;
    SDL_CHMFP_ResetState(d->state);
    vendor_joystick(d, "CH Products Multi-Function Panel", 0, SDL_CHMFP_BUTTONS);
}

static void chmfp_read(struct vendor_device *d, const uint8_t *data, size_t length, uint64_t now)
{
    (void)now;
    SDL_CHMFP_HandleReport(d->state, data, length);
}

static void chmfp_give(const struct vendor_device *d, SDL_Joystick *joystick)
{
    for (int i = 0; i < SDL_CHMFP_BUTTONS; i++)
        SDL_SetJoystickVirtualButton(joystick, i, SDL_CHMFP_IsPressed(d->state, i));
}

static bool chmfp_held(const struct vendor_device *d)
{
    const SDL_CHMFPState *state = d->state;
    uint8_t any = 0;
    for (size_t i = 0; i < sizeof state->buttons; i++)
        any |= state->buttons[i];
    return any != 0;
}

/* The rule is SDL_hidapi_vendorusb.c 146-150. */
const struct vendor_driver vendor_chmfp = {
    .hint = "SDL_JOYSTICK_HIDAPI_CHMFP",
    .vendor = 0x068E,
    .products = { 0x00F0 },
    .interface = 0,
    .class = 0xFF,
    .in = 0x81,
    .in_size = SDL_CHMFP_REPORT_LENGTH,
    .reads = VENDOR_READS,
    .state = sizeof(SDL_CHMFPState),
    .open = chmfp_open,
    .read = chmfp_read,
    .give = chmfp_give,
    .held = chmfp_held,
};
