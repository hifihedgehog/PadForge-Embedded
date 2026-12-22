/* The Oculus Rift DK1's head tracker. On Windows the SDL fork's driver reads
   it (src/joystick/hidapi/SDL_hidapi_riftdk1.c at a322fcfced). On Linux that
   driver claims nothing, since OpenHMD drives the tracker there. The box has
   no OpenHMD, so this file does the driver's work around the same two
   sources, SDL_hidapi_riftdk1_proto.c and SDL_hidapi_riftdk1_fusion.c, which
   make no system call.

   As in the driver, the tracker sends while its keep-alive is written, and
   the orientation runs on whether or not the joystick is open. The joystick
   has an accelerometer, a gyroscope, and axes 0 to 2 for yaw, pitch and
   roll. The driver opens the one collection that holds the tracker's
   reports, since Windows makes a device of each. Linux gives one hidraw node
   for all of them, so there is none to choose.

   udev opens the node to the box (70-padforge-embedded.rules). */
#include "sdlbox.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/hidraw.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/inotify.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>

#include "SDL_hidapi_riftdk1_proto.h"

/* usb_ids.h 205 and 206 */
#define OCULUS 0x2833
#define RIFT_DK1 0x0001
/* USB_PACKET_LENGTH, SDL_hidapijoystick_c.h */
#define PACKET 64

#define SDL_HINT_JOYSTICK_HIDAPI_RIFT_DK1 "SDL_JOYSTICK_HIDAPI_RIFT_DK1"

/* A node can be there before udev has opened it to the box, so a tracker
   that does not open is tried again. The times are in milliseconds. */
#define RETRY 100
#define RETRY_FOR 2000
/* A read of the watch costs more than the rest of an idle look. */
#define WATCH_EVERY 10

struct tracker
{
    struct pad pad; /* its first member, so a pad's pointer is its tracker's */
    struct tracker *next;
    int number, fd; /* the node's */
    SDL_RiftDK1Session session;
};

static const SDL_VirtualJoystickSensorDesc sensors[] = { { SDL_SENSOR_ACCEL, 1000.0f }, { SDL_SENSOR_GYRO, 1000.0f } };

/* Under SDL's joystick lock. */
static struct tracker *trackers;
static bool enabled;
static uint64_t retry_until, retry_at;

static int watch = -1;
static uint64_t watch_at;
/* Set by a hint's callback and by the watch, on whichever thread. */
static int changed;
/* 1 while a tracker is open or being tried. Written under the lock. */
static int busy;

static uint64_t clock_now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000 + (uint64_t)t.tv_nsec / 1000000;
}

static int get_feature(void *userdata, uint8_t *data, size_t length)
{
    return ioctl(((struct tracker *)userdata)->fd, HIDIOCGFEATURE(length), data);
}

static bool set_feature(void *userdata, const uint8_t *data, size_t length)
{
    return ioctl(((struct tracker *)userdata)->fd, HIDIOCSFEATURE(length), data) >= 0;
}

static SDL_RiftDK1Sink sink_of(struct tracker *t)
{
    SDL_RiftDK1Sink sink = { t, get_feature, set_feature };
    return sink;
}

static void give_axes(struct pad *pad, SDL_Joystick *joystick)
{
    const struct tracker *t = (const struct tracker *)pad;
    for (int i = 0; i < SDL_RIFTDK1_AXES; i++)
        SDL_SetJoystickVirtualAxis(joystick, i, t->session.axes[i]);
}

/* One look at an open tracker, in the order of the driver's update
   (HIDAPI_DriverRiftDK1_UpdateDevice). False when the tracker left. */
static bool step(struct tracker *t, uint64_t now)
{
    SDL_Joystick *joystick = SDL_GetJoystickFromID(t->pad.id);
    SDL_RiftDK1Sink sink = sink_of(t);
    uint8_t data[PACKET];
    ssize_t size;
    while ((size = read(t->fd, data, sizeof data)) > 0) {
        SDL_RiftDK1Report report;
        SDL_RiftDK1Event events[SDL_RIFTDK1_MAX_SAMPLES + 1];
        if (!SDL_RiftDK1_DecodeReport(data, (size_t)size, &report))
            continue;
        int count = SDL_RiftDK1_HandleReport(&t->session, &report, events);
        for (int i = 0; joystick && i < count; i++) {
            uint64_t time = events[i].time_us * 1000;
            SDL_SendJoystickVirtualSensorData(joystick, SDL_SENSOR_ACCEL, time, events[i].accel, 3);
            SDL_SendJoystickVirtualSensorData(joystick, SDL_SENSOR_GYRO, time, events[i].gyro, 3);
        }
    }
    if (size < 0 && errno != EAGAIN && errno != EINTR)
        return false;
    SDL_RiftDK1_Update(&t->session, now, &sink);
    return true;
}

static void close_tracker(struct tracker *t)
{
    pad_detach(&t->pad);
    close(t->fd);
    free(t);
}

/* Whether a node is a tracker's. Other makers use its ids, so the driver asks
   for the maker's name (SDL_RiftDK1_IsManufacturer). The kernel names a USB
   HID device by its maker, a space and its product. */
static bool is_tracker(int number)
{
    const size_t length = sizeof SDL_RIFTDK1_MANUFACTURER - 1;
    char path[64], text[1024];
    unsigned int bus, vendor, product;
    snprintf(path, sizeof path, "/sys/class/hidraw/hidraw%d/device/uevent", number);
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0)
        return false;
    ssize_t n = read(fd, text, sizeof text - 1);
    close(fd);
    if (n <= 0)
        return false;
    text[n] = 0;
    const char *id = strstr(text, "HID_ID="), *name = strstr(text, "HID_NAME=");
    if (!id || !name || sscanf(id, "HID_ID=%x:%x:%x", &bus, &vendor, &product) != 3)
        return false;
    name += sizeof "HID_NAME=" - 1;
    return vendor == OCULUS && product == RIFT_DK1 && !strncmp(name, SDL_RIFTDK1_MANUFACTURER, length)
           && (name[length] == ' ' || name[length] == '\n');
}

