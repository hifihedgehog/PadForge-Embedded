// The settings of the box's own display, as pages on that display: how far the
// picture stays away from its edges, the resolution, the socket when both have a
// display, whether the box's keyboard and mouse go to a PC whose picture is
// shown, a line of numbers over that picture, and whether the box uses a display
// at all. PadForge has none of them, since on a PC they are Windows' matter.
// ScreenSettings.cs keeps them. The page of the sound has the output as well, and
// what PadForge's own watch window has for it (Views/WatchSoundSettings.xaml).
// What takes a mouse there, as the bands of the equalizer, is on the page in a
// browser alone.
//
// Another resolution or socket may show nothing, and then nobody can read a page
// that would undo it. So it is tried first, and the one before comes back by
// itself after a while, as Windows does it.
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine.Sound;
using SkiaSharp;

namespace BoxModel;

/// <param name="shapes">How the user wants to hear each output.</param>
internal sealed class ScreenSetup(ScreenSettings settings, ScreenShapes shapes) : IScreenPart
{
    internal const string Entry = "setup";

    /// <summary>So long another resolution stands without a yes, which is
    /// Windows' time.</summary>
    internal const int TrialMs = 15_000;

    /// <summary>One press of the D-pad on the page of the edges, and how far the
    /// display hardware can move them, in pixels.</summary>
    internal const int Step = 2, Most = 100;

    private enum Up { None, Menu, Edges, Modes, Sound, Tries, Refused, Off }

    private const string EdgesId = "edges", ModesId = "modes", SocketId = "socket", KeysId = "keys", NumbersId = "numbers", HdrId = "hdr", OffId = "off", No = "no", Yes = "yes", Automatic = "automatic",
        SoundId = "sound", OutputId = "output", ChannelsId = "channels", EqId = "eq", CrossfeedId = "crossfeed", LimiterId = "limiter";

    // By CrossfeedStage's levels. Jan Meier is a name.
    private static readonly string[] s_crossfeeds =
    [
        "Pad_Audio_Crossfeed_Off", "Pad_Audio_Crossfeed_Low", "Pad_Audio_Crossfeed_Middle", "Pad_Audio_Crossfeed_High", "Pad_Audio_Crossfeed_LowEasy",
        "Pad_Audio_Crossfeed_MiddleEasy", "Pad_Audio_Crossfeed_HighEasy", "Jan Meier", "Pad_Audio_Crossfeed_Bs2bDefault", "Pad_Audio_Crossfeed_Custom",
    ];

    private static ScreenHint[] List => [new(OskInput.South, ScreenWords.Select), new(OskInput.East, ScreenWords.Back)];

    private Up _up, _from;
    private int _asks; // each question of its own begins with Cancel
    private ScreenFrame _corner;
    /// <summary>Which rate each size on the page would get.</summary>
    private readonly Dictionary<(int, int), int> _rates = new();

    // What is tried: the mode, or the socket with a display of its own.
    private int _turn; // the display that was on before
    private ScreenMode _mode;
    private string _socket, _before;
    private bool _came;

    public IEnumerable<ScreenRow> Entries(ScreenFacts f) => [new(Entry, ScreenWords.Of("Settings_Title"))];

    public void Open(string entry, ScreenFacts f, long now) => _up = Up.Menu;

    public void Close()
    {
        settings.Drop();
        _up = Up.None;
    }

    public void Dispose() => shapes.Dispose();

    public ScreenPage Page(ScreenFacts f, long now)
    {
        if (f.Display is not { } on) return null;
        if (_up == Up.Tries) Watch(on, now);
        return _up switch
        {
            Up.Menu => Menu(f, on),
            Up.Edges => Edges(),
            Up.Modes => Modes(f, on),
            Up.Sound => Sound(f),
            Up.Tries when !_came => new ScreenPage("changing", ScreenGround.Full, ScreenWords.Own("Set_Changing")) { Busy = true },
            Up.Tries => Question(on, now),
            Up.Refused => new ScreenPage("refused", ScreenGround.Full, ScreenWords.Own("Set_Refused"))
            {
                Line = _socket == null ? ScreenWords.Own("Set_Refused_Mode_Format", Name(_mode)) : ScreenWords.Own("Set_Refused_Socket_Format", _socket),
                Rows = [new(No, ScreenWords.Back)], Hints = [new(OskInput.South, ScreenWords.Back)],
            },
            Up.Off => new ScreenPage("unused " + _asks, ScreenGround.Full, ScreenWords.Own("Set_Off_Title"))
            {
                Line = ScreenWords.Own("Set_Off_Line"),
                Rows = [new(No, ScreenWords.Cancel), new(Yes, ScreenWords.Own("Set_Off_Yes"))], Hints = [new(OskInput.South, ScreenWords.Select), new(OskInput.East, ScreenWords.Cancel)],
            },
            _ => null,
        };
    }

