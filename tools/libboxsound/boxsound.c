// libboxsound.so: the box's decoder of AAC, M4A and WMA sound files. On
// Windows, PadForge decodes them through Media Foundation
// (SoundMacroService.cs 526-528). libsndfile, which decodes the box's other
// sounds (tools/box/model/shims/BoundaryAudio.cs), reads none of the
// three. This library is FFmpeg's readers and decoders for them, linked in by
// build-libboxsound.sh, behind the three calls that
// model/shims/BoundaryAudioFiles.cs makes, so no FFmpeg structure is copied
// into C#.
//
// The bytes come through the caller's two calls and no name comes with them,
// so the kind is known by content alone, as Media Foundation knows it. The
// build holds no protocol, so nothing in a file can make it open another file
// or an address. Whatever the file holds, each call ends: a block that does
// not decode is passed over, and the end of the bytes is the end of the sound.
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavutil/dict.h>
#include <libavutil/error.h>
#include <libavutil/log.h>
#include <libavutil/mathematics.h>
#include <libavutil/mem.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#define API __attribute__((visibility("default")))

// Reads up to size bytes at the place the caller keeps: the count, 0 at the
// end, less than 0 on a failure. Seek moves that place, counted from the
// sound's first byte: 0 or more on success.
typedef int32_t (*ReadCall)(void *user, uint8_t *into, int32_t size);
typedef int64_t (*SeekCall)(void *user, int64_t offset);

// What the sound is: its rate, its channels and the length the file names in
// samples of a channel, or 0 when it names none.
typedef struct BoxFormat {
    int32_t rate, channels;
    int64_t frames;
} BoxFormat;

typedef struct BoxSound {
    ReadCall read;
    SeekCall seek;
    void *user;
    int64_t size;
    AVIOContext *io;
    AVFormatContext *input;
    AVCodecContext *decoder;
    AVPacket *packet;
    AVFrame *frame; // the decoded block, read up to its sample `given`
    int stream, given, flushed, over;
    int rate, channels;
    const char *why; // what is wrong with the file, where FFmpeg has no word
} BoxSound;

static int read_call(void *opaque, uint8_t *into, int size)
{
    BoxSound *s = opaque;
    int32_t got = s->read(s->user, into, size);
    if (got < 0) return AVERROR(EIO);
    return got == 0 ? AVERROR_EOF : got;
}

// FFmpeg asks for the size and for places counted from the start alone
// (libavformat/aviobuf.c 249-350 at n7.1.6).
static int64_t seek_call(void *opaque, int64_t offset, int whence)
{
    BoxSound *s = opaque;
    whence &= ~AVSEEK_FORCE;
    if (whence == AVSEEK_SIZE) return s->size;
    if (whence != SEEK_SET || offset < 0) return AVERROR(EINVAL);
    return s->seek(s->user, offset) < 0 ? AVERROR(EIO) : offset;
}

// Decodes the sound's next block: 1 with samples in the frame, 0 at the end.
// A block that fails to decode is passed over, as the ffmpeg program does,
// and so is an encrypted one, which the MP4 reader marks (cenc_filter,
// libavformat/mov.c 8244-8312). The end of the file, or a cut in it, has the
// decoder give what it still holds. Each turn of the loop reads on in the
// file or ends it. PadForge reads a sound at the one format it asked for
// (SoundMacroService.cs 507-522 at b09a9a31c), so a file that changes its rate or channels
// ends there.
static int next_block(BoxSound *s)
{
    s->given = 0;
    while (!s->over) {
        int err = avcodec_receive_frame(s->decoder, s->frame);
        if (err >= 0 && s->frame->nb_samples > 0) {
            if (s->rate != 0 && (s->frame->sample_rate != s->rate || s->frame->ch_layout.nb_channels != s->channels)) break;
            return 1;
        }
        if (err == AVERROR_EOF || (err < 0 && s->flushed)) break;
        if (s->flushed) continue;
        if (av_read_frame(s->input, s->packet) < 0) {
            s->flushed = 1;
            avcodec_send_packet(s->decoder, NULL);
            continue;
        }
        if (s->packet->stream_index == s->stream && !av_packet_get_side_data(s->packet, AV_PKT_DATA_ENCRYPTION_INFO, NULL))
            avcodec_send_packet(s->decoder, s->packet);
        av_packet_unref(s->packet);
    }
    s->over = 1;
    av_frame_unref(s->frame);
    return 0;
}

