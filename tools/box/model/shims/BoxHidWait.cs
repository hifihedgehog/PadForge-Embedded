// The wait of PadForge's two overlapped HID reads. HidReportChannel.Transfer
// (HidReportChannel.cs 440) and VendorHidReader.ReaderLoop
// (VendorHidRuntime.cs 298) wait for a read on a .NET event, which Windows
// sets when the read ends. On the box the read is winshim's, which no .NET
// event can see, so model/lines.json puts a call to Wait in place of each
// of those two lines, and everything else in both files is PadForge's.
// winshim's BoxWaitIo waits up to the given time for the read the
// OVERLAPPED names, takes the report on the calling thread when one comes,
// and answers true when the read is no longer pending, as the event's wait
// answers on Windows. The handle passes as a SafeFileHandle, so .NET keeps
// the descriptor open until the call returns.
//
// PadForge's stream to a 2026 Steam Controller's grips (TritonPcmSupport.cs)
// holds its handle as a number. Its read waits here too, and its packets go
// through QueueWrite in place of WriteFile, which on the box would not
// return before a packet has left (winshim.c, BoxQueueWrite).
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace PadForge.Common.Input
{
    internal static class BoxHidWait
    {
        [DllImport("kernel32.dll", EntryPoint = "BoxWaitIo")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool BoxWaitIo(SafeFileHandle handle, IntPtr overlapped, uint milliseconds);

        /// <summary>Waits up to <paramref name="milliseconds"/> for the read
        /// on <paramref name="overlapped"/> to end. True when it ended.</summary>
        internal static bool Wait(SafeFileHandle handle, IntPtr overlapped, int milliseconds)
            => BoxWaitIo(handle, overlapped, (uint)Math.Max(0, milliseconds));

        [DllImport("kernel32.dll", EntryPoint = "BoxWaitIo")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool BoxWaitIo(IntPtr handle, IntPtr overlapped, uint milliseconds);

        /// <summary>The same for a handle held as a number.</summary>
        internal static bool Wait(IntPtr handle, IntPtr overlapped, int milliseconds)
            => BoxWaitIo(handle, overlapped, (uint)Math.Max(0, milliseconds));

        /// <summary>WriteFile with an OVERLAPPED whose report leaves behind
        /// those handed over before it. The call returns at once.</summary>
        [DllImport("kernel32.dll", EntryPoint = "BoxQueueWrite", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        internal static extern bool QueueWrite(IntPtr handle, IntPtr buffer, uint length, IntPtr overlapped);
    }
}
