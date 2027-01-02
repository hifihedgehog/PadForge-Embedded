using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Loader;
using System.Text.RegularExpressions;
using System.Windows.Threading;
using PadForge.Engine;
using PadForge.Services;
using PadForge.ViewModels;

namespace BoxModel
{
    /// <summary>PadForge's own services on the box, made, started and run as
    /// MainWindow makes, starts and runs them (MainWindow.Services.cs in the
    /// model, from MainWindow.xaml.cs), with the box's dispatcher in place of
    /// WPF's on the thread that makes the core. The core check
    /// (corecheck/Program.cs) and the box's program run PadForge through this
    /// class, so the box runs what the check proves.
    ///
    /// <para>The order is App.xaml.cs's: the dispatcher and the application
    /// object exist before MainWindow, the startup culture is taken
    /// (App.xaml.cs 522-528 at 7c6027999), the crash net is wired (572-580), and
    /// MainWindow's constructor makes the services before its Loaded handler
    /// initializes the settings and starts the engine.</para></summary>
    public sealed class BoxCore
    {
        /// <summary>The Windows libraries whose calls from PadForge's code the
        /// stand-in library answers (winshim.c). Any other Windows library stays
        /// unresolved, so a call into it fails loudly.</summary>
        static readonly string[] s_standIns = { "user32.dll", "kernel32.dll", "winmm.dll",
            "setupapi.dll", "hid.dll", "winusb.dll", "cfgmgr32.dll", "winscard.dll", "shell32.dll", "advapi32.dll", "avrt.dll" };
        /// <summary>The Windows libraries whose calls from HIDMaestro.Core the
        /// stand-in library answers.</summary>
        static readonly string[] s_hmStandIns = { "kernel32.dll", "advapi32.dll", "cfgmgr32.dll", "hid.dll" };
        static readonly HashSet<string> s_seen = new();
        static readonly HashSet<string> s_missing = new();
        static string s_sdl;
        /// <summary>The library PadForge's calls into SDL3 load: the box's
        /// layer over SDL (sdlbox/sdlbox.c) where it stands beside SDL's
        /// library, which passes every call to SDL but the one it answers
        /// itself, and SDL's library where it does not.</summary>
        static string s_sdlCalls;
        static string s_winshim;
        static Action<string> s_line = _ => { };

        /// <summary>Writes a line to the box's log, as the box's own
        /// steps do.</summary>
        internal static void Line(string text) => s_line(text);
        [ThreadStatic] static bool t_noting;

        readonly Dispatcher _dispatcher;
        readonly AutoResetEvent _wake = new(false);
        readonly PadForge.MainWindowServices _services;
        readonly BoxInput _input;
        readonly CableRoom _room;

        /// <summary>Readies the process for PadForge's code. Call it once,
        /// before anything else. Every exception thrown, caught or not, is
        /// printed once for each type and first PadForge frame, after
        /// <paramref name="seen"/> has had it. SDL3 is
        /// <paramref name="sdlLibrary"/>, the SDL fork's library, and
        /// <paramref name="winshimLibrary"/>, when not null, answers the calls
        /// of PadForge's assembly, the Engine and HIDMaestro.Core into the
        /// Windows libraries it stands in for. Any other library .NET cannot
        /// find is printed once and left to throw DllNotFoundException.
        /// PadForge's own diagnostic lines, which carry the engine's failures,
        /// are printed with DIAG before them, except its Wii pairing's.
        /// <paramref name="line"/> takes every line, on whatever thread
        /// prints it.</summary>
        public static void Prepare(string sdlLibrary, string winshimLibrary, Action<string> line, Action<Exception> seen = null)
        {
            s_sdl = sdlLibrary ?? throw new ArgumentNullException(nameof(sdlLibrary));
            string layer = System.IO.Path.Combine(System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(s_sdl)) ?? ".", "libsdlbox.so");
            s_sdlCalls = System.IO.File.Exists(layer) ? layer : s_sdl;
            s_winshim = winshimLibrary;
            s_line = line ?? (_ => { });
            AppDomain.CurrentDomain.FirstChanceException += (_, e) =>
            {
                seen?.Invoke(e.Exception);
                Note(e.Exception);
            };
            // After an assembly's own resolver and .NET's search find nothing,
            // so PadForge keeps the one resolver .NET allows its assembly
            // (OpenVrConsumerService.cs 356-361).
            AssemblyLoadContext.Default.ResolvingUnmanagedDll += (asker, library) => Resolve(library, asker);
            // SdlDiagLog.cs 89. A null line marks the history's end (84-87).
            foreach (var (_, l) in SdlDiagLog.Attach(s_ear)) Diagnostic(l);
            s_earWatch = new System.Threading.Timer(_ => KeepListening(), null, 5_000, 5_000);
            VoiceModelFolder(Environment.GetEnvironmentVariable("CACHE_DIRECTORY"));
            NoVoiceSelfTest();
            NoWindowsSigners();
        }

