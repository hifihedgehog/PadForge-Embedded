// The box's engine: PadForge's pass for the box's slot, run on the reader's
// thread as PadForge's poll loop runs its own (InputManager.cs 2564-2616),
// with the slot's virtual controller built as the parity table's
// null-controller run builds it (Harness/Parity/
// ParityTable.cs 397-414) and its frames sent to the identity (Wire.cs).
//
// The model thread builds the slot, its view models and the engine (Host.cs)
// and hands the engine to the reader through an EnginePort. The view models
// stay the model thread's, as PadForge's stay its UI thread's: the 33 ms
// sync writes the pad page's values into the slot's PadSetting
// (InputService.SyncViewModelToPadSettings), and the pass reads them on the
// reader's thread, as PadForge's poll thread reads them (InputService.cs
// 7634-7640).
using System;
using System.Threading;
using HIDMaestro;
using PadForge.Common.Input;
using PadForge.Engine;
using PadForge.Engine.Data;
using PadForge.Services;

namespace BoxModel;

/// <summary>The slot's engine: its InputManager, its device and its virtual
/// controller.</summary>
public sealed class BoxEngine : IDisposable
{
    readonly HMContext _ctx;
    readonly InputManager _im;
    readonly UserDevice _device;
    readonly HMaestroVirtualController _vc;
    readonly WireTarget _target;
    PooledInputStatePair _pool;

    /// <summary>The profile the virtual controller runs, which the identity
    /// must present for the engine's frames to reach a host.</summary>
    public string ProfileId { get; }
    public VirtualControllerType Type { get; }

    /// <summary>How the virtual controller's frames leave the pass, by the
    /// connect's rule (HMaestroVirtualController.cs 612-614): "none" on the
    /// reader's thread, "newest" or "ordered" on a lane of their own.</summary>
    public string Lane { get; }

    /// <summary>Frames sent to the identity, and frames whose send
    /// failed.</summary>
    public long Frames => _target.Sent;
    public long SendFailures => _target.Failed;

    BoxEngine(HMContext ctx, Slot slot, HMaestroVirtualController vc, WireTarget target, string lane)
    {
        _ctx = ctx;
        _im = slot.Engine;
        _device = slot.Device;
        _vc = vc;
        _target = target;
        ProfileId = vc.ProfileId;
        Type = slot.Pad.OutputType;
        Lane = lane;
    }

    /// <summary>Builds the engine for the slot's pad as it stands, its type
    /// and profile. Call on the model thread after the slot's first sync
    /// (InputService.SyncPads), which gives the engine's slot arrays the
    /// pad's type, profile and layout before the first pass, as PadForge's
    /// Start copies them (InputService.cs 1010-1018).</summary>
    /// <param name="delivers">The made controller's
    /// HMController.DeliversEveryReport, which the box's controller has no
    /// SDK controller to ask (HMaestroVirtualController.cs 510-514).</param>
    /// <param name="send">Sends a frame to the identity.</param>
    public static BoxEngine For(Slot slot, bool delivers, WireSend send)
    {
        ArgumentNullException.ThrowIfNull(slot);
        ArgumentNullException.ThrowIfNull(send);
        var type = slot.Pad.OutputType;
        string id = slot.Pad.ProfileId;
        // The parity table's context (ParityTable.cs 285-295): a profile
        // context with the catalog loaded, where PadForge's engine asks a
        // device context first (InputManager.Step5.VirtualDevices.cs 3460).
        var ctx = HMaestroContexts.ForProfiles();
        try
        {
            ctx.LoadDefaultProfiles();
            var hm = ctx.GetProfile(id) ?? HMaestroProfileCatalog.GetProfileById(id)
                ?? throw new InvalidOperationException($"HIDMaestro profile '{id}' not found");
            if (type == VirtualControllerType.Extended && slot.Pad.ExtendedConfig.Customize)
                throw new NotSupportedException("a customized Extended slot");
            var target = new WireTarget(hm.Id, send);
            var vc = new HMaestroVirtualController(ctx, hm, type,
                HMaestroVirtualController.IdentityKeyForPad(Slot.Index, type, new[] { Slot.Index }));
            vc.CreateControllerSeam = (profile, key) => null;
            vc.SubmitTargetSeam = () => target;
            vc.DeliversEveryReportSeam = () => delivers;
            vc.Connect();
            string lane = !(HMaestroSubmitLane.SubmitCanWait(hm) || delivers) ? "none" : delivers ? "ordered" : "newest";
            return new BoxEngine(ctx, slot, vc, target, lane);
        }
        catch
        {
            ctx.Dispose();
            throw;
        }
    }

