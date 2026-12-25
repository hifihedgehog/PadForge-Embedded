/* SDL's joystick core for the fork's two Bluetooth LE drivers.

   A driver hands its controller to SDL_AddJoystickDevice. Here that opens the
   driver's joystick at once, which tells the controls and sensors it has, and
   gives SDL a virtual joystick of the same shape. SDL then asks the virtual
   joystick for its state at each update, the driver's Update runs, and what
   it sent goes on. Rumble, effects, sensors and the player index go the other
   way. PadForge sees the name, the IDs, the serial and the battery the driver
   gives, as on Windows.

   The functions below without a comment do what the fork's
   src/joystick/SDL_joystick.c does for a joystick of a driver, at 7bd9f13988.
   They run under SDL's joystick lock, as there. */
#include "ble.h"

#undef SDL_GetJoystickFromID
#undef SDL_GetJoystickProperties
#undef SDL_GetJoystickPlayerIndex

#include "joystick/SDL_sysjoystick.h"
#include "joystick/SDL_joystick_c.h"
#include "joystick/usb_ids.h"

#define TRIGGER_REST SDL_MIN_SINT16

struct host {
    SDL_Joystick pad;            /* what the driver sees, first so a pad gives its host */
    struct host *next;
    SDL_JoystickDevice *device;  /* the driver's */
    SDL_JoystickID id;           /* the virtual joystick SDL has for it */
    int player;
    int settling;                /* updates until SDL trusts where the axes rest */
};

static struct host *hosts;
static SDL_AtomicInt last_id;

static struct host *host_of(SDL_Joystick *pad)
{
    return (struct host *)pad;
}

static struct host *host_with(SDL_JoystickID instance_id)
{
    struct host *host = hosts;
    while (host && host->pad.instance_id != instance_id)
        host = host->next;
    return host;
}

/* --- what the drivers call --- */

Uint32 SDL_GetNextObjectID(void)
{
    return (Uint32)SDL_AddAtomicInt(&last_id, 1) + 1;
}

SDL_Joystick *ble_joystick_from_id(SDL_JoystickID id)
{
    struct host *host = host_with(id);
    return host ? &host->pad : NULL;
}

SDL_PropertiesID ble_joystick_properties(SDL_Joystick *pad)
{
    if (!pad->props)
        pad->props = SDL_CreateProperties();
    return pad->props;
}

int ble_joystick_player(SDL_Joystick *pad)
{
    return host_of(pad)->player;
}

/* PadForge keeps SDL's ignore lists empty */
bool SDL_ShouldIgnoreJoystick(Uint16 vendor, Uint16 product, Uint16 version, const char *name)
{
    (void)vendor;
    (void)product;
    (void)version;
    (void)name;
    return false;
}

SDL_GUID SDL_CreateJoystickGUID(Uint16 bus, Uint16 vendor, Uint16 product, Uint16 version, const char *vendor_name,
                                const char *product_name, Uint8 signature, Uint8 data)
{
    SDL_GUID guid;
    const Uint16 crc = SDL_crc16(0, product_name, SDL_strlen(product_name));
    (void)vendor_name;
    SDL_zero(guid);
    guid.data[0] = (Uint8)bus;
    guid.data[1] = (Uint8)(bus >> 8);
    guid.data[2] = (Uint8)crc;
    guid.data[3] = (Uint8)(crc >> 8);
    if (vendor) {
        guid.data[4] = (Uint8)vendor;
        guid.data[5] = (Uint8)(vendor >> 8);
        guid.data[8] = (Uint8)product;
        guid.data[9] = (Uint8)(product >> 8);
        guid.data[12] = (Uint8)version;
        guid.data[13] = (Uint8)(version >> 8);
    } else {
        SDL_strlcpy((char *)&guid.data[4], product_name, 10);
    }
    guid.data[14] = signature;
    guid.data[15] = data;
    return guid;
}

