// The Shift Layer window on the box. PadForge's pad page opens it from
// + Shift Layer and from a tab's Configure (lines.json PadPage.Layers.cs),
// and the window runs by its own lines (lines.json
// ShiftActivatorDialog.Values.cs). The page shows the window. This file
// holds the window the pad has open, which the page reads, what the
// window's controls hold as the page reads and sets them, the page's ways
// into the window's handlers, and the step that opens it.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using PadForge.ViewModels;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        Views.ShiftActivatorDialog _shiftDialog;

        /// <summary>The Shift Layer window the pad's page has open, which the
        /// page shows, or null while none is open. PadForge's pad page shows
        /// it with ShowDialog (PadPage.xaml.cs 3291, 3450 and 3495).</summary>
        public Views.ShiftActivatorDialog ShiftDialog
        {
            get => _shiftDialog;
            internal set => SetProperty(ref _shiftDialog, value);
        }
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>ShowDialog for the Shift Layer window (3271, 3412 and
        /// 3457). The window loads as ShowDialog shows it, so its Loaded lines
        /// run (ShiftActivatorDialog.xaml.cs 163, 386 and 440-444 at b09a9a31c), and then
        /// the page shows it. When the window closes with DialogResult true,
        /// ShowDialog returns true and the handler's lines after it run
        /// (saved). Any other close returns at ShowDialog, and none of them
        /// run. The window's own Closed lines run first, as in WPF, where the
        /// close ends the dialog's loop (Window.cs 4391-4395 and 4428) and
        /// raises Closed (4560) before ShowDialog returns.</summary>
        void ShowShiftDialog(ShiftActivatorDialog dlg, Action saved)
        {
            var pad = _currentPadVm;
            dlg.Closed += (_, _) =>
            {
                // The icon picker the window's icon button opened closes
                // with the window. No page call closes the window while the
                // picker is open (PageRoot.Refuses), as in WPF a press on the
                // window lands outside the popup, which only closes it
                // (Popup.cs 1102-1122). This covers any other close.
                if (pad.IconPickerPopup != null) pad.IconPickerPopup.IsOpen = false;
                if (ReferenceEquals(pad.ShiftDialog, dlg)) pad.ShiftDialog = null;
                if (dlg.DialogResult == true) saved();
            };
            dlg.ShowAsDialog();
            dlg.Heard();
            pad.ShiftDialog = dlg;
        }
    }

    public partial class ShiftActivatorDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.Layers.cs
        /// gives the channel as the window's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "Subtitle", "DeleteLayerButtonVisible", "HintTextText", "HintTextVisible",
            "IconPickerGlyphText", "IconPickerGlyphVisible", "IconPickerImageVisible", "IconPickerImageUrl", "LayerNameBoxText",
            "InputRowVisible", "InputLabelText", "InputComboGroups", "InputComboSelectedItem", "InputComboToolTip",
            "InputPlaceholderVisible", "InputRecordButtonContent", "ChordSecondRowVisible", "ChordLabelText",
            "ChordSecondComboGroups", "ChordSecondComboSelectedItem", "ChordSecondComboToolTip",
            "ChordSecondPlaceholderVisible", "ChordSecondRecordButtonContent", "AxisThresholdRowVisible",
            "AxisThresholdSliderValue", "UnmappedRowVisible", "InheritUnmappedComboSelectedIndex", "ShiftMoreVisible",
            "ShiftMoreIsExpanded", "ShiftMoreHint", "ModeComboItems", "ModeComboSelectedValue", "KindRowVisible",
            "KindComboItems", "KindComboSelectedValue", "HostLayerRowVisible", "HostLayerComboItems",
            "HostLayerComboSelectedValue", "FireOnReleaseBoxVisible", "FireOnReleaseBoxIsChecked",
            "PostponeMappingBoxVisible", "PostponeMappingBoxIsChecked", "CycleBlockVisible", "CycleLayersListItems",
            "CycleLayersListSelectedItems", "CycleWrapBoxIsChecked", "CycleIncludeBaseBoxIsChecked", "DelayRowVisible",
            "DelaySliderValue", "AutoCancelRowVisible", "AutoCancelSliderValue", "FlyoutRowVisible",
            "FlyoutLabelToolTip", "FlyoutComboToolTip", "FlyoutComboItems", "FlyoutComboSelectedValue", "ColorPickerRed",
            "ColorPickerGreen", "ColorPickerBlue", "ColorHexBoxText", "ColorPreviewFillVisible", "BodyPanelRows",
            "MorePanelRows",
        };

        static readonly System.Reflection.PropertyInfo[] PageProps =
            PageMembers.Select(n => typeof(ShiftActivatorDialog).GetProperty(n)).ToArray();

        // What each member read when the page last heard it, a list as a copy
        // of its items. Null until the window is published.
        object[] _heard;

        static object Copy(object v) => v is IEnumerable e && v is not string ? e.Cast<object>().ToList() : v;

        static bool Same(object was, object now) =>
            was is List<object> items && now is IEnumerable e && now is not string
                ? items.SequenceEqual(e.Cast<object>())
                : Equals(was, now);

        /// <summary>Takes what each member reads as the page is about to read
        /// the window whole.</summary>
        internal void Heard() => _heard = PageProps.Select(p => Copy(p.GetValue(this))).ToArray();

        /// <summary>Tells the page which of what the window's controls hold
        /// changed. It runs after each of the page's sets and calls on the
        /// window, since a handler can change any control, and raises each
        /// member whose value differs from what the page last heard, as WPF
        /// sets a binding's target only when the value differs
        /// (DependencyObject.cs 1512, 3375-3387). A list counts as changed
        /// when its items do. Before the window is published it raises
        /// every member.</summary>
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
                if (Same(_heard[i], now)) continue;
                _heard[i] = Copy(now);
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(PageMembers[i]));
            }
        }

        static bool Shows(UIElement e) => e.Visibility == Visibility.Visible;

        // The foot and the name row.

        /// <summary>Whether Delete Layer shows: for a layer that exists
        /// (432-434).</summary>
        public bool DeleteLayerButtonVisible => Shows(DeleteLayerButton);

        /// <summary>The hint over the foot's buttons, which Save shows when its
        /// gate holds the window open (ShowHint, 1044-1048).</summary>
        public string HintTextText => HintText.Text;
        public bool HintTextVisible => Shows(HintText);

        /// <summary>The icon button's glyph and whether it or the picture
        /// shows (ShowSelectedIcon, 1097-1104).</summary>
        public string IconPickerGlyphText => IconPickerGlyph.Text;
        public bool IconPickerGlyphVisible => Shows(IconPickerGlyph);
        public bool IconPickerImageVisible => Shows(IconPickerImage);

        /// <summary>The picture's address on the page, or null for
        /// none.</summary>
        public string IconPickerImageUrl => BoxModel.PagePictures.UrlOf(IconPickerImage.Source);

        /// <summary>The name box's text. The page sets it as the box is
        /// typed in.</summary>
        public string LayerNameBoxText
        {
            get => LayerNameBox.Text;
            set { LayerNameBox.Text = value; Changed(); }
        }

        // The input rows.

        public bool InputRowVisible => Shows(InputRow);
        public string InputLabelText => InputLabel.Text;

        /// <summary>The input picker's groups, each a device's name and its
        /// inputs (RefreshInputComboSources, 635-655).</summary>
        public IEnumerable InputComboGroups => (InputCombo.ItemsSource as ICollectionView)?.Groups;

        /// <summary>The picked input. Setting it runs the picker's
        /// SelectionChanged handler (ShiftActivatorDialog.xaml 125). An input
        /// the picker does not list changes nothing, as in WPF (Selector.cs
        /// 393-408).</summary>
        public InputChoice InputComboSelectedItem
        {
            get => InputCombo.SelectedItem as InputChoice;
            set { InputCombo.SelectedItem = value; Changed(); }
        }

        /// <summary>The picker's tooltip, the picked input's device
        /// (ShowInputPick, 626-633).</summary>
        public object InputComboToolTip => InputCombo.ToolTip;
        public bool InputPlaceholderVisible => Shows(InputPlaceholder);

        /// <summary>The Record button's glyph, which shows whether it records
        /// (ShowRecording, 778-782).</summary>
        public object InputRecordButtonContent => InputRecordButton.Content;

        public bool ChordSecondRowVisible => Shows(ChordSecondRow);
        public string ChordLabelText => ChordLabel.Text;
        public IEnumerable ChordSecondComboGroups => (ChordSecondCombo.ItemsSource as ICollectionView)?.Groups;

        /// <summary>The second picked input. Setting it runs the picker's
        /// SelectionChanged handler (ShiftActivatorDialog.xaml 156).</summary>
        public InputChoice ChordSecondComboSelectedItem
        {
            get => ChordSecondCombo.SelectedItem as InputChoice;
            set { ChordSecondCombo.SelectedItem = value; Changed(); }
        }

        public object ChordSecondComboToolTip => ChordSecondCombo.ToolTip;
        public bool ChordSecondPlaceholderVisible => Shows(ChordSecondPlaceholder);
        public object ChordSecondRecordButtonContent => ChordSecondRecordButton.Content;

        public bool AxisThresholdRowVisible => Shows(AxisThresholdRow);

        /// <summary>The axis threshold, 0.05 to 1 (ShiftActivatorDialog.xaml
        /// 183). The slider holds a value to its range.</summary>
        public double AxisThresholdSliderValue
        {
            get => AxisThresholdSlider.Value;
            set { AxisThresholdSlider.Value = value; Changed(); }
        }

        public bool UnmappedRowVisible => Shows(UnmappedRow);

        /// <summary>What unmapped controls do: 0 Fall Through to Base, 1 Do
        /// Nothing (ShiftActivatorDialog.xaml 199-203).</summary>
        public int InheritUnmappedComboSelectedIndex
        {
            get => InheritUnmappedCombo.SelectedIndex;
            set { InheritUnmappedCombo.SelectedIndex = value; Changed(); }
        }

        // More.

        public bool ShiftMoreVisible => Shows(ShiftMore);

        /// <summary>Whether More is open. The constructor opens it for a layer
        /// that uses one of its settings (435 and UsesMore, 603-613), and the
        /// page opens and closes it.</summary>
        public bool ShiftMoreIsExpanded
        {
            get => ShiftMore.IsExpanded;
            set { ShiftMore.IsExpanded = value; Changed(); }
        }

        public string ShiftMoreHint => ShiftMore.Hint;

        /// <summary>The modes, each its Value, Name and Description
        /// (BuildModeOptions, 691-703).</summary>
        public IEnumerable ModeComboItems => ModeCombo.ItemsSource;

        /// <summary>The mode. Setting it runs ModeCombo_SelectionChanged
        /// (663-666).</summary>
        public string ModeComboSelectedValue
        {
            get => ModeCombo.SelectedValue as string;
            set { ModeCombo.SelectedValue = value; Changed(); }
        }

        public bool KindRowVisible => Shows(KindRow);

        /// <summary>The kinds of input (BuildKindOptions, 680-689).</summary>
        public IEnumerable KindComboItems => KindCombo.ItemsSource;

        /// <summary>The kind of input. Setting it runs
        /// KindCombo_SelectionChanged (657-661).</summary>
        public string KindComboSelectedValue
        {
            get => KindCombo.SelectedValue as string;
            set { KindCombo.SelectedValue = value; Changed(); }
        }

        public bool HostLayerRowVisible => Shows(HostLayerRow);

        /// <summary>The layers this one can be hosted on, each its LayerMask
        /// and DisplayName.</summary>
        public IEnumerable HostLayerComboItems => HostLayerCombo.ItemsSource;

        /// <summary>The host layer's mask, empty for any layer.</summary>
        public string HostLayerComboSelectedValue
        {
            get => HostLayerCombo.SelectedValue as string;
            set { HostLayerCombo.SelectedValue = value; Changed(); }
        }

        public bool FireOnReleaseBoxVisible => Shows(FireOnReleaseBox);

        public bool FireOnReleaseBoxIsChecked
        {
            get => FireOnReleaseBox.IsChecked == true;
            set { FireOnReleaseBox.IsChecked = value; Changed(); }
        }

        public bool PostponeMappingBoxVisible => Shows(PostponeMappingBox);

        public bool PostponeMappingBoxIsChecked
        {
            get => PostponeMappingBox.IsChecked == true;
            set { PostponeMappingBox.IsChecked = value; Changed(); }
        }

        public bool CycleBlockVisible => Shows(CycleBlock);

        /// <summary>The layers a Cycle layer can step through.</summary>
        public IEnumerable CycleLayersListItems => CycleLayersList.ItemsSource;

        /// <summary>The layers picked for the cycle. Setting it picks those
        /// the list holds and no others, as clicks on a list of
        /// SelectionMode Multiple do (ShiftActivatorDialog.xaml 296-297).</summary>
        public IList<object> CycleLayersListSelectedItems
        {
            get => CycleLayersList.SelectedItems;
            set
            {
                var picked = (value ?? Array.Empty<object>()).Where(i => CycleLayersList.Items.Contains(i)).Distinct().ToList();
                foreach (var gone in CycleLayersList.SelectedItems.Where(i => !picked.Contains(i)).ToList())
                    CycleLayersList.SelectedItems.Remove(gone);
                foreach (var added in picked)
                    if (!CycleLayersList.SelectedItems.Contains(added)) CycleLayersList.SelectedItems.Add(added);
                Changed();
            }
        }

        public bool CycleWrapBoxIsChecked
        {
            get => CycleWrapBox.IsChecked == true;
            set { CycleWrapBox.IsChecked = value; Changed(); }
        }

        public bool CycleIncludeBaseBoxIsChecked
        {
            get => CycleIncludeBaseBox.IsChecked == true;
            set { CycleIncludeBaseBox.IsChecked = value; Changed(); }
        }

        public bool DelayRowVisible => Shows(DelayRow);

        /// <summary>The delay in ms, 0 to 2000 (ShiftActivatorDialog.xaml
        /// 328).</summary>
        public double DelaySliderValue
        {
            get => DelaySlider.Value;
            set { DelaySlider.Value = value; Changed(); }
        }

        public bool AutoCancelRowVisible => Shows(AutoCancelRow);

        /// <summary>The auto-cancel time in ms, 0 to 30000
        /// (ShiftActivatorDialog.xaml 350).</summary>
        public double AutoCancelSliderValue
        {
            get => AutoCancelSlider.Value;
            set { AutoCancelSlider.Value = value; Changed(); }
        }

        public bool FlyoutRowVisible => Shows(FlyoutRow);

        /// <summary>The flyout row's tooltip, which differs for Base
        /// (InitFlyoutRow, 196-213).</summary>
        public object FlyoutLabelToolTip => FlyoutLabel.ToolTip;

        /// <summary>The flyout picker's tooltip, the row's text again
        /// (InitFlyoutRow, 209-211).</summary>
        public object FlyoutComboToolTip => FlyoutCombo.ToolTip;
        public IEnumerable FlyoutComboItems => FlyoutCombo.ItemsSource;

        public string FlyoutComboSelectedValue
        {
            get => FlyoutCombo.SelectedValue as string;
            set { FlyoutCombo.SelectedValue = value; Changed(); }
        }

        /// <summary>The color plate's color. A change runs the window's
        /// watcher on the plate (147-156 and 409-418, OnColorPickerChanged
        /// 472-477), as a drag on the plate, its sliders or their boxes does
        /// (ShiftActivatorDialog.xaml 400 and 426-452).</summary>
        public byte ColorPickerRed
        {
            get => ColorPicker.Red;
            set { ColorPicker.Red = value; Changed(); }
        }

        public byte ColorPickerGreen
        {
            get => ColorPicker.Green;
            set { ColorPicker.Green = value; Changed(); }
        }

        public byte ColorPickerBlue
        {
            get => ColorPicker.Blue;
            set { ColorPicker.Blue = value; Changed(); }
        }

        /// <summary>The hex box's text. The page sets it as the box is typed
        /// in, and its Enter and leaving the box apply it
        /// (ColorHexBox_KeyDown and ColorHexBox_LostFocus).</summary>
        public string ColorHexBoxText
        {
            get => ColorHexBox.Text;
            set { ColorHexBox.Text = value; Changed(); }
        }

        /// <summary>Whether the swatch shows a color: Hidden while the layer
        /// has none (UpdateHexBoxFromPicker, 482-487).</summary>
        public bool ColorPreviewFillVisible => Shows(ColorPreviewFill);

        /// <summary>The names of the rows the two panels hold, in order. A row
        /// with no name is empty. Base's window moves the flyout row and the
        /// color from More to the body (CollapseForBaseMode, 181-189).</summary>
        public IList<string> BodyPanelRows => BodyPanel.Children.Select(c => (c as FrameworkElement)?.Name ?? "").ToList();
        public IList<string> MorePanelRows => MorePanel.Children.Select(c => (c as FrameworkElement)?.Name ?? "").ToList();

        // The page's calls on the window's handlers.

        static RoutedEventArgs Args() => new();

        internal void Save() { SaveButton_Click(SaveButton, Args()); Changed(); }

        /// <summary>The foot's Cancel, and Escape. Cancel is IsCancel
        /// (ShiftActivatorDialog.xaml 81-82), so WPF's Button runs the
        /// window's cancel command (Button.cs 255-274), which sets
        /// DialogResult false (Window.cs 3577-3583) and so closes the
        /// window.</summary>
        internal void Cancel() { DialogResult = false; Changed(); }

        internal void DeleteLayer() { DeleteLayerButton_Click(DeleteLayerButton, Args()); Changed(); }

        /// <summary>The icon button (ShiftActivatorDialog.xaml 96-97), which
        /// opens the shared icon picker under it (1106-1115). Its pick sets
        /// the button's glyph or picture.</summary>
        internal void PickIcon() { IconPickerButton_Click(IconPickerButton, Args()); Changed(); }

        /// <summary>The Record button beside an input's picker
        /// (ShiftActivatorDialog.xaml 136-138 and 167-169). The first press
        /// starts a recording on the slot's devices, and the input the
        /// recorder hears goes into the picker (724-733 and 743-752).</summary>
        internal void InputRecord() { InputRecord_Click(InputRecordButton, Args()); Changed(); HearRecording(); }
        internal void ChordSecondRecord() { ChordSecondRecord_Click(ChordSecondRecordButton, Args()); Changed(); HearRecording(); }

        System.Windows.Threading.DispatcherTimer _hearing;

        /// <summary>Tells the page what a recording changed when it ends by
        /// itself: with an input, which the recorder hands over on a tick of
        /// its own (RecorderService.cs 1340-1360 and 1657-1677), or with none
        /// after its time (909-913). No page call runs then, so the window
        /// looks every 33 ms, the recorder's own pace (RecorderService.cs,
        /// PollIntervalMs), whether it still records. Nothing the page shows
        /// changes until it ends.</summary>
        void HearRecording()
        {
            if (_recorder?.IsRecording != true) return;
            if (_hearing == null)
            {
                _hearing = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromMilliseconds(33) };
                _hearing.Tick += (_, _) =>
                {
                    if (_recorder?.IsRecording == true) return;
                    _hearing.Stop();
                    Changed();
                };
            }
            _hearing.Start();
        }

        internal void InputClear() { InputClear_Click(InputClearButton, Args()); Changed(); }
        internal void ChordSecondClear() { ChordSecondClear_Click(ChordSecondClearButton, Args()); Changed(); }

        /// <summary>A row's reset, which carries its setting's name in its Tag
        /// (ShiftActivatorDialog.xaml 189-379, DialogSettingResets.cs
        /// 7-30).</summary>
        internal void ResetSetting(string tag) { ResetSetting_Click(new FrameworkElement { Tag = tag }, Args()); Changed(); }

        internal void ResetDelay() { ResetDelay_Click(this, Args()); Changed(); }
        internal void ResetAutoCancel() { ResetAutoCancel_Click(this, Args()); Changed(); }
        internal void ClearColor() { ClearColor_Click(ClearColorButton, Args()); Changed(); }
        internal void ResetRed() { ResetRed_Click(this, Args()); Changed(); }
        internal void ResetGreen() { ResetGreen_Click(this, Args()); Changed(); }
        internal void ResetBlue() { ResetBlue_Click(this, Args()); Changed(); }

        /// <summary>Enter in the hex box (ColorHexBox_KeyDown, 489-493).</summary>
        internal void ColorHexEnter()
        {
            ColorHexBox_KeyDown(ColorHexBox, new System.Windows.Input.KeyEventArgs(System.Windows.Input.Key.Enter));
            Changed();
        }

        /// <summary>The hex box losing the focus (ColorHexBox_LostFocus,
        /// 495-496).</summary>
        internal void ColorHexLostFocus() { ColorHexBox_LostFocus(ColorHexBox, Args()); Changed(); }
    }
}
