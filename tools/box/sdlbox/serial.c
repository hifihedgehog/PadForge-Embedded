/* Controllers on a serial port. On Windows the SDL fork reads them from COM
   ports (src/joystick/windows/SDL_serialjoystick.c at a322fcfced), a driver
   its Linux build leaves out (CMakeLists.txt 2776-2789). This file does that
   driver's work on the box, around the same engine and the same protocol
   sources (src/joystick/serial and src/joystick/dji), which make no system
   call. The line numbers below are the Windows driver's.

   The hints are the driver's: SDL_JOYSTICK_SERIAL names ports and protocols,
   as PadForge writes it (SerialControllers.cs), and the ports whose device
   says what it is start by themselves. A port is named by its COM name or
   its device instance ID, both of which come from winshim.c's list of the
   box's ports, so an entry finds the port PadForge showed. Opening the port
   and setting its line go through winshim.c too, as PadForge's own ports do.

   Each port has a thread, which alone touches the port and its protocol.
   The joysticks belong to the thread that updates SDL, under SDL's joystick
   lock. */
#define _GNU_SOURCE
#include "sdlbox.h"

#include <ctype.h>
#include <dlfcn.h>
#include <errno.h>
#include <limits.h>
#include <poll.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/eventfd.h>
#include <sys/inotify.h>
#include <sys/ioctl.h>
#include <termios.h>
#include <time.h>
#include <unistd.h>

#include "SDL_dji_remote_proto.h"
#include "SDL_serial_bio2_proto.h"
#include "SDL_serial_cyberman_proto.h"
#include "SDL_serial_engine.h"
#include "SDL_serial_ibus_proto.h"
#include "SDL_serial_iforce_proto.h"
#include "SDL_serial_jvs_proto.h"
#include "SDL_serial_kettler_proto.h"
#include "SDL_serial_kfca_proto.h"
#include "SDL_serial_magellan_proto.h"
#include "SDL_serial_mastercontroller_proto.h"
#include "SDL_serial_mdxf_proto.h"
#include "SDL_serial_panb_proto.h"
#include "SDL_serial_rvol_proto.h"
#include "SDL_serial_spaceball_proto.h"
#include "SDL_serial_spaceorb_proto.h"
#include "SDL_serial_stinger_proto.h"
#include "SDL_serial_vrinsight_proto.h"
#include "SDL_serial_warrior_proto.h"
#include "SDL_serial_zhenhua_proto.h"

/* Where the kernel puts the ports' nodes. A test gives its own folder. */
#ifndef DEV_FOLDER
#define DEV_FOLDER "/dev"
#endif

/* SDL_hints.h, SDL_joystick.h and SDL_properties.h at a322fcfced, beyond
   sdlbox.h's */
#define SDL_HINT_JOYSTICK_SERIAL "SDL_JOYSTICK_SERIAL"
#define SDL_HINT_JOYSTICK_SERIAL_AUTO "SDL_JOYSTICK_SERIAL_AUTO"
#define SDL_HINT_JOYSTICK_KONAMI_ACIO "SDL_JOYSTICK_KONAMI_ACIO"
#define SDL_HINT_JOYSTICK_KONAMI_BIO2_MODE "SDL_JOYSTICK_KONAMI_BIO2_MODE"
void SDL_RemoveHintCallback(const char *name, SDL_HintCallback callback, void *userdata);
SDL_Joystick *SDL_OpenJoystick(SDL_JoystickID id);
void SDL_CloseJoystick(SDL_Joystick *joystick);
bool SDL_SetJoystickPlayerIndex(SDL_Joystick *joystick, int player_index);
SDL_PropertiesID SDL_GetJoystickProperties(SDL_Joystick *joystick);
bool SDL_SetNumberProperty(SDL_PropertiesID props, const char *name, int64_t value);

#define COUNT(array) (sizeof(array) / sizeof((array)[0]))
#define LISTED 64
#define NOTES 16
#define NOTE_LENGTH 160
#define WATCH_EVERY 100000000ULL /* the port nodes are looked at ten times a second */

/* What a port's thread is told */
#define TOLD_STOP 1u
#define TOLD_OUTPUT 2u
#define TOLD_RESCAN 4u

/* winshim.c's port calls. The record is that file's struct box_serial_port,
   and the DCB is winbase.h's, whose flag bits 0 to 14 are in the order
   SDL_SerialLineConfig has them. */
struct box_serial_port
{
    char com[16];
    char instance[208];
    char node[48];
    uint16_t vendor, product;
};

struct dcb
{
    uint32_t length, baud, flags;
    uint16_t reserved, xon_limit, xoff_limit;
    uint8_t byte_size, parity, stop_bits;
    char xon, xoff, error, eof, event;
    uint16_t reserved1;
};

static struct
{
    uint32_t (*list)(struct box_serial_port *list, uint32_t count);
    void *(*open)(const uint16_t *name, uint32_t access, uint32_t share, void *security, uint32_t creation, uint32_t flags,
                  void *template_file);
    int32_t (*get_state)(void *port, struct dcb *dcb);
    int32_t (*set_state)(void *port, const struct dcb *dcb);
    int32_t (*escape)(void *port, uint32_t function);
    int32_t (*purge)(void *port, uint32_t flags);
    int32_t (*close)(void *port);
} shim;

/* 151-176 */
static const SDL_SerialModule *const modules[] = {
    &SDL_SerialSpaceballModule, &SDL_SerialSpaceOrbModule, &SDL_SerialMagellanModule, &SDL_SerialStingerModule,
    &SDL_SerialWarriorModule, &SDL_SerialCyberManModule, &SDL_SerialZhenHuaModule, &SDL_SerialIBusModule,
    &SDL_SerialJVSModule, &SDL_SerialVRinsightModule, &SDL_SerialKettlerModule, &SDL_SerialIForceModule,
    &SDL_SerialMasterControllerModule, &SDL_DJIRemoteRCN1Module, &SDL_DJIRemoteMavicMiniModule,
    &SDL_DJIRemotePhantom3Module, &SDL_DJIRemotePhantom2Module, &SDL_SerialBIO2Module, &SDL_SerialBIO2IIDXModule,
    &SDL_SerialBIO2SDVXModule, &SDL_SerialKFCAModule, &SDL_SerialPANBModule, &SDL_SerialRVOLModule,
    &SDL_SerialMDXFModule
};

