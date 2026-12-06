using System.Text;
using HIDMaestro;

namespace BoxBridge;

/// <summary>The lettered wires: the profiles whose raw rows carry control
/// names instead of numbers. A port of PadForge's NintendoPreviewMap
/// (PadForge.App/Models2D/NintendoPreviewMap.cs at bb59658c8), the one place
/// PadForge writes these wire orders down. A family is a wire: every raw row
/// means the same control on every profile in it, and nothing carries across
/// families.</summary>
static class Wires
{
    public enum Family { None, SwitchPro, Switch2Pro, SteamDeck, SteamController, SteamController2, SInput }

    // switch-pro and switch-pro-usb: face B A Y X, L R, ZL ZR (digital),
    // Minus Plus, the stick clicks, Home, Capture. The D-pad is a hat.
    static readonly string[] SwitchProButtons =
    {
        "ButtonB", "ButtonA", "ButtonY", "ButtonX",
        "LeftShoulder", "RightShoulder",
        "LeftTrigger", "RightTrigger",
        "ButtonBack", "ButtonStart",
        "LeftThumbButton", "RightThumbButton",
        "ButtonGuide", "ButtonShare",
    };

    // switch2-pro: the button masks of report 0x09, byte 3 then 4 then 5.
    // The D-pad is four buttons.
    static readonly string[] Switch2ProButtons =
    {
        "ButtonB", "ButtonA", "ButtonY", "ButtonX",
        "RightShoulder", "RightTrigger",
        "ButtonStart", "RightThumbButton",
        "DPadDown", "DPadRight", "DPadLeft", "DPadUp",
        "LeftShoulder", "LeftTrigger",
        "ButtonBack", "LeftThumbButton",
        "ButtonGuide", "ButtonShare",
        "RightPaddle", "LeftPaddle",
        "ButtonC",
    };

    // Steam Deck: A B X Y, L1 R1, View Menu, L3 R3, Steam, Quick Access, the
    // rear buttons R4 L4 R5 L5, the pad clicks, the stick tops. Hat D-pad.
    static readonly string[] DeckButtons =
    {
        "ButtonA", "ButtonB", "ButtonX", "ButtonY",
        "LeftShoulder", "RightShoulder",
        "ButtonBack", "ButtonStart",
        "LeftThumbButton", "RightThumbButton",
        "ButtonGuide", "ButtonQuickAccess",
        "Paddle1", "Paddle2", "Paddle3", "Paddle4",
        "LeftTouchpadClick", "RightTouchpadClick",
        "LeftStickTouch", "RightStickTouch",
    };

    // Steam Controller 2015: one stick, the right pad ridden as the other,
    // two grips. The left pad's click zones are a hat D-pad.
    static readonly string[] SteamControllerButtons =
    {
        "ButtonA", "ButtonB", "ButtonX", "ButtonY",
        "LeftShoulder", "RightShoulder",
        "ButtonBack", "ButtonStart",
        "LeftThumbButton",
        "ButtonGuide",
        "LeftGrip", "RightGrip",
        "LeftTouchpadClick", "RightTouchpadClick",
    };

    // Steam Controller 2026. The box does not offer it (HIDMaestro refuses it
    // on USB/IP), and the table is here so the family reads as PadForge's.
    static readonly string[] SteamController2Buttons =
    {
        "ButtonA", "ButtonB", "ButtonX", "ButtonY",
        "LeftShoulder", "RightShoulder",
        "ButtonBack", "ButtonStart",
        "LeftThumbButton", "RightThumbButton",
        "ButtonGuide", "ButtonQuickAccess",
        "Paddle1", "Paddle2", "Paddle3", "Paddle4",
        "LeftTouchpadClick", "RightTouchpadClick",
        "DPadUp", "DPadDown", "DPadLeft", "DPadRight",
        "LeftStickTouch", "RightStickTouch",
        "LeftGripTouch", "RightGripTouch",
    };

    // SInput: report 0x01 bytes 3 to 5 in bit order, less the two digital
    // trigger bits, which the packer sets from the pull.
    static readonly string[] SInputButtons =
    {
        "ButtonA", "ButtonB", "ButtonX", "ButtonY",
        "DPadUp", "DPadDown", "DPadLeft", "DPadRight",
        "LeftThumbButton", "RightThumbButton",
        "LeftShoulder", "RightShoulder",
        "Paddle2", "Paddle1",
        "ButtonStart", "ButtonBack",
        "ButtonGuide", "ButtonShare",
        "Paddle4", "Paddle3",
        "LeftTouchpadClick", "RightTouchpadClick",
    };

    // A Nintendo pad has no analog trigger, so its sticks take raw axes 0
    // to 3. A Valve pad and SInput interleave theirs: LX LY LT RX RY RT.
    static readonly string[] NintendoAxes = { "LeftThumbAxisX", "LeftThumbAxisY", "RightThumbAxisX", "RightThumbAxisY" };
    static readonly string[] ValveAxes =
        { "LeftThumbAxisX", "LeftThumbAxisY", "LeftTrigger", "RightThumbAxisX", "RightThumbAxisY", "RightTrigger" };

    static bool Starts(string id, string prefix) =>
        !string.IsNullOrEmpty(id) && id.StartsWith(prefix, StringComparison.OrdinalIgnoreCase);

    /// <summary>The wire of a profile id, or None for a profile whose rows
    /// are numbered. "steam-controller-2" is tested before
    /// "steam-controller".</summary>
    public static Family FamilyOf(string id)
    {
        if (string.IsNullOrEmpty(id)) return Family.None;
        if (Starts(id, "switch2-pro")) return Family.Switch2Pro;
        if (string.Equals(id, "switch-pro", StringComparison.OrdinalIgnoreCase)
            || string.Equals(id, "switch-pro-usb", StringComparison.OrdinalIgnoreCase)) return Family.SwitchPro;
        if (Starts(id, "steam-deck")) return Family.SteamDeck;
        if (Starts(id, "steam-controller-2")) return Family.SteamController2;
        if (Starts(id, "steam-controller")) return Family.SteamController;
        if (Starts(id, "sinput")) return Family.SInput;
        return Family.None;
    }

    public static bool IsLettered(string id) => FamilyOf(id) != Family.None;

    /// <summary>The three Valve wires and SInput, which take the Valve
    /// roles.</summary>
    public static bool UsesValveRoles(string id) => FamilyOf(id) is
        Family.SteamDeck or Family.SteamController or Family.SteamController2 or Family.SInput;

    /// <summary>The button table of a profile's wire. An unlettered id falls
    /// back to the original Pro Controller's, as PadForge's does.</summary>
    public static string[] ButtonTable(string id) => FamilyOf(id) switch
    {
        Family.Switch2Pro => Switch2ProButtons,
        Family.SteamDeck => DeckButtons,
        Family.SteamController => SteamControllerButtons,
        Family.SteamController2 => SteamController2Buttons,
        Family.SInput => SInputButtons,
        _ => SwitchProButtons,
    };

    public static string[] AxisTable(string id) => UsesValveRoles(id) ? ValveAxes : NintendoAxes;

    /// <summary>The role a wire row is named, for a role that shares a row
    /// with another. The 2015 pad's right pad is its right stick, so the
    /// stick click is the pad's click.</summary>
    public static string ResolveAlias(string id, string role) =>
        FamilyOf(id) == Family.SteamController && role == "RightThumbButton" ? "RightTouchpadClick" : role;

    /// <summary>The row of a role on a profile's wire, or -1.</summary>
    public static int IndexOf(string id, string role)
    {
        if (string.IsNullOrEmpty(role)) return -1;
        role = ResolveAlias(id, role);
        var table = ButtonTable(id);
        for (int i = 0; i < table.Length; i++)
            if (table[i] == role) return i;
        return -1;
    }

    /// <summary>True when the wire carries its D-pad as a hat.</summary>
    public static bool DPadIsHat(string id) => IndexOf(id, "DPadUp") < 0;

    /// <summary>The raw target a role lands on: an axis ('A'), a button row
    /// ('B') or a direction of the hat ('P', in Route.Directions' order), or
    /// null when the wire lacks the role. Axes first: on a Valve wire
    /// "LeftTrigger" is an axis, on a Nintendo wire a button.</summary>
    public static RawTarget? ToRaw(string? role, string id)
    {
        if (string.IsNullOrEmpty(role)) return null;
        var axes = AxisTable(id);
        for (int i = 0; i < axes.Length; i++)
            if (role == axes[i]) return new RawTarget('A', i);
        string name = ResolveAlias(id, role);
        var table = ButtonTable(id);
        for (int i = 0; i < table.Length; i++)
            if (name == table[i]) return new RawTarget('B', i);
        // A D-pad the table did not resolve is a hat, on the wires that have
        // one.
        if (DPadIsHat(id) && name.StartsWith("DPad", StringComparison.Ordinal))
        {
            int d = Array.IndexOf(Route.Directions, name[4..]);
            if (d >= 0) return new RawTarget('P', d);
        }
        return null;
    }

    public enum Input { Button, Axis, Hat }

    /// <summary>One position of SDL's gamepad layout and the role it takes
    /// on a lettered wire: the Nintendo role on the two Switch wires, the
    /// Valve roles on the Valve wires and SInput's.</summary>
    public sealed record Position(string? Target, Input Input, int Index,
        string? NintendoRole, string? ValveRole, string? ValveAlternateRole = null)
    {
        public IEnumerable<string> Roles(bool valve)
        {
            if (!valve)
            {
                if (NintendoRole != null) yield return NintendoRole;
                yield break;
            }
            if (ValveRole != null) yield return ValveRole;
            if (ValveAlternateRole != null) yield return ValveAlternateRole;
        }
    }

