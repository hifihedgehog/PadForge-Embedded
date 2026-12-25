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
        /// <summary>A second of pictures. A lost packet holds back all that
        /// come after it, and its repair lets them out in one go: 48 at 60
        /// a second when the way there and back takes 400 ms and the first
        /// repair is lost too.</summary>
        private const int MostWaiting = 64;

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
        private volatile SoundQueue _sound = new();
        private long _soundAt; // the sound card's thread

        /// <summary>The codecs that the PC was asked for, the favorite first. The
        /// screen's thread changes them.</summary>
        private volatile IReadOnlyList<ScreenCodec> _codecs;
        private long _leftAt = -MostOnTheWay; // when one was given up, on the screen's thread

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
        /// <param name="ask">The program's own fields of the request. Called on
        /// the screen's thread.</param>
        internal LinkPlay(IScreen screen, Func<LinkServer> link, string fingerprint, IReadOnlyList<ScreenCodec> codecs, Func<JsonObject> ask)
        {
            _screen = screen;
            _codecs = codecs;
            var on = screen.Display;
            var (width, height) = Room(on);
            Watch = new LinkWatch(link, fingerprint, width, height, Rate(on))
            {
                Codecs = Said(codecs),
                Ask = ask,
                PictureReady = OnPicture,
                SoundReady = OnSound,
                MessageArrived = OnWords,
                StateChanged = _ => News(),
            };
            screen.Changed += OnDisplay;
            // The display may have come on since the room was read.
            if (screen.Display != on) OnDisplay();
        }

        /// <summary>The codecs in the words of the link.</summary>
        private static LinkCodec[] Said(IReadOnlyList<ScreenCodec> codecs) =>
            [.. codecs.Select(codec => new LinkCodec(codec == ScreenCodec.Hevc ? PictureCodec.Hevc : PictureCodec.H264, BoxScreen.MostWidth, BoxScreen.MostHeight))];

        /// <summary>The room for a picture: the display, or as much of it as
        /// the board decodes.</summary>
        internal static (int Width, int Height) Room(ScreenDisplay on)
            => on == null ? (BoxScreen.MostWidth, BoxScreen.MostHeight)
                : (Math.Min(on.Width, BoxScreen.MostWidth), Math.Min(on.Height, BoxScreen.MostHeight));

        /// <summary>Pictures a second: the display's own rate, or a whole part
        /// of a fast one, so that each picture stays as long as the next. A
        /// Raspberry Pi 4 decodes about 100 a second at 1920x1080.</summary>
        internal static double Rate(ScreenDisplay on)
        {
            double hertz = on == null ? 60 : on.MilliHertz / 1000.0;
            return hertz / Math.Ceiling(hertz / 76);
        }

        private void OnDisplay()
        {
            if (_screen.Display is not { } on) return;
            var (width, height) = Room(on);
            Watch.Resize(width, height, Rate(on));
        }

        /// <summary>On the network's thread, or on the screen's in
        /// Tick.</summary>
        private void OnPicture(LinkPicture picture)
        {
            if (_pictures.Count >= MostWaiting)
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
            => _sound.Put(sound.Sequence, sound.Opus, MediaClock.Now, sound.IsFirst);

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
            _codecs = [ScreenCodec.H264];
            _leftAt = MediaClock.Now;
            Watch.Codecs = Said(_codecs);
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
        /// (SoundQueue), so a card that was opened anew gets a new
        /// one.</summary>
        public void Take(Span<float> samples)
        {
            long now = MediaClock.Now;
            if (_soundAt != 0 && now - _soundAt > SoundStops) _sound = new SoundQueue();
            _soundAt = now;
            _sound.Take(samples, now);
        }

        /// <summary>Says to the PC that this box stops watching. The screen
        /// lets go of this source first.</summary>
        public void Dispose()
        {
            _screen.Changed -= OnDisplay;
            Watch.Dispose();
            while (_pictures.TryDequeue(out var picture)) picture.Dispose();
        }
    }
}
