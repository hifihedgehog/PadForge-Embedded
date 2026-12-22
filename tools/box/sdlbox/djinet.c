/* DJI's screen remotes over the network, the DJI RC and the DJI RC 2 on
   firmware that still opens TCP port 40007. On Windows the SDL fork reads
   them with src/joystick/windows/SDL_djitcpjoystick.c (a322fcfced), and
   CMakeLists.txt 2776-2789 builds that driver and its protocol sources for
   Windows alone. This file does the driver's work on the box, around the
   same protocol sources, SDL_dji_tcp_proto.c, SDL_dji_remote_proto.c,
   SDL_dji_duml.c and SDL_serial_proto.c, which make no system call.

   PadForge names the remotes in SDL_JOYSTICK_DJI_REMOTE_TCP_HOSTS, and no
   other address is connected to. Each remote has a thread that owns its
   sockets and runs its session, which decides every connect, send and close.
   The thread hands over presence, controls, battery and lines for the log
   under the remote's own lock. It makes no SDL call and never takes SDL's
   joystick lock, so a caller that holds that lock can wait for it to end. */
#define _GNU_SOURCE
#include "sdlbox.h"

#include <arpa/inet.h>
#include <dlfcn.h>
#include <errno.h>
#include <limits.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/eventfd.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

#include "SDL_dji_tcp_proto.h"

/* The driver's own numbers */
#define LINKS SDL_DJI_TCP_MAX_LINKS
#define READ_SIZE 2048
#define READ_ROUNDS 8   /* reads of one link between two looks at the stop event */
#define MAX_ACTIONS 256 /* a guard on one pass */
#define NOTES 8         /* lines for the log that wait for the joystick thread */
#define NOTE_LENGTH 64

/* SDL_gamepad.h 855 and 1077, SDL_power.h 60 */
typedef struct SDL_Gamepad SDL_Gamepad;
SDL_JoystickID SDL_GetGamepadID(SDL_Gamepad *gamepad);
#define SDL_POWERSTATE_UNKNOWN 0
#define SDL_POWERSTATE_ON_BATTERY 1

struct host
{
    struct pad pad; /* its first member, so a pad's pointer is its host's */
    struct host *next;
    SDL_DJITCPHost address; /* its key is the joystick's path */
    pthread_t thread;
    int stop; /* an eventfd, readable once the thread is to end */

    /* The thread's own */
    SDL_DJITCPState state;
    int sockets[LINKS]; /* -1 while a link has none */
    bool connecting[LINKS];
    bool present;
    uint32_t last_generation;
    int published_battery;
    int logged_error;

    pthread_mutex_t lock;
    /* Under the lock, inside which nothing else is locked or called */
    uint32_t generation; /* counts the remote's comings, 0 while it is away */
    SDL_SerialIdentity identity;
    SDL_SerialControls latest;
    int battery; /* percent, -1 until the remote tells it */
    char notes[NOTES][NOTE_LENGTH];
    int note_count;
    unsigned int notes_dropped;

    /* Under SDL's joystick lock */
    uint32_t registered;   /* the generation SDL has a joystick for, or 0 */
    SDL_Joystick *at_rest; /* the open joystick last given nothing held */
};

/* Under SDL's joystick lock */
static struct host *hosts;

/* The hint's text, which PadForge writes on any thread. Its callback runs
   under SDL's lock on the hints, so it copies the text and sets the flag. */
static pthread_mutex_t hint_lock = PTHREAD_MUTEX_INITIALIZER;
static char *hint;
static int hint_changed;
/* Set by the callback and by the hosts' threads: a look has work. */
static int news;

static uint64_t now_ms(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000 + (uint64_t)t.tv_nsec / 1000000;
}

/* On the host's thread: a line for the log, which the joystick thread
   writes. An application's log callback can take a lock that the caller
   waiting for this thread holds. */
static void note(struct host *h, const char *format, ...) __attribute__((format(printf, 2, 3)));
static void note(struct host *h, const char *format, ...)
{
    pthread_mutex_lock(&h->lock);
    if (h->note_count < NOTES) {
        va_list values;
        va_start(values, format);
        vsnprintf(h->notes[h->note_count++], NOTE_LENGTH, format, values);
        va_end(values);
    } else {
        h->notes_dropped++;
    }
    pthread_mutex_unlock(&h->lock);
    __atomic_store_n(&news, 1, __ATOMIC_RELEASE);
}

/* A failing call is noted once, until the error is another. */
static void note_error(struct host *h, const char *call, int error)
{
    if (h->logged_error == error)
        return;
    h->logged_error = error;
    note(h, "%s failed with error %d", call, error);
}

