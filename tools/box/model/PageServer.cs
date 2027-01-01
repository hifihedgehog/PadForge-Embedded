// The box's page server: the page's files, its access code, and one socket
// per page that carries the model's messages (Channel.cs) to and from the
// model host (CoreHost.cs). Admitted checks the access code, Map and SendFile
// serve the files, and Live and CutStalled run the socket. PadForge's own view
// models carry the page's state over it. /api/layout is answered by PadForge's
// own handler (WebLayouts.cs).
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using PadForge.Common;

namespace BoxModel;

public sealed class PageServer
{
    /// <summary>The port the box's own page takes requests on, set before
    /// PadForge's services start, so a listener of theirs that starts first
    /// meets it too. Zero while no page is to be served.</summary>
    public static int HeldPort;

    /// <summary>The art folder beside the page, set before PadForge's
    /// services start, which WPF's GetResourceStream reads PadForge's 2D
    /// models from on the box (shims/WpfShims.cs).</summary>
    public static string AssetsRoot;

    /// <summary>Refuses a listener prefix of PadForge's on the page's port.
    /// In this process .NET's listener shares one socket among the listeners
    /// on a port and gives every request to the page's prefix of "*"
    /// (SearchListener, HttpEndPointListener.cs 175-229 in dotnet/runtime at
    /// 9596acb), so a prefix of PadForge's there would start and answer
    /// nothing. On Windows http.sys refuses a prefix on a port another
    /// program holds, and PadForge then says the port is in use
    /// (WebControllerServer.cs 611-618). This refuses it the same way, with
    /// the sharing violation's code (32).</summary>
    internal static void RefuseHeld(string prefix)
    {
        int held = HeldPort;
        if (held <= 0 || string.IsNullOrEmpty(prefix)) return;
        int at = prefix.IndexOf("://", StringComparison.Ordinal);
        if (at < 0) return;
        string rest = prefix.Substring(at + 3);
        int hostEnd = rest.StartsWith("[", StringComparison.Ordinal) ? rest.IndexOf(']') + 1 : rest.IndexOfAny(new[] { ':', '/' });
        if (hostEnd <= 0 || hostEnd >= rest.Length || rest[hostEnd] != ':') return;
        int portEnd = rest.IndexOf('/', hostEnd);
        string portText = portEnd < 0 ? rest.Substring(hostEnd + 1) : rest.Substring(hostEnd + 1, portEnd - hostEnd - 1);
        if (int.TryParse(portText, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out int port) && port == held)
            throw new HttpListenerException(32, "The box's own page takes requests on port " + held + ".");
    }

    public sealed class Options
    {
        public int Port = 8088;
        /// <summary>The address the server takes requests on: every address
        /// by default, or one, such as 127.0.0.1.</summary>
        public string Bind = "*";
        public string Web = "";
        public string Assets = "";
        /// <summary>The box's state file, which holds the page's access
        /// code.</summary>
        public string StateFile = "";
        /// <summary>The setup helper's socket
        /// (/run/padforge-embedded-setup/helper.sock on the box,
        /// tools/box-install/setup_helper.py), which the setup routes ask.
        /// Empty turns the setup routes off.</summary>
        public string SetupSocket = "";
    }

    /// <summary>The box's state file, box.json. Profile is no longer used, and
    /// a file that holds one keeps it.</summary>
    sealed class Saved
    {
        public string Profile { get; set; }
        /// <summary>The access code: eight digits (MakeCode), made at the
        /// first start and again by New Code (NewCode).</summary>
        public string Code { get; set; }
        /// <summary>True once the box is in use: the code has opened the page,
        /// or a PC is paired. Until then the setup view hands the code over
        /// (HandsOver), and so does a visit to the plain address
        /// (FirstVisit).</summary>
        public bool CodeUsed { get; set; }
        /// <summary>The setup helper's mark of the last join that a browser
        /// has opened the page after (TakeJoin). A newer mark opens the first
        /// visit again (FirstVisit).</summary>
        public string Joined { get; set; }
        /// <summary>What the page's cookie holds: 32 random bytes in hex
        /// digits, made with the code. A browser that sends it is in, however
        /// many wrong codes others try meanwhile (Handle).</summary>
        public string Key { get; set; }
        /// <summary>The language of the browser that first opened the page
        /// while none was picked in PadForge's settings, by its tag in
        /// PadForge's table, or null before that (TakeFirstLanguage). The
        /// box has no display language, and this one stands in for
        /// Windows'.</summary>
        public string Language { get; set; }
        /// <summary>The time zone of the browser that opened the page last, by
        /// its name in the tz database, or null before that
        /// (TakeZone).</summary>
        public string Zone { get; set; }
    }

    /// <summary>The access code and the cookie's key of one moment. New Code
    /// changes both at once, so a request is judged by one pair to its
    /// end.</summary>
    readonly record struct Pass(string Code, string Key);

    Pass Now
    {
        get { lock (_saved) return new(_saved.Code, _saved.Key); }
    }

    /// <summary>What a browser that is in holds open: its page's socket or
    /// one of Remote Play's two. New Code ends it (NewCode).</summary>
    sealed class Seat(PageServer server, string page) : IDisposable
    {
        readonly CancellationTokenSource _ends = new();

        /// <summary>The page's own name (PageHeader), or null.</summary>
        internal string Page => page;

        internal CancellationToken Ends => _ends.Token;

        /// <summary>Ends it on a thread of its own, as PadForge does for the
        /// pages of an old code (SetPlainAccessCode).</summary>
        internal void End()
        {
            try { _ = _ends.CancelAsync(); }
            catch (ObjectDisposedException) { }
        }

        public void Dispose()
        {
            lock (server._saved) server._seats.Remove(this);
            _ends.Dispose();
        }
    }

    const string Cookie = "bx";

    /// <summary>The address of a linked PC's screen (BoxPlay.cs).</summary>
    const string RemotePlayPage = PadForge.Services.RemotePlay.RemotePlayWeb.RoutePath;

    /// <summary>How long a browser stays in after its last visit to /, in
    /// seconds: 400 days.</summary>
    const int CookieSeconds = 400 * 24 * 60 * 60;

    const int MaxPageMessage = 64 * 1024;

    /// <summary>How long a page whose queue was refused may hold the send in
    /// flight before its socket is aborted. PadForge gives a forwarded pad
    /// that stops answering the same 3 s (GamepadFreshness.DeadlineMs,
    /// WebControllerServer.cs 2621).</summary>
    const int StallMs = 3000;

    readonly Options _o;
    readonly CoreHost _host;
    readonly Action<string> _log;
    readonly Saved _saved;
    readonly HttpListener _listener = new();
    readonly CancellationTokenSource _stop = new();
    readonly List<long> _failures = new();
    readonly Stopwatch _clock = Stopwatch.StartNew();
    readonly BoxPlay _play;
    readonly AtBox _atBox;

    // Both are read and changed under the state's lock.
    readonly HashSet<Seat> _seats = new();
    (string Key, string Page) _renewed;

    public PageServer(Options o, CoreHost host, Action<string> log)
    {
        _o = o;
        _host = host;
        _log = log ?? (_ => { });
        _saved = LoadSaved(o.StateFile, _log);
        BoxZone.Take(_saved.Zone);
        _play = new BoxPlay(() => _host.Input, _stop.Token);
        (_host.DisplayHost.Browsers, _host.DisplayHost.Page) = (() => _host.PageIsOpen || _play.IsWatched, PlainAddress);
        _host.DisplayHost.Code = () => (Now.Code, !HandsOver());
        _host.DisplayHost.Ask = AskHelper;
        _atBox = new AtBox(() => Environment.TickCount64, () => Task.Delay(AtBox.LookMs, _stop.Token),
            () => _host.DisplayHost.EngineRuns, _host.StartEngine, () => _host.Display.Lit, _log);
    }

    /// <summary>How long a stop waits for PadForge's services: 5 s less than
    /// the unit gives it (padforge-embedded.service, TimeoutStopSec). When a
    /// service hangs past it, the program ends by itself and writes its last
    /// lines, where systemd would kill it at 40 s in the middle of the
    /// wait.</summary>
    public static readonly TimeSpan StopWait = TimeSpan.FromSeconds(35);

