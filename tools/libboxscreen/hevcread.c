// See hevcread.h. The names in quotation marks are those of the standard.
#include "hevcread.h"

#include <errno.h>
#include <string.h>

// ----- bits ----------------------------------------------------------------

typedef struct Bits {
    const uint8_t *at, *end;
    unsigned byte;
    int left;       // bits of `byte` that were not taken yet
    int zeros;      // bytes of 0 in a row before `at`
    uint32_t count; // bits taken
    int bad;        // read behind the end, or a number beyond its limits
} Bits;

// A 3 behind two bytes of 0 is no data. The encoder put it there so that no
// start code comes about (7.4.2).
static unsigned bit(Bits *b)
{
    if (!b->left) {
        if (b->zeros >= 2 && b->at < b->end && *b->at == 3) {
            b->at++;
            b->zeros = 0;
        }
        if (b->at >= b->end) {
            b->bad = 1;
            return 0;
        }
        b->byte = *b->at++;
        b->zeros = b->byte ? 0 : b->zeros + 1;
        b->left = 8;
    }
    b->count++;
    return b->byte >> --b->left & 1;
}

static uint32_t bits(Bits *b, int count)
{
    uint32_t v = 0;
    while (count-- > 0) v = v << 1 | bit(b);
    return v;
}

static void skip(Bits *b, uint32_t count)
{
    while (count-- > 0 && !b->bad) bit(b);
}

// A number of any size: as many zeros as it has bits behind its first one.
static uint32_t number(Bits *b)
{
    int zeros = 0;
    while (!bit(b)) {
        if (b->bad || ++zeros > 31) {
            b->bad = 1;
            return 0;
        }
    }
    return (1u << zeros) - 1 + bits(b, zeros);
}

static uint32_t upto(Bits *b, uint32_t most)
{
    uint32_t v = number(b);
    if (v <= most) return v;
    b->bad = 1;
    return 0;
}

static int within(Bits *b, int least, int most)
{
    uint32_t v = number(b);
    int64_t s = v & 1 ? (int64_t)(v / 2) + 1 : -(int64_t)(v / 2);
    if (s >= least && s <= most) return (int)s;
    b->bad = 1;
    return 0;
}

// How many bits tell `count` things apart.
static int bits_for(uint32_t count)
{
    return count < 2 ? 0 : 32 - __builtin_clz(count - 1);
}

static Bits open_part(const uint8_t *part, size_t size)
{
    return (Bits){ .at = part + 2, .end = part + size };
}

int hevc_part(const uint8_t *unit, size_t size, size_t *at, const uint8_t **part, size_t *length)
{
    size_t i = *at;
    while (i + 3 <= size && (unit[i] || unit[i + 1] || unit[i + 2] != 1)) i++;
    if (i + 3 > size) return 0;
    size_t from = i += 3;
    while (i + 3 <= size && (unit[i] || unit[i + 1] || unit[i + 2] > 1)) i++;
    size_t to = i + 3 <= size ? i : size;
    *at = to;
    // The bytes of 0 behind a part belong to nobody. No part ends with one.
    while (to > from && !unit[to - 1]) to--;
    *part = unit + from;
    *length = to - from;
    return 1;
}

// ----- the lists for the sizes of coefficients -------------------------------

// Table 7-6, in the order in which a stream has them.
static const uint8_t s_inside[64] = {
    16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 17, 16, 17, 16, 17, 18, 17, 18, 18, 17, 18, 21, 19, 20, 21, 20, 19, 21, 24, 22, 22, 24,
    24, 22, 22, 24, 25, 25, 27, 30, 27, 25, 25, 29, 31, 35, 35, 31, 29, 36, 41, 44, 41, 36, 47, 54, 54, 47, 65, 70, 65, 88, 88, 115,
};
static const uint8_t s_between[64] = {
    16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 17, 17, 17, 17, 17, 18, 18, 18, 18, 18, 18, 20, 20, 20, 20, 20, 20, 20, 24, 24, 24, 24,
    24, 24, 24, 24, 25, 25, 25, 25, 25, 25, 25, 28, 28, 28, 28, 28, 28, 33, 33, 33, 33, 33, 41, 41, 41, 41, 54, 54, 54, 71, 71, 91,
};

// List `i` for blocks of 4, 8, 16 and 32 pixels. The largest have two, one
// inside a picture and one between two of them.
static uint8_t *list_of(struct v4l2_ctrl_hevc_scaling_matrix *m, int size, int i)
{
    return size == 0 ? m->scaling_list_4x4[i] : size == 1 ? m->scaling_list_8x8[i]
         : size == 2 ? m->scaling_list_16x16[i] : m->scaling_list_32x32[i];
}

static uint8_t *first_of(struct v4l2_ctrl_hevc_scaling_matrix *m, int size, int i)
{
    return size == 2 ? &m->scaling_list_dc_coef_16x16[i] : size == 3 ? &m->scaling_list_dc_coef_32x32[i] : NULL;
}

