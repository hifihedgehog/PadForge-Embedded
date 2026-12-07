using System.Buffers.Binary;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using HIDMaestro;
using HIDMaestro.Internal;
using HIDMaestro.Internal.Usbip;

namespace BoxBridge;

/// <summary>HIDMaestro's own USB/IP device for one profile, run in this
/// process on the stand-in library (winshim/winshim.c) and served over a Unix
/// stream socket in the USB/IP wire protocol. The Raw Gadget bridge
/// (tools/usb-gadget/usbip-gadget.c) connects and plays the part usbip-win2's
/// host controller plays on Windows, so the USB host on the other end of the
/// cable talks to HIDMaestro's device.
///
/// The parts are built as UsbipBackend.CreateDevice and HMContext.CreateAtSlot
/// build a USB/IP controller (UsbipBackend.cs 30-98, HMContext.cs 864-881):
/// the device from the profile's USB/IP form (HMProfile.FormOn), a handle on
/// it, the controller from the profile and that form, and the start of the
/// protocol the controller runs for a derived device. The attach through
/// Windows' host controller and the owner and registry records are left out,
/// since no Windows host is here.
///
/// An import is answered as UsbipServer.Connection.Run answers one
/// (UsbipServer.cs 356-421): the device is claimed for the connection, the
/// reply carries the usbip_usb_device block WriteDeviceBlock writes (lines
/// 508-524), the handshake's deadline goes (LeaveHandshake), and the
/// connection's own command loop serves the requests. Run's host-controller
/// check reads Windows' TCP table, and this socket is the box's own, so it
/// is skipped.
///
/// The state comes from a Unix datagram socket, one reading of the input pad
/// per datagram (PadWire), mapped by PadForge's auto map for the profile's
/// family and handed over as PadForge hands it (Route), or one frame of the
/// box's engine per datagram (BoxModel.EngineWire), handed to the
/// controller as PadForge's connect hands a frame (BoxModel.IdentityFeed).
/// The motors the host sets go back to the latest sender as 'R' and two
/// little-endian 16-bit speeds, large then small, and the trigger motors as
/// 'T', left then right (RumbleDecoder).</summary>
static class Identity
{
    const BindingFlags Inst = BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public;
    const int Index = 0;

