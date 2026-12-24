/* The fork's Bluetooth LE transport, joystick/windows/SDL_ble_gatt.h, over the
   kernel's own Attribute Protocol socket: an L2CAP socket on fixed channel 4.
   On Windows the same calls stand on WinRT.

   BlueZ offers the same services over D-Bus, and the reader does not use
   that. StartNotify sends each report over the bus as a message of its own,
   and AcquireNotify never answers when the device refuses the subscription
   (BlueZ 5.82's src/gatt-client.c), which is how some of these devices ask
   for a pairing. A program that drives the Switch 2 controllers on Linux
   found BlueZ's discovery unreliable with them and this socket dependable
   (switch2-controllers-linux, ngc/att.py). The socket needs no privilege.

   The protocol is the Bluetooth core specification's Attribute Protocol
   (volume 3, part F) and the discovery procedures of its Generic Attribute
   Profile (part G). One request is out at a time, a request answers within
   3 s or fails, and a thread per link reads the socket and calls back.

   A handle found on one link says nothing on the next one, so each service
   and characteristic remembers which link it was found on. */
#include "ble.h"

#include <errno.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>

#include "joystick/windows/SDL_ble_gatt.h"
#include "winrt/winrt.h"

#ifndef SOL_BLUETOOTH
#define SOL_BLUETOOTH 274
#endif
#define BTPROTO_L2CAP 0
#define BT_SECURITY 4
#define BT_SECURITY_LOW 1
#define BT_SECURITY_MEDIUM 2
#define BDADDR_LE_PUBLIC 1
#define BDADDR_LE_RANDOM 2
#define CID_ATT 4

struct sockaddr_l2 {
    Uint16 family;
    Uint16 psm;
    Uint8 address[6];
    Uint16 cid;
    Uint8 type;
};

struct bt_security {
    Uint8 level;
    Uint8 key_size;
};

enum {
    ATT_ERROR = 0x01,
    ATT_MTU_REQUEST = 0x02,
    ATT_MTU_RESPONSE = 0x03,
    ATT_FIND_INFORMATION = 0x04,
    ATT_READ_BY_TYPE = 0x08,
    ATT_READ = 0x0A,
    ATT_READ_BLOB = 0x0C,
    ATT_READ_BY_GROUP = 0x10,
    ATT_WRITE = 0x12,
    ATT_NOTIFICATION = 0x1B,
    ATT_LAST_RESPONSE = 0x19,
    ATT_INDICATION = 0x1D,
    ATT_CONFIRMATION = 0x1E,
    ATT_NOTIFICATIONS = 0x23,
    ATT_WRITE_COMMAND = 0x52,
    ATT_COMMAND_FLAG = 0x40
};
enum {
    ERROR_REQUEST_NOT_SUPPORTED = 0x06,
    ERROR_NOT_FOUND = 0x0A
};
enum {
    TYPE_PRIMARY_SERVICE = 0x2800,
    TYPE_CHARACTERISTIC = 0x2803,
    TYPE_CCCD = 0x2902
};

/* How a request ended: 0 answered, above 0 the ATT error, below 0 one of these */
enum { LINK_DOWN = -1, LINK_LATE = -2, LINK_CANCELED = -3 };

#define MTU_DEFAULT 23
#define MTU_ASKED 247          /* what the Switch 2 controllers are known to take, and room for every report */
#define SLICE_MS 50
#define REQUEST_MS 3000
#define OPEN_MS 20000
#define PROPERTY_WRITE 0x08
#define MAX_WATCHES 4

struct registration {
    struct registration *next;
    SDL_BLEGATT_ValueCallback call;
    void *userdata;
    int index;
    Uint16 handle;             /* 0 while on no characteristic */
    unsigned int link;
    Sint64 token;
};

struct watch {
    SDL_AtomicInt *lost;
    Sint64 token;
};

/* SDL_BLEGATTDevice and SDL_BLEGATTDevice3 */
struct __x_ABI_CWindows_CDevices_CBluetooth_CIBluetoothLEDevice {
    SDL_BLEGATTDevice *next;
    Uint64 address;
    SDL_Mutex *lock;           /* everything below */
    SDL_Condition *changed;
    int refs;                  /* the callers' own. At 0 the reading thread frees the device */
    int sessions;              /* while above 0, a lost link is made again */
    bool closing;
    bool up;
    int fd;
    unsigned int link;         /* counts the links */
    Uint16 mtu;
    bool busy;                 /* a request is out */
    bool owed;                 /* one was given up before its answer came */
    Uint8 wanted;
    Uint8 answer[MTU_ASKED];
    int answered;
    struct registration *registrations;
    struct watch watches[MAX_WATCHES];
    Sint64 tokens;
};

struct __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattSession {
    SDL_BLEGATTDevice *device;
};

struct __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattDeviceService3 {
    SDL_BLEGATTDevice *device;
    unsigned int link;
    Uint16 start, end;
};

struct __x_ABI_CWindows_CDevices_CBluetooth_CGenericAttributeProfile_CIGattCharacteristic {
    SDL_BLEGATTDevice *device;
    unsigned int link;
    Uint16 handle, end;        /* its value, and the last handle that belongs to it */
    Uint8 properties;
};

struct SDL_BLEGATTLink {
    SDL_BLEGATTDevice *device;
    SDL_BLEGATTSession *session;
    Sint64 watch;
    int count;
    SDL_BLEGATTCharacteristic *characteristics[SDL_BLE_MAX_CHARS];
    bool registered[SDL_BLE_MAX_CHARS];
};

static SDL_SpinLock links_lock;
static SDL_BLEGATTDevice *links;

static Uint16 get16(const Uint8 *bytes)
{
    return (Uint16)(bytes[0] | bytes[1] << 8);
}

