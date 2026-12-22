// CoreCheck --apex4: the box holds an Apex 4's Controller Screen send back
// (model/shims/BoxApex4.cs). PadForge's own session opens on a scripted pad,
// which answers its identity as a wired Apex 4 (FlydigiApexProtocol.cs
// 819-824), and PadForge's send runs against it. The check passes when the
// send ends with SwitchNotSent and the pad was written nothing after its
// identity request.
using PadForge.Common.Input;
using PadForge.Common.Input.Flydigi;
using PadForge.Engine;
using PadForge.Engine.Flydigi;

static class Apex4Check
{
    internal static int Run(string[] args)
    {
        SdlDiagLog.Attach((_, l) => Console.WriteLine("DIAG " + l));
        BoxModel.BoxApex4.Wire();
        var pad = new ScriptedPad();
        FlydigiApexSession.Opener = _ => pad;
        using var session = FlydigiApexSession.Open("scripted", FlydigiApexModel.Apex4);
        Console.WriteLine("SESSION " + (session == null ? "none" : session.Identity.Model + " wired " + session.Identity.Wired));
        if (session == null) return 1;
        int before = pad.Writes.Count;
        string ended = "the send went through";
        try
        {
            FlydigiScreenSender.Send(session, new FlydigiScreenPicture(new[] { FlydigiScreenFormat.EncodeFrame(new byte[160 * 80 * 3]) }, 100),
                new FlydigiScreenSender.Apex4Binding(), null, CancellationToken.None);
        }
        catch (FlydigiScreenException e) { ended = e.Failure.ToString(); }
        int after = pad.Writes.Count;
        Console.WriteLine("SEND " + ended + ", writes before " + before + ", after " + (after - before));
        bool held = ended == nameof(FlydigiScreenFailure.SwitchNotSent) && before == 1 && after == before;
        Console.WriteLine("RESULT " + (held ? "PASS" : "FAIL"));
        return held ? 0 : 1;
    }

    /// <summary>A wired Apex 4's vendor collection, answering only the
    /// identity request.</summary>
    sealed class ScriptedPad : IHidReportChannel
    {
        internal readonly List<byte[]> Writes = new();
        readonly Queue<byte[]> _replies = new();

        public string Path => "scripted";
        public bool FeatureOnly => false;
        public int InputReportLength => 32;
        public int OutputReportLength => 32;
        public int FeatureReportLength => 0;
        public bool SetFeature(byte[] report) => false;
        public bool GetFeature(byte reportId, byte[] buffer) => false;

        public bool WriteOutput(byte[] report, int timeoutMs)
        {
            lock (Writes)
            {
                Writes.Add(report);
                if (report[1] == FlydigiApexProtocol.Apex4CmdGetInfo)
                {
                    var reply = new byte[32];
                    reply[0] = 0x04;
                    reply[3] = 84;
                    reply[13] = 1;
                    reply[15] = FlydigiApexProtocol.Apex4CmdGetInfo;
                    _replies.Enqueue(reply);
                }
            }
            return true;
        }

        public int ReadInput(byte[] buffer, int timeoutMs)
        {
            lock (Writes)
            {
                if (!_replies.TryDequeue(out var reply)) return 0;
                reply.CopyTo(buffer, 0);
                return reply.Length;
            }
        }

        public void Dispose() { }
    }
}
