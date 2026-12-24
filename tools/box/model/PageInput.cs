// The touch, the mouse and the keys of somebody who watches a linked PC in a
// browser, on their way to that PC.
//
// PadForge's page sends them among its other messages (PlayTalk.cs),
// PadForge's reader takes a message apart (PlayPageInput.Give), and Remote
// Link carries what it says (LinkTalk.InputWay). The rule in between is the
// one PadForge has for a page of its own (RemotePlayInput): it counts while
// the PC lets the viewer control it and somebody looks at the page, and
// everything goes up when the page falls silent. PadForge's class is not taken
// as it is, because it ends at Windows' own touch, mouse and keyboard.
using System;
using System.Collections.Generic;
using System.Threading;
using PadForge.Engine.RemotePlay;
using PadForge.Engine.RemotePlay.Link;

namespace BoxModel;

/// <summary>One page's hands on the PC it shows. Called by the page's own
/// loop, by the link's thread when the PC speaks, and by a clock.</summary>
sealed class PageInput : IPlayPageInput, IDisposable
{
    /// <summary>A page that holds something down says so four times a second.
    /// After this long without a word its network or the page itself may be
    /// gone, and what is down goes up (RemotePlayInput.Silence).</summary>
    static readonly TimeSpan Silence = TimeSpan.FromSeconds(1);

    /// <summary>How often a wheel that goes on turning is told. The browser's
    /// network can hold its steps back and give them all at once, and with 63
    /// events that the PC has not heard the link lets go of everything
    /// (PlayInputSender.Event).</summary>
    static readonly TimeSpan BetweenTurns = TimeSpan.FromMilliseconds(15);

    readonly object _gate = new();
    readonly IPlayInputOutput _way;
    readonly TimeProvider _time;
    readonly ITimer _clock, _turner;
    /// <summary>The keys and the buttons that are down, as they went
    /// down.</summary>
    readonly HashSet<PlayInputEvent> _held = new();
    /// <summary>The fingers that are down, a bit for each.</summary>
    int _fingers;
    /// <summary>When the page last spoke.</summary>
    long _heard;
    bool _allowed, _rests, _runs, _over;
    /// <summary>What a wheel turned since it was last told, in its units, and
    /// whether that was a moment ago.</summary>
    int _away, _across;
    bool _turns;
    /// <summary>Text went to the PC, and may wait in the link.</summary>
    bool _typed;
    readonly Action _released;