static void put16(Uint8 *bytes, Uint16 value)
{
    bytes[0] = (Uint8)value;
    bytes[1] = (Uint8)(value >> 8);
}

static bool canceled(SDL_AtomicInt *cancel)
{
    return cancel && SDL_GetAtomicInt(cancel) != 0;
}

/* --- the socket --- */

/* One packet out, which a full socket holds back. 0 once it is out, or one of
   the ways a request ends. Under the device's lock. */
static int send_packet(SDL_BLEGATTDevice *device, unsigned int link, const Uint8 *packet, int length, Uint64 end,
                       SDL_AtomicInt *cancel)
{
    while (device->up && device->link == link) {
        if (send(device->fd, packet, (size_t)length, MSG_DONTWAIT | MSG_NOSIGNAL) == length)
            return 0;
        if (errno != EAGAIN && errno != EINTR)
            return LINK_DOWN;
        if (canceled(cancel))
            return LINK_CANCELED;
        if (ble_ticks() >= end)
            return LINK_LATE;
        SDL_WaitConditionTimeout(device->changed, device->lock, 2);
    }
    return LINK_DOWN;
}

/* The longest packet the link takes, which each new link agrees on again */
static int most_of(SDL_BLEGATTDevice *device)
{
    SDL_LockMutex(device->lock);
    int mtu = device->mtu;
    SDL_UnlockMutex(device->lock);
    return mtu;
}

/* Answers what the device asks of this end, which serves nothing */
static void answer_peer(int fd, const Uint8 *packet, int length)
{
    Uint8 answer[5] = { ATT_ERROR, packet[0], 0, 0, ERROR_REQUEST_NOT_SUPPORTED };
    int size = 5;
    if (packet[0] == ATT_MTU_REQUEST) {
        answer[0] = ATT_MTU_RESPONSE;
        put16(&answer[1], MTU_ASKED);
        size = 3;
    } else {
        if (length >= 3)
            SDL_memcpy(&answer[2], &packet[1], 2);
        if (packet[0] <= ATT_READ_BY_TYPE || packet[0] == ATT_READ_BY_GROUP)
            answer[4] = ERROR_NOT_FOUND;
    }
    (void)!send(fd, answer, (size_t)size, MSG_DONTWAIT | MSG_NOSIGNAL);
}

/* Hands a value to those that registered its handle, with no lock held. One
   that comes while a lost link is made again is no one's, since the services
   are not found on the new link yet. */
static void take_value(SDL_BLEGATTDevice *device, Uint16 handle, const Uint8 *value, size_t length)
{
    struct registration now[4];
    int count = 0;
    SDL_LockMutex(device->lock);
    for (struct registration *to = device->registrations; to && count < (int)SDL_arraysize(now); to = to->next) {
        if (device->up && to->handle == handle && to->link == device->link)
            now[count++] = *to;
    }
    SDL_UnlockMutex(device->lock);
    for (int i = 0; i < count; i++)
        now[i].call(now[i].userdata, now[i].index, value, length);
}

/* A packet that came in, on the thread that reads the link */
static void take_packet(SDL_BLEGATTDevice *device, int fd, const Uint8 *packet, int length)
{
    const Uint8 kind = packet[0];
    if (kind == ATT_NOTIFICATION || kind == ATT_INDICATION) {
        if (length < 3)
            return;
        if (kind == ATT_INDICATION) {
            const Uint8 confirm = ATT_CONFIRMATION;
            (void)!send(fd, &confirm, 1, MSG_DONTWAIT | MSG_NOSIGNAL);
        }
        take_value(device, get16(&packet[1]), &packet[3], (size_t)(length - 3));
    } else if (kind == ATT_NOTIFICATIONS) {
        /* Each value with its handle and its length. BlueZ tells a device it
           pairs with that it takes these (src/shared/gatt-client.c 2135), and
           a device keeps that with the bond, for this reader's links too. */
        for (int at = 1; at + 4 <= length;) {
            const int size = SDL_min((int)get16(&packet[at + 2]), length - at - 4);
            take_value(device, get16(&packet[at]), &packet[at + 4], (size_t)size);
            at += 4 + size;
        }
    } else if ((kind & 1) && kind <= ATT_LAST_RESPONSE) {
        SDL_LockMutex(device->lock);
        if (device->owed) {
            device->owed = false;
        } else if (device->busy && !device->answered && length <= (int)sizeof(device->answer) &&
                   (kind == device->wanted || (kind == ATT_ERROR && length >= 5 && packet[1] + 1 == device->wanted))) {
            SDL_memcpy(device->answer, packet, (size_t)length);
            device->answered = length;
        }
        SDL_BroadcastCondition(device->changed);
        SDL_UnlockMutex(device->lock);
    } else if (!(kind & (ATT_COMMAND_FLAG | 1)) && kind != ATT_CONFIRMATION) {
        answer_peer(fd, packet, length);
    }
}

/* One packet in, waiting at most a slice. -1 once the link is down. */
static int read_packet(int fd, Uint8 *packet, size_t size, int milliseconds)
{
    struct pollfd wait = { fd, POLLIN, 0 };
    int ready = poll(&wait, 1, milliseconds);
    if (ready < 0)
        return errno == EINTR ? 0 : -1;
    if (!ready)
        return 0;
    ssize_t length = recv(fd, packet, size, MSG_DONTWAIT);
    if (length > 0)
        return (int)length;
    return length < 0 && (errno == EAGAIN || errno == EINTR) ? 0 : -1;
}

/* Whether a link in the making is to be given up */
static bool given_up(SDL_BLEGATTDevice *device, bool again, SDL_AtomicInt *cancel)
{
    SDL_LockMutex(device->lock);
    bool up = device->closing || (again && device->sessions == 0);
    SDL_UnlockMutex(device->lock);
    return up || canceled(cancel);
}

