// The words of the box's own display, in the language that is picked for the
// box, as its page in a browser has them. PadForge's words where it has the same
// ones, and the box's own otherwise (PlatformWords.cs, Box_Screen).
//
// A page is made anew many times a second, so a new language shows at once.
// Whatever a page keeps, it keeps as a key and never as a text.
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Windows.Media;
using PadForge.Common;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Resources.Strings;

namespace BoxModel;

/// <summary>The language of the display.</summary>
/// <param name="Culture">Whose words the pages have.</param>
/// <param name="Family">The font of the pages.</param>
/// <param name="Plain">The font of what somebody types or compares, such as an
/// address, which is the same but in Aurebesh.</param>
/// <param name="RightToLeft">The pages are mirrored.</param>
internal sealed record ScreenLanguage(CultureInfo Culture, FontFamily Family, FontFamily Plain, bool RightToLeft);

internal static class ScreenWords
{
    private static readonly FontFamily s_selawik = new("Selawik"), s_noto = new("Noto Sans, Selawik");
    internal static readonly ScreenLanguage English = new(LanguageCatalog.English.Culture, s_selawik, s_selawik, false);

    private static volatile ScreenLanguage s_now = English;
    private static string s_asked = "";

    /// <summary>The language the pages are in now.</summary>
    internal static ScreenLanguage Now => s_now;

    /// <summary>Takes the language of the box. The display's thread alone calls
    /// it, before it makes a page. A new language takes a moment, since its
    /// fonts are read.</summary>
    internal static void Follow()
    {
        var asked = PageWords.Culture;
        if (asked.Name == s_asked) return;
        (s_asked, s_now) = (asked.Name, For(asked));
    }

    /// <summary>Takes it anew, for a test that has put in its own
    /// words.</summary>
    internal static void Refresh()
    {
        s_asked = "";
        Follow();
    }

    /// <summary>The language the display takes for the one that is picked. This
    /// is the one place that decides it. A language with a character that no font
    /// here has reads English. Selawik comes with the program. The other scripts
    /// have fonts from Debian's packages, which a box that was put together by
    /// hand may lack.</summary>
    internal static ScreenLanguage For(CultureInfo culture)
    {
        if (LanguageCatalog.Resolve(culture) is not { } row) return English;
        // One font for all letters of a language. Selawik lacks most of the
        // Vietnamese ones, and a word would be drawn in two fonts.
        string all = string.Join("\n", Keys.Select(key => Raw(key, row.Culture)));
        var plain = BoxText.HasLetters(all, s_selawik) ? s_selawik : s_noto;
        var language = new ScreenLanguage(row.Culture, row.IsAurebesh ? TextFaces.AurebeshBody : plain, plain, row.IsRightToLeft);
        var none = new SortedSet<int>();
        BoxText.Unseen(BoxText.Lay(new BoxText.Request { Text = all, Culture = language.Culture, Family = plain, EmSize = 20, MaxHeight = double.MaxValue }), none);
        return none.Count > 0 ? English : row.Tag == LanguageCatalog.EnglishTag ? English : language;
    }

    /// <summary>PadForge's words that the pages have beside the box's
    /// own.</summary>
    private static readonly string[] s_borrowed =
    [
        "Main_DeviceConnectedUnused_Format", "Common_Cancel", "Common_Close", "Common_Stop", "Common_Save", "Settings_Title", "Dashboard_WebAccessCode", "Home_Device_NotConnected", "Pad_Lighting_ScreenDisplay",
        "Pad_Lighting_ScreenDisplayPrimary", "Pad_Lighting_ScreenDisplayItem", "TouchController_Arrange_Done", "Watch_Unsupported_Title_Format", "Watch_Failed_Line_Format", "RemoteLink_DefaultPeerName", "RemoteLink_PasswordLabel", "RemoteLink_Connected", "RemoteLink_Offline",
        "Answer_Pair_Title", "Extras_RemoteLink_PairAnother", "Extras_RemoteLink_NoPaired", "Extras_RemoteLink_NoNearby", "Extras_RemoteLink_PairHowTo", "RemoteLink_PairedPeers",
        "RemoteLink_PairedPeersDescription", "RemoteLink_Revoke", "RemoteLink_PairTitle", "RemoteLink_PairPrompt", "RemoteLink_Identity", "RemoteLink_ConsentWarning",
        "RemoteLink_Pair", "RemoteLink_Reject", "RemoteLink_GamepadOnly", "RemoteLink_AllowAssignments", "Extras_RemotePlay_Control",
        "Box_SetUp_Title", "Box_SetUp_Lead", "Box_SetUp_ShowPassword", "Box_SetUp_HidePassword", "Box_SetUp_JoinFailed_Format", "Box_SetUp_SaveFailed_Format",
        "Box_SetUp_PasswordLength", "Box_SetUp_Unsupported", "Box_SetUp_Busy",
        "Osk_Hint_Type", "Osk_Hint_Backspace", "Osk_Hint_Space", "Osk_Hint_Cursor", "Osk_Hint_Shift", "Osk_Hint_Symbols",
        "Osk_Key_Caps", "Osk_Key_Shift", "Osk_Key_AltGr", "Osk_Key_Symbols", "Osk_Key_Letters", "Osk_Key_Space", "Osk_Key_Del", "Osk_Input_Dpad",
        "Btn_Menu", "Key_Enter", "Key_Escape", "Pad_Lighting_KeyColors_SelectArrows",
        "Watch_Quality_Custom", "Watch_Resolution", "Watch_Frames", "Watch_Bitrate", "Watch_Codec", "Watch_Automatic", "Watch_Now_Format",
        "Watch_SoundSettings", "Pad_RumbleAudio_OutputDevice", "Pad_Audio_SourceUnavailable", "Watch_Channels", "Watch_Channels_Stereo", "Watch_Output_Format", "Watch_Output_None",
        "Pad_Audio_Eq", "Pad_Audio_Limiter", "Pad_Audio_Crossfeed", "Pad_Audio_Crossfeed_Off", "Pad_Audio_Crossfeed_Low", "Pad_Audio_Crossfeed_Middle", "Pad_Audio_Crossfeed_High",
        "Pad_Audio_Crossfeed_LowEasy", "Pad_Audio_Crossfeed_MiddleEasy", "Pad_Audio_Crossfeed_HighEasy", "Pad_Audio_Crossfeed_Bs2bDefault", "Pad_Audio_Crossfeed_Custom",
    ];