// Media Foundation gives PadForge 16-bit samples, which stop at full scale
// and hold no NaN. A NaN from a damaged file would stay in the filters of
// PadForge's mirror for good.
static float bounded(float v)
{
    if (v > 1.0f) return 1.0f;
    if (v >= -1.0f) return v;
    return v < -1.0f ? -1.0f : 0.0f;
}

// Writes count of the frame's samples, from sample at on, with the channels
// side by side. 0 for a sample format none of the decoders gives.
static int copy_out(const AVFrame *f, int at, int count, int channels, float *into)
{
    for (int c = 0; c < channels; c++) {
        const uint8_t *plane = f->extended_data[av_sample_fmt_is_planar(f->format) ? c : 0];
        int step = av_sample_fmt_is_planar(f->format) ? 1 : channels;
        int first = av_sample_fmt_is_planar(f->format) ? at : at * channels + c;
        switch (av_get_packed_sample_fmt(f->format)) {
        case AV_SAMPLE_FMT_FLT:
            for (int i = 0; i < count; i++) into[i * channels + c] = bounded(((const float *)plane)[first + i * step]);
            break;
        case AV_SAMPLE_FMT_S16:
            for (int i = 0; i < count; i++) into[i * channels + c] = ((const int16_t *)plane)[first + i * step] / 32768.0f;
            break;
        case AV_SAMPLE_FMT_S32:
            for (int i = 0; i < count; i++) into[i * channels + c] = (float)(((const int32_t *)plane)[first + i * step] / 2147483648.0);
            break;
        default:
            return 0;
        }
    }
    return 1;
}

API void boxsound_close(BoxSound *s)
{
    if (!s) return;
    av_frame_free(&s->frame);
    av_packet_free(&s->packet);
    avcodec_free_context(&s->decoder);
    avformat_close_input(&s->input);
    if (s->io) av_freep(&s->io->buffer);
    avio_context_free(&s->io);
    av_free(s);
}

