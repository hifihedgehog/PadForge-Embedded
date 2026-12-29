extern alias hmcore;

// HIDMaestro's context, at the box's edge. PadForge's Step 5 makes its
// virtual controllers through HMContext (InputManager.Step5.VirtualDevices.cs
// 2844-2921, HMaestroVirtualController.cs 613, KeyboardMouseVirtualController.cs
// 297). On Windows a USB/IP controller is HIDMaestro's own emulated USB device,
// served by its USB/IP server and imported by usbip-win2's host controller,
// which plugs it into Windows (UsbipBackend.CreateDevice). On the box the
// device is the same HIDMaestro device, served to the gadget bridge
// (tools/usb-gadget/usbip-gadget.c), which plays the host controller's part
// and plugs it into the computer at the other end of the cable through Raw
// Gadget. So the box's context runs HIDMaestro's create in HIDMaestro's order
// and leaves out what acts on the Windows machine the device would be plugged
// into: the driver install, its owner and registry records, the GameInput and
// joy.cpl entries, the XInput and start waits, and the friendly names. That
// machine here is another computer, which sees a USB device as it sees a real
// pad's. The profiles stay a real USB/IP context's, which reads them and
// touches nothing machine-wide (HMaestroContexts.cs 18-22). Only the members
// PadForge's code calls are declared.
using System.IO;
using System.Net.Sockets;
using System.Runtime.CompilerServices;
using System.Text.Json.Nodes;
using BoxModel;
using HIDMaestro.Internal;
using HIDMaestro.Internal.Usbip;
using RealContext = hmcore::HIDMaestro.HMContext;

namespace HIDMaestro
{
    internal sealed class HMContext : IDisposable
    {
        private readonly RealContext _inner;
        private readonly object _lock = new();
        private readonly Dictionary<int, HMController> _controllers = new();
        // Slots a create in flight has taken (HMContext.cs 55-57).
        private readonly HashSet<int> _pendingSlots = new();
        private bool _disposed;

        /// <summary>HMContext(HMBackend) (HMContext.cs 95-99): the backend's
        /// range check and the backend kept for the creates. The profiles
        /// come from a real context on the USB/IP backend, whose constructor
        /// stages no driver and takes no owner claim (HMContext.cs 115-147).
        /// Its warm-up of Windows' GameInput service (153-160) fails on the
        /// box and catches the failure.</summary>
        public HMContext(HMBackend backend)
        {
            if (backend is not (HMBackend.Auto or HMBackend.Umdf2 or HMBackend.Usbip))
                throw new ArgumentOutOfRangeException(nameof(backend));
            Backend = backend;
            _inner = new RealContext(HMBackend.Usbip);
        }

        public HMBackend Backend { get; }

        /// <summary>The box presents every device in its USB/IP form, through
        /// its USB device port.</summary>
        public static HMBackend MachineBackend => HMBackend.Usbip;

        /// <summary>True while the box's USB device port is set up, as
        /// HIDMaestro's answer is true while usbip-win2's host controller is
        /// installed (HMContext.cs 292-294).</summary>
        public static bool IsUsbipBackendAvailable => BoxPorts.Gadget != null;

        /// <summary>HIDMaestro's sweep removes the controllers of programs
        /// that ended without removing theirs. A device the box presents
        /// lives only as long as its import, which ends with this process,
        /// and the gadget bridge ends with the import, so no ended program
        /// leaves one behind.</summary>
        public static void RemoveAllVirtualControllers(bool preserveInstall)
        {
        }

        public IReadOnlyList<HMProfile> AllProfiles => _inner.AllProfiles;

        public HMProfile GetProfile(string id) => _inner.GetProfile(id);

        /// <summary>HMContext.ProfileLoadIssues, without the refusal of a
        /// catalog profile that <see cref="LoadDefaultProfiles"/> then
        /// loaded.</summary>
        public IReadOnlyList<HMProfileLoadIssue> ProfileLoadIssues =>
            _inner.ProfileLoadIssues.Where(i => !IsValueSourceRefusal(i) || _inner.GetProfile(i.ProfileId) == null).ToArray();

        /// <summary>HMContext.LoadProfilesFromDirectory, for the presets a
        /// user imports. A preset can take bytes of an answer from a file of
        /// a program on the PC (ValueSources.cs), which HIDMaestro reads
        /// whole when the answer is asked for. The box runs none of those
        /// programs, and a preset that somebody sent can name any file on
        /// it, /dev/zero too, which has no end. So the captured bytes answer,
        /// as on a PC without the program.</summary>
        public int LoadProfilesFromDirectory(string profilesDir)
        {
            int added = _inner.LoadProfilesFromDirectory(profilesDir);
            foreach (var profile in _inner.AllProfiles)
            {
                var preset = profile.Inner;
                if (preset.SourceFile?.StartsWith(ProfileDatabase.CatalogLabel, StringComparison.Ordinal) == true) continue;
                foreach (var report in preset.FeatureStubs?.Reports ?? new())
                    report?.Patch?.RemoveAll(ValueSources.ReadsFile);
            }
            return added;
        }

        /// <summary>HMContext.LoadDefaultProfiles (HMContext.cs 691-695),
        /// then each catalog profile HIDMaestro refuses on Linux alone, with
        /// its registry roots taken out. A profile's value source names the
        /// places its file can lie under (ValueSources.cs 280-310). .NET's
        /// registry hives are null on Linux, so the load check finds no hive
        /// behind a registry root (RegistryRoot, 312-324) and refuses the
        /// whole profile (67-68). One catalog profile has such roots, the
        /// 2026 Steam Controller's, which look for Steam's updater file. The
        /// box holds no Steam, and HIDMaestro then answers with the captured
        /// firmware stamp, as on a PC without Steam (187-189 and 230). The
        /// copy loads through the public load that PadForge's own user
        /// profiles take. A copy that cannot be staged leaves the refusal
        /// listed and the rest of the catalog loaded.</summary>
        public int LoadDefaultProfiles()
        {
            int added = _inner.LoadDefaultProfiles();
            foreach (var issue in _inner.ProfileLoadIssues)
                if (IsValueSourceRefusal(issue) && _inner.GetProfile(issue.ProfileId) == null
                    && WithoutRegistryRoots(issue.File) is string text)
                    added += LoadStaged(issue.ProfileId, text);
            return added;
        }

        private static bool IsValueSourceRefusal(HMProfileLoadIssue issue) =>
            issue.Kind == HMProfileLoadIssueKind.Refused && issue.ProfileId != null
            && issue.File.StartsWith(ProfileDatabase.CatalogLabel, StringComparison.Ordinal)
            && issue.JsonPath.StartsWith("$.valueSources", StringComparison.Ordinal);

