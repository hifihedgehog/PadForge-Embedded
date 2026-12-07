// Stand-ins for what DeviceSlotConfig.cs, which the model compiles every line
// of, reaches outside the model on Windows only.
using System;

namespace PadForge.Common.Input
{
    public static partial class AudioMuteService
    {
        /// <summary>AudioMuteService.cs 70-96 lists the endpoints through
        /// Windows Core Audio (NAudio), which the box does not have. This is
        /// its catch branch (91-95), so EnumerateEndpoints (63-68, copied)
        /// returns no endpoint and the mic LED's device list
        /// (DeviceSlotConfig.cs 761-793) stays empty.</summary>
        private static bool TryEnumerate(out EndpointInfo[] endpoints)
        {
            endpoints = Array.Empty<EndpointInfo>();
            return false;
        }
    }
}

namespace System.Windows.Forms
{
    /// <summary>Windows Forms' display list, which the Lighting group's
    /// Display box reads (DeviceSlotConfig.cs 2284-2290, through
    /// ScreenDisplayChoice.ListFor at 2294). The model compiles no caller of
    /// ListFor, so nothing reaches it.</summary>
    [BoxModel.WpfShim]
    public sealed class Screen
    {
        public static Screen[] AllScreens => throw new NotSupportedException("Screen lists the Windows displays.");
        public string DeviceName => throw new NotSupportedException("Screen lists the Windows displays.");
        public System.Drawing.Rectangle Bounds => throw new NotSupportedException("Screen lists the Windows displays.");
    }
}
