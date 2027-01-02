// What the tests of libboxscreen share: the clock, a saved stream cut into its
// access units, and the rows of a picture.
#ifndef TEST_COMMON_H
#define TEST_COMMON_H

#include "../boxscreen.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <time.h>

#define MOST 40000

static inline int64_t now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (int64_t)t.tv_sec * 1000000 + t.tv_nsec / 1000;
}

static inline int by_size(const void *a, const void *b)
{
    int64_t x = *(const int64_t *)a, y = *(const int64_t *)b;
    return (x > y) - (x < y);
}

// The time this program had the processor for, in seconds.
static inline double busy(void)
{
    struct rusage u;
    getrusage(RUSAGE_SELF, &u);
    return (double)u.ru_utime.tv_sec + (double)u.ru_stime.tv_sec + (double)(u.ru_utime.tv_usec + u.ru_stime.tv_usec) / 1e6;
}

typedef struct Stream {
    int codec;
    uint8_t *data;
    size_t at[MOST + 1];
    int units;
    size_t largest;
} Stream;

// Reads a stream in Annex B form and finds where each access unit begins: at
// the first part that is no slice behind a slice, or at a slice that starts a
// picture. In H.264 its first number, the macroblock it begins with, is 0 and so
// its first bit is 1. HEVC has a bit of its own for it. Both have the rule in
// chapter 7, on the order of the parts. A name that ends with .hevc says which of
// the two it is.
static int read_stream(const char *path, Stream *s)
{
    size_t name = strlen(path);
    s->codec = name > 5 && !strcmp(path + name - 5, ".hevc") ? BOX_HEVC : BOX_H264;
    FILE *f = fopen(path, "rb");
    struct stat st;
    if (!f || fstat(fileno(f), &st)) { perror(path); return -1; }
    size_t size = (size_t)st.st_size;
    s->data = calloc(1, size + 8);
    if (!s->data || fread(s->data, 1, size, f) != size) { fclose(f); return -1; }
    fclose(f);
    int seen = 0;
    s->units = 1;
    s->at[0] = 0;
    for (size_t i = 0; i + 3 < size && s->units < MOST; i++) {
        const uint8_t *b = s->data + i;
        if (b[0] || b[1] || b[2] != 1) continue;
        int type, slice, first;
        if (s->codec == BOX_HEVC) {
            type = b[3] >> 1 & 63;
            slice = type < 32;
            first = slice ? b[5] >> 7 : (type <= 35) || type == 39 || (type >= 41 && type <= 44) || (type >= 48 && type <= 55);
        } else {
            type = b[3] & 31;
            slice = type == 1 || type == 5;
            first = slice ? b[4] >> 7 : (type >= 6 && type <= 9) || (type >= 14 && type <= 18);
        }
        if (seen && first) {
            s->at[s->units++] = i && !s->data[i - 1] ? i - 1 : i;
            seen = 0;
        }
        if (slice) seen = 1;
        i += 3;
    }
    s->at[s->units] = size;
    s->largest = 0;
    for (int i = 0; i < s->units; i++)
        if (s->at[i + 1] - s->at[i] > s->largest) s->largest = s->at[i + 1] - s->at[i];
    return 0;
}

// The board's decoder for the stream.
static inline BoxDecoder *open_decoder(const Stream *s, int layout, int32_t *error)
{
    return boxdec_open(s->codec == BOX_HEVC ? "/dev/video19" : "/dev/video10", s->codec, 1920, 1080, layout, 4, error);
}

// The bytes of a row as read_row gives it.
static inline uint32_t row_bytes(const BoxPicture *p) { return p->flags & BOX_TEN_BITS ? 2 * p->width : p->width; }

// One row of a picture as NV12, whatever way it lies in its buffer, and as P010
// with 10 bits: two bytes a value, which has the upper 10 bits of them. The rows
// from the picture's height on are color.
static inline void read_row(const BoxPicture *p, const uint8_t *from, uint32_t y, uint8_t *row)
{
    uint32_t line = y < p->height ? y : p->rows + (y - p->height);
    if (p->layout == BOX_LINEAR) { memcpy(row, from + (size_t)line * p->stride, p->width); return; }
    if (p->flags & BOX_TEN_BITS) {
        for (uint32_t x = 0; x < p->width; x++) {
            uint32_t three;
            memcpy(&three, from + (size_t)(x / 96) * 128 * p->stride + (size_t)line * 128 + x % 96 / 3 * 4, 4);
            uint16_t v = (uint16_t)((three >> x % 3 * 10 & 1023) << 6);
            memcpy(row + 2 * x, &v, 2);
        }
        return;
    }
    for (uint32_t x = 0; x < p->width; x += 128) {
        uint32_t n = p->width - x < 128 ? p->width - x : 128;
        memcpy(row + x, from + (size_t)(x / 128) * 128 * p->stride + (size_t)line * 128, n);
    }
}

#endif
