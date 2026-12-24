// Runs saved HEVC streams through the HEVC half of the decoder (hevc.c and
// hevcread.c) on any Linux computer. A stand-in for the kernel takes the
// requests. It decodes nothing, and holds each one against what the board's
// driver relies on (hevc_d_h265_setup in hevc_d_h265.c).
//
//   gcc -g -O1 -Wall -Wextra -fsanitize=address,undefined -o try-hevc test/try-hevc.c hevcread.c
//   try-hevc [rounds N] [seed N] FILE...
//
// Each stream goes through as it is, and then N times with damage: bits turned
// over, units cut short, lost, sent twice or in another order, and slices that
// changed places. The test ends with 1 when a rule was broken, or when the
// decoder took nothing any more although nothing was in its way.
#include "common.h"

#include "../hevc.c"
#include "damage.h"

#define FIRST_REQUEST 100 // what stands for a descriptor of the first one
#define WANTED 4          // pictures that the caller may hold

static int s_broken;
#define RULE(what) do { if (!(what) && s_broken++ < 10) printf("  line %d is broken: %s\n", __LINE__, #what); } while (0)

// ----- the stand-in ----------------------------------------------------------

enum { EMPTY, FILLED, SENT, OVER };             // a request
enum { FREE, WAITS, WRITTEN, HAS };             // a buffer for a picture
enum { HAS_SPS = 1, HAS_PPS = 2, HAS_DECODE = 4, HAS_SLICES = 8, HAS_LISTS = 16, HAS_INPUT = 32 };

typedef struct Request {
    int state, has, count, in, out;
    uint32_t bytes;
    uint64_t time;
    struct v4l2_ctrl_hevc_sps sps;
    struct v4l2_ctrl_hevc_pps pps;
    struct v4l2_ctrl_hevc_decode_params decode;
    struct v4l2_ctrl_hevc_slice_params slices[MOST_SLICES];
} Request;

static Request s_requests[REQUESTS];
static int s_line[REQUESTS], s_sent;            // those with the driver, the oldest first
static struct { int state, forgotten; uint64_t time; } s_out[OUT_BUFFERS];
static int s_waiting[OUT_BUFFERS], s_waits;     // buffers without a request, the oldest first
static uint32_t s_wide, s_high, s_inBusy;
static int s_runs;                              // the side of the driver that takes the stream
static uint32_t s_room;                         // the size of the pictures since it runs
static int s_hurry, s_scarce;                   // every picture is done at once, and there are no spare buffers
static BoxDecoder *s_decoder;
static long s_pictures, s_damaged, s_refused;

// Where each block comes in the stream: one tile after the other, and row by row
// in each (fill_rs_to_ts).
static const uint32_t *places_of(const struct v4l2_ctrl_hevc_pps *p, uint32_t columns, uint32_t blocks)
{
    static uint32_t places[MOST_SIDE / 16 * (MOST_SIDE / 16)];
    int tiles = (p->flags & V4L2_HEVC_PPS_FLAG_TILES_ENABLED) != 0;
    int across = tiles ? p->num_tile_columns_minus1 + 1 : 1, down = tiles ? p->num_tile_rows_minus1 + 1 : 1;
    uint32_t n = 0, y = 0, rows = blocks / columns;
    for (int k = 0; k < down; k++) {
        uint32_t high = tiles ? p->row_height_minus1[k] + 1u : rows, x = 0;
        for (int i = 0; i < across; i++) {
            uint32_t wide = tiles ? p->column_width_minus1[i] + 1u : columns;
            for (uint32_t b = 0; b < high; b++)
                for (uint32_t a = 0; a < wide; a++)
                    if (x + a < columns && y + b < rows) places[(y + b) * columns + x + a] = n++;
            x += wide;
        }
        RULE(x == columns);
        y += high;
    }
    RULE(y == rows && n == blocks);
    return places;
}

