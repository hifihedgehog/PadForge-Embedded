// What the box keeps for its own display, in screen.json beside PadForge's
// settings file. PadForge has no such settings, since its windows are Windows'
// matter.
using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using PadForge.Services;

namespace BoxModel;

/// <summary>The settings themselves. A file of a later version may hold more,
/// and what this one does not know is lost when it writes.</summary>
internal sealed record ScreenKept
{
    /// <summary>Whether the box uses a display at all. Null is the box's own
    /// choice: it does, and it leaves the display to a desktop where one is
    /// installed.</summary>
    public bool? On { get; init; }

    /// <summary>The display's socket, its mode and the picture's distance from
    /// the edges, as <see cref="ScreenWish"/> has them.</summary>
    public string Socket { get; init; }
    public int Width { get; init; }
    public int Height { get; init; }
    public int MilliHertz { get; init; }
    public int Left { get; init; }
    public int Top { get; init; }
    public int Right { get; init; }
    public int Bottom { get; init; }

    /// <summary>The PC that was watched last, by its fingerprint.</summary>
    public string LastPc { get; init; }

    /// <summary>What was picked for each PC's picture, by the PC's fingerprint.
    /// A PC keeps no picks of a display (RemotePlaySessions.cs).</summary>
    public IReadOnlyDictionary<string, ScreenView> Views { get; init; }

    internal ScreenView ViewOf(string pc) => Views?.FirstOrDefault(v => v.Key.Equals(pc, StringComparison.OrdinalIgnoreCase)).Value;
}

/// <summary>Reads the file once and writes it when something changed. One
/// thread uses it, and another writes, since a memory card can take a second for
/// that.</summary>
internal sealed class ScreenSettings
{
    private const string FileName = "screen.json";
    private static readonly JsonSerializerOptions s_plain = new() { WriteIndented = true, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingDefault };

    private readonly string _path;
    private readonly Action<string> _log;
    private readonly bool _desktop;
    private readonly object _writing = new();
    private volatile ScreenKept _kept;
    private ScreenKept _written; // under _writing

    /// <param name="path">The file.</param>
    /// <param name="desktop">A desktop is installed on this board.</param>
    internal ScreenSettings(string path, bool desktop, Action<string> log)
    {
        (_path, _desktop, _log) = (path, desktop, log);
        ScreenKept read = null;
        try
        {
            if (File.Exists(path)) read = JsonSerializer.Deserialize<ScreenKept>(File.ReadAllText(path));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            log("display: " + FileName + " could not be read, so the display starts with its own choices: " + e.Message);
        }
        _kept = _written = read ?? new ScreenKept();
    }

    /// <summary>The box's own file. A desktop has a display manager, the service
    /// behind systemd's name for it (display-manager.service).</summary>
    internal static ScreenSettings OfTheBox(Action<string> log)
        => new(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(SettingsService.FindSettingsFile())) ?? ".", FileName),
            File.Exists("/etc/systemd/system/display-manager.service"), log);

    internal ScreenKept Kept => _kept;

    /// <summary>Whether the box uses a display.</summary>
    internal bool On => _kept.On ?? !_desktop;

    internal ScreenWish Wish => new()
    {
        Socket = string.IsNullOrEmpty(_kept.Socket) ? null : _kept.Socket, Width = _kept.Width, Height = _kept.Height, MilliHertz = _kept.MilliHertz,
        Left = _kept.Left, Top = _kept.Top, Right = _kept.Right, Bottom = _kept.Bottom,
    };

    /// <summary>Takes a change. Nothing happens when it is none.</summary>
    internal void Keep(ScreenKept to)
    {
        if (to == _kept) return;
        _kept = to;
        Task.Run(Write);
    }

    /// <summary>Writes what is not written yet, through a second file, so that a
    /// power cut leaves the old one or the new one.</summary>
    internal void Write()
    {
        lock (_writing)
        {
            var kept = _kept;
            if (kept == _written) return;
            string beside = _path + ".tmp";
            try
            {
                using (var file = new FileStream(beside, FileMode.Create, FileAccess.Write))
                {
                    JsonSerializer.Serialize(file, kept, s_plain);
                    file.Flush(flushToDisk: true);
                }
                File.Move(beside, _path, overwrite: true);
                _written = kept;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                _log("display: " + FileName + " could not be written: " + e.Message);
            }
        }
    }
}
