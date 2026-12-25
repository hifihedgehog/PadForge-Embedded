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
using PadForge.Common.ConfigImport;
using PadForge.SteamWorkshop.Translation;

namespace BoxModel;

internal static class ImportNotes
{
    static readonly HashSet<string> s_holdHere = new(StringComparer.Ordinal)
    {
        ImportReasons.ConsumeKeys, ImportReasons.HideController,
    };

    internal static ForeignImportResult Settle(ForeignImportResult result)
    {
        var report = result.Report;
        if (report == null) return result;
        foreach (var entry in report.Entries)
        {
            if (entry.Status != TranslationStatus.Partial || !s_holdHere.Contains(entry.ReasonKey)) continue;
            entry.Status = TranslationStatus.Clean;
            entry.ReasonKey = "";
            entry.ReasonArgs.Clear();
            report.PartialCount--;
            report.CleanCount++;
        }
        return result;
    }
}
