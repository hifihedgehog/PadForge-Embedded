using HIDMaestro;
using HIDMaestro.Internal;

namespace BoxBridge;

/// <summary>The identities the box offers, and the pictures it draws for
/// them. An identity is every catalog profile HIDMaestro serves on its USB/IP
/// backend (HMProfile.SupportsBackend). Which drawing a profile wears is
/// PadForge's rule (HMaestroProfileCatalog.ResolveAssetFolders and
/// InputService.WebLayoutFor), with no slot type here: a profile with no art
/// of its own gets none, and the page draws a plain schematic for it.
///
/// The 3D view has six of PadForge's models, those under CGTrader's Royalty
/// Free license.</summary>
static class Catalog
{
    /// <summary>A catalog entry. Connection is the profile's own: usb,
    /// bluetooth or wireless-adapter. Cable is the entry presented on the
    /// USB cable in its place, or null when the entry goes on the cable
    /// itself (CableModel).</summary>
    public sealed record Entry(string Id, string Name, string Vendor, string Kind, ushort Vid, ushort Pid,
        string? Layout2D, string? Model3D, ControllerProfile Profile, HMProfile Hm, string Connection,
        string? Cable = null);

    static readonly Lazy<IReadOnlyList<Entry>> s_all = new(Load);

    public static IReadOnlyList<Entry> All => s_all.Value;

    public static Entry? Find(string? id) =>
        id == null ? null : All.FirstOrDefault(e => string.Equals(e.Id, id, StringComparison.Ordinal));

    static IReadOnlyList<Entry> Load()
    {
        var list = new List<Entry>();
        foreach (var p in ProfileDatabase.LoadEmbedded().All)
        {
            var hm = new HMProfile(p);
            if (!hm.SupportsBackend(HMBackend.Usbip)) continue;
            var (folder2D, folder3D, dedicated) = AssetFolders(p.Id);
            string kind = p.Layout?.Kind switch
            {
                null or HMLayoutKind.Unspecified => "unspecified",
                var k => k.ToString()!.ToLowerInvariant(),
            };
            string connection = string.IsNullOrEmpty(p.Connection) ? "usb" : p.Connection.ToLowerInvariant();
            list.Add(new Entry(p.Id, p.Name, p.Vendor, kind, p.VendorId, p.ProductId,
                dedicated ? LayoutKey(folder2D) : null,
                dedicated ? ModelKey(folder3D) : null, p, hm, connection));
        }
        list.Sort((a, b) => string.Compare(a.Vendor + "\u0001" + a.Name, b.Vendor + "\u0001" + b.Name, StringComparison.OrdinalIgnoreCase));
        var byId = list.ToDictionary(e => e.Id, StringComparer.Ordinal);
        for (int i = 0; i < list.Count; i++)
            if (CableModel(list[i], byId) is { } cable) list[i] = list[i] with { Cable = cable };
        return list;
    }

    /// <summary>The entry a Bluetooth model is presented as on the USB
    /// cable: the same controller's USB model, which is what a real one
    /// becomes when it is plugged in. A host takes the USB path for a pad
    /// that is not on Bluetooth: SDL's Switch driver asks a USB pad for the
    /// 0x80 handshake and refuses to open one that does not answer
    /// (SDL_hidapi_switch.c, BTrySetupUSB and OpenJoystick), and a
    /// Bluetooth model has no report 0x80. HIDMaestro names the pairs by
    /// id: switch-pro and switch-pro-usb, joycon-l and joycon-l-usb,
    /// dualsense-bt and dualsense, xbox-series-xs-bt and xbox-series-xs,
    /// xbox-one-s-bt-full and xbox-one-s-full. A Bluetooth model with no
    /// USB model, such as a keyboard, goes on the cable as it is.</summary>
    static string? CableModel(Entry e, Dictionary<string, Entry> byId)
    {
        if (e.Connection != "bluetooth") return null;
        string id = e.Id, stem = id;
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
            if (t != id && byId.TryGetValue(t, out var u) && u.Connection == "usb") return t;
        return null;
    }

