// Runs the display half of libboxscreen on a board.
//
//   try-display list
//   try-display colors STREAM [OUT]
//   try-display zoom STREAM [OUT]
//   try-display play STREAM [columns|linear] [on SOCKET WxH@HZ] [rate R] [seconds S]
//                    [draw N] [load N] [lens N] [zoom Z] [pile N] [hold S] [plain]
//   try-display bright
//
// `colors` needs no display. It sends decoded pictures through the display
// hardware into memory and holds the result against the same pictures turned
// into red, green and blue by the definition of BT.709, and by that of BT.2020
// for an HDR stream. OUT-columns.ppm and OUT-linear.ppm keep what was shown.
// `zoom` needs none either. It shows one decoded picture larger, as a whole and
// in lenses of one layer to as many as the hardware has, holds each against the
// same part of the picture enlarged by the processor, and says which lenses the
// kernel takes.
// OUT-NAME.ppm keep what was shown.
// `play` shows a stream and says what reached the display and when. SOCKET is
// `HDMI-A-1`, or `memory`, `draw N` moves a square of N pixels over the
// picture, and `load` keeps N other processes busy meanwhile. `lens N` shows a
// round lens of N pixels over it, Z times as large, and without `lens` all of it
// is Z times as large.
// `hold` keeps the last picture on for S seconds with no change, and says whether
// the hardware ran out of pixels meanwhile. The kernel clears its mark for that
// after each change (vc4_hvs.c, vc4_hvs_irq_handler), so it is read at rest.
// `pile` lays all of the picture on N more layers over it. Six of them on
// 1920x1080 at 120 Hz need a clock of 1045 MHz by the driver's own numbers
// (vc4_plane_calc_load, and vc4_kms.c, vc4_core_clock_atomic_check). A Raspberry
// Pi 4 has about 500, so the mark has to be there after such a run. When it is
// not, it says nothing about the other runs.
// An HDR stream turns the signal to HDR, and its square is drawn in the light for
// that. `plain` shows it on the usual signal.
// `bright` needs no board. It holds boxdisp_bright against the definitions.
#include "common.h"

#include <errno.h>
#include <glob.h>
#include <math.h>
#include <signal.h>
#include <sys/prctl.h>
#include <sys/wait.h>
#include <unistd.h>

#define MOST_PARTS 15 // of a lens

static const char *kind(int type) { return type == BOX_OUTPUT_HDMI ? "HDMI-A" : type == BOX_OUTPUT_MEMORY ? "memory" : "other"; }

static int list(void)
{
    int32_t error;
    BoxDisplay *d = boxdisp_open(NULL, &error);
    if (!d) { printf("open: %s\n", strerror(-error)); return 1; }
    BoxOutput o[16];
    int64_t t = now();
    int n = boxdisp_outputs(d, o, 16, 1);
    printf("%d sockets, asked in %lld us", n, (long long)(now() - t));
    t = now();
    boxdisp_outputs(d, o, 16, 0);
    printf(", read in %lld us\n", (long long)(now() - t));
    for (int i = 0; i < n; i++) {
        static BoxMode m[128];
        static uint8_t edid[1024];
        printf("%s-%d (id %d): %s, %dx%d mm, description of %d bytes\n", kind(o[i].type), o[i].number, o[i].id,
               o[i].connected ? "connected" : "nothing", o[i].millimetersWide, o[i].millimetersHigh,
               boxdisp_edid(d, o[i].id, edid, sizeof edid));
        int c = boxdisp_modes(d, o[i].id, m, 128);
        for (int k = 0; k < c; k++)
            printf("  %d: %dx%d at %d.%03d%s%s\n", k, m[k].width, m[k].height, m[k].milliHertz / 1000, m[k].milliHertz % 1000,
                   m[k].flags & BOX_MODE_PREFERRED ? ", preferred" : "", m[k].flags & BOX_MODE_INTERLACED ? ", interlaced" : "");
    }
    boxdisp_close(d);
    return 0;
}

static int find(BoxDisplay *d, const char *socket, int width, int height, double hertz, int32_t *output, int32_t *mode, int *milli)
{
    BoxOutput o[16];
    static BoxMode m[128];
    int n = boxdisp_outputs(d, o, 16, 1);
    for (int i = 0; i < n; i++) {
        char name[32];
        snprintf(name, sizeof name, "%s-%d", kind(o[i].type), o[i].number);
        if (strncmp(name, socket, strlen(socket))) continue;
        int c = boxdisp_modes(d, o[i].id, m, 128), best = -1;
        for (int k = 0; k < c; k++) {
            if (m[k].width != width || m[k].height != height || m[k].flags & BOX_MODE_INTERLACED) continue;
            double a = m[k].milliHertz / 1e3 - hertz, b = best < 0 ? 1e9 : m[best].milliHertz / 1e3 - hertz;
            if (a * a < b * b) best = k;
        }
        if (best < 0) continue;
        *output = o[i].id;
        *mode = best;
        *milli = m[best].milliHertz;
        return 0;
    }
    return -1;
}

// ----- colors --------------------------------------------------------------

typedef struct Rgb { double r, g, b; } Rgb;

static uint8_t clamp(double v) { return v < 0 ? 0 : v > 255 ? 255 : (uint8_t)(v + 0.5); }

