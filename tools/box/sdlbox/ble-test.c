/* Checks how the Bluetooth LE reader (../sdlble/pads.c) and the layer hand a
   controller's rumble to SDL, with made-up drivers in place of the SDL fork's
   two and no Bluetooth.

   In one folder: libsdlbox.so as install.sh builds it, libSDL3.so.0, and with
   S as the folder src/sdlble that payload.sh lays out

     gcc -DDRIVERS -fvisibility=hidden -shared -fPIC -I$S -I$S/winrt -I$S/include -o libsdlble.so ble-test.c $S/pads.c -L. -l:libSDL3.so.0
     gcc -o ble-test ble-test.c -L. -l:libsdlbox.so -l:libSDL3.so.0 -ldl -Wl,-rpath,'$ORIGIN'

   Then ./ble-test. */
#ifdef DRIVERS

#include "ble.h"

#include "joystick/SDL_sysjoystick.h"
#include "joystick/SDL_joystick_c.h"

/* The first two are the Switch 2 driver's and the third the generic one's.
   The Switch 2 driver opens a pad whose link broke during the setup without
   rumble, and finds it when the link is back. */
static struct made_up
{
    const char *name;
    bool capable;
    SDL_Joystick *joystick;
    int rumbles;
} pads[] = { { "Late", false, NULL, 0 }, { "Never", false, NULL, 0 }, { "Always", true, NULL, 0 } };

EXPORT void find_rumble(void)
{
    SDL_LockJoysticks();
    pads[0].capable = true;
    if (pads[0].joystick)
        SDL_SetBooleanProperty(SDL_GetJoystickProperties(pads[0].joystick), SDL_PROP_JOYSTICK_CAP_RUMBLE_BOOLEAN, true);
    SDL_UnlockJoysticks();
}

EXPORT int rumbles(int pad)
{
    return pads[pad].rumbles;
}

static struct made_up *pad_of(const char *name)
{
    struct made_up *pad = pads;
    while (SDL_strcmp(pad->name, name))
        pad++;
    return pad;
}

static void add(SDL_JoystickDriver *driver, int pad)
{
    SDL_JoystickDevice *device = SDL_CreateJoystickDevice(driver, 0);
    device->name = SDL_strdup(pads[pad].name);
    device->guid = SDL_CreateJoystickGUID(SDL_HARDWARE_BUS_BLUETOOTH, 0x057E, (Uint16)(0x9000 + pad), 0, NULL, device->name, 'h', 0);
    SDL_AddJoystickDevice(device);
}

static bool init_switch2(void)
{
    add(&SDL_BLE_JoystickDriver, 0);
    add(&SDL_BLE_JoystickDriver, 1);
    return true;
}

static bool init_generic(void)
{
    add(&SDL_BLEGATT_JoystickDriver, 2);
    return true;
}

static bool open_pad(SDL_Joystick *joystick, SDL_JoystickDevice *device)
{
    struct made_up *pad = pad_of(device->name);
    pad->joystick = joystick;
    joystick->naxes = 6;
    joystick->nbuttons = 8;
    if (pad->capable)
        SDL_SetBooleanProperty(SDL_GetJoystickProperties(joystick), SDL_PROP_JOYSTICK_CAP_RUMBLE_BOOLEAN, true);
    return true;
}

static bool rumble(SDL_Joystick *joystick, Uint16 low, Uint16 high)
{
    struct made_up *pad = pad_of(joystick->name);
    if (!pad->capable)
        return SDL_Unsupported();
    pad->rumbles += low || high;
    return true;
}

static bool effect(SDL_Joystick *joystick, const void *data, int size)
{
    (void)joystick, (void)data, (void)size;
    return SDL_Unsupported();
}

static void nothing(void) {}
static void nothing_for(SDL_Joystick *joystick) { (void)joystick; }
static void close_pad(SDL_Joystick *joystick) { pad_of(joystick->name)->joystick = NULL; }

