/* The Ergodex DX1's pad, interface 1, as the SDL fork's driver reads it on
   Windows (src/joystick/hidapi/SDL_hidapi_ergodex.c at a322fcfced). Its
   keyboard, interface 0, stays with the system. The pad forgets its keys at
   power-off, so each connection programs them again, one output at a time
   and 10 ms apart, which the protocol source times.

   The driver also gives SDL the serial the pad answers with. SDL has no call
   that sets a virtual joystick's, so here two pads are told apart by their
   USB port alone. */
#include "vendorusb.h"

#include "SDL_hidapi_ergodex_proto.h"

static void ergodex_open(struct vendor_device *d, uint64_t now)
{
    SDL_Ergodex_Init(d->state, now);
    vendor_joystick(d, "Ergodex DX1", 0, SDL_ERGODEX_BUTTONS);
}

static void ergodex_read(struct vendor_device *d, const uint8_t *data, size_t length, uint64_t now)
{
    (void)now;
    SDL_Ergodex_HandlePacket(d->state, data, length);
}

static size_t ergodex_next(struct vendor_device *d, uint64_t now, uint8_t *out)
{
    return SDL_Ergodex_NextOutput(d->state, now, out) ? SDL_ERGODEX_PACKET_LENGTH : 0;
}

static void ergodex_written(struct vendor_device *d, int written, uint64_t now)
{
    SDL_Ergodex_OutputDone(d->state, written, now);
}

static void ergodex_give(const struct vendor_device *d, SDL_Joystick *joystick)
{
    const SDL_ErgodexState *state = d->state;
    for (int i = 0; i < SDL_ERGODEX_BUTTONS; i++)
        SDL_SetJoystickVirtualButton(joystick, i, state->buttons >> i & 1);
}

static bool ergodex_held(const struct vendor_device *d)
{
    return ((const SDL_ErgodexState *)d->state)->buttons != 0;
}

/* The rule is SDL_hidapi_vendorusb.c 152-157. */
const struct vendor_driver vendor_ergodex = {
    .hint = "SDL_JOYSTICK_HIDAPI_ERGODEX",
    .vendor = 0x1603,
    .products = { 0x0002 },
    .interface = 1,
    .class = 0xFF,
    .in = 0x82,
    .out = 0x02,
    .in_size = SDL_ERGODEX_PACKET_LENGTH,
    .out_size = SDL_ERGODEX_PACKET_LENGTH,
    .reads = VENDOR_READS,
    .state = sizeof(SDL_ErgodexState),
    .open = ergodex_open,
    .read = ergodex_read,
    .next = ergodex_next,
    .written = ergodex_written,
    .give = ergodex_give,
    .held = ergodex_held,
};