    // The pages.

    private ScreenPage Menu(ScreenFacts f, ScreenDisplay on)
    {
        var kept = settings.Kept;
        var rows = new List<ScreenRow>
        {
            new(EdgesId, ScreenWords.Own("Set_Edges")) { Value = (kept.Left, kept.Top, kept.Right, kept.Bottom) == default ? "" : ScreenWords.Own("Set_Edges_Moved") },
            new(ModesId, ScreenWords.Of("Watch_Resolution")) { Value = Name(ModeOf(on)) },
        };
        if (Other(f, on) is { Socket.Length: > 0 } other) rows.Add(new(SocketId, ScreenWords.Own("Set_Socket_Format", other.Socket)) { Value = other.Name });
        if (on.Hdr) rows.Add(new(HdrId, ScreenWords.Of("Box_RemotePlay_Hdr"), ScreenRowKind.Switch) { On = settings.Hdr, Less = settings.Hdr, More = !settings.Hdr });
        rows.Add(new(SoundId, ScreenWords.Of("Watch_SoundSettings")));
        rows.Add(new(KeysId, ScreenWords.Own("Set_Keys"), ScreenRowKind.Switch) { On = settings.Keys, Less = settings.Keys, More = !settings.Keys });
        rows.Add(new(NumbersId, ScreenWords.Own("Set_Numbers"), ScreenRowKind.Switch) { On = kept.Numbers, Less = kept.Numbers, More = !kept.Numbers });
        rows.Add(new(OffId, ScreenWords.Own("Set_Off")));
        return new ScreenPage("setup", ScreenGround.Full, ScreenWords.Of("Settings_Title")) { Line = on.Name.Length > 0 ? ScreenWords.Own("Set_On_Format", on.Name, on.Socket) : on.Socket, Rows = rows, Hints = List };
    }

    private ScreenPage Edges()
    {
        var w = settings.Wish;
        bool first = _corner == ScreenFrame.TopLeft;
        return new ScreenPage(first ? "edges" : "edges 2", ScreenGround.Full, ScreenWords.Own("Set_Edges"))
        {
            Frame = _corner,
            Line = first ? ScreenWords.Own("Set_Edges_First_Format", Text(w.Left), Text(w.Top)) : ScreenWords.Own("Set_Edges_Second_Format", Text(w.Right), Text(w.Bottom)),
            Hints = [new(OskInput.Dpad, ScreenWords.Own("Hint_Move")), new(OskInput.South, first ? ScreenWords.Own("Hint_Next") : ScreenWords.Of("Common_Save")), new(OskInput.East, first ? ScreenWords.Cancel : ScreenWords.Back)],
        };
    }

    private ScreenPage Modes(ScreenFacts f, ScreenDisplay on)
    {
        var (kept, now) = (settings.Kept, ModeOf(on));
        var rows = new List<ScreenRow>();
        if (f.Offer.Modes.Count > 0) rows.Add(new(Automatic, ScreenWords.Of("Watch_Automatic")) { Value = Name(f.Offer.Modes[0]) });
        foreach (var size in Sizes(f))
        {
            int at = RateOf(size, now);
            rows.Add(new(Id(size.Key), $"{size.Key.Item1} x {size.Key.Item2}", ScreenRowKind.Choice) { Value = Rate(size.Value[at]), Less = at > 0, More = at < size.Value.Count - 1 });
        }
        return new ScreenPage("modes", ScreenGround.Full, ScreenWords.Of("Watch_Resolution"))
        {
            Line = ScreenWords.Own("Set_Resolution_Line"), Rows = rows, Picked = kept.Width == 0 ? Automatic : Id((now.Width, now.Height)), Hints = List,
        };
    }

