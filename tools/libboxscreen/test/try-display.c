// Runs the display half of libboxscreen on a board.
//
//   try-display list
//   try-display colors STREAM [OUT]
//   try-display play STREAM [columns|linear] [on SOCKET WxH@HZ] [rate R] [seconds S]
//                    [draw N] [load N]
//
// `colors` needs no display. It sends decoded pictures through the display
// hardware into memory and holds the result against the same pictures turned
// into red, green and blue by the definition of BT.709. OUT-columns.ppm and
// OUT-linear.ppm keep what was shown.
// `play` shows a stream and says what reached the display and when. SOCKET is
// `HDMI-A-1`, or `memory`, `draw N` moves a square of N pixels over the
// picture, and `load` keeps N other processes busy meanwhile.
#include "common.h"

#include <errno.h>
#include <signal.h>
#include <sys/wait.h>
#include <unistd.h>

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

// The picture in red, green and blue, by BT.709 or BT.601, both with
// brightness from 16 to 235.
static void convert(const BoxPicture *p, const uint8_t *from, int bt601, uint8_t *out)
{
    static uint8_t y[4096], c[4096];
    double kr = bt601 ? 0.299 : 0.2126, kb = bt601 ? 0.114 : 0.0722, kg = 1 - kr - kb;
    for (uint32_t row = 0; row < p->height; row++) {
        read_row(p, from, row, y);
        if (!(row & 1)) read_row(p, from, p->height + row / 2, c);
        for (uint32_t x = 0; x < p->width; x++) {
            double l = (y[x] - 16) * 255.0 / 219, u = (c[x & ~1u] - 128) * 255.0 / 224, v = (c[x | 1] - 128) * 255.0 / 224;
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

static int settle(BoxDisplay *d)
{
    BoxFlip flip;
    int sent = boxdisp_commit(d);
    if (sent != 1) { printf("commit: %s\n", sent < 0 ? strerror(-sent) : "nothing sent"); return -1; }
    int32_t fd = boxdisp_fd(d);
    int64_t t = now();
    while (boxdisp_next(d, &flip) != 1) {
        boxscreen_wait(&fd, 1, 100000);
        if (now() - t > 1000000) { printf("the change never reached the display\n"); return -1; }
    }
    return 0;
}

static int show(BoxDisplay *d, uint8_t *shown, int width)
{
    if (settle(d)) return -1;
    int e = boxdisp_read(d, shown, width * 4);
    if (e < 0) printf("read: %s\n", strerror(-e));
    return e;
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

    for (int layout = BOX_COLUMNS; layout; layout = layout == BOX_COLUMNS ? BOX_LINEAR : 0) {
        BoxDecoder *c = boxdec_open("/dev/video10", 1920, 1080, layout, 4, &error);
        if (!c) { printf("decoder: %s\n", strerror(-error)); return 1; }
        BoxPicture p = { 0 };
        int32_t fd = boxdec_fd(c);
        int given = 0, came = 0;
        while (came < 40 && given < s.units) {
            boxdec_feed(c, s.data + s.at[given], (int32_t)(s.at[given + 1] - s.at[given]), given);
            given++;
            int r = 0;
            for (int i = 0; i < 20 && r != 1; i++) { boxscreen_wait(&fd, 1, 20000); while ((r = boxdec_next(c, &p)) == 2); }
            if (r != 1) break;
            if (++came < 40 && given < s.units) boxdec_release(c, p.index);
        }
        printf("picture %d of %s, %ux%u, %s\n", came, file, p.width, p.height, p.layout == BOX_COLUMNS ? "columns" : "linear");
        BoxRect whole = { 0, 0, (int32_t)p.width, (int32_t)p.height };
        const uint8_t *pixels = boxdec_pixels(c, p.index, NULL);

        boxdisp_picture(d, &p, &screen);
        if (show(d, shown, 1920)) return 1;
        convert(&p, pixels, 0, rgb);
        compare("whole display, BT.709", shown, 1920, &screen, rgb, (int)p.width, &whole, 0, 1);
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
        boxdisp_picture(d, &p, &screen);
        e = boxdisp_lens(d, &from, &to);
        if (e < 0) printf("  lens: %s\n", strerror(-e));
        if (show(d, shown, 1920)) return 1;
        compare("the lens, three times as large", shown, 1920, &to, rgb, (int)p.width, &from, 0, 1);
        BoxRect outside = { (int32_t)p.width - 10, 0, 100, 100 };
        boxdisp_lens(d, &outside, &to);
        if (show(d, shown, 1920)) return 1;
        compare("a lens that reaches outside is off", shown, 1920, &screen, rgb, (int)p.width, &whole, 0, 1);
        boxdisp_lens(d, NULL, NULL);

        void *canvas;
        int32_t stride;
        e = boxdisp_canvas(d, 960, 540, &canvas, &stride);
        if (e < 0) { printf("canvas: %s\n", strerror(-e)); return 1; }
        // Half opaque: 128 of 255, and so is its color with white. The canvas
        // is half as large as the display and the hardware makes up for it.
        for (int y = 0; y < 540; y++) memset((uint8_t *)canvas + (size_t)y * (size_t)stride, 128, 960 * 4);
        BoxRect quarter = { 240, 135, 480, 270 }, part = { 480, 270, 960, 540 };
        BoxRect under = { (int32_t)p.width / 4, (int32_t)p.height / 4, (int32_t)p.width / 2, (int32_t)p.height / 2 };
        e = boxdisp_overlay(d, &quarter, &part);
        if (e < 0) { printf("overlay: %s\n", strerror(-e)); return 1; }
        if (show(d, shown, 1920)) return 1;
        compare("under a half opaque white", shown, 1920, &part, rgb, (int)p.width, &under, 128, 127.0 / 255);
        BoxRect top = { 0, 0, 1920, 270 }, topFrom = { 0, 0, (int32_t)p.width, (int32_t)p.height / 4 };
        compare("beside it", shown, 1920, &top, rgb, (int)p.width, &topFrom, 0, 1);
        boxdisp_overlay(d, NULL, NULL);
        if (show(d, shown, 1920)) return 1;
        compare("the overlay off again", shown, 1920, &screen, rgb, (int)p.width, &whole, 0, 1);
        // The control: with the older definition the difference has to show.
        convert(&p, pixels, 1, rgb);
        compare("the same against BT.601", shown, 1920, &screen, rgb, (int)p.width, &whole, 0, 1);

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

// ----- play ----------------------------------------------------------------

static int play(int argc, char **argv)
{
    int layout = BOX_LINEAR, width = 1920, height = 1080, square = 0, load = 0;
    double hertz = 60, rate = 60, seconds = 10;
    const char *socket = "HDMI-A-1";
    for (int i = 3; i < argc; i++) {
        if (!strcmp(argv[i], "columns")) layout = BOX_COLUMNS;
        else if (!strcmp(argv[i], "linear")) layout = BOX_LINEAR;
        else if (!strcmp(argv[i], "on") && i + 2 < argc) { socket = argv[++i]; sscanf(argv[++i], "%dx%d@%lf", &width, &height, &hertz); }
        else if (!strcmp(argv[i], "rate") && i + 1 < argc) rate = atof(argv[++i]);
        else if (!strcmp(argv[i], "seconds") && i + 1 < argc) seconds = atof(argv[++i]);
        else if (!strcmp(argv[i], "draw") && i + 1 < argc) square = atoi(argv[++i]);
        else if (!strcmp(argv[i], "load") && i + 1 < argc) load = atoi(argv[++i]);
    }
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
    BoxDecoder *c = boxdec_open("/dev/video10", 1920, 1080, layout, 4, &error);
    if (!c) { printf("decoder: %s\n", strerror(-error)); return 1; }

    pid_t others[16];
    for (int i = 0; i < load && i < 16; i++)
        if (!(others[i] = fork())) for (volatile unsigned n = 0;; n++) { }

    static int64_t fed[MOST], decoded[MOST], took[MOST], waited[MOST], gap[MOST];
    int units = (int)(seconds * rate);
    if (units > MOST) units = MOST;
    int given = 0, came = 0, shown = 0, changes = 0, full = 0, sizes = 0, refused = 0, drawn = 0, busyCanvas = 0;
    uint32_t firstRefresh = 0, lastRefresh = 0;
    int64_t lastStamp = -1, lastFlip = 0, start = now(), end = start, drawing = 0;
    double before = busy();
    int32_t fds[2] = { boxdec_fd(c), boxdisp_fd(d) };
    int missed = 0;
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
        int r = boxscreen_wait(fds, 2, wait < 0 ? 0 : wait);
        if (r < 0) { printf("wait: %s\n", strerror(-r)); break; }
        BoxPicture p;
        while ((e = boxdec_next(c, &p)) > 0) {
            if (e == 2) { sizes++; boxdisp_forget(d); continue; }
            decoded[p.stamp] = now();
            came++;
            // As large as it fits, in the middle.
            BoxRect to = { 0, 0, width, (int32_t)((int64_t)width * p.height / p.width) };
            if (to.height > height) { to.height = height; to.width = (int32_t)((int64_t)height * p.width / p.height); }
            to.x = (width - to.width) / 2;
            to.y = (height - to.height) / 2;
            int w = boxdisp_picture(d, &p, &to);
            if (w < 0) { printf("picture: %s\n", strerror(-w)); return 1; }
            if (square) {
                void *canvas;
                int32_t stride;
                int64_t b = now();
                w = boxdisp_canvas(d, width, height, &canvas, &stride);
                if (w >= 0) {
                    static int32_t last[2] = { -1, -1 };
                    int32_t at = (int32_t)((p.stamp * 8) % (width - square));
                    for (int y = 0; y < square; y++) {
                        uint8_t *line = (uint8_t *)canvas + (size_t)(y + 100) * (size_t)stride;
                        if (last[w] >= 0) memset(line + (size_t)last[w] * 4, 0, (size_t)square * 4);
                        memset(line + (size_t)at * 4, 200, (size_t)square * 4);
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
        e = boxdisp_commit(d);
        if (e < 0) { printf("commit: %s\n", strerror(-e)); refused++; break; }
        for (int i; (i = boxdisp_freed(d)) >= 0;) boxdec_release(c, i);
    }
    double used = 100 * (busy() - before) / ((double)(now() - start) / 1e6);
    for (int i = 0; i < load && i < 16; i++) { kill(others[i], SIGKILL); waitpid(others[i], NULL, 0); }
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
    printf("  off in %lld us\n", (long long)(now() - t));
    return 0;
}

int main(int argc, char **argv)
{
    setvbuf(stdout, NULL, _IOLBF, 0);
    if (argc > 1 && !strcmp(argv[1], "list")) return list();
    if (argc > 2 && !strcmp(argv[1], "colors")) return colors(argv[2], argc > 3 ? argv[3] : NULL);
    if (argc > 2 && !strcmp(argv[1], "play")) return play(argc, argv);
    return 2;
}
