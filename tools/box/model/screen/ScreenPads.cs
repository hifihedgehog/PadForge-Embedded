// The box's controllers on the box's own screen. The same controllers play on
// a PC and move the pages on the display, so one of the two has them at any
// moment. While the screen has them, everything else sees them at rest: the
// mappings, the macros, the USB port and the linked PCs. PadForge's On-Screen
// Keyboard holds a controller this way, and the screen uses the same hold
// (InputManager.OnScreenKeyboard.cs, Own and ReleaseToGuard).
//
// The hold is a lease. The screen's thread renews it, and the input loop ends
// it when it has run out. A screen that hangs keeps a controller from a game
// for half a second at most.
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Threading;
using PadForge.Common.Input;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Engine.Menus;
using PadForge.Engine.RemoteLink;

namespace PadForge.Common.Input
{
    public partial class InputManager
    {
        /// <summary>The controllers the box's screen holds. The input loop's
        /// thread alone.</summary>
        private readonly List<Guid> _screenOwned = new();

        /// <summary>The box's screen has the controllers, so the engine does
        /// not idle: at its twenty passes a second a quick tap is lost
        /// (InputService.UpdateIdleState). The input loop's thread alone sets
        /// it. PadForge's pass, which lets the engine idle or not, may come only
        /// once a second, so a change asks for one now.</summary>
        internal bool ScreenHolds
        {
            get => _screenHolds;
            set
            {
                if (_screenHolds == value) return;
                _screenHolds = value;
                PadForge.Services.UiWake.Request();
            }
        }
        private volatile bool _screenHolds;

        /// <summary>Whether a call of <see cref="AutomationPass"/> is one of
        /// this engine's passes.</summary>
        internal bool Runs(AutomationPassRun pass) => ReferenceEquals(pass.Engine, _automationRunToken);

        /// <summary>Whether a device moves the pages of the box's screen: one
        /// that reads as a gamepad. A linked PC's does not, since somebody
        /// plays with it over there. Nor does a browser at the Web Controller,
        /// which any device in the network may open without a code: it could
        /// answer the question whether to pair with a device. A controller that
        /// came by itself could do the same, so it moves the pages once somebody
        /// has assigned it to a virtual controller, in any profile.</summary>
        internal static bool MovesScreen(UserDevice ud) => CanMoveScreen(ud) && IsTaken(ud);

        /// <summary>Whether it could, and nobody has assigned it
        /// yet.</summary>
        internal static bool WaitsForScreen(UserDevice ud) => CanMoveScreen(ud) && !IsTaken(ud);

        /// <summary>The same on the input loop's thread, which asks at every
        /// pass. It has the slots at hand, and looks at the other profiles four
        /// times a second.</summary>
        internal bool MovesScreenNow(UserDevice ud)
        {
            if (!CanMoveScreen(ud)) return false;
            if (!CameByItself(ud.DevicePath, ud.VendorId, ud.ProdId) || GetAssignedSlotsSnapshot(ud.InstanceGuid).Length > 0) return true;
            long now = Environment.TickCount64;
            if (now - _takenAt >= 250)
            {
                _taken.Clear();
                _takenAt = now;
            }
            if (!_taken.TryGetValue(ud.InstanceGuid, out bool taken)) _taken[ud.InstanceGuid] = taken = IsAssigned(ud.InstanceGuid);
            return taken;
        }

        private readonly Dictionary<Guid, bool> _taken = new();
        private long _takenAt = -250;

        /// <summary>Whether a controller has a place here. One that came by
        /// itself has none until somebody assigns it to a virtual controller, in
        /// any profile, which is PadForge's rule for a linked PC's controllers
        /// too. Until then no linked PC gets it either. A PC that is watched
        /// gives each controller of the watcher's a virtual controller of its
        /// own (InputService.RemotePlay.cs, GiveWatchersControllers), so a
        /// stranger's would play along.</summary>
        internal static bool IsTaken(UserDevice ud)
            => !CameByItself(ud.DevicePath, ud.VendorId, ud.ProdId) || IsAssigned(ud.InstanceGuid);

