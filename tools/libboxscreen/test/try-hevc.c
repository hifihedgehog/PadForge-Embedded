// Runs saved HEVC streams through the HEVC half of the decoder (hevc.c and
// hevcread.c) on any Linux computer. A stand-in for the kernel takes the
// requests. It decodes nothing, and holds each one against what the board's
// driver relies on (hevc_d_h265_setup in hevc_d_h265.c).
//
//   gcc -g -O1 -Wall -Wextra -fsanitize=address,undefined -o try-hevc test/try-hevc.c hevcread.c
//   try-hevc [rounds N] [seed N] FILE...
//
// Each stream goes through as it is, once more with ends of sequences that no
// saved stream has, and then N times with damage: bits turned over, units cut
// short, lost, sent twice or in another order, slices that changed places, and
// an end of the sequence before a key picture. In those rounds the kernel has
// too few buffers now and then, its calls fail, and pictures come back with a
// mistake or in the wrong order. The test ends with 1 when a rule was broken,
// when the decoder took nothing any more although nothing was in its way, or
// when it refused a stream that the board can show.
#include "common.h"

#include "../hevc.c"
#include "damage.h"

#define FIRST_REQUEST 100 // what stands for a descriptor of the first one
#define WANTED 4          // pictures that the caller may hold
#define AT_ONCE 3         // pictures whose stream the driver has (HEVC_D_P1BUF_COUNT)

static int s_broken;
#define RULE(what) do { if (!(what) && s_broken++ < 10) printf("  line %d is broken: %s\n", __LINE__, #what); } while (0)

// ----- the stand-in ----------------------------------------------------------

enum { EMPTY, FILLED, SENT, OVER };             // a request
enum { FREE, WAITS, WRITTEN, HAS };             // a buffer for a picture
enum { HAS_SPS = 1, HAS_PPS = 2, HAS_DECODE = 4, HAS_SLICES = 8, HAS_LISTS = 16, HAS_INPUT = 32 };

typedef struct Request {
    int state, has, count, in, out, read;
    uint32_t bytes;
    uint64_t time;
    struct v4l2_ctrl_hevc_sps sps;
    struct v4l2_ctrl_hevc_pps pps;
    struct v4l2_ctrl_hevc_decode_params decode;
    struct v4l2_ctrl_hevc_slice_params slices[MOST_SLICES];
} Request;

static Request s_requests[REQUESTS];
static int s_line[REQUESTS], s_sent;            // those with the driver, the oldest first
static struct { int state, forgotten, spoiled; uint64_t time; } s_out[OUT_BUFFERS];
static int s_waiting[OUT_BUFFERS], s_waits;     // buffers without a request, the oldest first
static uint32_t s_wide, s_high, s_inBusy;
static int s_deeper;                            // the bits a pixel of the buffers, more than 8
static int s_runs;                              // the side of the driver that takes the stream
static uint32_t s_room;                         // the size of the pictures since it runs
static uint32_t s_list;                         // the slices that the kernel has room for
static struct v4l2_ctrl_hevc_sps s_sps;         // the set that the driver has outside of the requests
static int s_ended, s_fresh;                    // a sequence is over, and the last key picture began a new one
static int s_hurry;                             // every picture is done at once
static int s_stuck;                             // no picture comes back any more
static int s_scarce, s_short;                   // the kernel may give fewer buffers than it is asked for, and it did
static int s_fails, s_deaf;                     // a call fails now and then, or each one does
static int s_sick, s_failed;                    // every picture fails now, and how many in a row did
static int s_turned;                            // two pictures were made the wrong way around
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

