extern alias padforge;

// CoreCheck --presets SDL_LIBRARY [FILE...]: the connected HID devices as
// Controller Presets reads them (model/shims/BoundaryHidExtract.cs), in a
// process readied as the box readies its own (BoxCore.Prepare). It lists them,
// makes a preset of each as the dialog's Import does
// (ManageProfilesDialog.xaml.cs 358-359) and stores none. For each it prints
// the ids, the usage, the names, the bus, and whether the preset's ids are the
// kernel's own, whether its descriptor is the kernel's own byte for byte, what
// HIDMaestro says of it and which picker offers it. A preset HIDMaestro
// refuses or no picker offers counts as wrong, and with no device there is
// nothing to check, which fails. A device with several top-level
// collections has a line for each, whose descriptor is a part of the kernel's.
// Each FILE is a raw report descriptor, whose top-level collections it prints
// as their page, usage and bytes. It opens no device but a force feedback one,
// which Extract asks how many effects it holds, and prints the preset's number.
using System.Text.Json.Nodes;
using PadForge.Common.Input;
using PadForge.Services;
using Extractor = padforge::HIDMaestro.HMDeviceExtractor;

static class PresetCheck
{
    internal static int Run(string[] args)
    {
        if (args.Length < 2)
        {
            Console.WriteLine("usage: CoreCheck --presets SDL_LIBRARY [FILE...]");
            return 2;
        }
        string sdl = Path.GetFullPath(args[1]);
        string winshim = Path.Combine(Path.GetDirectoryName(sdl), "libwinshim.so");
        BoxModel.BoxCore.Prepare(sdl, File.Exists(winshim) ? winshim : null, Console.WriteLine);
        for (int i = 2; i < args.Length; i++)
        {
            var parts = Extractor.Collections(File.ReadAllBytes(args[i]));
            Console.WriteLine("FILE " + args[i] + " collections " + parts.Count);
            foreach (var p in parts)
                Console.WriteLine("PART " + p.Page.ToString("x4") + ":" + p.Usage.ToString("x4") + " " + Convert.ToHexString(p.Bytes).ToLowerInvariant());
        }
        if (args.Length > 2) return 0;

        int wrong = 0;
        var devices = Extractor.ListDevices();
        Console.WriteLine("HID devices " + devices.Count);
        if (devices.Count == 0)
        {
            Console.WriteLine("RESULT no HID device to check");
            return 1;
        }
        foreach (var d in devices)
        {
            string node = d.DevicePath.Split('&')[0];
            string folder = "/sys/class/hidraw/" + Path.GetFileName(node) + "/device/";
            string line = d.DevicePath + " " + d.VendorId.ToString("X4") + ":" + d.ProductId.ToString("X4")
                + " usage " + d.TopLevelUsagePage.ToString("x4") + ":" + d.TopLevelUsage.ToString("x4")
                + " product \"" + d.ProductString + "\" maker \"" + d.ManufacturerString + "\"";
            try
            {
                byte[] real = Extractor.Descriptor(folder + "report_descriptor");
                // HID_ID=bus:vendor:product, in hex (drivers/hid/hid-core.c).
                var ids = File.ReadAllLines(folder + "uevent").First(l => l.StartsWith("HID_ID=", StringComparison.Ordinal)).Substring(7).Split(':');
                var prepared = SettingsService.PrepareUserProfile(Extractor.ToJson(Extractor.Extract(d)));
                var root = JsonNode.Parse(prepared.Json).AsObject();
                bool idsHold = Hex(root["vid"]) == Convert.ToInt32(ids[1], 16) && Hex(root["pid"]) == Convert.ToInt32(ids[2], 16);
                byte[] made = Convert.FromHexString(root["descriptor"].GetValue<string>());
                bool whole = made.AsSpan().SequenceEqual(real);
                HMaestroProfileCatalog.UserProfilesProvider = () => new[] { prepared.Json };
                HMaestroProfileCatalog.Reload();
                string offered = HMaestroProfileCatalog.ExtendedProfiles.Any(p => p.Id == prepared.Id) ? "Extended"
                    : HMaestroProfileCatalog.KeyboardProfiles.Any(p => p.Id == prepared.Id) ? "keyboards"
                    : HMaestroProfileCatalog.MouseProfiles.Any(p => p.Id == prepared.Id) ? "mice" : "no picker";
                string pool = root["featureStubs"]?["reports"]?[0]?["data"]?.GetValue<string>();
                if (!idsHold || prepared.Problem != null || offered == "no picker") wrong++;
                Console.WriteLine("HID " + line + " bus " + root["connection"] + " | id " + prepared.Id + " type " + root["type"]
                    + " ids " + (idsHold ? "the kernel's" : "DIFFER") + " descriptor " + made.Length + " of " + real.Length
                    + (whole ? " bytes, the kernel's own" : " bytes, a part") + " | " + (prepared.Problem ?? "HIDMaestro takes it") + ", offered in " + offered
                    + (pool == null ? "" : ", holds " + Convert.ToInt32(pool.Substring(6, 2), 16) + " effects"));
            }
            catch (Exception e)
            {
                wrong++;
                Console.WriteLine("HID " + line + " | " + e.GetType().Name + ": " + e.Message);
            }
        }
        Console.WriteLine("RESULT " + (wrong == 0 ? "each preset's ids are the kernel's, and a picker offers it" : wrong + " devices went wrong"));
        return wrong == 0 ? 0 : 1;
    }

    static int Hex(JsonNode value) => Convert.ToInt32(value.GetValue<string>(), 16);
}
