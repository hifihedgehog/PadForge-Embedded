// The languages of the box's own display, as a part of CoreCheck --display
// (DisplayCheck.cs): which ones it takes (ScreenWords.For), that their letters
// have glyphs in both weights, that no page has a text without a key, and that
// longer words have room.
//
// CoreCheck --display --languages goes through every page in every language,
// which takes a few minutes. CoreCheck --display FOLDER LANGUAGE... writes the
// pages in those languages, and in the longer words for "long". The fonts of
// other scripts come from Debian's packages, or with --fonts FOLDER at the end
// from another folder. Without them those languages read English.
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Media;
using BoxModel;
using PadForge.Common;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Resources.Strings;

static class DisplayLanguages
{
    static int s_failed;

    static void Is(string what, bool holds, string but = "")
    {
        if (!holds) s_failed++;
        Console.WriteLine((holds ? "ok   " : "FAIL ") + what + (holds ? "" : ": " + but));
    }

    /// <summary>The marks around each word that comes from a key.</summary>
    const string From = "\u00AB", To = "\u00BB";

    /// <summary>Words longer than a translation would be: each third word stands
    /// twice as one, and the first is long. The places stay.</summary>
    static string Longer(string key, string text)
    {
        // What a sign or a key says is short in every language.
        if (key.StartsWith("Osk_Key_", StringComparison.Ordinal) || key == "Osk_Input_Dpad") return From + text + "eren" + To;
        int at = 0;
        return From + Regex.Replace(text, @"\p{L}{2,}", m => ++at % 3 == 0 ? m.Value + m.Value.ToLowerInvariant() : at == 1 ? m.Value + "ungen" : m.Value) + To;
    }

    static void Speak(string tag)
    {
        ScreenWords.Instead = tag == "long" ? Longer : null;
        Strings.ChangeCulture(LanguageCatalog.Find(tag == "long" ? "de" : tag).Culture);
        // Another language and back, so that new words count in the same one.
        ScreenWords.Refresh();
    }

    internal static int Write(string folder, string[] tags, Func<List<(string Name, ScreenPage Page)>> samples)
    {
        SetUpCheck.Layouts();
        PlatformWords.Apply();
        foreach (string tag in tags)
        {
            Speak(tag);
            DisplayPictures.Write(Path.Combine(folder, tag), samples(), 1);
        }
        return 0;
    }

    static IEnumerable<string> Texts(ScreenPage p)
        => new[] { p.Title, p.Line, p.Note }.Concat(p.Rows.SelectMany(r => new[] { r.Text, r.Value })).Concat(p.Hints.Select(h => h.Text)).Where(t => t.Length > 0);

    /// <summary>What a page says that is no word: names, numbers and
    /// addresses.</summary>
    static readonly Regex s_data = new(@"^(PadForge|DESKTOP-7GK2LQ1|LAPTOP-0R81TBQ|SAMSUNG|Living Room|Laptop|desk|Old|Attic|Cafe|Cellar|Office|Neighbor \d.*|Computer \d|A computer whose name.*|A name of.*|[\d.x, ]+( Hz)?|[\d.]+\u00D7|\d+p( \(\dK\))?|HEVC|H\.264|ADDR|HDMI-\d|[\d.]+)$", RegexOptions.IgnoreCase);

    internal static int Check(Func<List<(string Name, ScreenPage Page)>> samples)
    {
        s_failed = 0;
        if (File.Exists(Path.Combine(BoxText.DebianFonts, BoxText.ScriptFonts["Latn"])))
        {
            TheChoice();
            TheFonts();
            TheDirection(samples);
        }
        else
        {
            Is("without the fonts of other scripts their languages read English", ScreenWords.For(LanguageCatalog.Find("ru").Culture) == ScreenWords.English);
            Is("and the others do not", ScreenWords.For(LanguageCatalog.Find("de").Culture).Culture.Name == "de");
        }
        TheEmoji();
        NoTextIsLeft(samples);
        foreach (string tag in new[] { "long", "de", "ru", "vi", "th", "ar" }) Room(tag, samples, [(1920, 1080), (1280, 1024), (800, 480), (640, 480)]);
        AChange();
        Speak("en-US");
        return s_failed;
    }

    /// <summary>Every page in every language.</summary>
    internal static int All(Func<List<(string Name, ScreenPage Page)>> samples)
    {
        SetUpCheck.Layouts();
        PlatformWords.Apply();
        s_failed = 0;
        foreach (var row in LanguageCatalog.All) Room(row.Tag, samples, [(1920, 1080), (1024, 600), (640, 480)]);
        Console.WriteLine(s_failed == 0 ? "all hold" : s_failed + " failed");
        return s_failed == 0 ? 0 : 1;
    }

