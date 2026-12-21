/* Checks the layer's readers (icade.c and usio.c) against the box's own SDL,
   without the box's program. The iCade's letters come from a made-up
   keyboard list in the shim's place, and the Namco USIO is a stand-in on the
   board's own USB host (tools/linux-probe/usio-board.c).

   In one folder: libsdlbox.so as install.sh builds it, libSDL3.so.0, and

     gcc -DSHIM -shared -fPIC -o libwinshim.so sdlbox-test.c
     gcc -o sdlbox-test sdlbox-test.c -L. -l:libsdlbox.so -l:libSDL3.so.0 -l:libwinshim.so -lpthread -Wl,-rpath,'$ORIGIN'
     gcc -pthread -o usio-board usio-board.c

   Then ./sdlbox-test icade, and as root with raw_gadget and dummy_hcd
   loaded, ./sdlbox-test usio. */
#define _GNU_SOURCE
#include "sdlbox.h"

#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

struct keyboard
{
    void *handle;
    uint16_t vendor, product, version, reserved;
    char path[240];
};

#ifdef SHIM

static struct keyboard keyboards[64];
static uint32_t listed, changes;

uint32_t BoxKeyboardChanges(void)
{
    return __atomic_load_n(&changes, __ATOMIC_ACQUIRE);
}

uint32_t BoxKeyboards(struct keyboard *list, uint32_t count)
{
    uint32_t n = listed < count ? listed : count;
    memcpy(list, keyboards, n * sizeof *list);
    return n;
}

void fake_clear(void)
{
    listed = 0;
    __atomic_add_fetch(&changes, 1, __ATOMIC_RELEASE);
}

void fake_add(uintptr_t handle, uint16_t vendor, uint16_t product, const char *path)
{
    struct keyboard *k = &keyboards[listed++];
    memset(k, 0, sizeof *k);
    k->handle = (void *)handle;
    k->vendor = vendor;
    k->product = product;
    snprintf(k->path, sizeof k->path, "%s", path);
    __atomic_add_fetch(&changes, 1, __ATOMIC_RELEASE);
}

#else

void fake_clear(void);
void fake_add(uintptr_t handle, uint16_t vendor, uint16_t product, const char *path);

typedef struct SDL_Gamepad SDL_Gamepad;
bool SDL_Init(uint32_t flags);
void SDL_Quit(void);
void SDL_UpdateJoysticks(void);
void SDL_PumpEvents(void);
SDL_JoystickID *SDL_GetJoysticks(int *count);
const char *SDL_GetJoystickNameForID(SDL_JoystickID id);
const char *SDL_GetJoystickPathForID(SDL_JoystickID id);
const char *SDL_GetJoystickPath(SDL_Joystick *joystick);
uint16_t SDL_GetJoystickVendorForID(SDL_JoystickID id);
uint16_t SDL_GetJoystickProductForID(SDL_JoystickID id);
int SDL_GetJoystickTypeForID(SDL_JoystickID id);
bool SDL_IsGamepad(SDL_JoystickID id);
SDL_Gamepad *SDL_OpenGamepad(SDL_JoystickID id);
void SDL_CloseGamepad(SDL_Gamepad *gamepad);
SDL_Joystick *SDL_GetGamepadJoystick(SDL_Gamepad *gamepad);
bool SDL_GetGamepadButton(SDL_Gamepad *gamepad, int button);
int16_t SDL_GetGamepadAxis(SDL_Gamepad *gamepad, int axis);
char *SDL_GetGamepadMapping(SDL_Gamepad *gamepad);
SDL_Joystick *SDL_OpenJoystick(SDL_JoystickID id);
void SDL_CloseJoystick(SDL_Joystick *joystick);
bool SDL_JoystickConnected(SDL_Joystick *joystick);
bool SDL_GetJoystickButton(SDL_Joystick *joystick, int button);
uint8_t SDL_GetJoystickHat(SDL_Joystick *joystick, int hat);
int16_t SDL_GetJoystickAxis(SDL_Joystick *joystick, int axis);
int SDL_GetNumJoystickAxes(SDL_Joystick *joystick);
int SDL_GetNumJoystickButtons(SDL_Joystick *joystick);
int SDL_GetNumJoystickHats(SDL_Joystick *joystick);
bool SDL_SetHint(const char *name, const char *value);
bool SDL_PollEvent(void *event);
bool SDL_ICadeProcessRawKeyboard(void *handle, uint16_t make_code, uint16_t flags);

