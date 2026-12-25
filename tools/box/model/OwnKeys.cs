// The keys of the box's own keyboards, for the two places where a press points
// at a light: Map Key Lights, which asks for the key under the lit light, and a
// picture of keys while Select by Pressing Keys is on. On Windows the lit
// keyboard is the computer's own, so its presses reach the window as key
// messages (MapKeyLightsDialog.xaml.cs 67-94, KeyLightsView.cs 707-758). On the
// box the lit keyboard is at the box, and the page hears the keyboard of the
// computer or the phone it is open on. So while one of the two listens, this
// looks at the state PadForge keeps of each keyboard at the box
// (RawInputListener.GetKeyboardState), and each key that goes down is a press.
//
// PadForge names a key message by its scan key and, where it has none, by its
// key code on the layout in use (MapKeyLightsDialog.xaml.cs 96-102,
// KeyLightsView.cs 775-794 at 6eb1a2d43). The kept state is indexed by key code, so a press
// from here goes the second way. winshim gives a key the code of the layout
// picked for the computer (winshim.c, key_of), which is the layout the names
// are read on (KbmHidKeyMap.UiLayout).
//
// A PC linked through Remote Link shares its keyboard too. Those keys are left
// out: that computer may be the one the page is open on, and its key would
// count twice.
using System;
using System.Linq;
using System.Windows.Threading;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Common;

namespace PadForge.Views
{
    internal sealed class OwnKeys
    {
        internal const int VK_TAB = 0x09, VK_LCONTROL = 0xA2, VK_RCONTROL = 0xA3;

        /// <summary>Whether a key is a Shift, a Ctrl or an Alt. The kept state
        /// has each by its side, from VK_LSHIFT to VK_RMENU.</summary>
        internal static bool IsModifier(int key) => key is >= 0xA0 and <= 0xA5;

        /// <summary>How often the keys are looked at while somebody listens. A
        /// short press lasts about 50 ms.</summary>
        private static readonly TimeSpan Every = TimeSpan.FromMilliseconds(15);

        private readonly Func<bool> _listens;
        private readonly Action<int> _down, _up;
        private readonly DispatcherTimer _timer;
        private bool[] _held = new bool[256], _now = new bool[256];

        /// <summary>Fills in which keys are down on any keyboard at the box. A
        /// check puts its own here.</summary>
        internal static Action<bool[]> Read = ReadKeyboards;

        internal OwnKeys(Func<bool> listens, Action<int> down, Action<int> up = null)
        {
            _listens = listens;
            _down = down;
            _up = up;
            _timer = new DispatcherTimer { Interval = Every };
            _timer.Tick += (_, _) => Look();
        }

        /// <summary>Somebody listens from now on. A key that is down already is
        /// no press. It ends by itself once nobody listens.</summary>
        internal void Listen()
        {
            if (_timer.IsEnabled || !_listens()) return;
            Array.Clear(_held);
            Read(_held);
            _timer.Start();
        }

        /// <summary>Whether a Ctrl was down at the last look.</summary>
        internal bool Ctrl => _held[VK_LCONTROL] || _held[VK_RCONTROL];

        private void Look()
        {
            if (!_listens())
            {
                _timer.Stop();
                return;
            }
            Array.Clear(_now);
            Read(_now);
            (_held, _now) = (_now, _held);
            for (int key = 0; key < _held.Length && _listens(); key++)
            {
                if (_held[key] == _now[key]) continue;
                if (_held[key]) _down(key);
                else _up?.Invoke(key);
            }
        }

        private static void ReadKeyboards(bool[] keys)
        {
            if (SettingsManager.UserDevices is not { } devices) return;
            IntPtr[] handles;
            lock (devices.SyncRoot)
                handles = devices.Items.Where(ud => ud.IsOnline).Select(ud => ud.Device).OfType<SdlKeyboardWrapper>()
                    .Select(k => k.RawInputHandle).Where(h => h != RawInputListener.AggregateKeyboardHandle).ToArray();
            var one = new bool[keys.Length];
            foreach (var handle in handles)
            {
                Array.Clear(one);
                RawInputListener.GetKeyboardState(handle, one, one.Length);
                for (int key = 0; key < keys.Length; key++) keys[key] |= one[key];
            }
        }
    }
}
