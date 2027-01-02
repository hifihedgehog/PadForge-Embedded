// The box's model host on PadForge's own services (BoxCore.cs). One thread,
// the model's, plays PadForge's UI thread: it makes MainWindow's services by
// MainWindow's own lines, starts the engine by MainWindow's rule, and runs the
// box's dispatcher, which runs InputService's UI pass and every piece of work
// PadForge posts to its dispatcher. Each page's connection (Channel.cs) is
// opened, fed and flushed on that thread, against the page's root
// (PageRoot.cs), and flushed at the UI pass's rate.
using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Resources.Strings;

namespace BoxModel;

public sealed class CoreHost
{
    /// <summary>PadForge's UI pass, InputService.cs 40. The connections
    /// flush at the same rate.</summary>
    public const int PassMs = 33;

    readonly Func<IBoxGadget> _port;
    readonly string _socketDirectory;
    readonly Action<string> _log;
    readonly ObjectIds _ids = new();
    readonly ManualResetEventSlim _ready = new();
    // The model thread's own.
    readonly List<CoreSession> _sessions = new();
    BoxCore _core;
    PageRoot _root;
    int _applied;
    double _applyMs, _applyMaxMs;
    // The page whose message was applied last (Apply).
    CoreSession _lastActor;
    // The pass that sends the pages what changed, which runs while a page is
    // shown (PagesChanged).
    System.Windows.Threading.DispatcherTimer _flush;

    Thread _thread;
    volatile bool _stop;
    int _nextPage;

    /// <param name="port">Makes the box's USB device port, on the model's
    /// thread (BoxCore).</param>
    /// <param name="socketDirectory">Where HIDMaestro's devices serve their
    /// import sockets.</param>
    /// <param name="log">Takes each line, on any thread.</param>
    public CoreHost(Func<IBoxGadget> port, string socketDirectory, Action<string> log)
    {
        _port = port ?? throw new ArgumentNullException(nameof(port));
        _socketDirectory = socketDirectory;
        _log = log ?? (_ => { });
        DisplayHost = new StreamHost(() => Input, _log);
        Display = new StreamClient(DisplayHost, ScreenSettings.OfTheBox(_log), _log);
        DisplayHost.Numbers = Display.Numbers;
    }

    /// <summary>Starts the model's thread and returns once PadForge's
    /// services run: true, or false when they did not start within
    /// <paramref name="wait"/> or failed to.</summary>
    public bool Start(TimeSpan wait)
    {
        _thread = new Thread(Run) { Name = "model" };
        _thread.Start();
        return _ready.Wait(wait) && _root != null;
    }

    /// <summary>Ends the thread: MainWindow's close (BoxCore.Close), which
    /// saves the settings and stops the engine, then the thread's end.
    /// Waits up to <paramref name="wait"/>. A dialog that waits in its
    /// ShowDialog for the page's answer (RemoteLinkPair.cs, RemoteLinkPassword.cs) holds the
    /// thread in a frame of its own, so the stop ends every frame, as
    /// WPF's frames end when its dispatcher shuts down (DispatcherFrame.cs
    /// 65), and no dialog waits from then on.</summary>
    public void Stop(TimeSpan wait)
    {
        // While Remote Link still runs, so that the PC hears of it.
        Display.Dispose();
        DisplayHost.Fingers.Dispose();
        _stop = true;
        _core?.Post(() =>
        {
            PadForge.Views.RemoteLinkPairDialog.Shows = null;
            PadForge.Views.RemoteLinkPasswordDialog.Shows = null;
            // The Assign Shared Devices windows close with the main window
            // (RemoteAssignments.cs).
            PadForge.Views.RemoteAssignmentsDialog.CloseAll();
            PadForge.Views.RemoteAssignmentsDialog.Shows = null;
            PadForge.Views.AutomationOnPage.Shows = null;
            System.Windows.Threading.Dispatcher.ExitAllFrames();
            _root?.StopBluetooth();
        });
        _thread?.Join(wait);
    }

    /// <summary>Opens a page's connection. <paramref name="post"/> takes each
    /// message for the page, on the model's thread, and must not wait. It
    /// returns false when the page's queue is full, and the connection then
    /// closes (<see cref="CoreSession.FellBehind"/>).</summary>
    public CoreSession Open(Func<string, bool> post)
    {
        var s = new CoreSession(this, post, Interlocked.Increment(ref _nextPage));
        Post(() => Attach(s));
        return s;
    }

    internal void Post(Action work) => _core?.Post(work);

