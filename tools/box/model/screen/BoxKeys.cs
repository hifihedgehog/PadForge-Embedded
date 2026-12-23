// The box's keyboards and mice for a PC whose picture is on the display. The
// box's stand-in for Windows' input keeps a list of all that they do, in order
// (winshim.c, winshim_input_listen). Raw Input has less of it: it goes to one
// window, which PadForge's own listener has, and a key that a hook holds back is
// not in it. A second reader of the devices would get nothing while a hook has
// them.
//
//   KeyDesk.cs   says where all of it goes
//   PageKeys.cs  has what works the display's pages
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Common;

namespace BoxModel;

internal sealed class BoxKeys
{
    private readonly Action<string> _log;
    private Thread _thread;

    internal BoxKeys(Action<string> log)
    {
        _log = log;
        Desk = new KeyDesk { Listen = Listen, Pages = new PageKeys(Mapped) };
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
        while (true)
        {
            Desk.Take(news.AsSpan(0, winshim_input_read(news, news.Length)));
            // A page needs a mouse's motion only as a sign of somebody. The list
            // adds it up meanwhile.
            if (!Desk.HasPc) Thread.Sleep(RestMs);
        }
    }

    /// <summary>How long this thread rests after each look while no PC has the
    /// keyboards and mice.</summary>
    private const int RestMs = 10;

    /// <summary>The keyboards and mice that are assigned to a virtual
    /// controller.</summary>
    private static MappedKeys Mapped()
    {
        if (SettingsManager.UserDevices is not { } devices) return MappedKeys.None;
        (Guid Id, IntPtr Keyboard)[] all;
        lock (devices.SyncRoot)
            all = devices.Items.Where(ud => ud.IsOnline && ud.Device is SdlKeyboardWrapper or SdlMouseWrapper)
                .Select(ud => (ud.InstanceGuid, (ud.Device as SdlKeyboardWrapper)?.RawInputHandle ?? 0)).ToArray();
        var own = all.Where(d => SettingsManager.GetAssignedSlots(d.Id).Count > 0).ToArray();
        return new MappedKeys(own.Any(d => d.Keyboard == RawInputListener.AggregateKeyboardHandle), own.Where(d => d.Keyboard != 0).Select(d => (int)d.Keyboard).ToArray(), own.Any(d => d.Keyboard == 0));
    }
}
