// CoreCheck --nodes: how the box lists HID devices and what it tells
// PadForge's matchers of them (model/shims/BoxHidDevices.cs), on a tree of
// folders and links that stands in for /sys/class/hidraw and the link that
// each device shows (BoundaryHidWrite.cs). It opens no device.
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Loader;
using Microsoft.Win32.SafeHandles;
using PadForge.Common;
using PadForge.Common.Input;
using PadForge.Common.Input.Peripherals;
using PadForge.Common.Input.Peripherals.HidFamilies;
using PadForge.Engine;
using PadForge.Engine.Common.AnalogKeyboard;
using PadForge.Engine.Common.AnalogKeyboard.Routes;
using PadForge.Engine.Data;

static class NodeCheck
{
    static int s_failed;
    static string s_root;

    static void Expect(string what, bool holds, object saw = null)
    {
        if (!holds) s_failed++;
        Console.WriteLine((holds ? "ok   " : "FAIL ") + what + (holds || saw == null ? "" : ": " + saw));
    }

    internal static int Run()
    {
        IntPtr windows = NativeLibrary.Load("libwinshim.so");
        AssemblyLoadContext.Default.ResolvingUnmanagedDll += (_, name) => name is "kernel32.dll" or "cfgmgr32.dll" ? windows : IntPtr.Zero;
        s_root = Directory.CreateTempSubdirectory("nodes-").FullName;
        BoxHidDevices.HidrawClass = s_root + "/class/hidraw";
        BoxHidDevices.TtyClass = s_root + "/class/tty";
        BoxHidDevices.InputClass = s_root + "/class/input";
        Directory.CreateDirectory(BoxHidDevices.HidrawClass);
        Directory.CreateDirectory(BoxHidDevices.InputClass);
        Directory.CreateDirectory(BoxHidDevices.TtyClass);
        try
        {
            Walkers();
            Collections();
            Kept();
            Lights();
            Rows();
            Keyboards();
            Timers();
            Pads();
            Wires();
            Lists();
        }
        finally { Directory.Delete(s_root, true); }
        Console.WriteLine(s_failed == 0 ? "RESULT the lists and the names hold" : $"RESULT {s_failed} FAILED");
        return s_failed == 0 ? 0 : 7;
    }

    /// <summary>One vendor collection, FFA0:0001, with an input and an output
    /// report of 64 bytes.</summary>
    const string Vendor = "06a0ff0901a1010902150026ff00750895408102090395409102c0";

    /// <summary>Lays out hidraw node <paramref name="number"/> as the kernel
    /// does: the USB device, its interface, the HID device named with
    /// <paramref name="count"/>, and the class link. A node laid out before is
    /// replaced, as a device plugged in again takes the number that is
    /// free. Each number has a port of its own, or the one of
    /// <paramref name="place"/>.</summary>
    static string Node(int number, int vendor, int product, int count, string descriptor = Vendor, int face = 0, int faces = 1, int bus = 3, int? place = null, string unique = "")
    {
        string port = $"{s_root}/devices/{(bus == 3 ? "usb1/1-" : "bluetooth/hci0:")}{(place ?? number) + 1}";
        string above = port;
        Directory.CreateDirectory(port);
        Link(port + "/subsystem", s_root + (bus == 3 ? "/bus/usb" : "/bus/bluetooth"));
        File.WriteAllText(port + "/uevent", bus == 3 ? "MAJOR=189\nDEVTYPE=usb_device\n" : "DEVTYPE=link\n");
        if (bus == 3)
        {
            File.WriteAllText(port + "/bDeviceClass", "00\n");
            File.WriteAllText(port + "/bNumInterfaces", $"{faces,2}\n");
            File.WriteAllText(port + "/bNumConfigurations", "1\n");
            File.WriteAllText(port + "/removable", "removable\n");
            above = $"{port}/{Path.GetFileName(port)}:1.{face}";
            Directory.CreateDirectory(above);
            Link(above + "/subsystem", s_root + "/bus/usb");
            File.WriteAllText(above + "/uevent", "DEVTYPE=usb_interface\n");
            File.WriteAllText(above + "/bInterfaceNumber", $"{face:x2}\n");
        }
        string hid = $"{above}/{bus:X4}:{vendor:X4}:{product:X4}.{count:X4}", node = $"{hid}/hidraw/hidraw{number}";
        Directory.CreateDirectory(node);
        Link(hid + "/subsystem", s_root + "/bus/hid");
        File.WriteAllText(hid + "/uevent", $"DRIVER=hid-generic\nHID_ID={bus:X4}:{vendor:X8}:{product:X8}\nHID_NAME=Test\nHID_UNIQ={unique}\n");
        File.WriteAllBytes(hid + "/report_descriptor", Convert.FromHexString(descriptor));
        File.WriteAllText(node + "/uevent", $"DEVNAME=hidraw{number}\n");
        Link(node + "/device", hid);
        Link($"{BoxHidDevices.HidrawClass}/hidraw{number}", node);
        return "/dev/hidraw" + number;
    }

