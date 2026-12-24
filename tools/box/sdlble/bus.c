/* What the reader needs of BlueZ, over its D-Bus interface: which Bluetooth
   LE devices advertise, their address types and bonds, pairing and the end of
   a link BlueZ holds. org.bluez.Adapter1 and org.bluez.Device1 are described
   in BlueZ's doc/org.bluez.Adapter.rst and doc/org.bluez.Device.rst.

   One thread owns the connection that listens. It starts with the first
   listener and runs for the program's life. The advertisement listeners run
   on it with no lock held, as they run on a Windows thread there, so a
   listener may wait for the joystick lock. For that reason nothing here that
   the drivers call under that lock waits for the thread. Pairing and
   disconnecting run on the caller's own connection.

   libsystemd's bus calls are declared here, since the image carries the
   library and no headers. */
#define _GNU_SOURCE
#include "ble.h"

#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <stdio.h>
#include <time.h>
#include <unistd.h>

#include "joystick/ble/SDL_ble_devices.h"
#include "joystick/windows/SDL_ble_gatt.h"

typedef struct sd_bus sd_bus;
typedef struct sd_bus_slot sd_bus_slot;
typedef struct sd_bus_message sd_bus_message;
typedef struct {
    const char *name;
    const char *message;
    int need_free;
} sd_bus_error;
typedef int (*handler)(sd_bus_message *message, void *userdata, sd_bus_error *error);

extern int sd_bus_open_system(sd_bus **bus);
extern sd_bus *sd_bus_close_unref(sd_bus *bus);
extern int sd_bus_get_fd(sd_bus *bus);
extern int sd_bus_get_events(sd_bus *bus);
extern int sd_bus_get_timeout(sd_bus *bus, uint64_t *microseconds);
extern int sd_bus_process(sd_bus *bus, sd_bus_message **message);
extern int sd_bus_wait(sd_bus *bus, uint64_t microseconds);
extern int sd_bus_set_method_call_timeout(sd_bus *bus, uint64_t microseconds);
extern int sd_bus_call_method(sd_bus *bus, const char *destination, const char *path, const char *interface,
                              const char *member, sd_bus_error *error, sd_bus_message **reply, const char *types, ...);
extern int sd_bus_call_method_async(sd_bus *bus, sd_bus_slot **slot, const char *destination, const char *path,
                                    const char *interface, const char *member, handler callback, void *userdata,
                                    const char *types, ...);
extern int sd_bus_match_signal(sd_bus *bus, sd_bus_slot **slot, const char *sender, const char *path,
                               const char *interface, const char *member, handler callback, void *userdata);
extern int sd_bus_add_match(sd_bus *bus, sd_bus_slot **slot, const char *match, handler callback, void *userdata);
extern const char *sd_bus_message_get_path(sd_bus_message *message);
extern const sd_bus_error *sd_bus_message_get_error(sd_bus_message *message);
extern int sd_bus_message_enter_container(sd_bus_message *message, char type, const char *contents);
extern int sd_bus_message_exit_container(sd_bus_message *message);
extern int sd_bus_message_peek_type(sd_bus_message *message, char *type, const char **contents);
extern int sd_bus_message_read_basic(sd_bus_message *message, char type, void *value);
extern int sd_bus_message_read_array(sd_bus_message *message, char type, const void **bytes, size_t *length);
extern int sd_bus_message_skip(sd_bus_message *message, const char *types);
extern sd_bus_message *sd_bus_message_unref(sd_bus_message *message);
extern void sd_bus_error_free(sd_bus_error *error);

#define BLUEZ "org.bluez"
#define ADAPTER "org.bluez.Adapter1"
#define DEVICE "org.bluez.Device1"
#define OBJECTS "org.freedesktop.DBus.ObjectManager"
#define PROPERTIES "org.freedesktop.DBus.Properties"

#define RETRY_MS 2000        /* a bus or a search that failed is tried again */
#define CALL_MS 5000
/* The search runs in turns. Each end of one has BlueZ tell everybody on the
   bus that every device it heard lost its signal strength, so the turns are
   long. The rest between them lets the search start again if BlueZ lost it.
   How much of the radio a search takes is bluetoothd's own setting, which was
   chosen for these turns (box-install/padforge-embedded-bluez.conf). */
