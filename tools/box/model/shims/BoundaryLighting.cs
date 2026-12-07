// The box's side of PadForge's lighting families. PadForge's LICENSE
// (bb59658c8, lines 1043-1050) puts the tables generated from OpenRGB, and the
// family classes that cite OpenRGB source lines, under GPL-2.0-or-later. None
// of them enters the box. The PadForge files the
// box keeps that read them get the declarations below. Each one answers as the
// held code answers when its tables hold no row, so the box drives no lighting
// family.
using System;
using System.Collections.Generic;

namespace PadForge.Common.Input.Peripherals.HidFamilies
{
    /// <summary>KeyboardLayoutManager.cs 24-33.</summary>
    internal enum KeyboardLayout
    {
        Default = 0,
        AnsiQwerty = 1,
        IsoQwerty = 2,
        IsoQwertz = 3,
        IsoAzerty = 4,
        Jis = 5,
        Abnt2 = 6,
    }

    /// <summary>KeyboardLayoutManager.cs 109. The box builds none
    /// (KeyboardLayouts.Build), so these members never run.</summary>
    internal sealed class KeyboardLayoutManager
    {
        private KeyboardLayoutManager() { }

        public string GetKeyNameAt(int row, int col) => "";

        public bool TryResolveAt(int row, int col, out ushort usage, out LightLabel label, out int number)
        {
            usage = 0;
            label = default;
            number = 0;
            return false;
        }
    }

    internal static class KeyboardLayouts
    {
        /// <summary>Null, as KeyboardLayoutManager.cs 649 gives for a recipe it
        /// has no entry for. The recipes are OpenRGB's.</summary>
        public static KeyboardLayoutManager Build(string recipe, KeyboardLayout layout) => null;
    }

    /// <summary>CorsairLights.cs 38-45.</summary>
    internal enum CorsairDeviceType
    {
        Keyboard,
        Mouse,
        Mousemat,
        HeadsetStand,
        Headset,
    }

    internal static class CorsairLights
    {
        /// <summary>CorsairLights.cs 102.</summary>
        internal const ushort VendorId = 0x1B1C;

        /// <summary>CorsairLights.g.cs 887, generated from OpenRGB. No section
        /// on the box.</summary>
        internal static readonly (string Name, string Detector, ushort ProductId, string Section, int Line)[] V1Sections =
            Array.Empty<(string, string, ushort, string, int)>();
    }

    /// <summary>The member of CorsairLights.cs 54-55 that IcueRoute reads.</summary>
    internal sealed record CorsairV2Device(CorsairDeviceType Type);

    internal static class CorsairPeripheralV2Lighting
    {
        /// <summary>Null, as CorsairPeripheralV2Lighting.cs 232-239 gives for a
        /// product on neither of its lists.</summary>
        internal static CorsairV2Device DeviceOf(uint productId) => null;
    }

    internal static class CorsairPeripheralLighting
    {
        /// <summary>Keyboard, as CorsairPeripheralLighting.cs 236-250 gives for
        /// a product in no V1 section.</summary>
        internal static CorsairDeviceType TypeOf(ushort productId) => CorsairDeviceType.Keyboard;
    }

    internal static class WootingKeyboardLighting
    {
        /// <summary>WootingKeyboardLighting.cs 148.</summary>
        internal const int RepaintMs = 33;

        /// <summary>WootingKeyboardLighting.cs 153-158.</summary>
        internal enum Protocol
        {
            V1,
            V2,
            V3,
        }

        /// <summary>WootingKeyboardLighting.cs 161-168.</summary>
        internal enum KeyboardType
        {
            Tkl = 0,
            Full = 1,
            Sixty = 2,
            ThreePad = 3,
            Eighty = 4,
        }

        /// <summary>Null, as WootingKeyboardLighting.cs 190-196 gives for a
        /// collection it makes no controller of. Its rules are OpenRGB's.</summary>
        internal static Protocol? ProtocolOf(ushort vendorId, ushort usagePage) => null;

        internal static IReadOnlyList<LightInfo> Lights(KeyboardType type) => Array.Empty<LightInfo>();

        internal static ushort Crc16Ccitt(byte[] buffer, int count) =>
            throw new NotSupportedException("The Wooting lighting family is GPL (PadForge LICENSE 1043-1050) and is not on the box.");

        /// <summary>Full, as WootingKeyboardLighting.cs 201-215 gives for a
        /// product on none of its lists. ProtocolOf names no collection on the
        /// box, so WootingRgbSdkBackend.Describe never asks.</summary>
        internal static KeyboardType TypeOf(ushort productId) => KeyboardType.Full;
    }

    /// <summary>WootingLayouts.g.cs, generated from OpenRGB (lines 424 and
    /// 436). No LED on the box.</summary>
    internal static class WootingLayouts
    {
        internal static readonly byte[] V1LedIndex = Array.Empty<byte>();
        internal static readonly byte[] V1PwmMap = Array.Empty<byte>();
    }

