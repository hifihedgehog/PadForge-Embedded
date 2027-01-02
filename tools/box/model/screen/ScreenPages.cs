// The pages of the box's own display, as data: what each page says, what can
// be picked on it and what a press does. ScreenPainter.cs draws them, and
// StreamClient.cs knows the facts. Nothing here knows a display, a controller
// or a PC, so CoreCheck --display goes through all of it.
//
// Where PadForge's own Remote Play page says the same thing, the words are its
// words (WebAssets/js/play_client.js and play.html), in the language that is
// picked for the box (ScreenWords.cs).
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine.RemotePlay.Link;

namespace BoxModel;

/// <summary>What lies behind a page.</summary>
internal enum ScreenGround
{
    /// <summary>Nothing. The page has the display to itself.</summary>
    Full,
    /// <summary>The PC's last picture, darkened.</summary>
    Veil,
    /// <summary>The picture as it runs. The page is a card at its right edge,
    /// so that one sees what a change does.</summary>
    Beside,
}

internal enum ScreenRowKind { Action, Choice, Switch }

/// <summary>A line of a page that can be picked.</summary>
/// <param name="Id">What a press on it means. The pick is kept by it, since
/// rows come and go.</param>
internal sealed record ScreenRow(string Id, string Text, ScreenRowKind Kind = ScreenRowKind.Action)
{
    /// <summary>At the right: a state, or what a choice stands at.</summary>
    internal string Value { get; init; } = "";
    /// <summary>What a switch stands at.</summary>
    internal bool On { get; init; }
    /// <summary>A press does nothing yet.</summary>
    internal bool Off { get; init; }
    /// <summary>Whether Left and Right have somewhere to go.</summary>
    internal bool Less { get; init; }
    internal bool More { get; init; }
    /// <summary>A Wi-Fi network: how well it is heard, 1 to 4, and whether it
    /// takes a password. No bars for any other row.</summary>
    internal (int Bars, bool Locked) Wifi { get; init; }
}

/// <summary>What a button does here, or two that are held together.</summary>
internal readonly record struct ScreenHint(OskInput Button, OskInput With, string Text)
{
    internal ScreenHint(OskInput button, string text) : this(button, OskInput.None, text) { }
    /// <summary>The keyboard's key that does it, which stands there in the button's
    /// place, or null.</summary>
    internal string Key { get; init; }
}

/// <summary>A line along the display's edges, for a page on which they are
/// moved, and the corner that moves now.</summary>
internal enum ScreenFrame { None, TopLeft, BottomRight }

/// <summary>One page. Two are equal when they look the same.</summary>
/// <param name="Id">Another one means that a press would do something
/// else.</param>
internal sealed record ScreenPage(string Id, ScreenGround Ground, string Title)
{
    internal string Line { get; init; } = "";
    /// <summary>The box waits for something. A ring turns.</summary>
    internal bool Busy { get; init; }
    internal IReadOnlyList<ScreenRow> Rows { get; init; } = [];
    /// <summary>The row the controller stands on, by its Id.</summary>
    internal string Picked { get; init; } = "";
    /// <summary>The rows are a list and not the answers to a question, so they
    /// are as wide as the page also where one or two stand in it.</summary>
    internal bool Lists { get; init; }
    /// <summary>The screen has the controllers, so the picked row is one that
    /// a press would reach.</summary>
    internal bool Live { get; init; }
    /// <summary>The first row to be seen of a list that is longer than the page,
    /// once a finger has touched it. The list follows the pick
    /// otherwise.</summary>
    internal int? Top { get; init; }
    /// <summary>Under the rows.</summary>
    internal string Note { get; init; } = "";
    /// <summary>The box's page in a browser, which is shown as a code for a
    /// phone's camera too.</summary>
    internal string Address { get; init; } = "";
    /// <summary>The access code that opens that page, or nothing where it is
    /// kept back. It is in the phone's code too.</summary>
    internal string Code { get; init; } = "";
    /// <summary>The on-screen keyboard and its line, which then have the
    /// controllers. The page has no rows.</summary>
    internal ScreenKeysView Keys { get; init; }
    /// <summary>A short code that somebody compares with another screen. It
    /// stands in large letters in the mark's place, and the display does not go
    /// black while it is up.</summary>
    internal string PairCode { get; init; } = "";
    internal ScreenFrame Frame { get; init; }
    internal IReadOnlyList<ScreenHint> Hints { get; init; } = [];
    internal OskFamily Labels { get; init; }
    /// <summary>It came up by itself, so a press of a moment ago was meant for
    /// what stood there before. That does not show.</summary>
    internal bool Sudden { get; init; }
    /// <summary>Whoever presses something here still needs the controllers when
    /// the first PC is linked, which gets them by itself (PadOwner). That does
    /// not show either.</summary>
    internal bool Takes { get; init; }

