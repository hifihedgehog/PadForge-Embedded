// The part of CoreCheck --play that is touch, mouse and keys: what a page does
// at the picture, on its way through the box to the PC (model/PageInput.cs,
// model/PlayTalk.cs).
//
// The PC's end writes down every call that comes out there. It does so from the
// first moment and also after the PC took the right back. A real PC takes its
// hands off then (LinkTalk.Input), and the link would hide a box that still
// sends. What a page may say and how it is read are PadForge's
// (PlayPageInput.Give) and have their tests there. So have the packets and what
// becomes of a call in Windows.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net.WebSockets;
using System.Text;
using BoxModel;
using PadForge.Engine.RemotePlay;
using PadForge.Engine.RemotePlay.Link;

static partial class PlayCheck
{
    /// <summary>What a PC's user would see happen: one line for each
    /// call.</summary>
    sealed class Hands : IPlayInputOutput
    {
        readonly BlockingCollection<string> _done = new();

        public void Move(int x, int y) => _done.Add($"moves {x},{y}");
        public void Point(int x, int y) => _done.Add($"points {x},{y}");

        public void Touch(ReadOnlySpan<PlayTouch> touches)
        {
            foreach (var t in touches) _done.Add($"finger {t.Finger} {t.Phase} {t.X},{t.Y}");
        }

        public void Apply(in PlayInputEvent e) => _done.Add(e.Kind switch
        {
            PlayInputKind.KeyDown or PlayInputKind.KeyUp => $"{e.Kind} {(e.Extended ? "E0 " : "")}{e.Scan:X2}",
            PlayInputKind.Wheel or PlayInputKind.WheelSideways => $"{e.Kind} {(short)e.Code}",
            PlayInputKind.Character => "types " + (char)e.Code,
            _ => $"{e.Kind} {e.Code}",
        });

        /// <summary>All lines up to this one, or those that came before the time
        /// was up.</summary>
        internal string Until(string last, TimeSpan? time = null) => Lines(l => l[^1] == last, time ?? Soon);

        /// <summary>So many lines, sorted: what goes up together has no order.</summary>
        internal string Any(int count) => string.Join(" | ", Lines(l => l.Count == count, Soon).Split(" | ").Order(StringComparer.Ordinal));

        /// <summary>What comes in a time in which the link could have carried it
        /// many times over.</summary>
        internal string Within(int ms) => Lines(_ => false, TimeSpan.FromMilliseconds(ms));

        /// <summary>What was typed.</summary>
        internal string Text(int length, TimeSpan time)
            => string.Concat(Lines(l => l.Count == length, time).Split(" | ").Select(l => l.StartsWith("types ") ? l[6..] : "<" + l + ">"));

        string Lines(Func<List<string>, bool> done, TimeSpan time)
        {
            var lines = new List<string>();
            var clock = Stopwatch.StartNew();
            while (lines.Count == 0 || !done(lines))
            {
                var left = time - clock.Elapsed;
                if (!_done.TryTake(out string line, left > TimeSpan.Zero ? left : TimeSpan.Zero)) break;
                lines.Add(line);
            }
            return lines.Count == 0 ? "nothing" : string.Join(" | ", lines);
        }
    }

    const string AllowedToo = """{"type":"allowed","pc":"PC","input":true}""";

    /// <summary>A page that watches, with a PC that writes down what comes. The
    /// PC has said this, and the page has heard it.</summary>
    static async Task<(Page, Pc, Hands)> Watch(string says = AllowedToo, CancellationToken stop = default, CancellationToken signedOut = default)
    {
        var page = await Page.Open(stop: stop, signedOut: signedOut);
        await page.Say("""{"type":"ask","name":"Phone","pad":"p1"}""");
        var pc = Opened();
        pc.Next();
        var hands = new Hands();
        pc.Talk.Input = hands;
        if (says != null) Tell(pc, page, says);
        return (page, pc, hands);
    }

    /// <summary>The PC says something, and the page has it.</summary>
    static string Tell(Pc pc, Page page, string says)
    {
        pc.Talk.Say(says);
        return Heard(page);
    }

    /// <summary>The next the page hears. Behind the first word that lets it
    /// have a pad come the pads to pick from, which count for nothing
    /// here.</summary>
    static string Heard(Page page)
    {
        string heard = page.Next();
        return heard.Contains("choices") ? page.Next() : heard;
    }

