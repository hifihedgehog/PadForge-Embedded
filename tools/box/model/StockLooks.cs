// The dictionaries PadForge's App.xaml merges into the application's
// resources, in its order (App.xaml 16-285): WPF UI's theme dictionary
// (ThemesDictionary, Dark at the start, 17), its controls dictionary
// (ControlsDictionary, 18), then PadForge's own. The box loads no XAML, so
// their colors and brushes come from StockLooks.g.cs, which stocklooks.py
// makes from those files. EmberTheme's colors go over them in the
// application's own entries, and lookup takes those first, then the merged
// dictionaries from the last to the first (ResourceDictionary.cs 492-524,
// dotnet/wpf, MIT). So where EmberTheme takes its colors off on Light
// (EmberTheme.cs 299-305), WPF UI's light ones show, as on Windows.
using System.Windows;
using System.Windows.Media;
using Wpf.Ui.Appearance;

namespace BoxModel;

internal static partial class StockLooks
{
    static ResourceDictionary s_theme;

    /// <summary>Merges the dictionaries into the application's resources,
    /// as App.xaml's InitializeComponent does when PadForge's App is
    /// made.</summary>
    internal static void Load(ResourceDictionary resources)
    {
        s_theme = Made(Dark);
        resources.MergedDictionaries.Add(s_theme);
        resources.MergedDictionaries.Add(Made(Controls));
        foreach (var fill in AppMerged) resources.MergedDictionaries.Add(Made(fill));
        AppOwn(resources);
    }

    /// <summary>WPF UI's swap of the theme dictionary for a theme's
    /// (ApplicationThemeManager.cs 85-109, lepoco/wpfui, MIT). WPF UI keeps
    /// the dictionary in place for Unknown (80-83). The box carries no high
    /// contrast dictionary, and the box never asks for one: PadForge does
    /// only under Windows' high contrast (ThemeManager.cs 302 and 316).</summary>
    internal static void Swap(ApplicationTheme theme)
    {
        var app = Application.Current;
        if (app == null || s_theme == null) return;
        System.Action<ResourceDictionary> fill = theme switch
        {
            ApplicationTheme.Dark => Dark,
            ApplicationTheme.Light => Light,
            _ => null,
        };
        if (fill == null) return;
        var merged = app.Resources.MergedDictionaries;
        int at = merged.IndexOf(s_theme);
        if (at < 0) return;
        s_theme = Made(fill);
        merged[at] = s_theme;
    }

    static ResourceDictionary Made(System.Action<ResourceDictionary> fill)
    {
        var d = new ResourceDictionary();
        fill(d);
        return d;
    }

    static Color C(uint argb) => Color.FromArgb((byte)(argb >> 24), (byte)(argb >> 16), (byte)(argb >> 8), (byte)argb);

    static SolidColorBrush B(uint argb, double opacity = 1) => new(C(argb)) { Opacity = opacity };

    /// <summary>A brush whose Color is {DynamicResource key}, or a
    /// StaticResource its file does not hold: it takes the key's color in
    /// force each time it is read.</summary>
    static SolidColorBrush F(string key, double opacity = 1) => new(key) { Opacity = opacity };

    static LinearGradientBrush L(BrushMappingMode mode, Point start, Point end, double opacity, params (uint Argb, double Offset)[] stops)
    {
        var brush = new LinearGradientBrush { MappingMode = mode, StartPoint = start, EndPoint = end, Opacity = opacity };
        foreach (var (argb, offset) in stops) brush.GradientStops.Add(new GradientStop(C(argb), offset));
        return brush;
    }

    static RadialGradientBrush Q(BrushMappingMode mode, Point center, Point origin, double radiusX, double radiusY, double opacity, params (uint Argb, double Offset)[] stops)
    {
        var brush = new RadialGradientBrush { MappingMode = mode, Center = center, GradientOrigin = origin, RadiusX = radiusX, RadiusY = radiusY, Opacity = opacity };
        foreach (var (argb, offset) in stops) brush.GradientStops.Add(new GradientStop(C(argb), offset));
        return brush;
    }
}
