// CoreCheck --art ASSETS [--out FOLDER]: every controller's 2D art as a Home
// card shows it, made by PadForge's own LiveArt (Models2D/LiveArt.cs) from
// the art in ASSETS, the folder beside the box's page. For each folder
// StagePictures.LayoutOf knows, in each finish Controller2DColorways lists,
// it prints the layers made by kind against the ones the layout's table
// calls for, the names the table or the finish gives that load no picture,
// the size of the card's picture and of its cut, the time LiveArt.From took,
// and what the art holds in memory. --out writes each picture at rest as a
// PNG file. The names' letter case counts on the box, where WPF's table
// ignores it (EmbeddedBitmaps.cs 53-54).
using System.Diagnostics;
using PadForge.Common;
using PadForge.Models2D;
using PadForge.Views;

static class ArtCheck
{
    static readonly string[] Folders =
    {
        "DS3", "DS4", "DualSense", "DUALSENSEEDGE", "XBOX360", "XBOXONE", "XBOXSERIES",
        "SWITCHPRO", "SWITCH2PRO", "STEAMDECK", "STEAMCONTROLLER", "STEAMCONTROLLER2",
    };

    internal static int Run(string[] args)
    {
        string outDir = null;
        for (int i = 2; i + 1 < args.Length; i++)
            if (args[i] == "--out") outDir = args[i + 1];
        if (args.Length < 2 || !Directory.Exists(args[1]))
        {
            Console.WriteLine("usage: CoreCheck --art ASSETS [--out FOLDER]");
            return 2;
        }
        BoxModel.PageServer.AssetsRoot = Path.GetFullPath(args[1]);
        if (!BoxModel.BoxPictures.Ready)
        {
            Console.WriteLine("RESULT the box's picture decoder did not load");
            return 1;
        }
        if (outDir != null) Directory.CreateDirectory(outDir);
        Console.WriteLine("roles " + ControllerModelView.ButtonRoles.Count);
        int arts = 0, bad = 0;
        long most = 0, total = 0;
        var kept = new List<LiveArt>();
        var process = Process.GetCurrentProcess();
        long before = process.WorkingSet64;
        foreach (string folder in Folders)
        {
            var (_, _, _, overlays, _) = StagePictures.LayoutOf(folder);
            var (_, set) = Controller2DColorways.For(folder);
            var finishes = set == null || set.Length == 0 ? new Colorway2D[] { null } : set;
            foreach (var finish in finishes)
            {
                string path = finish == null ? StagePictures.BasePath(folder) : "2DModels/" + folder + "/" + finish.BaseFile;
                // The names first, each loaded alone, so a name that opens no
                // file shows here and not as a layer gone.
                var missing = new List<string>();
                var files = overlays.Where(o => o.ElementType != OverlayElementType.Touchpad && !string.IsNullOrEmpty(o.ImageFile))
                    .Select(o => finish != null && finish.Overrides.TryGetValue(o.ImageFile, out string swapped) ? swapped : o.ImageFile)
                    .Distinct().ToList();
                foreach (string file in files)
                    if (EmbeddedBitmaps.Load("2DModels/" + folder + "/" + file) == null) missing.Add(file);
                GC.Collect();
                var clock = Stopwatch.StartNew();
                var art = LiveArt.From(path);
                long took = clock.ElapsedMilliseconds;
                arts++;
                total += took;
                most = Math.Max(most, took);
                if (art == null)
                {
                    bad++;
                    Console.WriteLine(folder + " " + (finish?.Id ?? "-") + " NO ART");
                    continue;
                }
                kept.Add(art);
                int expected = Expected(overlays);
                bool ok = missing.Count == 0 && art.Layers.Count == expected;
                if (!ok) bad++;
                var kinds = art.Layers.GroupBy(l => l.Kind).OrderBy(g => g.Key).Select(g => g.Key + " " + g.Count());
                Console.WriteLine(folder + " " + (finish?.Id ?? "-") + " layers " + art.Layers.Count + " of " + expected
                    + " (" + string.Join(", ", kinds) + ") buttons " + System.Numerics.BitOperations.PopCount(art.Buttons)
                    + " picture " + art.Width + "x" + art.Height + " cut " + art.Cut.X + "," + art.Cut.Y + " " + art.Cut.Width + "x" + art.Cut.Height
                    + " travel " + art.StickTravel.ToString("0.##") + " " + took + " ms"
                    + (missing.Count > 0 ? " MISSING " + string.Join(" ", missing) : "") + (ok ? "" : " WRONG"));
                if (outDir != null)
                    File.WriteAllBytes(Path.Combine(outDir, folder + "-" + (finish?.Id ?? "first") + ".png"), BoxModel.BoxPictures.EncodePng(art.Still));
            }
        }
        GC.Collect();
        GC.WaitForPendingFinalizers();
        long held = GC.GetTotalMemory(true);
        process.Refresh();
        long pixels = kept.Sum(a => a.Layers.Sum(l => (long)l.Picture.PixelWidth * l.Picture.PixelHeight * 4) + (long)a.Still.PixelWidth * a.Still.PixelHeight * 4);
        Console.WriteLine("arts " + arts + ", " + total / Math.Max(1, arts) + " ms each, " + most + " ms at most, pixels kept "
            + pixels / 1024 + " KB, heap " + held / 1024 / 1024 + " MB, resident " + before / 1024 / 1024 + " to " + process.WorkingSet64 / 1024 / 1024 + " MB");
        Console.WriteLine("RESULT " + (bad == 0 ? "ok" : bad + " of " + arts + " wrong"));
        GC.KeepAlive(kept);
        return bad == 0 ? 0 : 1;
    }

    /// <summary>The layers the table calls for: the body, every trigger's
    /// rest art, every stick and printed mark, and of the rest the last entry
    /// of each name that is a trigger or a button the view reads. Counted
    /// from the table alone, apart from LiveArt.From's own walk.</summary>
    static int Expected(OverlayElement[] overlays)
    {
        int count = 1;
        for (int i = 0; i < overlays.Length; i++)
        {
            var part = overlays[i];
            if (part.ElementType is OverlayElementType.TriggerBase or OverlayElementType.StickRing or OverlayElementType.Decal)
            {
                count++;
                continue;
            }
            bool last = !overlays.Skip(i + 1).Any(o => o.TargetName == part.TargetName);
            bool pull = part.ElementType == OverlayElementType.Trigger && part.TargetName is "LeftTrigger" or "RightTrigger";
            if (last && (pull || ControllerModelView.TryReadButton(null, part.TargetName, out _))) count++;
        }
        return count;
    }
}