/* Connects the socket. The kernel waits for the device's next advertisement
   and connects then, as Windows does. again makes a lost link once more, for
   as long as a session is held. */
static int connect_socket(SDL_BLEGATTDevice *device, bool again, Uint64 end, SDL_AtomicInt *cancel)
{
    bool asked = false;
    while (!given_up(device, again, cancel) && ble_ticks() < end) {
        struct ble_peer peer;
        struct sockaddr_l2 from = { AF_BLUETOOTH, 0, { 0 }, SDL_Swap16LE(CID_ATT), BDADDR_LE_PUBLIC };
        struct sockaddr_l2 to = { AF_BLUETOOTH, 0, { 0 }, SDL_Swap16LE(CID_ATT), BDADDR_LE_PUBLIC };
        struct bt_security security = { BT_SECURITY_LOW, 0 };
        int fd, error;

        if (!ble_bus_peer(device->address, &peer)) {
            /* BlueZ forgot it, which it does 30 s after it last heard it */
            SDL_Delay(SLICE_MS);
            continue;
        }
        for (int i = 0; i < 6; i++) {
            from.address[i] = (Uint8)(peer.adapter >> (8 * i));
            to.address[i] = (Uint8)(peer.address >> (8 * i));
        }
        to.type = peer.random ? BDADDR_LE_RANDOM : BDADDR_LE_PUBLIC;
        /* With a bond the kernel encrypts the link before it is handed over.
           Without one, asking for that would start a pairing. */
        if (peer.paired)
            security.level = BT_SECURITY_MEDIUM;

        fd = socket(AF_BLUETOOTH, SOCK_SEQPACKET | SOCK_CLOEXEC | SOCK_NONBLOCK, BTPROTO_L2CAP);
        if (fd < 0)
            return -1;
        if (bind(fd, (struct sockaddr *)&from, sizeof(from)) < 0 ||
            setsockopt(fd, SOL_BLUETOOTH, BT_SECURITY, &security, sizeof(security)) < 0) {
            SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "BLE: the socket would not open: %s", strerror(errno));
            close(fd);
            return -1;
        }
        error = connect(fd, (struct sockaddr *)&to, sizeof(to)) < 0 ? errno : 0;
        while (error == EINPROGRESS || error == EAGAIN || error == EINTR) {
            struct pollfd wait = { fd, POLLOUT, 0 };
            socklen_t size = sizeof(error);
            if (given_up(device, again, cancel) || ble_ticks() >= end) {
                close(fd);
                return -1;
            }
            if (poll(&wait, 1, SLICE_MS) > 0 && getsockopt(fd, SOL_SOCKET, SO_ERROR, &error, &size) < 0)
                error = errno;
        }
        if (!error)
            return fd;
        close(fd);
        if (error == EBUSY && !asked) {
            /* BlueZ holds the link and its channel, as after a pairing from
               the Pair dialog. It lets go, and the device is met again. */
            asked = true;
            ble_bus_disconnect(device->address, cancel);
            continue;
        }
        asked = false;
        SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "BLE: %012" SDL_PRIx64 " did not connect: %s", device->address, strerror(error));
        if (!again)
            return -1;
        SDL_Delay(SLICE_MS);
    }
    return -1;
}

/* Makes the link and agrees on the packet size, all before anyone else can
   use the socket */
static bool bring_up(SDL_BLEGATTDevice *device, bool again, Uint64 end, SDL_AtomicInt *cancel)
{
    Uint8 packet[MTU_ASKED], ask[3] = { ATT_MTU_REQUEST };
    Uint16 mtu = MTU_DEFAULT;
    int fd, length = 0;

    ble_bus_quiet(true);
    fd = connect_socket(device, again, end, cancel);
    ble_bus_quiet(false);
    if (fd < 0)
        return false;

    put16(&ask[1], MTU_ASKED);
    end = ble_ticks() + REQUEST_MS;
    if (send(fd, ask, sizeof(ask), MSG_NOSIGNAL) != sizeof(ask))
        length = -1;
    while (length >= 0 && ble_ticks() < end && !given_up(device, again, cancel)) {
        length = read_packet(fd, packet, sizeof(packet), SLICE_MS);
        if (length >= 3 && packet[0] == ATT_MTU_RESPONSE) {
            mtu = SDL_clamp(get16(&packet[1]), MTU_DEFAULT, MTU_ASKED);
            break;
        }
        if (length >= 2 && packet[0] == ATT_ERROR && packet[1] == ATT_MTU_REQUEST)
            break;
        if (length > 0)
            take_packet(device, fd, packet, length);
    }
    SDL_LockMutex(device->lock);
    if (length < 0 || device->closing) {
        SDL_UnlockMutex(device->lock);
        close(fd);
        return false;
    }
    device->fd = fd;
    device->mtu = mtu;
    device->link++;
    device->busy = device->owed = false;
    device->up = true;
    SDL_BroadcastCondition(device->changed);
    SDL_UnlockMutex(device->lock);
    return true;
}

static void free_device(SDL_BLEGATTDevice *device)
{
    while (device->registrations) {
        struct registration *gone = device->registrations;
        device->registrations = gone->next;
        SDL_free(gone);
    }
    SDL_DestroyCondition(device->changed);
    SDL_DestroyMutex(device->lock);
    SDL_free(device);
}

static void unlink_device(SDL_BLEGATTDevice *device)
{
    SDL_LockSpinlock(&links_lock);
    for (SDL_BLEGATTDevice **at = &links; *at; at = &(*at)->next) {
        if (*at == device) {
            (*at) = device->next;
            break;
        }
    }
    SDL_UnlockSpinlock(&links_lock);
}

