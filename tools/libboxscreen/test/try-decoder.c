// Runs a saved H.264 stream through the decoder half of libboxscreen and says
// how long each picture took.
//
//   try-decoder FILE [columns|linear] [RATE] [sums FILE] [keep N FILE] [no-aud] [one]
//
// RATE is the pictures a second, 0 for as fast as the decoder takes them.
// `one` hands over an access unit only when the picture of the one before has
// come, so a decoder that keeps a picture back shows itself as a wait that
// ends without one. `sums` writes a sum over the pixels of every picture, and
// `keep` writes picture N as NV12.
// `no-aud` leaves the access unit delimiters out.
#include "common.h"

#include <errno.h>

// FNV-1a over the picture as NV12 rows, whatever way it lies in its buffer. A
// Raspberry Pi 4's decoder writes every value below 16, which video leaves
// unused, one lower than other decoders do. Those bytes count as 0 here, so
// that the sums of two decoders can be compared.
static uint64_t sum(const BoxPicture *p, const uint8_t *from, uint8_t *row, FILE *keep)
{
    uint64_t h = 1469598103934665603ull;
    for (uint32_t y = 0; y < p->height * 3 / 2; y++) {
        read_row(p, from, y, row);
        for (uint32_t x = 0; x < p->width; x++)
            if (row[x] < 16) row[x] = 0;
        for (uint32_t x = 0; x < p->width; x += 8) {
            uint64_t w = 0;
            memcpy(&w, row + x, p->width - x < 8 ? p->width - x : 8);
            h = (h ^ w) * 1099511628211ull;
        }
        if (keep) fwrite(row, 1, p->width, keep);
    }
    return h;
}

int main(int argc, char **argv)
{
    if (argc < 2) return 2;
    int layout = BOX_COLUMNS, one = 0, noAud = 0;
    double rate = 60;
    FILE *sums = NULL, *keep = NULL;
    long kept = -1;
    for (int i = 2; i < argc; i++) {
        if (!strcmp(argv[i], "columns")) layout = BOX_COLUMNS;
        else if (!strcmp(argv[i], "linear")) layout = BOX_LINEAR;
        else if (!strcmp(argv[i], "one")) one = 1;
        else if (!strcmp(argv[i], "no-aud")) noAud = 1;
        else if (!strcmp(argv[i], "sums") && i + 1 < argc) sums = fopen(argv[++i], "w");
        else if (!strcmp(argv[i], "keep") && i + 2 < argc) { kept = atol(argv[++i]); keep = fopen(argv[++i], "wb"); }
        else rate = atof(argv[i]);
    }

    static Stream s;
    if (read_stream(argv[1], &s)) return 1;
    int units = s.units;

    int32_t error;
    int64_t t0 = now();
    BoxDecoder *d = boxdec_open("/dev/video10", 1920, 1080, layout, 4, &error);
    if (!d) { printf("open: %s\n", strerror(-error)); return 1; }
    int64_t opened = now() - t0;

    static int64_t fed[MOST], took[MOST];
    static uint8_t row[8192];
    int given = 0, came = 0, order = 0, damaged = 0, sizes = 0, waits = 0, full = 0;
    int64_t last = -1, start = now(), end = start;
    BoxPicture p = { 0 };
    int32_t fd = boxdec_fd(d);
    while (came < units) {
        int64_t t = now();
        int64_t due = rate > 0 ? start + (int64_t)(given * 1e6 / rate) : 0;
        if (given < units && t >= due && (!one || came == given)) {
            const uint8_t *unit = s.data + s.at[given];
            size_t n = s.at[given + 1] - s.at[given];
            size_t code = unit[2] == 1 ? 3 : 4;
            if (noAud && (unit[code] & 31) == 9) { unit += code + 2; n -= code + 2; }
            int e = boxdec_feed(d, unit, (int32_t)n, given);
            if (e < 0) { printf("feed %d: %s\n", given, strerror(-e)); break; }
            if (e) { fed[given++] = t; continue; }
            full++;
        }
        int64_t wait = given < units && !one ? due - now() : 250000;
        if (wait < 0) wait = 1000;
        int r = boxscreen_wait(&fd, 1, wait);
        if (r < 0) { printf("wait: %s\n", strerror(-r)); break; }
        for (;;) {
            int e = boxdec_next(d, &p);
            if (e < 0) { printf("next: %s\n", strerror(-e)); goto over; }
            if (e == 0) break;
            if (e == 2) { sizes++; continue; }
            end = now();
            if (p.stamp <= last) order++;
            last = p.stamp;
            if (p.flags & BOX_DAMAGED) damaged++;
            if (p.stamp >= 0 && p.stamp < units) took[came] = end - fed[p.stamp];
            came++;
            if (sums || p.stamp == kept) {
                uint64_t h = sum(&p, boxdec_pixels(d, p.index, NULL), row, p.stamp == kept ? keep : NULL);
                if (sums) fprintf(sums, "%lld %016llx\n", (long long)p.stamp, (unsigned long long)h);
            }
            boxdec_release(d, p.index);
        }
        if (!r && (one || given == units) && now() - fed[given - 1] > 240000) {
            waits++;
            if (one && came < given) { printf("picture %d did not come alone\n", came); break; }
            if (!one) break;
        }
    }
over:;
    printf("%s: %d units, largest %zu bytes, %d pictures of %ux%u in a buffer of stride %u rows %u, %s\n",
           argv[1], units, s.largest, came, p.width, p.height, p.stride, p.rows, p.layout == BOX_COLUMNS ? "columns" : "linear");
    printf("  opened in %lld us, sizes told %d, out of order %d, damaged %d, still held %d, input full %d, waits %d\n",
           (long long)opened, sizes, order, damaged, given - came, full, waits);
    if (came) {
        printf("  first %lld us", (long long)took[0]);
        qsort(took, (size_t)came, sizeof took[0], by_size);
        printf(", median %lld, p95 %lld, p99 %lld, max %lld us\n", (long long)took[came / 2],
               (long long)took[came * 95 / 100], (long long)took[came * 99 / 100], (long long)took[came - 1]);
        double took_s = (double)(end - start) / 1e6;
        printf("  %.2f s, %.1f pictures a second, processor %.1f%% of one core\n", took_s, came / took_s, 100 * busy() / took_s);
    }
    t0 = now();
    boxdec_close(d);
    printf("  closed in %lld us\n", (long long)(now() - t0));
    if (sums) fclose(sums);
    if (keep) fclose(keep);
    return came == units ? 0 : 1;
}
