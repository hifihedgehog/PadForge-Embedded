/* Checks the readers of DJI's remotes (djinet.c and djirc.c) against the
   box's own SDL, without the box's program. The remotes are stand-ins:
   tools/linux-probe/dji-remote.py on the board's own network and
   tools/linux-probe/djirc-board.c on its own USB host.

   In one folder: libsdlbox.so as install.sh builds it, libSDL3.so.0,
   dji-remote.py, and

     gcc -o dji-test dji-test.c -L. -l:libsdlbox.so -l:libSDL3.so.0 -Wl,-rpath,'$ORIGIN'
     gcc -pthread -o djirc-board djirc-board.c

   Then ./dji-test net, and as root with raw_gadget and dummy_hcd loaded,
   ./dji-test usb. */
#define _GNU_SOURCE
#include "sdlbox.h"

#include <dirent.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <time.h>
#include <unistd.h>

typedef struct SDL_Gamepad SDL_Gamepad;
bool SDL_Init(uint32_t flags);
void SDL_Quit(void);
void SDL_UpdateJoysticks(void);
SDL_JoystickID *SDL_GetJoysticks(int *count);
const char *SDL_GetJoystickNameForID(SDL_JoystickID id);
const char *SDL_GetJoystickPathForID(SDL_JoystickID id);
uint16_t SDL_GetJoystickVendorForID(SDL_JoystickID id);
uint16_t SDL_GetJoystickProductForID(SDL_JoystickID id);
int SDL_GetJoystickTypeForID(SDL_JoystickID id);
bool SDL_IsGamepad(SDL_JoystickID id);
SDL_Gamepad *SDL_OpenGamepad(SDL_JoystickID id);
void SDL_CloseGamepad(SDL_Gamepad *gamepad);
SDL_Joystick *SDL_GetGamepadJoystick(SDL_Gamepad *gamepad);
bool SDL_GetGamepadButton(SDL_Gamepad *gamepad, int button);
char *SDL_GetGamepadMapping(SDL_Gamepad *gamepad);
int SDL_GetGamepadPowerInfo(SDL_Gamepad *gamepad, int *percent);
bool SDL_JoystickConnected(SDL_Joystick *joystick);
bool SDL_GetJoystickButton(SDL_Joystick *joystick, int button);
int16_t SDL_GetJoystickAxis(SDL_Joystick *joystick, int axis);
int SDL_GetNumJoystickAxes(SDL_Joystick *joystick);
int SDL_GetNumJoystickButtons(SDL_Joystick *joystick);
bool SDL_SetHint(const char *name, const char *value);
void SDL_SetLogPriorities(int priority);

#define JOYSTICK_AND_GAMEPAD 0x00002200u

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

