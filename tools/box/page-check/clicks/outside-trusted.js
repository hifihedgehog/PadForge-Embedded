// Presses outside an open kit menu with the real mouse, through cdp.py's
// cdpMouse binding, as list-edges.js does for the stock lists. The menu is
// the pad page's More menu (pages/pad.js openMore), which holds the mouse
// while it is open (pad-kit.js holdMouse). A left or right press outside
// closes it and a middle press closes nothing, and the rest of a left or a
// middle press reaches nothing on the page (pad-kit.js swallowRest and
// BoxUI.restOfPress, after MenuBase.cs 151-180 and 806-823). After a right
// press the menu has let the mouse go (MenuBase.cs 862-865), so its release
// reaches the page and raises the context menu of what is under the pointer
// (PopupControlService.cs 190-210). A right press on an item, released
// there, runs it, and what comes after that release reaches nothing. The
// press after each reaches the page whole. The run makes slot 1 as Add a
// Controller's Xbox tile does when the box lists no slot (MainWindow.xaml.cs
// 6264-6281), and deletes it at the end, whatever happened before. It
// writes nothing else to the box. The notes give event kinds, counts and
// class names only.
//
// window.__boxClick holds the run's settings: slot (the route's slot
// number, 1 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var slot = args.slot || 1;
    var pad = null, made = false, startHash = location.hash;
    var KINDS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "auxclick", "contextmenu"];
    // What takes a press, so a point under none of these is one where a
    // whole press does nothing.
    var TAKERS = "button, a, input, select, textarea, label, summary, [role], [tabindex], [contenteditable], [draggable=true], canvas";

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function popup() { return document.querySelector(".kit-menu-popup"); }
    function more() { return document.querySelector(".pad-more"); }
    function center(node) {
        var r = node.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }

    // What the browser raised, in its order, as the window's capture hears
    // it before any listener the page adds later, and what of it reached
    // the document.
    var order = [], reached = {}, reachedOrder = [];
    function heard(e) { if (e.isTrusted) order.push(e.type); }
    function got(e) {
        if (!e.isTrusted) return;
        reached[e.type] = (reached[e.type] || 0) + 1;
        reachedOrder.push(e.type);
    }
    function fresh() { order = []; reached = {}; reachedOrder = []; }
    function tally() { return KINDS.map(function (k) { return k + " " + (reached[k] || 0); }).join(", "); }
    function none() { return KINDS.every(function (k) { return !reached[k]; }); }
    function whole() {
        return ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].every(function (k) { return reached[k] === 1; })
            && !reached.auxclick && !reached.contextmenu;
    }

    // A point in the view off the menu and its button, with nothing under
    // it that takes a press. The first of a grid's points, from the top
    // left.
    function plainPoint() {
        var pop = popup(), btn = more();
        for (var y = 12; y < innerHeight - 12; y += 24) {
            for (var x = 12; x < innerWidth - 12; x += 24) {
                var hit = document.elementFromPoint(x, y);
                if (!hit || hit === document.documentElement) continue;
                if ((pop && pop.contains(hit)) || (btn && btn.contains(hit))) continue;
                if (hit.closest(TAKERS)) continue;
                return { x: x, y: y, hit: hit };
            }
        }
        return null;
    }
    function nameOf(node) {
        return node.tagName.toLowerCase() + (typeof node.className === "string" && node.className ? "." + node.className.trim().split(/\s+/).join(".") : "");
    }

    async function press(at, which, mask) {
        await B.mouse("mouseMoved", at.x, at.y, 0);
        await B.mouse("mousePressed", at.x, at.y, mask, 0, which);
        await B.mouse("mouseReleased", at.x, at.y, 0, 0, which);
        await B.sleep(200);
    }

    async function openMenu(what) {
        var c = center(more());
        await B.mouse("mouseMoved", c.x, c.y, 0);
        await B.mouse("mousePressed", c.x, c.y, 1);
        await B.mouse("mouseReleased", c.x, c.y, 0);
        await B.waitFor(function () { return shown(popup()) && more().getAttribute("aria-expanded") === "true"; }, 5000, "the More menu to open " + what);
    }

    // A whole left press at the plain point, after one outside the menu.
    async function next(at, after) {
        fresh();
        await press(at, "left", 1);
        if (!whole()) throw new Error("the press after the " + after + " did not reach the page whole: " + tally() + ", heard " + order.join(" "));
    }

    KINDS.forEach(function (k) {
        window.addEventListener(k, heard, true);
        document.addEventListener(k, got, true);
    });
    try {
        B.deadline(args.limitMs || 120000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        pad = padOf(root);
        if (!pad) {
            if (slot !== 1 || list(root.Pads).length) throw new Error("slot " + slot + " is not listed");
            B.step("slot 1");
            M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
            pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
            made = true;
        }
        location.hash = "#/pad/" + slot;
        await B.waitFor(function () { var b = more(); return shown(b) && b.getBoundingClientRect().width > 0; }, 10000, "the More button");
        out.notes.push(made ? "the run made the slot" : "the slot was there");

        // A left press outside: the menu closes, and nothing of the press
        // reaches the page.
        B.step("a left press outside");
        await openMenu("for the left press");
        var at = plainPoint();
        if (!at) throw new Error("no point in the view off the menu with nothing under it that takes a press");
        out.notes.push("the point pressed is over " + nameOf(at.hit));
        fresh();
        await press(at, "left", 1);
        if (popup() || more().getAttribute("aria-expanded") !== "false") throw new Error("the More menu stayed open after a left press outside it");
        if (!none()) throw new Error("the left press outside reached the page: " + tally() + ", heard " + order.join(" "));
        out.notes.push("left press outside: the menu closed, the page heard nothing, the browser raised " + order.join(" "));
        await next(at, "left press");
        out.notes.push("the press after it reached the page whole: " + order.join(" "));

        // A right press outside: the menu closes. The press reaches nothing,
        // and its release and the context menu reach the page. The browser
        // raises no mouseup, since the page canceled the pointerdown.
        B.step("a right press outside");
        await openMenu("for the right press");
        fresh();
        await press(at, "right", 2);
        if (popup() || more().getAttribute("aria-expanded") !== "false") throw new Error("the More menu stayed open after a right press outside it");
        if (reached.pointerdown || reached.mousedown || reached.click || reached.pointerup !== 1 || reached.contextmenu !== 1)
            throw new Error("the right press outside, whose release alone should reach the page: " + tally() + ", heard " + order.join(" "));
        out.notes.push("right press outside: the menu closed, the page heard " + reachedOrder.join(" ") + ", the browser raised " + order.join(" "));
        await next(at, "right press");
        out.notes.push("the press after it reached the page whole: " + order.join(" "));

        // A middle press outside: the menu stays open, and nothing of the
        // press reaches the page. Escape then closes it.
        B.step("a middle press outside");
        await openMenu("for the middle press");
        fresh();
        await press(at, "middle", 4);
        if (!shown(popup()) || more().getAttribute("aria-expanded") !== "true") throw new Error("the More menu closed on a middle press outside it");
        if (!none()) throw new Error("the middle press outside reached the page: " + tally() + ", heard " + order.join(" "));
        out.notes.push("middle press outside: the menu stayed open, the page heard nothing, the browser raised " + order.join(" "));
        var menu = popup().querySelector(".kit-menu");
        await B.press(document.activeElement && popup().contains(document.activeElement) ? document.activeElement : menu, "Escape", "the More menu");
        await B.waitFor(function () { return !popup() && more().getAttribute("aria-expanded") === "false"; }, 5000, "Escape to close the More menu");
        await next(at, "middle press");
        out.notes.push("the press after it reached the page whole: " + order.join(" "));

        // A right press on the menu's first enabled item, released there,
        // runs the item, as a ContextMenu's item takes the right button
        // (MenuItem.cs 1455-1463 and 1496-1513). The More menu's first is
        // Copy, which puts the slot's settings on the box's clipboard and
        // saves nothing. The press and its release reach the item. What
        // comes after the release, its middle click and on Windows its
        // context menu, reaches nothing (pad-kit.js contextMenu, swallowRest
        // with endSoon), and the press after it reaches the page whole.
        B.step("a right press and release on an item");
        await openMenu("for the right press on an item");
        var items = popup().querySelectorAll(".kit-menu-item"), item = null, index = -1;
        for (var i = 0; i < items.length && !item; i++) {
            if (items[i].getAttribute("aria-disabled") !== "true") { item = items[i]; index = i; }
        }
        if (!item) throw new Error("the More menu has no enabled item");
        // The menu slides in as it opens, so the item's place is read once
        // the slide has ended, and the point must be on the item.
        await B.waitFor(function () { var p = popup(); return p && p.getAnimations({ subtree: true }).length === 0; }, 3000, "the menu's opening slide");
        var ic = center(item), onIt = document.elementFromPoint(ic.x, ic.y);
        if (!onIt || !item.contains(onIt)) throw new Error("the item's center is over " + (onIt ? nameOf(onIt) : "nothing"));
        fresh();
        await press(ic, "right", 2);
        if (popup() || more().getAttribute("aria-expanded") !== "false")
            throw new Error("the More menu stayed open after a right release on its item " + (index + 1));
        var up = reachedOrder.lastIndexOf("mouseup");
        if (up < 0 || up !== reachedOrder.length - 1)
            throw new Error("after the right release on item " + (index + 1) + ", the page heard " + reachedOrder.join(" ")
                + ", the browser raised " + order.join(" "));
        out.notes.push("right press and release on item " + (index + 1) + ": the menu closed, the page heard "
            + reachedOrder.join(" ") + " and nothing after the release, the browser raised " + order.join(" "));
        var at2 = plainPoint();
        if (!at2) throw new Error("no point in the view with nothing under it that takes a press, after the item ran");
        await next(at2, "right release on an item");
        out.notes.push("the press after it reached the page whole: " + order.join(" "));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        KINDS.forEach(function (k) {
            window.removeEventListener(k, heard, true);
            document.removeEventListener(k, got, true);
        });
        try {
            // An open menu closes on Escape (pad-kit.js contextMenu).
            var left = popup();
            if (left) {
                var m = left.querySelector(".kit-menu");
                m.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
            }
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: slot - 1 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
                var f3 = await B.fresh();
                out.notes.push("clean-up: a fresh connection lists " + list((f3.obj(M.root().$id) || {}).Pads).length + " pads");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
