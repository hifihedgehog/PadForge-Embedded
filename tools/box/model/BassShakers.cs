// The Bass Shakers group's meters and status line (PadPage.xaml 8606-8613 and
// 8687-8690). PadForge's page runs them on a timer while the page is loaded
// and the group's section is on it (SyncBassShakerMeterTimer and
// UpdateBassShakerMeters, PadPage.xaml.cs 2807-2879, carried by lines.json's
// PadPage.BassShakerMeters.cs). The timer writes each voice's MeterLevel,
// which the page reads from the pad's RumbleAudioVoices, and the status
// line's words and color into BassShakerStatusText. This file holds the
// box's part: the status line, whose words and color the pad hands the
// page, and the property changes that run the timer again. The page comes
// on and goes off the box's window in CenteringLive.cs (ShowOnBox).
using System;
using System.ComponentModel;
using System.Windows;
using PadForge.ViewModels;

namespace PadForge.Views
{
    /// <summary>A TextBlock that says when its words or a resource reference
    /// on it change. WPF's TextBlock draws them again through its dependency
    /// properties. The box's shim holds them as plain members, so the page
    /// hears of them here. A write of the same words or the same key says
    /// nothing.</summary>
    internal sealed class StatusTextBlock : System.Windows.Controls.TextBlock
    {
        internal event Action Changed;

        public new string Text
        {
            get => base.Text;
            set
            {
                if (string.Equals(base.Text, value, StringComparison.Ordinal)) return;
                base.Text = value;
                Changed?.Invoke();
            }
        }

        public new void SetResourceReference(DependencyProperty dp, object name)
        {
            bool same = Equals(ResourceKeyOf(dp), name);
            base.SetResourceReference(dp, name);
            if (!same) Changed?.Invoke();
        }
    }

    public partial class PadPage
    {
        /// <summary>BassShakerStatusText (8604-8606), with no words until the
        /// meter timer first writes it (2843-2857).</summary>
        internal readonly StatusTextBlock BassShakerStatusText = new();

        /// <summary>Hands the status line's words and the key of its color
        /// to the pad each time the timer changes them. Called once, when
        /// the pad's page is made (ForDeviceFacts).</summary>
        internal void WireBassShakerStatus()
        {
            BassShakerStatusText.Changed += () => (DataContext as PadViewModel)?.TakeBassShakerStatus(
                BassShakerStatusText.Text,
                BassShakerStatusText.ResourceKeyOf(System.Windows.Controls.TextBlock.ForegroundProperty) as string);
        }

        /// <summary>The branches of OnPadVmPropertyChanged that run the meter
        /// timer again: a new SelectedConfigTab (4437-4443), which moves
        /// IsTabShown, and a change of RumbleAudioTabVisible or
        /// OutputTabVisible (4505-4514). Their other steps move the page's
        /// sections and tabs, which the page does itself.</summary>
        private void OnPadVmPropertyChangedForBassShakerMeters(object sender, PropertyChangedEventArgs e)
        {
            if (e.PropertyName == nameof(PadViewModel.SelectedConfigTab)
                || e.PropertyName == nameof(PadViewModel.RumbleAudioTabVisible)
                || e.PropertyName == nameof(PadViewModel.OutputTabVisible))
                SyncBassShakerMeterTimer();
        }
    }
}

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        /// <summary>The Bass Shakers status line's words, as the meter timer
        /// last wrote them (PadPage.xaml.cs 2859-2878), or null before its
        /// first write.</summary>
        public string BassShakerStatusText { get; private set; }

        /// <summary>The key of the brush the timer gave the status line:
        /// TextFillColorSecondaryBrush, or SystemFillColorCautionBrush while
        /// the picked output device is gone (2846-2852).</summary>
        public string BassShakerStatusForeground { get; private set; }

        /// <summary>Takes the status line the page's timer wrote and raises
        /// the changes. It is display state, not a setting, so the changes
        /// are raised inside the scope that keeps such writes from marking
        /// the settings dirty, as TakeSelectedDeviceCaps raises its
        /// own.</summary>
        internal void TakeBassShakerStatus(string text, string foreground)
        {
            bool newText = !string.Equals(BassShakerStatusText, text, StringComparison.Ordinal);
            bool newForeground = !string.Equals(BassShakerStatusForeground, foreground, StringComparison.Ordinal);
            if (!newText && !newForeground) return;
            BassShakerStatusText = text;
            BassShakerStatusForeground = foreground;
            bool suppress = SuppressSettingsDirty;
            SuppressSettingsDirty = true;
            try
            {
                if (newText) OnPropertyChanged(nameof(BassShakerStatusText));
                if (newForeground) OnPropertyChanged(nameof(BassShakerStatusForeground));
            }
            finally { SuppressSettingsDirty = suppress; }
        }
    }
}
