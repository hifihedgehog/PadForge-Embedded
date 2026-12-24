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

   The haptic calls PadForge makes (PadForge.Engine/Common/SDL3Minimal.cs
   1144-1187) go to the SDL fork's own I-Force driver for a serial I-Force
   wheel or joystick (serial_haptics). SDL runs that driver for the joysticks
   of its serial driver, which its Linux build leaves out, and hands it none
   of its virtual joysticks (src/haptic/hidapi/SDL_hidapihaptic.c 80-97).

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
   behind that state (InputManager.Step2.UpdateInputStates.cs 959-978). For
   a Bluetooth LE controller it says what the controller's driver says now.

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
typedef union SDL_HapticEffect SDL_HapticEffect;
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

/* The force feedback of the serial controllers, which lies in the Bluetooth LE
   reader's library beside this one, with the SDL fork's headers
   (sdlble/haptic/hidapi/serialhaptic.c). Each call there runs under SDL's
   joystick lock. */
static struct
{
    SDL_Haptic *(*open)(SDL_Joystick *joystick);
    bool (*close)(SDL_Haptic *haptic); /* true while another is open */
    void (*quit)(void);
    bool (*owns)(const SDL_Haptic *haptic);
    uint32_t (*features)(SDL_Haptic *haptic);
    int (*axes)(SDL_Haptic *haptic);
    int (*create)(SDL_Haptic *haptic, const SDL_HapticEffect *effect);
    bool (*update)(SDL_Haptic *haptic, int effect, const SDL_HapticEffect *data);
    bool (*run)(SDL_Haptic *haptic, int effect, uint32_t iterations);
    bool (*stop)(SDL_Haptic *haptic, int effect);
    void (*destroy)(SDL_Haptic *haptic, int effect);
    bool (*gain)(SDL_Haptic *haptic, int gain);
} serial_haptics;

/* True while a serial controller's haptic device is open. With none, a haptic
   call of another device costs one read of this. */
static bool serial_haptic_open;

/* The caller holds SDL's joystick lock. Without the library a serial
   controller has no force feedback, and the rest runs on. */
static bool find_serial_haptics(void)
{
    static bool tried, found;
    if (!tried) {
        tried = true;
        void *library = open_beside("libsdlble.so");
        if (library) {
            serial_haptics.open = dlsym(library, "serialhaptic_open");
            serial_haptics.close = dlsym(library, "serialhaptic_close");
            serial_haptics.quit = dlsym(library, "serialhaptic_quit");
            serial_haptics.owns = dlsym(library, "serialhaptic_owns");
            serial_haptics.features = dlsym(library, "serialhaptic_features");
            serial_haptics.axes = dlsym(library, "serialhaptic_axes");
            serial_haptics.create = dlsym(library, "serialhaptic_create");
            serial_haptics.update = dlsym(library, "serialhaptic_update");
            serial_haptics.run = dlsym(library, "serialhaptic_run");
            serial_haptics.stop = dlsym(library, "serialhaptic_stop");
            serial_haptics.destroy = dlsym(library, "serialhaptic_destroy");
            serial_haptics.gain = dlsym(library, "serialhaptic_gain");
        }
        found = serial_haptics.open && serial_haptics.close && serial_haptics.quit && serial_haptics.owns
            && serial_haptics.features && serial_haptics.axes && serial_haptics.create && serial_haptics.update
            && serial_haptics.run && serial_haptics.stop && serial_haptics.destroy && serial_haptics.gain;
    }
    return found;
}

/* Whether HAPTIC is a serial controller's. If so, SDL's joystick lock is held
   on return, and the caller lets go of it after its call. */
static bool serial_haptic(const SDL_Haptic *haptic)
{
    if (!__atomic_load_n(&serial_haptic_open, __ATOMIC_ACQUIRE))
        return false;
    SDL_LockJoysticks();
    if (serial_haptics.owns(haptic))
        return true;
    SDL_UnlockJoysticks();
    return false;
}

/* Before the serial controllers' own stop, since each open haptic device has a
   thread that sends to its joystick. */