    /// <summary>Where each position lands on a lettered wire, by placement:
    /// the south button to the south button, so an Xbox pad's A lands on a
    /// Switch pad's B. Misc 1 is one position with two gamepad targets, the
    /// Xbox pad's Share and the DualSense's mic button.</summary>
    public static readonly Position[] GamepadPositions =
    {
        new("ButtonA", Input.Button, 0, "ButtonB", "ButtonA"),
        new("ButtonB", Input.Button, 1, "ButtonA", "ButtonB"),
        new("ButtonX", Input.Button, 2, "ButtonY", "ButtonX"),
        new("ButtonY", Input.Button, 3, "ButtonX", "ButtonY"),
        new("LeftShoulder", Input.Button, 4, "LeftShoulder", "LeftShoulder"),
        new("RightShoulder", Input.Button, 5, "RightShoulder", "RightShoulder"),
        new("ButtonBack", Input.Button, 6, "ButtonBack", "ButtonBack"),
        new("ButtonStart", Input.Button, 7, "ButtonStart", "ButtonStart"),
        new("LeftThumbButton", Input.Button, 8, "LeftThumbButton", "LeftThumbButton"),
        new("RightThumbButton", Input.Button, 9, "RightThumbButton", "RightThumbButton"),
        new("ButtonGuide", Input.Button, 10, "ButtonGuide", "ButtonGuide"),
        new("ButtonShare", Input.Button, 11, "ButtonShare", "ButtonQuickAccess", "ButtonShare"),
        new("ButtonMute", Input.Button, 11, "ButtonShare", "ButtonQuickAccess", "ButtonShare"),
        new("RightPaddle", Input.Button, 12, "RightPaddle", "Paddle1", "RightGrip"),
        new("LeftPaddle", Input.Button, 13, "LeftPaddle", "Paddle2", "LeftGrip"),
        new("RightFunction", Input.Button, 14, null, "Paddle3"),
        new("LeftFunction", Input.Button, 15, null, "Paddle4"),
        new(null, Input.Button, 17, "ButtonC", null),
        new("LeftThumbAxisX", Input.Axis, 0, "LeftThumbAxisX", "LeftThumbAxisX"),
        new("LeftThumbAxisY", Input.Axis, 1, "LeftThumbAxisY", "LeftThumbAxisY"),
        new("LeftTrigger", Input.Axis, 2, "LeftTrigger", "LeftTrigger"),
        new("RightThumbAxisX", Input.Axis, 3, "RightThumbAxisX", "RightThumbAxisX"),
        new("RightThumbAxisY", Input.Axis, 4, "RightThumbAxisY", "RightThumbAxisY"),
        new("RightTrigger", Input.Axis, 5, "RightTrigger", "RightTrigger"),
        new("DPadUp", Input.Hat, 0, "DPadUp", "DPadUp"),
        new("DPadDown", Input.Hat, 0, "DPadDown", "DPadDown"),
        new("DPadLeft", Input.Hat, 0, "DPadLeft", "DPadLeft"),
        new("DPadRight", Input.Hat, 0, "DPadRight", "DPadRight"),
    };
}

/// <summary>A raw target: an axis slot ('A'), a button row ('B'), or a
/// direction of hat 0 ('P').</summary>
readonly record struct RawTarget(char Kind, int Index);

/// <summary>The category PadForge files a profile under, which decides how
/// a slot on it is mapped (HMaestroProfileCatalog.IsXboxProfile,
/// IsPlayStationProfile, IsNintendoProfile and IsKeyboardOrMouseProfile, at
/// bb59658c8). Every other profile is Extended.</summary>
enum Category { Xbox, PlayStation, Nintendo, Extended, KeyboardMouse }

/// <summary>How a route builds what it submits: the gamepad state of the
/// Xbox and PlayStation slots, the raw surface of the Nintendo and Extended
/// slots turned into gamepad state, a frame packed from the raw surface, or
/// gamepad state by name for an identity PadForge has no gamepad map for (a
/// keyboard or mouse, and the GameCube adapter), which HIDMaestro's encoder
/// reads by name.</summary>
enum RoutePath { Gamepad, Raw, Packed, Named }

/// <summary>An input of the plugged-in pad as PadForge names it in a
/// mapping: a button position ('B', "Button N"), an axis ('A', "Axis N",
/// PadForge's order LX LY LT RX RY RT) or a direction of the D-pad's POV
/// ('P', "POV 0 Up").</summary>
readonly record struct Source(char Kind, int Index)
{
    public bool IsNone => Kind == '\0';

    public override string ToString() => Kind switch
    {
        'B' => "Button " + Index,
        'A' => "Axis " + Index,
        'P' => "POV 0 " + Route.Directions[Index],
        _ => "-",
    };
}

/// <summary>PadForge's RawHidState as the box uses it: eight axes, 128
/// buttons and hat 0. A stick slot rests at 0, a trigger slot at
/// short.MinValue, a centered hat at -1.</summary>
sealed class RawSurface
{
    public readonly short[] Axes = new short[8];
    public readonly uint[] Buttons = new uint[4];
    public int Pov = -1;

    public void Clear()
    {
        Array.Clear(Axes);
        Array.Clear(Buttons);
        Pov = -1;
    }

    public bool Button(int i) => (uint)i < 128u && (Buttons[i >> 5] & (1u << (i & 31))) != 0;

    public void Press(int i) => Buttons[i >> 5] |= 1u << (i & 31);
}

/// <summary>Where each input of the plugged-in pad goes on one identity, by
/// PadForge's auto map (SettingsManager.CreateDefaultPadSetting at
/// bb59658c8), and what the identity is handed for a reading.
///
/// The auto map binds by the profile's category:
/// <list type="bullet">
/// <item>Xbox and PlayStation slots take gamepad state: the eleven standard
/// buttons, the D-pad from the POV, the six axes, and Misc 1 as the Xbox
/// pad's Share or the DualSense's mic button. A DualSense Edge takes the
/// paddles and the Fn buttons, and a PlayStation pad with a touchpad takes
/// the touchpad click from a source pad that has one.</item>
/// <item>Nintendo slots and the lettered Extended slots (the Valve wires
/// and SInput) take the raw surface by role (Wires.GamepadPositions): south
/// to south, so an Xbox pad's A presses a Switch pad's B. ZL and ZR press
/// at any pull, as the profile's trigger-click rows do in PadForge's Step 3
/// (TriggerClickActivationPercent). A Valve or SInput wire takes the
/// touchpad clicks from a source pad that has them.</item>
/// <item>Every other Extended slot takes the raw surface by position: the
/// source's Nth stick, trigger and button drive the slot's Nth.</item>
/// </list>
///
/// The raw surface is filled as PadForge's MapInputToExtendedRaw fills it
/// from those bindings (InputManager.Step3.UpdateOutputStates.cs 2459-2538,
/// the per-key branch), and handed to HIDMaestro as PadForge's
/// HMaestroVirtualController.BuildRawHidState builds the state (lines
/// 1404-1555). The Steam Deck and Steam Controller composites, the plain
/// Steam Controller and SInput get the frame PadForge's packers build
/// (ValveReportPackers.cs, SInputReportPacker.cs) through SubmitRawReport,
/// as PadForge's Step 5 sends it (InputManager.Step5.VirtualDevices.cs
/// 2432-2500).
///
/// One input the auto map would also bind is not read here: a source pad's
/// capacitive sensors, motion and touch positions. The packed frames carry
/// no touch and no motion.</summary>
sealed class Route
{
    /// <summary>The D-pad's directions in PadForge's order
    /// (SettingsManager.DPadDirections).</summary>
    public static readonly string[] Directions = { "Up", "Down", "Left", "Right" };

    /// <summary>The SDL button behind each PadForge position
    /// (SdlDeviceWrapper.GamepadButtonForPosition): the eleven standard
    /// buttons, Misc 1, the paddles, the touchpad click and Misc 2 to 6. The
    /// D-pad is not a position: PadForge reads it as POV 0.</summary>
    public static readonly int[] PositionSdl =
    {
        SdlButton.South, SdlButton.East, SdlButton.West, SdlButton.North,
        SdlButton.LeftShoulder, SdlButton.RightShoulder, SdlButton.Back, SdlButton.Start,
        SdlButton.LeftStick, SdlButton.RightStick, SdlButton.Guide, SdlButton.Misc1,
        SdlButton.RightPaddle1, SdlButton.LeftPaddle1, SdlButton.RightPaddle2, SdlButton.LeftPaddle2,
        SdlButton.Touchpad, SdlButton.Misc2, SdlButton.Misc3, SdlButton.Misc4, SdlButton.Misc5, SdlButton.Misc6,
    };

    public const int Positions = 22;

    /// <summary>The drawing target of each of the first eleven positions on
    /// a gamepad slot, the names PadForge's layouts give them.</summary>
    static readonly string[] StandardTargets =
    {
        "ButtonA", "ButtonB", "ButtonX", "ButtonY", "LeftShoulder", "RightShoulder",
        "ButtonBack", "ButtonStart", "LeftThumbButton", "RightThumbButton", "ButtonGuide",
    };

    static readonly HMButton[] StandardButtons =
    {
        HMButton.A, HMButton.B, HMButton.X, HMButton.Y, HMButton.LeftBumper, HMButton.RightBumper,
        HMButton.Back, HMButton.Start, HMButton.LeftStick, HMButton.RightStick, HMButton.Guide,
    };

    public string ProfileId { get; }
    public Category Category { get; }
    public RoutePath Path { get; }
    public Wires.Family Wire { get; }

    /// <summary>True when the route fills a raw surface, as PadForge's
    /// Nintendo and Extended slots do: the raw and packed paths.</summary>
    public bool HasRawSurface => Path is RoutePath.Raw or RoutePath.Packed;

    /// <summary>The raw surface's counts, as PadForge's
    /// SeedExtendedConfigFromProfile seeds them (PadViewModel.cs 531-588)
    /// and ExtendedSlotConfig clamps them. Zero on a gamepad slot.</summary>
    public int Sticks { get; }
    public int Triggers { get; }
    public int Povs { get; }
    public int ButtonCount { get; }
    public int AxisCount { get; }

    /// <summary>The rows the profile's layout calls trigger clicks
    /// (InputService.TriggerClickButtonMaskFrom).</summary>
    public int TriggerClickMask { get; }

    /// <summary>The packed frame's length, report ID included, or 0.</summary>
    public int PackedSize { get; }

    /// <summary>True when the packed frame goes out whole through
    /// SubmitRawExtendedReport, as PadForge's wrapper sends a frame for a
    /// profile that is always armed with a nonzero report ID
    /// (HMaestroVirtualController.cs 396-399 and 909-912). Otherwise it goes
    /// through SubmitRawReport, without its report ID when it has one.</summary>
    public bool PackedCarriesId { get; }