    /// <summary>A finger, a button and a key go down and stay there.</summary>
    static async Task Press(Page page)
    {
        await page.Say("""{"type":"touch","at":[[2,0,30,40]]}""");
        await page.Say("""{"type":"button","button":2,"on":true}""");
        await page.Say("""{"type":"key","code":"KeyW","on":true}""");
    }

    const string Pressed = "finger 2 Down 30,40 | ButtonDown 3 | KeyDown 11", Released = "ButtonUp 3 | KeyUp 11 | finger 2 Cancel 30,40";

    static async Task WhatThePcDoes()
    {
        var (page, pc, hands) = await Watch();
        async Task Does(string what, string says, string wanted)
        {
            await page.Say(says);
            Is(what, hands.Until(wanted.Split(" | ")[^1]), wanted);
        }
        await Does("two fingers go down, each at its place", """{"type":"touch","at":[[0,0,1000,2000],[1,0,60000,50000]]}""",
            "finger 0 Down 1000,2000 | finger 1 Down 60000,50000");
        await Does("they move, to the edges", """{"type":"touch","at":[[0,1,0,0],[1,1,65535,65535]]}""", "finger 0 Move 0,0 | finger 1 Move 65535,65535");
        await Does("one goes up, and the other one is canceled", """{"type":"touch","at":[[0,2,10,20],[1,3,65535,65535]]}""",
            "finger 0 Up 10,20 | finger 1 Cancel 65535,65535");
        await Does("the pointer goes to a place", """{"type":"mouse","x":32768,"y":16384}""", "points 32768,16384");
        await Does("a button goes down there", """{"type":"button","button":0,"on":true}""", "points 32768,16384 | ButtonDown 1");
        await page.Say("""{"type":"button","button":0,"on":false}""");
        Is("and up, where a newer link says the place once more", hands.Until("ButtonUp 1") is "ButtonUp 1" or "points 32768,16384 | ButtonUp 1");
        await Does("the mouse moves by its own counts", """{"type":"mouse","dx":7,"dy":-5}""", "moves 7,-5");
        await Does("its wheel turns away from the user", """{"type":"wheel","x":0,"y":120}""", "Wheel 120");
        await Does("and to the left", """{"type":"wheel","x":-240,"y":0}""", "WheelSideways -240");
        await Does("a key goes down, by its place", """{"type":"key","code":"KeyA","on":true}""", "KeyDown 1E");
        await Does("it repeats", """{"type":"key","code":"KeyA","on":true}""", "KeyDown 1E");
        await Does("and goes up", """{"type":"key","code":"KeyA","on":false}""", "KeyUp 1E");
        await Does("a key that shares its place with one of the number pad", """{"type":"key","code":"ArrowLeft","on":true}""", "KeyDown E0 4B");
        await Does("and goes up", """{"type":"key","code":"ArrowLeft","on":false}""", "KeyUp E0 4B");
        await Does("text", """{"type":"text","text":"Ab c"}""", "types A | types b | types   | types c");

        foreach (string says in new[]
        {
            """{"type":"touch","at":[[3,0,1,1]]}""", """{"type":"button","button":1,"on":true}""", """{"type":"text","text":"xy"}""",
            """{"type":"button","button":1,"on":false}""", """{"type":"touch","at":[[3,2,2,2]]}""", """{"type":"mouse","dx":1,"dy":0}""",
            """{"type":"key","code":"Space","on":true}""", """{"type":"wheel","x":0,"y":-120}""", """{"type":"key","code":"Space","on":false}""",
        })
            await page.Say(says);
        Is("all of it in one go keeps its order", hands.Until("KeyUp 39"),
            "finger 3 Down 1,1 | ButtonDown 2 | types x | types y | ButtonUp 2 | finger 3 Up 2,2 | moves 1,0 | KeyDown 39 | Wheel -120 | KeyUp 39");

        // The link leaves places out that are old when it can send again.
        await page.Say("""{"type":"touch","at":[[0,0,0,9]]}""");
        for (int i = 1; i <= 240; i++) await page.Say($$"""{"type":"touch","at":[[0,1,{{i * 100}},9]]}""");
        await page.Say("""{"type":"touch","at":[[0,2,24000,9]]}""");
        string[] path = hands.Until("finger 0 Up 24000,9").Split(" | ");
        int[] places = path.Select(l => int.TryParse(l.Split(' ')[^1].Split(',')[0], out int x) ? x : -1).ToArray();
        Is($"a finger that is drawn along 240 places ends at the last one and never goes back ({path.Length} lines)",
            path[0] == "finger 0 Down 0,9" && path[^1] == "finger 0 Up 24000,9" && places.Zip(places.Skip(1)).All(p => p.First <= p.Second));

        // A phone's network can hold the page's messages back and then give them
        // all at once.
        await page.Say("""{"type":"key","code":"ControlLeft","on":true}""");
        hands.Until("KeyDown 1D");
        for (int i = 0; i < 200; i++) await page.Say("""{"type":"wheel","x":0,"y":12}""");
        await page.Say("""{"type":"button","button":0,"on":true}""");
        await page.Say("""{"type":"button","button":0,"on":false}""");
        await page.Say("""{"type":"key","code":"ControlLeft","on":false}""");
        string[] turned = hands.Until("KeyUp 1D").Split(" | ");
        int steps = turned.TakeWhile(l => l.StartsWith("Wheel ")).Count();
        Is($"200 steps of a wheel in one go, with Ctrl down and a click behind them ({steps} came, {turned.Take(steps).Sum(l => int.Parse(l[6..]))} units)",
            turned.Take(steps).Sum(l => int.Parse(l[6..])) == 2400 && string.Join(" | ", turned.Skip(steps)) == "ButtonDown 1 | ButtonUp 1 | KeyUp 1D");

        // A PC that is still at the page's last message.
        var busy = new ManualResetEventSlim();
        pc.Talk.MessageArrived = _ => busy.Wait(Soon);
        await page.Say("""{"type":"view","view":{}}""");
        await Does("a key waits for no message in front of it", """{"type":"key","code":"KeyA","on":true}""", "KeyDown 1E");
        busy.Set();
        page.Dispose();
    }

