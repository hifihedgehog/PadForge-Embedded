// What Remote Play on the box takes from PadForge's input service, for a
// browser (BoxPlay.cs) and for the box's own screen (screen/StreamHost.cs):
// the running Remote Link, its own way of taking a browser's pad for a device,
// and whether somebody reads its motion server. And what a PC hears that asks
// to watch the box.
using System.Collections.Concurrent;
using System.Runtime.CompilerServices;
using System.Threading;
using PadForge.Engine.RemoteLink;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Services.RemotePlay;

namespace PadForge.Services
{
    public partial class InputService
    {
        /// <summary>Remote Link while it runs, or null.</summary>
        internal LinkServer LinkForPlay => _linkServer;

        /// <summary>PadForge calls this for a Remote Link that is about to
        /// start (InputService.RemotePlay.cs).</summary>
        private static void HearLinkedPcs(LinkServer server, PeerTrustStore trust) => server.TalkOpened = HasNoScreen;

        /// <summary>A linked PC that asks to watch the box hears what a PC
        /// without a display answers.</summary>
        internal static void HasNoScreen(LinkTalk talk)
        {
            var sessions = RemotePlaySessions.Shared;
            string none = new RemotePlayTalk(sessions, new RemotePlayHost(sessions))
                .Words(new RemotePlayNews(null, RemotePlayEnd.NoScreen, default), null).ToJsonString();
            talk.MessageArrived = _ => talk.End(none);
        }

        /// <summary>The PCs that are paired with this box, connected or not, or
        /// null before the settings are read.</summary>
        internal PeerTrustStore PairedPcs => _settingsService?.RemoteLink?.Trust;

        /// <summary>Whether an emulator somewhere reads the box's controllers
        /// from PadForge's motion server. The server forgets one that has asked
        /// for nothing in five seconds (DsuMotionServer.GetSubscribers).</summary>
        internal bool MotionIsRead => _dsuServer is { } server && IsRead(server);

        internal static bool IsRead(DsuMotionServer server) => Volatile.Read(ref Readers(server)) > 0;

        [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_subCount")]
        private static extern ref int Readers(DsuMotionServer server);

        /// <summary>Gives the Touchpad Overlay's device what the overlay has
        /// now. PadForge does so while the overlay shows, so the one that hides
        /// it under a finger does it once more, and the click and the finger are
        /// let go.</summary>
        internal void FeedTouchpadOverlay()
        {
            if (_touchpadOverlay is not { } overlay || _touchpadOverlayDevice is not { } device) return;
            device.UpdateStateMulti(overlay.GetMultiFingerState(out bool click), click);
        }

        // Each pad a browser had since the start. One that comes back is the
        // same device.
        private readonly ConcurrentDictionary<Guid, bool> _playPads = new();

        /// <summary>Whether a device is the pad of a browser that watches a PC
        /// through the box.</summary>
        internal bool IsPlayPad(Guid device) => _playPads.ContainsKey(device);

        /// <summary>Makes each pad of <paramref name="server"/> a device while
        /// its page is connected, as StartWebServerIfEnabled does for the web
        /// controller's pads. They stay off that server's list of phones, as
        /// PadForge leaves Remote Play's pads out of its count
        /// (WebControllerServer.ClientCount).</summary>
        internal void TakePads(WebControllerServer server)
        {
            server.DeviceConnected += device =>
            {
                _playPads[device.InstanceGuid] = true;
                _inputManager.RegisterExternalDevice(device);
            };
            server.DeviceDisconnected += device => _inputManager.UnregisterExternalDevice(device.InstanceGuid);
        }
    }
}
