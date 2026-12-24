// A linked PC's screen in a browser, on the address of the box's page.
//
// PadForge serves its Remote Play page from the PC that is watched
// (WebControllerServer.ServePlayAsync). Here that PC is one the box is linked
// with over Remote Link, and the box serves the same page and stands between
// the two:
//
//   /play?pc=ID           PadForge's page (WebAssets/play.html)
//   /play/socket?pc=ID    its talk, which goes on to that PC (PlayTalk.cs)
//   /play/pad?id=NAME     its pad, a device of this box
//
// ID is the start of the PC's fingerprint in Remote Link. Without one the
// page shows the only linked PC that knows Remote Play. Every request has
// passed the page's access code (PageServer.cs, Handle), which stands in for
// the question PadForge asks its user about a browser it does not know.
// Whether a browser may see the PC's screen is that PC's own question, and so
// is whether it may touch, click and type there.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.CompilerServices;
using System.Threading;
using System.Threading.Tasks;
using PadForge.Common;
using PadForge.Engine.RemoteLink;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Services;
using PadForge.Services.RemotePlay;

namespace BoxModel;

sealed class BoxPlay
{
    /// <summary>The most pages that ask or watch at once. A linked PC takes
    /// sixteen talks from this box (LinkTalks.MostTalks), and the box's own
    /// display needs one of them.</summary>
    const int MostTalks = 8;

    /// <summary>How much of a fingerprint names a PC in an address: 64 bits,
    /// more than two linked PCs share by chance.</summary>
    const int IdLength = 16;

    readonly Func<InputService> _input;
    readonly CancellationToken _stop;
    readonly ConcurrentDictionary<string, string> _names = new();
    readonly object _gate = new();
    WebControllerServer _pads;
    LinkServer _padsOf;
    int _talks;

    /// <summary>Whether a browser watches, or asks to.</summary>
    internal bool IsWatched => Volatile.Read(ref _talks) > 0;

    /// <param name="input">PadForge's input service, or null before it is
    /// made.</param>
    internal BoxPlay(Func<InputService> input, CancellationToken stop) => (_input, _stop) = (input, stop);

    /// <summary>Whether a path is Remote Play's: its page, the files the page
    /// links (RemotePlayWeb.Files) and its two sockets.</summary>
    internal static bool IsRoute(string path)
        => path is RemotePlayWeb.RoutePath or RemotePlayWeb.TalkPath or RemotePlayWeb.PadPath
                or "/css/padforge.css" or "/img/" + WebControllerServer.HomeMarkPath
           || RemotePlayWeb.Files.Contains(path);

    /// <summary>The page's address for the PC a request names, or for the only
    /// one when it names none.</summary>
    internal static string PageAddress(HttpListenerRequest req)
        => RemotePlayWeb.RoutePath + (IdOf(req) is { } id ? "?pc=" + id : "");

    /// <summary>What names a PC in an address.</summary>
    internal static string IdOf(string fingerprint)
        => fingerprint.Length > IdLength ? fingerprint[..IdLength].ToLowerInvariant() : fingerprint.ToLowerInvariant();

    /// <summary>The PC a request names, or null. Watch in a paired PC's row on
    /// the Remote Link page names it by the eight digits PadForge has for such
    /// a button (RemoteLinkTrustedPeer.ShortId).</summary>
    internal static string IdOf(HttpListenerRequest req) => IdIn(req.QueryString["pc"]);

    internal static string IdIn(string pc) => pc is { Length: 8 or IdLength } && pc.All(char.IsAsciiHexDigit) ? pc : null;

    /// <summary>Answers a request that <see cref="IsRoute"/> takes, with the
    /// rules PadForge has for one that has given an access code
    /// (RemotePlayWeb.Judge). A new access code cancels
    /// <paramref name="signedOut"/>, which ends a socket of a browser that
    /// came in by the old one.</summary>
    internal async Task Serve(HttpListenerContext ctx, string path, CancellationToken signedOut)
    {
        var req = ctx.Request;
        if (!RemotePlayWeb.IsRoute(path))
        {
            WebLayouts.ServeFile(ctx);
            return;
        }
        int status = RemotePlayWeb.Judge(new RemotePlayRequest(req.HttpMethod, path, req.UserHostName, null, null,
            req.IsWebSocketRequest, Secure: false, Plain: true));
        if (status != 200) Refuse(ctx, status);
        else if (path == RemotePlayWeb.RoutePath) WebLayouts.ServePlayPage(ctx);
        else if (path == RemotePlayWeb.PadPath) await TakePad(ctx, signedOut);
        else await Talk(ctx, signedOut);
    }

    static void Refuse(HttpListenerContext ctx, int status)
    {
        ctx.Response.StatusCode = status;
        ctx.Response.Close();
    }

    // The talk

    async Task Talk(HttpListenerContext ctx, CancellationToken signedOut)
    {
        if (Interlocked.Increment(ref _talks) > MostTalks)
        {
            Interlocked.Decrement(ref _talks);
            Refuse(ctx, 503);
            return;
        }
        try
        {
            string id = IdOf(ctx.Request);
            // PadForge pings a page's socket this often too
            // (WebControllerServer.TalkAsync).
            using var page = (await ctx.AcceptWebSocketAsync(null, TimeSpan.FromSeconds(30))).WebSocket;
            await PlayTalk.RunAsync(page, ctx.Request.RemoteEndPoint?.Address,
                new PlaySide(() => Open(id), NamePad, () => !CableTakesControllers(), () => WebCustomLayoutStore.Json), _stop, signedOut);
        }
        finally { Interlocked.Decrement(ref _talks); }
    }