SDL_JoystickDevice *SDL_CreateJoystickDevice(SDL_JoystickDriver *driver, size_t extra_length)
{
    SDL_JoystickDevice *device = SDL_calloc(1, sizeof(*device) + extra_length);
    if (device) {
        device->driver = driver;
        device->player_index = -1;
        device->steam_virtual_gamepad_slot = -1;
    }
    return device;
}

void SDL_DestroyJoystickDevice(SDL_JoystickDevice *device)
{
    if (device) {
        SDL_free(device->name);
        SDL_free(device->path);
        SDL_free(device);
    }
}

void SDL_PrivateJoystickAddTouchpad(SDL_Joystick *pad, int nfingers)
{
    SDL_JoystickTouchpadInfo *all = SDL_realloc(pad->touchpads, (size_t)(pad->ntouchpads + 1) * sizeof(*all));
    if (all) {
        pad->touchpads = all;
        all[pad->ntouchpads].nfingers = nfingers;
        all[pad->ntouchpads].fingers = SDL_calloc((size_t)nfingers, sizeof(*all->fingers));
        if (all[pad->ntouchpads].fingers)
            pad->ntouchpads++;
    }
}

void SDL_PrivateJoystickAddSensor(SDL_Joystick *pad, SDL_SensorType type, float rate)
{
    SDL_JoystickSensorInfo *all = SDL_realloc(pad->sensors, (size_t)(pad->nsensors + 1) * sizeof(*all));
    if (all) {
        pad->sensors = all;
        SDL_zero(all[pad->nsensors]);
        all[pad->nsensors].type = type;
        all[pad->nsensors].rate = rate;
        pad->nsensors++;
    }
}

void SDL_SeedJoystickDataAxis(SDL_Joystick *pad, Uint8 axis, Sint16 value)
{
    if (axis < pad->naxes && !pad->axes[axis].sent_initial_value) {
        pad->axes[axis].initial_value = pad->axes[axis].value = pad->axes[axis].zero = value;
        pad->axes[axis].sent_initial_value = true;
        host_of(pad)->settling = 2;
    }
}

void SDL_SendJoystickAxis(Uint64 timestamp, SDL_Joystick *pad, Uint8 axis, Sint16 value)
{
    (void)timestamp;
    if (axis < pad->naxes)
        pad->axes[axis].value = value;
}

void SDL_SendJoystickButton(Uint64 timestamp, SDL_Joystick *pad, Uint8 button, bool down)
{
    (void)timestamp;
    if (button < pad->nbuttons)
        pad->buttons[button] = down;
}

void SDL_SendJoystickHat(Uint64 timestamp, SDL_Joystick *pad, Uint8 hat, Uint8 value)
{
    (void)timestamp;
    if (hat < pad->nhats)
        pad->hats[hat] = value;
}

void SDL_SendJoystickTouchpad(Uint64 timestamp, SDL_Joystick *pad, int touchpad, int finger, bool down, float x, float y,
                              float pressure)
{
    (void)timestamp;
    if (touchpad >= 0 && touchpad < pad->ntouchpads && finger >= 0 && finger < pad->touchpads[touchpad].nfingers) {
        SDL_JoystickTouchpadFingerInfo *info = &pad->touchpads[touchpad].fingers[finger];
        if (down) {
            info->x = SDL_clamp(x, 0.0f, 1.0f);
            info->y = SDL_clamp(y, 0.0f, 1.0f);
        }
        info->down = down;
        info->pressure = down ? SDL_clamp(pressure, 0.0f, 1.0f) : 0.0f;
    }
}

/* SDL passes a virtual joystick's sample on only while the sensor is on */
void SDL_SendJoystickSensor(Uint64 timestamp, SDL_Joystick *pad, SDL_SensorType type, Uint64 sensor_timestamp, const float *data,
                            int count)
{
    SDL_Joystick *out = SDL_GetJoystickFromID(host_of(pad)->id);
    (void)timestamp;
    if (out)
        SDL_SendJoystickVirtualSensorData(out, type, sensor_timestamp, data, count);
}

