// CoreCheck --show LIBS sound STREAM [on SOCKET] [seconds S] [channels N]
// [most N] [to OUTPUT] [eq BANDS] [preamp DB] [crossfeed LEVEL] [only CHANNEL]:
// a tone on the sound card of the display's socket (model/screen/ScreenSound.cs)
// while a saved stream plays on it, or with STREAM "none" on a black display. It
// has 2, 6 or 8 channels, each with a pitch of its own or one alone, and the
// output is the one with that ID or gets so many at most. BANDS are as PadForge
// keeps them (PadForge.Engine/Sound/EqBandCodec.cs). The check says which device
// plays and with how many channels, how many samples a second the card took and
// the longest it went without asking.
using System.Globalization;
using BoxModel;
using PadForge.Engine.Sound;
using PadForge.Services.RemotePlay.Watch;

static partial class ScreenCheck
{
    sealed class Tone(int channels = 2, int only = -1) : IScreenSound
    {
        readonly double[] _at = new double[8];
        long _first, _last;
        internal long Samples, Longest;
        internal int Calls;
        internal volatile int Plays;
        public int Channels => channels;

        public void Take(Span<float> samples, int plays)
        {
            long now = BoxScreen.Micros();
            if (_first == 0) _first = now;
            else Longest = Math.Max(Longest, now - _last);
            _last = now;
            Calls++;
            Plays = plays;
            Samples += samples.Length / plays;
            for (int i = 0; i < samples.Length; i++)
            {
                int c = i % plays;
                samples[i] = only < 0 || only == c ? (float)(0.1 * Math.Sin(_at[c])) : 0;
                _at[c] = (_at[c] + 2 * Math.PI * 440 * (1 + (plays > 2 ? c : 0)) / 48000) % (2 * Math.PI);
            }
        }

        /// <summary>The buffer's first fill counts as well, so a short run reads
        /// a little above 48,000.</summary>
        internal string Said()
        {
            double span = (_last - _first) / 1e6;
            string s = FormattableString.Invariant($"{Calls} calls, {(span > 0 ? Samples / span : 0):0} samples a second for each of {Plays} channels, at most {Longest} us between two calls");
            _first = _last = Samples = Longest = 0;
            Calls = 0;
            return s;
        }
    }

    static int Sound(string[] args)
    {
        double seconds = 10;
        int channels = 2, most = 0, only = -1;
        string output = null;
        var shape = new SoundShape();
        var wish = new ScreenWish();
        for (int i = 4; i + 1 < args.Length; i += 2)
        {
            if (args[i] == "on") wish = wish with { Socket = args[i + 1] };
            else if (args[i] == "seconds") seconds = double.Parse(args[i + 1], CultureInfo.InvariantCulture);
            else if (args[i] == "channels") channels = int.Parse(args[i + 1], CultureInfo.InvariantCulture);
            else if (args[i] == "most") most = int.Parse(args[i + 1], CultureInfo.InvariantCulture);
            else if (args[i] == "only") only = int.Parse(args[i + 1], CultureInfo.InvariantCulture);
            else if (args[i] == "to") output = args[i + 1];
            else if (args[i] == "eq") (shape.EqBands, shape.EqEnabled) = (args[i + 1], true);
            else if (args[i] == "preamp") shape.EqPreampDb = double.Parse(args[i + 1], CultureInfo.InvariantCulture);
            else if (args[i] == "crossfeed") shape.CrossfeedLevel = int.Parse(args[i + 1], CultureInfo.InvariantCulture);
            else { Console.WriteLine("what is " + args[i] + "?"); return 2; }
        }
        var tone = new Tone(channels, only);
        long began = BoxScreen.Micros();
        void Line(string text) => Console.WriteLine((BoxScreen.Micros() - began) / 1000 + " ms: " + text);
        var outputs = new WatchOutputs();
        ScreenSound speaker = null;
        using var sound = speaker = new ScreenSound(Line, () =>
        {
            var now = speaker?.Output;
            Line("the output is " + (now?.ToString() ?? "none"));
            if (now != null) outputs.Keep(now.Id, now.Name, shape);
        }, outputs);
        using var screen = new BoxScreen(wish, Line);
        screen.Changed += () =>
        {
            Line(screen.State + " " + screen.Display);
            sound.Use(screen.Display, output, most);
            sound.Play(screen.Display == null ? null : tone);
            if (screen.Display == null && tone.Calls > 0) Line(tone.Said());
        };
        screen.Start();
        if (args[3] == "none") Thread.Sleep(TimeSpan.FromSeconds(seconds));
        else
        {
            var stream = new Saved(args[3]);
            screen.Show(stream);
            stream.Give(screen, 60, seconds);
            Line(screen.Numbers().ToString());
        }
        string device = sound.Device;
        Line("played on " + (device ?? "nothing"));
        sound.Play(null);
        Line(tone.Said());
        return device != null ? 0 : 1;
    }
}