    static void Link(string path, string target)
    {
        if (File.Exists(path) || Directory.Exists(path)) File.Delete(path);
        File.CreateSymbolicLink(path, target);
    }

    static void Unplug(int number) => File.Delete($"{BoxHidDevices.HidrawClass}/hidraw{number}");

    /// <summary>A thread that makes a walk when it is told to, one of the pool's
    /// or one of its own.</summary>
    sealed class Hand
    {
        readonly SemaphoreSlim _go = new(0), _done = new(0);
        Func<List<string>> _walk;
        List<string> _seen;

        internal Hand(bool pool)
        {
            if (pool) Task.Run(Work);
            else new Thread(Work) { IsBackground = true }.Start();
        }

        void Work()
        {
            for (;;)
            {
                _go.Wait();
                _seen = _walk();
                _done.Release();
            }
        }

        internal bool Lists(string path, string walker)
        {
            _walk = () => BoxHidDevices.PresentPaths(walker);
            _go.Release();
            _done.Wait();
            return _seen.Contains(path);
        }
    }

    /// <summary>A device plugged in again on the same number is left out once
    /// for each walker, whatever thread of the pool the walk runs on.</summary>
    static void Walkers()
    {
        string path = Node(0, 0x3151, 0x5030, 7);
        Hand a = new(true), b = new(true), c = new(true), own = new(false), other = new(false);
        foreach (var hand in new[] { a, b, c })
            Expect("the walk lists the keyboard on each thread", hand.Lists(path, "keyboards"));
        Expect("another walk lists it", a.Lists(path, "headsets"));
        Expect("the walks of two threads of their own list it", own.Lists(path, "collections") && other.Lists(path, "collections"));
        Node(0, 0x3151, 0x5030, 9);
        var seen = new[] { a, b, a, c, b, c }.Select(hand => hand.Lists(path, "keyboards")).ToArray();
        Expect("after a replug one walk leaves it out, and no later one on any thread",
            seen.SequenceEqual(new[] { false, true, true, true, true, true }), string.Join(" ", seen));
        Expect("the other walk leaves it out once too", !b.Lists(path, "headsets") && c.Lists(path, "headsets") && a.Lists(path, "headsets"));
        Expect("and so does each thread of its own", !own.Lists(path, "collections") && own.Lists(path, "collections")
            && !other.Lists(path, "collections") && other.Lists(path, "collections"));
        Unplug(0);
        Expect("a walk with the keyboard gone lists nothing there", !c.Lists(path, "keyboards"));
        Node(0, 0x3151, 0x5030, 11);
        Expect("and one plugged in after that walk is listed at once", a.Lists(path, "keyboards") && b.Lists(path, "keyboards"));
        Unplug(0);
    }