    public bool Equals(ScreenPage other)
        => other is not null && Id == other.Id && Ground == other.Ground && Title == other.Title && Line == other.Line && Busy == other.Busy
            && Picked == other.Picked && Lists == other.Lists && Live == other.Live && Top == other.Top && Note == other.Note && Address == other.Address && Code == other.Code && Keys == other.Keys && Labels == other.Labels
            && PairCode == other.PairCode && Frame == other.Frame
            && Rows.SequenceEqual(other.Rows) && Hints.SequenceEqual(other.Hints);

    public override int GetHashCode() => HashCode.Combine(Id, Title, Line, Picked, Rows.Count);
}

/// <summary>A linked PC.</summary>
/// <param name="KnowsPlay">Its PadForge knows Remote Play. That is known while
/// it is connected.</param>
internal readonly record struct ScreenPc(string Fingerprint, string Name, bool Connected, bool KnowsPlay);

/// <summary>A display of the PC that is watched, by Windows' name for
/// it.</summary>
/// <param name="Main">Windows' main display.</param>
/// <param name="Rate">What it shows a second, or 0 when the PC does not say
/// so.</param>
internal readonly record struct ScreenMonitor(string Id, int Width, int Height, bool Main = false, int Rate = 0);

/// <summary>What was picked for a picture, in the PC's own words for it. The box
/// keeps it for each PC (ScreenKept.Views). While a picture plays, the PC's copy
/// counts (RemotePlayData.cs).</summary>
internal sealed record ScreenView
{
    /// <summary>With <see cref="Custom"/> it is "best", which a PC that knows no
    /// Custom takes in its place.</summary>
    public string Quality { get; init; } = "balanced";
    // The file leaves out what is the kind's own nothing, and off is no such
    // thing here.
    [JsonIgnore(Condition = JsonIgnoreCondition.Never)]
    public bool Sound { get; init; } = true;
    /// <summary>Nothing is the PC's main display.</summary>
    public string Display { get; init; } = "";
    /// <summary>The pointer's size, 1 to 5.</summary>
    public double Pointer { get; init; } = 1;
    /// <summary>The four below count. Another quality leaves them as they are,
    /// for the next time.</summary>
    public bool Custom { get; init; }
    /// <summary>The shorter side of the picture, or 0 for
    /// automatic.</summary>
    public int Lines { get; init; }
    /// <summary>Pictures a second, or 0.</summary>
    public int Frames { get; init; }
    /// <summary>Thousands of bits a second, or 0.</summary>
    public int Kbit { get; init; }
    /// <summary>"hevc", "h264" or null.</summary>
    public string Codec { get; init; }
}

/// <summary>The picture that was asked for.</summary>
internal sealed record ScreenPlay(string Fingerprint, string Name)
{
    internal LinkWatchState State { get; init; }
    /// <summary>Why it is over, in the PC's word (RemotePlayEnd).</summary>
    internal string Why { get; init; } = "";
    /// <summary>When it was asked for, on the pages' clock in
    /// milliseconds.</summary>
    internal long AskedAt { get; init; }
    /// <summary>When the card on the PC closes, or when the PC may be asked
    /// again. 0 for no such time.</summary>
    internal long Until { get; init; }
    /// <summary>Windows shows something that no program may see.</summary>
    internal bool Held { get; init; }
    /// <summary>A picture has been on the display.</summary>
    internal bool Shown { get; init; }
    internal ScreenView View { get; init; } = new();
    internal IReadOnlyList<ScreenMonitor> Monitors { get; init; } = [];
    /// <summary>What the board decodes, the favorite first.</summary>
    internal IReadOnlyList<ScreenCodec> Codecs { get; init; } = [];
    /// <summary>The most pictures a second that the PC gives, or 0 while it has
    /// not said so.</summary>
    internal int MostRate { get; init; }
    /// <summary>What comes at this moment, in words, or nothing.</summary>
    internal string Comes { get; init; } = "";
}

