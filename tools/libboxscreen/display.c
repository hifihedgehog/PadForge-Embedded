// The board's display hardware, through the kernel's atomic mode setting
// (Documentation/gpu/drm-kms.rst, include/uapi/drm). No graphics library is in
// between: the hardware reads each decoded picture where the decoder left it,
// scales it to the display and lays the overlay above it, so showing a picture
// costs the processor nothing but the call.
//
// The layers, from the back: the picture, the lens (parts of the same picture
// again, larger) and the overlay. The lens has up to fifteen layers, since a
// layer is a rectangle and a round lens is made of several. On a Raspberry Pi 4
// the driver is vc4, whose layers all scale and all take NV12 in the decoder's
// own columns (vc4_plane.c, hvs_formats and vc4_format_mod_supported). It has
// sixteen movable ones for its sockets (VC4_NUM_OVERLAY_PLANES).
//
// A Raspberry Pi 5 has the same driver and as many layers. Its hardware reads
// ahead for each layer into a memory of its own, and each color plane of a layer
// takes one of 32 handles for that (vc4_drv.h, VC4_NUM_UPM_HANDLES). A picture
// takes two and the drawing one, so a lens has thirteen layers there. A layer
// whose picture has another width takes new handles while the old ones are still
// on the display (vc4_plane.c, vc6_plane_allocate_upm).
#define _GNU_SOURCE
#include "boxscreen.h"

#include <drm/drm.h>
#include <drm/drm_fourcc.h>
#include <drm/drm_mode.h>
#include <errno.h>
#include <fcntl.h>
#include <math.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>

#ifndef DRM_IOCTL_MODE_CLOSEFB
struct drm_mode_closefb {
    __u32 fb_id;
    __u32 pad;
};
#define DRM_IOCTL_MODE_CLOSEFB DRM_IOWR(0xD0, struct drm_mode_closefb)
#endif

#define MOST_IDS 64      // sockets, pipes or layers of one card
#define MOST_MODES 128
#define MOST_PICTURES 32 // the decoder's OUT_BUFFERS
#define MOST_PROPS 64    // of one object
#define MOST_LENSES 15   // parts of the picture that are shown larger at once
#define FEWER_LENSES 13  // and on a Raspberry Pi 5
#define CANVASES 3       // one shown, one on its way there, and one to draw into

// The layers this program drives, by their place in `layer`. The lens has all
// from LENS on.
enum { PICTURE, OVERLAY, LENS, LAYERS = LENS + MOST_LENSES };

#define MOST_OBJECTS (LAYERS + 2)       // of one change: every layer, the pipe and the socket
#define MOST_CHANGES (LAYERS * 13 + 15) // and their properties

typedef struct Props { // what one layer's properties are called in this kernel
    uint32_t frame, pipe, srcX, srcY, srcW, srcH, x, y, w, h, encoding, range, zpos;
    uint64_t bt709, bt2020, limited;
} Props;

typedef struct Memory { // pixels that the program can draw into or read
    uint32_t handle, frame, stride, width, height;
    size_t size;
    void *map;
} Memory;

typedef struct Shown { // everything that one change puts on the display
    int32_t index;        // the picture's buffer, or -1
    int64_t since;        // when the program handed the picture over
    uint32_t frame;       // the kernel's number for it, 0 for no picture
    int64_t stamp;
    uint32_t width, height;
    int wide;             // its colors are those of BT.2020
    BoxRect to;           // where the picture goes
    int lens;             // how many parts of it are shown larger
    BoxRect lensFrom[MOST_LENSES], lensTo[MOST_LENSES];
    int canvas;           // which canvas is shown, or -1
    BoxRect part, over;   // what part of it, and where
    int32_t margins[4];
} Shown;

struct BoxDisplay {
    int fd;
    uint32_t outputs[MOST_IDS], pipes[MOST_IDS], layers[MOST_IDS];
    int outputCount, pipeCount, layerCount;

    // The socket that is on.
    uint32_t output, pipe;
    int memoryOutput;           // it writes into memory
    int64_t period;             // microseconds from one refresh to the next
    struct drm_mode_modeinfo mode;
    uint32_t modeBlob;
    uint32_t pipeActive, pipeMode, outputPipe;
    uint32_t marginProps[4];
    uint32_t writeFrame, writeFence;
    uint32_t lightProp, depthProp, colorsProp; // HDR, where the socket has it
    uint64_t bt2020;
    uint32_t lightBlob;         // 0: the signal is the usual one
    BoxLight light;
    uint32_t layer[LAYERS];     // 0 when the hardware has none for it
    Props props[LAYERS];
    int lenses;                 // how many layers the lens has

    Shown now, sent, next;      // on the display, on the way there, asked for
    int pending, changed;
    int64_t reached;            // when the program heard of the last change on the display
    int waits;                  // pictures in a row that waited for longer than a refresh
    int64_t until;              // how long the next one is held
    uint32_t frames[MOST_PICTURES]; // the kernel's number for each buffer of the decoder
    uint32_t oldFrames[4];      // frames from before boxdisp_forget, still on the display
    int32_t freed[MOST_PICTURES * 2];
    int freedCount;

    Memory canvas[CANVASES];
    int drawing;                // the canvas that boxdisp_canvas gave last

    Memory written;
    int fence;
};

static int call(int fd, unsigned long request, void *argument)
{
    int r;
    do r = ioctl(fd, request, argument); while (r < 0 && (errno == EINTR || errno == EAGAIN));
    return r < 0 ? -errno : r;
}

// In microseconds, as the events of the display hardware have it.
static int64_t clock_now(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (int64_t)t.tv_sec * 1000000 + t.tv_nsec / 1000;
}

// ----- properties ----------------------------------------------------------

typedef struct PropList {
    uint32_t ids[MOST_PROPS];
    uint64_t values[MOST_PROPS];
    int count;
} PropList;

static int read_props(int fd, uint32_t object, uint32_t type, PropList *p)
{
    struct drm_mode_obj_get_properties g = {
        .props_ptr = (uintptr_t)p->ids, .prop_values_ptr = (uintptr_t)p->values,
        .count_props = MOST_PROPS, .obj_id = object, .obj_type = type,
    };
    int e = call(fd, DRM_IOCTL_MODE_OBJ_GETPROPERTIES, &g);
    p->count = e < 0 ? 0 : (int)(g.count_props > MOST_PROPS ? MOST_PROPS : g.count_props);
    return e;
}

// The number of the property with this name, or 0. `value` takes its value now
// and, when `choice` is given, `chosen` takes the number of that choice.
static uint32_t prop(int fd, const PropList *p, const char *name, uint64_t *value, const char *choice, uint64_t *chosen)
{
    for (int i = 0; i < p->count; i++) {
        struct drm_mode_property_enum choices[64];
        struct drm_mode_get_property g = { .prop_id = p->ids[i], .enum_blob_ptr = (uintptr_t)choices };
        if (choice) g.count_enum_blobs = 64;
        if (call(fd, DRM_IOCTL_MODE_GETPROPERTY, &g) < 0 || strcmp(g.name, name)) continue;
        if (value) *value = p->values[i];
        // The kernel fills the list only when it has room for all of it.
        for (uint32_t c = 0; choice && chosen && g.count_enum_blobs <= 64 && c < g.count_enum_blobs; c++)
            if (!strcmp(choices[c].name, choice)) *chosen = choices[c].value;
        return p->ids[i];
    }
    return 0;
}

