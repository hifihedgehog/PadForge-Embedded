// How often devices that call the box may have its user asked about them.
//
// Remote Link asks about every key that it does not know, as soon as the two
// ends have shown each other theirs (LinkConnection.RunAsync). Anybody in the
// network can make a new key for each call. While a question is up the page and
// the display take nothing else (PageRoot.Refuses), so a device that called
// again after every no would have both for itself, and nobody could even turn
// Remote Link off.
//
// PadForge has a rule for the cards of Remote Play (RemotePlaySessions.cs):
// three at once, and after a no a wait that doubles from 30 seconds to 32
// minutes. This is that rule for the pairing. It counts all callers as one,
// since a device has as many keys and addresses as it likes.
//
// A call that somebody at the box begins stands outside of it and always brings
// its question. So two devices can be paired from here whatever others do.
using System.Threading;
using PadForge.Engine.RemoteLink;

namespace BoxModel;

/// <param name="clock">The time in milliseconds.</param>
internal sealed class PairingDoor(Func<long> clock)
{
    /// <summary>The most questions at once, and the noes that bring the first
    /// pause.</summary>
    internal const int Most = 3;

    /// <summary>The first pause. Each further no doubles it, up to 32
    /// minutes.</summary>
    internal const long FirstPauseMs = 30_000;
    private const int MostDoublings = 6;

    /// <summary>An hour after the last no all of them are forgotten.</summary>
    private const long KeepMs = 3_600_000;

    private static readonly AsyncLocal<bool> s_ours = new();

    private readonly object _gate = new();
    private int _up, _noes;
    private long _lastNo, _shutUntil;

    /// <summary>Begins a call for somebody at the box. The mark goes with the
    /// call to every thread that works on it, and to all else that is begun in
    /// here.</summary>
    internal static void Ours(Action call)
    {
        s_ours.Value = true;
        try { call(); }
        finally { s_ours.Value = false; }
    }

    /// <summary>Asks the user about a device, or turns it away without a
    /// question. PadForge's handshake waits on its own thread for the
    /// answer.</summary>
    internal PairingApproval Ask(PendingPairing device, Func<PendingPairing, PairingApproval> user)
    {
        if (s_ours.Value) return user(device);
        lock (_gate)
        {
            if (_up >= Most || clock() < _shutUntil) return false;
            _up++;
        }
        PairingApproval said = false;
        try { return said = user(device); }
        finally
        {
            lock (_gate)
            {
                _up--;
                Count(said.Approved, clock());
            }
        }
    }

    private void Count(bool yes, long now)
    {
        if (yes || _noes > 0 && now - _lastNo > KeepMs) _noes = 0;
        if (yes) return;
        _lastNo = now;
        if (++_noes >= Most) _shutUntil = now + (FirstPauseMs << Math.Min(_noes - Most, MostDoublings));
    }
}
