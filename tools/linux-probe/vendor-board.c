/* Stand-ins for the USB devices that SDL's Windows build reads through
   libusb and the box reads itself (tools/box/sdlbox/vendorusb.c),
   and for the Creative Prodikeys, whose music keys the box's SDL reads
   through hidraw. Raw Gadget serves one on dummy_hcd's second controller,
   which connects it to the board's own USB host.

   Each behaves as the SDL fork's protocol sources and vendor rules describe
   it at 7bd9f13988 (src/joystick/hidapi/SDL_hidapi_*_proto.h,
   src/hidapi/SDL_hidapi_vendorusb.c):

     ergodex    the Ergodex DX1, a keyboard on interface 0 and the pad on 1,
                with the descriptors of ergodex-dx1-linux.
                It answers the DEVICE request, and it sends nothing else until
                every key is set and the pad is enabled in test mode.
     chmfp      the CH Products Multi-Function Panel
     tacx1904   a Tacx T1904 or T1932. It answers each frame of the host with
     tacx1932   its data reply and the version request with the brake's, and
                reports no cadence before that request.
     trackir2   a NaturalPoint TrackIR 2 or 3. It answers 17 01, and it sends
     trackir3   100 frames a second while its video and infrared are on.
     prodikeys  the Creative Prodikeys PC-MIDI, its typing keys on interface 0
                and its music keys on 1. It sends no music key before output
                report 6. Its descriptor is made up, and like the keyboard's
                own it declares 16 bits of report 4, where 24 are sent.
     p5glove0   the P5 Glove, its own reports on interface 0 or 1 and a mouse
     p5glove1   on the other, since no source records which is which.
                Both descriptors are made up, and the mouse never moves.

   Lines on standard input, with every number in hex:

     send BYTE...        one packet on the pad's IN endpoint
     set OFFSET BYTE...  changes the data reply of a Tacx
     length N            makes that reply N bytes long
     mute 1              answers nothing, until mute 0
     deaf 1              takes one more output and then none, until deaf 0
     dot X Y R           the square of 2R + 1 pixels at X, Y that a TrackIR
                         sees, or none with no numbers
     state               prints what the host has set up

   Usage: vendor-board DEVICE [CONTROLLER [SIZE]]     dummy_udc.1 unless
   given. SIZE is the packet of a Tacx's or a TrackIR's bulk endpoints, 40
   (64 bytes) unless given, and 0 makes them interrupt endpoints of 64 bytes,
   since no source records their type. It is also the packet of the glove's
   reports, which no source records either.

   Run as root with raw_gadget loaded and dummy_hcd loaded with num=2. The
   program ends when its input does, and the device disconnects. */
#include <errno.h>
#include <fcntl.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>

struct io
{
    struct usb_raw_ep_io head;
    uint8_t data[256];
};

static int gadget;
static uint8_t in_address, out_address;
static int in_ep = -1, out_ep = -1;
static uint32_t out_packet; /* a read holds one packet, since a full one ends no longer read */

static struct usb_device_descriptor device = {
    .bLength = USB_DT_DEVICE_SIZE, .bDescriptorType = USB_DT_DEVICE, .bcdUSB = 0x0110, .bMaxPacketSize0 = 64,
    .bcdDevice = 0x0101, .bNumConfigurations = 1,
};
static uint8_t configuration[256] = { USB_DT_CONFIG_SIZE, USB_DT_CONFIG, 0, 0, 0, 1, 0, 0x80, 50 };
static size_t configured = USB_DT_CONFIG_SIZE;
static const uint8_t *report[2];
static size_t report_size[2];

/* What a device is told and holds, under the lock. */
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t queued = PTHREAD_COND_INITIALIZER, hears = PTHREAD_COND_INITIALIZER;
static struct { uint8_t data[256]; size_t length; } queue[256];
static unsigned int first, last;
static bool mute, deaf, ready, video, infrared, versioned;
static uint64_t keys_set;
static int commands;
static uint8_t reply[64], frame[256];
static size_t reply_length = 64, frame_length;

