/* Runs the box's search for Bluetooth LE controllers (box/sdlble/bus.c)
   against a made-up BlueZ, and checks how often it starts and stops and how
   much of the radio's time it takes. The bus calls of libsystemd that bus.c
   uses are answered here: one adapter, whose Discovering property follows
   StartDiscovery and StopDiscovery.

   Each StopDiscovery has BlueZ tell everybody on the bus that every device it
   heard lost its signal strength, so the search may not stop often. Wi-Fi
   shares the radio's antenna, so the search may not take more of it than the
   Wi-Fi speeds in box-install/padforge-embedded-bluez.conf were measured
   with.

   Time runs fast: SCALE of its milliseconds pass in one real one.

   readers-check.sh builds and runs it. Its arguments are a seed, which
   changes nothing, and the path of padforge-embedded-bluez.conf. */
#define _GNU_SOURCE
#include "ble.h"

#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

#include "joystick/ble/SDL_ble_devices.h"
#include "joystick/windows/SDL_ble_gatt.h"

#define SCALE 50
#define RADIO_SHARE 14.1   /* percent of its time, as the Wi-Fi was measured with */

static int failed;
static void check(bool ok, const char *what)
{
    if (!ok) {
        failed++;
        fprintf(stderr, "FAILED: %s\n", what);
    }
}

/* ---- the clock, faster ---- */

Uint64 ble_ticks(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return ((Uint64)t.tv_sec * 1000000 + (Uint64)t.tv_nsec / 1000) * SCALE / 1000;
}

void SDL_Delay(Uint32 ms) { usleep(ms * 1000 / SCALE + 1); }

int __real_poll(struct pollfd *p, nfds_t n, int ms);
int __wrap_poll(struct pollfd *p, nfds_t n, int ms) { return __real_poll(p, n, ms < 0 ? ms : ms / SCALE + 1); }

/* ---- what gatt.c and the fork's table of controllers give ---- */

bool ble_linked(Uint64 address) { (void)address; return false; }
const SDL_BLEFamily *const SDL_BLE_Families[SDL_BLE_FAMILY_COUNT];
int SDL_BLE_Match(const SDL_BLEFamily *const *families, int count, const bool *enabled, const SDL_BLEAdvertisement *heard, Uint8 *variant)
{
    (void)families, (void)count, (void)enabled, (void)heard, (void)variant;
    return -1;
}

/* ---- BlueZ ---- */

/* A message as the list of its parts. A container is its letter and what it
   holds, then those parts, then an END. */
struct part { char type; const char *text; int value; };
#define END { '.', NULL, 0 }
struct message { const char *path; const struct part *part; };
typedef struct { const char *name, *message; int need_free; } bus_error;
typedef int (*handler)(struct message *message, void *userdata, bus_error *error);

#define ADAPTER "org.bluez.Adapter1"
static const struct part objects[] = {
    { 'a', "{oa{sa{sv}}}", 0 }, { 'e', "oa{sa{sv}}", 0 }, { 'o', "/org/bluez/hci0", 0 },
    { 'a', "{sa{sv}}", 0 }, { 'e', "sa{sv}", 0 }, { 's', ADAPTER, 0 }, { 'a', "{sv}", 0 },
    { 'e', "sv", 0 }, { 's', "Address", 0 }, { 'v', "s", 0 }, { 's', "AA:BB:CC:DD:EE:FF", 0 }, END, END,
    { 'e', "sv", 0 }, { 's', "Powered", 0 }, { 'v', "b", 0 }, { 'b', NULL, 1 }, END, END,
    { 'e', "sv", 0 }, { 's', "Discovering", 0 }, { 'v', "b", 0 }, { 'b', NULL, 0 }, END, END,
    END, END, END, END, END, END };
#define DISCOVERING(on) { { 's', ADAPTER, 0 }, { 'a', "{sv}", 0 }, { 'e', "sv", 0 }, { 's', "Discovering", 0 }, \
                          { 'v', "b", 0 }, { 'b', NULL, on }, END, END, END, { 'a', "s", 0 }, END, END }
