// http.sys's certificate bindings, which PadForge's WebControllerTls makes
// and reads through netsh (WebControllerTls.cs 93-117 and 132-142 at
// bb59658c8), and the listener's use of them. Linux has neither netsh nor
// http.sys. .NET's HttpListener there is managed code that loads no
// certificate for an https prefix and closes every connection to one
// (.NET 10, HttpListener.Certificates.cs 20-24 and HttpEndPointListener.cs
// 52-60 and 115-119).
//
// - Netsh answers the three commands WebControllerTls runs: show, delete and
//   add sslcert for ipport=0.0.0.0:PORT. The box keeps each port's binding
//   for the life of its process, and PadForge binds the port again at each
//   start (EnsureHttpsBinding). A show holds the fields PadForge reads: the
//   address, the certificate hash and the application id. The other answers
//   are the box's own words for PadForge's log. An add finds its certificate
//   with its key in the service user's store, where the box's WebControllerTls
//   keeps it (lines.json WebControllerTls.cs), or fails.
// - Serve hands the certificate bound to an https prefix's port to the
//   listener's endpoint for that port, the HttpEndPointListener that
//   HttpEndPointManager keeps by address and port (HttpEndPointManager.cs 40
//   and 110-160), and reads it back. The endpoint authenticates each
//   connection with it (HttpEndPointListener.cs 124, HttpConnection.cs 106).
//   A missing name or a set that does not hold throws, so the Web Controller
//   serves plain HTTP with its line for a refused HTTPS
//   (WebControllerServer.cs 427-437).
// - Serve also gives the port's listening socket a receive timeout, which
//   bounds how long one connection's handshake holds the port (Hand).
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography.X509Certificates;

namespace BoxModel;

internal static class BoundaryHttpSys
{
    sealed record Binding(string Hash, string AppId, string Store);

    static readonly object s_lock = new();
    static readonly Dictionary<int, Binding> s_bound = new();
    static readonly Dictionary<string, X509Certificate2> s_certs = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>How long one read of a TLS handshake on the HTTPS port may
    /// wait for the client. A whole request over the LAN took 0.07 s on
    /// a test run.</summary>
    const int HandshakeReadMs = 10_000;

    /// <summary>netsh's answer to one of WebControllerTls's sslcert
    /// commands. Any other command throws, as a netsh that did not start
    /// throws from Process.Start.</summary>
    internal static string Netsh(string arguments)
    {
        string[] words = arguments.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (words.Length < 4 || words[0] != "http" || words[2] != "sslcert")
            throw new Win32Exception(2, "netsh.exe");
        var values = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        for (int i = 3; i < words.Length; i++)
        {
            int eq = words[i].IndexOf('=');
            if (eq > 0) values[words[i][..eq]] = words[i][(eq + 1)..];
        }
        if (!values.TryGetValue("ipport", out string ipport) || !ipport.StartsWith("0.0.0.0:", StringComparison.Ordinal)
            || !int.TryParse(ipport.AsSpan(8), out int port))
            return "The parameter is incorrect.\n";
        lock (s_lock)
        {
            switch (words[1])
            {
                case "show":
                    return s_bound.TryGetValue(port, out Binding b)
                        ? "SSL Certificate bindings:\n\n"
                          + $"    IP:port                 : 0.0.0.0:{port}\n"
                          + $"    Certificate Hash        : {b.Hash}\n"
                          + $"    Application ID          : {b.AppId}\n"
                          + $"    Certificate Store Name  : {b.Store}\n"
                        : "SSL Certificate bindings:\n\nNo binding on the port.\n";
                case "delete":
                    return s_bound.Remove(port) ? "SSL Certificate deleted.\n" : "No binding on the port to delete.\n";
                case "add":
                    if (s_bound.ContainsKey(port)) return "The port already has a binding.\n";
                    if (!values.TryGetValue("certhash", out string hash) || !values.TryGetValue("appid", out string appId))
                        return "The parameter is incorrect.\n";
                    if (CertificateOf(hash) == null)
                        return "The service's store holds no certificate with that hash and its key.\n";
                    s_bound[port] = new Binding(hash, appId, values.TryGetValue("certstorename", out string store) ? store : "MY");
                    return "SSL Certificate added.\n";
            }
        }
        throw new Win32Exception(2, "netsh.exe");
    }

