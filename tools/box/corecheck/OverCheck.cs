// CoreCheck --over: PadForge's overlays on the box's own display
// (model/screen/OverlayWindows.cs and OverlayLayers.cs). PadForge's windows run
// here as in the program, on this thread, and the display's layers are asked as
// the display's thread asks them.
//
// What each window says and in which order, that a flyout ends by itself with a
// display and without one, that a slide's end hides nothing that came after it,
// what a menu draws and what a new pick draws anew, that nobody builds a menu
// for a dark display, that a battery's notices take their turn, and that every
// glyph and every kind of icon has its drawing. With a folder's name it writes
// pictures there, to be looked at.
using System.Diagnostics;
using System.Globalization;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Runtime.Loader;
using BoxModel;
using PadForge.Common;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Menus;
using PadForge.Services;
using PadForge.ViewModels;
using PadForge.Views;
using SkiaSharp;
using System.Windows.Threading;
using Wpf.Ui.Appearance;

static class OverCheck
{
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds, string but = "it does not") => Is(what, holds ? "so" : but, "so");

    static Dispatcher s_model;
    static long Now => MenuClock.NowMs;

    /// <summary>The model's thread goes on until something holds.</summary>
    static bool Until(Func<bool> holds, int most, Action each = null)
    {
        var watch = Stopwatch.StartNew();
        while (true)
        {
            s_model.RunPending();
            s_model.RunTimers();
            each?.Invoke();
            if (holds()) return true;
            if (watch.ElapsedMilliseconds > most) return false;
            Thread.Sleep(3);
        }
    }

    static void Run(int ms, Action each = null) => Until(() => false, ms, each);

    static readonly TimeSpan Short = TimeSpan.FromMilliseconds(80);

    internal static int Run(string[] args)
    {
        s_model = Dispatcher.ForThisThread();
        Dispatcher.UnhandledReport = e => Is("nothing throws", e.ToString(), "");
        CultureInfo.CurrentUICulture = CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("en");
        // As BoxCore sets it, and in place of winshim no window is in front.
        FlyoutPlacement.MonitorSeam = _ => new FlyoutPlacement.WorkArea(0, 0, 0, 0, 1.0);
        FlyoutPlacement.ForegroundSeam = () => IntPtr.Zero;
        _ = new System.Windows.Application();
        ApplicationThemeManager.Apply(ApplicationTheme.Dark);
        EmberTheme.ApplyAccent();
        // Where Debian's fonts are, when the test has them elsewhere.
        if (args.Length > 2) BoxText.DebianFonts = args[2];
        if (args.Length > 1) return Pictures(args[1]);
        WithoutADisplay();
        ASwitch();
        AFlash();
        ADevice();
        ALayer();
        AClose();
        ABattery();
        AMenu();
        ALongLabel();
        AnIcon();
        TheGlyphs();
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    static string Text(FlyoutPicture p) => p?.Face.Text;

    // ----- without a display ------------------------------------------------

    static void WithoutADisplay()
    {
        var flyout = new ProfileSwitchOverlay { Duration = Short };
        flyout.ShowVCsToggle(true);
        Is("a flyout is up at once", flyout.IsUp);
        Is("and ends by itself though nobody looks", Until(() => !flyout.IsUp, 1500));
        flyout.Close();
        var menu = new MenuOverlayWindow();
        menu.UpdateFromSnapshot(new InputManager.MenuOverlayState { Menu = Ring(), HoveredIndex = 1, StampMs = Now });
        Run(20);
        Is("no menu is built for a display that is dark", !menu.IsVisible && Overlays.Menu.Look(null, 0) == null);
        menu.Close();
    }

    // ----- the flyout ---------------------------------------------------------

    /// <summary>A display that looks: what it is shown, one text after the
    /// other.</summary>
    sealed class Watch : IDisposable
    {
        internal readonly IScreenLayer[] Layers = OverlayLayers.All(() => { });
        internal readonly ScreenStack Stack;
        internal readonly List<string> Seen = new();
        internal int Changes;
        readonly OverlaySlot<FlyoutPicture> _slot;

        internal Watch(OverlaySlot<FlyoutPicture> slot, int width = 1920, int height = 1080)
        {
            _slot = slot;
            Stack = new ScreenStack(width, height, Layers);
            Turn();
        }

        internal void Turn()
        {
            if (!Stack.Paint(null, default, Now).Changed.Empty) Changes++;
            string text = Text(_slot?.Look(null, Now));
            if (text != null && (Seen.Count == 0 || Seen[^1] != text)) Seen.Add(text);
        }

        public void Dispose()
        {
            Stack.Dispose();
            foreach (var layer in Layers) layer.Dispose();
        }
    }

    static void ASwitch()
    {
        using var display = new Watch(Overlays.Switch);
        int asked = 0;
        var flyout = new ProfileSwitchOverlay
        {
            Duration = Short, Output = OverlayOutput.RivaTuner,
            CheckInitState = () => ++asked < 6 ? (true, false) : (false, true),
            CheckAnyOffline = () => true,
        };
        flyout.ShowProfileName("Racing");
        bool flashed = false, still = false;
        Is("a profile switch goes through its lines and ends", Until(() => !flyout.IsUp, 6000, () =>
        {
            display.Turn();
            var picture = Overlays.Switch.Look(null, Now);
            if (picture?.Face.Text == "Initializing" && picture.Flash != null) flashed = true;
            if (picture?.Face.Text == "Forging" && picture.Flash == null) still = true;
        }));
        Is("in their order", string.Join(", ", display.Seen), "Racing, Initializing, Forging, One or more controllers offline");
        Is("the icon flashes while the controllers start, and stops after", flashed && still);
        Run(30, display.Turn);
        Is("then nothing is left on the display", display.Layers.All(l => l.Place.Empty) && Overlays.Switch.Look(null, Now) == null);
        flyout.Close();
    }

    /// <summary>A flash changes the icon alone.</summary>
    static void AFlash()
    {
        const int W = 960, H = 540;
        using var display = new Watch(null, W, H);
        var layer = (FlyoutLayer)display.Layers[^1];
        var stage = new ScreenStage(W, H, 0.5, default, null);
        var flyout = new ProfileSwitchOverlay { Duration = Short, CheckInitState = () => (true, false) };
        flyout.ShowProfileName("Racing");
        Until(() => Overlays.Switch.Look(null, Now) is { Flash: not null } picture && !picture.Slide.Runs(Now), 3000);
        layer.Look(stage, Now);
        byte[] last = Pixels(layer, W, H);
        int shades = 0;
        string wrong = "";
        for (int i = 0; i < 8; i++)
        {
            Run(60);
            if (!layer.Look(stage, Now)) continue;
            byte[] now = Pixels(layer, W, H);
            wrong += Outside(last, now, W, layer.Changed);
            if (layer.Changed.Width >= layer.Place.Width / 4) wrong += $" {layer.Changed} of {layer.Place}";
            last = now;
            shades++;
        }
        Is("a flash draws the icon alone", shades > 4 && wrong == "", $"{shades} shades{wrong}");
        flyout.StopTimers();
        flyout.Close();
    }

    static void ADevice()
    {
        using var display = new Watch(Overlays.Switch);
        var layer = display.Layers[2];
        var flyout = new ProfileSwitchOverlay { Duration = TimeSpan.FromMilliseconds(400) };
        flyout.ShowDeviceOverlay("DualSense disconnected", connected: false);
        Is("a flyout slides in", Until(() => Overlays.Switch.Look(null, Now)?.Slide is { } s && !s.Runs(Now), 1000, display.Turn));
        display.Turn();
        int changes = display.Changes;
        var place = layer.Place;
        for (int i = 0; i < 5; i++) display.Turn();
        Is("standing still, it costs nothing", display.Changes == changes && layer.Rests(Now) == int.MaxValue, $"{display.Changes - changes} times drawn, {layer.Rests(Now)}");
        Is("at the bottom center", $"{Math.Abs(place.X * 2 + place.Width - 1920) < 2} {place.Y + place.Height}", "True 1080");
        // In place, and again while it slides away.
        flyout.UpdateDeviceOverlay("DualSense is back", connected: true, restartTime: true);
        Run(10, display.Turn);
        Is("another line comes where it stands", Text(Overlays.Switch.Look(null, Now)) + " " + Overlays.Switch.Look(null, Now)?.Slide?.At(Now), "DualSense is back 0");
        Is("it slides away after its time", Until(() => Overlays.Switch.Look(null, Now)?.Slide?.To == 80, 1500, display.Turn));
        flyout.UpdateDeviceOverlay("DualSense disconnected again", connected: false, restartTime: true);
        bool gone = Until(() => Overlays.Switch.Look(null, Now) == null, 140, display.Turn);
        var now = Overlays.Switch.Look(null, Now);
        Is("a line that comes meanwhile stands, and the slide's end leaves it", !gone && now is { Slide: null, Y: 0 } && !layer.Place.Empty, $"{gone} {now}");
        Is("until its own time is over", Until(() => !flyout.IsUp, 2000, display.Turn));
        Is("every line was seen", string.Join(", ", display.Seen), "DualSense disconnected, DualSense is back, DualSense disconnected again");
        flyout.Close();
    }

    static void ALayer()
    {
        using var display = new Watch(Overlays.Layer);
        var flyout = new ShiftLayerFlyout();
        flyout.ShowLayer("Driving", "#37C852", "");
        Run(340, display.Turn);
        var first = Overlays.Layer.Look(null, Now);
        Is("a layer shows its name, color and the shift sign", $"{first?.Face.Text} {first?.Face.Dot} {(int)(first?.Face.Icon.Emoji?[0] ?? '?'):X}", "Driving #ff37c852 21E7");
        flyout.ShowLayer("Flying", "", "");
        Run(10, display.Turn);
        var second = Overlays.Layer.Look(null, Now);
        Is("the next one changes it where it stands", $"{second?.Face.Text} {second?.Face.Dot} {second?.Slide?.At(Now)}", "Flying #ff888888 0");
        Is("it stays while it is kept alive", flyout.KeepAlive());
        flyout.HideFlyout();
        Is("and slides away when the layer ends", Until(() => Overlays.Layer.Look(null, Now) == null, 1000, display.Turn) && !flyout.KeepAlive());
        flyout.Close();
    }

    static void AClose()
    {
        using var display = new Watch(Overlays.Switch);
        var old = new ProfileSwitchOverlay { Duration = TimeSpan.FromMilliseconds(20) };
        old.ShowVCsToggle(false);
        Until(() => Overlays.Switch.Look(null, Now)?.Slide?.To == 80, 1500, display.Turn);
        old.StopTimers();
        old.Close();
        Is("a window that closes leaves at once", Overlays.Switch.Look(null, Now) == null);
        var young = new ProfileSwitchOverlay { Duration = TimeSpan.FromSeconds(1) };
        young.ShowVCsToggle(true);
        Run(330, display.Turn);
        Is("and the end of its slide leaves the next one alone", Text(Overlays.Switch.Look(null, Now)), "Virtual Controllers Enabled");
        young.StopTimers();
        young.Close();
    }

    /// <summary>A battery's notices, by the calls PadForge makes for its tray
    /// balloon: the settings page's test, then a full one while that is
    /// up.</summary>
    static void ABattery()
    {
        // The input service asks Windows for its displays as it is made.
        if (!NativeLibrary.TryLoad("libwinshim.so", out var windows))
        {
            Console.WriteLine("note a battery's notices are not checked: libwinshim.so is not in LD_LIBRARY_PATH");
            return;
        }
        AssemblyLoadContext.Default.ResolvingUnmanagedDll += (_, name) => name.EndsWith(".dll") ? windows : IntPtr.Zero;
        using var display = new Watch(Overlays.Switch);
        var main = new MainViewModel();
        main.Dashboard.OverlayDurationSeconds = 1;
        var input = new InputService(main);
        var services = (PadForge.MainWindowServices)RuntimeHelpers.GetUninitializedObject(typeof(PadForge.MainWindowServices));
        services._inputService = input;
        var window = new PadForge.MainWindow { Services = services };
        System.Windows.Application.Current.MainWindow = window;
        var words = PadForge.Resources.Strings.Strings.Instance;
        string low = string.Format(words.Battery_LowText_Format, words.Battery_UnnamedController, main.Settings.BatteryNotifyThreshold);
        var inks = new List<string>();
        var stayed = new List<long>();
        string was = null;
        long since = 0;
        void Look()
        {
            display.Turn();
            var face = Overlays.Switch.Look(null, Now)?.Face;
            if (face?.Text == was) return;
            if (was != null) stayed.Add(Now - since);
            if (face != null) inks.Add($"{(int)face.Icon.Glyph[0]:X} {face.Icon.Ink}");
            (was, since) = (face?.Text, Now);
        }
        input.TestBatteryNotification();
        input.TestBatteryNotification();
        window.ShowTrayBalloon(words.Battery_FullTitle, string.Format(words.Battery_FullText_Format, "DualSense"));
        Until(() => display.Seen.Count == 2 && was == null, 9000, Look);
        Is("a low battery shows once, and a full one after it", string.Join(", ", display.Seen), low + ", DualSense: fully charged");
        Is("the low one with the amber sign, the full one with the check", string.Join(", ", inks), "E7BA #ffffb900, E73E #ff37c852");
        Is("the low one stays twice as long", stayed.Count == 2 && Math.Abs(stayed[0] - 2250) < 400 && Math.Abs(stayed[1] - 1250) < 400, string.Join(", ", stayed));
        // One that comes while something else has the flyout waits for it.
        window.ShowTrayBalloon(words.Battery_LowTitle, "one");
        Until(() => was == "one", 2000, Look);
        window.ShowTrayBalloon(words.Battery_LowTitle, "two");
        Run(700, Look);
        Is("another waits until the flyout is free", was, "one");
        Is("and shows then", Until(() => was == "two", 4000, Look));
        System.Windows.Application.Current.MainWindow = null;
        input.Dispose();
        Run(20, Look);
        Is("it leaves with the service", was, null);
    }

    // ----- the menu -----------------------------------------------------------

    static MenuItemDefinition Item(int index, string label, string icon = "", int size = 100) => new() { Index = index, Label = label, Icon = icon, IconScalePercent = size };

    static string Emoji(int code) => char.ConvertFromUtf32(code);

    static MenuDefinitionEntry Ring() => new()
    {
        Kind = MenuKind.Radial, CellCount = 8, HasCenter = true, ShowLabels = true, ScalePercent = 100, PosXPercent = 50, PosYPercent = 50, OpacityPercent = 90, Name = "Weapons",
        Items = [Item(0, "Holster"), Item(1, "Pistol", Emoji(0x1F52B)), Item(2, "Shotgun"), Item(3, "Medkit", Emoji(0x2764)), Item(4, "Throw Grenade Far"), Item(5, "Map", Emoji(0x2605)), Item(6, "Repair Everything Now Please")],
    };

    static MenuDefinitionEntry Grid(string icon = "") => new()
    {
        Kind = MenuKind.Grid, CellCount = 9, ShowLabels = true, ScalePercent = 100, PosXPercent = 25, PosYPercent = 40, OpacityPercent = 100, Name = "Grid",
        Items = [Item(0, "Save", icon), Item(1, "Load"), Item(2, "Inventory", icon, 200), Item(4, "Quick Travel to the Nearest Town"), Item(8, "Quit", Emoji(0x2716))],
    };

    static MenuDefinitionEntry Bar(string icon = "") => new()
    {
        Kind = MenuKind.Hotbar, CellCount = 6, ShowLabels = false, ScalePercent = 80, PosXPercent = 50, PosYPercent = 100, OpacityPercent = 60, Name = "Bar",
        Items = [Item(0, "One", icon), Item(1, "Two", Emoji(0x2694)), Item(2, "Three", icon, 60), Item(5, "Six")],
    };

    static InputManager.MenuOverlayState State(MenuDefinitionEntry menu, int hovered) => new() { Menu = menu, HoveredIndex = hovered, StampMs = Now };

    static byte[] Pixels(IScreenLayer layer, int width, int height)
    {
        using var all = new SKBitmap(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul));
        using var canvas = new SKCanvas(all);
        canvas.Clear(SKColors.Transparent);
        if (!layer.Place.Empty) layer.Draw(canvas);
        canvas.Flush();
        return all.GetPixelSpan().ToArray();
    }

    /// <summary>The first pixel that is new and not in the place that is named
    /// as changed, or nothing.</summary>
    static string Outside(byte[] before, byte[] after, int width, ScreenRect place)
    {
        for (int at = 0; at < after.Length; at += 4)
        {
            int x = at / 4 % width, y = at / 4 / width;
            if (!after.AsSpan(at, 4).SequenceEqual(before.AsSpan(at, 4)) && (x < place.X || x >= place.X + place.Width || y < place.Y || y >= place.Y + place.Height))
                return $" {x}, {y} changed outside of {place}";
        }
        return "";
    }

    static void AMenu()
    {
        const int W = 1280, H = 720;
        using var display = new Watch(null, W, H);
        var stage = new ScreenStage(W, H, 1, default, null);
        foreach (var (name, menu, picks) in new[] { ("a ring", Ring(), new[] { -1, 1, 2, 0, 7, -1 }), ("a grid", Grid(), [-1, 0, 4, 3, 8]), ("a bar", Bar(), [0, 1, 5]) })
        {
            var window = new MenuOverlayWindow();
            // The display's thread has looked, so there is one to build it for.
            var layer = (MenuLayer)display.Layers[0];
            display.Turn();
            int built = 0;
            string wrong = "";
            IReadOnlyList<MenuPart> before = null;
            byte[] last = null;
            // Nothing is built for a display that has not asked for a second,
            // and the comparison below can take longer than that.
            void Show(int pick)
            {
                Overlays.Menu.Look(null, Now);
                window.UpdateFromSnapshot(State(menu, pick));
            }
            foreach (int pick in picks)
            {
                Show(pick);
                s_model.RunPending();
                bool changed = layer.Look(stage, Now);
                if (changed) built++;
                var parts = Overlays.Menu.Look(null, Now)?.Parts;
                if (parts == null) { wrong = "nothing to draw"; break; }
                int differ = before == null ? 0 : parts.Zip(before).Count(p => p.First != p.Second);
                if (differ > 6) wrong += $" pick {pick} changed {differ} of {parts.Count} parts";
                before = parts;
                // A layer that sees the menu for the first time draws all of it.
                using var alone = new MenuLayer(() => { });
                alone.Look(stage, Now);
                byte[] a = Pixels(layer, W, H), b = Pixels(alone, W, H);
                // A curve that the edge of a new part cuts differs by a shade
                // from one drawn whole.
                int far = a.Zip(b).Max(p => Math.Abs(p.First - p.Second)), many = a.Zip(b).Count(p => Math.Abs(p.First - p.Second) > 8);
                if (far > 64 || many > 400) wrong += $" pick {pick}: {many} bytes differ from a menu drawn whole, by {far} at most";
                // What it names as changed holds every pixel that is new.
                var c = layer.Changed;
                if (last == null ? c != layer.Place : c.Empty || c == layer.Place) wrong += $" pick {pick} names {c} of {layer.Place} as changed";
                if (last != null) wrong += Outside(last, a, W, c);
                last = a;
                // Once more, and nothing is new.
                Show(pick);
                s_model.RunPending();
                if (layer.Look(stage, Now)) wrong += $" pick {pick} is drawn twice";
            }
            Is($"{name} is drawn, and a pick draws its cells alone", $"{built} of {picks.Length}{wrong}", $"{picks.Length} of {picks.Length}");
            Is($"{name} lies on the display", layer.Place == layer.Place.Within(W, H), layer.Place.ToString());
            menu.Items[0].Label = "Renamed";
            Thread.Sleep(260);
            Show(0);
            s_model.RunPending();
            Is($"{name} follows a change of its cells", layer.Look(stage, Now));
            window.UpdateFromSnapshot(null);
            s_model.RunPending();
            Is($"{name} leaves", layer.Look(stage, Now) && layer.Place.Empty && !window.IsVisible);
            window.Close();
        }
        var large = Ring();
        large.ScalePercent = 400;
        var big = new MenuOverlayWindow();
        big.UpdateFromSnapshot(State(large, 3));
        s_model.RunPending();
        display.Layers[0].Look(stage, Now);
        Is("a menu four times its size still fits", display.Layers[0].Place.ToString(), new ScreenRect((W - H) / 2, 0, H, H).ToString());
        big.Close();
    }

    // ----- an icon ------------------------------------------------------------

    /// <summary>PadForge's own picture as a file.</summary>
    static string PictureFile(string folder)
    {
        string path = Path.Combine(folder, "over-check-icon.png");
        using var from = typeof(OverlayLayers).Assembly.GetManifestResourceStream("PadForge.Resource.Resources/PadForge-icon.png");
        using var to = File.Create(path);
        from.CopyTo(to);
        return path;
    }

    /// <summary>A label and a layer's name of 4,000,000 characters, as a profile
    /// from somebody else can have. The menu is built on the thread that every
    /// page waits for, and the layer's name is laid out on the one that shows the
    /// picture.</summary>
    static void ALongLabel()
    {
        string Times(string text) => string.Concat(Enumerable.Repeat(text, 4_000_000 / text.Length));
        foreach (var (what, label) in new[]
        {
            ("one word", Times("W")), ("many words", Times("word ")), ("characters that take no room", Times(((char)0x200B).ToString())),
            ("words from right to left", Times((char)0x5D0 + " ")), ("empty lines", Times("\n")),
        })
        {
            Overlays.Menu.Look(null, Now);
            var menu = Grid();
            menu.Items[4].Label = label;
            var window = new MenuOverlayWindow();
            var watch = Stopwatch.StartNew();
            window.UpdateFromSnapshot(State(menu, 0));
            s_model.RunPending();
            Is($"a menu with a label of 4,000,000 characters is up at once, {what}", watch.ElapsedMilliseconds < 2000 && Overlays.Menu.Look(null, Now)?.Parts.Count > 0,
                $"{watch.ElapsedMilliseconds} ms, {Overlays.Menu.Look(null, Now)?.Parts.Count ?? 0} parts");
            window.Close();
            using var display = new Watch(Overlays.Layer);
            var layer = new ShiftLayerFlyout();
            watch.Restart();
            layer.ShowLayer(label, "", "");
            s_model.RunPending();
            display.Turn();
            long took = watch.ElapsedMilliseconds;
            Is($"and a layer of that name is, {what}", took < 1000 && Until(() => !display.Layers.All(l => l.Place.Empty), 1000, display.Turn), took + " ms");
            layer.Close();
        }
    }

    /// <summary>A picture that is a file, one out of a package of icons, and one
    /// that is gone, on a menu's cells and before a layer's name.</summary>
    static void AnIcon()
    {
        string folder = Directory.CreateTempSubdirectory("over-check").FullName, file = PictureFile(folder), package = Path.Combine(folder, "Check" + IconPackageManager.FileExtension);
        IconPackageManager.ExportPackage(package, "Check", [file]);
        string name = IconPackageManager.Register(package), entry = IconPackageManager.MakeRef(name, IconPackageManager.ListIcons(name).FirstOrDefault());
        foreach (var (what, icon, there) in new[] { ("a file", file, true), ("a package's entry", entry, true), ("a file that is gone", Path.Combine(folder, "gone.png"), false) })
        {
            Overlays.Menu.Look(null, Now);
            var menu = new MenuOverlayWindow();
            menu.UpdateFromSnapshot(State(Bar(icon), 0));
            var layer = new ShiftLayerFlyout();
            layer.ShowLayer("Combat", "", icon);
            s_model.RunPending();
            var sign = Overlays.Layer.Look(null, Now)?.Face.Icon;
            Is($"{what} as an icon", $"{Overlays.Menu.Look(null, Now)?.Parts.OfType<MenuIcon>().Count()} on the menu, {(sign?.Picture != null ? "a picture" : sign?.Emoji)} on the flyout",
                there ? "2 on the menu, a picture on the flyout" : $"0 on the menu, {(char)0x21E7} on the flyout");
            menu.Close();
            layer.Close();
        }
        IconPackageManager.Unregister(name);
        Directory.Delete(folder, true);
    }

    // ----- the glyphs -----------------------------------------------------------

    static void TheGlyphs()
    {
        var none = new List<string>();
        foreach (var field in typeof(InputDeviceType).GetFields().Where(f => f.FieldType == typeof(int)))
        {
            int type = (int)field.GetValue(null);
            string glyph = DeviceTypeGlyph.For(type);
            if (glyph.Length == 1 ? !OverlayGlyphs.StandIns.ContainsKey(glyph[0]) : DeviceTypeGlyph.ShapeFor(type) == null) none.Add(field.Name);
        }
        Is("every kind of device has a drawing", string.Join(", ", none), "");
        Is("every stand-in has its outline", string.Join(", ", OverlayGlyphs.StandIns.Values.Where(s => OverlayGlyphs.OutlineOf(s.Symbol) == null).Select(s => s.Symbol)), "");
        // Every icon the picker offers. The four arrows among them, one of
        // which is the shift sign, come from one of Debian's fonts.
        var unseen = new SortedSet<int>();
        foreach (string icon in ShiftActivatorDialog.EmojiCatalog.SelectMany(c => c.Emojis))
            BoxText.Unseen(BoxText.Lay(new BoxText.Request { Text = icon, Culture = CultureInfo.CurrentUICulture, Family = TextFaces.Emoji, EmSize = 18, MaxHeight = 1000 }), unseen);
        bool debian = File.Exists(Path.Combine(BoxText.DebianFonts, "noto/NotoSansSymbols2-Regular.ttf"));
        if (!debian) Console.WriteLine("note Debian's fonts are not here, so the arrows are not looked at");
        Is("a font draws every icon the picker offers", string.Join(", ", unseen.Where(c => debian || c is < 0x21E6 or > 0x21E9).Select(c => c.ToString("X"))), "");
    }

    // ----- the pictures -----------------------------------------------------------

    static ScreenPage Page()
    {
        var flow = new ScreenFlow(new Nobody());
        return flow.Page(new ScreenFacts
        {
            Pcs = [new("D1", "Living Room", true, true), new("A2", "Attic", false, false)], LinkRuns = true, EngineRuns = true, Decodes = true, Controllers = 2,
            Address = "http://padforge-embedded-c758.local:8088", Holds = true, Others = true,
        }, 1100);
    }

    sealed class Nobody : IScreenOrders
    {
        public void Watch(string fingerprint) { }
        public void Stop() { }
        public void View(ScreenView view) { }
        public void Take() { }
        public void Give() { }
    }

    static int Pictures(string folder)
    {
        Directory.CreateDirectory(folder);
        string icon = PictureFile(Path.GetTempPath());

        void Write(string name, int width, int height, ScreenPage page, Action show, int wait = 420)
        {
            using var display = new Watch(null, width, height);
            show();
            var stage = page;
            Run(wait, () => display.Stack.Paint(stage, default, Now));
            var (_, shown) = display.Stack.Paint(page, default, Now);
            using var both = new SKBitmap(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul));
            using var canvas = new SKCanvas(both);
            // What a PC's picture might be.
            using (var paint = new SKPaint { Shader = SKShader.CreateLinearGradient(new(0, 0), new(width, height), [new(30, 90, 60), new(210, 190, 140), new(40, 60, 120)], SKShaderTileMode.Clamp) }) canvas.DrawPaint(paint);
            using var drawing = new SKBitmap();
            drawing.InstallPixels(new SKImageInfo(width, height, SKColorType.Bgra8888, SKAlphaType.Premul), display.Stack.Pixels, display.Stack.Stride);
            var part = new SKRect(shown.X, shown.Y, shown.X + shown.Width, shown.Y + shown.Height);
            canvas.DrawBitmap(drawing, part, part);
            canvas.Flush();
            using var data = both.Encode(SKEncodedImageFormat.Png, 90);
            using var to = File.Create(Path.Combine(folder, name + ".png"));
            data.SaveTo(to);
        }

        var time = TimeSpan.FromSeconds(30);
        void Switch(string name, int width, int height, ScreenPage page, Action<ProfileSwitchOverlay> show, int wait = 420)
        {
            var flyout = new ProfileSwitchOverlay { Duration = time, CheckInitState = () => (true, false) };
            Write(name, width, height, page, () => show(flyout), wait);
            flyout.StopTimers();
            flyout.Close();
        }
        void Layer(string name, int width, int height, ScreenPage page, string text, string color, string sign)
        {
            var flyout = new ShiftLayerFlyout();
            Write(name, width, height, page, () => flyout.ShowLayer(text, color, sign));
            flyout.Close();
        }
        void Menu(string name, int width, int height, ScreenPage page, MenuDefinitionEntry menu, int pick)
        {
            var window = new MenuOverlayWindow();
            Write(name, width, height, page, () => window.UpdateFromSnapshot(State(menu, pick)), 60);
            window.Close();
        }

        foreach (var theme in new[] { ApplicationTheme.Dark, ApplicationTheme.Light })
        {
            ApplicationThemeManager.Apply(theme);
            EmberTheme.ApplyAccent();
            string t = theme == ApplicationTheme.Dark ? "dark" : "light";
            Switch($"{t}-profile", 1920, 1080, null, f => f.ShowProfileName("Racing"));
            Switch($"{t}-enabled-page", 1920, 1080, Page(), f => f.ShowVCsToggle(true));
            Switch($"{t}-disabled", 1280, 720, null, f => f.ShowVCsToggle(false));
            Switch($"{t}-device", 1920, 1080, null, f => f.ShowDeviceOverlay("DualSense disconnected", false));
            Switch($"{t}-wheel", 1920, 1080, null, f => f.ShowDeviceOverlay("G29 Driving Force: no virtual controller uses it", true, null, DeviceTypeGlyph.ShapeFor(InputDeviceType.Driving)));
            Layer($"{t}-layer", 1920, 1080, null, "Driving", "#3A8BFF", "");
            Menu($"{t}-ring", 1920, 1080, null, Ring(), 3);
            Menu($"{t}-grid", 1920, 1080, null, Grid(icon), 2);
        }
        ApplicationThemeManager.Apply(ApplicationTheme.Dark);
        EmberTheme.ApplyAccent();
        Switch("slide", 1920, 1080, null, f => f.ShowProfileName("Racing"), 70);
        Switch("mouse", 1920, 1080, null, f => f.ShowDeviceOverlay("MX Master 3S: no virtual controller uses it", true, DeviceTypeGlyph.For(InputDeviceType.Mouse)));
        Switch("long-small", 640, 480, null, f => f.ShowDeviceOverlay("DualSense, Xbox Wireless Controller, Switch Pro Controller, 8BitDo Ultimate and 3 more devices disconnected", false));
        Layer("layer-picture", 1920, 1080, Page(), "A layer whose name somebody made as long as it can be, and then some more of it", "#FFB900", icon);
        Layer("layer-emoji", 1280, 720, null, "Combat", "", Emoji(0x2694));
        Menu("bar", 1920, 1080, null, Bar(icon), 1);
        Menu("ring-small", 640, 480, null, Ring(), 0);
        Menu("ring-page", 1920, 1080, Page(), Ring(), 5);
        foreach (string language in new[] { "ar", "ja", "ru" })
        {
            CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo(language);
            PadForge.Resources.Strings.Strings.ChangeCulture(CultureInfo.CurrentUICulture);
            Switch("enabled-" + language, 1920, 1080, null, f => f.ShowVCsToggle(true));
            Layer("layer-" + language, 1920, 1080, null, PadForge.Resources.Strings.Strings.Instance.Pad_Shift_BaseTabLabel, "#37C852", "");
        }
        File.Delete(icon);
        Console.WriteLine("RESULT the pictures are written");
        return s_failed == 0 ? 0 : 1;
    }
}