    private ScreenPage Sound(ScreenFacts f)
    {
        var outputs = Outputs(f);
        int at = outputs.FindIndex(o => o.Id == settings.Kept.Output);
        var rows = new List<ScreenRow>
        {
            Choice(OutputId, "Pad_RumbleAudio_OutputDevice", outputs[at].Name, at, outputs.Count),
            Choice(ChannelsId, "Watch_Channels", ScreenOutputs.NameOf(settings.Channels, ScreenWords.Of), Array.IndexOf(ScreenOutputs.Channels, settings.Channels), ScreenOutputs.Channels.Length),
        };
        if (f.Output is { } output)
        {
            var shape = shapes.Of(output.Id);
            if (shape.EqBands.Length > 0) rows.Add(Switch(EqId, "Pad_Audio_Eq", shape.EqEnabled));
            if (output.Channels <= 2) rows.Add(Choice(CrossfeedId, "Pad_Audio_Crossfeed", ScreenWords.Of(s_crossfeeds[shape.CrossfeedLevel]), shape.CrossfeedLevel, s_crossfeeds.Length));
            rows.Add(Switch(LimiterId, "Pad_Audio_Limiter", shape.LimiterEnabled));
        }
        return new ScreenPage("sound", ScreenGround.Full, ScreenWords.Of("Watch_SoundSettings"))
        {
            Line = f.Output == null ? ScreenWords.Of("Watch_Output_None") : ScreenWords.Of("Watch_Output_Format", f.Output.Name), Rows = rows, Hints = List,
        };
    }

    private static ScreenRow Choice(string id, string word, string value, int at, int count)
        => new(id, ScreenWords.Of(word), ScreenRowKind.Choice) { Value = value, Less = at > 0, More = at < count - 1 };

    private static ScreenRow Switch(string id, string word, bool on)
        => new(id, ScreenWords.Of(word), ScreenRowKind.Switch) { On = on, Less = on, More = !on };

    private List<(string Id, string Name)> Outputs(ScreenFacts f) => ScreenOutputs.Choices(f.Outputs, settings.Kept.Output, ScreenWords.Of);

    private ScreenPage Question(ScreenDisplay on, long now)
    {
        long left = Math.Max(0, (settings.Until - now + 999) / 1000);
        string what = _socket == null ? "Set_Keep_Mode" : "Set_Keep_Socket", other = _socket == null ? Name(ModeOf(on)) : _before;
        // Whoever cannot see it yet and presses a button gets the display back
        // that was there before.
        return new ScreenPage("keep " + on.Turn, ScreenGround.Full, ScreenWords.Own(what))
        {
            Line = left == 1 ? ScreenWords.Own(what + "_Second_Format", other) : ScreenWords.Own(what + "_Seconds_Format", other, Text((int)left)),
            Rows = [new(No, ScreenWords.Own("Set_GoBack")), new(Yes, ScreenWords.Own("Set_Keep"))], Picked = No, Sudden = true, Hints = [new(OskInput.South, ScreenWords.Select), new(OskInput.East, ScreenWords.Own("Set_GoBack"))],
        };
    }

    // The presses.

