// The look in force on the box, which the page draws in. PadForge puts a look
// on in one place, ThemeManager.Apply (ThemeManager.cs 280-328): WPF UI's
// theme for the pick, EmberTheme's colors over it and a theme file's over
// those, then Applied. On Windows every element that takes a color by its key
// (DynamicResource) draws again then. The page's sheets take the same keys as
// CSS variables (web/shell/shell.css), so the box sends the
// theme and every color the application's resources answer for, and the page
// sets its variables from them (web/shell/look.js). A look is one value, read
// when ThemeManager raises Applied, which the root sends as one change
// (PageRoot.Look): PadForge puts the whole look on as one change
// (ThemeManager.cs 289-322), and the page draws no step between two looks.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Media;
using PadForge.Common.Themes;
using Wpf.Ui.Appearance;

namespace BoxModel;

public sealed class PageLook
{
    /// <summary>The look in force now.</summary>
    internal static PageLook Now()
    {
        byte[] bytes = ThemeManager.Current?.PictureBytes;
        string key = ThemePictures.KeyOf(bytes);
        ThemePictures.OfferLook(key, bytes);
        return new()
        {
            Theme = ApplicationThemeManager.GetAppTheme().ToString(),
            Colors = Read(),
            Picture = key != null ? PageServer.ThemePicturePath + key : PagePictures.UrlOf(ThemeManager.Picture),
        };
    }

    /// <summary>The theme WPF UI has on (Dark, Light or HighContrast), which
    /// decides whether PadForge's window shows its steel ground
    /// (MainWindow.xaml.cs 8139-8146).</summary>
    public string Theme { get; init; }

    /// <summary>Every color and brush the application's resources hold, by
    /// key, in key order, each as lookup answers for its key: the
    /// application's own entry first, then its merged dictionaries from the
    /// last to the first (ResourceDictionary.cs 492-524, dotnet/wpf,
    /// MIT).</summary>
    public IList<LookColor> Colors { get; init; }

    /// <summary>The address of the picture ThemeBackdrop shows under every
    /// page, ThemeManager.Picture (ThemeManager.cs 102, ThemeBackdrop.cs 86
    /// and 114), or null for none. That is the picture of the theme in
    /// force, which ThemeFile decodes from the bytes its file holds
    /// (ThemeFile.cs 51 and 75-86). The box decodes it too
    /// (shims/BoxPictures.cs), for Home's engine card, and sends the page no
    /// pixels: the page fetches the bytes from the page server and its
    /// browser decodes them, as it does for the gallery's tiles
    /// (ThemeGallery.cs, ThemePictures). A picture the builder has just
    /// composed and not written to a file (ThemeBuilderDialog.xaml.cs
    /// 594-604, ThemeFile.cs 88-96) goes out as the box composed it
    /// (PagePictures.cs). A picture only a decoder of Windows' takes, such
    /// as a TIFF, has no address. A kept game look's picture is read from
    /// its stored bytes (GameLooks.cs 123-136).</summary>
    public string Picture { get; init; }

    static IList<LookColor> Read()
    {
        var res = Application.Current?.Resources;
        if (res == null) return Array.Empty<LookColor>();
        var keys = new SortedSet<string>(StringComparer.Ordinal);
        void Collect(ResourceDictionary dictionary)
        {
            foreach (object key in dictionary.Keys)
                if (key is string name) keys.Add(name);
            foreach (var merged in dictionary.MergedDictionaries) Collect(merged);
        }
        Collect(res);
        return keys.Select(key => LookColor.Of(key, res[key])).Where(c => c != null).ToList();
    }
}

/// <summary>One color of the look. Value is a Color's, or a solid brush's
/// with the brush's Opacity in its alpha, as EmberTheme reads what a brush
/// shows (EmberTheme.cs 323-331). Stops are a gradient brush's, in order, and
/// its Value is empty. A color is #RRGGBB, with the alpha after it when it is
/// not opaque, as CSS reads it.</summary>
public sealed class LookColor
{
    public string Key { get; init; }
    public string Value { get; init; }
    public IList<LookStop> Stops { get; init; }

    internal static LookColor Of(string key, object value) => value switch
    {
        Color c => new LookColor { Key = key, Value = Css(c) },
        SolidColorBrush b => new LookColor { Key = key, Value = Css(Faded(b.Color, b.Opacity)) },
        GradientBrush g => new LookColor
        {
            Key = key,
            Stops = g.GradientStops.Select(s => new LookStop { Color = Css(Faded(s.Color, g.Opacity)), Offset = s.Offset }).ToList(),
        },
        _ => null,
    };

    static Color Faded(Color c, double opacity) => opacity >= 1 ? c
        : Color.FromArgb((byte)Math.Round(c.A * Math.Max(0, opacity)), c.R, c.G, c.B);

    internal static string Css(Color c) => c.A == 255
        ? $"#{c.R:X2}{c.G:X2}{c.B:X2}"
        : $"#{c.R:X2}{c.G:X2}{c.B:X2}{c.A:X2}";
}

public sealed class LookStop
{
    public string Color { get; init; }
    public double Offset { get; init; }
}
