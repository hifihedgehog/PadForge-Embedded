/* Force feedback of the serial I-Force wheels and joysticks. The SDL fork's
   I-Force driver beside this file runs unchanged, and this file does what
   SDL's haptic core does around it (src/haptic/SDL_haptic.c and
   src/haptic/hidapi/SDL_hidapihaptic.c at 7bd9f13988). libSDL3 keeps that
   driver for the joysticks of its own HIDAPI and serial drivers, and a serial
   controller of the box is a virtual joystick there.

   sdlbox.c sends PadForge's haptic calls for such a controller here, and it
   holds SDL's joystick lock around each. Three settings of SDL's core are left
   out: the list of devices with a set number of axes goes by USB IDs, which a
   serial controller lacks, and nothing on the box sets SDL_HAPTIC_GAIN_MAX or
   SDL2_COMPAT. */
#include "SDL_internal.h"

#include "SDL_hidapihaptic_c.h"

#define EXPORT __attribute__((visibility("default")))

/* The open ones, under SDL's joystick lock */
static SDL_Haptic *haptics;

static SDL_HIDAPI_HapticDevice *device_of(SDL_Haptic *haptic)
{
    return (SDL_HIDAPI_HapticDevice *)haptic->hwdata;
}

EXPORT bool serialhaptic_owns(const SDL_Haptic *haptic)
{
    const SDL_Haptic *h = haptics;
    while (h && h != haptic)
        h = h->next;
    return h != NULL;
}

static void free_haptic(SDL_Haptic *haptic)
{
    SDL_free(device_of(haptic)->ctx);
    SDL_free(haptic->hwdata);
    SDL_free(haptic->effects);
    SDL_free(haptic);
}

/* SDL_haptic.c 340-456 and SDL_hidapihaptic.c 114-218 */
EXPORT SDL_Haptic *serialhaptic_open(SDL_Joystick *joystick)
{
    SDL_HIDAPI_HapticDriver *driver = &SDL_HIDAPI_HapticDriverIForce;
    if (SDL_IsGamepad(SDL_GetJoystickID(joystick)) || !driver->JoystickSupported(joystick)) {
        SDL_SetError("Haptic: Joystick isn't a haptic device.");
        return NULL;
    }
    for (SDL_Haptic *h = haptics; h; h = h->next)
        if (device_of(h)->joystick == joystick) {
            h->ref_count++;
            return h;
        }

    SDL_Haptic *haptic = SDL_calloc(1, sizeof *haptic);
    SDL_HIDAPI_HapticDevice *device = SDL_calloc(1, sizeof *device);
    if (!haptic || !device || !(device->ctx = driver->Open(joystick))) {
        SDL_free(device);
        SDL_free(haptic);
        return NULL;
    }
    device->haptic = haptic;
    device->joystick = joystick;
    device->driver = driver;
    haptic->hwdata = (struct haptic_hwdata *)device;
    haptic->instance_id = 255;
    haptic->rumble_id = -1;
    haptic->neffects = driver->NumEffects(device);
    haptic->nplaying = driver->NumEffectsPlaying(device);
    haptic->supported = driver->GetFeatures(device);
    haptic->naxes = driver->NumAxes(device);
    haptic->effects = SDL_calloc((size_t)haptic->neffects, sizeof *haptic->effects);
    /* A reference of its own keeps the joystick until the close */
    if (!haptic->effects || !SDL_OpenJoystick(SDL_GetJoystickID(joystick))) {
        driver->Close(device);
        free_haptic(haptic);
        return NULL;
    }
    haptic->ref_count = 1;
    haptic->next = haptics;
    haptics = haptic;
    if (haptic->supported & SDL_HAPTIC_GAIN)
        driver->SetGain(device, 100);
    if (haptic->supported & SDL_HAPTIC_AUTOCENTER)
        driver->SetAutocenter(device, 0);
    return haptic;
}

/* SDL_haptic.c 458-508 and SDL_hidapihaptic.c 220-255. True while a haptic
   device is still open. */
EXPORT bool serialhaptic_close(SDL_Haptic *haptic)
{
    if (--haptic->ref_count > 0)
        return true;
    device_of(haptic)->driver->Close(device_of(haptic));
    SDL_CloseJoystick(device_of(haptic)->joystick);
    SDL_Haptic **link = &haptics;
    while (link[0] != haptic)
        link = &link[0]->next;
    link[0] = haptic->next;
    free_haptic(haptic);
    return haptics != NULL;
}

/* SDL_haptic.c 519-533 */
EXPORT void serialhaptic_quit(void)
{
    while (haptics)
        serialhaptic_close(haptics);
}

EXPORT Uint32 serialhaptic_features(SDL_Haptic *haptic)
{
    return haptic->supported;
}

EXPORT int serialhaptic_axes(SDL_Haptic *haptic)
{
    return haptic->naxes;
}

/* SDL_haptic.c 577-600 and SDL_hidapihaptic.c 266-274 */
EXPORT SDL_HapticEffectID serialhaptic_create(SDL_Haptic *haptic, const SDL_HapticEffect *effect)
{
    if (!effect) {
        SDL_InvalidParamError("effect");
        return -1;
    }
    if (!(haptic->supported & effect->type)) {
        SDL_SetError("Haptic: Effect not supported by haptic device.");
        return -1;
    }
    SDL_HapticEffectID id = device_of(haptic)->driver->CreateEffect(device_of(haptic), effect);
    if (id >= 0)
        haptic->effects[id].effect = effect[0];
    return id;
}

/* SDL_haptic.c 619-650 */
EXPORT bool serialhaptic_update(SDL_Haptic *haptic, SDL_HapticEffectID id, const SDL_HapticEffect *data)
{
    if (id < 0 || id >= haptic->neffects)
        return SDL_SetError("Haptic: Invalid effect identifier.");
    if (!data)
        return SDL_InvalidParamError("data");
    if (data->type != haptic->effects[id].effect.type)
        return SDL_SetError("Haptic: Updating effect type is illegal.");
    return device_of(haptic)->driver->UpdateEffect(device_of(haptic), id, data);
}

EXPORT bool serialhaptic_run(SDL_Haptic *haptic, SDL_HapticEffectID id, Uint32 iterations)
{
    return device_of(haptic)->driver->RunEffect(device_of(haptic), id, iterations);
}

EXPORT bool serialhaptic_stop(SDL_Haptic *haptic, SDL_HapticEffectID id)
{
    return device_of(haptic)->driver->StopEffect(device_of(haptic), id);
}

EXPORT void serialhaptic_destroy(SDL_Haptic *haptic, SDL_HapticEffectID id)
{
    device_of(haptic)->driver->DestroyEffect(device_of(haptic), id);
}

/* SDL_haptic.c 751-791 */
EXPORT bool serialhaptic_gain(SDL_Haptic *haptic, int gain)
{
    if (gain < 0 || gain > 100)
        return SDL_SetError("Haptic: Gain must be between 0 and 100.");
    return device_of(haptic)->driver->SetGain(device_of(haptic), gain);
}
