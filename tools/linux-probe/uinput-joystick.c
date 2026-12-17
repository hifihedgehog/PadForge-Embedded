/* A uinput joystick for tests: X, Y, a twist and a throttle, one hat,
   and eight joystick buttons from BTN_TRIGGER, so udev's input_id marks it
   ID_INPUT_JOYSTICK and SDL opens it as a joystick (SDL_evdev_capabilities.c
   97-123 in the SDL fork at a322fcfced). It carries no BTN_GAMEPAD button,
   so SDL builds no gamepad mapping for it (SDL_sysjoystick.c 2319), and the
   box lists it as a joystick, the kind of row the Devices page offers
   Submit Device Mapping for. It carries the pid.codes test IDs (1209:0001),
   not any real stick's, unless VVVV:PPPP gives others: PadForge reads some
   facts of a device from its record's IDs alone, such as the haptic tones
   of a Steam Controller (HapticToneService.FamilyOf), and those IDs show
   the page the rows such a device has. Usage: uinput-joystick SECONDS
   [VVVV:PPPP]   (needs write access to /dev/uinput). */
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
    struct uinput_setup s;

    if (argc > 2 && sscanf(argv[2], "%4x:%4x", &vendor, &product) != 2) {
        fprintf(stderr, "usage: uinput-joystick SECONDS [VVVV:PPPP]\n");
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

    memset(&s, 0, sizeof s);
    s.id.bustype = BUS_USB;
    s.id.vendor = (unsigned short)vendor;
    s.id.product = (unsigned short)product;
    s.id.version = 1;
    strcpy(s.name, "PadForge Test Joystick");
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
