// What the two decoders behind boxscreen.h share: decoder.c has the calls and
// the H.264 one, hevc.c the HEVC one.
#ifndef DECODER_H
#define DECODER_H

#include "boxscreen.h"

#include <linux/videodev2.h>
#include <stddef.h>

#ifndef V4L2_PIX_FMT_NV12_COL128 // only the Raspberry Pi's kernel names it
#define V4L2_PIX_FMT_NV12_COL128 v4l2_fourcc('N', 'C', '1', '2')
#endif

#ifndef V4L2_PIX_FMT_NV12_10_COL128
#define V4L2_PIX_FMT_NV12_10_COL128 v4l2_fourcc('N', 'C', '3', '0')
#endif

#define IN_BUFFERS 4
#define OUT_BUFFERS 32 // VIDEO_MAX_FRAME, the most the kernel gives

// An access unit may be this large. The link takes larger ones, but a PC is
// asked for 80 Mbit/s at most, and a key frame of 3840x2160 has about a tenth of
// this then. A larger one is refused like one that is broken.
#define IN_BYTES (4 << 20)

typedef struct Buffer {
    void *map;
    size_t size;
    int fd;
} Buffer;

typedef struct Hevc Hevc;

struct BoxDecoder {
    int fd;
    int layout, wanted;        // what the caller asked for
    Buffer in[IN_BUFFERS];
    int inCount, inFree;       // inFree has a bit for each buffer the program holds
    Buffer out[OUT_BUFFERS];
    int outCount, outOn;
    uint32_t outHeld;          // a bit for each buffer the caller has
    uint32_t width, height, stride, rows;
    Hevc *hevc;                // null: it is the H.264 one
};

int dec_call(int fd, unsigned long request, void *argument);
int dec_open_input(BoxDecoder *d, uint32_t format, int32_t width, int32_t height, int count);
int dec_take_inputs(BoxDecoder *d);
int dec_make_outputs(BoxDecoder *d, int count);
int dec_queue_output(BoxDecoder *d, int i);
void dec_drop_outputs(BoxDecoder *d);
int dec_stream(BoxDecoder *d, uint32_t type, int on);

int hevc_open(BoxDecoder *d, int32_t width, int32_t height);
int hevc_fd(BoxDecoder *d);
int hevc_feed(BoxDecoder *d, const uint8_t *unit, size_t size, int64_t stamp);
int hevc_next(BoxDecoder *d, BoxPicture *picture);
int hevc_light(BoxDecoder *d, int index, BoxLight *light);
void hevc_finish(BoxDecoder *d);
void hevc_close(BoxDecoder *d);

#endif
