// PadForge's one way to hand the user's shell something (Common/ShellLaunch.cs),
// on a box, which has no such user. PadForge starts a program there for a Run
// Program step, a page in the browser for a link and Explorer for a folder.
//
// Here nothing starts. .NET on Linux runs what UseShellExecute names when it is
// a program, so a profile somebody else wrote could name one, and its Run
// Program step would run it with the rights of the box's program and beside its
// access code. The editor on the page does not offer the step (CatalogRoot), but
// a profile or the settings of a PC can hold it. The step stays in them, does
// nothing, and works again on the PC.
#nullable disable
using System;
using System.Diagnostics;

namespace PadForge.Common;

internal static class ShellLaunch
{
    const string Why = "The box starts no programs.";

    internal static Process Start(ProcessStartInfo psi) => null;

    internal static Process Start(string fileName, string arguments) => null;

    internal static bool TryStart(ProcessStartInfo psi, out string why)
    {
        why = Why;
        return false;
    }

    internal static Process StartOwnHelper(ProcessStartInfo psi) => null;

    internal static Process StartWithoutFeedback(ProcessStartInfo psi) => null;

    /// <summary>STARTF_FORCEOFFFEEDBACK (STARTUPINFO, processthreadsapi.h).</summary>
    internal const int StartfForceOffFeedback = 0x80;

    internal static string Explorer => "explorer.exe";

    /// <summary>The clipboard of the box, which the page passes on.</summary>
    internal static void SetClipboardText(string text) => System.Windows.Clipboard.SetText(text);
}
