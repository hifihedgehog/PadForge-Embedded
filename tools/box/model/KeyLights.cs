// The picture PadForge draws of a device's lights or of a keyboard's keys
// (KeyLightsView.cs), on a key colors step (PadPage.xaml 14765 and 14873).
// PadForge builds it in WPF. Its placement, its legends, its names and its
// pick by pressing are PadForge's own lines (lines.json
// KeyLightsView.Picture.cs, and KBMPreviewView.Picture.cs for the legends
// no layout writes). This part works out what Rebuild (276-319) and
// Refresh (472-523) draw, and pages/key-lights.js on the page draws it: the
// lights in the order Rebuild adds them, the placed ones then the chips,
// and how each is painted. The page lays the chips out, since their width is
// their legend's in the face the page draws it in (Rebuild 292-314). The
// page hands back what the picture's own handlers take: a click on a light,
// a drag across the picture, and the keys pressed while Select by Pressing
// Keys is on.
//
// A step reaches its picture through a holder beside it, the way its source
// pickers are held (SourcePickers.cs): the graph writes every public
// property of a step, MainWindow saves the settings on every change a step
// raises (WireMacroDirty, MainWindow.xaml.cs 8026-8037 at bb59658c8), so the holder
// raises its own changes. The holder makes a picture only while the step is
// a Set Key Colors or Clear Key Colors step, the two whose fields draw one
// (StepFieldsSetKeyColors and StepFieldsClearKeyColors).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Windows;
using PadForge.Common.Input;
using PadForge.Common.Input.Peripherals;
using PadForge.Resources.Strings;
using PadForge.ViewModels;

namespace PadForge.Views
{
    /// <summary>A light as the picture draws it (AddLight, KeyLightsView.cs
    /// 409-468): its index in the map, its box on the canvas, whether it is a
    /// chip under the picture, whether it is big (a chip, a key or a zone,
    /// which carry their legend and a corner of 4, or 6 for a chip, where any
    /// other light is a dot), the legend drawn on it, and the name a screen
    /// reader and the tooltip give it. A chip's box is the page's to lay
    /// out, so it goes out empty.</summary>
    public readonly record struct KeyLight(int Index, double X, double Y, double Width, double Height,
        bool Chip, bool Big, string Legend, string Name);

    /// <summary>How a light is painted (Refresh, KeyLightsView.cs 472-523):
    /// its own color or null, the Base layer's color it shows faded or null,
    /// whether its text is black on its own color (white otherwise), whether
    /// it is selected, its place in the order picked (0 for none) as a number
    /// and as the words drawn, and the words of its tooltip and its name for
    /// a screen reader.</summary>
    public readonly record struct KeyLightPaint(int? Own, int? Base, bool DarkText, bool Selected, int Order,
        string OrderText, string State);

    /// <summary>The picture's sizes the page draws by (KeyLightsView.cs
    /// 53-65): the width the picture is drawn to, a chip's height, the gap
    /// between chips, a chip's least width, a legend's size, and how much
    /// narrower than its key a legend's room is.</summary>
    public readonly record struct KeyLightsSizes(double Width, double ChipHeight, double ChipGap,
        double ChipMinWidth, double LegendSize, double LegendInset);

    public sealed partial class KeyLightsView : INotifyPropertyChanged
    {
        IKeyLightsSource _card;
        LightMap _builtMap;
        IReadOnlyList<KeyLight> _lights = Array.Empty<KeyLight>();
        IReadOnlyList<KeyLightPaint> _paints = Array.Empty<KeyLightPaint>();

        /// <summary>Picks made by a key still held, so Ctrl+Tab can take
        /// back the Ctrl or Shift it started with (KeyLightsView.cs
        /// 100-102).</summary>
        private readonly List<(int ScanKey, ushort Usage)> _held = new();

        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The picture of <paramref name="source"/>, drawn at once:
        /// a picture on the box is always in sight of the page that asks for
        /// it, which draws it while the step's fields show.</summary>
        internal KeyLightsView(IKeyLightsSource source)
        {
            _card = source;
            _card.LightsChanged += OnLightsChanged;
            _card.PropertyChanged += OnCardPropertyChanged;
            // The names of lights that are not keys are words. Held weakly
            // by Strings (KeyLightsView.cs 169-171).
            Strings.CultureChanged += OnCultureChanged;
            // The keys' legends are the picked layout's.
            BoxModel.KeyboardLayouts.Watch(this, v => v.Rebuild());
            Rebuild();
        }

