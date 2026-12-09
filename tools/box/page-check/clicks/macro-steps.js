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
    // and after its reset, and the kit must refuse the hidden reset.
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
        // MacroItem.cs 3403-3407 and 5965).
        {
            type: "ToggleVcButton", flag: "IsPulseCapableType",
            gate: { pf: [14574, 14587], refuse: 14576, by: "Pulse While Latched" }, rows: [
                { prop: "PulseWhileLatched", pf: 14563, kind: "switch", value: true, reset: 14565, def: false },
                { prop: "IntervalMs", pf: 14574, kind: "text", typed: "5", value: 10, shows: "10", reset: 14576, def: 100, defShows: "100" },
                { prop: "PressureScaledRate", pf: 14587, kind: "switch", value: true, reset: 14589, def: false }
            ]
        },
        {
            type: "Delay", flag: "IsDurationType", rows: [
                { prop: "DurationMs", pf: 14721, kind: "text", typed: "-5", value: 0, shows: "0", reset: 14723, def: 50, defShows: "50" }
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

    var pad = null, macro = null, action = null, fields = null;

    async function waitValue(obj, prop, value, what) {
        await B.waitFor(function () { return M.byId(obj.$id) && M.byId(obj.$id)[prop] === value; }, 8000,
            what + " to read " + text(value) + " on the page");
    }

    // The value a control shows for its member.
    function controlShows(row, node) {
        if (row.kind === "combo") return B.comboShows(node);
        if (row.kind === "switch") return node.querySelector("input").checked;
        return node.value;
    }

    function wordsOf(select, value) {
        for (var i = 0; i < select.options.length; i++) if (select.options[i].value === String(value)) return select.options[i].textContent;
        return null;
    }

    async function drive(row) {
        var what = row.prop + "'s control (" + row.pf + ")";
        // A part is built when its flag comes on (pages/pad-macro-actions.js,
        // buildFields), and its ComboBoxes take the shared look as it goes in.
        var node = row.pf ? await B.waitFor(function () {
            var n = pf(fields, row.pf);
            return n && (row.kind !== "combo" || n.boxCombo) && n;
        }, 4000, what) : null;
        if (row.kind === "combo") {
            await B.comboPick(node, function (o) { return o.value === String(row.value); }, what);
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
        var want = row.kind === "combo" ? wordsOf(node, row.value) : row.kind === "switch" ? row.value : row.shows;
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
        var want = row.kind === "combo" ? wordsOf(node, row.def) : row.kind === "switch" ? row.def : row.defShows;
        await B.waitFor(function () { return controlShows(row, node) === want; }, 4000,
            row.prop + "'s control to show " + text(want) + " after its reset");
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
                    if (shown(pf(fields, line))) throw new Error("the row of " + line + " shows before " + t.gate.by + " is on");
                });
            }
            var heard = t.type === "DisconnectController" ? await B.listen(action.$id, WATCH) : null;
            var tapped = t.type === "DisconnectController" ? B.tap(action.$id, WATCH) : null;
            for (var ri = 0; ri < t.rows.length; ri++) await drive(t.rows[ri]);
            if (t.type === "DisconnectController") {
                // The device row shows while the target is one device
                // (PadPage.xaml 14288, IsDisconnectSpecificDevice).
                await rowFollows(true, "Specific Device");
                frames(tapped.stop(), heard.stop(), "the target set to Specific Device and the made-up device saved");
            }
            if (t.gate) out.notes.push(t.type + ": the rows of " + t.gate.pf.join(" and ") + " were hidden before " + t.gate.by + " was on, and took their writes once it was");
            if (t.type === "ToggleVcButton") {
                // ShowsPressureTurboRows (MacroItem.cs 6085) shows
                // StepFieldsPressureTurboRows (PadPage.xaml 14592-14666),
                // which the page does not draw yet. The PressureScaledRate
                // setter raises it after the member itself (6012-6015), and
                // the page can get it some milliseconds after the switch
                // shows the member, so the read waits for it.
                var t1 = performance.now(), turbo = true;
                try {
                    await B.waitFor(function () { return M.byId(action.$id).ShowsPressureTurboRows === true; }, 2000, "ShowsPressureTurboRows");
                } catch (e) { turbo = false; }
                out.notes.push(t.type + ": with Pressure-Scaled Rate on, " + (turbo
                    ? "the page held ShowsPressureTurboRows true " + Math.round(performance.now() - t1) + " ms after the switch showed it, and draws no part for it"
                    : "the page did not hold ShowsPressureTurboRows true within 2 s"));
            }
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
            for (var rj = t.rows.length - 1; rj >= 0; rj--) await reset(t.rows[rj]);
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
                    return t.gate.pf.every(function (line) { return !shown(pf(fields, line)); });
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
