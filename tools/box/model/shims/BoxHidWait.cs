// The wait of PadForge's two overlapped HID reads. HidReportChannel.Transfer
// (HidReportChannel.cs 440) and VendorHidReader.ReaderLoop
// (VendorHidRuntime.cs 296) wait for a read on a .NET event, which Windows
// sets when the read ends. On the box the read is winshim's, which no .NET
// event can see, so model/lines.json puts a call to Wait in place of each
// of those two lines, and everything else in both files is PadForge's.
// winshim's BoxWaitIo waits up to the given time for the read the
// OVERLAPPED names, takes the report on the calling thread when one comes,
// and answers true when the read is no longer pending, as the event's wait
// answers on Windows. The handle passes as a SafeFileHandle, so .NET keeps
// the descriptor open until the call returns.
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
    }
}
