// CoreCheck --client: the thread of the box's own display
// (model/screen/StreamClient.cs), with the link behind it (LinkPlay.cs) and the
// file it keeps (ScreenSettings.cs).
//
// The PC is a second end of Remote Link in this program. It sends made-up
// pictures and a tone over the loopback address. The display, the controllers,
// the sound card and the rest of the box have stand-ins. The clock the pages go
// by can be set ahead, so that ten minutes pass at once.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using BoxModel;
using Concentus;
using Concentus.Enums;
using Concentus.Structs;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine.Menus;
using PadForge.Engine.RemoteLink;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Engine.RemotePlay.Media;

static partial class ClientCheck
{
    /// <summary>What comes within this time counts as come.</summary>
    const double Soon = 30;

    static readonly ScreenDisplay s_tv = new() { Socket = "HDMI-1", Name = "TV", Width = 1920, Height = 1080, MilliHertz = 60000, CanvasWidth = 1920, CanvasHeight = 1080, Turn = 1 };

    static int s_failed;
    static long s_ahead;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds) => Is(what, holds ? "so" : "not so", "so");

    static bool Until(Func<bool> so, double seconds = Soon)
    {
        var clock = Stopwatch.StartNew();
        while (!so())
        {
            if (clock.Elapsed.TotalSeconds > seconds) return false;
            Thread.Sleep(5);
        }
        return true;
    }

    /// <summary>Waits for something to become as it should be.</summary>
    static void Comes(string what, Func<string> got, string wanted)
    {
        Until(() => got() == wanted);
        Is(what, got(), wanted);
    }

    static void Comes(string what, Func<bool> so) => Is(what, Until(so));

    /// <summary>Looks for a while whether something stays as it is.</summary>
    static void Stays(string what, Func<bool> so) => Is(what, !Until(() => !so(), 0.4));

    // ----- the stand-ins ---------------------------------------------------

    /// <summary>A display. Its thread turns the source as the real one does and
    /// takes each picture at once.</summary>
    sealed class Screen : IScreen
    {
        readonly object _gate = new();
        readonly AutoResetEvent _wake = new(false);
        IScreenSource _source;
        ScreenCodec _without;
        bool _began, _needsKey;
        volatile bool _stop;
        volatile ScreenDisplay _on;
        byte[] _pixels;

        internal volatile bool Runs, Closed, Stalls, IsGone, Throws, Taken;
        /// <summary>The codec whose decoder has failed for good.</summary>
        internal volatile ScreenCodec Broken;
        /// <summary>The last picture's codec.</summary>
        internal volatile ScreenCodec Codec;
        internal volatile int Pictures, Draws;
        internal int Wakes;
        /// <summary>The most microseconds between a picture's time and now, to
        /// either side.</summary>
        internal long Furthest;
        internal ScreenRect Shown;
        internal ScreenZoom Zoom;

        public ScreenDisplay Display => _on;
        public bool IsTaken => Taken;
        public ScreenOffer Offer { get; internal set; } = ScreenOffer.None;
        public ScreenWish Wish { get; set; }
        public ScreenRect Picture => Pictures == 0 || _on is not { } on ? default : Place.Empty ? new(0, 0, on.CanvasWidth, on.CanvasHeight) : Place;
        /// <summary>Where the picture lies when it has bars beside it.</summary>
        internal ScreenRect Place;
        public (int Width, int Height) PictureSize => Pictures == 0 ? default : (1280, 720);
        public event Action Changed;
        public event Action<IScreenSource> Began;

        public void Start()
        {
            Runs = true;
            new Thread(Run) { IsBackground = true, Name = "display" }.Start();
        }

        void Run()
        {
            while (!_stop)
            {
                lock (_gate) Turn();
                _wake.WaitOne((int)Math.Min(Source?.RestMicros / 1000 ?? 500, 500));
            }
        }

        void Turn()
        {
            if (_source is not { } source) return;
            source.Tick();
            if (Broken is not ScreenCodec.None and var broken && broken != _without) source.Without(_without = broken);
            while (!Stalls && source.TryTake(out var unit))
            {
                using var owner = unit.Owner;
                if (unit.Codec == _without) continue;
                if (_needsKey && !unit.IsKeyFrame)
                {
                    source.NeedKeyFrame();
                    continue;
                }
                _needsKey = false;
                Codec = unit.Codec;
                Pictures++;
                Furthest = Math.Max(Furthest, Math.Abs(BoxScreen.Micros() - unit.Arrived));
                if (_on == null || _began) continue;
                _began = true;
                Began?.Invoke(source);
            }
        }

        public void Wake()
        {
            Interlocked.Increment(ref Wakes);
            _wake.Set();
        }

        internal int Listeners => Changed.GetInvocationList().Length;

        public void Show(IScreenSource source)
        {
            lock (_gate) (_source, _without, _began, _needsKey) = (source, ScreenCodec.None, false, true);
            _wake.Set();
        }

        /// <summary>The source that is shown.</summary>
        internal IScreenSource Source { get { lock (_gate) return _source; } }

        internal void Plug(ScreenDisplay on)
        {
            _pixels = on == null ? null : new byte[on.CanvasWidth * on.CanvasHeight * 4];
            Shown = default;
            _on = on;
            Changed?.Invoke();
        }

        /// <summary>The signal turns to HDR or back. The display drops its drawing,
        /// and takes the whole of the next one, whatever is new in that.</summary>
        internal void Signal(bool bright)
        {
            _stale = true;
            Plug(_on with { Bright = bright });
        }
        volatile bool _stale;

        public bool Draw(ScreenDisplay on, IntPtr pixels, int stride, ScreenRect changed, ScreenRect shown, ScreenZoom zoom)
        {
            if (Throws)
            {
                Throws = false;
                throw new InvalidOperationException("a made-up fault");
            }
            Draws++;
            if (on != _on || _pixels is not { } mine) return false;
            if (_stale) changed = new(0, 0, on.CanvasWidth, on.CanvasHeight);
            _stale = false;
            for (int y = changed.Y; y < changed.Y + changed.Height; y++)
                Marshal.Copy(pixels + y * stride + changed.X * 4, mine, (y * on.CanvasWidth + changed.X) * 4, changed.Width * 4);
            if (IsGone) return false;
            (Shown, Zoom) = (shown, zoom);
            return true;
        }

        /// <summary>Whether a page stands on the display just as it looks when
        /// nothing else was there before.</summary>
        internal bool Has(ScreenPage page)
        {
            using var alone = new ScreenPainter(_on.CanvasWidth, _on.CanvasHeight);
            var (_, shown) = alone.Paint(page, 0);
            if (Shown != shown) return false;
            var row = new byte[shown.Width * 4];
            for (int y = shown.Y; y < shown.Y + shown.Height; y++)
            {
                Marshal.Copy(alone.Pixels + y * alone.Stride + shown.X * 4, row, 0, row.Length);
                if (!row.AsSpan().SequenceEqual(_pixels.AsSpan((y * _on.CanvasWidth + shown.X) * 4, row.Length))) return false;
            }
            return true;
        }

        /// <summary>One pixel of the drawing.</summary>
        internal string ColorAt(int x, int y) => BitConverter.ToUInt32(_pixels, (y * _on.CanvasWidth + x) * 4).ToString("X8");

        public ScreenNumbers Numbers() => new(Pictures, 0, 0, 0, 0, 0);

        public void Dispose()
        {
            _stop = true;
            Closed = true;
        }
    }

    sealed class Pads : IScreenPads
    {
        readonly ConcurrentQueue<PadKey> _keys = new();
        int _glance;
        internal volatile bool Held, Closed;
        internal volatile int Settled;
        internal volatile ScreenKeys Typing;
        internal Action Pressed;
        public OskFamily Labels => OskFamily.Xbox;
        internal volatile int There = 2;
        public int Count() => There;
        public void Hold() => Held = true;
        public void LetGo() => Held = false;
        public void Settle() => Settled++;
        public void Type(ScreenKeys keys) => Typing = keys;
        public bool TryTake(out PadKey key)
        {
            key = default;
            return Held && _keys.TryDequeue(out key);
        }
        public PadGlance Glance() => (PadGlance)Interlocked.Exchange(ref _glance, 0);
        public void Dispose() => Closed = true;

        /// <summary>Presses, one after the other, for a screen that has the
        /// controllers.</summary>
        internal void Press(params PadKey[] keys)
        {
            foreach (var key in keys) _keys.Enqueue(key);
            Pressed();
        }

        /// <summary>A press while others have them.</summary>
        internal void Look(PadGlance what) => Interlocked.Exchange(ref _glance, (int)what);
    }

    sealed class Speaker : IScreenSpeaker
    {
        readonly object _gate = new();
        IScreenSound _source;
        ScreenDisplay _display;
        string _output;
        int _most;
        ScreenOutput _has = new("card TV", "TV", 2);
        internal volatile bool Closed;
        internal volatile Action Changed = () => { };

        public void Use(ScreenDisplay display, string output, int channels) { lock (_gate) (_display, _output, _most) = (display, output, channels); }
        public void Play(IScreenSound source) { lock (_gate) _source = source; }
        public void Dispose() => Closed = true;

        public ScreenOutput Output { get { lock (_gate) return _display == null ? null : _has; } }

        internal string Plays { get { lock (_gate) return _source == null ? "nothing" : "on " + _display?.Name; } }

        /// <summary>What the user picked.</summary>
        internal string Picked { get { lock (_gate) return (_output ?? "the display's own") + ", " + _most; } }

        /// <summary>The sound goes to another output.</summary>
        internal void Turn(ScreenOutput to)
        {
            lock (_gate) _has = to;
            Changed();
        }

        /// <summary>The most channels that came.</summary>
        internal int Has { get { lock (_gate) return _source?.Channels ?? 0; } }

        /// <summary>Plays 10 ms, and says how loud each channel is.</summary>
        internal float[] Take(int channels)
        {
            var samples = new float[480 * channels];
            lock (_gate) _source?.Take(samples, channels);
            var most = new float[channels];
            for (int i = 0; i < samples.Length; i++) most[i % channels] = Math.Max(most[i % channels], Math.Abs(samples[i]));
            return most;
        }
        internal float Take() => Take(2).Max();
    }

    /// <summary>One more page, once it has a row.</summary>
    sealed class Shelf : IScreenPart
    {
        internal volatile bool Stands, Open, Closed;
        internal volatile ScreenKeys Keys;
        /// <summary>A code that two devices compare on its page.</summary>
        internal volatile string Code = "";
        public IEnumerable<ScreenRow> Entries(ScreenFacts f) => Stands ? [new("shelf", "A Shelf")] : [];
        void IScreenPart.Open(string entry, ScreenFacts f, long now) => Open = true;
        public ScreenPage Page(ScreenFacts f, long now) => Open ? new("shelf", ScreenGround.Full, "A Shelf") { Keys = Keys?.Look(), PairCode = Code } : null;
        public void Press(PadKey key, ScreenRow picked, ScreenFacts f, long now) => Open = key != PadKey.Back;
        public void Close() => Open = false;
        public void Dispose() => Closed = true;
    }

    /// <summary>A mark in the corner, while it is on.</summary>
    sealed class Corner(Action wake) : IScreenLayer
    {
        volatile bool _on;
        internal volatile bool Closed;
        volatile bool _onBlack;
        public ScreenRect Place { get; private set; }
        public bool OnBlack => _onBlack;
        internal void SetOnBlack(bool on) => _onBlack = on;
        public bool Look(ScreenStage stage, long now)
        {
            var place = _on ? new ScreenRect(8, 8, 40, 20) : default;
            if (place == Place) return false;
            Place = place;
            return true;
        }
        public void Draw(SkiaSharp.SKCanvas canvas) => canvas.DrawColor(SkiaSharp.SKColors.Red);
        public int Rests(long now) => int.MaxValue;
        public void Dispose() => Closed = true;
        internal void Set(bool on)
        {
            _on = on;
            wake();
        }
    }

    /// <summary>A box with its display, and what it said.</summary>
    sealed class Box : IStreamHost, IDisposable
    {
        internal readonly string Folder = Directory.CreateTempSubdirectory("client-check").FullName;
        internal readonly ConcurrentQueue<string> Lines = new();
        internal Screen Screen = new();
        internal readonly Pads Pads = new();
        internal readonly Speaker Speaker = new();
        internal readonly Shelf More = new();
        internal volatile Corner Mark;
        internal readonly StreamClient Client;
        internal volatile (string, string)[] Pcs = [];
        internal volatile string Calls; // the PC that an attempt to connect goes on to
        internal volatile LinkServer Own;
        internal volatile bool Cable, Motion, Browser, Engine = true;
        internal volatile int Opened, Looks;
        internal volatile ScreenDisplay Seen;
        internal volatile ScreenSettings Settings;
        internal volatile Action WakesIt;
        /// <summary>Its sound cards.</summary>
        internal volatile (string Id, string Name)[] Cards = [];
        public IReadOnlyList<(string Id, string Name)> Outputs(IReadOnlyList<(string Socket, string Name)> displays) => Cards;

        internal Box(ScreenKept kept = null, bool desktop = false)
        {
            Keys = new KeyDesk { Pages = new PageKeys(() => Mapped) };
            if (kept != null) File.WriteAllText(FilePath, JsonSerializer.Serialize(kept));
            Client = new StreamClient(this, new ScreenSettings(FilePath, desktop, Lines.Enqueue), Lines.Enqueue);
        }

        internal string FilePath => Path.Combine(Folder, "screen.json");
        internal string FileSays => File.Exists(FilePath) ? File.ReadAllText(FilePath).ReplaceLineEndings("").Replace(" ", "") : "no file";

        public IScreen NewScreen(ScreenWish wish)
        {
            if (Screen.Closed) Screen = new Screen();
            Opened++;
            return Screen;
        }
        public IScreenPads NewPads(Action pressed) { Pads.Pressed = pressed; return Pads; }
        public IScreenSpeaker NewSpeaker(Action changed) { Speaker.Changed = changed; return Speaker; }
        public IReadOnlyList<IScreenPart> NewParts(ScreenSettings settings, Action wake)
        {
            (Settings, WakesIt) = (settings, wake);
            return [More];
        }
        public IReadOnlyList<IScreenLayer> NewLayers(Action wake) => [new MagnifierLayer(wake), Mark = new Corner(wake)];
        public void Sees(ScreenDisplay on) => Seen = on;
        public TouchDesk Touch { get; } = new(() => MenuClock.NowMs);
        public KeyDesk Keys { get; }
        internal volatile MappedKeys Mapped = MappedKeys.None;
        public IReadOnlyList<ScreenCodec> Codecs { get; internal set; } = [ScreenCodec.H264];
        public LinkServer Link => Own;
        public IEnumerable<(string Fingerprint, string Name)> Paired { get { Looks++; return Pcs; } }
        public bool IsConnecting(string fingerprint) => Calls == fingerprint;
        public bool EngineRuns => Engine;
        public bool CableTaken => Cable;
        public bool MotionIsRead => Motion;
        public bool BrowserWatches => Browser;
        public string Address => "http://box.local:8088";

        internal string Shows => ClientCheck.Shows(Client.Page);

        public void Dispose()
        {
            Client.Dispose();
            Directory.Delete(Folder, true);
        }
    }

    static string Shows(ScreenPage p) => p == null ? "no page" : p.Title + (p.Line.Length == 0 ? "" : " / " + p.Line)
        + (p.Rows.Count == 0 ? "" : " (" + string.Join(", ", p.Rows.Select(r => (r.Id == p.Picked ? ">" : "") + r.Text
            + (r.Kind == ScreenRowKind.Switch ? (r.On ? " on" : " off") : r.Value.Length > 0 ? " " + r.Value : "") + (r.Off ? " waits" : ""))) + ")");

    /// <summary>The PC that is watched: what it hears, and what it
    /// sends.</summary>
    sealed class Pc
    {
        const int Rate = RtpOpus.SampleRate;
        static readonly byte[] s_key = [0, 0, 0, 1, 0x67, 1, 2, 3, 0, 0, 0, 1, 0x68, 4, 0, 0, 0, 1, 0x65, .. Enumerable.Repeat((byte)7, 2500)];
        static readonly byte[] s_other = [0, 0, 0, 1, 0x41, .. Enumerable.Repeat((byte)7, 2500)];
        // The same in HEVC. The three parameter sets come first there too.
        static readonly byte[] s_hevcKey = [0, 0, 0, 1, 0x40, 1, 2, 3, 0, 0, 0, 1, 0x42, 1, 4, 0, 0, 0, 1, 0x44, 1, 5, 0, 0, 0, 1, 0x26, 1, .. Enumerable.Repeat((byte)7, 2500)];
        static readonly byte[] s_hevcOther = [0, 0, 0, 1, 0x02, 1, .. Enumerable.Repeat((byte)7, 2500)];

        readonly BlockingCollection<string> _heard = new();
        /// <summary>What the box does on this PC.</summary>
        internal readonly Desktop Desktop = new();
        volatile LinkTalk _talk;
        volatile string _ask;
        volatile bool _hevc;
        internal volatile bool IsLoud, IsStill;
        /// <summary>The channels of its sound, and which of more than two has a
        /// tone.</summary>
        internal volatile int Channels = 2, LoudIn;
        /// <summary>It has an encoder for HEVC, and it stays in a codec whatever
        /// it hears.</summary>
        internal volatile bool HasHevc, IsDeaf;
        /// <summary>The most pictures a second that it gives, or 0 for a PC that
        /// does not say it, as with PadForge up to 7.1.1.</summary>
        internal volatile int MostRate;
        internal long LoudAt;
        internal volatile int KeysWanted;

        internal Pc(LinkServer end) => end.TalkOpened = talk =>
        {
            talk.MessageArrived = json =>
            {
                Desktop.Hears(json);
                if (json.Contains("\"ask\"")) (_talk, _ask) = (talk, json);
                // HEVC stands first in a list that has it.
                if (json.Contains("\"codecs\"") && !IsDeaf) _hevc = HasHevc && json.Contains("\"hevc\"");
                _heard.Add(json);
            };
            talk.Closed = _ => { if (_talk == talk) _talk = null; };
        };

        /// <summary>The next message, with the numbers and the name that are
        /// others each time written as N and BOX.</summary>
        internal string Next()
            => !_heard.TryTake(out string json, TimeSpan.FromSeconds(Soon)) ? "nothing"
                : Regex.Replace(json, "\"slot\":\\d+", "\"slot\":N").Replace(JsonSerializer.Serialize(Environment.MachineName), "\"BOX\"");

        internal bool HeardNothing => _heard.Count == 0;

        internal void Say(string json) => _talk?.Say(json);
        internal void End(string json) => _talk?.End(json);

        /// <summary>Allows it, and sends pictures and sound until the talk is
        /// over.</summary>
        internal void Allow(string more = "")
        {
            var talk = _talk;
            var stream = talk.OpenStream(LinkStreamWish.Read(JsonDocument.Parse(_ask).RootElement).Value.Slot);
            // A real PC hears nothing before it allows that. This one does, so
            // that nobody can send it something unseen.
            stream.Input = Desktop;
            var said = JsonNode.Parse("""{"type":"allowed","pc":"DESK","resume":"r1" """ + more + "}").AsObject();
            stream.MostRate = Math.Max(MostRate, 1);
            said["stream"] = stream.Terms;
            if (MostRate == 0) said["stream"].AsObject().Remove("rate");
            talk.Say(said.ToJsonString(), () => new Thread(() => Send(talk, stream)) { IsBackground = true, Name = "pc" }.Start());
        }

        void Send(LinkTalk talk, LinkStream stream)
        {
            bool wantsKey = true, hevc = _hevc;
            using var sender = new MediaSender(stream, stream.Plan, new RateControl(10_000_000, 10_000_000))
            {
                KeyFrameWanted = () => { Volatile.Write(ref wantsKey, true); KeysWanted++; },
            };
            stream.RtcpArrived = p => sender.OnRtcp(p);
            sender.Start();
            var encoder = OpusCodecFactory.CreateEncoder(Rate, 2, OpusApplication.OPUS_APPLICATION_RESTRICTED_LOWDELAY);
            var tone = new float[960];
            var packet = new byte[4000];
            OpusMSEncoder wide = null;
            var clock = Stopwatch.StartNew();
            for (int n = 0; _talk == talk; n++)
            {
                bool loud = IsLoud;
                for (int i = 0; i < 480; i++) tone[2 * i] = tone[2 * i + 1] = loud ? (float)(0.5 * Math.Sin(2 * Math.PI * 500 * i / Rate)) : 0;
                if (loud && LoudAt == 0) Volatile.Write(ref LoudAt, MediaClock.Now);
                if (Channels is var channels && SoundLayout.Of(channels) is { } layout)
                {
                    if (wide?.NumChannels != channels)
                        wide = OpusMSEncoder.Create(Rate, channels, layout.Streams, layout.Pairs, layout.Mapping, OpusApplication.OPUS_APPLICATION_RESTRICTED_LOWDELAY);
                    var all = new float[480 * channels];
                    for (int i = 0; i < all.Length; i++)
                        if (LoudIn < 0 || i % channels == LoudIn) all[i] = (float)(0.5 * Math.Sin(2 * Math.PI * 500 * (i / channels) / Rate));
                    sender.SendAudio(packet.AsMemory(0, wide.EncodeMultistream(all, 480, packet, packet.Length)), MediaClock.Now, channels: channels);
                }
                else sender.SendAudio(packet.AsMemory(0, encoder.Encode(tone, 480, packet, packet.Length)), MediaClock.Now);
                if (n % 3 == 0 && !IsStill)
                {
                    // Another codec begins with a key frame.
                    bool wanted = _hevc, key = Interlocked.Exchange(ref wantsKey, false) || hevc != wanted;
                    hevc = wanted;
                    sender.SendVideo(hevc ? key ? s_hevcKey : s_hevcOther : key ? s_key : s_other, MediaClock.Now, hevc ? PictureCodec.Hevc : PictureCodec.H264);
                }
                int ahead = (int)((n + 1) * 10 - clock.ElapsedMilliseconds);
                if (ahead > 0) Thread.Sleep(ahead);
            }
        }
    }

    // ----- the cases -------------------------------------------------------

    static string s_pcId;

    internal static async Task<int> Run()
    {
        SetUpCheck.Layouts();
        long Now() => Environment.TickCount64 + Volatile.Read(ref s_ahead);
        typeof(MenuClock).GetProperty("Source", BindingFlags.NonPublic | BindingFlags.Static).SetValue(null, (Func<long>)Now);

        TheFile();
        TheRoom();
        NoDisplayWanted();
        TheKeys();

        PeerIdentity own = PeerIdentity.Generate(), theirs = PeerIdentity.Generate();
        LinkServer Make(PeerIdentity mine, PeerIdentity other)
        {
            var trust = new PeerTrustStore();
            trust.Grant(other.PublicKey, "other", "2026-12-01T00:00:00Z", true, false);
            return new LinkServer(mine, trust, _ => false, new byte[] { 1, 0, 1 });
        }
        s_pcId = theirs.FingerprintHex;
        using var end = Make(own, theirs);
        using var pcs = Make(theirs, own);
        var pc = new Pc(pcs);
        if (!PlayCheck.Start(end) || !PlayCheck.Start(pcs) || !await end.ConnectAsync("127.0.0.1", pcs.Port, Array.Empty<RemotePeerDeviceInfo>()))
        {
            Console.WriteLine("RESULT the two ends of Remote Link did not meet");
            return 1;
        }

        using (var box = new Box())
        {
            box.Client.Start();
            TheFirstPage(box, end);
            TheQuestion(box, pc);
            ThePicture(box, pc);
            TheMenu(box, pc);
            TheSound(box, pc);
            TheDisplayGoes(box, pc);
            TheEnds(box, pc);
            TheFingers(box, pc);
            ThePcsFingers(box, pc);
            ThePcsKeys(box, pc);
            ThePageKeys(box, pc);
            TheDark(box, pc);
            TheWait(box, pc);
            TheOthers(box, pc);
            TheTroubles(box, pc);
            TheFast(box, pc);
            TheBest(box, pc);
            TheOwnPicture(box, pc);
            TheLast(box, pc);
        }
        TheNextStart(end, pc);
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    const string Playing = "{\"name\":\"BOX\",\"viewer\":\"display\",\"controllers\":true,\"view\":{\"quality\":\"balanced\",\"sound\":true,\"display\":\"\",\"pointer\":1" + NotCustom + "},\"type\":\"ask\",\"stream\":{\"width\":1920,\"height\":1080,\"rate\":60,\"soundFrames\":4,\"codecs\":[" + OfH264 + "],\"slot\":N}}";
    const string NotCustom = ",\"custom\":false,\"lines\":0,\"frames\":0,\"kbit\":0,\"codec\":\"\"";
    const string OfH264 = "{\"codec\":\"h264\",\"width\":1920,\"height\":1080,\"rate\":60,\"bits\":50000000}";
    const string OfHevc = "{\"codec\":\"hevc\",\"width\":4096,\"height\":2160,\"rate\":60,\"bits\":80000000}";

    /// <summary>What the PC hears when something about the picture is another
    /// one.</summary>
    static string View(int width, int height, int rate, string codecs) => $"{{\"type\":\"view\",\"stream\":{{\"width\":{width},\"height\":{height},\"rate\":{rate},\"soundFrames\":4,\"codecs\":[{codecs}]}}}}";
    static string At(string codec, int rate) => codec.Replace("\"rate\":60", "\"rate\":" + rate);

    const string Leaves = "{\"type\":\"leave\"}";
    const string FirstPage = "PadForge / Play a paired PC\u2019s games on this display. (>Desk Connected)";
    const string Hold = "Hold both for a second to use the controllers here";

    static void TheFile()
    {
        var lines = new List<string>();
        string folder = Directory.CreateTempSubdirectory("client-check").FullName, path = Path.Combine(folder, "screen.json");
        try
        {
            var settings = new ScreenSettings(path, false, lines.Add);
            Is("no file: the box uses its display", settings.On && settings.Kept == new ScreenKept() && lines.Count == 0);
            Is("and picks the socket and the mode itself", settings.Wish == new ScreenWish());
            Is("where a desktop is installed it does not", !new ScreenSettings(path, true, lines.Add).On);

            settings.Keep(settings.Kept with { });
            Is("nothing changed, so nothing is written", !Until(() => File.Exists(path), 0.2));
            var kept = new ScreenKept { On = true, Socket = "HDMI-2", Width = 1280, Height = 720, MilliHertz = 50000, Left = 1, Top = 2, Right = 3, Bottom = 4, LastPc = "AB",
                Views = new Dictionary<string, ScreenView> { ["AB"] = new() { Quality = "best", Sound = false, Display = "D2", Pointer = 2.5 }, ["CD"] = new() } };
            settings.Keep(kept);
            Comes("a change is written", () => File.Exists(path));
            settings.Write();
            var again = new ScreenSettings(path, true, lines.Add);
            Is("and read again as it was", again.Kept with { Views = null } == kept with { Views = null } && again.Kept.Views.Count == 2);
            Is("with what was picked for each PC", again.Kept.ViewOf("ab") == kept.ViewOf("AB") && again.Kept.ViewOf("CD") == new ScreenView() && again.Kept.ViewOf("EF") == null);
            Is("the user's choice counts where a desktop is installed", again.On);
            Is("the wish for the display", again.Wish == new ScreenWish { Socket = "HDMI-2", Width = 1280, Height = 720, MilliHertz = 50000, Left = 1, Top = 2, Right = 3, Bottom = 4 });
            Is("no second file is left", Directory.GetFiles(folder).Length == 1);

            File.WriteAllText(path, """{"On":false,"More":{"a":1}}""");
            Is("a file of a later version, and a display that is not wanted", !new ScreenSettings(path, false, lines.Add).On && lines.Count == 0);
            foreach (string broken in new[] { "", "{", """{"Width":"wide"}""", "null" })
            {
                File.WriteAllText(path, broken);
                Is("a file that says \"" + broken + "\"", new ScreenSettings(path, false, lines.Add).Kept == new ScreenKept());
            }
            Is("each broken one is told once", lines.Count == 3 && lines.All(l => l.StartsWith("display: screen.json could not be read")));

            lines.Clear();
            var nowhere = new ScreenSettings(Path.Combine(folder, "none", "screen.json"), false, lines.Add);
            nowhere.Keep(nowhere.Kept with { LastPc = "CD" });
            nowhere.Write();
            Is("a folder that is not there: told, and the choice still counts", nowhere.Kept.LastPc == "CD" && lines.Count > 0 && lines[0].StartsWith("display: screen.json could not be written"));
        }
        finally { Directory.Delete(folder, true); }
    }

    /// <summary>What a PC is asked for on displays of different kinds.</summary>
    static void TheRoom()
    {
        string For(int width, int height, int milliHertz)
        {
            var on = s_tv with { Width = width, Height = height, MilliHertz = milliHertz };
            return string.Join(", ", new[] { ScreenCodec.H264, ScreenCodec.Hevc }.Select(codec => FormattableString.Invariant($"{LinkPlay.Room(on, codec)} {LinkPlay.Rate(on, codec, 240):0.###}")).Distinct());
        }
        Is("at 240", For(1920, 1080, 239_980), "(1920, 1080) 59.995, (1920, 1080) 239.98");
        Is("720p at 120", For(1280, 720, 120_000), "(1280, 720) 120");
        Is("1440p at 144", For(2560, 1440, 143_999), "(1920, 1080) 72, (2560, 1440) 143.999");
        Is("1080p at 60 Hz", For(1920, 1080, 60000), "(1920, 1080) 60");
        Is("at 59.94", For(1920, 1080, 59940), "(1920, 1080) 59.94");
        Is("at 50", For(1920, 1080, 50000), "(1920, 1080) 50");
        Is("at 30", For(1920, 1080, 30000), "(1920, 1080) 30");
        Is("at 75", For(1920, 1080, 75025), "(1920, 1080) 75.025");
        Is("a fast one gets each picture twice in H.264 and once in HEVC", For(1920, 1080, 120000), "(1920, 1080) 60, (1920, 1080) 120");
        Is("at 144", For(1920, 1080, 144000), "(1920, 1080) 72, (1920, 1080) 144");
        Is("at 165", For(1920, 1080, 165000), "(1920, 1080) 55, (1920, 1080) 165");
        Is("2160p", For(3840, 2160, 60000), "(1920, 1080) 60, (3840, 2160) 60");
        Is("720p", For(1280, 720, 60000), "(1280, 720) 60");
        Is("a small one", For(800, 480, 60000), "(800, 480) 60");
        Is("120.05 Hz is no more than the 120 that a PC gives", LinkPlay.Rate(s_tv with { MilliHertz = 120_050 }, ScreenCodec.Hevc, 120) == 120.05);
        Is("the PC hears a whole number, and never one too few", LinkPlay.Said([ScreenCodec.Hevc], s_tv with { MilliHertz = 59_940 }, 240, new ScreenView())[0].Rate == 60);
        Is("none yet", LinkPlay.Room(null, ScreenCodec.Hevc) == (1920, 1080) && LinkPlay.Rate(null, ScreenCodec.Hevc, 0) == 60);
    }

    static void NoDisplayWanted()
    {
        using (var box = new Box(new ScreenKept { On = false }))
        {
            box.Client.Start();
            Stays("a display that is not wanted is not opened", () => box.Opened == 0);
            var clock = Stopwatch.StartNew();
            box.Client.Dispose();
            Is("and the box stops at once", clock.ElapsedMilliseconds < 1000);
        }
        using (var box = new Box(desktop: true))
        {
            box.Client.Start();
            Stays("and none that belongs to a desktop", () => box.Opened == 0);
        }
        using var never = new Box();
        never.Client.Dispose();
        Is("a box that never started its display stops all the same", never.Opened == 0);
    }

    static void TheFirstPage(Box box, LinkServer end)
    {
        Comes("the display is opened", () => box.Screen.Runs);
        Stays("without a display nothing is drawn, and no controller is held", () => box.Screen.Draws == 0 && !box.Pads.Held && box.Client.Page == null && box.Speaker.Plays == "nothing");
        Is("no stream has numbers", box.Client.Numbers() == null);
        Is("no display is lit, for whoever asks for the code at the box (AtBox.cs)", !box.Client.Lit);
        box.Pads.Look(PadGlance.Both);
        box.Screen.Plug(null);
        Stays("nor does anybody take a controller for it", () => box.FileSays == "no file");
        box.Pads.Look(PadGlance.Nothing);

        box.Screen.Plug(s_tv);
        Comes("a display comes: the first page", () => box.Shows,
            "PadForge / Remote Link is off, so no PC can be reached. Open PadForge in a browser and turn it on under Extras.");
        Is("the display is lit", box.Client.Lit);
        Comes("nobody else could have the controllers, so the screen has them", () => box.Pads.Held);
        Comes("the page is on the display as it is", () => box.Screen.Has(box.Client.Page));
        Is("with the box's address and its controllers", box.Client.Page.Address + ", " + box.Client.Page.Note, "http://box.local:8088, 2 controllers connected");
        int draws = box.Screen.Draws, settled = box.Pads.Settled, looks = box.Looks;
        var since = System.Diagnostics.Stopwatch.StartNew();
        Stays("a page that stands is not drawn again, and presses on it count", () => box.Screen.Draws == draws && box.Pads.Settled == settled);
        Thread.Sleep(600);
        looks = box.Looks - looks;
        double halves = since.Elapsed.TotalSeconds * 2;
        Is("the box looks around twice a second", looks >= Math.Max(2, halves / 2) && looks <= halves + 1);
        Is("nor is the file written", box.FileSays, "no file");

        box.Engine = false;
        Comes("an engine that is stopped", () => box.Shows, "PadForge / The engine is stopped, so no controller works. Open PadForge in a browser and start it there.");
        box.Engine = true;
        box.Own = end;
        Comes("Remote Link is turned on", () => box.Shows, "PadForge / No paired PCs. Open PadForge in a browser and pair one under Extras. Then you can play its games here.");

        box.Pcs = [("FF", "Attic")];
        Comes("a paired PC that is off", () => box.Shows, "PadForge / Play a paired PC\u2019s games on this display. (>Attic Offline)");
        Is("can have no controllers, so the screen keeps them", box.Pads.Held);
        // PadForge saves a pairing a moment before its connection counts.
        box.Calls = "EE";
        box.Pcs = [("FF", "Attic"), ("EE", "Cellar")];
        Stays("a PC that is just being paired is not offline", () => box.Shows == "PadForge / Play a paired PC\u2019s games on this display. (>Attic Offline)");
        box.Calls = null;
        Comes("one whose attempt is over is", () => box.Shows, "PadForge / Play a paired PC\u2019s games on this display. (>Attic Offline, Cellar Offline)");
        box.Calls = "EE";
        Stays("and it stays while it is called again", () => box.Shows == "PadForge / Play a paired PC\u2019s games on this display. (>Attic Offline, Cellar Offline)");
        box.Calls = null;
        box.Pcs = [(s_pcId.ToLowerInvariant(), "Desk")];
        Comes("one that is there", () => box.Shows, FirstPage);
        Comes("the controllers may play there, so the screen lets them go", () => !box.Pads.Held);
        Comes("and the page says how to get them", () => box.Client.Page.Hints is [{ Text: Hold }]);
        box.Pads.Look(PadGlance.Pressed);
        Stays("a press changes nothing", () => !box.Pads.Held);
        box.Pads.Look(PadGlance.Both);
        Comes("View and Menu do", () => box.Pads.Held);
        Comes("the page says what a press does", () => string.Join(", ", box.Client.Page.Hints.Select(h => h.Button + " " + h.Text)), "South Play, East Give the controllers back");
        box.Pads.Press(PadKey.Back);
        Comes("Back gives them back", () => !box.Pads.Held);
        Stays("for good, and the file knows nothing of it", () => !box.Pads.Held && box.FileSays == "no file");
        box.Pads.Look(PadGlance.Both);
        Comes("and once more", () => box.Pads.Held);

        box.More.Stands = true;
        Comes("another page has a row below the PC", () => box.Shows, "PadForge / Play a paired PC\u2019s games on this display. (>Desk Connected, A Shelf)");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Down, PadKey.Accept);
        Comes("which opens it", () => box.Shows, "A Shelf");
        box.More.Keys = new ScreenKeys("", false, 9, () => { });
        Comes("its keyboard gets the controllers", () => box.Pads.Typing != null && box.Pads.Typing == box.More.Keys);
        box.More.Keys = null;
        Comes("and gives them back", () => box.Pads.Typing == null);
        box.Mark.Set(true);
        Comes("a mark comes over it", () => box.Screen.ColorAt(20, 20), "FFFF0000");
        box.Mark.Set(false);
        Comes("and goes, and the page is as it was", () => box.Screen.Has(box.Client.Page));
        box.Pads.Press(PadKey.Back);
        Comes("Back leads to the first page", () => box.Shows, "PadForge / Play a paired PC\u2019s games on this display. (Desk Connected, >A Shelf)");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Accept);
        box.More.Keys = new ScreenKeys("", false, 9, () => { });
        Until(() => box.Pads.Typing != null);
        box.Screen.Plug(null);
        Comes("the display is unplugged under its keyboard, and nothing is typed any more", () => box.Pads.Typing == null && !box.Pads.Held);
        box.More.Keys = null;
        box.Screen.Plug(s_tv);
        Until(() => box.Client.Page?.Id == "start");
        box.Pads.Look(PadGlance.Both);
        Comes("it comes back with the first page", () => box.Pads.Held && box.Client.Page?.Id == "start");

        // The list of PCs is read twice a second. The page that follows a pairing
        // has the new PC as it is by then.
        Thread.Sleep(600);
        var before = box.Pcs;
        box.More.Code = "482913";
        box.Pads.Press(PadKey.Down, PadKey.Accept);
        Comes("two devices compare a code", () => box.Client.Page is { PairCode: "482913" });
        looks = box.Looks;
        Until(() => box.Looks != looks);
        box.Pcs = [("FF", "Attic"), .. before];
        box.More.Open = false;
        Until(() => box.Client.Page?.Id == "start");
        Is("the first page after that knows the new PC at once", box.Shows, "PadForge / Play a paired PC\u2019s games on this display. (Attic Offline, Desk Connected, >A Shelf)");
        box.More.Code = "";
        box.Pcs = before;
        box.More.Stands = false;
        Comes("and without its row", () => box.Shows, FirstPage);
        Thread.Sleep(600);
    }

    static void TheQuestion(Box box, Pc pc)
    {
        box.Pads.Press(PadKey.Accept);
        Is("a press on the PC asks for its screen", pc.Next(), Playing);
        Comes("the page waits, and says so when it takes long", () => box.Shows, "Connecting (>Cancel)");
        Volatile.Write(ref s_ahead, s_ahead + 5000);
        Comes("after five seconds", () => box.Shows, "No Answer Yet / Desk does not answer. This device keeps trying. (>Cancel)");
        pc.Say("""{"type":"waiting","pc":"DESK","seconds":60}""");
        Comes("the card on the PC waits", () => box.Client.Page?.Title, "Allow It on Desk");
        Is("for a minute", box.Client.Page.Line, "A card on the PC asks whether to show its screen here. It waits 1:00.");
        Is("the screen keeps the controllers", box.Pads.Held);
        Is("nothing sounds yet", box.Speaker.Plays, "nothing");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        Is("Back takes the question away", pc.Next(), Leaves);
        Comes("and the first page is back", () => box.Shows, FirstPage);
        Is("nothing is watched", box.Client.Numbers() == null && box.Screen.Source == null);
        Comes("the file keeps the PC", () => box.FileSays, "{\"LastPc\":\"" + s_pcId.ToLowerInvariant() + "\"}");
        box.Pads.Press(PadKey.Accept);
        Is("a press right after that is not for this page", pc.HeardNothing);
        Thread.Sleep(600);
        Stays("and is not kept for later", () => pc.HeardNothing);

        box.Client.Watch("EE");
        Comes("a PC nobody knows", () => box.Shows, "Connecting (>Cancel)");
        Volatile.Write(ref s_ahead, s_ahead + 5000);
        Comes("has no name", () => box.Shows, "No Answer Yet / The PC does not answer. This device keeps trying. (>Cancel)");
        box.Pcs = [("FF", "Attic"), .. box.Pcs];
        box.Client.Watch("FF");
        Comes("another one that is off", () => box.Shows, "Connecting (>Cancel)");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        Comes("the PC that was asked last is the one to pick", () => box.Shows, "PadForge / Play a paired PC\u2019s games on this display. (>Attic Offline, Desk Connected)");
        box.Pcs = [box.Pcs[1]];
        Comes("while there is such a PC", () => box.Shows, FirstPage);
    }

    /// <summary>Asks for the picture, and it comes.</summary>
    static void Play(Box box, Pc pc, string ask = Playing, string more = "")
    {
        Until(() => box.Client.Page?.Id == "start" && box.Pads.Held);
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Accept);
        Is("the PC is asked", pc.Next(), ask);
        pc.Allow(more);
        Comes("its picture has the display", () => box.Client.Page == null && box.Screen.Shown.Empty && box.Client.Numbers()?.State == LinkWatchState.Watching);
    }

    static void ThePicture(Box box, Pc pc)
    {
        int settled = box.Pads.Settled;
        Play(box, pc, more: ""","displays":[{"id":"\\\\.\\DISPLAY1","width":2560,"height":1440,"main":true},{"id":"\\\\.\\DISPLAY2","width":1920,"height":1080,"main":false},{"id":7,"width":1,"height":1},{"id":"","width":1,"height":1},5]""");
        Comes("the PC gets the controllers", () => !box.Pads.Held);
        Comes("its sound plays on the display", () => box.Speaker.Plays, "on TV");
        Is("what was down at each new page does not count", box.Pads.Settled > settled);
        int pictures = box.Screen.Pictures, draws = box.Screen.Draws;
        Comes("the pictures go on", () => box.Screen.Pictures > pictures + 20);
        Is("and nothing is drawn meanwhile", box.Screen.Draws == draws);
        Is("the display was woken for each of them", box.Screen.Wakes >= box.Screen.Pictures);
        Is($"and knows when it came ({box.Screen.Furthest / 1000.0:0} ms ago at most)", box.Screen.Furthest < 1_000_000);
        Is("the numbers are those of the stream", box.Client.Numbers() is { Link.Pictures: > 20, Screen.PicturesPerSecond: > 20, Why: null });

        pc.Say("""{"type":"held","on":true}""");
        Comes("Windows shows something of its own", () => box.Shows,
            "Waiting for Windows / Desk shows a security prompt or its lock screen, and Windows keeps those private. The picture comes back afterward.");
        Is("over the picture, and the PC keeps the controllers", box.Client.Page.Ground == ScreenGround.Veil && !box.Pads.Held);
        box.Pcs = [(box.Pcs[0].Item1, "Workshop")];
        Comes("the user gives the PC another name", () => box.Client.Page?.Line.StartsWith("Workshop shows a security prompt") == true);
        box.Pcs = [(box.Pcs[0].Item1, "Desk")];
        pc.Say("""{"type":"held","on":false}""");
        Comes("and is done", () => box.Client.Page == null && box.Screen.Shown.Empty);
        pc.Say("""{"type":"held","on":true}""");
        Comes("once more", () => box.Client.Page?.Id, "away");
        pc.Say("""{"type":"allowed","pc":"DESK"}""");
        Comes("a new word that all is well ends it too", () => box.Client.Page == null && box.Screen.Shown.Empty);
        box.Mark.Set(true);
        Comes("a mark stands over the picture", () => box.Screen.Shown == new ScreenRect(8, 8, 40, 20) && box.Screen.ColorAt(20, 20) == "FFFF0000");
        box.Mark.Set(false);
        Comes("and nothing stays of it", () => box.Screen.Shown.Empty);

        // PadForge's Magnifier, as its service shows it (ZoomCheck.cs has its
        // places).
        var magnifier = new PadForge.Services.MagnifierService(_ => { });
        magnifier.Show(new PadForge.Services.MagnifierData { Mode = PadForge.Services.MagnifierMode.FullScreen, Zoom = 4 });
        Comes("the picture is larger, and nothing is drawn for that", () => box.Screen.Zoom.Whole.Width == box.Screen.Display.CanvasWidth * 4 && box.Screen.Shown.Empty);
        magnifier.Show(new PadForge.Services.MagnifierData());
        // Four pixels of ring on each side, and the dark rim it stands in.
        Comes("a lens comes with its ring", () => box.Screen.Zoom is { Whole.Empty: true, To.Width: 400 }
            && box.Screen.Shown.Width == 408 + 2 * ScreenLens.Rim(box.Screen.Zoom, new(0, 0, box.Screen.Display.CanvasWidth, box.Screen.Display.CanvasHeight)));
        pc.Say("""{"type":"held","on":true}""");
        Comes("a page over the picture takes it away", () => box.Client.Page?.Id == "away" && box.Screen.Zoom == default);
        pc.Say("""{"type":"held","on":false}""");
        Comes("it is back after that", () => box.Client.Page == null && box.Screen.Zoom.To.Width == 400);
        magnifier.Hide();
        Comes("and gone when it is turned off", () => box.Screen.Zoom == default && box.Screen.Shown.Empty);
    }

    static void TheMenu(Box box, Pc pc)
    {
        box.Pads.Look(PadGlance.Both);
        Comes("View and Menu open the menu", () => box.Shows,
            "Desk / Playing (>Keep Playing, Quality Balanced, Display Primary Display, Sound on, Pointer Size 1.0\xD7, Stop)");
        Comes("the screen has the controllers", () => box.Pads.Held);
        Comes("the menu is on the display as it is", () => box.Screen.Has(box.Client.Page));
        int pictures = box.Screen.Pictures;
        Comes("the pictures go on beside it", () => box.Screen.Pictures > pictures + 5);

        box.Pads.Press(PadKey.Down, PadKey.Right);
        Is("the best picture", pc.Next(), """{"type":"view","view":{"quality":"best"}}""");
        box.Pads.Press(PadKey.Down, PadKey.Right, PadKey.Right, PadKey.Right, PadKey.Right);
        Is("the first display by its name", pc.Next(), """{"type":"view","view":{"display":"\\\\.\\DISPLAY1"}}""");
        Is("the second", pc.Next(), """{"type":"view","view":{"display":"\\\\.\\DISPLAY2"}}""");
        Comes("the menu shows both picks", () => box.Shows,
            "Desk / Playing (Keep Playing, Quality Best Picture, >Display Display 2 (1920 x 1080), Sound on, Pointer Size 1.0\xD7, Stop)");
        Is("and what else the PC named is no display", pc.HeardNothing);
        box.Pads.Press(PadKey.Down, PadKey.Accept);
        Is("no sound", pc.Next(), """{"type":"view","view":{"sound":false}}""");
        Comes("the sound card is let go", () => box.Speaker.Plays, "nothing");
        pc.Say("""{"type":"allowed","view":{"quality":"best","sound":false,"display":"","pointer":2}}""");
        Is("a pick the PC does not have is said again", pc.Next(), """{"type":"view","view":{"display":"\\\\.\\DISPLAY2"}}""");
        Comes("and what else it has counts", () => box.Shows,
            "Desk / Playing (Keep Playing, Quality Best Picture, Display Display 2 (1920 x 1080), >Sound off, Pointer Size 2.0\xD7, Stop)");
        Comes("the file keeps them for this PC", () => box.FileSays, "{\"LastPc\":\"" + s_pcId.ToLowerInvariant() + "\",\"Views\":{\"" + s_pcId.ToLowerInvariant()
            + "\":{\"Quality\":\"best\",\"Sound\":false,\"Display\":\"\\\\\\\\.\\\\DISPLAY2\",\"Pointer\":2}}}");
        box.Pads.Press(PadKey.Back);
        Comes("Back closes it", () => box.Client.Page == null && box.Screen.Shown.Empty && !box.Pads.Held);

        // The PC's displays change while its picture is shown: it says so in a
        // word of its own, and the pick stays.
        box.Pads.Look(PadGlance.Both);
        Comes("and it opens again", () => box.Pads.Held && box.Client.Page?.Id == "menu");
        const string Rest = "Sound off, Pointer Size 2.0\xD7, Stop)";
        pc.Say("""{"type":"displays","displays":[{"id":"\\\\.\\DISPLAY1","width":2560,"height":1440,"main":true,"rate":60},{"id":"\\\\.\\DISPLAY2","width":3840,"height":2160,"main":false,"rate":60}]}""");
        Comes("a display with another size", () => box.Shows, "Desk / Playing (>Keep Playing, Quality Best Picture, Display Display 2 (3840 x 2160), " + Rest);
        pc.Say("""{"type":"displays"}""");
        Comes("a PC that has none left to pick from", () => box.Shows, "Desk / Playing (>Keep Playing, Quality Best Picture, " + Rest);
        Is("and the PC hears nothing of it", pc.HeardNothing);
        pc.Say("""{"type":"displays","displays":[{"id":"\\\\.\\DISPLAY2","width":1920,"height":1080,"main":true},{"id":"\\\\.\\DISPLAY3","width":1280,"height":720}]}""");
        Comes("and two again", () => box.Shows, "Desk / Playing (>Keep Playing, Quality Best Picture, Display Display 2 (1920 x 1080), " + Rest);
        box.Pads.Press(PadKey.Down, PadKey.Down, PadKey.Down, PadKey.Down, PadKey.Down, PadKey.Accept);
        Is("Stop leaves", pc.Next(), Leaves);
        Comes("the first page is back, and the screen has the controllers", () => box.Shows == FirstPage && box.Pads.Held);
        Is("the display and the sound card have nothing of it", box.Screen.Source == null && box.Speaker.Plays == "nothing" && box.Client.Numbers() == null);
        Is("nor does anything wait for the display's news any more", box.Screen.Listeners == 1);
    }

    static void TheSound(Box box, Pc pc)
    {
        Play(box, pc, Playing.Replace("balanced", "best").Replace("\"display\":\"\"", "\"display\":\"\\\\\\\\.\\\\DISPLAY2\"").Replace("true,\"display", "false,\"display").Replace("\"pointer\":1", "\"pointer\":2"),
            ""","view":{"quality":"balanced","sound":true,"display":"","pointer":1}""");
        Comes("what the PC keeps for this box counts more than what was picked here", () => box.Speaker.Plays, "on TV");

        // The sound card asks for 10 ms at a time. The result is how long the
        // PC's tone took to get there, or -1 when it did not.
        double Tone()
        {
            var clock = Stopwatch.StartNew();
            for (int n = 1; n <= 100; n++) Play10(clock, n);
            pc.LoudAt = 0;
            pc.IsLoud = true;
            double took = -1;
            for (int n = 101; n <= 200 && took < 0; n++)
                if (Play10(clock, n) > 0.2) took = (MediaClock.Now - Volatile.Read(ref pc.LoudAt)) / (double)MediaClock.Millisecond;
            pc.IsLoud = false;
            return took;
        }
        float Play10(Stopwatch clock, int n)
        {
            while (clock.ElapsedMilliseconds < n * 10) Thread.Sleep(1);
            return box.Speaker.Take();
        }
        // A computer that is busy can be late with a tone, so the quickest of
        // three counts.
        double Quickest(int pause = 0)
        {
            double least = -1;
            for (int n = 0; n < 3 && least is not (>= 0 and < 100); n++)
            {
                Thread.Sleep(pause);
                double took = Tone();
                if (took >= 0 && (least < 0 || took < least)) least = took;
            }
            return least;
        }
        double first = Quickest();
        Is($"the PC's tone is heard ({first:0} ms later)", first is >= 0 and < 100);
        // The card closes in each pause.
        double later = Quickest(2500);
        Is($"and as soon from a card that was opened anew ({later:0} ms)", later is >= 0 and < 100);
    }

    static void TheDisplayGoes(Box box, Pc pc)
    {
        box.Screen.Plug(null);
        Comes("the display is unplugged: no sound and no page", () => box.Speaker.Plays == "nothing" && box.Client.Page == null && !box.Pads.Held);
        Comes("and none is lit", () => !box.Client.Lit);
        int pictures = box.Screen.Pictures;
        Comes("the PC goes on for a while", () => box.Screen.Pictures > pictures + 10);
        box.Screen.Plug(s_tv with { Name = "Small", Width = 1280, Height = 720, CanvasWidth = 1280, CanvasHeight = 720, Turn = 2 });
        Comes("another one comes: the picture is there again", () => box.Speaker.Plays, "on Small");
        Is("a display with a picture is lit", box.Client.Lit);
        Is("and the PC hears of its size", pc.Next(), View(1280, 720, 60, OfH264));
        Is("without another question", box.Client.Page == null && pc.HeardNothing);

        box.Pads.Look(PadGlance.Both);
        Comes("with the menu open", () => box.Client.Page?.Id == "menu" && box.Pads.Held);
        box.Screen.Plug(null);
        Comes("the page goes with the display", () => box.Speaker.Plays == "nothing" && box.Client.Page == null);
        var slower = s_tv with { Name = "Small", Width = 1280, Height = 720, MilliHertz = 50_000, CanvasWidth = 1280, CanvasHeight = 720, Turn = 3 };
        box.Screen.Plug(slower);
        Comes("it goes and comes", () => box.Speaker.Plays, "on Small");
        Is("the PC hears of its slower rate", pc.Next(), View(1280, 720, 50, At(OfH264, 50)));
        Is("the menu is closed, and the PC has the controllers", box.Client.Page == null && !box.Pads.Held);

        box.Screen.Plug(null);
        Comes("it goes once more", () => box.Speaker.Plays == "nothing");
        box.Screen.Plug(slower);
        Comes("and comes as it was", () => box.Speaker.Plays, "on Small");
        Thread.Sleep(1200);
        Is("which is no news to the PC", pc.HeardNothing);

        box.Screen.Plug(null);
        Until(() => box.Speaker.Plays == "nothing");
        Thread.Sleep(1200);
        Is("that nobody sees a picture is no size", pc.HeardNothing);
        Volatile.Write(ref s_ahead, s_ahead + 58_000);
        Stays("after most of a minute it still goes on", () => box.Client.Numbers() != null);
        Volatile.Write(ref s_ahead, s_ahead + 2_000);
        Is("after a minute it is over", pc.Next(), Leaves);
        Comes("for the display too", () => box.Screen.Source == null && box.Client.Numbers() == null);
        Volatile.Write(ref s_ahead, s_ahead + 100_000);
        box.Client.Watch(s_pcId.ToLowerInvariant());
        Is("a picture that is asked for without a display", pc.Next(), Playing);
        Stays("gets its minute too", () => box.Client.Numbers() != null);
        Volatile.Write(ref s_ahead, s_ahead + 60_000);
        Is("and no more", pc.Next(), Leaves);
        box.Screen.Plug(s_tv);
        Comes("a display that comes then shows the first page", () => box.Shows, FirstPage);
        Stays("and leaves the controllers to the PC, where somebody may play", () => !box.Pads.Held);
        box.Pads.Look(PadGlance.Both);
        Comes("until View and Menu are held", () => box.Pads.Held);
    }

    /// <summary>What the PC has to hear once it kept a view for this
    /// box.</summary>
    static void TheEnds(Box box, Pc pc)
    {
        Play(box, pc);
        box.Pads.Look(PadGlance.Both);
        Until(() => box.Client.Page?.Id == "menu" && box.Pads.Held);
        box.Pads.Press(PadKey.Down, PadKey.Left);
        Is("a pick", pc.Next(), """{"type":"view","view":{"quality":"fastest"}}""");
        pc.End("""{"type":"ended","why":"stopped","seconds":0}""");
        Comes("the PC stops: its last picture stays behind the page", () => box.Shows, "Stopped on the PC / PadForge on Desk ended the picture here. (>Play Again, Back)");
        Is("over the picture", box.Client.Page.Ground == ScreenGround.Veil && box.Screen.Source != null);
        Is("with the reason in the log", box.Lines.Last(), "display: Ended, stopped");
        Comes("it is silent, and the screen has the controllers", () => box.Speaker.Plays == "nothing" && box.Pads.Held);
        box.Pads.Press(PadKey.Accept);
        Stays("a press that was meant for the picture does not count", () => pc.HeardNothing);
        Thread.Sleep(200);
        box.Pads.Press(PadKey.Accept);
        Is("another one asks again, and names the pick", pc.Next(), Playing.Replace("balanced", "fastest"));
        Is("with nothing behind the page", box.Client.Page.Ground == ScreenGround.Full);
        pc.Say("""{"type":"waiting","pc":"DESK","seconds":60,"view":{"quality":"balanced","sound":true,"display":"","pointer":1}}""");
        Until(() => box.Client.Page?.Title == "Allow It on Desk");
        Stays("somebody has picked anew at the PC, and that counts", () => pc.HeardNothing);
        pc.End("""{"type":"ended","why":"tooSoon","seconds":30}""");
        Comes("too soon", () => box.Client.Page?.Id, "over tooSoon");
        Is("with the time that is left", box.Shows, "Not Yet / Desk takes no new request from this device yet. (>Ask Again in 0:30 waits, Back)");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Accept);
        Stays("which no press shortens", () => pc.HeardNothing);
        Volatile.Write(ref s_ahead, s_ahead + 30_000);
        Comes("when it is over", () => box.Shows, "Not Yet / Desk takes no new request from this device yet. (>Ask Again, Back)");
        box.Pads.Press(PadKey.Accept);
        Is("the PC is asked again", pc.Next(), Playing);
        pc.End("""{"type":"ended","why":"a new\nreason","seconds":0}""");
        Comes("a reason this version does not know", () => box.Shows, "No Picture / Desk could not send the picture. If it has an N edition of Windows, install the Media Feature Pack there. (>Try Again, Back)");
        Is("is told as one line", box.Lines.Last(), "display: Ended, for a reason that is no word");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Accept);
        Is("and the PC can be asked again", pc.Next(), Playing);
        pc.Say("""{"type":"waiting","pc":"DESK","seconds":60}""");
        Until(() => box.Client.Page?.Title == "Allow It on Desk");
        pc.End("""{"type":"ended","why":"refused","seconds":0}""");
        Comes("a no", () => box.Shows, "Not Allowed / The answer on Desk was Don\x2019t Allow. (>Ask Again, Back)");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        Comes("Back leads to the first page", () => box.Shows, FirstPage);
        Is("and says nothing to the PC", pc.HeardNothing && box.Screen.Source == null);

        // The PC still sends, and nobody here can show it.
        Play(box, pc);
        box.Screen.Broken = ScreenCodec.H264;
        Comes("the board's decoder fails for good", () => box.Shows, "No Picture / The video decoder of this device failed again and again. Restarting the device can help. (>Try Again, Back)");
        Is("the PC hears that nobody watches any more", pc.Next(), Leaves);
        Is("the log has the reason", box.Lines.Last(), "display: Ended, noDecoder");
        Is("nothing more is asked of the PC", box.Screen.Source?.RestMicros == long.MaxValue && box.Client.Shown.Pc == null);
        Comes("it is silent, and the screen has the controllers", () => box.Speaker.Plays == "nothing" && box.Pads.Held);
        box.Screen.Broken = ScreenCodec.None;
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        Comes("Back leads to the first page from there too", () => box.Shows, FirstPage);

        // A board that decodes HEVC alone, as a Raspberry Pi 5 is.
        box.Codecs = [ScreenCodec.Hevc];
        string hevc = Playing.Replace(OfH264, OfHevc);
        Until(() => box.Pads.Held);
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Accept);
        Is("a board with HEVC alone asks for that", pc.Next(), hevc);
        pc.Allow();
        Comes("a PC that sends H.264 all the same", () => box.Shows, "Desk Needs a Newer PadForge / Desk has an older PadForge, which cannot show its screen. Update it there. (>Try Again, Back)");
        Is("hears that nobody watches", pc.Next(), Leaves);
        Is("and the log has it", box.Lines.Last(), "display: Ended, oldPadForge");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Accept);
        Is("it can be asked again", pc.Next(), hevc);
        pc.End("""{"type":"ended","why":"failed","seconds":0}""");
        Comes("a PC that cannot encode HEVC", () => box.Shows, "No Picture / This device takes only HEVC video, and Desk could not encode it. Older graphics cards cannot. On an N edition of Windows, install the Media Feature Pack. (>Try Again, Back)");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        Comes("and Back", () => box.Shows, FirstPage);

        // One with both, whose decoder for HEVC fails.
        box.Codecs = [ScreenCodec.Hevc, ScreenCodec.H264];
        string both = Playing.Replace(OfH264, OfHevc + "," + OfH264);
        Play(box, pc, both);
        Is("a PC without an encoder for HEVC sends H.264", box.Screen.Codec == ScreenCodec.H264);
        pc.End("""{"type":"ended","why":"stopped","seconds":0}""");
        Until(() => box.Client.Page?.Id == "over stopped");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        pc.HasHevc = true;
        Play(box, pc, both);
        Is("and one with it HEVC", box.Screen.Codec == ScreenCodec.Hevc);
        box.Screen.Broken = ScreenCodec.Hevc;
        Is("the PC hears that H.264 is left", pc.Next(), View(1920, 1080, 60, OfH264));
        int pictures = box.Screen.Pictures;
        Comes("and its pictures go on in that", () => box.Screen.Pictures > pictures + 20 && box.Screen.Codec == ScreenCodec.H264);
        Is("with nothing over them", box.Client.Page == null && pc.HeardNothing);
        box.Screen.Broken = ScreenCodec.None;
        pc.End("""{"type":"ended","why":"stopped","seconds":0}""");
        Until(() => box.Client.Page?.Id == "over stopped");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);

        // A PC that goes on in HEVC when H.264 alone is left.
        Play(box, pc, both);
        pc.IsDeaf = true;
        box.Screen.Broken = ScreenCodec.Hevc;
        Is("a PC hears it and does not mind", pc.Next(), View(1920, 1080, 60, OfH264));
        int before = pc.KeysWanted;
        Stays("what was on its way is left out", () => box.Client.Page == null);
        Is("and no key frame is asked for", pc.KeysWanted == before);
        Is("after five seconds it is over", Until(() => box.Shows == "Desk Needs a Newer PadForge / Desk has an older PadForge, which cannot show its screen. Update it there. (>Try Again, Back)", 8));
        Is("and the PC hears that", pc.Next(), Leaves);
        (pc.IsDeaf, pc.HasHevc) = (false, false);
        box.Screen.Broken = ScreenCodec.None;
        box.Codecs = [ScreenCodec.H264];
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        Comes("and Back once more", () => box.Shows, FirstPage);
    }

    /// <summary>The PC ends the picture, and the user goes back to the first
    /// page.</summary>
    static void Ended(Box box, Pc pc)
    {
        pc.End("""{"type":"ended","why":"stopped","seconds":0}""");
        Comes("the PC ends it", () => box.Client.Page?.Id, "over stopped");
        // Since a browser began to watch, in a part above, they are the
        // PC's after a picture.
        if (!box.Pads.Held) box.Pads.Look(PadGlance.Both);
        Until(() => box.Pads.Held);
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        Comes("and the first page is back", () => box.Shows, FirstPage);
    }

    /// <summary>A display with HDR, and outputs with more than two
    /// channels.</summary>
    static void TheBest(Box box, Pc pc)
    {
        Ended(box, pc);
        box.Codecs = [ScreenCodec.Hevc, ScreenCodec.H264];
        pc.HasHevc = true;
        const string both = OfHevc + "," + OfH264;
        string bright = both.Replace("80000000", "80000000,\"hdr\":true");
        var tv = s_tv with { Hdr = true, Turn = 30 };
        box.Screen.Plug(tv);
        Play(box, pc, Playing.Replace(OfH264, bright));
        box.Pads.Look(PadGlance.Both);
        Until(() => box.Client.Page?.Id == "menu" && box.Pads.Held && box.Screen.Has(box.Client.Page));
        int draws = box.Screen.Draws;
        box.Screen.Signal(true);
        Comes("the signal turns to HDR, and the whole menu is drawn again", () => box.Screen.Draws > draws && box.Screen.Has(box.Client.Page));
        Is("the rest of the box has no other display", ReferenceEquals(box.Seen, tv) && box.Pads.Held && box.Client.Page.Id == "menu");
        Stays("nor has the PC", () => pc.HeardNothing);
        string usual = box.Client.Page.Line;
        box.Pads.Press(PadKey.Down, PadKey.Right, PadKey.Right);
        Is("Custom", pc.Next() + pc.Next(), """{"type":"view","view":{"quality":"best"}}{"type":"view","view":{"custom":true}}""");
        Comes("says that HDR comes", () => box.Client.Page?.Line is { } line && line.Contains(" fps, HEVC HDR, "));
        pc.Say("""{"type":"allowed","view":{"quality":"best","sound":true,"display":"","pointer":1""" + NotCustom.Replace("false", "true") + "}}");
        pc.Say("""{"type":"allowed","view":{"quality":"balanced","sound":true,"display":"","pointer":1""" + NotCustom + "}}");
        Comes("until the PC takes it back", () => box.Client.Page?.Line, usual);
        box.Pads.Press(PadKey.Back);
        Comes("the menu goes", () => box.Client.Page == null && box.Screen.Shown.Empty);
        box.Client.UseHdr(false);
        Is("the user wants none, and the PC hears it", pc.Next(), View(1920, 1080, 60, both));
        Comes("the file keeps that", () => box.FileSays.Contains("\"Hdr\":false") && !box.Client.UsesHdr);
        box.Client.UseHdr(true);
        Is("and wants it again", pc.Next(), View(1920, 1080, 60, bright));
        Comes("as at first", () => !box.FileSays.Contains("Hdr") && box.Client.UsesHdr);

        string Asks(int channels) => View(1920, 1080, 60, bright).Replace("\"soundFrames\":4,", "\"soundFrames\":4,\"channels\":" + channels + ",");
        box.Speaker.Turn(new ScreenOutput("card TV", "TV", 8));
        Is("a receiver for 7.1", pc.Next(), Asks(8));
        box.Client.UseSound(null, 6);
        Is("gets 5.1 when the user picks that", pc.Next(), Asks(6));
        Comes("and the sound card knows it", () => box.Speaker.Picked, "the display's own, 6");
        box.Client.UseSound("usb", 0);
        Is("another output with all that it has", pc.Next(), Asks(8));
        Comes("is the sound card's too", () => box.Speaker.Picked, "usb, 0");
        Comes("the file keeps it", () => box.FileSays.Contains("\"Output\":\"usb\"") && !box.FileSays.Contains("Channels"));

        // Which channels of the card have a tone that the PC has in one.
        float[] Most(int of, int channels)
        {
            pc.LoudIn = of;
            var most = new float[channels];
            var clock = Stopwatch.StartNew();
            for (int n = 1; n <= 60; n++)
            {
                while (clock.ElapsedMilliseconds < n * 10) Thread.Sleep(1);
                var now = box.Speaker.Take(channels);
                for (int c = 0; n > 30 && c < channels; c++) most[c] = Math.Max(most[c], now[c]);
            }
            return most;
        }
        string Loud(int of, int channels) => string.Join(' ', Most(of, channels).Select((m, c) => (m, c)).Where(x => x.m > 0.1).Select(x => x.c));
        foreach (int channels in new[] { 6, 8 })
        {
            pc.Channels = channels;
            Comes($"{channels} channels come", () => { box.Speaker.Take(2); return box.Speaker.Has == channels; });
            Is("each at its own place", string.Join(", ", Enumerable.Range(0, channels).Select(c => Loud(c, channels))), string.Join(", ", Enumerable.Range(0, channels)));
        }
        Is("on two channels the center is in both, and the sides in their own", Loud(2, 2) + ", " + Loud(4, 2) + ", " + Loud(7, 2), "0 1, 0, 1");
        Is("where all eight at once stay within full scale", Most(-1, 2).All(m => m is > 0.9f and <= 1.0001f));
        pc.Channels = 2;
        pc.IsLoud = true;
        Is("stereo stays in front", Loud(0, 8), "0 1");
        pc.IsLoud = false;
        box.Client.UseSound(null, 0);
        box.Speaker.Turn(new ScreenOutput("card TV", "TV", 2));
        Is("an output with two is nothing to say", pc.Next(), View(1920, 1080, 60, bright));
        Ended(box, pc);
        pc.HasHevc = false;
        box.Codecs = [ScreenCodec.H264];
        box.Screen.Plug(s_tv);
        Play(box, pc);
    }

    /// <summary>A display of 144 Hz, and PCs that give more or fewer
    /// pictures.</summary>
    static void TheFast(Box box, Pc pc)
    {
        void Over() => Ended(box, pc);
        Over();
        box.Codecs = [ScreenCodec.Hevc, ScreenCodec.H264];
        box.Screen.Plug(s_tv with { Name = "Fast", Width = 2560, Height = 1440, MilliHertz = 144_000, Turn = 20 });
        string ask = Playing.Replace("\"width\":1920,\"height\":1080,\"rate\":60,\"soundFrames\":4,\"codecs\":[" + OfH264, "\"width\":2560,\"height\":1440,\"rate\":144,\"soundFrames\":4,\"codecs\":[" + At(OfHevc, 144) + "," + At(OfH264, 72));
        pc.HasHevc = true;
        Play(box, pc, ask);
        Is("a PC that says nothing of its rate gives 120, so each picture gets two refreshes", pc.Next(), View(2560, 1440, 72, At(OfHevc, 72) + "," + At(OfH264, 72)));
        Over();
        pc.MostRate = 240;
        Play(box, pc, ask);
        Thread.Sleep(1200);
        Is("one that gives 240 hears nothing more", pc.HeardNothing);
        int wanted = pc.KeysWanted;
        box.Screen.Stalls = true;
        Thread.Sleep(2700);
        box.Screen.Stalls = false;
        Stays("a fast display catches up with 90 pictures that come in one go", () => pc.KeysWanted == wanted);
        Over();
        pc.HasHevc = false;
        Play(box, pc, ask);
        Is("one that sends H.264 hears what this board decodes in that", pc.Next(), View(1920, 1080, 72, At(OfHevc, 144) + "," + At(OfH264, 72)));
        Thread.Sleep(1200);
        Is("once", pc.HeardNothing);
        Over();

        // Custom with the picture of a wide display. Its second one is smaller.
        pc.HasHevc = true;
        Play(box, pc, ask, ""","displays":[{"id":"S","width":1280,"height":720,"rate":60},{"id":"W","width":3440,"height":1440,"main":true,"rate":100}]""");
        box.Pads.Look(PadGlance.Both);
        Until(() => box.Client.Page?.Id == "menu" && box.Pads.Held);
        box.Pads.Press(PadKey.Down, PadKey.Right, PadKey.Right);
        Is("Custom on a fast display", pc.Next() + pc.Next(), """{"type":"view","view":{"quality":"best"}}{"type":"view","view":{"custom":true}}""");
        box.Pads.Press([PadKey.Down, .. Enumerable.Repeat(PadKey.Right, 15)]);
        Is("the sizes end at that of the PC's main display", pc.Next(), """{"type":"view","view":{"lines":1440}}""");
        Is("and this board makes 121 of its pictures a second, so each gets two refreshes", pc.Next(), View(4096, 1440, 72, At(OfHevc, 72) + "," + At(OfH264, 72)));
        box.Pads.Press([PadKey.Down, .. Enumerable.Repeat(PadKey.Right, 18)]);
        Is("pictures a second end at what that display shows", pc.Next(), """{"type":"view","view":{"frames":100}}""");
        Is("with each codec's own", pc.Next(), View(4096, 1440, 100, At(OfHevc, 100) + "," + At(OfH264, 76)));
        box.Pads.Press(PadKey.Down, PadKey.Down, PadKey.Right, PadKey.Right);
        Is("H.264", pc.Next(), """{"type":"view","view":{"codec":"h264"}}""");
        Is("is the only one asked for then", pc.Next(), View(4096, 1440, 100, At(OfH264, 76)));
        Is("and its pictures are smaller", pc.Next(), View(1920, 1080, 76, At(OfH264, 76)));
        pc.Say("""{"type":"allowed","view":{"quality":"best","sound":true,"display":"","pointer":1,"custom":true,"lines":1440,"frames":100,"kbit":0,"codec":"h264"}}""");
        pc.Say("""{"type":"allowed","view":{"quality":"balanced","sound":true,"display":"","pointer":1""" + NotCustom + "}}");
        Is("the PC takes all of it back", pc.Next(), View(1920, 1080, 72, At(OfHevc, 144) + "," + At(OfH264, 72)));
        Is("and HEVC comes again", pc.Next(), View(2560, 1440, 144, At(OfHevc, 144) + "," + At(OfH264, 72)));
        Over();
        pc.HasHevc = false;
        pc.MostRate = 0;
        box.Codecs = [ScreenCodec.H264];
        box.Screen.Plug(s_tv);
        Play(box, pc);
    }

    /// <summary>A picture that somebody sets up by hand, on a PC that knows that
    /// and on an older one.</summary>
    static void TheOwnPicture(Box box, Pc pc)
    {
        void Menu()
        {
            box.Pads.Look(PadGlance.Both);
            Until(() => box.Client.Page?.Id == "menu" && box.Pads.Held);
        }
        string Kept() => box.FileSays.Split("\"Quality\":\"").Last();
        Menu();
        box.Pads.Press(PadKey.Down, PadKey.Right, PadKey.Right);
        Is("the best quality", pc.Next(), """{"type":"view","view":{"quality":"best"}}""");
        Is("Custom is that with a mark", pc.Next(), """{"type":"view","view":{"custom":true}}""");
        Comes("it has rows of its own", () => box.Shows.Split('(', 2)[1],
            ">Quality Custom, Resolution Automatic, Frames per Second Automatic, Bitrate (Mbit/s) Automatic, Sound on, Pointer Size 1.0\xD7, Stop)".Insert(0, "Keep Playing, "));
        Comes("and says what comes", () => box.Client.Page?.Line is { } line && line.StartsWith("Now: 1280 x 720, ") && line.Contains(" fps, H.264, ") && line.EndsWith(" Mbit/s"));
        box.Pads.Press(PadKey.Down, PadKey.Right, PadKey.Right, PadKey.Right);
        Is("only the last step through a list is said", pc.Next(), """{"type":"view","view":{"lines":480}}""");
        Is("and the request goes along", pc.Next(), View(1920, 480, 60, OfH264));
        box.Pads.Press(PadKey.Down, PadKey.Right);
        Is("pictures a second", pc.Next(), """{"type":"view","view":{"frames":10}}""");
        Is("with theirs", pc.Next(), View(1920, 480, 10, At(OfH264, 10)));
        box.Pads.Press(PadKey.Down, PadKey.Right, PadKey.Right);
        Is("bits are the PC's alone", pc.Next(), """{"type":"view","view":{"kbit":300}}""");
        box.Pads.Press(PadKey.Back);
        Comes("the file keeps them", Kept, """best","Sound":true,"Display":"","Pointer":1,"Custom":true,"Lines":480,"Frames":10,"Kbit":300}}}""");

        pc.Say("""{"type":"allowed","view":{"quality":"best","sound":true,"display":"","pointer":1}}""");
        Stays("a PC that knows none of it is not asked again", () => pc.HeardNothing);
        pc.Say("""{"type":"allowed","view":{"quality":"best","sound":true,"display":"","pointer":1,"custom":true,"lines":128,"frames":10,"kbit":300,"codec":""}}""");
        Is("what the PC moved counts", pc.Next(), View(1920, 128, 10, At(OfH264, 10)));
        pc.Say("""{"type":"allowed","view":{"quality":"balanced","sound":true,"display":"","pointer":1}}""");
        Is("another quality picked there ends it", pc.Next(), View(1920, 1080, 60, OfH264));
        Comes("the picks stay for the next time", Kept, """balanced","Sound":true,"Display":"","Pointer":1,"Lines":128,"Frames":10,"Kbit":300}}}""");

        Menu();
        box.Pads.Press(PadKey.Up, PadKey.Up, PadKey.Up, PadKey.Up, PadKey.Up, PadKey.Down, PadKey.Right, PadKey.Right);
        Is("the best quality once more", pc.Next(), """{"type":"view","view":{"quality":"best"}}""");
        Is("and Custom", pc.Next(), """{"type":"view","view":{"custom":true}}""");
        Is("with the picks", pc.Next(), View(1920, 128, 10, At(OfH264, 10)));
        box.Pads.Press(PadKey.Down, PadKey.Right, PadKey.Down, PadKey.Down, PadKey.Down, PadKey.Down, PadKey.Down, PadKey.Accept);
        Is("a step just before the end is said", pc.Next(), """{"type":"view","view":{"lines":240}}""");
        Is("before it", pc.Next(), Leaves);
        Play(box, pc, Playing.Replace("balanced", "best").Replace(NotCustom, ",\"custom\":true,\"lines\":240,\"frames\":10,\"kbit\":300,\"codec\":\"\"")
            .Replace("\"height\":1080,\"rate\":60,\"soundFrames\"", "\"height\":240,\"rate\":10,\"soundFrames\"").Replace(OfH264, At(OfH264, 10)));
    }

    static void TheDark(Box box, Pc pc)
    {
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Accept);
        Is("a question", pc.Next(), Playing);
        Volatile.Write(ref s_ahead, s_ahead + 599_000);
        Stays("the page stands for almost ten minutes", () => box.Client.Page != null && !box.Screen.Shown.Empty);
        box.Pads.Press(PadKey.Down);
        Thread.Sleep(200);
        Volatile.Write(ref s_ahead, s_ahead + 599_000);
        Stays("and as long again after each press", () => box.Client.Page != null && !box.Screen.Shown.Empty);
        Volatile.Write(ref s_ahead, s_ahead + 1_000);
        Comes("after ten the display goes black", () => box.Client.Page == null && box.Screen.Shown.Empty);
        Is("it is not lit then", !box.Client.Lit);
        Is("and the question with it", pc.Next(), Leaves);
        Comes("the controllers are free", () => !box.Pads.Held);
        box.Pads.Look(PadGlance.Pressed);
        Comes("a press lights it", () => box.Shows, FirstPage);
        Is("so it is lit again", box.Client.Lit);
        Stays("and leaves the controllers to the PC, which somebody may play on by now", () => !box.Pads.Held);
        Volatile.Write(ref s_ahead, s_ahead + 60_000);
        Comes("while others have them, it goes black after a minute", () => box.Client.Page == null && box.Screen.Shown.Empty);
        box.Pads.Look(PadGlance.Both);
        Comes("View and Menu light it and take them", () => box.Shows == FirstPage && box.Pads.Held);
        box.Mark.Set(true);
        Comes("a mark stands over the page", () => box.Screen.Shown != default && box.Mark.Place != default);
        Volatile.Write(ref s_ahead, s_ahead + 600_000);
        Comes("black again, the mark too", () => box.Client.Page == null && !box.Pads.Held && box.Screen.Shown.Empty);
        box.Mark.SetOnBlack(true);
        Comes("a mark for a black display stands there alone", () => box.Client.Page == null && box.Screen.Shown == new ScreenRect(8, 8, 40, 20));
        box.Mark.SetOnBlack(false);
        Comes("and leaves it black", () => box.Client.Page == null && box.Screen.Shown.Empty);
        box.Mark.Set(false);
        box.Screen.Plug(null);
        Until(() => box.Client.Page == null);
        Thread.Sleep(100);
        box.Screen.Plug(s_tv);
        Comes("a display that is switched off and on is lit", () => box.Shows, FirstPage);
        Stays("and the PC keeps the controllers", () => !box.Pads.Held);
        Volatile.Write(ref s_ahead, s_ahead + 600_000);
        Until(() => box.Client.Page == null);
        box.Client.Watch(s_pcId.ToLowerInvariant());
        Is("a question lights it as well", pc.Next(), Playing);
        Comes("with its page", () => box.Client.Page?.Id, "asking");
        box.Pads.Look(PadGlance.Both);
        Until(() => box.Pads.Held);
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        Is("which can be taken away", pc.Next(), Leaves);

        Until(() => box.Client.Page?.Id == "start");
        box.Client.Watch(s_pcId.ToLowerInvariant());
        Is("a question", pc.Next(), Playing);
        Volatile.Write(ref s_ahead, s_ahead + 599_000);
        Thread.Sleep(200);
        pc.End("""{"type":"ended","why":"noAnswer","seconds":0}""");
        Comes("that ends after almost ten minutes", () => box.Client.Page?.Id, "over noAnswer");
        Volatile.Write(ref s_ahead, s_ahead + 599_000);
        Stays("says so for as long again", () => box.Client.Page != null && !box.Screen.Shown.Empty);
        box.Pads.Press(PadKey.Back);

        Play(box, pc);
        Volatile.Write(ref s_ahead, s_ahead + 3_600_000);
        int pictures = box.Screen.Pictures;
        Comes("a picture stays for hours", () => box.Screen.Pictures > pictures + 20 && box.Client.Numbers()?.State == LinkWatchState.Watching);
        pc.End("""{"type":"ended","why":"paused","seconds":7200}""");
        Comes("a pause of two hours", () => box.Shows, "Remote Play Is Paused / It is back in 2 hours. (>Try Again, Back)");
        Stays("stands although nobody has pressed anything for an hour", () => box.Client.Page != null);
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        Until(() => box.Client.Page?.Id == "start");
    }

    /// <summary>Somebody asks for a PC by a finger, a keyboard or a browser while
    /// another plays with the controllers.</summary>
    static void TheWait(Box box, Pc pc)
    {
        void Ask(string what)
        {
            box.Client.Watch(s_pcId.ToLowerInvariant());
            Is(what, pc.Next(), Playing);
        }
        Until(() => box.Client.Page?.Id == "start" && box.Pads.Held);
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Back);
        Comes("others have the controllers", () => !box.Pads.Held);

        Ask("a PC is asked for all the same");
        pc.Say("""{"type":"waiting","pc":"DESK","seconds":60}""");
        Until(() => box.Client.Page?.Title == "Allow It on Desk");
        Is("the screen's thread looks for the answer ten times a second", box.Screen.Source?.RestMicros == 100_000);
        Volatile.Write(ref s_ahead, s_ahead + 61_000);
        Stays("the question outlasts the card on the PC", () => box.Client.Page?.Id == "asking" && !box.Screen.Shown.Empty && pc.HeardNothing);
        pc.End("""{"type":"ended","why":"noAnswer","seconds":0}""");
        Comes("so the page says that nobody answered, and asks again", () => box.Shows, "No Answer / Nobody answered the card on Desk. (>Ask Again, Back)");
        Is("the screen's thread has nothing left to do", box.Screen.Source?.RestMicros == long.MaxValue);
        Is("the controllers stay with the others", !box.Pads.Held);
        Volatile.Write(ref s_ahead, s_ahead + 59_000);
        Stays("that stands for a minute", () => box.Client.Page?.Id == "over noAnswer");
        Volatile.Write(ref s_ahead, s_ahead + 1_000);
        Comes("and no longer", () => box.Client.Page == null && box.Screen.Shown.Empty && box.Screen.Source == null);

        Ask("the PC allows it and shows its lock screen");
        pc.IsStill = true;
        pc.Allow();
        pc.Say("""{"type":"held","on":true}""");
        Comes("which no program may see", () => box.Client.Page?.Title, "Waiting for Windows");
        Volatile.Write(ref s_ahead, s_ahead + 61_000);
        Stays("the display waits for the picture", () => box.Client.Page?.Id == "asking" && !box.Screen.Shown.Empty && pc.HeardNothing);
        pc.IsStill = false;
        pc.Say("""{"type":"held","on":false}""");
        Comes("and shows it", () => box.Client.Page == null && box.Client.Numbers()?.State == LinkWatchState.Watching && box.Screen.Pictures > 0);
        Is("the screen's thread turns every 5 ms for it", box.Screen.Source?.RestMicros == 5_000);
        box.Client.Stop(s_pcId);
        Is("until somebody stops it", pc.Next(), Leaves);

        Until(() => box.Client.Page?.Id == "start");
        box.Client.Watch("EE");
        Until(() => box.Client.Page?.Id == "asking");
        Volatile.Write(ref s_ahead, s_ahead + 599_000);
        Stays("a PC that cannot be reached is looked for", () => box.Client.Page?.Id == "asking");
        Volatile.Write(ref s_ahead, s_ahead + 1_000);
        Comes("for ten minutes", () => box.Client.Page == null && box.Screen.Shown.Empty && box.Screen.Source == null);
        Volatile.Write(ref s_ahead, s_ahead + ScreenLight.RestMs);
        box.Pads.Look(PadGlance.Both);
        Comes("View and Menu light the display", () => box.Client.Page?.Id == "start" && box.Pads.Held);
    }

    static void TheOthers(Box box, Pc pc)
    {
        box.Motion = true;
        Comes("an emulator that reads the motion gets the controllers", () => !box.Pads.Held);
        box.Motion = false;
        Stays("when it ends, they are the linked PC's", () => !box.Pads.Held);
        Thread.Sleep(600);
        box.Pads.Look(PadGlance.Both);
        Until(() => box.Pads.Held);
        box.Cable = true;
        Comes("a computer on the USB port gets them", () => !box.Pads.Held);
        box.Pads.Look(PadGlance.Both);
        Comes("View and Menu take them all the same", () => box.Pads.Held);
        box.Motion = true;
        Stays("another reader beside it changes nothing", () => box.Pads.Held);
        box.Browser = true;
        Comes("a browser that begins to watch gets them", () => !box.Pads.Held);

        box.Client.Watch(s_pcId);
        Is("the PC hears that the cable has the controllers", pc.Next(), Playing.Replace("\"controllers\":true", "\"controllers\":false"));
        pc.Allow();
        Comes("its picture has the display", () => box.Client.Page == null && box.Client.Numbers()?.State == LinkWatchState.Watching);
        (box.Cable, box.Motion, box.Browser) = (false, false, false);
        box.Client.Watch(s_pcId);
        Is("a second request ends the first", pc.Next(), Leaves);
        Is("and asks anew", pc.Next(), Playing);
        pc.Allow();
        Comes("the picture has the display again", () => box.Client.Page == null && box.Client.Numbers()?.State == LinkWatchState.Watching);
        box.Pads.Look(PadGlance.Both);
        Comes("a PC that names no displays offers none", () => box.Shows, "Desk / Playing (>Keep Playing, Quality Balanced, Sound on, Pointer Size 1.0\xD7, Stop)");
        Until(() => box.Pads.Held);
        box.Pads.Press(PadKey.Back);
        Comes("the menu is closed", () => box.Client.Page == null && !box.Pads.Held);
    }

    static void TheTroubles(Box box, Pc pc)
    {
        int wanted = pc.KeysWanted;
        box.Screen.Stalls = true;
        Comes("a display that takes no picture: the PC has to begin anew", () => pc.KeysWanted > wanted);
        box.Screen.Stalls = false;
        int pictures = box.Screen.Pictures;
        Comes("and the pictures go on", () => box.Screen.Pictures > pictures + 80);
        Is("with the same request", pc.HeardNothing && box.Client.Numbers()?.State == LinkWatchState.Watching);

        box.Screen.IsGone = true;
        box.Pads.Look(PadGlance.Both);
        Comes("a drawing that does not get through", () => box.Client.Page?.Id == "menu" && box.Pads.Held);
        int draws = box.Screen.Draws;
        Comes("is tried again", () => box.Screen.Draws > draws + 1);
        box.Screen.IsGone = false;
        Comes("until it is there", () => box.Screen.Has(box.Client.Page));

        int said = box.Lines.Count;
        box.Screen.Throws = true;
        box.Pads.Press(PadKey.Down);
        Comes("a fault is told", () => box.Lines.Skip(said).Any(l => l == "display: InvalidOperationException: a made-up fault"));
        Comes("and the page comes back", () => box.Client.Page?.Picked == "quality" && box.Screen.Has(box.Client.Page));
        Is("the picture went on", pc.HeardNothing && box.Client.Numbers()?.State == LinkWatchState.Watching);
        box.Pads.Press(PadKey.Back);
        Until(() => box.Client.Page == null);

        // A name that stands twice, and one that is half a character.
        said = box.Lines.Count;
        pc.Say("""{"type":"allowed","displays":[{"id":"1","id":"2","width":1,"height":1}]}""");
        pc.Say("""{"type":"allowed","view":{"quality":"best","quality":"best"}}""");
        pc.Say("{\"type\":\"input\",\"\\ud800\":1}");
        pc.Say("""{"type":"held","on":true}""");
        Comes("the PC's next message counts after some that cannot be read", () => box.Client.Page?.Title, "Waiting for Windows");
        pc.Say("""{"type":"held","on":false}""");
        Comes("and the one after it", () => box.Client.Page == null);
        Is("they cost the display nothing", !box.Lines.Skip(said).Any(l => l.Contains("Exception")));

        pc.IsStill = true;
        Stays("a screen on which nothing changes is no trouble", () => box.Client.Page == null);
        pc.IsStill = false;
    }

    /// <summary>The box starts anew: what was picked is there, and a PC that
    /// connects late finds who has the controllers.</summary>
    static void TheNextStart(LinkServer end, Pc pc)
    {
        string own = s_pcId.ToLowerInvariant();
        using var box = new Box(new ScreenKept { LastPc = own, Views = new Dictionary<string, ScreenView> { [s_pcId] = new() { Quality = "best", Sound = false, Pointer = 3 } } });
        box.Pcs = [(own, "Desk")];
        box.Screen.Plug(s_tv);
        box.Client.Start();
        Comes("the box starts anew, and its PC is not there yet", () => box.Client.Page?.Id, "start");
        box.Pads.Look(PadGlance.Pressed);
        Stays("the controllers wait for it, whatever is pressed", () => !box.Pads.Held);
        Volatile.Write(ref s_ahead, s_ahead + PadOwner.BackMs);
        box.Pads.Look(PadGlance.Pressed);
        Comes("after two minutes the screen has them", () => box.Pads.Held);
        Thread.Sleep(600);
        box.Own = end;
        Comes("the PC connects, and somebody may play there: it has them", () => !box.Pads.Held && box.Shows == FirstPage);
        box.Own = null;
        Until(() => box.Shows != FirstPage);
        Stays("its link breaks for a moment, and they stay its own", () => !box.Pads.Held);
        Volatile.Write(ref s_ahead, s_ahead + PadOwner.BackMs);
        box.Pads.Look(PadGlance.Pressed);
        Comes("two minutes later the screen has them", () => box.Pads.Held);
        Until(() => box.Client.Page?.Id == "start");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Down);
        Thread.Sleep(200);
        box.Own = end;
        Comes("the PC connects right after a press on its page: it has them, since the press may have been meant for it", () => !box.Pads.Held && box.Shows == FirstPage);
        box.Own = null;
        Until(() => box.Shows != FirstPage);
        Volatile.Write(ref s_ahead, s_ahead + PadOwner.BackMs);
        box.More.Stands = true;
        box.Pads.Look(PadGlance.Pressed);
        Comes("the screen has them once more", () => box.Pads.Held);
        Until(() => box.Client.Page?.Id == "start");
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Down);
        box.Pads.Press(PadKey.Accept);
        Comes("somebody opens another page", () => box.Client.Page?.Id == "shelf");
        box.Own = end;
        Stays("the PC connects, and they stay with the screen", () => box.Pads.Held);
        // Somebody types there for longer than a press alone would count.
        box.Own = null;
        Until(() => box.Client.Page?.Id == "shelf");
        var keys = box.More.Keys = new ScreenKeys("", false, 9, () => { });
        Until(() => box.Pads.Typing == keys);
        Volatile.Write(ref s_ahead, s_ahead + 45_000);
        Thread.Sleep(200);
        keys.Tap(new ScreenKeySpot(1, 3));
        Until(() => box.Client.Page?.Keys?.Text == keys.Text);
        Volatile.Write(ref s_ahead, s_ahead + 45_000);
        box.Own = end;
        Stays("typing counts as a press", () => box.Pads.Held);
        box.More.Keys = null;
        Until(() => box.Pads.Typing == null);
        box.Pads.Press(PadKey.Back);
        Comes("back on the PCs' page they still do", () => box.Pads.Held && box.Client.Page?.Id == "start");
        box.More.Stands = false;
        Thread.Sleep(600);
        box.Pads.Press(PadKey.Accept);
        Is("the PC is asked with what was picked before", pc.Next(), Playing.Replace("balanced", "best").Replace("true,\"display", "false,\"display").Replace("\"pointer\":1", "\"pointer\":3"));
        box.Client.Dispose();
        Is("and the box leaves", pc.Next(), Leaves);
    }

    static void TheLast(Box box, Pc pc)
    {
        box.Client.Dispose();
        Is("a box that stops says so to the PC", pc.Next(), Leaves);
        Is("it lets everything go", box.Pads.Closed && box.Speaker.Closed && box.More.Closed && box.Mark.Closed && box.Screen.Closed && box.Screen.Source == null && box.Speaker.Plays == "nothing");
        Is("and was opened once", box.Opened == 1);
        Is("the file has the PC and what was picked for it", box.FileSays, "{\"LastPc\":\"" + s_pcId.ToLowerInvariant() + "\",\"Views\":{\"" + s_pcId.ToLowerInvariant()
            + "\":{\"Quality\":\"best\",\"Sound\":true,\"Display\":\"\",\"Pointer\":1,\"Custom\":true,\"Lines\":240,\"Frames\":10,\"Kbit\":300}}}");
        Is("the log has the states and the end", new[] { "Asking", "Waiting", "Watching" }.All(state => box.Lines.Contains("display: " + state)) && box.Lines.Last() == "display: the picture is over");
    }
}