// What the newest driver asks of the two sets (try_ctrl_sps and try_ctrl_pps).
// Older ones look at less of it and rely on the rest all the same.
static void check_sets(const struct v4l2_ctrl_hevc_sps *s, const struct v4l2_ctrl_hevc_pps *p)
{
    int least = 3 + s->log2_min_luma_coding_block_size_minus3;
    int block = least + s->log2_diff_max_min_luma_coding_block_size;
    int inner = 2 + s->log2_min_luma_transform_block_size_minus2;
    int largest = inner + s->log2_diff_max_min_luma_transform_block_size;
    int wide = s->pic_width_in_luma_samples, high = s->pic_height_in_luma_samples;
    int deeper = s->bit_depth_luma_minus8;
    RULE(s->chroma_format_idc == 1 && (!deeper || deeper == 2) && s->bit_depth_chroma_minus8 == deeper);
    RULE(wide && high && wide <= MOST_SIDE && high <= MOST_SIDE && !((wide | high) & ((1 << least) - 1)));
    RULE(block >= 4 && block <= 6 && inner < least && largest <= 5 && largest <= block);
    RULE(s->max_transform_hierarchy_depth_inter <= block - inner && s->max_transform_hierarchy_depth_intra <= block - inner);
    RULE(s->log2_max_pic_order_cnt_lsb_minus4 <= 12 && s->sps_max_sub_layers_minus1 <= 6);
    RULE(s->sps_max_dec_pic_buffering_minus1 <= 15 && s->sps_max_num_reorder_pics <= s->sps_max_dec_pic_buffering_minus1);
    RULE(s->num_short_term_ref_pic_sets <= 64 && s->num_long_term_ref_pics_sps <= 32);
    if (s->flags & V4L2_HEVC_SPS_FLAG_PCM_ENABLED) {
        int small = 3 + s->log2_min_pcm_luma_coding_block_size_minus3;
        int large = small + s->log2_diff_max_min_pcm_luma_coding_block_size;
        RULE(s->pcm_sample_bit_depth_luma_minus1 < 8 + deeper && s->pcm_sample_bit_depth_chroma_minus1 < 8 + deeper);
        RULE(small >= (least < 5 ? least : 5) && large <= (block < 5 ? block : 5));
    }
    if (p->flags & V4L2_HEVC_PPS_FLAG_TILES_ENABLED)
        RULE(p->num_tile_columns_minus1 < sizeof p->column_width_minus1 && p->num_tile_rows_minus1 < sizeof p->row_height_minus1);
    RULE(p->log2_parallel_merge_level_minus2 <= 4 && p->diff_cu_qp_delta_depth <= s->log2_diff_max_min_luma_coding_block_size);
}

static void check(const Request *r)
{
    const struct v4l2_ctrl_hevc_decode_params *c = &r->decode;
    const struct v4l2_ctrl_hevc_sps *sps = &r->sps;
    int needed = HAS_SPS | HAS_PPS | HAS_DECODE | HAS_SLICES | HAS_INPUT;
    RULE((r->has & needed) == needed);
    check_sets(sps, &r->pps);
    RULE(!(sps->flags & V4L2_HEVC_SPS_FLAG_SCALING_LIST_ENABLED) == !(r->has & HAS_LISTS));
    RULE(sps->pic_width_in_luma_samples <= s_wide && sps->pic_height_in_luma_samples <= s_high && sps->bit_depth_luma_minus8 == s_deeper);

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
        RULE(s->slice_type <= V4L2_HEVC_SLICE_TYPE_I && s->five_minus_max_num_merge_cand <= 4);
        int light = 26 + r->pps.init_qp_minus26 + s->slice_qp_delta;
        RULE(light >= -6 * sps->bit_depth_luma_minus8 && light <= 51);
        int lists = s->slice_type == V4L2_HEVC_SLICE_TYPE_I ? 0 : s->slice_type == V4L2_HEVC_SLICE_TYPE_P ? 1 : 2;
        for (int list = 0; list < lists; list++) {
            int count = (list ? s->num_ref_idx_l1_active_minus1 : s->num_ref_idx_l0_active_minus1) + 1;
            const uint8_t *from = list ? s->ref_idx_l1 : s->ref_idx_l0;
            RULE(count < V4L2_HEVC_DPB_ENTRIES_NUM_MAX);
            if (list == !(s->flags & V4L2_HEVC_SLICE_PARAMS_FLAG_COLLOCATED_FROM_L0)) RULE(s->collocated_ref_idx < count);
            for (int k = 0; k < count && k < V4L2_HEVC_DPB_ENTRIES_NUM_MAX; k++)
                RULE(from[k] == NOWHERE || from[k] < c->num_active_dpb_entries);
        }
    }
    RULE(end == r->bytes);

    // Behind the end of a sequence comes a key picture. It needs no other one,
    // and its place in the order counts from 0 again. The pictures of type RASL
    // behind it need what was before, and are left out (8.1.3, 8.3.1, 8.3.2).
    int type = r->slices[0].nal_unit_type;
    if (type >= HEVC_BLA_W_LP) {
        uint32_t turn = 16u << sps->log2_max_pic_order_cnt_lsb_minus4;
        s_fresh = s_ended || type != HEVC_CRA;
        s_ended = 0;
        RULE(!s_fresh || (!c->num_active_dpb_entries && (uint32_t)c->pic_order_cnt_val < turn));
    }
    RULE(!s_ended && !(s_fresh && (type == HEVC_RASL_N || type == HEVC_RASL_R)));
}

