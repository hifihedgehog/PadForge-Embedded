/* Drives the serial reader (sdlbox/serial.c) and the network reader of DJI's
   remotes (sdlbox/djinet.c) with made-up devices, their threads and all. The
   ports are pseudo terminals behind stand-ins for winshim.c's port calls, the
   remotes are listeners on 127.0.0.1. The devices answer as the fork's
   protocol sources ask, and also send cut, changed and random bytes, stop
   listening, hang up and come back, while hints change and SDL quits. The
   I-Force wheel's force feedback (sdlble/haptic/hidapi) gets PadForge's calls
   and some wrong ones meanwhile. The readers' clock and waits run ten times
   as fast.

   Before that, wheels() puts two wheels on two ports that make no mistakes
   and take 38400 bits a second. Each must hear its own forces alone, and each
   must be told to let go when its port is taken away or the program ends.

   readers-check.sh builds and runs it. Its arguments are a seed, how many
   seconds it runs, and over how many starts of SDL. */
#define _GNU_SOURCE
#include "sdlbox.h"

#include <arpa/inet.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <termios.h>
#include <time.h>
#include <unistd.h>

#include "SDL_dji_duml.h"
#include "SDL_iforce_proto.h"

#define FASTER 10
#define LINES 10
#define REMOTES 4
#define JOYSTICK_GAMEPAD_AND_HAPTIC 0x00003200u

bool SDL_Init(uint32_t flags);
void SDL_Quit(void);
void SDL_UpdateJoysticks(void);
SDL_JoystickID *SDL_GetJoysticks(int *count);
const char *SDL_GetJoystickPathForID(SDL_JoystickID id);
const char *SDL_GetJoystickNameForID(SDL_JoystickID id);
SDL_Joystick *SDL_OpenJoystick(SDL_JoystickID id);
void SDL_CloseJoystick(SDL_Joystick *joystick);
bool SDL_RumbleJoystick(SDL_Joystick *joystick, uint16_t low, uint16_t high, uint32_t ms);
bool SDL_SendJoystickEffect(SDL_Joystick *joystick, const void *data, int size);
int SDL_GetNumJoystickBalls(SDL_Joystick *joystick);
bool SDL_GetJoystickBall(SDL_Joystick *joystick, int ball, int *dx, int *dy);
typedef struct SDL_Gamepad SDL_Gamepad;
bool SDL_IsGamepad(SDL_JoystickID id);
SDL_Gamepad *SDL_OpenGamepad(SDL_JoystickID id);
void SDL_CloseGamepad(SDL_Gamepad *gamepad);
int SDL_GetGamepadPowerInfo(SDL_Gamepad *gamepad, int *percent);
bool SDL_SetHint(const char *name, const char *value);
void SDL_CleanupTLS(void); /* a thread SDL did not make frees its error text with this */

/* SDL_haptic.h 566-861 at a322fcfced: the fields that constant, periodic and
   condition effects share, the 16-bit ones each has after them, and at least
   the size of the whole union, 72 bytes */
typedef struct SDL_Haptic SDL_Haptic;
typedef union SDL_HapticEffect
{
    uint16_t type;
    struct
    {
        uint16_t type;
        struct { uint8_t type; int32_t dir[3]; } direction;
        uint32_t length;
        uint16_t delay, button, interval, values[18];
    } fields;
    uint8_t room[80];
} SDL_HapticEffect;
#define FEATURES 0x301BFu /* what the I-Force driver lists */
SDL_Haptic *SDL_OpenHapticFromJoystick(SDL_Joystick *joystick);
void SDL_CloseHaptic(SDL_Haptic *haptic);
uint32_t SDL_GetHapticFeatures(SDL_Haptic *haptic);
int SDL_GetNumHapticAxes(SDL_Haptic *haptic);
int SDL_CreateHapticEffect(SDL_Haptic *haptic, const SDL_HapticEffect *effect);
bool SDL_UpdateHapticEffect(SDL_Haptic *haptic, int effect, const SDL_HapticEffect *data);
bool SDL_RunHapticEffect(SDL_Haptic *haptic, int effect, uint32_t iterations);
bool SDL_StopHapticEffect(SDL_Haptic *haptic, int effect);
void SDL_DestroyHapticEffect(SDL_Haptic *haptic, int effect);
bool SDL_SetHapticGain(SDL_Haptic *haptic, int gain);

/* ---- chance ---- */

static unsigned seed;
static int threads_seeded;
static __thread unsigned state;

static unsigned rnd(unsigned n)
{
    if (!state)
        state = (seed * 7919u + (unsigned)__atomic_add_fetch(&threads_seeded, 1, __ATOMIC_RELAXED) * 104729u) | 1;
    state ^= state << 13;
    state ^= state >> 17;
    state ^= state << 5;
    return n ? state % n : 0;
}

static int calm; /* nothing goes wrong by chance */

static bool chance(unsigned per_mille) { return rnd(1000) < per_mille; }
static bool mishap(unsigned per_mille) { return !__atomic_load_n(&calm, __ATOMIC_ACQUIRE) && chance(per_mille); }

static void fail(const char *what)
{
    fprintf(stderr, "FAILED: %s\n", what);
    abort();
}

static void real_sleep(unsigned us) { usleep(us); }

static struct { long opened, refused, bytes_in, bytes_out, polls, joysticks, rumbles, effects, balls, power, taken, came;
                long haptics, created, updated, ran, blocks, cores, plays, gains, cut; } did;
#define COUNT_UP(x, n) __atomic_add_fetch(&did.x, (n), __ATOMIC_RELAXED)

/* ---- the made-up ports ---- */

enum speaks { STINGER, IFORCE, CYBERMAN, IBUS, DJI, ECHOES, NOISE };

