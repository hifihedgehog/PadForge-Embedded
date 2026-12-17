// The Sound Packages and Icon Packages cards (PadPage.xaml 13401-13438 and
// 17379-17433): the registries they list, with Add, Create and Remove. On
// Windows a package is a file the user keeps where they choose, and the
// registry names its path (SoundPackageManager.cs 9-27). On the box the
// user's file comes from the page, so the box keeps it beside the program,
// the place PadForge's own words give for packages that stay portable
// (Pad_Audio_Packages_Desc, Strings.resx 4399) and where it lands a
// profile's bundled packages (ProfileTransfer.cs 264-279), and registers
// it there. Create writes the new package there as well, registers it, and
// hands the page a copy, as a save dialog's file goes to the page
// (Transfers.cs).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Common;
using PadForge.Resources.Strings;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>The packages each card lists, as RefreshSoundPackages and
    /// RefreshIconPackages hand them to the cards' lists (PadPage.xaml.cs
    /// 3088-3093 and 3151-3156).</summary>
    public IReadOnlyList<SoundPackageManager.PackageRef> SoundPackages => SoundPackageManager.Packages;
    public IReadOnlyList<IconPackageManager.PackageRef> IconPackages => IconPackageManager.Packages;

    partial void WirePackages()
    {
        // The page's lists follow each registry, as PadPage's do
        // (PadPage.xaml.cs 556-561, 3082-3093 and 3145-3156).
        SoundPackageManager.RegistryChanged += (_, _) => Raise(nameof(SoundPackages));
        IconPackageManager.RegistryChanged += (_, _) => Raise(nameof(IconPackages));
    }

    partial void ConfigurePackages(GraphWriter gw)
    {
        // Add Package... (PackageAdd_Click, PadPage.xaml.cs 3095-3108, and
        // IconPackageAdd_Click, 3158-3171) with the files the page posted
        // first, marked for an open dialog, since the dialog offers All
        // Files beside the packages (Strings.resx 3631, 3637 and 3638). Each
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
        // and 678), with " (2)" and up where a file of that name is there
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
        // name and leaves its file. arg: { "name": the package's Name }.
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
    /// (SoundPackageManager.cs 345 and IconPackageManager.cs 420).</summary>
    static string ProgramFolder => AppDomain.CurrentDomain.BaseDirectory;

    /// <summary>A free path beside the program for a file of that name:
    /// the name itself, else the name with " (2)" and up before its
    /// extension, as ProfileTransfer lands a package (ProfileTransfer.cs
    /// 468-476).</summary>
    static string FreePath(string fileName)
    {
        string target = Path.Combine(ProgramFolder, fileName);
        if (!File.Exists(target)) return target;
        string stem = Path.GetFileNameWithoutExtension(fileName), ext = Path.GetExtension(fileName);
        int n = 2;
        do target = Path.Combine(ProgramFolder, $"{stem} ({n++}){ext}"); while (File.Exists(target));
        return target;
    }

    /// <summary>Keeps an uploaded file beside the program under its own
    /// stem and the card's package extension, as ProfileTransfer lands only
    /// a package-named file there (ProfileTransfer.cs 265-276), so no
    /// upload takes a program file's name or kind: the file there already
    /// when it holds the same bytes, as TryLandEntry keeps one it finds
    /// (459-466), else a copy at a free path. A stem with nothing in it is
    /// "file", as a handed file's name is (Transfers.cs, Label). made says
    /// whether this call wrote the file. Null when the copy fails.</summary>
    static string Keep(string upload, string ext, out bool made)
    {
        made = false;
        string stem = Path.GetFileNameWithoutExtension(Path.GetFileName(upload)).Trim();
        string name = (stem.Length == 0 ? "file" : stem) + ext;
        string same = Path.Combine(ProgramFolder, name);
        try
        {
            if (File.Exists(same) && SameBytes(upload, same)) return same;
            string target = FreePath(name);
            File.Copy(upload, target);
            made = true;
            return target;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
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
                string kept = Keep(upload, ext, out bool made);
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