#define SEARCH_MS 30000
#define REST_MS 1000

struct adapter {
    struct adapter *next;
    char *path;
    Uint64 address;
    bool powered;
    bool searching;          /* its Discovering property */
};

struct device {
    struct device *next;
    char *path;
    struct ble_peer peer;
    bool near;               /* BlueZ hears it now */
    SDL_BLEAdvertisement heard;
};

struct listener {
    SDL_BLEGATT_Listener call;
    void *userdata;
};

static SDL_Mutex *lock;           /* the lists and the wishes below */
static struct adapter *adapters;
static struct device *devices;
static struct listener listeners[4];
static int nlisteners;
static int quiet;                 /* links being made */
static bool wake_connected;       /* hand on the devices BlueZ holds connected */

static SDL_Thread *thread;
static int wake_pipe[2] = { -1, -1 };

/* The thread's own */
static sd_bus *bus;
static char *searching;           /* the adapter whose search runs for the reader */
static Uint64 turn;               /* when that search ends, or the next one may start */

static void wake(void)
{
    char byte = 0;
    if (wake_pipe[1] >= 0 && write(wake_pipe[1], &byte, 1) < 0) {
        /* A full pipe wakes the thread all the same */
    }
}

/* --- BlueZ's objects --- */

static Uint64 read_address(const char *text)
{
    unsigned int byte[6];
    Uint64 address = 0;
    if (sscanf(text, "%2x:%2x:%2x:%2x:%2x:%2x", &byte[0], &byte[1], &byte[2], &byte[3], &byte[4], &byte[5]) != 6)
        return 0;
    for (int i = 0; i < 6; i++)
        address = address << 8 | byte[i];
    return address;
}

/* The UUID in written order, as SDL_BLEUUID holds it */
static bool read_uuid(const char *text, SDL_BLEUUID *uuid)
{
    int length = 0;
    for (; *text && length < 16; text += 2) {
        unsigned int byte;
        if (*text == '-')
            text++;
        if (sscanf(text, "%2x", &byte) != 1)
            return false;
        uuid->bytes[length++] = (uint8_t)byte;
    }
    return length == 16 && !*text;
}

static struct adapter *adapter_at(const char *path)
{
    struct adapter *adapter = adapters;
    while (adapter && SDL_strcmp(adapter->path, path) != 0)
        adapter = adapter->next;
    return adapter;
}

static struct device *device_at(const char *path)
{
    struct device *device = devices;
    while (device && SDL_strcmp(device->path, path) != 0)
        device = device->next;
    return device;
}

/* The adapter a device's path lies under */
static struct adapter *adapter_of(const struct device *device)
{
    for (struct adapter *adapter = adapters; adapter; adapter = adapter->next) {
        size_t length = SDL_strlen(adapter->path);
        if (SDL_strncmp(device->path, adapter->path, length) == 0 && device->path[length] == '/')
            return adapter;
    }
    return NULL;
}

static struct adapter *powered_adapter(void)
{
    struct adapter *adapter = adapters;
    while (adapter && !adapter->powered)
        adapter = adapter->next;
    return adapter;
}

/* Reads one a{qv} of byte arrays, the manufacturer data */
static void read_manufacturer(sd_bus_message *m, SDL_BLEAdvertisement *heard)
{
    heard->nmanufacturer = 0;
    if (sd_bus_message_enter_container(m, 'a', "{qv}") <= 0)
        return;
    while (sd_bus_message_enter_container(m, 'e', "qv") > 0) {
        uint16_t company = 0;
        const void *bytes = NULL;
        size_t length = 0;
        sd_bus_message_read_basic(m, 'q', &company);
        if (sd_bus_message_enter_container(m, 'v', "ay") > 0) {
            sd_bus_message_read_array(m, 'y', &bytes, &length);
            sd_bus_message_exit_container(m);
        } else {
            sd_bus_message_skip(m, "v");
        }
        if (heard->nmanufacturer < (int)SDL_arraysize(heard->manufacturer)) {
            SDL_BLEManufacturerData *data = &heard->manufacturer[heard->nmanufacturer++];
            data->company = company;
            data->length = (uint8_t)SDL_min(length, sizeof(data->data));
            if (data->length)
                SDL_memcpy(data->data, bytes, data->length);
        }
        sd_bus_message_exit_container(m);
    }
    sd_bus_message_exit_container(m);
}