static int SDLCALL read_link(void *data)
{
    SDL_BLEGATTDevice *device = data;
    for (;;) {
        Uint8 packet[MTU_ASKED];
        int fd = device->fd, length;   /* this thread alone changes it from here on */

        while ((length = read_packet(fd, packet, sizeof(packet), 1000)) >= 0) {
            if (length > 0)
                take_packet(device, fd, packet, length);
        }

        SDL_LockMutex(device->lock);
        device->up = false;
        device->fd = -1;
        close(fd);
        for (int i = 0; i < MAX_WATCHES; i++) {
            if (device->watches[i].lost)
                SDL_SetAtomicInt(device->watches[i].lost, 1);
        }
        SDL_BroadcastCondition(device->changed);
        /* With no session the device stays down until it is let go */
        while (!device->closing && device->sessions == 0)
            SDL_WaitCondition(device->changed, device->lock);
        bool closing = device->closing;
        SDL_UnlockMutex(device->lock);

        while (!closing && !bring_up(device, true, SDL_MAX_UINT64, NULL)) {
            SDL_LockMutex(device->lock);
            while (!device->closing && device->sessions == 0)
                SDL_WaitCondition(device->changed, device->lock);
            closing = device->closing;
            SDL_UnlockMutex(device->lock);
            if (!closing)
                SDL_Delay(SLICE_MS);
        }
        if (closing)
            break;
    }
    unlink_device(device);
    free_device(device);
    return 0;
}

static void hold(SDL_BLEGATTDevice *device)
{
    SDL_LockMutex(device->lock);
    device->refs++;
    SDL_UnlockMutex(device->lock);
}

/* The last holder's release ends the link and has the reading thread free it */
static void let_go(SDL_BLEGATTDevice *device)
{
    SDL_LockMutex(device->lock);
    if (--device->refs == 0) {
        device->closing = true;
        if (device->up)
            shutdown(device->fd, SHUT_RDWR);
        SDL_BroadcastCondition(device->changed);
    }
    SDL_UnlockMutex(device->lock);
}

/* --- requests --- */

/* Waits a slice for a change. False when the time or the caller's patience is
   out, with *ended set to why. Under the lock. */
static bool wait_change(SDL_BLEGATTDevice *device, Uint64 end, SDL_AtomicInt *cancel, int *ended)
{
    Uint64 now = ble_ticks();
    if (canceled(cancel)) {
        (*ended) = LINK_CANCELED;
        return false;
    }
    if (now >= end) {
        (*ended) = LINK_LATE;
        return false;
    }
    SDL_WaitConditionTimeout(device->changed, device->lock, (Sint32)SDL_min(end - now, SLICE_MS));
    return true;
}

/* Sends a request and takes its answer. *length holds the answer's room and
   gets its length. */
static int request(SDL_BLEGATTDevice *device, unsigned int link, const Uint8 *packet, int size, Uint8 *answer, int *length,
                   SDL_AtomicInt *cancel)
{
    const Uint64 end = ble_ticks() + REQUEST_MS;
    int ended = LINK_DOWN;

    SDL_LockMutex(device->lock);
    /* An answer that was given up on still comes first */
    while (device->up && device->link == link && (device->busy || device->owed)) {
        if (!wait_change(device, end, cancel, &ended)) {
            SDL_UnlockMutex(device->lock);
            return ended;
        }
    }
    if (device->up && device->link == link && !canceled(cancel)) {
        device->busy = true;
        device->wanted = packet[0] + 1;
        device->answered = 0;
        ended = send_packet(device, link, packet, size, end, cancel);
        if (ended == 0) {
            ended = LINK_DOWN;
            while (device->up && device->link == link && !device->answered) {
                if (!wait_change(device, end, cancel, &ended)) {
                    device->owed = true;
                    break;
                }
            }
            if (device->answered && device->link == link) {
                if (device->answer[0] == ATT_ERROR) {
                    ended = device->answer[4] ? device->answer[4] : LINK_LATE;
                } else {
                    ended = 0;
                    if (answer) {
                        (*length) = SDL_min(*length, device->answered);
                        SDL_memcpy(answer, device->answer, (size_t)*length);
                    }
                }
            }
        }
        device->busy = false;
        SDL_BroadcastCondition(device->changed);
    } else if (canceled(cancel)) {
        ended = LINK_CANCELED;
    }
    SDL_UnlockMutex(device->lock);
    return ended;
}

/* --- discovery --- */

/* A UUID in a packet, 2 or 16 bytes from the last to the first, in written order */
static bool uuid_in(const Uint8 *bytes, int size, SDL_BLEUUID *uuid)
{
    static const Uint8 base[16] = { 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x00,
                                    0x80, 0x00, 0x00, 0x80, 0x5F, 0x9B, 0x34, 0xFB };
    if (size == 2) {
        SDL_memcpy(uuid->bytes, base, sizeof(base));
        uuid->bytes[2] = bytes[1];
        uuid->bytes[3] = bytes[0];
        return true;
    }
    if (size != 16)
        return false;
    for (int i = 0; i < 16; i++)
        uuid->bytes[i] = bytes[15 - i];
    return true;
}

static bool same_uuid(const SDL_BLEUUID *a, const SDL_BLEUUID *b)
{
    return SDL_memcmp(a->bytes, b->bytes, sizeof(a->bytes)) == 0;
}

static SDL_BLEUUID uuid_of(const struct _GUID *guid)
{
    SDL_BLEUUID uuid;
    for (int i = 0; i < 4; i++)
        uuid.bytes[i] = (Uint8)(guid->Data1 >> (24 - 8 * i));
    uuid.bytes[4] = (Uint8)(guid->Data2 >> 8);
    uuid.bytes[5] = (Uint8)guid->Data2;
    uuid.bytes[6] = (Uint8)(guid->Data3 >> 8);
    uuid.bytes[7] = (Uint8)guid->Data3;
    SDL_memcpy(&uuid.bytes[8], guid->Data4, 8);
    return uuid;
}