    /// <summary>PadForge's ResolveAssetFolders (HMaestroProfileCatalog.cs
    /// 900-983): the 2D and 3D asset folders for a profile, and whether they
    /// are its own. Edge before DualSense, DualShock 3 before DualShock.</summary>
    public static (string Folder2D, string Folder3D, bool Dedicated) AssetFolders(string id)
    {
        bool Starts(string prefix) => id.StartsWith(prefix, StringComparison.OrdinalIgnoreCase);
        if (Starts("dualsense-edge")) return ("DUALSENSEEDGE", "DualSenseEdge", true);
        if (Starts("dualsense")) return ("DualSense", "DualSense", true);
        if (Starts("dualshock-3")) return ("DS3", "DS3", true);
        if (Starts("dualshock")) return ("DS4", "DS4", true);
        if (Starts("xbox-series-")) return ("XBOXSERIES", "XboxSeries", true);
        if (Starts("xbox-one-") || Starts("xbox-elite-") || id.Equals("xbox-adaptive", StringComparison.OrdinalIgnoreCase))
            return ("XBOXONE", "XboxSeries", true);
        if (Starts("xbox-360")) return ("XBOX360", "XBOX360", true);
        if (Starts("switch2-pro")) return ("SWITCH2PRO", "Switch2Pro", true);
        if (Starts("switch-pro")) return ("SWITCHPRO", "Switch2Pro", true);
        if (Starts("steam-controller-2")) return ("STEAMCONTROLLER2", "SteamController2", true);
        if (Starts("steam-controller")) return ("STEAMCONTROLLER", "SteamController", true);
        if (Starts("steam-deck")) return ("STEAMDECK", "SteamDeck", true);
        return ("XBOX360", "XBOX360", false);
    }

    /// <summary>The 2D layout key for an asset folder: the folder in lower
    /// case, as PadForge's WebLayoutFor gives it. PadForge's web pages have no
    /// DualShock 3 layout and draw a DualShock 4 for it. The box serves the
    /// DualShock 3 drawing PadForge's own pad page uses.</summary>
    public static string LayoutKey(string folder2D) => folder2D.ToLowerInvariant();

    static readonly string[] s_models =
    {
        "DS3", "DS4", "DualSense", "DualSenseEdge", "XboxSeries", "Switch2Pro",
        "XBOX360", "SteamDeck", "SteamController", "SteamController2",
    };

    /// <summary>The 3D model key for an asset folder, or null for a folder
    /// pack3d.py makes no bundle for. Every folder PadForge's
    /// ResolveAssetFolders names has one.</summary>
    public static string? ModelKey(string folder3D) =>
        Array.Exists(s_models, m => m == folder3D) ? folder3D.ToLowerInvariant() : null;

    /// <summary>The drawing and the model for the controller plugged into
    /// the board, by SDL's gamepad type and product ID. An Xbox One pad by
    /// SDL's type is drawn as the Series pad when its product ID is one of
    /// the Series controller's (0x0b12 on USB, 0x0b13 on Bluetooth).</summary>
    public static (string? Layout2D, string? Model3D, bool Nintendo) InputArt(int sdlType, ushort vid, ushort pid) => sdlType switch
    {
        2 => ("xbox360", "xbox360", false),
        3 when pid is 0x0b12 or 0x0b13 => ("xboxseries", "xboxseries", false),
        3 => ("xboxone", "xboxseries", false),
        4 => ("ds3", "ds3", false),
        5 => ("ds4", "ds4", false),
        6 when pid == 0x0df2 => ("dualsenseedge", "dualsenseedge", false),
        6 => ("dualsense", "dualsense", false),
        7 when pid == 0x2069 => ("switch2pro", "switch2pro", true),
        7 => ("switchpro", "switch2pro", true),
        _ => (null, null, false),
    };

    /// <summary>The form of a profile the identity's reports are built from:
    /// its USB/IP form (HMProfile.FormOn), whose report builder places the
    /// buttons (HMController.cs 733), or the profile itself where that form
    /// does not resolve.</summary>
    public static HMProfile EncodedForm(Entry e)
    {
        try { return e.Hm.FormOn(HMBackend.Usbip); }
        catch (Exception) { return e.Hm; }
    }

    /// <summary>True when the profile's own layout names its face buttons
    /// by Sony's shapes, or its vendor is Sony.</summary>
    public static bool SonyFaces(HMProfile profile) =>
        profile.VendorId == 0x054C
        || (profile.Layout is HMGamepadLayout g && g.FaceButtons.Any(f => f.Role is HMButtonRole.FaceCross
            or HMButtonRole.FaceCircle or HMButtonRole.FaceSquare or HMButtonRole.FaceTriangle));