/* The first data reply of the T1932 capture in the fork's test
   (test/testtacx_captures.h, line 2 of tacx_trainer_debug.log). */
static const uint8_t data_reply[64] = {
    0x0e, 0xa9, 0x0e, 0x00, 0x00, 0x02, 0x00, 0x00, 0x0c, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x0d, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x03, 0x13, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x0f, 0x04, 0x0f, 0x04, 0x6b, 0xf3, 0x00, 0x00, 0x00, 0x00, 0x02, 0x55, 0x64
};

static const uint8_t ergodex_keys[] = {
    0x05, 0x01, 0x09, 0x06, 0xa1, 0x01, 0x05, 0x07, 0x19, 0xe0, 0x29, 0xe7, 0x15, 0x00, 0x25, 0x01, 0x75, 0x01, 0x95, 0x08, 0x81, 0x02,
    0x95, 0x01, 0x75, 0x08, 0x81, 0x03, 0x95, 0x06, 0x75, 0x08, 0x15, 0x00, 0x25, 0x6a, 0x19, 0x00, 0x29, 0x6a, 0x81, 0x00, 0xc0
};

/* Consumer keys as report 1, sleep as 2, and a vendor collection with the
   notes as 3, the extra keys as 4 and the start as output 6. */
static const uint8_t music_keys[] = {
    0x05, 0x0c, 0x09, 0x01, 0xa1, 0x01, 0x85, 0x01, 0x15, 0x00, 0x25, 0x01, 0x19, 0xb0, 0x29, 0xc7, 0x75, 0x01, 0x95, 0x18, 0x81, 0x02, 0xc0,
    0x05, 0x01, 0x09, 0x80, 0xa1, 0x01, 0x85, 0x02, 0x19, 0x81, 0x29, 0x83, 0x95, 0x03, 0x81, 0x02, 0x95, 0x05, 0x81, 0x01, 0xc0,
    0x06, 0x00, 0xff, 0x09, 0x01, 0xa1, 0x01, 0x85, 0x03, 0x26, 0xff, 0x00, 0x75, 0x08, 0x95, 0x06, 0x09, 0x02, 0x81, 0x02,
    0x85, 0x04, 0x25, 0x01, 0x75, 0x01, 0x95, 0x10, 0x09, 0x03, 0x81, 0x02,
    0x85, 0x06, 0x26, 0xff, 0x00, 0x75, 0x08, 0x95, 0x02, 0x09, 0x04, 0x91, 0x02, 0xc0
};

/* The glove's report 1, on the page and usage of Windows' own dump
   (doc/usb-dump.txt of libp5glove 039ee24), and a mouse. */
static const uint8_t glove[] = {
    0x06, 0x8c, 0x00, 0x09, 0x01, 0xa1, 0x01, 0x85, 0x01, 0x15, 0x00, 0x26, 0xff, 0x00, 0x75, 0x08, 0x95, 0x17, 0x09, 0x02, 0x81, 0x02, 0xc0
};
static const uint8_t mouse[] = {
    0x05, 0x01, 0x09, 0x02, 0xa1, 0x01, 0x09, 0x01, 0xa1, 0x00, 0x05, 0x09, 0x19, 0x01, 0x29, 0x03, 0x15, 0x00, 0x25, 0x01, 0x95, 0x03,
    0x75, 0x01, 0x81, 0x02, 0x95, 0x01, 0x75, 0x05, 0x81, 0x01, 0x05, 0x01, 0x09, 0x30, 0x09, 0x31, 0x15, 0x81, 0x25, 0x7f, 0x75, 0x08,
    0x95, 0x02, 0x81, 0x06, 0xc0, 0xc0
};

static void die(const char *what)
{
    perror(what);
    exit(1);
}

static void add(const uint8_t *bytes, size_t length)
{
    memcpy(configuration + configured, bytes, length);
    configured += length;
}