/* SDL has no battery for a virtual joystick, so sdlble_power hands it on */
void SDL_SendJoystickPowerInfo(SDL_Joystick *pad, SDL_PowerState state, int percent)
{
    pad->battery_state = state;
    pad->battery_percent = percent;
}

void SDL_PrivateJoystickForceRecentering(SDL_Joystick *pad)
{
    for (int i = 0; i < pad->naxes; i++)
        pad->axes[i].value = pad->axes[i].zero;
    for (int i = 0; i < pad->nbuttons; i++)
        pad->buttons[i] = false;
    for (int i = 0; i < pad->nhats; i++)
        pad->hats[i] = SDL_HAT_CENTERED;
    for (int i = 0; i < pad->ntouchpads; i++) {
        for (int j = 0; j < pad->touchpads[i].nfingers; j++) {
            pad->touchpads[i].fingers[j].down = false;
            pad->touchpads[i].fingers[j].pressure = 0.0f;
        }
    }
}

/* --- the virtual joystick's side --- */

/* SDL takes an axis's first value for where it rests, and one that rests at
   an end of its range only after a second value near it
   (SDL_SendJoystickAxis). So a joystick SDL just opened gets each axis's rest
   first, then a step beside it, and the driver's values from then on. */
static Sint16 axis_value(const struct host *host, int axis)
{
    const SDL_JoystickAxisInfo *info = &host->pad.axes[axis];
    switch (host->settling) {
    case 2:
        return info->zero;
    case 1:
        return info->zero == TRIGGER_REST ? TRIGGER_REST + 1 : info->zero;
    default:
        return info->value;
    }
}

/* SDL's update of the joystick. Everything goes on each time, since SDL drops
   what did not change and an opened joystick starts with nothing. */
static void SDLCALL update(void *userdata)
{
    struct host *host = userdata;
    SDL_Joystick *pad = &host->pad, *out = SDL_GetJoystickFromID(host->id);
    Sint16 first;
    if (!out)
        return;
    pad->driver->Update(pad);
    if (pad->naxes && !SDL_GetJoystickAxisInitialState(out, 0, &first))
        host->settling = 2;
    for (int i = 0; i < pad->naxes; i++)
        SDL_SetJoystickVirtualAxis(out, i, axis_value(host, i));
    if (host->settling)
        host->settling--;
    for (int i = 0; i < pad->nbuttons; i++)
        SDL_SetJoystickVirtualButton(out, i, pad->buttons[i]);
    for (int i = 0; i < pad->nhats; i++)
        SDL_SetJoystickVirtualHat(out, i, pad->hats[i]);
    for (int i = 0; i < pad->ntouchpads; i++) {
        for (int j = 0; j < pad->touchpads[i].nfingers; j++) {
            const SDL_JoystickTouchpadFingerInfo *finger = &pad->touchpads[i].fingers[j];
            SDL_SetJoystickVirtualTouchpad(out, i, j, finger->down, finger->x, finger->y, finger->pressure);
        }
    }
}

static void SDLCALL set_player(void *userdata, int player)
{
    struct host *host = userdata;
    host->player = player;
    if (host->pad.driver->SetPlayerIndex)
        host->pad.driver->SetPlayerIndex(&host->pad, player);
}

/* The driver sets the property on its own joystick */
static bool has_rumble(const SDL_Joystick *pad)
{
    return pad->props && SDL_GetBooleanProperty(pad->props, SDL_PROP_JOYSTICK_CAP_RUMBLE_BOOLEAN, false);
}

static bool SDLCALL rumble(void *userdata, Uint16 low, Uint16 high)
{
    struct host *host = userdata;
    return host->pad.driver->Rumble(&host->pad, low, high);
}

static bool SDLCALL send_effect(void *userdata, const void *data, int size)
{
    struct host *host = userdata;
    return host->pad.driver->SendEffect(&host->pad, data, size);
}

static bool SDLCALL set_sensors(void *userdata, bool enabled)
{
    struct host *host = userdata;
    return host->pad.driver->SetSensorsEnabled(&host->pad, enabled);
}

/* --- the gamepad mapping --- */