static struct line
{
    int com;
    const char *instance;
    uint16_t vendor, product;
    pthread_mutex_t lock;
    /* Under the lock */
    int speaks;
    int device;    /* the device's end, -1 while it is out */
    int reader;    /* the end the reader has open, -1 for none */
    bool raised;   /* RTS went up */
    bool full;     /* the port takes no more bytes */
    bool pull;     /* wheels() pulls the device out */
    bool forces;   /* the wheel's force feedback is on */
    int began;     /* the plays it heard since it was asked last */
    int force;     /* the level of the last constant force it heard */
    uint64_t sent_at; /* when the port's last byte has left, on the readers' clock */
} lines[LINES] = {
    { 3, "ACPI\\PNP0501\\1", 0, 0 },
    { 4, "ACPI\\PNP0501\\2", 0, 0 },
    { 5, "FTDIBUS\\VID_0403+PID_6001+A1\\0000", 0x0403, 0x6001 },
    { 6, "USB\\VID_1A86&PID_7523\\5&1", 0x1A86, 0x7523 },
    { 7, "USB\\VID_2341&PID_0043\\7", 0x2341, 0x0043 },
    { 11, "USB\\VID_2CA3&PID_1010&MI_02\\6&A&0&0002", 0x2CA3, 0x1010 },
    { 12, "USB\\VID_2CA3&PID_1020&MI_02\\6&B&0&0002", 0x2CA3, 0x1020 },
    { 13, "USB\\VID_1CCF&PID_804C\\1", 0x1CCF, 0x804C },
    { 236, "USB\\VID_1CCF&PID_8040\\2", 0x1CCF, 0x8040 },
    { 9, "USB\\VID_2CA3&PID_1030&MI_02\\6&C&0&0002", 0x2CA3, 0x1030 },
};

static char dev[64];
const char *dev_folder(void) { return dev; }

static struct line *line_of(int fd)
{
    for (int i = 0; i < LINES; i++) {
        pthread_mutex_lock(&lines[i].lock);
        if (fd >= 0 && lines[i].reader == fd)
            return &lines[i]; /* locked */
        pthread_mutex_unlock(&lines[i].lock);
    }
    return NULL;
}

/* A node comes or goes, as udev would have it */
static void node(const struct line *l, bool there)
{
    char path[96];
    snprintf(path, sizeof path, "%s/ttyUSB%d", dev, l->com);
    if (there)
        close(open(path, O_CREAT | O_WRONLY | O_CLOEXEC, 0600));
    else
        unlink(path);
}

struct box_serial_port { char com[16], instance[208], node[48]; uint16_t vendor, product; };

uint32_t BoxSerialPorts(struct box_serial_port *list, uint32_t count);
uint32_t BoxSerialPorts(struct box_serial_port *list, uint32_t count)
{
    uint32_t n = 0;
    for (int i = 0; i < LINES && n < count; i++) {
        pthread_mutex_lock(&lines[i].lock);
        if (lines[i].device >= 0) {
            memset(&list[n], 0, sizeof list[n]);
            snprintf(list[n].com, sizeof list[n].com, "COM%d", lines[i].com);
            snprintf(list[n].instance, sizeof list[n].instance, "%s", lines[i].instance);
            snprintf(list[n].node, sizeof list[n].node, "/dev/ttyUSB%d", lines[i].com);
            list[n].vendor = lines[i].vendor;
            list[n++].product = lines[i].product;
        }
        pthread_mutex_unlock(&lines[i].lock);
    }
    return n;
}

void *CreateFileW(const uint16_t *name, uint32_t access, uint32_t share, void *security, uint32_t creation, uint32_t flags,
                  void *template_file);
void *CreateFileW(const uint16_t *name, uint32_t access, uint32_t share, void *security, uint32_t creation, uint32_t flags,
                  void *template_file)
{
    char text[32] = "";
    int com = 0, fd = -1;
    (void)access, (void)share, (void)security, (void)creation, (void)flags, (void)template_file;
    for (int i = 0; i < 31 && name[i]; i++)
        text[i] = (char)name[i];
    if (sscanf(text, "\\\\.\\COM%d", &com) != 1)
        fail("a port is opened under another name");
    errno = ENOENT;
    for (int i = 0; i < LINES; i++) {
        struct line *l = &lines[i];
        pthread_mutex_lock(&l->lock);
        if (l->com == com && l->device >= 0) {
            char slave[64];
            if (l->reader >= 0 || mishap(100)) {
                errno = EBUSY;
            } else if (ptsname_r(l->device, slave, sizeof slave) == 0) {
                fd = open(slave, O_RDWR | O_NOCTTY | O_NONBLOCK | O_CLOEXEC);
                l->reader = fd;
                l->raised = l->full = false;
            }
        }
        int error = errno;
        pthread_mutex_unlock(&l->lock);
        errno = error;
    }
    if (fd >= 0)
        COUNT_UP(opened, 1);
    else
        COUNT_UP(refused, 1);
    return (void *)(intptr_t)fd;
}

/* A call on a port that is not open is the reader's fault */
static struct line *held(void *port)
{
    struct line *l = line_of((int)(intptr_t)port);
    if (!l)
        fail("a call on a port that is not open");
    return l;
}

static int32_t answer_call(struct line *l)
{
    pthread_mutex_unlock(&l->lock);
    errno = EIO;
    return !mishap(5);
}

int32_t GetCommState(void *port, void *dcb);
int32_t GetCommState(void *port, void *dcb) { (void)dcb; return answer_call(held(port)); }
int32_t SetCommState(void *port, const void *dcb);
int32_t SetCommState(void *port, const void *dcb) { (void)dcb; return answer_call(held(port)); }
int32_t PurgeComm(void *port, uint32_t flags);
int32_t PurgeComm(void *port, uint32_t flags)
{
    struct line *l = held(port);
    if (flags & 8)
        tcflush(l->reader, TCIFLUSH);
    return answer_call(l);
}

int32_t EscapeCommFunction(void *port, uint32_t function);
int32_t EscapeCommFunction(void *port, uint32_t function)
{
    struct line *l = held(port);
    if (function == 3)
        l->raised = true; /* SETRTS */
    return answer_call(l);
}

int32_t CloseHandle(void *port);
int32_t CloseHandle(void *port)
{
    struct line *l = held(port);
    close(l->reader);
    l->reader = -1;
    pthread_mutex_unlock(&l->lock);
    return 1;
}

/* ---- the calls that are bent ---- */

void *__real_dlopen(const char *path, int flags);
void *__wrap_dlopen(const char *path, int flags);
void *__wrap_dlopen(const char *path, int flags)
{
    size_t n = path ? strlen(path) : 0;
    bool here = n >= 13 && (!strcmp(path + n - 13, "libwinshim.so") || !strcmp(path + n - 12, "libsdlble.so"));
    return __real_dlopen(here ? NULL : path, flags);
}

int __real_clock_gettime(clockid_t clock, struct timespec *t);
int __wrap_clock_gettime(clockid_t clock, struct timespec *t);
int __wrap_clock_gettime(clockid_t clock, struct timespec *t)
{
    int result = __real_clock_gettime(clock, t);
    uint64_t ns = ((uint64_t)t->tv_sec * 1000000000ULL + (uint64_t)t->tv_nsec) * FASTER;
    t->tv_sec = (time_t)(ns / 1000000000ULL);
    t->tv_nsec = (long)(ns % 1000000000ULL);
    return result;
}