        /// <summary>Gives every program file as unsigned. PadForge asks Windows
        /// who signed a program that connects to its pipes, for the user's eyes
        /// alone (AuthenticodeSigner.cs), and Linux programs carry no such
        /// signature.</summary>
        static void NoWindowsSigners() => PadForge.Engine.Common.AuthenticodeSigner.Seam = static _ => null;

        /// <summary>Counts voice macros' self-test as done. PadForge runs it
        /// once in a launch whose diagnostic lines somebody takes
        /// (VoiceMacroService.cs 717-728, SdlDiagLog.cs 75), which on a PC is
        /// a diagnostics build, and here is every launch, since the box prints
        /// those lines. The test has Windows speak a phrase, which the box
        /// cannot, and meanwhile the first microphone is mute for 6 s and its
        /// phrases press nothing for 10.</summary>
        static void NoVoiceSelfTest()
        {
            var done = typeof(PadForge.Services.VoiceMacroService).GetField("_selfTestDone",
                System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static);
            if (done?.FieldType == typeof(int)) done.SetValue(null, 1);
            else s_line("voice macros: PadForge's self-test has moved, so it runs at the first microphone");
        }

        /// <summary>Has PadForge unpack its speech model under the folder
        /// systemd keeps for the box, which it names in CACHE_DIRECTORY when
        /// the service asks for one (padforge-embedded.service). PadForge's
        /// own place is the temp folder (VoskVoiceEngine.cs 38), which on
        /// Debian 13 is memory, and the model is 68 MB. The store's root is
        /// set through its one way in, which its tests use (210-224). With no
        /// such folder, as in a check run by hand, PadForge's place
        /// stands.
        ///
        /// <para>The unpack syncs nothing. A file's bytes reach the card up to
        /// 30 seconds after they are written, and another file's sync puts
        /// the folder and its names there sooner, so a power cut in that time
        /// can leave the model with empty files in it. PadForge removes a
        /// model the speech library refuses (253-275), but with some files
        /// empty the library ends the whole program instead, as it loads the
        /// model, at the first microphone or at its first sound. So a model
        /// is marked once all of it is on the card, and one with no mark is
        /// removed here, which has PadForge unpack it again. The mark lies in
        /// the model's folder, which PadForge removes whole before an unpack
        /// (384).</para></summary>
        static void VoiceModelFolder(string cache)
        {
            string folder = cache?.Split(':')[0];
            if (string.IsNullOrEmpty(folder)) return;
            string root = System.IO.Path.Combine(folder, "voice-models");
            string model = System.IO.Path.Combine(root, VoskModelStore.ModelName);
            string mark = System.IO.Path.Combine(model, "on-the-card");
            try
            {
                if (System.IO.Directory.Exists(model) && !System.IO.File.Exists(mark))
                {
                    s_line("voice macros: the speech model was never marked as whole, so it is removed and unpacked again");
                    System.IO.Directory.Delete(model, true);
                }
            }
            catch (Exception e) { s_line("voice macros: the speech model could not be removed: " + e.Message); }
            VoskModelStore.ResetForTests(root);
            // Its handlers must not block (VoskVoiceEngine.cs 60-64).
            VoskModelStore.Changed += () =>
            {
                if (VoskModelStore.IsReady) ThreadPool.QueueUserWorkItem(_ => MarkVoiceModel(model, mark));
            };
        }