static void read_uuids(sd_bus_message *m, SDL_BLEAdvertisement *heard)
{
    const char *text;
    heard->nservices = 0;
    if (sd_bus_message_enter_container(m, 'a', "s") <= 0)
        return;
    while (sd_bus_message_read_basic(m, 's', &text) > 0) {
        if (heard->nservices < (int)SDL_arraysize(heard->services) && read_uuid(text, &heard->services[heard->nservices]))
            heard->nservices++;
    }
    sd_bus_message_exit_container(m);
}

/* Reads a device's a{sv}. True when a packet brought it: BlueZ sets RSSI from
   every packet it hears and drops it as a search ends, so a device it only
   remembers has none. */
static bool read_device(sd_bus_message *m, struct device *device, bool whole)
{
    bool strength = false, data = false, about = false;
    const char *name;
    if (sd_bus_message_enter_container(m, 'a', "{sv}") <= 0)
        return false;
    while (sd_bus_message_enter_container(m, 'e', "sv") > 0) {
        const char *contents = "", *text = NULL;
        char type;
        int flag = 0;
        if (sd_bus_message_read_basic(m, 's', &name) <= 0 || sd_bus_message_peek_type(m, &type, &contents) <= 0)
            break;
        sd_bus_message_enter_container(m, 'v', contents);
        if (SDL_strcmp(contents, "s") == 0) {
            sd_bus_message_read_basic(m, 's', &text);
            if (SDL_strcmp(name, "Address") == 0) {
                device->peer.address = device->heard.address = read_address(text);
            } else if (SDL_strcmp(name, "AddressType") == 0) {
                device->peer.random = SDL_strcmp(text, "random") == 0;
            } else if (SDL_strcmp(name, "Name") == 0) {
                device->heard.has_name = true;
                SDL_strlcpy(device->heard.name, text, sizeof(device->heard.name));
                about = true;
            }
        } else if (SDL_strcmp(contents, "b") == 0) {
            sd_bus_message_read_basic(m, 'b', &flag);
            if (SDL_strcmp(name, "Paired") == 0)
                device->peer.paired = flag != 0;
            else if (SDL_strcmp(name, "Connected") == 0)
                device->peer.connected = flag != 0;
        } else if (SDL_strcmp(name, "UUIDs") == 0) {
            read_uuids(m, &device->heard);
            about = true;
        } else if (SDL_strcmp(name, "ManufacturerData") == 0) {
            read_manufacturer(m, &device->heard);
            data = true;
        } else {
            strength = strength || SDL_strcmp(name, "RSSI") == 0;
            data = data || SDL_strcmp(name, "ServiceData") == 0;
            sd_bus_message_skip(m, contents);
        }
        sd_bus_message_exit_container(m);
        sd_bus_message_exit_container(m);
    }
    sd_bus_message_exit_container(m);
    if (strength)
        device->near = true;
    return strength || (!whole && (data || (about && device->near)));
}

/* The names of a PropertiesChanged's properties that went away */
static void read_gone(sd_bus_message *m, struct device *device)
{
    const char *name;
    if (sd_bus_message_enter_container(m, 'a', "s") <= 0)
        return;
    while (sd_bus_message_read_basic(m, 's', &name) > 0) {
        if (SDL_strcmp(name, "RSSI") == 0)
            device->near = false;
    }
    sd_bus_message_exit_container(m);
}

