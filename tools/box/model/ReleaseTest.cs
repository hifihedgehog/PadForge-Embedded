// The Release Test on the box. The Centering card's foot runs PadForge's
// CenteringReleaseTest_Click on the pad's page (lines.json
// PadPage.ReleaseTest.cs), which opens PadForge's Release Test window. The
// window runs by its own lines (lines.json ReleaseTestDialog.Values.cs) on the
// box's dispatcher, its 50 ms timer among them, with its chart's properties
// (lines.json ReleaseTraceChart.Values.cs). The page shows the window. This
// file holds the window the pad has open, what its controls hold as the page
// reads them, the chart's lines as the page draws them, the page's ways into
// the window's buttons, and the step that opens it.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Automation;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        Views.ReleaseTestDialog _releaseTestDialog;

        /// <summary>The Release Test window the pad's page has open, which the
        /// page shows, or null while none is open. PadForge's pad page shows
        /// it with ShowDialog (PadPage.xaml.cs 2806). The window is display
        /// state, not a setting, so its change is raised inside
        /// SuppressSettingsDirty, as TakeCenteringChart raises the chart's
        /// lines (CenteringChart.cs).</summary>
        public Views.ReleaseTestDialog ReleaseTestDialog
        {
            get => _releaseTestDialog;
            internal set
            {
                if (ReferenceEquals(_releaseTestDialog, value)) return;
                _releaseTestDialog = value;
                bool suppress = SuppressSettingsDirty;
                SuppressSettingsDirty = true;
                try { OnPropertyChanged(nameof(ReleaseTestDialog)); }
                finally { SuppressSettingsDirty = suppress; }
            }
        }

        /// <summary>The pad's page, whose Centering card's foot opens the
        /// window.</summary>
        internal Views.PadPage ReleaseTestPage => _deviceFactsPage;
    }

    /// <summary>
    /// The Release Test chart's two lines as ReleaseTraceChart draws them
    /// (SteeringCharts.cs 382-446): each release's angle at 0 ms and every
    /// 10 ms after it, and at its last millisecond, with the count of its
    /// milliseconds, so the page draws the points Trace draws (427-441)
    /// without the other nine angles in ten. The release angle and the
    /// seconds set the plot's reach and span (387-392). Two sets of lines
    /// are equal when their numbers are, so the page hears a new set only
    /// when the chart changes.
    /// </summary>
    public sealed record ReleaseTraceLines
    {
        public double ReleaseAngle { get; private init; }
        public double Seconds { get; private init; }

        /// <summary>The release as the wheel centered before the test:
        /// its angle at 0, 10, 20 ms and on, and at its last
        /// millisecond, in degrees. Null while the chart has none.</summary>
        public double[] Before { get; private init; }
        public int BeforeCount { get; private init; }

        /// <summary>The release with the measurement, the same way.</summary>
        public double[] After { get; private init; }
        public int AfterCount { get; private init; }

        internal static ReleaseTraceLines Of(Controls.ReleaseTraceChart chart) => new()
        {
            ReleaseAngle = chart.ReleaseAngle,
            Seconds = chart.Seconds,
            Before = Drawn(chart.Before),
            BeforeCount = chart.Before?.Count ?? 0,
            After = Drawn(chart.After),
            AfterCount = chart.After?.Count ?? 0,
        };

        /// <summary>The angles Trace draws: the first, every tenth after it
        /// under the count, and the last (434-437). A trace of fewer than
        /// two angles draws nothing (429).</summary>
        static double[] Drawn(IReadOnlyList<double> trace)
        {
            if (trace == null || trace.Count < 2) return null;
            var drawn = new List<double>(trace.Count / 10 + 2) { trace[0] };
            for (int ms = 10; ms < trace.Count; ms += 10) drawn.Add(trace[ms]);
            drawn.Add(trace[trace.Count - 1]);
            return drawn.ToArray();
        }

        public bool Equals(ReleaseTraceLines other)
            => other is not null && ReleaseAngle.Equals(other.ReleaseAngle) && Seconds.Equals(other.Seconds)
               && BeforeCount == other.BeforeCount && AfterCount == other.AfterCount
               && Same(Before, other.Before) && Same(After, other.After);

        public override int GetHashCode() => HashCode.Combine(ReleaseAngle, Seconds, BeforeCount, AfterCount);

        static bool Same(double[] a, double[] b) => a == null ? b == null : b != null && a.SequenceEqual(b);
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>ShowDialog for the Release Test window (2778). The window
        /// loads as ShowDialog shows it, and then the page shows it. When
        /// Apply closes it with DialogResult true, ShowDialog returns true and
        /// the handler's lines after it run (applied). Cancel and Escape close
        /// it with DialogResult false, ShowDialog returns false, and none of
        /// them run. The window's own Closed lines run first, so its timer
        /// stops and its test is let go (ReleaseTestDialog.xaml.cs 52-56), as
        /// ShowShiftDialog has it (ShiftDialog.cs). PadForge's window is
        /// modal, so no second one opens over it: one the pad still has open
        /// is canceled first.</summary>
        void ShowReleaseTest(ReleaseTestDialog dlg, Action applied)
        {
            var pad = _currentPadVm;
            pad.ReleaseTestDialog?.Cancel();
            dlg.Closed += (_, _) =>
            {
                if (ReferenceEquals(pad.ReleaseTestDialog, dlg)) pad.ReleaseTestDialog = null;
                if (dlg.DialogResult == true) applied();
            };
            dlg.HearTicks();
            dlg.ShowAsDialog();
            dlg.Heard();
            pad.ReleaseTestDialog = dlg;
        }
    }

    public partial class ReleaseTestDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.ReleaseTest.cs
        /// gives the channel as the window's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "Subtitle", "ChartName", "ChartLines", "StatusTextText", "FiguresVisible",
            "FrictionFigureText", "InertiaFigureText", "DampingFigureText", "ResultTextText",
            "RunAgainBtnVisible", "StartBtnVisible", "StopBtnVisible", "ApplyBtnVisible",
            "StartBtnIsDefault", "ApplyBtnIsDefault",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(ReleaseTestDialog).GetProperty(n)).ToArray();

        // What each member read when the page last heard it. Null until the
        // window is published.
        object[] _heard;

        /// <summary>Takes what each member reads as the page is about to read
        /// the window whole.</summary>
        internal void Heard() => _heard = PageProps.Select(p => p.GetValue(this)).ToArray();

        /// <summary>Tells the page which of what the window's controls hold
        /// changed, as ShiftActivatorDialog.Changed does (ShiftDialog.cs): it
        /// raises each member whose value differs from what the page last
        /// heard, and every member before the window is published. It runs
        /// after each of the page's calls and after each tick of the window's
        /// timer, whose Poll sets the chart, the status line and the rest
        /// (ReleaseTestDialog.xaml.cs 199-226).</summary>
        internal void Changed()
        {
            if (_heard == null)
            {
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(null));
                return;
            }
            for (int i = 0; i < PageProps.Length; i++)
            {
                var now = PageProps[i].GetValue(this);
                if (Equals(_heard[i], now)) continue;
                _heard[i] = now;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(PageMembers[i]));
            }
        }

        /// <summary>Runs Changed after each tick of the window's timer. The
        /// constructor subscribed Poll first (51), and a tick runs its
        /// handlers in order, so Changed reads what that Poll set, the tick
        /// that stops the timer among them (212 and 223).</summary>
        internal void HearTicks() => _timer.Tick += (_, _) => Changed();

        static bool Shows(UIElement e) => e.Visibility == Visibility.Visible;

        /// <summary>The chart's name for a screen reader (47-48).</summary>
        public string ChartName => AutomationProperties.GetName(Chart);

        /// <summary>The chart's lines (ReleaseTraceLines).</summary>
        public PadForge.ViewModels.ReleaseTraceLines ChartLines => PadForge.ViewModels.ReleaseTraceLines.Of(Chart);

        /// <summary>The test's state: Ready, how far a test has come, why the
        /// last one ended, or Done (ShowReady, Poll and ShowDone).</summary>
        public string StatusTextText => StatusText.Text;

        /// <summary>The three figures, which keep their room while hidden
        /// (ReleaseTestDialog.xaml 66-69, ShowFigures 123-131).</summary>
        public bool FiguresVisible => Figures.Visibility == Visibility.Visible;
        public string FrictionFigureText => FrictionFigure.Text;
        public string InertiaFigureText => InertiaFigure.Text;
        public string DampingFigureText => DampingFigure.Text;

        /// <summary>What the measurement changed (ShowDone, ResultSentence).</summary>
        public string ResultTextText => ResultText.Text;

        /// <summary>The foot's buttons as Buttons sets them (105-119), and
        /// which of Start and Apply Enter presses.</summary>
        public bool RunAgainBtnVisible => Shows(RunAgainBtn);
        public bool StartBtnVisible => Shows(StartBtn);
        public bool StopBtnVisible => Shows(StopBtn);
        public bool ApplyBtnVisible => Shows(ApplyBtn);
        public bool StartBtnIsDefault => StartBtn.IsDefault;
        public bool ApplyBtnIsDefault => ApplyBtn.IsDefault;

        // The page's calls on the window's buttons.

        /// <summary>Start, Run Again, and Enter while Start is the default:
        /// both buttons run Start_Click (ReleaseTestDialog.xaml 22 and 27).</summary>
        internal void Start()
        {
            Start_Click(StartBtn, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Stop (30).</summary>
        internal void Stop()
        {
            Stop_Click(StopBtn, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Apply, and Enter once it is the default (33). It closes
        /// the window when there is a measurement (189-195).</summary>
        internal void Apply()
        {
            Apply_Click(ApplyBtn, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Cancel, and Escape. Cancel is IsCancel
        /// (ReleaseTestDialog.xaml 23), so WPF's Button runs the window's
        /// cancel command, which sets DialogResult false and so closes the
        /// window, as ConfirmDialog.Cancel has it (Confirm.cs).</summary>
        internal void Cancel()
        {
            DialogResult = false;
            Changed();
        }
    }
}
