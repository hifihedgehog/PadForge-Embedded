// A linked PC's Remote Play on the board's own display. PadForge's LinkWatch
// asks that PC for its screen, puts its packets together and asks again when
// the way was lost (PadForge.Engine/RemotePlay/Link). This class gives the
// pictures to the box's screen (BoxScreen.cs), whose thread also turns
// LinkWatch, and the sound to the display's sound card (ScreenSound.cs).
using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using System.Threading;
using PadForge.Engine.RemoteLink;
using PadForge.Engine.RemotePlay;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Engine.RemotePlay.Media;

namespace BoxModel
{
    /// <summary>Takes what is done at the box to the PC whose picture is shown.
    /// Any thread calls it, and no call waits.</summary>
    internal interface IPlayHand
    {
        /// <summary>What fingers did on the picture, all at one moment. False
        /// once the PC has not answered for so long that all of it has
        /// ended.</summary>
        bool Touch(ReadOnlySpan<PlayTouch> touches);

        /// <summary>A key, a button or a wheel step, with all motion of the mice
        /// up to it. False as for <see cref="Touch"/>.</summary>
        bool Event(in PlayInputEvent input, int x, int y);

        /// <summary>All motion of the mice so far, in their own counts. The
        /// first call, and the first one after everything was let go, only says
        /// where the count stands.</summary>
        void Motion(int x, int y);

        /// <summary>The pointer is at a place of the picture, from 0 to 65535
        /// each way.</summary>
        void Point(int x, int y);

        /// <summary>How many events the PC has not heard yet.</summary>
        int Unheard { get; }
    }

    /// <summary>The way of one stream.</summary>
    internal sealed class PlayHand(PlayInputSender way) : IPlayHand
    {
        internal PlayInputSender Way => way;
        public bool Touch(ReadOnlySpan<PlayTouch> touches) => way.Touch(touches, MediaClock.Now);
        public bool Event(in PlayInputEvent input, int x, int y) => way.Event(input, x, y, MediaClock.Now);
        public void Motion(int x, int y) => way.Motion(x, y, MediaClock.Now);
        public void Point(int x, int y) => way.Point(x, y, MediaClock.Now);
        public int Unheard => way.Unheard;
    }

    internal sealed class LinkPlay : IScreenSource, IScreenSound, IDisposable
    {
        /// <summary>A second of pictures, and 64 at least. A lost packet holds
        /// back all that come after it, and its repair lets them out in one go:
        /// 48 at 60 a second when the way there and back takes 400 ms and the
        /// first repair is lost too.</summary>
        private volatile int _mostWaiting = 64;

        /// <summary>The PC says a few words a minute. More of them than this
        /// wait for nobody.</summary>
        private const int MostWords = 64;

        /// <summary>A sound card that has asked for nothing in so long was
        /// opened anew.</summary>
        private const long SoundStops = 250 * MediaClock.Millisecond;

        /// <summary>How long pictures of a codec that was given up may still come.
        /// They were on their way when the PC heard of it.</summary>
        private const long MostOnTheWay = 5 * MediaClock.Second;

        private readonly IScreen _screen;
        private readonly ConcurrentQueue<LinkPicture> _pictures = new();
        private readonly ConcurrentQueue<string> _words = new();

        /// <summary>What the sound card plays from.</summary>
        private sealed class Played(int channels)
        {
            internal readonly SoundQueue Queue = new(channels);
            internal readonly SoundLimiter Limiter = new(channels);

            /// <summary>A sound with more channels came for it. What fits it is
            /// played as loud as it came.</summary>
            internal volatile bool Mixes;
            internal int Channels => channels;
        }

        private volatile Played _sound = new(RtpOpus.Channels);
        private volatile int _had; // the most channels that came
        private long _soundAt; // the sound card's thread

        /// <summary>The codecs that the PC was asked for, the favorite first. The
        /// screen's thread changes them.</summary>
        private volatile IReadOnlyList<ScreenCodec> _codecs;
        private long _leftAt = -MostOnTheWay; // when one was given up, on the screen's thread

        /// <summary>Guards what <see cref="Wish"/> reads and says, so that the
        /// last word is about the newest display.</summary>
        private readonly object _wishing = new();

        /// <summary>The display that was on last, or null.</summary>
        private ScreenDisplay _on;

        /// <summary>The codec of the newest picture, and before the first one the
        /// favorite. The screen's thread changes it.</summary>
        private ScreenCodec _comes;

        /// <summary>What was picked for the picture, and the PC's display that it
        /// shows.</summary>
        private ScreenView _view;
        private ScreenMonitor? _pc;
        private bool _hdr;

        internal LinkWatch Watch { get; }

