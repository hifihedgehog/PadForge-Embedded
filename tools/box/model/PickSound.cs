// The Pick a Sound window on the box. The Play Sound step's Browse... opens
// it through PadForge's pad page lines (lines.json PadPage.SoundFiles.cs),
// and the window runs by its own lines (lines.json
// PickSoundDialog.Values.cs). The page shows the window. This file holds
// the window the pad has open, which the page reads, what the window's
// controls hold as the page reads them, the page's ways into the window's
// handlers and the step's buttons, and the step that opens the window.
using System;
using System.Collections;
using System.Windows;
using PadForge.ViewModels;

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        Views.PickSoundDialog _pickSoundDialog;

        /// <summary>The Pick a Sound window the pad's page has open, which
        /// the page shows, or null while none is open. PadForge's pad page
        /// shows it with ShowDialog (PadPage.xaml.cs 2990 and 3051).</summary>
        public Views.PickSoundDialog PickSoundDialog
        {
            get => _pickSoundDialog;
            internal set => SetProperty(ref _pickSoundDialog, value);
        }

        /// <summary>The pad page whose lines run the Play Sound step's
        /// buttons for this pad, made when the pad is first listed
        /// (SelectedDeviceCaps.cs).</summary>
        internal Views.PadPage SoundFilesPage => _deviceFactsPage;
    }
}

namespace PadForge.Views
{
    public partial class PadPage
    {
        /// <summary>ShowDialog for the Pick a Sound window (2970 and 3031).
        /// The page shows the window. When it closes with DialogResult true,
        /// ShowDialog returns true and the handler's lines after it run
        /// (picked). Any other close returns at ShowDialog, and none of them
        /// run. The close raises Closed before ShowDialog returns, as in WPF,
        /// where the close ends the dialog's loop (Window.cs 4391-4395 and
        /// 4428) and raises Closed (4560).</summary>
        void ShowPickSound(PickSoundDialog dlg, Action picked)
        {
            var pad = _currentPadVm;
            dlg.Closed += (_, _) =>
            {
                if (ReferenceEquals(pad.PickSoundDialog, dlg)) pad.PickSoundDialog = null;
                if (dlg.DialogResult == true) picked();
            };
            dlg.ShowAsDialog();
            pad.PickSoundDialog = dlg;
        }

        /// <summary>The step's Browse... (PadPage.xaml 15580-15581), whose
        /// DataContext is the step, as the step's card is its
        /// DataTemplate's.</summary>
        internal void BrowseSoundFile(MacroAction step)
            => BrowseSoundFile_Click(new FrameworkElement { DataContext = step }, new RoutedEventArgs());

        /// <summary>The step's Preview (15578-15579).</summary>
        internal void PreviewSoundFile(MacroAction step)
            => PreviewSoundFile_Click(new FrameworkElement { DataContext = step }, new RoutedEventArgs());
    }

    public partial class PickSoundDialog
    {
        /// <summary>SoundList's rows, which the constructor sets
        /// (PickSoundDialog.xaml.cs 59). The page shows each row's Play
        /// button, Name and Package (PickSoundDialog.xaml 48-71).</summary>
        public IEnumerable SoundListItems => SoundList.ItemsSource;

        /// <summary>SoundList.SelectedIndex: the first row, or the row of the
        /// step's sound, on open (61-68).</summary>
        public int SoundListSelectedIndex => SoundList.SelectedIndex;

        /// <summary>Whether Browse Files shows: the constructor sets it
        /// (60).</summary>
        public bool BrowseButtonVisible => BrowseButton.Visibility == Visibility.Visible;

        /// <summary>The row at the index, when the list holds one.</summary>
        object Row(int index)
        {
            if (index < 0 || SoundList.ItemsSource == null) return null;
            int at = 0;
            foreach (var item in SoundList.ItemsSource)
                if (at++ == index) return item;
            return null;
        }

        /// <summary>Picks the row the page picked, when there is one.</summary>
        bool Pick(int index)
        {
            if (Row(index) == null) return false;
            SoundList.SelectedIndex = index;
            return true;
        }

        /// <summary>The page's Use Sound, and Enter, on the row it picked:
        /// Use Sound is IsDefault (PickSoundDialog.xaml 37), and
        /// OkButton_Click closes the window with true when a row is picked
        /// (90-94). True when it closed.</summary>
        internal bool Use(int index)
        {
            if (!Pick(index)) return false;
            OkButton_Click(OkButton, new RoutedEventArgs());
            return DialogResult != null;
        }

        /// <summary>The page's double click on a row, off its Play button,
        /// which uses the sound at once (46 and 96-102). True when it
        /// closed.</summary>
        internal bool DoubleClick(int index)
        {
            if (!Pick(index)) return false;
            SoundList_MouseDoubleClick(SoundList, new System.Windows.Input.MouseButtonEventArgs());
            return DialogResult != null;
        }

        /// <summary>The page's Browse Files (32-34), which closes the window
        /// with true and BrowseRequested (111-115).</summary>
        internal void Browse() => BrowseButton_Click(BrowseButton, new RoutedEventArgs());

        /// <summary>The page's Cancel, and Escape: Cancel is IsCancel (35),
        /// whose click closes a dialog with false (Button.cs 269,
        /// Window.cs 3577-3583).</summary>
        internal void Cancel() => DialogResult = false;

        /// <summary>A row's Play button, whose Tag is the row (58), plays
        /// the row's sound once (84-88).</summary>
        internal void Play(int index)
        {
            if (Row(index) is Item item) Play_Click(new FrameworkElement { Tag = item }, new RoutedEventArgs());
        }
    }
}