// ----- one change ----------------------------------------------------------

typedef struct Change {
    uint32_t objects[MOST_OBJECTS], counts[MOST_OBJECTS];
    int objectCount;
    uint32_t props[MOST_CHANGES];
    uint64_t values[MOST_CHANGES];
    int count;
} Change;

static void object(Change *c, uint32_t id)
{
    c->objects[c->objectCount] = id;
    c->counts[c->objectCount++] = 0;
}

// Sets a property of the object named last. A property that this kernel does
// not have is left out.
static void set(Change *c, uint32_t id, uint64_t value)
{
    if (!id || c->count >= MOST_CHANGES) return;
    c->props[c->count] = id;
    c->values[c->count++] = value;
    c->counts[c->objectCount - 1]++;
}

static int apply(BoxDisplay *d, Change *c, uint32_t flags)
{
    struct drm_mode_atomic a = {
        .flags = flags, .count_objs = (uint32_t)c->objectCount, .objs_ptr = (uintptr_t)c->objects,
        .count_props_ptr = (uintptr_t)c->counts, .props_ptr = (uintptr_t)c->props,
        .prop_values_ptr = (uintptr_t)c->values,
    };
    return call(d->fd, DRM_IOCTL_MODE_ATOMIC, &a);
}

// ----- memory --------------------------------------------------------------

static void close_frame(int fd, uint32_t frame)
{
    if (!frame) return;
    // The kernel turns a layer off when the frame it shows is removed. Closing
    // leaves it on until another takes its place. Kernels before 6.8 only
    // remove, and no frame that is shown comes here.
    struct drm_mode_closefb c = { .fb_id = frame };
    if (call(fd, DRM_IOCTL_MODE_CLOSEFB, &c) < 0) call(fd, DRM_IOCTL_MODE_RMFB, &frame);
}

static void free_memory(int fd, Memory *m)
{
    if (m->map) munmap(m->map, m->size);
    close_frame(fd, m->frame);
    if (m->handle) {
        struct drm_mode_destroy_dumb x = { .handle = m->handle };
        call(fd, DRM_IOCTL_MODE_DESTROY_DUMB, &x);
    }
    *m = (Memory){ 0 };
}

static int make_memory(int fd, Memory *m, uint32_t width, uint32_t height, uint32_t format)
{
    struct drm_mode_create_dumb c = { .width = width, .height = height, .bpp = 32 };
    int e = call(fd, DRM_IOCTL_MODE_CREATE_DUMB, &c);
    if (e < 0) return e;
    *m = (Memory){ .handle = c.handle, .stride = c.pitch, .width = width, .height = height, .size = c.size };
    struct drm_mode_fb_cmd2 f = { .width = width, .height = height, .pixel_format = format,
                                  .handles = { c.handle }, .pitches = { c.pitch } };
    struct drm_mode_map_dumb a = { .handle = c.handle };
    if ((e = call(fd, DRM_IOCTL_MODE_ADDFB2, &f)) < 0) goto failed;
    m->frame = f.fb_id;
    if ((e = call(fd, DRM_IOCTL_MODE_MAP_DUMB, &a)) < 0) goto failed;
    void *map = mmap(NULL, m->size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, (off_t)a.offset);
    if (map == MAP_FAILED) { e = -errno; goto failed; }
    m->map = map;
    return 0;
failed:
    free_memory(fd, m);
    return e;
}

// The kernel's number for a decoded picture. The display reads the decoder's
// own buffer.
static int picture_frame(BoxDisplay *d, const BoxPicture *p, uint32_t *frame)
{
    if (d->frames[p->index]) { *frame = d->frames[p->index]; return 0; }
    struct drm_prime_handle h = { .fd = p->fd };
    int e = call(d->fd, DRM_IOCTL_PRIME_FD_TO_HANDLE, &h);
    if (e < 0) return e;
    struct drm_mode_fb_cmd2 f = {
        .width = p->width, .height = p->height, .pixel_format = p->flags & BOX_TEN_BITS ? DRM_FORMAT_P030 : DRM_FORMAT_NV12,
        .handles = { h.handle, h.handle },
    };
    if (p->layout == BOX_COLUMNS) {
        // The rows of a column go into the modifier. The kernel still asks for
        // a row's length and checks the buffer's size with it.
        f.flags = DRM_MODE_FB_MODIFIERS;
        f.modifier[0] = f.modifier[1] = DRM_FORMAT_MOD_BROADCOM_SAND128_COL_HEIGHT((uint64_t)p->stride);
        f.pitches[0] = f.pitches[1] = p->flags & BOX_TEN_BITS ? (p->width + 2) / 3 * 4 : p->width;
        f.offsets[1] = p->rows * 128;
    } else {
        f.pitches[0] = f.pitches[1] = p->stride;
        f.offsets[1] = p->rows * p->stride;
    }
    e = call(d->fd, DRM_IOCTL_MODE_ADDFB2, &f);
    // The frame keeps the buffer, so the handle can go.
    struct drm_gem_close g = { .handle = h.handle };
    call(d->fd, DRM_IOCTL_GEM_CLOSE, &g);
    if (e < 0) return e;
    *frame = d->frames[p->index] = f.fb_id;
    return 0;
}

// ----- the card ------------------------------------------------------------

static int read_card(BoxDisplay *d)
{
    struct drm_mode_card_res r = {
        .connector_id_ptr = (uintptr_t)d->outputs, .count_connectors = MOST_IDS,
        .crtc_id_ptr = (uintptr_t)d->pipes, .count_crtcs = MOST_IDS,
    };
    int e = call(d->fd, DRM_IOCTL_MODE_GETRESOURCES, &r);
    if (e < 0) return e;
    // The kernel fills a list only when it has room for all of it.
    if (r.count_connectors > MOST_IDS || r.count_crtcs > MOST_IDS) return -E2BIG;
    d->outputCount = (int)r.count_connectors;
    d->pipeCount = (int)r.count_crtcs;
    struct drm_mode_get_plane_res l = { .plane_id_ptr = (uintptr_t)d->layers, .count_planes = MOST_IDS };
    e = call(d->fd, DRM_IOCTL_MODE_GETPLANERESOURCES, &l);
    if (e < 0) return e;
    if (l.count_planes > MOST_IDS) return -E2BIG;
    d->layerCount = (int)l.count_planes;
    return d->outputCount ? 0 : -ENODEV;
}

// What a layer takes, as bits. With a `place` it has to be one for that pipe.
enum { TAKES_NV12 = 1, TAKES_ARGB = 2, TAKES_P010 = 4 };

