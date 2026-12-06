/* Checks that Raw Gadget (drivers/usb/gadget/legacy/raw_gadget.c) binds to the
   board's USB device controller and passes the host's control requests up. It
   prints every event for SECONDS seconds and stalls every control request, so
   the host sees a device that answers nothing and gives up on it.

   Usage: rg-probe UDC SECONDS
   UDC is the controller's name under /sys/class/udc (fe980000.usb on the Pi
   400). dwc2 names its gadget after the device, so the same name goes in both
   fields of the init call, as the Raw Gadget repository's table of tested
   boards lists for the Pi 4. Run as root with raw_gadget.ko loaded and no
   other gadget bound to the controller. */
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>
#include <linux/usb/ch9.h>
#include <linux/usb/raw_gadget.h>

static volatile sig_atomic_t stop;

static void on_alarm(int s)
{
    (void)s;
    stop = 1;
}

static double now_s(void)
{
    struct timespec t;
    clock_gettime(CLOCK_BOOTTIME, &t);
    return t.tv_sec + t.tv_nsec / 1e9;
}

int main(int argc, char **argv)
{
    struct usb_raw_init init;
    struct {
        struct usb_raw_event e;
        unsigned char data[sizeof(struct usb_ctrlrequest)];
    } ev;
    struct sigaction sa;
    static const char *const names[] = { "invalid", "connect", "control", "suspend", "resume", "reset", "disconnect" };

    if (argc != 3 || strlen(argv[1]) >= UDC_NAME_LENGTH_MAX) {
        fprintf(stderr, "usage: rg-probe UDC SECONDS\n");
        return 2;
    }
    setvbuf(stdout, NULL, _IOLBF, 0);
    memset(&sa, 0, sizeof sa); /* no SA_RESTART, so the alarm ends a blocked fetch */
    sa.sa_handler = on_alarm;
    sigaction(SIGALRM, &sa, NULL);

    int fd = open("/dev/raw-gadget", O_RDWR);
    if (fd < 0) {
        perror("/dev/raw-gadget");
        return 1;
    }
    memset(&init, 0, sizeof init);
    strcpy((char *)init.driver_name, argv[1]);
    strcpy((char *)init.device_name, argv[1]);
    init.speed = USB_SPEED_HIGH;
    if (ioctl(fd, USB_RAW_IOCTL_INIT, &init) < 0 || ioctl(fd, USB_RAW_IOCTL_RUN, 0) < 0) {
        printf("init or run failed: %s\n", strerror(errno));
        return 1;
    }
    printf("%.6f running on %s\n", now_s(), argv[1]);
    alarm((unsigned)atoi(argv[2]));
    while (!stop) {
        ev.e.type = 0;
        ev.e.length = sizeof ev.data;
        if (ioctl(fd, USB_RAW_IOCTL_EVENT_FETCH, &ev) < 0) {
            if (errno == EINTR)
                continue;
            printf("%.6f fetch failed: %s\n", now_s(), strerror(errno));
            break;
        }
        printf("%.6f %s", now_s(), ev.e.type < sizeof names / sizeof names[0] ? names[ev.e.type] : "other");
        if (ev.e.type == USB_RAW_EVENT_CONTROL) {
            for (unsigned i = 0; i < ev.e.length; i++)
                printf(" %02x", ev.data[i]);
            int r = ioctl(fd, USB_RAW_IOCTL_EP0_STALL, 0);
            printf(", stall %s", r < 0 ? strerror(errno) : "sent");
        }
        printf("\n");
    }
    close(fd);
    printf("%.6f stop\n", now_s());
    return 0;
}