static void check(const Request *r)
{
    const struct v4l2_ctrl_hevc_decode_params *c = &r->decode;
    const struct v4l2_ctrl_hevc_sps *sps = &r->sps;
    int needed = HAS_SPS | HAS_PPS | HAS_DECODE | HAS_SLICES | HAS_INPUT;
    RULE((r->has & needed) == needed);
    RULE(!(sps->flags & V4L2_HEVC_SPS_FLAG_SCALING_LIST_ENABLED) == !(r->has & HAS_LISTS));
    RULE(sps->pic_width_in_luma_samples <= s_wide && sps->pic_height_in_luma_samples <= s_high);

    // Each picture that this one names is in a buffer, and not in its own.
    RULE(c->num_active_dpb_entries < V4L2_HEVC_DPB_ENTRIES_NUM_MAX);
    for (int i = 0; i < c->num_active_dpb_entries && i < V4L2_HEVC_DPB_ENTRIES_NUM_MAX; i++) {
        int found = 0;
        for (int k = 0; k < s_decoder->outCount; k++)
            if (s_out[k].state >= WRITTEN && s_out[k].time == c->dpb[i].timestamp && k != r->out) found++;
        RULE(found == 1);
    }
    // What the driver knows of a picture is gone with the first request that does
    // not name it (hevc_d_h265_setup).
    for (int k = 0; k < s_decoder->outCount; k++) {
        if (s_out[k].state < WRITTEN || k == r->out) continue;
        int named = 0;
        for (int i = 0; i < c->num_active_dpb_entries && i < V4L2_HEVC_DPB_ENTRIES_NUM_MAX; i++) named |= c->dpb[i].timestamp == s_out[k].time;
        RULE(!named || !s_out[k].forgotten);
        s_out[k].forgotten = !named;
    }

    int side = 3 + sps->log2_min_luma_coding_block_size_minus3 + sps->log2_diff_max_min_luma_coding_block_size;
    uint32_t columns = (sps->pic_width_in_luma_samples + (1u << side) - 1) >> side;
    uint32_t blocks = columns * ((sps->pic_height_in_luma_samples + (1u << side) - 1) >> side);
    const uint32_t *places = places_of(&r->pps, columns, blocks);
    uint32_t end = 0, before = 0;
    for (int i = 0; i < r->count; i++) {
        const struct v4l2_ctrl_hevc_slice_params *s = &r->slices[i];
        RULE(s->slice_segment_addr < blocks);
        if (s->slice_segment_addr >= blocks) return;
        RULE(i ? places[s->slice_segment_addr] > before : !s->slice_segment_addr);
        RULE(i || !(s->flags & V4L2_HEVC_SLICE_PARAMS_FLAG_DEPENDENT_SLICE_SEGMENT));
        RULE(s->data_byte_offset > end && s->bit_size > 8 * s->data_byte_offset && s->bit_size <= 8 * r->bytes);
        before = places[s->slice_segment_addr];
        end = s->bit_size / 8;
        int lists = s->slice_type == V4L2_HEVC_SLICE_TYPE_I ? 0 : s->slice_type == V4L2_HEVC_SLICE_TYPE_P ? 1 : 2;
        for (int list = 0; list < lists; list++) {
            int count = (list ? s->num_ref_idx_l1_active_minus1 : s->num_ref_idx_l0_active_minus1) + 1;
            const uint8_t *from = list ? s->ref_idx_l1 : s->ref_idx_l0;
            RULE(count < V4L2_HEVC_DPB_ENTRIES_NUM_MAX);
            for (int k = 0; k < count && k < V4L2_HEVC_DPB_ENTRIES_NUM_MAX; k++)
                RULE(from[k] == NOWHERE || from[k] < c->num_active_dpb_entries);
        }
    }
    RULE(end == r->bytes);
}

static void take(void *into, size_t most, const struct v4l2_ext_control *c)
{
    RULE(c->size && c->size <= most);
    if (c->size <= most) memcpy(into, c->ptr, c->size);
}