static void write_notes(struct host *h)
{
    char notes[NOTES][NOTE_LENGTH];
    pthread_mutex_lock(&h->lock);
    int count = h->note_count;
    unsigned int dropped = h->notes_dropped;
    memcpy(notes, h->notes, sizeof notes);
    h->note_count = 0;
    h->notes_dropped = 0;
    pthread_mutex_unlock(&h->lock);
    for (int i = 0; i < count; i++)
        SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "DJI remote %s: %s", h->address.key, notes[i]);
    if (dropped)
        SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "DJI remote %s: %u more lines dropped", h->address.key, dropped);
}

/* The session's snapshots, on the host's thread. PadForge reads a joystick's
   state and no event of it, so the last snapshot before an update is all
   that an update gives. */
static void remote_changed(void *userdata, int sub, const SDL_SerialSnapshot *snapshot)
{
    struct host *h = userdata;
    if (sub != 0 || (!snapshot->present && !h->present))
        return;
    bool turned = snapshot->present != h->present;
    h->present = snapshot->present;
    if (turned && h->present && ++h->last_generation == 0)
        h->last_generation = 1;
    pthread_mutex_lock(&h->lock);
    if (turned) {
        h->generation = h->present ? h->last_generation : 0;
        h->identity = snapshot->identity;
    }
    h->latest = snapshot->controls;
    pthread_mutex_unlock(&h->lock);
    if (turned)
        __atomic_store_n(&news, 1, __ATOMIC_RELEASE);
}

static void close_link(struct host *h, int link)
{
    if (h->sockets[link] >= 0)
        close(h->sockets[link]);
    h->sockets[link] = -1;
    h->connecting[link] = false;
}

static void lose_link(struct host *h, int link)
{
    close_link(h, link);
    SDL_DJITCP_Lost(&h->state, link, now_ms());
}

static void start_connect(struct host *h, int link, uint64_t now)
{
    close_link(h, link);
    int s = socket(AF_INET, SOCK_STREAM | SOCK_NONBLOCK | SOCK_CLOEXEC, IPPROTO_TCP);
    if (s < 0) {
        note_error(h, "socket", errno);
        SDL_DJITCP_Connected(&h->state, link, false, now);
        return;
    }
    h->sockets[link] = s;
    int on = 1;
    setsockopt(s, IPPROTO_TCP, TCP_NODELAY, &on, sizeof on);
    struct sockaddr_in to;
    memset(&to, 0, sizeof to);
    to.sin_family = AF_INET;
    to.sin_port = htons(h->address.port);
    to.sin_addr.s_addr = htonl(h->address.address);
    if (connect(s, (struct sockaddr *)&to, sizeof to) == 0) {
        SDL_DJITCP_Connected(&h->state, link, true, now);
    } else if (errno == EINPROGRESS) {
        h->connecting[link] = true; /* the wait tells the result */
    } else {
        note_error(h, "connect", errno);
        close_link(h, link);
        SDL_DJITCP_Connected(&h->state, link, false, now);
    }
}

/* Takes what arrived. What READ_ROUNDS leaves, and the end of a link its
   peer has closed, make the next wait return at once, with the stop event
   looked at first. */
static void read_link(struct host *h, int link)
{
    uint8_t data[READ_SIZE];
    for (int round = 0; round < READ_ROUNDS; round++) {
        ssize_t n = recv(h->sockets[link], data, sizeof data, 0);
        if (n > 0) {
            SDL_DJITCP_Received(&h->state, link, data, (size_t)n, now_ms());
            continue;
        }
        if (n < 0 && (errno == EAGAIN || errno == EWOULDBLOCK || errno == EINTR))
            return;
        if (n < 0)
            note_error(h, "recv", errno);
        lose_link(h, link);
        return;
    }
}

/* What the wait reported for a link: the end of its connect, or data, a
   close or an error, which a read tells apart. */
static void serve_link(struct host *h, int link)
{
    if (!h->connecting[link]) {
        read_link(h, link);
        return;
    }
    int error = 0;
    socklen_t size = sizeof error;
    if (getsockopt(h->sockets[link], SOL_SOCKET, SO_ERROR, &error, &size) < 0)
        error = errno;
    h->connecting[link] = false;
    if (error) {
        note_error(h, "connect", error);
        close_link(h, link);
    }
    SDL_DJITCP_Connected(&h->state, link, !error, now_ms());
}