    static async Task WhoMayNot()
    {
        var (page, pc, hands) = await Watch(null);
        async Task Everything()
        {
            foreach (string says in new[]
            {
                """{"type":"touch","at":[[0,0,5,6]]}""", """{"type":"mouse","dx":3,"dy":4}""", """{"type":"button","button":0,"on":true}""",
                """{"type":"wheel","x":0,"y":120}""", """{"type":"key","code":"KeyA","on":true}""", """{"type":"text","text":"a"}""", """{"type":"mouse","x":7,"y":8}""",
            })
                await page.Say(says);
        }
        async Task Nothing(string what)
        {
            await Everything();
            Is(what, hands.Within(250), "nothing");
        }
        await Nothing("a PC that has not said a word yet does nothing of all that");
        Tell(pc, page, """{"type":"waiting","pc":"PC","seconds":60}""");
        await Nothing("nor one that still asks its user");
        Tell(pc, page, """{"type":"allowed","pc":"PC"}""");
        await Nothing("nor one that lets the page watch and says nothing of this");
        Tell(pc, page, """{"type":"allowed","pc":"PC","input":false}""");
        await Nothing("nor one that says no");
        Tell(pc, page, """{"type":"input","on":"true"}""");
        await Nothing("nor one that says neither yes nor no");
        Tell(pc, page, """{"type":"input","on":true}""");
        await page.Say("""{"type":"touch","at":[[0,1,9,9]]}""");
        await Everything();
        Is("it does all of it once it says yes, and nothing of what was before", hands.Until("points 7,8"),
            "finger 0 Down 5,6 | moves 3,4 | ButtonDown 1 | Wheel 120 | KeyDown 1E | types a | points 7,8");
        Tell(pc, page, """{"type":"waiting","pc":"PC","seconds":60}""");
        Is("a PC that asks its user again lets go", hands.Any(3), "ButtonUp 1 | KeyUp 1E | finger 0 Cancel 5,6");
        await Nothing("and does nothing until it is allowed once more");
        page.Dispose();
    }

    static async Task WhatIsTakenBack()
    {
        var (page, pc, hands) = await Watch();
        async Task Takes(string who, Func<Task> off, Func<Task> on)
        {
            await Press(page);
            Is(who + ": a finger, a button and a key are down", hands.Until("KeyDown 11"), Pressed);
            var clock = Stopwatch.StartNew();
            await off();
            Is("all of it goes up", hands.Any(3), Released);
            Is($"at once ({clock.ElapsedMilliseconds} ms)", clock.ElapsedMilliseconds < 700);
            await page.Say("""{"type":"touch","at":[[2,1,31,41]]}""");
            await page.Say("""{"type":"key","code":"KeyW","on":true}""");
            Is("and nothing more happens", hands.Within(250), "nothing");
            await on();
            await Press(page);
            Is("until it may again, and then the same finger goes down anew", hands.Until("KeyDown 11"), Pressed);
            await page.Say("""{"type":"letGo"}""");
            Is("the page lets go", hands.Any(3), Released);
        }
        Task Says(string news)
        {
            Is("the page hears " + news, Tell(pc, page, news), news);
            return Task.CompletedTask;
        }
        async Task Rests(bool on)
        {
            await page.Say($$"""{"type":"rest","on":{{(on ? "true" : "false")}}}""");
            pc.Next();
        }
        await Takes("a PC that takes the right back", () => Says("""{"type":"input","on":false}"""), () => Says("""{"type":"input","on":true}"""));
        await Takes("a page that nobody looks at", () => Rests(true), () => Rests(false));
        page.Dispose();
    }

