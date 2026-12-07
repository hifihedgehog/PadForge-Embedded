// The InputService members around the copied pass sync
// (InputService.SyncViewModelToPadSettings.cs and the blocks beside it,
// lines.json): PadForge's constructor, cut to the field the sync reads, with
// the engine the service drives, and the UI pass's call of the sync.
using System;
using PadForge.Common.Input;
using PadForge.ViewModels;

namespace PadForge.Services
{
    public partial class InputService
    {
        /// <summary>PadForge's constructor (InputService.cs 584-586), with the
        /// engine handed in. PadForge's Start makes the engine and keeps it in
        /// <c>_inputManager</c> (lines 48 and 997). The rest of the constructor
        /// (587-640) wires services, the culture change and pad events the
        /// model does not have, apart from two pad hooks Slot.Build wires: the
        /// rebuilt rows (line 605, HubEdges.cs) and the steering reload
        /// (613-622, InputService.SteeringReload.cs).</summary>
        public InputService(MainViewModel mainVm, InputManager inputManager)
        {
            _mainVm = mainVm ?? throw new ArgumentNullException(nameof(mainVm));
            _inputManager = inputManager;
        }

        /// <summary>The UI pass's push of the pads' settings to the engine
        /// (InputService.cs 3710-3711): each pad's output type, profile,
        /// Extended layout, MIDI and Keyboard + Mouse configs to the engine's
        /// slot arrays, and the pad page's values to the selected device's
        /// PadSetting when the pad changed. Call it on the thread that owns
        /// the view models.</summary>
        public void SyncPads() => SyncViewModelToPadSettings();
    }
}
