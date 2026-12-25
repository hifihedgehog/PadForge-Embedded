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
        gw.Only[typeof(RemotePlayRoot)] = new[] { "Status", "StatusText", "IsReady", "Pcs", "UsesDisplay", "HasDisplay", "ShowsPc", "DisplayText", "Words" };
        gw.Only[typeof(RemotePlayPc)] = new[] { "Id", "Name", "StateText", "IsReady", "WatchText", "IsShown", "CanShow", "ShowText" };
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
    bool _isReady, _usesDisplay, _hasDisplay, _showsPc;
    // How often the user moved the switch, and how many of those the display's
    // thread has taken. That thread counts the second.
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

    public RemotePlayWords Words { get; } = new();

    /// <param name="linkIsOn">Remote Link's switch. A link that does not run may
    /// still be on.</param>
    internal void Use(IStreamHost host, StreamClient display, Func<bool> linkIsOn)
    {
        (_host, _paired, _display, _linkIsOn) = (host, new PairedList(host), display, linkIsOn);
        _usesDisplay = display.Uses;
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

        if (Volatile.Read(ref _taken) == _asked) SetProperty(ref _usesDisplay, _display.Uses, nameof(UsesDisplay));
        HasDisplay = on != null;
        ShowsPc = shown != null;
        DisplayText = on != null
            ? string.Format(CultureInfo.CurrentCulture, RemotePlayWords.Of("Display_Format"), on.Name is { Length: > 0 } own ? own : on.Socket, on.Width, on.Height, (on.MilliHertz / 1000.0).ToString("0.##", CultureInfo.CurrentCulture))
            : RemotePlayWords.Of(!UsesDisplay ? "DisplayOff" : _display.IsTaken ? "DisplayTaken" : "NoDisplay");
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
    public string DisplayHint => Of("DisplayHint");
}
