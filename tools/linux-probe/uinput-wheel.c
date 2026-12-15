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
   at a322fcfced). Its name is "PadForge Test Wheel".

   It reports the force feedback a G29 reports under hid-lg4ff: constant
   force and autocenter (hid-lg4ff.c 88-92 and 1350-1352 at rpi-6.18.y
   c9052a6) and the gain and 16 effects input_ff_create_memless adds
   (ff-memless.c 27, 513 and 515). So SDL opens it as a haptic device
   (SDL_syshaptic.c 88-117 and 504-515 in the SDL fork) and PadForge keeps
   a force feedback state for it (UserDevice.cs 1116-1120),
   which its force feedback pass needs before it steps the wheel's
   centering (InputManager.Step2.UpdateInputStates.cs 959-984 and 1721).
   The kernel holds an effect's upload or erase until this process answers
   it, for up to 30 s (uinput.c 193-199 at linux-input 62f4c99), so each
   one is accepted as it comes, as uinput.h 173-209 sets out. It has no
   hidraw node, so the raw HID wheel writers cannot reach it.

   X rests at its middle. With sweep, X turns 300 of its 1023 each way of
   its middle and back once every 4 s, written every 20 ms, so the wheel's
   angle that PadForge reads moves while it runs. With hold N, X stands N
   from its middle for the whole run, so the wheel stays still off center.
   SDL reads that value when it first updates the joystick
   (SDL_sysjoystick.c 1911-1913 in the SDL fork at a322fcfced).

   With generic it takes the IDs of a Simagic wheelbase (0483:0522), which
   SDL types a wheel (SDL_joystick.c 632) and PadForge's native writers do
   not take. PadForge maps SDL's wheel type to its Driving type
   (SdlDeviceWrapper.cs 3273 at bb59658c8) and reads such a wheel's modes
   from its haptic features: Vehicle with a constant force, Spring with a
   spring (WheelCenteringFacts.cs 50-59, ForceFeedbackState.cs 931-936 and
   1110-1115). It then reports a constant force, a spring, a damper, a
   friction and the gain, each a haptic feature to SDL (SDL_syshaptic.c
   100-113), and PadForge steps its centering in the generic branch
   (InputManager.Step2.UpdateInputStates.cs 1950-1969). PadForge lists no
   torque for these IDs (WheelTorqueList.cs 33-60). nospring leaves the
   spring out. noconstant leaves the constant force out, and PadForge then
   closes the haptic device, which has no left-right, sine or constant
   effect (SdlDeviceWrapper.cs 1099-1112). periodic adds a periodic sine,
   as hid-pidff lists for a wheel that has one (hid-pidff.c 1374-1377 at
   rpi-6.18.y c9052a6). The kernel then adds rumble to the device
   (ff-core.c 326-328), which SDL lists as left-right (SDL_syshaptic.c
   114).

   The kernel holds the process that sends an effect until this one
   answers, so the run waits on the device between its 20 ms steps and
   answers each request as it comes. The closing line counts the requests
   by effect and gives the last and the largest constant force level, and
   the last spring's coefficients on its first axis, which SDL copies from
   its own (SDL_syshaptic.c 843-844) and PadForge sets both to the Auto
   Centering Strength's share of 32767 (ForceFeedbackState.cs 957-958 and
   1082-1083 at bb59658c8).

   Usage: uinput-wheel SECONDS [sweep | hold N] [generic] [nospring]
   [noconstant] [periodic]   (needs write access to /dev/uinput; build
   with -lm). */
#include <fcntl.h>
#include <linux/input.h>
#include <linux/uinput.h>
#include <math.h>
#include <poll.h>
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

static void abs_axis(int code, int min, int max, int value)
{
    struct uinput_abs_setup a;
    memset(&a, 0, sizeof a);
    a.code = code;
    a.absinfo.minimum = min;
    a.absinfo.maximum = max;
    a.absinfo.value = value;
    if (ioctl(fd, UI_SET_ABSBIT, code) < 0 || ioctl(fd, UI_ABS_SETUP, &a) < 0)
        perror("abs setup");
}

/* What the box asked of the wheel's force feedback, for the closing line. */
static unsigned uploads, erases, plays;
static unsigned constants, springs, dampers, frictions;
static int last_level, largest_level;
static int spring_right, spring_left;

/* Answers the kernel's force feedback requests waiting on the device, and
   counts the rest: an effect played or stopped, the gain and the autocenter
   come as EV_FF events (uinput.c 231-244). */
static void serve(void)
{
    struct input_event e;
    while (read(fd, &e, sizeof e) == (ssize_t)sizeof e) {
        if (e.type == EV_UINPUT && e.code == UI_FF_UPLOAD) {
            struct uinput_ff_upload up;
            memset(&up, 0, sizeof up);
            up.request_id = e.value;
            if (ioctl(fd, UI_BEGIN_FF_UPLOAD, &up) < 0) { perror("begin upload"); continue; }
            up.retval = 0;
            if (ioctl(fd, UI_END_FF_UPLOAD, &up) < 0) perror("end upload");
            uploads++;
            if (up.effect.type == FF_CONSTANT) {
                constants++;
                last_level = up.effect.u.constant.level;
                if (abs(last_level) > abs(largest_level)) largest_level = last_level;
            } else if (up.effect.type == FF_SPRING) {
                springs++;
                spring_right = up.effect.u.condition[0].right_coeff;
                spring_left = up.effect.u.condition[0].left_coeff;
            }
            else if (up.effect.type == FF_DAMPER) dampers++;
            else if (up.effect.type == FF_FRICTION) frictions++;
        } else if (e.type == EV_UINPUT && e.code == UI_FF_ERASE) {
            struct uinput_ff_erase er;
            memset(&er, 0, sizeof er);
            er.request_id = e.value;
            if (ioctl(fd, UI_BEGIN_FF_ERASE, &er) < 0) { perror("begin erase"); continue; }
            er.retval = 0;
            if (ioctl(fd, UI_END_FF_ERASE, &er) < 0) perror("end erase");
            erases++;
        } else if (e.type == EV_FF) {
            plays++;
        }
    }
}