// The stream has a list along its diagonals, each from the lower left to the
// upper right (6.5.3). The driver takes it row by row.
static void lay_out(uint8_t *list, const uint8_t *values, int side)
{
    int x = 0, y = 0;
    for (int i = 0; i < side * side;) {
        if (x < side && y < side) list[y * side + x] = values[i++];
        if (y == 0) {
            y = x + 1;
            x = 0;
        } else {
            y--;
            x++;
        }
    }
}

static void usual_list(struct v4l2_ctrl_hevc_scaling_matrix *m, int size, int i)
{
    if (size == 0) memset(list_of(m, 0, i), 16, 16);
    else lay_out(list_of(m, size, i), i >= (size == 3 ? 1 : 3) ? s_between : s_inside, 8);
    if (size > 1) *first_of(m, size, i) = 16;
}

static void usual_lists(struct v4l2_ctrl_hevc_scaling_matrix *m)
{
    for (int size = 0; size < 4; size++)
        for (int i = 0; i < (size == 3 ? 2 : 6); i++) usual_list(m, size, i);
}

// "scaling_list_data"
static void read_lists(Bits *b, struct v4l2_ctrl_hevc_scaling_matrix *m)
{
    for (int size = 0; size < 4; size++)
        for (int i = 0; i < (size == 3 ? 2 : 6); i++) {
            uint8_t *list = list_of(m, size, i), *first = first_of(m, size, i);
            int count = size ? 64 : 16;
            if (!bit(b)) {
                int back = (int)upto(b, (uint32_t)i);
                if (!back) {
                    usual_list(m, size, i);
                    continue;
                }
                memcpy(list, list_of(m, size, i - back), (size_t)count);
                if (first) *first = *first_of(m, size, i - back);
                continue;
            }
            uint8_t values[64];
            int value = 8;
            if (first) *first = (uint8_t)(value = 8 + within(b, -7, 247));
            for (int k = 0; k < count; k++) values[k] = (uint8_t)(value = (value + within(b, -128, 127) + 256) & 255);
            lay_out(list, values, size ? 8 : 4);
        }
}

// ----- which other pictures a picture needs ----------------------------------

static void add(Bits *b, HevcSet *set, int way, int32_t delta, int kept, int used)
{
    if (!kept || (way ? delta <= 0 : delta >= 0)) return;
    int n = set->count[way];
    if (n == HEVC_MOST_REFERENCES) {
        b->bad = 1;
        return;
    }
    set->delta[way][n] = delta;
    set->used[way][n] = (uint8_t)used;
    set->count[way]++;
}

// "st_ref_pic_set". Set `index` of the sequence, or a slice's own behind all of
// those. `setFrom` gets how many pictures the set has that it was told from.
static void read_set(Bits *b, const HevcSps *sps, uint32_t index, HevcSet *set, uint8_t *setFrom)
{
    memset(set, 0, sizeof *set);
    if (index && bit(b)) {
        // It is another set, moved by a distance, with some left out and with
        // that other picture itself (7-61, 7-62).
        uint32_t back = index == sps->driver.num_short_term_ref_pic_sets ? upto(b, index - 1) + 1 : 1;
        const HevcSet *from = &sps->sets[index - back];
        int down = (int)bit(b);
        int32_t move = (int32_t)upto(b, 32767) + 1;
        if (down) move = -move;
        int before = from->count[0], all = before + from->count[1];
        uint8_t used[2 * HEVC_MOST_REFERENCES + 1], kept[2 * HEVC_MOST_REFERENCES + 1];
        for (int i = 0; i <= all; i++) {
            used[i] = (uint8_t)bit(b);
            kept[i] = used[i] || bit(b);
        }
        for (int i = from->count[1] - 1; i >= 0; i--) add(b, set, 0, from->delta[1][i] + move, kept[before + i], used[before + i]);
        add(b, set, 0, move, kept[all], used[all]);
        for (int i = 0; i < before; i++) add(b, set, 0, from->delta[0][i] + move, kept[i], used[i]);
        for (int i = before - 1; i >= 0; i--) add(b, set, 1, from->delta[0][i] + move, kept[i], used[i]);
        add(b, set, 1, move, kept[all], used[all]);
        for (int i = 0; i < from->count[1]; i++) add(b, set, 1, from->delta[1][i] + move, kept[before + i], used[before + i]);
        if (setFrom) *setFrom = (uint8_t)all;
    } else {
        set->count[0] = (uint8_t)upto(b, HEVC_MOST_REFERENCES - 1);
        set->count[1] = (uint8_t)upto(b, HEVC_MOST_REFERENCES - 1);
        for (int way = 0; way < 2; way++) {
            int32_t delta = 0;
            for (int i = 0; i < set->count[way]; i++) {
                int32_t step = (int32_t)upto(b, 32767) + 1;
                delta += way ? step : -step;
                set->delta[way][i] = delta;
                set->used[way][i] = (uint8_t)bit(b);
            }
        }
    }
    if (set->count[0] + set->count[1] >= HEVC_MOST_REFERENCES) b->bad = 1;
}