        /// <summary>The embedded catalog file behind a label
        /// (ControllerProfile.cs 3258-3294) without the registry roots of its
        /// value sources, or null when it has none.</summary>
        private static string WithoutRegistryRoots(string label)
        {
            const string prefix = "HIDMaestro.Profiles.";
            var catalog = typeof(ProfileDatabase).Assembly;
            string path = label[ProfileDatabase.CatalogLabel.Length..];
            foreach (string name in catalog.GetManifestResourceNames())
            {
                if (!name.StartsWith(prefix, StringComparison.Ordinal)
                    || name[prefix.Length..].Replace('\\', '/') != path) continue;
                using var stream = catalog.GetManifestResourceStream(name);
                if (stream == null) return null;
                using var reader = new StreamReader(stream);
                // The options HIDMaestro reads a profile with.
                var profile = JsonNode.Parse(reader.ReadToEnd(), documentOptions: ProfilePrograms.DocumentOptions);
                bool found = false;
                if (profile?["valueSources"] is JsonObject sources)
                    foreach (var (_, source) in sources)
                        if (source?["roots"] is JsonArray roots)
                            found |= roots.RemoveAll(root => root?["registry"] != null) > 0;
                return found ? profile.ToJsonString() : null;
            }
            return null;
        }

        private int LoadStaged(string id, string text)
        {
            string dir = Path.Combine(Path.GetTempPath(), $"padforge-catalog-{Guid.NewGuid():N}");
            try
            {
                Directory.CreateDirectory(dir);
                File.WriteAllText(Path.Combine(dir, id + ".json"), text);
                return _inner.LoadProfilesFromDirectory(dir);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                return 0;
            }
            finally
            {
                try { Directory.Delete(dir, recursive: true); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            }
        }

        /// <summary>HMContext.InstallDriver on the USB/IP backend installs
        /// the host controller and throws when this build carries none
        /// (HMContext.cs 373-382 and 402-417). The box's host controller is its USB
        /// device port, which the program that runs the box sets up.</summary>
        public void InstallDriver()
        {
            ThrowIfDisposed();
            if (BoxPorts.Gadget == null) throw new InvalidOperationException(BoxPorts.NoPortMessage);
        }

        /// <summary>HMContext.CreateController(profile, identityKey), which
        /// runs the three-argument create on HMBackend.Auto (HMContext.cs
        /// 858-859 and 887-906): the profile's checks, then the lowest slot
        /// free in this context.</summary>
        public HMController CreateController(HMProfile profile, string identityKey)
        {
            if (profile == null) throw new ArgumentNullException(nameof(profile));
            // ThrowIfNotDeployable (HMContext.cs 230-235).
            if (!profile.IsDeployable)
                throw new HMProfileException(profile.Id, profile.Inner.SourceFile, "$.descriptor",
                    "the profile has no HID descriptor and cannot be deployed.");
            ThrowIfDisposed();
            int slot;
            lock (_lock)
            {
                slot = 0;
                while (_controllers.ContainsKey(slot) || _pendingSlots.Contains(slot)) slot++;
                _pendingSlots.Add(slot);
            }
            try { return CreateAtSlot(slot, profile, identityKey, HMBackend.Auto); }
            finally { lock (_lock) _pendingSlots.Remove(slot); }
        }

        /// <summary>The same pad's USB model for a Bluetooth model, or null.
        /// A Bluetooth model goes on the cable as its USB model, which is what
        /// a real one becomes when it is plugged in. A host takes the USB path
        /// for a pad that is not on Bluetooth: SDL's Switch driver asks a USB
        /// pad for the 0x80 handshake and refuses to open one that does not
        /// answer (SDL_hidapi_switch.c, BTrySetupUSB and OpenJoystick), and a
        /// Bluetooth model has no report 0x80. On Windows HIDMaestro presents
        /// a Bluetooth profile's own form and marks the device's node as
        /// Bluetooth, where hidapi reads the bus (HIDMaestro 0272a989). The
        /// box cannot mark a node on the computer it plugs into. The pairs
        /// are found by HIDMaestro's ids among
        /// <paramref name="all"/>.</summary>
        private static HMProfile UsbModel(HMProfile profile, IReadOnlyList<HMProfile> all)
        {
            if (!profile.Inner.IsBluetooth) return null;
            string id = profile.Id, stem = id;
            foreach (var suffix in new[] { "-bt-full", "-bt-v2", "-bt", "-ble" })
                if (id.EndsWith(suffix, StringComparison.Ordinal))
                {
                    stem = id[..^suffix.Length];
                    break;
                }
            var tries = new List<string> { id + "-usb", stem + "-usb" };
            if (id.EndsWith("-bt-full", StringComparison.Ordinal)) tries.Add(stem + "-full");
            tries.Add(stem);
            foreach (var t in tries)
            {
                if (t == id) continue;
                foreach (var p in all)
                    if (p.Id == t && string.Equals(p.Connection, "usb", StringComparison.OrdinalIgnoreCase))
                        return p;
            }
            return null;
        }

        /// <summary>The profile the box puts on its cable for the one PadForge
        /// asks for: the USB model when the two share their main descriptor,
        /// so the frames PadForge builds from its own profile
        /// (HMaestroVirtualController.cs 358-453 at 068605b91) fit the controller's.
        /// Among HIDMaestro's profiles that holds for the four Xbox pairs
        /// alone. An Xbox pad's Bluetooth model would go out as the HID device
        /// the pad is over Bluetooth (PresentsBluetoothHid,
        /// ControllerProfile.cs 400-401). Over a cable the computer binds only
        /// its HID driver to that device, so XInput never lists it and a game
        /// reads no triggers. The USB model is the wired pad, which Windows
        /// binds to its Xbox driver.</summary>
        private static HMProfile CableModel(HMProfile profile, HMProfile usb) =>
            usb != null && string.Equals(usb.DescriptorHex, profile.DescriptorHex, StringComparison.OrdinalIgnoreCase)
                ? usb : profile;

        /// <summary>True when the box presents the USB model for a profile
        /// whose descriptor it does not share. Both build every input report
        /// from a state block (HMProfile.BuildsItsOwnReports), so PadForge
        /// submits state alone (HMaestroVirtualController.cs 258-270), and
        /// the two blocks are the same, so a state fills the same bytes in
        /// both: the block is encoded from the state's own button bits and
        /// the six stick and trigger slots (HMController.cs 1488-1494). The
        /// controller takes those slots from the profile asked for and
        /// encodes by the form it presents (HMController.cs 888-950, from
        /// HIDMaestro 0547a949, whose case is this one: switch-pro's right
        /// stick is on Rx and Ry, switch-pro-usb's on Z and Rz). Among
        /// HIDMaestro's profiles that holds for six Nintendo pairs, the
        /// Switch Pro, both Joy-Cons and the three Nintendo Switch Online
        /// pads. Any other profile goes on the cable as it is.</summary>
        private static bool PresentsUsbModel(HMProfile profile, HMProfile usb)
        {
            if (usb == null || ReferenceEquals(usb, profile)
                || !profile.BuildsItsOwnReports || !usb.BuildsItsOwnReports) return false;
            var own = profile.Inner.StateBlock;
            var form = usb.Inner.StateBlock;
            if (own == null || form == null || own.Size != form.Size
                || own.Fields.HasValue != form.Fields.HasValue) return false;
            return !own.Fields.HasValue
                || System.Text.Json.JsonElement.DeepEquals(own.Fields.Value, form.Fields.Value);
        }

        /// <summary>The form the box presents for the profile it puts on its
        /// cable: the USB model in the place of a Bluetooth one, an Xbox pad's
        /// Bluetooth HID device, a GIP pad's own function, or the profile as
        /// it is.</summary>
        private static HMProfile FormFor(HMProfile profile, HMProfile usbForm)
        {
            if (usbForm != null) return usbForm;
            if (profile.Inner.PresentsBluetoothHid) return new HMProfile(profile.Inner.BluetoothHidForm());
            return GipFunction.Applies(profile.Inner) ? new HMProfile(GipFunction.FormOf(profile.Inner)) : profile;
        }

        /// <summary>What the port would hold for <paramref name="profile"/>,
        /// told without a device: the form <see cref="CreateAtSlot"/> presents
        /// and the descriptors HIDMaestro makes for it. CableRoom asks it
        /// whether a preset would fit before one is picked. It works on a
        /// copy, since a create may be reading the profile. Null for a profile
        /// the box cannot present.</summary>
        internal static BoxDeviceInfo OnCable(HMProfile profile)
        {
            if (profile == null) return null;
            try
            {
                var usb = UsbModel(profile, PadForge.Common.Input.HMaestroProfileCatalog.AllProfiles);
                var own = Copy(CableModel(profile, usb));
                var presented = FormFor(own, PresentsUsbModel(profile, usb) ? Copy(usb) : null);
                var presentation = UsbPresentation.Resolve(presented.Inner);
                var made = new UsbDescriptorSet(presented.Inner);
                return new BoxDeviceInfo(own.Id, ReferenceEquals(presented, own) ? null : presented.Inner.Id,
                    presentation.Kind.ToString(), made.VendorId, made.ProductId,
                    made.Speed == UsbipProtocol.SpeedHigh, null, made.ConfigurationDescriptor);
            }
            catch (Exception)
            {
                return null;
            }
        }

        private static HMProfile Copy(HMProfile profile)
        {
            var inner = profile.Inner.Clone();
            inner.ForgetCompiled();
            inner.ResolveForCreate();
            return new HMProfile(inner);
        }

        /// <summary>HMContext.CreateAtSlot (HMContext.cs 911-997): every
        /// refusal before anything is taken. The box first swaps in the
        /// profile it puts on its cable (CableModel), so the checks run on
        /// the profile it presents, and a USB model it presents for the
        /// profile (PresentsUsbModel) takes the same checks.</summary>
        private HMController CreateAtSlot(int slot, HMProfile profile, string identityKey, HMBackend backend)
        {
            var usb = UsbModel(profile, _inner.AllProfiles);
            profile = CableModel(profile, usb);
            var usbForm = PresentsUsbModel(profile, usb) ? usb : null;
            try
            {
                profile.Inner.ValidateAtLoad();
                profile.Inner.ResolveForCreate();
            }
            catch (Exception e) when (ProfileDefects.IsDefect(e))
            {
                throw ProfileDefects.ToProfileException(profile.Inner, e);
            }
            if (usbForm != null)
            {
                try
                {
                    usbForm.Inner.ValidateAtLoad();
                    usbForm.Inner.ResolveForCreate();
                }
                catch (Exception e) when (ProfileDefects.IsDefect(e))
                {
                    throw ProfileDefects.ToProfileException(usbForm.Inner, e);
                }
            }
            // ResolveFor (HMContext.cs 220-228), the selection's steps 1 to 4.
            // Its step 5 asks this build for usbip-win2's payload
            // (BackendSelection.ThrowIfMachineRefuses), which the box has no
            // use for. A create the box cannot serve is one named for the
            // UMDF2 driver.
            var requested = BackendSelection.Requested(backend, Backend);
            var resolved = BackendSelection.ForProfile(profile.Inner, requested, () => MachineBackend);
            if (resolved != HMBackend.Usbip)
                throw new HMBackendNotSupportedException(profile.Id, resolved,
                    "the box has no UMDF2 driver. It presents every device in its USB/IP form, through its USB device port.");
            var presented = profile;
            try
            {
                presented = FormFor(profile, usbForm);
                _ = UsbPresentation.Resolve(presented.Inner);
            }
            catch (Exception e) when (e is not HMBackendNotSupportedException && ProfileDefects.IsDefect(e))
            {
                throw ProfileDefects.ToProfileException(profile.Inner, e);
            }
            BoxPorts.ThrowIfBoxRefuses(profile, presented, identityKey);
            // SessionSweepOnce (HMContext.cs 979) clears what ended programs
            // left, and the box keeps nothing past its process. The create
            // gate (921-935) keeps the exit's cleanup of its owner record
            // away from a create in flight, and the box writes no owner
            // record. The gate's read side lets creates run at once, and the
            // port's lease keeps two of them off one port (PortDevice.Take).
            return CreateOnPort(slot, profile, presented, identityKey);
        }

        private static int s_letsGoAtEnd;

        /// <summary>OwnerSweep.RegisterExitCleanup (OwnerSweep.cs 140-153),
        /// which HIDMaestro runs when a context takes its owner claim
        /// (MachineClaims.cs 132). The box takes none, so its two handlers
        /// are added here. A program that ends on an unhandled exception, or
        /// exits with controllers still there, first lets go of every key and
        /// button its keyboards and mice hold. A computer keeps a key down
        /// whose keyboard left while it was held, until it is pressed again.
        /// The box's normal stop disposes every controller, and then nothing
        /// is held. The rest of HIDMaestro's exit handler removes Windows'
        /// device nodes. As there, the thread that threw may hold a lock the
        /// release needs, so that wait has a bound (CrashLockMs,
        /// OwnerSweep.cs 186), and the one at an exit has none
        /// (RemoveOwnDevicesAtExit, 218). A thread that is submitting a
        /// report is soon done: it writes into the bridge's socket, which
        /// the bridge reads at all times.</summary>
        private static void LetGoAtEnd()
        {
            if (Interlocked.Exchange(ref s_letsGoAtEnd, 1) != 0) return;
            AppDomain.CurrentDomain.UnhandledException += (_, e) => { if (e.IsTerminating) LetGo(250); };
            AppDomain.CurrentDomain.ProcessExit += (_, _) => LetGo(Timeout.Infinite);

            static void LetGo(int lockMs)
            {
                try { HMController.ReleaseAll(removing: true, lockMs); } catch { }
            }
        }

        /// <summary>HMContext.CreateUnderLease and CreateUsbipController
        /// (HMContext.cs 1009-1121 and 1142-1219), with UsbipBackend.CreateDevice
        /// (UsbipBackend.cs 30-101) inside, on one of the box's ports.
        /// CreateUsbipController first sets up Windows' GameInput service,
        /// its table and the joy.cpl name (PrepareUsbipController), which the
        /// box leaves out.</summary>
        private HMController CreateOnPort(int slot, HMProfile profile, HMProfile presented, string identityKey)
        {
            var gadget = BoxPorts.Gadget ?? throw new InvalidOperationException(BoxPorts.NoPortMessage);
            LetGoAtEnd();
            var port = PortDevice.Take(this, slot, identityKey, gadget.Ports);
            identityKey = port.Key;
            UsbipBackendHandle handle = null;
            try
            {
                var server = BoxServer.Instance;
                var device = new UsbipEmulatedDevice(presented.Inner, port.Index,
                    DeviceIdentity.ForKey(BoxPorts.QualifiedKey(identityKey, port.Index), port.Index));
                port.Device = device;
                bool registered = false;
                try
                {
                    server.Register(device);
                    registered = true;
                    // The attach: the box's port imports the device as
                    // usbip-win2 imports it in VhciClient.Attach, which
                    // returns once the import's handshake is done.
                    port.Serve(server);
                    port.Plug(gadget, new BoxDeviceInfo(profile.Id,
                        ReferenceEquals(presented, profile) ? null : presented.Inner.Id,
                        device.Presentation.Kind.ToString(), device.Descriptors.VendorId, device.Descriptors.ProductId,
                        device.Descriptors.Speed == UsbipProtocol.SpeedHigh, device.BusId,
                        device.Descriptors.ConfigurationDescriptor,
                        Xbox360Layouts.GamepadAlone(port.Pad, device.Presentation), BoxInput.Owns(identityKey)));
                    port.AwaitImport();
                    handle = new UsbipBackendHandle(server, device);
                }
                catch
                {
                    // CreateDevice's catch: the import ends, then the device.
                    if (registered)
                    {
                        port.EndImport();
                        server.Unregister(device);
                    }
                    device.Dispose();
                    throw;
                }
                var controller = BoxServer.NewController(_inner, port.Index, profile, null, handle,
                    identityKey, presented);
                try
                {
                    controller.StartProtocol();
                }
                catch
                {
                    try { controller.StopThreads(); } catch { }
                    throw;
                }
                port.Controller = controller;
                BoxModel.HostSound.Add(controller);
                lock (_lock) _controllers[slot] = controller;
                port.Watch();
                return controller;
            }
            catch
            {
                try { handle?.Dispose(); } catch { }
                try { SharedMemoryIO.DestroyController(port.Index); } catch { }
                port.Detach();
                throw;
            }
        }

        /// <summary>HMContext.FinalizeNames sets Windows' names for the
        /// controllers' device nodes (HMContext.cs 1338-1379). The box's
        /// devices are named by the computer they plug into, from their USB
        /// strings.</summary>
        public void FinalizeNames() => ThrowIfDisposed();

        /// <summary>HMContext.Dispose (HMContext.cs 1547-1588): the live
        /// controllers go, then their ports. PadForge disposes its context
        /// only once the creates running in it have ended
        /// (InputManager.Step5.VirtualDevices.cs 4442-4449), so no create is
        /// in flight here.</summary>
        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            HMController[] toDispose;
            lock (_lock)
            {
                toDispose = _controllers.Values.ToArray();
                _controllers.Clear();
            }
            foreach (var c in toDispose)
            {
                try { c.Dispose(); } catch { }
            }
            PortDevice.DetachOwnedBy(this);
            _inner.Dispose();
        }

