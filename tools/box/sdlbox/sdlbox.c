/* The box's layer between PadForge and SDL. The box loads it under SDL's
   name (model/BoxCore.cs, Resolve), so PadForge's calls into SDL3 reach SDL
   through it. It needs libSDL3.so.0, and every call it does not define is
   SDL's own: dlsym on a library dlopen loaded searches that library, then
   the libraries it needs, breadth first (dlsym(3)). A call it does define
   passes on to SDL's, which sdl_call finds.

   SDL_Init, SDL_Quit, SDL_UpdateJoysticks and SDL_PumpEvents run the
   layer's readers beside SDL (sdlbox.h). SDL_GetJoystickPath,
   SDL_GetJoystickPathForID, SDL_GetJoystickSerial and
   SDL_GetGamepadPowerInfo answer for a reader's pad, since SDL's virtual
   joystick has no path, serial or battery. SDL_Init and SDL_Quit also hand
   Microsoft's wired Xbox pads to SDL's own driver and back, and
   SDL_GetJoystickFirmwareVersion fills in a version that driver did not see
   (gip.c).

   SDL_GetHapticFeatures leaves out SDL_HAPTIC_LEFTRIGHT for a device that
   lists SDL_HAPTIC_CONSTANT. Linux adds rumble to any device that lists
   periodic effects (drivers/input/ff-core.c 326-328 at rpi-6.18.y c9052a6),
   SDL's Linux haptic code lists that rumble as left-right
   (src/haptic/linux/SDL_syshaptic.c 114 at the SDL fork's a322fcfced), and
   PadForge closes the haptic device of a controller that has SDL's rumble
   and left-right, as a gamepad's (PadForge.Engine/Common/SdlDeviceWrapper.cs
   1080-1089 at bb59658c8). Only force feedback drivers list constant force,
   so a wheel or a joystick keeps its haptic device and PadForge picks its
   effects from sine or constant force, as on Windows, where SDL lists
   left-right for no device.

   SDL_GetJoystickProperties says that a Thrustmaster or Fanatec wheel
   rumbles, for the wheels PadForge drives with reports of its own
   (own_wheel). On Windows the wheel's driver reports force feedback, and
   SDL then says rumble (src/joystick/windows/SDL_dinputjoystick.c
   1180-1181). On the box hid-generic reads these wheels and reports none,
   and SDL's Linux code says rumble only for a device that lists FF_RUMBLE
   or FF_SINE (src/joystick/linux/SDL_sysjoystick.c 1451-1459 and
   1622-1624). PadForge gives a device its force feedback state only where
   SDL says rumble or opens a haptic device (PadForge.Engine/Data/
   UserDevice.cs 1116-1120), and its Thrustmaster and Fanatec writers run
   behind that state (InputManager.Step2.UpdateInputStates.cs 959-978).

   PadForge and SDL do not change. */
#define _GNU_SOURCE
#include "sdlbox.h"

#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* include/SDL3/SDL_haptic.h 192 and 317, and SDL_init.h 82-84, at
   a322fcfced. */
#define SDL_HAPTIC_CONSTANT (1u << 0)
#define SDL_HAPTIC_LEFTRIGHT (1u << 11)
#define SDL_INIT_JOYSTICK 0x00000200u
#define SDL_INIT_GAMEPAD 0x00002000u

typedef struct SDL_Haptic SDL_Haptic;
typedef struct SDL_Gamepad SDL_Gamepad;

_Static_assert(sizeof(SDL_VirtualJoystickDesc) == 136, "SDL_VirtualJoystickDesc is 136 bytes (SDL_joystick.h 516-518)");

/* SDL's own function NAME, in the SDL library this one needs. Each caller
   keeps the answer, and two threads that find it at once keep the same. */
static void *sdl_call(const char *name)
{
    void *sdl = dlopen("libSDL3.so.0", RTLD_NOW | RTLD_NOLOAD);
    return sdl ? dlsym(sdl, name) : NULL;
}

/* The same, found once and kept in KEPT. PadForge updates the joysticks on one
   thread and pumps the events on another (InputManager.cs 1597-1614 and
   2391), so KEPT is read and written whole. */
static void *kept_call(void **kept, const char *name)
{
    void *call = __atomic_load_n(kept, __ATOMIC_ACQUIRE);
    if (!call) {
        call = sdl_call(name);
        __atomic_store_n(kept, call, __ATOMIC_RELEASE);
    }
    return call;
}