        /// <summary>Why the box itself has ended this, or null. The screen's
        /// thread sets it, once.</summary>
        private volatile string _ended;

        /// <summary>Where it stands. The box can end it as well as the PC, and
        /// the watch does not know of that.</summary>
        internal LinkWatchState State => _ended == null ? Watch.State : LinkWatchState.Ended;

        /// <summary>Why it has ended: the PC's word, or one of the box's own
        /// (ScreenWords.OwnEnds). A PC that was asked for HEVC alone and failed
        /// may have no encoder for that.</summary>
        internal string Why => _ended ?? (Watch.Why == "failed" && !_codecs.Contains(ScreenCodec.H264) ? "noHevc" : Watch.Why);

        /// <summary>How long to wait before the PC is asked again, or how long its
        /// pause lasts.</summary>
        internal int Seconds => _ended == null ? Watch.Seconds : 0;

        /// <summary>The way to the PC, or null while no stream runs. Each stream
        /// has one of its own. The display's thread alone asks.</summary>
        internal IPlayHand Hand => Watch.Input is not { } way ? _hand = null : _hand?.Way == way ? _hand : _hand = new PlayHand(way);
        private PlayHand _hand;

        /// <summary>The state changed, or a message waits in
        /// <see cref="TryHear"/>. Called on any thread, so it returns at once.
        /// Set before the screen shows this source.</summary>
        internal Action News = () => { };

        /// <param name="link">The link server that runs now, or null.</param>
        /// <param name="fingerprint">The linked PC to watch.</param>
        /// <param name="codecs">What the board decodes, the favorite first.</param>
        /// <param name="view">What was picked for this PC's picture.</param>
        /// <param name="hdr">As <see cref="Hdr"/>.</param>
        /// <param name="speakers">As <see cref="Speakers"/>.</param>
        /// <param name="ask">The program's own fields of the request. Called on
        /// the screen's thread.</param>
        internal LinkPlay(IScreen screen, Func<LinkServer> link, string fingerprint, IReadOnlyList<ScreenCodec> codecs, ScreenView view, bool hdr, int speakers, Func<JsonObject> ask)
        {
            _screen = screen;
            _codecs = codecs;
            (_view, _hdr) = (view, hdr);
            var offered = ScreenCustom.Offered(codecs, view);
            _comes = offered.Count > 0 ? offered[0] : ScreenCodec.H264;
            _on = screen.Display;
            var (width, height) = Room(_on, _comes, view);
            Watch = new LinkWatch(link, fingerprint, width, height, Rate(_on, _comes, 0, view))
            {
                Codecs = Said(offered, _on, 0, view, hdr: hdr),
                Channels = speakers,
                Ask = ask,
                PictureReady = OnPicture,
                SoundReady = OnSound,
                MessageArrived = OnWords,
                StateChanged = _ => News(),
            };
            screen.Changed += Wish;
            // The display may have come on since the room was read.
            if (screen.Display != _on) Wish();
        }

        /// <summary>The codecs in the words of the link, each with the largest
        /// picture and the most pictures and bits a second that are wanted in it,
        /// and HEVC with HDR while the display shows it. PadForge up to 7.1.1 reads
        /// the size alone.</summary>
        internal static LinkCodec[] Said(IReadOnlyList<ScreenCodec> codecs, ScreenDisplay on, int most, ScreenView view, ScreenMonitor? pc = null, bool hdr = false) =>
            [.. codecs.Select(codec =>
            {
                var (width, height) = BoxScreen.Most(codec);
                return new LinkCodec(codec == ScreenCodec.Hevc ? PictureCodec.Hevc : PictureCodec.H264, width, height)
                {
                    // Rounded up, or 59.94 would count as 59.
                    Rate = (int)Math.Ceiling(Rate(on, codec, most, view, pc)), Bits = MostBits(codec), Hdr = hdr && codec == ScreenCodec.Hevc && on?.Hdr == true,
                };
            })];

        /// <summary>The most bits a second. At 3840x2160 and 60 pictures a second
        /// a Raspberry Pi 4's HEVC decoder has each one in 22 ms from 69 Mbit/s
        /// and in 28 ms from 100 Mbit/s, where some take 50, and from 130 Mbit/s it
        /// falls behind. Its H.264 decoder spends 13 ms on the bits of each
        /// picture at 50 Mbit/s.</summary>
        internal static int MostBits(ScreenCodec codec) => codec == ScreenCodec.Hevc ? 80_000_000 : 50_000_000;

