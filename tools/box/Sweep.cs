using System.Diagnostics;
using System.Reflection;
using System.Text;
using HIDMaestro;
using HIDMaestro.Internal;
using HIDMaestro.Internal.Usbip;

namespace BoxBridge;

/// <summary>Runs every profile in HIDMaestro's catalog through the steps the
/// box needs, and writes one line per profile plus a tally of failures by
/// step and exception type.
///
/// Steps: the presentation (UsbPresentation.NotPresentableReason on the
/// profile), the offline controller (OfflineController, which takes the
/// profile's USB/IP form and builds its presentation, descriptor set and
/// report builder), the feature answer table (FeatureStubTable.From on the
/// form), then a report at rest and a report with the left stick right, A
/// down and the right trigger full, each through SubmitState and read back as
/// the USB/IP device reads it.</summary>
static class Sweep
{
    public static int Run(string outPath)
    {
        var total = Stopwatch.StartNew();
        var db = ProfileDatabase.LoadEmbedded();
        Console.WriteLine($"catalog: {db.All.Count} profiles, loaded in {total.ElapsedMilliseconds} ms");
        var fails = new SortedDictionary<string, (int Count, string First)>(StringComparer.Ordinal);
        var kinds = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var forms = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var sb = new StringBuilder();
        sb.AppendLine("id\ttype\tconnection\tdeployable\tpresentation\tform\tvid:pid\tspeed\thid\tendpoints\tfeatures\towns\text\trest\tmoved\tsendable\tstep\terror");
        int served = 0, notPresentable = 0, ownReports = 0, failed = 0;
        var buf = new byte[SharedMemoryIO.WIDE_FRAME_CAP];
        var rest = new byte[SharedMemoryIO.WIDE_FRAME_CAP];

        foreach (var p in db.All)
        {
            string step = "", error = "";
            string kind = "", form = "", ids = "", speed = "", hid = "", eps = "", features = "", owns = "", ext = "", restHex = "", movedHex = "", sendable = "";
            bool deployable = false;
            try
            {
                step = "profile";
                deployable = new HMProfile(p).IsDeployable;
                step = "presentation";
                string? why = UsbPresentation.NotPresentableReason(p);
                if (why != null)
                {
                    kind = "not presentable";
                    error = why;
                    step = "";
                    notPresentable++;
                    goto row;
                }
                step = "controller";
                var oc = new OfflineController(p);
                var pp = oc.Presented;
                form = oc.Form;
                kind = oc.Presentation.Kind.ToString();
                var d = oc.Descriptors;
                ids = $"{d.VendorId:x4}:{d.ProductId:x4}";
                speed = d.Speed switch { 1 => "low", 2 => "full", 3 => "high", _ => d.Speed.ToString() };
                hid = d.HasHidInterface ? $"if{d.HidInterfaceNumber}" : (d.ReportFunction ?? "none");
                eps = string.Join(",", d.Endpoints.Keys.OrderBy(k => k).Select(k => $"{k:x2}"));
                ext = oc.ExtMode;
                step = "features";
                var stubs = FeatureStubTable.From(pp, 0, d.SerialString, d.SerialVariant);
                features = stubs == null ? "-" : "yes";
                var why2 = new List<string>();
                if (pp.BuildsItsOwnReports) why2.Add("builds its reports");
                if (pp.StateBlock != null) why2.Add("state block");
                if (pp.Protocol != null) why2.Add("protocol");
                if (oc.Controller.Ports.Count > 0) why2.Add("ports");
                owns = why2.Count == 0 ? "-" : string.Join("+", why2);
                // The slots are the catalog profile's (HMController.cs 751-772).
                var route = new Route(oc.HmProfile);
                step = "rest";
                route.Submit(oc.Controller, default, frozen: true);
                int n = oc.ReadFrame(rest, out bool restExt);
                restHex = n == 0 ? "none" : $"{n}{(restExt ? "x" : "")}";
                step = "moved";
                var moved = new PadInput
                {
                    LeftX = 32767, RightTrigger = 32767,
                    Buttons = 1u << SdlButton.South,
                };
                route.Submit(oc.Controller, moved, frozen: true);
                int m = oc.ReadFrame(buf, out bool movedExt);
                movedHex = m == 0 ? "none" : $"{m}{(movedExt ? "x" : "")}{(m == n && buf.AsSpan(0, m).SequenceEqual(rest.AsSpan(0, n)) ? " same" : "")}";
                // UsbipEmulatedDevice.SendsExtendedFrame: on a device with an
                // HID interface an extended frame goes out only at the declared
                // length of the input report its first byte names.
                if (m > 0)
                {
                    bool ok = true;
                    if (movedExt && d.HasHidInterface && oc.Builder.InputReports.Count > 0)
                    {
                        bool usesIds = pp.GetOrBuildReportMap().UsesReportIds;
                        byte key = usesIds ? buf[0] : (byte)0;
                        ok = oc.Builder.InputReports.Any(r => r.Id == key && r.ByteSize == m);
                    }
                    sendable = ok ? "yes" : "no";
                }
                step = "";
                if (owns == "-") served++; else ownReports++;
            }
            catch (Exception e)
            {
                var inner = e is TargetInvocationException { InnerException: { } ie } ? ie : e;
                error = $"{inner.GetType().Name}: {inner.Message}".ReplaceLineEndings(" ");
                string key = $"{step} {inner.GetType().Name}";
                fails[key] = fails.TryGetValue(key, out var f) ? (f.Count + 1, f.First) : (1, $"{p.Id}: {error}");
                failed++;
            }
        row:
            string k1 = kind == "" ? "(failed early)" : kind;
            kinds[k1] = kinds.TryGetValue(k1, out int k) ? k + 1 : 1;
            if (form != "") forms[form] = forms.TryGetValue(form, out int fc) ? fc + 1 : 1;
            sb.Append(p.Id).Append('\t').Append(p.Type).Append('\t').Append(p.Connection).Append('\t')
              .Append(deployable ? "yes" : "no").Append('\t').Append(kind).Append('\t').Append(form).Append('\t').Append(ids).Append('\t')
              .Append(speed).Append('\t').Append(hid).Append('\t').Append(eps).Append('\t').Append(features).Append('\t')
              .Append(owns).Append('\t').Append(ext).Append('\t').Append(restHex).Append('\t').Append(movedHex).Append('\t').Append(sendable).Append('\t')
              .Append(step).Append('\t').Append(error).AppendLine();
        }

        File.WriteAllText(outPath, sb.ToString());
        Console.WriteLine($"served by the plain path: {served}");
        Console.WriteLine($"build their own reports, a state block, a protocol or ports: {ownReports}");
        Console.WriteLine($"not presentable: {notPresentable}");
        Console.WriteLine($"failed: {failed}");
        Console.WriteLine("presentation kinds:");
        foreach (var kv in kinds) Console.WriteLine($"  {kv.Key}: {kv.Value}");
        Console.WriteLine("forms:");
        foreach (var kv in forms) Console.WriteLine($"  {kv.Key}: {kv.Value}");
        Console.WriteLine("failures by step and type:");
        foreach (var kv in fails) Console.WriteLine($"  {kv.Key}: {kv.Value.Count}, first {kv.Value.First}");
        Console.WriteLine($"sweep took {total.ElapsedMilliseconds} ms, table in {outPath}");
        return 0;
    }
}
