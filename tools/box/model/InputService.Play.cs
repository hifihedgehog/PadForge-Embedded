// What Remote Play on the box's page takes from PadForge's input service
// (BoxPlay.cs): the running Remote Link, and its own way of taking a browser's
// pad for a device.
using PadForge.Engine.RemoteLink;

namespace PadForge.Services
{
    public partial class InputService
    {
        /// <summary>Remote Link while it runs, or null.</summary>
        internal LinkServer LinkForPlay => _linkServer;

        /// <summary>Makes each pad of <paramref name="server"/> a device while
        /// its page is connected, as StartWebServerIfEnabled does for the web
        /// controller's pads. They stay off that server's list of phones, as
        /// PadForge leaves Remote Play's pads out of its count
        /// (WebControllerServer.ClientCount).</summary>
        internal void TakePads(WebControllerServer server)
        {
            server.DeviceConnected += device => _inputManager.RegisterExternalDevice(device);
            server.DeviceDisconnected += device => _inputManager.UnregisterExternalDevice(device.InstanceGuid);
        }
    }
}