        /// <summary>The room for a picture: the display, or as much of it as
        /// the board decodes. A size that was picked may be larger than the
        /// display. A PC that knows Custom goes by the pick itself, and any other
        /// fits its picture in here.</summary>
        internal static (int Width, int Height) Room(ScreenDisplay on, ScreenCodec codec, ScreenView view = null)
        {
            var (width, height) = BoxScreen.Most(codec);
            if (view is { Custom: true, Lines: > 0 }) return (width, Math.Min(height, view.Lines));
            return on == null ? (1920, 1080) : (Math.Min(on.Width, width), Math.Min(on.Height, height));
        }

        internal static double Hertz(ScreenDisplay on) => on == null ? 60 : on.MilliHertz / 1000.0;

        /// <summary>Pictures a second that the board decodes of those that come, with
        /// some of it to spare. A Raspberry Pi 4 makes 680 million pixels a second of
        /// HEVC (82 pictures of 3840x2160, 186 of 2560x1440 or 325 of 1920x1080) and
        /// 200 million of H.264 (99 of 1920x1080, 143 of 1600x900 or 211 of
        /// 1280x720).</summary>
        /// <param name="pc">The PC's display that is shown, or null while it is not
        /// known. The picture has its shape.</param>
        internal static double Makes(ScreenDisplay on, ScreenCodec codec, ScreenView view = null, ScreenMonitor? pc = null)
        {
            var (width, height) = Room(on, codec, view);
            double pixels = (double)width * height;
            // The quality with the least delay has 720 lines on every PC.
            double lines = view == null ? 0 : view.Custom ? view.Lines : view.Quality == "fastest" ? 720 : 0;
            if (lines > 0) pixels = Math.Min(pixels, lines * lines * (pc is { Width: > 0, Height: > 0 } p ? Math.Max(p.Width, p.Height) / (double)Math.Min(p.Width, p.Height) : 16 / 9.0));
            return (codec == ScreenCodec.Hevc ? 600e6 : 158e6) / pixels;
        }

        /// <summary>The most pictures a second that the board and the PC give.</summary>
        /// <param name="most">What the PC gives at most, or 0 before it has said
        /// so. A display of 120.05 Hz is one of 120.</param>
        internal static double Limit(ScreenDisplay on, ScreenCodec codec, int most, ScreenView view = null, ScreenMonitor? pc = null)
            => Math.Min(Makes(on, codec, view, pc), most > 0 ? most * 1.005 : double.MaxValue);

        /// <summary>Pictures a second: what was picked, or the display's own rate,
        /// or a whole part of a fast one, so that each picture stays as long as the
        /// next. More than the display shows may be picked. Each new one is on it
        /// sooner then.</summary>
        internal static double Rate(ScreenDisplay on, ScreenCodec codec, int most, ScreenView view = null, ScreenMonitor? pc = null)
        {
            double limit = Limit(on, codec, most, view, pc), hertz = Hertz(on);
            return view is { Custom: true, Frames: > 0 } ? Math.Min(view.Frames, Math.Floor(limit)) : hertz / Math.Ceiling(hertz / limit);
        }

        /// <summary>What the PC is asked for now, the favorite first.</summary>
        internal IReadOnlyList<ScreenCodec> Codecs => _codecs;

        /// <summary>The codec that comes, for the menu. Any thread may
        /// ask.</summary>
        internal ScreenCodec Comes => _comes;

        /// <summary>Takes what was picked for the picture, and the PC's display that
        /// it shows. It is called at each answer of the PC too, which says anew how
        /// many pictures a second that PC gives.</summary>
        internal void See(ScreenView view, ScreenMonitor? pc)
        {
            lock (_wishing) (_view, _pc) = (view, pc);
            Wish();
        }

        /// <summary>Whether the user wants HDR on a display that shows it. The
        /// display's signal follows the pictures, so it changes with the PC's next
        /// key frame.</summary>
        internal bool Hdr
        {
            set
            {
                lock (_wishing)
                {
                    if (value == _hdr) return;
                    _hdr = value;
                }
                Wish();
            }
        }

        /// <summary>How many channels of sound the PC is asked for: 2, 6 or 8. It
        /// sends as many of them as its own sound has, and one with PadForge 7.1.1 or
        /// older sends stereo.</summary>
        internal int Speakers { set => Watch.Channels = value; }

        /// <summary>Says to the PC what the display and the codec have room for.
        /// LinkWatch sends it when it is something new. A display that went away
        /// changes nothing.</summary>
        private void Wish()
        {
            lock (_wishing)
            {
                _on = _screen.Display ?? _on;
                int most = Watch.MostRate;
                var (width, height) = Room(_on, _comes, _view);
                double rate = Rate(_on, _comes, most, _view, _pc);
                _mostWaiting = Math.Max(64, (int)Math.Ceiling(rate));
                Watch.Codecs = Said(ScreenCustom.Offered(_codecs, _view), _on, most, _view, _pc, _hdr);
                Watch.Resize(width, height, rate);
            }
        }

