// Wi-Fi on the box's own display, with a controller or a keyboard alone. A box without a cable
// and without a network it knows lists the ones it sees by itself, takes the
// password on the on-screen keyboard (ScreenKeys.cs), joins and says how it
// went. A row of the first page leads to the same list later.
//
// The setup helper does the work, as it does for the setup view that a phone
// opens (web/setup.html, PageServer.Join and tools/box-install/
// setup_helper.py). Where that view says the same thing, the words are its words
// (PlatformWords.cs, Box_SetUp).
//
// No name of a network and no password goes into a log.
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using PadForge.Common.Input.OnScreenKeyboard;

namespace BoxModel;

/// <param name="ask">Asks the setup helper one thing. The answer is null when
/// it is not there or says nothing for a few seconds.</param>
/// <param name="wake">Has the display's thread ask for the page
/// anew.</param>
internal sealed class ScreenNetwork(Func<object, Task<JsonDocument>> ask, Action wake) : IScreenPart
{
    internal const string Entry = "wifi";

    /// <summary>How often the helper is asked: while the first page is up, and
    /// while a page of this one is.</summary>
    internal const int GlanceMs = 5000, LookMs = 500;

    /// <summary>A join takes a minute and a quarter at most
    /// (setup_helper.py, _join). After so long without an end there is none to
    /// wait for.</summary>
    internal const int LongestMs = 120_000;

    private const string Other = "other", Again = "search", Retry = "retry", List = "list", Done = "done";

    private enum Step
    {
        Closed, Choose, Name, Password, Joining, Failed, Joined,
        /// <summary>The network the box is on was picked.</summary>
        On,
    }

    /// <summary>A network of the last scan, or one whose name somebody typed,
    /// which has no Id.</summary>
    private sealed record Net(string Id, string Name, int Signal, string Security)
    {
        internal bool Locked => Security is "wpa-psk" or "sae";
    }

    /// <summary>What the helper said last.</summary>
    private sealed record Word
    {
        /// <summary>The number of the join it was asked after.</summary>
        internal int Join { get; init; }
        /// <summary>Why it did not take that join, or null.</summary>
        internal string Refused { get; init; }
        internal string State { get; init; } = "";
        internal string Error { get; init; }
        internal string Reason { get; init; }
        /// <summary>The Wi-Fi network the box is on.</summary>
        internal string On { get; init; }
        /// <summary>The setup network, which a phone can join.</summary>
        internal string Phone { get; init; }
        internal bool Saved { get; init; }
        internal bool Scans { get; init; }
        internal Net[] Nets { get; init; } = [];
    }

    private volatile Word _word;
    /// <summary>The first question is over, with an answer or without
    /// one.</summary>
    private volatile bool _heard;
    /// <summary>When the last question was asked that has its answer.</summary>
    private long _heardAt;
    private int _asking;
    /// <summary>The helper has not answered yet.</summary>
    internal bool Waits => Volatile.Read(ref _asking) != 0;
    private long _askAt;

    // From here on the display's thread's own.
    private Step _step;
    private bool _called, _dismissed, _scan;
    private Net _net;
    private string _password = "", _line = ""; // the key of what is asked for
    private ScreenKeys _keys;
    private object _request;
    private int _joins;
    private long _since;
    private (string Title, string Line, bool Again) _why; // the keys of what it says

    // The helper.

    /// <summary>Asks the helper when it is time to, one thing after the
    /// other.</summary>
    private void Look(long now)
    {
        if (now < _askAt && _request == null && !_scan || Interlocked.Exchange(ref _asking, 1) != 0) return;
        _askAt = now + (_step == Step.Closed ? GlanceMs : LookMs);
        var (request, scan, join) = (_request, _scan, _joins);
        (_request, _scan) = (null, false);
        if (scan && _word is { } word) _word = word with { Scans = true };
        _ = Task.Run(async () =>
        {
            try { _word = await Hear(request, scan, join); }
            catch (Exception) { _word = null; }
            finally
            {
                _heard = true;
                Volatile.Write(ref _heardAt, now);
                Volatile.Write(ref _asking, 0);
            }
            wake();
        });
    }