void *open_beside(const char *name)
{
    Dl_info here;
    char path[4096];
    if (!dladdr((void *)sdl_call, &here) || !here.dli_fname)
        return NULL;
    const char *slash = strrchr(here.dli_fname, '/');
    int folder = slash ? (int)(slash - here.dli_fname + 1) : 0;
    if ((size_t)snprintf(path, sizeof path, "%.*s%s", folder, here.dli_fname, name) >= sizeof path)
        return NULL;
    return dlopen(path, RTLD_NOW);
}

const char *keep_text(const char *text)
{
    static struct kept
    {
        struct kept *next;
        char text[];
    } *all;
    for (struct kept *k = all; k; k = k->next)
        if (!strcmp(k->text, text))
            return k->text;
    size_t size = strlen(text) + 1;
    struct kept *k = malloc(sizeof *k + size);
    if (!k)
        return NULL;
    memcpy(k->text, text, size);
    k->next = all;
    all = k;
    return k->text;
}

/* The pads SDL has a joystick for, under SDL's joystick lock. */
static struct pad *pads;

static void update_pad(void *userdata)
{
    struct pad *pad = userdata;
    SDL_Joystick *joystick = pad->id ? SDL_GetJoystickFromID(pad->id) : NULL;
    if (joystick)
        pad->update(pad, joystick);
}

/* The GUID SDL gives a virtual joystick (SDL_virtualjoystick.c 324 and
   SDL_joystick.c 4068-4110): bus FF, the name's CRC, the ids, version 0,
   'v' and the type. With CRC 0 it is the GUID of a mapping row that matches
   the ids under any name. */
static SDL_GUID pad_guid(const struct pad *pad, uint16_t crc)
{
    SDL_GUID guid = { { 0xFF, 0x00, (uint8_t)crc, (uint8_t)(crc >> 8), (uint8_t)pad->vendor,
                        (uint8_t)(pad->vendor >> 8), 0, 0, (uint8_t)pad->product, (uint8_t)(pad->product >> 8), 0, 0,
                        0, 0, 'v', (uint8_t)pad->type } };
    return guid;
}

/* SDL asks for a joystick's gamepad mapping as it is added and keeps the
   answer (SDL_gamepad.c 3625-3652), so the reader's mapping goes in first.
   A row SDL already holds for the pad stays: it is one the user made in
   PadForge. */
static void add_mapping(const struct pad *pad)
{
    if (!pad->mapping[0])
        return;
    char *known = SDL_GetGamepadMappingForGUID(pad_guid(pad, SDL_crc16(0, pad->name, strlen(pad->name))));
    if (known) {
        SDL_free(known);
        return;
    }
    char row[33 + 2 + sizeof pad->mapping];
    SDL_GUID guid = pad_guid(pad, 0);
    for (int i = 0; i < 16; i++)
        snprintf(row + 2 * i, 3, "%02x", guid.data[i]);
    snprintf(row + 32, sizeof row - 32, ",*,%s", pad->mapping);
    SDL_AddGamepadMapping(row);
}

bool pad_attach(struct pad *pad)
{
    add_mapping(pad);
    SDL_VirtualJoystickDesc desc;
    memset(&desc, 0, sizeof desc);
    desc.version = sizeof desc;
    desc.type = pad->type;
    desc.vendor_id = pad->vendor;
    desc.product_id = pad->product;
    desc.naxes = pad->axes;
    desc.nbuttons = pad->buttons;
    desc.nhats = pad->hats;
    desc.nsensors = pad->sensors;
    desc.sensors = pad->sensor_list;
    desc.name = pad->name;
    desc.userdata = pad;
    desc.Update = update_pad;
    pad->id = SDL_AttachVirtualJoystick(&desc);
    if (!pad->id)
        return false;
    pad->next = pads;
    pads = pad;
    return true;
}

void pad_detach(struct pad *pad)
{
    if (!pad->id)
        return;
    SDL_DetachVirtualJoystick(pad->id);
    pad->id = 0;
    for (struct pad **p = &pads; *p; p = &(*p)->next)
        if (*p == pad) {
            (*p) = pad->next;
            break;
        }
}

static const char *pad_path(SDL_JoystickID id)
{
    const char *path = NULL;
    if (!id)
        return NULL;
    SDL_LockJoysticks();
    for (struct pad *p = pads; p && !path; p = p->next)
        if (p->id == id)
            path = p->path;
    if (!path)
        path = serial_path(id);
    if (!path)
        path = ble_path(id);
    SDL_UnlockJoysticks();
    return path;
}

/* 1 from the end of SDL_Init to SDL_Quit. */
static int running;