static void read_adapter(sd_bus_message *m, struct adapter *adapter)
{
    const char *name;
    if (sd_bus_message_enter_container(m, 'a', "{sv}") <= 0)
        return;
    while (sd_bus_message_enter_container(m, 'e', "sv") > 0) {
        const char *contents = "", *text = NULL;
        char type;
        int flag = 0;
        if (sd_bus_message_read_basic(m, 's', &name) <= 0 || sd_bus_message_peek_type(m, &type, &contents) <= 0)
            break;
        sd_bus_message_enter_container(m, 'v', contents);
        if (SDL_strcmp(contents, "s") == 0) {
            sd_bus_message_read_basic(m, 's', &text);
            if (SDL_strcmp(name, "Address") == 0)
                adapter->address = read_address(text);
        } else if (SDL_strcmp(contents, "b") == 0) {
            sd_bus_message_read_basic(m, 'b', &flag);
            if (SDL_strcmp(name, "Powered") == 0)
                adapter->powered = flag != 0;
            else if (SDL_strcmp(name, "Discovering") == 0)
                adapter->searching = flag != 0;
        } else {
            sd_bus_message_skip(m, contents);
        }
        sd_bus_message_exit_container(m);
        sd_bus_message_exit_container(m);
    }
    sd_bus_message_exit_container(m);
}

/* A Daydream answers a bonded host alone (SDL_BLE_PAIR_FIRST). Without a bond
   the driver connects, ends, and leaves its address alone for 15 s, and for 5
   minutes in the end (SDL_ble_session.h 45-46), also when the user pairs it
   meanwhile. BlueZ knows of the bond before any link is made, so such a
   device is handed on once it has one. The caller holds the lock. */
static bool lacks_bond(const struct device *device)
{
    Uint8 variant;
    if (device->peer.paired || SDL_GetHintBoolean(SDL_HINT_JOYSTICK_BLE_PAIRING, false))
        return false;
    int family = SDL_BLE_Match(SDL_BLE_Families, SDL_BLE_FAMILY_COUNT, NULL, &device->heard, &variant);
    return family >= 0 && SDL_BLE_Families[family]->pairing == SDL_BLE_PAIR_FIRST;
}

/* Hands a device's advertisement to every listener, with no lock held */
static void hand_on(const SDL_BLEAdvertisement *heard)
{
    struct listener now[SDL_arraysize(listeners)];
    int count;
    if (!heard->address)
        return;
    SDL_LockMutex(lock);
    count = nlisteners;
    SDL_memcpy(now, listeners, sizeof(now));
    SDL_UnlockMutex(lock);
    for (int i = 0; i < count; i++)
        now[i].call(heard, now[i].userdata);
}

static void free_device(struct device *device)
{
    SDL_free(device->path);
    SDL_free(device);
}

static void free_adapter(struct adapter *adapter)
{
    SDL_free(adapter->path);
    SDL_free(adapter);
}

/* Reads one object's a{sa{sv}} and hands on what it advertised */
static void read_object(sd_bus_message *m, const char *path)
{
    const char *interface;
    if (sd_bus_message_enter_container(m, 'a', "{sa{sv}}") <= 0)
        return;
    while (sd_bus_message_enter_container(m, 'e', "sa{sv}") > 0) {
        if (sd_bus_message_read_basic(m, 's', &interface) <= 0)
            break;
        if (SDL_strcmp(interface, DEVICE) == 0) {
            SDL_BLEAdvertisement heard;
            bool packet, connected;
            SDL_LockMutex(lock);
            struct device *device = device_at(path);
            if (!device && (device = SDL_calloc(1, sizeof(*device))) != NULL) {
                device->path = SDL_strdup(path);
                device->next = devices;
                devices = device;
            }
            packet = device && read_device(m, device, true) && !lacks_bond(device);
            connected = device && device->peer.connected;
            if (device)
                heard = device->heard;
            SDL_UnlockMutex(lock);
            if (packet && !connected)
                hand_on(&heard);
        } else if (SDL_strcmp(interface, ADAPTER) == 0) {
            SDL_LockMutex(lock);
            struct adapter *adapter = adapter_at(path);
            if (!adapter && (adapter = SDL_calloc(1, sizeof(*adapter))) != NULL) {
                struct adapter **end = &adapters;
                adapter->path = SDL_strdup(path);
                while (*end)
                    end = &(*end)->next;
                (*end) = adapter;
            }
            if (adapter)
                read_adapter(m, adapter);
            SDL_UnlockMutex(lock);
        } else {
            sd_bus_message_skip(m, "a{sv}");
        }
        sd_bus_message_exit_container(m);
    }
    sd_bus_message_exit_container(m);
}

