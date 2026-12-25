// PadForge's Record a Gesture dialog on the box. The Touchpad card's Record
// (PadViewModel.Touchpad.cs 815-826) asks the pad's page for it, which opens
// it (lines.json PadPage.TouchpadRecorder.cs), and the dialog runs by its own
// lines (lines.json TouchpadGestureRecorderDialog.Values.cs). The page shows
// it. This file holds the dialog the pad has open, which the page reads, what
// the dialog's controls and surface hold as the page reads and sets them, the
// page's ways into the dialog's handlers, and the step that opens it.
//
// Record opens the dialog only for a slot whose picked device has a touchpad:
// the card shows only then (PadPage.xaml.cs 1109 and 1353 at 87cb34a07), and the command
// names that device (PadViewModel.Touchpad.cs 818 and 1609-1662). So the
// dialog always mirrors the touchpad's fingers, from the engine's ticks
// (154-212). With no device it draws from the mouse, a pen or a finger on the
// surface (232-292), which only a call of the command on a slot with no
// touchpad device reaches, on the box as in PadForge. For that path the page
// sends the mouse: a press, each move and the release of each button, as WPF
// raises MouseDown, MouseMove and MouseUp on the canvas
// (TouchpadGestureRecorderDialog.xaml 46-48). It sends no pen and no finger.
// On Windows a pen raises StylusDown first, which the dialog's handler marks
// handled after it starts the stroke of key -2 (DrawingCanvas_StylusDown,
// 257-263), and no StylusMove or StylusUp handler ends that stroke. WPF
// still raises the pen's mouse down once the stroke becomes a drag
// (Wisp/WispStylusDevice.cs, GetMouseActionsFromStylusEventAndPlaybackCachedDown,
// the Drag case, dotnet/wpf, MIT), so a pen also starts and ends the mouse's
// key -1, and the sample never ends while key -2 is down (EndFinger,
// 358-367). A finger raises StylusDown first as well, and the handled down
// is not raised again as TouchDown (Wisp/WispLogic.cs, PromoteMainToOther),
// so the Touch handlers never run.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        Views.TouchpadGestureRecorderDialog _touchpadRecorder;

        /// <summary>The Record a Gesture dialog the pad's page has open,
        /// which the page shows, or null while none is open. PadForge's pad
        /// page shows it with ShowDialog (PadPage.xaml.cs 5033).</summary>
        public Views.TouchpadGestureRecorderDialog TouchpadRecorder
        {
            get => _touchpadRecorder;
            internal set => SetProperty(ref _touchpadRecorder, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>ShowDialog for the Record a Gesture dialog (4806). The
        /// dialog loads as ShowDialog shows it, so its Loaded line runs and
        /// sets the recording target (TouchpadGestureRecorderDialog.xaml.cs
        /// 103 and 107-114), and then the page shows it. No line after
        /// ShowDialog runs on any close (4806-4811). The dialog's own Closed
        /// line clears the target (104 and 116-120) before the pad lets the
        /// dialog go, as in WPF the close raises Closed (Window.cs 4560)
        /// before ShowDialog returns.</summary>
        void ShowTouchpadRecorder(TouchpadGestureRecorderDialog dlg)
        {
            var pad = _currentPadVm;
            dlg.Closed += (_, _) =>
            {
                if (ReferenceEquals(pad.TouchpadRecorder, dlg)) pad.TouchpadRecorder = null;
            };
            dlg.ShowAsDialog();
            dlg.Heard();
            pad.TouchpadRecorder = dlg;
        }
    }

    public partial class TouchpadGestureRecorderDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which
        /// PageRoot.TouchpadRecorder.cs gives the channel as the dialog's only
        /// members, with Marks.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "Subtitle", "SurfaceWidth", "SurfaceHeight", "DeviceLabelText", "StatusTextText",
            "SamplesTextText", "NameBoxText", "ValidationTextText", "ValidationTextVisible", "SaveBtnIsEnabled",
            "GestureMoreIsExpanded", "GestureMoreHint", "SampleCountBoxItems", "SampleCountBoxSelectedIndex",
            "SampleCountBoxIsEnabled", "SampleCountBoxVisible", "HasLiveDevice",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(TouchpadGestureRecorderDialog).GetProperty(n)).ToArray();

        // What each member read when the page last heard it, a list as a copy
        // of its items. Null until the dialog is published.
        object[] _heard;

        // What the surface showed when the page last heard it (Shown), and
        // the counts a tick or a mouse event changes when it changes more
        // than the strokes.
        Shown[] _marksHeard;
        (int Children, int Fingers, int Samples, bool Drawing) _stateHeard;

        static object Copy(object v) => v is System.Collections.IEnumerable e && v is not string ? e.Cast<object>().ToList() : v;

        static bool Same(object was, object now) =>
            was is List<object> items && now is System.Collections.IEnumerable e && now is not string
                ? items.SequenceEqual(e.Cast<object>())
                : Equals(was, now);

        /// <summary>Takes what each member reads as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard()
        {
            _heard = PageProps.Select(p => Copy(p.GetValue(this))).ToArray();
            _marksHeard = MarksNow();
            _stateHeard = StateNow();
        }

        /// <summary>Tells the page which of what the dialog holds changed. It
        /// runs after each of the page's sets and calls on the dialog, since
        /// a handler can change any control, and raises each member whose
        /// value differs from what the page last heard, as WPF sets a
        /// binding's target only when the value differs (DependencyObject.cs
        /// 1512, 3375-3387). A list counts as changed when its items do.
        /// Before the dialog is published it raises every member.</summary>
        internal void Changed()
        {
            if (_heard == null)
            {
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(null));
                return;
            }
            _stateHeard = StateNow();
            for (int i = 0; i < PageProps.Length; i++)
            {
                var now = PageProps[i].GetValue(this);
                if (Same(_heard[i], now)) continue;
                _heard[i] = Copy(now);
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(PageMembers[i]));
            }
            MarksChanged();
        }

        /// <summary>After an engine tick (154) and a mouse move. The engine
        /// ticks once a poll while the dialog is open (InputManager.cs
        /// 3713-3740 at bb59658c8), so this runs at the poll's rate. Most ticks only add a
        /// point to a stroke and move its mark (ContinueFinger, 344-356), and
        /// then only Marks is checked. A finger that comes down or lifts
        /// changes the surface's children and the fingers down, and a sample
        /// taken changes the samples, which the lines under the surface show
        /// (UpdateUiText 552-572, ValidateSave 420-438), so then every member
        /// is checked. A tick that arrives after the dialog closed changes
        /// nothing the page holds.</summary>
        internal void AfterTick()
        {
            if (_heard == null) return;
            if (StateNow() != _stateHeard) Changed();
            else MarksChanged();
        }

        (int, int, int, bool) StateNow() =>
            (DrawingCanvas.Children.Count, _activeFingers.Count, _capturedSamples.Count, _gestureActive);

        /// <summary>One child of the surface as the page last heard it: the
        /// child, its points' count for a stroke, whose points are only ever
        /// added to (BeginFinger 321 and ContinueFinger 353), and its place
        /// for a mark (MoveDot, 338-342).</summary>
        readonly record struct Shown(UIElement Child, int Points, double Left, double Top);

        Shown[] MarksNow() => DrawingCanvas.Children.Select(c => c is Polyline line
            ? new Shown(c, line.Points.Count, 0, 0)
            : new Shown(c, 0, Canvas.GetLeft(c), Canvas.GetTop(c))).ToArray();

        void MarksChanged()
        {
            var now = MarksNow();
            if (_marksHeard != null && now.AsSpan().SequenceEqual(_marksHeard)) return;
            _marksHeard = now;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(Marks)));
        }

        static bool Shows(UIElement e) => e.Visibility == Visibility.Visible;

        // The surface.

        /// <summary>The surface's size, which WPF lays out and the box gives
        /// it (InitializeComponent): the page maps its own surface onto it,
        /// both for the strokes it draws and for the mouse it sends.</summary>
        public double SurfaceWidth => DrawingCanvas.ActualWidth;
        public double SurfaceHeight => DrawingCanvas.ActualHeight;

        /// <summary>What the surface shows, in the order its children draw:
        /// each finger's stroke and, while the finger is down, the mark at
        /// its end (BeginFinger 304-336). The list is made anew on each read,
        /// so the page gets it as values.</summary>
        public IList<RecorderMark> Marks => DrawingCanvas.Children.Select(RecorderMark.Of).Where(m => m != null).ToList();

        /// <summary>The line in the surface's corner, which says where the
        /// strokes come from (UpdateDeviceLabel, 122-144).</summary>
        public string DeviceLabelText => DeviceLabel.Text;

        /// <summary>Whether the strokes come from a touchpad (99). Then each
        /// mouse handler returns at once (265-292) and marks nothing handled,
        /// so a left press on the surface moves the window, as DialogWindow
        /// moves on a press nothing takes (DialogWindow.cs 61-65 and
        /// 111-127). Otherwise the surface takes the left press (272).</summary>
        public bool HasLiveDevice => _hasLiveDevice;

        // The lines under the surface and the name row.

        public string StatusTextText => StatusText.Text;
        public string SamplesTextText => SamplesText.Text;

        /// <summary>The name box's text. The page sets it as the box is typed
        /// in, which runs the box's TextChanged handler (NameBox_TextChanged,
        /// 417-418).</summary>
        public string NameBoxText
        {
            get => NameBox.Text;
            set { NameBox.Text = value; Changed(); }
        }

        /// <summary>The line under the name, which says why the gesture
        /// cannot be saved, collapsed while it says nothing (ShowProblem,
        /// 442-446).</summary>
        public string ValidationTextText => ValidationText.Text;
        public bool ValidationTextVisible => Shows(ValidationText);
        public bool SaveBtnIsEnabled => SaveBtn.IsEnabled;

        // More.

        /// <summary>Whether More is open. The page sets it as its row is
        /// opened and closed.</summary>
        public bool GestureMoreIsExpanded
        {
            get => GestureMore.IsExpanded;
            set { GestureMore.IsExpanded = value; Changed(); }
        }

        public string GestureMoreHint => GestureMore.Hint;

        /// <summary>The sample count's choices, each item's content
        /// (TouchpadGestureRecorderDialog.xaml 92-94).</summary>
        public IList<string> SampleCountBoxItems =>
            SampleCountBox.Items.OfType<ComboBoxItem>().Select(i => Convert.ToString(i.Content, CultureInfo.InvariantCulture)).ToList();

        /// <summary>The picked sample count. Setting it runs the picker's
        /// SelectionChanged handler (SampleCountBox_SelectionChanged,
        /// 216-224). An index past the items changes nothing, as in WPF
        /// (Selector.cs 346-355).</summary>
        public int SampleCountBoxSelectedIndex
        {
            get => SampleCountBox.SelectedIndex;
            set
            {
                if (value >= 0 && value < SampleCountBox.Items.Count) SampleCountBox.SelectedIndex = value;
                Changed();
            }
        }

        /// <summary>The picker's state, which its reset button takes as its
        /// own (TouchpadGestureRecorderDialog.xaml 96).</summary>
        public bool SampleCountBoxIsEnabled => SampleCountBox.IsEnabled;
        public bool SampleCountBoxVisible => Shows(SampleCountBox);

        // The page's calls on the dialog's handlers.

        static RoutedEventArgs Args() => new();

        static MouseButtonState LeftOf(bool held) => held ? MouseButtonState.Pressed : MouseButtonState.Released;

        /// <summary>A mouse button pressed on the surface, at the point in
        /// the surface's units, with the left button's state after the
        /// press (DrawingCanvas_MouseDown, 265-273).</summary>
        internal void PressMouse(Point at, MouseButton button, bool left)
        {
            DrawingCanvas_MouseDown(DrawingCanvas, new MouseButtonEventArgs(button, at, LeftOf(left)));
            Changed();
        }

        /// <summary>The mouse moved over the surface, or anywhere while the
        /// surface holds it (DrawingCanvas_MouseMove, 275-283).</summary>
        internal void MoveMouse(Point at, bool left)
        {
            DrawingCanvas_MouseMove(DrawingCanvas, new MouseEventArgs(at, LeftOf(left)));
            AfterTick();
        }

        /// <summary>A mouse button released (DrawingCanvas_MouseUp,
        /// 285-292).</summary>
        internal void ReleaseMouse(Point at, MouseButton button, bool left)
        {
            DrawingCanvas_MouseUp(DrawingCanvas, new MouseButtonEventArgs(button, at, LeftOf(left)));
            Changed();
        }

        /// <summary>Clear, the foot's first button (TryAgainBtn_Click,
        /// 402-413).</summary>
        internal void Clear() { TryAgainBtn_Click(TryAgainBtn, Args()); Changed(); }

        /// <summary>Save (SaveBtn_Click, 462-483), which closes the dialog
        /// once the gesture is kept.</summary>
        internal void Save() { SaveBtn_Click(SaveBtn, Args()); Changed(); }

        /// <summary>The foot's Cancel, and Escape. Cancel is IsCancel
        /// (TouchpadGestureRecorderDialog.xaml 24), so WPF's Button runs the
        /// window's cancel command (Button.cs 255-274), which sets
        /// DialogResult false (Window.cs 3577-3583) and so closes the
        /// dialog.</summary>
        internal void Cancel() { DialogResult = false; Changed(); }

        /// <summary>The sample count's reset (ResetSampleCount_Click,
        /// DialogSettingResets.cs 147-150).</summary>
        internal void ResetSampleCount() { ResetSampleCount_Click(this, Args()); Changed(); }
    }

    /// <summary>One child of the recorder's surface as the page draws it: a
    /// Polyline through its points, x and y in turn, in its stroke, or an
    /// Ellipse in its fill at its Canvas.Left and Canvas.Top, Width wide and
    /// Height tall. A color is #RRGGBB, with the alpha after it when the
    /// brush is not opaque, as CSS reads it. Points go to a hundredth of the
    /// surface's unit.</summary>
    public sealed class RecorderMark
    {
        public string Kind { get; init; }
        public string Stroke { get; init; }
        public string Fill { get; init; }
        public double StrokeThickness { get; init; }
        public string StrokeLineJoin { get; init; }
        public string StrokeStartLineCap { get; init; }
        public string StrokeEndLineCap { get; init; }
        public IList<double> Points { get; init; }
        public double Left { get; init; }
        public double Top { get; init; }
        public double Width { get; init; }
        public double Height { get; init; }

        internal static RecorderMark Of(UIElement child) => child switch
        {
            Polyline line => new RecorderMark
            {
                Kind = nameof(Polyline),
                Stroke = ColorOf(line.Stroke),
                StrokeThickness = line.StrokeThickness,
                StrokeLineJoin = line.StrokeLineJoin.ToString(),
                StrokeStartLineCap = line.StrokeStartLineCap.ToString(),
                StrokeEndLineCap = line.StrokeEndLineCap.ToString(),
                Points = line.Points.SelectMany(p => new[] { Math.Round(p.X, 2), Math.Round(p.Y, 2) }).ToList(),
            },
            Ellipse mark => new RecorderMark
            {
                Kind = nameof(Ellipse),
                Fill = ColorOf(mark.Fill),
                Left = Canvas.GetLeft(mark),
                Top = Canvas.GetTop(mark),
                Width = mark.Width,
                Height = mark.Height,
            },
            _ => null,
        };

        static string ColorOf(Brush brush) => brush is SolidColorBrush { Color: var c }
            ? c.A == 255 ? $"#{c.R:X2}{c.G:X2}{c.B:X2}" : $"#{c.R:X2}{c.G:X2}{c.B:X2}{c.A:X2}"
            : null;
    }
}