        /// <summary>PadForge's look at every profile is for the model's thread,
        /// where the list of them changes. Any thread asks here. When the list
        /// changes under the look, it begins again.</summary>
        private static bool IsAssigned(Guid device)
        {
            for (int tries = 0; tries < 10; tries++)
                try { return SettingsManager.IsAssignedInAnyProfile(device); }
                catch (InvalidOperationException) { }
            return false;
        }

        private static bool CanMoveScreen(UserDevice ud)
            => ud.IsOnline && ud.Device is not (RemotePeerDevice or WebControllerDevice) && ReadsAsGamepad(ud);

        /// <summary>Whether a controller is the Bluetooth LE reader's
        /// (tools/box/sdlble). The reader connects to every controller of a kind
        /// it knows that advertises near the box, and asks nobody. Its
        /// controllers have the address of their radio for a path, and a
        /// Switch 2 controller has no path there (PadForge's DeviceTransport.cs,
        /// IsBluetooth).</summary>
        internal static bool CameByItself(string path, ushort vendor, ushort product)
            => string.IsNullOrEmpty(path) ? BluetoothLinkHelper.IsSwitch2(vendor, product)
                : path is [_, _, ':', _, _, ':', _, _, ':', _, _, ':', _, _, ':', _, _];

        /// <summary>Whether a keyboard works the pages of the box's screen as a
        /// controller does: one that is assigned to a virtual controller
        /// (PageKeys.cs). It is held too, or each key would play as well, and a
        /// password would be typed on the PC. The input loop's thread alone
        /// calls it.</summary>
        internal bool PlaysKeys(UserDevice ud)
            => ud.IsOnline && ud.CapType is InputDeviceType.Keyboard or InputDeviceType.AnalogKeyboard && ud.Device is not RemotePeerDevice
                && GetAssignedSlotsSnapshot(ud.InstanceGuid).Length > 0;

        /// <summary>Holds a controller at rest for everything but the box's
        /// screen, from the next pass on.</summary>
        internal void HoldForScreen(UserDevice ud)
        {
            // PadForge's keyboard reads the controllers themselves, so its
            // Opens With still works under this hold, and its close would let
            // them go.
            if (_osk?.IsOpen == true) CloseKeyboard();
            if (_oskMasks.TryGetValue(ud.InstanceGuid, out var mask) && mask.Owned) return;
            Own(ud, ud.ReadInputState, MenuClock.NowMs);
            if (!_screenOwned.Contains(ud.InstanceGuid)) _screenOwned.Add(ud.InstanceGuid);
        }

        /// <summary>Lets the screen's controllers go. What is down on one of
        /// them stays silent until it is let go.</summary>
        internal void LetGoForScreen()
        {
            foreach (var device in _screenOwned) ReleaseToGuard(device);
            _screenOwned.Clear();
            ScreenHolds = false;
        }

        /// <summary>The labels on a controller's buttons. PadForge asks SDL
        /// for them on the input loop's thread
        /// (SdlDeviceWrapper.FaceButtonLabel).</summary>
        internal static OskFamily LabelsOf(UserDevice ud) => FamilyOf(new[] { ud.InstanceGuid });
    }
}

namespace BoxModel
{
    /// <summary>What a controller says to a page.</summary>
    internal enum PadKey
    {
        Up, Down, Left, Right,
        /// <summary>The lower face button: A, Cross, or a Nintendo pad's
        /// B.</summary>
        Accept,
        /// <summary>The right face button: B, Circle, or a Nintendo pad's
        /// A.</summary>
        Back,
        /// <summary>View and Menu held together for a second. It gives the
        /// controllers to the screen, and back.</summary>
        Both,
    }

    /// <summary>One controller's buttons as presses. What is down when the
    /// reading begins counts for nothing until it is let go.</summary>
    internal sealed class PadSteer
    {
        private const int South = 0, East = 1, View = 6, Menu = 7;
        private const int BothMs = 1000;
        /// <summary>How far a stick is pushed before it counts, PadForge's
        /// number for its keyboard. It counts as back at 0.7 of it.</summary>
        private const double Pushed = KeyboardMenuDefaults.SteerDeadzonePercent / 100.0;

        private bool _fresh = true;
        private bool _south, _east, _both, _bothSaid;
        private PadKey? _way;
        private bool _wayDead, _stick;
        private long _again, _bothFrom;

