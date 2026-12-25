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
   joystick through evdev (SDL_evdev_capabilities.c 100-126 in the SDL fork
   at 7bd9f13988). Its name is "PadForge Test Wheel".

   It reports the force feedback a G29 reports under hid-lg4ff: constant
   force and autocenter (hid-lg4ff.c 88-92 and 1350-1352 at rpi-6.18.y
   c9052a6) and the gain and 16 effects input_ff_create_memless adds
   (ff-memless.c 27, 513 and 515). So SDL opens it as a haptic device
   (SDL_syshaptic.c 89-118 and 505-516 in the SDL fork) and PadForge keeps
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
   (SDL_sysjoystick.c 1891-1893 in the SDL fork at 7bd9f13988).

   With generic it takes the IDs of a Simagic wheelbase (0483:0522), which
   SDL types a wheel (SDL_joystick.c 634) and PadForge's native writers do
   not take. PadForge maps SDL's wheel type to its Driving type
   (SdlDeviceWrapper.cs 3273 at bb59658c8) and reads such a wheel's modes
   from its haptic features: Vehicle with a constant force, Spring with a
   spring (WheelCenteringFacts.cs 50-59, ForceFeedbackState.cs 931-936 and
   1110-1115). It then reports a constant force, a spring, a damper, a
   friction and the gain, each a haptic feature to SDL (SDL_syshaptic.c
   101-114), and PadForge steps its centering in the generic branch
   (InputManager.Step2.UpdateInputStates.cs 1950-1969). PadForge lists no
   torque for these IDs (WheelTorqueList.cs 33-60). nospring leaves the
   spring out. noconstant leaves the constant force out, and PadForge then
   closes the haptic device, which has no left-right, sine or constant
   effect (SdlDeviceWrapper.cs 1099-1112). periodic adds a periodic sine,
   as hid-pidff lists for a wheel that has one (hid-pidff.c 1374-1377 at
   rpi-6.18.y c9052a6). The kernel then adds rumble to the device
   (ff-core.c 326-328), which SDL lists as left-right (SDL_syshaptic.c
   115).

   The kernel holds the process that sends an effect until this one
   answers, so the run waits on the device between its 20 ms steps and
   answers each request as it comes. The closing line counts the requests
   by effect and gives the last and the largest constant force level, and
   the last spring's coefficients on its first axis, which SDL copies from
   its own (SDL_syshaptic.c 844-845) and PadForge sets both to the Auto
   Centering Strength's share of 32767 (ForceFeedbackState.cs 957-958 and
   1082-1083 at bb59658c8).

   With turn it is a wheel that moves: a rim with inertia and friction
   that the effects playing now push. It is for PadForge's Release Test,
   which pushes a wheel, lets it go and measures how it returns. Each
   effect's sign and size are the kernel's (references at linux-input
   62f4c99 unless named):
   - A constant force plays at its level over 32767 of the wheel's torque,
     along its direction. Direction 0x4000 is left (uapi input.h 467-471),
     so a positive level there pushes X down. PadForge's centering sends
     every level from the east (ForceFeedbackState.cs 1178-1189 at
     bb59658c8), which SDL turns into 0x4000 (SDL_syshaptic.c 664-667, and
     SDL_haptic.h 466-467 for a direction as where a force comes from). A
     driver takes the sine of the direction as the level's share on X
     (ff-memless.c 252-257, new-lg4ff 2092db1 hid-lg4ff.c 753 and 639).
   - A spring pulls X back to its dead band, harder the farther out, by
     the coefficient of the side X is on. A damper and a friction push
     against X's motion. Each stops at its side's saturation, whose most is
     0xffff (uapi input.h 367-386, SDL_haptic.h 744-749, new-lg4ff
     hid-lg4ff.c 709-727).
   - The gain scales them all (ff.rst 183-201). An effect plays from an
     EV_FF event with a count to one with 0, or until it is erased, and
     goes on playing through an update (ff.rst 142-181 and 224-233).
   The kernel gives no unit for a coefficient, so spring K and damper K say
   what the full one is on this wheel, in N.m per half range and in N.m.s
   per radian. The motion is that of PadForge's own simulated wheel
   (WheelPlant.cs 100-138 at bb59658c8), in tenths of a millisecond by the
   monotonic clock: friction holds a wheel at rest and slows one that
   turns, a constant force takes hold after the delay, and the wheel's own
   effects take hold at once. So a run's measurement can be held against
   the numbers the wheel was started with. reverse has the motor answer a
   constant force the other way, which PadForge reads from the first motion
   (ReleaseTest.cs 367-370 at bb59658c8).

   X has 16 bits then, or bits N, and is sent each millisecond it changed.
   For the first 10 s the wheel turns itself 30 degrees each way, as a
   real one does when it is plugged in, and stops at its middle. SDL gives
   no motion of an axis until it has moved an 80th of its range from its
   first value (SDL_joystick.c 3808-3819 in the SDL fork), so a wheel that
   had never turned would hide the start of its first motion.

   trace FILE writes, as the run ends, a line for each millisecond in which
   the wheel or what plays on it changed: the milliseconds since the start,
   X, the angle in degrees, the speed in degrees a second, the constant
   level asked for, the spring's and the damper's coefficients, the
   friction's saturation, and how many effects play. Its first line gives
   the wall clock at the start.

   Usage: uinput-wheel SECONDS [sweep | hold N | turn] [generic]
   [nospring] [noconstant] [periodic]   and with turn [torque NM]
   [inertia KGM2] [friction NM] [delay MS] [spring K] [damper K]
   [range DEGREES] [bits N] [reverse] [trace FILE]   (needs write access
   to /dev/uinput, and root for a real-time turn on the clock, build with
   -lm). */