static double seconds(void)
{
    struct timespec t;
    __real_clock_gettime(CLOCK_MONOTONIC, &t);
    return (double)t.tv_sec + (double)t.tv_nsec / 1e9;
}

/* A full port does not say it takes bytes. */
int __real_poll(struct pollfd *fds, nfds_t count, int timeout);
int __wrap_poll(struct pollfd *fds, nfds_t count, int timeout);
int __wrap_poll(struct pollfd *fds, nfds_t count, int timeout)
{
    struct pollfd mine[16];
    if (count > 16)
        fail("a wait on more than the harness holds");
    memcpy(mine, fds, count * sizeof *fds);
    for (nfds_t i = 0; i < count; i++) {
        struct line *l = (fds[i].events & POLLOUT) ? line_of(fds[i].fd) : NULL;
        if (l) {
            if (l->full)
                mine[i].events &= ~POLLOUT;
            pthread_mutex_unlock(&l->lock);
        }
    }
    COUNT_UP(polls, 1);
    int n = __real_poll(mine, count, timeout > 0 ? (timeout + FASTER - 1) / FASTER : timeout);
    int error = errno;
    for (nfds_t i = 0; i < count; i++)
        fds[i].revents = mine[i].revents;
    if (mishap(5)) {
        errno = EINTR;
        for (nfds_t i = 0; i < count; i++)
            fds[i].revents = 0;
        return -1;
    }
    errno = error;
    return n;
}

ssize_t __real_write(int fd, const void *data, size_t n);
ssize_t __wrap_write(int fd, const void *data, size_t n);
ssize_t __wrap_write(int fd, const void *data, size_t n)
{
    struct line *l = line_of(fd);
    if (!l)
        return __real_write(fd, data, n);
    bool full = l->full;
    pthread_mutex_unlock(&l->lock);
    if (full) {
        errno = EAGAIN;
        return -1;
    }
    if (mishap(20)) {
        errno = EINTR;
        return -1;
    }
    if (n > 1 && mishap(60))
        n = 1 + rnd((unsigned)n);
    ssize_t sent = __real_write(fd, data, n);
    if (sent > 0) {
        COUNT_UP(bytes_out, sent);
        struct timespec t;
        __wrap_clock_gettime(CLOCK_MONOTONIC, &t);
        uint64_t now = (uint64_t)t.tv_sec * 1000000000ULL + (uint64_t)t.tv_nsec;
        if (__atomic_load_n(&l->sent_at, __ATOMIC_RELAXED) > now)
            now = __atomic_load_n(&l->sent_at, __ATOMIC_RELAXED);
        __atomic_store_n(&l->sent_at, now + (uint64_t)sent * 10000000000ULL / 38400, __ATOMIC_RELAXED);
    }
    return sent;
}

/* A pseudo terminal's bytes leave at once. A calm port's leave at its rate. */
int __real_ioctl(int fd, unsigned long request, void *value);
int __wrap_ioctl(int fd, unsigned long request, void *value);
int __wrap_ioctl(int fd, unsigned long request, void *value)
{
    int result = __real_ioctl(fd, request, value);
    struct line *l = request == TIOCOUTQ && __atomic_load_n(&calm, __ATOMIC_ACQUIRE) ? line_of(fd) : NULL;
    if (l) {
        pthread_mutex_unlock(&l->lock);
        struct timespec t;
        __wrap_clock_gettime(CLOCK_MONOTONIC, &t);
        if ((uint64_t)t.tv_sec * 1000000000ULL + (uint64_t)t.tv_nsec < __atomic_load_n(&l->sent_at, __ATOMIC_RELAXED))
            ((int *)value)[0] = 1;
    }
    return result;
}

/* ---- what the devices send ---- */

static size_t frame_of(uint8_t *out, size_t size, bool envelope, uint8_t set, uint8_t id, uint8_t kind, const uint8_t *payload,
                       size_t n)
{
    uint8_t whole[512];
    size_t m = SDL_DJI_BuildFrame(whole, sizeof whole, 0x06, 0x02, (uint16_t)rnd(65536), kind, set, id, payload, n);
    if (envelope)
        return SDL_DJI_BuildEnvelope(out, size, whole, m);
    memcpy(out, whole, m);
    return m;
}

/* Now and then a message is cut, changed or doubled. */
static size_t spoil(uint8_t *b, size_t n, size_t size)
{
    if (!n || !mishap(60))
        return n;
    switch (rnd(4)) {
    case 0:
        return rnd((unsigned)n);
    case 1:
        b[rnd((unsigned)n)] ^= (uint8_t)(1u << rnd(8));
        return n;
    case 2:
        for (size_t i = rnd((unsigned)n); i < n; i++)
            b[i] = (uint8_t)rnd(256);
        return n;
    default:
        if (2 * n > size)
            return n;
        memcpy(b + n, b, n);
        return 2 * n;
    }
}

static void put16(uint8_t *b, unsigned v) { b[0] = (uint8_t)v; b[1] = (uint8_t)(v >> 8); }

/* What the device answers to N bytes it heard, and with N 0 what it sends by
   itself. */