// ----- the parameter sets ----------------------------------------------------

// "profile_tier_level". Whether a decoder of the Main 10 profile is enough.
static int read_profile(Bits *b, int layers)
{
    skip(b, 3);
    uint32_t profile = bits(b, 5), fits = bits(b, 32);
    skip(b, 48 + 8);
    unsigned has[8] = { 0 };
    for (int i = 0; i < layers - 1; i++) has[i] = bits(b, 2);
    if (layers > 1) skip(b, 2 * (uint32_t)(9 - layers));
    for (int i = 0; i < layers - 1; i++) skip(b, (has[i] & 2 ? 88 : 0) + (has[i] & 1 ? 8 : 0));
    // Profiles 1 to 3 are Main, Main 10 and Main Still Picture. The first bit
    // of `fits` is profile 0.
    return profile <= 3 || (fits & 7u << 28);
}

// The start of "vui_parameters", up to what the numbers of a pixel mean.
static int is_hdr(Bits *b)
{
    if (bit(b) && bits(b, 8) == 255) skip(b, 32); // the shape of a pixel
    if (bit(b)) bit(b);                           // "overscan_info"
    if (!bit(b)) return 0;
    skip(b, 4);                                   // "video_format", "video_full_range_flag"
    if (!bit(b)) return 0;
    uint32_t primaries = bits(b, 8), transfer = bits(b, 8), matrix = bits(b, 8);
    return !b->bad && primaries == 9 && transfer == 16 && matrix == 9;
}

