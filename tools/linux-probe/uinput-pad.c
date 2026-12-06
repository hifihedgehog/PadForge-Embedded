/* Creates a virtual gamepad through /dev/uinput and plays a fixed sequence:
   five rounds of button south down and up, stick X to full and back, and hat
   up and back, 100 ms apart. Prints the CLOCK_REALTIME time of each change in
   nanoseconds, to compare with the times the probe prints when it sees them.
   Usage: uinput-pad [delay_ms_before_first_change]  (needs write access to /dev/uinput) */
#include <fcntl.h>
#include <linux/uinput.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>

static int fd;

static long long now_ns(void)
{
    struct timespec t;
    clock_gettime(CLOCK_REALTIME, &t);
    return (long long)t.tv_sec * 1000000000LL + t.tv_nsec;
}

static void emit(int type, int code, int value)
{
    struct input_event e;
    memset(&e, 0, sizeof e);
    e.type = type;
    e.code = code;
    e.value = value;
    if (write(fd, &e, sizeof e) != (ssize_t)sizeof e)
        perror("write");
}

static void report(const char *what)
{
    emit(EV_SYN, SYN_REPORT, 0);
    printf("INJECT %lld %s\n", now_ns(), what);
    fflush(stdout);
}

static void abs_axis(int code, int min, int max, int flat)
{
    struct uinput_abs_setup a;
    memset(&a, 0, sizeof a);
    a.code = code;
    a.absinfo.minimum = min;
    a.absinfo.maximum = max;
    a.absinfo.flat = flat;
    if (ioctl(fd, UI_SET_ABSBIT, code) < 0 || ioctl(fd, UI_ABS_SETUP, &a) < 0)
        perror("abs setup");
}

int main(int argc, char **argv)
{
    int delay_ms = argc > 1 ? atoi(argv[1]) : 3000;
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
    ioctl(fd, UI_SET_EVBIT, EV_ABS);
    abs_axis(ABS_X, -32768, 32767, 128);
    abs_axis(ABS_Y, -32768, 32767, 128);
    abs_axis(ABS_RX, -32768, 32767, 128);
    abs_axis(ABS_RY, -32768, 32767, 128);
    abs_axis(ABS_Z, 0, 255, 0);
    abs_axis(ABS_RZ, 0, 255, 0);
    abs_axis(ABS_HAT0X, -1, 1, 0);
    abs_axis(ABS_HAT0Y, -1, 1, 0);

    /* The Xbox 360 wired ids, so SDL's mapping database treats it as a gamepad. */
    memset(&s, 0, sizeof s);
    s.id.bustype = BUS_USB;
    s.id.vendor = 0x045e;
    s.id.product = 0x028e;
    s.id.version = 0x0110;
    strcpy(s.name, "Virtual test pad");
    if (ioctl(fd, UI_DEV_SETUP, &s) < 0 || ioctl(fd, UI_DEV_CREATE) < 0) {
        perror("create");
        return 1;
    }
    printf("CREATED %lld\n", now_ns());
    fflush(stdout);
    usleep((useconds_t)delay_ms * 1000);

    for (int r = 0; r < 5; r++) {
        emit(EV_KEY, BTN_SOUTH, 1); report("button south down"); usleep(100000);
        emit(EV_KEY, BTN_SOUTH, 0); report("button south up"); usleep(100000);
        emit(EV_ABS, ABS_X, 32767); report("axis x full"); usleep(100000);
        emit(EV_ABS, ABS_X, 0); report("axis x center"); usleep(100000);
        emit(EV_ABS, ABS_HAT0Y, -1); report("hat up"); usleep(100000);
        emit(EV_ABS, ABS_HAT0Y, 0); report("hat center"); usleep(100000);
    }
    usleep(1000000);
    ioctl(fd, UI_DEV_DESTROY);
    close(fd);
    printf("DESTROYED %lld\n", now_ns());
    return 0;
}