    /// <summary>Begins a talk with the PC of that id, or with the only one
    /// that can be watched. Null while there is none.</summary>
    LinkTalk Open(string id)
    {
        if (_input()?.LinkForPlay is not { } link) return null;
        return Pick(link.ConnectedFingerprints().Where(link.KnowsRemotePlay), id) is { } pc ? link.OpenTalk(pc) : null;
    }

    /// <summary>Whether a request for the page of a PC's screen names none
    /// while several can be watched.</summary>
    internal bool NeedsList(HttpListenerRequest req)
        => _input()?.LinkForPlay is { } link && NeedsList(link.ConnectedFingerprints().Where(link.KnowsRemotePlay), IdOf(req));

    internal static bool NeedsList(IEnumerable<string> known, string id) => id == null && known.Skip(1).Any();

    /// <summary>The PC whose fingerprint begins with <paramref name="id"/>, or
    /// the only one there is. Null when none or more than one could be
    /// meant.</summary>
    internal static string Pick(IEnumerable<string> known, string id)
        => known.Where(f => id == null || f.StartsWith(id, StringComparison.OrdinalIgnoreCase)).Take(2).ToArray() is [var one] ? one : null;

    /// <summary>Whether a computer or a console on the box's USB port has the
    /// controllers the box presents. Then a PC that is watched gives them no
    /// slots of its own, since a game there would have each of them twice.
    /// The kernel keeps the state of each port that can be a device
    /// (Documentation/ABI/stable/sysfs-class-udc, state). A device its host
    /// has put to sleep still belongs to that host, and some boards write
    /// "suspended" for it.</summary>
    internal static bool CableTakesControllers(string ports = "/sys/class/udc")
    {
        try
        {
            // A board without such a port has no folder.
            return Directory.Exists(ports) && Directory.EnumerateDirectories(ports)
                .Any(port => File.ReadAllText(Path.Combine(port, "state")).Trim() is "configured" or "suspended");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    // The pad

    /// <summary>The pad of a page that calls itself <paramref name="own"/>:
    /// that name, which the browser keeps, so one phone is one device here.
    /// PadForge takes the same name for a browser without a cookie. Null for
    /// a name no pad may have (RemotePlaySessions.IsMadeName).</summary>
    string NamePad(string own, string name)
    {
        if (!IsPadName(own)) return null;
        if (_names.Count >= 256) _names.Clear();
        _names[own] = WebAnswer.CleanName(name);
        return own;
    }

    internal static bool IsPadName(string pad) => pad is { Length: > 0 and <= 40 } && pad != Display && pad.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    /// <summary>What the box's own display calls itself at a PC
    /// (StreamClient.Ask). The PC takes a place that comes back under its name
    /// for the same one, with all that its user has allowed it, so no browser
    /// may have this name.</summary>
    internal const string Display = "display";

    /// <summary>One pad's socket, on PadForge's own handler
    /// (WebControllerServer.HandleWebSocketAsync). A page opens the pad it had
    /// before it asks to watch. When the box does not know the pad's name yet,
    /// it refuses, and the page tries again half a second later
    /// (play_client.js, dialPad).</summary>
    async Task TakePad(HttpListenerContext ctx, CancellationToken signedOut)
    {
        string id = ctx.Request.QueryString["id"];
        if (!IsPadName(id) || !_names.TryGetValue(id, out string name) || Pads() is not { } pads)
        {
            Refuse(ctx, 403);
            return;
        }
        using var over = CancellationTokenSource.CreateLinkedTokenSource(_stop, signedOut);
        await HandleWebSocketAsync(pads, ctx, over.Token, pads.Generation, false, null, new RemotePlayPad { Id = id, Name = name });
    }

    /// <summary>The server that holds the pads, while Remote Link runs. It is
    /// PadForge's web controller without an address of its own: the box's
    /// page server takes the requests. It ends with Remote Link, which ends
    /// before the engine that the pads are devices of
    /// (InputService.Stop).</summary>
    WebControllerServer Pads()
    {
        var input = _input();
        // PadForge hands out a link a moment before it runs. One that is taken
        // then would count as stopped for good.
        if (input?.LinkForPlay is not { IsRunning: true } link) return null;
        lock (_gate)
        {
            if (ReferenceEquals(_padsOf, link)) return _pads;
            _pads?.Dispose();
            _pads = new WebControllerServer(_ => null, () => new NoListener(), _ => { }, _ => { }, _ => WebControllerTls.Failure.None);
            _padsOf = link;
            input.TakePads(_pads);
            _pads.Start(pages: ServedPages.Play);
            link.StatusChanged += s => { if (s.Kind == LinkServer.LinkStatusKind.Stopped) EndPads(link); };
            // It may have stopped before the line above.
            if (!link.IsRunning) EndPads(link);
            return _pads;
        }
    }

    void EndPads(LinkServer link)
    {
        lock (_gate)
        {
            if (!ReferenceEquals(_padsOf, link)) return;
            _pads?.Dispose();
            _pads = null;
        }
    }

    /// <summary>In place of http.sys: it takes no address and hears
    /// nothing.</summary>
    sealed class NoListener : IWebControllerListener
    {
        public bool IsListening => false;
        public void Start(string prefix) { }
        public void AddPrefix(string prefix) { }
        public HttpListenerContext GetContext() => throw new InvalidOperationException();
        public void Stop() { }
        public void Close() { }
    }

    [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "HandleWebSocketAsync")]
    static extern Task HandleWebSocketAsync(WebControllerServer server, HttpListenerContext ctx, CancellationToken lifetime,
        long generation, bool viaPlain, string admittedCode, RemotePlayPad play);
}
