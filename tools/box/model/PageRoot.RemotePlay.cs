// Extras' Remote Play on the box: the paired PCs whose screen can be watched,
// for the page that leads to them, its tile and Home's. PadForge has a page of
// the same name for the PC that is watched. The box watches, so its page has
// nothing of that one but the place, the name and the look.
//
// A PC's screen is played in a browser, on /play (BoxPlay.cs), or on the
// display at the box's HDMI port (screen/StreamClient.cs). The display has a
// thread of its own. This page only leaves orders there.
using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Windows.Threading;
using BoxModel.Channel;
using CommunityToolkit.Mvvm.ComponentModel;
using PadForge.Resources.Strings;
using PadForge.Services.RemotePlay.Watch;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>How often the PCs and the display are looked at while a browser
    /// has the box's page open, and how soon after an order for the
    /// display.</summary>
    static readonly TimeSpan s_playLooks = TimeSpan.FromSeconds(1), s_playAnswers = TimeSpan.FromMilliseconds(100);

    DispatcherTimer _playLooks;

    /// <summary>Extras' Remote Play, as the page reads it.</summary>
    public RemotePlayRoot RemotePlay { get; } = new();

    /// <summary>Gives the page the display and what it knows of the paired PCs.
    /// Call it on the dispatcher, before the first page opens.</summary>
    internal void StartRemotePlay(IStreamHost host, StreamClient display)
    {
        RemotePlay.Use(host, display, () => _main.Dashboard.EnableRemoteLink);
        // MainWindow.RemotePlay.cs, StartRemotePlay: a paired PC's row on the
        // Remote Link page has Watch while that PC can show its screen. The page
        // opens /play by itself, so nobody hears PeerWatchRequested here.
        _main.Settings.KnowsRemotePlay = fingerprint => host.Link?.KnowsRemotePlay(fingerprint) == true;
        // The same lines there keep what the user set for an output. Both pages
        // change it on the dispatcher (ScreenShapes).
        WatchOutputs.Shared.Changed += id => { if (id != null) _core.Settings.MarkDirty(); };
        _playLooks = new DispatcherTimer { Interval = s_playLooks };
        _playLooks.Tick += (_, _) =>
        {
            _playLooks.Interval = s_playLooks;
            RemotePlay.Look();
        };
        RemotePlay.Ordered += () => _playLooks.Interval = s_playAnswers;
    }

    /// <summary>A browser opens the box's page, and none had it open. It gets
    /// what is so now, and what changes while it stays.</summary>
    internal void FirstPageOpens()
    {
        if (_playLooks == null) return;
        RemotePlay.Look();
        _playLooks.Start();
    }

    partial void ConfigureRemotePlay(GraphWriter gw)
    {
        gw.Only[typeof(RemotePlayRoot)] = new[] { "Status", "StatusText", "IsReady", "Pcs", "UsesDisplay", "HasDisplay", "ShowsPc", "DisplayText", "Modes", "HasModes", "Mode", "HasHdr", "UsesHdr", "Outputs", "Output", "Channels", "Sound", "Words" };
        gw.Only[typeof(RemotePlayPc)] = new[] { "Id", "Name", "StateText", "IsReady", "WatchText", "IsShown", "CanShow", "ShowText" };
        gw.Only[typeof(WatchOutput)] = new[] { "IsKnown", "IsStereo", "Title", "Shape" };
        gw.Only[typeof(SoundShapeViewModel)] = new[]
        {
            "EqEnabled", "EqPreampDb", "EqBands", "EqImportStatus", "HasEqImportStatus", "CrossfeedLevel", "CrossfeedIsCustom", "CrossfeedCutHz", "CrossfeedFeedDb",
            "LimiterEnabled", "LimiterCeiling", "AddEqBandCommand", "RemoveEqBandCommand", "ClearEqBandsCommand", "ImportAutoEqCommand", "ResetEqCommand", "ResetEqPreampCommand",
            "ResetCrossfeedCommand", "ResetCrossfeedCutCommand", "ResetCrossfeedFeedCommand", "ResetLimiterCommand", "ResetLimiterCeilingCommand",
        };
        // Import from File with a file the page posted first, as on a controller's
        // page (PageRoot.AudioFolds.cs). arg: { "token" }.
        Add(gw, typeof(SoundShapeViewModel), "ImportAutoEqFile", (o, a, _) =>
        {
            if (!Transfers.TakeUpload(StringOf(a, "token"), out string path)) return;
            try { ((SoundShapeViewModel)o).ImportFile(path); }
            finally { Transfers.Remove(path); }
        });
        // Show on Display, and Stop while the display shows that PC. No arg.
        Add(gw, typeof(RemotePlayPc), "Show", (o, _, _) => RemotePlay.Show((RemotePlayPc)o));
        Add(gw, typeof(RemotePlayPc), "Stop", (o, _, _) => RemotePlay.Stop((RemotePlayPc)o));
    }
}