/* One field of a mapping row, as SDL_PrivateAppendToMappingString writes it */
static void add_field(char *row, size_t size, const char *name, const SDL_InputMapping *from)
{
    char field[48];
    const char *half = from->half_axis_positive ? "+" : from->half_axis_negative ? "-" : "";
    switch (from->kind) {
    case EMappingKind_Button:
        SDL_snprintf(field, sizeof(field), "%s:b%u,", name, (unsigned int)from->target);
        break;
    case EMappingKind_Axis:
        SDL_snprintf(field, sizeof(field), "%s:%sa%u%s,", name, half, (unsigned int)from->target, from->axis_reversed ? "~" : "");
        break;
    case EMappingKind_Hat:
        SDL_snprintf(field, sizeof(field), "%s:h%i.%i,", name, from->target >> 4, from->target & 0x0F);
        break;
    default:
        return;
    }
    SDL_strlcat(row, field, size);
}

/* The Switch 2 controllers' rows, which SDL makes by itself only for a
   joystick of its own HIDAPI or Bluetooth LE driver
   (SDL_CreateMappingForHIDAPIGamepad, SDL_gamepad.c 1460-1489) */
static const char *switch2_row(Uint16 vendor, Uint16 product)
{
    const bool vertical = SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI_VERTICAL_JOY_CONS, false);
    if (vendor != USB_VENDOR_NINTENDO)
        return NULL;
    switch (product) {
    case USB_PRODUCT_NINTENDO_SWITCH2_GAMECUBE_CONTROLLER:
        return "a:b1,b:b3,dpdown:h0.4,dpleft:h0.8,dpright:h0.2,dpup:h0.1,guide:b4,leftshoulder:b6,lefttrigger:a4,leftx:a0,"
               "lefty:a1,rightshoulder:b7,righttrigger:a5,rightx:a2,righty:a3,start:b5,x:b0,y:b2,misc1:b8,misc2:b9,misc3:b10,"
               "misc4:b11,hint:!SDL_GAMECONTROLLER_USE_GAMECUBE_LABELS:=1,";
    case USB_PRODUCT_NINTENDO_SWITCH2_PRO:
        return "a:b0,b:b1,back:b4,dpdown:h0.4,dpleft:h0.8,dpright:h0.2,dpup:h0.1,guide:b5,leftshoulder:b9,leftstick:b7,"
               "lefttrigger:a4,leftx:a0,lefty:a1,rightshoulder:b10,rightstick:b8,righttrigger:a5,rightx:a2,righty:a3,start:b6,"
               "x:b2,y:b3,misc1:b11,misc2:b12,paddle1:b13,paddle2:b14,hint:!SDL_GAMECONTROLLER_USE_BUTTON_LABELS:=1,";
    case USB_PRODUCT_NINTENDO_SWITCH2_JOYCON_LEFT:
        return vertical ? "back:b4,dpdown:h0.4,dpleft:h0.8,dpright:h0.2,dpup:h0.1,leftshoulder:b9,leftstick:b7,lefttrigger:a4,"
                          "leftx:a0,lefty:a1,misc1:b11,paddle2:b14,paddle4:b16,"
                        : "a:b1,b:b2,guide:b5,leftshoulder:b9,leftstick:b7,leftx:a0,lefty:a1,rightshoulder:b10,start:b6,x:b3,"
                          "y:b0,paddle2:b14,paddle4:b16,";
    case USB_PRODUCT_NINTENDO_SWITCH2_JOYCON_RIGHT:
        return vertical ? "a:b0,b:b1,guide:b5,rightshoulder:b10,rightstick:b8,righttrigger:a5,rightx:a2,righty:a3,start:b6,x:b2,"
                          "y:b3,misc2:b12,paddle1:b13,paddle3:b15,hint:!SDL_GAMECONTROLLER_USE_BUTTON_LABELS:=1,"
                        : "a:b1,b:b3,guide:b5,leftshoulder:b9,leftstick:b7,leftx:a0,lefty:a1,rightshoulder:b10,start:b6,x:b0,"
                          "y:b2,misc2:b12,paddle1:b13,paddle3:b15,hint:!SDL_GAMECONTROLLER_USE_BUTTON_LABELS:=1,";
    default:
        return NULL;
    }
}