/* 179-187 */
static const SDL_SerialModule *const acio_modules[] = {
    &SDL_SerialBIO2Module, &SDL_SerialBIO2IIDXModule, &SDL_SerialBIO2SDVXModule, &SDL_SerialKFCAModule,
    &SDL_SerialPANBModule, &SDL_SerialRVOLModule, &SDL_SerialMDXFModule
};

/* 191-272. usb_ids.h names the last two USB_VENDOR_KONAMI,
   USB_PRODUCT_KONAMI_BIO2_804C and USB_PRODUCT_KONAMI_BIO2_8040. */
static const SDL_SerialAutoRule auto_rules[] = {
    { "USB\\VID_2CA3&PID_1010&MI_02\\", "dji", 0x2CA3, 0x1010 },
    { "USB\\VID_2CA3&PID_1020&MI_02\\", "dji", 0x2CA3, 0x1020 },
    { "USB\\VID_2CA3&PID_1030&MI_02\\", "dji", 0x2CA3, 0x1030 },
    { "USB\\VID_1CCF&PID_804C", "bio2", 0x1CCF, 0x804C },
    { "USB\\VID_1CCF&PID_8040", "bio2", 0x1CCF, 0x8040 }
};

struct port;

/* One controller of a port */
struct sub
{
    struct port *port;
    /* The port thread's, under the port's mutex */
    uint32_t generation; /* 0 while absent */
    SDL_SerialIdentity identity;
    SDL_SerialControls latest;
    int ball[2]; /* motion no one has read yet */
    /* Under SDL's joystick lock */
    uint32_t registered; /* the generation SDL has a joystick for, 0 when none */
    SDL_JoystickID id;
    SDL_SerialIdentity shown;
    SDL_Joystick *seen; /* the joystick the last update went to */
    bool forces;        /* an I-Force device's force feedback was turned on */
};

struct port
{
    char key[SDL_SERIAL_KEY_LENGTH]; /* as the hint writes it, or an instance ID */
    const char *path;                /* the key, from keep_text */
    const SDL_SerialModule *module;
    const SDL_SerialAutoRule *rule; /* for a port whose device says what it is */
    uint16_t vendor, product;       /* the same port's */
    bool auto_seen, stopping;
    pthread_t thread;
    pthread_mutex_t mutex;
    int wake;        /* an eventfd */
    unsigned told;   /* TOLD_ bits */
    int presence, exited;

    /* The port thread's */
    SDL_SerialEngine engine;
    void *state;
    void *handle; /* winshim.c's, -1 while closed */
    int fd;       /* the same port's descriptor, -1 while closed */
    bool toggles; /* RTS is up while bytes go out */
    int logged_error;
    bool writing;
    uint8_t out[SDL_SERIAL_MAX_WRITE];
    size_t out_length, out_sent;
    uint64_t write_until;
    uint8_t in[17 * SDL_SERIAL_READ_SIZE]; /* 275: a finished read and sixteen more */
    size_t in_length;

    /* Under the mutex */
    struct sub subs[SDL_SERIAL_MAX_SUBDEVICES];
    SDL_SerialOutbox outbox;
    char notes[NOTES][NOTE_LENGTH];
    int note_count;
    unsigned notes_dropped;

    struct port *next;
};

/* How long a port that is to end may take for the commands that wait. A full
   queue of an I-Force device's takes about 90 ms at 38400 bits a second. */
#define LAST_COMMANDS_NS 200000000ULL

static struct port *ports; /* under SDL's joystick lock */
static pthread_mutex_t hint_lock = PTHREAD_MUTEX_INITIALIZER;
static char *hint_text;
static int hint_changed, rescan, work; /* work: a look has something to do */
/* Written by whichever thread sets the hint, so both sides use atomics */
static bool find_auto = true, acio = true;
static const SDL_SerialModule *bio2_module = &SDL_SerialBIO2Module;
static int watch = -1;
static uint64_t watch_at;

static uint64_t now_ns(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000000000ULL + (uint64_t)t.tv_nsec;
}

static void set_flag(int *flag)
{
    __atomic_store_n(flag, 1, __ATOMIC_RELEASE);
    __atomic_store_n(&work, 1, __ATOMIC_RELEASE);
}

static bool take_flag(int *flag)
{
    return __atomic_exchange_n(flag, 0, __ATOMIC_ACQ_REL) != 0;
}

static void tell(struct port *port, unsigned what)
{
    uint64_t one = 1;
    __atomic_fetch_or(&port->told, what, __ATOMIC_ACQ_REL);
    while (write(port->wake, &one, sizeof one) < 0 && errno == EINTR)
        ;
}

/* The port thread's log lines wait for the joystick thread, which logs them
   with no lock of the port's held (357-418): SDL_Quit waits for the port
   thread, and a log callback can want what SDL_Quit holds. */
static void note(struct port *port, const char *format, ...) __attribute__((format(printf, 2, 3)));
static void note(struct port *port, const char *format, ...)
{
    va_list ap;
    pthread_mutex_lock(&port->mutex);
    if (port->note_count < NOTES) {
        va_start(ap, format);
        vsnprintf(port->notes[port->note_count++], NOTE_LENGTH, format, ap);
        va_end(ap);
    } else
        port->notes_dropped++;
    pthread_mutex_unlock(&port->mutex);
    __atomic_store_n(&work, 1, __ATOMIC_RELEASE);
}

/* A failed port is opened again each second, so its error is logged once
   until it opens (420-446). */
static void note_error(struct port *port, const char *what, int error)
{
    if (error && error == port->logged_error)
        return;
    port->logged_error = error;
    note(port, "%s failed with error %d", what, error);
}

static void flush_notes(struct port *port)
{
    char notes[NOTES][NOTE_LENGTH];
    pthread_mutex_lock(&port->mutex);
    int count = port->note_count;
    unsigned dropped = port->notes_dropped;
    memcpy(notes, port->notes, sizeof notes);
    port->note_count = 0;
    port->notes_dropped = 0;
    pthread_mutex_unlock(&port->mutex);
    for (int i = 0; i < count; i++)
        SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "Serial joystick %s (%s): %s", port->key, port->module->token, notes[i]);
    if (dropped)
        SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "Serial joystick %s (%s): %u more lines dropped", port->key,
                     port->module->token, dropped);
}

/* ---- the port, on its thread ---- */

/* 609-652. A COM name opens as it is written, and an instance ID opens the
   first port it starts. */
