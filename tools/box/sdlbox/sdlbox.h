/* What the box's layer over SDL (sdlbox.c) shares with its readers.

   A reader reads a device that SDL's Linux build does not, through the SDL
   fork's own protocol source, compiled here unchanged (payload.sh takes it
   from the fork at the commit the box's SDL is built from). It hands SDL one
   virtual joystick for each pad of the device, so PadForge reads the pad
   through SDL as on Windows. PadForge and SDL do not change.

   The box holds no SDL headers, so the declarations below are copied from
   include/SDL3 at the fork's a322fcfced. */
#ifndef SDLBOX_H
#define SDLBOX_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define EXPORT __attribute__((visibility("default")))

/* SDL_joystick.h 109-137 and 480-512 */
typedef struct SDL_Joystick SDL_Joystick;
typedef uint32_t SDL_JoystickID;
#define SDL_JOYSTICK_TYPE_GAMEPAD 1
#define SDL_JOYSTICK_TYPE_ARCADE_STICK 3

typedef struct SDL_VirtualJoystickDesc
{
    uint32_t version;
    uint16_t type, padding, vendor_id, product_id, naxes, nbuttons, nballs, nhats, ntouchpads, nsensors;
    uint16_t padding2[2];
    uint32_t button_mask, axis_mask;
    const char *name;
    const void *touchpads, *sensors;
    void *userdata;
    void (*Update)(void *userdata);
    void (*SetPlayerIndex)(void *userdata, int player_index);
    bool (*Rumble)(void *userdata, uint16_t low, uint16_t high);
    bool (*RumbleTriggers)(void *userdata, uint16_t left, uint16_t right);
    bool (*SetLED)(void *userdata, uint8_t red, uint8_t green, uint8_t blue);
    bool (*SendEffect)(void *userdata, const void *data, int size);
    bool (*SetSensorsEnabled)(void *userdata, bool enabled);
    void (*Cleanup)(void *userdata);
} SDL_VirtualJoystickDesc;

/* SDL_sensor.h 136 and 137, and SDL_joystick.h 461-465 */
#define SDL_SENSOR_ACCEL 1
#define SDL_SENSOR_GYRO 2
typedef struct SDL_VirtualJoystickSensorDesc
{
    int type;
    float rate;
} SDL_VirtualJoystickSensorDesc;

SDL_JoystickID SDL_AttachVirtualJoystick(const SDL_VirtualJoystickDesc *desc);
bool SDL_DetachVirtualJoystick(SDL_JoystickID id);
bool SDL_SetJoystickVirtualAxis(SDL_Joystick *joystick, int axis, int16_t value);
bool SDL_SetJoystickVirtualButton(SDL_Joystick *joystick, int button, bool down);
bool SDL_SetJoystickVirtualHat(SDL_Joystick *joystick, int hat, uint8_t value);
bool SDL_SendJoystickVirtualSensorData(SDL_Joystick *joystick, int type, uint64_t sensor_timestamp, const float *data,
                                       int num_values);
SDL_Joystick *SDL_GetJoystickFromID(SDL_JoystickID id);
SDL_JoystickID SDL_GetJoystickID(SDL_Joystick *joystick);
uint16_t SDL_GetJoystickVendor(SDL_Joystick *joystick);
uint16_t SDL_GetJoystickProduct(SDL_Joystick *joystick);
uint16_t SDL_GetJoystickProductVersion(SDL_Joystick *joystick);
void SDL_LockJoysticks(void);
void SDL_UnlockJoysticks(void);

/* SDL_properties.h 66 and 341, and SDL_joystick.h 793 */
typedef uint32_t SDL_PropertiesID;
bool SDL_SetBooleanProperty(SDL_PropertiesID props, const char *name, bool value);
#define SDL_PROP_JOYSTICK_CAP_RUMBLE_BOOLEAN "SDL.joystick.cap.rumble"

/* SDL_guid.h, SDL_gamepad.h 365 and 486, SDL_stdinc.h 1515 and 2568 */
typedef struct SDL_GUID
{
    uint8_t data[16];
} SDL_GUID;
int SDL_AddGamepadMapping(const char *mapping);
char *SDL_GetGamepadMappingForGUID(SDL_GUID guid);
void SDL_free(void *memory);
uint16_t SDL_crc16(uint16_t crc, const void *data, size_t length);

/* SDL_hints.h 6539-6567, 6639, 6656, 6678 and 6699, and the hints the readers
   take */
#define SDL_HINT_OVERRIDE 2
bool SDL_SetHintWithPriority(const char *name, const char *value, int priority);
#define SDL_HINT_JOYSTICK_ICADE "SDL_JOYSTICK_ICADE"
#define SDL_HINT_JOYSTICK_ICADE_DEVICES "SDL_JOYSTICK_ICADE_DEVICES"
#define SDL_HINT_JOYSTICK_HIDAPI "SDL_JOYSTICK_HIDAPI"
#define SDL_HINT_JOYSTICK_HIDAPI_GUNCON "SDL_JOYSTICK_HIDAPI_GUNCON"
#define SDL_HINT_JOYSTICK_HIDAPI_P5GLOVE "SDL_JOYSTICK_HIDAPI_P5GLOVE" /* 3129 */
#define SDL_HINT_JOYSTICK_HIDAPI_USIO "SDL_JOYSTICK_HIDAPI_USIO"
#define SDL_HINT_JOYSTICK_HIDAPI_USIO_LAYOUT "SDL_JOYSTICK_HIDAPI_USIO_LAYOUT"
#define SDL_HINT_HIDAPI_LIBUSB_WHITELIST "SDL_HIDAPI_LIBUSB_WHITELIST" /* 1278 */
#define SDL_HINT_JOYSTICK_HIDAPI_GIP "SDL_JOYSTICK_HIDAPI_GIP"         /* 3824 */
typedef void (*SDL_HintCallback)(void *userdata, const char *name, const char *old_value, const char *new_value);
const char *SDL_GetHint(const char *name);
bool SDL_SetHint(const char *name, const char *value); /* 6589 */
bool SDL_GetHintBoolean(const char *name, bool default_value);
bool SDL_AddHintCallback(const char *name, SDL_HintCallback callback, void *userdata);

