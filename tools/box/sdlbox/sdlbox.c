/* The box's layer between PadForge and SDL. The box loads it under SDL's
   name (model/BoxCore.cs, Resolve), so PadForge's calls into SDL3 reach SDL
   through it. It needs libSDL3.so.0 and defines one function, so every
   other call is SDL's own: dlsym on a library dlopen loaded searches that
   library, then the libraries it needs, breadth first (dlsym(3)).

   SDL_GetHapticFeatures leaves out SDL_HAPTIC_LEFTRIGHT for a device that
   lists SDL_HAPTIC_CONSTANT. Linux adds rumble to any device that lists
   periodic effects (drivers/input/ff-core.c 326-328 at rpi-6.18.y c9052a6),
   SDL's Linux haptic code lists that rumble as left-right
   (src/haptic/linux/SDL_syshaptic.c 114 at the SDL fork's a322fcfced), and
   PadForge closes the haptic device of a controller that has SDL's rumble
   and left-right, as a gamepad's (PadForge.Engine/Common/SdlDeviceWrapper.cs
   1080-1089). Only force feedback drivers list constant force,
   so a wheel or a joystick keeps its haptic device and PadForge picks its
   effects from sine or constant force, as on Windows, where SDL lists
   left-right for no device. PadForge and
   SDL do not change. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdint.h>

/* include/SDL3/SDL_haptic.h 192 and 317 at a322fcfced. */
#define SDL_HAPTIC_CONSTANT (1u << 0)
#define SDL_HAPTIC_LEFTRIGHT (1u << 11)

typedef struct SDL_Haptic SDL_Haptic;
typedef uint32_t (*features_fn)(SDL_Haptic *haptic);

/* SDL_GetHapticFeatures (SDL_haptic.h 1171): SDL's own answer, found in the
   SDL library this one needs, less left-right beside constant force. SDL
   answers 0 on a failure, and so does this when SDL's function cannot be
   found. Two threads that find it at once store the same pointer. */
__attribute__((visibility("default"))) uint32_t SDL_GetHapticFeatures(SDL_Haptic *haptic)
{
    static features_fn real;
    if (!real) {
        void *sdl = dlopen("libSDL3.so.0", RTLD_NOW | RTLD_NOLOAD);
        if (sdl)
            real = (features_fn)dlsym(sdl, "SDL_GetHapticFeatures");
    }
    if (!real)
        return 0;
    uint32_t features = real(haptic);
    if (features & SDL_HAPTIC_CONSTANT)
        features &= ~SDL_HAPTIC_LEFTRIGHT;
    return features;
}