/// <summary>The paired PCs and the box's display, as the page reads them. All
/// of it runs on the dispatcher.</summary>
public sealed class RemotePlayRoot : ObservableObject
{
    IStreamHost _host;
    PairedList _paired;
    StreamClient _display;
    Func<bool> _linkIsOn;
    string _status = "", _statusText = "", _displayText = "";
    bool _isReady, _usesDisplay, _hasDisplay, _showsPc, _hasHdr, _usesHdr;
    // The outputs to pick from, and the one that plays.
    List<(string Id, string Name)> _outlets = new();
    IReadOnlyList<string> _outputs = Array.Empty<string>();
    int _output, _channels;
    ScreenOutput _plays;
    // The display's modes from the largest and fastest down, and their words.
    List<ScreenMode> _sizes = new();
    IReadOnlyList<string> _modes = Array.Empty<string>();
    int _mode;
    // How often the user moved a switch or picked a mode, and how many of those
    // the display's thread has taken. That thread counts the second.
    int _asked, _taken;

    /// <summary>An order went to the display's thread.</summary>
    internal event Action Ordered;

    /// <summary>What stands in the way of a PC's screen: LinkOff, EngineStopped,
    /// LinkDown, NoPcs or NoneReady, or Ready while nothing does.</summary>
    public string Status { get => _status; private set => SetProperty(ref _status, value); }

    /// <summary>The same in words. With PCs that can be watched, their
    /// names.</summary>
    public string StatusText { get => _statusText; private set => SetProperty(ref _statusText, value); }

    /// <summary>A paired PC can be watched now.</summary>
    public bool IsReady { get => _isReady; private set => SetProperty(ref _isReady, value); }

    /// <summary>The paired PCs, connected or not, in Remote Link's own
    /// order.</summary>
    public ObservableCollection<RemotePlayPc> Pcs { get; } = new();

    /// <summary>Whether the box uses a display. The display's thread keeps the
    /// choice (StreamClient.Uses). Until it has taken the user's, this holds
    /// it.</summary>
    public bool UsesDisplay
    {
        get => _usesDisplay;
        set
        {
            if (!SetProperty(ref _usesDisplay, value) || _display == null) return;
            _asked++;
            _display.Use(value, () => Interlocked.Increment(ref _taken));
            Ordered?.Invoke();
        }
    }

    /// <summary>A display is on.</summary>
    public bool HasDisplay { get => _hasDisplay; private set => SetProperty(ref _hasDisplay, value); }

    /// <summary>The display shows a PC, or asks it for its screen. The
    /// Magnifier, the Touchpad Overlay and the Touch Controller show over a
    /// PC's picture alone.</summary>
    public bool ShowsPc { get => _showsPc; private set => SetProperty(ref _showsPc, value); }

    /// <summary>The display's name, its size and its rate, or why there is
    /// none.</summary>
    public string DisplayText { get => _displayText; private set => SetProperty(ref _displayText, value); }

    /// <summary>What the display can show, in words: the mode it takes by itself,
    /// then all of them from the largest and fastest down. Empty while no display
    /// is there.</summary>
    public IReadOnlyList<string> Modes
    {
        get => _modes;
        private set
        {
            if (!_modes.SequenceEqual(value)) SetProperty(ref _modes, value);
        }
    }

    public bool HasModes { get => _hasModes; private set => SetProperty(ref _hasModes, value); }
    bool _hasModes;