#define JOYSTICK_AND_GAMEPAD 0x00002200u
#define SDL_EVENT_JOYSTICK_BUTTON_DOWN 0x603

static int passed, failed;

static void check(bool ok, const char *what)
{
    if (ok)
        passed++;
    else {
        failed++;
        printf("FAILED: %s\n", what);
    }
}

static double seconds(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec + (double)t.tv_nsec / 1e9;
}

static int count_joysticks(void)
{
    int n = 0;
    SDL_free(SDL_GetJoysticks(&n));
    return n;
}

static SDL_JoystickID named(const char *name)
{
    int n = 0;
    SDL_JoystickID found = 0, *all = SDL_GetJoysticks(&n);
    for (int i = 0; i < n && !found; i++)
        if (!strcmp(SDL_GetJoystickNameForID(all[i]), name))
            found = all[i];
    SDL_free(all);
    return found;
}

static bool path_is(SDL_JoystickID id, const char *path)
{
    const char *p = SDL_GetJoystickPathForID(id);
    return p && !strcmp(p, path);
}

static bool maps(SDL_Gamepad *gamepad, const char *field)
{
    char *mapping = SDL_GetGamepadMapping(gamepad);
    bool has = mapping && strstr(mapping, field);
    SDL_free(mapping);
    return has;
}

static void time_updates(const char *what)
{
    double start = seconds();
    for (int i = 0; i < 20000; i++)
        SDL_UpdateJoysticks();
    printf("%s: %.2f us an update\n", what, (seconds() - start) / 20000 * 1e6);
}

/* The iCade. Each control's letters are w e, d c, x z, a q, y t, h r, u f,
   j n, i m, k p, o g and l v, here as set 1 make codes. */
#define CABINET "\\\\?\\HID#{00001124-0000-1000-8000-00805f9b34fb}_VID&000215e4_PID&0132#0000aaaa&0&0000#{884b96c3-56ef-11d1-bc8c-00a0c91405dd}"
#define PAD "\\\\?\\HID#{00001124-0000-1000-8000-00805f9b34fb}_VID&00021234_PID&5678#0000bbbb&0&0000#{884b96c3-56ef-11d1-bc8c-00a0c91405dd}"
#define PAD_NAME "iCade Controller (0x1234/0x5678)"
static const uint16_t presses[12] = { 0x11, 0x20, 0x2D, 0x1E, 0x15, 0x23, 0x16, 0x24, 0x17, 0x25, 0x18, 0x26 };
static const uint16_t releases[12] = { 0x12, 0x2E, 0x2C, 0x10, 0x14, 0x13, 0x21, 0x31, 0x32, 0x19, 0x22, 0x2F };

static bool type(uintptr_t keyboard, uint16_t make)
{
    bool taken = SDL_ICadeProcessRawKeyboard((void *)keyboard, make, 0);
    return SDL_ICadeProcessRawKeyboard((void *)keyboard, make, 1) && taken;
}

static int stop;

static void *type_on(void *unused)
{
    (void)unused;
    while (!__atomic_load_n(&stop, __ATOMIC_ACQUIRE)) {
        type(0x100, presses[4]);
        usleep(300);
        type(0x100, releases[4]);
        usleep(300);
    }
    return NULL;
}