// A value of a row in steps of 8 bits. With 10 bits it has quarters of them.
static double value(const BoxPicture *p, const uint16_t *row, uint32_t x)
{
    return p->flags & BOX_TEN_BITS ? row[x] / 256.0 : ((const uint8_t *)row)[x];
}

// The picture in red, green and blue, by BT.709, BT.601 or BT.2020, all with
// brightness from 16 to 235.
enum { BY_709, BY_601, BY_2020 };
static void convert(const BoxPicture *p, const uint8_t *from, int by, uint8_t *out)
{
    static uint16_t y[4096], c[4096];
    static const double red[] = { 0.2126, 0.299, 0.2627 }, blue[] = { 0.0722, 0.114, 0.0593 };
    double kr = red[by], kb = blue[by], kg = 1 - kr - kb;
    for (uint32_t row = 0; row < p->height; row++) {
        read_row(p, from, row, (uint8_t *)y);
        if (!(row & 1)) read_row(p, from, p->height + row / 2, (uint8_t *)c);
        for (uint32_t x = 0; x < p->width; x++) {
            double l = (value(p, y, x) - 16) * 255 / 219, u = (value(p, c, x & ~1u) - 128) * 255 / 224, v = (value(p, c, x | 1) - 128) * 255 / 224;
            uint8_t *o = out + ((size_t)row * p->width + x) * 3;
            o[0] = clamp(l + 2 * (1 - kr) * v);
            o[1] = clamp(l - 2 * (1 - kb) * kb / kg * u - 2 * (1 - kr) * kr / kg * v);
            o[2] = clamp(l + 2 * (1 - kb) * u);
        }
    }
}

static Rgb mean(const uint8_t *from, int width, int bytes, int blueFirst, double x0, double y0, double x1, double y1)
{
    double s[3] = { 0 }, n = 0;
    for (int y = (int)(y0 + 0.5); y < (int)(y1 + 0.5); y++)
        for (int x = (int)(x0 + 0.5); x < (int)(x1 + 0.5); x++, n++)
            for (int k = 0; k < 3; k++) s[k] += from[((size_t)y * (size_t)width + (size_t)x) * (size_t)bytes + (size_t)k];
    if (n < 1) n = 1;
    return blueFirst ? (Rgb){ s[2] / n, s[1] / n, s[0] / n } : (Rgb){ s[0] / n, s[1] / n, s[2] / n };
}

// How far the tiles of what was shown lie from the same tiles of the picture:
// the largest and the middle difference, in steps of 255.
static void compare(const char *what, const uint8_t *shown, int width, const BoxRect *to,
                    const uint8_t *picture, int pictureWidth, const BoxRect *from, double add, double times)
{
    static int64_t all[3 * 32 * 18];
    int n = 0;
    double worst = 0;
    for (int ty = 0; ty < 18; ty++)
        for (int tx = 0; tx < 32; tx++) {
            // The rim of a tile stays out, where the scaler mixes neighbors.
            double a = (tx + 0.1) / 32, b = (tx + 0.9) / 32, c = (ty + 0.1) / 18, e = (ty + 0.9) / 18;
            Rgb s = mean(shown, width, 4, 1, to->x + a * to->width, to->y + c * to->height, to->x + b * to->width, to->y + e * to->height);
            Rgb p = mean(picture, pictureWidth, 3, 0, from->x + a * from->width, from->y + c * from->height,
                         from->x + b * from->width, from->y + e * from->height);
            double d[3] = { s.r - (p.r * times + add), s.g - (p.g * times + add), s.b - (p.b * times + add) };
            for (int k = 0; k < 3; k++) {
                if (d[k] < 0) d[k] = -d[k];
                if (d[k] > worst) worst = d[k];
                all[n++] = (int64_t)(d[k] * 1000);
            }
        }
    qsort(all, (size_t)n, sizeof all[0], by_size);
    printf("  %-34s middle %.2f, 99 of 100 below %.2f, largest %.2f\n", what, (double)all[n / 2] / 1000,
           (double)all[n * 99 / 100] / 1000, worst);
}

// Sends what was asked for and waits until all of it is on the display. The
// answer is 1, or what the last boxdisp_commit said.
static int send_all(BoxDisplay *d)
{
    BoxFlip flip;
    int32_t fd = boxdisp_fd(d);
    for (int64_t t = now();;) {
        int sent = boxdisp_commit(d);
        if (sent < 1) return sent;
        while (sent != 2 && boxdisp_next(d, &flip) != 1) {
            boxscreen_wait(&fd, 1, 100000);
            if (now() - t > 1000000) return -ETIMEDOUT;
        }
        if (sent == 1) return 1;
        if (sent == 2) usleep(1000);
        if (now() - t > 1000000) return -ETIMEDOUT;
    }
}

static int settle(BoxDisplay *d)
{
    int sent = send_all(d);
    if (sent != 1) printf("commit: %s\n", sent < 0 ? strerror(-sent) : "nothing sent");
    return sent == 1 ? 0 : -1;
}

static int show(BoxDisplay *d, uint8_t *shown, int width)
{
    if (settle(d)) return -1;
    int e = boxdisp_read(d, shown, width * 4);
    if (e < 0) printf("read: %s\n", strerror(-e));
    return e;
}

