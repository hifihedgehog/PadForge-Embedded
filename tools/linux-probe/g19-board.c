/* A stand-in for a Logitech G19's screen device, 046d:c229, which the box
   draws on through libusb (tools/box/model/shims/BoxG19.cs). Raw
   Gadget serves it on dummy_hcd's controller, which connects it to the
   board's own USB host.

   Its endpoints are the ones gnome15 and G19USB name (gnome15 1077c89,
   src/pylibg19/g19/g19.py 316-323, G19USB 6016ff8, README.md 120-129): on
   interface 0 bulk OUT 02 for the frames and interrupt IN 81 for the display
   keys, and on interface 1 interrupt IN 83 for the G-keys. No reference
   records the interfaces' class, so they are vendor interfaces, or with
   "hid" interface 0 is a HID one, which the kernel's usbhid takes and the
   box then has to take from it.

   A frame is 154,112 bytes: a 512-byte header and 320 by 240 pixels of 2
   bytes. Each prints one line with its number, whether its header is the one
   the references give, its CRC and its pixels' average color. Lines on
   standard input:

     key BYTE    sends a key report, BYTE in hex and 80, as the G19 sends it
     frame FILE  writes the last whole frame to FILE

   Usage: g19-board [CONTROLLER [hid]]     dummy_udc.0 unless given. A box
   whose bridge holds the first controller needs dummy_hcd loaded with num=2
   and dummy_udc.1 here.

   Run as root with raw_gadget and dummy_hcd loaded. The program ends when
   its input does, and the G19 disconnects. */
#include <errno.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>

#define FRAME 154112
#define HEADER 512
#define HID_DESCRIPTOR 0x21
#define HID_REPORT 0x22

static int gadget, hid;
/* The endpoints' handles, counted from 0, or -1 before the box configures
   the G19 (raw_gadget.c, raw_ioctl_ep_enable). */
static int frames_ep = -1, keys_ep = -1;
static uint8_t frame[FRAME], whole[FRAME];
static int have;
static pthread_mutex_t whole_lock = PTHREAD_MUTEX_INITIALIZER;

struct io
{
    struct usb_raw_ep_io head;
    uint8_t data[4096];
};

static const struct usb_device_descriptor device = {
    .bLength = USB_DT_DEVICE_SIZE, .bDescriptorType = USB_DT_DEVICE, .bcdUSB = 0x0200, .bMaxPacketSize0 = 64,
    .idVendor = 0x046d, .idProduct = 0xc229, .bcdDevice = 0x0100, .bNumConfigurations = 1,
};

static const uint8_t frames_in[USB_DT_ENDPOINT_SIZE] = { 7, USB_DT_ENDPOINT, 0x02, USB_ENDPOINT_XFER_BULK, 0x00, 0x02, 0 };
static const uint8_t keys_out[USB_DT_ENDPOINT_SIZE] = { 7, USB_DT_ENDPOINT, 0x81, USB_ENDPOINT_XFER_INT, 2, 0, 7 };
static const uint8_t gkeys_out[USB_DT_ENDPOINT_SIZE] = { 7, USB_DT_ENDPOINT, 0x83, USB_ENDPOINT_XFER_INT, 8, 0, 7 };

/* With "hid": a vendor page's collection with a 2-byte input report. */
static const uint8_t report[] = {
    0x06, 0x00, 0xff, 0x09, 0x01, 0xa1, 0x01, 0x15, 0x00, 0x26, 0xff, 0x00,
    0x75, 0x08, 0x95, 0x02, 0x09, 0x02, 0x81, 0x02, 0xc0,
};
static const uint8_t hid_descriptor[] = { 9, HID_DESCRIPTOR, 0x11, 0x01, 0, 1, HID_REPORT, sizeof report, 0 };

static uint8_t configuration[128];
static size_t configured;

static void add(const uint8_t *bytes, size_t n)
{
    memcpy(configuration + configured, bytes, n);
    configured += n;
}

