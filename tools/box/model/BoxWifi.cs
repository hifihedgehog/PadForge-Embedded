// The restart of a box whose Wi-Fi chip has stopped answering. A Raspberry
// Pi's chip can do that under load, and only a restart of the board brings it
// back. The setup helper, which runs as root and reads the kernel's log, says
// when that is so and the box has no cable (needs_restart in
// tools/box-install/setup_helper.py). Controllers work on without the network,
// so the restart waits until nobody has used the box for a while.
using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;

namespace BoxModel
{
    /// <summary>Whether somebody uses the box now.</summary>
    internal sealed class BoxUse
    {
        private readonly InputActivity _input = new();
        private readonly List<UserDevice> _online = new();
        private readonly HashSet<Guid> _ids = new();

        /// <summary>A device sends input, by the light the Devices page shows
        /// (InputActivity), or the computer plays sound to a presented
        /// controller.</summary>
        internal bool Now(long now)
        {
            bool used = HostSound.Plays(now);
            var devices = SettingsManager.UserDevices;
            if (devices == null) return used;
            _online.Clear();
            _ids.Clear();
            lock (devices.SyncRoot)
                foreach (var d in devices.Items)
                    if (d != null && d.IsOnline && _ids.Add(d.InstanceGuid)) _online.Add(d);
            _input.KeepOnly(_ids);
            foreach (var d in _online)
                used |= _input.Look(d.InstanceGuid, d.InputState, d.CapType == InputDeviceType.Gamepad, now);
            return used;
        }
    }

    internal sealed class BoxWifi
    {
        /// <summary>How often the helper is asked, how often the box is looked
        /// at while it needs a restart, and how long nobody may have used it.
        /// InputActivity keeps an input for 350 ms, so no press falls between
        /// two looks.</summary>
        internal const int AskMs = 60_000, LookMs = 250, QuietMs = 15 * 60_000;

        private readonly Func<Task<bool>> _needed, _restart;
        private readonly Func<long, bool> _used;
        private bool _needs;
        private long _asked = long.MinValue / 2, _quietSince;

        /// <param name="needed">Asks the helper whether only a restart
        /// helps.</param>
        /// <param name="used">Whether somebody uses the box at a time.</param>
        /// <param name="restart">Asks the helper for the restart. True when it
        /// takes the order.</param>
        internal BoxWifi(Func<Task<bool>> needed, Func<long, bool> used, Func<Task<bool>> restart)
        {
            _needed = needed;
            _used = used;
            _restart = restart;
        }

        internal async Task Run(Action<string> log, CancellationToken stop)
        {
            try
            {
                while (true)
                {
                    await Task.Delay(_needs ? LookMs : AskMs, stop).ConfigureAwait(false);
                    if (await Step(Environment.TickCount64).ConfigureAwait(false))
                        log("nobody has used the box for 15 minutes, so it restarts for its Wi-Fi chip");
                }
            }
            catch (OperationCanceledException) { }
        }

        /// <summary>One look. True when it asked for the restart and the helper
        /// took the order.</summary>
        internal async Task<bool> Step(long now)
        {
            if (!_needs || now - _asked >= AskMs)
            {
                _asked = now;
                bool needs = await _needed().ConfigureAwait(false);
                if (needs && !_needs) _quietSince = now;
                _needs = needs;
            }
            if (!_needs) return false;
            if (_used(now)) _quietSince = now;
            if (now - _quietSince < QuietMs) return false;
            _quietSince = now;
            return await _restart().ConfigureAwait(false);
        }
    }
}
