// What a reWASD import says of keys, mouse input and controllers that
// reWASD kept from Windows (RewasdTranslator.cs 308-311 and 1210-1221).
// PadForge marks each as partly carried over and names the switch that does
// it on a PC: Consume Mapped Inputs for keys, mouse buttons, the wheel and
// mouse movement, and Hide from Games for a controller. The box needs no
// switch. A keyboard, a mouse or a controller plugged into it reaches the
// computer only through a virtual controller, so what reWASD stopped is
// stopped, and the lines count as carried over. A key or a movement the file
// maps without an unmap keeps its note, with the box's words
// (PlatformWords.cs), since in reWASD the input itself reaches the computer
// too.
//
// Three things that PadForge counts as carried over do nothing on the box, and
// their lines say so. Its virtual mouse moves the pointer and cannot place it,
// so no absolute mouse, no region and no cursor position works. It has no
// screen for the On-Screen Keyboard. And a layer of reWASD's that hands the
// keyboard or the mouse back to Windows hands it to nobody here, since a key
// without a row stays on the box.
using System.IO;
using PadForge.Common.ConfigImport;
using PadForge.SteamWorkshop.Translation;

namespace BoxModel;

internal static class ImportNotes
{
    static readonly HashSet<string> s_holdHere = new(StringComparer.Ordinal)
    {
        ImportReasons.ConsumeKeys, ImportReasons.HideController,
    };

    const string NoPlace = "Box_Import_NoPlace", NoScreenKeyboard = "Box_Import_NoScreenKeyboard", OwnKeyboard = "Box_Import_OwnKeyboard";

    /// <summary>DS4Windows keeps its special actions in Actions.xml, one
    /// folder above its profiles, and the importer looks for it there
    /// (ForeignConfigReader.cs 153-173). A page hands the box its files one by
    /// one, each in a folder of its own (Transfers.cs), so this one is kept
    /// where that look finds it, for the profiles that come after it, until
    /// the box starts again. True when the file is this one.</summary>
    internal static bool KeepsActions(string path)
    {
        if (!string.Equals(Path.GetExtension(path), ".xml", StringComparison.OrdinalIgnoreCase)
            || ForeignConfigReader.ReadCapped(path, out _) is not { } bytes
            || ForeignConfigReader.TryParseXml(bytes, out _)?.Root?.Name.LocalName != "Actions") return false;
        File.WriteAllBytes(Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(Path.GetFullPath(path)))!, "Actions.xml"), bytes);
        return true;
    }

    /// <summary>What a file of another program comes to on the box.</summary>
    internal static ForeignImportResult Read(string path) => KeepsActions(path)
        ? new ForeignImportResult { Kind = ForeignConfigKind.Ds4Windows, RefusedKey = "Box_Import_ActionsKept" }
        : Settle(ForeignConfigImporter.Translate(path));

    internal static ForeignImportResult Settle(ForeignImportResult result)
    {
        var report = result.Report;
        if (report == null) return result;
        foreach (var entry in report.Entries)
        {
            if (entry.Status == TranslationStatus.Partial && s_holdHere.Contains(entry.ReasonKey))
            {
                entry.Status = TranslationStatus.Clean;
                entry.ReasonKey = "";
                entry.ReasonArgs.Clear();
                report.PartialCount--;
                report.CleanCount++;
            }
            // RewasdTranslator.cs 860-871 and 2258, Ds4WindowsTranslator.cs 2059.
            else if (entry.Status == TranslationStatus.Clean && entry.Binding.StartsWith("unlock", StringComparison.Ordinal)) Leave(report, entry, OwnKeyboard);
            else if (entry.Emitted == "MouseLimitRegion" || entry.Binding == "Absolute mouse") Leave(report, entry, NoPlace);
        }
        return result;
    }

    /// <summary>The same for a Steam config. A row that places the pointer
    /// names a finger's Pointer X or Pointer Y (PhysicalSlotResolver.cs
    /// 986-1000), a macro's line names the macro (ConfigTranslator.cs, MacroEmit), and
    /// the button for Steam's keyboard has none, so it gets one.</summary>
    internal static TranslatedProfile Settle(TranslatedProfile translated)
    {
        var report = translated.Report;
        if (report == null) return translated;
        var places = translated.Macros
            .Where(m => m.Action is TranslatedMacroAction.MouseLimitRegion or TranslatedMacroAction.MoveMouseToScreenPosition)
            .Select(m => ConfigTranslator.MacroLabel(m.Name)).ToHashSet(StringComparer.Ordinal);
        foreach (var entry in report.Entries)
            if (entry.Status is TranslationStatus.Clean or TranslationStatus.Partial
                && (entry.Emitted.Contains(" Pointer X", StringComparison.Ordinal) || entry.Emitted.Contains(" Pointer Y", StringComparison.Ordinal)
                    || places.Contains(entry.Emitted.Split(" <- ")[0]))) Leave(report, entry, NoPlace);
        foreach (var macro in translated.Macros)
            if (macro.Action == TranslatedMacroAction.ShowOnScreenKeyboard)
                report.Add(TranslationStatus.Skipped, NoScreenKeyboard, macro.Name, "controller_action SHOW_KEYBOARD");
        return translated;
    }

    /// <summary>Counts a line as one that did not come across.</summary>
    static void Leave(TranslationReport report, TranslationEntry entry, string reason)
    {
        if (entry.Status == TranslationStatus.Clean) report.CleanCount--;
        else if (entry.Status == TranslationStatus.Partial) report.PartialCount--;
        else return;
        entry.Status = TranslationStatus.Skipped;
        entry.ReasonKey = reason;
        entry.ReasonArgs.Clear();
        report.SkippedCount++;
    }
}
