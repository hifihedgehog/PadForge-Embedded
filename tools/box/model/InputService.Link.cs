// What pairing on the box's own display takes from PadForge's input service
// (screen/ScreenLink.cs): the devices that are near, a call to one of them, and
// the answer to the question. The web page uses PadForge's own commands, which
// tell nobody how an attempt ended.
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using BoxModel;
using PadForge.Engine.RemoteLink;
using PadForge.Views;

namespace PadForge.Services
{
    public partial class InputService
    {
        /// <summary>How long after a yes the grant may take to appear, and how
        /// often it is looked for, in milliseconds.</summary>
        private const int GrantMs = 2000, LookMs = 100;

        /// <summary>Remote Link as the display shows it. Any thread may
        /// ask.</summary>
        internal ScreenLinkFacts LinkForScreen()
        {
            var near = new List<ScreenPeer>();
            // The list the page shows (Settings.NearbyUnpaired) keeps a device
            // that has fallen silent until another one comes. This one does not.
            if (_linkDiscovery is { } found && PairedPcs is { } trust)
            {
                var paired = trust.Peers.Select(p => p.FingerprintHex).ToHashSet(StringComparer.OrdinalIgnoreCase);
                foreach (var p in found.Peers)
                    if (!paired.Contains(p.FingerprintHex)) near.Add(new(p.FingerprintHex, NameOnScreen(p.Name), p.Endpoint.Address.ToString(), p.Endpoint.Port));
            }
            return new ScreenLinkFacts
            {
                Ready = _settingsService?.RemoteLink != null, On = _mainVm.Dashboard.EnableRemoteLink, Runs = _linkServer != null,
                Locked = _mainVm.Dashboard.RemoteLinkPasswordDialog != null, Says = _mainVm.Dashboard.RemoteLinkStatus ?? "", Near = near, Question = RemoteLinkPairDialog.Up,
            };
        }

        /// <summary>A name out of the network on one line. What breaks a line or
        /// turns its direction is left out, so that no name can look like more
        /// than a name.</summary>
        internal static string NameOnScreen(string name)
        {
            const int most = 60;
            string plain = new((name ?? "").Where(c => !char.IsControl(c)
                && CharUnicodeInfo.GetUnicodeCategory(c) is not (UnicodeCategory.Format or UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator)).ToArray());
            plain = plain.Trim();
            if (plain.Length > most) plain = plain[..(char.IsHighSurrogate(plain[most - 1]) ? most - 1 : most)];
            return plain.Length > 0 ? plain : "Another Device";
        }

        internal void TurnLinkOn() => _dispatcher.BeginInvoke(() => _mainVm.Dashboard.EnableRemoteLink = true);

        /// <summary>Calls a device as OnUserCallsPeer does, and says how it went.
        /// The call starts on a pool thread. On the model's thread AskToPair would
        /// wait for its dialog without an end.</summary>
        /// <returns>Whether the two are linked now.</returns>
        internal Task<bool> PairWith(ScreenPeer peer, CancellationToken stop)
        {
            var call = Task.FromResult(false);
            if (_linkServer is { } server) PairingQuestions.FromHere(() => call = Task.Run(() => server.ConnectAsync(peer.Host, peer.Port, BuildExposedDevices(), stop)));
            return call;
        }

        /// <summary>Sets what the paired device may do, in the dialog that asks
        /// about it.</summary>
        internal void LimitPair(ScreenQuestion question, bool? gamepadOnly, bool? assignments) => _dispatcher.BeginInvoke(() =>
        {
            var dialog = (RemoteLinkPairDialog)question.Dialog;
            if (gamepadOnly is { } only) dialog.GamepadOnlyChecked = only;
            if (assignments is { } may) dialog.AssignmentsChecked = may;
        });

        /// <summary>Answers the question. After a yes the task ends when it is
        /// known whether the two are linked. The other side may say no, or never
        /// answer, and PadForge keeps this side's yes all the same
        /// (LinkConnection.RunAsync). The device would then be in the list of
        /// paired ones, the box would call it again and again, and at the next
        /// try only the other side would show a code. So the yes is taken
        /// back.</summary>
        internal async Task<bool> AnswerPair(ScreenQuestion question, bool yes, CancellationToken stop)
        {
            var (server, trust) = (_linkServer, PairedPcs);
            string Peer() => trust?.Peers.FirstOrDefault(p => question.IsOf(p.FingerprintHex))?.FingerprintHex;
            bool knew = Peer() != null, linked = false;
            // Both sides keep a yes that led to a link, so one that has dropped
            // again already counts as well. The status has the first eight
            // characters of the fingerprint.
            void Hear(LinkServer.LinkStatus status)
            {
                if (status.Kind == LinkServer.LinkStatusKind.PeerConnected && question.Identity.Replace(" ", "").StartsWith(status.Peer, StringComparison.OrdinalIgnoreCase))
                    Volatile.Write(ref linked, true);
            }
            if (server != null) server.StatusChanged += Hear;
            try
            {
                await _dispatcher.InvokeAsync(() =>
                {
                    var dialog = (RemoteLinkPairDialog)question.Dialog;
                    if (yes) dialog.PressPair();
                    else dialog.PressReject();
                }).Task.ConfigureAwait(false);
                if (!yes || server == null) return false;

                // The handshake keeps the yes a moment after the dialog has
                // closed. Without one, nobody was behind the question any more.
                string peer = Peer();
                for (int waited = 0; peer == null && waited < GrantMs; waited += LookMs, peer = Peer()) await Task.Delay(LookMs).ConfigureAwait(false);
                if (peer == null) return false;
                // A connection is there before its attempt is gone, so this
                // order leaves no gap between the two.
                while (server.IsPeerConnecting(peer) && !stop.IsCancellationRequested) await Task.Delay(LookMs).ConfigureAwait(false);
                if (server.IsPeerConnected(peer) || Volatile.Read(ref linked)) return true;
                if (!knew) _ = _dispatcher.BeginInvoke(() => OnPeerRevokeRequested(peer));
                return false;
            }
            finally
            {
                if (server != null) server.StatusChanged -= Hear;
            }
        }

        internal void ForgetPair(string fingerprint) => _dispatcher.BeginInvoke(() => OnPeerRevokeRequested(fingerprint));
    }
}
