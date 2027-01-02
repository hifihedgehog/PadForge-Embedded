// CoreCheck --shells: the controller shells as the page gets them
// (model/PageRoot.Shells.cs). A shell's look is made from files written here,
// and its key has to change with every part of it and with nothing else. A
// catalog made here stands for PadForge's own, and a folder made here for the
// packed 3D art. Then the program runs with settings of its own and a page that
// keeps what it is sent: files are posted, listed, picked, copied and removed,
// the ones that hold no shell are refused in PadForge's words, the builder
// (model/ShellBuilder.cs) makes a shell and changes it, and a slot keeps its
// shell over a restart. It needs the SDL library on LD_LIBRARY_PATH and no
// controller. Returns 0 when all of it holds, else 1.
#nullable disable
using System.Collections.Concurrent;
using System.Globalization;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using BoxModel;
using BoxModel.Channel;
using PadForge.Common;
using PadForge.Common.Shells;
using PadForge.Common.Themes;
using PadForge.Engine;
using PadForge.Resources.Strings;
using PadForge.Services;
using PadForge.ViewModels;
using SkiaSharp;

static class ShellCheck
{
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds, string saw = "it does not hold") => Is(what, holds ? "so" : saw, "so");

    internal static int Run()
    {
        CultureInfo.CurrentUICulture = new CultureInfo("en-US");
        CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        string assets = Directory.CreateTempSubdirectory("shellcheck").FullName, was = PageServer.AssetsRoot;
        PageServer.AssetsRoot = assets;
        Art(Directory.CreateDirectory(Path.Combine(assets, "models")).FullName);
        // The folders of the 2D view's art, by whose names PadForge knows
        // their colorways.
        foreach (string folder in new[] { "DS4", "DUALSENSEEDGE", "XBOX360", "XBOXONE", "XBOXSERIES" })
            Directory.CreateDirectory(Path.Combine(assets, "img", "2DModels", folder));
        try
        {
            Looks();
            List();
            Faults();
            Running();
        }
        finally
        {
            PageServer.AssetsRoot = was;
            Directory.Delete(assets, true);
        }
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    // ----- files ------------------------------------------------------------

    /// <summary>A small picture of the kind, another one for each number, and
    /// as long as asked for: what follows a picture's end is not read.</summary>
    static byte[] Png(int n, int length = 0) => Picture(SKEncodedImageFormat.Png, n, length);
    static byte[] Jpeg(int n, int length = 0) => Picture(SKEncodedImageFormat.Jpeg, n, length);

    static byte[] Picture(SKEncodedImageFormat kind, int n, int length = 0, int width = 8)
    {
        using var bitmap = new SKBitmap(width, 8);
        bitmap.Erase(new SKColor((byte)(n * 37), (byte)(n * 91 + 5), (byte)(200 - n)));
        using var data = bitmap.Encode(kind, 90);
        byte[] picture = data.ToArray(), bytes = new byte[Math.Max(length, picture.Length)];
        new Random(n).NextBytes(bytes);
        picture.CopyTo(bytes, 0);
        return bytes;
    }

    static byte[] Zip(params (string Name, byte[] Bytes)[] entries)
    {
        using var all = new MemoryStream();
        using (var zip = new ZipArchive(all, ZipArchiveMode.Create, leaveOpen: true))
            foreach (var (name, bytes) in entries)
                using (var entry = zip.CreateEntry(name).Open()) entry.Write(bytes);
        return all.ToArray();
    }

    static byte[] Json(string text) => Encoding.UTF8.GetBytes(text);

    const string Head = "\"padforgeShell\":1,\"family\":\"XboxSeries\"";
    static byte[] Colors(string name = "Plain", string more = "") => Json("{" + Head + ",\"name\":\"" + name + "\",\"colors\":{\"shell\":\"#6B4FA3\",\"back\":\"#1a1a1c\"" + more + "}}");

    static byte[] Pictures(byte[] front, byte[] back, byte[] layout, string onFront = "[\"shell\",\"back\"]") => Zip(
        ("shell.json", Json("{" + Head + ",\"name\":\"Pictures\",\"gloss\":0.25,\"front\":{\"picture\":\"front.png\",\"on\":" + onFront + "},\"back\":\"back.jpg\",\"layout\":\"layout.png\"}")),
        ("front.png", front), ("back.jpg", back), ("layout.png", layout));

    /// <summary>The packed art's lists as pack3d.py writes them, for a family
    /// with an atlas of 4 by 4 texels and one with a color for each
    /// part.</summary>
    static void Art(string folder)
    {
        File.WriteAllText(Path.Combine(folder, "appearances.json"),
            "{\"XboxSeries\":{\"ids\":[\"Carbon\",\"Porsche75th\"],\"keys\":[\"xboxseries\",\"xboxseries.porsche75th\"],\"names\":[\"Carbon Black\",\"Porsche 75th\"]}}");
        File.WriteAllText(Path.Combine(folder, "shells.json"), "{\"XboxSeries\":{\"base\":\"xboxseries\",\"body\":\"Body.jpg\",\"box\":[-80,80,-52,48],"
            + "\"regions\":\"regions.png\",\"detail\":\"detail.png\"},\"Xbox360\":{\"base\":\"xbox360\",\"body\":[15,0],\"box\":[-75,75,-60,40],\"parts\":[]}}");
        File.WriteAllBytes(Path.Combine(folder, "regions.png"), Gray(i => i < 8 ? 1 : 2));
        File.WriteAllBytes(Path.Combine(folder, "detail.png"), Gray(_ => 128));

        static byte[] Gray(Func<int, int> value)
        {
            var texels = new byte[4 * 4 * 4];
            for (int i = 0; i < 16; i++) (texels[i * 4], texels[i * 4 + 1], texels[i * 4 + 2], texels[i * 4 + 3]) = ((byte)value(i), (byte)value(i), (byte)value(i), 255);
            return ThemePicture.EncodePng(BitmapSource.Create(4, 4, 96, 96, PixelFormats.Bgra32, null, texels, 16));
        }
    }

    static string Sha(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();

    // ----- the look ---------------------------------------------------------

    static ShellLook Look(byte[] file) => ShellLook.Of(ShellFile.Parse(file));

    static string Text(ShellLook look)
    {
        string Side(ShellSide side) => side == null ? "none" : side.Url + " on " + string.Join(",", side.On);
        return string.Join(" ", look.Colors.Select(c => c[0] + "=" + c[1])) + " | " + look.Gloss.ToString(CultureInfo.InvariantCulture)
            + " | " + Side(look.Front) + " | " + Side(look.Back) + " | " + (look.Layout ?? "none") + " | " + (look.Signs ?? "none");
    }

    static void Looks()
    {
        const string Plain = "1=#6B4FA3 2=#1A1A1C 11=#6B4FA3";
        Is("colors alone", Text(Look(Colors())), Plain + " | 0 | none | none | none | none");
        Is("the letters' one color goes to each letter without its own", Text(Look(Colors(more: ",\"letters\":\"#c9c9cc\",\"letterB\":\"#FF0000\",\"signs\":\"#112233\""))),
            Plain + " 14=#112233 15=#C9C9CC 16=#FF0000 17=#C9C9CC 18=#C9C9CC 20=#112233 21=#112233 | 0 | none | none | none | none");
        byte[] front = Png(1), back = Jpeg(2), layout = Png(3);
        var look = Look(Pictures(front, back, layout));
        const string At = "/shell-picture/";
        Is("pictures from the front, from the back and in the atlas' layout", Text(look), $" | 0.25 | {At}{Sha(front)} on 1,2 | {At}{Sha(back)} on 2 | {At}{Sha(layout)} | none");
        byte[] signs = Png(5);
        Is("a picture of the signs", Text(Look(Zip(("shell.json", Json("{" + Head + ",\"signs\":\"signs.png\"}")), ("signs.png", signs)))), $" | 0 | none | none | none | {At}{Sha(signs)}");
        Is("a picture on no region is none", Text(Look(Pictures(front, back, layout, "[]"))), $" | 0.25 | none | {At}{Sha(back)} on 2 | {At}{Sha(layout)} | none");
        // PadForge puts nothing on for a shell with a picture it cannot read.
        Is("a shell with bytes no browser takes for a picture changes nothing", Text(Look(Pictures(Json("front"), back, layout))), " | 0 | none | none | none | none");
        Is("  nor one whose layout is none", Text(Look(Pictures(front, back, Json("layout")))), " | 0 | none | none | none | none");
        Is("the key is 16 digits", look.Key.Length == 16 && look.Key.All(char.IsAsciiHexDigitLower), look.Key);

        // Each part alone makes another key, and the rest of the file none.
        ShellDefinition Shell(Action<ShellDefinition> change = null)
        {
            var shell = ShellFile.Parse(Pictures(front, back, layout));
            shell.Colors = ShellFile.Parse(Colors(more: ",\"letters\":\"#C9C9CC\"")).Colors;
            change?.Invoke(shell);
            return shell;
        }
        ShellPicture Side(byte[] bytes, params string[] on) => new() { Bytes = bytes, Name = "x.png", On = on };
        string key = ShellLook.Of(Shell()).Key;
        var parts = new (string What, Action<ShellDefinition> Change)[]
        {
            ("the gloss", s => s.Gloss = 0.26),
            ("a color", s => s.Colors = ShellFile.Parse(Colors(more: ",\"letters\":\"#C9C9CD\"")).Colors),
            ("a color more", s => s.Colors = ShellFile.Parse(Colors(more: ",\"letters\":\"#C9C9CC\",\"signs\":\"#C9C9CC\"")).Colors),
            ("no color", s => s.Colors = null),
            ("the front's picture", s => s.Front = Side(Png(4), "shell", "back")),
            ("where the front lies", s => s.Front = Side(front, "shell")),
            ("no front", s => s.Front = null),
            ("the back's picture", s => s.Back = Side(Png(4), "back")),
            ("where the back lies", s => s.Back = Side(back, "shell")),
            ("no back", s => s.Back = null),
            ("front and back the other way round", s => (s.Front, s.Back) = (s.Back, s.Front)),
            ("the layout's picture", s => s.LayoutBytes = Png(4)),
            ("no layout", s => s.LayoutBytes = null),
            ("the signs' picture", s => s.SignsBytes = Png(5)),
            ("the layout's picture as the signs'", s => (s.LayoutBytes, s.SignsBytes) = (null, layout)),
        };
        var keys = parts.Select(p => ShellLook.Of(Shell(p.Change)).Key).ToArray();
        for (int i = 0; i < parts.Length; i++) Is("another key for " + parts[i].What, keys[i] != key, "the same key");
        Is("and each has its own", keys.Distinct().Count().ToString(), parts.Length.ToString());
        Is("the same key for the same shell under another name", ShellLook.Of(Shell(s => (s.Name, s.Author, s.About, s.Id, s.Path) = ("Other", "Somebody", "Theirs", "file:x", "/x"))).Key, key);
        Is("and for regions in another order", ShellLook.Of(Shell(s => s.Front = Side(front, "back", "SHELL", "back"))).Key, key);
        Is("and from a file read again", ShellLook.Of(ShellFile.Parse(ShellFile.Serialize(Shell()))).Key, key);
        CultureInfo.CurrentCulture = new CultureInfo("de-DE");
        Is("and where numbers have a comma", ShellLook.Of(Shell()).Key, key);
        CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        Is("a shell with nothing in it has a look", Text(Look(Json("{" + Head + ",\"name\":\"None\"}"))), " | 0 | none | none | none | none");
        foreach (string family in ShellRegions.Families)
            Is("the family " + family + " is one", Text(Look(Json("{\"padforgeShell\":1,\"family\":\"" + family.ToLowerInvariant() + "\",\"colors\":{\"dpad\":\"#010203\"}}"))), "5=#010203 | 0 | none | none | none | none");
    }

    // ----- the list ---------------------------------------------------------

    static string Text(ShellsShown shown) => string.Join(" | ", shown.Families.Where(f => f.Choices.Count > 0).Select(f => f.Family + ": "
        + string.Join(", ", f.Choices.Select(c => c.Id + (c.IsFile ? " (file)" : "") + (c.Look == null ? " " + (c.Note ?? "its own") : "")))));

    static void List()
    {
        ShellDefinition Own(string id, string family)
        {
            var shell = ShellFile.Parse(Pictures(Png(100 + id.Length), Jpeg(2), Png(3)));
            (shell.Id, shell.Family, shell.Name) = (id, family, id);
            return shell;
        }
        ShellDefinition purple = Own("AstralPurple", "XboxSeries"), pink = Own("NovaPink", "DualSense"), red = Own("Red", "XboxSeries");
        var files = new List<ShellDefinition> { new() { Id = "file:Gone.pfshell", Family = "DualSense", Name = "Gone", Fault = ShellFault.Missing } };
        var catalog = new Dictionary<string, ShellDefinition[]> { ["DualSense"] = [pink], ["XboxSeries"] = [purple, red] };
        int read = 0;
        ShellsShown Now(ShellsShown before) => ShellsShown.Now(before,
            family => (family == "XboxSeries" ? new[] { new ColorwayChoice("Carbon", "Carbon Black", ColorwayGroup.Colors) } : [])
                .Concat((catalog.TryGetValue(family, out var shells) ? shells : []).Select(s => new ColorwayChoice(s.Id, s.Name, ColorwayGroup.Editions)))
                .Concat(files.Where(f => f.Family == family).Select(f => new ColorwayChoice(f.Id, f.Name, ColorwayGroup.Yours, ColorwayChoices.FaultText(f.Fault), f.Fault))),
            (family, id) =>
            {
                if (id == "Carbon") return null;
                if (!ShellCatalog.IsUserId(id)) read++;
                return catalog[family].Concat(files).First(s => s.Id == id);
            });
        var first = Now(ShellsShown.None);
        Is("the families in PadForge's order, each with its colorways", Text(first),
            "XboxSeries: Carbon its own, AstralPurple, Red | DualSense: NovaPink, file:Gone.pfshell (file) File not found");
        Is("each under its heading", string.Join(", ", first.Families[0].Choices.Concat(first.Families.First(f => f.Family == "DualSense").Choices).Select(c => c.Kind + " " + c.Group)),
            "Colors Colors, Editions Special Editions, Editions Special Editions, Editions Special Editions, Yours Your Colorways");
        Is("each shell is read once", read.ToString(), "3");
        Is("pictures of shells inside PadForge are given out", OfferedShellPictures.TryGet(Sha(Png(100 + "AstralPurple".Length)), out _, out string type) ? type : "none", "image/png");
        catalog["XboxSeries"] = [Own("Green", "XboxSeries"), purple];
        read = 0;
        var second = Now(first);
        Is("a shell that stayed is the object the page has", ReferenceEquals(second.Families[0].Choices[2], first.Families[0].Choices[1])
            && ReferenceEquals(second.Families[0].Choices[0], first.Families[0].Choices[0]) && !ReferenceEquals(second.Families[0].Choices[1], first.Families[0].Choices[2]) && read == 1);
        CultureInfo.CurrentUICulture = new CultureInfo("de-DE");
        var german = Now(second);
        Is("another language has its own words over the same look", german.Families[0].Choices[0].Group != second.Families[0].Choices[0].Group
            && ReferenceEquals(german.Families[0].Choices[1].Look, second.Families[0].Choices[1].Look));
        CultureInfo.CurrentUICulture = new CultureInfo("en-US");
        files[0] = Own("file:Gone.pfshell", "DualSense");
        Is("a file that is read again is another", Text(Now(second)), "XboxSeries: Carbon its own, Green, AstralPurple | DualSense: NovaPink, file:Gone.pfshell (file)");
        Is("one that left takes its picture along", OfferedShellPictures.TryGet(Sha(Png(100 + "Red".Length)), out _, out _) ? "given out" : "none", "none");

        // The colorways inside PadForge, as the program lists them.
        long held = GC.GetTotalMemory(true);
        var clock = System.Diagnostics.Stopwatch.StartNew();
        var own = ShellsShown.Now(ShellsShown.None);
        long took = clock.ElapsedMilliseconds;
        held = GC.GetTotalMemory(true) - held;
        Is("every family is listed", string.Join(" ", own.Families.Select(f => f.Family)), string.Join(" ", ShellRegions.Families));
        // Their pictures are many megabytes, and the looks some hundred bytes each.
        Is("no picture of theirs is held", held < 2 << 20 ? "none" : $"{held >> 20} MB", "none");
        Is("a colorway's tip is its story", string.Join(" ", own.Families.SelectMany(f => f.Choices.Where(c => !c.IsFile
            && (c.Tip ?? "") != (ColorwayChoices.StoryOf(f.Family, c.Id) ?? "")).Select(c => f.Family + " " + c.Id))), "");
        Is("one look of each family is the controller's own", string.Join(" ", own.Families.Select(f => string.Join("+", f.Choices.Where(c => c.IsOwn).Select(c => c.Id)))),
            string.Join(" ", own.Families.Select(f => PadForge.Models3D.ControllerModelBase.FirstAppearance(f.Family).Id)));
        Is("a number in a name counts as a number", string.Join(", ", ColorwayChoices.For("XboxSeries").Select(c => c.Name).Where(n => n.StartsWith("Halo", StringComparison.Ordinal)).Take(3)) is { Length: > 0 } halo
            && own.Families.First(f => f.Family == "XboxSeries").Choices.Select(c => c.Name).Where(n => n.StartsWith("Halo", StringComparison.Ordinal)).Take(3).SequenceEqual(halo.Split(", ")));
        Is("the 2D view's lists are PadForge's", string.Join(" | ", own.Drawn.Select(f => f.Folder + ": " + string.Join(", ", f.Choices.Select(c => c.Name + (c.IsOwn ? "*" : ""))))),
            string.Join(" | ", new Colorways2DRoot().Folders.Select(f => f.Folder + ": " + string.Join(", ", ColorwayChoices.For2D(f.FamilyKey, f.Folder, null).Select(c => c.Name + (c.IsOwn ? "*" : ""))))));
        Is("  each with the art's first colorway as the controller's own", own.Drawn.Count > 0 && own.Drawn.All(f => f.Choices.Count(c => c.IsOwn) == 1
            && f.Choices.First(c => c.IsOwn).Id == new Colorways2DRoot().Folders.First(a => a.Folder == f.Folder).Set[0].Id));
        int listed = 0;
        void Given(ShellsShown from)
        {
            foreach (var shown in from.Families)
                foreach (var choice in shown.Choices)
                    foreach (string url in new[] { choice.Look?.Front?.Url, choice.Look?.Back?.Url, choice.Look?.Layout, choice.Look?.Signs }.Where(u => u != null))
                        if (!OfferedShellPictures.TryGet(url[PageServer.ShellPicturePath.Length..], out byte[] bytes, out _) || PageServer.ShellPicturePath + Sha(bytes) != url)
                            Is($"{shown.Family} {choice.Id}'s picture {url}", "none", "given out");
        }
        Given(own);
        foreach (var shown in own.Families)
        {
            string family = shown.Family;
            var shells = ShellCatalog.List(family).Select(l => l.Id).Where(id => !PadForge.Models3D.ControllerModelBase.HasOwnAppearance(family, id)).ToArray();
            listed += shells.Length;
            Is($"{family}'s colorways, {shells.Length} of them shells", string.Join(" ", shown.Choices.Select(c => c.Id)), string.Join(" ", ColorwayChoices.For(family).Select(c => c.Id)));
            Is("  each shell with a look", string.Join(" ", shown.Choices.Where(c => c.Look != null).Select(c => c.Id).Order()), string.Join(" ", shells.Order()));
        }
        Is("a look the model brings itself is listed under its kind", string.Join(", ", own.Families[0].Choices.Where(c => c.Id is "Carbon" or "Porsche75th").Select(c => c.Id + " " + c.Kind)), "Carbon Colors, Porsche75th Editions");
        Console.WriteLine($"     {listed} shells inside PadForge, read in {took} ms, {held / 1024} KB held");

        // From one start to the next their looks lie in a file.
        string folder = Directory.CreateTempSubdirectory("shellcheck").FullName, file = Path.Combine(folder, KeptLooks.Name), all = Looks(own);
        static string Looks(ShellsShown shown) => JsonSerializer.Serialize(shown.Families.Select(f => f.Choices.Select(c => new { c.Id, c.Look })));
        (string Looks, long MB) Start(string at)
        {
            long asked = GC.GetTotalAllocatedBytes(true);
            string looks = Looks(ShellsShown.First(at));
            return (looks, GC.GetTotalAllocatedBytes(true) - asked >> 20);
        }
        var start = Start(folder);
        Is("the first start reads every shell", start.Looks == all && start.MB > 100, $"{start.MB} MB");
        string left = File.ReadAllText(file);
        start = Start(folder);
        Is("the next one has the same looks from the file", start.Looks == all && start.MB < 20, $"{start.MB} MB");
        Given(ShellsShown.First(folder));
        string build = typeof(ShellCatalog).Module.ModuleVersionId.ToString();
        foreach (var (what, text) in new[] { ("another build's", left.Replace(build, Guid.Empty.ToString()).Replace("\"Gloss\":", "\"Gloss\":1")), ("a broken one", left[..(left.Length / 2)]), ("an empty one", "") })
        {
            File.WriteAllText(file, text);
            Is(what + " is not used, and made anew", Start(folder).Looks == all && File.ReadAllText(file) == left && text != left);
        }
        Directory.Delete(folder, true);
        Is("without the folder the shells are read", Start(folder).Looks == all && Start(null).Looks == all && !Directory.Exists(folder));
    }

    /// <summary>The files that are no shell, each with PadForge's
    /// fault.</summary>
    static readonly (string What, Func<byte[]> Bytes, ShellFault Fault)[] s_bad =
    {
        ("a zip cut off in the middle", () => Pictures(Png(1), Jpeg(2), Png(3))[..200], ShellFault.NotAShell),
        ("a zip without its settings", () => Zip(("front.png", Png(1))), ShellFault.NotAShell),
        ("a zip without a picture it names", () => Zip(("shell.json", Json("{" + Head + ",\"front\":\"front.png\"}"))), ShellFault.NotAShell),
        ("a picture that is none", () => Pictures([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4], Jpeg(2), Png(3)), ShellFault.NotAShell),
        ("a picture too long to be painted", () => Pictures(Png(1), Picture(SKEncodedImageFormat.Png, 2, width: ShellComposer.LongestSide + 1), Png(3)), ShellFault.NotAShell),
        ("broken settings", () => Json("{" + Head + ",\"colors\":{\"shell\":"), ShellFault.NotAShell),
        ("a color that is none", () => Json("{" + Head + ",\"colors\":{\"shell\":\"blue\"}}"), ShellFault.NotAShell),
        ("another program's file", () => Json("{\"padforgeTheme\":1,\"name\":\"Ocean\"}"), ShellFault.NotAShell),
        ("nothing", () => [], ShellFault.NotAShell),
        ("a file of a later version", () => Json("{\"padforgeShell\":2,\"family\":\"XboxSeries\",\"name\":\"Later\"}"), ShellFault.OtherVersion),
        ("a controller nobody knows", () => Json("{\"padforgeShell\":1,\"family\":\"Pippin\",\"name\":\"Pippin\"}"), ShellFault.OtherVersion),
        ("a picture over the limit", () => Pictures(Png(1, (int)ShellFile.MaxPictureBytes + 1), Jpeg(2), Png(3)), ShellFault.NotAShell),
        ("a file over the limit", () => Pictures(Png(1, 9 << 20), Jpeg(2, 9 << 20), Png(3, 9 << 20)), ShellFault.Unreadable),
        ("settings over the limit", () => Json("{" + Head + ",\"about\":\"" + new string('a', ShellFile.MaxManifestBytes) + "\"}"), ShellFault.NotAShell),
    };

    static void Faults()
    {
        string folder = Directory.CreateTempSubdirectory("shellcheck").FullName;
        foreach (var (what, bytes, fault) in s_bad)
        {
            string file = Path.Combine(folder, "Bad.pfshell");
            File.WriteAllBytes(file, bytes());
            Is("read from a file, " + what, ShellFile.Read(file).Fault.ToString(), fault.ToString());
        }
        Is("a file that is not there", ShellFile.Read(Path.Combine(folder, "None.pfshell")).Fault.ToString(), "Missing");
        // One that changed is read on a thread of the pool, where its pictures
        // are opened on a thread of their own.
        string good = Path.Combine(folder, "Good.pfshell");
        File.WriteAllBytes(good, Pictures(Png(1), Jpeg(2), Png(3)));
        Is("a file with pictures", ShellFile.Read(good).Fault.ToString(), "None");
        Is("  and on a thread of the pool", Task.Run(() => ShellFile.Read(good)).Result.Fault.ToString(), "None");
        Directory.Delete(folder, true);
    }

    // ----- the running program ----------------------------------------------

    static CoreHost s_host;
    static PageRoot s_root;
    static readonly ConcurrentQueue<string> s_said = new();

    const BindingFlags Inner = BindingFlags.Instance | BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public;
    static T Field<T>(object of, string name) => (T)of.GetType().GetField(name, Inner).GetValue(of);

    /// <summary>Runs a step on the model's thread and waits for it.</summary>
    static T On<T>(Func<T> step)
    {
        var done = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        s_host.Post(() =>
        {
            try { done.SetResult(step()); }
            catch (Exception e) { done.SetException(e); }
        });
        if (!done.Task.Wait(TimeSpan.FromSeconds(30))) throw new TimeoutException("the model's thread did not come back");
        return done.Task.Result;
    }

    /// <summary>A page that is connected and keeps what it is sent.</summary>
    sealed class Page : IDisposable
    {
        readonly List<string> _got = new();
        readonly CoreSession _session;

        internal Page()
        {
            _session = s_host.Open(text => { lock (_got) _got.Add(text); return true; });
            On(() => true);
        }

        internal int Count { get { lock (_got) return _got.Count; } }
        internal string[] After(int count) { lock (_got) return _got.Skip(count).ToArray(); }

        internal void Call(object on, string command, object arg = null)
        {
            long id = On(() => Field<ObjectIds>(s_host, "_ids").Of(on));
            _session.Receive(JsonSerializer.Serialize(new { op = "invoke", id, command, arg }));
            On(() => true);
        }

        internal void Set(object on, string prop, object value)
        {
            long id = On(() => Field<ObjectIds>(s_host, "_ids").Of(on));
            _session.Receive(JsonSerializer.Serialize(new { op = "set", id, prop, value }));
            On(() => true);
        }

        /// <summary>Posts a file and hands it to a call.</summary>
        internal void Take(object on, string command, string name, byte[] bytes) => Call(on, command, new { token = Post(name, bytes), family = "XboxSeries" });

        internal static string Post(string name, byte[] bytes)
        {
            var (token, why) = Transfers.Receive(name, _ => true, new MemoryStream(bytes), bytes.Length, default).GetAwaiter().GetResult();
            return token ?? throw new InvalidOperationException(name + " was refused: " + why);
        }

        internal void Add(PadViewModel pad, string name, byte[] bytes) => Take(pad, "AddShell_Click", name, bytes);

        public void Dispose() { _session.Dispose(); On(() => true); }
    }

    [DllImport("libc")]
    static extern int setenv(string name, string value, int overwrite);

    static readonly string Beside = AppDomain.CurrentDomain.BaseDirectory;

    static string InFolder() => string.Join(", ", Directory.GetFiles(Beside, "*.pfshell").Select(Path.GetFileName).Order(StringComparer.Ordinal));

    /// <summary>The user's files as the page lists them.</summary>
    static string Listed() => On(() => string.Join(", ", s_root.Shells.Families.SelectMany(f => f.Choices.Where(c => c.IsFile)
        .Select(c => f.Family + " " + c.Id + " " + (c.Note ?? (c.Look == null ? "no look" : "shown"))))));

    /// <summary>A file's entry in the list.</summary>
    static ShellChoice Entry(string id) => On(() => s_root.Shells.Families.SelectMany(f => f.Choices).FirstOrDefault(c => c.Id == id));

    static PadViewModel Pad() => On(() => s_root.Pads[0]);
    static string Picked(string family = "XboxSeries", int pad = 0) => On(() => s_root.Pads[pad].GetModelAppearance(family)) ?? "none";
    static PadForge.Views.ConfirmDialog Asks() => On(() => s_root.Main.Settings.ConfirmDialog);

    static bool Starts(string folder)
    {
        s_host = new CoreHost(() => new CheckGadget(), folder, s_said.Enqueue);
        bool runs = s_host.Start(TimeSpan.FromMinutes(1));
        s_root = Field<PageRoot>(s_host, "_root");
        return runs && s_root != null && Until(() => On(() => !Field<bool>(s_root, "_shellsWait")));
    }

    static bool Until(Func<bool> holds)
    {
        var clock = System.Diagnostics.Stopwatch.StartNew();
        while (!holds())
        {
            if (clock.Elapsed > TimeSpan.FromSeconds(20)) return false;
            System.Threading.Thread.Sleep(20);
        }
        return true;
    }

    static void Running()
    {
        string sdl = Environment.GetEnvironmentVariable("LD_LIBRARY_PATH")?.Split(':').Select(d => Path.Combine(d, "libSDL3.so.0")).FirstOrDefault(File.Exists);
        if (sdl == null)
        {
            Is("the running program", "no libSDL3.so.0 on LD_LIBRARY_PATH", "one");
            return;
        }
        // Settings of its own, since those of a box may lie beside the program.
        string folder = Directory.CreateTempSubdirectory("shellcheck").FullName, winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        Environment.SetEnvironmentVariable(SettingsService.BenchSettingsFileVariable, Path.Combine(folder, "PadForge.xml"));
        int before = s_failed;
        // SDL wants a video driver, and reads the variable from the C library.
        setenv("SDL_VIDEO_DRIVER", "dummy", 1);
        BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, s_said.Enqueue, _ => { });
        try
        {
            Is("the program starts", Starts(folder));
            using (var page = new Page())
            {
                Files(page);
                Build(page);
            }
            s_host.Stop(TimeSpan.FromSeconds(30));
            Is("the program starts again", Starts(folder));
            Again();
        }
        catch (Exception e) { Is("the running program", e.ToString(), "no error"); }
        finally
        {
            s_host.Stop(TimeSpan.FromSeconds(30));
            Environment.SetEnvironmentVariable(SettingsService.BenchSettingsFileVariable, null);
            foreach (string file in Directory.GetFiles(Beside, "Check*.pfshell")) File.Delete(file);
            Directory.Delete(folder, true);
            if (s_failed > before) foreach (string l in s_said.TakeLast(40)) Console.WriteLine("     | " + l);
        }
    }

    static void Files(Page page)
    {
        // Two pads, so one can go on naming what the other took off.
        On(() =>
        {
            Field<BoxCore>(s_host, "_core").CreateController(VirtualControllerType.Xbox, Guid.Empty);
            Field<BoxCore>(s_host, "_core").CreateController(VirtualControllerType.Xbox, Guid.Empty);
            return true;
        });
        var pad = Pad();
        Is("no file to begin with", InFolder() + Listed(), "");

        int count = page.Count;
        page.Add(pad, "Check.pfshell", Colors("Check"));
        Is("a posted file is kept beside the program", InFolder(), "Check.pfshell");
        Is("and listed", Listed(), "XboxSeries file:Check.pfshell shown");
        Is("and picked on the pad that added it", Picked() + ", " + Picked(pad: 1), "file:Check.pfshell, none");
        Is("the page hears of the list", page.After(count).Any(m => m.Contains("\"prop\":\"Shells\"", StringComparison.Ordinal)));
        var family = Graph().GetProperty("Shells").GetProperty("Families").EnumerateArray().First(f => f.GetProperty("Family").GetString() == "XboxSeries").GetProperty("Choices");
        Is("another page gets it whole", Plain(family[family.GetArrayLength() - 1]), "{\"Id\":\"file:Check.pfshell\",\"Name\":\"Check\",\"Kind\":\"Yours\",\"Group\":\"Your Colorways\",\"Note\":null,\"Tip\":null,"
            + "\"IsFile\":true,\"IsOwn\":false,\"Look\":{\"Key\":\"" + Look(Colors()).Key + "\",\"Gloss\":0,\"Colors\":[[1,\"#6B4FA3\"],[2,\"#1A1A1C\"],[11,\"#6B4FA3\"]],"
            + "\"Front\":null,\"Back\":null,\"Layout\":null,\"Signs\":null}}");
        var carbon = family.EnumerateArray().First(c => c.GetProperty("IsOwn").GetBoolean());
        Is("  with the controller's own look", string.Join(", ", carbon.EnumerateObject().Where(p => p.Name is not ("$id" or "$type" or "Tip")).Select(p => p.Name + " " + p.Value)),
            "Id Carbon, Name Carbon Black, Kind Colors, Group Colors, Note , IsFile False, IsOwn True, Look ");

        // A file's author and what the author wrote about it are its tip, and
        // the folder it is kept in is none.
        page.Add(pad, "CheckWhose.pfshell", Json("{" + Head + ",\"name\":\"Whose\",\"author\":\"Somebody\",\"about\":\"Theirs\",\"colors\":{\"shell\":\"#102030\"}}"));
        Is("a file tells what its maker wrote", Entry("file:CheckWhose.pfshell")?.Tip, "Somebody" + Environment.NewLine + "Theirs");
        Is("  and one without any words tells no folder", Entry("file:Check.pfshell")?.Tip ?? "none", "none");
        page.Call(pad, "RemoveShell_Click", new { family = "XboxSeries", id = "file:CheckWhose.pfshell" });
        Yes();
        page.Call(pad, "AppearancePicker_SelectionChanged", new { family = "XboxSeries", id = "file:Check.pfshell" });
        Is("  and is gone again", InFolder() + " | " + Listed() + " | " + Picked(), "Check.pfshell | XboxSeries file:Check.pfshell shown | file:Check.pfshell");

        page.Add(pad, "Check.pfshell", Colors("Check"));
        Is("the same file again is the same one", InFolder() + " | " + Listed(), "Check.pfshell | XboxSeries file:Check.pfshell shown");
        byte[] front = Png(1), back = Jpeg(2), layout = Png(3);
        page.Add(pad, "Check.pfshell", Pictures(front, back, layout));
        Is("another one of that name is kept beside it", InFolder(), "Check (2).pfshell, Check.pfshell");
        Is("both are listed", Listed(), "XboxSeries file:Check.pfshell shown, XboxSeries file:Check (2).pfshell shown");
        foreach (var (what, bytes, type) in new[] { ("front", front, "image/png"), ("back", back, "image/jpeg"), ("layout", layout, "image/png") })
            Is($"the {what}'s picture is given out as it is", OfferedShellPictures.TryGet(Sha(bytes), out byte[] got, out string kind) && got.AsSpan().SequenceEqual(bytes) ? kind : "none", type);
        Is("no other is", OfferedShellPictures.TryGet(Sha(Png(9)), out _, out _) ? "one" : "none", "none");

        // A file that holds no shell is not kept, and PadForge says why.
        string files = InFolder(), list = Listed();
        foreach (var (what, bytes, fault) in s_bad)
        {
            byte[] file = bytes();
            if (file.Length == 0) continue;
            page.Add(pad, "CheckBad.pfshell", file);
            Is(what + " gets a notice", Notice(), "Colorway: " + ColorwayChoices.AddFailedText(fault));
            Is("  and leaves no file and no entry", InFolder() + Listed(), files + list);
        }

        // Several at once: the last one for this controller is picked, and
        // one notice has a line for each that is not.
        page.Call(pad, "AddShell_Click", new
        {
            family = "XboxSeries",
            tokens = new[]
            {
                Page.Post("Check A.pfshell", Colors("A")), Page.Post("CheckBad.pfshell", Json("{}")), Page.Post("Check B.pfshell", Colors("B")),
                Page.Post("Check 4.pfshell", Json("{\"padforgeShell\":1,\"family\":\"DS4\",\"name\":\"Four\",\"colors\":{\"shell\":\"#010203\"}}")),
            },
        });
        Is("of several files the last one for this controller is picked", Picked() + ", " + Picked("DS4"), "file:Check B.pfshell, none");
        Is("  and one notice tells of the others", Notice(), "Colorway: CheckBad.pfshell. That file is not a PadForge colorway.\n\u201CFour\u201D is a colorway for the DualShock 4. PadForge lists it there.");
        Is("  which are kept when they are listed", InFolder() + " | " + Listed(), "Check (2).pfshell, Check 4.pfshell, Check A.pfshell, Check B.pfshell, Check.pfshell | "
            + "XboxSeries file:Check A.pfshell shown, XboxSeries file:Check B.pfshell shown, " + list + ", DS4 file:Check 4.pfshell shown");
        foreach (string id in new[] { "file:Check A.pfshell", "file:Check B.pfshell", "file:Check 4.pfshell" })
        {
            page.Call(pad, "RemoveShell_Click", new { family = "XboxSeries", id });
            Yes();
        }
        Is("  and gone again", InFolder() + Listed() + Picked(), files + list + "none");

        // A name with the signs that part a pad's store.
        page.Add(pad, "Check, 50% = half.pfshell", Colors("Signs"));
        Is("a name with the store's own signs comes back whole", Picked(), "file:Check, 50% = half.pfshell");
        On(() => { s_root.Pads[0].SetModelAppearance("DS4", "MagmaRed"); return true; });
        Is("beside another family's", Picked() + " and " + Picked("DS4"), "file:Check, 50% = half.pfshell and MagmaRed");
        page.Call(pad, "AppearancePicker_SelectionChanged", new { family = "DS4", id = "" });
        Is("an empty id is the first look again", Picked() + " and " + Picked("DS4"), "file:Check, 50% = half.pfshell and none");

        // Save a Copy.
        var (name, copy) = Sent(page, () => page.Call(pad, "SaveShellCopy_Click", new { family = "XboxSeries", id = "file:Check (2).pfshell" }));
        Is("a copy is offered under the shell's name", name, "Pictures.pfshell");
        Is("and is the same shell", copy == null ? "no file" : ShellLook.Of(ShellFile.Read(copy)).Key, Look(Pictures(front, back, layout)).Key);

        // Remove asks first.
        page.Call(pad, "AppearancePicker_SelectionChanged", new { family = "XboxSeries", id = "file:Check.pfshell" });
        page.Call(On(() => s_root.Pads[1]), "AppearancePicker_SelectionChanged", new { family = "XboxSeries", id = "file:Check.pfshell" });
        page.Call(pad, "RemoveShell_Click", new { family = "XboxSeries", id = "file:Check.pfshell" });
        var asks = Asks();
        Is("Remove asks", asks == null ? "nothing" : $"{asks.Title} [{asks.ActionButtonContent}] [{asks.CancelButtonContent}]", "Delete Check? [Delete] [Cancel]");
        Is("  and until then nothing is gone", InFolder().Contains("Check.pfshell") && Listed().Contains("file:Check.pfshell") && Picked() == "file:Check.pfshell");
        On(() => { asks.Cancel(); return true; });
        Is("Cancel keeps it", InFolder().Contains("Check.pfshell") && Listed().Contains("file:Check.pfshell") && Picked() == "file:Check.pfshell");
        page.Call(pad, "RemoveShell_Click", new { family = "XboxSeries", id = "file:Check.pfshell" });
        Yes();
        Is("Delete takes the file and its entry", InFolder() + " | " + Listed(),
            "Check (2).pfshell, Check, 50% = half.pfshell | XboxSeries file:Check (2).pfshell shown, XboxSeries file:Check, 50% = half.pfshell shown");
        Is("  the pad is back in its first colorway, and another keeps the id", Picked() + ", " + Picked(pad: 1), "none, file:Check.pfshell");
        page.Call(pad, "AppearancePicker_SelectionChanged", new { family = "XboxSeries", id = "file:Check (2).pfshell" });
        Is("the picker picks a file", Picked(), "file:Check (2).pfshell");

        // A file that changes on the disk, by another program or by hand.
        string key = Entry("file:Check (2).pfshell").Look.Key;
        File.WriteAllBytes(Path.Combine(Beside, "Check (2).pfshell"), Colors("Changed"));
        Is("a file that changes on the disk is read again", Until(() => Entry("file:Check (2).pfshell") is { Name: "Changed", Look: not null } c && c.Look.Key != key));
        File.Delete(Path.Combine(Beside, "Check (2).pfshell"));
        Is("and one that goes stays listed with PadForge's word", Until(() => Listed().Contains("not found")) ? Listed() : "not in time",
            "XboxSeries file:Check (2).pfshell File not found, XboxSeries file:Check, 50% = half.pfshell shown");
        Is("its slot keeps the id", Picked(), "file:Check (2).pfshell");
        page.Call(pad, "RemoveShell_Click", new { family = "XboxSeries", id = "file:Check (2).pfshell" });
        Is("one that is gone is taken off the list without a question", (Asks() == null ? "" : "asked ") + Listed(), "XboxSeries file:Check, 50% = half.pfshell shown");
    }

    /// <summary>The notice the page shows, which this closes.</summary>
    static string Notice()
    {
        var notice = Asks();
        string text = notice == null || notice.ActionButtonVisible ? "none" : notice.Title + ": " + notice.Subtitle?.ToString().Replace(Environment.NewLine, "\n");
        On(() => { notice?.Cancel(); return true; });
        return text;
    }

    /// <summary>Presses the button of the question the page shows.</summary>
    static void Yes()
    {
        var asks = Asks();
        On(() => { asks.Act(); return true; });
    }

    /// <summary>The name and the path of the file a call sends the page.
    /// </summary>
    static (string Name, string File) Sent(Page page, Action call)
    {
        int count = page.Count;
        call();
        string Told() => page.After(count).FirstOrDefault(m => m.StartsWith("{\"op\":\"transfer\"", StringComparison.Ordinal));
        if (!Until(() => Told() != null)) return ("nothing", null);
        var told = JsonDocument.Parse(Told()).RootElement;
        return (told.GetProperty("name").GetString(), Transfers.Take(told.GetProperty("url").GetString().Replace(PageServer.TransferPath, ""), out string file, out _) ? file : null);
    }

    /// <summary>What a page that opens now is sent first.</summary>
    static JsonElement Graph()
    {
        using var page = new Page();
        return JsonDocument.Parse(page.After(0)[0]).RootElement.GetProperty("root");
    }

    /// <summary>A part of the graph as text without the objects'
    /// numbers.</summary>
    static string Plain(JsonElement part) => part.ValueKind switch
    {
        JsonValueKind.Object => "{" + string.Join(",", part.EnumerateObject().Where(p => p.Name[0] != '$').Select(p => "\"" + p.Name + "\":" + Plain(p.Value))) + "}",
        JsonValueKind.Array => "[" + string.Join(",", part.EnumerateArray().Select(Plain)) + "]",
        _ => part.GetRawText(),
    };

    // ----- the builder ------------------------------------------------------

    static PadForge.Views.ShellBuilderDialog Builder() => On(() => s_root.ShellBuilder);

    static string Now(string member) => On(() => Convert.ToString(typeof(PadForge.Views.ShellBuilderDialog).GetProperty(member).GetValue(s_root.ShellBuilder), CultureInfo.InvariantCulture));
    static string Colored() => On(() => string.Join(" ", s_root.ShellBuilder.ColorRowsRows.Where(r => r.HasColor || r.Picking).Select(r => r.Label + "=" + r.HexText + (r.Picking ? "*" : ""))));
    static string Letters() => On(() => string.Join(" ", s_root.ShellBuilder.LetterRows.Select(r => r.Sign + "=" + (r.Chip ?? "none") + (r.HasColor ? "!" : "") + (r.Picking ? "*" : ""))));
    static string Built() => On(() => Text(s_root.ShellBuilder.Look));

    /// <summary>The look follows a change within a tenth of a second, and a
    /// picture when it is cut.</summary>
    static void Shows(string what, string wanted) => Is(what, Until(() => Built() == wanted) ? wanted : Built(), wanted);

    /// <summary>The picture of the builder's front as it is cut now, or null
    /// until there is one.</summary>
    static BitmapSource Front(PadForge.Views.ShellBuilderDialog builder = null)
    {
        string url = On(() => (builder ?? s_root.ShellBuilder).Look.Front?.Url);
        return url != null && OfferedShellPictures.TryGet(url[PageServer.ShellPicturePath.Length..], out byte[] bytes, out _) ? BoundedBitmap.FromBytes(bytes, 4096, 4096, scaleUp: false) : null;
    }

    /// <summary>What a picture shows at a place, each half given as
    /// R, G or B by its strongest color, or as - where it is clear.</summary>
    static string At(BitmapSource picture, params (double X, double Y)[] places)
    {
        if (picture == null) return "no picture";
        var bgra = new FormatConvertedBitmap(picture, PixelFormats.Bgra32, null, 0);
        var texels = new byte[bgra.PixelWidth * bgra.PixelHeight * 4];
        bgra.CopyPixels(texels, bgra.PixelWidth * 4, 0);
        return string.Concat(places.Select(p =>
        {
            int i = ((int)(p.Y * (bgra.PixelHeight - 1)) * bgra.PixelWidth + (int)(p.X * (bgra.PixelWidth - 1))) * 4;
            byte b = texels[i], g = texels[i + 1], r = texels[i + 2];
            return texels[i + 3] < 128 ? "-" : r > g && r > b ? "R" : g > b ? "G" : "B";
        }));
    }

    static void Build(Page page)
    {
        var pad = Pad();
        page.Call(pad, "NewShell_Click", new { family = "Pippin" });
        Is("no builder for a controller without shells", Builder() == null);
        page.Call(pad, "NewShell_Click", new { family = "XboxSeries", id = "Carbon" });
        var builder = Builder();
        Is("New Colorway opens the builder", builder == null ? "nothing" : string.Join(", ", Now("Title"), Now("Subtitle"), Now("Family"), Now("NameBoxText"), Now("AtName"), Built()),
            "New Colorway, For the Xbox Series X|S Controller. A part without a color stays as it is., XboxSeries, My Colorway, True,  | 0 | none | none | none | none");
        if (builder == null) return;
        var shown = Graph().GetProperty("ShellBuilder");
        var names = shown.EnumerateObject().Select(p => p.Name).Where(n => n[0] != '$').Order(StringComparer.Ordinal);
        Is("a page that opens now gets it", string.Join(" ", names), string.Join(" ", PadForge.Views.ShellBuilderDialog.PageMembers.Order(StringComparer.Ordinal)));
        Is("with its calls", string.Join(" ", shown.GetProperty("$commands").EnumerateArray().Select(c => c.GetString()).Order(StringComparer.Ordinal)),
            "BackFile_Click BackOn_Click Cancel FrontFile_Click FrontOn_Click Hex_LostFocus Hex_TextChanged LayoutFile_Click LetterSwatch_Click NoBack_Click NoFront_Click NoLayout_Click "
            + "ResetBackPlacement_Click ResetColor_Click ResetFrontPlacement_Click ResetGloss_Click ResetLetters_Click SaveAsButton_Click SaveButton_Click Swatch_Click Template_Click");
        Is("a row for each part and one for all letters", On(() => string.Join(", ", s_root.ShellBuilder.ColorRowsRows.Select(r => r.Label))),
            "Front, Back, Grips, Middle, Bumpers, Triggers, Face Buttons, D-Pad, Sticks, Small Buttons, Guide, Signs, Button Letters");

        // While it is open the page reaches nothing else.
        string picked = Picked();
        page.Call(pad, "AppearancePicker_SelectionChanged", new { family = "XboxSeries", id = "Carbon" });
        Is("the page under it takes no call", Picked(), picked);

        // The colors.
        int count = page.Count;
        page.Call(builder, "Swatch_Click", new { Index = 0 });
        page.Set(builder, "PickerRed", 0x10);
        page.Set(builder, "PickerGreen", 0x20);
        page.Set(builder, "PickerBlue", 0x30);
        Is("the picker gives the part under its swatch a color", Colored(), "Front=#102030*");
        Shows("  and the look has it", "1=#102030 11=#102030 | 0 | none | none | none | none");
        Is("the page hears of the look and of the row", Until(() => page.After(count).Any(m => m.Contains("\"prop\":\"Look\"", StringComparison.Ordinal))
            && page.After(count).Any(m => m.Contains("\"prop\":\"ColorRowsRows\"", StringComparison.Ordinal))));
        page.Call(builder, "Swatch_Click", new { Index = 0 });
        Is("a second press closes the picker", Now("PickerVisible") + " " + Colored(), "False Front=#102030");
        page.Call(builder, "Hex_TextChanged", new { Index = 1, Text = "#4050" });
        Is("a text that is no color yet stays in its box and changes none", Colored(), "Front=#102030");
        Is("  ", On(() => s_root.ShellBuilder.ColorRowsRows[1].HexText), "#4050");
        page.Call(builder, "Hex_LostFocus", new { Index = 1 });
        Is("  until the box is left", On(() => s_root.ShellBuilder.ColorRowsRows[1].HexText), "");
        page.Call(builder, "Hex_TextChanged", new { Index = 1, Text = "#405060" });
        page.Call(builder, "Hex_TextChanged", new { Index = 0, Text = "" });
        Shows("a color as it is typed, and none for an empty box", "2=#405060 | 0 | none | none | none | none");
        page.Call(builder, "Hex_TextChanged", new { Index = 12, Text = "#0a0b0c" });
        Is("the color for all letters shows on each", Letters(), "A=#0A0B0C B=#0A0B0C X=#0A0B0C Y=#0A0B0C");
        page.Call(builder, "LetterSwatch_Click", new { Index = 1 });
        page.Set(builder, "PickerRed", 0xFF);
        Is("a letter's own comes before it", Letters(), "A=#0A0B0C B=#FF0B0C!* X=#0A0B0C Y=#0A0B0C");
        page.Call(builder, "ResetLetters_Click");
        Is("one reset takes the letters' own", Letters(), "A=#0A0B0C B=#0A0B0C* X=#0A0B0C Y=#0A0B0C");
        page.Call(builder, "LetterSwatch_Click", new { Index = 1 });
        page.Call(builder, "ResetColor_Click", new { Index = 12 });
        Is("and the row's the one for all", Letters(), "A=none B=none X=none Y=none");
        page.Set(builder, "GlossSliderValue", 40);
        page.Set(builder, "NameBoxText", "Check Built");
        page.Set(builder, "AuthorBoxText", "Somebody");
        page.Set(builder, "AboutBoxText", "Theirs");
        Shows("the gloss", "2=#405060 | 0.4 | none | none | none | none");

        // The pictures.
        page.Take(builder, "FrontFile_Click", "Notes.png", Json("no picture"));
        var notice = Asks();
        page.Call(builder, "Cancel");
        Is("the page reaches only a notice that is over it", ReferenceEquals(Builder(), builder) && ReferenceEquals(Asks(), notice));
        Is("a file that is no picture gets a notice", Notice(), "New Colorway: " + Strings.Instance.ThemeBuilder_PictureFailed);
        Is("no picture, no settings for one", Now("FrontVisible") + Now("NoFrontButtonEnabled") + On(() => s_root.ShellBuilder.FrontOnRows.Count), "FalseFalse0");
        byte[] front = Halves(320, 200), layout = Halves(16, 16);
        page.Take(builder, "FrontFile_Click", "Front.png", front);
        page.Take(builder, "LayoutFile_Click", "Layout.png", layout);
        (double, double) left = (0.1, 0.5), right = (0.9, 0.5), top = (0.5, 0.02), corner = (0.02, 0.02);
        Is("a front picture is cut to the side", Until(() => Front() != null) ? $"{Front().PixelWidth} x {Front().PixelHeight} {At(Front(), left, right)}" : "not in time", "1024 x 640 RG");
        Is("  and lies on the front", On(() => string.Join(",", s_root.ShellBuilder.Look.Front.On)) + " " + On(() => string.Join(" ", s_root.ShellBuilder.FrontOnRows.Where(r => r.On).Select(r => r.Label))), "1 Front");
        page.Call(builder, "FrontOn_Click", new { Index = 1 });
        Is("  and on what is chosen", Until(() => On(() => s_root.ShellBuilder.Look.Front.On.Length) == 2) ? On(() => string.Join(",", s_root.ShellBuilder.Look.Front.On)) : "not in time", "1,2");
        Is("the layout goes in as it is", Now("NoLayoutButtonEnabled") + " " + On(() => s_root.ShellBuilder.Look.Layout), "True /shell-picture/" + Sha(layout));
        page.Set(builder, "FrontTurn", 180);
        Is("a turned picture", Until(() => At(Front(), left, right) == "GR") ? "GR" : At(Front(), left, right), "GR");
        page.Set(builder, "FrontSize", 50);
        page.Set(builder, "FrontOffsetX", 25);
        Is("one that is smaller and aside leaves the rest clear", Until(() => At(Front(), left, (0.6, 0.5), right, corner) == "-GR-") ? "-GR-" : At(Front(), left, (0.6, 0.5), right, corner), "-GR-");
        page.Set(builder, "FrontSize", 4000);
        Is("a size over the limit is the largest", Now("FrontSize"), "400");
        foreach (string setting in new[] { "Size", "OffsetX", "Turn", "Covers" }) page.Call(builder, "ResetFrontPlacement_Click", new { Name = setting });
        Is("each setting has its reset", Now("FrontSize") + " " + Now("FrontOffsetX") + " " + Now("FrontTurn") + " " + On(() => s_root.ShellBuilder.FrontOnRows.Count(r => r.On)), "100 0 0 1");
        Is("  and the picture is back", Until(() => At(Front(), left, right, corner) == "RGR") ? "RGR" : At(Front(), left, right, corner), "RGR");
        page.Call(builder, "FrontOn_Click", new { Index = 1 });

        // The template.
        var (name, template) = Sent(page, () => page.Call(builder, "Template_Click"));
        Is("the template goes to the page", name + " " + (template == null ? "no file" : BoundedBitmap.FromBytes(File.ReadAllBytes(template), 4096, 4096, scaleUp: false) is { } outline ? $"{outline.PixelWidth} x {outline.PixelHeight}" : "no picture"),
            "Xbox Series X|S Controller.png 4 x 4");

        // Save As stays open on the file it wrote.
        page.Call(builder, "SaveAsButton_Click");
        Is("Save As writes a file and stays open on it", Until(() => Listed().Contains("Check Built")) ? Now("Title") + ", " + Listed() + ", " + Picked() : "not in time",
            "Edit Colorway, XboxSeries file:Check Built.pfshell shown, XboxSeries file:Check, 50% = half.pfshell shown, " + picked);
        string file = Path.Combine(Beside, "Check Built.pfshell");
        var shell = ShellFile.Read(file);
        Is("the file has what was built", shell.Fault == ShellFault.None ? $"{shell.Name}, {shell.Author}, {shell.About}, {shell.Family}, {shell.Gloss}, {string.Join(" ", shell.Colors.Select(c => c.Key + " " + ThemeColor.Format(c.Value)))}, "
            + $"{string.Join(" ", shell.Front?.On ?? [])}, {Sha(shell.LayoutBytes) == Sha(layout)}" : shell.Fault.ToString(), "Check Built, Somebody, Theirs, XboxSeries, 0.4, back #405060, shell back, True");
        var cut = BoundedBitmap.FromBytes(shell.Front.Bytes, 4096, 4096, scaleUp: false);
        Is("  and its front cut in full", $"{cut.PixelWidth} x {cut.PixelHeight} {At(cut, left, right)}", "2048 x 1280 RG");
        // Once more writes another one, and the first stays as it is.
        byte[] first = File.ReadAllBytes(file);
        page.Call(builder, "ResetGloss_Click");
        page.Call(builder, "SaveAsButton_Click");
        Is("Save As of a listed one writes a file of its own", Until(() => Listed().Contains("Check Built (2)")) ? InFolder() : "not in time", "Check Built (2).pfshell, Check Built.pfshell, Check, 50% = half.pfshell");
        Is("  with the change, which the first does not have", ShellFile.Read(Path.Combine(Beside, "Check Built (2).pfshell")).Gloss + " " + File.ReadAllBytes(file).AsSpan().SequenceEqual(first), "0 True");
        page.Call(builder, "Cancel");
        Is("Cancel closes a saved one at once", Builder() == null && Asks() == null && Picked() == picked);
        page.Call(pad, "RemoveShell_Click", new { family = "XboxSeries", id = "file:Check Built (2).pfshell" });
        Yes();
        Is("  and Remove takes the second away again", InFolder(), "Check Built.pfshell, Check, 50% = half.pfshell");

        // Edit, and what is not saved.
        byte[] before = File.ReadAllBytes(file);
        page.Call(pad, "EditShell_Click", new { family = "XboxSeries", id = "file:Check Built.pfshell" });
        builder = Builder();
        string look = Text(ShellLook.Of(shell));
        Is("Edit opens it as it is", builder == null ? "nothing" : string.Join(", ", Now("Title"), Now("NameBoxText"), Now("AuthorBoxText"), Now("AboutBoxText"), Now("AtName"), Built()),
            "Edit Colorway, Check Built, Somebody, Theirs, False, " + look);
        page.Call(builder, "NoFront_Click");
        page.Call(builder, "Cancel");
        var asks = Asks();
        Is("Cancel asks when something is not saved", asks == null ? "nothing" : $"{asks.Title}: {asks.Subtitle} [{asks.ActionButtonContent}] [{asks.CancelButtonContent}]",
            "Edit Colorway: This colorway has changes that are not saved. [Close Without Saving] [Cancel]");
        On(() => { asks.Cancel(); return true; });
        Is("  and stays open on Cancel", ReferenceEquals(Builder(), builder));
        page.Call(builder, "Cancel");
        Yes();
        Is("closing without saving leaves the file and the list as they were", Builder() == null && File.ReadAllBytes(file).AsSpan().SequenceEqual(before) && Text(Entry("file:Check Built.pfshell").Look) == look);
        page.Call(pad, "EditShell_Click", new { family = "XboxSeries", id = "file:Check Built.pfshell", atName = true });
        builder = Builder();
        Is("Rename opens it at its name", Now("AtName"), "True");
        page.Call(builder, "ResetColor_Click", new { Index = 1 });
        page.Set(builder, "NameBoxText", " ");
        Is("a shell without a name cannot be saved", Now("SaveButtonEnabled") + Now("SaveAsButtonEnabled"), "FalseFalse");
        page.Call(builder, "SaveButton_Click");
        Is("  nor by its call", ReferenceEquals(Builder(), builder) && File.ReadAllBytes(file).AsSpan().SequenceEqual(before));
        page.Set(builder, "NameBoxText", "Check Again");
        page.Call(builder, "SaveButton_Click");
        Is("Save and Use writes an edited shell to its own file and puts it on", (Until(() => Builder() == null) ? "" : "still open, ") + InFolder() + " | " + Entry("file:Check Built.pfshell").Name + " | " + Picked(),
            "Check Built.pfshell, Check, 50% = half.pfshell | Check Again | file:Check Built.pfshell");
        Is("  its front as it was, byte for byte", Sha(ShellFile.Read(file).Front.Bytes), Sha(shell.Front.Bytes));

        // A new one starts from the shell the pad wears.
        page.Call(pad, "NewShell_Click", new { family = "XboxSeries", id = "file:Check Built.pfshell" });
        builder = Builder();
        Is("a new one starts from the picked shell, but for its maker's words", string.Join(", ", Now("Title"), Now("NameBoxText"), Now("AuthorBoxText"), Now("AboutBoxText"), Built()),
            "New Colorway, My Colorway, , , " + Text(Entry("file:Check Built.pfshell").Look));
        page.Call(builder, "Cancel");
        Is("  and nothing of it is lost yet", Builder() == null && Asks() == null);
        page.Call(pad, "NewShell_Click", new { family = "Xbox360", id = "" });
        Is("a controller with a color for each part has no layout", Now("LayoutVisible") + " " + Now("Family"), "False Xbox360");
        page.Call(Builder(), "Cancel");

        // A picture out of a file fills its side as it is, whatever its shape,
        // so a tall one at half its size leaves the upper end of the side clear.
        var tall = On(() => new PadForge.Views.ShellBuilderDialog(ShellDraft.Open(ShellFile.Parse(Pictures(Halves(100, 300), front, layout))), atName: false, null, System.Windows.Threading.Dispatcher.CurrentDispatcher) { FrontSize = 50 });
        (double, double)[] inside = [(0.3, 0.5), (0.7, 0.5), (0.4, 0.05)];
        Is("a picture out of a file fills its side", Until(() => At(Front(tall), inside) == "RG-") ? "RG-" : At(Front(tall), inside), "RG-");
        On(() => { tall.Close(); return true; });

        // A builder that is closed while it cuts a picture makes no look any
        // more, and nothing keeps it.
        object Held(object of, string field) => typeof(PadForge.Views.ShellBuilderDialog).GetField(field, System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic).GetValue(of);
        var (shut, cuts) = On(() =>
        {
            var one = new PadForge.Views.ShellBuilderDialog(ShellDraft.Open(ShellFile.Parse(Pictures(Halves(300, 300), front, layout))), atName: false, null, System.Windows.Threading.Dispatcher.CurrentDispatcher) { FrontSize = 50 };
            one.Close();
            return (one, (bool)Held(one, "_cutting"));
        });
        Is("a builder is closed while it cuts a picture", cuts);
        Is("  the cut ends", Until(() => On(() => !(bool)Held(shut, "_cutting"))));
        Is("  and the builder's clock stands still after it", Until(() => On(() => !((System.Windows.Threading.DispatcherTimer)Held(shut, "_lookTimer")).IsEnabled)));
    }

    /// <summary>A PNG whose left half is red and whose right half is
    /// green.</summary>
    static byte[] Halves(int width, int height)
    {
        var texels = new byte[width * height * 4];
        for (int i = 0; i < texels.Length; i += 4) (texels[i + (i / 4 % width < width / 2 ? 2 : 1)], texels[i + 3]) = (220, 255);
        return ThemePicture.EncodePng(BitmapSource.Create(width, height, 96, 96, PixelFormats.Bgra32, null, texels, width * 4));
    }

    static void Again()
    {
        Is("the files are listed again", Listed(), "XboxSeries file:Check Built.pfshell shown, XboxSeries file:Check, 50% = half.pfshell shown");
        Is("and lie where they lay", InFolder(), "Check Built.pfshell, Check, 50% = half.pfshell");
        Is("a slot still has its shell, and another the one that is gone", Picked() + " and " + Picked(pad: 1), "file:Check Built.pfshell and file:Check.pfshell");
        // The list comes from the settings and from nothing else.
        string xml = File.ReadAllText(Environment.GetEnvironmentVariable(SettingsService.BenchSettingsFileVariable));
        Is("the settings name both files", System.Text.RegularExpressions.Regex.Count(xml, "<Shell Name=").ToString(), "2");
    }
}