int hevc_read_sps(HevcSets *s, const uint8_t *part, size_t size)
{
    if (size < 3) return -EBADMSG;
    Bits bitsOf = open_part(part, size), *b = &bitsOf;
    static const HevcSps none;
    HevcSps sps = none;
    struct v4l2_ctrl_hevc_sps *d = &sps.driver;

    d->video_parameter_set_id = (uint8_t)bits(b, 4);
    int layers = (int)bits(b, 3) + 1;
    if (layers > 7) return -EBADMSG;
    d->sps_max_sub_layers_minus1 = (uint8_t)(layers - 1);
    bit(b);
    int fits = read_profile(b, layers);
    uint32_t id = upto(b, 15);
    d->seq_parameter_set_id = (uint8_t)id;
    d->chroma_format_idc = (uint8_t)upto(b, 3);
    if (b->bad) return -EBADMSG;
    if (!fits || d->chroma_format_idc != 1) return -ENOTSUP;

    uint32_t width = upto(b, 16384), height = upto(b, 16384);
    d->pic_width_in_luma_samples = (uint16_t)width;
    d->pic_height_in_luma_samples = (uint16_t)height;
    uint32_t cut[4] = { 0 }; // left, right, top, bottom, in pixels of color
    if (bit(b))
        for (int i = 0; i < 4; i++) cut[i] = upto(b, 8192);
    if (2 * (cut[0] + cut[1]) >= width || 2 * (cut[2] + cut[3]) >= height) return -EBADMSG;
    // A cut on the left or at the top would move the picture inside its buffer.
    // Encoders cut on the right and at the bottom, where they had to fill up.
    sps.width = width - 2 * cut[1];
    sps.height = height - 2 * cut[3];
    d->bit_depth_luma_minus8 = (uint8_t)upto(b, 8);
    d->bit_depth_chroma_minus8 = (uint8_t)upto(b, 8);
    if (b->bad) return -EBADMSG;
    int deeper = d->bit_depth_luma_minus8;
    if ((deeper && deeper != 2) || d->bit_depth_chroma_minus8 != deeper) return -ENOTSUP;

    d->log2_max_pic_order_cnt_lsb_minus4 = (uint8_t)upto(b, 12);
    for (int i = bit(b) ? 0 : layers - 1; i < layers; i++) { // the last one is for the whole stream
        d->sps_max_dec_pic_buffering_minus1 = (uint8_t)upto(b, HEVC_MOST_REFERENCES - 1);
        d->sps_max_num_reorder_pics = (uint8_t)upto(b, HEVC_MOST_REFERENCES - 1);
        uint32_t late = number(b);
        d->sps_max_latency_increase_plus1 = (uint8_t)(late < 255 ? late : 255);
    }
    if (d->sps_max_num_reorder_pics > d->sps_max_dec_pic_buffering_minus1) return -EBADMSG;

    d->log2_min_luma_coding_block_size_minus3 = (uint8_t)upto(b, 3);
    d->log2_diff_max_min_luma_coding_block_size = (uint8_t)upto(b, 3);
    d->log2_min_luma_transform_block_size_minus2 = (uint8_t)upto(b, 3);
    d->log2_diff_max_min_luma_transform_block_size = (uint8_t)upto(b, 3);
    uint32_t least = d->log2_min_luma_coding_block_size_minus3 + 3u;
    uint32_t block = least + d->log2_diff_max_min_luma_coding_block_size;
    uint32_t inner = d->log2_min_luma_transform_block_size_minus2 + 2u;
    uint32_t largest = inner + d->log2_diff_max_min_luma_transform_block_size;
    if (block < 4 || block > 6 || inner >= least || largest > 5 || largest > block) return -EBADMSG;
    if (!width || !height || ((width | height) & ((1u << least) - 1))) return -EBADMSG;
    sps.columns = (width + (1u << block) - 1) >> block;
    sps.rows = (height + (1u << block) - 1) >> block;
    d->max_transform_hierarchy_depth_inter = (uint8_t)upto(b, block - inner);
    d->max_transform_hierarchy_depth_intra = (uint8_t)upto(b, block - inner);

    if (bit(b)) {
        d->flags |= V4L2_HEVC_SPS_FLAG_SCALING_LIST_ENABLED;
        usual_lists(&sps.lists);
        if (bit(b)) read_lists(b, &sps.lists);
    }
    if (bit(b)) d->flags |= V4L2_HEVC_SPS_FLAG_AMP_ENABLED;
    if (bit(b)) d->flags |= V4L2_HEVC_SPS_FLAG_SAMPLE_ADAPTIVE_OFFSET;
    if (bit(b)) {
        d->flags |= V4L2_HEVC_SPS_FLAG_PCM_ENABLED;
        d->pcm_sample_bit_depth_luma_minus1 = (uint8_t)bits(b, 4);
        d->pcm_sample_bit_depth_chroma_minus1 = (uint8_t)bits(b, 4);
        d->log2_min_pcm_luma_coding_block_size_minus3 = (uint8_t)upto(b, 2);
        d->log2_diff_max_min_pcm_luma_coding_block_size = (uint8_t)upto(b, 2);
        uint32_t small = d->log2_min_pcm_luma_coding_block_size_minus3 + 3u;
        uint32_t large = small + d->log2_diff_max_min_pcm_luma_coding_block_size;
        if (small < (least < 5 ? least : 5) || large > (block < 5 ? block : 5)) return -EBADMSG;
        if (d->pcm_sample_bit_depth_luma_minus1 > 7 + deeper || d->pcm_sample_bit_depth_chroma_minus1 > 7 + deeper) return -EBADMSG;
        if (bit(b)) d->flags |= V4L2_HEVC_SPS_FLAG_PCM_LOOP_FILTER_DISABLED;
    }

    uint32_t sets = upto(b, 64);
    for (uint32_t i = 0; i < sets && !b->bad; i++) read_set(b, &sps, i, &sps.sets[i], NULL);
    d->num_short_term_ref_pic_sets = (uint8_t)sets;
    if (bit(b)) {
        d->flags |= V4L2_HEVC_SPS_FLAG_LONG_TERM_REF_PICS_PRESENT;
        d->num_long_term_ref_pics_sps = (uint8_t)upto(b, 32);
        for (int i = 0; i < d->num_long_term_ref_pics_sps; i++) {
            sps.longLow[i] = (uint16_t)bits(b, d->log2_max_pic_order_cnt_lsb_minus4 + 4);
            sps.longUsed[i] = (uint8_t)bit(b);
        }
    }
    if (bit(b)) d->flags |= V4L2_HEVC_SPS_FLAG_SPS_TEMPORAL_MVP_ENABLED;
    if (bit(b)) d->flags |= V4L2_HEVC_SPS_FLAG_STRONG_INTRA_SMOOTHING_ENABLED;
    // What follows says how to show the picture, and has the tools of other
    // profiles. The decoder needs none of it.
    if (b->bad) return -EBADMSG;
    sps.hdr = bit(b) && is_hdr(b);
    sps.present = 1;
    s->sps[id] = sps;
    return 0;
}