// Decodes the first 40 pictures one after the other, keeps the last of them and
// says how many came.
static int decode_some(BoxDecoder *d, const Stream *s, BoxPicture *p)
{
    int came = 0;
    for (int unit = 0; came < 40 && unit < s->units; unit++) {
        int given = 0, got = 0;
        for (int i = 0; i < 20 && got != 1; i++) {
            if (!given) given = boxdec_feed(d, s->data + s->at[unit], (int32_t)(s->at[unit + 1] - s->at[unit]), unit);
            if (given < 0) return came;
            int32_t fd = boxdec_fd(d);
            if (given) boxscreen_wait(&fd, 1, 20000);
            while ((got = boxdec_next(d, p)) == 2) { }
        }
        if (got != 1) break;
        if (++came < 40 && unit + 1 < s->units) boxdec_release(d, p->index);
    }
    return came;
}

static int colors(const char *file, const char *keep)
{
    static Stream s;
    if (read_stream(file, &s)) return 1;
    int32_t error, output, mode;
    int milli;
    BoxDisplay *d = boxdisp_open(NULL, &error);
    if (!d) { printf("open: %s\n", strerror(-error)); return 1; }
    if (find(d, "memory", 1920, 1080, 60, &output, &mode, &milli)) { printf("no socket that writes into memory\n"); return 1; }
    int64_t t = now();
    int e = boxdisp_start(d, output, mode);
    printf("on in %lld us: %s\n", (long long)(now() - t), e < 0 ? strerror(-e) : "yes");
    if (e < 0) return 1;
    uint8_t *shown = malloc(1920 * 1080 * 4), *rgb = malloc(1920 * 1920 * 3);
    BoxRect screen = { 0, 0, 1920, 1080 };

    // The HEVC decoder has columns alone.
    for (int layout = BOX_COLUMNS; layout; layout = layout == BOX_COLUMNS && s.codec == BOX_H264 ? BOX_LINEAR : 0) {
        BoxDecoder *c = open_decoder(&s, layout, &error);
        if (!c) { printf("decoder: %s\n", strerror(-error)); return 1; }
        BoxPicture p = { 0 };
        int came = decode_some(c, &s, &p);
        if (!came) { printf("no picture came\n"); return 1; }
        printf("picture %d of %s, %ux%u, %s\n", came, file, p.width, p.height, p.layout == BOX_COLUMNS ? "columns" : "linear");
        BoxRect whole = { 0, 0, (int32_t)p.width, (int32_t)p.height };
        const uint8_t *pixels = boxdec_pixels(c, p.index, NULL);
        int by = p.flags & BOX_HDR ? BY_2020 : BY_709;

        boxdisp_picture(d, &p, &screen);
        if (show(d, shown, 1920)) return 1;
        convert(&p, pixels, by, rgb);
        compare(by == BY_2020 ? "whole display, BT.2020" : "whole display, BT.709", shown, 1920, &screen, rgb, (int)p.width, &whole, 0, 1);
        if (keep) {
            char name[512];
            snprintf(name, sizeof name, "%s-%s.ppm", keep, layout == BOX_COLUMNS ? "columns" : "linear");
            FILE *f = fopen(name, "wb");
            if (!f) { perror(name); return 1; }
            fprintf(f, "P6 1920 1080 255\n");
            for (int i = 0; i < 1920 * 1080; i++) { uint8_t b[3] = { shown[i * 4 + 2], shown[i * 4 + 1], shown[i * 4] }; fwrite(b, 1, 3, f); }
            fclose(f);
        }

        BoxRect small = { 320, 180, 1280, 720 };
        boxdisp_picture(d, &p, &small);
        if (show(d, shown, 1920)) return 1;
        compare("shrunk to 1280x720", shown, 1920, &small, rgb, (int)p.width, &whole, 0, 1);
        Rgb rim = mean(shown, 1920, 4, 1, 0, 0, 1920, 180);
        printf("  the rim is %.2f, %.2f, %.2f\n", rim.r, rim.g, rim.b);

        BoxRect from = { (int32_t)p.width / 4, (int32_t)p.height / 4, (int32_t)p.width / 6, (int32_t)p.height / 6 }, to = { 600, 300, 960, 540 };
        BoxRect part = { from.x << 16, from.y << 16, from.width << 16, from.height << 16 };
        boxdisp_picture(d, &p, &screen);
        e = boxdisp_lens(d, &part, &to, 1);
        if (e < 0) printf("  lens: %s\n", strerror(-e));
        if (show(d, shown, 1920)) return 1;
        compare("the lens, three times as large", shown, 1920, &to, rgb, (int)p.width, &from, 0, 1);
        BoxRect outside = { ((int32_t)p.width - 10) << 16, 0, 100 << 16, 100 << 16 };
        boxdisp_lens(d, &outside, &to, 1);
        if (show(d, shown, 1920)) return 1;
        compare("a lens that reaches outside is off", shown, 1920, &screen, rgb, (int)p.width, &whole, 0, 1);
        boxdisp_lens(d, NULL, NULL, 0);

        void *canvas;
        int32_t stride;
        e = boxdisp_canvas(d, 960, 540, &canvas, &stride);
        if (e < 0) { printf("canvas: %s\n", strerror(-e)); return 1; }
        // Half opaque: 128 of 255, and so is its color with white. The canvas
        // is half as large as the display and the hardware makes up for it.
        for (int y = 0; y < 540; y++) memset((uint8_t *)canvas + (size_t)y * (size_t)stride, 128, 960 * 4);
        BoxRect quarter = { 240, 135, 480, 270 }, middle = { 480, 270, 960, 540 };
        BoxRect under = { (int32_t)p.width / 4, (int32_t)p.height / 4, (int32_t)p.width / 2, (int32_t)p.height / 2 };
        e = boxdisp_overlay(d, &quarter, &middle);
        if (e < 0) { printf("overlay: %s\n", strerror(-e)); return 1; }
        if (show(d, shown, 1920)) return 1;
        compare("under a half opaque white", shown, 1920, &middle, rgb, (int)p.width, &under, 128, 127.0 / 255);
        BoxRect top = { 0, 0, 1920, 270 }, topFrom = { 0, 0, (int32_t)p.width, (int32_t)p.height / 4 };
        compare("beside it", shown, 1920, &top, rgb, (int)p.width, &topFrom, 0, 1);
        boxdisp_overlay(d, NULL, NULL);
        if (show(d, shown, 1920)) return 1;
        compare("the overlay off again", shown, 1920, &screen, rgb, (int)p.width, &whole, 0, 1);
        // The control: with another definition the difference has to show.
        convert(&p, pixels, by == BY_2020 ? BY_709 : BY_601, rgb);
        compare(by == BY_2020 ? "the same against BT.709" : "the same against BT.601", shown, 1920, &screen, rgb, (int)p.width, &whole, 0, 1);

        boxdisp_picture(d, NULL, NULL);
        if (show(d, shown, 1920)) return 1;
        Rgb none = mean(shown, 1920, 4, 1, 0, 0, 1920, 1080);
        printf("  no picture: %.2f, %.2f, %.2f\n", none.r, none.g, none.b);
        int freed = 0;
        for (int i; (i = boxdisp_freed(d)) >= 0;) { boxdec_release(c, i); freed++; }
        printf("  buffers given back: %d\n", freed);
        boxdisp_forget(d);
        boxdec_close(c);
    }
    t = now();
    boxdisp_close(d);
    printf("off in %lld us\n", (long long)(now() - t));
    return 0;
}