    /// <summary>Every text of the display.</summary>
    internal static IEnumerable<string> Keys => PlatformWords.BoxKeys("Box_Screen_").Concat(s_borrowed);

    /// <summary>A test puts its own words in place of a key's here.</summary>
    internal static Func<string, string, string> Instead;

    private static string Raw(string key, CultureInfo culture)
    {
        string text = PlatformWords.Of(key, culture) ?? Strings.ResourceManager.GetString(key, culture) ?? key;
        return Instead?.Invoke(key, text) ?? text;
    }

    /// <summary>The words of a key.</summary>
    internal static string Of(string key) => Raw(key, s_now.Culture);

    private const string Isolate = "\x2068", Isolated = "\x2069";

    /// <summary>A name or a number among words that run from right to left. It
    /// keeps its own direction and does not turn the words around it.</summary>
    internal static string Alone(string part) => s_now.RightToLeft ? Isolate + part + Isolated : part;

    /// <summary>The words of a key with the places filled in.</summary>
    internal static string Of(string key, params string[] with)
    {
        string text = Of(key);
        if (with.Length == 0) return text;
        with = with.Select(Alone).ToArray();
        try { return string.Format(CultureInfo.InvariantCulture, text, with); }
        // A translation with a place too many is no reason to show nothing.
        catch (FormatException) { return string.Format(CultureInfo.InvariantCulture, Raw(key, English.Culture), with); }
    }

    /// <summary>The box's own words.</summary>
    internal static string Own(string key, params string[] with) => Of("Box_Screen_" + key, with);

    /// <summary>The box's own words about a PC, and what else they name.</summary>
    internal static string OfPc(string key, string pc, params string[] more) => About("Box_Screen_" + key, pc, more);

    /// <summary>The words of a key about a PC. A sentence that begins with its
    /// name begins with a capital letter.</summary>
    private static string About(string key, string pc, params string[] more)
        => Of(key, [Of(key).StartsWith("{0}", StringComparison.Ordinal) ? Capital(pc) : pc, .. more]);

    /// <summary>A PC's name as a title, which reads as its user wrote it. The
    /// words for a PC without a name begin with a capital letter.</summary>
    internal static string Title(string pc) => pc == Own("ThePc") ? Capital(pc) : pc;

    private static string Capital(string pc) => pc.Length > 0 ? char.ToUpperInvariant(pc[0]) + pc[1..] : pc;

    /// <summary>Why a picture is over, by the PC's word for it: the keys of the
    /// title, the line and the button. In English these are the words of
    /// PadForge's own Remote Play page (WebAssets/js/play_client.js), which is
    /// English in every language. Where those are about a browser, they are the
    /// words of the window in which one PC watches another (Watch_ in
    /// Strings.resx). A key that begins with Watch_ is that window's own, in
    /// PadForge's translations.</summary>
    internal static readonly IReadOnlyDictionary<string, (string Title, string Line, string Button)> Ends = new Dictionary<string, (string, string, string)>
    {
        ["refused"] = ("End_Refused", "End_Refused_Line_Format", AskAgain),
        ["noAnswer"] = ("End_NoAnswer", "End_NoAnswer_Line_Format", AskAgain),
        ["blocked"] = ("End_Refused", "End_Blocked_Line_Format", TryAgain),
        ["tooSoon"] = ("End_TooSoon", "End_TooSoon_Line_Format", AskAgain),
        ["unreachable"] = ("End_NoPicture", "End_Unreachable_Line_Format", TryAgain),
        ["noScreen"] = ("End_NoScreen", "End_NoScreen_Line_Format", TryAgain),
        ["paused"] = ("End_Paused", "", TryAgain),
        ["full"] = ("End_Full", "End_Full_Line_Format", TryAgain),
        ["busy"] = ("End_Busy", "End_Busy_Line_Format", AskAgain),
        ["stopped"] = ("End_Stopped", "End_Stopped_Line_Format", "PlayAgain"),
        ["lost"] = ("End_Lost", "End_Lost_Line_Format", TryAgain),
        ["replaced"] = ("End_Replaced", "End_Replaced_Line_Format", "PlayHere"),
        ["off"] = ("End_Off", "End_Off_Line_Format", TryAgain),
        ["failed"] = ("End_NoPicture", "Watch_Failed_Line_Format", TryAgain),
    };