    public static int Run(string profileId, string usbipPath, string statePath, string shimPath)
    {
        WinShim.Install(shimPath);
        var db = ProfileDatabase.LoadEmbedded();
        var profile = db.All.FirstOrDefault(p => p.Id == profileId)
            ?? throw new ArgumentException($"no profile '{profileId}' in the catalog");
        var hm = new HMProfile(profile);
        var presented = hm.FormOn(HMBackend.Usbip);

        var server = (UsbipServer)(Activator.CreateInstance(typeof(UsbipServer), nonPublic: true)
            ?? throw new MissingMethodException("UsbipServer's constructor changed."));
        // The board's own identity key. Without a key HIDMaestro derives the
        // identity from the index, so the device would carry the serial
        // PadForge's controller at the same slot carries on the PC it plugs
        // into. A keyed identity gets its own synthetic serial and its own
        // variant of a captured one (DeviceIdentity.ForKey, SerialVariant),
        // as a second real unit has.
        string key = "board:" + Environment.MachineName;
        var device = new UsbipEmulatedDevice(presented.Inner, Index, DeviceIdentity.ForKey(key, Index));
        server.Register(device);
        var handle = new UsbipBackendHandle(server, device);
        var ctor = typeof(HMController).GetConstructor(Inst, new[]
        {
            typeof(HMContext), typeof(int), typeof(HMProfile), typeof(string), typeof(UsbipBackendHandle), typeof(string),
            typeof(HMProfile),
        }) ?? throw new MissingMethodException("HMController's private constructor changed.");
        var context = (HMContext)RuntimeHelpers.GetUninitializedObject(typeof(HMContext));
        var controller = (HMController)ctor.Invoke(new object?[] { context, Index, hm, null, handle, key, presented });
        // A protocol the controller runs for a derived device, as a Switch
        // Pro Controller's on USB, starts here, as CreateUsbipController
        // starts it once the controller is built (HMContext.cs 1083-1090).
        // The start begins the protocol's clock, which sends its reports
        // once the host has spoken the protocol. Without it the device
        // answers commands and never sends input.
        controller.StartProtocol();

        var d = device.Descriptors;
        Console.WriteLine($"profile {profile.Id}: {device.Presentation.Kind}, form {(ReferenceEquals(presented, hm) ? "-" : presented.Inner.Id)}, " +
                          $"{d.VendorId:x4}:{d.ProductId:x4}, {(d.Speed == UsbipProtocol.SpeedHigh ? "high" : "full")} speed, bus id {device.BusId}, " +
                          $"serial {d.SerialString ?? "none"}");

        using var state = new Socket(AddressFamily.Unix, SocketType.Dgram, ProtocolType.Unspecified);
        File.Delete(statePath);
        state.Bind(new UnixDomainSocketEndPoint(statePath));
        var route = new Route(hm);
        Console.WriteLine($"route: {route.Describe()}");
        using var engine = new BoxModel.IdentityFeed(controller, hm);
        Console.WriteLine($"engine frames: lane {engine.Lane}");
        var feed = new Feeder(controller, route, engine, state);
        var rumble = new RumbleDecoder(profile);
        rumble.Motors += feed.SendMotors;
        rumble.Triggers += feed.SendTriggers;
        controller.OutputDecoded += (_, e) => rumble.OnDecoded(e);
        controller.OutputReceived += (_, packet) =>
        {
            Console.WriteLine($"{Now:F3} output {packet.Source} id {packet.ReportId:x2}: {Convert.ToHexString(packet.Data.Span)}");
            rumble.OnPacket(packet);
        };
        new Thread(feed.Loop) { IsBackground = true, Name = "state" }.Start();

        using var listener = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
        File.Delete(usbipPath);
        listener.Bind(new UnixDomainSocketEndPoint(usbipPath));
        // The gadget bridge runs as root and this program as an ordinary user.
        File.SetUnixFileMode(usbipPath, (UnixFileMode)0x1B6);
        File.SetUnixFileMode(statePath, (UnixFileMode)0x1B6);
        listener.Listen(1);
        Console.WriteLine($"{Now:F3} serving on {usbipPath}, state on {statePath}");

        bool stop = false;
        Console.CancelKeyPress += (_, e) => { e.Cancel = true; stop = true; listener.Close(); };
        using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, c => { c.Cancel = true; stop = true; listener.Close(); });
        while (!stop)
        {
            Socket s;
            try { s = listener.Accept(); }
            catch (Exception) when (stop) { break; }
            Serve(server, device, s);
        }
        Console.WriteLine($"{Now:F3} stop: {feed.Readings} readings taken, {engine.Taken} engine frames, "
                          + $"{engine.OtherProfile} for another profile, {engine.Malformed} malformed");
        File.Delete(usbipPath);
        File.Delete(statePath);
        return 0;
    }

    static double Now => Stopwatch.GetTimestamp() / (double)Stopwatch.Frequency;

    /// <summary>One import, until its connection ends.</summary>
    static void Serve(UsbipServer server, UsbipEmulatedDevice device, Socket s)
    {
        UsbipServer.Connection? conn = null;
        var started = Stopwatch.StartNew();
        try
        {
            Span<byte> op = stackalloc byte[8];
            Read(s, op);
            ushort version = BinaryPrimitives.ReadUInt16BigEndian(op);
            ushort code = BinaryPrimitives.ReadUInt16BigEndian(op[2..]);
            if (version != UsbipProtocol.Version || code != UsbipProtocol.OpReqImport)
            {
                Console.WriteLine($"{Now:F3} not an import: version {version:x4}, code {code:x4}");
                return;
            }
            Span<byte> busid = stackalloc byte[UsbipProtocol.BusIdSize];
            Read(s, busid);
            string wanted = UsbipProtocol.ReadFixedUtf8(busid);
            var reply = new byte[8 + UsbipProtocol.UsbipUsbDeviceSize];
            if (wanted != device.BusId)
            {
                UsbipProtocol.WriteOpCommon(reply, UsbipProtocol.OpRepImport, UsbipProtocol.StNodev);
                Write(s, reply.AsSpan(0, 8));
                Console.WriteLine($"{Now:F3} import of {wanted} refused: this device is {device.BusId}");
                return;
            }
            conn = new UsbipServer.Connection(server, s);
            if (!device.TryClaimConnection(conn))
            {
                // ST_DEV_BUSY, as Run answers a second import.
                UsbipProtocol.WriteOpCommon(reply, UsbipProtocol.OpRepImport, 2);
                Write(s, reply.AsSpan(0, 8));
                Console.WriteLine($"{Now:F3} import refused: the device is claimed");
                return;
            }
            // Run holds the device from the claim on, so End releases it.
            Field("_device").SetValue(conn, device);
            UsbipProtocol.WriteOpCommon(reply, UsbipProtocol.OpRepImport, UsbipProtocol.StOk);
            WriteDeviceBlock(reply.AsSpan(8), device);
            Write(s, reply);
            Method("LeaveHandshake").Invoke(conn, null);
            Console.WriteLine($"{Now:F3} imported {device.BusId}");
            Method("CommandLoop").Invoke(conn, new object[] { device });
        }
        catch (Exception e)
        {
            var inner = e is TargetInvocationException { InnerException: { } x } ? x : e;
            if (inner is SocketException or ObjectDisposedException)
                Console.WriteLine($"{Now:F3} connection ended after {started.Elapsed.TotalSeconds:F1} s");
            else
                Console.WriteLine($"{Now:F3} connection failed: {inner}");
        }
        finally
        {
            if (conn != null) conn.End();
            else s.Dispose();
        }
    }

    /// <summary>UsbipServer.Connection.WriteDeviceBlock (UsbipServer.cs
    /// 508-524), which takes a span and so cannot be called by
    /// reflection.</summary>
    static void WriteDeviceBlock(Span<byte> b, UsbipEmulatedDevice device)
    {
        var dd = device.Descriptors.DeviceDescriptor;
        UsbipProtocol.WriteUsbipUsbDevice(b,
            path: $"/hidmaestro/{device.BusId}",
            busid: device.BusId,
            busnum: device.Devid >> 16,
            devnum: device.Devid & 0xFFFF,
            speed: device.Descriptors.Speed,
            vid: device.Descriptors.VendorId,
            pid: device.Descriptors.ProductId,
            bcdDevice: device.Descriptors.BcdDevice,
            devClass: dd[4], devSubClass: dd[5], devProtocol: dd[6],
            configurationValue: device.Descriptors.ConfigurationValue,
            numConfigurations: dd[17],
            numInterfaces: device.Descriptors.NumInterfaces);
    }

    static FieldInfo Field(string name) => typeof(UsbipServer.Connection).GetField(name, Inst)
        ?? throw new MissingFieldException("UsbipServer.Connection", name);

    static MethodInfo Method(string name) => typeof(UsbipServer.Connection).GetMethod(name, Inst)
        ?? throw new MissingMethodException("UsbipServer.Connection", name);

    static void Read(Socket s, Span<byte> into)
    {
        while (into.Length > 0)
        {
            int n = s.Receive(into, SocketFlags.None);
            if (n <= 0) throw new SocketException((int)SocketError.ConnectionReset);
            into = into[n..];
        }
    }

    static void Write(Socket s, ReadOnlySpan<byte> data)
    {
        while (data.Length > 0) data = data[s.Send(data, SocketFlags.None)..];
    }

    /// <summary>Takes readings and engine frames from the state socket into
    /// the controller and sends the motors back to whoever sent the latest
    /// one.</summary>
    sealed class Feeder
    {
        readonly HMController _controller;
        readonly Route _route;
        readonly BoxModel.IdentityFeed _engine;
        readonly Socket _socket;
        readonly object _peerLock = new();
        UnixDomainSocketEndPoint? _peer;
        public int Readings;
        int _failures, _engineFailures;

        public Feeder(HMController controller, Route route, BoxModel.IdentityFeed engine, Socket socket)
        {
            _controller = controller;
            _route = route;
            _engine = engine;
            _socket = socket;
        }

        public void Loop()
        {
            var buf = new byte[BoxModel.EngineWire.MaxSize];
            EndPoint from = new UnixDomainSocketEndPoint("/");
            while (true)
            {
                int n;
                try { n = _socket.ReceiveFrom(buf, ref from); }
                catch (ObjectDisposedException) { return; }
                if (from is UnixDomainSocketEndPoint u && u.ToString() is { Length: > 0 })
                    lock (_peerLock) _peer = u;
                if (BoxModel.EngineWire.IsFrame(buf.AsSpan(0, n)))
                {
                    bool first = _engine.Taken == 0;
                    try
                    {
                        _engine.Take(buf.AsSpan(0, n));
                    }
                    catch (Exception e)
                    {
                        // As a reading's submit below: once, then each
                        // thousandth time.
                        if (_engineFailures++ % 1000 == 0)
                            Console.WriteLine($"{Now:F3} engine frame failed ({_engineFailures} so far): {e.GetType().Name}: {e.Message}");
                    }
                    if (first && _engine.Taken > 0) Console.WriteLine($"{Now:F3} first engine frame from {from}");
                    continue;
                }
                if (!PadWire.TryRead(buf.AsSpan(0, n), out var p)) continue;
                try
                {
                    _route.Submit(_controller, p);
                }
                catch (Exception e)
                {
                    // A submit HIDMaestro refuses is logged once and again
                    // each thousandth time, so a steady fault shows without
                    // filling the log.
                    if (_failures++ % 1000 == 0)
                        Console.WriteLine($"{Now:F3} submit failed ({_failures} so far): {e.GetType().Name}: {e.Message}");
                }
                if (Readings++ == 0) Console.WriteLine($"{Now:F3} first reading from {from}");
            }
        }

        public void SendMotors(ushort large, ushort small) => Send('R', "motors", large, small);

        public void SendTriggers(ushort left, ushort right) => Send('T', "trigger motors", left, right);

        /// <summary>One motor message: the kind, 'R' for the motors or 'T'
        /// for the trigger motors, then two little-endian 16-bit speeds.</summary>
        void Send(char kind, string what, ushort a, ushort b)
        {
            UnixDomainSocketEndPoint? peer;
            lock (_peerLock) peer = _peer;
            Console.WriteLine($"{Now:F3} {what} {a:x4} {b:x4}");
            if (peer == null) return;
            Span<byte> m = stackalloc byte[5];
            m[0] = (byte)kind;
            BinaryPrimitives.WriteUInt16LittleEndian(m[1..], a);
            BinaryPrimitives.WriteUInt16LittleEndian(m[3..], b);
            try { _socket.SendTo(m, SocketFlags.None, peer); }
            catch (SocketException) { }
        }
    }
}
