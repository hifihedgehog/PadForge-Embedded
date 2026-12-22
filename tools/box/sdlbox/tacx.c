/* The Tacx trainer head units T1904 and T1932, as the SDL fork's driver
   reads them on Windows (src/joystick/hidapi/SDL_hidapi_tacx.c at
   a322fcfced). A head unit answers only after a frame from the host, so the
   version request and then a stop frame every 100 ms go out whether or not
   its joystick is open. The joystick comes with the first data reply and
   goes 1000 ms after the last one. No resistance is ever set. */
#include "vendorusb.h"

#include "SDL_hidapi_tacx_proto.h"

static void tacx_changed(struct vendor_device *d, int changed)
{
    const SDL_TacxState *state = d->state;
    if (!(changed & SDL_TACX_CHANGED_PRESENT))
        return;
    if (state->present)
        vendor_joystick(d, SDL_Tacx_Name(SDL_Tacx_Identify(d->driver->vendor, d->product)), SDL_TACX_AXES, SDL_TACX_BUTTONS);
    else
        vendor_no_joystick(d);
}

static void tacx_open(struct vendor_device *d, uint64_t now)
{
    SDL_Tacx_Init(d->state, now);
}

static void tacx_read(struct vendor_device *d, const uint8_t *data, size_t length, uint64_t now)
{
    tacx_changed(d, SDL_Tacx_HandleReply(d->state, data, length, now));
}

static void tacx_tick(struct vendor_device *d, uint64_t now)
{
    tacx_changed(d, SDL_Tacx_Tick(d->state, now));
}

/* The driver counts a frame as sent once it is queued for SDL's rumble
   thread (SDL_hidapi_tacx.c 175-183), and this counts it as it is handed to
   the kernel. */
static size_t tacx_next(struct vendor_device *d, uint64_t now, uint8_t *out)
{
    size_t length;
    if (!SDL_Tacx_NextFrame(d->state, now, out, &length))
        return 0;
    SDL_Tacx_FrameDone(d->state, (int)length, now);
    return length;
}

static void tacx_give(const struct vendor_device *d, SDL_Joystick *joystick)
{
    SDL_TacxControls controls;
    SDL_Tacx_GetControls(&((const SDL_TacxState *)d->state)->data, &controls);
    for (int i = 0; i < SDL_TACX_AXES; i++)
        SDL_SetJoystickVirtualAxis(joystick, i, controls.axes[i]);
    for (int i = 0; i < SDL_TACX_BUTTONS; i++)
        SDL_SetJoystickVirtualButton(joystick, i, controls.buttons >> i & 1);
}

/* The rule is SDL_hidapi_vendorusb.c 171-190. A reply of 48 bytes can end
   on a full packet, which ends no bulk read, so one read is out at a time
   and it ends after 50 ms with the reply it holds. */
const struct vendor_driver vendor_tacx = {
    .hint = "SDL_JOYSTICK_HIDAPI_TACX",
    .vendor = SDL_TACX_VENDOR,
    .products = { SDL_TACX_PRODUCT_T1904, SDL_TACX_PRODUCT_T1932 },
    .interface = 0,
    .class = -1,
    .in = 0x82,
    .out = 0x02,
    .reads = 1,
    .bulk_read = SDL_TACX_READ_SIZE,
    .read_for = SDL_TACX_READ_TIMEOUT_MS * MILLISECOND,
    .state = sizeof(SDL_TacxState),
    .open = tacx_open,
    .read = tacx_read,
    .tick = tacx_tick,
    .next = tacx_next,
    .give = tacx_give,
};
