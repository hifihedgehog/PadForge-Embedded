/* A uinput mouse for tests: left, right and middle buttons, X and Y,
   and a wheel, so udev's input_id marks it ID_INPUT_MOUSE and the box lists
   it as a mouse. It carries the pid.codes test IDs (1209:0001), not any real
   mouse's. Usage: uinput-mouse SECONDS [move | sweep]   (needs write access
   to /dev/uinput). With move, it moves one count right and one back every
   second, so a reader sees it move. With sweep it goes right for a second
   and left for a second, 8 counts every 10 ms, as a hand moves one. */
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

static void emit(int type, int code, int value)
{
    struct input_event e;
    memset(&e, 0, sizeof e);
    e.type = type;
    e.code = code;
    e.value = value;
    if (write(fd, &e, sizeof e) < 0)
        perror("write");
}

int main(int argc, char **argv)
{
    int seconds = argc > 1 ? atoi(argv[1]) : 30;
    int move = argc > 2 && strcmp(argv[2], "move") == 0;
    int sweep = argc > 2 && strcmp(argv[2], "sweep") == 0;
    struct uinput_setup s;

    fd = open("/dev/uinput", O_WRONLY | O_NONBLOCK);
    if (fd < 0) {
        perror("open /dev/uinput");
        return 1;
    }
    ioctl(fd, UI_SET_EVBIT, EV_KEY);
    ioctl(fd, UI_SET_KEYBIT, BTN_LEFT);
    ioctl(fd, UI_SET_KEYBIT, BTN_RIGHT);
    ioctl(fd, UI_SET_KEYBIT, BTN_MIDDLE);
    ioctl(fd, UI_SET_EVBIT, EV_REL);
    ioctl(fd, UI_SET_RELBIT, REL_X);
    ioctl(fd, UI_SET_RELBIT, REL_Y);
    ioctl(fd, UI_SET_RELBIT, REL_WHEEL);

    memset(&s, 0, sizeof s);
    s.id.bustype = BUS_USB;
    s.id.vendor = 0x1209;
    s.id.product = 0x0001;
    s.id.version = 1;
    strcpy(s.name, "PadForge Test Mouse");
    if (ioctl(fd, UI_DEV_SETUP, &s) < 0 || ioctl(fd, UI_DEV_CREATE) < 0) {
        perror("create");
        return 1;
    }
    signal(SIGTERM, on_signal);
    signal(SIGINT, on_signal);
    printf("CREATED move=%d sweep=%d for %d s\n", move, sweep, seconds);
    fflush(stdout);
    for (int t = 0; t < seconds && !stop; t++) {
        if (move) {
            emit(EV_REL, REL_X, 1);
            emit(EV_SYN, SYN_REPORT, 0);
            emit(EV_REL, REL_X, -1);
            emit(EV_SYN, SYN_REPORT, 0);
        }
        if (sweep) {
            for (int i = 0; i < 100 && !stop; i++) {
                emit(EV_REL, REL_X, t % 2 ? -8 : 8);
                emit(EV_SYN, SYN_REPORT, 0);
                usleep(10000);
            }
            continue;
        }
        sleep(1);
    }
    ioctl(fd, UI_DEV_DESTROY);
    close(fd);
    return 0;
}
