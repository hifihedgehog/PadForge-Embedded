// CoreCheck --imports: files of other mapping programs that the box imports
// with PadForge's own translators (Common/ConfigImport), where the box stands
// in for a call of Windows' they make.
//
// A DSX profile names its keys as WPF does, and WPF's KeyInterop turns a name
// into Windows' code (model/shims/WpfShims.Drawing.cs). The two tables below
// are what KeyInterop answers on Windows 11, read there for every key and for
// every code. The DSX files are in the shape PadForge's own tests write them
// (DsxImportTests.cs). A profile's Run Program step, which starts a program on a
// PC, starts none on the box (model/shims/BoundaryShellLaunch.cs). Returns 0
// when all of it holds, else 1.
using System.Globalization;
using System.Runtime.InteropServices;
using System.Runtime.Loader;
using System.Text;
using System.Windows.Input;
using BoxModel;
using PadForge.Common.ConfigImport;
using PadForge.SteamWorkshop.Model;
using PadForge.SteamWorkshop.Translation;
using PadForge.SteamWorkshop.Vdf;
using Catalog = PadForge.Common.Input.HMaestroProfileCatalog;

static class ImportCheck
{
    /// <summary>KeyInterop.VirtualKeyFromKey on Windows: the code of the key
    /// at each value, from None on, two digits each.</summary>
    const string CodeOfKey =
        "00030809000C0D1314151718191B1C1D1E1F202122232425262728292A2B2C2D2E2F3031323334353637383941424344" +
        "45464748494A4B4C4D4E4F505152535455565758595A5B5C5D5F606162636465666768696A6B6C6D6E6F707172737475" +
        "767778797A7B7C7D7E7F80818283848586879091A0A1A2A3A4A5A6A7A8A9AAABACADAEAFB0B1B2B3B4B5B6B7BABBBCBD" +
        "BEBFC0C1C2DBDCDDDEDFE2E500F0F1F2F3F4F5F6F7F8F9FAFBFCFDFE00";

