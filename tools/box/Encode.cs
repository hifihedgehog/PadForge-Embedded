using System.Reflection;
using System.Text;
using HIDMaestro;
using HIDMaestro.Internal;

namespace BoxBridge;

/// <summary>Writes which bits of each identity's report every control of the
/// input pad sets. Each identity the box offers is encoded as the box presents
/// it, a Bluetooth model as its USB model (Catalog.CableModel), through the
/// route the identity runs (Route) and HIDMaestro's own encoder
/// (OfflineController). One control at a time is held, and its frame is
/// compared with the frames at rest just before and after it. A byte that
/// changes between frames at rest, such as a frame counter, is left out of
/// every comparison and named on the identity's "(at rest)" line. A byte
/// that differs between the two frames around a held one, such as a clock's
/// high byte rolling over, counts as unchanged and is named on that row as
/// "rest moved", since a control that stays set after release looks the
/// same. The "(route)" line says how the
/// identity is fed, "(axes)" which axis carries each analog value of the
/// input pad, and "(rest bytes)" is the frame at rest in hex, its first 64
/// bytes. A packed frame is built with its packet number and clock at
/// zero, as PadForge packs one to compare it.
///
/// The input is an Xbox-like pad with no touchpad, except on two rows: the
/// touchpad click comes from a pad with one touchpad, and Misc 2 from a pad
/// with two, where SDL puts a second pad's click.
///
/// A device that runs a protocol, such as the Switch Pro Controller on USB,
/// builds its reports from a state block once the host has spoken the
/// protocol, and the controller hands the block to the protocol instead of
/// writing a frame (HMController.cs 1193-1215). For those the state block is
/// compared ("sb" in the table), as the protocol copies it into each report
/// its program builds.
///
/// A button's changed bit is named as the descriptor button the report
/// builder declares there, counted from 0 ("btn 8"), and as byte.bit
/// otherwise, and always as byte.bit in a packed frame, which the host reads
/// by its own layout. A stick or trigger is given as the bytes it changes,
/// each as byte:rest>held in hex, so the direction an axis moves shows. No
/// host and no gadget take part.</summary>
static class Encode
{
    static readonly FieldInfo s_stateBlock = typeof(HMController).GetField("_stateBlockBuffer",
        BindingFlags.Instance | BindingFlags.NonPublic) ?? throw new MissingFieldException("HMController", "_stateBlockBuffer");

    static PadInput Press(int sdlButton, bool xboxMisc1 = false, int touchpads = 0) =>
        new() { Buttons = 1u << sdlButton, XboxMisc1 = xboxMisc1, Touchpads = touchpads };

    /// <summary>The controls, by PadForge's source order (SettingsManager's
    /// automap: the eleven standard buttons, Misc 1 at 11, the paddles at 12
    /// to 15, the touchpad click at 16, Misc 2 at 17), then the D-pad, the
    /// sticks at full right and full down, SDL's positive direction, and the
    /// triggers. Analog marks the rows given as bytes.</summary>
    static readonly (string Name, PadInput Input, bool Analog)[] s_controls =
    {
        ("south", Press(SdlButton.South), false),
        ("east", Press(SdlButton.East), false),
        ("west", Press(SdlButton.West), false),
        ("north", Press(SdlButton.North), false),
        ("left shoulder", Press(SdlButton.LeftShoulder), false),
        ("right shoulder", Press(SdlButton.RightShoulder), false),
        ("back", Press(SdlButton.Back), false),
        ("start", Press(SdlButton.Start), false),
        ("left stick click", Press(SdlButton.LeftStick), false),
        ("right stick click", Press(SdlButton.RightStick), false),
        ("guide", Press(SdlButton.Guide), false),
        ("misc1 of an Xbox pad", Press(SdlButton.Misc1, xboxMisc1: true), false),
        ("misc1 of another pad", Press(SdlButton.Misc1), false),
        ("right paddle 1", Press(SdlButton.RightPaddle1), false),
        ("left paddle 1", Press(SdlButton.LeftPaddle1), false),
        ("right paddle 2", Press(SdlButton.RightPaddle2), false),
        ("left paddle 2", Press(SdlButton.LeftPaddle2), false),
        ("touchpad click", Press(SdlButton.Touchpad, touchpads: 1), false),
        ("misc2", Press(SdlButton.Misc2, touchpads: 2), false),
        ("dpad up", Press(SdlButton.DpadUp), false),
        ("dpad right", Press(SdlButton.DpadRight), false),
        ("dpad up and right", new PadInput { Buttons = (1u << SdlButton.DpadUp) | (1u << SdlButton.DpadRight) }, false),
        ("left stick right", new PadInput { LeftX = 32767 }, true),
        ("left stick down", new PadInput { LeftY = 32767 }, true),
        ("right stick right", new PadInput { RightX = 32767 }, true),
        ("right stick down", new PadInput { RightY = 32767 }, true),
        ("left trigger 30%", new PadInput { LeftTrigger = 9830 }, true),
        ("left trigger full", new PadInput { LeftTrigger = 32767 }, true),
        ("right trigger full", new PadInput { RightTrigger = 32767 }, true),
    };