/// <summary>What the pages tell of.</summary>
internal sealed record ScreenFacts
{
    internal IReadOnlyList<ScreenPc> Pcs { get; init; } = [];
    /// <summary>The PC that was watched last.</summary>
    internal string LastPc { get; init; } = "";
    /// <summary>Remote Link is on.</summary>
    internal bool LinkRuns { get; init; }
    internal bool EngineRuns { get; init; }
    /// <summary>The board has a decoder for the picture.</summary>
    internal bool Decodes { get; init; }
    internal int Controllers { get; init; }
    /// <summary>While there is none of them, the name of one that has to be
    /// given to a virtual controller first, or null.</summary>
    internal string Waits { get; init; }
    internal string Address { get; init; } = "";
    /// <summary>The access code of the box's page while nobody has used it yet,
    /// or nothing.</summary>
    internal string Code { get; init; } = "";
    /// <summary>The screen has the controllers.</summary>
    internal bool Holds { get; init; }
    /// <summary>A finger rests on a row of the page.</summary>
    internal bool Touched { get; init; }
    /// <summary>A finger was on the display lately.</summary>
    internal bool Fingers { get; init; }
    /// <summary>A keyboard works the pages now, and its keys were pressed
    /// last.</summary>
    internal bool Keyed { get; init; }
    /// <summary>A keyboard is there.</summary>
    internal bool Keyboard { get; init; }
    /// <summary>A press reaches the page.</summary>
    internal bool Steered => Holds || Keyed;
    /// <summary>Somebody else could have them.</summary>
    internal bool Others { get; init; }
    internal OskFamily Labels { get; init; }
    internal ScreenPlay Play { get; init; }
    /// <summary>The display that is on, and what there is to pick
    /// from.</summary>
    internal ScreenDisplay Display { get; init; }
    internal ScreenOffer Offer { get; init; } = ScreenOffer.None;
    /// <summary>The output that a PC is heard on, or null while none is known, and
    /// the ones there are.</summary>
    internal ScreenOutput Output { get; init; }
    internal IReadOnlyList<(string Id, string Name)> Outputs { get; init; } = [];
}

/// <summary>What a press on a page makes the program do.</summary>
internal interface IScreenOrders
{
    /// <summary>Asks a PC for its screen.</summary>
    void Watch(string fingerprint);
    /// <summary>Ends the picture, or the question for one.</summary>
    void Stop();
    /// <summary>Another view of the PC's screen.</summary>
    void View(ScreenView view);
    /// <summary>The screen wants the controllers.</summary>
    void Take();
    /// <summary>The controllers go back to whoever plays with them.</summary>
    void Give();
}

/// <summary>What was picked for the picture of one PC, until that PC says that
/// it has it. A pick that was made while no line could carry it, or that went
/// out just before the line died, is said once more
/// (play_client.js, pick and hear).</summary>
internal sealed class ScreenPicks
{
    private readonly Dictionary<string, JsonNode> _open = new();

    internal ScreenView View { get; private set; }

    /// <param name="kept">What the box kept of that PC, or null. It comes from a
    /// file, so it may lack a part.</param>
    internal ScreenPicks(ScreenView kept = null)
        => View = kept == null ? new() : kept with
        {
            Quality = kept.Custom ? "best" : kept.Quality ?? "balanced", Display = kept.Display ?? "", Pointer = kept.Pointer is >= 1 and <= 5 ? kept.Pointer : 1,
            Lines = ScreenCustom.IsLines(kept.Lines) ? kept.Lines : 0, Frames = ScreenCustom.IsFrames(kept.Frames) ? kept.Frames : 0,
            Kbit = ScreenCustom.IsKbit(kept.Kbit) ? kept.Kbit : 0, Codec = ScreenCustom.IsCodec(kept.Codec) ? kept.Codec : null,
        };

    /// <summary>Takes a pick. The result is what the PC has to hear, or null
    /// when nothing changed.</summary>
    internal JsonObject Pick(ScreenView to)
    {
        var (before, after) = (Json(View), Json(to));
        var change = new JsonObject();
        foreach (var (name, value) in after)
        {
            if (JsonNode.DeepEquals(value, before[name])) continue;
            change[name] = value.DeepClone();
            _open[name] = value.DeepClone();
        }
        View = to;
        return change.Count == 0 ? null : change;
    }

    /// <summary>The PC says what it has. The result is what it has to hear once
    /// more, or null.</summary>
    internal JsonObject Hear(JsonObject view)
    {
        Take(view);
        // What was picked here counts until the PC has it.
        Take(new JsonObject(_open.Select(o => KeyValuePair.Create(o.Key, o.Value.DeepClone()))));
        var again = new JsonObject();
        foreach (var (name, value) in _open.ToArray())
        {
            // A PC that leaves a name out of its own view knows nothing of it.
            if (view != null && (!view.ContainsKey(name) || JsonNode.DeepEquals(view[name], value))) _open.Remove(name);
            else again[name] = value.DeepClone();
        }
        // A quality alone is an older viewer's, and ends Custom on the PC.
        if (again.ContainsKey("quality")) again["custom"] = View.Custom;
        return again.Count == 0 ? null : again;
    }

    /// <summary>The picture is over. When its line was up to the end, the PC has
    /// every pick, or somebody else's is newer.</summary>
    internal void Over(bool lost)
    {
        if (!lost) _open.Clear();
    }

    /// <summary>The whole of it, for a PC that has nothing of this box
    /// yet.</summary>
    internal JsonObject Whole() => Json(View);

    private static JsonObject Json(ScreenView v) => new()
    {
        ["quality"] = v.Quality,
        ["sound"] = v.Sound,
        ["display"] = v.Display,
        ["pointer"] = v.Pointer,
        ["custom"] = v.Custom,
        ["lines"] = v.Lines,
        ["frames"] = v.Frames,
        ["kbit"] = v.Kbit,
        ["codec"] = v.Codec ?? "",
    };