static void check_icade(void)
{
    static const int hats[4] = { 1, 2, 4, 8 };
    /* A to H, as SDL's gamepad buttons, with a trigger as less its axis */
    static const int on_cabinet[8] = { 2, 0, 3, 1, 10, -5, 9, -4 }, on_pad[8] = { 4, 9, 6, 10, 3, 0, 1, 2 };
    char what[64];
    check(!type(0x100, 0), "nothing taken before SDL_Init");
    fake_add(0x100, 0x15E4, 0x0132, CABINET);
    fake_add(0x104, 0x046D, 0xC31C, "a keyboard");
    fake_add(0x108, 0x1234, 0x5678, PAD);
    check(SDL_Init(JOYSTICK_AND_GAMEPAD), "SDL_Init");
    int before = count_joysticks();
    SDL_JoystickID cabinet = named("ION iCade");
    check(cabinet && !named(PAD_NAME), "the cabinet alone is a joystick when SDL_Init returns");
    check(SDL_GetJoystickVendorForID(cabinet) == 0x15E4 && SDL_GetJoystickProductForID(cabinet) == 0x0132 &&
          SDL_GetJoystickTypeForID(cabinet) == SDL_JOYSTICK_TYPE_ARCADE_STICK, "the cabinet's IDs and type");
    check(path_is(cabinet, CABINET) && SDL_IsGamepad(cabinet), "the cabinet's path and mapping");
    check(type(0x100, 0) && !type(0x104, 0) && !type(0x108, 0), "only the cabinet's letters are taken");
    SDL_Gamepad *g = SDL_OpenGamepad(cabinet);
    SDL_Joystick *j = SDL_GetGamepadJoystick(g);
    check(SDL_GetJoystickPath(j) && !strcmp(SDL_GetJoystickPath(j), CABINET), "the open joystick's path");
    check(SDL_GetNumJoystickButtons(j) == 8 && SDL_GetNumJoystickHats(j) == 1 && !SDL_GetNumJoystickAxes(j), "its controls");
    for (int i = 0; i < 12; i++) {
        for (int down = 1; down >= 0; down--) {
            type(0x100, down ? presses[i] : releases[i]);
            SDL_UpdateJoysticks();
            snprintf(what, sizeof what, "the cabinet's control %d, %s", i, down ? "held" : "let go");
            int to = i < 4 ? 0 : on_cabinet[i - 4];
            if (i < 4)
                check(SDL_GetJoystickHat(j, 0) == (down ? hats[i] : 0), what);
            else
                check(SDL_GetJoystickButton(j, i - 4) == !!down &&
                      (to >= 0 ? SDL_GetGamepadButton(g, to) : SDL_GetGamepadAxis(g, -to) != 0) == !!down, what);
        }
    }
    type(0x104, presses[4]);
    type(0x108, presses[4]);
    SDL_UpdateJoysticks();
    check(!SDL_GetJoystickButton(j, 0), "another keyboard's letters move nothing");
    type(0x100, presses[4]);
    SDL_UpdateJoysticks();
    SDL_CloseGamepad(g);
    SDL_UpdateJoysticks();
    g = SDL_OpenGamepad(cabinet);
    j = SDL_GetGamepadJoystick(g);
    SDL_UpdateJoysticks();
    check(SDL_GetJoystickButton(j, 0), "a held control shows after the joystick is opened again");
    type(0x100, releases[4]);

    SDL_LockJoysticks();
    SDL_SetHint(SDL_HINT_JOYSTICK_ICADE_DEVICES, "0x1234/0x5678");
    SDL_UnlockJoysticks();
    SDL_UpdateJoysticks();
    SDL_JoystickID pad = named(PAD_NAME);
    check(pad && count_joysticks() == before + 1 && SDL_JoystickConnected(j), "a listed pad joins the cabinet");
    check(SDL_GetJoystickTypeForID(pad) == SDL_JOYSTICK_TYPE_GAMEPAD && path_is(pad, PAD), "its type and path");
    SDL_Gamepad *p = SDL_OpenGamepad(pad);
    for (int i = 0; i < 8; i++) {
        type(0x108, presses[4 + i]);
        SDL_PumpEvents();
        bool held = SDL_GetGamepadButton(p, on_pad[i]);
        type(0x108, releases[4 + i]);
        SDL_PumpEvents();
        snprintf(what, sizeof what, "the pad's button %d", i);
        check(held && !SDL_GetGamepadButton(p, on_pad[i]), what);
    }
    type(0x108, presses[5]);
    SDL_UpdateJoysticks();
    SDL_SetHint(SDL_HINT_JOYSTICK_ICADE_DEVICES, "");
    SDL_UpdateJoysticks();
    check(!named(PAD_NAME) && !type(0x108, 0), "the pad is a keyboard again");
    check(!SDL_JoystickConnected(SDL_GetGamepadJoystick(p)) && !SDL_GetJoystickButton(SDL_GetGamepadJoystick(p), 1),
          "its joystick left with nothing held");
    SDL_CloseGamepad(p);

    fake_clear();
    SDL_UpdateJoysticks();
    check(!named("ION iCade") && !SDL_JoystickConnected(j) && !type(0x100, 0), "the cabinet left");
    SDL_CloseGamepad(g);
    SDL_AddGamepadMapping("ff000000e41500003201000000007603,*,a:b7,b:b6,");
    fake_add(0x10C, 0x15E4, 0x0132, CABINET);
    SDL_PumpEvents();
    g = SDL_OpenGamepad(named("ION iCade"));
    check(g && maps(g, "a:b7") && !maps(g, "dpup"), "it comes back, and the user's own mapping of it stays");
    SDL_CloseGamepad(g);
    SDL_SetHint(SDL_HINT_JOYSTICK_ICADE, "0");
    SDL_UpdateJoysticks();
    check(!named("ION iCade"), "the driver's hint off");
    SDL_SetHint(SDL_HINT_JOYSTICK_ICADE, "1");
    SDL_UpdateJoysticks();
    check(named("ION iCade"), "and on");
    before = count_joysticks();
    for (uintptr_t i = 0; i < 9; i++)
        fake_add(0x200 + 4 * i, 0x15E4, 0x0132, CABINET);
    SDL_UpdateJoysticks();
    check(count_joysticks() == before + 7, "eight at most");
    SDL_Quit();
    check(!type(0x10C, 0), "nothing taken after SDL_Quit");

    fake_clear();
    fake_add(0x100, 0x15E4, 0x0132, CABINET);
    check(SDL_Init(JOYSTICK_AND_GAMEPAD), "SDL_Init again");
    g = SDL_OpenGamepad(named("ION iCade"));
    j = SDL_GetGamepadJoystick(g);
    pthread_t thread;
    pthread_create(&thread, NULL, type_on, NULL);
    int turns = 0;
    bool was = false;
    for (int i = 0; i < 2000; i++) {
        SDL_UpdateJoysticks();
        bool is = SDL_GetJoystickButton(j, 0);
        turns += is != was;
        was = is;
        usleep(300);
    }
    __atomic_store_n(&stop, 1, __ATOMIC_RELEASE);
    pthread_join(thread, NULL);
    check(turns > 100, "letters typed on another thread arrive");
    time_updates("with the cabinet at rest");
    SDL_CloseGamepad(g);
    SDL_Quit();
}

