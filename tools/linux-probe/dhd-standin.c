// A stand-in for Force Dimension's library, for a setup with no Novint
// Falcon: the 17 calls PadForge makes (dhdc.h of SDK 3.17.7), answered for one
// scripted Falcon. The box loads it as it loads the real library
// (box/model/shims/BoxForceDimension.cs), so a run proves the pick,
// the load, the calls and the haptic thread, and nothing about Force
// Dimension's own code. Its version reads "stand-in".
//
// The handle swings on each axis by its own amount and time: In/Out (X)
// 42 mm in 1.3 s, Left/Right (Y) 52 mm in 1.7 s and Up/Down (Z) 31 mm in
// 2.1 s, so a calibration's 4 s sees both ends of each. Buttons 1 to 4 go
// down in turn for a second each, then all rest for four. dhdSetForce returns
// once a millisecond, as the USB round trip paces the real one.
//
// It writes what it is told to LOG: each setting once per change, and each
// second how many forces came and the least and most of each axis in newtons.
// While CTL holds a word it answers another way: "none" sees no Falcon,
// "busy" says another program has it, and "refuse" fails to open it.
//
//   gcc -O2 -Wall -Wextra -shared -fPIC -o libdhd.so.3.17.7 dhd-standin.c -lm
#include <math.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

#define LOG "/var/tmp/dhd-standin.log"
#define CTL "/var/tmp/dhd-standin.ctl"

enum { DEVICE_IN_USE = 20, FAILED = 1, FALCON = 60, SERIAL = 4242 };

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static __thread int last_error;
static int is_open;
static double started, second, least[3], most[3], next_write, rate_from;
static long forces, rate_calls;

static double now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec + t.tv_nsec / 1e9;
}

static void say(const char *format, ...)
{
    FILE *f = fopen(LOG, "a");
    if (!f) return;
    va_list args;
    va_start(args, format);
    vfprintf(f, format, args);
    va_end(args);
    fputc('\n', f);
    fclose(f);
}

static int told(const char *word)
{
    char line[16] = "";
    FILE *f = fopen(CTL, "r");
    if (!f) return 0;
    if (!fgets(line, sizeof line, f)) line[0] = 0;
    fclose(f);
    line[strcspn(line, "\r\n")] = 0;
    return strcmp(line, word) == 0;
}

static int fail(int error)
{
    last_error = error;
    return -1;
}

static int held(char id) { return id == 0 && is_open; }

int dhdErrorGetLast(void) { return last_error; }

const char *dhdErrorGetLastStr(void)
{
    return last_error == 0 ? "no error" : last_error == DEVICE_IN_USE ? "device already in use" : "the stand-in was told to fail";
}

const char *dhdGetSDKVersionStr(void) { return "stand-in"; }

int dhdGetDeviceCount(void)
{
    last_error = 0;
    return told("none") ? 0 : 1;
}

int dhdOpenID(char id)
{
    last_error = 0;
    if (id != 0) return fail(FAILED);
    if (is_open) return 0;
    if (told("busy")) return fail(DEVICE_IN_USE);
    if (told("refuse")) return fail(FAILED);
    pthread_mutex_lock(&lock);
    is_open = 1;
    started = second = next_write = rate_from = now();
    forces = rate_calls = 0;
    pthread_mutex_unlock(&lock);
    say("open");
    return 0;
}

int dhdClose(char id)
{
    if (!held(id)) return fail(FAILED);
    is_open = 0;
    say("close");
    return 0;
}

int dhdGetSystemType(char id) { return held(id) ? FALCON : fail(FAILED); }

int dhdGetSerialNumber(unsigned short *serial, char id)
{
    if (!held(id)) return fail(FAILED);
    (*serial) = SERIAL;
    return 0;
}

int dhdGetPosition(double *x, double *y, double *z, char id)
{
    if (!held(id)) return fail(FAILED);
    double t = now() - started;
    (*x) = 0.042 * sin(2 * M_PI * t / 1.3);
    (*y) = 0.052 * sin(2 * M_PI * t / 1.7);
    (*z) = 0.031 * sin(2 * M_PI * t / 2.1);
    return 0;
}

unsigned int dhdGetButtonMask(char id)
{
    if (!held(id)) return 0;
    int step = (int)(now() - started) % 8;
    return step < 4 ? 1u << step : 0;
}

int dhdEnableForce(unsigned char on, char id)
{
    if (!held(id)) return fail(FAILED);
    say("forces %s", on == 1 ? "on" : on == 0 ? "off" : "?");
    return 0;
}

int dhdSetForce(double x, double y, double z, char id)
{
    if (!held(id)) return fail(FAILED);
    double f[3] = { x, y, z }, t = now();
    pthread_mutex_lock(&lock);
    if (t - second >= 1 && forces > 0)
    {
        say("%ld forces, X %.2f to %.2f, Y %.2f to %.2f, Z %.2f to %.2f N", forces, least[0], most[0], least[1], most[1], least[2], most[2]);
        forces = 0;
        second = t;
    }
    for (int i = 0; i < 3; i++)
    {
        if (forces == 0 || f[i] < least[i]) least[i] = f[i];
        if (forces == 0 || f[i] > most[i]) most[i] = f[i];
    }
    forces++;
    rate_calls++;
    next_write = t > next_write + 0.01 ? t : next_write + 0.001;
    double until = next_write;
    pthread_mutex_unlock(&lock);
    struct timespec at = { (time_t)until, (long)((until - (time_t)until) * 1e9) };
    clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &at, NULL);
    return 0;
}

int dhdSetMaxForce(double newtons, char id)
{
    if (!held(id)) return fail(FAILED);
    say("most force %.2f N", newtons);
    return 0;
}

int dhdSetGravityCompensation(int on, char id)
{
    if (!held(id)) return fail(FAILED);
    say("gravity compensation %d", on);
    return 0;
}

int dhdSetStandardGravity(double g, char id)
{
    if (!held(id)) return fail(FAILED);
    say("gravity %.3f m/s2", g);
    return 0;
}

int dhdGetStatus(int status[17], char id)
{
    if (!held(id)) return fail(FAILED);
    memset(status, 0, 17 * sizeof status[0]);
    return 0;
}

double dhdGetComFreq(char id)
{
    if (!held(id)) return 0;
    double t = now(), span = t - rate_from, khz = span > 0 ? rate_calls / span / 1000 : 0;
    rate_calls = 0;
    rate_from = t;
    return khz;
}
