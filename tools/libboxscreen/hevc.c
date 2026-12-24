// The board's HEVC decoder, through the kernel's interface for decoders that
// keep nothing between two pictures
// (Documentation/userspace-api/media/v4l/dev-stateless-decoder.rst). The kernel
// driver is rpi-hevc-dec, on a Raspberry Pi 4 and on a Raspberry Pi 5, and the
// device is /dev/video19.
//
// Such a decoder gets one request for each picture: the picture's slices, all
// that their heads and the parameter sets say (hevcread.c), and the pictures it
// builds on. The driver finds those by the time that their own requests had, so
// each buffer keeps its picture until no picture needs it any more. Chapter 8 of
// ITU-T H.265 says which those are.
//
// Pictures come out in the order they went in. An encoder for a live stream
// changes no order, since that costs the time of a picture.
#include "decoder.h"
#include "hevcread.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/media.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/sysmacros.h>
#include <unistd.h>

#define REQUESTS 8
#define MOST_SLICES 200 // of one picture, at level 5
#define MOST_SIDE 4096  // pixels, HEVC_D_MAX_WIDTH and HEVC_D_MAX_HEIGHT of the driver
#define NOWHERE 0xff    // a picture that is needed and not there

enum { KEPT_SHORT = 1, KEPT_LONG = 2 };

// A buffer for a picture, and the picture in it.
typedef struct Place {
    int64_t stamp;    // the caller's
    uint64_t number;  // pictures count from 1. The driver has this as their time
    uint64_t needed;  // the last picture that may look at this one
    uint32_t width, height;
    int32_t order;    // its place in the order of showing
    uint8_t kept;     // later pictures may build on it: 0, KEPT_SHORT or KEPT_LONG
    uint8_t busy;     // the driver has it
    uint8_t shown, key, damaged;
} Place;

struct Hevc {
    int media;
    int requests[REQUESTS], next; // they take turns
    uint8_t sent[REQUESTS];
    HevcSets sets;
    struct v4l2_ctrl_hevc_slice_params slices[MOST_SLICES];
    uint32_t mostSlices;

    Place places[OUT_BUFFERS];
    uint64_t number, done;       // the last picture that went to the driver, and the last that came back
    uint32_t wide, high, keep;   // what the buffers are for, and what they are to be for
    uint32_t newWide, newHigh, newKeep;
    struct v4l2_ctrl_hevc_sps newSps;
    int renew;

    int began;                   // a picture that needs no other one was there
    int skip;                    // pictures shown before that one build on what never came
    int32_t anchor;              // "prevTid0Pic", which the short numbers of the next ones start from
};

// What the first slice of a picture tells about all of it.
typedef struct Plan {
    int pps, place;
    int key, fresh;
    uint32_t width, height;
    int32_t order;
    uint32_t turn;                            // how far the low bits of an order reach
    uint8_t stay[OUT_BUFFERS];                // as Place.kept is to be from now on
    uint8_t use[3][HEVC_MOST_REFERENCES];     // before it, behind it and over a long time, as places in `decode.dpb`
    uint8_t uses[3];
    int missing;
    struct v4l2_ctrl_hevc_decode_params decode;
} Plan;

static int set_control(BoxDecoder *d, int request, uint32_t id, void *value, uint32_t size)
{
    struct v4l2_ext_control one = { .id = id, .size = size, .ptr = value };
    struct v4l2_ext_controls c = { .which = request < 0 ? V4L2_CTRL_WHICH_CUR_VAL : V4L2_CTRL_WHICH_REQUEST_VAL,
                                   .request_fd = request, .count = 1, .controls = &one };
    int e = dec_call(d->fd, VIDIOC_S_EXT_CTRLS, &c);
    return e < 0 ? e : 0;
}

static int set_choice(BoxDecoder *d, uint32_t id, int32_t value)
{
    struct v4l2_ext_control one = { .id = id, .value = value };
    struct v4l2_ext_controls c = { .which = V4L2_CTRL_WHICH_CUR_VAL, .count = 1, .controls = &one };
    int e = dec_call(d->fd, VIDIOC_S_EXT_CTRLS, &c);
    return e < 0 ? e : 0;
}

