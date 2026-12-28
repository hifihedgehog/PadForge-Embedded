// A pick from a list of inputs ends the recording that a Record button beside
// it began, also when it is the entry that the list shows already
// (Common/InputListPick.cs). A pick of another entry reaches a setter of the
// box, which ends the recording. A pick of the shown one sets nothing, so the
// page tells the box of it (controls/controls.js, pickedagain, and PickedAgain
// in model/PageRoot.Pads.cs). What it checks, each recording left without an
// input, so that it would run on for 5 or 10 seconds:
// - A mapping row's Record and its Source.
// - The gyro's Aim Engage Button and its Record. The page is told of a
//   gyroscope that the pad has not got, so the card shows.
// - A macro trigger's Record and Add from List, whose pick stands in the
//   trigger afterwards (StopRecordingBeforeTriggerEdit, MacroItem.cs 1816).
// - The same Record and the direction of the trigger's axes (MacroItem.cs
//   2587). The page is told of an axis, which a pad that nobody touches cannot
//   record, so the row shows.
// The gyro's Record and those of the triggers' routing are marked, so that a
// key that is recorded clicks nothing (web/shell/recording.js).
// The run needs a box that lists no controller and one connected Xbox pad that
// nobody touches: the copy that tools/linux-probe/uinput-series.c makes. It
// makes a controller holding that pad and deletes it at the end. The notes name
// no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Common/InputListPick.cs");
    var startHash = location.hash, made = [], focused = false, GYRO = 8;

    function list(v) { return Array.isArray(v) ? v : []; }
    function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function sleepless(at) { return Math.round(performance.now() - at); }
    // Presses a Record, sees it record, picks from the list, and sees the
    // recording end long before its own time is up.
    async function ends(what, press, records, pick) {
        press();
        await B.waitFor(records, 4000, what + ": the recording to begin");
        await B.sleep(400);
        if (!records()) throw new Error(what + ": the recording ended by itself, so the pad is not at rest");
        var at = performance.now();
        await pick();
        await B.waitFor(function () { return !records(); }, 2500, what + ": the recording to end with the pick");
        out.notes.push(what + ": ended " + sleepless(at) + " ms after the pick began");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices); }, 20000, "the graph");
        if (S.navItems().length) throw new Error("the box lists a controller: run this where it lists none");
        var dev = await B.waitFor(function () {
            return list(M.root().Devices.Devices).filter(function (r) { return r && r.IsOnline === true && r.IsHiddenFromList !== true && /xbox/i.test(String(r.ProductName)); })[0];
        }, 15000, "a connected Xbox pad");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(dev.InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 15000, "the controller");
        var pi = S.navItems()[0].PadIndex;
        made.push(pi);
        await B.waitFor(function () { var p = S.padOf(pi); return p && list(p.Mappings).length && list(p.SlotAvailableInputs).length; }, 15000, "the controller's inputs");
        function P() { return S.padOf(pi); }
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);

        B.step("a mapping row");
        var tab = await B.waitFor(function () { return all(".pm-headrow .segment").filter(function (b) { return b.textContent === "List" && shown(b); })[0]; }, 15000, "the Mappings card's List");
        B.click(tab, "the Mappings card's List");
        function row() { return list(P().Mappings).filter(function (r) { return r && r.TargetSettingName === "ButtonA"; })[0]; }
        var ed = await B.waitFor(function () { return row() && window.padforge.mappings.openRow(row()); }, 15000, "the row of A");
        var source = await B.waitFor(function () { var p = ed.querySelector(".pm-inputpicker"); return p && p.selectedIndex >= 0 && p.options.length > 5 && p; }, 10000, "A's Source with its entry");
        // The box sends the list anew as a recording begins, so its entries'
        // numbers change and the shown entry is found by its place.
        function shows() { var o = source.options[source.selectedIndex]; return o ? o.textContent : ""; }
        var record = ed.querySelector(".sl-ownrecord"), had = shows(), before = row().SourceDescriptor;
        await ends("a mapping row", function () { B.click(record, "Record"); }, function () { return record.classList.contains("stop"); },
            function () { return B.comboPick(source, function (o) { return o.index === source.selectedIndex; }, "A's Source"); });
        if (!had || shows() !== had || row().SourceDescriptor !== before) throw new Error("the row changed its input");
        out.records.push({ line: 30, check: "a pick of the input that a mapping row has already ends the row's recording and keeps the input" });

        B.step("the Aim Engage Button");
        var pad = P();
        pad.SelectedDeviceCaps = Object.assign({}, pad.SelectedDeviceCaps, { hasGyro: true, hasGyroRate: true });
        M.set(pad, "SelectedConfigTab", GYRO);
        var engage = await B.waitFor(function () { return all(".motion-section select.motion-input-picker")[0]; }, 15000, "the Aim Engage list");
        var fold = engage.closest(".fold-part");
        if (!fold.classList.contains("expanded")) {
            B.click(fold.querySelector(":scope > .fold-line > .fold-head"), "the line that holds the list");
            await B.sleep(500);
        }
        await B.waitFor(function () { return shown(engage.boxCombo.box) && engage.options.length > 5; }, 5000, "the list to show with the pad's inputs");
        await B.comboPick(engage, function (o) { return o.index === 3; }, "the Aim Engage list");
        await B.waitFor(function () { var c = P().GyroAimEngageSelectedInput; return c && String(c.$id) === engage.options[3].value; }, 5000, "the picked input on the box");
        var button = engage.closest(".picker-grid").parentElement.querySelector(".motion-record"), rest = P().GyroAimEngageRecordButtonIcon;
        await ends("the Aim Engage Button", function () { B.click(button, "Record"); }, function () { return P().GyroAimEngageRecordButtonIcon !== rest; },
            function () { return B.comboPick(engage, function (o) { return o.index === 3; }, "the Aim Engage list"); });
        if (String((P().GyroAimEngageSelectedInput || {}).$id) !== engage.options[3].value) throw new Error("the Aim Engage Button changed its input");
        out.records.push({ line: 30, check: "the same with the gyro's Aim Engage Button" });
        if (!button.hasAttribute("data-records")) throw new Error("the gyro's Record is not marked for the keys");
        await B.section(pi, "Rumble & Haptics");
        await B.waitFor(function () { return all("#pad-section-host .route-record").length === 2; }, 8000, "the Record of both triggers' routing");
        if (!all("#pad-section-host .route-record").every(function (b) { return b.hasAttribute("data-records"); })) throw new Error("a Record of the triggers' routing is not marked for the keys");
        out.records.push({ line: 416, check: "the gyro's Record and both of the triggers' routing are marked for the keys" });

        B.step("a macro's trigger");
        await B.section(pi, "Macros & Menus");
        var part = await B.waitFor(function () { var p = document.querySelector(".macros-list-switch"); return shown(p) && p; }, 8000, "the macros' part switch");
        if (part.getAttribute("aria-checked") !== "true") B.click(part, "the macros' part switch");
        B.click(await B.waitFor(function () { var b = document.querySelector(".macros-list-add"); return shown(b) && b; }, 5000, "New Macro"), "New Macro");
        var macro = await B.waitFor(function () { var m = P().SelectedMacro; return m && typeof m === "object" && list(P().Macros).length === 1 && m; }, 8000, "the new macro");
        var line = await B.waitFor(function () { var l = document.querySelector("#pad-section-host .macros-editor-host .macros-inputs"); return shown(l) && l; }, 8000, "the trigger's line");
        var press = line.querySelector("button.macros-record");
        var choice = await B.waitFor(function () { return list(P().SlotMacroTriggerChoices).filter(function (c) { return c && c.Descriptor === "Button 2"; })[0]; }, 8000, "the list's third button");
        await ends("a macro's trigger", function () { B.click(press, "Record"); }, function () { return macro.IsRecordingTrigger === true; },
            async function () { M.invoke(macro, "MacroTriggerPick_SelectionChanged", { $ref: choice.$id }); });
        await B.waitFor(function () { return list(macro.TriggerInputItems).length === 1; }, 5000, "the picked input in the trigger");
        await B.sleep(5500);
        if (list(macro.TriggerInputItems).length !== 1) throw new Error("the trigger lost the picked input after the recording's time");
        out.records.push({ line: 1718, check: "a pick from Add from List ends the trigger's recording and stays in the trigger" });

        B.step("the direction of a trigger's axes");
        M.receive({ op: "change", id: macro.$id, prop: "HasLegacyAxisTrigger", value: true });
        var ways = await B.waitFor(function () {
            return all("#pad-section-host .macros-more select").filter(function (s) { return s.getAttribute("aria-label") === "Direction"; })[0];
        }, 5000, "the list of directions");
        var more = ways.closest(".more-row");
        if (!shown(ways.boxCombo.box)) B.click(more.querySelector(":scope > .fold-line > .fold-head"), "More");
        await B.waitFor(function () { return shown(ways.boxCombo.box); }, 5000, "the directions to show");
        await ends("the direction of a trigger's axes", function () { B.click(press, "Record"); }, function () { return macro.IsRecordingTrigger === true; },
            function () { return B.comboPick(ways, function (o) { return o.index === ways.selectedIndex; }, "Direction"); });
        out.records.push({ line: 2561, check: "a pick of the direction shown already ends the trigger's recording" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (focused) await B.focusPage(false);
            made.forEach(function (p) { M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: p }); });
            await B.waitFor(function () { return !S.navItems().length; }, 15000, "the controller's delete");
        } catch (e) {
            out.ok = false;
            out.notes.push("the clean-up: " + String(e && e.message || e));
        }
        location.hash = startHash;
    }
    if (!out.ok) out.records = [];
    return out;
})()