static void take(void *into, size_t most, const struct v4l2_ext_control *c)
{
    RULE(c->size && c->size <= most);
    if (c->size <= most) memcpy(into, c->ptr, c->size);
}

// The kernel frees its list of slices when a longer one comes, for a request as
// well (user_to_new in v4l2-ctrls-api.c). A driver that has a picture may still
// be reading that list.
static void make_list(uint32_t slices)
{
    if (slices <= s_list) return;
    RULE(!s_sent);
    s_list = slices;
}

// A control outside of a request. What both drivers ask of a list of slices
// holds for one that no picture has, too (try_ctrl_slice_params).
static int fill_driver(const struct v4l2_ext_control *one)
{
    if (one->id == V4L2_CID_STATELESS_HEVC_SPS) take(&s_sps, sizeof s_sps, one);
    if (one->id != V4L2_CID_STATELESS_HEVC_SLICE_PARAMS) return 0;
    const struct v4l2_ctrl_hevc_slice_params *s = one->ptr;
    uint32_t count = one->size / (uint32_t)sizeof *s;
    RULE(count && !s->slice_segment_addr && !(s->flags & V4L2_HEVC_SLICE_PARAMS_FLAG_DEPENDENT_SLICE_SEGMENT));
    for (uint32_t i = 0; i < count; i++) RULE(s[i].bit_size && s[i].slice_type <= V4L2_HEVC_SLICE_TYPE_I);
    make_list(count);
    return 0;
}

static int fill_request(const struct v4l2_ext_controls *c)
{
    if (c->which != V4L2_CTRL_WHICH_REQUEST_VAL) return fill_driver(c->controls);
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
        make_list((uint32_t)r->count);
    }
    // Neither driver takes tiles together with rows that wait for each other. No
    // stream of the Main profile has both.
    uint64_t both = V4L2_HEVC_PPS_FLAG_TILES_ENABLED | V4L2_HEVC_PPS_FLAG_ENTROPY_CODING_SYNC_ENABLED;
    return (r->pps.flags & both) == both ? -EINVAL : 0;
}

static int choose_form(struct v4l2_format *f)
{
    struct v4l2_pix_format_mplane *p = &f->fmt.pix_mp;
    RULE(!s_decoder->outCount && !s_sent);
    // It offers the forms that fit the set (pixelformat_from_sps), and with 10
    // bits a column of 128 bytes is 96 pixels wide.
    RULE(s_sps.pic_width_in_luma_samples == p->width && s_sps.pic_height_in_luma_samples == p->height);
    s_deeper = s_sps.bit_depth_luma_minus8;
    RULE(p->pixelformat == (s_deeper ? V4L2_PIX_FMT_NV12_10_COL128 : V4L2_PIX_FMT_NV12_COL128));
    uint32_t column = s_deeper ? 96 : 128;
    s_wide = p->width = (p->width + column - 1) / column * column;
    s_high = p->height = (p->height + 15) & ~15u;
    p->plane_fmt[0].bytesperline = p->height * 3 / 2;
    p->plane_fmt[0].sizeimage = p->plane_fmt[0].bytesperline * (p->width / column * 128);
    return 0;
}