        internal void Forget(int slot, HMController controller)
        {
            lock (_lock)
                if (_controllers.TryGetValue(slot, out var c) && ReferenceEquals(c, controller)) _controllers.Remove(slot);
        }

        private void ThrowIfDisposed()
        {
            if (_disposed) throw new ObjectDisposedException(nameof(HMContext));
        }
    }

    /// <summary>The box's USB/IP server, made once per process as
    /// UsbipServer.GetOrStart makes HIDMaestro's (UsbipServer.cs 64-76),
    /// without the port that GetOrStart puts in its owner record. Its
    /// constructor opens HIDMaestro's loopback listener as on Windows
    /// (UsbipServer.cs 80-133). An import there must come from Windows' host
    /// controller (IsHostController, 251-262), whose owner lookup answers -1
    /// on the box (TcpConnectionOwner.cs 48-61), so that listener imports
    /// nothing. The box's imports come in on its ports' Unix sockets
    /// (PortDevice.Serve). HIDMaestro's private members that its import uses
    /// are reached by name.</summary>
    internal static class BoxServer
    {
        private static readonly Lazy<UsbipServer> s_instance = new(() =>
        {
            // HIDMaestro plugs a device in again at Windows' host controller
            // when its import ends without a plug-out (UsbipServer.Plugout.cs,
            // PlugInAgain). Here an import ends with the bridge, and the next
            // bridge asks for the device itself (Claim).
            UsbipServer.PlugInAgainForProbe = static _ => { };
            return NewServer();
        });