// Whether the kernel's structure for a control is the one this file was built
// with. Kernels before 6.0 had others.
static int known(BoxDecoder *d, uint32_t id, size_t size, uint32_t *most)
{
    struct v4l2_query_ext_ctrl q = { .id = id };
    if (dec_call(d->fd, VIDIOC_QUERY_EXT_CTRL, &q) < 0 || q.elem_size != size) return 0;
    if (most) *most = q.nr_of_dims == 1 ? q.dims[0] : 1;
    return 1;
}

// The media device of the same driver, which gives the requests.
static int open_media(int fd)
{
    struct stat s;
    char path[96];
    if (fstat(fd, &s)) return -errno;
    snprintf(path, sizeof path, "/sys/dev/char/%u:%u/device", major(s.st_rdev), minor(s.st_rdev));
    DIR *all = opendir(path);
    if (!all) return -errno;
    int number = -1;
    for (struct dirent *e; number < 0 && (e = readdir(all));)
        if (sscanf(e->d_name, "media%d", &number) != 1) number = -1;
    closedir(all);
    if (number < 0) return -ENODEV;
    snprintf(path, sizeof path, "/dev/media%d", number);
    int media = open(path, O_RDWR | O_NONBLOCK | O_CLOEXEC);
    return media < 0 ? -errno : media;
}

int hevc_open(BoxDecoder *d, int32_t width, int32_t height)
{
    Hevc *h = calloc(1, sizeof *h);
    if (!h) return -ENOMEM;
    d->hevc = h;
    d->layout = BOX_COLUMNS;
    for (int i = 0; i < REQUESTS; i++) h->requests[i] = -1;
    h->media = open_media(d->fd);
    if (h->media < 0) return h->media;

    if (!known(d, V4L2_CID_STATELESS_HEVC_SPS, sizeof(struct v4l2_ctrl_hevc_sps), NULL)
        || !known(d, V4L2_CID_STATELESS_HEVC_PPS, sizeof(struct v4l2_ctrl_hevc_pps), NULL)
        || !known(d, V4L2_CID_STATELESS_HEVC_SCALING_MATRIX, sizeof(struct v4l2_ctrl_hevc_scaling_matrix), NULL)
        || !known(d, V4L2_CID_STATELESS_HEVC_DECODE_PARAMS, sizeof(struct v4l2_ctrl_hevc_decode_params), NULL)
        || !known(d, V4L2_CID_STATELESS_HEVC_SLICE_PARAMS, sizeof(struct v4l2_ctrl_hevc_slice_params), &h->mostSlices))
        return -ENOTSUP;
    if (h->mostSlices > MOST_SLICES) h->mostSlices = MOST_SLICES;

    int e = dec_open_input(d, V4L2_PIX_FMT_HEVC_SLICE, width, height);
    if (e < 0) return e;
    e = set_choice(d, V4L2_CID_STATELESS_HEVC_DECODE_MODE, V4L2_STATELESS_HEVC_DECODE_MODE_FRAME_BASED);
    if (e < 0) return e;
    e = set_choice(d, V4L2_CID_STATELESS_HEVC_START_CODE, V4L2_STATELESS_HEVC_START_CODE_NONE);
    if (e < 0) return e;
    for (int i = 0; i < REQUESTS; i++) {
        e = dec_call(h->media, MEDIA_IOC_REQUEST_ALLOC, &h->requests[i]);
        if (e < 0) return e;
    }
    return 0;
}

void hevc_close(BoxDecoder *d)
{
    Hevc *h = d->hevc;
    if (!h) return;
    for (int i = 0; i < REQUESTS; i++)
        if (h->requests[i] >= 0) close(h->requests[i]);
    if (h->media >= 0) close(h->media);
    free(h);
    d->hevc = NULL;
}

// The kernel answers a wait on a decoder that has nothing to do at once, with an
// error (v4l2_m2m_poll_for_data).
int hevc_fd(BoxDecoder *d) { return d->hevc->done < d->hevc->number ? d->fd : -1; }