        /// <summary>The lights in the order Rebuild adds them: the placed
        /// lights in their placement's order, then a chip for each light
        /// with no place, by index (KeyLightsView.cs 283-314).</summary>
        public IReadOnlyList<KeyLight> Lights => _lights;

        /// <summary>How each light of <see cref="Lights"/> is painted, in
        /// the same order.</summary>
        public IReadOnlyList<KeyLightPaint> Paints => _paints;

        public KeyLightsSizes Sizes => new(TargetWidth, ChipHeight, ChipGap, ChipMinWidth, LegendSize, LegendInset);

        /// <summary>Lets go of the source, when the step stops being a key
        /// colors step (KeyLightsView.cs 163-168 and 198-206, where the
        /// picture lets go when it leaves the tree).</summary>
        internal void Detach()
        {
            if (_card == null) return;
            _card.LightsChanged -= OnLightsChanged;
            _card.PropertyChanged -= OnCardPropertyChanged;
            Strings.CultureChanged -= OnCultureChanged;
            _card = null;
            _held.Clear();
        }

        void Raise([CallerMemberName] string member = null)
            => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(member));

        // KeyLightsView.cs 208-217.
        void OnLightsChanged()
        {
            if (_card == null || !ReferenceEquals(_card.Map, _builtMap)) Rebuild();
            else Refresh();
        }

        // KeyLightsView.cs 219-227. Turning picking on puts the focus in the
        // picture, which the page does.
        void OnCardPropertyChanged(object sender, PropertyChangedEventArgs e)
        {
            if (e.PropertyName != nameof(IKeyLightsSource.PickByPressing)) return;
            _held.Clear();
            HearOwn();
        }

        /// <summary>How long the picture counts as having the focus after the
        /// page last said so. The page says it again every two seconds, so a
        /// page that is gone without a word takes no keys.</summary>
        internal static int FocusMs = 5000;

        long _focusedUntil;
        OwnKeys _own;

        /// <summary>The page's picture has the focus. While it does, a key
        /// pressed at the box picks as one of the page's computer does: the
        /// lights are a keyboard's at the box (OwnKeys.cs).</summary>
        internal void Focused()
        {
            _focusedUntil = Environment.TickCount64 + FocusMs;
            HearOwn();
        }

        bool HearsOwn => _card?.PickByPressing == true && Environment.TickCount64 < _focusedUntil;

        void HearOwn() => (_own ??= new OwnKeys(() => HearsOwn, key => Pick(0, key))).Listen();

        // KeyLightsView.cs 234.
        void OnCultureChanged() => Rebuild();

        /// <summary>Rebuild (KeyLightsView.cs 276-319) without its canvas:
        /// the lights it adds, each as AddLight makes it (409-468), with the
        /// chips' boxes left to the page.</summary>
        void Rebuild()
        {
            _builtMap = _card?.Map;
            var map = _builtMap;
            var lights = new List<KeyLight>();
            if (map != null && map.Lights.Count > 0)
            {
                IntPtr layout = KbmHidKeyMap.UiLayout();
                var placed = map.Positioned ? PlaceByPosition(map) : PlaceByLayout(map);
                foreach (var (index, box) in placed)
                    lights.Add(LightOf(index, map.Lights[index], map.EdgeNumberOf(index), box, chip: false, layout));
                var onPicture = new HashSet<int>(placed.Select(p => p.Index));
                for (int i = 0; i < map.Lights.Count; i++)
                {
                    if (onPicture.Contains(i)) continue;
                    lights.Add(LightOf(i, map.Lights[i], map.EdgeNumberOf(i), default, chip: true, layout));
                }
            }
            _lights = lights;
            Raise(nameof(Lights));
            Refresh();
        }

