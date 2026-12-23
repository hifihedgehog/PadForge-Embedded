// Arrange on the page: the pad of PadForge's Touch Controller put together in
// the browser, with the mouse or with fingers, at the size of the box's own
// display.
//
// The window is PadForge's (TouchControllerArrangeWindow.xaml.cs, lines.json),
// with its session, its host, its drawing of the controls and its panel's
// handlers. PadForge covers the screen the pad is played on with it. The box
// may have no mouse at that screen, so the page draws the window
// (web/pages/extras-arrange.js). This file has the parts the window's markup
// names, what the page reads of them, and the page's ways into them.
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Threading;
using PadForge.Common.TouchController;
using PadForge.Services.TouchController;

namespace PadForge.ViewModels
{
    public partial class DashboardViewModel
    {
        private bool _hasTouchScreen;
        private Views.TouchControllerArrangeWindow _touchControllerArrange;

        /// <summary>The box's own display is in use and a touch panel is there,
        /// which the Touch Controller and the Touchpad Overlay need. PadForge
        /// asks for none, since a mouse works both on a PC.</summary>
        public bool HasTouchScreen
        {
            get => _hasTouchScreen;
            internal set => SetProperty(ref _hasTouchScreen, value);
        }

        /// <summary>The Arrange that is open, which the page draws, or
        /// null.</summary>
        public Views.TouchControllerArrangeWindow TouchControllerArrange
        {
            get => _touchControllerArrange;
            internal set => SetProperty(ref _touchControllerArrange, value);
        }
    }
}

namespace PadForge.Views
{
    /// <summary>One control of the pad as the page draws it: its picture and
    /// where the picture lies, in the display's pixels.</summary>
    public sealed class ArrangedControl : ViewModels.FiniteObservableObject
    {
        private BitmapSource _picture;
        private double _left, _top, _width, _height;

        public BitmapSource Picture { get => _picture; private set => SetProperty(ref _picture, value); }
        public double Left { get => _left; private set => SetProperty(ref _left, value); }
        public double Top { get => _top; private set => SetProperty(ref _top, value); }
        public double Width { get => _width; private set => SetProperty(ref _width, value); }
        public double Height { get => _height; private set => SetProperty(ref _height, value); }

        /// <summary>What the picture shows but for its place.</summary>
        private object _shows;

        /// <param name="moves">The control is being moved. The picture it has
        /// is moved then, and the one for its last place comes when the pointer
        /// lifts, so that a drag sends places alone.</param>
        internal void Take(Image image, object shows, bool moves)
        {
            (Left, Top) = (Canvas.GetLeft(image), Canvas.GetTop(image));
            if (moves && _picture != null && Equals(shows, _shows)) return;
            _shows = shows;
            (Width, Height) = (image.Width, image.Height);
            Picture = image.Source as BitmapSource;
        }
    }

    /// <summary>An entry of Add's list: a control by its kind and slot, or a
    /// group of them.</summary>
    public sealed record ArrangeEntry(string Header, string Kind, int Code, IReadOnlyList<ArrangeEntry> Entries);

    public partial class TouchControllerArrangeWindow : INotifyPropertyChanged
    {
        // TouchControllerArrangeWindow.xaml: the parts its lines name.
        internal Border Surface, GripMark, Tools;
        internal Canvas ControlLayer;
        internal Path GripDots;
        internal Button AddButton, RemoveButton, AutoFitButton;
        internal ContextMenu AddMenu;
        internal CheckBox GridBox;
        internal TextBox NameBox, LabelBox;
        internal StackPanel PickedRow;
        internal Border ShapeChoice, StickChoice, DpadChoice, TriggerChoice;
        internal RadioButton ShapeRound, ShapePill, StickFloating, StickFixed, DpadEight, DpadFour, TriggerSlide, TriggerPress;
        internal TextBlock NoticeText;

        private void InitializeComponent()
        {
            (Surface, GripMark, Tools) = (new Border(), new Border(), new Border());
            (ControlLayer, GripDots) = (new Canvas(), new Path());
            (AddButton, RemoveButton, AutoFitButton) = (new Button(), new Button(), new Button());
            (AddMenu, GridBox, NameBox, LabelBox) = (new ContextMenu(), new CheckBox(), new TextBox(), new TextBox());
            PickedRow = new StackPanel { Visibility = Visibility.Collapsed };
            (ShapeChoice, StickChoice, DpadChoice, TriggerChoice) = (new Border(), new Border(), new Border(), new Border());
            RadioButton Radio()
            {
                var radio = new RadioButton();
                radio.Checked += Choice_Checked;
                return radio;
            }
            (ShapeRound, ShapePill, StickFloating, StickFixed) = (Radio(), Radio(), Radio(), Radio());
            (DpadEight, DpadFour, TriggerSlide, TriggerPress) = (Radio(), Radio(), Radio(), Radio());
            NoticeText = new TextBlock { Visibility = Visibility.Collapsed };
            GridBox.Checked += GridBox_Changed;
            GridBox.Unchecked += GridBox_Changed;
            NameBox.TextChanged += NameBox_TextChanged;
            LabelBox.TextChanged += LabelBox_TextChanged;
        }