/* Reads the device's primary services until one has the UUID */
static SDL_BLEGATTService *find_service(SDL_BLEGATTDevice *device, const SDL_BLEUUID *uuid, SDL_AtomicInt *cancel)
{
    unsigned int start = 1, link;
    SDL_LockMutex(device->lock);
    link = device->link;
    SDL_UnlockMutex(device->lock);

    while (start <= 0xFFFF) {
        Uint8 ask[7] = { ATT_READ_BY_GROUP }, answer[MTU_ASKED];
        int length = sizeof(answer), each;
        unsigned int last = 0;
        put16(&ask[1], (Uint16)start);
        put16(&ask[3], 0xFFFF);
        put16(&ask[5], TYPE_PRIMARY_SERVICE);
        if (request(device, link, ask, sizeof(ask), answer, &length, cancel) != 0 || length < 2)
            break;
        each = answer[1];
        if (each < 6)
            break;
        for (int at = 2; at + each <= length; at += each) {
            SDL_BLEUUID found;
            last = get16(&answer[at + 2]);
            if (uuid_in(&answer[at + 4], each - 4, &found) && same_uuid(&found, uuid)) {
                SDL_BLEGATTService *service = SDL_calloc(1, sizeof(*service));
                if (service) {
                    hold(device);
                    service->device = device;
                    service->link = link;
                    service->start = get16(&answer[at]);
                    service->end = (Uint16)last;
                }
                return service;
            }
        }
        if (last < start)
            break;
        start = last + 1;
    }
    return NULL;
}

static SDL_BLEGATTCharacteristic *find_characteristic(SDL_BLEGATTService *service, const SDL_BLEUUID *uuid,
                                                      SDL_AtomicInt *cancel)
{
    SDL_BLEGATTCharacteristic *characteristic = NULL;
    unsigned int start = service->start;

    while (start <= service->end) {
        Uint8 ask[7] = { ATT_READ_BY_TYPE }, answer[MTU_ASKED];
        int length = sizeof(answer), each;
        unsigned int last = 0;
        put16(&ask[1], (Uint16)start);
        put16(&ask[3], service->end);
        put16(&ask[5], TYPE_CHARACTERISTIC);
        if (request(service->device, service->link, ask, sizeof(ask), answer, &length, cancel) != 0 || length < 2)
            break;
        each = answer[1];
        if (each < 7)
            break;
        for (int at = 2; at + each <= length; at += each) {
            SDL_BLEUUID found;
            last = get16(&answer[at]);
            if (characteristic) {
                /* The next one's declaration ends it */
                characteristic->end = (Uint16)(last - 1);
                return characteristic;
            }
            if (uuid_in(&answer[at + 5], each - 5, &found) && same_uuid(&found, uuid)) {
                characteristic = SDL_calloc(1, sizeof(*characteristic));
                if (!characteristic)
                    return NULL;
                hold(service->device);
                characteristic->device = service->device;
                characteristic->link = service->link;
                characteristic->properties = answer[at + 2];
                characteristic->handle = get16(&answer[at + 3]);
                characteristic->end = service->end;
            }
        }
        if (last < start)
            break;
        start = last + 1;
    }
    return characteristic;
}

/* The handle of the characteristic's first descriptor with the UUID, 0 for none */
static Uint16 find_descriptor(SDL_BLEGATTCharacteristic *characteristic, const SDL_BLEUUID *uuid, SDL_AtomicInt *cancel, int *ended)
{
    unsigned int start = characteristic->handle + 1u;
    (*ended) = ERROR_NOT_FOUND;
    while (start <= characteristic->end) {
        Uint8 ask[5] = { ATT_FIND_INFORMATION }, answer[MTU_ASKED];
        int length = sizeof(answer), size;
        unsigned int last = 0;
        put16(&ask[1], (Uint16)start);
        put16(&ask[3], characteristic->end);
        (*ended) = request(characteristic->device, characteristic->link, ask, sizeof(ask), answer, &length, cancel);
        if (*ended != 0)
            return 0;
        (*ended) = ERROR_NOT_FOUND;
        if (length < 2)
            return 0;
        size = answer[1] == 1 ? 2 : 16;
        for (int at = 2; at + 2 + size <= length; at += 2 + size) {
            SDL_BLEUUID found;
            last = get16(&answer[at]);
            if (uuid_in(&answer[at + 2], size, &found) && same_uuid(&found, uuid)) {
                (*ended) = 0;
                return (Uint16)last;
            }
        }
        if (last < start)
            return 0;
        start = last + 1;
    }
    return 0;
}

static int write_handle(SDL_BLEGATTDevice *device, unsigned int link, Uint16 handle, const Uint8 *bytes, size_t length,
                        bool response, SDL_AtomicInt *cancel)
{
    Uint8 packet[MTU_ASKED] = { response ? ATT_WRITE : ATT_WRITE_COMMAND };
    if (canceled(cancel))
        return LINK_CANCELED;
    if (length + 3 > SDL_min((size_t)most_of(device), sizeof(packet)))
        return 0x0D; /* Invalid Attribute Value Length */
    put16(&packet[1], handle);
    if (length)
        SDL_memcpy(&packet[3], bytes, length);
    if (response)
        return request(device, link, packet, (int)length + 3, NULL, NULL, cancel);
    SDL_LockMutex(device->lock);
    int ended = send_packet(device, link, packet, (int)length + 3, ble_ticks() + REQUEST_MS, cancel);
    SDL_UnlockMutex(device->lock);
    return ended;
}

static int write_descriptor(SDL_BLEGATTCharacteristic *characteristic, const SDL_BLEUUID *uuid, const Uint8 *bytes,
                            size_t length, SDL_AtomicInt *cancel)
{
    int ended;
    Uint16 handle = find_descriptor(characteristic, uuid, cancel, &ended);
    if (!handle)
        return ended;
    return write_handle(characteristic->device, characteristic->link, handle, bytes, length, true, cancel);
}

