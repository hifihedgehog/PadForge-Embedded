// The Windows registry, at the box's edge. On Linux .NET's registry types are
// stubs: Registry.LocalMachine and the other base keys are null and every
// method throws PlatformNotSupportedException, so each PadForge caller failed
// its own way (PollLoad.ReadCyclesPerSecond with a null reference that killed
// the process through the rate pick). The box has no registry, so it answers as
// an empty one: every key PadForge looks for is absent, as on a PC where the
// program or driver it looks for was never installed. The one exception is the
// processor's rated speed, which Windows writes under HARDWARE\DESCRIPTION
// from the machine itself at each start, and which the box reads from Linux
// (SeedHardware). The writes in the box's code all belong to Windows driver
// installation (Ds3DriverInstaller, DriverInstaller), and PadForge keeps none
// of its settings in the registry, so a write lasts as long as the process.
// Names compare without case, values take the kinds .NET gives them, a key
// opened read-only refuses writes, and a closed key refuses everything, as
// .NET's RegistryKey does. Only the members the box's code calls are declared.
// The enums stay .NET's own.
using System.Collections.Generic;
using System.Linq;
using Microsoft.Win32.SafeHandles;

namespace Microsoft.Win32
{
    public static class Registry
    {
        public static readonly RegistryKey CurrentUser = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Default);
        public static readonly RegistryKey LocalMachine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Default);
        public static readonly RegistryKey ClassesRoot = RegistryKey.OpenBaseKey(RegistryHive.ClassesRoot, RegistryView.Default);
        public static readonly RegistryKey Users = RegistryKey.OpenBaseKey(RegistryHive.Users, RegistryView.Default);
        public static readonly RegistryKey CurrentConfig = RegistryKey.OpenBaseKey(RegistryHive.CurrentConfig, RegistryView.Default);

        /// <summary>Registry.GetValue: null when the key is absent, the default
        /// when the value is.</summary>
        public static object GetValue(string keyName, string valueName, object defaultValue)
        {
            using var key = RegistryKey.OpenPath(keyName, writable: false, create: false);
            return key?.GetValue(valueName, defaultValue);
        }

        public static void SetValue(string keyName, string valueName, object value) =>
            SetValue(keyName, valueName, value, RegistryValueKind.Unknown);

        public static void SetValue(string keyName, string valueName, object value, RegistryValueKind valueKind)
        {
            using var key = RegistryKey.OpenPath(keyName, writable: true, create: true);
            key.SetValue(valueName, value, valueKind);
        }
    }

    public sealed class RegistryKey : IDisposable
    {
        private sealed class Node
        {
            public readonly Dictionary<string, Node> Keys = new(StringComparer.OrdinalIgnoreCase);
            public readonly Dictionary<string, (object Value, RegistryValueKind Kind)> Values = new(StringComparer.OrdinalIgnoreCase);
            public Node Parent;
            public bool Deleted;
        }

        private static readonly object s_lock = new();
        private static readonly Dictionary<RegistryHive, Node> s_hives = new();

        private readonly Node _node;
        private readonly bool _writable;
        private bool _closed;

        private RegistryKey(Node node, string name, bool writable, RegistryView view)
        {
            _node = node;
            Name = name;
            _writable = writable;
            View = view;
        }

        public string Name { get; }

        public RegistryView View { get; }

        public static RegistryKey OpenBaseKey(RegistryHive hKey, RegistryView view)
        {
            string name = hKey switch
            {
                RegistryHive.ClassesRoot => "HKEY_CLASSES_ROOT",
                RegistryHive.CurrentUser => "HKEY_CURRENT_USER",
                RegistryHive.LocalMachine => "HKEY_LOCAL_MACHINE",
                RegistryHive.Users => "HKEY_USERS",
                RegistryHive.PerformanceData => "HKEY_PERFORMANCE_DATA",
                RegistryHive.CurrentConfig => "HKEY_CURRENT_CONFIG",
                _ => throw new ArgumentException("The specified RegistryHive value is invalid.", nameof(hKey)),
            };
            lock (s_lock)
            {
                if (!s_hives.TryGetValue(hKey, out var root))
                {
                    s_hives[hKey] = root = new Node();
                    if (hKey == RegistryHive.LocalMachine) SeedHardware(root);
                }
                return new RegistryKey(root, name, writable: true, view);
            }
        }

        /// <summary>The value the box fills in, as Windows fills in
        /// HARDWARE\DESCRIPTION from the machine at each start: the
        /// processor's rated speed, ~MHz under CentralProcessor\0, a DWORD
        /// that PadForge's heartbeat and polling rate pick read as an int
        /// (InputManager.PollLoad.cs 204-210). It is cpufreq's highest
        /// frequency for processor 0 (cpuinfo_max_freq, in kHz) divided by
        /// 1000, the number the box's QueryThreadCycleTime counts its cycles
        /// at (winshim.c, rated_mhz), so a thread's cycles over this speed
        /// are its processor time. It is in place before PadForge's first
        /// read, which keeps its answer for the process
        /// (InputManager.PollLoad.cs 200-202). A board that gives no speed
        /// leaves it out, and the pick stands down as on a PC whose
        /// registry lacks it (InputManager.RatePick.cs 92).</summary>
        private static void SeedHardware(Node root)
        {
            long khz = 0;
            try
            {
                string text = System.IO.File.ReadAllText("/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq").Trim();
                if (!long.TryParse(text, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out khz))
                    khz = 0;
            }
            catch (Exception ex) when (ex is System.IO.IOException or UnauthorizedAccessException) { }
            long mhz = khz / 1000;
            if (mhz <= 0 || mhz > int.MaxValue) return;
            var node = root;
            foreach (string part in new[] { "HARDWARE", "DESCRIPTION", "System", "CentralProcessor", "0" })
                node = node.Keys[part] = new Node { Parent = node };
            node.Values["~MHz"] = ((int)mhz, RegistryValueKind.DWord);
        }

        /// <summary>Handles come from Windows' registry calls, which the box
        /// does not answer.</summary>
        public static RegistryKey FromHandle(SafeRegistryHandle handle) =>
            throw new NotSupportedException("The box has no Windows registry handles.");

        public static RegistryKey FromHandle(SafeRegistryHandle handle, RegistryView view) => FromHandle(handle);

        /// <summary>A key by its full name, HKEY_... first.</summary>
        internal static RegistryKey OpenPath(string keyName, bool writable, bool create)
        {
            ArgumentNullException.ThrowIfNull(keyName);
            int cut = keyName.IndexOf('\\');
            string hive = cut < 0 ? keyName : keyName.Substring(0, cut);
            string rest = cut < 0 ? string.Empty : keyName.Substring(cut + 1);
            RegistryKey root = hive.ToUpperInvariant() switch
            {
                "HKEY_CURRENT_USER" => Registry.CurrentUser,
                "HKEY_LOCAL_MACHINE" => Registry.LocalMachine,
                "HKEY_CLASSES_ROOT" => Registry.ClassesRoot,
                "HKEY_USERS" => Registry.Users,
                "HKEY_CURRENT_CONFIG" => Registry.CurrentConfig,
                _ => throw new ArgumentException("Registry key name must start with a valid base key name.", nameof(keyName)),
            };
            if (rest.Length == 0) return new RegistryKey(root._node, root.Name, writable, root.View);
            return create ? root.CreateSubKey(rest, writable) : root.OpenSubKey(rest, writable);
        }

        public RegistryKey OpenSubKey(string name) => OpenSubKey(name, false);

        public RegistryKey OpenSubKey(string name, bool writable)
        {
            ArgumentNullException.ThrowIfNull(name);
            lock (s_lock)
            {
                var node = Live();
                foreach (string part in Parts(name))
                    if (!node.Keys.TryGetValue(part, out node)) return null;
                return new RegistryKey(node, Join(name), writable, View);
            }
        }

        public RegistryKey OpenSubKey(string name, RegistryKeyPermissionCheck permissionCheck) =>
            OpenSubKey(name, permissionCheck == RegistryKeyPermissionCheck.ReadWriteSubTree);

        public RegistryKey OpenSubKey(string name, RegistryKeyPermissionCheck permissionCheck,
            System.Security.AccessControl.RegistryRights rights) =>
            OpenSubKey(name, permissionCheck == RegistryKeyPermissionCheck.ReadWriteSubTree);

        /// <summary>A key here has no Windows handle. The registry change
        /// watchers pass it to RegNotifyChangeKeyValue inside their own
        /// try/catch (VendorStateNotice.cs 204, WindowsLightingState.cs 368,
        /// UninstallRegistry.cs 139, PsmAutoDisableWatch.cs 181), which then
        /// leaves the watch unarmed.</summary>
        public SafeRegistryHandle Handle => throw new NotSupportedException("The box's registry keys have no Windows handle.");

        /// <summary>A key here carries no Windows access control. The DS3
        /// driver installer's caller catches the refusal
        /// (Ds3DriverInstaller.cs 2322-2340).</summary>
        public System.Security.AccessControl.RegistrySecurity GetAccessControl() =>
            throw new NotSupportedException("The box's registry keys carry no Windows access control.");

        public void SetAccessControl(System.Security.AccessControl.RegistrySecurity registrySecurity) =>
            throw new NotSupportedException("The box's registry keys carry no Windows access control.");

        public RegistryKey CreateSubKey(string subkey) => CreateSubKey(subkey, _writable);

        public RegistryKey CreateSubKey(string subkey, bool writable)
        {
            ArgumentNullException.ThrowIfNull(subkey);
            lock (s_lock)
            {
                var node = Live();
                foreach (string part in Parts(subkey))
                {
                    if (!node.Keys.TryGetValue(part, out var next))
                    {
                        Writable();
                        node.Keys[part] = next = new Node { Parent = node };
                    }
                    node = next;
                }
                return new RegistryKey(node, Join(subkey), writable, View);
            }
        }

        /// <summary>A key kept until the next start of Windows or for good is
        /// one and the same here: every key lies in memory and is gone when
        /// the program ends.</summary>
        public RegistryKey CreateSubKey(string subkey, bool writable, RegistryOptions options) => CreateSubKey(subkey, writable);

        public int SubKeyCount
        {
            get { lock (s_lock) return Live().Keys.Count; }
        }

        public int ValueCount
        {
            get { lock (s_lock) return Live().Values.Count; }
        }

        public void DeleteSubKey(string subkey) => DeleteSubKey(subkey, true);

        /// <summary>RegistryKey.DeleteSubKey: a key that holds others stays,
        /// with an InvalidOperationException.</summary>
        public void DeleteSubKey(string subkey, bool throwOnMissingSubKey)
        {
            ArgumentNullException.ThrowIfNull(subkey);
            lock (s_lock)
            {
                Writable();
                var parts = Parts(subkey);
                var node = Live();
                for (int i = 0; i < parts.Length - 1 && node != null; i++)
                    node = node.Keys.TryGetValue(parts[i], out var next) ? next : null;
                if (node == null || parts.Length == 0 || !node.Keys.TryGetValue(parts[^1], out var gone))
                {
                    if (throwOnMissingSubKey)
                        throw new ArgumentException("Cannot delete a subkey tree because the subkey does not exist.");
                    return;
                }
                if (gone.Keys.Count > 0)
                    throw new InvalidOperationException("Registry key has subkeys and recursive removes are not supported by this method.");
                node.Keys.Remove(parts[^1]);
                MarkDeleted(gone);
            }
        }

        public void DeleteSubKeyTree(string subkey) => DeleteSubKeyTree(subkey, true);

        public void DeleteSubKeyTree(string subkey, bool throwOnMissingSubKey)
        {
            ArgumentNullException.ThrowIfNull(subkey);
            lock (s_lock)
            {
                Writable();
                var parts = Parts(subkey);
                var node = Live();
                for (int i = 0; i < parts.Length - 1 && node != null; i++)
                    node = node.Keys.TryGetValue(parts[i], out var next) ? next : null;
                if (node != null && parts.Length > 0 && node.Keys.Remove(parts[^1], out var gone))
                {
                    MarkDeleted(gone);
                    return;
                }
                if (throwOnMissingSubKey)
                    throw new ArgumentException("Cannot delete a subkey tree because the subkey does not exist.");
            }
        }

        public void DeleteValue(string name) => DeleteValue(name, true);

        public void DeleteValue(string name, bool throwOnMissingValue)
        {
            lock (s_lock)
            {
                Writable();
                if (!Live().Values.Remove(name ?? string.Empty) && throwOnMissingValue)
                    throw new ArgumentException("No value exists with that name.");
            }
        }

        public object GetValue(string name) => GetValue(name, null);

        public object GetValue(string name, object defaultValue) => GetValue(name, defaultValue, RegistryValueOptions.None);

        public object GetValue(string name, object defaultValue, RegistryValueOptions options)
        {
            lock (s_lock)
            {
                if (!Live().Values.TryGetValue(name ?? string.Empty, out var entry)) return defaultValue;
                if (entry.Kind == RegistryValueKind.ExpandString && (options & RegistryValueOptions.DoNotExpandEnvironmentNames) == 0)
                    return Environment.ExpandEnvironmentVariables((string)entry.Value);
                return entry.Value is Array array ? array.Clone() : entry.Value;
            }
        }

        public RegistryValueKind GetValueKind(string name)
        {
            lock (s_lock)
            {
                if (!Live().Values.TryGetValue(name ?? string.Empty, out var entry))
                    throw new System.IO.IOException("The specified registry key value does not exist.");
                return entry.Kind;
            }
        }

        public string[] GetSubKeyNames()
        {
            lock (s_lock) return Live().Keys.Keys.ToArray();
        }

        public string[] GetValueNames()
        {
            lock (s_lock) return Live().Values.Keys.ToArray();
        }

        public void SetValue(string name, object value) => SetValue(name, value, RegistryValueKind.Unknown);

        /// <summary>RegistryKey.SetValue's kinds: with none given, an int is a
        /// DWORD, a string array a multi-string, a byte array binary, and any
        /// other value its text.</summary>
        public void SetValue(string name, object value, RegistryValueKind valueKind)
        {
            ArgumentNullException.ThrowIfNull(value);
            if (valueKind == RegistryValueKind.Unknown)
            {
                valueKind = value switch
                {
                    int => RegistryValueKind.DWord,
                    byte[] => RegistryValueKind.Binary,
                    string[] => RegistryValueKind.MultiString,
                    Array => throw new ArgumentException("RegistryKey.SetValue does not support arrays of this type."),
                    _ => RegistryValueKind.String,
                };
                if (valueKind == RegistryValueKind.String) value = value.ToString();
            }
            lock (s_lock)
            {
                Writable();
                Live().Values[name ?? string.Empty] = (value is Array array ? array.Clone() : value, valueKind);
            }
        }

        public void Flush()
        {
            lock (s_lock) Live();
        }

        public void Close() => Dispose();

        public void Dispose() => _closed = true;

        public override string ToString() => Name;

        private Node Live()
        {
            if (_closed) throw new ObjectDisposedException(Name, "Cannot access a closed registry key.");
            if (_node.Deleted) throw new InvalidOperationException("Illegal operation attempted on a registry key that has been marked for deletion.");
            return _node;
        }

        private void Writable()
        {
            if (!_writable) throw new UnauthorizedAccessException("Cannot write to the registry key.");
        }

        private static void MarkDeleted(Node node)
        {
            node.Deleted = true;
            foreach (var child in node.Keys.Values) MarkDeleted(child);
        }

        private static string[] Parts(string path) =>
            path.Split('\\', StringSplitOptions.RemoveEmptyEntries);

        private string Join(string path) => Name + "\\" + string.Join('\\', Parts(path));
    }
}
