/* A stand-in for Konami's two arcade I/O boards, the P3IO and the P4IO, which
   the box's own reader reads (tools/box/sdlbox/konami.c). Raw Gadget
   serves it on dummy_hcd's second controller, which connects it to the
   board's own USB host.

   The P3IO, 1CCF:8008, has bulk OUT 02, bulk IN 81 and interrupt IN 83 on one
   interface (SDL_hidapi_konami_p3io_proto.h at the SDL fork's a322fcfced). No
   source records the P4IO's endpoint addresses, only their order: bulk OUT,
   bulk IN and interrupt IN (SDL_hidapi_konami_p4io_proto.h, and bemanitools
   src/main/p4iodrv/usb.c). Here they are 01, 82 and 83.

   The answers are those of the fork's own tests: a P3IO that is a G32 at
   2.2.6 (test/testkonamip3io.c) and a P4IO that is a BMPU at 1.1.2
   (test/testkonamip4io.c, from arcade-docs' konami/io.md). The input report
   goes out again and again, as the boards send it with no request. At first
   it is one with nothing pressed. Lines on standard input change it, with
   every number in hex:

     set BYTE...   writes the report's bytes from the first up
     chunks 1      sends a P3IO report as three transfers of 4 bytes
     split 1       sends each reply a byte at a time
     mute 1        takes commands and answers none, until mute 0
     hold 1        takes no command, until hold 0
     count         prints the commands taken since the last count

   Usage: konami-board PRODUCT [CONTROLLER [mute]]   8008 or 8010, and
   dummy_udc.1 unless given. dummy_hcd is loaded with num=2, since the box's
   bridge holds the first controller.

   Run as root with raw_gadget and dummy_hcd loaded. The program ends when
   its input does, and the board disconnects. */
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

static int gadget;
static int commands_ep = -1, replies_ep = -1, inputs_ep = -1;
static int p4io, mute, hold, split, chunks, commands;
static uint8_t report[16];
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;

struct io
{
    struct usb_raw_ep_io head;
    uint8_t data[64];
};

static struct usb_device_descriptor device = {
    .bLength = USB_DT_DEVICE_SIZE, .bDescriptorType = USB_DT_DEVICE, .bcdUSB = 0x0110, .bMaxPacketSize0 = 64,
    .idVendor = 0x1CCF, .bcdDevice = 0x0100, .bNumConfigurations = 1,
};

