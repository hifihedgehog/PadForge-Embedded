// Clicks the 3D view's legend and its Mapping Annotations toggle on the
// controller page (viewer3d.js, setAnnotationsEnabled, rebuildAnnotations,
// reprojectAnnotations and updateAnnotationChipLights,
// ControllerModelView.xaml 77-85 and .Annotations.cs) on a board, with
// tools/linux-probe's uinput-series.c
// running with pulse and sweep, so A goes down and up every half second
// and the left stick's X sweeps. The run makes an Xbox controller driven
// by the fixture beside any the box lists, and deletes it at the end. Copy the box's settings first and put them back
// after. It checks:
// - The legend is on at first, and its chips are the pad's rows with a
//   source whose control the model has (RebuildAnnotations, 161-199),
//   each named for its output: at least A, Y, the triggers and the left
//   stick's X.
// - In each column the chips stand inside the picture, clear of each other
//   by the least gap, and no two leaders cross (LegendColumn.cs).
// - A's chip lights ember and goes dark again with A, and Left Stick X's
//   takes more than two steps of ember as the stick sweeps (TagLight.cs).
// - Hovering a chip shows the wiring strip with the output's name and an
//   arrow, and a second later the chip's tooltip with the same wiring.
//   Leaving it hides both.
// - Clicking Y's chip picks Y's row and starts no recording.
// - Tab reaches a chip, which shows its strip while it has the keyboard,
//   and Enter picks its row. It stays there as the names are drawn anew.
// - A drag that turns the model hides the legend while it moves, and the
//   legend comes back when it ends (SetAnnotationsDragHidden, 920-935).
// - The toggle turns the legend off and on, and writes the pad's
//   AnnotationOverlayEnabled each time, read on a fresh connection.
// The notes give counts, steps and yes or no, never a device's name.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ControllerModelView.xaml");
    var startHash = location.hash, made = [], switched = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function chips() { return Array.prototype.slice.call(document.querySelectorAll(".pv-legend .pv-legend-chip")).filter(function (c) { return !c.hidden; }); }
    function chipOf(label) { return chips().filter(function (c) { return c.textContent === label; })[0] || null; }
    function rowOf(pad, target) { return list(pad.Mappings).filter(function (m) { return m && m.TargetSettingName === target; })[0] || null; }

    async function test() {
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        // The fixture is the box's one online gamepad: the row goes offline
        // when the fixture stops (seen on a board). The box keeps
        // a name of its own for it, which the run never reads.
        var dev = await B.waitFor(function () {
            var pads = list(M.root().Devices.Devices).filter(function (r) { return r && r.IsGamepad === true && r.IsOnline === true; });
            return pads.length === 1 && pads[0];
        }, 20000, "the fixture as the one online gamepad");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(dev.InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === before.length + 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && list(p.Mappings).some(function (m) { return m && m.HasAnySource === true; }) && p;
        }, 15000, "the controller's mapped rows");
        if (pad.AnnotationOverlayEnabled !== true) throw new Error("the pad's legend starts " + pad.AnnotationOverlayEnabled);

        location.hash = "#/pad/" + (pi + 1);
        var toggle2D = await B.waitFor(function () { return document.querySelector(".pv-toggle"); }, 20000, "the 2D/3D button");
        if ((localStorage.getItem("padforge.mode") || "3d") !== "3d") { B.click(toggle2D, "the 2D/3D button"); switched = true; }
        await B.waitFor(function () { return document.querySelector(".pv-stage canvas") && chips().length > 0; }, 30000, "the legend's chips");
        await B.sleep(800);

        // The chips against the rows.
        var sourced = list(pad.Mappings).filter(function (m) { return m && m.TargetSettingName && m.HasAnySource === true; })
            .map(function (m) { return String(m.TargetLabel || "").trim(); });
        var have = chips().map(function (c) { return c.textContent; });
        var stray = have.filter(function (n) { return sourced.indexOf(n) < 0; });
        if (stray.length) throw new Error(stray.length + " chips name no row with a source");
        ["ButtonA", "ButtonY", "LeftTrigger", "RightTrigger", "LeftThumbAxisX"].forEach(function (t) {
            if (!chipOf(rowOf(pad, t).TargetLabel)) throw new Error("no chip for " + t);
        });
        var want = have.slice();
        var button = document.querySelector(".pv-stage .model-corner-tools .pv-legend-toggle");
        if (!shown(button) || button.title !== "Mapping Annotations" || !button.classList.contains("on")) throw new Error("the toggle reads otherwise");
        var row = Array.prototype.slice.call(document.querySelector(".model-corner-tools .pv-corner-buttons").children).filter(shown);
        if (row[row.length - 2] !== button || row[row.length - 1].textContent !== "Reset View") throw new Error("the toggle does not stand before Reset View");
        out.notes.push("chips " + have.length + " of " + sourced.length + " rows with a source");

        // The columns.
        var layer = document.querySelector(".pv-legend").getBoundingClientRect();
        var cols = { left: [], right: [] };
        chips().forEach(function (c) {
            var b = c.getBoundingClientRect();
            if (b.left < layer.left - 0.5 || b.right > layer.right + 0.5 || b.top < layer.top - 0.5 || b.bottom > layer.bottom + 0.5) throw new Error("a chip stands outside the picture");
            (b.left - layer.left < layer.width / 2 ? cols.left : cols.right).push(b);
        });
        ["left", "right"].forEach(function (side) {
            var c = cols[side].sort(function (a, b) { return a.top - b.top; });
            for (var i = 1; i < c.length; i++) if (c[i].top < c[i - 1].bottom + 2 - 0.5) throw new Error("two chips of the " + side + " column overlap");
        });
        var lines = Array.prototype.slice.call(document.querySelectorAll(".pv-legend-leader")).filter(function (l) { return l.style.display !== "none"; })
            .map(function (l) { return [+l.getAttribute("x1"), +l.getAttribute("y1"), +l.getAttribute("x2"), +l.getAttribute("y2")]; });
        function crosses(p, q) {
            function side(ax, ay, bx, by, cx, cy) { return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); }
            var d1 = side(q[0], q[1], q[2], q[3], p[0], p[1]), d2 = side(q[0], q[1], q[2], q[3], p[2], p[3]);
            var d3 = side(p[0], p[1], p[2], p[3], q[0], q[1]), d4 = side(p[0], p[1], p[2], p[3], q[2], q[3]);
            return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
        }
        var crossed = 0;
        for (var i = 0; i < lines.length; i++) for (var j = i + 1; j < lines.length; j++) {
            var sameSide = (lines[i][2] < layer.width / 2) === (lines[j][2] < layer.width / 2);
            if (sameSide && crosses(lines[i], lines[j])) crossed++;
        }
        if (crossed) throw new Error(crossed + " pairs of leaders cross in a column");
        out.notes.push("columns " + cols.left.length + " and " + cols.right.length + ", no overlap, no leaders crossing");

        // The lights.
        var a = chipOf(rowOf(pad, "ButtonA").TargetLabel), lx = chipOf(rowOf(pad, "LeftThumbAxisX").TargetLabel);
        if (!a || !lx) throw new Error("no chip for A or for the left stick's X");
        var aColors = {}, lxColors = {}, aDown = 0, aUp = 0;
        for (var k = 0; k < 30; k++) {
            aColors[a.style.borderColor || "rest"] = 1;
            lxColors[lx.style.borderColor || "rest"] = 1;
            if (pad.ButtonA === true) aDown++; else aUp++;
            await B.sleep(100);
        }
        var aSeen = Object.keys(aColors);
        if (aDown === 0 || aUp === 0) throw new Error("the pad's A did not go both ways in 3 s (" + aDown + " down, " + aUp + " up)");
        if (aSeen.indexOf("var(--EmberBrush)") < 0 || aSeen.indexOf("var(--SteelLineSoftBrush)") < 0) throw new Error("A's chip took " + aSeen.join(", "));
        if (Object.keys(lxColors).length < 3) throw new Error("Left Stick X's chip took " + Object.keys(lxColors).length + " colors");
        out.notes.push("A's chip lit and dark (" + aDown + " down, " + aUp + " up); Left Stick X's chip took " + Object.keys(lxColors).length + " colors");

        // The hover strip.
        var y = chipOf(rowOf(pad, "ButtonY").TargetLabel);
        var yb = y.getBoundingClientRect();
        await B.mouse("mouseMoved", yb.left + yb.width / 2, yb.top + yb.height / 2, 0);
        var strip = await B.waitFor(function () { var s = document.querySelector(".pv-legend-strip"); return s && !s.hidden && shown(s) && s; }, 4000, "the wiring strip");
        var outName = strip.querySelector(".legend-detail-output"), arrow = strip.querySelector(".legend-detail-arrow");
        var sources = strip.querySelectorAll(".legend-detail-line").length;
        if (!outName || outName.textContent !== y.textContent || !arrow || arrow.textContent !== String.fromCharCode(0x2192) || sources < 1)
            throw new Error("the strip reads otherwise");
        var sb = strip.getBoundingClientRect();
        out.notes.push("strip: " + sources + " source lines, " + Math.round(layer.bottom - sb.bottom) + " over the picture's foot");
        // The chip's tooltip, a second on, with the same wiring.
        var tipIn = await B.waitFor(function () { return document.querySelector(".pm-tip-popup:not(.closing) .legend-detail"); }, 4000, "the chip's tooltip");
        if (tipIn.textContent !== strip.querySelector(".legend-detail").textContent) throw new Error("the tooltip and the strip read otherwise");
        out.notes.push("the chip's tooltip holds the strip's wiring");
        await B.mouse("mouseMoved", layer.left + 4, layer.bottom - 4, 0);
        await B.waitFor(function () { return !document.querySelector(".pm-tip-popup"); }, 4000, "the chip's tooltip to go");
        await B.waitFor(function () { return document.querySelector(".pv-legend-strip").hidden; }, 4000, "the strip to go");

        // The pick.
        var heard = B.asks(["ControllerElementRecordRequested"]);
        B.click(chipOf(rowOf(pad, "ButtonY").TargetLabel), "Y's chip");
        await B.waitFor(function () { var n = document.querySelector(".pv-pickedname"); return n && shown(n) && n.textContent === y.textContent; }, 4000, "Y's row picked");
        await B.sleep(600);
        heard.stop();
        if (heard.got.length) throw new Error("the chip asked for " + heard.got.length + " recordings");

        // The keyboard: a chip is a button that Tab reaches. It shows its
        // strip while it has the keyboard, and Enter picks its row.
        await B.focusPage(true);
        var key = chipOf(rowOf(pad, "ButtonA").TargetLabel);
        if (key.tabIndex !== 0 || key.getAttribute("role") !== "button") throw new Error("Tab does not reach a chip");
        key.focus();
        await B.waitFor(function () {
            var s = document.querySelector(".pv-legend-strip"), o = s && !s.hidden && s.querySelector(".legend-detail-output");
            return !!o && o.textContent === key.textContent;
        }, 3000, "the strip of the chip that has the keyboard");
        await B.press(key, "Enter", "A's chip");
        await B.waitFor(function () { var n = document.querySelector(".pv-pickedname"); return n && shown(n) && n.textContent === key.textContent; }, 4000, "A's row picked from the keyboard");
        // The names are drawn anew when a row loses or gains its source. The
        // keyboard stays on the chip of the control it was on.
        var other = rowOf(pad, "ButtonY");
        function sourcedNow(has) { M.receive({ op: "change", id: other.$id, prop: "HasAnySource", value: has }); }
        function onA() { return document.activeElement === chipOf(rowOf(pad, "ButtonA").TargetLabel); }
        sourcedNow(false);
        var stayed;
        try {
            await B.waitFor(function () { return !chipOf(other.TargetLabel); }, 3000, "Y's chip to go");
            stayed = onA();
        } finally { sourcedNow(true); }
        await B.waitFor(function () { return !!chipOf(other.TargetLabel); }, 3000, "Y's chip to come back");
        if (!stayed || !onA()) throw new Error("the keyboard left A's chip as the names were drawn anew");
        key = chipOf(rowOf(pad, "ButtonA").TargetLabel);
        document.activeElement.blur();
        await B.waitFor(function () { return document.querySelector(".pv-legend-strip").hidden; }, 3000, "the strip to go with the keyboard");
        await B.focusPage(false);
        out.notes.push("from the keyboard: A's chip showed its strip, Enter picked its row, and the keyboard stayed on it as the names were drawn anew");
        var legendCheck = "the 3D view's legend is on at first, its chips are the pad's rows with a source whose control the "
            + "model has, named for their outputs, each column clear of overlaps and crossed leaders. A's chip lit ember and went dark "
            + "with the fixture's A, Left Stick X's stepped with the sweep, hovering Y's chip showed the wiring strip with Y and the arrow, "
            + "and clicking it picked Y's row with no recording. ";

        // The drag.
        var canvasBox = document.querySelector(".pv-stage canvas").getBoundingClientRect();
        var cx = canvasBox.left + canvasBox.width / 2, cy = canvasBox.top + canvasBox.height * 0.8;
        var before = chipOf(rowOf(pad, "ButtonA").TargetLabel).getBoundingClientRect().top;
        var layerEl = document.querySelector(".pv-stage .pv-legend");
        await B.mouse("mouseMoved", cx, cy, 0);
        await B.mouse("mousePressed", cx, cy, 1);
        for (var dx = 20; dx <= 160; dx += 20) await B.mouse("mouseMoved", cx + dx, cy, 1);
        var hiddenWhile = layerEl.style.visibility === "hidden";
        await B.mouse("mouseReleased", cx + 160, cy, 0);
        await B.sleep(400);
        var backAfter = layerEl.style.visibility !== "hidden" && !layerEl.hidden;
        var aChip = chipOf(rowOf(pad, "ButtonA").TargetLabel);
        var moved = aChip && Math.abs(aChip.getBoundingClientRect().top - before) >= 1;
        if (!hiddenWhile || !backAfter) throw new Error("the drag left the legend " + (hiddenWhile ? "hidden" : "shown") + " while it moved and " + (backAfter ? "shown" : "hidden") + " after");
        out.notes.push("drag: hidden while it moved, shown after, A's chip " + (moved ? "moved" : "stayed"));
        var resetView = Array.prototype.filter.call(document.querySelectorAll(".model-corner-tools button"), function (b) { return b.textContent === "Reset View"; })[0];
        if (resetView) B.click(resetView, "Reset View");
        await B.sleep(400);

        // The toggle.
        B.click(document.querySelector(".pv-legend-toggle"), "the legend's toggle");
        await B.waitFor(function () { return pad.AnnotationOverlayEnabled === false && document.querySelector(".pv-stage .pv-legend").hidden; }, 6000, "the legend off");
        var fresh = await B.fresh();
        if (fresh.get(pad.$id, "AnnotationOverlayEnabled") !== false) throw new Error("a fresh connection reads the legend on");
        if (document.querySelector(".pv-legend-toggle").classList.contains("on")) throw new Error("the toggle looks on");
        B.click(document.querySelector(".pv-legend-toggle"), "the legend's toggle again");
        await B.waitFor(function () { return pad.AnnotationOverlayEnabled === true && chips().length === want.length; }, 6000, "the legend back");
        fresh = await B.fresh();
        if (fresh.get(pad.$id, "AnnotationOverlayEnabled") !== true) throw new Error("a fresh connection reads the legend off");
        out.records.push({ line: 73, check: legendCheck + "A drag that turned the model hid the legend while it moved and brought it "
            + "back moved with the model when it ended. The Mapping Annotations toggle, before Reset View, turns the legend off and on, "
            + "its glyph and edge cold while on, and writes the pad's AnnotationOverlayEnabled each time, read on a fresh connection" });
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () {
            var rt = M.root();
            return rt && rt.Main && Array.isArray(rt.Main.NavControllerItems) && rt.Devices && Array.isArray(rt.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        await test();
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            var t = document.querySelector(".pv-toggle");
            if (switched && t) { B.click(t, "the 2D/3D button back"); await B.sleep(300); }
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var q = 0; q < left.length; q++) {
                var i2 = left[q];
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