// Takes the next picture back from the driver, and says which buffer has it.
// -EAGAIN: none is done yet.
static int take_place(BoxDecoder *d)
{
    struct v4l2_plane plane = { 0 };
    struct v4l2_buffer q = { .type = V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, .memory = V4L2_MEMORY_MMAP,
                             .m.planes = &plane, .length = 1 };
    int e = dec_call(d->fd, VIDIOC_DQBUF, &q);
    if (e < 0) return e;
    Place *at = &d->hevc->places[q.index];
    d->hevc->done = at->number;
    at->busy = 0;
    if (q.flags & V4L2_BUF_FLAG_ERROR) at->damaged = 1;
    return (int)q.index;
}

// Before the decoder closes, the driver finishes what it has. A request that it
// never got to would stay in the kernel's memory (hevc_d_queue_cleanup). A
// picture takes some milliseconds, and one that takes far longer never comes.
void hevc_finish(BoxDecoder *d)
{
    for (int tries = 0; d->hevc->done < d->hevc->number && tries < 100; tries++) {
        int i = take_place(d);
        if (i < 0 && (i != -EAGAIN || !boxscreen_wait(&d->fd, 1, 200000))) return;
    }
}

// Makes the buffers for the pictures that the stream has from now on. The driver
// has no picture now. The side that takes the stream stops as well, as the
// kernel's documentation asks for: the driver makes room for the motion of each
// picture by the size of its buffer, and uses that room again until the stream
// stops. The motion of a larger picture would run over it into other memory,
// and the board stops working.
static int make_places(BoxDecoder *d)
{
    Hevc *h = d->hevc;
    int e = dec_stream(d, V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE, 0);
    if (e < 0) return e;
    d->inFree = (1 << d->inCount) - 1;
    dec_drop_outputs(d);
    memset(h->places, 0, sizeof h->places);
    // The driver offers the forms that fit the parameter set it has.
    e = set_control(d, -1, V4L2_CID_STATELESS_HEVC_SPS, &h->newSps, sizeof h->newSps);
    if (e < 0) return e;
    struct v4l2_format f = { .type = V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE };
    f.fmt.pix_mp.pixelformat = V4L2_PIX_FMT_NV12_COL128;
    f.fmt.pix_mp.width = h->newWide;
    f.fmt.pix_mp.height = h->newHigh;
    f.fmt.pix_mp.num_planes = 1;
    e = dec_call(d->fd, VIDIOC_S_FMT, &f);
    if (e < 0) return e;
    if (f.fmt.pix_mp.pixelformat != V4L2_PIX_FMT_NV12_COL128 || f.fmt.pix_mp.num_planes != 1) return -EPROTONOSUPPORT;
    d->stride = f.fmt.pix_mp.plane_fmt[0].bytesperline;
    d->rows = f.fmt.pix_mp.height;
    h->wide = h->newWide;
    h->high = h->newHigh;
    h->keep = h->newKeep;
    // Those that later pictures build on, those the caller has, the one that is
    // being made and the one that waits.
    int least = (int)h->keep + d->wanted;
    e = dec_make_outputs(d, least + 2);
    if (e < 0) return e;
    if (d->outCount < least) return -ENOMEM;
    e = dec_stream(d, V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, 1);
    if (e < 0) return e;
    d->outOn = 1;
    return dec_stream(d, V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE, 1);
}

// The buffer that was not looked at for the longest time, or -1.
static int free_place(BoxDecoder *d)
{
    Hevc *h = d->hevc;
    int best = -1;
    for (int i = 0; i < d->outCount; i++) {
        const Place *p = &h->places[i];
        if (p->busy || p->kept || p->needed > h->done || (d->outHeld & 1u << i)) continue;
        if (best < 0 || p->number < h->places[best].number) best = i;
    }
    return best;
}

