// The app's root view model, as the services that push the pad page's
// settings to the engine read it. PadForge's (MainViewModel.cs 132-261) holds
// sixteen pads and every page's view model. The box holds its one slot's pad,
// so the services' loops over Pads (InputService.cs 7644, SettingsService.cs
// 6232) visit that pad alone. Other members are added in partial files beside
// this one, each with the line it copies.
using System.Collections.ObjectModel;

namespace PadForge.ViewModels
{
    public partial class MainViewModel
    {
        /// <summary>MainViewModel.cs line 261.</summary>
        public ObservableCollection<PadViewModel> Pads { get; } = new ObservableCollection<PadViewModel>();
    }
}
