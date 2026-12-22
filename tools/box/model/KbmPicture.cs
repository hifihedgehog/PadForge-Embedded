// The picture of a Keyboard + Mouse slot (KBMPreviewView.xaml.cs): the slot's
// keyboard as its board, with the lock lights where it has them, over its
// mouse. PadForge builds it in WPF. Where each key goes, its legend, what the
// keyboard and the mouse can send and where the pointer's dot stands are
// PadForge's own lines (lines.json KBMPreviewView.Picture.cs). This part
// writes down what AddKey, BuildLedStrip and ApplyMouseCaps draw, for the
// page to draw it (web/kbm-preview.js).
//
// PadForge's view reads the slot's output on every frame while it shows, since
// neither KbmOutputSnapshot nor KbmKeyboardLeds raises a change (28-37 and
// 909-930). So the box reads them at a display's rate while its window shows
// the slot's pad, and sends the page what is lit each time that moved.
using System.ComponentModel;
using System.Numerics;
using System.Runtime.CompilerServices;
using System.Windows.Media;
using System.Windows.Threading;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Resources.Strings;
using PadForge.ViewModels;

namespace PadForge.Views
{
    /// <summary>A key as the picture draws it (AddKey, KBMPreviewView.xaml.cs
    /// 422-468): its key code and the mapping row it stands for, both none for
    /// a key no layout reaches, its legend, whether the legend is a glyph of
    /// the symbol face, its box on the board, and whether it takes clicks. A
    /// key that takes none is drawn faint.</summary>
    public readonly record struct KbmKey(int VKey, string Target, string Legend, bool Symbol,
        double X, double Y, double Width, double Height, bool Live);

    /// <summary>A lock light (BuildLedStrip, 481-545): where its dot starts,
    /// its key's name, the mark beside it, the row its key stands for, and
    /// whether it takes clicks.</summary>
    public readonly record struct KbmLight(double X, string Name, string Mark, string Target, bool Live);

    /// <summary>The keyboard half: the size it is drawn to, its keys, its lock
    /// lights, none on a keyboard without them, and the note under a board
    /// drawn as the nearest standard set, or null.</summary>
    public readonly record struct KbmBoard(double Width, double Height, IReadOnlyList<KbmKey> Keys,
        IReadOnlyList<KbmLight> Lights, string Note);

    /// <summary>What the slot's mouse has (ApplyMouseCaps, 685-746): its
    /// buttons in the engine's order, left, right, middle, back and forward,
    /// a wheel, and a wheel that tilts.</summary>
    public readonly record struct KbmMouse(bool Left, bool Right, bool Middle, bool Back, bool Forward,
        bool Wheel, bool Pan);

    /// <summary>What the slot sends now (OnRendering, 909-1049): the keys held
    /// by key code, the mouse's buttons as bits, the pointer's dot right and
    /// up from the ring's middle, -1 to 1, the wheel and its tilt by their
    /// signs, and the lock lights as bits, or -1 before the computer sets
    /// them.</summary>
    public readonly record struct KbmShown(int[] Keys, int Buttons, double X, double Y, int Scroll, int Tilt, int Lights);

    public sealed partial class KBMPreviewView : INotifyPropertyChanged
    {
        /// <summary>One frame of a 60 Hz display, as PageRoot.MidiReadout.cs
        /// has it.</summary>
        const int FrameMs = 16;

        /// <summary>The canvas PadForge's lines size and clear, with the keys
        /// they add in place of their elements.</summary>
        sealed class Canvas
        {
            public double Width, Height;
            public List<KbmKey> Children = new();
        }

        readonly Canvas KeyboardCanvas = new();
        readonly PadViewModel _vm;
        readonly DispatcherTimer _frames = new() { Interval = TimeSpan.FromMilliseconds(FrameMs) };
        List<KbmLight> _lights = new();
        string _note;
        KbmRawState _painted;
        bool _paintedValid;
        int _paintedLeds;