        /// <summary>Syncs the unpacked speech model's files to the card, then
        /// marks it. The mark's own sync comes last, so a mark on the card
        /// means the files are there.</summary>
        static void MarkVoiceModel(string model, string mark)
        {
            try
            {
                foreach (string file in System.IO.Directory.GetFiles(model, "*", System.IO.SearchOption.AllDirectories))
                    using (var f = System.IO.File.OpenHandle(file, System.IO.FileMode.Open, System.IO.FileAccess.ReadWrite, System.IO.FileShare.ReadWrite))
                        System.IO.RandomAccess.FlushToDisk(f);
                using var m = System.IO.File.OpenHandle(mark, System.IO.FileMode.Create, System.IO.FileAccess.Write);
                System.IO.RandomAccess.FlushToDisk(m);
            }
            catch (Exception e) { s_line("voice macros: the speech model could not be marked as whole: " + e.Message); }
        }

        /// <summary>Prints one of PadForge's diagnostic lines. The Wii
        /// pairing's name every Bluetooth device near the box with its
        /// address, and the PIN, which is this radio's own address. PadForge
        /// keeps them in memory and writes no pairing log
        /// (WiiPairingService.cs 375-379), and the box's log is on disk, so
        /// they stay out of it. BoxWii prints that pairing's steps. Voice
        /// macros tell how much each microphone gave every 5 s
        /// (VoiceMacroService.cs 928-935), which would write to the card for
        /// as long as the box listens, so that line stays out too.</summary>
        private static void Diagnostic(string line)
        {
            if (line == null || line.StartsWith("WIIPAIR ", StringComparison.Ordinal)
                || line.StartsWith("VOICE capture stats:", StringComparison.Ordinal) || Steady(line)) return;
            line = Place(line.TrimEnd(), Environment.TickCount64);
            if (line != null) s_line("DIAG " + s_private.Replace(line, "(left out)"));
        }

        /// <summary>The line as the log gets it, or null when its kind has no
        /// place left. The journal is on the card, and a line that comes alone
        /// writes about 40 KB there. PadForge has one every ten seconds for as
        /// long as it runs (InputManager.cs, WritePollHeartbeat), which made
        /// some 340 MB a day, and others with each change of a light or a
        /// motor. So each kind, told by its first two words, which SDL's lines
        /// have behind their category, has 200 places and gets one back every
        /// ten minutes. PadForge's memory has them all, and a recording of a
        /// problem takes them from there.</summary>
        internal static string Place(string line, long now)
        {
            int end = line.StartsWith("SDL [", StringComparison.Ordinal) ? Math.Min(line.Length, line.IndexOf(']') + 2) : 0, words = 0;
            while (end < line.Length && line[end] is not ('=' or ':') && !char.IsAsciiDigit(line[end]) && (line[end] != ' ' || ++words < 2)) end++;
            string name = line.Substring(0, end);
            lock (s_kinds)
            {
                if (!s_kinds.TryGetValue(name, out var kind)) s_kinds[name] = kind = new LineKind { Since = now };
                long back = (now - kind.Since) / PlaceBackMs;
                kind.Since += back * PlaceBackMs;
                kind.Left = (int)Math.Min(Places, kind.Left + back);
                if (kind.Left == 0)
                {
                    kind.Without++;
                    return null;
                }
                kind.Left--;
                if (kind.Without > 0) line += " [" + kind.Without + " more like it before]";
                kind.Without = 0;
                return line;
            }
        }

        internal const int Places = 200, PlaceBackMs = 600_000;
        static readonly Dictionary<string, LineKind> s_kinds = new(StringComparer.Ordinal);

        sealed class LineKind
        {
            public int Left = Places, Without;
            public long Since;
        }

