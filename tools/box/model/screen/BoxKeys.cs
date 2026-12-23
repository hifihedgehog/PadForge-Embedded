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
using PadForge.Engine.Data;
using PadForge.Engine.RemoteLink;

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

    /// <summary>The keyboards and mice that are assigned to a virtual controller. The
    /// merged keyboard is every one. A keyboard whose analog row is assigned is that
    /// one too, since its keys come both ways.</summary>
    internal static MappedKeys Mapped()
    {
        if (SettingsManager.UserDevices is not { } devices) return MappedKeys.None;
        UserDevice[] all;
        lock (devices.SyncRoot) all = devices.Items.Where(ud => ud.CapType is InputDeviceType.Keyboard or InputDeviceType.AnalogKeyboard or InputDeviceType.Mouse && ud.Device is not RemotePeerDevice).ToArray();
        var own = all.Where(ud => SettingsManager.GetAssignedSlots(ud.InstanceGuid).Count > 0).ToArray();
        bool mouse = own.Any(ud => ud.IsOnline && ud.CapType == InputDeviceType.Mouse);
        // PadForge's merged keyboard is there while the engine runs. Without the
        // engine nobody plays with a keyboard.
        if (!all.Any(ud => ud.IsOnline && ud.Device is SdlKeyboardWrapper keys && keys.RawInputHandle == RawInputListener.AggregateKeyboardHandle)) return new MappedKeys(false, [], mouse);
        if (own.Any(ud => ud.Device is SdlKeyboardWrapper keys && keys.RawInputHandle == RawInputListener.AggregateKeyboardHandle)) return new MappedKeys(true, [], mouse);
        var analog = own.Select(ud => ud.Device).OfType<AnalogKeyboardDevice>().Select(keys => (keys.VendorId, keys.ProductId)).ToHashSet();
        var free = all.Except(own).Where(ud => ud.IsOnline).Select(ud => ud.Device).OfType<SdlKeyboardWrapper>()
            .Where(keys => !analog.Contains((keys.VendorId, keys.ProductId))).Select(keys => (int)keys.RawInputHandle).ToArray();
        return new MappedKeys(own.Any(ud => ud.CapType != InputDeviceType.Mouse), free, mouse);
    }
}