// ----- zoom ----------------------------------------------------------------

// A round lens in the middle of a display that the picture fills, `times` as
// large, of 2 * steps - 1 layers: one wide one across the middle and narrower
// ones above and below it, each of which reaches over the one before by a row of
// the picture or more.
static int round_lens(int width, int height, int pictureWidth, int pictureHeight, int size, double times, int steps, BoxRect *from, BoxRect *to)
{
    double inner = 2 * sqrt(steps / (steps + 1.0)) / (1 + sqrt(steps / (steps + 1.0))) * size / 2;
    double kx = pictureWidth / (double)width / times, ky = pictureHeight / (double)height / times;
    int n = 0;
    for (int i = 1; i <= steps; i++) {
        double a = inner * sqrt(1 - (i - 1.0) / steps), b = inner * sqrt((double)i / steps), before = inner * sqrt((i - 1.0) / steps);
        double over = b - before + 1.5 / ky;
        if (over < 2.5 / ky) over = 2.5 / ky;
        for (int below = 0; below < (i == 1 ? 1 : 2); below++, n++) {
            double top = i == 1 ? -b : below ? b - over : -b, bottom = i == 1 ? b : below ? b : over - b;
            int x0 = (int)(width / 2.0 - a + 0.5), x1 = (int)(width / 2.0 + a + 0.5), y0 = (int)(height / 2.0 + top + 0.5), y1 = (int)(height / 2.0 + bottom + 0.5);
            to[n] = (BoxRect){ x0, y0, x1 - x0, y1 - y0 };
            from[n] = (BoxRect){ (int32_t)((pictureWidth / 2.0 + (x0 - width / 2.0) * kx) * 65536), (int32_t)((pictureHeight / 2.0 + (y0 - height / 2.0) * ky) * 65536),
                                 (int32_t)((x1 - x0) * kx * 65536), (int32_t)((y1 - y0) * ky * 65536) };
        }
    }
    return n;
}

// How far what was shown lies from the picture enlarged by the processor, which
// mixes the four nearest pixels, inside a circle or a whole rectangle: the middle
// difference, the ninety-ninth and the largest, in steps of 255. The display
// hardware mixes sixteen pixels, so sharp edges differ a little.
static void held(const char *what, const uint8_t *shown, const uint8_t *rgb, int width, int height, const BoxRect *to, double times, double atX, double atY, int circle)
{
    static int64_t all[1920 * 1080];
    int n = 0;
    for (int y = to->y < 0 ? 0 : to->y; y < to->y + to->height && y < 1080; y += 3)
        for (int x = to->x < 0 ? 0 : to->x; x < to->x + to->width && x < 1920; x += 3) {
            double dx = x + 0.5 - (to->x + to->width / 2.0), dy = y + 0.5 - (to->y + to->height / 2.0);
            if (circle && sqrt(dx * dx + dy * dy) > to->width / 2.0 * 0.9) continue;
            double u = (atX + (x + 0.5 - 960) / times) * width / 1920 - 0.5, v = (atY + (y + 0.5 - 540) / times) * height / 1080 - 0.5;
            if (u < 1 || v < 1 || u > width - 3 || v > height - 3) continue;
            int i = (int)u, k = (int)v;
            double most = 0;
            for (int c = 0; c < 3; c++) {
                const uint8_t *q = rgb + ((size_t)k * (size_t)width + (size_t)i) * 3 + c;
                double want = (q[0] * (1 - (u - i)) + q[3] * (u - i)) * (1 - (v - k)) + (q[width * 3] * (1 - (u - i)) + q[width * 3 + 3] * (u - i)) * (v - k);
                double is = shown[((size_t)y * 1920 + (size_t)x) * 4 + (size_t)(2 - c)], off = is > want ? is - want : want - is;
                if (off > most) most = off;
            }
            all[n++] = (int64_t)(most * 1000);
        }
    if (!n) { printf("  %-46s nothing to hold it against\n", what); return; }
    qsort(all, (size_t)n, sizeof all[0], by_size);
    printf("  %-46s middle %.1f, 99 of 100 below %.1f, largest %.1f\n", what, (double)all[n / 2] / 1000, (double)all[n * 99 / 100] / 1000, (double)all[n - 1] / 1000);
}