/* Runs the session's actions, which can queue more. */
static void run_actions(struct host *h)
{
    SDL_DJITCPAction action;
    for (int i = 0; i < MAX_ACTIONS && SDL_DJITCP_NextAction(&h->state, &action); i++) {
        if (action.link < 0 || action.link >= LINKS)
            continue;
        if (action.kind == SDL_DJI_TCP_CONNECT) {
            start_connect(h, action.link, now_ms());
        } else if (action.kind == SDL_DJI_TCP_CLOSE) {
            close_link(h, action.link);
        } else if (action.kind == SDL_DJI_TCP_SEND && h->sockets[action.link] >= 0) {
            /* A send that fails, would block or takes fewer bytes ends the
               link. A short count sets no error, so the count is noted. */
            ssize_t sent = send(h->sockets[action.link], action.data, action.length, MSG_NOSIGNAL);
            if (sent == (ssize_t)action.length)
                continue;
            if (sent < 0)
                note_error(h, "send", errno);
            else
                note(h, "send took %d of %d bytes", (int)sent, (int)action.length);
            lose_link(h, action.link);
        }
    }
}

static void *run_host(void *data)
{
    struct host *h = data;
    SDL_SerialSink sink = { h, remote_changed, NULL };
    SDL_DJITCP_Init(&h->state, &sink, now_ms());
    for (;;) {
        struct pollfd wait[1 + LINKS];
        int links[1 + LINKS], count = 1, timeout = -1;
        uint64_t deadline;
        if (SDL_DJITCP_GetDeadline(&h->state, &deadline) && now_ms() >= deadline)
            SDL_DJITCP_Tick(&h->state, now_ms());
        run_actions(h);
        if (h->state.battery != h->published_battery) {
            h->published_battery = h->state.battery;
            pthread_mutex_lock(&h->lock);
            h->battery = h->published_battery;
            pthread_mutex_unlock(&h->lock);
        }
        if (SDL_DJITCP_GetDeadline(&h->state, &deadline)) {
            uint64_t now = now_ms();
            timeout = deadline <= now ? 0 : deadline - now > INT_MAX ? INT_MAX : (int)(deadline - now);
        }
        wait[0].fd = h->stop;
        wait[0].events = POLLIN;
        for (int i = 0; i < LINKS; i++)
            if (h->sockets[i] >= 0) {
                wait[count].fd = h->sockets[i];
                wait[count].events = h->connecting[i] ? POLLOUT : POLLIN;
                links[count++] = i;
            }
        int ready = poll(wait, (nfds_t)count, timeout);
        if (ready < 0 && errno != EINTR) {
            note_error(h, "poll", errno);
            usleep(100 * 1000);
        }
        if (ready <= 0)
            continue;
        if (wait[0].revents)
            break;
        for (int i = 1; i < count; i++)
            if (wait[i].revents)
                serve_link(h, links[i]);
    }
    for (int i = 0; i < LINKS; i++)
        close_link(h, i);
    return NULL;
}

/* The mapping the session names for the joystick, as the driver's
   GetGamepadMapping answers it. SDL asks as the joystick is added
   (SDL_gamepad.c 3625-3652), so the row goes in first. A remote has no IDs,
   and the GUID SDL gives a virtual joystick without them holds the first
   nine characters of its name (SDL_joystick.c 4068-4110). A row SDL already
   holds for that GUID stays: it is one the user made in PadForge. */
static void add_mapping(const SDL_SerialIdentity *identity)
{
    static const char *const fields[] = { "a", "b", "x", "y", "back", "guide", "start", "leftstick", "rightstick",
                                          "leftshoulder", "rightshoulder", "dpup", "dpdown", "dpleft", "dpright",
                                          "misc1", "leftx", "lefty", "rightx", "righty", "lefttrigger",
                                          "righttrigger" };
    static const char *const inputs[] = {
        [SDL_SERIAL_MAP_BUTTON] = "b",
        [SDL_SERIAL_MAP_AXIS] = "a",
        [SDL_SERIAL_MAP_HAT] = "h",
        [SDL_SERIAL_MAP_AXIS_POSITIVE] = "+a",
        [SDL_SERIAL_MAP_AXIS_NEGATIVE] = "-a",
    };
    _Static_assert(sizeof(SDL_SerialGamepadMap) == sizeof fields / sizeof *fields * sizeof(SDL_SerialMapInput),
                   "one name for each input of SDL_SerialGamepadMap, in its order");
    if (!identity->has_mapping)
        return;
    uint16_t crc = SDL_crc16(0, identity->name, strlen(identity->name));
    SDL_GUID guid = { { 0xFF, 0x00, (uint8_t)crc, (uint8_t)(crc >> 8) } };
    strncpy((char *)guid.data + 4, identity->name, 9);
    guid.data[14] = 'v';
    guid.data[15] = identity->type;
    char *known = SDL_GetGamepadMappingForGUID(guid);
    if (known) {
        SDL_free(known);
        return;
    }
    /* With the checksum 0 the row fits the GUID. */
    guid.data[2] = guid.data[3] = 0;
    char row[512];
    int size = 0;
    for (int i = 0; i < 16; i++)
        size += snprintf(row + size, sizeof row - (size_t)size, "%02x", guid.data[i]);
    size += snprintf(row + size, sizeof row - (size_t)size, ",*,");
    const SDL_SerialMapInput *input = (const SDL_SerialMapInput *)&identity->mapping;
    for (size_t i = 0; i < sizeof fields / sizeof *fields; i++, input++) {
        if (input->kind == SDL_SERIAL_MAP_NONE || input->kind >= sizeof inputs / sizeof *inputs)
            continue;
        bool hat = input->kind == SDL_SERIAL_MAP_HAT;
        size += snprintf(row + size, sizeof row - (size_t)size, "%s:%s%d", fields[i], inputs[input->kind],
                         hat ? input->target >> 4 : input->target);
        size += snprintf(row + size, sizeof row - (size_t)size, hat ? ".%d," : ",", input->target & 15);
    }
    SDL_AddGamepadMapping(row);
}

