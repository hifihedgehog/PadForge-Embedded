// The main window's part in the tier-1 push: the three fields its edit wiring
// reads, and a constructor that runs the wiring. The wiring itself is
// PadForge's, copied by lines.json: the constructor's loop over the pads
// (MainWindow.WirePads.cs, MainWindow.xaml.cs 1412-1751) and
// WireMappingItemEvents (MainWindow.WireMappingItemEvents.cs, 7597-7935).
// The box has no window, so this class is no WPF Window.
using PadForge.Services;
using PadForge.ViewModels;

namespace PadForge
{
    public partial class MainWindow
    {
        // MainWindow.xaml.cs 45.
        private readonly MainViewModel _viewModel;
        // MainWindow.xaml.cs 46.
        private InputService _inputService;
        // MainWindow.xaml.cs 51.
        private SettingsService _settingsService;

        /// <summary>Takes the view model, the settings service and the input
        /// service the constructor makes (MainWindow.xaml.cs 337, 373 and
        /// 379), then wires each of the view model's pads as the constructor
        /// goes on to (1412-1751). The box has one InputService, the slot's
        /// (Slot.Input).</summary>
        internal MainWindow(MainViewModel viewModel, SettingsService settingsService, InputService inputService)
        {
            _viewModel = viewModel;
            _settingsService = settingsService;
            _inputService = inputService;
            WirePadSettingsEdits();
        }
    }
}