        /// <summary>A light as AddLight makes it (KeyLightsView.cs 409-468):
        /// big for a chip, a key or a zone, its legend the source's or the
        /// picture's own, drawn only on a big light, and its name from the
        /// whole legend.</summary>
        KeyLight LightOf(int index, LightInfo light, int edgeNumber, Rect box, bool chip, IntPtr layout)
        {
            bool big = chip || light.Kind is LightKind.Key or LightKind.Zone;
            string legend = _card.LegendOf(index) ?? Legend(light, layout, edgeNumber);
            return new KeyLight(index, box.X, box.Y, box.Width, box.Height, chip, big,
                big ? legend : string.Empty, LightName(light, legend, layout));
        }

        /// <summary>Refresh (KeyLightsView.cs 472-523) without its brushes:
        /// a light's own color, else the Base layer's faded, else the key
        /// fill, the text black on a light color, the order picked, the
        /// selection, and the words its tooltip and name carry.</summary>
        void Refresh()
        {
            var paints = new List<KeyLightPaint>(_lights.Count);
            if (_card != null)
            {
                var selection = _card.Selection;
                var s = Strings.Instance;
                foreach (var v in _lights)
                {
                    int? own = _card.OwnColorOf(v.Index);
                    int? inherited = own.HasValue ? null : _card.BaseColorOf(v.Index);
                    bool selected = selection.Contains(v.Index);
                    string state;
                    if (own is int rgb)
                        state = string.Format(CultureInfo.CurrentCulture, s.Pad_Lighting_KeyColors_LightColor_Format, v.Name, Hex(rgb));
                    else if (inherited is int under)
                        state = string.Format(CultureInfo.CurrentCulture, s.Pad_Lighting_KeyColors_LightBaseLayer_Format,
                            v.Name, Hex(under), _card.BaseLayerName);
                    else
                        state = v.Name;
                    int place = _card.OrderOf(v.Index);
                    if (place > 0)
                        state = string.Format(CultureInfo.CurrentCulture, s.Pad_Lighting_KeyColors_LightOrder_Format, state, place);
                    paints.Add(new KeyLightPaint(own, inherited, own is int c && Luma(c) > 140, selected, place,
                        place > 0 ? place.ToString(CultureInfo.CurrentCulture) : string.Empty, state));
                }
            }
            _paints = paints;
            Raise(nameof(Paints));
        }

        /// <summary>Whether <paramref name="index"/> is a light the picture
        /// draws.</summary>
        bool Drawn(int index) => _lights.Any(v => v.Index == index);

        /// <summary>A click on a light (KeyLightsView.cs 455-459).</summary>
        internal void Click(int index)
        {
            if (_card == null || !Drawn(index)) return;
            _card.Toggle(index);
        }

        /// <summary>A drag's end (OnCanvasUp, KeyLightsView.cs 679-692):
        /// the lights the band covers join the picks, in the order the
        /// picture holds them, as PadForge goes through its visuals. The
        /// page tests the band against the boxes it drew.</summary>
        internal void DragEnd(IEnumerable<int> covered)
        {
            if (_card == null) return;
            var set = new HashSet<int>(covered);
            _card.SetSelection(_card.Selection.Concat(_lights.Where(v => set.Contains(v.Index)).Select(v => v.Index)));
        }

        /// <summary>A key pressed while the picture has the focus
        /// (OnPreviewKeyDown, KeyLightsView.cs 707-728), past its Ctrl+Tab
        /// branch (LeaveByTab) and past the Left Ctrl that AltGr sends, which
        /// the page drops as IsAltGrLeftControl does (738-745):
        /// <paramref name="scanKey"/> as ScanKey reads a key message (763-768)
        /// and <paramref name="vk"/> its key code.</summary>
        internal void KeyDown(int scanKey, int vk, bool repeat)
        {
            if (_card?.PickByPressing != true) return;
            if (repeat) return;
            if (Pick(scanKey, vk) is ushort usage) _held.Add((scanKey, usage));
        }

