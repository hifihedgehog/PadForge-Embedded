// The box as a stream client: a linked PC's screen on the display at the
// board's HDMI socket. This class owns the display (BoxScreen.cs) and what
// plays on it (LinkPlay.cs). The controllers need nothing from it. They play
// on that PC through Remote Link, as they do without a picture.
//
// The display hardware is opened with the first picture that is asked for,
// so a board that shows none keeps its text console.
using System;
using System.Text.Json.Nodes;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Services;

namespace BoxModel;

/// <summary>How a stream runs. The screen's numbers are those since they were
/// read last.</summary>
readonly record struct StreamNumbers(LinkWatchState State, string Why, LinkWatchNumbers Link, ScreenNumbers Screen);

sealed class StreamClient : IDisposable
{
    readonly Func<InputService> _input;
    readonly Action<string> _log;
    readonly object _gate = new();
    BoxScreen _screen;
    LinkPlay _play;
    bool _over;

    /// <summary>Each picture that reached the display, for a measurement. Set
    /// before the first stream.</summary>
    internal Action<ScreenTimes> Flipped;

    /// <param name="input">PadForge's input service, or null before it is
    /// made.</param>
    /// <param name="log">Takes each line, on any thread.</param>
    internal StreamClient(Func<InputService> input, Action<string> log) => (_input, _log) = (input, log);

    /// <summary>Asks a linked PC for its screen and shows it. What was shown
    /// before ends.</summary>
    internal void Watch(string fingerprint)
    {
        lock (_gate)
        {
            if (_over) return;
            if (_screen == null)
            {
                _screen = new BoxScreen(new ScreenWish(), _log) { Flipped = Flipped };
                _screen.Start();
            }
            var play = new LinkPlay(_screen, () => _input()?.LinkForPlay, fingerprint, Ask);
            play.Watch.StateChanged = state => _log("display: " + Words(state, play.Watch.Why));
            var before = _play;
            _play = play;
            _screen.Show(play);
            before?.Dispose();
        }
    }

    /// <summary>Stops the stream and tells the PC, and gives the display
    /// hardware back.</summary>
    internal void Stop()
    {
        lock (_gate)
        {
            // The screen's thread calls the source until Show returns.
            _screen?.Show(null);
            _play?.Dispose();
            _play = null;
            _screen?.Dispose();
            _screen = null;
        }
    }

    /// <summary>The numbers of the stream that is shown, or null.</summary>
    internal StreamNumbers? Numbers()
    {
        lock (_gate)
        {
            return _play is { } play ? new StreamNumbers(play.Watch.State, play.Watch.Why, play.Watch.Numbers, _screen.Numbers()) : null;
        }
    }

    /// <summary>The box's own fields of the request: the name the PC's card
    /// shows, which place at this box asks, and whether that PC gives the
    /// box's controllers slots of their own
    /// (BoxPlay.CableTakesControllers).</summary>
    static JsonObject Ask() => new()
    {
        ["name"] = Environment.MachineName,
        ["viewer"] = "display",
        ["controllers"] = !BoxPlay.CableTakesControllers(),
    };

    static string Words(LinkWatchState state, string why)
        => why is null ? state.ToString() : state + ", " + why;

    public void Dispose()
    {
        lock (_gate) _over = true;
        Stop();
    }
}
