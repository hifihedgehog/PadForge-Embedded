// CoreCheck --shims: what PadForge's code leans on in the stand-ins for WPF
// (model/shims): a list that follows its source, a timer that ticks in a
// frame, the waits between two timers, a failed call's report, a copy of a
// value with properties, a picture file's frames and a dashed line. Each case
// says what WPF does. A save on a full card is tried as well, and which
// sound outputs are left out for want of a display. It needs no device and no
// page.
using System.Collections.ObjectModel;
using System.Diagnostics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using BoxModel;
using NAudio.CoreAudioApi;
using PadForge.Views;

static class ShimCheck
{
    static int s_failed;

    static void Expect(string what, bool holds, string saw)
    {
        if (!holds) s_failed++;
        Console.WriteLine((holds ? "ok " : "FAIL ") + what + ": " + saw);
    }

    internal static int Run()
    {
        Dispatcher.ForThisThread();
        Lists();
        Formats();
        Timers();
        Calls();
        Values();
        Gif();
        Dashes();
        FullCard();
        EmptySockets();
        Console.WriteLine("RESULT " + (s_failed == 0 ? "every case passed" : s_failed + " cases failed"));
        return s_failed == 0 ? 0 : 1;
    }

    /// <summary>PadForge writes the settings into a new file first, and into
    /// the settings file itself where that fails, but never on a full disk,
    /// since that empties the file (SettingsService.cs WriteWhole). /dev/full
    /// takes no byte, as a full card does.</summary>
    static void FullCard()
    {
        string folder = Directory.CreateTempSubdirectory("box-full-").FullName, file = Path.Combine(folder, "PadForge.xml");
        try
        {
            File.WriteAllText(file, "kept");
            File.CreateSymbolicLink(file + ".tmp", "/dev/full");
            string said = "no error";
            try { PadForge.Services.SettingsService.WriteWhole(file, new byte[100000]); }
            catch (IOException e) { said = "error " + e.HResult; }
            bool kept = new FileInfo(file).Length == 4 && File.ReadAllText(file) == "kept";
            Expect("a save on a full card fails and leaves the settings file as it was", said == "error 28" && kept,
                said + (kept ? ", the settings kept" : ", the settings lost"));
        }
        finally { Directory.Delete(folder, true); }
    }

    /// <summary>The kernel has a sound card for each HDMI socket and opens it
    /// only with a display in the socket, so Output Device lists no card of an
    /// empty one (AlsaEndpoints.NoDisplay).</summary>
    static void EmptySockets()
    {
        string drm = Directory.CreateTempSubdirectory("box-drm-").FullName;
        try
        {
            void Socket(string name, string status)
            {
                Directory.CreateDirectory(Path.Combine(drm, name));
                File.WriteAllText(Path.Combine(drm, name, "status"), status + "\n");
            }
            string LeftOut(string sockets, params string[] cards)
            {
                var some = cards.Where(c => AlsaEndpoints.NoDisplay(c, sockets)).ToArray();
                return some.Length == 0 ? "none" : string.Join(" ", some);
            }
            Socket("card1-HDMI-A-1", "disconnected");
            Socket("card1-HDMI-A-2", "connected");
            Socket("card1-Writeback-1", "disconnected");
            string saw = LeftOut(drm, "vc4hdmi0", "vc4hdmi1", "vc4hdmi2", "Headphones", "vc4hdmi10", "vc4hdmix", "Device");
            Expect("the sound card of an HDMI socket without a display is left out alone", saw == "vc4hdmi0", saw);
            saw = LeftOut(drm, "vc4hdmi");
            Expect("so is the one card of a board with one socket", saw == "vc4hdmi", saw);
            Socket("card1-HDMI-A-1", "connected");
            saw = LeftOut(drm, "vc4hdmi0", "vc4hdmi1", "vc4hdmi");
            Expect("until its display is there", saw == "none", saw);
            saw = LeftOut(Path.Combine(drm, "none"), "vc4hdmi0", "vc4hdmi1");
            Expect("none is left out without a graphics driver", saw == "none", saw);
        }
        finally { Directory.Delete(drm, true); }
    }