        /// <summary>What is down now counts for nothing until it is let
        /// go.</summary>
        internal void Settle() => _fresh = true;

        /// <summary>Reads the controller's state and says each press, and each
        /// repeat of a direction that stays held.</summary>
        internal void Read(CustomInputState s, long now, Action<PadKey> say)
        {
            var way = Way(s);
            bool south = s.Buttons[South], east = s.Buttons[East], both = s.Buttons[View] && s.Buttons[Menu];
            if (_fresh)
            {
                (_fresh, _south, _east, _both, _bothSaid) = (false, south, east, both, both);
                (_way, _wayDead) = (way, way != null);
                return;
            }

            if (south && !_south) say(PadKey.Accept);
            if (east && !_east) say(PadKey.Back);
            (_south, _east) = (south, east);

            if (both && !_both) _bothFrom = now;
            if (!both) _bothSaid = false;
            else if (!_bothSaid && _both && now - _bothFrom >= BothMs)
            {
                _bothSaid = true;
                say(PadKey.Both);
            }
            _both = both;

            if (way == null) _wayDead = false;
            else if (!_wayDead && way != _way)
            {
                _again = now + OskEngine.NavDelayMs;
                say(way.Value);
            }
            else if (!_wayDead && now >= _again)
            {
                _again = now + OskEngine.NavIntervalMs;
                say(way.Value);
            }
            _way = way;
        }

        /// <summary>The direction that is held, on the D-pad or the left
        /// stick, or null.</summary>
        private PadKey? Way(CustomInputState s)
        {
            int hat = s.Povs[0];
            if (hat >= 0)
            {
                _stick = false;
                // Between two directions the one held before goes on, else up
                // or down, since a page is a list.
                switch ((hat + 2250) / 4500 % 8)
                {
                    case 0: return PadKey.Up;
                    case 1: return _way == PadKey.Right ? PadKey.Right : PadKey.Up;
                    case 2: return PadKey.Right;
                    case 3: return _way == PadKey.Right ? PadKey.Right : PadKey.Down;
                    case 4: return PadKey.Down;
                    case 5: return _way == PadKey.Left ? PadKey.Left : PadKey.Down;
                    case 6: return PadKey.Left;
                    default: return _way == PadKey.Left ? PadKey.Left : PadKey.Up;
                }
            }
            double x = (s.Axis[0] - 32768) / 32767.0, y = (s.Axis[1] - 32768) / 32767.0;
            double far = Math.Sqrt(x * x + y * y);
            if (far < (_stick ? Pushed * OskEngine.SteerReleaseShare : Pushed))
            {
                _stick = false;
                return null;
            }
            // A direction goes on until the stick is 60 degrees away from it,
            // so a push between two of them does not jump back and forth.
            if (_stick && _way switch
                {
                    PadKey.Up => -y,
                    PadKey.Down => y,
                    PadKey.Left => -x,
                    PadKey.Right => x,
                    _ => 0,
                } > far / 2) return _way;
            _stick = true;
            return Math.Abs(x) > Math.Abs(y) ? (x > 0 ? PadKey.Right : PadKey.Left) : (y > 0 ? PadKey.Down : PadKey.Up);
        }
    }

    /// <summary>What the screen's thread sees of the controllers while others
    /// have them.</summary>
    internal enum PadGlance
    {
        Nothing,
        /// <summary>Somebody presses something.</summary>
        Pressed,
        /// <summary>Somebody held View and Menu for a second.</summary>
        Both,
    }

    /// <summary>The controllers as the screen's thread uses them. The tests of
    /// that thread have their own.</summary>
    internal interface IScreenPads : IDisposable
    {
        OskFamily Labels { get; }
        int Count();
        /// <summary>The name of a controller that came by itself and that nobody
        /// has assigned yet, or null.</summary>
        string Waits() => null;
        void Hold();
        void LetGo();
        void Settle();
        bool TryTake(out PadKey key);
        PadGlance Glance();
        void Type(ScreenKeys keys) { }
    }

    /// <summary>The controllers for the pages of the box's screen. The screen's
    /// thread calls it, and the input loop does the holding and the reading, so
    /// no press is too short to be seen.</summary>
    internal sealed class ScreenPads : IScreenPads
    {
        /// <summary>How long the input loop holds the controllers after the
        /// last word of the screen's thread, which says it every tenth of a
        /// second.</summary>
        internal const int LeaseMs = 500;