static void add_interface(uint8_t endpoints, uint8_t class, uint8_t protocol, const uint8_t *hid, size_t hid_size)
{
    uint8_t number = configuration[4]++;
    add((uint8_t[]){ USB_DT_INTERFACE_SIZE, USB_DT_INTERFACE, number, 0, endpoints, class, 0, protocol, 0 }, USB_DT_INTERFACE_SIZE);
    if (hid) {
        add((uint8_t[]){ 9, 0x21, 0x10, 0x01, 0, 1, 0x22, (uint8_t)hid_size, 0 }, 9);
        report[number] = hid;
        report_size[number] = hid_size;
    }
}

static void add_endpoint(uint8_t address, uint8_t type, uint8_t size)
{
    add((uint8_t[]){ USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, address, type, size, 0, type == USB_ENDPOINT_XFER_INT }, USB_DT_ENDPOINT_SIZE);
}

/* Queues a packet for the host. The caller holds the lock. */
static void push(const uint8_t *data, size_t length)
{
    if (last - first == sizeof queue / sizeof queue[0])
        return;
    memcpy(queue[last % 256].data, data, length);
    queue[last++ % 256].length = length;
    pthread_cond_signal(&queued);
}

static void *send_queue(void *unused)
{
    (void)unused;
    for (;;) {
        struct io io = { .head = { .ep = (uint16_t)in_ep } };
        pthread_mutex_lock(&lock);
        while (first == last)
            pthread_cond_wait(&queued, &lock);
        io.head.length = (uint32_t)queue[first % 256].length;
        memcpy(io.data, queue[first++ % 256].data, io.head.length);
        pthread_mutex_unlock(&lock);
        if (ioctl(gadget, USB_RAW_IOCTL_EP_WRITE, &io) < 0)
            die("send");
    }
    return NULL;
}

/* A TrackIR's frames, 100 a second. An all-zero stripe ends each. */
static void *send_frames(void *unused)
{
    (void)unused;
    for (;; usleep(10000)) {
        pthread_mutex_lock(&lock);
        if (video && infrared && first == last)
            push(frame, frame_length);
        pthread_mutex_unlock(&lock);
    }
    return NULL;
}

static bool is(const uint8_t *data, int n, int length, uint8_t a, uint8_t b)
{
    return n == length && data[0] == a && data[1] == b;
}

/* One output of the host, under the lock. */
static void take(const uint8_t *data, int n)
{
    commands++;
    if (mute)
        return;
    if (device.idVendor == 0x1603 && n == 16) {
        static const uint8_t answer[16] = { 0x0A, 1, 2, 3, 4, 5, 6, 7, 8, 1, 1 };
        if (data[0] == 0x0A)
            push(answer, sizeof answer);
        for (int slot = 1; data[0] == 0x03 && slot < 16; slot += 3)
            if (data[slot] >= 1 && data[slot] <= 50 && data[slot + 1] == 3)
                keys_set |= 1ULL << (data[slot] - 1);
        if (data[0] == 0x02)
            ready = data[2] == 1 && !data[5] && keys_set == (1ULL << 50) - 1;
    } else if (device.idVendor == 0x3561) {
        uint8_t brake[64] = { [24] = 0x03, [25] = 0x0C, [28] = 0x02, [29] = 0x19 };
        versioned |= is(data, n, 4, 0x02, 0x00);
        if (is(data, n, 4, 0x02, 0x00))
            push(brake, reply_length);
        if (is(data, n, 12, 0x01, 0x08)) {
            uint8_t cadence = reply[44];
            reply[44] = versioned ? cadence : 0;
            push(reply, reply_length);
            reply[44] = cadence;
        }
    } else if (device.idVendor == 0x131D) {
        static const uint8_t info[9] = { 0x09, 0x40, 0x03, 0x00, 0x00, 0x34, 0x5D, 0x03, 0x00 };
        if (is(data, n, 2, 0x17, 0x01))
            push(info, sizeof info);
        if (n == 2 && data[0] == 0x14)
            video = !data[1];
        if (n == 3 && data[0] == 0x10 && data[2] & 0x80)
            infrared = data[1] & 0x80;
    } else if (device.idVendor == 0x041E) {
        ready |= is(data, n, 3, 0x06, 0x01) && data[2] == 0xC1;
    }
}