        public event PropertyChangedEventHandler PropertyChanged;

        internal KBMPreviewView(PadViewModel vm)
        {
            _vm = vm;
            _vm.PropertyChanged += OnVmPropertyChanged;
            _frames.Tick += (_, _) => ReadFrame();
            // The names and the note are words. Held weakly by Strings
            // (156 and 159-163).
            Strings.CultureChanged += OnCultureChanged;
            // The legends are the picked layout's. PadForge reads the layout
            // as its view loads.
            BoxModel.KeyboardLayouts.Watch(this, v => v.RebuildLayout());
            RebuildLayout();
        }

        public KbmBoard Board { get; private set; }

        public KbmMouse Mouse { get; private set; }

        /// <summary>The halves the slot drives (ApplySurfaceVisibility,
        /// 268-303). A slot set to Mouse Only draws no keyboard.</summary>
        public bool KeyboardShown => _vm.KbmConfig?.KeyboardEnabled ?? true;

        public bool MouseShown => _vm.KbmConfig?.MouseEnabled ?? true;

        /// <summary>What is lit. Nothing is before the first frame.</summary>
        public KbmShown Shown { get; private set; } = new(Array.Empty<int>(), 0, 0, 0, 0, 0, -1);

        /// <summary>Lets go of the slot, once it is no longer a Keyboard +
        /// Mouse one (Unbind, 184-196).</summary>
        internal void Unbind()
        {
            _frames.Stop();
            _vm.PropertyChanged -= OnVmPropertyChanged;
            Strings.CultureChanged -= OnCultureChanged;
        }

        /// <summary>The frames run while the box's window shows the slot's pad
        /// (134-137).</summary>
        internal void Showing(bool shown)
        {
            if (shown == _frames.IsEnabled) return;
            if (shown)
            {
                _paintedValid = false;
                ReadFrame();
                _frames.Start();
            }
            else _frames.Stop();
        }

        void Raise([CallerMemberName] string member = null)
            => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(member));

        void OnCultureChanged() => RebuildLayout();

        /// <summary>A picked keyboard or mouse is drawn as that device, and a
        /// surface mode shows its halves (OnVmPropertyChanged, 198-216).</summary>
        void OnVmPropertyChanged(object sender, PropertyChangedEventArgs e)
        {
            if (e.PropertyName is nameof(PadViewModel.KbmKeyboardDevice) or nameof(PadViewModel.KbmMouseDevice))
                RebuildLayout();
            else if (e.PropertyName == nameof(PadViewModel.KbmSurfaces))
            {
                Raise(nameof(KeyboardShown));
                Raise(nameof(MouseShown));
            }
        }

        // 218-235.
        void RebuildLayout()
        {
            _lights = new List<KbmLight>();
            _note = null;
            // A new list, since the last one is on its way to the page.
            KeyboardCanvas.Children = new List<KbmKey>();
            BuildKeyboardCanvas();
            Board = new KbmBoard(KeyboardCanvas.Width, KeyboardCanvas.Height, KeyboardCanvas.Children, _lights, _note);
            Raise(nameof(Board));
            Mouse = MouseOf(KbmDeviceCatalog.CapsOf(BoxModel.KbmDefaults.Mouse(_vm.KbmMouseDevice)));
            Raise(nameof(Mouse));
        }

        /// <summary>One key (AddKey, 422-468). Its tooltip is its mapping
        /// row's name, or its legend, which the page has.</summary>
        void AddKey(int vk, string legend, FontFamily font, double x, double y, double w, double h, bool sendable)
        {
            bool live = sendable && InputManager.IsKbmKeyTarget(vk);
            KeyboardCanvas.Children.Add(new KbmKey(vk, vk >= 0 ? $"KbmKey{vk:X2}" : null, legend ?? string.Empty,
                font != null, x, y, w, h, live));
        }

