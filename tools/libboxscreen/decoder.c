// The calls of the decoder, and the board's H.264 decoder through the kernel's
// interface for stateful decoders
// (Documentation/userspace-api/media/v4l/dev-decoder.rst). On a Raspberry Pi 4
// the kernel driver is bcm2835-codec and the device is /dev/video10. A
// Raspberry Pi 5 has none. The HEVC decoder is in hevc.c.
//
// Each access unit goes in whole. The driver marks every input buffer as the
// end of a picture, so the decoder starts on it at once
// (bcm2835-v4l2-codec.c, vb2_to_mmal_buffer).
#define _GNU_SOURCE // ppoll
#include "decoder.h"

#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>

#define MOST_BLOCKS 8160 // of 16 by 16 pixels in one picture

int dec_call(int fd, unsigned long request, void *argument)
{
    int r;
    do r = ioctl(fd, request, argument); while (r < 0 && errno == EINTR);
    return r < 0 ? -errno : r;
}

static void free_buffers(Buffer *b, int count)
{
    for (int i = 0; i < count; i++) {
        if (b[i].map) munmap(b[i].map, b[i].size);
        if (b[i].fd >= 0) close(b[i].fd);
        b[i] = (Buffer){ .fd = -1 };
    }
}

static int request_buffers(BoxDecoder *d, uint32_t type, uint32_t count)
{
    struct v4l2_requestbuffers r = { .count = count, .type = type, .memory = V4L2_MEMORY_MMAP };
    int e = dec_call(d->fd, VIDIOC_REQBUFS, &r);
    return e < 0 ? e : (int)r.count;
}

static int map_buffer(BoxDecoder *d, uint32_t type, int i, Buffer *b)
{
    struct v4l2_plane plane = { 0 };
    struct v4l2_buffer q = { .index = (uint32_t)i, .type = type, .memory = V4L2_MEMORY_MMAP,
                             .m.planes = &plane, .length = 1 };
    int e = dec_call(d->fd, VIDIOC_QUERYBUF, &q);
    if (e < 0) return e;
    int reach = type == V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE ? PROT_READ | PROT_WRITE : PROT_READ;
    void *map = mmap(NULL, plane.length, reach, MAP_SHARED, d->fd, plane.m.mem_offset);
    if (map == MAP_FAILED) return -errno;
    b->map = map;
    b->size = plane.length;
    return 0;
}

// The buffer of a picture as a DMABUF, which the display takes.
static int export_buffer(BoxDecoder *d, int i, Buffer *b)
{
    struct v4l2_exportbuffer x = { .type = V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, .index = (uint32_t)i,
                                   .flags = O_RDWR | O_CLOEXEC };
    int e = dec_call(d->fd, VIDIOC_EXPBUF, &x);
    if (e < 0) return e;
    b->fd = x.fd;
    return 0;
}

int dec_queue_output(BoxDecoder *d, int i)
{
    struct v4l2_plane plane = { 0 };
    struct v4l2_buffer q = { .index = (uint32_t)i, .type = V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE,
                             .memory = V4L2_MEMORY_MMAP, .m.planes = &plane, .length = 1 };
    return dec_call(d->fd, VIDIOC_QBUF, &q);
}

int dec_stream(BoxDecoder *d, uint32_t type, int on)
{
    int t = (int)type;
    return dec_call(d->fd, on ? VIDIOC_STREAMON : VIDIOC_STREAMOFF, &t);
}

// `count` buffers for the stream, in the form it comes in, or as many as the
// kernel gives.
int dec_open_input(BoxDecoder *d, uint32_t format, int32_t width, int32_t height, int count)
{
    struct v4l2_format f = { .type = V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE };
    f.fmt.pix_mp.pixelformat = format;
    f.fmt.pix_mp.width = (uint32_t)width;
    f.fmt.pix_mp.height = (uint32_t)height;
    f.fmt.pix_mp.num_planes = 1;
    f.fmt.pix_mp.plane_fmt[0].sizeimage = IN_BYTES;
    int e = dec_call(d->fd, VIDIOC_S_FMT, &f);
    if (e < 0) return e;
    if (f.fmt.pix_mp.pixelformat != format) return -ENOTSUP;

    e = request_buffers(d, V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE, (uint32_t)count);
    if (e < 0) return e;
    d->inCount = e > count ? count : e;
    for (int i = 0; i < d->inCount; i++) {
        e = map_buffer(d, V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE, i, &d->in[i]);
        if (e < 0) return e;
        d->inFree |= 1 << i;
    }
    return 0;
}