static void configure(void)
{
    uint8_t config[] = { 9, USB_DT_CONFIG, 0, 0, 2, 1, 0, 0xa0, 250 };
    uint8_t screen[] = { 9, USB_DT_INTERFACE, 0, 0, 2, (uint8_t)(hid ? 3 : 0xff), 0, 0, 0 };
    uint8_t gkeys[] = { 9, USB_DT_INTERFACE, 1, 0, 1, 0xff, 0, 0, 0 };
    add(config, sizeof config);
    add(screen, sizeof screen);
    if (hid)
        add(hid_descriptor, sizeof hid_descriptor);
    add(keys_out, sizeof keys_out);
    add(frames_in, sizeof frames_in);
    add(gkeys, sizeof gkeys);
    add(gkeys_out, sizeof gkeys_out);
    configuration[2] = (uint8_t)configured;
}

static void die(const char *what)
{
    perror(what);
    exit(1);
}

static int enable(const uint8_t *endpoint)
{
    struct usb_endpoint_descriptor descriptor;
    memset(&descriptor, 0, sizeof descriptor);
    memcpy(&descriptor, endpoint, USB_DT_ENDPOINT_SIZE);
    int handle = ioctl(gadget, USB_RAW_IOCTL_EP_ENABLE, &descriptor);
    if (handle < 0)
        die("endpoint");
    return handle;
}

/* The header: 16 bytes, then each byte its own place modulo 256 (G19USB
   G19Constants.cs, gnome15 g19.py). */
static int header_good(void)
{
    static const uint8_t start[16] = { 0x10, 0x0f, 0x00, 0x58, 0x02, 0, 0, 0, 0, 0, 0, 0x3f, 0x01, 0xef, 0x00, 0x0f };
    if (memcmp(frame, start, sizeof start))
        return 0;
    for (int i = sizeof start; i < HEADER; i++)
        if (frame[i] != (uint8_t)i)
            return 0;
    return 1;
}

static uint32_t crc(const uint8_t *p, size_t n)
{
    uint32_t c = 0xffffffff;
    while (n--) {
        c ^= *p++;
        for (int k = 0; k < 8; k++)
            c = c >> 1 ^ (c & 1 ? 0xedb88320 : 0);
    }
    return ~c;
}

static void *take_frames(void *unused)
{
    int number = 0;
    size_t got = 0;
    (void)unused;
    for (;;) {
        struct io in = { .head = { .ep = (uint16_t)frames_ep } };
        size_t left = FRAME - got;
        in.head.length = (uint32_t)(left < sizeof in.data ? left : sizeof in.data);
        int n = ioctl(gadget, USB_RAW_IOCTL_EP_READ, &in);
        if (n < 0)
            die("frame");
        memcpy(frame + got, in.data, (size_t)n);
        got += (size_t)n;
        if (got < FRAME && n == (int)in.head.length)
            continue;
        if (got < FRAME) {
            printf("a write of %zu bytes, no whole frame\n", got);
            got = 0;
            continue;
        }
        unsigned long long red = 0, green = 0, blue = 0;
        for (size_t i = HEADER; i < FRAME; i += 2) {
            unsigned v = frame[i] | frame[i + 1] << 8;
            red += (v >> 11) * 255 / 31;
            green += (v >> 5 & 63) * 255 / 63;
            blue += (v & 31) * 255 / 31;
        }
        printf("frame %d: header %s, crc %08x, average %llu %llu %llu\n", ++number, header_good() ? "good" : "BAD",
               crc(frame, FRAME), red / 76800, green / 76800, blue / 76800);
        pthread_mutex_lock(&whole_lock);
        memcpy(whole, frame, FRAME);
        have = 1;
        pthread_mutex_unlock(&whole_lock);
        got = 0;
    }
    return NULL;
}