/* The name and the type are the driver's (HIDAPI_DriverRiftDK1_InitDevice). */
static bool open_tracker(int number, uint64_t now)
{
    char path[32];
    snprintf(path, sizeof path, "/dev/hidraw%d", number);
    int fd = open(path, O_RDWR | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0)
        return false;
    struct tracker *t = calloc(1, sizeof *t);
    if (!t) {
        close(fd);
        return false;
    }
    t->fd = fd;
    t->number = number;
    snprintf(t->pad.name, sizeof t->pad.name, "Oculus Rift DK1");
    t->pad.path = keep_text(path);
    t->pad.vendor = OCULUS;
    t->pad.product = RIFT_DK1;
    t->pad.axes = SDL_RIFTDK1_AXES;
    t->pad.sensors = sizeof sensors / sizeof *sensors;
    t->pad.sensor_list = sensors;
    t->pad.update = give_axes;
    SDL_RiftDK1Sink sink = sink_of(t);
    SDL_RiftDK1_Start(&t->session, now, &sink);
    if (!pad_attach(&t->pad)) {
        close(fd);
        free(t);
        return false;
    }
    t->next = trackers;
    trackers = t;
    return true;
}

static bool is_open(int number)
{
    for (const struct tracker *t = trackers; t; t = t->next)
        if (t->number == number)
            return true;
    return false;
}

/* Opens the trackers that are there. False when one did not open. */
static bool open_trackers(uint64_t now)
{
    bool all = true;
    DIR *nodes = opendir("/sys/class/hidraw");
    if (!nodes)
        return true;
    for (struct dirent *e; (e = readdir(nodes));) {
        int number;
        if (sscanf(e->d_name, "hidraw%d", &number) == 1 && !is_open(number) && is_tracker(number)
            && !open_tracker(number, now))
            all = false;
    }
    closedir(nodes);
    return all;
}

static void hint_changed(void *userdata, const char *name, const char *old_value, const char *new_value)
{
    (void)userdata;
    (void)name;
    (void)old_value;
    (void)new_value;
    __atomic_store_n(&changed, 1, __ATOMIC_RELEASE);
}

/* The hints' callbacks run once as they are added, so the first look opens a
   tracker that is there now. SDL_Quit drops the callbacks. */
void riftdk1_start(void)
{
    if (watch < 0)
        watch = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
    if (watch < 0 || inotify_add_watch(watch, "/dev", IN_CREATE | IN_ATTRIB) < 0) {
        SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "Rift DK1: no watch on /dev, so none is read");
        return;
    }
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_HIDAPI_RIFT_DK1, hint_changed, NULL);
    SDL_AddHintCallback(SDL_HINT_JOYSTICK_HIDAPI, hint_changed, NULL);
    riftdk1_look();
}

/* Takes what the watch saw. A HID node that came or whose access changed is a
   reason to look for trackers. */
static void read_watch(void)
{
    char events[4096] __attribute__((aligned(__alignof__(struct inotify_event))));
    ssize_t n;
    while ((n = read(watch, events, sizeof events)) > 0)
        for (ssize_t at = 0; at < n;) {
            const struct inotify_event *e = (const struct inotify_event *)(events + at);
            if (e->len && !strncmp(e->name, "hidraw", 6))
                __atomic_store_n(&changed, 1, __ATOMIC_RELEASE);
            at += (ssize_t)(sizeof *e + e->len);
        }
}

/* With no tracker and nothing new, this is one read of the clock. The hint is
   read as the driver's IsEnabled reads it. */
void riftdk1_look(void)
{
    if (watch < 0)
        return;
    uint64_t now = clock_now();
    if (now >= __atomic_load_n(&watch_at, __ATOMIC_RELAXED)) {
        __atomic_store_n(&watch_at, now + WATCH_EVERY, __ATOMIC_RELAXED);
        read_watch();
    }
    if (!__atomic_load_n(&changed, __ATOMIC_ACQUIRE) && !__atomic_load_n(&busy, __ATOMIC_RELAXED))
        return;
    SDL_LockJoysticks();
    if (__atomic_exchange_n(&changed, 0, __ATOMIC_ACQ_REL)) {
        enabled = SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI_RIFT_DK1, SDL_GetHintBoolean(SDL_HINT_JOYSTICK_HIDAPI, true));
        retry_until = now + RETRY_FOR;
        retry_at = now;
    }
    for (struct tracker **p = &trackers; *p;) {
        struct tracker *t = *p;
        if (enabled && step(t, now)) {
            p = &t->next;
            continue;
        }
        (*p) = t->next;
        close_tracker(t);
    }
    if (!enabled) {
        retry_until = 0;
    } else if (retry_until && now >= retry_at) {
        retry_at = now + RETRY;
        if (open_trackers(now)) {
            retry_until = 0;
        } else if (now >= retry_until) {
            retry_until = 0;
            SDL_LogWarn(SDL_LOG_CATEGORY_INPUT, "Rift DK1: a tracker is connected and does not open");
        }
    }
    __atomic_store_n(&busy, trackers || retry_until, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}

void riftdk1_stop(void)
{
    SDL_LockJoysticks();
    while (trackers) {
        struct tracker *t = trackers;
        trackers = t->next;
        close_tracker(t);
    }
    retry_until = 0;
    __atomic_store_n(&busy, 0, __ATOMIC_RELAXED);
    SDL_UnlockJoysticks();
}