static int takes(BoxDisplay *d, uint32_t id, int place)
{
    uint32_t formats[128];
    struct drm_mode_get_plane g = { .plane_id = id, .format_type_ptr = (uintptr_t)formats, .count_format_types = 128 };
    if (call(d->fd, DRM_IOCTL_MODE_GETPLANE, &g) < 0 || (place >= 0 && !(g.possible_crtcs & (1u << place)))) return 0;
    int can = 0;
    for (uint32_t f = 0; g.count_format_types <= 128 && f < g.count_format_types; f++) {
        if (formats[f] == DRM_FORMAT_NV12) can |= TAKES_NV12;
        if (formats[f] == DRM_FORMAT_ARGB8888) can |= TAKES_ARGB;
        if (formats[f] == DRM_FORMAT_P010) can |= TAKES_P010;
    }
    return can;
}

static int shows_pictures(BoxDisplay *d)
{
    for (int i = 0; i < d->layerCount; i++)
        if (takes(d, d->layers[i], -1) & TAKES_NV12) return 1;
    return 0;
}

static int open_card(BoxDisplay *d, const char *path)
{
    d->fd = open(path, O_RDWR | O_CLOEXEC | O_NONBLOCK);
    if (d->fd < 0) return -errno;
    struct drm_set_client_cap all = { .capability = DRM_CLIENT_CAP_UNIVERSAL_PLANES, .value = 1 };
    struct drm_set_client_cap atomic = { .capability = DRM_CLIENT_CAP_ATOMIC, .value = 1 };
    struct drm_set_client_cap memory = { .capability = DRM_CLIENT_CAP_WRITEBACK_CONNECTORS, .value = 1 };
    int e = call(d->fd, DRM_IOCTL_SET_CLIENT_CAP, &all);
    if (e >= 0) e = call(d->fd, DRM_IOCTL_SET_CLIENT_CAP, &atomic);
    if (e >= 0) { call(d->fd, DRM_IOCTL_SET_CLIENT_CAP, &memory); e = read_card(d); }
    if (e >= 0) return 0;
    close(d->fd);
    d->fd = -1;
    return e;
}

BoxDisplay *boxdisp_open(const char *card, int32_t *error)
{
    int e = -ENOMEM;
    BoxDisplay *d = calloc(1, sizeof *d);
    if (!d) goto failed;
    d->fd = d->fence = -1;
    d->now = d->sent = d->next = (Shown){ .index = -1, .canvas = -1, .stamp = -1 };
    if (card) e = open_card(d, card);
    else {
        // A board can have a card for drawing in space beside the one with the
        // sockets, as the Raspberry Pi 4 has. On a Raspberry Pi 5 each display
        // at the ribbon connectors or the pins has a card of its own as well,
        // which takes no decoded picture (drivers/gpu/drm/rp1). It can come
        // before the card with the HDMI sockets.
        e = -ENODEV;
        for (int i = 0; i < 8 && d->fd < 0; i++) {
            char path[32];
            snprintf(path, sizeof path, "/dev/dri/card%d", i);
            int r = open_card(d, path);
            if (r >= 0 && !shows_pictures(d)) {
                close(d->fd);
                d->fd = -1;
                r = -ENODEV;
            }
            if (r >= 0 || (r != -ENOENT && e == -ENODEV)) e = r;
        }
    }
    if (e < 0) goto failed;
    if (error) *error = 0;
    return d;
failed:
    if (error) *error = e;
    free(d);
    return NULL;
}

int32_t boxdisp_fd(BoxDisplay *d) { return d->fd; }

// ----- sockets and modes ---------------------------------------------------

typedef struct Socket {
    struct drm_mode_get_connector c;
    struct drm_mode_modeinfo modes[MOST_MODES];
    uint32_t encoders[16];
} Socket;

// The kernel lets a mode pass whose pixel clock the board does not reach. Its
// HDMI driver asks for a clock of 1.01 times that one and the firmware gives
// 600 MHz at most, so a faster mode leaves the display dark and the driver
// broken until the next start. 3840x2160 at 60 Hz has 594 MHz.
#define MOST_CLOCK 594059 // kHz

static int read_socket(int fd, uint32_t id, int ask, Socket *s)
{
    // A question with no room for modes makes the kernel read the display's
    // description again (drm_mode_getconnector).
    if (ask) {
        s->c = (struct drm_mode_get_connector){ .connector_id = id };
        int e = call(fd, DRM_IOCTL_MODE_GETCONNECTOR, &s->c);
        if (e < 0) return e;
    }
    s->c = (struct drm_mode_get_connector){
        .connector_id = id, .modes_ptr = (uintptr_t)s->modes, .count_modes = MOST_MODES,
        .encoders_ptr = (uintptr_t)s->encoders, .count_encoders = 16,
    };
    int e = call(fd, DRM_IOCTL_MODE_GETCONNECTOR, &s->c);
    if (e < 0) return e;
    if (s->c.count_modes > MOST_MODES) s->c.count_modes = 0;
    if (s->c.count_encoders > 16) s->c.count_encoders = 0;
    uint32_t n = 0;
    for (uint32_t i = 0; i < s->c.count_modes; i++)
        if (s->modes[i].clock <= MOST_CLOCK) s->modes[n++] = s->modes[i];
    s->c.count_modes = n;
    return 0;
}

int32_t boxdisp_outputs(BoxDisplay *d, BoxOutput *list, int32_t most, int32_t ask)
{
    int n = 0;
    Socket s;
    for (int i = 0; i < d->outputCount && n < most; i++) {
        if (read_socket(d->fd, d->outputs[i], ask, &s) < 0) continue;
        list[n++] = (BoxOutput){
            .id = (int32_t)d->outputs[i], .type = (int32_t)s.c.connector_type, .number = (int32_t)s.c.connector_type_id,
            .connected = s.c.connection == 1 || s.c.connector_type == DRM_MODE_CONNECTOR_WRITEBACK,
            .modes = (int32_t)s.c.count_modes,
            .millimetersWide = (int32_t)s.c.mm_width, .millimetersHigh = (int32_t)s.c.mm_height,
        };
    }
    return n;
}

static int32_t milli_hertz(const struct drm_mode_modeinfo *m)
{
    if (!m->htotal || !m->vtotal) return 0;
    int64_t r = (int64_t)m->clock * 1000000 / m->htotal;
    r = (r + m->vtotal / 2) / m->vtotal;
    if (m->flags & DRM_MODE_FLAG_INTERLACE) r *= 2;
    if (m->flags & DRM_MODE_FLAG_DBLSCAN) r /= 2;
    return (int32_t)r;
}

int32_t boxdisp_modes(BoxDisplay *d, int32_t output, BoxMode *list, int32_t most)
{
    Socket s;
    int e = read_socket(d->fd, (uint32_t)output, 0, &s);
    if (e < 0) return e;
    int n = 0;
    for (; n < (int)s.c.count_modes && n < most; n++)
        list[n] = (BoxMode){
            .width = s.modes[n].hdisplay, .height = s.modes[n].vdisplay, .milliHertz = milli_hertz(&s.modes[n]),
            .flags = (s.modes[n].type & DRM_MODE_TYPE_PREFERRED ? BOX_MODE_PREFERRED : 0)
                   | (s.modes[n].flags & DRM_MODE_FLAG_INTERLACE ? BOX_MODE_INTERLACED : 0),
        };
    return n;
}

