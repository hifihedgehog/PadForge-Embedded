// The words PadForge gives the SDL mapping dialog that name Windows as the
// platform a row is for, and the web controller's HTTPS warnings that name
// Windows as what bound or refused its certificate. The box's rows are Linux
// rows, the platform its SDL runs on (lines.json ControllerDatabaseRow.Platform.cs
// and ControllerDatabaseMapping.Platform.cs), and the box's system is Linux,
// so the box reads those words with Linux in Windows' place, in whatever
// language is picked, through PadForge's own seam for a key's value
// (Strings.Designer.cs 118-122).
//
// The Polling Rate group's words also call the machine this PC, and the box
// is no PC. Its words for that group leave the PC out
// (BoxWord), in English, and the page's word script carries them too
// (PageWords). A language with a translation of its own keeps PadForge's,
// since the box has no translation of its words yet.
using System.Globalization;
using PadForge.Resources.Strings;

namespace BoxModel;

internal static class PlatformWords
{
    /// <summary>The keys whose words name Windows: the check's line for a
    /// row it takes, Add Rows' count and the refusal of rows for another
    /// system (Strings.resx, SdlMappingDialog_), and the web controller's
    /// two HTTPS warnings.</summary>
    static readonly HashSet<string> s_keys = new(StringComparer.Ordinal)
    {
        "SdlMappingDialog_Detail_ItsId_Format", "SdlMappingDialog_Detail_ItsId_One_Format",
        "SdlMappingDialog_Detail_SameProduct_Format", "SdlMappingDialog_Detail_SameProduct_One_Format",
        "SdlMappingDialog_Detail_Other_Format", "SdlMappingDialog_Detail_Other_One_Format",
        "SdlMappingDialog_AddWindows_Format", "SdlMappingDialog_AddWindows_One_Format",
        "SdlMappingDialog_Refused_OtherPlatform",
        // The web controller's HTTPS warnings, which name Windows as what
        // bound or refused the certificate (Strings.resx 96-97,
        // WebControllerServer.cs 326-334): on the box it is Linux that has
        // neither netsh nor a machine store a program may write.
        "Server_HttpsBindFailed", "Server_HttpsListenerRejected_Format",
        // The Pair dialog's DualShock 3 and Move step that registers the pad
        // with the system's Bluetooth, and the fault line for a refused
        // access (Strings.resx 6047 and 6049, Ds3PairingService.cs 71 and
        // 674): on the box it is Linux's Bluetooth, BlueZ, that keeps the
        // record, and Linux that refuses (BoxPairing.cs).
        "Ds3Pair_Step_Register", "Ds3Pair_FaultAccess",
    };

    /// <summary>The Polling Rate group's words with this PC left out: the
    /// list's tag (Strings.resx 7246), the note under the list (7248-7252,
    /// 7254, 7258, 7263), How It Was Picked (7259-7260, 7264) and the list's
    /// tooltip (1159). The tooltip also drops its sentence on how often
    /// Windows wakes the engine: the box's timer wakes the engine for each
    /// pass, measured on a Raspberry Pi at 1,000, 2,000, 3,999 and 7,997 wakes a
    /// second for passes due every 1 ms, 500, 250 and 125 microseconds, where
    /// the sentence gives the 1,000 that TimerGrid falls back to
    /// (InputManager.cs 2708-2717). How It Was Picked names the box's
    /// budget as well (BoxRatePick).</summary>
    static readonly Dictionary<string, string> s_boxWords = new(StringComparer.Ordinal)
    {
        ["Settings_PollingRateTooltip_Format"] = "The engine reads every device and updates the virtual controllers " +
            "this many times a second, from 60 to 10000. A higher rate uses more processor time. While a profile " +
            "with its own polling rate is active, that rate applies instead. This value returns when the profile deactivates.",
        ["Settings_PollingPickedTag"] = "Picked",
        ["Settings_PollingPickedAuto"] = "Picked automatically.",
        ["Settings_PollingPickedAutoOther_Format"] = "Picked automatically: {0}.",
        ["Settings_PollingPickedAgain"] = "Picked again.",
        ["Settings_PollingPickedAgainOther_Format"] = "Picked again: {0}.",
        ["Settings_PollingNoPick"] = "No level has been picked.",
        ["Settings_PollingPicking"] = "Timing PadForge\u2019s passes to pick its polling rate\u2026",
        ["Settings_PollingPickNow"] = "Pick now",
        ["Settings_PollingPickHow_Format"] = "PadForge timed {1} of its own passes: {2} microseconds each, the wake " +
            "included, on {0} logical processors. It picks the fastest level up to {3} at which these passes take at " +
            "most {4} of the whole processor, half of one core.",
        ["Settings_PollingPickHow_One_Format"] = "PadForge timed {1} of its own passes: {2} microseconds each, the " +
            "wake included, on {0} logical processor. It picks the fastest level up to {3} at which these passes take " +
            "at most {4} of the whole processor, half of one core.",
        ["Settings_PollingPickAtStart"] = "PadForge times its passes when the engine starts.",
        ["Settings_PollingPickNoneFits"] = "Even the slowest level takes more, so it picks the slowest.",
        // The Pair dialog's words that call the machine this PC: the Wii's
        // second step, the Move's and the DualShock 3's paragraph, and the
        // steps that read and write the radio (Strings.resx 4616, 4661,
        // 4663, 6044 and 6046). PadForge stands in the PC's place.
        ["WiiPair_Step2"] = "Keep the remote near PadForge while its lights blink.",
        ["MovePair_Instructions"] = "Connect the PlayStation Move or Navigation controller with a USB cable, then click Pair. PadForge writes its own Bluetooth address into the controller, saves " +
            "the Move\u2019s motion calibration, and registers it. When it finishes, unplug the controller and press its PS button to connect over Bluetooth.",
        ["Ds3Pair_Instructions"] = "Connect the DualShock 3 with a USB cable, then click Pair. PadForge writes its own Bluetooth address into the controller " +
            "and registers it. When it finishes, unplug the controller and press the PS button to connect over Bluetooth.",
        ["Ds3Pair_Step_Radio"] = "Reading PadForge\u2019s Bluetooth radio\u2026",
        ["Ds3Pair_Step_Write"] = "Writing PadForge\u2019s Bluetooth address into the controller\u2026",
    };

    /// <summary>Sets the seam, as the box readies PadForge's services
    /// (BoxCore). Strings.Get asks it first and reads the resource itself for
    /// any key it answers null for.</summary>
    internal static void Apply() => Strings.ValueSeam = Of;

    /// <summary>A key's words in the picked language: the box's own for the
    /// Polling Rate group (BoxWord), Linux in Windows' place for the keys
    /// that name it, or null for any other key.</summary>
    internal static string Of(string key) => BoxWord(key, CultureInfo.CurrentUICulture)
        ?? (s_keys.Contains(key)
            ? Strings.ResourceManager.GetString(key, CultureInfo.CurrentUICulture)?.Replace("Windows", "Linux", StringComparison.Ordinal)
            : null);

    /// <summary>The box's words for a Polling Rate key in
    /// <paramref name="culture"/>: in English, and in any language that
    /// reads the key in English because it has no translation of it
    /// (LanguageCatalog.cs 47-51). Null for any other key or language.</summary>
    internal static string BoxWord(string key, CultureInfo culture)
    {
        if (!s_boxWords.TryGetValue(key, out string words)) return null;
        if (culture.TwoLetterISOLanguageName == "en") return words;
        string own = Strings.ResourceManager.GetString(key, culture);
        return own == Strings.ResourceManager.GetString(key, CultureInfo.InvariantCulture) ? words : null;
    }
}