#define _GNU_SOURCE
#include <fcntl.h>
#include <linux/input.h>
#include <linux/uinput.h>
#include <math.h>
#include <poll.h>
#include <sched.h>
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

/* The effects the box holds on the wheel, by the kernel's id. */
#define EFFECTS 16
static struct { int there, playing; struct ff_effect e; } held[EFFECTS];
static unsigned gain = 0xffff;

/* The wheel that turns: its numbers, then its state. */
static int turns;
static double most_torque = 2.2, inertia = 0.015, rest_friction = 0.15, delay_ms = 8.0;
static double full_spring = 12.0, full_damper = 0.30, half_range = 450.0 * M_PI / 180.0;
static int reverse;
static double angle, speed, share;
static long long model_us;

/* The constant force asked for, waiting out the delay. */
#define WAITS 1024
static struct { long long due; double share; } waits[WAITS];
static unsigned wait_in, wait_out;
static double asked;

static long long now_us(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (long long)t.tv_sec * 1000000 + t.tv_nsec / 1000;
}

static double within(double v, double most)
{
    return v > most ? most : v < -most ? -most : v;
}

/* A condition's force against a value that is right of 0 or left of it: the
   side's coefficient of the full strength, up to the side's saturation. */
static double condition(const struct ff_condition_effect *c, double v, double full)
{
    double k = (v > 0 ? c->right_coeff : c->left_coeff) / 32767.0 * gain / 65535.0;
    double most = (v > 0 ? c->right_saturation : c->left_saturation) / 65535.0 * most_torque;
    return within(k * full * v, most);
}

