// CoreCheck --languages WEB [--out FOLDER]: the language of the pages the box
// serves before anyone has signed in (model/PageLanguage.cs). It reads
// Accept-Language headers, plain ones and broken ones, and prints the row of
// PadForge's language table each opens in. It holds the box's own walk from
// a tag to a row to PadForge's LanguageCatalog.Resolve for every culture
// .NET lists here and for each of the table's languages with each region.
// It puts every language into the two views in WEB and reads the words back,
// puts in a text that tries to end its element, and changes PadForge's
// language under the box's words. It reads the texts whose PadForge words
// name what only a Windows PC has in every language and looks for those
// names. It reads the form of the dates in each language and that a number
// keeps the system's form (model/BoxDates.cs). --out writes both views in
// every language.
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using BoxModel;
using PadForge.Common;
using PadForge.Resources.Strings;

static class LanguageCheck
{
    static int s_bad;

    static void Expect(string what, object got, object want)
    {
        bool ok = Equals(got, want);
        if (!ok) s_bad++;
        Console.WriteLine($"{(ok ? "ok  " : "BAD ")} {what}: {got ?? "none"}{(ok ? "" : ", expected " + (want ?? "none"))}");
    }

    internal static int Run(string[] args)
    {
        if (args.Length < 2 || !Directory.Exists(args[1]))
        {
            Console.WriteLine("usage: CoreCheck --languages WEB [--out FOLDER]");
            return 2;
        }
        string outDir = args.Length > 3 && args[2] == "--out" ? args[3] : null;
        Headers();
        Rows();
        Views(args[1], outDir);
        Models();
        PlainWords();
        Dates();
        Console.WriteLine(s_bad == 0 ? "RESULT languages: every line held" : $"RESULT languages: {s_bad} lines did not hold");
        return s_bad == 0 ? 0 : 1;
    }

    /// <summary>The day the pages write in English, in British English and in
    /// German, before and after a change of the language, and that a number
    /// stays as the system writes it.</summary>
    static void Dates()
    {
        var day = new DateTime(2026, 12, 17, 15, 5, 0);
        string Long(string tag) => day.ToString("D", BoxDates.Of(tag == null ? null : CultureInfo.GetCultureInfo(tag)));
        Expect("the day with no language", Long(null), "Thursday, December 17, 2026");
        Expect("the day in English", Long("en"), "Thursday, December 17, 2026");
        Expect("the day in British English", Long("en-GB"), day.ToString("D", CultureInfo.GetCultureInfo("en-GB")));
        Expect("the day in German", Long("de"), "Donnerstag, 17. Dezember 2026");
        Expect("the time in English", day.ToString("t", BoxDates.Of(null)).Replace('\u202f', ' '), "3:05 PM");
        Expect("a number in German", 1.5.ToString(BoxDates.Of(CultureInfo.GetCultureInfo("de"))), 1.5.ToString());
        foreach (var language in LanguageCatalog.All)
        {
            var culture = BoxDates.Of(language.Culture);
            if (!DateTime.TryParse(day.ToString("d", culture), culture, out var back) || back != day.Date)
                Expect("the short day in " + language.Tag, day.ToString("d", culture), "a day it reads back");
        }
        var (ui, form, threadUi, threadForm) = (CultureInfo.CurrentUICulture, CultureInfo.CurrentCulture,
            CultureInfo.DefaultThreadCurrentUICulture, CultureInfo.DefaultThreadCurrentCulture);
        try
        {
            CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo("en");
            BoxDates.Follow();
            Expect("the day at the start", day.ToString("D"), "Thursday, December 17, 2026");
            Strings.ChangeCulture(CultureInfo.GetCultureInfo("de"));
            Expect("the day after a change to German", day.ToString("D"), "Donnerstag, 17. Dezember 2026");
            string other = null;
            var thread = new Thread(() => other = day.ToString("D"));
            thread.Start();
            thread.Join();
            Expect("the day on a new thread", other, "Donnerstag, 17. Dezember 2026");
        }
        finally
        {
            Strings.ChangeCulture(ui);
            (CultureInfo.CurrentUICulture, CultureInfo.CurrentCulture, CultureInfo.DefaultThreadCurrentUICulture,
                CultureInfo.DefaultThreadCurrentCulture) = (ui, form, threadUi, threadForm);
        }
    }

