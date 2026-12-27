// Runs on a box the macro step fields the page has ported from PadPage.xaml's
// StepFields (16031-16144). box-click.py loads it after kit.js. The run makes
// a macro with New Macro and a step with Add Action, picks each part's type
// through the step's Type picker, writes each field as a person writes it,
// puts it back with its reset, and reads each value on a fresh connection.
// Where the box lists no slot, the run makes slot 1 as Add a Controller's
// Xbox tile does (MainWindow.xaml.cs 6264-6281 at bb59658c8). The macro is removed at
// the end, and the slot if the run made it, whatever happened before.
//
// After the types come two parts of their own, which only names too: LeftOut,
// a step that holds a type the box's list leaves out, and ReadAgain, the
// lists PadForge works out on each read, which a step or a variable made
// again must show anew.
//
// window.__boxClick holds the run's settings: slot (the route's slot number,
// 1 unless given), baseline (how many macros the slot must hold before the
// run, 0 unless given), only (the types to run, all unless given) and
// limitMs (when the last step may start, 200 s unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var slot = args.slot || 1, baseline = args.baseline || 0;
    var NAME = "page-check macro steps";
    var FAKE = "0badc0de-0000-4000-8000-000000000001";
    var EMPTY = "00000000-0000-0000-0000-000000000000";

    // The parts in the markup's order, each with its type and the flag that
    // shows it (MacroItem.cs 3151-3448). A row: its member, the line of its
    // control (pf) and the control's kind, the value it writes, the text
    // typed where that differs, the text the box then shows, its reset's
    // line and the member's default (SettingResetCommands.cs, MacroAction's
    // ResetSetting, and ResetIntervalMsCommand, MacroItem.cs 5992-5993).
    // The setters clamp TextPerCharDelayMs to 1000 (MacroItem.cs
    // 5126-5130), IntervalMs to 10 through 1000 (5861-5869) and DurationMs
    // to 0 or more (4110-4118). A gate names rows that show only once an
    // earlier row of the type is written: they must be hidden before it
    // and after its reset, and the kit must refuse the hidden reset. A row
    // that opens others does the same for them alone, at its own write and
    // its own reset, and the rows it closes (closes) the reverse. A pick
    // row is a ComboBox over a list the box sends, found by the words of
    // the list's item. A part whose controls write other members than they
    // show runs its own steps (run), given the type's entry in the catalog.
    // Controls that write a member a row writes too run their own steps
    // once the type's rows are written
    // (after), and then the Device and Axis rows whose lists the box makes
    // for the run's own devices (sources, the lines of sourcePickers).
    var TYPES = [
        {
            type: "DisconnectController", flag: "IsDisconnectControllerType", rows: [
                { prop: "DisconnectTarget", pf: 14277, kind: "combo", value: "SpecificDevice", reset: 14286, def: "TriggeringDevice" },
                { prop: "DisconnectDeviceGuid", pf: null, kind: "model", value: FAKE, reset: 14294, def: EMPTY }
            ]
        },
        {
            type: "TextBlock", flag: "IsTextBlockType", rows: [
                { prop: "TextContent", pf: 14343, kind: "live", value: "Hi\nbox", shows: "Hi\nbox", reset: 14348, def: "", defShows: "" },
                { prop: "TextPerCharDelayMs", pf: 14356, kind: "text", typed: "2000", value: 1000, shows: "1000", reset: 14359, def: 0, defShows: "0" }
            ]
        },
        {
            type: "SetGyroEngaged", flag: "IsSetGyroEngagedType", rows: [
                { prop: "SetGyroEngagedMode", pf: 14367, kind: "combo", value: "On", reset: 14376, def: "Toggle" }
            ]
        },
        { type: "GyroRecenter", flag: "IsGyroRecenterType", note: true },
        { type: "ComboBreak", flag: "IsComboBreakType", note: true },
        { type: "CenterMouseSteering", flag: "IsCenterMouseSteeringType", note: true },
        {
            type: "MouseNudge", flag: "IsMouseNudgeType", rows: [
                { prop: "NudgeDx", pf: 14524, kind: "text", typed: "-7", value: -7, shows: "-7", reset: 14525, def: 0, defShows: "0" },
                { prop: "NudgeDy", pf: 14529, kind: "text", typed: "12", value: 12, shows: "12", reset: 14530, def: 0, defShows: "0" }
            ]
        },
        {
            type: "CycleTapList", flag: "IsCycleTapListType", rows: [
                { prop: "CycleStepsCsv", pf: 14544, kind: "text", typed: "K:49,K:50", value: "K:49,K:50", shows: "K:49,K:50", reset: 14546, def: "", defShows: "" },
                { prop: "CycleWrap", pf: 14550, kind: "switch", value: false, reset: 14552, def: true }
            ]
        },
        // A toggle latch shows Pulse While Latched (IsPulseCapableType), and
        // the pulse brings the Interval rows (IsRepeatIntervalType,
        // MacroItem.cs 3403-3407 and 5965). Pressure-Scaled Rate then brings
        // the pressure turbo rows (ShowsPressureTurboRows, 6014 and 6085).
        // The setters clamp SlowIntervalMs to 10 through 2000 (6030),
        // PressureStartPercent to 0 through 99 (6056) and PressureEndPercent
        // to 1 through 100 (6068), and the three Reset commands put back 500,
        // 0 and 100 (6074, 6079 and 6107). The Device and Axis rows of the
        // turbo rows run once every row is written (sources).
        {
            type: "ToggleVcButton", flag: "IsPulseCapableType",
            sources: { device: 14626, deviceReset: 14632, axis: 14636, record: 14642, clear: 14648, axisReset: 14657 },
            gate: { pf: [14574, 14587, 14596, 14602, 14614, 14620, 14626, 14636, 14642, 14648], refuse: 14576, by: "Pulse While Latched" }, rows: [
                { prop: "PulseWhileLatched", pf: 14563, kind: "switch", value: true, reset: 14565, def: false },
                { prop: "IntervalMs", pf: 14574, kind: "text", typed: "5", value: 10, shows: "10", reset: 14576, def: 100, defShows: "100" },
                {
                    prop: "PressureScaledRate", pf: 14587, kind: "switch", value: true, reset: 14589, def: false,
                    opens: { pf: [14596, 14602, 14614, 14620, 14626, 14636, 14642, 14648], refuse: 14598, what: "the pressure turbo rows", part: ".macro-actions-turbo" }
                },
                { prop: "SlowIntervalMs", pf: 14596, kind: "text", typed: "5000", value: 2000, shows: "2000", reset: 14598, def: 500, defShows: "500" },
                { prop: "TurboRateCurve", pf: 14602, kind: "pick", list: "TurboRateCurveOptions", value: "ExtraWide", reset: 14607, def: "Linear" },
                { prop: "PressureStartPercent", pf: 14614, kind: "text", typed: "150", value: 99, shows: "99", reset: 14616, def: 0, defShows: "0" },
                { prop: "PressureEndPercent", pf: 14620, kind: "text", typed: "0", value: 1, shows: "1", reset: 14622, def: 100, defShows: "100" }
            ]
        },
        { type: "ButtonPress", flag: "IsAnyVcButtonType", run: buttonGrid },
        { type: "KeyPress", flag: "IsAnyKeyType", run: keyCombo },
        {
            type: "Delay", flag: "IsDurationType", rows: [
                { prop: "DurationMs", pf: 14721, kind: "text", typed: "-5", value: 0, shows: "0", reset: 14723, def: 50, defShows: "50" }
            ]
        },
        // Set Chroma Color (StepFieldsSetChromaColor, 14730-14750), whose
        // type shows the Duration row too (IsDurationType, MacroItem.cs
        // 3132): its picker runs its own steps (chromaColor). Set Key
        // Colors (StepFieldsSetKeyColors, 14757-14864) and Clear Key Colors
        // (StepFieldsClearKeyColors, 14867-14896) run theirs too (keyColors
        // and clearKeyColors): Every Light writes a member of the key
        // picker, and two controls of the first write one member.
        { type: "SetChromaColor", flag: "IsSetChromaColorType", run: chromaColor },
        { type: "SetKeyColors", flag: "IsSetKeyColorsType", run: keyColors },
        { type: "ClearKeyColors", flag: "IsClearKeyColorsType", run: clearKeyColors },
        // Show Keyboard Screen's kind row (StepFieldsKeyboardScreenKind,
        // 14945-14958), whose Screen Overlay kind brings the row that names
        // the overlay (StepFieldsScreenOverlayTarget), so the kind is written
        // first. That row lists Every Overlay, 0, and the overlays by number.
        // The resets put back Monochrome Screen and Every Overlay. Toggle
        // Screen Overlay shows the overlay's row by itself, and Toggle
        // Crosshair its like for a crosshair (StepFieldsCrosshairTarget).
        // Profile Shortcut
        // (StepFieldsProfileShortcut, 14961-14978) runs its own steps
        // (profileShortcut), since its reset puts back two members. Problem
        // Recording's reset puts back Start or Stop Recording (2071-2073).
        {
            type: "ShowKeyboardScreen", flag: "IsKeyboardScreenKindType", rows: [
                {
                    prop: "ScreenKindIndex", pf: 14948, kind: "combo", value: 4, reset: 14956, def: 0,
                    opens: { pf: [14999], refuse: 15001, what: "the Overlay row" }
                },
                { prop: "ScreenOverlayNumber", pf: 14999, kind: "pick", list: "ScreenOverlayChoices", value: 3, reset: 15001, def: 0 }
            ]
        },
        {
            type: "ToggleScreenOverlay", flag: "IsScreenOverlayTargetType", rows: [
                { prop: "ScreenOverlayNumber", pf: 14999, kind: "pick", list: "ScreenOverlayChoices", value: 8, reset: 15001, def: 0 }
            ]
        },
        {
            type: "ToggleCrosshair", flag: "IsCrosshairTargetType", rows: [
                { prop: "CrosshairNumber", pf: 15009, kind: "pick", list: "CrosshairChoices", value: 10, reset: 15011, def: 0 }
            ]
        },
        { type: "ProfileShortcut", flag: "IsProfileShortcutType", run: profileShortcut },
        {
            type: "ProblemRecording", flag: "IsProblemRecordingType", rows: [
                { prop: "ProblemRecordingModeIndex", pf: 14984, kind: "combo", value: 2, reset: 14990, def: 0 }
            ]
        },
        // Show Touch Controller Pad (StepFieldsTouchControllerPad). A new step
        // shows the next pad, and Pad by Name, 0, shows the name's box.
        {
            type: "ShowTouchControllerPad", flag: "IsTouchControllerPadType", rows: [
                { prop: "TouchControllerPadStepIndex", pf: 15020, kind: "combo", value: 0, reset: 15030, def: 1 }
            ]
        },
        // Keyboard Screen Mode shares the kind row, which runs with Show
        // Keyboard Screen, and adds Show (StepFieldsKeyboardScreenMode,
        // 15079-15102). A new step shows Lightbar Color, 8, and the reset
        // puts it back (MacroItem.cs 5379, SettingResetCommands.cs
        // 2108-2112 at bb59658c8). Stopwatch's reset puts back Start or Pause (2131-2135).
        // Pan Keyboard Screen Picture names an overlay in the row that runs
        // with Show Keyboard Screen. Its Step box takes 5000, which the setter
        // holds to 2048 (MacroItem.cs 5457, KeyboardScreenRenderer.cs 23).
        // The resets put back Right and 16 (SettingResetCommands.cs
        // 2118-2127).
        {
            type: "KeyboardScreenMode", flag: "IsKeyboardScreenModeType", rows: [
                { prop: "ScreenModeIndex", pf: 15083, kind: "combo", value: 4, reset: 15096, def: 8 }
            ]
        },
        {
            type: "Stopwatch", flag: "IsStopwatchType", rows: [
                { prop: "StopwatchActionIndex", pf: 15108, kind: "combo", value: 1, reset: 15113, def: 0 }
            ]
        },
        {
            type: "PanKeyboardScreen", flag: "IsPanKeyboardScreenType", rows: [
                { prop: "PanDirectionIndex", pf: 15125, kind: "combo", value: 2, reset: 15132, def: 1 },
                { prop: "PanStep", pf: 15136, kind: "text", typed: "5000", value: 2048, shows: "2048", reset: 15138, def: 16, defShows: "16" }
            ]
        },
        { type: "LightbarColor", flag: "IsLightbarType", run: lightbarColor },
        { type: "LightbarColorClear", flag: "IsLightbarColorClearType", note: true },
        // Lightbar Mode Set (StepFieldsLightbarModeSet, 15261-15289): the
        // mode goes by its name. Battery stands eighth in
        // the list and is LightbarMode 14 (DeviceSlotConfig.cs 2256 at bb59658c8), so its
        // index, 7, sent in its stead would set LightbarMode 7, Audio Pulse:
        // Rainbow Cycle. A step from a PC that sets Screen Color, which the
        // list leaves out, shows Off and keeps its mode.
        {
            type: "LightbarModeSet", flag: "IsLightbarModeSetType", rows: [
                { prop: "LightbarTargetMode", pf: 15265, kind: "combo", from: { value: "ScreenColor", as: "Off" }, value: "Battery", reset: 15286, def: "Static" }
            ]
        },
        { type: "LightbarModeCycle", flag: "IsLightbarModeCycleType", run: function () { return modeCycle(LIGHTBAR_CYCLE); } },
        { type: "SwitchLayer", flag: "IsSwitchLayerType", run: switchLayer },
        { type: "GuideLedBrightness", flag: "IsGuideLedBrightnessType", run: guideLed },
        { type: "Rumble", flag: "IsAnyRumbleSetType", run: rumble },
        { type: "RumbleTrigger", flag: "IsAnyRumbleSetType", run: rumbleTrigger },
        { type: "RumbleStop", flag: "IsAnyRumbleStopType", note: true },
        { type: "RumbleTriggerStop", flag: "IsAnyRumbleStopType", note: true },
        // Adaptive Trigger Effect (StepFieldsTriggerEffect, 15477-15548)
        // makes its rows anew with each change of effect, and its stop
        // (StepFieldsTriggerEffectStop, 15550-15567) has a note of the
        // catalog's words, so each runs its own steps.
        { type: "TriggerEffect", flag: "IsTriggerEffectType", run: triggerEffect },
        { type: "TriggerEffectStop", flag: "IsTriggerEffectStopType", run: triggerEffectStop },
        // Stop Sounds (StepFieldsSoundStop, 15599-15605): a note of the
        // catalog's words (MacroTypeCatalog.cs 160). Play Sound's fields run
        // in clicks/play-sound.js.
        { type: "SoundStop", flag: "IsSoundStopType", note: true },
        // Set Axis (StepFieldsAnyAxisValue, 15610-15662): Axis and Value,
        // which the view model keeps to -100 through 100. Release Axis
        // Latches (StepFieldsAxisLatchRelease, 15663-15701): Axis alone.
        // Hold Axis (StepFieldsAxisYieldCapable, 15704-15711): Yield to
        // Physical Input. Mouse Wheel Tap (StepFieldsAnyWheelTap,
        // 15715-15729): the tick count and Scroll Horizontal. The resets put
        // back None, 0 and off (SettingResetCommands.cs 1746-1766 and
        // 2143-2146 at bb59658c8).
        {
            type: "AxisSet", flag: "IsAnyAxisValueType", rows: [
                { prop: "AxisTarget", pf: 15614, kind: "combo", value: "LeftStickY", reset: 15646, def: "None" },
                { prop: "AxisValuePercent", pf: 15655, kind: "text", typed: "150", value: 100, shows: "100", reset: 15657, def: 0, defShows: "0" }
            ]
        },
        {
            type: "AxisLatchRelease", flag: "IsAxisLatchReleaseType", rows: [
                { prop: "AxisTarget", pf: 15666, kind: "combo", value: "RightTrigger", reset: 15699, def: "None" }
            ]
        },
        {
            type: "AxisHold", flag: "IsAxisYieldCapableType", rows: [
                { prop: "AxisYieldToPhysical", pf: 15707, kind: "switch", value: true, reset: 15709, def: false }
            ]
        },
        {
            type: "MouseWheelTap", flag: "IsAnyWheelTapType", rows: [
                { prop: "AxisValue", pf: 15719, kind: "text", typed: "3", value: 3, shows: "3", reset: 15720, def: 0, defShows: "0" },
                { prop: "WheelHorizontal", pf: 15724, kind: "switch", value: true, reset: 15726, def: false }
            ]
        },
        // Mouse Button Press (StepFieldsAnyMouseButton, 16011-16027): the
        // button, reset to Left (SettingResetCommands.cs 1856-1859 at bb59658c8).
        {
            type: "MouseButtonPress", flag: "IsAnyMouseButtonType", rows: [
                { prop: "MouseButton", pf: 16015, kind: "combo", value: "X2", reset: 16023, def: "Left" }
            ]
        },
        // Mouse Move (StepFieldsMouseMove, 15924-16008). The source axis row
        // shows while the virtual controller is the source and the device
        // rows while the assigned devices are (MacroItem.cs 3581-3585), so
        // Axis From is written last: it opens the device rows and closes the
        // axis row. The setter holds Sensitivity to 1 through 100
        // (6525-6533), and the resets put back OutputController, None, 10
        // and false (SettingResetCommands.cs 1741-1748, 1821-1823 and
        // 1861-1863 at bb59658c8). None is no item of the axis picker, which then shows
        // none. The Sensitivity slider writes the member its box writes, so
        // it moves once the rows are written (sensitivitySlider).
        {
            type: "MouseMove", flag: "IsMouseMoveType", after: sensitivitySlider,
            sources: { device: 15954, deviceReset: 15961, axis: 15965, record: 15971, clear: 15977, axisReset: 15986 }, rows: [
                { prop: "AxisTarget", pf: 15939, kind: "combo", value: "RightStickY", reset: 15948, def: "None", defShows: "" },
                { prop: "MouseSensitivity", pf: 15995, kind: "text", typed: "150", value: 100, shows: "100", reset: 15996, def: 10, defShows: "10" },
                { prop: "InvertAxis", pf: 16000, kind: "switch", value: true, reset: 16002, def: false },
                {
                    prop: "AxisSource", pf: 15929, kind: "combo", value: "InputDevice", reset: 15934, def: "OutputController",
                    opens: { pf: [15954, 15965, 15971, 15977], refuse: 15961, what: "the device rows", closes: [15939] }
                }
            ]
        }
    ];

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function sameObj(a, b) { return !!a && !!b && a.$id !== undefined && a.$id === b.$id; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function pf(scope, line) { return scope.querySelector('[data-pf="' + line + '"]'); }
    // What a person sees of the control at line: a shared ComboBox's box,
    // since the box hides the select it stands for (controls/controls.js,
    // kinds.ComboBox), or the control itself.
    function seen(scope, line) {
        var n = pf(scope, line);
        return n && n.boxCombo ? n.boxCombo.box : n;
    }

    var pad = null, macro = null, action = null, fields = null, built = null, madeSlot = false, startHash = location.hash;

    async function waitValue(obj, prop, value, what) {
        await B.waitFor(function () { return M.byId(obj.$id) && M.byId(obj.$id)[prop] === value; }, 8000,
            what + " to read " + text(value) + " on the page");
    }

    // The value a control shows for its member.
    function controlShows(row, node) {
        if (row.kind === "combo" || row.kind === "pick") return B.comboShows(node);
        if (row.kind === "switch") return node.querySelector("input").checked;
        return node.value;
    }

    function wordsOf(select, value) {
        for (var i = 0; i < select.options.length; i++) if (select.options[i].value === String(value)) return select.options[i].textContent;
        return null;
    }

    // The words a pick row shows for a value: the Display of the item of
    // the list the box sends whose Value it is (GyroLabeledOption,
    // PadViewModel.cs 24-49).
    function listWords(row, value) {
        var item = list(M.byId(action.$id)[row.list]).filter(function (o) { return o && o.Value === value; })[0];
        if (!item) throw new Error(row.list + " holds no " + text(value));
        return item.Display;
    }

    // The words a row's control shows for a value. A combo row gives them
    // only for a value no item holds: "" (defShows), as SelectedValue then
    // leaves the box empty and the shared ComboBox shows no placeholder
    // unless given one (controls/controls.js, kinds.ComboBox refresh).
    function showsFor(row, node, value, typed) {
        if (row.kind === "combo") return typed !== undefined ? typed : wordsOf(node, value);
        if (row.kind === "pick") return listWords(row, value);
        if (row.kind === "switch") return value;
        return typed;
    }

    async function drive(row) {
        var what = row.prop + "'s control (" + row.pf + ")";
        // A part is built when its flag comes on (pages/pad-macro-actions.js,
        // buildFields), and its ComboBoxes take the shared look as it goes in.
        var node = row.pf ? await B.waitFor(function () {
            var n = pf(fields, row.pf);
            return n && (row.kind !== "combo" && row.kind !== "pick" || n.boxCombo) && n;
        }, 4000, what) : null;
        if (row.from) {
            M.set(action, row.prop, row.from.value);
            await waitValue(action, row.prop, row.from.value, row.prop);
            var stands = wordsOf(node, row.from.as);
            await B.waitFor(function () { return controlShows(row, node) === stands; }, 4000, what + " to show " + text(stands) + " for " + text(row.from.value));
            if ((await B.fresh()).get(action.$id, row.prop) !== row.from.value) throw new Error(row.prop + " did not keep " + text(row.from.value));
            out.notes.push(row.prop + " " + text(row.from.value) + ", which the list leaves out, shows as " + text(stands) + " and stays in the step");
        }
        if (row.kind === "combo") {
            await B.comboPick(node, function (o) { return o.value === String(row.value); }, what);
        } else if (row.kind === "pick") {
            var words = listWords(row, row.value);
            await B.comboPick(node, function (o) { return o.textContent === words; }, what);
        } else if (row.kind === "live") {
            await B.typeLive(node, row.value, what);
        } else if (row.kind === "text") {
            await B.typeThenLeave(node, row.typed, what);
        } else if (row.kind === "switch") {
            B.click(node, what);
        } else if (row.kind === "model") {
            M.set(action, row.prop, row.value);
        }
        await waitValue(action, row.prop, row.value, row.prop);
        if (!node) return;
        var want = showsFor(row, node, row.value, row.shows);
        await B.waitFor(function () { return controlShows(row, node) === want; }, 4000,
            what + " to show " + text(want));
    }

    async function reset(row) {
        var what = row.prop + "'s reset (" + row.reset + ")";
        var button = pf(fields, row.reset);
        await B.waitFor(function () { return shown(button); }, 4000, what + " to show");
        B.click(button, what);
        await waitValue(action, row.prop, row.def, row.prop);
        if (!row.pf) return;
        var node = pf(fields, row.pf);
        var want = showsFor(row, node, row.def, row.defShows);
        await B.waitFor(function () { return controlShows(row, node) === want; }, 4000,
            row.prop + "'s control to show " + text(want) + " after its reset");
    }

    // The rows a row opens: hidden before it is written, shown once it is,
    // with the note of their part under them where the row names the part
    // (part), and hidden again after its reset, when the kit must refuse a
    // click on one of their resets. The rows it closes (closes) show
    // before, hide once it is written and show again after its reset.
    function setTo(row) { return row.kind === "switch" ? "on" : text(row.value); }
    function closes(row) { return row.opens.closes || []; }
    function opensHidden(row, when) {
        row.opens.pf.forEach(function (line) {
            if (shown(seen(fields, line))) throw new Error("the row of " + line + " shows " + when);
        });
        closes(row).forEach(function (line) {
            if (!shown(seen(fields, line))) throw new Error("the row of " + line + " is hidden " + when);
        });
    }

    async function opensShow(row) {
        var o = row.opens, t0 = performance.now(), shut = closes(row);
        await B.waitFor(function () {
            return o.pf.every(function (line) { return shown(seen(fields, line)); })
                && shut.every(function (line) { return !shown(seen(fields, line)); });
        }, 4000, o.what + " to show with " + row.prop + " " + setTo(row) + (shut.length ? ", and the row of " + shut.join(" and ") + " to hide" : ""));
        var ms = Math.round(performance.now() - t0);
        if (o.part && !shown(fields.querySelector(o.part + " .macro-actions-note"))) throw new Error("the note under " + o.what + " does not show");
        out.notes.push(o.what + " (" + o.pf.join(", ") + ") " + (o.pf.length > 1 ? "were" : "was") + " hidden before " + row.prop + " was " + setTo(row) + ", and showed"
            + (o.part ? " with their note " : " ") + ms + " ms after its control showed it" + (shut.length ? ", as the row of " + shut.join(" and ") + " hid" : ""));
    }

    async function opensHide(row) {
        var o = row.opens, shut = closes(row);
        await B.waitFor(function () {
            return o.pf.every(function (line) { return !shown(seen(fields, line)); })
                && shut.every(function (line) { return shown(seen(fields, line)); });
        }, 4000, o.what + " to hide after " + row.prop + "'s reset" + (shut.length ? ", and the row of " + shut.join(" and ") + " to show" : ""));
        var barred = false;
        try { B.reachable(pf(fields, o.refuse), "the hidden reset (" + o.refuse + ")", { noScroll: true }); } catch (e) { barred = true; }
        if (!barred) throw new Error("the kit would click the hidden reset (" + o.refuse + ")");
        out.notes.push(o.what + " hid after " + row.prop + "'s reset" + (shut.length ? ", the row of " + shut.join(" and ") + " showed again" : "")
            + ", and the kit refuses a click on the hidden reset (" + o.refuse + ")");
    }

    // The device row against IsDisconnectSpecificDevice, which PadForge
    // raises with DisconnectTarget (MacroItem.cs 5494-5505). Where the page
    // still held the old flag when the target's control showed its value, a
    // note says so and how long the row took to follow, to the kit's 40 ms
    // poll.
    async function rowFollows(want, words) {
        var row = pf(fields, 14290).closest(".row-option-line");
        var flag = M.byId(action.$id).IsDisconnectSpecificDevice;
        var t0 = performance.now();
        await B.waitFor(function () { return shown(row) === want; }, 4000,
            "the device row to " + (want ? "show" : "hide") + " with " + words + " picked");
        if (flag !== want)
            out.notes.push("when the target showed " + words + ", the page still held IsDisconnectSpecificDevice " + text(flag)
                + ", and the device row " + (want ? "showed" : "hid") + " " + Math.round(performance.now() - t0) + " ms later");
    }

    // The members the DisconnectTarget and DisconnectDeviceGuid setters
    // raise (MacroItem.cs 5494-5518), as a second connection hears them.
    var WATCH = ["DisconnectTarget", "DisplayText", "IsDisconnectSpecificDevice", "DisconnectDeviceGuid"];
    // Both lists are timed from the first message either connection got.
    function frames(own, other, during) {
        var all = own.concat(other);
        var t0 = all.length ? Math.min.apply(null, all.map(function (g) { return g.t; })) : 0;
        function said(got) {
            return got.length ? got.map(function (g) {
                return g.prop + " " + (g.prop === "DisplayText" ? "" : text(g.value) + " ") + "at +" + (g.t - t0).toFixed(1) + " ms";
            }).join(", ") : "nothing";
        }
        out.notes.push("during " + during + ", the page's own connection got: " + said(own) + ". A second connection got: " + said(other));
    }

    // A CheckBox takes a press on its square and its words only: WPF-UI's
    // template is a BulletDecorator at the control's left, as wide as
    // the two (wpfui 4.3.0 CheckBox.xaml 49 and 65-69), so the rest of a
    // box widened by MinWidth takes none. A person presses the square.
    function square(box) { return box.querySelector(".ui-check-box") || box; }

    // The button grid (PadPage.xaml 14673-14686), a box for each of
    // ButtonOptions in its order. A box writes its option's IsChecked, and
    // the setter sets or clears the option's bit of ButtonFlags
    // (MacroItem.cs 8624-8635 at bb59658c8). The first two boxes are checked, so the
    // box must hold both bits, then cleared one at a time. With both
    // checked and with both clear, a fresh connection reads ButtonFlags
    // and each option's IsChecked. Then the grid's reset (14671), which
    // runs ResetButtonSelectionCommand (MacroAction.ResetCollections.cs
    // 8-16) once the box offers it, and must be disabled while it does
    // not.
    async function buttonGrid() {
        var opts = list(M.byId(action.$id).ButtonOptions);
        if (opts.length < 2) throw new Error("ButtonOptions holds " + opts.length + " buttons");
        var boxes = await B.waitFor(function () {
            var all = fields.querySelectorAll('[data-pf="14681"]');
            return all.length === opts.length && shown(all[0]) && all;
        }, 4000, "a box for each of the " + opts.length + " ButtonOptions (14681)");
        opts = opts.slice(0, 2);
        opts.forEach(function (o, i) {
            if (boxes[i].textContent !== o.Label) throw new Error("box " + i + " shows " + text(boxes[i].textContent) + ", not its option's " + text(o.Label));
        });
        function checked(i) { return boxes[i].querySelector("input").checked; }
        async function readBack(flags) {
            var f = await B.fresh();
            if (f.get(action.$id, "ButtonFlags") !== flags) throw new Error("a fresh connection reads ButtonFlags " + text(f.get(action.$id, "ButtonFlags")) + ", not " + flags);
            opts.forEach(function (o) {
                var want = (flags & o.Flag) !== 0;
                if (f.get(o.$id, "IsChecked") !== want) throw new Error("a fresh connection reads " + o.Label + "'s IsChecked " + text(f.get(o.$id, "IsChecked")) + " with ButtonFlags " + flags);
            });
        }
        var flags = 0, seen = [];
        var clicks = [[0, true], [1, true], [0, false], [1, false]];
        for (var i = 0; i < clicks.length; i++) {
            var at = clicks[i][0], on = clicks[i][1], o = opts[at], what = o.Label + "'s box (14681)";
            B.click(square(boxes[at]), what);
            flags = on ? flags | o.Flag : flags & ~o.Flag;
            seen.push(flags);
            await waitValue(action, "ButtonFlags", flags, "ButtonFlags");
            await waitValue(o, "IsChecked", on, o.Label + "'s IsChecked");
            await B.waitFor(function () { return checked(at) === on; }, 4000, what + " to show " + (on ? "a check" : "none"));
            if (i % 2) await readBack(flags);
        }
        out.records.push({
            line: 14681, check: "ButtonFlags 0 to " + seen.join(", then ") + " as " + opts[0].Label + "'s box and " + opts[1].Label
                + "'s were checked, then cleared, read on a fresh connection with both checked and with both clear, each option's IsChecked with it, and the boxes show it"
        });
        var reset = pf(fields, 14671);
        if (!shown(reset)) throw new Error("the grid's reset (14671) does not show");
        if (list(M.byId(action.$id).$commands).indexOf("ResetButtonSelectionCommand") < 0) {
            var refused = false;
            try { B.reachable(reset, "the grid's reset (14671)", { noScroll: true }); } catch (e) { refused = /disabled/.test(String(e && e.message)); }
            if (!refused) throw new Error("the grid's reset (14671) is not disabled, and the box does not offer ResetButtonSelectionCommand");
            out.skipped.push({ line: 14671, why: "the box does not offer ResetButtonSelectionCommand, so the reset stays disabled" });
            return;
        }
        B.click(square(boxes[0]), opts[0].Label + "'s box (14681)");
        await waitValue(action, "ButtonFlags", opts[0].Flag, "ButtonFlags");
        await B.waitFor(function () { return checked(0); }, 4000, opts[0].Label + "'s box to show a check");
        B.click(reset, "the grid's reset (14671)");
        await waitValue(action, "ButtonFlags", 0, "ButtonFlags");
        await waitValue(opts[0], "IsChecked", false, opts[0].Label + "'s IsChecked");
        await B.waitFor(function () { return !checked(0); }, 4000, opts[0].Label + "'s box to show no check after the reset");
        await readBack(0);
        out.records.push({ line: 14671, check: "ButtonFlags " + opts[0].Flag + " back to 0, read on a fresh connection with " + opts[0].Label + "'s IsChecked false, and its box shows it" });
    }

    // The key combo (PadPage.xaml 14692-14714): "{A}" typed a letter at a
    // time, then the combo's reset (14696). Spacebar picked twice, which
    // the setter adds to the combo each time, putting the picker back at
    // None so the same key can be added again (MacroItem.cs 4072-4085).
    // Then Clear (14709), which empties the combo (4097-4102). A fresh
    // connection reads each value.
    async function keyCombo() {
        var what = "the key combo (14694)";
        var box = await B.waitFor(function () { var n = pf(fields, 14694); return shown(n) && n; }, 4000, what);
        async function combo(want, after) {
            await waitValue(action, "KeyString", want, "KeyString");
            await B.waitFor(function () { return box.value === want; }, 4000, what + " to show " + text(want) + after);
            var f = await B.fresh();
            if (f.get(action.$id, "KeyString") !== want) throw new Error("a fresh connection reads KeyString " + text(f.get(action.$id, "KeyString")) + after + ", not " + text(want));
            return f;
        }
        await B.typeLive(box, "{A}", what);
        await combo("{A}", "");
        B.click(pf(fields, 14696), "the key combo's reset (14696)");
        await combo("", " after its reset");
        var keys = await B.waitFor(function () { var n = pf(fields, 14703); return shown(n && n.boxCombo && n.boxCombo.box) && n; }, 4000, "the key picker (14703)");
        var choices = list(M.byId(action.$id).VirtualKeyChoices);
        var space = choices.filter(function (k) { return k && k.Key === "Space"; })[0];
        var none = choices.filter(function (k) { return k && k.Key === "None"; })[0];
        if (!space || !none) throw new Error("VirtualKeyChoices lists no Space or no None");
        var want = "", wants = [];
        for (var n = 0; n < 2; n++) {
            await B.comboPick(keys, function (o) { return o.textContent === space.DisplayName; }, "the key picker (14703)");
            want += "{Space}";
            wants.push(text(want));
            var f = await combo(want, " after " + space.DisplayName + " was picked");
            if (f.get(action.$id, "SelectedKeyToAdd") !== "None") throw new Error("a fresh connection reads SelectedKeyToAdd " + text(f.get(action.$id, "SelectedKeyToAdd")) + " after a pick");
            await waitValue(action, "SelectedKeyToAdd", "None", "SelectedKeyToAdd");
            await B.waitFor(function () { return B.comboShows(keys) === none.DisplayName; }, 4000, "the key picker to show " + text(none.DisplayName) + " again");
        }
        B.click(pf(fields, 14709), "Clear (14709)");
        await combo("", " after Clear");
        out.records.push({ line: 14694, check: "KeyString \"\" to \"{A}\", typed a letter at a time, read on a fresh connection, and the box shows it" });
        out.records.push({ line: 14696, check: "KeyString \"{A}\" back to \"\", read on a fresh connection, and the box shows it" });
        out.records.push({
            line: 14703, check: "KeyString \"\" to " + wants.join(", then ") + " as " + space.DisplayName + " was picked twice, each read on a fresh connection with SelectedKeyToAdd back at \"None\", and the picker shows "
                + none.DisplayName + " again"
        });
        out.records.push({ line: 14709, check: "KeyString " + text(want) + " back to \"\", read on a fresh connection, and the box shows it" });
    }

    // The Device and Axis rows of a step that reads a device's axis: the
    // pressure turbo rows' (PadPage.xaml 14624-14658) and Mouse Move's
    // (15952-15987), at the lines L names. PadForge's page lists their
    // items in two handlers the markup runs on each picker's Loaded and
    // DropDownOpened (PadPage.xaml.cs 6472-6551 at bb59658c8). The page asks the box to
    // run them for the step on the pad's page as the part is made and as a
    // list opens (pages/pad-macro-actions.js, sourceRows), and the box
    // keeps the lists in the step's SourcePickers (model/SourcePickers.cs).
    // made holds the page's calls heard from before the type's switch to
    // the end of its rows, when no list of these has opened: both calls
    // must be there, on the pad with the step, the part's Loaded. Then the
    // first device is picked, the list opening as a person opens it while
    // the page's calls are heard, then the first axis the box lists for
    // that device, each read on a fresh connection. The axis's reset and
    // the device's put them back, the second emptying the axis list, as
    // the box runs the axis handler again when the device changes
    // (PadPage.xaml.cs 6644-6658) and with no device sets no list
    // (6526-6530). Both are picked again, and Clear empties both
    // (MacroItem.cs 6171-6186). Record starts a recording of the device's
    // axes, and no recording has run on a box yet, so it is checked as
    // drawn and not clicked. A slot with no device, as the run makes one,
    // maps no device, so the box lists none (PadPage.xaml.cs 6500-6508):
    // both pickers must then list nothing, and the picks are passed over.
    var SOURCE_CALLS = ["DeviceAxisPicker_DropDownOpened", "DeviceAxisIndexPicker_DropDownOpened"];
    function onStep(g, c) { return g.command === c && g.id === pad.$id && g.arg && g.arg.$ref === action.$id; }
    async function sourcePickers(L, made) {
        var pickers = M.byId(action.$id).SourcePickers;
        if (!pickers || pickers.$id === undefined) throw new Error("the box sent no SourcePickers");
        var devWhat = "the Device picker (" + L.device + ")", axisWhat = "the Axis picker (" + L.axis + ")";
        function combo(line, what) {
            return B.waitFor(function () { var n = pf(fields, line); return n && n.boxCombo && shown(n.boxCombo.box) && n; }, 4000, what);
        }
        var dev = await combo(L.device, devWhat), axis = await combo(L.axis, axisWhat);
        function held(member) { return list(M.byId(pickers.$id)[member]); }
        function words(select) { return Array.prototype.map.call(select.options, function (o) { return o.textContent; }); }
        async function listed(select, member, name, what, of) {
            var items = await B.waitFor(function () { var x = held(member); return x.length && x; }, 8000, "the box to list " + of);
            var want = items.map(function (x) { return x[name]; });
            await B.waitFor(function () { return text(words(select)) === text(want); }, 4000, what + " to list " + text(want));
            return items;
        }
        async function value(prop, want, select, shows, after) {
            await waitValue(action, prop, want, prop);
            await B.waitFor(function () { return B.comboShows(select) === shows; }, 4000,
                (select === dev ? devWhat : axisWhat) + " to show " + text(shows) + after);
        }
        async function readBoth(guid, index, after) {
            var f = await B.fresh();
            if (f.get(action.$id, "SourceDeviceGuid") !== guid) throw new Error("a fresh connection reads SourceDeviceGuid " + text(f.get(action.$id, "SourceDeviceGuid")) + after + ", not " + text(guid));
            if (f.get(action.$id, "SourceDeviceAxisIndex") !== index) throw new Error("a fresh connection reads SourceDeviceAxisIndex " + text(f.get(action.$id, "SourceDeviceAxisIndex")) + after + ", not " + index);
        }
        async function pickBoth() {
            var heard = B.asks(SOURCE_CALLS), d = devs[0], axs, x;
            try {
                await B.comboPick(dev, function (o) { return o.index === 0; }, devWhat);
                await value("SourceDeviceGuid", d.InstanceGuid, dev, d.Name, "");
                axs = await listed(axis, "Axes", "DisplayName", axisWhat, d.Name + "'s axes for " + axisWhat);
                x = axs[0];
                await B.comboPick(axis, function (o) { return o.index === 0; }, axisWhat);
                await value("SourceDeviceAxisIndex", x.InputIndex, axis, x.DisplayName, "");
            } finally {
                heard.stop();
            }
            SOURCE_CALLS.forEach(function (c) {
                if (!heard.got.some(function (g) { return onStep(g, c); })) throw new Error("opening the list sent no " + c + " on the pad for the step");
            });
            out.notes.push("opening the Device and Axis lists sent " + SOURCE_CALLS.join(" and ") + " on the pad with the step, heard on the page's own model");
            await readBoth(d.InstanceGuid, x.InputIndex, "");
            B.click(pf(fields, L.axisReset), "the Axis reset (" + L.axisReset + ")");
            await value("SourceDeviceAxisIndex", -1, axis, "", " after its reset");
            await readBoth(d.InstanceGuid, -1, " after the Axis reset");
            B.click(pf(fields, L.deviceReset), "the Device reset (" + L.deviceReset + ")");
            await value("SourceDeviceGuid", EMPTY, dev, "", " after its reset");
            await B.waitFor(function () { return !held("Axes").length && !axis.options.length; }, 8000, axisWhat + " to list no axis with no device picked");
            await readBoth(EMPTY, -1, " after the Device reset");
            await B.comboPick(dev, function (o) { return o.index === 0; }, devWhat);
            await value("SourceDeviceGuid", d.InstanceGuid, dev, d.Name, " the second time");
            await listed(axis, "Axes", "DisplayName", axisWhat, d.Name + "'s axes again for " + axisWhat);
            await B.comboPick(axis, function (o) { return o.index === 0; }, axisWhat);
            await value("SourceDeviceAxisIndex", x.InputIndex, axis, x.DisplayName, " the second time");
            B.click(pf(fields, L.clear), "Clear (" + L.clear + ")");
            await value("SourceDeviceGuid", EMPTY, dev, "", " after Clear");
            await value("SourceDeviceAxisIndex", -1, axis, "", " after Clear");
            await readBoth(EMPTY, -1, " after Clear");
            out.records.push({
                line: L.device, check: "SourceDeviceGuid " + text(EMPTY) + " to the InstanceGuid of " + d.Name + ", picked from the " + devs.length
                    + " device(s) the box listed for slot " + slot + " when the part was made, read on a fresh connection, and the picker shows it"
            });
            out.records.push({
                line: L.axis, check: "SourceDeviceAxisIndex -1 to " + x.InputIndex + " (" + x.DisplayName + "), picked from the " + axs.length
                    + " axes the box listed once the device was picked, read on a fresh connection, and the picker shows it"
            });
            out.records.push({ line: L.axisReset, check: "SourceDeviceAxisIndex " + x.InputIndex + " back to -1, read on a fresh connection, and the picker shows none" });
            out.records.push({ line: L.deviceReset, check: "SourceDeviceGuid back to " + text(EMPTY) + ", read on a fresh connection, the picker shows none, and the box emptied the axis list" });
            out.records.push({ line: L.clear, check: "SourceDeviceGuid and SourceDeviceAxisIndex back to " + text(EMPTY) + " and -1 together, read on a fresh connection, and both pickers show none" });
        }
        var a = M.byId(action.$id);
        if (a.SourceDeviceGuid !== EMPTY || a.SourceDeviceAxisIndex !== -1)
            throw new Error("the step starts with SourceDeviceGuid " + text(a.SourceDeviceGuid) + " and SourceDeviceAxisIndex " + text(a.SourceDeviceAxisIndex));
        SOURCE_CALLS.forEach(function (c) {
            if (!made.some(function (g) { return onStep(g, c); })) throw new Error("the page sent no " + c + " on the pad for the step as the part was made");
        });
        var devs;
        try {
            devs = await listed(dev, "Devices", "Name", devWhat, "the devices of slot " + slot + " for " + devWhat);
        } catch (e) {
            if (!madeSlot || held("Devices").length || list(M.byId(pad.$id).MappedDevices).length) throw e;
            devs = [];
        }
        if (held("Axes").length || axis.options.length) throw new Error(axisWhat + " lists axes with no device picked");
        if (!devs.length) {
            if (dev.options.length) throw new Error(devWhat + " lists " + dev.options.length + " items while the box lists no device");
            out.notes.push("as the part was made, the page sent " + SOURCE_CALLS.join(" and ") + " on the pad with the step, heard on its own model. The slot the run made "
                + "maps no device, so the box listed none, and " + devWhat + " and " + axisWhat + " list nothing");
            [L.device, L.axis, L.axisReset, L.deviceReset, L.clear].forEach(function (line) {
                out.skipped.push({ line: line, why: "the slot the run made maps no device, so the box lists none to pick (PadPage.xaml.cs 6500-6508)" });
            });
        } else {
            out.notes.push("as the part was made, the page sent " + SOURCE_CALLS.join(" and ") + " on the pad with the step, heard on its own model, and "
                + devWhat + " listed the " + devs.length + " device(s) the box found for slot " + slot + " ("
                + devs.map(function (d) { return d.Name; }).join(", ") + ") before any list opened");
        }
        if (devs.length) await pickBoth();
        var rec = pf(fields, L.record), tip = M.byId(action.$id).SourceRecordTooltip, recWhat = "Record (" + L.record + ")";
        if (!shown(rec)) throw new Error(recWhat + " does not show");
        if (rec.textContent !== "Record") throw new Error(recWhat + " reads " + text(rec.textContent));
        if (rec.getAttribute("aria-label") !== tip || rec.title !== tip) throw new Error(recWhat + " is not named " + text(tip));
        var offers = list(M.byId(action.$id).$commands).indexOf("RecordSourceCommand") >= 0;
        if (rec.disabled === offers) throw new Error(recWhat + " is " + (rec.disabled ? "disabled" : "enabled") + " while the box " + (offers ? "offers" : "does not offer") + " RecordSourceCommand");
        out.skipped.push({
            line: L.record, why: "drawn and not clicked: Record starts a recording of the device's axes (MacroItem.cs 6160-6165), and no recording has run on a box yet. It reads Record, is named "
                + text(tip) + ", and is " + (offers ? "enabled, as the box offers RecordSourceCommand" : "disabled, as the box does not offer RecordSourceCommand")
        });
    }

    // Mouse Move's Sensitivity Slider (15991-15994), once the rows are
    // written, moved as the browser reports a move: to 37.25, then back to
    // the 100 its box (15995) left, so the reset (15996) is clicked from the
    // value the rows left. Each value is read on a fresh connection, with
    // the box showing it with two decimals at most (pages/pad-kit.js, upTo2).
    // 37.25 is exact as a float, MouseSensitivity's type (MacroItem.cs 6525 at bb59658c8).
    async function sensitivitySlider() {
        var what = "the Sensitivity slider (15991)", slider = pf(fields, 15991), box = pf(fields, 15995);
        var from = M.byId(action.$id).MouseSensitivity;
        if (from !== 100) throw new Error("MouseSensitivity reads " + text(from) + " before the slider moves, not the 100 its box left");
        var moves = [[37.25, "37.25"], [100, "100"]];
        for (var i = 0; i < moves.length; i++) {
            var v = moves[i][0], shows = moves[i][1];
            await B.slide(slider, v, what);
            await waitValue(action, "MouseSensitivity", v, "MouseSensitivity");
            await B.waitFor(function () { return box.value === shows && +slider.value === v; }, 4000, what + " and its box to show " + v);
            var f = await B.fresh();
            if (f.get(action.$id, "MouseSensitivity") !== v) throw new Error("a fresh connection reads MouseSensitivity " + text(f.get(action.$id, "MouseSensitivity")) + ", not " + v);
        }
        out.records.push({ line: 15991, check: "MouseSensitivity 100 to 37.25 and back to 100, each read on a fresh connection, and the box beside it shows 37.25, then 100" });
    }

    // A color picker's steps (controls/controls.js, kinds.ColorPickerControl).
    // c.line is its line, c.members the three bytes it writes, c.swatch
    // whether the swatch beside it shows them, c.from the color it opens on
    // with the saturation, value and hue it then holds, and c.opened what
    // opened it. A drag on the square from 40, 160 to 150, 50 sets
    // saturation and value to 0.75 at the hue the picker holds, giving the
    // bytes c.drag, and a press on the strip at 100 sets the hue to 180,
    // giving c.strip (ColorPickerControl.xaml.cs 130-138, 169-176 and
    // 244-265). Each is read on a fresh connection, with the marks where
    // the pointer put them: the ring 7 before and over its point, the bar
    // 1.5 over its own, each rounded as the layout rounds it. It returns
    // holds, which checks the bytes, the marks it is given (the ring's,
    // then the bar's) and the swatch after a later step.
    var LIGHTBAR = ["LightbarR", "LightbarG", "LightbarB"], KEY_REST = ["KeyRestR", "KeyRestG", "KeyRestB"];
    // White as a new step's LightbarR, LightbarG and LightbarB hold it, 255
    // each (MacroItem.cs 4335-4366): the picker opens on it with its hue
    // bar at 300, since Red binds before Blue's default of 255
    // (ColorPickerControl.xaml.cs 31-42 and 89-97). Black as KeyRestR,
    // KeyRestG and KeyRestB hold it (MacroItem.cs 4816-4821): only Blue
    // changes, and a color with no saturation leaves the hue at its start
    // of 0 (ColorPickerControl.xaml.cs 64 and 198-207).
    var WHITE = { rgb: [255, 255, 255], sat: 0, val: 1, hue: 300 }, BLACK = { rgb: [0, 0, 0], sat: 0, val: 0, hue: 0 };
    function snapped(v) {
        var d = window.devicePixelRatio || 1, x = v * d, f = Math.floor(x);
        return (Math.abs(x - f - 0.5) < 1e-6 ? (f % 2 === 0 ? f : f + 1) : Math.round(x)) / d;
    }
    function marksAt(sat, val, hue) { return [snapped(sat * 200 - 7), snapped((1 - val) * 200 - 7), snapped(hue / 360 * 200 - 1.5)]; }
    async function colorSteps(c) {
        var what = "the color picker (" + c.line + ")";
        var picker = await B.waitFor(function () { var p = pf(fields, c.line); return p && p.boxColor && shown(p) && p; }, 4000, what);
        var sv = picker.querySelector(".ui-color-sv"), strip = picker.querySelector(".ui-color-strip");
        var ring = picker.querySelector(".ui-color-ring"), bar = picker.querySelector(".ui-color-bar");
        var swatch = c.swatch ? picker.parentNode.querySelector(".macro-actions-swatch") : null;
        if (!sv || !strip || !ring || !bar || (c.swatch && !swatch)) throw new Error(what + " or its swatch is missing a part");
        // A color held elsewhere than on the step names how its bytes read
        // on the page (page) and on a fresh connection (fresh).
        function bytes() { return c.page ? c.page() : c.members.map(function (m) { return M.byId(action.$id)[m]; }); }
        function marks() { return [parseFloat(ring.style.left), parseFloat(ring.style.top), parseFloat(bar.style.top)]; }
        async function holds(rgb, mk, how) {
            await B.waitFor(function () { return text(bytes()) === text(rgb); }, 8000, "the bytes to read " + text(rgb) + " on the page after " + how);
            await B.waitFor(function () { return text(marks().slice(0, mk.length)) === text(mk); }, 4000,
                "the marks to stand at " + text(mk) + " after " + how + ", not " + text(marks()));
            if (swatch) {
                var paint = "rgb(" + rgb.join(", ") + ")";
                await B.waitFor(function () { return getComputedStyle(swatch).backgroundColor === paint; }, 4000, "the swatch to show " + paint + " after " + how);
            }
            var f = await B.fresh(), got = c.fresh ? c.fresh(f) : c.members.map(function (m) { return f.get(action.$id, m); });
            if (text(got) !== text(rgb)) throw new Error("a fresh connection reads " + text(got) + " after " + how + ", not " + text(rgb));
        }
        await holds(c.from.rgb, marksAt(c.from.sat, c.from.val, c.from.hue), c.opened);
        await B.drag(sv, [[40, 160], [90, 110], [150, 50]], what + "'s square");
        await holds(c.drag, marksAt(0.75, 0.75, c.from.hue), "a drag on the square to 150, 50");
        await B.drag(strip, [[12, 100]], what + "'s hue strip");
        await holds(c.strip, marksAt(0.75, 0.75, 180), "a press on the hue strip at 100");
        return holds;
    }

    // Set Chroma Color's picker (14732), opening on white (colorSteps), with
    // the swatch (14736) in the color. The color has no reset, so it goes
    // back to white through the page's model, as a value from elsewhere:
    // the marks follow it byte by byte, and the bar comes to rest at 60,
    // the hue of 255, 255, 191.
    async function chromaColor() {
        var holds = await colorSteps({
            line: 14732, members: LIGHTBAR, swatch: true, from: WHITE, opened: "the switch to Set Chroma Color",
            drag: [191, 48, 191], strip: [48, 191, 191]
        });
        var hint = pf(fields, 14732).parentNode.querySelector(".macro-actions-note");
        if (!shown(hint) || hint.textContent.indexOf("Razer") < 0) throw new Error("Set Chroma Color's hint does not show");
        out.notes.push("SetChromaColor: the picker opened on white with its hue bar at 300, as PadForge's does, and its hint shows");
        LIGHTBAR.forEach(function (m) { M.set(action, m, 255); });
        await holds([255, 255, 255], marksAt(0, 1, 60), "white set through the page's model");
        out.records.push({
            line: 14732, check: "LightbarR, LightbarG and LightbarB 255, 255, 255 to 191, 48, 191 by a drag on the square, then to 48, 191, 191 by a press on the hue strip,"
                + " each read on a fresh connection, the marks where the pointer put them and the swatch (14736) in the color"
        });
        out.notes.push("SetChromaColor: white set through the page's model moved the marks byte by byte, and the hue bar came to rest at 60");
    }

    // A value read on a fresh connection.
    async function readsBack(id, prop, want, after) {
        var f = await B.fresh(), got = f.get(id, prop);
        if (got !== want) throw new Error("a fresh connection reads " + prop + " " + text(got) + after + ", not " + text(want));
        return f;
    }
    // A Slider and its box over one int, a Lightbar Color or Rumble row
    // (wideRow) or the Guide LED step's brightness
    // (pages/pad-macro-actions.js): the Slider (line) moved to a place that
    // reaches the int as want, then the box (row.pf) typed, then the reset,
    // each read on a fresh connection with the box and the Slider showing
    // it.
    async function sliderRow(line, row, to, want) {
        var what = row.prop + "'s slider (" + line + ")";
        var slider = await B.waitFor(function () { var n = pf(fields, line); return shown(n) && n; }, 4000, what);
        var box = pf(fields, row.pf);
        await B.slide(slider, to, what);
        await waitValue(action, row.prop, want, row.prop);
        await B.waitFor(function () { return box.value === String(want); }, 4000, "the box (" + row.pf + ") to show " + want + " after " + what + " moved to " + to);
        await readsBack(action.$id, row.prop, want, " after " + what + " moved to " + to);
        await drive(row);
        await B.waitFor(function () { return slider.value === String(row.value); }, 4000, what + " to stand at " + row.value);
        await readsBack(action.$id, row.prop, row.value, " after " + text(row.typed) + " was typed");
        await reset(row);
        await B.waitFor(function () { return slider.value === String(row.def); }, 4000, what + " to stand at " + row.def + " after the reset");
        await readsBack(action.$id, row.prop, row.def, " after its reset");
        out.records.push({ line: line, check: row.prop + " " + row.def + " to " + want + " as the slider moved to " + to + ", read on a fresh connection, and the box beside it shows " + want });
        out.records.push({ line: row.pf, check: row.prop + " " + want + " to " + row.value + " typed as " + text(row.typed) + ", read on a fresh connection, and the box shows it with the slider at it" });
        out.records.push({ line: row.reset, check: row.prop + " " + row.value + " back to " + row.def + ", read on a fresh connection, and the box and the slider show it" });
    }
    function rowOf(line) { var n = seen(fields, line); return n && n.closest(".row-option-line"); }
    // The kit must refuse a click on a reset the page hides.
    function refuses(line, when) {
        var barred = false;
        try { B.reachable(pf(fields, line), "the hidden reset (" + line + ")", { noScroll: true }); } catch (e) { barred = true; }
        if (!barred) throw new Error("the kit would click the hidden reset (" + line + ") " + when);
    }

    // The targets the key color steps start from, set through the page's
    // model as a saved setting would bring them (pages/pad-macro-actions.js):
    // F13, the key with HID usage 0x68, which the picker's generic map has no
    // light for and keeps aside, since both full-size layouts it draws from
    // stop at F12 (KeyboardFamilies.g.cs, FullsizeAnsi and FullsizeIso), and
    // the Edge light, which it picks
    // (KeyTargetPickerViewModel.cs 179-199, 226-236 and 255-275).
    // KeyColorTargets keeps them as written, since its setter writes back
    // what it reads (MacroItem.cs 4698-4710, MacroKeyColors.cs 29-65).
    var KEYS_SET = "k68,gedge";
    // What the group buttons pick (pages/pad-macro-actions.js,
    // pickButtons): their lists in order (KeyColorsCardViewModel.cs 66-72)
    // with the keys the map lacks left out, F13 to F24 and the number
    // pad's 0x67, 0x85 and 0x86, and All Keys every key of the map in its
    // order (KeyTargetPickerViewModel.cs 78-84 and 263-274). The box
    // answers the US layout (winshim.c, GetKeyboardLayout), so the map is
    // FullsizeAnsi's (257-258), whose 104 keys are below in its order,
    // each one first by its place (KeyboardFamilies.g.cs).
    var ROW_KEYS = "k1E,k1F,k20,k21,k22,k23,k24,k25,k26,k27";
    var F_KEYS = "k3A,k3B,k3C,k3D,k3E,k3F,k40,k41,k42,k43,k44,k45";
    var PAD_KEYS = "k53,k54,k55,k56,k57,k58,k59,k5A,k5B,k5C,k5D,k5E,k5F,k60,k61,k62,k63";
    var ARROW_KEYS = "k4F,k50,k51,k52";
    var WASD_KEYS = "k1A,k04,k16,k07";
    var ALL_KEYS =
        "k29,k3A,k3B,k3C,k3D,k3E,k3F,k40,k41,k42,k43,k44,k45,k46,k47," +
        "k48,k35,k1E,k1F,k20,k21,k22,k23,k24,k25,k26,k27,k2D,k2E,k2A," +
        "k49,k4A,k4B,k53,k54,k55,k56,k2B,k14,k1A,k08,k15,k17,k1C,k18," +
        "k0C,k12,k13,k2F,k30,k31,k4C,k4D,k4E,k5F,k60,k61,k57,k39,k04," +
        "k16,k07,k09,k0A,k0B,k0D,k0E,k0F,k33,k34,k28,k5C,k5D,k5E,kE1," +
        "k1D,k1B,k06,k19,k05,k11,k10,k36,k37,k38,kE5,k52,k59,k5A,k5B," +
        "k58,kE0,kE3,kE2,k2C,kE6,kE7,k65,kE4,k50,k51,k4F,k62,k63";
    // Each button of a list pressed in turn, its targets read back.
    async function groups(picker, list, sw, caution) {
        for (var i = 0; i < list.length; i++) {
            var g = list[i], what = g.name + " (" + g.line + ")";
            if (g.from !== undefined) {
                M.set(action, "KeyColorTargets", g.from);
                await keyTargets(picker, g.from, false, " with " + text(g.from) + " set before " + what, sw, caution);
            }
            B.click(pf(fields, g.line), what);
            await keyTargets(picker, g.want, false, " after " + what, sw, caution);
            out.records.push({ line: g.line, check: "KeyColorTargets to " + g.said + " after " + g.name + ", read on a fresh connection with AllLights false" });
        }
    }
    // KeyColorTargets and the picker's AllLights on the page and on a fresh
    // connection. Where the part has Every Light (sw), its check follows
    // AllLights, and the warning (caution) shows while the action names no
    // light (HasNoKeyColorTargets, MacroItem.cs 4732-4737).
    async function keyTargets(picker, want, all, after, sw, caution) {
        await waitValue(action, "KeyColorTargets", want, "KeyColorTargets");
        await waitValue(picker, "AllLights", all, "the picker's AllLights");
        if (sw) {
            await B.waitFor(function () { return sw.querySelector("input").checked === all && shown(caution) === (want === ""); }, 4000,
                "Every Light to show " + (all ? "a check" : "none") + " and the warning to " + (want === "" ? "show" : "hide") + after);
        }
        var f = await readsBack(action.$id, "KeyColorTargets", want, after);
        if (f.get(picker.$id, "AllLights") !== all) throw new Error("a fresh connection reads AllLights " + text(f.get(picker.$id, "AllLights")) + after + ", not " + all);
    }
    function keyPart(line, hintStart, name) {
        var n = pf(fields, line), part = n && n.closest(".macro-actions-key-colors");
        var hint = part && part.querySelector(":scope > .macro-actions-note");
        if (!shown(hint) || hint.textContent.indexOf(hintStart) !== 0) throw new Error(name + "'s hint does not show");
        var picker = M.byId(action.$id).KeyTargetPicker;
        if (!picker || typeof picker !== "object" || picker.$id === undefined) throw new Error("the box sent no KeyTargetPicker");
        return { part: part, picker: picker };
    }

    // The key picture of a key color step (14765 and 14873), drawn from
    // the step's KeyLights.Picture (pages/key-lights.js), the line under it
    // (14767 and 14875) and Select by Pressing Keys (14785 and 14887). The
    // box answers the US layout, so the picture is FullsizeAnsi's, whose A,
    // S and D are 0x04, 0x16 and 0x07. Its 104 keys hold one backslash key,
    // 0x31, where the ISO board's 105 hold two, 0x32 and 0x64
    // (KeyboardFamilies.g.cs). With the real mouse, a click on A
    // picks it, numbered 1 in the step's color, and a second click drops it
    // (ClickBorder.cs 89-94, KeyLightsView.cs 455-459 and 472-523). With
    // full, a drag from A to D then adds the three keys the band meets, in
    // the picture's order (679-692), the right arrow moves the focus from A
    // to S, and Enter on S picks it and drops it (ClickBorder.cs 96-106).
    // The switch, pressed with the real mouse, turns PickByPressing on,
    // shows the line, and the focus goes into the picture, framed in ember
    // (KeyLightsView.cs 219-227 and 236-242). There S picks S and S again
    // drops it. With full, a repeat picks nothing, Print Screen picks on its
    // release alone (747-758), a Left Ctrl at the time of a Right Alt is
    // AltGr's and picks nothing (738-745), and a Left Ctrl held picks the
    // Left Ctrl, which Tab with it takes back as the focus moves to the
    // control after the picture (714-723). So does Enter with it, the way
    // out a browser leaves to the page, which the line and the switch's
    // tooltip name. Pressed again, the switch turns
    // picking off and the line hides. The keys are raised by the script,
    // with the codes a key message's scan key comes from (data/scan-keys.js).
    // The page has the focus for the run's focus events (B.focusPage). Each
    // value is read on a fresh connection.
    async function keyPicture(k, at, sw, caution) {
        var picker = k.picker, name = "the key picture (" + at.picture + ")", focused = false, says = null;
        try {
            await B.focusPage(true);
            focused = true;
            var pic = await B.waitFor(function () { var n = pf(fields, at.picture); return shown(n) && n; }, 4000, name);
            var holder = M.byId(action.$id).KeyLights;
            var view = holder && typeof holder === "object" && holder.Picture && typeof holder.Picture === "object" ? holder.Picture : null;
            if (!view) throw new Error("the box sent no KeyLights.Picture for the step");
            var lights = list(view.Lights);
            var els = await B.waitFor(function () {
                var n = pic.querySelectorAll(".key-light");
                return lights.length > 0 && n.length === lights.length && n;
            }, 4000, name + " to draw as many lights as the box sent");
            var chips = lights.filter(function (l) { return l && l.Chip === true; }).length;
            out.notes.push(name + ": " + lights.length + " lights, " + (lights.length - chips) + " placed and " + chips + " chips");
            if (lights.length - chips !== 104) throw new Error(name + " places " + (lights.length - chips) + " keys, not FullsizeAnsi's 104");
            var slashes = lights.filter(function (l) { return l && l.Chip !== true && l.Legend === "\\"; }).length;
            if (slashes !== 1) throw new Error(name + " holds " + slashes + " keys with the legend \\, not 1");
            function key(legend) {
                for (var i = 0; i < lights.length; i++) {
                    if (lights[i] && lights[i].Chip !== true && lights[i].Legend === legend) return { index: lights[i].Index, el: els[i] };
                }
                throw new Error(name + " has no placed key with the legend " + text(legend));
            }
            var A = key("A"), S = key("S"), D = key("D");
            function center(el) {
                var r = el.getBoundingClientRect();
                return [r.left + r.width / 2, r.top + r.height / 2];
            }
            async function mouseClick(el, what) {
                B.reachable(el, what);
                var c = center(el);
                await B.mouse("mouseMoved", c[0], c[1], 0);
                await B.mouse("mousePressed", c[0], c[1], 1);
                await B.mouse("mouseReleased", c[0], c[1], 0);
            }
            function picked(el) { return el.classList.contains("selected") && el.getAttribute("aria-pressed") === "true"; }
            async function targets(want, after) { await keyTargets(picker, want, false, after, sw, caution); }

            B.step(name);
            await mouseClick(A.el, "the A key of " + name);
            await targets("k04", " after a click on A");
            await B.waitFor(function () {
                var order = A.el.querySelector(".key-light-order");
                return picked(A.el) && A.el.classList.contains("own") && order && !order.hidden && order.textContent === "1";
            }, 4000, "A to show picked, numbered 1, in the step's color");
            await mouseClick(A.el, "the A key of " + name);
            await targets("", " after a second click on A");
            await B.waitFor(function () { return !picked(A.el); }, 4000, "A to show no pick");
            var did = "a click on A with the mouse picked \"k04\", numbered 1 in the step's color, and a second dropped it";
            if (at.full) {
                B.reachable(D.el, "the D key of " + name);
                var a = center(A.el), d = center(D.el);
                await B.mouseDrag([a, [a[0] + 12, a[1]], [(a[0] + d[0]) / 2, a[1]], d]);
                await targets("k04,k16,k07", " after a drag from A to D");
                B.click(pf(fields, at.reset), "the Keys reset (" + at.reset + ")");
                await targets("", " after the Keys reset");
                if (!(await B.press(A.el, "ArrowRight", "the A key"))) throw new Error("the right arrow on A went to the browser");
                if (document.activeElement !== S.el) throw new Error("the right arrow on A moved the focus to " + (S.el.contains(document.activeElement) ? "inside S" : "another place, not S"));
                await B.press(S.el, "Enter", "the S key");
                await targets("k16", " after Enter on S");
                await B.press(S.el, "Enter", "the S key");
                await targets("", " after Enter on S again");
                did += ", a drag from A to D picked \"k04,k16,k07\", the right arrow moved the focus from A to S, and Enter on S picked \"k16\" and dropped it";
            }
            out.records.push({ line: at.picture, check: did + ", each read on a fresh connection, with " + lights.length + " lights drawn" });

            B.step("Select by Pressing Keys (" + at.toggle + ")");
            var toggle = pf(fields, at.toggle), hint = pf(fields, at.hint);
            var frame = pic.querySelector(".key-lights-frame");
            if (!toggle || toggle.getAttribute("aria-pressed") !== "false") throw new Error("Select by Pressing Keys is missing or on as the step starts");
            if (shown(hint)) throw new Error("the line on picking by pressing keys shows while picking is off");
            if (at.full) says = B.asks(["Focused"]);
            await mouseClick(toggle, "Select by Pressing Keys (" + at.toggle + ")");
            await waitValue(picker, "PickByPressing", true, "the picker's PickByPressing");
            await B.waitFor(function () {
                return toggle.getAttribute("aria-pressed") === "true" && shown(hint) && pic.contains(document.activeElement)
                    && frame.classList.contains("picking");
            }, 4000, "the switch to show on, the line to show and the focus to go into the picture, framed");
            await readsBack(picker.$id, "PickByPressing", true, " after the switch was pressed");
            if (!/\. Ctrl\+Enter moves on\.$/.test(hint.textContent) || !/\. Ctrl\+Enter leaves the picture\.$/.test(toggle.title))
                throw new Error("the line or the switch's tooltip names another way out of the picture");
            // A keyboard at the box picks too, for five seconds after the page
            // last said that the picture has the focus (model/KeyLights.cs,
            // Focused). The page says so every two seconds.
            if (at.full) {
                var first = says.got.length;
                if (!first) throw new Error("the page did not tell the box that the picture has the focus");
                await B.waitFor(function () { return says.got.length > first; }, 3000, "the page to say again that the picture has the focus");
            }
            function raise(type, code, keyCode, o) {
                var e = new KeyboardEvent(type, Object.assign({ code: code, key: code, keyCode: keyCode, bubbles: true, cancelable: true, composed: true }, o || {}));
                if (e.keyCode !== keyCode) throw new Error("the browser's KeyboardEvent carries no key code");
                document.activeElement.dispatchEvent(e);
                return e.defaultPrevented;
            }
            function tap(code, keyCode) {
                var took = raise("keydown", code, keyCode);
                raise("keyup", code, keyCode);
                if (!took) throw new Error("the picture let " + code + " go to the browser");
            }
            tap("KeyS", 83);
            await targets("k16", " after S was pressed");
            tap("KeyS", 83);
            await targets("", " after S was pressed again");
            var keys = "S picked \"k16\" and S again dropped it";
            if (at.full) {
                raise("keydown", "KeyD", 68);
                raise("keydown", "KeyD", 68, { repeat: true });
                raise("keyup", "KeyD", 68);
                await targets("k07", " after D was pressed with a repeat");
                tap("KeyD", 68);
                await targets("", " after D was pressed again");
                raise("keydown", "PrintScreen", 44);
                await B.sleep(400);
                if (M.byId(action.$id).KeyColorTargets !== "") throw new Error("Print Screen's press picked " + text(M.byId(action.$id).KeyColorTargets));
                raise("keyup", "PrintScreen", 44);
                await targets("k46", " after Print Screen's release");
                raise("keyup", "PrintScreen", 44);
                await targets("", " after Print Screen's release again");
                for (var g = 0; g < 2; g++) {
                    var ctrl = new KeyboardEvent("keydown", { code: "ControlLeft", key: "Control", keyCode: 17, ctrlKey: true, bubbles: true, cancelable: true, composed: true });
                    var alt = new KeyboardEvent("keydown", { code: "AltRight", key: "AltGraph", keyCode: 18, ctrlKey: true, altKey: true, bubbles: true, cancelable: true, composed: true });
                    if (Math.abs(alt.timeStamp - ctrl.timeStamp) >= 1) throw new Error("the run's AltGr came 1 ms or more apart");
                    document.activeElement.dispatchEvent(ctrl);
                    document.activeElement.dispatchEvent(alt);
                    raise("keyup", "AltRight", 18);
                    raise("keyup", "ControlLeft", 17);
                    await targets(g === 0 ? "kE6" : "", g === 0 ? " after AltGr" : " after AltGr again");
                }
                raise("keydown", "ControlLeft", 17, { key: "Control", ctrlKey: true });
                await targets("kE0", " with the Left Ctrl held");
                raise("keydown", "Tab", 9, { key: "Tab", ctrlKey: true });
                var next = pf(fields, at.next);
                await B.waitFor(function () { return document.activeElement === next; }, 4000, "Ctrl+Tab to move the focus to the control after the picture (" + at.next + ")");
                raise("keyup", "Tab", 9, { key: "Tab", ctrlKey: true });
                raise("keyup", "ControlLeft", 17, { key: "Control" });
                await targets("", " after Tab with the Left Ctrl held");
                await B.waitFor(function () { return !frame.classList.contains("picking"); }, 4000, "the frame to clear with the focus outside the picture");
                var told = says.got.length;
                await B.sleep(2200);
                if (says.got.length !== told) throw new Error("the page says that the picture has the focus while " + at.next + " has it");
                S.el.focus();
                await B.waitFor(function () { return frame.classList.contains("picking"); }, 4000, "the frame with the focus in the picture again");
                raise("keydown", "ControlLeft", 17, { key: "Control", ctrlKey: true });
                await targets("kE0", " with the Left Ctrl held again");
                raise("keydown", "Enter", 13, { key: "Enter", ctrlKey: true });
                await B.waitFor(function () { return document.activeElement === next; }, 4000, "Ctrl+Enter to move the focus to the control after the picture (" + at.next + ")");
                raise("keyup", "Enter", 13, { key: "Enter", ctrlKey: true });
                raise("keyup", "ControlLeft", 17, { key: "Control" });
                await targets("", " after Enter with the Left Ctrl held");
                keys += ", a repeat picked nothing, Print Screen picked \"k46\" on its release alone, AltGr picked \"kE6\" and no Left Ctrl,"
                    + " and the Left Ctrl held picked \"kE0\", which Tab with it, and Enter with it, took back as the focus moved to the control after the picture";
            }
            await mouseClick(toggle, "Select by Pressing Keys (" + at.toggle + ")");
            await waitValue(picker, "PickByPressing", false, "the picker's PickByPressing");
            await B.waitFor(function () {
                return toggle.getAttribute("aria-pressed") === "false" && !shown(hint) && !frame.classList.contains("picking");
            }, 4000, "the switch to show off, the line to hide and the frame to clear");
            await readsBack(picker.$id, "PickByPressing", false, " after the switch was pressed again");
            out.records.push({
                line: at.toggle, check: "PickByPressing false to true by a press with the mouse, read on a fresh connection, the switch shows it, the line under the"
                    + " picture (" + at.hint + ") showed, the focus went into the picture, framed in ember, " + keys + ", each read on a fresh connection,"
                    + " then back to false by a second press, which hid the line"
            });
        } finally {
            if (says) says.stop();
            if (focused) await B.focusPage(false);
        }
    }

    // Set Key Colors (PadPage.xaml 14757-14864). Every Light on writes
    // "all" alone and drops the picks, and off again writes the key kept
    // aside (KeyTargetPickerViewModel.cs 107-117 and 201-211). Clear
    // Selection drops the picks and keeps that key (84 and 151-160). The
    // Keys reset empties the targets, and the picker reads them again with
    // Every Light off (SettingResetCommands.cs 1950-1954 at bb59658c8, MacroItem.cs
    // 4698-4710). Then the six group buttons, WASD over KEYS_SET, and the
    // reset again. Then the color, with the swatch (14798) in it, opening
    // on white and going back to white through the page's model, as Set
    // Chroma Color's does (chromaColor). Style and Holds write their
    // members and put them back, and the rows after them show while
    // IsKeyColorHoldShown and IsKeyColorTimed say (MacroItem.cs 4775-4784).
    // The slider's 50 is 600000 to the power 0.5, 774.6, which goes to the
    // box as 775 (pages/pad-macro-actions.js, logScale), and the box beside
    // it takes 999999, which the setter holds to 600000 (4789-4797). One
    // Color in Other Lights shows the other lights' color (4814), which
    // opens on black, so the drag gives 191, 48, 48. The resets put back
    // Steady, For a Set Time, 3000, Keep Their Colors and black
    // (SettingResetCommands.cs 1955-1981). Each value is read on a fresh
    // connection.
    var KEY_STYLE = { prop: "KeyColorStyle", pf: 14810, kind: "combo", value: "Fade", reset: 14817, def: "Steady" };
    var KEY_HOLD = { prop: "KeyColorHold", pf: 14821, kind: "combo", value: "UntilRelease", reset: 14828, def: "Duration" };
    var KEY_REST_PICK = { prop: "KeyColorRest", pf: 14843, kind: "combo", value: "Color", reset: 14850, def: "Keep" };
    async function keyColors() {
        var sw = await B.waitFor(function () { var n = pf(fields, 14761); return shown(n) && n; }, 4000, "Every Light (14761)");
        var k = keyPart(14761, "The action lights the same keys", "Set Key Colors"), picker = k.picker;
        var caution = k.part.querySelector(".macro-actions-caution"), light = "Every Light (14761)";
        await keyTargets(picker, "", false, " as the step starts", sw, caution);
        M.set(action, "KeyColorTargets", KEYS_SET);
        await keyTargets(picker, KEYS_SET, false, " with " + text(KEYS_SET) + " set through the page's model", sw, caution);
        B.click(sw, light);
        await keyTargets(picker, "all", true, " after Every Light was switched on", sw, caution);
        B.click(sw, light);
        await keyTargets(picker, "k68", false, " after Every Light was switched off", sw, caution);
        M.set(action, "KeyColorTargets", KEYS_SET);
        await keyTargets(picker, KEYS_SET, false, " with " + text(KEYS_SET) + " set again", sw, caution);
        B.click(pf(fields, 14783), "Clear Selection (14783)");
        await keyTargets(picker, "k68", false, " after Clear Selection", sw, caution);
        B.click(sw, light);
        await keyTargets(picker, "all", true, " after Every Light was switched on again", sw, caution);
        B.click(pf(fields, 14763), "the Keys reset (14763)");
        await keyTargets(picker, "", false, " after the Keys reset", sw, caution);
        await groups(picker, [
            { line: 14771, name: "All Keys", want: ALL_KEYS, said: "the 104 keys of FullsizeAnsi in its order" },
            { line: 14773, name: "Number Row", want: ROW_KEYS, said: text(ROW_KEYS) },
            { line: 14775, name: "F Keys", want: F_KEYS, said: text(F_KEYS) },
            { line: 14777, name: "Number Pad", want: PAD_KEYS, said: text(PAD_KEYS) },
            { line: 14779, name: "Arrow Keys", want: ARROW_KEYS, said: text(ARROW_KEYS) },
            { line: 14781, name: "WASD", from: KEYS_SET, want: WASD_KEYS + ",k68", said: text(WASD_KEYS + ",k68") + " from " + text(KEYS_SET) + ", the key the picker has no light for kept after the picks" }
        ], sw, caution);
        B.click(pf(fields, 14763), "the Keys reset (14763)");
        await keyTargets(picker, "", false, " after the Keys reset that ends the groups", sw, caution);
        out.records.push({
            line: 14761, check: "KeyColorTargets " + text(KEYS_SET) + " to \"all\" and AllLights false to true as Every Light was switched on, then \"k68\" and false as it was"
                + " switched off, the key the picker has no light for kept, each read on a fresh connection with the picker's AllLights, and the switch shows it"
        });
        out.records.push({
            line: 14783, check: "KeyColorTargets " + text(KEYS_SET) + " to \"k68\": Clear Selection dropped the Edge light and kept the key the picker has no light for,"
                + " read on a fresh connection, and Every Light shows none"
        });
        out.records.push({
            line: 14763, check: "KeyColorTargets \"all\" back to \"\", read on a fresh connection with AllLights false, Every Light shows none,"
                + " and the warning that the action names no light shows"
        });

        var holds = await colorSteps({
            line: 14794, members: LIGHTBAR, swatch: true, from: WHITE, opened: "the switch to Set Key Colors",
            drag: [191, 48, 191], strip: [48, 191, 191]
        });
        LIGHTBAR.forEach(function (m) { M.set(action, m, 255); });
        await holds([255, 255, 255], marksAt(0, 1, 60), "white set through the page's model");
        out.records.push({
            line: 14794, check: "LightbarR, LightbarG and LightbarB 255, 255, 255 to 191, 48, 191 by a drag on the square, then to 48, 191, 191 by a press on the hue strip,"
                + " each read on a fresh connection, the marks where the pointer put them and the swatch (14798) in the color"
        });

        B.step("SetKeyColors' rows");
        if (!shown(rowOf(14821)) || !shown(rowOf(14836))) throw new Error("the Holds or Time row is hidden as the step starts steady for a set time");
        await drive(KEY_STYLE);
        await B.waitFor(function () { return !shown(rowOf(14821)); }, 4000, "the Holds row to hide with " + text(KEY_STYLE.value) + " picked");
        if (!shown(rowOf(14836))) throw new Error("the Time row hid with " + text(KEY_STYLE.value) + " picked");
        refuses(14828, "with the Holds row hidden");
        await readsBack(action.$id, KEY_STYLE.prop, KEY_STYLE.value, "");
        await reset(KEY_STYLE);
        await B.waitFor(function () { return shown(rowOf(14821)); }, 4000, "the Holds row to show after the Style reset");
        await readsBack(action.$id, KEY_STYLE.prop, KEY_STYLE.def, " after its reset");
        await drive(KEY_HOLD);
        await B.waitFor(function () { return !shown(rowOf(14836)); }, 4000, "the Time row to hide with " + text(KEY_HOLD.value) + " picked");
        refuses(14839, "with the Time row hidden");
        await readsBack(action.$id, KEY_HOLD.prop, KEY_HOLD.value, "");
        await reset(KEY_HOLD);
        await B.waitFor(function () { return shown(rowOf(14836)); }, 4000, "the Time row to show after the Holds reset");
        await readsBack(action.$id, KEY_HOLD.prop, KEY_HOLD.def, " after its reset");
        out.records.push({ line: 14810, check: "KeyColorStyle \"Steady\" to \"Fade\", read on a fresh connection, the control shows it, and the Holds row hid" });
        out.records.push({ line: 14817, check: "KeyColorStyle \"Fade\" back to \"Steady\", read on a fresh connection, the control shows it, and the Holds row showed again" });
        out.records.push({ line: 14821, check: "KeyColorHold \"Duration\" to \"UntilRelease\", read on a fresh connection, the control shows it, and the Time row hid" });
        out.records.push({ line: 14828, check: "KeyColorHold \"UntilRelease\" back to \"Duration\", read on a fresh connection, the control shows it, and the Time row showed again" });

        // The thumb's place for a time: LogScaleConverter with 600000
        // (Converter/LogScaleConverter.cs 18-23).
        var slider = pf(fields, 14832), box = pf(fields, 14836);
        function place(ms) { return 100 * Math.log(ms) / Math.log(600000); }
        async function time(want, how) {
            var at = place(want);
            await waitValue(action, "KeyColorMs", want, "KeyColorMs");
            await B.waitFor(function () { return box.value === String(want) && Math.abs(+slider.value - at) < 1e-9; }, 4000,
                "the Time box to show " + want + " and the thumb to stand at " + at + " after " + how);
            await readsBack(action.$id, "KeyColorMs", want, " after " + how);
        }
        await time(3000, "the switch to Set Key Colors");
        await B.slide(slider, 50, "the Time slider (14832)");
        await time(775, "the slider moved to 50");
        await B.typeThenLeave(box, "999999", "the Time box (14836)");
        await time(600000, "999999 was typed");
        B.click(pf(fields, 14839), "the Time reset (14839)");
        await time(3000, "its reset");
        out.records.push({
            line: 14832, check: "KeyColorMs 3000 to 775 as the slider moved to 50 on LogScaleConverter's track, read on a fresh connection, the box beside it shows 775,"
                + " and the thumb stands where 775 puts it"
        });
        out.records.push({
            line: 14836, check: "KeyColorMs 775 to 600000 as 999999 was typed, which the setter holds to 600000, read on a fresh connection, the box shows it,"
                + " and the thumb stands at the end of the track"
        });
        out.records.push({ line: 14839, check: "KeyColorMs 600000 back to 3000, read on a fresh connection, the box shows it, and the thumb stands where 3000 puts it" });

        var rest = pf(fields, 14854) && pf(fields, 14854).closest(".macro-actions-rest-color");
        if (!rest) throw new Error("the other lights' color (14854) is missing");
        if (shown(rest)) throw new Error("the other lights' color shows as the step starts with Keep Their Colors");
        await drive(KEY_REST_PICK);
        await B.waitFor(function () { return shown(rest); }, 4000, "the other lights' color to show with One Color picked");
        await readsBack(action.$id, KEY_REST_PICK.prop, KEY_REST_PICK.value, "");
        var restHolds = await colorSteps({
            line: 14854, members: KEY_REST, swatch: false, from: BLACK, opened: "One Color was picked",
            drag: [191, 48, 48], strip: [48, 191, 191]
        });
        B.click(pf(fields, 14858), "the other lights' color's reset (14858)");
        await restHolds([0, 0, 0], marksAt(0, 0, 0).slice(0, 2), "its reset");
        await reset(KEY_REST_PICK);
        await B.waitFor(function () { return !shown(rest); }, 4000, "the other lights' color to hide after the Other Lights reset");
        refuses(14858, "with the other lights' color hidden");
        await readsBack(action.$id, KEY_REST_PICK.prop, KEY_REST_PICK.def, " after its reset");
        out.records.push({ line: 14843, check: "KeyColorRest \"Keep\" to \"Color\", read on a fresh connection, the control shows it, and the other lights' color showed" });
        out.records.push({
            line: 14854, check: "KeyRestR, KeyRestG and KeyRestB 0, 0, 0 to 191, 48, 48 by a drag on the square, then to 48, 191, 191 by a press on the hue strip,"
                + " each read on a fresh connection, and the marks where the pointer put them"
        });
        out.records.push({ line: 14858, check: "KeyRestR, KeyRestG and KeyRestB 48, 191, 191 back to 0, 0, 0, read on a fresh connection, and the ring stands at black" });
        out.records.push({ line: 14850, check: "KeyColorRest \"Color\" back to \"Keep\", read on a fresh connection, the control shows it, and the other lights' color hid" });
        out.notes.push("SetKeyColors: the warning showed while the action named no light, the Holds and Time rows hid and showed with Style and Holds,"
            + " and the kit refused the hidden resets (14828, 14839 and 14858)");
        await keyPicture(k, { picture: 14765, hint: 14767, toggle: 14785, reset: 14763, next: 14771, full: true }, sw, caution);
    }

    // Clear Key Colors (PadPage.xaml 14867-14896): KEYS_SET set through
    // the page's model, then Clear Selection (14885), which drops the Edge
    // light and keeps the key, and the Keys reset (14871), which empties
    // the targets. Then Number Row, F Keys and Number Pad, the last over
    // KEYS_SET, and the reset again. Each value is read on a fresh
    // connection.
    async function clearKeyColors() {
        var clear = await B.waitFor(function () { var n = pf(fields, 14885); return shown(n) && n; }, 4000, "Clear Selection (14885)");
        var picker = keyPart(14885, "Ends the Set Key Colors actions", "Clear Key Colors").picker;
        await keyTargets(picker, "", false, " as the step starts");
        M.set(action, "KeyColorTargets", KEYS_SET);
        await keyTargets(picker, KEYS_SET, false, " with " + text(KEYS_SET) + " set through the page's model");
        B.click(clear, "Clear Selection (14885)");
        await keyTargets(picker, "k68", false, " after Clear Selection");
        B.click(pf(fields, 14871), "the Keys reset (14871)");
        await keyTargets(picker, "", false, " after the Keys reset");
        await groups(picker, [
            { line: 14879, name: "Number Row", want: ROW_KEYS, said: text(ROW_KEYS) },
            { line: 14881, name: "F Keys", want: F_KEYS, said: text(F_KEYS) },
            { line: 14883, name: "Number Pad", from: KEYS_SET, want: PAD_KEYS + ",k68", said: text(PAD_KEYS + ",k68") + " from " + text(KEYS_SET) + ", the key the picker has no light for kept after the picks" }
        ]);
        B.click(pf(fields, 14871), "the Keys reset (14871)");
        await keyTargets(picker, "", false, " after the Keys reset that ends the groups");
        out.records.push({
            line: 14885, check: "KeyColorTargets " + text(KEYS_SET) + " to \"k68\": Clear Selection dropped the Edge light and kept the key the picker has no light for,"
                + " read on a fresh connection"
        });
        out.records.push({ line: 14871, check: "KeyColorTargets \"k68\" back to \"\", read on a fresh connection" });
        await keyPicture({ picker: picker }, { picture: 14873, hint: 14875, toggle: 14887, reset: 14871, next: 14879, full: false });
    }

    // Profile Shortcut (PadPage.xaml 14961-14978). A new step names a
    // profile and no name (MacroItem.cs 4888 and 4913), so the name box
    // (14972) shows. A name no profile has, which the box takes
    // (4925-4929), is typed a letter at a time, then the first of the
    // profiles' names the box offers is picked from the list, each written
    // as the focus leaves the box (UpdateSourceTrigger=LostFocus). Next
    // Profile hides the name box and keeps the name (3431 and 4890-4902).
    // The reset puts back Specific Profile and empties the name
    // (SettingResetCommands.cs 2067-2070 at bb59658c8), and the name box shows again.
    // Each value is read on a fresh connection. The profiles' names stay
    // out of the run's records, notes and errors. The typed name starts
    // with a sign no profile's name starts with, so typing completes it to
    // none.
    //
    // Under a right-to-left language the box is mirrored: its chevron
    // stands at the left, and its list, wider than the box narrowed for the
    // look, lines up on the box's right edge, as clicks/rtl-popups.js reads
    // the page's other popups. Left to right the chevron stands at the right
    // and the list on the left edge.
    var PROFILE_TYPED = "#page-check profile";
    async function nameListSide(box, input, what) {
        var rtl = getComputedStyle(box).direction === "rtl", keep = [box.style.width, box.style.minWidth];
        function near(a, b) { return Math.abs(a - b) <= 1.5; }
        box.style.minWidth = "0";
        box.style.width = "60px";
        try {
            await B.pressChevron(input, what);
            var list = await B.listAtRest(what), l = list.getBoundingClientRect(), b = box.getBoundingClientRect();
            var c = box.querySelector(".ui-combo-chevron").getBoundingClientRect(), mid = (b.left + b.right) / 2;
            out.notes.push("ProfileShortcut: read " + (rtl ? "right to left" : "left to right") + ", the box " + Math.round(b.left) + " to " + Math.round(b.right)
                + ", its chevron " + Math.round(c.left) + " to " + Math.round(c.right) + ", its list " + Math.round(l.left) + " to " + Math.round(l.right));
            if (l.width <= b.width + 2) throw new Error(what + "'s list is no wider than the box, so its side says nothing");
            if (rtl ? !near(l.right, b.right) : !near(l.left, b.left)) throw new Error(what + "'s list is not on the box's " + (rtl ? "right" : "left") + " edge");
            if (rtl ? !(c.right <= mid) : !(c.left >= mid)) throw new Error(what + "'s chevron is not at the box's " + (rtl ? "left" : "right"));
            await B.pressChevron(input, what);
            await B.waitFor(function () { return !document.querySelector(".ui-combo-popup:not(.closing)"); }, 3000, what + "'s list to close");
        } finally {
            box.style.width = keep[0];
            box.style.minWidth = keep[1];
        }
    }
    async function profileShortcut() {
        var modeWhat = "the mode (14964)", nameWhat = "the name box (14972)";
        var mode = await B.waitFor(function () { var n = pf(fields, 14964); return n && n.boxCombo && shown(n.boxCombo.box) && n; }, 4000, modeWhat);
        var box = await B.waitFor(function () { var n = pf(fields, 14972); return shown(n) && n; }, 4000, nameWhat);
        var input = box.querySelector("input");
        async function holds(index, name, after) {
            await B.waitFor(function () {
                var a = M.byId(action.$id);
                return a.ProfileShortcutModeIndex === index && a.ProfileShortcutName === name;
            }, 8000, "ProfileShortcutModeIndex " + index + " and the name to read on the page" + after);
            await B.waitFor(function () { return B.comboShows(mode) === wordsOf(mode, index) && input.value === name; }, 4000,
                modeWhat + " and " + nameWhat + " to show them" + after);
            var f = await B.fresh();
            if (f.get(action.$id, "ProfileShortcutModeIndex") !== index)
                throw new Error("a fresh connection reads ProfileShortcutModeIndex " + text(f.get(action.$id, "ProfileShortcutModeIndex")) + after + ", not " + index);
            if (f.get(action.$id, "ProfileShortcutName") !== name) throw new Error("a fresh connection reads another ProfileShortcutName" + after);
            return f;
        }
        // The names the box sends, read on a fresh connection, which the
        // page must hold too: a list that never reached the page would
        // otherwise read as a box with no profile.
        var sent = (await holds(0, "", " as the step starts")).get(action.$id, "ProfileShortcutChoices");
        if (!Array.isArray(sent)) throw new Error("a fresh connection reads no ProfileShortcutChoices");
        var choices = list(M.byId(action.$id).ProfileShortcutChoices).map(String);
        if (text(choices) !== text(sent.map(String))) throw new Error("the page holds other profile names than a fresh connection reads");
        if (choices.some(function (c) { return c.charAt(0) === PROFILE_TYPED.charAt(0); }))
            throw new Error("a profile's name starts with " + text(PROFILE_TYPED.charAt(0)) + ", so typing would complete the typed name to it");
        if (text(list(input.comboItems)) !== text(choices)) throw new Error(nameWhat + " does not offer the " + choices.length + " names the box sends");
        await B.editComboType(input, PROFILE_TYPED, nameWhat);
        await holds(0, PROFILE_TYPED, " after a name was typed");
        var kept = PROFILE_TYPED;
        if (choices.length) {
            kept = await B.editComboPick(input, 0, nameWhat);
            if (kept !== choices[0]) throw new Error(nameWhat + "'s first item is not the first name the box sends");
            await holds(0, kept, " after the first name was picked from the list");
            await nameListSide(box, input, nameWhat);
            await holds(0, kept, " after its list was opened and closed");
        } else {
            out.notes.push("ProfileShortcut: the box offers no profile's name, so none was picked from the list");
        }
        await B.comboPick(mode, function (o) { return o.value === "1"; }, modeWhat);
        await B.waitFor(function () { return !shown(box); }, 4000, nameWhat + " to hide with " + wordsOf(mode, 1) + " picked");
        await holds(1, kept, " with " + wordsOf(mode, 1) + " picked");
        var barred = false;
        try { B.reachable(input, nameWhat, { noScroll: true }); } catch (e) { barred = true; }
        if (!barred) throw new Error("the kit would type in the hidden name box");
        B.click(pf(fields, 14976), "the reset (14976)");
        await B.waitFor(function () { return shown(box); }, 4000, nameWhat + " to show again after the reset");
        await holds(0, "", " after the reset");
        out.records.push({
            line: 14964, check: "ProfileShortcutModeIndex 0 to 1, read on a fresh connection with the name kept, the control shows it, and the name box hid"
        });
        out.records.push({
            line: 14972, check: "ProfileShortcutName \"\" to " + text(PROFILE_TYPED) + ", typed a letter at a time"
                + (choices.length ? ", then to the first of the " + choices.length + " profile names the box offers, picked from the list," : "")
                + " each written as the focus left and read on a fresh connection, and the box shows it"
        });
        out.records.push({
            line: 14976, check: "ProfileShortcutModeIndex 1 back to 0 and ProfileShortcutName back to \"\", read on a fresh connection,"
                + " the controls show them, and the name box showed again"
        });
        out.notes.push("ProfileShortcut: with the name box hidden, the kit refuses to type in it");
    }

    // Lightbar Color (PadPage.xaml 15146-15251). A new step holds Reactive,
    // Fixed, white, 0, 600 and no palette (MacroItem.cs 4335-4421 and
    // 5558), so the source, the color and both times show, and the palette
    // does not (3553-3555, 3569-3572 and 5629-5632). The color opens on white, as Set
    // Chroma Color's does, and goes back to it through the page's model,
    // since it has no reset (colorSteps). Hold Time's Slider moves to
    // 1234.5, which reaches the int as 1234 (pages/pad-kit.js, uiSlider),
    // and its box takes 6000 as the setter's 5000. Fade's Slider moves to
    // 250, and its box takes -5 as 0 (4410-4435). Palette Step shows the
    // palette and hides the color. Add Color adds white (5671-5675) twice,
    // the first color's picker sets it, and that picker stays the same
    // through the second add and the first's removal, as an ItemsControl
    // keeps the container of an item that stays. Remove takes out the color
    // it stands in (5678-5683). After each change, a fresh connection reads
    // LightbarPaletteCsv (5650-5668) and the colors through the step's
    // list. Sticky hides the source, the palette and both times and shows
    // the color, and the kit must refuse their hidden resets. The resets
    // put back Reactive, Fixed, 0 and 600 (SettingResetCommands.cs
    // 1831-1850 at bb59658c8).
    var LIGHTBAR_HOLD = { prop: "LightbarHoldMode", pf: 15150, kind: "combo", value: "Sticky", reset: 15155, def: "Reactive" };
    var LIGHTBAR_SOURCE = { prop: "LightbarColorSource", pf: 15160, kind: "combo", value: "PaletteStep", reset: 15166, def: "Fixed" };
    var LIGHTBAR_HOLD_MS = { prop: "LightbarHoldMs", pf: 15236, kind: "text", typed: "6000", value: 5000, shows: "5000", reset: 15238, def: 0, defShows: "0" };
    var LIGHTBAR_FADE_MS = { prop: "LightbarFadeMs", pf: 15246, kind: "text", typed: "-5", value: 0, shows: "0", reset: 15248, def: 600, defShows: "600" };
    // A control of the source row, the color, the palette and each time,
    // whose showing lightbarColor checks in this order.
    var LIGHTBAR_PARTS = [15160, 15171, 15223, 15233, 15243];
    async function lightbarColor() {
        function hex(rgb) { return rgb.map(function (v) { return (v < 16 ? "0" : "") + v.toString(16).toUpperCase(); }).join(""); }
        function rgbOf(e) { return e && typeof e === "object" ? [e.R, e.G, e.B] : null; }
        // The step's colors on a fresh connection, each mention of one read
        // through the graph.
        function freshColors(f) {
            return list(f.obj(action.$id).LightbarPalette).map(function (o) { return rgbOf(o && o.$ref !== undefined ? f.obj(o.$ref) : o); });
        }
        function pickers() { return Array.prototype.slice.call(fields.querySelectorAll('[data-pf="15214"]')).filter(shown); }
        async function partsShow(want, when) {
            await B.waitFor(function () {
                return LIGHTBAR_PARTS.every(function (line, i) { return shown(seen(fields, line)) === want[i]; });
            }, 4000, "the rows of " + LIGHTBAR_PARTS.join(", ") + " to show as " + text(want) + " " + when);
        }
        // The palette's colors on the page, as many pickers as colors, and
        // the colors and LightbarPaletteCsv on a fresh connection.
        async function paletteHolds(colors, when) {
            var csv = colors.map(hex).join(",");
            await B.waitFor(function () {
                var a = M.byId(action.$id);
                return a.LightbarPaletteCsv === csv && text(list(a.LightbarPalette).map(rgbOf)) === text(colors);
            }, 8000, "the palette to read " + text(csv) + " on the page " + when);
            await B.waitFor(function () { return pickers().length === colors.length; }, 4000, colors.length + " palette pickers to show " + when);
            var f = await B.fresh();
            if (f.get(action.$id, "LightbarPaletteCsv") !== csv)
                throw new Error("a fresh connection reads LightbarPaletteCsv " + text(f.get(action.$id, "LightbarPaletteCsv")) + " " + when + ", not " + text(csv));
            if (text(freshColors(f)) !== text(colors))
                throw new Error("a fresh connection reads the palette's colors " + text(freshColors(f)) + " " + when + ", not " + text(colors));
        }
        // A button the box must offer the command of, as commandButton
        // enables it only then (pages/pad-kit.js).
        function offered(line, what) {
            var b = pf(fields, line);
            if (!b || b.disabled) throw new Error(what + " (" + line + ") is disabled, so the box does not offer its command");
            return b;
        }
        await B.waitFor(function () { var n = pf(fields, 15150); return n && n.boxCombo && shown(n.boxCombo.box) && n; }, 4000, "the hold (15150)");
        await partsShow([true, true, false, true, true], "as the step starts");
        var STARTS = [["LightbarHoldMode", "Reactive"], ["LightbarColorSource", "Fixed"], ["LightbarR", 255], ["LightbarG", 255], ["LightbarB", 255],
            ["LightbarHoldMs", 0], ["LightbarFadeMs", 600], ["LightbarPaletteCsv", ""]];
        var start = await B.fresh();
        STARTS.forEach(function (p) {
            if (start.get(action.$id, p[0]) !== p[1]) throw new Error("a fresh connection reads " + p[0] + " " + text(start.get(action.$id, p[0])) + " as the step starts, not " + text(p[1]));
        });

        // The color.
        var holds = await colorSteps({
            line: 15171, members: LIGHTBAR, swatch: true, from: WHITE, opened: "the switch to Lightbar Color",
            drag: [191, 48, 191], strip: [48, 191, 191]
        });
        LIGHTBAR.forEach(function (m) { M.set(action, m, 255); });
        await holds([255, 255, 255], marksAt(0, 1, 60), "white set through the page's model");

        // The times.
        await sliderRow(15233, LIGHTBAR_HOLD_MS, 1234.5, 1234);
        await sliderRow(15243, LIGHTBAR_FADE_MS, 250, 250);

        // Palette Step, then the palette's colors.
        await drive(LIGHTBAR_SOURCE);
        await partsShow([true, false, true, true, true], "with Palette Step picked");
        await readsBack(action.$id, "LightbarColorSource", "PaletteStep", " with Palette Step picked");
        await paletteHolds([], "with Palette Step picked");
        B.click(offered(15223, "Add Color"), "Add Color (15223)");
        await paletteHolds([[255, 255, 255]], "after Add Color");
        var first = pickers()[0], firstId = list(M.byId(action.$id).LightbarPalette)[0].$id;
        await colorSteps({
            line: 15214, members: ["R", "G", "B"], from: WHITE, opened: "Add Color", drag: [191, 48, 191], strip: [48, 191, 191],
            page: function () { return rgbOf(M.byId(firstId)); },
            fresh: function (f) { return freshColors(f)[0]; }
        });
        await paletteHolds([[48, 191, 191]], "after the first color was set with its picker");
        B.click(offered(15223, "Add Color"), "Add Color (15223)");
        await paletteHolds([[48, 191, 191], [255, 255, 255]], "after a second Add Color");
        if (pickers()[0] !== first) throw new Error("the first color's picker was made again when the second color came");
        var second = pickers()[1];
        B.click(offered(15206, "the first color's remove button"), "the first color's remove button (15206)");
        await paletteHolds([[255, 255, 255]], "after the first color was removed");
        if (pickers()[0] !== second) throw new Error("the second color's picker was made again when the first color went");
        B.click(offered(15206, "the remaining color's remove button"), "the remaining color's remove button (15206)");
        await paletteHolds([], "after the last color was removed");

        // Sticky, then the resets.
        await drive(LIGHTBAR_HOLD);
        await partsShow([false, true, false, false, false], "with Sticky picked");
        var sticky = await readsBack(action.$id, "LightbarHoldMode", "Sticky", " with Sticky picked");
        if (sticky.get(action.$id, "LightbarColorSource") !== "PaletteStep")
            throw new Error("a fresh connection reads LightbarColorSource " + text(sticky.get(action.$id, "LightbarColorSource")) + " with Sticky picked, not \"PaletteStep\"");
        refuses(15166, "with Sticky picked");
        refuses(15238, "with Sticky picked");
        refuses(15248, "with Sticky picked");
        await reset(LIGHTBAR_HOLD);
        await partsShow([true, false, true, true, true], "after the hold's reset");
        await readsBack(action.$id, "LightbarHoldMode", "Reactive", " after its reset");
        await reset(LIGHTBAR_SOURCE);
        await partsShow([true, true, false, true, true], "after the source's reset");
        var barred = false;
        try { B.reachable(pf(fields, 15223), "Add Color (15223)", { noScroll: true }); } catch (e) { barred = true; }
        if (!barred) throw new Error("the kit would click the hidden Add Color (15223)");
        var end = await B.fresh();
        STARTS.forEach(function (p) {
            if (end.get(action.$id, p[0]) !== p[1]) throw new Error("a fresh connection reads " + p[0] + " " + text(end.get(action.$id, p[0])) + " at the end, not " + text(p[1]));
        });

        out.records.push({
            line: 15150, check: "LightbarHoldMode \"Reactive\" to \"Sticky\", read on a fresh connection, and the control shows it."
                + " The source, the palette and both times hid, and the color showed"
        });
        out.records.push({
            line: 15155, check: "LightbarHoldMode \"Sticky\" back to \"Reactive\", read on a fresh connection, and the control shows it."
                + " The source, the palette and both times showed again, and the color hid"
        });
        out.records.push({
            line: 15160, check: "LightbarColorSource \"Fixed\" to \"PaletteStep\", read on a fresh connection, and the control shows it."
                + " The palette showed, and the color hid"
        });
        out.records.push({
            line: 15166, check: "LightbarColorSource \"PaletteStep\" back to \"Fixed\", read on a fresh connection, and the control shows it."
                + " The palette hid, and the color showed"
        });
        out.records.push({
            line: 15171, check: "LightbarR, LightbarG and LightbarB 255, 255, 255 to 191, 48, 191 by a drag on the square, then to 48, 191, 191 by a press on the hue strip,"
                + " each read on a fresh connection, the marks where the pointer put them and the swatch in the color"
        });
        out.records.push({
            line: 15223, check: "LightbarPalette from no color to one white color, then to two, LightbarPaletteCsv \"\" to \"FFFFFF\", then \"30BFBF,FFFFFF\""
                + " once the first was set, each read on a fresh connection with the colors read through the step's list"
        });
        out.records.push({
            line: 15214, check: "the first palette color's R, G and B 255, 255, 255 to 191, 48, 191 by a drag on the square, then to 48, 191, 191 by a press on the hue strip,"
                + " each read on a fresh connection, then LightbarPaletteCsv \"30BFBF\". The picker stayed the same through the second add and the first color's removal"
        });
        out.records.push({
            line: 15206, check: "LightbarPalette from two colors to one by the first color's remove button, then to none, LightbarPaletteCsv \"30BFBF,FFFFFF\" to \"FFFFFF\","
                + " then \"\", each read on a fresh connection. The remaining color's picker stayed the same"
        });
        out.notes.push("LightbarColor: with Sticky picked, the kit refuses a click on the hidden resets of 15166, 15238 and 15248, and after the source's reset on the hidden Add Color (15223)");
    }

    // Cycle Lightbar Modes (PadPage.xaml 15291-15315), a box for each of
    // CycleModeOptions in the Lighting card's order (MacroItem.cs
    // 3775-3782). A new step cycles 1,2,3,4,11,12,13 (6327), so Static,
    // Breathing, Rainbow, Color Cycle and the three Input Reactive modes
    // start checked. A box writes its option's IsChecked, whose setter
    // writes LightbarCycleModesCsv in the order of the modes' numbers
    // (9252-9263 and 3794-3798, DeviceSlotConfig.cs 2232-2270 at bb59658c8): Off's box
    // checked gives 0,1,2,3,4,11,12,13, Player Number's then adds 16 at the
    // end, and Static's cleared takes out 1. The reset (15295) runs
    // ResetLightbarCycleModesCommand (MacroAction.ResetCollections.cs
    // 19-25). The page draws no box for Screen Color, left out under the
    // page's own rules (pages/pad-macro-actions.js), so the boxes are
    // matched to the options it draws.
    var LIGHTBAR_CYCLE = {
        options: "CycleModeOptions", key: "Mode", csv: "LightbarCycleModesCsv", box: 15308, reset: 15295,
        command: "ResetLightbarCycleModesCommand", orderWords: "the Lighting card's order",
        order: ["PlayerNumber", "Off", "Static", "Breathing", "Strobe", "Rainbow", "ColorCycle", "Battery", "ScreenColor",
            "AudioPulse", "AudioPulseRandom", "AudioPulseRainbow", "AudioThresholds", "AudioGradient", "AudioCrossFade",
            "InputReactive", "InputReactiveCycle", "InputReactiveFixed"],
        def: "1,2,3,4,11,12,13",
        defModes: ["Static", "Breathing", "Rainbow", "ColorCycle", "InputReactive", "InputReactiveCycle", "InputReactiveFixed"],
        clicks: [["Off", true, "0,1,2,3,4,11,12,13"], ["PlayerNumber", true, "0,1,2,3,4,11,12,13,16"], ["Static", false, "0,2,3,4,11,12,13,16"]],
        done: "Off's box and Player Number's were checked and Static's cleared", leftOut: ["ScreenColor"]
    };
    // A mode cycle step's boxes and its reset, as modeCycle in
    // pages/pad-macro-actions.js draws them. c: { options (the action's
    // list of options), key (an option's mode member), csv (the action's
    // CSV member), box and reset (their PadPage.xaml lines), command (the
    // reset's), order (the modes in the list's order) and orderWords, def
    // (a new step's CSV) and defModes (the modes it checks), clicks ([mode,
    // checked after, CSV after] for each box clicked) and done (their
    // words), leftOut (the modes the page draws no box for) }. Each box's
    // words are its option's Label. A fresh
    // connection reads the CSV and every option's IsChecked as the step
    // starts and after the second and the third box. Then the reset, which
    // runs the command once the box offers it, and must be disabled while
    // it does not.
    async function modeCycle(c) {
        var opts = list(M.byId(action.$id)[c.options]);
        var order = opts.map(function (o) { return o && o[c.key]; });
        if (text(order) !== text(c.order)) throw new Error(c.options + " holds " + text(order) + ", not " + c.orderWords);
        var left = c.leftOut || [];
        var drawn = opts.filter(function (o) { return left.indexOf(o[c.key]) < 0; });
        var drawnOrder = drawn.map(function (o) { return o[c.key]; });
        var boxes = await B.waitFor(function () {
            var all = fields.querySelectorAll('[data-pf="' + c.box + '"]');
            return all.length === drawn.length && shown(all[0]) && all;
        }, 4000, "a box for each of the " + drawn.length + " " + c.options + " the page draws (" + c.box + ")");
        drawn.forEach(function (o, i) {
            if (boxes[i].textContent !== o.Label) throw new Error("box " + i + " shows " + text(boxes[i].textContent) + ", not its option's " + text(o.Label));
        });
        function checked(i) { return boxes[i].querySelector("input").checked; }
        function shows(modes) { return drawnOrder.every(function (m, i) { return checked(i) === (modes.indexOf(m) >= 0); }); }
        async function readBack(csv, modes, when) {
            var f = await B.fresh();
            if (f.get(action.$id, c.csv) !== csv)
                throw new Error("a fresh connection reads " + c.csv + " " + text(f.get(action.$id, c.csv)) + " " + when + ", not " + text(csv));
            opts.forEach(function (o) {
                if (f.get(o.$id, "IsChecked") !== (modes.indexOf(o[c.key]) >= 0))
                    throw new Error("a fresh connection reads " + o[c.key] + "'s IsChecked " + text(f.get(o.$id, "IsChecked")) + " " + when + " with " + text(csv));
            });
        }
        await B.waitFor(function () { return shows(c.defModes); }, 4000, "the boxes of " + c.defModes.join(", ") + " to show a check as the step starts");
        await readBack(c.def, c.defModes, "as the step starts");
        var modes = c.defModes.slice(), seen = [];
        for (var i = 0; i < c.clicks.length; i++) {
            var mode = c.clicks[i][0], on = c.clicks[i][1], csv = c.clicks[i][2], at = drawnOrder.indexOf(mode), o = drawn[at], what = mode + "'s box (" + c.box + ")";
            B.click(square(boxes[at]), what);
            modes = on ? modes.concat([mode]) : modes.filter(function (m) { return m !== mode; });
            seen.push(csv);
            await waitValue(action, c.csv, csv, c.csv);
            await waitValue(o, "IsChecked", on, mode + "'s IsChecked");
            await B.waitFor(function () { return shows(modes); }, 4000, "the boxes to show " + modes.join(", ") + " checked after " + what);
            if (i) await readBack(csv, modes, "after " + what);
        }
        out.records.push({
            line: c.box, check: c.csv + " " + text(c.def) + " to " + seen.map(text).join(", then ")
                + " as " + c.done + ", read on a fresh connection after the second and the third with every option's IsChecked, and the boxes show it"
                + (left.length ? ". The page draws " + drawn.length + " boxes in " + c.orderWords + ", with none for " + left.join(" or ") + ", which the box lists" : "")
        });
        var reset = pf(fields, c.reset), resetWhat = "the grid's reset (" + c.reset + ")";
        if (!shown(reset)) throw new Error(resetWhat + " does not show");
        if (list(M.byId(action.$id).$commands).indexOf(c.command) < 0) {
            var refused = false;
            try { B.reachable(reset, resetWhat, { noScroll: true }); } catch (e) { refused = /disabled/.test(String(e && e.message)); }
            if (!refused) throw new Error(resetWhat + " is not disabled, and the box does not offer " + c.command);
            out.skipped.push({ line: c.reset, why: "the box does not offer " + c.command + ", so the reset stays disabled" });
            return;
        }
        B.click(reset, resetWhat);
        await waitValue(action, c.csv, c.def, c.csv);
        await B.waitFor(function () { return shows(c.defModes); }, 4000, "the boxes to show " + c.defModes.join(", ") + " checked after the reset");
        await readBack(c.def, c.defModes, "after the reset");
        out.records.push({
            line: c.reset, check: c.csv + " " + text(seen[seen.length - 1]) + " back to " + text(c.def)
                + ", read on a fresh connection with every option's IsChecked, and the boxes show it"
        });
    }

    // Switch Layer (StepFieldsSwitchLayer, 15371-15386). The picker lists
    // the pad's SwitchLayerChoices, the Base tab first and then each shift
    // layer of the slot, by LayerName, and writes the LayerMask of the one
    // picked (PadViewModel.cs 2901-2907, 3011 and 3038 at bb59658c8). A new step holds
    // Base (MacroItem.cs 6392), and a slot with no shift layer offers Base
    // alone, so SWITCH_SEED, a mask no choice holds, is first written
    // through the page's model, as a saved step holds the mask of a layer
    // since deleted (6381-6391). The picker then shows nothing and the box
    // keeps the mask (pages/pad-macro-actions.js). From there the reset
    // (15383) puts back Base (SettingResetCommands.cs 2037-2041), and so
    // does a pick of the first choice, each read on a fresh connection.
    // The pick is also heard as the page sends it, since the setter turns
    // an empty write into Base as well (6399). A tab's name can be the
    // owner's own (PadViewModel.cs 2897), so nothing here prints one.
    var SWITCH_SEED = "page-check no layer";
    async function switchLayer() {
        var what = "the Shift Layer picker (15378)";
        var node = await B.waitFor(function () {
            var n = pf(fields, 15378);
            return n && n.boxCombo && shown(n.boxCombo.box) && n;
        }, 4000, what);
        var choices = list(pad.SwitchLayerChoices);
        if (!choices[0] || choices[0].LayerMask !== "Base") throw new Error("the pad's SwitchLayerChoices does not start with the Base tab");
        if (choices.some(function (c) { return !c || c.LayerMask === SWITCH_SEED; })) throw new Error("a choice holds the mask the run writes, or none, so the run stops");
        var base = choices[0].LayerName;
        if (!base) throw new Error("the Base tab has no name, so the picker's empty box would read as it");
        if (node.options.length !== choices.length) throw new Error(what + " lists " + node.options.length + " items, not the " + choices.length + " choices the box sent");
        for (var i = 0; i < choices.length; i++) {
            if (node.options[i].textContent !== choices[i].LayerName) throw new Error(what + " lists item " + i + " by other words than its choice's LayerName");
        }
        async function showsBase(when) {
            await B.waitFor(function () { return B.comboShows(node) === base; }, 4000, what + " to show the Base tab's name " + when);
        }
        async function seed(when) {
            M.set(action, "SwitchLayerMask", SWITCH_SEED);
            await waitValue(action, "SwitchLayerMask", SWITCH_SEED, "SwitchLayerMask");
            await B.waitFor(function () { return B.comboShows(node) === ""; }, 4000, what + " to show nothing for a mask no choice holds " + when);
            await readsBack(action.$id, "SwitchLayerMask", SWITCH_SEED, " " + when);
        }
        await showsBase("as the step starts");
        await readsBack(action.$id, "SwitchLayerMask", "Base", " as the step starts");
        await seed("before the reset");
        var resetWhat = "SwitchLayerMask's reset (15383)", button = pf(fields, 15383);
        await B.waitFor(function () { return shown(button); }, 4000, resetWhat + " to show");
        B.click(button, resetWhat);
        await waitValue(action, "SwitchLayerMask", "Base", "SwitchLayerMask");
        await showsBase("after the reset");
        await readsBack(action.$id, "SwitchLayerMask", "Base", " after its reset");
        await seed("before the pick");
        var model = window.padforge.model, own = model.set, sent = [];
        model.set = function (obj, prop, value) {
            if (obj && obj.$id === action.$id && prop === "SwitchLayerMask") sent.push(value);
            return own.apply(this, arguments);
        };
        try {
            await B.comboPick(node, function (o) { return o.index === 0; }, what);
            await waitValue(action, "SwitchLayerMask", "Base", "SwitchLayerMask");
        } finally { model.set = own; }
        if (sent.length !== 1 || sent[0] !== "Base") throw new Error("the pick sent SwitchLayerMask " + sent.length + " time(s), not Base once");
        await showsBase("after the pick");
        await readsBack(action.$id, "SwitchLayerMask", "Base", " after the pick");
        out.records.push({
            line: 15378, check: "SwitchLayerMask from a mask no choice holds, which the picker showed as nothing, to Base, picked as the first of the "
                + choices.length + " choice(s) the box sent and sent as Base, read on a fresh connection, and the picker shows the Base tab's name"
        });
        out.records.push({ line: 15383, check: "SwitchLayerMask from a mask no choice holds back to Base, read on a fresh connection, and the picker shows the Base tab's name" });
        if (choices.length === 1) out.notes.push("SwitchLayer: the slot has no shift layer, so the picker offered the Base tab alone");
    }

    // Set Guide LED Brightness (StepFieldsGuideLedBrightness, 15390-15404):
    // GuideLedPercent, an int the setter holds to 0 through 100
    // (MacroItem.cs 6436-6447 at bb59658c8), from the 100 a new step holds: the Slider
    // moved to 42.5, which reaches the int as 42 (pages/pad-kit.js,
    // uiSlider), then -5 typed in its box, which the setter holds to 0,
    // then the reset, which puts back 100 (SettingResetCommands.cs
    // 1816-1820).
    var GUIDE_LED = { prop: "GuideLedPercent", pf: 15399, kind: "text", typed: "-5", value: 0, shows: "0", reset: 15401, def: 100, defShows: "100" };
    async function guideLed() {
        await readsBack(action.$id, "GuideLedPercent", 100, " as the step starts");
        await sliderRow(15397, GUIDE_LED, 42.5, 42);
    }

    // Rumble (StepFieldsAnyRumbleSet, 15408-15463), laid out as Lightbar
    // Color is. From what a new step holds, Reactive, 100, 100, 100 and 200
    // (MacroItem.cs 4443-4519), each motor and time goes through sliderRow.
    // The left motor's Slider goes to 42.5, which reaches 42, and -5 typed
    // is held to 0. The right motor's goes to 57.5, which reaches 58, and
    // 33 is typed. Hold Time's goes to 1234.5, which reaches 1234, and 6000
    // typed is held to 5000. Fade's goes to 250, and -5 typed is held to 0.
    // Then Sticky hides both times, the kit must refuse their hidden
    // resets, and the hold's reset shows them again (IsRumbleReactiveHold,
    // 3459-3461). The resets put back the values above
    // (SettingResetCommands.cs 1921-1925 and 1982-2001 at bb59658c8).
    var RUMBLE_LEFT = { prop: "RumbleStrengthLeft", pf: 15425, kind: "text", typed: "-5", value: 0, shows: "0", reset: 15427, def: 100, defShows: "100" };
    var RUMBLE_RIGHT = { prop: "RumbleStrengthRight", pf: 15435, kind: "text", typed: "33", value: 33, shows: "33", reset: 15437, def: 100, defShows: "100" };
    var RUMBLE_HOLD_MS = { prop: "RumbleHoldMs", pf: 15448, kind: "text", typed: "6000", value: 5000, shows: "5000", reset: 15450, def: 100, defShows: "100" };
    var RUMBLE_FADE_MS = { prop: "RumbleFadeMs", pf: 15458, kind: "text", typed: "-5", value: 0, shows: "0", reset: 15460, def: 200, defShows: "200" };
    var RUMBLE_HOLD = { prop: "RumbleHoldMode", pf: 15412, kind: "combo", value: "Sticky", reset: 15417, def: "Reactive" };
    var RUMBLE_STARTS = [["RumbleHoldMode", "Reactive"], ["RumbleStrengthLeft", 100], ["RumbleStrengthRight", 100], ["RumbleHoldMs", 100], ["RumbleFadeMs", 200]];
    async function rumbleStarts() {
        await B.waitFor(function () { var n = pf(fields, 15412); return n && n.boxCombo && shown(n.boxCombo.box) && n; }, 4000, "the hold (15412)");
        var start = await B.fresh();
        RUMBLE_STARTS.forEach(function (p) {
            if (start.get(action.$id, p[0]) !== p[1]) throw new Error("a fresh connection reads " + p[0] + " " + text(start.get(action.$id, p[0])) + " as the step starts, not " + text(p[1]));
        });
    }
    async function rumble() {
        await rumbleStarts();
        await sliderRow(15422, RUMBLE_LEFT, 42.5, 42);
        await sliderRow(15432, RUMBLE_RIGHT, 57.5, 58);
        await sliderRow(15445, RUMBLE_HOLD_MS, 1234.5, 1234);
        await sliderRow(15455, RUMBLE_FADE_MS, 250, 250);
        function timesShow(want) { return [15445, 15455].every(function (line) { return shown(pf(fields, line)) === want; }); }
        if (!timesShow(true)) throw new Error("Hold Time and Fade (15445 and 15455) do not show while the hold is Reactive");
        await drive(RUMBLE_HOLD);
        await B.waitFor(function () { return timesShow(false); }, 4000, "Hold Time and Fade to hide with Sticky");
        await readsBack(action.$id, "RumbleHoldMode", "Sticky", " after Sticky was picked");
        refuses(15450, "with Sticky picked");
        refuses(15460, "with Sticky picked");
        await reset(RUMBLE_HOLD);
        await B.waitFor(function () { return timesShow(true); }, 4000, "Hold Time and Fade to show again after the hold's reset");
        await readsBack(action.$id, "RumbleHoldMode", "Reactive", " after its reset");
        out.records.push({ line: 15412, check: "RumbleHoldMode \"Reactive\" to \"Sticky\", read on a fresh connection, the control shows it, and Hold Time and Fade hid" });
        out.records.push({ line: 15417, check: "RumbleHoldMode \"Sticky\" back to \"Reactive\", read on a fresh connection, the control shows it, and Hold Time and Fade showed again" });
        out.notes.push("Rumble: with Sticky picked, the kit refuses a click on the hidden resets of 15450 and 15460");
    }
    // RumbleTrigger shares the Rumble part (IsAnyRumbleSetType, MacroItem.cs
    // 3213): the hold and all four rows show, each at what a new step
    // holds, read on a fresh connection. It writes nothing, since the
    // Rumble run records the same lines.
    async function rumbleTrigger() {
        await rumbleStarts();
        var rows = [15422, 15432, 15445, 15455].filter(function (line) { return !shown(pf(fields, line)); });
        if (rows.length) throw new Error("the Rumble part's rows of " + rows.join(" and ") + " do not show for RumbleTrigger");
        out.notes.push("RumbleTrigger: the Rumble part shows for it, its hold and four rows at what a new step holds, read on a fresh connection");
    }

    // Adaptive Trigger Effect (StepFieldsTriggerEffect, 15477-15548). Its
    // effects are TriggerEffectCatalog.Kinds (TriggerEffectCatalog.cs
    // 113-167), which the box sends on the page's root (model/PageRoot.cs,
    // TriggerEffectCatalog). A new step holds Right, Feedback
    // (TriggerEffectMode 13) with 3 and 6, UntilRelease and 500
    // (MacroItem.cs 4523-4564, 4661 and 4677), read on a fresh connection
    // as the step starts and again as the run leaves it. Trigger goes to
    // Left, and its reset puts back Right (SettingResetCommands.cs
    // 1926-1930 at bb59658c8).
    //
    // Each state of the effect is checked on the page, then on one fresh
    // connection (triggerHolds): the mode, the values as
    // TriggerEffectParameters writes them, whether the encoder takes them
    // (TriggerEffectIsValid, MacroItem.cs 4655-4659), the kind, which the
    // Effect picker must show, and the rows, one per parameter in the
    // encoder's order (4645-4653), each with its range as PadForge's
    // catalog gives it (TRIGGER_RANGES) and matched by id. A fresh
    // connection may send the kind and a row whole or as a $ref, as the
    // graph meets it first on the root or on the step.
    //
    // Feedback's Start Zone Slider goes to 7, 12 typed in Strength's box is
    // held to 8 (TriggerEffectCatalog.cs 230-238), and each row's reset
    // puts back its default (244-245). Effect then goes to Weapon, where
    // Start Zone at 7 with End Zone at 6 gives values the encoder refuses,
    // an end zone not past its start (GameModProtocol.cs 394): the note
    // (15518) shows, and the row's reset takes it away. Then Off and
    // Hardest, a preset, with no rows (TriggerEffectCatalog.cs 121 and 157,
    // GameModProtocol.cs 245), and Multiple-Position Vibration with eleven
    // (TriggerEffectCatalog.cs 117-118 and 148-149). Effect's reset puts
    // back Feedback with 3 and 6 from another effect, and from an edited
    // Feedback, whose rows stay since the mode does not change
    // (SettingResetCommands.cs 1931-1939, MacroItem.cs 4538-4551 and
    // 4607-4613).
    //
    // While an effect has no rows, PadForge's getter makes them anew on
    // each read (MacroItem.cs 4636-4643), and every fresh connection reads
    // it. So each change of effect is heard on the page's own connection
    // (quietRows): the change must bring the kind, and a rows message
    // unless it goes from no rows to no rows, and no rows message may come
    // while one more fresh connection reads the graph and 600 ms pass.
    //
    // Holds goes to Duration, which shows Time (IsTriggerEffectTimed,
    // 4661-4675). Time's Slider goes to 2500, 0 typed in its box is held to
    // 1 (4677-4687), and its reset puts back 500 (sliderRow,
    // SettingResetCommands.cs 1945-1949). UntilStopped hides Time, the kit
    // must refuse its hidden reset, and Holds' reset puts back
    // UntilRelease (1940-1944).
    var TRIGGER_SIDE = { prop: "TriggerEffectSide", pf: 15481, kind: "combo", value: "Left", reset: 15488, def: "Right" };
    var TRIGGER_HOLD = { prop: "TriggerEffectHold", pf: 15524, kind: "combo", value: "Duration", reset: 15531, def: "UntilRelease" };
    var TRIGGER_HOLD_STOPPED = { prop: "TriggerEffectHold", pf: 15524, kind: "combo", value: "UntilStopped", reset: 15531, def: "UntilRelease" };
    var TRIGGER_MS = { prop: "TriggerEffectMs", pf: 15539, kind: "text", typed: "0", value: 1, shows: "1", reset: 15542, def: 500, defShows: "500" };
    var TRIGGER_STARTS = [["TriggerEffectSide", "Right"], ["TriggerEffectMode", 13], ["TriggerEffectParameters", "3,6"], ["TriggerEffectIsValid", true],
        ["TriggerEffectHold", "UntilRelease"], ["TriggerEffectMs", 500]];
    // Each effect's parameter ranges in the encoder's order
    // (TriggerEffectCatalog.cs 102-111 and 117-149), and Multiple-Position
    // Vibration's values as a new choice of it starts them (117-118).
    function zones(first) { var r = first.slice(); for (var i = 0; i < 10; i++) r.push([0, 8]); return r; }
    var TRIGGER_RANGES = { 0: [], 6: [], 13: [[0, 9], [1, 8]], 16: [[2, 7], [3, 8], [1, 8]], 26: zones([[1, 255]]) };
    var MPV_VALUES = "20,0,0,0,4,4,6,6,8,8,8";
    var TRIGGER_HEARD = ["TriggerEffectKind", "TriggerEffectRows", "TriggerEffectIsValid"];
    function idOf(v) { return v && typeof v === "object" ? (v.$ref !== undefined ? v.$ref : v.$id) : undefined; }
    function triggerKind(mode) {
        var c = M.root() && M.root().TriggerEffectCatalog;
        var k = list(c && c.Kinds).filter(function (x) { return x && x.Mode === mode; })[0];
        if (!k) throw new Error("TriggerEffectCatalog.Kinds holds no effect of mode " + mode);
        return k;
    }
    // The rows the page draws for the effect, in order, each with its
    // controls and the row the box sent for it.
    function paramLines() {
        var rows = list(M.byId(action.$id).TriggerEffectRows);
        return Array.prototype.filter.call(fields.querySelectorAll('[data-pf="15503"]'), shown).map(function (node, i) {
            return {
                row: rows[i], name: node.querySelector(".row-option-label"), slider: node.querySelector('[data-pf="15505"]'),
                box: node.querySelector('[data-pf="15509"]'), reset: node.querySelector('[data-pf="15511"]')
            };
        });
    }
    function labels() { return paramLines().map(function (l) { return l.row.Label; }); }
    function rowIds() { return paramLines().map(function (l) { return l.row.$id; }); }

    // One state of the effect, on the page: the step's mode, values, kind
    // and validity, the note (15518) shown only while the encoder refuses
    // the values, the Effect picker showing the kind's words, and a drawn
    // row for each row the box sent, with its words, its range and its
    // value in the Slider and the box. Then the same on one fresh
    // connection, the kind and the rows by id.
    async function triggerHolds(mode, values, valid, when) {
        var kind = triggerKind(mode), ranges = TRIGGER_RANGES[mode], effect = pf(fields, 15492), invalid = pf(fields, 15518);
        var each = values === "" ? [] : values.split(",");
        await B.waitFor(function () {
            var a = M.byId(action.$id), rows = list(a.TriggerEffectRows), lines = paramLines();
            if (a.TriggerEffectMode !== mode || a.TriggerEffectParameters !== values || a.TriggerEffectIsValid !== valid) return false;
            if (idOf(a.TriggerEffectKind) !== kind.$id || B.comboShows(effect) !== kind.Display || shown(invalid) === valid) return false;
            if (rows.length !== ranges.length || lines.length !== rows.length) return false;
            return lines.every(function (l, i) {
                var r = l.row;
                return !!r && l.name.textContent === r.Label && r.Min === ranges[i][0] && r.Max === ranges[i][1] && String(r.Value) === each[i]
                    && +l.slider.min === r.Min && +l.slider.max === r.Max && +l.slider.value === r.Value && l.box.value === String(r.Value);
            });
        }, 8000, kind.Display + " with the values " + text(values) + " to show " + when);
        var rows = list(M.byId(action.$id).TriggerEffectRows), f = await B.fresh();
        [["TriggerEffectMode", mode], ["TriggerEffectParameters", values], ["TriggerEffectIsValid", valid]].forEach(function (p) {
            var got = f.get(action.$id, p[0]);
            if (got !== p[1]) throw new Error("a fresh connection reads " + p[0] + " " + text(got) + " " + when + ", not " + text(p[1]));
        });
        if (idOf(f.get(action.$id, "TriggerEffectKind")) !== kind.$id) throw new Error("a fresh connection reads a TriggerEffectKind other than " + kind.Display + " " + when);
        var ids = list(f.get(action.$id, "TriggerEffectRows")).map(idOf), want = rows.map(function (r) { return r.$id; });
        if (text(ids) !== text(want)) throw new Error("a fresh connection reads the rows " + text(ids) + " " + when + ", not the page's " + text(want));
        rows.forEach(function (r) {
            if (f.get(r.$id, "Value") !== r.Value) throw new Error("a fresh connection reads " + r.Label + " " + text(f.get(r.$id, "Value")) + " " + when + ", not " + r.Value);
        });
    }

    // A parameter row's write: its Value, the step's values and whether the
    // encoder takes them, on the page with the row's Slider and box at the
    // value and the note (15518) shown only while the encoder refuses
    // them, then on one fresh connection.
    async function paramHolds(i, value, values, valid, how) {
        var l = paramLines()[i], r = l.row;
        await B.waitFor(function () {
            var a = M.byId(action.$id);
            return M.byId(r.$id).Value === value && a.TriggerEffectParameters === values && a.TriggerEffectIsValid === valid
                && +l.slider.value === value && l.box.value === String(value) && shown(pf(fields, 15518)) !== valid;
        }, 8000, r.Label + " to read " + value + ", with the values " + text(values) + ", after " + how);
        var f = await B.fresh();
        [[r.$id, "Value", value], [action.$id, "TriggerEffectParameters", values], [action.$id, "TriggerEffectIsValid", valid]].forEach(function (p) {
            var got = f.get(p[0], p[1]);
            if (got !== p[2]) throw new Error("a fresh connection reads " + (p[0] === r.$id ? r.Label + "'s " : "") + p[1] + " " + text(got) + " after " + how + ", not " + text(p[2]));
        });
    }
    async function rowSlide(i, to, values, valid) {
        var l = paramLines()[i], what = l.row.Label + "'s Slider (15505)";
        await B.slide(l.slider, to, what);
        await paramHolds(i, to, values, valid, what + " moved to " + to);
    }
    async function rowType(i, typed, value, values) {
        var l = paramLines()[i], what = l.row.Label + "'s box (15509)";
        await B.typeThenLeave(l.box, typed, what);
        await paramHolds(i, value, values, true, text(typed) + " was typed in " + what);
    }
    async function rowReset(i, value, values) {
        var l = paramLines()[i], what = l.row.Label + "'s reset (15511)";
        B.click(l.reset, what);
        await paramHolds(i, value, values, true, what);
    }
    // A key pressed on a row's Slider, which the Slider takes from the
    // browser (web/controls/controls.js, the Slider's keys), then the
    // row's write as paramHolds reads it.
    async function rowKey(i, key, value, values) {
        var l = paramLines()[i], what = l.row.Label + "'s Slider (15505)";
        if (!await B.press(l.slider, key, what)) throw new Error(what + " left " + key + " to the browser");
        await paramHolds(i, value, values, true, key + " was pressed on " + what);
    }

    // The messages the page's own connection got for the step since heard
    // began (B.tap). Each change of effect brings the step's kind
    // (MacroItem.cs 4547), which shows the tap was hearing. It brings a
    // rows message when the effect had rows before (before) or has them
    // now, and none from no rows to no rows, since the box sends nothing
    // for a list it sent empty that is still empty (model/Channel.cs,
    // OnCollectionChanged). A second tap then hears one more fresh
    // connection read the graph, and 600 ms more, and no rows message may
    // come. The TriggerEffectIsValid messages in that window, which each
    // rebuild of the rows raises (MacroItem.cs 4652), are counted for the
    // notes.
    async function quietRows(heard, before, what) {
        function count(got, prop) { return got.filter(function (g) { return g.prop === prop; }).length; }
        var got = heard.stop(), kinds = count(got, "TriggerEffectKind"), came = count(got, "TriggerEffectRows");
        var now = list(M.byId(action.$id).TriggerEffectRows).length;
        if (!kinds) throw new Error("the page's own connection got no TriggerEffectKind message after " + what);
        if ((before || now) && !came) throw new Error("the page's own connection got no TriggerEffectRows message after " + what);
        if (!before && !now && came) throw new Error("the page's own connection got " + came + " TriggerEffectRows message(s) after " + what + ", from no rows to no rows");
        var after = B.tap(action.$id, TRIGGER_HEARD), quiet = [];
        try {
            await B.fresh();
            await B.sleep(600);
        } finally {
            quiet = after.stop();
        }
        var more = count(quiet, "TriggerEffectRows");
        if (more) throw new Error("the page's own connection got " + more + " more TriggerEffectRows message(s) after " + what + ", as a fresh connection read the graph");
        return kinds + " kind and " + came + " rows message(s), then " + count(quiet, "TriggerEffectIsValid") + " TriggerEffectIsValid message(s) in the quiet window";
    }
    // A change of effect made by act, which must reach the state
    // triggerHolds checks and be heard as quietRows says.
    async function effectChange(act, mode, values, what, log) {
        var before = list(M.byId(action.$id).TriggerEffectRows).length;
        var heard = B.tap(action.$id, TRIGGER_HEARD);
        try {
            await act();
            await triggerHolds(mode, values, true, "after " + what);
        } catch (e) {
            heard.stop();
            throw e;
        }
        log.push(what + ", " + await quietRows(heard, before, what));
    }
    function pickEffect(mode) {
        return async function () {
            var kind = triggerKind(mode);
            await B.comboPick(pf(fields, 15492), function (o) { return o.textContent === kind.Display; }, "the Effect picker (15492)");
        };
    }
    async function resetEffect() { B.click(pf(fields, 15496), "Effect's reset (15496)"); }

    async function triggerEffect() {
        var c = M.root() && M.root().TriggerEffectCatalog, count = list(c && c.Kinds).length;
        if (count !== 20) throw new Error("the box sent " + count + " effects in TriggerEffectCatalog.Kinds on the page's root, not PadForge's 20 (TriggerEffectCatalog.cs 119-161)");
        await B.waitFor(function () { var n = pf(fields, 15492); return n && n.boxCombo && shown(n.boxCombo.box) && n; }, 4000, "the Effect picker (15492)");
        async function starts(when) {
            var f = await B.fresh();
            TRIGGER_STARTS.forEach(function (p) {
                var got = f.get(action.$id, p[0]);
                if (got !== p[1]) throw new Error("a fresh connection reads " + p[0] + " " + text(got) + " " + when + ", not " + text(p[1]));
            });
        }
        function timeShows() { return shown(pf(fields, 15535)); }
        var feedback = triggerKind(13).Display, weapon = triggerKind(16).Display, heard = [];
        await starts("as the step starts");
        await triggerHolds(13, "3,6", true, "as the step starts");
        if (timeShows()) throw new Error("Time (15535) shows while the effect holds until release");

        await drive(TRIGGER_SIDE);
        await readsBack(action.$id, "TriggerEffectSide", "Left", " after Left was picked");
        await reset(TRIGGER_SIDE);
        await readsBack(action.$id, "TriggerEffectSide", "Right", " after its reset");

        var fb = labels();
        await rowSlide(0, 7, "7,6", true);
        await rowType(1, "12", 8, "7,8");
        await rowReset(0, 3, "3,8");
        await rowReset(1, 6, "3,6");
        // The first row's Slider by its keys, with SmallChange and
        // LargeChange 1 (PadPage.xaml 15505-15506, Slider.cs 127-155):
        // Right and Page Up raise it a step each, End takes it to its most,
        // Down lowers it a step and Home takes it to its least. The encoder
        // takes each value (GameModProtocol.cs 376-378).
        await rowKey(0, "ArrowRight", 4, "4,6");
        await rowKey(0, "PageUp", 5, "5,6");
        await rowKey(0, "End", 9, "9,6");
        await rowKey(0, "ArrowDown", 8, "8,6");
        await rowKey(0, "Home", 0, "0,6");
        await rowReset(0, 3, "3,6");

        await effectChange(pickEffect(16), 16, "3,6,8", weapon + " was picked", heard);
        var wp = labels();
        await rowSlide(0, 7, "7,6,8", false);
        await rowReset(0, 3, "3,6,8");

        await effectChange(pickEffect(0), 0, "", triggerKind(0).Display + " was picked", heard);
        await effectChange(pickEffect(6), 6, "", triggerKind(6).Display + " was picked", heard);
        await effectChange(pickEffect(26), 26, MPV_VALUES, triggerKind(26).Display + " was picked", heard);
        await effectChange(resetEffect, 13, "3,6", "Effect's reset from " + triggerKind(26).Display, heard);
        var kept = rowIds();
        await rowSlide(0, 7, "7,6", true);
        await resetEffect();
        await triggerHolds(13, "3,6", true, "after Effect's reset from an edited " + feedback);
        if (text(rowIds()) !== text(kept)) throw new Error("Effect's reset made " + feedback + "'s rows anew, where PadForge keeps them while the mode stays (MacroItem.cs 4538-4551)");

        refuses(15542, "while the effect holds until release");
        await drive(TRIGGER_HOLD);
        await B.waitFor(timeShows, 4000, "Time (15535) to show with Duration");
        await readsBack(action.$id, "TriggerEffectHold", "Duration", " after Duration was picked");
        await sliderRow(15535, TRIGGER_MS, 2500, 2500);
        await drive(TRIGGER_HOLD_STOPPED);
        await B.waitFor(function () { return !timeShows(); }, 4000, "Time (15535) to hide with UntilStopped");
        await readsBack(action.$id, "TriggerEffectHold", "UntilStopped", " after UntilStopped was picked");
        refuses(15542, "with UntilStopped picked");
        await reset(TRIGGER_HOLD);
        await readsBack(action.$id, "TriggerEffectHold", "UntilRelease", " after its reset");
        if (timeShows()) throw new Error("Time (15535) shows after Holds' reset");
        await starts("as the run leaves the step");

        out.records.push({ line: 15481, check: "TriggerEffectSide \"Right\" to \"Left\", read on a fresh connection, and the control shows it" });
        out.records.push({ line: 15488, check: "TriggerEffectSide \"Left\" back to \"Right\", read on a fresh connection, and the control shows it" });
        out.records.push({
            line: 15492, check: "TriggerEffectMode 13 to 16, 0, 6 and 26 as " + [16, 0, 6, 26].map(function (m) { return triggerKind(m).Display; }).join(", ")
                + " were picked, each read on a fresh connection with its values, its kind and its rows by id, the picker shows it, and the page's own connection got the kind,"
                + " a rows message where the effect had rows or has them and none from no rows to no rows, and no rows message as one more fresh connection read the graph"
        });
        out.records.push({
            line: 15496, check: "TriggerEffectMode 26 back to 13 with the values \"3,6\", and an edited " + feedback
                + "'s \"7,6\" back to \"3,6\" with its rows kept, each read on a fresh connection, and the picker shows " + feedback
        });
        out.records.push({
            line: 15505, check: fb[0] + " 3 to 7 as its Slider moved to 7, the values \"3,6\" to \"7,6\", then 3 to 4, 5, 9, 8 and 0 as the run raised ArrowRight, PageUp, End,"
                + " ArrowDown and Home keydowns on the Slider, each prevented by its handler, and " + weapon + "'s " + wp[0] + " 3 to 7, values the encoder refuses with "
                + wp[1] + " at 6, each read on a fresh connection with the box showing it"
        });
        out.records.push({ line: 15509, check: fb[1] + " 6 to 8 typed as \"12\", the values \"7,6\" to \"7,8\", read on a fresh connection, and the Slider stands at 8" });
        out.records.push({
            line: 15511, check: fb[0] + " 7 back to 3 and " + fb[1] + " 8 back to 6, and " + weapon + "'s " + wp[0]
                + " 7 back to 3, each read on a fresh connection with the Slider and the box showing it"
        });
        out.records.push({ line: 15524, check: "TriggerEffectHold \"UntilRelease\" to \"Duration\", which showed Time, then to \"UntilStopped\", which hid it, each read on a fresh connection, and the control shows it" });
        out.records.push({ line: 15531, check: "TriggerEffectHold \"UntilStopped\" back to \"UntilRelease\", read on a fresh connection, the control shows it, and Time stays hidden" });
        out.notes.push("TriggerEffect: the note (15518) showed while " + weapon + "'s values made no effect, and hid after the reset");
        out.notes.push("TriggerEffect: heard on the page's own connection, " + heard.join("; "));
        out.notes.push("TriggerEffect: with UntilRelease and with UntilStopped picked, the kit refuses a click on Time's hidden reset (15542)");
    }

    // Stop Adaptive Trigger Effect (StepFieldsTriggerEffectStop,
    // 15550-15567): Trigger, as the effect's part has it, goes to Both and
    // back to Right through its reset (SettingResetCommands.cs 1926-1930 at bb59658c8),
    // and the note shows the words of the type's tooltip in the catalog
    // (15563-15565, MacroTypeCatalog.cs 145).
    var STOP_SIDE = { prop: "TriggerEffectSide", pf: 15554, kind: "combo", value: "Both", reset: 15561, def: "Right" };
    async function triggerEffectStop(choice) {
        await B.waitFor(function () { var n = pf(fields, 15554); return n && n.boxCombo && shown(n.boxCombo.box) && n; }, 4000, "the Trigger picker (15554)");
        await B.waitFor(function () {
            return Array.prototype.some.call(fields.querySelectorAll(".macro-actions-note"), function (n) { return shown(n) && n.textContent === choice.Tooltip; });
        }, 4000, "TriggerEffectStop's note to show the catalog's tooltip");
        await readsBack(action.$id, "TriggerEffectSide", "Right", " as the step starts");
        await drive(STOP_SIDE);
        await readsBack(action.$id, "TriggerEffectSide", "Both", " after Both was picked");
        await reset(STOP_SIDE);
        await readsBack(action.$id, "TriggerEffectSide", "Right", " after its reset");
        out.records.push({ line: 15554, check: "TriggerEffectSide \"Right\" to \"Both\", read on a fresh connection, and the control shows it" });
        out.records.push({ line: 15561, check: "TriggerEffectSide \"Both\" back to \"Right\", read on a fresh connection, and the control shows it" });
        out.notes.push("TriggerEffectStop: its note shows the catalog's tooltip");
    }

    async function pickType(t, catalog) {
        var choice = list(catalog.Choices).filter(function (c) { return c && c.Type === t.type; })[0];
        if (!choice) throw new Error("the catalog has no " + t.type);
        await B.comboPick(pf(fields, 16036), function (o) { return o.textContent === choice.Label; }, "the Type picker (16036)");
        await waitValue(action, "Type", t.type, "Type");
        await B.waitFor(function () { return M.byId(action.$id)[t.flag] === true; }, 4000, t.flag);
        return choice;
    }

    // The step the macro holds at i, picked with a press on its head as a
    // person picks it (PadPage.xaml 199-206), and its fields, which the page
    // makes anew as it opens (pages/pad-macro-actions.js, openFields).
    async function openStep(i) {
        var step = list(M.byId(macro.$id).Actions)[i], was = document.querySelector(".macro-actions-step.picked .macro-actions-fields");
        var head = document.querySelectorAll(".macro-actions-step > .macro-actions-step-head")[i];
        if (!step || !head) throw new Error("the macro shows no step " + (i + 1));
        B.reachable(head, "step " + (i + 1) + "'s head");
        var r = head.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
        return B.waitFor(function () {
            var f = document.querySelector(".macro-actions-step.picked .macro-actions-fields");
            return sameObj(M.byId(macro.$id).SelectedAction, step) && f && f !== was && pf(f, 16036) && f;
        }, 8000, "step " + (i + 1) + "'s fields made anew");
    }

    // A second step, which the parts below open so the first one closes.
    async function secondStep() {
        if (list(M.byId(macro.$id).Actions).length > 1) return;
        B.click(await B.waitFor(function () { var b = document.querySelector(".macro-actions-add"); return shown(b) && b; }, 8000, "Add Action"), "Add Action");
        await B.waitFor(function () {
            var m = M.byId(macro.$id), a = list(m && m.Actions);
            return a.length === 2 && sameObj(m.SelectedAction, a[1]) && document.querySelectorAll(".macro-actions-step").length === 2;
        }, 8000, "the second step");
        fields = await openStep(0);
    }

    // A step that holds a type the box's list leaves out (model/PageRoot.cs,
    // CatalogRoot), as one in settings brought from a PC does: the picker
    // shows PadForge's label for it under its category's head
    // (MacroTypeCatalog.cs), its list is one longer, and a second step's is
    // not. A type picked from the list takes it off again, and so does the
    // reset. The type is set through the page's model, since no list
    // offers it.
    async function leftOut(catalog) {
        B.step("a type the list leaves out");
        var offered = list(catalog.Choices), has = new Set(offered.map(function (c) { return c.Type; }));
        var left = list(catalog.AllChoices).filter(function (c) { return c && !has.has(c.Type); });
        if (!left.length) throw new Error("the box sends no type its list leaves out, of " + list(catalog.AllChoices).length);
        var labels = new Set(offered.map(function (c) { return c.Label; }));
        async function listIs(extra, when) {
            await B.waitFor(function () {
                var sel = pf(fields, 16036), opts = Array.prototype.slice.call(sel.querySelectorAll("option"));
                if (opts.length !== offered.length + (extra ? 1 : 0)) return false;
                if (!extra) return opts.every(function (o) { return labels.has(o.textContent); }) && sel.selectedIndex >= 0;
                var at = opts[sel.selectedIndex];
                return !!at && at.textContent === extra.Label && at.parentNode.label === extra.Category && B.comboShows(sel) === extra.Label;
            }, 4000, "the Type picker (16036) to " + (extra ? "show " + text(extra.Label) + " and hold it beside the list" : "hold the box's list alone") + " " + when);
        }
        async function hold(c) {
            M.set(action, "Type", c.Type);
            await waitValue(action, "Type", c.Type, "Type");
            await listIs(c, "with " + c.Type + " on the step");
        }
        await listIs(null, "before");
        for (var i = 0; i < left.length; i++) await hold(left[i]);
        var first = left[0], f = await B.fresh();
        await hold(first);
        f = await B.fresh();
        if (f.get(action.$id, "Type") !== first.Type) throw new Error("a fresh connection reads Type " + text(f.get(action.$id, "Type")));
        await secondStep();
        await listIs(first, "after the step was closed and opened");
        fields = await openStep(1);
        await listIs(null, "on the second step");
        fields = await openStep(0);
        await listIs(first, "back on the first step");
        var other = offered.filter(function (c) { return c.Type === "Delay"; })[0];
        await B.comboPick(pf(fields, 16036), function (o) { return o.textContent === other.Label; }, "the Type picker (16036)");
        await waitValue(action, "Type", other.Type, "Type");
        await listIs(null, "with Delay picked");
        await hold(first);
        B.click(pf(fields, 16063), "the Type reset (16063)");
        await waitValue(action, "Type", "ButtonPress", "Type");
        await listIs(null, "after the reset");
        f = await B.fresh();
        if (f.get(action.$id, "Type") !== "ButtonPress") throw new Error("a fresh connection reads Type " + text(f.get(action.$id, "Type")) + " after the reset");
        out.records.push({
            line: 16036, check: "a step holding a type the box's list leaves out shows PadForge's label for it under its category, for each of "
                + left.length + " types from " + text(first.Label) + " on. Its list is one longer than the " + offered.length
                + " the box offers, a second step's is not, and a type picked from the list takes it off again"
        });
        out.records.push({ line: 16063, check: "Type " + text(first.Type) + ", a type the list leaves out, back to \"ButtonPress\", read on a fresh connection" });
    }

    // The lists PadForge works out on each read and raises no change for,
    // so the page holds what came with the object until it asks again, as
    // it does where WPF reads them: a Disconnect Controller step's devices
    // (MacroItem.cs 5520-5556), a Profile Shortcut step's names (4927-4929)
    // and a Device Connection variable's devices (8478-8510). Each is
    // changed on the box first and must still read as it was on the page,
    // then the step or the variable is made again and must show the change.
    var PROFILE = "#page-check read again";
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function profileMade() { return list(settings() && settings().ProfileItems).filter(function (p) { return p && p.Name === PROFILE; })[0] || null; }
    function deviceOf(v, member) { return list(M.byId(v.$id)[member]).filter(function (o) { return o && o.Guid === FAKE; })[0] || null; }
    async function readAgain(catalog) {
        B.step("the lists read again");
        await secondStep();
        // The devices of Specific Device. The saved one is no known device,
        // so PadForge lists its ID (5540-5553).
        await pickType({ type: "DisconnectController", flag: "IsDisconnectControllerType" }, catalog);
        M.set(action, "DisconnectTarget", "SpecificDevice");
        await waitValue(action, "IsDisconnectSpecificDevice", true, "Specific Device");
        M.set(action, "DisconnectDeviceGuid", FAKE);
        await waitValue(action, "DisconnectDeviceGuid", FAKE, "DisconnectDeviceGuid");
        await B.sleep(500);
        var stale = [!deviceOf(action, "DisconnectDeviceOptions")];
        fields = await openStep(1);
        fields = await openStep(0);
        var device = await B.waitFor(function () { return deviceOf(action, "DisconnectDeviceOptions"); }, 4000, "the saved device in the step's list");
        await B.waitFor(function () { return B.comboShows(pf(fields, 14290)) === device.Name; }, 4000, "the device picker (14290) to show the saved device");
        B.click(pf(fields, 14294), "the device's reset (14294)");
        await waitValue(action, "DisconnectDeviceGuid", EMPTY, "DisconnectDeviceGuid");
        await B.waitFor(function () { return B.comboShows(pf(fields, 14290)) === ""; }, 4000, "the device picker (14290) to show none");
        await B.comboPick(pf(fields, 14290), function (o) { return o.textContent === device.Name; }, "the device picker (14290)");
        await waitValue(action, "DisconnectDeviceGuid", FAKE, "DisconnectDeviceGuid");
        var f = await B.fresh();
        if (f.get(action.$id, "DisconnectDeviceGuid") !== FAKE) throw new Error("a fresh connection reads DisconnectDeviceGuid " + text(f.get(action.$id, "DisconnectDeviceGuid")));
        await B.waitFor(function () { return B.comboShows(pf(fields, 14290)) === device.Name; }, 4000, "the device picker (14290) to show the pick");
        out.records.push({
            line: 14290, check: "DisconnectDeviceGuid " + text(EMPTY) + " to " + text(FAKE) + ", picked from the step's list and read on a fresh connection. "
                + "The device is a made-up one the step held, which the list holds once the step is opened again"
        });

        // A profile's name, made while the step is open.
        await pickType({ type: "ProfileShortcut", flag: "IsProfileShortcutType" }, catalog);
        function names() { return list(M.byId(action.$id).ProfileShortcutChoices).map(String); }
        var before = names();
        M.invoke(settings(), "NewProfileCommand");
        var dialog = await B.waitFor(function () { return settings().ProfileDialog; }, 8000, "New Profile");
        M.invoke(dialog, "SaveButton_Click", { NameBoxText: PROFILE, ExecutablePaths: [], PollingRateBoxSelectedIndex: 0, PollingCustomBoxText: "", CustomPollingHz: null });
        await B.waitFor(function () { return !settings().ProfileDialog && !document.querySelector(".pr-dialog") && profileMade(); }, 8000, "the run's profile");
        await B.sleep(500);
        stale.push(text(names()) === text(before));
        fields = await openStep(1);
        fields = await openStep(0);
        await B.waitFor(function () { return names().indexOf(PROFILE) >= 0; }, 4000, "the run's profile among the step's names");
        var input = pf(fields, 14972).querySelector("input"), nameWhat = "the name box (14972)";
        await B.waitFor(function () { return text(list(input.comboItems)) === text(names()); }, 4000, nameWhat + " to offer the names");
        var kept = await B.editComboPick(input, names().indexOf(PROFILE), nameWhat);
        if (kept !== PROFILE) throw new Error(nameWhat + " picked another name");
        await waitValue(action, "ProfileShortcutName", PROFILE, "ProfileShortcutName");
        f = await B.fresh();
        if (f.get(action.$id, "ProfileShortcutName") !== PROFILE) throw new Error("a fresh connection reads another ProfileShortcutName");
        await nameListSide(pf(fields, 14972), input, nameWhat);
        await waitValue(action, "ProfileShortcutName", PROFILE, "ProfileShortcutName after its list was opened and closed");
        out.records.push({
            line: 14972, check: "ProfileShortcutName \"\" to a profile's name, a profile made while the step was open, picked from the box's list once the step was opened again, and read on a fresh connection"
        });
        M.invoke(settings(), "DeleteProfileCommand", profileMade());
        await B.waitFor(function () { return !profileMade(); }, 8000, "the run's profile to go");

        // A variable's devices.
        var mode = M.byId(macro.$id).TriggerMode;
        M.set(macro, "TriggerMode", "CustomExpression");
        await waitValue(macro, "IsCustomExpressionMode", true, "the custom expression");
        var add = await B.waitFor(function () { var b = document.querySelector(".macros-add-var"); return shown(b) && b; }, 5000, "Add Variable");
        function vars() { return list(M.byId(macro.$id).TriggerExpressionVariables); }
        async function addVariable() {
            var n = vars().length;
            B.click(add, "Add Variable");
            await B.waitFor(function () { return vars().length === n + 1 && document.querySelectorAll(".macros-var").length === n + 1; }, 5000, "variable " + (n + 1) + "'s row");
        }
        var at = vars().length;
        await addVariable();
        var v = vars()[at];
        M.set(v, "Source", "DeviceConnection");
        await waitValue(v, "Source", "DeviceConnection", "the variable's source");
        M.set(v, "DeviceGuid", FAKE);
        await waitValue(v, "DeviceGuid", FAKE, "the variable's device");
        await B.sleep(500);
        stale.push(!deviceOf(v, "ConnectionDeviceOptions"));
        function devicePick() {
            var row = document.querySelectorAll(".macros-var")[at];
            return Array.prototype.filter.call(row.querySelectorAll("select.macros-var-pick"), function (s) { return s.boxCombo && shown(s.boxCombo.box); })[1];
        }
        await addVariable();
        var listed = await B.waitFor(function () { return deviceOf(v, "ConnectionDeviceOptions"); }, 4000, "the saved device in the variable's list");
        await B.waitFor(function () { return B.comboShows(devicePick()) === listed.Name; }, 4000, "the variable's device picker (14161) to show the saved device");
        var resets = Array.prototype.filter.call(document.querySelectorAll(".macros-var")[at].querySelectorAll(".macros-var-reset"), shown);
        B.click(resets[1], "the variable's device reset");
        await waitValue(v, "DeviceGuid", EMPTY, "the variable's device");
        await B.comboPick(devicePick(), function (o) { return o.textContent === listed.Name; }, "the variable's device picker (14161)");
        await waitValue(v, "DeviceGuid", FAKE, "the variable's device");
        f = await B.fresh();
        if (f.get(v.$id, "DeviceGuid") !== FAKE) throw new Error("a fresh connection reads DeviceGuid " + text(f.get(v.$id, "DeviceGuid")));
        out.records.push({
            line: 14161, check: "DeviceGuid " + text(EMPTY) + " to " + text(FAKE) + ", picked from the variable's list and read on a fresh connection. "
                + "The device is a made-up one the variable held, which the list holds once its row is made again"
        });

        // A variable on Game Telemetry (14135-14144): its picker lists the
        // twelve standard channels, no custom format adding any here, shows
        // the one a new variable holds, and a pick writes the channel.
        at = vars().length;
        await addVariable();
        v = vars()[at];
        M.set(v, "Source", "GameTelemetry");
        await waitValue(v, "Source", "GameTelemetry", "the variable's source");
        var channels = await B.waitFor(function () { return devicePick(); }, 4000, "the telemetry picker (14138)");
        if (channels.options.length !== 12) throw new Error("the telemetry picker (14138) lists " + channels.options.length + " channels, not 12");
        var seeded = M.byId(v.$id).TelemetryOption;
        if (seeded.Channel !== "SpeedKmh" || B.comboShows(channels) !== seeded.Display) throw new Error("the telemetry picker (14138) shows " + text(B.comboShows(channels)) + " for a new variable");
        var rpm = list(M.root().TelemetryChannelOptions).filter(function (o) { return o.Channel === "Rpm"; })[0];
        await B.comboPick(channels, function (o) { return o.textContent === rpm.Display; }, "the telemetry picker (14138)");
        await waitValue(v, "TelemetryChannel", "Rpm", "the variable's telemetry channel");
        await B.waitFor(function () { return B.comboShows(devicePick()) === rpm.Display; }, 4000, "the telemetry picker (14138) to show the pick");
        f = await B.fresh();
        if (f.get(v.$id, "TelemetryChannel") !== "Rpm") throw new Error("a fresh connection reads TelemetryChannel " + text(f.get(v.$id, "TelemetryChannel")));
        out.records.push({ line: 14138, check: "TelemetryChannel \"SpeedKmh\" to \"Rpm\", picked from the variable's list of twelve and read on a fresh connection" });

        M.set(macro, "TriggerMode", mode);
        await waitValue(macro, "TriggerMode", mode, "the trigger mode");
        if (stale.indexOf(false) >= 0) throw new Error("the page held the new list before anything was made again: " + text(stale));
        out.notes.push("the page held each of the three lists as it was until the step or the variable was made again");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        pad = padOf(root);
        if (!pad) {
            if (slot !== 1 || list(root.Pads).length) throw new Error("slot " + slot + " is not listed");
            B.step("slot 1");
            M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
            pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
            madeSlot = true;
            root = M.root();
            location.hash = "#/pad/" + slot;
        }
        out.notes.push(madeSlot ? "the run made the slot" : "the slot was there");
        var catalog = root.MacroTypeCatalog;
        if (!catalog || !list(catalog.Choices).length) throw new Error("the box sent no MacroTypeCatalog");
        var before = list(pad.Macros);
        if (before.length !== baseline)
            throw new Error("slot " + slot + " holds " + before.length + " macros, not " + baseline
                + ". A run may have left its macro behind: look for one named " + text(NAME));

        // Macros & Menus, the sixth section (pages/pad.js SECTIONS), and the
        // macros' part (pages/pad-macros.js, TabMacros).
        B.step("the section");
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[5];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "the Macros & Menus section");
        var part = await B.waitFor(function () { var p = document.querySelector(".macros-list-switch"); return shown(p) && p; }, 5000, "the macros' part switch");
        if (part.getAttribute("aria-checked") !== "true") B.click(part, "the macros' part switch");

        // New Macro (13490): AddMacroCommand adds a macro and picks it
        // (PadViewModel.cs 6331-6345 at bb59658c8).
        B.step("New Macro");
        var known = new Set(before.map(function (m) { return m.$id; }));
        B.click(await B.waitFor(function () { var b = document.querySelector(".macros-list-add"); return shown(b) && b; }, 5000, "New Macro"), "New Macro");
        macro = await B.waitFor(function () {
            var p = M.byId(pad.$id), s = p && p.SelectedMacro;
            return list(p.Macros).length === baseline + 1 && s && typeof s === "object" && !known.has(s.$id) && s;
        }, 8000, "the new macro");
        M.set(macro, "Name", NAME);
        await waitValue(macro, "Name", NAME, "the macro's name");

        // Add Action (16192): AddActionCommand adds a step and picks it
        // (MacroItem.cs 2840-2846).
        B.step("Add Action");
        B.click(await B.waitFor(function () { var b = document.querySelector(".macro-actions-add"); return shown(b) && b; }, 8000, "Add Action"), "Add Action");
        action = await B.waitFor(function () {
            var m = M.byId(macro.$id), a = list(m && m.Actions)[0];
            return list(m.Actions).length === 1 && sameObj(m.SelectedAction, a) && a;
        }, 8000, "the new step");
        fields = await B.waitFor(function () { var f = document.querySelector(".macro-actions-step.picked .macro-actions-fields"); return f && pf(f, 16036) && f; }, 8000, "the step's fields");
        var start = await B.fresh();
        if (list(start.get(pad.$id, "Macros")).length !== baseline + 1) throw new Error("a fresh connection does not see the new macro");
        if (list(start.get(macro.$id, "Actions")).length !== 1) throw new Error("a fresh connection does not see the new step");
        var startType = start.get(action.$id, "Type");
        out.records.push({ line: 13490, check: "the slot's macros " + baseline + " to " + (baseline + 1) + ", read on a fresh connection" });
        out.records.push({ line: 16192, check: "the new macro's steps 0 to 1, read on a fresh connection" });

        var typed = [];
        for (var ti = 0; ti < TYPES.length; ti++) {
            var t = TYPES[ti];
            if (args.only && args.only.indexOf(t.type) < 0) continue;
            B.step(t.type);
            // A part with Device and Axis rows asks for their lists as it is
            // made, at the switch or at the row that shows it, so the page's
            // calls are heard from before the switch (sourcePickers).
            if (t.sources) built = B.asks(SOURCE_CALLS);
            var choice = await pickType(t, catalog);
            if (t.note) {
                // A note of the box's words: the catalog's tooltip for the
                // type, which the part's TextBlock shows (PadPage.xaml
                // 14384-14386, 14394-14396, 14404-14406 and 15255-15257).
                // The two rumble stops' TextBlock shows RumbleStopEditorBody
                // (15469-15471), the same words (MacroItem.cs 3221-3223,
                // MacroTypeCatalog.cs 141 and 143).
                await B.waitFor(function () {
                    return Array.prototype.some.call(fields.querySelectorAll(".macro-actions-note"), function (n) {
                        return shown(n) && n.textContent === choice.Tooltip;
                    });
                }, 4000, t.type + "'s note");
                out.notes.push(t.type + ": its note shows the catalog's tooltip");
                continue;
            }
            if (t.run) {
                await t.run(choice);
                var ran = await B.fresh();
                if (ran.get(action.$id, "Type") !== t.type) throw new Error("a fresh connection reads Type " + text(ran.get(action.$id, "Type")));
                typed.push(t.type);
                continue;
            }
            if (t.type === "DisconnectController") {
                var offered = list(M.byId(action.$id).DisconnectDeviceOptions).length;
                out.skipped.push({
                    line: 14290, why: offered === 0
                        ? "the box offers no device on a Bluetooth path, so the device list is empty"
                        : "this script does not pick from the device list"
                });
            }
            if (t.gate) {
                // Before the row that shows them is written, the gated
                // rows are not built yet, or built and hidden.
                t.gate.pf.forEach(function (line) {
                    if (shown(seen(fields, line))) throw new Error("the row of " + line + " shows before " + t.gate.by + " is on");
                });
            }
            var heard = t.type === "DisconnectController" ? await B.listen(action.$id, WATCH) : null;
            var tapped = t.type === "DisconnectController" ? B.tap(action.$id, WATCH) : null;
            for (var ri = 0; ri < t.rows.length; ri++) {
                var r = t.rows[ri];
                if (r.opens) opensHidden(r, "before " + r.prop + " is " + setTo(r));
                await drive(r);
                if (r.opens) await opensShow(r);
            }
            if (t.type === "DisconnectController") {
                // The device row shows while the target is one device
                // (PadPage.xaml 14288, IsDisconnectSpecificDevice).
                await rowFollows(true, "Specific Device");
                frames(tapped.stop(), heard.stop(), "the target set to Specific Device and the made-up device saved");
            }
            if (t.gate) out.notes.push(t.type + ": the rows of " + t.gate.pf.join(" and ") + " were hidden before " + t.gate.by + " was on, and took their writes once it was");
            var set = await B.fresh();
            if (set.get(action.$id, "Type") !== t.type) throw new Error("a fresh connection reads Type " + text(set.get(action.$id, "Type")));
            t.rows.forEach(function (row) {
                var got = set.get(action.$id, row.prop);
                if (got !== row.value) throw new Error("a fresh connection reads " + row.prop + " " + text(got) + ", not " + text(row.value));
            });
            if (t.after || t.sources) {
                B.step(t.type + "'s further rows");
                if (t.after) await t.after();
                if (t.sources) {
                    var made = built.stop();
                    built = null;
                    await sourcePickers(t.sources, made);
                }
            }
            if (t.type === "DisconnectController") {
                // DisconnectDeviceOptions is worked out on each read and
                // keeps a saved device that is not connected (MacroItem.cs
                // 5520-5556). It raises a change when Type changes (3070),
                // not when DisconnectDeviceGuid does (5515-5516), so the
                // page holds the list as it was last sent.
                var guids = function (v) { return list(v).map(function (o) { return o && o.Guid; }).sort().join(","); };
                var onPage = guids(M.byId(action.$id).DisconnectDeviceOptions);
                var onBox = guids(list(set.obj(action.$id).DisconnectDeviceOptions).map(function (o) { return o && o.$ref !== undefined ? set.obj(o.$ref) : o; }));
                out.notes.push("DisconnectDeviceOptions with the made-up device saved: the page holds [" + onPage + "], a fresh connection reads [" + onBox + "]");
            }
            // The last row first: the device row shows only while the
            // target is one device (PadPage.xaml 14288), so its reset is
            // clicked before the target's.
            heard = t.type === "DisconnectController" ? await B.listen(action.$id, WATCH) : null;
            tapped = t.type === "DisconnectController" ? B.tap(action.$id, WATCH) : null;
            for (var rj = t.rows.length - 1; rj >= 0; rj--) {
                var rr = t.rows[rj];
                await reset(rr);
                if (rr.opens) await opensHide(rr);
            }
            if (t.type === "DisconnectController") {
                await rowFollows(false, "Triggering Device");
                frames(tapped.stop(), heard.stop(), "the device's reset, then the target's");
                // The kit must refuse a click on a control the page hides.
                var refused = false;
                try { B.reachable(pf(fields, 14294), "the device's reset (14294)", { noScroll: true }); } catch (e) { refused = true; }
                if (!refused) throw new Error("the kit would click the hidden device reset (14294)");
                out.notes.push("with the device row hidden, the kit refuses a click on its reset (14294)");
            }
            if (t.gate) {
                await B.waitFor(function () {
                    return t.gate.pf.every(function (line) { return !shown(seen(fields, line)); });
                }, 4000, "the rows of " + t.gate.pf.join(" and ") + " to hide with " + t.gate.by + " off");
                var barred = false;
                try { B.reachable(pf(fields, t.gate.refuse), "the hidden reset (" + t.gate.refuse + ")", { noScroll: true }); } catch (e) { barred = true; }
                if (!barred) throw new Error("the kit would click the hidden reset (" + t.gate.refuse + ")");
                out.notes.push(t.type + ": with " + t.gate.by + " off again, the rows of " + t.gate.pf.join(" and ")
                    + " hid, and the kit refuses a click on the hidden reset (" + t.gate.refuse + ")");
            }
            var back = await B.fresh();
            t.rows.forEach(function (row) {
                var got = back.get(action.$id, row.prop);
                if (got !== row.def) throw new Error("a fresh connection reads " + row.prop + " " + text(got) + " after its reset, not " + text(row.def));
            });
            t.rows.forEach(function (row) {
                if (row.pf) out.records.push({ line: row.pf, check: row.prop + " " + text(row.def) + " to " + text(row.value) + ", read on a fresh connection, and the control shows it" });
                out.records.push({
                    line: row.reset, check: row.prop + " " + text(row.value) + " back to " + text(row.def) + ", read on a fresh connection"
                        + (row.pf ? ", and the control shows it" : ", the value set through the page's model first")
                });
            });
            typed.push(t.type);
        }
        if (typed.length) {
            out.records.push({ line: 16036, check: "Type " + text(startType) + " to " + typed.map(text).join(", ") + ", each read on a fresh connection" });
        }

        if (!args.only || args.only.indexOf("LeftOut") >= 0) await leftOut(catalog);
        if (!args.only || args.only.indexOf("ReadAgain") >= 0) await readAgain(catalog);

        // The Type row's reset (16063) puts ButtonPress back.
        B.step("the Type reset");
        var now = M.byId(action.$id).Type;
        if (now !== "ButtonPress") {
            B.click(pf(fields, 16063), "the Type reset (16063)");
            await waitValue(action, "Type", "ButtonPress", "Type");
            var end = await B.fresh();
            if (end.get(action.$id, "Type") !== "ButtonPress") throw new Error("a fresh connection reads Type " + text(end.get(action.$id, "Type")) + " after its reset");
            out.records.push({ line: 16063, check: "Type " + text(now) + " back to \"ButtonPress\", read on a fresh connection" });
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (built) built.stop();
        // An open ComboBox list closes on a press outside it
        // (controls/controls.js, kinds.ComboBox outside).
        if (document.querySelector(".ui-combo-popup")) document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        if (profileMade()) {
            M.invoke(settings(), "DeleteProfileCommand", profileMade());
            await B.waitFor(function () { return !profileMade(); }, 8000, "the run's profile to go").catch(function (e) {
                out.ok = false;
                out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
            });
        }
        if (macro && pad) {
            try {
                var p = M.byId(pad.$id);
                if (!sameObj(p.SelectedMacro, macro)) {
                    M.set(p, "SelectedMacro", macro);
                    await B.waitFor(function () { return sameObj(M.byId(pad.$id).SelectedMacro, macro); }, 5000, "the test macro to be picked");
                }
                M.invoke(M.byId(pad.$id), "RemoveMacroCommand");
                await B.waitFor(function () { return list(M.byId(pad.$id).Macros).length === baseline; }, 8000, "the test macro's removal");
                var after = await B.fresh();
                if (list(after.get(pad.$id, "Macros")).length !== baseline) throw new Error("a fresh connection still sees the test macro");
                out.notes.push("the test macro was removed, and a fresh connection reads " + baseline + " macros on slot " + slot);
            } catch (e) {
                out.ok = false;
                out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
            }
        }
        if (madeSlot) {
            try {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: slot - 1 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
                var f3 = await B.fresh();
                out.notes.push("clean-up: a fresh connection lists " + list((f3.obj(M.root().$id) || {}).Pads).length + " pads");
                location.hash = startHash;
            } catch (e) {
                out.ok = false;
                out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
            }
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
