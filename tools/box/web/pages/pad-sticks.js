// Section 1 of the controller page, Sticks & Triggers: PadForge's section 1
// (Views/PadPage.xaml 5056-6606, bb59658c8), its cards in PadForge's order.
// A card for each stick (5056-5855), the Both Sticks card with Steering
// Lock Feedback and Flick Stick (5860-6240), a card for each trigger
// (6242-6465) and, on a slot with a mouse, Mouse Gestures (6466-6606).
//
// The section reads PadForge's own objects as the box sends them: each
// StickConfigItem and TriggerConfigItem in the slot's entry of Pads, and the
// entry itself, a PadViewModel, for what the page binds on PadViewModel.
// Every value the cards show is one of those objects' properties, read
// through the one Source below. The page computes nothing the box computes:
// the processed dot, the readouts and the presets' names all arrive as the
// items' properties. What it draws itself is what PadForge's view draws:
// the curve editor (Controls/CurveEditor.xaml.cs), the trigger's travel arc
// (Controls/TriggerTravelArc.xaml.cs), the range slider
// (Controls/RangeSlider.cs), the radar's shapes (Converters) and the trail
// and peak behaviors (Common/StickTrailBehavior.cs, StickPeakHoldBehavior.cs).
// The curves are drawn through PadForge's CurveLut (Common/CurveLut.cs).
//
// State that only steers the view stays in the page, started as PadForge
// starts it: which folds are open (CardFoldState, closed until opened) and
// the curve point the keys act on (CurveEditor._keyIndex, the first).
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI, Icons = global.BoxIcons;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var SW = {
        Pad_Sticks_Header: "Sticks", // 1975
        Pad_Sticks_Subtitle: "Per-stick deadzones, anti-deadzones, sensitivity curves, and center-offset calibration. Each section below targets one analog stick on the active output. Extended profiles can have up to four sticks. Standard gamepads have two.", // 1976
        Pad_Scope_Device: "This device", // 1981
        Pad_ResetAll: "Reset All", // 2400
        Pad_Sticks_Section_DeadZone: "Deadzone", // 2581
        Common_Reset_DeadZone: "Reset Deadzone", // 2356
        Macro_Sensitivity: "Sensitivity", // 2693
        Common_Reset_Sensitivity: "Reset Sensitivity", // 2355
        Pad_Stick_Speed: "Speed", // 2580
        Pad_ResetSection_Format: "Reset {0}", // 2087
        Pad_Stick_Center: "Center", // 2579
        Pad_CalibrateCenter: "Calibrate Center", // 2577
        Pad_Sampling: "Sampling\u2026", // 2586
        Instr_Raw: "Raw", // 430
        Instr_Out: "Output", // 431
        Pad_Curve_Peak: "Peak", // 435
        Common_More: "More", // 79
        Pad_More_Stick: "Center offsets, deadzone shape and per-axis values, a curve for each axis, range, steering", // 2582
        Pad_Sticks_Section_CenterPoint: "Center Point", // 2578
        Pad_CenterOffsetX: "Center Offset X", // 2587
        Pad_ResetCenterOffsetX: "Reset Center Offset X", // 3710
        Pad_CenterOffsetY: "Center Offset Y", // 2588
        Pad_ResetCenterOffsetY: "Reset Center Offset Y", // 3718
        Pad_DeadZoneShape: "Deadzone Shape", // 2589
        Pad_DZScaledRadial: "Scaled Radial", // 2590
        Pad_DZRadial: "Radial", // 2591
        Pad_DZAxial: "Axial", // 2592
        Pad_DZHybrid: "Hybrid", // 2593
        Pad_DZSlopedScaledAxial: "Sloped Scaled Axial", // 2594
        Pad_DZSlopedAxial: "Sloped Axial", // 2595
        Pad_DeadZoneX: "Deadzone X", // 3669
        Pad_ResetDeadZoneX: "Reset Deadzone X", // 3719
        Pad_DeadZoneY: "Deadzone Y", // 3670
        Pad_ResetDeadZoneY: "Reset Deadzone Y", // 3720
        Pad_AntiDeadZoneX: "Anti-Deadzone X", // 3671
        Pad_ResetAntiDeadZoneX: "Reset Anti-Deadzone X", // 3721
        Pad_AntiDeadZoneY: "Anti-Deadzone Y", // 3672
        Pad_ResetAntiDeadZoneY: "Reset Anti-Deadzone Y", // 3722
        Pad_Linear: "Linear", // 3673
        Pad_ResetLinear: "Reset Linear", // 3723
        Pad_StickMomentum: "Momentum", // 3384
        Pad_StickMomentum_Tooltip: "Trackball mode: flick the stick and release, and the cursor keeps traveling, coasting to a stop. Moving the stick again catches it.", // 3385
        Pad_ResetTouchpadMouseMomentum: "Reset Momentum", // 3084
        Pad_Touchpad_MouseMomentumDecay: "Momentum Glide", // 3085
        Pad_StickMomentumGlide_Tooltip: "How far the cursor coasts after a flick. At the top of the range it keeps going until you move the stick again.", // 3386
        Pad_ResetTouchpadMouseMomentumDecay: "Reset Momentum Glide", // 3087
        Pad_Sticks_Section_Range: "Range", // 2584
        Pad_Sticks_Section_Range_Hint: "Calibrate Boundary measures the edge the stick can reach and reshapes it to a full circle. The four sliders only cap each direction.", // 2585
        Pad_Sticks_Boundary_Tooltip: "Sweep the stick around its rim to map the reachable boundary, then reshape it to a full circle.", // 3716
        Pad_ResetStickBoundary: "Reset Boundary Calibration", // 3717
        Pad_MinRangeXLeft: "Min Range X (Left)", // 3678
        Pad_ResetMinRangeX: "Reset Min Range X", // 3726
        Pad_MaxRangeXRight: "Max Range X (Right)", // 3679
        Pad_ResetMaxRangeX: "Reset Max Range X", // 3727
        Pad_MinRangeYDown: "Min Range Y (Down)", // 3680
        Pad_ResetMinRangeY: "Reset Min Range Y", // 3728
        Pad_MaxRangeYUp: "Max Range Y (Up)", // 3681
        Pad_ResetMaxRangeY: "Reset Max Range Y", // 3729
        Pad_Steering_Header: "Steering", // 4123
        Pad_Steering_Subtitle: "Off leaves this a normal stick. The other modes make it act like a steering wheel.", // 4124
        Pad_Steering_Mode: "Steering Mode", // 4125
        Pad_Steering_Mode_Linear: "Off", // 4126
        Pad_Steering_Mode_Winding: "Winding", // 4127
        Pad_Steering_Mode_AngleX: "Angle to Axis (X)", // 4128
        Pad_Steering_Mode_AngleY: "Angle to Axis (Y)", // 4129
        Pad_Steering_Reset_Mode: "Reset Steering Mode", // 4142
        Pad_Steering_WindRange: "Wind Range", // 4130
        Pad_Steering_Reset_WindRange: "Reset Wind Range", // 4143
        Pad_Steering_WindPower: "Wind Power", // 4131
        Pad_Steering_Reset_WindPower: "Reset Wind Power", // 4144
        Pad_Steering_WindUnwindRate: "Unwind Rate", // 4132
        Pad_Steering_Reset_WindUnwindRate: "Reset Unwind Rate", // 4145
        Pad_Steering_StickDeadZone: "Stick Deadzone", // 4148
        Pad_Steering_StickDeadZone_Tooltip: "Below this deflection the stick reads as centered, so no steering builds up.", // 4149
        Pad_Steering_Reset_StickDeadZone: "Reset Stick Deadzone", // 4150
        Pad_Steering_AngleInnerDz: "Angle Inner Deadzone", // 4133
        Pad_Steering_Reset_AngleInnerDz: "Reset Angle Inner Deadzone", // 4146
        Pad_Steering_AngleOuterDz: "Angle Outer Deadzone", // 4134
        Pad_Steering_Reset_AngleOuterDz: "Reset Angle Outer Deadzone", // 4147
        Pad_SensitivityCurves: "Sensitivity Curves", // 3674
        Pad_SensitivityCurveHint: "Double-click chart to add point. Right-click to remove. Drag to adjust.", // 3675
        Pad_SensitivityX: "Sensitivity X", // 3676
        Pad_ResetSensitivityX: "Reset Sensitivity X", // 3724
        Pad_XAxis: "X Axis", // 3682
        Pad_SensitivityY: "Sensitivity Y", // 3677
        Pad_ResetSensitivityY: "Reset Sensitivity Y", // 3725
        Pad_YAxis: "Y Axis", // 3683
        Pad_BothSticks_Header: "Both Sticks", // 1983
        Pad_Steering_LockFeedback: "Steering Lock Feedback", // 4192
        Pad_LockFeedback_FoldHint: "A cue when steering reaches full lock", // 4193
        Pad_Steering_LockFeedback_Subtitle: "When a stick in a steering mode, a Motion Lean input or a Mouse Travel input reaches full lock, play a cue (rumble, trigger, or lightbar) so you feel the limit. All off by default.", // 4194
        Pad_Steering_Reset_LockFeedback: "Reset Steering Lock Feedback", // 4291
        Common_On: "On", // 77
        Common_Off: "Off", // 78
        Pad_Steering_Lock_Rumble: "Rumble Pulse on Lock", // 4195
        Pad_Steering_Reset_Rumble: "Reset Rumble Pulse on Lock", // 4292
        Pad_Steering_Lock_TriggerVib: "Trigger Vibration on Lock", // 4196
        Pad_Steering_Reset_TriggerVib: "Reset Trigger Vibration on Lock", // 4293
        Pad_Steering_Lock_Lightbar: "Lightbar Pulse on Lock", // 4197
        Pad_Steering_Reset_Lightbar: "Reset Lightbar Pulse on Lock", // 4294
        Pad_Steering_Lock_ATResistance: "Trigger Resistance Near Lock", // 4198
        Pad_Steering_Reset_ATResistance: "Reset Trigger Resistance Near Lock", // 4295
        Pad_Steering_Lock_PulseMs: "Pulse Length", // 4199
        Common_Ms: "ms", // 121
        Pad_Steering_Reset_PulseMs: "Reset Pulse Length", // 4201
        Macro_LightbarColorSource_Label: "Color", // 2739
        Macro_LightbarColorSource_Fixed: "Fixed", // 2740
        Macro_LightbarColorSource_RandomHue: "Random Hue", // 2741
        Macro_LightbarColorSource_PaletteStep: "Palette Step", // 2742
        Pad_Steering_Lock_LightbarColor: "Lightbar Color", // 4200
        Pad_Lighting_Hex: "Hex", // 2072
        Pad_Lighting_HexTooltip: "Enter a six-digit hex color (RRGGBB or #RRGGBB) and press Enter or click away to apply.", // 2073
        Pad_ResetLightbarRed: "Reset Red", // 3760
        Pad_ResetLightbarGreen: "Reset Green", // 3761
        Pad_ResetLightbarBlue: "Reset Blue", // 3762
        Macro_LightbarPalette_Label: "Palette", // 2745
        Pad_Steering_Lock_PaletteEmpty: "Add colors to step through, one per lock.", // 4296
        Pad_Lighting_RemoveColor: "Remove this color from the palette", // 2074
        Pad_Lighting_AddColor: "Add Color", // 2183
        Macro_TriggerHoldMs_Label: "Hold Time", // 5140
        Pad_Steering_Reset_LightbarHold: "Reset Lightbar Hold", // 4297
        Macro_LightbarDecay_Label: "Decay", // 2743
        Pad_Steering_Reset_LightbarFadeMs: "Reset Lightbar Decay", // 4202
        Pad_FlickStick_Header: "Flick Stick", // 4164
        Pad_FlickStick_FoldHint: "Tuning for the Flick Stick inputs", // 4165
        Pad_FlickStick_Subtitle: "Settings for the Flick Stick inputs: point the stick and the camera turns to match, sweep the rim to fine-turn. Map \u201cFlick Stick (Right Stick)\u201d to Mouse X under Keys & Mouse, on any layer.", // 4166
        Pad_FlickStick_Reset_All: "Reset Flick Stick", // 4167
        Settings_FlickCountsPer360: "Dots per 360\u00b0", // 4168
        Settings_FlickCountsPer360_Tooltip: "Mouse counts for one full 360\u00b0 camera turn. Depends on the game\u2019s mouse sensitivity: raise it if a flick under-rotates, lower it if it over-rotates.", // 4169
        Settings_FlickTime: "Flick Time", // 4170
        Settings_FlickTime_Tooltip: "How long a full 180\u00b0 flick takes to complete, with an ease-out. Shorter turns finish in the same time.", // 4171
        Common_Seconds: "seconds", // 123
        Settings_FlickThreshold: "Flick Threshold", // 4172
        Settings_FlickThreshold_Tooltip: "Stick deflection that starts a flick, as a fraction of full deflection. While flicking, the release point drops to 90% of this.", // 4173
        Settings_FlickSnapMode: "Snap Angle", // 4174
        Settings_FlickSnapMode_Tooltip: "Snap the flick to fixed angles for more consistent turns. Forward Only snaps every flick to dead ahead.", // 4175
        Settings_FlickSnapMode_None: "No Snapping", // 4176
        Settings_FlickSnapMode_Forward: "Forward Only", // 4177
        Settings_FlickSnapMode_Half: "180 Degrees", // 4178
        Settings_FlickSnapMode_Four: "90 Degrees", // 4179
        Settings_FlickSnapMode_Sixths: "60 Degrees", // 4180
        Settings_FlickSnapMode_Eight: "45 Degrees", // 4181
        Settings_FlickSnapStrength: "Snap Strength", // 4182
        Settings_FlickSnapStrength_Tooltip: "How strongly a flick pulls toward the snapped angle. 1 snaps fully, 0 disables snapping, values between blend.", // 4183
        Settings_FlickForwardDeadzone: "Front Angle Deadzone", // 4184
        Settings_FlickForwardDeadzone_Tooltip: "A flick within this angle of dead ahead turns nothing. Lets you start a sweep without a flick-turn.", // 4185
        Settings_FlickSmoothing: "Sweep Smoothing", // 4186
        Settings_FlickSmoothing_Tooltip: "Smooths rim-sweep noise. -1 uses the automatic tiered window, 0 turns smoothing off, larger values smooth bigger per-tick rotations.", // 4187
        Settings_FlickRotationOffset: "Rotation Offset", // 4189
        Settings_FlickRotationOffset_Tooltip: "Turns the whole flick map by this many degrees. Positive is clockwise. Snapping applies after the offset.", // 4190
        Settings_FlickOnEngage: "Allow Flick on Engage", // 4188
        Settings_FlickOnEngage_Tooltip: "When the layer hosting Flick Stick engages with the stick already deflected, fire the flick immediately. Off keeps the camera still and tracks rotation from the current stick angle.", // 4191
        Pad_Triggers_Header: "Triggers", // 1977
        Pad_Triggers_Subtitle: "Per-trigger deadzones, anti-deadzones, max-range scaling, and sensitivity curves. Each trigger card targets one trigger axis on the active output. Extended profiles can expose up to eight axes, shared between sticks and triggers.", // 1978
        Pad_Range: "Range", // 3684
        Pad_ResetRange: "Reset Range", // 3730
        Pad_AntiDeadZone: "Anti-Deadzone", // 3685
        Pad_ResetAntiDeadZone: "Reset Anti-Deadzone", // 3731
        Pad_ResetSensitivity: "Reset Sensitivity", // 3732
        Pad_SensitivityCurveHintShort: "Double-click to add point. Right-click to remove. Drag to adjust.", // 3686
        Pad_More_Trigger: "The range in numbers, raw values", // 2583
        Common_To: "to", // 6123
        Pad_MouseGestures_Header: "Mouse Gestures", // 4815
        Pad_MouseGestures_Desc: "Hold the gesture button, flick, and one action fires when you release: left, right, up, down, or a plain click below the flick distance. Map the five gestures to any output or use them as macro triggers.", // 4816
        Pad_ResetMouseGestures: "Reset Mouse Gestures", // 4824
        Pad_MouseGestures_Enabled: "Enable Mouse Gestures", // 4817
        Pad_MouseGestures_Enabled_Tooltip: "Arms the gesture recognizer for this mouse on this slot. The gesture button keeps its normal click while gesturing, so pick a side button you do not otherwise map.", // 4818
        Pad_ResetMouseGesturesEnabled: "Reset Enable Mouse Gestures", // 4825
        Pad_MouseGestures_Button: "Gesture Buttons", // 4819
        Pad_MouseGestures_Button_Tooltip: "The mouse buttons that arm the recognizer while held. Each selected button carries its own five gestures, so different buttons can drive different actions.", // 4820
        Mouse_LeftClick: "Left Click", // 3989
        Mouse_MiddleClick: "Middle Click", // 3991
        Mouse_RightClick: "Right Click", // 3990
        Mapping_MouseGestureCustom: "Custom", // 4834
        Pad_MouseGestures_Custom_Tooltip: "Arms the recognizer with a recorded input from any device instead of a mouse button: a key, a gamepad button, or an analog input such as a pedal. Record the input below.", // 4836
        Pad_ResetMouseGestureButton: "Reset Gesture Buttons", // 4826
        Pad_MouseGestures_CustomInput: "Custom Activation Input", // 4837
        Pad_MouseGestures_CustomInput_Tooltip: "The input that arms the Custom gesture session while held, recorded from any device on this slot. Buttons and keys arm while pressed. Analog inputs such as a pedal arm past half travel.", // 4838
        Common_Unassigned: "Unassigned", // 126
        Pad_ResetMouseGestureCustomInput: "Reset Custom Activation Input", // 4839
        Pad_MouseGestures_FlickThreshold: "Flick Distance (counts)", // 4821
        Pad_MouseGestures_FlickThreshold_Tooltip: "Net movement the flick must reach by release to count as a direction. Below it, the release fires the Click gesture.", // 4822
        Pad_ResetMouseGestureFlickThreshold: "Reset Flick Distance", // 4827
        Pad_MouseGestures_Cooldown: "Cooldown", // 4823
        Pad_ResetMouseGestureCooldown: "Reset Cooldown", // 4828
        Curve_Custom: "Custom", // 2575
        Curve_Linear: "Linear", // 2569
        Curve_Smooth: "Smooth", // 2570
        Curve_Aggressive: "Aggressive", // 2571
        Curve_Instant: "Instant", // 2572
        Curve_SCurve: "S-Curve", // 2573
        Curve_Delay: "Delay", // 2574
        CurveEditor_PointFormat: "Point {0} of {1}, input {2}%, output {3}%", // 2576
        Common_CurveEditor: "curve editor", // 3687
        Common_Reset: "Reset", // 4446
        Pad_RawAxisValue: "Raw axis value", // 1920
        Pad_Section_Sticks: "Sticks & Triggers" // 5291
    };

    // Plumbing

    var NS = "http://www.w3.org/2000/svg";

    function svg(tag, attrs, parent) {
        var e = document.createElementNS(NS, tag);
        if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }

    function el(tag, cls, text, parent) {
        var e = h(tag, cls, text);
        if (parent) parent.appendChild(e);
        return e;
    }

    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

    // .NET's Math.Round: a half goes to the even neighbor.
    function roundEven(x) {
        return Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : Math.round(x);
    }

    // .NET's Math.Round(value, digits).
    function round(x, digits) {
        var p = Math.pow(10, digits || 0);
        return roundEven(x * p) / p;
    }

    function format(s, args) {
        return s.replace(/\{(\d+)\}/g, function (m, i) { return args[+i]; });
    }

    // SystemParameters.ClientAreaAnimation, as the browser reports it.
    function animationsOn() {
        return !(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }

    // A DropShadowEffect with no offset, drawn as schematic.js draws one: the
    // shape's alpha blurred by a third of the radius, in the color at the
    // opacity, under the shape. The filter covers the whole drawing, so a
    // straight line, whose box has no height, keeps its glow.
    var glowSeq = 0;
    function glow(root, w, hgt, color, blurRadius, opacity) {
        var defs = root.querySelector("defs") || root.insertBefore(svg("defs"), root.firstChild);
        var id = "sticks-glow-" + (++glowSeq);
        var f = svg("filter", {
            id: id, filterUnits: "userSpaceOnUse", x: -40, y: -40, width: w + 80, height: hgt + 80,
            "color-interpolation-filters": "sRGB"
        }, defs);
        svg("feGaussianBlur", { "in": "SourceAlpha", stdDeviation: blurRadius / 3, result: "blur" }, f);
        svg("feFlood", { "flood-color": color, "flood-opacity": opacity }, f);
        svg("feComposite", { in2: "blur", operator: "in", result: "glow" }, f);
        var merge = svg("feMerge", null, f);
        svg("feMergeNode", { "in": "glow" }, merge);
        svg("feMergeNode", { "in": "SourceGraphic" }, merge);
        return "url(#" + id + ")";
    }

    // The colors PadForge's code-drawn parts take from its look
    // (Common/Themes/ThemeLook, App.xaml 66-112). The shared styles carry
    // no key for them yet, so each falls back to PadForge's value.
    function look(name, fallback) {
        var v = getComputedStyle(document.documentElement).getPropertyValue("--" + name).trim();
        return v || fallback;
    }

    // The one Source
    // Every read, watch, write and command of the section goes through
    // here to data/model.js, and everything it starts it stops on close().

    function Source() {
        this.offs = [];
        this.jobs = [];
        this.raf = 0;
        this.timers = [];
        this.timeouts = [];
        this.closed = false;
    }

    Source.prototype.model = function () { return global.padforge && global.padforge.model; };

    // Calls fn(value, prop, obj) on each change of any of props on obj.
    Source.prototype.watch = function (obj, props, fn) {
        var m = this.model(), self = this;
        if (!m || !obj || obj.$id === undefined) return;
        (Array.isArray(props) ? props : [props]).forEach(function (p) { self.offs.push(m.on(obj, p, fn)); });
    };

    // Runs fn once in the next animation frame however often it is asked
    // before then: the live values arrive far faster than a screen draws.
    Source.prototype.frame = function (fn) {
        if (this.closed) return;
        if (this.jobs.indexOf(fn) < 0) this.jobs.push(fn);
        if (this.raf) return;
        var self = this;
        this.raf = global.requestAnimationFrame(function () {
            self.raf = 0;
            var jobs = self.jobs;
            self.jobs = [];
            jobs.forEach(function (job) { job(); });
        });
    };

    Source.prototype.set = function (obj, prop, value) {
        var m = this.model();
        if (m && obj && !this.closed) m.set(obj, prop, value);
    };

    Source.prototype.invoke = function (obj, command, arg) {
        var m = this.model();
        if (m && obj && !this.closed) m.invoke(obj, command, arg);
    };

    Source.prototype.every = function (ms, fn) {
        this.timers.push(global.setInterval(fn, ms));
    };

    Source.prototype.close = function () {
        this.closed = true;
        this.offs.forEach(function (off) { off(); });
        this.offs = [];
        this.jobs = [];
        if (this.raf) global.cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.timers.forEach(function (id) { global.clearInterval(id); });
        this.timers = [];
        this.timeouts.forEach(function (id) { global.clearTimeout(id); });
        this.timeouts = [];
    };

    // CurveLut (Common/CurveLut.cs 14-266)
    // Points are [x, y] pairs in curve space, 0 to 1.

    var CurveLut = (function () {
        var LutSize = 256;
        var cache = new Map();
        // double.TryParse with NumberStyles.Float and the invariant culture:
        // white space of .NET's set at either end, a sign, a decimal point,
        // an exponent. NaN and Infinity parse to no finite number.
        var NUMBER = /^[\t\n\v\f\r ]*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[\t\n\v\f\r ]*$/;
        var NOT_FINITE = new RegExp("^[\\t\\n\\v\\f\\r ]*[+-]?(?:nan|infinity|" + String.fromCharCode(0x221E)
            + ")[\\t\\n\\v\\f\\r ]*$", "i");

        // The number, NaN for one that is not finite, undefined for no number.
        function parseNumber(s) {
            if (NUMBER.test(s)) return Number(s.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g, ""));
            return NOT_FINITE.test(s) ? NaN : undefined;
        }

        function linear() { return [[0, 0], [1, 1]]; }

        function powerCurve(curve) {
            if (Math.abs(curve) < 0.5) return linear();
            var exp = Math.pow(4.0, -curve / 100.0);
            return [[0, 0], [0.25, Math.pow(0.25, exp)], [0.5, Math.pow(0.5, exp)], [0.75, Math.pow(0.75, exp)], [1, 1]];
        }

        function parse(s) {
            if (s == null || /^\s*$/.test(s)) return linear();
            var old = parseNumber(s);
            if (old !== undefined) return isFinite(old) ? powerCurve(old) : linear();
            var points = [];
            s.split(";").forEach(function (pair) {
                if (!pair) return;
                var parts = pair.split(",");
                if (parts.length !== 2) return;
                var x = parseNumber(parts[0]), y = parseNumber(parts[1]);
                if (x === undefined || y === undefined || !isFinite(x) || !isFinite(y)) return;
                points.push([clamp(x, 0, 1), clamp(y, 0, 1)]);
            });
            if (points.length < 2) return linear();
            points.sort(function (a, b) { return a[0] - b[0]; });
            if (points[0][0] > 0.001) points.unshift([0, 0]);
            if (points[points.length - 1][0] < 0.999) points.push([1, 1]);
            return points;
        }

        function serialize(points) {
            if (!points || points.length < 2) return "0,0;1,1";
            return points.map(function (p) { return p[0].toFixed(3) + "," + p[1].toFixed(3); }).join(";");
        }

        function normalize(s) {
            if (s == null || s === "") return "0,0;1,1";
            return serialize(parse(s));
        }

        var presets = [
            ["Linear", "0,0;1,1"],
            ["Smooth", "0,0;0.5,0.2;1,1"],
            ["Aggressive", "0,0;0.5,0.8;1,1"],
            ["Instant", "0,0;0.1,0.9;1,1"],
            ["S-Curve", "0,0;0.3,0.1;0.7,0.9;1,1"],
            ["Delay", "0,0;0.8,0.2;1,1"]
        ];

        function presetName(name) {
            return { "Linear": SW.Curve_Linear, "Smooth": SW.Curve_Smooth, "Aggressive": SW.Curve_Aggressive,
                "Instant": SW.Curve_Instant, "S-Curve": SW.Curve_SCurve, "Delay": SW.Curve_Delay }[name] || name;
        }

        // The serialized curve of a preset's shown name, or null (Custom).
        function findSerializedByDisplayName(displayName) {
            for (var i = 0; i < presets.length; i++)
                if (presetName(presets[i][0]) === displayName) return presets[i][1];
            return null;
        }

        // Fritsch-Carlson monotonic cubic spline, sampled 256 times.
        function buildSplineLut(points) {
            var lut = new Array(LutSize), n = points.length, i, j;
            if (n < 2) {
                for (i = 0; i < LutSize; i++) lut[i] = i / (LutSize - 1);
                return lut;
            }
            var dk = new Array(n - 1), m = new Array(n);
            for (i = 0; i < n - 1; i++) {
                var dx = points[i + 1][0] - points[i][0];
                dk[i] = dx > 1e-12 ? (points[i + 1][1] - points[i][1]) / dx : 0;
            }
            m[0] = dk[0];
            m[n - 1] = dk[n - 2];
            for (i = 1; i < n - 1; i++) m[i] = dk[i - 1] * dk[i] <= 0 ? 0 : (dk[i - 1] + dk[i]) / 2.0;
            for (i = 0; i < n - 1; i++) {
                if (Math.abs(dk[i]) < 1e-12) {
                    m[i] = 0;
                    m[i + 1] = 0;
                } else {
                    var a = m[i] / dk[i], b = m[i + 1] / dk[i], s = a * a + b * b;
                    if (s > 9) {
                        var t = 3.0 / Math.sqrt(s);
                        m[i] = t * a * dk[i];
                        m[i + 1] = t * b * dk[i];
                    }
                }
            }
            for (i = 0; i < LutSize; i++) {
                var x = clamp(i / (LutSize - 1), 0, 1), seg = 0;
                for (j = 0; j < n - 1; j++) if (x >= points[j][0]) seg = j;
                if (seg >= n - 1) seg = n - 2;
                var segDx = points[seg + 1][0] - points[seg][0];
                if (segDx < 1e-12) {
                    lut[i] = points[seg][1];
                    continue;
                }
                var u = (x - points[seg][0]) / segDx, u2 = u * u, u3 = u2 * u;
                lut[i] = clamp(
                    (2 * u3 - 3 * u2 + 1) * points[seg][1] +
                    (u3 - 2 * u2 + u) * segDx * m[seg] +
                    (-2 * u3 + 3 * u2) * points[seg + 1][1] +
                    (u3 - u2) * segDx * m[seg + 1], 0, 1);
            }
            return lut;
        }

        // The table for a curve, null for none (a linear curve).
        function getOrBuild(s) {
            if (s == null || s === "" || s === "0") return null;
            var lut = cache.get(s);
            if (!lut) cache.set(s, (lut = buildSplineLut(parse(s))));
            return lut;
        }

        function lookup(lut, input) {
            if (!lut) return input;
            var pos = clamp(input, 0, 1) * (lut.length - 1), idx = Math.floor(pos);
            if (idx >= lut.length - 1) return lut[lut.length - 1];
            return lut[idx] + (pos - idx) * (lut[idx + 1] - lut[idx]);
        }

        return {
            parse: parse, serialize: serialize, normalize: normalize, getOrBuild: getOrBuild, lookup: lookup,
            findSerializedByDisplayName: findSerializedByDisplayName, presets: presets
        };
    })();

    // CurveEditor (Controls/CurveEditor.xaml 1-21, .xaml.cs 17-872)
    // The point edits are PadForge's, as its tests pin them
    // (PadForge.Tests/CurveEditorPointEditTests.cs).

    var PointRadius = 5, HitRadius = 8, MinGap = 0.01, KeyStep = 0.01, PageStep = 0.10;
    var KEY = { Ignored: 0, Selected: 1, Changed: 2 };
    var SHIFT = 1, OTHER = 2;

    // Fits an input between two neighbors, MinGap short of each. Neighbors
    // closer than twice the gap leave no room, and the input stays at keep.
    function fitBetween(prevX, nextX, x, keep) {
        var lo = prevX + MinGap, hi = nextX - MinGap;
        return lo > hi ? keep : clamp(x, lo, hi);
    }

    // CurveEditor.DragPoint (620-629).
    function dragPoint(points, index, cx, cy) {
        cy = clamp(cy, 0, 1);
        if (index === 0 || index === points.length - 1) {
            points[index] = [points[index][0], cy];
            return;
        }
        points[index] = [fitBetween(points[index - 1][0], points[index + 1][0], cx, points[index][0]), cy];
    }

    // CurveEditor.AddPoint (647-664): the index added, or -1.
    function addPoint(points, cx, cy, isSigned) {
        if (isSigned && cx < 0) {
            cx = -cx;
            cy = -cy;
        }
        cy = clamp(cy, 0, 1);
        var insertAt = 0;
        for (var i = 0; i < points.length; i++) if (points[i][0] < cx) insertAt = i + 1;
        insertAt = clamp(insertAt, 1, points.length - 1);
        var x = fitBetween(points[insertAt - 1][0], points[insertAt][0], cx, NaN);
        if (isNaN(x)) return -1;
        points.splice(insertAt, 0, [x, cy]);
        return insertAt;
    }

    function movePoint(points, index, x, y) {
        if (points[index][0] === x && points[index][1] === y) return KEY.Selected;
        points[index] = [x, y];
        return KEY.Changed;
    }

    // CurveEditor.ApplyKey (696-759). at.index is the point the keys act
    // on, in and out. mods is SHIFT alone, OTHER for any other mix, or 0.
    function applyKey(points, at, mods, key, curveAt) {
        if (points.length < 2) return KEY.Ignored;
        var last = points.length - 1;
        at.index = clamp(at.index, 0, last);
        var index = at.index, interior = index > 0 && index < last;
        var x = points[index][0], y = points[index][1];
        if (mods === SHIFT && (key === "Left" || key === "Right")) {
            if (!interior) return KEY.Selected;
            var moved = round(x + (key === "Left" ? -KeyStep : KeyStep), 2);
            moved = fitBetween(points[index - 1][0], points[index + 1][0], moved, x);
            return movePoint(points, index, moved, y);
        }
        if (mods !== 0) return KEY.Ignored;
        switch (key) {
            case "Left": at.index = Math.max(0, index - 1); return KEY.Selected;
            case "Right": at.index = Math.min(last, index + 1); return KEY.Selected;
            case "Home": at.index = 0; return KEY.Selected;
            case "End": at.index = last; return KEY.Selected;
            case "Up": case "Down": case "PageUp": case "PageDown":
                var step = key === "Up" ? KeyStep : key === "Down" ? -KeyStep : key === "PageUp" ? PageStep : -PageStep;
                return movePoint(points, index, x, clamp(round(y + step, 2), 0, 1));
            case "Insert":
                var before = index === last ? last - 1 : index;
                var mid = round((points[before][0] + points[before + 1][0]) / 2, 3);
                if (mid - points[before][0] < MinGap || points[before + 1][0] - mid < MinGap) return KEY.Selected;
                points.splice(before + 1, 0, [mid, clamp(curveAt(mid), 0, 1)]);
                at.index = before + 1;
                return KEY.Changed;
            case "Delete":
                if (!interior) return KEY.Selected;
                points.splice(index, 1);
                at.index = index - 1;
                return KEY.Changed;
        }
        return KEY.Ignored;
    }

    var KEY_NAMES = { ArrowLeft: "Left", ArrowRight: "Right", ArrowUp: "Up", ArrowDown: "Down",
        Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown", Insert: "Insert", Delete: "Delete" };

    // An editor bound to an item: p names its properties { curve, deadZone,
    // maxRange, maxRangeNeg, live }. opts: { signed, chartHeight }. The
    // editor is the full-width kind, the only kind this section shows.
    function curveEditor(src, item, p, opts) {
        var signed = opts.signed !== false, chartHeight = opts.chartHeight || 180;
        var root = h("div", "curve-editor");
        root.tabIndex = 0;
        root.setAttribute("role", "group");
        root.setAttribute("aria-roledescription", SW.Common_CurveEditor);
        var border = el("div", "curve-editor-border", null, root);
        var canvas = el("div", "curve-editor-canvas", null, border);
        canvas.style.height = chartHeight + "px";
        var plot = svg("svg", { "class": "curve-editor-plot" }, canvas);
        var readout = el("div", "curve-editor-readout", null, canvas);
        readout.hidden = true;

        var gridV25 = svg("line", { "class": "ce-grid ce-dashed" }, plot);
        var gridV75 = svg("line", { "class": "ce-grid ce-dashed" }, plot);
        var gridH25 = svg("line", { "class": "ce-grid ce-dashed" }, plot);
        var gridH75 = svg("line", { "class": "ce-grid ce-dashed" }, plot);
        var crossH = svg("line", { "class": "ce-grid" }, plot);
        var crossV = svg("line", { "class": "ce-grid" }, plot);
        var refDiag = svg("line", { "class": "ce-diag" }, plot);
        var curveLine = svg("polyline", { "class": "ce-curve" }, plot);
        var handles = svg("g", null, plot);
        var liveDot = svg("circle", { r: 3.5, "class": "ce-live" }, plot);

        // The DependencyProperties, as the bindings feed them.
        var curveString = item[p.curve] == null ? "0,0;1,1" : item[p.curve];
        var points = CurveLut.parse(curveString);
        var dragIndex = -1, dragging = false, pending = false, hover = -1;
        var keyAt = { index: 0 };
        var width = 0, glowsMade = false, handleGlow = "", dotGlow = "";

        function num(prop, fallback) {
            var v = prop ? item[prop] : undefined;
            return typeof v === "number" ? v : fallback;
        }
        function plotWidth() { return Math.max(width, 1); }

        function curveToPixel(cx, cy) {
            var w = plotWidth(), hh = chartHeight;
            return signed ? [w / 2 + cx * (w / 2), hh / 2 - cy * (hh / 2)] : [cx * w, (1 - cy) * hh];
        }

        function pixelToCurve(px, py) {
            var w = plotWidth(), hh = chartHeight;
            return signed ? [(px - w / 2) / (w / 2), (hh / 2 - py) / (hh / 2)] : [px / w, 1 - py / hh];
        }

        // InputToPixel (295-335): the whole pipeline's output for an input.
        function inputToPixel(input, lut) {
            var w = plotWidth(), hh = chartHeight, dzN = num(p.deadZone, 0) / 100, mrN, output, rem;
            if (signed) {
                mrN = (input >= 0 ? num(p.maxRange, 100) : num(p.maxRangeNeg, 100)) / 100;
                if (mrN <= dzN) mrN = dzN + 0.01;
                var sign = input > 0 ? 1 : input < 0 ? -1 : 0, mag = Math.abs(input);
                if (mag < dzN) output = 0;
                else {
                    rem = Math.min((mag - dzN) / (mrN - dzN), 1);
                    output = sign * (lut ? CurveLut.lookup(lut, rem) : rem);
                }
                return [(input + 1) * (w / 2), (1 - output) * (hh / 2)];
            }
            mrN = num(p.maxRange, 100) / 100;
            if (mrN <= dzN) mrN = dzN + 0.01;
            if (input < dzN) output = 0;
            else {
                rem = Math.min((input - dzN) / (mrN - dzN), 1);
                output = lut ? CurveLut.lookup(lut, rem) : rem;
            }
            return [input * w, (1 - output) * hh];
        }

        function line(l, x1, y1, x2, y2) {
            l.setAttribute("x1", x1); l.setAttribute("y1", y1);
            l.setAttribute("x2", x2); l.setAttribute("y2", y2);
        }

        function makeGlows() {
            if (glowsMade) return;
            glowsMade = true;
            // ThemeLook.Glow(8, 0.45) in the accent, and the live dot's
            // DotGlow at BlurRadius 8 and Opacity 0.9 (InitVisuals 222-228).
            handleGlow = glow(plot, 4000, chartHeight, look("EmberColor", "#FF6B2C"), 8, 0.45);
            dotGlow = glow(plot, 4000, chartHeight, look("EmberDotGlowColor", "#FF8228"), 8, 0.9);
            liveDot.setAttribute("filter", dotGlow);
        }

        function drawAll() {
            makeGlows();
            var w = plotWidth(), hh = chartHeight;
            plot.setAttribute("width", w);
            plot.setAttribute("height", hh);
            line(crossH, 0, hh / 2, w, hh / 2);
            line(crossV, w / 2, 0, w / 2, hh);
            line(gridV25, w * 0.25, 0, w * 0.25, hh);
            line(gridV75, w * 0.75, 0, w * 0.75, hh);
            line(gridH25, 0, hh * 0.25, w, hh * 0.25);
            line(gridH75, 0, hh * 0.75, w, hh * 0.75);
            line(refDiag, 0, hh, w, 0);
            drawCurveLine();
            drawControlPoints();
            updateLiveDot();
        }

        // DrawCurveLine (376-401): from the curve the binding holds, so a
        // drag moves the handles and the line follows on release.
        function drawCurveLine() {
            var samples = Math.max(Math.floor(plotWidth()), 2), pts = [], lut = CurveLut.getOrBuild(curveString);
            for (var i = 0; i <= samples; i++) {
                var input = signed ? i / samples * 2 - 1 : i / samples;
                pts.push(inputToPixel(input, lut).join(","));
            }
            curveLine.setAttribute("points", pts.join(" "));
        }

        function markedIndex() {
            return dragging ? dragIndex : document.activeElement === root ? keyAt.index : -1;
        }

        function paintHandle(c, hot) {
            c.setAttribute("class", hot ? "ce-handle hot" : "ce-handle");
            if (hot) c.setAttribute("filter", handleGlow);
            else c.removeAttribute("filter");
        }

        // DrawControlPoints (403-442). A WPF ellipse's stroke stays inside
        // its box, so the circle is drawn half a stroke in.
        function drawControlPoints() {
            handles.textContent = "";
            keyAt.index = clamp(keyAt.index, 0, Math.max(0, points.length - 1));
            var marked = markedIndex();
            points.forEach(function (pt, i) {
                var px = curveToPixel(pt[0], pt[1]);
                var c = svg("circle", { cx: px[0], cy: px[1], r: PointRadius - 0.75 }, handles);
                svg("title", null, c).textContent = "(" + pt[0].toFixed(2) + ", " + pt[1].toFixed(2) + ")";
                paintHandle(c, i === marked || (i === hover && !dragging));
                c.addEventListener("pointerenter", function () {
                    hover = i;
                    if (!dragging) paintHandle(c, true);
                });
                c.addEventListener("pointerleave", function () {
                    if (hover === i) hover = -1;
                    if (i !== markedIndex()) paintHandle(c, false);
                });
            });
        }

        function updateLiveDot() {
            var px = inputToPixel(num(p.live, 0), CurveLut.getOrBuild(curveString));
            liveDot.setAttribute("cx", px[0]);
            liveDot.setAttribute("cy", px[1]);
        }

        // UpdateDragReadout (462-478): "62, 48" in curve percent beside the
        // grabbed point, or the point the keys act on.
        function updateReadout() {
            var marked = markedIndex();
            if (marked < 0 || marked >= points.length) return;
            var pt = points[marked];
            readout.textContent = roundEven(pt[0] * 100) + ", " + roundEven(pt[1] * 100);
            readout.hidden = false;
            var px = curveToPixel(pt[0], pt[1]), rw = readout.offsetWidth, rh = readout.offsetHeight;
            readout.style.left = clamp(px[0] + 10, 0, Math.max(0, plotWidth() - rw)) + "px";
            readout.style.top = clamp(px[1] - rh - 8, 0, Math.max(0, chartHeight - rh)) + "px";
        }

        function hideReadout() { readout.hidden = true; }

        function parseAndDraw() {
            points = CurveLut.parse(curveString == null ? "0,0;1,1" : curveString);
            drawAll();
        }

        // CommitPoints (666-673): the curve goes to the box, which writes
        // it back as the item's property.
        function commit() {
            curveString = CurveLut.serialize(points);
            src.set(item, p.curve, curveString);
            drawCurveLine();
            drawControlPoints();
            updateLiveDot();
        }

        function pointerAt(e) {
            var r = canvas.getBoundingClientRect();
            return [e.clientX - r.left, e.clientY - r.top];
        }

        function hitTest(pos) {
            for (var i = points.length - 1; i >= 0; i--) {
                var px = curveToPixel(points[i][0], points[i][1]), dx = pos[0] - px[0], dy = pos[1] - px[1];
                if (dx * dx + dy * dy <= HitRadius * HitRadius) return i;
            }
            return -1;
        }

        function endDrag(capture) {
            if (!dragging) return;
            dragging = false;
            dragIndex = -1;
            if (capture !== false && canvas.hasPointerCapture && canvas.hasPointerCapture(capture)) canvas.releasePointerCapture(capture);
            hideReadout();
            if (pending) {
                // A curve the box sent during the drag gives way to the one
                // the drag made, as the binding would have overwritten it.
                pending = false;
            }
            commit();
        }

        // A mouse click clears keyboard focus (MainWindow), so the keys'
        // mark never shows to the mouse: the editor takes no focus from it.
        canvas.addEventListener("mousedown", function (e) {
            e.preventDefault();
            if (document.activeElement === root) root.blur();
            if (e.button !== 0 || dragging || e.detail !== 2) return;
            var pos = pointerAt(e);
            if (hitTest(pos) >= 0) return;
            var c = pixelToCurve(pos[0], pos[1]);
            if (addPoint(points, c[0], c[1], signed) >= 0) commit();
        });

        canvas.addEventListener("pointerdown", function (e) {
            if (e.button !== 0) return;
            var hit = hitTest(pointerAt(e));
            if (hit < 0) return;
            dragIndex = hit;
            dragging = true;
            canvas.setPointerCapture(e.pointerId);
            drawControlPoints();
            updateReadout();
        });

        canvas.addEventListener("pointermove", function (e) {
            if (!dragging || dragIndex < 0 || dragIndex >= points.length) return;
            var pos = pointerAt(e), c = pixelToCurve(pos[0], pos[1]);
            dragPoint(points, dragIndex, c[0], c[1]);
            drawCurveLine();
            drawControlPoints();
            updateLiveDot();
            updateReadout();
        });

        canvas.addEventListener("pointerup", function (e) {
            if (e.button === 0 && dragging) endDrag(e.pointerId);
        });

        // Canvas_LostMouseCapture (550-557).
        canvas.addEventListener("lostpointercapture", function () { endDrag(false); });

        // Canvas_MouseRightButtonDown (590-615): an inner point goes.
        canvas.addEventListener("contextmenu", function (e) {
            e.preventDefault();
            var hit = hitTest(pointerAt(e));
            if (hit > 0 && hit < points.length - 1) {
                if (dragging) {
                    dragging = false;
                    dragIndex = -1;
                    hideReadout();
                }
                points.splice(hit, 1);
                commit();
            }
        });

        // OnKeyDown (805-825).
        root.addEventListener("keydown", function (e) {
            if (e.defaultPrevented || dragging || e.target !== root) return;
            var key = KEY_NAMES[e.key];
            if (!key) return;
            var mods = e.ctrlKey || e.altKey || e.metaKey ? OTHER : e.shiftKey ? SHIFT : 0;
            var lut = CurveLut.getOrBuild(curveString);
            var result = applyKey(points, keyAt, mods, key, function (x) { return lut ? CurveLut.lookup(lut, x) : x; });
            if (result === KEY.Ignored) return;
            e.preventDefault();
            if (result === KEY.Changed) commit();
            else drawControlPoints();
            updateReadout();
            root.setAttribute("aria-valuetext", pointText());
        });

        root.addEventListener("focus", function () {
            if (dragging) return;
            drawControlPoints();
            updateReadout();
            root.setAttribute("aria-valuetext", pointText());
        });
        root.addEventListener("blur", function () {
            if (dragging) return;
            hideReadout();
            drawControlPoints();
        });

        // PointText (772-783).
        function pointText() {
            if (!points.length) return "";
            var i = clamp(keyAt.index, 0, points.length - 1);
            return format(SW.CurveEditor_PointFormat, [i + 1, points.length, roundEven(points[i][0] * 100), roundEven(points[i][1] * 100)]);
        }

        // The width follows the column, and a new width redraws.
        var sizer = new ResizeObserver(function () {
            var w = canvas.clientWidth;
            if (w === width) return;
            width = w;
            drawAll();
        });
        sizer.observe(canvas);
        src.offs.push(function () { sizer.disconnect(); });

        // OnCurveStringChanged, OnDisplayParamChanged, OnLiveInputChanged
        // (854-870).
        src.watch(item, p.curve, function (v) {
            if (v === curveString) return;
            curveString = v;
            if (dragging) pending = true;
            else src.frame(parseAndDraw);
        });
        src.watch(item, [p.deadZone, p.maxRange, p.maxRangeNeg].filter(Boolean), function () { src.frame(drawAll); });
        if (p.live) src.watch(item, p.live, function () { src.frame(updateLiveDot); });

        return root;
    }

    // TriggerTravelArc (Controls/TriggerTravelArc.xaml, .xaml.cs)
    // A quarter arc: rest at its right end, full pull at its top. The
    // dotted steel arc, ticks at the range's ends, a cold needle at the raw
    // pull and an ember sweep to the output.

    function travelArc(size) {
        var g = size || 90, pad = 7, r = Math.max(g - 2 * pad, 1), cx = pad, cy = g - pad;
        var root = svg("svg", { width: g, height: g, viewBox: "0 0 " + g + " " + g, "class": "travel-arc", "aria-hidden": "true" });
        function at(t, rad) {
            var a = clamp(t, 0, 1) * Math.PI / 2;
            return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)];
        }
        function arc(t0, t1, rad) {
            return "M" + at(t0, rad).join(",") + " A" + rad + "," + rad + " 0 0 0 " + at(t1, rad).join(",");
        }
        var base = svg("path", { d: arc(0, 1, r), "class": "ta-base" }, root);
        var tickMin = svg("line", { "class": "ta-tick" }, root);
        var tickMax = svg("line", { "class": "ta-tick" }, root);
        var sweep = svg("path", { "class": "ta-sweep" }, root);
        var needle = svg("line", { "class": "ta-needle" }, root);
        // A round end cap on the needle's tip alone, as WPF sets one.
        var tip = svg("circle", { r: 0.75, "class": "ta-needle-tip" }, root);
        sweep.setAttribute("filter", glow(root, g, g, look("EmberColor", "#FF6B2C"), 8, 0.5));
        base.setAttribute("stroke-dasharray", "0 4.8");

        function setLine(l, a, b) {
            l.setAttribute("x1", a[0]); l.setAttribute("y1", a[1]);
            l.setAttribute("x2", b[0]); l.setAttribute("y2", b[1]);
        }
        return {
            el: root,
            range: function (min, max) {
                var t0 = clamp(min, 0, 100) / 100, t1 = clamp(max, 0, 100) / 100;
                setLine(tickMin, at(t0, r - 5), at(t0, r + 5));
                setLine(tickMax, at(t1, r - 5), at(t1, r + 5));
            },
            out: function (v) {
                var t = clamp(v, 0, 1);
                sweep.style.display = t <= 0.001 ? "none" : "";
                if (t > 0.001) sweep.setAttribute("d", arc(0, t, r));
            },
            raw: function (v) {
                var t = clamp(v, 0, 1), end = at(t, r + 3);
                setLine(needle, at(t, 6), end);
                tip.setAttribute("cx", end[0]);
                tip.setAttribute("cy", end[1]);
            }
        };
    }

    // RangeSlider (Controls/RangeSlider.cs, Themes/Generic.xaml 5-105)
    // Two thumbs on one track, each a Tab stop the keys move. opts: { min,
    // max, label, onLower(v), onUpper(v), done() }.

    var SmallStep = 1, LargeStep = 10;

    function rangeSlider(opts) {
        var min = opts.min || 0, max = opts.max == null ? 100 : opts.max;
        var lower = min, upper = max, active = null;
        var root = h("div", "range-slider");
        el("div", "range-slider-track", null, root);
        var fill = el("div", "range-slider-fill", null, root);
        var thumbs = [false, true].map(function (isUpper) {
            var t = el("div", "range-thumb", null, root);
            el("span", "range-thumb-dot", null, t);
            t.tabIndex = 0;
            t.setAttribute("role", "slider");
            t.setAttribute("aria-label", opts.label ? (isUpper ? opts.label + ", " + SW.Common_To : opts.label) : "");
            t.isUpper = isUpper;
            return t;
        });

        function usable() { return root.clientWidth - 20; }

        function render() {
            var w = usable(), range = max - min;
            if (w <= 0 || range <= 0) return;
            var lo = (lower - min) / range * w, hi = (upper - min) / range * w;
            thumbs[0].style.left = lo + "px";
            thumbs[1].style.left = hi + "px";
            fill.style.left = (lo + 10) + "px";
            fill.style.width = Math.max(0, hi - lo) + "px";
            thumbs.forEach(function (t) {
                var b = bounds(t.isUpper);
                t.setAttribute("aria-valuenow", t.isUpper ? upper : lower);
                t.setAttribute("aria-valuemin", b[0]);
                t.setAttribute("aria-valuemax", b[1]);
            });
        }

        function bounds(isUpper) { return isUpper ? [lower, max] : [min, upper]; }

        // SetEnd (168-174).
        function setEnd(isUpper, v) {
            var b = bounds(isUpper);
            v = round(clamp(v, b[0], b[1]), 1);
            if (isUpper ? v === upper : v === lower) return;
            if (isUpper) upper = v;
            else lower = v;
            render();
            (isUpper ? opts.onUpper : opts.onLower)(v);
        }

        // Nudged (181-191): the slider reads left to right in every
        // language, so Left and Down always lower it.
        function nudged(v, key, least, most) {
            switch (key) {
                case "ArrowLeft": case "ArrowDown": return Math.max(least, v - SmallStep);
                case "ArrowRight": case "ArrowUp": return Math.min(most, v + SmallStep);
                case "PageDown": return Math.max(least, v - LargeStep);
                case "PageUp": return Math.min(most, v + LargeStep);
                case "Home": return least;
                case "End": return most;
            }
            return NaN;
        }

        thumbs.forEach(function (t) {
            var grab = 0;
            t.addEventListener("keydown", function (e) {
                var b = bounds(t.isUpper), next = nudged(t.isUpper ? upper : lower, e.key, b[0], b[1]);
                if (isNaN(next)) return;
                e.preventDefault();
                setEnd(t.isUpper, next);
                if (opts.done) opts.done();
            });
            // A Thumb's DragDelta is the pointer's distance from where it
            // took the thumb, so the thumb follows the pointer (204-220).
            t.addEventListener("pointerdown", function (e) {
                if (e.button !== 0) return;
                e.preventDefault();
                grab = e.clientX - t.getBoundingClientRect().left;
                active = t;
                t.classList.add("dragging");
                t.setPointerCapture(e.pointerId);
            });
            t.addEventListener("pointermove", function (e) {
                if (active !== t) return;
                var w = usable();
                if (w <= 0) return;
                var delta = (e.clientX - t.getBoundingClientRect().left - grab) / w * (max - min);
                var v = t.isUpper ? upper : lower, b = bounds(t.isUpper);
                setEnd(t.isUpper, round(clamp(v + delta, b[0], b[1]), 1));
            });
            function release() {
                if (active !== t) return;
                active = null;
                t.classList.remove("dragging");
                if (opts.done) opts.done();
            }
            t.addEventListener("pointerup", release);
            t.addEventListener("lostpointercapture", release);
        });

        var sizer = new ResizeObserver(render);
        sizer.observe(root);

        return {
            el: root,
            stop: function () { sizer.disconnect(); },
            // CoerceLowerValue and CoerceUpperValue (88-104). The end under
            // the pointer keeps its place while the box answers.
            set: function (lo, hi) {
                var dragLower = active === thumbs[0], dragUpper = active === thumbs[1];
                if (!dragUpper) upper = round(Math.min(Math.max(hi, dragLower ? lower : Math.max(lo, min)), max), 1);
                if (!dragLower) lower = round(Math.min(Math.max(lo, min), upper), 1);
                render();
            }
        };
    }

    // The stick's radar (PadPage.xaml 5186-5371)
    // The ground, the deadzone's shapes by PadForge's converters
    // (CrossGeometryConverter, SlopedWedgeGeometryConverter,
    // PercentToSizeConverter, NormToCanvasConverter), the measured
    // boundary, the trail and the peak, and the two dots.

    // A PointCollection's invariant text, "x,y x,y ...", as the points of
    // an SVG polygon. Text that is not pairs of numbers draws nothing.
    var POINT_NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
    function polygonPoints(text) {
        if (typeof text !== "string") return "";
        var parts = text.trim().split(/[\s,]+/), out = [];
        if (parts.length < 2 || parts.length % 2) return "";
        for (var i = 0; i < parts.length; i += 2) {
            if (!POINT_NUMBER.test(parts[i]) || !POINT_NUMBER.test(parts[i + 1])) return "";
            out.push(Number(parts[i]) + "," + Number(parts[i + 1]));
        }
        return out.join(" ");
    }

    var TrailDots = 46, TrailSpacing = 0.02, TrailFadeMs = 1100, TrailDot = 3;
    var PeakInner = 92, PeakOuter = 99, PeakDecayMs = 3000, PeakLeast = 0.02;

    function stickRadar(src, item, peakReadout) {
        var box = h("div", "stick-radar");
        var s = svg("svg", { width: 200, height: 200, viewBox: "0 0 200 200", "class": "stick-radar-plot", "aria-hidden": "true" }, box);
        svg("circle", { cx: 100, cy: 100, r: 99.5, "class": "radar-ring" }, s);
        svg("circle", { cx: 100, cy: 100, r: 32.5, "class": "radar-grid" }, s);
        svg("circle", { cx: 100, cy: 100, r: 65.5, "class": "radar-grid" }, s);
        svg("line", { x1: 100, y1: 6, x2: 100, y2: 194, "class": "radar-grid" }, s);
        svg("line", { x1: 6, y1: 100, x2: 194, y2: 100, "class": "radar-grid" }, s);
        var boundary = svg("polygon", { "class": "radar-boundary" }, s);
        var cross = svg("path", { "class": "dz-faint" }, s);
        var rect = svg("rect", { "class": "dz-dead" }, s);
        var ring = svg("ellipse", { cx: 100, cy: 100, "class": "dz-dead" }, s);
        var wedges = svg("path", { "class": "dz-faint" }, s);
        var anti = svg("ellipse", { cx: 100, cy: 100, "class": "radar-anti" }, s);
        var trailLayer = svg("g", null, s);
        var raw = svg("circle", { r: 4, "class": "radar-raw" }, s);
        var out = svg("circle", { r: 5, "class": "radar-out" }, s);
        raw.setAttribute("filter", glow(s, 200, 200, look("ColdInputColor", "#58B6E4"), 9, 0.9));
        out.setAttribute("filter", glow(s, 200, 200, look("EmberDotGlowColor", "#FF8228"), 12, 0.95));

        function n(prop) { var v = item[prop]; return typeof v === "number" ? v : 0; }
        function shown(e, on) { e.style.display = on ? "" : "none"; }

        function drawShapes() {
            var dzx = n("DeadZoneX"), dzy = n("DeadZoneY"), axial = !!item.IsAxialShape;
            // CrossGeometryConverter: a band each way, as one outline.
            var a = dzx, b = dzy, d = "";
            if (a > 0 && b > 0) {
                d = "M" + (100 - a) + ",0H" + (100 + a) + "V" + (100 - b) + "H200V" + (100 + b) + "H" + (100 + a) +
                    "V200H" + (100 - a) + "V" + (100 + b) + "H0V" + (100 - b) + "H" + (100 - a) + "Z";
            } else if (a > 0) d = "M" + (100 - a) + ",0H" + (100 + a) + "V200H" + (100 - a) + "Z";
            else if (b > 0) d = "M0," + (100 - b) + "H200V" + (100 + b) + "H0Z";
            cross.setAttribute("d", d);
            shown(cross, axial && d);
            // The rectangle and the ellipse: 2 x DeadZone wide, centered.
            var whole = dzx > 0 && dzy > 0;
            rect.setAttribute("x", 100 - dzx + 0.5);
            rect.setAttribute("y", 100 - dzy + 0.5);
            rect.setAttribute("width", Math.max(0, 2 * dzx - 1));
            rect.setAttribute("height", Math.max(0, 2 * dzy - 1));
            shown(rect, axial && whole);
            ring.setAttribute("rx", Math.max(0, dzx - 0.5));
            ring.setAttribute("ry", Math.max(0, dzy - 0.5));
            shown(ring, (item.IsRadialShape || item.IsHybridShape) && whole);
            // SlopedWedgeGeometryConverter: four triangles from the center.
            var xn = dzx / 100 * 100, yn = dzy / 100 * 100;
            wedges.setAttribute("d",
                "M100,100L" + (100 - xn) + ",0L" + (100 + xn) + ",0Z" +
                "M100,100L" + (100 - xn) + ",200L" + (100 + xn) + ",200Z" +
                "M100,100L200," + (100 - yn) + "L200," + (100 + yn) + "Z" +
                "M100,100L0," + (100 - yn) + "L0," + (100 + yn) + "Z");
            shown(wedges, !!item.HasSlopedWedges);
            var ax = n("AntiDeadZoneX"), ay = n("AntiDeadZoneY");
            anti.setAttribute("rx", Math.max(0, ax - 0.5));
            anti.setAttribute("ry", Math.max(0, ay - 0.5));
            shown(anti, ax > 0 && ay > 0);
            // BoundaryPolygonPoints: a WPF PointCollection, which the box
            // sends as its invariant text, "x,y x,y ...". None, or an empty
            // one, draws nothing (PadPage.xaml 5202-5210).
            boundary.setAttribute("points", polygonPoints(item.BoundaryPolygonPoints));
        }

        // NormToCanvasConverter "200,9" and "200,11": the dot's corner,
        // clamped inside the plot.
        function drawDots() {
            raw.setAttribute("cx", clamp(n("RawPosX") * 200 - 4.5, 0, 191) + 4.5);
            raw.setAttribute("cy", clamp(n("RawPosY") * 200 - 4.5, 0, 191) + 4.5);
            out.setAttribute("cx", clamp(n("LiveX") * 200 - 5.5, 0, 189) + 5.5);
            out.setAttribute("cy", clamp(n("LiveY") * 200 - 5.5, 0, 189) + 5.5);
        }

        // StickTrailBehavior: 46 dots for each signal, laid every 0.02
        // along the path, fading over 1.1 s. It never starts with
        // animations off.
        function signal(cls) {
            var sg = { dots: [], xs: [], ys: [], age: [], head: 0, count: 0, lastX: 0, lastY: 0, hasLast: false };
            for (var i = 0; i < TrailDots; i++) {
                var c = svg("circle", { r: TrailDot / 2, "class": cls, opacity: 0 }, trailLayer);
                sg.dots.push(c);
                sg.xs.push(0); sg.ys.push(0); sg.age.push(0);
            }
            return sg;
        }
        function emit(sg, x, y) {
            sg.xs[sg.head] = x;
            sg.ys[sg.head] = y;
            sg.age[sg.head] = 0;
            sg.head = (sg.head + 1) % TrailDots;
            if (sg.count < TrailDots) sg.count++;
        }
        function step(sg, x, y) {
            if (!sg.hasLast) {
                sg.lastX = x;
                sg.lastY = y;
                sg.hasLast = true;
            }
            var dx = x - sg.lastX, dy = y - sg.lastY, dist = Math.sqrt(dx * dx + dy * dy), guard = 0;
            while (dist >= TrailSpacing && guard++ < TrailDots) {
                var t = TrailSpacing / dist;
                sg.lastX += dx * t;
                sg.lastY += dy * t;
                emit(sg, sg.lastX, sg.lastY);
                dx = x - sg.lastX;
                dy = y - sg.lastY;
                dist = Math.sqrt(dx * dx + dy * dy);
            }
            for (var i = 0; i < sg.count; i++) {
                var idx = (sg.head - sg.count + i + TrailDots * 2) % TrailDots;
                sg.age[idx] += 16;
                var alpha = (i + 1) / sg.count * 0.5 * Math.max(0, 1 - sg.age[idx] / TrailFadeMs);
                var dot = sg.dots[idx];
                dot.setAttribute("opacity", alpha);
                dot.setAttribute("cx", sg.xs[idx] * 200);
                dot.setAttribute("cy", sg.ys[idx] * 200);
            }
            while (sg.count > 0) {
                var tail = (sg.head - sg.count + TrailDots) % TrailDots;
                if (sg.age[tail] < TrailFadeMs) break;
                sg.dots[tail].setAttribute("opacity", 0);
                sg.count--;
            }
        }

        var animate = animationsOn();
        var rawTrail = animate ? signal("trail-raw") : null, outTrail = animate ? signal("trail-out") : null;

        // StickPeakHoldBehavior: a tick at the rim at the farthest output
        // since the peak last re-armed, and its percent beside "Peak".
        var tick = svg("line", { "class": "peak-tick", opacity: 0 }, trailLayer);
        var peak = { mag: 0, age: 0, has: false };
        function writePeak(mag) {
            if (peakReadout) peakReadout.textContent = clamp(roundEven(mag * 100), 0, 100) + "%";
        }
        function stepPeak() {
            var dx = n("LiveX") - 0.5, dy = n("LiveY") - 0.5, mag = Math.min(1, 2 * Math.sqrt(dx * dx + dy * dy));
            if (mag >= peak.mag && mag > PeakLeast) {
                peak.mag = mag;
                peak.age = 0;
                peak.has = true;
                var angle = Math.atan2(dy, dx);
                tick.setAttribute("x1", 100 + PeakInner * Math.cos(angle));
                tick.setAttribute("y1", 100 + PeakInner * Math.sin(angle));
                tick.setAttribute("x2", 100 + PeakOuter * Math.cos(angle));
                tick.setAttribute("y2", 100 + PeakOuter * Math.sin(angle));
                tick.setAttribute("opacity", 1);
                writePeak(peak.mag);
                return;
            }
            if (!peak.has || !animate) return;
            peak.age += 16;
            var alpha = 1 - peak.age / PeakDecayMs;
            if (alpha > 0) {
                tick.setAttribute("opacity", alpha);
                return;
            }
            peak.has = false;
            peak.mag = 0;
            tick.setAttribute("opacity", 0);
            writePeak(mag);
        }
        writePeak(0);

        // The behaviors' 16 ms timers, which run while the plot shows: the
        // section is mounted only while it shows, and a hidden tab skips.
        src.every(16, function () {
            if (document.hidden || !box.isConnected) return;
            if (rawTrail) {
                step(rawTrail, n("RawPosX"), n("RawPosY"));
                step(outTrail, n("LiveX"), n("LiveY"));
            }
            stepPeak();
        });

        drawShapes();
        drawDots();
        src.watch(item, ["DeadZoneX", "DeadZoneY", "AntiDeadZoneX", "AntiDeadZoneY", "IsAxialShape", "IsRadialShape",
            "IsHybridShape", "HasSlopedWedges", "BoundaryPolygonPoints"], function () { src.frame(drawShapes); });
        src.watch(item, ["RawPosX", "RawPosY", "LiveX", "LiveY"], function () { src.frame(drawDots); });
        return box;
    }

    // LabeledShapeIcon (Views/Controls/LabeledShapeIcon.xaml, .xaml.cs)
    // The stick or trigger shape on the 512 grid in ember, and the label
    // as a knockout in the display face, its ink centered at (256, 256) on
    // a stick and (256, 240) on a trigger, narrowed to fit.

    var SHAPES = {
        stick: Icons.STICK,
        triggerLeft: "M404.07,376.92a30.76,30.76,0,0,1-1.95-2.73c-60.72-96.54-25.86-219-17.11-245.72.92-2.79,15.68-30.76-13.66-35.17-2.54-.38-5-1.09-7.57-1.09H139.45a26.66,26.66,0,0,0-25,17.14c-17.16,45.89-14.79,123-14.45,131.94,0,.58.06,1.15.11,1.72C112.4,382.06,233.75,414.53,254.94,419.15a26.82,26.82,0,0,0,5.79.64H385.27a26.56,26.56,0,0,0,10.48-2.11C424.22,405.38,408.31,382.29,404.07,376.92Z",
        triggerRight: "M397.58,109.35a26.66,26.66,0,0,0-25-17.14H148.22c-2.57,0-5,.71-7.57,1.09-29.33,4.41-14.58,32.38-13.66,35.17,8.75,26.71,43.61,149.18-17.11,245.72a30.76,30.76,0,0,1-1.95,2.73c-4.24,5.37-20.15,28.46,8.32,40.76a26.56,26.56,0,0,0,10.48,2.11H251.27a26.82,26.82,0,0,0,5.79-.64C278.25,414.53,399.6,382.06,411.92,243c.05-.57.09-1.14.11-1.72C412.37,232.31,414.74,155.24,397.58,109.35Z"
    };

    var meter = null;
    function inkBounds(text, size) {
        meter = meter || document.createElement("canvas").getContext("2d");
        var family = look("DisplayFontFamily", "\"Segoe UI Variable Display\", \"Segoe UI\", sans-serif");
        meter.font = "600 " + size + "px " + family;
        var m = meter.measureText(text);
        return {
            x: -m.actualBoundingBoxLeft, y: -m.actualBoundingBoxAscent,
            w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
        };
    }

    function shapeIcon(kind, label, size) {
        var s = svg("svg", { width: size, height: size, viewBox: "0 0 512 512", "class": "labeled-shape-icon", "aria-hidden": "true" });
        svg("path", { d: SHAPES[kind], "class": "lsi-shape" }, s);
        if (label) {
            var stick = kind === "stick", one = label.length <= 1;
            var fontSize = stick ? (one ? 220 : 170) : (one ? 260 : 210);
            var t = svg("text", { x: 0, y: 0, "font-size": fontSize, "class": "lsi-label" }, s);
            t.textContent = label;
            var b = inkBounds(label, fontSize), room = stick ? 137 : 165;
            var scale = b.w > room ? room / b.w : 1, cy = stick ? 256 : 240;
            var tx = 256 - (b.x + b.w / 2) * scale, ty = cy - (b.y + b.h / 2) * scale;
            t.setAttribute("transform", "translate(" + tx + " " + ty + ") scale(" + scale + ")");
        }
        return s;
    }

    global.BoxSticks = {
        CurveLut: CurveLut, dragPoint: dragPoint, addPoint: addPoint, applyKey: applyKey, KEY: KEY, SHIFT: SHIFT, OTHER: OTHER
    };


    // The section's rows and panels
    // A row is the shared SettingRow, a card the shared CardBorder, and the
    // parts that fold the shared MoreRow, FoldCard and FoldList
    // (controls/, web/README.md). PadForge's other panels
    // (Controls/TileGridPanel.cs, PartBodyPanel.cs, FlexLinePanel.cs) are
    // laid out by pad-sticks.css, with the little each needs in script
    // here, as are the row parts the section's styles draw (PadPage.xaml
    // 277-325 and 4994-5049, App.xaml 666-800 and 1294-1363,
    // ControllerIcons.xaml 91-101, 204-261, 747-765 and 1004-1044). Each
    // takes PadForge's class name, so the shared one replaces it when it
    // lands in controls/ (web/README.md, Coming next).

    // Double.ToString() as a TextBox bound to a double shows it: the
    // shortest text that reads back as the number, in E notation under
    // 1E-04 and from 1E+15 (.NET Core 3.0 and later).
    function numText(v) {
        if (typeof v !== "number") return v == null ? "" : String(v);
        if (v !== v) return "NaN";
        if (!isFinite(v)) return v > 0 ? "Infinity" : "-Infinity";
        if (v === 0) return 1 / v < 0 ? "-0" : "0";
        var a = Math.abs(v);
        if (a < 1e-4 || a >= 1e15) {
            var m = v.toExponential().split("e"), e = Math.abs(+m[1]);
            return m[0] + "E" + (+m[1] < 0 ? "-" : "+") + (e < 10 ? "0" : "") + e;
        }
        return String(v);
    }

    // A custom format of "0" or "0.00": .NET rounds the exact value half
    // away from zero, as toFixed does.
    function fixed(v, digits) {
        return typeof v === "number" && isFinite(v) ? v.toFixed(digits) : "";
    }

    // What a TextBox's binding reads back from typed text: a double by
    // NumberStyles.Float, an int by NumberStyles.Integer, in the invariant
    // form. Undefined for text that is not one, which the binding keeps
    // out of the source and marks invalid.
    var TYPED_FLOAT = /^[\t\n\v\f\r ]*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[\t\n\v\f\r ]*$/;
    var TYPED_INT = /^[\t\n\v\f\r ]*[+-]?\d+[\t\n\v\f\r ]*$/;
    function parseTyped(text, isInt) {
        var t = text.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g, "");
        if (isInt) {
            if (!TYPED_INT.test(text)) return undefined;
            var n = Number(t);
            return n >= -2147483648 && n <= 2147483647 ? n : undefined;
        }
        if (!TYPED_FLOAT.test(text)) return undefined;
        var v = Number(t);
        return isFinite(v) ? v : undefined;
    }

    // A one-shot timer the section stops on close.
    Source.prototype.later = function (ms, fn) {
        if (this.closed) return;
        var self = this, id = global.setTimeout(function () {
            var i = self.timeouts.indexOf(id);
            if (i >= 0) self.timeouts.splice(i, 1);
            if (!self.closed) fn();
        }, ms);
        this.timeouts.push(id);
    };

    // A control that asked the box to write a value shows the box's value
    // again a moment later, as a WPF binding reads its source back after
    // writing it. The box answers every set it applies with the value the
    // member holds after it, taken, clamped or refused.
    // A set it cannot apply is logged and dropped with no answer
    // (Errors), and without this the control would keep a value the box
    // never took.
    var SETTLE_MS = 400;
    Source.prototype.settle = function (obj, prop, fn) {
        this.later(SETTLE_MS, function () { fn(obj[prop]); });
    };

    // Whether the box offers a command on an object: the commands it can
    // run are named in the object's $commands. A button for a command the
    // box does not have stays disabled.
    Source.prototype.has = function (obj, command) {
        return !!obj && Array.isArray(obj.$commands) && obj.$commands.indexOf(command) >= 0;
    };

    // Whether the box sent a member of an object at all.
    function sent(obj, prop) {
        return !!obj && Object.prototype.hasOwnProperty.call(obj, prop);
    }

    function show(e, on) { e.hidden = !on; }

    // Words on a row

    // DzLabel, DzFirstLabel and EndsLabel (PadPage.xaml 4994-5017,
    // 455-460): a row's label.
    function rowLabel(cls, words, tip) {
        var t = h("span", cls, words);
        if (tip) t.title = tip;
        return t;
    }

    // DzPercent, FieldUnit (510-515): a value's unit, 6 after it.
    function unit(words) { return h("span", "dz-percent", words); }

    // DzDigitRoom (5039-5042): the room of a raw value in a row with none.
    function digitRoom() { return h("span", "dz-digit-room"); }

    // CardSubsectionTitle (5044-5049) and CardDescription
    // (ControllerIcons.xaml 255-261).
    function subTitle(words) { return h("div", "card-subsection-title", words); }
    function description(words) { return h("div", "card-description", words); }

    // A StackPanel: its parts one under the next, each margin kept whole.
    function stack(cls) { return h("div", "stack-panel" + (cls ? " " + cls : "")); }

    // ChipSteel (ControllerIcons.xaml 91-101): the card head's quiet tag.
    function chipSteel(words) {
        var c = h("span", "chip-steel");
        c.appendChild(h("span", null, words));
        return c;
    }

    // Buttons

    // A button that runs a command of the box's. It is enabled while the
    // box offers the command and nothing around it is disabled (setEnabled,
    // as a disabled row disables what it holds).
    function commandButton(src, b, obj, command, arg) {
        var outer = true;
        function sync() { b.disabled = !outer || !src.has(obj, command); }
        sync();
        b.addEventListener("click", function () {
            if (outer && src.has(obj, command)) src.invoke(obj, command, arg);
        });
        b.setEnabled = function (on) { outer = !!on; sync(); };
        return b;
    }

    // The reset buttons are the shared ones (controls/controls.js,
    // web/README.md "Reset buttons"), which draw the glyph and name the
    // button for a screen reader once BoxUI.upgrade reaches them.

    // ResetButton (PadPage.xaml 277-290): its tooltip the markup's, or
    // Common_Reset (280).
    function resetButton(src, obj, command, tip, arg) {
        var b = h("button", "ui-button quiet-reset");
        b.type = "button";
        b.setAttribute("data-ui", "ResetButton");
        if (tip) b.title = tip;
        return commandButton(src, b, obj, command, arg);
    }

    // SettingResetButton (App.xaml 753-764, Controls/SettingResetButton.cs):
    // its tooltip Reset and the setting's label.
    function settingReset(src, obj, command, label, arg) {
        var b = h("button", "ui-button quiet-reset");
        b.type = "button";
        b.setAttribute("data-ui", "SettingResetButton");
        b.setAttribute("data-setting-label", label || "");
        return commandButton(src, b, obj, command, arg);
    }

    // ResetAllButton (App.xaml 765-796): Reset All in words, docked at the
    // end of a card's head (QuietResetButton, 741). setTip changes its
    // tooltip and the name a screen reader reads from it.
    function resetAllButton(src, obj, command, tip) {
        var b = h("button", "ui-button quiet-reset reset-all", SW.Pad_ResetAll);
        b.type = "button";
        b.setAttribute("data-ui", "ResetAllButton");
        b.setTip = function (t) {
            if (t) b.title = t;
            else b.removeAttribute("title");
            if (b.boxReset) b.boxReset.sync();
        };
        b.setTip(tip);
        return commandButton(src, b, obj, command);
    }

    // DzValueEdit (PadPage.xaml 5029, FieldValueEdit 468-508)
    // A value typed in place: it writes when it loses focus, and only text
    // the person changed (UpdateSourceTrigger=LostFocus). Text that is not
    // a number stays, ringed red, and goes nowhere. A new value from the
    // box replaces the text. o: { int, lo, hi, format(v), box, cls, label,
    // tip }: lo and hi the range of an integer type narrower than an int,
    // as a byte's 0 to 255, past which ByteConverter fails as for text, and
    // box the look, FieldValueEdit's unless set (text-box is WPF-UI's
    // TextBox, which DzValueEditTight is based on).
    function valueEdit(src, obj, prop, o) {
        o = o || {};
        var input = h("input", (o.box || "field-value-edit") + (o.cls ? " " + o.cls : ""));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("inputmode", o.int ? "numeric" : "decimal");
        if (o.tip) input.title = o.tip;
        if (o.label) input.setAttribute("aria-label", o.label);
        var dirty = false;
        function text(v) {
            if (o.format) return typeof v === "number" ? o.format(v) : "";
            return o.int ? (v == null ? "" : String(v)) : numText(v);
        }
        function shown(v) {
            input.value = text(v);
            dirty = false;
            input.classList.remove("invalid");
            input.removeAttribute("aria-invalid");
        }
        shown(obj[prop]);
        input.addEventListener("input", function () { dirty = true; });
        input.addEventListener("blur", function () {
            if (!dirty) return;
            var v = parseTyped(input.value, o.int);
            if (v !== undefined && ((o.lo != null && v < o.lo) || (o.hi != null && v > o.hi))) v = undefined;
            if (v === undefined) {
                input.classList.add("invalid");
                input.setAttribute("aria-invalid", "true");
                return;
            }
            input.classList.remove("invalid");
            input.removeAttribute("aria-invalid");
            dirty = false;
            src.set(obj, prop, v);
            src.settle(obj, prop, function (now) { if (!dirty) shown(now); });
        });
        src.watch(obj, prop, shown);
        input.setEnabled = function (on) { input.disabled = !on; };
        return input;
    }

    // Slider
    // The shared Slider (input.ui-slider, web/README.md), PadForge's
    // EmberSlider (App.xaml 1277-1367). Where the slider snaps to its ticks
    // (IsSnapToTickEnabled) its step is the tick, so every value it takes
    // lands on one, counted from its least. A value the person moves it to
    // goes to the box once a frame while it moves. The box's own value
    // shows again once no drag holds the thumb, and a moment after the
    // last value went (settle). o: { min, max, tick, snap, label, tip, cls }.
    function uiSlider(src, obj, prop, o) {
        var input = h("input", "ui-slider" + (o.cls ? " " + o.cls : ""));
        input.type = "range";
        input.min = String(o.min);
        input.max = String(o.max);
        input.step = o.snap ? String(o.tick == null ? 1 : o.tick) : "any";
        if (o.label) input.setAttribute("aria-label", o.label);
        if (o.tip) input.title = o.tip;
        var lastSent = null, holding = false;
        function shown(v) {
            if (holding || typeof v !== "number") return;
            input.value = String(v);
            lastSent = v;
        }
        function send() {
            var v = parseFloat(input.value);
            if (!isFinite(v) || v === lastSent) return;
            lastSent = v;
            src.set(obj, prop, v);
        }
        input.addEventListener("pointerdown", function (e) { if (e.button === 0) holding = true; });
        input.addEventListener("input", function () { src.frame(send); });
        // change comes when a drag ends and with each key.
        input.addEventListener("change", function () {
            holding = false;
            send();
            src.settle(obj, prop, shown);
        });
        input.addEventListener("lostpointercapture", function () {
            if (!holding) return;
            holding = false;
            src.settle(obj, prop, shown);
        });
        shown(obj[prop]);
        src.watch(obj, prop, shown);
        input.setEnabled = function (on) { input.disabled = !on; };
        return input;
    }

    // SwitchCheckBox (ControllerIcons.xaml 1004-1044)
    // A check box drawn as a switch, 40 by 22. Its words are its name for
    // a screen reader and are not drawn.
    function switchCheck(src, obj, prop, words, tip) {
        var lab = h("label", "switch-check-box");
        if (tip) lab.title = tip;
        var input = el("input", null, null, lab);
        input.type = "checkbox";
        input.setAttribute("aria-label", words);
        var track = el("span", "sw-track", null, lab);
        el("span", "sw-knob", null, track);
        function shown(v) { input.checked = !!v; }
        shown(obj[prop]);
        input.addEventListener("change", function () {
            src.set(obj, prop, input.checked);
            src.settle(obj, prop, shown);
        });
        src.watch(obj, prop, shown);
        lab.setEnabled = function (on) {
            input.disabled = !on;
            lab.classList.toggle("disabled", !on);
        };
        return lab;
    }

    // ComboBox
    // The shared ComboBox over a select. items: [{ text, value }]. By
    // index the select's value is the item's position, as SelectedIndex
    // binds it. o: { width, label, byIndex }.
    function comboBox(src, obj, prop, items, o) {
        var select = h("select");
        select.setAttribute("data-ui", "ComboBox");
        if (o.width) select.style.width = o.width + "px";
        if (o.minWidth) select.style.minWidth = o.minWidth + "px";
        if (o.label) select.setAttribute("aria-label", o.label);
        items.forEach(function (it, i) {
            var opt = el("option", null, it.text, select);
            opt.value = o.byIndex ? String(i) : String(it.value);
        });
        function pick(v) {
            select.value = v == null ? "" : String(v);
            if (select.selectedIndex < 0 || (o.byIndex && (typeof v !== "number" || v < 0))) select.selectedIndex = -1;
            if (UI && UI.refresh) UI.refresh(select);
        }
        pick(obj[prop]);
        select.addEventListener("change", function () {
            var v = select.value;
            src.set(obj, prop, o.byIndex ? Number(v) : v);
            src.settle(obj, prop, pick);
        });
        src.watch(obj, prop, pick);
        return select;
    }

    // A curve's preset picker: the item's CurvePresetChoices, the preset
    // its curve matches picked (SelectedItem, one way), and onPick with the
    // name a person picks (the SelectionChanged handlers, PadPage.xaml.cs
    // 6378-6425). A pick that wrote a curve shows the box's preset again
    // once the box has answered. One that wrote nothing, as Custom writes
    // nothing, stays picked, as the one-way binding leaves it.
    function presetCombo(src, item, presetProp, width, label, onPick) {
        var select = h("select");
        select.setAttribute("data-ui", "ComboBox");
        select.style.width = width + "px";
        if (label) select.setAttribute("aria-label", label);
        function fill() {
            select.textContent = "";
            (Array.isArray(item.CurvePresetChoices) ? item.CurvePresetChoices : []).forEach(function (name) {
                var opt = el("option", null, name, select);
                opt.value = name;
            });
            pick();
        }
        function pick() {
            select.value = item[presetProp] == null ? "" : item[presetProp];
            if (UI && UI.refresh) UI.refresh(select);
        }
        fill();
        select.addEventListener("change", function () {
            if (onPick(select.value)) src.settle(item, presetProp, pick);
        });
        src.watch(item, presetProp, pick);
        src.watch(item, "CurvePresetChoices", fill);
        return select;
    }

    // SettingRow (Controls/SettingRow.cs), in the shared control's markup
    // (controls/controls.css): data-grow for Grow, data-ends for Ends, the
    // resets docked at the row's end, and the value after the slider in a
    // span.setting-row-value as wide as ValueWidth. MinHeight is set on
    // each row in PadForge's markup, as here. o: { grow, ends, minHeight,
    // valueWidth }. The parts go in with add(), which finds the slider and
    // the value.
    function settingRow(o) {
        o = o || {};
        var row = h("div", "setting-row");
        if (o.grow) row.setAttribute("data-grow", "");
        if (o.ends) row.setAttribute("data-ends", "");
        if (o.minHeight) row.style.minHeight = o.minHeight + "px";
        if (o.valueWidth) row.style.setProperty("--ValueWidth", o.valueWidth + "px");
        var value = null, afterSlider = false;
        row.add = function () {
            for (var i = 0; i < arguments.length; i++) {
                var part = arguments[i];
                if (!part) continue;
                if (!afterSlider && part.classList.contains("ui-slider")) {
                    afterSlider = true;
                    row.appendChild(part);
                    continue;
                }
                if (afterSlider && o.valueWidth && !part.classList.contains("quiet-reset")) {
                    if (!value) value = el("span", "setting-row-value", null, row);
                    value.appendChild(part);
                    continue;
                }
                row.appendChild(part);
            }
            return row;
        };
        return row;
    }

    // TileGridPanel (Controls/TileGridPanel.cs 76-314)
    // Tiles in columns at least min wide, gap apart, as many as fit up to
    // maxColumns, each column an equal share. With balance, as few
    // columns as still need no more rows. o: { min, gap, rowGap,
    // maxColumns, balance }.
    function tileGrid(src, box, o) {
        box.classList.add("tile-grid");
        var gap = o.gap == null ? 16 : o.gap, down = o.rowGap == null ? gap : o.rowGap;
        var most = o.maxColumns || Infinity, last = 0;
        box.style.columnGap = gap + "px";
        box.style.rowGap = down + "px";
        function layout() {
            var width = box.clientWidth;
            var count = 0;
            for (var i = 0; i < box.children.length; i++) if (!box.children[i].hidden) count++;
            var columns = Math.max(1, Math.min(Math.floor((width + gap) / (o.min + gap)), Math.max(1, most)));
            if (o.balance && count > 0) {
                var rows = Math.ceil(count / columns);
                columns = Math.ceil(count / rows);
            }
            if (columns === last) return;
            last = columns;
            box.style.gridTemplateColumns = "repeat(" + columns + ", minmax(0, 1fr))";
        }
        var sizer = new ResizeObserver(layout);
        sizer.observe(box);
        src.offs.push(function () { sizer.disconnect(); });
        box.relayout = function () { last = 0; layout(); };
        layout();
        return box;
    }

    // PartBodyPanel (Controls/PartBodyPanel.cs 99-169)
    // The settings, then the live view beside them in a body at least 900
    // wide that leaves the view its least, or under them 10 down.
    // settingsWidth() and liveLeast() read the section's sizes.
    function partBody(src, settings, live, o) {
        var body = h("div", "part-body-panel");
        settings.classList.add("part-body-settings");
        live.classList.add("part-body-live");
        body.appendChild(settings);
        body.appendChild(live);
        // Widths (99-108): Gap 22, SideBySideWidth 900.
        function layout() {
            var width = body.clientWidth, gap = 22;
            var settingsWidth = Math.min(o.settingsWidth(), Math.max(0, width - gap));
            var on = width >= 900 && Math.max(0, width - gap - settingsWidth) >= o.liveLeast();
            body.classList.toggle("side", on);
            body.style.setProperty("--settings-width", settingsWidth + "px");
        }
        var sizer = new ResizeObserver(layout);
        sizer.observe(body);
        src.offs.push(function () { sizer.disconnect(); });
        return body;
    }

    // MoreRow, FoldCard and FoldList are the shared controls
    // (controls/controls.js, web/README.md), which keep their open state in
    // BoxUI.CardFoldState. Each is written here as its markup with the
    // settings inside, and BoxUI.upgrade builds it once the section is
    // in the page. The settings go in a column of their own, the
    // StackPanel PadForge's markup puts there, which the upgrade moves
    // under the line whole: body is that column.

    // MoreRow (FoldPart.cs 319-338): the row at a card's foot that opens
    // the rest of the card's settings under itself. A row with the card's
    // tray under it is not the card's foot (isFoot false).
    function moreRow(key, header, hint, isFoot) {
        var root = h("div");
        root.setAttribute("data-ui", "MoreRow");
        if (key) root.setAttribute("data-state-key", key);
        root.setAttribute("data-header", header || "");
        if (hint) root.setAttribute("data-hint", hint);
        if (isFoot === false) root.setAttribute("data-foot", "false");
        root.body = el("div", "fold-stack", null, root);
        return root;
    }

    // FoldList with the part-tray class: PartTray (ControllerIcons.xaml
    // 830-847), the foot of a part card.
    function foldTray() { return h("div", "fold-list part-tray"); }

    // FoldCard with the part-line class: PartLine (ControllerIcons.xaml
    // 849-987), a feature line in a part card's tray. o: { key, header,
    // hint, description, d (a geometry), stroked, symbol (a Fluent name),
    // action (its Reset All), sw (its switch) }. setOn lights its icon,
    // setSummary sets the value its line shows while it is closed.
    function foldCard(src, o) {
        var root = h("div", "part-line");
        root.setAttribute("data-ui", "FoldCard");
        if (o.key) root.setAttribute("data-state-key", o.key);
        root.setAttribute("data-header", o.header || "");
        if (o.hint) root.setAttribute("data-hint", o.hint);
        if (o.description) root.setAttribute("data-description", o.description);
        if (o.symbol) root.setAttribute("data-symbol", o.symbol);
        if (o.d) root.setAttribute("data-d", o.d);
        if (o.stroked) root.setAttribute("data-stroked", "");
        if (o.action) {
            o.action.setAttribute("data-part", "action");
            root.appendChild(o.action);
        }
        if (o.sw) {
            o.sw.setAttribute("data-part", "switch");
            root.appendChild(o.sw);
        }
        root.body = el("div", "fold-stack", null, root);
        root.setOn = function (on) {
            if (on) root.setAttribute("data-on", "");
            else root.removeAttribute("data-on");
        };
        root.setSummary = function (words) {
            root.setAttribute("data-summary", words || "");
            if (UI && UI.refresh) UI.refresh(root);
        };
        return root;
    }

    // The first rows' sizes (PadPage.xaml.cs 205-272)
    // The label column of a card's first rows is its widest label in the
    // section's face and size and 2 more, 96 to 150, and the column 264
    // more. A stick's live view stands beside it at the least width of the
    // radar with the readings beside it, whose captions' column grows with
    // the language. English keeps 96, 360 and 526.
    var FirstRowLabelLeast = 96, FirstRowLabelMost = 150, FirstRowRest = 264;
    var sizes = { label: 96, settings: 360, stickLive: 526 };

    function sizeFirstRows(root) {
        var style = getComputedStyle(root);
        var face = style.fontFamily || look("BodyFontFamily", "sans-serif"), size = parseFloat(style.fontSize) || 13;
        meter = meter || document.createElement("canvas").getContext("2d");
        function widest(words, size) {
            meter.font = "400 " + size + "px " + face;
            var most = 0;
            words.forEach(function (w) { if (w) most = Math.max(most, meter.measureText(w).width); });
            return most;
        }
        var label = clamp(Math.ceil(widest([SW.Pad_Sticks_Section_DeadZone, SW.Macro_Sensitivity, SW.Pad_Stick_Speed,
            SW.Pad_Stick_Center, SW.Pad_Range, SW.Pad_AntiDeadZone], size) + 2), FirstRowLabelLeast, FirstRowLabelMost);
        var captions = Math.max(38, Math.ceil(widest([SW.Instr_Raw, SW.Instr_Out], 12)) + 8);
        sizes = { label: label, settings: label + FirstRowRest, stickLive: 34 + 212 + 18 + captions + 2 * 112 };
        root.style.setProperty("--first-row-label", label + "px");
    }

    // A stick's card (PadPage.xaml 5071-5855)
    // Its head, the first rows beside or over the live view, and More.

    // DzShapeNameConverter (Converter/DzShapeNameConverter.cs 17-30).
    function dzShapeName(index) {
        switch (typeof index === "number" && index % 1 === 0 ? index : 0) {
            case 1: return SW.Pad_DZRadial;
            case 2: return SW.Pad_DZAxial;
            case 3: return SW.Pad_DZHybrid;
            case 4: return SW.Pad_DZSlopedScaledAxial;
            case 5: return SW.Pad_DZSlopedAxial;
            default: return SW.Pad_DZScaledRadial;
        }
    }

    // StringFormat {0:0}% on a double. A binding with no number shows
    // nothing.
    function wholePercent(v) { return typeof v === "number" && isFinite(v) ? fixed(v, 0) + "%" : ""; }

    var TIMES = String.fromCharCode(0xD7);

    // CardBorder (ControllerIcons.xaml 204-219): a card.
    function cardBorder() { return h("div", "card-border"); }

    // The head (5081-5101): the stick's mark, its name, the device chip,
    // what its deadzone is set to, which gives way when the card is
    // narrow, and Reset All at the end.
    function stickHead(src, item) {
        var head = h("div", "card-head");
        var mark = el("span", "card-head-mark", null, head);
        function drawMark() {
            mark.textContent = "";
            mark.appendChild(shapeIcon("stick", item.IconLabel, 28));
        }
        drawMark();
        var title = el("span", "hero-card-title", item.Title == null ? "" : String(item.Title), head);
        title.title = SW.Pad_Sticks_Subtitle;
        var chip = chipSteel(SW.Pad_Scope_Device);
        chip.classList.add("card-head-chip");
        head.appendChild(chip);
        var numbers = el("span", "card-head-numbers", null, head);
        function drawNumbers() {
            numbers.textContent = dzShapeName(item.DeadZoneShapeIndex) + " " + wholePercent(item.DeadZoneX) + " / "
                + wholePercent(item.DeadZoneY);
        }
        drawNumbers();
        var reset = resetAllButton(src, item, "ResetAllCommand", item.ResetAllToolTip);
        reset.classList.add("card-head-reset");
        head.appendChild(reset);
        src.watch(item, "IconLabel", drawMark);
        src.watch(item, "Title", function (v) { title.textContent = v == null ? "" : String(v); });
        src.watch(item, "ResetAllToolTip", function (v) { reset.setTip(v); });
        src.watch(item, ["DeadZoneShapeIndex", "DeadZoneX", "DeadZoneY"], drawNumbers);
        return head;
    }

    // DzSlider and OffsetSlider (PadPage.xaml 5018-5028): the slider from 0
    // (or -100) to 100, 60 at the least, every value on a tenth unless the
    // markup sets another tick. o: { min, max, tick, tip }.
    function dzSlider(src, obj, prop, label, o) {
        o = o || {};
        return uiSlider(src, obj, prop, {
            min: o.min == null ? 0 : o.min, max: o.max == null ? 100 : o.max,
            tick: o.tick == null ? 0.1 : o.tick, snap: true,
            label: label, tip: o.tip, cls: "dz-slider"
        });
    }

    // StickPresetBoth_SelectionChanged (PadPage.xaml.cs 6392-6403): the
    // preset picked becomes the curve of both axes. Custom names no preset,
    // so picking it changes nothing. True when it wrote.
    function pickBothPreset(src, item, name) {
        var serialized = CurveLut.findSerializedByDisplayName(name);
        if (serialized == null) return false;
        var wanted = CurveLut.normalize(serialized);
        if (CurveLut.normalize(item.SensitivityCurveX) === wanted && CurveLut.normalize(item.SensitivityCurveY) === wanted)
            return false;
        src.set(item, "SensitivityCurveBoth", serialized);
        return true;
    }

    // StickPresetX_SelectionChanged and StickPresetY_SelectionChanged
    // (6378-6390, 6405-6414), and TriggerPreset_SelectionChanged
    // (6416-6425): the preset picked becomes the curve, unless the curve
    // is that preset already. True when it wrote.
    function pickCurvePreset(src, item, curveProp, name) {
        var serialized = CurveLut.findSerializedByDisplayName(name);
        if (serialized == null || CurveLut.normalize(item[curveProp]) === CurveLut.normalize(serialized)) return false;
        src.set(item, curveProp, serialized);
        return true;
    }

    // The first rows (5113-5178): one deadzone and one sensitivity preset
    // for both axes, a pointer stick's speed, and Calibrate Center.
    function stickFirstRows(src, item) {
        var box = h("div", "first-rows");
        var label = SW.Pad_Sticks_Section_DeadZone;
        box.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label dz-first-label", label),
            dzSlider(src, item, "DeadZoneBoth", label),
            valueEdit(src, item, "DeadZoneBoth", { label: label }),
            unit("%"),
            resetButton(src, item, "ResetDeadZoneBothCommand", SW.Common_Reset_DeadZone)));

        box.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label dz-first-label", SW.Macro_Sensitivity),
            presetCombo(src, item, "PresetNameBoth", 160, SW.Macro_Sensitivity, function (name) {
                return pickBothPreset(src, item, name);
            }),
            resetButton(src, item, "ResetSensitivityBothCommand", SW.Common_Reset_Sensitivity)));

        // The speed of a pointer stick alone (5136-5160): a keyboard and
        // mouse slot's mouse movement and scroll wheel.
        var speed = settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label dz-first-label", SW.Pad_Stick_Speed),
            dzSlider(src, item, "Sensitivity", SW.Pad_Stick_Speed, { min: 0.1, max: 5 }),
            valueEdit(src, item, "Sensitivity", { label: SW.Pad_Stick_Speed, format: function (v) { return fixed(v, 2); } }),
            unit(TIMES),
            resetButton(src, item, "ResetStickSensitivityCommand", format(SW.Pad_ResetSection_Format, [SW.Pad_Stick_Speed])));
        box.appendChild(speed);
        show(speed, item.IsPointerStick === true);
        src.watch(item, "IsPointerStick", function (v) { show(speed, v === true); });

        // Calibrate Center (5161-5177), Sampling and disabled while the
        // stick calibrates. The box runs the item's StartCalibration
        // (CalibrateCenter_Click, PadPage.xaml.cs 4425-4429) once it names
        // it among the item's commands.
        var center = h("button", "ui-button calibrate-center");
        center.type = "button";
        function drawCenter() {
            var busy = item.IsCalibrating === true;
            center.textContent = busy ? SW.Pad_Sampling : SW.Pad_CalibrateCenter;
            center.disabled = busy || !src.has(item, "StartCalibration");
        }
        drawCenter();
        center.addEventListener("click", function () {
            if (src.has(item, "StartCalibration")) src.invoke(item, "StartCalibration");
        });
        src.watch(item, "IsCalibrating", drawCenter);
        box.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label dz-first-label", SW.Pad_Stick_Center), center));
        return box;
    }

    // A legend chip of the radar (5383-5411).
    function legendChip(cls, words) {
        var chip = h("span", "legend-chip " + cls);
        el("span", "legend-mark", null, chip);
        el("span", "legend-words", words, chip);
        return chip;
    }

    // The live view (5185-5474): in the well, the radar and beside it, or
    // under it where the well is narrow, the legend with the peak and the
    // readings of each axis before PadForge's pipeline and after it.
    function stickLive(src, item) {
        var well = h("div", "live-well");
        var line = el("div", "flex-line-panel stick-live-line", null, well);
        var plot = el("div", "stick-radar-frame", null, line);
        var readings = el("div", "stick-readings", null, line);
        var legend = el("div", "stick-legend", null, readings);
        var chips = el("div", "stick-legend-chips", null, legend);
        chips.appendChild(legendChip("raw", SW.Instr_Raw));
        chips.appendChild(legendChip("out", SW.Instr_Out));
        chips.appendChild(legendChip("dead", SW.Pad_Sticks_Section_DeadZone));
        var peak = el("div", "stick-peak", null, legend);
        el("span", "stick-peak-label", SW.Pad_Curve_Peak, peak);
        var peakReadout = el("span", "stick-peak-value", "0%", peak);
        plot.appendChild(stickRadar(src, item, peakReadout));

        var grid = el("div", "stick-readings-grid", null, readings);
        el("span", "reading-axis x", "X", grid);
        el("span", "reading-axis y", "Y", grid);
        var cells = {};
        [["raw", SW.Instr_Raw, "InDisplayX", "InDisplayY"], ["out", SW.Instr_Out, "OutDisplayX", "OutDisplayY"]].forEach(function (r) {
            el("span", "reading-caption", r[1], grid);
            cells[r[2]] = el("span", "reading-value " + r[0], "", grid);
            cells[r[3]] = el("span", "reading-value " + r[0], "", grid);
        });
        var props = Object.keys(cells);
        function drawAll() {
            props.forEach(function (prop) {
                var v = item[prop], text = v == null ? "" : String(v);
                if (cells[prop].textContent !== text) cells[prop].textContent = text;
            });
        }
        drawAll();
        src.watch(item, props, function () { src.frame(drawAll); });
        return well;
    }

    function stickCard(src, item) {
        var card = cardBorder();
        card.classList.add("stick-card");
        card.appendChild(stickHead(src, item));
        // PartBodyPanel (5111-5112): the first rows' column sized for the
        // language beside the live view where it has its least.
        card.appendChild(partBody(src, stickFirstRows(src, item), stickLive(src, item), {
            settingsWidth: function () { return sizes.settings; },
            liveLeast: function () { return sizes.stickLive; }
        }));
        // More (5480-5849): each stick keeps its own.
        var more = moreRow(item.MoreStateKey, SW.Common_More, SW.Pad_More_Stick);
        stickMore(src, item, more.body);
        card.appendChild(more);
        return card;
    }

    // A stick's More (PadPage.xaml 5480-5849)
    // Two columns of groups, or one where the card is narrow: the center
    // point, the deadzone and a mouse stick's momentum, then the range and
    // steering. Under them a curve for each axis, each under its preset.

    var DEGREE = String.fromCharCode(0xB0);

    // DzDigitEdit (5030-5034): the raw value, a whole number in a box 58
    // wide, 6 after the percent, Pad_RawAxisValue its tooltip.
    function digitEdit(src, obj, prop, label) {
        return valueEdit(src, obj, prop, { int: true, cls: "dz-digit-edit", label: label, tip: SW.Pad_RawAxisValue });
    }

    // A row of a percent and its raw value (5490-5511, 5529-5582,
    // 5666-5713): the label, the slider, the value, its percent, the raw
    // value or its room, and the reset. o: { label, prop, digit, min, max,
    // command, tip }.
    function percentRow(src, item, o) {
        return settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", o.label),
            dzSlider(src, item, o.prop, o.label, { min: o.min, max: o.max }),
            valueEdit(src, item, o.prop, { label: o.label }),
            unit("%"),
            o.digit ? digitEdit(src, item, o.digit, o.label) : digitRoom(),
            resetButton(src, item, o.command, o.tip));
    }

    // A row of a slider and its value with an optional unit (5735-5784):
    // o: { label, tip, prop, min, max, unit, format, command, resetTip }.
    function valueRow(src, item, o) {
        return settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", o.label, o.tip),
            dzSlider(src, item, o.prop, o.label, { min: o.min, max: o.max, tip: o.tip }),
            valueEdit(src, item, o.prop, { label: o.label, format: o.format }),
            o.unit ? unit(o.unit) : null,
            resetButton(src, item, o.command, o.resetTip));
    }

    // Shown while a member of the item is true.
    function showWhile(src, item, prop, part) {
        show(part, item[prop] === true);
        src.watch(item, prop, function (v) { show(part, v === true); });
        return part;
    }

    // The center point, the deadzone and a mouse stick's momentum
    // (5486-5630).
    function stickMoreFirst(src, item) {
        var col = stack();
        col.appendChild(subTitle(SW.Pad_Sticks_Section_CenterPoint));
        col.appendChild(percentRow(src, item, { label: SW.Pad_CenterOffsetX, prop: "CenterOffsetX", min: -100,
            digit: "CenterOffsetXDigit", command: "ResetCenterOffsetXCommand", tip: SW.Pad_ResetCenterOffsetX }));
        col.appendChild(percentRow(src, item, { label: SW.Pad_CenterOffsetY, prop: "CenterOffsetY", min: -100,
            digit: "CenterOffsetYDigit", command: "ResetCenterOffsetYCommand", tip: SW.Pad_ResetCenterOffsetY }));

        col.appendChild(subTitle(SW.Pad_Sticks_Section_DeadZone));
        // The shape (5515-5528), by index, 200 wide.
        col.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_DeadZoneShape),
            comboBox(src, item, "DeadZoneShapeIndex", [
                { text: SW.Pad_DZScaledRadial }, { text: SW.Pad_DZRadial }, { text: SW.Pad_DZAxial },
                { text: SW.Pad_DZHybrid }, { text: SW.Pad_DZSlopedScaledAxial }, { text: SW.Pad_DZSlopedAxial }
            ], { byIndex: true, width: 200, label: SW.Pad_DeadZoneShape }),
            settingReset(src, item, "ResetDeadZoneShapeCommand", SW.Pad_DeadZoneShape)));
        col.appendChild(percentRow(src, item, { label: SW.Pad_DeadZoneX, prop: "DeadZoneX",
            digit: "DeadZoneXDigit", command: "ResetDeadZoneXCommand", tip: SW.Pad_ResetDeadZoneX }));
        col.appendChild(percentRow(src, item, { label: SW.Pad_DeadZoneY, prop: "DeadZoneY",
            digit: "DeadZoneYDigit", command: "ResetDeadZoneYCommand", tip: SW.Pad_ResetDeadZoneY }));
        col.appendChild(percentRow(src, item, { label: SW.Pad_AntiDeadZoneX, prop: "AntiDeadZoneX",
            digit: "AntiDeadZoneXDigit", command: "ResetAntiDeadZoneXCommand", tip: SW.Pad_ResetAntiDeadZoneX }));
        col.appendChild(percentRow(src, item, { label: SW.Pad_AntiDeadZoneY, prop: "AntiDeadZoneY",
            digit: "AntiDeadZoneYDigit", command: "ResetAntiDeadZoneYCommand", tip: SW.Pad_ResetAntiDeadZoneY }));
        col.appendChild(percentRow(src, item, { label: SW.Pad_Linear, prop: "Linear",
            command: "ResetLinearCommand", tip: SW.Pad_ResetLinear }));

        // A mouse stick's momentum (5583-5629): the switch at the row's
        // end, then its glide, which the switch enables.
        col.appendChild(showWhile(src, item, "IsMouseStick", settingRow({ ends: true, minHeight: 44 }).add(
            rowLabel("ends-label", SW.Pad_StickMomentum),
            switchCheck(src, item, "MomentumEnabled", SW.Pad_StickMomentum, SW.Pad_StickMomentum_Tooltip),
            resetButton(src, item, "ResetMomentumCommand", SW.Pad_ResetTouchpadMouseMomentum))));
        var glideLabel = SW.Pad_Touchpad_MouseMomentumDecay, glideTip = SW.Pad_StickMomentumGlide_Tooltip;
        var glideSlider = dzSlider(src, item, "MomentumGlide", glideLabel,
            { min: 0.8, max: 1, tick: 0.01, tip: glideTip });
        var glideEdit = valueEdit(src, item, "MomentumGlide", { label: glideLabel, format: function (v) { return fixed(v, 2); } });
        // No unit and no raw value: their room is kept (5624-5627).
        var keptUnit = unit("%");
        keptUnit.style.visibility = "hidden";
        keptUnit.setAttribute("aria-hidden", "true");
        var glideReset = resetButton(src, item, "ResetMomentumGlideCommand", SW.Pad_ResetTouchpadMouseMomentumDecay);
        col.appendChild(showWhile(src, item, "IsMouseStick", settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", glideLabel, glideTip), glideSlider, glideEdit, keptUnit, digitRoom(), glideReset)));
        // IsEnabled="{Binding MomentumEnabled}" (5598): the row's controls.
        function glideOn() {
            var on = item.MomentumEnabled === true;
            glideSlider.setEnabled(on);
            glideEdit.setEnabled(on);
            glideReset.setEnabled(on);
        }
        glideOn();
        src.watch(item, "MomentumEnabled", glideOn);
        return col;
    }

    // Range and steering (5631-5788).
    function stickMoreSecond(src, item) {
        var col = stack();
        col.appendChild(subTitle(SW.Pad_Sticks_Section_Range));
        col.appendChild(description(SW.Pad_Sticks_Section_Range_Hint));

        // Boundary calibration (5642-5665): the button, its reset, and how
        // round the measured boundary is, empty until it is measured.
        var calibrate = h("button", "ui-button boundary-button");
        calibrate.type = "button";
        calibrate.title = SW.Pad_Sticks_Boundary_Tooltip;
        function drawCalibrate() { calibrate.textContent = item.BoundaryButtonText == null ? "" : String(item.BoundaryButtonText); }
        drawCalibrate();
        src.watch(item, "BoundaryButtonText", drawCalibrate);
        commandButton(src, calibrate, item, "CalibrateBoundaryCommand");
        var round = h("span", "boundary-circularity");
        function drawRound() { round.textContent = item.BoundaryCircularityText == null ? "" : String(item.BoundaryCircularityText); }
        drawRound();
        src.watch(item, "BoundaryCircularityText", drawRound);
        col.appendChild(showWhile(src, item, "SupportsBoundaryCalibration", settingRow({ grow: true, minHeight: 44 }).add(
            calibrate, resetButton(src, item, "ResetBoundaryCommand", SW.Pad_ResetStickBoundary), round)));

        // The four caps (5666-5713), each 1 to 100, as the markup pairs
        // each label with its member.
        col.appendChild(percentRow(src, item, { label: SW.Pad_MinRangeXLeft, prop: "MaxRangeXNeg", min: 1,
            digit: "MaxRangeXNegDigit", command: "ResetMaxRangeXNegCommand", tip: SW.Pad_ResetMinRangeX }));
        col.appendChild(percentRow(src, item, { label: SW.Pad_MaxRangeXRight, prop: "MaxRangeX", min: 1,
            digit: "MaxRangeXDigit", command: "ResetMaxRangeXCommand", tip: SW.Pad_ResetMaxRangeX }));
        col.appendChild(percentRow(src, item, { label: SW.Pad_MinRangeYDown, prop: "MaxRangeY", min: 1,
            digit: "MaxRangeYDigit", command: "ResetMaxRangeYCommand", tip: SW.Pad_ResetMinRangeY }));
        col.appendChild(percentRow(src, item, { label: SW.Pad_MaxRangeYUp, prop: "MaxRangeYNeg", min: 1,
            digit: "MaxRangeYNegDigit", command: "ResetMaxRangeYNegCommand", tip: SW.Pad_ResetMaxRangeY }));

        // Steering (5714-5787).
        var steer = el("div", "stack-panel", null, col);
        steer.appendChild(subTitle(SW.Pad_Steering_Header));
        steer.appendChild(description(SW.Pad_Steering_Subtitle));
        steer.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Steering_Mode),
            comboBox(src, item, "SteeringModeIndex", [
                { text: SW.Pad_Steering_Mode_Linear }, { text: SW.Pad_Steering_Mode_Winding },
                { text: SW.Pad_Steering_Mode_AngleX }, { text: SW.Pad_Steering_Mode_AngleY }
            ], { byIndex: true, width: 200, label: SW.Pad_Steering_Mode }),
            resetButton(src, item, "ResetSteeringModeCommand", SW.Pad_Steering_Reset_Mode)));

        // Winding (5733-5754).
        var wind = showWhile(src, item, "IsWindingMode", el("div", "stack-panel", null, steer));
        wind.appendChild(valueRow(src, item, { label: SW.Pad_Steering_WindRange, prop: "WindRangeDeg", min: 90, max: 2520,
            unit: DEGREE, command: "ResetWindRangeCommand", resetTip: SW.Pad_Steering_Reset_WindRange }));
        wind.appendChild(valueRow(src, item, { label: SW.Pad_Steering_WindPower, prop: "WindPower", min: 0, max: 4,
            command: "ResetWindPowerCommand", resetTip: SW.Pad_Steering_Reset_WindPower }));
        wind.appendChild(valueRow(src, item, { label: SW.Pad_Steering_WindUnwindRate, prop: "WindUnwindRate", min: 0, max: 10000,
            command: "ResetWindUnwindRateCommand", resetTip: SW.Pad_Steering_Reset_WindUnwindRate }));

        // The stick's own dead zone under either steering mode (5756-5767).
        steer.appendChild(showWhile(src, item, "IsSteeringActive", valueRow(src, item, {
            label: SW.Pad_Steering_StickDeadZone, tip: SW.Pad_Steering_StickDeadZone_Tooltip, prop: "SteerStickDeadZone",
            min: 0, max: 90, unit: "%", format: function (v) { return fixed(v, 0); },
            command: "ResetSteerStickDeadZoneCommand", resetTip: SW.Pad_Steering_Reset_StickDeadZone })));

        // Angle to axis (5769-5785).
        var angle = showWhile(src, item, "IsAngleMode", el("div", "stack-panel", null, steer));
        angle.appendChild(valueRow(src, item, { label: SW.Pad_Steering_AngleInnerDz, prop: "AngleInnerDz", min: 0, max: 89,
            unit: DEGREE, command: "ResetAngleInnerDzCommand", resetTip: SW.Pad_Steering_Reset_AngleInnerDz }));
        angle.appendChild(valueRow(src, item, { label: SW.Pad_Steering_AngleOuterDz, prop: "AngleOuterDz", min: 0, max: 89,
            unit: DEGREE, command: "ResetAngleOuterDzCommand", resetTip: SW.Pad_Steering_Reset_AngleOuterDz }));
        return col;
    }

    // An axis's curve (5799-5846): its preset and reset, the axis named
    // over the chart, and the chart, 150 tall and 560 at the most.
    function stickAxisCurve(src, item, o) {
        var col = stack();
        col.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", o.label),
            presetCombo(src, item, o.preset, 120, o.label, function (name) {
                return pickCurvePreset(src, item, o.curve, name);
            }),
            resetButton(src, item, o.command, o.tip)));
        col.appendChild(h("div", "curve-axis-caption " + o.captionCls, o.caption));
        var editor = curveEditor(src, item, o.props, { signed: true, chartHeight: 150 });
        editor.classList.add("stick-curve", o.editorCls);
        col.appendChild(editor);
        return col;
    }

    function stickMore(src, item, body) {
        // Two columns of groups where each has 400, 24 apart (5485).
        var groups = tileGrid(src, el("div", "more-groups", null, body), { min: 400, gap: 24, maxColumns: 2 });
        groups.appendChild(stickMoreFirst(src, item));
        groups.appendChild(stickMoreSecond(src, item));
        groups.relayout();

        body.appendChild(subTitle(SW.Pad_SensitivityCurves));
        body.appendChild(description(SW.Pad_SensitivityCurveHint));
        // A curve for each axis where each has 320 (5798). The Y chart
        // takes MaxRangeYNeg as its positive cap and MaxRangeY as its
        // negative one, as the markup binds them (5842-5843).
        var curves = tileGrid(src, el("div", "more-curves", null, body), { min: 320, gap: 24, maxColumns: 2 });
        curves.appendChild(stickAxisCurve(src, item, {
            label: SW.Pad_SensitivityX, preset: "PresetNameX", curve: "SensitivityCurveX",
            command: "ResetSensitivityXCommand", tip: SW.Pad_ResetSensitivityX,
            caption: SW.Pad_XAxis, captionCls: "x", editorCls: "x",
            props: { curve: "SensitivityCurveX", deadZone: "DeadZoneX", maxRange: "MaxRangeX", maxRangeNeg: "MaxRangeXNeg", live: "LiveInputX" }
        }));
        curves.appendChild(stickAxisCurve(src, item, {
            label: SW.Pad_SensitivityY, preset: "PresetNameY", curve: "SensitivityCurveY",
            command: "ResetSensitivityYCommand", tip: SW.Pad_ResetSensitivityY,
            caption: SW.Pad_YAxis, captionCls: "y", editorCls: "y",
            props: { curve: "SensitivityCurveY", deadZone: "DeadZoneY", maxRange: "MaxRangeYNeg", maxRangeNeg: "MaxRangeY", live: "LiveInputY" }
        }));
        curves.relayout();
        return body;
    }

    // The Both Sticks card (PadPage.xaml 5857-6238)
    // The features both sticks share, Steering Lock Feedback and Flick
    // Stick, as two lines in the card's tray (the sections pass of #574).
    // A part shows once the box sends what it binds on the entry, a
    // PadViewModel, and where PadForge shows it (SyncTabVisibility,
    // PadPage.xaml.cs 996-997 and 1376-1398).

    // Whether the box sent every one of members on obj.
    function sentAll(obj, members) {
        return members.every(function (m) { return sent(obj, m); });
    }

    // OnOffTextConverter.IsOn (Converter/FoldSummaryConverters.cs): a bool,
    // or a number where anything but zero is on. Text is off.
    function isOn(flag) {
        if (typeof flag === "boolean") return flag;
        return typeof flag === "number" && flag !== 0;
    }

    // RgbToBrushConverter (Converter/RgbToBrushConverter.cs): each value as
    // Convert.ToByte reads it, rounded half to even, and 0 where it is no
    // byte.
    function toByte(v) {
        if (typeof v === "boolean") return v ? 1 : 0;
        if (typeof v !== "number" || !isFinite(v)) return 0;
        var r = roundEven(v);
        return r >= 0 && r <= 255 ? r : 0;
    }

    // A text typed in place, a TextBox bound to a string with
    // UpdateSourceTrigger=LostFocus: it writes when it loses focus, and
    // only text the person changed. The setter puts the text in its own
    // form or keeps the old value (PadViewModel.cs 5304-5331,
    // DeviceSlotConfig.cs 2196-2215), and the box's value shows again once
    // the box has answered. o: { cls, label, tip }.
    function textEdit(src, obj, prop, o) {
        var input = h("input", "text-box" + (o.cls ? " " + o.cls : ""));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        if (o.tip) input.title = o.tip;
        if (o.label) input.setAttribute("aria-label", o.label);
        var dirty = false;
        function shown(v) {
            input.value = v == null ? "" : String(v);
            dirty = false;
        }
        shown(obj[prop]);
        input.addEventListener("input", function () { dirty = true; });
        input.addEventListener("blur", function () {
            if (!dirty) return;
            dirty = false;
            src.set(obj, prop, input.value);
            src.settle(obj, prop, function (now) { if (!dirty) shown(now); });
        });
        src.watch(obj, prop, shown);
        input.setEnabled = function (on) { input.disabled = !on; };
        return input;
    }

    // WPF-UI's Separator (Separator.xaml) with Margin 0,8,0,8.
    function separator() { return h("div", "separator"); }

    // The Steering Lock Feedback line (5882-6130)

    // Its four channels (5889-5910): each on the line's icon and value.
    var LOCK_FLAGS = ["SteeringLockRumbleEnabled", "SteeringLockTriggerVibEnabled",
        "SteeringLockLightbarEnabled", "SteeringLockATResistanceEnabled"];

    // SteeringWheelGeometry (Resources/ControllerIcons.xaml 55).
    var STEERING_WHEEL = "M5,12 A7,7 0 1 1 19,12 A7,7 0 1 1 5,12 Z M10.1,12 A1.9,1.9 0 1 1 13.9,12 " +
        "A1.9,1.9 0 1 1 10.1,12 Z M10.1,12 L5,12 M13.9,12 L19,12 M12,13.9 L12,19";

    // A channel's row (5916-5939): its words, its switch and its reset.
    function lockChannelRow(src, pad, flag, words, command, tip) {
        return settingRow({ ends: true, minHeight: 44 }).add(
            rowLabel("ends-label", words),
            switchCheck(src, pad, flag, words),
            resetButton(src, pad, command, tip));
    }

    // A row of a time in milliseconds (5944-5950, 6108-6127).
    function msRow(src, pad, label, prop, max, command, tip) {
        return settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", label),
            dzSlider(src, pad, prop, label, { min: 0, max: max }),
            valueEdit(src, pad, prop, { label: label }),
            unit(SW.Common_Ms),
            resetButton(src, pad, command, tip));
    }

    // ColorPickerControl (Views/ColorPickerControl.xaml), 248 by 202: its
    // place, kept empty until the shared control lands (web/README.md,
    // Coming next). Its sliders and boxes below write the same three
    // values.
    function colorPickerStub() {
        var stub = h("div", "color-picker-stub");
        stub.setAttribute("data-stub", "ColorPickerControl");
        stub.setAttribute("aria-hidden", "true");
        return stub;
    }

    // The swatch, the word Hex and the hex box (5981-6006, 6056-6078): a
    // grid of 64, 60 and the rest. The swatch is 48 by 36 in the color
    // the three values make (RgbToBrushConverter). reset is the hex box's
    // own reset, or none.
    function hexLine(src, obj, rgb, hexProp, reset) {
        var line = h("div", "hex-line");
        var swatch = el("span", "color-swatch", null, line);
        function paint() {
            swatch.style.backgroundColor = "rgb(" + toByte(obj[rgb[0]]) + ", " + toByte(obj[rgb[1]]) + ", "
                + toByte(obj[rgb[2]]) + ")";
        }
        paint();
        src.watch(obj, rgb, paint);
        el("span", "hex-label", SW.Pad_Lighting_Hex, line);
        var dock = el("span", "hex-dock", null, line);
        dock.appendChild(textEdit(src, obj, hexProp, { cls: "hex-edit", label: SW.Pad_Lighting_Hex, tip: SW.Pad_Lighting_HexTooltip }));
        if (reset) dock.appendChild(reset);
        return line;
    }

    // ChannelRedBrush, ChannelGreenBrush and ChannelBlueBrush
    // (EmberTheme.cs 235-237) by the letters DzLabelTight shows.
    var CHANNELS = [["R", "red"], ["G", "green"], ["B", "blue"]];

    // An RGB row's parts (6007-6024, 6079-6093): DzLabelTight, DzRgbSlider
    // and DzValueEditTight (292-321).
    function rgbParts(src, obj, prop, letter, channel) {
        return [
            h("span", "dz-label-tight " + channel, letter),
            uiSlider(src, obj, prop, { min: 0, max: 255, tick: 1, snap: true, label: letter, cls: "dz-rgb-slider" }),
            valueEdit(src, obj, prop, { int: true, lo: 0, hi: 255, box: "text-box", cls: "dz-value-edit-tight", label: letter })
        ];
    }

    // The base color (5966-6028): the picker, the hex line and an RGB row
    // for each channel with its reset (ResetButtonTight, 322-324), in a box
    // as wide as what it holds.
    function lockFixedColor(src, pad) {
        var col = stack();
        el("div", "lock-color-caption", SW.Pad_Steering_Lock_LightbarColor, col);
        var group = bareGroup(SW.Pad_Steering_Lock_LightbarColor);
        col.appendChild(group);
        var box = el("div", "color-box", null, group);
        box.appendChild(colorPickerStub());
        box.appendChild(hexLine(src, pad, ["SteeringLockColorR", "SteeringLockColorG", "SteeringLockColorB"],
            "SteeringLockLightbarColor",
            settingReset(src, pad, "ResetSettingCommand", SW.Pad_Lighting_Hex, "SteeringLockLightbarColor")));
        var resets = [["ResetSteeringLockColorRCommand", SW.Pad_ResetLightbarRed],
            ["ResetSteeringLockColorGCommand", SW.Pad_ResetLightbarGreen],
            ["ResetSteeringLockColorBCommand", SW.Pad_ResetLightbarBlue]];
        CHANNELS.forEach(function (c, i) {
            var row = settingRow({ grow: true, minHeight: 44 });
            row.add.apply(row, rgbParts(src, pad, "SteeringLockColor" + c[0], c[0], c[1]));
            row.add(resetButton(src, pad, resets[i][0], resets[i][1]));
            box.appendChild(row);
        });
        return col;
    }

    // A palette color (6041-6095): its remove button at the right
    // (EmberIconButtonHot, App.xaml 798-800, E738 at 12 in the tertiary
    // color), the picker, the hex line and an RGB row for each channel.
    function paletteEntry(src, pad, entry) {
        var box = h("div", "palette-entry");
        var remove = h("button", "ui-button icon icon-hot palette-remove");
        remove.type = "button";
        remove.title = SW.Pad_Lighting_RemoveColor;
        remove.setAttribute("aria-label", SW.Pad_Lighting_RemoveColor);
        var glyph = el("i", "palette-remove-glyph", null, remove);
        glyph.setAttribute("data-ui", "SymbolIcon");
        glyph.setAttribute("data-symbol", "Subtract24");
        glyph.setAttribute("data-size", "16");
        box.appendChild(commandButton(src, remove, pad, "RemoveSteeringLockPaletteColorCommand", entry));
        box.appendChild(colorPickerStub());
        box.appendChild(hexLine(src, entry, ["R", "G", "B"], "Hex", null));
        CHANNELS.forEach(function (c) {
            var row = el("div", "rgb-line", null, box);
            rgbParts(src, entry, c[0], c[0], c[1]).forEach(function (part) { row.appendChild(part); });
        });
        return box;
    }

    // The palette (6029-6105): its title, its line of help, its colors
    // side by side, wrapping, and Add Color. The colors are drawn again
    // whole when the list changes, each with its own Source.
    function lockPalette(src, pad) {
        var col = stack("lock-palette");
        el("div", "lock-palette-title", SW.Macro_LightbarPalette_Label, col);
        col.appendChild(description(SW.Pad_Steering_Lock_PaletteEmpty));
        var wrap = el("div", "palette-wrap", null, col);
        var inner = null;
        function draw() {
            if (inner) inner.close();
            inner = new Source();
            wrap.textContent = "";
            list(pad.SteeringLockLightbarPalette).forEach(function (entry) {
                if (entry && typeof entry === "object") wrap.appendChild(paletteEntry(inner, pad, entry));
            });
            // The first drawing is upgraded with the section.
            if (UI && UI.upgrade && wrap.isConnected) UI.upgrade(wrap);
        }
        draw();
        src.watch(pad, "SteeringLockLightbarPalette", function () { src.frame(draw); });
        src.offs.push(function () { if (inner) inner.close(); });

        // Add Color (6099-6104): the plain button, 10 at its sides, E710 at
        // 12 and 6 before the words.
        var add = h("button", "ui-button palette-add");
        add.type = "button";
        var plus = el("i", null, null, add);
        plus.setAttribute("data-ui", "SymbolIcon");
        plus.setAttribute("data-symbol", "Add24");
        plus.setAttribute("data-size", "16");
        el("span", null, SW.Pad_Lighting_AddColor, add);
        col.appendChild(commandButton(src, add, pad, "AddSteeringLockPaletteColorCommand"));
        return col;
    }

    // What the lightbar section binds (5953-6128).
    var LOCK_LIGHTBAR = ["SteeringLockLightbarColorSource", "IsSteeringLockLightbarFixedColorVisible",
        "IsSteeringLockLightbarPaletteVisible", "SteeringLockLightbarHoldMs", "SteeringLockLightbarFadeMs"];
    var LOCK_FIXED = ["SteeringLockColorR", "SteeringLockColorG", "SteeringLockColorB", "SteeringLockLightbarColor"];

    // The lightbar's section (5953-6128): where its color comes from, the
    // base color or the palette as that picks, and the hold and the decay.
    function lockLightbar(src, pad) {
        var col = stack();
        col.appendChild(separator());
        col.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Macro_LightbarColorSource_Label),
            comboBox(src, pad, "SteeringLockLightbarColorSource", [
                { text: SW.Macro_LightbarColorSource_Fixed, value: "Fixed" },
                { text: SW.Macro_LightbarColorSource_RandomHue, value: "RandomHue" },
                { text: SW.Macro_LightbarColorSource_PaletteStep, value: "PaletteStep" }
            ], { width: 200, label: SW.Macro_LightbarColorSource_Label }),
            settingReset(src, pad, "ResetSettingCommand", SW.Macro_LightbarColorSource_Label, "SteeringLockLightbarColorSource")));
        if (sentAll(pad, LOCK_FIXED)) col.appendChild(showWhile(src, pad, "IsSteeringLockLightbarFixedColorVisible", lockFixedColor(src, pad)));
        if (sent(pad, "SteeringLockLightbarPalette")) col.appendChild(showWhile(src, pad, "IsSteeringLockLightbarPaletteVisible", lockPalette(src, pad)));
        // The hold's label is the duration's key (6109-6115).
        col.appendChild(msRow(src, pad, SW.Macro_TriggerHoldMs_Label, "SteeringLockLightbarHoldMs", 2000,
            "ResetSteeringLockLightbarHoldCommand", SW.Pad_Steering_Reset_LightbarHold));
        col.appendChild(msRow(src, pad, SW.Macro_LightbarDecay_Label, "SteeringLockLightbarFadeMs", 5000,
            "ResetSteeringLockFadeCommand", SW.Pad_Steering_Reset_LightbarFadeMs));
        return col;
    }

    // The line, shown where the picked device can give one of its cues:
    // rumble, trigger rumble (impulse triggers or a DualSense's haptics),
    // the lightbar, or the adaptive triggers' resistance
    // (PadPage.xaml.cs 1376-1398). Null where it does not show.
    function lockFeedbackLine(src, pad, fact) {
        var hasRumble = fact("hasRumble"), hasLightbar = fact("hasLightbar"), hasAdaptive = fact("hasAdaptiveTriggers");
        var hasTriggerVib = fact("hasImpulseTriggers") || hasAdaptive;
        if (!(hasRumble || hasTriggerVib || hasLightbar || hasAdaptive) || !sentAll(pad, LOCK_FLAGS)) return null;

        var line = foldCard(src, {
            key: "Pad.Sticks.LockFeedback", header: SW.Pad_Steering_LockFeedback, hint: SW.Pad_LockFeedback_FoldHint,
            description: SW.Pad_Steering_LockFeedback_Subtitle, d: STEERING_WHEEL, stroked: true,
            action: resetAllButton(src, pad, "ResetSteeringLockAllCommand", SW.Pad_Steering_Reset_LockFeedback)
        });
        // AnyOnConverter and OnOffTextConverter (5889-5911).
        function state() {
            var on = LOCK_FLAGS.some(function (f) { return isOn(pad[f]); });
            line.setOn(on);
            line.setSummary(on ? SW.Common_On : SW.Common_Off);
        }
        state();
        src.watch(pad, LOCK_FLAGS, state);

        var body = line.body;
        if (hasRumble) body.appendChild(lockChannelRow(src, pad, "SteeringLockRumbleEnabled", SW.Pad_Steering_Lock_Rumble,
            "ResetSteeringLockRumbleCommand", SW.Pad_Steering_Reset_Rumble));
        if (hasTriggerVib) body.appendChild(lockChannelRow(src, pad, "SteeringLockTriggerVibEnabled", SW.Pad_Steering_Lock_TriggerVib,
            "ResetSteeringLockTriggerVibCommand", SW.Pad_Steering_Reset_TriggerVib));
        if (hasLightbar) body.appendChild(lockChannelRow(src, pad, "SteeringLockLightbarEnabled", SW.Pad_Steering_Lock_Lightbar,
            "ResetSteeringLockLightbarCommand", SW.Pad_Steering_Reset_Lightbar));
        if (hasAdaptive) body.appendChild(lockChannelRow(src, pad, "SteeringLockATResistanceEnabled", SW.Pad_Steering_Lock_ATResistance,
            "ResetSteeringLockResistanceCommand", SW.Pad_Steering_Reset_ATResistance));
        // The pulse's length, for the rumble and trigger channels: the
        // lightbar keeps its own hold and decay, and the resistance holds
        // while the lock does (5940-5951, PadPage.xaml.cs 1393-1396).
        if ((hasRumble || hasTriggerVib) && sent(pad, "SteeringLockPulseMs")) {
            var pulse = el("div", "stack-panel", null, body);
            pulse.appendChild(separator());
            pulse.appendChild(msRow(src, pad, SW.Pad_Steering_Lock_PulseMs, "SteeringLockPulseMs", 2000,
                "ResetSteeringLockPulseCommand", SW.Pad_Steering_Reset_PulseMs));
        }
        if (hasLightbar && sentAll(pad, LOCK_LIGHTBAR)) body.appendChild(lockLightbar(src, pad));
        return line;
    }

    // The Flick Stick line (6132-6234)

    var FLICK = ["FlickCountsPer360", "FlickTime", "FlickThreshold", "FlickSnapMode", "FlickSnapStrength",
        "FlickForwardDeadzone", "FlickSmoothing", "FlickRotationOffset", "FlickOnEngage"];

    // A row of a flick setting (6153-6220): the sliders share a value
    // column of 110, which holds Flick Time's number and its seconds.
    // o: { label, tip, prop, min, max, tick, unit, command }.
    function flickRow(src, pad, o) {
        return settingRow({ grow: true, minHeight: 44, valueWidth: 110 }).add(
            rowLabel("dz-label", o.label, o.tip),
            dzSlider(src, pad, o.prop, o.label, { min: o.min, max: o.max, tick: o.tick }),
            valueEdit(src, pad, o.prop, { label: o.label }),
            o.unit ? unit(o.unit) : null,
            settingReset(src, pad, o.command, o.label));
    }

    // The line, on a keyboard and mouse slot, whose output the flick moves
    // (PadPage.xaml.cs 996-997). Null where it does not show.
    function flickStickLine(src, pad, isKbm) {
        if (!isKbm || !sentAll(pad, FLICK)) return null;
        var line = foldCard(src, {
            key: "Pad.Sticks.FlickStick", header: SW.Pad_FlickStick_Header, hint: SW.Pad_FlickStick_FoldHint,
            description: SW.Pad_FlickStick_Subtitle, symbol: "ArrowClockwise24",
            action: resetAllButton(src, pad, "ResetFlickStickCardCommand", SW.Pad_FlickStick_Reset_All)
        });
        var body = line.body;
        body.appendChild(flickRow(src, pad, { label: SW.Settings_FlickCountsPer360, tip: SW.Settings_FlickCountsPer360_Tooltip,
            prop: "FlickCountsPer360", min: 100, max: 100000, command: "ResetFlickCountsPer360Command" }));
        // The model's own range: a lower ceiling clamped a stored value
        // (6163-6166).
        body.appendChild(flickRow(src, pad, { label: SW.Settings_FlickTime, tip: SW.Settings_FlickTime_Tooltip,
            prop: "FlickTime", min: 0.01, max: 2, tick: 0.01, unit: SW.Common_Seconds, command: "ResetFlickTimeCommand" }));
        body.appendChild(flickRow(src, pad, { label: SW.Settings_FlickThreshold, tip: SW.Settings_FlickThreshold_Tooltip,
            prop: "FlickThreshold", min: 0.1, max: 1, command: "ResetFlickThresholdCommand" }));
        // The snap mode by its tag (6179-6191), 200 wide.
        body.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Settings_FlickSnapMode, SW.Settings_FlickSnapMode_Tooltip),
            comboBox(src, pad, "FlickSnapMode", [
                { text: SW.Settings_FlickSnapMode_None, value: "None" },
                { text: SW.Settings_FlickSnapMode_Forward, value: "Forward" },
                { text: SW.Settings_FlickSnapMode_Half, value: "Half" },
                { text: SW.Settings_FlickSnapMode_Four, value: "Four" },
                { text: SW.Settings_FlickSnapMode_Sixths, value: "Sixths" },
                { text: SW.Settings_FlickSnapMode_Eight, value: "Eight" }
            ], { width: 200, label: SW.Settings_FlickSnapMode }),
            settingReset(src, pad, "ResetFlickSnapModeCommand", SW.Settings_FlickSnapMode)));
        body.appendChild(flickRow(src, pad, { label: SW.Settings_FlickSnapStrength, tip: SW.Settings_FlickSnapStrength_Tooltip,
            prop: "FlickSnapStrength", min: 0, max: 1, command: "ResetFlickSnapStrengthCommand" }));
        body.appendChild(flickRow(src, pad, { label: SW.Settings_FlickForwardDeadzone, tip: SW.Settings_FlickForwardDeadzone_Tooltip,
            prop: "FlickForwardDeadzone", min: 0, max: 180, unit: DEGREE, command: "ResetFlickForwardDeadzoneCommand" }));
        body.appendChild(flickRow(src, pad, { label: SW.Settings_FlickSmoothing, tip: SW.Settings_FlickSmoothing_Tooltip,
            prop: "FlickSmoothing", min: -1, max: 0.5, command: "ResetFlickSmoothingCommand" }));
        body.appendChild(flickRow(src, pad, { label: SW.Settings_FlickRotationOffset, tip: SW.Settings_FlickRotationOffset_Tooltip,
            prop: "FlickRotationOffset", min: -180, max: 180, command: "ResetFlickRotationOffsetCommand" }));
        // One switch (6221-6231).
        body.appendChild(settingRow({ ends: true, minHeight: 44 }).add(
            rowLabel("ends-label", SW.Settings_FlickOnEngage, SW.Settings_FlickOnEngage_Tooltip),
            switchCheck(src, pad, "FlickOnEngage", SW.Settings_FlickOnEngage, SW.Settings_FlickOnEngage_Tooltip),
            settingReset(src, pad, "ResetFlickOnEngageCommand", SW.Settings_FlickOnEngage)));
        return line;
    }

    // The head (5862-5880): the two sticks' marks, 24 square, the second 2
    // over the first, the title, the device chip, and Reset All at the end.
    function bothHead(src, pad) {
        var head = h("div", "card-head");
        var marks = el("span", "both-marks", null, head);
        ["L", "R"].forEach(function (label) {
            el("span", "both-mark", null, marks).appendChild(shapeIcon("stick", label, 24));
        });
        el("span", "hero-card-title", SW.Pad_BothSticks_Header, head);
        var chip = chipSteel(SW.Pad_Scope_Device);
        chip.classList.add("card-head-chip");
        head.appendChild(chip);
        // FormatTextConverter (5873-5878): "Reset" and the card's name.
        var reset = resetAllButton(src, pad, "ResetBothSticksCommand", format(SW.Pad_ResetSection_Format, [SW.Pad_BothSticks_Header]));
        reset.classList.add("card-head-end");
        head.appendChild(reset);
        return head;
    }

    // The card, hidden while it holds nothing the box has: no line shows
    // and the box offers no Reset All for it.
    function bothCard(src, pad, fact, isKbm) {
        var card = cardBorder();
        card.classList.add("both-card");
        card.appendChild(bothHead(src, pad));
        var tray = foldTray();
        card.appendChild(tray);
        var lock = lockFeedbackLine(src, pad, fact), flick = flickStickLine(src, pad, isKbm);
        if (lock) tray.appendChild(lock);
        if (flick) tray.appendChild(flick);
        show(card, !!(lock || flick) || src.has(pad, "ResetBothSticksCommand"));
        return card;
    }

    // A trigger's card (PadPage.xaml 6254-6455)
    // Its head, the first rows over the curve and the meter, or beside them
    // in a card 900 wide, and More.

    // A number the box sent, or the control's own default where a binding
    // would have found none.
    function numberOr(v, fallback) { return typeof v === "number" && isFinite(v) ? v : fallback; }

    // The head (6259-6281): as a stick's, the trigger's own shape and its
    // range where a stick shows its deadzone. BoolToTriggerShapeKindConverter
    // turns the right trigger's shape the other way.
    function triggerHead(src, item) {
        var head = h("div", "card-head");
        var mark = el("span", "card-head-mark", null, head);
        function drawMark() {
            mark.textContent = "";
            mark.appendChild(shapeIcon(item.IconRightSide === true ? "triggerRight" : "triggerLeft", item.IconLabel, 28));
        }
        drawMark();
        var title = el("span", "hero-card-title", item.Title == null ? "" : String(item.Title), head);
        title.title = SW.Pad_Triggers_Subtitle;
        var chip = chipSteel(SW.Pad_Scope_Device);
        chip.classList.add("card-head-chip");
        head.appendChild(chip);
        var numbers = el("span", "card-head-numbers", null, head);
        function drawNumbers() {
            numbers.textContent = wholePercent(item.DeadZone) + " " + SW.Common_To + " " + wholePercent(item.MaxRange);
        }
        drawNumbers();
        var reset = resetAllButton(src, item, "ResetAllCommand", item.ResetAllToolTip);
        reset.classList.add("card-head-reset");
        head.appendChild(reset);
        src.watch(item, ["IconLabel", "IconRightSide"], drawMark);
        src.watch(item, "Title", function (v) { title.textContent = v == null ? "" : String(v); });
        src.watch(item, "ResetAllToolTip", function (v) { reset.setTip(v); });
        src.watch(item, ["DeadZone", "MaxRange"], drawNumbers);
        return head;
    }

    // RangeSlider (6293-6297) on the deadzone and the max range. Its
    // bindings write each end as it moves, here once a frame. When a drag
    // or a key ends, the slider shows the box's ends again a moment later,
    // as for every value the page writes (Source.settle).
    function triggerRange(src, item) {
        var pending = {};
        function flush() {
            var sent = pending;
            pending = {};
            Object.keys(sent).forEach(function (prop) { src.set(item, prop, sent[prop]); });
        }
        function queue(prop, v) {
            pending[prop] = v;
            src.frame(flush);
        }
        var slider = rangeSlider({
            min: 0, max: 100, label: SW.Pad_Range,
            onLower: function (v) { queue("DeadZone", v); },
            onUpper: function (v) { queue("MaxRange", v); },
            done: function () { src.settle(item, "DeadZone", draw); }
        });
        // The DependencyProperties' defaults, 0 and 100, stand where the
        // box sent no number.
        function draw() { slider.set(numberOr(item.DeadZone, 0), numberOr(item.MaxRange, 100)); }
        draw();
        src.offs.push(slider.stop);
        src.watch(item, ["DeadZone", "MaxRange"], function () { src.frame(draw); });
        // SettingRow.Fills: the slider takes the room the row has.
        slider.el.setAttribute("data-fills", "");
        return slider.el;
    }

    // The first rows (6287-6332): the range on one slider with two ends,
    // read beside it, the anti-deadzone, and the curve's preset.
    function triggerFirstRows(src, item) {
        var box = h("div", "first-rows");
        var ends = h("span", "range-ends");
        function drawEnds() {
            ends.textContent = fixed(item.DeadZone, 0) + " " + SW.Common_To + " " + wholePercent(item.MaxRange);
        }
        drawEnds();
        src.watch(item, ["DeadZone", "MaxRange"], drawEnds);
        box.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label dz-first-label", SW.Pad_Range),
            triggerRange(src, item),
            ends,
            resetButton(src, item, "ResetRangeCommand", SW.Pad_ResetRange)));

        var adz = SW.Pad_AntiDeadZone;
        box.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label dz-first-label", adz),
            dzSlider(src, item, "AntiDeadZone", adz),
            valueEdit(src, item, "AntiDeadZone", { label: adz }),
            unit("%"),
            resetButton(src, item, "ResetAntiDeadZoneCommand", SW.Pad_ResetAntiDeadZone)));

        box.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label dz-first-label", SW.Macro_Sensitivity),
            presetCombo(src, item, "PresetName", 160, SW.Macro_Sensitivity, function (name) {
                return pickCurvePreset(src, item, "SensitivityCurve", name);
            }),
            resetButton(src, item, "ResetSensitivityCommand", SW.Pad_ResetSensitivity)));
        return box;
    }

    // An instrument bar (App.xaml 1189-1252): a ProgressBar from 0 to 1,
    // its indicator 1 in from the edge and the value's share of the track
    // wide.
    function instrumentBar(cls, words) {
        var bar = h("div", "instrument-bar " + cls);
        bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-label", words);
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", "1");
        var fill = el("div", "instrument-fill", null, bar);
        bar.draw = function (v) {
            var t = clamp(numberOr(v, 0), 0, 1);
            fill.style.width = t * 100 + "%";
            bar.setAttribute("aria-valuenow", String(t));
        };
        return bar;
    }

    // The meter (6360-6416): the raw pull and the output, each a caption,
    // a bar and its reading, and the travel arc beside both.
    function triggerMeter(src, item) {
        var box = h("div", "trigger-meter");
        el("span", "meter-caption raw", SW.Instr_Raw, box);
        var raw = instrumentBar("raw", SW.Instr_Raw);
        box.appendChild(raw);
        var rawText = el("span", "meter-value raw", "", box);
        el("span", "meter-caption out", SW.Instr_Out, box);
        var out = instrumentBar("out", SW.Instr_Out);
        box.appendChild(out);
        var outText = el("span", "meter-value out", "", box);
        var arc = travelArc(90);
        arc.el.classList.add("meter-arc");
        box.appendChild(arc.el);

        function words(v) { return v == null ? "" : String(v); }
        function drawLive() {
            raw.draw(item.RawNorm);
            out.draw(item.LiveValue);
            arc.raw(numberOr(item.RawNorm, 0));
            arc.out(numberOr(item.LiveValue, 0));
            var r = words(item.RawDisplay), o = words(item.OutDisplay);
            if (rawText.textContent !== r) rawText.textContent = r;
            if (outText.textContent !== o) outText.textContent = o;
        }
        // The arc's RangeMin and RangeMax, 0 and 100 by default.
        function drawRange() { arc.range(numberOr(item.DeadZone, 0), numberOr(item.MaxRange, 100)); }
        drawLive();
        drawRange();
        src.watch(item, ["RawNorm", "LiveValue", "RawDisplay", "OutDisplay"], function () { src.frame(drawLive); });
        src.watch(item, ["DeadZone", "MaxRange"], function () { src.frame(drawRange); });
        return box;
    }

    // The live column (6333-6417): the curve under the row's own word,
    // the hint, and the meter.
    function triggerLive(src, item) {
        var col = stack("trigger-live");
        el("div", "trigger-curve-caption", SW.Macro_Sensitivity, col);
        var curve = curveEditor(src, item, {
            curve: "SensitivityCurve", deadZone: "DeadZone", maxRange: "MaxRange", live: "LiveInputForCurve"
        }, { signed: false, chartHeight: 150 });
        curve.classList.add("trigger-curve");
        col.appendChild(curve);
        var hint = description(SW.Pad_SensitivityCurveHintShort);
        hint.classList.add("trigger-curve-hint");
        col.appendChild(hint);
        col.appendChild(triggerMeter(src, item));
        return col;
    }

    // More (6423-6452): the range's two ends typed in percent and as the
    // device's raw values, 0 to 65535, and the anti-deadzone as a raw
    // value, in a column 560 at the most at the left.
    function triggerMore(src, item, body) {
        var col = stack("trigger-more");
        var label = SW.Pad_Range, upper = SW.Pad_Range + ", " + SW.Common_To;
        function to() { return h("span", "range-to", SW.Common_To); }
        var lead = valueEdit(src, item, "DeadZone", { label: label });
        lead.classList.add("edit-lead");
        col.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", label),
            lead,
            to(),
            valueEdit(src, item, "MaxRange", { label: upper }),
            unit("%"),
            digitEdit(src, item, "DeadZoneDigit", label),
            to(),
            digitEdit(src, item, "MaxRangeDigit", upper)));
        var adz = digitEdit(src, item, "AntiDeadZoneDigit", SW.Pad_AntiDeadZone);
        adz.classList.add("edit-lead");
        col.appendChild(settingRow({ grow: true, minHeight: 44 }).add(rowLabel("dz-label", SW.Pad_AntiDeadZone), adz));
        body.appendChild(col);
    }

    function triggerCard(src, item) {
        var card = cardBorder();
        card.classList.add("trigger-card");
        card.appendChild(triggerHead(src, item));
        // PartBodyPanel (6286): the first rows' column sized for the
        // language, and the live column beside it where it keeps the
        // panel's default least, 318 (PartBodyPanel.cs 50-52).
        card.appendChild(partBody(src, triggerFirstRows(src, item), triggerLive(src, item), {
            settingsWidth: function () { return sizes.settings; },
            liveLeast: function () { return 318; }
        }));
        var more = moreRow(item.MoreStateKey, SW.Common_More, SW.Pad_More_Trigger);
        triggerMore(src, item, more.body);
        card.appendChild(more);
        return card;
    }

    // The Mouse group (PadPage.xaml 6462-6598)
    // The Mouse Gestures card, on a slot whose picked device is a mouse
    // (SyncTabVisibility, PadPage.xaml.cs 1100 and 1358-1359). It binds the
    // entry, a PadViewModel (ViewModels/PadViewModel.Mouse.cs), and shows
    // once the box sends what it binds.

    // What the card binds (6477-6596), less the custom input's row.
    var MOUSE = ["MouseGesturesEnabled", "MouseGestureButtonLeft", "MouseGestureButtonMiddle",
        "MouseGestureButtonRight", "MouseGestureButtonX1", "MouseGestureButtonX2", "MouseGestureButtonCustom",
        "MouseGestureFlickThreshold", "MouseGestureCooldownMs"];
    // The custom input's row (6538-6577) and the device's line under it
    // (6579-6583).
    var MOUSE_CUSTOM = ["MouseGestureCustomEngageSelectedInput", "MouseGestureCustomEngageButton",
        "SlotAvailableInputs", "MouseGestureCustomEngageRecordButtonIcon", "MouseGestureCustomEngageRecordButtonText"];

    // WPF-UI's CheckBox (wpfui CheckBox.xaml 29-224) as the gesture
    // buttons' WrapPanel sets it (6503-6507): 120 by 32 at the least, its
    // words 8 after a box 20 square. A stub, with the browser's own box in
    // the box's place, until the shared CheckBox lands (web/README.md,
    // Coming next). It writes the member as the binding does.
    function checkBox(src, obj, prop, words, tip) {
        var lab = h("label", "check-box-stub");
        lab.setAttribute("data-stub", "CheckBox");
        if (tip) lab.title = tip;
        var input = el("input", null, null, lab);
        input.type = "checkbox";
        el("span", "check-box-words", words, lab);
        function shown(v) { input.checked = v === true; }
        shown(obj[prop]);
        input.addEventListener("change", function () {
            src.set(obj, prop, input.checked);
            src.settle(obj, prop, shown);
        });
        src.watch(obj, prop, shown);
        lab.setEnabled = function (on) {
            input.disabled = !on;
            lab.classList.toggle("disabled", !on);
        };
        return lab;
    }

    // The gesture buttons (6508-6531), each a bit of MouseGestureButtons
    // (PadViewModel.Mouse.cs 63-92). X1 and X2 are their own names (6518,
    // 6520).
    var GESTURE_BUTTONS = [
        ["MouseGestureButtonLeft", "Mouse_LeftClick"],
        ["MouseGestureButtonMiddle", "Mouse_MiddleClick"],
        ["MouseGestureButtonRight", "Mouse_RightClick"],
        ["MouseGestureButtonX1", null, "X1"],
        ["MouseGestureButtonX2", null, "X2"],
        ["MouseGestureButtonCustom", "Mapping_MouseGestureCustom", null, "Pad_MouseGestures_Custom_Tooltip"]
    ];

    // The picker of the custom input (6544-6555): the slot's inputs by
    // DisplayName, each device's under its name (SlotAvailableInputsView,
    // grouped on DeviceLabel, PadViewModel.cs 1514-1530), in the order
    // the devices first come. The shared ComboBox does not draw a group's
    // name yet (InputGroupHead, PadPage.xaml 811-818). The input picked is
    // MouseGestureCustomEngageSelectedInput, which the box finds in the
    // list (PadViewModel.Mouse.cs 142-149) and sends as a mention of that
    // entry. A pick writes the entry, whose descriptor and device the
    // setter keeps (150-155).
    function inputPicker(src, pad) {
        var select = h("select", "mouse-input-picker");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", SW.Pad_MouseGestures_CustomInput);
        select.title = SW.Pad_MouseGestures_CustomInput_Tooltip;
        function choose() {
            var c = pad.MouseGestureCustomEngageSelectedInput;
            var want = c && typeof c === "object" && c.$id !== undefined ? String(c.$id) : null, at = -1;
            for (var i = 0; i < select.options.length; i++) {
                if (select.options[i].value === want) { at = i; break; }
            }
            if (select.selectedIndex !== at) select.selectedIndex = at;
            if (UI && UI.refresh) UI.refresh(select);
        }
        function fill() {
            select.textContent = "";
            var groups = Object.create(null);
            list(pad.SlotAvailableInputs).forEach(function (c) {
                if (!c || typeof c !== "object" || c.$id === undefined) return;
                var label = c.DeviceLabel == null ? "" : String(c.DeviceLabel);
                var g = groups[label];
                if (!g) {
                    g = groups[label] = el("optgroup", null, null, select);
                    g.label = label;
                }
                el("option", null, c.DisplayName == null ? "" : String(c.DisplayName), g).value = String(c.$id);
            });
            choose();
        }
        fill();
        select.addEventListener("change", function () {
            var c = list(pad.SlotAvailableInputs).filter(function (x) {
                return !!x && typeof x === "object" && String(x.$id) === select.value;
            })[0];
            if (!c) return;
            src.set(pad, "MouseGestureCustomEngageSelectedInput", c);
            src.settle(pad, "MouseGestureCustomEngageSelectedInput", choose);
        });
        src.watch(pad, "SlotAvailableInputs", fill);
        src.watch(pad, "MouseGestureCustomEngageSelectedInput", choose);
        select.setEnabled = function (on) {
            select.disabled = !on;
            if (UI && UI.refresh) UI.refresh(select);
        };
        return select;
    }

    // InputWordsConverter (Converter/InputWordsConverter.cs 16-23): the
    // saved input in words, or Unassigned with none saved. The words come
    // from MappingDisplayResolver.ResolveDescriptorText (317-745), which
    // the page does not carry, so a saved input shows as its descriptor,
    // the converter's own fallback.
    function inputWords(descriptor) {
        return typeof descriptor === "string" && descriptor !== "" ? descriptor : SW.Common_Unassigned;
    }

    // The record button (6563-6570): EmberIconButtonHot (App.xaml 666-800)
    // with the box's glyph in ember, Record while it waits and Stop while it
    // records (PadViewModel.Mouse.cs 176), and the box's words for it as
    // its tooltip (177-179). The glyphs are Segoe MDL2's at the button's 14,
    // drawn by web/README.md's stand-ins at the size that gives the same
    // ink: E7C8's is 0.625 of the em and E71A's 0.875 (segmdl2.ttf), each
    // stand-in's 0.832 of its box.
    var RECORD_GLYPHS = {};
    RECORD_GLYPHS[String.fromCharCode(0xE7C8)] = { symbol: "Record24", size: 10.5 };
    RECORD_GLYPHS[String.fromCharCode(0xE71A)] = { symbol: "RecordStop24", size: 14.7 };

    function recordButton(src, pad) {
        var b = h("button", "ui-button icon icon-hot mouse-record");
        b.type = "button";
        var drawn = null;
        function draw() {
            var g = RECORD_GLYPHS[pad.MouseGestureCustomEngageRecordButtonIcon] || null;
            if (g !== drawn) {
                drawn = g;
                b.textContent = "";
                if (g && UI && UI.symbol) {
                    var s = UI.symbol(g.symbol, g.size);
                    s.classList.add("mouse-record-glyph");
                    b.appendChild(s);
                }
            }
            var words = pad.MouseGestureCustomEngageRecordButtonText;
            if (typeof words === "string" && words) {
                b.title = words;
                b.setAttribute("aria-label", words);
            } else {
                b.removeAttribute("title");
                b.removeAttribute("aria-label");
            }
        }
        draw();
        src.watch(pad, ["MouseGestureCustomEngageRecordButtonIcon", "MouseGestureCustomEngageRecordButtonText"], draw);
        return commandButton(src, b, pad, "MouseGestureCustomEngageRecordCommand");
    }

    // The custom input's row (6538-6577), at rest while the Custom button
    // is off (IsEnabled, 6538), and the picked input's device under it, 162
    // in, where the row's control starts (6579-6583). The picker, the words
    // over it and Record also rest while the gestures are off (6550, 6557,
    // 6564).
    function customInputRows(src, pad) {
        var picker = inputPicker(src, pad);
        var words = h("span", "picker-words");
        var grid = h("div", "picker-grid");
        grid.appendChild(picker);
        grid.appendChild(words);
        var record = recordButton(src, pad);
        var reset = resetButton(src, pad, "ResetMouseGestureCustomEngageCommand", SW.Pad_ResetMouseGestureCustomInput);
        var row = settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_MouseGestures_CustomInput, SW.Pad_MouseGestures_CustomInput_Tooltip),
            grid, record, reset);
        var device = h("div", "mouse-device-line");

        // What the picker holds while its list has no item for it
        // (PickerWords, PadPage.xaml 434-451, shown while no input is
        // picked, 6556-6566), and the picked input's device.
        function drawWords() {
            var c = pad.MouseGestureCustomEngageSelectedInput, picked = !!c && typeof c === "object";
            show(words, !picked);
            words.textContent = picked ? "" : inputWords(pad.MouseGestureCustomEngageButton);
            show(device, picked);
            device.textContent = picked && c.DeviceLabel != null ? String(c.DeviceLabel) : "";
        }
        drawWords();
        src.watch(pad, ["MouseGestureCustomEngageSelectedInput", "MouseGestureCustomEngageButton"], drawWords);

        var col = stack();
        col.appendChild(row);
        col.appendChild(device);
        // IsEnabled: the row's own (6538), and the gestures' on its parts.
        // DzLabel has no look of its own at rest (4994-5000).
        col.setEnabled = function (custom, gestures) {
            var on = custom && gestures;
            picker.setEnabled(on);
            words.classList.toggle("disabled", !on);
            record.setEnabled(on);
            reset.setEnabled(custom);
        };
        return col;
    }

    // The head (6477-6490): the mouse's glyph (PartIconGlyph,
    // ControllerIcons.xaml 747-755, E962 at 24), the title with the card's
    // paragraph as its tooltip, the device chip and Reset All at the end.
    // The glyph is drawn by the shared KindIcon, which draws a GlyphText of
    // a Segoe MDL2 glyph by its stand-in (web/README.md, KindIcon). E962
    // inks the same box in Segoe Fluent Icons, which PartIconGlyph names
    // first (SegoeIcons.ttf and segmdl2.ttf, 0.688 by 1 of the em).
    function mouseHead(src, pad) {
        var head = h("div", "card-head");
        var mark = el("span", "part-icon-glyph", null, head);
        if (UI && UI.kindIcon) mark.appendChild(UI.kindIcon(String.fromCharCode(0xE962), null, 24));
        var title = el("span", "hero-card-title", SW.Pad_MouseGestures_Header, head);
        title.title = SW.Pad_MouseGestures_Desc;
        var chip = chipSteel(SW.Pad_Scope_Device);
        chip.classList.add("card-head-chip");
        head.appendChild(chip);
        var reset = resetAllButton(src, pad, "ResetMouseGesturesCardCommand", SW.Pad_ResetMouseGestures);
        reset.classList.add("card-head-end");
        head.appendChild(reset);
        return head;
    }

    // The card (6474-6596).
    function mouseCard(src, pad) {
        var card = cardBorder();
        card.classList.add("mouse-card");
        card.appendChild(mouseHead(src, pad));

        // Enable Mouse Gestures (6491-6500).
        card.appendChild(settingRow({ ends: true, minHeight: 44 }).add(
            rowLabel("ends-label", SW.Pad_MouseGestures_Enabled),
            switchCheck(src, pad, "MouseGesturesEnabled", SW.Pad_MouseGestures_Enabled, SW.Pad_MouseGestures_Enabled_Tooltip),
            resetButton(src, pad, "ResetMouseGesturesEnabledCommand", SW.Pad_ResetMouseGesturesEnabled)));

        var col = el("div", "stack-panel", null, card);

        // The gesture buttons (6505-6534): the check boxes fill the row
        // and wrap to further lines where it is narrow.
        var wrap = h("div", "check-wrap");
        wrap.setAttribute("data-fills", "");
        var boxes = GESTURE_BUTTONS.map(function (b) {
            var box = checkBox(src, pad, b[0], b[1] ? SW[b[1]] : b[2], b[3] ? SW[b[3]] : null);
            wrap.appendChild(box);
            return box;
        });
        col.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_MouseGestures_Button, SW.Pad_MouseGestures_Button_Tooltip),
            wrap,
            resetButton(src, pad, "ResetMouseGestureButtonCommand", SW.Pad_ResetMouseGestureButton)));

        var custom = sentAll(pad, MOUSE_CUSTOM) ? customInputRows(src, pad) : null;
        if (custom) col.appendChild(custom);

        // Flick Distance and Cooldown (6584-6595): whole numbers typed in
        // place (PadViewModel.Mouse.cs 200-212), the box's own 0 margin.
        var flick = valueEdit(src, pad, "MouseGestureFlickThreshold",
            { int: true, cls: "edit-lead", label: SW.Pad_MouseGestures_FlickThreshold });
        col.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_MouseGestures_FlickThreshold, SW.Pad_MouseGestures_FlickThreshold_Tooltip),
            flick,
            resetButton(src, pad, "ResetMouseGestureFlickThresholdCommand", SW.Pad_ResetMouseGestureFlickThreshold)));
        var cooldown = valueEdit(src, pad, "MouseGestureCooldownMs",
            { int: true, cls: "edit-lead", label: SW.Pad_MouseGestures_Cooldown });
        col.appendChild(settingRow({ grow: true, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_MouseGestures_Cooldown),
            cooldown,
            unit(SW.Common_Ms),
            resetButton(src, pad, "ResetMouseGestureCooldownCommand", SW.Pad_ResetMouseGestureCooldown)));

        // What rests while the gestures are off (IsEnabled on
        // MouseGesturesEnabled, 6510-6531, 6589, 6593).
        function rest() {
            var on = pad.MouseGesturesEnabled === true;
            boxes.forEach(function (b) { b.setEnabled(on); });
            flick.setEnabled(on);
            cooldown.setEnabled(on);
            if (custom) custom.setEnabled(pad.MouseGestureButtonCustom === true, on);
        }
        rest();
        src.watch(pad, ["MouseGesturesEnabled", "MouseGestureButtonCustom"], rest);
        return card;
    }

    // The group, or null where it does not show: no mouse picked, or the
    // box sends none of what the card binds.
    function mouseGroup(src, pad, fact) {
        if (!fact("hasMouse") || !sentAll(pad, MOUSE)) return null;
        var group = bareGroup(SW.Pad_MouseGestures_Header);
        group.appendChild(mouseCard(src, pad));
        return group;
    }

    // The section (PadPage.xaml 4985-5051)

    // VirtualControllerType by value, for a box that sends the number.
    var TYPES = ["Xbox", "PlayStation", "Extended", "Midi", "KeyboardMouse", "Nintendo", "Vr"];

    // PadViewModel.OutputType, as IsKBM, IsMidi and IsVr read it
    // (PadPage.xaml.cs 854-867).
    function outputType(pad) {
        var t = pad.OutputType;
        return typeof t === "number" ? TYPES[t] : t;
    }

    // What SyncTabVisibility works out about the device picked in Driven
    // by (PadPage.xaml.cs 1017-1240), which the box works out as PadForge
    // does and sends as the entry's SelectedDeviceCaps, each fact under its
    // local's name. A fact the box does not send is false, as every one is
    // with no device picked.
    function deviceFacts(pad) {
        var c = pad.SelectedDeviceCaps;
        return function (name) { return !!c && typeof c === "object" && c[name] === true; };
    }

    function list(v) { return Array.isArray(v) ? v : []; }

    // BareGroupBox (PadPage.xaml 401-411): a group that draws nothing, with
    // one name for a screen reader.
    function bareGroup(name) {
        var g = h("div", "bare-group-box");
        g.setAttribute("role", "group");
        g.setAttribute("aria-label", name);
        return g;
    }

    function build(src, root, pad) {
        var type = outputType(pad), fact = deviceFacts(pad);
        var isKbm = type === "KeyboardMouse", isMidi = type === "Midi", isVr = type === "Vr";
        // SyncTabVisibility's gates for the groups (PadPage.xaml.cs 980-990,
        // 1252-1256): no sticks on a MIDI or VR slot, and none on a row
        // that only takes output.
        var outputOnly = fact("outputOnlyRow");

        // The Sticks group (5056-6240).
        var sticks = bareGroup(SW.Pad_Sticks_Header);
        root.appendChild(sticks);
        show(sticks, !(isMidi || isVr) && !outputOnly);
        // The sticks stand two to a row where each has 600, the left
        // stick at the left, a stick alone taking the row (5060-5069).
        var tiles = tileGrid(src, el("div", "stick-tiles", null, sticks), { min: 600, gap: 16, rowGap: 0, balance: true });
        list(pad.StickConfigs).forEach(function (item) {
            if (item && typeof item === "object") tiles.appendChild(stickCard(src, item));
        });
        tiles.relayout();
        // The Both Sticks card under them (5857-6238).
        sticks.appendChild(bothCard(src, pad, fact, isKbm));

        // The Triggers group (6242-6460): none on a MIDI, keyboard and mouse
        // or VR slot, none on a raw slot whose profile has no triggers, and
        // none on a row that only takes output (PadPage.xaml.cs 985-990,
        // 1252-1256).
        var ext = pad.ExtendedConfig;
        var triggerCount = ext && typeof ext === "object" && typeof ext.TriggerCount === "number" ? ext.TriggerCount : 0;
        var rawNoTriggers = (type === "Extended" || type === "Nintendo") && triggerCount === 0;
        var triggers = bareGroup(SW.Pad_Triggers_Header);
        root.appendChild(triggers);
        show(triggers, !(isMidi || isKbm || isVr || rawNoTriggers) && !outputOnly);
        // Two to a row, as the sticks stand (6248-6252).
        var triggerTiles = tileGrid(src, el("div", "trigger-tiles", null, triggers), { min: 600, gap: 16, rowGap: 0, balance: true });
        list(pad.TriggerConfigs).forEach(function (item) {
            if (item && typeof item === "object") triggerTiles.appendChild(triggerCard(src, item));
        });
        triggerTiles.relayout();

        // The Mouse group (6462-6598), where the picked device is a mouse.
        var mouse = mouseGroup(src, pad, fact);
        if (mouse) root.appendChild(mouse);
        return { isKbm: isKbm };
    }

    // The section shown: its root, the entry it shows and the Source of
    // what it drew. The entry's lists and the facts that pick its groups
    // draw it again whole when they change, which happens when a device is
    // picked or the slot's type changes.
    var shown = null;

    function redraw() {
        if (!shown) return;
        if (shown.src) shown.src.close();
        var src = shown.src = new Source();
        shown.root.textContent = "";
        build(src, shown.root, shown.pad);
        var ext = shown.pad.ExtendedConfig;
        if (ext && typeof ext === "object") src.watch(ext, "TriggerCount", function () { shown.watch.frame(redraw); });
        if (UI && UI.upgrade) UI.upgrade(shown.root);
    }

    function unmount() {
        if (!shown) return;
        if (shown.src) shown.src.close();
        shown.watch.close();
        shown = null;
    }

    function mount(host, pad) {
        unmount();
        if (!pad || typeof pad !== "object") {
            // No state yet: the section's frame and title, as pages/pad.js
            // draws a section with none.
            var frame = h("div", "pad-section-frame");
            frame.appendChild(h("h2", "pad-section-title", SW.Pad_Section_Sticks));
            host.appendChild(frame);
            return;
        }
        // The section's ScrollViewer (4986): 36 at its sides, its name for a
        // screen reader, and the StackPanel's 20 over and 24 under
        // (5051). pad.css gives the scroll bar's gutter as --pad-gutter.
        var root = h("div", "sticks-section");
        root.setAttribute("role", "region");
        root.setAttribute("aria-label", SW.Pad_Section_Sticks);
        host.appendChild(root);
        sizeFirstRows(root);
        shown = { root: root, pad: pad, src: null, watch: new Source() };
        shown.watch.watch(pad, ["StickConfigs", "TriggerConfigs", "OutputType", "SelectedDeviceCaps", "ExtendedConfig"],
            function () { shown.watch.frame(redraw); });
        redraw();
    }

    global.padforge = global.padforge || {};
    if (global.padforge.pad && global.padforge.pad.section) global.padforge.pad.section(1, { mount: mount, unmount: unmount });
})(window);