    /// <summary>Takes the reading into the slot's device as PadForge takes a
    /// gamepad's read: the SDL values into the wrapper's next pooled state
    /// (SdlDeviceWrapper.GetGamepadState and its pair of states,
    /// SdlDeviceWrapper.cs 2075-2087 and 2208-2215), then Step 2's swap
    /// (InputManager.Step2.UpdateInputStates.cs 132 and 236-238). The
    /// reader's thread's, each pass.</summary>
    public void Feed(in PadReading r)
    {
        var state = _pool.Next();
        Slot.ReadInto(in r, state);
        _device.OldInputState = _device.InputState;
        _device.ReadInputState = state;
        _device.InputState = state;
        _device.InputStateSeq++;
    }

    /// <summary>Why the pass does not run on the slot as it stands, or null
    /// (InputManager.BoxPassRefusal).</summary>
    public string Refusal() => _im.BoxPassRefusal(Slot.Index);

    /// <summary>Steps 3 to 5 for the slot (InputManager.BoxPass). Returns
    /// how Step 5 handed the frame over.</summary>
    public string Pass() => _im.BoxPass(Slot.Index, _vc);

    /// <summary>The slot's combined output, for the page's output pose
    /// (EngineOutput).</summary>
    internal EngineOutput Output() => EngineOutput.Of(_im.CombinedOutputStates[Slot.Index]);

    /// <summary>The last frame the engine sent the identity, copied into
    /// <paramref name="into"/>, and its length, or 0.</summary>
    internal int CopyLastFrame(Span<byte> into) => _target.CopyLast(into);

    /// <summary>Disconnects the virtual controller, which stops its lane
    /// (HMaestroVirtualController.cs 664-875), and frees the
    /// context.</summary>
    public void Dispose()
    {
        _vc.Dispose();
        _ctx.Dispose();
    }
}

/// <summary>What the slot's combined output holds, as PadForge's pad carries
/// it for the Home stage's model and the picture: the held roles
/// (PadViewModel.UpdateFromEngineState, PadViewModel.cs 9133-9153), the
/// sticks' raw axes (9160-9163) and the triggers' pull (9157-9158), which
/// DashboardViewModel.PoseOf reads into the stage's pose (2485-2495). The
/// sticks are given as the page's pose has them, -1 to 1 with up positive,
/// as the Gamepad's are (WriteBipolarAxisTarget,
/// InputManager.Step3.MappingSetEval.cs 5922-5934), and the triggers 0 to
/// 1. The box's Xbox slot's picture does not ride a raw surface, so every
/// role is the gamepad's (PadViewModel.cs 9117-9131).</summary>
public sealed record EngineOutput(double Lx, double Ly, double Rx, double Ry, double Lt, double Rt,
    IReadOnlyList<string> Lit)
{
    internal static EngineOutput Of(in Gamepad gp)
    {
        static double Stick(short v) => Math.Clamp(v / 32767.0, -1.0, 1.0);
        var lit = new List<string>();
        void Role(bool on, string name)
        {
            if (on) lit.Add(name);
        }
        Role(gp.IsButtonPressed(Gamepad.A), "ButtonA");
        Role(gp.IsButtonPressed(Gamepad.B), "ButtonB");
        Role(gp.IsButtonPressed(Gamepad.X), "ButtonX");
        Role(gp.IsButtonPressed(Gamepad.Y), "ButtonY");
        Role(gp.IsButtonPressed(Gamepad.LEFT_SHOULDER), "LeftShoulder");
        Role(gp.IsButtonPressed(Gamepad.RIGHT_SHOULDER), "RightShoulder");
        Role(gp.IsButtonPressed(Gamepad.BACK), "ButtonBack");
        Role(gp.IsButtonPressed(Gamepad.START), "ButtonStart");
        Role(gp.IsButtonPressed(Gamepad.LEFT_THUMB), "LeftThumbButton");
        Role(gp.IsButtonPressed(Gamepad.RIGHT_THUMB), "RightThumbButton");
        Role(gp.IsButtonPressed(Gamepad.GUIDE), "ButtonGuide");
        Role(gp.Share, "ButtonShare");
        Role(gp.MicMute, "ButtonMute");
        Role(gp.LeftPaddle, "LeftPaddle");
        Role(gp.RightPaddle, "RightPaddle");
        Role(gp.LeftFunction, "LeftFunction");
        Role(gp.RightFunction, "RightFunction");
        Role(gp.IsButtonPressed(Gamepad.DPAD_UP), "DPadUp");
        Role(gp.IsButtonPressed(Gamepad.DPAD_DOWN), "DPadDown");
        Role(gp.IsButtonPressed(Gamepad.DPAD_LEFT), "DPadLeft");
        Role(gp.IsButtonPressed(Gamepad.DPAD_RIGHT), "DPadRight");
        return new EngineOutput(Stick(gp.ThumbLX), Stick(gp.ThumbLY), Stick(gp.ThumbRX), Stick(gp.ThumbRY),
            gp.LeftTrigger / 65535.0, gp.RightTrigger / 65535.0, lit);
    }
}