static int fill_request(const struct v4l2_ext_controls *c)
{
    if (c->which != V4L2_CTRL_WHICH_REQUEST_VAL) return 0;
    Request *r = &s_requests[c->request_fd - FIRST_REQUEST];
    RULE(r->state == EMPTY);
    r->state = FILLED;
    for (uint32_t i = 0; i < c->count; i++) {
        const struct v4l2_ext_control *one = &c->controls[i];
        if (one->id == V4L2_CID_STATELESS_HEVC_SPS) take(&r->sps, sizeof r->sps, one), r->has |= HAS_SPS;
        if (one->id == V4L2_CID_STATELESS_HEVC_PPS) take(&r->pps, sizeof r->pps, one), r->has |= HAS_PPS;
        if (one->id == V4L2_CID_STATELESS_HEVC_DECODE_PARAMS) take(&r->decode, sizeof r->decode, one), r->has |= HAS_DECODE;
        if (one->id == V4L2_CID_STATELESS_HEVC_SCALING_MATRIX) r->has |= HAS_LISTS;
        if (one->id != V4L2_CID_STATELESS_HEVC_SLICE_PARAMS) continue;
        take(r->slices, sizeof r->slices, one);
        r->has |= HAS_SLICES;
        r->count = (int)(one->size / sizeof r->slices[0]);
    }
    return 0;
}

static int choose_form(struct v4l2_format *f)
{
    struct v4l2_pix_format_mplane *p = &f->fmt.pix_mp;
    RULE(!s_decoder->outCount && !s_sent);
    s_wide = p->width = (p->width + 127) & ~127u;
    s_high = p->height = (p->height + 15) & ~15u;
    p->plane_fmt[0].bytesperline = p->height * 3 / 2;
    p->plane_fmt[0].sizeimage = p->plane_fmt[0].bytesperline * p->width;
    return 0;
}

static int queue_input(const struct v4l2_buffer *q)
{
    Request *r = &s_requests[q->request_fd - FIRST_REQUEST];
    RULE(q->flags & V4L2_BUF_FLAG_REQUEST_FD);
    RULE(r->state == FILLED && !(s_inBusy & 1u << q->index));
    s_inBusy |= 1u << q->index;
    r->has |= HAS_INPUT;
    r->in = (int)q->index;
    r->bytes = q->m.planes[0].bytesused;
    r->time = (uint64_t)q->timestamp.tv_sec * 1000000000 + (uint64_t)q->timestamp.tv_usec * 1000;
    return 0;
}

static int send_request(Request *r)
{
    RULE(r->state == FILLED && s_waits == 1 && s_runs && s_decoder->outOn);
    if (!s_waits || s_sent == REQUESTS) return -EINVAL;
    // The driver makes room for the motion of each picture by the size that its
    // buffers have then, and uses the room again for later ones. Only when the
    // side of the stream stops, does it let go of it. Without that the board
    // writes the motion of a larger picture over whatever is behind the room.
    if (!s_room) s_room = s_wide * s_high;
    RULE(s_room == s_wide * s_high);
    r->out = s_waiting[--s_waits];
    s_out[r->out].state = WRITTEN;
    s_out[r->out].forgotten = 0;
    s_out[r->out].time = r->time;
    check(r);
    r->state = SENT;
    s_line[s_sent++] = (int)(r - s_requests);
    s_pictures++;
    return 0;
}

static int take_picture(struct v4l2_buffer *q)
{
    if (!s_sent || (!s_hurry && chance(3))) return -EAGAIN;
    Request *r = &s_requests[s_line[0]];
    memmove(s_line, s_line + 1, sizeof s_line[0] * (size_t)--s_sent);
    s_inBusy &= ~(1u << r->in);
    s_out[r->out].state = HAS;
    r->state = OVER;
    q->index = (uint32_t)r->out;
    q->flags = 0;
    return 0;
}

int dec_call(int fd, unsigned long what, void *argument)
{
    Request *r = fd >= FIRST_REQUEST ? &s_requests[fd - FIRST_REQUEST] : NULL;
    if (what == VIDIOC_S_EXT_CTRLS) return fill_request(argument);
    if (what == VIDIOC_S_FMT) return choose_form(argument);
    if (what == VIDIOC_QBUF) return queue_input(argument);
    if (what == VIDIOC_DQBUF) return take_picture(argument);
    if (what == MEDIA_REQUEST_IOC_QUEUE) return send_request(r);
    if (what == MEDIA_REQUEST_IOC_REINIT) {
        RULE(r->state == SENT || r->state == OVER);
        if (r->state == SENT) return -EBUSY;
        memset(r, 0, sizeof *r);
        return 0;
    }
    return -ENOTTY;
}

