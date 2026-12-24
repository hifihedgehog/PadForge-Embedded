// The Devices page's keys and controllers of a MIDI device, for the page to
// draw. PadForge draws them with two MidiPreviewViews, which read LiveMidi at
// every frame while the page shows (DevicesPage.xaml 1947-1974,
// DevicesPage.xaml.cs 426-441, MidiPreviewView.xaml.cs 681-748). LiveMidi
// raises no change, since the views never wait for one. So the box reads it at
// the same rate, and what the views would paint goes to the page as
// MidiReadout each time it is not what the page has.
using System.Windows.Threading;
using PadForge.Engine;
using PadForge.ViewModels;

namespace BoxModel
{
    public sealed partial class PageRoot
    {
        /// <summary>One frame of a 60 Hz display. An encoder's step holds its
        /// button for 24 ms (MidiInputDevice.cs, PulseOnMs), so each one is
        /// seen.</summary>
        const int MidiFrameMs = 16;

        DispatcherTimer _midiFrames;

        /// <summary>The frames run while a page is shown and the box's window
        /// shows the Devices page with a MIDI device picked, as the views paint
        /// only while they are visible (MidiPreviewView.xaml.cs 667).</summary>
        void StartMidiReadout()
        {
            var devices = _main.Devices;
            _midiFrames = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(MidiFrameMs) };
            _midiFrames.Tick += (_, _) => devices.ReadLiveMidi();
            devices.PropertyChanged += (_, e) => { if (e.PropertyName == nameof(DevicesViewModel.IsMidiDevice)) SyncMidiReadout(); };
            _main.PropertyChanged += (_, e) => { if (e.PropertyName == nameof(MainViewModel.SelectedNavTag)) SyncMidiReadout(); };
            SyncMidiReadout();
        }

        void SyncMidiReadout()
        {
            var devices = _main.Devices;
            bool shown = PagesShown && devices.IsMidiDevice && _main.SelectedNavTag == "Devices";
            if (shown == _midiFrames.IsEnabled) return;
            if (shown)
            {
                devices.ForgetMidiPulses();
                devices.ReadLiveMidi();
            }
            _midiFrames.IsEnabled = shown;
        }
    }
}

namespace PadForge.ViewModels
{
    /// <summary>What a MIDI device's two views show at one moment: the notes
    /// held, the value of each of the 128 controllers, and the controllers
    /// whose encoder turned up or down a moment ago.</summary>
    public readonly record struct MidiReadout(int[] Notes, byte[] Cc, int[] Up, int[] Down);

    public partial class DevicesViewModel
    {
        /// <summary>How long an encoder's step stays lit
        /// (MidiPreviewView.xaml.cs 97).</summary>
        const long MidiPulseLatchMs = 180;

        readonly long[] _midiUpUntil = new long[MidiInputState.CcCount], _midiDownUntil = new long[MidiInputState.CcCount];

        /// <summary>The selected MIDI device as the page draws it. Its lists
        /// are empty before the first message, as the views show no key down
        /// and every bar empty then.</summary>
        public MidiReadout MidiReadout { get; private set; } =
            new(Array.Empty<int>(), new byte[MidiInputState.CcCount], Array.Empty<int>(), Array.Empty<int>());

        /// <summary>A device just picked starts with no step lit
        /// (MidiPreviewView.xaml.cs 344-346).</summary>
        internal void ForgetMidiPulses()
        {
            Array.Clear(_midiUpUntil);
            Array.Clear(_midiDownUntil);
        }

        /// <summary>One frame of the views (MidiPreviewView.xaml.cs 693-745):
        /// a step lights its controller for a moment, one the other way puts
        /// it out, and the rest is the state as it is.</summary>
        internal void ReadLiveMidi()
        {
            var midi = LiveMidi;
            long now = Environment.TickCount64;
            var cc = new byte[MidiInputState.CcCount];
            var up = new List<int>();
            var down = new List<int>();
            var notes = new List<int>();
            for (int n = 0; midi != null && n < MidiInputState.CcCount; n++)
            {
                cc[n] = midi.Cc[n];
                if (midi.CcUp[n]) (_midiUpUntil[n], _midiDownUntil[n]) = (now + MidiPulseLatchMs, 0);
                if (midi.CcDown[n]) (_midiUpUntil[n], _midiDownUntil[n]) = (0, now + MidiPulseLatchMs);
                if (now < _midiUpUntil[n]) up.Add(n);
                else if (now < _midiDownUntil[n]) down.Add(n);
            }
            for (int n = 0; midi != null && n < MidiInputState.NoteCount; n++)
                if (midi.Notes[n]) notes.Add(n);
            var shown = MidiReadout;
            if (cc.AsSpan().SequenceEqual(shown.Cc) && notes.SequenceEqual(shown.Notes)
                && up.SequenceEqual(shown.Up) && down.SequenceEqual(shown.Down)) return;
            MidiReadout = new(notes.ToArray(), cc, up.ToArray(), down.ToArray());
            OnPropertyChanged(nameof(MidiReadout));
        }
    }
}
