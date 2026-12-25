/* The ION iCade cabinet and pads in iCade mode. They pair as Bluetooth
   keyboards and type one letter when a control is pressed and another when
   it is released. On Windows the SDL fork's driver reads them
   (src/joystick/windows/SDL_icadejoystick.c at 7bd9f13988), and the fork
   builds it for Windows alone. This file does that driver's work on the box,
   around the same decoder, SDL_icade_proto.c, which holds no Windows call.

   The keyboards come from the shim's list, whose handles and paths
   PadForge's Raw Input listener reads too (winshim.c, BoxKeyboards), and are
   listed again when the shim's list changes or PadForge writes a hint. The
   records come from PadForge itself: its listener holds the keyboards, turns
   the driver's own reading off and passes each record to
   SDL_ICadeProcessRawKeyboard (RawInputListener.cs, ICadeFeed). So
   SDL_JOYSTICK_ICADE_RAWINPUT has nothing to turn on here.

   As in the driver, the cabinet needs no entry in
   SDL_JOYSTICK_ICADE_DEVICES, at most 8 devices are read at once, and a
   device that leaves lets every control go. The driver also sets aside a
   device SDL's ignore lists name. PadForge writes no such list, and SDL
   exports no call that asks one. */
#include "sdlbox.h"

#include <dlfcn.h>
#include <pthread.h>
#include <stdio.h>
#include <string.h>

#include "SDL_icade_proto.h"

#define MAX_DEVICES 8
#define MAX_KEYBOARDS 64

/* struct box_keyboard, as winshim.c gives it. */
struct keyboard
{
    void *handle;
    uint16_t vendor, product, version, reserved;
    char path[240];
};

static uint32_t (*list_keyboards)(struct keyboard *list, uint32_t count);
static uint32_t (*keyboard_changes)(void);

struct device
{
    struct pad pad; /* its first member, so a pad's pointer is its device's */
    SDL_ICadeLayout layout;
    uint16_t sent; /* the state SDL was last given */
    /* Under the lock. The handle is NULL while no device has the slot. */
    void *handle;
    uint16_t state;
};

/* PadForge's listener writes a state on its own thread and SDL's update
   reads it on another. The lock is never held across a call into SDL. */
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static struct device devices[MAX_DEVICES];

/* Set by a hint's callback, on whichever thread writes the hint. */
static int hints_changed;
/* The shim's count when the keyboards were last listed. Written under SDL's
   joystick lock. */
static uint32_t listed;

/* The driver's own call for a host that registers the keyboards itself
   (SDL_icadejoystick.c 1417). True when the handle is a device the layer
   decodes, which makes the record the joystick's. */
EXPORT bool SDL_ICadeProcessRawKeyboard(void *handle, uint16_t make_code, uint16_t flags)
{
    bool found = false;
    if (!handle)
        return false;
    pthread_mutex_lock(&lock);
    for (int i = 0; i < MAX_DEVICES && !found; i++)
        if (devices[i].handle == handle) {
            SDL_ICade_ApplyKey(&devices[i].state, make_code, flags);
            found = true;
        }
    pthread_mutex_unlock(&lock);
    return found;
}

/* Gives SDL the state. While a control is held it does so at each update,
   so a joystick PadForge closes and opens again shows what is held. */
static void send_state(struct pad *pad, SDL_Joystick *joystick)
{
    struct device *d = (struct device *)pad;
    pthread_mutex_lock(&lock);
    uint16_t state = d->state;
    pthread_mutex_unlock(&lock);
    if (!state && !d->sent)
        return;
    d->sent = state;
    SDL_SetJoystickVirtualHat(joystick, 0, SDL_ICade_GetHat(state));
    for (int i = 0; i < SDL_ICADE_BUTTONS; i++)
        SDL_SetJoystickVirtualButton(joystick, i, SDL_ICade_GetButton(state, i));
}

static void log_entry(void *userdata, const char *entry, size_t length, const char *reason)
{
    (void)userdata;
    SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "SDL_JOYSTICK_ICADE_DEVICES entry \"%.*s\" skipped: %s", (int)length, entry,
                reason);
}

/* The layout's buttons and the stick's hat, as a mapping's fields. The
   names follow SDL_ICadeSlot's order. */
static void write_mapping(SDL_ICadeLayout layout, char *text, size_t size)
{
    static const char *const names[SDL_ICADE_SLOT_COUNT] = { "a", "b", "x", "y", "back", "start", "leftshoulder",
                                                             "rightshoulder", "lefttrigger", "righttrigger" };
    size_t n = 0;
    for (int slot = 0; slot < SDL_ICADE_SLOT_COUNT; slot++) {
        int button = SDL_ICade_GetSlotButton(layout, (SDL_ICadeSlot)slot);
        if (button >= 0)
            n += (size_t)snprintf(text + n, size - n, "%s:b%d,", names[slot], button);
    }
    snprintf(text + n, size - n, "dpup:h0.1,dpright:h0.2,dpdown:h0.4,dpleft:h0.8,");
}

static void release(struct device *d)
{
    pthread_mutex_lock(&lock);
    d->handle = NULL;
    d->state = 0;
    pthread_mutex_unlock(&lock);
    pad_detach(&d->pad);
}

/* The name, type and IDs are the driver's (ICADE_CheckPresence, lines
   1000-1035). The records count once SDL has the joystick. */