static bool op_open(void *userdata)
{
    struct port *port = userdata;
    char name[24] = "";
    uint16_t wide[24];
    unsigned int number;
    if (SDL_Serial_IsComKey(port->key, &number))
        snprintf(name, sizeof name, "\\\\.\\COM%u", number);
    else {
        struct box_serial_port *list = calloc(LISTED, sizeof *list);
        uint32_t count = list ? shim.list(list, LISTED) : 0;
        for (uint32_t i = 0; i < count && !name[0]; i++)
            if (SDL_Serial_InstanceMatches(port->key, list[i].instance))
                snprintf(name, sizeof name, "\\\\.\\%s", list[i].com);
        free(list);
        if (!name[0]) {
            note_error(port, "Finding a present COM port with this device instance ID", 2);
            return false;
        }
    }
    size_t n = 0;
    do
        wide[n] = (uint8_t)name[n];
    while (name[n++]);
    port->handle = shim.open(wide, 0xC0000000u, 0, NULL, 3, 0, NULL); /* read and write, OPEN_EXISTING */
    port->fd = (int)(intptr_t)port->handle;
    if (port->fd < 0) {
        note_error(port, "CreateFile", errno);
        return false;
    }
    port->logged_error = 0;
    port->writing = false;
    port->toggles = false;
    port->in_length = 0;
    note(port, "opened");
    return true;
}

/* 654-689. A Linux port has no RTS that follows its bytes, so op_write
   raises it and write_step drops it. */
static bool op_set_line(void *userdata, const SDL_SerialLineConfig *config)
{
    struct port *port = userdata;
    struct dcb dcb = { .length = sizeof dcb };
    if (!shim.get_state(port->handle, &dcb)) {
        note_error(port, "GetCommState", errno);
        return false;
    }
    port->toggles = config->fRtsControl == SDL_SERIAL_RTS_CONTROL_TOGGLE;
    dcb.baud = config->BaudRate;
    dcb.byte_size = config->ByteSize;
    dcb.parity = config->Parity;
    dcb.stop_bits = config->StopBits;
    dcb.flags = (uint32_t)config->fBinary | (uint32_t)config->fParity << 1 | (uint32_t)config->fOutxCtsFlow << 2
        | (uint32_t)config->fOutxDsrFlow << 3 | (uint32_t)config->fDtrControl << 4 | (uint32_t)config->fDsrSensitivity << 6
        | (uint32_t)config->fTXContinueOnXoff << 7 | (uint32_t)config->fOutX << 8 | (uint32_t)config->fInX << 9
        | (uint32_t)config->fErrorChar << 10 | (uint32_t)config->fNull << 11
        | (uint32_t)(port->toggles ? SDL_SERIAL_RTS_CONTROL_DISABLE : config->fRtsControl) << 12
        | (uint32_t)config->fAbortOnError << 14;
    if (!shim.set_state(port->handle, &dcb)) {
        note_error(port, "SetCommState", errno);
        return false;
    }
    return true;
}

/* read_step takes what waits and write_step keeps the write's limit, so the
   timeouts need no call. */
static bool op_set_timeouts(void *userdata, const SDL_SerialTimeouts *timeouts)
{
    (void)userdata;
    (void)timeouts;
    return true;
}

static bool op_purge(void *userdata, uint32_t flags)
{
    struct port *port = userdata;
    if (shim.purge(port->handle, flags))
        return true;
    note_error(port, "PurgeComm", errno);
    return false;
}

static bool op_escape(void *userdata, uint32_t function)
{
    struct port *port = userdata;
    if (shim.escape(port->handle, function))
        return true;
    note_error(port, "EscapeCommFunction", errno);
    return false;
}

/* Gives the port what it takes of the write now. */
static bool push(struct port *port)
{
    while (port->out_sent < port->out_length) {
        ssize_t n = write(port->fd, port->out + port->out_sent, port->out_length - port->out_sent);
        if (n > 0)
            port->out_sent += (size_t)n;
        else if (n < 0 && errno == EAGAIN)
            return true;
        else if (n == 0 || errno != EINTR) {
            note_error(port, "WriteFile", n ? errno : EIO);
            return false;
        }
    }
    return true;
}

/* 725-753. A write ends once its bytes have left (write_step), within the
   time the driver's COMMTIMEOUTS give it (SDL_Serial_GetTimeouts). */
static SDL_SerialIO op_write(void *userdata, const uint8_t *data, size_t length)
{
    struct port *port = userdata;
    if (length > sizeof port->out)
        return SDL_SERIAL_IO_FAILED;
    memcpy(port->out, data, length);
    port->out_length = length;
    port->out_sent = 0;
    if (port->toggles)
        shim.escape(port->handle, SDL_SERIAL_SETRTS);
    if (!push(port))
        return SDL_SERIAL_IO_FAILED;
    port->writing = true;
    port->write_until = now_ns()
        + (SDL_SERIAL_WRITE_TOTAL_CONSTANT_MS + SDL_SERIAL_WRITE_TOTAL_MULTIPLIER * (uint64_t)length) * 1000000ULL;
    return SDL_SERIAL_IO_PENDING;
}

/* FlushFileBuffers: tcdrain, which returns once the bytes have gone. */
static bool op_drain(void *userdata)
{
    struct port *port = userdata;
    while (ioctl(port->fd, TCSBRK, 1) != 0)
        if (errno != EINTR) {
            note_error(port, "FlushFileBuffers", errno);
            return false;
        }
    return true;
}

static void op_close(void *userdata)
{
    struct port *port = userdata;
    if (port->fd < 0)
        return;
    /* Windows cancels a write that is still on its way when its port closes.
       Here the close would wait for the bytes. */
    if (port->writing)
        shim.purge(port->handle, 4); /* PURGE_TXCLEAR */
    bool closed = shim.close(port->handle);
    if (!closed)
        note_error(port, "CloseHandle", errno);
    port->handle = (void *)(intptr_t)-1;
    port->fd = -1;
    port->writing = false;
    port->in_length = 0;
    if (closed)
        note(port, "closed");
}

static void op_presence(void *userdata, int sub, uint32_t generation, const SDL_SerialIdentity *identity)
{
    struct port *port = userdata;
    struct sub *s = &port->subs[sub];
    pthread_mutex_lock(&port->mutex);
    s->generation = generation;
    if (identity)
        s->identity = *identity;
    memset(&s->latest, 0, sizeof s->latest);
    s->ball[0] = s->ball[1] = 0;
    pthread_mutex_unlock(&port->mutex);
    set_flag(&port->presence);
}

