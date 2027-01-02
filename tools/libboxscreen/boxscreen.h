// libboxscreen.so: what the box needs to show a picture stream on its own
// display. Two parts that know nothing of each other: the board's decoders for
// H.264 and HEVC (decoder.c, hevc.c) and its display hardware (display.c). The
// program calls them from one thread and waits for both with boxscreen_wait.
//
// Every call returns 0 or more on success and a negative errno value on a
// failure, unless its comment says otherwise. No call waits for the hardware
// longer than the time its comment names.
#ifndef BOXSCREEN_H
#define BOXSCREEN_H

#include <stdint.h>

#define BOXAPI __attribute__((visibility("default")))

// ----- the decoder ---------------------------------------------------------

typedef struct BoxDecoder BoxDecoder;

enum { BOX_H264 = 1, BOX_HEVC = 2 };

// How the pixels of a picture lie in its buffer. Both are NV12: a plane of
// brightness, and a plane of color at half the width and height. With
// BOX_TEN_BITS each 32 bits hold three values of 10 bits, the first one lowest,
// so that a column is 96 pixels wide and not 128. Only HEVC has those.
enum {
    BOX_LINEAR = 1, // rows of `stride` bytes, the color plane behind `rows` of them
    BOX_COLUMNS = 2, // columns of 128 bytes, `stride` rows of brightness and color in each
};

// A decoded picture. It stays as it is until boxdec_release gives its buffer
// back. `width` and `height` are the part that is the picture.
typedef struct BoxPicture {
    int32_t index;   // the buffer, for boxdec_release
    int32_t fd;      // the buffer as a DMABUF, which stays the decoder's
    uint32_t width, height;
    uint32_t stride, rows;
    int32_t layout;
    int32_t flags;   // BOX_DAMAGED, BOX_KEY, BOX_TEN_BITS, BOX_HDR
    int64_t stamp;   // the stamp of the access unit it came from
} BoxPicture;

// BOX_HDR: the brightness goes by SMPTE ST 2084, up to 10,000 cd/m2, and the
// colors by BT.2020.
enum { BOX_DAMAGED = 1, BOX_KEY = 2, BOX_TEN_BITS = 4, BOX_HDR = 8 };

// What an HDR stream says of the display that its pictures were made for and of
// the light in them, in the units of ITU-T H.265 (D.3.28, D.3.35): places in the
// color chart of CIE 1931 in steps of 0.00002, the display's light in steps of
// 0.0001 cd/m2, and the light of the brightest pixel and of the brightest picture
// in cd/m2. 0 where the stream says nothing.
typedef struct BoxLight {
    uint16_t redX, redY, greenX, greenY, blueX, blueY, whiteX, whiteY;
    uint32_t most, least;
    uint16_t pixel, picture;
} BoxLight;

// Opens the decoder at `device` for BOX_H264 or BOX_HEVC and for pictures of
// the given size. A stream of another size is taken as well, after boxdec_next
// has said so. The most is 8,160 blocks of 16 by 16 pixels in H.264, which is
// 1920x1088, and 4096 pixels each way in HEVC. A larger stream is answered with
// -EFBIG. `layout` is the one the display is to get. HEVC comes in columns
// whatever it says. `pictures` is how many of them the caller may hold at once.
// On a failure it returns null and leaves the reason in `error`.
BOXAPI BoxDecoder *boxdec_open(const char *device, int32_t codec, int32_t width, int32_t height, int32_t layout,
                               int32_t pictures, int32_t *error);

// What boxscreen_wait waits on: readable when a picture is ready. It is below 0
// while an HEVC decoder has nothing to do, so ask before each wait.
BOXAPI int32_t boxdec_fd(BoxDecoder *d);

// Hands one whole access unit in Annex B form to the decoder. 1: taken. 0: there
// is no room now, so call again after the next boxdec_next. -EMSGSIZE: the unit
// is larger than an input buffer and was left out. Any other failure of this
// call or the next one is the end of the decoder: close it, open another and
// begin with a key picture.
BOXAPI int32_t boxdec_feed(BoxDecoder *d, const void *unit, int32_t size, int64_t stamp);