/// <summary>The reader's hold on the engine. The model thread publishes the
/// slot's engine once it is built and takes it back before it changes the
/// slot. The reader runs it each pass under the port's lock, so a take-back
/// returns only once no pass of that engine runs.</summary>
public sealed class EnginePort
{
    readonly object _gate = new();
    readonly Action<string> _log;
    BoxEngine _engine;
    volatile string _presented;
    volatile bool _served;
    // The reader's thread's own.
    BoxEngine _serving, _failed;
    string _refusal;
    long _sendFailures;

    public EnginePort(Action<string> log)
    {
        _log = log ?? (_ => { });
    }

    /// <summary>Hands the reader the slot's engine.</summary>
    public void Publish(BoxEngine engine)
    {
        lock (_gate) _engine = engine;
    }

    /// <summary>Takes the engine back. Once this returns, no pass of it
    /// runs.</summary>
    public BoxEngine TakeBack()
    {
        lock (_gate)
        {
            var e = _engine;
            _engine = null;
            return e;
        }
    }

    /// <summary>The profile the identity presents now, or null while a
    /// switch runs. The engine's frames go out only while it is the engine's
    /// own profile.</summary>
    public void Presenting(string profileId) => _presented = profileId;

    /// <summary>True when the reader's last pass was the engine's: it ran
    /// the pass and handed its frame on, so the reader sent no reading of the
    /// route's (Reader.cs 283-304).</summary>
    public bool Served => _served;

    /// <summary>The slot's combined output after the engine's last pass
    /// (BoxEngine.Output) and the frame it sent, while the engine serves the
    /// slot. False when the route serves it. Taken under the port's lock, so
    /// no pass is halfway through.</summary>
    public bool TryOutput(out EngineOutput output, Span<byte> frame, out int frameLength)
    {
        lock (_gate)
        {
            var e = _engine;
            if (e == null || !_served)
            {
                output = null;
                frameLength = 0;
                return false;
            }
            output = e.Output();
            frameLength = e.CopyLastFrame(frame);
            return true;
        }
    }

    /// <summary>The reader's thread, each pass. True when the engine ran the
    /// pass and handed its frame on. False when the reader sends the route's
    /// reading in its place: no engine yet, the identity presents another
    /// profile or is switching, the slot needs more than the box's pass runs
    /// (InputManager.BoxPassRefusal), or the engine's pass failed. The
    /// reading goes into the slot's device whenever an engine is held, so
    /// the pad page reads it in every case.</summary>
    public bool Pass(in PadReading r)
    {
        lock (_gate)
        {
            var e = _engine;
            _served = false;
            if (e == null) return false;
            try
            {
                e.Feed(in r);
                if (ReferenceEquals(e, _failed)) return false;
                // The engine's frames go to an identity of the engine's own
                // profile alone, and a line says when they do not.
                string presented = _presented;
                string refusal = string.Equals(presented, e.ProfileId, StringComparison.Ordinal) ? e.Refusal()
                    : presented == null ? "the identity is switching"
                    : $"the identity presents {presented}, not the slot's preset {e.ProfileId}";
                if (!string.Equals(refusal, _refusal, StringComparison.Ordinal) || !ReferenceEquals(e, _serving))
                {
                    _log(refusal != null
                        ? $"engine: {refusal}, so the route serves the slot"
                        : $"engine: PadForge's pass serves the slot, profile {e.ProfileId}, lane {e.Lane}");
                    _refusal = refusal;
                    _serving = e;
                }
                if (refusal != null) return false;
                e.Pass();
                long failures = e.SendFailures;
                if (failures != _sendFailures)
                {
                    if (_sendFailures / 1000 != failures / 1000 || _sendFailures == 0)
                        _log($"engine: {failures} frames did not reach the identity, {e.Frames} did");
                    _sendFailures = failures;
                }
                _served = true;
                return true;
            }
            catch (Exception ex)
            {
                // Logged once for an engine: the feed above runs on every
                // pass, so a feed that throws can throw on each one.
                if (!ReferenceEquals(e, _failed))
                    _log($"engine: the pass failed, so the route serves the slot from now on: {ex}");
                _failed = e;
                return false;
            }
        }
    }
}