/* Gives SDL the remote's controls. While something is held it does so at
   each update, so a joystick PadForge closes and opens again shows it. */
static void give_controls(struct pad *pad, SDL_Joystick *joystick)
{
    struct host *h = (struct host *)pad;
    pthread_mutex_lock(&h->lock);
    bool here = h->generation == h->registered;
    SDL_SerialControls c = h->latest;
    pthread_mutex_unlock(&h->lock);
    if (!here)
        return;
    bool held = false;
    for (int i = 0; i < pad->axes; i++)
        held |= c.axes[i] != 0;
    for (int i = 0; i < pad->buttons; i++)
        held |= SDL_Serial_GetButton(&c, i);
    if (!held && h->at_rest == joystick)
        return;
    h->at_rest = held ? NULL : joystick;
    for (int i = 0; i < pad->axes; i++)
        SDL_SetJoystickVirtualAxis(joystick, i, c.axes[i]);
    for (int i = 0; i < pad->buttons; i++)
        SDL_SetJoystickVirtualButton(joystick, i, SDL_Serial_GetButton(&c, i));
}

/* A new joystick for each coming of the remote. The driver passes over one
   that SDL's device lists leave out. SDL exports no check for them, and
   PadForge writes no such list. */
static void check_presence(struct host *h)
{
    pthread_mutex_lock(&h->lock);
    uint32_t generation = h->generation;
    SDL_SerialIdentity identity = h->identity;
    pthread_mutex_unlock(&h->lock);
    if (h->registered == generation)
        return;
    pad_detach(&h->pad);
    h->registered = 0;
    if (!generation)
        return;
    memset(&h->pad, 0, sizeof h->pad);
    h->at_rest = NULL;
    snprintf(h->pad.name, sizeof h->pad.name, "%s", identity.name);
    h->pad.path = keep_text(h->address.key);
    h->pad.type = identity.type;
    h->pad.axes = identity.naxes;
    h->pad.buttons = identity.nbuttons;
    h->pad.update = give_controls;
    add_mapping(&identity);
    if (pad_attach(&h->pad))
        h->registered = generation;
}

static void free_host(struct host *h)
{
    if (h->stop >= 0)
        close(h->stop);
    pthread_mutex_destroy(&h->lock);
    free(h);
}

static bool start_host(const SDL_DJITCPHost *address)
{
    struct host *h = calloc(1, sizeof *h);
    if (!h)
        return false;
    h->address = *address;
    h->battery = h->published_battery = -1;
    for (int i = 0; i < LINKS; i++)
        h->sockets[i] = -1;
    pthread_mutex_init(&h->lock, NULL);
    h->stop = eventfd(0, EFD_NONBLOCK | EFD_CLOEXEC);
    /* The program's signals stay with its own threads. */
    sigset_t all, before;
    sigfillset(&all);
    pthread_sigmask(SIG_SETMASK, &all, &before);
    bool started = h->stop >= 0 && !pthread_create(&h->thread, NULL, run_host, h);
    pthread_sigmask(SIG_SETMASK, &before, NULL);
    if (!started) {
        free_host(h);
        return false;
    }
    pthread_setname_np(h->thread, "SDLDJITCP");
    h->next = hosts;
    hosts = h;
    return true;
}

/* Every wait of the thread watches the stop event and no socket of it
   blocks, so it ends at once, a connect under way or not. */