    public void Press(PadKey key, ScreenRow picked, ScreenFacts f, long now)
    {
        if (f.Display is not { } on) return;
        bool accept = key == PadKey.Accept, back = key is PadKey.Back or PadKey.Both;
        int by = key == PadKey.Left ? -1 : key == PadKey.Right ? 1 : 0;
        switch (_up)
        {
            case Up.Edges:
                Move(key);
                break;
            case Up.Tries:
                if (back || accept && picked?.Id == No) Undo();
                else if (accept && picked?.Id == Yes)
                {
                    settings.KeepTried();
                    _up = Up.Menu;
                }
                break;
            case Up.Off when accept && picked?.Id == Yes:
                settings.Keep(settings.Kept with { On = false });
                break;
            case Up.Off or Up.Refused:
                if (back || accept) _up = _up == Up.Off ? Up.Menu : _from;
                break;
            case Up.Modes when back:
                _up = Up.Menu;
                break;
            case Up.Modes when picked?.Id == Automatic:
                if (accept) Try(f, on, default, now);
                break;
            case Up.Modes:
                foreach (var size in Sizes(f))
                {
                    if (Id(size.Key) != picked?.Id) continue;
                    int at = RateOf(size, ModeOf(on));
                    if (accept) Try(f, on, new(size.Key.Item1, size.Key.Item2, size.Value[at]), now);
                    else _rates[size.Key] = Math.Clamp(at + by, 0, size.Value.Count - 1);
                }
                break;
            case Up.Sound when back:
                _up = Up.Menu;
                break;
            case Up.Sound when accept || by != 0:
                Hear(picked?.Id, accept, by, f);
                break;
            case Up.Menu when back:
                _up = Up.None;
                break;
            case Up.Menu when picked?.Id == NumbersId && key is not (PadKey.Up or PadKey.Down):
                settings.Keep(settings.Kept with { Numbers = accept ? !settings.Kept.Numbers : by > 0 });
                break;
            case Up.Menu when picked?.Id == KeysId && key is not (PadKey.Up or PadKey.Down):
                settings.Keep(settings.Kept with { Keys = (accept ? !settings.Keys : by > 0) ? null : false });
                break;
            case Up.Menu when picked?.Id == HdrId && key is not (PadKey.Up or PadKey.Down):
                settings.Keep(settings.Kept with { Hdr = (accept ? !settings.Hdr : by > 0) ? null : false });
                break;
            case Up.Menu when accept:
                switch (picked?.Id)
                {
                    case EdgesId:
                        (_up, _corner) = (Up.Edges, ScreenFrame.TopLeft);
                        settings.Try(settings.Wish);
                        break;
                    case ModesId:
                        _up = Up.Modes;
                        _rates.Clear();
                        break;
                    case SoundId:
                        _up = Up.Sound;
                        break;
                    case SocketId when Other(f, on) is { Socket.Length: > 0 } other:
                        // Another display has other modes and other edges.
                        Begin(on, new ScreenWish { Socket = other.Socket }, now, leaves: on.Socket);
                        (_socket, _before) = (other.Socket, on.Socket);
                        break;
                    case OffId:
                        _up = Up.Off;
                        _asks++;
                        break;
                }
                break;
        }
    }

    /// <summary>A press on the page of the sound. Each is heard at once. Accept goes
    /// on to the next choice and begins again after the last.</summary>
    private void Hear(string row, bool accept, int by, ScreenFacts f)
    {
        int Next(int at, int count) => accept ? (at + 1) % count : Math.Clamp(at + by, 0, count - 1);
        switch (row)
        {
            case OutputId:
                var outputs = Outputs(f);
                settings.Keep(settings.Kept with { Output = outputs[Next(outputs.FindIndex(o => o.Id == settings.Kept.Output), outputs.Count)].Id });
                break;
            case ChannelsId:
                settings.Keep(settings.Kept with { Channels = ScreenOutputs.Channels[Next(Array.IndexOf(ScreenOutputs.Channels, settings.Channels), ScreenOutputs.Channels.Length)] });
                break;
            case EqId when f.Output != null:
                shapes.Change(f.Output, shape => shape.EqEnabled = accept ? !shape.EqEnabled : by > 0);
                break;
            case CrossfeedId when f.Output != null:
                shapes.Change(f.Output, shape => shape.CrossfeedLevel = Next(shape.CrossfeedLevel, s_crossfeeds.Length));
                break;
            case LimiterId when f.Output != null:
                shapes.Change(f.Output, shape => shape.LimiterEnabled = accept ? !shape.LimiterEnabled : by > 0);
                break;
        }
    }

    /// <summary>Moves the corner. Each press shows at once, and the file is
    /// written when both corners are right.</summary>
    private void Move(PadKey key)
    {
        var w = settings.Wish;
        bool first = _corner == ScreenFrame.TopLeft;
        int x = key == PadKey.Left ? -Step : key == PadKey.Right ? Step : 0, y = key == PadKey.Up ? -Step : key == PadKey.Down ? Step : 0;
        if (key == PadKey.Accept)
        {
            if (first) _corner = ScreenFrame.BottomRight;
            else
            {
                settings.KeepTried();
                _up = Up.Menu;
            }
        }
        else if (key is PadKey.Back or PadKey.Both)
        {
            if (!first) _corner = ScreenFrame.TopLeft;
            else Undo();
        }
        else if (first) settings.Try(w with { Left = Math.Clamp(w.Left + x, 0, Most), Top = Math.Clamp(w.Top + y, 0, Most) });
        else settings.Try(w with { Right = Math.Clamp(w.Right - x, 0, Most), Bottom = Math.Clamp(w.Bottom - y, 0, Most) });
    }

