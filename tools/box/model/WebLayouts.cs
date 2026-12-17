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
using System.Collections.Generic;
using System.Net;
using System.Runtime.CompilerServices;
using System.Windows;
using PadForge.Services;

namespace BoxModel;

static class WebLayouts
{
    static readonly System.Lazy<WebControllerServer> s_server = new(Make);

    /// <summary>Answers one layout request with PadForge's handler, which
    /// writes and closes the response.</summary>
    public static void Serve(HttpListenerContext ctx) => ServeLayoutApi(s_server.Value, ctx);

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