    /// <summary>The bytes come from another PC, so only what is of its kind
    /// counts.</summary>
    private void Take(JsonObject from)
    {
        if (from == null) return;
        string quality = Text(from["quality"], View.Quality), codec = Text(from["codec"], View.Codec ?? "");
        View = new ScreenView
        {
            Quality = quality,
            Display = Text(from["display"], View.Display),
            Sound = Flag(from["sound"], View.Sound),
            Pointer = from["pointer"] is JsonValue p && p.TryGetValue(out double pointer) && pointer is >= 1 and <= 5 ? pointer : View.Pointer,
            // A PC that knows no Custom says "best" for it. Another quality was
            // picked there.
            Custom = Flag(from["custom"], View.Custom && quality == "best"),
            Lines = Count(from["lines"], ScreenCustom.IsLines, View.Lines),
            Frames = Count(from["frames"], ScreenCustom.IsFrames, View.Frames),
            Kbit = Count(from["kbit"], ScreenCustom.IsKbit, View.Kbit),
            Codec = codec.Length == 0 ? null : ScreenCustom.IsCodec(codec) ? codec : View.Codec,
        };
    }

    private static string Text(JsonNode node, string before) => node is JsonValue v && v.TryGetValue(out string text) ? text : before;
    private static bool Flag(JsonNode node, bool before) => node is JsonValue v && v.TryGetValue(out bool on) ? on : before;
    private static int Count(JsonNode node, Func<int, bool> good, int before) => node is JsonValue v && v.TryGetValue(out int count) && good(count) ? count : before;
}

/// <summary>Which page is up, where the pick stands and what a press does. One
/// thread calls it.</summary>
/// <param name="parts">What else the first page leads to.</param>
internal sealed class ScreenFlow(IScreenOrders orders, IReadOnlyList<IScreenPart> parts = null)
{
    private readonly IReadOnlyList<IScreenPart> _parts = parts ?? [];
    private IScreenPart _part, _under; // whose pages are up, and whose were when that one came up by itself
    /// <summary>The first page, with the PCs.</summary>
    internal const string StartId = "start";
    /// <summary>A page other than the PCs and their picture is up.</summary>
    internal bool Opened => _part != null;
    /// <summary>A page that comes up by itself takes no press for so long. It
    /// was meant for the page before (PadForge's question cards do the same,
    /// RequestCard.Quiet).</summary>
    internal const int QuietMs = 500;
    /// <summary>A state that is over sooner is not shown.</summary>
    internal const int FlashMs = 120;
    /// <summary>The page says so when the PC takes longer to answer.</summary>
    internal const int SlowMs = 5000;

    private readonly Dictionary<string, string> _picks = new();
    private readonly Dictionary<string, int> _tops = new();
    private string _page = "";
    private long _pageSince;
    private long _asked = -1, _comingSince;
    private LinkWatchState _seen, _coming;

    /// <summary>The menu is open over the picture.</summary>
    internal bool Menu { get; private set; }

    /// <summary>A part wants to come up by itself.</summary>
    internal bool Calls(ScreenFacts f, long now) => f.Play == null && _parts.Any(p => p.Calls(f, now));

    /// <summary>The page to show, or null while the picture has the display to
    /// itself. Called at least every tenth of a second while a page that waits
    /// is up.</summary>
    internal ScreenPage Page(ScreenFacts f, long now)
    {
        ScreenWords.Follow();
        if (f.Play is not { Shown: true }) Close();
        if (f.Play != null) Leave();
        var page = f.Play is { } play ? Playing(f, play, now) : InPart(f, now) ?? Start(f);
        if (page?.Id != _page) (_page, _pageSince) = (page?.Id, now);
        if (page == null) return null;
        // A finger taps the hints, so they stay while one is about. Without the
        // engine no controller can be called.
        if (_part != null && !f.Steered && !f.Fingers) page = page with { Hints = f.EngineRuns ? TakeThem : [] };
        if (f.Keyed) page = page with { Hints = PageKeys.Hints(page) };
        return page with { Picked = Picked(page), Live = f.Steered || f.Touched, Top = _tops.TryGetValue(page.Id, out int top) ? top : null, Labels = f.Labels };
    }

    /// <summary>A finger landed on a row. The list stays as the finger found
    /// it.</summary>
    internal void Point(string row, int top, ScreenFacts f, long now)
    {
        if (Page(f, now) is not { } page || page.Rows.All(r => r.Id != row)) return;
        (_picks[page.Id], _tops[page.Id]) = (row, top);
    }

    /// <summary>A finger pulled the list to another first row.</summary>
    internal void Scroll(int top, ScreenFacts f, long now)
    {
        if (Page(f, now) is { } page) _tops[page.Id] = top;
    }

