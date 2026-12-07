/* A uinput copy of the Xbox Series X|S pad as the kernel's xpad driver lists
   it on a Raspberry Pi (/proc/bus/input/devices and EVIOCGABS): the same
   name, bus, vendor, product and version, the same eleven buttons, KEY_RECORD
   for Share, and the same axis ranges. SDL builds its GUID from these, so it
   finds the same mapping it finds for the real pad. The real pad also lists
   force feedback, which this copy leaves out, so SDL reports no rumble on it.
   Usage: uinput-series SECONDS [noshare]   (needs write access to /dev/uinput) */
#include <fcntl.h>
#include <linux/uinput.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>

static int fd;
static volatile sig_atomic_t stop;

static void on_signal(int sig)
{
    (void)sig;
    stop = 1;
}

static void abs_axis(int code, int min, int max, int fuzz, int flat)
{
    struct uinput_abs_setup a;
    memset(&a, 0, sizeof a);
    a.code = code;
    a.absinfo.minimum = min;
    a.absinfo.maximum = max;
    a.absinfo.fuzz = fuzz;
    a.absinfo.flat = flat;
    if (ioctl(fd, UI_SET_ABSBIT, code) < 0 || ioctl(fd, UI_ABS_SETUP, &a) < 0)
        perror("abs setup");
}

int main(int argc, char **argv)
{
    int seconds = argc > 1 ? atoi(argv[1]) : 30;
    int share = !(argc > 2 && strcmp(argv[2], "noshare") == 0);
    /* KEY bitmap 7cdb000000000000 0 8000000000 0 0: codes 304-305, 307-308,
       310-311 and 314-318, and 167 (KEY_RECORD). */
    static const int buttons[] = { BTN_SOUTH, BTN_EAST, BTN_NORTH, BTN_WEST, BTN_TL, BTN_TR,
                                   BTN_SELECT, BTN_START, BTN_MODE, BTN_THUMBL, BTN_THUMBR };
    struct uinput_setup s;

    fd = open("/dev/uinput", O_WRONLY | O_NONBLOCK);
    if (fd < 0) {
        perror("open /dev/uinput");
        return 1;
    }
    ioctl(fd, UI_SET_EVBIT, EV_KEY);
    for (unsigned i = 0; i < sizeof buttons / sizeof buttons[0]; i++)
        ioctl(fd, UI_SET_KEYBIT, buttons[i]);
    if (share)
        ioctl(fd, UI_SET_KEYBIT, KEY_RECORD);
    /* ABS bitmap 3003f, ranges as EVIOCGABS read them on the real pad. */
    ioctl(fd, UI_SET_EVBIT, EV_ABS);
    abs_axis(ABS_X, -32768, 32767, 16, 128);
    abs_axis(ABS_Y, -32768, 32767, 16, 128);
    abs_axis(ABS_Z, 0, 1023, 0, 0);
    abs_axis(ABS_RX, -32768, 32767, 16, 128);
    abs_axis(ABS_RY, -32768, 32767, 16, 128);
    abs_axis(ABS_RZ, 0, 1023, 0, 0);
    abs_axis(ABS_HAT0X, -1, 1, 0, 0);
    abs_axis(ABS_HAT0Y, -1, 1, 0, 0);

    memset(&s, 0, sizeof s);
    s.id.bustype = BUS_USB;
    s.id.vendor = 0x045e;
    s.id.product = 0x0b12;
    s.id.version = 0x0517;
    strcpy(s.name, "Microsoft Xbox Series S|X Controller");
    if (ioctl(fd, UI_DEV_SETUP, &s) < 0 || ioctl(fd, UI_DEV_CREATE) < 0) {
        perror("create");
        return 1;
    }
    signal(SIGTERM, on_signal);
    signal(SIGINT, on_signal);
    struct timespec now;
    clock_gettime(CLOCK_REALTIME, &now);
    printf("CREATED share=%d for %d s at %ld.%03ld\n", share, seconds, (long)now.tv_sec, now.tv_nsec / 1000000);
    fflush(stdout);
    for (int i = 0; i < seconds * 10 && !stop; i++)
        usleep(100000);
    ioctl(fd, UI_DEV_DESTROY);
    close(fd);
    printf("DESTROYED\n");
    return 0;
}