/* SDL_UpdateJoysticks gives a program the state after the last snapshot, as
   the driver's queue does once it is drained, so the last one is kept. The
   protocols hold a short press for SDL_SERIAL_PULSE_MS. A ball's motion adds
   up. */
static void op_publish(void *userdata, const SDL_SerialQueueEntry *entry)
{
    struct port *port = userdata;
    struct sub *s = &port->subs[entry->sub];
    pthread_mutex_lock(&port->mutex);
    s->latest = entry->controls;
    s->ball[0] += entry->controls.ball[0];
    s->ball[1] += entry->controls.ball[1];
    pthread_mutex_unlock(&port->mutex);
}

static void op_log(void *userdata, const char *text)
{
    note(userdata, "%s", text);
}

static const SDL_SerialPortOps ops = { op_open, op_set_line, op_set_timeouts, op_purge, op_escape, op_write, op_drain,
                                       op_close, op_presence, op_publish, op_log };

/* Hands the engine every byte that waits in one piece, so bytes that waited
   while the thread did not run reach a protocol before its silence limits
   (847-860). */
static void read_step(struct port *port)
{
    int error = 0;
    while (!error && port->fd >= 0 && SDL_SerialEngine_IsReading(&port->engine)
           && port->in_length + SDL_SERIAL_READ_SIZE <= sizeof port->in) {
        ssize_t n = read(port->fd, port->in + port->in_length, SDL_SERIAL_READ_SIZE);
        if (n > 0)
            port->in_length += (size_t)n;
        else if (n < 0 && errno == EAGAIN)
            break;
        else if (n == 0 || errno != EINTR)
            error = n ? errno : ENODEV; /* the end of a port is its device leaving */
    }
    size_t length = port->in_length;
    port->in_length = 0;
    if (length)
        SDL_SerialEngine_Received(&port->engine, port->in, length, now_ns());
    if (error) {
        note_error(port, "ReadFile", error);
        SDL_SerialEngine_Lost(&port->engine, now_ns());
    }
}

/* 938-958 */
static void write_step(struct port *port)
{
    if (!port->writing)
        return;
    if (!push(port)) {
        port->writing = false;
        SDL_SerialEngine_Lost(&port->engine, now_ns());
        return;
    }
    int left = 0;
    bool gone = port->out_sent == port->out_length && (ioctl(port->fd, TIOCOUTQ, &left) != 0 || left == 0);
    if (!gone && now_ns() < port->write_until)
        return;
    port->writing = false;
    if (!gone)
        shim.purge(port->handle, 4); /* PURGE_TXCLEAR: a write out of time leaves nothing behind */
    if (port->toggles) {
        if (gone)
            ioctl(port->fd, TCSBRK, 1); /* the last byte leaves the port before RTS drops */
        shim.escape(port->handle, SDL_SERIAL_CLRRTS);
    }
    SDL_SerialEngine_WriteDone(&port->engine, gone, now_ns());
}

static void output_step(struct port *port)
{
    SDL_SerialOutput request;
    for (;;) {
        pthread_mutex_lock(&port->mutex);
        bool taken = SDL_Serial_TakeOutput(&port->outbox, &port->engine, &request);
        pthread_mutex_unlock(&port->mutex);
        if (!taken)
            return;
        SDL_SerialEngine_Output(&port->engine, &request, now_ns());
    }
}

/* Whether a device that takes commands has some to come. The driver drops
   those when its port stops, and a wheel whose last one was to let go would
   keep its force. */
static bool commands_wait(struct port *port)
{
    if (!port->module->effect_max || !SDL_SerialEngine_IsReading(&port->engine))
        return false;
    pthread_mutex_lock(&port->mutex);
    bool wait = port->outbox.count > 0;
    pthread_mutex_unlock(&port->mutex);
    return wait || port->engine.busy || ((const SDL_SerialBase *)port->state)->action_count > 0;
}

/* 992-1086 */
static void *port_thread(void *data)
{
    struct port *port = data;
    bool stopping = false;
    uint64_t leave_by = 0; /* once the port is told to stop */
    SDL_SerialEngine_Init(&port->engine, &ops, port, port->module, port->state, now_ns());
    for (;;) {
        read_step(port);
        write_step(port);
        SDL_SerialEngine_Run(&port->engine, now_ns());
        read_step(port);
        output_step(port);
        if (stopping && !SDL_SerialEngine_IsStopping(&port->engine))
            break;

        struct pollfd fds[2] = { { port->wake, POLLIN, 0 }, { port->fd, 0, 0 } };
        uint32_t wait = SDL_SerialEngine_GetWait(&port->engine, now_ns() / 1000000, true, false);
        int timeout = wait == SDL_SERIAL_WAIT_FOREVER ? -1 : wait > INT_MAX ? INT_MAX : (int)wait;
        if (SDL_SerialEngine_IsReading(&port->engine))
            fds[1].events |= POLLIN;
        if (port->writing) {
            /* The kernel says when it takes more bytes, and not when they
               have left, so that is asked each millisecond. */
            int most = port->out_sent < port->out_length ? 100 : 1;
            if (port->out_sent < port->out_length)
                fds[1].events |= POLLOUT;
            if (timeout < 0 || timeout > most)
                timeout = most;
        }
        if (leave_by && !stopping && (timeout < 0 || timeout > 10))
            timeout = commands_wait(port) ? 10 : 0;
        poll(fds, port->fd >= 0 ? 2 : 1, timeout);

        uint64_t count;
        if ((fds[0].revents & POLLIN) && read(port->wake, &count, sizeof count) < 0 && errno != EAGAIN)
            note_error(port, "The port's wake", errno);
        unsigned told = __atomic_exchange_n(&port->told, 0, __ATOMIC_ACQ_REL);
        if ((told & TOLD_STOP) && !leave_by)
            leave_by = now_ns() + LAST_COMMANDS_NS;
        if (leave_by && !stopping && (!commands_wait(port) || now_ns() >= leave_by)) {
            stopping = true;
            if (!SDL_SerialEngine_BeginStop(&port->engine, now_ns()))
                break;
        }
        if (told & TOLD_RESCAN)
            SDL_SerialEngine_Rescan(&port->engine, now_ns());
    }
    SDL_SerialEngine_Stop(&port->engine);
    set_flag(&port->exited);
    return NULL;
}

/* ---- the joysticks, under SDL's joystick lock ---- */