// Takes the next picture without waiting. 1: a picture. 0: none is ready.
// 2: the stream changed its size, every buffer was made anew, and no picture
// taken before may be released any more (boxdisp_forget tells the display).
// The HEVC decoder ends with -EIO when its driver failed at more than ten
// pictures in a row, or made two in the wrong order.
BOXAPI int32_t boxdec_next(BoxDecoder *d, BoxPicture *picture);

BOXAPI int32_t boxdec_release(BoxDecoder *d, int32_t index);

// What the stream said of the light of the picture in this buffer.
BOXAPI int32_t boxdec_light(BoxDecoder *d, int32_t index, BoxLight *light);

// The pixels of a buffer as the program can read them, for tests. The memory is
// slow to read. Null on a failure.
BOXAPI const uint8_t *boxdec_pixels(BoxDecoder *d, int32_t index, int64_t *size);

// The HEVC decoder finishes the pictures it has before it closes. Most take some
// milliseconds, and one with very much data takes a second. After three seconds
// without one it leaves the rest to the kernel.
BOXAPI void boxdec_close(BoxDecoder *d);

// ----- the display ---------------------------------------------------------

typedef struct BoxDisplay BoxDisplay;

typedef struct BoxRect {
    int32_t x, y, width, height;
} BoxRect;

// A socket for a display. `type` and `number` name it as the kernel does: type
// 11 with number 1 is HDMI-A-1. Type 18 is no socket. It writes what a display
// would show into memory, which tests use on a board without one.
typedef struct BoxOutput {
    int32_t id;
    int32_t type, number;
    int32_t connected;
    int32_t modes;
    int32_t millimetersWide, millimetersHigh; // 0 when the display names none
} BoxOutput;

typedef struct BoxMode {
    int32_t width, height;
    int32_t milliHertz;
    int32_t flags;
} BoxMode;

enum { BOX_MODE_PREFERRED = 1, BOX_MODE_INTERLACED = 2 };
enum { BOX_OUTPUT_HDMI = 11, BOX_OUTPUT_MEMORY = 18 };

// What reached the display, and when: microseconds of CLOCK_MONOTONIC at the
// start of the refresh that shows it. `stamp` is the picture's, or -1 without
// one.
typedef struct BoxFlip {
    int64_t micros;
    int64_t stamp;
    uint32_t refresh; // counts the refreshes of the display
} BoxFlip;

// Opens the display hardware. A null `card` takes the first one that has a
// socket and shows the decoder's pictures. -EACCES or -EBUSY means that another
// program shows something.
BOXAPI BoxDisplay *boxdisp_open(const char *card, int32_t *error);
BOXAPI void boxdisp_close(BoxDisplay *d);

// Readable when a change has reached the display.
BOXAPI int32_t boxdisp_fd(BoxDisplay *d);

// The sockets, up to `most` of them. With `ask` the kernel reads the display's
// own description again, which can take a tenth of a second. Without it the
// answer is what the kernel knows, at once.
BOXAPI int32_t boxdisp_outputs(BoxDisplay *d, BoxOutput *list, int32_t most, int32_t ask);
BOXAPI int32_t boxdisp_modes(BoxDisplay *d, int32_t output, BoxMode *list, int32_t most);

// The display's description of itself (EDID): its size in bytes, or 0 without.
BOXAPI int32_t boxdisp_edid(BoxDisplay *d, int32_t output, uint8_t *into, int32_t most);

// Turns a socket on with mode `mode` of its list, all black and with no margins,
// or turns it off. Both wait for the hardware, a few tenths of a second at most.
BOXAPI int32_t boxdisp_start(BoxDisplay *d, int32_t output, int32_t mode);
BOXAPI int32_t boxdisp_stop(BoxDisplay *d);

// Turns the signal to the display to HDR, for pictures with BOX_HDR and this
// light, or back with null. It waits for the hardware, a few tenths of a second
// at most, and the display is dark until it has found the new signal. Nothing is
// shown then until the next change, which brings back all that was asked for but
// the drawing: that was made for the other signal. Another light for the same
// signal leaves everything on, and the same light does nothing. -ENOTSUP: the
// socket has no HDR. Whether the display has it stands in its description.
BOXAPI int32_t boxdisp_hdr(BoxDisplay *d, const BoxLight *light);