/* SDL_log.h 90-109, 319 and 367 */
#define SDL_LOG_CATEGORY_INPUT 7
void SDL_LogDebug(int category, const char *format, ...) __attribute__((format(printf, 2, 3)));
void SDL_LogWarn(int category, const char *format, ...) __attribute__((format(printf, 2, 3)));

/* One pad a reader gives SDL. The reader fills it in and owns its memory.
   SDL's joystick lock guards it from pad_attach to pad_detach. */
struct pad
{
    char name[64];
    char mapping[256];       /* a gamepad mapping's fields after the name, or empty */
    const char *path;        /* from keep_text, since PadForge copies a path after the call that gave it */
    uint16_t vendor, product, type, axes, buttons, hats, sensors;
    const SDL_VirtualJoystickSensorDesc *sensor_list;
    /* Gives SDL the pad's state. SDL calls it at each update of an open
       joystick, with its joystick lock held. */
    void (*update)(struct pad *pad, SDL_Joystick *joystick);
    SDL_JoystickID id;       /* SDL's, 0 while SDL has no joystick for the pad */
    struct pad *next;
};

/* The caller holds SDL's joystick lock for both. */
bool pad_attach(struct pad *pad);
void pad_detach(struct pad *pad);

/* A copy of TEXT that lasts as long as the program. The same text gives the
   same copy, so a device that comes and goes costs one. The caller holds
   SDL's joystick lock. */
const char *keep_text(const char *text);

/* The reader of the Rift DK1's head tracker (riftdk1.c). Its three calls run
   as the ones below do. */
void riftdk1_start(void);
void riftdk1_look(void);
void riftdk1_stop(void);

/* The library NAME that lies beside this one, opened. */
void *open_beside(const char *name);

/* What usio.c shares with the other USB readers: a count that grows when a
   USB device's node comes or its permissions change, the clock in
   nanoseconds, and a number the kernel gives for a USB device, or -1. The one
   watch on the USB devices is usio.c's, so its calls below run before those
   of the other USB readers. */
extern uint32_t usb_changes;
uint64_t clock_now(void);
int read_number(const char *folder, const char *file, int base);

/* The readers: the iCade's (icade.c), the Namco USIO's (usio.c), the one of
   the vendor USB devices (vendorusb.c), and those declared after them. start
   follows SDL_Init, look runs before each update of SDL's joysticks, and stop
   comes before SDL_Quit. */
void icade_start(void);
void icade_look(void);
void icade_stop(void);
void usio_start(void);
void usio_look(void);
void usio_stop(void);
void vendorusb_start(void);
void vendorusb_look(void);
void vendorusb_stop(void);
/* DJI's remotes: over the network (djinet.c) and on USB (djirc.c), and
   their hints, SDL_hints.h 3304 and 3331. */
#define SDL_HINT_JOYSTICK_HIDAPI_DJI_REMOTE "SDL_JOYSTICK_HIDAPI_DJI_REMOTE"
#define SDL_HINT_JOYSTICK_DJI_REMOTE_TCP_HOSTS "SDL_JOYSTICK_DJI_REMOTE_TCP_HOSTS"
void djinet_start(void);
void djinet_look(void);
void djinet_stop(void);
/* The battery of a remote's pad, as ble_power below. */
bool djinet_power(SDL_JoystickID id, int *state, int *percent);
void djirc_start(void);
void djirc_look(void);
void djirc_stop(void);
/* The serial controllers' (serial.c), which gives SDL its joysticks itself.
   The caller of the last two holds SDL's joystick lock. serial_opened gives a
   joystick that was just opened what its protocol learned of the device. */
void serial_start(void);
void serial_look(void);
void serial_stop(void);
const char *serial_path(SDL_JoystickID id);
void serial_opened(SDL_Joystick *joystick);
/* Konami's P3IO and P4IO (konami.c). */
void konami_start(void);
void konami_look(void);
void konami_stop(void);
/* The GunCon 2's (guncon.c). */
void guncon_start(void);
void guncon_look(void);
void guncon_stop(void);

/* Microsoft's wired Xbox pads (gip.c). gip_start runs before SDL_Init, and
   gip_settle after it and after SDL_Quit. gip_version is the firmware version
   of a pad that SDL has none for, or 0. */
void gip_start(void);
void gip_settle(void);
uint16_t gip_version(SDL_Joystick *joystick);
void ble_start(void);
void ble_look(void);
void ble_stop(void);

/* The Bluetooth LE reader's pads need more of SDL than struct pad has, so it
   gives SDL its joysticks itself (sdlble/pads.c). These four answer for
   them, under SDL's joystick lock: the path and serial of the joystick with
   ID, or NULL, and whether it has rumble now and its battery, both false for
   a joystick that is not the reader's. */
const char *ble_path(SDL_JoystickID id);
const char *ble_serial(SDL_JoystickID id);
bool ble_rumble(SDL_JoystickID id, bool *has);
bool ble_power(SDL_JoystickID id, int *state, int *percent);

#endif