// Waits until a picture is done.
int32_t boxscreen_wait(const int32_t *fds, int32_t count, int64_t micros)
{
    RULE(*fds == s_decoder->fd && count == 1 && micros > 0 && s_sent);
    s_hurry = 1;
    return 1;
}

int dec_open_input(BoxDecoder *d, uint32_t format, int32_t width, int32_t height)
{
    (void)d; (void)format; (void)width; (void)height;
    return 0;
}

int dec_take_inputs(BoxDecoder *d)
{
    RULE(s_runs);
    d->inFree = (int)(~s_inBusy & ((1u << d->inCount) - 1));
    return 0;
}

int dec_make_outputs(BoxDecoder *d, int count)
{
    RULE(!d->outCount && count > 2 && count <= OUT_BUFFERS);
    d->outCount = s_scarce ? count - 2 : count;
    return 0;
}

int dec_queue_output(BoxDecoder *d, int i)
{
    RULE(i >= 0 && i < d->outCount && (s_out[i].state == FREE || s_out[i].state == HAS));
    RULE(!(d->outHeld & 1u << i));
    // A picture that the driver has yet to begin still looks for its own ones.
    for (int k = 0; k < s_sent; k++) {
        const Request *r = &s_requests[s_line[k]];
        for (int n = 0; n < r->decode.num_active_dpb_entries; n++) RULE(r->decode.dpb[n].timestamp != s_out[i].time);
    }
    s_out[i].state = WAITS;
    s_waiting[s_waits++] = i;
    return 0;
}

void dec_drop_outputs(BoxDecoder *d)
{
    RULE(!s_sent);
    memset(s_out, 0, sizeof s_out);
    s_waits = 0;
    d->outCount = d->outOn = 0;
    d->outHeld = 0;
}

int dec_stream(BoxDecoder *d, uint32_t type, int on)
{
    RULE(!s_sent);
    if (type != V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE) return 0;
    // What it was given is the caller's again, and no call hands it back.
    if (!on) s_inBusy = 0, s_room = 0;
    s_runs = on;
    return 0;
}

// ----- the caller ------------------------------------------------------------

static void open_one(size_t largest)
{
    BoxDecoder *d = calloc(1, sizeof *d);
    Hevc *h = calloc(1, sizeof *h);
    if (!d || !h) abort();
    d->fd = 3;
    d->wanted = WANTED;
    d->hevc = h;
    d->inCount = IN_BUFFERS;
    d->inFree = (1 << IN_BUFFERS) - 1;
    for (int i = 0; i < IN_BUFFERS; i++) {
        d->in[i] = (Buffer){ .map = malloc(largest), .size = largest, .fd = -1 };
        if (!d->in[i].map) abort();
    }
    h->media = -1;
    h->mostSlices = MOST_SLICES;
    for (int i = 0; i < REQUESTS; i++) h->requests[i] = FIRST_REQUEST + i;
    memset(s_requests, 0, sizeof s_requests);
    memset(s_out, 0, sizeof s_out);
    s_sent = s_waits = s_runs = 0;
    s_inBusy = s_room = 0;
    s_decoder = d;
}

static void close_one(void)
{
    hevc_finish(s_decoder);
    RULE(!s_sent);
    s_hurry = 0;
    for (int i = 0; i < REQUESTS; i++) s_decoder->hevc->requests[i] = -1;
    for (int i = 0; i < IN_BUFFERS; i++) free(s_decoder->in[i].map);
    hevc_close(s_decoder);
    free(s_decoder);
    s_decoder = NULL;
}

// The caller holds some pictures for a while, as a display does.
static int s_held[WANTED + 1], s_holds;

static void let_go(int left)
{
    while (s_holds > left) {
        int n = (int)chance((uint32_t)s_holds);
        s_decoder->outHeld &= ~(1u << s_held[n]);
        s_held[n] = s_held[--s_holds];
    }
}

