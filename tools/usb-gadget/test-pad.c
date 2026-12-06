/* Writes a still gamepad report with a rising 16-bit counter to the HID gadget as
   fast as the host takes them. Once a second it prints how many reports the host
   took and the spread of the gaps between them.
   Usage: test-pad [/dev/hidg0]
   The kernel keeps one report in flight: write() returns EAGAIN on a non-blocking
   file, and poll() withholds POLLOUT, until the host has taken the previous report
   (f_hidg_write and f_hidg_poll in drivers/usb/gadget/function/f_hid.c). So the
   count of completed writes is the rate the host received. Before the host
   configures the device, and after it lets go, poll() withholds POLLOUT or write()
   fails with ESHUTDOWN, and the loop waits for the next configuration. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <stdio.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

#define REPORT_BYTES 13
#define HIST_US 10000 /* gaps of 10 ms or more share the last bin */

static long long now_ns(void)
{
    struct timespec t;
    clock_gettime(CLOCK_BOOTTIME, &t);
    return (long long)t.tv_sec * 1000000000LL + t.tv_nsec;
}

static unsigned hist[HIST_US + 1];

static int percentile_us(unsigned total, double fraction)
{
    unsigned want = (unsigned)(total * fraction), seen = 0;
    for (int us = 0; us <= HIST_US; us++) {
        seen += hist[us];
        if (seen > want)
            return us;
    }
    return HIST_US;
}

int main(int argc, char **argv)
{
    const char *path = argc > 1 ? argv[1] : "/dev/hidg0";
    unsigned char report[REPORT_BYTES];
    unsigned seq = 0, written = 0, gaps = 0, shutdown = 0, other = 0, idle = 0;
    long long window = now_ns(), last = 0, gap_min = 0, gap_max = 0;
    int fd = -1;

    setvbuf(stdout, NULL, _IOLBF, 0);
    printf("start: %s, %d-byte reports, sticks and hat centered, no buttons\n", path, REPORT_BYTES);
    memset(report, 0, sizeof report);
    for (;;) {
        if (fd < 0) {
            fd = open(path, O_WRONLY | O_NONBLOCK);
            if (fd < 0) {
                other++;
                usleep(200000);
            }
        }
        if (fd >= 0) {
            struct pollfd p = { .fd = fd, .events = POLLOUT };
            int r = poll(&p, 1, 100);
            if (r > 0 && (p.revents & POLLOUT)) {
                report[11] = seq & 0xff;
                report[12] = (seq >> 8) & 0xff;
                ssize_t n = write(fd, report, sizeof report);
                long long t = now_ns();
                if (n == (ssize_t)sizeof report) {
                    if (last) {
                        long long gap = t - last;
                        long long us = gap / 1000;
                        hist[us > HIST_US ? HIST_US : us]++;
                        if (!gaps || gap < gap_min)
                            gap_min = gap;
                        if (gap > gap_max)
                            gap_max = gap;
                        gaps++;
                    }
                    last = t;
                    written++;
                    seq++;
                } else if (n < 0 && errno == EAGAIN) {
                    /* the previous report is still queued, so poll again */
                } else if (n < 0 && errno == ESHUTDOWN) {
                    shutdown++;
                    last = 0;
                    usleep(20000);
                } else {
                    other++;
                    last = 0;
                    usleep(20000);
                }
            } else if (r == 0) {
                idle++; /* 100 ms with no report taken */
                last = 0;
            } else if (r > 0 || errno != EINTR) {
                other++; /* an error event, or poll failed */
                usleep(20000);
            }
        }
        long long t = now_ns();
        if (t - window >= 1000000000LL) {
            printf("%.3f written=%u shutdown=%u other=%u idle=%u", t / 1e9, written, shutdown, other, idle);
            if (gaps)
                printf(" gap_us min=%.1f p50=%d p99=%d p999=%d max=%.1f", gap_min / 1e3,
                       percentile_us(gaps, 0.5), percentile_us(gaps, 0.99), percentile_us(gaps, 0.999), gap_max / 1e3);
            printf(" seq=%u\n", seq & 0xffff);
            memset(hist, 0, sizeof hist);
            written = gaps = shutdown = other = idle = 0;
            gap_min = gap_max = 0;
            window = t;
        }
    }
}