static long long now_ms(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (long long)t.tv_sec * 1000 + t.tv_nsec / 1000000;
}

/* Waits until the given time, answering each request as it comes. */
static void serve_until(long long until)
{
    struct pollfd p = { .fd = fd, .events = POLLIN };
    long long left;
    while (!stop && (left = until - now_ms()) > 0) {
        if (poll(&p, 1, (int)left) > 0) serve();
    }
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
    int sweep = 0, hold = 0, generic = 0, spring = 1, constant = 1, periodic = 0;
    for (int a = 2; a < argc; a++) {
        if (strcmp(argv[a], "sweep") == 0) sweep = 1;
        else if (strcmp(argv[a], "hold") == 0 && a + 1 < argc) hold = atoi(argv[++a]);
        else if (strcmp(argv[a], "generic") == 0) generic = 1;
        else if (strcmp(argv[a], "nospring") == 0) spring = 0;
        else if (strcmp(argv[a], "noconstant") == 0) constant = 0;
        else if (strcmp(argv[a], "periodic") == 0) periodic = 1;
    }
    if (hold < -512) hold = -512;
    if (hold > 511) hold = 511;
    fd = open("/dev/uinput", O_RDWR | O_NONBLOCK);
    if (fd < 0) {
        perror("open /dev/uinput");
        return 1;
    }
    signal(SIGINT, on_signal);
    signal(SIGTERM, on_signal);
    ioctl(fd, UI_SET_EVBIT, EV_KEY);
    ioctl(fd, UI_SET_EVBIT, EV_ABS);
    for (int b = 0; b < 8; b++) ioctl(fd, UI_SET_KEYBIT, BTN_TRIGGER + b);
    abs_axis(ABS_X, 0, 1023, 512 + hold);
    abs_axis(ABS_Y, 0, 1023, 0);
    abs_axis(ABS_RZ, 0, 255, 0);
    abs_axis(ABS_THROTTLE, 0, 255, 0);
    abs_axis(ABS_HAT0X, -1, 1, 0);
    abs_axis(ABS_HAT0Y, -1, 1, 0);
    ioctl(fd, UI_SET_EVBIT, EV_FF);
    if (constant) ioctl(fd, UI_SET_FFBIT, FF_CONSTANT);
    if (generic) {
        if (spring) ioctl(fd, UI_SET_FFBIT, FF_SPRING);
        ioctl(fd, UI_SET_FFBIT, FF_DAMPER);
        ioctl(fd, UI_SET_FFBIT, FF_FRICTION);
        if (periodic) {
            ioctl(fd, UI_SET_FFBIT, FF_PERIODIC);
            ioctl(fd, UI_SET_FFBIT, FF_SINE);
        }
    } else {
        ioctl(fd, UI_SET_FFBIT, FF_AUTOCENTER);
    }
    ioctl(fd, UI_SET_FFBIT, FF_GAIN);
    struct uinput_setup s;
    memset(&s, 0, sizeof s);
    s.id.bustype = BUS_USB;
    s.id.vendor = generic ? 0x0483 : 0x046d;
    s.id.product = generic ? 0x0522 : 0xc24f;
    s.id.version = 1;
    strncpy(s.name, "PadForge Test Wheel", UINPUT_MAX_NAME_SIZE - 1);
    s.ff_effects_max = 16;
    if (ioctl(fd, UI_DEV_SETUP, &s) < 0 || ioctl(fd, UI_DEV_CREATE) < 0) {
        perror("create");
        return 1;
    }
    printf("CREATED for %d s%s%s%s%s, X %s %d\n", seconds, generic ? ", generic" : "",
           generic && !spring ? ", no spring" : "", !constant ? ", no constant force" : "",
           generic && periodic ? ", periodic" : "",
           sweep ? "sweeping about" : "at", 512 + hold);
    fflush(stdout);
    long long next = now_ms();
    for (int i = 0; i < seconds * 50 && !stop; i++) {
        serve();
        if (sweep) {
            emit(EV_ABS, ABS_X, 512 + (int)lround(300.0 * sin(2.0 * M_PI * i / 200.0)));
            emit(EV_SYN, SYN_REPORT, 0);
        }
        next += 20;
        serve_until(next);
    }
    ioctl(fd, UI_DEV_DESTROY);
    close(fd);
    printf("down: %u uploads (%u constant, %u spring, %u damper, %u friction), %u erases, "
           "%u other force feedback events; constant level last %d, largest %d; "
           "spring coefficients last %d right, %d left\n",
           uploads, constants, springs, dampers, frictions, erases, plays, last_level, largest_level,
           spring_right, spring_left);
    return 0;
}
