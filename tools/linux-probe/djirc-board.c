/* A stand-in for the DJI RC (RM330) on USB, which the box's reader
   (tools/box/sdlbox/djirc.c) reads. Raw Gadget serves it on
   dummy_hcd's second controller, which connects it to the board's own USB
   host.

   Its IDs and its interface are those of the SDL fork's rule
   (src/hidapi/SDL_hidapi_vendorusb.c 71-80 at a322fcfced), of
   DJI-RC-Emulator (src/usb_transport.py 21-55) and of dji-rc-joystick by
   gregszero (dji_joystick.py 24-25): 2CA3:1023, interface 1 of class FF and
   subclass 43 with bulk OUT 02 and bulk IN 83. The remote's other two
   interfaces, MTP and ADB, are here without endpoints. It answers 06/01 with
   the 32-byte frame of DJI-RC-Emulator (src/duml.py 292-360) and 06/F5 with
   the 26-byte one of dji-rc-joystick. Lines on standard input change it:

     set INDEX VALUE   the right stick's X and Y, the left stick's Y and X
                       and the two dials, 0 to 5, from -660 to 660
     old 1             leaves 06/01 without an answer, until old 0
     mute 1            answers nothing, until mute 0
     count             prints the requests taken since the last count

   Usage: djirc-board [CYCLE [CONTROLLER]]     0 and dummy_udc.1 unless given
   A CYCLE in milliseconds moves one control after another, that long each,
   and the program then stays when its input ends.

   Run as root with raw_gadget and dummy_hcd loaded with num=2. */
#include <errno.h>
#include <fcntl.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>

static int gadget;
static int requests_ep = -1, replies_ep = -1;
static int values[6];
static int mute, old, cycle;
static int counts[256];

struct io
{
    struct usb_raw_ep_io head;
    uint8_t data[512];
};

static struct usb_device_descriptor device = {
    .bLength = USB_DT_DEVICE_SIZE, .bDescriptorType = USB_DT_DEVICE, .bcdUSB = 0x0200, .bMaxPacketSize0 = 64,
    .idVendor = 0x2CA3, .idProduct = 0x1023, .bcdDevice = 0x0100, .bNumConfigurations = 1,
};

static struct __attribute__((packed))
{
    struct usb_config_descriptor config;
    struct usb_interface_descriptor mtp, duml;
    uint8_t endpoints[2][USB_DT_ENDPOINT_SIZE];
    struct usb_interface_descriptor adb;
} configuration = {
    { .bLength = USB_DT_CONFIG_SIZE, .bDescriptorType = USB_DT_CONFIG, .wTotalLength = sizeof configuration,
      .bNumInterfaces = 3, .bConfigurationValue = 1, .bmAttributes = 0xC0, .bMaxPower = 50 },
    { .bLength = USB_DT_INTERFACE_SIZE, .bDescriptorType = USB_DT_INTERFACE, .bInterfaceNumber = 0,
      .bInterfaceClass = 0xFF, .bInterfaceSubClass = 0xFF },
    { .bLength = USB_DT_INTERFACE_SIZE, .bDescriptorType = USB_DT_INTERFACE, .bInterfaceNumber = 1,
      .bNumEndpoints = 2, .bInterfaceClass = 0xFF, .bInterfaceSubClass = 0x43, .bInterfaceProtocol = 0x01 },
    { { USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, 0x83, USB_ENDPOINT_XFER_BULK, 0x00, 0x02, 0 },
      { USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, 0x02, USB_ENDPOINT_XFER_BULK, 0x00, 0x02, 0 } },
    { .bLength = USB_DT_INTERFACE_SIZE, .bDescriptorType = USB_DT_INTERFACE, .bInterfaceNumber = 2,
      .bInterfaceClass = 0xFF, .bInterfaceSubClass = 0x42, .bInterfaceProtocol = 0x01 },
};

static void die(const char *what)
{
    perror(what);
    exit(1);
}

static uint8_t crc8(const uint8_t *data, int length)
{
    uint8_t crc = 0x77;
    while (length--) {
        crc ^= *data++;
        for (int i = 0; i < 8; i++)
            crc = crc & 1 ? crc >> 1 ^ 0x8C : crc >> 1;
    }
    return crc;
}

