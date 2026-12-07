namespace BoxBridge;

/// <summary>The rate the reader's passes run at, a second at a time, ported
/// from the meter PadForge's engine card reads
/// (PadForge.App/Common/Input/PollRateMeter.cs, bb59658c8). PadForge counts
/// each pass at the time its schedule set for it. The reader has no
/// schedule, so it counts each pass at the time the pass starts, and the
/// rate can read one high or one low now and then.</summary>
sealed class PollRateMeter
{
    long _windowStart;
    int _passes;
    bool _open;

    /// <summary>Forgets the window, after a rest or a stop: the next pass
    /// starts a new one.</summary>
    public void Reset() => _open = false;

    /// <summary>Counts a pass that started at <paramref name="at"/>, in
    /// clock ticks, <paramref name="frequency"/> of them a second. Once a
    /// second has passed since the window's first pass, it gives the rate
    /// and starts the next window at this pass.</summary>
    public bool TryPass(long at, long frequency, out double rate)
    {
        rate = 0;
        if (!_open)
        {
            _open = true;
            _windowStart = at;
            _passes = 0;
            return false;
        }
        _passes++;
        long span = at - _windowStart;
        if (span < frequency) return false;
        rate = _passes * (double)frequency / span;
        _windowStart = at;
        _passes = 0;
        return true;
    }
}
