// Runs a saved H.264 or HEVC stream through the decoder half of libboxscreen and
// says how long each picture took.
//
//   try-decoder FILE [columns|linear] [RATE] [sums FILE] [keep N FILE] [against FILE] [no-aud] [one]
//       [without N]
//
// Pictures of 10 bits are P010 wherever it says NV12 here.
//
// RATE is the pictures a second, 0 for as fast as the decoder takes them.
// `one` hands over an access unit only when the picture of the one before has
// come, so a decoder that keeps a picture back shows itself as a wait that
// ends without one. `sums` writes a sum over the pixels of every picture, and
// `keep` writes picture N as NV12. `against` looks for every picture among those
// that another decoder wrote to a file as NV12, or to the standard input with a
// name of -. Those may stand in another order there. `no-aud` leaves the access
// unit delimiters of H.264 out, and `without` the access unit N, as if it had been
// lost on the way.
#include "common.h"

#include <errno.h>

// How long a picture may take, in microseconds. The HEVC decoder needs about a
// second for one of 650 KB at 416x240.
#define PATIENCE 3000000

// A Raspberry Pi 4's H.264 decoder writes every value below 16, which video leaves
// unused, one lower than other decoders do. Those bytes count as 0 here, so that
// the pictures of two decoders can be compared.
static void level(uint8_t *row, uint32_t width, int least)
{
    for (uint32_t x = 0; x < width; x++)
        if (row[x] < least) row[x] = 0;
}

// FNV-1a over the picture as NV12 rows, whatever way it lies in its buffer.
#define NOTHING 1469598103934665603ull
static uint64_t add_row(uint64_t h, const uint8_t *row, uint32_t width)
{
    for (uint32_t x = 0; x < width; x += 8) {
        uint64_t w = 0;
        memcpy(&w, row + x, width - x < 8 ? width - x : 8);
        h = (h ^ w) * 1099511628211ull;
    }
    return h;
}

static uint64_t sum(const BoxPicture *p, const uint8_t *from, uint8_t *row, int least, FILE *keep)
{
    uint64_t h = NOTHING;
    uint32_t bytes = row_bytes(p);
    for (uint32_t y = 0; y < p->height * 3 / 2; y++) {
        read_row(p, from, y, row);
        level(row, bytes, least);
        h = add_row(h, row, bytes);
        if (keep) fwrite(row, 1, bytes, keep);
    }
    return h;
}

// The pictures of another decoder. `width` is the bytes of a row from here on.
static struct { uint64_t sum; int found; } theirs[MOST];
static int theirCount;

static int read_their(FILE *other, uint32_t width, uint32_t height, int least, uint8_t *row)
{
    uint64_t h = NOTHING;
    if (theirCount == MOST) return 0;
    for (uint32_t y = 0; y < height * 3 / 2; y++) {
        if (fread(row, 1, width, other) != width) return 0;
        level(row, width, least);
        h = add_row(h, row, width);
    }
    theirs[theirCount++].sum = h;
    return 1;
}

// Whether the other decoder has the picture too. It reads as far as it has to.
static int is_theirs(FILE *other, uint64_t h, uint32_t width, uint32_t height, int least, uint8_t *row)
{
    for (int i = 0;; i++) {
        if (i == theirCount && !read_their(other, width, height, least, row)) return 0;
        if (theirs[i].found || theirs[i].sum != h) continue;
        theirs[i].found = 1;
        return 1;
    }
}