    /// <summary>A device on USB that PadForge opened stays open until it
    /// goes, by one handle for all its collections. One on Bluetooth does
    /// not.</summary>
    static void Kept()
    {
        var opened = new List<string>();
        var handles = new List<SafeFileHandle>();
        var before = BoxHidKeep.Open;
        BoxHidKeep.Open = node =>
        {
            opened.Add(node);
            handles.Add(File.OpenHandle("/dev/null", FileMode.Open, FileAccess.Read, FileShare.ReadWrite));
            return handles[^1];
        };
        try
        {
            string receiver = Node(4, 0x046D, 0xC548, 21, Two), mouse = Node(5, 0x046D, 0xB034, 22, bus: 5);
            BoxHidKeep.Keep(receiver + "&col02");
            BoxHidKeep.Keep(receiver);
            BoxHidKeep.Keep(mouse);
            BoxHidDevices.PresentPaths("kept");
            Expect("a receiver PadForge opened stays open, by one handle, and a mouse on Bluetooth does not",
                opened.SequenceEqual(new[] { receiver }) && !handles[0].IsClosed, string.Join(" ", opened));
            Unplug(4);
            BoxHidDevices.PresentPaths("kept");
            Expect("the list after it went lets go of it", handles[0].IsClosed);
            Node(4, 0x046D, 0xC548, 23, Two);
            BoxHidKeep.Keep(receiver);
            Expect("one plugged in again is kept open anew", handles.Count == 2 && !handles[1].IsClosed, string.Join(" ", opened));
            Unplug(4);
            Unplug(5);
            BoxHidDevices.PresentPaths("kept");
        }
        finally { BoxHidKeep.Open = before; }
    }

    /// <summary>Two vendor collections of one interface, FF00:0001 and
    /// FF01:0002.</summary>
    const string Two = "0600ff0901a10185010901150026ff007508950881028502090295089102c0"
                     + "0601ff0902a10185030903150026ff00750895048102850409049510b102c0";

    /// <summary>The walks for lights and analog keys list each collection of a
    /// node, and every fact of the device is the same for all of
    /// them.</summary>
    static void Collections()
    {
        string two = Node(1, 0x320F, 0x5088, 20, Two, 1, 3), one = Node(2, 0x046D, 0x0AB5, 21);
        var listed = BoxHidDevices.PresentCollections("collections of two");
        Expect("a node with two collections is listed as two, one with one by itself",
            listed.SequenceEqual(new[] { two + "&col01", two + "&col02", one }), string.Join(" ", listed));
        string second = two + "&col02";
        Expect("a collection's path is a node's path", BoundaryHidWrite.IsHidrawPath(second));
        Expect("a path with a wrong end is none", !BoundaryHidWrite.IsHidrawPath(two + "&col") && !BoundaryHidWrite.IsHidrawPath(two + "&colxy")
            && !BoundaryHidWrite.IsHidrawPath("/dev/hidraw&col01"));
        Expect("its IDs, interface and container are the node's",
            BoundaryHidWrite.HidIdOf(second) == BoundaryHidWrite.HidIdOf(two) && BoxHidDevices.InterfaceNumberOf(second) == 1
            && BoxHidDevices.ContainerOf(second) is Guid c && c != Guid.Empty && c == BoxHidDevices.ContainerOf(two));
        const string End = "#{4d1e55b2-f16f-11cf-88cb-001111000030}";
        string Told(string path) => BoxHidDevices.WindowsPathOf(path);
        Expect("the Windows form of one collection of a composite device",
            Told(second) == @"\\?\hid#vid_320f&pid_5088&mi_01&col02#hidraw1" + End, Told(second));
        Expect("and of a device with one interface", Told(one) == @"\\?\hid#vid_046d&pid_0ab5#hidraw2" + End, Told(one));
        string blue = Node(3, 0x054C, 0x0CE6, 22, bus: 5);
        Expect("and of one on Bluetooth",
            Told(blue) == @"\\?\hid#{00001124-0000-1000-8000-00805f9b34fb}_vid&0002054c_pid&0ce6#hidraw3" + End, Told(blue));
        Expect("any other path stays as it is", Told("/dev/ttyACM0") == "/dev/ttyACM0" && Told("/dev/hidraw99") == "/dev/hidraw99" && Told(null) == null);
        Unplug(1);
        Expect("a node that left is not listed", !BoxHidDevices.PresentCollections("collections of two").Contains(second));
        Node(1, 0x320F, 0x5089, 23);
        BoxHidDevices.PresentCollections("collections of two");
        listed = BoxHidDevices.PresentCollections("collections of two");
        Expect("another device on its number is read anew", listed.Contains(two) && !listed.Contains(second), string.Join(" ", listed));
        for (int n = 1; n <= 3; n++) Unplug(n);
    }

