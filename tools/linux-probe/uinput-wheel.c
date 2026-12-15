/* A uinput device with a Logitech G29's vendor and product IDs (046d:c24f),
   for tests of the pad page's Wheel group. PadForge takes a device for
   a Logitech, Fanatec or Thrustmaster wheel by its IDs alone, connected or
   not (WheelCenteringFacts.cs 41-49 and LogitechRawHidWriter.IsLogitechWheel
   at bb59658c8), so the group shows for its row while it runs and after it
   stops. A real G29 cannot be copied through uhid instead: hid-lg claims
   its IDs and refuses any device not on usbhid (hid-lg.c 758-759 and
   usbhid/hid-core.c 1360-1363 at rpi-6.18.y c9052a6), and hid-generic
   leaves IDs another driver claims alone (hid-generic.c 37-58).

   Its axes and buttons are the test joystick's (uinput-joystick.c), not a
   G29's: X, Y, a twist and a throttle, one hat and eight buttons from
   BTN_TRIGGER, so udev marks it ID_INPUT_JOYSTICK and SDL opens it as a
   joystick through evdev (SDL_evdev_capabilities.c 97-123 in the SDL fork
   at a322fcfced). It has no force feedback and no hidraw node, so nothing a
   wheel writer sends can reach it. Its name is "PadForge Test Wheel".

   Usage: uinput-wheel SECONDS   (needs write access to /dev/uinput). */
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
    fd = open("/dev/uinput", O_WRONLY | O_NONBLOCK);
    if (fd < 0) {
        perror("open /dev/uinput");
        return 1;
    }
    signal(SIGINT, on_signal);
    signal(SIGTERM, on_signal);
    ioctl(fd, UI_SET_EVBIT, EV_KEY);
    ioctl(fd, UI_SET_EVBIT, EV_ABS);
    for (int b = 0; b < 8; b++) ioctl(fd, UI_SET_KEYBIT, BTN_TRIGGER + b);
    abs_axis(ABS_X, 0, 1023);
    abs_axis(ABS_Y, 0, 1023);
    abs_axis(ABS_RZ, 0, 255);
    abs_axis(ABS_THROTTLE, 0, 255);
    abs_axis(ABS_HAT0X, -1, 1);
    abs_axis(ABS_HAT0Y, -1, 1);
    struct uinput_setup s;
    memset(&s, 0, sizeof s);
    s.id.bustype = BUS_USB;
    s.id.vendor = 0x046d;
    s.id.product = 0xc24f;
    s.id.version = 1;
    strncpy(s.name, "PadForge Test Wheel", UINPUT_MAX_NAME_SIZE - 1);
    if (ioctl(fd, UI_DEV_SETUP, &s) < 0 || ioctl(fd, UI_DEV_CREATE) < 0) {
        perror("create");
        return 1;
    }
    printf("CREATED for %d s\n", seconds);
    fflush(stdout);
    for (int i = 0; i < seconds * 10 && !stop; i++) usleep(100000);
    ioctl(fd, UI_DEV_DESTROY);
    close(fd);
    printf("down\n");
    return 0;
}