static int on_added(sd_bus_message *m, void *userdata, sd_bus_error *error)
{
    const char *path;
    (void)userdata;
    (void)error;
    if (sd_bus_message_read_basic(m, 'o', &path) > 0)
        read_object(m, path);
    return 0;
}

static int on_removed(sd_bus_message *m, void *userdata, sd_bus_error *error)
{
    const char *path, *interface;
    (void)userdata;
    (void)error;
    if (sd_bus_message_read_basic(m, 'o', &path) <= 0 || sd_bus_message_enter_container(m, 'a', "s") <= 0)
        return 0;
    SDL_LockMutex(lock);
    while (sd_bus_message_read_basic(m, 's', &interface) > 0) {
        if (SDL_strcmp(interface, DEVICE) == 0) {
            for (struct device **at = &devices; *at; at = &(*at)->next) {
                if (SDL_strcmp((*at)->path, path) == 0) {
                    struct device *gone = *at;
                    (*at) = gone->next;
                    free_device(gone);
                    break;
                }
            }
        } else if (SDL_strcmp(interface, ADAPTER) == 0) {
            for (struct adapter **at = &adapters; *at; at = &(*at)->next) {
                if (SDL_strcmp((*at)->path, path) == 0) {
                    struct adapter *gone = *at;
                    (*at) = gone->next;
                    free_adapter(gone);
                    break;
                }
            }
        }
    }
    SDL_UnlockMutex(lock);
    return 0;
}

static int on_changed(sd_bus_message *m, void *userdata, sd_bus_error *error)
{
    const char *path = sd_bus_message_get_path(m), *interface;
    SDL_BLEAdvertisement heard;
    bool packet = false;
    (void)userdata;
    (void)error;
    if (!path || sd_bus_message_read_basic(m, 's', &interface) <= 0)
        return 0;
    SDL_LockMutex(lock);
    if (SDL_strcmp(interface, DEVICE) == 0) {
        struct device *device = device_at(path);
        if (device) {
            packet = read_device(m, device, false) && !device->peer.connected && !lacks_bond(device);
            read_gone(m, device);
            heard = device->heard;
        }
    } else if (SDL_strcmp(interface, ADAPTER) == 0) {
        struct adapter *adapter = adapter_at(path);
        if (adapter)
            read_adapter(m, adapter);
    }
    SDL_UnlockMutex(lock);
    if (packet)
        hand_on(&heard);
    return 0;
}

static void forget_objects(void)
{
    SDL_LockMutex(lock);
    while (devices) {
        struct device *gone = devices;
        devices = gone->next;
        free_device(gone);
    }
    while (adapters) {
        struct adapter *gone = adapters;
        adapters = gone->next;
        free_adapter(gone);
    }
    SDL_UnlockMutex(lock);
    SDL_free(searching);
    searching = NULL;
}

static bool read_objects(void)
{
    sd_bus_message *reply = NULL;
    const char *path;
    if (sd_bus_call_method(bus, BLUEZ, "/", OBJECTS, "GetManagedObjects", NULL, &reply, "") < 0)
        return false;
    if (sd_bus_message_enter_container(reply, 'a', "{oa{sa{sv}}}") > 0) {
        while (sd_bus_message_enter_container(reply, 'e', "oa{sa{sv}}") > 0) {
            if (sd_bus_message_read_basic(reply, 'o', &path) <= 0)
                break;
            read_object(reply, path);
            sd_bus_message_exit_container(reply);
        }
    }
    sd_bus_message_unref(reply);
    return true;
}

/* BlueZ stopped, or started again with every object new */
static int on_owner(sd_bus_message *m, void *userdata, sd_bus_error *error)
{
    const char *name, *before, *after;
    (void)userdata;
    (void)error;
    if (sd_bus_message_read_basic(m, 's', &name) <= 0 || sd_bus_message_read_basic(m, 's', &before) <= 0 ||
        sd_bus_message_read_basic(m, 's', &after) <= 0)
        return 0;
    forget_objects();
    turn = 0;
    if (*after)
        read_objects();
    return 0;
}

