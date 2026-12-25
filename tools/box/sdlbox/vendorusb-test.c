/* Checks the vendor USB reader (vendorusb.c) against the box's own SDL,
   without the box's program. The devices are stand-ins on the board's own
   USB host (tools/linux-probe/vendor-board.c). The protocol sources have the
   SDL fork's own tests (test/testergodex.c and its neighbors), so this
   checks what lies between them and SDL: the USB transfers, the joystick,
   opening it again, the hint and the unplug.

   In one folder: libsdlbox.so as install.sh builds it, libSDL3.so.0, and

     gcc -o vendorusb-test vendorusb-test.c -L. -l:libsdlbox.so -l:libSDL3.so.0 -Wl,-rpath,'$ORIGIN'
     gcc -pthread -o vendor-board vendor-board.c

   Then as root, with raw_gadget loaded and dummy_hcd loaded with num=2,
   ./vendorusb-test, or with the names of some of the devices. */
#define _GNU_SOURCE
#include "sdlbox.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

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
SDL_Joystick *SDL_OpenJoystick(SDL_JoystickID id);
void SDL_CloseJoystick(SDL_Joystick *joystick);
bool SDL_JoystickConnected(SDL_Joystick *joystick);
bool SDL_GetJoystickButton(SDL_Joystick *joystick, int button);
int16_t SDL_GetJoystickAxis(SDL_Joystick *joystick, int axis);
int SDL_GetNumJoystickAxes(SDL_Joystick *joystick);
int SDL_GetNumJoystickButtons(SDL_Joystick *joystick);
int SDL_GetNumJoystickHats(SDL_Joystick *joystick);
bool SDL_SetHint(const char *name, const char *value);

static int passed, failed;
static FILE *board;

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

#define UNTIL(condition, milliseconds) ({                                   \
    double end_ = seconds() + (milliseconds) / 1000.0;                      \
    bool met_ = false;                                                      \
    while (!(met_ = (condition)) && seconds() < end_) {                     \
        SDL_UpdateJoysticks();                                              \
        usleep(1000);                                                       \
    }                                                                       \
    met_; })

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

static void plug(const char *device)
{
    char line[128];
    snprintf(line, sizeof line, "./vendor-board %s > board.out", device);
    board = popen(line, "w");
    setvbuf(board, NULL, _IOLBF, 0);
}

/* The stand-in's last word on what the host set up. */
static bool board_says(const char *what)
{
    char line[256], last[256] = "";
    fprintf(board, "state\n");
    usleep(20000);
    FILE *out = fopen("board.out", "r");
    while (out && fgets(line, sizeof line, out))
        strcpy(last, line);
    if (out)
        fclose(out);
    return strstr(last, what);
}

/* How many of a joystick's buttons are down, and the last of them. */
static int held(SDL_Joystick *j, int *which)
{
    int n = 0;
    for (int i = 0; i < SDL_GetNumJoystickButtons(j); i++)
        if (SDL_GetJoystickButton(j, i)) {
            n++;
            (*which) = i;
        }
    return n;
}

static bool only(SDL_Joystick *j, int button)
{
    int which = -1;
    return held(j, &which) == 1 && which == button;
}

static bool none(SDL_Joystick *j)
{
    int which;
    return held(j, &which) == 0;
}

/* Plugs a device in and opens its joystick, and checks all that PadForge
   reads of it before its controls. INTERFACE is -1 for the one SDL reads
   itself, whose path is a hidraw node. */
static SDL_Joystick *come(const char *device, const char *name, uint16_t vendor, uint16_t product, int interface, int axes, int buttons)
{
    SDL_JoystickID id = 0;
    char end[8];
    printf("%s\n", name);
    plug(device);
    double start = seconds();
    check(UNTIL((id = named(name)) != 0, 3000), "it comes");
    if (!id) {
        pclose(board);
        return NULL;
    }
    printf("  came after %.0f ms\n", (seconds() - start) * 1000);
    snprintf(end, sizeof end, interface < 0 ? "hidraw" : ":1.%d", interface);
    const char *path = SDL_GetJoystickPathForID(id);
    printf("  path %s\n", path ? path : "none");
    check(path && strstr(path, end), "its path");
    check(SDL_GetJoystickVendorForID(id) == vendor && SDL_GetJoystickProductForID(id) == product, "its IDs");
    check(!SDL_GetJoystickTypeForID(id) && !SDL_IsGamepad(id), "a joystick of no type, with no gamepad mapping");
    SDL_Joystick *j = SDL_OpenJoystick(id);
    check(j && SDL_GetNumJoystickAxes(j) == axes && SDL_GetNumJoystickButtons(j) == buttons && !SDL_GetNumJoystickHats(j), "its controls");
    return j;
}