    static async Task ASecond()
    {
        var (page, _, hands) = await Watch();
        async Task<long> UntilUp()
        {
            var clock = Stopwatch.StartNew();
            return hands.Until("KeyUp 11", TimeSpan.FromSeconds(6)) == "KeyUp 11" ? clock.ElapsedMilliseconds : -1;
        }
        async Task Holds(string what, int times, int apart, string word)
        {
            await page.Say("""{"type":"key","code":"KeyW","on":true}""");
            Is(what + ": a key is down", hands.Until("KeyDown 11"), "KeyDown 11");
            for (int i = 0; i < times; i++)
            {
                await Task.Delay(apart);
                await page.Say(word);
            }
            Is($"it still is, {times * apart} ms later", hands.Within(1), "nothing");
            long ms = await UntilUp();
            Is($"and a second after the page's last word it is up ({ms} ms)", ms is > 800 and < 2500);
            Is("and the page is told", Heard(page), """{"type":"released"}""");
        }
        await Holds("a page that falls silent", 0, 0, null);
        await Holds("a page that says so four times a second", 9, 250, """{"type":"hold"}""");
        await Holds("a page that says something else", 5, 300, """{"type":"view","view":{}}""");

        await Press(page);
        hands.Until("KeyDown 11");
        await page.Say("""{"type":"letGo"}""");
        await page.Say("""{"type":"mouse","dx":5,"dy":0}""");
        string lines = hands.Until("moves 5,0");
        Is("everything goes up at the page's word, and the mouse's next motion is not lost", string.Join(" | ", lines.Split(" | ").Order(StringComparer.Ordinal)),
            "ButtonUp 3 | KeyUp 11 | finger 2 Cancel 30,40 | moves 5,0");
        page.Dispose();
    }

