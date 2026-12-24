// The problem recorder's second reader of a pad, on the box. The recorder
// compares PadForge's own reading of a controller with the reports Windows
// hands out through Raw Input (RecorderReaders.cs 200-278 and 751-790 at
// bb59658c8). PadForge's listener registers for every joystick and game pad,
// and RawReportTap keeps the reports of the pads a recording watches
// (RawInputListener.cs 1920). winshim's Raw Input lists a controller only when
// it has a relative value, so on the box that second reader is the pad's own
// hidraw node, and the kernel gives every program that has a node open each
// report of its own (drivers/hid/hidraw.c 570-596 at raspberrypi-linux
// c9052a6).
// model/lines.json puts Find in place of the walk over Raw Input's devices,
// PreparsedOf in place of RIDI_PREPARSEDDATA and Read after the tap's Watch.
// The controls, the plans, the parse and the comparison are PadForge's.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using PadForge.Common.Input;
using PadForge.Engine.Common;

namespace PadForge.Common.Recording
{
    internal static class BoxReportReader
    {
        /// <summary>The handle of the pad at a hidraw path, which is the
        /// node's number and one, with its usage, vendor and product. The
        /// kernel makes 64 nodes at most (include/uapi/linux/hidraw.h 54) and
        /// winshim's Raw Input handles start at 0x10001 (winshim.c,
        /// next_device), so the tap never takes one for the other. Zero
        /// for any other path and for a collection that is no joystick, game
        /// pad or multi-axis controller, the ones the walk takes
        /// (RecorderReaders.cs 218).</summary>
        internal static IntPtr Find(string path, out ushort usage, out ushort vendor, out ushort product)
        {
            usage = vendor = product = 0;
            if (!BoundaryHidWrite.IsHidrawPath(path)) return IntPtr.Zero;
            using var file = Open(path, 0, 0);
            if (file.IsInvalid || !Caps(file, out var caps)) return IntPtr.Zero;
            if (caps.UsagePage != 0x01 || caps.Usage is not (0x04 or 0x05 or 0x08)) return IntPtr.Zero;
            var ids = new SonyHeadsetHid.HIDD_ATTRIBUTES { Size = Marshal.SizeOf<SonyHeadsetHid.HIDD_ATTRIBUTES>() };
            if (!SonyHeadsetHid.HidD_GetAttributes(file, ref ids)) return IntPtr.Zero;
            usage = caps.Usage;
            vendor = ids.VendorID;
            product = ids.ProductID;
            return (IntPtr)(int.Parse(path.AsSpan("/dev/hidraw".Length), NumberStyles.None, CultureInfo.InvariantCulture) + 1);
        }

        /// <summary>A copy of the node's preparsed data in memory the caller
        /// frees with FreeHGlobal, as the recorder frees Raw Input's copy, or
        /// zero. winshim's block holds no pointer and gives its size after
        /// its eight byte mark (winshim.c, struct preparsed).</summary>
        internal static IntPtr PreparsedOf(IntPtr handle)
        {
            using var file = Open(PathOf(handle), 0, 0);
            if (file.IsInvalid || !SonyHeadsetHid.HidD_GetPreparsedData(file, out IntPtr block)) return IntPtr.Zero;
            try
            {
                var bytes = new byte[Marshal.ReadInt32(block, 8)];
                Marshal.Copy(block, bytes, 0, bytes.Length);
                IntPtr copy = Marshal.AllocHGlobal(bytes.Length);
                Marshal.Copy(bytes, 0, copy, bytes.Length);
                return copy;
            }
            finally { SonyHeadsetHid.HidD_FreePreparsedData(block); }
        }

        /// <summary>Reads the nodes of the collections a recording watches
        /// into RawReportTap, each on a thread of its own, until
        /// <see cref="Lapse"/> after the last call that named it. The recorder
        /// renews its watch at each look.</summary>
        internal static void Read(IReadOnlyList<(IntPtr Handle, byte[] ReportIds, int SlotSize)> collections)
        {
            lock (s_watches)
                foreach (var (handle, _, _) in collections)
                {
                    long now = Stopwatch.GetTimestamp();
                    if (s_watches.TryGetValue(handle, out var watch))
                    {
                        watch.Renewed = now;
                        continue;
                    }
                    watch = s_watches[handle] = new Watch { Renewed = now };
                    new Thread(() => ReadNode(handle, watch)) { IsBackground = true, Name = "PadForge.RecorderReports" }.Start();
                }
        }

