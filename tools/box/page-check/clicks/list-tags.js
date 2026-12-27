// Measures the List of a controller's Mappings (pages/pad-mappings.js,
// PadPage.xaml 2104-2193 and 1276-1530 at 6eb1a2d43) at the window widths from a phone's
// to a large screen's, on a box with a connected controller. The run makes
// an Xbox controller driven by the first controller it finds and deletes it
// at the end. What it checks:
// - A tag with a live level shows its input's name and its mode whole, with
//   a bar 84 wide, wherever its cell has the room for them. Short of room
//   the bar gives way first (ListTagPanel).
// - In an open row no button, switch, box or picker of a source stands on
//   another one, and the source's picker is 140 wide at the least. The same
//   with longer words for Record and Remove, as some languages have, though
//   a phone's line may leave the picker less.
// "shot" in --set names widths whose picture is kept.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, index = -1;
    var WIDTHS = args.widths || [360, 412, 480, 640, 641, 768, 912, 1024, 1060, 1080, 1100, 1112, 1130, 1150, 1180, 1280, 1366, 1400, 1440, 1458, 1470, 1480, 1490, 1500, 1520, 1536,
        1600, 1680, 1920, 2560];

    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function all(scope, sel) { return Array.prototype.slice.call(scope.querySelectorAll(sel)); }
    function shown(el) { return !!el && el.getClientRects().length > 0; }
    function rect(el) { return el.getBoundingClientRect(); }
    function cut(el) { return el.scrollWidth > el.clientWidth ? el.scrollWidth - el.clientWidth : 0; }
    function table() { return document.querySelector("#pad-section-host .pm-row") && document.querySelector("#pad-section-host .pm-row").parentNode; }

    // The tags whose words are cut with room beside them, and the bars that
    // gave way with room beside them.
    function tagFaults() {
        var bad = [];
        all(table(), ".pm-tag").filter(shown).forEach(function (t) {
            var cell = t.closest(".pm-tags"), name = t.querySelector(".pm-tag-text"), mode = t.querySelector(".pm-tag-mode"), bar = t.querySelector(".pm-bar");
            var room = rect(cell).width - rect(t).width - parseFloat(getComputedStyle(t).marginInlineEnd);
            var short = (bar ? 84 - rect(bar).width : 0) + (mode ? cut(mode) : 0);
            // A name past 190 is cut by the style itself (2119).
            if (rect(name).width < 189.5) short += cut(name);
            if (short > 0.5 && room > 0.5) bad.push(name.textContent + " is " + short.toFixed(1) + " short with " + room.toFixed(1) + " beside it");
            var lost = document.createRange();
            lost.selectNodeContents(name);
            if (rect(name).width < 189.5 && rect(lost).width - rect(name).width > 0.05 && room > 0.5) bad.push(name.textContent + " is " + (rect(lost).width - rect(name).width).toFixed(3) + " too wide for its place");
        });
        return bad;
    }
    // The parts a person presses in the open row, two and two on one place.
    function overlaps() {
        var bad = [], parts = all(document.querySelector(".pm-details"), "button, input, .ui-combo, .switch-check-box, .ui-slider, .sl-label").filter(function (p) {
            var r = rect(p);
            return shown(p) && r.width > 1 && r.height > 1 && getComputedStyle(p).visibility !== "hidden" && getComputedStyle(p).opacity !== "0";
        });
        function named(p) { return (p.getAttribute("aria-label") || p.title || p.textContent || p.className).trim().slice(0, 40); }
        for (var i = 0; i < parts.length; i++) for (var j = i + 1; j < parts.length; j++) {
            if (parts[i].contains(parts[j]) || parts[j].contains(parts[i])) continue;
            if (parts[i].closest(".switch-check-box") && parts[i].closest(".switch-check-box") === parts[j].closest(".switch-check-box")) continue;
            var a = rect(parts[i]), b = rect(parts[j]);
            var w = Math.min(a.right, b.right) - Math.max(a.left, b.left), hgt = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (w > 0.5 && hgt > 0.5) bad.push(named(parts[i]) + " and " + named(parts[j]) + " share " + w.toFixed(0) + " by " + hgt.toFixed(0));
        }
        return bad;
    }

    // The pickers of the open row's sources that are narrower than their 140.
    function narrowPickers() {
        return all(document.querySelector(".pm-details"), ".sl-own > .ui-combo").filter(function (p) { return shown(p) && rect(p).width < 139.5; })
            .map(function (p) { return "a source's picker is " + rect(p).width.toFixed(0) + " wide"; });
    }

    try {
        B.deadline(args.limitMs || 150000);
        var root = await B.waitFor(function () { var r = M.root(); return r && r.Live && r.Live.Engine && r.Live.Engine.FirstRunDeviceGuid && r; }, 30000, "a controller on the box");
        var had = list(root.Pads).map(function (p) { return p.PadIndex; });
        S.expectMove(false);
        M.invoke(root, "CreateController", { Type: "Xbox", Device: root.Live.Engine.FirstRunDeviceGuid });
        var pad = await B.waitFor(function () { return list(M.root().Pads).filter(function (p) { return had.indexOf(p.PadIndex) < 0; })[0]; }, 15000, "the controller");
        index = pad.PadIndex;
        await B.waitFor(function () { return list(pad.Mappings).some(function (m) { return m.HasAnySource === true; }); }, 15000, "its rows with a source");
        await B.viewSize(1440, 1000);
        location.hash = "#/pad/" + (index + 1);
        await B.waitFor(function () { return shown(document.querySelector(".pm-headrow")); }, 15000, "the controller's Mappings");
        await B.sleep(800);
        if (!table()) B.click(all(document, ".pm-headrow .segment").filter(function (b) { return b.textContent === "List"; })[0], "the List");
        await B.waitFor(function () { return table(); }, 8000, "the list");
        all(document, ".pm-band").forEach(function (b) { if (b.getAttribute("aria-expanded") === "false") b.click(); });
        await B.waitFor(function () { return all(table(), ".pm-tag .pm-bar").length >= 4; }, 8000, "the tags with a live level");

        async function walk(what, faults) {
            var bad = [];
            for (var i = 0; i < WIDTHS.length; i++) {
                await B.viewSize(WIDTHS[i], 1000);
                await B.sleep(220);
                var found = faults();
                // The row lays itself out anew after the width has changed,
                // which takes longer on a busy computer.
                if (found.length) { await B.sleep(500); found = faults(); }
                found.forEach(function (f) { bad.push(WIDTHS[i] + " wide: " + f); });
                if (list(args.shot).indexOf(WIDTHS[i]) >= 0 && window.cdpShot) { window.cdpShot(JSON.stringify({ name: what + "-" + WIDTHS[i] })); await B.sleep(400); }
            }
            return bad;
        }
        B.step("the tags");
        var bad = await walk("tags", tagFaults);
        out.notes.push(all(table(), ".pm-tag").length + " tags at " + WIDTHS.length + " widths: " + (bad.length ? bad.length + " faults" : "none cut with room beside it"));
        if (bad.length) throw new Error(bad.slice(0, 6).join(", "));
        out.records.push({ line: 2104, check: "a tag shows its input's name, its level's bar at 84 and its mode whole wherever its cell has the room, at " + WIDTHS.length + " widths" });

        B.step("an open row");
        await B.viewSize(1440, 1000);
        await B.sleep(300);
        var row = all(table(), ".pm-row").filter(function (r) { return r.querySelector(".pm-tag .pm-bar"); })[0];
        row.scrollIntoView({ block: "center" });
        B.click(row.querySelector(".pm-chevron"), "a row's chevron");
        await B.waitFor(function () { return shown(document.querySelector(".pm-details")); }, 5000, "the open row");
        await B.sleep(400);
        bad = await walk("open", function () { return overlaps().concat(narrowPickers()); });
        out.notes.push("the open row at " + WIDTHS.length + " widths: " + (bad.length ? bad.length + " faults" : "nothing stands on anything"));
        if (bad.length) throw new Error(bad.slice(0, 6).join(", "));
        out.records.push({ line: 1276, check: "in an open row no part of a source stands on another and its picker is 140 wide at the least, at " + WIDTHS.length + " widths" });

        B.step("longer words for Record and Remove");
        var words = all(document.querySelector(".pm-details"), ".sl-ownrecord > span:last-child, .sl-remove");
        if (words.length < 2) throw new Error("the open row has no Record or no Remove");
        words.forEach(function (w) { w.textContent = [w.textContent, w.textContent, w.textContent].join(" "); });
        bad = await walk("record", function () { return overlaps().concat(innerWidth < 480 ? [] : narrowPickers()); });
        out.notes.push("with longer words for Record and Remove: " + (bad.length ? bad.length + " faults" : "nothing stands on anything"));
        if (bad.length) throw new Error("with longer words for Record and Remove " + bad.slice(0, 6).join(", "));
        out.records.push({ line: 1276, check: "with longer words for Record and Remove no part of a source stands on another, and past a phone's width the picker keeps its 140" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    }
    try {
        await B.viewSize();
        if (index >= 0) {
            M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: index });
            await B.waitFor(function () { return !list(M.root().Pads).some(function (p) { return p.PadIndex === index; }); }, 10000, "the controller's delete");
        }
        location.hash = startHash;
    } catch (e) {
        out.ok = false;
        out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
    }
    return out;
})()