static uint16_t crc16(const uint8_t *data, int length)
{
    uint16_t crc = 0x3692;
    while (length--) {
        crc ^= *data++;
        for (int i = 0; i < 8; i++)
            crc = crc & 1 ? crc >> 1 ^ 0x8408 : crc >> 1;
    }
    return crc;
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

static void put16(uint8_t *at, int value)
{
    at[0] = (uint8_t)value;
    at[1] = (uint8_t)(value >> 8);
}

/* Answers the requests, each a DUML frame of its own. */
static void *answer(void *unused)
{
    (void)unused;
    for (;;) {
        struct io in = { .head = { .ep = (uint16_t)requests_ep, .length = sizeof in.data } }, out;
        int n = ioctl(gadget, USB_RAW_IOCTL_EP_READ, &in);
        if (n < 0)
            die("request");
        const uint8_t *f = in.data;
        if (n < 13 || f[0] != 0x55 || (f[1] | (f[2] & 3) << 8) != n || crc8(f, 3) != f[3] ||
            crc16(f, n - 2) != (f[n - 2] | f[n - 1] << 8) || f[4] != 0x0A || f[5] != 0x06 || f[9] != 0x06) {
            printf("not a request: %d bytes, first %02x\n", n, f[0]);
            continue;
        }
        __atomic_add_fetch(&counts[f[10]], 1, __ATOMIC_RELAXED);
        int length = f[10] == 0x01 ? 32 : f[10] == 0xF5 ? 26 : 0;
        if (!length || __atomic_load_n(&mute, __ATOMIC_RELAXED) ||
            (length == 32 && __atomic_load_n(&old, __ATOMIC_RELAXED)))
            continue;
        uint8_t *r = out.data;
        memset(r, 0, (size_t)length);
        r[0] = 0x55;
        r[1] = (uint8_t)length;
        r[2] = 1 << 2;
        r[3] = crc8(r, 3);
        r[4] = f[5];
        r[5] = f[4];
        r[6] = f[6];
        r[7] = f[7];
        r[8] = 0x80;
        r[9] = f[9];
        r[10] = f[10];
        for (int i = 0; i < (length == 32 ? 6 : 4); i++) {
            int value = __atomic_load_n(&values[i], __ATOMIC_RELAXED);
            if (length == 32)
                put16(r + 12 + 3 * i, 1024 + value);
            else
                put16(r + 12 + 2 * i, 2048 + value * 1565 / 660);
        }
        put16(r + length - 2, crc16(r, length - 2));
        out.head.ep = (uint16_t)replies_ep;
        out.head.flags = 0;
        out.head.length = (uint32_t)length;
        if (ioctl(gadget, USB_RAW_IOCTL_EP_WRITE, &out) < 0)
            die("reply");
    }
    return NULL;
}

static void *take_lines(void *unused)
{
    char line[256];
    (void)unused;
    while (fgets(line, sizeof line, stdin)) {
        int index, value;
        if (sscanf(line, "set %d %d", &index, &value) == 2 && index >= 0 && index < 6)
            __atomic_store_n(&values[index], value, __ATOMIC_RELAXED);
        else if (sscanf(line, "mute %d", &value) == 1)
            __atomic_store_n(&mute, value, __ATOMIC_RELAXED);
        else if (sscanf(line, "old %d", &value) == 1)
            __atomic_store_n(&old, value, __ATOMIC_RELAXED);
        else if (!strncmp(line, "count", 5))
            printf("requests: %d of 06/24, %d of 06/01, %d of 06/f5\n",
                   __atomic_exchange_n(&counts[0x24], 0, __ATOMIC_RELAXED),
                   __atomic_exchange_n(&counts[0x01], 0, __ATOMIC_RELAXED),
                   __atomic_exchange_n(&counts[0xF5], 0, __ATOMIC_RELAXED));
        else
            printf("not a line the remote knows: %s", line);
    }
    if (!cycle)
        exit(0);
    for (int i = 0;; i = (i + 1) % 13) {
        for (int k = 0; k < 6; k++)
            __atomic_store_n(&values[k], i / 2 == k ? (i % 2 ? -660 : 660) : 0, __ATOMIC_RELAXED);
        usleep((useconds_t)cycle * 1000);
    }
}

/* One control request. The controller answers SET_ADDRESS, GET_STATUS and
   the feature requests itself (dummy_hcd.c, handle_control_request). */
static void control(const struct usb_ctrlrequest *request)
{
    struct io io = { .head = { 0 } };
    const void *answer_with = NULL;
    size_t length = 0;
    if (request->bRequest == USB_REQ_GET_DESCRIPTOR && request->wValue >> 8 == USB_DT_DEVICE) {
        answer_with = &device;
        length = sizeof device;
    } else if (request->bRequest == USB_REQ_GET_DESCRIPTOR && request->wValue >> 8 == USB_DT_CONFIG) {
        answer_with = &configuration;
        length = sizeof configuration;
    } else if (request->bRequest == USB_REQ_SET_CONFIGURATION && requests_ep < 0) {
        pthread_t thread;
        replies_ep = enable(configuration.endpoints[0]);
        requests_ep = enable(configuration.endpoints[1]);
        if (ioctl(gadget, USB_RAW_IOCTL_VBUS_DRAW, 50) < 0 || ioctl(gadget, USB_RAW_IOCTL_CONFIGURE, 0) < 0)
            die("configure");
        if (pthread_create(&thread, NULL, answer, NULL))
            die("thread");
    } else if (request->bRequest != USB_REQ_SET_CONFIGURATION && request->bRequest != USB_REQ_SET_INTERFACE) {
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
    cycle = argc > 1 ? atoi(argv[1]) : 0;
    strcpy((char *)init.driver_name, "dummy_udc");
    snprintf((char *)init.device_name, sizeof init.device_name, "%s", argc > 2 ? argv[2] : "dummy_udc.1");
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