    public static int Run(string outPath)
    {
        var sb = new StringBuilder();
        sb.AppendLine("id\tencoded as\tcontrol\tbits set");
        int cap = SharedMemoryIO.WIDE_FRAME_CAP;
        byte[] rest = new byte[cap], again = new byte[cap], held = new byte[cap];
        byte[] before = new byte[cap], after = new byte[cap], baseline = new byte[cap];
        int identities = 0, failed = 0;
        foreach (var e in Catalog.All)
        {
            var encoded = e.Cable is { } c ? Catalog.Find(c)! : e;
            void Line(string control, string bits) =>
                sb.Append(e.Id).Append('\t').Append(e.Cable ?? "-").Append('\t').Append(control).Append('\t').AppendLine(bits);
            try
            {
                using var oc = new OfflineController(encoded.Profile);
                var route = new Route(oc.HmProfile);
                Line("(route)", route.Describe());
                var axes = route.AxisRoutes();
                Line("(axes)", axes.Count == 0 ? "-" : string.Join(" ", axes.Select(r => r.Slot + ">" + r.Axis)));
                int n = Frame(oc, route, default, rest, out string kind);
                var volatileBytes = new SortedSet<int>();
                for (int k = 0; k < 2; k++)
                {
                    int r = Frame(oc, route, default, again, out _);
                    if (r != n) continue;
                    for (int i = 0; i < n; i++)
                        if (rest[i] != again[i]) volatileBytes.Add(i);
                }
                Line("(at rest)", n == 0 ? "no frame"
                    : $"{kind}, {n} bytes" + (volatileBytes.Count > 0 ? $", changing at rest: bytes {string.Join(",", volatileBytes)}" : ""));
                if (n == 0) { identities++; continue; }
                Line("(rest bytes)", Convert.ToHexString(rest, 0, Math.Min(n, 64)).ToLowerInvariant() + (n > 64 ? " ..." : ""));
                var buttonAt = route.Path == RoutePath.Packed ? null : DescriptorBits(oc.Builder, kind, rest.AsSpan(0, n));
                string prefix = kind == "state block" ? "sb " : "";
                foreach (var (name, input, analog) in s_controls)
                {
                    int b = Frame(oc, route, default, before, out _);
                    int m = Frame(oc, route, input, held, out string heldKind);
                    int a = Frame(oc, route, default, after, out _);
                    // The held frame is compared with the rest frames on
                    // either side of it. A byte that differs between those
                    // two moved by itself, as a clock's high byte does when
                    // its low byte rolls over, and counts as unchanged. It
                    // is named on the row, since a control that stays set
                    // after it is let go looks the same.
                    rest.AsSpan(0, n).CopyTo(baseline);
                    var moved = new List<string>();
                    if (b == n && a == n && m == n)
                        for (int i = 0; i < n; i++)
                        {
                            baseline[i] = before[i] == after[i] ? before[i] : held[i];
                            if (before[i] != after[i] && !volatileBytes.Contains(i)) moved.Add($"{prefix}{i}");
                        }
                    string bits = m == 0 ? "no frame"
                        : m != n || heldKind != kind ? $"{heldKind} of {m} bytes against {kind} of {n} at rest"
                        : analog ? DescribeBytes(baseline.AsSpan(0, n), held.AsSpan(0, m), volatileBytes, prefix)
                        : Describe(baseline.AsSpan(0, n), held.AsSpan(0, m), volatileBytes, buttonAt, prefix);
                    Line(name, moved.Count == 0 ? bits : $"{bits} (rest moved at {string.Join(" ", moved)})");
                }
                identities++;
            }
            catch (Exception x)
            {
                var inner = x is TargetInvocationException { InnerException: { } ie } ? ie : x;
                Line("-", "failed: " + $"{inner.GetType().Name}: {inner.Message}".ReplaceLineEndings(" "));
                failed++;
            }
        }
        File.WriteAllText(outPath, sb.ToString());
        Console.WriteLine($"{identities} identities encoded, {failed} failed, table in {outPath}");
        return failed == 0 ? 0 : 1;
    }

