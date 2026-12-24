// The pad's shift layers: the add, configure, rename, copy, paste, clear and
// delete that PadForge's pad page runs from its layer bar (PadPage.xaml.cs
// 3239-3291, 3394-3538, 3648-3754 and 3801-3972 at bb59658c8). A lines.json slice,
// PadPage.Layers.cs, copies + Shift Layer's and Configure's lines in two
// parts at each ShowDialog of the Shift Layer window, which the box runs and
// the page shows (ShiftDialog.cs), the rename's lines after its popup, Copy,
// Paste and Clear whole, the delete's lines in two parts at its confirm,
// which the box runs and the page shows (Confirm.cs), and the helpers they
// call (3540-3635, 3787-3799 and 3974-4297). The page shows the rename popup
// and calls the handlers on the pad's own page through PageRoot.Layers.cs.
// This file holds what the rename popup's controls hold, the pad's page that
// runs the handlers, and what the Engage card's Layer picker does as its
// layer goes.
using System.Collections.Generic;
using System.Collections.Specialized;
using System.ComponentModel;
using System.Linq;
using System.Runtime.CompilerServices;

namespace PadForge.ViewModels
{
    /// <summary>
    /// What PadForge's rename popup holds (PadPage.xaml's RenameLayerPopup,
    /// RenameLayerBox and RenameLayerHint): whether it is open, the text the
    /// handler puts in its box, and the hint under the box. The page shows
    /// them and sends the box's text with Save. A value is raised when it
    /// changes.
    /// </summary>
    public sealed class LayerRenamePopup : INotifyPropertyChanged
    {
        bool _isOpen, _hintVisible;
        string _text = "", _hintText = "";

        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>RenameLayerPopup.IsOpen.</summary>
        public bool IsOpen { get => _isOpen; internal set => Take(ref _isOpen, value); }

        /// <summary>RenameLayerBox.Text as the handler sets it when the popup
        /// opens (PadPage.xaml.cs 3687-3689).</summary>
        public string Text { get => _text; internal set => Take(ref _text, value); }

        /// <summary>RenameLayerHint.Text.</summary>
        public string HintText { get => _hintText; internal set => Take(ref _hintText, value); }

        /// <summary>Whether RenameLayerHint shows: its Visibility, Visible or
        /// Collapsed (3673, 3711 and 3730).</summary>
        public bool HintVisible { get => _hintVisible; internal set => Take(ref _hintVisible, value); }

        void Take<T>(ref T field, T value, [CallerMemberName] string member = null)
        {
            if (EqualityComparer<T>.Default.Equals(field, value)) return;
            field = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(member));
        }
    }

    public partial class PadViewModel
    {
        /// <summary>The pad's rename popup, which the pad's page opens and
        /// closes for the pad.</summary>
        public LayerRenamePopup RenameLayerPopup { get; } = new();

        /// <summary>The pad's own page (WireSelectedDeviceCaps), which runs
        /// the layer handlers for the pad, as PadForge's page runs them for
        /// the pad it shows. Null until the sidebar lists the pad.</summary>
        internal PadForge.Views.PadPage LayersPage => _deviceFactsPage;

        bool _gyroLayerWired;

        /// <summary>Gives the Engage card's Layer picker Base when the layer
        /// it shows has left its list. In PadForge the ComboBox does it: it
        /// writes null as its picked item goes, which the setter takes for
        /// Base (PadPage.xaml 9223-9226, PadViewModel.GyroActivation.cs
        /// 83-91). Without it the card would go on editing a layer that is
        /// gone. The list lets an entry go only once every layer it keeps is
        /// in it (ReconcileLayerChoices, PadViewModel.cs 3060-3105), so a new
        /// or a moved entry needs no look. Wires once.</summary>
        internal void WireGyroLayer()
        {
            if (_gyroLayerWired) return;
            _gyroLayerWired = true;
            SwitchLayerChoices.CollectionChanged += (_, e) =>
            {
                if (e.Action is NotifyCollectionChangedAction.Add or NotifyCollectionChangedAction.Move) return;
                if (!SwitchLayerChoices.Any(l => l.LayerMask == GyroActivationLayer)) GyroActivationLayer = "Base";
            };
        }
    }
}
