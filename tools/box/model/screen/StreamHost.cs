// What the box's own display needs of the rest of the program: PadForge's
// services for the paired PCs and the controllers, the page server for its
// address and its browsers, and the hardware.
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using PadForge.Engine.RemoteLink;
using PadForge.Services;
using PadForge.Services.RemotePlay.Watch;

namespace BoxModel;

/// <summary>The rest of the program as the display's thread sees it. That thread
/// alone uses it, except for <see cref="Link"/> and <see cref="CableTaken"/>,
/// which the screen's thread reads too. The tests have one without
/// hardware.</summary>
internal interface IStreamHost
{
    IScreen NewScreen(ScreenWish wish);
    IScreenPads NewPads(Action pressed);
    /// <param name="changed">The sound goes to another output. Any thread may call
    /// it.</param>
    IScreenSpeaker NewSpeaker(Action changed);

    /// <summary>The outputs that it can go to. Any thread may ask.</summary>
    /// <param name="displays">The sockets with a display, and its name.</param>
    IReadOnlyList<(string Id, string Name)> Outputs(IReadOnlyList<(string Socket, string Name)> displays) => [];

    /// <summary>What the first page leads to beside the PCs.</summary>
    /// <param name="wake">Has the display's thread ask for the page anew. Any
    /// thread may call it.</param>
    IReadOnlyList<IScreenPart> NewParts(ScreenSettings settings, Action wake);

    /// <summary>What is drawn over the pages and over a picture, the lowest
    /// first.</summary>
    IReadOnlyList<IScreenLayer> NewLayers(Action wake);

    /// <summary>The display that is on now, or null when it went.</summary>
    void Sees(ScreenDisplay on) { }

    /// <summary>Where the fingers on a touch panel come in.</summary>
    TouchDesk Touch => null;

    /// <summary>Where the keyboards and the mice come in.</summary>
    KeyDesk Keys => null;

    /// <summary>What the board decodes of a PC's picture, the favorite
    /// first.</summary>
    IReadOnlyList<ScreenCodec> Codecs { get; }

    /// <summary>The board has a decoder for a PC's picture.</summary>
    bool Decodes => Codecs.Count > 0;

    /// <summary>Remote Link while it runs, or null.</summary>
    LinkServer Link { get; }

    /// <summary>The paired PCs, connected or not, by the names the user knows
    /// them by.</summary>
    IEnumerable<(string Fingerprint, string Name)> Paired { get; }

    /// <summary>An attempt to connect to that PC goes on.</summary>
    bool IsConnecting(string fingerprint) => Link?.IsPeerConnecting(fingerprint) == true;

    bool EngineRuns { get; }

    /// <summary>A computer or a console on the box's USB port has the
    /// controllers.</summary>
    bool CableTaken { get; }

    /// <summary>An emulator somewhere reads PadForge's motion server.</summary>
    bool MotionIsRead { get; }

    /// <summary>A browser has the box's page open, or watches a PC through the
    /// box.</summary>
    bool BrowserWatches { get; }

    /// <summary>The box's page.</summary>
    string Address { get; }

    /// <summary>The access code of that page, and whether the box is in use
    /// (PageServer.HandsOver). The code of a box in use is kept back, but for
    /// somebody who asks for it with a controller in hand
    /// (ScreenCode).</summary>
    (string Code, bool Used) Access => ("", true);
}

/// <summary>The paired PCs for a list that somebody reads (StreamClient and
/// RemotePlayRoot, each with its own).</summary>
internal sealed class PairedList(IStreamHost host)
{
    private HashSet<string> _had; // the ones of the last look, or null before the first

    /// <summary>The PCs as they stand now, in Remote Link's own order. PadForge
    /// saves a pairing a moment before its connection counts, and the PC's name
    /// comes in between (LinkConnection.RunAsync). So a PC that is new here waits
    /// until it is connected or the attempt is over. Otherwise it would be offline
    /// and without its name for that moment.</summary>
    internal IReadOnlyList<ScreenPc> Look()
    {
        var link = host.Link;
        var there = link?.ConnectedFingerprints() ?? [];
        var all = new List<ScreenPc>();
        foreach (var (fingerprint, name) in host.Paired)
        {
            bool connected = there.Contains(fingerprint, StringComparer.OrdinalIgnoreCase);
            // A connection is there before its attempt is gone, so one of the two
            // says so. The next look has the name too.
            if (!connected && _had?.Contains(fingerprint) == false && (host.IsConnecting(fingerprint) || link?.IsPeerConnected(fingerprint) == true)) continue;
            all.Add(new ScreenPc(fingerprint, name, connected, connected && link.KnowsRemotePlay(fingerprint)));
        }
        _had = all.Select(pc => pc.Fingerprint).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return all;
    }
}