static const struct part discovering[2][12] = { DISCOVERING(0), DISCOVERING(1) };

static handler changed;
static int signals[2];             /* one byte for each change of Discovering not yet handed on */
static int starts, stops, on;
static Uint64 heard_since, heard, stopped_at, longest_pause;   /* the bus thread's */

static int read_int(const int *value) { return __atomic_load_n(value, __ATOMIC_SEQ_CST); }

static void tell(int now)
{
    char byte = (char)now;
    __atomic_store_n(&on, now, __ATOMIC_SEQ_CST);
    if (write(signals[1], &byte, 1) != 1)
        abort();
}

int sd_bus_open_system(void **bus) { *bus = signals; return 0; }
void *sd_bus_close_unref(void *bus) { (void)bus; return NULL; }
int sd_bus_get_fd(void *bus) { (void)bus; return signals[0]; }
int sd_bus_get_events(void *bus) { (void)bus; return POLLIN; }
int sd_bus_get_timeout(void *bus, uint64_t *due) { (void)bus; *due = UINT64_MAX; return 1; }
int sd_bus_wait(void *bus, uint64_t due) { (void)bus, (void)due; return 0; }
int sd_bus_set_method_call_timeout(void *bus, uint64_t due) { (void)bus, (void)due; return 0; }

int sd_bus_process(void *bus, void **message)
{
    struct pollfd p = { signals[0], POLLIN, 0 };
    char byte;
    (void)bus, (void)message;
    if (__real_poll(&p, 1, 0) != 1 || read(signals[0], &byte, 1) != 1)
        return 0;
    struct message m = { "/org/bluez/hci0", discovering[byte != 0] };
    changed(&m, NULL, NULL);
    return 1;
}

int sd_bus_call_method(void *bus, const char *to, const char *path, const char *interface, const char *member, bus_error *error,
                       struct message **reply, const char *types, ...)
{
    const Uint64 now = ble_ticks();
    (void)bus, (void)to, (void)interface, (void)types, (void)error;
    if (!strcmp(member, "GetManagedObjects")) {
        *reply = malloc(sizeof **reply);
        **reply = (struct message){ path, objects };
    } else if (!strcmp(member, "StartDiscovery") && !read_int(&on)) {
        __atomic_add_fetch(&starts, 1, __ATOMIC_SEQ_CST);
        heard_since = now;
        if (stopped_at && now - stopped_at > longest_pause)
            longest_pause = now - stopped_at;
        tell(1);
    } else if (!strcmp(member, "StopDiscovery") && read_int(&on)) {
        __atomic_add_fetch(&stops, 1, __ATOMIC_SEQ_CST);
        heard += now - heard_since;
        stopped_at = now;
        tell(0);
    }
    return 0;
}

int sd_bus_call_method_async(void *bus, void **slot, const char *to, const char *path, const char *interface, const char *member,
                             handler callback, void *userdata, const char *types, ...)
{
    (void)bus, (void)slot, (void)to, (void)path, (void)interface, (void)member, (void)callback, (void)userdata, (void)types;
    return -1;
}

int sd_bus_match_signal(void *bus, void **slot, const char *from, const char *path, const char *interface, const char *member,
                        handler callback, void *userdata)
{
    (void)bus, (void)slot, (void)from, (void)path, (void)interface, (void)userdata;
    if (!strcmp(member, "PropertiesChanged"))
        changed = callback;
    return 0;
}

int sd_bus_add_match(void *bus, void **slot, const char *match, handler callback, void *userdata)
{
    (void)bus, (void)slot, (void)match, (void)callback, (void)userdata;
    return 0;
}

const char *sd_bus_message_get_path(struct message *m) { return m->path; }
const bus_error *sd_bus_message_get_error(struct message *m) { (void)m; return NULL; }
struct message *sd_bus_message_unref(struct message *m) { free(m); return NULL; }
void sd_bus_error_free(bus_error *error) { (void)error; }

