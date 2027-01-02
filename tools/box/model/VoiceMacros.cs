// Voice macros on the box (#317): the dialog the Devices page's Manage Voice
// Macros opens (lines.json DevicesPage.VoiceMacros.cs), which runs by its own
// lines (lines.json RegisterVoicePhraseDialog.Values.cs and
// DialogSettingResets.VoiceMacros.cs). The page shows the dialog. This file
// holds the dialog the Devices page has open, which the page reads, what the
// dialog's controls hold as the page reads them, the page's ways into its
// handlers, and the step that opens it.
//
// VoiceMacroService listens on each recording device ALSA lists
// (shims/BoundaryAudioEndpoints.cs) and recognizes with Vosk, whose library
// for the Pi is the box's own build (tools/libvosk). Windows' speech
// recognizer, PadForge's second engine, is not on the box. Each phrase the
// dialog registers or removes goes through VoicePhraseRegistry, whose
// RegistryChanged runs InputService's handler (InputService.cs 1045), which
// rebuilds the microphones' objects and the pickers and saves the settings.
using System.Collections;
using System.ComponentModel;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Input;

namespace PadForge.ViewModels
{
    public partial class DevicesViewModel
    {
        Views.RegisterVoicePhraseDialog _registerVoicePhraseDialog;

        /// <summary>The Voice Macros dialog the Devices page has open, which
        /// the page shows, or null while none is open. PadForge's Devices page
        /// shows it with ShowDialog (DevicesPage.xaml.cs 1117).</summary>
        public Views.RegisterVoicePhraseDialog RegisterVoicePhraseDialog
        {
            get => _registerVoicePhraseDialog;
            internal set => SetProperty(ref _registerVoicePhraseDialog, value);
        }
    }
}

namespace PadForge.Common
{
    /// <summary>PadForge's LiveText (Common/LiveText.cs) as far as the
    /// dialog's lines call it: Announce tells Windows' screen readers of a
    /// line's new words. The page's live line tells the browser's.</summary>
    [BoxModel.WpfShim]
    public static class LiveText
    {
        public static void Announce(TextBlock line) { }
    }
}

namespace PadForge.Views
{
    public partial class DevicesPage
    {
        /// <summary>ShowDialog for the Voice Macros dialog (1111). The dialog
        /// loads as ShowDialog shows it, so its Loaded line runs
        /// (RegisterVoicePhraseDialog.xaml.cs 91 at 068605b91), and then the page shows it
        /// from the Devices view model. When it closes, its Closed runs, as in
        /// WPF, where the close raises Closed before ShowDialog returns
        /// (Window.cs 4391-4395 and 4560): first the dialog's own, which stops
        /// its listening for phrases and its rows' timers (92), then the
        /// box's. No line of the handler follows ShowDialog.</summary>
        void ShowRegisterVoicePhraseDialog(RegisterVoicePhraseDialog dialog)
        {
            var vm = (ViewModels.DevicesViewModel)DataContext;
            dialog.Closed += (_, _) =>
            {
                dialog.Shut = true;
                if (ReferenceEquals(vm.RegisterVoicePhraseDialog, dialog)) vm.RegisterVoicePhraseDialog = null;
            };
            dialog.ShowAsDialog();
            dialog.Heard();
            vm.RegisterVoicePhraseDialog = dialog;
        }

        /// <summary>Manage Voice Macros (DevicesPage.xaml 2785-2787), a page
        /// call. WPF's ShowDialog turns off the program's other windows, so a
        /// second dialog cannot open while one is up, and here the call makes
        /// none: a dialog listens for phrases from its constructor on
        /// (RegisterVoicePhraseDialog.xaml.cs 101-104).</summary>
        internal void ManageVoicePhrases()
        {
            if (DataContext is ViewModels.DevicesViewModel { RegisterVoicePhraseDialog: null })
                ManageVoicePhrases_Click(this, new RoutedEventArgs());
        }
    }

    public partial class RegisterVoicePhraseDialog : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        /// <summary>The members the page reads, which PageRoot.VoiceMacros.cs
        /// gives the channel as the dialog's only members.</summary>
        internal static readonly string[] PageMembers =
        {
            "Title", "HeardTextText", "HeardBefore", "HeardPhrase", "HeardAfter", "HeardConfidenceText", "HeardConfidenceBrush",
            "PhraseBoxText", "NameBoxText", "PhrasesBlockVisible", "PhraseListItems", "VoiceMoreIsExpanded", "EnabledBoxIsChecked",
            "ModeBoxSelectedIndex", "ConfidenceSliderValue", "ConfidenceTextText",
        };

        readonly PageHeard _page = new(typeof(RegisterVoicePhraseDialog), PageMembers);

        /// <summary>Takes what each member reads as the page is about to read
        /// the dialog whole.</summary>
        internal void Heard() => _page.Heard(this);

        /// <summary>Tells the page which of what the dialog's controls hold
        /// changed since it last heard them (PageHeard). It runs after each of
        /// the page's calls on the dialog, after each phrase heard and once
        /// the speech model is there (lines.json
        /// RegisterVoicePhraseDialog.Values.cs).</summary>
        internal void Changed() => _page.Changed(this, PropertyChanged);

        string HeardRun(int at) => HeardText.Inlines.Count > at && HeardText.Inlines[at] is Run run ? run.Text ?? "" : "";

        /// <summary>The live line as a plain sentence: that the dialog waits,
        /// that listening is off, or that a phrase was registered (ShowLine,
        /// 168-174). Empty while the line shows a phrase heard, which is in
        /// the three runs below: WPF's line has either its Text or its runs,
        /// and the box's keeps the last Text beside them.</summary>
        public string HeardTextText => HeardText.Inlines.Count > 0 ? "" : HeardText.Text ?? "";