        /// <summary>How often the list of controllers is made anew. That takes
        /// the list's lock, which each pass of the input loop takes
        /// too.</summary>
        private const int ListMs = 1000;

        private readonly Func<InputManager> _engine;
        private readonly Func<Guid, bool> _leaveOut;
        private readonly Action _pressed;
        private readonly ConcurrentQueue<PadKey> _presses = new();
        private readonly Action<UserDevice[], int, InputManager.AutomationPassRun> _pass;
        private readonly Action<PadKey> _say;

        private readonly object _gate = new();
        private Action<UserDevice[], int, InputManager.AutomationPassRun> _before;
        private long _until;
        private volatile bool _settle;
        private volatile OskFamily _labels;
        private volatile ScreenKeys _keys;

        // The input loop's thread.
        private readonly Dictionary<Guid, Seat> _seats = new();
        private bool _spoke;
        private Guid _labelsOf;
        private long _passes;
        private readonly List<(UserDevice Device, CustomInputState State)> _typists = new();
        private readonly OskControlState _typed = new();
        private int _typing;

        // The screen's thread.
        private bool _holding;
        private readonly Dictionary<Guid, PadSteer> _watched = new();
        private UserDevice[] _list = Array.Empty<UserDevice>();
        private long _listAt = long.MinValue;
        private PadGlance _glance;

        /// <summary>A controller the input loop reads for the screen, and the
        /// last pass that had it.</summary>
        private sealed class Seat
        {
            internal readonly PadSteer Steer = new();
            internal long Pass;
        }

        /// <param name="engine">PadForge's engine that runs now, or
        /// null.</param>
        /// <param name="leaveOut">A device that never moves the screen: the
        /// pad of a browser that watches a PC through the box.</param>
        /// <param name="pressed">Called on the input loop's thread when a press
        /// waits in <see cref="TryTake"/>. It has to return at once.</param>
        internal ScreenPads(Func<InputManager> engine, Func<Guid, bool> leaveOut, Action pressed)
        {
            (_engine, _leaveOut, _pressed) = (engine, leaveOut, pressed);
            _pass = Pass;
            _say = Say;
        }

        /// <summary>The labels of the controller that was pressed last, or of
        /// the first one that was held.</summary>
        public OskFamily Labels => _labels;

        /// <summary>How many controllers could move the screen.</summary>
        public int Count()
        {
            int count = 0;
            foreach (var ud in List(MenuClock.NowMs))
                if (InputManager.MovesScreen(ud) && !_leaveOut(ud.InstanceGuid)) count++;
            return count;
        }

        public string Waits()
        {
            foreach (var ud in List(MenuClock.NowMs))
                if (InputManager.WaitsForScreen(ud) && !_leaveOut(ud.InstanceGuid)) return PadForge.Services.InputService.LocalizedDeviceName(ud);
            return null;
        }

        private UserDevice[] List(long now)
        {
            if (_listAt != long.MinValue && now - _listAt < ListMs) return _list;
            _listAt = now;
            if (SettingsManager.UserDevices is not { } devices) return _list = Array.Empty<UserDevice>();
            lock (devices.SyncRoot) return _list = devices.Items.ToArray();
        }

        /// <summary>The screen has the controllers for the next half second. The
        /// screen's thread says so again and again while it needs
        /// them.</summary>
        public void Hold()
        {
            if (!_holding)
            {
                _holding = true;
                _presses.Clear();
            }
            _watched.Clear();
            Volatile.Write(ref _until, MenuClock.NowMs + LeaseMs);
            Hook();
        }

        /// <summary>The controllers go back to whoever plays with them, at the
        /// next pass of the input loop. Presses nobody took are
        /// dropped.</summary>
        public void LetGo()
        {
            if (!_holding) return;
            _holding = false;
            Volatile.Write(ref _until, 0);
            Hook();
        }

        /// <summary>What is down now counts for nothing until it is let go: for
        /// a page that has just come up.</summary>
        public void Settle() => _settle = true;

