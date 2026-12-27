// What the page has to know of a recording that runs.
//
// PadForge tells its record buttons that Space, Enter and Escape are inputs
// while a recording hears the keys of a keyboard (RecordedKeys,
// Common/RecordedKeys.cs), since that keyboard types into PadForge's window
// too. It leaves a mouse's click on what works the recording out of it
// (RecordedClick, Common/Input/RecordedCombo.cs), since that mouse moves the
// window's pointer. The box's buttons are on a page, and the keyboard and the
// mouse there are those of the computer the page is open on. They are inputs
// of the box only when that computer is a PC linked through Remote Link that
// shares them. So the page hears whether a recording runs that takes them, and
// does the rest itself (web/shell/recording.js). With no such PC it hears
// nothing.
using System.Linq;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Engine.RemoteLink;

namespace BoxModel
{
    public sealed partial class PageRoot
    {
        /// <summary>Whether a recording runs while a linked PC shares its
        /// mouse. The page then says whether a mouse points at what works the
        /// recording (RowsButtonPointed, RowsButton.cs).</summary>
        public bool RecordsClicks => RecordingNow.Clicks;

        /// <summary>Whether a recording runs that hears the keys of a linked
        /// PC's keyboard.</summary>
        public bool RecordsKeys => RecordingNow.Keys;

        partial void WireRecording() => RecordingNow.Changed = () =>
        {
            Raise(nameof(RecordsClicks));
            Raise(nameof(RecordsKeys));
        };
    }

    /// <summary>The recording that runs, as far as it takes a linked PC's
    /// mouse or keys. One runs at a time (OneRecording), on the interface's
    /// thread.</summary>
    internal static class RecordingNow
    {
        static object s_recording;

        internal static bool Clicks { get; private set; }

        internal static bool Keys { get; private set; }

        /// <summary>Runs when <see cref="Clicks"/> or <see cref="Keys"/>
        /// changed.</summary>
        internal static Action Changed;

        /// <summary>A recording starts that hears the keys of the keyboards
        /// among <paramref name="devices"/>.</summary>
        internal static void Start(object recording, IEnumerable<UserDevice> devices)
        {
            s_recording = recording;
            bool keys = devices.Any(ud => ud.Device is RemotePeerDevice
                && ud.CapType is InputDeviceType.Keyboard or InputDeviceType.AnalogKeyboard);
            bool clicks = false;
            if (SettingsManager.UserDevices is { } all)
                lock (all.SyncRoot)
                    clicks = all.Items.Any(ud => ud.IsOnline && ud.IsMouse && ud.Device is RemotePeerDevice);
            Say(clicks, keys);
        }

        /// <summary>The recording is over. What the page said of the pointer
        /// was said for it.</summary>
        internal static void End(object recording)
        {
            if (!ReferenceEquals(s_recording, recording)) return;
            s_recording = null;
            RowsButton.Pointed = false;
            Say(false, false);
        }

        static void Say(bool clicks, bool keys)
        {
            if (Clicks == clicks && Keys == keys) return;
            (Clicks, Keys) = (clicks, keys);
            Changed?.Invoke();
        }
    }
}

namespace PadForge.Common
{
    /// <summary>PadForge's class in the two calls that a recording makes
    /// (RecordedWheel.cs 56 and 112). The rest of it answers the keys of
    /// PadForge's window, which the page does here.</summary>
    public static class RecordedKeys
    {
        internal static void Start(object recording, IEnumerable<UserDevice> devices)
            => BoxModel.RecordingNow.Start(recording, devices);

        internal static void End(object recording) => BoxModel.RecordingNow.End(recording);
    }
}
