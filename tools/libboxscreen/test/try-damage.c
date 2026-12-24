// Runs a saved HEVC stream with damage through the board's own decoder: bits
// turned over, units cut short, lost, sent twice or in another order, and slices
// that changed places. A picture may come out wrong. But each one has to come,
// the decoder has to close, and after every round the whole stream has to look
// as it did before the first one.
//
//   try-damage [rounds N] [seed N] FILE...
//
// Every damaged unit has its line before it goes in. When the board stops, the
// last line is the one that did it.
#include "common.h"
#include "damage.h"

#include <errno.h>

#define PATIENCE 3000000 // microseconds until a picture counts as lost

static BoxDecoder *s_decoder;
static long s_pictures, s_marked, s_damaged, s_refused;
static int64_t s_longest;
static uint64_t s_sum;       // over all pictures since it was set
static uint8_t s_row[8192];

static uint64_t add_picture(uint64_t h, const BoxPicture *p)
{
    const uint8_t *from = boxdec_pixels(s_decoder, p->index, NULL);
    for (uint32_t y = 0; from && y < p->height * 3 / 2; y++) {
        read_row(p, from, y, s_row);
        for (uint32_t x = 0; x + 8 <= p->width; x += 8) {
            uint64_t w;
            memcpy(&w, s_row + x, 8);
            h = (h ^ w) * 1099511628211ull;
        }
    }
    return h;
}

// Takes the pictures that are done, or waits for the next one. Says how many came.
static int take(int64_t wait)
{
    BoxPicture p;
    int came = 0, e;
    while ((e = boxdec_next(s_decoder, &p)) > 0) {
        came++;
        if (e == 2) continue;
        s_pictures++;
        s_marked += (p.flags & BOX_DAMAGED) != 0;
        s_sum = add_picture(s_sum, &p);
        boxdec_release(s_decoder, p.index);
    }
    int32_t fd = boxdec_fd(s_decoder);
    if (e < 0 || came || !wait || fd < 0) return e < 0 ? e : came;
    int64_t from = now();
    e = boxscreen_wait(&fd, 1, wait);
    if (now() - from > s_longest) s_longest = now() - from;
    return e < 0 ? e : take(0);
}

// Hands a unit over. What it answers is the decoder's.
static int give(const uint8_t *unit, size_t size, int64_t stamp)
{
    int64_t from = now();
    for (;;) {
        int e = boxdec_feed(s_decoder, unit, (int32_t)size, stamp);
        if (e) return e;
        e = take(PATIENCE);
        if (e < 0) return e;
        if (!e && now() - from > PATIENCE) {
            printf("  STUCK: a picture does not come\n");
            exit(3);
        }
    }
}

static void start(const Stream *s)
{
    int32_t error;
    s_decoder = open_decoder(s, BOX_COLUMNS, &error);
    if (s_decoder) return;
    printf("  the decoder does not open: %s\n", strerror(-error));
    exit(3);
}

static void finish(void)
{
    while (take(PATIENCE) > 0) { }
    if (boxdec_fd(s_decoder) >= 0) {
        printf("  STUCK: the last picture does not come\n");
        exit(3);
    }
    boxdec_close(s_decoder);
    s_decoder = NULL;
}

// The whole stream as it is. Gives a sum over all its pictures.
static uint64_t clean(const Stream *s)
{
    s_sum = 1469598103934665603ull;
    start(s);
    for (int u = 0; u < s->units; u++) {
        int e = give(s->data + s->at[u], s->at[u + 1] - s->at[u], u);
        if (e < 0) printf("  unit %d: %s\n", u, strerror(-e));
        if (e < 0) break;
    }
    finish();
    return s_sum;
}

static void damaged(const Stream *s, int round)
{
    static const char *const names[] = { "lost", "sent twice", "another one", "cut short", "slices changed", "bits turned", "bits turned" };
    int began = 0;
    start(s);
    for (int u = 0; u < s->units; u++) {
        int from = u, times = 1, kind = began && !chance(8) ? (int)chance(7) : -1;
        if (kind == 0) times = 0;
        if (kind == 1) times = 2;
        if (kind == 2) from = (int)chance((uint32_t)s->units);
        size_t size = s->at[from + 1] - s->at[from];
        if (kind == 3) size = 1 + chance((uint32_t)size);
        uint8_t *unit = malloc(size);
        if (!unit) abort();
        memcpy(unit, s->data + s->at[from], size);
        if (kind == 4) swap_parts(unit, size);
        if (kind >= 5) turn_bits(unit, size);
        if (kind >= 0) printf("  round %d unit %d %s\n", round, u, names[kind]);
        s_damaged += kind >= 0;
        for (; times; times--) {
            if (!began && !is_key(unit, size)) continue;
            int e = give(unit, size, u);
            began = e > 0 || e == -EMSGSIZE;
            if (began) continue;
            s_refused++;
            boxdec_close(s_decoder);
            start(s);
        }
        free(unit);
    }
    finish();
}

int main(int argc, char **argv)
{
    int rounds = 1, wrong = 0, ran = 0;
    uint64_t seed = 1;
    setvbuf(stdout, NULL, _IOLBF, 0);
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "rounds") && i + 1 < argc) { rounds = atoi(argv[++i]); continue; }
        if (!strcmp(argv[i], "seed") && i + 1 < argc) { seed = strtoull(argv[++i], NULL, 10); continue; }
        static Stream s;
        printf("%s\n", argv[i]);
        if (read_stream(argv[i], &s) < 0 || s.codec != BOX_HEVC) return 2;
        s_chance = seed * 0x9e3779b97f4a7c15ull | 1;
        uint64_t before = clean(&s);
        s_pictures = s_marked = s_damaged = s_refused = 0;
        s_longest = 0;
        for (int n = 0; n < rounds; n++) {
            damaged(&s, n);
            if (clean(&s) == before) continue;
            printf("  WRONG: after round %d the stream looks different\n", n);
            wrong++;
        }
        printf("  %d rounds: %ld units damaged, %ld refused, %ld pictures, %ld of them marked, longest wait %lld us\n",
               rounds, s_damaged, s_refused, s_pictures, s_marked, (long long)s_longest);
        free(s.data);
        ran++;
    }
    if (!ran) { printf("usage: try-damage [rounds N] [seed N] FILE...\n"); return 2; }
    return wrong != 0;
}