    /// <summary>The same for the ends that the box itself has words for
    /// (LinkPlay.Why). No PC says these. A title that begins with Watch_ is
    /// PadForge's own and has the PC's name.</summary>
    internal static readonly IReadOnlyDictionary<string, (string Title, string Line, string Button)> OwnEnds = new Dictionary<string, (string, string, string)>
    {
        ["noDecoder"] = ("End_NoPicture", "End_NoDecoder_Line", TryAgain),
        ["noHevc"] = ("End_NoPicture", "End_NoHevc_Line_Format", TryAgain),
        ["oldPadForge"] = ("Watch_Unsupported_Title_Format", "Ask_Old_Line_Format", TryAgain),
    };

    private const string AskAgain = "AskAgain", TryAgain = "TryAgain";

    /// <summary>The words for an end. A later PadForge may have reasons this
    /// one does not know.</summary>
    /// <param name="left">How many seconds a pause still lasts.</param>
    /// <param name="wait">How many seconds the button cannot be pressed
    /// yet.</param>
    internal static (string Title, string Line, string Button) End(string why, string pc, long left, long wait)
    {
        var (title, line, button) = Ends.TryGetValue(why ?? "", out var end) || OwnEnds.TryGetValue(why ?? "", out end) ? end : Ends["failed"];
        return (title.StartsWith("Watch_", StringComparison.Ordinal) ? About(title, pc) : Own(title), why == "paused" ? Paused(left) : line.Length == 0 ? "" : line.StartsWith("Watch_", StringComparison.Ordinal) ? About(line, pc) : OfPc(line, pc),
            wait <= 0 || button is not (AskAgain or TryAgain) ? Own(button) : Own(button + "_Wait_Format", Clock(wait)));
    }

    /// <summary>When a pause is over. PadForge's page says the time of day,
    /// which would be wrong on a box whose time zone nobody has set.</summary>
    private static string Paused(long seconds)
    {
        if (seconds <= 0) return Own("End_Paused_Later");
        long minutes = (seconds + 59) / 60;
        if (minutes == 1) return Own("End_Paused_Minute");
        return minutes <= 90 ? Own("End_Paused_Minutes_Format", minutes.ToString(CultureInfo.InvariantCulture))
            : Own("End_Paused_Hours_Format", ((minutes + 30) / 60).ToString(CultureInfo.InvariantCulture));
    }

    /// <summary>The stream's state in a word or two, for the menu.</summary>
    internal static string InShort(LinkWatchState state, bool held) => Own(state switch
    {
        LinkWatchState.Waiting => "Menu_Waiting",
        LinkWatchState.Watching => held ? "Ask_Held" : "Menu_Playing",
        _ => "Ask_Reconnecting",
    });

    // Words on more than one page.
    internal static string Cancel => Of("Common_Cancel");
    internal static string Back => Own("Hint_Back");
    internal static string Select => Own("Hint_Select");
    /// <summary>Beside the access code, as PadForge's own page calls
    /// it.</summary>
    internal static string Code => Of("Dashboard_WebAccessCode");
    /// <summary>Beside the address and its code.</summary>
    internal static string Browser => Own("First_Scan");

    internal static (string Value, string Name)[] Qualities
        => [("fastest", Own("Menu_Quality_Fastest")), ("balanced", Own("Menu_Quality_Balanced")), ("best", Own("Menu_Quality_Best")), (ScreenCustom.Id, Of("Watch_Quality_Custom"))];
    internal static string Automatic => Of("Watch_Automatic");
    internal static string Lines => Of("Watch_Resolution");
    internal static string Frames => Of("Watch_Frames");
    internal static string Kbit => Of("Watch_Bitrate");
    internal static string Codec => Of("Watch_Codec");
    internal static readonly double[] Pointers = [1, 1.5, 2, 3, 4, 5];

    /// <summary>Minutes and seconds.</summary>
    internal static string Clock(long seconds) => $"{seconds / 60}:{seconds % 60:00}";

    internal static string Display(ScreenMonitor m)
    {
        int digit = m.Id.AsSpan().IndexOfAnyInRange('0', '9');
        // The width comes before the height, also among words that run from
        // right to left: the two and the sign between them keep one direction.
        var (from, to) = s_now.RightToLeft ? (Isolate, Isolated) : ("", "");
        return Of("Pad_Lighting_ScreenDisplayItem", digit < 0 ? "" : m.Id[digit..], from + m.Width.ToString(CultureInfo.InvariantCulture), m.Height.ToString(CultureInfo.InvariantCulture) + to);
    }
}
