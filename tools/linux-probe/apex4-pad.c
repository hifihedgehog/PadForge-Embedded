/* A stand-in for a Flydigi Apex 4 on its cable, for the picture the box
   sends to its screen (tools/box/model/shims/BoxApex4.cs). Raw
   Gadget serves it on dummy_hcd's controller, which connects it to the
   board's own USB host. It presses nothing.

   It starts in DInput mode: 04B4:2412 "Flydigi APEX 4" with four HID
   interfaces, a gamepad, a mouse that says nothing and two of the vendor's
   (flydigi-apex4-linux, docs/PROTOCOL.md 25-47). The report descriptors of
   interfaces 0 and 2 are the pad's (262-291). Those of 1 and 3 are plain
   ones of the same kinds. Interface 2 answers 05 EC with the pad's identity
   on its cable, and 05 ED makes the pad leave and come back in Xbox mode
   (Space Station for Mac 649b9f3, docs/protocol.md sections 1 and 3).

   In Xbox mode it is 045E:028E with one interface FF/5D/01, interrupt IN 81
   and OUT 05 (USBTransport.swift 94-105 there). Its 0x21 descriptor, which
   nothing on Linux reads, is left out. A5 10 gets the pad's type and A5 17
   sends it back to DInput mode. A5 D0 to D3 bring the picture (section 6).
   A packet whose sum or place is wrong gets result 1, send it again, and any
   other gets 0. Packets that do not start with A5, such as those of the
   kernel's xpad driver, get nothing.

   Every packet the pad takes in Xbox mode goes to FILE as a line of hex, as
   it came, which apex4-picture.py reads.

   Usage: apex4-pad FILE [CONTROLLER [OPTION VALUE]...]   dummy_udc.1 unless
   given.
     gone 1    does not come back after the switch to Xbox mode
     leave N   is pulled out at the Nth packet of a picture's data
     mute N    answers no packet of the picture from that one on
     type N    the type it answers in Xbox mode, 84 (an Apex 4) unless given

   Run as root with raw_gadget and dummy_hcd loaded. */
#include <errno.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>
#include <fcntl.h>
#include <pthread.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/prctl.h>
#include <sys/wait.h>
#include <unistd.h>

enum { GONE = 0, TO_XBOX = 10, TO_DINPUT = 11 };

static int gadget, xbox;
static int from_host, to_host;
static int leave_at, mute_at, type = 84;
static const char *file_name;

struct io
{
    struct usb_raw_ep_io head;
    uint8_t data[256];
};

static struct usb_device_descriptor device = {
    .bLength = USB_DT_DEVICE_SIZE, .bDescriptorType = USB_DT_DEVICE, .bcdUSB = 0x0200, .bMaxPacketSize0 = 64,
    .bcdDevice = 0x0100, .iProduct = 1, .bNumConfigurations = 1,
};