static SDL_BLEUUID short_uuid(Uint16 value)
{
    SDL_BLEUUID uuid;
    Uint8 bytes[2];
    put16(bytes, value);
    uuid_in(bytes, 2, &uuid);
    return uuid;
}

/* --- the Switch 2 driver's calls --- */

bool SDL_BLEGATT_Init(void)
{
    return true;
}

void SDL_BLEGATT_Quit(void)
{
}

bool SDL_BLEGATT_InitThread(void)
{
    return true;
}

void SDL_BLEGATT_QuitThread(void)
{
}

bool ble_linked(Uint64 address)
{
    bool found = false;
    SDL_LockSpinlock(&links_lock);
    for (SDL_BLEGATTDevice *device = links; device && !found; device = device->next)
        found = device->address == address;
    SDL_UnlockSpinlock(&links_lock);
    return found;
}

SDL_BLEGATTDevice *SDL_BLEGATT_OpenDevice(Uint64 address, SDL_AtomicInt *cancel)
{
    SDL_BLEGATTDevice *device = SDL_calloc(1, sizeof(*device));
    if (!device)
        return NULL;
    device->address = address;
    device->fd = -1;
    device->refs = 1;
    device->mtu = MTU_DEFAULT;
    device->lock = SDL_CreateMutex();
    device->changed = SDL_CreateCondition();
    if (!device->lock || !device->changed) {
        free_device(device);
        return NULL;
    }
    SDL_LockSpinlock(&links_lock);
    device->next = links;
    links = device;
    SDL_UnlockSpinlock(&links_lock);

    if (bring_up(device, false, ble_ticks() + OPEN_MS, cancel)) {
        SDL_Thread *thread = SDL_CreateThread(read_link, "BLE link", device);
        if (thread) {
            SDL_DetachThread(thread);
            return device;
        }
        close(device->fd);
    }
    unlink_device(device);
    free_device(device);
    return NULL;
}

SDL_BLEGATTSession *SDL_BLEGATT_OpenSession(SDL_BLEGATTDevice *device, SDL_AtomicInt *cancel)
{
    SDL_BLEGATTSession *session = SDL_calloc(1, sizeof(*session));
    (void)cancel;
    if (session) {
        SDL_LockMutex(device->lock);
        device->refs++;
        device->sessions++;
        SDL_BroadcastCondition(device->changed);
        SDL_UnlockMutex(device->lock);
        session->device = device;
    }
    return session;
}

void SDL_BLEGATT_CloseSession(SDL_BLEGATTSession *session)
{
    if (!session)
        return;
    SDL_LockMutex(session->device->lock);
    session->device->sessions--;
    SDL_UnlockMutex(session->device->lock);
    let_go(session->device);
    SDL_free(session);
}

bool SDL_BLEGATT_IsPaired(SDL_BLEGATTDevice *device)
{
    struct ble_peer peer;
    return ble_bus_peer(device->address, &peer) && peer.paired;
}

bool SDL_BLEGATT_IsConnected(SDL_BLEGATTDevice *device)
{
    SDL_LockMutex(device->lock);
    bool up = device->up;
    SDL_UnlockMutex(device->lock);
    return up;
}

SDL_BLEGATTService *SDL_BLEGATT_FindService(SDL_BLEGATTDevice3 *device3, const struct _GUID *uuids, int nuuids, int attempts,
                                            const char *label, SDL_AtomicInt *cancel)
{
    SDL_BLEGATTDevice *device = (SDL_BLEGATTDevice *)device3;
    for (int attempt = 0; attempt < attempts && !canceled(cancel); attempt++) {
        for (int waited = 0; attempt && waited < 500 && !canceled(cancel); waited += SLICE_MS)
            SDL_Delay(SLICE_MS);
        for (int i = 0; i < nuuids && !canceled(cancel); i++) {
            SDL_BLEUUID uuid = uuid_of(&uuids[i]);
            SDL_BLEGATTService *service = find_service(device, &uuid, cancel);
            if (service)
                return service;
        }
    }
    SDL_LogDebug(SDL_LOG_CATEGORY_INPUT, "BLE: %s has no such service after %d tries", label ? label : "the device", attempts);
    return NULL;
}

/* Windows asks the link for a connection interval of its own here. On the box
   the interval is the one the kernel gives every LE link, which the image
   sets for controllers (box-install/padforge-embedded-bluez.conf), and a
   program without the right to configure the radio cannot ask for another. */
void SDL_BLEGATT_RequestThroughput(SDL_BLEGATTDevice *device)
{
    (void)device;
}

SDL_BLEGATTCharacteristic *SDL_BLEGATT_FindCharacteristic(SDL_BLEGATTService *service, const struct _GUID *guid,
                                                          SDL_AtomicInt *cancel)
{
    SDL_BLEUUID uuid = uuid_of(guid);
    return find_characteristic(service, &uuid, cancel);
}

/* Completed counts, whatever the answer: a write to a link that dropped
   completes on Windows too, as unreachable */
bool SDL_BLEGATT_WriteCharacteristic(SDL_BLEGATTCharacteristic *characteristic, const Uint8 *bytes, int length,
                                     bool prefer_response, SDL_AtomicInt *cancel)
{
    int ended = write_handle(characteristic->device, characteristic->link, characteristic->handle, bytes, (size_t)length,
                             prefer_response && (characteristic->properties & PROPERTY_WRITE), cancel);
    return ended >= 0 || ended == LINK_DOWN;
}

bool SDL_BLEGATT_EnableNotifications(SDL_BLEGATTCharacteristic *characteristic, SDL_AtomicInt *cancel)
{
    static const Uint8 notify[2] = { SDL_BLE_CCCD_NOTIFY, 0 };
    SDL_BLEUUID uuid = short_uuid(TYPE_CCCD);
    return write_descriptor(characteristic, &uuid, notify, sizeof(notify), cancel) == 0;
}