    readonly HMProfile _profile;
    readonly StateMapper? _gamepadAxes;
    readonly List<(Source Source, HMButton Button, string Target, int MinPads)> _gamepad = new();
    readonly bool _namedHat;
    readonly Source[] _axisSource = new Source[8];
    readonly bool[] _axisTrigger = new bool[8];
    readonly List<(Source Source, int MinPads)>[] _rows;
    readonly int[] _rowThreshold;
    readonly string?[] _rowTarget;
    readonly Source[] _pov = new Source[4];
    readonly IReadOnlyList<HMSimpleStick> _sticks = Array.Empty<HMSimpleStick>();
    readonly IReadOnlyList<HMSimpleTrigger> _triggers = Array.Empty<HMSimpleTrigger>();
    readonly Switch2Map? _switch2;
    readonly HMAxis _zlAxis = HMAxis.None, _zrAxis = HMAxis.None;
    readonly Packers.Kind _packer;
    // The raw path's fill: every declared axis at its rest, and the routes
    // to the declared axes the raw slots leave unwritten (FillRoutes).
    readonly (HMAxis Axis, float Value)[] _rest = Array.Empty<(HMAxis, float)>();
    readonly (string Slot, HMAxis Axis)[] _fillRoutes = Array.Empty<(string, HMAxis)>();
    // Each axis's last writer on the raw path, the fill's first, then the
    // slots' (AxisWriter).
    readonly AxisWriter[] _writers = Array.Empty<AxisWriter>();

    /// <summary>One write RawState makes to an axis each frame: the raw axis
    /// it reads (RawSlot, -1 for a fill route, which reads the pad itself and
    /// for ZL and ZR), the source pad's analog it carries by short name (lx,
    /// ly, lt, rx, ry, rt), null where no analog is bound, and whether it
    /// writes only 0 or 1, as a Switch 2 Pro's ZL and ZR do.</summary>
    readonly record struct AxisWriter(HMAxis Axis, int RawSlot, string? PadSlot, bool Digital);

    /// <summary>The source pad's analogs by short name, in the order of a
    /// Source's analog index.</summary>
    static readonly string[] PadSlots = { "lx", "ly", "lt", "rx", "ry", "rt" };

    // The feeder's scratch. One thread submits through a route.
    readonly Dictionary<HMAxis, float> _rawAxes = new();
    readonly RawSurface _raw = new();
    readonly byte[] _frame = new byte[64];
    uint _packet;

    public Route(HMProfile profile)
    {
        _profile = profile;
        ProfileId = profile.Id;
        Category = CategoryOf(profile);
        Wire = Wires.FamilyOf(ProfileId);
        _rows = Array.Empty<List<(Source, int)>>();
        _rowThreshold = Array.Empty<int>();
        _rowTarget = Array.Empty<string?>();

        if (Category is Category.Xbox or Category.PlayStation)
        {
            Path = RoutePath.Gamepad;
            _gamepadAxes = new StateMapper(profile);
            BuildGamepad();
            return;
        }
        if (Category == Category.KeyboardMouse || Withheld(ProfileId))
        {
            Path = RoutePath.Named;
            _gamepadAxes = new StateMapper(profile);
            BuildNamed();
            _namedHat = true;
            return;
        }

        // SeedExtendedConfigFromProfile: triggers to zero first, then the
        // sticks, then the triggers against what the sticks left of the
        // eight axes, as the setters clamp them (ExtendedSlotConfig.cs
        // 19-54).
        int sticks = Math.Clamp(profile.StickCount, 0, 4);
        int triggers = Math.Clamp(profile.TriggerCount, 0, 8 - 2 * sticks);
        int povs = profile.HasHat ? 1 : 0;
        int buttons = Math.Clamp(profile.ButtonCount, 0, 128);
        // A Nintendo pad's lettered count is the rows its wire role-maps.
        if (Wire is Wires.Family.SwitchPro or Wires.Family.Switch2Pro)
            buttons = Wires.ButtonTable(ProfileId).Length;
        // A Valve pad's descriptor declares next to nothing, and its wire
        // table is the authority.
        if (Wires.UsesValveRoles(ProfileId))
        {
            sticks = 2;
            triggers = 2;
            povs = Wires.DPadIsHat(ProfileId) ? 1 : 0;
            buttons = Wires.ButtonTable(ProfileId).Length;
        }
        Sticks = sticks;
        Triggers = triggers;
        Povs = povs;
        ButtonCount = buttons;
        AxisCount = Math.Min(sticks * 2 + triggers, 8);
        for (int i = 0; i < AxisCount; i++) _axisTrigger[i] = IsTriggerSlot(i);
        TriggerClickMask = TriggerClickMaskFrom(profile.Layout);
        _rows = new List<(Source, int)>[buttons];
        for (int i = 0; i < buttons; i++) _rows[i] = new List<(Source, int)>();
        _rowThreshold = new int[buttons];
        // MapInputToExtendedRaw's threshold: a trigger-click row presses at
        // any pull (0), every other row at the axis-to-button default, 50.
        // The shift is C#'s on an int, as PadForge writes it.
        for (int i = 0; i < buttons; i++) _rowThreshold[i] = (TriggerClickMask & (1 << i)) != 0 ? 0 : 50;
        _rowTarget = new string?[buttons];

        if (!Wires.IsLettered(ProfileId)) MapByPosition();
        else MapGamepadPositions(Wires.UsesValveRoles(ProfileId));

        if (Wires.UsesValveRoles(ProfileId))
        {
            // The trackpads: a one-pad source clicks the left pad, a
            // two-pad source both. The clicks are the gamepad buttons at
            // positions 16 and 17 (SettingsManager, the Valve automap).
            MapValve("LeftTouchpadClick", new Source('B', 16), 1);
            MapValve("RightTouchpadClick", new Source('B', 17), 2);
        }

        if (Wires.IsLettered(ProfileId))
            for (int i = 0; i < buttons; i++) _rowTarget[i] = Wires.ButtonTable(ProfileId)[i];
        else
            NameRowsByLayout();

        _sticks = profile.Sticks;
        _triggers = profile.Triggers;
        var gamepadRule = new StateMapper(profile);
        _rest = gamepadRule.Rest;
        _switch2 = Wire == Wires.Family.Switch2Pro ? new Switch2Map(ProfileId) : null;
        if (_switch2 != null)
        {
            // HMaestroVirtualController resolves ZL and ZR's axes by role
            // and writes them each frame (lines 369-377 and 1522-1529).
            _zlAxis = gamepadRule.LeftTriggerAxis;
            _zrAxis = gamepadRule.RightTriggerAxis;
        }

        _packer = Packers.For(ProfileId);
        if (_packer != Packers.Kind.None)
        {
            Path = RoutePath.Packed;
            PackedSize = Packers.Size(_packer);
            var ext = profile.ExtendedReport;
            PackedCarriesId = ext != null && ext.AlwaysArmed && ext.ReportIdByte != 0;
            return;
        }
        Path = RoutePath.Raw;
        var slots = LastWriters(SlotWriters());
        _fillRoutes = FillRoutes(profile, gamepadRule, slots);
        _writers = LastWriters(_fillRoutes.Select(r => new AxisWriter(r.Axis, -1, r.Slot, false)))
            .Concat(slots).ToArray();
    }

    /// <summary>Where the raw path sends a reading's analogs on the declared
    /// axes its slots leave unwritten (RawState): the gamepad rule's routes
    /// to those axes from the analogs no slot carries, and the left stick's X
    /// to a wheel's steering axis when the gamepad rule does not reach it.
    /// An analog a slot carries goes nowhere else, so one control never moves
    /// two axes, except a wheel's steering. The steering axis is the one the
    /// layout names for the wheel, and X where it names none, as PadForge's
    /// recorder finds it (RecorderService.IsVirtualWheelSteeringRow).</summary>
    (string Slot, HMAxis Axis)[] FillRoutes(HMProfile profile, StateMapper gamepadRule, List<AxisWriter> slots)
    {
        var written = new HashSet<HMAxis>(slots.Select(w => w.Axis));
        var carried = new HashSet<string>(slots.Where(w => w.PadSlot != null).Select(w => w.PadSlot!));
        var declared = new HashSet<HMAxis>(_rest.Select(r => r.Axis));
        var routes = gamepadRule.Routes()
            .Where(r => declared.Contains(r.Axis) && !written.Contains(r.Axis) && !carried.Contains(r.Slot))
            .ToList();
        if (string.Equals(profile.Type, "wheel", StringComparison.OrdinalIgnoreCase))
        {
            var wheel = profile.AsWheel()?.Wheel.Axis ?? HMAxis.None;
            if (wheel == HMAxis.None) wheel = HMAxis.X;
            if (declared.Contains(wheel) && !written.Contains(wheel) && !routes.Any(r => r.Axis == wheel))
                routes.Insert(0, ("lx", wheel));
        }
        return routes.ToArray();
    }

    /// <summary>The category PadForge files a profile under.</summary>
    public static Category CategoryOf(HMProfile p)
    {
        static bool Has(string? s, string token) =>
            !string.IsNullOrEmpty(s) && s.Contains(token, StringComparison.OrdinalIgnoreCase);
        string vendor = p.Vendor ?? "";
        if (vendor.StartsWith("Microsoft", StringComparison.OrdinalIgnoreCase) && (Has(p.Name, "Xbox") || Has(p.Id, "xbox")))
            return Category.Xbox;
        if (vendor.StartsWith("Sony", StringComparison.OrdinalIgnoreCase)
            && (Has(p.Name, "DualShock") || Has(p.Name, "DualSense") || Has(p.Id, "dualshock") || Has(p.Id, "dualsense")))
            return Category.PlayStation;
        if (p.Id is "switch-pro" or "switch-pro-usb" or "switch2-pro-controller" or "switch2-pro-controller-composite")
            return Category.Nintendo;
        if (string.Equals(p.Type, "keyboard", StringComparison.OrdinalIgnoreCase)
            || string.Equals(p.Type, "mouse", StringComparison.OrdinalIgnoreCase))
            return Category.KeyboardMouse;
        return Category.Extended;
    }

    /// <summary>HMaestroProfileCatalog.ReportCarriesTouchpad: every
    /// PlayStation preset but the DualShock 3's.</summary>
    static bool ReportCarriesTouchpad(string id) => !id.StartsWith("dualshock-3", StringComparison.OrdinalIgnoreCase);