static size_t say(int speaks, const uint8_t *heard, size_t n, bool raised, uint8_t *b, size_t size)
{
    size_t m = 0;
    if (speaks == STINGER) {
        if (n >= 5 && memmem(heard, n, " E5E5", 5)) {
            memcpy(b, "\r\n0600520058C272", 16);
            return 16;
        }
        if (!n) {
            for (int i = 0; i < 4; i++)
                b[i] = (uint8_t)rnd(64);
            b[0] |= 0x40;
            return 4;
        }
    } else if (speaks == IFORCE) {
        static const struct { uint8_t letter, data[4]; size_t n; } replies[] = {
            { 'O', { 'O' }, 1 }, { 'M', { 'M', 0xEF, 0x05 }, 3 }, { 'P', { 'P', 0x86, 0x88 }, 3 },
            { 'B', { 'B', 0xC8, 0x00 }, 3 }, { 'N', { 'N', 0x0A }, 2 }, { 'C', { 'C' }, 1 },
            { 'E', { 'E', 0x01, 0x00 }, 3 }, { 'V', { 'V', 1, 2, 3 }, 4 } };
        for (size_t i = 0; i + 4 < n + 1; i++)
            if (heard[i] == 0x2B && heard[i + 1] == 0xFF && heard[i + 2] == 1)
                for (size_t r = 0; r < sizeof replies / sizeof *replies; r++)
                    if (replies[r].letter == heard[i + 3])
                        m += SDL_IForce_BuildSerialFrame(b + m, size - m, 0xFF, replies[r].data, replies[r].n);
        if (!n) {
            uint8_t data[8];
            for (int i = 0; i < 8; i++)
                data[i] = (uint8_t)rnd(256);
            m = SDL_IForce_BuildSerialFrame(b, size, (uint8_t)(1 + rnd(3)), data, chance(950) ? 7 : rnd(9));
        }
    } else if (speaks == CYBERMAN) {
        if (raised) {
            memcpy(b, "M3", 2);
            return 2;
        }
        for (size_t i = 0; i < n; i++)
            if (heard[i] == '!') {
                memset(b, 1, 12);
                b[0] = 0xA0;
                return 12;
            }
        if (!n) {
            for (int i = 0; i < 5; i++)
                b[i] = (uint8_t)rnd(128);
            b[0] = (uint8_t)(0x80 | rnd(32));
            return 5;
        }
    } else if (speaks == IBUS && !n) {
        unsigned sum = 0xFFFF;
        b[0] = 0x20;
        b[1] = 0x40;
        for (int i = 0; i < 14; i++)
            put16(b + 2 + 2 * i, 1000 + rnd(1000));
        for (int i = 0; i < 30; i++)
            sum -= b[i];
        put16(b + 30, sum);
        return 32;
    } else if (speaks == DJI) {
        SDL_DJIFrame f;
        for (size_t at = 0; at + 13 <= n; at++) {
            size_t length = heard[at + 1] | (size_t)(heard[at + 2] & 3) << 8;
            if (heard[at] != 0x55 || at + length > n || !SDL_DJI_CheckFrame(heard + at, length, &f) || f.set != 6 || size - m < 80)
                continue;
            uint8_t payload[48] = { 0 };
            if (f.id == 0x01) {
                for (int i = 0; i < 5; i++)
                    put16(payload + 2 + 3 * i, 1024 + rnd(1320) - 660);
                m += frame_of(b + m, size - m, false, 6, 1, 0x80, payload, 25);
            } else {
                m += frame_of(b + m, size - m, false, 6, f.id, 0x80, payload, 45);
            }
            at += length - 1;
        }
    } else if (speaks == ECHOES && n) {
        m = n < size ? n : size;
        memcpy(b, heard, m);
    } else if (!n) {
        m = 1 + rnd(chance(100) ? 400 : 20);
        for (size_t i = 0; i < m; i++)
            b[i] = chance(300) ? "\r\n@d*k+\x55\xAA\x20"[rnd(10)] : (uint8_t)rnd(256);
    }
    return m;
}

/* The commands an I-Force device hears, each a 2B, the command, the length of
   its data, the data and the XOR of all of that. The fork's own parser reads
   what a device sends and drops most commands. */
struct ear
{
    uint8_t frame[32];
    size_t n;
};

static void hear(struct line *l, struct ear *ear, const uint8_t *heard, size_t n)
{
    uint8_t *f = ear->frame, command[32];
    for (size_t i = 0; i < n; i++) {
        f[ear->n++] = heard[i];
        if (f[0] != 0x2B || (ear->n > 2 && f[2] > SDL_IFORCE_MAX_LENGTH))
            ear->n = 0;
        if (ear->n < 4 || ear->n < f[2] + 4u)
            continue;
        uint8_t check = 0;
        for (size_t k = 0; k < ear->n; k++)
            check ^= f[k];
        command[0] = f[1];
        memcpy(command + 1, f + 3, f[2]);
        ear->n = 0;
        if (f[1] == SDL_IFORCE_CMD_QUERY)
            continue;
        pthread_mutex_lock(&l->lock);
        if (f[1] == SDL_IFORCE_CMD_STATE)
            l->forces = f[3] == SDL_IFORCE_STATE_ENABLE;
        else if (f[1] == SDL_IFORCE_CMD_PLAY)
            l->began += f[4] != 0;
        else if (f[1] == SDL_IFORCE_CMD_MAGNITUDE)
            l->force = (int8_t)f[5];
        pthread_mutex_unlock(&l->lock);
        if (check || !SDL_IForce_IsCommand(command, f[2] + 1u))
            COUNT_UP(cut, 1);
        else if (f[1] == SDL_IFORCE_CMD_EFFECT)
            COUNT_UP(cores, 1);
        else if (f[1] <= SDL_IFORCE_CMD_CONDITION)
            COUNT_UP(blocks, 1);
        else if (f[1] == SDL_IFORCE_CMD_PLAY)
            COUNT_UP(plays, 1);
        else if (f[1] == SDL_IFORCE_CMD_GAIN)
            COUNT_UP(gains, 1);
    }
}

static int going; /* the devices' threads run */

static void *run_line(void *data)
{
    struct line *l = data;
    double out_until = 0, in_until = 0, full_until = 0, next = 0;
    struct ear ear = { .n = 0 };
    while (__atomic_load_n(&going, __ATOMIC_ACQUIRE)) {
        double now = seconds();
        pthread_mutex_lock(&l->lock);
        int device = l->device, speaks = l->speaks;
        bool raised = l->raised;
        l->raised = false;
        bool pull = l->pull;
        if (l->full && now > full_until)
            l->full = false;
        else if (l->reader >= 0 && mishap(3)) {
            l->full = true;
            full_until = now + rnd(300) / 1000.0;
        }
        pthread_mutex_unlock(&l->lock);
        if (device < 0) {
            if (pull ? 0 : now >= out_until) {
                int m = posix_openpt(O_RDWR | O_NOCTTY | O_NONBLOCK | O_CLOEXEC);
                struct termios t;
                if (m < 0 || grantpt(m) || unlockpt(m) || tcgetattr(m, &t))
                    fail("no pseudo terminal");
                cfmakeraw(&t);
                tcsetattr(m, TCSANOW, &t);
                pthread_mutex_lock(&l->lock);
                l->device = m;
                pthread_mutex_unlock(&l->lock);
                node(l, true);
                in_until = now + 0.05 + rnd(2000) / 1000.0;
                COUNT_UP(came, 1);
            }
            real_sleep(1000);
            continue;
        }
        if (__atomic_load_n(&calm, __ATOMIC_ACQUIRE) ? pull : now >= in_until) { /* pulled out, whatever is under way */
            pthread_mutex_lock(&l->lock);
            close(l->device);
            l->device = -1;
            pthread_mutex_unlock(&l->lock);
            node(l, false);
            out_until = now + rnd(100) / 1000.0;
            ear.n = 0;
            continue;
        }
        uint8_t heard[1024], b[1024];
        struct pollfd p = { device, POLLIN, 0 };
        __real_poll(&p, 1, 1);
        if (p.revents & POLLHUP)
            real_sleep(1000); /* no reader has it open */
        ssize_t n = read(device, heard, sizeof heard);
        size_t m = 0;
        if (n > 0 && speaks == IFORCE)
            hear(l, &ear, heard, (size_t)n);
        if (n > 0 || raised)
            m = say(speaks, heard, n > 0 ? (size_t)n : 0, raised, b, sizeof b / 2);
        else if (now >= next && !(p.revents & POLLHUP)) {
            m = say(mishap(30) ? NOISE : speaks, heard, 0, false, b, sizeof b / 2);
            next = now + rnd(6) / 1000.0;
        }
        m = spoil(b, m, sizeof b);
        for (size_t at = 0; at < m;) {
            size_t part = chance(300) ? 1 + rnd((unsigned)(m - at)) : m - at;
            ssize_t sent = __real_write(device, b + at, part);
            if (sent <= 0)
                break;
            COUNT_UP(bytes_in, sent);
            at += (size_t)sent;
        }
    }
    return NULL;
}