        public static UsbipServer Instance => s_instance.Value;

        [UnsafeAccessor(UnsafeAccessorKind.Constructor)]
        private static extern UsbipServer NewServer();

        [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "Find")]
        public static extern UsbipEmulatedDevice Find(UsbipServer server, string busid);

        [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_handshakes")]
        public static extern ref int Handshakes(UsbipServer server);

        [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "ReadExactly")]
        public static extern void ReadExactly(UsbipServer.Connection c, Span<byte> dst);

        [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "Send")]
        public static extern void Send(UsbipServer.Connection c, ReadOnlySpan<byte> data);

        [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "SendDevlist")]
        public static extern void SendDevlist(UsbipServer.Connection c);

        [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "WriteDeviceBlock")]
        public static extern void WriteDeviceBlock(UsbipServer.Connection c, Span<byte> b, UsbipEmulatedDevice device);

        [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "LeaveHandshake")]
        public static extern bool LeaveHandshake(UsbipServer.Connection c);

        [UnsafeAccessor(UnsafeAccessorKind.Method, Name = "CommandLoop")]
        public static extern void CommandLoop(UsbipServer.Connection c, UsbipEmulatedDevice device);

        [UnsafeAccessor(UnsafeAccessorKind.Field, Name = "_device")]
        public static extern ref UsbipEmulatedDevice DeviceOf(UsbipServer.Connection c);

        /// <summary>HMController's constructor for a controller made without
        /// a lease (HMController.cs 840-842). The lease's index and identity
        /// are the box port's, so the controller's own Slot and Lease stay
        /// unset. Neither is read outside HIDMaestro, and its teardown
        /// disposes a lease only when there is one (HMContext.cs
        /// 1439-1448).</summary>
        [UnsafeAccessor(UnsafeAccessorKind.Constructor)]
        public static extern HMController NewController(RealContext context, int index, HMProfile profile, string instanceId,
            UsbipBackendHandle usbipHandle, string identityKey, HMProfile presented);
    }

    /// <summary>A device on one of the box's ports, from the create's
    /// lease to its detach. A port holds one device, as a port of the host
    /// controller does, and is free again once the device's import has
    /// ended.</summary>
    internal sealed class PortDevice
    {
        // How long a create waits for the gadget bridge to import its
        // device, scaled as HIDMaestro scales its start waits.
        private const int ImportWaitMs = 15000;
        // How often a presented device is checked for its controller's
        // teardown. HIDMaestro's own polls run at 25 ms (HMContext.cs 1365).
        private const int WatchMs = 25;
        // How long an import waits for the device's last connection to end.
        // It stays under the handshake's deadline (UsbipServer.cs 236).
        private const int ClaimWaitMs = 2000;

        private static readonly object s_portLock = new();
        private static PortDevice[] s_ports = Array.Empty<PortDevice>();
        // The slots whose last create the port turned away for want of room,
        // until the slot's next create, each with the key it came under and
        // the device it asked for, or null when every port was taken before
        // there was one. By slot, since a key names a place in the list, which
        // another slot can take (HMaestroVirtualController.IdentityKeyFor).
        // Under s_portLock.
        private static readonly Dictionary<int, (string Key, BoxDeviceInfo Device)> s_refused = new();

        private readonly HMContext _owner;
        private readonly int _slot;
        private readonly string _key;
        private readonly int _pad;
        private readonly object _detachLock = new();
        private readonly List<UsbipServer.Connection> _connections = new();
        private readonly ManualResetEventSlim _imported = new(false);
        private IBoxGadget _gadget;
        // What the gadget took, under s_portLock.
        private BoxDeviceInfo _info;
        private Socket _listener;
        private Timer _watch;
        private int _watchFired;
        // Written under _detachLock. Claim reads it without that lock, which
        // EndImport holds until the bridge has gone.
        private volatile bool _importEnded;
        private bool _released;

        private PortDevice(HMContext owner, int slot, int port, string key, int pad)
        {
            _pad = pad;
            _owner = owner;
            _slot = slot;
            Index = port;
            _key = key;
            SocketPath = Path.Combine(BoxPorts.SocketDirectory, "padforge-usbip-" + port + ".sock");
        }

        /// <summary>The port, which is also the device's transport index:
        /// its bus id is 1-(index+1) (UsbipEmulatedDevice.BusIdFor), and the
        /// gadget bridge imports the one it is given after the socket's path
        /// (BoxGadget.StartLocked).</summary>
        public int Index { get; }

        /// <summary>The identity key the device is made under
        /// (<see cref="Take"/>).</summary>
        public string Key => _key;

        /// <summary>The slot the device is made for, or -1 for one that is no
        /// slot's.</summary>
        public int Pad => _pad;

        public string SocketPath { get; }

        public UsbipEmulatedDevice Device { get; set; }

        public HMController Controller { get; set; }

        /// <summary>The controller presented on <paramref name="port"/>, or
        /// null while the port holds none or its controller is not made
        /// yet.</summary>
        public static HMController ControllerOn(int port)
        {
            lock (s_portLock)
                return port >= 0 && port < s_ports.Length ? s_ports[port]?.Controller : null;
        }

        /// <summary>The lease (ControllerLease.Acquire), after the ports-full
        /// refusal (UsbipBackend.ThrowIfPortsFull, called first by
        /// HMContext.cs 1022). A port whose device was disposed is free once
        /// its import has ended, as a host controller's port is free once a
        /// handle's Dispose has plugged its device out (UsbipBackend.cs
        /// 1203-1213). An identity key held by a live controller of this
        /// process is refused as ControllerLease.ClaimIdentity refuses it
        /// (ControllerLease.cs 380-420). The box's own keyboard and mouse
        /// (BoxInput) take the two ports past the controllers', so they never
        /// hold one a controller needs, and a composite of several devices has
        /// a controller's names and IDs, not theirs: the bridge takes those of
        /// the first port (usbip-gadget.c, present_composite).</summary>
        public static PortDevice Take(HMContext owner, int slot, string identityKey, int ports)
        {
            string key = string.IsNullOrWhiteSpace(identityKey) ? null : identityKey.Trim();
            // Read before the wait for a device that leaves. A slot that moves
            // meanwhile takes the place this key names.
            int pad = SlotOf(key);
            DetachDisposed();
            int first = 0;
            if (BoxInput.Owns(key)) (first, ports) = (ports, ports + BoxGadget.PairPorts);
            lock (s_portLock)
            {
                s_refused.Remove(pad);
                if (s_ports.Length < ports) Array.Resize(ref s_ports, ports);
                int free = -1, used = 0;
                for (int i = first; i < ports; i++)
                {
                    if (s_ports[i] == null) { if (free < 0) free = i; }
                    else used++;
                }
                if (free < 0)
                {
                    if (pad >= 0) s_refused[pad] = (key, null);
                    throw new HMResourceInUseException(
                        $"Every one of the box's {ports} USB device ports holds a device ({used} attached). Dispose a controller first.",
                        "a USB device port of the box", null);
                }
                key = FreeKey(key, pad);
                if (key != null)
                    foreach (var p in s_ports)
                        if (p != null && string.Equals(p._key, key, StringComparison.Ordinal))
                            throw new HMResourceInUseException(
                                $"Identity key '{key}' is in use by a controller of this process. Dispose that controller first. "
                                + "A controller whose context was dropped without Dispose keeps its key until this process exits: "
                                + "create this one with another key, or dispose the context before dropping it.",
                                $"identity key '{key}'", null);
                return s_ports[free] = new PortDevice(owner, slot, free, key, pad);
            }
        }

        /// <summary><paramref name="key"/>, or the key of another place when a
        /// controller of another slot has it. A key names a place in the list,
        /// and a controller keeps its key when its slot moves past one whose
        /// device is off
        /// (InputManager.RerouteVirtualControllersForReorder). Once that device
        /// is back, its slot asks for the key of the place the controller
        /// had, and it gets the one of the place the controller's slot has
        /// now, or on from there while that is taken the same way. No two
        /// slots have one place, so the search ends. Called under
        /// s_portLock.</summary>
        private static string FreeKey(string key, int pad)
        {
            if (key == null || pad < 0 || !Enum.TryParse(key[(key.LastIndexOf(':') + 1)..], out PadForge.Engine.VirtualControllerType type)) return key;
            string free = key;
            for (int n = 0; n < s_ports.Length; n++)
            {
                var holder = Array.Find(s_ports, p => p != null && string.Equals(p._key, free, StringComparison.Ordinal));
                if (holder == null) return free;
                int slot = Xbox360Layouts.PadOf(holder.Controller, holder._pad);
                if (slot < 0 || slot == pad) return key;
                free = PadForge.Common.Input.HMaestroVirtualController.IdentityKeyForPad(slot, type,
                    PadForge.Common.Input.SettingsManager.SlotOrders.GetOrderSnapshotFor(type));
            }
            return key;
        }

        /// <summary>Opens the device's socket and accepts the imports on it,
        /// as UsbipServer's accept loop accepts them (UsbipServer.cs
        /// 167-223), each connection on a thread of its own.</summary>
        public void Serve(UsbipServer server)
        {
            File.Delete(SocketPath);
            var listener = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
            try
            {
                listener.Bind(new UnixDomainSocketEndPoint(SocketPath));
                // UsbipServer admits an import only from the host controller
                // (IsHostController, UsbipServer.cs 252-263). The socket
                // admits this program's user, and root, which runs the gadget
                // bridge (box-install/gadget-run).
                File.SetUnixFileMode(SocketPath, UnixFileMode.UserRead | UnixFileMode.UserWrite);
                listener.Listen(4);
            }
            catch
            {
                listener.Dispose();
                throw;
            }
            _listener = listener;
            new Thread(() => AcceptLoop(server, listener)) { IsBackground = true, Name = "BoxUsbipAccept" }.Start();
        }

        public void Plug(IBoxGadget gadget, BoxDeviceInfo info)
        {
            _gadget = gadget;
            Hand(gadget, SocketPath, info);
            // A pick made while this create ran, after the info read the
            // pick, found the device not yet on the port.
            if (gadget is BoxGadget box && Device != null)
                Xbox360Layouts.AfterPlug(_pad, Device.Presentation, info.GamepadAlone, (alone, refused) =>
                {
                    box.Note("port " + Index + " takes the layout picked while its device was made");
                    return box.Relayout(Index, alone, refused);
                });
        }

        /// <summary>Gives the gadget the device, and keeps what it took or
        /// turned away for want of room.</summary>
        private void Hand(IBoxGadget gadget, string socketPath, BoxDeviceInfo info)
        {
            try
            {
                gadget.Plug(Index, socketPath, info);
            }
            catch (HMResourceInUseException)
            {
                if (_pad >= 0) lock (s_portLock) s_refused[_pad] = (_key, info);
                throw;
            }
            lock (s_portLock) _info = info;
        }

        /// <summary>Gives the gadget a device the box serves itself, on the
        /// port <see cref="TakeForBox"/> took for it.</summary>
        internal static void PlugForBox(int index, IBoxGadget gadget, string socketPath, BoxDeviceInfo info)
        {
            PortDevice port;
            lock (s_portLock) port = s_ports[index];
            port.Hand(gadget, socketPath, info);
        }

        /// <summary>The slot a create under <paramref name="key"/> is for, or
        /// -1 for a key that is no slot's
        /// (KeyboardMouseVirtualController.IdentityKeyFor, CableRoom.MidiKey,
        /// HMaestroVirtualController.IdentityKeyForPad).</summary>
        private static int SlotOf(string key)
        {
            const string own = "padforge:pad";
            if (key == null) return -1;
            if (!key.StartsWith(own, StringComparison.Ordinal)) return Xbox360Layouts.PadOf(key);
            int end = key.IndexOf(':', own.Length);
            return end > 0 && int.TryParse(key.AsSpan(own.Length, end - own.Length), System.Globalization.NumberStyles.None,
                System.Globalization.CultureInfo.InvariantCulture, out int slot) ? slot : -1;
        }

        /// <summary>The devices the ports hold, in the order of the ports, each
        /// with the slot and the key it was made for and its controller, null
        /// while it is being made and for a device the box serves itself. An Xbox 360
        /// pad's layout is the one picked for it now.</summary>
        internal static List<(int Pad, string Key, HMController Controller, BoxDeviceInfo Device)> OnPorts()
        {
            List<(string Key, int Pad, HMController Controller, BoxDeviceInfo Info, UsbipEmulatedDevice Device)> held;
            lock (s_portLock)
                held = s_ports.Where(p => p?._info != null).Select(p => (p._key, p._pad, p.Controller, p._info, p.Device)).ToList();
            // Outside the port lock, since a pick asks for the port under its
            // own (Xbox360Layouts.Pick).
            return held.ConvertAll(h => (h.Pad, h.Key, h.Controller, h.Device is { } d && Xbox360Layouts.IsWired(d.Presentation)
                ? h.Info with { GamepadAlone = Xbox360Layouts.GamepadAlone(h.Pad, d.Presentation, h.Controller) } : h.Info));
        }

        /// <summary>Whether the port turned the slot's last create away for
        /// want of room, with the device it asked for, or null when every
        /// port was taken before there was one. A slot that has had another
        /// type since then was not turned away under the one it has
        /// now.</summary>
        internal static bool Refused(int slot, PadForge.Engine.VirtualControllerType type, out BoxDeviceInfo device)
        {
            (string Key, BoxDeviceInfo Device) refused;
            lock (s_portLock)
                if (!s_refused.TryGetValue(slot, out refused)) refused = default;
            device = refused.Device;
            return IsOf(refused.Key, type);
        }

        /// <summary>Whether a create under <paramref name="key"/> was for a slot
        /// of that type. Every slot's key names it.</summary>
        internal static bool IsOf(string key, PadForge.Engine.VirtualControllerType type) =>
            key != null && key.Split(':').Contains(type.ToString());

        /// <summary>Presents the wired Xbox 360 pad of slot <paramref name="pad"/>
        /// again, with its game controller interface alone or with its four
        /// interfaces (Xbox360Layouts.Pick). Returns why the port refuses
        /// the layout, or null: null too when no such pad is on a port, or
        /// when the port is a check's stand-in, and the pick then holds from
        /// the pad's next create. <paramref name="refused"/> is called when
        /// the port refuses the layout later, on the relayout's own
        /// thread (BoxGadget.Relayout).</summary>
        public static string Relayout(int pad, bool gamepadAlone, Action refused = null)
        {
            // The port lock is held until the gadget has the pick, so the
            // port cannot pass to another device between the search and the
            // pick (Take).
            lock (s_portLock)
                foreach (var p in s_ports)
                    if (p != null && p.Device != null && Xbox360Layouts.PadOf(p.Controller, p._pad) == pad)
                        return p._gadget is BoxGadget gadget && Xbox360Layouts.IsWired(p.Device.Presentation)
                            ? gadget.Relayout(p.Index, gamepadAlone, refused) : null;
            return null;
        }

        public void AwaitImport()
        {
            int ms = TimeoutScale.Apply(ImportWaitMs);
            if (!_imported.Wait(ms))
                throw new InvalidOperationException($"The box's USB device port {Index} did not import the device within {ms} ms.");
        }

        private void AcceptLoop(UsbipServer server, Socket listener)
        {
            while (true)
            {
                Socket s;
                try { s = listener.Accept(); }
                catch (Exception)
                {
                    lock (_detachLock) if (_importEnded) return;
                    Thread.Sleep(100);
                    continue;
                }
                new Thread(() => Run(server, s)) { IsBackground = true, Name = "BoxUsbipConn" }.Start();
            }
        }

        /// <summary>One connection, as UsbipServer's accept loop starts it
        /// (UsbipServer.cs 187-201) and UsbipServer.Connection.Run serves it
        /// (UsbipServer.cs 357-438).</summary>
        private void Run(UsbipServer server, Socket s)
        {
            // The connection counts among the server's handshakes from here,
            // and End gives that back. It stays out of the server's own list:
            // a handle's Dispose brings the connections in it to rest and
            // closes them, for Windows' host controller
            // (UsbipServer.Plugout.cs), and this one ends with the port
            // (EndImport).
            Interlocked.Increment(ref BoxServer.Handshakes(server));
            var conn = new UsbipServer.Connection(server, s);
            lock (_detachLock)
            {
                if (_importEnded) { conn.End(); return; }
                _connections.Add(conn);
            }
            try
            {
                Span<byte> op = stackalloc byte[8];
                BoxServer.ReadExactly(conn, op);
                ushort version = (ushort)((op[0] << 8) | op[1]);
                ushort code = (ushort)((op[2] << 8) | op[3]);
                if (version != UsbipProtocol.Version) return;
                if (code == UsbipProtocol.OpReqDevlist)
                {
                    BoxServer.SendDevlist(conn);
                    return;
                }
                if (code != UsbipProtocol.OpReqImport) return;

                Span<byte> busidBuf = stackalloc byte[UsbipProtocol.BusIdSize];
                BoxServer.ReadExactly(conn, busidBuf);
                string busid = UsbipProtocol.ReadFixedUtf8(busidBuf);

                Span<byte> reply = stackalloc byte[8 + UsbipProtocol.UsbipUsbDeviceSize];
                // Run's host-controller check stands at the socket's mode
                // (Serve).
                var device = BoxServer.Find(server, busid);
                if (device == null)
                {
                    UsbipProtocol.WriteOpCommon(reply, UsbipProtocol.OpRepImport, UsbipProtocol.StNodev);
                    BoxServer.Send(conn, reply[..8]);
                    BoxServer.LeaveHandshake(conn);
                    // Run then cancels the host controller's attach attempts
                    // for the bus id (CancelAttempt). The gadget bridge makes
                    // none.
                    return;
                }
                if (!Claim(device, conn))
                {
                    // ST_DEV_BUSY.
                    UsbipProtocol.WriteOpCommon(reply, UsbipProtocol.OpRepImport, 2);
                    BoxServer.Send(conn, reply[..8]);
                    return;
                }
                BoxServer.DeviceOf(conn) = device;
                UsbipServer.BeforeImportReply?.Invoke(busid);

                UsbipProtocol.WriteOpCommon(reply, UsbipProtocol.OpRepImport, UsbipProtocol.StOk);
                BoxServer.WriteDeviceBlock(conn, reply[8..], device);
                BoxServer.Send(conn, reply);
                if (!BoxServer.LeaveHandshake(conn)) return;
                _imported.Set();

                // Run's vhci port lookup (TrackVhciPort) asks Windows' host
                // controller for the port, and the box's port is Index.
                BoxServer.CommandLoop(conn, device);
            }
            catch (Exception e)
            {
                if (e is not (SocketException or ObjectDisposedException)) LoopFailures.Ended(e);
            }
            finally
            {
                conn.End();
                lock (_detachLock) _connections.Remove(conn);
            }
        }

        /// <summary>Claims the device for a new import. When a second device
        /// joins the cable or leaves it, the bridge ends and starts again for
        /// what is left (BoxGadget.Plug), and the new bridge asks for a
        /// device a few milliseconds later, before the reader of the last
        /// connection has let the device go (UsbipServer.Connection.End,
        /// UsbipEmulatedDevice.DetachConnection). A device held by a live
        /// connection is refused after <see cref="ClaimWaitMs"/>, as
        /// HIDMaestro refuses it (UsbipServer.cs 398-406).</summary>
        private bool Claim(UsbipEmulatedDevice device, UsbipServer.Connection conn)
        {
            long until = Environment.TickCount64 + ClaimWaitMs;
            while (!device.TryClaimConnection(conn))
            {
                if (_importEnded || device.IsDisposed || Environment.TickCount64 >= until) return false;
                Thread.Sleep(2);
            }
            return true;
        }

        /// <summary>Starts the check for the controller's teardown. The
        /// teardown disposes the device (HMController.Dispose,
        /// HMContext.OnControllerDisposing, UsbipBackendHandle.Dispose), and
        /// the device's Dispose leaves its connection open
        /// (UsbipEmulatedDevice.StopAndRelease): on Windows the handle's
        /// Dispose plugs the device out first, which ends the connection
        /// (UsbipBackend.cs 1210). Here the port does that, within WatchMs
        /// after the device's teardown, so the order of the two is the
        /// reverse of Windows'. The release frames HMController.Dispose
        /// submits come before both, on both (HMController.cs
        /// 3300-3313).</summary>
        public void Watch()
        {
            var watch = new Timer(_ =>
            {
                if (Device is { IsDisposed: true } && Interlocked.Exchange(ref _watchFired, 1) == 0) Detach();
            });
            lock (_detachLock)
            {
                if (_importEnded) { watch.Dispose(); return; }
                _watch = watch;
            }
            watch.Change(WatchMs, WatchMs);
        }

        private void StopWatch()
        {
            Timer watch;
            lock (_detachLock)
            {
                watch = _watch;
                _watch = null;
            }
            watch?.Dispose();
        }

        /// <summary>The detach: the port's half of a handle's Dispose
        /// (UsbipBackend.cs 1203-1213). The gadget bridge plugs the device out
        /// and its connections end. Called again, it returns.</summary>
        public void EndImport()
        {
            lock (_detachLock)
            {
                if (_importEnded) return;
                _importEnded = true;
                if (_gadget != null)
                {
                    try { _gadget.Unplug(Index); } catch (Exception e) { LoopFailures.Ended(e); }
                }
                foreach (var c in _connections.ToArray()) c.Close();
                try { _listener?.Dispose(); } catch { }
                try { File.Delete(SocketPath); } catch { }
            }
        }

        /// <summary>The import's end, then the port and the context's record
        /// of the controller go back. The watch and the next create
        /// (DetachDisposed) can both call it at once. Each clears the port
        /// before it returns, so the create finds the port and the identity
        /// key free even when the watch came first and is not done
        /// yet.</summary>
        public void Detach()
        {
            StopWatch();
            EndImport();
            lock (s_portLock)
                if (Index < s_ports.Length && ReferenceEquals(s_ports[Index], this)) s_ports[Index] = null;
            lock (_detachLock)
            {
                if (_released) return;
                _released = true;
            }
            // Watch can start its timer between the first StopWatch and
            // EndImport. EndImport closes Watch to new timers, so this stop
            // is the last one needed.
            StopWatch();
            if (Controller == null) return;
            BoxModel.HostSound.Remove(Controller);
            _owner.Forget(_slot, Controller);
        }

        /// <summary>The ports whose devices were disposed, detached now, so
        /// a create after a teardown finds the port free, as it finds the
        /// host controller's port once the teardown has returned. PadForge
        /// starts no create while a teardown runs, and runs its creates one
        /// at a time (InputManager.Step5.VirtualDevices.cs 1916-1965), so a
        /// device found disposed here has finished its teardown, and its
        /// sections are gone before the port's next device maps
        /// them.</summary>
        private static void DetachDisposed()
        {
            PortDevice[] held;
            lock (s_portLock) held = s_ports.Where(p => p is { Device.IsDisposed: true }).ToArray();
            foreach (var p in held) p.Detach();
        }

        /// <summary>Takes a free port for a device the box serves itself, a
        /// MIDI function (BoxMidiEndpoint), and returns its index. The port's
        /// entry holds no HIDMaestro device, so the scans for disposed and
        /// owned devices pass it by. With every port full it throws as
        /// <see cref="Take"/> does.</summary>
        internal static int TakeForBox(int ports, string key)
        {
            int pad = SlotOf(key);
            DetachDisposed();
            lock (s_portLock)
            {
                s_refused.Remove(pad);
                if (s_ports.Length < ports) Array.Resize(ref s_ports, ports);
                int used = 0;
                for (int i = 0; i < ports; i++)
                {
                    if (s_ports[i] != null) { used++; continue; }
                    s_ports[i] = new PortDevice(null, -1, i, string.IsNullOrWhiteSpace(key) ? null : key.Trim(), pad);
                    return i;
                }
                if (pad >= 0) s_refused[pad] = (key, null);
                throw new HMResourceInUseException(
                    $"Every one of the box's {ports} USB device ports holds a device ({used} attached). Dispose a controller first.",
                    "a USB device port of the box", null);
            }
        }

        /// <summary>Gives back a port <see cref="TakeForBox"/> took.</summary>
        internal static void ReleaseForBox(int index)
        {
            lock (s_portLock)
                if (index >= 0 && index < s_ports.Length && s_ports[index] is { Device: null }) s_ports[index] = null;
        }

        public static void DetachOwnedBy(HMContext owner)
        {
            PortDevice[] held;
            lock (s_portLock) held = s_ports.Where(p => p != null && ReferenceEquals(p._owner, owner)).ToArray();
            foreach (var p in held) p.Detach();
        }
    }
}