static void *take_lines(void *unused)
{
    char line[1024];
    (void)unused;
    while (fgets(line, sizeof line, stdin)) {
        line[strcspn(line, "\r\n")] = 0;
        if (!strncmp(line, "key ", 4) && keys_ep >= 0) {
            struct io out = { .head = { .ep = (uint16_t)keys_ep, .length = 2 } };
            out.data[0] = (uint8_t)strtoul(line + 4, NULL, 16);
            out.data[1] = 0x80;
            if (ioctl(gadget, USB_RAW_IOCTL_EP_WRITE, &out) < 0)
                perror("key");
        } else if (!strncmp(line, "frame ", 6)) {
            FILE *f = have ? fopen(line + 6, "wb") : NULL;
            pthread_mutex_lock(&whole_lock);
            if (f)
                fwrite(whole, 1, FRAME, f);
            pthread_mutex_unlock(&whole_lock);
            printf("frame file: %s\n", f && fclose(f) == 0 ? "written" : "none");
        } else {
            printf("not a line the G19 knows: %s\n", line);
        }
    }
    exit(0);
}

/* One control request. The controller answers SET_ADDRESS, GET_STATUS and
   the feature requests itself (dummy_hcd.c, handle_control_request). */
static void control(const struct usb_ctrlrequest *request)
{
    struct io io = { .head = { 0 } };
    const void *answer_with = NULL;
    size_t length = 0;
    int kind = request->wValue >> 8, standard = (request->bRequestType & USB_TYPE_MASK) == USB_TYPE_STANDARD;
    if (standard && request->bRequest == USB_REQ_GET_DESCRIPTOR && kind == USB_DT_DEVICE) {
        answer_with = &device;
        length = sizeof device;
    } else if (standard && request->bRequest == USB_REQ_GET_DESCRIPTOR && kind == USB_DT_CONFIG) {
        answer_with = configuration;
        length = configured;
    } else if (standard && request->bRequest == USB_REQ_GET_DESCRIPTOR && kind == HID_REPORT && hid) {
        answer_with = report;
        length = sizeof report;
    } else if (standard && request->bRequest == USB_REQ_SET_CONFIGURATION && frames_ep < 0) {
        pthread_t thread;
        frames_ep = enable(frames_in);
        keys_ep = enable(keys_out);
        enable(gkeys_out);
        if (ioctl(gadget, USB_RAW_IOCTL_VBUS_DRAW, 250) < 0 || ioctl(gadget, USB_RAW_IOCTL_CONFIGURE, 0) < 0)
            die("configure");
        if (pthread_create(&thread, NULL, take_frames, NULL))
            die("thread");
    } else if (!standard || (request->bRequest != USB_REQ_SET_CONFIGURATION && request->bRequest != USB_REQ_SET_INTERFACE)) {
        ioctl(gadget, USB_RAW_IOCTL_EP0_STALL, 0);
        return;
    }
    io.head.length = (uint32_t)(length < request->wLength ? length : request->wLength);
    if (answer_with)
        memcpy(io.data, answer_with, io.head.length);
    if (ioctl(gadget, request->bRequestType & USB_DIR_IN ? USB_RAW_IOCTL_EP0_WRITE : USB_RAW_IOCTL_EP0_READ, &io) < 0)
        perror("control");
}

int main(int argc, char **argv)
{
    struct usb_raw_init init = { .speed = USB_SPEED_HIGH };
    pthread_t thread;
    setvbuf(stdout, NULL, _IOLBF, 0);
    hid = argc > 2 && !strcmp(argv[2], "hid");
    configure();
    strcpy((char *)init.driver_name, "dummy_udc");
    snprintf((char *)init.device_name, sizeof init.device_name, "%s", argc > 1 ? argv[1] : "dummy_udc.0");
    gadget = open("/dev/raw-gadget", O_RDWR);
    if (gadget < 0)
        die("/dev/raw-gadget");
    if (ioctl(gadget, USB_RAW_IOCTL_INIT, &init) < 0)
        die("init");
    if (ioctl(gadget, USB_RAW_IOCTL_RUN, 0) < 0)
        die("run");
    if (pthread_create(&thread, NULL, take_lines, NULL))
        die("thread");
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