    /// <summary>Submits one reading and reads back what the device would
    /// send: the frame the USB/IP device reads, "report" or "extended", or for
    /// a device whose protocol builds the reports, its state block.</summary>
    static int Frame(OfflineController oc, Route route, in PadInput input, byte[] into, out string kind)
    {
        route.Submit(oc.Controller, input, frozen: true);
        int m = oc.ReadFrame(into, out bool extended);
        if (m > 0)
        {
            kind = extended ? "extended" : "report";
            return m;
        }
        if (s_stateBlock.GetValue(oc.Controller) is byte[] block)
        {
            block.CopyTo(into, 0);
            kind = "state block";
            return block.Length;
        }
        kind = "none";
        return 0;
    }

    /// <summary>The descriptor button at each bit of a frame, by the bit's
    /// place in the frame, counted from 0 as the report builder counts the
    /// descriptor's one-bit buttons. A host's HID parser reads a frame of the
    /// descriptor's input report this way: a "report" frame, and an
    /// "extended" one headed by that report's id, such as a USB DualSense's.
    /// Null for any other frame, whose buttons the host does not read
    /// through the descriptor's button list.</summary>
    internal static Dictionary<int, int>? DescriptorBits(HidReportBuilder builder, string kind, ReadOnlySpan<byte> frame)
    {
        int id = builder.InputReportId;
        bool descriptorReport = kind == "report"
            || (kind == "extended" && id != 0 && frame.Length > 0 && frame[0] == id);
        if (!descriptorReport) return null;
        var at = new Dictionary<int, int>();
        int idOffset = id != 0 ? 8 : 0;
        for (int i = 0; i < builder.Buttons.Count; i++)
            if (builder.Buttons[i].BitSize == 1) at.TryAdd(builder.Buttons[i].BitOffset + idOffset, i);
        return at;
    }

    /// <summary>The bits that differ outside the bytes that change at rest,
    /// each as the descriptor button at that bit or as byte.bit, with "-" for
    /// none. A run of more than eight is given as its count and bytes, since
    /// that is an axis or a hat moving.</summary>
    static string Describe(ReadOnlySpan<byte> rest, ReadOnlySpan<byte> held, SortedSet<int> skip,
        Dictionary<int, int>? buttonAt, string prefix)
    {
        var at = buttonAt ?? new Dictionary<int, int>();
        var names = new List<string>();
        int first = -1, last = -1;
        for (int i = 0; i < rest.Length; i++)
        {
            if (skip.Contains(i)) continue;
            int diff = rest[i] ^ held[i];
            if (diff == 0) continue;
            if (first < 0) first = i;
            last = i;
            for (int b = 0; b < 8; b++)
                if ((diff & (1 << b)) != 0)
                    names.Add(at.TryGetValue(i * 8 + b, out int btn) ? $"btn {btn}" : $"{prefix}{i}.{b}");
        }
        if (names.Count == 0) return "-";
        if (names.Count > 8) return $"{names.Count} bits in bytes {first}-{last}";
        return string.Join(" ", names);
    }

    /// <summary>The bytes that differ outside the bytes that change at rest,
    /// each as byte:rest>held in hex, with "-" for none. More than twelve
    /// are given as their count and span.</summary>
    static string DescribeBytes(ReadOnlySpan<byte> rest, ReadOnlySpan<byte> held, SortedSet<int> skip, string prefix)
    {
        var parts = new List<string>();
        int first = -1, last = -1;
        for (int i = 0; i < rest.Length; i++)
        {
            if (skip.Contains(i) || rest[i] == held[i]) continue;
            if (first < 0) first = i;
            last = i;
            parts.Add($"{prefix}{i}:{rest[i]:x2}>{held[i]:x2}");
        }
        if (parts.Count == 0) return "-";
        if (parts.Count > 12) return $"{parts.Count} bytes in {first}-{last}";
        return string.Join(" ", parts);
    }
}