        /// <summary>A controller's serial number or address in a line. SDL
        /// names the serial number of each device that comes or goes
        /// (SDL_hidapijoystick.c 1187 and 1200), and that of a pad with
        /// Bluetooth is its address. PadForge's lines about a pad's radio have
        /// it too (InputManager.Step2.UpdateInputStates.cs 821-848,
        /// AudioPassthroughService.cs 3785, PsMoveDirectService.cs 748). People
        /// pass their log on when something fails, so it stays out.</summary>
        static readonly Regex s_private = new(
            @"(?<=\bserial=)[^\s,)]{4,}|(?<=\bserial )(?!none\b)[^\s,]+(?=,|$)|(?<=\baddress )[0-9A-F]{12}\b"
            + @"|(?<![0-9A-F][:-])\b[0-9A-F]{2}(?:[:-][0-9A-F]{2}){5}\b(?![:-][0-9A-F])",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        /// <summary>How the lines begin, and what stands in them further on,
        /// that PadForge writes with each press of a button and each second or
        /// two of a sound or of a game's effects. It writes them only while
        /// somebody listens (SdlDiagLog.IsMirroring), and the box always does,
        /// so they stay out of its log. What fails has lines of its own.</summary>
        static readonly (string Start, string Part)[] s_steady =
        [
            ("BTNEDGE pos=", ""), ("RAWBTNEDGE index=", ""), ("DS5EFFECT slot=", " enq="), ("BTAUDIO guid=", ""),
            ("PERSONA rx slot=", ""), ("PERSONA mic slot=", ""), ("PERSONA haptics slot=", ""), ("PERSONA bt-haptic sends=", ""),
        ];

        private static bool Steady(string line)
        {
            foreach (var (start, part) in s_steady)
                if (line.StartsWith(start, StringComparison.Ordinal) && line.Contains(part, StringComparison.Ordinal)) return true;
            return false;
        }

        /// <summary>What PadForge hands its diagnostic lines to.</summary>
        static readonly Action<long, string> s_ear = (_, l) => Diagnostic(l);
        static System.Threading.Timer s_earWatch;

        /// <summary>Takes the diagnostic lines back. One taker has them at a
        /// time (SdlDiagLog.cs 78-118): a recording of a problem takes them
        /// from the box, and at its end nobody has them.</summary>
        internal static void KeepListening()
        {
            if (SdlDiagLog.IsMirroring) return;
            SdlDiagLog.Attach(s_ear);
            s_line("DIAG a recording of a problem had these lines until now");
        }

        /// <summary>The native libraries asked for that the box could not
        /// load.</summary>
        public static int MissingLibraries
        {
            get { lock (s_missing) return s_missing.Count; }
        }

        /// <summary>The exception kinds printed, by type and first PadForge
        /// frame.</summary>
        public static int ExceptionKinds
        {
            get { lock (s_seen) return s_seen.Count; }
        }

        /// <summary>Makes the dispatcher for the calling thread, the
        /// application object and PadForge's services, which MainWindow's
        /// constructor makes. <paramref name="port"/> makes the box's USB
        /// device port once the culture is taken, and HIDMaestro's devices
        /// serve their sockets in <paramref name="socketDirectory"/>
        /// (model/shims/BoundaryHidMaestro.cs). Every later call but
        /// <see cref="Post"/> belongs to the same thread, as WPF's calls
        /// belong to its dispatcher's.</summary>
        public BoxCore(Func<IBoxGadget> port, string socketDirectory)
        {
            _dispatcher = Dispatcher.ForThisThread();
            _dispatcher.Wake = () => _wake.Set();
            // A frame Dispatcher.PushFrame runs waits as Pump does, so
            // work posted to it wakes it.
            _dispatcher.Idle = span => _wake.WaitOne(span);
            // The thread runs nothing but the dispatcher's work from here on,
            // as WPF's message loop does with the dispatcher's context set
            // (Dispatcher.cs 2055-2058, PushFrameImpl).
            SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(_dispatcher));
            Dispatcher.UnhandledReport = e => s_line("DISPATCHER " + e.GetType().FullName + ": " + e.Message);
            // App.xaml.cs's application object, made first as PadForge's Main
            // makes it (Program.cs 53), so it is Application.Current
            // (Application.cs 101-117). After the culture is taken it wires the
            // crash net, as OnStartup does before it makes MainWindow
            // (App.xaml.cs 526-532 and 576-590).
            var app = System.Windows.Application.Current == null ? new PadForge.App() : null;
            // App.xaml.cs 278-284, where Windows' display language is read
            // through its row of the language table. A saved pick replaces it
            // as the settings load.
            if (DisplayLanguage != null)
            {
                Thread.CurrentThread.CurrentUICulture = DisplayLanguage;
                System.Globalization.CultureInfo.DefaultThreadCurrentUICulture = DisplayLanguage;
            }
            PadForge.App.CaptureStartupUICulture();
            BoxDates.Follow();
            // The System look goes on before any settings are read, as
            // OnStartup puts it on (App.xaml.cs 571-574). The settings put
            // theirs on once a file is read (SettingsService.cs 2728-2735),
            // so on a box with no file yet no theme was on, and New Theme
            // opened on Light (EmberTheme.DarkGround).
            if (app != null)
            {
                Wpf.Ui.Appearance.ApplicationThemeManager.ApplySystemTheme();
                PadForge.Common.EmberTheme.ApplyAccent();
            }
            app?.WireCrashNet();
            // The dialog's words that name the rows' platform say Linux
            // (PlatformWords.cs).
            PlatformWords.Apply();
            // The box has no display (winshim.c, Displays), and PadForge
            // reads no display as a rectangle of no size (DisplayBounds.cs
            // 69-73 and 106). FlyoutPlacement's monitor seam gives that for
            // the work area a window asks for (FlyoutPlacement.cs 40-43 and
            // 162-167), as Get Profiles does to size itself
            // (GetProfilesDialog.xaml.cs 146-181), in place of user32's
            // monitor calls, two of which winshim.c does not answer. The
            // page sizes and places its windows in the browser's own view
            // (pages/profiles-get.js, sizeFor).
            PadForge.Views.FlyoutPlacement.MonitorSeam = _ => new PadForge.Views.FlyoutPlacement.WorkArea(0, 0, 0, 0, 1.0);
            // The crosshairs go to the box's own display (BoxOverlays.cs).
            OverlayDesktop.Wire();
            PortLink.Check();
            BoxPorts.Gadget = port();
            BoxPorts.SocketDirectory = socketDirectory;
            // PadForge's MIDI output goes to a USB MIDI function on the port
            // (BoxMidiBackend), through PadForge's backend seam.
            PadForge.Common.Input.MidiVirtualController.UseBackendFactoryForTest(() => new BoxMidiBackend());
            // An Apex 4's Controller Screen (shims/BoxApex4.cs), through the
            // seams PadForge's send has for its USB steps.
            BoxApex4.Wire();
            _services = new PadForge.MainWindowServices { Core = this };
            if (BoxPorts.Gadget is IBoxPortLink link) link.LinkDown += OnLinkDown;
            _input = new BoxInput(() => _services._inputService?.Engine,
                i => ViewModel is { } main && i < main.Pads.Count ? main.Pads[i] : null, Line);
            Xbox360Layouts.Engine = () => _services._inputService?.Engine;
            _room = new CableRoom(() => _services._inputService?.Engine, () => ViewModel, Line);
        }

