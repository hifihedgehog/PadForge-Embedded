// Clicks the macro trigger's Record (pages/pad-macros.js, PadPage.xaml
// 13719-13722) on a box with a pad pressing A: the Series copy that
// tools/linux-probe/uinput-series.c makes, run with pulse,
// which holds A down half of each second. The run makes an Xbox controller
// holding that pad and a macro on it, and reads each change back on a fresh
// connection. What it checks:
// - Record stands on the inputs' line between Not set and Add from List,
//   reads Record, carries the hint as its tooltip and is named Record
//   Trigger for a screen reader (MacroItem.cs 1816-1817).
// - A press turns IsRecordingTrigger on, and the button reads Stop while
//   the hint and the recorder's words show under the line (13756-13764).
// - While it records, the recorder's words name A from the pad within its
//   first seconds, the box's MainWindow handler having started it
//   (MainWindow.xaml.cs 7959-7970, InputService.cs 20420-20470 and
//   20980-20989), and a second press before its 5 s are up stops it,
//   writing A as the trigger's input (StopMacroTriggerRecording,
//   20473-20590). The trigger stays empty until then.
// - Left to itself the recorder stops after 5 s (MacroRecordTimeoutSeconds,
//   562 and 20713-20717), and Record reads Record again.
// The run removes its macro and deletes the controller at the end,
// whatever happened before. Run it on a board with the settings copied
// first and put back after, and the Series copy running with pulse. The
// notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, macroId = null;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        stop: "Stop", // 105
        record: "Record", // 107
        recordTrigger: "Record Trigger", // 2696
        hint: "Press buttons or move an axis/trigger to record. Axes are detected when deflected past 50%." // 3774
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(l, check) { out.records.push({ line: l, check: check }); }
    function P() { return M.byId(padId); }
    function MC() { return M.byId(macroId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function inputsLine() { return document.querySelector("#pad-section-host .macros-section .macros-editor-host .macros-inputs"); }
    function labels(m) {
        return list(m && m.TriggerInputItems).map(function (it) { return it && typeof it === "object" ? String(it.Label) : "?"; });
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && /xbox/i.test(String(r.ProductName));
        });
        if (devs.length !== 1) throw new Error(devs.length + " connected rows name an Xbox pad, not 1");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () { var p = S.padOf(pi); return p && Array.isArray(p.Macros) && p; }, 15000, "the controller's pad");
        padId = pad.$id;

        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button");
            return b.length > 5 && b;
        }, 10000, "the section strip");
        B.click(strip[5], "Macros & Menus");
        var part = await B.waitFor(function () { var p = document.querySelector(".macros-list-switch"); return shown(p) && p; }, 8000, "the macros' part switch");
        if (part.getAttribute("aria-checked") !== "true") B.click(part, "the macros' part switch");
        var before = list(P().Macros).length;
        B.click(await B.waitFor(function () { var b = document.querySelector(".macros-list-add"); return shown(b) && b; }, 5000, "New Macro"), "New Macro");
        var macro = await B.waitFor(function () {
            var p = P(), s = p && p.SelectedMacro;
            return list(p.Macros).length === before + 1 && s && typeof s === "object" && s;
        }, 8000, "the new macro picked");
        macroId = macro.$id;
        out.notes.push("made slot " + pi + " and a macro on it");

        // -- Record at rest --
        B.step("Record");
        var line = await B.waitFor(function () { var l = inputsLine(); return shown(l) && l; }, 8000, "the inputs' line");
        var record = one(line, "button.macros-record", "Record");
        var notSet = one(line, ".macros-notset", "Not set");
        var add = record.nextElementSibling;
        if (record.previousElementSibling !== notSet || !add || add === record) throw new Error("Record does not stand between Not set and Add from List");
        if (record.textContent !== W.record || record.title !== W.hint || record.getAttribute("aria-label") !== W.recordTrigger)
            throw new Error("Record reads " + JSON.stringify([record.textContent, record.title, record.getAttribute("aria-label")]));
        var hint = one(line.parentNode, ":scope > .macros-record-hint", "the hint");
        var live = one(line.parentNode, ":scope > .macros-record-live", "the live words");
        if (shown(hint) || shown(live)) throw new Error("the hint or the live words show at rest");
        if (MC().IsRecordingTrigger !== false || labels(MC()).length) throw new Error("the macro records or holds an input at the start");

        // -- Recording --
        await realClick(record, "Record");
        await B.waitFor(function () {
            return MC().IsRecordingTrigger === true && record.textContent === W.stop && record.classList.contains("stop")
                && shown(hint) && hint.textContent === W.hint && shown(live);
        }, 6000, "Record reading Stop with the hint and the live words");
        var started = Date.now();
        var f1 = await B.fresh();
        if (f1.obj(macroId).IsRecordingTrigger !== true) throw new Error("a fresh connection reads the macro not recording");
        // A goes down for half of each second, and the recorder's words
        // name it with the pad: the words are checked for [A] and never
        // printed, since they name the device.
        await B.waitFor(function () {
            return /\[A\]/.test(live.textContent) && live.textContent === MC().RecordingLiveText;
        }, 3000, "the recorder's words naming A");
        if (labels(MC()).length) throw new Error("the trigger filled before the recorder stopped");
        if (Date.now() - started > 4000) throw new Error("too late to stop before the recorder's 5 s");
        await realClick(record, "Stop");
        await B.waitFor(function () {
            return MC().IsRecordingTrigger === false && record.textContent === W.record && !record.classList.contains("stop")
                && !shown(hint) && !shown(live);
        }, 3000, "Record at rest again");
        var stoppedAfter = Date.now() - started;
        if (stoppedAfter >= 5000) throw new Error("the recorder stopped after " + stoppedAfter + " ms, at its own 5 s");
        var got = labels(MC());
        if (got.length !== 1 || MC().HasTriggerInputItems !== true || !/\bA\b/.test(got[0])) throw new Error("the trigger holds " + got.length + " inputs");
        var f2 = await B.fresh(), m2 = f2.obj(macroId);
        if (m2.IsRecordingTrigger !== false || m2.HasTriggerInputItems !== true) throw new Error("a fresh connection reads the recording otherwise");
        out.notes.push("Stop came " + stoppedAfter + " ms after Record, and the trigger then held 1 input, A");

        // -- The recorder's own stop --
        B.step("the recorder's own stop");
        await realClick(record, "Record");
        var again = Date.now();
        await B.waitFor(function () { return MC().IsRecordingTrigger === true && record.classList.contains("stop"); }, 3000, "recording again");
        await B.waitFor(function () { return MC().IsRecordingTrigger === false && record.textContent === W.record; }, 8000, "the recorder's own stop");
        var ran = Date.now() - again;
        if (ran < 4500) throw new Error("the recorder stopped by itself after " + ran + " ms");
        if (labels(MC()).length !== 1) throw new Error("the trigger holds " + labels(MC()).length + " inputs after the recorder's own stop");
        out.notes.push("left alone, the recorder stopped itself " + ran + " ms after Record, with A as the trigger again");
        rec(13719, "Record, between Not set and Add from List with the hint as its tooltip, starts the recorder: it reads "
            + "Stop, the hint and the recorder's words show, and the words name the pad's A while the trigger stays empty. "
            + "A press before 5 s stops it with A as the trigger's one input, and left alone it stops itself after 5 s. "
            + "Read on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (macroId != null && MC() && MC().IsRecordingTrigger === true) M.invoke(MC(), "RecordTriggerCommand");
            if (macroId != null && P() && MC()) {
                M.set(P(), "SelectedMacro", MC());
                await B.waitFor(function () { return P().SelectedMacro && P().SelectedMacro.$id === macroId; }, 4000, "the run's macro picked");
                M.invoke(P(), "RemoveMacroCommand");
                await B.waitFor(function () { return list(P().Macros).every(function (m) { return !m || m.$id !== macroId; }); }, 4000, "the run's macro removed");
            }
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var j = 0; j < left.length; j++) {
                var i2 = left[j];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
