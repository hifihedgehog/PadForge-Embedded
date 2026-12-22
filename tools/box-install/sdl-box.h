// What the box's SDL library does differently from a plain Linux build of the
// SDL fork. sdl-build.sh puts this file in front of two of the fork's sources
// with the compiler's -include, so the fork's own files stay as they are.
//
// 1. SDL_hidapi_wii.c, with BOX_WII_DRIVER. The driver leaves the Motion Plus
//    off on Linux (WriteMotionPlus and ActivateMotionPlusWithMode test
//    SDL_PLATFORM_LINUX), because hid-wiimote drives the same accessory
//    there. The box keeps hid-wiimote away (padforge-embedded-modprobe.conf),
//    so SDL is the remote's only driver, as on Windows. SDL_internal.h comes
//    first here. The headers it brings still see the word, and the driver's
//    own two tests do not.
// 2. SDL_gamepad.c, with BOX_GAMEPAD. On Linux SDL_ShouldIgnoreGamepad hides
//    every device whose name ends in " Nunchuk", which is the name of
//    hid-wiimote's node for the extension. SDL's own driver names a remote
//    that holds a Nunchuk "Nintendo Wii Remote with Nunchuk", and the list
//    hid that one as well.
#include "SDL_internal.h"

#ifdef BOX_WII_DRIVER
#undef SDL_PLATFORM_LINUX
#endif

#ifdef BOX_GAMEPAD
static bool box_ends_in(const char *text, const char *end)
{
    return SDL_endswith(text, end) && SDL_strcmp(text, "Nintendo Wii Remote with Nunchuk") != 0;
}
#define SDL_endswith box_ends_in
#endif