static const uint8_t pad_report[] = {
    0x05, 0x01, 0x09, 0x05, 0xa1, 0x01, 0x75, 0x08, 0x95, 0x04, 0x15, 0x00, 0x26, 0xff, 0x00, 0x35, 0x00, 0x46, 0xff, 0x00,
    0x09, 0x30, 0x09, 0x31, 0x09, 0x32, 0x09, 0x35, 0x81, 0x02, 0x75, 0x04, 0x95, 0x01, 0x25, 0x07, 0x46, 0x3b, 0x01, 0x65,
    0x14, 0x09, 0x39, 0x81, 0x42, 0x65, 0x00, 0x25, 0x01, 0x45, 0x01, 0x05, 0x0c, 0x09, 0x69, 0x75, 0x01, 0x95, 0x01, 0x81,
    0x02, 0x05, 0x09, 0x09, 0x14, 0x09, 0x13, 0x09, 0x12, 0x09, 0x11, 0x09, 0x10, 0x09, 0x0f, 0x09, 0x0e, 0x09, 0x0c, 0x09,
    0x0b, 0x09, 0x0a, 0x09, 0x09, 0x09, 0x08, 0x09, 0x07, 0x09, 0x06, 0x09, 0x05, 0x09, 0x04, 0x09, 0x03, 0x09, 0x02, 0x09,
    0x01, 0x75, 0x01, 0x95, 0x13, 0x81, 0x02, 0x05, 0x02, 0x15, 0x00, 0x26, 0xff, 0x00, 0x09, 0xc5, 0x09, 0xc4, 0x95, 0x02,
    0x75, 0x08, 0x81, 0x02, 0xc0,
};
static const uint8_t mouse_report[] = {
    0x05, 0x01, 0x09, 0x02, 0xa1, 0x01, 0x09, 0x01, 0xa1, 0x00, 0x05, 0x09, 0x19, 0x01, 0x29, 0x08, 0x15, 0x00, 0x25, 0x01,
    0x75, 0x01, 0x95, 0x08, 0x81, 0x02, 0x05, 0x01, 0x09, 0x30, 0x09, 0x31, 0x15, 0x81, 0x25, 0x7f, 0x75, 0x08, 0x95, 0x02,
    0x81, 0x06, 0xc0, 0xc0,
};
static const uint8_t command_report[] = {
    0x06, 0xa0, 0xff, 0x09, 0x01, 0xa1, 0x01, 0x09, 0x03, 0x85, 0x04, 0x15, 0x80, 0x25, 0x7f, 0x35, 0x00, 0x45, 0xff, 0x75,
    0x08, 0x95, 0x1f, 0x81, 0x02, 0x09, 0x05, 0x85, 0x05, 0x15, 0x80, 0x25, 0x7f, 0x35, 0x00, 0x45, 0xff, 0x75, 0x08, 0x95,
    0x1f, 0x91, 0x02, 0xc0,
};
static const uint8_t other_report[] = {
    0x06, 0xee, 0xff, 0x09, 0x01, 0xa1, 0x01, 0x15, 0x00, 0x26, 0xff, 0x00, 0x75, 0x08, 0x95, 0x3f, 0x85, 0x05, 0x09, 0x02,
    0x81, 0x02, 0x85, 0x05, 0x09, 0x03, 0x91, 0x02, 0xc0,
};
static const struct
{
    const uint8_t *bytes;
    uint8_t length, in, in_size, out;
} hid[4] = {
    { pad_report, sizeof pad_report, 0x81, 64, 0 },
    { mouse_report, sizeof mouse_report, 0x82, 8, 0 },
    { command_report, sizeof command_report, 0x83, 64, 0x03 },
    { other_report, sizeof other_report, 0x84, 64, 0x04 },
};

static uint8_t configuration[256];
static size_t configuration_length;
static uint8_t endpoints[8][USB_DT_ENDPOINT_SIZE];
static int endpoint_count;

static void die(const char *what)
{
    perror(what);
    exit(1);
}

static void put(const void *bytes, size_t length)
{
    memcpy(configuration + configuration_length, bytes, length);
    configuration_length += length;
}

static void put_endpoint(uint8_t address, uint8_t size)
{
    uint8_t *endpoint = endpoints[endpoint_count++];
    memcpy(endpoint, (uint8_t[]){ USB_DT_ENDPOINT_SIZE, USB_DT_ENDPOINT, address, USB_ENDPOINT_XFER_INT, size, 0, 1 },
           USB_DT_ENDPOINT_SIZE);
    put(endpoint, USB_DT_ENDPOINT_SIZE);
}

static void describe(void)
{
    uint8_t faces = xbox ? 1 : 4;
    put((uint8_t[]){ 9, USB_DT_CONFIG, 0, 0, faces, 1, 0, 0xA0, 250 }, 9);
    if (xbox) {
        put((uint8_t[]){ 9, USB_DT_INTERFACE, 0, 0, 2, 0xFF, 0x5D, 0x01, 0 }, 9);
        put_endpoint(0x81, 64);
        put_endpoint(0x05, 64);
    }
    for (uint8_t i = 0; !xbox && i < faces; i++) {
        put((uint8_t[]){ 9, USB_DT_INTERFACE, i, 0, hid[i].out ? 2 : 1, USB_CLASS_HID, 0, 0, 0 }, 9);
        put((uint8_t[]){ 9, 0x21, 0x11, 0x01, 0, 1, 0x22, hid[i].length, 0 }, 9);
        put_endpoint(hid[i].in, hid[i].in_size);
        if (hid[i].out)
            put_endpoint(hid[i].out, 64);
    }
    configuration[2] = (uint8_t)configuration_length;
    device.idVendor = xbox ? 0x045E : 0x04B4;
    device.idProduct = xbox ? 0x028E : 0x2412;
}

static void enable_all(void)
{
    for (int i = 0; i < endpoint_count; i++) {
        struct usb_endpoint_descriptor descriptor;
        memset(&descriptor, 0, sizeof descriptor);
        memcpy(&descriptor, endpoints[i], USB_DT_ENDPOINT_SIZE);
        int handle = ioctl(gadget, USB_RAW_IOCTL_EP_ENABLE, &descriptor);
        if (handle < 0)
            die("endpoint");
        if (endpoints[i][2] == (xbox ? 0x05 : hid[2].out))
            from_host = handle;
        if (endpoints[i][2] == (xbox ? 0x81 : hid[2].in))
            to_host = handle;
    }
}

