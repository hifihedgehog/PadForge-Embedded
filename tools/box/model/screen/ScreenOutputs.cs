// The outputs that the sound of a PC's screen can go to, by the names the user
// knows, and how the user wants to hear each. The page in a browser
// (PageRoot.RemotePlay.cs) and the display's own (ScreenSetup.cs) offer them.
using System.Collections.Generic;
using System.Linq;
using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;
using PadForge.Engine.Sound;
using PadForge.Services.RemotePlay.Watch;

namespace BoxModel;

/// <summary>The outputs there are now. They are read again only once one came or
/// went, since that opens every sound card. Any thread may ask.</summary>
internal sealed class ScreenOutputs : IMMNotificationClient
{
    /// <summary>So often they are read until something tells when one comes or
    /// goes, which begins with PadForge's own watch of the devices.</summary>
    private const int LookMs = 1000;

    private readonly object _gate = new();
    private readonly MMDeviceEnumerator _enumerator = new();
    private IReadOnlyList<(string Socket, string Name)> _displays = [];
    private IReadOnlyList<(string Id, string Name)> _all = [];
    private volatile bool _stale = true;
    private bool _told; // the notices come
    private long _at = -LookMs; // when they were read last

    /// <param name="displays">The sockets with a display, and its name.</param>
    internal IReadOnlyList<(string Id, string Name)> Of(IReadOnlyList<(string Socket, string Name)> displays)
    {
        lock (_gate)
        {
            long now = Environment.TickCount64;
            if (!_told && now - _at >= LookMs)
            {
                _told = _enumerator.RegisterEndpointNotificationCallback(this) == 0;
                _stale = true;
            }
            // A display that comes makes no notice of a card.
            if (!_stale && _displays.SequenceEqual(displays)) return _all;
            (_stale, _displays, _at) = (false, displays, now);
            var all = _enumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active).Select(d => (d.ID, NameOf(d, displays))).ToList();
            if (!_all.SequenceEqual(all)) _all = all;
            return _all;
        }
    }

    /// <summary>A socket's card goes by the display that plays it, and two displays
    /// with one name by their sockets too.</summary>
    private static string NameOf(MMDevice device, IReadOnlyList<(string Socket, string Name)> displays)
    {
        foreach (var (socket, name) in displays)
            if (ScreenSound.CardsOf(socket).Contains(device.CardId))
                return name.Length == 0 ? socket : displays.Count(d => d.Name == name) > 1 ? name + ", " + socket : name;
        return device.FriendlyName;
    }

    /// <summary>What a list of them offers: the box's own choice, each of them, and
    /// the one that was picked while it is away.</summary>
    internal static List<(string Id, string Name)> Choices(IReadOnlyList<(string Id, string Name)> all, string picked, Func<string, string> words)
    {
        var list = new List<(string Id, string Name)> { (null, words("Watch_Automatic")) };
        list.AddRange(all);
        if (picked != null && !all.Any(o => o.Id == picked)) list.Add((picked, words("Pad_Audio_SourceUnavailable")));
        return list;
    }

    /// <summary>The channels that a user can ask for, 0 for as many as the output
    /// has.</summary>
    internal static readonly int[] Channels = [0, 2, 6, 8];

    internal static string NameOf(int channels, Func<string, string> words)
        => channels switch { 2 => words("Watch_Channels_Stereo"), 6 => "5.1", 8 => "7.1", _ => words("Watch_Automatic") };

    void IMMNotificationClient.OnDeviceStateChanged(string id, DeviceState state) => _stale = true;
    void IMMNotificationClient.OnDeviceAdded(string id) => _stale = true;
    void IMMNotificationClient.OnDeviceRemoved(string id) => _stale = true;
    void IMMNotificationClient.OnDefaultDeviceChanged(DataFlow flow, Role role, string id) { }
    void IMMNotificationClient.OnPropertyValueChanged(string id, PropertyKey key) { }
}

/// <summary>How the user wants to hear each output, for the display's own page.
/// PadForge's list tells its changes to the page in a browser, which belongs to
/// another thread, so what is picked here goes there over that one.</summary>
/// <param name="post">Runs something on that thread.</param>
/// <param name="changed">Something is another way now. Any thread may call
/// it.</param>
internal sealed class ScreenShapes : IDisposable
{
    private sealed record Own(string Id, SoundShape Shape);

    private readonly WatchOutputs _outputs;
    private readonly Action<Action> _post;
    private readonly Action _changed;
    private volatile Own _own; // picked here, and not in the list yet

    internal ScreenShapes(WatchOutputs outputs, Action<Action> post, Action changed)
    {
        (_outputs, _post, _changed) = (outputs, post, changed);
        outputs.Changed += Tell;
    }

    public void Dispose() => _outputs.Changed -= Tell;

    private void Tell(string id) => _changed();

    internal SoundShape Of(string id) => _own is { } own && own.Id == id ? own.Shape : _outputs.ShapeOf(id);

    internal void Change(ScreenOutput output, Action<SoundShape> change)
    {
        // An entry of the list is replaced, never changed.
        var was = Of(output.Id);
        var shape = new SoundShape
        {
            EqEnabled = was.EqEnabled, EqBands = was.EqBands, EqPreampDb = was.EqPreampDb,
            CrossfeedLevel = was.CrossfeedLevel, CrossfeedCutHz = was.CrossfeedCutHz, CrossfeedFeedDb = was.CrossfeedFeedDb,
            LimiterEnabled = was.LimiterEnabled, LimiterCeiling = was.LimiterCeiling,
        };
        change(shape);
        var own = _own = new Own(output.Id, shape);
        _post(() =>
        {
            _outputs.Keep(output.Id, output.Name, shape);
            if (ReferenceEquals(_own, own)) _own = null;
        });
    }
}
