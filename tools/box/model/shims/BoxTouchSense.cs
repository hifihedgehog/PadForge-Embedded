// The iFeel mice of the box. Windows lets no program write to a mouse, so
// PadForge there takes one from Windows' HID driver for WinUSB, reads its
// pointer itself and buzzes its motor on the same handle (TouchSenseBinding.cs
// and TouchSenseChannel.cs at bb59658c8). Linux lets one: the kernel's driver
// goes on reading the pointer, and the mouse's hidraw node takes the buzz
// report beside it, on the interrupt OUT pipe where the mouse has one and as a
// SET_REPORT on the control pipe where it has none (drivers/hid/hidraw.c
// 113-162 and drivers/hid/usbhid/hid-core.c 906-974 at raspberrypi-linux
// c9052a6), the two ways TouchSenseChannel sends it. So nothing is bound on the
// box: the worker gets every mouse that is plugged in and shows the buzz
// report, and a channel that writes to its node. model/lines.json hands both to
// TouchSenseBackend in DirectBackends.cs. The worker, its frames and its times
// are PadForge's.
using System;
using System.Collections.Generic;
using System.IO;
using PadForge.Services;

namespace PadForge.Common.Input.Peripherals
{
    internal static class BoxTouchSense
    {
        /// <summary>TouchSenseBinding.FindBound for the box: the mice
        /// PadForge knows whose own descriptor declares the buzz report, the
        /// test Windows' binding is offered by (NodeDeclaresBuzz), or null
        /// when the collections could not be listed.</summary>
        internal static IReadOnlyList<TouchSenseMouse> Find()
        {
            var present = HidCollectionRuntime.Enumerate();
            if (present == null) return null;
            var mice = new List<TouchSenseMouse>();
            foreach (var c in present)
                if (c != null && TouchSenseProtocol.IsMouse(c.VendorId, c.ProductId)
                    && TouchSenseBinding.ReadOutputCaps(c.Path, out int buttons, out var values)
                    && TouchSenseProtocol.MouseCollectionDeclaresBuzz(c.UsagePage, c.Usage,
                        c.OutputReportLength, c.FeatureReportLength, buttons, values))
                    mice.Add(new TouchSenseMouse(c.Path, c.VendorId, c.ProductId));
            return mice;
        }

        /// <summary>A channel to a mouse, or null once its node is
        /// gone.</summary>
        internal static ITouchSenseChannel ChannelOf(string path)
            => File.Exists("/dev/" + BoundaryHidWrite.NodeNameOf(path)) ? new Channel(path) : null;

        /// <summary>One mouse's node for the worker's frames. The kernel reads
        /// the pointer, so this reads nothing.</summary>
        sealed class Channel : ITouchSenseChannel
        {
            volatile bool _closed;

            internal Channel(string path) => Path = path;

            public string Path { get; }
            public bool ReadsPointer => false;
            public bool IsOpen => !_closed;

            /// <summary>The frame goes out behind the zero that stands for no
            /// report ID, which the kernel takes off again.</summary>
            public bool Send(byte[] frame)
            {
                if (_closed || frame == null || frame.Length != TouchSenseProtocol.FrameLength) return false;
                var report = new byte[frame.Length + 1];
                frame.CopyTo(report, 1);
                return BoundaryHidWrite.Write(Path, report);
            }

            public bool TryRead(Span<byte> report, out int length)
            {
                length = 0;
                return false;
            }

            public void Dispose() => _closed = true;
        }
    }
}
