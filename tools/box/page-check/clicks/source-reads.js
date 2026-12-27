// What a mapping's row offers for its source (pages/pad-mappings.js,
// SWITCHES and SHAPING, PadPage.xaml 1165-1266 and 1441-1471 at 068605b91): the settings
// that the row reads from it, and no others (SourceSwitches.cs).
// - A stick's axis that is read whole shows Deadzone Shape and Inner Deadzone
//   beside its curve, and Bidirectional is dimmed.
// - With Half on Bidirectional can be set, and the two deadzone settings are
//   gone. The curve stays.
// - The boxes of the outer range, the anti-deadzone and the inner deadzone show
//   two decimals at most, as the value has them (PadPage.xaml's 0.##).
// - A slider on a stick's row has no half. The row keeps the switch it had,
//   and Bidirectional is dimmed all the same.
// The source's Record is marked, so that a key that is recorded clicks nothing
// (web/shell/recording.js).
// The run makes a controller with no device, on a box that lists none, and
// deletes it at the end.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, index = -1, focused = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function check(line, ok, what, saw) {
        if (!ok) throw new Error("not so: " + what + (saw === undefined ? "" : " (" + saw + ")"));
        out.records.push({ line: line, check: what });
    }
    function row() { return list(S.padOf(index).Mappings).filter(function (r) { return r && r.TargetSettingName === "LeftThumbAxisX"; })[0]; }
    function open() { return window.padforge.mappings.openRow(row()); }
    function sw(cls) { var ed = open(), p = ed && ed.querySelector(".sl-switch." + cls); return p && p.querySelector("input"); }
    // Which of the source's shaping settings stand in the open row.
    function shaping() {
        var ed = open();
        return ["ParamCurveExponent", "ParamStickDeadZoneShape", "ParamStickDeadZoneInner"].filter(function (n) {
            return ed && all("[data-ek^=\"Reset_Mapping_" + n + "-\"]", ed).some(function (e) { return shows(e.closest(".pm-linegroup")); });
        }).join(", ");
    }
    function state() {
        var half = sw("sl-half"), both = sw("sl-either");
        return half && both ? "Half " + half.checked + (half.disabled ? " dimmed" : "") + ", Bidirectional" + (both.disabled ? " dimmed" : "") + ", " + shaping() : "no switches";
    }
    async function comes(want, what) {
        try { await B.waitFor(function () { return state() === want; }, 10000, what); }
        catch (e) { throw new Error(e.message + ": " + state()); }
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && Array.isArray(r.Pads); }, 20000, "the graph");
        if (S.navItems().length) throw new Error("the box lists a controller already");
        await B.focusPage(true);
        focused = true;
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        index = (await B.waitFor(function () { return S.navItems()[0]; }, 45000, "the controller")).PadIndex;
        await B.waitFor(function () { var p = S.padOf(index); return p && p.OutputType === "Xbox"; }, 15000, "its slot");
        location.hash = "#/pad/" + (index + 1);
        var tab = await B.waitFor(function () { return all(".pm-headrow .segment").filter(function (b) { return b.textContent === "List" && shows(b); })[0]; }, 15000, "the Mappings card's List");
        B.click(tab, "the Mappings card's List");
        await B.waitFor(function () { return all(".pm-row").length && row(); }, 10000, "the rows");
        // The box sends a new controller's inputs once more within seconds.
        await B.sleep(2500);

        // A stick's row shows a source's shaping once a part of it has a value,
        // since the stick's own card shapes it (IsShapingShown).
        M.set(row(), "SourceDescriptor", "Axis 0");
        M.set(row().ShapingHolder, "ParamCurveExponent", 2);
        await comes("Half false, Bidirectional dimmed, ParamCurveExponent, ParamStickDeadZoneShape, ParamStickDeadZoneInner", "the settings of an axis that is read whole");
        check(1248, true, "an axis that is read whole shows Deadzone Shape and Inner Deadzone, and Bidirectional is dimmed");
        var parts = [["ParamRangeOuter", 95.5, "95.5"], ["ParamAntiDeadzone", 4.5, "4.5"], ["ParamStickDeadZoneInner", 7.5, "7.5"], ["ParamStickDeadZoneInner", 10, "10"]];
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i];
            M.set(row().ShapingHolder, p[0] + "Percent", p[1]);
            var said = function () { var b = all("input[data-ek^=\"Reset_Mapping_" + p[0] + "-\"][data-ek$=\"-box\"]", open()).filter(shows)[0]; return b && b.value; };
            try { await B.waitFor(function () { return said() === p[2]; }, 8000, p[0]); }
            catch (e) { throw new Error("the box of " + p[0] + " reads " + said() + " for " + p[1]); }
        }
        check(5962, true, "the boxes of the outer range, the anti-deadzone and the inner deadzone read 95.5, 4.5, 7.5 and 10");
        var records = all(".pm-record", open()).filter(shows);
        check(5413, records.length && records.every(function (b) { return b.hasAttribute("data-records"); }), "the source's Record is marked for the keys", records.length);
        B.click(sw("sl-half").closest("label"), "Half");
        await comes("Half true, Bidirectional, ParamCurveExponent", "the settings of half an axis");
        check(1470, true, "with Half on Bidirectional can be set, and the curve alone is left of the shaping");
        M.set(row(), "SourceDescriptor", "Slider 0");
        await B.waitFor(function () { return row().SourceDescriptor === "Slider 0"; }, 10000, "the slider");
        await comes("Half true dimmed, Bidirectional dimmed, ParamCurveExponent", "the settings of a slider");
        check(1470, true, "a slider that kept its Half has Bidirectional dimmed");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (focused) await B.focusPage(false);
            if (index >= 0) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: index });
                await B.waitFor(function () { return !S.navItems().length; }, 15000, "the controller's delete");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.notes.push("the clean-up: " + String(e && e.message || e));
        }
    }
    return out;
})()