int32_t boxdisp_edid(BoxDisplay *d, int32_t output, uint8_t *into, int32_t most)
{
    PropList p;
    uint64_t blob = 0;
    int e = read_props(d->fd, (uint32_t)output, DRM_MODE_OBJECT_CONNECTOR, &p);
    if (e < 0) return e;
    if (!prop(d->fd, &p, "EDID", &blob, NULL, NULL) || !blob) return 0;
    struct drm_mode_get_blob b = { .blob_id = (uint32_t)blob };
    e = call(d->fd, DRM_IOCTL_MODE_GETPROPBLOB, &b);
    if (e < 0) return e;
    if ((int64_t)b.length > most) return -EMSGSIZE;
    b.data = (uintptr_t)into;
    e = call(d->fd, DRM_IOCTL_MODE_GETPROPBLOB, &b);
    return e < 0 ? e : (int32_t)b.length;
}

// ----- on and off ----------------------------------------------------------

// The pipe for a socket: one that can feed it and feeds no other, the one it
// has now first.
static uint32_t pick_pipe(BoxDisplay *d, const Socket *s, int *place)
{
    uint32_t can = 0, busy = 0, now = 0;
    for (uint32_t i = 0; i < s->c.count_encoders; i++) {
        struct drm_mode_get_encoder e = { .encoder_id = s->encoders[i] };
        if (call(d->fd, DRM_IOCTL_MODE_GETENCODER, &e) >= 0) can |= e.possible_crtcs;
    }
    for (int i = 0; i < d->outputCount; i++) {
        PropList p;
        uint64_t pipe = 0;
        if (read_props(d->fd, d->outputs[i], DRM_MODE_OBJECT_CONNECTOR, &p) < 0) continue;
        prop(d->fd, &p, "CRTC_ID", &pipe, NULL, NULL);
        if (d->outputs[i] == s->c.connector_id) now = (uint32_t)pipe;
        else
            for (int n = 0; n < d->pipeCount; n++)
                if (pipe && d->pipes[n] == pipe) busy |= 1u << n;
    }
    for (int pass = 0; pass < 2; pass++)
        for (int i = 0; i < d->pipeCount && i < 32; i++)
            if ((can & (1u << i)) && !(busy & (1u << i)) && (pass || d->pipes[i] == now)) {
                *place = i;
                return d->pipes[i];
            }
    return 0;
}

static void take_layer(BoxDisplay *d, int use, uint32_t id, const PropList *p, int movable)
{
    Props *q = &d->props[use];
    *q = (Props){
        .frame = prop(d->fd, p, "FB_ID", NULL, NULL, NULL), .pipe = prop(d->fd, p, "CRTC_ID", NULL, NULL, NULL),
        .srcX = prop(d->fd, p, "SRC_X", NULL, NULL, NULL), .srcY = prop(d->fd, p, "SRC_Y", NULL, NULL, NULL),
        .srcW = prop(d->fd, p, "SRC_W", NULL, NULL, NULL), .srcH = prop(d->fd, p, "SRC_H", NULL, NULL, NULL),
        .x = prop(d->fd, p, "CRTC_X", NULL, NULL, NULL), .y = prop(d->fd, p, "CRTC_Y", NULL, NULL, NULL),
        .w = prop(d->fd, p, "CRTC_W", NULL, NULL, NULL), .h = prop(d->fd, p, "CRTC_H", NULL, NULL, NULL),
    };
    if (use != OVERLAY) {
        q->encoding = prop(d->fd, p, "COLOR_ENCODING", NULL, "ITU-R BT.709 YCbCr", &q->bt709);
        prop(d->fd, p, "COLOR_ENCODING", NULL, "ITU-R BT.2020 YCbCr", &q->bt2020);
        q->range = prop(d->fd, p, "COLOR_RANGE", NULL, "YCbCr limited range", &q->limited);
    }
    if (movable) q->zpos = prop(d->fd, p, "zpos", NULL, NULL, NULL);
    d->layer[use] = id;
}

// Takes the layers of a pipe: the one at the back for the picture, the last of
// the movable ones for the drawing and those before it for the lens. A driver
// that has no order to set stacks them as it lists them. With one movable layer
// there is a drawing and no lens.
//
// The driver lists P010 for the display hardware of a Raspberry Pi 5 alone
// (vc4_plane.c, hvs6_only). Thirteen layers for the lens leave three of its 32
// handles: one for the kernel's text screen at the other socket, and two for a
// picture of another width.
static void pick_layers(BoxDisplay *d, int place)
{
    enum { MOST = MOST_LENSES + 2 };
    uint32_t found[MOST];
    int can[MOST], count = 0, last = -1, most = MOST_LENSES;
    PropList p;
    memset(d->layer, 0, sizeof d->layer);
    memset(d->props, 0, sizeof d->props);
    d->lenses = 0;
    for (int i = 0; i < d->layerCount; i++) {
        uint64_t type = 1;
        int c = takes(d, d->layers[i], place);
        if (!c || read_props(d->fd, d->layers[i], DRM_MODE_OBJECT_PLANE, &p) < 0) continue;
        if (c & TAKES_P010) most = FEWER_LENSES;
        prop(d->fd, &p, "type", &type, NULL, NULL);
        if (type == 1 /* primary */ && (c & TAKES_NV12) && !d->layer[PICTURE]) take_layer(d, PICTURE, d->layers[i], &p, 0);
        if (type != 0 /* overlay */ || count == MOST) continue;
        can[count] = c;
        found[count++] = d->layers[i];
    }
    int from = 0;
    if (!d->layer[PICTURE] && count && (can[0] & TAKES_NV12) && read_props(d->fd, found[0], DRM_MODE_OBJECT_PLANE, &p) >= 0) {
        take_layer(d, PICTURE, found[0], &p, 1);
        from = 1;
    }
    // Never more than the lens can have and one for the drawing.
    if (count > from + most + 1) count = from + most + 1;
    for (int i = count - 1; i >= from && last < 0; i--)
        if (can[i] & TAKES_ARGB) last = i;
    for (int i = from; i < count; i++) {
        if (i != last && !(can[i] & TAKES_NV12)) continue;
        if (read_props(d->fd, found[i], DRM_MODE_OBJECT_PLANE, &p) < 0) continue;
        if (i == last) take_layer(d, OVERLAY, found[i], &p, 1);
        else if (d->lenses < most) take_layer(d, LENS + d->lenses++, found[i], &p, 1);
    }
}

static void layer_off(Change *c, uint32_t id, uint32_t frame, uint32_t pipe)
{
    object(c, id);
    set(c, frame, 0);
    set(c, pipe, 0);
}

// Turns off what another program or the kernel's text screen left on this
// pipe. Each layer goes in a change of its own, so that their number does not
// matter.
static void clear_layers(BoxDisplay *d)
{
    for (int i = 0; i < d->layerCount; i++) {
        struct drm_mode_get_plane g = { .plane_id = d->layers[i] };
        PropList p;
        if (call(d->fd, DRM_IOCTL_MODE_GETPLANE, &g) < 0 || g.crtc_id != d->pipe) continue;
        if (read_props(d->fd, d->layers[i], DRM_MODE_OBJECT_PLANE, &p) < 0) continue;
        Change c = { 0 };
        layer_off(&c, d->layers[i], prop(d->fd, &p, "FB_ID", NULL, NULL, NULL), prop(d->fd, &p, "CRTC_ID", NULL, NULL, NULL));
        apply(d, &c, 0);
    }
}