    /// <summary>Starts the engine as the page's button does, unless it runs by
    /// then. One that still stops starts once the stop is through. Any thread
    /// may call it.</summary>
    internal void StartEngine() => Post(() =>
    {
        if (DisplayHost.EngineRuns) return;
        if (_core.ViewModel.IsEngineRunning) _core.Home.StartTheEngine();
        else _core.Home.ToggleEngine();
    });

    /// <summary>PadForge's input service, or null before it is made. Any
    /// thread may read it: it stays the same one while the program
    /// runs.</summary>
    internal PadForge.Services.InputService Input => _core?.Input;

    /// <summary>The board's own display, with the box's pages and a linked PC's
    /// screen. Program starts it, since the checks have none.</summary>
    internal StreamClient Display { get; }
    internal StreamHost DisplayHost { get; }

    /// <summary>A browser has the box's page open.</summary>
    internal bool PageIsOpen { get => _pageIsOpen; private set => _pageIsOpen = value; }
    volatile bool _pageIsOpen;

    /// <summary>The language picked in PadForge's settings, by its tag, or
    /// empty while none is picked (SettingsViewModel.cs 174). Any thread may
    /// read it: it reads one reference.</summary>
    internal string PickedLanguage => _core?.ViewModel.Settings.LanguageCode;

    /// <summary>Has PadForge follow <paramref name="culture"/> as its
    /// display language (BoxCore.TakeDisplayLanguage), and comes back once it
    /// does, or after 2 s while the model's thread is busy.</summary>
    internal async Task TakeDisplayLanguage(CultureInfo culture)
    {
        var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Post(() =>
        {
            try { _core.TakeDisplayLanguage(culture); }
            finally { done.TrySetResult(); }
        });
        await Task.WhenAny(done.Task, Task.Delay(2000));
    }

