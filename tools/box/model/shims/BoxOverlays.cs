// PadForge's crosshairs and Screen Overlays, which are windows over a game on
// a PC's desktop. The box shows them on its own display, over a PC's picture
// there, and the overlays over its first page too. PadForge's code decides what
// shows, where it goes and how it is drawn. These are the windows that code
// opens.
//
// A window draws itself on the dispatcher's thread, and only when something
// about it changed. The display's thread takes the finished picture and lays it
// on its drawing (screen/DesktopLayers.cs).
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using BoxModel;
using PadForge.Common.Crosshairs;
using PadForge.Controls;
using PadForge.Resources.Strings;
using PadForge.Services;

namespace BoxModel
{
    /// <summary>One window as it is to be seen. Nothing in it changes once it
    /// is handed over.</summary>
    internal sealed record OverlayPicture(ScreenRect Place, BitmapSource Content, double Opacity = 1)
    {
        /// <summary>What lies over the content and keeps its full strength, or
        /// null.</summary>
        internal BitmapSource Over { get; init; }
    }

    /// <summary>The windows that are up, and the display they are on. Any
    /// thread may ask.</summary>
    internal static class OverlayDesktop
    {
        private static readonly object s_gate = new();
        private static readonly List<(Window Window, OverlayPicture Picture)> s_overlays = [], s_crosshairs = [];
        private static volatile OverlayPicture[] s_overlayPictures = [], s_crosshairPictures = [];
        private static ScreenRect s_display, s_pc;

        /// <summary>The display came or went, or a PC's picture on it did. Any
        /// thread raises it, with no lock held.</summary>
        internal static event Action Changed;

        /// <summary>Has the display's thread look again, or null while there is
        /// no such thread.</summary>
        internal static volatile Action Wake;

        /// <summary>PadForge asks for a crosshair's display by its name. The box
        /// has one display. A PC's picture on it stands for the PC's own
        /// display, so a crosshair marks its center.</summary>
        internal static void Wire() => DisplayBounds.Seam = _ =>
        {
            lock (s_gate)
            {
                var r = s_pc.Empty ? s_display : s_pc;
                return new Int32Rect(r.X, r.Y, r.Width, r.Height);
            }
        };

        /// <summary>The display's drawing, or a rectangle of no size while no
        /// display is on.</summary>
        internal static ScreenRect Display { get { lock (s_gate) return s_display; } }

        /// <summary>The overlays and the crosshairs that are up, the lowest
        /// first.</summary>
        internal static OverlayPicture[] Overlays => s_overlayPictures;
        internal static OverlayPicture[] Crosshairs => s_crosshairPictures;

        /// <summary>A display is on whose drawing has this size, or none
        /// is.</summary>
        internal static void SeesDisplay(int width, int height) => Sees(new ScreenRect(0, 0, width, height), default);

        /// <summary>Where a PC's picture lies on the display, or nothing while
        /// none shows.</summary>
        internal static void SeesPicture(ScreenRect picture) => Sees(null, picture);

        private static void Sees(ScreenRect? display, ScreenRect picture)
        {
            lock (s_gate)
            {
                var on = display ?? s_display;
                if (on == s_display && picture == s_pc) return;
                (s_display, s_pc) = (on, picture);
            }
            Changed?.Invoke();
        }

        /// <summary>Shows a window's picture. A new window goes on top.</summary>
        /// <param name="raise">One that is up goes on top as well.</param>
        internal static void Put(Window window, OverlayPicture picture, bool raise)
        {
            var all = window is PadForge.Views.CrosshairOverlay ? s_crosshairs : s_overlays;
            lock (s_gate)
            {
                int at = all.FindIndex(w => ReferenceEquals(w.Window, window));
                if (at < 0) all.Add((window, picture));
                else if (!raise || at == all.Count - 1) all[at] = (window, picture);
                else
                {
                    all.RemoveAt(at);
                    all.Add((window, picture));
                }
                Publish();
            }
            Wake?.Invoke();
        }

        internal static void Remove(Window window)
        {
            lock (s_gate)
            {
                if (s_overlays.RemoveAll(w => ReferenceEquals(w.Window, window)) + s_crosshairs.RemoveAll(w => ReferenceEquals(w.Window, window)) == 0) return;
                Publish();
            }
            Wake?.Invoke();
        }

        /// <summary>A page of the browser on which somebody sets the windows
        /// up. It says every few seconds that it is open, since a browser that
        /// goes away says nothing. More than one can have it open.</summary>
        internal sealed class SetupPage
        {
            private const int StaysFor = 12000;
            private readonly Dictionary<string, long> _until = new();

            internal bool Open => Rests > 0;