    /// <summary>The gamepad slot's auto map: the eleven standard buttons,
    /// the D-pad from the POV and the six axes, then the Misc 1 rules and
    /// the PlayStation touchpad.</summary>
    void BuildGamepad()
    {
        for (int i = 0; i < StandardButtons.Length; i++)
            _gamepad.Add((new Source('B', i), StandardButtons[i], StandardTargets[i], 0));
        var misc1 = new Source('B', 11);
        if (Category == Category.Xbox)
            _gamepad.Add((misc1, HMButton.Share, "ButtonShare", 0));
        if (Category == Category.PlayStation && ProfileId.StartsWith("dualsense", StringComparison.OrdinalIgnoreCase))
        {
            // HMaestroVirtualController.MapButtons: MicMute rides Misc1, the
            // Edge's Fn pair the second paddle pair.
            _gamepad.Add((misc1, HMButton.Misc1, "ButtonMute", 0));
            if (ProfileId.StartsWith("dualsense-edge", StringComparison.OrdinalIgnoreCase))
            {
                _gamepad.Add((new Source('B', 12), HMButton.RightPaddle, "RightPaddle", 0));
                _gamepad.Add((new Source('B', 13), HMButton.LeftPaddle, "LeftPaddle", 0));
                _gamepad.Add((new Source('B', 14), HMButton.RightPaddle2, "RightFunction", 0));
                _gamepad.Add((new Source('B', 15), HMButton.LeftPaddle2, "LeftFunction", 0));
            }
        }
        // The touchpad click, from a source pad that has a touchpad
        // ("Touchpad 0 Click", SDL's touchpad button).
        if (Category == Category.PlayStation && ReportCarriesTouchpad(ProfileId))
            _gamepad.Add((new Source('B', 16), HMButton.Touchpad, "TouchpadClick", 1));
    }

    /// <summary>The profiles PadForge withholds from its pickers
    /// (HMaestroProfileCatalog.WithheldProfileIds): the Wii U GameCube
    /// adapter, whose descriptor declares nothing a raw slot binds.</summary>
    static bool Withheld(string id) => string.Equals(id, "gamecube-adapter", StringComparison.OrdinalIgnoreCase);

    /// <summary>Gamepad state by name, the state the box sent every identity
    /// before it took PadForge's auto map. A keyboard or mouse profile is
    /// PadForge's Keyboard + Mouse slot, which takes keys, not gamepad state,
    /// and PadForge has no slot for a withheld profile. HIDMaestro's encoder
    /// reads these names (the GameCube adapter's port 1). Misc 1 goes as
    /// HMButton.Misc1.</summary>
    void BuildNamed()
    {
        for (int i = 0; i < StandardButtons.Length; i++)
            _gamepad.Add((new Source('B', i), StandardButtons[i], StandardTargets[i], 0));
        _gamepad.Add((new Source('B', 16), HMButton.Touchpad, "TouchpadClick", 0));
        _gamepad.Add((new Source('B', 11), HMButton.Misc1, "ButtonShare", 0));
        _gamepad.Add((new Source('B', 13), HMButton.LeftPaddle, "LeftPaddle", 0));
        _gamepad.Add((new Source('B', 12), HMButton.RightPaddle, "RightPaddle", 0));
        _gamepad.Add((new Source('B', 15), HMButton.LeftPaddle2, "LeftFunction", 0));
        _gamepad.Add((new Source('B', 14), HMButton.RightPaddle2, "RightFunction", 0));
    }

    /// <summary>The unlettered Extended auto map: stick g of the slot from
    /// the source's stick g, trigger t from trigger t, button row b from
    /// position b, and the hat from POV 0 (SettingsManager, the positional
    /// branch). An SDL gamepad has two sticks, two triggers and positions 0
    /// to 21.</summary>
    void MapByPosition()
    {
        ComputeAxisLayout(Sticks, Triggers, out int[] slotX, out int[] slotY, out int[] slotTrig);
        const int sourceInterleave = 2;
        for (int g = 0; g < slotX.Length; g++)
        {
            int sx = g < sourceInterleave ? g * 3 : sourceInterleave * 3 + (g - sourceInterleave) * 2;
            if (sx is >= 0 and < 6) BindAxis(slotX[g], new Source('A', sx));
            if (sx + 1 is >= 0 and < 6) BindAxis(slotY[g], new Source('A', sx + 1));
        }
        for (int t = 0; t < slotTrig.Length; t++)
        {
            int st = t < sourceInterleave ? t * 3 + 2 : -1;
            if (st >= 0) BindAxis(slotTrig[t], new Source('A', st));
        }
        for (int b = 0; b < ButtonCount && b < Positions; b++) BindRow(b, new Source('B', b), 0);
        if (Povs > 0)
            for (int d = 0; d < 4; d++) _pov[d] = new Source('P', d);
    }

    /// <summary>MapGamepadPositions: each position, read where SDL's order
    /// puts it, lands on every role of its own the wire has.</summary>
    void MapGamepadPositions(bool valve)
    {
        foreach (var position in Wires.GamepadPositions)
        {
            var source = position.Input switch
            {
                Wires.Input.Axis => new Source('A', position.Index),
                Wires.Input.Hat => new Source('P', Array.IndexOf(Directions, position.Target![4..])),
                _ => new Source('B', position.Index),
            };
            foreach (string role in position.Roles(valve))
                if (Wires.ToRaw(role, ProfileId) is { } raw) Bind(raw, source);
        }
    }

    void MapValve(string role, Source source, int minPads)
    {
        int i = Wires.IndexOf(ProfileId, role);
        if (i >= 0) BindRow(i, source, minPads);
    }

    void Bind(RawTarget raw, Source source)
    {
        switch (raw.Kind)
        {
            case 'A': BindAxis(raw.Index, source); break;
            case 'B': BindRow(raw.Index, source, 0); break;
            case 'P': _pov[raw.Index] = source; break;
        }
    }

    void BindAxis(int slot, Source source)
    {
        // A mapping past the slot's axes is kept by PadForge and never read.
        if ((uint)slot < (uint)AxisCount) _axisSource[slot] = source;
    }

    /// <summary>A row's binding. A plain one replaces what the row had, as
    /// SetRawMapping does. One that holds only for a source pad with enough
    /// touchpads is kept beside it, and the latest that holds wins.</summary>
    void BindRow(int row, Source source, int minPads)
    {
        if ((uint)row >= (uint)ButtonCount) return;
        if (minPads == 0) _rows[row].Clear();
        _rows[row].Add((source, minPads));
    }

    /// <summary>The rows of an unlettered profile, named for the drawing by
    /// the role the profile's own layout gives the descriptor button the row
    /// lands on (bit b to ButtonMap[b], or b), else, for the eleven standard
    /// positions, by the position.</summary>
    void NameRowsByLayout()
    {
        var roles = new Dictionary<int, string>();
        if (_profile.Layout is HMGamepadLayout g)
            foreach (var list in new[] { g.FaceButtons, g.ShoulderButtons, g.SystemButtons, g.ExtraButtons })
                foreach (var b in list)
                    if (b != null && RoleTarget(b.Role) is { } t) roles.TryAdd(b.ButtonIndex, t);
        int[]? map = _profile.ButtonMap;
        for (int row = 0; row < _rowTarget.Length; row++)
        {
            if (row >= 32) break;
            int index = map != null && row < map.Length ? map[row] : row;
            if (index < 0) continue;
            _rowTarget[row] = roles.TryGetValue(index, out var t) ? t
                : roles.Count == 0 && row < StandardTargets.Length ? StandardTargets[row]
                : null;
        }
    }

    static string? RoleTarget(HMButtonRole role) => role switch
    {
        HMButtonRole.FaceA or HMButtonRole.FaceCross => "ButtonA",
        HMButtonRole.FaceB or HMButtonRole.FaceCircle => "ButtonB",
        HMButtonRole.FaceX or HMButtonRole.FaceSquare => "ButtonX",
        HMButtonRole.FaceY or HMButtonRole.FaceTriangle => "ButtonY",
        HMButtonRole.LeftBumper => "LeftShoulder",
        HMButtonRole.RightBumper => "RightShoulder",
        HMButtonRole.LeftStickClick => "LeftThumbButton",
        HMButtonRole.RightStickClick => "RightThumbButton",
        HMButtonRole.Back or HMButtonRole.View or HMButtonRole.Share => "ButtonBack",
        HMButtonRole.Start or HMButtonRole.Options or HMButtonRole.Menu => "ButtonStart",
        HMButtonRole.Guide or HMButtonRole.Home or HMButtonRole.Ps or HMButtonRole.Xbox => "ButtonGuide",
        HMButtonRole.Capture => "ButtonShare",
        HMButtonRole.Mute => "ButtonMute",
        HMButtonRole.Misc1 => "ButtonC",
        _ => null,
    };

    /// <summary>InputService.TriggerClickButtonMaskFrom: the rows the
    /// layout gives the LeftTriggerClick and RightTriggerClick roles.</summary>
    static int TriggerClickMaskFrom(HMLayout? layout)
    {
        if (layout is not HMGamepadLayout gp) return 0;
        int mask = 0;
        foreach (var list in new[] { gp.FaceButtons, gp.ShoulderButtons, gp.SystemButtons, gp.ExtraButtons })
        {
            if (list == null) continue;
            foreach (var b in list)
                if (b != null && b.Role is HMButtonRole.LeftTriggerClick or HMButtonRole.RightTriggerClick
                    && b.ButtonIndex >= 0 && b.ButtonIndex < 32)
                    mask |= 1 << b.ButtonIndex;
        }
        return mask;
    }

    /// <summary>ExtendedSlotConfig.ComputeAxisLayout (ExtendedSlotConfig.cs
    /// 187-210): the raw axis of each stick's X and Y and of each trigger.
    /// Sticks and triggers interleave as X, Y, trigger while both last, then
    /// the remaining sticks take pairs and the remaining triggers one axis
    /// each.</summary>
    public static void ComputeAxisLayout(int sticks, int triggers, out int[] x, out int[] y, out int[] trig)
    {
        x = new int[sticks];
        y = new int[sticks];
        trig = new int[triggers];
        int interleave = Math.Min(sticks, triggers);
        for (int g = 0; g < interleave; g++)
        {
            x[g] = g * 3;
            y[g] = g * 3 + 1;
            trig[g] = g * 3 + 2;
        }
        int offset = interleave * 3;
        for (int i = interleave; i < sticks; i++)
        {
            x[i] = offset;
            y[i] = offset + 1;
            offset += 2;
        }
        for (int i = interleave; i < triggers; i++) trig[i] = offset++;
    }