static void stop_host(struct host *h)
{
    pad_detach(&h->pad);
    eventfd_write(h->stop, 1);
    pthread_join(h->thread, NULL);
    write_notes(h);
    if (h->state.dropped_actions)
        SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "DJI remote %s: %u actions dropped with the action queue full",
                     h->address.key, (unsigned int)h->state.dropped_actions);
    for (struct host **p = &hosts; *p; p = &(*p)->next)
        if (*p == h) {
            (*p) = h->next;
            break;
        }
    free_host(h);
}

static void entry_skipped(void *userdata, const char *entry, size_t length, const char *reason)
{
    (void)userdata;
    SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "SDL_JOYSTICK_DJI_REMOTE_TCP_HOSTS entry \"%.*s\" skipped: %s", (int)length,
                entry, reason);
}

/* A remote that stays in the hint keeps its links and its joystick. */
static void apply_hint(void)
{
    SDL_DJITCPHost named[SDL_DJI_TCP_MAX_HOSTS];
    bool running[SDL_DJI_TCP_MAX_HOSTS] = { false };
    pthread_mutex_lock(&hint_lock);
    char *text = hint ? strdup(hint) : NULL;
    pthread_mutex_unlock(&hint_lock);
    int count = SDL_DJITCP_ParseHosts(text, named, SDL_DJI_TCP_MAX_HOSTS, entry_skipped, NULL);
    free(text);
    for (struct host *h = hosts, *next; h; h = next) {
        next = h->next;
        int i = 0;
        while (i < count && strcmp(h->address.key, named[i].key))
            i++;
        if (i < count)
            running[i] = true;
        else
            stop_host(h);
    }
    for (int i = 0; i < count; i++)
        if (!running[i] && !start_host(&named[i]))
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "DJI remote %s could not start", named[i].key);
}

static void hint_written(void *userdata, const char *name, const char *old_value, const char *new_value)
{
    (void)userdata;
    (void)name;
    (void)old_value;
    pthread_mutex_lock(&hint_lock);
    free(hint);
    hint = new_value ? strdup(new_value) : NULL;
    pthread_mutex_unlock(&hint_lock);
    __atomic_store_n(&hint_changed, 1, __ATOMIC_RELEASE);
    __atomic_store_n(&news, 1, __ATOMIC_RELEASE);
}

/* The callback runs once as it is added, so the first look starts the
   remotes the hint names now. SDL_Quit drops the callback. */
void djinet_start(void)
{
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_DJI_REMOTE_TCP_HOSTS, hint_written, NULL);
    djinet_look();
}

/* With nothing new this is one read of a flag. */
void djinet_look(void)
{
    if (!__atomic_load_n(&news, __ATOMIC_ACQUIRE))
        return;
    SDL_LockJoysticks();
    __atomic_store_n(&news, 0, __ATOMIC_SEQ_CST);
    if (__atomic_exchange_n(&hint_changed, 0, __ATOMIC_ACQ_REL))
        apply_hint();
    for (struct host *h = hosts; h; h = h->next) {
        check_presence(h);
        write_notes(h);
    }
    SDL_UnlockJoysticks();
}

void djinet_stop(void)
{
    SDL_LockJoysticks();
    while (hosts)
        stop_host(hosts);
    __atomic_store_n(&news, 0, __ATOMIC_RELEASE);
    SDL_UnlockJoysticks();
}

/* SDL has no battery for a virtual joystick, so a remote's is answered here
   as the driver gives it: on battery, with the percent the remote told.
   Until it tells one, and for every other gamepad, the answer is SDL's. */
EXPORT int SDL_GetGamepadPowerInfo(SDL_Gamepad *gamepad, int *percent)
{
    static int (*real)(SDL_Gamepad *, int *);
    int battery = -1;
    SDL_LockJoysticks();
    SDL_JoystickID id = hosts && gamepad ? SDL_GetGamepadID(gamepad) : 0;
    for (struct host *h = hosts; h && id; h = h->next)
        if (h->pad.id == id) {
            pthread_mutex_lock(&h->lock);
            battery = h->battery;
            pthread_mutex_unlock(&h->lock);
            break;
        }
    SDL_UnlockJoysticks();
    if (battery >= 0) {
        if (percent)
            (*percent) = battery;
        return SDL_POWERSTATE_ON_BATTERY;
    }
    if (!real) {
        void *sdl = dlopen("libSDL3.so.0", RTLD_NOW | RTLD_NOLOAD);
        real = sdl ? dlsym(sdl, "SDL_GetGamepadPowerInfo") : NULL;
    }
    if (real)
        return real(gamepad, percent);
    if (percent)
        (*percent) = -1;
    return SDL_POWERSTATE_UNKNOWN;
}