static double cpu(void)
{
    struct rusage used;
    getrusage(RUSAGE_SELF, &used);
    return (double)(used.ru_utime.tv_sec + used.ru_stime.tv_sec) +
           (double)(used.ru_utime.tv_usec + used.ru_stime.tv_usec) / 1e6;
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

static bool path_ends(SDL_JoystickID id, const char *end)
{
    const char *path = SDL_GetJoystickPathForID(id);
    return path && strlen(path) >= strlen(end) && !strcmp(path + strlen(path) - strlen(end), end);
}

static bool maps(SDL_Gamepad *gamepad, const char *fields)
{
    char *mapping = SDL_GetGamepadMapping(gamepad);
    bool all = mapping != NULL;
    char wanted[512], *rest = wanted;
    snprintf(wanted, sizeof wanted, "%s", fields);
    for (char *field; all && (field = strsep(&rest, ","));) {
        char whole[64];
        snprintf(whole, sizeof whole, ",%s,", field);
        all = strstr(mapping, whole) != NULL;
    }
    if (!all)
        printf("mapping %s\n", mapping ? mapping : "none");
    SDL_free(mapping);
    return all;
}

static void time_updates(const char *what)
{
    double start = seconds();
    for (int i = 0; i < 20000; i++)
        SDL_UpdateJoysticks();
    printf("%s: %.2f us an update\n", what, (seconds() - start) / 20000 * 1e6);
}

/* The hint as PadForge writes it, with SDL's joystick lock held
   (InputManager.cs, WriteHintUnderJoystickLock). */
static void name_hosts(const char *list)
{
    SDL_LockJoysticks();
    SDL_SetHint(SDL_HINT_JOYSTICK_DJI_REMOTE_TCP_HOSTS, list);
    SDL_UnlockJoysticks();
}

/* The threads djinet.c has. */
static int threads(void)
{
    int n = 0;
    DIR *all = opendir("/proc/self/task");
    for (struct dirent *e; (e = readdir(all));) {
        char path[300], name[32] = "";
        snprintf(path, sizeof path, "/proc/self/task/%s/comm", e->d_name);
        FILE *f = fopen(path, "r");
        if (f) {
            if (fgets(name, sizeof name, f))
                n += !strcmp(name, "SDLDJITCP\n");
            fclose(f);
        }
    }
    closedir(all);
    return n;
}

/* A joined thread can be listed for a moment after the join. */
static bool no_threads(void)
{
    for (int i = 0; i < 50 && threads(); i++)
        usleep(1000);
    return !threads();
}

/* The connections to PORT in STATE, 1 established and 2 with the connect
   not answered yet (/proc/net/tcp). */
static int links(int port, int state)
{
    char line[256];
    int n = 0;
    FILE *f = fopen("/proc/net/tcp", "r");
    while (fgets(line, sizeof line, f)) {
        unsigned int to, is;
        if (sscanf(line, " %*d: %*x:%*x %*x:%x %x", &to, &is) == 2)
            n += to == (unsigned int)port && is == (unsigned int)state;
    }
    fclose(f);
    return n;
}

static FILE *plug(const char *command)
{
    FILE *f = popen(command, "w");
    setvbuf(f, NULL, _IOLBF, 0);
    return f;
}

/* One control held, and every other at rest. */
static bool alone(SDL_Joystick *j, int axis, int value, uint32_t buttons)
{
    for (int i = 0; i < SDL_GetNumJoystickAxes(j); i++)
        if (SDL_GetJoystickAxis(j, i) != (i == axis ? value : 0))
            return false;
    for (int i = 0; i < SDL_GetNumJoystickButtons(j); i++)
        if (SDL_GetJoystickButton(j, i) != (buttons >> i & 1))
            return false;
    return true;
}

#define MAPPING "leftx:a0,lefty:a1,rightx:a2,righty:a3,a:b2,x:b1,leftshoulder:b4,rightshoulder:b5,guide:b0,y:+a4,b:-a4"
/* The flight mode's middle position, held while nothing is touched */
#define NORMAL (1u << 10)

static void check_controls(FILE *remote, SDL_Gamepad *g)
{
    static const struct
    {
        const char *name;
        int axis, sign;
    } axes[6] = { { "lx", 0, 1 }, { "ly", 1, -1 }, { "rx", 2, 1 }, { "ry", 3, -1 }, { "dial", 4, 1 }, { "dial2", 5, 1 } };
    static const struct
    {
        const char *line;
        uint32_t buttons;
        int gamepad;
    } buttons[9] = { { "buttons 20", 1u << 0, 5 }, { "buttons 100", 1u << 1, 2 }, { "buttons 40", 1u << 2, 0 },
                     { "buttons 80", 1u << 3, -1 }, { "buttons c0", 1u << 2 | 1u << 3, 0 }, { "mode 5", 1u << 4, 9 },
                     { "mode 9", 1u << 5, 10 }, { "mode 0", 1u << 9, -1 }, { "mode 2", 1u << 11, -1 } };
    SDL_Joystick *j = SDL_GetGamepadJoystick(g);
    char what[64];
    check(UNTIL(alone(j, -1, 0, NORMAL), 500), "at rest, with the flight mode in the middle");
    for (int i = 0; i < 6; i++) {
        for (int side = 1; side >= -1; side -= 2) {
            fprintf(remote, "set %s %d\n", axes[i].name, 660 * side);
            snprintf(what, sizeof what, "%s at %d", axes[i].name, side);
            check(UNTIL(alone(j, axes[i].axis, 32767 * side * axes[i].sign, NORMAL), 500), what);
            if (axes[i].axis == 4)
                check(SDL_GetGamepadButton(g, side > 0 ? 3 : 1) && !SDL_GetGamepadButton(g, side > 0 ? 1 : 3),
                      "the dial's gamepad button");
        }
        fprintf(remote, "set %s 0\n", axes[i].name);
    }
    for (int i = 0; i < 9; i++) {
        bool mode = buttons[i].line[0] == 'm';
        fprintf(remote, "set %s\n", buttons[i].line);
        /* C1 and C2 come with the mode's own bits, here its middle. */
        check(UNTIL(alone(j, -1, 0, buttons[i].buttons | (i < 7 ? NORMAL : 0)), 500), buttons[i].line);
        if (buttons[i].gamepad >= 0)
            check(SDL_GetGamepadButton(g, buttons[i].gamepad), "its gamepad button");
        fprintf(remote, mode ? "set mode 1\n" : "set buttons 0\n");
    }
    check(UNTIL(alone(j, -1, 0, NORMAL), 500), "at rest again");
}

static void check_net(void)
{
    SDL_JoystickID id = 0;
    int percent = 0;
    FILE *rc = plug("python3 dji-remote.py --port 40007 --model rm330");
    check(SDL_Init(JOYSTICK_AND_GAMEPAD), "SDL_Init");
    int before = count_joysticks();
    time_updates("with no remote named");
    check(!threads(), "no thread while the hint is empty");
    updates(500);

    name_hosts("127.0.0.1");
    double start = seconds();
    check(UNTIL((id = named("DJI RC (RM330)")) != 0, 2000), "a remote that is named comes");
    printf("came after %.0f ms\n", (seconds() - start) * 1000);
    if (!id)
        return;
    check(count_joysticks() == before + 1 && threads() == 1 && links(40007, 1) == 1, "one joystick, one thread, one link");
    check(!SDL_GetJoystickVendorForID(id) && !SDL_GetJoystickProductForID(id) &&
          SDL_GetJoystickTypeForID(id) == SDL_JOYSTICK_TYPE_GAMEPAD && SDL_IsGamepad(id), "its IDs and type");
    check(path_ends(id, "127.0.0.1:40007"), "its path is its address");
    SDL_Gamepad *g = SDL_OpenGamepad(id);
    SDL_Joystick *j = SDL_GetGamepadJoystick(g);
    check(SDL_GetNumJoystickAxes(j) == 6 && SDL_GetNumJoystickButtons(j) == 12, "its controls");
    check(maps(g, MAPPING), "its mapping");
    check(SDL_GetGamepadPowerInfo(g, &percent) == 0 && percent == -1, "no battery until it tells one");
    check_controls(rc, g);
    fprintf(rc, "set battery 57\n");
    check(UNTIL(SDL_GetGamepadPowerInfo(g, &percent) == 1 && percent == 57, 500), "its battery");
    fprintf(rc, "count\n");
    updates(50);

    fprintf(rc, "set buttons 100\n");
    check(UNTIL(SDL_GetJoystickButton(j, 1), 500), "record held");
    SDL_CloseGamepad(g);
    updates(20);
    g = SDL_OpenGamepad(id);
    j = SDL_GetGamepadJoystick(g);
    SDL_UpdateJoysticks();
    check(alone(j, -1, 0, 1u << 1 | NORMAL), "a held button shows after the joystick is opened again");
    time_updates("with the remote connected");
    fprintf(rc, "set buttons 0\n");

    fprintf(rc, "close\n");
    updates(300);
    check(named("DJI RC (RM330)") == id && links(40007, 1) == 1, "a remote that closes the link is dialed again, its joystick kept");
    fprintf(rc, "reset\n");
    updates(300);
    check(named("DJI RC (RM330)") == id && links(40007, 1) == 1, "and one that resets it");

    fprintf(rc, "mute 1\n");
    start = seconds();
    check(UNTIL(!SDL_JoystickConnected(j), 2000), "a remote that falls silent leaves");
    printf("left after %.0f ms\n", (seconds() - start) * 1000);
    check(!SDL_GetJoystickButton(j, 10), "with nothing held");
    SDL_CloseGamepad(g);
    fprintf(rc, "mute 0\n");
    check(UNTIL((id = named("DJI RC (RM330)")) != 0, 2000), "and comes back when it sends again");
    fprintf(rc, "listen 0\nclose\n");
    check(UNTIL(!named("DJI RC (RM330)"), 2000), "a remote that then refuses leaves");
    updates(500);
    fprintf(rc, "listen 1\n");
    check(UNTIL((id = named("DJI RC (RM330)")) != 0, 2000), "and comes back when it takes the connection");

    /* 40009 has no listener, 40010 never answers a connect, and 40011 takes
       the link and sends nothing. The last two entries cannot be used. */
    FILE *rc2 = plug("python3 dji-remote.py --port 40008 --model rc331");
    FILE *never = plug("python3 dji-remote.py --port 40010 --never");
    FILE *silent = plug("python3 dji-remote.py --port 40011");
    FILE *plain = plug("python3 dji-remote.py --port 40012");
    fprintf(silent, "mute 1\n");
    updates(700);
    SDL_JoystickID was = id;
    name_hosts("127.0.0.1, 127.0.0.1:40008,127.0.0.1:40009, 127.0.0.1:40010,127.0.0.1:40011,127.0.0.1:40012,127.0.0,127.0.0.1:0");
    SDL_UpdateJoysticks();
    check(threads() == 6, "six remotes");
    check(UNTIL(named("DJI RC 2") && named("DJI Remote"), 2000), "an RC 2 and one that tells no model come");
    check(named("DJI RC (RM330)") == was, "the first keeps its joystick");
    updates(3000);
    check(count_joysticks() == before + 3, "a refused address, one without an answer and a silent one bring none");
    check(links(40007, 1) == 1 && links(40008, 1) >= 4 && links(40011, 1) <= 1, "the RC 2 has its five links");
    printf("links: %d %d %d %d, a connect without an answer: %d\n", links(40007, 1), links(40008, 1), links(40011, 1),
           links(40012, 1), links(40010, 2));
    check(UNTIL(links(40010, 2) == 1, 500), "a connect that has no answer is under way");
    was = named("DJI RC 2");
    fprintf(rc2, "count\n");
    updates(3000);
    fprintf(rc2, "count\n");
    check(named("DJI RC 2") == was, "the RC 2's joystick stays while its links end every 2.5 seconds");
    double used = cpu();
    sleep(2);
    printf("the six threads: %.2f percent of a core\n", (cpu() - used) / 2 * 100);
    g = SDL_OpenGamepad(was);
    check(maps(g, MAPPING), "the RC 2's mapping");
    SDL_CloseGamepad(g);
    g = SDL_OpenGamepad(named("DJI Remote"));
    j = SDL_GetGamepadJoystick(g);
    check(maps(g, MAPPING), "the mapping of one that tells no model");
    check_controls(plain, g);

    fprintf(plain, "set buttons 20\n");
    check(UNTIL(SDL_GetJoystickButton(j, 0), 500), "home held as the list is emptied");
    start = seconds();
    name_hosts("");
    SDL_UpdateJoysticks();
    printf("the list emptied in %.1f ms\n", (seconds() - start) * 1000);
    check(count_joysticks() == before, "the emptied list ends every joystick");
    check(!SDL_JoystickConnected(j) && !SDL_GetJoystickButton(j, 0), "with nothing held");
    check(no_threads(), "and every thread");
    check(!links(40007, 1) && !links(40008, 1) && !links(40010, 2) && !links(40012, 1), "and every link");
    SDL_CloseGamepad(g);

    name_hosts("127.0.0.1:40010,127.0.0.1");
    check(UNTIL(links(40010, 2) == 1 && named("DJI RC (RM330)"), 1000), "a connect under way again");
    start = seconds();
    SDL_Quit();
    printf("SDL_Quit with a connect under way: %.1f ms\n", (seconds() - start) * 1000);
    check(seconds() - start < 0.5, "SDL_Quit is not held up");
    check(no_threads() && !links(40010, 2) && !links(40007, 1), "and ends the threads and links");
    check(SDL_Init(JOYSTICK_AND_GAMEPAD) && !threads(), "SDL_Init again, with the hint gone");
    name_hosts("127.0.0.1:40007");
    check(UNTIL(named("DJI RC (RM330)"), 1000), "and a remote named again comes");
    for (int i = 0; i < 40; i++) {
        name_hosts(i % 2 ? "127.0.0.1" : "127.0.0.1:40010,127.0.0.1:40008");
        updates(i * 7 % 60);
    }
    check(UNTIL(named("DJI RC (RM330)") && !named("DJI RC 2"), 1000) && threads() == 1, "after forty changes of the list");
    SDL_Quit();
    check(no_threads(), "no thread left");
    pclose(rc);
    pclose(rc2);
    pclose(never);
    pclose(silent);
    pclose(plain);
}

static void check_sticks(FILE *remote, SDL_Joystick *j, int count, int full)
{
    /* The remote's order: right X, right Y, left Y, left X, the dials */
    static const int axis[6] = { 2, 3, 1, 0, 4, 5 }, sign[6] = { 1, -1, -1, 1, 1, 1 };
    char what[64];
    for (int i = 0; i < count; i++) {
        for (int side = 1; side >= -1; side -= 2) {
            fprintf(remote, "set %d %d\n", i, 660 * side);
            snprintf(what, sizeof what, "value %d at %d", i, side);
            check(UNTIL(alone(j, axis[i], full * side * sign[i], 0), 500), what);
        }
        fprintf(remote, "set %d 0\n", i);
        check(UNTIL(alone(j, -1, 0, 0), 500), "at rest");
    }
}

static void check_usb(void)
{
    SDL_JoystickID id = 0;
    check(SDL_Init(JOYSTICK_AND_GAMEPAD), "SDL_Init");
    int before = count_joysticks();
    time_updates("with no remote");
    FILE *rc = plug("./djirc-board");
    double start = seconds();
    check(UNTIL((id = named("DJI RC (RM330)")) != 0, 3000), "a remote that is plugged in comes");
    printf("came after %.0f ms\n", (seconds() - start) * 1000);
    if (!id)
        return;
    check(count_joysticks() == before + 1, "one joystick");
    check(SDL_GetJoystickVendorForID(id) == 0x2CA3 && SDL_GetJoystickProductForID(id) == 0x1023 &&
          SDL_GetJoystickTypeForID(id) == SDL_JOYSTICK_TYPE_GAMEPAD && SDL_IsGamepad(id), "its IDs and type");
    check(path_ends(id, ":1.1"), "its path is its interface");
    SDL_Gamepad *g = SDL_OpenGamepad(id);
    SDL_Joystick *j = SDL_GetGamepadJoystick(g);
    check(SDL_GetNumJoystickAxes(j) == 6 && !SDL_GetNumJoystickButtons(j), "its controls");
    check(maps(g, "b:-a4,leftx:a0,lefty:a1,rightx:a2,righty:a3,y:+a4"), "its mapping");
    check(UNTIL(alone(j, -1, 0, 0), 500), "at rest");
    check_sticks(rc, j, 6, 32767);
    fprintf(rc, "set 4 660\n");
    check(UNTIL(SDL_GetGamepadButton(g, 3), 500), "the dial's gamepad button");
    fprintf(rc, "count\n");
    updates(1000);
    fprintf(rc, "count\n");
    SDL_CloseGamepad(g);
    updates(20);
    g = SDL_OpenGamepad(id);
    j = SDL_GetGamepadJoystick(g);
    SDL_UpdateJoysticks();
    check(alone(j, 4, 32767, 0), "a held dial shows after the joystick is opened again");
    /* As a joystick leaves, SDL puts each axis back to the first value it
       had (SDL_joystick.c, SDL_PrivateJoystickForceRecentering), so the
       one that is to end with nothing held is opened at rest. */
    SDL_CloseGamepad(g);
    fprintf(rc, "set 4 0\n");
    updates(100);
    g = SDL_OpenGamepad(id);
    j = SDL_GetGamepadJoystick(g);
    updates(20);
    fprintf(rc, "set 4 660\n");
    check(UNTIL(alone(j, 4, 32767, 0), 500), "the dial held again");
    time_updates("with the remote connected");
    updates(4000);
    fprintf(rc, "count\n");

    fprintf(rc, "mute 1\n");
    start = seconds();
    check(UNTIL(!SDL_JoystickConnected(j), 2000), "a remote that stops answering leaves");
    printf("left after %.0f ms\n", (seconds() - start) * 1000);
    check(!SDL_GetJoystickAxis(j, 4), "with nothing held");
    SDL_CloseGamepad(g);
    fprintf(rc, "set 4 0\nold 1\nmute 0\n");
    check(UNTIL((id = named("DJI RC (RM330)")) != 0, 3000), "one that answers 06/F5 alone comes");
    g = SDL_OpenGamepad(id);
    j = SDL_GetGamepadJoystick(g);
    check_sticks(rc, j, 4, 32767);
    fprintf(rc, "count\n");

    SDL_SetHint(SDL_HINT_JOYSTICK_HIDAPI_DJI_REMOTE, "0");
    SDL_UpdateJoysticks();
    check(count_joysticks() == before && !SDL_JoystickConnected(j), "the driver's hint off");
    SDL_CloseGamepad(g);
    SDL_SetHint(SDL_HINT_JOYSTICK_HIDAPI_DJI_REMOTE, "1");
    fprintf(rc, "old 0\n");
    check(UNTIL((id = named("DJI RC (RM330)")) != 0, 2000), "and on");
    g = SDL_OpenGamepad(id);
    j = SDL_GetGamepadJoystick(g);
    updates(20);
    fprintf(rc, "set 0 -660\n");
    check(UNTIL(SDL_GetJoystickAxis(j, 2) == -32767, 500), "held as it leaves");
    pclose(rc);
    check(UNTIL(!SDL_JoystickConnected(j), 1000) && !SDL_GetJoystickAxis(j, 2) && count_joysticks() == before,
          "an unplugged remote leaves with nothing held");
    SDL_CloseGamepad(g);
    rc = plug("./djirc-board");
    check(UNTIL(named("DJI RC (RM330)"), 3000), "it comes back");
    SDL_Quit();
    check(SDL_Init(JOYSTICK_AND_GAMEPAD) && UNTIL(named("DJI RC (RM330)"), 1000), "a remote there at SDL_Init");
    pclose(rc);
    check(UNTIL(count_joysticks() == before, 1000), "gone");
    SDL_Quit();
}

int main(int argc, char **argv)
{
    setvbuf(stdout, NULL, _IOLBF, 0);
    SDL_SetHint("SDL_JOYSTICK_ALLOW_BACKGROUND_EVENTS", "1");
    if (argc > 2)
        SDL_SetLogPriorities(3); /* SDL_LOG_PRIORITY_DEBUG, SDL_log.h 121-133 */
    if (argc > 1 && !strcmp(argv[1], "usb"))
        check_usb();
    else
        check_net();
    printf("%d passed, %d failed\n", passed, failed);
    return failed != 0;
}
