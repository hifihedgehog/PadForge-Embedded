// The calls of libboxscreen.so (tools/libboxscreen/boxscreen.h, which says
// what each one does): the board's decoders and its display hardware.
// The installer builds the library on the board, beside the box's other
// native libraries, and BoxCore.Resolve finds it there. Every structure has
// the header's fields in the header's order.
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace BoxModel
{
    internal static unsafe class ScreenLib
    {
        internal const string Lib = "libboxscreen.so";

        /// <summary>How a decoded picture lies in memory: BOX_LINEAR.</summary>
        internal const int Linear = 1;

        /// <summary>Flags of a decoded picture: BOX_DAMAGED, and BOX_HDR for one
        /// with the brightness and the colors of HDR.</summary>
        internal const int Damaged = 1, Hdr = 8;

        /// <summary>Kinds of socket: BOX_OUTPUT_HDMI, and BOX_OUTPUT_MEMORY,
        /// which writes what a display would show into memory.</summary>
        internal const int Hdmi = 11, Memory = 18;

        /// <summary>Flags of a mode: BOX_MODE_PREFERRED and
        /// BOX_MODE_INTERLACED.</summary>
        internal const int Preferred = 1, Interlaced = 2;

        /// <summary>How many canvases take turns (boxdisp_canvas).</summary>
        internal const int Canvases = 3;

        /// <summary>Answers of boxdisp_commit: the change is on its way, or it
        /// waits for the one before, or it is on its way without the lens, which
        /// is to go out with the next picture. 0 is no change at all.</summary>
        internal const int Sent = 1, Waits = 2, SentInPart = 3;

        [StructLayout(LayoutKind.Sequential)]
        internal struct Picture
        {
            public int Index, Descriptor;
            public uint Width, Height, Stride, Rows;
            public int Layout, Flags;
            public long Stamp;
        }

        [StructLayout(LayoutKind.Sequential)]
        internal struct Rect
        {
            public int X, Y, Width, Height;
        }

        [StructLayout(LayoutKind.Sequential)]
        internal struct Output
        {
            public int Id, Type, Number, Connected, Modes, MillimetersWide, MillimetersHigh;
        }

        [StructLayout(LayoutKind.Sequential)]
        internal struct Mode
        {
            public int Width, Height, MilliHertz, Flags;
        }

        /// <summary>BoxLight: how bright a stream's pictures are, and the display
        /// that they were made on. Zeros are unknown.</summary>
        [StructLayout(LayoutKind.Sequential)]
        internal struct Light
        {
            public ushort RedX, RedY, GreenX, GreenY, BlueX, BlueY, WhiteX, WhiteY;
            public uint Most, Least;
            public ushort Pixel, Picture;
        }

        [StructLayout(LayoutKind.Sequential)]
        internal struct Flip
        {
            public long Micros, Stamp;
            public uint Refresh;
        }

        [DllImport(Lib)] internal static extern IntPtr boxdec_open([MarshalAs(UnmanagedType.LPUTF8Str)] string device, int codec, int width, int height, int layout, int pictures, out int error);
        [DllImport(Lib)] internal static extern int boxdec_fd(IntPtr decoder);
        [DllImport(Lib)] internal static extern int boxdec_feed(IntPtr decoder, byte* unit, int size, long stamp);
        [DllImport(Lib)] internal static extern int boxdec_next(IntPtr decoder, out Picture picture);
        [DllImport(Lib)] internal static extern int boxdec_release(IntPtr decoder, int index);
        [DllImport(Lib)] internal static extern int boxdec_light(IntPtr decoder, int index, out Light light);
        [DllImport(Lib)] internal static extern void boxdec_close(IntPtr decoder);

        [DllImport(Lib)] internal static extern IntPtr boxdisp_open([MarshalAs(UnmanagedType.LPUTF8Str)] string card, out int error);
        [DllImport(Lib)] internal static extern void boxdisp_close(IntPtr display);
        [DllImport(Lib)] internal static extern int boxdisp_fd(IntPtr display);
        [DllImport(Lib)] internal static extern int boxdisp_outputs(IntPtr display, Output* list, int most, int ask);
        [DllImport(Lib)] internal static extern int boxdisp_modes(IntPtr display, int output, Mode* list, int most);
        [DllImport(Lib)] internal static extern int boxdisp_edid(IntPtr display, int output, byte* into, int most);
        [DllImport(Lib)] internal static extern int boxdisp_start(IntPtr display, int output, int mode);
        [DllImport(Lib)] internal static extern int boxdisp_stop(IntPtr display);
        [DllImport(Lib)] internal static extern int boxdisp_hdr(IntPtr display, Light* light);
        [DllImport(Lib)] internal static extern void boxdisp_bright(uint* into, uint* from, int count);
        [DllImport(Lib)] internal static extern int boxdisp_margins(IntPtr display, int left, int top, int right, int bottom);
        [DllImport(Lib)] internal static extern int boxdisp_picture(IntPtr display, Picture* picture, Rect* to);
        [DllImport(Lib)] internal static extern int boxdisp_place(IntPtr display, Rect* to);
        [DllImport(Lib)] internal static extern int boxdisp_lens(IntPtr display, Rect* from, Rect* to, int count);
        [DllImport(Lib)] internal static extern int boxdisp_lenses(IntPtr display);
        [DllImport(Lib)] internal static extern int boxdisp_canvas(IntPtr display, int width, int height, out IntPtr pixels, out int stride);
        [DllImport(Lib)] internal static extern int boxdisp_overlay(IntPtr display, Rect* part, Rect* to);
        [DllImport(Lib)] internal static extern int boxdisp_commit(IntPtr display);
        [DllImport(Lib)] internal static extern int boxdisp_next(IntPtr display, out Flip flip);
        [DllImport(Lib)] internal static extern int boxdisp_freed(IntPtr display);
        [DllImport(Lib)] internal static extern void boxdisp_forget(IntPtr display);

        [DllImport(Lib)] internal static extern int boxscreen_wait(int* descriptors, int count, long micros);

        // Linux's own calls that wake the thread that waits (eventfd(2)).
        [DllImport("libc", SetLastError = true)] internal static extern int eventfd(uint initial, int flags);
        [DllImport("libc", SetLastError = true)] internal static extern nint read(SafeFileHandle fd, ulong* value, nuint count);
        [DllImport("libc", SetLastError = true)] internal static extern nint write(SafeFileHandle fd, ulong* value, nuint count);

        /// <summary>EFD_NONBLOCK and EFD_CLOEXEC.</summary>
        internal const int EventFlags = 0x800 | 0x80000;

        internal const int EAccess = 13, EBusy = 16, ENoDevice = 19, EFileTooBig = 27, EMessageSize = 90;

        /// <summary>Whether this installation has the library.</summary>
        internal static bool Present()
        {
            try { return boxscreen_wait(null, 0, 0) == 0; }
            catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException or BadImageFormatException) { return false; }
        }

        internal static string Why(int error) => Marshal.GetPInvokeErrorMessage(Math.Abs(error));
    }
}