// Opens the first audio stream of a file, the one PadForge reads
// (NAudio's MediaFoundationReader.cs 144-145 at v2.2.1), and decodes its
// first block, which gives the rate and the channels: an HE-AAC file names
// half its rate. Less than 0 when there is no sound in it that decodes.
static int open_sound(BoxSound *s, BoxFormat *format)
{
    enum { Block = 32768 };
    uint8_t *buffer = av_malloc(Block);
    if (!buffer) return AVERROR(ENOMEM);
    s->io = avio_alloc_context(buffer, Block, 0, s, read_call, NULL, seek_call);
    if (!s->io) {
        av_free(buffer);
        return AVERROR(ENOMEM);
    }
    s->packet = av_packet_alloc();
    s->frame = av_frame_alloc();
    s->input = avformat_alloc_context();
    if (!s->packet || !s->frame || !s->input) return AVERROR(ENOMEM);
    s->input->pb = s->io;
    // Without the flag, closing a file that no reader knew would close the
    // bytes' reader as one of FFmpeg's own (libavformat/demux.c 384-393).
    s->input->flags |= AVFMT_FLAG_CUSTOM_IO;

    // A score below this one is a guess from a header or two
    // (adts_aac_probe, libavformat/aacdec.c 72-79). Media Foundation refuses
    // noise, and so does this.
    const AVInputFormat *kind = NULL;
    int err = av_probe_input_buffer2(s->io, &kind, NULL, NULL, 0, 0);
    if (err >= 0 && err < AVPROBE_SCORE_EXTENSION / 2) err = AVERROR_INVALIDDATA;
    if (err < 0) return err;
    err = avformat_open_input(&s->input, NULL, kind, NULL);
    if (err < 0) return err;

    s->stream = -1;
    for (unsigned i = 0; i < s->input->nb_streams; i++) {
        AVStream *st = s->input->streams[i];
        if (s->stream < 0 && st->codecpar->codec_type == AVMEDIA_TYPE_AUDIO) s->stream = (int)i;
        else st->discard = AVDISCARD_ALL;
    }
    if (s->stream < 0) {
        s->why = "no audio in it";
        return AVERROR_STREAM_NOT_FOUND;
    }
    AVStream *st = s->input->streams[s->stream];
    // Windows refuses a protected sound, and its blocks decode to noise. The
    // ASF reader gives one this tag (libavformat/asfdec_f.c 766-792), and the
    // MP4 reader keeps the name of its sample entry (mov_codec_id,
    // libavformat/mov.c).
    if (av_dict_get(s->input->metadata, "ASF_Protection_Type", NULL, 0) ||
        st->codecpar->codec_tag == MKTAG('d', 'r', 'm', 's') || st->codecpar->codec_tag == MKTAG('e', 'n', 'c', 'a')) {
        s->why = "it is protected";
        return AVERROR_INVALIDDATA;
    }
    const AVCodec *codec = avcodec_find_decoder(st->codecpar->codec_id);
    if (!codec) return AVERROR_DECODER_NOT_FOUND;
    s->decoder = avcodec_alloc_context3(codec);
    if (!s->decoder) return AVERROR(ENOMEM);
    err = avcodec_parameters_to_context(s->decoder, st->codecpar);
    if (err < 0) return err;
    s->decoder->pkt_timebase = st->time_base;
    s->decoder->thread_count = 1;
    err = avcodec_open2(s->decoder, codec, NULL);
    if (err < 0) return err;

    float first[64];
    if (!next_block(s) || s->frame->sample_rate < 1 || s->frame->ch_layout.nb_channels < 1) {
        s->why = "nothing in it decodes";
        return AVERROR_INVALIDDATA;
    }
    if (s->frame->ch_layout.nb_channels > 64 || !copy_out(s->frame, 0, 1, s->frame->ch_layout.nb_channels, first)) return AVERROR_PATCHWELCOME;
    s->rate = format->rate = s->frame->sample_rate;
    s->channels = format->channels = s->frame->ch_layout.nb_channels;
    format->frames = st->duration > 0 ? av_rescale_q(st->duration, st->time_base, (AVRational){1, s->rate}) : 0;
    return 0;
}

// The sound, or NULL with the reason in why.
API BoxSound *boxsound_open(ReadCall read, SeekCall seek, void *user, int64_t size, BoxFormat *format, char *why, int32_t why_size)
{
    av_log_set_level(AV_LOG_QUIET);
    // No block or table of a sound comes near this. A file that claims one
    // does not get the box's memory.
    av_max_alloc(64 << 20);
    const char *said = NULL;
    int err = AVERROR(ENOMEM);
    BoxSound *s = av_mallocz(sizeof *s);
    if (s) {
        s->read = read;
        s->seek = seek;
        s->user = user;
        s->size = size;
        err = open_sound(s, format);
        if (err >= 0) return s;
        said = s->why;
        boxsound_close(s);
    }
    if (said) snprintf(why, (size_t)why_size, "%s", said);
    else av_strerror(err, why, (size_t)why_size);
    return NULL;
}

// Writes up to frames samples of each channel, side by side as floats: the
// count, less than asked for only at the sound's end.
API int32_t boxsound_read(BoxSound *s, float *into, int32_t frames)
{
    int32_t done = 0;
    while (done < frames) {
        int here = s->over ? 0 : s->frame->nb_samples - s->given;
        if (here <= 0) {
            if (!next_block(s)) break;
            continue;
        }
        if (here > frames - done) here = frames - done;
        if (!copy_out(s->frame, s->given, here, s->channels, into + (size_t)done * s->channels)) break;
        s->given += here;
        done += here;
    }
    return done;
}
