using System.Linq;

namespace PadForge.Engine.RemoteLink;

/// <summary>
/// What LinkServer asks before it gives a session to somebody who has not
/// shown who they are. PadForge counts the connections that come over TCP. A
/// probe on UDP and a call at the relay are one small packet for the sender and
/// a session of up to three minutes here, and anybody can send them. build.sh
/// puts these calls into PadForge's LinkServer.cs.
/// </summary>
public sealed partial class LinkServer
{
    /// <summary>Whether a probe goes without an answer. One from a paired device
    /// never does. Its fingerprint is no secret, but it has one session at a
    /// time for each way of calling, so the paired devices are a limit
    /// too.</summary>
    /// <param name="sender">The first eight bytes of the fingerprint that the
    /// probe names.</param>
    private bool IsFull(byte[] sender)
        => _autoResponding.Count >= MaxPendingHandshakes
            && !_trust.Peers.Any(p => p.FingerprintHex.StartsWith(Convert.ToHexString(sender), StringComparison.OrdinalIgnoreCase));

    /// <summary>Whether a call at the relay goes without an answer. A paired
    /// device calls on the channel of the secret the two agreed on.</summary>
    private bool IsFull(uint channel)
        => _relayInFlight.Count >= MaxPendingHandshakes
            && !_trust.Peers.Any(p => p.RendezvousCapability is { } secret && Dht.CodeRendezvous.ChannelForCapability(secret) == channel);

    /// <summary>The answer to a device that is not paired and calls at the
    /// box's own address at the relay. That address is there for the paired
    /// ones, and whoever has met the box once can work it out from its public
    /// key. Nobody pairs there, so the user is not asked.</summary>
    private static PairingApproval NotPaired(PendingPairing device) => false;
}