// The program has the stream of this picture back.
static void give_input(Request *r)
{
    if (!r->read) s_inBusy &= ~(1u << r->in);
    r->read = 1;
}

static int queue_input(const struct v4l2_buffer *q)
{
    Request *r = &s_requests[q->request_fd - FIRST_REQUEST];
    RULE(q->flags & V4L2_BUF_FLAG_REQUEST_FD);
    RULE(r->state == FILLED && !(s_inBusy & 1u << q->index));
    s_inBusy |= 1u << q->index;
    // With one decoder no picture waits in the kernel for the driver.
    RULE(__builtin_popcount(s_inBusy) <= AT_ONCE);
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
    if (s_stuck || !s_sent || (!s_hurry && chance(3))) return -EAGAIN;
    // The driver does this when two threads set pictures up at the same time
    // (hevc_d_h265_trigger).
    if (s_fails && s_sent > 1 && !chance(500)) {
        int first = s_line[0];
        s_line[0] = s_line[1];
        s_line[1] = first;
        s_turned = 1;
    }
    Request *r = &s_requests[s_line[0]];
    memmove(s_line, s_line + 1, sizeof s_line[0] * (size_t)--s_sent);
    give_input(r);
    s_out[r->out].state = HAS;
    // A driver that got no memory for a picture fails at every one from then on,
    // until the side of the stream stops (fatal_err in phase1_claimed).
    if (s_fails && !chance(1000)) s_sick = 1;
    s_out[r->out].spoiled = s_sick || (s_fails && !chance(20));
    s_failed = s_out[r->out].spoiled ? s_failed + 1 : 0;
    r->state = OVER;
    q->index = (uint32_t)r->out;
    q->flags = s_out[r->out].spoiled ? V4L2_BUF_FLAG_ERROR : 0;
    return 0;
}

// Whether the kernel refuses this call.
static int refuses(void) { return s_deaf || (s_fails && !chance(1000)); }

