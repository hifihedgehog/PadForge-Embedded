/* Reads joysticks through the box's own SDL library and prints what arrives,
   and sends the motors and the light on request. It is the reader a test
   compares the box with, and on the presented side it is the game.

   The SDL library is named on the command line and loaded at run time, so no
   SDL headers are needed. The declarations are those of the fork's
   include/SDL3 at 7bd9f13988.

   Lines on standard input:

     list                  every joystick with its path, buttons and firmware
     rumble LOW HIGH       the two main motors, 0 to 65535, on all joysticks
     triggers LEFT RIGHT   the two trigger motors
     hint NAME VALUE       SDL_SetHint while it runs
     rate SECONDS          counts reports by the left stick's X
     quit

   Usage: gip-see LIBRARY [VENDOR:PRODUCT] */
#include <dlfcn.h>
#include <fcntl.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

static void *library;
#define FN(result, name, ...) static result (*name)(__VA_ARGS__)
FN(bool, SDL_Init, uint32_t);
FN(void, SDL_Quit, void);
FN(bool, SDL_PollEvent, void *);
FN(bool, SDL_SetHint, const char *, const char *);
FN(const char *, SDL_GetError, void);
FN(void *, SDL_OpenJoystick, uint32_t);
FN(void, SDL_CloseJoystick, void *);
FN(const char *, SDL_GetJoystickPath, void *);
FN(const char *, SDL_GetJoystickName, void *);
FN(uint16_t, SDL_GetJoystickVendor, void *);
FN(uint16_t, SDL_GetJoystickProduct, void *);
FN(uint16_t, SDL_GetJoystickFirmwareVersion, void *);
FN(const char *, SDL_GetJoystickSerial, void *);
FN(int, SDL_GetNumJoystickButtons, void *);
FN(int, SDL_GetNumJoystickAxes, void *);
FN(bool, SDL_RumbleJoystick, void *, uint16_t, uint16_t, uint32_t);
FN(bool, SDL_RumbleJoystickTriggers, void *, uint16_t, uint16_t, uint32_t);

enum { MOST = 16 };
static struct
{
    void *handle;
    uint32_t id;
} open_pads[MOST];
static int only_vendor, only_product, counting, axis_events;
static double count_until, count_from;

static double now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec + (double)t.tv_nsec / 1e9;
}

static void find(void *at, const char *name)
{
    void *found = dlsym(library, name);
    if (!found) {
        fprintf(stderr, "no %s\n", name);
        exit(1);
    }
    memcpy(at, &found, sizeof found);
}

static void show(uint32_t id, void *pad)
{
    int version = SDL_GetJoystickFirmwareVersion(pad);
    const char *path = SDL_GetJoystickPath(pad), *serial = SDL_GetJoystickSerial(pad);
    unsigned check = 0;
    for (const char *c = serial; c && *c; c++)
        check = check * 31 + (unsigned char)*c;
    /* A real pad's serial number stays off the screen. Its check tells
       whether two readers were given the same one. */
    printf("%.4f pad %u %04x:%04x at %s, \"%s\", %d buttons, %d axes, firmware %d.%d, serial number's check %04x\n", now(), id, SDL_GetJoystickVendor(pad),
        SDL_GetJoystickProduct(pad), path ? path : "no path", SDL_GetJoystickName(pad), SDL_GetNumJoystickButtons(pad), SDL_GetNumJoystickAxes(pad),
        version >> 8, version & 0xFF, check & 0xFFFF);
}

static void take(char *line)
{
    int a = 0, b = 0, i;
    char name[128], value[128];
    line[strcspn(line, "\n")] = 0;
    if (!strcmp(line, "quit")) {
        SDL_Quit();
        exit(0);
    } else if (!strcmp(line, "list")) {
        for (i = 0; i < MOST; i++)
            if (open_pads[i].handle)
                show(open_pads[i].id, open_pads[i].handle);
    } else if (sscanf(line, "rumble %d %d", &a, &b) == 2 || sscanf(line, "triggers %d %d", &a, &b) == 2) {
        for (i = 0; i < MOST; i++)
            if (open_pads[i].handle) {
                bool ok = (line[0] == 'r' ? SDL_RumbleJoystick : SDL_RumbleJoystickTriggers)(open_pads[i].handle, (uint16_t)a, (uint16_t)b, 0xFFFFFFFF);
                printf("%.4f %s on pad %u: %s\n", now(), line, open_pads[i].id, ok ? "taken" : SDL_GetError());
            }
    } else if (sscanf(line, "hint %127s %127s", name, value) == 2) {
        printf("%.4f %s: %s\n", now(), line, SDL_SetHint(name, value) ? "set" : "not set");
    } else if (sscanf(line, "rate %d", &a) == 1) {
        counting = 1;
        axis_events = 0;
        count_from = now();
        count_until = count_from + a;
    } else {
        printf("not a line this program knows: %s\n", line);
    }
}