EXPORT bool SDL_Init(uint32_t flags)
{
    static void *kept;
    bool (*real)(uint32_t) = kept_call(&kept, "SDL_Init");
    if (!real)
        return false;
    /* guncon.c reads the GunCon 2 and p5glove.c the P5 glove, and each says
       why. */
    SDL_SetHintWithPriority(SDL_HINT_JOYSTICK_HIDAPI_GUNCON, "0", SDL_HINT_OVERRIDE);
    SDL_SetHintWithPriority(SDL_HINT_JOYSTICK_HIDAPI_P5GLOVE, "0", SDL_HINT_OVERRIDE);
    bool first = (flags & (SDL_INIT_JOYSTICK | SDL_INIT_GAMEPAD)) && !__atomic_load_n(&running, __ATOMIC_ACQUIRE);
    if (first)
        gip_start();
    bool started = real(flags);
    if (first)
        gip_settle();
    if (started && first) {
        riftdk1_start();
        icade_start();
        usio_start();
        vendorusb_start();
        djinet_start();
        djirc_start();
        serial_start();
        konami_start();
        guncon_start();
        ble_start();
        __atomic_store_n(&running, 1, __ATOMIC_RELEASE);
    }
    return started;
}

EXPORT void SDL_Quit(void)
{
    static void *kept;
    void (*real)(void) = kept_call(&kept, "SDL_Quit");
    bool ran = __atomic_exchange_n(&running, 0, __ATOMIC_ACQ_REL);
    if (ran) {
        riftdk1_stop();
        icade_stop();
        usio_stop();
        vendorusb_stop();
        djinet_stop();
        djirc_stop();
        serial_stop();
        konami_stop();
        guncon_stop();
        ble_stop();
    }
    if (real)
        real();
    if (ran)
        gip_settle();
}

static void look(void)
{
    if (__atomic_load_n(&running, __ATOMIC_ACQUIRE)) {
        riftdk1_look();
        icade_look();
        usio_look();
        vendorusb_look();
        djinet_look();
        djirc_look();
        serial_look();
        konami_look();
        guncon_look();
        ble_look();
    }
}

EXPORT void SDL_UpdateJoysticks(void)
{
    static void *kept;
    void (*real)(void) = kept_call(&kept, "SDL_UpdateJoysticks");
    look();
    if (real)
        real();
}

EXPORT void SDL_PumpEvents(void)
{
    static void *kept;
    void (*real)(void) = kept_call(&kept, "SDL_PumpEvents");
    look();
    if (real)
        real();
}

/* SDL_SetHint (SDL_hints.c 253 at a322fcfced). PadForge gives SDL a list of
   joysticks to leave alone, the pads it reads itself and hands SDL as virtual
   joysticks (InputManager.cs 75-90 and 1106). A DualShock 3 is such a pad and
   not in the list, since its driver on a PC is WinUSB and SDL finds no
   joystick there. Here hid-sony makes one, which would be a second row for
   the same pad, so its ids join the list. */
EXPORT bool SDL_SetHint(const char *name, const char *value)
{
    static void *kept;
    bool (*real)(const char *, const char *) = kept_call(&kept, "SDL_SetHint");
    char list[512];
    if (!real)
        return false;
    if (name && value && !strcmp(name, "SDL_JOYSTICK_BLACKLIST_DEVICES")
        && (size_t)snprintf(list, sizeof list, "%s%s0x054c/0x0268", value, value[0] ? "," : "") < sizeof list)
        value = list;
    return real(name, value);
}

/* SDL_joystick.h 128, 787 and 969, and SDL_hints.h 4068 */
#define SDL_JOYSTICK_TYPE_WHEEL 2
int SDL_GetJoystickType(SDL_Joystick *joystick);
SDL_PropertiesID SDL_GetJoystickProperties(SDL_Joystick *joystick);
#define SDL_HINT_JOYSTICK_HAPTIC_AXES "SDL_JOYSTICK_HAPTIC_AXES"

/* SDL_OpenHapticFromJoystick (SDL_haptic.h 1112): SDL's own, once a wheel is
   in SDL's list of devices with a set number of force axes, with one
   (SDL_hints.h 4048-4068). SDL reads the list as the device opens
   (src/haptic/SDL_haptic.c 424-433) and takes the first entry of a device,
   so one that is there already stays.

   Nothing on Linux says how many axes a device's forces act on, and SDL's
   Linux code answers 2 for every device (src/haptic/linux/SDL_syshaptic.c
   413). Its Windows code counts the axes the driver lists as actuators
   (src/haptic/windows/SDL_dinputhaptic.c 217-247). On one axis PadForge puts
   the side a force pushes to into the sign of its level. On two it sends the
   game's level with a direction (PadForge.Engine/Common/
   ForceFeedbackState.cs 778-812 at bb59658c8), which the kernel's PID driver
   hands to the wheel as it is (drivers/hid/usbhid/hid-pidff.c 403-418 at
   c9052a6), so the side rests on firmware that turns one axis. */
