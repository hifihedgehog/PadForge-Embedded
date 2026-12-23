// What the box's own display needs of the rest of the program: PadForge's
// services for the paired PCs and the controllers, the page server for its
// address and its browsers, and the hardware.
using System.Collections.Generic;
using System.IO;
using System.Linq;
using PadForge.Engine.RemoteLink;
using PadForge.Services;

namespace BoxModel;

/// <summary>The rest of the program as the display's thread sees it. That thread
/// alone uses it, except for <see cref="Link"/> and <see cref="CableTaken"/>,
/// which the screen's thread reads too. The tests have one without
/// hardware.</summary>
internal interface IStreamHost
{
    IScreen NewScreen(ScreenWish wish);
    IScreenPads NewPads(Action pressed);
    IScreenSpeaker NewSpeaker();

    /// <summary>What the first page leads to beside the PCs.</summary>
    /// <param name="wake">Has the display's thread ask for the page anew. Any
    /// thread may call it.</param>
    IReadOnlyList<IScreenPart> NewParts(ScreenSettings settings, Action wake);

    /// <summary>What is drawn over the pages and over a picture, the lowest
    /// first.</summary>
    IReadOnlyList<IScreenLayer> NewLayers(Action wake);

    /// <summary>The board has a decoder for a PC's picture.</summary>
    bool Decodes { get; }

    /// <summary>Remote Link while it runs, or null.</summary>
    LinkServer Link { get; }

    /// <summary>The paired PCs, connected or not, by the names the user knows
    /// them by.</summary>
    IEnumerable<(string Fingerprint, string Name)> Paired { get; }

    bool EngineRuns { get; }

    /// <summary>A computer or a console on the box's USB port has the
    /// controllers.</summary>
    bool CableTaken { get; }

    /// <summary>An emulator somewhere reads PadForge's motion server.</summary>
    bool MotionIsRead { get; }

    /// <summary>A browser watches a PC through the box, or asks to.</summary>
    bool BrowserWatches { get; }

    /// <summary>The box's page.</summary>
    string Address { get; }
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

    /// <summary>The page server's part. It sets both before the display is
    /// opened.</summary>
    internal Func<bool> Browsers = () => false;
    internal string Page = "";

    /// <summary>The numbers of the stream that is shown, for the line over a
    /// picture (StreamClient.Numbers). Set before the display is
    /// opened.</summary>
    internal Func<StreamNumbers?> Numbers = () => null;
    private ScreenSettings _settings;

    public IScreen NewScreen(ScreenWish wish) => new BoxScreen(wish, log) { Flipped = Flipped };
    public IScreenPads NewPads(Action pressed) => Through(new ScreenPads(() => input()?.Engine, device => input()?.IsPlayPad(device) == true, pressed));
    public IScreenSpeaker NewSpeaker() => new ScreenSound(log);
    public IReadOnlyList<IScreenPart> NewParts(ScreenSettings settings, Action wake)
    {
        _settings = settings;
        return
        [
            new ScreenLink(new ScreenPairing(input)),
            new ScreenSetup(settings),
        ];
    }
    public IReadOnlyList<IScreenLayer> NewLayers(Action wake) =>
    [
        new ScreenGauge(() => _settings.Kept.Numbers, () => Numbers()),
    ];

    public bool Decodes => File.Exists(BoxScreen.Decoder);
    public LinkServer Link => input()?.LinkForPlay;

    public IEnumerable<(string Fingerprint, string Name)> Paired
        => (input()?.PairedPcs?.Peers ?? []).Select(pc => (pc.FingerprintHex, pc.Name is { Length: > 0 } own ? own : pc.HostName is { Length: > 0 } learned ? learned : "Paired PC"));

    public bool EngineRuns => input()?.Engine?.IsRunning == true;
    public bool CableTaken => BoxPlay.CableTakesControllers();
    public bool MotionIsRead => input()?.MotionIsRead == true;
    public bool BrowserWatches => Browsers();
    public string Address => Page;
}
