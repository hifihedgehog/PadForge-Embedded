// Presses a chip over the List of a controller's Mappings with the real mouse,
// folds the group that opened, and presses the chip again (pages/pad-mappings.js,
// onChipClick). The group opens each time, also for the row that is picked
// already, as PadForge's does (PipelineChipTests.cs at 87cb34a07). With a second
// row in another folded group each press goes on to the next row and opens its
// group. Tab reaches the chip, and Enter presses it. The open row says that it
// is open to a screen reader, and the others that they are not. The list's head
// keeps its height with no device and so no column, with its words in the middle.
//
// The run makes an Xbox controller with no device and deletes it at the end.
// What gives the chip its rows is change messages handed to the page alone, so
// nothing of the controller changes on the box.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/PadPage.xaml"), startHash = location.hash, index = -1, focused = false;

    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function one(sel) { return document.querySelector(sel); }
    function shown(el) { return !!el && el.getClientRects().length > 0; }
    function check(ok, why) { if (!ok) throw new Error(why); }
    function pads() { return list(M.root().Pads); }
    function pad() { return pads().filter(function (p) { return p.PadIndex === index; })[0] || null; }
    function tell(obj, prop, value) { M.receive({ op: "change", id: obj.$id, prop: prop, value: value }); }
    function rowOf(target) { return list(pad().Mappings).filter(function (r) { return r.TargetSettingName === target; })[0]; }
    function band(cat) { return one('.pm-band[data-cat="' + cat + '"]'); }
    function isOpen(cat) { return shown(band(cat)) && band(cat).getAttribute("aria-expanded") === "true"; }
    // The name of the open row, or none.
    function openRow() { var r = one(".pm-row.open"); return shown(r) && shown(one(".pm-details")) ? r.querySelector(".pm-name").textContent : ""; }
    async function press(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function pressChip() { await press(one('.pm-chip[data-kind="Invert"]'), "the Invert chip"); }
    async function fold(cat) {
        await press(band(cat), "the band of " + cat);
        await B.waitFor(function () { return !isOpen(cat); }, 3000, cat + " to fold");
    }

    try {
        B.deadline(90000);
        await B.waitFor(function () { return M.root() && window.BoxShell; }, 20000, "the graph");
        var had = pads().map(function (p) { return p.PadIndex; });
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        index = (await B.waitFor(function () { return pads().filter(function (p) { return had.indexOf(p.PadIndex) < 0; })[0]; }, 10000, "the run's controller")).PadIndex;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (index + 1);
        await B.waitFor(function () { return shown(one(".pm-headrow")); }, 15000, "the controller's Mappings");
        await B.sleep(1000);
        B.click(Array.prototype.filter.call(document.querySelectorAll(".pm-headrow .segment"), function (b) { return b.textContent === "List"; })[0], "the Mappings card's List");
        await B.waitFor(function () { return shown(band("LeftStick")); }, 8000, "the list's groups");
        var head = one(".pm-listhead > .pm-line").getBoundingClientRect(), words = one(".pm-gamessee").getBoundingClientRect();
        check(Math.abs(head.height - 56) < 0.6, "the list's head is " + head.height + " tall with no device");
        check(Math.abs((head.top + head.bottom) - (words.top + words.bottom)) < 2, "the words in the list's head stand off its middle");

        B.step("a row that is picked already");
        var left = rowOf("LeftThumbAxisX"), right = rowOf("RightThumbAxisX");
        check(left && right, "the list has no row for a stick's X axis");
        ["IsMapped", "IsInverted"].forEach(function (p) { tell(left, p, true); });
        tell(pad(), "HasAnyPipelineChips", true);
        tell(pad(), "PipelineInvertActive", true);
        await B.waitFor(function () { return shown(one('.pm-chip[data-kind="Invert"]')); }, 3000, "the Invert chip");
        check(!isOpen("LeftStick"), "the left stick's group is open at the start");
        for (var i = 1; i <= 2; i++) {
            await pressChip();
            await B.waitFor(function () { return isOpen("LeftStick") && openRow() === left.TargetLabel; }, 3000, "press " + i + " on the chip to open the left stick's group and its row");
            await fold("LeftStick");
            check(openRow() === "", "the folded group still shows its row");
        }
        out.records.push({ line: 3429, check: "The Invert chip opens its row's group and its row, and again once the user has folded that group" });

        B.step("a second row in another group");
        ["IsMapped", "IsInverted"].forEach(function (p) { tell(right, p, true); });
        await B.sleep(200);
        check(!isOpen("RightStick"), "the right stick's group is open before a press leads there");
        await pressChip();
        await B.waitFor(function () { return isOpen("LeftStick") && openRow() === left.TargetLabel; }, 3000, "the chip to begin again at the first of its two rows");
        await pressChip();
        await B.waitFor(function () { return isOpen("RightStick") && openRow() === right.TargetLabel; }, 3000, "the chip to go on to the second row, in its folded group");
        out.records.push({ line: 3429, check: "With a second inverted row in another folded group, a press goes on to that row and opens its group" });

        B.step("the keyboard");
        var chip = one('.pm-chip[data-kind="Invert"]');
        check(chip.tabIndex === 0 && chip.getAttribute("role") === "button", "Tab does not reach the chip");
        await B.press(chip, "Enter", "the Invert chip");
        await B.waitFor(function () { return openRow() === left.TargetLabel; }, 3000, "Enter on the chip to go back to the first row");
        check(document.activeElement === chip, "Enter took the keyboard off the chip");
        var rows = Array.prototype.slice.call(document.querySelectorAll(".pm-row"));
        var said = rows.filter(function (r) { return r.getAttribute("aria-expanded") === "true"; });
        check(said.length === 1 && said[0].classList.contains("open"), said.length + " rows say that they are open");
        check(rows.length > 1 && rows.every(function (r) { return /^(true|false)$/.test(r.getAttribute("aria-expanded")); }), "a row does not say whether it is open");
        // Another kind of chip comes, and the row of chips is drawn again.
        tell(pad(), "PipelineCurveActive", true);
        await B.waitFor(function () { return shown(one('.pm-chip[data-kind="Curve"]')); }, 3000, "the Curve chip");
        check(document.activeElement === one('.pm-chip[data-kind="Invert"]'), "the chips drawn again lost the keyboard's place");
        out.notes.push("from the keyboard: Enter opened the row, " + rows.length + " rows say whether they are open");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    }
    try {
        if (focused) await B.focusPage(false);
        if (had && index < 0) index = (await B.waitFor(function () { return pads().filter(function (p) { return had.indexOf(p.PadIndex) < 0; })[0]; }, 30000, "the run's controller")).PadIndex;
        if (index >= 0) {
            M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: index });
            await B.waitFor(function () { return !pad(); }, 10000, "the run's controller to go");
        }
        location.hash = startHash;
    } catch (e) {
        out.ok = false;
        out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
    }
    if (!out.ok) out.records = [];
    return out;
})()
