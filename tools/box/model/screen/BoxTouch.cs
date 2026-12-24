// What the box does with a touch panel on its own display: PadForge's Touch
// Controller and Touchpad Overlay over a PC's picture, that PC itself, and the
// display's pages.
//
//   TouchPanels.cs   reads the panels
//   TouchDesk.cs     says what each finger is for
//   TouchWindows.cs  the Touch Controller's windows
//   TouchSurface.cs  the Touchpad Overlay
//   ScreenTouch.cs   fingers on a page
using System.Collections.Generic;
using PadForge.Common.Input;
using PadForge.Services;
using PadForge.Services.TouchController;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

internal sealed class BoxTouch : IDisposable
{
    private readonly Func<InputService> _input;
    private readonly PadHost _pads;
    private readonly TouchPanels _panels;
    private volatile System.Windows.Threading.Dispatcher _interface;
    private DashboardViewModel _dashboard;
    private volatile bool _seen; // a display is on

    /// <param name="input">PadForge's input service, or null before it is
    /// made.</param>
    /// <param name="log">Takes each line, on any thread.</param>
    internal BoxTouch(Func<InputService> input, Action<string> log)
    {
        _input = input;
        _pads = new PadHost(() => input()?.Engine);
        Desk = new TouchDesk(() => PadForge.Engine.Menus.MenuClock.NowMs, new TouchPads(), new TouchSurface());
        _panels = new TouchPanels(Desk.Take, Desk.Due, PanelsChanged, log, Desk.Frame);
    }

    internal TouchDesk Desk { get; }

    /// <summary>Gives PadForge's Touch Controller its windows and its Arrange,
    /// as MainWindow does. On PadForge's interface thread, once.</summary>
    internal void Join(InputService services, MainViewModel main)
    {
        var own = _interface = System.Windows.Threading.Dispatcher.CurrentDispatcher;
        services.TouchController.OverlayHost = _pads;
        services.TouchController.ArrangeHost = new TouchControllerArrangeHost(main);
        TouchControllerArrangeWindow.Dashboard = _dashboard = main.Dashboard;
        _dashboard.ResetTouchpadOverlayPositionRequested += (_, _) => own.BeginInvoke(TouchpadOverlay.Center);
        PanelsChanged();
    }

    private void PanelsChanged()
    {
        _interface?.BeginInvoke(() =>
        {
            bool there = _panels.Count > 0;
            _pads.Panels(there);
            TouchpadOverlay.Panel(there);
            if (!there) _input()?.FeedTouchpadOverlay();
            _dashboard.HasTouchScreen = there && _seen;
        });
    }

    /// <summary>The display was opened, so panels are looked for from now
    /// on.</summary>
    internal IReadOnlyList<IScreenLayer> NewLayers(Action wake)
    {
        Desk.Wake = wake;
        _panels.Start();
        return [new SurfaceLayer(wake), new TouchLayer(wake)];
    }

    /// <summary>The display that is on now, or null when it went. A pad keeps
    /// the place it had on the last one.</summary>
    internal void Sees(ScreenDisplay on)
    {
        _seen = on != null;
        PanelsChanged();
        if (on == null) return;
        TouchWindows.Hertz = (on.MilliHertz + 500) / 1000;
        TouchWindows.Display = new ScreenRect(0, 0, on.CanvasWidth, on.CanvasHeight);
        _input()?.TouchController?.ReportDisplayChanged();
        _interface?.BeginInvoke(() =>
        {
            TouchpadOverlay.Again();
            TouchControllerArrangeWindow.DisplayChanged();
        });
    }

    public void Dispose() => _panels.Dispose();

    /// <summary>PadForge's windows for the Touch Controller, which are there
    /// while a touch panel is. Without one it has no thread and draws nothing.
    /// On PadForge's interface thread.</summary>
    private sealed class PadHost(Func<InputManager> engine) : ITouchControllerOverlayHost
    {
        // OverlayNative's SetTimer is fine enough for its frames.
        private readonly TouchControllerOverlay _windows = new(engine) { NoFrameTimerForTest = true };
        private TouchControllerShow _show;
        private bool _there;

        public void Attach(ITouchControllerCommands commands) => _windows.Attach(commands);

        public void Show(TouchControllerShow show)
        {
            _show = show;
            if (_there) _windows.Show(show);
        }

        public void Update(TouchControllerShow show)
        {
            _show = show;
            if (_there) _windows.Update(show);
        }

        public void TakeDown()
        {
            _show = null;
            if (_there) _windows.TakeDown();
        }

        internal void Panels(bool there)
        {
            if (there == _there) return;
            _there = there;
            if (_show == null) return;
            if (there) _windows.Show(_show);
            else _windows.TakeDown();
        }
    }
}
