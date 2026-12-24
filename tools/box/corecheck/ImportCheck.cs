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
using System.Text;
using System.Windows.Input;
using BoxModel;
using PadForge.Common.ConfigImport;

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
        Action<Stream> Elements(string within, params (string Name, int Count)[] some) => text =>
        {
            text.Write(Encoding.ASCII.GetBytes("<ProfileData>" + within));
            foreach (var (name, count) in some)
                for (int i = 0; i < count; i++) text.Write(Encoding.ASCII.GetBytes("<" + name + "/>"));
            // A text that ends in the middle is read up to there.
        };
        string Post(string entry, int length) => Send(Pack((entry, Zeros(length))));
        Is("a package with a text of 10 MB", Post("profile.xml", 10), "None");
        Is("one with a text of 17 MB", Post("profile.xml", 17), "Size");
        Is("one with a sound of 17 MB", Post("sounds/a.wav", 17), "None");
        Is("one with two texts of 10 MB", Send(Pack(("profile.xml", Zeros(10)), ("a.txt", Zeros(10)))), "Size");
        // The first text names a way of packing that does not exist.
        byte[] damaged = Pack(("a.txt", Zeros(1)), ("profile.xml", Zeros(17)));
        foreach (byte[] sign in new[] { new byte[] { 0x50, 0x4b, 3, 4 }, new byte[] { 0x50, 0x4b, 1, 2 } })
            damaged[damaged.AsSpan().IndexOf(sign) + (sign[2] == 3 ? 8 : 10)] = 0x63;
        Is("one with a damaged text before that of 17 MB", Send(damaged), "Size");
        Is("one of 17 MB with other bytes before it", Send(PackAfter("junk", ("profile.xml", Zeros(17)))), "Size");
        const string Pads = "<ProfilePadSettings>", Steps = "<ProfileMacros><Macro><Actions>";
        Is("a profile with 3,000 settings", Send(Pack(("profile.xml", Elements(Pads, ("PadSetting", 3000))))), "None");
        Is("one with 3,001", Send(Pack(("profile.xml", Elements(Pads, ("PadSetting", 3001))))), "Size");
        Is("one with 20,000 steps", Send(Pack(("profile.xml", Elements(Steps, ("Action", 20_000))))), "None");
        Is("one with 20,001", Send(Pack(("profile.xml", Elements(Steps, ("Action", 20_001))))), "Size");
        Is("one with 260,000 elements of 13 names", Send(Pack(("profile.xml", Elements(Steps, Enumerable.Range(0, 13).Select(i => ("E" + i, 20_000)).ToArray())))), "Size");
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
        Directory.Delete(folder, recursive: true);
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
        Packages();
        Kept();
        Names();
        if (OperatingSystem.IsLinux()) RunProgram();
        Console.WriteLine(s_failed == 0 ? "all hold" : s_failed + " failed");
        return s_failed == 0 ? 0 : 1;
    }
}