    /// <summary>CustomControllerLayout.IsTriggerSlot.</summary>
    bool IsTriggerSlot(int axis)
    {
        if (axis < 0) return false;
        int interleave = Math.Min(Sticks, Triggers);
        if (axis < interleave * 3) return axis % 3 == 2;
        int trailingStickEnd = interleave * 3 + Math.Max(0, Sticks - interleave) * 2;
        if (axis < trailingStickEnd) return false;
        return axis < trailingStickEnd + Math.Max(0, Triggers - interleave);
    }

    // Reading the source pad

    static bool Held(in PadInput p, int position) =>
        (uint)position < Positions && (p.Buttons & (1u << PositionSdl[position])) != 0;

    /// <summary>An axis as PadForge's CustomInputState holds it, 0 to 65535:
    /// a stick shifted by 32768, a trigger scaled from 0 to 32767
    /// (SdlDeviceWrapper.ReadSnapshotControls).</summary>
    static int AxisValue(in PadInput p, int axis) => axis switch
    {
        0 => p.LeftX + 32768,
        1 => p.LeftY + 32768,
        2 => (int)(Math.Max((int)p.LeftTrigger, 0) * 65535L / 32767),
        3 => p.RightX + 32768,
        4 => p.RightY + 32768,
        5 => (int)(Math.Max((int)p.RightTrigger, 0) * 65535L / 32767),
        _ => 0,
    };

    /// <summary>The D-pad as PadForge's POV 0: SdlDeviceWrapper.
    /// DpadToCentidegrees.</summary>
    static int DpadPov(in PadInput p)
    {
        bool up = (p.Buttons & (1u << SdlButton.DpadUp)) != 0;
        bool down = (p.Buttons & (1u << SdlButton.DpadDown)) != 0;
        bool left = (p.Buttons & (1u << SdlButton.DpadLeft)) != 0;
        bool right = (p.Buttons & (1u << SdlButton.DpadRight)) != 0;
        if (up && right) return 4500;
        if (right && down) return 13500;
        if (down && left) return 22500;
        if (left && up) return 31500;
        if (up) return 0;
        if (right) return 9000;
        if (down) return 18000;
        if (left) return 27000;
        return -1;
    }

    /// <summary>Step 3's IsPovDirectionActive, for Up, Down, Left and
    /// Right.</summary>
    static bool PovActive(int pov, int direction) => pov >= 0 && direction switch
    {
        0 => pov >= 29250 || pov <= 6750,
        1 => pov >= 11250 && pov <= 24750,
        2 => pov >= 20250 && pov <= 33750,
        3 => pov >= 2250 && pov <= 15750,
        _ => false,
    };

    /// <summary>Step 3's DirectionToContinuousPov.</summary>
    static int ContinuousPov(bool up, bool down, bool left, bool right)
    {
        if (up && right) return 4500;
        if (right && down) return 13500;
        if (down && left) return 22500;
        if (left && up) return 31500;
        if (up) return 0;
        if (right) return 9000;
        if (down) return 18000;
        if (left) return 27000;
        return -1;
    }

    /// <summary>Whether a source presses a target, as Step 3's
    /// MapToButtonPressedSingle reads it: a button as it is, an axis past
    /// the threshold percent of its range (0 is any nonzero value), a POV
    /// direction by its sector.</summary>
    static bool Pressed(in PadInput p, Source s, int thresholdPercent, int pov) => s.Kind switch
    {
        'B' => Held(p, s.Index),
        'A' => AxisValue(p, s.Index) > (int)(Math.Max(thresholdPercent, 0) / 100.0 * 65535),
        'P' => PovActive(pov, s.Index),
        _ => false,
    };

    /// <summary>A stick read into a raw axis slot: MapToThumbAxisSingle's
    /// shift to signed.</summary>
    static short Signed(in PadInput p, Source s) =>
        s.Kind == 'A' ? (short)Math.Clamp(AxisValue(p, s.Index) - 32768, short.MinValue, short.MaxValue) : (short)0;

    Source RowSource(int row, int pads)
    {
        var list = _rows[row];
        for (int i = list.Count - 1; i >= 0; i--)
            if (pads >= list[i].MinPads) return list[i].Source;
        return default;
    }

    /// <summary>MapInputToExtendedRaw from the bindings: each axis slot
    /// (an unmapped trigger slot rests at short.MinValue, an unmapped stick
    /// at 0), each button row at its threshold, and hat 0 from its four
    /// directions.</summary>
    public void Evaluate(in PadInput p, RawSurface raw)
    {
        raw.Clear();
        int pov = DpadPov(p);
        for (int i = 0; i < AxisCount; i++)
        {
            var s = _axisSource[i];
            raw.Axes[i] = s.IsNone ? (_axisTrigger[i] ? short.MinValue : (short)0) : Signed(p, s);
        }
        int pads = p.Touchpads;
        for (int i = 0; i < ButtonCount; i++)
        {
            var s = RowSource(i, pads);
            if (!s.IsNone && Pressed(p, s, _rowThreshold[i], pov)) raw.Press(i);
        }
        if (Povs > 0)
            raw.Pov = ContinuousPov(Pressed(p, _pov[0], 50, pov), Pressed(p, _pov[1], 50, pov),
                Pressed(p, _pov[2], 50, pov), Pressed(p, _pov[3], 50, pov));
    }

    static HMHat MapHat(bool up, bool down, bool left, bool right)
    {
        if (up && right) return HMHat.NorthEast;
        if (up && left) return HMHat.NorthWest;
        if (down && right) return HMHat.SouthEast;
        if (down && left) return HMHat.SouthWest;
        if (up) return HMHat.North;
        if (down) return HMHat.South;
        if (left) return HMHat.West;
        if (right) return HMHat.East;
        return HMHat.None;
    }

    /// <summary>BuildRawHidState's hat: the octant of POV 0.</summary>
    static HMHat Octant(int pov) => pov < 0 ? HMHat.None : (((pov + 2250) / 4500) % 8) switch
    {
        0 => HMHat.North,
        1 => HMHat.NorthEast,
        2 => HMHat.East,
        3 => HMHat.SouthEast,
        4 => HMHat.South,
        5 => HMHat.SouthWest,
        6 => HMHat.West,
        _ => HMHat.NorthWest,
    };

    /// <summary>The gamepad state of an Xbox, PlayStation, keyboard or mouse
    /// slot.</summary>
    HMGamepadState GamepadState(in PadInput p)
    {
        int pov = DpadPov(p);
        var buttons = HMButton.None;
        foreach (var (source, button, _, minPads) in _gamepad)
            if (p.Touchpads >= minPads && Pressed(p, source, 50, pov)) buttons |= button;
        HMHat hat = _namedHat
            ? MapHat((p.Buttons & (1u << SdlButton.DpadUp)) != 0, (p.Buttons & (1u << SdlButton.DpadDown)) != 0,
                (p.Buttons & (1u << SdlButton.DpadLeft)) != 0, (p.Buttons & (1u << SdlButton.DpadRight)) != 0)
            : MapHat(PovActive(pov, 0), PovActive(pov, 1), PovActive(pov, 2), PovActive(pov, 3));
        return _gamepadAxes!.Map(p, buttons, hat);
    }

    /// <summary>HMaestroVirtualController.BuildRawHidState: the raw rows'
    /// bits 0 to 31 as the buttons, the hat from POV 0's octant, and each
    /// stick and trigger slot on the axis the profile declares for it, past
    /// the named trigger pair on the axis the descriptor gave it. A Switch 2
    /// Pro takes its buttons by name, its hat from the D-pad rows, and ZL and
    /// ZR as 0 or 1 on their axes.
    ///
    /// One change from PadForge: each frame starts with every declared axis
    /// as PadForge's gamepad path sets it (StateMapper, lines 330-427 and
    /// 1021-1052), where PadForge starts from an empty set (line 1495), and
    /// the slots then write over the axes they carry. HIDMaestro lists only
    /// whole X and Y pairs as sticks (HMProfile.GetSimpleSticks), so a
    /// wheel's steering axis, a rudder or a shifter's axes belong to no slot.
    /// PadForge cannot bind them (RecorderService.IsVirtualWheelSteeringRow:
    /// "a wheel whose axis is on none of them has no such row"), and an axis
    /// the state lacks goes out at its minimum, so from an empty set a
    /// Driving Force rests turned full left and never steers. Here the left
    /// stick steers it, by the XInput convention the gamepad path falls back
    /// to.</summary>
    HMGamepadState RawState(in PadInput p, RawSurface raw)
    {
        static float ToHm(short v) => (v + 32768f) / 65535f;
        short Ax(int i) => (uint)i < (uint)raw.Axes.Length ? raw.Axes[i] : (short)0;

        var buttons = (HMButton)raw.Buttons[0];
        var hat = Octant(raw.Pov);
        bool zl = false, zr = false;
        if (_switch2 != null)
        {
            _switch2.Read(raw, out buttons, out bool up, out bool down, out bool left, out bool right, out zl, out zr);
            hat = MapHat(up, down, left, right);
        }

        _rawAxes.Clear();
        foreach (var (axis, value) in _rest) _rawAxes[axis] = value;
        foreach (var (slot, axis) in _fillRoutes) _rawAxes[axis] = StateMapper.Value(p, slot);
        int sticksToWrite = Math.Min(Sticks, _sticks.Count);
        for (int g = 0; g < sticksToWrite; g++)
        {
            int xi = StickSlot(g), yi = xi >= 0 ? xi + 1 : -1;
            if (_sticks[g].XAxis != HMAxis.None && xi >= 0) _rawAxes[_sticks[g].XAxis] = ToHm(Ax(xi));
            if (_sticks[g].YAxis != HMAxis.None && yi >= 0) _rawAxes[_sticks[g].YAxis] = ToHm(Ax(yi));
        }
        for (int g = 0; g < Triggers; g++)
        {
            int ti = TriggerSlot(g);
            if (ti < 0) continue;
            HMAxis axis = TriggerAxis(g);
            if (axis != HMAxis.None) _rawAxes[axis] = ToHm(Ax(ti));
        }
        if (_switch2 != null)
        {
            if (_zlAxis != HMAxis.None) _rawAxes[_zlAxis] = zl ? 1f : 0f;
            if (_zrAxis != HMAxis.None) _rawAxes[_zrAxis] = zr ? 1f : 0f;
        }
        return new HMGamepadState { Axes = _rawAxes, Buttons = buttons, Hat = hat };
    }