/* SDL_SerialGamepadMap as the fields of a mapping row (1846-1914). */
static void write_mapping(char *text, size_t size, const SDL_SerialGamepadMap *map)
{
    const struct
    {
        const char *name;
        SDL_SerialMapInput input;
    } fields[] = {
        { "a", map->a }, { "b", map->b }, { "x", map->x }, { "y", map->y }, { "back", map->back },
        { "guide", map->guide }, { "start", map->start }, { "leftstick", map->leftstick },
        { "rightstick", map->rightstick }, { "leftshoulder", map->leftshoulder },
        { "rightshoulder", map->rightshoulder }, { "dpup", map->dpup }, { "dpdown", map->dpdown },
        { "dpleft", map->dpleft }, { "dpright", map->dpright }, { "misc1", map->misc1 }, { "leftx", map->leftx },
        { "lefty", map->lefty }, { "rightx", map->rightx }, { "righty", map->righty },
        { "lefttrigger", map->lefttrigger }, { "righttrigger", map->righttrigger }
    };
    size_t used = 0;
    text[0] = 0;
    for (size_t i = 0; i < COUNT(fields) && used < size; i++) {
        unsigned target = fields[i].input.target;
        switch (fields[i].input.kind) {
        case SDL_SERIAL_MAP_BUTTON:
            used += (size_t)snprintf(text + used, size - used, "%s:b%u,", fields[i].name, target);
            break;
        case SDL_SERIAL_MAP_AXIS:
            used += (size_t)snprintf(text + used, size - used, "%s:a%u,", fields[i].name, target);
            break;
        case SDL_SERIAL_MAP_HAT:
            used += (size_t)snprintf(text + used, size - used, "%s:h%u.%u,", fields[i].name, target >> 4, target & 15);
            break;
        case SDL_SERIAL_MAP_AXIS_POSITIVE:
            used += (size_t)snprintf(text + used, size - used, "%s:+a%u,", fields[i].name, target);
            break;
        case SDL_SERIAL_MAP_AXIS_NEGATIVE:
            used += (size_t)snprintf(text + used, size - used, "%s:-a%u,", fields[i].name, target);
            break;
        }
    }
}

/* The GUID SDL gives the virtual joystick (SDL_joystick.c 4068-4110): bus
   FF, the name's CRC, then the USB IDs or, with none, the name's first nine
   characters, 'v' and the type. A row for one name carries CRC 0 and the
   crc field (SDL_gamepad.c, SDL_PrivateMatchGamepadMappingForGUID). SDL asks
   for the mapping as the joystick is added, so the row goes in first. A row
   SDL already has is one the user made in PadForge, and it stays. */
static void add_mapping(const struct port *port, const SDL_SerialIdentity *identity)
{
    if (!identity->has_mapping)
        return;
    const uint16_t crc = SDL_crc16(0, identity->name, strlen(identity->name));
    SDL_GUID guid = { { 0xFF, 0, (uint8_t)crc, (uint8_t)(crc >> 8) } };
    if (port->vendor) {
        guid.data[4] = (uint8_t)port->vendor;
        guid.data[5] = (uint8_t)(port->vendor >> 8);
        guid.data[8] = (uint8_t)port->product;
        guid.data[9] = (uint8_t)(port->product >> 8);
    } else
        for (int i = 0; i < 9 && identity->name[i]; i++)
            guid.data[4 + i] = (uint8_t)identity->name[i];
    guid.data[14] = 'v';
    guid.data[15] = identity->type;
    char *known = SDL_GetGamepadMappingForGUID(guid);
    if (known) {
        SDL_free(known);
        return;
    }
    char fields[512], row[33 + 2 + 10 + sizeof fields];
    write_mapping(fields, sizeof fields, &identity->mapping);
    guid.data[2] = guid.data[3] = 0;
    for (int i = 0; i < 16; i++)
        snprintf(row + 2 * i, 3, "%02x", guid.data[i]);
    snprintf(row + 32, sizeof row - 32, ",*,crc:%04x,%s", crc, fields);
    SDL_AddGamepadMapping(row);
}

/* SDL calls this at each update of an open joystick. The first after an
   open starts a ball at rest (1690-1692). */
static void update(void *userdata)
{
    struct sub *s = userdata;
    SDL_Joystick *joystick = s->id ? SDL_GetJoystickFromID(s->id) : NULL;
    if (!joystick)
        return;
    pthread_mutex_lock(&s->port->mutex);
    bool same = s->generation == s->registered;
    SDL_SerialControls c = s->latest;
    if (s->seen != joystick)
        s->ball[0] = s->ball[1] = 0;
    pthread_mutex_unlock(&s->port->mutex);
    s->seen = joystick;
    if (!same)
        return;
    for (int i = 0; i < s->shown.naxes; i++)
        SDL_SetJoystickVirtualAxis(joystick, i, c.axes[i]);
    for (int i = 0; i < s->shown.nbuttons; i++)
        SDL_SetJoystickVirtualButton(joystick, i, SDL_Serial_GetButton(&c, i));
    for (int i = 0; i < s->shown.nhats; i++)
        SDL_SetJoystickVirtualHat(joystick, i, c.hats[i]);
}

static bool post(struct sub *s, const SDL_SerialOutput *request)
{
    pthread_mutex_lock(&s->port->mutex);
    bool posted = SDL_Serial_PostOutput(&s->port->outbox, s->port->module, request);
    pthread_mutex_unlock(&s->port->mutex);
    if (posted)
        tell(s->port, TOLD_OUTPUT);
    return posted;
}

/* 1717-1737 */
static bool rumble(void *userdata, uint16_t low, uint16_t high)
{
    struct sub *s = userdata;
    SDL_SerialOutput request = { .kind = SDL_SERIAL_OUTPUT_RUMBLE, .sub = (int)(s - s->port->subs),
                                 .low_frequency_rumble = low, .high_frequency_rumble = high };
    post(s, &request); /* it replaces the one before it, so it always finds room */
    return true;
}

/* 1758-1794, and whether the force feedback is on, for release */
static bool send_effect(void *userdata, const void *data, int size)
{
    struct sub *s = userdata;
    SDL_SerialOutput request = { .kind = SDL_SERIAL_OUTPUT_EFFECT, .sub = (int)(s - s->port->subs) };
    if (SDL_Serial_CheckEffect(s->port->module, data, size < 0 ? (size_t)-1 : (size_t)size) != SDL_SERIAL_EFFECT_OK)
        return false;
    request.length = (size_t)size;
    memcpy(request.data, data, (size_t)size);
    if (!post(s, &request))
        return false;
    if (s->port->module == &SDL_SerialIForceModule && request.data[0] == SDL_IFORCE_CMD_STATE)
        s->forces = request.data[1] == SDL_IFORCE_STATE_ENABLE;
    return true;
}

