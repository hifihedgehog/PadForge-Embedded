// The box's updates: PadForge's own Updates card and UpdateController
// (UpdateController.cs), started as MainWindow starts it (MainWindow.xaml.cs
// 2742-2743 at bb59658c8, MainWindow.Services.cs), with the box's feed, download and
// installer in the fields the controller keeps replaceable for its tests
// (UpdateController.cs 71-86). PadForge's check reads PadForge's own
// releases, picks a Windows zip and swaps PadForge.exe (UpdateService.cs
// 331-343, 732-769 and 1224), so those three parts are the box's here. The
// rest is PadForge's: the two channels (CheckAsync, 422-436), the rate
// limit (535-546), the release records (186-204), the version and build
// rules (690-729), the digest (748-763) and the hash as the bytes arrive
// (830-865).
//
// The feed is the address in /etc/padforge-embedded/update.json, which
// install.sh writes from a released payload. A development payload brings
// none. It is the base of a repository's releases in GitHub's API, so a
// release reads it as PadForge reads its own: {feed}/releases/latest
// for releases and {feed}/releases/tags/latest-v{major}-dev for the dev
// builds, which name each build by the box's own count and commit
// (StampBoxBuildIdentity, BoxModel.csproj). The box's program runs as
// _padforge, which cannot install, so the box's update helper does, as
// root (update_helper.py): it reads the download's digest from the feed
// itself while the box is on its network, right after the download. To
// install, it copies the download, hashes it again, checks it against that
// digest and runs the payload's install.sh in a unit of its own.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Threading;
using PadForge.Resources.Strings;
using PadForge.Services;
using PadForge.ViewModels;

namespace BoxModel
{
    internal static class BoxUpdates
    {
        /// <summary>The update address's file, root's, which install.sh writes
        /// where there is none when its payload brings an address.</summary>
        internal const string AddressFile = "/etc/padforge-embedded/update.json";

        /// <summary>The update helper's socket (update_helper.py).</summary>
        internal static string HelperSocket { get; set; } = "/run/padforge-embedded-update/helper.sock";

        /// <summary>The helper's record of the last install it started, which
        /// any user can read (update_helper.py, install).</summary>
        internal const string AttemptFile = "/var/lib/padforge-embedded-update/attempt.json";

        /// <summary>The box's home, which holds its program and PadForge's
        /// settings beside it (install.sh, steps 2 and 5). The update helper
        /// reads the downloads from it by the same name.</summary>
        internal static string Home { get; set; } = Path.GetFullPath(AppContext.BaseDirectory).TrimEnd('/');

        /// <summary>Where the box's downloads wait for the helper. install.sh
        /// lists the program's files and removes only those (step 5), so the
        /// folder and the two files below outlast an update.</summary>
        static string Downloads => Path.Combine(Home, "updates");

        /// <summary>The download Install Updates Automatically staged for the
        /// next start, PadForge's pending record (UpdateService.cs 227-256,
        /// 369).</summary>
        static string PendingFile => Path.Combine(Home, "update-pending.json");

        /// <summary>The last attempt this box has reported, so a later start
        /// says nothing of it again.</summary>
        static string Acknowledged => Path.Combine(Home, "update-acknowledged");

        /// <summary>The address, with no trailing slash, or empty when none is
        /// set. Read once: a new address takes a restart.</summary>
        internal static string Feed { get; set; } = ReadFeed();

        /// <summary>The controller runs, and the page draws the Updates card,
        /// only for a box with an address: none of the card's outcomes says
        /// that no address is set.</summary>
        internal static bool HasFeed => Feed.Length > 0;

        /// <summary>The box's repository on GitHub. It has the releases, the
        /// forms and the questions that PadForge's has for Windows.</summary>
        internal const string Repo = UpdateService.Repo + "-Embedded";

        /// <summary>The page that Release Notes opens: the offered release's, or
        /// the list of them while none is offered. An address outside the
        /// feed's repository counts as none. Without a feed the list is the
        /// one of the box's repository.</summary>
        internal static string NotesPage(string feed, string offered)
        {
            const string api = "https://api.github.com/repos/";
            string page = "https://github.com/" + (feed.StartsWith(api, StringComparison.OrdinalIgnoreCase) ? feed[api.Length..] : Repo);
            return offered != null && offered.StartsWith(page + "/", StringComparison.OrdinalIgnoreCase) ? offered : page + "/releases";
        }

