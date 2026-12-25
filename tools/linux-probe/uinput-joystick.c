/* A uinput joystick for tests: X, Y, a twist and a throttle, one hat,
   and eight joystick buttons from BTN_TRIGGER, so udev's input_id marks it
   ID_INPUT_JOYSTICK and SDL opens it as a joystick (SDL_evdev_capabilities.c
   100-126 in the SDL fork at 7bd9f13988). It carries no BTN_GAMEPAD button,
   so SDL builds no gamepad mapping for it (SDL_sysjoystick.c 2299), and the
   box lists it as a joystick, the kind of row the Devices page offers
   Submit Device Mapping for. It carries the pid.codes test IDs (1209:0001),
   not any real stick's, unless VVVV:PPPP gives others: PadForge reads some
   facts of a device from its record's IDs alone, such as the haptic tones
   of a Steam Controller (HapticToneService.FamilyOf), and those IDs show
   the page the rows such a device has. With big it is "PadForge Test Big
   Joystick", 1209:0003, with 11 axes, 148 buttons and four hats, more than
   an Extended controller carries (PassthroughCloneGenerator.cs, MaxAxes and
   MaxButtons). Usage: uinput-joystick SECONDS [VVVV:PPPP|big]   (needs write
   access to /dev/uinput). */
#include <fcntl.h>
#include <linux/uinput.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>

static int fd;
static volatile sig_atomic_t stop;

static void on_signal(int sig)
{
    (void)sig;
    stop = 1;
}

static void abs_axis(int code, int min, int max)
{
    struct uinput_abs_setup a;
    memset(&a, 0, sizeof a);
    a.code = code;
    a.absinfo.minimum = min;
    a.absinfo.maximum = max;
    if (ioctl(fd, UI_SET_ABSBIT, code) < 0 || ioctl(fd, UI_ABS_SETUP, &a) < 0)
        perror("abs setup");
}

int main(int argc, char **argv)
{
    int seconds = argc > 1 ? atoi(argv[1]) : 30;
    unsigned vendor = 0x1209, product = 0x0001;
    int big = argc > 2 && strcmp(argv[2], "big") == 0;
    struct uinput_setup s;

    if (big) {
        product = 0x0003;
    } else if (argc > 2 && sscanf(argv[2], "%4x:%4x", &vendor, &product) != 2) {
        fprintf(stderr, "usage: uinput-joystick SECONDS [VVVV:PPPP|big]\n");
        return 2;
    }

    fd = open("/dev/uinput", O_WRONLY | O_NONBLOCK);
    if (fd < 0) {
        perror("open /dev/uinput");
        return 1;
    }
    ioctl(fd, UI_SET_EVBIT, EV_KEY);
    for (int code = BTN_TRIGGER; code <= BTN_BASE2; code++)
        ioctl(fd, UI_SET_KEYBIT, code);
    ioctl(fd, UI_SET_EVBIT, EV_ABS);
    abs_axis(ABS_X, 0, 1023);
    abs_axis(ABS_Y, 0, 1023);
    abs_axis(ABS_RZ, 0, 255);
    abs_axis(ABS_THROTTLE, 0, 255);
    abs_axis(ABS_HAT0X, -1, 1);
    abs_axis(ABS_HAT0Y, -1, 1);
    if (big) {
        /* Seven more axes, three more hats and 140 more buttons, none of
           them BTN_GAMEPAD, so SDL still builds no gamepad mapping. */
        static const int more[] = { ABS_Z, ABS_RX, ABS_RY, ABS_RUDDER, ABS_WHEEL, ABS_GAS, ABS_BRAKE };
        for (unsigned i = 0; i < sizeof more / sizeof more[0]; i++)
            abs_axis(more[i], 0, 255);
        for (int code = ABS_HAT1X; code <= ABS_HAT3Y; code++)
            abs_axis(code, -1, 1);
        for (int code = BTN_BASE2 + 1; code <= BTN_DEAD; code++)
            ioctl(fd, UI_SET_KEYBIT, code);
        for (int code = BTN_TRIGGER_HAPPY1; code <= BTN_TRIGGER_HAPPY40; code++)
            ioctl(fd, UI_SET_KEYBIT, code);
        for (int code = KEY_NUMERIC_0; code < KEY_NUMERIC_0 + 92; code++)
            ioctl(fd, UI_SET_KEYBIT, code);
    }

    memset(&s, 0, sizeof s);
    s.id.bustype = BUS_USB;
    s.id.vendor = (unsigned short)vendor;
    s.id.product = (unsigned short)product;
    s.id.version = 1;
    strcpy(s.name, big ? "PadForge Test Big Joystick" : "PadForge Test Joystick");
    if (ioctl(fd, UI_DEV_SETUP, &s) < 0 || ioctl(fd, UI_DEV_CREATE) < 0) {
        perror("create");
        return 1;
    }
    signal(SIGTERM, on_signal);
    signal(SIGINT, on_signal);
    printf("CREATED for %d s\n", seconds);
    fflush(stdout);
    for (int t = 0; t < seconds && !stop; t++)
        sleep(1);
    ioctl(fd, UI_DEV_DESTROY);
    close(fd);
    return 0;
}
