// Files the box hands a page: the box's answer to PadForge's save dialogs.
// PadForge's lines write to the path a SaveFileDialog gives them (Export,
// MainWindow.xaml.cs 7253-7279). On the box a page asks for such a file
// with a call, which arms the dialog for that call alone. ShowDialog then
// answers as Save, with a path the box picks in its own folder, and after
// the call's lines the written file is offered to the page that asked,
// which fetches it once by its token (PageServer.cs). Outside such a call
// ShowDialog answers as Cancel, as it always has on the box.
//
// Files a page hands the box take the other way: a dropped profile file,
// which the page uploads and names by its token in the call that imports
// it (PageRoot.Profiles.cs). A file for PadForge's open dialogs comes the
// same way: the call that names it arms the dialog for that call alone,
// and ShowDialog then answers as Open with the file (Controller Presets'
// Import from File, ManagePresets.cs).
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace BoxModel;

public static class Transfers
{
    /// <summary>How long an offer the page has not fetched is kept.</summary>
    static readonly TimeSpan Keep = TimeSpan.FromMinutes(10);

    static string s_root;
    static readonly ConcurrentDictionary<string, Offered> s_offers = new(StringComparer.Ordinal);
    [ThreadStatic] static Save t_save;
    [ThreadStatic] static Open t_open;

    sealed record Offered(string Path, string Name, DateTime At);