    private async Task<Word> Hear(object request, bool scan, int join)
    {
        string refused = null;
        if (request != null)
        {
            using var taken = await ask(request);
            if (!Yes(taken, "accepted")) refused = Text(taken, "error") ?? "";
        }
        if (scan) (await ask(new { op = "scan" }))?.Dispose();
        using var state = await ask(new { op = "state" });
        using var list = await ask(new { op = "networks" });
        if (state == null && refused == null) return null;
        return new Word
        {
            Join = join, Refused = refused, State = Text(state, "state") ?? "", Error = Text(state, "error"), Reason = Text(state, "reason"),
            On = Text(state, "network"), Phone = Text(state, "name"), Scans = Yes(state, "scanning"),
            // A helper that does not say it is an older one.
            Saved = Of(state, "saved")?.ValueKind != JsonValueKind.False,
            Nets = Of(list, "networks") is { ValueKind: JsonValueKind.Array } all ? all.EnumerateArray().Select(One).Where(n => n.Name != null).ToArray() : [],
        };
    }

    private static JsonElement? Of(JsonDocument answer, string name) => answer == null ? null : Of(answer.RootElement, name);
    private static JsonElement? Of(JsonElement from, string name) => from.ValueKind == JsonValueKind.Object && from.TryGetProperty(name, out var value) ? value : null;
    private static string Text(JsonElement? value) => value is { ValueKind: JsonValueKind.String } text ? text.GetString() : null;
    private static string Text(JsonDocument answer, string name) => Text(Of(answer, name));
    private static bool Yes(JsonDocument answer, string name) => Of(answer, name)?.ValueKind == JsonValueKind.True;

    private static Net One(JsonElement n)
        => new(Text(Of(n, "id")), Text(Of(n, "ssid")), Of(n, "signal") is { ValueKind: JsonValueKind.Number } s && s.TryGetInt32(out int signal) ? signal : 0, Text(Of(n, "security")) ?? "");

    // The first page.

    public IEnumerable<ScreenRow> Entries(ScreenFacts f)
        => _word is { } word ? [new(Entry, ScreenWords.Own("Wifi")) { Value = word.On ?? (word.State == "connected" ? "" : ScreenWords.Of("Home_Device_NotConnected")) }] : [];

    /// <summary>The setup network stands while there is no other. Before that the
    /// helper waits for one, and it says nothing in the first
    /// moment.</summary>
    public (string Line, string Note)? NoNetwork
        => _word is { } word ? word.State switch
        {
            "hotspot" => (ScreenWords.Of("Box_SetUp_Lead"), ByPhone(word)),
            "connected" or "" => null,
            _ => ("", ""),
        }
        : _heard ? null : ("", "");

    private static string ByPhone(Word word) => word is { State: "hotspot", Phone.Length: > 0 } ? ScreenWords.Own("Wifi_Phone_Format", word.Phone) : "";

    public bool Calls(ScreenFacts f, long now)
    {
        Look(now);
        if (_word is not { } word) return false;
        if (word.State == "connected") _dismissed = false;
        // The helper has opened its setup network, so there is no other.
        return !_dismissed && word is { State: "hotspot", Saved: false } && f.EngineRuns && f.Holds && (f.Controllers > 0 || f.Keyboard);
    }

    public void Open(string entry, ScreenFacts f, long now)
    {
        (_step, _called, _askAt) = (Step.Choose, entry.Length == 0, now);
        // With the setup network open, the last scan is a few minutes old at most.
        _scan = _word is not { State: "hotspot" };
    }

    public void Close()
    {
        (_step, _keys, _password, _net) = (Step.Closed, null, "", null);
    }

    public void Dispose() => Close();

    // The pages.