    /// <summary>The raw axis that carries stick <paramref name="g"/>'s X, its
    /// Y next to it, or -1: ExtendedSlotConfig.ComputeAxisLayout's
    /// interleave, as BuildRawHidState replicates it (lines 1425-1434).</summary>
    int StickSlot(int g)
    {
        int il = Math.Min(Sticks, Triggers);
        return g < il ? g * 3 : g < Sticks ? il * 3 + (g - il) * 2 : -1;
    }

    /// <summary>The raw axis that carries trigger <paramref name="g"/>, or
    /// -1.</summary>
    int TriggerSlot(int g)
    {
        int il = Math.Min(Sticks, Triggers);
        return g < il ? g * 3 + 2 : g < Triggers ? il * 3 + Math.Max(0, Sticks - il) * 2 + (g - il) : -1;
    }

    /// <summary>The axis trigger <paramref name="g"/> is written to: the
    /// profile's own, or past them the declared one (lines 1515-1517).</summary>
    HMAxis TriggerAxis(int g) => g < _triggers.Count ? _triggers[g].Axis : DeclaredAxisAt(Sticks, Triggers, g);

    /// <summary>The raw slots' writes in RawState's order, bound or not, as
    /// an unbound slot writes its rest: the sticks, the triggers, then ZL
    /// and ZR, which the trigger rows press.</summary>
    List<AxisWriter> SlotWriters()
    {
        var list = new List<AxisWriter>();
        string? Pad(int rawSlot) =>
            (uint)rawSlot < (uint)AxisCount && _axisSource[rawSlot].Kind == 'A' ? PadSlots[_axisSource[rawSlot].Index] : null;
        for (int g = 0; g < Math.Min(Sticks, _sticks.Count); g++)
        {
            int xi = StickSlot(g);
            if (xi < 0) continue;
            if (_sticks[g].XAxis != HMAxis.None) list.Add(new(_sticks[g].XAxis, xi, Pad(xi), false));
            if (_sticks[g].YAxis != HMAxis.None) list.Add(new(_sticks[g].YAxis, xi + 1, Pad(xi + 1), false));
        }
        for (int g = 0; g < Triggers; g++)
        {
            int ti = TriggerSlot(g);
            if (ti < 0) continue;
            var axis = TriggerAxis(g);
            if (axis != HMAxis.None) list.Add(new(axis, ti, Pad(ti), false));
        }
        if (_zlAxis != HMAxis.None) list.Add(new(_zlAxis, -1, "lt", true));
        if (_zrAxis != HMAxis.None) list.Add(new(_zrAxis, -1, "rt", true));
        return list;
    }

    /// <summary>Each axis's last writer, in the order of those last writes:
    /// what the host reads when every write lands in this order.</summary>
    static List<AxisWriter> LastWriters(IEnumerable<AxisWriter> writes)
    {
        var all = writes.ToList();
        var last = new List<AxisWriter>();
        for (int i = 0; i < all.Count; i++)
        {
            bool overwritten = false;
            for (int j = i + 1; j < all.Count && !overwritten; j++)
                overwritten = all[j].Axis == all[i].Axis;
            if (!overwritten) last.Add(all[i]);
        }
        return last;
    }

    static readonly HMAxis[] TriggerPool = { HMAxis.Rx, HMAxis.Ry, HMAxis.Slider, HMAxis.Dial };

    /// <summary>HMaestroVirtualController.DeclaredAxisAt: the usage of a
    /// trigger past the profile's named pair.</summary>
    static HMAxis DeclaredAxisAt(int sticks, int triggers, int t)
    {
        bool rxUsed = sticks >= 3, ryUsed = sticks >= 3;
        bool sliderUsed = sticks >= 4, dialUsed = sticks >= 4;
        int index = 0;
        foreach (HMAxis candidate in TriggerPool)
        {
            bool taken = candidate switch
            {
                HMAxis.Rx => rxUsed,
                HMAxis.Ry => ryUsed,
                HMAxis.Slider => sliderUsed,
                _ => dialUsed,
            };
            if (taken) continue;
            if (index == t) return candidate;
            index++;
        }
        return (t - index) switch
        {
            0 => HMAxis.Vbrx,
            1 => HMAxis.Vbry,
            2 => HMAxis.Vbrz,
            _ => HMAxis.Vno,
        };
    }

    /// <summary>The state for one reading, on every path but the packed one.
    /// It uses the route's scratch, so one thread calls it.</summary>
    public HMGamepadState State(in PadInput p)
    {
        if (Path is RoutePath.Gamepad or RoutePath.Named) return GamepadState(p);
        Evaluate(p, _raw);
        return RawState(p, _raw);
    }

    /// <summary>The packed frame for one reading, report ID first, into the
    /// route's own buffer. The packet number and the clock come from the
    /// caller.</summary>
    public ReadOnlySpan<byte> Pack(in PadInput p, uint packetNumber, uint micros)
    {
        Evaluate(p, _raw);
        Packers.Pack(_packer, _raw, packetNumber, micros, _frame);
        return _frame.AsSpan(0, PackedSize);
    }

    /// <summary>Hands one reading to the controller by the route's path:
    /// gamepad state, or the packed frame through the raw submit PadForge's
    /// wrapper picks. A packed frame carries a packet number and a clock,
    /// which <paramref name="frozen"/> holds at zero, as PadForge's own
    /// gate packs a frame to compare it (Step 5, EveryPassFrameGate).</summary>
    public void Submit(HMController controller, in PadInput p, bool frozen = false)
    {
        if (Path != RoutePath.Packed)
        {
            controller.SubmitState(State(p));
            return;
        }
        var frame = Pack(p, frozen ? 0u : unchecked(_packet++), frozen ? 0u : Packers.MicrosNow());
        if (PackedCarriesId) controller.SubmitRawExtendedReport(frame);
        // SInput's report 0x01 goes as its 63 data bytes, the form
        // SubmitRawReport takes for a report with an ID. The Valve frames
        // have no report ID and go whole.
        else if (_packer == Packers.Kind.SInput) controller.SubmitRawReport(frame[1..]);
        else controller.SubmitRawReport(frame);
    }

    // What the page draws

    /// <summary>The drawing targets a reading presses on this identity:
    /// each binding whose source is held, by the target the route gives it,
    /// and the D-pad's directions as the identity sends them. Safe to call
    /// from any thread.</summary>
    public List<string> Lit(in PadInput p)
    {
        var lit = new List<string>();
        void Add(string? target)
        {
            if (target != null && !lit.Contains(target)) lit.Add(target);
        }
        int pov = DpadPov(p);
        if (Path is RoutePath.Gamepad or RoutePath.Named)
        {
            foreach (var (source, _, target, minPads) in _gamepad)
                if (p.Touchpads >= minPads && Pressed(p, source, 50, pov)) Add(target);
            // The D-pad directions in SDL's order from DpadUp: up, down,
            // left, right, the order of Directions.
            for (int d = 0; d < 4; d++)
            {
                bool on = _namedHat
                    ? (p.Buttons & (1u << (SdlButton.DpadUp + d))) != 0
                    : PovActive(pov, d);
                if (on) Add("DPad" + Directions[d]);
            }
            return lit;
        }
        var raw = new RawSurface();
        Evaluate(p, raw);
        for (int i = 0; i < ButtonCount; i++)
            if (raw.Button(i)) Add(_rowTarget[i]);
        if (Povs > 0 && raw.Pov >= 0)
            for (int d = 0; d < 4; d++)
                if (PovActive(raw.Pov, d)) Add("DPad" + Directions[d]);
        return lit;
    }

    /// <summary>The drawing targets this identity has, in the order its
    /// bindings or rows list them, with the D-pad where the identity has
    /// one.</summary>
    public List<string> Targets()
    {
        var list = new List<string>();
        void Add(string? target)
        {
            if (target != null && !list.Contains(target)) list.Add(target);
        }
        if (Path is RoutePath.Gamepad or RoutePath.Named)
        {
            foreach (var g in _gamepad) Add(g.Target);
            foreach (var d in Directions) Add("DPad" + d);
            return list;
        }
        foreach (var t in _rowTarget) Add(t);
        if (Povs > 0)
            foreach (var d in Directions) Add("DPad" + d);
        return list;
    }

    /// <summary>The sticks and triggers the identity carries, as the page's
    /// pose has them: sticks -1 to 1 with up positive, triggers 0 to 1. An
    /// analog the identity does not carry reads at rest, and a Nintendo
    /// pad's ZL and ZR read 0 or 1.</summary>
    public (double Lx, double Ly, double Rx, double Ry, double Lt, double Rt) Analog(in PadInput p)
    {
        static double Stick(int v) => Math.Clamp(v / 32767.0, -1.0, 1.0);
        static double Pull(int v) => Math.Clamp(v / 32767.0, 0.0, 1.0);
        if (Path is RoutePath.Gamepad or RoutePath.Named)
            return (Stick(p.LeftX), -Stick(p.LeftY), Stick(p.RightX), -Stick(p.RightY), Pull(p.LeftTrigger), Pull(p.RightTrigger));
        var raw = new RawSurface();
        Evaluate(p, raw);
        // In PadSlots' order: lx, ly, lt, rx, ry, rt.
        var v = new double[6];
        double FromRaw(int rawSlot, int k) => k is 2 or 5
            ? Math.Clamp((raw.Axes[rawSlot] + 32768) / 65535.0, 0.0, 1.0)
            : Stick(raw.Axes[rawSlot]);
        if (Path == RoutePath.Raw)
        {
            // An analog draws only where its write is the axis's last
            // (RawState), and a filled axis reads the pad itself.
            short[] pad = { p.LeftX, p.LeftY, p.LeftTrigger, p.RightX, p.RightY, p.RightTrigger };
            foreach (var w in _writers)
            {
                if (w.PadSlot == null || w.Digital) continue;
                int k = Array.IndexOf(PadSlots, w.PadSlot);
                v[k] = w.RawSlot >= 0 ? FromRaw(w.RawSlot, k) : k is 2 or 5 ? Pull(pad[k]) : Stick(pad[k]);
            }
        }
        else
        {
            // A packer reads every slot by its role.
            for (int i = 0; i < AxisCount; i++)
            {
                var s = _axisSource[i];
                if (s.Kind == 'A') v[s.Index] = FromRaw(i, s.Index);
            }
        }
        for (int i = 0; i < ButtonCount; i++)
        {
            if (!raw.Button(i)) continue;
            if (_rowTarget[i] == "LeftTrigger") v[2] = 1;
            else if (_rowTarget[i] == "RightTrigger") v[5] = 1;
        }
        return (v[0], -v[1], v[3], -v[4], v[2], v[5]);
    }