    /// <summary>The folder for handed files, emptied at each start, since
    /// an offer does not outlive the process that made it.</summary>
    public static void Start(string root)
    {
        s_root = Path.GetFullPath(root);
        if (Directory.Exists(s_root)) Directory.Delete(s_root, recursive: true);
        Directory.CreateDirectory(s_root);
        s_offers.Clear();
        s_uploads.Clear();
        Interlocked.Exchange(ref s_inFlight, 0);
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

    /// <summary>A save that stays on the box, armed for one call on the
    /// thread that applies it: the theme builder's, whose file PadForge
    /// lists where it was written (ThemeBuilderDialog.xaml.cs 631-655).
    /// Dispose disarms it.</summary>
    public sealed class SaveHere : IDisposable
    {
        internal string Path;

        public void Dispose()
        {
            if (ReferenceEquals(t_here, this)) t_here = null;
        }
    }

    [ThreadStatic] static SaveHere t_here;

    /// <summary>Arms the save dialog for the call being applied to answer
    /// in its own folder (ArmSaveHere's answer, AnswerSave).</summary>
    public static SaveHere ArmSaveHere()
    {
        var s = new SaveHere();
        t_here = s;
        return s;
    }

    /// <summary>A free path in a folder for a file of that name: the name
    /// itself, else the name with " (2)" and up before its extension, as
    /// ProfileTransfer lands a package (ProfileTransfer.cs 511-519). A name
    /// that would pass the 255 bytes Linux takes loses the last letters
    /// before the number.</summary>
    internal static string FreePath(string folder, string fileName)
    {
        string stem = System.IO.Path.GetFileNameWithoutExtension(fileName), ext = System.IO.Path.GetExtension(fileName);
        for (int n = 1; ; n++)
        {
            string end = n == 1 ? ext : $" ({n}){ext}";
            string target = System.IO.Path.Combine(folder, Cut(stem, 255 - Encoding.UTF8.GetByteCount(end)) + end);
            if (!File.Exists(target)) return target;
        }
    }

    /// <summary>As many whole characters from a text's start as fit in so
    /// many bytes of UTF-8.</summary>
    static string Cut(string text, int bytes)
    {
        int length = 0;
        foreach (Rune r in text.EnumerateRunes())
        {
            if ((bytes -= r.Utf8SequenceLength) < 0) return text.Substring(0, length);
            length += r.Utf16SequenceLength;
        }
        return text;
    }

    /// <summary>SaveFileDialog.ShowDialog's answer: Save, with a path of the
    /// box's own, while a call armed it and has not used it, else Cancel.
    /// The name PadForge's lines suggest is kept as the page's label and
    /// never steers the path.</summary>
    internal static bool AnswerSave(Microsoft.Win32.FileDialog dialog)
    {
        // A save that stays on the box answers as the person who takes the
        // folder and the name the dialog opens with, which is the program's
        // folder and the theme's name for the builder
        // (ThemeBuilderDialog.xaml.cs 630-638). A file there already is
        // kept, and the answer takes a free name beside it (FreePath), since
        // the box has no one to ask whether to replace it (OverwritePrompt,
        // 636).
        var here = t_here;
        if (here != null)
        {
            string folder = dialog.InitialDirectory, name = System.IO.Path.GetFileName(dialog.FileName);
            if (here.Path != null || folder.Length == 0 || string.IsNullOrEmpty(name)) return false;
            here.Path = FreePath(folder, name);
            dialog.FileName = here.Path;
            return true;
        }
        var s = t_save;
        if (s == null || s.Path != null || s_root == null) return false;
        string dir = System.IO.Path.Combine(s_root, Token());
        Directory.CreateDirectory(dir);
        s.Name = Label(dialog.FileName, dialog.DefaultExt);
        s.Path = System.IO.Path.Combine(dir, "file" + Extension(s.Name));
        dialog.FileName = s.Path;
        return true;
    }

    /// <summary>The name a status line shows for a file PadForge's lines
    /// wrote to the path the armed save dialog gave them: the name the page
    /// saves the file under, since the page's computer, not the box's
    /// folder, is where the file goes. Any other path comes back
    /// unchanged.</summary>
    public static string ShownName(string path)
    {
        var s = t_save;
        return s != null && s.Path != null && string.Equals(s.Path, path, StringComparison.Ordinal) ? s.Name : path;
    }

    /// <summary>An open a page asked for with a file it sent, armed for one
    /// call on the thread that applies it. Dispose disarms it.</summary>
    public sealed class Open : IDisposable
    {
        internal string Path;
        internal string[] Paths;
        internal bool Used;

        public void Dispose()
        {
            if (ReferenceEquals(t_open, this)) t_open = null;
        }
    }

    /// <summary>Arms the open dialog for the call being applied, with the
    /// file the page sent (TakeUpload).</summary>
    public static Open ArmOpen(string path)
    {
        var o = new Open { Path = path };
        t_open = o;
        return o;
    }

    /// <summary>Arms the open dialog with several files the page sent, the
    /// first its FileName and all of them its FileNames in their order, as
    /// a dialog with Multiselect gives them.</summary>
    public static Open ArmOpen(IReadOnlyList<string> paths)
    {
        var o = new Open { Path = paths.Count > 0 ? paths[0] : null, Paths = paths.ToArray() };
        t_open = o;
        return o;
    }

    /// <summary>OpenFileDialog.ShowDialog's answer: Open, with the file the
    /// page sent, while a call armed it and has not used it, else
    /// Cancel.</summary>
    internal static bool AnswerOpen(Microsoft.Win32.FileDialog dialog)
    {
        var o = t_open;
        if (o == null || o.Used || o.Path == null) return false;
        o.Used = true;
        dialog.FileName = o.Path;
        if (o.Paths != null) dialog.SetFileNames(o.Paths);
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

    /// <summary>The most one upload may hold: ProfileTransfer's cap on one
    /// bundled package (ProfileTransfer.cs 527), the most PadForge writes
    /// from one import. The number is the box's own, since PadForge reads a
    /// file already on its disk. Another tool's config passes it, so
    /// PadForge's own 16 MiB refusal (ForeignConfigReader.cs 31) reaches the
    /// page.</summary>
    public const long MaxUpload = 512L * 1024 * 1024;

    /// <summary>The most the uploads not yet imported may hold
    /// together.</summary>
    const long MaxPending = 2 * MaxUpload;

    /// <summary>How long an upload may bring nothing. A phone that left the
    /// Wi-Fi in the middle of one says nothing more, and what it had sent
    /// would count against <see cref="MaxPending"/> until the program
    /// stops.</summary>
    static readonly TimeSpan Silence = TimeSpan.FromSeconds(30);

    sealed record Uploaded(string Path, DateTime At, long Bytes);
    static readonly ConcurrentDictionary<string, Uploaded> s_uploads = new(StringComparer.Ordinal);
    static long s_inFlight;

    /// <summary>Why the box refused an upload.</summary>
    public enum Refusal { None, Name, Type, Size, Full }

    /// <summary>Writes a page's file into a folder of its own, under the
    /// file's own name, since PadForge names an import from it
    /// (Ds4WindowsTranslator.cs 67, DsxTranslator.cs 85, RewasdTranslator.cs
    /// 253-258, ImportConfigDialog.xaml.cs 61). The name keeps its last
    /// segment over either separator, without control characters, and must
    /// pass <paramref name="takes"/> and fit one Linux file name. The file
    /// may hold <paramref name="cap"/> bytes. An upload that falls silent
    /// (<see cref="Silence"/>) throws a TimeoutException while its last read
    /// still waits, so the caller closes the connection.</summary>
    public static async Task<(string Token, Refusal Why)> Receive(string name, Func<string, bool> takes, Stream body, long declared,
        CancellationToken ct, long cap = MaxUpload)
    {
        Prune();
        string leaf = Leaf(name);
        if (leaf == null || s_root == null) return (null, Refusal.Name);
        if (!takes(leaf)) return (null, Refusal.Type);
        if (declared > cap) return (null, Refusal.Size);
        if (Pending() + Math.Max(declared, 0) > MaxPending) return (null, Refusal.Full);
        string token = Token();
        string dir = System.IO.Path.Combine(s_root, token);
        Directory.CreateDirectory(dir);
        string path = System.IO.Path.Combine(dir, leaf);
        long total = 0;
        var why = Refusal.None;
        try
        {
            using var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write);
            var buffer = new byte[81920];
            int n;
            while ((n = await Next(body, buffer, ct)) > 0)
            {
                total += n;
                Interlocked.Add(ref s_inFlight, n);
                if (total > cap) { why = Refusal.Size; break; }
                if (Pending() > MaxPending) { why = Refusal.Full; break; }
                await file.WriteAsync(buffer.AsMemory(0, n), ct);
            }
        }
        catch
        {
            Interlocked.Add(ref s_inFlight, -total);
            Remove(path);
            throw;
        }
        Interlocked.Add(ref s_inFlight, -total);
        if (why == Refusal.None && Swells(path)) why = Refusal.Size;
        if (why != Refusal.None)
        {
            Remove(path);
            return (null, why);
        }
        s_uploads[token] = new Uploaded(path, DateTime.UtcNow, total);
        return (token, Refusal.None);
    }

    /// <summary>The most the texts of a package may hold together once they
    /// are unpacked, all but the profile's own: PadForge's own bound on a
    /// config it reads whole (ForeignConfigReader.cs 31).</summary>
    const long MaxPackedText = 16L * 1024 * 1024;

    /// <summary>The most a profile's own text may hold, and one value in it.
    /// PadForge writes some 4 KB for each step of a macro. It reads a value
    /// whole and takes up to 13 bytes of memory for each of its letters while
    /// it does. The longest real values are the pictures of a keyboard's
    /// screen.</summary>
    const long MaxProfileText = 64L * 1024 * 1024, MaxValue = 16L * 1024 * 1024;

    /// <summary>How many elements a profile's text may have in all and of one
    /// name, and how many items its own lists have together. PadForge makes an
    /// object of each item of a list. An empty one has 13 bytes and took 35
    /// kilobytes once it was imported, and an empty step of a macro 17.
    /// PadForge writes up to 100 elements for each step, one of each name, and
    /// some 250 for each device.</summary>
    const int MaxElements = 2_000_000, MaxOfOneName = 20_000, MaxItems = 3000;

    /// <summary>How many sound and icon packages a profile may bring. PadForge
    /// takes as many as the profile refers to, and looks for a free name for
    /// each, one name after the other (TryLandEntry).</summary>
    const int MaxPackages = 200;

    /// <summary>How many attributes one element may have. .NET's reader makes
    /// an object of 128 bytes of each before anybody can count them. PadForge
    /// writes some tens at most.</summary>
    const int MaxAttributes = 100_000;

    /// <summary>Whether a package holds more text than
    /// <see cref="MaxProfileText"/> and <see cref="MaxPackedText"/>, a profile
    /// with too much in it, or more packages than <see cref="MaxPackages"/> or
    /// <see cref="MaxUpload"/>. PadForge reads a profile's text from its
    /// package with no bound (ProfileTransfer.cs, ImportFrom), and a profile of
    /// 200 KB took two and a half gigabytes, more than some boxes have. One of
    /// 31 KB took four and a half with empty elements
    /// (<see cref="HoldsTooMuch"/>). The size a package states is not
    /// trusted. PadForge also writes each package that a profile brings into
    /// its folder, and takes at least 2 GB for all of them together
    /// (ProfileTransfer.cs, RoomFor), more than some cards have left, and zeros
    /// pack to a thousandth. The sounds and pictures inside a package have
    /// bounds of their own.</summary>
    static bool Swells(string path)
    {
        try
        {
            // PadForge opens every file as a package, and finds one that has
            // other bytes before it.
            using var zip = ZipFile.OpenRead(path);
            var piece = new byte[81920];
            long length = 0, profile = 0, landed = 0;
            int packages = 0;
            foreach (var entry in zip.Entries)
            {
                bool package = entry.Name.EndsWith(PadForge.Common.SoundPackageManager.FileExtension, StringComparison.OrdinalIgnoreCase)
                    || entry.Name.EndsWith(PadForge.Common.IconPackageManager.FileExtension, StringComparison.OrdinalIgnoreCase);
                if (!package && System.IO.Path.GetExtension(entry.Name).ToLowerInvariant() is not (".xml" or ".json" or ".txt")) continue;
                if (package && ++packages > MaxPackages) return true;
                bool own = entry.FullName == "profile.xml";
                // A damaged one says nothing of the ones after it.
                try
                {
                    using var unpacked = entry.Open();
                    int signs = 0;
                    for (int n; (n = unpacked.Read(piece)) > 0;)
                    {
                        if (package ? (landed += n) > MaxUpload : own ? (profile += n) > MaxProfileText : (length += n) > MaxPackedText) return true;
                        if (!own) continue;
                        // Between two of these signs stand all attributes of an
                        // element, each with its own equals sign. PadForge writes
                        // UTF-8, which has no zero in it. In UTF-16 the byte of
                        // a '<' can be half of another character and would start
                        // the count again.
                        foreach (byte b in piece.AsSpan(0, n))
                            if (b == 0) return true;
                            else if (b == '<') signs = 0;
                            else if (b == '=' && ++signs > MaxAttributes) return true;
                    }
                }
                catch (Exception e) when (e is InvalidDataException or IOException or NotSupportedException) { }
                if (own && HoldsTooMuch(entry)) return true;
            }
            return false;
        }
        // PadForge says of such a file what is wrong with it.
        catch (Exception e) when (e is InvalidDataException or IOException or NotSupportedException) { return false; }
    }

    /// <summary>Whether a text has more elements than
    /// <see cref="MaxElements"/>, than <see cref="MaxOfOneName"/> of one name,
    /// or than <see cref="MaxItems"/> in the profile's own lists, or a value
    /// longer than <see cref="MaxValue"/>. The pieces of a value that a comment
    /// or a CDATA section divides count together, as PadForge reads
    /// them.</summary>
    static bool HoldsTooMuch(ZipArchiveEntry entry)
    {
        try
        {
            using var text = entry.Open();
            using var xml = System.Xml.XmlReader.Create(text);
            var names = new Dictionary<string, int>(StringComparer.Ordinal);
            var letters = new char[16 * 1024];
            int all = 0, items = 0;
            long value = 0;
            while (xml.Read())
            {
                switch (xml.NodeType)
                {
                    case System.Xml.XmlNodeType.Element:
                        value = 0;
                        names[xml.LocalName] = names.GetValueOrDefault(xml.LocalName) + 1;
                        if (++all > MaxElements || names[xml.LocalName] > MaxOfOneName || (xml.Depth == 2 && ++items > MaxItems)) return true;
                        while (xml.MoveToNextAttribute())
                            if (xml.Value.Length > MaxValue) return true;
                        break;
                    case System.Xml.XmlNodeType.EndElement:
                        value = 0;
                        break;
                    case System.Xml.XmlNodeType.Text:
                    case System.Xml.XmlNodeType.CDATA:
                    case System.Xml.XmlNodeType.Whitespace:
                    case System.Xml.XmlNodeType.SignificantWhitespace:
                        for (int n; (n = xml.ReadValueChunk(letters, 0, letters.Length)) > 0;)
                            if ((value += n) > MaxValue) return true;
                        break;
                }
            }
        }
        // What came before the fault is counted, and PadForge reads no
        // further either.
        catch (Exception e) when (e is System.Xml.XmlException or InvalidDataException or IOException or NotSupportedException) { }
        return false;
    }

    /// <summary>The next bytes of an upload. The listener's stream takes no
    /// token for a read that waits, so the wait ends and not the
    /// read.</summary>
    static async Task<int> Next(Stream body, byte[] buffer, CancellationToken ct)
    {
        var read = body.ReadAsync(buffer, ct).AsTask();
        try { return await read.WaitAsync(Silence, ct); }
        catch (Exception) when (!read.IsCompleted)
        {
            _ = read.ContinueWith(r => _ = r.Exception, TaskContinuationOptions.OnlyOnFaulted);
            throw;
        }
    }

    /// <summary>The most a pasted text may hold: PadForge's own bound on a
    /// config it reads whole (ForeignConfigReader.cs 31). Copied settings
    /// run to a few hundred KB, past the 64 KB a page's message may hold
    /// (PageServer.cs, MaxPageMessage), so a paste comes as an upload.</summary>
    public const long MaxPaste = 16L * 1024 * 1024;

    /// <summary>The name a pasted text is kept under.</summary>
    const string PasteName = "clipboard.txt";

    /// <summary>Writes the text a page read from its own computer's
    /// clipboard, for a paste of it (PageRoot.Clipboard.cs).</summary>
    public static Task<(string Token, Refusal Why)> ReceivePaste(Stream body, long declared, CancellationToken ct)
        => Receive(PasteName, _ => true, body, declared, ct, MaxPaste);

    /// <summary>Takes a pasted text once and deletes its file, or null when
    /// the token finds no paste or its bytes are not UTF-8.</summary>
    public static string TakePaste(string token)
    {
        if (!TakeUpload(token, out string path)) return null;
        try
        {
            if (System.IO.Path.GetFileName(path) != PasteName || new FileInfo(path).Length > MaxPaste) return null;
            return File.ReadAllText(path, s_strict);
        }
        catch (Exception e) when (e is IOException or DecoderFallbackException) { return null; }
        finally { Remove(path); }
    }

    /// <summary>Takes an upload once, in the call that imports it. A token
    /// the box did not give, has taken, or gave more than ten minutes ago
    /// finds nothing.</summary>
    public static bool TakeUpload(string token, out string path)
    {
        path = null;
        Prune();
        if (token == null || !s_uploads.TryRemove(token, out var u)) return false;
        if (!File.Exists(u.Path)) { Remove(u.Path); return false; }
        path = u.Path;
        return true;
    }

    static long Pending()
    {
        long sum = Interlocked.Read(ref s_inFlight);
        foreach (var kv in s_uploads) sum += kv.Value.Bytes;
        return sum;
    }

    static readonly UTF8Encoding s_strict = new(false, true);

    /// <summary>An upload's file name, or null when none fits: one Linux
    /// file name of at most 255 bytes, in text the settings file can hold,
    /// since the profile may carry it (XmlConvert's rule).</summary>
    static string Leaf(string name)
    {
        if (name == null) return null;
        int cut = Math.Max(name.LastIndexOf('/'), name.LastIndexOf('\\'));
        var sb = new StringBuilder(name.Length);
        foreach (char c in name.AsSpan(cut + 1))
            if (!char.IsControl(c)) sb.Append(c);
        string leaf = sb.ToString().Trim();
        if (leaf.Length == 0 || leaf == "." || leaf == "..") return null;
        try
        {
            if (s_strict.GetByteCount(leaf) > 255) return null;
            System.Xml.XmlConvert.VerifyXmlChars(leaf);
        }
        catch (Exception e) when (e is ArgumentException or System.Xml.XmlException) { return null; }
        return leaf;
    }

    /// <summary>Hands the page a copy of a file the box keeps, under the
    /// name the page saves it as, as a save dialog's file goes to the page:
    /// the token the page fetches it by, once, or null when the copy could
    /// not be made.</summary>
    public static string OfferCopy(string file, string name) => file == null ? null : Offer(name, copy => File.Copy(file, copy));

    /// <summary>Hands the page a file that is made of these bytes, in the same
    /// way.</summary>
    public static string OfferBytes(byte[] bytes, string name) => Offer(name, copy => File.WriteAllBytes(copy, bytes));

    static string Offer(string name, Action<string> write)
    {
        if (s_root == null) return null;
        Prune();
        string label = Label(name, null);
        string dir = System.IO.Path.Combine(s_root, Token());
        string copy = System.IO.Path.Combine(dir, "file" + Extension(label));
        try
        {
            Directory.CreateDirectory(dir);
            write(copy);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Remove(copy);
            return null;
        }
        string token = Token();
        s_offers[token] = new Offered(copy, label, DateTime.UtcNow);
        return token;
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
        foreach (var kv in s_uploads)
            if (kv.Value.At < old && s_uploads.TryRemove(kv.Key, out var u)) Remove(u.Path);
    }

    static string Token() => Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();

    /// <summary>The last segment of the suggested name over either
    /// separator, without control characters, at most 120 characters with
    /// its extension whole, by which a box takes the file back, and with the
    /// dialog's default extension when it has none.</summary>
    static string Label(string suggested, string defaultExt)
    {
        string leaf = suggested ?? string.Empty;
        int cut = Math.Max(leaf.LastIndexOf('/'), leaf.LastIndexOf('\\'));
        if (cut >= 0) leaf = leaf[(cut + 1)..];
        var sb = new StringBuilder(leaf.Length);
        foreach (char c in leaf)
            if (c >= ' ' && c != (char)0x7F) sb.Append(c);
        leaf = sb.ToString().Trim();
        if (leaf.Length > 120)
        {
            string ext = Extension(leaf);
            int end = 120 - ext.Length;
            // Not between the two halves of an emoji.
            if (char.IsHighSurrogate(leaf[end - 1])) end--;
            leaf = leaf[..end] + ext;
        }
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
