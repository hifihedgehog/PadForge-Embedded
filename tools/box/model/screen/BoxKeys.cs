// The box's keyboards and mice for a PC whose picture is on the display. The
// box's stand-in for Windows' input keeps a list of all that they do, in order
// (winshim.c, winshim_input_listen). Raw Input has less of it: it goes to one
// window, which PadForge's own listener has, and a key that a hook holds back is
// not in it. A second reader of the devices would get nothing while a hook has
// them.
//
//   KeyDesk.cs   says where all of it goes
using System.Runtime.InteropServices;
using System.Threading;

namespace BoxModel;

internal sealed class BoxKeys
{
    private readonly Action<string> _log;
    private Thread _thread;

    internal BoxKeys(Action<string> log)
    {
        _log = log;
        Desk = new KeyDesk { Listen = Listen };
    }

    internal KeyDesk Desk { get; }

    [DllImport("user32.dll")]
    private static extern void winshim_input_listen(int on);

    [DllImport("user32.dll")]
    private static extern int winshim_input_read([Out] KeyNews[] into, int room);

    /// <summary>On the display's thread. The thread that reads is made the first
    /// time, and sleeps while nobody listens.</summary>
    private void Listen(bool on)
    {
        if (!OperatingSystem.IsLinux()) return;
        try
        {
            winshim_input_listen(on ? 1 : 0);
            if (!on || _thread != null) return;
            _thread = new Thread(Run) { IsBackground = true, Name = "keyboards and mice" };
            _thread.Start();
        }
        catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException)
        {
            _log("display: keyboards and mice cannot be read: " + e.Message);
        }
    }

    private void Run()
    {
        var news = new KeyNews[64];
        while (true) Desk.Take(news.AsSpan(0, winshim_input_read(news, news.Length)));
    }
}
