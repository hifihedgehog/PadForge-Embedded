// A linked PC's Remote Play on the board's own display. PadForge's LinkWatch
// asks that PC for its screen, puts its packets together and asks again when
// the way was lost (PadForge.Engine/RemotePlay/Link). This class gives the
// pictures to the box's screen (BoxScreen.cs), whose thread also turns
// LinkWatch.
using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using PadForge.Engine.RemoteLink;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Engine.RemotePlay.Media;

namespace BoxModel
{
    internal sealed class LinkPlay : IScreenSource, IDisposable
    {
        /// <summary>A second of pictures. A lost packet holds back all that
        /// come after it, and its repair lets them out in one go: 48 at 60
        /// a second when the way there and back takes 400 ms and the first
        /// repair is lost too.</summary>
        private const int MostWaiting = 64;

        private readonly BoxScreen _screen;
        private readonly ConcurrentQueue<LinkPicture> _pictures = new();

        internal LinkWatch Watch { get; }

        /// <param name="link">The link server that runs now, or null.</param>
        /// <param name="fingerprint">The linked PC to watch.</param>
        /// <param name="ask">The program's own fields of the
        /// request.</param>
        internal LinkPlay(BoxScreen screen, Func<LinkServer> link, string fingerprint, Func<JsonObject> ask)
        {
            _screen = screen;
            var on = screen.Display;
            var (width, height) = Room(on);
            Watch = new LinkWatch(link, fingerprint, width, height, Rate(on))
            {
                Ask = ask,
                PictureReady = OnPicture,
            };
            screen.Changed += OnDisplay;
            // The display may have come on since the room was read.
            if (screen.Display != on) OnDisplay();
        }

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
            Watch.Resize(width, height);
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

        public void Tick() => Watch.Tick(MediaClock.Now);

        public bool TryTake(out ScreenUnit unit)
        {
            if (!_pictures.TryDequeue(out var picture))
            {
                unit = default;
                return false;
            }
            unit = new ScreenUnit(picture.Data, picture.IsKeyFrame, picture.Arrived / 10, picture);
            return true;
        }

        public void NeedKeyFrame() => Watch.NeedKeyFrame();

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