    static string State(ListBox box, int raised) =>
        $"item {box.SelectedItem ?? "none"}, index {box.SelectedIndex}, {box.Items.Count} listed, {raised} raised";

    static void Lists()
    {
        var source = new ObservableCollection<string> { "a", "b", "c" };
        var box = new ListBox { ItemsSource = source };
        int raised = 0;
        box.SelectedIndex = 1;
        box.SelectionChanged += (_, _) => raised++;
        source.Insert(0, "new");
        Expect("a picked item keeps its pick at its new place", State(box, raised) == "item b, index 2, 4 listed, 0 raised", State(box, raised));
        source.Remove("b");
        Expect("a picked item that leaves takes the pick with it", State(box, raised) == "item none, index -1, 3 listed, 1 raised", State(box, raised));
        source.Clear();
        Expect("an emptied source empties the list", State(box, raised) == "item none, index -1, 0 listed, 1 raised", State(box, raised));
        box.SelectedValue = "late";
        source.Add("late");
        Expect("a value set before its item picks it when it comes", box.SelectedIndex == 0 && Equals(box.SelectedItem, "late"), State(box, raised));
        var other = new ObservableCollection<string> { "x" };
        box.ItemsSource = other;
        source.Add("y");
        Expect("a list no longer follows the source it had", box.Items.Count == 1, State(box, raised));
        var view = CollectionViewSource.GetDefaultView(new ObservableCollection<string> { "one", "two" });
        box.ItemsSource = view;
        box.SelectedItem = "two";
        view.Filter = o => (string)o == "one";
        Expect("a filter that hides the pick clears it", box.SelectedIndex == -1 && box.Items.Count == 1, State(box, raised));
        var held = new ObservableCollection<string>();
        var gone = Listening(held);
        for (int i = 0; i < 10 && gone.IsAlive; i++)
        {
            GC.Collect();
            GC.WaitForPendingFinalizers();
        }
        Expect("a source that lives on does not keep the list", !gone.IsAlive, gone.IsAlive ? "kept" : "collected");
    }

    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static WeakReference Listening(ObservableCollection<string> source) => new(new ListBox { ItemsSource = source });

    /// <summary>PadForge's dialog of custom telemetry formats, whose editor
    /// follows its list's pick.</summary>
    static void Formats()
    {
        var dialog = new CustomTelemetryFormatsDialog(null);
        string Say() => $"index {dialog.FormatListSelectedIndex}, editor {dialog.EditorScrollVisible}, duplicate {dialog.DuplicateFormatButtonIsEnabled}, delete {dialog.DeleteFormatButtonIsEnabled}";
        dialog.PressAddFormat();
        Expect("a first format is picked", Say() == "index 0, editor True, duplicate True, delete True", Say());
        dialog.PressDeleteFormat();
        Expect("the last format closes the editor as it goes", Say() == "index -1, editor False, duplicate False, delete False", Say());
    }

    static void Timers()
    {
        var dispatcher = Dispatcher.CurrentDispatcher;
        // A Tick that waits in a frame for ten times its interval.
        int ticks = 0, depth = 0, deepest = 0;
        var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(20) };
        timer.Tick += (_, _) =>
        {
            deepest = Math.Max(deepest, ++depth);
            if (++ticks == 1) Frame(200);
            depth--;
        };
        timer.Start();
        while (ticks == 0) dispatcher.RunTimers();
        double pause = dispatcher.RunTimers()?.TotalMilliseconds ?? 0;
        timer.Stop();
        Expect("a timer whose Tick waits does not tick inside it", ticks == 1 && deepest == 1, $"{ticks} ticks, {deepest} deep");
        Expect("and has its whole interval after it", pause > 15, $"{pause:F1} ms to the next");