        /// <summary>An on-screen keyboard has the controllers in place of the
        /// pages, or null when none has.</summary>
        public void Type(ScreenKeys keys)
        {
            if (keys == _keys) return;
            keys?.Settle();
            _keys = keys;
        }

        /// <summary>The next press.</summary>
        public bool TryTake(out PadKey key)
        {
            key = default;
            return _holding && _presses.TryDequeue(out key);
        }

        /// <summary>Looks at the controllers while others have them. Called
        /// about every fiftieth of a second. It holds nothing and changes
        /// nothing.</summary>
        public PadGlance Glance()
        {
            long now = MenuClock.NowMs;
            _glance = PadGlance.Nothing;
            bool named = false;
            foreach (var ud in List(now))
            {
                // A device nothing reads has no state (InputManager.ReadGate.cs).
                if (!InputManager.MovesScreen(ud) || _leaveOut(ud.InstanceGuid) || ud.ReadInputState is not { } state)
                {
                    _watched.Remove(ud.InstanceGuid);
                    continue;
                }
                if (!_watched.TryGetValue(ud.InstanceGuid, out var steer)) _watched[ud.InstanceGuid] = steer = new PadSteer();
                steer.Read(state, now, Note);
                // Until the screen has had a controller, the first one names
                // the buttons by its maker, as PadForge does for a controller
                // SDL says nothing of (InputManager.LabelsOf). SDL itself is
                // asked on the input loop's thread alone.
                if (_labelsOf != Guid.Empty || named) continue;
                named = true;
                _labels = ud.VendorId switch { 0x054C => OskFamily.PlayStation, 0x057E => OskFamily.Nintendo, _ => OskFamily.Xbox };
            }
            return _glance;
        }

        private void Note(PadKey key)
        {
            if (key == PadKey.Both) _glance = PadGlance.Both;
            else if (_glance == PadGlance.Nothing) _glance = PadGlance.Pressed;
        }

        /// <summary>At the end of the input loop's Step 2, on every
        /// pass.</summary>
        private void Pass(UserDevice[] devices, int count, InputManager.AutomationPassRun run)
        {
            _before?.Invoke(devices, count, run);
            // A stopped engine's loop can still be on its last pass.
            if (_engine() is not { } engine || !engine.Runs(run)) return;
            long now = MenuClock.NowMs;
            if (now >= Volatile.Read(ref _until))
            {
                engine.LetGoForScreen();
                _seats.Clear();
                _keys?.Settle();
                Unhook();
                return;
            }

            engine.ScreenHolds = true;
            _passes++;
            bool settle = _settle;
            if (settle) _settle = false;
            var keys = _keys;
            _typists.Clear();
            for (int i = 0; i < count; i++)
            {
                var ud = devices[i];
                if (engine.PlaysKeys(ud)) engine.HoldForScreen(ud);
                if (!engine.MovesScreenNow(ud) || _leaveOut(ud.InstanceGuid)) continue;
                engine.HoldForScreen(ud);
                if (ud.ReadInputState is not { } state) continue;
                if (keys != null)
                {
                    // Its seat misses this pass, so what is down when the typing
                    // ends counts for nothing on the page that follows.
                    _typists.Add((ud, state));
                    continue;
                }
                if (!_seats.TryGetValue(ud.InstanceGuid, out var seat)) _seats[ud.InstanceGuid] = seat = new Seat();
                // One that was away for a pass has connected again, often by
                // the press of a button.
                else if (settle || seat.Pass != _passes - 1) seat.Steer.Settle();
                seat.Pass = _passes;
                if (_labelsOf == Guid.Empty) Label(ud);
                _spoke = false;
                seat.Steer.Read(state, now, _say);
                if (!_spoke) continue;
                if (ud.InstanceGuid != _labelsOf) Label(ud);
                _pressed();
            }
            if (keys == null) return;
            // One that has just connected did so by the press of a button.
            if (_typists.Count > _typing) keys.Settle();
            _typing = _typists.Count;
            engine.ReadForScreen(_typists, _typed);
            keys.Tick(_typed, now);
        }

        private void Say(PadKey key)
        {
            _spoke = true;
            _presses.Enqueue(key);
        }

        private void Label(UserDevice ud)
        {
            _labelsOf = ud.InstanceGuid;
            _labels = InputManager.LabelsOf(ud);
        }

