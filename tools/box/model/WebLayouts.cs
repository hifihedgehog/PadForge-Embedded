// The page's layout requests. GET /api/hits is the box's own (ServeHits).
// GET /api/layout is PadForge's, which PadForge's 2D drawing
// asks for a controller's layout (WebAssets/js/layout_view.js 84-103,
// fetchLayout), answered by PadForge's own ServeLayoutApi
// (WebControllerServer.cs 2522-2648 at bb59658c8) as PadForge's web server routes it
// (979-983). The box's page draws the controller page's 2D view, Home's
// cards and Devices' pictures with it. The server here is one the box
// holds for the page and never starts: ServeLayoutApi reads nothing of its
// server but the image cache, which a start fills first (PrepareEndpoint,
// 375-381) and which is filled here by the same lines. PadForge's members
// are private and reached by name, as the box reaches HIDMaestro's
// (shims/BoundaryHidMaestro.cs).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using System.Windows;
using PadForge.Common.Themes;
using PadForge.Models2D;
using PadForge.Services;
using PadForge.Views;

namespace BoxModel;

static class WebLayouts
{
    static readonly System.Lazy<WebControllerServer> s_server = new(Make);

    /// <summary>Answers one layout request with PadForge's handler, which
    /// writes and closes the response. PadForge's Web Controller offers no
    /// DualShock 3, so its handler answers that one with the Xbox 360's
    /// layout (ResolveLayout, 2402-2409). The controller page's 2D view and
    /// the pictures draw it (ControllerModel2DView.xaml.cs 289-293,
    /// StagePictures.cs 257), so it is answered here.</summary>
    public static void Serve(HttpListenerContext ctx)
    {
        if (string.Equals(ctx.Request.QueryString["type"]?.Trim(), "ds3", StringComparison.OrdinalIgnoreCase)) ServeDualShock3(ctx);
        else ServeLayoutApi(s_server.Value, ctx);
    }

    /// <summary>The DualShock 3's layout in the handler's form (2556-2614),
    /// without the input codes, which the Web Controller's own pages
    /// read.</summary>
    static void ServeDualShock3(HttpListenerContext ctx)
    {
        try
        {
            var json = JsonSerializer.SerializeToUtf8Bytes(new
            {
                baseWidth = DualShock3Layout.BaseWidth,
                baseHeight = DualShock3Layout.BaseHeight,
                basePath = DualShock3Layout.BasePath,
                stickMaxTravel = DualShock3Layout.StickMaxTravel,
                baseDrawsTriggers = false,
                overlays = DualShock3Layout.Overlays.Select(o => new
                {
                    image = "2DModels/DS3/" + o.ImageFile,
                    target = o.TargetName,
                    type = o.ElementType switch
                    {
                        OverlayElementType.Trigger => "trigger",
                        OverlayElementType.TriggerBase => "triggerBase",
                        OverlayElementType.StickRing => "stickRing",
                        OverlayElementType.StickClick => "stickClick",
                        OverlayElementType.Touchpad => "touchpad",
                        OverlayElementType.Decal => "decal",
                        _ => "button",
                    },
                    x = o.X,
                    y = o.Y,
                    w = o.Width,
                    h = o.Height,
                }),
                finishes = Array.Empty<string>(),
            });
            ctx.Response.ContentType = "application/json; charset=utf-8";
            ctx.Response.ContentLength64 = json.Length;
            ctx.Response.OutputStream.Write(json, 0, json.Length);
            ctx.Response.Close();
        }
        catch
        {
            try { ctx.Response.Close(); } catch { }
        }
    }

