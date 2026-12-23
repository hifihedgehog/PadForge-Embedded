// The part of CoreCheck --play that is the page itself: whether the box has
// every file that PadForge's Remote Play page names, and that no header of the
// page takes away what it needs.
//
// The page is PadForge's and may name one more script with any version. The box
// serves only the files it knows of (BoxPlay.IsRoute) and only those that are
// built into it (BoxModel.csproj). So this check asks for the page as a
// browser does, and then for each file that it names, for those that these
// name, and so on. What the box adds to the page of its own lies in its web
// folder (PageServer.cs), which stands beside the program or in it.
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text.RegularExpressions;
using BoxModel;
using PadForge.Services.RemotePlay;

static partial class PlayCheck
{
    /// <summary>The box's answers for Remote Play on a port of this program
    /// (PageServer.Handle), without the access code in front of them.</summary>
    sealed class Door : IDisposable
    {
        readonly dynamic _listener;
        internal readonly Uri Address;

        internal Door()
        {
            using (var free = new TcpListener(IPAddress.Loopback, 0))
            {
                free.Start();
                Address = new Uri($"http://127.0.0.1:{((IPEndPoint)free.LocalEndpoint).Port}/");
            }
            // The box has an HttpListener of its own (BoxHttpListener.csproj),
            // and this program is compiled against .NET's.
            var serve = typeof(BoxPlay).GetMethod("Serve", BindingFlags.Instance | BindingFlags.NonPublic);
            _listener = Activator.CreateInstance(serve.GetParameters()[0].ParameterType.Assembly.GetType("System.Net.HttpListener", true));
            _listener.Prefixes.Add(Address.ToString());
            _listener.Start();
            _ = Answer(serve, new BoxPlay(() => null, default));
        }

        async Task Answer(MethodInfo serve, BoxPlay play)
        {
            while (true)
            {
                dynamic ctx;
                try { ctx = await _listener.GetContextAsync(); }
                catch (Exception) { return; }
                string path = ctx.Request.Url.AbsolutePath;
                if (BoxPlay.IsRoute(path)) await (Task)serve.Invoke(play, [(object)ctx, path, default(CancellationToken)]);
                else
                {
                    if (OfTheBox(path) is { } file)
                    {
                        if (file.EndsWith(".js", StringComparison.Ordinal)) ctx.Response.ContentType = "text/javascript";
                        byte[] bytes = File.ReadAllBytes(file);
                        ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
                    }
                    else ctx.Response.StatusCode = 404;
                    ctx.Response.Close();
                }
            }
        }

        /// <summary>A file of the box's own pages, or null.</summary>
        static string OfTheBox(string path)
            => new[] { "web", "../web" }.Select(folder => Path.Join(AppContext.BaseDirectory, folder, path)).FirstOrDefault(File.Exists);

        public void Dispose() => _listener.Close();
    }

    /// <summary>What a page, a script or a style sheet names: an address in
    /// quotes that begins with a slash, the target of a tag, and what a style
    /// sheet takes in.</summary>
    static IEnumerable<string> Names(string text)
        => Regex.Matches(text, """["'`](/[A-Za-z][\w./-]*)|\b(?:src|href)\s*=\s*["']([^"'#]+)["']|\burl\(\s*["']?([^"')]+)|@import\s+["']([^"']+)["']""")
            .Select(m => m.Groups.Cast<Group>().Skip(1).First(g => g.Success).Value)
            .Where(name => !name.StartsWith("data:"));

    /// <summary>The files that a page needs and the box does not have. An address
    /// anywhere else counts as one: the box's network may lead nowhere.</summary>
    static async Task<string> Missing(HttpClient browser, Uri box, string html)
    {
        var missing = new SortedSet<string>(StringComparer.Ordinal);
        var seen = new HashSet<Uri>();
        var open = new Queue<(Uri From, string Text)>([(new Uri(box, RemotePlayWeb.RoutePath), html)]);
        while (open.TryDequeue(out var one))
            foreach (string name in Names(one.Text))
            {
                var file = new Uri(one.From, name);
                // The page's own address and its two sockets are no files.
                if (file.AbsolutePath is RemotePlayWeb.RoutePath or RemotePlayWeb.TalkPath or RemotePlayWeb.PadPath || !seen.Add(file)) continue;
                if (file.Authority != box.Authority)
                {
                    missing.Add(name);
                    continue;
                }
                using var answer = await browser.GetAsync(file);
                if (answer.StatusCode != HttpStatusCode.OK) missing.Add(name);
                else if (answer.Content.Headers.ContentType?.MediaType is { } type && (type.Contains("javascript") || type == "text/css"))
                    open.Enqueue((file, await answer.Content.ReadAsStringAsync()));
            }
        Is($"{seen.Count} files are named", seen.Count > 5);
        return missing.Count == 0 ? "none" : string.Join(" ", missing);
    }

    static async Task WhatThePageLoads()
    {
        using var door = new Door();
        using var browser = new HttpClient();
        using var page = await browser.GetAsync(new Uri(door.Address, RemotePlayWeb.RoutePath));
        string html = await page.Content.ReadAsStringAsync();
        Is("the page is there", page.StatusCode == HttpStatusCode.OK && html.Contains("play_client.js"));
        Is("files that it names and the box does not have", await Missing(browser, door.Address, html), "none");
        Is("the same for a page that names some more", await Missing(browser, door.Address,
                html + "<script src=\"/js/not_there.js\"></script><link href='css/nor_this.css'><script src=\"https://10.42.0.9/x.js\"></script>"),
            "/js/not_there.js css/nor_this.css https://10.42.0.9/x.js");

        // Full screen, a held mouse pointer and held keys are the page's by
        // right, unless a header takes them away.
        Is("no header takes anything from the page", !page.Headers.Contains("Permissions-Policy") && !page.Headers.Contains("Feature-Policy")
            && !page.Headers.Contains("Content-Security-Policy"));
        Is("and it stands in no frame, where it would need them given", page.Headers.GetValues("X-Frame-Options").Single(), "DENY");
    }
}
