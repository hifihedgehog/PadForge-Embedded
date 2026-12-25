// Pairing with another PC on the box's own display. PadForge has this on its
// Remote Link page: the devices that are near and not paired, a short code that
// is compared on both screens, and the paired ones with a button that ends it.
// The words are PadForge's where it has them.
//
// PadForge does the pairing itself (LinkServer, InputService.ApprovePairing),
// and the box's page in a browser shows the same question at the same time.
// Whoever answers first has answered it.
//
// The codes that pair over the internet, and a device that is called by its
// address, stay in the browser.
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Services;

namespace BoxModel;

/// <summary>A device in the same network that has Remote Link on and is not
/// paired. All of it is what the device says of itself, and anybody can say
/// so.</summary>
internal sealed record ScreenPeer(string Fingerprint, string Name, string Host, int Port);

/// <summary>PadForge's question whether to pair, as it stands now.</summary>
/// <param name="Dialog">The dialog that asks. An answer goes to this one, since
/// another device can ask meanwhile.</param>
/// <param name="Number">Another one for each dialog.</param>
/// <param name="Code">The six digits that both screens show.</param>
/// <param name="Identity">The first half of the other device's fingerprint, in
/// groups of four.</param>
internal sealed record ScreenQuestion(object Dialog, int Number, string Code, string Identity)
{
    internal bool GamepadOnly { get; init; }
    internal bool Assignments { get; init; }
    /// <summary>When it came, on the pages' clock in milliseconds.</summary>
    internal long Since { get; init; }

    internal bool IsOf(string fingerprint) => Identity.Length > 0 && fingerprint.StartsWith(Identity.Replace(" ", ""), StringComparison.OrdinalIgnoreCase);
}

/// <summary>How Remote Link stands.</summary>
internal sealed record ScreenLinkFacts
{
    /// <summary>PadForge has read its settings.</summary>
    internal bool Ready { get; init; }
    /// <summary>It is switched on, and it runs.</summary>
    internal bool On { get; init; }
    internal bool Runs { get; init; }
    /// <summary>A browser is asked for the password of the box's own
    /// key.</summary>
    internal bool Locked { get; init; }
    /// <summary>PadForge's own line about it.</summary>
    internal string Says { get; init; } = "";
    internal IReadOnlyList<ScreenPeer> Near { get; init; } = [];
    /// <summary>The question that waits for an answer here, or null.</summary>
    internal ScreenQuestion Question { get; init; }
}

/// <summary>PadForge's pairing as the pages use it. The display's thread calls
/// it, and no call waits. The tests have one without a network.</summary>
internal interface IScreenPairing
{
    ScreenLinkFacts Now { get; }
    void TurnOn();
    /// <summary>Calls a device. The task ends with the attempt.</summary>
    /// <returns>Whether the two are linked now.</returns>
    Task<bool> Ask(ScreenPeer peer, CancellationToken stop);
    /// <summary>Answers the question. After a yes the task ends when it is known
    /// whether the two are linked. When they are not, this side's yes counts for
    /// nothing any more. So it is when it is stopped.</summary>
    Task<bool> Answer(ScreenQuestion question, bool yes, CancellationToken stop);
    void Limit(ScreenQuestion question, bool? gamepadOnly = null, bool? assignments = null);
    void Revoke(string fingerprint);
}

/// <param name="input">PadForge's input service, or null before it is
/// made.</param>
internal sealed class ScreenPairing(Func<InputService> input) : IScreenPairing
{
    /// <summary>How often the list of devices is read, in
    /// milliseconds.</summary>
    private const int EveryMs = 250;

    private ScreenLinkFacts _last = new();
    private long _next = long.MinValue;

    public ScreenLinkFacts Now
    {
        get
        {
            if (input() is not { } service) return _last;
            long now = PadForge.Engine.Menus.MenuClock.NowMs;
            if (now >= _next) (_last, _next) = (service.LinkForScreen(), now + EveryMs);
            // Asked for a few times each turn, and a question has to be seen and
            // to go at once.
            return _last with { Question = PadForge.Views.RemoteLinkPairDialog.Up };
        }
    }

    public void TurnOn() => input()?.TurnLinkOn();
    public Task<bool> Ask(ScreenPeer peer, CancellationToken stop) => input()?.PairWith(peer, stop) ?? Task.FromResult(false);
    public Task<bool> Answer(ScreenQuestion question, bool yes, CancellationToken stop) => input()?.AnswerPair(question, yes, stop) ?? Task.FromResult(false);
    public void Limit(ScreenQuestion question, bool? gamepadOnly, bool? assignments) => input()?.LimitPair(question, gamepadOnly, assignments);
    public void Revoke(string fingerprint) => input()?.ForgetPair(fingerprint);
}