/* --- the search --- */

/* Bluetooth LE alone, and a signal for each packet: a controller that changes
   nothing in what it advertises is heard again after a lost link */
static bool start_search(const char *path)
{
    sd_bus_error error = { 0 };
    bool started = sd_bus_call_method(bus, BLUEZ, path, ADAPTER, "SetDiscoveryFilter", &error, NULL, "a{sv}", 2,
                                      "Transport", "s", "le", "DuplicateData", "b", 1) >= 0 &&
                   sd_bus_call_method(bus, BLUEZ, path, ADAPTER, "StartDiscovery", &error, NULL, "") >= 0;
    /* This client's search already runs */
    if (!started && error.name && SDL_strcmp(error.name, "org.bluez.Error.InProgress") == 0)
        started = true;
    if (!started)
        SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "BLE: BlueZ would not search: %s", error.message ? error.message : "no answer");
    sd_bus_error_free(&error);
    return started;
}

/* Starts and stops the reader's search. The thread runs it after every wake. */
static void tend_search(void)
{
    Uint64 now = ble_ticks();
    char *path = NULL;
    bool live = false, elsewhere = false;

    SDL_LockMutex(lock);
    struct adapter *adapter = powered_adapter();
    if (nlisteners && !quiet && adapter)
        path = SDL_strdup(adapter->path);
    if (searching) {
        struct adapter *in = adapter_at(searching);
        live = in && in->powered && in->searching;
    } else {
        /* A search of another program's, such as the Pair dialog's, brings
           every device to all that listen */
        elsewhere = adapter && adapter->searching;
    }
    SDL_UnlockMutex(lock);

    if (searching && !live) {
        /* The radio went off, or BlueZ ended the search */
        SDL_free(searching);
        searching = NULL;
        turn = now + REST_MS;
    }
    if (searching && (!path || SDL_strcmp(path, searching) != 0 || now >= turn)) {
        sd_bus_call_method(bus, BLUEZ, searching, ADAPTER, "StopDiscovery", NULL, NULL, "");
        SDL_free(searching);
        searching = NULL;
        turn = path ? now + REST_MS : now;
    }
    if (!searching && path && !elsewhere && now >= turn) {
        if (start_search(path)) {
            searching = path;
            path = NULL;
            SDL_LockMutex(lock);
            struct adapter *in = adapter_at(searching);
            if (in)
                in->searching = true;
            SDL_UnlockMutex(lock);
            turn = now + SEARCH_MS;
        } else {
            turn = now + RETRY_MS;
        }
    }
    SDL_free(path);
}

/* How long the thread may sleep before its search has something to do */
static int until_turn(void)
{
    Uint64 now = ble_ticks();
    return turn > now ? (int)SDL_min(turn - now, RETRY_MS) : RETRY_MS;
}

/* A device BlueZ holds connected advertises nothing. That is one the user
   paired and BlueZ kept, so it is handed on as if it had. */
static void hand_on_connected(void)
{
    SDL_BLEAdvertisement heard[8];
    int count = 0;
    SDL_LockMutex(lock);
    bool wanted = wake_connected;
    wake_connected = false;
    for (struct device *device = devices; wanted && device && count < (int)SDL_arraysize(heard); device = device->next) {
        if (device->peer.connected && !ble_linked(device->peer.address) && !lacks_bond(device))
            heard[count++] = device->heard;
    }
    SDL_UnlockMutex(lock);
    for (int i = 0; i < count; i++)
        hand_on(&heard[i]);
}

