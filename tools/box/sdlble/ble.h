/* What the files of the box's Bluetooth LE reader share.

   The SDL fork reads the Poke Ball Plus, the Daydream, Gear VR and Oculus Go
   controllers, the Guitar Hero Live guitar for iOS, the Zwift and Myo pads
   and the Switch 2 controllers over Bluetooth LE on Windows alone. Here its
   own two drivers and its protocol files run unchanged, and four files stand
   in for what is under them:

   pads.c    SDL's joystick core, which the drivers call and libSDL3 keeps to
             itself. Each pad goes to SDL as a virtual joystick.
   gatt.c    the drivers' transport, joystick/windows/SDL_ble_gatt.h, over
             the kernel's own Attribute Protocol socket.
   bus.c     BlueZ: which devices advertise, their addresses and bonds, and
             pairing.
   events.c  the two waitable events one driver uses. */
#ifndef BLE_BOX_H
#define BLE_BOX_H

#include "SDL_internal.h"

/* A device as BlueZ knows it */
struct ble_peer {
    Uint64 address;   /* the first byte as written is the highest of the six */
    Uint64 adapter;   /* the address of the radio that sees it */
    bool random;      /* its address type */
    bool paired;
    bool connected;
};

/* events.c. Milliseconds on the system's clock. SDL's own starts again from 0
   when PadForge starts SDL again, and these threads run on. */
Uint64 ble_ticks(void);

/* bus.c */
bool ble_bus_peer(Uint64 address, struct ble_peer *peer);
void ble_bus_quiet(bool quiet);   /* no search while a link is being made */
bool ble_bus_pair(Uint64 address, int milliseconds, SDL_AtomicInt *cancel);
bool ble_bus_unpair(Uint64 address, SDL_AtomicInt *cancel);
bool ble_bus_disconnect(Uint64 address, SDL_AtomicInt *cancel);

/* gatt.c */
bool ble_linked(Uint64 address);  /* true while a link of the reader's own is up or being made */

/* pads.c, what the library gives sdlbox/ble.c. The caller of the last four
   holds SDL's joystick lock. */
#define EXPORT __attribute__((visibility("default")))
EXPORT void sdlble_start(void);
EXPORT void sdlble_look(void);
EXPORT void sdlble_stop(void);
EXPORT const char *sdlble_path(SDL_JoystickID id);
EXPORT const char *sdlble_serial(SDL_JoystickID id);
EXPORT bool sdlble_rumble(SDL_JoystickID id, bool *has);
EXPORT bool sdlble_power(SDL_JoystickID id, int *state, int *percent);

#endif