/* ---- the made-up remotes ---- */

static struct remote { int port; } remotes[REMOTES];

static int listen_on(int port)
{
    struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons((uint16_t)port), .sin_addr.s_addr = htonl(INADDR_LOOPBACK) };
    int on = 1, s = socket(AF_INET, SOCK_STREAM | SOCK_NONBLOCK | SOCK_CLOEXEC, 0);
    setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &on, sizeof on);
    if (bind(s, (struct sockaddr *)&a, sizeof a) || listen(s, 4)) {
        close(s);
        return -1;
    }
    return s;
}

static size_t remote_says(uint8_t *b, size_t size)
{
    uint8_t p[32] = { 0 };
    switch (rnd(12)) {
    case 0:
        p[4] = (uint8_t)rnd(110);
        return frame_of(b, size, true, 6, 0x1E, 0, p, 9);
    case 1:
        memcpy(p, chance(500) ? "rm330" : "rc331", 5);
        return frame_of(b, size, true, 0, 0x81, chance(500) ? 0x40 : 0, p, 8);
    case 2:
        for (int i = 0; i < 32; i++)
            p[i] = (uint8_t)rnd(256);
        return frame_of(b, size, true, (uint8_t)rnd(8), (uint8_t)rnd(256), (uint8_t)rnd(256), p, rnd(33));
    default:
        put16(p, chance(300) ? rnd(65536) : 0);
        put16(p + 2, chance(300) ? rnd(65536) : 1);
        for (int i = 0; i < 6; i++)
            put16(p + 5 + 2 * i, 1024 + rnd(1320) - 660);
        return frame_of(b, size, true, 6, 0xAE, 0, p, 17);
    }
}

static void *run_remote(void *data)
{
    struct remote *r = data;
    int listener = -1, links[8], count = 0;
    double back = 0, mute = 0;
    while (__atomic_load_n(&going, __ATOMIC_ACQUIRE)) {
        double now = seconds();
        uint8_t b[4096];
        if (listener < 0 && now >= back)
            listener = listen_on(r->port);
        if (listener >= 0) {
            int s = accept4(listener, NULL, NULL, SOCK_NONBLOCK | SOCK_CLOEXEC);
            if (s >= 0 && count < 8) {
                links[count++] = s;
                COUNT_UP(taken, 1);
            } else if (s >= 0) {
                close(s);
            }
            if (chance(2)) { /* it refuses for a while */
                close(listener);
                listener = -1;
                back = now + rnd(200) / 1000.0;
            }
        }
        if (chance(2))
            mute = now + rnd(300) / 1000.0;
        for (int i = 0; i < count; i++) {
            ssize_t n = recv(links[i], b, sizeof b, 0);
            bool drop = n == 0 || (n < 0 && errno != EAGAIN) || chance(3);
            if (!drop && now >= mute) {
                size_t m = 0;
                for (int k = (int)rnd(chance(10) ? 60 : 3); k > 0 && m <= 1024; k--) /* sometimes more than one read of the reader's */
                    m += spoil(b + m, remote_says(b + m, sizeof b / 2), sizeof b / 4);
                if (m)
                    send(links[i], b, m, MSG_NOSIGNAL);
            }
            if (drop) {
                struct linger off = { 1, 0 };
                if (chance(500))
                    setsockopt(links[i], SOL_SOCKET, SO_LINGER, &off, sizeof off);
                close(links[i]);
                links[i--] = links[--count];
            }
        }
        real_sleep(500 + rnd(1500));
    }
    if (listener >= 0)
        close(listener);
    while (count)
        close(links[--count]);
    return NULL;
}

/* ---- the program ---- */

static const char *const tokens[] = { "stinger", "iforce", "cyberman", "ibus", "dji", "magellan", "spaceball", "spaceorb", "warrior",
                                      "zhenhua", "jvs", "vrinsight", "kettler", "mastercontroller", "djimavicmini",
                                      "djiphantom3", "djiphantom2", "bio2", "bio2iidx", "bio2sdvx", "kfca", "panb", "rvol", "mdxf",
                                      "nothing" };
static int hinting;

static void change_hint(bool all)
{
    char text[2048] = "";
    size_t at = 0;
    const char *name;
    switch (all ? rnd(2) : rnd(8)) {
    case 0:
        name = "SDL_JOYSTICK_DJI_REMOTE_TCP_HOSTS";
        for (int i = 0; i < REMOTES; i++)
            if (all || chance(700))
                at += (size_t)snprintf(text + at, sizeof text - at, "%s127.0.0.1:%d", at ? "," : "", remotes[i].port);
        if (chance(100))
            at += (size_t)snprintf(text + at, sizeof text - at, ",1.2.3,,127.0.0.1:0,x:y");
        break;
    case 1: case 2: case 3:
        name = "SDL_JOYSTICK_SERIAL";
        for (int i = 0; i < LINES; i++) {
            if (!all && chance(300))
                continue;
            int t = chance(700) ? (int)rnd(5) : (int)rnd(25);
            struct line *l = &lines[i];
            pthread_mutex_lock(&l->lock);
            l->speaks = t < 5 ? t : chance(400) ? ECHOES : NOISE;
            pthread_mutex_unlock(&l->lock);
            if (chance(200))
                at += (size_t)snprintf(text + at, sizeof text - at, "%s%.*s=%s", at ? ", " : "",
                                       (int)strlen(l->instance) - (int)rnd(2), l->instance, tokens[t]);
            else
                at += (size_t)snprintf(text + at, sizeof text - at, "%sCOM%d=%s", at ? "," : "", l->com, tokens[t]);
        }
        if (chance(50))
            snprintf(text, sizeof text, "%s", "COM=,=x,,,COM99999999999=ibus,COM3=stinger");
        break;
    case 4:
        name = "SDL_JOYSTICK_SERIAL_AUTO";
        snprintf(text, sizeof text, "%d", chance(800));
        for (int i = 0; i < LINES; i++) {
            pthread_mutex_lock(&lines[i].lock);
            if (lines[i].vendor == 0x2CA3)
                lines[i].speaks = DJI;
            pthread_mutex_unlock(&lines[i].lock);
        }
        break;
    case 5:
        name = "SDL_JOYSTICK_KONAMI_ACIO";
        snprintf(text, sizeof text, "%d", chance(800));
        break;
    case 6:
        name = "SDL_JOYSTICK_KONAMI_BIO2_MODE";
        snprintf(text, sizeof text, "%s", chance(500) ? "iidx" : "sdvx");
        break;
    default:
        return;
    }
    bool locked = chance(500);
    if (locked)
        SDL_LockJoysticks();
    SDL_SetHint(name, chance(30) ? NULL : text);
    if (locked)
        SDL_UnlockJoysticks();
}