static void *take_outputs(void *unused)
{
    (void)unused;
    for (;;) {
        struct io io = { .head = { .ep = (uint16_t)out_ep, .length = out_packet } };
        int n = ioctl(gadget, USB_RAW_IOCTL_EP_READ, &io);
        if (n < 0)
            die("output");
        pthread_mutex_lock(&lock);
        take(io.data, n);
        while (deaf)
            pthread_cond_wait(&hears, &lock);
        pthread_mutex_unlock(&lock);
    }
    return NULL;
}

/* A stripe packet: its size, 1C, then a line's number and its first and last
   bright pixel, with the bits above 255 in a fourth byte on a TrackIR 3
   (SDL_hidapi_trackir_proto.c, TrackIR_Stripe). */
static void draw(int x, int y, int r)
{
    bool three = device.idProduct == 0x0155;
    size_t n = 2;
    for (int line = y - r; r >= 0 && line <= y + r; line++) {
        int from = x - r, to = x + r;
        frame[n++] = (uint8_t)line;
        frame[n++] = (uint8_t)from;
        frame[n++] = (uint8_t)to;
        if (three)
            frame[n++] = (uint8_t)((line & 0x100 ? 0x20 : 0) | (from & 0x100 ? 0x80 : 0) | (to & 0x100 ? 0x40 : 0));
    }
    memset(frame + n, 0, 6);
    n += three ? 4 : 3;
    frame[0] = (uint8_t)n;
    frame[1] = 0x1C;
    /* Two bytes follow a stripe packet of this size. */
    frame_length = n == 0x3E ? n + 2 : n;
}

static void *take_lines(void *unused)
{
    char line[1024];
    (void)unused;
    while (fgets(line, sizeof line, stdin)) {
        uint8_t bytes[64] = { 0 };
        int numbers[64], n = 0;
        char *rest = strchr(line, ' ');
        for (char *end; rest && n < 64; rest = end) {
            numbers[n] = (int)strtoul(rest, &end, 16);
            if (end == rest)
                break;
            n++;
        }
        for (int i = 0; i < n; i++)
            bytes[i] = (uint8_t)numbers[i];
        pthread_mutex_lock(&lock);
        if (!strncmp(line, "send", 4) && ready)
            push(bytes, device.idVendor == 0x1603 ? 16 : device.idVendor == 0x068E ? 8 : (size_t)n);
        else if (!strncmp(line, "send", 4))
            printf("not sent, since the host has not set the device up\n");
        else if (!strncmp(line, "set", 3) && n > 1 && numbers[0] + n - 1 <= 64)
            memcpy(reply + numbers[0], bytes + 1, (size_t)n - 1);
        else if (!strncmp(line, "length", 6) && n == 1 && numbers[0] <= 64)
            reply_length = (size_t)numbers[0];
        else if (!strncmp(line, "mute", 4) && n == 1)
            mute = numbers[0];
        else if (!strncmp(line, "deaf", 4) && n == 1) {
            deaf = numbers[0];
            pthread_cond_signal(&hears);
        }
        else if (!strncmp(line, "dot", 3) && (!n || (n == 3 && numbers[2] <= 16)))
            draw(numbers[0], numbers[1], n ? numbers[2] : -1);
        else if (!strncmp(line, "state", 5))
            printf("ready %d, video %d, infrared %d, version asked %d, outputs %d\n", ready, video, infrared, versioned, commands);
        else
            printf("not a line it knows: %s", line);
        pthread_mutex_unlock(&lock);
    }
    exit(0);
}