bool SDL_BLEGATT_WriteDescriptorValue(SDL_BLEGATTCharacteristic *characteristic, const struct _GUID *descriptor_uuid,
                                      const Uint8 *bytes, int length, SDL_AtomicInt *cancel)
{
    SDL_BLEUUID uuid = uuid_of(descriptor_uuid);
    return write_descriptor(characteristic, &uuid, bytes, (size_t)length, cancel) == 0;
}

/* A callback goes with the link its characteristic was found on, as a
   ValueChanged delegate goes with its characteristic. Under the lock. */
static bool attach_registration(SDL_BLEGATTCharacteristic *characteristic, struct registration *to,
                                struct EventRegistrationToken *token)
{
    SDL_BLEGATTDevice *device = characteristic->device;
    if (!device->up || device->link != characteristic->link)
        return false;
    to->handle = characteristic->handle;
    to->link = characteristic->link;
    to->token = token->value = ++device->tokens;
    return true;
}

void *SDL_BLEGATT_AddValueHandler(SDL_BLEGATTCharacteristic *characteristic, SDL_BLEGATT_ValueCallback callback, void *userdata,
                                  int index, struct EventRegistrationToken *token)
{
    SDL_BLEGATTDevice *device = characteristic->device;
    struct registration *to = SDL_calloc(1, sizeof(*to));
    if (!to)
        return NULL;
    to->call = callback;
    to->userdata = userdata;
    to->index = index;
    SDL_LockMutex(device->lock);
    bool attached = attach_registration(characteristic, to, token);
    if (attached) {
        /* The device keeps it, since the driver may add it again */
        to->next = device->registrations;
        device->registrations = to;
    }
    SDL_UnlockMutex(device->lock);
    if (!attached) {
        SDL_free(to);
        return NULL;
    }
    return to;
}

bool SDL_BLEGATT_ReAddValueHandler(SDL_BLEGATTCharacteristic *characteristic, void *handler, struct EventRegistrationToken *token)
{
    SDL_BLEGATTDevice *device = characteristic->device;
    SDL_LockMutex(device->lock);
    bool attached = handler && attach_registration(characteristic, handler, token);
    SDL_UnlockMutex(device->lock);
    return attached;
}

static Sint64 add_watch(SDL_BLEGATTDevice *device, SDL_AtomicInt *lost)
{
    Sint64 token = 0;
    SDL_LockMutex(device->lock);
    for (int i = 0; i < MAX_WATCHES && !token; i++) {
        if (!device->watches[i].lost) {
            device->watches[i].lost = lost;
            token = device->watches[i].token = ++device->tokens;
        }
    }
    if (!device->up)
        SDL_SetAtomicInt(lost, 1);
    SDL_UnlockMutex(device->lock);
    return token;
}

void *SDL_BLEGATT_AddStatusHandler(SDL_BLEGATTDevice *device, SDL_AtomicInt *lost, struct EventRegistrationToken *token)
{
    token->value = add_watch(device, lost);
    return token->value ? device : NULL;
}

/* --- what winrt/winrt.h names --- */

HRESULT ble_device_interface(void *device, void **out)
{
    hold(device);
    (*out) = device;
    return 0;
}

void ble_device_release(void *device)
{
    if (device)
        let_go(device);
}

void ble_device_unwatch(void *data, Sint64 token)
{
    SDL_BLEGATTDevice *device = data;
    if (!device || !token)
        return;
    SDL_LockMutex(device->lock);
    for (int i = 0; i < MAX_WATCHES; i++) {
        if (device->watches[i].lost && device->watches[i].token == token)
            SDL_zero(device->watches[i]);
    }
    SDL_UnlockMutex(device->lock);
}

void ble_service_release(void *data)
{
    SDL_BLEGATTService *service = data;
    if (service) {
        let_go(service->device);
        SDL_free(service);
    }
}

void ble_characteristic_release(void *data)
{
    SDL_BLEGATTCharacteristic *characteristic = data;
    if (characteristic) {
        let_go(characteristic->device);
        SDL_free(characteristic);
    }
}

void ble_characteristic_unwatch(void *data, Sint64 token)
{
    SDL_BLEGATTCharacteristic *characteristic = data;
    if (!characteristic || !token)
        return;
    SDL_LockMutex(characteristic->device->lock);
    for (struct registration *to = characteristic->device->registrations; to; to = to->next) {
        if (to->token == token)
            to->handle = 0;
    }
    SDL_UnlockMutex(characteristic->device->lock);
}

/* --- the generic driver's calls --- */

static void drop_characteristics(SDL_BLEGATTLink *link)
{
    SDL_BLEGATTDevice *device = link->device;
    SDL_LockMutex(device->lock);
    for (struct registration *to = device->registrations; to; to = to->next)
        to->handle = 0;
    SDL_UnlockMutex(device->lock);
    for (int i = 0; i < SDL_BLE_MAX_CHARS; i++) {
        ble_characteristic_release(link->characteristics[i]);
        link->characteristics[i] = NULL;
        link->registered[i] = false;
    }
    link->count = 0;
}

SDL_BLEGATTLink *SDL_BLEGATT_Open(Uint64 address, SDL_AtomicInt *lost, SDL_AtomicInt *cancel, bool *bonded, bool *retained)
{
    SDL_BLEGATTDevice *device;
    SDL_BLEGATTLink *link = SDL_calloc(1, sizeof(*link));
    (*bonded) = (*retained) = false;
    if (!link)
        return NULL;
    device = SDL_BLEGATT_OpenDevice(address, cancel);
    if (!device) {
        SDL_free(link);
        return NULL;
    }
    link->device = device;
    link->session = SDL_BLEGATT_OpenSession(device, cancel);
    link->watch = add_watch(device, lost);
    (*retained) = true;
    (*bonded) = SDL_BLEGATT_IsPaired(device);
    return link;
}