        /// <summary>Puts this class's hook in place, and back in place when
        /// it is gone: PadForge's watcher for programs sets its own without a
        /// look at the one that is there (AutomationWatch.Publish), and only
        /// the hook ends a hold.</summary>
        private void Hook()
        {
            lock (_gate)
            {
                var there = InputManager.AutomationPass;
                if (there == _pass) return;
                _before = there;
                InputManager.AutomationPass = _pass;
            }
        }

        private void Unhook()
        {
            lock (_gate)
            {
                // The screen may have asked again since the time was read.
                if (MenuClock.NowMs < Volatile.Read(ref _until) || InputManager.AutomationPass != _pass) return;
                InputManager.AutomationPass = _before;
                _before = null;
            }
        }

        /// <summary>The input loop lets the controllers go at its next
        /// pass.</summary>
        public void Dispose() => LetGo();
    }

    /// <summary>What decides who has the controllers.</summary>
    /// <param name="Lit">The display shows a page or a picture. It does not
    /// while it is unplugged, belongs to a desktop, or went black after a time
    /// without a press.</param>
    /// <param name="Plays">A PC's picture is on the display, or was a moment
    /// ago and is coming back.</param>
    /// <param name="Menu">The box's menu is open over that picture.</param>
    /// <param name="Host">A computer or a console has the box's USB port, or
    /// an emulator reads PadForge's motion server.</param>
    /// <param name="Browser">A browser has the box's page open, where presses
    /// are recorded and shown, or watches a PC through the box.</param>
    /// <param name="HasPc">The box is linked with a PC, connected or
    /// not.</param>
    /// <param name="PcConnected">One of them is connected now.</param>
    /// <param name="Used">Somebody uses the display's pages: a press on another
    /// page than the PCs' was a moment ago, or a PC was asked for its picture
    /// there.</param>
    /// <param name="At">The time, in milliseconds.</param>
    internal readonly record struct PadPlace(bool Lit, bool Plays, bool Menu, bool Host, bool Browser, bool HasPc, bool PcConnected, bool Used, long At);

    /// <summary>Who has the controllers: the box's screen, or the PCs and the
    /// console they play on.
    ///
    /// A display that is only plugged in must never silence a controller
    /// somebody plays with. By itself the screen has them only while there is
    /// nobody else. View and Menu held for a second give them to the screen,
    /// and Back on its first page gives them back.</summary>
    internal sealed class PadOwner
    {
        /// <summary>A PC whose link broke counts as there for this long, and so
        /// does one that was linked when the box started. Its player goes on
        /// pressing buttons, and those are no orders to the display's
        /// pages.</summary>
        internal const int BackMs = 120_000;

        private bool _begun, _taken, _has, _host, _browser;
        private long? _pcAt;

        /// <summary>Whether the screen has the controllers now. Called with
        /// each change, since what came and went counts too.</summary>
        internal bool Decide(in PadPlace now)
        {
            if (!_begun && now.HasPc) _pcAt = now.At;
            _begun = true;
            // Who comes to play now has them, whatever was chosen before.
            if ((now.Host && !_host) || (now.Browser && !_browser)) _taken = false;
            (_host, _browser) = (now.Host, now.Browser);
            // A linked PC connects by itself, with a player or without one. It
            // leaves them to somebody who uses the display's pages just then.
            if (now.PcConnected)
            {
                if (_has && now.Used && !PcIsThere(now with { PcConnected = false })) _taken = true;
                _pcAt = now.At;
            }
            if (!now.Lit) _taken = false;
            return _has = now.Lit && (now.Menu || (!now.Plays && (_taken || !HasOthers(now))));
        }

        /// <summary>Whether somebody else could have the controllers, so that
        /// the page offers to give them back.</summary>
        internal bool HasOthers(in PadPlace now) => now.Host || now.Browser || PcIsThere(now);

        private bool PcIsThere(in PadPlace now) => now.PcConnected || (_pcAt is { } at && now.At - at < BackMs);

        /// <summary>View and Menu were held: the screen has them.</summary>
        internal void Take() => _taken = true;

        /// <summary>Back on the first page: the others have them.</summary>
        internal void Give() => _taken = false;
    }
}