    /// <summary>What is kept counts again.</summary>
    private void Undo()
    {
        settings.Drop();
        _up = _up == Up.Tries ? _from : Up.Menu;
    }

    // The trial.

    /// <summary>Tries a mode, or with nothing the box's own choice.</summary>
    private void Try(ScreenFacts f, ScreenDisplay on, ScreenMode mode, long now)
    {
        var target = mode == default ? f.Offer.Modes[0] : mode;
        // The one that is on needs no question.
        if (target == ModeOf(on))
        {
            settings.Keep(settings.Kept with { Width = mode.Width, Height = mode.Height, MilliHertz = mode.MilliHertz });
            _up = Up.Menu;
            return;
        }
        Begin(on, settings.Wish with { Width = mode.Width, Height = mode.Height, MilliHertz = mode.MilliHertz }, now);
        (_mode, _socket) = (target, null);
    }

    private void Begin(ScreenDisplay on, ScreenWish wish, long now, string leaves = null)
    {
        settings.Try(wish, now + TrialMs, leaves);
        (_from, _up, _turn, _came) = (_up, Up.Tries, on.Turn, false);
    }

    /// <summary>Looks whether the display has changed as it was asked to, and
    /// whether the time is over.</summary>
    private void Watch(ScreenDisplay on, long now)
    {
        if (!settings.Tries)
        {
            _up = _from;
            return;
        }
        if (_came || on.Turn == _turn) return;
        // The display refused the mode and took another one, or the socket has
        // nothing any more.
        if (_socket == null ? ModeOf(on) != _mode : on.Socket != _socket)
        {
            settings.Drop();
            _up = Up.Refused;
            return;
        }
        // It took its time, and the user still has all of theirs.
        _came = true;
        settings.Try(settings.Wish, now + TrialMs);
    }

    // The modes.

    private static ScreenMode ModeOf(ScreenDisplay on) => new(on.Width, on.Height, on.MilliHertz);

    private static string Id((int, int) size) => size.Item1 + "x" + size.Item2;

    private static string Text(int number) => number.ToString(CultureInfo.InvariantCulture);

    private static string Rate(int milliHertz) => (milliHertz / 1000.0).ToString("0.##", CultureInfo.InvariantCulture) + " Hz";

    private static string Name(ScreenMode m) => $"{m.Width} x {m.Height}, {Rate(m.MilliHertz)}";

    /// <summary>The sizes, the largest first, and the rates of each from the
    /// slowest up.</summary>
    private static IEnumerable<KeyValuePair<(int, int), List<int>>> Sizes(ScreenFacts f)
        => f.Offer.Modes.GroupBy(m => (m.Width, m.Height)).OrderByDescending(g => (long)g.Key.Width * g.Key.Height).ThenByDescending(g => g.Key.Width)
            .Select(g => new KeyValuePair<(int, int), List<int>>(g.Key, g.Select(m => m.MilliHertz).Distinct().Order().ToList()));

    /// <summary>The rate that was picked for a size on the page. At first that is
    /// the one that is on, or the nearest to 60.</summary>
    private int RateOf(KeyValuePair<(int, int), List<int>> size, ScreenMode on)
    {
        if (_rates.TryGetValue(size.Key, out int at) && at < size.Value.Count) return at;
        int wanted = size.Key == (on.Width, on.Height) ? on.MilliHertz : 60_000;
        return size.Value.IndexOf(size.Value.MinBy(rate => Math.Abs(rate - wanted)));
    }

    /// <summary>The next socket with a display, or nothing.</summary>
    private static (string Socket, string Name) Other(ScreenFacts f, ScreenDisplay on)
    {
        var all = f.Offer.Sockets.ToList();
        int at = all.FindIndex(s => s.Socket == on.Socket);
        return at < 0 || all.Count < 2 ? default : all[(at + 1) % all.Count];
    }
}