// Takes back the buffers that the decoder has read.
int dec_take_inputs(BoxDecoder *d)
{
    for (;;) {
        struct v4l2_plane plane = { 0 };
        struct v4l2_buffer q = { .type = V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE, .memory = V4L2_MEMORY_MMAP,
                                 .m.planes = &plane, .length = 1 };
        int e = dec_call(d->fd, VIDIOC_DQBUF, &q);
        if (e == -EAGAIN) return 0;
        if (e < 0) return e;
        d->inFree |= 1 << q.index;
    }
}

// `count` buffers for pictures, or as many as the kernel gives.
int dec_make_outputs(BoxDecoder *d, int count)
{
    count = request_buffers(d, V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, (uint32_t)(count > OUT_BUFFERS ? OUT_BUFFERS : count));
    if (count < 0) return count;
    d->outCount = count > OUT_BUFFERS ? OUT_BUFFERS : count;
    for (int i = 0; i < d->outCount; i++) {
        int e = export_buffer(d, i, &d->out[i]);
        if (e < 0) return e;
    }
    return 0;
}

void dec_drop_outputs(BoxDecoder *d)
{
    if (d->outOn) dec_stream(d, V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, 0);
    d->outOn = 0;
    free_buffers(d->out, d->outCount);
    if (d->outCount) request_buffers(d, V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, 0);
    d->outCount = 0;
    d->outHeld = 0;
}

// ----- H.264 -----------------------------------------------------------------

// Makes the buffers for the pictures as the decoder has the stream now.
static int make_pictures(BoxDecoder *d)
{
    struct v4l2_format f = { .type = V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE };
    int e = dec_call(d->fd, VIDIOC_G_FMT, &f);
    if (e < 0) return e;
    f.fmt.pix_mp.pixelformat = d->layout == BOX_COLUMNS ? V4L2_PIX_FMT_NV12_COL128 : V4L2_PIX_FMT_NV12;
    f.fmt.pix_mp.num_planes = 1;
    f.fmt.pix_mp.plane_fmt[0].bytesperline = 0;
    f.fmt.pix_mp.plane_fmt[0].sizeimage = 0;
    e = dec_call(d->fd, VIDIOC_S_FMT, &f);
    if (e < 0) return e;
    d->layout = f.fmt.pix_mp.pixelformat == V4L2_PIX_FMT_NV12_COL128 ? BOX_COLUMNS : BOX_LINEAR;
    if (d->layout == BOX_LINEAR && f.fmt.pix_mp.pixelformat != V4L2_PIX_FMT_NV12) return -EPROTONOSUPPORT;
    // The driver takes pictures of up to 1920x1920, but the hardware stops after
    // 8,160 blocks and leaves the rest of the buffer as it was.
    if (((f.fmt.pix_mp.width + 15) / 16) * ((f.fmt.pix_mp.height + 15) / 16) > MOST_BLOCKS) return -EFBIG;
    d->stride = f.fmt.pix_mp.plane_fmt[0].bytesperline;
    d->rows = f.fmt.pix_mp.height;
    // The driver rounds the rows of a column up to a multiple of 32 in what it
    // answers (vidioc_try_fmt). The decoder leaves no room between brightness,
    // color and the next column, so at 720 rows a column has 1080 and not 1088.
    if (d->layout == BOX_COLUMNS) d->stride = d->rows * 3 / 2;

    // The buffer is a multiple of 16 rows. The selection says how much of it
    // is the picture.
    struct v4l2_selection s = { .type = V4L2_BUF_TYPE_VIDEO_CAPTURE, .target = V4L2_SEL_TGT_COMPOSE };
    d->width = f.fmt.pix_mp.width;
    d->height = f.fmt.pix_mp.height;
    if (dec_call(d->fd, VIDIOC_G_SELECTION, &s) >= 0 && s.r.width && s.r.height) {
        if (s.r.width < d->width) d->width = s.r.width;
        if (s.r.height < d->height) d->height = s.r.height;
    }

    struct v4l2_control least = { .id = V4L2_CID_MIN_BUFFERS_FOR_CAPTURE };
    int count = dec_call(d->fd, VIDIOC_G_CTRL, &least) >= 0 && least.value > 0 ? least.value : 1;
    e = dec_make_outputs(d, count + d->wanted);
    if (e < 0) return e;
    for (int i = 0; i < d->outCount; i++) {
        e = dec_queue_output(d, i);
        if (e < 0) return e;
    }
    e = dec_stream(d, V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, 1);
    if (e < 0) return e;
    d->outOn = 1;
    return 0;
}