// A request that carries nothing any more, or -1. Each is over once its picture
// is, so the oldest is the first one.
static int free_request(Hevc *h)
{
    if (!h->sent[h->next]) return h->requests[h->next];
    if (dec_call(h->requests[h->next], MEDIA_REQUEST_IOC_REINIT, NULL) < 0) return -1;
    h->sent[h->next] = 0;
    return h->requests[h->next];
}

// ----- the pictures a picture builds on ----------------------------------------

static int find_short(const BoxDecoder *d, int32_t order)
{
    for (int i = 0; i < d->outCount; i++)
        if (d->hevc->places[i].kept == KEPT_SHORT && d->hevc->places[i].order == order) return i;
    return -1;
}

static int find_long(const BoxDecoder *d, const Plan *plan, const HevcLong *l)
{
    uint32_t mask = plan->turn - 1;
    uint32_t order = ((uint32_t)plan->order & ~mask) - l->turns * plan->turn + l->low;
    for (int i = 0; i < d->outCount; i++) {
        const Place *p = &d->hevc->places[i];
        if (p->kept && (l->whole ? (uint32_t)p->order == order : ((uint32_t)p->order & mask) == l->low)) return i;
    }
    return -1;
}

// Keeps picture `place` for this picture or a later one, and tells the driver of
// it. It drops what it knows of one that a request does not name.
static int keep(const BoxDecoder *d, Plan *plan, int place, int kept, int used, int list)
{
    struct v4l2_ctrl_hevc_decode_params *c = &plan->decode;
    uint8_t at = NOWHERE;
    if (place >= 0) {
        if (plan->stay[place] || c->num_active_dpb_entries == V4L2_HEVC_DPB_ENTRIES_NUM_MAX) return -EBADMSG;
        plan->stay[place] = (uint8_t)kept;
        at = c->num_active_dpb_entries++;
        c->dpb[at] = (struct v4l2_hevc_dpb_entry){
            .timestamp = d->hevc->places[place].number * 1000, // the driver counts in nanoseconds
            .flags = kept == KEPT_LONG ? V4L2_HEVC_DPB_ENTRY_LONG_TERM_REFERENCE : 0,
            .pic_order_cnt_val = d->hevc->places[place].order,
        };
    }
    if (!used) return 0;
    if (plan->uses[list] == HEVC_MOST_REFERENCES) return -EBADMSG;
    if (at == NOWHERE) plan->missing = 1;
    plan->use[list][plan->uses[list]++] = at;
    return 0;
}