// The same colors for a drawing over an HDR picture. Both are as in a canvas, and
// may be the same memory. White gets 203 cd/m2, the light that ITU-R BT.2408 has
// for white graphics.
BOXAPI void boxdisp_bright(uint32_t *into, const uint32_t *from, int32_t count);

// Each of the next calls says what the display is to show. Nothing changes
// until boxdisp_commit sends it, and then all of it changes at one refresh.

// How far the picture stays away from the edges, for a TV that cuts them off.
// The hardware shrinks everything into what is left.
BOXAPI int32_t boxdisp_margins(BoxDisplay *d, int32_t left, int32_t top, int32_t right, int32_t bottom);

// The picture and the place it fills, or null for none. The buffer is the
// display's until boxdisp_freed gives it back.
BOXAPI int32_t boxdisp_picture(BoxDisplay *d, const BoxPicture *picture, const BoxRect *to);

// Another place for the same picture, which the next ones get from their own
// call. A place may reach beyond the display, and the hardware shows what of the
// picture lies on it. That is how all of it is shown larger.
BOXAPI int32_t boxdisp_place(BoxDisplay *d, const BoxRect *to);

// Parts of the same picture, shown larger over it, the later ones on top. With a
// `count` of 0 there is none. `from` is in 1/65536 of a pixel of the picture. All
// of them stay off while one reaches outside the picture. A Raspberry Pi 4
// takes no part of less than two whole pixels either way, and has room for about
// 15,000 pixels of width in all, the picture's own and those of the change before
// included (vc4_plane.c, vc4_plane_setup_clipping_and_scaling and
// vc4_lbm_size). A Raspberry Pi 5 has room for 16,384, and a drawing that is
// scaled takes twice its width of that.
BOXAPI int32_t boxdisp_lens(BoxDisplay *d, const BoxRect *from, const BoxRect *to, int32_t count);

// How many parts boxdisp_lens takes at once on the socket that is on: 15 on a
// Raspberry Pi 4 and 13 on a Raspberry Pi 5.
BOXAPI int32_t boxdisp_lenses(BoxDisplay *d);

// A canvas to draw into: 32 bits a pixel, blue first, with the color multiplied
// by the opacity. The answer is its number, 0 to 2, since three take turns, and
// a new one is empty. -EBUSY: all are in use until the next change has reached
// the display. The memory is slow to read, so draw elsewhere and copy.
BOXAPI int32_t boxdisp_canvas(BoxDisplay *d, int32_t width, int32_t height, void **pixels, int32_t *stride);

// Shows a part of the canvas that boxdisp_canvas gave last over the picture,
// scaled to the place it is to fill, or null for none.
BOXAPI int32_t boxdisp_overlay(BoxDisplay *d, const BoxRect *part, const BoxRect *to);

// Sends what changed. 0: nothing changed. 1: sent. 2: it waits, since the last
// change has not reached the display yet, or a picture is held for a moment to
// make up for a queue. 3: the lens is left out, since the hardware has no room
// for it beside the one on the display. Send it with the next picture, or after
// a refresh and a half when none comes. On its own it would take the refresh
// that the next picture needs. Call this after every wait, and while it answers
// 2 at least once in a few refreshes.
BOXAPI int32_t boxdisp_commit(BoxDisplay *d);

// 1: a change reached the display. 0: none since the last call.
BOXAPI int32_t boxdisp_next(BoxDisplay *d, BoxFlip *flip);

// A picture's index that the display no longer needs, or -1. A picture that
// was replaced before it was ever shown comes back here too.
BOXAPI int32_t boxdisp_freed(BoxDisplay *d);

// The decoder made its buffers anew, or it is a new one. The last picture stays
// on the display, and no index from before comes back.
BOXAPI void boxdisp_forget(BoxDisplay *d);

// For the socket that writes into memory: what the last change showed, 32 bits
// a pixel, blue first. It waits up to a second for it.
BOXAPI int32_t boxdisp_read(BoxDisplay *d, void *into, int32_t stride);

// ----- waiting -------------------------------------------------------------

// Waits until one of the descriptors can be read or `micros` have passed. The
// answer has bit i set for fds[i]. A descriptor below 0 is passed over.
BOXAPI int32_t boxscreen_wait(const int32_t *fds, int32_t count, int64_t micros);

#endif