/// <summary>A line of numbers over a PC's picture: how many pictures a second
/// the display shows, how long one is on its way, how many bits a second come,
/// and what part of the packets got lost on the way.</summary>
/// <param name="on">Whether it is to be seen.</param>
/// <param name="read">The numbers since the last call, or null without a
/// picture.</param>
internal sealed class ScreenGauge(Func<bool> on, Func<StreamNumbers?> read) : IScreenLayer
{
    internal const int EveryMs = 1000;

    private static readonly SKColor s_ground = new(0, 0, 0, 0xA6), s_ink = SKColors.White;

    private ScreenStage _stage;
    private string _text = "";
    private long _next;
    private (long At, long Bytes, long Packets, long Lost) _before;
    private bool _runs;

    public ScreenRect Place { get; private set; }

    /// <summary>What it says now.</summary>
    internal string Text => Place.Empty ? "" : _text;

    public bool Look(ScreenStage stage, long now)
    {
        // A page over the picture says why it stands still.
        if (!on() || stage.Picture.Empty || stage.Page is { Ground: not ScreenGround.Beside })
        {
            bool was = !Place.Empty;
            (Place, _runs, _text) = (default, false, "");
            return was;
        }
        bool moved = (stage.Width, stage.Height, stage.Unit) != (_stage.Width, _stage.Height, _stage.Unit);
        _stage = stage;
        if (_runs && now < _next) return moved && _text.Length > 0 && Lay();
        if (read() is not { } n) return false;
        var before = _before;
        double seconds = (now - before.At) / 1000.0;
        _before = (now, n.Link.Bytes, n.Link.Packets, n.Link.Lost);
        _next = now + EveryMs;
        // The first look only counts from here on. Another stream begins at
        // nothing again.
        if (!_runs || seconds <= 0 || n.Link.Bytes < before.Bytes)
        {
            _runs = true;
            return false;
        }
        _text = Say(n, (n.Link.Bytes - before.Bytes) * 8 / seconds, n.Link.Packets - before.Packets, n.Link.Lost - before.Lost);
        return Lay();
    }

    /// <summary>The words. The way is half of the time there and back, and then
    /// the time from the last packet of a picture until the display shows it.
    /// How long the PC needs to take and to pack a picture is not in
    /// it. While the PC's screen stands still, no picture comes, and nothing is
    /// known of its way.</summary>
    internal static string Say(in StreamNumbers n, double bits, long packets, long gone)
    {
        // The link's clock has ten million ticks a second (LinkWatchNumbers).
        double way = n.Link.RoundTrip < 0 || n.Screen.MedianMicros == 0 ? -1 : n.Link.RoundTrip / 10_000.0 / 2 + n.Screen.MedianMicros / 1000.0;
        double part = packets + gone <= 0 ? 0 : 100.0 * gone / (packets + gone);
        static string Text(double number, string digits) => number.ToString(digits, CultureInfo.InvariantCulture);
        string pictures = Text(n.Screen.PicturesPerSecond, "0"), rate = Text(bits / 1_000_000, "0.0"), lost = Text(part, "0.0");
        return way < 0 ? ScreenWords.Own("Numbers_NoDelay_Format", pictures, rate, lost) : ScreenWords.Own("Numbers_Format", pictures, Text(way, "0"), rate, lost);
    }

    private bool Lay()
    {
        double u = _stage.Unit, away = 20 * u;
        var text = ScreenPainter.Lay(_text, 19 * u, s_ink, _stage.Width);
        Place = new((int)away, (int)away, (int)Math.Ceiling(text.Width + 28 * u), (int)Math.Ceiling(34 * u));
        return true;
    }

    public void Draw(SKCanvas canvas)
    {
        var r = Place;
        double u = _stage.Unit;
        using var ground = new SKPaint { Color = s_ground, IsAntialias = true };
        canvas.DrawRoundRect(new SKRect(r.X, r.Y, r.X + r.Width, r.Y + r.Height), (float)(10 * u), (float)(10 * u), ground);
        ScreenPainter.Line(canvas, ScreenPainter.Lay(_text, 19 * u, s_ink, _stage.Width), r.X + 14 * u, r.Y + r.Height / 2.0);
    }

    public int Rests(long now) => _runs ? (int)Math.Clamp(_next - now, 0, EveryMs) : int.MaxValue;

    public void Dispose() { }
}