static bool open_bus(void)
{
    if (sd_bus_open_system(&bus) < 0) {
        bus = NULL;
        return false;
    }
    sd_bus_set_method_call_timeout(bus, CALL_MS * 1000ull);
    if (sd_bus_match_signal(bus, NULL, BLUEZ, NULL, OBJECTS, "InterfacesAdded", on_added, NULL) < 0 ||
        sd_bus_match_signal(bus, NULL, BLUEZ, NULL, OBJECTS, "InterfacesRemoved", on_removed, NULL) < 0 ||
        sd_bus_match_signal(bus, NULL, BLUEZ, NULL, PROPERTIES, "PropertiesChanged", on_changed, NULL) < 0 ||
        sd_bus_add_match(bus, NULL,
                         "type='signal',sender='org.freedesktop.DBus',member='NameOwnerChanged',arg0='" BLUEZ "'",
                         on_owner, NULL) < 0) {
        bus = sd_bus_close_unref(bus);
        return false;
    }
    /* With no BlueZ yet, its start brings NameOwnerChanged */
    read_objects();
    return true;
}

static int SDLCALL run_bus(void *unused)
{
    (void)unused;
    for (;;) {
        struct pollfd wait[2] = { { wake_pipe[0], POLLIN, 0 }, { -1, 0, 0 } };
        uint64_t due = UINT64_MAX;
        char bytes[64];
        int done;

        if (!bus && !open_bus()) {
            SDL_Delay(RETRY_MS);
            continue;
        }
        while ((done = sd_bus_process(bus, NULL)) > 0) {
        }
        if (done < 0) {
            forget_objects();
            bus = sd_bus_close_unref(bus);
            continue;
        }
        tend_search();
        hand_on_connected();

        /* A call above can leave signals read and not yet handled, which
           the socket will not show. sd-bus then asks for no wait. */
        wait[1].fd = sd_bus_get_fd(bus);
        wait[1].events = (short)sd_bus_get_events(bus);
        sd_bus_get_timeout(bus, &due);
        int milliseconds = due == 0 ? 0 : until_turn();
        if (due != 0 && due != UINT64_MAX) {
            struct timespec clock;
            clock_gettime(CLOCK_MONOTONIC, &clock);
            uint64_t now = (uint64_t)clock.tv_sec * 1000000 + (uint64_t)clock.tv_nsec / 1000;
            milliseconds = due <= now ? 0 : (int)SDL_min((due - now) / 1000 + 1, (uint64_t)milliseconds);
        }
        if (poll(wait, 2, milliseconds) > 0 && wait[0].revents) {
            while (read(wake_pipe[0], bytes, sizeof(bytes)) > 0) {
            }
        }
    }
    return 0;
}

/* --- what the drivers call --- */

static bool start_thread(void)
{
    if (thread)
        return true;
    if (!lock)
        lock = SDL_CreateMutex();
    if (!lock || pipe2(wake_pipe, O_CLOEXEC | O_NONBLOCK) < 0)
        return false;
    thread = SDL_CreateThread(run_bus, "BLE BlueZ", NULL);
    return thread != NULL;
}

bool SDL_BLEGATT_AddListener(SDL_BLEGATT_Listener call, void *userdata, const SDL_BLEFilterBranch *branches, int nbranches)
{
    /* The branches spare a Windows process the packets of other devices.
       Each listener still decides what it keeps, so here all are handed on. */
    (void)branches;
    (void)nbranches;
    if (!start_thread())
        return false;
    SDL_LockMutex(lock);
    int i = 0;
    while (i < nlisteners && (listeners[i].call != call || listeners[i].userdata != userdata))
        i++;
    bool added = i < nlisteners || nlisteners < (int)SDL_arraysize(listeners);
    if (i == nlisteners && added) {
        listeners[nlisteners].call = call;
        listeners[nlisteners++].userdata = userdata;
    }
    SDL_UnlockMutex(lock);
    wake();
    return added;
}

void SDL_BLEGATT_RemoveListener(SDL_BLEGATT_Listener call, void *userdata)
{
    if (!lock)
        return;
    SDL_LockMutex(lock);
    for (int i = 0; i < nlisteners; i++) {
        if (listeners[i].call == call && listeners[i].userdata == userdata) {
            SDL_memmove(&listeners[i], &listeners[i + 1], (size_t)(nlisteners - i - 1) * sizeof(listeners[0]));
            nlisteners--;
            break;
        }
    }
    SDL_UnlockMutex(lock);
    wake();
}

