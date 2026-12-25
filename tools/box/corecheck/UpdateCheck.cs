// CoreCheck --updates: when the box's update check waits for the network
// (model/BoxUpdate.cs, HasWayOut), with route tables as the kernel writes them,
// and what it offers, with a feed made here that answers as GitHub does.
//
// Of what it offers, the part of its own is a release of the version that runs
// already: a development build of 7.0.0 has to hear of 7.0.0, and no box with
// 7.0.0 may hear of such a build.
//
// Then an update that waits for the next start is taken through that start, with
// a feed on the loopback device and a stand-in for the update helper
// (box-install/update_helper.py, which test_update_helper.py checks), and Check
// Now is pressed on a box with no network. install.sh needs a box.
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Windows.Threading;
using BoxModel;
using PadForge.Resources.Strings;
using PadForge.Services;
using PadForge.ViewModels;

static class UpdateCheck
{
    const string Head = "Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT                                                       \n";

    static string Line(string device, string to, string by, string flags, string mask)
        => device + "\t" + to + "\t" + by + "\t" + flags + "\t0\t0\t600\t" + mask + "\t0\t0\t0                                                                             \n";

    internal static int Run()
    {
        int failed = 0;
        void Is(string what, bool got, bool wanted)
        {
            if (got != wanted) failed++;
            Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what);
        }
        string own = Line("wlan0", "00002A0A", "00000000", "0001", "00FFFFFF");
        Is("no network", BoxUpdates.HasWayOut(Head), false);
        Is("the setup network alone", BoxUpdates.HasWayOut(Head + own), false);
        Is("a home network", BoxUpdates.HasWayOut(Head + Line("wlan0", "00000000", "01002A0A", "0003", "00000000") + own), true);
        Is("a way out that is down", BoxUpdates.HasWayOut(Head + Line("wlan0", "00000000", "01002A0A", "0002", "00000000")), false);
        Is("half of everything", BoxUpdates.HasWayOut(Head + Line("tun0", "00000000", "01002A0A", "0003", "00000080")), false);
        Is("no table to read", BoxUpdates.HasWayOut(null), true);
        Is("a table cut short", BoxUpdates.HasWayOut(Head + "wlan0\t00000000\t01002A0A"), false);
        const string Feed = "https://api.github.com/repos/somebody/something", Page = "https://github.com/somebody/something/releases";
        Is("the notes of a release on offer", BoxUpdates.NotesPage(Feed, Page + "/tag/v7.0.1") == Page + "/tag/v7.0.1", true);
        Is("none on offer", BoxUpdates.NotesPage(Feed, null) == Page, true);
        Is("an offer that names another repository's page", BoxUpdates.NotesPage(Feed, "https://github.com/somebody/something-else/releases/tag/v7.0.1") == Page, true);
        Is("a box without an address", BoxUpdates.NotesPage("", null) == "https://github.com/hifihedgehog/PadForge-Embedded/releases", true);
        // What PadForge opens in its own repository opens in the box's.
        const string Own = "https://github.com/hifihedgehog/PadForge", Ours = Own + "-Embedded";
        Is("About's GitHub", PageOpen.Address("https://github.com/" + UpdateService.Repo) == Ours, true);
        Is("the page where reports go", PageOpen.Address(UpdateService.ReportPage) == Ours + "/discussions/new?category=q-a", true);
        Is("a controller's form", PageOpen.Address(Own + "/issues/new?template=device_mapping.yml&title=a") == Ours + "/issues/new?template=device_mapping.yml&title=a", true);
        Is("About's Documentation", PageOpen.Address(PadForge.Views.AboutPage.DocumentationUrl) == "https://padforge.org/docs/embedded/", true);
        foreach (var other in new[] { Ours, Ours + "/releases/tag/v7.0.1", Own + "-MIDI-Runtime/releases", "https://padforge.org/", "https://github.com/hifihedgehog/HIDMaestro" })
            Is("no other address changes: " + other, PageOpen.Address(other) == other, true);
        failed += Offers();
        failed += NextStart();
        failed += CheckNow();
        Console.WriteLine(failed == 0 ? "all hold" : failed + " failed");
        return failed == 0 ? 0 : 1;
    }

    const string Feed = "https://api.github.com/repos/someone/something";

    /// <summary>The name of the commit at a place of the feed's history,
    /// counted from its first.</summary>
    static string Commit(int place) => place.ToString("x7") + new string('0', 33);

    static BoxUpdates.Build Dev(int place) => new(new Version(7, 0, 0, 0), place, Commit(place)[..7], Commit(place));

    /// <summary>A release of <paramref name="version"/>, built from the commit
    /// at <paramref name="place"/>, with a payload for this machine.</summary>
    static string Release(string version, int place)
    {
        string name = "padforge-embedded-" + Commit(place)[..7] + "-" + BoxUpdates.MachineArch() + ".tar.gz";
        return JsonSerializer.Serialize(new
        {
            id = 1, tag_name = "v" + version, name = "PadForge Embedded " + version, draft = false, html_url = "",
            assets = new[] { new { name, size = 5, digest = "sha256:" + new string('a', 64),
                browser_download_url = "https://github.com/someone/something/releases/download/v" + version + "/" + name } },
        });
    }

    static int Offers()
    {
        int failed = 0;
        void Is(string what, string got, string wanted)
        {
            if (got != wanted) failed++;
            Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : ": " + got + ", not " + wanted));
        }

        void Holds(string what, bool ok)
        {
            if (!ok) failed++;
            Console.WriteLine((ok ? "ok   " : "FAIL ") + what);
        }

        // A repository of 1,300 commits, whose releases and lists of commits
        // are answered in GitHub's form. asked counts the questions.
        string release = null, dev = null;
        HttpStatusCode history = HttpStatusCode.OK;
        int asked = 0;
        UpdateOffer offer = null;
        Task<UpdateService.ApiAnswer> Answer(string address, CancellationToken ct)
        {
            asked++;
            string path = address[Feed.Length..];
            if (path == "/releases/latest") return Task.FromResult(new UpdateService.ApiAnswer(HttpStatusCode.OK, false, release));
            if (path == "/releases/tags/latest-v7-dev")
                return Task.FromResult(new UpdateService.ApiAnswer(dev == null ? HttpStatusCode.NotFound : HttpStatusCode.OK, false, dev ?? "{}"));
            var parts = path.Split('?', '&', '=');
            if (parts[0] != "/commits" || parts[1] != "sha" || parts[3] != "per_page" || parts[4] != "100" || parts[5] != "page")
                throw new InvalidOperationException("the feed was asked for " + path);
            if (history != HttpStatusCode.OK)
                return Task.FromResult(new UpdateService.ApiAnswer(history, history == HttpStatusCode.TooManyRequests, "{}"));
            int from = Enumerable.Range(1, 1300).Single(p => Commit(p).StartsWith(parts[2], StringComparison.Ordinal));
            var page = Enumerable.Range(0, from).Select(back => new { sha = Commit(from - back) }).Skip((int.Parse(parts[6]) - 1) * 100).Take(100);
            return Task.FromResult(new UpdateService.ApiAnswer(HttpStatusCode.OK, false, JsonSerializer.Serialize(page)));
        }
        string Check(BoxUpdates.Build build, bool pre = false)
        {
            asked = 0;
            var r = UpdateService.CheckAsync(pre, CancellationToken.None,
                (dev, ct) => BoxUpdates.CheckChannelAsync(dev, !pre, Feed, build, Answer, ct)).GetAwaiter().GetResult();
            offer = r.Offer;
            return r.Outcome + (r.Offer != null ? " " + r.Offer.DisplayVersion : "") + (r.Error != null ? " " + r.Error : "") + ", asked " + asked;
        }

        release = Release("7.0.0", 1290);
        string whole = "7.0.0 (" + Commit(1290)[..7] + ")";
        Is("7.0.0 comes out, a development build of it runs", Check(Dev(1285)), "Available " + whole + ", asked 2");
        Is("the offer names the release's commit whole", offer?.Commit + " " + offer?.SameVersionReplacement, Commit(1290) + " True");
        var waits = offer == null ? null : BoxUpdates.PendingFor(offer, new StagedUpdate("/x/updates/file", "hash"), false, Dev(1285));
        string Next(BoxUpdates.Build build) => UpdateService.DecidePending(waits, () => new(true, true, false), waits?.TargetPath ?? "/x",
            build.Version, build.Number, build.Commit, build.CommitSha, _ => true).ToString();
        Is("it waits for the next start, which installs it", Next(Dev(1285)), "Install");
        Is("and drops it once the release runs", Next(Dev(1290)), "Discard");
        Is("an install that failed is not called updated", BoxUpdates.IsAttempted(false, 0, Commit(1290), "7.0.0", Dev(1285)).ToString(), "False");
        Is("one that worked is", BoxUpdates.IsAttempted(false, 0, Commit(1290), "7.0.0", Dev(1290)).ToString(), "True");
        Is("a development build 950 commits back", Check(Dev(340)), "Available " + whole + ", asked 5");
        Is("the release itself runs", Check(Dev(1290)), "UpToDate, asked 1");
        Is("a development build made after the release", Check(Dev(1295)), "UpToDate, asked 11");
        Is("a build of another history", Check(Dev(1290) with { CommitSha = new string('f', 40), Commit = "fffffff" }), "UpToDate, asked 11");
        Is("a build that names no commit", Check(Dev(1285) with { CommitSha = null, Commit = null }), "UpToDate, asked 1");
        history = HttpStatusCode.NotFound;
        Is("a feed that does not know the release's commit", Check(Dev(1285)), "Failed HTTP 404, asked 2");
        history = HttpStatusCode.TooManyRequests;
        Is("a feed that has had enough questions", Check(Dev(1285)), "RateLimited, asked 2");
        history = HttpStatusCode.OK;
        release = Release("7.0.1", 1295);
        Is("the next version comes out", Check(Dev(1290)), "Available 7.0.1, asked 1");
        Is("its offer names no commit", (offer?.Commit ?? "none") + " " + offer?.SameVersionReplacement, "none False");
        release = Release("7.0.0", 1290);
        Is("with pre-releases on, the dev builds decide", Check(Dev(1285), pre: true), "UpToDate, asked 2");
        dev = Release("7.0.0", 1295).Replace("PadForge Embedded 7.0.0", "PadForge r1295@" + Commit(1295)[..7]);
        Is("a newer dev build", Check(Dev(1285), pre: true), "Available r1295 (" + Commit(1295)[..7] + "), asked 2");
        release = JsonSerializer.Serialize(new { id = 1, tag_name = "v7.0.0", name = "PadForge 7.0.0", draft = false, html_url = "", assets = Array.Empty<object>() });
        Is("a release with no file for this machine", Check(Dev(1285)), "UpToDate, asked 1");

        // Builds of another history, such as someone's own copy of the source.
        // Their commits are not in the release's, so the numbers decide, as
        // they do between two development builds. Ten pages of the release's
        // history say that its number is 1,000 at least.
        static BoxUpdates.Build Other(int number) => new(new Version(7, 0, 0, 0), number, "e" + number.ToString("x6"), "e" + number.ToString("x6") + new string('e', 33));
        string Title(BoxUpdates.Build build) => Release("7.0.0", 1290).Replace("PadForge Embedded 7.0.0", "PadForge r" + build.Number + "@" + build.Commit);
        var runs = Dev(1290);
        release = Release("7.0.0", 1290);
        dev = Title(runs);
        Is("the release runs, and the dev build is the same one", Check(runs) + "; " + Check(runs, pre: true), "UpToDate, asked 1; UpToDate, asked 2");
        Is("a lower number of another history", Check(Other(340)), "Available " + whole + ", asked 5");
        waits = offer == null ? null : BoxUpdates.PendingFor(offer, new StagedUpdate("/x/updates/file", "hash"), false, Other(340));
        Is("it waits for the next start, which installs it", Next(Other(340)), "Install");
        Is("and drops it once the release runs", Next(runs), "Discard");
        Holds("so is every number to 1,000", Enumerable.Range(1, 1000).All(n => Check(Other(n)) == "Available " + whole + ", asked " + (1 + (n + 99) / 100)));
        Is("a higher one than the pages read say", Check(Other(1001)), "UpToDate, asked 11");
        int[] lower = [.. Enumerable.Range(1, 1290)], higher = [.. Enumerable.Range(1291, 700)];
        Holds("with pre-releases on, each lower number is offered the dev build",
            lower.All(n => Check(Other(n), pre: true) == "Available r1290 (" + runs.Commit + "), asked 2"));
        Holds("and no higher one", higher.All(n => Check(Other(n), pre: true) == "UpToDate, asked 2"));
        Holds("no lower dev build is offered to the release", lower.Take(1289).All(n => { dev = Title(Other(n)); return Check(runs, pre: true) == "UpToDate, asked 2"; }));
        dev = Title(Dev(1291));
        Is("the next dev build is, with pre-releases on", Check(runs, pre: true) + "; " + Check(runs), "Available r1291 (" + Dev(1291).Commit + "), asked 2; UpToDate, asked 1");
        return failed;
    }

    /// <summary>An address on the loopback device that answers one path with
    /// some bytes, and counts who asks.</summary>
    sealed class LoopbackFeed : IDisposable
    {
        readonly TcpListener _door = new(IPAddress.Loopback, 0);
        internal readonly string Address;
        internal byte[] Body = [];
        internal int Asked;

        internal LoopbackFeed()
        {
            _door.Start();
            Address = "http://127.0.0.1:" + ((IPEndPoint)_door.LocalEndpoint).Port + "/f";
            _ = Task.Run(async () =>
            {
                while (true)
                {
                    using var one = await _door.AcceptTcpClientAsync();
                    var stream = one.GetStream();
                    var got = new byte[8192];
                    int n = 0;
                    while (!Encoding.ASCII.GetString(got, 0, n).Contains("\r\n\r\n"))
                    {
                        int more = await stream.ReadAsync(got.AsMemory(n));
                        if (more == 0) break;
                        n += more;
                    }
                    Interlocked.Increment(ref Asked);
                    await stream.WriteAsync(Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Length: " + Body.Length + "\r\nConnection: close\r\n\r\n"));
                    await stream.WriteAsync(Body);
                }
            });
        }

        public void Dispose() => _door.Stop();
    }

    /// <summary>The update helper as the box sees it: it asks the feed for a
    /// vouch, and for a prepare only when it vouched for something else, or
    /// for nothing.</summary>
    sealed class Helper : IDisposable
    {
        static readonly string[] Named = ["asset", "sha256", "pre", "major", "build", "commit", "version"];
        readonly Socket _door = new(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
        string _vouched;
        /// <summary>The feed's answer, or null with no network.</summary>
        internal string Feed = "{\"ok\":true}";
        internal readonly List<string> Did = [];

        internal Helper(string path)
        {
            File.Delete(path);
            _door.Bind(new UnixDomainSocketEndPoint(path));
            _door.Listen(4);
            _ = Task.Run(async () =>
            {
                while (true)
                {
                    using var one = await _door.AcceptAsync();
                    using var stream = new NetworkStream(one);
                    using var ask = JsonDocument.Parse(await new StreamReader(stream).ReadLineAsync());
                    var r = ask.RootElement;
                    string op = r.GetProperty("op").GetString(), names = string.Join(" ", Named.Select(k => r.TryGetProperty(k, out var v) ? v.GetRawText() : "none"));
                    Did.Add(op);
                    string answer = "{\"ok\":true,\"id\":\"0123456789abcdef\"}";
                    if (op == "vouch" || op == "prepare" && names != _vouched) answer = Feed ?? "{\"error\":\"Temporary failure in name resolution\"}";
                    if (op == "vouch" && answer.Contains("ok")) _vouched = names;
                    if (answer == "{\"ok\":true}" && op == "prepare") answer = "{\"ok\":true,\"id\":\"0123456789abcdef\"}";
                    await stream.WriteAsync(Encoding.UTF8.GetBytes(answer + "\n"));
                }
            });
        }

        public void Dispose() => _door.Dispose();
    }

    static int NextStart()
    {
        int failed = 0;
        void Is(string what, string got, string wanted)
        {
            if (got != wanted) failed++;
            Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : ": " + got + ", not " + wanted));
        }
        string home = Path.Combine(Path.GetTempPath(), "padforge-update-check-" + Environment.ProcessId), socket = Path.Combine(home, "helper.sock");
        Directory.CreateDirectory(home);
        var kept = (BoxUpdates.Home, BoxUpdates.Feed, BoxUpdates.HelperSocket, BoxUpdates.HelperPatience);
        using var feed = new LoopbackFeed { Body = Encoding.ASCII.GetBytes("a payload") };
        try
        {
            (BoxUpdates.Home, BoxUpdates.Feed, BoxUpdates.HelperSocket) = (home, feed.Address, socket);
            string asset = "padforge-embedded-" + Commit(99999)[..7] + "-" + BoxUpdates.MachineArch() + ".tar.gz";
            // A dev build, and a release that takes the place of one of its own
            // version, which names both its version and its commit.
            var dev = new UpdateOffer("r99999 (" + Commit(99999)[..7] + ")", true, 99999, Commit(99999)[..7], null, "", asset, feed.Address + "/" + asset,
                feed.Body.Length, Convert.ToHexStringLower(SHA256.HashData(feed.Body)));
            var release = dev with { DisplayVersion = "99.0.0", IsPreRelease = false, BuildNumber = 0, Commit = Commit(99999), Version = new Version(99, 0, 0, 0) };
            string Download(UpdateOffer offer)
            {
                try
                {
                    var staged = BoxUpdates.DownloadAsync(offer, null, CancellationToken.None).GetAwaiter().GetResult();
                    BoxUpdates.WritePending(offer, staged, offer.IsPreRelease);
                    return "staged";
                }
                catch (Exception e) { return e.GetType().Name + ": " + e.Message; }
            }
            // What the start did, whether it reports a failure, and what lies in
            // the box's home after it.
            string Start(bool pre)
            {
                UpdateService.LastPendingFailure = null;
                bool began = BoxUpdates.TryStartPendingInstall(() => new(true, true, pre));
                return (began ? "installs" : "starts") + (UpdateService.LastPendingFailure != null ? ", failed" : "") + ", " + Left();
            }
            string Left() => (File.Exists(Path.Combine(home, "update-pending.json")) ? "a record" : "no record") + ", "
                + (Directory.Exists(Path.Combine(home, "updates")) ? Directory.GetFiles(Path.Combine(home, "updates")).Length : 0) + " files";

            foreach (var offer in new[] { dev, release })
            {
                using (var helper = new Helper(socket))
                {
                    Is(offer.DisplayVersion + " is downloaded", Download(offer), "staged");
                    helper.Feed = null;
                    Is("and installs at a start with no network", Start(offer.IsPreRelease), "installs, a record, 1 files");
                    Is("the helper's part in it", string.Join(" ", helper.Did), "vouch prepare install");
                    // The box ends there. Had the install failed, the old build
                    // would start again and find the record.
                    Is("a start after an install that did not come about", Start(offer.IsPreRelease), "starts, failed, no record, 1 files");
                }
                using (var helper = new Helper(socket)) Is(offer.DisplayVersion + " again", Download(offer), "staged");
                File.Delete(socket);
                var late = Task.Run(async () => { await Task.Delay(1500); return new Helper(socket); });
                Is("the helper comes later than the box", Start(offer.IsPreRelease), "installs, a record, 1 files");
                late.Result.Dispose();
                File.Delete(Path.Combine(home, "update-pending.json"));
                Directory.Delete(Path.Combine(home, "updates"), true);
            }

            using (var helper = new Helper(socket)) Download(dev);
            File.Delete(socket);
            BoxUpdates.HelperPatience = TimeSpan.FromSeconds(1);
            Is("a helper that never comes", Start(true), "starts, failed, no record, 1 files");
            Directory.Delete(Path.Combine(home, "updates"), true);
            Is("a download with no helper", Download(dev), "UpdateHelperException: " + new UpdateHelperException(HelperFailure.NoAnswer).Message);
            var words = Strings.ValueSeam;
            using (var helper = new Helper(socket))
            try
            {
                PlatformWords.Apply();
                foreach (var (says, shows) in new[]
                {
                    ("{\"mismatch\":true}", new UpdateVerificationException().Message), ("{\"wrong_build\":true}", new UpdateHelperException(HelperFailure.WrongBuild).Message),
                    ("{\"stalled\":true}", new UpdateDownloadStalledException().Message),
                    ("{\"no_start\":true}", new UpdateHelperException(HelperFailure.NoAnswer).Message),
                    ("{\"limited\":true}", "GitHub is limiting requests from this network. Try again later."),
                    ("{\"full\":true}", "This device\u2019s storage is full."),
                    ("{\"error\":\"Temporary failure in name resolution\"}", "Temporary failure in name resolution"),
                })
                {
                    helper.Feed = says;
                    Is("a download the feed does not vouch for: " + shows, Download(dev).Split(": ", 2)[^1] + ", " + Left(), shows + ", no record, 0 files");
                }
            }
            finally { Strings.ValueSeam = words; }
        }
        finally
        {
            (BoxUpdates.Home, BoxUpdates.Feed, BoxUpdates.HelperSocket, BoxUpdates.HelperPatience) = kept;
            UpdateService.LastPendingFailure = null;
            Directory.Delete(home, true);
        }
        return failed;
    }

    static int CheckNow()
    {
        int failed = 0;
        void Is(string what, bool ok, string got = "")
        {
            if (!ok) failed++;
            Console.WriteLine((ok ? "ok   " : "FAIL ") + what + (ok ? "" : ": " + got));
        }
        string home = Path.Combine(Path.GetTempPath(), "padforge-update-check-" + Environment.ProcessId);
        var kept = (BoxUpdates.Home, BoxUpdates.Feed, BoxUpdates.JustSwitchedOn, BoxUpdates.Routes);
        using var feed = new LoopbackFeed { Body = Encoding.ASCII.GetBytes("{}") };
        try
        {
            string routes = Head;
            // Nobody listens at port 9, so a question to it fails as one does
            // on a box with no network.
            (BoxUpdates.Home, BoxUpdates.Feed, BoxUpdates.JustSwitchedOn, BoxUpdates.Routes) = (home, "http://127.0.0.1:9/f", () => true, () => routes);
            var main = new MainViewModel();
            var card = main.Settings;
            using var c = new UpdateController(main, () => { });
            BoxUpdates.Wire(c, card);
            c.Subscribe();
            var dispatcher = Dispatcher.CurrentDispatcher;
            bool Until(Func<bool> met, int ms)
            {
                long from = Environment.TickCount64;
                while (!met() && Environment.TickCount64 - from < ms) { dispatcher.RunPending(); Thread.Sleep(10); }
                return met();
            }
            void Tick() => dispatcher.Invoke(c.OnTimerTick);

            _ = dispatcher.BeginInvoke(Tick);
            Until(() => false, 300);
            Is("Check Now can be pressed on a box with no network", card.CheckForUpdatesNowCommand.CanExecute(null) && !card.IsUpdateBusy, "busy " + card.IsUpdateBusy);
            Is("the automatic check says nothing meanwhile", string.IsNullOrEmpty(card.UpdateStatusText), card.UpdateStatusText);
            _ = dispatcher.BeginInvoke(() => card.CheckForUpdatesNowCommand.Execute(null));
            string start = string.Format(Strings.Instance.Update_CheckFailed_Format, "").TrimEnd('.', ' ');
            Is("a press says that the check failed", Until(() => !card.IsUpdateBusy && (card.UpdateStatusText ?? "").StartsWith(start, StringComparison.Ordinal), 4000),
                "busy " + card.IsUpdateBusy + ", " + card.UpdateStatusText);
            Until(() => false, 300);
            Is("and does not ask again", !card.IsUpdateBusy);
            BoxUpdates.Feed = feed.Address;
            _ = dispatcher.BeginInvoke(Tick);
            Until(() => false, 1500);
            Is("nothing is asked while there is no way out", feed.Asked == 0, feed.Asked + " asked");
            routes = Head + Line("wlan0", "00000000", "01002A0A", "0003", "00000000");
            Is("the check comes once there is one", Until(() => feed.Asked > 0 && !card.IsUpdateBusy, 4000), feed.Asked + " asked");
            Until(() => false, 1500);
            Is("and comes once", feed.Asked == 1, feed.Asked + " asked");
        }
        finally
        {
            (BoxUpdates.Home, BoxUpdates.Feed, BoxUpdates.JustSwitchedOn, BoxUpdates.Routes) = kept;
        }
        return failed;
    }
}
