// CoreCheck --at-box: the way in for somebody who stands at the box
// (model/AtBox.cs and model/OwnUsb.cs).
//
// Browsers ask for the access code, and somebody presses keys on made-up
// controllers on a made-up clock. A tree of folders and links stands in for /sys,
// with each controller where the kernel hangs one of its kind. The last two parts
// run the watch by itself, on the real clock, and say what one look costs.
using System.Diagnostics;
using BoxModel;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;

static class AtBoxCheck
{
    const AtBoxKey View = AtBoxKey.View, Up = AtBoxKey.Up, Right = AtBoxKey.Right, Down = AtBoxKey.Down, Left = AtBoxKey.Left, Menu = AtBoxKey.Menu,
        Other = AtBoxKey.Other;
    const string Phone = "a phone", Tablet = "a tablet";

    /// <summary>Where a controller on a cable is in the tree, one more, and one that
    /// is connected over Bluetooth.</summary>
    const string Wired = "/dev/hidraw0", Second = "/dev/input/event3", Radio = "/dev/hidraw4";

    static long s_now = 1_000_000;
    static bool s_runs, s_lit;
    static int s_starts;
    static readonly List<string> s_said = [];
    static int s_failed;

    static void Is(string what, string got, string wanted)
    {
        if (got != wanted) s_failed++;
        Console.WriteLine((got == wanted ? "ok   " : "FAIL ") + what + (got == wanted ? "" : $"\n       is     {got}\n       wanted {wanted}"));
    }

    static void Is(string what, bool holds) => Is(what, holds ? "so" : "not so", "so");

    /// <summary>What a browser is told, with the number of its keys that were
    /// pressed.</summary>
    static void Is(string what, AtBoxAnswer got, AtBoxSays wanted, int done = 0) => Is(what, got.Says + " " + got.Done, wanted + " " + done);

    internal static int Run()
    {
        if (!OperatingSystem.IsLinux())
        {
            Console.WriteLine("it needs Linux");
            return 1;
        }
        SettingsManager.UserSettings = new SettingsCollection();
        SettingsManager.UserDevices = new DeviceCollection();
        SettingsManager.SlotCreated = new bool[InputManager.MaxPads];
        OwnUsb.Sys = Directory.CreateTempSubdirectory("at-box-").FullName;
        try
        {
            TheTree();
            OneAsk();
            TheKeys();
            WrongKeys();
            HeldDown();
            ByTheStick();
            BeforeTheAsk();
            PluggedIn();
            TwoControllers();
            NotOnUsb();
            TwoDevices();
            TwoTabs();
            TheEnd();
            TooMany();
            TheDisplay();
            TheEngine();
            ByItself();
            OneLook();
        }
        finally { Directory.Delete(OwnUsb.Sys, true); }
        Console.WriteLine(s_failed == 0 ? "RESULT all of it holds" : $"RESULT {s_failed} failed");
        return s_failed == 0 ? 0 : 1;
    }

    // ----- the kernel's tree -----------------------------------------------

    /// <summary>A Raspberry Pi 4's own USB host, which is on its PCI bus, a Zero 2
    /// W's, which is a part of the chip, and a Pi 5's, which the driver of its USB
    /// controller makes, so that only the controller is in the device tree
    /// (drivers/usb/dwc3/host.c 161). A star marks a device that is.</summary>
    static readonly (string, string)[]
        s_pi4 = [("platform", ""), ("scb", "platform*"), ("fd500000.pcie", "platform*"), ("pci0000:00", ""), ("0000:00:00.0", "pci*"), ("0000:01:00.0", "pci*")],
        s_zero = [("platform", ""), ("soc", "platform*"), ("3f980000.usb", "platform*")],
        s_pi5 = [("platform", ""), ("axi", "platform*"), ("1000120000.pcie", "platform*"), ("1f00200000.usb", "platform*"), ("xhci-hcd.0", "platform")];

    /// <summary>Lays out a device and those above it. Each is a folder with a uevent
    /// file and a link to its subsystem, which an empty one leaves out. A folder
    /// with no subsystem named stands between two devices and is none itself, as
    /// the one between a HID device and its node.</summary>
    static string Lay(params (string Folder, string Kind)[] devices)
    {
        string at = OwnUsb.Sys + "/devices";
        foreach (var (folder, kind) in devices)
        {
            at += "/" + folder;
            Directory.CreateDirectory(at);
            if (kind == null) continue;
            File.WriteAllText(at + "/uevent", "");
            if (kind.EndsWith('*')) Link(at + "/of_node", OwnUsb.Sys + "/firmware/devicetree/base/" + folder);
            if (kind.TrimEnd('*') is { Length: > 0 } name) Link(at + "/subsystem", OwnUsb.Sys + "/bus/" + name);
        }
        return at;
    }