// Works out from its first slice what a picture needs. 1: go on. 0: not now,
// the buffers have to be made anew first. 2: the picture cannot be shown.
static int plan_picture(BoxDecoder *d, const HevcSlice *slice, Plan *plan)
{
    Hevc *h = d->hevc;
    const HevcSps *sps = &h->sets.sps[h->sets.pps[slice->pps].sps];
    int type = slice->driver.nal_unit_type;
    int key = type >= HEVC_BLA_W_LP, start = type == HEVC_IDR_W_RADL || type == HEVC_IDR_N_LP;
    memset(plan, 0, sizeof *plan);
    plan->pps = slice->pps;
    plan->width = sps->width;
    plan->height = sps->height;
    plan->key = key;
    plan->fresh = key && (start || type <= HEVC_BLA_N_LP || !h->began);
    if (!key && !h->began) return -EBADMSG;

    // One more than the set names, since the picture itself is kept as well.
    uint32_t wide = sps->driver.pic_width_in_luma_samples, high = sps->driver.pic_height_in_luma_samples;
    uint32_t most = sps->driver.sps_max_dec_pic_buffering_minus1;
    for (int i = 0; i < sps->driver.num_short_term_ref_pic_sets; i++) {
        uint32_t count = (uint32_t)sps->sets[i].count[0] + sps->sets[i].count[1];
        if (count > most) most = count;
    }
    if (wide > MOST_SIDE || high > MOST_SIDE) return -EFBIG;
    if (!d->outCount || wide != h->wide || high != h->high || most + 1 > h->keep) {
        if (!plan->fresh) return -EBADMSG;
        h->newWide = wide;
        h->newHigh = high;
        h->newKeep = most + 1;
        h->newSps = sps->driver;
        h->renew = 1;
        return 0;
    }
    if ((type == HEVC_RASL_N || type == HEVC_RASL_R) && h->skip) return 2;

    // Its place in the order of showing (8.3.1).
    plan->turn = 1u << (sps->driver.log2_max_pic_order_cnt_lsb_minus4 + 4);
    uint32_t base = plan->fresh ? 0 : (uint32_t)h->anchor & ~(plan->turn - 1);
    uint32_t low = plan->fresh ? slice->low : (uint32_t)h->anchor & (plan->turn - 1);
    if (slice->low < low && low - slice->low >= plan->turn / 2) base += plan->turn;
    if (slice->low > low && slice->low - low > plan->turn / 2) base -= plan->turn;
    plan->order = (int32_t)(base + slice->low);

    // The pictures it needs, and those that later ones will (8.3.2).
    struct v4l2_ctrl_hevc_decode_params *c = &plan->decode;
    if (!plan->fresh) {
        for (int way = 0; way < 2; way++)
            for (int i = 0; i < slice->set.count[way]; i++) {
                int e = keep(d, plan, find_short(d, plan->order + slice->set.delta[way][i]), KEPT_SHORT, slice->set.used[way][i], way);
                if (e < 0) return e;
            }
        for (int i = 0; i < slice->longs; i++) {
            int e = keep(d, plan, find_long(d, plan, &slice->longer[i]), KEPT_LONG, slice->longer[i].used, 2);
            if (e < 0) return e;
        }
    }
    if (c->num_active_dpb_entries >= h->keep) return -EBADMSG;
    c->pic_order_cnt_val = plan->order;
    c->short_term_ref_pic_set_size = slice->driver.short_term_ref_pic_set_size;
    c->long_term_ref_pic_set_size = slice->driver.long_term_ref_pic_set_size;
    c->num_delta_pocs_of_ref_rps_idx = slice->setFrom;
    c->num_poc_st_curr_before = plan->uses[0];
    c->num_poc_st_curr_after = plan->uses[1];
    c->num_poc_lt_curr = plan->uses[2];
    memcpy(c->poc_st_curr_before, plan->use[0], sizeof c->poc_st_curr_before);
    memcpy(c->poc_st_curr_after, plan->use[1], sizeof c->poc_st_curr_after);
    memcpy(c->poc_lt_curr, plan->use[2], sizeof c->poc_lt_curr);
    c->flags = (key ? V4L2_HEVC_DECODE_PARAM_FLAG_IRAP_PIC : 0) | (start ? V4L2_HEVC_DECODE_PARAM_FLAG_IDR_PIC : 0)
             | (slice->noOutputOfPrior ? V4L2_HEVC_DECODE_PARAM_FLAG_NO_OUTPUT_OF_PRIOR : 0);
    return 1;
}

// The lists that a slice points into (8.3.4): the pictures of its own side of
// the order first, then the other side, then the long kept ones, and again from
// the start until the list is full.
static int fill_lists(const Plan *plan, HevcSlice *slice)
{
    struct v4l2_ctrl_hevc_slice_params *s = &slice->driver;
    int lists = s->slice_type == V4L2_HEVC_SLICE_TYPE_B ? 2 : s->slice_type == V4L2_HEVC_SLICE_TYPE_P ? 1 : 0;
    for (int list = 0; list < lists; list++) {
        uint8_t all[3 * HEVC_MOST_REFERENCES];
        int count = 0;
        for (int k = 0; k < 3; k++) {
            int from = k == 2 ? 2 : k ^ list;
            for (int i = 0; i < plan->uses[from]; i++) all[count++] = plan->use[from][i];
        }
        if (!count) return -EBADMSG;
        uint8_t *into = list ? s->ref_idx_l1 : s->ref_idx_l0;
        int most = (list ? s->num_ref_idx_l1_active_minus1 : s->num_ref_idx_l0_active_minus1) + 1;
        for (int i = 0; i < most; i++) {
            int from = slice->moved[list] ? slice->entry[list][i] : i % count;
            if (from >= count) return -EBADMSG;
            into[i] = all[from];
        }
    }
    s->slice_pic_order_cnt = plan->order;
    return 0;
}

