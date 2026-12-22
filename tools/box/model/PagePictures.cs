// The pictures the box decodes or draws that the page shows: the icon
// picker's tiles, a menu cell's icon and a controller's 2D art. The
// page cannot read the box's ImageSource, so a member that holds one goes
// out as an address (Graph.cs, Members.Pictures), and the page server
// answers the address with the picture as a PNG (PageServer.PicturePath).
// The address holds a random key and nothing of the picture's file or
// reference, so it answers for the pictures the box gave out alone. The PNG
// is written when a page asks for it, on the page server's thread, since the
// icon picker can hold 4,096 thumbnails (IconPicker.xaml.cs 126) and a page
// asks only for those it shows.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using SkiaSharp;

namespace BoxModel;

/// <summary>A layer of a controller's 2D art as the page draws it
/// (LiveArt.Layer, LiveArt.cs 38): what drives it, its button's place in
/// ControllerModelView.ButtonRoles or -1, whether its control is on the left,
/// its picture's address, and its place on the card's picture in the units of
/// the art's Width and Height.</summary>
public sealed record PageArtLayer(string Kind, int Bit, bool Left, string Picture, double X, double Y, double Width, double Height);

static class PagePictures
{
    // A picture's key lives as long as the picture, and a key does not keep
    // its picture alive: the lines that made the picture do.
    static readonly ConditionalWeakTable<BitmapSource, string> s_keys = new();
    static readonly ConcurrentDictionary<string, WeakReference<BitmapSource>> s_pictures = new(StringComparer.Ordinal);
    static int s_added;

    /// <summary>The address of a picture, the same one each time it is asked
    /// for, or null for none, for a picture whose pixels can still change,
    /// and on a box that decodes and draws none (BoxPictures.Ready).</summary>
    internal static string UrlOf(ImageSource source) =>
        source is BitmapSource { IsFrozen: true } bitmap && BoxPictures.Ready
            ? PageServer.PicturePath + s_keys.GetValue(bitmap, Add) : null;

    static string Add(BitmapSource bitmap)
    {
        // The keys of pictures that are gone are dropped now and then.
        if (Interlocked.Increment(ref s_added) % 256 == 0)
            foreach (var gone in s_pictures.Where(p => !p.Value.TryGetTarget(out _)).ToList())
                s_pictures.TryRemove(gone);
        string key = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        s_pictures[key] = new WeakReference<BitmapSource>(bitmap);
        return key;
    }

    /// <summary>The layers of an art in the order they are drawn.</summary>
    internal static IReadOnlyList<PageArtLayer> Layers(PadForge.Models2D.LiveArt art) =>
        art.Layers.Select(l => new PageArtLayer(l.Kind.ToString(), l.Bit, l.Left, UrlOf(l.Picture),
            l.Place.X, l.Place.Y, l.Place.Width, l.Place.Height)).ToList();

    /// <summary>The picture a key names as a PNG, or null when the box gave
    /// out no such key, the picture is gone, or no PNG can be written from
    /// it.</summary>
    internal static byte[] PngOf(string key)
    {
        if (string.IsNullOrEmpty(key) || !s_pictures.TryGetValue(key, out var held) || !held.TryGetTarget(out var bitmap)) return null;
        // Each pixel as its difference from the one before it, at zlib's
        // fastest level, since a page asks for the theme builder's picture
        // again at each step of its slider. On a Pi 400 such a picture takes
        // 58 to 163 ms this way and 202 to 476 ms under the library's own
        // options, in a file 6 to 31 percent larger.
        try { return BoxPictures.EncodePng(bitmap, new SKPngEncoderOptions(SKPngEncoderFilterFlags.Sub, 1)); }
        catch (NotSupportedException) { return null; }
    }
}