    /// <summary>The lighting families read the bus and one headset's IDs out of
    /// the path.</summary>
    static void Lights()
    {
        static int Face(string path)
        {
            var collection = new HidCollectionInfo { Path = path, InterfaceNumber = BoxHidDevices.InterfaceNumberOf(path) };
            return OpenRgbRegistrations.InterfaceOf(collection, OpenRgbRegistrations.BusOf(collection));
        }
        string single = Node(4, 0x0B05, 0x1B2C, 30), third = Node(5, 0x0B05, 0x1B2D, 31, Vendor, 2, 3), blue = Node(6, 0x0B05, 0x1B2E, 32, bus: 5);
        Expect("the one interface of a USB device counts as 0", Face(single) == 0, Face(single));
        Expect("an interface of several keeps its number", Face(third) == 2, Face(third));
        Expect("a Bluetooth device names none", Face(blue) == -1, Face(blue));
        var registration = OpenRgbRegistrations.All.First(r => r.Transport == OpenRgbTransport.Hid && !r.FromSettings && r.Interface == 0 && r.Bus == -1);
        Node(4, registration.VendorId, registration.ProductId, 33);
        Expect($"a light with one interface answers to its registration, {registration.Name}", OpenRgbRegistrations.Compare(registration, new HidCollectionInfo
        {
            Path = single, VendorId = (ushort)registration.VendorId, ProductId = (ushort)registration.ProductId,
            UsagePage = (ushort)registration.UsagePage, Usage = (ushort)registration.Usage, InterfaceNumber = BoxHidDevices.InterfaceNumberOf(single),
        }));
        foreach (int product in new[] { 0x0AB5, 0x0AFE })
        {
            Node(4, 0x046D, product, 34 + product);
            Expect($"046D:{product:X4} is the G733", HidppUnitProbe.IsG733(single));
        }
        Node(4, 0x046D, 0x0AB6, 36);
        Expect("046D:0AB6 is not, nor is no device", !HidppUnitProbe.IsG733(single) && !HidppUnitProbe.IsG733(null));
        for (int n = 4; n <= 6; n++) Unplug(n);
    }

    /// <summary>A lit device keeps its row, and with it its virtual controller,
    /// through a restart in which the kernel numbers the nodes in another
    /// order.</summary>
    static void Rows()
    {
        static Guid Row(string key) => PeripheralUnitRow.IdentityFor(OutputFamily.LampArrayUnit, key);
        static void Forget(params int[] numbers) { foreach (int n in numbers) Unplug(n); }
        const string First = "AA:BB:CC:00:00:01", Second = "AA:BB:CC:00:00:02";

        Guid left = Row(Node(60, 0x1B1C, 0x1B2D, 0x90)), right = Row(Node(61, 0x1B1C, 0x1B2D, 0x91)), slot = Row("/dev/hidraw60&col02"), air = Row(Node(62, 0x1B1C, 0x1B2E, 0x92, bus: 5, unique: First));
        Expect("two devices of one kind have a row each, and so has a second collection", new[] { left, right, slot, air }.Distinct().Count() == 4);
        Forget(60, 61, 62);
        Expect("one that is away keeps its row", Row("/dev/hidraw60") == left && Row("/dev/hidraw60&col02") == slot && Row("/dev/hidraw62") == air);

        // The two on cables have changed their numbers, and the third has a new one.
        Node(60, 0x1B1C, 0x1B2D, 0x01, place: 61);
        Node(61, 0x1B1C, 0x1B2D, 0x02, place: 60);
        Node(63, 0x1B1C, 0x1B2E, 0x03, bus: 5, unique: First);
        Expect("after a restart each has its row again under another number", Row("/dev/hidraw61") == left && Row("/dev/hidraw60") == right && Row("/dev/hidraw61&col02") == slot);
        Expect("and so has one over Bluetooth", Row("/dev/hidraw63") == air);
        Expect("another one over Bluetooth has its own", Row(Node(64, 0x1B1C, 0x1B2E, 0x04, bus: 5, unique: Second)) != air);
        string bare = Node(65, 0x1B1C, 0x1B2E, 0x05, bus: 5);
        Expect("one without an address goes by its node", BoxHidDevices.StayingName(bare) == bare);
        Forget(60, 61, 63, 64, 65);

        void Port(string name, int place)
        {
            string tty = $"{s_root}/devices/usb1/1-{place + 1}/1-{place + 1}:1.0/tty/{name}";
            Directory.CreateDirectory(tty);
            Link($"{BoxHidDevices.TtyClass}/{name}", tty);
        }
        Port("ttyACM0", 60);
        Port("ttyACM1", 61);
        Guid strip = Row("/dev/ttyACM0"), lamp = Row("/dev/ttyACM1");
        Port("ttyACM0", 61);
        Port("ttyACM1", 60);
        Expect("the same for one on a serial port", strip != lamp && Row("/dev/ttyACM1") == strip && Row("/dev/ttyACM0") == lamp);
        Expect("any other key stays as it is", BoxHidDevices.StayingName("openrgb://1") == "openrgb://1" && BoxHidDevices.StayingName(null) == "");
    }

