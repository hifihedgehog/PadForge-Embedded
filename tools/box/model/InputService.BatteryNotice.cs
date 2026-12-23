// PadForge's battery notices on the box. PadForge raises them as tray balloons,
// which Windows shows one after the other. The box has no tray, so they show on
// its display, in the flyout that a profile switch and the device overlays
// share, one after the other too.
using System.Windows.Threading;

namespace PadForge.Services
{
    public partial class InputService
    {
        private readonly Queue<(string Text, bool Full)> _batteryNotices = new();
        private DispatcherTimer _batteryNoticeTimer;
        private bool _batteryNoticeCanShow;

        /// <summary>Shows a battery notice as soon as the flyout is free. A low
        /// one has the amber sign and stays for twice the Duration, as a device
        /// that disconnects does, and a full one has the green
        /// check.</summary>
        internal void ShowBatteryNotice(string text, bool full)
        {
            if (_batteryNotices.Contains((text, full))) return;
            _batteryNotices.Enqueue((text, full));
            if (_batteryNoticeTimer == null)
            {
                _batteryNoticeTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(300) };
                _batteryNoticeTimer.Tick += (_, _) => NextBatteryNotice();
            }
            if (_batteryNoticeTimer.IsEnabled) return;
            _batteryNoticeCanShow = false;
            _batteryNoticeTimer.Start();
        }

        /// <summary>The device overlays look at the flyout every 250 ms, and
        /// change a line of theirs in place until they have seen it free. So a
        /// notice waits until it was free twice in a row.</summary>
        private void NextBatteryNotice()
        {
            bool free = _switchOverlay?.IsUp != true, waited = _batteryNoticeCanShow;
            _batteryNoticeCanShow = free && !waited;
            if (!free || !waited) return;
            var (text, full) = _batteryNotices.Dequeue();
            if (_batteryNotices.Count == 0) _batteryNoticeTimer.Stop();
            SwitchOverlay().ShowDeviceOverlay(text, connected: full);
        }
    }
}