// ----- the calls ---------------------------------------------------------------

static int send_picture(BoxDecoder *d, const Plan *plan, int request, int in, size_t size, int slices)
{
    Hevc *h = d->hevc;
    const HevcPps *pps = &h->sets.pps[plan->pps];
    const HevcSps *sps = &h->sets.sps[pps->sps];
    struct v4l2_ctrl_hevc_pps forDriver;
    int e = hevc_fill_pps(&h->sets, plan->pps, &forDriver);
    if (e < 0) return e;
    // From one tile to the next the number of a block may go down, but not its
    // place in the stream. The driver does not look (hevc_d_h265_setup).
    if (forDriver.flags & V4L2_HEVC_PPS_FLAG_TILES_ENABLED)
        for (int i = 1; i < slices; i++)
            if (hevc_in_tiles(&forDriver, sps->columns, h->slices[i].slice_segment_addr)
                <= hevc_in_tiles(&forDriver, sps->columns, h->slices[i - 1].slice_segment_addr)) return -EBADMSG;
    struct v4l2_ext_control list[] = {
        { .id = V4L2_CID_STATELESS_HEVC_SPS, .size = sizeof sps->driver, .ptr = (void *)&sps->driver },
        { .id = V4L2_CID_STATELESS_HEVC_PPS, .size = sizeof forDriver, .ptr = &forDriver },
        { .id = V4L2_CID_STATELESS_HEVC_DECODE_PARAMS, .size = sizeof plan->decode, .ptr = (void *)&plan->decode },
        { .id = V4L2_CID_STATELESS_HEVC_SLICE_PARAMS, .size = (uint32_t)(sizeof h->slices[0] * (size_t)slices), .ptr = h->slices },
        { .id = V4L2_CID_STATELESS_HEVC_SCALING_MATRIX, .size = sizeof pps->lists, .ptr = (void *)(pps->ownLists ? &pps->lists : &sps->lists) },
    };
    int lists = (sps->driver.flags & V4L2_HEVC_SPS_FLAG_SCALING_LIST_ENABLED) != 0;
    struct v4l2_ext_controls c = { .which = V4L2_CTRL_WHICH_REQUEST_VAL, .request_fd = request,
                                   .count = lists ? 5 : 4, .controls = list };
    e = dec_call(d->fd, VIDIOC_S_EXT_CTRLS, &c);
    if (e < 0) return e;

    // The driver gives the next buffer for a picture to the next request.
    uint64_t number = h->number + 1;
    struct v4l2_plane plane = { .bytesused = (uint32_t)size };
    struct v4l2_buffer q = { .index = (uint32_t)in, .type = V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE, .memory = V4L2_MEMORY_MMAP,
                             .field = V4L2_FIELD_NONE, .m.planes = &plane, .length = 1,
                             .flags = V4L2_BUF_FLAG_REQUEST_FD, .request_fd = request,
                             .timestamp = { .tv_sec = (time_t)(number / 1000000), .tv_usec = (suseconds_t)(number % 1000000) } };
    e = dec_call(d->fd, VIDIOC_QBUF, &q);
    if (e < 0) return e;
    d->inFree &= ~(1 << in);
    e = dec_queue_output(d, plan->place);
    if (e < 0) return e;
    h->sent[h->next] = 1;
    e = dec_call(request, MEDIA_REQUEST_IOC_QUEUE, NULL);
    if (e < 0) return e;
    h->next = (h->next + 1) % REQUESTS;
    h->number = number;
    return 0;
}