/* The Namco USIO. The registers and their bits are the protocol source's
   (SDL_hidapi_usio_proto.c). */
static FILE *board;

static void plug(const char *product)
{
    char line[64];
    snprintf(line, sizeof line, "./usio-board %s", product);
    board = popen(line, "w");
    setvbuf(board, NULL, _IOLBF, 0);
}

#define UNTIL(condition, milliseconds) ({                                   \
    double end_ = seconds() + (milliseconds) / 1000.0;                      \
    bool met_ = false;                                                      \
    while (!(met_ = (condition)) && seconds() < end_) {                     \
        SDL_UpdateJoysticks();                                              \
        usleep(1000);                                                       \
    }                                                                       \
    met_; })

static void updates(int milliseconds)
{
    UNTIL(false, milliseconds);
}

static void *pump(void *unused)
{
    (void)unused;
    while (!__atomic_load_n(&stop, __ATOMIC_ACQUIRE)) {
        SDL_PumpEvents();
        usleep(100);
    }
    return NULL;
}

/* The presses of one button of a joystick since the last call, from SDL's
   events, since a coin holds its button for a single reply. */
static int button_events(SDL_JoystickID id, int button)
{
    union
    {
        uint32_t type;
        struct
        {
            uint32_t type, reserved;
            uint64_t timestamp;
            SDL_JoystickID which;
            uint8_t button, down;
        } press;
        uint8_t all[128];
    } event;
    int n = 0;
    while (SDL_PollEvent(&event))
        n += event.type == SDL_EVENT_JOYSTICK_BUTTON_DOWN && event.press.which == id && event.press.button == button;
    return n;
}