static void run_thread(void *(*work)(void *))
{
    pthread_t thread;
    if (pthread_create(&thread, NULL, work, NULL))
        die("thread");
}

static void configure(void)
{
    for (size_t at = 0; at < configured; at += configuration[at]) {
        struct usb_endpoint_descriptor endpoint = { 0 };
        if (configuration[at + 1] != USB_DT_ENDPOINT)
            continue;
        memcpy(&endpoint, configuration + at, USB_DT_ENDPOINT_SIZE);
        int handle = ioctl(gadget, USB_RAW_IOCTL_EP_ENABLE, &endpoint);
        if (handle < 0)
            die("endpoint");
        if (endpoint.bEndpointAddress == in_address)
            in_ep = handle;
        if (endpoint.bEndpointAddress == out_address) {
            out_ep = handle;
            out_packet = endpoint.wMaxPacketSize;
        }
    }
    if (ioctl(gadget, USB_RAW_IOCTL_VBUS_DRAW, 50) < 0 || ioctl(gadget, USB_RAW_IOCTL_CONFIGURE, 0) < 0)
        die("configure");
    run_thread(send_queue);
    if (out_address)
        run_thread(take_outputs);
    if (device.idVendor == 0x131D)
        run_thread(send_frames);
}

/* One control request. The controller answers SET_ADDRESS, GET_STATUS and
   the feature requests itself (dummy_hcd.c, handle_control_request). */
static void control(const struct usb_ctrlrequest *request)
{
    struct io io = { .head = { 0 } };
    const void *answer = NULL;
    size_t length = 0;
    bool class = (request->bRequestType & USB_TYPE_MASK) == USB_TYPE_CLASS;
    int kind = request->bRequest == USB_REQ_GET_DESCRIPTOR && !class ? request->wValue >> 8 : 0;
    if (kind == USB_DT_DEVICE) {
        answer = &device;
        length = sizeof device;
    } else if (kind == USB_DT_CONFIG) {
        answer = configuration;
        length = configured;
    } else if (kind == 0x22 && request->wIndex < 2 && report[request->wIndex]) {
        answer = report[request->wIndex];
        length = report_size[request->wIndex];
    } else if (request->bRequest == USB_REQ_SET_CONFIGURATION && !class) {
        if (in_ep < 0)
            configure();
    } else if (class && !(request->bRequestType & USB_DIR_IN)) {
        length = request->wLength; /* SET_IDLE, SET_PROTOCOL and SET_REPORT */
    } else if (class || request->bRequest != USB_REQ_SET_INTERFACE) {
        ioctl(gadget, USB_RAW_IOCTL_EP0_STALL, 0);
        return;
    }
    io.head.length = (uint32_t)(length < request->wLength ? length : request->wLength);
    if (io.head.length > sizeof io.data)
        io.head.length = sizeof io.data;
    if (answer)
        memcpy(io.data, answer, io.head.length);
    if (ioctl(gadget, request->bRequestType & USB_DIR_IN ? USB_RAW_IOCTL_EP0_WRITE : USB_RAW_IOCTL_EP0_READ, &io) < 0)
        perror("control");
}