    /// <summary>The routes that know their keyboard by the text of its path find
    /// it, and what they are asked with is a copy.</summary>
    static void Keyboards()
    {
        static AnalogKeyboardDeviceInfo Board(int node, int vendor, int product, int page, int usage, int size, int feature, int face = 0, string bySetup = "")
        {
            string path = Node(node, vendor, product, 50 + node, Vendor, face, face + 1);
            return new AnalogKeyboardDeviceInfo
            {
                Path = path, VendorId = (ushort)vendor, ProductId = (ushort)product, UsagePage = (ushort)page, Usage = (ushort)usage,
                InterfaceNumber = BoxHidDevices.InterfaceNumberOf(path), InputReportLength = (ushort)size, OutputReportLength = (ushort)size,
                FeatureReportLength = (ushort)feature, ProductString = bySetup, RawProductString = bySetup,
            };
        }
        static string Found(AnalogKeyboardDeviceInfo info)
            => string.Join(" ", AnalogKeyboardRoutes.Candidates(BoxHidDevices.InWindowsForm(info)).Select(r => r.Id));
        void Expects(string what, AnalogKeyboardDeviceInfo info, string route)
            => Expect(what + " finds " + route, Found(info).Split(' ').Contains(route), Found(info));

        var shark = Board(10, 0x3151, 0x5030, 0xFFFF, 2, 0, 65);
        Expects("an ATTACK SHARK keyboard", shark, "attackshark-pro");
        Expects("an AULA Mini60", Board(11, 0x0C45, AulaMini60Protocol.Models[0].ProductId, 0xFF68, 0x61, 65, 0), "halljoy-aula-mini60");
        Expects("an AULA RM", Board(12, 0x1CA2, 0x1902, 0xFFA0, 1, 65, 0), "halljoy-aula-sparkplayjoy-6x21");
        Expects("a MAD68 known by interface 1", Board(13, 0x373B, 0x1109, 0xFF60, 0x61, 65, 0, 1), "halljoy-mad68-a0");
        string path = shark.Path;
        shark.Siblings = new[] { Board(14, 0x3151, 0x5030, 1, 6, 9, 0) };
        var asked = BoxHidDevices.InWindowsForm(shark);
        Expect("the caller's own paths stay", shark.Path == path && shark.Siblings[0].Path == "/dev/hidraw14" && asked.Path != path
            && asked.Siblings.Count == 1 && asked.Siblings[0].Path.Contains("vid_3151"));
        var fields = typeof(AnalogKeyboardDeviceInfo).GetFields().Where(f => f.Name is not ("Path" or "Siblings")).ToList();
        int filled = 0;
        foreach (var field in fields)
            field.SetValue(shark, field.FieldType == typeof(string) ? field.Name
                : field.FieldType == typeof(int) ? ++filled
                : field.FieldType == typeof(ushort) ? (ushort)++filled
                : field.FieldType == typeof(Func<byte, bool>) ? (Func<byte, bool>)(id => id == filled + 1)
                : new[] { new AnalogKeyboardValueCap() });
        asked = BoxHidDevices.InWindowsForm(shark);
        var lost = fields.Where(f => !Equals(f.GetValue(asked), f.GetValue(shark))).Select(f => f.Name).ToList();
        Expect("the copy has every other field of the keyboard's", lost.Count == 0, string.Join(" ", lost));
        for (int n = 10; n <= 14; n++) Unplug(n);
    }