    static void Headers()
    {
        string huge = "xx-" + new string('a', 9000);
        string many = string.Join(",", Enumerable.Repeat("xx", 40)) + ",de";
        string late = string.Join(",", Enumerable.Repeat("xx-YY;q=0.9", 200)) + ",de";
        foreach (var (header, want) in new (string, string)[]
        {
            (null, null), ("", null), (" ", null), (",,,", null), ("*", null), ("*;q=0.5", null),
            ("de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7", "de"),
            ("en;q=0.7, ja;q=0.9 , fr;q=0.8", "ja"),
            ("en-US,en;q=0.5", "en-US"), ("en-AU", "en-GB"), ("en", "en-US"),
            ("fr;q=0.5,de;q=0.5", "fr"), ("*,de;q=0.1", "de"),
            ("he-IL,he;q=0.9,ar;q=0.8", "ar"), ("he", null),
            ("zh-TW", "zh-Hant"), ("zh-MO", "zh-Hant"), ("zh-HK", "zh-HK"), ("zh-CN", "zh-Hans"), ("zh-SG", "zh-Hans"),
            ("zh", "zh-Hans"), ("zh-Hant-TW", "zh-Hant"), ("ZH-tw", "zh-Hant"), ("zh-hant", "zh-Hant"), ("zh-QQ", "zh-Hans"),
            ("nb-NO", "no"), ("nn", "no"), ("nb", "no"), ("no", "no"),
            ("pt", "pt-PT"), ("pt-BR", "pt-BR"), ("PT-br", "pt-BR"), ("pt-AO", "pt-PT"), ("PT", "pt-PT"),
            ("tl-PH", "fil"), ("ku-Arab-IQ", "ckb"), ("ku-arab-iq", "ckb"), ("ku-TR", null), ("chk-FM", "chk"), ("fa-AF", "fa"),
            ("sr-Latn-RS", "sr"), ("es-419", "es"), ("en-Qaaa", "en-Qaaa"),
            ("de;q=0", null), ("de;q=0, fr;q=0.1", "fr"), ("de;q=2,fr", "fr"), ("de;q=x,fr;q=0.2", "fr"), ("de;q=-1", null),
            ("de;q=0.9;x=1,fr;q=0.2", "fr"), ("de ; q=0.4 , fr ;q=0.3", "de"),
            ("d<e>,fr;q=0.1", "fr"), ("\"><script>,ja", "ja"), ("de\r\nX: y,ja", "ja"), ("../../etc,ja", "ja"), ("d\u00e9,ja", "ja"),
            ("de_DE,ja", "ja"), ("-de,ja", "ja"), ("de-,ja", "ja"), ("xx,yy-ZZ", null),
            (huge, null), ("de," + huge, "de"), (huge + ",de", null), (many, null), (late, null),
        })
        {
            string shown = header == null ? "no header" : header.Length > 60 ? header[..24] + "... of " + header.Length : JsonSerializer.Serialize(header);
            Expect("header " + shown, PageLanguage.Asked(header)?.Tag, want);
        }
        Expect("a picked language wins", PageLanguage.Of("ja", "de").Tag, "ja");
        Expect("no pick reads the header", PageLanguage.Of("", "de").Tag, "de");
        Expect("neither reads English", PageLanguage.Of(null, "xx").Tag, "en-US");
    }

