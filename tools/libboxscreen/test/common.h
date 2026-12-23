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

static int64_t now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (int64_t)t.tv_sec * 1000000 + t.tv_nsec / 1000;
}

static int by_size(const void *a, const void *b)
{
    int64_t x = *(const int64_t *)a, y = *(const int64_t *)b;
    return (x > y) - (x < y);
}

// The time this program had the processor for, in seconds.
static double busy(void)
{
    struct rusage u;
    getrusage(RUSAGE_SELF, &u);
    return (double)u.ru_utime.tv_sec + (double)u.ru_stime.tv_sec + (double)(u.ru_utime.tv_usec + u.ru_stime.tv_usec) / 1e6;
}

typedef struct Stream {
    uint8_t *data;
    size_t at[MOST + 1];
    int units;
    size_t largest;
} Stream;

// Reads a stream in Annex B form and finds where each access unit begins: at
// the first part that is no slice behind a slice, or at a slice that starts a
// picture (its first number, the macroblock it begins with, is 0 and so its
// first bit is 1). H.264 has the rule in chapter 7, on the order of the parts.
static int read_stream(const char *path, Stream *s)
{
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
        int type = b[3] & 31, slice = type == 1 || type == 5;
        int first = slice ? b[4] >> 7 : (type >= 6 && type <= 9) || (type >= 14 && type <= 18);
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

// One row of a picture as NV12, whatever way it lies in its buffer. The rows
// from the picture's height on are color.
static void read_row(const BoxPicture *p, const uint8_t *from, uint32_t y, uint8_t *row)
{
    uint32_t line = y < p->height ? y : p->rows + (y - p->height);
    if (p->layout == BOX_LINEAR) { memcpy(row, from + (size_t)line * p->stride, p->width); return; }
    for (uint32_t x = 0; x < p->width; x += 128) {
        uint32_t n = p->width - x < 128 ? p->width - x : 128;
        memcpy(row + x, from + (size_t)(x / 128) * 128 * p->stride + (size_t)line * 128, n);
    }
}

#endif
