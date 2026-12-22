/* Stands in for the SDL fork's src/SDL_internal.h, so the fork's Bluetooth LE
   drivers compile here unchanged (payload.sh puts them under joystick/).

   The drivers call SDL's own joystick core, which libSDL3 does not export.
   pads.c answers those calls for the pads it hands SDL as virtual joysticks.
   Three calls that libSDL3 does export take one of the core's joysticks, so
   the drivers reach pads.c for them too. */
#ifndef SDL_internal_h_
#define SDL_internal_h_

#include <math.h>
#include <string.h>

#include <SDL3/SDL.h>

#define SDL_JOYSTICK_BLE 1

extern Uint32 SDL_GetNextObjectID(void); /* SDL_utils_c.h 59 */

extern SDL_Joystick *ble_joystick_from_id(SDL_JoystickID id);
extern SDL_PropertiesID ble_joystick_properties(SDL_Joystick *joystick);
extern int ble_joystick_player(SDL_Joystick *joystick);
#define SDL_GetJoystickFromID ble_joystick_from_id
#define SDL_GetJoystickProperties ble_joystick_properties
#define SDL_GetJoystickPlayerIndex ble_joystick_player

#endif