    /// <summary>Serves until SIGTERM or SIGINT, then stops the host, which
    /// closes PadForge's services as MainWindow closes.</summary>
    public int Run()
    {
        using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, c => { c.Cancel = true; _stop.Cancel(); });
        using var intr = PosixSignalRegistration.Create(PosixSignal.SIGINT, c => { c.Cancel = true; _stop.Cancel(); });
        _listener.Prefixes.Add($"http://{_o.Bind}:{_o.Port}/");
        // Every body here is read without a thread that waits, and in its own
        // time (Transfers.Receive, ReadBody).
        _listener.HandsOverAtOnce = true;
        _listener.Start();
        string where = _o.Bind is "*" or "+" ? Environment.MachineName + ".local" : _o.Bind;
        _log($"serving http://{where}:{_o.Port}/ with the access code in {_o.StateFile}");
        var accept = AcceptLoop();
        if (!string.IsNullOrEmpty(_o.SetupSocket))
            _ = new BoxWifi(() => HelperSays("state", "needs_restart"), new BoxUse().Now,
                () => HelperSays("restart", "accepted")).Run(_log, _stop.Token);
        try { Task.Delay(Timeout.Infinite, _stop.Token).GetAwaiter().GetResult(); }
        catch (OperationCanceledException) { }
        _log("stopping");
        _listener.Stop();
        _host.Stop(StopWait);
        try { accept.GetAwaiter().GetResult(); } catch (Exception) { }
        return 0;
    }

    async Task AcceptLoop()
    {
        while (!_stop.IsCancellationRequested)
        {
            HttpListenerContext ctx;
            try { ctx = await _listener.GetContextAsync(); }
            catch (Exception) when (_stop.IsCancellationRequested) { break; }
            catch (HttpListenerException) { continue; }
            catch (ObjectDisposedException) { break; }
            _ = Task.Run(() => Handle(ctx));
        }
    }

    // Requests

    async Task Handle(HttpListenerContext ctx)
    {
        var req = ctx.Request;
        var res = ctx.Response;
        bool signedIn = false;
        try
        {
            string path = req.Url?.AbsolutePath ?? "/";
            // Nobody waits for the rest of a request's body before the code
            // has let the request in: its answer closes the connection. The
            // listener would otherwise read the body to its end before the
            // next request, on a thread of the pool that waits up to a
            // second for each piece (HttpConnection.cs 595 and FlushInput,
            // HttpListenerRequest.Managed.cs 250-280 in .NET 10.0.16). With
            // 100 requests whose bodies trickled, the page's slowest answer
            // took two seconds.
            if (req.HasEntityBody) res.KeepAlive = false;
            // No page of another origin may show this one in a frame.
            // PadForge's web controller refuses every frame
            // (WebControllerServer.cs 1051). This page may open a second view
            // of itself in one.
            res.Headers["X-Frame-Options"] = "SAMEORIGIN";
            // Nor may one load an answer as a picture or a script. Whether
            // that worked would tell it a right code from a wrong one.
            res.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
            res.Headers["X-Content-Type-Options"] = "nosniff";
            // The setup view's routes answer without the access code, and only
            // on the setup helper's access point while it is up. Any other
            // request, and these routes anywhere else, go on to the code.
            if (IsSetupRoute(path) && await OnSetupNetwork(req))
            {
                await Setup(req, res, path);
                return;
            }
            // New Code asks for the cookie itself.
            if (path == AccessCodePath && req.HttpMethod == "POST")
            {
                await NewCode(req, res);
                return;
            }
            // Whoever stands at the box asks for the code here, and so has none
            // yet.
            if (path == AtBoxPath)
            {
                await AskAtBox(req, res);
                return;
            }
            if (path == AtBoxScript && req.HttpMethod == "GET")
            {
                await SendFile(req, res, Path.Combine(_o.Web, "at-box.js"));
                return;
            }
            Pass pass = Now;
            // The limit on wrong tries is for the code alone. A cookie
            // with the key passes before it, since nobody guesses 256 bits,
            // and a request that gives no code is no try. So a stranger who
            // sends requests or wrong codes cannot shut the page for a
            // browser that is in.
            // A page elsewhere can have its own name lead to the box. The
            // browser then takes the box for that page's own server, and the
            // page reads every answer. So a code counts under the box's own
            // names alone, and such a page gets no try at it and no cookie.
            // PadForge asks for its PC's own name in the same way
            // (NamesThisPc, WebAnswer.cs 555-575).
            bool named = NamesThisBox(req.UserHostName);
            string given = named ? GivenCode(req, pass) : null;
            bool wrong = given != null && !Same(given, pass.Code);
            long? tried = null;
            if (given != null && !MayTry(wrong, out tried))
            {
                await Text(res, 429, "text/plain", PageLanguage.Word("Box_TooManyTries", Language(req)));
                return;
            }
            if (!Admitted(req, res, path, given, pass))
            {
                if (await FirstVisit(req, res, path, tried)) return;
                await Text(res, 401, "text/html", named
                    ? Refusal(Language(req), "Box_NeedsCode", path == RemotePlayPage ? BoxPlay.PageAddress(req) : "/")
                    : Refusal(Language(req), "Box_WrongAddress"));
                return;
            }
            signedIn = true;
            res.KeepAlive = true;
            // A visit to this page is a visit to the box as well, and so is one
            // of a page that was open before the box was joined to the network.
            if (path is RemotePlayPage or PadForge.Services.RemotePlay.RemotePlayWeb.TalkPath) await TakeJoin();
            switch (path)
            {
                case "/ws" when req.IsWebSocketRequest:
                    if (!OwnOrigin(req))
                    {
                        await Text(res, 403, "text/plain", "This Origin is not the page's own.");
                        return;
                    }
                    TakeZone(req.QueryString["zone"]);
                    using (var seat = Sit(pass, req.QueryString["page"]))
                    {
                        if (seat != null) await Live(ctx, seat.Ends);
                        else await Text(res, 401, "text/plain", "The access code has changed.");
                    }
                    return;
                case "/":
                    await TakeJoin();
                    await TakeFirstLanguage(req);
                    res.Headers[BuildHeader] = PageWords.Build;
                    await SendFile(req, res, Path.Combine(_o.Web, "index.html"));
                    return;
                case "/api/layout":
                    WebLayouts.Serve(ctx);
                    return;
                case "/api/hits":
                    WebLayouts.ServeHits(ctx);
                    return;
                case "/words.js":
                    await Text(res, 200, "text/javascript", PageWords.Script());
                    return;
                case AccessCodePath when req.HttpMethod == "GET":
                    await SendAccessCode(req, res, pass.Code);
                    return;
                // The code leaves the address: the page stays open for hours,
                // and its address is one to pass on. A page does it and not a
                // redirect, since a browser that came by a link on another
                // site sends no Strict cookie along with that.
                case RemotePlayPage when req.QueryString["code"] != null && req.HttpMethod == "GET":
                    await Text(res, 200, "text/html", $"<!DOCTYPE html><title>PadForge</title><meta http-equiv=\"refresh\" content=\"0;url={BoxPlay.PageAddress(req)}\">");
                    return;
                // The page asks for the build it would get now, and needs
                // nothing else of it (shell/play-build.js).
                case RemotePlayPage when req.HttpMethod == "HEAD":
                    res.Headers[BuildHeader] = PageWords.Build;
                    res.Close();
                    return;
                // Several PCs could be meant, and the list of them is on the
                // page that Extras has for this.
                case RemotePlayPage when req.HttpMethod == "GET" && _play.NeedsList(req):
                    res.Redirect("/?extra=RemotePlay#/extras");
                    res.Close();
                    return;
            }
            if (BoxPlay.IsRoute(path))
            {
                if (req.IsWebSocketRequest && !OwnOrigin(req))
                {
                    await Text(res, 403, "text/plain", "This Origin is not the page's own.");
                    return;
                }
                using var seat = Sit(pass, null);
                if (seat != null) await _play.Serve(ctx, path, seat.Ends);
                else await Text(res, 401, "text/plain", "The access code has changed.");
                return;
            }
            if (path.StartsWith(TransferPath, StringComparison.Ordinal))
            {
                string token = path[TransferPath.Length..];
                if (token.Length == 0 && req.HttpMethod == "POST") await ReceiveTransfer(req, res);
                else if (token.Length > 0 && req.HttpMethod == "GET") await SendTransfer(res, token);
                else
                {
                    res.Headers["Allow"] = token.Length == 0 ? "POST" : "GET";
                    await Text(res, 405, "text/plain", "Method not allowed.");
                }
                return;
            }
            if (path.StartsWith(ThemePicturePath, StringComparison.Ordinal))
            {
                await SendThemePicture(req, res, path[ThemePicturePath.Length..]);
                return;
            }
            if (path.StartsWith(ShellPicturePath, StringComparison.Ordinal))
            {
                await SendShellPicture(req, res, path[ShellPicturePath.Length..]);
                return;
            }
            if (path.StartsWith(PicturePath, StringComparison.Ordinal))
            {
                await SendPicture(req, res, path[PicturePath.Length..]);
                return;
            }
            string file = Map(path);
            if (file == null) await Text(res, 404, "text/plain", "Not found.");
            else await SendFile(req, res, file);
        }
        catch (Exception e)
        {
            // Anybody on the network can ask for a path of 64 KB and leave
            // before the answer is out. The log is on the card, so nobody
            // writes to it that way without a sign-in, and no path is there
            // at its full length.
            if (signedIn || e is not HttpListenerException)
            {
                string asked = req.Url?.AbsolutePath ?? "";
                _log($"request {(asked.Length > 200 ? asked[..200] + "..." : asked)} failed: {e.Message}");
            }
            try { res.StatusCode = 500; res.Close(); } catch (Exception) { }
        }
    }

    /// <summary>Whether the page itself opens its socket: its Origin names
    /// the request's own Host, as PadForge asks it of a post to its web
    /// controller (OwnOrigin, WebAnswer.cs 577-582). A browser lets any page
    /// open a socket to any address, and it sends the cookie along when that
    /// page has this address with another port, since a cookie knows no
    /// port. The scheme is left open for a proxy that adds https. A program
    /// that is no browser sends no Origin, and its cookie alone lets it
    /// in.</summary>
    static bool OwnOrigin(HttpListenerRequest req)
    {
        string origin = req.Headers["Origin"];
        if (string.IsNullOrEmpty(origin)) return true;
        int at = origin.IndexOf("://", StringComparison.Ordinal);
        return at > 0 && origin.AsSpan(at + 3).Equals(req.UserHostName, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Where a page fetches a file the box handed it, once, by
    /// its token, and where it posts a file it hands the box
    /// (Transfers.cs).</summary>
    public const string TransferPath = "/transfer/";

    /// <summary>Where a page fetches a theme's picture for the gallery's
    /// tiles, by the key a tile's face names (ThemeGallery.cs).</summary>
    public const string ThemePicturePath = "/theme-picture/";

    /// <summary>Where a page fetches a controller shell's picture, by the key
    /// in the address a shell's look names (PageRoot.Shells.cs).</summary>
    public const string ShellPicturePath = "/shell-picture/";

    /// <summary>Where a page fetches a picture the box decoded or drew, by
    /// the key in the address a member gave it (PagePictures.cs).</summary>
    public const string PicturePath = "/picture/";

    /// <summary>A picture the box decoded or drew, as a PNG. Its key is its
    /// own and is never given to another, so the page keeps it.</summary>
    static Task SendPicture(HttpListenerRequest req, HttpListenerResponse res, string key) =>
        SendKeptPicture(req, res, () => PagePictures.PngOf(key) is byte[] png ? (png, "image/png") : (null, null));

    /// <summary>A theme's picture, as its file holds it. The key is made
    /// from the bytes, so one address always holds one picture, and the
    /// page keeps it.</summary>
    static Task SendThemePicture(HttpListenerRequest req, HttpListenerResponse res, string key) =>
        SendKeptPicture(req, res, () => ThemePictures.TryGet(key, out byte[] bytes, out string type) ? (bytes, type) : (null, null));

    /// <summary>A shell's picture, as its file holds it, under a key made
    /// from the bytes like a theme's.</summary>
    static Task SendShellPicture(HttpListenerRequest req, HttpListenerResponse res, string key) =>
        SendKeptPicture(req, res, () => OfferedShellPictures.TryGet(key, out byte[] bytes, out string type) ? (bytes, type) : (null, null));

    /// <summary>Answers a GET with a picture whose address always holds that
    /// picture, which the page may keep, or says it is not there.</summary>
    static async Task SendKeptPicture(HttpListenerRequest req, HttpListenerResponse res, Func<(byte[] Bytes, string Type)> find)
    {
        if (req.HttpMethod != "GET")
        {
            res.Headers["Allow"] = "GET";
            await Text(res, 405, "text/plain", "Method not allowed.");
            return;
        }
        var (bytes, type) = find();
        if (bytes == null)
        {
            await Text(res, 404, "text/plain", "Not found.");
            return;
        }
        res.StatusCode = 200;
        res.ContentType = type;
        res.Headers["X-Content-Type-Options"] = "nosniff";
        res.Headers["Cache-Control"] = "private, max-age=31536000, immutable";
        res.ContentLength64 = bytes.Length;
        await res.OutputStream.WriteAsync(bytes);
        res.Close();
    }

    /// <summary>The header of the page's own answer that names the program's
    /// build. A page whose socket closed asks for that answer before it opens
    /// another, and loads again when the build is not the one it came from
    /// (shell/shell.js, comesFromOther).</summary>
    public const string BuildHeader = "X-PadForge-Build";

    /// <summary>The header that names a posted file, percent-encoded. A form
    /// on another site cannot send it, and a script there would need a
    /// preflight, which carries no access cookie.</summary>
    public const string FileHeader = "X-PadForge-File";

    /// <summary>The header that marks a post as a paste: text the page read
    /// from its own computer's clipboard, which PadForge's paste of given
    /// text reads (PageRoot.Clipboard.cs). Another site cannot send it
    /// either.</summary>
    public const string PasteHeader = "X-PadForge-Paste";

    /// <summary>The header that marks a posted file as one for an open
    /// dialog of PadForge's that offers All Files, such as Controller
    /// Presets' Import from File (ManageProfilesDialog.xaml.cs 198-204,
    /// Strings.resx FileDialog_AllFilesFilter), so the box takes a file of
    /// any name, which the call then names by its token
    /// (PageRoot.ExtendedCard.cs). Add Theme sends it too, since a theme
    /// file is no kind a profile drop takes, and the box keeps the file
    /// under the theme extension (PageRoot.Settings.cs). Another site
    /// cannot send it either.</summary>
    public const string OpenHeader = "X-PadForge-Open";

    /// <summary>A file the page posts for an import, or a text for a paste:
    /// its body is the file or the text, and the answer is { "token" } for
    /// the call that reads it.</summary>
    async Task ReceiveTransfer(HttpListenerRequest req, HttpListenerResponse res)
    {
        bool paste = !string.IsNullOrEmpty(req.Headers[PasteHeader]);
        string header = req.Headers[FileHeader];
        if (!paste && string.IsNullOrEmpty(header))
        {
            await Text(res, 400, "text/plain", "The file has no name.");
            return;
        }
        bool open = !string.IsNullOrEmpty(req.Headers[OpenHeader]);
        string token;
        Transfers.Refusal why;
        try
        {
            (token, why) = paste
                ? await Transfers.ReceivePaste(req.InputStream, req.ContentLength64, _stop.Token)
                : await Transfers.Receive(Uri.UnescapeDataString(header),
                    open ? _ => true : PadForge.Views.ProfilesPage.IsImportableFile, req.InputStream, req.ContentLength64, _stop.Token);
        }
        catch (TimeoutException)
        {
            _log("a page's file stopped coming, and its connection was closed");
            // As for a join's body that came too late (Join).
            res.StatusCode = 408;
            res.Abort();
            return;
        }
        switch (why)
        {
            case Transfers.Refusal.None:
                await Text(res, 200, "application/json", JsonSerializer.Serialize(new { token }));
                break;
            case Transfers.Refusal.Type:
                await Text(res, 415, "text/plain", "The box imports no file of that kind.");
                break;
            case Transfers.Refusal.Size:
                await Text(res, 413, "text/plain", paste ? "The text is larger than the box takes." : "The file is larger than the box takes.");
                break;
            case Transfers.Refusal.Full:
                await Text(res, 507, "text/plain", "The box holds too many files not yet imported.");
                break;
            default:
                await Text(res, 400, "text/plain", "The box keeps no file of that name.");
                break;
        }
    }

    async Task SendTransfer(HttpListenerResponse res, string token)
    {
        if (!Transfers.Take(token, out string file, out string name))
        {
            await Text(res, 404, "text/plain", "Not found.");
            return;
        }
        try
        {
            var ascii = new StringBuilder(name.Length);
            foreach (char c in name) ascii.Append(c >= ' ' && c < (char)0x7F && c != '"' && c != '\\' ? c : '_');
            res.StatusCode = 200;
            res.ContentType = "application/octet-stream";
            res.Headers["Content-Disposition"] = $"attachment; filename=\"{ascii}\"; filename*=UTF-8''{Uri.EscapeDataString(name)}";
            res.Headers["X-Content-Type-Options"] = "nosniff";
            res.Headers["Cache-Control"] = "no-store";
            using (var fs = File.OpenRead(file))
            {
                res.ContentLength64 = fs.Length;
                await fs.CopyToAsync(res.OutputStream);
            }
            res.Close();
        }
        finally { Transfers.Remove(file); }
    }

    // The setup view

    /// <summary>The address of the setup helper's access point, ADDRESS in
    /// tools/box-install/setup_helper.py. A request that did not reach this
    /// address never asks the helper.</summary>
    static readonly IPAddress SetupAddress = IPAddress.Parse("10.42.0.1");

    /// <summary>The header the setup view's join carries. A form on another
    /// site cannot send it, and a script there would need a preflight, which
    /// the box does not answer, as with <see cref="FileHeader"/>.</summary>
    public const string SetupHeader = "X-PadForge-Setup";

    const int MaxJoinBody = 4096;
    const int JoinBodyMs = 10000;
    const int HelperTimeoutMs = 3000;
    const int MaxHelperAnswer = 256 * 1024;

    static bool IsSetupRoute(string path) =>
        path is "/setup" or "/setup/state" or "/setup/networks" or "/setup/join";

    /// <summary>True when the request reached the access point's address and
    /// the setup helper reports its access point up at that address. The
    /// address is the request's local end point, the address its connection
    /// reached (HttpListenerRequest.Managed.cs 332 and HttpConnection.cs
    /// 154-163 in dotnet/runtime at 9596acb), never its Host header, which
    /// the client writes. For a prefix of "*" the listener's socket is IPv4
    /// (HttpEndPointManager.cs 113-116, HttpEndPointListener.cs 63), so the
    /// address compares as it is. The Host must also name the box
    /// (<see cref="NamesThisBox"/>): the join hands over the code as the
    /// first visit does, and a page whose own name a DNS answer points at
    /// this address could otherwise send it. A helper that is missing,
    /// refuses or is slow counts as no access point.</summary>
    async Task<bool> OnSetupNetwork(HttpListenerRequest req)
    {
        var local = req.LocalEndPoint?.Address;
        if (local == null) return false;
        if (local.IsIPv4MappedToIPv6) local = local.MapToIPv4();
        if (!local.Equals(SetupAddress)) return false;
        if (!NamesThisBox(req.UserHostName)) return false;
        using var answer = await AskHelper(new { op = "state" });
        if (answer == null) return false;
        return Str(answer.RootElement, "state") == "hotspot"
            && IPAddress.TryParse(Str(answer.RootElement, "address"), out var ap) && ap.Equals(local);
    }

    /// <summary>A string member of a JSON object, or null.</summary>
    static string Str(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String
            ? v.GetString() : null;

    /// <summary>One request to the setup helper and its answer, each one line
    /// of JSON (setup_helper.py, serve). Null when the helper is not there,
    /// refuses the connection or does not answer within
    /// <see cref="HelperTimeoutMs"/>.</summary>
    async Task<JsonDocument> AskHelper(object request)
    {
        if (string.IsNullOrEmpty(_o.SetupSocket)) return null;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
        timeout.CancelAfter(HelperTimeoutMs);
        try
        {
            using var socket = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
            await socket.ConnectAsync(new UnixDomainSocketEndPoint(_o.SetupSocket), timeout.Token);
            await using var stream = new NetworkStream(socket, ownsSocket: false);
            byte[] line = [.. JsonSerializer.SerializeToUtf8Bytes(request), (byte)'\n'];
            await stream.WriteAsync(line, timeout.Token);
            using var answer = new MemoryStream();
            var buffer = new byte[4096];
            while (answer.Length <= MaxHelperAnswer)
            {
                int n = await stream.ReadAsync(buffer, timeout.Token);
                if (n == 0) break;
                answer.Write(buffer, 0, n);
                if (buffer[n - 1] == (byte)'\n') break;
            }
            return JsonDocument.Parse(answer.ToArray());
        }
        catch (Exception) { return null; }
    }

    /// <summary>Whether the setup helper's answer to a request has a member
    /// that says true.</summary>
    async Task<bool> HelperSays(string op, string member)
    {
        using var a = await AskHelper(new { op });
        return a != null && a.RootElement.ValueKind == JsonValueKind.Object
            && a.RootElement.TryGetProperty(member, out var v) && v.ValueKind == JsonValueKind.True;
    }

    /// <summary>The setup view's routes (Plan, items 3 and 4): the view
    /// itself, the helper's state and last scan, and the join.</summary>
    async Task Setup(HttpListenerRequest req, HttpListenerResponse res, string path)
    {
        string method = path == "/setup/join" ? "POST" : "GET";
        if (req.HttpMethod != method)
        {
            res.Headers["Allow"] = method;
            await Text(res, 405, "text/plain", "Method not allowed.");
            return;
        }
        switch (path)
        {
            case "/setup":
            {
                string view = Path.Combine(_o.Web, "setup.html");
                if (!File.Exists(view)) await Text(res, 404, "text/plain", "Not found.");
                else await Text(res, 200, "text/html",
                    PageLanguage.Fill(await File.ReadAllTextAsync(view), Language(req), PageLanguage.SetUpKeys), "no-cache");
                return;
            }
            case "/setup/state":
            {
                using var a = await AskHelper(new { op = "state" });
                if (a == null)
                {
                    await Text(res, 503, "text/plain", "The setup helper did not answer.");
                    return;
                }
                bool gives = HandsOver();
                res.Headers["X-Content-Type-Options"] = "nosniff";
                await Text(res, 200, "application/json", JsonSerializer.Serialize(new
                {
                    state = Str(a.RootElement, "state"),
                    error = Str(a.RootElement, "error"),
                    // Why the last join failed, and the network's name when
                    // that join came from the setup view, for a phone that
                    // comes back and loads the view anew.
                    reason = Str(a.RootElement, "reason"),
                    tried = Str(a.RootElement, "tried"),
                    // Whether the setup view hands the access code over, and
                    // the code itself when it does. Shown before the join, it
                    // can be written down before a phone closes the view.
                    // When it does not, the view names the address that shows
                    // the code after a join, or, when a join would not bring
                    // that about, says where the code is.
                    givesCode = gives,
                    code = gives ? Now.Code : null,
                    codeAfter = CodeAfter(req, a.RootElement),
                    address = PlainAddress,
                }));
                return;
            }
            case "/setup/networks":
            {
                using var a = await AskHelper(new { op = "networks" });
                if (a == null || a.RootElement.ValueKind != JsonValueKind.Object
                    || !a.RootElement.TryGetProperty("networks", out var list) || list.ValueKind != JsonValueKind.Array)
                {
                    await Text(res, 503, "text/plain", "The setup helper did not answer.");
                    return;
                }
                var networks = new List<object>();
                foreach (var n in list.EnumerateArray())
                {
                    int signal = n.ValueKind == JsonValueKind.Object && n.TryGetProperty("signal", out var s)
                        && s.ValueKind == JsonValueKind.Number && s.TryGetInt32(out int v) ? v : 0;
                    networks.Add(new { id = Str(n, "id"), ssid = Str(n, "ssid"), signal, security = Str(n, "security") });
                }
                await Text(res, 200, "application/json", JsonSerializer.Serialize(new { networks }));
                return;
            }
            default:
                await Join(req, res);
                return;
        }
    }

    /// <summary>A join from the setup view, { id, password }, passed to the
    /// helper, which answers before its access point closes, as wifi-connect
    /// answers its connect request (src/server.rs 182-203 at 8c0b37d). An
    /// accepted join's answer carries the address to open once the box is on
    /// the chosen network, and the access code while
    /// <see cref="HandsOver"/> says so. The password goes to the helper
    /// alone and into no log.</summary>
    async Task Join(HttpListenerRequest req, HttpListenerResponse res)
    {
        if (string.IsNullOrEmpty(req.Headers[SetupHeader]))
        {
            await Text(res, 400, "text/plain", "The join has no setup header.");
            return;
        }
        long length = req.ContentLength64;
        if (length < 0)
        {
            await Text(res, 411, "text/plain", "The join has no length.");
            return;
        }
        if (length > MaxJoinBody)
        {
            await Text(res, 413, "text/plain", "The join is larger than the box takes.");
            return;
        }
        var body = new byte[length];
        int read = await ReadBody(req.InputStream, body, JoinBodyMs);
        if (read < 0)
        {
            _log("setup: a join's body did not come within its time, and its connection was closed");
            // The listener writes the status line as it aborts
            // (HttpResponseStream.Managed.cs 56-90 and
            // HttpListenerResponse.Managed.cs 162-235 at 9596acb), and it
            // would say 200.
            res.StatusCode = 408;
            res.Abort();
            return;
        }
        string id = null, name = null, password = null;
        try
        {
            using var doc = JsonDocument.Parse(body.AsMemory(0, read));
            var root = doc.RootElement;
            if (root.ValueKind == JsonValueKind.Object)
            {
                id = Str(root, "id");
                // A network that hides its name is in no list, and comes by
                // the name that was typed.
                name = Str(root, "name");
                // An open network takes no password, so none given is an
                // empty one.
                password = !root.TryGetProperty("password", out var p) ? ""
                    : p.ValueKind == JsonValueKind.String ? p.GetString() : null;
            }
        }
        catch (JsonException) { }
        if (id == null && string.IsNullOrEmpty(name) || password == null)
        {
            await Text(res, 400, "text/plain", "The box cannot read this join.");
            return;
        }
        bool mark = HoldsKey(req, Now.Key);
        using var a = await AskHelper(id != null ? new { op = "join", id, password, mark } : new { op = "join", name, password, mark });
        if (a == null)
        {
            await Text(res, 503, "text/plain", "The setup helper did not answer.");
            return;
        }
        if (!(a.RootElement.ValueKind == JsonValueKind.Object && a.RootElement.TryGetProperty("accepted", out var accepted)
              && accepted.ValueKind == JsonValueKind.True))
        {
            string error = Str(a.RootElement, "error");
            _log("setup: the helper refused a join: " + (error ?? "no reason given"));
            await Text(res, 200, "application/json", JsonSerializer.Serialize(new { accepted = false, error }));
            return;
        }
        if (HandsOver())
        {
            _log("setup: the helper took a join, and its answer carried the access code");
            string code = Now.Code;
            await Text(res, 200, "application/json",
                JsonSerializer.Serialize(new { accepted = true, code, address = PlainAddress + "?code=" + code }));
            return;
        }
        bool after = CodeAfter(req, a.RootElement);
        _log("setup: the helper took a join, and its answer left out the access code, since the box is in use"
            + (after ? ". The page's address shows the code once the join has worked" : ""));
        await Text(res, 200, "application/json",
            JsonSerializer.Serialize(new { accepted = true, codeAfter = after, address = PlainAddress }));
    }

    /// <summary>The page's address without the code, by the box's .local
    /// name, since the box has no address on the new network before the join
    /// ends.</summary>
    string PlainAddress => $"http://{Environment.MachineName}.local:{_o.Port}/";

    /// <summary>True while the setup view hands the access code over: until
    /// the box is in use. Anybody in radio range can join the setup network,
    /// and a box in use opens it whenever its own network stays away, as when
    /// the router starts more slowly than the box. So a box in use gives its
    /// code on the network a join took it to, if at all
    /// (<see cref="CodeAfter"/>). It is in use once the code has opened the
    /// page, and also once a PC is paired: with a display at the box somebody
    /// can pair one and watch it without ever opening the page, and the
    /// display shows them the code when they ask (ScreenCode).</summary>
    bool HandsOver()
    {
        lock (_saved) if (_saved.CodeUsed) return false;
        if (!_host.DisplayHost.Paired.Any()) return true;
        MarkCodeUsed();
        return false;
    }

    /// <summary>True when a box in use shows the access code at its plain
    /// address after a join that works (<see cref="FirstVisit"/>): while it
    /// knows no network and has never had one, as the helper's answer says
    /// (saved and had_network), and to a browser that is in. A box can be used
    /// on its setup network alone. Anybody near can join that one, and could
    /// have the box join a network of their own. The helper leaves its mark
    /// after such a join alone (_note_join in setup_helper.py). An answer
    /// without one of the two, which a helper from before it gives, counts as a
    /// network.</summary>
    bool CodeAfter(HttpListenerRequest req, JsonElement answer) =>
        !HandsOver() && HoldsKey(req, Now.Key) && Denies(answer, "had_network") && Denies(answer, "saved");

    static bool Denies(JsonElement answer, string name) =>
        answer.ValueKind == JsonValueKind.Object && answer.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.False;

    /// <summary>The setup helper's mark of a join that a browser that is in
    /// made and that worked on a box that knew no network, while no browser has
    /// opened the page after it, or null (joined in setup_helper.py's answer to
    /// state). The helper keeps it in a file, so a start of the program or a
    /// power cut between the join and the visit does not lose it. A helper that
    /// does not answer counts as no mark.</summary>
    async Task<string> NewJoin()
    {
        using var a = await AskHelper(new { op = "state" });
        string mark = a == null ? null : Str(a.RootElement, "joined");
        lock (_saved) return mark == _saved.Joined ? null : mark;
    }

    /// <summary>Records, as a browser that is in opens the page, the mark of
    /// the last join, so that the plain address asks for the code again
    /// (<see cref="FirstVisit"/>). When the state file cannot be written, that
    /// holds until the program stops.</summary>
    async Task TakeJoin()
    {
        string mark = await NewJoin();
        if (mark == null) return;
        lock (_saved)
        {
            _saved.Joined = mark;
            try { Save(_o.StateFile, _saved); }
            catch (Exception e) { _log("could not record the visit after a join: " + e.Message); }
        }
    }

    /// <summary>Reads a request's body into <paramref name="body"/> and
    /// returns its length, or -1 when it has not all come within
    /// <paramref name="ms"/>. The listener's timer covers a request's headers
    /// alone (HttpConnection.cs 182-201 in dotnet/runtime at 9596acb), and
    /// its request stream does not override ReadAsync, so a token cannot
    /// stop a read that waits: the caller aborts the response instead, which
    /// closes the connection (HttpConnection.cs 504-545) and ends the
    /// read.</summary>
    async Task<int> ReadBody(Stream stream, byte[] body, int ms)
    {
        int read = 0;
        // Time alone ends the wait. At a stop the listener closes the
        // connection (HttpConnection.cs 308-317 and HttpListener.Managed.cs
        // 228-236 at 9596acb), the read fails, and the request is logged as
        // failed, not as late.
        var deadline = Task.Delay(ms);
        while (read < body.Length)
        {
            var next = stream.ReadAsync(body, read, body.Length - read);
            if (await Task.WhenAny(next, deadline) != next)
            {
                _ = next.ContinueWith(r => _ = r.Exception, TaskContinuationOptions.OnlyOnFaulted);
                return -1;
            }
            int n = await next;
            if (n == 0) break;
            read += n;
        }
        return read;
    }

    /// <summary>The language of a page that opens without the code
    /// (PageLanguage.cs).</summary>
    LanguageInfo Language(HttpListenerRequest req) =>
        PageLanguage.Of(_host.PickedLanguage, req.Headers["Accept-Language"]);

    /// <summary>A refusal: one line of the box's words, which PadForge gives
    /// a refused visitor of its plain address in English alone (RefusePlain,
    /// WebControllerServer.cs 1172-1205). The ending .local reads left to
    /// right with its dot in front in every language. With
    /// <paramref name="address"/> a visitor who has the code but opened the
    /// bare address can type it: a plain form sends it there as the full
    /// address carries it, so the field needs no script. The field and the
    /// buttons have the look of the setup view's (web/setup.html).</summary>
    static string Refusal(LanguageInfo language, string key, string address = null) => $"""
        <!DOCTYPE html><html lang="{language.Tag}" dir="{PageLanguage.Direction(language)}"><head><meta charset="utf-8"><title>PadForge Embedded</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <link rel="icon" href="data:,">{(address != null ? CodeFieldStyle : "")}</head>
        <body style="background:#0a0e15;color:#eef2f7;font-family:system-ui,sans-serif;padding:40px">
        <p>{WebUtility.HtmlEncode(PageLanguage.Word(key, language)).Replace(".local", "<bdi dir=\"ltr\">.local</bdi>", StringComparison.Ordinal)}</p>{(address != null ? CodeField(language, address) + AtBoxButton(language) : "")}</body></html>
        """;

    // A form that is sent by GET drops the query of its own address, so what
    // stands there goes along in a field of its own.
    static string CodeField(LanguageInfo language, string address) => $"""

        <form action="{address.Split('?')[0]}" method="get">{(address.Split("?pc=") is [_, var pc] ? $"<input type=\"hidden\" name=\"pc\" value=\"{pc}\">" : "")}
        <label for="code">{WebUtility.HtmlEncode(PageLanguage.Word("Dashboard_WebAccessCode", language))}</label>
        <div><input id="code" name="code" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" required dir="ltr">
        <button type="submit">{WebUtility.HtmlEncode(PageLanguage.Word("Box_FirstVisit_Open", language))}</button></div>
        </form>
        """;

    /// <summary>The button for somebody who stands at the box (AtBox.cs), and
    /// the lines its script shows, each while the ask is in that state. Under
    /// the line on what to press the script puts the keys, from left to right in
    /// every language, since that is the order of the presses. All of it is
    /// hidden until the script comes, so the page has no button that does
    /// nothing where scripts are off.</summary>
    static string AtBoxButton(LanguageInfo language) => $"""

        <div id="at-box" hidden>
        <button type="button">{WebUtility.HtmlEncode(PageLanguage.Word("Box_Screen_ShowCode", language))}</button>
        <div role="status">{string.Concat(s_atBoxLines.Select(l => $"<p data-state=\"{l.State}\" hidden>{WebUtility.HtmlEncode(PageLanguage.Word(l.Key, language))}</p>"))}<ol data-state="press" dir="ltr" hidden></ol></div>
        </div>
        <script src="{AtBoxScript}"></script>
        """;

    static readonly (string State, string Key)[] s_atBoxLines =
    [
        ("press", "Box_AtBox_Press"), ("others", "Box_SetUp_Busy"), ("engine", "Box_Screen_First_EngineStopped"),
        ("over display engine", "Box_SetUp_CodeElsewhere"), ("lost", "Box_SetUp_NoAnswer"),
    ];

    // The field's text is 16 px, the size at which Safari on a phone does
    // not zoom in on a field that takes the focus.
    const string CodeFieldStyle = """

        <style>
        label { display: block; margin-bottom: 4px; color: #a9b4c4; font-size: 12px; line-height: 16px }
        form > div { display: flex; flex-wrap: wrap; gap: 8px; max-width: 400px }
        input, button { box-sizing: border-box; min-height: 36px; border: 1px solid #2a3546; border-radius: 6px; font-family: inherit }
        input { flex: 1 1 160px; min-width: 0; padding: 0 10px; background: #0d131d; color: #eef2f7; font-size: 16px }
        input:hover { border-color: #8693a6; background: #101724 }
        input:focus { border-color: #7cc7ea; outline: none; background: #0d131d }
        button { padding: 0 14px; border-color: transparent; background: #ff6b2c; color: #160a03; font-size: 14px; cursor: pointer }
        button:hover { background: #ff8a57 }
        button:active { background: #c43d0c; color: #fff }
        button:focus-visible { outline: 1.5px solid #7cc7ea; outline-offset: 0.5px }
        #at-box { max-width: 560px; margin-top: 24px }
        #at-box button { border-color: #2a3546; background: #18202e; color: #eef2f7 }
        #at-box button:hover { background: #212c3d }
        #at-box button:active { background: #141b27; color: #a9b4c4 }
        #at-box button:disabled { border-color: #1e2734; background: #111722; color: rgba(255, 255, 255, 0.365); cursor: default }
        ol { display: flex; flex-wrap: wrap; gap: 6px; width: fit-content; margin: 0; padding: 0; list-style: none }
        ol[hidden] { display: none }
        li { box-sizing: border-box; min-width: 36px; padding: 6px 10px; border: 1px solid #2a3546; border-radius: 6px; background: #18202e; text-align: center }
        li.done { border-color: transparent; background: #ff6b2c; color: #160a03 }
        </style>
        """;

    // The first visit

    /// <summary>The first visit, for a box set up through Raspberry Pi Imager
    /// or by a cable, which never opens the setup network, and for a phone
    /// whose setup view closed with the code on it. Until the box is in use
    /// (HandsOver), a GET of / without the code answers
    /// with the first-visit view, and a GET of /first-visit with the code
    /// and the address that carries it, as the setup view's join answers. A
    /// join that worked opens the window again on a box in use that knew no
    /// network and had never had one, when a browser that is in made it
    /// (<see cref="NewJoin"/>). Any other box keeps the code to itself: after a
    /// power cut it may open the setup network before its router is back, and
    /// anybody near could have it join a network of their own.
    /// Settings and the box's own display have the code. Serving these views
    /// leaves the window open. A browser that is in closes it (Admitted,
    /// TakeJoin), as Home Assistant's onboarding closes when its owner
    /// exists (UserOnboardingView, homeassistant/components/onboarding/
    /// views.py 176-247 at 21a8468) and Jellyfin's setup policy when its
    /// wizard is completed (FirstTimeSetupHandler.cs 28-31 at 645b813),
    /// so a reload, a prefetch or a link checker cannot use up the
    /// hand-over. Neither answer counts as a failed try. Both answer only
    /// a request whose Host names the box (<see cref="NamesThisBox"/>),
    /// and any other is told which address opens the page. The view is in
    /// the browser's language (PageLanguage.cs). The address names the
    /// box by the IPv4 address the visit reached. PadForge's web
    /// controller also names its PC by an IP address, the one its
    /// outbound route uses (GetLocalIpAddress, WebControllerServer.cs
    /// 2654-2666 at ac1b8cc8a), and a .local name can belong to another
    /// box with the same name. The join still gives that name, since it
    /// answers before the box has an address on the new network. For the
    /// same reason the first visit declines on the setup network's
    /// address (<see cref="SetupAddress"/>): an address given there ends
    /// when the access point closes, and opening the page there would use
    /// the code before the join could hand it over (Join).</summary>
    async Task<bool> FirstVisit(HttpListenerRequest req, HttpListenerResponse res, string path, long? tried)
    {
        if (path is not ("/" or "/first-visit") || req.HttpMethod != "GET") return false;
        var local = req.LocalEndPoint?.Address;
        if (local == null) return false;
        if (local.IsIPv4MappedToIPv6) local = local.MapToIPv4();
        if (local.Equals(SetupAddress)) return false;
        string view = Path.Combine(_o.Web, "first-visit.html");
        if (!File.Exists(view)) return false;
        if (!HandsOver() && await NewJoin() == null) return false;
        if (!NamesThisBox(req.UserHostName))
        {
            await Text(res, 403, "text/html", Refusal(Language(req), "Box_WrongAddress"));
            return true;
        }
        // Before the answer, which fails when the browser has hung up.
        if (tried is long at) TakeBack(at);
        if (path == "/")
        {
            await Text(res, 200, "text/html",
                PageLanguage.Fill(await File.ReadAllTextAsync(view), Language(req), "Box_FirstVisit_"));
            return true;
        }
        await SendAccessCode(req, res, Now.Code);
        return true;
    }

    /// <summary>Where the page reads the access code and the address that
    /// carries it, for Settings' Access Code row, so that a browser that is
    /// in can let another device in, and where it asks for a new code by a
    /// POST (NewCode).</summary>
    public const string AccessCodePath = "/api/access-code";

    /// <summary>The header of a page that asks for a new code. It holds the
    /// name the page made for itself, which its socket's address carries
    /// too, so that this socket stays open. Another site cannot send it, as
    /// with <see cref="FileHeader"/>.</summary>
    public const string PageHeader = "X-PadForge-Page";

    /// <summary>New Code, as PadForge has it for its web controller's plain
    /// address (SetPlainAccessCode): another access code, and another key for
    /// the cookie, so that no browser is in any more but the one that asks,
    /// whose answer carries the new cookie. The sockets of the others end, and
    /// their pages ask for the code (shell/shell.js, reconnect). A page whose
    /// answer was lost on the way asks again with the cookie it still has and
    /// gets the new one, since nobody would know the code otherwise.</summary>
    async Task NewCode(HttpListenerRequest req, HttpListenerResponse res)
    {
        string page = req.Headers[PageHeader];
        if (string.IsNullOrEmpty(page) || !OwnOrigin(req))
        {
            await Text(res, 403, "text/plain", "This is not the page's own request.");
            return;
        }
        Pass pass;
        Seat[] others = null;
        try
        {
            // The code changes and the sweep reads the sockets under one lock,
            // which a new socket registers under too (Sit).
            lock (_saved)
            {
                pass = Now;
                if (HoldsKey(req, pass.Key))
                {
                    _renewed = (pass.Key, page);
                    pass = Renew(pass);
                    others = _seats.Where(s => s.Page != page).ToArray();
                }
                else if (page != _renewed.Page || !HoldsKey(req, _renewed.Key)) pass = default;
            }
        }
        catch (Exception e)
        {
            _log("could not save a new access code, so the old one stays: " + e.Message);
            await Text(res, 500, "text/plain", e.Message);
            return;
        }
        if (pass.Key == null)
        {
            await Text(res, 401, "text/plain", "The access code has changed.");
            return;
        }
        if (others != null)
        {
            foreach (var seat in others) seat.End();
            _log($"a page asked for a new access code. Sockets of other pages closed: {others.Length}");
        }
        SetCookie(res, pass);
        await Text(res, 200, "text/plain", "");
    }

    /// <summary>Another code and another key, in the state file and in force.
    /// When the file cannot be written, the old ones stay, and nobody is
    /// signed out.</summary>
    Pass Renew(Pass old)
    {
        string code;
        do code = MakeCode();
        while (code == old.Code);
        (_saved.Code, _saved.Key) = (code, NewKey());
        try { Save(_o.StateFile, _saved); }
        catch (Exception)
        {
            (_saved.Code, _saved.Key) = (old.Code, old.Key);
            // The fault may have come after the file was in its place.
            try { Save(_o.StateFile, _saved); }
            catch (Exception) { }
            throw;
        }
        return Now;
    }

    /// <summary>Keeps a socket of a browser that is in until the socket
    /// closes. Null when a new code has come since its request was let in,
    /// since the sweep did not see it (NewCode).</summary>
    Seat Sit(Pass pass, string page)
    {
        var seat = new Seat(this, page);
        lock (_saved)
        {
            if (pass.Key == _saved.Key)
            {
                _seats.Add(seat);
                return seat;
            }
        }
        seat.Dispose();
        return null;
    }

    /// <summary>The access code and the page's address with the code. With them
    /// goes the line under New Code, in the language of the page's other
    /// words.</summary>
    async Task SendAccessCode(HttpListenerRequest req, HttpListenerResponse res, string code)
    {
        res.Headers["X-Content-Type-Options"] = "nosniff";
        await Text(res, 200, "application/json",
            JsonSerializer.Serialize(new { code, address = AddressWith(req, code), hint = PlatformWords.BoxWord("Box_NewCode_Hint", PageWords.Culture) }));
    }

    /// <summary>The page's address with the code. It names the box by the IPv4
    /// address the request reached (<see cref="FirstVisit"/>), or by its .local
    /// name on the setup network, whose address ends with the access point, as
    /// the join's answer does (<see cref="Join"/>).</summary>
    string AddressWith(HttpListenerRequest req, string code)
    {
        var local = req.LocalEndPoint?.Address;
        if (local is { IsIPv4MappedToIPv6: true }) local = local.MapToIPv4();
        string host = local is { AddressFamily: AddressFamily.InterNetwork } && !local.Equals(SetupAddress)
            ? local.ToString() : Environment.MachineName + ".local";
        return $"http://{host}:{_o.Port}/?code={code}";
    }

    // The way in for somebody who stands at the box

    /// <summary>Where a page asks for the access code for somebody who stands
    /// at the box: by a POST when they press its button, and by a GET twice a
    /// second while they press its keys on a controller
    /// (web/at-box.js).</summary>
    public const string AtBoxPath = "/at-box";

    /// <summary>The script of that button, which both pages that have it load
    /// without the code.</summary>
    const string AtBoxScript = "/at-box.js";

    /// <summary>The header of both requests. It holds the name the browser made
    /// up for itself, 32 hex digits, by which its tabs are one and any other
    /// browser is another. A site elsewhere cannot send it, as with
    /// <see cref="FileHeader"/>. A cookie would be no place for the name: it
    /// knows no port, so a page of another program at the same address could
    /// put a name there that a stranger knows too, and the stranger would get
    /// the code as well. The address a request comes from tells nothing here,
    /// since a router can give every device behind it the same one.</summary>
    public const string AtBoxHeader = "X-PadForge-AtBox";

    /// <summary>PadForge's words for the keys of a row, in the order of
    /// <see cref="AtBoxKey"/>.</summary>
    static readonly string[] s_atBoxKeys = ["Btn_View", "POV_Up", "POV_Right", "POV_Down", "POV_Left", "Btn_Menu"];

    /// <summary>The access code for whoever presses a browser's keys on a
    /// controller that is plugged into the box (AtBox.cs). Each answer says how
    /// the ask stands, which keys are this browser's, what they are called in its
    /// language, and how many of them were pressed. The one after the last key
    /// has the code of that moment and the address that carries it, as the first
    /// visit's has. Anybody in the network can ask, so no request leaves a line
    /// in the log.</summary>
    async Task AskAtBox(HttpListenerRequest req, HttpListenerResponse res)
    {
        bool asks = req.HttpMethod == "POST";
        if (!asks && req.HttpMethod != "GET")
        {
            res.Headers["Allow"] = "GET, POST";
            await Text(res, 405, "text/plain", "Method not allowed.");
            return;
        }
        string name = req.Headers[AtBoxHeader];
        if (!IsBrowserName(name) || !OwnOrigin(req) || !NamesThisBox(req.UserHostName))
        {
            await Text(res, 403, "text/plain", "This is not the page's own request.");
            return;
        }
        var (says, keys, done) = asks ? _atBox.Ask(name, req.RemoteEndPoint?.Address.ToString()) : _atBox.Wait(name);
        var language = Language(req);
        Pass pass = Now;
        string code = says == AtBoxSays.Code ? pass.Code : null;
        // The browser is in with this answer. Somebody else on the network can
        // use up the tries at the code, and MayTry then refuses the right one
        // as well.
        if (code != null) SetCookie(res, pass);
        await Text(res, 200, "application/json", JsonSerializer.Serialize(new
        {
            state = says.ToString().ToLowerInvariant(),
            keys = keys?.Select(k => k.ToString().ToLowerInvariant()),
            words = keys?.Select(k => PageLanguage.Word(s_atBoxKeys[(int)k], language)),
            done, code, address = code == null ? null : AddressWith(req, code),
        }));
    }

    /// <summary>True when a request's Host header, its port left out, is
    /// an IPv4 address in four parts, the box's own name, a name under
    /// .local, or localhost or a name under it. The listener answers any
    /// Host for a prefix of "*" (SearchListener, HttpEndPointListener.cs
    /// 175-229 in dotnet/runtime at 9596acb), so without this check a page
    /// whose own name a DNS answer points at the box could read the code.
    /// Its browser sends that name, which is none of these: a public DNS
    /// answer cannot give a .local name, which the browser asks for over
    /// multicast DNS on the home network, and no outside page is named
    /// localhost. Syncthing checks the Host the same way for a GUI that
    /// listens on localhost, and takes the same localhost names
    /// (localhostMiddleware and addressIsLocalhost, lib/api/api.go
    /// 394-397, 624-633 and 1835-1856 at f685b98). A bracketed IPv6
    /// address never reaches this check: the listener cuts the Host at
    /// its first colon and answers 400 to the rest (FinishInitialization,
    /// HttpListenerRequest.Managed.cs 141-175, and HttpConnection.cs
    /// 294-298).</summary>
    static bool NamesThisBox(string host)
    {
        if (string.IsNullOrEmpty(host)) return false;
        int colon = host.IndexOf(':');
        string name = colon >= 0 ? host[..colon] : host;
        if (name.EndsWith('.')) name = name[..^1];
        string[] parts = name.Split('.');
        if (parts.Length == 4 && parts.All(p => p.Length is > 0 and <= 3 && p.All(char.IsAsciiDigit)))
            return IPAddress.TryParse(name, out _);
        return name.Equals(Environment.MachineName, StringComparison.OrdinalIgnoreCase)
            || name.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".localhost", StringComparison.OrdinalIgnoreCase)
            || (name.Length > 6 && name.EndsWith(".local", StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>True when a request may have the page: it gives the access
    /// code, or, with none given (<see cref="GivenCode"/>), its cookie holds
    /// the key. The code is traded for the cookie, which the page's other
    /// requests carry, and each visit to / sets the cookie again, so a
    /// browser in use stays in.</summary>
    bool Admitted(HttpListenerRequest req, HttpListenerResponse res, string path, string given, Pass pass)
    {
        if (given == null ? !HoldsKey(req, pass.Key) : !Same(given, pass.Code)) return false;
        if (given != null || path == "/") SetCookie(res, pass);
        MarkCodeUsed();
        return true;
    }

    static void SetCookie(HttpListenerResponse res, Pass pass) =>
        res.Headers.Add("Set-Cookie", $"{Cookie}={pass.Key}; Path=/; Max-Age={CookieSeconds}; HttpOnly; SameSite=Strict");

    /// <summary>The access code a request gives, or null when it gives none
    /// or its cookie holds the key. The code stands in the address, with
    /// any spaces a person typed around it left out.</summary>
    static string GivenCode(HttpListenerRequest req, Pass pass)
    {
        if (HoldsKey(req, pass.Key)) return null;
        string given = req.QueryString["code"]?.Trim();
        return string.IsNullOrEmpty(given) ? null : given;
    }

    static bool HoldsKey(HttpListenerRequest req, string key) => CookieValues(req).Any(v => Same(v, key));

    /// <summary>The values of the page's cookie in a request's Cookie
    /// header, read by hand as PadForge reads its web controller's
    /// (WebControllerAccess.ReadCookie). The listener's own collection
    /// compares each cookie with every one before it, so one request whose
    /// header is full of them would keep a processor busy for most of a
    /// second before any code is asked for.</summary>
    static IEnumerable<string> CookieValues(HttpListenerRequest req)
    {
        foreach (string part in (req.Headers["Cookie"] ?? "").Split(';'))
        {
            int eq = part.IndexOf('=');
            if (eq > 0 && part.AsSpan(0, eq).Trim().SequenceEqual(Cookie)) yield return part[(eq + 1)..].Trim();
        }
    }

    /// <summary>A box that got a code of six digits keeps it until New Code,
    /// since its browsers would be signed out and nobody told the new
    /// one.</summary>
    static bool IsCode(string s) => s is { Length: 6 or 8 } && s.All(char.IsAsciiDigit);
    static bool IsKey(string s) => s is { Length: 64 } && s.All(char.IsAsciiHexDigitLower);
    static bool IsBrowserName(string s) => s is { Length: 32 } && s.All(char.IsAsciiHexDigitLower);
    static string NewKey() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));

    /// <summary>A new access code. Twenty wrong tries a minute (MayTry) are
    /// 28,800 a day. They go through all codes of six digits in five weeks
    /// and through all of eight in nine years.</summary>
    static string MakeCode() => RandomNumberGenerator.GetInt32(0, 100_000_000).ToString("D8", CultureInfo.InvariantCulture);

    /// <summary>Records once, in the state file, that the box is in use, so
    /// that the setup view stops handing the code over (HandsOver). The page
    /// server is the state file's only writer.</summary>
    void MarkCodeUsed()
    {
        lock (_saved)
        {
            if (_saved.CodeUsed) return;
            _saved.CodeUsed = true;
            try { Save(_o.StateFile, _saved); }
            catch (Exception e) { _log("could not record that the box is in use: " + e.Message); }
        }
    }

    /// <summary>Takes the display language of the first browser that opens
    /// the page, once. PadForge with no language picked follows Windows'
    /// display language (App.xaml.cs 275-281), and the box follows this one,
    /// now and at each start (RecordedLanguage). A browser that asks for no
    /// language of PadForge's table records English, and a request without
    /// the header, as a script sends one, records nothing. It comes back
    /// once the interface is in the language, so the page's words that load
    /// next are too (PageWords.cs).</summary>
    async Task TakeFirstLanguage(HttpListenerRequest req)
    {
        string header = req.Headers["Accept-Language"];
        if (req.HttpMethod != "GET" || string.IsNullOrWhiteSpace(header) || !string.IsNullOrEmpty(_host.PickedLanguage)) return;
        LanguageInfo language;
        lock (_saved)
        {
            if (_saved.Language != null) return;
            language = PageLanguage.Of(null, header);
            _saved.Language = language.Tag;
            try { Save(_o.StateFile, _saved); }
            catch (Exception e) { _log("could not record the first browser's language: " + e.Message); }
        }
        _log("the first browser reads " + language.Tag + ", which the interface follows while no language is picked");
        await _host.TakeDisplayLanguage(language.Culture);
    }

    /// <summary>Takes the time zone of a browser that opens the page
    /// (web/shell/shell.js) and records it, so the next start has it too
    /// (BoxZone.cs). A name the system does not know changes
    /// nothing.</summary>
    void TakeZone(string zone)
    {
        lock (_saved)
        {
            if (_saved.Zone == zone || !BoxZone.Take(zone)) return;
            _saved.Zone = zone;
            try { Save(_o.StateFile, _saved); }
            catch (Exception e) { _log("could not record the time zone: " + e.Message); }
        }
        _log("the clock follows the time zone of the browser that opened the page");
    }

    /// <summary>The culture of the language the state file records, or null
    /// when it records none, for the box's start
    /// (BoxCore.DisplayLanguage).</summary>
    public static CultureInfo RecordedLanguage(string path)
    {
        if (!File.Exists(path)) return null;
        try { return LanguageCatalog.Find(JsonSerializer.Deserialize<Saved>(File.ReadAllText(path))?.Language)?.Culture; }
        catch (Exception) { return null; }
    }

    static bool Same(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));

    /// <summary>Whether a code may be tried now: not after twenty wrong ones
    /// within a minute. A wrong one counts here, before its answer. The
    /// answer can wait for the setup helper (<see cref="FirstVisit"/>), and
    /// tries that all came meanwhile would have been let through. Its time
    /// comes back with the answer, for <see cref="TakeBack"/>.</summary>
    bool MayTry(bool wrong, out long? counted)
    {
        counted = null;
        lock (_failures)
        {
            long now = _clock.ElapsedMilliseconds;
            _failures.RemoveAll(t => now - t > 60000);
            if (_failures.Count >= 20) return false;
            if (!wrong) return true;
            _failures.Add(now);
            counted = now;
            return true;
        }
    }

    /// <summary>Counts a wrong code no more, since the first visit answers
    /// its request.</summary>
    void TakeBack(long at)
    {
        lock (_failures) _failures.Remove(at);
    }

    /// <summary>A request path as a file under the page's folder, the art
    /// folder (/img/) or the model folder (/models/), or null for a path
    /// outside them or of a kind the box does not serve.</summary>
    string Map(string path)
    {
        string root, rel;
        if (path.StartsWith("/img/", StringComparison.Ordinal)) { root = Path.Combine(_o.Assets, "img"); rel = path[5..]; }
        else if (path.StartsWith("/models/", StringComparison.Ordinal)) { root = Path.Combine(_o.Assets, "models"); rel = path[8..]; }
        else { root = _o.Web; rel = path.TrimStart('/'); }
        if (rel.Length == 0 || rel.Contains('\\') || rel.Contains("..", StringComparison.Ordinal)) return null;
        string full = Path.GetFullPath(Path.Combine(root, Uri.UnescapeDataString(rel)));
        string top = Path.GetFullPath(root) + Path.DirectorySeparatorChar;
        if (!full.StartsWith(top, StringComparison.Ordinal) || !File.Exists(full)) return null;
        return ContentType(full) == null ? null : full;
    }

    static string ContentType(string file) => Path.GetExtension(file).ToLowerInvariant() switch
    {
        ".html" => "text/html; charset=utf-8",
        ".js" => "text/javascript; charset=utf-8",
        ".css" => "text/css; charset=utf-8",
        ".png" => "image/png",
        ".jpg" => "image/jpeg",
        ".svg" => "image/svg+xml",
        ".bin" => "application/octet-stream",
        ".json" => "application/json; charset=utf-8",
        ".txt" => "text/plain; charset=utf-8",
        ".ttf" => "font/ttf",
        _ => null,
    };

    static async Task Text(HttpListenerResponse res, int status, string type, string body, string cache = "no-store")
    {
        byte[] bytes = Encoding.UTF8.GetBytes(body);
        res.StatusCode = status;
        res.ContentType = type + "; charset=utf-8";
        res.Headers["Cache-Control"] = cache;
        res.ContentLength64 = bytes.Length;
        await res.OutputStream.WriteAsync(bytes);
        res.Close();
    }

    /// <summary>What marks each file of the page that was sent, by its path:
    /// a hash of its bytes, with the length and the time it was taken
    /// at.</summary>
    static readonly ConcurrentDictionary<string, (long Length, DateTime Written, string Mark)> s_marks = new();

    static async Task<string> MarkOf(string path)
    {
        var file = new FileInfo(path);
        if (s_marks.TryGetValue(path, out var known) && known.Length == file.Length && known.Written == file.LastWriteTimeUtc) return known.Mark;
        await using var fs = file.OpenRead();
        string mark = '"' + Convert.ToHexString(await SHA256.HashDataAsync(fs), 0, 12) + '"';
        s_marks[path] = (file.Length, file.LastWriteTimeUtc, mark);
        return mark;
    }

    /// <summary>Sends a file of the page, or tells a browser that has it that
    /// it is still the same. The page's scripts are several megabytes, which a
    /// slow Wi-Fi would carry at every load.</summary>
    static async Task SendFile(HttpListenerRequest req, HttpListenerResponse res, string path)
    {
        string type = ContentType(path);
        if (type == null || !File.Exists(path))
        {
            await Text(res, 404, "text/plain", "Not found.");
            return;
        }
        res.StatusCode = 200;
        res.ContentType = type;
        // The art and the models change only with a new build, the page's
        // own files with every one.
        res.Headers["Cache-Control"] = type.StartsWith("image/", StringComparison.Ordinal) || type == "application/octet-stream"
            ? "private, max-age=3600" : "no-cache";
        string mark = await MarkOf(path);
        res.Headers["ETag"] = mark;
        if (req.Headers["If-None-Match"] is { } has && has.Contains(mark, StringComparison.Ordinal))
        {
            res.StatusCode = 304;
            res.Close();
            return;
        }
        await using var fs = File.OpenRead(path);
        res.ContentLength64 = fs.Length;
        await fs.CopyToAsync(res.OutputStream);
        res.Close();
    }

    /// <summary>One page's socket: the model's messages (Channel.cs).
    ///
    /// The receive loop puts each message back together from its frames, up
    /// to <see cref="MaxPageMessage"/>, and hands it whole to the model,
    /// which applies it on its own thread. A longer message is dropped whole
    /// and the loop reads on. The send loop is the socket's only sender,
    /// since a .NET WebSocket takes one send at a time: it sends the model's
    /// messages in the order the model queued them (Outbox), as soon as they
    /// come. An empty message of the page's gets an empty one back the same
    /// way, by which the page knows that the box is still there
    /// (web/shell/shell.js, speak). A page whose queue fills is cut off and
    /// reconnects. A page whose model connection failed gets what was queued
    /// before the failure, then a close with 1011. A page that a new code signs out is cut off
    /// (<paramref name="signedOut"/>).</summary>
    async Task Live(HttpListenerContext ctx, CancellationToken signedOut)
    {
        var wsc = await ctx.AcceptWebSocketAsync(subProtocol: null);
        using var ws = wsc.WebSocket;
        using var done = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token, signedOut);
        var outbox = new Outbox();
        using var session = _host.Open(outbox.Post);
        var closeStatus = WebSocketCloseStatus.NormalClosure;
        string closeWhy = null;
        _ = Task.Run(async () =>
        {
            var buffer = new byte[4096];
            using var message = new MemoryStream();
            // A message over the cap stops being copied, is dropped whole at
            // its last frame, and the loop reads on, as PadForge's controller
            // socket does (WebControllerServer.cs 1854-1883).
            bool overflowed = false;
            long length = 0;
            try
            {
                while (ws.State == WebSocketState.Open)
                {
                    var r = await ws.ReceiveAsync(buffer, done.Token);
                    if (r.MessageType == WebSocketMessageType.Close) break;
                    length += r.Count;
                    if (!overflowed)
                    {
                        if (message.Length + r.Count > MaxPageMessage) overflowed = true;
                        else message.Write(buffer, 0, r.Count);
                    }
                    if (!r.EndOfMessage) continue;
                    if (overflowed)
                        _log($"a page sent a message of {length.ToString("N0", CultureInfo.InvariantCulture)} bytes, "
                            + $"over the {MaxPageMessage.ToString("N0", CultureInfo.InvariantCulture)} the box reads. It was dropped");
                    else if (r.MessageType == WebSocketMessageType.Text)
                        session.Receive(Encoding.UTF8.GetString(message.GetBuffer(), 0, (int)message.Length));
                    else if (length == 0) outbox.Post("");
                    message.SetLength(0);
                    length = 0;
                    overflowed = false;
                }
            }
            catch (Exception) { }
            try { done.Cancel(); } catch (ObjectDisposedException) { }
        });
        _ = CutStalled(ws, outbox, done);
        try
        {
            try
            {
                while (!done.IsCancellationRequested && ws.State == WebSocketState.Open)
                {
                    // Read before the queue is emptied: the model posts the
                    // failure mark after its last message, so every message
                    // queued before the mark goes out before the close.
                    bool failed = outbox.Failed;
                    while (outbox.TryTake(out var text)) await Send(ws, text, done.Token);
                    if (outbox.Full)
                    {
                        _log("a page fell behind the model's messages. Its socket is closed");
                        closeStatus = WebSocketCloseStatus.PolicyViolation;
                        closeWhy = "fell behind";
                        break;
                    }
                    if (failed)
                    {
                        _log("a page's model connection failed. Its socket is closed");
                        closeStatus = WebSocketCloseStatus.InternalServerError;
                        closeWhy = "model failed";
                        break;
                    }
                    await outbox.WaitAsync(1000, done.Token);
                }
            }
            catch (OperationCanceledException) { }
            catch (WebSocketException) { }
            if (ws.State is WebSocketState.Open or WebSocketState.CloseReceived)
            {
                using var close = new CancellationTokenSource(1000);
                try { await ws.CloseAsync(closeStatus, closeWhy, close.Token); } catch (Exception) { }
            }
        }
        finally
        {
            // Disposal does not cancel, and CutStalled waits on this token
            // (as PadForge's deadline task does, WebControllerServer.cs
            // 1932-1934). Canceled after the close, not before it, as
            // PadForge's picture page socket does (WebControllerServer.cs
            // 2280-2290), whose receive task also reads on that token.
            done.Cancel();
        }
    }

    /// <summary>Aborts the socket of a page that stopped reading. When its
    /// queue is refused, the send loop closes the socket after the send in
    /// flight, but a page that reads nothing more holds that send open
    /// until TCP gives up, and on a page that is still there but frozen,
    /// TCP never does. The token is canceled, which ends both loops, and the
    /// socket is aborted, as PadForge drops a socket it refuses
    /// (WebControllerServer.cs 1738 and 1746).</summary>
    async Task CutStalled(WebSocket ws, Outbox outbox, CancellationTokenSource done)
    {
        try
        {
            await outbox.Refused.WaitAsync(done.Token);
            await Task.Delay(StallMs, done.Token);
        }
        catch (OperationCanceledException) { return; }
        catch (ObjectDisposedException) { return; }
        if (done.IsCancellationRequested) return;
        _log($"a page fell behind and its socket was still open {StallMs} ms later. The socket is aborted");
        try { done.Cancel(); } catch (ObjectDisposedException) { }
        try { ws.Abort(); } catch (Exception) { }
    }

    static Task Send(WebSocket ws, string text, CancellationToken ct) =>
        ws.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, ct);

    static Saved LoadSaved(string path, Action<string> log)
    {
        Saved s;
        bool noRecord = false;
        try
        {
            using JsonDocument doc = JsonDocument.Parse(File.ReadAllText(path));
            s = doc.Deserialize<Saved>() ?? new Saved();
            noRecord = doc.RootElement.ValueKind == JsonValueKind.Object
                && !doc.RootElement.TryGetProperty(nameof(Saved.CodeUsed), out _);
        }
        catch (Exception) { s = new Saved(); }
        if (!IsCode(s.Code))
        {
            // A new code gets a new key, so no cookie of the old one opens
            // the page.
            s.Code = MakeCode();
            s.Key = NewKey();
            Save(path, s);
            return s;
        }
        bool noKey = !IsKey(s.Key);
        if (noKey) s.Key = NewKey();
        if (noRecord)
        {
            // A state file written before box.json recorded CodeUsed
            // holds a code that already reached the box's owner, read from
            // the file or carried by every join's answer, so it counts as
            // used. Home Assistant likewise marks a step done in a store
            // written before the step existed (_async_migrate_func and
            // async_setup, homeassistant/components/onboarding/__init__.py
            // 58-72 and 114-126 at 21a8468). A file that cannot be written
            // leaves the code used until the program stops, as MarkCodeUsed
            // does, and the next start counts it again.
            s.CodeUsed = true;
            try { Save(path, s); }
            catch (Exception e) { log("could not record that the access code was already in use: " + e.Message); }
        }
        else if (noKey)
        {
            // Without the write the key holds until the program stops, and a
            // browser that has it then gives the code again.
            try { Save(path, s); }
            catch (Exception e) { log("could not save the key of the page's cookie: " + e.Message); }
        }
        return s;
    }

    static void Save(string path, Saved s)
    {
        string dir = Path.GetDirectoryName(Path.GetFullPath(path));
        Directory.CreateDirectory(dir);
        string tmp = path + ".tmp";
        // The new file reaches the card before the rename puts it in place,
        // and the folder's record of the rename after it, as systemd writes
        // a file with WRITE_STRING_FILE_SYNC (write_string_file_atomic_at,
        // src/basic/fileio.c 186-187 and 269-274 at v257.13) and as
        // Syncthing's AtomicWriter.Close writes one (lib/osutil/atomic.go
        // 87, 99 and 124-128 at f685b98). The root's file system holds a
        // rename for up to 30 seconds (commit=30), and a power cut in that
        // time loses it.
        using (var f = new FileStream(tmp, FileMode.Create, FileAccess.Write))
        {
            JsonSerializer.Serialize(f, s);
            f.Flush(flushToDisk: true);
        }
        // The code is the page's key, so only its owner reads the file.
        if (!OperatingSystem.IsWindows())
            File.SetUnixFileMode(tmp, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        File.Move(tmp, path, overwrite: true);
        if (!OperatingSystem.IsWindows()) SyncFolder(dir);
    }

    // Linux's own calls, imported as shims/BoundaryHidWrite.cs imports
    // them. O_RDONLY is 0 and O_CLOEXEC 0x80000 on arm64 as elsewhere
    // (include/uapi/asm-generic/fcntl.h 19 and 62, which
    // arch/arm64/include/uapi/asm/fcntl.h includes at 28 without changing
    // them). EINVAL is 22, EROFS 30 and EOPNOTSUPP 95
    // (include/uapi/asm-generic/errno-base.h 26 and 34, errno.h 78).
    const int O_CLOEXEC = 0x80000;
    const int EINVAL = 22;
    const int EROFS = 30;
    const int EOPNOTSUPP = 95;

    [DllImport("libc", SetLastError = true)]
    static extern int open(string path, int flags);

    [DllImport("libc", SetLastError = true)]
    static extern int fsync(int fd);

    [DllImport("libc")]
    static extern int close(int fd);

    /// <summary>Writes a folder's entries to the card, so that a rename in
    /// it outlasts a power cut. .NET opens no folder as a file
    /// (SafeFileHandle.Unix.cs 325-328 in dotnet/runtime at 9596acb), so
    /// this opens the folder read-only, as Syncthing does, and syncs it, as
    /// systemd's fsync_directory_of_file does (src/basic/sync-util.c
    /// 11-66). A file system that cannot sync is let be, as .NET's
    /// FlushToDisk lets one be for a file (FileStreamHelpers.Unix.cs
    /// 40-57).</summary>
    static void SyncFolder(string dir)
    {
        int fd = open(dir, O_CLOEXEC);
        if (fd < 0) throw new IOException($"could not open {dir} to sync it, errno {Marshal.GetLastPInvokeError()}");
        try
        {
            if (fsync(fd) < 0)
            {
                int e = Marshal.GetLastPInvokeError();
                if (e is not (EINVAL or EROFS or EOPNOTSUPP)) throw new IOException($"could not sync {dir}, errno {e}");
            }
        }
        finally { close(fd); }
    }
}
