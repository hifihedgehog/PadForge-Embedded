// The sending half of Remote Play, at the box's edge. PadForge's
// RemotePlayHost.cs, RemotePlayStream.cs and the files of
// Services/RemotePlay/Picture copy a display of the PC that is watched with
// Desktop Duplication, draw it with Direct3D and encode it with Media
// Foundation. The box runs none of the three. RemotePlayWeb.cs compiles here
// for WebControllerServer.cs, which names its types. It, RemotePlayTalk.cs and
// InputService.RemotePlay.cs name one class of that half, so the class stands
// here with the members they call. PcOutputs.cs mutes a PC's output while
// somebody watches the PC, and its class stands here with no output to mute.
using System;
using System.Collections.Generic;
using System.Net;
using PadForge.Engine.RemotePlay.Link;

namespace PadForge.Services.RemotePlay
{
    /// <summary>RemotePlayHost.cs's class. This one has no display to offer and
    /// no picture to send, so a browser's offer ends its session, as PadForge's
    /// does when no connection can be made (its Answer).</summary>
    internal sealed class RemotePlayHost
    {
        private readonly RemotePlaySessions _sessions;

        internal RemotePlayHost(RemotePlaySessions sessions) => _sessions = sessions;

        // It opens no port, so none is held by another program.
        internal event Action<int> PortHeld { add { } remove { } }

        internal IReadOnlyList<RemotePlayDisplay> Displays() => [];

        internal string Answer(RemotePlayLine line, IPEndPoint local, string offer, LinkStreamWish room)
        {
            if (_sessions.MayWatch(line)) _sessions.Fail(line);
            return null;
        }

        /// <summary>Nobody listens to it.</summary>
        internal bool PassMute() => false;
    }
}

namespace PadForge.Services.RemotePlay.Sound
{
    /// <summary>PcOutputs.cs's class. A settings file from a PC can name an
    /// output that a crash left mute there. It is never here, so its line stays
    /// in the file for the PC.</summary>
    internal sealed class PcOutputs : IPcOutputs
    {
        internal static IPcOutputs Open(Action news) => new PcOutputs();

        public string Default => null;
        public bool? IsMute(string id) => null;
        public bool MutesItself(string id) => false;
        public void SetMute(string id, bool on) { }
        public void Dispose() { }
    }
}