static int h264_open(BoxDecoder *d, int32_t width, int32_t height)
{
    struct v4l2_event_subscription s = { .type = V4L2_EVENT_SOURCE_CHANGE };
    int e = dec_call(d->fd, VIDIOC_SUBSCRIBE_EVENT, &s);
    if (e < 0) return e;
    e = dec_open_input(d, V4L2_PIX_FMT_H264, width, height, IN_BUFFERS);
    if (e < 0) return e;
    e = make_pictures(d);
    if (e < 0) return e;
    return dec_stream(d, V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE, 1);
}

static int h264_feed(BoxDecoder *d, const uint8_t *unit, size_t size, int64_t stamp)
{
    int e = dec_take_inputs(d);
    if (e < 0) return e;
    if (!d->inFree) return 0;
    int i = __builtin_ctz((unsigned)d->inFree);
    if (size > d->in[i].size) return -EMSGSIZE;
    memcpy(d->in[i].map, unit, size);
    // The driver keeps the time in microseconds and hands it back with the
    // picture, so a stamp is any number that counts up.
    struct v4l2_plane plane = { .bytesused = (uint32_t)size };
    struct v4l2_buffer q = { .index = (uint32_t)i, .type = V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE,
                             .memory = V4L2_MEMORY_MMAP, .field = V4L2_FIELD_NONE, .m.planes = &plane, .length = 1,
                             .timestamp = { .tv_sec = stamp / 1000000, .tv_usec = stamp % 1000000 } };
    e = dec_call(d->fd, VIDIOC_QBUF, &q);
    if (e < 0) return e;
    d->inFree &= ~(1 << i);
    return 1;
}

static int h264_next(BoxDecoder *d, BoxPicture *p)
{
    struct v4l2_plane plane = { 0 };
    struct v4l2_buffer q = { .type = V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, .memory = V4L2_MEMORY_MMAP,
                             .m.planes = &plane, .length = 1 };
    int e = dec_call(d->fd, VIDIOC_DQBUF, &q);
    if (e >= 0) {
        d->outHeld |= 1u << q.index;
        *p = (BoxPicture){
            .index = (int32_t)q.index, .fd = d->out[q.index].fd, .width = d->width, .height = d->height,
            .stride = d->stride, .rows = d->rows, .layout = d->layout,
            .flags = (q.flags & V4L2_BUF_FLAG_ERROR ? BOX_DAMAGED : 0) | (q.flags & V4L2_BUF_FLAG_KEYFRAME ? BOX_KEY : 0),
            .stamp = (int64_t)q.timestamp.tv_sec * 1000000 + q.timestamp.tv_usec,
        };
        return 1;
    }
    if (e != -EAGAIN && e != -EPIPE) return e;

    // No picture can be taken now. The event of a new size tells whether that is
    // why. The driver answers EPIPE then even when pictures of the old size are
    // still there, and those are dropped.
    int changed = 0;
    struct v4l2_event ev;
    while (memset(&ev, 0, sizeof ev), dec_call(d->fd, VIDIOC_DQEVENT, &ev) >= 0)
        if (ev.type == V4L2_EVENT_SOURCE_CHANGE && (ev.u.src_change.changes & V4L2_EVENT_SRC_CH_RESOLUTION))
            changed = 1;
    if (!changed) return e == -EPIPE ? -EPIPE : 0;
    dec_drop_outputs(d);
    e = make_pictures(d);
    return e < 0 ? e : 2;
}

// ----- the calls -------------------------------------------------------------