static void close_serial_haptics(void)
{
    SDL_LockJoysticks();
    if (__atomic_exchange_n(&serial_haptic_open, false, __ATOMIC_ACQ_REL))
        serial_haptics.quit();
    SDL_UnlockJoysticks();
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
        close_serial_haptics();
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
   c9052a6), so the side rests on firmware that turns one axis.

   A serial controller goes to the I-Force driver, which knows its axes. If
   that has no force feedback for it, SDL's own answer, a refusal, stands. */
EXPORT SDL_Haptic *SDL_OpenHapticFromJoystick(SDL_Joystick *joystick)
{
    static void *kept;
    SDL_Haptic *(*real)(SDL_Joystick *) = kept_call(&kept, "SDL_OpenHapticFromJoystick");
    if (!real)
        return NULL;
    SDL_LockJoysticks();
    bool serial = serial_path(SDL_GetJoystickID(joystick)) != NULL;
    /* None opens once SDL_Quit has begun, which closes those that are open. */
    bool opens = serial && __atomic_load_n(&running, __ATOMIC_ACQUIRE) && find_serial_haptics();
    SDL_Haptic *haptic = opens ? serial_haptics.open(joystick) : NULL;
    if (haptic)
        __atomic_store_n(&serial_haptic_open, true, __ATOMIC_RELEASE);
    if (!serial && SDL_GetJoystickType(joystick) == SDL_JOYSTICK_TYPE_WHEEL) {
        char wheel[24], list[4096];
        const char *set = SDL_GetHint(SDL_HINT_JOYSTICK_HAPTIC_AXES);
        snprintf(wheel, sizeof wheel, "0x%04x/0x%04x/1", SDL_GetJoystickVendor(joystick), SDL_GetJoystickProduct(joystick));
        if (!set || !strstr(set, wheel)) {
            snprintf(list, sizeof list, "%s%s%s", set ? set : "", set && *set ? "," : "", wheel);
            SDL_SetHint(SDL_HINT_JOYSTICK_HAPTIC_AXES, list);
        }
    }
    if (!haptic)
        haptic = real(joystick);
    SDL_UnlockJoysticks();
    return haptic;
}

/* SDL_haptic.h 1123, 1185, 1216, 1238, 1262, 1277, 1292 and 1330: the serial
   controllers', or SDL's own. An effect's ID is an int (460). */
EXPORT void SDL_CloseHaptic(SDL_Haptic *haptic)
{
    static void *kept;
    void (*real)(SDL_Haptic *) = kept_call(&kept, "SDL_CloseHaptic");
    if (serial_haptic(haptic)) {
        __atomic_store_n(&serial_haptic_open, serial_haptics.close(haptic), __ATOMIC_RELEASE);
        SDL_UnlockJoysticks();
    } else if (real)
        real(haptic);
}

EXPORT int SDL_GetNumHapticAxes(SDL_Haptic *haptic)
{
    static void *kept;
    int (*real)(SDL_Haptic *) = kept_call(&kept, "SDL_GetNumHapticAxes");
    if (serial_haptic(haptic)) {
        int axes = serial_haptics.axes(haptic);
        SDL_UnlockJoysticks();
        return axes;
    }
    return real ? real(haptic) : -1;
}

EXPORT int SDL_CreateHapticEffect(SDL_Haptic *haptic, const SDL_HapticEffect *effect)
{
    static void *kept;
    int (*real)(SDL_Haptic *, const SDL_HapticEffect *) = kept_call(&kept, "SDL_CreateHapticEffect");
    if (serial_haptic(haptic)) {
        int id = serial_haptics.create(haptic, effect);
        SDL_UnlockJoysticks();
        return id;
    }
    return real ? real(haptic, effect) : -1;
}

EXPORT bool SDL_UpdateHapticEffect(SDL_Haptic *haptic, int effect, const SDL_HapticEffect *data)
{
    static void *kept;
    bool (*real)(SDL_Haptic *, int, const SDL_HapticEffect *) = kept_call(&kept, "SDL_UpdateHapticEffect");
    if (serial_haptic(haptic)) {
        bool updated = serial_haptics.update(haptic, effect, data);
        SDL_UnlockJoysticks();
        return updated;
    }
    return real && real(haptic, effect, data);
}