    void Run()
    {
        try
        {
            // The files the box hands a page, beside the settings
            // (Transfers.cs).
            Transfers.Start(System.IO.Path.Combine(AppContext.BaseDirectory, "transfer"));
            _core = new BoxCore(_port, _socketDirectory);
            DisplayHost.Post = _core.Post;
            // As the core check starts them: the services, the settings,
            // a second for the work Initialize posts, then the engine by
            // MainWindow's rule.
            _core.Create();
            _core.Initialize();
            PageRoot.SweepKept(PageRoot.KeptFolder, _core.ViewModel.Settings.SettingsFilePath, _log);
            PageRoot.SweepPackages(AppDomain.CurrentDomain.BaseDirectory, _core.ViewModel.Settings.SettingsFilePath, _log);
            _core.Pump(TimeSpan.FromSeconds(1));
            _core.Start();
            WordRemoteLinkStopped();
            Strings.CultureChanged += WordRemoteLinkStopped;
            // The Touch Controller's windows (MainWindow.xaml.cs 793).
            DisplayHost.Fingers.Join(_core.Input, _core.ViewModel);
            _core.SlotsClosingUp += FollowControllers;
            _root = new PageRoot(_core);
            _root.StartRemotePlay(DisplayHost, Display);
            // The unlock Start could not show without a page
            // (RemoteLinkPassword.cs), once pages are served.
            _core.Post(() => _core.Input.AskForRemoteLinkPassword());
            _root.ShowPages(false);
            _flush = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromMilliseconds(PassMs) };
            _flush.Tick += (_, _) => FlushAll();
            // MainWindow's always-on 5 s status lane, of which the box has
            // the message line's decay (MainWindow.xaml.cs 3396-3401 and
            // 3411-3416). Its other duties read Windows drivers.
            var status = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromSeconds(5) };
            status.Tick += (_, _) => _core.SweepStatusMessage();
            status.Start();
            _log("model: PadForge's services run");
        }
        catch (Exception e) { _log("model: PadForge's services did not start: " + e); }
        finally { _ready.Set(); }
        while (!_stop && _core != null) _core.Pump(TimeSpan.FromMilliseconds(200));
        foreach (var s in _sessions) s.Connection?.Dispose();
        _sessions.Clear();
        if (_core == null) return;
        var failed = _core.Close(TimeSpan.FromSeconds(30));
        _log(failed == null ? "model: closed as MainWindow closes. " + Stats() : "model: the close failed: " + failed);
    }

    /// <summary>Remote Link's status while it is off, in the interface's
    /// language. DashboardViewModel words it once as it is made, which on the
    /// box is before the settings and their language are read, and nothing
    /// words it again until Remote Link starts.</summary>
    void WordRemoteLinkStopped()
    {
        var home = _core.ViewModel.Dashboard;
        if (!home.EnableRemoteLink && !home.IsRemoteLinkRunning) home.RemoteLinkStatus = Strings.Instance.Common_Stopped;
    }

    /// <summary>A page that shows a controller behind a deleted one goes
    /// along with it, without a word to the box when the box went there
    /// too. So the tag kept for each page goes along here.</summary>
    void FollowControllers(int[] to)
    {
        foreach (var s in _sessions)
            if (s.Tag != null && s.Tag.StartsWith("Pad", StringComparison.Ordinal)
                && int.TryParse(s.Tag.AsSpan(3), NumberStyles.None, CultureInfo.InvariantCulture, out int n) && n >= 1 && n <= to.Length)
                s.Tag = to[n - 1] < 0 ? "Home" : "Pad" + (to[n - 1] + 1).ToString(CultureInfo.InvariantCulture);
    }

    void Attach(CoreSession s)
    {
        if (s.Detached || _root == null) return;
        if (_sessions.Count == 0)
        {
            Stats();
            _root.FirstPageOpens();
        }
        _sessions.Add(s);
        PageIsOpen = true;
        // Before the graph, which then has everything as it is now.
        PagesChanged();
        var gw = new GraphWriter(_ids);
        _root.Configure(gw);
        // The page is behind another tab, minimized or on a phone that is off,
        // or shows again (shell.js, tellHidden). It is sent nothing meanwhile,
        // and the flush after this call then sends all it missed (Receive).
        // arg: true while it is hidden.
        gw.Calls[typeof(PageRoot)]["PageHidden"] = (_, a, _) =>
        {
            s.Hidden = a.ValueKind == JsonValueKind.True;
            PagesChanged();
        };
        s.Connection = new Connection(_ids, gw, text => Send(s, text), m => _log($"model: page {s.Number}: {m}"), Post);
        s.Connection.Refuses = _root.Refuses;
        var clock = Stopwatch.StartNew();
        s.Connection.SendGraph((w, g) => g.Write(w, _root, Policy.View, "root"), _root);
        _log(string.Format(CultureInfo.InvariantCulture, "model: page {0} opened. Its graph took {1:F0} ms, {2:N0} characters",
            s.Number, clock.Elapsed.TotalMilliseconds, s.Chars));
        DropFallenBehind();
    }

    /// <summary>A page came, went, hid or shows again. Only while one is
    /// shown do the pass that sends the changes and what draws for a page run
    /// (PageRoot.ShowPages). A hidden page is still open: what it has begun
    /// goes on, and its windows wait for it (PageRoot.LastPageClosed).</summary>
    void PagesChanged()
    {
        bool shown = _sessions.Exists(s => !s.Hidden);
        if (_root == null || shown == _root.PagesShown) return;
        _root.ShowPages(shown);
        _flush.IsEnabled = shown;
    }

    void Send(CoreSession s, string text)
    {
        if (s.FellBehind) return;
        s.Messages++;
        s.Chars += text.Length;
        if (!s.Post(text)) s.FellBehind = true;
    }

    void FlushAll()
    {
        foreach (var s in _sessions)
            if (!s.Hidden) s.Connection?.Flush();
        DropFallenBehind();
    }

    /// <summary>A message from a page: applied on its connection, which
    /// answers on it, then every other shown page's connection flushed, so
    /// the other pages see the change before the next pass.
    ///
    /// The box first shows the page that acts. PadForge has one window, so
    /// a click lands on the page it shows, and its handlers read that page:
    /// the recording handlers start from MainViewModel.SelectedPad
    /// (MainWindow.xaml.cs 1757, 2169 and 2266 at bb59658c8), which the shown page's tag
    /// gives (MainViewModel.cs 444-466). A box has one page per browser tab
    /// and shows the one that last sent its tag (NavigateToTag). Each page
    /// sends its tag as it connects, opens a page or comes to the front
    /// (shell.js onGraph, route and its focus and visibilitychange
    /// handlers), but a tab driven by a script never comes to the front.
    /// So a page that acts while the box shows another page's tag is shown
    /// first, by NavigateToTag with the tag it last sent. A move the box
    /// made after the page's own last message, with no other page acting
    /// between, is the page's own: CreateController opens the new
    /// controller's page through a posted call (6276-6280), and the page
    /// follows it (shell.js expectMove and followTag).
    ///
    /// Some messages come from a page that nobody has touched: that it still
    /// shows a window or an extra, that it is hidden or shows again, that it
    /// wants a member again, and that its list has another width. The box
    /// then stays where it is.</summary>
    internal void Apply(CoreSession s, string json)
    {
        if (s.Detached || s.Connection == null) return;
        long started = Stopwatch.GetTimestamp();
        var (sentTag, beats) = Reads(json);
        string shown = _core.ViewModel.SelectedNavTag;
        if (sentTag == null && !beats && s.Tag != null && s.Tag != shown)
        {
            if (ReferenceEquals(_lastActor, s)) s.Tag = shown;
            else
            {
                try { _core.NavigateToTag(s.Tag); }
                catch (Exception e) { _log($"model: page {s.Number}: showing {s.Tag} failed: {e.GetType().Name}: {e.Message}"); }
            }
        }
        long shownAt = Stopwatch.GetTimestamp();
        var own0 = Snap(s);
        if (!beats) _lastActor = s;
        var ownTop = s.Connection.SentByMember = new();
        s.Connection.Receive(json);
        s.Connection.SentByMember = null;
        long ownAt = Stopwatch.GetTimestamp();
        var own = Snap(s) - own0;
        if (sentTag != null) s.Tag = sentTag;
        var others = default(Counts);
        var othersTop = new Dictionary<string, (int Count, long Bytes)>();
        foreach (var other in _sessions)
            if (!ReferenceEquals(other, s) && !other.Hidden)
            {
                var before = Snap(other);
                if (other.Connection != null) other.Connection.SentByMember = othersTop;
                other.Connection?.Flush();
                if (other.Connection != null) other.Connection.SentByMember = null;
                others += Snap(other) - before;
            }
        DropFallenBehind();
        double ms = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        _applied++;
        _applyMs += ms;
        if (ms > _applyMaxMs) _applyMaxMs = ms;
        if (ms >= SlowMessageMs)
            _log(string.Format(CultureInfo.InvariantCulture,
                "model: page {0}: {1} of {2:N0} characters took {3:F0} ms: {4:F0} to show its page, {5:F0} to apply it and answer ({6}), {7:F0} for the other {8} page(s) ({9})",
                s.Number, Describe(json), json.Length, ms,
                Stopwatch.GetElapsedTime(started, shownAt).TotalMilliseconds,
                Stopwatch.GetElapsedTime(shownAt, ownAt).TotalMilliseconds, own,
                Stopwatch.GetElapsedTime(ownAt).TotalMilliseconds, _sessions.Count - 1, others) + Top(ownTop));
    }

    /// <summary>The members that took the most bytes in a page's answer,
    /// for the slow-message line.</summary>
    static string Top(Dictionary<string, (int Count, long Bytes)> sent)
        => sent.Count == 0 ? "" : ". Most sent to it: " + string.Join(", ", sent.OrderByDescending(kv => kv.Value.Bytes).Take(8)
            .Select(kv => string.Format(CultureInfo.InvariantCulture, "{0} {1}x {2:N0} bytes", kv.Key, kv.Value.Count, kv.Value.Bytes)));

    /// <summary>What a page's connection has sent and spent, for the
    /// slow-message line.</summary>
    readonly record struct Counts(long Messages, long Chars, int Sweeps, double SweepMs, double FlushMs)
    {
        public static Counts operator -(Counts a, Counts b)
            => new(a.Messages - b.Messages, a.Chars - b.Chars, a.Sweeps - b.Sweeps, a.SweepMs - b.SweepMs, a.FlushMs - b.FlushMs);

        public static Counts operator +(Counts a, Counts b)
            => new(a.Messages + b.Messages, a.Chars + b.Chars, a.Sweeps + b.Sweeps, a.SweepMs + b.SweepMs, a.FlushMs + b.FlushMs);

        public override string ToString() => string.Format(CultureInfo.InvariantCulture,
            "flushes {0:F0} ms, {1} messages, {2:N0} characters, {3} sweeps in {4:F0} ms", FlushMs, Messages, Chars, Sweeps, SweepMs);
    }

    static Counts Snap(CoreSession x)
        => x.Connection is { } c ? new(x.Messages, x.Chars, c.Sweeps, c.SweepMs, c.FlushMs) : new(x.Messages, x.Chars, 0, 0, 0);

    /// <summary>The box's own line for a slow page message: one that takes
    /// this long is logged with its parts.</summary>
    const double SlowMessageMs = 250;

    /// <summary>A page message's op and the command or member it names, for
    /// the slow-message line. Never its values: a set can carry a name the
    /// user typed.</summary>
    static string Describe(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var r = doc.RootElement;
            if (r.ValueKind != JsonValueKind.Object || !r.TryGetProperty("op", out var op) || op.ValueKind != JsonValueKind.String)
                return "a message";
            string name = r.TryGetProperty("command", out var c) && c.ValueKind == JsonValueKind.String ? c.GetString()
                : r.TryGetProperty("prop", out var pr) && pr.ValueKind == JsonValueKind.String ? pr.GetString() : null;
            return Plain(op.GetString()) + (name == null ? "" : " " + Plain(name));
        }
        catch (JsonException) { return "a message"; }
    }

    /// <summary>A name as the log shows it: letters, digits, '_' and '.',
    /// each other character as '?', and no more than 80.</summary>
    static string Plain(string name)
        => new string(name.Take(80).Select(ch => char.IsAsciiLetterOrDigit(ch) || ch == '_' || ch == '.' ? ch : '?').ToArray());

    /// <summary>The tag a page's NavigateToTag call names (PageRoot.cs), or
    /// null for any other message, and whether the page sends the message by
    /// itself, with nobody at it. Such a message is answered on the page's own
    /// connection or acts on the object it names, so it needs no page
    /// shown.</summary>
    internal static (string Tag, bool Beats) Reads(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var r = doc.RootElement;
            if (r.ValueKind != JsonValueKind.Object || !r.TryGetProperty("op", out var op) || op.ValueKind != JsonValueKind.String) return default;
            // A page reads a member again when another change tells it to, in
            // every browser that shows it.
            if (op.GetString() == "reread") return (null, true);
            if (op.GetString() != "invoke" || !r.TryGetProperty("command", out var c) || c.ValueKind != JsonValueKind.String) return default;
            return c.GetString() switch
            {
                "NavigateToTag" => (r.TryGetProperty("arg", out var a) && a.ValueKind == JsonValueKind.String ? a.GetString() : null, false),
                // Arrange and the gun's calibration once a second, the Crosshairs
                // and Screen Overlays pages every five, and any page as it is
                // hidden or shows again.
                "Shown" or "OverlayPageOpen" or "PageHidden" => (null, true),
                // The Mappings list measures itself.
                "ListHeadCells_SizeChanged" => (null, true),
                _ => default,
            };
        }
        catch (JsonException) { return default; }
    }

    internal void Detach(CoreSession s)
    {
        if (s.Detached) return;
        s.Detached = true;
        bool held = _sessions.Remove(s);
        PageIsOpen = _sessions.Count > 0;
        if (held && s.Connection is { } c)
            _log(string.Format(CultureInfo.InvariantCulture,
                "model: page {0} closed after {1} messages, {2:N0} characters. {3} changes the page already held "
                + "were not sent. {4} sweeps forgot {5} objects in {6:F1} ms. {7}",
                s.Number, s.Messages, s.Chars, c.SkippedUnchanged, c.Sweeps, c.Forgotten, c.SweepMs, Stats()));
        s.Connection?.Dispose();
        // What only a page can show and end ends, and nobody looks at the
        // paired PCs any more (PageRoot.ReleaseTest.cs).
        if (_sessions.Count == 0) _root?.LastPageClosed();
        PagesChanged();
    }

    void DropFallenBehind()
    {
        for (int i = _sessions.Count - 1; i >= 0; i--)
        {
            var s = _sessions[i];
            if (!s.FellBehind) continue;
            _log($"model: page {s.Number} fell behind. Its connection is closed");
            Detach(s);
        }
    }

    string Stats()
    {
        string line = string.Format(CultureInfo.InvariantCulture,
            "{0} page messages applied, {1:F3} ms on average, {2:F3} ms at most. {3} pages open",
            _applied, _applied > 0 ? _applyMs / _applied : 0, _applyMaxMs, _sessions.Count);
        _applied = 0;
        _applyMs = _applyMaxMs = 0;
        return line;
    }
}

/// <summary>One page's connection to the model. Its calls only post work to
/// the model's thread, so a socket's thread can make them.</summary>
public sealed class CoreSession : IDisposable
{
    readonly CoreHost _host;
    internal readonly Func<string, bool> Post;
    internal readonly int Number;
    // The model thread's own.
    internal Connection Connection;
    internal bool Detached;
    // The page is open and nobody can see it (PageHidden).
    internal bool Hidden;
    internal long Messages, Chars;
    // The tag of the page this page shows, as it last sent it with
    // NavigateToTag or kept from the box's own move (CoreHost.Apply).
    internal string Tag;
    volatile bool _fellBehind;

    internal CoreSession(CoreHost host, Func<string, bool> post, int number)
    {
        _host = host;
        Post = post;
        Number = number;
    }

    /// <summary>True once the page's queue was full and the model closed the
    /// connection. Its socket should close too, so the page reconnects.</summary>
    public bool FellBehind
    {
        get => _fellBehind;
        internal set => _fellBehind = value;
    }

    /// <summary>A whole message from the page.</summary>
    public void Receive(string json) => _host.Post(() => _host.Apply(this, json));

    public void Dispose() => _host.Post(() => _host.Detach(this));
}