/* The drivers ask every 2 s. The thread keeps its search going by itself, so
   this has it look for devices BlueZ holds connected. The drivers ignore the
   answer, which on Windows says that a stopped watcher started again. */
bool SDL_BLEGATT_CheckWatcher(void)
{
    if (!lock)
        return false;
    SDL_LockMutex(lock);
    wake_connected = nlisteners > 0;
    SDL_UnlockMutex(lock);
    wake();
    return false;
}

bool ble_bus_peer(Uint64 address, struct ble_peer *peer)
{
    bool found = false;
    if (!lock)
        return false;
    SDL_LockMutex(lock);
    for (struct device *device = devices; device && !found; device = device->next) {
        struct adapter *adapter;
        if (device->peer.address == address && (adapter = adapter_of(device)) != NULL && adapter->powered) {
            (*peer) = device->peer;
            peer->adapter = adapter->address;
            found = true;
        }
    }
    SDL_UnlockMutex(lock);
    return found;
}

void ble_bus_quiet(bool on)
{
    if (!lock)
        return;
    SDL_LockMutex(lock);
    quiet += on ? 1 : -1;
    SDL_UnlockMutex(lock);
    wake();
}

/* One method call on a connection of the caller's own, which *cancel ends.
   BlueZ ends a pairing whose caller leaves the bus. */
struct answer {
    bool in;
    bool good;
    char error[64];
};

static int on_answer(sd_bus_message *m, void *userdata, sd_bus_error *error)
{
    struct answer *answer = userdata;
    const sd_bus_error *failed = sd_bus_message_get_error(m);
    (void)error;
    answer->in = true;
    answer->good = failed == NULL;
    if (failed && failed->name)
        SDL_strlcpy(answer->error, failed->name, sizeof(answer->error));
    return 0;
}

static bool call_device(Uint64 address, bool remove, const char *member, int milliseconds, SDL_AtomicInt *cancel,
                        struct answer *answer)
{
    char *path = NULL, *above = NULL;
    sd_bus *own = NULL;
    Uint64 end = ble_ticks() + milliseconds;
    SDL_zerop(answer);
    if (!lock)
        return false;
    SDL_LockMutex(lock);
    for (struct device *device = devices; device && !path; device = device->next) {
        struct adapter *adapter;
        if (device->peer.address == address && (adapter = adapter_of(device)) != NULL && adapter->powered) {
            path = SDL_strdup(device->path);
            above = SDL_strdup(adapter->path);
        }
    }
    SDL_UnlockMutex(lock);
    if (path && above && sd_bus_open_system(&own) >= 0) {
        sd_bus_set_method_call_timeout(own, (uint64_t)milliseconds * 1000);
        int sent = remove ? sd_bus_call_method_async(own, NULL, BLUEZ, above, ADAPTER, member, on_answer, answer, "o", path)
                          : sd_bus_call_method_async(own, NULL, BLUEZ, path, DEVICE, member, on_answer, answer, "");
        while (sent >= 0 && !answer->in && ble_ticks() < end && !(cancel && SDL_GetAtomicInt(cancel))) {
            int done = sd_bus_process(own, NULL);
            if (done < 0)
                break;
            if (done == 0)
                sd_bus_wait(own, 50 * 1000);
        }
        sd_bus_close_unref(own);
    }
    SDL_free(path);
    SDL_free(above);
    return answer->good;
}

bool ble_bus_pair(Uint64 address, int milliseconds, SDL_AtomicInt *cancel)
{
    struct answer answer;
    return call_device(address, false, "Pair", milliseconds, cancel, &answer) ||
           SDL_strcmp(answer.error, "org.bluez.Error.AlreadyExists") == 0;
}

bool ble_bus_unpair(Uint64 address, SDL_AtomicInt *cancel)
{
    struct answer answer;
    return call_device(address, true, "RemoveDevice", CALL_MS, cancel, &answer) ||
           SDL_strcmp(answer.error, "org.bluez.Error.DoesNotExist") == 0;
}

bool ble_bus_disconnect(Uint64 address, SDL_AtomicInt *cancel)
{
    struct answer answer;
    return call_device(address, false, "Disconnect", CALL_MS, cancel, &answer);
}
