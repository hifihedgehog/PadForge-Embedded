// Reads what an HEVC stream says about its pictures: the parameter sets and the
// head of each slice (ITU-T H.265, chapter 7). A decoder driver that keeps
// nothing between two pictures wants all of it from the program. Nothing here
// calls the kernel, so a test runs on any machine.
//
// The stream comes from another computer. No number of it is used before it was
// held against its limits.
#ifndef HEVCREAD_H
#define HEVCREAD_H

#include "boxscreen.h"

#include <linux/videodev2.h>
#include <stddef.h>
#include <stdint.h>

// The types of the parts of a stream (table 7-1).
enum {
    HEVC_RADL_N = 6, HEVC_RADL_R = 7, HEVC_RASL_N = 8, HEVC_RASL_R = 9, HEVC_LAST_SUBLAYER = 15,
    HEVC_BLA_W_LP = 16, HEVC_BLA_N_LP = 18, HEVC_IDR_W_RADL = 19, HEVC_IDR_N_LP = 20,
    HEVC_CRA = 21, HEVC_LAST_KEY = 23,
    HEVC_SPS = 33, HEVC_PPS = 34, HEVC_END_OF_SEQUENCE = 36, HEVC_END_OF_STREAM = 37,
    HEVC_MESSAGE = 39, // in front of a picture
};

enum { HEVC_MOST_REFERENCES = 16 };

// Which other pictures a picture needs, by how far they lie before it [0] or
// behind it [1] in the order of showing, the nearest first.
typedef struct HevcSet {
    uint8_t count[2];
    uint8_t used[2][HEVC_MOST_REFERENCES]; // 0: only a later picture needs it
    int32_t delta[2][HEVC_MOST_REFERENCES];
} HevcSet;

typedef struct HevcSps {
    int present;
    struct v4l2_ctrl_hevc_sps driver;
    struct v4l2_ctrl_hevc_scaling_matrix lists; // the standard's, where it has none of its own
    int hdr;                                    // as BOX_HDR
    uint32_t width, height;                     // the part that is the picture
    uint32_t columns, rows;                     // the picture in its largest blocks
    HevcSet sets[64];
    uint16_t longLow[32];
    uint8_t longUsed[32];
} HevcSps;

typedef struct HevcPps {
    int present;
    uint8_t sps, ownLists;
    struct v4l2_ctrl_hevc_pps driver;
    struct v4l2_ctrl_hevc_scaling_matrix lists;
} HevcPps;

typedef struct HevcSets {
    HevcSps sps[16];
    HevcPps pps[64];
} HevcSets;

// A picture that is needed over a long time. It is named by the low bits of its
// place in the order of showing. With `whole` the rest is told too: the current
// picture's, less `turns` of the low bits.
typedef struct HevcLong {
    uint32_t low, turns;
    uint8_t whole, used;
} HevcLong;

// The head of a slice. `driver` lacks what only the pictures from before tell,
// the references, and where the slice lies in its buffer.
typedef struct HevcSlice {
    struct v4l2_ctrl_hevc_slice_params driver;
    uint8_t first;    // it begins a picture
    uint8_t pps;
    uint8_t shown;
    uint8_t noOutputOfPrior;
    uint8_t setFrom;  // how many pictures the set had that this one's own set was told from
    uint8_t longs;
    uint8_t moved[2]; // the list has an order of its own, `entry`
    uint8_t entry[2][HEVC_MOST_REFERENCES];
    uint32_t low;     // of its place in the order of showing
    uint32_t head;    // bytes in front of the picture's data, as they lie in the stream
    HevcSet set;
    HevcLong longer[HEVC_MOST_REFERENCES];
} HevcSlice;

// The next part of a stream in Annex B form, without its start code. `at` moves
// on. 0: there is no other.
int hevc_part(const uint8_t *unit, size_t size, size_t *at, const uint8_t **part, size_t *length);

static inline int hevc_type(const uint8_t *part) { return part[0] >> 1 & 63; }
static inline int hevc_layer(const uint8_t *part) { return (part[0] & 1) << 5 | part[1] >> 3; }

// Each takes one whole part. -EBADMSG: it makes no sense. -ENOTSUP: a form of
// HEVC beyond the Main 10 profile, 8 or 10 bits and color at half the size.
int hevc_read_sps(HevcSets *s, const uint8_t *part, size_t size);
int hevc_read_pps(HevcSets *s, const uint8_t *part, size_t size);

// Puts what a message (HEVC_MESSAGE) says of the light into `light`, and leaves
// the rest of it.
void hevc_read_light(const uint8_t *part, size_t size, BoxLight *light);

// `before` is the slice in front of it in the same picture, or null. A
// dependent slice takes most of that one's head.
int hevc_read_slice(const HevcSets *s, const uint8_t *part, size_t size, const HevcSlice *before, HevcSlice *slice);

// A picture's set as the driver takes it. The widths of its tiles need the size
// of the picture, which only the other set tells.
int hevc_fill_pps(const HevcSets *s, int pps, struct v4l2_ctrl_hevc_pps *into);

// Where block `address` comes in the stream of a picture with tiles (6.5.1). The
// set is a filled one, and the picture has `columns` blocks in a row.
uint32_t hevc_in_tiles(const struct v4l2_ctrl_hevc_pps *pps, uint32_t columns, uint32_t address);

#endif
