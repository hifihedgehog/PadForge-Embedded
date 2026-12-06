/* Prints the C layout of SDL_hid_device_info and the SDL version, to compare
   with the managed mirror in PadForge.Engine's SdlHidEnumeration. */
#include <stddef.h>
#include <stdio.h>
#include <SDL3/SDL.h>

int main(void)
{
    int v = SDL_GetVersion();
    printf("C SDL_hid_device_info: size %zu, usage_page at %zu, next at %zu\n",
           sizeof(SDL_hid_device_info),
           offsetof(SDL_hid_device_info, usage_page),
           offsetof(SDL_hid_device_info, next));
    printf("SDL %d.%d.%d, revision %s\n", SDL_VERSIONNUM_MAJOR(v), SDL_VERSIONNUM_MINOR(v),
           SDL_VERSIONNUM_MICRO(v), SDL_GetRevision());
    return 0;
}