        // The other ways a Tick sets its own timer.
        var own = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(5) };
        int once = 0;
        own.Tick += (_, _) => { once++; own.Stop(); };
        own.Start();
        Frame(60);
        Expect("a timer stopped in its Tick stays stopped", once == 1 && !own.IsEnabled, once + " ticks");
        var again = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(5) };
        int twice = 0;
        again.Tick += (_, _) =>
        {
            twice++;
            again.Stop();
            again.Interval = TimeSpan.FromSeconds(5);
            again.Start();
        };
        again.Start();
        Frame(60);
        double left = dispatcher.RunTimers()?.TotalMilliseconds ?? 0;
        again.Stop();
        Expect("a timer started again in its Tick keeps the time it was given", twice == 1 && left > 4000, $"{twice} ticks, {left:F0} ms to the next");

        // One wake for each tick, as the box's loop waits in whole
        // milliseconds.
        using var wake = new AutoResetEvent(false);
        int waits = 0;
        var idle = dispatcher.Idle;
        dispatcher.Idle = span =>
        {
            waits++;
            wake.WaitOne(span);
        };
        int beats = 0;
        var beat = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(33) };
        var frame = new DispatcherFrame();
        beat.Tick += (_, _) => { if (++beats == 30) frame.Continue = false; };
        beat.Start();
        Dispatcher.PushFrame(frame);
        beat.Stop();
        dispatcher.Idle = idle;
        Expect("one wait for each tick", waits <= 36, $"{waits} waits for {beats} ticks");
    }

    static void Frame(int ms)
    {
        var frame = new DispatcherFrame();
        var end = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(ms) };
        end.Tick += (_, _) =>
        {
            end.Stop();
            frame.Continue = false;
        };
        end.Start();
        Dispatcher.PushFrame(frame);
    }

    static void Calls()
    {
        var dispatcher = Dispatcher.CurrentDispatcher;
        var before = Dispatcher.UnhandledReport;
        int reported = 0;
        Dispatcher.UnhandledReport = _ => reported++;
        var asked = dispatcher.InvokeAsync(() => { throw new InvalidOperationException("asked"); });
        dispatcher.RunPending();
        Expect("a failed InvokeAsync tells its caller alone", asked.Task.Exception?.InnerException?.Message == "asked" && reported == 0, reported + " reported");
        dispatcher.BeginInvoke(() => { throw new InvalidOperationException("posted"); });
        dispatcher.RunPending();
        Expect("a failed BeginInvoke is reported", reported == 1, reported + " reported");
        Dispatcher.UnhandledReport = before;
    }

    sealed class Row
    {
        public string Fine => "fine";
        public string Broken => throw new InvalidOperationException("no value");
    }

    static void Values()
    {
        bool read;
        try { read = BindingPath.TryRead(new Row(), "Broken.Length", out _); }
        catch (Exception e)
        {
            Expect("a property that throws gives a binding no value", false, e.GetType().Name);
            read = true;
        }
        if (!read) Expect("a property that throws gives a binding no value", BindingPath.TryRead(new Row(), "Fine", out var fine) && Equals(fine, "fine"), "no value, and the one beside it reads");

        var source = new SolidColorBrush(Colors.Red);
        source.SetValue(RenderOptions.EdgeModeProperty, EdgeMode.Aliased);
        source.Freeze();
        var copy = (SolidColorBrush)source.Clone();
        copy.SetValue(RenderOptions.EdgeModeProperty, EdgeMode.Unspecified);
        Expect("a copy's property leaves its source's", source.GetValue(RenderOptions.EdgeModeProperty) is EdgeMode.Aliased && copy.GetValue(RenderOptions.EdgeModeProperty) is EdgeMode.Unspecified,
            source.GetValue(RenderOptions.EdgeModeProperty) + " and " + copy.GetValue(RenderOptions.EdgeModeProperty));
    }

    /// <summary>A GIF whose frames each change a part of the one before, in
    /// noise, so that the file is long. Its codes are written without
    /// compression: a clear code before each 126 pixels keeps them at 8
    /// bits.</summary>
    static byte[] Noise(int size, int frames)
    {
        var file = new MemoryStream();
        void Word(int v) { file.WriteByte((byte)v); file.WriteByte((byte)(v >> 8)); }
        file.Write("GIF89a"u8);
        Word(size);
        Word(size);
        file.Write(new byte[] { 0xF6, 0, 0 });
        for (int i = 0; i < 128; i++) file.Write(new[] { (byte)(i * 2), (byte)(255 - i), (byte)(i * 37) });
        var random = new Random(1);
        for (int f = 0; f < frames; f++)
        {
            int at = f == 0 ? 0 : f % (size / 4), wide = f == 0 ? size : size / 2;
            // Every seventh frame goes back to the one before it, and every
            // fifth leaves the ground.
            int disposal = f % 7 == 6 ? 3 : f % 5 == 4 ? 2 : 1;
            file.Write(new byte[] { 0x21, 0xF9, 4, (byte)(disposal << 2 | 1), 5, 0, 0, 0, 0x2C });
            Word(at);
            Word(at);
            Word(wide);
            Word(wide);
            file.WriteByte(0);
            file.WriteByte(7);
            var codes = new List<byte>();
            for (int p = 0; p < wide * wide; p++)
            {
                if (p % 126 == 0) codes.Add(128);
                codes.Add((byte)random.Next(128));
            }
            codes.Add(129);
            for (int i = 0; i < codes.Count; i += 255)
            {
                int n = Math.Min(255, codes.Count - i);
                file.WriteByte((byte)n);
                file.Write(codes.GetRange(i, n).ToArray());
            }
            file.WriteByte(0);
        }
        file.WriteByte(0x3B);
        return file.ToArray();
    }

    static void Gif()
    {
        byte[] few = Noise(160, 40), many = Noise(160, 960);
        // Each frame in order and the same frames in the other order: what a
        // frame shows does not depend on the ones read before it.
        var a = BoxPictures.Read(few);
        var b = BoxPictures.Read(few);
        var forth = Enumerable.Range(0, a.Frames.Length).Select(i => BoxPictures.DecodeFrame(a, i)).ToArray();
        var back = Enumerable.Range(0, b.Frames.Length).Reverse().Select(i => BoxPictures.DecodeFrame(b, i)).Reverse().ToArray();
        int apart = Enumerable.Range(0, forth.Length).Count(i => !forth[i].AsSpan().SequenceEqual(back[i]) || !forth[i].AsSpan().SequenceEqual(BoxPictures.DecodeFrame(BoxPictures.Read(few), i)));
        Expect("a frame is the same whichever were read before it", forth.Length == 40 && apart == 0, $"{forth.Length} frames, {apart} apart");
        double Each(byte[] file)
        {
            double best = double.MaxValue;
            for (int i = 0; i < 3; i++)
            {
                var picture = BoxPictures.Read(file);
                long from = Stopwatch.GetTimestamp();
                for (int f = 0; f < picture.Frames.Length; f++) BoxPictures.DecodeFrame(picture, f);
                best = Math.Min(best, Stopwatch.GetElapsedTime(from).TotalMilliseconds / picture.Frames.Length);
            }
            return best;
        }
        // The first round compiles the code.
        Each(few);
        double one = Each(few), of = Each(many);
        Expect("a frame of a long GIF takes no longer than one of a short", of < one * 4, $"{one:F3} ms a frame of 40, {of:F3} ms of 960");
    }

    static void Dashes()
    {
        var pen = new Pen(Brushes.White, 1) { DashStyle = new DashStyle(new[] { 3.0, 2.0 }, 0) };
        var visual = new DrawingVisual();
        using (var on = visual.RenderOpen()) on.DrawLine(pen, new Point(0, 1.5), new Point(100, 1.5));
        var picture = new RenderTargetBitmap(100, 3, 96, 96, PixelFormats.Pbgra32);
        picture.Render(visual);
        var pixels = new byte[100 * 3 * 4];
        picture.CopyPixels(pixels, 400, 0);
        double lit = Enumerable.Range(10, 80).Sum(x => pixels[400 + x * 4 + 3]) / 255.0;
        Expect("a dash of 3 and a gap of 2 cover 4 of 5", Math.Abs(lit / 80 - 0.8) < 0.02, $"{lit:F0} of 80 pixels");
    }
}