/* Tells an I-Force device to let go before its port stops. A wheel taken off
   the list would keep its last force, since the program can send it nothing
   once its joystick is gone. The command is the fork's own at the close of a
   haptic device (SDL_hidapihaptic_iforce.c 248-269), and it stops every
   effect, so what waits before it is dropped. */
static void release(struct sub *s)
{
    if (!s->forces)
        return;
    SDL_IForceCommand stop;
    SDL_IForce_BuildState(&stop, SDL_IFORCE_STATE_STOP_ALL);
    pthread_mutex_lock(&s->port->mutex);
    SDL_Serial_ClearOutbox(&s->port->outbox);
    pthread_mutex_unlock(&s->port->mutex);
    send_effect(s, stop.bytes, stop.length);
}

static void unregister_sub(struct sub *s)
{
    if (!s->registered)
        return;
    SDL_DetachVirtualJoystick(s->id);
    s->registered = 0;
    s->id = 0;
    s->seen = NULL;
    s->forces = false;
}

/* 1445-1471. The driver gives SDL the player a protocol fixes with the
   joystick. SDL takes one for an open joystick only, so it is opened for
   that. */
static void register_sub(struct sub *s, uint32_t generation)
{
    struct port *port = s->port;
    add_mapping(port, &s->shown);
    SDL_VirtualJoystickDesc desc;
    memset(&desc, 0, sizeof desc);
    desc.version = sizeof desc;
    desc.type = s->shown.type;
    desc.vendor_id = port->vendor;
    desc.product_id = port->product;
    desc.naxes = s->shown.naxes;
    desc.nbuttons = s->shown.nbuttons;
    desc.nhats = s->shown.nhats;
    desc.name = s->shown.name;
    desc.userdata = s;
    desc.Update = update;
    if (port->module->rumble)
        desc.Rumble = rumble;
    if (port->module->effect_max)
        desc.SendEffect = send_effect;
    s->id = SDL_AttachVirtualJoystick(&desc);
    if (!s->id)
        return;
    s->registered = generation;
    if (s->shown.player_index >= 0) {
        SDL_Joystick *joystick = SDL_OpenJoystick(s->id);
        if (joystick) {
            SDL_SetJoystickPlayerIndex(joystick, s->shown.player_index);
            SDL_CloseJoystick(joystick);
        }
    }
}

/* 1473-1503 */
static void check_presence(struct port *port)
{
    for (int i = 0; i < SDL_SERIAL_MAX_SUBDEVICES; i++) {
        struct sub *s = &port->subs[i];
        pthread_mutex_lock(&port->mutex);
        uint32_t generation = s->generation;
        SDL_SerialIdentity identity = s->identity;
        pthread_mutex_unlock(&port->mutex);
        if (s->registered && s->registered != generation)
            unregister_sub(s);
        if (!s->registered && generation) {
            s->shown = identity;
            register_sub(s, generation);
        }
    }
}

static void free_port(struct port *port)
{
    if (port->wake >= 0)
        close(port->wake);
    pthread_mutex_destroy(&port->mutex);
    free(port->state);
    free(port);
}

/* 1127-1184 */
static struct port *start_port(const char *key, const SDL_SerialModule *module, const SDL_SerialAutoRule *rule)
{
    struct port *port = calloc(1, sizeof *port), **tail = &ports;
    if (!port)
        return NULL;
    snprintf(port->key, sizeof port->key, "%s", key);
    port->module = module;
    port->rule = rule;
    if (rule) {
        uint16_t vendor, product;
        port->vendor = rule->vendor_id;
        port->product = rule->product_id;
        if (!port->product && SDL_Serial_ParseUSBIds(key, &vendor, &product))
            port->product = product;
    }
    port->handle = (void *)(intptr_t)-1;
    port->fd = -1;
    port->path = keep_text(port->key);
    port->state = calloc(1, module->state_size);
    port->wake = eventfd(0, EFD_NONBLOCK | EFD_CLOEXEC);
    pthread_mutex_init(&port->mutex, NULL);
    for (int i = 0; i < SDL_SERIAL_MAX_SUBDEVICES; i++)
        port->subs[i].port = port;
    SDL_Serial_ClearOutbox(&port->outbox);
    if (!port->state || port->wake < 0 || !port->path || pthread_create(&port->thread, NULL, port_thread, port) != 0) {
        free_port(port);
        return NULL;
    }
    while (tail[0])
        tail = &tail[0]->next;
    tail[0] = port;
    return port;
}

/* 1186-1210: its joysticks go at once, and its thread is told to end. A look
   frees it after that, so none waits for a port to close. */
static void stop_port(struct port *port)
{
    for (int i = 0; i < SDL_SERIAL_MAX_SUBDEVICES; i++) {
        release(&port->subs[i]);
        unregister_sub(&port->subs[i]);
    }
    port->stopping = true;
    tell(port, TOLD_STOP);
}

static void reap_ports(bool wait)
{
    for (struct port **link = &ports; link[0];) {
        struct port *port = link[0];
        if (!port->stopping || (!wait && !__atomic_load_n(&port->exited, __ATOMIC_ACQUIRE))) {
            link = &port->next;
            continue;
        }
        pthread_join(port->thread, NULL);
        flush_notes(port);
        link[0] = port->next;
        free_port(port);
    }
}

static void log_entry(void *userdata, const char *entry, size_t length, const char *reason)
{
    (void)userdata;
    SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "SDL_JOYSTICK_SERIAL entry \"%.*s\" skipped: %s", (int)length, entry, reason);
}

/* 1248-1257: what a port runs, or NULL for nothing. */
static const SDL_SerialModule *resolve(const SDL_SerialModule *module)
{
    bool off = !__atomic_load_n(&acio, __ATOMIC_RELAXED);
    for (size_t i = 0; module && off && i < COUNT(acio_modules); i++)
        if (acio_modules[i] == module)
            return NULL;
    return module == &SDL_SerialBIO2Module ? __atomic_load_n(&bio2_module, __ATOMIC_RELAXED) : module;
}