            /// <summary>How long it counts as open from now, in
            /// milliseconds. The page that stays the longest counts.</summary>
            internal int Rests
            {
                get
                {
                    long last = 0;
                    lock (_until)
                        foreach (long until in _until.Values) last = Math.Max(last, until);
                    return (int)Math.Max(0, last - Environment.TickCount64);
                }
            }

            /// <param name="page">The name of the page that says so.</param>
            internal void Says(bool open, string page = "")
            {
                bool was = Open;
                long now = Environment.TickCount64;
                lock (_until)
                {
                    foreach (string gone in _until.Where(p => p.Value <= now).Select(p => p.Key).ToArray()) _until.Remove(gone);
                    if (open) _until[page] = now + StaysFor;
                    else _until.Remove(page);
                }
                if (was != Open) Wake?.Invoke();
            }
        }

        internal static readonly SetupPage OverlaysPage = new(), CrosshairsPage = new();

        private static void Publish()
        {
            s_overlayPictures = s_overlays.Select(w => w.Picture).ToArray();
            s_crosshairPictures = s_crosshairs.Select(w => w.Picture).ToArray();
        }

        /// <summary>An element's drawing at a size in pixels, on a clear
        /// ground.</summary>
        internal static RenderTargetBitmap Render(FrameworkElement element, int width, int height, double scale = 1)
        {
            element.ActualWidth = width;
            element.ActualHeight = height;
            element.RenderSize = new Size(width, height);
            var drawn = new RenderTargetBitmap((int)Math.Round(width * scale), (int)Math.Round(height * scale), 96 * scale, 96 * scale, PixelFormats.Pbgra32);
            drawn.Render(element);
            drawn.Freeze();
            return drawn;
        }
    }
}

namespace PadForge.Views
{
    /// <summary>One crosshair's window, PadForge's with the box's display in
    /// place of a layered window. It covers only what the crosshair draws, cut
    /// to its display.</summary>
    internal sealed class CrosshairOverlay : PixelOverlay
    {
        private readonly CrosshairView _view = new();
        private CrosshairData _look;
        private bool _shown, _closed;

        // What the picture that is up was made of.
        private (CrosshairData Look, BitmapSource Picture, Int32Rect Rect, Point Origin) _drawn;
        private OverlayPicture _picture;

        public CrosshairOverlay(string title)
        {
            Title = title;
            OverlayDesktop.Changed += DisplaysChanged;
        }

        /// <summary>A display change hid the window or showed it again. The
        /// crosshair's card says whether it is running, so it learns of it
        /// here.</summary>
        internal event Action ShownOrHiddenByDisplays;

        public new bool IsVisible => _shown;

        public new void Hide()
        {
            _shown = false;
            OverlayDesktop.Remove(this);
        }

        public new void Close()
        {
            _closed = true;
            OverlayDesktop.Changed -= DisplaysChanged;
            Hide();
        }

        private void DisplaysChanged() => Dispatcher.BeginInvoke(DispatcherPriority.Background, new Action(PlaceAgain));

        /// <summary>A change that was queued before the window closed runs
        /// after it, and a closed window does not show again.</summary>
        private void PlaceAgain()
        {
            if (_closed) return;
            bool was = IsVisible;
            if (was) Place();
            // One that is down may be off by its switch. PadForge looks at the
            // switch when it hears of this, and shows it if it is on. A PC's
            // picture comes and goes often, so one that is off must not flash.
            if (!was || !IsVisible) ShownOrHiddenByDisplays?.Invoke();
        }

        /// <summary>Shows the crosshair <paramref name="look"/> draws. The
        /// window hides while none of it is on its display, and while an Image
        /// crosshair's picture cannot be read.</summary>
        internal void ShowLook(CrosshairData look)
        {
            _look = look;
            // The same look raises no change, and its picture is read again at
            // every show.
            if (ReferenceEquals(_view.Look, look)) _view.Reload();
            else _view.Look = look;
            Place();
        }

        private void Place()
        {
            var shape = _view.Shape;
            Int32Rect rect = default;
            Point origin = default;
            if (_look != null && shape != null && (!shape.IsImage || _view.Picture != null))
            {
                var display = DisplayBounds.Of(_look.Display);
                rect = CrosshairPlace.Window(display, CrosshairPlace.Center(display, _look.OffsetX, _look.OffsetY), shape.Bounds, out origin);
            }
            if (rect.Width <= 0 || rect.Height <= 0)
            {
                if (IsVisible) Hide();
                return;
            }
            var drawn = (_look, _view.Picture, rect, origin);
            if (_picture == null || !_drawn.Equals(drawn))
            {
                _view.Origin = origin;
                _picture = new OverlayPicture(new ScreenRect(rect.X, rect.Y, rect.Width, rect.Height), OverlayDesktop.Render(_view, rect.Width, rect.Height));
                _drawn = drawn;
            }
            _shown = true;
            OverlayDesktop.Put(this, _picture, raise: true);
        }
    }
}