    /// <summary>KeyInterop.KeyFromVirtualKey on Windows: the key's value for
    /// each code from 0 to 255, two digits each.</summary>
    const string KeyOfCode =
        "00000001000000000203000005060000747678070809000A0B0C000D0E0F101112131415161718191A1B1C1D1E1F2021" +
        "22232425262728292A2B000000000000002C2D2E2F303132333435363738393A3B3C3D3E3F4041424344454647480049" +
        "4A4B4C4D4E4F505152535455565758595A5B5C5D5E5F606162636465666768696A6B6C6D6E6F70710000000000000000" +
        "727300000000000000000000000000007475767778797A7B7C7D7E7F808182838485868788898A8B00008C8D8E8F9091" +
        "929394000000000000000000000000000000000000000000000000959697989900009A00009B00000000000000000000" +
        "9D9E9FA0A1A2A3A4A5A6A7A8A9AAAB00";

    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : ": " + got + ", not " + wanted));
    }

    static string Row(int count, Func<int, int> answer)
    {
        var line = new StringBuilder();
        for (int i = 0; i < count; i++) line.Append(answer(i).ToString("X2"));
        return line.ToString();
    }

    /// <summary>A DSX profile whose left stick presses keys of its own, one
    /// for each direction <paramref name="directions"/> writes.</summary>
    static ForeignImportResult Dsx(string directions) => ForeignConfigImporter.Translate(Encoding.UTF8.GetBytes(
        "{\"profile_type\":\"CONTROLLER\",\"name\":\"Keys\",\"controller_general\":{\"ActiveVirtualDevice\":\"XBOX_360\"}," +
        "\"controller_sticks\":{\"ls_mode_updated\":\"STICK_TO_WASD\",\"ls_stick_to_wasd_control_scheme\":\"CUSTOM\"," + directions + "}}"), "Keys.dsx");

    static string Direction(string way, string type, string fields) =>
        "\"left_stick_to_keyboard_custom_" + way + "_direction\":{\"KeyboardMappingType\":\"" + type + "\"," + fields + "}";

    static string HotKey(string way, string modifier, string key) =>
        Direction(way, "HOTKEY", "\"ModifierKey\":\"" + modifier + "\",\"HotKey\":\"" + key + "\"");

    /// <summary>The keys the profile presses, by Windows' code: each row's
    /// with the half of the stick that presses it, then those that a macro
    /// holds. PadForge's rows know the left and the right Shift, Ctrl and Alt
    /// but not the ones of no side, which a DSX file names, and no media key
    /// (SteamInputVkTable.IsRowKey).</summary>
    static string Keys(ForeignImportResult r)
    {
        if (r.Refused) return "refused: " + r.RefusedKey;
        var rows = r.Profile.SlotMappingSets.Where(set => set?.Rows != null).SelectMany(set => set.Rows)
            .Where(row => row.Target?.StartsWith("KbmKey", StringComparison.Ordinal) == true)
            .Select(row => row.Target + "=" + string.Join(" ", row.Sources.Select(s => s.Descriptor + (s.Invert ? "-" : "+"))));
        var held = (r.Profile.Macros ?? Array.Empty<PadForge.Services.MacroData>()).SelectMany(m => m.Actions ?? Array.Empty<PadForge.Services.ActionData>())
            .Where(a => a.KeyCode != 0).Select(a => "macro " + a.KeyCode.ToString("X2") + " " + a.LatchDirection);
        return string.Join(", ", rows.OrderBy(text => text, StringComparer.Ordinal).Concat(held));
    }

    /// <summary>Packages as a page posts them, some of which unpack to
    /// more than a box has the memory for.</summary>
    static void Packages()
    {
        string folder = Path.Combine(Path.GetTempPath(), "import-check-folder-" + Environment.ProcessId);
        Transfers.Start(folder);
        string Send(byte[] file) => Transfers.Receive("a.pfprofile", _ => true, new MemoryStream(file), file.Length, default).GetAwaiter().GetResult().Why.ToString();
        byte[] PackAfter(string before, params (string Entry, Action<Stream> Write)[] texts)
        {
            var package = new MemoryStream();
            package.Write(Encoding.ASCII.GetBytes(before));
            using (var zip = new System.IO.Compression.ZipArchive(package, System.IO.Compression.ZipArchiveMode.Create, leaveOpen: true))
                foreach (var (entry, write) in texts)
                    using (var text = zip.CreateEntry(entry).Open()) write(text);
            return package.ToArray();
        }
        byte[] Pack(params (string Entry, Action<Stream> Write)[] texts) => PackAfter("", texts);
        Action<Stream> Zeros(int length) => text => { for (int i = 0; i < length; i++) text.Write(new byte[1 << 20]); };
        Action<Stream> Letters(int length) => text =>
        {
            var piece = new byte[1 << 20];
            piece.AsSpan().Fill((byte)'a');
            for (int i = 0; i < length; i++) text.Write(piece);
        };
        Action<Stream> Elements(string within, params (string Name, int Count)[] some) => text =>
        {
            text.Write(Encoding.ASCII.GetBytes("<ProfileData>" + within));
            foreach (var (name, count) in some)
                for (int i = 0; i < count; i++) text.Write(Encoding.ASCII.GetBytes("<" + name + "/>"));
            // A text that ends in the middle is read up to there.
        };
        string Post(string entry, int length) => Send(Pack((entry, Zeros(length))));
        Is("a package with a text of 10 MB", Post("a.txt", 10), "None");
        Is("one with a text of 17 MB", Post("a.txt", 17), "Size");
        Is("one with a sound of 17 MB", Post("sounds/a.wav", 17), "None");
        Is("one with two texts of 10 MB", Send(Pack(("a.json", Zeros(10)), ("a.txt", Zeros(10)))), "Size");
        Is("one with a profile's text of 64 MB and another text of 16", Send(Pack(("profile.xml", Letters(64)), ("a.txt", Zeros(16)))), "None");
        Is("one whose profile's text is in UTF-16", Send(Pack(("profile.xml", text => text.Write(Encoding.Unicode.GetBytes("<ProfileData/>"))))), "Size");
        Is("one with a profile's text of 65 MB", Send(Pack(("profile.xml", Letters(65)))), "Size");
        // PadForge writes the sound and icon packages of a profile into its
        // folder.
        Is("a profile that brings packages of 20 MB", Send(Pack(("packages/a.pfsounds", Zeros(20)), ("icons/b.pficons", Zeros(20)))), "None");
        Is("one that brings two of 300 MB", Send(Pack(("packages/a.pfsounds", Zeros(300)), ("icons/b.PFICONS", Zeros(300)))), "Size");
        Is("one that brings 200 empty ones", Send(Pack(Enumerable.Range(0, 200).Select(i => ("packages/" + i + ".pfsounds", Zeros(0))).ToArray())), "None");
        Is("one that brings 201", Send(Pack(Enumerable.Range(0, 201).Select(i => ("packages/" + i + ".pfsounds", Zeros(0))).ToArray())), "Size");
        // The first text names a way of packing that does not exist.
        byte[] damaged = Pack(("a.txt", Zeros(1)), ("profile.xml", Letters(65)));
        foreach (byte[] sign in new[] { new byte[] { 0x50, 0x4b, 3, 4 }, new byte[] { 0x50, 0x4b, 1, 2 } })
            damaged[damaged.AsSpan().IndexOf(sign) + (sign[2] == 3 ? 8 : 10)] = 0x63;
        Is("one with a damaged text before that of 65 MB", Send(damaged), "Size");
        Is("one of 65 MB with other bytes before it", Send(PackAfter("junk", ("profile.xml", Letters(65)))), "Size");
        const string Pads = "<ProfilePadSettings>", Steps = "<ProfileMacros><Macro><Actions>";
        Is("a profile with 3,000 settings", Send(Pack(("profile.xml", Elements(Pads, ("PadSetting", 3000))))), "None");
        Is("one with 3,001", Send(Pack(("profile.xml", Elements(Pads, ("PadSetting", 3001))))), "Size");
        Is("one with 20,000 steps", Send(Pack(("profile.xml", Elements(Steps, ("Action", 20_000))))), "None");
        Is("one with 20,001", Send(Pack(("profile.xml", Elements(Steps, ("Action", 20_001))))), "Size");
        Is("one with 2,020,000 elements of 101 names", Send(Pack(("profile.xml", Elements(Steps, Enumerable.Range(0, 101).Select(i => ("E" + i, 20_000)).ToArray())))), "Size");
        // As PadForge writes it.
        string Steps5000()
        {
            var profile = new PadForge.Services.ProfileData
            {
                Macros = [.. Enumerable.Range(0, 100).Select(m => new PadForge.Services.MacroData { Name = "Macro " + m, Actions = [.. Enumerable.Range(0, 50).Select(_ => new PadForge.Services.ActionData { KeyString = "{A}{B}" })] })],
            };
            using var file = new MemoryStream();
            PadForge.Common.ProfileTransfer.Export(profile, file);
            return Send(file.ToArray());
        }
        Is("a real one with 5,000 steps", Steps5000(), "None");
        // One value may hold 16 MB, in however many pieces.
        Action<Stream> Value(string before, string between, string after, params int[] pieces) => text =>
        {
            byte[] letters = Encoding.ASCII.GetBytes(new string('a', 1 << 20));
            text.Write(Encoding.ASCII.GetBytes("<ProfileData " + before));
            for (int i = 0; i < pieces.Length; i++)
            {
                if (i > 0) text.Write(Encoding.ASCII.GetBytes(between));
                for (int m = 0; m < pieces[i]; m++) text.Write(letters);
            }
            text.Write(Encoding.ASCII.GetBytes(after + "</ProfileData>"));
        };
        // .NET calls 4,096 blanks in a row a text (XmlTextReaderImpl.cs 5495-5510), so
        // these rows are shorter.
        Action<Stream> Blanks(int rows) => text =>
        {
            byte[] row = Encoding.ASCII.GetBytes(new string(' ', 4000) + "<!---->");
            text.Write(Encoding.ASCII.GetBytes("<ProfileData><Name>"));
            for (int i = 0; i < rows; i++) text.Write(row);
            text.Write(Encoding.ASCII.GetBytes("</Name></ProfileData>"));
        };
        string Holds(Action<Stream> text) => Send(Pack(("profile.xml", text)));
        Is("a value of 16 MB", Holds(Value("><Name>", "", "</Name>", 16)), "None");
        Is("one of 17", Holds(Value("><Name>", "", "</Name>", 17)), "Size");
        Is("two of 9", Holds(Value("><Name>", "</Name><Name>", "</Name>", 9, 9)), "None");
        Is("one of 18 that a comment divides", Holds(Value("><Name>", "<!---->", "</Name>", 9, 9)), "Size");
        Is("one of 18 that CDATA divides", Holds(Value("><Name>", "<![CDATA[<]]>", "</Name>", 9, 9)), "Size");
        Is("one of 17 in CDATA", Holds(Value("><Name><![CDATA[", "", "]]></Name>", 17)), "Size");
        Is("17 MB of blanks that comments divide", Holds(Blanks(4500)), "Size");
        Is("two of 9 with an element between them", Holds(Value("><Name>", "<Other/>", "</Name>", 9, 9)), "None");
        Is("an attribute of 17 MB", Holds(Value("Id='", "", "'>", 17)), "Size");
        Action<Stream> Attributes(int count) => text =>
        {
            text.Write(Encoding.ASCII.GetBytes("<ProfileData"));
            for (int i = 0; i < count; i++) text.Write(Encoding.ASCII.GetBytes(" a" + i + "=\"\""));
            text.Write(Encoding.ASCII.GetBytes("/>"));
        };
        Is("an element with 1,000 attributes", Holds(Attributes(1000)), "None");
        Is("one with 100,001", Holds(Attributes(100_001)), "Size");
        Is("a file that only begins as a package", Transfers.Receive("a.pfprofile", _ => true, new MemoryStream(Encoding.ASCII.GetBytes("PK and no more")), 14, default)
            .GetAwaiter().GetResult().Why.ToString(), "None");
        // The box keeps a second file of a name beside the first, under a
        // name that Linux takes: 255 bytes at most, and whole letters.
        foreach (var (what, letter, count) in new[] { ("letters", "a", 251), ("letters of two bytes", "\u00e9", 125), ("faces", "\U0001F600", 62) })
        {
            string name = string.Concat(Enumerable.Repeat(letter, count)) + ".png";
            File.WriteAllText(Path.Combine(folder, name), "");
            string second = Path.GetFileName(Transfers.FreePath(folder, name));
            string wanted = string.Concat(Enumerable.Repeat(letter, (255 - 8) / Encoding.UTF8.GetByteCount(letter))) + " (2).png";
            Is("a second file with a name of " + count + " " + what, second, wanted);
        }
        File.WriteAllText(Path.Combine(folder, "a.png"), "");
        Is("a second file with a short name", Path.GetFileName(Transfers.FreePath(folder, "a.png")), "a (2).png");
        Directory.Delete(folder, recursive: true);
    }

    /// <summary>A formula that a profile brings. PadForge reads one by
    /// recursion and bounds its depth (MappingExpression.cs, MostNested and
    /// MostDeep).</summary>
    static void Formulas()
    {
        string Reads(string formula) => PadForge.Engine.Common.Mapping.MappingExpression.Compile(formula).IsValid ? "it reads" : "refused";
        string Many(string text) => string.Concat(Enumerable.Repeat(text, 100_000));
        Is("a formula of 100 sources", Reads("max(" + string.Join(", ", Enumerable.Range(0, 100).Select(i => "s[" + i + "]")) + ")"), "it reads");
        Is("one with 100,000 brackets", Reads(Many("(") + "a" + Many(")")), "refused");
        Is("one with 100,000 brackets that nothing closes", Reads(Many("abs(")), "refused");
        Is("one with 100,000 signs", Reads(Many("-") + "a"), "refused");
        Is("one that adds 100,000 times", Reads("a" + Many("+a")), "refused");
        Is("one that adds 100,000 times to what stands in brackets", Reads("(a)" + Many("+a")), "refused");
        Is("one with 100,000 choices", Reads(Many("a ? a : ") + "a"), "refused");
        Is("one with 100,000 choices inside each other", Reads(Many("a ? ") + "a" + Many(" : a")), "refused");
        // What the translation of a Steam layout writes for an axis whose
        // inputs each need a second button (ConfigTranslator.FoldMaxAbs): of
        // the inputs whose button is down, the one that is pushed farthest.
        string[] inputs = [.. Enumerable.Range(0, 50).Select(i => "(s[" + 2 * i + "] * (s[" + (2 * i + 1) + "] != 0))")];
        string farthest = "max(" + string.Join(", ", inputs.Select(i => "abs(" + i + ")")) + ")", axis = inputs[^1];
        for (int i = inputs.Length - 2; i >= 0; i--) axis = "(abs(" + inputs[i] + ") >= " + farthest + " ? " + inputs[i] + " : " + axis + ")";
        var values = new float[100];
        (values[8], values[9]) = (0.5f, 1);
        (values[80], values[81]) = (-0.75f, 1);
        (values[60], values[61]) = (1, 0);
        var steam = PadForge.Engine.Common.Mapping.MappingExpression.Compile(axis);
        Is("an axis of a Steam layout with 50 inputs", steam.IsValid ? steam.Evaluate(values).ToString(CultureInfo.InvariantCulture) : steam.Error, "-0.75");
    }

    /// <summary>A DS4Windows profile whose first value has elements inside each
    /// other. .NET reads the text of an element by recursion.</summary>
    static void Nested()
    {
        string Imports(int deep) => ForeignConfigImporter.Translate(Encoding.UTF8.GetBytes("<DS4Windows><OutputContDevice>" +
            string.Concat(Enumerable.Repeat("<a>", deep)) + "DS4" + string.Concat(Enumerable.Repeat("</a>", deep)) +
            "</OutputContDevice></DS4Windows>"), "Nested.xml").Refused ? "refused" : "it imports";
        Is("a DS4Windows profile", Imports(0), "it imports");
        Is("one with 500,000 elements inside each other", Imports(500_000), "refused");
    }

    /// <summary>A controller preset that somebody sent can take bytes of an
    /// answer from a file that it names, also one far from the user's folder.
    /// The box takes none.</summary>
    static void Presets()
    {
        const string Preset = """
            {"id":"file-answer","name":"File answer","vendor":"Test","vid":"0x1209","pid":"0x0001","productString":"File answer",
             "manufacturerString":"Test","type":"gamepad","connection":"usb","backend":"usbip",
             "descriptor":"05010905A10185010509190129081500250175019508810285050600FF0901150026FF0075089508B102C0",
             "featureStubs":{"reports":[{"id":"0x05","size":9,"data":"050000000000000000",
               "patch":[{"at":1,"length":4,"encoding":"uint32-le","source":"file","key":"K"}]}]},
             "valueSources":{"file":{"kind":"keyedHexFile","roots":[{"knownFolder":"UserProfile","path":"../../../../../../../../dev"}],"path":"zero"}}}
            """;
        Is("a preset with an answer from a file", Catalog.CheckUserProfile(Preset) == null ? "it loads" : "refused", "it loads");
        Catalog.UserProfilesProvider = () => new[] { Preset };
        Catalog.Reload();
        var loaded = Catalog.GetProfileById("file-answer");
        var inner = (HIDMaestro.Internal.ControllerProfile)loaded?.GetType()
            .GetProperty("Inner", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic).GetValue(loaded);
        Is("the files its answers read", inner == null ? "no preset" : inner.FeatureStubs.Reports.Sum(r => r.Patch?.Count ?? 0).ToString(), "0");
    }

    /// <summary>The name a page saves a file under, as the save dialog
    /// was given it.</summary>
    static void Names()
    {
        string folder = Path.Combine(Path.GetTempPath(), "import-check-names-" + Environment.ProcessId);
        Transfers.Start(folder);
        string Saved(string suggested)
        {
            using var save = Transfers.ArmSave();
            new Microsoft.Win32.SaveFileDialog { FileName = suggested }.ShowDialog();
            return save.Name;
        }
        const string Kind = ".pfprofile";
        string emoji = char.ConvertFromUtf32(0x1F3AE);
        Is("a profile's name", Saved("Racing" + Kind), "Racing" + Kind);
        Is("one that is too long keeps its kind", Saved(new string('a', 130) + Kind), new string('a', 110) + Kind);
        Is("one cut at an emoji loses it whole", Saved(new string('a', 109) + emoji + "bcd" + Kind), new string('a', 109) + Kind);
        Is("one with a dot and no kind", Saved(new string('a', 130) + ". b c"), new string('a', 120));
        Directory.Delete(folder, recursive: true);
    }

    /// <summary>A posted file that the box keeps (PageRoot.Packages.cs).</summary>
    static void Kept()
    {
        string folder = Directory.CreateTempSubdirectory("import-check-kept").FullName;
        string posted = Path.Combine(folder, "posted"), kept = Path.Combine(folder, "kept");
        Directory.CreateDirectory(posted);
        string Post(string name, string text)
        {
            File.WriteAllText(Path.Combine(posted, name), text);
            return Path.Combine(posted, name);
        }
        string Keep(string name, string text, out bool made) => Path.GetFileName(PageRoot.Keep(Post(name, text), Path.GetExtension(name), kept, out made)) + (made ? " made" : " there");
        string In(string where) => string.Join(", ", Directory.GetFiles(where).Select(Path.GetFileName).Order(StringComparer.Ordinal));
        Is("a posted picture", Keep("a.png", "one", out _), "a.png made");
        Is("leaves its place, so there is no second copy", In(posted), "");
        Is("the same picture again", Keep("a.png", "one", out _), "a.png there");
        Is("another one of that name", Keep("a.png", "two", out _), "a (2).png made");

        // At the program's start those go that the settings do not name.
        string settings = Path.Combine(folder, "PadForge.xml"), umlaut = "gr" + (char)0xFC + "n.png";
        string Sweep()
        {
            PageRoot.SweepKept(kept, settings, line => Console.WriteLine("     " + line));
            return In(kept);
        }
        Keep("b & c.png", "three", out _);
        Keep("d.wav", "four", out _);
        Keep(umlaut, "five", out _);
        Keep("lost.png", "six", out _);
        string all = In(kept);
        Is("without settings nothing goes", Sweep(), all);
        const string Named = "<S><Action Icon=\"kept/b &amp; c.png\"><Sound>kept/d.wav</Sound></Action>" +
            "<Layouts>{\"i\":\"kept/gr\\u00FCn.png\"}</Layouts><Profile><Icon>kept/a (2).png</Icon></Profile>";
        File.WriteAllText(settings, Named);
        Is("nor with settings cut off in the middle", Sweep(), all);
        File.WriteAllText(settings, Named + "</S>");
        File.WriteAllText(settings + ".unreadable-20260101-000000", "");
        Is("nor beside settings PadForge could not read", Sweep(), all);
        File.Delete(settings + ".unreadable-20260101-000000");
        Is("with whole settings the ones nobody names go", Sweep(), "a (2).png, b & c.png, d.wav, " + umlaut);

        // The packages, themes and shells that lie beside the settings. A
        // profile that names one keeps it.
        string beside = Path.Combine(folder, "beside");
        Directory.CreateDirectory(beside);
        foreach (string name in new[] { "Bells.pfsounds", "Drums.pfsounds", "Coins.pficons", "Ocean.pftheme", "Dusk.PFTHEME", "Coral.pfshell", "Slate.pfshell", "box.json", "notes.txt" })
            File.WriteAllText(Path.Combine(beside, name), name);
        File.WriteAllText(settings, "<S><Pack Path=\"Bells.pfsounds\"/><Profile><Theme>Ocean.pftheme</Theme><Shell Path=\"Coral.pfshell\"/></Profile></S>");
        PageRoot.SweepPackages(beside, settings, line => Console.WriteLine("     " + line));
        Is("the packages, themes and shells nobody names go, and no other file", In(beside), "Bells.pfsounds, Coral.pfshell, Ocean.pftheme, box.json, notes.txt");
        Directory.Delete(folder, recursive: true);
    }

    /// <summary>What the box cannot do is told in the import's report
    /// (model/ImportNotes.cs), and DS4Windows' special actions reach the
    /// profiles that come after their file. The samples have the shape
    /// PadForge's own tests write them in (Ds4WindowsImportTests.cs,
    /// RewasdImportTests.cs and SteamRotationKeyTests.cs).</summary>
    static void NotHere()
    {
        string folder = Directory.CreateTempSubdirectory("import-check-here").FullName;
        string Post(string into, string name, string text)
        {
            Directory.CreateDirectory(Path.Combine(folder, into));
            File.WriteAllText(Path.Combine(folder, into, name), text);
            return Path.Combine(folder, into, name);
        }
        string Lines(TranslationReport report, params string[] about)
        {
            int Of(TranslationStatus status) => report.Entries.Count(e => e.Status == status);
            string counts = Of(TranslationStatus.Clean) == report.CleanCount && Of(TranslationStatus.Partial) == report.PartialCount
                && Of(TranslationStatus.Skipped) == report.SkippedCount ? "" : " with other counts";
            return string.Join(", ", report.Entries.Where(e => about.Any(a => e.Binding.Contains(a, StringComparison.Ordinal) || e.Emitted.Contains(a, StringComparison.Ordinal)))
                .Select(e => e.Status + " " + e.ReasonKey).Distinct().Order(StringComparer.Ordinal)) + counts;
        }

        const string Ds4 = "<?xml version=\"1.0\" encoding=\"utf-8\"?><DS4Windows app_version=\"3.2.19\" config_version=\"5\">";
        var read = ImportNotes.Read(Post("1", "Pointer.xml", Ds4 + "<TouchpadOutputMode>AbsoluteMouse</TouchpadOutputMode></DS4Windows>"));
        Is("DS4Windows' touchpad as an absolute mouse", Lines(read.Report, "Absolute mouse"), "Skipped Box_Import_NoPlace");

        const string Shooter = Ds4 + "<ProfileActions>Reload</ProfileActions></DS4Windows>";
        // Every DS4Windows profile brings a macro for the light bar.
        string Macros(ForeignImportResult from) => string.Join(", ", (from.Profile?.Macros ?? Array.Empty<PadForge.Services.MacroData>()).Select(m => m.Name).Where(n => n != "Lightbar"));
        read = ImportNotes.Read(Post("2", "Shooter.xml", Shooter));
        Is("a DS4Windows profile without its special actions names them", Lines(read.Report, "Reload") + " [" + Macros(read) + "]", "Skipped Import_Tr_ActionNotFound []");
        read = ImportNotes.Read(Post("3", "Actions.xml", "<Actions><Action Name=\"Reload\"><Trigger>Cross/L1</Trigger><Type>Macro</Type><Details>82/82</Details><Extras></Extras></Action></Actions>"));
        Is("Actions.xml by itself is read", read.RefusedKey, "Box_Import_ActionsKept");
        read = ImportNotes.Read(Post("4", "Shooter.xml", Shooter));
        Is("and the profile after it has them", Macros(read), "Reload");

        string Rewasd(string shifts, string mappings) => "{\"schemaVersion\":\"3.0\",\"appVersion\":\"9.3.2\",\"config\":{\"appName\":\"Test\",\"processNames\":[\"game.exe\"]}," +
            "\"devices\":{\"hardware\":[{\"id\":1,\"name\":\"gamepad\",\"convertToVirtual\":true},{\"id\":11,\"name\":\"keyboard\"},{\"id\":23,\"name\":\"mouse\"}]," +
            "\"virtual\":{\"gamepads\":[{\"id\":1,\"type\":\"360\"}]}},\"shifts\":" + shifts + ",\"masks\":[{\"id\":1,\"set\":[{\"deviceId\":1,\"buttonId\":1}]}],\"commands\":[],\"mappings\":" + mappings + "}";
        read = ImportNotes.Read(Post("5", "Unlock.rewasd", Rewasd("[{\"id\":1,\"type\":\"unlock\"}]", "[]")));
        Is("a layer of reWASD's that gives the keyboard and mouse back", Lines(read.Report, "unlock"), "Skipped Box_Import_OwnKeyboard");
        read = ImportNotes.Read(Post("6", "Region.rewasd", Rewasd("[]", "[{\"condition\":{\"mask\":{\"id\":1,\"activator\":{\"type\":\"single\",\"mode\":\"hold_until_release\"}}}," +
            "\"mouseRegion\":{\"x1\":0,\"y1\":0,\"x2\":800,\"y2\":600}}]")));
        Is("reWASD's mouse region", Lines(read.Report, "MouseLimitRegion"), "Skipped Box_Import_NoPlace");

        string Button(string name, string binding) => "\"" + name + "\" { \"activators\" { \"Full_Press\" { \"bindings\" { \"binding\" \"" + binding + ", , \" } } } }\n";
        var steam = ImportNotes.Settle(new ConfigTranslator().Translate(SteamInputConfig.FromVdf(VdfParser.Parse(
            "\"controller_mappings\"\n{\n\"version\" \"3\"\n\"title\" \"Here\"\n\"controller_type\" \"controller_ps4\"\n" +
            "\"group\"\n{\n\"id\" \"1\"\n\"mode\" \"mouse_region\"\n}\n" +
            "\"group\"\n{\n\"id\" \"2\"\n\"mode\" \"four_buttons\"\n\"inputs\"\n{\n" + Button("button_a", "controller_action SHOW_KEYBOARD") +
            Button("button_b", "controller_action MOUSE_POSITION 32768 32768 0") + Button("button_x", "xinput_button X") + "}\n}\n" +
            "\"preset\"\n{\n\"id\" \"0\"\n\"name\" \"Default\"\n\"group_source_bindings\"\n{\n\"1\" \"right_trackpad active\"\n\"2\" \"button_diamond active\"\n}\n}\n}\n")),
            new TranslationOptions { FileId = 42, PreferredLanguages = new[] { "english" } }));
        foreach (var e in steam.Report.Entries) Console.WriteLine("     " + e.Status + " " + e.ReasonKey + " | " + e.SourcePath + " | " + e.Binding + " | " + e.Emitted);
        Is("a Steam config's region on a trackpad", Lines(steam.Report, " Pointer "), "Skipped Box_Import_NoPlace");
        Is("its warp of the cursor", Lines(steam.Report, "MOUSE_POSITION"), "Skipped Box_Import_NoPlace");
        Is("its button for the keyboard on the screen", Lines(steam.Report, "SHOW_KEYBOARD"), "Skipped Box_Import_NoScreenKeyboard");
        Is("and its ordinary button", Lines(steam.Report, "xinput_button"), "Clean Workshop_Tr_RowEmitted");
        Directory.Delete(folder, recursive: true);
    }

    /// <summary>The picture of a crosshair, whose path comes with a profile.
    /// /dev/zero gives bytes without end and states no size.</summary>
    static void Pictures()
    {
        string file = Path.Combine(Path.GetTempPath(), "import-check-" + Environment.ProcessId + ".png");
        File.WriteAllBytes(file, Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=="));
        string Shows(string path) => PadForge.Common.Crosshairs.CrosshairPictures.Load(path) == null ? "no picture" : "a picture";
        Is("a crosshair's picture", Shows(file), "a picture");
        File.Delete(file);
        long before = GC.GetTotalAllocatedBytes(true);
        Is("a device in place of one", Shows("/dev/zero"), "no picture");
        long took = GC.GetTotalAllocatedBytes(true) - before >> 20;
        Is("  of which nothing is read", took < 64 ? "so" : took + " MB", "so");

        // Opening a pipe waits until somebody writes to it.
        string pipe = file + ".pipe";
        using (var made = System.Diagnostics.Process.Start("mkfifo", pipe)) made.WaitForExit();
        string Soon(Func<string> ask)
        {
            var asked = Task.Run(ask);
            return asked.Wait(5000) ? asked.Result : "it waits";
        }
        string Plays()
        {
            try { using var sound = BoxSound.OpenFile(pipe); }
            catch (InvalidDataException) { return "no sound"; }
            return "a sound";
        }
        Is("a pipe in place of one", Soon(() => Shows(pipe)), "no picture");
        Is("a pipe in place of a sound", Soon(Plays), "no sound");
        File.Delete(pipe);
    }

    /// <summary>A profile that somebody sent can hold a Run Program step, and
    /// the box must not run it. .NET itself runs the same program when it is
    /// asked to, which shows that the step names one that starts.</summary>
    static void RunProgram()
    {
        string mark = Path.Combine(Path.GetTempPath(), "import-check-" + Environment.ProcessId);
        string Made()
        {
            for (int i = 0; i < 20 && !File.Exists(mark); i++) Thread.Sleep(100);
            bool made = File.Exists(mark);
            File.Delete(mark);
            return made ? "it ran" : "nothing ran";
        }
        using (System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo { FileName = "/bin/touch", Arguments = mark, UseShellExecute = true })) { }
        Is("a program that .NET starts", Made(), "it ran");
        typeof(PadForge.Common.Input.InputManager).GetMethod("ExecuteRunProgramAction", System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic)
            .Invoke(null, new object[] { new PadForge.ViewModels.MacroAction { Type = PadForge.ViewModels.MacroActionType.RunProgram, ProgramPath = "/bin/touch", ProgramArgs = mark } });
        Is("the same program in a Run Program step", Made(), "nothing ran");
    }

    internal static int Run()
    {
        Is("the code of every key", Row(CodeOfKey.Length / 2, i => KeyInterop.VirtualKeyFromKey((Key)i)), CodeOfKey);
        Is("the key of every code", Row(KeyOfCode.Length / 2, i => (int)KeyInterop.KeyFromVirtualKey(i)), KeyOfCode);
        Is("codes past the table", KeyInterop.KeyFromVirtualKey(-1) + " " + KeyInterop.KeyFromVirtualKey(256) + " " +
            KeyInterop.VirtualKeyFromKey((Key)(-1)) + " " + KeyInterop.VirtualKeyFromKey((Key)173), "None None 0 0");

        string report = "";
        string Import(string directions)
        {
            try
            {
                var r = Dsx(directions);
                report = string.Join(", ", r.Report.Entries.Where(e => e.ReasonKey != null).Select(e => e.SourcePath + ": " + e.Binding).Distinct());
                return Keys(r);
            }
            catch (Exception e) { return "threw " + e.GetType().Name; }
        }
        Is("a letter, an arrow by its older name, a digit and a sign", Import(
            HotKey("up", "None", "F") + "," + HotKey("down", "None", "Prior") + "," + HotKey("left", "None", "D7") + "," + HotKey("right", "None", "OemComma")), "KbmKey21=Gamepad LeftStickY+, KbmKey37=Gamepad LeftStickX-, KbmKey46=Gamepad LeftStickY-, KbmKeyBC=Gamepad LeftStickX+");
        Is("a key with Ctrl and Shift", Import(HotKey("up", "Control, Shift", "F5")), "KbmKey74=Gamepad LeftStickY-, macro 11 On, macro 10 On, macro 10 Off, macro 11 Off");
        Is("three keys of a mix", Import(Direction("up", "MIX_MATCH", "\"MixMatchModifierKeys\":\"Alt\",\"MixMatchHotKey1\":\"Return\"," +
            "\"MixMatchHotKey2\":\"NumPad4\",\"MixMatchHotKey3\":\"None\"")), "KbmKey0D=Gamepad LeftStickY-, KbmKey64=Gamepad LeftStickY-, macro 12 On, macro 12 Off");
        Is("a key that a macro holds", Import(HotKey("up", "None", "VolumeUp")), "macro AF On, macro AF Off");
        Is("a name that is no key", Import(HotKey("up", "None", "Banana")), "");
        Console.WriteLine(report);
        Formulas();
        Nested();
        Presets();
        Packages();
        Kept();
        Names();
        if (OperatingSystem.IsLinux())
        {
            // A region is measured against the computer's screens.
            IntPtr windows = NativeLibrary.Load("libwinshim.so");
            AssemblyLoadContext.Default.ResolvingUnmanagedDll += (_, library) => library == "user32.dll" ? windows : IntPtr.Zero;
        }
        NotHere();
        if (OperatingSystem.IsLinux())
        {
            Pictures();
            RunProgram();
        }
        Console.WriteLine(s_failed == 0 ? "all hold" : s_failed + " failed");
        return s_failed == 0 ? 0 : 1;
    }
}