    /// <summary>The target each of the four face positions lands on, south,
    /// east, west and north, and the one Misc 1 lands on.</summary>
    public string?[] FaceTargets()
    {
        var t = new string?[4];
        for (int i = 0; i < 4; i++) t[i] = TargetOf(new Source('B', i));
        return t;
    }

    public string? Misc1Target() => TargetOf(new Source('B', 11));

    string? TargetOf(Source source)
    {
        if (Path is RoutePath.Gamepad or RoutePath.Named)
        {
            foreach (var (s, _, target, minPads) in _gamepad)
                if (s == source && minPads == 0) return target;
            return null;
        }
        for (int i = 0; i < ButtonCount; i++)
            if (RowSource(i, 0) == source && _rowTarget[i] != null) return _rowTarget[i];
        return null;
    }

    /// <summary>Where each analog of the source pad goes, by its short name
    /// (lx, ly, lt, rx, ry, rt): the axis the identity's state carries it on.
    /// Empty for a packed frame, which carries them in the pad's own
    /// report.</summary>
    public IReadOnlyList<(string Slot, string Axis)> AxisRoutes()
    {
        var routes = new List<(string, string)>();
        if (Path is RoutePath.Gamepad or RoutePath.Named)
        {
            foreach (var (name, axis) in _gamepadAxes!.Routes()) routes.Add((name, AxisName(axis)));
            return routes;
        }
        if (Path == RoutePath.Packed) return routes;
        // The slots' writes first, then the fill's, each axis by the write
        // that lands last.
        foreach (var w in _writers)
            if (w.PadSlot != null && (w.RawSlot >= 0 || w.Digital))
                routes.Add((w.PadSlot, AxisName(w.Axis) + (w.Digital ? " (0 or 1)" : "")));
        foreach (var w in _writers)
            if (w.PadSlot != null && w.RawSlot < 0 && !w.Digital)
                routes.Add((w.PadSlot, AxisName(w.Axis)));
        return routes;
    }

    static string AxisName(HMAxis axis) =>
        Enum.IsDefined(axis) ? axis.ToString() : $"usage {(ushort)axis:x4}";

    /// <summary>The packed frame, in words, or null.</summary>
    public string? PackedWords => _packer switch
    {
        Packers.Kind.Deck => "the Steam Deck's 64-byte input report",
        Packers.Kind.SteamController => "the Steam Controller's 64-byte input report",
        Packers.Kind.SInput => "SInput's 64-byte report 0x01",
        _ => null,
    };

    /// <summary>The route in one line, for the encode table.</summary>
    public string Describe()
    {
        var sb = new StringBuilder();
        sb.Append(Category.ToString().ToLowerInvariant()).Append(", ").Append(Path.ToString().ToLowerInvariant());
        if (Path is RoutePath.Gamepad or RoutePath.Named)
        {
            sb.Append(", misc1 ").Append(Misc1Target() ?? "unbound");
            return sb.ToString();
        }
        sb.Append(", wire ").Append(Wire == Wires.Family.None ? "positional" : Wire.ToString())
          .Append(", sticks ").Append(Sticks).Append(", triggers ").Append(Triggers)
          .Append(", hats ").Append(Povs).Append(", rows ").Append(ButtonCount);
        if (TriggerClickMask != 0)
        {
            var rows = Enumerable.Range(0, 32).Where(i => (TriggerClickMask & (1 << i)) != 0);
            sb.Append(", trigger-click rows ").Append(string.Join(" ", rows));
        }
        if (Path == RoutePath.Raw && _fillRoutes.Length > 0)
            sb.Append(", gamepad rule for ").Append(string.Join(" ", _fillRoutes.Select(r => AxisName(r.Axis)).Distinct()));
        if (Path == RoutePath.Packed)
            sb.Append(", packed ").Append(PackedSize).Append(" bytes through ")
              .Append(PackedCarriesId ? "SubmitRawExtendedReport" : "SubmitRawReport");
        if (_profile.ButtonCount > 32 || ButtonCount > 32) sb.Append(", more than 32 buttons");
        return sb.ToString();
    }

    /// <summary>A port of PadForge's Switch2ProStateMap: a Switch 2 Pro's
    /// rows as HIDMaestro's named buttons, the D-pad rows as directions, and
    /// whether ZL and ZR are held.</summary>
    sealed class Switch2Map
    {
        static readonly (string Role, HMButton Button)[] NamedRoles =
        {
            ("ButtonB", HMButton.B), ("ButtonA", HMButton.A),
            ("ButtonY", HMButton.Y), ("ButtonX", HMButton.X),
            ("RightShoulder", HMButton.RightBumper), ("LeftShoulder", HMButton.LeftBumper),
            ("ButtonStart", HMButton.Start), ("ButtonBack", HMButton.Back),
            ("RightThumbButton", HMButton.RightStick), ("LeftThumbButton", HMButton.LeftStick),
            ("ButtonGuide", HMButton.Guide), ("ButtonShare", HMButton.Share),
            ("RightPaddle", HMButton.RightPaddle), ("LeftPaddle", HMButton.LeftPaddle),
            ("ButtonC", HMButton.Misc1),
        };

        readonly HMButton[] _named;
        readonly int _up, _down, _left, _right, _zl, _zr;

        public Switch2Map(string id)
        {
            _named = new HMButton[Wires.ButtonTable(id).Length];
            foreach (var (role, button) in NamedRoles)
            {
                int row = Wires.IndexOf(id, role);
                if (row >= 0) _named[row] = button;
            }
            _up = Wires.IndexOf(id, "DPadUp");
            _down = Wires.IndexOf(id, "DPadDown");
            _left = Wires.IndexOf(id, "DPadLeft");
            _right = Wires.IndexOf(id, "DPadRight");
            _zl = Wires.IndexOf(id, "LeftTrigger");
            _zr = Wires.IndexOf(id, "RightTrigger");
        }

        public void Read(RawSurface raw, out HMButton buttons, out bool up, out bool down, out bool left, out bool right,
            out bool zl, out bool zr)
        {
            var named = HMButton.None;
            for (int row = 0; row < _named.Length; row++)
                if (_named[row] != HMButton.None && raw.Button(row)) named |= _named[row];
            buttons = named;
            up = raw.Button(_up);
            down = raw.Button(_down);
            left = raw.Button(_left);
            right = raw.Button(_right);
            zl = raw.Button(_zl);
            zr = raw.Button(_zr);
        }
    }
}

/// <summary>PadForge's packers for the identities whose report carries more
/// than gamepad state: the Steam Deck and the 2015 Steam Controller
/// (ValveReportPackers.cs at bb59658c8) and SInput (SInputReportPacker.cs).
/// Each reads the raw surface by role through the wire table, as PadForge's
/// do. The box has no touch and no motion to send, so the pad coordinates,
/// the pressures of untouched pads and the IMU fields stay zero, and an
/// SInput frame says its battery is unknown.</summary>
static class Packers
{
    public enum Kind { None, Deck, SteamController, SInput }

    /// <summary>ValveReportPackers.ForProfile and SInputReportPacker.
    /// IsSInputProfile, by exact ID. The plain Steam Deck has no packer and
    /// takes the raw path. The 2026 pad's packer is left out: HIDMaestro
    /// does not present that pad on USB/IP.</summary>
    public static Kind For(string id) => id.ToLowerInvariant() switch
    {
        "steam-deck-composite" => Kind.Deck,
        "steam-controller" or "steam-controller-composite" => Kind.SteamController,
        _ when Wires.FamilyOf(id) == Wires.Family.SInput => Kind.SInput,
        _ => Kind.None,
    };

    public static int Size(Kind kind) => kind == Kind.None ? 0 : 64;

    const int AxLX = 0, AxLY = 1, AxLT = 2, AxRX = 3, AxRY = 4, AxRT = 5;

    /// <summary>The pull at which the Deck sets its digital trigger bits,
    /// and SInput its trigger buttons: 90 percent of 32767.</summary>
    const int TriggerClickPull = 29490;

    const ushort FullPadPressure = 32767;

    static bool Btn(RawSurface r, string id, string role) => r.Button(Wires.IndexOf(id, role));

    static short Axis(RawSurface r, int i) => r.Axes[i];

    /// <summary>A trigger slot rescaled from the raw surface's range,
    /// short.MinValue at rest, to the wire's 0 to 32767.</summary>
    static int Trigger(RawSurface r, int i) => (r.Axes[i] + 32768) / 2;

    static short NegateSat(short v) => v == short.MinValue ? short.MaxValue : (short)(-v);

    /// <summary>The D-pad as four booleans, up right down left: the rows
    /// where the wire has them, else hat 0 by Valve's strict sectors.</summary>
    static (bool Up, bool Right, bool Down, bool Left) DPad(RawSurface r, string id)
    {
        if (!Wires.DPadIsHat(id))
            return (Btn(r, id, "DPadUp"), Btn(r, id, "DPadRight"), Btn(r, id, "DPadDown"), Btn(r, id, "DPadLeft"));
        int pov = r.Pov;
        if (pov < 0) return (false, false, false, false);
        return (pov > 29250 || pov < 6750, pov > 2250 && pov < 15750, pov > 11250 && pov < 24750, pov > 20250 && pov < 33750);
    }

    static ushort PadPressure(bool touched, bool clicked) => touched || clicked ? FullPadPressure : (ushort)0;

    /// <summary>ValveReportPackers.MicrosNow: a monotonic clock in
    /// microseconds that wraps as a 32-bit word.</summary>
    public static uint MicrosNow()
    {
        long ticks = System.Diagnostics.Stopwatch.GetTimestamp();
        long f = System.Diagnostics.Stopwatch.Frequency;
        return unchecked((uint)(ticks / f * 1_000_000 + ticks % f * 1_000_000 / f));
    }

    static void I16(Span<byte> b, int off, short v)
    {
        b[off] = (byte)(v & 0xFF);
        b[off + 1] = (byte)((v >> 8) & 0xFF);
    }

    static void U16(Span<byte> b, int off, ushort v)
    {
        b[off] = (byte)(v & 0xFF);
        b[off + 1] = (byte)((v >> 8) & 0xFF);
    }

    static void U32(Span<byte> b, int off, uint v)
    {
        b[off] = (byte)(v & 0xFF);
        b[off + 1] = (byte)((v >> 8) & 0xFF);
        b[off + 2] = (byte)((v >> 16) & 0xFF);
        b[off + 3] = (byte)((v >> 24) & 0xFF);
    }