namespace BoxModel
{
    /// <summary>The box's USB device ports, as the program that runs the
    /// box drives them: the gadget bridge on the board's USB controller, or
    /// a stand-in in a check.</summary>
    public interface IBoxGadget
    {
        /// <summary>How many devices the box presents at once.</summary>
        int Ports { get; }

        /// <summary>Plugs the port in: starts the bridge that imports the
        /// device served on <paramref name="socketPath"/>, its bus id
        /// <see cref="BoxDeviceInfo.BusId"/>. Returns once the bridge is
        /// starting. The create waits for the import.</summary>
        void Plug(int port, string socketPath, BoxDeviceInfo device);

        /// <summary>Plugs the port out: the bridge ends. Returns once it
        /// has.</summary>
        void Unplug(int port);
    }

    /// <summary>What a port presents: the profile PadForge asked for, the
    /// form presented for it on USB (null when it is the profile itself),
    /// HIDMaestro's presentation kind, the IDs, the speed, the bus id, the
    /// configuration descriptor, whether an Xbox 360 pad presents its
    /// game controller interface alone (Xbox360Layouts), and whether the
    /// device leaves the port for a controller that cannot share it, as the
    /// box's own keyboard and mouse do (BoxInput).</summary>
    public sealed record BoxDeviceInfo(string ProfileId, string FormId, string Kind, ushort VendorId, ushort ProductId,
        bool HighSpeed, string BusId, byte[] Configuration = null, bool GamepadAlone = false, bool Yields = false);