int hevc_feed(BoxDecoder *d, const uint8_t *unit, size_t size, int64_t stamp)
{
    Hevc *h = d->hevc;
    if (h->renew) return 0;
    int e = d->outOn ? dec_take_inputs(d) : 0;
    if (e < 0) return e;
    int place = d->outCount ? free_place(d) : 0, request = free_request(h);
    if (!d->inFree || place < 0 || request < 0) return 0;
    int in = __builtin_ctz((unsigned)d->inFree);
    uint8_t *into = d->in[in].map;

    Plan plan;
    HevcSlice slice, last;
    int slices = 0, over = 0, shown = 0, type = 0, temporal = 0;
    size_t used = 0, at = 0, length;
    const uint8_t *part;
    while (hevc_part(unit, size, &at, &part, &length)) {
        if (length < 2 || hevc_layer(part)) continue;
        int is = hevc_type(part);
        if (is == HEVC_SPS || is == HEVC_PPS) {
            if (slices) return -EBADMSG;
            e = is == HEVC_SPS ? hevc_read_sps(&h->sets, part, length) : hevc_read_pps(&h->sets, part, length);
            if (e < 0) return e;
        }
        if (is == HEVC_END_OF_SEQUENCE || is == HEVC_END_OF_STREAM) over = 1;
        // The other types of slices are left for later editions of the standard.
        if (is > HEVC_CRA || (is > HEVC_RASL_R && is < HEVC_BLA_W_LP)) continue;
        e = hevc_read_slice(&h->sets, part, length, slices ? &last : NULL, &slice);
        if (e < 0) return e;
        if (slice.first != !slices) return -EBADMSG;
        if (!slices) {
            e = plan_picture(d, &slice, &plan);
            if (e <= 0) return e;
            if (e == 2) return 1;
            plan.place = place;
            shown = slice.shown;
            type = is;
            temporal = slice.driver.nuh_temporal_id_plus1 - 1;
        }
        if ((uint32_t)slices == h->mostSlices || used + length > d->in[in].size) return -EMSGSIZE;
        e = fill_lists(&plan, &slice);
        if (e < 0) return e;
        memcpy(into + used, part, length);
        slice.driver.data_byte_offset = (uint32_t)used + slice.head;
        used += length;
        // With pictures in columns and one plane the driver counts these bits
        // from the start of the buffer and not from the slice's data
        // (hevc_d_h265_setup, old_bits).
        slice.driver.bit_size = (uint32_t)used * 8;
        h->slices[slices++] = slice.driver;
        last = slice;
    }
    if (!slices) return 1;
    e = send_picture(d, &plan, request, in, used, slices);
    if (e < 0) return e;

    for (int i = 0; i < d->outCount; i++) {
        Place *p = &h->places[i];
        if (p->kept && !plan.stay[i]) p->needed = h->number - 1;
        p->kept = plan.stay[i];
    }
    h->places[place] = (Place){ .stamp = stamp, .number = h->number, .width = plan.width, .height = plan.height,
                                .order = plan.order, .kept = KEPT_SHORT, .busy = 1, .shown = (uint8_t)shown,
                                .key = (uint8_t)plan.key, .damaged = (uint8_t)plan.missing };
    h->began = !over;
    if (plan.key) h->skip = plan.fresh;
    // Pictures that no other one of their own layer needs are no anchor, nor
    // are those shown before the picture they followed.
    if (!temporal && (type > HEVC_LAST_SUBLAYER || ((type & 1) && type < HEVC_RADL_N))) h->anchor = plan.order;
    return 1;
}

int hevc_next(BoxDecoder *d, BoxPicture *p)
{
    Hevc *h = d->hevc;
    while (h->done < h->number) {
        int i = take_place(d);
        if (i < 0) return i == -EAGAIN ? 0 : i;
        const Place *at = &h->places[i];
        if (!at->shown) continue;
        d->outHeld |= 1u << i;
        *p = (BoxPicture){
            .index = i, .fd = d->out[i].fd, .width = at->width, .height = at->height,
            .stride = d->stride, .rows = d->rows, .layout = BOX_COLUMNS,
            .flags = (at->damaged ? BOX_DAMAGED : 0) | (at->key ? BOX_KEY : 0),
            .stamp = at->stamp,
        };
        return 1;
    }
    if (!h->renew) return 0;
    h->renew = 0;
    int e = make_places(d);
    return e < 0 ? e : 2;
}