    /// <summary>Hands an https prefix's port its bound certificate, on a
    /// listener that has just registered the prefix. A plain prefix is left
    /// as it is.</summary>
    internal static void Serve(string prefix)
    {
        if (!prefix.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) return;
        int port = PortOf(prefix);
        X509Certificate2 cert;
        lock (s_lock)
            cert = s_bound.TryGetValue(port, out Binding b) ? CertificateOf(b.Hash) : null;
        if (cert == null)
        {
            // As http.sys with no binding on the port: the prefix stands and
            // no handshake on it completes.
            PadForge.Engine.SdlDiagLog.WriteLine($"WEBTLS port {port} has no bound certificate");
            return;
        }
        string failed = Hand(port, cert);
        if (failed != null)
        {
            PadForge.Engine.SdlDiagLog.WriteLine($"WEBTLS port {port}: {failed}");
            throw new HttpListenerException(50, $"The box could not hand port {port} its certificate: {failed}");
        }
        PadForge.Engine.SdlDiagLog.WriteLine($"WEBTLS port {port} serves its bound certificate");
    }

    /// <summary>Sets the certificate and the handshake's read timeout on the
    /// port's endpoint under the manager's own lock (HttpEndPointManager.cs 51
    /// and 72). Null when both hold, or what was missing.</summary>
    static string Hand(int port, X509Certificate2 cert)
    {
        Type manager = typeof(HttpListener).Assembly.GetType("System.Net.HttpEndPointManager", false);
        if (manager?.GetField("s_ipEndPoints", BindingFlags.NonPublic | BindingFlags.Static)?.GetValue(null) is not IDictionary table)
            return "no endpoint table";
        lock (((ICollection)table).SyncRoot)
        {
            // A prefix on + or * listens on IPAddress.Any (HttpEndPointManager.cs 113-116).
            object endpoint = (table[IPAddress.Any] as IDictionary)?[port];
            if (endpoint == null) return "no endpoint for the port";
            const BindingFlags Own = BindingFlags.NonPublic | BindingFlags.Instance;
            FieldInfo secure = endpoint.GetType().GetField("_secure", Own);
            FieldInfo held = endpoint.GetType().GetField("_cert", Own);
            if (secure == null || held == null) return "no certificate field on the endpoint";
            if (secure.GetValue(endpoint) is not true) return "the endpoint is not a secure one";
            held.SetValue(endpoint, cert);
            if (!ReferenceEquals(held.GetValue(endpoint), cert)) return "the certificate did not hold";
            // The endpoint runs each handshake in its accept callback, before
            // the next accept (HttpEndPointListener.cs 139-144, HttpConnection.cs
            // 106), so a connection that sends nothing holds every later one. On
            // a test run a silent socket held for 8 s kept a request waiting
            // 8.03 s. Linux copies the listening socket's receive timeout to each
            // accepted one (net/core/sock.c 2195-2215), which reads its handshake
            // in blocking mode (pal_networking.c 1720, SocketAsyncContext.Unix.cs
            // 1351-1354), where a read that times out fails (1440-1442). The
            // endpoint then closes that connection and accepts the next
            // (HttpEndPointListener.cs 121-130). The first async read after the
            // handshake turns the socket non-blocking, where the timeout does not
            // reach.
            if (endpoint.GetType().GetField("_socket", Own)?.GetValue(endpoint) is not Socket listening)
                return "no listening socket on the endpoint";
            listening.ReceiveTimeout = HandshakeReadMs;
            return null;
        }
    }

    /// <summary>The certificate with its key under the hash, from the
    /// service user's store. It is kept for the process's life, so each start
    /// reads the store once and leaves no handle behind. Called under
    /// s_lock.</summary>
    static X509Certificate2 CertificateOf(string hash)
    {
        if (s_certs.TryGetValue(hash, out X509Certificate2 kept)) return kept;
        using var store = new X509Store(StoreName.My, StoreLocation.CurrentUser);
        store.Open(OpenFlags.ReadOnly);
        X509Certificate2 found = null;
        foreach (X509Certificate2 c in store.Certificates)
        {
            if (found == null && c.HasPrivateKey && string.Equals(c.Thumbprint, hash, StringComparison.OrdinalIgnoreCase))
                found = c;
            else
                c.Dispose();
        }
        if (found != null) s_certs[hash] = found;
        return found;
    }

    /// <summary>The port of a prefix such as https://+:8080/, or 443 when it
    /// names none.</summary>
    static int PortOf(string prefix)
    {
        int start = prefix.IndexOf("://", StringComparison.Ordinal) + 3;
        int slash = prefix.IndexOf('/', start);
        string host = slash < 0 ? prefix[start..] : prefix[start..slash];
        int colon = host.LastIndexOf(':');
        return colon >= 0 && int.TryParse(host.AsSpan(colon + 1), out int p) ? p : 443;
    }
}
