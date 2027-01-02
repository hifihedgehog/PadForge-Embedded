// Custom, the fourth quality of a PC's picture: the picture's size, pictures and
// bits a second, and the codec, each one picked by the user or left to PadForge.
// The PC keeps to what was picked as far as its display and its encoder go. The
// lists are PadForge's (PictureChoices), up to what the board decodes.
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using PadForge.Engine.RemotePlay.Link;

namespace BoxModel;

internal static class ScreenCustom
{
    /// <summary>Its place among the qualities. The PC hears "best" and a mark of
    /// its own in place of this word.</summary>
    internal const string Id = "custom";

    // What a PC keeps as it was picked.
    internal static bool IsLines(int lines) => lines is 0 or >= 128 and <= 8640;
    internal static bool IsFrames(int frames) => frames is 0 or >= 5 and <= 1000;
    internal static bool IsKbit(int kbit) => kbit is 0 or >= 100 and <= 1_000_000;
    internal static bool IsCodec(string codec) => codec is "hevc" or "h264";

    /// <summary>What a PC is asked for. HEVC keeps H.264 behind it, or a PC without
    /// an encoder for it would send nothing, and this menu stands over a picture
    /// alone.</summary>
    internal static IReadOnlyList<ScreenCodec> Offered(IReadOnlyList<ScreenCodec> codecs, ScreenView view)
        => view is { Custom: true, Codec: "h264" } && codecs.Contains(ScreenCodec.H264) ? [ScreenCodec.H264] : codecs;

    /// <summary>The PC's display that is shown, or null while the PC has named
    /// none.</summary>
    internal static ScreenMonitor? Shown(ScreenView view, IReadOnlyList<ScreenMonitor> monitors)
    {
        foreach (var m in monitors) if (m.Id == view.Display) return m;
        foreach (var m in monitors) if (m.Main) return m;
        return null;
    }

    internal static (int, string)[] Lines(ScreenPlay play)
    {
        int theirs = Shown(play.View, play.Monitors) is { Width: > 0, Height: > 0 } pc ? Math.Min(pc.Width, pc.Height) : 0;
        return All(PictureChoices.Lines(theirs, play.View.Lines), Most(play, codec => BoxScreen.Most(codec).Height), play.View.Lines,
            lines => lines + (lines switch { 4320 => "p (8K)", 2880 => "p (5K)", 2160 => "p (4K)", _ => "p" }));
    }

    internal static (int, string)[] Frames(ScreenPlay play, ScreenDisplay on)
    {
        var pc = Shown(play.View, play.Monitors);
        return All(PictureChoices.Frames(pc?.Rate ?? 0, (int)Math.Round(LinkPlay.Hertz(on)), play.View.Frames), Most(play, codec => LinkPlay.Limit(on, codec, play.MostRate, play.View, pc)),
            play.View.Frames, frames => frames.ToString(CultureInfo.InvariantCulture));
    }

    /// <summary>Bits a second. The row's name says that these are millions of
    /// them.</summary>
    internal static (int, string)[] Bits(ScreenPlay play)
        => All(PictureChoices.Kbit(play.View.Kbit), Most(play, codec => LinkPlay.MostBits(codec) / 1000), play.View.Kbit, kbit => (kbit / 1000.0).ToString("0.###", CultureInfo.InvariantCulture));

    internal static (string, string)[] Codecs(ScreenPlay play) => [(null, ScreenWords.Automatic), .. play.Codecs.Select(codec => codec == ScreenCodec.Hevc ? ("hevc", Name(codec)) : ("h264", Name(codec)))];

    internal static string Name(ScreenCodec codec) => codec == ScreenCodec.Hevc ? "HEVC" : "H.264";

    /// <summary>What the first codec on offer allows. That is HEVC where this board
    /// has both, and its limits are the higher ones.</summary>
    private static double Most(ScreenPlay play, Func<ScreenCodec, double> of) => Offered(play.Codecs, play.View) is [var first, ..] ? of(first) : 0;

    /// <summary>A list up to an end. A pick from another display or another PC
    /// stays in it.</summary>
    private static (int, string)[] All(int[] all, double most, int picked, Func<int, string> name)
        => [(0, ScreenWords.Automatic), .. all.Where(n => n <= most || n == picked).Select(n => (n, name(n)))];
}

/// <summary>What comes of a PC's picture at this moment, for a line of the menu:
/// the picture's size, and the pictures and bits of the last second.</summary>
internal sealed class ScreenComes
{
    private const int EveryMs = 1000;

    private bool _runs;
    private long _at, _bytes, _pictures;

    /// <summary>The line, or nothing while there is none yet.</summary>
    internal string Text { get; private set; } = "";

    /// <param name="numbers">The stream's numbers, or null while nobody reads the
    /// line.</param>
    /// <param name="hdr">The display shows it in HDR.</param>
    internal void Look(LinkWatchNumbers? numbers, ScreenCodec codec, bool hdr, (int Width, int Height) size, long now)
    {
        if (numbers is not { } n)
        {
            (_runs, Text) = (false, "");
            return;
        }
        if (_runs && now - _at < EveryMs) return;
        double seconds = (now - _at) / 1000.0;
        // The first look only counts from here on. Another stream begins at
        // nothing again.
        bool counts = _runs && n.Bytes >= _bytes && size.Width > 0;
        Text = counts ? Say(size, (n.Pictures - _pictures) / seconds, codec, (n.Bytes - _bytes) * 8 / seconds, hdr) : "";
        (_runs, _at, _bytes, _pictures) = (true, now, n.Bytes, n.Pictures);
    }

    internal static string Say((int Width, int Height) size, double pictures, ScreenCodec codec, double bits, bool hdr = false)
    {
        static string Number(double number, string digits) => number.ToString(digits, CultureInfo.InvariantCulture);
        return ScreenWords.Of("Watch_Now_Format", Number(size.Width, "0"), Number(size.Height, "0"), Number(pictures, "0"), ScreenCustom.Name(codec) + (hdr ? " HDR" : ""),
            Number(bits / 1e6, bits < 9_950_000 ? "0.0" : "0"));
    }
}
