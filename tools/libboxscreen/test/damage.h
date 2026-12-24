// What the tests do to an HEVC stream to see how the decoder takes it.
#ifndef TEST_DAMAGE_H
#define TEST_DAMAGE_H

#include "../hevcread.h"

#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// A number below `most`, the same ones for the same seed.
static uint64_t s_chance;
static uint32_t chance(uint32_t most)
{
    s_chance ^= s_chance << 13;
    s_chance ^= s_chance >> 7;
    s_chance ^= s_chance << 17;
    return (uint32_t)(s_chance >> 16) % most;
}

// Whether a unit has a picture that needs no other one.
static int is_key(const uint8_t *unit, size_t size)
{
    size_t at = 0, length;
    const uint8_t *part;
    while (hevc_part(unit, size, &at, &part, &length))
        if (length > 1 && hevc_type(part) >= HEVC_BLA_W_LP && hevc_type(part) <= HEVC_LAST_KEY) return 1;
    return 0;
}

// Turns some bits over, most of them in the head of a part.
static void turn_bits(uint8_t *unit, size_t size)
{
    size_t at = 0, length, from = 0, reach = size;
    const uint8_t *part;
    uint32_t skip = chance(6);
    while (chance(8) && hevc_part(unit, size, &at, &part, &length)) {
        from = (size_t)(part - unit);
        reach = length < 48 ? length : 48;
        if (!skip--) break;
    }
    if (!reach) return;
    for (uint32_t n = 1 + chance(4); n; n--) unit[from + chance((uint32_t)reach)] ^= (uint8_t)(1u << chance(8));
}

// Two parts that follow each other change places.
static void swap_parts(uint8_t *unit, size_t size)
{
    size_t ends[40] = { 0 }, at = 0, length;
    const uint8_t *part;
    int count = 0;
    while (count < 39 && hevc_part(unit, size, &at, &part, &length)) ends[++count] = at;
    if (count < 2) return;
    int n = (int)chance((uint32_t)count - 1);
    size_t first = ends[n + 1] - ends[n], second = ends[n + 2] - ends[n + 1];
    uint8_t *copy = malloc(first);
    if (!copy) abort();
    memcpy(copy, unit + ends[n], first);
    memmove(unit + ends[n], unit + ends[n + 1], second);
    memcpy(unit + ends[n] + second, copy, first);
    free(copy);
}

#endif
