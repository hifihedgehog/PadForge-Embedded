// Files the box hands a page: the box's answer to PadForge's save dialogs.
// PadForge's lines write to the path a SaveFileDialog gives them (Export,
// MainWindow.xaml.cs 7191-7217). On the box a page asks for such a file
// with a call, which arms the dialog for that call alone. ShowDialog then
// answers as Save, with a path the box picks in its own folder, and after
// the call's lines the written file is offered to the page that asked,
// which fetches it once by its token (PageServer.cs). Outside such a call
// ShowDialog answers as Cancel, as it always has on the box.
using System;
using System.Collections.Concurrent;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace BoxModel;

public static class Transfers
{
    /// <summary>How long an offer the page has not fetched is kept.</summary>
    static readonly TimeSpan Keep = TimeSpan.FromMinutes(10);

    static string s_root;
    static readonly ConcurrentDictionary<string, Offered> s_offers = new(StringComparer.Ordinal);
    [ThreadStatic] static Save t_save;

    sealed record Offered(string Path, string Name, DateTime At);

    /// <summary>The folder for handed files, emptied at each start, since
    /// an offer does not outlive the process that made it.</summary>
    public static void Start(string root)
    {
        s_root = Path.GetFullPath(root);
        if (Directory.Exists(s_root)) Directory.Delete(s_root, recursive: true);
        Directory.CreateDirectory(s_root);
        s_offers.Clear();
    }

    /// <summary>A save a page asked for, armed for one call on the thread
    /// that applies it. Dispose disarms it.</summary>
    public sealed class Save : IDisposable
    {
        internal string Path;

        /// <summary>The name the page saves the file under: the one
        /// PadForge's lines gave the dialog.</summary>
        public string Name { get; internal set; }

        public void Dispose()
        {
            if (ReferenceEquals(t_save, this)) t_save = null;
        }

        /// <summary>After the call's lines: the written file's token, or null
        /// when the lines wrote nothing, whose folder then goes.</summary>
        public string Offer()
        {
            Dispose();
            if (Path == null) return null;
            if (!File.Exists(Path) || new FileInfo(Path).Length == 0)
            {
                Remove(Path);
                return null;
            }
            Prune();
            string token = Token();
            s_offers[token] = new Offered(Path, Name, DateTime.UtcNow);
            return token;
        }
    }

    /// <summary>Arms the save dialog for the call being applied.</summary>
    public static Save ArmSave()
    {
        var s = new Save();
        t_save = s;
        return s;
    }

    /// <summary>SaveFileDialog.ShowDialog's answer: Save, with a path of the
    /// box's own, while a call armed it and has not used it, else Cancel.
    /// The name PadForge's lines suggest is kept as the page's label and
    /// never steers the path.</summary>
    internal static bool AnswerSave(Microsoft.Win32.FileDialog dialog)
    {
        var s = t_save;
        if (s == null || s.Path != null || s_root == null) return false;
        string dir = System.IO.Path.Combine(s_root, Token());
        Directory.CreateDirectory(dir);
        s.Name = Label(dialog.FileName, dialog.DefaultExt);
        s.Path = System.IO.Path.Combine(dir, "file" + Extension(s.Name));
        dialog.FileName = s.Path;
        return true;
    }

    /// <summary>Takes an offer once: its file and the page's name for it.
    /// A token the box did not give, has served, or gave more than ten
    /// minutes ago finds nothing.</summary>
    public static bool Take(string token, out string path, out string name)
    {
        path = name = null;
        Prune();
        if (token == null || !s_offers.TryRemove(token, out var o)) return false;
        if (!File.Exists(o.Path)) { Remove(o.Path); return false; }
        path = o.Path;
        name = o.Name;
        return true;
    }

    /// <summary>Deletes a served or dropped file and its folder.</summary>
    public static void Remove(string path)
    {
        try
        {
            string dir = System.IO.Path.GetDirectoryName(path);
            if (dir != null && s_root != null && dir.StartsWith(s_root + System.IO.Path.DirectorySeparatorChar, StringComparison.Ordinal))
                Directory.Delete(dir, recursive: true);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    static void Prune()
    {
        var old = DateTime.UtcNow - Keep;
        foreach (var kv in s_offers)
            if (kv.Value.At < old && s_offers.TryRemove(kv.Key, out var o)) Remove(o.Path);
    }

    static string Token() => Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();

    /// <summary>The last segment of the suggested name over either
    /// separator, without control characters, at most 120 characters,
    /// with the dialog's default extension when it has none.</summary>
    static string Label(string suggested, string defaultExt)
    {
        string leaf = suggested ?? string.Empty;
        int cut = Math.Max(leaf.LastIndexOf('/'), leaf.LastIndexOf('\\'));
        if (cut >= 0) leaf = leaf[(cut + 1)..];
        var sb = new StringBuilder(leaf.Length);
        foreach (char c in leaf)
            if (c >= ' ' && c != (char)0x7F) sb.Append(c);
        leaf = sb.ToString().Trim();
        if (leaf.Length > 120) leaf = leaf[..120];
        if (leaf.Length == 0) leaf = "file";
        if (System.IO.Path.GetExtension(leaf).Length == 0 && !string.IsNullOrEmpty(defaultExt))
            leaf += defaultExt.StartsWith('.') ? defaultExt : "." + defaultExt;
        return leaf;
    }

    static readonly Regex s_ext = new(@"^\.[A-Za-z0-9]{1,10}$", RegexOptions.CultureInvariant);

    /// <summary>The label's extension when it is a plain one, else none.</summary>
    static string Extension(string label)
    {
        string ext = System.IO.Path.GetExtension(label);
        return s_ext.IsMatch(ext) ? ext : string.Empty;
    }
}