static void keep_shown(const char *keep, const char *name, const uint8_t *shown)
{
    if (!keep) return;
    char path[512];
    snprintf(path, sizeof path, "%s-%s.ppm", keep, name);
    FILE *f = fopen(path, "wb");
    if (!f) { perror(path); return; }
    fprintf(f, "P6 1920 1080 255\n");
    for (int i = 0; i < 1920 * 1080; i++) { uint8_t b[3] = { shown[i * 4 + 2], shown[i * 4 + 1], shown[i * 4] }; fwrite(b, 1, 3, f); }
    fclose(f);
}

static int zoom(const char *file, const char *keep)
{
    static Stream s;
    if (read_stream(file, &s)) return 1;
    int32_t error, output, mode;
    int milli;
    BoxDisplay *d = boxdisp_open(NULL, &error);
    if (!d) { printf("open: %s\n", strerror(-error)); return 1; }
    if (find(d, "memory", 1920, 1080, 60, &output, &mode, &milli)) { printf("no socket that writes into memory\n"); return 1; }
    int e = boxdisp_start(d, output, mode);
    if (e < 0) { printf("on: %s\n", strerror(-e)); return 1; }
    BoxDecoder *c = open_decoder(&s, BOX_LINEAR, &error);
    if (!c) { printf("decoder: %s\n", strerror(-error)); return 1; }
    BoxPicture p = { 0 };
    if (!decode_some(c, &s, &p)) { printf("no picture came\n"); return 1; }
    int w = (int)p.width, h = (int)p.height;
    printf("a picture of %dx%d, a lens has %d layers here\n", w, h, boxdisp_lenses(d));
    uint8_t *shown = malloc(1920 * 1080 * 4), *rgb = malloc(1920 * 1920 * 3);
    convert(&p, boxdec_pixels(c, p.index, NULL), p.flags & BOX_HDR ? BY_2020 : BY_709, rgb);
    BoxRect screen = { 0, 0, 1920, 1080 }, from[MOST_PARTS], to[MOST_PARTS];
    boxdisp_picture(d, &p, &screen);
    if (show(d, shown, 1920)) return 1;
    held("as it is", shown, rgb, w, h, &screen, 1, 960, 540, 0);

    static const double times[] = { 1.25, 2, 4, 16 };
    char name[64];
    for (int i = 0; i < 4; i++)
        for (int corner = 0; corner < 2; corner++) {
            // The point in the middle of the display, and the last corner.
            double x = corner ? 1920 - 960 / times[i] : 960, y = corner ? 1080 - 540 / times[i] : 540;
            BoxRect all = { (int32_t)(960 - x * times[i]), (int32_t)(540 - y * times[i]), (int32_t)(1920 * times[i]), (int32_t)(1080 * times[i]) };
            boxdisp_place(d, &all);
            snprintf(name, sizeof name, "all of it, %.2f times, %s", times[i], corner ? "last corner" : "middle");
            if (show(d, shown, 1920)) { printf("  %s: refused\n", name); return 1; }
            held(name, shown, rgb, w, h, &screen, times[i], x, y, 0);
            if (i == 1) keep_shown(keep, corner ? "all-corner" : "all", shown);
        }
    boxdisp_place(d, &screen);

    static const int sizes[] = { 400, 1080 };
    for (int k = 0; k < 2; k++)
        for (int i = 0; i < 4; i++)
            for (int turn = 0; turn < 3; turn++) {
                // One layer, seven, and as many as the hardware takes.
                int most = (boxdisp_lenses(d) + 1) / 2, steps = turn == 0 ? 1 : turn == 1 ? 4 : most;
                int n = round_lens(1920, 1080, w, h, sizes[k], times[i], steps, from, to);
                BoxRect circle = { 960 - sizes[k] / 2, 540 - sizes[k] / 2, sizes[k], sizes[k] };
                snprintf(name, sizeof name, "%d pixels, %.2f times, %d layers", sizes[k], times[i], n);
                e = boxdisp_lens(d, from, to, n);
                if (e < 0) { printf("  %-46s %s\n", name, strerror(-e)); continue; }
                if ((e = send_all(d)) != 1) {
                    printf("  %-46s the kernel refuses it: %s\n", name, strerror(-e));
                    boxdisp_lens(d, NULL, NULL, 0);
                    settle(d);
                    continue;
                }
                if (boxdisp_read(d, shown, 1920 * 4) < 0) return 1;
                // One layer is a square inside the circle.
                BoxRect square = to[0];
                held(name, shown, rgb, w, h, steps == 1 ? &square : &circle, times[i], 960, 540, steps > 1);
                if (turn == 2 && times[i] == 2) keep_shown(keep, k ? "lens-1080" : "lens-400", shown);
            }
    boxdisp_close(d);
    boxdec_close(c);
    return 0;
}