// Every change of the socket that writes into memory needs a place to write to.
// Without one the driver never says that the change is done
// (vc4_hvs_update_dlist, txp_armed).
static int add_written(BoxDisplay *d, Change *c, int32_t *fence)
{
    if (!d->memoryOutput) return 0;
    if (!d->written.map) {
        int e = make_memory(d->fd, &d->written, d->mode.hdisplay, d->mode.vdisplay, DRM_FORMAT_XRGB8888);
        if (e < 0) return e;
    }
    set(c, d->writeFrame, d->written.frame);
    set(c, d->writeFence, (uintptr_t)fence);
    return 0;
}

static void keep_fence(BoxDisplay *d, int32_t fence)
{
    if (!d->memoryOutput) return;
    if (d->fence >= 0) close(d->fence);
    d->fence = fence;
}

static void free_index(BoxDisplay *d, int32_t index)
{
    if (index >= 0 && d->freedCount < MOST_PICTURES * 2) d->freed[d->freedCount++] = index;
}

// The signal to the display: what it is told of the light, or 0 for the usual
// one, the bits of a color, and which colors they are. The kernel takes as many
// bits as the display and the clock allow. 3840x2160 at 60 Hz goes out with 12
// bits and color at half the width then, at the clock that 8 bits have without
// that (drm_hdmi_state_helper.c, hdmi_compute_config).
static void set_signal(BoxDisplay *d, Change *c, uint32_t light)
{
    set(c, d->lightProp, light);
    set(c, d->depthProp, light ? 12 : 8);
    set(c, d->colorsProp, light ? d->bt2020 : 0);
}

int32_t boxdisp_start(BoxDisplay *d, int32_t output, int32_t mode)
{
    if (d->output) boxdisp_stop(d);
    Socket s;
    int e = read_socket(d->fd, (uint32_t)output, 0, &s);
    if (e < 0) return e;
    if (mode < 0 || mode >= (int32_t)s.c.count_modes) return -EINVAL;
    int place = 0;
    uint32_t pipe = pick_pipe(d, &s, &place);
    if (!pipe) return -EBUSY;

    PropList p;
    e = read_props(d->fd, pipe, DRM_MODE_OBJECT_CRTC, &p);
    if (e < 0) return e;
    d->pipeActive = prop(d->fd, &p, "ACTIVE", NULL, NULL, NULL);
    d->pipeMode = prop(d->fd, &p, "MODE_ID", NULL, NULL, NULL);
    e = read_props(d->fd, (uint32_t)output, DRM_MODE_OBJECT_CONNECTOR, &p);
    if (e < 0) return e;
    d->outputPipe = prop(d->fd, &p, "CRTC_ID", NULL, NULL, NULL);
    static const char *const names[4] = { "left margin", "top margin", "right margin", "bottom margin" };
    for (int i = 0; i < 4; i++) d->marginProps[i] = prop(d->fd, &p, names[i], NULL, NULL, NULL);
    // A TV that hears that it shows a game leaves out the work on the picture
    // that delays it. Not every driver can say so.
    uint64_t game = 0;
    uint32_t content = prop(d->fd, &p, "content type", NULL, "Game", &game);
    d->lightProp = prop(d->fd, &p, "HDR_OUTPUT_METADATA", NULL, NULL, NULL);
    d->depthProp = prop(d->fd, &p, "max bpc", NULL, NULL, NULL);
    d->bt2020 = 0;
    d->colorsProp = prop(d->fd, &p, "Colorspace", NULL, "BT2020_RGB", &d->bt2020);
    d->memoryOutput = s.c.connector_type == DRM_MODE_CONNECTOR_WRITEBACK;
    d->writeFrame = d->memoryOutput ? prop(d->fd, &p, "WRITEBACK_FB_ID", NULL, NULL, NULL) : 0;
    d->writeFence = d->memoryOutput ? prop(d->fd, &p, "WRITEBACK_OUT_FENCE_PTR", NULL, NULL, NULL) : 0;
    pick_layers(d, place);
    if (!d->layer[PICTURE] || !d->pipeActive || !d->pipeMode || !d->outputPipe) return -ENOTSUP;

    d->pipe = pipe;
    d->mode = s.modes[mode];
    clear_layers(d);
    struct drm_mode_create_blob b = { .data = (uintptr_t)&d->mode, .length = sizeof d->mode };
    e = call(d->fd, DRM_IOCTL_MODE_CREATEPROPBLOB, &b);
    if (e < 0) return e;
    d->modeBlob = b.blob_id;
    Change c = { 0 };
    int32_t fence = -1;
    object(&c, pipe);
    set(&c, d->pipeMode, d->modeBlob);
    set(&c, d->pipeActive, 1);
    object(&c, (uint32_t)output);
    set(&c, d->outputPipe, pipe);
    if (game) set(&c, content, game);
    set_signal(d, &c, 0); // a program that ended in HDR leaves it on
    e = add_written(d, &c, &fence);
    if (e >= 0) e = apply(d, &c, DRM_MODE_ATOMIC_ALLOW_MODESET);
    if (e < 0) {
        struct drm_mode_destroy_blob x = { .blob_id = d->modeBlob };
        call(d->fd, DRM_IOCTL_MODE_DESTROYPROPBLOB, &x);
        free_memory(d->fd, &d->written);
        d->modeBlob = d->pipe = 0;
        return e;
    }
    keep_fence(d, fence);
    d->output = (uint32_t)output;
    d->period = d->mode.clock ? (int64_t)d->mode.htotal * d->mode.vtotal * 1000 / d->mode.clock : 16667;
    d->pending = d->changed = d->waits = 0;
    d->until = 0;
    d->drawing = -1;
    return 0;
}

// A change on its way comes first, or the kernel would refuse the next one.
static void let_through(BoxDisplay *d)
{
    BoxFlip f;
    for (int i = 0; d->pending && i < 20; i++) {
        struct pollfd w = { .fd = d->fd, .events = POLLIN };
        poll(&w, 1, 10);
        boxdisp_next(d, &f);
    }
}

static void free_blob(BoxDisplay *d, uint32_t *blob)
{
    struct drm_mode_destroy_blob x = { .blob_id = *blob };
    if (*blob) call(d->fd, DRM_IOCTL_MODE_DESTROYPROPBLOB, &x);
    *blob = 0;
}