    /// <summary>OpenRgbRegistrations.cs 74-95 reads a collection's bus and
    /// interface by OpenRGB's rules. Only a lighting family asks, and the box
    /// has none.</summary>
    internal static class OpenRgbRegistrations
    {
        public static int BusOf(HidCollectionInfo collection) => throw new NotSupportedException(HeldRules);

        public static int InterfaceOf(HidCollectionInfo collection, int bus) => throw new NotSupportedException(HeldRules);

        private const string HeldRules = "OpenRGB's registration rules are GPL (PadForge LICENSE 1043-1050) and not on the box.";
    }
}

namespace PadForge.Common.Input.Peripherals
{
    // RazerLightTable.cs is PadForge's own and on the box. Its rows are in
    // RazerLightTable.g.cs (lines 9-14), generated from OpenRGB, so the box
    // has none.
    internal static partial class RazerLightTable
    {
        private static readonly RazerLightRow[] s_rows = Array.Empty<RazerLightRow>();
    }

    /// <summary>The members of IcueLedIds.g.cs that IcueRoute reads. The file
    /// is generated from Corsair's cue-sdk header (890bc3e27e) and is not on
    /// the box. The group numbers are the SDK's CorsairLedGroup values (lines
    /// 15-18), which a caller hands the SDK as they are. The key table (line
    /// 35) is not here, so a key LED takes no usage.</summary>
    internal static class IcueLeds
    {
        internal const int GroupKeyboard = 0;
        internal const int GroupKeyboardGKeys = 1;
        internal const int GroupKeyboardEdge = 2;
        internal const int GroupKeyboardOem = 3;

        internal static readonly (int Index, ushort Usage, LightLabel Label, string Name)[] KeyboardKeys =
            Array.Empty<(int, ushort, LightLabel, string)>();
    }

    /// <summary>RazerDirectTable.cs is generated from openrazer and OpenRGB
    /// and is not on the box. Find answers as it does for a product it has no
    /// row for (lines 320-321).</summary>
    internal static class RazerDirectTable
    {
        internal static RazerDirectRow Find(ushort productId) => null;
    }

    /// <summary>The tables of SteelSeriesApexLayouts.g.cs, generated from
    /// OpenRGB, are not on the box: no key code, grid cell, patch or SKU
    /// (lines 15, 33, 44, 69, 142 and 190). A board's grid is then empty and
    /// has no lights.</summary>
    internal static partial class SteelSeriesApexLayouts
    {
        internal static readonly byte[] Keys = Array.Empty<byte>();
        internal static readonly sbyte[] Ansi = Array.Empty<sbyte>();
        internal static readonly Patch[] TklUs = Array.Empty<Patch>();
        internal static readonly Patch[] MiniUs = Array.Empty<Patch>();
        internal static readonly (string Sku, Patch[] Base, Patch[] Region)[] Skus = Array.Empty<(string, Patch[], Patch[])>();
        internal static readonly sbyte[] M750 = Array.Empty<sbyte>();
    }

    /// <summary>SteelSeriesNames.g.cs is generated from OpenRGB, rivalcfg and
    /// signal-plugins and is not on the box: no product takes a name from it
    /// (line 18).</summary>
    internal static class SteelSeriesNames
    {
        internal static readonly (ushort ProductId, string Name, string Source)[] All =
            Array.Empty<(ushort, string, string)>();
    }

    /// <summary>LenovoLegionLighting.cs follows OpenRGB's Legion controller
    /// (GPL-2.0-or-later, PadForge LICENSE 1043-1050) and is not on the box.
    /// SteelSeriesDirectProtocol reads its hold time, 150 ms (line
    /// 267).</summary>
    internal static class LenovoLegionLighting
    {
        internal const int HoldMs = 150;
    }

    /// <summary>The key OpenRgbDevices.BuiltInKeyboard compares against,
    /// AsusTufLaptopLighting.cs 83: the ATK ACPI device's path
    /// (OwnLightingChannels.cs 70). The family is not on the box.</summary>
    internal static class AsusTufLaptopLighting
    {
        internal const string Key = @"\\.\ATKACPI";
    }

    /// <summary>HpOmenLaptopLighting.cs 80. The family is not on the
    /// box.</summary>
    internal static class HpOmenLaptopLighting
    {
        internal const string Key = @"ROOT\\WMI:hpqBIntM";
    }
}

namespace PadForge.Views
{
    /// <summary>The key sets of KeyboardFamilies.g.cs, generated from QMK's
    /// layout data (GPL), are not on the box. Each set is empty, so no QMK
    /// layout places a light (ScreenPicture.cs BestLayout) and the key
    /// picker's generic map has no keys (KeyTargetPickerViewModel.cs
    /// 255-275).</summary>
    internal static partial class KeyboardFamilies
    {
        internal static readonly LayoutKey[] FullsizeAnsi = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] FullsizeIso = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] FullsizeExtended = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] Tkl = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] SeventyFive = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] SixtyFive = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] SixtyFiveBlocker = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] Sixty = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] Hhkb = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] HhkbJis = Array.Empty<LayoutKey>();
        internal static readonly LayoutKey[] KeychronQ6 = Array.Empty<LayoutKey>();
    }
}