EXPORT SDL_Haptic *SDL_OpenHapticFromJoystick(SDL_Joystick *joystick)
{
    static void *kept;
    SDL_Haptic *(*real)(SDL_Joystick *) = kept_call(&kept, "SDL_OpenHapticFromJoystick");
    if (!real)
        return NULL;
    SDL_LockJoysticks();
    if (SDL_GetJoystickType(joystick) == SDL_JOYSTICK_TYPE_WHEEL) {
        char wheel[24], list[4096];
        const char *set = SDL_GetHint(SDL_HINT_JOYSTICK_HAPTIC_AXES);
        snprintf(wheel, sizeof wheel, "0x%04x/0x%04x/1", SDL_GetJoystickVendor(joystick), SDL_GetJoystickProduct(joystick));
        if (!set || !strstr(set, wheel)) {
            snprintf(list, sizeof list, "%s%s%s", set ? set : "", set && *set ? "," : "", wheel);
            SDL_SetHint(SDL_HINT_JOYSTICK_HAPTIC_AXES, list);
        }
    }
    SDL_Haptic *haptic = real(joystick);
    SDL_UnlockJoysticks();
    return haptic;
}

/* SDL_OpenJoystick (SDL_joystick.h 410): SDL's own, with rumble set for the
   pedals PadForge drives with reports of its own, FanatecRawHidWriter.
   IsFanatecPedal's (PadForge.App/Common/Input/FanatecRawHidWriter.cs 36-51).
   PadForge gives a device its force feedback state only where SDL says rumble
   or opens a haptic device (PadForge.Engine/Data/UserDevice.cs 1116-1120),
   and its pedal writer runs behind that state
   (InputManager.Step2.UpdateInputStates.cs 1011 and 1666-1670). On the box
   hid-generic reads the pedals and reports no force feedback, so SDL says
   none. Whether Fanatec's Windows driver reports it for the pedals is in no
   source here. PadForge's guide lists their rumble (wheel.md, Fanatec). */
EXPORT SDL_Joystick *SDL_OpenJoystick(SDL_JoystickID id)
{
    static void *kept;
    SDL_Joystick *(*real)(SDL_JoystickID) = kept_call(&kept, "SDL_OpenJoystick");
    static const uint16_t pedals[] = { 0x183B, 0x6204, 0x6205, 0x6206 };
    SDL_Joystick *joystick = real ? real(id) : NULL;
    if (joystick && SDL_GetJoystickVendor(joystick) == 0x0EB7) {
        uint16_t product = SDL_GetJoystickProduct(joystick);
        for (size_t i = 0; i < sizeof pedals / sizeof *pedals; i++)
            if (pedals[i] == product)
                SDL_SetBooleanProperty(SDL_GetJoystickProperties(joystick), SDL_PROP_JOYSTICK_CAP_RUMBLE_BOOLEAN, true);
    }
    return joystick;
}

EXPORT const char *SDL_GetJoystickPathForID(SDL_JoystickID id)
{
    static void *kept;
    const char *(*real)(SDL_JoystickID) = kept_call(&kept, "SDL_GetJoystickPathForID");
    const char *path = pad_path(id);
    return path ? path : real ? real(id) : NULL;
}

EXPORT const char *SDL_GetJoystickPath(SDL_Joystick *joystick)
{
    static void *kept;
    const char *(*real)(SDL_Joystick *) = kept_call(&kept, "SDL_GetJoystickPath");
    const char *path = joystick ? pad_path(SDL_GetJoystickID(joystick)) : NULL;
    return path ? path : real ? real(joystick) : NULL;
}

/* SDL_GetJoystickFirmwareVersion (SDL_joystick.h 940), or what gip.c knows
   of a pad that SDL has no version for. */
EXPORT uint16_t SDL_GetJoystickFirmwareVersion(SDL_Joystick *joystick)
{
    static void *kept;
    uint16_t (*real)(SDL_Joystick *) = kept_call(&kept, "SDL_GetJoystickFirmwareVersion");
    uint16_t version = real ? real(joystick) : 0;
    return version ? version : gip_version(joystick);
}