static void answer(const uint8_t *bytes, uint32_t length)
{
    struct io out = { .head = { .ep = (uint16_t)to_host, .length = length } };
    memcpy(out.data, bytes, length);
    if (ioctl(gadget, USB_RAW_IOCTL_EP_WRITE, &out) < 0)
        die("answer");
}

static int sum_is(const uint8_t *bytes, int first, int last, uint8_t sum)
{
    for (int i = first; i <= last; i++)
        sum = (uint8_t)(sum - bytes[i]);
    return sum == 0;
}

/* A packet on interface 2 in DInput mode. */
static void command(const uint8_t *bytes, int length)
{
    if (length >= 2 && bytes[0] == 0x05 && bytes[1] == 0xEC) {
        uint8_t report[32] = { 0x04, 0xFF, 0, 84 };
        report[9] = 0x30; /* firmware 6830, as nibbles */
        report[10] = 0x68;
        report[11] = 0x64;
        report[13] = 1; /* on its cable */
        report[15] = 0xEC;
        answer(report, sizeof report);
    } else if (length >= 2 && bytes[0] == 0x05 && bytes[1] == 0xED) {
        printf("told to switch to Xbox mode\n");
        exit(TO_XBOX);
    }
}

/* A packet on OUT 05 in Xbox mode. */
static void packet(const uint8_t *bytes, int length, FILE *file)
{
    static int data_packets, again, expected;
    uint8_t report[64] = { 0x00, 0x14 };
    for (int i = 0; i < length; i++)
        fprintf(file, "%02x", bytes[i]);
    fprintf(file, "\n");
    if (length < 15 || bytes[0] != 0xA5)
        return;
    int good;
    switch (bytes[1]) {
    case 0x10:
        if (!sum_is(bytes, 0, 13, bytes[14]))
            return;
        report[14] = 0xA5;
        report[15] = 0x10;
        report[16] = (uint8_t)type;
        report[21] = 0x30;
        report[22] = 0x68;
        report[23] = 0x64;
        report[25] = 1;
        answer(report, sizeof report);
        return;
    case 0x17:
        if (!sum_is(bytes, 0, 13, bytes[14]))
            return;
        printf("told to switch back to DInput mode after %d packets of data, %d of them asked for again\n", data_packets, again);
        exit(TO_DINPUT);
    case 0xD0:
        good = length == 15 && sum_is(bytes, 1, 9, bytes[10]);
        expected = 0;
        break;
    case 0xD1:
        data_packets++;
        if (leave_at && data_packets >= leave_at) {
            printf("pulled out at packet %d of the data\n", data_packets);
            exit(GONE);
        }
        good = length == 31 && sum_is(bytes, 1, 29, bytes[30]) && (bytes[2] << 8 | bytes[3]) == expected;
        if (good)
            expected += 26;
        break;
    case 0xD2:
        good = length == 15 && sum_is(bytes, 1, 7, bytes[8]);
        break;
    case 0xD3:
        good = length == 15 && sum_is(bytes, 1, 7, bytes[8]);
        break;
    default:
        return;
    }
    if (mute_at && data_packets >= mute_at)
        return;
    again += !good;
    report[14] = 0x5A;
    report[15] = 0xA5;
    report[16] = bytes[1] == 0xD3 ? 0xD2 : bytes[1];
    report[18] = !good;
    report[19] = (uint8_t)(expected >> 8);
    report[20] = (uint8_t)expected;
    answer(report, sizeof report);
}

static void *take(void *unused)
{
    (void)unused;
    FILE *file = xbox ? fopen(file_name, "a") : NULL;
    if (xbox && !file)
        die(file_name);
    if (file)
        setvbuf(file, NULL, _IOLBF, 0);
    for (;;) {
        struct io in = { .head = { .ep = (uint16_t)from_host, .length = 64 } };
        int n = ioctl(gadget, USB_RAW_IOCTL_EP_READ, &in);
        if (n < 0)
            die("packet");
        if (xbox)
            packet(in.data, n, file);
        else
            command(in.data, n);
    }
    return NULL;
}

/* One control request. The controller answers SET_ADDRESS, GET_STATUS and
   the feature requests itself (dummy_hcd.c, handle_control_request). */
