/* A uhid HID device made from a text file, for the readers that ask a
   device's descriptor what its reports mean: a head tracker headset, a lamp
   array or any other. It prints every report the board sends in full, so a
   test can compare the bytes. uhid-persona.c copies a controller from a
   persona file and prints no feature bytes.

   The file's lines, bytes in hex:
     name TEXT
     id BUS VENDOR PRODUCT      in hex, BUS 3 for USB and 5 for Bluetooth
     descriptor BYTES           the report descriptor, and more on the lines
                                after it that start with a plus sign
     feature BYTES              the answer to a read of the feature report
                                whose ID is its first byte
     input MS BYTES             an input report sent every MS milliseconds
                                while the device is open, one after another
                                when there are several
     lamps REQUEST RESPONSE BYTES
                                a lamp array's two attribute reports
                                (LampArrayProtocol.cs, TryParseLampDescription
                                and the request before it): a write of
                                report REQUEST names a lamp in its bytes 1 and
                                2, and a read of report RESPONSE gives BYTES
                                with that lamp's number in bytes 1 and 2 and
                                moves to the next lamp

   Usage: uhid-reports FILE SECONDS (needs write access to /dev/uhid) */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/uhid.h>
#include <poll.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

#define MOST 16

struct bytes
{
    uint8_t b[UHID_DATA_MAX];
    size_t n;
};

static volatile sig_atomic_t ended;
static struct bytes feature[MOST], input[MOST], lamp;
static int features, inputs, period = 40, lamp_request = -1, lamp_response = -1, lamp_next;

static void on_signal(int s)
{
    (void)s;
    ended = 1;
}

static size_t unhex(const char *t, uint8_t *out, size_t room)
{
    size_t n = 0;
    int used;
    unsigned v;
    while (n < room && sscanf(t, " %2x%n", &v, &used) == 1) {
        out[n++] = (uint8_t)v;
        t += used;
    }
    return n;
}

static void print(const char *what, const uint8_t *b, size_t n)
{
    printf("%s", what);
    for (size_t k = 0; k < n; k++)
        printf(" %02x", b[k]);
    printf("\n");
}

static int load(const char *path, struct uhid_event *create)
{
    static char line[8192];
    struct uhid_create2_req *c = &create->u.create2;
    FILE *f = fopen(path, "r");
    if (!f)
        return -1;
    create->type = UHID_CREATE2;
    while (fgets(line, sizeof line, f)) {
        unsigned a, b, d;
        int used = 0;
        line[strcspn(line, "\r\n")] = 0;
        if (!strncmp(line, "name ", 5))
            snprintf((char *)c->name, sizeof c->name, "%.127s", line + 5);
        else if (sscanf(line, "id %x %x %x", &a, &b, &d) == 3)
            c->bus = (uint16_t)a, c->vendor = b, c->product = d;
        else if (!strncmp(line, "descriptor ", 11))
            c->rd_size = (uint16_t)unhex(line + 11, c->rd_data, sizeof c->rd_data);
        else if (line[0] == '+')
            c->rd_size += (uint16_t)unhex(line + 1, c->rd_data + c->rd_size, sizeof c->rd_data - c->rd_size);
        else if (!strncmp(line, "feature ", 8) && features < MOST) {
            feature[features].n = unhex(line + 8, feature[features].b, UHID_DATA_MAX);
            features++;
        } else if (sscanf(line, "input %d %n", &period, &used) == 1 && used && inputs < MOST) {
            input[inputs].n = unhex(line + used, input[inputs].b, UHID_DATA_MAX);
            inputs++;
        } else if (sscanf(line, "lamps %x %x %n", &a, &b, &used) == 2 && used) {
            lamp_request = (int)a, lamp_response = (int)b;
            lamp.n = unhex(line + used, lamp.b, UHID_DATA_MAX);
        }
    }
    fclose(f);
    return c->rd_size ? 0 : -1;
}