int dec_call(int fd, unsigned long what, void *argument)
{
    Request *r = fd >= FIRST_REQUEST ? &s_requests[fd - FIRST_REQUEST] : NULL;
    if (what != VIDIOC_DQBUF && what != MEDIA_REQUEST_IOC_REINIT && refuses()) return -EIO;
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

// Waits until a picture is done. Now and then the time is over before, or a
// signal ends the wait.
int32_t boxscreen_wait(const int32_t *fds, int32_t count, int64_t micros)
{
    RULE(*fds == s_decoder->fd && count == 1 && micros > 0 && s_sent);
    if (!chance(3)) return 0;
    s_hurry = 1;
    return 1;
}

int dec_open_input(BoxDecoder *d, uint32_t format, int32_t width, int32_t height, int count)
{
    (void)d; (void)format; (void)width; (void)height; (void)count;
    return 0;
}

int dec_take_inputs(BoxDecoder *d)
{
    RULE(s_runs);
    if (refuses()) return -EIO;
    // The stream of a picture comes back before the picture is done, the oldest
    // first (phase1_done).
    for (int k = 0; k < s_sent && (s_requests[s_line[k]].read || chance(2)); k++) give_input(&s_requests[s_line[k]]);
    d->inFree = (int)(~s_inBusy & ((1u << d->inCount) - 1));
    return 0;
}

int dec_make_outputs(BoxDecoder *d, int count)
{
    RULE(!d->outCount && count > 3 && count <= OUT_BUFFERS);
    if (refuses()) return -EIO;
    // The decoder says that these are too few, or it goes on with them whatever
    // the caller holds.
    d->outCount = s_scarce ? count - (int)chance(4) : count;
    s_short = d->outCount < count;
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
    if (refuses()) return -EIO;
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
    RULE(!s_sent || s_stuck);
    if (type != V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE) return 0;
    if (on && refuses()) return -EIO;
    // What it was given is the caller's again, and no call hands it back.
    if (!on) s_inBusy = 0, s_room = 0, s_sick = 0;
    s_runs = on;
    return 0;
}

// ----- the caller ------------------------------------------------------------

// It holds some pictures for a while, as a display does. A greedy one always
// holds as many as it may, and gives those back first that the decoder keeps
// anyway.
static int s_held[WANTED + 1], s_holds, s_greedy;

static void open_one(size_t largest)
{
    BoxDecoder *d = calloc(1, sizeof *d);
    Hevc *h = calloc(1, sizeof *h);
    if (!d || !h) abort();
    // Now and then it has less room than the stream needs, in bytes or slices.
    size_t room = s_fails && !chance(8) ? 1 + chance((uint32_t)largest) : largest;
    d->fd = 3;
    d->wanted = WANTED;
    d->hevc = h;
    d->inCount = INPUTS;
    d->inFree = (1 << INPUTS) - 1;
    for (int i = 0; i < INPUTS; i++) {
        d->in[i] = (Buffer){ .map = malloc(room), .size = room, .fd = -1 };
        if (!d->in[i].map) abort();
    }
    h->media = -1;
    h->mostSlices = s_fails && !chance(8) ? 1 + chance(20) : MOST_SLICES;
    for (int i = 0; i < REQUESTS; i++) h->requests[i] = FIRST_REQUEST + i;
    memset(s_requests, 0, sizeof s_requests);
    memset(s_out, 0, sizeof s_out);
    s_sent = s_waits = s_runs = 0;
    s_inBusy = s_room = 0;
    s_list = 1; // as the kernel begins (v4l2_ctrl_new in v4l2-ctrls-core.c)
    memset(&s_sps, 0, sizeof s_sps);
    s_ended = 1;
    s_holds = s_short = s_sick = s_failed = s_turned = 0;
    s_decoder = d;
}

static void close_one(void)
{
    hevc_finish(s_decoder);
    RULE(!s_sent);
    s_hurry = 0;
    for (int i = 0; i < REQUESTS; i++) s_decoder->hevc->requests[i] = -1;
    for (int i = 0; i < INPUTS; i++) free(s_decoder->in[i].map);
    hevc_close(s_decoder);
    free(s_decoder);
    s_decoder = NULL;
}

static void let_go(int left)
{
    while (s_holds > left) {
        int n = (int)chance((uint32_t)s_holds);
        for (int i = 0; s_greedy && i < s_holds; i++)
            if (s_decoder->hevc->places[s_held[i]].kept) n = i;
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
        RULE(!s_out[p.index].spoiled || (p.flags & BOX_DAMAGED));
        RULE(!(p.flags & BOX_TEN_BITS) == !s_deeper);
        RULE(s_failed <= MOST_FAILED && !s_turned);
        s_held[s_holds++] = p.index;
        let_go(s_greedy ? WANTED : (int)chance(WANTED + 1));
    }
    return got;
}

// Whether a sequence ends in front of the unit's first slice (1) or behind it (2).
static int ends(const uint8_t *unit, size_t size)
{
    size_t at = 0, length;
    const uint8_t *part;
    int found = 0, slices = 0;
    while (hevc_part(unit, size, &at, &part, &length)) {
        if (length < 2 || hevc_layer(part)) continue;
        int is = hevc_type(part);
        if (is <= HEVC_RASL_R || (is >= HEVC_BLA_W_LP && is <= HEVC_CRA)) slices = 1;
        if (is == HEVC_END_OF_SEQUENCE || is == HEVC_END_OF_STREAM) found |= 1 << slices;
    }
    return found;
}

// Hands a unit over. What it answers is the decoder's.
static int give(const uint8_t *unit, size_t size, int64_t stamp)
{
    int end = ends(unit, size);
    if (end & 1) s_ended = 1;
    for (int tries = 0;; tries++) {
        int e = hevc_feed(s_decoder, unit, size, stamp);
        if (e > 0 && (end & 2)) s_ended = 1;
        if (e) return e;
        // Every picture is done now. The caller goes on holding what it has.
        s_hurry = tries > 100;
        e = take_all();
        s_hurry = 0;
        if (e < 0) return e;
        if (tries > 200) {
            RULE(!"the decoder takes nothing any more");
            return -EIO;
        }
    }
}

// The end of a sequence, in a unit of its own or in front of one that is given
// or behind it.
static const uint8_t s_end[] = { 0, 0, 1, HEVC_END_OF_SEQUENCE << 1, 1 };

static int give_end(const Stream *s, int u, int behind)
{
    size_t size = s->at[u + 1] - s->at[u];
    uint8_t *unit = malloc(size + sizeof s_end);
    if (!unit) abort();
    memcpy(unit + (behind ? 0 : sizeof s_end), s->data + s->at[u], size);
    memcpy(unit + (behind ? size : 0), s_end, sizeof s_end);
    int e = give(unit, size + sizeof s_end, u);
    free(unit);
    return e;
}

static int give_unit(const Stream *s, int u) { return give(s->data + s->at[u], s->at[u + 1] - s->at[u], u); }

// The type of a unit's picture, or -1.
static int type_of(const Stream *s, int u)
{
    size_t at = 0, length;
    const uint8_t *part;
    while (hevc_part(s->data + s->at[u], s->at[u + 1] - s->at[u], &at, &part, &length))
        if (length > 1 && !hevc_layer(part) && hevc_type(part) <= HEVC_CRA) return hevc_type(part);
    return -1;
}

// Ends of sequences that no saved stream has: in a unit of their own, behind a
// picture that was left out, and in front of a picture in the same unit. The
// picture of type CRA after each one begins a new sequence, and the one of type
// RASL that follows is left out (check). A stream without the two has no part
// in this.
static void try_ends(const Stream *s)
{
    int cra = 0, rasl = 0, e = 1;
    for (int u = 1; u < s->units && !rasl; u++) {
        int type = type_of(s, u);
        if (type >= HEVC_BLA_W_LP) cra = type == HEVC_CRA ? u : 0;
        if (cra && (type == HEVC_RASL_N || type == HEVC_RASL_R)) rasl = u;
    }
    if (!rasl) return;
    open_one(s->largest + sizeof s_end);
    for (int u = 0; u < cra && e > 0; u++) e = give_unit(s, u);
    if (e > 0) {
        RULE(give(s_end, sizeof s_end, cra) > 0);
        RULE(give_unit(s, cra) > 0);
        RULE(give_end(s, rasl, 1) > 0);
        RULE(give_unit(s, cra) > 0);
        RULE(give_unit(s, rasl) > 0);
        RULE(give_end(s, cra, 0) > 0);
        RULE(give_unit(s, rasl) > 0);
        printf("  three ends of a sequence before unit %d\n", cra);
    }
    close_one();
}

// A driver that never gives a picture back. The decoder stops waiting three
// seconds after the last one, and not before.
static void try_stuck(const Stream *s)
{
    open_one(s->largest);
    if (give_unit(s, 0) > 0 && s_sent) {
        s_stuck = 1;
        int64_t from = now();
        hevc_finish(s_decoder);
        int64_t took = now() - from;
        RULE(took >= 3000000 && took < 4000000 && !s_decoder->outOn);
        s_stuck = s_hurry = 0;
        printf("  a picture that never comes back holds the end up for %d ms\n", (int)(took / 1000));
    }
    close_one();
}

static void pass(const Stream *s, int damage)
{
    long before = s_pictures;
    int began = 0, patient = !damage || chance(2);
    s_scarce = damage && chance(2);
    s_greedy = (int)chance(2);
    s_fails = damage;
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
            // A sequence may end in a unit of its own.
            int e = damage && is_key(unit, size) && !chance(4) ? give(s_end, sizeof s_end, u) : 1;
            if (e > 0) e = give(unit, size, u);
            if (e > 0 || e == -EMSGSIZE) {
                RULE(e > 0 || damage);
                began = 1;
                continue;
            }
            // The end of this decoder. A new one waits for a key picture, or
            // tries its luck. Where the kernel had too few buffers, it gets the
            // same unit.
            RULE(e != -ENOMEM || s_short);
            times += e == -ENOMEM && s_short;
            s_refused++;
            began = 0;
            close_one();
            open_one(s->largest);
            if (!damage) {
                printf("  unit %d: %s\n", u, strerror(-e));
                RULE(e == -ENOTSUP || e == -EFBIG);
                times = 1;
                u = s->units;
            }
        }
        free(unit);
        if (take_all() >= 0) continue;
        RULE(s_failed > MOST_FAILED || s_turned);
        began = 0;
        close_one();
        open_one(s->largest);
    }
    close_one();
    if (!damage) printf("  %d units, %ld pictures\n", s->units, s_pictures - before);
}

