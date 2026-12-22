// The box's version of the one file that .NET's managed HttpListener leaves
// unfinished on Linux, HttpListener.Certificates.cs (.NET 10,
// src/libraries/System.Net.HttpListener/src/System/Net/Managed). PadForge's
// Web Controller serves HTTPS through HttpListener, and on Windows http.sys
// gives that its certificate and runs its handshakes. This file answers for
// http.sys in both places where the listener asks. The listener's other files
// are .NET's, unchanged (BoxHttpListener.csproj).
//
// - LoadCertificateAndKey: .NET's returns null (20-24), and the endpoint then
//   closes every connection to an https prefix (HttpEndPointListener.cs
//   115-119). The box's returns the certificate bound to the port, which the
//   model keeps (model/shims/BoundaryHttpSys.cs).
// - CreateSslStream: .NET's returns a plain SslStream (14-17), on which the
//   listener asks each client for a certificate (HttpConnection.cs 108). The
//   box's returns ServerStream below.
using System.IO;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography.X509Certificates;

namespace System.Net
{
    public partial class HttpListener
    {
        /// <summary>The certificate bound to a port, or null when none is, as
        /// the model's table of netsh's bindings has it. An endpoint asks once,
        /// when it is made (HttpEndPointListener.cs 56-60), under the lock its
        /// manager keeps (HttpEndPointManager.cs 51 and 72).</summary>
        internal static Func<int, X509Certificate?>? BoundCertificate;

        internal static X509Certificate? LoadCertificateAndKey(IPAddress addr, int port) => BoundCertificate?.Invoke(port);

        internal static SslStream CreateSslStream(Stream innerStream, bool ownsStream, RemoteCertificateValidationCallback callback) =>
            new ServerStream(innerStream, ownsStream, callback);

        /// <summary>One connection's TLS as http.sys serves PadForge's binding.
        /// The listener runs its handshake through the one call overridden here
        /// (HttpConnection.cs 108).</summary>
        private sealed class ServerStream(Stream innerStream, bool leaveInnerStreamOpen, RemoteCertificateValidationCallback callback)
            : SslStream(innerStream, leaveInnerStreamOpen, callback)
        {
            /// <summary>How long one read of the handshake may wait for the
            /// client. A whole request over the LAN took 0.07 s on
            /// a Raspberry Pi.</summary>
            private const int HandshakeReadMs = 10_000;

            /// <summary>Asks the client for no certificate. PadForge's netsh
            /// command sets no clientcertnegotiation (WebControllerTls.cs
            /// 110-111 at bb59658c8), which netsh gives as disabled by default.
            /// The listener passes true, and a browser that holds certificates
            /// then has its user pick one before the page loads.
            ///
            /// The endpoint runs the handshake in its accept callback, before
            /// it accepts the next connection (HttpEndPointListener.cs
            /// 139-144), so a connection that sends nothing holds every later
            /// one. The read timeout bounds that. A read that times out fails
            /// the handshake, and the endpoint closes the connection and
            /// accepts the next (121-130). It is taken off after the handshake,
            /// where the listener's own timer takes over (HttpConnection.cs
            /// 191-206 and 252-259).</summary>
            public override void AuthenticateAsServer(X509Certificate serverCertificate, bool clientCertificateRequired, SslProtocols enabledSslProtocols, bool checkCertificateRevocation)
            {
                Socket socket = ((NetworkStream)InnerStream).Socket;
                socket.ReceiveTimeout = HandshakeReadMs;
                base.AuthenticateAsServer(serverCertificate, clientCertificateRequired: false, enabledSslProtocols, checkCertificateRevocation);
                socket.ReceiveTimeout = 0;
            }
        }
    }
}