static void *run_hints(void *data)
{
    (void)data;
    while (__atomic_load_n(&hinting, __ATOMIC_ACQUIRE)) {
        change_hint(false);
        real_sleep(1000 + rnd(chance(100) ? 400000 : 60000));
    }
    SDL_CleanupTLS();
    return NULL;
}

/* The haptic device opened last, closed or not */
static SDL_Haptic *latest;

/* PadForge asks for lists and paths on other threads than the one that updates. */
static void *run_lists(void *data)
{
    (void)data;
    while (__atomic_load_n(&hinting, __ATOMIC_ACQUIRE)) {
        int n = 0;
        SDL_JoystickID *all = SDL_GetJoysticks(&n);
        for (int i = 0; i < n; i++) {
            SDL_LockJoysticks();
            const char *path = SDL_GetJoystickPathForID(all[i]);
            if (path && !path[0])
                fail("an empty path");
            SDL_UnlockJoysticks();
        }
        SDL_free(all);
        if (chance(100))
            SDL_UpdateJoysticks();
        SDL_Haptic *haptic = __atomic_load_n(&latest, __ATOMIC_ACQUIRE);
        if (haptic && chance(300)) {
            uint32_t features = SDL_GetHapticFeatures(haptic);
            if (features && features != FEATURES)
                fail("another device's features");
            SDL_SetHapticGain(haptic, (int)rnd(101));
        }
        real_sleep(3000);
    }
    SDL_CleanupTLS();
    return NULL;
}

struct forces
{
    SDL_Haptic *haptic;
    int id[12]; /* its effects, -1 for none */
    uint16_t type[12];
};

static void stop_feeling(struct forces *f)
{
    if (f->haptic)
        SDL_CloseHaptic(f->haptic);
    f->haptic = NULL;
}

/* The haptic calls PadForge makes of a wheel, and wrong ones: an effect the
   device lacks, another type at an update, an ID that is not there, no data,
   a gain over 100. */
static void feel(SDL_Joystick *joystick, struct forces *f)
{
    static const uint16_t types[] = { 1, 1 << 1, 1 << 2, 1 << 3, 1 << 4, 1 << 5, 1 << 7, 1 << 8, 1 << 6, 1 << 11 };
    if (!f->haptic) {
        if (!chance(50) || !(f->haptic = SDL_OpenHapticFromJoystick(joystick)))
            return;
        __atomic_store_n(&latest, f->haptic, __ATOMIC_RELEASE);
        COUNT_UP(haptics, 1);
        int axes = SDL_GetNumHapticAxes(f->haptic);
        if (SDL_GetHapticFeatures(f->haptic) != FEATURES || axes < 1 || axes > 2)
            fail("the features or the axes of an I-Force device");
        for (int i = 0; i < 12; i++)
            f->id[i] = -1;
        SDL_SetHapticGain(f->haptic, 100);
    }
    int i = (int)rnd(12), id = chance(20) ? (int)rnd(40) - 4 : f->id[i];
    SDL_HapticEffect e;
    for (size_t b = 0; b < sizeof e; b++)
        e.room[b] = (uint8_t)rnd(256);
    e.type = f->id[i] >= 0 && !chance(20) ? f->type[i] : types[rnd(10)];
    e.fields.direction.type = (uint8_t)rnd(chance(50) ? 6 : 4);
    if (chance(500))
        e.fields.length = 0xFFFFFFFFu;
    switch (rnd(8)) {
    case 0:
        if (f->id[i] < 0 && (f->id[i] = SDL_CreateHapticEffect(f->haptic, chance(20) ? NULL : &e)) >= 0) {
            f->type[i] = e.type;
            COUNT_UP(created, 1);
        }
        break;
    case 1: case 2: case 3:
        COUNT_UP(updated, SDL_UpdateHapticEffect(f->haptic, id, chance(20) ? NULL : &e));
        break;
    case 4:
        COUNT_UP(ran, SDL_RunHapticEffect(f->haptic, id, chance(700) ? 0xFFFFFFFFu : rnd(3)));
        break;
    case 5:
        SDL_StopHapticEffect(f->haptic, id);
        break;
    case 6:
        if (id == f->id[i] && chance(300)) {
            SDL_DestroyHapticEffect(f->haptic, id);
            f->id[i] = -1;
        }
        break;
    default:
        if (chance(100) && SDL_SetHapticGain(f->haptic, (int)rnd(130) - 10) && chance(100)) {
            SDL_Haptic *again = SDL_OpenHapticFromJoystick(joystick);
            if (again && again != f->haptic)
                fail("a second haptic device for one joystick");
            if (again)
                SDL_CloseHaptic(again);
        }
    }
    if (chance(4))
        stop_feeling(f);
}

