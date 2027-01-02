// The box's own screen, on a display at the board's HDMI socket. One thread
// drives the board's decoders and its display hardware through libboxscreen.
// It sleeps until one of them is done, until something new comes from another
// thread, or until the time for the next look at the sockets.
//
// - A display is turned on when it is there, in a mode that suits it, and the
//   sockets are looked at twice a second, so one can be plugged in or changed
//   at any time. While none is there, a look every two seconds has to do, and
//   the display hardware stays closed for whoever else may want it.
// - A stream's pictures go from the decoder to the display with no copy. The
//   newest one is shown, and one that was overtaken is not. A stream may
//   change between HEVC and H.264 at any key frame.
// - A drawing lies over the picture. Whoever draws copies into the display's
//   memory on its own thread, so a large drawing never holds up a picture.
// - A display with HDR gets that signal while the pictures have it, and the
//   usual one for any other and for the box's own pages.
// - The display hardware shows the picture, or a part of it in a lens, larger
//   (ScreenZoom.cs). That goes along with the drawing that belongs to it.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace BoxModel
{
    /// <summary>What a stream's pictures are packed in, by the library's
    /// numbers: BOX_H264 and BOX_HEVC.</summary>
    internal enum ScreenCodec { None, H264, Hevc }

    /// <summary>One access unit of a stream: a picture as the decoder takes
    /// it, with start codes.</summary>
    internal readonly struct ScreenUnit
    {
        internal ScreenUnit(ScreenCodec codec, ReadOnlyMemory<byte> data, bool isKeyFrame, long arrived, IDisposable owner)
        {
            Codec = codec;
            Data = data;
            IsKeyFrame = isKeyFrame;
            Arrived = arrived;
            Owner = owner;
        }

        internal readonly ScreenCodec Codec;
        internal readonly ReadOnlyMemory<byte> Data;

        /// <summary>A decoder can start here.</summary>
        internal readonly bool IsKeyFrame;

        /// <summary>When it was whole, in microseconds of
        /// <see cref="BoxScreen.Micros"/>.</summary>
        internal readonly long Arrived;

        /// <summary>Takes the memory back once the decoder has the unit. May
        /// be null.</summary>
        internal readonly IDisposable Owner;
    }

    /// <summary>Where the pictures come from. All of it is called on the
    /// screen's thread. A source calls <see cref="BoxScreen.Wake"/> when a unit
    /// waits.</summary>
    internal interface IScreenSource
    {
        /// <summary>Does what is due: at once when this source is shown, then
        /// after each <see cref="RestMicros"/> and whenever something wakes the
        /// thread.</summary>
        void Tick();

        /// <summary>The longest time until the next <see cref="Tick"/>, in
        /// microseconds. Asked anew after each one. Whoever has something for
        /// the source earlier calls <see cref="BoxScreen.Wake"/>.</summary>
        long RestMicros { get; }

        /// <summary>The next unit in order, or false when none
        /// waits.</summary>
        bool TryTake(out ScreenUnit unit);

        /// <summary>The decoder cannot go on until a key frame comes. Called
        /// again for each unit that has to be left out until then.</summary>
        void NeedKeyFrame();

        /// <summary>The board shows nothing in this codec from now on: it has no
        /// decoder for it, or that one has failed for good. Called once for each
        /// codec. Its units are left out and no key frame of it is asked for, so
        /// a source that can choose goes on in another one. For any other this is
        /// the end.</summary>
        void Without(ScreenCodec codec) { }
    }

    /// <summary>A place on the display or in a drawing, in pixels.</summary>
    internal readonly record struct ScreenRect(int X, int Y, int Width, int Height)
    {
        internal bool Empty => Width <= 0 || Height <= 0;

        /// <summary>The smallest rectangle around both.</summary>
        internal ScreenRect With(ScreenRect other)
        {
            if (Empty) return other;
            if (other.Empty) return this;
            int x = Math.Min(X, other.X), y = Math.Min(Y, other.Y);
            return new ScreenRect(x, y, Math.Max(X + Width, other.X + other.Width) - x, Math.Max(Y + Height, other.Y + other.Height) - y);
        }

        internal ScreenRect Within(int width, int height)
        {
            int x = Math.Clamp(X, 0, width), y = Math.Clamp(Y, 0, height);
            return new ScreenRect(x, y, Math.Clamp(X + Width, x, width) - x, Math.Clamp(Y + Height, y, height) - y);
        }
    }

    /// <summary>What the user set for the display. Zeros and null are the
    /// box's own choice.</summary>
    internal sealed record ScreenWish
    {
        /// <summary>A socket as <see cref="ScreenDisplay.Socket"/> names it, or
        /// null for the first with a display. It counts while it has one, so a
        /// cable that is moved to the other socket still shows
        /// something.</summary>
        internal string Socket { get; init; }

        internal int Width { get; init; }
        internal int Height { get; init; }
        internal int MilliHertz { get; init; }

        /// <summary>How far the picture stays away from each edge, 0 to 100
        /// pixels, for a TV that cuts the edges off.</summary>
        internal int Left { get; init; }
        internal int Top { get; init; }
        internal int Right { get; init; }
        internal int Bottom { get; init; }
    }

    /// <summary>The display that is on.</summary>
    internal sealed record ScreenDisplay
    {
        /// <summary>HDMI-1 and HDMI-2 on a Raspberry Pi 4.</summary>
        internal string Socket { get; init; }

        /// <summary>The name the display gives itself, or an empty
        /// one.</summary>
        internal string Name { get; init; }

        internal int Width { get; init; }
        internal int Height { get; init; }
        internal int MilliHertz { get; init; }

        /// <summary>The size a drawing has to have. The display hardware
        /// enlarges it to a display of more than 1920x1200.</summary>
        internal int CanvasWidth { get; init; }
        internal int CanvasHeight { get; init; }

        /// <summary>It shows HDR, by its own description. False once it has
        /// refused that signal.</summary>
        internal bool Hdr { get; init; }

        /// <summary>It gets an HDR signal now. Each change of that takes the
        /// drawing away, and the display is the same one.</summary>
        internal bool Bright { get; init; }

        /// <summary>Another number each time a display is turned on. A drawing
        /// from before is gone then.</summary>
        internal int Turn { get; init; }

        public override string ToString()
            => FormattableString.Invariant($"{Socket} \"{Name}\" {Width}x{Height} at {MilliHertz / 1000.0:0.###} Hz, {(Hdr ? "HDR, " : "")}drawings of {CanvasWidth}x{CanvasHeight}");
    }

    /// <summary>A mode that a display names.</summary>
    internal readonly record struct ScreenMode(int Width, int Height, int MilliHertz);

    /// <summary>What there is to pick from. A display that is plugged into the
    /// other socket makes another one of these.</summary>
    internal sealed record ScreenOffer
    {
        internal static readonly ScreenOffer None = new();

        /// <summary>The modes of the display that is on, without interlaced ones.
        /// The first is the one the box takes by itself.</summary>
        internal IReadOnlyList<ScreenMode> Modes { get; init; } = [];

        /// <summary>The sockets with a display, and the name each display gives
        /// itself.</summary>
        internal IReadOnlyList<(string Socket, string Name)> Sockets { get; init; } = [];
    }

    internal enum ScreenState
    {
        /// <summary>No display is there.</summary>
        NoDisplay,

        /// <summary>Another program shows something on it.</summary>
        Taken,

        /// <summary>The display is on.</summary>
        On,

        /// <summary>This board has no display hardware that the box can
        /// drive.</summary>
        NoHardware,
    }

    /// <summary>How the pictures of the last second or so reached the display.
    /// A gap is a picture that came to the display more than three quarters of a
    /// picture's time after its turn.</summary>
    internal readonly record struct ScreenNumbers(double PicturesPerSecond, int Gaps, int MedianMicros, int MostMicros, int Width, int Height);

    /// <summary>The way of one picture: its unit was whole, it came out of the
    /// decoder, it was sent to the display hardware, and the refresh began that
    /// shows it. All in microseconds of <see cref="BoxScreen.Micros"/>. The last
    /// three are 0 for a picture that was overtaken.</summary>
    internal readonly record struct ScreenTimes(long Stamp, long Arrived, long Decoded, long Sent, long Shown, uint Refresh);

    /// <summary>The display as the box's pages and its streams use it. The
    /// tests have one without hardware.</summary>
    internal interface IScreen : IDisposable
    {
        /// <summary>The display that is on, or null.</summary>
        ScreenDisplay Display { get; }

        /// <summary>Another program has the display.</summary>
        bool IsTaken { get; }

        /// <summary>What the display and the sockets have.
        /// <see cref="Changed"/> tells of another one too.</summary>
        ScreenOffer Offer { get; }

        /// <summary>What the user set. Any thread may set it at any time, and the
        /// display follows. Another socket or mode turns it off and on again,
        /// and other edges move the picture while it runs.</summary>
        ScreenWish Wish { get; set; }

        /// <summary>Where a picture of the newest size lies, in the pixels of a
        /// drawing. Nothing before the first one.</summary>
        ScreenRect Picture { get; }

        /// <summary>The display came, went or changed. On the screen's thread, so
        /// a handler returns at once.</summary>
        event Action Changed;

        /// <summary>The first picture of a source is on the display. On the
        /// screen's thread as well.</summary>
        event Action<IScreenSource> Began;

        void Start();
        void Wake();
        void Show(IScreenSource source);
        bool Draw(ScreenDisplay on, IntPtr pixels, int stride, ScreenRect changed, ScreenRect shown, ScreenZoom zoom = default);
        ScreenNumbers Numbers();

        /// <summary>The size of the last picture itself.</summary>
        (int Width, int Height) PictureSize { get; }
    }

    internal sealed unsafe class BoxScreen : IScreen
    {
        /// <summary>The numbers that the kernel's drivers ask for. A Raspberry Pi 4
        /// has both decoders, and a Raspberry Pi 5 has the one for HEVC.</summary>
        private static string DeviceOf(ScreenCodec codec) => codec == ScreenCodec.Hevc ? "/dev/video19" : "/dev/video10";

        internal static bool Decodes(ScreenCodec codec) => File.Exists(DeviceOf(codec));

        private static string NameOf(ScreenCodec codec) => codec == ScreenCodec.Hevc ? "HEVC" : "H.264";

        /// <summary>The largest picture that a stream is asked for, which is the
        /// most that a Raspberry Pi 4 decodes.</summary>
        internal static (int Width, int Height) Most(ScreenCodec codec) => codec == ScreenCodec.Hevc ? (4096, 2160) : (1920, 1080);

        private const int LookMicros = 500_000, NoneMicros = 2_000_000, AgainMicros = 5_000_000, GoneMicros = 10_000_000, MinuteMicros = 60_000_000, StreamMicros = 5_000, UnsentMicros = 20_000, PlayingMicros = 100_000;
        private const int Stamps = 256, MostRefused = 100;

        /// <summary>A decoder that fails so many times in a row, with a second of
        /// rest after each, will not do. In the window in which one PC watches
        /// another, a graphics card has as many tries (WatchPlayer.cs,
        /// MostFailures).</summary>
        internal const int MostFailures = 10;

        private readonly Action<string> _line;
        private readonly SafeFileHandle _wake; // closed once nobody can call Wake any more
        private readonly Thread _thread;
        private volatile bool _stop;

        // What other threads ask for.
        private volatile ScreenWish _wish, _wishNow;
        private volatile IScreenSource _wanted;
        private readonly AutoResetEvent _swapped = new(false);
        private readonly bool _memory;

        // The display.
        private IntPtr _display;
        private int _output, _failed; // its socket, and one whose display did not turn on
        private long _nextLook, _goneSince;
        private byte[] _description = Array.Empty<byte>();
        private volatile ScreenDisplay _on;
        private volatile ScreenOffer _offer = ScreenOffer.None;
        private int _plugged = -1; // the sockets with a display, one bit each
        private volatile ScreenState _state;
        private int _turns, _refused;
        private string _said;

        // The stream.
        private IntPtr _decoder;
        private ScreenCodec _codec, _named; // the decoder's, and the last one in the log
        private int _without;               // the codecs that this source has to do without, one bit each
        private int _failures;              // of the decoder, with no good picture since the first of them
        private IScreenSource _source;
        private ScreenUnit _unit;
        private bool _hasUnit, _needKey, _began;
        private long _stamp, _firstStamp, _decoderFrom, _size;
        private readonly long[] _arrived = new long[Stamps], _decoded = new long[Stamps], _sent = new long[Stamps];
        private ScreenLib.Picture _last;
        private bool _hasLast, _lastFree, _putWaits, _wasDamaged;
        private bool _unsent; // something was asked of the display and has not gone out
        private long _putAt;

        // The drawing.
        private readonly object _drawing = new(), _loan = new();
        private readonly AutoResetEvent _lent = new(false);
        private IntPtr _pixels;
        private int _stride, _canvas = -1; // lent to whoever draws
        private bool _canvasWanted, _laid, _off;
        private bool _bright; // the colors of a drawing are for an HDR signal
        private bool _laidWaits; // it was asked of the display, or the lens was left out, and no change has gone out since
        private long _laidUntil;
        private ScreenRect _part;
        private readonly ScreenRect[] _stale = new ScreenRect[ScreenLib.Canvases];

        // What is shown larger.
        private ScreenZoom _zoom, _zoomLaid; // asked of the display, and of the drawing that waits for its turn
        private int _lensMost, _lensParts;   // how many layers the lens may have, and how many it has
        private (uint Width, uint Height) _lensFor; // the picture it was worked out for

        // The numbers.
        private readonly object _counting = new();
        private readonly int[] _took = new int[Stamps];
        private int _tookCount, _gaps;
        private long _firstFlip, _lastFlip, _lastArrived, _lastStamp = -1;

        /// <summary>The pictures in their order, each once it is on the display or
        /// a later one is, for the tests. On the screen's thread.</summary>
        internal Action<ScreenTimes> Flipped;

        /// <param name="line">Takes the lines for the box's log.</param>
        /// <param name="memory">For the tests: shows into memory, on a board
        /// without a display.</param>
        internal BoxScreen(ScreenWish wish, Action<string> line, bool memory = false)
        {
            _wish = wish ?? new ScreenWish();
            _line = line ?? (_ => { });
            _memory = memory;
            int wake = ScreenLib.eventfd(0, ScreenLib.EventFlags);
            if (wake < 0) throw new IOException("The kernel gave no event descriptor.");
            _wake = new SafeFileHandle(wake, true);
            _thread = new Thread(Run) { IsBackground = true, Name = "box screen" };
        }

        /// <summary>The clock of the display hardware, CLOCK_MONOTONIC, which
        /// .NET's Stopwatch reads on Linux.</summary>
        internal static long Micros() => Stopwatch.GetTimestamp() / (Stopwatch.Frequency / 1_000_000);

        internal ScreenState State => _state;
        public bool IsTaken => _state == ScreenState.Taken;

        /// <summary>The display that is on, or null.</summary>
        public ScreenDisplay Display => _on;

        public ScreenOffer Offer => _offer;

        /// <summary><see cref="State"/> or <see cref="Display"/> changed. On the
        /// screen's thread, so a handler returns at once.</summary>
        public event Action Changed;

        /// <summary>The first picture of a source is on the display. On the
        /// screen's thread.</summary>
        public event Action<IScreenSource> Began;

        public void Start() => _thread.Start();

        public void Wake()
        {
            ulong one = 1;
            ScreenLib.write(_wake, &one, 8);
        }

        public ScreenWish Wish
        {
            get => _wish;
            set
            {
                _wish = value ?? new ScreenWish();
                Wake();
            }
        }

        /// <summary>Shows a source's pictures, or with null none. The source
        /// from before is not called any more once this returns, unless another
        /// thread has asked for it again.</summary>
        public void Show(IScreenSource source)
        {
            // The screen's thread writes _source and then reads _wanted. This
            // one writes _wanted and then reads _source, so at least one of the
            // two sees what the other wrote.
            _wanted = source;
            Interlocked.MemoryBarrier();
            var before = Volatile.Read(ref _source);
            Wake();
            if (before == null || before == source || Thread.CurrentThread == _thread) return;
            while (_thread.IsAlive && Volatile.Read(ref _source) == before && _wanted != before) _swapped.WaitOne(20);
        }

        public void Dispose()
        {
            _stop = true;
            Wake();
            if (!_thread.IsAlive) return;
            if (Thread.CurrentThread != _thread) _thread.Join(3000);
        }

        // ----- the thread --------------------------------------------------

        private void Run()
        {
            while (!_stop)
            {
                try
                {
                    while (!_stop) Turn();
                }
                catch (Exception e)
                {
                    // Nothing here is expected to throw. A fault costs the
                    // screen some seconds and the box nothing else.
                    Say("screen: " + e.GetType().Name + ": " + e.Message);
                    bool played = _source != null;
                    CloseAll();
                    // The new decoder begins at a key frame, and Feed asks for one.
                    if (played) _decoderFrom = Micros();
                    Tell(ScreenState.NoDisplay, null);
                    _nextLook = Micros() + AgainMicros;
                    if (!_stop) Thread.Sleep(1000);
                }
            }
            CloseAll();
        }

        private void Turn()
        {
            long now = Micros();
            if (_wishNow != _wish) TakeWish();
            if (now >= _nextLook) Look(now);
            bool isNew = _source != _wanted;
            if (isNew) Swap();
            if (_on != null) Send();

            int* wait = stackalloc int[3];
            wait[0] = (int)_wake.DangerousGetHandle();
            wait[1] = _decoder != IntPtr.Zero ? ScreenLib.boxdec_fd(_decoder) : -1;
            wait[2] = _on != null ? ScreenLib.boxdisp_fd(_display) : -1;
            now = Micros();
            long most = isNew ? 0 : Math.Max(0, _nextLook - now);
            // A unit that found no room in the decoder is offered again soon.
            if (_source != null) most = Math.Min(most, _hasUnit ? StreamMicros : _source.RestMicros);
            if (_unsent) most = Math.Min(most, UnsentMicros);
            // Once that time has passed, the refresh in progress is what the
            // drawing waits for, and its end wakes the thread.
            if (_laidWaits && _laidUntil > now) most = Math.Min(most, _laidUntil - now);
            int ready = ScreenLib.boxscreen_wait(wait, 3, most);
            if (ready < 0) throw new IOException("waiting: " + ScreenLib.Why(ready));
            if ((ready & 1) != 0)
            {
                ulong count;
                ScreenLib.read(_wake, &count, 8);
            }

            if (_source != null && _source == _wanted)
            {
                _source.Tick();
                Feed();
                TakePictures();
                // A buffer of the decoder may have come free with a picture.
                Feed();
            }
            if (_on == null) return;
            TakeFlips();
            Lay();
            Send();
            if (_on == null) return;
            GiveBack();
            Lend();
        }

        /// <summary>Sends what was asked of the display. The hardware takes one
        /// change for each refresh, so while the one before is on its way this
        /// does nothing, and the end of that one wakes the thread.</summary>
        private void Send()
        {
            if (!_unsent || (_laidWaits && !_putWaits && Micros() < _laidUntil)) return;
            int sent = ScreenLib.boxdisp_commit(_display);
            if (sent < 0) Refused(sent);
            else if (sent != ScreenLib.Waits)
            {
                if (sent != 0) _refused = 0;
                if (_putWaits) _sent[_last.Stamp % Stamps] = Micros();
                _unsent = _putWaits = _laidWaits = false;
                if (sent == ScreenLib.SentInPart) SendWithPicture();
            }
        }

        /// <summary>What was asked for goes out later. While pictures come, a
        /// drawing waits for the next one and goes along with it, and so does a
        /// lens that was left out, since a picture that found the refresh taken
        /// would be late, and every one after it. When none comes, it goes out
        /// after a refresh and a half.</summary>
        private void SendWithPicture()
        {
            _unsent = _laidWaits = true;
            long now = Micros();
            _laidUntil = now - _putAt < PlayingMicros ? now + 1_500_000_000L / _on.MilliHertz : now;
        }

        private void Say(string text)
        {
            if (_said == text) return;
            _said = text;
            _line(text);
        }

        private void Tell(ScreenState state, ScreenDisplay on)
        {
            if (_state == state && _on == on) return;
            _on = on;
            _state = state;
            Raise(() => Changed?.Invoke());
        }

        private void Raise(Action listeners)
        {
            try { listeners(); }
            catch (Exception e) { Say("screen: a listener failed: " + e.GetType().Name + ": " + e.Message); }
        }

        private void CloseAll()
        {
            CloseStream();
            CloseDisplay();
            Volatile.Write(ref _source, null);
            _swapped.Set();
        }

        // ----- the display -------------------------------------------------

        private void TakeWish()
        {
            var before = _wishNow;
            var wish = _wish;
            _wishNow = wish;
            bool same = before != null && (before.Socket, before.Width, before.Height, before.MilliHertz) == (wish.Socket, wish.Width, wish.Height, wish.MilliHertz);
            // A display that did not turn on gets another try with another wish.
            if (!same) _failed = 0;
            if (_on == null) { _nextLook = 0; return; }
            // The mode that is on may be the one that is asked for by its name now,
            // or the box's own choice again.
            var mode = wish.Width > 0 ? new ScreenMode(wish.Width, wish.Height, wish.MilliHertz) : _offer.Modes.FirstOrDefault();
            if (same || mode == new ScreenMode(_on.Width, _on.Height, _on.MilliHertz) && (wish.Socket ?? _on.Socket) == _on.Socket)
            {
                SetMargins();
                return;
            }
            TurnOff();
            _nextLook = 0;
        }

        private void SetMargins()
        {
            var w = _wishNow;
            ScreenLib.boxdisp_margins(_display, Math.Clamp(w.Left, 0, 100), Math.Clamp(w.Top, 0, 100), Math.Clamp(w.Right, 0, 100), Math.Clamp(w.Bottom, 0, 100));
            _unsent = true;
        }

        /// <summary>Whether the kernel knows of a display at any socket. This
        /// opens no hardware.</summary>
        private static bool AnyDisplay()
        {
            const string folder = "/sys/class/drm";
            if (!Directory.Exists(folder)) return false;
            foreach (string socket in Directory.EnumerateDirectories(folder, "card*-*"))
            {
                if (socket.Contains("Writeback", StringComparison.Ordinal)) continue;
                try
                {
                    if (File.ReadAllText(Path.Combine(socket, "status")).StartsWith("connected", StringComparison.Ordinal)) return true;
                }
                catch (IOException) { }
            }
            return false;
        }

        /// <summary>The name of a socket as its board has it, by the kernel's
        /// number for its kind (include/uapi/drm/drm_mode.h).</summary>
        private static string NameOf(in ScreenLib.Output o) => o.Type switch
        {
            ScreenLib.Hdmi => "HDMI-",
            ScreenLib.Memory => "memory-",
            5 => "Composite-",
            10 => "DisplayPort-",
            16 => "DSI-",
            17 => "DPI-",
            _ => "display-",
        } + o.Number;

        private bool Usable(in ScreenLib.Output o) => o.Connected != 0 && _memory == (o.Type == ScreenLib.Memory);

        /// <summary>The socket to use: the one that was picked while it has a
        /// display, else the first that has one. A display that did not turn on
        /// is the last choice until it is unplugged.</summary>
        private int Pick(ScreenLib.Output* sockets, int count, bool waits = false)
        {
            int first = -1, last = -1;
            for (int i = 0; i < count; i++)
            {
                bool failed = sockets[i].Id == _failed;
                if (!Usable(sockets[i])) { if (failed) _failed = 0; }
                else if (waits && _beside.Contains(sockets[i].Id)) continue;
                else if (failed) last = i;
                else if (_wishNow.Socket == NameOf(sockets[i])) return i;
                else if (first < 0) first = i;
            }
            return first >= 0 ? first : last;
        }

        /// <summary>Tells what there is to pick from, when that is
        /// new.</summary>
        private void Offers(ScreenLib.Output* sockets, int count, IReadOnlyList<ScreenMode> modes)
        {
            int plugged = 0;
            for (int i = 0; i < count; i++)
                if (Usable(sockets[i])) plugged |= 1 << i;
            if (plugged == _plugged && modes == _offer.Modes) return;
            _plugged = plugged;
            var there = new List<(string, string)>();
            for (int i = 0; i < count; i++)
                if (Usable(sockets[i])) there.Add((NameOf(sockets[i]), NameIn(Description(sockets[i].Id))));
            _offer = new ScreenOffer { Modes = modes, Sockets = there };
            Raise(() => Changed?.Invoke());
        }

        private void Look(long now)
        {
            _nextLook = now + LookMicros;
            if (_display == IntPtr.Zero)
            {
                if (!_memory && !AnyDisplay())
                {
                    _nextLook = now + NoneMicros;
                    Tell(ScreenState.NoDisplay, null);
                    return;
                }
                _display = ScreenLib.boxdisp_open(null, out int error);
                if (_display == IntPtr.Zero)
                {
                    bool taken = error is -ScreenLib.EAccess or -ScreenLib.EBusy;
                    Say("screen: the display hardware did not open: " + ScreenLib.Why(error));
                    Tell(taken ? ScreenState.Taken : ScreenState.NoHardware, null);
                    _nextLook = now + AgainMicros;
                    return;
                }
            }

            const int most = 16;
            var sockets = stackalloc ScreenLib.Output[most];
            int count = ScreenLib.boxdisp_outputs(_display, sockets, most, 0);
            if (_on != null)
            {
                for (int i = 0; i < count; i++)
                {
                    if (sockets[i].Id != _output) continue;
                    if (sockets[i].Connected == 0) break;
                    _goneSince = 0;
                    _beside.Clear();
                    for (int n = 0; n < count; n++)
                        if (Usable(sockets[n])) _beside.Add(sockets[n].Id);
                    int wanted = Pick(sockets, count);
                    if (wanted >= 0 && wanted != i && _wishNow.Socket == NameOf(sockets[wanted]))
                    {
                        // The display in the socket that was picked has come.
                        TurnOff();
                        TurnOn(sockets[wanted].Id);
                        return;
                    }
                    Compare(now);
                    if (_on != null) Offers(sockets, count, _offer.Modes);
                    return;
                }
                // A display that was unplugged, switched off or is changing its
                // input. Some do the last for a second or two.
                if (_goneSince == 0) _goneSince = now;
            }

            // The wait for it is over at once when its cable is in another
            // socket. A display that has been at one all along has to wait.
            bool waits = _on != null && now - _goneSince < GoneMicros;
            int found = Pick(sockets, count, waits);
            if (_on != null)
            {
                if (found < 0 && waits) return;
                TurnOff();
            }
            if (found < 0)
            {
                // A display at the ribbon connector of a Raspberry Pi 5 is there
                // all the time and shows no pictures of the decoder's, so
                // AnyDisplay lets this come up again and again.
                CloseDisplay();
                _nextLook = now + NoneMicros;
                Tell(ScreenState.NoDisplay, null);
                return;
            }
            TurnOn(sockets[found].Id);
        }

        // The usable sockets that were connected while the display was there.
        private readonly HashSet<int> _beside = new();
        private long _onAt, _nextAsk;

        /// <summary>Looks at the description of the display that is on. Another
        /// one means another display, and it is started anew. Some displays have
        /// none to give while they start or show another input, and the kernel
        /// then takes 1024x768 without sound. It asks only when the plug's
        /// signal changes, so the box has it ask again: every five seconds for
        /// a minute, then once a minute while no picture runs, since asking can
        /// take a tenth of a second. Somebody who has just switched the display
        /// on may pick a PC between two of those, so Swap asks once more before
        /// a picture starts.</summary>
        private void Compare(long now)
        {
            var description = Description(_output);
            if (description.Length == 0)
            {
                bool first = now - _onAt < MinuteMicros;
                if (_memory || now < _nextAsk || (!first && _source != null)) return;
                const int most = 16;
                var sockets = stackalloc ScreenLib.Output[most];
                ScreenLib.boxdisp_outputs(_display, sockets, most, 1);
                description = Description(_output);
                _nextAsk = Micros() + (first ? AgainMicros : MinuteMicros);
                if (description.Length == 0) return;
            }
            if (description.AsSpan().SequenceEqual(_description)) return;
            int output = _output;
            TurnOff();
            TurnOn(output);
        }

        private byte[] Description(int output)
        {
            var into = new byte[1024];
            int size;
            fixed (byte* p = into) size = ScreenLib.boxdisp_edid(_display, output, p, into.Length);
            return size > 0 ? into[..size] : Array.Empty<byte>();
        }

        private void TurnOn(int output)
        {
            const int most = 16, mostModes = 128;
            var sockets = stackalloc ScreenLib.Output[most];
            // The kernel reads the display's description now, and with it the
            // modes.
            int count = ScreenLib.boxdisp_outputs(_display, sockets, most, 1);
            int at = 0;
            while (at < count && sockets[at].Id != output) at++;
            if (at == count || sockets[at].Connected == 0) return;
            var list = stackalloc ScreenLib.Mode[mostModes];
            int modes = Math.Max(0, ScreenLib.boxdisp_modes(_display, output, list, mostModes));
            int error = -ScreenLib.ENoDevice;
            foreach (int mode in InOrder(new ReadOnlySpan<ScreenLib.Mode>(list, modes), _wishNow))
            {
                error = ScreenLib.boxdisp_start(_display, output, mode);
                if (error is -ScreenLib.EAccess or -ScreenLib.EBusy) break;
                if (error < 0) continue;
                var m = list[mode];
                _output = output;
                _goneSince = 0;
                _description = Description(output);
                _nextAsk = (_onAt = Micros()) + AgainMicros;
                SetMargins();
                bool large = m.Width > 1920 || m.Height > 1200;
                double part = large ? Math.Min(1920.0 / m.Width, 1080.0 / m.Height) : 1;
                lock (_loan)
                {
                    Array.Clear(_stale);
                    _laid = _off = _canvasWanted = _laidWaits = _bright = false;
                    NoZoom();
                }
                var on = new ScreenDisplay
                {
                    Socket = NameOf(sockets[at]),
                    Name = NameIn(_description),
                    Width = m.Width,
                    Height = m.Height,
                    MilliHertz = m.MilliHertz,
                    CanvasWidth = (int)Math.Round(m.Width * part),
                    CanvasHeight = (int)Math.Round(m.Height * part),
                    Hdr = ShowsHdr(_description),
                    Turn = ++_turns,
                };
                if (_hasLast && _lastFree)
                {
                    on = Signal(on, (_last.Flags & ScreenLib.Hdr) != 0);
                    if (Put(m.Width, m.Height) is < 0 and var refused) Say("screen: a picture was refused: " + ScreenLib.Why(refused));
                }
                _said = null;
                Say(FormattableString.Invariant($"screen: {on.Socket} is on, {on.Width}x{on.Height} at {on.MilliHertz / 1000.0:0.###} Hz"));
                Offers(sockets, count, Offered(new ReadOnlySpan<ScreenLib.Mode>(list, modes)));
                Tell(ScreenState.On, on);
                return;
            }
            Say("screen: the display did not turn on: " + (modes == 0 ? "it names no mode" : ScreenLib.Why(error)));
            _failed = output;
            CloseDisplay();
            Tell(error is -ScreenLib.EAccess or -ScreenLib.EBusy ? ScreenState.Taken : ScreenState.NoDisplay, null);
            _nextLook = Micros() + AgainMicros;
        }

        private void TurnOff()
        {
            // Whoever draws may be copying into the display's memory.
            lock (_loan)
            {
                _canvas = -1;
                _pixels = IntPtr.Zero;
                _laid = _off = _canvasWanted = _laidWaits = false;
                NoZoom();
            }
            // Nothing is left to send. The next display gets everything anew.
            _unsent = _putWaits = false;
            ScreenLib.boxdisp_stop(_display);
            GiveBack();
            _goneSince = 0;
            Tell(ScreenState.NoDisplay, null);
        }

        private void CloseDisplay()
        {
            if (_display == IntPtr.Zero) return;
            if (_on != null) TurnOff();
            ScreenLib.boxdisp_close(_display);
            _display = IntPtr.Zero;
            (_offer, _plugged) = (ScreenOffer.None, -1);
        }

        /// <summary>The modes of a display in the order to try them. The one the
        /// user picked is first. Then comes the display's own size at its highest
        /// rate that is a multiple of 60 Hz: a stream brings 60 pictures a second,
        /// or as many as the display has refreshes, and each one stays as long as
        /// the next. Without such a rate it is the one nearest to 60 Hz. A display
        /// that shows its own size with fewer than 50 refreshes a second, as a 4K
        /// TV does at the second socket of a Raspberry Pi 4, gets 1920x1080 in the
        /// same way, and so does one with more pixels than a stream fills. Every
        /// display that large takes it and enlarges it itself. The rest follow by
        /// size, for a display whose own mode this hardware refuses.</summary>
        internal static List<int> InOrder(ReadOnlySpan<ScreenLib.Mode> modes, ScreenWish wish)
        {
            var order = new List<int>();
            int Nearest(ReadOnlySpan<ScreenLib.Mode> all, int width, int height, int milliHertz)
            {
                int best = -1;
                for (int i = 0; i < all.Length; i++)
                    if (all[i].Width == width && all[i].Height == height && (all[i].Flags & ScreenLib.Interlaced) == 0
                        && (best < 0 || Math.Abs(all[i].MilliHertz - milliHertz) < Math.Abs(all[best].MilliHertz - milliHertz))) best = i;
                return best;
            }
            // The highest multiple of 60 Hz. A TV's 59.94 is one, and where it has
            // both the full one is taken.
            int Fastest(ReadOnlySpan<ScreenLib.Mode> all, int width, int height)
            {
                int best = -1, most = 0, off = 0;
                for (int i = 0; i < all.Length; i++)
                {
                    if (all[i].Width != width || all[i].Height != height || (all[i].Flags & ScreenLib.Interlaced) != 0) continue;
                    int times = (all[i].MilliHertz + 30_000) / 60_000;
                    if (times == 0 || times < most) continue;
                    int away = Math.Abs(all[i].MilliHertz / times - 60_000);
                    if (away > 150 || times == most && away >= off) continue;
                    (best, most, off) = (i, times, away);
                }
                return best;
            }
            void Add(int i) { if (i >= 0 && !order.Contains(i)) order.Add(i); }

            if (wish.Width > 0 && wish.Height > 0) Add(Nearest(modes, wish.Width, wish.Height, wish.MilliHertz > 0 ? wish.MilliHertz : 60_000));
            int own = -1;
            for (int i = 0; i < modes.Length && own < 0; i++)
                if ((modes[i].Flags & ScreenLib.Preferred) != 0 && (modes[i].Flags & ScreenLib.Interlaced) == 0) own = i;
            var (width, height) = own >= 0 ? (modes[own].Width, modes[own].Height) : (0, 0);
            int near = Nearest(modes, width, height, 60_000);
            var (wide, high) = Most(ScreenCodec.Hevc);
            if (own >= 0 && width <= wide && height <= high)
            {
                Add(Fastest(modes, width, height));
                if (modes[near].MilliHertz >= 50_000) Add(near);
            }
            if (own >= 0) Add(Fastest(modes, 1920, 1080));
            Add(Nearest(modes, 1920, 1080, 60_000));
            Add(near);
            Add(own);
            var rest = new List<(long Pixels, int Off, int At)>();
            for (int i = 0; i < modes.Length; i++)
                if ((modes[i].Flags & ScreenLib.Interlaced) == 0)
                    rest.Add(((long)modes[i].Width * modes[i].Height, Math.Abs(modes[i].MilliHertz - 60_000), i));
            rest.Sort((a, b) => a.Pixels != b.Pixels ? b.Pixels.CompareTo(a.Pixels) : a.Off.CompareTo(b.Off));
            foreach (var (pixels, _, at) in rest)
                if (pixels <= 1920 * 1200) Add(at);
            return order;
        }

        /// <summary>The modes to pick from. The box's own choice is the first,
        /// and the others go from the largest and fastest down. A page has no room
        /// on less than 640x480.</summary>
        internal static IReadOnlyList<ScreenMode> Offered(ReadOnlySpan<ScreenLib.Mode> modes)
        {
            var all = new List<ScreenMode>();
            foreach (var m in modes)
                if ((m.Flags & ScreenLib.Interlaced) == 0 && m.Width >= 640 && m.Height >= 480) all.Add(new(m.Width, m.Height, m.MilliHertz));
            all = all.Distinct().OrderByDescending(m => (long)m.Width * m.Height).ThenByDescending(m => m.Width).ThenByDescending(m => m.MilliHertz).ToList();
            if (InOrder(modes, new ScreenWish()) is [int own, ..] && all.Remove(new(modes[own].Width, modes[own].Height, modes[own].MilliHertz)))
                all.Insert(0, new(modes[own].Width, modes[own].Height, modes[own].MilliHertz));
            return all;
        }

        /// <summary>The name in a display's description, which stands in one of
        /// its four descriptors under the tag FC (VESA's E-EDID, release
        /// A).</summary>
        internal static string NameIn(byte[] description)
        {
            for (int at = 54; at <= 108 && at + 18 <= description.Length; at += 18)
            {
                if (description[at] != 0 || description[at + 1] != 0 || description[at + 3] != 0xFC) continue;
                var name = new StringBuilder();
                for (int i = at + 5; i < at + 18 && description[i] != 0x0A; i++)
                    if (description[i] is >= 0x20 and < 0x7F) name.Append((char)description[i]);
                return name.ToString().Trim();
            }
            return "";
        }

        /// <summary>Whether a display's description says that it shows HDR: the
        /// brightness of SMPTE ST 2084 and the colors of ITU-R BT.2020, as RGB and
        /// as YCbCr, since the mode decides which of the two goes out. Both stand in
        /// the extension for TVs, among its blocks of data (CTA-861-G, the blocks
        /// with the extended tags 6 and 5).</summary>
        internal static bool ShowsHdr(byte[] description)
        {
            bool light = false, colors = false;
            for (int extension = 128; extension + 128 <= description.Length; extension += 128)
            {
                if (description[extension] != 2) continue;
                int end = extension + Math.Min((int)description[extension + 2], 127), size;
                for (int at = extension + 4; at < end; at += 1 + size)
                {
                    size = description[at] & 31;
                    if (description[at] >> 5 != 7 || size < 2 || at + size >= end) continue;
                    if (description[at + 1] == 6) light |= (description[at + 2] & 4) != 0;
                    if (description[at + 1] == 5) colors |= (description[at + 2] & 0xC0) == 0xC0;
                }
            }
            return light && colors;
        }

        /// <summary>The kernel refused a change. The next one goes with half of
        /// the lens's layers, down to a square lens and then none, then with the
        /// picture in its own size, then without the drawing. A picture can do
        /// without all of these. A drawing with no picture below it is all that
        /// the display shows, so it goes out again as it is. When none of that
        /// helps, the display is turned off and on again after some
        /// seconds.</summary>
        private void Refused(int error)
        {
            Say("screen: a change was refused: " + ScreenLib.Why(error));
            if (++_refused > MostRefused || error is -ScreenLib.EAccess or -ScreenLib.ENoDevice)
            {
                _refused = 0;
                CloseDisplay();
                Tell(ScreenState.Taken, null);
                _nextLook = Micros() + AgainMicros;
                return;
            }
            if (_lensParts > 0)
            {
                _lensMost = _lensParts / 2;
                Lens();
                return;
            }
            if (!_zoom.Whole.Empty && _hasLast)
            {
                _zoom = default;
                var to = Place(_on.Width, _on.Height);
                ScreenLib.boxdisp_place(_display, &to);
                return;
            }
            if (_hasLast) ScreenLib.boxdisp_overlay(_display, null, null);
        }

        // ----- the stream --------------------------------------------------

        private void Swap()
        {
            if (_wanted != null && _on != null && _source == null)
            {
                _nextAsk = 0;
                Compare(Micros());
            }
            CloseStream();
            // The box's own pages need no HDR. Another source may bring it again.
            if (_wanted == null && _on is { } on) Tell(ScreenState.On, Signal(on, false));
            _named = ScreenCodec.None;
            _without = _failures = 0;
            _needKey = true;
            _began = false;
            _firstStamp = _stamp;
            Volatile.Write(ref _source, _wanted);
            _swapped.Set();
        }

        private void CloseStream()
        {
            if (_hasUnit) _unit.Owner?.Dispose();
            _hasUnit = false;
            _unit = default;
            if (_decoder == IntPtr.Zero) return;
            if (_on != null)
            {
                ScreenLib.boxdisp_picture(_display, null, null);
                _unsent = true;
            }
            CloseDecoder();
            lock (_counting)
            {
                _tookCount = _gaps = 0;
                _firstFlip = _lastFlip = 0;
            }
        }

        /// <summary>The display keeps the picture it was asked for last, until it
        /// is asked for something else.</summary>
        private void CloseDecoder()
        {
            if (_display != IntPtr.Zero) ScreenLib.boxdisp_forget(_display);
            ScreenLib.boxdec_close(_decoder);
            _decoder = IntPtr.Zero;
            _hasLast = _lastFree = _wasDamaged = false;
        }

        private void Feed()
        {
            // The rest after a failure is over. A PC on whose screen nothing
            // moves sends nothing by itself, so it is asked.
            if (_decoderFrom != 0 && Micros() >= _decoderFrom)
            {
                _decoderFrom = 0;
                _source.NeedKeyFrame();
            }
            while (true)
            {
                if (!_hasUnit)
                {
                    if (!_source.TryTake(out _unit)) return;
                    _hasUnit = true;
                }
                bool rests = _decoder == IntPtr.Zero && Micros() < _decoderFrom;
                bool another = _decoder != IntPtr.Zero && _unit.Codec != _codec;
                bool without = (_without & 1 << (int)_unit.Codec) != 0;
                if (rests || without || _unit.Data.IsEmpty || ((_needKey || another) && !_unit.IsKeyFrame))
                {
                    Drop();
                    // Another key frame in a codec that was given up is no help.
                    if (!rests && !without) _source.NeedKeyFrame();
                    continue;
                }
                // The pictures that the other decoder still has are left out.
                if (another) CloseDecoder();
                if (_decoder == IntPtr.Zero)
                {
                    _codec = _unit.Codec;
                    _decoder = ScreenLib.boxdec_open(DeviceOf(_codec), (int)_codec, 1920, 1080, ScreenLib.Linear, 4, out int error); // it follows the stream to another size
                    if (_decoder == IntPtr.Zero)
                    {
                        // CloseStream takes a picture off the display only while a
                        // decoder is open, and the one it came from is closed.
                        if (another && _on != null)
                        {
                            ScreenLib.boxdisp_picture(_display, null, null);
                            _unsent = true;
                        }
                        Failed("the decoder did not open: " + ScreenLib.Why(error));
                        continue;
                    }
                    if (_named != _codec) Say("screen: the pictures come in " + NameOf(_named = _codec));
                }
                int taken;
                _arrived[_stamp % Stamps] = _unit.Arrived;
                fixed (byte* unit = _unit.Data.Span) taken = ScreenLib.boxdec_feed(_decoder, unit, _unit.Data.Length, _stamp);
                if (taken == 0) return;
                Drop();
                if (taken > 0)
                {
                    _stamp++;
                    _needKey = false;
                    continue;
                }
                if (taken != -ScreenLib.EMessageSize)
                {
                    Failed("the decoder refused a picture: " + ScreenLib.Why(taken));
                    continue;
                }
                Say("screen: a picture of the stream is larger than the decoder takes");
                _needKey = true;
                _source.NeedKeyFrame();
            }
        }

        /// <summary>The decoder is closed. A new one starts with the first key
        /// frame after a second, until the source has to do without this
        /// codec.</summary>
        private void Failed(string what)
        {
            Say("screen: " + NameOf(_codec) + ": " + what);
            CloseStream();
            _needKey = true;
            if (!GivesUp(_codec, ++_failures, Decodes))
            {
                _decoderFrom = Micros() + 1_000_000;
                return;
            }
            _failures = 0;
            _without |= 1 << (int)_codec;
            _source.Without(_codec);
        }

        /// <summary>Whether a source has to do without a codec whose decoder has
        /// failed so many times in a row. HEVC goes at the first failure on a
        /// board that has a decoder for H.264 too. A codec goes at once when the
        /// board has no decoder for it.</summary>
        internal static bool GivesUp(ScreenCodec codec, int failures, Func<ScreenCodec, bool> decodes)
            => failures >= MostFailures || !decodes(codec) || codec == ScreenCodec.Hevc && decodes(ScreenCodec.H264);

        private void Drop()
        {
            _unit.Owner?.Dispose();
            _unit = default;
            _hasUnit = false;
        }

        private void TakePictures()
        {
            if (_decoder == IntPtr.Zero) return;
            int got;
            while ((got = ScreenLib.boxdec_next(_decoder, out var picture)) > 0)
            {
                if (got == 2)
                {
                    // The stream has another size. The buffers from before are
                    // gone, and the display keeps its last picture.
                    if (_display != IntPtr.Zero) ScreenLib.boxdisp_forget(_display);
                    _hasLast = _lastFree = false;
                    continue;
                }
                if (_hasLast && _lastFree) ScreenLib.boxdec_release(_decoder, _last.Index);
                _last = picture;
                _decoded[picture.Stamp % Stamps] = Micros();
                _hasLast = true;
                _lastFree = true;
                Volatile.Write(ref _size, (long)picture.Width << 32 | picture.Height);
                if (_on is { } on)
                {
                    Tell(ScreenState.On, on = Signal(on, (picture.Flags & ScreenLib.Hdr) != 0));
                    if (Put(on.Width, on.Height) is < 0 and var refused)
                    {
                        Failed("the display refused a picture: " + ScreenLib.Why(refused));
                        return;
                    }
                }
                // A driver that fails for good gives back some pictures as
                // damaged, before the decoder ends (hevc_next).
                bool damaged = (picture.Flags & ScreenLib.Damaged) != 0;
                if (!damaged) _failures = 0;
                // The ones after it are built on it, and a PC sends a key frame
                // only when it is asked. The first of a row asks, since the
                // source leaves out everything until the key frame comes.
                else if (!_wasDamaged) _source.NeedKeyFrame();
                _wasDamaged = damaged;
            }
            if (got < 0) Failed(got == -ScreenLib.EFileTooBig ? "the pictures are larger than it takes" : "the decoder failed: " + ScreenLib.Why(got));
        }

        /// <summary>Gives the display an HDR signal with the light of the newest
        /// picture, or the usual one. Each picture asks, and only something new
        /// reaches the display. A change between the two takes about 50 ms, and the
        /// display is dark until it has found the new signal. It has no picture and
        /// no drawing then, and whoever draws hears of it from the
        /// record.</summary>
        private ScreenDisplay Signal(ScreenDisplay on, bool bright)
        {
            bright &= on.Hdr;
            if (!bright && !on.Bright) return on;
            int e;
            if (bright)
            {
                ScreenLib.boxdec_light(_decoder, _last.Index, out var light);
                e = ScreenLib.boxdisp_hdr(_display, &light);
            }
            else e = ScreenLib.boxdisp_hdr(_display, null);
            if (e < 0)
            {
                Say("screen: the display did not take " + (bright ? "HDR: " : "the usual signal: ") + ScreenLib.Why(e));
                return bright ? on with { Hdr = false } : on;
            }
            if (bright == on.Bright) return on;
            Say(bright ? "screen: the signal is HDR" : "screen: the signal is the usual one");
            lock (_loan)
            {
                // One that waits for its turn has the colors for the other signal.
                _bright = bright;
                _laid = _laidWaits = false;
                Array.Fill(_stale, new ScreenRect(0, 0, on.CanvasWidth, on.CanvasHeight));
            }
            return on with { Bright = bright };
        }

        /// <summary>Asks the display for the newest picture: as large as it fits,
        /// in the middle. Below 0 when the display does not take it.</summary>
        private int Put(int width, int height)
        {
            var to = Place(width, height);
            int e;
            fixed (ScreenLib.Picture* p = &_last) e = ScreenLib.boxdisp_picture(_display, p, &to);
            if (e < 0) return e;
            _lastFree = false;
            _unsent = _putWaits = true;
            _putAt = Micros();
            // The lens is a part of the picture in its own pixels.
            if (_lensFor != (_last.Width, _last.Height)) Lens();
            return 0;
        }

        public ScreenRect Picture
        {
            get
            {
                long size = Volatile.Read(ref _size);
                if (size == 0 || Display is not { } on) return default;
                var to = Fit((int)(size >> 32), (int)size, on.CanvasWidth, on.CanvasHeight);
                return new ScreenRect(to.X, to.Y, to.Width, to.Height);
            }
        }

        internal static ScreenLib.Rect Fit(int width, int height, int into, int intoHeight)
        {
            if (width <= 0 || height <= 0) return new ScreenLib.Rect { Width = into, Height = intoHeight };
            int w = into, h = (int)Math.Round((double)into * height / width);
            if (h > intoHeight) { h = intoHeight; w = (int)Math.Round((double)intoHeight * width / height); }
            return new ScreenLib.Rect { X = (into - w) / 2, Y = (intoHeight - h) / 2, Width = Math.Max(1, w), Height = Math.Max(1, h) };
        }

        /// <summary>Hands the pictures that the display no longer needs back to
        /// the decoder. The newest is kept, for a display that is turned on
        /// while the stream has nothing new.</summary>
        private void GiveBack()
        {
            for (int i; (i = ScreenLib.boxdisp_freed(_display)) >= 0;)
            {
                if (_hasLast && i == _last.Index) _lastFree = true;
                else if (_decoder != IntPtr.Zero) ScreenLib.boxdec_release(_decoder, i);
            }
        }

        // ----- the numbers -------------------------------------------------

        private void TakeFlips()
        {
            int got;
            while ((got = ScreenLib.boxdisp_next(_display, out var flip)) == 1)
            {
                if (flip.Stamp < 0 || flip.Stamp == _lastStamp) continue;
                if (Flipped != null)
                    for (long s = Math.Max(_lastStamp + 1, flip.Stamp - Stamps + 1); s < flip.Stamp; s++)
                        Flipped(new ScreenTimes(s, _arrived[s % Stamps], _decoded[s % Stamps], 0, 0, 0));
                _lastStamp = flip.Stamp;
                long arrived = _arrived[flip.Stamp % Stamps];
                lock (_counting)
                {
                    _took[_tookCount++ % Stamps] = (int)Math.Clamp(flip.Micros - arrived, 0, int.MaxValue);
                    if (_firstFlip == 0) _firstFlip = flip.Micros;
                    else if (IsGap(flip.Micros - _lastFlip, arrived - _lastArrived, _on.MilliHertz)) _gaps++;
                    _lastFlip = flip.Micros;
                    _lastArrived = arrived;
                }
                Flipped?.Invoke(new ScreenTimes(flip.Stamp, arrived, _decoded[flip.Stamp % Stamps], _sent[flip.Stamp % Stamps], flip.Micros, flip.Refresh));
                if (_began || flip.Stamp < _firstStamp || _source is not { } source) continue;
                _began = true;
                Raise(() => Began?.Invoke(source));
            }
            if (got < 0) throw new IOException("the display's news: " + ScreenLib.Why(got));
        }

        /// <summary>Whether two pictures reached the display further apart than
        /// they should have. A display shows them at whole refreshes, so at
        /// 120 Hz a picture of a stream of 60 a second stays for one to three of
        /// them, and at 60 Hz one of a stream of 50 a second for one or
        /// two.</summary>
        internal static bool IsGap(long shown, long arrived, int milliHertz)
            => shown > Math.Max(1_000_000_000L / milliHertz, arrived) * 7 / 4;

        public (int Width, int Height) PictureSize
        {
            get
            {
                long size = Volatile.Read(ref _size);
                return ((int)(size >> 32), (int)size);
            }
        }

        /// <summary>The numbers since the last call.</summary>
        public ScreenNumbers Numbers()
        {
            int[] took;
            int count, gaps;
            long span;
            lock (_counting)
            {
                count = _tookCount;
                took = _took[..Math.Min(count, Stamps)];
                gaps = _gaps;
                span = _lastFlip - _firstFlip;
                _tookCount = _gaps = 0;
                _firstFlip = _lastFlip = 0;
            }
            if (took.Length == 0) return default;
            Array.Sort(took);
            long size = Volatile.Read(ref _size);
            return new ScreenNumbers(span > 0 ? (count - 1) * 1e6 / span : 0, gaps, took[took.Length / 2], took[^1], (int)(size >> 32), (int)size);
        }

        // ----- the drawing -------------------------------------------------

        /// <summary>Lays a drawing over the picture: 32 bits a pixel, blue
        /// first, the color multiplied by the opacity, of the size that
        /// <paramref name="on"/> names. <paramref name="changed"/> is what is
        /// new since the call before, and <paramref name="shown"/> is around
        /// everything that is not clear. <paramref name="zoom"/> is what the
        /// picture below it shows larger from the same refresh on. It waits
        /// until the display can take the drawing, a refresh or two, so a loop
        /// that draws runs at the display's pace. False when that display is no
        /// longer on. Another one starts with nothing, so the first drawing for
        /// it is new as a whole.</summary>
        public bool Draw(ScreenDisplay on, IntPtr pixels, int stride, ScreenRect changed, ScreenRect shown, ScreenZoom zoom = default)
        {
            lock (_drawing)
            {
                changed = changed.Within(on.CanvasWidth, on.CanvasHeight);
                shown = shown.Within(on.CanvasWidth, on.CanvasHeight);
                for (int tries = 0; tries < 20; tries++)
                {
                    bool done = shown.Empty;
                    lock (_loan)
                    {
                        if (_on != on) break;
                        if (tries == 0)
                        {
                            for (int i = 0; i < _stale.Length; i++) _stale[i] = _stale[i].With(changed);
                            _off = done;
                            if (done) (_laid, _zoomLaid) = (false, zoom);
                        }
                        if (!done && _canvas >= 0 && !_laid)
                        {
                            Copy(pixels, stride, _stale[_canvas]);
                            _stale[_canvas] = default;
                            (_part, _zoomLaid) = (shown, zoom);
                            _laid = done = true;
                        }
                        // The drawing before this one still waits for its turn,
                        // or every canvas is in use.
                        _canvasWanted = !done;
                    }
                    // After the lock, since the other half passes while it is
                    // taken.
                    Wake();
                    if (done) return true;
                    _lent.WaitOne(50);
                }
                lock (_loan) _canvasWanted = false;
                return false;
            }
        }

        private void Copy(IntPtr pixels, int stride, ScreenRect what)
        {
            long bytes = what.Width * 4L;
            for (int y = what.Y; y < what.Y + what.Height; y++)
            {
                byte* from = (byte*)pixels + (long)y * stride + what.X * 4L, into = (byte*)_pixels + (long)y * _stride + what.X * 4L;
                if (_bright) ScreenLib.boxdisp_bright((uint*)into, (uint*)from, what.Width);
                else Buffer.MemoryCopy(from, into, bytes, bytes);
            }
        }

        /// <summary>The screen's half of <see cref="Draw"/>: shows a canvas once
        /// the drawing is in it. While the other half copies, this one passes,
        /// and it is woken at the end of the copy.</summary>
        private void Lay()
        {
            if (!Monitor.TryEnter(_loan)) return;
            try
            {
                if (!_off && !_laid) return;
                if (_laid) ShowPart();
                else ScreenLib.boxdisp_overlay(_display, null, null);
                if (_laid) _canvas = -1;
                _laid = _off = false;
                if (_zoom != _zoomLaid) Enlarge();
                SendWithPicture();
            }
            finally
            {
                Monitor.Exit(_loan);
            }
        }

        /// <summary>Gives a canvas to whoever waits for one. None is given while
        /// a drawing has yet to go out, so that a drawing is never made that
        /// nobody sees.</summary>
        private void Lend()
        {
            if (_laidWaits || !Monitor.TryEnter(_loan)) return;
            try
            {
                if (!_canvasWanted || _canvas >= 0) return;
                int n = ScreenLib.boxdisp_canvas(_display, _on.CanvasWidth, _on.CanvasHeight, out _pixels, out _stride);
                if (n == -ScreenLib.EBusy) return;
                _canvasWanted = false;
                if (n < 0) Say("screen: no memory for a drawing: " + ScreenLib.Why(n));
                else
                {
                    _canvas = n;
                    _lent.Set();
                }
            }
            finally
            {
                Monitor.Exit(_loan);
            }
        }

        private void ShowPart()
        {
            var part = new ScreenLib.Rect { X = _part.X, Y = _part.Y, Width = _part.Width, Height = _part.Height };
            var to = part;
            if (_on.CanvasWidth != _on.Width)
            {
                double by = (double)_on.Width / _on.CanvasWidth, down = (double)_on.Height / _on.CanvasHeight;
                to.X = (int)Math.Round(part.X * by);
                to.Y = (int)Math.Round(part.Y * down);
                to.Width = (int)Math.Round((part.X + part.Width) * by) - to.X;
                to.Height = (int)Math.Round((part.Y + part.Height) * down) - to.Y;
            }
            int e = ScreenLib.boxdisp_overlay(_display, &part, &to);
            if (e < 0) Say("screen: a drawing was refused: " + ScreenLib.Why(e));
        }

        // ----- what is shown larger ----------------------------------------

        private void NoZoom() => (_zoom, _zoomLaid, _lensParts, _lensFor) = (default, default, 0, default);

        /// <summary>The place of the newest picture on a display of this size: as
        /// large as it fits, in the middle, or larger than the display.</summary>
        private ScreenLib.Rect Place(int width, int height)
        {
            if (_zoom.Whole.Empty || _on is not { } on) return Fit((int)_last.Width, (int)_last.Height, width, height);
            var to = ScreenLens.Scaled(_zoom.Whole, (double)on.Width / on.CanvasWidth, (double)on.Height / on.CanvasHeight);
            return new ScreenLib.Rect { X = to.X, Y = to.Y, Width = to.Width, Height = to.Height };
        }

        /// <summary>Asks for what the drawing that goes out now belongs
        /// to.</summary>
        private void Enlarge()
        {
            _zoom = _zoomLaid;
            _lensMost = ScreenLens.MostParts;
            if (_hasLast)
            {
                var to = Place(_on.Width, _on.Height);
                ScreenLib.boxdisp_place(_display, &to);
            }
            Lens();
        }

        /// <summary>Works out the lens for the newest picture. Without one there
        /// is none, and the next picture asks again.</summary>
        private void Lens()
        {
            _lensFor = _hasLast ? (_last.Width, _last.Height) : default;
            _lensParts = 0;
            var from = stackalloc ScreenLib.Rect[ScreenLens.MostParts];
            var to = stackalloc ScreenLib.Rect[ScreenLens.MostParts];
            if (_hasLast && !_zoom.To.Empty && _on is { } on)
                foreach (var part in ScreenLens.Parts(_zoom, Picture, (int)_last.Width, (int)_last.Height, (double)on.Width / on.CanvasWidth, (double)on.Height / on.CanvasHeight,
                    Math.Min(_lensMost, ScreenLib.boxdisp_lenses(_display))))
                {
                    from[_lensParts] = new ScreenLib.Rect { X = part.From.X, Y = part.From.Y, Width = part.From.Width, Height = part.From.Height };
                    to[_lensParts++] = new ScreenLib.Rect { X = part.To.X, Y = part.To.Y, Width = part.To.Width, Height = part.To.Height };
                }
            int e = ScreenLib.boxdisp_lens(_display, from, to, _lensParts);
            if (e < 0) Say("screen: a lens was refused: " + ScreenLib.Why(e));
        }
    }
}
