// The look in force on the box, which the page draws in. PadForge puts a look
// on in one place, ThemeManager.Apply (ThemeManager.cs 296-347): WPF UI's
// theme for the pick, EmberTheme's colors over it and a theme file's over
// those, then Applied. On Windows every element that takes a color by its key
// (DynamicResource) draws again then. The page's sheets take the same keys as
// CSS variables (web/shell/shell.css), so the box sends the
// theme and every color the application's resources answer for, and the page
// sets its variables from them (web/shell/look.js). The look
// goes out again each time ThemeManager raises Applied.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Media;
using Wpf.Ui.Appearance;

namespace BoxModel;

public sealed class PageLook : INotifyPropertyChanged
{
    public event PropertyChangedEventHandler PropertyChanged;

    public PageLook()
    {
        PadForge.Common.Themes.ThemeManager.Applied += (_, _) =>
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(null));
    }

    /// <summary>The theme WPF UI has on (Dark, Light or HighContrast), which
    /// decides whether PadForge's window shows its steel ground
    /// (MainWindow.xaml.cs 8061-8068).</summary>
    public string Theme => ApplicationThemeManager.GetAppTheme().ToString();

    /// <summary>Every color and brush the application's resources hold, by
    /// key, in key order, each as lookup answers for its key: the
    /// application's own entry first, then its merged dictionaries from the
    /// last to the first (ResourceDictionary.cs 492-524, dotnet/wpf,
    /// MIT).</summary>
    public IList<LookColor> Colors
    {
        get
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
}

/// <summary>One color of the look. Value is a Color's, or a solid brush's
/// with the brush's Opacity in its alpha, as EmberTheme reads what a brush
/// shows (EmberTheme.cs 322-330). Stops are a gradient brush's, in order, and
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