/* A tenth of a millisecond of the wheel. */
static void turn_on(void)
{
    const double dt = 0.0001;
    double torque;
    int i;
    while (wait_out != wait_in && waits[wait_out % WAITS].due <= model_us) share = waits[wait_out++ % WAITS].share;
    torque = (reverse ? 1 : -1) * share * most_torque;
    for (i = 0; i < EFFECTS; i++) {
        const struct ff_condition_effect *c = &held[i].e.u.condition[0];
        if (!held[i].playing) continue;
        if (held[i].e.type == FF_SPRING) {
            double x = angle / half_range, middle = c->center / 32767.0, band = c->deadband / 2 / 32767.0;
            if (x > middle + band) torque -= condition(c, x - middle - band, full_spring);
            else if (x < middle - band) torque -= condition(c, x - middle + band, full_spring);
        } else if (held[i].e.type == FF_DAMPER) {
            torque -= condition(c, speed, full_damper);
        } else if (held[i].e.type == FF_FRICTION) {
            /* A steep damper under a limit, 5 N.m.s a radian (WheelPlant.cs 50-52). */
            torque -= condition(c, speed, 5.0);
        }
    }
    if (speed == 0) {
        if (fabs(torque) > rest_friction)
            speed = (torque - copysign(rest_friction, torque)) / inertia * dt;
    } else {
        double before = speed;
        speed += (torque - copysign(rest_friction, speed)) / inertia * dt;
        /* Friction stops a wheel, it never turns it around. */
        if (before * speed < 0) speed = 0;
    }
    angle += speed * dt;
    if (fabs(angle) > half_range) {
        angle = copysign(half_range, angle);
        speed = 0;
    }
}

static void turn_until(long long us)
{
    while (model_us + 100 <= us) {
        model_us += 100;
        turn_on();
    }
}

/* Takes the constant forces playing now, along X, as one share of the
   wheel's torque, which reaches the rim after the delay. */
static void take_constant(void)
{
    double sum = 0;
    for (int i = 0; i < EFFECTS; i++)
        if (held[i].playing && held[i].e.type == FF_CONSTANT)
            sum += held[i].e.u.constant.level / 32767.0 * sin(held[i].e.direction * M_PI / 0x8000);
    sum = within(sum * gain / 65535.0, 1.0);
    if (sum == asked || wait_in - wait_out >= WAITS) return;
    asked = sum;
    waits[wait_in % WAITS].due = model_us + (long long)(delay_ms * 1000);
    waits[wait_in++ % WAITS].share = sum;
}

/* Answers the kernel's force feedback requests waiting on the device, and
   counts the rest: an effect played or stopped, the gain and the autocenter
   come as EV_FF events (uinput.c 231-244). */