int32_t boxdisp_hdr(BoxDisplay *d, const BoxLight *light)
{
    if (!d->output) return -ENODEV;
    if (light ? d->lightBlob && !memcmp(light, &d->light, sizeof *light) : !d->lightBlob) return 0;
    if (light && (!d->lightProp || !d->bt2020)) return -ENOTSUP;
    let_through(d);
    uint32_t blob = 0;
    if (light) {
        // The static metadata of CTA-861-G, 6.9. Its light goes in whole cd/m2, the least as in the stream.
        uint32_t most = light->most / 10000;
        struct hdr_output_metadata m = { .hdmi_metadata_type1 = {
            .eotf = 2, // SMPTE ST 2084
            .display_primaries = { { light->redX, light->redY }, { light->greenX, light->greenY }, { light->blueX, light->blueY } },
            .white_point = { light->whiteX, light->whiteY },
            .max_display_mastering_luminance = (uint16_t)(most < 65535 ? most : 65535),
            .min_display_mastering_luminance = (uint16_t)(light->least < 65535 ? light->least : 65535),
            .max_cll = light->pixel, .max_fall = light->picture,
        } };
        struct drm_mode_create_blob b = { .data = (uintptr_t)&m, .length = sizeof m };
        int e = call(d->fd, DRM_IOCTL_MODE_CREATEPROPBLOB, &b);
        if (e < 0) return e;
        blob = b.blob_id;
    }
    Change c = { 0 };
    int turns = !!light != !!d->lightBlob;
    for (int i = 0; i < LAYERS && turns; i++)
        if (d->layer[i]) layer_off(&c, d->layer[i], d->props[i].frame, d->props[i].pipe);
    object(&c, d->output);
    set(&c, d->outputPipe, d->pipe);
    set_signal(d, &c, blob);
    int e = apply(d, &c, DRM_MODE_ATOMIC_ALLOW_MODESET);
    if (e < 0) { free_blob(d, &blob); return e; }
    free_blob(d, &d->lightBlob);
    d->lightBlob = blob;
    if (light) d->light = *light;
    if (!turns) return 0;
    if (d->now.index >= 0 && d->now.index != d->next.index) free_index(d, d->now.index);
    d->now = (Shown){ .index = -1, .canvas = -1, .stamp = -1 };
    d->next.canvas = -1;
    d->changed = 1;
    d->until = d->waits = 0;
    return 0;
}

int32_t boxdisp_stop(BoxDisplay *d)
{
    if (!d->output) return 0;
    let_through(d);
    Change c = { 0 };
    for (int i = 0; i < LAYERS; i++)
        if (d->layer[i]) layer_off(&c, d->layer[i], d->props[i].frame, d->props[i].pipe);
    object(&c, d->pipe);
    set(&c, d->pipeActive, 0);
    set(&c, d->pipeMode, 0);
    object(&c, d->output);
    set(&c, d->outputPipe, 0);
    set_signal(d, &c, 0);
    int e = apply(d, &c, DRM_MODE_ATOMIC_ALLOW_MODESET);

    free_index(d, d->now.index);
    if (d->pending && d->sent.index != d->now.index) free_index(d, d->sent.index);
    if (d->next.index != d->now.index && d->next.index != d->sent.index) free_index(d, d->next.index);
    d->now = d->sent = d->next = (Shown){ .index = -1, .canvas = -1, .stamp = -1 };
    d->pending = d->changed = 0;
    d->drawing = -1;
    for (int i = 0; i < MOST_PICTURES; i++) { close_frame(d->fd, d->frames[i]); d->frames[i] = 0; }
    for (int i = 0; i < 4; i++) { close_frame(d->fd, d->oldFrames[i]); d->oldFrames[i] = 0; }
    for (int i = 0; i < CANVASES; i++) free_memory(d->fd, &d->canvas[i]);
    free_memory(d->fd, &d->written);
    if (d->fence >= 0) close(d->fence);
    d->fence = -1;
    free_blob(d, &d->modeBlob);
    free_blob(d, &d->lightBlob);
    d->output = d->pipe = 0;
    return e < 0 ? e : 0;
}

void boxdisp_close(BoxDisplay *d)
{
    if (!d) return;
    boxdisp_stop(d);
    close(d->fd);
    free(d);
}

// ----- drawings over an HDR picture ------------------------------------------

#define STEPS 16384 // of light, for the table below

static float s_light[256];     // how much light a value of sRGB is
static uint8_t s_value[STEPS]; // which value SMPTE ST 2084 has for so much of it, white at 203 cd/m2

static void fill_tables(void)
{
    for (int i = 0; i < 256; i++) {
        double v = i / 255.0;
        s_light[i] = (float)(v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4));
    }
    for (int i = 0; i < STEPS; i++) {
        double y = pow(i * 203.0 / 10000 / (STEPS - 1), 2610.0 / 16384);
        double v = pow((3424.0 / 4096 + 2413.0 / 128 * y) / (1 + 2392.0 / 128 * y), 2523.0 / 32);
        s_value[i] = (uint8_t)(v * 255 + 0.5);
    }
}

static uint32_t value_of(float light)
{
    int i = (int)(light * (STEPS - 1) + 0.5f);
    return s_value[i < STEPS ? i : STEPS - 1];
}

// From BT.709's colors to BT.2020's (ITU-R BT.2087, 2.2).
static uint32_t bright(uint32_t p)
{
    uint32_t a = p >> 24, c[3] = { p >> 16 & 255, p >> 8 & 255, p & 255 };
    if (!a) return 0;
    for (int i = 0; a < 255 && i < 3; i++) c[i] = (c[i] >= a) ? 255 : (c[i] * 255 + a / 2) / a;
    float r = s_light[c[0]], g = s_light[c[1]], b = s_light[c[2]];
    c[0] = value_of(0.6274f * r + 0.3293f * g + 0.0433f * b);
    c[1] = value_of(0.0691f * r + 0.9195f * g + 0.0114f * b);
    c[2] = value_of(0.0164f * r + 0.0880f * g + 0.8956f * b);
    for (int i = 0; a < 255 && i < 3; i++) c[i] = (c[i] * a + 127) / 255;
    return a << 24 | c[0] << 16 | c[1] << 8 | c[2];
}

// A drawing has the same pixel many times in a row.
void boxdisp_bright(uint32_t *into, const uint32_t *from, int32_t count)
{
    if (!s_value[STEPS - 1]) fill_tables();
    uint32_t last = 0, is = 0;
    for (int32_t i = 0; i < count; i++) {
        if (from[i] != last) is = bright(last = from[i]);
        into[i] = is;
    }
}

// ----- what is shown -------------------------------------------------------

static int same(const BoxRect *a, const BoxRect *b) { return !memcmp(a, b, sizeof *a); }

int32_t boxdisp_margins(BoxDisplay *d, int32_t left, int32_t top, int32_t right, int32_t bottom)
{
    int32_t m[4] = { left, top, right, bottom };
    for (int i = 0; i < 4; i++)
        if (m[i] < 0 || m[i] > 100) return -EINVAL; // the property's own range
    if (memcmp(m, d->next.margins, sizeof m)) d->changed = 1;
    memcpy(d->next.margins, m, sizeof m);
    return 0;
}

