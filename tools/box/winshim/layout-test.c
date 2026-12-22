/* Prints what the shim's keyboard calls answer, for two checks:

     layout-test LIB us          every answer for the US layout, to compare
                                 two builds of the shim with cmp
     layout-test LIB HANDLE...   the answers for these layouts, one line for
                                 each key and one for each accent and letter,
                                 which sorted are the lines
                                 keylayouts.py --answers prints

   gcc -O2 -Wall -o layout-test layout-test.c -ldl */
#include <dlfcn.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef void *(*get_layout)(uint32_t);
typedef uint32_t (*map_key)(uint32_t, uint32_t, void *);
typedef uint32_t (*map_key_plain)(uint32_t, uint32_t);
typedef int (*to_unicode)(uint32_t, uint32_t, const uint8_t *, uint16_t *, int, uint32_t, void *);

static map_key map;
static to_unicode types;

static void fill(uint8_t *state, int shift, int ctrl, int alt, int caps)
{
    memset(state, 0, 256);
    state[0x10] = shift ? 0x80 : 0;
    state[0x11] = ctrl ? 0x80 : 0;
    state[0x12] = alt ? 0x80 : 0;
    state[0x14] = caps ? 1 : 0;
}

static void us(get_layout layout, map_key_plain plain)
{
    printf("layout %p %p\n", layout(0), layout(1234));
    void *handles[] = { layout(0), NULL, (void *)(uintptr_t)0x12345678 };
    for (int h = 0; h < 3; h++)
        for (uint32_t type = 0; type < 7; type++)
            for (uint32_t code = 0; code < 0x10000; code++) {
                uint32_t answer = map(code, type, handles[h]);
                if (answer)
                    printf("map %d %u %X %X\n", h, type, code, answer);
                if (h == 0 && plain(code, type) != answer)
                    printf("plain %u %X %X\n", type, code, plain(code, type));
            }
    for (int h = 0; h < 3; h++)
        for (uint32_t vk = 0; vk < 0x200; vk++)
            for (int held = 0; held < 16; held++)
                for (int up = 0; up < 2; up++)
                    for (uint32_t flags = 0; flags < 8; flags += 4)
                        for (int size = 0; size < 4; size++) {
                            uint8_t state[256];
                            uint16_t buf[4] = { 0xAAAA, 0xAAAA, 0xAAAA, 0xAAAA };
                            fill(state, held & 1, held & 2, held & 4, held & 8);
                            int n = types(vk, up ? 0x8000 : 0, state, buf, size, flags, handles[h]);
                            printf("types %d %X %X %d %u %d %d %X %X %X %X\n", h, vk, held, up, flags, size, n, buf[0],
                                   buf[1], buf[2], buf[3]);
                        }
}

/* What a key types at one of the four levels, as keylayouts.py writes it. */
static void level(uint32_t vk, uint32_t scan, int n, int caps, void *handle)
{
    uint8_t state[256];
    uint16_t buf[8];
    fill(state, n & 1, n & 2, n & 2, caps);
    int count = types(vk, scan, state, buf, 8, 4, handle);
    if (count == 0)
        printf(" -");
    else if (count < 0)
        printf(" ~%04X", buf[0]);
    else
        for (int i = 0; i < count; i++)
            printf("%s%04X", i ? "+" : " ", buf[i]);
}

static int skipped(uint32_t scan, uint32_t vk)
{
    return vk == 0 || (scan >= 0x47 && scan <= 0x53) || (vk >= 0x10 && vk <= 0x12);
}

static void layout(uint32_t number)
{
    void *handle = (void *)(intptr_t)(int32_t)number;
    uint16_t accents[64] = { 0 };
    int count = 0;
    for (uint32_t scan = 1; scan < 0x80; scan++) {
        uint32_t vk = map(scan, 3, handle);
        if (skipped(scan, vk))
            continue;
        printf("%08X %02X %02X %02X", number, scan, vk, map(vk, 4, handle));
        for (int n = 0; n < 4; n++)
            level(vk, scan, n, 0, handle);
        printf(" |");
        for (int n = 0; n < 4; n++)
            level(vk, scan, n, 1, handle);
        printf("\n");
    }
    for (int dead = 0; dead < 0x80 * 4; dead++) {
        uint8_t state[256];
        uint16_t accent[4], buf[4];
        uint32_t vk = map((uint32_t)dead >> 2, 3, handle);
        if (skipped((uint32_t)dead >> 2, vk))
            continue;
        fill(state, dead & 1, dead & 2, dead & 2, 0);
        if (types(vk, 0, state, accent, 4, 4, handle) >= 0)
            continue;
        int seen = 0;
        for (int i = 0; i < count; i++)
            seen |= accents[i] == accent[0];
        if (seen)
            continue;
        accents[count++] = accent[0];
        types(vk, 0, state, accent, 4, 0, handle);
        for (uint32_t base = 0; base < 0x80 * 4; base++) {
            uint32_t key = map(base >> 2, 3, handle);
            uint8_t held[256];
            if (skipped(base >> 2, key))
                continue;
            fill(held, base & 1, base & 2, base & 2, 0);
            int n = types(key, 0, held, buf, 4, 4, handle);
            uint16_t alone[4];
            if (n == 0)
                continue;
            /* A second accent of the same thread waits, so the base's own
               character is read with the first one given up. */
            types(0x20, 0, (const uint8_t[256]){ 0 }, alone, 4, 0, handle);
            int own = types(key, 0, held, alone, 4, 4, handle);
            types(vk, 0, state, accent, 4, 0, handle);
            if (n == 1 && (own == 1 || own == -1))
                printf("%08X %04X %04X %04X\n", number, accent[0], alone[0], buf[0]);
            else if (n == 2 && (buf[0] != accent[0] || buf[1] != alone[0]))
                printf("%08X %04X wrong %04X %04X\n", number, accent[0], buf[0], buf[1]);
        }
        types(0x20, 0, (const uint8_t[256]){ 0 }, buf, 4, 0, handle);
    }
}

int main(int argc, char **argv)
{
    void *lib = argc > 2 ? dlopen(argv[1], RTLD_NOW) : NULL;
    if (!lib) {
        fprintf(stderr, "layout-test LIB us | HANDLE...  %s\n", argc > 2 ? dlerror() : "");
        return 2;
    }
    map = (map_key)dlsym(lib, "MapVirtualKeyExW");
    types = (to_unicode)dlsym(lib, "ToUnicodeEx");
    if (!strcmp(argv[2], "us")) {
        us((get_layout)dlsym(lib, "GetKeyboardLayout"), (map_key_plain)dlsym(lib, "MapVirtualKeyW"));
        return 0;
    }
    for (int i = 2; i < argc; i++)
        layout((uint32_t)strtoul(argv[i], NULL, 16));
    return 0;
}