// ----- drawings over HDR ---------------------------------------------------

static double light_of(double v) { return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4); }

static double value_of(double light)
{
    double y = pow(light * 203 / 10000, 2610.0 / 16384);
    return 255 * pow((3424.0 / 4096 + 2413.0 / 128 * y) / (1 + 2392.0 / 128 * y), 2523.0 / 32);
}

// Every gray, and colors by chance, each opaque and half opaque.
static int bright(void)
{
    enum { COUNT = 200000 };
    static uint32_t from[COUNT], into[COUNT];
    uint32_t chance = 1;
    for (int i = 0; i < COUNT; i++) {
        chance = chance * 1664525 + 1013904223;
        uint32_t a = i & 1 ? 128 : 255, c = i < 512 ? (uint32_t)(i / 2) * 0x10101 : chance >> 8, p = a << 24;
        for (int k = 0; k < 24; k += 8) p |= ((c >> k & 255) * a + 127) / 255 << k;
        from[i] = p;
    }
    int64_t t = now();
    boxdisp_bright(into, from, COUNT);
    t = now() - t;
    double worst[2] = { 0 };
    for (int i = 0; i < COUNT; i++) {
        double a = from[i] >> 24, l[3], want[3];
        for (int k = 0; k < 3; k++) l[k] = light_of((from[i] >> (16 - 8 * k) & 255) / a);
        want[0] = value_of(0.6274 * l[0] + 0.3293 * l[1] + 0.0433 * l[2]);
        want[1] = value_of(0.0691 * l[0] + 0.9195 * l[1] + 0.0114 * l[2]);
        want[2] = value_of(0.0164 * l[0] + 0.0880 * l[1] + 0.8956 * l[2]);
        if (into[i] >> 24 != from[i] >> 24) { printf("another alpha at %d\n", i); return 1; }
        for (int k = 0; k < 3; k++) {
            double off = fabs((into[i] >> (16 - 8 * k) & 255) - want[k] * a / 255);
            if (off > worst[i & 1]) worst[i & 1] = off;
        }
    }
    uint32_t ends[3] = { 0, 0xff000000, 0xffffffff };
    boxdisp_bright(ends, ends, 3);
    printf("white is %08x, black %08x, nothing %08x\n", ends[2], ends[1], ends[0]);
    printf("off by %.2f at most, half opaque %.2f, %.0f ns a pixel\n", worst[0], worst[1], (double)t * 1000 / COUNT);
    return !(worst[0] < 1.5 && worst[1] < 1.5 && !ends[0] && ends[1] == 0xff000000 && ends[2] == 0xff949494);
}

// ----- play ----------------------------------------------------------------

// A number out of what the display driver tells in debugfs: the first line of
// `file` that `format` fits. Only root can read it.
static int driver_says(const char *file, const char *format, unsigned long *value)
{
    char path[100], line[256];
    glob_t found = { 0 };
    int told = 0;
    snprintf(path, sizeof path, "/sys/kernel/debug/dri/*/%s", file);
    if (!glob(path, 0, NULL, &found))
        for (size_t i = 0; i < found.gl_pathc && !told; i++) {
            FILE *f = fopen(found.gl_pathv[i], "r");
            if (!f) continue;
            while (!told && fgets(line, sizeof line, f)) told = sscanf(line, format, value) == 1;
            fclose(f);
        }
    globfree(&found);
    return told;
}

// Waits while nothing changes, and says how the hardware did.
static void hold_still(double seconds)
{
    unsigned long status = 0, wanted = 0;
    usleep((useconds_t)(seconds * 1e6));
    int told = driver_says("hvs_regs", " SCALER_DISPSTAT = %lx", &status);
    driver_says("state", " Core Clock Rate: %lu", &wanted);
    // SCALER_DISPSTAT_EUFLOW in vc4_regs.h, for each of the three displays it can feed.
    printf("  %.1f seconds with no change: the hardware %s, the driver wants a clock of %.0f MHz\n", seconds,
           !told ? "does not say how it did" : status & 0x2020200 ? "ran out of pixels" : "kept up", (double)wanted / 1e6);
}