    /// <summary>The place in <see cref="Modes"/> of the one the user picked. The
    /// display's thread keeps the choice (StreamClient.Modes).</summary>
    public int Mode
    {
        get => _mode;
        set
        {
            if (value < 0 || value > _sizes.Count || !SetProperty(ref _mode, value) || _display == null) return;
            _asked++;
            _display.Pick(value == 0 ? default : _sizes[value - 1], () => Interlocked.Increment(ref _taken));
            Ordered?.Invoke();
        }
    }

    /// <summary>The display that is on shows HDR.</summary>
    public bool HasHdr { get => _hasHdr; private set => SetProperty(ref _hasHdr, value); }

    /// <summary>Whether a PC may send it. The display's thread keeps the choice
    /// (StreamClient.UsesHdr).</summary>
    public bool UsesHdr
    {
        get => _usesHdr;
        set
        {
            if (!SetProperty(ref _usesHdr, value) || _display == null) return;
            _asked++;
            _display.UseHdr(value, () => Interlocked.Increment(ref _taken));
            Ordered?.Invoke();
        }
    }

    /// <summary>The outputs that a PC can be heard on, in words: the one the box
    /// takes by itself, then each by its name.</summary>
    public IReadOnlyList<string> Outputs
    {
        get => _outputs;
        private set
        {
            if (!_outputs.SequenceEqual(value)) SetProperty(ref _outputs, value);
        }
    }

    /// <summary>The place in <see cref="Outputs"/> of the one the user picked. The
    /// display's thread keeps the choice, and the next one's too
    /// (StreamClient.Sound).</summary>
    public int Output
    {
        get => _output;
        set
        {
            if (value >= 0 && value < _outlets.Count && SetProperty(ref _output, value)) Hear();
        }
    }

    /// <summary>The channels that a PC is asked for, by their place in
    /// ScreenOutputs.Channels.</summary>
    public int Channels
    {
        get => _channels;
        set
        {
            if (value >= 0 && value < ScreenOutputs.Channels.Length && SetProperty(ref _channels, value)) Hear();
        }
    }

    void Hear()
    {
        if (_display == null) return;
        _asked++;
        _display.UseSound(_outlets.Count > 0 ? _outlets[_output].Id : null, ScreenOutputs.Channels[_channels], () => Interlocked.Increment(ref _taken));
        Ordered?.Invoke();
    }

    /// <summary>The output that plays, and how the user wants to hear
    /// it.</summary>
    public WatchOutput Sound { get; } = new(WatchOutputs.Shared);

    public RemotePlayWords Words { get; } = new();

    /// <summary>Strings holds this weakly (Strings.Designer.cs), and the page's root
    /// holds it.</summary>
    public RemotePlayRoot() => Strings.CultureChanged += Sound.RefreshText;

    /// <param name="linkIsOn">Remote Link's switch. A link that does not run may
    /// still be on.</param>
    internal void Use(IStreamHost host, StreamClient display, Func<bool> linkIsOn)
    {
        (_host, _paired, _display, _linkIsOn) = (host, new PairedList(host), display, linkIsOn);
        (_usesDisplay, _usesHdr) = (display.Uses, display.UsesHdr);
    }

