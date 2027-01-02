// CoreCheck --guide PICTURE FOLDER: the pictures that the guide shows of the
// box's own display. The pages come from the program's own flow and painter and
// what lies over them from its own layers, with names made for the guide.
// PICTURE is a PNG of 1920x1080 in place of a PC's screen.
using System.Globalization;
using System.Text.Json;
using BoxModel;
using PadForge.Common;
using PadForge.Common.Input;
using PadForge.Common.Input.OnScreenKeyboard;
using PadForge.Engine.Menus;
using PadForge.Engine.RemotePlay.Link;
using PadForge.Services;
using PadForge.Services.RemotePlay;
using PadForge.ViewModels;
using PadForge.Views;
using SkiaSharp;
using System.Windows.Threading;
using Wpf.Ui.Appearance;

static class GuidePictures
{
    const int Width = 1920, Height = 1080;

    sealed class NoOrders : IScreenOrders
    {
        public void Watch(string fingerprint) { }
        public void Stop() { }
        public void View(ScreenView view) { }
        public void Take() { }
        public void Give() { }
    }

    /// <summary>Remote Link that runs, with nobody in range.</summary>
    sealed class NoPairing : IScreenPairing
    {
        public ScreenLinkFacts Now => new() { Ready = true, Runs = true };
        public void TurnOn() { }
        public Task<bool> Ask(ScreenPeer peer, CancellationToken stop) => Task.FromResult(false);
        public Task<bool> Answer(ScreenQuestion question, bool yes, CancellationToken stop) => Task.FromResult(false);
        public void Limit(ScreenQuestion question, bool? gamepadOnly = null, bool? assignments = null) { }
        public void Revoke(string fingerprint) { }
    }

    /// <summary>A box that is on a network, as its network helper
    /// answers.</summary>
    static Task<JsonDocument> Network(object request) => Task.FromResult(JsonDocument.Parse(JsonSerializer.Serialize(request).Contains("networks")
        ? """{"networks":[{"id":"1","ssid":"Home Wi-Fi","signal":90,"security":"wpa-psk"}]}"""
        : """{"state":"connected","network":"Home Wi-Fi","saved":true,"scanning":false}"""));

    /// <summary>The first page with the row of each part, as StreamHost lays
    /// them out.</summary>
    static ScreenPage First()
    {
        var settings = new ScreenSettings(Path.Combine(Path.GetTempPath(), "guide-" + Environment.ProcessId), false, _ => { });
        var flow = new ScreenFlow(new NoOrders(), [new ScreenLink(new NoPairing()), new ScreenNetwork(Network, () => { }), new ScreenCode(() => ("000000", true)), new ScreenSetup(settings, new ScreenShapes(new(), work => work(), () => { }))]);
        ScreenPage page = null;
        for (int i = 0; i < 50; i++, Thread.Sleep(5)) page = flow.Page(Facts(), 100_000 + i * 200);
        return page;
    }

    static ScreenFacts Facts(ScreenPlay play = null) => new()
    {
        Pcs = [new("P1", "Gaming PC", true, true), new("P2", "Office PC", false, false)],
        LinkRuns = true, EngineRuns = true, Decodes = true, Controllers = 1, Address = "http://padforge-embedded.local:8088", Holds = true, Play = play,
    };

    static ScreenPage Of(ScreenFacts facts, bool menu = false)
    {
        var flow = new ScreenFlow(new NoOrders());
        flow.Page(facts, 1100);
        if (menu) flow.Called(facts);
        return flow.Page(facts, 1100);
    }