    static async Task EveryEnd()
    {
        foreach (var (what, end) in new (string, Func<Page, Pc, CancellationTokenSource, CancellationTokenSource, Task>)[]
        {
            ("a page that closes", (page, _, _, _) => page.Own.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, default)),
            ("a page that is torn off", (page, _, _, _) => { page.Dispose(); return Task.CompletedTask; }),
            ("a page that leaves", (page, _, _, _) => page.Say("""{"type":"leave"}""")),
            ("a page that says too much", (page, _, _, _) => page.Own.SendAsync(new byte[33 * 1024], WebSocketMessageType.Text, true, default)),
            ("a browser that a new access code signs out", (_, _, _, signedOut) => signedOut.CancelAsync()),
            ("a box that stops", (_, _, stop, _) => stop.CancelAsync()),
            ("a PC that ends it", (_, pc, _, _) => { pc.Talk.End("""{"type":"ended","why":"stopped","seconds":0}"""); return Task.CompletedTask; }),
        })
        {
            using var stop = new CancellationTokenSource();
            using var signedOut = new CancellationTokenSource();
            var (page, pc, hands) = await Watch(stop: stop.Token, signedOut: signedOut.Token);
            await Press(page);
            Is(what + ": a finger, a button and a key are down", hands.Until("KeyDown 11"), Pressed);
            var clock = Stopwatch.StartNew();
            await end(page, pc, stop, signedOut);
            Is("all of it goes up", hands.Any(3), Released);
            Is($"at once ({clock.ElapsedMilliseconds} ms)", clock.ElapsedMilliseconds < 700);
            try { await Press(page); }
            catch (Exception e) when (e is WebSocketException or ObjectDisposedException or InvalidOperationException or IOException or OperationCanceledException) { }
            Is("and nothing more happens", hands.Within(200), "nothing");
            page.Dispose();
        }
    }

    static async Task WhatIsNoInput()
    {
        // Half of a pair that makes one character, in JSON's own spelling.
        string half = (char)92 + "ud83d";
        var (page, _, hands) = await Watch();
        foreach (string says in new[]
        {
            """{"type":"touch"}""", """{"type":"touch","at":{}}""", """{"type":"touch","at":[]}""", """{"type":"touch","at":[1,null,"x",[],[0],[0,0,1],[0,0,1,1,1]]}""",
            """{"type":"touch","at":[[10,0,1,1],[-1,0,1,1],[255,0,1,1],[4294967296,0,1,1],[1.5,0,1,1],["0",0,1,1]]}""", """{"type":"touch","at":[[0,4,1,1],[0,-1,1,1],[0,null,1,1]]}""",
            """{"type":"touch","at":[[0,1,1,1],[1,2,1,1],[2,3,1,1]]}""",
            """{"type":"mouse"}""", """{"type":"mouse","x":1}""", """{"type":"mouse","x":"1","y":"2"}""", """{"type":"mouse","dx":1}""", """{"type":"mouse","dx":1e99,"dy":1e99}""",
            """{"type":"button"}""", """{"type":"button","button":5,"on":true}""", """{"type":"button","button":-1,"on":true}""", """{"type":"button","button":0}""",
            """{"type":"button","button":0,"on":1}""", """{"type":"button","button":0,"on":false}""",
            """{"type":"wheel"}""", """{"type":"wheel","x":0,"y":0}""", """{"type":"wheel","y":"120"}""",
            """{"type":"key","on":true}""", """{"type":"key","code":"KeyAA","on":true}""", """{"type":"key","code":30,"on":true}""", """{"type":"key","code":"","on":true}""",
            """{"type":"key","code":"KeyA"}""", """{"type":"key","code":"KeyA","on":false}""", """{"type":"key","code":"KeyA","on":"true"}""",
            """{"type":"text"}""", """{"type":"text","text":5}""", """{"type":"text","text":""}""", $$"""{"type":"text","text":"{{half}}"}""",
            """{"type":"hold","on":true}""", """{"type":"letGo"}""", """{"type":"TOUCH","at":[[0,0,1,1]]}""", """{"on":true}""", "{}", "no JSON", "[1]",
        })
            await page.Say(says);
        await page.Say("""{"type":"key","code":"KeyB","on":true}""");
        Is("a page that sends what is no input: only the key behind it goes down, and the talk goes on", hands.Until("KeyDown 30"), "KeyDown 30");
        await page.Say("""{"type":"key","code":"KeyB","on":false}""");
        hands.Until("KeyUp 30");

        await page.Say("""{"type":"mouse","x":-70000,"y":70000}""");
        await page.Say("""{"type":"mouse","x":40,"y":50}""");
        string places = hands.Until("points 40,50");
        Is("a place outside of the picture never comes out of the box", places is "points 40,50" or "points 0,65535 | points 40,50");
        await page.Say("""{"type":"touch","at":[""" + string.Join(",", Enumerable.Range(0, 11).Select(i => $"[{i},0,{i},1]")) + "]}");
        Is("of eleven fingers ten go down", hands.Until("finger 9 Down 9,1"), string.Join(" | ", Enumerable.Range(0, 10).Select(i => $"finger {i} Down {i},1")));
        await page.Say("""{"type":"letGo"}""");
        hands.Any(10);

        string all = string.Concat(Enumerable.Range(0, 16_000).Select(i => (char)('!' + i % 89)));
        var clock = Stopwatch.StartNew();
        await page.Say(new System.Text.Json.Nodes.JsonObject { ["type"] = "text", ["text"] = all }.ToJsonString());
        await page.Say("""{"type":"key","code":"Enter","on":true}""");
        string typed = hands.Text(all.Length, TimeSpan.FromSeconds(60));
        Is($"a text of 16,000 characters comes whole and in its order ({clock.ElapsedMilliseconds} ms)", typed == all);
        Is("and Enter behind it", hands.Until("KeyDown 1C"), "KeyDown 1C");
        page.Dispose();

        using (var early = await Page.Open(talk: () => throw new InvalidOperationException("a page that has not asked got a talk")))
        {
            await early.Say("""{"type":"key","code":"KeyA","on":true}""");
            Is("a page that sends a key before it asks: the line drops", early.Next(), "dropped");
            Is("and the box is done with it", await early.Done());
        }
    }

    /// <summary>What the PC says of the right goes on as it came, and a page that
    /// comes back is told again.</summary>
    static async Task WhatThePageHearsOfIt()
    {
        var (page, pc, hands) = await Watch(null);
        const string allowed = """{"type":"allowed","input":true,"pc":"PC","seconds":0,"resume":"r7","view":{"sound":true}}""";
        // The pad is the box's own.
        const string heard = """{"type":"allowed","input":true,"pc":"PC","seconds":0,"resume":"r7","view":{"sound":true},"pad":"p1"}""";
        Is("allowed, with the right to control the PC", Tell(pc, page, allowed), heard);
        foreach (string says in new[] { """{"type":"input","on":false}""", """{"type":"pointer","shown":true}""", """{"type":"input","on":true}""", """{"type":"pointer","shown":false,"later":[1]}""" })
            Is("the page hears " + says, Tell(pc, page, says), says);
        page.Dispose();
        await pc.End();

        using var again = await Page.Open();
        await again.Say("""{"type":"ask","name":"Phone","pad":"p1","resume":"r7"}""");
        pc = Opened();
        Is("a page that comes back asks with its resume", pc.Next().Contains("\"resume\":\"r7\""));
        pc.Talk.Input = hands = new Hands();
        await again.Say("""{"type":"key","code":"KeyA","on":true}""");
        Is("what it could do before counts no more", hands.Within(250), "nothing");
        Is("it is told the right again", Tell(pc, again, allowed), heard);
        await again.Say("""{"type":"key","code":"KeyA","on":true}""");
        Is("and then it counts", hands.Until("KeyDown 1E"), "KeyDown 1E");
    }

    // The rule by itself, against a clock that this check turns

    /// <summary>Time that passes when it is told to.</summary>
    sealed class Clock : TimeProvider
    {
        readonly List<Alarm> _alarms = new();
        long _ms;

        internal int Alarms => _alarms.Count(a => a.At != long.MaxValue);
        public override long TimestampFrequency => 1000;
        public override long GetTimestamp() => _ms;

        public override ITimer CreateTimer(TimerCallback callback, object state, TimeSpan dueTime, TimeSpan period)
        {
            var alarm = new Alarm(this, () => callback(state));
            alarm.Change(dueTime, period);
            _alarms.Add(alarm);
            return alarm;
        }

        internal void Pass(int ms)
        {
            for (; ms > 0; ms--)
            {
                _ms++;
                foreach (var alarm in _alarms.ToArray()) alarm.Ring();
            }
        }

        sealed class Alarm(Clock clock, Action rings) : ITimer
        {
            internal long At = long.MaxValue;

            public bool Change(TimeSpan dueTime, TimeSpan period)
            {
                At = dueTime == Timeout.InfiniteTimeSpan ? long.MaxValue : clock._ms + (long)dueTime.TotalMilliseconds;
                return true;
            }

            internal void Ring()
            {
                if (clock._ms < At) return;
                At = long.MaxValue;
                rings();
            }

            public void Dispose() => clock._alarms.Remove(this);
            public ValueTask DisposeAsync() { Dispose(); return ValueTask.CompletedTask; }
        }
    }

    static void TheRule()
    {
        var clock = new Clock();
        var way = new Hands();
        int told = 0;
        var input = new PageInput(way, () => told++, clock);
        var key = new PlayInputEvent(PlayInputKind.KeyDown, false, 0, 0x1E);
        var up = key with { Kind = PlayInputKind.KeyUp };
        string Said() => way.Within(0);
        // The motion of no length is behind each release (PageInput.ReleaseAll).
        const string everything = "ReleaseAll 0 | moves 0,0";

        input.Apply(key);
        input.Touch([new PlayTouch(0, PlayTouchPhase.Down, 1, 2)]);
        input.Move(1, 1);
        input.Point(1, 1);
        clock.Pass(3000);
        Is("nothing passes before the PC has allowed it, and no clock runs", (Said(), clock.Alarms) == ("nothing", 0));

        input.Allowed = true;
        input.Apply(key);
        Is("a key passes", Said(), "KeyDown 1E");
        clock.Pass(999);
        Is("999 ms without a word", Said(), "nothing");
        clock.Pass(1);
        Is("a second without a word", Said(), everything);
        clock.Pass(3000);
        Is("one time", Said(), "nothing");
        Is("and the page is told once", told == 1);
        input.Apply(up);
        Is("an up of what is not down any more", Said(), "nothing");

        input.Apply(key);
        clock.Pass(600);
        input.Hold();
        clock.Pass(600);
        input.Hold();
        clock.Pass(999);
        Is("a word starts the second anew", Said(), "KeyDown 1E");
        clock.Pass(1);
        Is("each time in full", Said(), everything);

        input.Apply(key);
        input.Apply(up);
        clock.Pass(3000);
        Is("a page that holds nothing has all the time", Said(), "KeyDown 1E | KeyUp 1E");
        input.LetGo();
        input.Allowed = false;
        input.Allowed = true;
        input.Rests = true;
        input.Rests = false;
        Is("and nothing goes up that is not down", Said(), "nothing");

        PlayInputEvent Wheel(int units, bool sideways = false)
            => new(sideways ? PlayInputKind.WheelSideways : PlayInputKind.Wheel, false, unchecked((ushort)(short)units), 0);
        input.Apply(Wheel(120));
        Is("a wheel's first step goes at once", Said(), "Wheel 120");
        for (int i = 0; i < 5; i++) input.Apply(Wheel(-12));
        input.Apply(Wheel(30, sideways: true));
        Is("those right behind it wait", Said(), "nothing");
        clock.Pass(15);
        Is("and are added up", Said(), "Wheel -60 | WheelSideways 30");
        input.Apply(Wheel(7));
        clock.Pass(15);
        Is("again and again", Said(), "Wheel 7");
        clock.Pass(15);
        input.Apply(Wheel(120));
        input.Apply(Wheel(120));
        input.Apply(key);
        input.Apply(Wheel(24));
        input.Touch([new PlayTouch(4, PlayTouchPhase.Down, 1, 2)]);
        input.Apply(Wheel(36));
        input.LetGo();
        Is("a key, a finger and the end of what is held come behind them", Said(),
            "Wheel 120 | Wheel 120 | KeyDown 1E | Wheel 24 | finger 4 Down 1,2 | Wheel 36 | " + everything);
        for (int i = 0; i < 3; i++) input.Apply(Wheel(30000));
        clock.Pass(15);
        Is("more than one step can say is as much as it can", Said(), "Wheel 32767");
        input.Apply(Wheel(1));
        input.Allowed = false;
        input.Allowed = true;
        clock.Pass(1000);
        Is("what waits when the right is taken back is dropped, and no clock runs", (Said(), clock.Alarms) == ("nothing", 0));

        var letter = new PlayInputEvent(PlayInputKind.Character, false, 'a', 0);
        input.Apply(letter);
        input.LetGo();
        input.Rests = true;
        input.Rests = false;
        Is("a page that lets go types its text to the end", Said(), "types a");
        input.Allowed = false;
        input.Allowed = true;
        Is("a right that is taken back ends it, though nothing is down", Said(), everything);
        input.Allowed = false;
        input.Allowed = true;
        Is("once", Said(), "nothing");

        input.Touch([new PlayTouch(4, PlayTouchPhase.Down, 1, 2)]);
        clock.Pass(500);
        input.Touch([new PlayTouch(4, PlayTouchPhase.Up, 1, 2), new PlayTouch(5, PlayTouchPhase.Down, 3, 4)]);
        Is("one finger after the other", Said(), "finger 4 Down 1,2 | finger 4 Up 1,2 | finger 5 Down 3,4");
        input.Hold();
        clock.Pass(1000);
        Is("the last of them holds the second", Said(), everything);

        input.Apply(key);
        input.Rests = true;
        Is("a page that nobody looks at lets go", Said(), "KeyDown 1E | " + everything);
        input.Allowed = false;
        input.Allowed = true;
        input.Apply(key);
        Is("and stays so, whatever the PC says", Said(), "nothing");
        input.Rests = false;
        input.Apply(key);
        input.Dispose();
        Is("its end lets go", Said(), "KeyDown 1E | " + everything);
        input.Allowed = true;
        input.Apply(key);
        input.Touch([new PlayTouch(0, PlayTouchPhase.Down, 1, 2)]);
        input.LetGo();
        input.Dispose();
        clock.Pass(3000);
        Is("nothing passes after it, and no clock runs", (Said(), clock.Alarms) == ("nothing", 0));
    }

    // What it costs

    /// <summary>The socket of a page that asks, and once the PC has allowed it
    /// sends motions of the mouse without a pause. They come out of it at once
    /// and on one thread, so the bytes that thread takes are those of the box's
    /// loop.</summary>
    sealed class Racing(int count) : WebSocket
    {
        static readonly byte[] s_ask = Encoding.UTF8.GetBytes("""{"type":"ask","name":"Phone"}"""), s_motion = Encoding.UTF8.GetBytes("""{"type":"mouse","dx":1,"dy":-1}""");
        readonly TaskCompletionSource _allowed = new(TaskCreationOptions.RunContinuationsAsynchronously);
        int _said, _thread;
        long _bytes;

        /// <summary>How many it sends. The first ones make what is kept, and do
        /// not count for the bytes.</summary>
        internal int Motions => count + Before;
        const int Before = 100;

        /// <summary>The bytes for each motion, or -1 when it was not on one
        /// thread.</summary>
        internal double Bytes { get; private set; } = -1;

        public override ValueTask<ValueWebSocketReceiveResult> ReceiveAsync(Memory<byte> buffer, CancellationToken stop)
        {
            int n = _said++;
            if (n == 0) return new(Give(s_ask, buffer));
            if (n == 1) return Starts(buffer);
            if (n == Before) (_bytes, _thread) = (GC.GetAllocatedBytesForCurrentThread(), Environment.CurrentManagedThreadId);
            if (n <= Motions) return new(Give(s_motion, buffer));
            if (_thread == Environment.CurrentManagedThreadId) Bytes = (GC.GetAllocatedBytesForCurrentThread() - _bytes) / (double)count;
            return Ends();
        }

        /// <summary>The last motion waits up to 4 ms in the link, which ends with
        /// the page.</summary>
        static async ValueTask<ValueWebSocketReceiveResult> Ends()
        {
            await Task.Delay(200);
            return new(0, WebSocketMessageType.Close, true);
        }

        async ValueTask<ValueWebSocketReceiveResult> Starts(Memory<byte> buffer)
        {
            await _allowed.Task;
            return Give(s_motion, buffer);
        }

        static ValueWebSocketReceiveResult Give(byte[] message, Memory<byte> buffer)
        {
            message.CopyTo(buffer);
            return new(message.Length, WebSocketMessageType.Text, true);
        }

        public override Task SendAsync(ArraySegment<byte> buffer, WebSocketMessageType messageType, bool endOfMessage, CancellationToken stop)
        {
            _allowed.TrySetResult();
            return Task.CompletedTask;
        }

        public override Task<WebSocketReceiveResult> ReceiveAsync(ArraySegment<byte> buffer, CancellationToken stop) => throw new NotSupportedException();
        public override WebSocketState State => WebSocketState.Open;
        public override WebSocketCloseStatus? CloseStatus => null;
        public override string CloseStatusDescription => null;
        public override string SubProtocol => null;
        public override Task CloseAsync(WebSocketCloseStatus closeStatus, string statusDescription, CancellationToken stop) => Task.CompletedTask;
        public override Task CloseOutputAsync(WebSocketCloseStatus closeStatus, string statusDescription, CancellationToken stop) => Task.CompletedTask;
        public override void Abort() { }
        public override void Dispose() { }
    }

    static async Task WhatItCosts()
    {
        var (page, _, hands) = await Watch();
        var times = new List<double>();
        for (int i = 0; i < 300; i++)
        {
            // The link sends motions 4 ms apart at the soonest.
            await Task.Delay(6);
            long at = Stopwatch.GetTimestamp();
            await page.Say("""{"type":"mouse","dx":1,"dy":0}""");
            if (hands.Until("moves 1,0") != "moves 1,0") break;
            times.Add(Stopwatch.GetElapsedTime(at).TotalMilliseconds);
        }
        times.Sort();
        Is(times.Count == 300 ? $"a motion is at the PC after {times[150]:0.00} ms, and 99 of 100 after {times[297]:0.00} ms" : $"{times.Count} motions of 300 are at the PC",
            times.Count == 300 && times[150] < 10);
        page.Dispose();

        const int count = 20_000;
        var racing = new Racing(count);
        var side = new PlaySide(() => s_box.OpenTalk(s_pcId), (_, _) => null, () => true, () => null);
        var talk = PlayTalk.RunAsync(racing, null, side, default, default);
        var pc = Opened();
        hands = new Hands();
        pc.Talk.Input = hands;
        pc.Talk.Say(AllowedToo);
        await Task.WhenAny(talk, Task.Delay(TimeSpan.FromSeconds(20)));
        (int x, int y) = (0, 0);
        foreach (string line in hands.Within(500).Split(" | "))
            if (line.StartsWith("moves ")) (x, y) = (x + int.Parse(line[6..].Split(',')[0]), y + int.Parse(line[6..].Split(',')[1]));
        Is($"{racing.Motions} motions as fast as they can be read: {x},{y} counts at the PC", (x, y) == (racing.Motions, -racing.Motions));
        Is($"and {racing.Bytes:0} bytes of garbage for each, the link's own among them", racing.Bytes is > 0 and < 600);
    }
}
