/* Stands in for the SDL fork's src/SDL_internal.h, so the fork's I-Force
   haptic driver compiles here unchanged (payload.sh puts it in this folder).
   The driver calls only what libSDL3 exports. The stand-in two folders up
   sends some of those calls to the Bluetooth LE reader, so this one takes its
   place for the files of this folder. The two defines are the ones the driver
   asks for. */
#ifndef SDL_internal_h_
#define SDL_internal_h_

#include <SDL3/SDL.h>

#define SDL_JOYSTICK_HIDAPI 1
#define SDL_JOYSTICK_SERIAL 1

#endif