        /// <summary>The display language the box starts under, set before
        /// the box is made: the first browser's, once one is recorded
        /// (PageServer.RecordedLanguage), or null, which is English.</summary>
        public static System.Globalization.CultureInfo DisplayLanguage;

        /// <summary>Takes a display language while the box runs, as the
        /// first browser gives it. With no language picked the interface
        /// follows it, by PadForge's own way back to the display language
        /// (SettingsViewModel.cs 181-189). A picked one stays, and its reset
        /// then goes to this one.</summary>
        internal void TakeDisplayLanguage(System.Globalization.CultureInfo culture)
        {
            PadForge.App.TakeDisplayLanguage(culture);
            if (ViewModel.Settings.LanguageCode.Length == 0) ViewModel.Settings.ResetLanguageToSystemDefault();
        }

        /// <summary>The computer's link to a port's device went down: the
        /// pad presented there stops its motors (PortLink). Runs on any of
        /// the port's threads (IBoxPortLink.LinkDown), so it must not
        /// wait.</summary>
        void OnLinkDown(int port, string word)
        {
            if (_input?.OnLinkDown(port) == true) return;
            int pad = PortLink.StopMotors(_services._inputService?.Engine, port);
            string said = "link down on port " + port + " (" + word + "), "
                + (pad >= 0 ? "pad " + pad + "'s motors set to zero" : "no controller on it");
            if (BoxPorts.Gadget is BoxGadget gadget) gadget.Note(said);
            else s_line("box-gadget: " + said);
        }