int main(int argc, char **argv)
{
    union
    {
        uint32_t type;
        uint8_t bytes[128];
        uint64_t whole;
    } event;
    char held[4096];
    size_t held_length = 0;
    double longest = 0, shown = 0;
    setvbuf(stdout, NULL, _IOLBF, 0);
    if (argc < 2 || !(library = dlopen(argv[1], RTLD_NOW))) {
        fprintf(stderr, "gip-see LIBRARY [VENDOR:PRODUCT]: %s\n", argc < 2 ? "no library" : dlerror());
        return 2;
    }
    if (argc > 2)
        sscanf(argv[2], "%x:%x", &only_vendor, &only_product);
#define FIND(name) find(&name, #name)
    FIND(SDL_Init); FIND(SDL_Quit); FIND(SDL_PollEvent); FIND(SDL_SetHint); FIND(SDL_GetError);
    FIND(SDL_OpenJoystick); FIND(SDL_CloseJoystick); FIND(SDL_GetJoystickPath); FIND(SDL_GetJoystickName);
    FIND(SDL_GetJoystickVendor); FIND(SDL_GetJoystickProduct); FIND(SDL_GetJoystickFirmwareVersion); FIND(SDL_GetJoystickSerial);
    FIND(SDL_GetNumJoystickButtons); FIND(SDL_GetNumJoystickAxes); FIND(SDL_RumbleJoystick); FIND(SDL_RumbleJoystickTriggers);
    double before = now();
    if (!SDL_Init(0x200)) { /* SDL_INIT_JOYSTICK, SDL_init.h */
        fprintf(stderr, "SDL_Init: %s\n", SDL_GetError());
        return 1;
    }
    printf("%.4f started, in %.0f ms\n", now(), (now() - before) * 1000);
    fcntl(0, F_SETFL, O_NONBLOCK);
    for (;;) {
        double from = now();
        while (SDL_PollEvent(&event)) {
            uint32_t which;
            int i;
            memcpy(&which, event.bytes + 16, 4);
            if (event.type == 0x605) {
                void *pad = SDL_OpenJoystick(which);
                if (!pad) {
                    printf("%.4f pad %u did not open: %s\n", now(), which, SDL_GetError());
                } else if (only_vendor && (SDL_GetJoystickVendor(pad) != only_vendor || SDL_GetJoystickProduct(pad) != only_product)) {
                    SDL_CloseJoystick(pad);
                } else {
                    for (i = 0; i < MOST && open_pads[i].handle; i++)
                        ;
                    if (i < MOST) {
                        open_pads[i].handle = pad;
                        open_pads[i].id = which;
                    }
                    show(which, pad);
                }
            } else if (event.type == 0x606) {
                for (i = 0; i < MOST; i++)
                    if (open_pads[i].handle && open_pads[i].id == which) {
                        SDL_CloseJoystick(open_pads[i].handle);
                        open_pads[i].handle = NULL;
                        printf("%.4f pad %u gone\n", now(), which);
                    }
            } else if (event.type == 0x603 || event.type == 0x604) {
                printf("%.4f pad %u button %d %s\n", now(), which, event.bytes[20], event.bytes[21] ? "down" : "up");
            } else if (event.type == 0x602) {
                printf("%.4f pad %u hat %d\n", now(), which, event.bytes[21]);
            } else if (event.type == 0x600) {
                int16_t value;
                memcpy(&value, event.bytes + 24, 2);
                if (counting && event.bytes[20] == 0)
                    axis_events++;
                else if (!counting)
                    printf("%.4f pad %u axis %d %d\n", now(), which, event.bytes[20], value);
            }
        }
        double pass = now() - from;
        if (pass > longest)
            longest = pass;
        if (counting && now() >= count_until) {
            printf("%.4f %.1f reports a second, longest pass %.1f ms\n", now(), axis_events / (now() - count_from), longest * 1000);
            counting = 0;
            longest = 0;
        }
        if (now() - shown > 5) {
            shown = now();
            if (longest > 0.005)
                printf("%.4f longest pass %.1f ms\n", now(), longest * 1000);
            longest = 0;
        }
        ssize_t n = read(0, held + held_length, sizeof held - 1 - held_length);
        if (n == 0) {
            SDL_Quit();
            return 0;
        }
        if (n > 0) {
            held_length += (size_t)n;
            held[held_length] = 0;
            char *start = held, *end;
            while ((end = strchr(start, '\n'))) {
                end[0] = 0;
                take(start);
                start = end + 1;
            }
            held_length = strlen(start);
            memmove(held, start, held_length + 1);
        }
        usleep(1000);
    }
}