internal sealed class ScreenLink(IScreenPairing pairing) : IScreenPart
{
    internal const string Entry = "pair";

    /// <summary>PadForge waits this long for an answer
    /// (InputService.ApprovePairing).</summary>
    internal const int LimitMs = 120_000;

    /// <summary>A device that answers at all has shown its question long before
    /// this.</summary>
    internal const int CallMs = 20_000;

    /// <summary>So long Remote Link may take to start before the page says that
    /// it did not.</summary>
    internal const int StartMs = 2000;

    private enum Up { None, Near, Paired, Revoke, Calls, Question, Waits, Over }

    private const string On = "on", Back = "back", Again = "again", Yes = "yes", No = "no", GamepadOnly = "gamepad", Assignments = "assign", PairedId = "paired", PeerId = "near ";

    private static ScreenHint[] List => [new(OskInput.South, ScreenWords.Select), new(OskInput.East, ScreenWords.Back)];
    private static ScreenHint[] Cancel => [new(OskInput.East, ScreenWords.Cancel)];

    private Up _up;
    private bool _opened; // somebody came here from the first page
    private readonly List<string> _order = new(); // the devices on the list, as they came
    private long _since;
    private ScreenPeer _peer; // the device that was called from here
    private Task<bool> _call, _answer; // what runs, the first for that device alone
    private CancellationTokenSource _stop = new();
    private ScreenQuestion _question;
    private int _shown, _done; // the number of the question that was seen last, and of the one that has its answer
    private (string Title, string Line, string[] With) _over; // the keys of what it says
    private (string Fingerprint, string Name) _revoke;
    private int _asks; // each question whether to revoke one begins with Cancel

    /// <summary>The words of its row and of the list behind it. The first device
    /// that is paired is not another one.</summary>
    private static string Name(ScreenFacts f) => ScreenWords.Of(f.Pcs.Count == 0 ? "Answer_Pair_Title" : "Extras_RemoteLink_PairAnother");

    public IEnumerable<ScreenRow> Entries(ScreenFacts f) => pairing.Now.Ready ? [new(Entry, Name(f))] : [];

    public bool Calls(ScreenFacts f, long now) => pairing.Now.Question is { } q && q.Number != _shown && q.Number != _done && now - q.Since < LimitMs;

    public bool Urgent => true;

    public void Open(string entry, ScreenFacts f, long now)
    {
        _opened = entry.Length > 0;
        _since = now;
        _order.Clear();
        Leave();
    }

    public void Close()
    {
        // A question stays, and a browser can answer it. When the display is back
        // it comes up again. A call that nobody has answered ends.
        if (_up == Up.Calls) _stop.Cancel();
        _opened = false;
        _shown = 0;
        Leave();
    }

    public void Dispose() => Close();

    public ScreenPage Page(ScreenFacts f, long now)
    {
        var p = pairing.Now;
        Follow(p, now);
        return _up switch
        {
            Up.Near => Near(p, f, now),
            Up.Paired => new ScreenPage("paired", ScreenGround.Full, ScreenWords.Of("RemoteLink_PairedPeers"))
            {
                Line = f.Pcs.Count == 0 ? ScreenWords.Of("Extras_RemoteLink_NoPaired") : ScreenWords.Of("RemoteLink_PairedPeersDescription"),
                Rows = f.Pcs.Select(pc => new ScreenRow(pc.Fingerprint, pc.Name) { Value = ScreenWords.Of(pc.Connected ? "RemoteLink_Connected" : "RemoteLink_Offline") }).ToArray(),
                Hints = f.Pcs.Count == 0 ? [new(OskInput.East, ScreenWords.Back)] : [new(OskInput.South, ScreenWords.Of("RemoteLink_Revoke")), new(OskInput.East, ScreenWords.Back)],
            },
            Up.Revoke => new ScreenPage("revoke " + _asks, ScreenGround.Full, ScreenWords.Own("Pair_Revoke_Format", _revoke.Name))
            {
                Line = ScreenWords.Own("Pair_Revoke_Line"),
                Rows = [new(No, ScreenWords.Cancel), new(Yes, ScreenWords.Of("RemoteLink_Revoke"))], Hints = [new(OskInput.South, ScreenWords.Select), new(OskInput.East, ScreenWords.Cancel)],
            },
            Up.Calls => new ScreenPage("calls", ScreenGround.Full, ScreenWords.Own(now - _since < ScreenFlow.SlowMs ? "Ask_Connecting" : "Ask_NoAnswerYet"))
            {
                Busy = true, Line = now - _since < ScreenFlow.SlowMs ? ScreenWords.Own("Pair_Asking_Format", _peer.Name) : ScreenWords.Own("Pair_Silent"), Rows = [new(Back, ScreenWords.Cancel)], Hints = Cancel,
            },
            Up.Question => Question(),
            Up.Waits => new ScreenPage("waits", ScreenGround.Full, _peer == null ? ScreenWords.Own("Pair_WaitingOther") : ScreenWords.Own("Pair_Waiting_Format", _peer.Name))
            {
                // Whoever has said yes here goes there now and compares.
                PairCode = _question.Code, Line = ScreenWords.Own("Pair_Waiting_Line"), Rows = [new(Back, ScreenWords.Cancel)], Hints = Cancel,
            },
            Up.Over => new ScreenPage("over", ScreenGround.Full, ScreenWords.Own(_over.Title)) { Line = ScreenWords.Own(_over.Line, _over.With), Rows = _peer == null ? [new(Back, ScreenWords.Back)] : [new(Again, ScreenWords.Own("TryAgain")), new(Back, ScreenWords.Back)], Hints = List },
            _ => null,
        };
    }