    static void Link(string path, string target)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        if (new FileInfo(path).LinkTarget != null) File.Delete(path);
        File.CreateSymbolicLink(path, Path.GetRelativePath(Path.GetDirectoryName(path), target));
    }

    /// <summary>The USB devices from a host's own hub down to an interface.</summary>
    static (string, string)[] Usb(params string[] names) => [.. names.Select(name => (name, "usb"))];

    /// <summary>A HID device and its hidraw node, and the path that opens it.</summary>
    static string Hidraw(int number, params (string, string)[] above)
    {
        string node = Lay([.. above, ($"0003:054C:0CE6.{number + 1:X4}", "hid"), ("hidraw", null), ("hidraw" + number, "hidraw")]);
        Link($"{OwnUsb.Sys}/class/hidraw/hidraw{number}", node);
        return "/dev/hidraw" + number;
    }

    /// <summary>An input device and its event node, and the path that opens it.</summary>
    static string Event(int number, params (string, string)[] above)
    {
        string node = Lay([.. above, ("input", null), ("input" + (number + 10), "input"), ("event" + number, "input")]);
        Link($"{OwnUsb.Sys}/class/input/event{number}", node);
        return "/dev/input/event" + number;
    }

    static void TheTree()
    {
        Is("a wired controller on a Raspberry Pi 4", OwnUsb.Has(Hidraw(0, [.. s_pi4, .. Usb("usb1", "1-1", "1-1.2", "1-1.2:1.3")])));
        Is("one collection of its node", OwnUsb.Has(Wired + "&col02"));
        Is("a wired controller that has no hidraw node", OwnUsb.Has(Event(3, [.. s_pi4, .. Usb("usb1", "1-1", "1-1.1", "1-1.1:1.0")])));
        Is("the event node of a HID device", OwnUsb.Has(Event(5, [.. s_pi4, .. Usb("usb1", "1-1", "1-1.2", "1-1.2:1.3"), ("0003:054C:0CE6.0001", "hid")])));
        Is("a wired controller on a Zero 2 W, behind two hubs",
            OwnUsb.Has(Hidraw(1, [.. s_zero, .. Usb("usb1", "1-1", "1-1.4", "1-1.4.1", "1-1.4.1:1.0")])));
        Is("a wired controller on a Raspberry Pi 5", OwnUsb.Has(Hidraw(8, [.. s_pi5, .. Usb("usb1", "1-1", "1-1:1.3")])));
        Is("a wired controller on a PC, which has no device tree",
            OwnUsb.Has(Hidraw(7, [("pci0000:00", ""), ("0000:00:14.0", "pci"), .. Usb("usb3", "3-2", "3-2:1.0")])));
        string face = Lay([.. s_pi4, .. Usb("usb1", "1-1", "1-1.3", "1-1.3:1.0")]);
        Link(OwnUsb.Sys + "/bus/usb/devices/1-1.3:1.0", face);
        Is("a wired controller that is read through libusb", OwnUsb.Has("1-1.3:1.0"));
        Is("the USB device itself is no controller's path", !OwnUsb.Has("1-1.3"));

        // Test boards show themselves controllers through dummy_hcd. What the
        // program presents there comes back to it as well.
        (string, string)[] made = [("platform", ""), ("dummy_hcd.1", "platform")];
        Is("a controller on a board's dummy_hcd", OwnUsb.Has(Hidraw(2, [.. made, .. Usb("usb5", "5-1", "5-1:1.0")])));
        Is("the one PadForge itself presents there", !OwnUsb.Has("/dev/hidraw2", OwnUsb.Sys + "/devices/platform/dummy_hcd.1"));
        Is("a wired one beside it", OwnUsb.Has(Wired, OwnUsb.Sys + "/devices/platform/dummy_hcd.1"));

        Is("another computer's controller, which comes over the network", !OwnUsb.Has(Hidraw(3, [("platform", ""), ("vhci_hcd.0", "platform"), .. Usb("usb7", "7-1", "7-1:1.0")])));
        // Linux has no device tree node for the folder of all platform devices. A
        // kernel that had one would not make each host there a part of the board.
        // It stays so for the rest of this check.
        Lay(("platform", "*"));
        Is("the same one, with the folder of all platform devices in the device tree", !OwnUsb.Has("/dev/hidraw3"));
        Is("a Bluetooth controller, with the Bluetooth chip on USB", !OwnUsb.Has(Hidraw(4, [.. s_pi4, .. Usb("usb1", "1-1", "1-1.4", "1-1.4:1.0"),
            ("bluetooth", null), ("hci1", "bluetooth"), ("hci1:11", "bluetooth")])));
        Is("its event node", !OwnUsb.Has(Event(6, [.. s_pi4, .. Usb("usb1", "1-1", "1-1.4", "1-1.4:1.0"),
            ("bluetooth", null), ("hci1", "bluetooth"), ("hci1:11", "bluetooth"), ("0005:054C:0CE6.0005", "hid")])));
        Is("a Bluetooth controller, with the Bluetooth chip on the board", !OwnUsb.Has(Hidraw(5, [("platform", ""), ("soc", "platform*"),
            ("fe201000.serial", "amba*"), ("serial0", "serial*"), ("serial0-0", "serial*"), ("bluetooth", null), ("hci0", "bluetooth"), ("hci0:11", "bluetooth")])));
        Is("a Bluetooth LE controller, which the Bluetooth service makes", !OwnUsb.Has(Hidraw(6, [("virtual", null), ("misc", null), ("uhid", "misc")])));
        Is("a controller that a program made", !OwnUsb.Has(Event(7, [("virtual", null)])));

        foreach (string path in new[] { null, "", "web://1", "peer://1/2", "program://x", "nintendo_joycons_combined", "12:34:56:78:9A:BC", "/dev/hidraw", "/dev/hidraw99",
            "/dev/input/event", "/dev/input/event3x", "/dev/input/event99", "/dev/input/event/../../hidraw/hidraw0", "/dev/input/js0",
            "../../bus/usb/devices/1-1.3:1.0", "1-1.3:1.0/", "9-1:1.0" })
            Is("no controller on USB: " + (path ?? "no path"), !OwnUsb.Has(path));
    }

    // ----- the asks --------------------------------------------------------

    /// <summary>A watch that looks when the check says so.</summary>
    static AtBox New()
    {
        (s_runs, s_lit, s_starts) = (true, false, 0);
        s_said.Clear();
        return new AtBox(() => s_now, () => new TaskCompletionSource().Task, () => s_runs, () => s_starts++, () => s_lit, s_said.Add);
    }

    /// <summary>A browser asks, from an address that is its own. The result is its
    /// keys.</summary>
    static AtBoxKey[] Ask(AtBox box, string name) => box.Ask(name, "the address of " + name).Keys;

    /// <summary>So many milliseconds, in which the pages of these browsers go on
    /// asking twice a second.</summary>
    static void Pass(AtBox box, int ms, params string[] asking)
    {
        for (int i = 0; i < ms; i += AtBox.LookMs)
        {
            s_now += AtBox.LookMs;
            if (box.Watches) box.Look();
            if (s_now % 500 == 0) foreach (string name in asking) box.Wait(name);
        }
    }

    /// <summary>Somebody presses these keys one after the other, each for 30
    /// ms.</summary>
    static void Tap(AtBox box, Pad pad, IEnumerable<AtBoxKey> keys, params string[] asking)
    {
        foreach (var key in keys)
        {
            pad.Down(key);
            Pass(box, 30, asking);
            pad.Up(key);
            Pass(box, 50, asking);
        }
    }

    static Pad Plug(string path)
    {
        var pad = new Pad(path);
        lock (SettingsManager.UserDevices.SyncRoot) SettingsManager.UserDevices.Items.Add(pad.Row);
        return pad;
    }

    static void Unplug(params Pad[] all)
    {
        lock (SettingsManager.UserDevices.SyncRoot)
            foreach (var pad in all) SettingsManager.UserDevices.Items.Remove(pad.Row);
    }

    static string Row(IEnumerable<AtBoxKey> keys) => string.Join(" ", keys);

    /// <summary>A direction that is not this key.</summary>
    static AtBoxKey Not(AtBoxKey key) => key == Up ? Down : Up;

    static void OneAsk()
    {
        var box = New();
        var pad = Plug(Wired);
        Is("nobody asks: nothing looks at the controllers, and the engine may idle", !box.Watches && !AtBox.Asked);
        Is("a page that did not ask", box.Wait(Phone), AtBoxSays.Over);
        var keys = Ask(box, Phone);
        Is("an ask", box.Wait(Phone), AtBoxSays.Press);
        Is("the watch looks at the controllers, and the engine stays awake", box.Watches && AtBox.Asked);
        Pass(box, 5000, Phone);
        Is("nothing is pressed", box.Wait(Phone), AtBoxSays.Press);
        for (int i = 0; i < 5; i++)
        {
            Tap(box, pad, [keys[i]], Phone);
            Is($"{i + 1} of its keys", box.Wait(Phone), AtBoxSays.Press, i + 1);
        }
        Is("the keys stay the same", Row(box.Wait(Phone).Keys), Row(keys));
        Tap(box, pad, [keys[5]], Phone);
        Is("the sixth", box.Wait(Phone), AtBoxSays.Code);
        Is("a page whose answer was lost asks again", box.Wait(Phone), AtBoxSays.Code);
        Is("a browser that did not ask gets nothing", box.Wait(Tablet), AtBoxSays.Over);
        Is("the log has one line of it, with no number in it", s_said.Count == 1 && !s_said[0].Any(char.IsAsciiDigit));
        Pass(box, 10);
        Is("nobody waits any more: nothing looks at the controllers, and the engine may idle", !box.Watches && !AtBox.Asked);

        keys = Ask(box, Phone);
        Is("the same browser asks once more and begins anew", box.Wait(Phone), AtBoxSays.Press);
        Pass(box, 10, Phone);
        Tap(box, pad, keys, Phone);
        Is("which brings it the code again", box.Wait(Phone), AtBoxSays.Code);
        Unplug(pad);
    }

    static void TheKeys()
    {
        var box = New();
        var rows = new HashSet<string>();
        int odd = 0;
        for (int i = 0; i < 5000; i++)
        {
            var keys = Ask(box, Phone);
            rows.Add(Row(keys));
            if (keys.Length != 6 || keys[0] != View || keys[5] != Menu || keys[1..5].Any(k => k is < Up or > Left)
                || Enumerable.Range(1, 3).Any(k => keys[k] == keys[k + 1])) odd++;
            // Its page is closed, and the next ask gets other keys.
            s_now += AtBox.QuietMs;
        }
        Is("View, four directions and Menu, and no direction follows itself", odd == 0);
        Is("each of the 108 rows comes up", rows.Count == 108);
        int same = 0;
        for (int i = 0; i < 500; i++)
        {
            var all = Enumerable.Range(0, AtBox.Most).Select(n => Row(Ask(box, "browser " + n))).ToHashSet();
            if (all.Count != AtBox.Most) same++;
            s_now += AtBox.QuietMs;
        }
        Is("browsers that ask at the same time have different rows", same == 0);
    }

    static void WrongKeys()
    {
        var box = New();
        var pad = Plug(Wired);
        var keys = Ask(box, Phone);
        Pass(box, 10, Phone);
        Tap(box, pad, keys[..3], Phone);
        Is("three keys", box.Wait(Phone), AtBoxSays.Press, 3);
        Tap(box, pad, [Not(keys[3])], Phone);
        Is("a wrong one in the middle", box.Wait(Phone), AtBoxSays.Press);
        Tap(box, pad, keys[3..], Phone);
        Is("and the rest of them", box.Wait(Phone), AtBoxSays.Press);

        Tap(box, pad, keys[..3], Phone);
        Tap(box, pad, [View], Phone);
        Is("a View in the middle is the first key of a new try", box.Wait(Phone), AtBoxSays.Press, 1);
        Tap(box, pad, keys[1..5], Phone);
        Is("which goes on from there", box.Wait(Phone), AtBoxSays.Press, 5);
        Tap(box, pad, [Other], Phone);
        Is("another button before the last key", box.Wait(Phone), AtBoxSays.Press);
        Tap(box, pad, [Menu], Phone);
        Is("and the last key after it", box.Wait(Phone), AtBoxSays.Press);

        Tap(box, pad, keys[..1], Phone);
        pad.Down(keys[1]);
        pad.Down(Other);
        Pass(box, 30, Phone);
        pad.Up(keys[1]);
        pad.Up(Other);
        Pass(box, 50, Phone);
        Is("two that go down in one look", box.Wait(Phone), AtBoxSays.Press);
        Tap(box, pad, keys[..5], Phone);
        pad.Down(Up);
        pad.Down(Menu);
        Pass(box, 30, Phone);
        pad.Up(Up);
        pad.Up(Menu);
        Pass(box, 50, Phone);
        Is("a direction and the last key in one look", box.Wait(Phone), AtBoxSays.Press);
        foreach (int button in new[] { 1, 5, 8, 10, 11, 21 })
        {
            Tap(box, pad, keys[..5], Phone);
            pad.Hold(button, true);
            Pass(box, 30, Phone);
            pad.Hold(button, false);
            Pass(box, 50, Phone);
            Tap(box, pad, [Menu], Phone);
            Is($"button {button} before the last key", box.Wait(Phone), AtBoxSays.Press);
        }
        pad.Down(View);
        pad.Down(Menu);
        Pass(box, 5000, Phone);
        pad.Up(View);
        pad.Up(Menu);
        Pass(box, 50, Phone);
        Is("View and Menu held together, as in a game", box.Wait(Phone), AtBoxSays.Press);

        AtBoxKey[] one = [View, Up, Right, Down, Left, Menu], another = [View, Left, Down, Right, Up, Menu];
        Tap(box, pad, Row(keys) == Row(one) ? another : one, Phone);
        Is("a row that no browser shows", box.Wait(Phone), AtBoxSays.Press);
        pad.Hold(30, true);
        Tap(box, pad, keys, Phone);
        Is("the right one after all that, with a button down that no gamepad has", box.Wait(Phone), AtBoxSays.Code);
        Unplug(pad);
    }

    static void HeldDown()
    {
        var box = New();
        var pad = Plug(Wired);
        var keys = Ask(box, Phone);
        Pass(box, 10, Phone);
        Tap(box, pad, keys[..1], Phone);
        pad.Down(keys[1]);
        Pass(box, 3000, Phone);
        Is("a direction that is held is one press", box.Wait(Phone), AtBoxSays.Press, 2);
        pad.Up(keys[1]);
        Pass(box, 50, Phone);
        Tap(box, pad, keys[2..], Phone);
        Is("the row goes on after it", box.Wait(Phone), AtBoxSays.Code);

        keys = Ask(box, Phone);
        Pass(box, 10, Phone);
        pad.Down(View);
        Pass(box, 50, Phone);
        // A thumb that rolls over the D-pad lets go of one direction as it presses the next.
        foreach (var key in keys[1..5])
        {
            pad.Down(key);
            Pass(box, 30, Phone);
        }
        pad.Up(keys[4]);
        pad.Down(Menu);
        Pass(box, 10, Phone);
        Is("a View that stays down, and a thumb that rolls over the D-pad", box.Wait(Phone), AtBoxSays.Code);
        pad.Up(View);
        pad.Up(Menu);

        // A slow thumb has two directions down for a moment. Fifty rows are enough
        // for each pair of them.
        int lost = 0;
        for (int i = 0; i < 50; i++)
        {
            keys = Ask(box, Phone);
            Pass(box, 10, Phone);
            Tap(box, pad, keys[..1], Phone);
            for (int k = 1; k <= 4; k++)
            {
                pad.Down(keys[k]);
                Pass(box, 30, Phone);
                if (k < 4) pad.Down(keys[k], keys[k + 1]);
                Pass(box, 20, Phone);
            }
            pad.Up(keys[4]);
            Pass(box, 50, Phone);
            Tap(box, pad, keys[5..], Phone);
            if (box.Wait(Phone).Says != AtBoxSays.Code) lost++;
        }
        Is("a thumb that is slow to let go of a direction", lost == 0);
        Unplug(pad);
    }

    static void ByTheStick()
    {
        var box = New();
        var pad = Plug(Wired);
        pad.Stick = true;
        var keys = Ask(box, Phone);
        Pass(box, 10, Phone);
        Tap(box, pad, keys, Phone);
        Is("the left stick in place of the D-pad", box.Wait(Phone), AtBoxSays.Code);
        Unplug(pad);
    }

    static void BeforeTheAsk()
    {
        var box = New();
        var pad = Plug(Wired);
        pad.Down(View);
        var keys = Ask(box, Phone);
        Pass(box, 1000, Phone);
        Is("a View from before the ask", box.Wait(Phone), AtBoxSays.Press);
        Tap(box, pad, keys[1..], Phone);
        Is("and the rest of the row", box.Wait(Phone), AtBoxSays.Press);
        pad.Up(View);
        Pass(box, 50, Phone);
        Tap(box, pad, keys[..2], Phone);
        Is("the row once more, after View was let go", box.Wait(Phone), AtBoxSays.Press, 2);

        // The tablet asks between two looks, just after View went down.
        Pass(box, 50, Phone);
        s_now += 5;
        pad.Down(View);
        s_now += 2;
        var others = Ask(box, Tablet);
        s_now += 3;
        box.Look();
        Is("a View just before the second browser's ask counts for the first", box.Wait(Phone), AtBoxSays.Press, 1);
        Is("and not for the second", box.Wait(Tablet), AtBoxSays.Press);
        pad.Up(View);
        Pass(box, 50, Phone, Tablet);
        Tap(box, pad, others[1..], Phone, Tablet);
        Is("nor with the rest of its row", box.Wait(Tablet), AtBoxSays.Press);
        Tap(box, pad, others, Phone, Tablet);
        Is("the whole of it does", box.Wait(Tablet), AtBoxSays.Code);
        Unplug(pad);
    }

    /// <summary>Most people plug a controller in once the page tells them
    /// to.</summary>
    static void PluggedIn()
    {
        var box = New();
        var keys = Ask(box, Phone);
        Pass(box, 8000, Phone);
        var pad = Plug(Wired);
        pad.Down(View);
        Pass(box, AtBox.ListMs + 50, Phone);
        Is("a controller that is plugged in after the ask, with View down as it comes", box.Wait(Phone), AtBoxSays.Press);
        pad.Up(View);
        Pass(box, 50, Phone);
        Tap(box, pad, keys[..3], Phone);
        Is("three keys on it", box.Wait(Phone), AtBoxSays.Press, 3);
        pad.Row.IsOnline = false;
        Pass(box, 50, Phone);
        Is("it is gone", box.Wait(Phone), AtBoxSays.Press);
        pad.Row.IsOnline = true;
        Pass(box, 50, Phone);
        Tap(box, pad, keys[3..], Phone);
        Is("the rest of the row once it is back", box.Wait(Phone), AtBoxSays.Press);

        Tap(box, pad, keys[..3], Phone);
        pad.Row.Device = new Pad(Wired);
        Pass(box, 50, Phone);
        Is("it was away for so short a time that no look saw it", box.Wait(Phone), AtBoxSays.Press);
        Tap(box, pad, keys, Phone);
        Is("the whole row on it", box.Wait(Phone), AtBoxSays.Code);
        Unplug(pad);
    }

    static void TwoControllers()
    {
        var box = New();
        Pad one = Plug(Wired), two = Plug(Second);
        var keys = Ask(box, Phone);
        Pass(box, 10, Phone);
        Tap(box, two, keys[..2], Phone);
        Is("the page shows how far the row is on the second controller", box.Wait(Phone), AtBoxSays.Press, 2);
        Tap(box, one, keys[..3], Phone);
        Tap(box, two, keys[3..], Phone);
        Is("the row begins on one controller and ends on another", box.Wait(Phone), AtBoxSays.Press, 3);
        Tap(box, two, [View, Other, keys[1]], Phone);
        Is("what is pressed on the other does not matter to the first", box.Wait(Phone), AtBoxSays.Press, 3);
        Tap(box, one, keys[3..], Phone);
        Is("which ends the row", box.Wait(Phone), AtBoxSays.Code);
        Unplug(one, two);
    }

    static void NotOnUsb()
    {
        var box = New();
        var wired = Plug(Wired);
        var keys = Ask(box, Phone);
        foreach (string path in new[] { Radio, "/dev/hidraw3", "/dev/input/event7", "12:34:56:78:9A:BC", "web://1", "peer://1/2", "program://x", "" })
        {
            var pad = Plug(path);
            Pass(box, AtBox.ListMs, Phone);
            Tap(box, pad, keys[..3], Phone);
            Is("a controller that is not on USB, " + (path.Length > 0 ? path : "no path") + ": three keys", box.Wait(Phone), AtBoxSays.Press);
            Tap(box, pad, keys[3..], Phone);
            Is("and the whole row", box.Wait(Phone), AtBoxSays.Press);
            Unplug(pad);
        }
        Is("the log says nothing of them", s_said.Count == 0);
        Tap(box, wired, keys, Phone);
        Is("the row on the wired controller beside them", box.Wait(Phone), AtBoxSays.Code);
        Unplug(wired);
    }

    static void TwoDevices()
    {
        var box = New();
        Pad one = Plug(Wired), two = Plug(Second);
        AtBoxKey[] first = Ask(box, Phone), second = Ask(box, Tablet);
        Pass(box, 10, Phone, Tablet);
        Is("two browsers ask, each with keys of its own", Row(first) != Row(second));
        Tap(box, one, first, Phone, Tablet);
        Is("the first one's row", box.Wait(Phone), AtBoxSays.Code);
        Is("is not the second one's", box.Wait(Tablet), AtBoxSays.Press);
        Tap(box, one, second, Phone, Tablet);
        Is("whose own brings it the code as well", box.Wait(Tablet), AtBoxSays.Code);

        first = Ask(box, Phone);
        second = Ask(box, Tablet);
        Pass(box, 10, Phone, Tablet);
        for (int i = 0; i < 6; i++)
        {
            Tap(box, one, [first[i]], Phone, Tablet);
            Tap(box, two, [second[i]], Phone, Tablet);
        }
        Is("two people at the same time, each on a controller: the first", box.Wait(Phone), AtBoxSays.Code);
        Is("and the second", box.Wait(Tablet), AtBoxSays.Code);
        Unplug(one, two);
    }

    static void TwoTabs()
    {
        var box = New();
        var pad = Plug(Wired);
        var keys = Ask(box, Phone);
        Pass(box, 10, Phone);
        Tap(box, pad, keys[..3], Phone);
        Is("a second tab of the same browser has the same keys", Row(Ask(box, Phone)), Row(keys));
        Is("and what was pressed so far", box.Wait(Phone), AtBoxSays.Press, 3);
        Tap(box, pad, keys[3..], Phone, Phone);
        Is("the code comes to the one", box.Wait(Phone), AtBoxSays.Code);
        Is("and to the other", box.Wait(Phone), AtBoxSays.Code);
        Unplug(pad);
    }

    static void TheEnd()
    {
        var box = New();
        var pad = Plug(Wired);
        var keys = Ask(box, Phone);
        Pass(box, AtBox.AskMs - 10, Phone);
        Is("an ask just before its two minutes are over", box.Wait(Phone), AtBoxSays.Press);
        Pass(box, 10, Phone);
        Is("two minutes", box.Wait(Phone), AtBoxSays.Over);
        Is("the watch is over with it", !box.Watches && !AtBox.Asked);
        Tap(box, pad, keys, Phone);
        Is("its keys after the end", box.Wait(Phone), AtBoxSays.Over);

        keys = Ask(box, Phone);
        Pass(box, 100_000, Phone);
        Ask(box, Phone);
        Pass(box, 100_000, Phone);
        Is("a page whose button is pressed again has two more minutes", box.Wait(Phone), AtBoxSays.Press);
        // Six taps of 80 ms, the last of which ends with the time.
        Pass(box, AtBox.AskMs - 100_000 - 480, Phone);
        Tap(box, pad, keys, Phone);
        Is("the last key in the last moment", box.Wait(Phone), AtBoxSays.Code);
        Pass(box, 5000, Phone);
        Is("its page still has time to fetch the code", box.Wait(Phone), AtBoxSays.Code);
        Pass(box, AtBox.QuietMs);
        Is("a page that has the code and says no more is forgotten", box.Wait(Phone), AtBoxSays.Over);

        s_said.Clear();
        keys = Ask(box, Phone);
        Pass(box, AtBox.QuietMs);
        Tap(box, pad, keys);
        Is("a page that was closed gets nothing", box.Wait(Phone), AtBoxSays.Over);
        Is("and nothing goes on for it", !box.Watches && s_said.Count == 0);
        Unplug(pad);
    }

    static void TooMany()
    {
        var box = New();
        string[] all = [.. Enumerable.Range(0, AtBox.Most).Select(i => "browser " + i)];
        foreach (string name in all) Ask(box, name);
        Is("one browser more than are kept", box.Ask(Phone, "its address"), AtBoxSays.Others);
        Is("it has no keys, and it was not kept", box.Ask(Phone, "its address").Keys == null && box.Wait(Phone).Says == AtBoxSays.Over);
        Is("those that are kept go on", all.All(name => box.Wait(name).Says == AtBoxSays.Press));
        Is("one of them may press its button again", box.Ask(all[3], "the address of " + all[3]), AtBoxSays.Press);
        Pass(box, AtBox.QuietMs, all[..^1]);
        Is("one has left, and there is room", box.Ask(Phone, "its address"), AtBoxSays.Press);

        // A program that asks under many names from one address.
        box = New();
        int kept = Enumerable.Range(0, 100).Count(i => box.Ask("name " + i, "one address").Says == AtBoxSays.Press);
        Is("one address has two asks at most", kept == AtBox.MostOfOne);
        Is("so somebody at another address can ask", box.Ask(Phone, "its address"), AtBoxSays.Press);
    }

    static void TheDisplay()
    {
        var box = New();
        var pad = Plug(Wired);
        var keys = Ask(box, Phone);
        Pass(box, 10, Phone);
        Tap(box, pad, keys[..3], Phone);
        s_lit = true;
        Is("a display is lit", box.Wait(Phone), AtBoxSays.Display);
        Tap(box, pad, keys, Phone);
        Is("the keys move the pages there", box.Wait(Phone), AtBoxSays.Display);
        s_lit = false;
        Pass(box, 50, Phone);
        Is("the display goes black, and the row begins anew", box.Wait(Phone), AtBoxSays.Press);
        Tap(box, pad, keys[3..], Phone);
        Is("the rest of the row brings nothing", box.Wait(Phone), AtBoxSays.Press);
        s_runs = false;
        Is("the engine is stopped", box.Wait(Phone), AtBoxSays.Engine);
        Tap(box, pad, keys, Phone);
        Is("so nothing is read", box.Wait(Phone), AtBoxSays.Engine);
        s_runs = true;
        Pass(box, 50, Phone);
        Tap(box, pad, keys, Phone);
        Is("it runs again", box.Wait(Phone), AtBoxSays.Code);
        Unplug(pad);
    }

    /// <summary>Without the engine nothing reads a controller, and the page that
    /// starts it asks for the code.</summary>
    static void TheEngine()
    {
        var box = New();
        var pad = Plug(Wired);
        Ask(box, Phone);
        Is("an engine that runs is left alone", s_starts == 0);

        (box, s_runs) = (New(), false);
        Is("an ask at a stopped engine shows its keys at once", box.Ask(Phone, "its address"), AtBoxSays.Press);
        Is("and starts it", s_starts == 1);
        Is("the log says so", string.Join(" ", s_said), "Somebody asks for the access code with a controller, and the engine is stopped. It starts now");
        Ask(box, Tablet);
        Is("another ask waits for the same start", s_starts == 1);
        Pass(box, 1500, Phone, Tablet);
        Is("the keys stay meanwhile", box.Wait(Phone), AtBoxSays.Press);
        s_runs = true;
        Pass(box, 50, Phone, Tablet);
        Tap(box, pad, box.Wait(Phone).Keys, Phone);
        Is("it runs, and the keys bring the code", box.Wait(Phone), AtBoxSays.Code);

        (box, s_runs) = (New(), false);
        Ask(box, Phone);
        Pass(box, AtBox.StartMs, Phone);
        Is("an engine that does not start", box.Wait(Phone), AtBoxSays.Engine);
        Is("another press of the button tries it again", box.Ask(Phone, "its address").Says + " " + s_starts, "Press 2");

        (box, s_runs, s_lit) = (New(), false, true);
        Is("the pages of a display need it as well", box.Ask(Phone, "its address").Says + " " + s_starts, "Display 1");
        s_lit = false;
        s_runs = true;
        Unplug(pad);
    }

    // ----- on the real clock -----------------------------------------------

    /// <summary>The watch as the box runs it.</summary>
    static void ByItself()
    {
        var pad = Plug(Wired);
        bool breaks = false;
        var said = new List<string>();
        var box = new AtBox(() => Environment.TickCount64, () => Task.Delay(AtBox.LookMs), () => breaks ? throw new InvalidOperationException("made up") : true,
            () => { }, () => false, line => { lock (said) said.Add(line); });
        var keys = Ask(box, Phone);
        Thread.Sleep(300);
        long slowest = 0;
        for (int i = 0; i < 6; i++)
        {
            var clock = Stopwatch.StartNew();
            pad.Down(keys[i]);
            while (box.Wait(Phone) is { Says: AtBoxSays.Press } a && a.Done <= i && clock.ElapsedMilliseconds < 3000) Thread.Sleep(1);
            slowest = Math.Max(slowest, clock.ElapsedMilliseconds);
            pad.Up(keys[i]);
            Thread.Sleep(100);
        }
        Is("the watch runs by itself", box.Wait(Phone), AtBoxSays.Code);
        Console.WriteLine($"     it saw each press within {slowest} ms");
        Is("and it has ended", !box.Watches && !AtBox.Asked);

        int before = said.Count;
        for (int i = 0; i < 2; i++)
        {
            breaks = false;
            Ask(box, Phone);
            breaks = true;
            Thread.Sleep(300);
            Is("a fault ends the asks and the watch", box.Wait(Phone).Says == AtBoxSays.Over && !box.Watches && !AtBox.Asked);
        }
        Is("two faults of one kind are one line in the log", said.Count == before + 1 && said[^1].Contains("made up"));
        breaks = false;
        Ask(box, Phone);
        Is("the next ask is an ask as any other", box.Wait(Phone), AtBoxSays.Press);
        Unplug(pad);
    }

    /// <summary>What a look takes while two browsers ask and four controllers are
    /// connected, all of them on USB.</summary>
    static void OneLook()
    {
        const int Looks = 20_000;
        var pads = new[] { Plug(Wired), Plug(Second), Plug(Wired), Plug(Second) };
        var box = New();
        Ask(box, Phone);
        Ask(box, Tablet);
        for (int i = 0; i < Looks; i++) box.Look();
        long bytes = GC.GetAllocatedBytesForCurrentThread();
        var clock = Stopwatch.StartNew();
        for (int i = 0; i < Looks; i++) box.Look();
        double us = clock.Elapsed.TotalMicroseconds / Looks;
        bytes = (GC.GetAllocatedBytesForCurrentThread() - bytes) / Looks;
        clock.Restart();
        for (int i = 0; i < 1000; i++) OwnUsb.Has(Wired);
        Console.WriteLine($"     one look at four controllers takes {us:0.0} microseconds and {bytes} bytes, "
            + $"and one question whether a controller is on USB {clock.Elapsed.TotalMicroseconds / 1000:0} microseconds");
        Is("a look takes less than a hundredth of the time between two", us < AtBox.LookMs * 10);
        Unplug(pads);
    }

    /// <summary>A made-up controller with a gamepad's layout, its row in the list of
    /// devices, and the state the input loop would publish.</summary>
    sealed class Pad : ISdlInputDevice
    {
        internal readonly UserDevice Row;

        /// <summary>Its directions come from the left stick and not from the
        /// D-pad.</summary>
        internal bool Stick;

        internal Pad(string path)
        {
            DevicePath = path;
            Row = new UserDevice
            {
                InstanceGuid = Guid.NewGuid(), CapType = InputDeviceType.Gamepad, CapButtonCount = 22, CapAxeCount = 6, IsOnline = true, Device = this,
                DevicePath = path, ReadInputState = new CustomInputState(),
            };
            Rest();
        }

        internal void Down(AtBoxKey key)
        {
            var s = Row.ReadInputState;
            if (Button(key) is { } button) s.Buttons[button] = true;
            else if (!Stick) s.Povs[0] = (key - AtBoxKey.Up) * 9000;
            else if (key is AtBoxKey.Up or AtBoxKey.Down) s.Axis[1] = key == AtBoxKey.Up ? 0 : 65535;
            else s.Axis[0] = key == AtBoxKey.Left ? 0 : 65535;
        }

        /// <summary>Two directions of the D-pad at once. A pad does not report two
        /// that are opposite, so the one that was down stays so then.</summary>
        internal void Down(AtBoxKey one, AtBoxKey other)
        {
            int apart = Math.Abs(one - other);
            if (apart != 2) Row.ReadInputState.Povs[0] = apart == 3 ? 31500 : (one - AtBoxKey.Up + (other - AtBoxKey.Up)) * 4500;
        }

        internal void Up(AtBoxKey key)
        {
            if (Button(key) is { } button) Row.ReadInputState.Buttons[button] = false;
            else Rest();
        }

        internal void Hold(int button, bool down) => Row.ReadInputState.Buttons[button] = down;

        void Rest()
        {
            var s = Row.ReadInputState;
            s.Povs[0] = -1;
            s.Axis[0] = s.Axis[1] = s.Axis[3] = s.Axis[4] = 32768;
        }

        static int? Button(AtBoxKey key) => key switch { AtBoxKey.View => 6, AtBoxKey.Menu => 7, AtBoxKey.Other => 0, _ => null };

        public string DevicePath { get; }
        public CustomInputState GetCurrentState(bool forceRaw = false) => Row.ReadInputState;
        public uint SdlInstanceId => 0;
        public string Name => "Made-up controller";
        public int NumAxes => 6;
        public int NumButtons => 22;
        public int RawButtonCount => 22;
        public int NumHats => 1;
        public int[] SupportedButtonIndices => null;
        public IntPtr GamepadHandle => IntPtr.Zero;
        public bool HasRumble => false;
        public bool HasRumbleTriggers => false;
        public bool HasHaptic => false;
        public bool HasGyro => false;
        public bool HasAccel => false;
        public bool HasTouchpad => false;
        public HapticEffectStrategy HapticStrategy => default;
        public IntPtr HapticHandle => IntPtr.Zero;
        public uint HapticFeatures => 0;
        public int NumHapticAxes => 0;
        public bool IsAttached => true;
        public ushort VendorId => 0;
        public ushort ProductId => 0;
        public Guid InstanceGuid => Guid.Empty;
        public Guid ProductGuid => Guid.Empty;
        public string SerialNumber => "";
        public string SdlGuid => "";
        public DeviceObjectItem[] GetDeviceObjects() => [];
        public int GetInputDeviceType() => InputDeviceType.Gamepad;
        public bool SetRumble(ushort low, ushort high, uint durationMs = uint.MaxValue) => false;
        public bool StopRumble() => false;
        public void Dispose() { }
    }
}