// Tiles of any widths: where each block comes in the stream, and that slices in
// another order go nowhere. The saved streams with tiles have too few slices.
static void try_tiles(void)
{
    s_chance = 1;
    open_one(1);
    Hevc *h = s_decoder->hevc;
    HevcSps *sps = &h->sets.sps[0];
    struct v4l2_ctrl_hevc_pps *p = &h->sets.pps[0].driver, filled;
    s_deaf = 1;
    for (int n = 0; n < 1000; n++) {
        int even = (int)chance(2);
        memset(p, 0, sizeof *p);
        sps->columns = 1 + chance(64);
        sps->rows = 1 + chance(64);
        p->flags = V4L2_HEVC_PPS_FLAG_TILES_ENABLED | (even ? V4L2_HEVC_PPS_FLAG_UNIFORM_SPACING : 0);
        p->num_tile_columns_minus1 = (uint8_t)chance(even ? sizeof p->column_width_minus1 : 8);
        p->num_tile_rows_minus1 = (uint8_t)chance(even ? sizeof p->row_height_minus1 : 8);
        for (int i = 0; i < p->num_tile_columns_minus1; i++) p->column_width_minus1[i] = (uint8_t)chance(10);
        for (int i = 0; i < p->num_tile_rows_minus1; i++) p->row_height_minus1[i] = (uint8_t)chance(10);
        if (hevc_fill_pps(&h->sets, 0, &filled) < 0) continue;
        uint32_t blocks = sps->columns * sps->rows, second = chance(blocks), third = chance(blocks);
        const uint32_t *places = places_of(&filled, sps->columns, blocks);
        for (uint32_t b = 0; b < blocks; b++) RULE(hevc_in_tiles(&filled, sps->columns, b) == places[b]);
        h->slices[1].slice_segment_addr = second;
        h->slices[2].slice_segment_addr = third;
        Plan plan = { 0 };
        int e = send_picture(s_decoder, &plan, FIRST_REQUEST, 0, 1, 3);
        RULE(e == (places[second] && places[third] > places[second] ? -EIO : -EBADMSG));
    }
    s_deaf = 0;
    close_one();
}

int main(int argc, char **argv)
{
    int rounds = 0, ran = 0;
    uint64_t seed = 1;
    setvbuf(stdout, NULL, _IOLBF, 0);
    try_tiles();
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "rounds") && i + 1 < argc) { rounds = atoi(argv[++i]); continue; }
        if (!strcmp(argv[i], "seed") && i + 1 < argc) { seed = strtoull(argv[++i], NULL, 10); continue; }
        Stream s;
        printf("%s\n", argv[i]);
        if (read_stream(argv[i], &s) < 0) return 2;
        s_chance = seed * 0x9e3779b97f4a7c15ull | 1;
        pass(&s, 0);
        try_ends(&s);
        if (!ran) try_stuck(&s);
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