/* Turns the driver's hint off and on, then unplugs the device with a
   control held. */
static void leave(SDL_Joystick *j, const char *name, const char *hint)
{
    SDL_SetHint(hint, "0");
    SDL_UpdateJoysticks();
    check(!named(name) && !SDL_JoystickConnected(j) && none(j), "the hint off takes it away with nothing held");
    SDL_CloseJoystick(j);
    SDL_SetHint(hint, "1");
    check(UNTIL(named(name), 3000), "and on brings it back");
    j = SDL_OpenJoystick(named(name));
    pclose(board);
    check(UNTIL(!SDL_JoystickConnected(j), 1000) && none(j) && !named(name), "unplugged");
    SDL_CloseJoystick(j);
}

static bool keyboard_is_the_systems(const char *path)
{
    char link[256], to[256];
    snprintf(link, sizeof link, "/sys/bus/usb/devices/%.60s", path);
    link[strlen(link) - 1] = '0';
    strcat(link, "/driver");
    ssize_t n = readlink(link, to, sizeof to - 1);
    to[n > 0 ? n : 0] = 0;
    return strstr(to, "usbhid");
}

static void check_ergodex(void)
{
    static const char name[] = "Ergodex DX1";
    char what[64];
    SDL_Joystick *j = come("ergodex", name, 0x1603, 0x0002, 1, 0, 52);
    if (!j)
        return;
    /* The kernel may still be loading its keyboard driver. */
    check(UNTIL(keyboard_is_the_systems(SDL_GetJoystickPathForID(SDL_GetJoystickID(j))), 3000),
          "its keyboard stays with the kernel");
    check(UNTIL(board_says("ready 1"), 2000), "its keys are set and it is enabled");
    check(none(j), "nothing held");
    for (int key = 1; key <= 50; key++) {
        fprintf(board, "send 3 1 1 %x\n", key);
        snprintf(what, sizeof what, "key %d", key);
        check(UNTIL(only(j, key - 1), 200), what);
    }
    fprintf(board, "send 3 1 1 1 2 3 4 5 6\n");
    int which;
    check(UNTIL(held(j, &which) == 6 && which == 5, 200), "six keys at once");
    fprintf(board, "send 3 1 1 0\n");
    check(UNTIL(none(j), 200), "let go");
    fprintf(board, "send 1 4 0 1 2\n");
    check(UNTIL(only(j, 50), 200), "the top button");
    fprintf(board, "send 1 4 0 1 1\n");
    check(UNTIL(only(j, 51), 200), "the lower button");
    SDL_CloseJoystick(j);
    j = SDL_OpenJoystick(named(name));
    SDL_UpdateJoysticks();
    check(only(j, 51), "a held button shows after the joystick is opened again");
    leave(j, name, "SDL_JOYSTICK_HIDAPI_ERGODEX");
}

static void check_chmfp(void)
{
    static const char name[] = "CH Products Multi-Function Panel";
    char what[64];
    SDL_Joystick *j = come("chmfp", name, 0x068E, 0x00F0, 0, 0, 102);
    if (!j)
        return;
    for (int bank = 0; bank < 2; bank++)
        for (int key = 0; key < 50; key++) {
            fprintf(board, "send");
            for (int i = 0; i < 7; i++)
                fprintf(board, " %x", i == key / 8 ? 1 << key % 8 : 0);
            fprintf(board, " %x\n", bank ? 4 : 0);
            snprintf(what, sizeof what, "key %d of bank %d", key + 1, bank);
            check(UNTIL(only(j, 50 * bank + key), 200), what);
        }
    fprintf(board, "send 0 0 0 0 0 0 0 1\n");
    check(UNTIL(only(j, 100), 200), "the green button");
    fprintf(board, "send 0 0 0 0 0 0 0 2\n");
    check(UNTIL(only(j, 101), 200), "the red button");
    fprintf(board, "send ff 0 0 0 0 0 0 0\n");
    check(!UNTIL(!only(j, 101), 100), "more changes at once than the panel can make are dropped");
    leave(j, name, "SDL_JOYSTICK_HIDAPI_CHMFP");
}