BoxDecoder *boxdec_open(const char *device, int32_t codec, int32_t width, int32_t height, int32_t layout,
                        int32_t pictures, int32_t *error)
{
    int e = -ENOMEM;
    BoxDecoder *d = calloc(1, sizeof *d);
    if (!d) goto failed;
    d->fd = -1;
    for (int i = 0; i < IN_BUFFERS; i++) d->in[i].fd = -1;
    for (int i = 0; i < OUT_BUFFERS; i++) d->out[i].fd = -1;
    d->layout = layout;
    d->wanted = pictures < 1 ? 1 : pictures;
    d->fd = open(device, O_RDWR | O_NONBLOCK | O_CLOEXEC);
    if (d->fd < 0) { e = -errno; goto failed; }

    struct v4l2_capability c;
    e = dec_call(d->fd, VIDIOC_QUERYCAP, &c);
    if (e < 0) goto failed;
    e = -ENOTSUP;
    uint32_t caps = c.capabilities & V4L2_CAP_DEVICE_CAPS ? c.device_caps : c.capabilities;
    if (!(caps & V4L2_CAP_VIDEO_M2M_MPLANE) || !(caps & V4L2_CAP_STREAMING)) goto failed;

    e = codec == BOX_HEVC ? hevc_open(d, width, height) : h264_open(d, width, height);
    if (e < 0) goto failed;
    if (error) *error = 0;
    return d;

failed:
    if (error) *error = e;
    boxdec_close(d);
    return NULL;
}

int32_t boxdec_fd(BoxDecoder *d) { return d->hevc ? hevc_fd(d) : d->fd; }

int32_t boxdec_feed(BoxDecoder *d, const void *unit, int32_t size, int64_t stamp)
{
    if (size <= 0) return -EINVAL;
    return d->hevc ? hevc_feed(d, unit, (size_t)size, stamp) : h264_feed(d, unit, (size_t)size, stamp);
}

int32_t boxdec_next(BoxDecoder *d, BoxPicture *p) { return d->hevc ? hevc_next(d, p) : h264_next(d, p); }

int32_t boxdec_release(BoxDecoder *d, int32_t index)
{
    if (index < 0 || index >= d->outCount || !(d->outHeld & (1u << index))) return -EINVAL;
    d->outHeld &= ~(1u << index);
    return d->hevc ? 0 : dec_queue_output(d, index);
}

int32_t boxdec_light(BoxDecoder *d, int32_t index, BoxLight *light)
{
    *light = (BoxLight){ 0 };
    return d->hevc ? hevc_light(d, index, light) : 0;
}

const uint8_t *boxdec_pixels(BoxDecoder *d, int32_t index, int64_t *size)
{
    if (index < 0 || index >= d->outCount) return NULL;
    if (!d->out[index].map && map_buffer(d, V4L2_BUF_TYPE_VIDEO_CAPTURE_MPLANE, index, &d->out[index]) < 0) return NULL;
    if (size) *size = (int64_t)d->out[index].size;
    return d->out[index].map;
}

void boxdec_close(BoxDecoder *d)
{
    if (!d) return;
    if (d->fd >= 0) {
        if (d->hevc) hevc_finish(d);
        dec_stream(d, V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE, 0);
        dec_drop_outputs(d);
        free_buffers(d->in, IN_BUFFERS);
        request_buffers(d, V4L2_BUF_TYPE_VIDEO_OUTPUT_MPLANE, 0);
        close(d->fd);
    }
    hevc_close(d);
    free(d);
}

int32_t boxscreen_wait(const int32_t *fds, int32_t count, int64_t micros)
{
    struct pollfd p[8];
    if (count < 0 || count > 8) return -EINVAL;
    for (int i = 0; i < count; i++) p[i] = (struct pollfd){ .fd = fds[i], .events = POLLIN | POLLPRI };
    struct timespec t = { .tv_sec = micros / 1000000, .tv_nsec = (micros % 1000000) * 1000 };
    int r = ppoll(p, (nfds_t)count, micros < 0 ? NULL : &t, NULL);
    if (r < 0) return errno == EINTR ? 0 : -errno;
    int ready = 0;
    for (int i = 0; i < count; i++)
        if (p[i].revents) ready |= 1 << i;
    return ready;
}
