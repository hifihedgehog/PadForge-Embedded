// Checks where a combo box's list opens when the view leaves it little
// room, and how far it stands from the view's edges, on stand-in boxes the
// run puts at points of its own choosing (controls/controls.js,
// kinds.ComboBox and kinds.EditableComboBox). It needs no slot and writes
// nothing to the box. The view stands in for the monitor WPF measures.
//
// WPF sizes, picks a side and moves a Popup in that order (wpf 3cff265):
// - The popup, its margin with it, is held to the taller of the room under
//   the box and the room over it (GetPopupRootLimits and RestrictSize,
//   Popup.cs 2222-2263 and 2618-2645, PopupRoot.cs 137-200).
// - Placement Bottom tries the list under the box, then over it, and takes
//   the one that shows more of the list, the first where it shows whole
//   (Popup.cs 2046-2113 and 2513-2514).
// - The popup then moves onto the screen with its margin (2123-2206), which
//   is 30 at a stock list's sides and foot and none over it (wpfui 4.3.0
//   ComboBox.xaml 273-276, EffectThicknessDecorator.cs 163-166 and
//   197-203), and none at all on the mode picker's (PadPage.xaml 612-617).
// - Under a right-to-left line the right edges meet (Popup.cs 2345-2358),
//   and the move is the screen's, the same as under left to right.
// The notes give places in the view and sizes only.
(async function () {
    "use strict";
    var B = window.BoxClick, UI = window.BoxUI;
    var args = window.__boxClick || {};
    var out = B.result("App.xaml"), made = [], sized = false, fails = [], covered = 0, rootDir = document.documentElement.dir;

    function near(a, b) { return Math.abs(a - b) <= 1; }
    function popup() { return document.querySelector(".ui-combo-popup:not(.closing)"); }

    // A box width wide with its top left at x, y, or with right given, its
    // right edge that far from the view's. kind: "stock", "edit" or "cards",
    // a box whose list takes a template's own popup as the mode picker's.
    // The page itself turns right to left for rtl, as data/words.js turns it
    // for the box's language.
    function stand(kind, o) {
        document.documentElement.dir = o.rtl ? "rtl" : "ltr";
        var host = document.createElement("div");
        host.style.cssText = "position:fixed;z-index:60;top:" + o.y + "px;width:" + o.w + "px;"
            + (o.right === undefined ? "left:" + o.x + "px" : "right:" + o.right + "px");
        var words = [];
        for (var i = 0; i < (o.count || 12); i++) words.push("Item " + (i + 1) + (o.wide ? " with a name far wider than the box it opens under" : ""));
        if (kind === "edit") {
            var span = document.createElement("span"), input = document.createElement("input");
            span.setAttribute("data-ui", "EditableComboBox");
            span.style.cssText = "display:flex;box-sizing:border-box;width:100%;min-width:0";
            input.comboItems = words;
            input.setAttribute("aria-label", "Stand-in");
            span.appendChild(input);
            host.appendChild(span);
        } else {
            var sel = document.createElement("select");
            sel.setAttribute("data-ui", "ComboBox");
            sel.setAttribute("aria-label", "Stand-in");
            if (kind === "cards") {
                sel.setAttribute("data-popup-class", "list-place-cards");
                sel.setAttribute("data-drop-gap", "4");
            }
            words.forEach(function (w) { var op = document.createElement("option"); op.textContent = w; sel.appendChild(op); });
            host.appendChild(sel);
        }
        document.body.appendChild(host);
        made.push(host);
        UI.upgrade(host);
        var api = (host.querySelector("select") || host.querySelector("input")).boxCombo;
        api.box.style.width = "100%";
        api.box.style.boxSizing = "border-box";
        api.host = host;
        return api;
    }

    // What the stand-in box holds: its picked item, or its text.
    function held(api) {
        var sel = api.box.parentNode && api.host.querySelector("select");
        return sel ? sel.selectedIndex : api.host.querySelector("input").value;
    }

    // Opens the box's list with the real mouse and reads it once it rests.
    // The press is near the box's foot, where a list moved up over its box
    // lies under the pointer as the button comes up. That plain click opens
    // the list and picks nothing (controls.js, watchRelease).
    async function read(api, what) {
        var b = api.box.getBoundingClientRect(), was = held(api);
        var chevron = api.box.querySelector(".ui-combo-chevron").getBoundingClientRect();
        var px = chevron.left + chevron.width / 2, py = b.bottom - 6;
        await B.mouse("mouseMoved", px, py, 0);
        await B.mouse("mousePressed", px, py, 1);
        await B.sleep(80);
        var on = document.elementFromPoint(px, py);
        if (on && on.closest(".ui-combo-item")) covered++;
        await B.mouse("mouseReleased", px, py, 0);
        await B.sleep(60);
        if (held(api) !== was) throw new Error("the click that opened " + what + "'s list picked from it");
        var p = await B.waitFor(popup, 2000, what + "'s list");
        await B.waitFor(function () { return p.getAnimations().length === 0; }, 2000, what + "'s list to come to rest");
        var r = p.getBoundingClientRect(), items = p.querySelectorAll(".ui-combo-item");
        var got = { box: b, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, items: items.length };
        api.close();
        await B.waitFor(function () { return !popup(); }, 2000, what + "'s list to close");
        await B.sleep(60);
        return got;
    }
    function say(g) {
        return "box " + [g.box.left, g.box.top, g.box.right, g.box.bottom].map(Math.round).join(",")
            + ", list " + [g.left, g.top, g.right, g.bottom].map(Math.round).join(",");
    }
    // wants: what each edge of the list should stand at.
    function check(what, g, wants) {
        var off = [];
        Object.keys(wants).forEach(function (k) { if (!near(g[k], wants[k])) off.push(k + " " + g[k].toFixed(1) + " for " + wants[k].toFixed(1)); });
        out.notes.push(what + ": " + say(g) + (off.length ? ", off: " + off.join(", ") : ", as WPF's"));
        if (off.length) fails.push(what);
    }
    function clear() { made.splice(0).forEach(function (n) { n.remove(); }); }

    try {
        B.deadline(args.limitMs || 120000);
        await B.focusPage(true);
        await B.viewSize(900, 700);
        sized = true;
        var kinds = ["stock", "edit"];
        for (var k = 0; k < kinds.length; k++) {
            var kind = kinds[k], name = kind === "edit" ? "the editable box's list" : "the plain box's list";
            for (var d = 0; d < 2; d++) {
                var rtl = d === 1, tag = name + (rtl ? " right to left" : "");
                B.step(tag);
                var x = 300, w = 200;

                // Room on every side: under the box by the Popup's offset.
                await B.viewSize(900, 700);
                var api = stand(kind, { x: x, y: 200, w: w, rtl: rtl });
                var g = await read(api, tag), full = g.height;
                check(tag + " with room all round", g, rtl ? { top: g.box.bottom + 1, right: g.box.right } : { top: g.box.bottom + 1, left: g.box.left });
                clear();

                // The list fits under the box with 10 to spare, and there is
                // more room over it: it stays under, moved up until its
                // margin of 30 is on the view.
                var y = 400, boxH = g.box.height, vh = Math.round(y + boxH + 1 + full + 10);
                await B.viewSize(900, vh);
                api = stand(kind, { x: x, y: y, w: w, rtl: rtl });
                g = await read(api, tag);
                check(tag + " with 10 to spare under it", g, { bottom: vh - 30, height: full });
                clear();

                // Over the box: more of the list shows there, and the room
                // over the box holds the list and its margin.
                await B.viewSize(900, y + Math.round(boxH) + 60);
                api = stand(kind, { x: x, y: y, w: w, rtl: rtl });
                g = await read(api, tag);
                check(tag + " with 60 under the box", g, { bottom: g.box.top + 1, height: full });
                clear();

                // Less room than the list needs on either side: it is held to
                // the taller side less its margin, and with that it shows
                // whole under the box.
                y = 120;
                vh = Math.round(y + boxH + 1 + 140);
                await B.viewSize(900, vh);
                api = stand(kind, { x: x, y: y, w: w, rtl: rtl });
                g = await read(api, tag);
                var room = Math.max(vh - (g.box.bottom + 1), g.box.top + 1);
                check(tag + " in a short view", g, { top: g.box.bottom + 1, height: room - 30 });
                clear();
                await B.viewSize(900, 700);

                // Past the view's right edge, and past its left: 30 in from
                // it, since the margin goes with the list.
                api = stand(kind, { right: 10, y: 200, w: 120, wide: true, rtl: rtl });
                g = await read(api, tag);
                check(tag + " by the right edge", g, rtl ? { right: 900 - 30, top: g.box.bottom + 1 } : { right: 900 - 30, top: g.box.bottom + 1 });
                clear();
                api = stand(kind, { x: 10, y: 200, w: 120, wide: true, rtl: rtl });
                g = await read(api, tag);
                check(tag + " by the left edge", g, { left: 30, top: g.box.bottom + 1 });
                clear();

                // A box as wide as a phone's view: the list keeps its margin
                // on both sides.
                await B.viewSize(360, 700);
                api = stand(kind, { x: 10, y: 200, w: 340, rtl: rtl });
                g = await read(api, tag);
                check(tag + " under a box as wide as a narrow view", g, { left: 30, right: 330 });
                clear();
                await B.viewSize(900, 700);
            }
        }

        // A template's own popup, as the mode picker's: 4 under its box, and
        // its edge on the view's, since it has no margin.
        B.step("a template's own popup");
        for (var e = 0; e < 2; e++) {
            var right = e === 1, t = "a template's own popup" + (right ? " right to left" : "");
            var a2 = stand("cards", right ? { x: 10, y: 200, w: 120, wide: true, rtl: true } : { right: 10, y: 200, w: 120, wide: true });
            var g2 = await read(a2, t);
            check(t + " by the edge", g2, right ? { left: 0, top: g2.box.bottom + 4 } : { right: 900, top: g2.box.bottom + 4 });
            clear();
        }

        // The same place, with the button held and the pointer moved up by
        // two items before it comes up: that release picks.
        for (var m = 0; m < 2; m++) {
            var kind2 = kinds[m], what2 = kind2 === "edit" ? "the editable box" : "the plain box";
            B.step(what2 + ", a press held and moved");
            await B.viewSize(900, 700);
            var a3 = stand(kind2, { x: 300, y: 400, w: 200 }), b3 = a3.box.getBoundingClientRect();
            var c3 = a3.box.querySelector(".ui-combo-chevron").getBoundingClientRect(), hx = c3.left + c3.width / 2, was3 = held(a3);
            await B.mouse("mouseMoved", hx, b3.bottom - 6, 0);
            await B.mouse("mousePressed", hx, b3.bottom - 6, 1);
            var p3 = await B.waitFor(popup, 2000, what2 + "'s list");
            await B.waitFor(function () { return p3.getAnimations().length === 0; }, 2000, what2 + "'s list to come to rest");
            var it3 = p3.querySelectorAll(".ui-combo-item")[2].getBoundingClientRect();
            await B.mouse("mouseMoved", hx, it3.top + it3.height / 2, 1);
            await B.mouse("mouseReleased", hx, it3.top + it3.height / 2, 0);
            await B.waitFor(function () { return !popup(); }, 2000, what2 + "'s list to close on the pick");
            if (held(a3) === was3) throw new Error("a press on " + what2 + " held and moved to an item picked nothing");
            out.notes.push(what2 + ": a press held and moved to the third item picked it");
            clear();
        }
        out.notes.push(covered + " of the lists lay over the pointer as the click that opened them ended, and none took it as a pick");
        if (covered < 4) fails.push("only " + covered + " lists lay over the pointer, so the plain click was not tried enough");
        if (fails.length) throw new Error(fails.length + " off WPF's place: " + fails.join("; "));
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        clear();
        document.documentElement.dir = rootDir;
        try {
            if (sized) await B.viewSize();
            await B.focusPage(false);
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    return out;
})()
