// The first line of a recording's system part on the box. PadForge's names
// the Windows build, its version name and edition, read from the registry,
// and the processor count (WindowsLine, ProblemRecorderHost.Facts.cs
// 173-185 at b09a9a31c, which FactLines writes first, 242). On the box the registry is
// empty (shims/BoundaryRegistry.cs) and the build is the kernel's, so that
// line would call the box's system Windows. The box's line names the system
// it runs on in the same order: the kernel's release, the system's own name
// and the processor count (lines.json ProblemRecorderHost.Facts.cs).
using System;
using System.Globalization;
using System.IO;
using System.Text;

namespace BoxModel;

internal static class BoxSystem
{
    /// <summary>"Linux", the kernel's release, the system's PRETTY_NAME
    /// when os-release has one, and the processor count.</summary>
    internal static string Line()
    {
        var sb = new StringBuilder("Linux ");
        sb.Append(Read("/proc/sys/kernel/osrelease") ?? System.Environment.OSVersion.Version.ToString());
        string name = PrettyName();
        if (!string.IsNullOrEmpty(name)) sb.Append(", ").Append(name);
        sb.Append(", ").Append(System.Environment.ProcessorCount.ToString(CultureInfo.InvariantCulture)).Append(" processors");
        return sb.ToString();
    }

    static string Read(string path)
    {
        try { return File.ReadAllText(path).Trim(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>PRETTY_NAME from /etc/os-release, or from /usr/lib/os-release
    /// when the first is missing (os-release(5)). A value in quotes is
    /// unquoted, and a backslash before a character keeps the
    /// character.</summary>
    static string PrettyName()
    {
        string text = Read("/etc/os-release") ?? Read("/usr/lib/os-release");
        if (text == null) return null;
        foreach (string raw in text.Split('\n'))
        {
            string line = raw.Trim();
            if (!line.StartsWith("PRETTY_NAME=", StringComparison.Ordinal)) continue;
            string value = line.Substring("PRETTY_NAME=".Length);
            if (value.Length >= 2 && (value[0] == '"' || value[0] == '\'') && value[^1] == value[0])
                value = value.Substring(1, value.Length - 2);
            var sb = new StringBuilder(value.Length);
            for (int i = 0; i < value.Length; i++)
            {
                if (value[i] == '\\' && i + 1 < value.Length) i++;
                sb.Append(value[i]);
            }
            return sb.ToString();
        }
        return null;
    }
}