static bool opens(char type) { return type == 'a' || type == 'e' || type == 'v'; }

int sd_bus_message_exit_container(struct message *m)
{
    for (int depth = 1; depth; m->part++)
        depth += opens(m->part->type) ? 1 : m->part->type == '.' ? -1 : 0;
    return 1;
}

int sd_bus_message_enter_container(struct message *m, char type, const char *contents)
{
    if (m->part->type != type || strcmp(m->part->text, contents))
        return 0;
    m->part++;
    return 1;
}

int sd_bus_message_peek_type(struct message *m, char *type, const char **contents)
{
    *type = m->part->type;
    *contents = opens(*type) ? m->part->text : NULL;
    return *type != '.';
}

int sd_bus_message_read_basic(struct message *m, char type, void *value)
{
    if (m->part->type != type)
        return 0;
    if (type == 'b')
        *(int *)value = m->part->value;
    else
        *(const char **)value = m->part->text;
    m->part++;
    return 1;
}

int sd_bus_message_read_array(struct message *m, char type, const void **bytes, size_t *length)
{
    (void)m, (void)type, (void)bytes, (void)length;
    return -1;
}

int sd_bus_message_skip(struct message *m, const char *types)
{
    (void)types;
    if (opens(m->part++->type))
        sd_bus_message_exit_container(m);
    return 1;
}

/* ---- the checks ---- */

static void SDLCALL hear(const SDL_BLEAdvertisement *advertisement, void *userdata) { (void)advertisement, (void)userdata; }

static bool until(int state, int ms)
{
    const Uint64 end = ble_ticks() + ms;
    while (read_int(&on) != state && ble_ticks() < end)
        usleep(200);
    return read_int(&on) == state;
}

static double setting(const char *path, const char *name)
{
    char line[256];
    double value = 0;
    FILE *in = fopen(path, "r");
    while (in && fgets(line, sizeof line, in))
        if (!strncmp(line, name, strlen(name)) && line[strlen(name)] == '=')
            value = atof(line + strlen(name) + 1);
    if (in)
        fclose(in);
    return value;
}

int main(int argc, char **argv)
{
    const char *settings = argc > 2 ? argv[2] : "";
    const double window = setting(settings, "ScanWindowDiscovery"), interval = setting(settings, "ScanIntervalDiscovery");
    check(window > 0 && interval > 0, "the settings name the search's window and interval");
    if (pipe(signals))
        return 2;

    SDL_BLEGATT_AddListener(hear, NULL, NULL, 0);
    check(until(1, 1000), "the search starts with the first listener");
    const Uint64 began = ble_ticks();
    while (read_int(&stops) < 10 && ble_ticks() - began < 320000)
        SDL_Delay(100);
    /* The pause that follows belongs to the last search */
    until(1, 3000);
    const double minutes = (double)(ble_ticks() - began) / 60000;
    const double searches = read_int(&starts) - 1, share = (double)heard / 60000 / minutes * 100;
    printf("%.1f starts and %.1f stops a minute, %.1f percent of the time searching, %.1f of the radio's, longest pause %d ms\n",
           searches / minutes, read_int(&stops) / minutes, share, share * window / interval, (int)longest_pause);
    check(searches / minutes < 2.5 && read_int(&stops) / minutes < 2.5, "the search starts and stops about twice a minute");
    check(share * window / interval < RADIO_SHARE + 0.3, "it leaves Wi-Fi as much of the radio as was measured");
    check(longest_pause < 1500, "it rests a second");

    tell(0);
    check(until(1, 2500), "a search that BlueZ ended starts again");
    ble_bus_quiet(true);
    check(until(0, 1000), "no search while a link is made");
    SDL_Delay(5000);
    check(!read_int(&on), "nor later on");
    ble_bus_quiet(false);
    check(until(1, 1500), "and again after it");
    fflush(stdout);
    _exit(failed != 0);
}