int hevc_read_pps(HevcSets *s, const uint8_t *part, size_t size)
{
    if (size < 3) return -EBADMSG;
    Bits bitsOf = open_part(part, size), *b = &bitsOf;
    static const HevcPps none;
    HevcPps pps = none;
    struct v4l2_ctrl_hevc_pps *d = &pps.driver;

    uint32_t id = upto(b, 63);
    d->pic_parameter_set_id = (uint8_t)id;
    pps.sps = (uint8_t)upto(b, 15);
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_DEPENDENT_SLICE_SEGMENT_ENABLED;
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_OUTPUT_FLAG_PRESENT;
    d->num_extra_slice_header_bits = (uint8_t)bits(b, 3);
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_SIGN_DATA_HIDING_ENABLED;
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_CABAC_INIT_PRESENT;
    d->num_ref_idx_l0_default_active_minus1 = (uint8_t)upto(b, 14);
    d->num_ref_idx_l1_default_active_minus1 = (uint8_t)upto(b, 14);
    d->init_qp_minus26 = (int8_t)within(b, -38, 25); // hevc_fill_pps knows the bits of a pixel
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_CONSTRAINED_INTRA_PRED;
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_TRANSFORM_SKIP_ENABLED;
    if (bit(b)) {
        d->flags |= V4L2_HEVC_PPS_FLAG_CU_QP_DELTA_ENABLED;
        d->diff_cu_qp_delta_depth = (uint8_t)upto(b, 3);
    }
    d->pps_cb_qp_offset = (int8_t)within(b, -12, 12);
    d->pps_cr_qp_offset = (int8_t)within(b, -12, 12);
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_PPS_SLICE_CHROMA_QP_OFFSETS_PRESENT;
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_WEIGHTED_PRED;
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_WEIGHTED_BIPRED;
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_TRANSQUANT_BYPASS_ENABLED;
    int tiles = (int)bit(b);
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_ENTROPY_CODING_SYNC_ENABLED;
    if (tiles) {
        d->flags |= V4L2_HEVC_PPS_FLAG_TILES_ENABLED;
        d->num_tile_columns_minus1 = (uint8_t)upto(b, sizeof d->column_width_minus1 - 1);
        d->num_tile_rows_minus1 = (uint8_t)upto(b, sizeof d->row_height_minus1 - 1);
        if (!d->num_tile_columns_minus1 && !d->num_tile_rows_minus1) return -EBADMSG;
        if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_UNIFORM_SPACING;
        else {
            for (int i = 0; i < d->num_tile_columns_minus1; i++) d->column_width_minus1[i] = (uint8_t)upto(b, 255);
            for (int i = 0; i < d->num_tile_rows_minus1; i++) d->row_height_minus1[i] = (uint8_t)upto(b, 255);
        }
    }
    // Without tiles there is one, and its edges are the picture's.
    if (!tiles || bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_LOOP_FILTER_ACROSS_TILES_ENABLED;
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_PPS_LOOP_FILTER_ACROSS_SLICES_ENABLED;
    if (bit(b)) {
        d->flags |= V4L2_HEVC_PPS_FLAG_DEBLOCKING_FILTER_CONTROL_PRESENT;
        if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_DEBLOCKING_FILTER_OVERRIDE_ENABLED;
        if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_PPS_DISABLE_DEBLOCKING_FILTER;
        else {
            d->pps_beta_offset_div2 = (int8_t)within(b, -6, 6);
            d->pps_tc_offset_div2 = (int8_t)within(b, -6, 6);
        }
    }
    if (bit(b)) {
        pps.ownLists = 1;
        usual_lists(&pps.lists);
        read_lists(b, &pps.lists);
    }
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_LISTS_MODIFICATION_PRESENT;
    d->log2_parallel_merge_level_minus2 = (uint8_t)upto(b, 4);
    if (bit(b)) d->flags |= V4L2_HEVC_PPS_FLAG_SLICE_SEGMENT_HEADER_EXTENSION_PRESENT;
    if (b->bad) return -EBADMSG;
    pps.present = 1;
    s->pps[id] = pps;
    return 0;
}

// The widths of `count` tiles over `all` blocks: as even as they come (6-3), or
// the last one gets what the others leave.
static int widths(uint8_t *minus1, uint32_t count, uint32_t all, int even)
{
    uint32_t taken = 0;
    for (uint32_t i = 0; i < count; i++) {
        uint32_t w = even ? (i + 1) * all / count - i * all / count : i + 1 < count ? minus1[i] + 1u : all - taken;
        if (!w || w > all - taken) return -EBADMSG;
        minus1[i] = (uint8_t)(w - 1);
        taken += w;
    }
    return 0;
}

int hevc_fill_pps(const HevcSets *s, int pps, struct v4l2_ctrl_hevc_pps *into)
{
    const HevcSps *sps = &s->sps[s->pps[pps].sps];
    *into = s->pps[pps].driver;
    if (into->diff_cu_qp_delta_depth > sps->driver.log2_diff_max_min_luma_coding_block_size) return -EBADMSG;
    if (into->init_qp_minus26 < -26 - 6 * sps->driver.bit_depth_luma_minus8) return -EBADMSG;
    if (!(into->flags & V4L2_HEVC_PPS_FLAG_TILES_ENABLED)) return 0;
    int even = (into->flags & V4L2_HEVC_PPS_FLAG_UNIFORM_SPACING) != 0;
    int e = widths(into->column_width_minus1, into->num_tile_columns_minus1 + 1u, sps->columns, even);
    return e ? e : widths(into->row_height_minus1, into->num_tile_rows_minus1 + 1u, sps->rows, even);
}

uint32_t hevc_in_tiles(const struct v4l2_ctrl_hevc_pps *pps, uint32_t columns, uint32_t address)
{
    uint32_t x = address % columns, y = address / columns, left = 0, above = 0;
    int i = 0, k = 0;
    while (x - left > pps->column_width_minus1[i]) left += pps->column_width_minus1[i++] + 1u;
    while (y - above > pps->row_height_minus1[k]) above += pps->row_height_minus1[k++] + 1u;
    uint32_t wide = pps->column_width_minus1[i] + 1u, high = pps->row_height_minus1[k] + 1u;
    return above * columns + left * high + (y - above) * wide + x - left;
}

// ----- messages ----------------------------------------------------------------

// "sei_message": a type and a length, each as bytes of 255 and a last one.
static uint32_t many(Bits *b)
{
    uint32_t all = 0, one;
    do all += one = bits(b, 8); while (one == 255 && !b->bad);
    return all;
}

void hevc_read_light(const uint8_t *part, size_t size, BoxLight *light)
{
    if (size < 3) return;
    Bits bitsOf = open_part(part, size), *b = &bitsOf;
    BoxLight l = *light;
    while (!b->bad) {
        uint32_t type = many(b), length = many(b);
        if (length > size) return;
        if (type == 137 && length == 24) { // "mastering_display_colour_volume" has green first
            l.greenX = (uint16_t)bits(b, 16);
            l.greenY = (uint16_t)bits(b, 16);
            l.blueX = (uint16_t)bits(b, 16);
            l.blueY = (uint16_t)bits(b, 16);
            l.redX = (uint16_t)bits(b, 16);
            l.redY = (uint16_t)bits(b, 16);
            l.whiteX = (uint16_t)bits(b, 16);
            l.whiteY = (uint16_t)bits(b, 16);
            l.most = bits(b, 32);
            l.least = bits(b, 32);
        } else if (type == 144 && length == 4) { // "content_light_level_info"
            l.pixel = (uint16_t)bits(b, 16);
            l.picture = (uint16_t)bits(b, 16);
        } else {
            skip(b, 8 * length);
            continue;
        }
        if (!b->bad) *light = l;
    }
}

// ----- the head of a slice ---------------------------------------------------

// "pred_weight_table"
static void read_weights(Bits *b, struct v4l2_ctrl_hevc_slice_params *d)
{
    struct v4l2_hevc_pred_weight_table *t = &d->pred_weight_table;
    int light = (int)upto(b, 7), step = within(b, -7, 7), color = light + step;
    if (color < 0 || color > 7) {
        b->bad = 1;
        return;
    }
    t->luma_log2_weight_denom = (uint8_t)light;
    t->delta_chroma_log2_weight_denom = (int8_t)step;
    for (int list = 0; list < (d->slice_type == V4L2_HEVC_SLICE_TYPE_B ? 2 : 1); list++) {
        int count = (list ? d->num_ref_idx_l1_active_minus1 : d->num_ref_idx_l0_active_minus1) + 1;
        int8_t *lightWeight = list ? t->delta_luma_weight_l1 : t->delta_luma_weight_l0;
        int8_t *lightOffset = list ? t->luma_offset_l1 : t->luma_offset_l0;
        int8_t (*colorWeight)[2] = list ? t->delta_chroma_weight_l1 : t->delta_chroma_weight_l0;
        int8_t (*colorOffset)[2] = list ? t->chroma_offset_l1 : t->chroma_offset_l0;
        uint32_t hasLight = bits(b, count), hasColor = bits(b, count); // the first picture's bit comes first
        for (int i = 0; i < count; i++) {
            if (hasLight >> (count - 1 - i) & 1) {
                lightWeight[i] = (int8_t)within(b, -128, 127);
                lightOffset[i] = (int8_t)within(b, -128, 127);
            }
            if (hasColor >> (count - 1 - i) & 1)
                for (int k = 0; k < 2; k++) {
                    int weight = within(b, -128, 127), offset = within(b, -512, 511);
                    // (7-56): the stream has the offset from what the weight does to gray.
                    offset += 128 - ((128 * ((1 << color) + weight)) >> color);
                    colorWeight[i][k] = (int8_t)weight;
                    colorOffset[i][k] = (int8_t)(offset < -128 ? -128 : offset > 127 ? 127 : offset);
                }
        }
    }
}

// The pictures that a slice may need over a long time.
static void read_longs(Bits *b, const HevcSps *sps, HevcSlice *slice)
{
    uint32_t known = sps->driver.num_long_term_ref_pics_sps;
    uint32_t listed = known ? upto(b, known) : 0, own = upto(b, HEVC_MOST_REFERENCES);
    if (listed + own > HEVC_MOST_REFERENCES) {
        b->bad = 1;
        return;
    }
    slice->longs = (uint8_t)(listed + own);
    uint32_t turns = 0;
    for (uint32_t i = 0; i < listed + own; i++) {
        HevcLong *l = &slice->longer[i];
        if (i < listed) {
            uint32_t k = bits(b, bits_for(known));
            if (k >= known) {
                b->bad = 1;
                return;
            }
            l->low = sps->longLow[k];
            l->used = sps->longUsed[k];
        } else {
            l->low = bits(b, sps->driver.log2_max_pic_order_cnt_lsb_minus4 + 4);
            l->used = (uint8_t)bit(b);
        }
        l->whole = (uint8_t)bit(b);
        uint32_t more = l->whole ? upto(b, 1u << 24) : 0;
        l->turns = turns = i == 0 || i == listed ? more : turns + more; // (7-52)
    }
}

int hevc_read_slice(const HevcSets *s, const uint8_t *part, size_t size, const HevcSlice *before, HevcSlice *slice)
{
    if (size < 3) return -EBADMSG;
    Bits bitsOf = open_part(part, size), *b = &bitsOf;
    int type = hevc_type(part), temporal = part[1] & 7;
    int key = type >= HEVC_BLA_W_LP && type <= HEVC_LAST_KEY;
    int first = (int)bit(b);
    int noOutput = key ? (int)bit(b) : 0;
    uint32_t id = upto(b, 63);
    const HevcPps *pps = &s->pps[id];
    if (b->bad || !temporal || !pps->present || !s->sps[pps->sps].present) return -EBADMSG;
    const HevcSps *sps = &s->sps[pps->sps];
    uint64_t has = pps->driver.flags, may = sps->driver.flags;

    uint32_t address = 0;
    int dependent = 0;
    if (!first) {
        if (!before || before->pps != id || before->driver.nal_unit_type != type) return -EBADMSG;
        if (has & V4L2_HEVC_PPS_FLAG_DEPENDENT_SLICE_SEGMENT_ENABLED) dependent = (int)bit(b);
        address = bits(b, bits_for(sps->columns * sps->rows));
        if (address <= before->driver.slice_segment_addr && !(has & V4L2_HEVC_PPS_FLAG_TILES_ENABLED)) return -EBADMSG;
        if (!address || address >= sps->columns * sps->rows) return -EBADMSG;
    }
    if (dependent) *slice = *before;
    else memset(slice, 0, sizeof *slice);
    struct v4l2_ctrl_hevc_slice_params *d = &slice->driver;
    slice->first = (uint8_t)first;
    d->slice_segment_addr = address;
    if (dependent) d->flags |= V4L2_HEVC_SLICE_PARAMS_FLAG_DEPENDENT_SLICE_SEGMENT;
    else {
        slice->pps = (uint8_t)id;
        slice->noOutputOfPrior = (uint8_t)noOutput;
        d->nal_unit_type = (uint8_t)type;
        d->nuh_temporal_id_plus1 = (uint8_t)temporal;
        skip(b, pps->driver.num_extra_slice_header_bits);
        d->slice_type = (uint8_t)upto(b, 2);
        int inside = d->slice_type == V4L2_HEVC_SLICE_TYPE_I, both = d->slice_type == V4L2_HEVC_SLICE_TYPE_B;
        if (key && !inside) return -EBADMSG;
        slice->shown = has & V4L2_HEVC_PPS_FLAG_OUTPUT_FLAG_PRESENT ? (uint8_t)bit(b) : 1;

        int motion = 0;
        if (type != HEVC_IDR_W_RADL && type != HEVC_IDR_N_LP) {
            slice->low = bits(b, sps->driver.log2_max_pic_order_cnt_lsb_minus4 + 4);
            uint32_t sets = sps->driver.num_short_term_ref_pic_sets;
            if (!bit(b)) {
                uint32_t from = b->count;
                read_set(b, sps, sets, &slice->set, &slice->setFrom);
                d->short_term_ref_pic_set_size = (uint16_t)(b->count - from);
            } else {
                uint32_t k = bits(b, bits_for(sets));
                if (k >= sets) return -EBADMSG;
                slice->set = sps->sets[k];
            }
            if (may & V4L2_HEVC_SPS_FLAG_LONG_TERM_REF_PICS_PRESENT) {
                uint32_t from = b->count;
                read_longs(b, sps, slice);
                d->long_term_ref_pic_set_size = (uint16_t)(b->count - from);
            }
            if (may & V4L2_HEVC_SPS_FLAG_SPS_TEMPORAL_MVP_ENABLED) motion = (int)bit(b);
        }
        if (motion) d->flags |= V4L2_HEVC_SLICE_PARAMS_FLAG_SLICE_TEMPORAL_MVP_ENABLED;
        int smooth = 0;
        if (may & V4L2_HEVC_SPS_FLAG_SAMPLE_ADAPTIVE_OFFSET) {
            if (bit(b)) d->flags |= V4L2_HEVC_SLICE_PARAMS_FLAG_SLICE_SAO_LUMA, smooth = 1;
            if (bit(b)) d->flags |= V4L2_HEVC_SLICE_PARAMS_FLAG_SLICE_SAO_CHROMA, smooth = 1;
        }

        if (!inside) {
            d->num_ref_idx_l0_active_minus1 = pps->driver.num_ref_idx_l0_default_active_minus1;
            d->num_ref_idx_l1_active_minus1 = both ? pps->driver.num_ref_idx_l1_default_active_minus1 : 0;
            if (bit(b)) {
                d->num_ref_idx_l0_active_minus1 = (uint8_t)upto(b, 14);
                if (both) d->num_ref_idx_l1_active_minus1 = (uint8_t)upto(b, 14);
            }
            uint32_t used = 0; // "NumPicTotalCurr"
            for (int way = 0; way < 2; way++)
                for (int i = 0; i < slice->set.count[way]; i++) used += slice->set.used[way][i];
            for (int i = 0; i < slice->longs; i++) used += slice->longer[i].used;
            if (!used || used > HEVC_MOST_REFERENCES) return -EBADMSG;
            if ((has & V4L2_HEVC_PPS_FLAG_LISTS_MODIFICATION_PRESENT) && used > 1)
                for (int list = 0; list < (both ? 2 : 1); list++) {
                    slice->moved[list] = (uint8_t)bit(b);
                    if (!slice->moved[list]) continue;
                    int count = (list ? d->num_ref_idx_l1_active_minus1 : d->num_ref_idx_l0_active_minus1) + 1;
                    for (int i = 0; i < count; i++) {
                        slice->entry[list][i] = (uint8_t)bits(b, bits_for(used));
                        if (slice->entry[list][i] >= used) return -EBADMSG;
                    }
                }
            if (both && bit(b)) d->flags |= V4L2_HEVC_SLICE_PARAMS_FLAG_MVD_L1_ZERO;
            if ((has & V4L2_HEVC_PPS_FLAG_CABAC_INIT_PRESENT) && bit(b)) d->flags |= V4L2_HEVC_SLICE_PARAMS_FLAG_CABAC_INIT;
            int from0 = !motion || !both || bit(b);
            if (from0) d->flags |= V4L2_HEVC_SLICE_PARAMS_FLAG_COLLOCATED_FROM_L0;
            uint32_t most = from0 ? d->num_ref_idx_l0_active_minus1 : d->num_ref_idx_l1_active_minus1;
            if (motion && most) d->collocated_ref_idx = (uint8_t)upto(b, most);
            if (has & (both ? V4L2_HEVC_PPS_FLAG_WEIGHTED_BIPRED : V4L2_HEVC_PPS_FLAG_WEIGHTED_PRED)) read_weights(b, d);
            d->five_minus_max_num_merge_cand = (uint8_t)upto(b, 4);
        }

        // "SliceQpY" goes from 0 to 51, and with 10 bits from -12.
        int zero = -26 - pps->driver.init_qp_minus26;
        d->slice_qp_delta = (int8_t)within(b, zero - 6 * sps->driver.bit_depth_luma_minus8, zero + 51);
        if (has & V4L2_HEVC_PPS_FLAG_PPS_SLICE_CHROMA_QP_OFFSETS_PRESENT) {
            d->slice_cb_qp_offset = (int8_t)within(b, -12, 12);
            d->slice_cr_qp_offset = (int8_t)within(b, -12, 12);
        }
        int sharp = (has & V4L2_HEVC_PPS_FLAG_PPS_DISABLE_DEBLOCKING_FILTER) != 0;
        d->slice_beta_offset_div2 = pps->driver.pps_beta_offset_div2;
        d->slice_tc_offset_div2 = pps->driver.pps_tc_offset_div2;
        if ((has & V4L2_HEVC_PPS_FLAG_DEBLOCKING_FILTER_OVERRIDE_ENABLED) && bit(b)) {
            sharp = (int)bit(b);
            if (!sharp) {
                d->slice_beta_offset_div2 = (int8_t)within(b, -6, 6);
                d->slice_tc_offset_div2 = (int8_t)within(b, -6, 6);
            }
        }
        if (sharp) d->flags |= V4L2_HEVC_SLICE_PARAMS_FLAG_SLICE_DEBLOCKING_FILTER_DISABLED;
        int across = (has & V4L2_HEVC_PPS_FLAG_PPS_LOOP_FILTER_ACROSS_SLICES_ENABLED) != 0;
        if (across && (smooth || !sharp)) across = (int)bit(b);
        if (across) d->flags |= V4L2_HEVC_SLICE_PARAMS_FLAG_SLICE_LOOP_FILTER_ACROSS_SLICES_ENABLED;
    }

    d->num_entry_point_offsets = 0;
    if (has & (V4L2_HEVC_PPS_FLAG_TILES_ENABLED | V4L2_HEVC_PPS_FLAG_ENTROPY_CODING_SYNC_ENABLED)) {
        d->num_entry_point_offsets = upto(b, sps->columns * sps->rows);
        if (d->num_entry_point_offsets) skip(b, d->num_entry_point_offsets * (upto(b, 31) + 1));
    }
    if (has & V4L2_HEVC_PPS_FLAG_SLICE_SEGMENT_HEADER_EXTENSION_PRESENT) skip(b, 8 * upto(b, 256));
    // A 1 and then zeros up to the end of the byte.
    if (!bit(b)) return -EBADMSG;
    while (b->left)
        if (bit(b)) return -EBADMSG;
    if (b->bad || b->at >= b->end) return -EBADMSG;
    slice->head = (uint32_t)(b->at - part);
    return 0;
}
