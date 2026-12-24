// Runs a saved HEVC stream with damage through the board's own decoder: bits
// turned over, units cut short, lost, sent twice or in another order, and slices
// that changed places. A picture may come out wrong. But each one has to come,
// the next key picture has to put an end to it, the decoder has to close, and
// after every round the whole stream has to look as it did before the first one.
//
//   try-damage [rounds N] [seed N] FILE...
//
// Every damaged unit has its line before it goes in. When the board stops, the
// last line is the one that did it.
#include "common.h"
#include "damage.h"

#include <errno.h>

#define PATIENCE 3000000 // microseconds until a picture counts as lost
#define AGAIN 8          // units from the start of the stream that follow damage

static BoxDecoder *s_decoder;
static int s_wrong;
static long s_pictures, s_marked, s_damaged, s_refused, s_again;
static int64_t s_longest;
static uint8_t s_row[8192];

// A sum over each picture of a pass, in the order they came.
typedef struct Looks { uint64_t of[MOST]; int count; } Looks;
static Looks s_before, s_after, s_damage, *s_looks = &s_damage;
static uint64_t s_right[MOST]; // the same without damage, by unit
static int s_unlike;           // pictures of a round that had to look so and do not

static uint64_t look_of(const BoxPicture *p)
{
    uint64_t h = 1469598103934665603ull;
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
// A stamp is twice the unit's number, and one more when nothing was damaged from
// a key picture up to it.
static int take(int64_t wait)
{
    BoxPicture p;
    int came = 0, e;
    while ((e = boxdec_next(s_decoder, &p)) > 0) {
        came++;
        if (e == 2) continue;
        s_pictures++;
        s_marked += (p.flags & BOX_DAMAGED) != 0;
        uint64_t look = look_of(&p);
        int u = (int)(p.stamp / 2), whole = (int)(p.stamp % 2);
        s_again += whole;
        if (whole && look != s_right[u] && !s_unlike++) {
            printf("  WRONG: unit %d looks different behind a whole key picture\n", u);
            s_wrong++;
        }
        if (s_looks == &s_before) s_right[u] = look;
        if (s_looks->count < MOST) s_looks->of[s_looks->count++] = look;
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

static int finish(void)
{
    int e;
    while ((e = take(PATIENCE)) > 0) { }
    // A decoder that failed has pictures left, and closes with them.
    if (!e && boxdec_fd(s_decoder) >= 0) {
        printf("  STUCK: the last picture does not come\n");
        exit(3);
    }
    boxdec_close(s_decoder);
    s_decoder = NULL;
    return e;
}

// The whole stream as it is, and how each of its pictures looks. Two answers
// say that the board cannot show the stream. Any other one is a fault, also when
// it comes each time.
static void clean(const Stream *s, Looks *looks)
{
    int e = 1;
    s_looks = looks;
    looks->count = 0;
    start(s);
    for (int u = 0; u < s->units && e > 0; u++) {
        e = give(s->data + s->at[u], s->at[u + 1] - s->at[u], 2 * u);
        if (e < 0) printf("  unit %d: %s\n", u, strerror(-e));
    }
    int last = finish();
    if (e > 0) e = last;
    if (e < 0 && e != -ENOTSUP && e != -EFBIG) {
        printf("  WRONG: the stream as it is does not go through: %s\n", strerror(-e));
        s_wrong++;
    }
    s_looks = &s_damage;
}

// Compares the stream after a round with the stream before the first one. The two
// sums say whether two rounds went wrong in the same way.
static void compare(int round)
{
    int n = 0, first = 0, most = s_before.count > s_after.count ? s_before.count : s_after.count;
    for (int i = 0; i < most; i++) {
        if (i < s_before.count && i < s_after.count && s_before.of[i] == s_after.of[i]) continue;
        if (!n++) first = i;
    }
    if (!n) return;
    s_wrong++;
    printf("  WRONG: after round %d %d pictures of %d look different, first number %d, %016llx before and %016llx now\n",
           round, n, s_before.count, first, (unsigned long long)(first < s_before.count ? s_before.of[first] : 0),
           (unsigned long long)(first < s_after.count ? s_after.of[first] : 0));
}

// Hands a unit over in a damaged round. A decoder that refuses it is closed, and
// the next one waits for a key picture. Says whether one is at work.
static int offer(const Stream *s, const uint8_t *unit, size_t size, int64_t stamp, int began)
{
    if (!began && !is_key(unit, size)) return 0;
    int e = give(unit, size, stamp);
    if (e > 0 || e == -EMSGSIZE) return 1;
    s_refused++;
    boxdec_close(s_decoder);
    start(s);
    return 0;
}

// Whether the stream begins with a picture that puts an end to all before it. One
// of type CRA does that only at the start of a sequence.
static int begins_anew(const Stream *s)
{
    size_t at = 0, length;
    const uint8_t *part;
    while (hevc_part(s->data, s->at[1], &at, &part, &length))
        if (length > 1 && hevc_type(part) >= HEVC_BLA_W_LP && hevc_type(part) <= HEVC_IDR_N_LP) return 1;
    return 0;
}

static void damaged(const Stream *s, int round)
{
    static const char *const names[] = { "lost", "sent twice", "another one", "cut short", "slices changed", "bits turned", "bits turned" };
    int began = 0, anew = begins_anew(s);
    s_damage.count = s_unlike = 0;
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
        for (; times; times--) began = offer(s, unit, size, 2 * u, began);
        free(unit);
        // Now and then the stream begins anew behind the damage, as a live one does
        // when it was asked for a key picture.
        if (kind < 0 || !anew || chance(4)) continue;
        for (int k = 0; k < AGAIN && k < s->units; k++)
            began = offer(s, s->data + s->at[k], s->at[k + 1] - s->at[k], 2 * k + 1, began);
    }
    finish();
}

int main(int argc, char **argv)
{
    int rounds = 1, ran = 0;
    uint64_t seed = 1;
    setvbuf(stdout, NULL, _IOLBF, 0);
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "rounds") && i + 1 < argc) { rounds = atoi(argv[++i]); continue; }
        if (!strcmp(argv[i], "seed") && i + 1 < argc) { seed = strtoull(argv[++i], NULL, 10); continue; }
        static Stream s;
        printf("%s\n", argv[i]);
        if (read_stream(argv[i], &s) < 0 || s.codec != BOX_HEVC) return 2;
        s_chance = seed * 0x9e3779b97f4a7c15ull | 1;
        clean(&s, &s_before);
        s_pictures = s_marked = s_damaged = s_refused = s_again = 0;
        s_longest = 0;
        for (int n = 0; n < rounds; n++) {
            damaged(&s, n);
            clean(&s, &s_after);
            compare(n);
        }
        printf("  %d rounds: %ld units damaged, %ld refused, %ld pictures, %ld of them marked, %ld behind a whole key picture, longest wait %lld us\n",
               rounds, s_damaged, s_refused, s_pictures, s_marked, s_again, (long long)s_longest);
        free(s.data);
        ran++;
    }
    if (!ran) { printf("usage: try-damage [rounds N] [seed N] FILE...\n"); return 2; }
    return s_wrong != 0;
}
