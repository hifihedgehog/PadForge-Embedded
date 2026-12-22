// The script libraries Save a Library hands over (Extras, Automation, Scripts).
// PadForge's libraries reach its pipe through Windows' own calls. On the box the
// pipe is a Unix socket (shims/BoxPipes.cs), and the box has Python, so the
// Python library goes out with PadForge's lines whole and the socket's lines
// after its pipe's (padforge_box.py), which take over where Python has no
// Windows calls. The same file still works beside PadForge on a PC. AutoHotkey
// runs on Windows alone and the box has no PowerShell, so those two go out as
// PadForge carries them.
#nullable disable
using System.IO;
using System.Text;
using PadForge.Services.Automation;

namespace BoxModel;

internal static class BoxLibraries
{
    /// <summary>padforge.py's import of the Windows calls (line 93), and the
    /// heading its pipe's lines end before (575).</summary>
    private const string Calls = "import _winapi\n", AfterPipe = "# \u2500\u2500 Answers and controls \u2500\u2500\n";

    /// <summary>A library's bytes, the Python one with the socket's lines.
    /// PadForge's own bytes when a later PadForge moved the two
    /// places.</summary>
    internal static byte[] Read(AutomationLibraryKind kind)
    {
        byte[] own = AutomationLibraries.Read(kind);
        if (kind != AutomationLibraryKind.Python) return own;
        var utf8 = new UTF8Encoding(false);
        string text = utf8.GetString(own);
        bool crlf = text.Contains("\r\n", StringComparison.Ordinal);
        if (crlf) text = text.Replace("\r\n", "\n", StringComparison.Ordinal);
        if (Once(text, Calls) is not { } import || Once(text, AfterPipe) is not { } after || after < import) return own;
        text = text[..import]
            + "try:\n    import _winapi\nexcept ImportError:\n    # Linux, where the pipe is a socket.\n    _winapi = None\n"
            + text[(import + Calls.Length)..after] + Socket() + "\n\n" + text[after..];
        return utf8.GetBytes(crlf ? text.Replace("\n", "\r\n", StringComparison.Ordinal) : text);
    }

    /// <summary>Where a line stands that the text holds once, or null.</summary>
    private static int? Once(string text, string line)
    {
        int at = text.IndexOf("\n" + line, StringComparison.Ordinal);
        return at >= 0 && text.IndexOf("\n" + line, at + 1, StringComparison.Ordinal) < 0 ? at + 1 : null;
    }

    private static string Socket()
    {
        using var stream = typeof(BoxLibraries).Assembly.GetManifestResourceStream("BoxModel.padforge_box.py");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd().Replace("\r\n", "\n", StringComparison.Ordinal);
    }
}