/* Gives SDL the driver's mapping before the virtual joystick, since SDL asks
   as it adds a joystick and keeps the answer. The row carries the CRC of the
   name, because the two halves of a Zwift Play differ in nothing else. A row
   SDL holds for the pad already stays: it is one the user made in PadForge. */
static bool add_mapping(struct host *host, SDL_GUID guid)
{
    SDL_GamepadMapping from;
    char row[1024], text[33];
    const char *known;
    char *held = SDL_GetGamepadMappingForGUID(guid);
    SDL_free(held);
    if (held)
        return true;

    SDL_GUIDToString(guid, text, sizeof(text));
    SDL_snprintf(row, sizeof(row), "%s,%s,", text, host->pad.name);
    SDL_zero(from);
    if (host->pad.driver->GetGamepadMapping && host->pad.driver->GetGamepadMapping(host->device, &from)) {
        /* The order SDL_PrivateGenerateAutomaticGamepadMapping writes them in */
        const struct {
            const char *name;
            const SDL_InputMapping *from;
        } fields[] = {
            { "a", &from.a }, { "b", &from.b }, { "x", &from.x }, { "y", &from.y },
            { "back", &from.back }, { "guide", &from.guide }, { "start", &from.start },
            { "leftstick", &from.leftstick }, { "rightstick", &from.rightstick },
            { "leftshoulder", &from.leftshoulder }, { "rightshoulder", &from.rightshoulder },
            { "dpup", &from.dpup }, { "dpdown", &from.dpdown }, { "dpleft", &from.dpleft }, { "dpright", &from.dpright },
            { "misc1", &from.misc1 }, { "misc2", &from.misc2 }, { "misc3", &from.misc3 },
            { "misc4", &from.misc4 }, { "misc5", &from.misc5 }, { "misc6", &from.misc6 },
            { "paddle1", &from.right_paddle1 }, { "paddle2", &from.left_paddle1 },
            { "paddle3", &from.right_paddle2 }, { "paddle4", &from.left_paddle2 },
            { "leftx", &from.leftx }, { "lefty", &from.lefty }, { "rightx", &from.rightx }, { "righty", &from.righty },
            { "lefttrigger", &from.lefttrigger }, { "righttrigger", &from.righttrigger },
            { "touchpad", &from.touchpad },
        };
        for (size_t i = 0; i < SDL_arraysize(fields); i++)
            add_field(row, sizeof(row), fields[i].name, fields[i].from);
    } else if ((known = switch2_row(guid.data[4] | guid.data[5] << 8, guid.data[8] | guid.data[9] << 8)) != NULL) {
        SDL_strlcat(row, known, sizeof(row));
    } else {
        return false;
    }
    return SDL_AddGamepadMapping(row) >= 0;
}

/* --- a controller comes and goes --- */

static void free_host(struct host *host)
{
    SDL_Joystick *pad = &host->pad;
    for (int i = 0; i < pad->ntouchpads; i++)
        SDL_free(pad->touchpads[i].fingers);
    SDL_free(pad->touchpads);
    SDL_free(pad->sensors);
    SDL_free(pad->axes);
    SDL_free(pad->buttons);
    SDL_free(pad->hats);
    SDL_free(pad->serial);
    if (pad->props)
        SDL_DestroyProperties(pad->props);
    SDL_DestroyJoystickDevice(host->device);   /* the pad's name and path are its */
    SDL_free(host);
}