static void use(double until)
{
    SDL_Joystick *open[32] = { 0 };
    SDL_Gamepad *gamepads[32] = { 0 };
    struct forces forces[32] = { 0 };
    SDL_JoystickID ids[32] = { 0 };
    while (seconds() < until) {
        SDL_UpdateJoysticks();
        if (chance(100)) {
            int n = 0;
            SDL_JoystickID *all = SDL_GetJoysticks(&n);
            for (int i = 0; i < n; i++) {
                int free_one = -1;
                for (int k = 0; k < 32; k++) {
                    if (ids[k] == all[i])
                        free_one = 32;
                    else if (!ids[k] && free_one < 0)
                        free_one = k;
                }
                if (free_one >= 0 && free_one < 32 && (open[free_one] = SDL_OpenJoystick(all[i]))) {
                    ids[free_one] = all[i];
                    gamepads[free_one] = SDL_IsGamepad(all[i]) ? SDL_OpenGamepad(all[i]) : NULL;
                    COUNT_UP(joysticks, 1);
                }
            }
            SDL_free(all);
        }
        for (int k = 0; k < 32; k++) {
            if (!open[k])
                continue;
            uint8_t data[80];
            int x, y;
            if (chance(30))
                COUNT_UP(rumbles, SDL_RumbleJoystick(open[k], (uint16_t)rnd(65536), (uint16_t)rnd(65536), rnd(500)));
            if (chance(40)) {
                static const uint8_t commands[][2] = { { 1, 15 }, { 2, 9 }, { 3, 4 }, { 4, 8 }, { 5, 11 }, { 0x40, 4 }, /* I-Force's */
                                                       { 0x41, 4 }, { 0x42, 2 }, { 0x43, 2 } };
                int size = (int)rnd(81), kind = (int)rnd(9);
                for (int i = 0; i < 80; i++)
                    data[i] = (uint8_t)rnd(256);
                if (chance(700)) {
                    data[0] = commands[kind][0];
                    size = commands[kind][1];
                }
                COUNT_UP(effects, SDL_SendJoystickEffect(open[k], data, size));
            }
            if (SDL_GetNumJoystickBalls(open[k]) > 0 && SDL_GetJoystickBall(open[k], 0, &x, &y))
                COUNT_UP(balls, 1);
            int percent = -1;
            if (gamepads[k] && SDL_GetGamepadPowerInfo(gamepads[k], &percent) == 1 && percent >= 0) {
                if (percent > 100)
                    fail("more than a full battery");
                COUNT_UP(power, 1);
            }
            feel(open[k], &forces[k]);
            if (chance(5)) {
                if (gamepads[k])
                    SDL_CloseGamepad(gamepads[k]);
                if (chance(800))
                    stop_feeling(&forces[k]);
                SDL_CloseJoystick(open[k]);
                stop_feeling(&forces[k]); /* a haptic device outlives its joystick's other users */
                gamepads[k] = NULL;
                open[k] = NULL;
                ids[k] = 0;
            }
        }
        real_sleep(1000);
    }
    for (int k = 0; k < 32; k++)
        if (open[k] && chance(700)) {
            if (chance(700))
                stop_feeling(&forces[k]);
            if (gamepads[k])
                SDL_CloseGamepad(gamepads[k]);
            SDL_CloseJoystick(open[k]);
        }
}

/* ---- two wheels ---- */

struct wheel
{
    SDL_JoystickID id;
    SDL_Joystick *joystick;
    SDL_Haptic *haptic;
};

/* Runs the program's loop until both ports have their wheel, or for a while */
static void run_for(double length, struct wheel *w)
{
    static const char *const paths[] = { "COM3", "COM4" };
    for (double end = seconds() + length; seconds() < end; real_sleep(1000)) {
        SDL_UpdateJoysticks();
        int n = 0;
        SDL_JoystickID *all = w ? SDL_GetJoysticks(&n) : NULL;
        for (int i = 0; i < n; i++)
            for (int k = 0; k < 2; k++) {
                SDL_LockJoysticks();
                const char *path = SDL_GetJoystickPathForID(all[i]);
                if (path && !strcmp(path, paths[k]))
                    w[k].id = all[i];
                SDL_UnlockJoysticks();
            }
        SDL_free(all);
        if (w && w[0].id && w[1].id)
            return;
    }
    if (w)
        fail("two wheels on two ports do not come");
}

static int force_on(struct wheel *w, int level)
{
    if (!w->haptic) {
        w->joystick = SDL_OpenJoystick(w->id);
        if (!w->joystick || !(w->haptic = SDL_OpenHapticFromJoystick(w->joystick)))
            fail("a wheel's force feedback does not open");
    }
    SDL_HapticEffect e;
    memset(&e, 0, sizeof e);
    e.fields.type = 1; /* SDL_HAPTIC_CONSTANT */
    e.fields.direction.type = 3; /* SDL_HAPTIC_STEERING_AXIS */
    e.fields.length = 0xFFFFFFFFu;
    e.fields.values[0] = (uint16_t)(int16_t)level;
    int id = SDL_CreateHapticEffect(w->haptic, &e);
    if (id < 0 || !SDL_RunHapticEffect(w->haptic, id, 0xFFFFFFFFu))
        fail("a wheel takes no force");
    return id;
}

static void force_off(struct wheel *w)
{
    SDL_CloseHaptic(w->haptic);
    SDL_CloseJoystick(w->joystick);
    memset(w, 0, sizeof *w);
}

static void heard_of(int i, bool forces, int began, int force, const char *what)
{
    struct line *l = &lines[i];
    pthread_mutex_lock(&l->lock);
    bool right = l->forces == forces && l->began == began && (!began || l->force == force);
    if (!right)
        fprintf(stderr, "COM%d: forces %d, %d plays, level %d\n", l->com, l->forces, l->began, l->force);
    l->began = 0;
    pthread_mutex_unlock(&l->lock);
    if (!right)
        fail(what);
}

static void pull(int i, bool out)
{
    pthread_mutex_lock(&lines[i].lock);
    lines[i].pull = out;
    lines[i].forces = false;
    pthread_mutex_unlock(&lines[i].lock);
}

/* Which level a wheel hears for one of SDL's: its high byte */
#define LEVEL(level) ((level) >> 8)