        /// <summary>The lock lights in the board's top right corner
        /// (BuildLedStrip, 481-545).</summary>
        void BuildLedStrip(double right, KbmDeviceCaps caps)
        {
            var s = Strings.Instance;
            string[] names = { s.Key_NumLock, s.Key_CapsLock, s.Key_ScrollLock };
            // The last is the arrow of line 491, by its code.
            string[] marks = { "1", "A", ((char)0x21E9).ToString() };
            for (int i = 0; i < 3; i++)
            {
                int vk = LockLightKeys[i];
                bool live = (caps == null || DeviceSends(caps, vk)) && InputManager.IsKbmKeyTarget(vk);
                _lights.Add(new KbmLight(right - (3 - i) * 22, names[i], marks[i], $"KbmKey{vk:X2}", live));
            }
        }

        // ApplyMouseCaps (691-719).
        static KbmMouse MouseOf(KbmDeviceCaps caps)
        {
            bool Has(int button) => caps == null || caps.CanSendMouseButton(button);
            return new KbmMouse(Has(0), Has(1), Has(2), Has(3), Has(4),
                caps == null || caps.HasWheel, caps == null || caps.HasPan);
        }

        /// <summary>One frame (OnRendering, 920-930): the output as the page
        /// draws it, when it moved.</summary>
        void ReadFrame()
        {
            var kbm = _vm.KbmOutputSnapshot;
            int leds = _vm.KbmKeyboardLeds;
            if (_paintedValid && SamePreviewState(kbm, _painted) && leds == _paintedLeds) return;
            _painted = kbm;
            _paintedValid = true;
            _paintedLeds = leds;
            var held = new List<int>();
            HeldIn(kbm.Keys0, 0, held);
            HeldIn(kbm.Keys1, 64, held);
            HeldIn(kbm.Keys2, 128, held);
            HeldIn(kbm.Keys3, 192, held);
            var (x, y) = PointerOf(kbm);
            Shown = new KbmShown(held.ToArray(), kbm.MouseButtons, Math.Round(x, 4), Math.Round(y, 4),
                Math.Sign(kbm.ScrollDelta), Math.Sign(kbm.ScrollDeltaH), leds);
            Raise(nameof(Shown));
        }

        static void HeldIn(ulong word, int first, List<int> held)
        {
            for (; word != 0; word &= word - 1) held.Add(first + BitOperations.TrailingZeroCount(word));
        }
    }
}

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        PadForge.Views.KBMPreviewView _kbmPicture;
        bool _kbmPictureWired, _kbmPictureShows;

        /// <summary>The slot's picture while it is a Keyboard + Mouse one, or
        /// null (ApplyViewMode, PadPage.xaml.cs 880-890).</summary>
        public PadForge.Views.KBMPreviewView KbmPicture => _kbmPicture;

        /// <summary>Makes the picture, and again on a new type. Wires
        /// once.</summary>
        internal void WireKbmPicture()
        {
            if (_kbmPictureWired) return;
            _kbmPictureWired = true;
            PropertyChanged += (_, e) => { if (e.PropertyName == nameof(OutputType)) SyncKbmPicture(); };
            SyncKbmPicture();
        }

        /// <summary>Whether the box's window shows this pad
        /// (ShowPageOnBox).</summary>
        void ShowKbmPicture(bool shown)
        {
            _kbmPictureShows = shown;
            _kbmPicture?.Showing(shown);
        }

        void SyncKbmPicture()
        {
            bool draws = OutputType == VirtualControllerType.KeyboardMouse;
            if (draws == (_kbmPicture != null)) return;
            _kbmPicture?.Unbind();
            _kbmPicture = draws ? new PadForge.Views.KBMPreviewView(this) : null;
            _kbmPicture?.Showing(_kbmPictureShows);
            // What the page draws and no setting, as RaiseKbmRows has it.
            bool suppress = SuppressSettingsDirty;
            SuppressSettingsDirty = true;
            try { OnPropertyChanged(nameof(KbmPicture)); }
            finally { SuppressSettingsDirty = suppress; }
        }
    }
}
