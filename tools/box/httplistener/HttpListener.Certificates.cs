// The box's version of the one file that .NET's managed HttpListener leaves
// unfinished on Linux, HttpListener.Certificates.cs (.NET 10,
// src/libraries/System.Net.HttpListener/src/System/Net/Managed). PadForge's
// Web Controller serves HTTPS through HttpListener, and on Windows http.sys
// gives that its certificate and runs its handshakes. This file answers for
// http.sys in both places where the listener asks, and sets up the socket that
// listens as http.sys has it. What the listener does for a visitor that means
// harm is in HttpListener.Visits.cs. The listener's other files are .NET's,
// unchanged but for the calls into these two (BoxHttpListener.csproj).
//
// - LoadCertificateAndKey: .NET's returns null (20-24), and the endpoint then
//   closes every connection to an https prefix (HttpEndPointListener.cs
//   115-119). The box's returns the certificate bound to the port, which the
//   model keeps (model/shims/BoundaryHttpSys.cs).
// - CreateSslStream: .NET's returns a plain SslStream (14-17), on which the
//   listener asks each client for a certificate (HttpConnection.cs 108). The
//   box's returns ServerStream below.
// - Tune: the endpoint's socket passes through it on its way to Listen
//   (HttpEndPointListener.cs 65).
// - Spare: a request passes through it on its way to a web socket
//   (HttpListenerContext.Managed.cs 91 and 98).
using System.IO;
using System.Net.Security;
using System.Net.Sockets;
using System.Runtime.CompilerServices;
using System.Security.Authentication;
using System.Security.Cryptography.X509Certificates;
using System.Threading;
using System.Threading.Tasks;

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

        /// <summary>How long a visitor may take nothing of what was sent, in
        /// milliseconds.</summary>
        private const int GoneAfterMs = 20_000;

        /// <summary>Two settings of the socket that listens. Each connection
        /// it accepts takes them over (inet_csk_clone_lock,
        /// net/ipv4/inet_connection_sock.c).
        ///
        /// Nagle's algorithm is off, as HIDMaestro's USB/IP server has it on
        /// each socket it accepts (UsbipServer.cs 178). With it on, the kernel
        /// held each small message written while the last one was still
        /// unacknowledged. A computer acknowledged 45 to 55 ms later, so the
        /// second and later changes of one flush reached the page that late.
        ///
        /// A visitor who left the network is given up 20 seconds after the
        /// first thing it did not take (TCP_USER_TIMEOUT, linux/tcp.h). Linux
        /// by itself goes on for a quarter of an hour (tcp_retries2,
        /// ip-sysctl.rst), and a phone out of the Wi-Fi's range stayed a
        /// connected controller for as long.</summary>
        internal static Socket Tune(Socket listening)
        {
            listening.NoDelay = true;
            if (OperatingSystem.IsLinux()) listening.SetRawSocketOption(6, 18, BitConverter.GetBytes(GoneAfterMs));
            return listening;
        }

        /// <summary>The page with a controller's picture only listens, and
        /// connects again only when its socket closes (PadForge's
        /// display_client.js, which asks for ?view=). Given up, it would hear
        /// nothing of it and stand still until somebody loads it again. So its
        /// connection has Linux's own patience, and goes on once the way is
        /// back.</summary>
        internal static HttpListenerContext Spare(HttpListenerContext visit)
        {
            // The web socket's context gets a copy of the request's cookies,
            // which nobody reads here. The listener compares each one with every
            // one before it, and a head full of them kept a processor busy for a
            // second, before any code was asked for.
            CookiesOf(visit.Request) ??= new CookieCollection();
            if (OperatingSystem.IsLinux() && visit.Request.QueryString["view"] != null) SocketOf(visit.Connection)?.SetRawSocketOption(6, 18, new byte[4]);
            return visit;
        }

        [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_socket")]
        private static extern ref Socket? SocketOf(HttpConnection connection);

        /// <summary>One connection's TLS as http.sys serves PadForge's binding.
        /// The listener runs its handshake through the first call overridden
        /// here (HttpConnection.cs 108) and reads a request through the two
        /// after it (264 and 333).</summary>
        private sealed class ServerStream(Stream innerStream, bool leaveInnerStreamOpen, RemoteCertificateValidationCallback callback)
            : SslStream(innerStream, leaveInnerStreamOpen, callback)
        {
            private Task _handshake = Task.CompletedTask;

            /// <summary>Asks the client for no certificate. PadForge's netsh
            /// command sets no clientcertnegotiation (WebControllerTls.cs
            /// 110-111 at bb59658c8), which netsh gives as disabled by default.
            /// The listener passes true, and a browser that holds certificates
            /// then has its user pick one before the page loads.
            ///
            /// The endpoint makes this call in its accept callback and accepts
            /// the next connection only after it returns
            /// (HttpEndPointListener.cs 139-144). A client that sent nothing,
            /// or a byte now and then, would hold every later one. So this
            /// starts the handshake and returns. The listener's own timer
            /// closes a connection that has sent no request after 90 seconds
            /// (HttpConnection.cs 63, 185-189 and 259).</summary>
            public override void AuthenticateAsServer(X509Certificate serverCertificate, bool clientCertificateRequired, SslProtocols enabledSslProtocols, bool checkCertificateRevocation) =>
                _handshake = AuthenticateAsServerAsync(serverCertificate, clientCertificateRequired: false, enabledSslProtocols, checkCertificateRevocation);

            /// <summary>The first read waits for the handshake. When that
            /// fails the read does, and the listener closes the connection
            /// (HttpConnection.cs 337-348).</summary>
            public override IAsyncResult BeginRead(byte[] buffer, int offset, int count, AsyncCallback? asyncCallback, object? asyncState) =>
                _handshake.IsCompletedSuccessfully
                    ? base.BeginRead(buffer, offset, count, asyncCallback, asyncState)
                    : TaskToAsyncResult.Begin(ReadAfterHandshake(buffer, offset, count), asyncCallback, asyncState);

            /// <summary>SslStream's own throws first when the handshake failed
            /// and leaves the read's failure unseen.</summary>
            public override int EndRead(IAsyncResult asyncResult) => TaskToAsyncResult.End<int>(asyncResult);

            private async Task<int> ReadAfterHandshake(byte[] buffer, int offset, int count)
            {
                await _handshake.ConfigureAwait(false);
                return await ReadAsync(buffer, offset, count, CancellationToken.None).ConfigureAwait(false);
            }
        }
    }
}