/* The IDs, interfaces and endpoints of the fork's rules. */
static bool make(const char *name, uint8_t bulk)
{
    static const struct { const char *name; uint16_t vendor, product; } all[] = {
        { "ergodex", 0x1603, 0x0002 }, { "chmfp", 0x068E, 0x00F0 }, { "tacx1904", 0x3561, 0x1904 }, { "tacx1932", 0x3561, 0x1932 },
        { "trackir2", 0x131D, 0x0150 }, { "trackir3", 0x131D, 0x0155 }, { "prodikeys", 0x041E, 0x2801 },
        { "p5glove0", 0x0D7F, 0x0100 }, { "p5glove1", 0x0D7F, 0x0100 }
    };
    size_t i = 0;
    while (strcmp(all[i].name, name))
        if (++i == sizeof all / sizeof all[0])
            return false;
    device.idVendor = all[i].vendor;
    device.idProduct = all[i].product;
    in_address = 0x82;
    out_address = 0x02;
    if (i == 0) {
        add_interface(1, USB_CLASS_HID, 1, ergodex_keys, sizeof ergodex_keys);
        add_endpoint(0x81, USB_ENDPOINT_XFER_INT, 8);
        add_interface(2, USB_CLASS_VENDOR_SPEC, 1, NULL, 0);
        add_endpoint(0x82, USB_ENDPOINT_XFER_INT, 16);
        add_endpoint(0x02, USB_ENDPOINT_XFER_INT, 16);
    } else if (i == 1) {
        in_address = 0x81;
        out_address = 0;
        ready = true;
        add_interface(1, USB_CLASS_VENDOR_SPEC, 0, NULL, 0);
        add_endpoint(0x81, USB_ENDPOINT_XFER_INT, 8);
    } else if (i == 6) {
        out_address = 0x03;
        add_interface(1, USB_CLASS_HID, 1, ergodex_keys, sizeof ergodex_keys);
        add_endpoint(0x81, USB_ENDPOINT_XFER_INT, 8);
        add_interface(2, USB_CLASS_HID, 0, music_keys, sizeof music_keys);
        add_endpoint(0x82, USB_ENDPOINT_XFER_INT, 8);
        add_endpoint(0x03, USB_ENDPOINT_XFER_INT, 8);
    } else if (i > 6) {
        in_address = 0x81;
        out_address = 0;
        ready = true;
        for (size_t number = 0; number < 2; number++) {
            bool own = number == i - 7;
            add_interface(1, USB_CLASS_HID, own ? 0 : 2, own ? glove : mouse, own ? sizeof glove : sizeof mouse);
            add_endpoint(own ? 0x81 : 0x82, USB_ENDPOINT_XFER_INT, own ? bulk : 8);
        }
    } else {
        uint8_t type = bulk ? USB_ENDPOINT_XFER_BULK : USB_ENDPOINT_XFER_INT, size = bulk ? bulk : 64;
        add_interface(2, USB_CLASS_VENDOR_SPEC, 0, NULL, 0);
        add_endpoint(0x02, type, size);
        add_endpoint(0x82, type, size);
    }
    configuration[2] = (uint8_t)configured;
    return true;
}

int main(int argc, char **argv)
{
    struct usb_raw_init init = { .speed = USB_SPEED_FULL };
    setvbuf(stdout, NULL, _IOLBF, 0);
    if (argc < 2 || !make(argv[1], argc > 3 ? (uint8_t)strtoul(argv[3], NULL, 16) : 64)) {
        fprintf(stderr, "ergodex, chmfp, tacx1904, tacx1932, trackir2, trackir3, prodikeys, p5glove0 or p5glove1\n");
        return 2;
    }
    memcpy(reply, data_reply, sizeof reply);
    draw(0, 0, -1);
    strcpy((char *)init.driver_name, "dummy_udc");
    snprintf((char *)init.device_name, sizeof init.device_name, "%s", argc > 2 ? argv[2] : "dummy_udc.1");
    gadget = open("/dev/raw-gadget", O_RDWR);
    if (gadget < 0)
        die("/dev/raw-gadget");
    if (ioctl(gadget, USB_RAW_IOCTL_INIT, &init) < 0)
        die("init");
    if (ioctl(gadget, USB_RAW_IOCTL_RUN, 0) < 0)
        die("run");
    run_thread(take_lines);
    for (;;) {
        struct
        {
            struct usb_raw_event head;
            struct usb_ctrlrequest request;
        } event = { .head = { .length = sizeof event.request } };
        if (ioctl(gadget, USB_RAW_IOCTL_EVENT_FETCH, &event) < 0) {
            if (errno == EINTR)
                continue;
            die("event");
        }
        if (event.head.type == USB_RAW_EVENT_CONTROL)
            control(&event.request);
    }
}