        // -- What the page reads --

        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The display in its pixels, which the pad is arranged
        /// on.</summary>
        public double ScreenWidth => _session.Width;
        public double ScreenHeight => _session.Height;

        /// <summary>The pad's controls, the lowest first.</summary>
        public ObservableCollection<ArrangedControl> Controls { get; } = new();

        /// <summary>Add's list.</summary>
        public IReadOnlyList<ArrangeEntry> AddList { get; private set; }

        public bool GridOn => GridBox.IsChecked == true;
        public double GridX => GridOrigin.X;
        public double GridY => GridOrigin.Y;
        public double GridStep => _session.GridStep;

        /// <summary>How thick the lines through the screen's middle are
        /// (DrawGrid).</summary>
        public double MiddleLine => Math.Max(1.5, 0.25 * _session.Unit);

        public double GripLeft => Canvas.GetLeft(GripMark);
        public double GripTop => Canvas.GetTop(GripMark);
        public double GripWidth => GripMark.Width;
        public double GripHeight => GripMark.Height;
        public double GripEdge => GripMark.BorderThickness.Left;
        public bool GripLit => _session.Drag == ArrangeDrag.Grip;

        public bool CanAdd => AddButton.IsEnabled;
        public bool CanRemove => RemoveButton.IsEnabled;
        public bool CanAutoFit => AutoFitButton.Visibility == Visibility.Visible;
        public string PadName => NameBox.Text;

        /// <summary>The picked control's kind, or null while none is.</summary>
        public string PickedKind => _session.PickedControl?.Kind;

        /// <summary>Whether the first of the picked control's two choices holds,
        /// or null for one with no choice, a touch area.</summary>
        public bool? FirstChoice => PickedKind is { } kind && ChoicesOf(kind) is { } pair ? pair.First.IsChecked == true : null;
        public string PickedLabel => PickedKind == null ? null : LabelBox.Text;
        public string NoticeLine => NoticeText.Visibility == Visibility.Visible ? NoticeText.Text : null;

        /// <summary>The members that change while the window is open.</summary>
        private static readonly (string Name, Func<TouchControllerArrangeWindow, object> Of)[] s_told =
        [
            (nameof(ScreenWidth), w => w.ScreenWidth), (nameof(ScreenHeight), w => w.ScreenHeight),
            (nameof(GridOn), w => w.GridOn), (nameof(GridX), w => w.GridX), (nameof(GridY), w => w.GridY),
            (nameof(GridStep), w => w.GridStep), (nameof(MiddleLine), w => w.MiddleLine),
            (nameof(GripLeft), w => w.GripLeft), (nameof(GripTop), w => w.GripTop),
            (nameof(GripWidth), w => w.GripWidth), (nameof(GripHeight), w => w.GripHeight),
            (nameof(GripEdge), w => w.GripEdge), (nameof(GripLit), w => w.GripLit),
            (nameof(CanAdd), w => w.CanAdd), (nameof(CanRemove), w => w.CanRemove), (nameof(CanAutoFit), w => w.CanAutoFit),
            (nameof(PadName), w => w.PadName), (nameof(PickedKind), w => w.PickedKind), (nameof(FirstChoice), w => w.FirstChoice),
            (nameof(PickedLabel), w => w.PickedLabel), (nameof(NoticeLine), w => w.NoticeLine),
        ];

        /// <summary>The members the page reads.</summary>
        internal static readonly string[] PageMembers = s_told.Select(t => t.Name)
            .Append(nameof(Controls)).Append(nameof(AddList)).ToArray();

        private readonly object[] _told = new object[s_told.Length];

        /// <summary>Tells the page what changed since the last time. PadForge's
        /// lines call it after each change of the window.</summary>
        private void Tell()
        {
            while (Controls.Count > _images.Count) Controls.RemoveAt(Controls.Count - 1);
            while (Controls.Count < _images.Count) Controls.Add(new ArrangedControl());
            for (int i = 0; i < _images.Count; i++)
            {
                var r = _drawn[i].Rect;
                Controls[i].Take(_images[i], _drawn[i] with { Rect = new PadRect(0, 0, Math.Round(r.W, 2), Math.Round(r.H, 2)) },
                    moves: _session.Drag == ArrangeDrag.Move);
            }
            for (int i = 0; i < s_told.Length; i++)
            {
                object now = s_told[i].Of(this);
                if (Equals(now, _told[i])) continue;
                _told[i] = now;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(s_told[i].Name));
            }
        }

        // -- The window on the page --

        /// <summary>How long the window stays open with no page that draws it.
        /// A page is loaded again and a network comes back within that, and the
        /// pad is as it was. After it the Arrange ends, or the Touch Controller
        /// would stay hidden for a window nobody sees. A phone whose screen has
        /// gone dark is no Cancel, so what was done until then is
        /// kept.</summary>
        internal const int UnseenMs = 90_000;

