/* Says which rows of the community controller database the SDL fork's own rule
   leaves out in a Linux build. linuxrows.py builds and runs it.

   The rule is the fork's (build-scripts/gen_community_mappings.c 21-55 and
   820-838 at a322fcfced): a row is left out for a controller that
   controller_list.h lists, that a HIDAPI driver supports on any interface,
   that SDL types as a flight stick or a wheel, or that has vJoy's shared ID.
   The fork's generator asks it of the Windows rows, and this asks it of the
   rows it is given, with the same functions of the same static library. The
   shared library does not export them. HIDAPI_IsDeviceSupportedByAnyDriver
   answers for the platform it is built on (src/joystick/hidapi/
   SDL_hidapijoystick.c 496-535).

   Input: one line a row, "vendor product name" with the IDs in hex. Output:
   one line a row, "listed", "hidapi", "shape", "vjoy" or "kept". */
#include <SDL3/SDL.h>
#include <stdio.h>
#include <string.h>

#include "src/joystick/controller_type.h"
#include "src/joystick/controller_list.h"

/* In the static library: SDL_hidapijoystick_c.h and SDL_joystick_c.h. */
extern bool HIDAPI_IsDeviceSupportedByAnyDriver(Uint16 vendor_id, Uint16 product_id, Uint16 version, const char *name);
extern bool SDL_IsJoystickFlightStick(Uint16 vendor_id, Uint16 product_id);
extern bool SDL_IsJoystickWheel(Uint16 vendor_id, Uint16 product_id, Uint16 crc);

static bool Listed(Uint16 vendor, Uint16 product)
{
    size_t i;

    for (i = 0; i < SDL_arraysize(arrControllers); ++i) {
        if (arrControllers[i].m_unDeviceID == (((unsigned int)vendor << 16) | product)) {
            return true;
        }
    }
    return false;
}

int main(void)
{
    char line[1200];

    /* The flight stick and wheel lists load with the joystick subsystem. The
       HIDAPI backend stays off, so SDL opens no device through it. */
    SDL_SetHint(SDL_HINT_JOYSTICK_HIDAPI, "0");
    if (!SDL_Init(SDL_INIT_JOYSTICK)) {
        fprintf(stderr, "SDL_Init failed: %s\n", SDL_GetError());
        return 1;
    }
    /* The fork's generator stops on these two as well (691-701). */
    if (!SDL_IsJoystickFlightStick(0x044F, 0xB10A) || !SDL_IsJoystickWheel(0x046D, 0xC24F, 0)) {
        fprintf(stderr, "SDL's flight stick and wheel lists are not loaded.\n");
        return 1;
    }
    if (!HIDAPI_IsDeviceSupportedByAnyDriver(0x057E, 0x2073, 0, "Switch 2 GameCube Controller")) {
        fprintf(stderr, "The static library lacks the Switch 2 HIDAPI driver, which needs libusb.\n");
        return 1;
    }
    while (fgets(line, sizeof(line), stdin)) {
        unsigned int vendor, product;
        int at = 0;

        if (sscanf(line, "%x %x %n", &vendor, &product, &at) != 2 || at == 0) {
            fprintf(stderr, "Not a question: %s", line);
            return 1;
        }
        line[strcspn(line, "\r\n")] = '\0';
        if (Listed((Uint16)vendor, (Uint16)product)) {
            puts("listed");
        } else if (HIDAPI_IsDeviceSupportedByAnyDriver((Uint16)vendor, (Uint16)product, 0, &line[at])) {
            puts("hidapi");
        } else if (SDL_IsJoystickFlightStick((Uint16)vendor, (Uint16)product) || SDL_IsJoystickWheel((Uint16)vendor, (Uint16)product, 0)) {
            puts("shape");
        } else if (vendor == 0x1234 && product == 0xBEAD) {
            puts("vjoy");
        } else {
            puts("kept");
        }
    }
    SDL_Quit();
    return 0;
}
