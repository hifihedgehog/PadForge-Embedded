// The calls of the macro editor's picture steps (PictureSteps.cs). Add
// Picture... posts the files the page's computer gave, each as a token, and
// PadForge's handler reads them through its file dialog (Transfers.cs,
// ArmOpen), as Browse... does for a sound (PageRoot.PickSound.cs). The
// handlers read each file at once, so the box keeps none of them.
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
        // 2901-2926) on the step. arg: the step, as {"$ref": id}, and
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