EXPORT bool SDL_RunHapticEffect(SDL_Haptic *haptic, int effect, uint32_t iterations)
{
    static void *kept;
    bool (*real)(SDL_Haptic *, int, uint32_t) = kept_call(&kept, "SDL_RunHapticEffect");
    if (serial_haptic(haptic)) {
        bool ran = serial_haptics.run(haptic, effect, iterations);
        SDL_UnlockJoysticks();
        return ran;
    }
    return real && real(haptic, effect, iterations);
}

EXPORT bool SDL_StopHapticEffect(SDL_Haptic *haptic, int effect)
{
    static void *kept;
    bool (*real)(SDL_Haptic *, int) = kept_call(&kept, "SDL_StopHapticEffect");
    if (serial_haptic(haptic)) {
        bool stopped = serial_haptics.stop(haptic, effect);
        SDL_UnlockJoysticks();
        return stopped;
    }
    return real && real(haptic, effect);
}

EXPORT void SDL_DestroyHapticEffect(SDL_Haptic *haptic, int effect)
{
    static void *kept;
    void (*real)(SDL_Haptic *, int) = kept_call(&kept, "SDL_DestroyHapticEffect");
    if (serial_haptic(haptic)) {
        serial_haptics.destroy(haptic, effect);
        SDL_UnlockJoysticks();
    } else if (real)
        real(haptic, effect);
}

EXPORT bool SDL_SetHapticGain(SDL_Haptic *haptic, int gain)
{
    static void *kept;
    bool (*real)(SDL_Haptic *, int) = kept_call(&kept, "SDL_SetHapticGain");
    if (serial_haptic(haptic)) {
        bool set = serial_haptics.gain(haptic, gain);
        SDL_UnlockJoysticks();
        return set;
    }
    return real && real(haptic, gain);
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
   source here. PadForge's guide lists their rumble (wheel.md, Fanatec).
   A serial controller's joystick also gets what its protocol learned of the
   device. */
EXPORT SDL_Joystick *SDL_OpenJoystick(SDL_JoystickID id)
{
    static void *kept;
    SDL_Joystick *(*real)(SDL_JoystickID) = kept_call(&kept, "SDL_OpenJoystick");
    static const uint16_t pedals[] = { 0x183B, 0x6204, 0x6205, 0x6206 };
    SDL_LockJoysticks();
    SDL_Joystick *joystick = real ? real(id) : NULL;
    if (joystick)
        serial_opened(joystick);
    SDL_UnlockJoysticks();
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

/* SDL_GetHapticFeatures (SDL_haptic.h 1171): the I-Force driver's answer for a
   serial controller, or SDL's own less left-right beside constant force. SDL
   answers 0 on a failure, and so does this when SDL's function cannot be
   found. */
EXPORT uint32_t SDL_GetHapticFeatures(SDL_Haptic *haptic)
{
    static void *kept;
    uint32_t (*real)(SDL_Haptic *) = kept_call(&kept, "SDL_GetHapticFeatures");
    if (serial_haptic(haptic)) {
        uint32_t serial = serial_haptics.features(haptic);
        SDL_UnlockJoysticks();
        return serial;
    }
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
   rumble set for such a wheel, and set or cleared for a Bluetooth LE
   controller. SDL decides that one as it opens the joystick, and a Switch 2
   controller's driver can find the rumble later. PadForge asks again every
   five seconds for a controller without it (PadForge.Engine/Common/
   SdlDeviceWrapper.cs 97-124). SDL keeps one set of properties for each open
   joystick (src/joystick/SDL_joystick.c 3082-3099), so setting the value
   again at each call changes nothing. */
EXPORT SDL_PropertiesID SDL_GetJoystickProperties(SDL_Joystick *joystick)
{
    static void *kept;
    SDL_PropertiesID (*real)(SDL_Joystick *) = kept_call(&kept, "SDL_GetJoystickProperties");
    SDL_PropertiesID properties = real ? real(joystick) : 0;
    if (!properties)
        return 0;
    bool has = true;
    SDL_LockJoysticks();
    bool ble = ble_rumble(SDL_GetJoystickID(joystick), &has);
    SDL_UnlockJoysticks();
    if (ble || own_wheel(SDL_GetJoystickVendor(joystick), SDL_GetJoystickProduct(joystick)))
        SDL_SetBooleanProperty(properties, SDL_PROP_JOYSTICK_CAP_RUMBLE_BOOLEAN, has);
    return properties;
}