/* 1282-1344 */
static void apply_hint(void)
{
    SDL_SerialPortEntry entries[SDL_SERIAL_MAX_PORTS], old[SDL_SERIAL_MAX_PORTS];
    struct port *old_ports[SDL_SERIAL_MAX_PORTS];
    SDL_SerialPortChange old_changes[SDL_SERIAL_MAX_PORTS], changes[SDL_SERIAL_MAX_PORTS];
    int count, kept = 0, running = 0;
    pthread_mutex_lock(&hint_lock);
    count = SDL_Serial_ParseHint(hint_text, modules, (int)COUNT(modules), entries, SDL_SERIAL_MAX_PORTS, log_entry, NULL);
    pthread_mutex_unlock(&hint_lock);
    for (int i = 0; i < count; i++) {
        const SDL_SerialModule *module = resolve(entries[i].module);
        if (!module)
            continue;
        if (kept != i)
            entries[kept] = entries[i];
        entries[kept++].module = module;
    }
    for (struct port *port = ports; port && running < SDL_SERIAL_MAX_PORTS; port = port->next)
        if (!port->rule && !port->stopping) {
            snprintf(old[running].key, sizeof old[running].key, "%s", port->key);
            old[running].module = port->module;
            old_ports[running++] = port;
        }
    SDL_Serial_DiffPorts(old, running, entries, kept, old_changes, changes);
    for (int i = 0; i < running; i++)
        if (old_changes[i] != SDL_SERIAL_PORT_KEEP)
            stop_port(old_ports[i]);
    for (int j = 0; j < kept; j++) {
        bool start = changes[j] == SDL_SERIAL_PORT_START;
        for (int i = 0; !start && i < running; i++)
            start = old_changes[i] == SDL_SERIAL_PORT_RESTART && SDL_Serial_KeysEqual(old[i].key, entries[j].key);
        if (start && !start_port(entries[j].key, entries[j].module, NULL))
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "Serial joystick %s could not start", entries[j].key);
    }
    set_flag(&rescan); /* a port the hint now names leaves the ones found here */
}

/* 1371-1398 */
static bool hint_claims(const struct box_serial_port *listed)
{
    unsigned int number, wanted;
    for (struct port *port = ports; port; port = port->next) {
        if (port->rule || port->stopping)
            continue;
        if (SDL_Serial_IsComKey(port->key, &wanted)
                ? SDL_Serial_IsComKey(listed->com, &number) && number == wanted
                : SDL_Serial_InstanceMatches(port->key, listed->instance))
            return true;
    }
    return false;
}

/* 1403-1443: a port for each device that says what it is, and none for one
   that left. */
static void scan_auto(void)
{
    struct box_serial_port *list = calloc(LISTED, sizeof *list);
    if (!list)
        return;
    for (struct port *port = ports; port; port = port->next)
        port->auto_seen = false;
    uint32_t count = __atomic_load_n(&find_auto, __ATOMIC_RELAXED) ? shim.list(list, LISTED) : 0;
    for (uint32_t i = 0; i < count; i++) {
        const SDL_SerialAutoRule *rule = SDL_Serial_MatchAuto(auto_rules, (int)COUNT(auto_rules), list[i].instance);
        const SDL_SerialModule *module = NULL;
        for (size_t m = 0; rule && m < COUNT(modules); m++)
            if (!strcmp(modules[m]->token, rule->token))
                module = resolve(modules[m]);
        if (!module || hint_claims(&list[i]))
            continue;
        struct port *port = ports;
        while (port && !(port->rule && !port->stopping && SDL_Serial_KeysEqual(port->key, list[i].instance)))
            port = port->next;
        if (port && port->module != module) {
            stop_port(port);
            port = NULL;
        }
        if (!port)
            port = start_port(list[i].instance, module, rule);
        if (port)
            port->auto_seen = true;
    }
    free(list);
    for (struct port *port = ports; port; port = port->next)
        if (port->rule && !port->stopping && !port->auto_seen)
            stop_port(port);
}

/* ---- the hints and the looks ---- */

/* SDL_GetStringBoolean (SDL_hints.c 208-217) */
static bool on(const char *value)
{
    return !value || !value[0] || (strcmp(value, "0") != 0 && strcasecmp(value, "false") != 0);
}

static void ports_hint(void *userdata, const char *name, const char *old_value, const char *value)
{
    (void)userdata;
    (void)name;
    (void)old_value;
    pthread_mutex_lock(&hint_lock);
    free(hint_text);
    hint_text = value ? strdup(value) : NULL;
    pthread_mutex_unlock(&hint_lock);
    set_flag(&hint_changed);
}

static void other_hint(void *userdata, const char *name, const char *old_value, const char *value)
{
    (void)userdata;
    (void)old_value;
    if (!strcmp(name, SDL_HINT_JOYSTICK_SERIAL_AUTO))
        __atomic_store_n(&find_auto, on(value), __ATOMIC_RELAXED);
    else if (!strcmp(name, SDL_HINT_JOYSTICK_KONAMI_ACIO))
        __atomic_store_n(&acio, on(value), __ATOMIC_RELAXED);
    else {
        const SDL_SerialModule *module = value && !strcasecmp(value, "iidx") ? &SDL_SerialBIO2IIDXModule
            : value && !strcasecmp(value, "sdvx")                            ? &SDL_SerialBIO2SDVXModule
                                                                             : &SDL_SerialBIO2Module;
        __atomic_store_n(&bio2_module, module, __ATOMIC_RELAXED);
    }
    set_flag(&hint_changed);
    set_flag(&rescan);
}

static bool find_shim(void)
{
    void *library = open_beside("libwinshim.so");
    if (!library)
        return false;
    shim.list = (uint32_t (*)(struct box_serial_port *, uint32_t))dlsym(library, "BoxSerialPorts");
    shim.open = (void *(*)(const uint16_t *, uint32_t, uint32_t, void *, uint32_t, uint32_t, void *))dlsym(library, "CreateFileW");
    shim.get_state = (int32_t (*)(void *, struct dcb *))dlsym(library, "GetCommState");
    shim.set_state = (int32_t (*)(void *, const struct dcb *))dlsym(library, "SetCommState");
    shim.escape = (int32_t (*)(void *, uint32_t))dlsym(library, "EscapeCommFunction");
    shim.purge = (int32_t (*)(void *, uint32_t))dlsym(library, "PurgeComm");
    shim.close = (int32_t (*)(void *))dlsym(library, "CloseHandle");
    return shim.list && shim.open && shim.get_state && shim.set_state && shim.escape && shim.purge && shim.close;
}