static bool axes_are(SDL_Joystick *j, int a, int b, int c, int d, int e)
{
    return SDL_GetJoystickAxis(j, 0) == a && SDL_GetJoystickAxis(j, 1) == b && SDL_GetJoystickAxis(j, 2) == c &&
           SDL_GetJoystickAxis(j, 3) == d && SDL_GetJoystickAxis(j, 4) == e;
}

/* Whether one joystick has these IDs, 1.5 s from now. */
static bool one_stays(uint16_t vendor, uint16_t product)
{
    int n = 0, count = 0;
    UNTIL(false, 1500);
    SDL_JoystickID *all = SDL_GetJoysticks(&n);
    for (int i = 0; i < n; i++)
        count += SDL_GetJoystickVendorForID(all[i]) == vendor && SDL_GetJoystickProductForID(all[i]) == product;
    SDL_free(all);
    printf("  %d joystick%s with its IDs\n", count, count == 1 ? "" : "s");
    return count == 1;
}

/* Report 1: the ID, five bends of 6 bits, two bits, four buttons and four
   tracking slots with no light in them, the most significant bit first
   (SDL_hidapi_p5glove_proto.h). One finger is bent, or none with -1. */
static void send_glove(int finger, uint64_t bend, uint64_t buttons)
{
    uint64_t head = 1ULL << 56 | buttons << 20 | 0x8888ULL << 4 | (finger < 0 ? 0 : bend << (50 - 6 * finger));
    fprintf(board, "send");
    for (int i = 0; i < 24; i++)
        fprintf(board, " %x", i < 8 ? (unsigned)(head >> (56 - 8 * i)) & 0xFF : 0);
    fprintf(board, "\n");
}

/* SDL's own driver would make a joystick of each of the glove's two
   interfaces, and later than the reader does. */
static void check_p5glove(const char *device, int interface)
{
    static const char name[] = "P5 Glove";
    static const int bends[][2] = { { 63, 32767 }, { 0, -32768 }, { 32, 519 } };
    char what[64];
    SDL_Joystick *j = come(device, name, 0x0D7F, 0x0100, interface, 5, 4);
    if (!j)
        return;
    check(axes_are(j, 0, 0, 0, 0, 0) && none(j), "in the middle before its first report");
    check(one_stays(0x0D7F, 0x0100), "one joystick");
    for (int finger = 0; finger < 5; finger++)
        for (int i = 0; i < 3; i++) {
            int a[5] = { -32768, -32768, -32768, -32768, -32768 };
            a[finger] = bends[i][1];
            send_glove(finger, (uint64_t)bends[i][0], 0);
            snprintf(what, sizeof what, "finger %d bent by %d", finger + 1, bends[i][0]);
            check(UNTIL(axes_are(j, a[0], a[1], a[2], a[3], a[4]) && none(j), 1000), what);
        }
    /* The last packet of a report whose first ones an earlier reader took. */
    fprintf(board, "send 55 55 55 55 55 55 55 55\n");
    send_glove(0, 63, 0);
    check(UNTIL(axes_are(j, 32767, -32768, -32768, -32768, -32768), 1000), "a report after the end of one that began before");
    for (int button = 0; button < 4; button++) {
        fprintf(board, "send 8");
        for (int i = 1; i < 24; i++)
            fprintf(board, " %x", 0x55);
        fprintf(board, "\n");
        send_glove(-1, 0, 1ULL << button);
        snprintf(what, sizeof what, "button %d after a report of another kind", button + 1);
        check(UNTIL(only(j, button), 1000), what);
    }
    SDL_CloseJoystick(j);
    j = SDL_OpenJoystick(named(name));
    SDL_UpdateJoysticks();
    check(only(j, 3) && axes_are(j, -32768, -32768, -32768, -32768, -32768), "the same after the joystick is opened again");
    SDL_CloseJoystick(j);
    SDL_SetHint("SDL_JOYSTICK_HIDAPI", "0");
    SDL_UpdateJoysticks();
    SDL_SetHint("SDL_JOYSTICK_HIDAPI", "1");
    check(one_stays(0x0D7F, 0x0100), "one again after SDL's drivers were off");
    leave(SDL_OpenJoystick(named(name)), name, "SDL_JOYSTICK_HIDAPI");
}

/* The reply is the capture's until a line changes it: no steering unit,
   0A0D, and a resistance of 040F. */