static int play(int argc, char **argv)
{
    int layout = BOX_LINEAR, width = 1920, height = 1080, square = 0, load = 0, lens = 0, pile = 0, plain = 0;
    double hertz = 60, rate = 60, seconds = 10, times = 0, hold = 0;
    const char *socket = "HDMI-A-1";
    for (int i = 3; i < argc; i++) {
        if (!strcmp(argv[i], "columns")) layout = BOX_COLUMNS;
        else if (!strcmp(argv[i], "linear")) layout = BOX_LINEAR;
        else if (!strcmp(argv[i], "on") && i + 2 < argc) { socket = argv[++i]; sscanf(argv[++i], "%dx%d@%lf", &width, &height, &hertz); }
        else if (!strcmp(argv[i], "rate") && i + 1 < argc) rate = atof(argv[++i]);
        else if (!strcmp(argv[i], "seconds") && i + 1 < argc) seconds = atof(argv[++i]);
        else if (!strcmp(argv[i], "draw") && i + 1 < argc) square = atoi(argv[++i]);
        else if (!strcmp(argv[i], "load") && i + 1 < argc) load = atoi(argv[++i]);
        else if (!strcmp(argv[i], "lens") && i + 1 < argc) lens = atoi(argv[++i]);
        else if (!strcmp(argv[i], "zoom") && i + 1 < argc) times = atof(argv[++i]);
        else if (!strcmp(argv[i], "pile") && i + 1 < argc) pile = atoi(argv[++i]);
        else if (!strcmp(argv[i], "hold") && i + 1 < argc) hold = atof(argv[++i]);
        else if (!strcmp(argv[i], "plain")) plain = 1;
    }
    if (pile > MOST_PARTS) pile = MOST_PARTS;
    if (times < 1) times = lens ? 2 : 1;
    static Stream s;
    if (read_stream(argv[2], &s)) return 1;
    int32_t error, output, mode;
    int milli;
    BoxDisplay *d = boxdisp_open(NULL, &error);
    if (!d) { printf("open: %s\n", strerror(-error)); return 1; }
    if (find(d, socket, width, height, hertz, &output, &mode, &milli)) { printf("no %dx%d on %s\n", width, height, socket); return 1; }
    int64_t t = now();
    int e = boxdisp_start(d, output, mode);
    printf("%s %dx%d at %d.%03d, on in %lld us: %s\n", socket, width, height, milli / 1000, milli % 1000, (long long)(now() - t),
           e < 0 ? strerror(-e) : "yes");
    if (e < 0) return 1;
    BoxDecoder *c = open_decoder(&s, layout, &error);
    if (!c) { printf("decoder: %s\n", strerror(-error)); return 1; }

    pid_t others[16];
    for (int i = 0; i < load && i < 16; i++)
        if (!(others[i] = fork())) {
            // A run that stops early leaves none of them behind.
            prctl(PR_SET_PDEATHSIG, SIGKILL);
            for (volatile unsigned n = 0;; n++) { }
        }

    static int64_t fed[MOST], decoded[MOST], took[MOST], waited[MOST], gap[MOST];
    int units = (int)(seconds * rate);
    if (units > MOST) units = MOST;
    int given = 0, came = 0, shown = 0, changes = 0, full = 0, sizes = 0, refused = 0, drawn = 0, busyCanvas = 0;
    uint32_t firstRefresh = 0, lastRefresh = 0;
    int64_t lastStamp = -1, lastFlip = 0, start = now(), end = start, drawing = 0;
    double before = busy();
    int missed = 0, parted = 0, lensWaits = 0, wide = 0;
    while (now() - start < (int64_t)(seconds * 1e6) + 300000) {
        t = now();
        int64_t due = start + (int64_t)(given * 1e6 / rate);
        if (given < units && t >= due) {
            int u = given % s.units;
            e = boxdec_feed(c, s.data + s.at[u], (int32_t)(s.at[u + 1] - s.at[u]), given);
            if (e < 0) { printf("feed: %s\n", strerror(-e)); break; }
            if (e) { fed[given++] = t; continue; }
            full++;
            due = t + 1000;
        }
        // The program that shows a stream also wakes this often.
        int64_t wait = given < units && due - now() < 5000 ? due - now() : 5000;
        int32_t fds[2] = { boxdec_fd(c), boxdisp_fd(d) };
        int r = boxscreen_wait(fds, 2, wait < 0 ? 0 : wait);
        if (r < 0) { printf("wait: %s\n", strerror(-r)); break; }
        BoxPicture p;
        while ((e = boxdec_next(c, &p)) > 0) {
            if (e == 2) { sizes++; boxdisp_forget(d); continue; }
            decoded[p.stamp] = now();
            came++;
            if (came == 1 && p.flags & BOX_HDR && !plain) {
                BoxLight light;
                boxdec_light(c, p.index, &light);
                int64_t b = now();
                int w = boxdisp_hdr(d, &light);
                printf("  the signal turned to HDR in %lld us: %s\n", (long long)(now() - b), w < 0 ? strerror(-w) : "yes");
                wide = !w;
            }
            // As large as it fits, in the middle.
            BoxRect to = { 0, 0, width, (int32_t)((int64_t)width * p.height / p.width) };
            if (to.height > height) { to.height = height; to.width = (int32_t)((int64_t)height * p.width / p.height); }
            if (!lens && times > 1) { to.width = (int32_t)(to.width * times); to.height = (int32_t)(to.height * times); }
            to.x = (width - to.width) / 2;
            to.y = (height - to.height) / 2;
            if (lens && came == 1) {
                BoxRect from[MOST_PARTS], parts[MOST_PARTS];
                for (int steps = 8; steps; steps--) {
                    int n = round_lens(width, height, (int)p.width, (int)p.height, lens, times, steps, from, parts);
                    if (n > boxdisp_lenses(d) || (steps > 1 && from[n - 1].width < 2 << 16)) continue;
                    printf("  a lens of %d layers: %s\n", n, boxdisp_lens(d, from, parts, n) < 0 ? "no" : "yes");
                    break;
                }
            }
            if (pile > 0 && came == 1) {
                BoxRect from[MOST_PARTS], parts[MOST_PARTS];
                for (int i = 0; i < pile; i++) {
                    from[i] = (BoxRect){ 0, 0, (int32_t)p.width << 16, (int32_t)p.height << 16 };
                    parts[i] = to;
                }
                printf("  the picture on %d more layers: %s\n", pile, boxdisp_lens(d, from, parts, pile) < 0 ? "no" : "yes");
            }
            int w = boxdisp_picture(d, &p, &to);
            if (w < 0) { printf("picture: %s\n", strerror(-w)); return 1; }
            lensWaits = 0;
            if (square) {
                void *canvas;
                int32_t stride;
                int64_t b = now();
                w = boxdisp_canvas(d, width, height, &canvas, &stride);
                if (w >= 0) {
                    static int32_t last[3] = { -1, -1, -1 }; // where the square is on each canvas
                    uint32_t color = 0xc8c8c8c8;
                    if (wide) boxdisp_bright(&color, &color, 1);
                    int32_t at = (int32_t)((p.stamp * 8) % (width - square));
                    for (int y = 0; y < square; y++) {
                        uint8_t *line = (uint8_t *)canvas + (size_t)(y + 100) * (size_t)stride;
                        if (last[w] >= 0) memset(line + (size_t)last[w] * 4, 0, (size_t)square * 4);
                        for (int x = 0; x < square; x++) memcpy(line + ((size_t)at + (size_t)x) * 4, &color, 4);
                    }
                    last[w] = at;
                    BoxRect part = { 0, 100, width, square };
                    boxdisp_overlay(d, &part, &part);
                    drawn++;
                    drawing += now() - b;
                } else busyCanvas++;
            }
        }
        if (e < 0) { printf("next: %s\n", strerror(-e)); break; }
        BoxFlip f;
        while ((e = boxdisp_next(d, &f)) == 1) {
            changes++;
            end = now();
            if (!firstRefresh) firstRefresh = f.refresh;
            lastRefresh = f.refresh;
            if (f.stamp > lastStamp) {
                took[shown] = f.micros - fed[f.stamp];
                waited[shown] = f.micros - decoded[f.stamp];
                if (lastFlip) { gap[shown] = f.micros - lastFlip; if (gap[shown] * milli > 1500000000LL) missed++; }
                lastFlip = f.micros;
                lastStamp = f.stamp;
                shown++;
            }
        }
        if (e < 0) { printf("event: %s\n", strerror(-e)); break; }
        // A lens that was left out goes along with the next picture.
        e = lensWaits ? 0 : boxdisp_commit(d);
        if (e < 0) { printf("commit: %s\n", strerror(-e)); refused++; break; }
        if (e == 3) { lensWaits = 1; parted++; }
        for (int i; (i = boxdisp_freed(d)) >= 0;) boxdec_release(c, i);
    }
    double used = 100 * (busy() - before) / ((double)(now() - start) / 1e6);
    for (int i = 0; i < load && i < 16; i++) { kill(others[i], SIGKILL); waitpid(others[i], NULL, 0); }
    if (hold > 0) hold_still(hold);
    if (wide) {
        t = now();
        e = boxdisp_hdr(d, NULL);
        printf("  and back in %lld us: %s\n", (long long)(now() - t), e < 0 ? strerror(-e) : "yes");
    }
    printf("  %d given at %.2f a second, %d decoded, %d shown, %d changes in %u refreshes, sizes told %d, input full %d, refused %d\n",
           given, rate, came, shown, changes, lastRefresh - firstRefresh + 1, sizes, full, refused);
    if (shown > 1) {
        qsort(took, (size_t)shown, sizeof took[0], by_size);
        qsort(waited, (size_t)shown, sizeof waited[0], by_size);
        qsort(gap + 1, (size_t)shown - 1, sizeof gap[0], by_size);
        printf("  from the unit to the refresh: median %lld, p95 %lld, p99 %lld, max %lld us\n", (long long)took[shown / 2],
               (long long)took[shown * 95 / 100], (long long)took[shown * 99 / 100], (long long)took[shown - 1]);
        printf("  from the picture to the refresh: median %lld, p95 %lld, max %lld us\n", (long long)waited[shown / 2],
               (long long)waited[shown * 95 / 100], (long long)waited[shown - 1]);
        printf("  between new pictures: median %lld, p99 %lld, max %lld us, %d gaps of more than one refresh\n",
               (long long)gap[shown / 2], (long long)gap[shown * 99 / 100], (long long)gap[shown - 1], missed);
        printf("  %.2f pictures a second, processor %.1f%% of one core\n", (shown - 1) * 1e6 / (double)(end - start), used);
    }
    if (square) printf("  drawn %d times in %lld us each, no canvas free %d times\n", drawn, (long long)(drawn ? drawing / drawn : 0), busyCanvas);
    t = now();
    boxdisp_close(d);
    boxdec_close(c);
    printf("  off in %lld us, %d changes went out without the lens first\n", (long long)(now() - t), parted);
    return 0;
}

int main(int argc, char **argv)
{
    setvbuf(stdout, NULL, _IOLBF, 0);
    if (argc > 1 && !strcmp(argv[1], "list")) return list();
    if (argc > 1 && !strcmp(argv[1], "bright")) return bright();
    if (argc > 2 && !strcmp(argv[1], "colors")) return colors(argv[2], argc > 3 ? argv[3] : NULL);
    if (argc > 2 && !strcmp(argv[1], "zoom")) return zoom(argv[2], argc > 3 ? argv[3] : NULL);
    if (argc > 2 && !strcmp(argv[1], "play")) return play(argc, argv);
    return 2;
}