    /// <summary>Answers GET /api/hits?type=FOLDER, a route of the box's own:
    /// where the 2D view's controls take a click, which PadForge's layout
    /// answer leaves out. The type is the drawing's folder, whose controls
    /// are the ones BuildCanvas puts on it (ControllerModel2DView.xaml.cs
    /// 287-349). A control's outline is its HitPath, polygons of points from
    /// 0 to 1 over its own box (BuildHitGeometry, 727-753), and a control
    /// without one takes clicks in its whole box. touchpad is the art of a
    /// one-pad drawing's click (TouchpadClickSprite, 604-613), or null.
    /// </summary>
    public static void ServeHits(HttpListenerContext ctx)
    {
        try
        {
            string folder = ctx.Request.QueryString["type"]?.Trim() ?? "";
            string sprite = ControllerModel2DView.TouchpadClickSprite(folder);
            var paths = new Dictionary<string, string>();
            foreach (var o in ControllerModel2DView.OverlaysOf(folder))
                if (!string.IsNullOrEmpty(o.HitPath)) paths[o.TargetName] = o.HitPath;
            var json = JsonSerializer.SerializeToUtf8Bytes(new
            {
                paths,
                touchpad = sprite == null ? null : "2DModels/" + folder + "/" + sprite,
            });
            ctx.Response.ContentType = "application/json; charset=utf-8";
            ctx.Response.ContentLength64 = json.Length;
            ctx.Response.OutputStream.Write(json, 0, json.Length);
            ctx.Response.Close();
        }
        catch
        {
            try { ctx.Response.Close(); } catch { }
        }
    }

    /// <summary>Answers a request for a file of PadForge's web pages as its
    /// server does (WebControllerServer.ServeStaticFile): the scripts, the
    /// style sheets in the theme's colors, and the mark beside the pages'
    /// names.</summary>
    public static void ServeFile(HttpListenerContext ctx) => ServeStaticFile(s_server.Value, ctx);

    /// <summary>Answers with PadForge's Remote Play page, as its server does
    /// (WriteOwnPage), in the theme's colors and with one script of the box's
    /// behind its own, which loads the page again after an update
    /// (web/shell/play-build.js). The script and the answer's header name the
    /// program's build. The page has no cookie: PadForge knows a browser by
    /// one, and the box by its own (PageServer.cs).</summary>
    public static void ServePlayPage(HttpListenerContext ctx)
    {
        using var file = new StreamReader(typeof(WebControllerServer).Assembly.GetManifestResourceStream("PadForge.WebAssets.play.html"), Encoding.UTF8);
        const string end = "</body>";
        string page = file.ReadToEnd().Replace(end, $"<script src=\"/shell/play-build.js\" data-build=\"{PageWords.Build}\"></script>\n{end}", StringComparison.Ordinal);
        ctx.Response.Headers[PageServer.BuildHeader] = PageWords.Build;
        WritePrivate(null, ctx.Response, 200, "text/html; charset=utf-8", WebThemeSheet.Dress("/play.html", Encoding.UTF8.GetBytes(page)), null);
    }

    /// <summary>A file that PadForge's web server gives a phone, with the
    /// sentence that takes PadForge for a program on a PC in words that hold
    /// here too (WebAssets/gamepad.html 39). The server's copy calls it
    /// (lines.json, WebControllerServer.cs).</summary>
    internal static byte[] ForPhone(string path, byte[] file) => path != "/gamepad.html" ? file
        : Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(file).Replace("sees it as a controller on the PC.", "sees it as a controller."));

    static WebControllerServer Make()
    {
        // The constructor starts nothing (WebControllerServer.cs 86-105 at bb59658c8).
        var server = new WebControllerServer();
        // PrepareEndpoint's statements for the cache (375-381).
        Dictionary<string, byte[]> cache = null;
        if (Application.Current?.Dispatcher != null)
            Application.Current.Dispatcher.Invoke(() => cache = LoadImageCache(null));
        else
            cache = LoadImageCache(null);
        ImageCache(server) = cache;
        return server;
    }

    [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "ServeLayoutApi")]
    static extern void ServeLayoutApi(WebControllerServer server, HttpListenerContext ctx);

    [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "ServeStaticFile")]
    static extern void ServeStaticFile(WebControllerServer server, HttpListenerContext ctx);

    // A static member: the first argument names its type and is not read.
    [UnsafeAccessor(UnsafeAccessorKind.StaticMethod, Name = "WritePrivate")]
    static extern void WritePrivate(WebControllerServer type, HttpListenerResponse response, int status, string contentType, byte[] bytes, string setCookie);

    [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_imageCache")]
    static extern ref Dictionary<string, byte[]> ImageCache(WebControllerServer server);

    // LoadImageCache (2121-2171), a static member: the first argument
    // names its type and is not read.
    [UnsafeAccessor(UnsafeAccessorKind.StaticMethod, Name = "LoadImageCache")]
    static extern Dictionary<string, byte[]> LoadImageCache(WebControllerServer type);
}