    public static void Pack(Kind kind, RawSurface raw, uint packetNumber, uint micros, Span<byte> dest)
    {
        switch (kind)
        {
            case Kind.Deck: Deck(raw, packetNumber, dest); break;
            case Kind.SteamController: SteamController(raw, packetNumber, dest); break;
            case Kind.SInput: SInput(raw, micros, dest); break;
        }
    }

    /// <summary>PackDeckReport09: header 01 00 09 40, the packet number at
    /// 4, the buttons at 8 to 14, the triggers at 44 and 46, the sticks at
    /// 48 to 54 with Y up, the pad pressures at 56 and 58 (SDL's
    /// controller_structs.h, SteamDeckStatePacket_t).</summary>
    static void Deck(RawSurface raw, uint packetNumber, Span<byte> dest)
    {
        const string P = "steam-deck-composite";
        dest[..64].Clear();
        dest[0] = 0x01;
        dest[1] = 0x00;
        dest[2] = 0x09;
        dest[3] = 0x40;
        U32(dest, 4, packetNumber);
        short lx = Axis(raw, AxLX), ly = Axis(raw, AxLY), rx = Axis(raw, AxRX), ry = Axis(raw, AxRY);
        int lt = Trigger(raw, AxLT), rt = Trigger(raw, AxRT);

        byte b8 = 0;
        if (rt >= TriggerClickPull) b8 |= 0x01;
        if (lt >= TriggerClickPull) b8 |= 0x02;
        if (Btn(raw, P, "RightShoulder")) b8 |= 0x04;
        if (Btn(raw, P, "LeftShoulder")) b8 |= 0x08;
        if (Btn(raw, P, "ButtonY")) b8 |= 0x10;
        if (Btn(raw, P, "ButtonB")) b8 |= 0x20;
        if (Btn(raw, P, "ButtonX")) b8 |= 0x40;
        if (Btn(raw, P, "ButtonA")) b8 |= 0x80;
        dest[8] = b8;

        var d = DPad(raw, P);
        byte b9 = 0;
        if (d.Up) b9 |= 0x01;
        if (d.Right) b9 |= 0x02;
        if (d.Left) b9 |= 0x04;
        if (d.Down) b9 |= 0x08;
        if (Btn(raw, P, "ButtonBack")) b9 |= 0x10;
        if (Btn(raw, P, "ButtonGuide")) b9 |= 0x20;
        if (Btn(raw, P, "ButtonStart")) b9 |= 0x40;
        if (Btn(raw, P, "Paddle4")) b9 |= 0x80;
        dest[9] = b9;

        bool lClick = Btn(raw, P, "LeftTouchpadClick"), rClick = Btn(raw, P, "RightTouchpadClick");
        byte b10 = 0;
        if (Btn(raw, P, "Paddle3")) b10 |= 0x01;
        if (lClick) b10 |= 0x02;
        if (rClick) b10 |= 0x04;
        if (Btn(raw, P, "LeftThumbButton")) b10 |= 0x40;
        dest[10] = b10;

        if (Btn(raw, P, "RightThumbButton")) dest[11] = 0x04;

        byte b13 = 0;
        if (Btn(raw, P, "Paddle2")) b13 |= 0x02;
        if (Btn(raw, P, "Paddle1")) b13 |= 0x04;
        if (Btn(raw, P, "LeftStickTouch")) b13 |= 0x40;
        if (Btn(raw, P, "RightStickTouch")) b13 |= 0x80;
        dest[13] = b13;

        if (Btn(raw, P, "ButtonQuickAccess")) dest[14] = 0x04;

        U16(dest, 44, (ushort)lt);
        U16(dest, 46, (ushort)rt);
        I16(dest, 48, lx);
        I16(dest, 50, NegateSat(ly));
        I16(dest, 52, rx);
        I16(dest, 54, NegateSat(ry));
        U16(dest, 56, PadPressure(false, lClick));
        U16(dest, 58, PadPressure(false, rClick));
    }

    /// <summary>PackSteamController2015: header 01 00 01 3C, the packet
    /// number at 4, the 24-bit buttons at 8 to 10 with the 8-bit triggers
    /// at 11 and 12, the right pad at 20 and 22 ridden by the right stick,
    /// the 16-bit triggers at 24 and 26.
    ///
    /// One change from PadForge's packer: the left stick goes at 16 and 18,
    /// Y up, while no finger is on the left pad. The real pad sends its
    /// stick there while the left pad's finger bit is clear, and SDL reads
    /// it there (SDL_hidapi_steam.c 778-792, sent as SDL's left stick at
    /// 1718-1719, Y as its complement). PadForge's packer writes zero there
    /// with no touch, so its left stick never reaches the host.</summary>
    static void SteamController(RawSurface raw, uint packetNumber, Span<byte> dest)
    {
        const string P = "steam-controller";
        dest[..64].Clear();
        dest[0] = 0x01;
        dest[1] = 0x00;
        dest[2] = 0x01;
        dest[3] = 0x3C;
        U32(dest, 4, packetNumber);
        int lt = Trigger(raw, AxLT), rt = Trigger(raw, AxRT);
        byte lt8 = (byte)(lt >> 7), rt8 = (byte)(rt >> 7);
        short lx = Axis(raw, AxLX), ly = Axis(raw, AxLY), rx = Axis(raw, AxRX), ry = Axis(raw, AxRY);
        var d = DPad(raw, P);
        bool lClick = Btn(raw, P, "LeftTouchpadClick"), rClick = Btn(raw, P, "RightTouchpadClick");
        bool rightPadFromStick = rx != 0 || ry != 0;

        uint bits = 0;
        void Set(int bit, bool on) { if (on) bits |= 1u << bit; }
        Set(0, rt8 == 255);
        Set(1, lt8 == 255);
        Set(2, Btn(raw, P, "RightShoulder"));
        Set(3, Btn(raw, P, "LeftShoulder"));
        Set(4, Btn(raw, P, "ButtonY"));
        Set(5, Btn(raw, P, "ButtonB"));
        Set(6, Btn(raw, P, "ButtonX"));
        Set(7, Btn(raw, P, "ButtonA"));
        Set(8, d.Up);
        Set(9, d.Right);
        Set(10, d.Left);
        Set(11, d.Down);
        Set(12, Btn(raw, P, "ButtonBack"));
        Set(13, Btn(raw, P, "ButtonGuide"));
        Set(14, Btn(raw, P, "ButtonStart"));
        Set(15, Btn(raw, P, "LeftGrip"));
        Set(16, Btn(raw, P, "RightGrip"));
        Set(17, lClick);
        Set(18, rClick);
        Set(20, rightPadFromStick);
        Set(22, Btn(raw, P, "LeftThumbButton"));
        dest[8] = (byte)(bits & 0xFF);
        dest[9] = (byte)((bits >> 8) & 0xFF);
        dest[10] = (byte)((bits >> 16) & 0xFF);
        dest[11] = lt8;
        dest[12] = rt8;

        I16(dest, 16, lx);
        I16(dest, 18, NegateSat(ly));
        I16(dest, 20, rx);
        I16(dest, 22, NegateSat(ry));
        U16(dest, 24, (ushort)lt);
        U16(dest, 26, (ushort)rt);
    }

    /// <summary>SInputReportPacker.Pack: report 0x01, the plug status at 1
    /// (0, unknown, for a pad that reports no battery), the buttons at 3 to
    /// 5, the sticks at 7 to 13 and the triggers at 15 and 17 as the raw
    /// surface holds them, signed, a trigger -32768 at rest, and the IMU
    /// clock at 19.</summary>
    static void SInput(RawSurface raw, uint micros, Span<byte> dest)
    {
        const string P = "sinput";
        dest[..64].Clear();
        dest[0] = 0x01;
        int lt = Trigger(raw, AxLT), rt = Trigger(raw, AxRT);
        var d = DPad(raw, P);
        bool lClick = Btn(raw, P, "LeftTouchpadClick"), rClick = Btn(raw, P, "RightTouchpadClick");

        byte b3 = 0;
        if (Btn(raw, P, "ButtonA")) b3 |= 0x01;
        if (Btn(raw, P, "ButtonB")) b3 |= 0x02;
        if (Btn(raw, P, "ButtonX")) b3 |= 0x04;
        if (Btn(raw, P, "ButtonY")) b3 |= 0x08;
        if (d.Up) b3 |= 0x10;
        if (d.Down) b3 |= 0x20;
        if (d.Left) b3 |= 0x40;
        if (d.Right) b3 |= 0x80;
        dest[3] = b3;

        byte b4 = 0;
        if (Btn(raw, P, "LeftThumbButton")) b4 |= 0x01;
        if (Btn(raw, P, "RightThumbButton")) b4 |= 0x02;
        if (Btn(raw, P, "LeftShoulder")) b4 |= 0x04;
        if (Btn(raw, P, "RightShoulder")) b4 |= 0x08;
        if (lt >= TriggerClickPull) b4 |= 0x10;
        if (rt >= TriggerClickPull) b4 |= 0x20;
        if (Btn(raw, P, "Paddle2")) b4 |= 0x40;
        if (Btn(raw, P, "Paddle1")) b4 |= 0x80;
        dest[4] = b4;

        byte b5 = 0;
        if (Btn(raw, P, "ButtonStart")) b5 |= 0x01;
        if (Btn(raw, P, "ButtonBack")) b5 |= 0x02;
        if (Btn(raw, P, "ButtonGuide")) b5 |= 0x04;
        if (Btn(raw, P, "ButtonShare")) b5 |= 0x08;
        if (Btn(raw, P, "Paddle4")) b5 |= 0x10;
        if (Btn(raw, P, "Paddle3")) b5 |= 0x20;
        if (lClick) b5 |= 0x40;
        if (rClick) b5 |= 0x80;
        dest[5] = b5;

        I16(dest, 7, Axis(raw, AxLX));
        I16(dest, 9, Axis(raw, AxLY));
        I16(dest, 11, Axis(raw, AxRX));
        I16(dest, 13, Axis(raw, AxRY));
        I16(dest, 15, Axis(raw, AxLT));
        I16(dest, 17, Axis(raw, AxRT));
        U32(dest, 19, micros);
        I16(dest, 39, (short)PadPressure(false, lClick));
        I16(dest, 45, (short)PadPressure(false, rClick));
    }
}