    /// <summary>Looks at everything once.</summary>
    internal void Look()
    {
        var (on, shown) = _display.Shown;
        bool decodes = _host.Decodes;
        int at = 0;
        foreach (var pc in _paired.Look())
        {
            int was = at;
            while (was < Pcs.Count && !Same(Pcs[was].Fingerprint, pc.Fingerprint)) was++;
            if (was == Pcs.Count) Pcs.Insert(at, new RemotePlayPc(pc.Fingerprint));
            else if (was != at) Pcs.Move(was, at);
            Pcs[at++].Look(pc.Name, pc.Connected, pc.KnowsPlay, decodes, Same(shown, pc.Fingerprint));
        }
        while (Pcs.Count > at) Pcs.RemoveAt(at);

        var ready = Pcs.Where(pc => pc.IsReady).Select(pc => pc.Name).ToList();
        Status = !_linkIsOn() ? "LinkOff" : !_host.EngineRuns ? "EngineStopped" : _host.Link == null ? "LinkDown"
            : Pcs.Count == 0 ? "NoPcs" : ready.Count == 0 ? "NoneReady" : "Ready";
        IsReady = Status == "Ready";
        StatusText = IsReady ? string.Format(RemotePlayWords.Of("Ready_Format"), PadForge.MainWindow.JoinNames(ready)) : RemotePlayWords.Of(Status);

        if (Volatile.Read(ref _taken) == _asked)
        {
            SetProperty(ref _usesDisplay, _display.Uses, nameof(UsesDisplay));
            SetProperty(ref _usesHdr, _display.UsesHdr, nameof(UsesHdr));
            LookAtModes();
            LookAtOutputs();
        }
        if (_display.Output is { } plays && plays != _plays)
        {
            _plays = plays;
            Sound.Take(plays.Id, plays.Name, plays.Channels);
        }
        HasDisplay = on != null;
        HasHdr = on?.Hdr == true;
        ShowsPc = shown != null;
        DisplayText = on != null
            ? Said(on.Name is { Length: > 0 } own ? own : on.Socket, new(on.Width, on.Height, on.MilliHertz))
            : RemotePlayWords.Of(!UsesDisplay ? "DisplayOff" : _display.IsTaken ? "DisplayTaken" : "NoDisplay");
    }

    void LookAtModes()
    {
        var (all, picked) = _display.Modes;
        _sizes = all.OrderByDescending(m => (long)m.Width * m.Height).ThenByDescending(m => m.Width).ThenByDescending(m => m.MilliHertz).ToList();
        Modes = all.Count == 0 ? Array.Empty<string>() : [Said(Strings.Instance.Watch_Automatic, all[0]), .. _sizes.Select(m => Said(null, m))];
        HasModes = all.Count > 0;
        // A display without that rate shows the nearest one it has, and one
        // without that size its own (BoxScreen.InOrder).
        int at = -1;
        for (int i = 0; i < _sizes.Count && picked.Width > 0; i++)
            if ((_sizes[i].Width, _sizes[i].Height) == (picked.Width, picked.Height)
                && (at < 0 || Math.Abs(_sizes[i].MilliHertz - picked.MilliHertz) < Math.Abs(_sizes[at].MilliHertz - picked.MilliHertz))) at = i;
        SetProperty(ref _mode, at + 1, nameof(Mode));
    }

    void LookAtOutputs()
    {
        var (picked, channels) = _display.Sound;
        _outlets = ScreenOutputs.Choices(_display.Outputs, picked, Strings.Get);
        Outputs = _outlets.Select(o => o.Name).ToList();
        SetProperty(ref _output, _outlets.FindIndex(o => o.Id == picked), nameof(Output));
        SetProperty(ref _channels, Array.IndexOf(ScreenOutputs.Channels, channels), nameof(Channels));
    }

    /// <summary>A size and a rate behind a name, or alone. In every language the
    /// name stands first.</summary>
    static string Said(string name, ScreenMode mode)
    {
        string format = RemotePlayWords.Of("Display_Format");
        return string.Format(CultureInfo.CurrentCulture, name == null ? format[format.IndexOf("{1}", StringComparison.Ordinal)..] : format,
            name, mode.Width, mode.Height, (mode.MilliHertz / 1000.0).ToString("0.##", CultureInfo.CurrentCulture));
    }

    static bool Same(string one, string other) => string.Equals(one, other, StringComparison.OrdinalIgnoreCase);

    /// <summary>Has the display show a PC, as a press on its own list
    /// does.</summary>
    internal void Show(RemotePlayPc pc)
    {
        // The display may have gone since the page drew the button, and an order
        // would turn on one the user has turned off.
        if (!UsesDisplay || !HasDisplay || !pc.CanShow) return;
        _display.Watch(pc.Fingerprint);
        Ordered?.Invoke();
    }

    /// <summary>Has the display stop showing it.</summary>
    internal void Stop(RemotePlayPc pc)
    {
        _display.Stop(pc.Fingerprint);
        Ordered?.Invoke();
    }
}