        /// <summary>On the network's thread, or on the screen's in
        /// Tick.</summary>
        private void OnPicture(LinkPicture picture)
        {
            if (_pictures.Count >= _mostWaiting)
            {
                // The pictures behind this one build on it.
                picture.Dispose();
                Watch.NeedKeyFrame();
                return;
            }
            _pictures.Enqueue(picture);
            _screen.Wake();
        }

        private void OnSound(LinkSound sound)
        {
            var played = _sound;
            if (sound.Channels > played.Channels) played.Mixes = true;
            played.Queue.Put(sound.Sequence, sound.Opus, MediaClock.Now, sound.IsFirst, sound.Channels);
            int had = _had;
            if (sound.Channels <= had) return;
            _had = sound.Channels;
            if (had == 0) News(); // the sound card is opened now
        }

        /// <summary>It grows and never shrinks. A receiver takes a moment for each
        /// change, and a PC that turns to stereo for a while fills the two in
        /// front.</summary>
        int IScreenSound.Channels => _had;

        private void OnWords(string json)
        {
            if (_words.Count < MostWords) _words.Enqueue(json);
            News();
            // LinkWatch shows an answer in its state after the next Tick.
            _screen.Wake();
        }

        /// <summary>The PC's next message. LinkWatch has read it
        /// already.</summary>
        internal bool TryHear(out string json) => _words.TryDequeue(out json);

        public void Tick() => Watch.Tick(MediaClock.Now);

        /// <summary>As LinkWatch asks for it: every 5 ms while a stream runs, else
        /// ten times a second, and not at all once it has ended.</summary>
        public long RestMicros => Watch.Input != null ? 5_000 : State == LinkWatchState.Ended ? long.MaxValue : 100_000;

        /// <summary>A PC whose PadForge knows no list of codecs sends H.264, also
        /// when it was asked for HEVC alone. It will not send anything else, so
        /// its first picture ends this.</summary>
        public bool TryTake(out ScreenUnit unit)
        {
            while (_ended == null && _pictures.TryDequeue(out var picture))
            {
                var codec = picture.Codec == PictureCodec.Hevc ? ScreenCodec.Hevc : ScreenCodec.H264;
                if (_codecs.Contains(codec))
                {
                    if (codec != _comes)
                    {
                        _comes = codec;
                        Wish();
                    }
                    unit = new ScreenUnit(codec, picture.Data, picture.IsKeyFrame, picture.Arrived / 10, picture);
                    return true;
                }
                picture.Dispose();
                if (MediaClock.Now - _leftAt > MostOnTheWay) End("oldPadForge");
            }
            unit = default;
            return false;
        }

        public void NeedKeyFrame() => Watch.NeedKeyFrame();

        /// <summary>After HEVC the PC goes on in H.264. It hears of that with the
        /// next Tick, and begins with a key frame. After H.264 nothing is left:
        /// a PC sends that when it has no HEVC.</summary>
        public void Without(ScreenCodec codec)
        {
            if (codec != ScreenCodec.Hevc || !_codecs.Contains(ScreenCodec.H264))
            {
                End("noDecoder");
                return;
            }
            _codecs = [_comes = ScreenCodec.H264];
            _leftAt = MediaClock.Now;
            Wish();
        }

        /// <summary>Whatever the PC sends, the display cannot show it. The PC
        /// hears that this box stops watching, and the page says why. On the
        /// screen's thread.</summary>
        private void End(string why)
        {
            if (State == LinkWatchState.Ended) return;
            _ended = why;
            Watch.Dispose();
            News();
        }

        /// <summary>The sound card's thread takes its samples. A queue that
        /// nobody read from for a while would play late from then on
        /// (SoundQueue), so a card that was opened anew gets a new one. More
        /// channels than it has are put into those, which can be too loud
        /// together.</summary>
        void IScreenSound.Take(Span<float> samples, int channels)
        {
            long now = MediaClock.Now;
            var played = _sound;
            if (channels != played.Channels || _soundAt != 0 && now - _soundAt > SoundStops) _sound = played = new Played(channels);
            _soundAt = now;
            played.Queue.Take(samples, now);
            if (played.Mixes) played.Limiter.Process(samples);
        }

        /// <summary>Says to the PC that this box stops watching. The screen
        /// lets go of this source first.</summary>
        public void Dispose()
        {
            _screen.Changed -= Wish;
            Watch.Dispose();
            while (_pictures.TryDequeue(out var picture)) picture.Dispose();
        }
    }
}
