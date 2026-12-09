// Runs on a box the macro step fields the page has ported from PadPage.xaml's
// StepFields (16031-16144). box-click.py loads it after kit.js. The run makes
// a macro with New Macro and a step with Add Action, picks each part's type
// through the step's Type picker, writes each field as a person writes it,
// puts it back with its reset, and reads each value on a fresh connection.
// The macro is removed at the end, whatever happened before.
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
    // show runs its own steps (run). Controls that write a member a row
    // writes too run their own steps once the type's rows are written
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
        // The cursor steps (MacroItem.cs 3237-3252). The box finds no
        // monitor: the stand-in's MonitorFromPoint returns none (winshim.c
        // 994-1007). So a value passes the setters' screen clamps, and only
        // the floor at 0 holds (MacroItem.cs 7075-7107). A fresh step is
        // seeded at the monitor's center only when one is found
        // (3094-3111), so the pin and the target must read 0 after the
        // switch (unseeded). The resets that put back the center do nothing
        // then (SettingResetCommands.cs 1776-1784 and 1866-1874). Such a
        // reset (center) is not clicked, and its value is typed back.
        {
            type: "MouseRecenter", flag: "IsMouseRecenterType", rows: [
                { prop: "CursorRecenterMode", pf: 14413, kind: "combo", value: "YOnly", reset: 14421, def: "XAndY" }
            ]
        },
        {
            type: "MouseFixPosition", flag: "IsMouseFixPositionType", caveat: 14441, unseeded: ["CursorPinX", "CursorPinY"], rows: [
                { prop: "CursorPinMode", pf: 14429, kind: "combo", value: "XOnly", reset: 14437, def: "XAndY" },
                { prop: "CursorPinX", pf: 14441, kind: "text", typed: "640", value: 640, shows: "640", reset: 14442, def: 0, defShows: "0", center: true },
                { prop: "CursorPinY", pf: 14446, kind: "text", typed: "360", value: 360, shows: "360", reset: 14447, def: 0, defShows: "0", center: true }
            ]
        },
        {
            type: "MouseLimitRegion", flag: "IsMouseLimitRegionType", caveat: 14471, rows: [
                { prop: "CursorClampMode", pf: 14459, kind: "combo", value: "YOnly", reset: 14467, def: "XAndY" },
                { prop: "CursorClampInsetX", pf: 14471, kind: "text", typed: "-5", value: 0, shows: "0", reset: 14472, def: 50, defShows: "50" },
                { prop: "CursorClampInsetY", pf: 14476, kind: "text", typed: "120", value: 120, shows: "120", reset: 14477, def: 50, defShows: "50" },
                { prop: "CursorClampOffsetX", pf: 14481, kind: "text", typed: "-40", value: -40, shows: "-40", reset: 14482, def: 0, defShows: "0" },
                { prop: "CursorClampOffsetY", pf: 14486, kind: "text", typed: "25", value: 25, shows: "25", reset: 14487, def: 0, defShows: "0" }
            ]
        },
        {
            type: "MoveMouseToScreenPosition", flag: "IsMoveMouseToScreenPositionType", caveat: 14499, unseeded: ["MouseX", "MouseY"], rows: [
                { prop: "MouseX", pf: 14499, kind: "text", typed: "800", value: 800, shows: "800", reset: 14500, def: 0, defShows: "0", center: true },
                { prop: "MouseY", pf: 14504, kind: "text", typed: "450", value: 450, shows: "450", reset: 14505, def: 0, defShows: "0", center: true }
            ]
        },
        {
            type: "MouseNudge", flag: "IsMouseNudgeType", caveat: 14524, rows: [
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
        // Colors (StepFieldsSetKeyColors, 14757 on) is not ported yet: the
        // run makes the step and notes the form its key picker takes
        // (keyTargetForm).
        { type: "SetChromaColor", flag: "IsSetChromaColorType", run: chromaColor },
        { type: "SetKeyColors", flag: "IsSetKeyColorsType", run: keyTargetForm },
        // Mouse Move (StepFieldsMouseMove, 15924-16008). The source axis row
        // shows while the virtual controller is the source and the device
        // rows while the assigned devices are (MacroItem.cs 3581-3585), so
        // Axis From is written last: it opens the device rows and closes the
        // axis row. The setter holds Sensitivity to 1 through 100
        // (6525-6533), and the resets put back OutputController, None, 10
        // and false (SettingResetCommands.cs 1741-1748, 1821-1823 and
        // 1861-1863). None is no item of the axis picker, which then shows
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

    var pad = null, macro = null, action = null, fields = null, built = null;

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

    // A center reset is not clicked on a box with no monitor, where it does
    // nothing: the value is typed back, and the reset is listed as skipped.
    async function typeBack(row) {
        var what = row.prop + "'s control (" + row.pf + ")";
        var node = pf(fields, row.pf);
        await B.typeThenLeave(node, row.defShows, what);
        await waitValue(action, row.prop, row.def, row.prop);
        await B.waitFor(function () { return controlShows(row, node) === row.defShows; }, 4000,
            what + " to show " + text(row.defShows) + " after it was typed back");
        out.skipped.push({
            line: row.reset, why: "not clicked: the box finds no monitor, and ResetSetting puts " + row.prop
                + " back at the monitor's center only when it finds one (SettingResetCommands.cs 1776-1784 and 1866-1874)"
        });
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
        out.notes.push(o.what + " (" + o.pf.join(", ") + ") were hidden before " + row.prop + " was " + setTo(row) + ", and showed"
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

    // The button grid (PadPage.xaml 14673-14686), a box for each of
    // ButtonOptions in its order. A box writes its option's IsChecked, and
    // the setter sets or clears the option's bit of ButtonFlags
    // (MacroItem.cs 8624-8635). The first two boxes are checked, so the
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
            B.click(boxes[at], what);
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
        B.click(boxes[0], opts[0].Label + "'s box (14681)");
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
    // DropDownOpened (PadPage.xaml.cs 6472-6551). The page asks the box to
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
    // drawn and not clicked.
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
        var a = M.byId(action.$id);
        if (a.SourceDeviceGuid !== EMPTY || a.SourceDeviceAxisIndex !== -1)
            throw new Error("the step starts with SourceDeviceGuid " + text(a.SourceDeviceGuid) + " and SourceDeviceAxisIndex " + text(a.SourceDeviceAxisIndex));
        SOURCE_CALLS.forEach(function (c) {
            if (!made.some(function (g) { return onStep(g, c); })) throw new Error("the page sent no " + c + " on the pad for the step as the part was made");
        });
        var devs = await listed(dev, "Devices", "ResolvedName", devWhat, "the devices of slot " + slot + " for " + devWhat);
        if (held("Axes").length || axis.options.length) throw new Error(axisWhat + " lists axes with no device picked");
        out.notes.push("as the part was made, the page sent " + SOURCE_CALLS.join(" and ") + " on the pad with the step, heard on its own model, and "
            + devWhat + " listed the " + devs.length + " device(s) the box found for slot " + slot + " ("
            + devs.map(function (d) { return d.ResolvedName; }).join(", ") + ") before any list opened");
        var heard = B.asks(SOURCE_CALLS), d = devs[0], axs, x;
        try {
            await B.comboPick(dev, function (o) { return o.index === 0; }, devWhat);
            await value("SourceDeviceGuid", d.InstanceGuid, dev, d.ResolvedName, "");
            axs = await listed(axis, "Axes", "DisplayName", axisWhat, d.ResolvedName + "'s axes for " + axisWhat);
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
        await value("SourceDeviceGuid", d.InstanceGuid, dev, d.ResolvedName, " the second time");
        await listed(axis, "Axes", "DisplayName", axisWhat, d.ResolvedName + "'s axes again for " + axisWhat);
        await B.comboPick(axis, function (o) { return o.index === 0; }, axisWhat);
        await value("SourceDeviceAxisIndex", x.InputIndex, axis, x.DisplayName, " the second time");
        B.click(pf(fields, L.clear), "Clear (" + L.clear + ")");
        await value("SourceDeviceGuid", EMPTY, dev, "", " after Clear");
        await value("SourceDeviceAxisIndex", -1, axis, "", " after Clear");
        await readBoth(EMPTY, -1, " after Clear");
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
        out.records.push({
            line: L.device, check: "SourceDeviceGuid " + text(EMPTY) + " to the InstanceGuid of " + d.ResolvedName + ", picked from the " + devs.length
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

    // Mouse Move's Sensitivity Slider (15991-15994), once the rows are
    // written, moved as the browser reports a move: to 37.25, then back to
    // the 100 its box (15995) left, so the reset (15996) is clicked from the
    // value the rows left. Each value is read on a fresh connection, with
    // the box showing it as F0 (pages/pad-kit.js, fixedF): 37, then 100.
    // 37.25 is exact as a float, MouseSensitivity's type (MacroItem.cs 6525).
    async function sensitivitySlider() {
        var what = "the Sensitivity slider (15991)", slider = pf(fields, 15991), box = pf(fields, 15995);
        var from = M.byId(action.$id).MouseSensitivity;
        if (from !== 100) throw new Error("MouseSensitivity reads " + text(from) + " before the slider moves, not the 100 its box left");
        var moves = [[37.25, "37"], [100, "100"]];
        for (var i = 0; i < moves.length; i++) {
            var v = moves[i][0], shows = moves[i][1];
            await B.slide(slider, v, what);
            await waitValue(action, "MouseSensitivity", v, "MouseSensitivity");
            await B.waitFor(function () { return box.value === shows && +slider.value === v; }, 4000, what + " and its box to show " + v);
            var f = await B.fresh();
            if (f.get(action.$id, "MouseSensitivity") !== v) throw new Error("a fresh connection reads MouseSensitivity " + text(f.get(action.$id, "MouseSensitivity")) + ", not " + v);
        }
        out.records.push({ line: 15991, check: "MouseSensitivity 100 to 37.25 and back to 100, each read on a fresh connection, and the box beside it shows 37, then 100" });
    }

    // Set Chroma Color's picker (14732). A new step's LightbarR, LightbarG
    // and LightbarB are 255 each (MacroItem.cs 4335-4366), and the picker
    // opens on that white with its hue bar at 300, since Red binds before
    // Blue's default of 255 (ColorPickerControl.xaml.cs 31-42 and 89-97,
    // controls/controls.js). A drag on the square from 40, 160 to 150, 50
    // sets saturation and value to 0.75 at that hue, 191, 48, 191, and a
    // press on the strip at 100 sets the hue to 180, 48, 191, 191 (130-138,
    // 169-176 and 244-265). Each is read on a fresh connection, with the
    // swatch (14737) in the color and the marks where the pointer put them:
    // the ring 7 before and over its point, the bar 1.5 over its own, each
    // rounded as the layout rounds it. The color has no reset, so it goes
    // back to white through the page's model, as a value from elsewhere:
    // the marks follow it byte by byte, and the bar comes to rest at 60,
    // the hue of 255, 255, 191.
    function snapped(v) {
        var d = window.devicePixelRatio || 1, x = v * d, f = Math.floor(x);
        return (Math.abs(x - f - 0.5) < 1e-6 ? (f % 2 === 0 ? f : f + 1) : Math.round(x)) / d;
    }
    async function chromaColor() {
        var what = "the color picker (14732)";
        var picker = await B.waitFor(function () { var p = pf(fields, 14732); return p && p.boxColor && shown(p) && p; }, 4000, what);
        var sv = picker.querySelector(".ui-color-sv"), strip = picker.querySelector(".ui-color-strip");
        var ring = picker.querySelector(".ui-color-ring"), bar = picker.querySelector(".ui-color-bar");
        var swatch = picker.parentNode.querySelector(".macro-actions-swatch");
        if (!sv || !strip || !ring || !bar || !swatch) throw new Error("the picker or its swatch is missing a part");
        var hint = picker.parentNode.querySelector(".macro-actions-note");
        if (!shown(hint) || hint.textContent.indexOf("Razer") < 0) throw new Error("Set Chroma Color's hint does not show");
        var members = ["LightbarR", "LightbarG", "LightbarB"];
        function bytes() { var a = M.byId(action.$id); return members.map(function (m) { return a[m]; }); }
        function marks() { return [parseFloat(ring.style.left), parseFloat(ring.style.top), parseFloat(bar.style.top)]; }
        function want(sat, val, hue) { return [snapped(sat * 200 - 7), snapped((1 - val) * 200 - 7), snapped(hue / 360 * 200 - 1.5)]; }
        async function holds(rgb, mk, how) {
            await B.waitFor(function () { return text(bytes()) === text(rgb); }, 8000, "the bytes to read " + text(rgb) + " on the page after " + how);
            await B.waitFor(function () { return text(marks()) === text(mk); }, 4000, "the marks to stand at " + text(mk) + " after " + how + ", not " + text(marks()));
            var paint = "rgb(" + rgb.join(", ") + ")";
            await B.waitFor(function () { return getComputedStyle(swatch).backgroundColor === paint; }, 4000, "the swatch to show " + paint + " after " + how);
            var f = await B.fresh(), got = members.map(function (m) { return f.get(action.$id, m); });
            if (text(got) !== text(rgb)) throw new Error("a fresh connection reads " + text(got) + " after " + how + ", not " + text(rgb));
        }
        await holds([255, 255, 255], want(0, 1, 300), "the switch to Set Chroma Color");
        out.notes.push("SetChromaColor: the picker opened on white with its hue bar at 300, as PadForge's does, and its hint shows");
        await B.drag(sv, [[40, 160], [90, 110], [150, 50]], what + "'s square");
        await holds([191, 48, 191], want(0.75, 0.75, 300), "a drag on the square to 150, 50");
        await B.drag(strip, [[12, 100]], what + "'s hue strip");
        await holds([48, 191, 191], want(0.75, 0.75, 180), "a press on the hue strip at 100");
        members.forEach(function (m) { M.set(action, m, 255); });
        await holds([255, 255, 255], want(0, 1, 60), "white set through the page's model");
        out.records.push({
            line: 14732, check: "LightbarR, LightbarG and LightbarB 255, 255, 255 to 191, 48, 191 by a drag on the square, then to 48, 191, 191 by a press on the hue strip,"
                + " each read on a fresh connection, and the marks stand where the pointer put them"
        });
        out.records.push({
            line: 14737, check: "the swatch shows rgb(191, 48, 191), then rgb(48, 191, 191), then rgb(255, 255, 255), the bytes a fresh connection read each time"
        });
        out.notes.push("SetChromaColor: white set through the page's model moved the marks byte by byte, and the hue bar came to rest at 60");
    }

    // The form Set Key Colors' key picker takes on a fresh connection.
    // MacroItem makes it on its first read (MacroItem.cs 4740-4742): null,
    // an object, or a $ref to one sent elsewhere, its $type, whether it has
    // AllLights, its commands and its members.
    async function keyTargetForm() {
        var f = await B.fresh(), v = f.get(action.$id, "KeyTargetPicker"), form, o = null;
        if (v === undefined) form = "absent";
        else if (v === null) form = "null";
        else if (typeof v === "object" && v.$ref !== undefined) { form = "a $ref to object " + v.$ref; o = f.obj(v.$ref) || null; }
        else if (typeof v === "object") { form = "an object"; o = v; }
        else form = "a " + typeof v + ", " + text(v);
        var parts = ["SetKeyColors: KeyTargetPicker arrives on a fresh connection as " + form];
        if (o) {
            parts.push("$type " + text(o.$type));
            parts.push("AllLights " + (Object.prototype.hasOwnProperty.call(o, "AllLights") ? "present, " + text(o.AllLights) : "absent"));
            parts.push("$commands " + text(list(o.$commands)));
            parts.push("members " + text(Object.keys(o).filter(function (k) { return k.charAt(0) !== "$"; }).sort()));
        } else if (v && typeof v === "object" && v.$ref !== undefined) {
            parts.push("whose object the graph does not hold");
        }
        var onPage = M.byId(action.$id).KeyTargetPicker;
        parts.push("the page's model holds " + (onPage === null ? "null" : onPage === undefined ? "nothing" : typeof onPage === "object" ? "object " + onPage.$id : typeof onPage));
        out.notes.push(parts.join("; "));
    }

    async function pickType(t, catalog) {
        var choice = list(catalog.Choices).filter(function (c) { return c && c.Type === t.type; })[0];
        if (!choice) throw new Error("the catalog has no " + t.type);
        await B.comboPick(pf(fields, 16036), function (o) { return o.textContent === choice.Label; }, "the Type picker (16036)");
        await waitValue(action, "Type", t.type, "Type");
        await B.waitFor(function () { return M.byId(action.$id)[t.flag] === true; }, 4000, t.flag);
        return choice;
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        var root = await B.waitFor(function () { var r = M.root(); return padOf(r) && r; }, 20000, "the graph with slot " + slot);
        pad = padOf(root);
        var catalog = root.MacroTypeCatalog;
        if (!catalog || !list(catalog.Choices).length) throw new Error("the box sent no MacroTypeCatalog");
        var before = list(pad.Macros);
        if (before.length !== baseline)
            throw new Error("slot " + slot + " holds " + before.length + " macros, not " + baseline
                + ". A run may have left its macro behind: look for one named " + text(NAME));

        // Macros & Menus, the sixth section (pages/pad.js SECTIONS), and the
        // macros' part (pages/pad-macros.js, TabMacros).
        B.step("the section");
        B.click(document.querySelectorAll(".section-strip-button")[5], "the Macros & Menus section");
        var part = await B.waitFor(function () { var p = document.querySelector(".macros-list-switch"); return shown(p) && p; }, 5000, "the macros' part switch");
        if (part.getAttribute("aria-checked") !== "true") B.click(part, "the macros' part switch");

        // New Macro (13490): AddMacroCommand adds a macro and picks it
        // (PadViewModel.cs 6331-6345).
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
                // 14384-14386, 14394-14396 and 14404-14406).
                await B.waitFor(function () {
                    return Array.prototype.some.call(fields.querySelectorAll(".macro-actions-note"), function (n) {
                        return shown(n) && n.textContent === choice.Tooltip;
                    });
                }, 4000, t.type + "'s note");
                out.notes.push(t.type + ": its note shows the catalog's tooltip");
                continue;
            }
            if (t.run) {
                await t.run();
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
            if (t.unseeded) {
                // The values a fresh step is seeded with when PadForge finds
                // a monitor (MacroItem.cs 3094-3111).
                var seeded = await B.fresh();
                t.unseeded.forEach(function (prop) {
                    var got = seeded.get(action.$id, prop);
                    if (got !== 0) throw new Error("a fresh connection reads " + prop + " " + text(got) + " after the switch to " + t.type
                        + ", so the box found a monitor, which this script does not expect");
                });
                out.notes.push(t.type + ": " + t.unseeded.join(" and ") + " read 0 on a fresh connection after the switch, as PadForge leaves them when it finds no monitor");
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
            if (t.caveat) {
                var cpart = pf(fields, t.caveat).closest(".macro-actions-part");
                if (!shown(cpart && cpart.querySelector(".macro-actions-note"))) throw new Error(t.type + "'s caveat does not show");
                out.notes.push(t.type + ": its caveat shows under its rows");
            }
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
                if (rr.center) await typeBack(rr);
                else await reset(rr);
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
                if (row.center) return;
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
    }
    if (!out.ok) out.records = [];
    return out;
})()
