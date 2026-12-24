/* The Bluetooth LE controllers' reader, which is a library of its own beside
   this one (sdlble). It holds the SDL fork's Bluetooth LE drivers with what
   they call of SDL's own joystick core, and those names stay apart from this
   library's. Without the library the box runs on without the reader. */
#include "sdlbox.h"

#include <dlfcn.h>

static void (*start)(void), (*look)(void), (*stop)(void);
static const char *(*path)(SDL_JoystickID id), *(*serial)(SDL_JoystickID id);
static bool (*rumble)(SDL_JoystickID id, bool *has);
static bool (*power)(SDL_JoystickID id, int *state, int *percent);

void ble_start(void)
{
    static bool tried;
    if (!tried) {
        tried = true;
        void *library = open_beside("libsdlble.so");
        if (!library)
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "BLE: no reader: %s", dlerror());
        if (library) {
            start = dlsym(library, "sdlble_start");
            look = dlsym(library, "sdlble_look");
            stop = dlsym(library, "sdlble_stop");
            path = dlsym(library, "sdlble_path");
            serial = dlsym(library, "sdlble_serial");
            rumble = dlsym(library, "sdlble_rumble");
            power = dlsym(library, "sdlble_power");
        }
    }
    if (start)
        start();
}

void ble_look(void)
{
    if (look)
        look();
}

void ble_stop(void)
{
    if (stop)
        stop();
}

const char *ble_path(SDL_JoystickID id)
{
    const char *found = path ? path(id) : NULL;
    return found ? keep_text(found) : NULL;
}

const char *ble_serial(SDL_JoystickID id)
{
    const char *found = serial ? serial(id) : NULL;
    return found ? keep_text(found) : NULL;
}

bool ble_rumble(SDL_JoystickID id, bool *has)
{
    return rumble && rumble(id, has);
}

bool ble_power(SDL_JoystickID id, int *state, int *percent)
{
    return power && power(id, state, percent);
}
