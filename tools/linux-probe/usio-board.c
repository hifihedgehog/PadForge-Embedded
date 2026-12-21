/* A stand-in for the Namco USIO, the arcade I/O board that the box's reader
   (tools/box/sdlbox/usio.c) reads. Raw Gadget serves it on
   dummy_hcd's controller, which connects it to the board's own USB host.

   Its IDs and endpoints are those of the SDL fork's rule
   (src/hidapi/SDL_hidapi_vendorusb.c 123-130 at a322fcfced): one interface
   with bulk OUT 01, bulk IN 82 and interrupt IN 83, at full speed. A 6-byte
   command on 01 asks for a length of bytes at a register, and they go out on
   82 (SDL_hidapi_usio_proto.h). The registers hold 0, but for the
   identification at 1800. Lines on standard input change them, with every
   number in hex:

     set REGISTER BYTE...  writes bytes from a register up
     mute 1                takes commands and answers none, until mute 0
     count                 prints the commands taken since the last count

   Usage: usio-board [PRODUCT [CONTROLLER]]     0910 and dummy_udc.0 unless
   given. A box whose bridge holds the first controller needs dummy_hcd loaded
   with num=2 and dummy_udc.1 here.

   Run as root with raw_gadget and dummy_hcd loaded. The program ends when
   its input does, and the board disconnects. */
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

static int gadget;
static int commands_ep, replies_ep;
static uint8_t registers[0x10000];
static int mute, commands;

struct io
{
    struct usb_raw_ep_io head;
    uint8_t data[4096];
};

static struct usb_device_descriptor device = {
    .bLength = USB_DT_DEVICE_SIZE, .bDescriptorType = USB_DT_DEVICE, .bcdUSB = 0x0110, .bMaxPacketSize0 = 64,
    .idVendor = 0x0B9A, .idProduct = 0x0910, .bcdDevice = 0x0100, .bNumConfigurations = 1,
};

static struct __attribute__((packed))
{
    struct usb_config_descriptor config;
    struct usb_interface_descriptor interface;
    uint8_t endpoints[3][USB_DT_ENDPOINT_SIZE];
} configuration = {
    { .bLength = USB_DT_CONFIG_SIZE, .bDescriptorType = USB_DT_CONFIG, .wTotalLength = sizeof configuration,
      .bNumInterfaces = 1, .bConfigurationValue = 1, .bmAttributes = 0xC0, .bMaxPower = 50 },
    { .bLength = USB_DT_INTERFACE_SIZE, .bDescriptorType = USB_DT_INTERFACE, .bNumEndpoints = 3 },
    { { USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, 0x01, USB_ENDPOINT_XFER_BULK, 64, 0, 0 },
      { USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, 0x82, USB_ENDPOINT_XFER_BULK, 64, 0, 0 },
      { USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, 0x83, USB_ENDPOINT_XFER_INT, 8, 0, 16 } },
};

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

/* Answers the commands. A read is operation 1 on channel 0, the register in
   bytes 2 and 3 and the length in bytes 4 and 5. */
static void *answer(void *unused)
{
    (void)unused;
    for (;;) {
        struct io in = { .head = { .ep = (uint16_t)commands_ep, .length = 64 } }, out;
        int n = ioctl(gadget, USB_RAW_IOCTL_EP_READ, &in);
        if (n < 0)
            die("command");
        uint32_t reg = in.data[2] | in.data[3] << 8, length = in.data[4] | in.data[5] << 8;
        if (n != 6 || in.data[0] != 0x10 || length > sizeof out.data || reg + length > sizeof registers) {
            printf("not a read: %d bytes, first %02x\n", n, in.data[0]);
            continue;
        }
        __atomic_add_fetch(&commands, 1, __ATOMIC_RELAXED);
        if (__atomic_load_n(&mute, __ATOMIC_RELAXED))
            continue;
        out.head.ep = (uint16_t)replies_ep;
        out.head.flags = 0;
        out.head.length = length;
        memcpy(out.data, registers + reg, length);
        if (ioctl(gadget, USB_RAW_IOCTL_EP_WRITE, &out) < 0)
            die("reply");
    }
    return NULL;
}

static void *take_lines(void *unused)
{
    char line[1024];
    (void)unused;
    while (fgets(line, sizeof line, stdin)) {
        char *rest = line + 5;
        if (!strncmp(line, "set ", 4)) {
            unsigned long at = strtoul(line + 4, &rest, 16);
            for (char *end; at < sizeof registers; rest = end) {
                unsigned long value = strtoul(rest, &end, 16);
                if (end == rest)
                    break;
                registers[at++] = (uint8_t)value;
            }
        } else if (!strncmp(line, "mute ", 5)) {
            __atomic_store_n(&mute, atoi(rest), __ATOMIC_RELAXED);
        } else if (!strncmp(line, "count", 5)) {
            printf("%d commands\n", __atomic_exchange_n(&commands, 0, __ATOMIC_RELAXED));
        } else {
            printf("not a line the board knows: %s", line);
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
    if (request->bRequest == USB_REQ_GET_DESCRIPTOR && request->wValue >> 8 == USB_DT_DEVICE) {
        answer_with = &device;
        length = sizeof device;
    } else if (request->bRequest == USB_REQ_GET_DESCRIPTOR && request->wValue >> 8 == USB_DT_CONFIG) {
        answer_with = &configuration;
        length = sizeof configuration;
    } else if (request->bRequest == USB_REQ_SET_CONFIGURATION && !commands_ep && !replies_ep) {
        pthread_t thread;
        commands_ep = enable(configuration.endpoints[0]);
        replies_ep = enable(configuration.endpoints[1]);
        enable(configuration.endpoints[2]);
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
    struct usb_raw_init init = { .speed = USB_SPEED_FULL };
    pthread_t thread;
    setvbuf(stdout, NULL, _IOLBF, 0);
    if (argc > 1)
        device.idProduct = (uint16_t)strtoul(argv[1], NULL, 16);
    /* As the fork's own test writes it (test/testusio.c 164-183). */
    memcpy(registers + 0x1800, "NBGI.;USIO01;Ver1.00;JPN,Multipurpose with PPG.", 47);
    strcpy((char *)init.driver_name, "dummy_udc");
    snprintf((char *)init.device_name, sizeof init.device_name, "%s", argc > 2 ? argv[2] : "dummy_udc.0");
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