int32_t boxdisp_picture(BoxDisplay *d, const BoxPicture *p, const BoxRect *to)
{
    if (!d->output) return -ENODEV;
    uint32_t frame = 0;
    if (p) {
        if (p->index < 0 || p->index >= MOST_PICTURES || !to || to->width <= 0 || to->height <= 0) return -EINVAL;
        int e = picture_frame(d, p, &frame);
        if (e < 0) return e;
    }
    int32_t left = d->next.index;
    d->next.index = p ? p->index : -1;
    d->next.since = clock_now();
    d->until = 0;
    d->next.frame = frame;
    d->next.stamp = p ? p->stamp : -1;
    d->next.width = p ? p->width : 0;
    d->next.height = p ? p->height : 0;
    d->next.wide = p && (p->flags & BOX_HDR);
    if (p) d->next.to = *to;
    d->changed = 1;
    // The one asked for before was never sent, so nobody will see it.
    if (left >= 0 && left != d->next.index && left != d->now.index && !(d->pending && left == d->sent.index))
        free_index(d, left);
    return 0;
}

int32_t boxdisp_place(BoxDisplay *d, const BoxRect *to)
{
    if (!d->output) return -ENODEV;
    if (!to || to->width <= 0 || to->height <= 0) return -EINVAL;
    if (!d->next.frame || same(to, &d->next.to)) return 0;
    d->next.to = *to;
    d->changed = 1;
    return 0;
}

int32_t boxdisp_lenses(BoxDisplay *d) { return d->output ? d->lenses : -ENODEV; }

int32_t boxdisp_lens(BoxDisplay *d, const BoxRect *from, const BoxRect *to, int32_t count)
{
    if (!d->output) return -ENODEV;
    if (count < 0 || (count && (!from || !to))) return -EINVAL;
    if (count > d->lenses) return -ENOTSUP;
    for (int i = 0; i < count; i++)
        if (from[i].x < 0 || from[i].y < 0 || from[i].width <= 0 || from[i].height <= 0 || to[i].width <= 0 || to[i].height <= 0) return -EINVAL;
    if (count != d->next.lens) d->changed = 1;
    d->next.lens = count;
    for (int i = 0; i < count; i++) {
        if (!same(&from[i], &d->next.lensFrom[i]) || !same(&to[i], &d->next.lensTo[i])) d->changed = 1;
        d->next.lensFrom[i] = from[i];
        d->next.lensTo[i] = to[i];
    }
    return 0;
}

int32_t boxdisp_canvas(BoxDisplay *d, int32_t width, int32_t height, void **pixels, int32_t *stride)
{
    if (!d->output) return -ENODEV;
    if (!d->layer[OVERLAY]) return -ENOTSUP;
    if (width < 1 || height < 1 || width > 4096 || height > 4096) return -EINVAL;
    int n = -1;
    for (int i = 0; i < CANVASES && n < 0; i++)
        if (i != d->now.canvas && !(d->pending && i == d->sent.canvas) && i != d->next.canvas) n = i;
    // One that was asked for and never sent can be drawn over.
    if (n < 0 && d->next.canvas >= 0 && d->next.canvas != d->now.canvas && !(d->pending && d->next.canvas == d->sent.canvas))
        n = d->next.canvas;
    if (n < 0) return -EBUSY;
    Memory *m = &d->canvas[n];
    if (m->map && (m->width != (uint32_t)width || m->height != (uint32_t)height)) {
        if (d->next.canvas == n) d->next.canvas = -1;
        free_memory(d->fd, m);
    }
    if (!m->map) {
        int e = make_memory(d->fd, m, (uint32_t)width, (uint32_t)height, DRM_FORMAT_ARGB8888);
        if (e < 0) return e;
    }
    d->drawing = n;
    *pixels = d->canvas[n].map;
    *stride = (int32_t)d->canvas[n].stride;
    return n;
}

int32_t boxdisp_overlay(BoxDisplay *d, const BoxRect *part, const BoxRect *to)
{
    if (!d->output) return -ENODEV;
    if (!part) {
        if (d->next.canvas >= 0) d->changed = 1;
        d->next.canvas = -1;
        return 0;
    }
    if (d->drawing < 0 || !to || to->width <= 0 || to->height <= 0) return -EINVAL;
    const Memory *m = &d->canvas[d->drawing];
    if (part->x < 0 || part->y < 0 || part->width <= 0 || part->height <= 0
        || part->x + part->width > (int32_t)m->width || part->y + part->height > (int32_t)m->height) return -EINVAL;
    d->next.canvas = d->drawing;
    d->next.part = *part;
    d->next.over = *to;
    d->changed = 1;
    return 0;
}

// `from` is in 1/65536 of a pixel, as the kernel has it.
static void layer_on(Change *c, const Props *q, uint32_t frame, uint32_t pipe, const BoxRect *from, const BoxRect *to, int wide)
{
    set(c, q->frame, frame);
    set(c, q->pipe, pipe);
    set(c, q->srcX, (uint64_t)from->x);
    set(c, q->srcY, (uint64_t)from->y);
    set(c, q->srcW, (uint64_t)from->width);
    set(c, q->srcH, (uint64_t)from->height);
    set(c, q->x, (uint64_t)(int64_t)to->x);
    set(c, q->y, (uint64_t)(int64_t)to->y);
    set(c, q->w, (uint64_t)to->width);
    set(c, q->h, (uint64_t)to->height);
    set(c, q->encoding, wide ? q->bt2020 : q->bt709);
    set(c, q->range, q->limited);
}

static BoxRect fine(const BoxRect *r) { return (BoxRect){ r->x << 16, r->y << 16, r->width << 16, r->height << 16 }; }

// How many parts of the lens can go out. The picture's size can change under a
// lens. One with a part that reaches outside the new picture stays off, since
// the kernel would refuse the change.
static int lenses_for(const Shown *n)
{
    if (!n->frame) return 0;
    for (int i = 0; i < n->lens; i++) {
        const BoxRect *f = &n->lensFrom[i];
        if ((int64_t)f->x + f->width > (int64_t)n->width << 16 || (int64_t)f->y + f->height > (int64_t)n->height << 16) return 0;
    }
    return n->lens;
}