static void take(struct device *d, const struct keyboard *k, SDL_ICadeLayout layout)
{
    memset(&d->pad, 0, sizeof d->pad);
    if (layout == SDL_ICADE_LAYOUT_CABINET) {
        snprintf(d->pad.name, sizeof d->pad.name, "ION iCade");
        d->pad.type = SDL_JOYSTICK_TYPE_ARCADE_STICK;
    } else {
        snprintf(d->pad.name, sizeof d->pad.name, "iCade Controller (0x%.4x/0x%.4x)", k->vendor, k->product);
        d->pad.type = SDL_JOYSTICK_TYPE_GAMEPAD;
    }
    write_mapping(layout, d->pad.mapping, sizeof d->pad.mapping);
    d->pad.path = keep_text(k->path);
    d->pad.vendor = k->vendor;
    d->pad.product = k->product;
    d->pad.buttons = SDL_ICADE_BUTTONS;
    d->pad.hats = 1;
    d->pad.update = send_state;
    d->layout = layout;
    d->sent = 0;
    if (!d->pad.path || !pad_attach(&d->pad))
        return;
    pthread_mutex_lock(&lock);
    d->state = 0;
    d->handle = k->handle;
    pthread_mutex_unlock(&lock);
}

/* Caller holds SDL's joystick lock. The keyboards against the hints, as the
   driver's ICADE_Classify does it: a device whose keyboard left or whose
   layout changed goes, and a keyboard newly read as an iCade takes a free
   slot with nothing held. */
static void list_again(void)
{
    static struct keyboard keyboards[MAX_KEYBOARDS];
    SDL_ICadeDeviceList pairs;
    const char *text = SDL_GetHint(SDL_HINT_JOYSTICK_ICADE_DEVICES);
    SDL_ICade_ParseDevices(text, text ? strlen(text) : 0, &pairs, log_entry, NULL);
    uint32_t count = SDL_GetHintBoolean(SDL_HINT_JOYSTICK_ICADE, true) ? list_keyboards(keyboards, MAX_KEYBOARDS) : 0;
    for (int i = 0; i < MAX_DEVICES; i++) {
        struct device *d = &devices[i];
        SDL_ICadeLayout layout = SDL_ICADE_LAYOUT_NONE;
        if (!d->handle)
            continue;
        for (uint32_t j = 0; j < count; j++)
            if (keyboards[j].handle == d->handle) {
                layout = SDL_ICade_Classify(keyboards[j].vendor, keyboards[j].product, &pairs);
                break;
            }
        if (layout != d->layout)
            release(d);
    }
    for (uint32_t j = 0; j < count; j++) {
        SDL_ICadeLayout layout = SDL_ICade_Classify(keyboards[j].vendor, keyboards[j].product, &pairs);
        struct device *slot = NULL;
        bool taken = false;
        if (layout == SDL_ICADE_LAYOUT_NONE)
            continue;
        for (int i = 0; i < MAX_DEVICES && !taken; i++) {
            taken = devices[i].handle == keyboards[j].handle;
            if (!slot && !devices[i].handle)
                slot = &devices[i];
        }
        if (taken)
            continue;
        if (!slot) {
            SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "iCade: more than %d devices, the rest are left alone", MAX_DEVICES);
            break;
        }
        take(slot, &keyboards[j], layout);
    }
}

static void hint_changed(void *userdata, const char *name, const char *old_value, const char *new_value)
{
    (void)userdata;
    (void)name;
    (void)old_value;
    (void)new_value;
    __atomic_store_n(&hints_changed, 1, __ATOMIC_RELEASE);
}

/* The hints' callbacks run once as they are added, so the first look lists
   the keyboards, and a device there now is a joystick when SDL_Init
   returns. SDL_Quit drops the callbacks. */
void icade_start(void)
{
    if (!list_keyboards) {
        void *shim = open_beside("libwinshim.so");
        if (shim) {
            keyboard_changes = (uint32_t (*)(void))dlsym(shim, "BoxKeyboardChanges");
            list_keyboards = (uint32_t (*)(struct keyboard *, uint32_t))dlsym(shim, "BoxKeyboards");
        }
        if (!list_keyboards || !keyboard_changes) {
            list_keyboards = NULL;
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "iCade: libwinshim.so gives no keyboard list, so none is read");
            return;
        }
    }
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_ICADE, hint_changed, NULL);
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_ICADE_DEVICES, hint_changed, NULL);
    icade_look();
}

/* Two reads that take no lock when nothing changed, which is nearly every
   call. The count is read before the list, so a keyboard that comes during
   the list is found by the next look. */
void icade_look(void)
{
    if (!list_keyboards)
        return;
    if (!__atomic_load_n(&hints_changed, __ATOMIC_ACQUIRE) &&
        keyboard_changes() == __atomic_load_n(&listed, __ATOMIC_RELAXED))
        return;
    SDL_LockJoysticks();
    int hints = __atomic_exchange_n(&hints_changed, 0, __ATOMIC_ACQ_REL);
    uint32_t changes = keyboard_changes();
    if (hints || changes != listed) {
        __atomic_store_n(&listed, changes, __ATOMIC_RELAXED);
        list_again();
    }
    SDL_UnlockJoysticks();
}

void icade_stop(void)
{
    SDL_LockJoysticks();
    for (int i = 0; i < MAX_DEVICES; i++)
        if (devices[i].handle)
            release(&devices[i]);
    SDL_UnlockJoysticks();
}
