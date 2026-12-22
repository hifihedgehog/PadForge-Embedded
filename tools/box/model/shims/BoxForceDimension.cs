// Force Dimension's library on the box, which opens a Novint Falcon (#521).
// PadForge loads the user's own dhd64.dll and ships none, since its license
// grants no right to pass it on (ForceDimensionCatalog.cs). The box does the
// same with libdhd.so, which Force Dimension's SDK for Linux on aarch64
// holds: the user chooses the SDK on the Settings page (PageRoot.Falcon.cs).
// dhdc.h declares the same calls on both systems, __stdcall on Windows and
// the compiler's own elsewhere (SDK 3.17.7, include/dhdc.h 25-29).
//
// model/lines.json puts Candidates and Load into PadForge's
// ForceDimensionLibrary, in place of its look for dhd64.dll, and PluggedIn in
// place of the look at each Falcon's Windows driver. The 17 calls, the sweep,
// the haptic thread and the forces are PadForge's.
//
// A Falcon needs no driver here. The kernel's ftdi_sio takes 307 of FTDI's
// product IDs and not the Falcon's CB48 (modinfo, 6.18.65+rpt-rpi-v8), and
// 70-padforge-embedded.rules gives the box's group the device's node.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using PadForge.Common.Input.KeyboardScreens;

namespace PadForge.Common.Input.Falcon
{
    internal static class BoxForceDimension
    {
        const string UsbDevices = "/sys/bus/usb/devices";

        /// <summary>How the library's file name starts in Force Dimension's
        /// SDK for Linux, where a version follows it.</summary>
        internal const string FileNameStart = "libdhd.so";

        /// <summary>The folders the system's loader looks in, where a copy
        /// installed for every program is, as dhd64.dll is in
        /// System32.</summary>
        static readonly string[] s_systemFolders = { "/usr/local/lib", "/usr/lib/aarch64-linux-gnu", "/usr/lib" };

        /// <summary>Where the box keeps a copy of each library the user chose
        /// (PageRoot.Falcon.cs).</summary>
        internal static string KeptFolder => Path.Combine(AppContext.BaseDirectory, "force-dimension");

        /// <summary>Every copy that exists, in load order: the one the user
        /// chose, then those chosen before it, then any the system holds, the
        /// newest name first in each folder
        /// (ForceDimensionCatalog.Candidates, 33-60). PadForge keeps the
        /// library it runs when a later choice does not load
        /// (FalconRuntime.cs 138-171), so the box finds that one again when it
        /// starts anew. An earlier choice that is no library for this
        /// processor is left out.</summary>
        internal static List<string> Candidates(string picked)
        {
            var list = new List<string>();
            if (!string.IsNullOrWhiteSpace(picked) && File.Exists(picked)) list.Add(picked);
            string kept = KeptFolder;
            foreach (string folder in s_systemFolders.Prepend(kept))
            {
                try
                {
                    if (!Directory.Exists(folder)) continue;
                    var found = new List<string>(Directory.EnumerateFiles(folder, FileNameStart + "*"));
                    if (folder == kept) found.RemoveAll(f => f == picked || KindOf(f).Length != 0);
                    found.Sort((a, b) => string.CompareOrdinal(b, a));
                    list.AddRange(found);
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
            return list;
        }

        /// <summary>Loads a copy. Empty with its module, or why it did not
        /// load, in FalconRuntime's words: "platform" for a library of
        /// another kind of computer, "exports" for a file that is no library,
        /// and "load" when the system's loader refused it.</summary>
        internal static string Load(string path, out IntPtr module)
        {
            module = IntPtr.Zero;
            string kind = KindOf(path);
            if (kind.Length != 0) return kind;
            // The library reaches the Falcon through libusb, which a program
            // links beside it (CHAI3D, Makefile.project.common.lin 46). With
            // libusb open to every library, a copy that does not name libusb
            // itself finds its calls.
            // Every call is looked up now (RTLD_NOW): one found missing at
            // its first use would end the program.
            // The loader's reason is read once before, which clears it and
            // readies the read after the load.
            dlerror();
            dlopen("libusb-1.0.so.0", RTLD_NOW | RTLD_GLOBAL);
            dlerror();
            if (dlopen(path, RTLD_NOW) == IntPtr.Zero)
            {
                Say(path + " did not load: " + (Marshal.PtrToStringUTF8(dlerror()) ?? "the loader gave no reason"));
                return "load";
            }
            return NativeLibrary.TryLoad(path, out module) ? string.Empty : "load";
        }

        /// <summary>Empty for a shared library of this processor's kind,
        /// "platform" for a library of another kind of computer, a Windows
        /// one among them, and "exports" for any other file. An ELF file
        /// gives its class, byte order, type and machine in its first 20
        /// bytes (linux/elf.h, Elf64_Ehdr).</summary>
        internal static string KindOf(string path)
        {
            var head = new byte[20];
            int got;
            try
            {
                using var file = File.OpenRead(path);
                got = file.ReadAtLeast(head, head.Length, throwOnEndOfStream: false);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return "load"; }
            if (got >= 2 && head[0] == 'M' && head[1] == 'Z') return "platform";
            if (got < head.Length || head[0] != 0x7F || head[1] != 'E' || head[2] != 'L' || head[3] != 'F') return "exports";
            const int SharedObject = 3, Aarch64 = 183;
            bool little64 = head[4] == 2 && head[5] == 1;
            int type = head[16] | head[17] << 8, machine = head[18] | head[19] << 8;
            if (!little64 || machine != Aarch64) return "platform";
            return type == SharedObject ? string.Empty : "exports";
        }

        /// <summary>How many Falcons are plugged in, by the USB IDs the
        /// kernel lists for each device.</summary>
        internal static int PluggedIn()
        {
            int count = 0;
            try
            {
                if (!Directory.Exists(UsbDevices)) return 0;
                foreach (string device in Directory.EnumerateFileSystemEntries(UsbDevices))
                    if (BoxG19.Hex(device + "/idVendor") == FalconDevice.FalconVendorId
                        && BoxG19.Hex(device + "/idProduct") == FalconDevice.FalconProductId) count++;
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            return count;
        }

        /// <summary>The last failure written to the log, which gets a line
        /// when it changes: a failed load is tried again every 30 s.</summary>
        static string s_said;

        static void Say(string why)
        {
            if (why == s_said) return;
            s_said = why;
            PadForge.Engine.SdlDiagLog.WriteLine("Falcon: " + why);
        }

        // dlfcn.h's declarations and values.
        const int RTLD_NOW = 2, RTLD_GLOBAL = 0x100;
        [DllImport("libc")] static extern IntPtr dlopen([MarshalAs(UnmanagedType.LPUTF8Str)] string file, int mode);
        [DllImport("libc")] static extern IntPtr dlerror();
    }
}
