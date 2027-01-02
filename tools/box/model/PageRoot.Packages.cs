// The Sound Packages and Icon Packages cards (PadPage.xaml 13554-13591 and
// 17556-17610): the registries they list, with Add, Create and Remove. On
// Windows a package is a file the user keeps where they choose, and the
// registry names its path (SoundPackageManager.cs 9-27). On the box the
// user's file comes from the page, so the box keeps it beside the program,
// the place PadForge's own words give for packages that stay portable
// (Pad_Audio_Packages_Desc, Strings.resx 4756) and where it lands a
// profile's bundled packages (ProfileTransfer.cs 278-293), and registers
// it there. Create writes the new package there as well, registers it, and
// hands the page a copy, as a save dialog's file goes to the page
// (Transfers.cs). The pictures, icons and sounds that a setting names by
// their path are kept here too, in a folder of their own.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;
using BoxModel.Channel;
using PadForge.Common;
using PadForge.Resources.Strings;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>The packages each card lists, as RefreshSoundPackages and
    /// RefreshIconPackages hand them to the cards' lists (PadPage.xaml.cs
    /// 3138-3143 and 3201-3206).</summary>
    public IReadOnlyList<SoundPackageManager.PackageRef> SoundPackages => SoundPackageManager.Packages;
    public IReadOnlyList<IconPackageManager.PackageRef> IconPackages => IconPackageManager.Packages;

    partial void WirePackages()
    {
        // The page's lists follow each registry, as PadPage's do
        // (PadPage.xaml.cs 568-573, 3132-3143 and 3195-3206).
        SoundPackageManager.RegistryChanged += (_, _) => Raise(nameof(SoundPackages));
        IconPackageManager.RegistryChanged += (_, _) => Raise(nameof(IconPackages));
    }

    partial void ConfigurePackages(GraphWriter gw)
    {
        // A file the box could not keep gets a notice, which the page shows
        // over whatever window the file was picked in: PadForge's words, and
        // the file's name.
        s_notKept = file => _main.Settings.ShowConfirmDialog(
            PadForge.Views.ConfirmDialog.OpenNotice(Strings.Instance.Extras_Automation_NotSaved, file), () => { });
        // Add Package... (PackageAdd_Click, PadPage.xaml.cs 3095-3108, and
        // IconPackageAdd_Click, 3158-3171) with the files the page posted
        // first, marked for an open dialog, since the dialog offers All
        // Files beside the packages (Strings.resx 3631, 3637 and 3638 at bb59658c8). Each
        // file the box takes is kept beside the program under the card's
        // package extension and registered, and a file that is no package
        // of the card's kind goes again. arg: { "tokens": [text] }, in the
        // order the files were picked.
        Add(gw, typeof(PageRoot), "PackageAdd_Click", (_, a, _) =>
            AddPackages(a, SoundPackageManager.FileExtension, f => SoundPackageManager.Register(f)));
        Add(gw, typeof(PageRoot), "IconPackageAdd_Click", (_, a, _) =>
            AddPackages(a, IconPackageManager.FileExtension, f => IconPackageManager.Register(f)));
        // Create Package... (PackageCreate_Click, 3110-3133, and
        // IconPackageCreate_Click, 3173-3197) with the sound or picture
        // files the page posted first, in the order they were picked. The
        // package takes the name the save dialog suggests (Strings.resx 677
        // and 678 at bb59658c8), with " (2)" and up where a file of that name is there
        // already, since the box writes over no file. The page gets the
        // package as the save dialog's file, and a package PadForge does
        // not register, holding no file of the card's kind, is not kept.
        // arg: { "tokens": [text] }.
        Add(gw, typeof(PageRoot), "PackageCreate_Click", (_, a, _) => CreatePackage(a,
            Strings.Instance.Pad_Audio_Packages_DefaultFileName_Format, SoundPackageManager.FileExtension,
            SoundPackageManager.ExportPackage, f => SoundPackageManager.Register(f)));
        Add(gw, typeof(PageRoot), "IconPackageCreate_Click", (_, a, _) => CreatePackage(a,
            Strings.Instance.Pad_Menus_IconPackages_DefaultFileName_Format, IconPackageManager.FileExtension,
            IconPackageManager.ExportPackage, f => IconPackageManager.Register(f)));
        // Remove (PackageRemove_Click, 3135-3139, and IconPackageRemove_Click,
        // 3199-3203) with the list's picked package, which unregisters it by
        // name and leaves its file until the program's next start
        // (SweepPackages). arg: { "name": the package's Name }.
        Add(gw, typeof(PageRoot), "PackageRemove_Click", (_, a, _) =>
        {
            if (StringOf(a, "name") is string name) SoundPackageManager.Unregister(name);
        });
        Add(gw, typeof(PageRoot), "IconPackageRemove_Click", (_, a, _) =>
        {
            if (StringOf(a, "name") is string name) IconPackageManager.Unregister(name);
        });
    }

    /// <summary>The tokens an arg names, as { "tokens": [text] }.</summary>
    static List<string> Tokens(JsonElement a)
    {
        var tokens = new List<string>();
        if (a.ValueKind == JsonValueKind.Object && a.TryGetProperty("tokens", out var list) && list.ValueKind == JsonValueKind.Array)
            foreach (var t in list.EnumerateArray())
                if (t.ValueKind == JsonValueKind.String) tokens.Add(t.GetString());
        return tokens;
    }

    /// <summary>The folder the program runs from, PadForge's AppDir
    /// (SoundPackageManager.cs 355 and IconPackageManager.cs 430).</summary>
    static string ProgramFolder => AppDomain.CurrentDomain.BaseDirectory;

    /// <summary>The whole path of a theme or a shell PadForge lists, which
    /// it stores relative to its own folder when it lies there
    /// (ListedFiles.cs, FullPath).</summary>
    internal static string ListedPath(string stored) => Path.GetFullPath(stored, Path.GetFullPath(ProgramFolder));

    /// <summary>The folder in it for the pictures, icons and sounds that a
    /// setting names. Each is a copy the box made for that setting, and a
    /// setting that takes another file, or goes, leaves its copy behind, which
    /// <see cref="SweepKept"/> clears.</summary>
    internal static string KeptFolder => Path.Combine(ProgramFolder, "kept");

    /// <summary>A free path beside the program for a file of that name:
    /// the name itself, else the name with " (2)" and up before its
    /// extension, as ProfileTransfer lands a package (ProfileTransfer.cs
    /// 511-519).</summary>
    static string FreePath(string fileName) => Transfers.FreePath(ProgramFolder, fileName);

    /// <summary>Keeps an uploaded file in a folder, the program's for a
    /// package, a theme or a shell and <see cref="KeptFolder"/> for the rest, under
    /// its own stem and the extension of its kind, as ProfileTransfer lands
    /// only a package-named file beside the program (ProfileTransfer.cs
    /// 265-276 at b09a9a31c), so no upload takes a program file's name or kind. That is
    /// the file there already when it holds the same bytes, as TryLandEntry
    /// keeps one it finds (459-466), else the upload itself, moved to a free
    /// path. A stem with nothing in it is "file", as a handed file's name is
    /// (Transfers.cs, Label). made says whether this call put the file there.
    /// Null when the move fails, on a full card for one, after a notice that
    /// says so (s_notKept).</summary>
    internal static string Keep(string upload, string ext, string folder, out bool made)
    {
        made = false;
        string stem = Path.GetFileNameWithoutExtension(Path.GetFileName(upload)).Trim();
        string name = (stem.Length == 0 ? "file" : stem) + ext;
        string same = Path.Combine(folder, name);
        try
        {
            if (File.Exists(same) && SameBytes(upload, same)) return same;
            Directory.CreateDirectory(folder);
            string target = Transfers.FreePath(folder, name);
            // The uploads lie on the same disk, so this copies nothing.
            File.Move(upload, target);
            made = true;
            return target;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            s_notKept?.Invoke(Path.GetFileName(upload));
            return null;
        }
    }

    /// <summary>Tells the page that a file could not be kept, by its
    /// name.</summary>
    static Action<string> s_notKept;

    /// <summary>Deletes the files of <see cref="KeptFolder"/> that no setting
    /// names, once at the program's start, before a page can add one. A
    /// macro, a profile and a copied setting can all name the same file, so a
    /// file stays while its name stands anywhere in the settings file. When
    /// that file is not there or was not read, or a copy of one that was not
    /// read lies beside it (SettingsService.cs 765-773), nothing goes.
    /// </summary>
    internal static void SweepKept(string folder, string settings, Action<string> log) =>
        Sweep(folder, _ => true, settings, "pictures, icons and sounds", log);

    /// <summary>Deletes the packages, themes and shells beside the settings that
    /// no list and no setting names, by <see cref="SweepKept"/>'s rule. On
    /// Windows a package taken off the list stays in the user's folder. Here
    /// nobody could open that folder, and the file would take its place on
    /// the card for good.</summary>
    internal static void SweepPackages(string folder, string settings, Action<string> log) =>
        Sweep(folder, file => Path.GetExtension(file).ToLowerInvariant() is SoundPackageManager.FileExtension
            or IconPackageManager.FileExtension or PadForge.Common.Themes.ThemeFile.Extension or PadForge.Common.Shells.ShellFile.Extension,
            settings, "packages, themes and shells", log);

    static void Sweep(string folder, Func<string, bool> ours, string settings, string what, Action<string> log)
    {
        try
        {
            if (!Directory.Exists(folder) || !File.Exists(settings)) return;
            string[] files = Directory.GetFiles(folder).Where(ours).ToArray();
            if (files.Length == 0) return;
            if (Directory.GetFiles(Path.GetDirectoryName(Path.GetFullPath(settings)), Path.GetFileName(settings) + ".unreadable-*").Length > 0) return;
            string text = TextOf(settings);
            int gone = 0;
            foreach (string file in files)
            {
                if (text.Contains(Path.GetFileName(file), StringComparison.Ordinal)) continue;
                File.Delete(file);
                gone++;
            }
            if (gone > 0) log($"model: {gone} {what} that no setting names are gone");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or XmlException)
        {
            log($"model: the kept {what} were not looked through: {e.Message}");
        }
    }

    /// <summary>Every text and attribute of an XML file, a line each. Some of
    /// PadForge's settings are JSON, which writes a letter outside ASCII as
    /// its code, so those are read as letters too.</summary>
    static string TextOf(string xml)
    {
        var all = new StringBuilder();
        using (var reader = XmlReader.Create(xml))
            while (reader.Read())
            {
                if (reader.NodeType is XmlNodeType.Text or XmlNodeType.CDATA) all.Append(reader.Value).Append('\n');
                while (reader.MoveToNextAttribute()) all.Append(reader.Value).Append('\n');
            }
        string text = all.ToString();
        return text + Regex.Replace(text, @"\\u([0-9A-Fa-f]{4})", m => ((char)Convert.ToInt32(m.Groups[1].Value, 16)).ToString());
    }

    static bool SameBytes(string a, string b)
    {
        var fa = new FileInfo(a);
        var fb = new FileInfo(b);
        if (fa.Length != fb.Length) return false;
        using var sa = fa.OpenRead();
        using var sb = fb.OpenRead();
        var ba = new byte[81920];
        var bb = new byte[81920];
        while (true)
        {
            int na = sa.ReadAtLeast(ba, ba.Length, throwOnEndOfStream: false);
            int nb = sb.ReadAtLeast(bb, bb.Length, throwOnEndOfStream: false);
            if (na != nb || !ba.AsSpan(0, na).SequenceEqual(bb.AsSpan(0, nb))) return false;
            if (na == 0) return true;
        }
    }

    static void TryDelete(string path)
    {
        try { File.Delete(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    static void AddPackages(JsonElement a, string ext, Func<string, string> register)
    {
        foreach (string token in Tokens(a))
        {
            if (!Transfers.TakeUpload(token, out string upload)) continue;
            try
            {
                string kept = Keep(upload, ext, ProgramFolder, out bool made);
                if (kept != null && register(kept) == null && made) TryDelete(kept);
            }
            finally { Transfers.Remove(upload); }
        }
    }

    static void CreatePackage(JsonElement a, string nameFormat, string ext,
        Func<string, string, IEnumerable<string>, bool> export, Func<string, string> register)
    {
        var files = new List<string>();
        try
        {
            foreach (string token in Tokens(a))
                if (Transfers.TakeUpload(token, out string upload)) files.Add(upload);
            if (files.Count == 0) return;
            string target = FreePath(string.Format(CultureInfo.CurrentCulture, nameFormat, ext));
            string displayName = Path.GetFileNameWithoutExtension(target);
            if (!export(target, displayName, files)) return;
            bool registered = register(target) != null;
            string name = Path.GetFileName(target);
            string token2 = Transfers.OfferCopy(target, name);
            if (!registered) TryDelete(target);
            if (token2 != null)
                Connection.Current?.Tell("transfer", w =>
                {
                    w.WriteString("name", name);
                    w.WriteString("url", PageServer.TransferPath + token2);
                });
        }
        finally
        {
            foreach (string f in files) Transfers.Remove(f);
        }
    }
}
