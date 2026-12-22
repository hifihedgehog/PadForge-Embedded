// The page's layout requests: GET /api/layout, which PadForge's 2D drawing
// asks for a controller's layout (WebAssets/js/layout_view.js 84-103,
// fetchLayout), answered by PadForge's own ServeLayoutApi
// (WebControllerServer.cs 2522-2648) as PadForge's web server routes it
// (979-983). The box's page draws the controller page's 2D view, Home's
// cards and Devices' pictures with it. The server here is one the box
// holds for the page and never starts: ServeLayoutApi reads nothing of its
// server but the image cache, which a start fills first (PrepareEndpoint,
// 375-381) and which is filled here by the same lines. PadForge's members
// are private and reached by name, as the box reaches HIDMaestro's
// (shims/BoundaryHidMaestro.cs).
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Windows;
using PadForge.Models2D;
using PadForge.Services;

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

    static WebControllerServer Make()
    {
        // The constructor starts nothing (WebControllerServer.cs 86-105).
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

    [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_imageCache")]
    static extern ref Dictionary<string, byte[]> ImageCache(WebControllerServer server);

    // LoadImageCache (2121-2171), a static member: the first argument
    // names its type and is not read.
    [UnsafeAccessor(UnsafeAccessorKind.StaticMethod, Name = "LoadImageCache")]
    static extern Dictionary<string, byte[]> LoadImageCache(WebControllerServer type);
}