    static void TheChoice()
    {
        var english = new List<string>();
        foreach (var row in LanguageCatalog.All)
            if (ScreenWords.For(row.Culture).Culture.Name != row.Culture.Name) english.Add(row.Tag);
        Is($"the display speaks all {LanguageCatalog.All.Count} languages", english.Count == 0, string.Join(" ", english));
    }

    static void TheFonts()
    {
        string Fonts(string tag, bool bold)
        {
            Speak(tag);
            return BoxText.FontsOf(ScreenPainter.Lay(ScreenWords.Of("RemoteLink_PairedPeersDescription"), 20, default, int.MaxValue, bold: bold));
        }
        foreach (var (tag, light, heavy) in new[]
        {
            ("en-US", "selawk.ttf", "selawkb.ttf"), ("de", "selawk.ttf", "selawkb.ttf"), ("fi", "selawk.ttf", "selawkb.ttf"),
            ("ru", "NotoSans-Regular.ttf", "NotoSans-Bold.ttf"), ("el", "NotoSans-Regular.ttf", "NotoSans-Bold.ttf"), ("vi", "NotoSans-Regular.ttf", "NotoSans-Bold.ttf"),
        })
            Is($"one font for a text, {tag}", Fonts(tag, false) == light && Fonts(tag, true) == heavy, Fonts(tag, false) + " and " + Fonts(tag, true));
        Is("a regular text in another script is not bold, hi", Fonts("hi", false).Contains("NotoSansDevanagari-Regular.ttf"), Fonts("hi", false));

        // A long sentence without a space has its line breaks.
        foreach (string tag in new[] { "th", "lo", "km", "my" })
        {
            Speak(tag);
            string text = ScreenWords.Of("RemoteLink_ConsentWarning");
            var layout = ScreenPainter.Lay(text, 20, default, 400, 20);
            Is($"a sentence in lines, {tag}, {layout.Lines.Count}", layout.Lines.Count > 2 && !layout.Lines.Exists(l => l.Cut || l.Width > 400));
        }

        // An address has the same digits everywhere.
        Speak("my");
        string seen = string.Concat(ScreenPainter.Lay("10.42.0.1", 20, default, 400).Lines[0].Runs.Select(r => r.Text));
        Is("an address keeps its digits in Burmese", seen == "10.42.0.1", seen);
        Speak("en-Qaaa");
        var plain = ScreenPainter.Lay("10.42.0.1", 20, default, 400, plain: true);
        Is("and in Aurebesh its letters", BoxText.FontsOf(plain) == "selawk.ttf", BoxText.FontsOf(plain));
    }

    /// <summary>A network's or a PC's name may have an emoji. The program's own
    /// font has them.</summary>
    static void TheEmoji()
    {
        Speak("en-US");
        foreach (var (what, name) in new[]
        {
            ("a rocket", "Home \U0001F680"), ("a check mark", "Home \u2705"), ("a heart on fire", "Home \u2764\uFE0F\u200D\U0001F525"),
            ("a thumb of a skin color", "Home \U0001F44D\U0001F3FD"), ("a flag", "Home \U0001F1E9\U0001F1EA"),
        })
        {
            var layout = ScreenPainter.Lay(name, 20, default, int.MaxValue);
            var unseen = new SortedSet<int>();
            BoxText.Unseen(layout, unseen);
            Is($"a name with {what} is drawn", unseen.Count == 0 && BoxText.FontsOf(layout) == "selawk.ttf, NotoEmoji-Regular.ttf",
                BoxText.FontsOf(layout) + " without " + string.Join(" ", unseen.Select(c => c.ToString("X"))));
        }
    }