static const char *const other_hints[] = { SDL_HINT_JOYSTICK_SERIAL_AUTO, SDL_HINT_JOYSTICK_KONAMI_ACIO,
                                           SDL_HINT_JOYSTICK_KONAMI_BIO2_MODE };

/* 1595-1609 */
void serial_start(void)
{
    if (!shim.list && !find_shim()) {
        shim.list = NULL;
        SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "Serial joysticks: the box's port calls are missing, so none is read");
        return;
    }
    if (watch < 0) {
        watch = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
        if (watch >= 0)
            inotify_add_watch(watch, DEV_FOLDER, IN_CREATE | IN_DELETE | IN_ATTRIB | IN_MOVED_TO);
    }
    set_flag(&rescan);
    for (size_t i = 0; i < COUNT(other_hints); i++)
        SDL_AddHintCallback(other_hints[i], other_hint, NULL);
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_SERIAL, ports_hint, NULL);
    serial_look();
}

/* A port that came, or whose node udev has just opened to the box, is tried
   at once, as the driver's notification has it (547-566). */
static void look_at_nodes(void)
{
    char events[4096] __attribute__((aligned(__alignof__(struct inotify_event))));
    bool port_node = false;
    ssize_t n;
    while ((n = read(watch, events, sizeof events)) > 0)
        for (char *at = events; at < events + n;) {
            const struct inotify_event *event = (const struct inotify_event *)at;
            if (event->len && (!strncmp(event->name, "ttyACM", 6) || !strncmp(event->name, "ttyUSB", 6)))
                port_node = true;
            at += sizeof *event + event->len;
        }
    if (!port_node)
        return;
    set_flag(&rescan);
    SDL_LockJoysticks();
    for (struct port *port = ports; port; port = port->next)
        tell(port, TOLD_RESCAN);
    SDL_UnlockJoysticks();
}

/* 1611-1641. With nothing new this is one read of the clock, and one of
   the watch every 100 ms. */
void serial_look(void)
{
    if (!shim.list)
        return;
    uint64_t now = now_ns();
    if (watch >= 0 && now >= __atomic_load_n(&watch_at, __ATOMIC_RELAXED)) {
        __atomic_store_n(&watch_at, now + WATCH_EVERY, __ATOMIC_RELAXED);
        look_at_nodes();
    }
    if (!__atomic_load_n(&work, __ATOMIC_ACQUIRE))
        return;
    SDL_LockJoysticks();
    __atomic_store_n(&work, 0, __ATOMIC_RELEASE);
    if (take_flag(&hint_changed))
        apply_hint();
    if (take_flag(&rescan))
        scan_auto();
    for (struct port *port = ports; port; port = port->next) {
        flush_notes(port);
        if (!port->stopping && take_flag(&port->presence))
            check_presence(port);
    }
    reap_ports(false);
    SDL_UnlockJoysticks();
}

/* 1807-1843: every port is told before the first wait, so their closes run
   side by side. */
void serial_stop(void)
{
    if (!shim.list)
        return;
    SDL_RemoveHintCallback(SDL_HINT_JOYSTICK_SERIAL, ports_hint, NULL);
    for (size_t i = 0; i < COUNT(other_hints); i++)
        SDL_RemoveHintCallback(other_hints[i], other_hint, NULL);
    SDL_LockJoysticks();
    for (struct port *port = ports; port; port = port->next)
        if (!port->stopping)
            stop_port(port);
    reap_ports(true);
    SDL_UnlockJoysticks();
    pthread_mutex_lock(&hint_lock);
    free(hint_text);
    hint_text = NULL;
    pthread_mutex_unlock(&hint_lock);
}

static struct sub *find_sub(SDL_JoystickID id)
{
    for (struct port *port = ports; port && id; port = port->next)
        for (int i = 0; i < SDL_SERIAL_MAX_SUBDEVICES; i++)
            if (port->subs[i].registered && port->subs[i].id == id)
                return &port->subs[i];
    return NULL;
}

/* The path of a serial joystick is its port's key, as the driver gives it
   (1452). The caller holds SDL's joystick lock. */
const char *serial_path(SDL_JoystickID id)
{
    struct sub *s = find_sub(id);
    return s ? s->port->path : NULL;
}

/* 1717-1725: the joystick's properties carry the answers an I-Force device
   gave, which its force feedback reads
   (sdlble/haptic/hidapi/serialhaptic.c). */
void serial_opened(SDL_Joystick *joystick)
{
    struct sub *s = find_sub(SDL_GetJoystickID(joystick));
    for (int i = 0; s && i < SDL_SERIAL_MAX_PROPERTIES; i++) {
        const SDL_SerialProperty *property = &s->shown.properties[i];
        if (property->name)
            SDL_SetNumberProperty(SDL_GetJoystickProperties(joystick), property->name, property->value);
    }
}

/* SDL's virtual joystick opens with no ball (SDL_virtualjoystick.c 486-489),
   so a serial joystick's, the WingMan Warrior's dial, is given here. */
EXPORT int SDL_GetNumJoystickBalls(SDL_Joystick *joystick)
{
    static int (*real)(SDL_Joystick *);
    if (!real)
        real = (int (*)(SDL_Joystick *))dlsym(RTLD_NEXT, "SDL_GetNumJoystickBalls");
    SDL_LockJoysticks();
    struct sub *s = joystick ? find_sub(SDL_GetJoystickID(joystick)) : NULL;
    int balls = s ? s->shown.nballs : -1;
    SDL_UnlockJoysticks();
    return balls >= 0 ? balls : real ? real(joystick) : -1;
}

EXPORT bool SDL_GetJoystickBall(SDL_Joystick *joystick, int ball, int *dx, int *dy)
{
    static bool (*real)(SDL_Joystick *, int, int *, int *);
    if (!real)
        real = (bool (*)(SDL_Joystick *, int, int *, int *))dlsym(RTLD_NEXT, "SDL_GetJoystickBall");
    SDL_LockJoysticks();
    struct sub *s = joystick && ball == 0 ? find_sub(SDL_GetJoystickID(joystick)) : NULL;
    bool ours = s && s->shown.nballs > 0;
    if (ours) {
        pthread_mutex_lock(&s->port->mutex);
        if (dx)
            dx[0] = s->ball[0];
        if (dy)
            dy[0] = s->ball[1];
        s->ball[0] = s->ball[1] = 0;
        pthread_mutex_unlock(&s->port->mutex);
    }
    SDL_UnlockJoysticks();
    return ours ? true : real ? real(joystick, ball, dx, dy) : false;
}