    /// <summary>A finger tapped a piece of a part's page that no button's press
    /// stands for.</summary>
    internal void Tap(object what, ScreenFacts f, long now)
    {
        if (Page(f, now) is { } page && (!page.Sudden || now - _pageSince >= QuietMs)) _part?.Tap(what, f, now);
    }

    /// <summary>A press, while the screen has the controllers, or of a finger or a
    /// keyboard.</summary>
    internal void Press(PadKey key, ScreenFacts f, long now)
    {
        if (Page(f, now) is not { } page) return;
        // A Down that was meant for the page before must not move the pick here.
        if (_part != null && page.Sudden && now - _pageSince < QuietMs) return;
        if (key is PadKey.Up or PadKey.Down && (_part == null || page.Rows.Count > 0))
        {
            Move(page, key == PadKey.Up ? -1 : 1);
            return;
        }
        var row = page.Rows.FirstOrDefault(r => r.Id == page.Picked);
        if (_part != null)
        {
            // A press without the controllers is a finger's or a keyboard's. Somebody else may
            // be playing with them.
            if (page.Takes && f.Holds) orders.Take();
            _part.Press(key, row, f, now);
            return;
        }
        if (now - _pageSince < QuietMs && !Menu) return;
        if (Menu) PressInMenu(key, row, f.Play, f.Display);
        else if (f.Play is not { } play)
        {
            if (key == PadKey.Accept && row is { Off: false })
            {
                if (_parts.FirstOrDefault(p => p.Entries(f).Any(e => e.Id == row.Id)) is { } part) (_part = part).Open(row.Id, f, now);
                else orders.Watch(row.Id);
            }
            else if (key is PadKey.Back or PadKey.Both && f.Others) orders.Give();
        }
        else if (page.Rows.Count == 0) { }
        else if (key == PadKey.Back || key == PadKey.Accept && row?.Id is Cancel or BackId) orders.Stop();
        else if (key == PadKey.Accept && row is { Off: false }) orders.Watch(play.Fingerprint);
    }

    /// <summary>A keyboard moves the pick by so many rows, as far as there
    /// are.</summary>
    internal void Move(int by, ScreenFacts f, long now)
    {
        if (Page(f, now) is { } page && (_part == null || !page.Sudden || now - _pageSince >= QuietMs)) Move(page, by);
    }

    private void Move(ScreenPage page, int by)
    {
        if (page.Rows.Count == 0) return;
        int at = page.Rows.Select(r => r.Id).ToList().IndexOf(page.Picked) + by;
        _picks[page.Id] = page.Rows[Math.Clamp(at, 0, page.Rows.Count - 1)].Id;
        _tops.Remove(page.Id);
    }

    /// <summary>View and Menu were held while others had the controllers. Over
    /// a picture that opens the menu.</summary>
    internal void Called(ScreenFacts f)
    {
        if (f.Play is { Shown: true, State: not LinkWatchState.Ended }) Menu = true;
        else orders.Take();
    }

    private string Picked(ScreenPage page)
    {
        if (page.Rows.Count == 0) return "";
        if (_picks.TryGetValue(page.Id, out var id) && page.Rows.Any(r => r.Id == id)) return id;
        return page.Picked is { Length: > 0 } first ? first : page.Rows[0].Id;
    }

    /// <summary>The page of the part that is open, or of one that opens by
    /// itself now.</summary>
    private ScreenPage InPart(ScreenFacts f, long now)
    {
        // One that is done leaves its place to the one below it, or to another
        // one that calls.
        for (int i = 0; i <= _parts.Count; i++)
        {
            if (_under == null && _parts.FirstOrDefault(p => p != _part && (_part == null || p.Urgent) && p.Calls(f, now)) is { } calls)
            {
                (_part, _under) = (calls, _part);
                calls.Open("", f, now);
            }
            if (_part == null) return null;
            if (_part.Page(f, now) is { } page) return page;
            (_part, _under) = (_under, null);
        }
        return null;
    }

    private void Leave()
    {
        _part?.Close();
        _under?.Close();
        _part = _under = null;
    }

    // The first page.