static struct __attribute__((packed))
{
    struct usb_config_descriptor config;
    struct usb_interface_descriptor interface;
    uint8_t endpoints[3][USB_DT_ENDPOINT_SIZE];
} configuration = {
    { .bLength = USB_DT_CONFIG_SIZE, .bDescriptorType = USB_DT_CONFIG, .wTotalLength = sizeof configuration,
      .bNumInterfaces = 1, .bConfigurationValue = 1, .bmAttributes = 0xC0, .bMaxPower = 50 },
    { .bLength = USB_DT_INTERFACE_SIZE, .bDescriptorType = USB_DT_INTERFACE, .bNumEndpoints = 3,
      .bInterfaceClass = 0xFF },
    { { USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, 0x02, USB_ENDPOINT_XFER_BULK, 64, 0, 0 },
      { USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, 0x81, USB_ENDPOINT_XFER_BULK, 64, 0, 0 },
      { USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, 0x83, USB_ENDPOINT_XFER_INT, 16, 0, 1 } },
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

static void write_out(int endpoint, const uint8_t *data, int length)
{
    struct io out = { .head = { .ep = (uint16_t)endpoint, .length = (uint32_t)length } };
    memcpy(out.data, data, (size_t)length);
    if (ioctl(gadget, USB_RAW_IOCTL_EP_WRITE, &out) < 0)
        die("write");
}

/* A P3IO command is AA, the count of the bytes after it, the sequence and
   the command. A P4IO's is AA, the command, the sequence and the payload's
   length. */
static void *answer(void *unused)
{
    static const uint8_t version[7] = { 0x47, 0x33, 0x32, 0x00, 0x02, 0x02, 0x06 };
    static const uint8_t info[12] = { 0x00, 0x00, 0x00, 0x0B, 0x00, 0x01, 0x01, 0x02, 0x42, 0x4D, 0x50, 0x55 };
    (void)unused;
    for (;;) {
        struct io in = { .head = { .ep = (uint16_t)commands_ep, .length = 64 } };
        uint8_t reply[48] = { 0xAA };
        int size = 0;
        while (__atomic_load_n(&hold, __ATOMIC_RELAXED))
            usleep(1000);
        int n = ioctl(gadget, USB_RAW_IOCTL_EP_READ, &in);
        if (n < 0)
            die("command");
        __atomic_add_fetch(&commands, 1, __ATOMIC_RELAXED);
        if (__atomic_load_n(&mute, __ATOMIC_RELAXED))
            continue;
        const uint8_t *c = in.data;
        if (p4io && n == 4 && c[0] == 0xAA && !c[3] && c[1] < 2) {
            reply[1] = c[1];
            reply[2] = c[2];
            size = 4;
            if (c[1] == 1) {
                reply[3] = 44;
                memcpy(reply + 4, info, sizeof info);
                memcpy(reply + 16, "Jun 12 2013", 11);
                memcpy(reply + 32, "19:24:19", 8);
                size = 48;
            }
        } else if (!p4io && n >= 4 && c[0] == 0xAA && c[1] == n - 2) {
            reply[2] = c[2];
            reply[3] = c[3];
            if (c[3] == 0x01) {
                memcpy(reply + 4, version, sizeof version);
                size = 11;
            } else if (c[3] == 0x2F || (c[3] == 0x05 && n == 5)) {
                reply[4] = c[3] == 0x05 ? c[4] : 0;
                size = 5;
            }
            reply[1] = (uint8_t)(size - 2);
        }
        if (!size) {
            printf("not a command the board knows: %d bytes, %02x %02x %02x %02x\n", n, c[0], c[1], c[2], c[3]);
            continue;
        }
        if (__atomic_load_n(&split, __ATOMIC_RELAXED))
            for (int i = 0; i < size; i++)
                write_out(replies_ep, reply + i, 1);
        else
            write_out(replies_ep, reply, size);
    }
    return NULL;
}

/* One report after the other. Each write ends as the host reads it. */
static void *send_reports(void *unused)
{
    (void)unused;
    for (;;) {
        uint8_t r[16];
        pthread_mutex_lock(&lock);
        memcpy(r, report, sizeof r);
        pthread_mutex_unlock(&lock);
        if (p4io)
            write_out(inputs_ep, r, 16);
        else if (!__atomic_load_n(&chunks, __ATOMIC_RELAXED))
            write_out(inputs_ep, r, 12);
        else
            for (int i = 0; i < 12; i += 4)
                write_out(inputs_ep, r + i, 4);
    }
    return NULL;
}

static void *take_lines(void *unused)
{
    static const struct
    {
        const char *word;
        int *flag;
    } flags[] = { { "mute ", &mute }, { "hold ", &hold }, { "split ", &split }, { "chunks ", &chunks } };
    char line[1024];
    (void)unused;
    while (fgets(line, sizeof line, stdin)) {
        bool known = false;
        for (size_t i = 0; i < sizeof flags / sizeof *flags; i++)
            if (!strncmp(line, flags[i].word, strlen(flags[i].word))) {
                __atomic_store_n(flags[i].flag, atoi(line + strlen(flags[i].word)), __ATOMIC_RELAXED);
                known = true;
            }
        if (!strncmp(line, "set ", 4)) {
            char *rest = line + 4, *end;
            pthread_mutex_lock(&lock);
            for (size_t at = 0; at < sizeof report; rest = end) {
                unsigned long value = strtoul(rest, &end, 16);
                if (end == rest)
                    break;
                report[at++] = (uint8_t)value;
            }
            pthread_mutex_unlock(&lock);
            known = true;
        } else if (!strncmp(line, "count", 5)) {
            printf("%d commands\n", __atomic_exchange_n(&commands, 0, __ATOMIC_RELAXED));
            known = true;
        }
        if (!known)
            printf("not a line the board knows: %s", line);
    }
    exit(0);
}

static void start(void *(*routine)(void *))
{
    pthread_t thread;
    if (pthread_create(&thread, NULL, routine, NULL))
        die("thread");
}

/* One control request. The controller answers SET_ADDRESS, GET_STATUS and
   the feature requests itself (dummy_hcd.c, handle_control_request). */
static void control(const struct usb_ctrlrequest *request)
{
    struct
    {
        struct usb_raw_ep_io head;
        uint8_t data[256];
    } io = { .head = { 0 } };
    const void *answer_with = NULL;
    size_t length = 0;
    if (request->bRequest == USB_REQ_GET_DESCRIPTOR && request->wValue >> 8 == USB_DT_DEVICE) {
        answer_with = &device;
        length = sizeof device;
    } else if (request->bRequest == USB_REQ_GET_DESCRIPTOR && request->wValue >> 8 == USB_DT_CONFIG) {
        answer_with = &configuration;
        length = sizeof configuration;
    } else if (request->bRequest == USB_REQ_SET_CONFIGURATION && commands_ep < 0) {
        commands_ep = enable(configuration.endpoints[0]);
        replies_ep = enable(configuration.endpoints[1]);
        inputs_ep = enable(configuration.endpoints[2]);
        if (ioctl(gadget, USB_RAW_IOCTL_VBUS_DRAW, 50) < 0 || ioctl(gadget, USB_RAW_IOCTL_CONFIGURE, 0) < 0)
            die("configure");
        start(answer);
        start(send_reports);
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
    setvbuf(stdout, NULL, _IOLBF, 0);
    device.idProduct = argc > 1 ? (uint16_t)strtoul(argv[1], NULL, 16) : 0;
    if (device.idProduct != 0x8008 && device.idProduct != 0x8010) {
        printf("usage: konami-board 8008|8010 [CONTROLLER [mute]]\n");
        return 2;
    }
    p4io = device.idProduct == 0x8010;
    mute = argc > 3 && !strcmp(argv[3], "mute");
    if (p4io) {
        configuration.endpoints[0][2] = 0x01;
        configuration.endpoints[1][2] = 0x82;
    } else {
        memset(report, 0xFF, sizeof report);
        report[0] = 0x80;
    }
    strcpy((char *)init.driver_name, "dummy_udc");
    snprintf((char *)init.device_name, sizeof init.device_name, "%s", argc > 2 ? argv[2] : "dummy_udc.1");
    gadget = open("/dev/raw-gadget", O_RDWR);
    if (gadget < 0)
        die("/dev/raw-gadget");
    if (ioctl(gadget, USB_RAW_IOCTL_INIT, &init) < 0)
        die("init");
    if (ioctl(gadget, USB_RAW_IOCTL_RUN, 0) < 0)
        die("run");
    start(take_lines);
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
