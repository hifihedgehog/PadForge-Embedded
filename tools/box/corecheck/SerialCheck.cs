// CoreCheck --screen SDL_LIBRARY: the picture PadForge sends to a Flydigi
// screen's port, in a process readied as the box readies its own
// (BoxCore.Prepare), with the stand-in library beside SDL_LIBRARY. It prints
// the COM ports PadForge lists (SerialControllers.ListComPorts), then takes
// the port FlydigiScreenSender finds by its IDs, opens it as the sender does
// and uploads a picture of one frame and one of three, printing each one's
// length and CRC-32. tools/linux-probe/flydigi-screen.py answers at the
// port's other end and prints the same of what came in.
//
// CoreCheck --serial SDL_LIBRARY SECONDS CONTROLLER: a serial controller
// added through PadForge's Pair dialog, as the page adds one
// (model/PairDevice.Serial.cs). It picks the family and CONTROLLER, a name of
// the dialog's list, presses Add on the first port, and hands the list to
// SDL as MainWindow does (MainWindow.xaml.cs 817-821). Then it reads the
// controller for SECONDS as PadForge reads a device (SdlDeviceWrapper) and
// prints each state, presses Remove, and says whether SDL let it go.
using PadForge.Common.Input;
using PadForge.Common.Input.Flydigi;
using PadForge.Engine;
using PadForge.Engine.Flydigi;
using SDL3;

static class SerialCheck
{
    internal static int Screen(string[] args)
    {
        string sdl = Path.GetFullPath(args[1]);
        BoxModel.BoxCore.Prepare(sdl, Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so"), Console.WriteLine);
        foreach (var port in SerialControllers.ListComPorts())
            Console.WriteLine("PORT " + port.PortName + " | " + port.InstanceId + " | " + port.FriendlyName);
        var found = FlydigiScreenSender.BootloaderPorts();
        Console.WriteLine("SCREEN PORTS " + string.Join(", ", found));
        if (found.Count != 1) return 1;
        foreach (int frames in new[] { 1, 3 })
        {
            var picture = new List<byte[]>();
            for (int f = 0; f < frames; f++) picture.Add(Frame(f));
            byte[] data = FlydigiScreenFormat.Join(picture);
            Console.WriteLine("MEANT " + data.Length + " bytes, crc32 " + Crc(data).ToString("x8"));
            var clock = System.Diagnostics.Stopwatch.StartNew();
            using var link = FlydigiScreenSender.OpenPort(found[0]);
            if (link == null)
            {
                Console.WriteLine("the port did not open");
                return 1;
            }
            uint at = FlydigiScreenSender.Upload(link, picture, 100, true, null, default);
            Console.WriteLine("SENT to " + at.ToString("X8") + " in " + clock.ElapsedMilliseconds + " ms");
        }
        return 0;
    }

    internal static int Dialog(string[] args)
    {
        string sdl = Path.GetFullPath(args[1]), wanted = args[3];
        double seconds = double.Parse(args[2], System.Globalization.CultureInfo.InvariantCulture);
        BoxModel.BoxCore.Prepare(sdl, Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so"), Console.WriteLine);
        if (!SDL.SDL_Init(SDL.SDL_INIT_JOYSTICK | SDL.SDL_INIT_GAMEPAD)) return 1;
        var settings = new PadForge.ViewModels.SettingsViewModel();
        settings.SerialControllersChanged += (_, _) => InputManager.ApplySerialControllers(settings.SerialControllers);
        var dialog = new PadForge.Views.PairDeviceDialog(settings);
        dialog.PickFamily(3);
        Console.WriteLine("DIALOG " + dialog.TitleText + " | " + dialog.InstructionsTextText + " | rows " + dialog.SerialPickersShown);
        Console.WriteLine("PORTS " + dialog.SerialPorts.Replace("\n", " / ") + " | picked " + dialog.SerialPort);
        Console.WriteLine("CONTROLLERS " + dialog.SerialNames.Split('\n').Length + " | button " + dialog.PairContent + " " + dialog.PairEnabled);
        dialog.PickController(Array.IndexOf(dialog.SerialNames.Split('\n'), wanted));
        dialog.PressPair();
        Console.WriteLine("ADDED " + dialog.StatusTextText + " | " + dialog.SerialAddedShown + " " + dialog.SerialAddedNames);
        if (settings.SerialControllers.Count != 1) return 1;
        string key = settings.SerialControllers[0].Port;

        bool Present(out uint id)
        {
            SDL.SDL_UpdateJoysticks();
            id = SDL.SDL_GetJoysticks().FirstOrDefault(j => SDL.SDL_GetJoystickPathForID(j) == key);
            return id != 0;
        }
        SdlDeviceWrapper pad = null;
        string was = null;
        var clock = System.Diagnostics.Stopwatch.StartNew();
        while (clock.Elapsed.TotalSeconds < seconds)
        {
            bool here = Present(out uint id);
            if (pad == null && here)
            {
                pad = new SdlDeviceWrapper();
                Console.WriteLine("OPENED " + pad.Open(id) + " " + pad.Name + " | axes " + pad.NumAxes + " buttons " + pad.NumButtons
                    + " hats " + pad.NumHats + " gamepad " + pad.IsGameController + " | path is the port's key " + (pad.DevicePath == key));
            }
            if (pad?.GetCurrentState() is { } state)
            {
                string now = "axes " + string.Join(" ", state.Axis.Take(6)) + " buttons "
                    + string.Join(" ", Enumerable.Range(0, state.Buttons.Length).Where(b => state.Buttons[b]));
                if (now != was) Console.WriteLine("STATE " + now);
                was = now;
            }
            Thread.Sleep(1);
        }
        dialog.PressSerialRemove(dialog.SerialAddedNames);
        for (int i = 0; i < 100 && Present(out _); i++) Thread.Sleep(10);
        Console.WriteLine("REMOVED list " + settings.SerialControllers.Count + " | panel " + dialog.SerialAddedShown + " | SDL still has it "
            + Present(out _));
        pad?.Dispose();
        SDL.SDL_Quit();
        return pad == null ? 1 : 0;
    }

    // A frame with every byte value in it, under the screen's four-byte head.
    static byte[] Frame(int number)
    {
        var frame = new byte[25604];
        frame[0] = 0x04; frame[1] = 0x80; frame[2] = 0x02; frame[3] = 0x0A;
        for (int i = 4; i < frame.Length; i++) frame[i] = (byte)(i * 7 + (i >> 8) * 13 + number * 31);
        return frame;
    }

    static uint Crc(byte[] data)
    {
        uint crc = 0xFFFFFFFF;
        foreach (byte b in data)
        {
            crc ^= b;
            for (int bit = 0; bit < 8; bit++) crc = (crc & 1) != 0 ? (crc >> 1) ^ 0xEDB88320u : crc >> 1;
        }
        return ~crc;
    }
}