static void check_taiko(SDL_JoystickID p1, SDL_JoystickID p2)
{
    static const uint16_t panel[5] = { 0x0200, 0x2000, 0x1000, 0x4000, 0x0080 };
    char what[64];
    check(SDL_GetJoystickVendorForID(p1) == 0x0B9A && SDL_GetJoystickProductForID(p1) == 0x0910 &&
          SDL_GetJoystickTypeForID(p1) == 7 && !SDL_IsGamepad(p1), "the drums' IDs and type, and no mapping");
    const char *path = SDL_GetJoystickPathForID(p1);
    printf("path %s\n", path ? path : "none");
    check(path && strstr(path, ":1.0") && path_is(p2, path), "both drums have the board's path");
    SDL_Joystick *d1 = SDL_OpenJoystick(p1), *d2 = SDL_OpenJoystick(p2);
    check(SDL_GetNumJoystickAxes(d1) == 4 && SDL_GetNumJoystickButtons(d1) == 10 && !SDL_GetNumJoystickHats(d1) &&
          SDL_GetNumJoystickAxes(d2) == 4 && SDL_GetNumJoystickButtons(d2) == 4, "the drums' controls");
    for (int i = 0; i < 8; i++) {
        SDL_Joystick *d = i < 4 ? d1 : d2, *other = i < 4 ? d2 : d1;
        fprintf(board, "set %x 00 20\n", 0x10A0 + 2 * i);
        snprintf(what, sizeof what, "drum %d's pad %d", i / 4 + 1, i % 4);
        check(UNTIL(SDL_GetJoystickButton(d, i % 4), 200) && SDL_GetJoystickAxis(d, i % 4) == 0x1000 &&
              !SDL_GetJoystickButton(other, i % 4), what);
        fprintf(board, "set %x ff 0b\n", 0x10A0 + 2 * i);
        check(UNTIL(!SDL_GetJoystickButton(d, i % 4), 200) && SDL_GetJoystickAxis(d, i % 4) == 0x05FF, "below the hit");
        fprintf(board, "set %x 00 00\n", 0x10A0 + 2 * i);
        check(UNTIL(!SDL_GetJoystickAxis(d, i % 4), 200), "at rest");
    }
    for (int i = 0; i < 5; i++) {
        fprintf(board, "set 1080 %x %x\n", panel[i] & 0xFF, panel[i] >> 8);
        snprintf(what, sizeof what, "the panel's button %d", i);
        bool held = UNTIL(SDL_GetJoystickButton(d1, 4 + i), 200);
        fprintf(board, "set 1080 0 0\n");
        check(held && UNTIL(!SDL_GetJoystickButton(d1, 4 + i), 200), what);
    }

    pthread_t thread;
    updates(50);
    button_events(p1, 9);
    fprintf(board, "set 1090 3\n");
    updates(100);
    check(button_events(p1, 9) == 3, "three coins are three presses");
    pthread_create(&thread, NULL, pump, NULL);
    int coins = 0;
    for (int i = 0; i < 20; i++) {
        fprintf(board, "set 1090 %x\n", 13 + 10 * i);
        updates(50);
        coins += button_events(p1, 9);
    }
    __atomic_store_n(&stop, 1, __ATOMIC_RELEASE);
    pthread_join(thread, NULL);
    printf("%d of 200 coins\n", coins);
    check(coins == 200, "200 coins with another thread's updates between");

    fprintf(board, "count\n");
    updates(1000);
    fprintf(board, "count\n");
    fprintf(board, "set 10a0 0 20 0 0 0 0 0 0 0 20\n");
    UNTIL(SDL_GetJoystickButton(d1, 0) && SDL_GetJoystickButton(d2, 0), 200);
    SDL_CloseJoystick(d1);
    d1 = SDL_OpenJoystick(p1);
    SDL_UpdateJoysticks();
    check(SDL_GetJoystickButton(d1, 0), "a held pad shows after the joystick is opened again");
    time_updates("with a drum's pad held");
    fprintf(board, "mute 1\n");
    double start = seconds();
    check(UNTIL(!SDL_JoystickConnected(d1), 1500), "a board that stops answering leaves");
    printf("left after %.0f ms\n", (seconds() - start) * 1000);
    /* SDL takes the first value it gets from an axis as its rest, so only
       the drum opened at rest has its axis go back to 0. */
    check(!SDL_GetJoystickButton(d1, 0) && !SDL_GetJoystickButton(d2, 0) && !SDL_GetJoystickAxis(d2, 0), "with nothing held");
    SDL_CloseJoystick(d1);
    SDL_CloseJoystick(d2);
    fprintf(board, "mute 0\nset 10a0 0 0 0 0 0 0 0 0 0 0\n");
    check(UNTIL(named("Namco USIO Taiko Drum P1"), 1500), "and comes back when it answers");
}

