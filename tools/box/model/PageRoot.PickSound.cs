// The Play Sound step's calls (PadPage.xaml 15573-15600) and the Pick a
// Sound window's (PickSound.cs). Browse... runs PadForge's handler, which
// opens the window when the added packages hold sounds and the file dialog
// when they hold none (PadPage.xaml.cs 2967-3002). On the box the file
// dialog answers with a file the page posted first (Transfers.cs,
// ArmOpen). The box keeps a sound in its "kept" folder, and a package
// beside the program, as it keeps one the Sound Packages card adds
// (PageRoot.Packages.cs). The page reads PackageSoundsOffered to know which
// of the two Browse... opens, since only the file dialog needs a file, which
// the page asks its computer for in the same press.
using System;
using System.IO;
using System.Linq;
using BoxModel.Channel;
using PadForge.Common;
using PadForge.Resources.Strings;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>Whether Browse... opens the Pick a Sound window: an added
    /// package lists a sound (PadPage.xaml.cs 2972-2984). It is raised on
    /// each change of the registry, with SoundPackages.</summary>
    public bool PackageSoundsOffered
        => SoundPackageManager.Packages.Any(p => SoundPackageManager.ListSounds(p.Name).Count > 0);

    partial void WirePickSound()
    {
        SoundPackageManager.RegistryChanged += (_, _) => Raise(nameof(PackageSoundsOffered));
    }

    partial void ConfigurePickSound(GraphWriter gw)
    {
        // The window as its XAML binds it: the list's rows, the picked
        // row, and whether Browse Files shows (PickSoundDialog.xaml 32-72).
        // A row shows its Play button, named for its PlayName, its Name and
        // its Package (58-68).
        gw.Only[typeof(PickSoundDialog)] = new[] { "SoundListItems", "SoundListSelectedIndex", "BrowseButtonVisible" };
        gw.Only[typeof(PickSoundDialog.Item)] = new[] { "Name", "Package", "PlayName" };
        // Browse... (15576-15577): BrowseSoundFile_Click (PadPage.xaml.cs
        // 2947-2982 at b09a9a31c) on the step. With a token, the file the page posted
        // answers the file dialog the handler reaches (WithSoundFile). arg:
        // the step, as {"$ref": id}, and { "token" } when the page sent a
        // file.
        Add(gw, typeof(PadViewModel), "BrowseSoundFile_Click", (o, a, ids) =>
        {
            var pad = (PadViewModel)o;
            if (StepOf(pad, a, ids) is MacroAction step && pad.SoundFilesPage is { } page)
                WithSoundFile(StringOf(a, "token"), () => page.BrowseSoundFile(step));
        });
        // Preview (15578-15579): PreviewSoundFile_Click (3218-3226) plays
        // the step's sound once on the pad's speakers. arg: the step, as
        // {"$ref": id}.
        Add(gw, typeof(PadViewModel), "PreviewSoundFile_Click", (o, a, ids) =>
        {
            var pad = (PadViewModel)o;
            if (StepOf(pad, a, ids) is MacroAction step) pad.SoundFilesPage?.PreviewSoundFile(step);
        });
        // The window's Use Sound and Enter, and a double click on a row off
        // its Play button, with the row the page picked (PickSound.cs).
        // arg: { "index" }.
        Add(gw, typeof(PickSoundDialog), "OkButton_Click", (o, a, _) =>
        {
            if (Shown(o) is { } dlg && TryInt(a, "index", out int index)) dlg.Use(index);
        });
        Add(gw, typeof(PickSoundDialog), "SoundList_MouseDoubleClick", (o, a, _) =>
        {
            if (Shown(o) is { } dlg && TryInt(a, "index", out int index)) dlg.DoubleClick(index);
        });
        // Browse Files (PickSoundDialog.xaml 32-34), with the file the page
        // posted, which answers the file dialog the window's close leads to
        // (PadPage.xaml.cs 2991-3001). A press whose file the page's
        // computer did not give closes the window all the same, and the file
        // dialog answers as canceled. arg: { "token" } when the page sent a
        // file.
        Add(gw, typeof(PickSoundDialog), "BrowseButton_Click", (o, a, _) =>
        {
            if (Shown(o) is { } dlg) WithSoundFile(StringOf(a, "token"), dlg.Browse);
        });
        // Cancel, and Escape (35-36). No arg.
        Add(gw, typeof(PickSoundDialog), "Cancel", (o, _, _) => Shown(o)?.Cancel());
        // A row's Play button (58-63). arg: { "index" }.
        Add(gw, typeof(PickSoundDialog), "Play_Click", (o, a, _) =>
        {
            if (Shown(o) is { } dlg && TryInt(a, "index", out int index)) dlg.Play(index);
        });
    }

    /// <summary>The window, when a pad has it open. A call on one that has
    /// closed does nothing.</summary>
    PickSoundDialog Shown(object o)
        => o is PickSoundDialog dlg && Pads.Any(p => ReferenceEquals(p.PickSoundDialog, dlg)) ? dlg : null;

    /// <summary>The kinds of file the step's file dialog offers first,
    /// sounds and sound packages (FileDialog_SoundFileFilter, Strings.resx
    /// 3691), each as its extension. The dialog offers All Files after
    /// them. The box keeps these kinds only, and Ogg, which the filter does
    /// not name and the box plays.</summary>
    static string[] SoundFileKinds()
    {
        string[] groups = Strings.Instance.FileDialog_SoundFileFilter.Split('|');
        if (groups.Length < 2) return Array.Empty<string>();
        return groups[1].Split(';').Select(p => p.Trim())
            .Where(p => p.StartsWith("*.", StringComparison.Ordinal) && p.Length > 2)
            .Select(p => p.Substring(1)).Append(".ogg").Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    }

    /// <summary>Runs a press that may reach the step's file dialog
    /// (BrowseSoundFileFromDisk, PadPage.xaml.cs 2988-3021 at b09a9a31c). The file the
    /// page posted, when it is of a kind the box keeps (SoundFileKinds), is
    /// kept under its own name (Keep), a sound in <see cref="KeptFolder"/>
    /// and a package beside the program, and answers the dialog. Without it
    /// the dialog answers as canceled. A sound file becomes the step's file
    /// (3020). A package is registered and its sounds offered (3005-3017). A
    /// copy the call made goes again when the dialog did not take it, or
    /// when it is a package PadForge did not register, as Add Package...
    /// drops one (AddPackages).</summary>
    static void WithSoundFile(string token, Action run)
    {
        string upload = null;
        try
        {
            string kept = null;
            bool made = false;
            if (token != null && Transfers.TakeUpload(token, out upload))
            {
                string ext = Path.GetExtension(upload);
                if (SoundFileKinds().Contains(ext, StringComparer.OrdinalIgnoreCase)) kept = Keep(upload, ext, IsPackageFile(upload) ? ProgramFolder : KeptFolder, out made);
            }
            if (kept == null)
            {
                run();
                return;
            }
            bool used;
            using (var open = Transfers.ArmOpen(kept))
            {
                run();
                used = open.Used;
            }
            if (made && (!used || IsPackageFile(kept) && !Registered(kept))) TryDelete(kept);
        }
        finally
        {
            if (upload != null) Transfers.Remove(upload);
        }
    }

    static bool IsPackageFile(string path)
        => path.EndsWith(SoundPackageManager.FileExtension, StringComparison.OrdinalIgnoreCase);

    /// <summary>Whether a package of the registry is the file there.</summary>
    static bool Registered(string path)
    {
        string full = Path.GetFullPath(path);
        return SoundPackageManager.Packages.Any(p => SoundPackageManager.ResolvePath(p.Path) is string at
            && string.Equals(Path.GetFullPath(at), full, StringComparison.Ordinal));
    }
}