static void answer_read(int fd, const struct uhid_event *ev)
{
    struct uhid_event r = { .type = UHID_GET_REPORT_REPLY };
    struct bytes *from = NULL;
    int id = ev->u.get_report.rnum;
    r.u.get_report_reply.id = ev->u.get_report.id;
    r.u.get_report_reply.err = EIO;
    if (id == lamp_response && lamp.n > 2) {
        lamp.b[1] = (uint8_t)lamp_next;
        lamp.b[2] = (uint8_t)(lamp_next >> 8);
        lamp_next++;
        from = &lamp;
    }
    for (int k = 0; !from && k < features; k++)
        if (feature[k].b[0] == id)
            from = &feature[k];
    if (from) {
        r.u.get_report_reply.err = 0;
        r.u.get_report_reply.size = (uint16_t)from->n;
        memcpy(r.u.get_report_reply.data, from->b, from->n);
    }
    printf("READ report %02x type %u %s\n", id, ev->u.get_report.rtype, from ? "answered" : "refused");
    if (write(fd, &r, sizeof r) < 0)
        perror("answer");
}

static void answer_write(int fd, const struct uhid_event *ev)
{
    struct uhid_event r = { .type = UHID_SET_REPORT_REPLY };
    r.u.set_report_reply.id = ev->u.set_report.id;
    print("WRITE", ev->u.set_report.data, ev->u.set_report.size);
    if (ev->u.set_report.rnum == lamp_request && ev->u.set_report.size > 2)
        lamp_next = ev->u.set_report.data[1] | ev->u.set_report.data[2] << 8;
    if (write(fd, &r, sizeof r) < 0)
        perror("answer");
}

static int64_t now_ms(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (int64_t)t.tv_sec * 1000 + t.tv_nsec / 1000000;
}

int main(int argc, char **argv)
{
    static struct uhid_event ev;
    int fd, open_count = 0, at = 0;
    long sent = 0;
    if (argc < 3 || load(argv[1], &ev) != 0) {
        fprintf(stderr, "usage: uhid-reports FILE SECONDS\n");
        return 2;
    }
    fd = open("/dev/uhid", O_RDWR | O_CLOEXEC);
    if (fd < 0 || write(fd, &ev, sizeof ev) < 0) {
        perror("/dev/uhid");
        return 1;
    }
    signal(SIGINT, on_signal);
    signal(SIGTERM, on_signal);
    setvbuf(stdout, NULL, _IOLBF, 0);
    int64_t end = now_ms() + atoi(argv[2]) * 1000, next = now_ms();
    while (!ended && now_ms() < end) {
        struct pollfd p = { fd, POLLIN, 0 };
        int64_t wait = open_count && inputs ? next - now_ms() : 200;
        if (poll(&p, 1, wait < 0 ? 0 : (int)wait) > 0 && read(fd, &ev, sizeof ev) > 0)
            switch (ev.type) {
            case UHID_START:
                printf("START\n");
                break;
            case UHID_STOP:
                printf("STOP\n");
                break;
            case UHID_OPEN:
                open_count = 1;
                next = now_ms();
                printf("OPEN\n");
                break;
            case UHID_CLOSE:
                open_count = 0;
                printf("CLOSE after %ld input reports\n", sent);
                break;
            case UHID_GET_REPORT:
                answer_read(fd, &ev);
                break;
            case UHID_SET_REPORT:
                answer_write(fd, &ev);
                break;
            case UHID_OUTPUT:
                print("OUTPUT", ev.u.output.data, ev.u.output.size);
                break;
            }
        if (open_count && inputs && now_ms() >= next) {
            static struct uhid_event in = { .type = UHID_INPUT2 };
            in.u.input2.size = (uint16_t)input[at].n;
            memcpy(in.u.input2.data, input[at].b, input[at].n);
            if (write(fd, &in, sizeof in) > 0)
                sent++;
            at = (at + 1) % inputs;
            next += period;
        }
    }
    memset(&ev, 0, sizeof ev);
    ev.type = UHID_DESTROY;
    if (write(fd, &ev, sizeof ev) < 0)
        perror("destroy");
    printf("ENDED after %ld input reports\n", sent);
    close(fd);
    return 0;
}