bool SDL_BLEGATT_Pair(SDL_BLEGATTLink *link, SDL_AtomicInt *cancel)
{
    return ble_bus_pair(link->device->address, OPEN_MS, cancel);
}

bool SDL_BLEGATT_RemoveBond(SDL_BLEGATTLink *link, SDL_AtomicInt *cancel)
{
    return ble_bus_unpair(link->device->address, cancel);
}

/* The first service gets up to 10 tries 500 ms apart, its other UUID first
   when the family has one, and the others one try each */
bool SDL_BLEGATT_Discover(SDL_BLEGATTLink *link, const SDL_BLEFamily *family, bool *found, Uint8 *properties, SDL_AtomicInt *cancel)
{
    SDL_BLEGATTService *services[SDL_BLE_MAX_SERVICES] = { NULL };

    drop_characteristics(link);
    for (int i = 0; i < family->ncharacteristics; i++) {
        found[i] = false;
        properties[i] = 0;
    }
    for (int attempt = 0; attempt < 10 && !services[0] && !canceled(cancel); attempt++) {
        for (int waited = 0; attempt && waited < 500 && !canceled(cancel); waited += SLICE_MS)
            SDL_Delay(SLICE_MS);
        if (family->has_alternate)
            services[0] = find_service(link->device, &family->alternate, cancel);
        if (!services[0])
            services[0] = find_service(link->device, &family->services[0], cancel);
    }
    if (!services[0])
        return false;
    for (int i = 1; i < family->nservices; i++)
        services[i] = find_service(link->device, &family->services[i], cancel);

    link->count = family->ncharacteristics;
    for (int i = 0; i < family->ncharacteristics; i++) {
        SDL_BLEGATTService *service = services[family->characteristics[i].service];
        if (service)
            link->characteristics[i] = find_characteristic(service, &family->characteristics[i].uuid, cancel);
        if (link->characteristics[i]) {
            found[i] = true;
            properties[i] = link->characteristics[i]->properties;
        }
    }
    for (int i = 0; i < SDL_BLE_MAX_SERVICES; i++)
        ble_service_release(services[i]);
    return true;
}

static SDL_BLEGATTCharacteristic *characteristic_of(SDL_BLEGATTLink *link, int index)
{
    return index >= 0 && index < link->count ? link->characteristics[index] : NULL;
}

SDL_BLEStatus SDL_BLEGATT_Subscribe(SDL_BLEGATTLink *link, int index, Uint8 cccd, Uint8 *protocol_error,
                                    SDL_BLEGATT_ValueCallback callback, void *userdata, SDL_AtomicInt *cancel)
{
    SDL_BLEGATTCharacteristic *characteristic = characteristic_of(link, index);
    const Uint8 value[2] = { cccd, 0 };
    SDL_BLEUUID uuid = short_uuid(TYPE_CCCD);
    int ended;

    (*protocol_error) = 0;
    if (!characteristic)
        return SDL_BLE_STATUS_FAILED;
    if (!link->registered[index]) {
        struct EventRegistrationToken token;
        if (!SDL_BLEGATT_AddValueHandler(characteristic, callback, userdata, index, &token))
            return SDL_BLE_STATUS_UNREACHABLE;
        link->registered[index] = true;
    }
    ended = write_descriptor(characteristic, &uuid, value, sizeof(value), cancel);
    if (ended > 0) {
        (*protocol_error) = (Uint8)ended;
        return SDL_BLE_STATUS_PROTOCOL_ERROR;
    }
    return ended == 0 ? SDL_BLE_STATUS_SUCCESS : ended == LINK_DOWN ? SDL_BLE_STATUS_UNREACHABLE : SDL_BLE_STATUS_FAILED;
}

bool SDL_BLEGATT_Read(SDL_BLEGATTLink *link, int index, Uint8 *data, size_t *length, SDL_AtomicInt *cancel)
{
    SDL_BLEGATTCharacteristic *characteristic = characteristic_of(link, index);
    size_t room = *length, got = 0;
    if (!characteristic)
        return false;
    for (;;) {
        Uint8 ask[5] = { got ? ATT_READ_BLOB : ATT_READ }, answer[MTU_ASKED];
        int size = sizeof(answer), ended;
        put16(&ask[1], characteristic->handle);
        put16(&ask[3], (Uint16)got);
        ended = request(characteristic->device, characteristic->link, ask, got ? 5 : 3, answer, &size, cancel);
        /* A value that ends with a full packet has nothing after it */
        if (ended > 0 && got)
            break;
        if (ended != 0)
            return false;
        if (got + (size_t)(size - 1) > room)
            return false;
        SDL_memcpy(data + got, &answer[1], (size_t)(size - 1));
        got += (size_t)(size - 1);
        if (size < most_of(characteristic->device))
            break;
    }
    (*length) = got;
    return true;
}

bool SDL_BLEGATT_Write(SDL_BLEGATTLink *link, int index, const Uint8 *data, size_t length, bool response, SDL_AtomicInt *cancel)
{
    SDL_BLEGATTCharacteristic *characteristic = characteristic_of(link, index);
    return characteristic && write_handle(characteristic->device, characteristic->link, characteristic->handle, data, length,
                                          response && (characteristic->properties & PROPERTY_WRITE), cancel) == 0;
}

void SDL_BLEGATT_Close(SDL_BLEGATTLink *link)
{
    if (!link)
        return;
    ble_device_unwatch(link->device, link->watch);
    drop_characteristics(link);
    SDL_BLEGATT_CloseSession(link->session);
    let_go(link->device);
    SDL_free(link);
}