        /// <summary>Whose page shows it.</summary>
        internal static ViewModels.DashboardViewModel Dashboard;

        private static TouchControllerArrangeWindow s_open;
        private readonly DispatcherTimer _seen = new() { Interval = TimeSpan.FromSeconds(1) };
        private long _seenAt;
        private TouchControllerPad _opened; // as it was then

        internal void Open()
        {
            _opened = _session.Result();
            AddList = AddMenu.Items.OfType<MenuItem>().Select(Entry).ToList();
            Draw();
            Closed += (_, _) =>
            {
                _seen.Stop();
                if (s_open == this) s_open = null;
                if (Dashboard is { } page && ReferenceEquals(page.TouchControllerArrange, this)) page.TouchControllerArrange = null;
            };
            s_open = this;
            ShowBeside();
            Shown(Environment.TickCount64);
            _seen.Tick += (_, _) => Look(Environment.TickCount64);
            _seen.Start();
            if (Dashboard is { } on) on.TouchControllerArrange = this;
        }

        private static ArrangeEntry Entry(MenuItem item)
        {
            var (kind, code) = item.Tag is ValueTuple<string, int> one ? one : (null, 0);
            return new ArrangeEntry(item.Header as string, kind, code, item.Items.OfType<MenuItem>().Select(Entry).ToList());
        }

        /// <summary>A page draws the window now.</summary>
        internal void Shown(long now) => _seenAt = now;

        internal void Look(long now)
        {
            if (now - _seenAt < UnseenMs) return;
            if (!_session.Result().SameAs(_opened)) DoneAsked?.Invoke();
            // Done has closed it, unless the pad cannot be kept.
            CancelAsked?.Invoke();
        }

        /// <summary>The box's display was changed for another.</summary>
        internal static void DisplayChanged() => s_open?.ScreenMoved();

        // -- The page's ways into the window --

        /// <summary>The mouse's drag distance in the page's own pixels, which
        /// the browser does not tell. It is the one Windows has at 96
        /// DPI.</summary>
        internal const double DragDistance = TouchControllerArrangeSession.MouseDragDefault;

        /// <param name="touch">A finger, and not the mouse or a pen.</param>
        /// <param name="scale">The size the page draws one of the display's
        /// pixels at.</param>
        internal void Press(int pointer, Point at, bool touch, double scale)
        {
            if (!touch) _session.SetMouseDragDistance(DragDistance / scale, DragDistance / scale);
            pointer = touch ? Math.Max(0, pointer) : MousePointer;
            if (_session.Drag == ArrangeDrag.None) _pressed = pointer;
            PointerDown(pointer, at, touch);
        }

        /// <summary>The pointer of the drag in hand, or the last one that had
        /// one.</summary>
        private int _pressed = MousePointer;

        /// <summary>Ends a drag whose page is gone, as WPF ends one whose capture
        /// was lost.</summary>
        internal void LetGo() => PointerLost(_pressed);

        /// <summary>An entry of Add's list, which has the control by its kind
        /// and slot.</summary>
        internal void Add(string kind, int code)
        {
            if (AddChoices().Contains((kind, code))) AddItem_Click(new MenuItem { Tag = (kind, code) }, new RoutedEventArgs());
        }

        private (RadioButton First, RadioButton Second)? ChoicesOf(string kind) => kind switch
        {
            TouchControllerControlKinds.Button => (ShapeRound, ShapePill),
            TouchControllerControlKinds.Stick => (StickFloating, StickFixed),
            TouchControllerControlKinds.Dpad => (DpadEight, DpadFour),
            TouchControllerControlKinds.Slider => (TriggerSlide, TriggerPress),
            _ => null,
        };

        /// <summary>One of the picked control's two choices.</summary>
        internal void Choose(bool first)
        {
            if (PickedKind is not { } kind || ChoicesOf(kind) is not { } pair) return;
            var radio = first ? pair.First : pair.Second;
            if (radio.IsChecked != true) radio.IsChecked = true;
        }

        internal void TypeLabel(string text)
        {
            if (PickedKind != null) LabelBox.Text = Within(text, TouchControllerArrangeSession.LabelMost);
        }

        internal void TypeName(string text)
        {
            NameBox.Text = Within(text, TouchControllerArrangeSession.NameMost);
        }

        /// <summary>MaxLength, which holds what is typed and not what is
        /// set.</summary>
        private static string Within(string text, int most) => text is null ? "" : text.Length <= most ? text : text[..most];

        internal void Remove() => Remove_Click(RemoveButton, new RoutedEventArgs());
        internal void SetGrid(bool on) => GridBox.IsChecked = on;
        internal void AutoFit() => AutoFit_Click(AutoFitButton, new RoutedEventArgs());
        internal void Done() => Done_Click(null, new RoutedEventArgs());
        internal void Cancel() => Cancel_Click(null, new RoutedEventArgs());
    }
}
