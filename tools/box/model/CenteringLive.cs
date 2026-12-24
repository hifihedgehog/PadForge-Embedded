// The Centering card's live view: the chart's mark, the angle and the torque,
// a game's speed and the status line (PadPage.xaml 8309-8354 at b09a9a31c). PadForge's
// page runs it on a timer while the page is loaded, the selected device is a
// wheel in Vehicle mode and the Wheel group is on the page
// (SyncCenteringLiveTimer and UpdateCenteringLive, PadPage.xaml.cs
// 2713-2767, carried by lines.json's PadPage.CenteringLive.cs, and started by
// SyncTabVisibility at 1369-1372). This file holds the box's part: when the
// box's page for a pad counts as loaded, and the property changes that run
// the view again.
using System.ComponentModel;
using PadForge.ViewModels;

namespace PadForge.Views
{
    public partial class PadPage
    {
        bool _shownOnBox;

        /// <summary>Whether this page is loaded, for the live view's test
        /// (2728). PadForge has one window and one pad page, loaded while the
        /// window shows a pad, with the shown pad as its DataContext
        /// (MainWindow.xaml.cs 363, MainViewModel.cs 444-466). The box makes
        /// a page for each pad (ForDeviceFacts), so a pad's page is loaded
        /// while the box's window shows that pad, which the page last named
        /// by NavigateToTag (CoreHost.Apply). WPF's IsLoaded is false for
        /// a page on the box (shims/WpfShims.cs). Nothing else
        /// the box compiles of PadPage reads IsLoaded.</summary>
        private new bool IsLoaded => _shownOnBox;

        /// <summary>The page comes on or goes off the box's window: as
        /// PadPage_Loaded starts the Bass Shakers meters and the live view
        /// (562-563) and PadPage_Unloaded stops their timers (590-591).
        /// PadForge's one page also runs both again when its DataContext
        /// moves to another pad (786-787). A box page keeps its pad, and the
        /// window showing another pad turns this page off and that pad's
        /// page on (PageRoot.ShowPadPages). The meters are BassShakers.cs's.</summary>
        internal void ShowOnBox(bool shown)
        {
            if (shown == _shownOnBox) return;
            _shownOnBox = shown;
            if (shown)
            {
                SyncBassShakerMeterTimer();
                SyncCenteringLiveTimer();
            }
            else
            {
                _bassShakerMeterTimer?.Stop();
                _centeringLiveTimer?.Stop();
            }
        }

        /// <summary>The branches of OnPadVmPropertyChanged that run the live
        /// view again: a new SelectedConfigTab (4437-4444), which moves
        /// IsTabShown, and a change of CenteringIsVehicle (4516-4520).</summary>
        private void OnPadVmPropertyChangedForCenteringLive(object sender, PropertyChangedEventArgs e)
        {
            if (e.PropertyName == nameof(PadViewModel.SelectedConfigTab)
                || e.PropertyName == nameof(PadViewModel.CenteringIsVehicle))
                SyncCenteringLiveTimer();
        }
    }
}

namespace PadForge.ViewModels
{
    public partial class PadViewModel
    {
        /// <summary>Tells this pad's page whether the box's window shows this
        /// pad (PadPage.ShowOnBox), and its picture of a keyboard and mouse
        /// (KbmPicture.cs). A pad not wired yet has no page.</summary>
        internal void ShowPageOnBox(bool shown)
        {
            _deviceFactsPage?.ShowOnBox(shown);
            ShowKbmPicture(shown);
        }
    }
}