    private ScreenPage Near(ScreenLinkFacts p, ScreenFacts f, long now)
    {
        if (!p.On)
        {
            return new ScreenPage("link off", ScreenGround.Full, ScreenWords.Own("Pair_LinkOff"))
            {
                Line = ScreenWords.Own("Pair_LinkOff_Line"),
                Rows = [new(On, ScreenWords.Own("Pair_TurnOn")), new(Back, ScreenWords.Back)], Hints = List,
            };
        }
        if (!p.Runs)
        {
            var page = new ScreenPage("link stands", ScreenGround.Full, ScreenWords.Own("Pair_Turning")) { Busy = true, Rows = [new(Back, ScreenWords.Back)], Hints = List };
            if (p.Locked) return page with { Title = ScreenWords.Own("Pair_Locked"), Busy = false, Line = ScreenWords.Own("Pair_Locked_Line") };
            // PadForge says why, a port that is in use for one.
            return now - _since < StartMs ? page : page with { Title = ScreenWords.Own("Pair_NotStarted"), Busy = false, Line = p.Says };
        }
        // One that comes stands below the others, so that nothing moves under a
        // press that is on its way.
        _order.AddRange(p.Near.Select(peer => peer.Fingerprint).Except(_order));
        var rows = p.Near.OrderBy(peer => _order.IndexOf(peer.Fingerprint)).Select(peer => new ScreenRow(PeerId + peer.Fingerprint, peer.Name) { Value = peer.Host }).ToList();
        if (f.Pcs.Count > 0) rows.Add(new(PairedId, ScreenWords.Of("RemoteLink_PairedPeers")) { Value = f.Pcs.Count.ToString(CultureInfo.InvariantCulture) });
        if (rows.Count == 0) rows.Add(new(Back, ScreenWords.Back));
        return new ScreenPage("near", ScreenGround.Full, Name(f))
        {
            Busy = p.Near.Count == 0, Line = (p.Near.Count == 0 ? ScreenWords.Of("Extras_RemoteLink_NoNearby") + " " : "") + ScreenWords.Of("Extras_RemoteLink_PairHowTo"),
            Rows = rows, Hints = List,
        };
    }

    /// <summary>PadForge's dialog. It names no device, since a name in the
    /// network can be anybody's, and the code is what counts. Whoever takes the
    /// controllers in the hand for this keeps them until the pages are
    /// over.</summary>
    private ScreenPage Question()
    {
        var q = _question;
        return new ScreenPage("question " + q.Number, ScreenGround.Full, ScreenWords.Of("RemoteLink_PairTitle"))
        {
            PairCode = q.Code,
            Line = $"{ScreenWords.Of("RemoteLink_PairPrompt")} {ScreenWords.Of("RemoteLink_Identity")}: {ScreenWords.Alone(q.Identity)}. {ScreenWords.Of("RemoteLink_ConsentWarning")}",
            Rows =
            [
                new(Yes, ScreenWords.Of("RemoteLink_Pair")), new(No, ScreenWords.Of("RemoteLink_Reject")),
                Switch(GamepadOnly, "RemoteLink_GamepadOnly", q.GamepadOnly), Switch(Assignments, "RemoteLink_AllowAssignments", q.Assignments),
            ],
            // PadForge's dialog begins at this one too.
            Picked = No, Sudden = true, Takes = true, Hints = [new(OskInput.South, ScreenWords.Select), new(OskInput.East, ScreenWords.Of("RemoteLink_Reject"))],
        };
        static ScreenRow Switch(string id, string word, bool on) => new(id, ScreenWords.Of(word), ScreenRowKind.Switch) { On = on, Less = on, More = !on };
    }