SDL_JoystickDriver SDL_BLE_JoystickDriver = { .Init = init_switch2, .DetectDevices = nothing, .Open = open_pad, .Rumble = rumble,
                                              .SendEffect = effect, .Update = nothing_for, .Close = close_pad, .Quit = nothing };
SDL_JoystickDriver SDL_BLEGATT_JoystickDriver = { .Init = init_generic, .DetectDevices = nothing, .Open = open_pad, .Rumble = rumble,
                                                  .SendEffect = effect, .Update = nothing_for, .Close = close_pad, .Quit = nothing };

#else

#include "sdlbox.h"

#include <dlfcn.h>
#include <stdio.h>
#include <string.h>

bool SDL_Init(uint32_t flags);
void SDL_Quit(void);
void SDL_UpdateJoysticks(void);
SDL_JoystickID *SDL_GetJoysticks(int *count);
const char *SDL_GetJoystickNameForID(SDL_JoystickID id);
SDL_Joystick *SDL_OpenJoystick(SDL_JoystickID id);
void SDL_CloseJoystick(SDL_Joystick *joystick);
SDL_PropertiesID SDL_GetJoystickProperties(SDL_Joystick *joystick);
bool SDL_GetBooleanProperty(SDL_PropertiesID props, const char *name, bool default_value);
bool SDL_RumbleJoystick(SDL_Joystick *joystick, uint16_t low, uint16_t high, uint32_t milliseconds);

static int passed, failed;

static void check(bool ok, const char *what)
{
    if (ok)
        passed++;
    else {
        failed++;
        printf("FAILED: %s\n", what);
    }
}

static SDL_Joystick *open_named(const char *name)
{
    int n = 0;
    SDL_JoystickID found = 0, *all = SDL_GetJoysticks(&n);
    for (int i = 0; i < n && !found; i++)
        if (!strcmp(SDL_GetJoystickNameForID(all[i]), name))
            found = all[i];
    SDL_free(all);
    return found ? SDL_OpenJoystick(found) : NULL;
}

static bool says_rumble(SDL_Joystick *joystick)
{
    return SDL_GetBooleanProperty(SDL_GetJoystickProperties(joystick), SDL_PROP_JOYSTICK_CAP_RUMBLE_BOOLEAN, false);
}

int main(void)
{
    check(SDL_Init(0x00000200u), "SDL_Init");
    void *reader = dlopen("libsdlble.so", RTLD_NOW | RTLD_NOLOAD);
    if (!reader)
        reader = dlopen("./libsdlble.so", RTLD_NOW);
    void (*find_rumble)(void) = dlsym(reader, "find_rumble");
    int (*rumbles)(int) = dlsym(reader, "rumbles");
    SDL_Joystick *late = open_named("Late"), *never = open_named("Never"), *always = open_named("Always");
    check(late && never && always && find_rumble && rumbles, "three controllers");
    if (failed)
        return 1;
    SDL_UpdateJoysticks();

    check(says_rumble(always) && SDL_RumbleJoystick(always, 0x4000, 0x4000, 100) && rumbles(2) == 1,
          "a controller with rumble says so and gets it");
    check(!says_rumble(never) && !SDL_RumbleJoystick(never, 0x4000, 0x4000, 100), "one without says so");
    check(!says_rumble(late) && !SDL_RumbleJoystick(late, 0x4000, 0x4000, 100), "so does one that has not found its rumble");
    find_rumble();
    check(says_rumble(late), "it says so once it has");
    check(SDL_RumbleJoystick(late, 0x4000, 0x4000, 100) && rumbles(0) == 1, "and gets it");
    check(!says_rumble(never), "the other one still has none");
    SDL_CloseJoystick(late);
    late = open_named("Late");
    check(says_rumble(late), "it keeps it when it is opened again");
    SDL_CloseJoystick(late);
    SDL_CloseJoystick(never);
    SDL_CloseJoystick(always);
    SDL_Quit();
    printf("%d passed, %d failed\n", passed, failed);
    return failed != 0;
}

#endif