    /// <summary>The box's port setup and its rules for what it
    /// presents.</summary>
    public static class BoxPorts
    {
        private static IBoxGadget s_gadget;

        internal const string NoPortMessage = "The box's USB device port is not set up.";

        /// <summary>The ports. Set before the engine starts. Null leaves the
        /// box with no port, and every create fails as a create fails on a
        /// machine with no host controller.</summary>
        public static IBoxGadget Gadget
        {
            get => Volatile.Read(ref s_gadget);
            set => Volatile.Write(ref s_gadget, value);
        }

        /// <summary>Where the import sockets go.</summary>
        public static string SocketDirectory { get; set; } = "/tmp";

        /// <summary>The box's rule, checked before anything is taken: a
        /// keyboard or a mouse only as a Keyboard + Mouse slot's half. A
        /// half presents the model picked for it, or the box's
        /// default model while none is picked (KbmDefaults.cs), and PadForge
        /// makes it under the slot's key
        /// (KeyboardMouseVirtualController.IdentityKeyFor). A keyboard menu's
        /// own keyboard is made under its menu's key
        /// (InputManager.OnScreenKeyboard.Output.cs), and stays
        /// refused.</summary>
        internal static void ThrowIfBoxRefuses(HIDMaestro.HMProfile profile, HIDMaestro.HMProfile presented,
            string identityKey = null)
        {
            if (!IsKeyboardMouseHalf(identityKey)
                && (string.Equals(profile.Type, "keyboard", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(profile.Type, "mouse", StringComparison.OrdinalIgnoreCase)))
                throw new HIDMaestro.HMBackendNotSupportedException(profile.Id, HIDMaestro.HMBackend.Usbip,
                    "the box presents a keyboard or mouse only for a Keyboard + Mouse controller.");
        }

        /// <summary>Whether <paramref name="identityKey"/> is a Keyboard +
        /// Mouse slot's half, "padforge:padN:KeyboardMouse:keyboard" or
        /// ":mouse" (KeyboardMouseVirtualController.IdentityKeyFor).</summary>
        internal static bool IsKeyboardMouseHalf(string identityKey)
        {
            if (string.IsNullOrEmpty(identityKey) || !identityKey.StartsWith("padforge:pad", StringComparison.Ordinal)) return false;
            int digits = "padforge:pad".Length, i = digits;
            while (i < identityKey.Length && char.IsAsciiDigit(identityKey[i])) i++;
            if (i == digits) return false;
            string rest = identityKey[i..];
            return rest == ":KeyboardMouse:keyboard" || rest == ":KeyboardMouse:mouse";
        }

        /// <summary>The key the device's identity derives from: PadForge's
        /// key, or the index's default key when there is none
        /// (DeviceIdentity.DefaultKey), under the board's name. HIDMaestro's
        /// identity is a pure function of its key (DeviceIdentity.cs 21-24),
        /// and the computer the box plugs into runs PadForge too, whose
        /// controller at the same slot takes the same key. So the box's
        /// device takes a serial of its own, as a second real unit
        /// has.</summary>
        internal static string QualifiedKey(string identityKey, int index) =>
            "board:" + Environment.MachineName + "|"
            + (string.IsNullOrWhiteSpace(identityKey) ? DeviceIdentity.DefaultKey(index) : identityKey.Trim());
    }
}
