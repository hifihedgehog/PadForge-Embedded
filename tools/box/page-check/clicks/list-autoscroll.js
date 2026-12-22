// Holds the left button on an open combo box's list and takes the real
// mouse past the list's top and foot, on stand-in boxes the run puts on
// the page (controls/controls.js, watchRelease). It needs no slot and
// writes nothing to the box.
//
// WPF's ComboBox scrolls its open list while the left button is held off
// the list, once the pointer has been over the items: on each move
// (OnMouseMove, wpf 3cff265 ComboBox.cs 1762-1802) and on a timer of four
// fifths of the double-click time, 400 ms at Windows' own 500 (1186-1211
// and 1849-1856, ItemsControl.cs 3306-3316). Past the top it takes the line
// up and past the foot the line down, and where that moves nothing the line
// left or right (DoAutoScroll, ItemsControl.cs 3323-3371), so a list in
// columns goes sideways. An editable box's list only lights the item
// (FocusItem, ComboBox.cs 1073-1104, picks for a keyboard alone).
// The checks, each also in a right-to-left box:
// - Held under the list with the pointer still, the light goes down an item
//   about every 400 ms, and the list scrolls to keep it in view.
// - Each move under the list takes it on by one more. Over the list it goes
//   up, on a move and on the timer.
// - A disabled item is passed over.
// - A press on the closed box, drawn through the list, does the same.
// - It stops while the pointer is back over the list, when the button is let
//   go and before the pointer has been over the items.
// - A press on the list's scroll bar holds the mouse, so nothing goes on.
// - The release off the list closes it with nothing picked.
// The notes give item numbers and times only.
(async function () {
    "use strict";
    var B = window.BoxClick, UI = window.BoxUI;
    var args = window.__boxClick || {};
    var out = B.result("App.xaml"), made = [], held = false, last = [0, 0], fails = [], rootDir = document.documentElement.dir;

    function popup() { return document.querySelector(".ui-combo-popup:not(.closing)"); }
    function lit() { var p = popup(), n = p && p.querySelector(".ui-combo-item.highlight"); return n ? +n.dataset.index : -1; }
    function listBox() { return popup().querySelector(".ui-combo-list"); }
    async function to(x, y) { last = [x, y]; await B.mouse("mouseMoved", x, y, held ? 1 : 0); }
    async function down() { held = true; await B.mouse("mousePressed", last[0], last[1], 1); }
    async function up() { held = false; await B.mouse("mouseReleased", last[0], last[1], 0); }
    function off(what) { fails.push(what); }

    // The page itself turns right to left for rtl, as data/words.js turns it
    // for the box's language.
    function stand(kind, rtl, o) {
        document.documentElement.dir = rtl ? "rtl" : "ltr";
        var host = document.createElement("div");
        host.style.cssText = "position:fixed;z-index:60;top:300px;left:600px;width:200px";
        if (kind === "edit") {
            var span = document.createElement("span"), input = document.createElement("input");
            span.setAttribute("data-ui", "EditableComboBox");
            span.style.cssText = "display:flex;box-sizing:border-box;width:100%;min-width:0";
            input.comboItems = [];
            for (var i = 0; i < 30; i++) input.comboItems.push("Item " + (i + 1));
            input.setAttribute("aria-label", "Stand-in");
            span.appendChild(input);
            host.appendChild(span);
        } else {
            var sel = document.createElement("select");
            sel.setAttribute("data-ui", "ComboBox");
            sel.setAttribute("aria-label", "Stand-in");
            if (kind === "grid") {
                sel.setAttribute("data-columns", "3");
                sel.setAttribute("data-popup-class", "list-autoscroll-cards");
            }
            for (var j = 0; j < (o && o.count || 30); j++) {
                var op = document.createElement("option");
                op.textContent = "Item " + (j + 1);
                if (o && o.disabled === j) op.disabled = true;
                sel.appendChild(op);
            }
            host.appendChild(sel);
        }
        document.body.appendChild(host);
        made.push(host);
        UI.upgrade(host);
        var node = host.querySelector("select") || host.querySelector("input"), api = node.boxCombo;
        api.box.style.width = "100%";
        api.box.style.boxSizing = "border-box";
        var changes = { count: 0 };
        node.addEventListener("change", function () { changes.count++; });
        node.addEventListener("textchanged", function () { changes.count++; });
        return { api: api, node: node, changes: changes };
    }
    function chevronAt(s) {
        var r = s.api.box.querySelector(".ui-combo-chevron").getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
    }
    async function open(s, what) {
        await to.apply(null, chevronAt(s));
        await down();
        await up();
        await B.waitFor(popup, 2000, what + "'s list");
        await B.waitFor(function () { return popup().getAnimations().length === 0; }, 2000, what + "'s list to come to rest");
    }
    function itemAt(i) {
        var n = popup().querySelectorAll(".ui-combo-item")[i], r = n.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
    }
    // The items the light went to over ms, each with the time it took.
    async function watch(ms) {
        var seen = [lit()], times = [performance.now()], start = times[0];
        while (performance.now() - start < ms) {
            await B.sleep(10);
            var n = lit();
            if (n !== seen[seen.length - 1]) { seen.push(n); times.push(performance.now()); }
        }
        var gaps = [];
        for (var i = 2; i < times.length; i++) gaps.push(Math.round(times[i] - times[i - 1]));
        return { seen: seen, gaps: gaps };
    }
    function steps(seen, by) {
        for (var i = 1; i < seen.length; i++) if (seen[i] - seen[i - 1] !== by) return false;
        return seen.length > 1;
    }
    function clear() { made.splice(0).forEach(function (n) { n.remove(); }); }

    try {
        B.deadline(args.limitMs || 200000);
        await B.focusPage(true);
        var runs = [["stock", false], ["stock", true], ["edit", false], ["edit", true]];
        for (var q = 0; q < runs.length; q++) {
            var kind = runs[q][0], rtl = runs[q][1], what = (kind === "edit" ? "the editable box" : "the plain box") + (rtl ? " right to left" : "");
            B.step(what);
            var s = stand(kind, rtl);
            await open(s, what);
            var box = listBox().getBoundingClientRect(), mid = box.left + box.width / 2;

            // Pressed on an item, then held under the list.
            await to.apply(null, itemAt(2));
            await down();
            await B.sleep(500);
            var before = lit();
            await to(mid, box.bottom + 60);
            var first = lit(), w = await watch(2100), scrolled = listBox().scrollTop;
            if (before !== 2 || first !== 3 || !steps(w.seen, 1) || w.seen.length < 5 || w.gaps.some(function (g) { return g < 330 || g > 520; }) || !(scrolled > 0))
                off(what + ": held under the list");
            out.notes.push(what + ", held under its list: item " + (before + 1) + ", then " + w.seen.map(function (n) { return n + 1; }).join(" ")
                + ", ms between " + w.gaps.join(" ") + ", scrolled " + Math.round(scrolled));
            // The last lit item is whole in the list's view.
            var li = popup().querySelectorAll(".ui-combo-item")[Math.max(0, lit())].getBoundingClientRect();
            if (li.bottom > box.bottom + 0.5 || li.top < box.top - 0.5) off(what + ": the lit item stands outside the list");

            // Each move there takes it on by one more.
            var from = lit();
            await to(mid + 1, box.bottom + 61);
            await to(mid + 2, box.bottom + 62);
            await to(mid + 3, box.bottom + 63);
            var moved = lit() - from;
            if (moved < 3 || moved > 4) off(what + ": three moves under the list");
            out.notes.push(what + ", three moves under its list: " + moved + " items on");

            // Back over the list, nothing goes on.
            await to(mid, box.top + 20);
            var still = await watch(900);
            if (still.seen.length !== 1) off(what + ": held over the list");

            // Over the list it goes up. The timer runs on from the press, so it
            // can add a step of its own before the move's call is back.
            from = lit();
            await to(mid, box.top - 60);
            var one = lit(), u = await watch(1300);
            if ((one !== from - 1 && one !== from - 2) || !steps(u.seen, -1) || u.seen.length < 3) off(what + ": held over the list's top");
            out.notes.push(what + ", held over its list's top: item " + (from + 1) + ", then " + u.seen.map(function (n) { return n + 1; }).join(" "));

            // Let go there: the list closes with nothing picked, and nothing
            // goes on after it.
            await up();
            await B.sleep(60);
            if (popup()) off(what + ": the release off the list left it open");
            if (s.changes.count) off(what + ": the release off the list picked an item");
            clear();
        }

        // A press on the closed box, drawn through the list.
        B.step("a press on the closed box");
        for (var c = 0; c < 2; c++) {
            var s2 = stand("stock", c === 1, { count: 30, disabled: 4 });
            await to.apply(null, chevronAt(s2));
            await down();
            await B.waitFor(popup, 2000, "the list the press opens");
            await B.waitFor(function () { return popup().getAnimations().length === 0; }, 2000, "the list to come to rest");
            var b2 = listBox().getBoundingClientRect();
            // Before the pointer has been over the items, nothing goes on.
            await to(b2.right + 200, b2.bottom + 100);
            var none = await watch(900);
            if (none.seen.length !== 1) off("a press on the closed box: went on before the items");
            await to.apply(null, itemAt(3));
            await to(b2.left + 50, b2.bottom + 40);
            // Item 5 is disabled, so the light goes from 4 to 6.
            var over = lit();
            if (over !== 5) off("a press on the closed box: the disabled item");
            out.notes.push("a press on the closed box" + (c === 1 ? " right to left" : "") + ": nothing before the items, then item 4 to item " + (over + 1) + " past a disabled one");
            await up();
            await B.sleep(60);
            if (popup()) off("a press on the closed box: the release off the list left it open");
            if (s2.changes.count) off("a press on the closed box: the release picked an item");
            clear();
        }

        // The list's scroll bar holds the mouse while it is pressed.
        B.step("the list's scroll bar");
        var s3 = stand("stock", false);
        await open(s3, "the plain box");
        var thumb = popup().querySelector(".ui-scrollbar-thumb"), b3 = listBox().getBoundingClientRect();
        await to.apply(null, itemAt(1));
        var tr = thumb.getBoundingClientRect();
        await to(tr.left + tr.width / 2, tr.top + tr.height / 2);
        var litBefore = lit();
        await down();
        await to(tr.left + tr.width / 2, b3.bottom + 80);
        var bar = await watch(900);
        if (bar.seen.length !== 1 || lit() !== litBefore) off("the list's scroll bar: the light went on");
        out.notes.push("the scroll bar held under the list: the light stayed on item " + (lit() + 1));
        await up();
        if (popup()) s3.api.close();
        clear();

        // A list in columns: past its foot the line down, then, where no line
        // is left below, past its side the line sideways.
        B.step("a list in columns");
        for (var g = 0; g < 2; g++) {
            var s4 = stand("grid", g === 1, { count: 9 });
            await open(s4, "the list in columns");
            var b4 = listBox().getBoundingClientRect(), tag = "a list in columns" + (g === 1 ? " right to left" : "");
            await to.apply(null, itemAt(1));
            await down();
            await to(b4.left + b4.width / 2, b4.bottom + 40);
            var g1 = lit();
            await to(b4.left + b4.width / 2 + 1, b4.bottom + 40);
            var g2 = lit();
            // Item 8 is in the last row: down goes nowhere, and the pointer
            // past the right edge as well takes it to the right.
            await to(b4.right + 40, b4.bottom + 40);
            var g3 = lit(), wantRight = g === 1 ? 6 : 8;
            await to(b4.left - 40, b4.top + b4.height / 2);
            var g4 = lit();
            out.notes.push(tag + ": item 2, then " + [g1, g2, g3, g4].map(function (n) { return n + 1; }).join(" "));
            if (g1 !== 4 || g2 !== 7 || g3 !== wantRight || g4 !== 7) off(tag);
            await up();
            await B.sleep(60);
            clear();
        }
        if (fails.length) throw new Error(fails.length + " off WPF's: " + fails.join("; "));
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            if (held) await up();
            clear();
            document.documentElement.dir = rootDir;
            await B.focusPage(false);
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    return out;
})()