/// <summary>A paired PC. The object stays while the PC is paired.</summary>
public sealed class RemotePlayPc : ObservableObject
{
    string _name = "", _stateText = "", _watchText = "", _showText = "";
    bool _isReady, _isShown, _canShow;

    internal RemotePlayPc(string fingerprint) => Fingerprint = fingerprint;

    internal string Fingerprint { get; }

    /// <summary>What names it in the address of /play.</summary>
    public string Id => BoxPlay.IdOf(Fingerprint);

    /// <summary>The name Remote Link's page has for it.</summary>
    public string Name { get => _name; private set => SetProperty(ref _name, value); }

    /// <summary>Whether it can be watched now, in words.</summary>
    public string StateText { get => _stateText; private set => SetProperty(ref _stateText, value); }

    /// <summary>It is connected and knows Remote Play. Whether Remote Play is
    /// on there shows when it is asked for its screen.</summary>
    public bool IsReady { get => _isReady; private set => SetProperty(ref _isReady, value); }

    /// <summary>What Watch does, or why it cannot.</summary>
    public string WatchText { get => _watchText; private set => SetProperty(ref _watchText, value); }

    /// <summary>The box's display shows it, or asks it for its screen.</summary>
    public bool IsShown { get => _isShown; private set => SetProperty(ref _isShown, value); }

    /// <summary>The box's display could show it.</summary>
    public bool CanShow { get => _canShow; private set => SetProperty(ref _canShow, value); }

    /// <summary>What Show on Display or Stop does, or why it cannot.</summary>
    public string ShowText { get => _showText; private set => SetProperty(ref _showText, value); }

    internal void Look(string name, bool connected, bool knowsPlay, bool decodes, bool shown)
    {
        string why = !connected ? RemotePlayWords.Of("NotConnected") : !knowsPlay ? RemotePlayWords.Of("NeedsNewer") : null;
        Name = name;
        StateText = !connected ? Strings.Instance.Home_Device_NotConnected : why ?? Strings.Instance.Common_Ready;
        IsReady = why == null;
        WatchText = why ?? RemotePlayWords.Of("Watch_Tip");
        IsShown = shown;
        CanShow = IsReady && decodes;
        ShowText = shown ? RemotePlayWords.Of("Stop_Tip") : why ?? RemotePlayWords.Of(decodes ? "Show_Tip" : "NoDecoder");
    }
}

/// <summary>The box's words for its Remote Play page, in the interface's
/// language. PadForge has none for the side that watches. Where the two say the
/// same thing, the page takes PadForge's.</summary>
public sealed class RemotePlayWords : ObservableObject
{
    /// <summary>Follows the interface's language. Strings holds this weakly
    /// (Strings.Designer.cs), and the page's root holds it.</summary>
    public RemotePlayWords() => Strings.CultureChanged += Reword;

    // Every text changes with the language, and an empty name says so.
    void Reword() => OnPropertyChanged("");

    internal static string Of(string name) => PlatformWords.Of("Box_RemotePlay_" + name);

    /// <summary>The tile's line on Extras, and the page's own under its
    /// title.</summary>
    public string Tile => Of("Tile");
    public string Description => Of("Description");
    public string OpenRemoteLink => Of("OpenRemoteLink");
    /// <summary>The paired PCs.</summary>
    public string PairedPcs => Of("PairedPcs");
    public string Watch => Of("Watch");
    /// <summary>What Watch does in a paired PC's row on the Remote Link
    /// page.</summary>
    public string WatchTip => Of("Watch_Tip");
    public string ShowOnDisplay => Of("ShowOnDisplay");
    /// <summary>What to do while there is none.</summary>
    public string ConnectTitle => Of("ConnectTitle");
    public string Step1 => Of("Step1");
    public string Step2 => Of("Step2");
    public string Step3 => Of("Step3");
    /// <summary>The display.</summary>
    public string UseDisplay => Of("UseDisplay");
    public string UseDisplayTip => Of("UseDisplay_Tip");
    /// <summary>The display's size and rate. Its own page has the same
    /// word.</summary>
    public string Resolution => Strings.Instance.Watch_Resolution;
    public string DisplayHint => Of("DisplayHint");
    public string HdrName => Of("Hdr");
}
