/* The NaturalPoint TrackIR 2 and TrackIR 3 head trackers, as the SDL fork's
   driver reads them on Windows (src/joystick/hidapi/SDL_hidapi_trackir.c at
   a322fcfced). The camera starts on a timed list of commands and stops on
   another, which turns its infrared lights off. Both are in the protocol
   source, whose clock counts milliseconds. */
#include "vendorusb.h"

#include "SDL_hidapi_trackir_proto.h"

#include <time.h>

_Static_assert(SDL_TRACKIR_COMMAND_MAX <= VENDOR_OUTPUT, "a command fits an output");

static void trackir_open(struct vendor_device *d, uint64_t now)
{
    SDL_TrackIRModel model = SDL_TrackIR_Identify(d->driver->vendor, d->product);
    SDL_TrackIR_Init(d->state, model, now / MILLISECOND);
    vendor_joystick(d, SDL_TrackIR_Name(model), SDL_TRACKIR_AXES, SDL_TRACKIR_BUTTONS);
}

static void trackir_read(struct vendor_device *d, const uint8_t *data, size_t length, uint64_t now)
{
    SDL_TrackIR_Feed(d->state, data, length, now / MILLISECOND);
}

static size_t trackir_next(struct vendor_device *d, uint64_t now, uint8_t *out)
{
    SDL_TrackIRCommand command;
    if (!SDL_TrackIR_NextCommand(d->state, now / MILLISECOND, &command))
        return 0;
    for (size_t i = 0; i < command.length; i++)
        out[i] = command.data[i];
    return command.length;
}

static void trackir_written(struct vendor_device *d, int written, uint64_t now)
{
    SDL_TrackIR_CommandDone(d->state, written == d->write.buffer_length, now / MILLISECOND);
}

static void trackir_give(const struct vendor_device *d, SDL_Joystick *joystick)
{
    const SDL_TrackIRState *state = d->state;
    for (int i = 0; i < SDL_TRACKIR_AXES; i++)
        SDL_SetJoystickVirtualAxis(joystick, i, state->axes[i]);
    SDL_SetJoystickVirtualButton(joystick, 0, state->in_view);
}

/* Waits out the stop commands' delays, 401 ms on the TrackIR 2 and 109 ms on
   the TrackIR 3, as the driver does when it lets a camera go
   (SDL_hidapi_trackir.c 205-229). */
static void trackir_close(struct vendor_device *d)
{
    SDL_TrackIRCommand command;
    uint64_t due;
    SDL_TrackIR_BeginClose(d->state, vendor_clock() / MILLISECOND);
    for (;;) {
        while (SDL_TrackIR_NextCommand(d->state, vendor_clock() / MILLISECOND, &command)) {
            bool written = vendor_write(d, command.data, command.length);
            SDL_TrackIR_CommandDone(d->state, written, vendor_clock() / MILLISECOND);
        }
        if (SDL_TrackIR_IsClosed(d->state) || !SDL_TrackIR_GetDeadline(d->state, &due))
            break;
        uint64_t now = vendor_clock() / MILLISECOND;
        if (due > now) {
            struct timespec wait = { (time_t)((due - now) / 1000), (long)((due - now) % 1000 * MILLISECOND) };
            nanosleep(&wait, NULL);
        }
    }
}

/* The rule is SDL_hidapi_vendorusb.c 159-169. A read of a bulk endpoint
   takes 16384 bytes, so it holds every packet up to the camera's next short
   one, which the protocol source counts on. */
const struct vendor_driver vendor_trackir = {
    .hint = "SDL_JOYSTICK_HIDAPI_TRACKIR",
    .vendor = SDL_TRACKIR_VENDOR,
    .products = { SDL_TRACKIR2_PRODUCT, SDL_TRACKIR3_PRODUCT },
    .interface = 0,
    .class = -1,
    .in = 0x82,
    .out = 0x02,
    .reads = 4,
    .bulk_read = SDL_TRACKIR_READ_SIZE,
    .state = sizeof(SDL_TrackIRState),
    .open = trackir_open,
    .read = trackir_read,
    .next = trackir_next,
    .written = trackir_written,
    .give = trackir_give,
    .close = trackir_close,
};
