// AAC, M4A and WMA sounds, at the box's edge. Media Foundation decodes them
// for PadForge on Windows (SoundMacroService.cs 503-506), and libsndfile,
// which reads the box's other sounds (BoundaryAudio.cs), knows none of the
// three. The box's own libboxsound.so decodes them: FFmpeg's readers and
// decoders for these kinds behind three calls (tools/libboxsound). payload.sh
// puts it beside the program, where .NET looks for the library a DllImport
// names, as it puts libvosk.so there.
//
// How it compares with Windows, by the same files decoded through NAudio
// 2.2.1 on Windows 11:
// - Content decides and the name does not count, there and here. A file of
//   one kind under another's name, or under no extension, plays.
// - A file cut short plays up to the cut, and one whose index went with the
//   cut (an M4A with its moov atom last) is refused, as is one with no audio
//   and a protected one.
// - Windows plays an M4A's encoder delay, about 20 to 50 ms of silence before
//   the sound. The box starts where the file says the sound does.
// - Windows reads an HE-AAC file of its own at half rate and without its
//   upper band, and in full from a package. The box reads both in full.
// - Windows plays a package's mono M4A of 22050 Hz at four times its speed,
//   the fault NAudio works around for a file alone (MediaFoundationReader.cs
//   155-157). The box plays it as it is.
// - Where the rate or the channels change inside an AAC file, Windows reads
//   on and the box ends the sound.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace NAudio.Wave
{
    /// <summary>One AAC, M4A or WMA sound, open for reading from a stream that
    /// the caller closes after it.</summary>
    internal sealed class BoxSoundFile : IDisposable
    {
        private readonly Stream _stream;
        private readonly long _start;
        // The library calls these until boxsound_close, so the object holds
        // them.
        private readonly ReadCall _readCall;
        private readonly SeekCall _seekCall;
        private IntPtr _sound;

        internal int SampleRate { get; }
        internal int Channels { get; }

        /// <summary>The length the file gives in samples of a channel, or 0
        /// when it gives none, as NAudio's reader has it
        /// (MediaFoundationReader.cs 190-194).</summary>
        internal long Frames { get; }

        /// <summary>Throws for a file with no sound in it that decodes, as
        /// Media Foundation does. refused is what libsndfile said when it was
        /// asked first.</summary>
        internal BoxSoundFile(Stream stream, string refused)
        {
            _stream = stream;
            _readCall = ReadInto;
            _seekCall = SeekTo;
            Knows(stream, out _start);
            stream.Position = _start;
            var why = new byte[160];
            _sound = boxsound_open(_readCall, _seekCall, IntPtr.Zero, stream.Length - _start, out Format format, why, why.Length);
            GC.KeepAlive(this);
            if (_sound == IntPtr.Zero)
                throw new InvalidDataException((refused == null ? "" : "libsndfile could not read the sound: " + refused + " ")
                    + "libboxsound could not read the sound: " + Encoding.UTF8.GetString(why, 0, Math.Max(0, Array.IndexOf(why, (byte)0))));
            SampleRate = format.Rate;
            Channels = format.Channels;
            Frames = format.Frames;
        }

        /// <summary>True when the first bytes are one of the three kinds: ASF's
        /// header (WMA), an MP4 file type box (M4A) or an ADTS header (AAC),
        /// which may follow an ID3 tag. Asked before libsndfile, which would
        /// hand a file of any content named .mp3 to its MP3 decoder
        /// (format_from_extension, sndfile.c 2755-2761 at 1.2.2). start is
        /// where the sound begins. The stream may be left anywhere.</summary>
        internal static bool Knows(Stream stream, out long start)
        {
            start = 0;
            Span<byte> head = stackalloc byte[16];
            while (true)
            {
                stream.Position = start;
                int got = stream.ReadAtLeast(head, head.Length, false);
                if (got < head.Length) { start = 0; return false; }
                if (head[..3].SequenceEqual("ID3"u8) && ((head[6] | head[7] | head[8] | head[9]) & 0x80) == 0)
                {
                    // The size leaves out the header and a footer of 10 bytes
                    // each (ff_id3v2_tag_len, libavformat/id3v2.c 158-168 at
                    // FFmpeg n7.1.6).
                    start += 10 + (head[6] << 21 | head[7] << 14 | head[8] << 7 | head[9]) + ((head[5] & 0x10) != 0 ? 10 : 0);
                    continue;
                }
                // An ADTS header's 12 sync bits and the layer, which MP3 never
                // has as 0 (adts_aac_probe, libavformat/aacdec.c 50-51).
                if (head[0] == 0xFF && (head[1] & 0xF6) == 0xF0) return true;
                bool known = start == 0 && (head.SequenceEqual(AsfHeader) || head[4..8].SequenceEqual("ftyp"u8));
                start = 0;
                return known;
            }
        }

        /// <summary>The first 16 bytes of an ASF file (ff_asf_header,
        /// libavformat/asf_tags.c 23-25).</summary>
        private static ReadOnlySpan<byte> AsfHeader =>
            [0x30, 0x26, 0xB2, 0x75, 0x8E, 0x66, 0xCF, 0x11, 0xA6, 0xD9, 0x00, 0xAA, 0x00, 0x62, 0xCE, 0x6C];

        /// <summary>Reads up to frames samples of each channel, side by side:
        /// the count, 0 at the sound's end.</summary>
        internal int Read(float[] into, int frames)
        {
            if (_sound == IntPtr.Zero) return 0;
            int got = boxsound_read(_sound, into, Math.Min(frames, into.Length / Channels));
            GC.KeepAlive(this);
            return got;
        }

        public void Dispose()
        {
            if (_sound == IntPtr.Zero) return;
            boxsound_close(_sound);
            _sound = IntPtr.Zero;
        }

        // Neither call may throw into native code.
        private unsafe int ReadInto(IntPtr user, IntPtr into, int size)
        {
            try { return _stream.Read(new Span<byte>((void*)into, size)); }
            catch { return -1; }
        }

        private long SeekTo(IntPtr user, long offset)
        {
            try { return _stream.Seek(_start + offset, SeekOrigin.Begin) - _start; }
            catch { return -1; }
        }

        private const string Lib = "libboxsound.so";

        // tools/libboxsound/boxsound.c.
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] private delegate int ReadCall(IntPtr user, IntPtr into, int size);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] private delegate long SeekCall(IntPtr user, long offset);
        [StructLayout(LayoutKind.Sequential)] private struct Format { public int Rate, Channels; public long Frames; }

        [DllImport(Lib)] private static extern IntPtr boxsound_open(ReadCall read, SeekCall seek, IntPtr user, long size,
            out Format format, [Out] byte[] why, int whySize);
        [DllImport(Lib)] private static extern int boxsound_read(IntPtr sound, [Out] float[] into, int frames);
        [DllImport(Lib)] private static extern void boxsound_close(IntPtr sound);
    }
}
