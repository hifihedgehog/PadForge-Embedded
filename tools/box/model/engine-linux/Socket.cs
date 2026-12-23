using System.Net.Sockets;

namespace PadForge.Engine.RemotePlay;

/// <summary>
/// The socket of PadForge's RemotePlay/Rtc/RtcSocket.cs. That file asks
/// Windows not to answer a receive with the error of an earlier send
/// (SIO_UDP_CONNRESET, 20 and 38). .NET on Linux throws at that call
/// (SocketPal.Unix.cs 1415-1417 at v10.0.16), and Linux needs none: a UDP
/// socket that is not connected gets no such error (net/ipv4/udp.c 1022-1024
/// at raspberrypi-linux c9052a6). So the call does nothing here. The name
/// Socket in RtcSocket.cs means this class, because C# looks in the
/// namespaces around that file's own before it looks at the file's usings.
/// </summary>
internal sealed class Socket(AddressFamily family, SocketType kind, ProtocolType protocol)
    : System.Net.Sockets.Socket(family, kind, protocol)
{
    public new int IOControl(int code, byte[] input, byte[] output) => 0;
}