        /// <summary>Ctrl+Tab or Ctrl+Shift+Tab while picking (KeyLightsView.cs
        /// 714-723): the way out, where the Ctrl and Shift held for it are not
        /// picks. The page moves the focus.</summary>
        internal void LeaveByTab()
        {
            if (_card?.PickByPressing != true) return;
            foreach (var held in _held.Where(h => h.Usage is >= 0xE0 and <= 0xE7).ToList())
                _card.TogglePressed(held.Usage);
            _held.Clear();
        }

        /// <summary>A key released (OnPreviewKeyUp, KeyLightsView.cs
        /// 747-758). Windows sends Print Screen's release alone, so it picks
        /// on its release.</summary>
        internal void KeyUp(int scanKey, int vk)
        {
            if (_card?.PickByPressing != true) return;
            _held.RemoveAll(h => h.ScanKey == scanKey);
            if (vk == VK_SNAPSHOT) Pick(scanKey, vk);
        }

        /// <summary>The focus left the picture (KeyLightsView.cs 141-145).</summary>
        internal void FocusLost()
        {
            _held.Clear();
            _focusedUntil = 0;
        }
    }
}

namespace PadForge.ViewModels
{
    /// <summary>The holder of a step's key picture, kept beside the step
    /// (MacroAction.KeyLights). It holds a picture of the step's key picker
    /// (MacroItem.cs 4742) while the step is a Set Key Colors or Clear Key
    /// Colors step, and none otherwise.</summary>
    public sealed class MacroKeyLights : INotifyPropertyChanged
    {
        readonly MacroAction _step;
        PadForge.Views.KeyLightsView _picture;

        public event PropertyChangedEventHandler PropertyChanged;

        internal MacroKeyLights(MacroAction step)
        {
            _step = step;
            _step.PropertyChanged += OnStepChanged;
            Sync();
        }

        /// <summary>The step's picture, or null when its type draws none.</summary>
        public PadForge.Views.KeyLightsView Picture => _picture;

        void OnStepChanged(object sender, PropertyChangedEventArgs e)
        {
            if (string.IsNullOrEmpty(e.PropertyName) || e.PropertyName == nameof(MacroAction.Type)) Sync();
        }

        void Sync()
        {
            bool draws = _step.IsSetKeyColorsType || _step.IsClearKeyColorsType;
            if (draws == (_picture != null)) return;
            _picture?.Detach();
            _picture = draws ? new PadForge.Views.KeyLightsView(_step.KeyTargetPicker) : null;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(Picture)));
        }
    }

    /// <summary>The holder of the Key Colors card's picture (PadPage.xaml
    /// 12517-12518), kept beside the pad (PadViewModel.KeyColorsLights). The
    /// picture's source is the card, which lives as long as the pad
    /// (PadViewModel.cs 2815 at bb59658c8), so the holder makes the picture once. The
    /// card shows only while SyncKeyColorsCard finds a map for the device
    /// (PadPage.xaml.cs 5448-5462), and its picture draws no light
    /// otherwise, since the card's map is then empty (Detach, 338).</summary>
    public sealed class PadKeyLights
    {
        internal PadKeyLights(KeyColorsCardViewModel card) => Picture = new PadForge.Views.KeyLightsView(card);

        /// <summary>The card's picture.</summary>
        public PadForge.Views.KeyLightsView Picture { get; }
    }

    public partial class PadViewModel
    {
        PadKeyLights _keyColorsLights;

        /// <summary>The holder of the Key Colors card's picture, made on
        /// first use.</summary>
        public PadKeyLights KeyColorsLights => _keyColorsLights ??= new PadKeyLights(KeyColors);
    }

    public partial class MacroAction
    {
        static readonly ConditionalWeakTable<MacroAction, MacroKeyLights> s_keyLights = new();

        /// <summary>The holder of the step's key picture, made on first use
        /// and kept as long as the step lives.</summary>
        [System.Xml.Serialization.XmlIgnore]
        public MacroKeyLights KeyLights => s_keyLights.GetValue(this, step => new MacroKeyLights(step));
    }
}