    /// <summary>Goes on by itself. What stands is read at each turn, so nothing
    /// that happened between two of them is missed.</summary>
    private void Follow(ScreenLinkFacts p, long now)
    {
        if (p.Question is { } q && q.Number != _done)
        {
            // Another device asks, and not the one that was called.
            if (_peer != null && !q.IsOf(_peer.Fingerprint)) (_peer, _call) = (null, null);
            (_up, _question, _shown) = (Up.Question, q, q.Number);
            if (now - q.Since < LimitMs) return;
            Answer(false);
            Over("End_NoAnswer", "Pair_Over_NoAnswer");
            return;
        }
        // Somebody answered it in a browser.
        if (_up == Up.Question)
        {
            if (now - _question.Since >= LimitMs) Over("End_NoAnswer", "Pair_Over_NoAnswer");
            else if (_call != null) (_up, _answer) = (Up.Waits, _call);
            else Done();
        }
        if (_up == Up.Calls)
        {
            if (_call.IsCompleted)
            {
                if (Linked(_call)) Done();
                else Over("Pair_NoConnection", "Pair_NoAnswer_Format", _peer.Name);
            }
            else if (now - _since >= CallMs)
            {
                _stop.Cancel();
                Over("Pair_NoConnection", "Pair_NoAnswer_Format", _peer.Name);
            }
        }
        if (_up != Up.Waits || !_answer.IsCompleted) return;
        if (Linked(_answer)) Done();
        else Over("Pair_NotPaired", "Pair_NotPaired_Line");
    }

    private static bool Linked(Task<bool> what) => what.IsCompletedSuccessfully && what.Result;

    private void Over(string title, string line, params string[] with) => (_up, _over) = (Up.Over, (title, line, with));

    private void Call(ScreenPeer peer, long now)
    {
        (_up, _since, _peer, _stop) = (Up.Calls, now, peer, new CancellationTokenSource());
        _call = pairing.Ask(peer, _stop.Token);
    }

    private void Answer(bool yes)
    {
        _done = _question.Number;
        if (_peer == null) _stop = new CancellationTokenSource();
        _answer = pairing.Answer(_question, yes, _stop.Token);
    }

    /// <summary>The page before, or the first one.</summary>
    private void Leave() => (_up, _peer, _call, _answer) = (_opened ? Up.Near : Up.None, null, null, null);

    /// <summary>The first page. When the two are linked, that one has the PC in
    /// its list now.</summary>
    private void Done()
    {
        _opened = false;
        Leave();
    }

    public void Press(PadKey key, ScreenRow picked, ScreenFacts f, long now)
    {
        bool accept = key == PadKey.Accept, back = key is PadKey.Back or PadKey.Both || accept && picked?.Id is Back or null;
        bool? to = key == PadKey.Left ? false : key == PadKey.Right ? true : null;
        switch (_up)
        {
            case Up.Question when back || accept && picked.Id == No:
                Answer(false);
                Over("Pair_NotPaired", "Pair_Rejected_Line");
                break;
            case Up.Question when accept && picked.Id == Yes:
                Answer(true);
                _up = Up.Waits;
                break;
            case Up.Question when (accept || to != null) && picked.Id == GamepadOnly:
                pairing.Limit(_question, gamepadOnly: to ?? !_question.GamepadOnly);
                break;
            case Up.Question when (accept || to != null) && picked.Id == Assignments:
                pairing.Limit(_question, assignments: to ?? !_question.Assignments);
                break;
            case Up.Calls or Up.Waits when back:
                _stop.Cancel();
                Leave();
                break;
            case Up.Over when back:
                Leave();
                break;
            case Up.Over when accept && picked.Id == Again:
                // It may have another address by now.
                Call(pairing.Now.Near.FirstOrDefault(peer => peer.Fingerprint == _peer.Fingerprint) ?? _peer, now);
                break;
            case Up.Near when back:
                Done();
                break;
            case Up.Near when accept && picked.Id == On:
                _since = now;
                pairing.TurnOn();
                break;
            case Up.Near when accept && picked.Id == PairedId:
                _up = Up.Paired;
                break;
            case Up.Near when accept && pairing.Now.Near.FirstOrDefault(peer => PeerId + peer.Fingerprint == picked.Id) is { } near:
                Call(near, now);
                break;
            case Up.Paired when back:
                _up = Up.Near;
                break;
            case Up.Paired when accept:
                (_up, _revoke) = (Up.Revoke, (picked.Id, picked.Text));
                _asks++;
                break;
            case Up.Revoke when back || accept && picked.Id == No:
                _up = Up.Paired;
                break;
            case Up.Revoke when accept:
                pairing.Revoke(_revoke.Fingerprint);
                _up = Up.Paired;
                break;
        }
    }
}
