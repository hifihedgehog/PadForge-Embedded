// Reads the labels of the controller page's picture in a window too low for
// them all (Controls/LegendColumn.cs; viewer3d.js, legendFit and
// legendLayoutColumn; pages/pad-mappings.js, sizePicture), in the 2D view and
// in the 3D view. The run makes an Xbox controller with no device and says in
// the program's place that each of its rows has a source, so that every
// control has its label. It checks:
// - With nothing picked every label shows, in a high window and in a low one,
//   where the picture keeps the height its labels need and the page scrolls.
// - While a control is picked in a low window its bar stays in view and the
//   picture gives way: it shows the labels that fit, and the picked control's
//   own is among them, also the one that is left out while another is picked.
// - Labels are 18 to 20 high, inside the picture, clear of each other and of
//   the buttons in its corners.
// - Turning the controller in 3D moves labels from one side to the other, and
//   the picture keeps its height.
// The view, the window's size and the controller go back, however the run
// ends. Copy the settings before and put them back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Controls/LegendColumn.cs");
    var startHash = location.hash, was = null, made = -1;
    var LEAST = 18, TALL = 20, GAP = 2;

    function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shows(el) { return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden"; }
    function one(sel, what) {
        var el = all(sel).filter(shows)[0];
        if (!el) throw new Error("the page shows no " + what);
        return el;
    }
    function fail(what) { throw new Error(what); }
    function mode() { return M.root().Main.Settings.Use2DControllerView === true ? "2d" : "3d"; }
    function chips() { return all(".pv-legend .pv-legend-chip").filter(shows); }
    function names() { return chips().map(function (c) { return c.textContent; }).sort(); }
    function ground() { return one(".pv-ground", "picture").getBoundingClientRect(); }
    function picked() { return all(".pv-pickedname").filter(shows)[0] || null; }
    // The picture follows the page's size in steps, and the 3D view looks
    // for changes every 150 ms.
    async function size(h) { await B.viewSize(1600, h); await B.sleep(900); }

    // The labels of each side from the top one down.
    function columns(when) {
        var box = one(".pv-legend", "labels").getBoundingClientRect(), cols = { left: [], right: [] };
        chips().forEach(function (c) {
            var b = c.getBoundingClientRect(), name = c.textContent;
            if (b.left < box.left - 0.5 || b.right > box.right + 0.5 || b.top < box.top - 0.5 || b.bottom > box.bottom + 0.5)
                fail(when + ", " + name + " stands outside the picture");
            if (b.height < LEAST - 0.1 || b.height > TALL + 0.1) fail(when + ", " + name + " is " + b.height.toFixed(1) + " high");
            (b.left + b.width / 2 < box.left + box.width / 2 ? cols.left : cols.right).push({ name: name, top: b.top, bottom: b.bottom });
            all(".pv-ground button").filter(shows).forEach(function (k) {
                var t = k.getBoundingClientRect();
                if (b.left < t.right - 0.5 && b.right > t.left + 0.5 && b.top < t.bottom - 0.5 && b.bottom > t.top + 0.5) fail(when + ", " + name + " stands on a button");
            });
        });
        ["left", "right"].forEach(function (side) {
            cols[side].sort(function (a, b) { return a.top - b.top; });
            for (var i = 1; i < cols[side].length; i++)
                if (cols[side][i].top < cols[side][i - 1].bottom + GAP - 0.1) fail(when + ", " + cols[side][i].name + " stands " + (cols[side][i].top - cols[side][i - 1].bottom).toFixed(1) + " under " + cols[side][i - 1].name);
        });
        return cols;
    }

    async function pick(name) {
        await size(1000);
        var c = chips().filter(function (x) { return x.textContent === name; })[0];
        if (!c) fail("no label " + name + " in a high window");
        B.click(c, name + "'s label");
        await B.waitFor(picked, 4000, "the bar of " + name);
        await B.sleep(300);
    }
    async function letGo() {
        one(".pv-stage", "stage").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        await B.waitFor(function () { return !picked(); }, 3000, "Escape to let the picked control go");
    }

    async function reads(view) {
        await size(1000);
        var whole = names(), high = columns(view + ", a high window");
        if (whole.length < 16) fail(view + " shows " + whole.length + " labels");

        // Nothing picked.
        await size(520);
        var scroll = one(".pv-scroll", "page"), low = ground().height;
        if (names().join() !== whole.join()) fail(view + ", a low window with nothing picked shows " + names().length + " of " + whole.length + " labels");
        columns(view + ", a low window");
        if (scroll.scrollHeight <= scroll.clientHeight) fail(view + ", the page of a low window does not scroll");
        out.notes.push(view + ": " + whole.length + " labels, " + high.left.length + " left and " + high.right.length + " right, in a low window a picture " + Math.round(low) + " high");

        if (view === "3d") {
            // The controller turned: the labels change sides, the picture stays.
            // A drag on the part of the picture that the window shows.
            var c = one(".pv-stage canvas", "model").getBoundingClientRect(), y = (c.top + Math.min(c.bottom, innerHeight)) / 2, x = c.left + c.width / 2;
            var sides = function (cols) { return cols.left.map(function (l) { return l.name; }).sort().join(); };
            var before = sides(columns("3d, before the turn"));
            await B.mouseDrag([0, 60, 120, 180, 240, 300, 360, 420, 480].map(function (d) { return [Math.round(x - 240 + d), Math.round(y)]; }));
            await B.sleep(700);
            var turned = sides(columns("3d, the controller turned"));
            if (turned === before) fail("the turn moved no label to the other side");
            if (Math.abs(ground().height - low) > 0.5) fail("the picture went from " + low.toFixed(1) + " to " + ground().height.toFixed(1) + " high as the controller turned");
            if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: "turned" })); await B.sleep(400); }
            B.click(all(".model-corner-tools button").filter(function (b) { return b.textContent === "Reset View"; })[0], "Reset View");
            await B.sleep(700);
            if (sides(columns("3d, the view reset")) !== before) fail("Reset View leaves labels on the other side");
        }

        // A control picked: the first of a column, in windows lower and lower
        // until a label has to go, and then the one that went.
        var top = high.left[0].name, gone = null, at = 0;
        await pick(top);
        for (at = 640; at >= 440; at -= 40) {
            await size(at);
            columns(view + ", " + at + " high with " + top + " picked");
            if (names().indexOf(top) < 0) fail(view + ", " + at + " high the picked " + top + " has no label");
            var bar = one(".pv-bar", "bar").getBoundingClientRect();
            if (ground().height > 200.5 && bar.bottom > innerHeight + 0.5) fail(view + ", " + at + " high the bar ends " + (bar.bottom - innerHeight).toFixed(1) + " under the window");
            var left = whole.filter(function (n) { return names().indexOf(n) < 0; });
            if (!left.length) continue;
            gone = high.left.concat(high.right).map(function (l) { return l.name; }).filter(function (n) { return left.indexOf(n) >= 0; }).pop();
            break;
        }
        if (!gone) fail(view + " shows every label in every window, also where they have no room");
        out.notes.push(view + ": " + at + " high with " + top + " picked " + names().length + " of " + whole.length + " labels show, " + gone + " not");
        if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: view + "-first" })); await B.sleep(400); }
        await pick(gone);
        await size(at);
        columns(view + ", " + at + " high with " + gone + " picked");
        if (names().indexOf(gone) < 0) fail(view + ", " + at + " high the picked " + gone + " has no label");
        if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: view + "-last" })); await B.sleep(400); }
        await letGo();
        await B.sleep(700);
        if (names().join() !== whole.join()) fail(view + ", with the pick gone " + names().length + " of " + whole.length + " labels show");
    }

    try {
        B.deadline(150000);
        await B.waitFor(function () { var r = M.root(); return r && r.Live && r.Live.Engine; }, 20000, "the graph");
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return S.navItems().length === before.length + 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; })[0];
        var pad = await B.waitFor(function () { var p = S.padOf(made); return p && Array.isArray(p.Mappings) && p.Mappings.length > 10 && p; }, 15000, "the controller's rows");
        location.hash = "#/pad/" + (made + 1);
        var toggle = await B.waitFor(function () { return all(".pv-toggle").filter(shows)[0]; }, 20000, "the 2D/3D button");
        pad.Mappings.forEach(function (m) { if (m && m.TargetSettingName) M.receive({ op: "change", id: m.$id, prop: "HasAnySource", value: true }); });
        was = mode();
        for (var view of ["2d", "3d"]) {
            B.step(view);
            if (mode() !== view) {
                toggle = all(".pv-toggle").filter(shows)[0];
                B.click(toggle, "the 2D/3D button");
                await B.waitFor(function () { return mode() === view; }, 5000, "the " + view + " view");
            }
            await B.waitFor(function () { return chips().length > 10; }, 20000, "the labels of the " + view + " view");
            await reads(view);
        }
        out.records.push({ line: 1, check: "in a window too low for every label the picture keeps the height its labels need while nothing is picked, and gives way to a picked control's bar, showing the labels that fit with the picked control's own among them, in 2D and in 3D. Turning the controller moves labels to the other side and not the page" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
        out.records = [];
        if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: "fault" })); await B.sleep(400); }
    }
    try {
        await B.viewSize();
        if (was !== null && mode() !== was) B.click(all(".pv-toggle").filter(shows)[0], "the 2D/3D button");
        if (made >= 0) {
            M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
            await B.waitFor(function () { return !S.navItems().some(function (n) { return n.PadIndex === made; }); }, 20000, "the controller's delete");
        }
        location.hash = startHash || "#/home";
    } catch (e) { out.notes.push("the clean-up: " + String(e && e.message || e)); out.ok = false; }
    return out;
})();