    public ScreenPage Page(ScreenFacts f, long now)
    {
        Look(now);
        // In this order, so the word is no older than the time.
        long heardAt = Volatile.Read(ref _heardAt);
        var word = _word;
        if (_step is Step.Name or Step.Password) Typed(now);
        else if (_step == Step.Joining) Judge(word, heardAt);
        // A cable, or somebody with a phone, was quicker.
        else if (_step == Step.Choose && _called && word is { State: "connected" }) Close();
        var another = new ScreenRow(List, ScreenWords.Own("Wifi_Another"));
        return _step switch
        {
            // Somebody chose one on a phone, or here before the page was left.
            Step.Choose when word is { State: "joining", Error: null } => new("wifi-busy", ScreenGround.Full, ScreenWords.Own("Wifi_Joining"))
            {
                Busy = true, Line = ScreenWords.Own("Wifi_Joining_Line"), Hints = [new(OskInput.East, ScreenWords.Back)],
            },
            Step.Choose => Networks(word),
            Step.Name => Asks("wifi-name", ScreenWords.Own("Wifi_Other")),
            Step.Password => Asks("wifi-password", _net.Name),
            Step.Joining => new("wifi-joining", ScreenGround.Full, ScreenWords.Own("Wifi_Joining_Format", _net.Name))
            {
                Busy = true, Line = ScreenWords.Own("Wifi_Joining_Line"), Hints = [new(OskInput.East, ScreenWords.Back)],
            },
            // Each failure is a page of its own, whose pick begins at the top.
            Step.Failed => new("wifi-failed " + _joins, ScreenGround.Full, ScreenWords.Own(_why.Title))
            {
                Line = ScreenWords.Of(_why.Line, _net.Name), Rows = _why.Again ? [new(Retry, ScreenWords.Own("TryAgain")), another] : [another], Hints = Select(ScreenWords.Back), Sudden = true,
            },
            Step.Joined or Step.On => new("wifi-joined", ScreenGround.Full, ScreenWords.Own("Wifi_Joined"))
            {
                Line = ScreenWords.Own("Wifi_Joined_Line_Format", _net.Name), Rows = [new(Done, ScreenWords.Of("TouchController_Arrange_Done"))],
                Address = f.Address, Code = f.Code, Hints = Select(ScreenWords.Back), Sudden = _step == Step.Joined,
            },
            _ => null,
        };
    }

    private static IReadOnlyList<ScreenHint> Select(string back) => [new(OskInput.South, ScreenWords.Select), new(OskInput.East, back)];

    private ScreenPage Networks(Word word)
    {
        var nets = word?.Nets ?? [];
        bool scans = _scan || word is { Scans: true };
        var rows = nets.Select(n => new ScreenRow("net " + n.Id, n.Name)
        {
            Value = n.Name == word.On ? ScreenWords.Of("RemoteLink_Connected") : "", Wifi = (n.Signal >= 75 ? 4 : n.Signal >= 50 ? 3 : n.Signal >= 25 ? 2 : 1, n.Locked),
        }).ToList();
        string first = rows.Count > 0 ? (rows.FirstOrDefault(r => r.Value.Length > 0) ?? rows[0]).Id : "";
        rows.Add(new(Other, ScreenWords.Own("Wifi_Other")));
        rows.Add(new(Again, ScreenWords.Own("Wifi_Search")) { Value = scans ? ScreenWords.Own("Wifi_Searching") : "", Off = scans });
        return new ScreenPage("wifi", ScreenGround.Full, _called ? ScreenWords.Of("Box_SetUp_Title") : ScreenWords.Own("Wifi"))
        {
            Line = nets.Length > 0 ? ScreenWords.Of("Box_SetUp_Lead") : ScreenWords.Own(scans ? "Wifi_Looking" : word == null ? "Wifi_NoAnswer" : "Wifi_None"),
            Rows = rows,
            Lists = true,
            Picked = first,
            Note = word == null ? "" : ByPhone(word),
            Hints = Select(_called ? ScreenWords.Own("Wifi_NotNow") : ScreenWords.Back),
            Sudden = _called,
        };
    }

    private ScreenPage Asks(string id, string title)
        => new(id, ScreenGround.Full, title) { Line = ScreenWords.Of(_line), Keys = _keys.Look(), Hints = ScreenKeys.Hints };

    public void Tap(object what, ScreenFacts f, long now)
    {
        if (what is ScreenKeySpot key) _keys?.Tap(key);
        else if (what is ScreenHint hint) _keys?.Tap(hint);
    }