    private ScreenPage Start(ScreenFacts f)
    {
        var page = new ScreenPage(StartId, ScreenGround.Full, "PadForge") { Address = f.Address, Code = f.Code, Note = f.Controllers == 0 && f.Waits is { } waits ? ScreenWords.Of("Main_DeviceConnectedUnused_Format", waits) : Controllers(f.Controllers) };
        var more = _parts.SelectMany(p => p.Entries(f)).ToArray();
        var none = _parts.Select(p => p.NoNetwork).FirstOrDefault(n => n != null);
        if (none != null) page = page with { Address = "", Code = "", Lists = true };
        // What keeps everything else from working comes first. A keyboard and a
        // finger work without the engine, and they lead to the access code of the
        // page that starts it.
        if (!f.EngineRuns)
            return page with { Line = ScreenWords.Own("First_EngineStopped"), Note = "", Rows = more, Hints = f.Keyed && more.Length > 0 ? [new(OskInput.South, ScreenWords.Select)] : [] };
        var hints = new List<ScreenHint>();
        bool pairs = more.Any(e => e.Id == ScreenLink.Entry);
        // Nobody can pair a PC before that.
        if (none is { Line.Length: > 0 } first && f.Pcs.Count == 0) page = page with { Line = first.Line, Note = first.Note, Picked = ScreenNetwork.Entry };
        else if (!f.Decodes) page = page with { Line = ScreenWords.Own("First_NoDecoder") };
        else if (!f.LinkRuns) page = page with { Line = ScreenWords.Own(pairs ? "First_LinkOff" : "First_LinkOffBrowser") };
        else if (f.Pcs.Count == 0) page = page with { Line = ScreenWords.Own(pairs ? "First_NoPcs" : "First_NoPcsBrowser") };
        else
        {
            page = page with
            {
                Line = ScreenWords.Own("First_Line"),
                Rows = f.Pcs.Select(pc => new ScreenRow(pc.Fingerprint, pc.Name) { Value = !pc.Connected ? ScreenWords.Of("RemoteLink_Offline") : pc.KnowsPlay ? ScreenWords.Of("RemoteLink_Connected") : ScreenWords.Own("First_OldPadForge") }).ToArray(),
                // The PC that was watched last, or the first one that is there.
                Picked = f.Pcs.Any(pc => pc.Fingerprint == f.LastPc) ? f.LastPc : f.Pcs.FirstOrDefault(pc => pc.Connected).Fingerprint ?? "",
            };
        }
        page = page with { Rows = [.. page.Rows, .. more] };
        if (page.Rows.Count > 0) hints.Add(new(OskInput.South, more.Any(e => e.Id == Picked(page)) ? ScreenWords.Select : ScreenWords.Own("Hint_Play")));
        if (f.Others && f.Holds) hints.Add(new(OskInput.East, ScreenWords.Own("Hint_Give")));
        return page with { Hints = f.Steered ? hints : TakeThem };
    }

    internal static ScreenHint[] TakeThem => [new(OskInput.View, OskInput.Menu, ScreenWords.Own("Hint_Take"))];

    private static string Controllers(int count) => count switch
    {
        0 => ScreenWords.Own("First_NoController"),
        1 => ScreenWords.Own("First_OneController"),
        _ => ScreenWords.Own("First_Controllers_Format", count.ToString(System.Globalization.CultureInfo.InvariantCulture)),
    };

    // A picture that was asked for.

    private const string Cancel = "cancel", Again = "again", BackId = "back";
    /// <summary>The picture comes back by itself.</summary>
    internal const string AwayId = "away";

    private ScreenPage Playing(ScreenFacts f, ScreenPlay play, long now)
    {
        var state = Seen(play, now);
        if (state == LinkWatchState.Ended)
        {
            Close();
            return Over(f, play, now);
        }
        if (Menu) return InMenu(f, play, state);

        string pc = play.Name;
        if (play.Shown && state != LinkWatchState.Waiting)
        {
            // The PC has the controllers, and its picture comes back by itself.
            if (state == LinkWatchState.Watching && !play.Held) return null;
            return new ScreenPage(AwayId, ScreenGround.Veil, ScreenWords.Own(state == LinkWatchState.Watching ? "Ask_Held" : "Ask_Reconnecting"))
            {
                Busy = true,
                Line = ScreenWords.OfPc(state == LinkWatchState.Watching ? "Ask_Held_Line_Format" : "Ask_Reconnecting_Line_Format", pc),
                Hints = [new(OskInput.View, OskInput.Menu, ScreenWords.Own("Hint_Menu"))],
            };
        }

        long left = Left(play, now);
        string Own(string key) => ScreenWords.OfPc(key, pc);
        var (title, line) = state switch
        {
            LinkWatchState.Waiting => (Own("Ask_Allow_Format"), ScreenWords.Own("Ask_Allow_Line_Format", ScreenWords.Clock(left))),
            LinkWatchState.Starting or LinkWatchState.Watching => play.Held ? (Own("Ask_Held"), Own("Ask_Held_Line_Format")) : (Own("Ask_Starting"), ""),
            LinkWatchState.Searching => (Own("Ask_Connecting"), Own("Ask_Searching_Format")),
            LinkWatchState.NoPath => (Own("Ask_NoPath"), Own("Ask_NoPath_Line_Format")),
            LinkWatchState.Unsupported => (Own("Ask_Old"), Own("Ask_Old_Line_Format")),
            LinkWatchState.Interrupted => (Own("Ask_Reconnecting"), Own("Ask_Reconnecting_Line_Format")),
            _ => now - play.AskedAt < SlowMs ? (Own("Ask_Connecting"), "") : (Own("Ask_NoAnswerYet"), Own("Ask_NoAnswerYet_Line_Format")),
        };
        return new ScreenPage("asking", play.Shown ? ScreenGround.Veil : ScreenGround.Full, title)
        {
            Busy = state != LinkWatchState.Unsupported,
            Line = line,
            Rows = [new(Cancel, ScreenWords.Cancel)],
            Hints = f.Steered ? [new(OskInput.East, ScreenWords.Cancel)] : TakeThem,
        };
    }