static void control(const struct usb_ctrlrequest *request)
{
    static int configured;
    struct io io = { .head = { 0 } };
    const void *with = NULL;
    size_t length = 0;
    uint8_t text[64];
    int kind = request->wValue >> 8, index = request->wValue & 0xFF;
    if (request->bRequest == USB_REQ_GET_DESCRIPTOR && request->bRequestType == 0x80 && kind == USB_DT_DEVICE) {
        with = &device;
        length = sizeof device;
    } else if (request->bRequest == USB_REQ_GET_DESCRIPTOR && request->bRequestType == 0x80 && kind == USB_DT_CONFIG) {
        with = configuration;
        length = configuration_length;
    } else if (request->bRequest == USB_REQ_GET_DESCRIPTOR && request->bRequestType == 0x80 && kind == USB_DT_STRING && index < 2) {
        const char *name = "Flydigi APEX 4";
        length = 2;
        if (!index) {
            text[length++] = 0x09;
            text[length++] = 0x04;
        }
        for (; index && *name; name++) {
            text[length++] = (uint8_t)*name;
            text[length++] = 0;
        }
        text[0] = (uint8_t)length;
        text[1] = USB_DT_STRING;
        with = text;
    } else if (!xbox && request->bRequest == USB_REQ_GET_DESCRIPTOR && request->bRequestType == 0x81 && kind == 0x22
               && request->wIndex < 4) {
        with = hid[request->wIndex].bytes;
        length = hid[request->wIndex].length;
    } else if (request->bRequest == USB_REQ_SET_CONFIGURATION && request->bRequestType == 0) {
        pthread_t thread;
        if (!configured++) {
            enable_all();
            if (ioctl(gadget, USB_RAW_IOCTL_VBUS_DRAW, 250) < 0 || ioctl(gadget, USB_RAW_IOCTL_CONFIGURE, 0) < 0)
                die("configure");
            if (pthread_create(&thread, NULL, take, NULL))
                die("thread");
            printf("up in %s mode\n", xbox ? "Xbox" : "DInput");
        }
    } else if (!(request->bRequestType == 0x01 && request->bRequest == USB_REQ_SET_INTERFACE)
               && !(!xbox && request->bRequestType == 0x21)) {
        ioctl(gadget, USB_RAW_IOCTL_EP0_STALL, 0);
        return;
    }
    io.head.length = (uint32_t)(length < request->wLength ? length : request->wLength);
    if (!with && io.head.length > sizeof io.data)
        io.head.length = sizeof io.data;
    if (with)
        memcpy(io.data, with, io.head.length);
    if (ioctl(gadget, request->bRequestType & USB_DIR_IN ? USB_RAW_IOCTL_EP0_WRITE : USB_RAW_IOCTL_EP0_READ, &io) < 0)
        perror("control");
}

/* The pad in one mode, until it leaves. */
static void play(const char *controller)
{
    struct usb_raw_init init = { .speed = USB_SPEED_FULL };
    prctl(PR_SET_PDEATHSIG, SIGKILL);
    describe();
    strcpy((char *)init.driver_name, "dummy_udc");
    snprintf((char *)init.device_name, sizeof init.device_name, "%s", controller);
    gadget = open("/dev/raw-gadget", O_RDWR);
    if (gadget < 0)
        die("/dev/raw-gadget");
    if (ioctl(gadget, USB_RAW_IOCTL_INIT, &init) < 0)
        die("init");
    if (ioctl(gadget, USB_RAW_IOCTL_RUN, 0) < 0)
        die("run");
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

int main(int argc, char **argv)
{
    int gone = 0;
    setvbuf(stdout, NULL, _IOLBF, 0);
    if (argc < 2) {
        fprintf(stderr, "usage: apex4-pad FILE [CONTROLLER [gone|leave|mute|type N]...]\n");
        return 2;
    }
    file_name = argv[1];
    for (int i = 3; i + 1 < argc; i += 2) {
        int value = atoi(argv[i + 1]);
        if (!strcmp(argv[i], "gone"))
            gone = value;
        else if (!strcmp(argv[i], "leave"))
            leave_at = value;
        else if (!strcmp(argv[i], "mute"))
            mute_at = value;
        else if (!strcmp(argv[i], "type"))
            type = value;
    }
    FILE *file = fopen(file_name, "w");
    if (!file)
        die(file_name);
    fclose(file);
    for (;;) {
        int status = 0;
        pid_t child = fork();
        if (child < 0)
            die("fork");
        if (!child)
            play(argc > 2 ? argv[2] : "dummy_udc.1");
        while (waitpid(child, &status, 0) < 0 && errno == EINTR)
            ;
        int left = WIFEXITED(status) ? WEXITSTATUS(status) : 1;
        if (left != TO_XBOX && left != TO_DINPUT)
            return left;
        if (left == TO_XBOX && gone) {
            printf("stays away\n");
            pause();
        }
        xbox = left == TO_XBOX;
        sleep(1);
    }
}
