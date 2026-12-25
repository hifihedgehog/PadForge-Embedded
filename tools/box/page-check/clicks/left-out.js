// What the page's lists leave out because the box cannot do it:
// - Source on the rows Mouse X and Mouse Y of a Keyboard + Mouse controller
//   offers no Pointer entry of a touchpad and no Mouse Position
//   (padforge.pad.leftOutInput, pages/pad.js). Every other row offers the
//   touchpad's.
// - Preset on an Xbox controller lists every preset of PadForge but those
//   that the box's port can never hold (PresetsLeftOut, model/CableRoom.cs).
//   A controller that is set to one, as by a PC's settings, shows it.
// - Add a Controller says under VR what it needs (model/PlatformWords.cs).
// The run makes two controllers with no device and deletes them at the end.
// It gives the page, and not the box, the entries of a touchpad and of a
// mouse. The notes hold counts and PadForge's own names.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false;
    var LEFT = ["Mouse Position X", "Touchpad 1 Pointer X", "Touchpad 2 Pointer Y"], KEPT = "Touchpad 1 Finger 1 X";

    function list(v) { return Array.isArray(v) ? v : []; }
    function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function check(line, ok, what) {
        if (!ok) throw new Error("not so: " + what);
        out.records.push({ line: line, check: what });
    }
    async function make(type) {
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        M.invoke(M.root(), "CreateController", { Type: type, Device: null });
        var at = await B.waitFor(function () {
            var n = S.navItems().filter(function (x) { return before.indexOf(x.PadIndex) < 0; });
            return n.length === 1 && { index: n[0].PadIndex };
        }, 45000, "the new " + type + " controller");
        made.push(at.index);
        await B.waitFor(function () { var p = S.padOf(at.index); return p && p.OutputType === type; }, 15000, "a slot of type " + type);
        location.hash = "#/pad/" + (at.index + 1);
        return at.index;
    }
    // The made-up entries behind a row's own, as the page gets a device's.
    function give(row) {
        var own = list(row.AvailableInputs).slice();
        LEFT.concat([KEPT]).forEach(function (d, i) {
            own.push({ $id: "left-out-" + row.$id + "-" + i, Descriptor: d, DisplayName: d, DeviceLabel: "Made-up touchpad" });
        });
        M.receive({ op: "change", id: row.$id, prop: "AvailableInputs", value: own });
    }
    async function offered(pi, target) {
        function row() { return list(S.padOf(pi).Mappings).filter(function (r) { return r && r.TargetSettingName === target; })[0]; }
        await B.waitFor(row, 15000, "the row " + target);
        give(row());
        // The first call may only bring the row into the list.
        var pick = await B.waitFor(function () {
            var ed = window.padforge.mappings.openRow(row()), p = ed && ed.querySelector(".pm-inputpicker");
            return p && p.options.length > 1 && p;
        }, 12000, "the Source of " + target);
        var names = Array.prototype.map.call(pick.options, function (o) { return o.textContent; });
        if (names.indexOf(KEPT) < 0) throw new Error("the Source of " + target + " lacks an entry that every row offers");
        return LEFT.filter(function (d) { return names.indexOf(d) >= 0; });
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && Array.isArray(r.Pads); }, 20000, "the graph");
        await B.focusPage(true);
        focused = true;

        // -- The reason under VR --
        B.step("Add a Controller");
        S.openAddController(document.body);
        var vr = await B.waitFor(function () { return all(".shell-dialog .type-tile").filter(function (b) { return shows(b) && b.getAttribute("aria-label") === "VR"; })[0]; }, 10000, "the VR tile");
        check(77, vr.getAttribute("aria-disabled") === "true" && vr.querySelector(".tile-line").textContent === "Needs SteamVR.",
            "the VR tile cannot be picked and says that it needs SteamVR");
        B.click(document.querySelector(".shell-dialog .quiet-close"), "the dialog's X");
        await B.waitFor(function () { return !document.querySelector(".shell-dialog"); }, 5000, "the dialog to close");

        // -- The Source of a pointer's rows and of a key's row --
        B.step("a Keyboard + Mouse controller");
        var kbm = await make("KeyboardMouse");
        var listTab = await B.waitFor(function () { return all(".pm-headrow .segment").filter(function (b) { return b.textContent === "List" && shows(b); })[0]; }, 15000, "the Mappings card's List");
        B.click(listTab, "the Mappings card's List");
        await B.waitFor(function () { return all(".pm-row").length; }, 10000, "the rows");
        // The box sends a new controller's inputs once more within seconds.
        await B.sleep(2500);
        var x = await offered(kbm, "KbmMouseX"), y = await offered(kbm, "KbmMouseY"), scroll = await offered(kbm, "KbmScroll");
        out.notes.push("left on Mouse X: " + (x.join(", ") || "none") + "; on Mouse Y: " + (y.join(", ") || "none") + "; on Scroll: " + (scroll.join(", ") || "none"));
        check(3164, x.length === 0 && y.length === 0, "Source on Mouse X and Mouse Y offers no touchpad pointer and no mouse position");
        check(3164, scroll.join() === LEFT.slice(1).join(), "Source on Scroll offers the touchpad's pointer and no mouse position");

        // -- The presets --
        B.step("an Xbox controller");
        var xbox = await make("Xbox");
        function pad() { return S.padOf(xbox); }
        function ids(c) { return Array.prototype.map.call(c.options, function (o) { return o.value; }); }
        await B.waitFor(function () { return list(pad().PresetChoices).length > 0 && list(pad().PresetsLeftOut).length > 0; }, 60000, "the presets and those left out");
        var left = list(pad().PresetChoices).filter(function (c) { return pad().PresetsLeftOut.indexOf(c.Id) >= 0; });
        out.notes.push("Preset leaves out " + left.length + " of " + pad().PresetChoices.length + ": " + plain(left.map(function (c) { return c.Name; }).join(", ")));
        check(2360, left.length > 0, "PadForge has an Xbox preset that the port can never hold");
        function combo() { var c = document.querySelector(".pad-preset select.pad-preset-combo"); return c && c.boxCombo && c; }
        await B.waitFor(function () { var c = combo(); return c && c.options.length === pad().PresetChoices.length - left.length; }, 30000, "the Preset list without them");
        check(2360, left.every(function (c) { return ids(combo()).indexOf(c.Id) < 0; }), "Preset lists every other preset and none of these");
        var first = pad().ProfileId;
        M.set(pad(), "ProfileId", left[0].Id);
        await B.waitFor(function () { return pad().ProfileId === left[0].Id && combo() && combo().value === left[0].Id; }, 25000, "a controller that is set to one to show it");
        M.set(pad(), "ProfileId", first);
        await B.waitFor(function () { return pad().ProfileId === first && combo() && ids(combo()).indexOf(left[0].Id) < 0; }, 25000, "the list without it again");
        check(2360, true, "a controller that is set to such a preset shows it, and the list loses it with the next pick");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    } finally {
        try {
            if (focused) await B.focusPage(false);
            made.reverse().forEach(function (p) { M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: p }); });
            await B.waitFor(function () { return !S.navItems().some(function (n) { return made.indexOf(n.PadIndex) >= 0; }); }, 15000, "the controllers' delete");
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.notes.push("the clean-up: " + plain(e && e.message || e));
        }
    }
    return out;
})()