static void wheels(void)
{
    struct wheel w[2] = { 0 };
    SDL_SetHint("SDL_JOYSTICK_SERIAL", "COM3=iforce,COM4=iforce");
    for (int i = 0; i < 2; i++) {
        pthread_mutex_lock(&lines[i].lock);
        lines[i].speaks = IFORCE;
        pthread_mutex_unlock(&lines[i].lock);
    }
    run_for(5, w);
    /* Both at once, each with its own force */
    force_on(&w[0], 0x2000);
    int second = force_on(&w[1], -0x4000);
    run_for(0.1, NULL);
    heard_of(0, true, 1, LEVEL(0x2000), "the first of two wheels has another force than its own");
    heard_of(1, true, 1, LEVEL(-0x4000), "the second of two wheels has another force than its own");
    /* One pulled out while its force lasts. The other's goes on. */
    pull(0, true);
    run_for(0.1, NULL);
    if (!SDL_StopHapticEffect(w[1].haptic, second) || !SDL_RunHapticEffect(w[1].haptic, second, 1))
        fail("a wheel stops with the one beside it pulled out");
    force_off(&w[0]);
    run_for(0.1, NULL);
    heard_of(1, true, 1, LEVEL(-0x4000), "a wheel lost its force with the one beside it");
    pull(0, false);
    run_for(5, w);
    force_on(&w[0], 0x6000);
    run_for(0.1, NULL);
    heard_of(0, true, 1, LEVEL(0x6000), "a wheel that came back has no force");
    /* The user takes one off the list while its force lasts */
    SDL_SetHint("SDL_JOYSTICK_SERIAL", "COM4=iforce");
    run_for(0.2, NULL);
    heard_of(0, false, 0, 0, "a wheel taken off the list keeps its force");
    force_off(&w[0]);
    heard_of(1, true, 0, 0, "a wheel lost its force with the one off the list");
    SDL_SetHint("SDL_JOYSTICK_SERIAL", "COM3=iforce,COM4=iforce");
    run_for(5, w);
    force_on(&w[0], 0x1000);
    run_for(0.1, NULL);
    heard_of(0, true, 1, LEVEL(0x1000), "a wheel put on the list again has no force");
    /* The program ends with one closed just before and one still open */
    force_off(&w[0]);
    SDL_Quit();
    real_sleep(50000);
    heard_of(0, false, 0, 0, "a wheel closed before the program's end keeps its force");
    heard_of(1, false, 0, 0, "a wheel keeps its force after the program's end");
}

static int count_of(const char *folder)
{
    int n = 0;
    DIR *all = opendir(folder);
    while (readdir(all))
        n++;
    closedir(all);
    return n;
}

int main(int count, char **values)
{
    seed = count > 1 ? (unsigned)atoi(values[1]) : 1;
    double length = count > 2 ? atof(values[2]) : 5;
    int episodes = count > 3 ? atoi(values[3]) : 3;
    pthread_t line_threads[LINES], remote_threads[REMOTES], hints, lists;
    snprintf(dev, sizeof dev, "/tmp/port-readers-%d", getpid());
    mkdir(dev, 0700);
    for (int i = 0; i < LINES; i++) {
        pthread_mutex_init(&lines[i].lock, NULL);
        lines[i].device = lines[i].reader = -1;
    }
    for (int i = 0; i < REMOTES; i++) {
        struct sockaddr_in a;
        socklen_t size = sizeof a;
        int s = listen_on(0);
        getsockname(s, (struct sockaddr *)&a, &size);
        remotes[i].port = ntohs(a.sin_port);
        close(s);
    }
    int files = 0;
    double start = seconds();
    __atomic_store_n(&calm, 1, __ATOMIC_RELEASE);
    __atomic_store_n(&going, 1, __ATOMIC_RELEASE);
    for (int i = 0; i < 2; i++)
        pthread_create(&line_threads[i], NULL, run_line, &lines[i]);
    SDL_SetHint("SDL_VIDEO_DRIVER", "dummy");
    if (!SDL_Init(JOYSTICK_GAMEPAD_AND_HAPTIC))
        fail("SDL_Init");
    wheels();
    __atomic_store_n(&going, 0, __ATOMIC_RELEASE);
    for (int i = 0; i < 2; i++) {
        pthread_join(line_threads[i], NULL);
        close(lines[i].device);
        lines[i].device = -1;
        node(&lines[i], false);
    }
    __atomic_store_n(&calm, 0, __ATOMIC_RELEASE);
    for (int e = 0; e < episodes; e++) {
        __atomic_store_n(&going, 1, __ATOMIC_RELEASE);
        for (int i = 0; i < LINES; i++)
            pthread_create(&line_threads[i], NULL, run_line, &lines[i]);
        for (int i = 0; i < REMOTES; i++)
            pthread_create(&remote_threads[i], NULL, run_remote, &remotes[i]);
        SDL_SetHint("SDL_VIDEO_DRIVER", "dummy");
        if (!SDL_Init(JOYSTICK_GAMEPAD_AND_HAPTIC))
            fail("SDL_Init");
        for (int i = 0; i < 6; i++)
            change_hint(true);
        __atomic_store_n(&hinting, 1, __ATOMIC_RELEASE);
        pthread_create(&hints, NULL, run_hints, NULL);
        pthread_create(&lists, NULL, run_lists, NULL);
        use(seconds() + length / episodes);
        __atomic_store_n(&hinting, 0, __ATOMIC_RELEASE);
        pthread_join(hints, NULL);
        pthread_join(lists, NULL);
        double quit = seconds();
        SDL_Quit(); /* with the devices still at it */
        quit = seconds() - quit;
        if (quit > 3)
            fail("SDL_Quit took more than 3 seconds");
        if (latest && (SDL_SetHapticGain(latest, 50) || SDL_GetHapticFeatures(latest)))
            fail("a haptic device answers after SDL_Quit");
        latest = NULL;
        for (int i = 0; i < LINES; i++)
            if (lines[i].reader >= 0)
                fail("a port stays open after SDL_Quit");
        __atomic_store_n(&going, 0, __ATOMIC_RELEASE);
        for (int i = 0; i < LINES; i++)
            pthread_join(line_threads[i], NULL);
        for (int i = 0; i < REMOTES; i++)
            pthread_join(remote_threads[i], NULL);
        for (int i = 0; i < LINES; i++)
            if (lines[i].device >= 0) {
                close(lines[i].device);
                lines[i].device = -1;
                node(&lines[i], false);
            }
        int now = count_of("/proc/self/fd");
        if (e == 0)
            files = now;
        else if (now > files)
            fail("a descriptor stays open after SDL_Quit");
    }
    rmdir(dev);
    printf("seed %u: %.0f s, %d episodes, ports in %ld times, opened %ld, refused %ld, %ld bytes in, %ld out, remote links %ld, "
           "joysticks opened %ld, rumbles %ld, effects %ld, balls %ld, battery reads %ld, waits %ld\n", seed, seconds() - start, episodes,
           did.came, did.opened, did.refused, did.bytes_in, did.bytes_out, did.taken, did.joysticks, did.rumbles, did.effects,
           did.balls, did.power, did.polls);
    printf("force feedback opened %ld times, %ld effects made, %ld updates, %ld plays asked, the wheel heard %ld parameter "
           "blocks, %ld effects, %ld plays and %ld gains, %ld frames damaged\n", did.haptics, did.created, did.updated, did.ran,
           did.blocks, did.cores, did.plays, did.gains, did.cut);
    return 0;
}