static void check_tacx(const char *device, const char *name, uint16_t product, int length)
{
    char what[96];
    SDL_Joystick *j = come(device, name, 0x3561, product, 0, 5, 4);
    if (!j)
        return;
    check(UNTIL(axes_are(j, 0x0A0D - 32768, 0, 0, 0, 0x040F), 500) && none(j), "the capture's reply");
    fprintf(board, "length %x\nset 12 0 4\nset 20 e8 3\nset 2c 5a\nset c 78\nset 26 9c ff\n", length);
    snprintf(what, sizeof what, "steering, speed, cadence, heart rate and resistance from %d bytes", length);
    check(UNTIL(axes_are(j, 0x0400 - 32768, 1000, 90 * 128, 120 * 128, -100), 500), what);
    for (int i = 0; i < 4; i++) {
        fprintf(board, "set d %x\n", 1 << i);
        snprintf(what, sizeof what, "button %d", i);
        check(UNTIL(only(j, i), 500), what);
    }
    SDL_CloseJoystick(j);
    j = SDL_OpenJoystick(named(name));
    SDL_UpdateJoysticks();
    check(only(j, 3) && axes_are(j, 0x0400 - 32768, 1000, 90 * 128, 120 * 128, -100), "the same after the joystick is opened again");
    fprintf(board, "mute 1\n");
    double start = seconds();
    check(UNTIL(!SDL_JoystickConnected(j), 1500) && none(j), "a head unit that stops answering leaves");
    printf("  left after %.0f ms\n", (seconds() - start) * 1000);
    SDL_CloseJoystick(j);
    fprintf(board, "mute 0\n");
    check(UNTIL(named(name), 1500), "and comes back when it answers");
    fprintf(board, "deaf 1\n");
    check(UNTIL(!named(name), 2500), "one that takes no frame leaves");
    check(!UNTIL(named(name), 2500), "and stays away while its frames time out");
    fprintf(board, "deaf 0\n");
    check(UNTIL(named(name), 2500), "and comes back when it takes them");
    j = SDL_OpenJoystick(named(name));
    leave(j, name, "SDL_JOYSTICK_HIDAPI_TACX");
}

/* SDL_Quit forgets the hints. */
static bool begin(void)
{
    SDL_SetHint("SDL_JOYSTICK_ALLOW_BACKGROUND_EVENTS", "1");
    return SDL_Init(0x00002200u);
}

static bool near(int value, int wanted)
{
    return abs(value - wanted) <= 1;
}

static void check_trackir(const char *device, const char *name, uint16_t product, int width, int height)
{
    static const int dots[4][3] = { { 60, 70, 2 }, { 200, 180, 4 }, { 20, 240, 1 }, { 250, 10, 5 } };
    char what[96];
    SDL_Joystick *j = come(device, name, 0x131D, product, 0, 3, 1);
    if (!j)
        return;
    double start = seconds();
    check(UNTIL(board_says("video 1, infrared 1"), 3000), "the camera starts");
    printf("  started after %.0f ms\n", (seconds() - start) * 1000);
    check(!UNTIL(!none(j), 300), "no dot in view");
    for (int i = 0; i < 4; i++) {
        int x = dots[i][0] * width / 256, y = dots[i][1], r = dots[i][2];
        fprintf(board, "dot %x %x %x\n", x, y, r);
        snprintf(what, sizeof what, "a dot at %d, %d", x, y);
        /* The offset from the center, over the size of the image. */
        check(UNTIL(only(j, 0) && near(SDL_GetJoystickAxis(j, 0), (int)(((width - 1) / 2.0 - x) * 65535 / width)) &&
                    near(SDL_GetJoystickAxis(j, 1), (int)(((height - 1) / 2.0 - y) * 65535 / height)) &&
                    SDL_GetJoystickAxis(j, 2) == (2 * r + 1) * (2 * r + 1), 500), what);
    }
    fprintf(board, "dot\n");
    check(UNTIL(none(j), 500), "the dot leaves the view");
    fprintf(board, "dot 40 40 2\n");
    check(UNTIL(only(j, 0), 500), "and comes back");
    SDL_SetHint("SDL_JOYSTICK_HIDAPI_TRACKIR", "0");
    start = seconds();
    SDL_UpdateJoysticks();
    printf("  stopped in %.0f ms\n", (seconds() - start) * 1000);
    check(board_says("infrared 0"), "its infrared lights go off with the hint");
    SDL_SetHint("SDL_JOYSTICK_HIDAPI_TRACKIR", "1");
    check(UNTIL(named(name), 3000), "and it comes back");
    SDL_CloseJoystick(j);
    j = SDL_OpenJoystick(named(name));
    check(UNTIL(only(j, 0), 3000), "with the dot");
    SDL_CloseJoystick(j);
    SDL_Quit();
    check(board_says("infrared 0"), "its lights go off as SDL ends");
    check(begin() && UNTIL(named(name), 3000), "and SDL's next start finds it");
    j = SDL_OpenJoystick(named(name));
    check(UNTIL(only(j, 0), 3000), "with the dot again");
    leave(j, name, "SDL_JOYSTICK_HIDAPI_TRACKIR");
}