        /// <summary>The sentence on a phrase heard: what comes before the
        /// phrase, the phrase in SemiBold, and what comes after it (ShowHeard,
        /// 188-191).</summary>
        public string HeardBefore => HeardRun(0);
        public string HeardPhrase => HeardRun(1);
        public string HeardAfter => HeardRun(2);

        /// <summary>How sure the recognizer was, empty beside a plain sentence
        /// (173 and 196).</summary>
        public string HeardConfidenceText => HeardConfidence.Text ?? "";

        /// <summary>The key of the confidence's brush: ColdBrush, or
        /// TextFillColorTertiaryBrush for a phrase that did not fire
        /// (197-198).</summary>
        public string HeardConfidenceBrush => HeardConfidence.ResourceKeyOf(TextBlock.ForegroundProperty) as string ?? "";

        /// <summary>The phrase to say and its button's name
        /// (RegisterVoicePhraseDialog.xaml 70-77). The page sets each as it is
        /// typed in, so Register and Enter read what was typed
        /// (255-267).</summary>
        public string PhraseBoxText
        {
            get => PhraseBox.Text;
            set
            {
                if (Shut) return;
                PhraseBox.Text = value ?? string.Empty;
                Changed();
            }
        }

        public string NameBoxText
        {
            get => NameBox.Text;
            set
            {
                if (Shut) return;
                NameBox.Text = value ?? string.Empty;
                Changed();
            }
        }

        /// <summary>The heading and the list, which show with one phrase at
        /// least (RefreshList, 309).</summary>
        public bool PhrasesBlockVisible => PageHeard.Shows(PhrasesBlock);

        /// <summary>The registered phrases, PhraseListBox's rows (305-308).
        /// Each tells the page when its phrase was heard, and again when its
        /// light goes out (PhraseRow.IsActive, 39-49).</summary>
        public IEnumerable PhraseListItems => PhraseListBox.ItemsSource;

        /// <summary>Whether More is open. The constructor opens it when one of
        /// its settings is off its usual value (93-97), and the page opens and
        /// closes it.</summary>
        public bool VoiceMoreIsExpanded
        {
            get => VoiceMore.IsExpanded;
            set
            {
                if (Shut) return;
                VoiceMore.IsExpanded = value;
                Changed();
            }
        }

        /// <summary>Enable Voice Macros (RegisterVoicePhraseDialog.xaml
        /// 138-141). Setting it runs the switch's Checked and Unchecked
        /// handler, as each of the three settings below runs its own
        /// control's, Setting_Changed for all (233-251).</summary>
        public bool EnabledBoxIsChecked
        {
            get => EnabledBox.IsChecked == true;
            set
            {
                if (Shut) return;
                EnabledBox.IsChecked = value;
                Changed();
            }
        }

        /// <summary>The listening mode, 0 Always and 1 Push to Talk (150-155).
        /// An index the list does not hold changes nothing.</summary>
        public int ModeBoxSelectedIndex
        {
            get => ModeBox.SelectedIndex;
            set
            {
                if (Shut || value < 0) return;
                ModeBox.SelectedIndex = value;
                Changed();
            }
        }

        /// <summary>The confidence a phrase needs, 0.5 to 0.99 (163-167). The
        /// slider holds a value to its range.</summary>
        public double ConfidenceSliderValue
        {
            get => ConfidenceSlider.Value;
            set
            {
                if (Shut || double.IsNaN(value)) return;
                ConfidenceSlider.Value = value;
                Changed();
            }
        }

        /// <summary>The confidence as the language writes it (89 and
        /// 239).</summary>
        public string ConfidenceTextText => ConfidenceText.Text ?? "";

        /// <summary>Whether the dialog has closed. A call that reaches it
        /// after does nothing, as a closed window takes no click.</summary>
        internal bool Shut;

        /// <summary>Register (RegisterVoicePhraseDialog.xaml 79-81).</summary>
        internal void PressRegister()
        {
            if (Shut) return;
            RegisterButton_Click(RegisterBtn, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Enter in either box (73 and 77), which PhraseBox_KeyDown
        /// takes as Register (292-299). The page sends no other key, since the
        /// handler acts on none.</summary>
        internal void PressEnter()
        {
            if (Shut) return;
            PhraseBox_KeyDown(PhraseBox, new KeyEventArgs(Key.Enter));
            Changed();
        }

        /// <summary>A row's Remove (118-120), whose Tag is the row's phrase,
        /// for one of the list's rows, as only those take a click.</summary>
        internal void PressRemove(PhraseRow row)
        {
            if (Shut || row == null || !_rows.Contains(row)) return;
            RemoveButton_Click(new FrameworkElement { Tag = row.Phrase }, new RoutedEventArgs());
            Changed();
        }

        /// <summary>A setting's reset (142, 156 and 170), whose Tag names the
        /// setting: Enabled, Mode or Confidence.</summary>
        internal void PressReset(string field)
        {
            if (Shut || field is not ("Enabled" or "Mode" or "Confidence")) return;
            ResetSetting_Click(new FrameworkElement { Tag = field }, new RoutedEventArgs());
            Changed();
        }

        /// <summary>Close, and Escape, since Close is IsCancel and has no
        /// handler (36-37): WPF runs the window's cancel after the click,
        /// which sets DialogResult false on a dialog and closes it (Button.cs
        /// 247-276, Window.cs 3577-3583).</summary>
        internal void PressClose()
        {
            if (!Shut) DialogResult = false;
        }
    }
}