    static void Rows()
    {
        var names = new HashSet<string>(StringComparer.Ordinal);
        var regions = new HashSet<string>(StringComparer.Ordinal);
        foreach (var c in CultureInfo.GetCultures(CultureTypes.AllCultures))
        {
            if (c.Name.Length == 0) continue;
            names.Add(c.Name);
            string end = c.Name[(c.Name.LastIndexOf('-') + 1)..];
            if (end.Length == 2 && end.All(char.IsAsciiLetterUpper)) regions.Add(end);
        }
        int listed = names.Count;
        foreach (string language in LanguageCatalog.All.Select(l => l.Tag).Concat(new[] { "en", "pt", "zh", "nb", "nn", "tl", "ku", "ku-Arab", "zh-Hans", "zh-Hant" }))
            foreach (string region in regions) names.Add(language + "-" + region);
        for (char a = 'A'; a <= 'Z'; a++)
            for (char b = 'A'; b <= 'Z'; b++) names.Add("zh-" + a + b);
        var differ = new List<string>();
        foreach (string name in names)
        {
            var culture = CultureInfo.GetCultureInfo(name);
            string resolve = LanguageCatalog.Resolve(culture)?.Tag, row = PageLanguage.Row(name)?.Tag;
            if (resolve != row) differ.Add($"{name} reads {row ?? "none"} here and {resolve ?? "none"} in Resolve");
        }
        Console.WriteLine($"rows: {listed} cultures listed, {regions.Count} regions, {names.Count} tags compared, {differ.Count} differ");
        foreach (string d in differ.Take(20)) Console.WriteLine("  " + d);
        Expect("tags read as Resolve reads them", differ.Count, 0);
    }

    static string Data(string page) =>
        Regex.Match(page, "<script type=\"application/json\" id=\"words\">(.*?)</script>", RegexOptions.Singleline).Groups[1].Value;

    static void Views(string web, string outDir)
    {
        if (outDir != null) Directory.CreateDirectory(outDir);
        foreach (var (file, keys) in new (string, string[])[] { ("setup.html", PageLanguage.SetUpKeys), ("first-visit.html", ["Box_FirstVisit_"]) })
        {
            string title = keys[0] + (keys[0] == "Box_SetUp_" ? "Title" : "Lead");
            string view = File.ReadAllText(Path.Combine(web, file));
            int scripts = Regex.Matches(view, "</script").Count, whole = 0, english = 0;
            foreach (var language in LanguageCatalog.All)
            {
                string page = PageLanguage.Fill(view, language, keys);
                var words = JsonSerializer.Deserialize<Dictionary<string, string>>(Data(page));
                string root = $"<html lang=\"{language.Tag}\" dir=\"{(language.IsRightToLeft ? "rtl" : "ltr")}\">";
                if (Regex.Matches(page, "</script").Count == scripts && page.Contains(root) && page.All(char.IsAscii)
                    && words.Count == keys.Sum(k => PlatformWords.BoxKeys(k).Count()) + 4
                    && words.All(w => w.Value == PageLanguage.Word(w.Key, language) && w.Value.Length > 0)) whole++;
                if (words[title] == PageLanguage.Word(title, LanguageCatalog.English)) english++;
                if (outDir != null) File.WriteAllText(Path.Combine(outDir, language.Tag + "-" + file), page);
            }
            Expect($"{file} in every language", whole, LanguageCatalog.All.Count);
            Console.WriteLine($"     {file}: {english} of {LanguageCatalog.All.Count} languages show the box's English");
            string evil = "</script><script>alert(1)</script><!--\"'&{0}<html lang=\"en\">";
            string filled = PageLanguage.Fill(view, LanguageCatalog.Find("ar"), new Dictionary<string, string> { ["k"] = evil });
            Expect($"{file} with a text that ends its element", Regex.Matches(filled, "</script").Count, scripts);
            Expect($"{file} reads that text back", JsonSerializer.Deserialize<Dictionary<string, string>>(Data(filled))["k"], evil);
            Expect($"{file} with neither place is left alone", PageLanguage.Fill("<html>", LanguageCatalog.English, keys), "<html>");
        }
    }