        public Dispatcher Dispatcher => _dispatcher;
        public MainViewModel ViewModel => _services._viewModel;
        public InputService Input => _services._inputService;
        public SettingsService Settings => _services._settingsService;
        public DeviceService Devices => _services._deviceService;

        /// <summary>MainWindow's controller page, whose record events the
        /// page's calls raise (PadPage.RecordEvents.cs).</summary>
        public PadForge.Views.PadPage PadPageView => _services.PadPageView;

        /// <summary>MainWindow's Profiles page, x:Name ProfilesPageView, which
        /// carries the page's shortcut lines (ProfilesPage.Shortcuts.cs).</summary>
        public PadForge.Views.ProfilesPage ProfilesPageView => _services.ProfilesPageView;

        /// <summary>MainWindow's Home page, x:Name HomePageView, which carries
        /// the waiting recording card (Recorder.cs).</summary>
        internal PadForge.Views.HomePage HomePageView => _services.HomePageView;

        /// <summary>MainWindow's steps for Home and the engine's switch, which
        /// the page's calls and an outside program's command both run
        /// (PageRoot.Home.cs, Automation.cs).</summary>
        internal PadForge.MainWindowHome Home => _home ??= new PadForge.MainWindowHome(this);
        PadForge.MainWindowHome _home;

        /// <summary>The title bar's mark of the programs connected, and the
        /// extra whose page shows, which hides it (Automation.cs).</summary>
        internal ConnectedMarkView ConnectedMark => _services.ConnectedMark;
        internal void ShowExtra(string key) => _services.ShowExtra(key);

        /// <summary>Read Your Recording's close (Recorder.cs).</summary>
        internal void CloseRecordingReview() => _services.CloseReview();

        /// <summary>MainWindow's constructor's part: the services and their
        /// wiring. Then the device-change hook the constructor adds after them
        /// (MainWindow.xaml.cs 2644 at bb59658c8, SetupHidArrivalHook 6590-6635), which the
        /// box's udev watch feeds on the dispatcher, as Windows posts the
        /// window its WM_DEVICECHANGE (DeviceWatch.cs).</summary>
        public void Create()
        {
            // The layout the box's user picked for the computer
            // (KeyboardLayouts.cs), before the services ask for one.
            KeyboardLayouts.Load();
            _services.Create();
            // PadForge finds out whether MIDI can be picked from Windows' MIDI
            // services (MainWindow.xaml.cs 9625-9663). Here the port carries
            // MIDI, so it can be picked wherever there is a port. The view
            // model is made in the line above.
            if (BoxPorts.Gadget != null)
                ViewModel.Settings.ActiveMidiApi = PadForge.Common.Input.MidiApiKind.InBox;
            // MainWindow.xaml.cs 1010, the Devices page's Bliss-Box actions,
            // which the lines.json MainWindow.Services.cs entry leaves out of
            // the constructor lines above (BlissBox.cs, WireBlissBox).
            _services.WireBlissBox();
            // PadForge's reset deletes the controllers by its own way
            // (MainWindow.xaml.cs 523-540), and their layouts are kept here.
            ViewModel.Settings.ResetRequested += (_, _) => Xbox360Layouts.Forget();
            // PadForge looks where its Screen Overlays stand when one changes.
            // The box's display comes and goes as well.
            OverlayDesktop.Changed += () => Dispatcher.BeginInvoke(Input.ScheduleScreenOverlaySync);
            _deviceWatch = DeviceWatch.Start(kind => Post(() => _services.DeviceChange(kind)), s_line);
        }

        DeviceWatch _deviceWatch;

        /// <summary>The settings file read, as MainWindow's Loaded handler
        /// does first, and Automation's host made. Then the plugins' part,
        /// which the handler starts after them and before the engine
        /// (2689-2696, PluginsHost.cs).</summary>
        public void Initialize()
        {
            _services.Initialize();
            _services.StartPluginsHost();
        }

