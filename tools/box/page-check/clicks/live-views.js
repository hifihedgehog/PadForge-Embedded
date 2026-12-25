// Measures the live views of the Motion & Touch section (pages/pad-motion.js,
// PadPage.xaml 8777-9900 at 6eb1a2d43) at the window widths from a phone's to a large
// screen's, on a box with a controller that has a gyro and a touchpad. The
// run makes an Xbox controller driven by the first controller it finds and
// deletes it at the end, or takes the one that is there. What it checks:
// - Every number, letter and bar of both views stands inside its well's
//   padding at each width.
// - The accelerometer's line is whole: no part is cut off or left out, each
//   axis is on one line, and the three stay together where they fit.
// - The name of an input picked at Aim Engage Button starts where Unassigned
//   did and where the words of Engage Mode's box start, and so does one
//   picked at the left trigger's Activator in Trigger Routing.
// "words" in --set is the label's text in another language, which the run
// puts in the line's place of the page's own to measure it, such as German's.
// "shot" there names widths whose picture is kept.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, pad = null, made = false, tabWas = null;
    var GYRO = 8;   // TabGyro, PadPage.xaml.cs 1505-1523
    var FORCE = 5;  // TabForceFeedback
    var WIDTHS = args.widths || [360, 390, 412, 480, 560, 640, 641, 700, 768, 820, 912, 1024, 1180, 1280, 1366, 1384, 1385, 1400,
        1420, 1440, 1460, 1479, 1480, 1500, 1512, 1536, 1600, 1680, 1728, 1920];

    function all(scope, sel) { return Array.prototype.slice.call(scope.querySelectorAll(sel)); }
    function shown(el) { return !!el && el.getClientRects().length > 0; }
    function inked(node) {
        var r = document.createRange();
        r.selectNodeContents(node);
        return all({ querySelectorAll: function () { return r.getClientRects(); } }, "").filter(function (x) { return x.width > 0; });
    }
    function left(node) { return inked(node)[0].left; }

    // What stands wrong in one view, in words.
    function faults(view) {
        var bad = [], well = view.closest(".live-well"), w = well.getBoundingClientRect(), css = getComputedStyle(well);
        var lo = w.left + parseFloat(css.borderLeftWidth) + parseFloat(css.paddingLeft) - 0.6;
        var hi = w.right - parseFloat(css.borderRightWidth) - parseFloat(css.paddingRight) + 0.6;
        all(view, "svg.gyro-horizon, svg.touch-surface, .center-bar, .rate-label, .live-number, .touch-axis, .live-accel").forEach(function (el) {
            var name = el.getAttribute("class"), rects = el.namespaceURI.indexOf("svg") >= 0 ? [el.getBoundingClientRect()] : inked(el).concat([el.getBoundingClientRect()]);
            rects.forEach(function (r) {
                if (r.left < lo || r.right > hi) bad.push(name + " from " + r.left.toFixed(1) + " to " + r.right.toFixed(1) + ", the well holds " + lo.toFixed(1) + " to " + hi.toFixed(1));
            });
            if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible") bad.push(name + " needs " + el.scrollWidth + " and has " + el.clientWidth);
        });
        all(view, ".live-accel").forEach(function (line) {
            var words = line.textContent.replace(/\s+/g, " "), got = /X [-+]?\d+\.\d\d g Y [-+]?\d+\.\d\d g Z [-+]?\d+\.\d\d g$/.test(words);
            if (!got) bad.push("the accelerometer's line reads " + words);
            var axes = line.querySelector(".live-axes");
            if (!axes) { bad.push("the axes are no group"); return; }
            all(axes, ".live-axis").forEach(function (a) { if (inked(a).length !== 1) bad.push(a.textContent + " is broken"); });
            var tops = all(axes, ".live-axis").map(function (a) { return Math.round(inked(a)[0].top); });
            var whole = all(axes, ".live-axis").reduce(function (n, a) { return n + inked(a)[0].width; }, 14);
            if (tops[0] !== tops[2] && whole < line.getBoundingClientRect().width) bad.push("the axes stand on " + tops.join(", ") + " with room for one line");
        });
        return bad;
    }

    try {
        B.deadline(args.limitMs || 90000);
        var root = await B.waitFor(function () { var r = M.root(); return r && r.Live && r.Live.Engine && r.Live.Engine.FirstRunDeviceGuid && r; }, 30000, "a controller on the box");
        var nav = S.navItems().filter(function (n) { return typeof n.PadIndex === "number"; })[0];
        if (!nav) {
            S.expectMove(false);
            M.invoke(root, "CreateController", { Type: "Xbox", Device: root.Live.Engine.FirstRunDeviceGuid });
            made = true;
            nav = await B.waitFor(function () { return S.navItems().filter(function (n) { return typeof n.PadIndex === "number"; })[0]; }, 15000, "the controller");
        }
        pad = await B.waitFor(function () { return S.padOf(nav.PadIndex); }, 10000, "its controller");
        location.hash = "#/pad/" + (nav.PadIndex + 1);
        await B.waitFor(function () { return typeof pad.SelectedConfigTab === "number"; }, 10000, "the controller's tab");
        tabWas = pad.SelectedConfigTab;
        M.set(pad, "SelectedConfigTab", GYRO);
        function view(sel) { return all(document, sel).filter(shown)[0]; }
        await B.waitFor(function () { return view(".gyro-live") && view(".touch-live"); }, 20000, "both cards' live views");
        var bad = [];
        for (var i = 0; i < WIDTHS.length; i++) {
            B.step("the width " + WIDTHS[i]);
            await B.viewSize(WIDTHS[i], 900);
            await B.sleep(120);
            if (args.words) all(document, ".live-accel").forEach(function (l) { l.firstChild.textContent = args.words + "  "; });
            var g = view(".gyro-live"), t = view(".touch-live");
            var f = faults(g).concat(faults(t));
            f.forEach(function (x) { bad.push(WIDTHS[i] + ": " + x); });
            if (args.shot && args.shot.indexOf(WIDTHS[i]) >= 0) {
                g.scrollIntoView({ block: "center" });
                await B.sleep(200);
                window.cdpShot(JSON.stringify({ name: "gyro-" + WIDTHS[i] }));
                await B.sleep(500);
                t.scrollIntoView({ block: "center" });
                await B.sleep(200);
                window.cdpShot(JSON.stringify({ name: "touch-" + WIDTHS[i] }));
                await B.sleep(500);
            }
            out.notes.push(WIDTHS[i] + ": the gyro's readings have " + g.querySelector(".live-accel").getBoundingClientRect().width.toFixed(0) + ", "
                + (g.closest(".part-body-panel").classList.contains("side") ? "beside" : "under") + " the settings"
                + (f.length ? ", " + f.length + " faults" : ""));
        }
        if (bad.length) throw new Error(bad.length + " faults: " + bad.slice(0, 12).join("; "));
        out.records.push({ line: 8895, check: "at " + WIDTHS.length + " widths from " + WIDTHS[0] + " to " + WIDTHS[WIDTHS.length - 1] + " both live views stand whole inside their wells" });

        await B.viewSize(1440, 900);
        // An input picked in a list with words of its own over it: where the
        // name starts in its box, against the words before it and those of
        // the other lists of the line.
        async function nameStarts(select, line, member, command, what) {
            var fold = select.closest(".fold-part"), wasOpen = fold.classList.contains("expanded");
            var head = fold.querySelector(":scope > .fold-line > .fold-head");
            if (!wasOpen) {
                B.click(head, "the line " + line);
                await B.waitFor(function () { return shown(select.boxCombo.box); }, 4000, "the line " + line + " open");
                await B.sleep(500);
            }
            var words = select.closest(".picker-grid").querySelector(".picker-words");
            if (pad[member]) throw new Error("an input is picked already at " + what);
            var edge = select.boxCombo.box.getBoundingClientRect().left, before = left(words) - edge;
            await B.comboPick(select, function (o) { return o.index === 0; }, what);
            await B.waitFor(function () { return !shown(words) && B.comboShows(select); }, 5000, "the picked input's name");
            var after = left(select.boxCombo.box.querySelector(".ui-combo-text")) - select.boxCombo.box.getBoundingClientRect().left;
            var others = all(fold, "select").filter(function (s) { return s !== select && s.boxCombo && shown(s.boxCombo.box) && !s.classList.contains("route-picker"); }).map(function (s) {
                return left(s.boxCombo.box.querySelector(".ui-combo-text")) - s.boxCombo.box.getBoundingClientRect().left;
            });
            out.notes.push(what + ": in their boxes Unassigned starts at " + before.toFixed(1) + ", the picked name at " + after.toFixed(1) + ", the other boxes' words at " + others.map(function (x) { return x.toFixed(1); }).join(", "));
            if (args.shot) { window.cdpShot(JSON.stringify({ name: member })); await B.sleep(600); }
            M.invoke(pad, command, null);
            await B.waitFor(function () { return !pad[member]; }, 5000, "the pick taken back");
            if (!wasOpen) B.click(head, "the line " + line);
            if (Math.abs(after - before) > 0.6 || !others.length || others.some(function (x) { return Math.abs(x - after) > 0.6; })) throw new Error("the picked input's name starts at " + after.toFixed(1) + " of the box " + what + ", not at " + before.toFixed(1));
        }
        var engage = await B.waitFor(function () { return all(document, "select.motion-input-picker")[0]; }, 5000, "Aim Engage Button's picker");
        await nameStarts(engage, "Engage", "GyroAimEngageSelectedInput", "ResetGyroAimEngageButtonCommand", "Aim Engage Button");
        M.set(pad, "SelectedConfigTab", FORCE);
        var route = await B.waitFor(function () { return all(document, "select.route-picker")[0]; }, 8000, "the activator's picker");
        await nameStarts(route, "Trigger Routing", "LeftTriggerRouteActivatorSelectedInput", "ResetLeftTriggerRouteActivatorCommand", "Activator");
        out.records.push({ line: 9154, check: "a picked input's name starts where Unassigned and the other boxes' words do, in Engage and in Trigger Routing" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try { await B.viewSize(); } catch (e) { /* the window's size alone */ }
        try { if (pad && tabWas !== null && !made) M.set(pad, "SelectedConfigTab", tabWas); } catch (e) { /* the controller has gone */ }
        if (made && pad) M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: pad.PadIndex });
        location.hash = startHash;
        await B.sleep(300);
    }
    if (!out.ok) out.records = [];
    return out;
})()