    /// <summary>The keys whose PadForge words name Windows, a PC or an input
    /// that only Windows has, in every language. The names are written in
    /// Latin letters in every translation but Windows, whose Persian, Kurdish
    /// and Telugu spellings PlatformWords replaces, so those three are read
    /// for them too.</summary>
    static void PlainWords()
    {
        string[] keys =
        {
            "Status_MidiCreateFailed_Format", "Status_MidiNotRunning_Format", "Review_SaveNotWritten",
            "Update_NoBuildForThisPc", "RemoteLink_StatusWrongMachine", "Dashboard_HeadTrackingFooter",
            "Dashboard_HeadTrackingDesc", "Dashboard_HeadTrackingEnable_Tooltip", "Extras_PageLine_HeadTracking",
            "Extras_Tile_HeadTracking", "Mapping_AxisRelative_Tooltip", "Dashboard_GameTelemetryDescription",
        };
        var named = new Regex(@"Windows|DirectInput|FreeTrack|OpenXR|Assetto Corsa|\bVR\b|(?<![A-Za-z])PCs?(?![A-Za-z])"
            + "|\u0648\u06cc\u0646\u062f\u0648\u0632|\u0648\u06cc\u0646\u062f\u06c6\u0632|\u0c35\u0c3f\u0c02\u0c21\u0c4b\u0c38\u0c4d",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        foreach (string key in keys)
        {
            var bad = new List<string>();
            foreach (var language in LanguageCatalog.All)
            {
                string text = PlatformWords.Of(key, language.Culture) ?? Strings.ResourceManager.GetString(key, language.Culture);
                if (string.IsNullOrEmpty(text) || named.IsMatch(text)) bad.Add(language.Tag);
            }
            Expect($"languages whose {key} names what the box has not", bad.Count, 0);
            if (bad.Count > 0) Console.WriteLine("     " + string.Join(" ", bad.Take(12)));
        }
    }

    static void Models()
    {
        PlatformWords.Apply();
        var words = new BluetoothWords();
        int raised = 0;
        words.PropertyChanged += (_, _) => raised++;
        // The Xbox 360 layout pick of a pad (Xbox360Layout.cs).
        var bar = new Xbox360LayoutBar(new PadForge.ViewModels.PadViewModel(0));
        var told = new List<string>();
        bar.PropertyChanged += (_, e) => told.Add(e.PropertyName);
        foreach (string tag in new[] { "en-US", "de", "ar", "ja" })
        {
            var language = LanguageCatalog.Find(tag);
            raised = 0;
            told.Clear();
            var before = bar.Choices;
            GC.Collect();
            Strings.ChangeCulture(language.Culture);
            Expect($"the two questions in {tag}", words.AuthorizeTitleFormat == PageLanguage.Word("Box_Bluetooth_PairAsk_Format", language)
                && words.ServiceTitleFormat == PageLanguage.Word("Box_Bluetooth_ConnectAsk_Format", language) && raised == 1, true);
            // Every text of the dialog has words, and none reads its key.
            var texts = typeof(BluetoothWords).GetProperties().Select(p => (p.Name, Text: p.GetValue(words) as string)).ToArray();
            Expect($"the pairing texts in {tag}", texts.Count(t => string.IsNullOrEmpty(t.Text) || t.Text.StartsWith("Box_", StringComparison.Ordinal)), 0);
            Expect($"a device with no name in {tag}", words.Unnamed == Strings.ResourceManager.GetString("Answer_Device_Unnamed", language.Culture), true);
            Expect($"the layout pick in {tag}", bar.Label == PageLanguage.Word("Box_Layout", language) && bar.Choices.Count == 2
                && bar.Choices[0].Name == PageLanguage.Word("Box_Layout_Alone", language)
                && bar.Choices[1].Name == PageLanguage.Word("Box_Layout_Four", language)
                && !ReferenceEquals(before, bar.Choices) && ReferenceEquals(bar.Choices, bar.Choices)
                && told.SequenceEqual(new[] { "Label", "Choices" }), true);
            Console.WriteLine($"     the pick in {tag}: {JsonSerializer.Serialize(new[] { bar.Label, bar.Choices[0].Name, bar.Choices[1].Name })}");
        }
        Strings.ChangeCulture(LanguageCatalog.English.Culture);
        Expect("English again", words.AuthorizeTitleFormat, "Let {0} pair with this device?");
    }
}