    /// <summary>The descriptor button, counted from 0, that each HMButton
    /// bit lands on, or -1 where the bit lands on none: a -1 map entry, an
    /// index past the descriptor's buttons, or a vendor bit past them
    /// (HidReportBuilder.cs 1174-1200). A profile with no HID descriptor,
    /// such as an XInput pad, has no button count and gets -1 throughout.
    /// HIDMaestro also sends Guide as System Main Menu where the descriptor
    /// declares that usage (lines 1156-1163). The page does not follow that
    /// case.</summary>
    public static int[] OutputIndex(HMProfile profile)
    {
        var index = new int[32];
        int[]? map = profile.ButtonMap;
        int count = profile.ButtonCount;
        for (int bit = 0; bit < index.Length; bit++)
        {
            int i = map != null && bit < map.Length ? map[bit] : bit;
            index[bit] = i >= 0 && i < count ? i : -1;
        }
        return index;
    }

    /// <summary>The words a schematic writes on the four face buttons of a
    /// profile, south, east, west and north: the letter the drawing target
    /// names, or the shape on a Sony pad.</summary>
    public static string?[] FaceLabels(string?[] targets, bool sony)
    {
        var labels = new string?[4];
        for (int i = 0; i < 4; i++)
            labels[i] = targets[i] switch
            {
                "ButtonA" => sony ? "Cross" : "A",
                "ButtonB" => sony ? "Circle" : "B",
                "ButtonX" => sony ? "Square" : "X",
                "ButtonY" => sony ? "Triangle" : "Y",
                _ => null,
            };
        return labels;
    }

    /// <summary>The drawing's target for each bit of the HMButton state the
    /// identity sends: the name PadForge's layouts and models give the
    /// control the host reads that bit as, or null for a bit the profile
    /// drops. The bit lands on descriptor button ButtonMap[bit], or the bit
    /// itself where the map is shorter or absent, and a negative entry drops
    /// it (HidReportBuilder.cs 1180-1199). The four face buttons take their
    /// target from the role the profile's own layout gives that descriptor
    /// button, so a press lands where the host sees it: on a Nintendo pad the
    /// south press is the B button. Without a role the names follow
    /// PadForge's MapButtons.</summary>
    public static string?[] OutputTargets(HMProfile profile)
    {
        var targets = new string?[32];
        int[]? map = profile.ButtonMap;
        var faces = new Dictionary<int, string>();
        if (profile.Layout is HMGamepadLayout g)
            foreach (var f in g.FaceButtons)
            {
                string? t = f.Role switch
                {
                    HMButtonRole.FaceA or HMButtonRole.FaceCross => "ButtonA",
                    HMButtonRole.FaceB or HMButtonRole.FaceCircle => "ButtonB",
                    HMButtonRole.FaceX or HMButtonRole.FaceSquare => "ButtonX",
                    HMButtonRole.FaceY or HMButtonRole.FaceTriangle => "ButtonY",
                    _ => null,
                };
                if (t != null) faces.TryAdd(f.ButtonIndex, t);
            }
        string misc1 = profile.Id.StartsWith("switch2", StringComparison.OrdinalIgnoreCase) ? "ButtonC"
            : profile.VendorId == 0x054C ? "ButtonMute" : "ButtonShare";
        string?[] names =
        {
            "ButtonA", "ButtonB", "ButtonX", "ButtonY", "LeftShoulder", "RightShoulder", "ButtonBack", "ButtonStart",
            "LeftThumbButton", "RightThumbButton", "ButtonGuide", "TouchpadClick", "ButtonShare", "RightPaddle",
            "LeftPaddle", misc1, "RightFunction", "LeftFunction",
        };
        for (int bit = 0; bit < targets.Length; bit++)
        {
            int index = map != null && bit < map.Length ? map[bit] : bit;
            if (index < 0) continue;
            if (bit < 4 && faces.Count > 0)
                targets[bit] = faces.TryGetValue(index, out var face) ? face : null;
            else
                targets[bit] = bit < names.Length ? names[bit] : null;
        }
        return targets;
    }
}