static void check_tekken(void)
{
    static const uint32_t bits[6] = { 0x00020000, 0x00010000, 0x40000000, 0x20000000, 0x80000000, 0x00800000 };
    static const uint32_t hats[4] = { 0x00200000, 0x00040000, 0x00100000, 0x00080000 };
    static const int on_gamepad[6] = { 2, 3, 0, 1, 10, 6 };
    SDL_JoystickID last = 0;
    char what[64];
    for (int i = 0; i < 4; i++) {
        snprintf(what, sizeof what, "Namco USIO Tekken P%d", i + 1);
        SDL_JoystickID id = 0;
        check(UNTIL((id = named(what)) != 0, 1000) && id > last && SDL_IsGamepad(id) &&
              SDL_GetJoystickTypeForID(id) == SDL_JOYSTICK_TYPE_ARCADE_STICK, what);
        last = id;
        SDL_Gamepad *g = SDL_OpenGamepad(id);
        SDL_Joystick *j = SDL_GetGamepadJoystick(g);
        check(SDL_GetNumJoystickButtons(j) == (i % 2 ? 6 : 9) && SDL_GetNumJoystickHats(j) == 1, "its controls");
        for (int b = 0; b < 10; b++) {
            uint64_t word = (uint64_t)(b < 6 ? bits[b] : hats[b - 6]) << (i % 2 ? 24 : 0);
            fprintf(board, "set %x", i < 2 ? 0x1100 : 0x1080);
            for (int k = 0; k < 8; k++)
                fprintf(board, " %x", (unsigned)(word >> 8 * k & 0xFF));
            fprintf(board, "\n");
            snprintf(what, sizeof what, "Tekken player %d's control %d", i + 1, b);
            check(b < 6 ? UNTIL(SDL_GetJoystickButton(j, b), 200) && SDL_GetGamepadButton(g, on_gamepad[b])
                        : UNTIL(SDL_GetJoystickHat(j, 0) == 1 << (b - 6), 200), what);
        }
        fprintf(board, "set %x 0 0 0 0 0 0 0 0\n", i < 2 ? 0x1100 : 0x1080);
        check(UNTIL(!SDL_GetJoystickHat(j, 0), 200), "at rest");
        SDL_CloseGamepad(g);
    }
}

static void check_usio(void)
{
    SDL_JoystickID p1 = 0;
    time_t began = time(NULL);
    fake_clear();
    check(SDL_Init(JOYSTICK_AND_GAMEPAD), "SDL_Init");
    int before = count_joysticks();
    time_updates("with no board");
    plug("0910");
    double start = seconds();
    check(UNTIL((p1 = named("Namco USIO Taiko Drum P1")) != 0, 3000), "a board that is plugged in comes");
    printf("came after %.0f ms\n", (seconds() - start) * 1000);
    check(count_joysticks() == before + 2, "two drums");
    if (!p1)
        return;
    check_taiko(p1, named("Namco USIO Taiko Drum P2"));

    /* PadForge's change of layout: the driver's hint off for one update and
       on for the next (InputManager.cs, AdvanceUsioReopen). */
    SDL_SetHint(SDL_HINT_JOYSTICK_HIDAPI_USIO_LAYOUT, "tekken");
    SDL_SetHint(SDL_HINT_JOYSTICK_HIDAPI_USIO, "0");
    SDL_UpdateJoysticks();
    check(count_joysticks() == before, "the driver's hint off");
    SDL_SetHint(SDL_HINT_JOYSTICK_HIDAPI_USIO, "1");
    SDL_UpdateJoysticks();
    check_tekken();

    SDL_Joystick *j = SDL_OpenJoystick(named("Namco USIO Tekken P1"));
    fprintf(board, "set 1100 0 0 2\n");
    check(UNTIL(SDL_GetJoystickButton(j, 0), 200), "held as it leaves");
    pclose(board);
    check(UNTIL(!SDL_JoystickConnected(j), 1000) && !SDL_GetJoystickButton(j, 0) && count_joysticks() == before,
          "an unplugged board leaves with nothing held");
    SDL_CloseJoystick(j);
    plug("0910");
    check(UNTIL(named("Namco USIO Tekken P4"), 3000), "it comes back");
    SDL_Quit();
    check(SDL_Init(JOYSTICK_AND_GAMEPAD) && UNTIL(named("Namco USIO Taiko Drum P1"), 1000),
          "a board there at SDL_Init, in the first layout, since SDL_Quit clears the hints");
    pclose(board);
    check(UNTIL(count_joysticks() == before, 1000), "gone");

    plug("0900");
    fprintf(board, "set 1800 0\n");
    updates(1500);
    check(count_joysticks() == before, "a 0900 that is not a USIO is left alone");
    pclose(board);
    updates(200);
    plug("0900");
    check(UNTIL(named("Namco USIO Taiko Drum P1"), 3000), "a 0900 that is one is read");
    pclose(board);
    updates(200);
    SDL_Quit();
    printf("%ld s\n", (long)(time(NULL) - began));
}

int main(int argc, char **argv)
{
    SDL_SetHint("SDL_JOYSTICK_ALLOW_BACKGROUND_EVENTS", "1");
    if (argc > 1 && !strcmp(argv[1], "usio"))
        check_usio();
    else
        check_icade();
    printf("%d passed, %d failed\n", passed, failed);
    return failed != 0;
}

#endif