    internal static int Run(string[] args)
    {
        if (args.Length < 3) { Console.WriteLine("--guide PICTURE FOLDER"); return 2; }
        using var pc = SKBitmap.Decode(args[1]);
        if (pc is not { Width: Width, Height: Height }) { Console.WriteLine("the picture is not 1920x1080"); return 2; }
        Directory.CreateDirectory(args[2]);
        var model = Dispatcher.ForThisThread();
        CultureInfo.CurrentUICulture = CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("en");
        // As BoxCore sets it, and in place of winshim no window is in front.
        FlyoutPlacement.MonitorSeam = _ => new FlyoutPlacement.WorkArea(0, 0, 0, 0, 1.0);
        FlyoutPlacement.ForegroundSeam = () => IntPtr.Zero;
        _ = new System.Windows.Application();
        ApplicationThemeManager.Apply(ApplicationTheme.Dark);
        EmberTheme.ApplyAccent();
        OverlayDesktop.Wire();
        SetUpCheck.Layouts();
        var host = new StreamHost(() => null, _ => { });
        ((IStreamHost)host).Sees(new ScreenDisplay { Socket = "HDMI-1", Name = "TV", Width = Width, Height = Height, CanvasWidth = Width, CanvasHeight = Height });
        var layers = host.NewLayers(() => { });

        // What the display shows after a while: the PC's picture, what the
        // magnifier takes from it, and the drawing on top.
        void Write(string name, ScreenPage page, bool overPicture, int wait = 0)
        {
            using var stack = new ScreenStack(Width, Height, layers);
            var place = overPicture ? new ScreenRect(0, 0, Width, Height) : default;
            for (long until = MenuClock.NowMs + wait + 60; MenuClock.NowMs < until; Thread.Sleep(5))
            {
                model.RunPending();
                model.RunTimers();
                stack.Paint(page, place, MenuClock.NowMs);
            }
            var (_, shown) = stack.Paint(page, place, MenuClock.NowMs);
            using var seen = new SKBitmap(new SKImageInfo(Width, Height, SKColorType.Bgra8888, SKAlphaType.Premul));
            using var canvas = new SKCanvas(seen);
            canvas.Clear(SKColors.Black);
            if (overPicture)
            {
                using var image = SKImage.FromBitmap(pc);
                var smooth = new SKSamplingOptions(SKFilterMode.Linear);
                canvas.DrawImage(image, new SKRect(0, 0, Width, Height), smooth);
                foreach (var (from, to) in ScreenLens.Parts(stack.Zoom, place, Width, Height, 1, 1, ScreenLens.MostParts))
                    canvas.DrawImage(image, new SKRect(from.X / 65536f, from.Y / 65536f, (from.X + from.Width) / 65536f, (from.Y + from.Height) / 65536f),
                        new SKRect(to.X, to.Y, to.X + to.Width, to.Y + to.Height), smooth);
            }
            using var drawing = SKImage.FromPixels(new SKImageInfo(Width, Height, SKColorType.Bgra8888, SKAlphaType.Premul), stack.Pixels, stack.Stride);
            var part = new SKRect(shown.X, shown.Y, shown.X + shown.Width, shown.Y + shown.Height);
            canvas.DrawImage(drawing, part, part, new SKSamplingOptions(SKFilterMode.Nearest));
            canvas.Flush();
            using var data = seen.Encode(SKEncodedImageFormat.Png, 100);
            File.WriteAllBytes(Path.Combine(args[2], name + ".png"), data.ToArray());
            Console.WriteLine(name + ".png");
        }

        Write("on-display-first-page", First(), false);
        var keys = new ScreenKeys("", true, 63, () => { });
        Write("on-display-wifi-password", new ScreenPage("Home Wi-Fi", ScreenGround.Full, "Home Wi-Fi")
            { Line = ScreenWords.Of("RemoteLink_PasswordLabel"), Keys = keys.Look(), Hints = ScreenKeys.Hints, Live = true }, false);
        var play = new ScreenPlay("P1", "Gaming PC") { State = LinkWatchState.Watching, Shown = true, AskedAt = 1000 };
        Write("remote-play-menu", Of(Facts(play), menu: true), true);

        var magnifier = new MagnifierService(_ => { });
        magnifier.Show(new MagnifierData { BorderThickness = 9 });
        var crosshair = new CrosshairOverlay("Crosshair 1");
        crosshair.ShowLook(new() { Length = 26, Thickness = 4, Gap = 10, OutlineThickness = 2 });
        var layer = new ShiftLayerFlyout();
        layer.ShowLayer("Flight", "#3A8BFF", "");
        Write("on-screen-magnifier", null, true, 420);
        layer.Close();
        magnifier.Close();
        crosshair.Close();

        MenuItemDefinition Item(int index, string label) => new() { Index = index, Label = label };
        var ring = new MenuDefinitionEntry
        {
            Kind = MenuKind.Radial, CellCount = 6, HasCenter = true, ShowLabels = true, ScalePercent = 100, PosXPercent = 50, PosYPercent = 50, OpacityPercent = 90, Name = "Trip",
            Items = [Item(0, "Map"), Item(1, "Camera"), Item(2, "Journal"), Item(3, "Land"), Item(4, "Quick Save"), Item(5, "Inventory"), Item(6, "Photos")],
        };
        var menu = new MenuOverlayWindow();
        menu.UpdateFromSnapshot(new InputManager.MenuOverlayState { Menu = ring, HoveredIndex = 1, StampMs = MenuClock.NowMs });
        Write("on-screen-menu", null, true);
        menu.Close();
        return 0;
    }
}
