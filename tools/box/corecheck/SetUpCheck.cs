// CoreCheck --wifi, beside WifiCheck.cs: what a new box needs on its own
// display before anybody has opened its page. All networks, passwords and codes
// here are made up.
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;
using BoxModel;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine;
using PadForge.Engine.Common;
using PadForge.Engine.Menus;

static class SetUpCheck
{
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $": {got}, not {wanted}"));
    }

    static void Is(string what, bool holds) => Is(what, holds ? "so" : "not so", "so");

    sealed class NoOrders : IScreenOrders
    {
        public void Watch(string fingerprint) { }
        public void Stop() { }
        public void View(ScreenView view) { }
        internal int Taken;
        public void Take() => Taken++;
        public void Give() { }
    }

    const string Address = "http://padforge-embedded-c758.local:8088/";

    static ScreenFacts Facts() => new() { LinkRuns = true, EngineRuns = true, Decodes = true, Controllers = 1, Address = Address, Holds = true };

    static string Rows(ScreenPage page) => string.Join(", ", page.Rows.Select(r => (r.Id == page.Picked ? ">" : "") + r.Text + (r.Value.Length > 0 ? " = " + r.Value : "")));

    static bool s_layouts;

    /// <summary>PadForge asks Windows for the keyboard layout, and here as in the
    /// program the box's own library answers (BoxCore.Resolve). The checks
    /// that open a keyboard call this first.</summary>
    internal static void Layouts()
    {
        if (s_layouts) return;
        s_layouts = true;
        NativeLibrary.SetDllImportResolver(typeof(OskEngine).Assembly, (library, _, _) => library is "user32.dll" or "kernel32.dll" ? NativeLibrary.Load("libwinshim.so") : IntPtr.Zero);
    }

    internal static int Run()
    {
        Layouts();
        s_failed = 0;
        // The layouts picked here are kept in a folder of the check's own, so the
        // one of a device in use stays.
        const string Settings = PadForge.Services.SettingsService.BenchSettingsFileVariable;
        string before = Environment.GetEnvironmentVariable(Settings), folder = Directory.CreateTempSubdirectory("setupcheck").FullName;
        string own = Path.Combine(AppContext.BaseDirectory, "keyboard-layout.json");
        var written = File.GetLastWriteTimeUtc(own);
        Environment.SetEnvironmentVariable(Settings, Path.Combine(folder, "PadForge.xml"));
        try
        {
            TheBoxsKey();
            TheCode();
            TheKeys();
            TheNetworks();
            TheKeyboard();
            TheFinger();
            TheWindowsCalls();
        }
        finally
        {
            Environment.SetEnvironmentVariable(Settings, before);
            Directory.Delete(folder, recursive: true);
        }
        Is("the keyboard layout beside the program is left alone", File.GetLastWriteTimeUtc(own) == written);
        Console.WriteLine(s_failed == 0 ? "all hold" : s_failed + " failed");
        return s_failed == 0 ? 0 : 1;
    }

    delegate uint Clock();

    /// <summary>The threads that read keyboards and mice call Windows, and the
    /// box's own library answers. A call it lacks throws on such a thread, and
    /// that ends the program. So each call that the two classes declare is
    /// there by its exact name. The two that are left out set a timer after
    /// another PC had the keyboard in PadForge's own window for a picture
    /// (RawInputListener.CaptureTailMs), which a box does not have.</summary>
    static void TheWindowsCalls()
    {
        IntPtr library = NativeLibrary.Load("libwinshim.so");
        foreach (var type in new[] { typeof(InputHookManager), typeof(RawInputListener) })
        {
            var calls = type.GetMethods(BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public | BindingFlags.DeclaredOnly)
                .Select(m => m.GetCustomAttribute<DllImportAttribute>()?.EntryPoint).OfType<string>().ToList();
            Is("there are Windows calls in " + type.Name, calls.Count > 10);
            Is("each of them is answered", string.Join(", ", calls.Where(name => name is not ("SetTimer" or "KillTimer")
                && !NativeLibrary.TryGetExport(library, name, out _))), "");
        }
        var clock = Marshal.GetDelegateForFunctionPointer<Clock>(NativeLibrary.GetExport(library, "GetTickCount"));
        uint before = clock();
        Thread.Sleep(50);
        Is("the clock of a held key runs in milliseconds", clock() - before is >= 50 and < 5000);
    }

    /// <summary>The key a new box makes for the secrets in its settings
    /// (engine-linux/DataProtection.cs), in a home folder of the check's
    /// own. A power cut can leave its file empty.</summary>
    static void TheBoxsKey()
    {
        const string Home = "XDG_DATA_HOME";
        string before = Environment.GetEnvironmentVariable(Home), home = Path.Combine(Path.GetTempPath(), "key-check-" + Environment.ProcessId);
        string folder = Path.Combine(home, "PadForge", "DataProtection"), file = Path.Combine(folder, "machine.key");
        byte[] secret = [1, 2, 3], entropy = [4, 5];
        byte[] Protect() => ProtectedData.Protect(secret, entropy, DataProtectionScope.LocalMachine);
        string Opens(byte[] blob)
        {
            try { return ProtectedData.Unprotect(blob, entropy, DataProtectionScope.LocalMachine).AsSpan().SequenceEqual(secret) ? "opens" : "another text"; }
            catch (CryptographicException e) { return e.Message; }
        }
        Directory.CreateDirectory(home);
        Environment.SetEnvironmentVariable(Home, home);
        try
        {
            byte[] first = Protect();
            Is("a secret under a new key", Opens(first), "opens");
            Is("the key alone in its folder", string.Join(" ", Directory.GetFiles(folder).Select(Path.GetFileName)), "machine.key");
            if (!OperatingSystem.IsWindows()) Is("the key is its user's own", File.GetUnixFileMode(file).ToString(), "UserWrite, UserRead");
            Protect();
            Is("the first secret after a second", Opens(first), "opens");
            foreach (int length in new[] { 0, 7 })
            {
                File.WriteAllBytes(file, new byte[length]);
                string got;
                try { got = Opens(Protect()); }
                catch (CryptographicException e) { got = e.Message; }
                Is($"a secret where the key's file holds {length} bytes", got, "opens");
            }
            Is("the secret of a lost key stays shut", Opens(first) != "opens");
        }
        finally
        {
            Environment.SetEnvironmentVariable(Home, before);
            Directory.Delete(home, recursive: true);
        }
    }

    /// <summary>Pages for the drawing (DisplayPictures.cs).</summary>
    internal static List<(string Name, ScreenPage Page)> Samples()
    {
        var all = new List<(string, ScreenPage)> { ("first-code", new ScreenFlow(new NoOrders()).Page(Facts() with { Code = "120987" }, 0)) };
        var flow = new ScreenFlow(new NoOrders(), [new ScreenCode(() => ("120987", true))]);
        flow.Page(Facts(), 0);
        flow.Press(PadKey.Accept, Facts(), 1000);
        all.Add(("code", flow.Page(Facts(), 1000)));
        var typed = new Typist("", secret: true, 64);
        ScreenPage Keys(string title, string line) => new(title, ScreenGround.Full, title) { Line = line, Keys = typed.Keys.Look(), Hints = ScreenKeys.Hints, Live = true };
        all.Add(("keys", Keys("Attic", ScreenWords.Of("RemoteLink_PasswordLabel"))));
        foreach (char c in "correct horse") typed.Type(c.ToString());
        all.Add(("keys-hidden", Keys("Attic", ScreenWords.Of("Box_SetUp_PasswordLength"))));
        typed.Press(KeyboardControlAction.ShiftNextKey);
        typed.Press(KeyboardControlAction.ShiftNextKey);
        typed.On(OskSpecial.Function);
        foreach (char c in " battery staple and a line that is longer") typed.Type(c.ToString());
        all.Add(("keys-shown", Keys("A name of thirty-two letters, all", ScreenWords.Of("RemoteLink_PasswordLabel")) with { Labels = OskFamily.PlayStation }));
        typed.Press(KeyboardControlAction.ShiftNextKey);
        typed.Press(KeyboardControlAction.SymbolsPage);
        all.Add(("keys-symbols", Keys("Attic", ScreenWords.Own("Wifi_PasswordLine")) with { Labels = OskFamily.Nintendo, Live = false, Hints = ScreenFlow.TakeThem }));
        all.AddRange(NetworkSamples());
        return all;
    }

    /// <summary>Somebody at the on-screen keyboard. Each press is a millisecond
    /// down and one up.</summary>
    sealed class Typist
    {
        internal readonly ScreenKeys Keys;
        internal int Woken;
        readonly OskControlState _state = new();
        long _now = 1000;

        internal Typist(string text, bool secret, int most)
        {
            Keys = new ScreenKeys(text, secret, most, () => Woken++);
            Keys.Tick(_state, _now);
        }

        internal Typist(ScreenKeys keys)
        {
            Keys = keys;
            Keys.Tick(_state, _now);
        }

        internal void Press(KeyboardControlAction control, int ms = 1)
        {
            _state.Down[(int)control] = true;
            for (int i = 0; i < ms; i++) Keys.Tick(_state, ++_now);
            _state.Down[(int)control] = false;
            Keys.Tick(_state, ++_now);
        }

        /// <summary>Steers to the key and presses it, as a person does with the
        /// D-pad.</summary>
        void Go(Func<OskViewKey, bool> wanted)
        {
            var board = Keys.Look().Board;
            int row = Array.FindIndex(board.Rows, r => r.Any(wanted));
            for (int i = 0; i < 20 && Keys.Look().Board.FocusRow != row; i++) Press(Keys.Look().Board.FocusRow < row ? KeyboardControlAction.MoveDown : KeyboardControlAction.MoveUp);
            int at = Array.FindIndex(board.Rows[row], k => wanted(k));
            for (int i = 0; i < 20 && Keys.Look().Board.FocusIndex != at; i++) Press(Keys.Look().Board.FocusIndex < at ? KeyboardControlAction.MoveRight : KeyboardControlAction.MoveLeft);
            Press(KeyboardControlAction.TypeKey);
        }

        internal void On(OskSpecial key) => Go(k => k.Special == key);
        internal void Type(string text) => Go(k => k.Kind == OskKeyKind.Special ? k.Special == OskSpecial.Space && text == " " : string.Equals(k.Label, text, StringComparison.OrdinalIgnoreCase));
    }

    // The networks.

    /// <summary>The setup helper (tools/box-install/setup_helper.py), as the
    /// display's part hears it.</summary>
    sealed class Helper
    {
        internal string State = "hotspot", Error, Reason, Network, Refuses;
        internal bool Saved, Scanning, Silent;
        internal (string Name, int Signal, string Security)[] Nets = [("Attic", 88, "wpa-psk"), ("Cellar", 61, "sae"), ("Cafe", 40, "none"), ("Office", 12, "unsupported")];
        readonly List<string> _asked = new();

        internal static string Id(string name) => Convert.ToHexString(System.Text.Encoding.UTF8.GetBytes(name));

        internal Task<JsonDocument> Ask(object request)
        {
            if (Silent) return Task.FromResult<JsonDocument>(null);
            string line = JsonSerializer.Serialize(request);
            string op = JsonDocument.Parse(line).RootElement.GetProperty("op").GetString();
            if (op is "join" or "scan") _asked.Add(line);
            object answer = op switch
            {
                "state" => new { state = State, error = Error, reason = Reason, network = Network, saved = Saved, scanning = Scanning, name = State == "hotspot" ? "PadForge-Setup-1234" : null },
                "networks" => new { networks = Nets.Select(n => new { id = Id(n.Name), ssid = n.Name, signal = n.Signal, security = n.Security }) },
                "join" => new { accepted = Refuses == null, error = Refuses },
                _ => new { accepted = true },
            };
            if (op == "join" && Refuses == null) (State, Error, Reason) = ("joining", null, null);
            return Task.FromResult(JsonDocument.Parse(JsonSerializer.Serialize(answer)));
        }

        /// <summary>The joins and scans since the last call.</summary>
        internal string Heard()
        {
            string all = string.Join(" ", _asked);
            _asked.Clear();
            return all;
        }
    }

    /// <summary>The first page with the networks' part, on a made-up
    /// clock.</summary>
    sealed class Room
    {
        internal readonly Helper Helper = new();
        internal readonly NoOrders Orders = new();
        internal readonly ScreenFlow Flow;
        internal ScreenFacts Facts = SetUpCheck.Facts();
        internal long Now;
        internal int Woken;
        readonly ScreenNetwork _part;

        internal Room(params IScreenPart[] others) => Flow = new ScreenFlow(Orders, [_part = new ScreenNetwork(Helper.Ask, () => Interlocked.Increment(ref Woken)), .. others]);

        /// <summary>The page now. What the helper is asked for it shows in the
        /// next one.</summary>
        internal ScreenPage Page
        {
            get
            {
                var page = Flow.Page(Facts, Now);
                if (!SpinWait.SpinUntil(() => !_part.Waits, 5000)) Is("the helper answers", false);
                return page;
            }
        }

        /// <summary>The page after the helper was asked once more.</summary>
        internal ScreenPage Later(int ms = ScreenNetwork.LookMs)
        {
            Now += ms;
            _ = Page;
            return Page;
        }

        internal ScreenPage Press(PadKey key)
        {
            Now += ScreenFlow.QuietMs;
            Flow.Press(key, Facts, Now);
            return Page;
        }

        /// <summary>Goes to a row and presses it.</summary>
        internal ScreenPage Pick(string text)
        {
            int At(Func<ScreenRow, bool> wanted) => Page.Rows.ToList().FindIndex(r => wanted(r));
            int to = At(r => r.Text == text);
            for (int i = 0; i < 20 && At(r => r.Id == Page.Picked) != to; i++) Press(At(r => r.Id == Page.Picked) > to ? PadKey.Up : PadKey.Down);
            return Press(PadKey.Accept);
        }

        /// <summary>Types on the page's keyboard, whose Done or Cancel is its
        /// button.</summary>
        internal ScreenPage Type(string text, KeyboardControlAction end = KeyboardControlAction.Enter)
        {
            var typist = new Typist(Page.Keys.Keys);
            foreach (char c in text) typist.Type(c.ToString());
            typist.Press(end);
            return Page;
        }

        /// <summary>The page after the helper took the join and then failed
        /// it.</summary>
        internal ScreenPage Fails(string error, string reason)
        {
            Later();
            (Helper.Error, Helper.Reason) = (error, reason);
            return Later();
        }
    }

    static string Says(ScreenPage page) => page == null ? "nothing" : page.Title + (page.Line.Length > 0 ? " / " + page.Line : "") + (page.Rows.Count > 0 ? " (" + Rows(page) + ")" : "") + (page.Busy ? " ..." : "");

    static void TheNetworks()
    {
        const string All = "Attic, Cellar, Cafe, Office, Other Network, Search Again", Tries = " (>Try Again, Choose Another Network)";
        var room = new Room();
        var helper = room.Helper;
        var page = room.Page;
        Is("before the helper answers no row leads there", Rows(page), "");
        Is("and nobody knows yet whether the page's address leads anywhere", page.Address == "" && page.Lists);
        page = room.Later(ScreenNetwork.GlanceMs);
        Is("a box without any network lists them by itself", Says(page), "Set Up Wi-Fi / Choose the network PadForge joins. (>" + All + ")");
        Is("the display is woken for it", room.Woken > 0);
        Is("each has its bars, and a lock where it takes a password", string.Join(" ", page.Rows.Where(r => r.Wifi.Bars > 0).Select(r => r.Wifi.Bars + (r.Wifi.Locked ? "locked" : ""))), "4locked 3locked 2 1");
        Is("a phone can do it too", page.Note, "A phone can do this too. Join PadForge-Setup-1234 with it.");
        room.Flow.Press(PadKey.Accept, room.Facts, room.Now);
        Is("a press of a moment ago was not meant for it", room.Page.Id, "wifi");

        // One with a password.
        page = room.Pick("Attic");
        Is("one with a lock asks for its password", Says(page) + ", " + (page.Keys != null), "Attic / Password, True");
        helper.Refuses = "bad password";
        room.Type("short");
        page = room.Later();
        Is("Done has the helper join it", helper.Heard(), $$"""{"op":"join","id":"{{Helper.Id("Attic")}}","password":"short","leave":true}""");
        Is("a password that is too short: the keyboard again, with what was typed", Says(page) + ", " + page.Keys?.Keys.Text, "Attic / A Wi-Fi password has 8 to 63 characters., short");
        helper.Refuses = null;
        room.Type("er one");
        Is("the helper joins", Says(room.Later()) + helper.Heard(), "Joining Attic / This can take a minute. ..." + $$"""{"op":"join","id":"{{Helper.Id("Attic")}}","password":"shorter one","leave":true}""");
        Is("a wrong password", Says(room.Fails("could not join", "password")), "Wrong Password / Attic did not take the password. If it is the right one, move this device closer to the router." + Tries);
        Is("another try has what was typed", room.Pick("Try Again").Keys.Keys.Text, "shorter one");
        room.Type("");
        room.Later();
        (helper.State, helper.Network, helper.Saved) = ("connected", "Attic", true);
        page = room.Later();
        Is("it worked", Says(page) + " " + page.Address, "Connected / PadForge is on Attic. (>Done) " + Address);
        page = room.Press(PadKey.Accept);
        Is("the first page has a row for it now", Rows(page), ">Wi-Fi = Attic");
        Is("and the address of the box's page", page.Address, Address);

        // Later, by that row.
        helper.Heard();
        helper.Scanning = true;
        page = room.Press(PadKey.Accept);
        Is("the row leads to the same list, which looks for networks", Says(page), "Wi-Fi / Choose the network PadForge joins. (>Attic = Connected, Cellar, Cafe, Office, Other Network, Search Again = Searching)");
        helper.Scanning = false;
        page = room.Later();
        Is("by a scan of the helper's", helper.Heard() + Rows(page), """{"op":"scan"}>Attic = Connected, Cellar, Cafe, Office, Other Network, Search Again""");
        Is("the one the box is on is there already", Says(room.Press(PadKey.Accept)), "Connected / PadForge is on Attic. (>Done)");
        room.Press(PadKey.Back);
        Is("one that the box cannot join", Says(room.Pick("Office")), "Could Not Join / PadForge cannot join this kind of network. (>Choose Another Network)");
        room.Press(PadKey.Back);
        Is("one without a lock is joined at once. That the box is on another one is no answer", Says(room.Pick("Cafe")), "Joining Cafe / This can take a minute. ...");

        // A list that is still empty.
        var early = new Room();
        early.Helper.Nets = [];
        page = early.Later(ScreenNetwork.GlanceMs);
        Is("no network in sight", Says(page) + " " + page.Note, "Set Up Wi-Fi / No Wi-Fi networks found. Move this device closer to your router and search again. (>Other Network, Search Again) A phone can do this too. Join PadForge-Setup-1234 with it.");
        early.Pick("Search Again");
        early.Helper.Scanning = true;
        Is("another look for them", Says(early.Later()) + early.Helper.Heard(), """Set Up Wi-Fi / Looking for networks. (Other Network, >Search Again = Searching){"op":"scan"}""");

        // Each way a join fails.
        Is("a network that is gone", Says(room.Fails("could not join", "gone")), "Network Not Found / PadForge no longer sees Cafe." + Tries);
        Is("its join had no password", helper.Heard(), $$"""{"op":"join","id":"{{Helper.Id("Cafe")}}","password":"","leave":true}""");
        room.Pick("Try Again");
        Is("no address", Says(room.Fails("could not join", "address")), "No Address / PadForge reached Cafe and got no address from it. Restart the router, or choose another network." + Tries);
        room.Pick("Try Again");
        Is("no reason", Says(room.Fails("could not join", null)), "Could Not Join / PadForge could not join Cafe. Try again." + Tries);
        room.Pick("Try Again");
        Is("nothing saved", Says(room.Fails("could not save", null)), "Could Not Join / PadForge could not save Cafe. Try again." + Tries);
        Is("another network", room.Pick("Choose Another Network").Id, "wifi");

        // One that hides its name.
        Is("one that is not in the list is asked for by its name", Says(room.Pick("Other Network")), "Other Network / Name of the network");
        Is("an empty name is none", room.Type("").Id, "wifi-name");
        Is("then the password", Says(room.Type("den")), "den / Password. Leave it empty for a network without one.");
        helper.Heard();
        room.Type("12345678");
        Is("a name that nobody answers to", Says(room.Fails("could not join", "gone")), "Network Not Found / PadForge does not see den. Check the name and try again." + Tries);
        Is("the helper got the name", helper.Heard(), """{"op":"join","name":"den","password":"12345678","leave":true}""");
        page = room.Pick("Try Again");
        Is("another try begins with the name", page.Id + " " + page.Keys.Keys.Text, "wifi-name den");
        Is("Cancel leads to the list", room.Type("", KeyboardControlAction.Close).Id, "wifi");

        // When the list comes by itself, and when it goes.
        room = new Room();
        helper = room.Helper;
        room.Later(ScreenNetwork.GlanceMs);
        Is("Back sends it away", room.Press(PadKey.Back).Id + " " + room.Later(ScreenNetwork.GlanceMs).Id, "start start");
        Is("the row brings it back, and Back sends it away once more", room.Press(PadKey.Accept).Title + " " + room.Press(PadKey.Back).Id + " " + room.Later(ScreenNetwork.GlanceMs).Id, "Wi-Fi start start");
        (helper.State, helper.Network) = ("connected", "Attic");
        room.Later(ScreenNetwork.GlanceMs);
        (helper.State, helper.Network) = ("hotspot", null);
        Is("it comes again on a box that has had a network since", room.Later(ScreenNetwork.GlanceMs).Id, "wifi");
        helper.State = "joining";
        Is("somebody chose a network on a phone", Says(room.Later()), "Joining a Network / This can take a minute. ...");
        helper.State = "connected";
        Is("the list is gone once that worked", room.Later().Id, "start");
        room = new Room();
        room.Helper.Saved = true;
        Is("a box that knows a network waits for it", room.Later(ScreenNetwork.GlanceMs).Id, "start");
        // Somebody without a controller and without a keyboard sees the first page
        // on a new box.
        room = new Room(new ScreenCode(() => ("120987", true))) { Facts = Facts() with { Controllers = 0, Code = "120987", LinkRuns = false } };
        page = room.Later(ScreenNetwork.GlanceMs);
        Is("a new box without a controller says how a phone does it", Says(page) + " " + page.Note, "PadForge / Choose the network PadForge joins. (>Wi-Fi = Not connected, Show the Access Code) A phone can do this too. Join PadForge-Setup-1234 with it.");
        Is("it shows no address that leads nowhere", page.Address + page.Code == "" && page.Lists);
        page = (room.Facts = room.Facts with { EngineRuns = false }) is null ? null : room.Page;
        Is("nor with a stopped engine", page.Address + page.Code == "" && page.Lists && page.Rows.Count == 2);
        room.Facts = room.Facts with { EngineRuns = true, Pcs = [new("D1", "Desk", false, false)] };
        page = room.Page;
        Is("a paired PC keeps its row", Says(page) + page.Address, "PadForge / Remote Link is off, so no PC can be reached. Open PadForge in a browser and turn it on under Extras. (>Wi-Fi = Not connected, Show the Access Code)");
        room.Facts = room.Facts with { Pcs = [], LinkRuns = true };
        foreach (string state in new[] { "starting", "connecting", "joining" })
        {
            room.Helper.State = state;
            Is("no address either while the helper is " + state, room.Later(ScreenNetwork.GlanceMs).Address, "");
        }
        room.Helper.State = "connected";
        page = room.Later(ScreenNetwork.GlanceMs);
        Is("on a network the address is there, with its code", page.Address + page.Code, Address + "120987");
        room = new Room();
        room.Helper.Silent = true;
        Is("without a helper nobody knows of a network, and the address stays", room.Later(ScreenNetwork.GlanceMs).Address, Address);
        room = new Room { Facts = Facts() with { Holds = false } };
        Is("nothing comes while others have the controllers", room.Later(ScreenNetwork.GlanceMs).Id, "start");
        // Those play on, and somebody taps the display.
        room.Facts = room.Facts with { Fingers = true };
        string Buttons() => string.Join(", ", room.Page.Hints.Select(h => h.Text));
        room.Pick("Wi-Fi");
        Is("a finger finds the buttons of the list", Buttons(), "Select, Back");
        room.Facts = room.Facts with { Fingers = false };
        Is("a controller has to be called first", Buttons(), "Hold both for a second to use the controllers here");
        room = new Room();
        room.Later(ScreenNetwork.GlanceMs);
        room.Pick("Cafe");
        room.Later();
        room.Helper.Silent = true;
        Is("a helper that is gone gets its time", room.Later().Id, "wifi-joining");
        Is("and no more", Says(room.Later(ScreenNetwork.LongestMs)), "Could Not Join / PadForge did not answer. Try again." + Tries);

        // Another device's question can cover the page for all of that time.
        var over = new Cover();
        room = new Room(over);
        room.Later(ScreenNetwork.GlanceMs);
        room.Pick("Cafe");
        room.Later();
        over.Up = true;
        Is("a question covers it", room.Later().Id, "cover");
        room.Helper.State = "connected";
        room.Helper.Network = "Cafe";
        room.Later(ScreenNetwork.LongestMs);
        over.Up = false;
        Is("the join that worked meanwhile did work", room.Later().Id, "wifi-joined");
    }

    /// <summary>A page that comes up by itself over any other.</summary>
    sealed class Cover : IScreenPart
    {
        internal bool Up;
        bool _open;
        public IEnumerable<ScreenRow> Entries(ScreenFacts f) => [];
        public bool Calls(ScreenFacts f, long now) => Up && !_open;
        public bool Urgent => true;
        public void Open(string entry, ScreenFacts f, long now) => _open = true;
        public ScreenPage Page(ScreenFacts f, long now) => Up ? new("cover", ScreenGround.Full, "A Question") : null;
        public void Press(PadKey key, ScreenRow picked, ScreenFacts f, long now) { }
        public void Close() => _open = false;
        public void Dispose() { }
    }

    static List<(string Name, ScreenPage Page)> NetworkSamples()
    {
        var all = new List<(string, ScreenPage)>();
        var room = new Room();
        all.Add(("wifi-new", room.Later(ScreenNetwork.GlanceMs)));
        room.Pick("Cafe");
        all.Add(("wifi-joining", room.Later()));
        all.Add(("wifi-failed", room.Fails("could not join", "address")));
        room.Pick("Try Again");
        room.Later();
        (room.Helper.State, room.Helper.Network) = ("connected", "Cafe");
        room.Facts = room.Facts with { Code = "120987" };
        all.Add(("wifi-joined", room.Later()));
        room.Helper.Nets = [.. room.Helper.Nets, .. Enumerable.Range(1, 12).Select(i => ($"Neighbor {i} with a name as long as names can be", 20, "wpa-psk"))];
        all.Add(("first-wifi", room.Press(PadKey.Accept)));
        room.Press(PadKey.Accept);
        room.Later();
        room.Press(PadKey.Down);
        all.Add(("wifi", room.Press(PadKey.Down)));
        all.Add(("wifi-password", room.Pick("Neighbor 3 with a name as long as names can be")));
        room = new Room();
        room.Helper.Nets = [];
        all.Add(("wifi-none", room.Later(ScreenNetwork.GlanceMs)));
        room = new Room();
        (room.Helper.State, room.Helper.Network, room.Helper.Nets, room.Helper.Scanning) = ("connected", "Attic", [], true);
        room.Later(ScreenNetwork.GlanceMs);
        all.Add(("wifi-looking", room.Press(PadKey.Accept)));
        return all;
    }

    static string Row(ScreenKeysView keys, int row) => string.Join(" ", keys.Board.Rows[row].Select(k => (k.Kind == OskKeyKind.Special ? ScreenKeys.Label(k, keys.Page) ?? k.Special.ToString() : k.Label) + (k.State > 0 ? "=" + k.State : "")));

    static void TheKeys()
    {
        const string Dot = "\x2022";
        Is("the program's own library answers for the layout too (BoxCore.Resolve)", typeof(OskWindowsKeyboard).Assembly == typeof(PadForge.ViewModels.MainViewModel).Assembly);
        var typist = new Typist("", secret: true, 16);
        var keys = typist.Keys;
        Is("the keyboard's rows", string.Join(" / ", Enumerable.Range(0, 5).Select(i => Row(keys.Look(), i))),
            "` 1 2 3 4 5 6 7 8 9 0 - = Backspace / &123 q w e r t y u i o p [ ] \\ / Caps a s d f g h j k l ; ' Done / Shift z x c v b n m , . / Shift / Cancel Space Left Right Del Show password");
        Is("each row is as wide as the others", keys.Look().Board.Rows.All(r => r.Sum(k => k.W) == keys.Look().Board.MaxW));
        var same = keys.Look();
        Is("nothing pressed, nothing new", ReferenceEquals(same, keys.Look()));
        foreach (char c in "pass 1!") typist.Type(c == '!' ? "1" : c.ToString());
        Is("a password is hidden as it is typed", keys.Look().Text, string.Concat(Enumerable.Repeat(Dot, 7)));
        typist.On(OskSpecial.Function);
        Is("until its key shows it", keys.Look().Text + ", " + Row(keys.Look(), 4), "pass 11, Cancel Space Left Right Del Hide password");
        typist.Press(KeyboardControlAction.Backspace);
        typist.Press(KeyboardControlAction.ShiftNextKey);
        Is("Shift counts for one key", Row(keys.Look(), 3), "Shift=1 Z X C V B N M < > ? Shift=1");
        typist.Type("!");
        typist.Type("p");
        Is("and is over then", keys.Text, "pass 1!p");
        typist.On(OskSpecial.CapsLock);
        typist.Type("w");
        typist.Type("2");
        typist.On(OskSpecial.CapsLock);
        Is("Caps counts for letters", keys.Text, "pass 1!pW2");
        typist.Press(KeyboardControlAction.CursorLeft);
        typist.Press(KeyboardControlAction.CursorLeft);
        typist.On(OskSpecial.Delete);
        Is("the caret moves, and Del wipes after it", keys.Text + " " + keys.Look().Caret, "pass 1!p2 8");
        typist.Press(KeyboardControlAction.SymbolsPage);
        Is("the other page has PadForge's symbols and goes back by its key", Row(keys.Look(), 1), "abc \xE1 \xE9 \xED \xF3 \xFA \xF1 \xFC \xE7 \xE0 \xE8 \xF6 \xDF \xF8");
        typist.Type("\xE9");
        typist.On(OskSpecial.Page);
        Is("its characters go in at the caret", keys.Text, "pass 1!p\xE9" + "2");
        for (int i = 0; i < 20; i++) typist.Press(KeyboardControlAction.Space);
        Is("the line takes so many bytes and no more", System.Text.Encoding.UTF8.GetByteCount(keys.Text) == 16);
        typist.Press(KeyboardControlAction.Backspace, 500 + 5 * 33 + 5);
        Is("a key that is held repeats as PadForge's does", keys.Text, "pass 1!2");
        int woken = typist.Woken;
        typist.On(OskSpecial.Enter);
        Is("Done", keys.End == ScreenKeysEnd.Done && typist.Woken > woken);
        typist.Press(KeyboardControlAction.Backspace);
        Is("types nothing more", keys.Text, "pass 1!2");
        keys.Resume();
        typist.Press(KeyboardControlAction.Backspace);
        typist.Press(KeyboardControlAction.Backspace);
        Is("until it goes on. What was down at that moment counts for nothing", keys.Text, "pass 12");
        typist.Press(KeyboardControlAction.Close);
        Is("Cancel by its button", keys.End == ScreenKeysEnd.Canceled);
        var name = new Typist("Attic", secret: false, 32);
        Is("a line that is no password has no key to show it", Row(name.Keys.Look(), 4) + ", " + name.Keys.Look().Text + " " + name.Keys.Look().Caret, "Cancel Space Left Right Del, Attic 5");
        name.On(OskSpecial.Esc);
        Is("Cancel by its key", name.Keys.End == ScreenKeysEnd.Canceled);
        foreach (var layout in KeyboardLayouts.All)
        {
            KeyboardLayouts.Pick(KeyboardLayouts.IdOf(layout.Handle));
            string missing = Untyped();
            if (missing.Length > 0 || layout.Handle == KeyboardLayouts.Us) Is("every character of a plain password has a key: " + layout.Name, missing, "");
        }
        KeyboardLayouts.Pick(KeyboardLayouts.IdOf(KeyboardLayouts.Us));
    }

    /// <summary>A keyboard at the box and no controller: the network, its password
    /// with Shift and AltGr, and what the line does with the other keys.</summary>
    static void TheKeyboard()
    {
        const int shift = 0x2A, altGr = 0x138, ctrl = 0x1D, caps = 0x3A, enter = 0x1C, escape = 0x01, back = 0x0E, accent = 0x29, acute = 0x0D, a = 0x1E, e = 0x12, q = 0x10;
        var german = KeyboardLayouts.All.First(l => ((long)l.Handle & 0xFFFF) == 0x407);
        KeyboardLayouts.Pick(KeyboardLayouts.IdOf(german.Handle));
        var pages = new PageKeys(() => MappedKeys.None) { On = true };
        var desk = new KeyDesk { Pages = pages };
        var room = new Room();
        int locks = 0;
        void Keys(params (int Scan, bool Down)[] all)
        {
            foreach (var (scan, down) in all) desk.Take([new KeyNews(KeyStep.Key, down ? KeyFlags.Down : 0, 0, (ushort)scan, 1, locks)]);
            while (pages.TryTake(out var key)) pages.Press(key, room.Flow, 5, room.Facts, room.Now);
        }
        void Tap(params int[] scans) { foreach (int scan in scans) Keys((scan, true), (scan, false)); }
        void With(int held, params int[] scans)
        {
            Keys((held, true));
            Tap(scans);
            Keys((held, false));
        }
        ScreenKeys Line() => room.Page.Keys.Keys;

        room.Facts = room.Facts with { Controllers = 0 };
        _ = room.Page;
        Is("without a controller no page about Wi-Fi comes by itself", room.Later(ScreenNetwork.GlanceMs)?.Id, "start");
        room.Facts = room.Facts with { Keyboard = true, Keyed = true };
        var page = room.Later(ScreenNetwork.GlanceMs);
        Is("with a keyboard it does", page.Id + " " + Hinted(page), "wifi Enter Select, Esc Not now");
        room.Now += ScreenFlow.QuietMs;
        Tap(enter);
        Is("Enter picks the network", room.Page.Title + " " + room.Page.Line + ", " + Hinted(room.Page), "Attic Password, Enter Done, Esc Cancel");
        Tap(q, 0x15);
        With(shift, a, 0x03);
        With(altGr, q, 0x08, 0x0C);
        Tap(0x0C, 0x39);
        Is("a password with Shift, AltGr and a space, as the German layout has them", Line().Text, "qzA\"@{\\\xDF ");
        Tap(accent, a, acute, e, accent, 0x39);
        Is("an accent waits for the next key", Line().Text, "qzA\"@{\\\xDF \xE2\xE9^");
        Tap(accent, back);
        Is("and Backspace takes that back first", Line().Text, "qzA\"@{\\\xDF \xE2\xE9^");
        Tap(back, 0x147, 0x153, 0x14D, a, 0x14F, 0x14B, 0x3B, 0x0F);
        Is("Home, Del, Right, End, Left and Backspace", Line().Text + " " + room.Page.Keys.Caret, "zaA\"@{\\\xDF \xE2\xE9 10");
        With(ctrl, a, e);
        Is("a shortcut types nothing", Line().Text, "zaA\"@{\\\xDF \xE2\xE9");
        Tap(caps);
        locks = 1;
        Is("Caps Lock shows on the display's keyboard", Row(room.Page.Keys, 2).StartsWith("Caps=1") || Row(room.Page.Keys, 2).Contains(" A S D"));
        Tap(a);
        With(shift, a);
        Tap(caps);
        locks = 0;
        Tap(a);
        locks = 2;
        Tap(0x47, 0x53);
        locks = 0;
        Tap(0x4B, 0x4B, 0x53);
        Is("Caps Lock turns the letters around, and NumLock makes digits", Line().Text, "zaA\"@{\\\xDF \xE2" + "Aaa,\xE9");
        for (int i = 0; i < 80; i++) Tap(a);
        Is("the line takes no more than a password has", System.Text.Encoding.UTF8.GetByteCount(Line().Text) == 64);
        Tap(0x14F);
        for (int i = 0; i < 80; i++) Tap(back);
        Tap(0x135, 0x37, 0x4A, 0x4E, 0x12E, 0x130, 0x122, 0x137, 0x45, 0x64);
        Is("the numpad's other keys type, and a key for the sound or without a letter does not", Line().Text, "/*-+");
        Tap(escape);
        Is("Escape cancels", room.Page.Id, "wifi");
        room.Now += ScreenFlow.QuietMs;
        Tap(enter);
        Is("the next line begins empty", Line().Text, "");
        foreach (int scan in new[] { 0x19, a, 0x1F, 0x1F, 0x11, 0x18, 0x13, accent }) Tap(scan);
        Tap(enter);
        room.Later();
        Is("Enter joins, with the accent that waited", room.Helper.Heard(), $$"""{"op":"join","id":"{{Helper.Id("Attic")}}","password":"passwor^","leave":true}""");
        KeyboardLayouts.Pick(KeyboardLayouts.IdOf(KeyboardLayouts.Us));
    }

    /// <summary>A finger on the keyboard's page while somebody else plays: what the
    /// words below it do.</summary>
    static void TheFinger()
    {
        var room = new Room { Facts = Facts() with { Holds = false, Others = true, Fingers = true } };
        var touch = new ScreenTouch(room.Flow);
        using var drawn = new ScreenStack(1280, 720, []);
        ScreenPage Tap(Func<System.Runtime.CompilerServices.ITuple, bool> wanted)
        {
            drawn.Paint(room.Page, default, room.Now);
            var place = drawn.Parts.FirstOrDefault(p => p.What is System.Runtime.CompilerServices.ITuple all && wanted(all)).Place;
            foreach (var step in new[] { TouchStep.Down, TouchStep.Up })
            {
                touch.Take(new TouchPress(step, 1, place.X + place.Width / 2.0, place.Y + place.Height / 2.0), room.Page, drawn, room.Facts, room.Now);
                drawn.Paint(room.Page, default, room.Now);
            }
            return room.Page;
        }
        ScreenPage Hint(string text) => Tap(all => all[0] is ScreenHint hint && hint.Text == text);
        void Key(string text) => Tap(all => all.Length > 2 && all[0] is ScreenKeySpot && (string)all[2] == text);
        string Line() => room.Page.Keys?.Keys.Text;

        room.Later(ScreenNetwork.GlanceMs);
        room.Pick("Wi-Fi");
        room.Now += ScreenFlow.QuietMs;
        Is("a finger picks a network", Tap(all => all[0] is ScreenRow row && row.Text == "Attic").Id, "wifi-password");
        foreach (string key in new[] { "p", "a", "s", "s" }) Key(key);
        Hint("Type");
        Is("Type types the key that stands out", Line(), "passs");
        Hint("Backspace");
        Hint("Space");
        Hint("Shift");
        Key("W");
        Is("Backspace, Space and Shift do what they say", Line(), "pass W");
        Hint("Type");
        Is("and the key that stands out is the same", Line(), "pass Ww");
        Is("Symbols shows them", Row(Hint("Symbols").Keys, 1).StartsWith("abc"));
        Hint("Symbols");
        Is("Cursor leaves the controllers to whoever plays", Hint("Cursor").Id + " " + room.Orders.Taken, "wifi-password 0");
        Is("Cancel leads to the list", Hint("Cancel").Id, "wifi");
        room.Now += ScreenFlow.QuietMs;
        Tap(all => all[0] is ScreenRow row && row.Text == "Attic");
        foreach (char key in "password") Key(key.ToString());
        Is("Done joins", Hint("Done").Id, "wifi-joining");
        room.Later();
        Is("with what was typed", room.Helper.Heard().Contains("\"password\":\"password\""));

        // The same page with a keyboard at the box, whose keys the words name.
        room = new Room { Facts = room.Facts with { Keyed = true, Keyboard = true } };
        touch = new ScreenTouch(room.Flow);
        room.Later(ScreenNetwork.GlanceMs);
        room.Pick("Wi-Fi");
        room.Pick("Attic");
        Is("a finger on Enter ends the typing too", Hint("Done").Id, "wifi-joining");
        room = new Room { Facts = room.Facts };
        touch = new ScreenTouch(room.Flow);
        room.Later(ScreenNetwork.GlanceMs);
        room.Pick("Wi-Fi");
        room.Pick("Attic");
        Is("and one on Esc cancels it", Hint("Cancel").Id, "wifi");

        room.Pick("Attic");
        room.Facts = room.Facts with { Keyed = false, Fingers = false };
        Hint("Hold both for a second to use the controllers here");
        Is("the two buttons that call the controllers still do", room.Orders.Taken == 1);
    }

    static string Hinted(ScreenPage page) => string.Join(", ", page.Hints.Select(h => (h.Key ?? h.Button.ToString()) + " " + h.Text));

    /// <summary>The characters from space to ~ that no key types with the
    /// layout that is picked, on both pages, with and without Shift and
    /// AltGr.</summary>
    static string Untyped()
    {
        var typed = new HashSet<string>();
        for (int way = 0; way < 8; way++)
        {
            bool symbols = (way & 1) != 0, shift = (way & 2) != 0, altGr = (way & 4) != 0;
            var keys = new ScreenKeys("", secret: true, 4000, () => { });
            ScreenKeySpot? Spot(OskSpecial special)
            {
                var rows = keys.Look().Board.Rows;
                for (int r = 0; r < rows.Length; r++)
                    for (int k = 0; k < rows[r].Length; k++)
                        if (rows[r][k].Special == special) return new ScreenKeySpot(r, k);
                return null;
            }
            void On(OskSpecial special) { if (Spot(special) is { } at) keys.Tap(at); }
            if (altGr && Spot(OskSpecial.AltGr) == null) continue;
            if (symbols) On(OskSpecial.Page);
            var board = keys.Look().Board.Rows;
            for (int r = 0; r < board.Length; r++)
                for (int k = 0; k < board[r].Length; k++)
                {
                    if (board[r][k].Kind == OskKeyKind.Special && board[r][k].Special != OskSpecial.Space) continue;
                    int before = keys.Text.Length;
                    if (shift) On(OskSpecial.Shift);
                    if (altGr) On(OskSpecial.AltGr);
                    keys.Tap(new ScreenKeySpot(r, k));
                    if (keys.Text.Length > before) typed.Add(keys.Text[before..]);
                }
        }
        return string.Concat(Enumerable.Range(0x20, 0x5F).Select(c => (char)c).Where(c => !typed.Contains(c.ToString())));
    }

    static void TheCode()
    {
        (string Code, bool Used) code = ("120987", false);
        var flow = new ScreenFlow(new NoOrders(), [new ScreenCode(() => code)]);
        var f = Facts() with { Code = "120987" };
        var first = flow.Page(f, 0);
        Is("a code nobody used stands on the first page, and no row leads to it", first.Code + " " + first.Rows.Count, "120987 0");
        code.Used = true;
        f = Facts();
        first = flow.Page(f, 1000);
        Is("a used one is kept back", first.Code.Length == 0);
        Is("and a row leads to it", Rows(first), ">Show the Access Code");
        flow.Press(PadKey.Accept, f, 2000);
        var page = flow.Page(f, 2000);
        Is("a press shows it", page.Id + " " + page.Code + " " + page.Address + " " + page.Line, $"access-code 120987 {Address} It opens PadForge in a browser. This display shows it for 1:00.");
        Is("for a minute", flow.Page(f, 61_999).Code == "120987" && flow.Page(f, 62_000).Id == "start");
        flow.Press(PadKey.Accept, f, 70_000);
        flow.Press(PadKey.Back, f, 71_000);
        Is("or until back is pressed", flow.Page(f, 71_000).Id, "start");
        flow.Press(PadKey.Accept, f, 80_000);
        flow.Page(f with { Play = new ScreenPlay("P", "PC") }, 81_000);
        Is("a picture that begins takes it away for good", flow.Page(f, 82_000).Id, "start");
        code = ("", true);
        Is("without a code there is no row", flow.Page(f, 83_000).Rows.Count == 0);
    }
}