    private ScreenPage Over(ScreenFacts f, ScreenPlay play, long now)
    {
        long left = Left(play, now), wait = play.Why == "paused" ? 0 : left;
        var (title, line, button) = ScreenWords.End(play.Why, play.Name, left, wait);
        return new ScreenPage("over " + play.Why, play.Shown ? ScreenGround.Veil : ScreenGround.Full, title)
        {
            Line = line,
            Rows = [new(Again, button) { Off = wait > 0 }, new(BackId, ScreenWords.Back)],
            Hints = f.Steered ? [new(OskInput.South, ScreenWords.Select), new(OskInput.East, ScreenWords.Back)] : TakeThem,
        };
    }

    private static long Left(ScreenPlay play, long now) => play.Until <= now ? 0 : (play.Until - now + 999) / 1000;

    /// <summary>The state to show. Each request begins a new talk, so between
    /// the user's yes and the picture the state is Asking once more, for six
    /// milliseconds.</summary>
    private LinkWatchState Seen(ScreenPlay play, long now)
    {
        if (play.AskedAt != _asked) (_asked, _seen, _coming) = (play.AskedAt, play.State, play.State);
        if (play.State != _coming) (_coming, _comingSince) = (play.State, now);
        bool passes = _coming is LinkWatchState.Unlinked or LinkWatchState.Searching or LinkWatchState.Asking or LinkWatchState.Starting;
        if (!passes || now - _comingSince >= FlashMs) _seen = _coming;
        return _seen;
    }

    // The menu over the picture.

    private const string Go = "go", Quality = "quality", Lines = "lines", Frames = "frames", Kbit = "kbit", Codec = "codec", Display = "display", Sound = "sound", Pointer = "pointer", StopId = "stop";

    private static ScreenPage InMenu(ScreenFacts f, ScreenPlay play, LinkWatchState state)
    {
        var view = play.View;
        var rows = new List<ScreenRow> { new(Go, ScreenWords.Own("Menu_Go")), Choice(Quality, ScreenWords.Own("Menu_Quality"), ScreenWords.Qualities, Picked(view)) };
        if (view.Custom)
        {
            rows.Add(Choice(Lines, ScreenWords.Lines, ScreenCustom.Lines(play), view.Lines));
            rows.Add(Choice(Frames, ScreenWords.Frames, ScreenCustom.Frames(play, f.Display), view.Frames));
            rows.Add(Choice(Kbit, ScreenWords.Kbit, ScreenCustom.Bits(play), view.Kbit));
            if (play.Codecs.Count > 1) rows.Add(Choice(Codec, ScreenWords.Codec, ScreenCustom.Codecs(play), view.Codec));
        }
        if (play.Monitors.Count > 1) rows.Add(Choice(Display, ScreenWords.Of("Pad_Lighting_ScreenDisplay"), Displays(play), view.Display));
        rows.Add(new(Sound, ScreenWords.Own("Menu_Sound"), ScreenRowKind.Switch) { On = view.Sound, Less = view.Sound, More = !view.Sound });
        rows.Add(Choice(Pointer, ScreenWords.Own("Menu_Pointer"), Pointers(view), view.Pointer));
        rows.Add(new(StopId, ScreenWords.Of("Common_Stop")));
        return new ScreenPage("menu", ScreenGround.Beside, ScreenWords.Title(play.Name))
        {
            Line = view.Custom && state == LinkWatchState.Watching && !play.Held && play.Comes.Length > 0 ? play.Comes : ScreenWords.InShort(state, play.Held),
            Rows = rows,
            Hints = f.Steered ? [new(OskInput.South, ScreenWords.Select), new(OskInput.East, ScreenWords.Of("Common_Close"))] : TakeThem,
        };
    }

