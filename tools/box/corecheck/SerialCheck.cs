// CoreCheck --screen SDL_LIBRARY: the picture PadForge sends to a Flydigi
// screen's port, in a process readied as the box readies its own
// (BoxCore.Prepare), with the stand-in library beside SDL_LIBRARY. It prints
// the COM ports PadForge lists (SerialControllers.ListComPorts), then takes
// the port FlydigiScreenSender finds by its IDs, opens it as the sender does
// and uploads a picture of one frame and one of three, printing each one's
// length and CRC-32. tools/linux-probe/flydigi-screen.py answers at the
// port's other end and prints the same of what came in.
using PadForge.Common.Input;
using PadForge.Common.Input.Flydigi;
using PadForge.Engine.Flydigi;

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