// Sends all that was asked for, with this many parts of the lens.
static int send_next(BoxDisplay *d, int lens)
{
    const Shown *n = &d->next;
    Change c = { 0 };

    if (n->frame) {
        BoxRect whole = { 0, 0, (int32_t)n->width << 16, (int32_t)n->height << 16 };
        object(&c, d->layer[PICTURE]);
        layer_on(&c, &d->props[PICTURE], n->frame, d->pipe, &whole, &n->to, n->wide);
        set(&c, d->props[PICTURE].zpos, 1);
    } else layer_off(&c, d->layer[PICTURE], d->props[PICTURE].frame, d->props[PICTURE].pipe);
    // A layer that is off and stays off is left out, so that a picture without
    // a lens costs the kernel no look at fifteen of them.
    for (int i = 0; i < lens || i < d->now.lens; i++) {
        const Props *q = &d->props[LENS + i];
        if (i >= lens) { layer_off(&c, d->layer[LENS + i], q->frame, q->pipe); continue; }
        object(&c, d->layer[LENS + i]);
        layer_on(&c, q, n->frame, d->pipe, &n->lensFrom[i], &n->lensTo[i], n->wide);
        set(&c, q->zpos, (uint64_t)(2 + i));
    }
    if (d->layer[OVERLAY]) {
        if (n->canvas >= 0) {
            BoxRect part = fine(&n->part);
            object(&c, d->layer[OVERLAY]);
            layer_on(&c, &d->props[OVERLAY], d->canvas[n->canvas].frame, d->pipe, &part, &n->over, 0);
            set(&c, d->props[OVERLAY].zpos, (uint64_t)(2 + d->lenses));
        } else layer_off(&c, d->layer[OVERLAY], d->props[OVERLAY].frame, d->props[OVERLAY].pipe);
    }
    object(&c, d->output);
    set(&c, d->outputPipe, d->pipe); // no news, but it ties the event to the pipe with every layer off
    for (int i = 0; i < 4; i++) set(&c, d->marginProps[i], (uint64_t)n->margins[i]);
    int32_t fence = -1;
    int e = add_written(d, &c, &fence);
    if (e >= 0) e = apply(d, &c, DRM_MODE_ATOMIC_NONBLOCK | DRM_MODE_PAGE_FLIP_EVENT);
    if (e < 0) return e;
    keep_fence(d, fence);
    d->sent = d->next;
    d->sent.lens = lens;
    d->pending = 1;
    return 0;
}

// The kernel says that a change is on the display a moment before it frees what
// the layers from before held in the hardware's own memories (vc4_kms.c,
// vc4_atomic_commit_tail). A change that finds no room this soon after is sent
// again a little later.
#define FREED 5000

int32_t boxdisp_commit(BoxDisplay *d)
{
    if (!d->output) return -ENODEV;
    if (!d->changed) return 0;
    if (d->pending || (d->until && clock_now() < d->until)) return 2;
    d->until = 0;
    int all = lenses_for(&d->next), lens = all;
    // Every layer of a lens needs new room for a picture of another width, and
    // there is not enough beside what is on the display. The picture goes first
    // then, and the lens follows. The kernel of a Raspberry Pi 5 is never asked
    // for both, since it loses count of its handles when they run out here: it
    // frees one that the display still uses (vc4_plane.c, vc6_plane_allocate_upm
    // and vc4_plane_destroy_state).
    if (lens && d->now.lens && d->next.width != d->now.width) lens = 0;
    int e = send_next(d, lens);
    if (e == -ENOSPC) {
        if (clock_now() - d->reached < FREED) return 2;
        // The same for two lenses of the largest size.
        if (lens && d->now.lens) e = send_next(d, lens = 0);
    }
    if (e == -EBUSY) return 2; // the kernel is still at the change before
    if (e < 0) return e;
    d->changed = lens != all;
    return d->changed ? 3 : 1;
}

// A change cannot be replaced once it is sent. When one picture comes late, the
// next one therefore waits behind it, and so does every one after that: the
// display stays a whole refresh behind for good. This looks at how long each
// picture has waited. When 600 in a row could have gone out a refresh earlier
// with time in hand, the one that waits now is held until the next takes its
// place. That costs one picture and the queue is gone. When the pictures come
// unevenly some wait for a short time only, and the queue stays, which keeps
// the motion even.
//
// So many are needed because the pictures that come late are rare. The decoder
// of a Raspberry Pi 4 takes 19 ms for most pictures of a stream and up to 26 ms
// for the largest. A PC's clock and a display's differ by some millionths, so
// the pictures slide past the refresh over many minutes, and all that time only
// the largest miss it. With 60 in place of 600 the queue was gone again before
// the next of those came, and one slide cost some fifty pictures shown twice
// and as many left out.
#define WAITS 600
#define IN_HAND 2000

static void look_at_queue(BoxDisplay *d, int64_t shown)
{
    if (shown - d->now.since <= d->period + IN_HAND) { d->waits = 0; return; }
    if (++d->waits < WAITS || d->next.index < 0 || d->next.index == d->now.index) return;
    d->until = shown + d->period - IN_HAND;
    d->waits = 0;
}

int32_t boxdisp_next(BoxDisplay *d, BoxFlip *flip)
{
    char events[256];
    ssize_t n = read(d->fd, events, sizeof events);
    if (n < 0) return errno == EAGAIN || errno == EINTR ? 0 : -errno;
    int got = 0;
    for (ssize_t at = 0; at + (ssize_t)sizeof(struct drm_event) <= n;) {
        struct drm_event e;
        memcpy(&e, events + at, sizeof e);
        if (e.length < sizeof e || at + (ssize_t)e.length > n) break;
        if (e.type == DRM_EVENT_FLIP_COMPLETE && e.length >= sizeof(struct drm_event_vblank) && d->pending) {
            struct drm_event_vblank v;
            memcpy(&v, events + at, sizeof v);
            d->pending = 0;
            d->reached = clock_now();
            int32_t left = d->now.index;
            d->now = d->sent;
            if (d->now.index >= 0 && d->now.index != left) look_at_queue(d, (int64_t)v.tv_sec * 1000000 + v.tv_usec);
            if (left >= 0 && left != d->now.index && left != d->next.index) free_index(d, left);
            for (int i = 0; i < 4; i++)
                if (d->oldFrames[i] && d->oldFrames[i] != d->now.frame && d->oldFrames[i] != d->next.frame) {
                    close_frame(d->fd, d->oldFrames[i]);
                    d->oldFrames[i] = 0;
                }
            if (flip) *flip = (BoxFlip){ .micros = (int64_t)v.tv_sec * 1000000 + v.tv_usec, .stamp = d->now.stamp,
                                         .refresh = v.sequence };
            got = 1;
        }
        at += e.length;
    }
    return got;
}

int32_t boxdisp_freed(BoxDisplay *d)
{
    if (!d->freedCount) return -1;
    int32_t index = d->freed[0];
    memmove(d->freed, d->freed + 1, (size_t)--d->freedCount * sizeof d->freed[0]);
    return index;
}

void boxdisp_forget(BoxDisplay *d)
{
    d->freedCount = 0;
    for (int i = 0; i < MOST_PICTURES; i++) {
        uint32_t f = d->frames[i];
        d->frames[i] = 0;
        if (!f) continue;
        if (f != d->now.frame && !(d->pending && f == d->sent.frame) && f != d->next.frame) { close_frame(d->fd, f); continue; }
        int o = 0;
        while (o < 4 && d->oldFrames[o]) o++;
        if (o < 4) d->oldFrames[o] = f;
        else close_frame(d->fd, f);
    }
    d->now.index = d->sent.index = d->next.index = -1;
}

int32_t boxdisp_read(BoxDisplay *d, void *into, int32_t stride)
{
    if (!d->memoryOutput || !d->written.map || d->fence < 0) return -ENODATA;
    struct pollfd w = { .fd = d->fence, .events = POLLIN };
    int r = poll(&w, 1, 1000);
    if (r <= 0) return r < 0 ? -errno : -ETIMEDOUT;
    for (uint32_t y = 0; y < d->written.height; y++)
        memcpy((char *)into + (size_t)y * (size_t)stride, (char *)d->written.map + (size_t)y * d->written.stride,
               (size_t)d->written.width * 4);
    return 0;
}