static SDL_JoystickID attach(struct host *host)
{
    SDL_Joystick *pad = &host->pad;
    SDL_VirtualJoystickTouchpadDesc touchpads[4];
    SDL_VirtualJoystickSensorDesc sensors[4];
    SDL_VirtualJoystickDesc desc;
    const Uint8 signature = pad->guid.data[14];
    SDL_GUID guid;

    SDL_INIT_INTERFACE(&desc);
    if (pad->guid.data[4] && signature == 'h') {
        desc.type = SDL_JOYSTICK_TYPE_GAMEPAD;
    } else {
        desc.type = pad->guid.data[15];   /* 'l': the generic driver keeps the type there */
    }
    /* The generic driver's own key fills those bytes of a pad without IDs */
    if (pad->guid.data[6] == 0 && pad->guid.data[7] == 0 && pad->guid.data[10] == 0 && pad->guid.data[11] == 0) {
        desc.vendor_id = (Uint16)(pad->guid.data[4] | pad->guid.data[5] << 8);
        desc.product_id = (Uint16)(pad->guid.data[8] | pad->guid.data[9] << 8);
    }
    desc.naxes = (Uint16)pad->naxes;
    desc.nbuttons = (Uint16)pad->nbuttons;
    desc.nhats = (Uint16)pad->nhats;
    desc.name = pad->name;
    SDL_zeroa(touchpads);
    desc.ntouchpads = (Uint16)SDL_min(pad->ntouchpads, (int)SDL_arraysize(touchpads));
    for (int i = 0; i < desc.ntouchpads; i++)
        touchpads[i].nfingers = (Uint16)pad->touchpads[i].nfingers;
    desc.touchpads = touchpads;
    SDL_zeroa(sensors);
    desc.nsensors = (Uint16)SDL_min(pad->nsensors, (int)SDL_arraysize(sensors));
    for (int i = 0; i < desc.nsensors; i++) {
        sensors[i].type = pad->sensors[i].type;
        sensors[i].rate = pad->sensors[i].rate;
    }
    desc.sensors = sensors;
    desc.userdata = host;
    desc.Update = update;
    desc.SetPlayerIndex = set_player;
    desc.SendEffect = send_effect;
    if (desc.nsensors)
        desc.SetSensorsEnabled = set_sensors;
    /* SDL gives a virtual joystick the rumble capability for the function,
       and takes the function only here. The Switch 2 driver can open a pad
       before it has found its rumble and says so later, so its pads always
       have the function, which fails until then, and sdlble_rumble tells what
       is true. */
    if (pad->driver == &SDL_BLE_JoystickDriver || has_rumble(pad))
        desc.Rumble = rumble;

    /* The GUID SDL gives it (SDL_virtualjoystick.c 324) */
    guid = SDL_CreateJoystickGUID(SDL_HARDWARE_BUS_VIRTUAL, desc.vendor_id, desc.product_id, 0, NULL, pad->name, 'v', (Uint8)desc.type);
    add_mapping(host, guid);
    return SDL_AttachVirtualJoystick(&desc);
}

SDL_JoystickID SDL_AddJoystickDevice(SDL_JoystickDevice *device)
{
    struct host *host = SDL_calloc(1, sizeof(*host));
    SDL_JoystickID instance_id = 0;
    SDL_Joystick *pad;

    if (!host) {
        SDL_DestroyJoystickDevice(device);
        return 0;
    }
    SDL_LockJoysticks();
    if (!device->instance_id)
        device->instance_id = SDL_GetNextObjectID();
    host->device = device;
    pad = &host->pad;
    pad->instance_id = device->instance_id;
    pad->name = device->name;
    pad->path = device->path;
    pad->guid = device->guid;
    pad->driver = device->driver;
    pad->attached = true;
    pad->ref_count = 1;
    pad->battery_state = SDL_POWERSTATE_UNKNOWN;
    pad->battery_percent = -1;
    /* SDL gives a gamepad its player index as it adds the virtual joystick
       and sends it as it opens it. Until then the pad has one to come, so the
       driver need not turn its lights off. */
    host->player = 0;
    if (device->driver->Open(pad, device)) {
        pad->axes = SDL_calloc((size_t)pad->naxes + 1, sizeof(*pad->axes));
        pad->buttons = SDL_calloc((size_t)pad->nbuttons + 1, sizeof(*pad->buttons));
        pad->hats = SDL_calloc((size_t)pad->nhats + 1, sizeof(*pad->hats));
        if (pad->axes && pad->buttons && pad->hats) {
            /* SDL_OpenJoystick knows where the axes of an 'h' joystick rest */
            if (pad->guid.data[14] == 'h' && pad->naxes >= SDL_GAMEPAD_AXIS_COUNT) {
                pad->axes[SDL_GAMEPAD_AXIS_LEFT_TRIGGER].value = pad->axes[SDL_GAMEPAD_AXIS_LEFT_TRIGGER].zero = TRIGGER_REST;
                pad->axes[SDL_GAMEPAD_AXIS_RIGHT_TRIGGER].value = pad->axes[SDL_GAMEPAD_AXIS_RIGHT_TRIGGER].zero = TRIGGER_REST;
            }
            host->settling = 2;
            host->next = hosts;
            hosts = host;
            host->id = attach(host);
            if (host->id)
                instance_id = pad->instance_id;
        }
        if (!instance_id) {
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "BLE: no joystick for %s: %s", pad->name, SDL_GetError());
            if (hosts == host)
                hosts = host->next;
            device->driver->Close(pad);
        }
    }
    SDL_UnlockJoysticks();
    if (!instance_id)
        free_host(host);
    return instance_id;
}

