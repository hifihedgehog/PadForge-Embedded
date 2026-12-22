// http.sys's certificate bindings, which PadForge's WebControllerTls makes
// and reads through netsh (WebControllerTls.cs 93-117 and 132-142 at
// bb59658c8), and which the box's listener serves. Linux has neither netsh
// nor http.sys.
//
// - Netsh answers the three commands WebControllerTls runs: show, delete and
//   add sslcert for ipport=0.0.0.0:PORT. The box keeps each port's binding
//   for the life of its process, and PadForge binds the port again at each
//   start (EnsureHttpsBinding). A show holds the fields PadForge reads: the
//   address, the certificate hash and the application id. The other answers
//   are the box's own words for PadForge's log. An add finds its certificate
//   with its key in the service user's store, where the box's WebControllerTls
//   keeps it (lines.json WebControllerTls.cs), or fails.
// - BoundTo gives the listener the certificate bound to a port when it opens
//   an https prefix there (../httplistener/HttpListener.Certificates.cs).
//   With no binding the prefix stands and each connection to it is closed
//   (HttpEndPointListener.cs 115-119), as no handshake completes on http.sys
//   without one.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Net;
using System.Security.Cryptography.X509Certificates;

namespace BoxModel;

internal static class BoundaryHttpSys
{
    sealed record Binding(string Hash, string AppId, string Store);

    static readonly object s_lock = new();
    static readonly Dictionary<int, Binding> s_bound = new();
    static readonly Dictionary<string, X509Certificate2> s_certs = new(StringComparer.OrdinalIgnoreCase);

    // Runs before the first command, and a port has no binding before one.
    static BoundaryHttpSys() => HttpListener.BoundCertificate = BoundTo;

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

    /// <summary>The certificate bound to the port, or null when none is. The
    /// listener asks each time it opens the port, under its manager's lock,
    /// which is never taken while s_lock is held. It opens the port once more
    /// for an instant when it is closed after a stop, as PadForge does
    /// (HttpListener.Managed.cs 68-93 and 125-156, HttpEndPointManager.cs
    /// 149-164 and 203-214).</summary>
    static X509Certificate2 BoundTo(int port)
    {
        X509Certificate2 cert;
        lock (s_lock)
            cert = s_bound.TryGetValue(port, out Binding b) ? CertificateOf(b.Hash) : null;
        PadForge.Engine.SdlDiagLog.WriteLine(cert != null
            ? $"WEBTLS the listener opens port {port} with its certificate"
            : $"WEBTLS the listener opens port {port} with no certificate");
        return cert;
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
}