/* The box's SDL reads this one itself. */
static void check_prodikeys(void)
{
    static const char name[] = "Creative Prodikeys PC-MIDI";
    char what[64];
    SDL_Joystick *j = come("prodikeys", name, 0x041E, 0x2801, -1, 1, 152);
    if (!j)
        return;
    check(UNTIL(board_says("ready 1"), 1000), "output report 6 reached it");
    check(UNTIL(SDL_GetJoystickAxis(j, 0) == -32768, 200) && none(j), "at rest");
    for (int key = 0; key < 37; key++) {
        int note = 0x54 - 12 + key;
        fprintf(board, "send 3 %x %x 0 0 0 0\n", note, 0x40 + key);
        snprintf(what, sizeof what, "music key %d", key + 1);
        check(UNTIL(only(j, 48 + key), 200) && SDL_GetJoystickAxis(j, 0) == (0x40 + key) * 257 - 32768, what);
        fprintf(board, "send 3 %x 0 0 0 0 0\n", note + 0x40);
        check(UNTIL(none(j), 200), "let go");
    }
    for (int bit = 0; bit < 24; bit++) {
        fprintf(board, "send 4 %x %x %x\n", 1 << bit >> 16 & 0xFF, 1 << bit >> 8 & 0xFF, 1 << bit & 0xFF);
        snprintf(what, sizeof what, "extra key %d", bit);
        check(UNTIL(only(j, 128 + bit), 200), what);
    }
    fprintf(board, "send 4 0 0 0\n");
    check(UNTIL(none(j), 200), "none of them");
    pclose(board);
    check(UNTIL(!SDL_JoystickConnected(j) && !named(name), 2000), "unplugged");
    SDL_CloseJoystick(j);
}

static bool wanted(int argc, char **argv, const char *name)
{
    for (int i = 1; i < argc; i++)
        if (!strcmp(argv[i], name))
            return true;
    return argc < 2;
}

int main(int argc, char **argv)
{
    setvbuf(stdout, NULL, _IOLBF, 0);
    check(begin(), "SDL_Init");
    double start = seconds();
    for (int i = 0; i < 20000; i++)
        SDL_UpdateJoysticks();
    printf("%.2f us an update with no device\n", (seconds() - start) / 20000 * 1e6);
    if (wanted(argc, argv, "ergodex"))
        check_ergodex();
    if (wanted(argc, argv, "chmfp"))
        check_chmfp();
    if (wanted(argc, argv, "tacx")) {
        check_tacx("tacx1932", "Tacx T1932", 0x1932, 64);
        check_tacx("tacx1904", "Tacx T1904", 0x1904, 64);
        check_tacx("tacx1932 dummy_udc.1 10", "Tacx T1932", 0x1932, 48);
        printf("on interrupt endpoints, ");
        check_tacx("tacx1904 dummy_udc.1 0", "Tacx T1904", 0x1904, 48);
    }
    if (wanted(argc, argv, "trackir")) {
        check_trackir("trackir2", "NaturalPoint TrackIR 2", 0x0150, 256, 256);
        check_trackir("trackir3", "NaturalPoint TrackIR 3", 0x0155, 440, 314);
        printf("on interrupt endpoints, ");
        check_trackir("trackir2 dummy_udc.1 0", "NaturalPoint TrackIR 2", 0x0150, 256, 256);
    }
    if (wanted(argc, argv, "prodikeys"))
        check_prodikeys();
    if (wanted(argc, argv, "p5glove")) {
        check_p5glove("p5glove1", 1);
        printf("in packets of 8 bytes, ");
        check_p5glove("p5glove0 dummy_udc.1 8", 0);
        printf("in packets of 16 bytes, ");
        check_p5glove("p5glove1 dummy_udc.1 10", 1);
    }
    SDL_Quit();
    printf("%d passed, %d failed\n", passed, failed);
    return failed != 0;
}