    [DllImport("kernel32.dll")]
    static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);

    /// <summary>The timer of a RongYuan session is closed with the session. A
    /// keyboard that refuses is tried again each second, and each try makes
    /// one.</summary>
    static void Timers()
    {
        var delay = new RongYuanPreciseDelay();
        delay.Wait(1);
        IntPtr timer = ((SafeHandle)typeof(RongYuanPreciseDelay).GetField("_timer", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(delay)).DangerousGetHandle();
        const uint Failed = 0xFFFFFFFF;
        Expect("a RongYuan session's wait has a timer", delay.TimerActive && WaitForSingleObject(timer, 0) != Failed);
        delay.Dispose();
        Expect("which is closed with the session", WaitForSingleObject(timer, 0) == Failed);
    }

    /// <summary>A game's packets for a DualSense go by the bus the pad had when
    /// it was first asked. sysfs is read for the first one alone, so here the
    /// node is gone by the second.</summary>
    static void Pads()
    {
        var targets = typeof(DualSensePassthroughDispatcher).GetMethod("ResolveAssignedDualSenseHandles", BindingFlags.NonPublic | BindingFlags.Static);
        var instance = Guid.NewGuid();
        var settings = (SettingsManager.UserSettings, SettingsManager.UserDevices);
        SettingsManager.UserSettings = new SettingsCollection();
        SettingsManager.UserDevices = new DeviceCollection();
        SettingsManager.UserSettings.Items.Add(new UserSetting { InstanceGuid = instance, MapTo = 0 });
        foreach (int bus in new[] { 5, 3 })
        {
            string path = Node(20, 0x054C, 0x0CE6, 60 + bus, Vendor, bus: bus);
            var device = new BoxSdlDevice();
            void Set(string property, object value) => typeof(SdlDeviceWrapper).GetProperty(property).SetValue(device, value);
            Set("DevicePath", path);
            Set("GameController", (IntPtr)1);
            SettingsManager.UserDevices.Items.Clear();
            SettingsManager.UserDevices.Items.Add(new UserDevice { InstanceGuid = instance, VendorId = 0x054C, ProdId = 0x0CE6, DevicePath = path, Device = device, IsOnline = true });
            object Blue()
            {
                foreach (object target in (System.Collections.IEnumerable)targets.Invoke(null, new object[] { 0 })) return target.GetType().GetProperty("IsBt").GetValue(target);
                return null;
            }
            object first = Blue();
            Unplug(20);
            object later = Blue();
            Set("GameController", IntPtr.Zero);
            Expect($"a DualSense on {(bus == 5 ? "Bluetooth" : "USB")} gets its packets so, with one look at its bus",
                Equals(first, bus == 5) && Equals(later, bus == 5), first + " " + later);
        }
        (SettingsManager.UserSettings, SettingsManager.UserDevices) = settings;
    }

    /// <summary>Lays out event node <paramref name="number"/> as the kernel
    /// does for a device that has no hidraw node: under the interface of a USB
    /// device, or without one as a program's own device.</summary>
    static string Event(int number, int bus, bool plugged)
    {
        string above = s_root + "/devices/virtual";
        if (plugged)
        {
            string port = $"{s_root}/devices/usb1/1-{number + 40}";
            above = $"{port}/1-{number + 40}:1.0";
            Directory.CreateDirectory(above);
            Link(port + "/subsystem", s_root + "/bus/usb");
            File.WriteAllText(port + "/uevent", "DEVTYPE=usb_device\n");
            Link(above + "/subsystem", s_root + "/bus/usb");
            File.WriteAllText(above + "/uevent", "DEVTYPE=usb_interface\n");
        }
        string input = $"{above}/input/input{number}", node = $"{input}/event{number}";
        Directory.CreateDirectory(node);
        Directory.CreateDirectory(input + "/id");
        Link(input + "/subsystem", BoxHidDevices.InputClass);
        File.WriteAllText(input + "/uevent", "NAME=\"Test\"\n");
        File.WriteAllText(input + "/id/bustype", $"{bus:x4}\n");
        File.WriteAllText(node + "/uevent", $"DEVNAME=input/event{number}\n");
        Link(node + "/device", input);
        Link($"{BoxHidDevices.InputClass}/event{number}", node);
        return "/dev/input/event" + number;
    }

    /// <summary>The link a device shows on the Devices page. A wired Xbox
    /// controller and some keyboards and mice have an event node alone.</summary>
    static void Wires()
    {
        void Shows(string what, string path, DeviceLink wanted)
        {
            var link = DeviceTransport.LinkOf(path, 0x045E, 0x02EA);
            Expect($"{what} shows {wanted}", link == wanted, link);
        }
        Shows("a wired controller without a hidraw node", Event(1, 3, true), DeviceLink.Usb);
        Shows("a wireless keyboard without one", Event(2, 5, false), DeviceLink.Bluetooth);
        Shows("an input device that a program makes", Event(3, 3, false), DeviceLink.None);
        Shows("one that has gone", "/dev/input/event99", DeviceLink.None);
        Shows("a wired HID device", Node(41, 0x045E, 0x02EA, 90), DeviceLink.Usb);
        Shows("a wireless HID device", Node(42, 0x045E, 0x02EA, 91, bus: 5), DeviceLink.Bluetooth);
        Unplug(41);
        Unplug(42);

        // A controller that is away keeps its own link, whatever has its node's number now. The two GUIDs are a DualSense's.
        void Away(string what, string path, bool wireless)
        {
            DeviceTransport.ForgetLink(path);       // as the row of the device that comes to the path does
            var link = DeviceTransport.LinkOf(path, 0x054C, 0x0CE6, wireless ? "050057564c050000e60c000000016800" : "030057564c050000e60c000000006800");
            var wanted = wireless ? DeviceLink.Bluetooth : DeviceLink.Usb;
            Expect($"{what} still shows {wanted}", link == wanted, link);
        }
        string place = Node(43, 0x045E, 0x02EA, 92);
        Away("a wireless controller that is away, with a wired one in its place,", place, true);
        Unplug(43);
        Away("the same with nothing there", place, true);
        Away("a wired controller that is away", place, false);
        place = Node(43, 0x045E, 0x02EA, 93, bus: 5);
        Away("the same with a wireless one in its place", place, false);
        Unplug(43);
    }

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
    static extern int CM_Get_Device_ID_List_SizeW(out uint length, string filter, uint flags);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
    static extern int CM_Get_Device_ID_ListW(string filter, [Out] char[] buffer, uint length, uint flags);

    [DllImport("kernel32.dll")]
    static extern bool K32EnumProcesses([Out] uint[] ids, uint size, out uint returned);

    /// <summary>The device and process lists PadForge asks for every few seconds
    /// are there and empty. A call that is missing raises an exception each
    /// time.</summary>
    static void Lists()
    {
        const uint OfAnEnumerator = 1;
        const int Success = 0, BufferSmall = 0x1A;
        var buffer = new[] { 'x' };
        Expect("the list of devices is empty", CM_Get_Device_ID_List_SizeW(out uint length, "USB", OfAnEnumerator) == Success && length == 1
            && CM_Get_Device_ID_ListW("USB", buffer, length, OfAnEnumerator) == Success && buffer[0] == 0);
        Expect("and needs room for its end", CM_Get_Device_ID_ListW("USB", buffer, 0, OfAnEnumerator) == BufferSmall);
        Expect("the list of processes is empty", K32EnumProcesses(new uint[8], 32, out uint returned) && returned == 0);
    }
}