    /// <param name="way">Where it goes. It takes a call from any thread and
    /// never makes it wait.</param>
    /// <param name="released">Told on the clock's thread when everything went
    /// up because the page fell silent, so that the page can let go of it
    /// too.</param>
    /// <param name="time">For a check: the clock.</param>
    internal PageInput(IPlayInputOutput way, Action released = null, TimeProvider time = null)
    {
        _way = way;
        _released = released;
        _time = time ?? TimeProvider.System;
        _clock = _time.CreateTimer(_ => Listen(), null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
        _turner = _time.CreateTimer(_ => Turned(), null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }

    /// <summary>Whether the PC lets the page control it. It says so itself, and
    /// until then it does not. Text that is still on its way when the PC takes
    /// the right back must not be typed when it gives it again, so then the end is
    /// said though nothing is down.</summary>
    internal bool Allowed
    {
        set
        {
            lock (_gate)
            {
                _allowed = value;
                if (!Counts) ReleaseAll(_typed && !value);
            }
        }
    }

    /// <summary>Whether nobody looks at the page.</summary>
    internal bool Rests
    {
        set
        {
            lock (_gate)
            {
                _rests = value;
                if (!Counts) ReleaseAll();
            }
        }
    }

    bool Counts => _allowed && !_rests && !_over;
    bool Holds => _fingers != 0 || _held.Count > 0;

    public void Move(int x, int y)
    {
        lock (_gate)
            if (Counts) _way.Move(x, y);
    }

    public void Point(int x, int y)
    {
        lock (_gate)
            if (Counts) _way.Point(x, y);
    }

    /// <summary>What a finger does that is not down counts for nothing over
    /// there (PlayInputSender.Touch).</summary>
    public void Touch(ReadOnlySpan<PlayTouch> touches)
    {
        lock (_gate)
        {
            if (!Counts) return;
            foreach (var touch in touches)
            {
                if (touch.Finger is < 0 or >= PlayTouch.MostFingers) continue;
                int finger = 1 << touch.Finger;
                if (touch.Phase == PlayTouchPhase.Down) _fingers |= finger;
                else if (touch.Phase != PlayTouchPhase.Move) _fingers &= ~finger;
            }
            Turn();
            _way.Touch(touches);
            Heard();
        }
    }

    public void Apply(in PlayInputEvent input)
    {
        lock (_gate)
        {
            if (!Counts) return;
            switch (input.Kind)
            {
                case PlayInputKind.Wheel or PlayInputKind.WheelSideways:
                    if (input.Kind == PlayInputKind.Wheel) _away += (short)input.Code;
                    else _across += (short)input.Code;
                    if (!_turns) Turned();
                    Heard();
                    return;
                case PlayInputKind.Character:
                    _typed = true;
                    break;
                case PlayInputKind.KeyDown or PlayInputKind.ButtonDown:
                    _held.Add(input);
                    break;
                case PlayInputKind.KeyUp when !_held.Remove(input with { Kind = PlayInputKind.KeyDown }):
                case PlayInputKind.ButtonUp when !_held.Remove(input with { Kind = PlayInputKind.ButtonDown }):
                    return;
            }
            Turn();
            _way.Apply(input);
            Heard();
        }
    }

    /// <summary>Tells what the wheel turned. The next steps are added up for a
    /// moment, and when none came the wheel stands still.</summary>
    void Turned()
    {
        lock (_gate)
        {
            _turns = _away != 0 || _across != 0;
            if (!_turns) return;
            Turn();
            _turner.Change(BetweenTurns, Timeout.InfiniteTimeSpan);
        }
    }

    /// <summary>Called before anything else goes, so that it stays behind the
    /// wheel. The mouse's motion alone does not wait for it: a hand that moves
    /// while it turns the wheel would send every step by itself.</summary>
    void Turn()
    {
        if (_away != 0) _way.Apply(new PlayInputEvent(PlayInputKind.Wheel, false, Units(_away), 0));
        if (_across != 0) _way.Apply(new PlayInputEvent(PlayInputKind.WheelSideways, false, Units(_across), 0));
        _away = _across = 0;
    }

    static ushort Units(int units) => unchecked((ushort)(short)Math.Clamp(units, short.MinValue, short.MaxValue));

    /// <summary>The page spoke, whatever it said.</summary>
    public void Hold()
    {
        lock (_gate) Heard();
    }

    public void LetGo()
    {
        lock (_gate)
        {
            Turn();
            ReleaseAll();
        }
    }

    /// <summary>The clock runs while something is down. A word of the page only
    /// puts down when it came: a finger says 240 of them a second.</summary>
    void Heard()
    {
        _heard = _time.GetTimestamp();
        if (_runs || !Holds) return;
        _runs = true;
        _clock.Change(Silence, Timeout.InfiniteTimeSpan);
    }

    void Listen()
    {
        lock (_gate)
        {
            _runs = false;
            if (_over || !Holds) return;
            var left = Silence - _time.GetElapsedTime(_heard);
            if (left > TimeSpan.Zero)
            {
                _runs = true;
                _clock.Change(left, Timeout.InfiniteTimeSpan);
                return;
            }
            ReleaseAll();
        }
        _released?.Invoke();
    }

    /// <param name="always">Also when nothing is down.</param>
    void ReleaseAll(bool always = false)
    {
        _away = _across = 0;
        if (!Holds && !always) return;
        _typed = false;
        _fingers = 0;
        _held.Clear();
        _way.Apply(new PlayInputEvent(PlayInputKind.ReleaseAll, false, 0, 0));
        // The first motion behind it says where the mouse stands from now on
        // and moves nothing (PlayInputSender.Event). So this one has no length,
        // and the page's next one counts.
        _way.Move(0, 0);
    }

    /// <summary>The page is gone or leaves. What it still says counts for
    /// nothing.</summary>
    public void Dispose()
    {
        lock (_gate)
        {
            _over = true;
            ReleaseAll();
        }
        _clock.Dispose();
        _turner.Dispose();
    }
}
