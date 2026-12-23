// CoreCheck --show LIBS sound STREAM [on SOCKET] [seconds S]: a tone on the
// sound card of the display's socket (model/screen/ScreenSound.cs) while a
// saved stream plays on it, or with STREAM "none" on a black display. It says
// which device plays, how many samples a second the card took and the longest
// it went without asking.
using System.Globalization;
using BoxModel;

static partial class ScreenCheck
{
    sealed class Tone : IScreenSound
    {
        double _at;
        long _first, _last;
        internal long Samples, Longest;
        internal int Calls;

        public void Take(Span<float> samples)
        {
            long now = BoxScreen.Micros();
            if (_first == 0) _first = now;
            else Longest = Math.Max(Longest, now - _last);
            _last = now;
            Calls++;
            Samples += samples.Length;
            for (int i = 0; i + 1 < samples.Length; i += 2)
            {
                samples[i] = samples[i + 1] = (float)(0.1 * Math.Sin(_at));
                _at = (_at + 2 * Math.PI * 440 / 48000) % (2 * Math.PI);
            }
        }

        /// <summary>The buffer's first fill counts as well, so a short run reads
        /// a little above 48,000.</summary>
        internal string Said()
        {
            double span = (_last - _first) / 1e6;
            string s = FormattableString.Invariant($"{Calls} calls, {(span > 0 ? Samples / 2 / span : 0):0} samples a second for each ear, at most {Longest} us between two calls");
            _first = _last = Samples = Longest = 0;
            Calls = 0;
            return s;
        }
    }

    static int Sound(string[] args)
    {
        double seconds = 10;
        var wish = new ScreenWish();
        for (int i = 4; i + 1 < args.Length; i += 2)
        {
            if (args[i] == "on") wish = wish with { Socket = args[i + 1] };
            else if (args[i] == "seconds") seconds = double.Parse(args[i + 1], CultureInfo.InvariantCulture);
            else { Console.WriteLine("what is " + args[i] + "?"); return 2; }
        }
        var tone = new Tone();
        long began = BoxScreen.Micros();
        void Line(string text) => Console.WriteLine((BoxScreen.Micros() - began) / 1000 + " ms: " + text);
        using var sound = new ScreenSound(Line);
        using var screen = new BoxScreen(wish, Line);
        screen.Changed += () =>
        {
            Line(screen.State + " " + screen.Display);
            sound.Play(screen.Display == null ? null : tone, screen.Display);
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
        sound.Play(null, null);
        Line(tone.Said());
        return device != null ? 0 : 1;
    }
}