static int take_all(void)
{
    BoxPicture p;
    int got;
    while ((got = hevc_next(s_decoder, &p)) > 0) {
        if (got == 2) {
            s_holds = 0;
            continue;
        }
        RULE(p.index >= 0 && p.index < s_decoder->outCount && p.width && p.height && p.width <= s_wide && p.height <= s_high);
        for (int i = 0; i < s_holds; i++) RULE(s_held[i] != p.index);
        s_held[s_holds++] = p.index;
        let_go((int)chance(WANTED));
    }
    return got;
}

// Hands a unit over. What it answers is the decoder's.
static int give(const uint8_t *unit, size_t size, int64_t stamp)
{
    for (int tries = 0;; tries++) {
        int e = hevc_feed(s_decoder, unit, size, stamp);
        if (e) return e;
        // Every picture is done now and all but one are back.
        s_hurry = tries > 100;
        if (s_hurry) let_go(1);
        e = take_all();
        s_hurry = 0;
        if (e < 0) return e;
        if (tries > 200) {
            RULE(!"the decoder takes nothing any more");
            return -EIO;
        }
    }
}

static void pass(const Stream *s, int damage)
{
    long before = s_pictures;
    int began = 0, patient = !damage || chance(2);
    s_scarce = damage && chance(2);
    s_holds = 0;
    open_one(s->largest);
    for (int u = 0; u < s->units; u++) {
        int from = u, times = 1, kind = damage && !chance(10) ? (int)chance(7) : -1;
        if (kind == 0) times = 0;
        if (kind == 1) times = 2;
        if (kind == 2) from = (int)chance((uint32_t)s->units);
        size_t size = s->at[from + 1] - s->at[from];
        if (kind == 3) size = 1 + chance((uint32_t)size);
        s_damaged += kind >= 0;
        // As large as the unit and no larger, so that a look behind it shows.
        uint8_t *unit = malloc(size);
        if (!unit) abort();
        memcpy(unit, s->data + s->at[from], size);
        if (kind == 4) swap_parts(unit, size);
        if (kind >= 5) turn_bits(unit, size);
        for (; times; times--) {
            if (!began && patient && !is_key(unit, size)) continue;
            int e = give(unit, size, u);
            if (e > 0 || e == -EMSGSIZE) {
                began = 1;
                continue;
            }
            // The end of this decoder. A new one waits for a key picture, or
            // tries its luck.
            s_refused++;
            began = 0;
            s_holds = 0;
            close_one();
            open_one(s->largest);
            if (!damage) {
                printf("  unit %d: %s\n", u, strerror(-e));
                times = 1;
                u = s->units;
            }
        }
        free(unit);
        if (take_all() < 0) RULE(!"a picture was lost");
    }
    close_one();
    if (!damage) printf("  %d units, %ld pictures\n", s->units, s_pictures - before);
}

int main(int argc, char **argv)
{
    int rounds = 0, ran = 0;
    uint64_t seed = 1;
    setvbuf(stdout, NULL, _IOLBF, 0);
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "rounds") && i + 1 < argc) { rounds = atoi(argv[++i]); continue; }
        if (!strcmp(argv[i], "seed") && i + 1 < argc) { seed = strtoull(argv[++i], NULL, 10); continue; }
        Stream s;
        printf("%s\n", argv[i]);
        if (read_stream(argv[i], &s) < 0) return 2;
        s_chance = seed * 0x9e3779b97f4a7c15ull | 1;
        pass(&s, 0);
        s_pictures = s_damaged = s_refused = 0;
        for (int n = 0; n < rounds; n++) pass(&s, 1);
        if (rounds) printf("  %d rounds: %ld units damaged, %ld refused, %ld pictures\n", rounds, s_damaged, s_refused, s_pictures);
        s_pictures = 0;
        free(s.data);
        ran++;
    }
    if (!ran) { printf("usage: try-hevc [rounds N] [seed N] FILE...\n"); return 2; }
    if (s_broken) printf("%d times a rule was broken\n", s_broken);
    else printf("every rule holds\n");
    return s_broken != 0;
}