        /// <summary>The engine started, and then the give-back of an Apex 4,
        /// which MainWindow runs after it (MainWindow.xaml.cs 2704-2721 and
        /// 3287 at bb59658c8), the watch for what types or clicks on the computer the
        /// box plugs into (BoxInput), and the watch for controllers its USB
        /// port left out (CableRoom). The Apex 4 is asked for before the
        /// engine too, since SDL claims it at its first scan.</summary>
        public void Start()
        {
            BoxApex4.GiveBackBeforeSdl(ViewModel.Settings.FlydigiScreenBindings.ToArray());
            _services.Start();
            _services.GiveBackApex4();
            _input.Start();
            _room.Start();
        }

        /// <summary>Add a Controller's create for <paramref name="device"/>
        /// (MainWindow.xaml.cs 6297-6314).</summary>
        public void CreateController(VirtualControllerType type, Guid device) => _services.CreateController(type, device);

        /// <summary>MainWindow's navigation to a page by its tag, its service
        /// lines (MainWindow.xaml.cs 6974-7028).</summary>
        public void NavigateToTag(string tag) => _services.NavigateToTag(tag);

        /// <summary>The message line's decay, which MainWindow's 5 s status
        /// lane runs (MainWindow.xaml.cs 3373-3378 and 3439-3456).</summary>
        public void SweepStatusMessage() => _services.SweepStatusMessage();

        /// <summary>The engine stopped (InputService.Stop), as the core check
        /// ends most of its runs. <see cref="Close"/> is MainWindow's
        /// close.</summary>
        public void Stop() => _services._inputService.Stop();

        /// <summary>A controller is about to be deleted. Those behind it close
        /// up (InputService.CompactSlotsForGaps), so this gives each index the
        /// one its controller has afterwards, and -1 where none is left. On
        /// the model's thread.</summary>
        internal event Action<int[]> SlotsClosingUp;

        internal void SlotsCloseUp(int deleted)
        {
            var created = PadForge.Common.Input.SettingsManager.SlotCreated;
            int next = 0;
            SlotsClosingUp?.Invoke(created.Select((there, i) => there && i != deleted ? next++ : -1).ToArray());
        }

        /// <summary>MainWindow's close, its service lines (the slice's
        /// CloseAsync, MainWindow.xaml.cs 3719-3774): the settings saved if
        /// they changed, the SDL pump stopped, the device service unwired,
        /// and the engine disposed off this thread. The dispatcher runs while
        /// the disposal does, as WPF's runs while OnClosing awaits it. Returns
        /// what the close threw, or null.</summary>
        public Exception Close(TimeSpan wait)
        {
            // From here on the end of a stop starts no engine.
            Home.CloseBegins();
            // The hook goes with the window, before the services close.
            _deviceWatch?.Stop();
            _deviceWatch = null;
            System.Threading.Tasks.Task close;
            try
            {
                // MainWindow.xaml.cs 3679-3682.
                _services.StopPluginsHost();
                close = _services.CloseAsync();
            }
            catch (Exception e)
            {
                return e;
            }
            Pump(wait, () => close.IsCompleted);
            _input.Close();
            _room.Close();
            if (!close.IsCompleted) return new TimeoutException("The close's work ran past " + wait.TotalSeconds + " s.");
            return close.Exception?.InnerException;
        }

        /// <summary>Queues <paramref name="work"/> on the dispatcher from any
        /// thread, as Dispatcher.BeginInvoke does.</summary>
        public void Post(Action work) => _dispatcher.BeginInvoke(work);

        /// <summary>Runs the dispatcher's work and timers for
        /// <paramref name="span"/>, or until <paramref name="until"/> holds
        /// after a round, sleeping between rounds until the next timer is due
        /// or work arrives, 50 ms at most.</summary>
        public void Pump(TimeSpan span, Func<bool> until = null)
        {
            var clock = Stopwatch.StartNew();
            while (clock.Elapsed < span)
            {
                _dispatcher.RunPending();
                var next = _dispatcher.RunTimers();
                if (until != null && until()) return;
                _wake.WaitOne(Dispatcher.WaitMs(next));
            }
        }