/* PadForge knows a controller by its serial (SdlDeviceWrapper.cs 2885), which
   for a Bluetooth LE pad is its address. */
EXPORT const char *SDL_GetJoystickSerial(SDL_Joystick *joystick)
{
    static void *kept;
    const char *(*real)(SDL_Joystick *) = kept_call(&kept, "SDL_GetJoystickSerial");
    const char *serial = NULL;
    if (joystick) {
        SDL_LockJoysticks();
        serial = ble_serial(SDL_GetJoystickID(joystick));
        SDL_UnlockJoysticks();
    }
    return serial ? serial : real ? real(joystick) : NULL;
}

/* SDL has no battery for a virtual joystick, so a reader's is answered here.
   SDL_PowerState is an int, -1 for an error (SDL_power.h 56-64). */
EXPORT int SDL_GetGamepadPowerInfo(SDL_Gamepad *gamepad, int *percent)
{
    static void *kept;
    int (*real)(SDL_Gamepad *, int *) = kept_call(&kept, "SDL_GetGamepadPowerInfo");
    static void *kept_id;
    SDL_JoystickID (*id_of)(SDL_Gamepad *) = kept_call(&kept_id, "SDL_GetGamepadID");
    int state = -1, left = -1;
    bool ours = false;
    if (gamepad && id_of) {
        SDL_LockJoysticks();
        SDL_JoystickID id = id_of(gamepad);
        ours = ble_power(id, &state, &left) || djinet_power(id, &state, &left);
        SDL_UnlockJoysticks();
    }
    if (!ours)
        return real ? real(gamepad, percent) : -1;
    if (percent)
        (*percent) = left;
    return state;
}

/* SDL_GetHapticFeatures (SDL_haptic.h 1171): SDL's own answer less
   left-right beside constant force. SDL answers 0 on a failure, and so does
   this when SDL's function cannot be found. */
EXPORT uint32_t SDL_GetHapticFeatures(SDL_Haptic *haptic)
{
    static void *kept;
    uint32_t (*real)(SDL_Haptic *) = kept_call(&kept, "SDL_GetHapticFeatures");
    if (!real)
        return 0;
    uint32_t features = real(haptic);
    if (features & SDL_HAPTIC_CONSTANT)
        features &= ~SDL_HAPTIC_LEFTRIGHT;
    return features;
}

/* The wheels PadForge drives with reports it writes to their HID node, by
   vendor and product: ThrustmasterRawHidWriter.IsThrustmasterWheel
   (PadForge.App/Common/Input/ThrustmasterRawHidWriter.cs 41-57 at
   bb59658c8) and FanatecRawHidWriter.IsFanatecWheel
   (FanatecRawHidWriter.cs 56-74). */
static bool own_wheel(uint16_t vendor, uint16_t product)
{
    static const uint16_t thrustmaster[] = { 0xB66E, 0xB66F, 0xB66D, 0xB696, 0xB669, 0xB692, 0xB689 };
    static const uint16_t fanatec[] = { 0x0E03, 0x0005, 0x0020, 0x0001, 0x0004, 0x0006, 0x0007, 0x0011, 0x0197 };
    if (vendor == 0x044F) {
        for (size_t i = 0; i < sizeof thrustmaster / sizeof *thrustmaster; i++)
            if (thrustmaster[i] == product)
                return true;
    } else if (vendor == 0x0EB7) {
        for (size_t i = 0; i < sizeof fanatec / sizeof *fanatec; i++)
            if (fanatec[i] == product)
                return true;
    }
    return false;
}

/* SDL_GetJoystickProperties (SDL_joystick.h 787): SDL's own answer, with
   rumble set for such a wheel. SDL keeps one set of properties for each open
   joystick (src/joystick/SDL_joystick.c 3082-3099), so setting the value
   again at each call changes nothing. */
EXPORT SDL_PropertiesID SDL_GetJoystickProperties(SDL_Joystick *joystick)
{
    static void *kept;
    SDL_PropertiesID (*real)(SDL_Joystick *) = kept_call(&kept, "SDL_GetJoystickProperties");
    SDL_PropertiesID properties = real ? real(joystick) : 0;
    if (properties && own_wheel(SDL_GetJoystickVendor(joystick), SDL_GetJoystickProduct(joystick)))
        SDL_SetBooleanProperty(properties, SDL_PROP_JOYSTICK_CAP_RUMBLE_BOOLEAN, true);
    return properties;
}