int main(int argc, char **argv)
{
    if (argc < 2) return 2;
    int layout = BOX_COLUMNS, one = 0, noAud = 0, without = -1;
    double rate = 60;
    FILE *sums = NULL, *keep = NULL, *other = NULL;
    long kept = -1;
    for (int i = 2; i < argc; i++) {
        if (!strcmp(argv[i], "columns")) layout = BOX_COLUMNS;
        else if (!strcmp(argv[i], "linear")) layout = BOX_LINEAR;
        else if (!strcmp(argv[i], "one")) one = 1;
        else if (!strcmp(argv[i], "no-aud")) noAud = 1;
        else if (!strcmp(argv[i], "sums") && i + 1 < argc) sums = fopen(argv[++i], "w");
        else if (!strcmp(argv[i], "keep") && i + 2 < argc) { kept = atol(argv[++i]); keep = fopen(argv[++i], "wb"); }
        else if (!strcmp(argv[i], "against") && i + 1 < argc) { i++; other = strcmp(argv[i], "-") ? fopen(argv[i], "rb") : stdin; }
        else if (!strcmp(argv[i], "without") && i + 1 < argc) without = atoi(argv[++i]);
        else rate = atof(argv[i]);
    }

    static Stream s;
    if (read_stream(argv[1], &s)) return 1;
    int units = s.units, least = s.codec == BOX_H264 ? 16 : 0, due = without >= 0 && without < units ? units - 1 : units;

    int32_t error;
    int64_t t0 = now();
    BoxDecoder *d = open_decoder(&s, layout, &error);
    if (!d) { printf("open: %s\n", strerror(-error)); return 1; }
    int64_t opened = now() - t0;

    static int64_t fed[MOST], took[MOST];
    static uint8_t row[8192];
    int given = 0, came = 0, order = 0, damaged = 0, sizes = 0, waits = 0, full = 0, unlike = 0, missing = 0;
    int64_t last = -1, start = now(), end = start;
    BoxPicture p = { 0 };
    BoxLight light = { 0 };
    while (came < due) {
        if (given == without) { given++; continue; }
        // The unit that was left out brings no picture.
        int lost = without >= 0 && given > without;
        int64_t t = now();
        int64_t at = rate > 0 ? start + (int64_t)(given * 1e6 / rate) : 0;
        if (given < units && t >= at && (!one || came == given - lost)) {
            const uint8_t *unit = s.data + s.at[given];
            size_t n = s.at[given + 1] - s.at[given];
            size_t code = unit[2] == 1 ? 3 : 4;
            if (noAud && (unit[code] & 31) == 9) { unit += code + 2; n -= code + 2; }
            int e = boxdec_feed(d, unit, (int32_t)n, given);
            if (e < 0) { printf("feed %d: %s\n", given, strerror(-e)); break; }
            if (e) { fed[given++] = t; continue; }
            full++;
        }
        int64_t wait = given < units && !one ? at - now() : PATIENCE;
        int32_t fd = boxdec_fd(d);
        // An HEVC decoder that has every picture back and takes no unit makes its
        // buffers anew in boxdec_next. Nothing ends a wait for that.
        if (wait < 0 || (one && fd < 0 && came == given - lost)) wait = 1000;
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
            boxdec_light(d, p.index, &light);
            if (p.stamp >= 0 && p.stamp < units) took[came] = end - fed[p.stamp];
            came++;
            if (sums || other || p.stamp == kept) {
                uint64_t h = sum(&p, boxdec_pixels(d, p.index, NULL), row, least, p.stamp == kept ? keep : NULL);
                if (sums) fprintf(sums, "%lld %016llx\n", (long long)p.stamp, (unsigned long long)h);
                if (other && !is_theirs(other, h, row_bytes(&p), p.height, least, row) && !unlike++)
                    printf("  picture %lld is none of the other decoder's\n", (long long)p.stamp);
            }
            boxdec_release(d, p.index);
        }
        if (!r && given && (one || given == units) && now() - fed[given - 1] >= PATIENCE) {
            waits++;
            if (one && came < given - lost) { printf("picture %d did not come alone\n", came); break; }
            if (!one) break;
        }
    }
over:;
    printf("%s: %d units, largest %zu bytes, %d pictures of %ux%u in a buffer of stride %u rows %u, %s%s%s\n",
           argv[1], units, s.largest, came, p.width, p.height, p.stride, p.rows, p.layout == BOX_COLUMNS ? "columns" : "linear",
           p.flags & BOX_TEN_BITS ? ", 10 bits" : "", p.flags & BOX_HDR ? ", HDR" : "");
    if (p.flags & BOX_HDR)
        printf("  light: red %u %u, green %u %u, blue %u %u, white %u %u, display %u to %u, brightest pixel %u, picture %u\n",
               light.redX, light.redY, light.greenX, light.greenY, light.blueX, light.blueY, light.whiteX, light.whiteY,
               light.least, light.most, light.pixel, light.picture);
    printf("  opened in %lld us, sizes told %d, out of order %d, damaged %d, still held %d, input full %d, waits %d\n",
           (long long)opened, sizes, order, damaged, due - came, full, waits);
    if (other) {
        if (came) while (read_their(other, row_bytes(&p), p.height, least, row)) { }
        for (int i = 0; i < theirCount; i++) missing += !theirs[i].found;
        printf("  the other decoder has %d pictures. Not among them: %d, only there: %d\n", theirCount, unlike, missing);
    }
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
    // A stream may have pictures that are not to be shown.
    return (other ? theirCount && !unlike && !missing : came == due) ? 0 : 1;
}