    private void PressInMenu(PadKey key, ScreenRow row, ScreenPlay play, ScreenDisplay on)
    {
        if (key is PadKey.Back or PadKey.Both || key == PadKey.Accept && row?.Id == Go)
        {
            Close();
            return;
        }
        // Accept goes on to the next choice and begins again after the last.
        int by = key == PadKey.Left ? -1 : key == PadKey.Right ? 1 : 0;
        var view = play.View;
        switch (row?.Id)
        {
            case StopId when key == PadKey.Accept:
                Close();
                orders.Stop();
                break;
            case Quality:
                string next = Next(ScreenWords.Qualities, Picked(view), by);
                Say(view, view with { Custom = next == ScreenCustom.Id, Quality = next == ScreenCustom.Id ? "best" : next });
                break;
            case Lines:
                Say(view, view with { Lines = Next(ScreenCustom.Lines(play), view.Lines, by) });
                break;
            case Frames:
                Say(view, view with { Frames = Next(ScreenCustom.Frames(play, on), view.Frames, by) });
                break;
            case Kbit:
                Say(view, view with { Kbit = Next(ScreenCustom.Bits(play), view.Kbit, by) });
                break;
            case Codec:
                Say(view, view with { Codec = Next(ScreenCustom.Codecs(play), view.Codec, by) });
                break;
            case Display:
                Say(view, view with { Display = Next(Displays(play), view.Display, by) });
                break;
            case Pointer:
                Say(view, view with { Pointer = Next(Pointers(view), view.Pointer, by) });
                break;
            case Sound:
                Say(view, view with { Sound = by == 0 ? !view.Sound : by > 0 });
                break;
        }
    }

    /// <summary>Closes the menu. It begins at its first row each
    /// time.</summary>
    internal void Close()
    {
        Menu = false;
        _picks.Remove("menu");
        _tops.Remove("menu");
    }

    /// <summary>The display is gone, and what was open on it closes.</summary>
    internal void Gone()
    {
        Close();
        Leave();
    }

    private void Say(ScreenView before, ScreenView after)
    {
        if (after != before) orders.View(after);
    }

    /// <summary>The pick among the four qualities.</summary>
    private static string Picked(ScreenView view) => view.Custom ? ScreenCustom.Id : view.Quality;

    private static (string, string)[] Displays(ScreenPlay play)
        => [("", ScreenWords.Of("Pad_Lighting_ScreenDisplayPrimary")), .. play.Monitors.Select(m => (m.Id, ScreenWords.Display(m)))];

    /// <summary>The sizes to pick from, and the one a phone's slider left the PC
    /// with.</summary>
    private static (double, string)[] Pointers(ScreenView view)
        => ScreenWords.Pointers.Append(view.Pointer).Distinct().Order().Select(size => (size, size.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + "\xD7")).ToArray();

    private static ScreenRow Choice<T>(string id, string text, (T Value, string Name)[] all, T picked)
    {
        int at = At(all, picked);
        return new(id, text, ScreenRowKind.Choice) { Value = all[at].Name, Less = at > 0, More = at < all.Length - 1 };
    }

    /// <summary>Where the pick stands. One that is not among them shows as the
    /// first, as on PadForge's page.</summary>
    private static int At<T>((T Value, string Name)[] all, T picked)
        => Math.Max(0, Array.FindIndex(all, a => EqualityComparer<T>.Default.Equals(a.Value, picked)));

    private static T Next<T>((T Value, string Name)[] all, T picked, int by)
    {
        int at = At(all, picked);
        return all[by == 0 ? (at + 1) % all.Length : Math.Clamp(at + by, 0, all.Length - 1)].Value;
    }
}

/// <summary>When the display goes black, and what lights it. A page that stands
/// for hours burns into some displays, and the box runs all day.</summary>
internal sealed class ScreenLight
{
    /// <summary>So long without a press the display stays lit while the screen
    /// has the controllers or waits for a PC, and while others have
    /// them.</summary>
    internal const int HeldMs = 10 * 60_000, OthersMs = 60_000;
    /// <summary>While others have the controllers, somebody plays with them on
    /// a PC. A press lights the display only after so long without
    /// one.</summary>
    internal const int RestMs = 60_000;

    private long _pressed, _lit;
    private bool _dark;

    internal ScreenLight(long now) => (_pressed, _lit) = (now, now);

    internal bool Lit => !_dark;

    /// <summary>Looks at the time. The result is whether the display is
    /// lit.</summary>
    /// <param name="holds">The screen has the controllers, or a PC was asked for
    /// its picture.</param>
    /// <param name="plays">A PC's picture is on it, or a page over one.</param>
    internal bool Look(bool holds, bool plays, long now)
    {
        if (plays) _lit = now;
        else if (now - _lit >= (holds ? HeldMs : OthersMs)) _dark = true;
        return Lit;
    }

    /// <summary>Somebody pressed something. True when that only lit the
    /// display, so the press is not for the page.</summary>
    /// <param name="both">View and Menu, which are held to call the
    /// screen.</param>
    /// <param name="others">Somebody else has the controllers.</param>
    internal bool Press(bool both, bool others, long now)
    {
        bool rested = now - _pressed >= RestMs;
        _pressed = now;
        if (!_dark)
        {
            // A player's presses are no sign that somebody looks at this page.
            if (!others || both) _lit = now;
            return false;
        }
        if (others && !both && !rested) return false;
        Light(now);
        return true;
    }

    /// <summary>A display was plugged in, or a stream began or ended.</summary>
    internal void Light(long now) => (_dark, _lit) = (false, now);
}