/// <param name="input">PadForge's input service, or null before it is
/// made.</param>
/// <param name="log">Takes each line, on any thread.</param>
internal sealed class StreamHost(Func<InputService> input, Action<string> log) : IStreamHost
{
    /// <summary>Each picture that reached the display, for a measurement. Set
    /// before the display is opened.</summary>
    internal Action<ScreenTimes> Flipped;

    /// <summary>What stands between the controllers and the display's thread,
    /// for a measurement too.</summary>
    internal Func<IScreenPads, IScreenPads> Through = pads => pads;

    /// <summary>The touch panels, and PadForge's overlays for them.</summary>
    internal readonly BoxTouch Fingers = new(input, log);

    private readonly BoxKeys _keys = new(log);

    /// <summary>The page server's part. It sets these before the display is
    /// opened.</summary>
    internal Func<bool> Browsers = () => false;
    internal string Page = "";
    internal Func<(string Code, bool Used)> Code = () => ("", true);
    /// <summary>One request to the setup helper, which has the box's
    /// Wi-Fi.</summary>
    internal Func<object, Task<JsonDocument>> Ask = _ => Task.FromResult<JsonDocument>(null);

    /// <summary>The numbers of the stream that is shown, for the line over a
    /// picture (StreamClient.Numbers). Set before the display is
    /// opened.</summary>
    internal Func<StreamNumbers?> Numbers = () => null;
    private ScreenSettings _settings;

    /// <summary>Runs something on the thread of PadForge's interface. Set once that
    /// runs.</summary>
    internal Action<Action> Post = work => work();
    private readonly ScreenOutputs _outputs = new();

    public IScreen NewScreen(ScreenWish wish) => new BoxScreen(wish, log) { Flipped = Flipped };
    public IScreenPads NewPads(Action pressed) => Through(new ScreenPads(() => input()?.Engine, device => input()?.IsPlayPad(device) == true, pressed));
    public IScreenSpeaker NewSpeaker(Action changed) => new ScreenSound(log, changed, WatchOutputs.Shared);
    public IReadOnlyList<(string Id, string Name)> Outputs(IReadOnlyList<(string Socket, string Name)> displays) => _outputs.Of(displays);
    public IReadOnlyList<IScreenPart> NewParts(ScreenSettings settings, Action wake)
    {
        _settings = settings;
        return
        [
            new ScreenLink(new ScreenPairing(input)),
            new ScreenNetwork(request => Ask(request), wake),
            new ScreenCode(() => Code()),
            new ScreenSetup(settings, new ScreenShapes(WatchOutputs.Shared, work => Post(work), wake)),
        ];
    }
    /// <summary>The lowest first.</summary>
    public IReadOnlyList<IScreenLayer> NewLayers(Action wake) =>
    [
        new MagnifierLayer(wake),
        .. DesktopLayer.Overlays(wake),
        .. DesktopLayer.Crosshairs(wake),
        .. Fingers.NewLayers(wake),
        .. OverlayLayers.All(wake),
        new ScreenGauge(() => _settings?.Kept.Numbers == true, () => Numbers()),
    ];
    public void Sees(ScreenDisplay on)
    {
        OverlayDesktop.SeesDisplay(on?.CanvasWidth ?? 0, on?.CanvasHeight ?? 0);
        Fingers.Sees(on);
    }
    public TouchDesk Touch => Fingers.Desk;
    public KeyDesk Keys => _keys.Desk;

    /// <summary>HEVC first: its pictures take fewer bits, and its decoder is the
    /// faster one of the two. A Raspberry Pi 5 decodes nothing else.</summary>
    public IReadOnlyList<ScreenCodec> Codecs => [.. new[] { ScreenCodec.Hevc, ScreenCodec.H264 }.Where(BoxScreen.Decodes)];
    public LinkServer Link => input()?.LinkForPlay;

    public IEnumerable<(string Fingerprint, string Name)> Paired
        => (input()?.PairedPcs?.Peers ?? []).Select(pc => (pc.FingerprintHex, pc.Name is { Length: > 0 } own ? own : pc.HostName is { Length: > 0 } learned ? learned : ScreenWords.Of("RemoteLink_DefaultPeerName")));

    public bool EngineRuns => input()?.Engine?.IsRunning == true;
    public bool CableTaken => BoxPlay.CableTakesControllers();
    public bool MotionIsRead => input()?.MotionIsRead == true;
    public bool BrowserWatches => Browsers();
    public string Address => Page;
    public (string Code, bool Used) Access => Code();
}