        /// <summary>The library PadForge's SDL calls go to. The layer is taken
        /// only when SDL's own calls resolve through it, as SDL_Init does, so a
        /// layer built without SDL in its needed list leaves the box on SDL's
        /// library and says so, in place of failing every SDL call.</summary>
        static IntPtr LoadSdl()
        {
            if (s_sdlCalls != s_sdl)
            {
                IntPtr layer = NativeLibrary.Load(s_sdlCalls);
                if (NativeLibrary.TryGetExport(layer, "SDL_Init", out _)) return layer;
                s_line("NATIVE " + s_sdlCalls + " passes no SDL call, so SDL3 is " + s_sdl);
                s_sdlCalls = s_sdl;
            }
            return NativeLibrary.Load(s_sdl);
        }

        static IntPtr Resolve(string library, Assembly asker)
        {
            if (library == "SDL3") return LoadSdl();
            // Linux's own C library, which the box's shims call
            // (shims/BoundaryHidWrite.cs). .NET's loader finds it.
            if (library == "libc") return IntPtr.Zero;
            // udev's library, which the box's device watch calls
            // (DeviceWatch.cs). .NET's loader finds it too.
            if (library == "libudev.so.1") return IntPtr.Zero;
            // ALSA's library and libsndfile, which the box's sound calls
            // (shims/BoundaryAudio.cs), and the box's own libboxsound beside
            // the program (shims/BoundaryAudioFiles.cs). .NET's loader finds
            // them too.
            if (library == "libasound.so.2" || library == "libsndfile.so.1" || library == "libboxsound.so") return IntPtr.Zero;
            // libusb, which a G19's screen and an Apex 4's send call
            // (shims/BoxG19.cs and shims/BoxApex4.cs).
            if (library == "libusb-1.0.so.0") return IntPtr.Zero;
            // The box's own library for its display (screen/ScreenLib.cs),
            // which the installer builds beside SDL's. A board whose
            // installation is from before it has none.
            if (library == ScreenLib.Lib)
            {
                string at = System.IO.Path.Combine(System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(s_sdl)) ?? ".", library);
                return System.IO.File.Exists(at) ? NativeLibrary.Load(at) : IntPtr.Zero;
            }
            if (s_winshim != null && (asker == typeof(MainViewModel).Assembly || asker == typeof(SdlDiagLog).Assembly)
                && Array.Exists(s_standIns, n => n.Equals(library, StringComparison.OrdinalIgnoreCase)))
                return NativeLibrary.Load(s_winshim);
            if (s_winshim != null && asker == typeof(HIDMaestro.HMController).Assembly
                && Array.Exists(s_hmStandIns, n => n.Equals(library, StringComparison.OrdinalIgnoreCase)))
                return NativeLibrary.Load(s_winshim);
            lock (s_missing)
                if (s_missing.Add(library + " <- " + asker.GetName().Name))
                    s_line("NATIVE missing " + library + " asked by " + asker.GetName().Name);
            return IntPtr.Zero;
        }

        /// <summary>Prints an exception once for each type and first frame of
        /// PadForge's code on the stack. This class's own frames, the handler's
        /// among them, are skipped.</summary>
        static void Note(Exception e)
        {
            if (t_noting) return;
            t_noting = true;
            try
            {
                string where = "?";
                foreach (var frame in new StackTrace(1, false).GetFrames())
                {
                    var type = frame.GetMethod()?.DeclaringType;
                    if (type == null || Ours(type)) continue;
                    string ns = type.Namespace ?? "";
                    if (ns.StartsWith("PadForge", StringComparison.Ordinal) || ns.StartsWith("BoxModel", StringComparison.Ordinal))
                    {
                        where = type.FullName + "." + frame.GetMethod().Name;
                        break;
                    }
                }
                string key = e.GetType().FullName + " @ " + where;
                bool fresh;
                lock (s_seen) fresh = s_seen.Add(key);
                if (fresh)
                {
                    string message = e.Message.Length > 160 ? e.Message.Substring(0, 160) : e.Message;
                    s_line("EXC " + key + ": " + message.ReplaceLineEndings(" "));
                }
            }
            catch (Exception)
            {
            }
            finally
            {
                t_noting = false;
            }
        }

        static bool Ours(Type type)
        {
            for (; type != null; type = type.DeclaringType)
                if (type == typeof(BoxCore)) return true;
            return false;
        }
    }
}