static void remove_host(struct host *host)
{
    for (struct host **at = &hosts; *at; at = &(*at)->next) {
        if (*at == host) {
            (*at) = host->next;
            break;
        }
    }
    host->pad.driver->Close(&host->pad);
    SDL_DetachVirtualJoystick(host->id);
    free_host(host);
}

void SDL_RemoveJoystickDevice(SDL_JoystickID instance_id)
{
    SDL_LockJoysticks();
    struct host *host = host_with(instance_id);
    if (host)
        remove_host(host);
    SDL_UnlockJoysticks();
}

/* --- what the box's layer over SDL calls (sdlbox/ble.c) --- */

static SDL_JoystickDriver *const drivers[] = { &SDL_BLE_JoystickDriver, &SDL_BLEGATT_JoystickDriver };

void sdlble_start(void)
{
    SDL_LockJoysticks();
    for (size_t i = 0; i < SDL_arraysize(drivers); i++)
        drivers[i]->Init();
    SDL_UnlockJoysticks();
}

void sdlble_look(void)
{
    SDL_LockJoysticks();
    for (size_t i = 0; i < SDL_arraysize(drivers); i++)
        drivers[i]->DetectDevices();
    SDL_UnlockJoysticks();
}

/* SDL_QuitJoysticks closes every joystick before its driver quits */
void sdlble_stop(void)
{
    SDL_LockJoysticks();
    while (hosts)
        remove_host(hosts);
    for (size_t i = 0; i < SDL_arraysize(drivers); i++)
        drivers[i]->Quit();
    SDL_UnlockJoysticks();
}

/* The pad behind one of SDL's joysticks, under the lock */
static struct host *host_behind(SDL_JoystickID id)
{
    struct host *host = hosts;
    while (host && host->id != id)
        host = host->next;
    return id ? host : NULL;
}

/* The path and serial a driver gave the joystick with SDL's ID, or NULL. SDL
   has neither for a virtual joystick. */
const char *sdlble_path(SDL_JoystickID id)
{
    struct host *host = host_behind(id);
    return host ? host->pad.path : NULL;
}

const char *sdlble_serial(SDL_JoystickID id)
{
    struct host *host = host_behind(id);
    return host ? host->pad.serial : NULL;
}

/* These two are false for a joystick that is not the reader's */
bool sdlble_rumble(SDL_JoystickID id, bool *has)
{
    struct host *host = host_behind(id);
    if (!host)
        return false;
    (*has) = has_rumble(&host->pad);
    return true;
}

bool sdlble_power(SDL_JoystickID id, int *state, int *percent)
{
    struct host *host = host_behind(id);
    if (!host)
        return false;
    (*state) = host->pad.battery_state;
    (*percent) = host->pad.battery_percent;
    return true;
}