        static string ReadFeed()
        {
            try
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(AddressFile));
                if (doc.RootElement.ValueKind == JsonValueKind.Object
                    && doc.RootElement.TryGetProperty("feed", out var f) && f.ValueKind == JsonValueKind.String)
                {
                    string s = (f.GetString() ?? "").Trim().TrimEnd('/');
                    if (Uri.TryCreate(s, UriKind.Absolute, out var u) && IsSafeAddress(u)
                        && u.Query.Length == 0 && u.Fragment.Length == 0 && u.UserInfo.Length == 0)
                        return s;
                }
            }
            catch (Exception) { }
            return "";
        }

        /// <summary>https, or plain http to this box's own loopback address,
        /// where a test serves its feed. Anyone on the network between could
        /// answer a plain address in its place, and the answer names what is
        /// installed as root (update_helper.py, safe_address). An address
        /// this refuses counts as none, so the page draws no Updates
        /// card.</summary>
        static bool IsSafeAddress(Uri u) =>
            u.Scheme == Uri.UriSchemeHttps || (u.Scheme == Uri.UriSchemeHttp && u.Host is "127.0.0.1" or "localhost");

        /// <summary>The controller's replaceable fields, set between its
        /// making and its Start, which reads LaunchArgs (UpdateController.cs
        /// 110-131).</summary>
        internal static void Wire(UpdateController c, SettingsViewModel settings)
        {
            // Check Now reaches this first, since the controller subscribes in
            // its Start, and its check begins within the same press.
            bool pressed = false, waiting = false;
            settings.CheckForUpdatesNowRequested += (_, _) => pressed = !settings.IsUpdateBusy;
            var dispatcher = Dispatcher.CurrentDispatcher;
            c.Check = (preReleaseChannel, ct) =>
            {
                bool byHand = pressed;
                pressed = false;
                if (byHand || !AwaitsNetwork()) return CheckAsync(preReleaseChannel, patient: !byHand, ct);
                if (!waiting)
                {
                    waiting = true;
                    _ = Task.Run(async () =>
                    {
                        while (AwaitsNetwork()) await Task.Delay(1000).ConfigureAwait(false);
                        _ = dispatcher.BeginInvoke(() =>
                        {
                            waiting = false;
                            _ = c.CheckAsync(userInitiated: false);
                        });
                    });
                }
                // The controller ends this check with nothing on the card.
                throw new OperationCanceledException();
            };
            c.Download = DownloadAsync;
            c.ReadPending = ReadPending;
            c.WritePending = WritePending;
            c.DeletePending = DeletePending;
            c.StartHelper = StartHelper;
            c.Cleanup = CleanupAsync;
            c.LaunchArgs = LaunchArgs;
        }

        // ---------------------------------------------
        //  Check
        // ---------------------------------------------

        /// <summary>PadForge checks 20 seconds after it starts and then every
        /// 12 hours (UpdateController.cs 38-39 and 151-161). A box that was
        /// just switched on is often not on its network by then, and the check
        /// failed for half a day. So in the first half hour after that an
        /// automatic check with no way out of the box ends at once, and comes
        /// again when there is one or the half hour is over (Wire). Check Now
        /// can be pressed meanwhile. It asks at once and says what came of
        /// it.</summary>
        static bool AwaitsNetwork() => JustSwitchedOn() && !HasWayOut(Routes());

        /// <summary>With <paramref name="patient"/>, a question that the
        /// network drops is asked again (AskAsync).</summary>
        static Task<(UpdateCheckOutcome Outcome, UpdateOffer Offer, string Error)> CheckAsync(
            bool preReleaseChannel, bool patient, CancellationToken ct) =>
            // A release of this build's own version is looked at on the release
            // channel alone, as PadForge does (CheckAsync).
            UpdateService.CheckAsync(preReleaseChannel, ct,
                (pre, token) => CheckChannelAsync(pre, sameVersionLookup: !preReleaseChannel, Feed, ThisBuild,
                    (address, t) => AnswerAsync(address, patient, t), token));

        /// <summary>The kernel's own time since the start, which .NET's tick
        /// count is on Linux.</summary>
        internal static Func<bool> JustSwitchedOn { get; set; } = () => Environment.TickCount64 < 30 * 60_000;

        internal static Func<string> Routes { get; set; } = ReadRoutes;

        static string ReadRoutes()
        {
            try { return File.ReadAllText("/proc/net/route"); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        }

        /// <summary>Whether the kernel's IPv4 routes (fib_route_seq_show,
        /// net/ipv4/fib_trie.c) have one that is up and leads everywhere: a
        /// destination and a mask of zero. GitHub answers over IPv4 alone. True
        /// when there is no table to read.</summary>
        internal static bool HasWayOut(string routes)
        {
            if (routes == null) return true;
            foreach (string line in routes.Split('\n').Skip(1))
            {
                string[] f = line.Split('\t', StringSplitOptions.TrimEntries);
                if (f.Length > 7 && f[1] == "00000000" && f[7] == "00000000"
                    && int.TryParse(f[3], System.Globalization.NumberStyles.HexNumber, null, out int flags) && (flags & 1) != 0)
                    return true;
            }
            return false;
        }

        /// <summary>One question to the feed. For an automatic check, a name
        /// that does not resolve yet, a connection that does not come about and
        /// an answer that does not come are tried again for five minutes while
        /// the box was just switched on, since a router's internet line is
        /// often up later than its network.</summary>
        static async Task<HttpResponseMessage> AskAsync(string address, bool patient, CancellationToken ct)
        {
            long from = Environment.TickCount64;
            while (true)
            {
                using var request = new HttpRequestMessage(HttpMethod.Get, address);
                request.Headers.Accept.ParseAdd("application/vnd.github+json");
                request.Headers.Add("X-GitHub-Api-Version", "2022-11-28");
                try
                {
                    return await Api.Value.SendAsync(request, ct).ConfigureAwait(false);
                }
                catch (Exception e) when (patient && JustSwitchedOn() && Environment.TickCount64 - from < 5 * 60_000
                    && (e is HttpRequestException || e is OperationCanceledException && !ct.IsCancellationRequested)) { }
                await Task.Delay(5000, ct).ConfigureAwait(false);
            }
        }

        /// <summary>The feed's answer to one question, as PadForge keeps
        /// GitHub's (GetApiAsync).</summary>
        static async Task<UpdateService.ApiAnswer> AnswerAsync(string address, bool patient, CancellationToken ct)
        {
            using var response = await AskAsync(address, patient, ct).ConfigureAwait(false);
            string body = await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            return new UpdateService.ApiAnswer(response.StatusCode, UpdateService.IsRateLimited(response, body), body);
        }

        // UpdateService.cs 382-401: one client for the feed's answers and one
        // for downloads, each with PadForge's User-Agent.
        static readonly Lazy<HttpClient> Api = new(() => Client(TimeSpan.FromSeconds(15)));
        static readonly Lazy<HttpClient> Downloader = new(() => Client(TimeSpan.FromSeconds(30)));

        static HttpClient Client(TimeSpan timeout)
        {
            var http = new HttpClient { Timeout = timeout };
            http.DefaultRequestHeaders.UserAgent.Add(
                new ProductInfoHeaderValue("PadForge", BuildIdentity.VersionText(BuildIdentity.Version)));
            return http;
        }

        static string StableEndpoint(string feed) => feed + "/releases/latest";

        static string DevEndpoint(string feed, Version current) => feed + "/releases/tags/latest-v" + current.Major + "-dev";

        /// <summary>One page of the commits a commit was built on, itself
        /// first (GitHub's list of commits, whose sha takes a short name
        /// too).</summary>
        static string HistoryEndpoint(string feed, string commit, int page) =>
            feed + "/commits?sha=" + commit + "&per_page=" + UpdateService.HistoryDepth + "&page=" + page;

        /// <summary>The build a check compares a release with: its version,
        /// its number, which is the count of the commits it was built from
        /// (payload.sh), and its commit, short and whole.</summary>
        internal sealed record Build(Version Version, int Number, string Commit, string CommitSha);

        static Build ThisBuild => new(BuildIdentity.Version, BuildIdentity.BuildNumber, BuildIdentity.Commit, BuildIdentity.CommitSha);

        /// <summary>CheckChannelAsync (UpdateService.cs 438-488) for the box's
        /// feed. A release of this build's own version is one of two things: this
        /// build, or another build of that version. The release of a version
        /// is newer than the development builds before it, so the box places
        /// this build by the release's history (LookUpReleaseAsync), as
        /// PadForge does for a release shipped again under its own
        /// version.</summary>
        internal static async Task<(UpdateCheckOutcome Outcome, UpdateOffer Offer, string Error)> CheckChannelAsync(
            bool preReleaseChannel, bool sameVersionLookup, string feed, Build build,
            Func<string, CancellationToken, Task<UpdateService.ApiAnswer>> ask, CancellationToken ct)
        {
            try
            {
                var answer = await ask(preReleaseChannel ? DevEndpoint(feed, build.Version) : StableEndpoint(feed), ct).ConfigureAwait(false);
                if (answer.RateLimited)
                    return (UpdateCheckOutcome.RateLimited, null, null);
                // A repository with no development build answers 404 for its
                // tag, where PadForge's own always holds one. CheckAsync reads
                // the releases next, so a wrong address is still reported.
                if (preReleaseChannel && answer.Status == System.Net.HttpStatusCode.NotFound)
                    return (UpdateCheckOutcome.UpToDate, null, null);
                if (!answer.Ok)
                    return (UpdateCheckOutcome.Failed, null, answer.StatusText);
                var release = JsonSerializer.Deserialize<GitHubRelease>(answer.Body);
                var outcome = Evaluate(release, feed, preReleaseChannel, build, null, out var offer);
                if (outcome == UpdateCheckOutcome.UpToDate && !preReleaseChannel && sameVersionLookup
                    && UpdateService.IsFullSha(build.CommitSha) && IsVersion(release, build.Version)
                    && PayloadCommit(SelectAsset(release.Assets, MachineArch())) is string commit
                    && !build.CommitSha.StartsWith(commit, StringComparison.Ordinal))
                {
                    var found = await LookUpReleaseAsync(feed, commit, build, ask, ct).ConfigureAwait(false);
                    if (found.Failure != null) return (found.Failure.Value, null, found.Error);
                    if (found.Place != UpdateService.Ancestry.Ahead) return (UpdateCheckOutcome.UpToDate, null, null);
                    outcome = Evaluate(release, feed, false, build, found.ReleaseCommit, out offer);
                }
                return (outcome, offer, outcome == UpdateCheckOutcome.Failed ? "unexpected release data" : null);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                return (UpdateCheckOutcome.Failed, null, ex.Message);
            }
        }

        static bool IsVersion(GitHubRelease release, Version version) =>
            UpdateService.ParseTag(release?.TagName) is Version v && UpdateService.CompareVersions(v, version) == 0;

        /// <summary>How many pages of a release's history the box reads to
        /// place its own build, 100 commits each. PadForge reads one. A
        /// version's work can take many more commits than that.</summary>
        const int HistoryPages = 10;

        /// <summary>PadForge's LookUpReplacementAsync for the box: whether a
        /// release is newer than this build. It is when this build's commit is
        /// in the release's history, or when PadForge's rule for two numbers
        /// says so (IsNewerDevBuild). The release's own number is the length of
        /// its history, so each page read says how high it is at least, and
        /// a build of another history is placed too. PadForge
        /// asks for the release's tag first, since its zip names no commit.
        /// The box's payload is named by the commit it was built from, so the
        /// box asks for that commit's history alone, and the answer and the
        /// file cannot belong to two releases. This build's commit is looked
        /// for here and never sent. A step that fails ends the lookup with
        /// that answer, never with "up to date".</summary>
        static async Task<UpdateService.ReplacementLookup> LookUpReleaseAsync(string feed, string commit, Build current,
            Func<string, CancellationToken, Task<UpdateService.ApiAnswer>> ask, CancellationToken ct)
        {
            string whole = null;
            int number = 0;
            for (int page = 1; page <= HistoryPages; page++)
            {
                var answer = await ask(HistoryEndpoint(feed, commit, page), ct).ConfigureAwait(false);
                if (answer.RateLimited) return new(UpdateCheckOutcome.RateLimited, null, null, UpdateService.Ancestry.Unknown);
                if (!answer.Ok) return new(UpdateCheckOutcome.Failed, answer.StatusText, null, UpdateService.Ancestry.Unknown);
                var commits = JsonSerializer.Deserialize<List<GitHubCommit>>(answer.Body);
                if (commits == null || commits.Any(c => !UpdateService.IsFullSha(c?.Sha))
                    || (page == 1 && (commits.Count == 0 || !commits[0].Sha.StartsWith(commit, StringComparison.OrdinalIgnoreCase))))
                    return new(UpdateCheckOutcome.Failed, "unexpected history data", null, UpdateService.Ancestry.Unknown);
                whole ??= commits[0].Sha.ToLowerInvariant();
                number += commits.Count;
                // The payload's own commit is no match for this build, which
                // the check asked first, so a match is a later release.
                if (UpdateService.IsNewerDevBuild(number, whole, current.Number, current.Commit)
                    || commits.Any(c => string.Equals(c.Sha, current.CommitSha, StringComparison.OrdinalIgnoreCase)))
                    return new(null, null, whole, UpdateService.Ancestry.Ahead);
                if (commits.Count < UpdateService.HistoryDepth) break;
            }
            return new(null, null, whole, UpdateService.Ancestry.Unknown);
        }

        static readonly Regex DevTitle = new(@"^PadForge r(\d+)@([0-9a-f]{7,40})$",
            RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);

        /// <summary>Evaluate (UpdateService.cs 634-679) with the box's payload
        /// and the box's feed in place of PadForge's zip and PadForge's
        /// repository. <paramref name="replacementCommit"/> is set only when
        /// the release has this build's version and was found to be newer
        /// (LookUpReleaseAsync).</summary>
        static UpdateCheckOutcome Evaluate(GitHubRelease release, string feed, bool preReleaseChannel, Build current,
            string replacementCommit, out UpdateOffer offer)
        {
            offer = null;
            if (release == null || release.Draft) return UpdateCheckOutcome.Failed;

            string display;
            int build = 0;
            string commit = null;
            Version version = null;
            bool newer, replacement = false;
            if (preReleaseChannel)
            {
                var m = DevTitle.Match(release.Name ?? string.Empty);
                if (!m.Success) return UpdateCheckOutcome.Failed;
                build = BuildIdentity.ParseNumber(m.Groups[1].Value);
                if (build <= 0) return UpdateCheckOutcome.Failed;
                commit = m.Groups[2].Value.ToLowerInvariant();
                display = $"r{build} ({(commit.Length > 7 ? commit[..7] : commit)})";
                newer = UpdateService.IsNewerDevBuild(build, commit, current.Number, current.Commit);
            }
            else
            {
                version = UpdateService.ParseTag(release.TagName);
                if (version == null) return UpdateCheckOutcome.Failed;
                display = BuildIdentity.VersionText(version);
                int order = UpdateService.CompareVersions(version, current.Version);
                newer = order > 0;
                if (order == 0 && UpdateService.IsFullSha(replacementCommit))
                {
                    newer = replacement = true;
                    commit = replacementCommit;
                    display = $"{display} ({commit[..7]})";
                }
            }
            if (!newer) return UpdateCheckOutcome.UpToDate;

            var asset = SelectAsset(release.Assets, MachineArch());
            if (asset == null) return UpdateCheckOutcome.NoBuildForThisPc;
            string sha = UpdateService.ParseSha256Digest(asset.Digest);
            if (sha == null || !IsTrustedDownloadUrl(asset.DownloadUrl, feed)) return UpdateCheckOutcome.Failed;

            offer = new UpdateOffer(display, preReleaseChannel, build, commit, version,
                release.HtmlUrl, asset.Name, asset.DownloadUrl, asset.Size, sha, replacement);
            return UpdateCheckOutcome.Available;
        }

        /// <summary>Debian's name for this machine's processor, the name
        /// payload.sh writes in the payload's arch file and install.sh
        /// checks.</summary>
        internal static string MachineArch() => RuntimeInformation.OSArchitecture switch
        {
            Architecture.Arm64 => "arm64",
            Architecture.X64 => "amd64",
            Architecture.Arm => "armhf",
            _ => "",
        };

        /// <summary>The payload payload.sh makes: padforge-embedded-{commit}-{arch}.tar.gz.
        /// The update helper reads a name by the same rule (update_helper.py).</summary>
        static readonly Regex PayloadName = new(@"^padforge-embedded-([0-9a-f]{7,40})-([a-z0-9]+)\.tar\.gz$",
            RegexOptions.CultureInvariant);

        /// <summary>The commit a payload was built from, by its name, or null
        /// for no payload.</summary>
        static string PayloadCommit(GitHubAsset asset) =>
            asset != null && PayloadName.Match(asset.Name) is { Success: true } m ? m.Groups[1].Value : null;

        /// <summary>SelectAsset (UpdateService.cs 732-746) for the box: the
        /// payload for this machine's processor. The name becomes part of a
        /// file name in the download folder, so only a name by the rule
        /// above is taken.</summary>
        internal static GitHubAsset SelectAsset(IEnumerable<GitHubAsset> assets, string arch)
        {
            if (arch.Length == 0) return null;
            foreach (var a in assets ?? Enumerable.Empty<GitHubAsset>())
            {
                if (a?.Name == null) continue;
                var m = PayloadName.Match(a.Name);
                if (m.Success && m.Groups[2].Value == arch) return a;
            }
            return null;
        }

        /// <summary>IsTrustedDownloadUrl (UpdateService.cs 765-769) for the
        /// box's feed: a download under the feed's own address, by its own
        /// scheme. A feed on GitHub's API names its files on github.com, as
        /// PadForge's releases do, so for one those are its downloads.</summary>
        internal static bool IsTrustedDownloadUrl(string url, string feed)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || !Uri.TryCreate(feed, UriKind.Absolute, out var f))
                return false;
            if (u.UserInfo.Length != 0) return false;
            var repo = Regex.Match(f.AbsolutePath, "^/repos/([^/]+)/([^/]+)$", RegexOptions.CultureInvariant);
            if (f.Scheme == Uri.UriSchemeHttps && f.Host.Equals("api.github.com", StringComparison.OrdinalIgnoreCase) && repo.Success)
                return u.Scheme == Uri.UriSchemeHttps && u.Host.Equals("github.com", StringComparison.OrdinalIgnoreCase)
                    && u.AbsolutePath.StartsWith($"/{repo.Groups[1].Value}/{repo.Groups[2].Value}/releases/download/", StringComparison.OrdinalIgnoreCase);
            return u.Scheme == f.Scheme && u.Host.Equals(f.Host, StringComparison.OrdinalIgnoreCase) && u.Port == f.Port
                && u.AbsolutePath.StartsWith(f.AbsolutePath.TrimEnd('/') + "/", StringComparison.Ordinal);
        }

        // ---------------------------------------------
        //  Download
        // ---------------------------------------------

        /// <summary>The offer each download of this run was made for, so the
        /// install can name the asset and its channel to the helper.</summary>
        static readonly Dictionary<string, UpdateOffer> OfferOf = new(StringComparer.Ordinal);
        static readonly object OfferLock = new();

        // ENOSPC, which .NET gives an IOException as its HResult on Linux.
        const int NoSpace = 28;

        /// <summary>DownloadAsync (UpdateService.cs 780-822) for the box: the
        /// payload kept whole in the box's download folder, named by its
        /// offer's StageKey and its asset, hashed as it arrives and refused on
        /// a mismatch. A payload has no PadForge.exe to take out of it: the
        /// helper installs it whole. The helper asks the feed about it here,
        /// since a start that installs it often comes before the network. A
        /// download it does not vouch for is thrown away, and the card says
        /// why.</summary>
        internal static async Task<StagedUpdate> DownloadAsync(UpdateOffer offer, IProgress<int> progress, CancellationToken ct)
        {
            if (offer == null) throw new ArgumentNullException(nameof(offer));
            if (!IsTrustedDownloadUrl(offer.DownloadUrl, Feed) || !PayloadName.IsMatch(offer.AssetName ?? ""))
                throw new InvalidOperationException("the download is not on this box's update address");
            Directory.CreateDirectory(Downloads);
            string file = Path.Combine(Downloads, offer.StageKey + "_" + offer.AssetName);
            string part = file + ".part";
            try
            {
                string got;
                using (var response = await Downloader.Value.GetAsync(offer.DownloadUrl,
                           HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false))
                {
                    response.EnsureSuccessStatusCode();
                    long total = response.Content.Headers.ContentLength ?? offer.Size;
                    await using var source = await response.Content.ReadAsStreamAsync(ct).ConfigureAwait(false);
                    await using var target = new FileStream(part, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true);
                    got = await UpdateService.CopyAndHashAsync(source, target, total, progress,
                        UpdateService.DownloadStallTimeout, ct).ConfigureAwait(false);
                }
                if (got != offer.Sha256)
                    throw new UpdateVerificationException();
                await Task.Run(() => Vouch(offer, ct), ct).ConfigureAwait(false);
                File.Move(part, file, overwrite: true);
                lock (OfferLock) OfferOf[file] = offer;
                return new StagedUpdate(file, got);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                // HttpClient's own timeout, while it waited for the feed's answer.
                TryDelete(part);
                throw new UpdateDownloadStalledException();
            }
            catch (IOException e) when (e.HResult == NoSpace)
            {
                TryDelete(part);
                throw new InvalidOperationException(Strings.Get("Box_Update_NoRoom"), e);
            }
            catch
            {
                TryDelete(part);
                throw;
            }
        }

        static void TryDelete(string path)
        {
            try { File.Delete(path); } catch (Exception) { }
        }

        // ---------------------------------------------
        //  Install at next start
        // ---------------------------------------------

        /// <summary>ReadPending (UpdateService.cs 927) for the box's record.</summary>
        static PendingUpdate ReadPending() => UpdateService.ReadPendingFile(PendingFile);

        /// <summary>WritePending (UpdateService.cs 896-917) for the box: the
        /// same record, whose target is the box's home and whose file is the
        /// payload, written beside its place and moved over it, so a cut
        /// never leaves half a record (919-925).</summary>
        internal static void WritePending(UpdateOffer offer, StagedUpdate staged, bool requestedPreReleases) =>
            WritePendingFile(PendingFor(offer, staged, requestedPreReleases, ThisBuild));

        internal static PendingUpdate PendingFor(UpdateOffer offer, StagedUpdate staged, bool requestedPreReleases, Build build) =>
            new()
            {
                DisplayVersion = offer.DisplayVersion,
                IsPreRelease = offer.IsPreRelease,
                BuildNumber = offer.BuildNumber,
                Commit = offer.Commit,
                Version = offer.Version != null ? BuildIdentity.VersionText(offer.Version) : null,
                RequestedPreReleases = requestedPreReleases,
                SameVersionReplacement = offer.SameVersionReplacement,
                BaseCommit = offer.SameVersionReplacement ? build.CommitSha : null,
                AssetSha256 = offer.Sha256,
                TargetPath = Home,
                ExePath = staged.ExePath,
                ExeSha256 = staged.ExeSha256,
            };

        static void WritePendingFile(PendingUpdate pending)
        {
            string temp = PendingFile + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(pending));
            File.Move(temp, PendingFile, overwrite: true);
        }

        /// <summary>DeletePending (UpdateService.cs 969-973): throws when it
        /// cannot, because a record left behind installs at the next start.</summary>
        static void DeletePending()
        {
            if (File.Exists(PendingFile)) File.Delete(PendingFile);
        }

        /// <summary>TryStartPendingInstall (UpdateService.cs 1076-1119) for the
        /// box, which the box's program calls before PadForge's services
        /// start, as App.OnStartup calls PadForge's before anything else
        /// starts (App.xaml.cs 365). PadForge's own rule decides what the
        /// record does (DecidePending, 1050-1070), with the preferences read
        /// from the settings file. The install needs no network, since the
        /// helper asked the feed about the download when it was made. The
        /// helper starts at the same time as the box, so it gets a while to
        /// be there (HelperPatience). Returns true when the helper has the
        /// install, and the program then ends: install.sh starts the box
        /// again when it is done (step 8).</summary>
        internal static bool TryStartPendingInstall() =>
            TryStartPendingInstall(() => UpdateService.ReadUpdatePreferences(SettingsService.FindSettingsFile()));

        internal static bool TryStartPendingInstall(Func<UpdateService.UpdatePreferences?> preferences)
        {
            if (!HasFeed) return false;
            PendingUpdate pending;
            UpdateService.PendingAction action;
            try
            {
                pending = ReadPending();
                action = UpdateService.DecidePending(pending, preferences, Home,
                    BuildIdentity.Version, BuildIdentity.BuildNumber, BuildIdentity.Commit,
                    BuildIdentity.CommitSha, File.Exists);
            }
            catch (Exception)
            {
                TryDelete(PendingFile);
                return false;
            }
            if (action == UpdateService.PendingAction.DiscardAndReport) UpdateService.LastPendingFailure = pending.DisplayVersion;
            if (action is UpdateService.PendingAction.Discard or UpdateService.PendingAction.DiscardAndReport) TryDelete(PendingFile);
            if (action != UpdateService.PendingAction.Install) return false;
            try
            {
                pending.Attempted = true;
                WritePendingFile(pending);
                using var helper = Prepare(new StagedUpdate(pending.ExePath, pending.ExeSha256), pending.IsPreRelease,
                    pending.BuildNumber, pending.Commit, pending.DisplayVersion, pending.Version, CancellationToken.None, HelperPatience);
                helper.Commit();
                return true;
            }
            catch (Exception ex)
            {
                UpdateService.LastPendingFailure = pending.DisplayVersion;
                UpdateService.LastPendingError = ex;
                TryDelete(PendingFile);
                return false;
            }
        }

        /// <summary>CleanupStagingAsync (UpdateService.cs 1951-2027) for the
        /// box: the download folder keeps what the pending record names and
        /// loses everything else. A record that cannot be read keeps it all
        /// until it can. The controller asks for it only while nothing
        /// downloads (CleanUpWhenIdle, 165-171).</summary>
        static Task CleanupAsync() => Task.Run(() =>
        {
            try
            {
                TryDelete(PendingFile + ".tmp");
                switch (UpdateService.ReadPendingRecord(PendingFile, out var pending))
                {
                    case UpdateService.RecordRead.Unreadable:
                        return;
                    case UpdateService.RecordRead.Corrupt:
                        TryDelete(PendingFile);
                        break;
                }
                if (!Directory.Exists(Downloads)) return;
                string keep = pending?.ExePath;
                foreach (var f in Directory.EnumerateFiles(Downloads))
                    if (keep == null || !string.Equals(Path.GetFullPath(f), Path.GetFullPath(keep), StringComparison.Ordinal))
                        TryDelete(f);
            }
            catch (Exception) { }
        });

        // ---------------------------------------------
        //  Install
        // ---------------------------------------------

        /// <summary>How long the helper has to copy, check and unpack a
        /// payload. PadForge's helper reports ready within 60 seconds
        /// (UpdateService.cs 321), and a board hashes and unpacks slower.</summary>
        static readonly TimeSpan PrepareTimeout = TimeSpan.FromMinutes(3);

        static readonly TimeSpan AskTimeout = TimeSpan.FromSeconds(10);

        /// <summary>How long a start with an update to install waits for the
        /// helper's socket. The two start side by side, and a helper that fails
        /// starts again after 5 seconds
        /// (padforge-embedded-update.service). Until then the box presents no
        /// controller.</summary>
        internal static TimeSpan HelperPatience { get; set; } = TimeSpan.FromSeconds(20);

        /// <summary>StartHelper (UpdateService.cs 1224-1293) for the box, for
        /// a download of this run.</summary>
        static UpdateService.IHelperHandle StartHelper(StagedUpdate staged, string expectedCommit,
            IReadOnlyList<string> relaunchArgs, CancellationToken ct)
        {
            UpdateOffer offer;
            lock (OfferLock) OfferOf.TryGetValue(staged.ExePath, out offer);
            if (offer == null) throw new UpdateVerificationException();
            return Prepare(staged, offer.IsPreRelease, offer.BuildNumber, expectedCommit, offer.DisplayVersion,
                offer.Version != null ? BuildIdentity.VersionText(offer.Version) : null, ct);
        }

        /// <summary>Has the helper read the digest of a download from the feed
        /// itself and keep it (update_helper.py, vouch). It names the build in
        /// the words that Prepare uses, and the helper compares them.</summary>
        static void Vouch(UpdateOffer offer, CancellationToken ct)
        {
            using var answer = Ask(new
            {
                op = "vouch",
                sha256 = offer.Sha256,
                asset = offer.AssetName,
                pre = offer.IsPreRelease,
                major = BuildIdentity.Version.Major,
                commit = offer.Commit ?? "",
                build = offer.BuildNumber,
                version = offer.Version != null ? BuildIdentity.VersionText(offer.Version) : "",
            }, PrepareTimeout, ct);
            ThrowIfRefused(answer.RootElement);
        }

        /// <summary>The helper takes the download and reports ready,
        /// uncommitted, once it has copied it, hashed it again, checked it
        /// against the digest it read from the feed itself and unpacked it.
        /// Commit starts the install, and Abort, or disposing it uncommitted,
        /// has the helper drop it.</summary>
        static UpdateService.IHelperHandle Prepare(StagedUpdate staged, bool pre, int build, string expectedCommit,
            string display, string version, CancellationToken ct, TimeSpan patience = default)
        {
            string file = Path.GetFileName(staged.ExePath ?? "");
            int cut = file.IndexOf('_');
            if (cut <= 0 || !PayloadName.IsMatch(file[(cut + 1)..])) throw new UpdateVerificationException();
            using var answer = Ask(new
            {
                op = "prepare",
                file,
                sha256 = staged.ExeSha256,
                asset = file[(cut + 1)..],
                pre,
                major = BuildIdentity.Version.Major,
                commit = expectedCommit ?? "",
                build,
                display = display ?? "",
                version = version ?? "",
            }, PrepareTimeout, ct, patience);
            var root = answer.RootElement;
            ThrowIfRefused(root);
            if (!root.TryGetProperty("id", out var id) || id.ValueKind != JsonValueKind.String) throw Refused(root);
            return new HelperHandle(id.GetString());
        }

        /// <summary>The helper's refusals are PadForge's (UpdateService.cs
        /// 146-184): a file that does not match its digest, a payload of
        /// another build, an address that stops in the middle or has been
        /// asked too often, or a helper that does not answer. Storage with no
        /// room is the box's own.</summary>
        static void ThrowIfRefused(JsonElement root)
        {
            if (Flag(root, "mismatch")) throw new UpdateVerificationException();
            if (Flag(root, "wrong_build")) throw new UpdateHelperException(HelperFailure.WrongBuild);
            if (Flag(root, "stalled")) throw new UpdateDownloadStalledException();
            if (Flag(root, "limited")) throw new InvalidOperationException(Strings.Instance.Update_RateLimited);
            if (Flag(root, "full")) throw new InvalidOperationException(Strings.Get("Box_Update_NoRoom"));
            if (!Flag(root, "ok")) throw Refused(root);
        }

        sealed class HelperHandle : UpdateService.IHelperHandle
        {
            readonly string _id;
            bool _committed, _stopTried, _disposed;

            internal HelperHandle(string id) => _id = id;

            public void Commit()
            {
                using var answer = Ask(new { op = "install", id = _id }, AskTimeout, CancellationToken.None);
                if (!Flag(answer.RootElement, "ok")) throw Refused(answer.RootElement);
                _committed = true;
            }

            public void Abort()
            {
                _stopTried = true;
                Drop();
            }

            public void Dispose()
            {
                if (_disposed) return;
                _disposed = true;
                if (!_committed && !_stopTried) Drop();
            }

            void Drop()
            {
                try { using var _ = Ask(new { op = "discard", id = _id }, AskTimeout, CancellationToken.None); }
                catch (Exception) { }
            }
        }

        static bool Flag(JsonElement root, string name) =>
            root.ValueKind == JsonValueKind.Object && root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.True;

        /// <summary>The helper's own reason, shown as PadForge shows a reason
        /// from Windows (FailureText, UpdateController.cs 282-296), or its
        /// silence.</summary>
        static Exception Refused(JsonElement root) =>
            root.ValueKind == JsonValueKind.Object && root.TryGetProperty("error", out var e) && e.ValueKind == JsonValueKind.String
                ? new InvalidOperationException(e.GetString())
                : new UpdateHelperException(HelperFailure.NoAnswer);

        /// <summary>One request to the update helper and its answer, each one
        /// line of JSON, as the page server asks the setup helper
        /// (PageServer.cs, AskHelper). A helper that is not there, does not
        /// answer in time or answers with no JSON is PadForge's helper that
        /// never reported ready (HelperFailure.NoAnswer). One that is not
        /// there gets <paramref name="patience"/> to come.</summary>
        static JsonDocument Ask(object request, TimeSpan timeout, CancellationToken ct, TimeSpan patience = default)
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(timeout);
            try
            {
                using var socket = Connect(patience, cts.Token);
                using var stream = new NetworkStream(socket, ownsSocket: false);
                byte[] line = [.. JsonSerializer.SerializeToUtf8Bytes(request), (byte)'\n'];
                stream.WriteAsync(line, cts.Token).AsTask().GetAwaiter().GetResult();
                using var answer = new MemoryStream();
                var buffer = new byte[4096];
                while (answer.Length <= 65536)
                {
                    int n = stream.ReadAsync(buffer, cts.Token).AsTask().GetAwaiter().GetResult();
                    if (n == 0) break;
                    answer.Write(buffer, 0, n);
                    if (buffer[n - 1] == (byte)'\n') break;
                }
                return JsonDocument.Parse(answer.ToArray());
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex) when (ex is OperationCanceledException or SocketException or IOException or JsonException)
            {
                throw new UpdateHelperException(HelperFailure.NoAnswer);
            }
        }

        /// <summary>The helper's socket is not there before the helper has
        /// started, refuses until it listens and is closed to the box's user
        /// until the helper has opened it to them (update_helper.py,
        /// serve).</summary>
        static Socket Connect(TimeSpan patience, CancellationToken ct)
        {
            long from = Environment.TickCount64;
            while (true)
            {
                var socket = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
                try
                {
                    socket.ConnectAsync(new UnixDomainSocketEndPoint(HelperSocket), ct).AsTask().GetAwaiter().GetResult();
                    return socket;
                }
                catch (Exception e)
                {
                    socket.Dispose();
                    if (e is not SocketException || Environment.TickCount64 - from >= patience.TotalMilliseconds) throw;
                }
                Task.Delay(100, ct).GetAwaiter().GetResult();
            }
        }

        // ---------------------------------------------
        //  After an install
        // ---------------------------------------------

        static IReadOnlyList<string> s_launchArgs;

        /// <summary>App.StartupArgs for the controller (UpdateController.cs
        /// 85), read once. PadForge's helper starts the new copy with
        /// --updated (UpdateService.cs 312 and 1655), and a launch whose
        /// pending install did not finish sets LastPendingFailure (1036,
        /// 1104-1118). On the box the helper starts no program: install.sh
        /// starts the box again, or the helper does when install.sh fails, so
        /// the box reads the helper's last attempt once and says which of the
        /// two it was: updated when this build is the one the attempt named
        /// (IsAttempted), else not finished.</summary>
        static IReadOnlyList<string> LaunchArgs()
        {
            if (s_launchArgs != null) return s_launchArgs;
            s_launchArgs = Array.Empty<string>();
            try
            {
                if (!File.Exists(AttemptFile)) return s_launchArgs;
                using var doc = JsonDocument.Parse(File.ReadAllText(AttemptFile));
                var a = doc.RootElement;
                string id = Str(a, "id"), commit = Str(a, "commit"), display = Str(a, "display"), version = Str(a, "version");
                bool pre = Flag(a, "pre");
                int build = a.TryGetProperty("build", out var b) && b.ValueKind == JsonValueKind.Number && b.TryGetInt32(out int n) ? n : 0;
                if (id.Length == 0) return s_launchArgs;
                string seen = File.Exists(Acknowledged) ? File.ReadAllText(Acknowledged).Trim() : "";
                if (seen == id) return s_launchArgs;
                File.WriteAllText(Acknowledged, id + "\n");
                if (IsAttempted(pre, build, commit, version, ThisBuild)) s_launchArgs = new[] { UpdateService.UpdatedSwitch };
                else UpdateService.LastPendingFailure = display.Length > 0 ? display : id;
            }
            catch (Exception) { }
            return s_launchArgs;
        }

        /// <summary>Whether a build is the one an attempt named: a dev build
        /// by its count, a release by its version, and either by the commit
        /// where the attempt names one, by PadForge's rule (IsExpectedBuild). A
        /// release of the version that ran before names its commit, since the
        /// version alone would call an install that failed updated.</summary>
        internal static bool IsAttempted(bool pre, int build, string commit, string version, Build now) =>
            (pre ? build > 0 && build == now.Number : version.Length > 0 && version == BuildIdentity.VersionText(now.Version))
            && (commit.Length == 0 || UpdateService.IsExpectedBuild(commit, now.CommitSha, now.Commit));

        static string Str(JsonElement o, string name) =>
            o.ValueKind == JsonValueKind.Object && o.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";
    }
}

namespace PadForge
{
    internal sealed partial class MainWindowServices
    {
        /// <summary>The controller's way out once the helper has the
        /// install (UpdateController.cs 657-670). MainWindow closes
        /// PadForge, since its helper waits for that (MainWindow.xaml.cs
        /// 2764-2768). The box's helper runs install.sh, which stops the
        /// box and starts it again, so the box runs on until then. That
        /// takes most of a minute on a Raspberry Pi 4, and the card says so
        /// meanwhile.</summary>
        private void ExitForUpdate() =>
            _viewModel.Settings.SetUpdateStatus(() => BoxModel.PlatformWords.Of("Box_Update_Installing"));
    }
}