static void serve(void)
{
    struct input_event e;
    while (read(fd, &e, sizeof e) == (ssize_t)sizeof e) {
        if (turns) turn_until(now_us());
        if (e.type == EV_UINPUT && e.code == UI_FF_UPLOAD) {
            struct uinput_ff_upload up;
            memset(&up, 0, sizeof up);
            up.request_id = e.value;
            if (ioctl(fd, UI_BEGIN_FF_UPLOAD, &up) < 0) { perror("begin upload"); continue; }
            up.retval = 0;
            if (ioctl(fd, UI_END_FF_UPLOAD, &up) < 0) perror("end upload");
            uploads++;
            if (up.effect.id >= 0 && up.effect.id < EFFECTS) {
                held[up.effect.id].there = 1;
                held[up.effect.id].e = up.effect;
            }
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
            if (er.effect_id < EFFECTS) held[er.effect_id].there = held[er.effect_id].playing = 0;
        } else if (e.type == EV_FF) {
            plays++;
            if (e.code == FF_GAIN) gain = (unsigned)e.value;
            else if (e.code < EFFECTS) held[e.code].playing = held[e.code].there && e.value > 0;
        }
        if (turns) take_constant();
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

/* What the trace keeps of a millisecond, and the trace so far. */
struct row { int ms, x, level; float degrees, speed; int spring, damper; int friction, playing; };
static struct row *rows;
static size_t kept;
static struct timespec wall;

static struct row look(int ms, int x)
{
    struct row r;
    memset(&r, 0, sizeof r);
    r.ms = ms;
    r.x = x;
    r.level = (int)lround(asked * 32767.0);
    r.degrees = (float)(angle * 180.0 / M_PI);
    r.speed = (float)(speed * 180.0 / M_PI);
    for (int i = 0; i < EFFECTS; i++) {
        const struct ff_condition_effect *c = &held[i].e.u.condition[0];
        if (!held[i].playing) continue;
        r.playing++;
        if (held[i].e.type == FF_SPRING) r.spring = c->right_coeff;
        else if (held[i].e.type == FF_DAMPER) r.damper = c->right_coeff;
        else if (held[i].e.type == FF_FRICTION) r.friction = c->right_saturation;
    }
    return r;
}

static int same(const struct row *a, const struct row *b)
{
    return a->x == b->x && a->level == b->level && a->spring == b->spring && a->damper == b->damper
        && a->friction == b->friction && a->playing == b->playing;
}

/* Runs the wheel that turns until the run's end. The clock drives it, so a
   late wake sends X late and leaves the motion right. */
static void run_turning(int seconds, int most, int tracing)
{
    const int warm = 10000, middle = (most + 1) / 2;
    struct sched_param rt = { .sched_priority = 20 };
    struct pollfd p = { .fd = fd, .events = POLLIN };
    long long start, next, late = 0;
    int last = middle;
    if (tracing && !(rows = malloc((size_t)seconds * 1000 * sizeof *rows))) perror("no trace");
    if (sched_setscheduler(0, SCHED_FIFO, &rt) < 0) perror("no real-time turn");
    clock_gettime(CLOCK_REALTIME, &wall);
    start = next = model_us = now_us();
    for (int ms = 0; ms < seconds * 1000 && !stop; ms++) {
        long long left;
        int x;
        while (!stop && (left = next - now_us()) > 0) {
            struct timespec t = { left / 1000000, left % 1000000 * 1000 };
            if (ppoll(&p, 1, &t, NULL) > 0) serve();
        }
        serve();
        if (now_us() - next > late) late = now_us() - next;
        if (ms < warm) {
            /* Five whole turns out and back, ending at the middle at rest. */
            model_us = now_us();
            angle = M_PI / 6 * sin(2 * M_PI * ms / 2000.0);
            speed = 0;
        } else {
            if (ms == warm) angle = speed = 0;
            turn_until(now_us());
        }
        x = middle + (int)lround(angle / half_range * (most - middle));
        if (x != last) {
            emit(EV_ABS, ABS_X, x);
            emit(EV_SYN, SYN_REPORT, 0);
            last = x;
        }
        if (rows) {
            struct row r = look(ms, x);
            if (kept == 0 || !same(&r, &rows[kept - 1])) rows[kept++] = r;
        }
        next += 1000;
    }
    printf("turned for %lld ms, the latest wake %lld us late, X at %d\n", (now_us() - start) / 1000, late, last);
}

/* Written once the device is gone. The kernel holds the box for up to 30 s on
   an upload nobody answers, and lets it go with the device (uinput.c 197 and
   297-316). */
static void write_trace(const char *path)
{
    FILE *f = fopen(path, "w");
    if (!f) {
        perror("trace");
        return;
    }
    fprintf(f, "# start %lld ms ms x degrees speed level spring damper friction playing\n",
            (long long)wall.tv_sec * 1000 + wall.tv_nsec / 1000000);
    for (size_t i = 0; i < kept; i++)
        fprintf(f, "%d %d %.3f %.1f %d %d %d %d %d\n", rows[i].ms, rows[i].x, rows[i].degrees, rows[i].speed,
                rows[i].level, rows[i].spring, rows[i].damper, rows[i].friction, rows[i].playing);
    fclose(f);
}

int main(int argc, char **argv)
{
    int seconds = argc > 1 ? atoi(argv[1]) : 30;
    int sweep = 0, hold = 0, generic = 0, spring = 1, constant = 1, periodic = 0, bits = 0, top;
    const char *trace = NULL;
    for (int a = 2; a < argc; a++) {
        const char *value = a + 1 < argc ? argv[a + 1] : "";
        if (strcmp(argv[a], "sweep") == 0) sweep = 1;
        else if (strcmp(argv[a], "hold") == 0 && a + 1 < argc) hold = atoi(argv[++a]);
        else if (strcmp(argv[a], "generic") == 0) generic = 1;
        else if (strcmp(argv[a], "nospring") == 0) spring = 0;
        else if (strcmp(argv[a], "noconstant") == 0) constant = 0;
        else if (strcmp(argv[a], "periodic") == 0) periodic = 1;
        else if (strcmp(argv[a], "turn") == 0) turns = 1;
        else if (strcmp(argv[a], "reverse") == 0) reverse = 1;
        else if (strcmp(argv[a], "torque") == 0) most_torque = atof(value), a++;
        else if (strcmp(argv[a], "inertia") == 0) inertia = atof(value), a++;
        else if (strcmp(argv[a], "friction") == 0) rest_friction = atof(value), a++;
        else if (strcmp(argv[a], "delay") == 0) delay_ms = atof(value), a++;
        else if (strcmp(argv[a], "spring") == 0) full_spring = atof(value), a++;
        else if (strcmp(argv[a], "damper") == 0) full_damper = atof(value), a++;
        else if (strcmp(argv[a], "range") == 0) half_range = atof(value) * M_PI / 360.0, a++;
        else if (strcmp(argv[a], "bits") == 0) bits = atoi(value), a++;
        else if (strcmp(argv[a], "trace") == 0) trace = value, a++;
        else {
            fprintf(stderr, "unknown argument %s\n", argv[a]);
            return 2;
        }
    }
    if (seconds < 1 || !(most_torque > 0) || !(inertia > 0) || !(half_range > 0) || rest_friction < 0 || delay_ms < 0
        || full_spring < 0 || full_damper < 0 || (bits && (!turns || bits < 8 || bits > 16))) {
        fprintf(stderr, "a number is out of range\n");
        return 2;
    }
    if (hold < -512) hold = -512;
    if (hold > 511) hold = 511;
    if (turns) sweep = hold = 0;
    top = (1 << (turns ? bits ? bits : 16 : 10)) - 1;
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
    abs_axis(ABS_X, 0, top, (top + 1) / 2 + hold);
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
           sweep ? "sweeping about" : turns ? "turning about" : "at", (top + 1) / 2 + hold);
    if (turns)
        printf("the wheel: torque %g N.m%s, inertia %g kg.m2, friction %g N.m, delay %g ms, spring %g, damper %g, range %g, X to %d\n",
               most_torque, reverse ? " reversed" : "", inertia, rest_friction, delay_ms, full_spring, full_damper,
               half_range * 360.0 / M_PI, top);
    fflush(stdout);
    if (turns) run_turning(seconds, top, trace != NULL);
    long long next = now_ms();
    for (int i = 0; !turns && i < seconds * 50 && !stop; i++) {
        serve();
        if (sweep) {
            emit(EV_ABS, ABS_X, 512 + (int)lround(300.0 * sin(2.0 * M_PI * i / 200.0)));
            emit(EV_SYN, SYN_REPORT, 0);
        }
        next += 20;
        serve_until(next);
    }
    int left_there = 0, left_playing = 0;
    for (int i = 0; i < EFFECTS; i++) left_there += held[i].there, left_playing += held[i].playing;
    ioctl(fd, UI_DEV_DESTROY);
    close(fd);
    if (rows) write_trace(trace);
    printf("down: %u uploads (%u constant, %u spring, %u damper, %u friction), %u erases, "
           "%u other force feedback events; constant level last %d, largest %d; "
           "spring coefficients last %d right, %d left; %d effects held at the end, %d playing\n",
           uploads, constants, springs, dampers, frictions, erases, plays, last_level, largest_level,
           spring_right, spring_left, left_there, left_playing);
    return 0;
}