        /// <summary>How long a watch lasts without being renewed, the tap's
        /// own two seconds (RawReportTap.cs, Lapse).</summary>
        static readonly long Lapse = Stopwatch.Frequency * 2;

        /// <summary>One thread's node: when its watch was renewed.</summary>
        sealed class Watch
        {
            internal long Renewed;
        }

        static readonly Dictionary<IntPtr, Watch> s_watches = new();

        /// <summary>RawReportTap.Take, which the listener calls with each
        /// record of Raw Input. It is internal to the Engine.</summary>
        static readonly Action<IntPtr, IntPtr, int> s_take = typeof(RawReportTap)
            .GetMethod("Take", BindingFlags.NonPublic | BindingFlags.Static).CreateDelegate<Action<IntPtr, IntPtr, int>>();

        /// <summary>Whether the watch still lasts. One that lapsed is
        /// forgotten under the same lock, so the next call that names the node
        /// starts a thread.</summary>
        static bool Lasts(IntPtr handle, Watch watch)
        {
            lock (s_watches)
            {
                if (Stopwatch.GetTimestamp() - watch.Renewed <= Lapse) return true;
                Forget(handle, watch);
                return false;
            }
        }

        static void Forget(IntPtr handle, Watch watch)
        {
            lock (s_watches)
                if (s_watches.TryGetValue(handle, out var now) && ReferenceEquals(now, watch)) s_watches.Remove(handle);
        }

        /// <summary>One node's reports, each handed to the tap as the RAWHID
        /// record Raw Input makes of it: the report's size, a count of one and
        /// the report at the collection's input length, its ID first
        /// (RawReportTap.cs, Take).</summary>
        static void ReadNode(IntPtr handle, Watch watch)
        {
            IntPtr record = IntPtr.Zero, overlapped = IntPtr.Zero;
            try
            {
                using var file = Open(PathOf(handle), SonyHeadsetHid.GENERIC_READ, SonyHeadsetHid.FILE_FLAG_OVERLAPPED);
                if (file.IsInvalid || !Caps(file, out var caps) || caps.InputReportByteLength == 0) return;
                int size = caps.InputReportByteLength;
                record = Marshal.AllocHGlobal(8 + size);
                overlapped = Marshal.AllocHGlobal(Marshal.SizeOf<NativeOverlapped>());
                Marshal.WriteInt32(record, size);
                Marshal.WriteInt32(record, 4, 1);
                while (Lasts(handle, watch))
                {
                    Marshal.StructureToPtr(default(NativeOverlapped), overlapped, false);
                    if (!SonyHeadsetHid.ReadFile(file, record + 8, (uint)size, out uint bytes, overlapped))
                    {
                        if (Marshal.GetLastWin32Error() != SonyHeadsetHid.ERROR_IO_PENDING) return;
                        bool ended;
                        while (!(ended = BoxHidWait.Wait(file, overlapped, 100)) && Lasts(handle, watch)) { }
                        if (!ended)
                        {
                            SonyHeadsetHid.CancelIoEx(file, overlapped);
                            return;
                        }
                        if (!SonyHeadsetHid.GetOverlappedResult(file, overlapped, out bytes, false)) return;
                    }
                    if (bytes > 0) s_take(handle, record, 8 + size);
                }
            }
            finally
            {
                Forget(handle, watch);
                Marshal.FreeHGlobal(record);
                Marshal.FreeHGlobal(overlapped);
            }
        }

        static string PathOf(IntPtr handle) => "/dev/hidraw" + ((int)handle - 1).ToString(CultureInfo.InvariantCulture);

        static SafeFileHandle Open(string path, uint access, uint flags) => SonyHeadsetHid.CreateFile(path, access,
            SonyHeadsetHid.FILE_SHARE_READ | SonyHeadsetHid.FILE_SHARE_WRITE, IntPtr.Zero, SonyHeadsetHid.OPEN_EXISTING, flags, IntPtr.Zero);

        static bool Caps(SafeFileHandle file, out SonyHeadsetHid.HIDP_CAPS caps)
        {
            caps = default;
            if (!SonyHeadsetHid.HidD_GetPreparsedData(file, out IntPtr block)) return false;
            try { return SonyHeadsetHid.HidP_GetCaps(block, out caps) == SonyHeadsetHid.HIDP_STATUS_SUCCESS; }
            finally { SonyHeadsetHid.HidD_FreePreparsedData(block); }
        }
    }
}