    public void Press(PadKey key, ScreenRow picked, ScreenFacts f, long now)
    {
        // The keyboard has the controllers itself, and an early press was meant
        // for the page before.
        if (_step is Step.Name or Step.Password) return;
        if (key is PadKey.Back or PadKey.Both || key == PadKey.Accept && picked?.Id == Done)
        {
            if (_step is Step.Failed or Step.On) _step = Step.Choose;
            else
            {
                _dismissed = true;
                Close();
            }
            return;
        }
        if (key != PadKey.Accept || picked is not { Off: false }) return;
        switch (picked.Id)
        {
            case Again: _scan = true; break;
            case Other:
                _password = "";
                Type(Step.Name, "", NameLine);
                break;
            case List: _step = Step.Choose; break;
            // What was typed stands there again.
            case Retry when _net.Id == null: Type(Step.Name, _net.Name, NameLine); break;
            case Retry when _net.Locked: Type(Step.Password, _password, PasswordLine); break;
            case Retry: Join(now); break;
            default:
                // The list may have changed since the page was drawn.
                if (_word?.Nets.FirstOrDefault(n => "net " + n.Id == picked.Id) is not { } net) break;
                (_net, _password) = (net, "");
                if (net.Name == _word.On) _step = Step.On;
                else if (net.Locked) Type(Step.Password, "", PasswordLine);
                else if (net.Security == "unsupported") Fail("unsupported network");
                else Join(now);
                break;
        }
    }

    // Typing.

    private const string NameLine = "Box_Screen_Wifi_NameLine";
    private string PasswordLine => _net.Id == null ? "Box_Screen_Wifi_PasswordLine" : "RemoteLink_PasswordLabel";

    private void Type(Step step, string text, string line)
        => (_step, _line, _keys) = (step, line, new ScreenKeys(text, secret: step == Step.Password, step == Step.Password ? 64 : 32, wake));

    /// <summary>Sees whether the typing is over.</summary>
    private void Typed(long now)
    {
        var end = _keys.End;
        if (end == ScreenKeysEnd.Open) return;
        string text = _keys.Text;
        if (end == ScreenKeysEnd.Canceled) (_step, _keys, _password) = (Step.Choose, null, "");
        else if (_step == Step.Password)
        {
            _password = text;
            Join(now);
        }
        else if (text.Trim().Length == 0) _keys.Resume();
        else
        {
            _net = new Net(null, text, 0, "");
            Type(Step.Password, _password, PasswordLine);
        }
    }

    // Joining.

    private void Join(long now)
    {
        (_step, _since) = (Step.Joining, now);
        _joins++;
        // The box may leave the network it is on, since somebody stands at it.
        _request = _net.Id == null ? new { op = "join", name = _net.Name, password = _password, leave = true }
            : new { op = "join", id = _net.Id, password = _password, leave = true };
    }

    private void Judge(Word word, long heardAt)
    {
        // An answer from before this join says nothing about it.
        if (word != null && word.Join != _joins) word = null;
        if (word?.Refused == "bad password") Type(Step.Password, _password, "Box_SetUp_PasswordLength");
        else if (word?.Refused != null) Fail(word.Refused);
        else if (word?.Error != null) Fail(word.Error, word.Reason);
        else if (word?.State == "connected") (_step, _keys, _password) = (Step.Joined, null, "");
        else if (word != null && word.State != "joining") Fail("could not join");
        // Another page may have covered this one for minutes, and nothing was
        // asked then. The time is up once a question that late has brought no
        // end.
        else if (heardAt - _since >= LongestMs) Fail("");
    }

    /// <summary>What the helper says of a join that failed, in words
    /// (web/setup.html, why).</summary>
    private void Fail(string error, string reason = null)
    {
        _step = Step.Failed;
        const string own = "Box_Screen_";
        var (title, line) = (reason ?? error) switch
        {
            "password" => ("Wifi_WrongPassword", own + "Wifi_WrongPassword_Line_Format"),
            "gone" or "unknown network" => ("Wifi_NotFound", own + (_net.Id == null ? "Wifi_NotFound_Name_Format" : "Wifi_NotFound_Line_Format")),
            "address" => ("Wifi_NoAddress", own + "Wifi_NoAddress_Line_Format"),
            "could not join" => ("Wifi_Failed", _net.Locked || _password.Length > 0 ? "Box_SetUp_JoinFailed_Format" : own + "Wifi_Failed_Line_Format"),
            "could not save" => ("Wifi_Failed", "Box_SetUp_SaveFailed_Format"),
            "unsupported network" => ("Wifi_Failed", "Box_SetUp_Unsupported"),
            "not ready" => ("Wifi_Failed", "Box_SetUp_Busy"),
            _ => ("Wifi_Failed", own + "Wifi_Failed_NoAnswer"),
        };
        _why = (title, line, error != "unsupported network");
    }
}