    /// <summary>A language from right to left: the letters of a line, and the
    /// places of a page's pieces.</summary>
    static void TheDirection(Func<List<(string Name, ScreenPage Page)>> samples)
    {
        static string Left(BoxText.Layout text) => text.Lines[0].Runs[0] is { Glyphs: { } glyphs } ? char.ConvertFromUtf32(glyphs[0].CodePoint) : text.Lines[0].Runs[0].Text[..1];
        (ScreenRect[] Rows, ScreenRect Code) Places(string tag)
        {
            Speak(tag);
            using var painter = new ScreenPainter(1920, 1080);
            painter.Paint(samples().First(s => s.Name == "first").Page, 0);
            return (painter.Parts.Where(p => p.What is System.Runtime.CompilerServices.ITuple all && all[0] is ScreenRow).Select(p => p.Place).ToArray(), painter.Parts.First(p => p.What is string s && s.StartsWith("http")).Place);
        }
        var (there, here) = (Places("en-US"), Places("ar"));
        Is("a page is mirrored", here.Code.X == 1920 - there.Code.X - there.Code.Width && here.Rows.Zip(there.Rows).All(r => r.First.X == 1920 - r.Second.X - r.Second.Width) && here.Rows.Length == 3,
            string.Join(" ", here.Rows) + " " + string.Join(" ", there.Rows));
        string words = ScreenWords.Of("RemoteLink_PairPrompt");
        Is("a sentence ends at the left", words.EndsWith('.') && Left(ScreenPainter.Lay(words, 20, default, int.MaxValue)) == ".", Left(ScreenPainter.Lay(words, 20, default, int.MaxValue)));
        Is("and what somebody types does not", Left(ScreenPainter.Lay("a.", 20, default, 400, plain: true)) == "a");
        // The ellipsis of a text that is cut comes last, which is at the left.
        var cut = ScreenPainter.Lay(words, 20, default, 90);
        Is("its ellipsis too", cut.Lines[0].Cut && Left(cut) == "\u2026", Left(cut));
        // A code in groups among the words keeps the order of its groups.
        var code = ScreenPainter.Lay(ScreenWords.Of("RemoteLink_Identity") + ": " + ScreenWords.Alone("1111 A0F3") + ".", 20, default, int.MaxValue);
        static string Seen(BoxText.Layout text) => string.Concat(text.Lines[0].Runs.Select(r => r.Glyphs == null ? r.Text : string.Concat(r.Glyphs.Select(g => char.ConvertFromUtf32(g.CodePoint)))));
        string seen = Seen(code);
        Is("a code among the words keeps its order", seen.Contains("1111 A0F3"), string.Concat(seen.Select(c => c < 128 ? c.ToString() : "?")));
        foreach (string tag in new[] { "ar", "fa", "ur", "ckb" })
        {
            Speak(tag);
            seen = Seen(ScreenPainter.Lay(ScreenWords.Display(new("2", 1920, 1080)), 20, default, int.MaxValue));
            int wide = seen.IndexOf("1920", StringComparison.Ordinal), high = seen.IndexOf("1080", StringComparison.Ordinal);
            Is("a display's width comes before its height, " + tag, wide >= 0 && high > wide, string.Concat(seen.Select(c => c < 128 ? c.ToString() : "?")));
        }
    }

    static void NoTextIsLeft(Func<List<(string Name, ScreenPage Page)>> samples)
    {
        Speak("long");
        var left = new SortedSet<string>();
        foreach (var (name, page) in samples())
            foreach (string text in Texts(page))
                if (!text.StartsWith(From) && !s_data.IsMatch(text)) left.Add(name + ": " + text);
        Is("each word on a page comes from a key", left.Count == 0, string.Join(" | ", left));
        Is("and so does each key's of the keyboard", ScreenKeys.Hints.All(h => h.Text.StartsWith(From)));
    }

    static void Room(string tag, Func<List<(string Name, ScreenPage Page)>> samples, IEnumerable<(int, int)> sizes)
    {
        Speak(tag);
        if (ScreenWords.Now == ScreenWords.English && tag != "en-US")
        {
            Console.WriteLine("     " + tag + " reads English");
            return;
        }
        var pages = samples();
        var cut = new SortedSet<string>();
        string at = "";
        var bad = new List<string>();
        ScreenPainter.Cut = text => { if (!s_data.IsMatch(text)) cut.Add(at + ": " + text); };
        foreach (var (width, height) in sizes)
        {
            at = width + "x" + height;
            if (DisplayPictures.Places(pages, width, height) is { } where) bad.Add(at + ": " + where);
        }
        ScreenPainter.Cut = null;
        Is($"every piece has its place, {tag}", bad.Count == 0, string.Join(" | ", bad));
        Is($"and every text its room, {tag}", cut.Count == 0, cut.Count + " cut, " + string.Join(" | ", cut.Take(12)));
    }

    /// <summary>Another language while a page is up.</summary>
    static void AChange()
    {
        Speak("en-US");
        var keys = new ScreenKeys("secret", secret: true, 64, () => { });
        string Reveal() => keys.Look().Board.Rows[^1][^1].Label;
        string before = Reveal();
        using var painter = new ScreenPainter(640, 480);
        // A page whose own words are names alone, with what the drawing adds.
        ScreenPage Page() => new("id", ScreenGround.Full, "PadForge") { Address = "http://10.42.0.1:8088", Code = "120987" };
        painter.Paint(Page(), 0);
        bool still = painter.Paint(Page(), 0).Changed.Empty;
        Speak("de");
        Is("the keyboard's words change", before == "Show password" && Reveal() == ScreenWords.Of("Box_SetUp_ShowPassword") && Reveal() != before, before + ", " + Reveal());
        Is("and those that the drawing adds", still && !painter.Paint(Page(), 0).Changed.Empty);
        Is("and it is drawn once", painter.Paint(Page(), 0).Changed.Empty);
    }
}
