// The calls of the macro editor's picture steps (PictureSteps.cs). Add
// Picture... posts the files the page's computer gave, each as a token, and
// PadForge's handler reads them through its file dialog (Transfers.cs,
// ArmOpen), as Browse... does for a sound (PageRoot.PickSound.cs). The
// handlers read each file at once, so the box keeps none of them. A dialog
// that keeps its picture by the file's path takes it through
// WithKeptPicture, which leaves the box a copy.
using System.Collections.Generic;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigurePictureSteps(GraphWriter gw)
    {
        // Add Picture... (14905-14907 and 15040-15042): AddDreamcastFrame_Click
        // and AddKeyboardScreenFrame_Click (PadPage.xaml.cs 2861-2885 and
        // 2901-2926 at b09a9a31c) on the step. arg: the step, as {"$ref": id}, and
        // { "tokens" }, the files the page posted.
        Add(gw, typeof(PadViewModel), "AddDreamcastFrame_Click", (o, a, ids) =>
        {
            var pad = (PadViewModel)o;
            if (StepOf(pad, a, ids) is MacroAction step && pad.PictureStepsPage is { } page)
                WithPictureFiles(a, () => page.AddDreamcastFrame(step));
        });
        Add(gw, typeof(PadViewModel), "AddKeyboardScreenFrame_Click", (o, a, ids) =>
        {
            var pad = (PadViewModel)o;
            if (StepOf(pad, a, ids) is MacroAction step && pad.PictureStepsPage is { } page)
                WithPictureFiles(a, () => page.AddKeyboardScreenFrame(step));
        });
        // A picture's button (14918-14922 and 15053-15057): the step's
        // remove with the picture's place in the list (2898 and 2940). arg:
        // the step, as {"$ref": id}, and { "index" }.
        Add(gw, typeof(PadViewModel), "RemoveDreamcastFrame_Click", (o, a, ids) =>
        {
            if (StepOf((PadViewModel)o, a, ids) is MacroAction step && TryInt(a, "index", out int index))
                PadPage.RemoveDreamcastFrame(step, index);
        });
        Add(gw, typeof(PadViewModel), "RemoveKeyboardScreenFrame_Click", (o, a, ids) =>
        {
            if (StepOf((PadViewModel)o, a, ids) is MacroAction step && TryInt(a, "index", out int index))
                PadPage.RemoveKeyboardScreenFrame(step, index);
        });
    }

    /// <summary>Runs a press whose file dialog takes a picture PadForge
    /// keeps by its path (FlydigiScreenDialog.xaml.cs 251-277 and
    /// KeyboardScreenDialog.xaml.cs 225-253), with the first file the page
    /// posted. The box keeps the file in <see cref="KeptFolder"/> under its
    /// own name (Keep), and PadForge stores it by a path from the program's
    /// folder. Without a file the dialog answers as canceled. A file of
    /// another kind than the dialogs' filter offers first is kept as .png
    /// when it holds a picture, and otherwise stays where it was posted, for
    /// PadForge's lines to refuse. The copy goes again when the dialog did
    /// not take it. Answers the copy the dialog holds when this call made
    /// it, else null.</summary>
    static string WithKeptPicture(JsonElement a, System.Action run, System.Func<string, bool> holds)
    {
        string upload = null;
        try
        {
            string path = null;
            bool made = false;
            if (Tokens(a) is { Count: > 0 } tokens && Transfers.TakeUpload(tokens[0], out upload))
                path = PictureKind(upload) is string kind ? Keep(upload, kind, KeptFolder, out made) : upload;
            if (path == null)
            {
                run();
                return null;
            }
            using (Transfers.ArmOpen(path)) run();
            if (!made) return null;
            if (holds(path)) return path;
            TryDelete(path);
            return null;
        }
        finally
        {
            if (upload != null) Transfers.Remove(upload);
        }
    }

    /// <summary>The kind a picture's copy is kept under, or null for a file
    /// that holds none (BoxModel.BoxPictures).</summary>
    static string PictureKind(string upload)
    {
        string ext = System.IO.Path.GetExtension(upload).ToLowerInvariant();
        if (ext is ".png" or ".jpg" or ".jpeg" or ".bmp" or ".gif") return ext;
        try { return BoxPictures.Read(PadForge.Common.MenuIconResolver.ReadCapped(upload)) is { Frames.Length: > 0 } ? ".png" : null; }
        catch (System.Exception e) when (e is System.IO.IOException or System.UnauthorizedAccessException or System.NotSupportedException) { return null; }
    }

    /// <summary>Runs an Add Picture... press with the files the page posted
    /// answering its file dialog, in the order the page gave them, and
    /// without one the dialog answers as canceled, as a person's Cancel.
    /// Each posted file goes once the press is done.</summary>
    static void WithPictureFiles(JsonElement a, System.Action run)
    {
        var files = new List<string>();
        try
        {
            if (a.ValueKind == JsonValueKind.Object && a.TryGetProperty("tokens", out var tokens)
                && tokens.ValueKind == JsonValueKind.Array)
            {
                foreach (var t in tokens.EnumerateArray())
                    if (t.ValueKind == JsonValueKind.String && Transfers.TakeUpload(t.GetString(), out string path))
                        files.Add(path);
            }
            if (files.Count == 0)
            {
                run();
                return;
            }
            using (Transfers.ArmOpen(files))
                run();
        }
        finally
        {
            foreach (var f in files) Transfers.Remove(f);
        }
    }
}
