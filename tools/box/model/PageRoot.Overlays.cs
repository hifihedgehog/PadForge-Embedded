// The Extras page's Crosshair and Screen Overlay, which show on the box's own
// display (shims/BoxOverlays.cs). On Windows a person sees both over their own
// desktop, and moves and sizes an overlay there with the mouse. The box's
// display has no mouse, so the page draws where each overlay stands and sets
// its place and its size.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using BoxModel.Channel;
using PadForge.Common;
using PadForge.Controls;
using PadForge.Services;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel
{
    public sealed partial class PageRoot
    {
        /// <summary>The box's display, for the page of the Screen Overlays and
        /// of the crosshairs.</summary>
        public OverlayStage OverlayStage { get; private set; }

        partial void StartOverlays() => OverlayStage = new OverlayStage(_main.Dashboard);

        partial void ConfigureOverlays(GraphWriter gw)
        {
            // Browse... beside an Image crosshair's picture:
            // CrosshairPicture_Click, whose file dialog answers with the file
            // the page posted, and Cancel without one. The settings keep the
            // picture's path, so the box keeps the file (WithKeptPicture).
            // The picture it replaces stays, since a profile may name it.
            // arg: { "tokens" }, the file the page posted.
            _extrasPage ??= new ExtrasPage { DataContext = _main.Dashboard };
            Add(gw, typeof(CrosshairItem), "CrosshairPicture_Click", (o, a, _) =>
            {
                var item = (CrosshairItem)o;
                WithKeptPicture(a, () => _extrasPage.CrosshairPicture(item),
                    file => item.ImagePath.Length > 0 && IconPackageManager.ResolvePath(item.ImagePath) == file);
            });
            // An overlay's new place and size, all at once, so that it never
            // stands at half of a change. arg: { "left", "top", "width",
            // "height" }, in the pixels of OverlayStage.
            Add(gw, typeof(ScreenOverlayItem), "PlaceOnDisplay", (o, a, _) =>
            {
                if (Pixels(a, "left", out int left) && Pixels(a, "top", out int top) && Pixels(a, "width", out int width) && Pixels(a, "height", out int height))
                    OverlayStage.Place((ScreenOverlayItem)o, left, top, width, height);
            });
            // The size has a row of its own on the page, so it has a reset, and
            // Reset All on the card takes it back too. No arg.
            Add(gw, typeof(ScreenOverlayItem), "ResetSize", (o, _, _) => OverlayStage.UsualSize((ScreenOverlayItem)o));
            Add(gw, typeof(ScreenOverlayItem), "ResetAllAndSize", (o, _, _) =>
            {
                var item = (ScreenOverlayItem)o;
                item.Width = ScreenOverlayItem.DefaultWidth;
                item.Height = ScreenOverlayItem.DefaultHeight;
                item.ResetAllCommand.Execute(null);
            });
            // The page of one of the two is open. It says so every few seconds,
            // and that it closed. arg: { "key": "ScreenOverlay" or "Crosshair",
            // "open", "page": the browser page's own name }.
            Add(gw, typeof(PageRoot), "OverlayPageOpen", (_, a, _) =>
            {
                if (a.ValueKind != JsonValueKind.Object || !a.TryGetProperty("key", out var key) || key.ValueKind != JsonValueKind.String) return;
                bool open = a.TryGetProperty("open", out var o) && o.ValueKind == JsonValueKind.True;
                string page = a.TryGetProperty("page", out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : "";
                (key.GetString() switch
                {
                    "ScreenOverlay" => OverlayDesktop.OverlaysPage,
                    "Crosshair" => OverlayDesktop.CrosshairsPage,
                    _ => null,
                })?.Says(open, page);
            });
        }

        /// <summary>A number of an arg as whole pixels.</summary>
        static bool Pixels(JsonElement a, string name, out int value)
        {
            value = 0;
            if (a.ValueKind != JsonValueKind.Object || !a.TryGetProperty(name, out var v) || v.ValueKind != JsonValueKind.Number
                || !v.TryGetDouble(out double d) || !double.IsFinite(d) || Math.Abs(d) > 100000) return false;
            value = (int)Math.Round(d);
            return true;
        }
    }

    /// <summary>Where an overlay stands on the display.</summary>
    public sealed record OverlaySpot(int Number, int Left, int Top, int Width, int Height);

    /// <summary>The box's display as the page draws it, with every overlay at
    /// its place. An overlay that nobody placed yet, or whose place is not on
    /// this display, stands where its window goes
    /// (ScreenOverlay.PlaceOf).</summary>
    public sealed class OverlayStage : INotifyPropertyChanged
    {
        // While no display is on, the page places the overlays on one of the
        // size most displays have.
        const int UsualWidth = 1920, UsualHeight = 1080;

        readonly DashboardViewModel _dashboard;

        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>Whether a display is on, and the pixels of its
        /// drawing.</summary>
        public bool HasDisplay { get; private set; }
        public int Width { get; private set; } = UsualWidth;
        public int Height { get; private set; } = UsualHeight;

        /// <summary>The overlays, in the order of the page's cards.</summary>
        public IReadOnlyList<OverlaySpot> Spots { get; private set; } = [];

        internal OverlayStage(DashboardViewModel dashboard)
        {
            _dashboard = dashboard;
            // Every change of an overlay raises the list.
            dashboard.PropertyChanged += (_, e) => { if (e.PropertyName == nameof(DashboardViewModel.ScreenOverlays)) Read(); };
            var dispatcher = System.Windows.Threading.Dispatcher.CurrentDispatcher;
            OverlayDesktop.Changed += () => dispatcher.BeginInvoke(new Action(Read));
            Read();
        }

        void Read()
        {
            var display = OverlayDesktop.Display;
            bool on = !display.Empty;
            var (width, height) = on ? (display.Width, display.Height) : (UsualWidth, UsualHeight);
            bool sized = (width, height) != (Width, Height);
            (Width, Height) = (width, height);
            if (sized)
            {
                Raise(nameof(Width));
                Raise(nameof(Height));
            }
            if (on != HasDisplay)
            {
                HasDisplay = on;
                Raise(nameof(HasDisplay));
            }
            var spots = _dashboard.ScreenOverlays.Select(item =>
            {
                var place = ScreenOverlay.PlaceOf(item, width, height);
                return new OverlaySpot(item.Number, place.X, place.Y, place.Width, place.Height);
            }).ToArray();
            if (spots.SequenceEqual(Spots)) return;
            Spots = spots;
            Raise(nameof(Spots));
        }

        void Raise(string member) => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(member));

        /// <summary>Puts an overlay at a place, all of it on the display and no
        /// smaller than PadForge lets one be.</summary>
        internal void Place(ScreenOverlayItem item, int left, int top, int width, int height)
        {
            width = Math.Clamp(width, (int)ScreenOverlayItem.MinWidth, Width);
            height = Math.Clamp(height, (int)ScreenOverlayItem.MinHeight, Height);
            item.Width = width;
            item.Height = height;
            item.Left = Math.Clamp(left, 0, Width - width);
            item.Top = Math.Clamp(top, 0, Height - height);
        }

        /// <summary>An overlay back to the size of a new one. One that nobody
        /// placed stays without a place.</summary>
        internal void UsualSize(ScreenOverlayItem item)
        {
            const int width = (int)ScreenOverlayItem.DefaultWidth, height = (int)ScreenOverlayItem.DefaultHeight;
            if (OverlayPlacement.HasPlace(item.Left, item.Top))
                Place(item, (int)Math.Round(item.Left), (int)Math.Round(item.Top), width, height);
            else
                (item.Width, item.Height) = (width, height);
        }
    }

    /// <summary>A crosshair's preview on its card: PadForge's own view of it,
    /// drawn to fit the card's field. The page shows the finished picture,
    /// which lives as long as the look it was drawn from.</summary>
    static class CrosshairPreview
    {
        // The field is 176 by 112 with an edge of 1.
        const int Width = 174, Height = 110;

        static readonly ConditionalWeakTable<CrosshairData, BitmapSource> s_drawn = new();

        internal static ImageSource Of(CrosshairData look) => look != null && BoxPictures.Ready ? s_drawn.GetValue(look, Draw) : null;

        /// <summary>Twice as large with smooth edges, so that they are smooth
        /// on a phone's finer screen too. Without them the page keeps each
        /// pixel square (pages/extras-onscreen.js).</summary>
        static BitmapSource Draw(CrosshairData look) =>
            OverlayDesktop.Render(new CrosshairView { Fit = true, Look = look }, Width, Height, look.SmoothEdges ? 2 : 1);
    }
}

namespace PadForge.Views
{
    public partial class ExtrasPage
    {
        /// <summary>Browse... on a crosshair's card, whose button has the
        /// crosshair as its data (CrosshairPicture_Click, lines.json
        /// ExtrasPage.Crosshair.cs).</summary>
        internal void CrosshairPicture(CrosshairItem item)
            => CrosshairPicture_Click(new System.Windows.Controls.Button { DataContext = item }, new System.Windows.RoutedEventArgs());
    }
}
