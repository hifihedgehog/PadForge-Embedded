// Moves the sidebar's controller pills and Home's cards with the real
// mouse (cdp.py's cdpMouse), on a box that lists no controller at the
// start. The run makes three Xbox controllers and one PlayStation
// controller, as Add a Controller's tiles make them (MainWindow.xaml.cs
// 6264-6281 at bb59658c8), and checks these, each order read back on a fresh
// connection.
// - A press and release on a pill with no move opens its controller's page.
// - A pill dragged above the first pill of its type moves its slot to the
//   head of the type's group (MainWindow.xaml.cs 5316-5360): the page sends
//   SlotMoveRequested with the group's place, and the box's
//   NavControllerItems take the new order.
// - A pill dragged onto the middle of another Xbox pill swaps the two
//   slots (5304-5315).
// - A pill dragged onto the middle of the PlayStation pill, one dragged
//   past the pills' column, and one canceled by Escape send nothing, and
//   the order stays.
// - While a pill moves it is clear, its copy follows the pointer, a pill
//   under the middle of the pointer takes the accent edge, and the line
//   stands where a drop inserts (5102-5212).
// - No drag's release opens a page.
// - On Home, a card dragged onto the middle of another card of its type
//   swaps the two, and a card's click opens its page (HomePage.xaml.cs
//   290-651).
// The controllers it made are deleted at the end, whatever happened before.
// Run it on the board with the settings copied first and put back after.
// The notes name no device: they give slots, places and counts only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("MainWindow.xaml.cs");
    var startHash = location.hash, made = [], asked = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function deref(f, v) {
        if (!v || typeof v !== "object" || v.$ref === undefined) return v;
        return f ? f.obj(v.$ref) : M.byId(v.$ref);
    }
    // The sidebar's order on the page: the pads of its entries.
    function pageOrder() {
        return Array.prototype.map.call(document.querySelectorAll("#slot-list > .slot-entry"), function (e) {
            return +e.getAttribute("data-pad");
        });
    }
    // The box's order, NavControllerItems on a fresh connection.
    async function boxOrder() {
        var f = await B.fresh(), root = f.obj(M.root().$id) || {};
        var main = deref(f, root.Main) || {};
        return list(deref(f, main.NavControllerItems)).map(function (n) { return deref(f, n).PadIndex; });
    }
    function same(a, b) { return a.length === b.length && a.every(function (v, i) { return v === b[i]; }); }
    function pill(pos) {
        var e = document.querySelectorAll("#slot-list > .slot-entry")[pos];
        if (!e) throw new Error("no pill at place " + pos);
        return e.firstElementChild;
    }
    function box(el) { return el.getBoundingClientRect(); }
    // A point on a pill clear of its buttons: the preset's name, at the
    // given share of the pill's height.
    function on(el, share) {
        var r = box(el), name = el.querySelector(".slot-name"), n = name ? box(name) : null;
        var x = n && n.width > 8 ? n.left + Math.min(n.width / 2, 20) : r.left + r.width / 2;
        return [x, r.top + r.height * share];
    }
    function sent(command) { return asked.got.filter(function (g) { return g.command === command; }); }
    function sentCount() { return sent("SlotSwapRequested").length + sent("SlotMoveRequested").length; }

    // Presses at the start, moves past the drag distance, then along the
    // points with the button held, and calls check before the release,
    // or presses Escape there when cancel is set.
    async function dragPill(from, points, check, cancel) {
        await B.mouse("mouseMoved", from[0], from[1], 0);
        await B.mouse("mousePressed", from[0], from[1], 1);
        await B.mouse("mouseMoved", from[0], from[1] + 6, 1);
        for (var i = 0; i < points.length; i++) await B.mouse("mouseMoved", points[i][0], points[i][1], 1);
        var seen = check ? check() : null;
        if (cancel) {
            var at = document.activeElement || document.body;
            at.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
            await B.sleep(16);
            if (document.querySelector(".slot-ghost")) throw new Error("Escape left the drag's copy on the page");
        }
        var last = points[points.length - 1];
        await B.mouse("mouseReleased", last[0], last[1], 0);
        await B.sleep(120);
        if (document.querySelector(".slot-ghost, .slot-insert")) throw new Error("the drag's copy or line stayed after the release");
        if (document.querySelector("#slot-list .slot-pill.dragging, #slot-list .slot-pill.swap-target")) throw new Error("a pill stayed clear or marked after the release");
        return seen;
    }

    async function settle(order, what) {
        await B.waitFor(function () { return same(pageOrder(), order); }, 8000, "the sidebar's order after " + what);
        var o = await boxOrder();
        if (!same(o, order)) throw new Error("after " + what + " a fresh connection lists the order " + o.join(",") + ", not " + order.join(","));
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var types = ["Xbox", "Xbox", "Xbox", "PlayStation"];
        for (var t = 0; t < types.length; t++) {
            B.step("making controller " + (t + 1));
            M.invoke(M.root(), "CreateController", { Type: types[t], Device: null });
            await B.waitFor(function () { return S.navItems().length === t + 1; }, 10000, "controller " + (t + 1) + " in the sidebar");
            made = S.navItems().map(function (n) { return n.PadIndex; });
        }
        location.hash = "#/home";
        await B.waitFor(function () { return pageOrder().length === 4; }, 8000, "four pills");
        await B.sleep(1500);
        var order = await boxOrder();
        if (!same(order, pageOrder())) throw new Error("the page's sidebar order " + pageOrder().join(",") + " differs from the box's " + order.join(","));
        var xbox = order.slice(0, 3), ps = order[3];
        out.notes.push("made pads " + made.join(",") + ", listed in the order " + order.join(","));
        asked = B.asks(["SlotSwapRequested", "SlotMoveRequested"]);

        // A click with no move opens the pill's page (NavigateToSlot).
        B.step("the click");
        var c = on(pill(1), 0.5);
        await B.mouse("mouseMoved", c[0], c[1], 0);
        await B.mouse("mousePressed", c[0], c[1], 1);
        await B.mouse("mouseReleased", c[0], c[1], 0);
        await B.waitFor(function () { return location.hash === "#/pad/" + (order[1] + 1); }, 4000, "the click's page");
        if (sentCount()) throw new Error("the click sent a move or a swap");
        location.hash = "#/home";
        await B.waitFor(function () { return document.querySelector(".home-card"); }, 8000, "Home's cards");
        out.notes.push("a click on the pill at place 1 opened its controller's page");

        // The third Xbox pill above the first: a move to the group's head.
        B.step("the move");
        var hash = location.hash, top0 = box(pill(0)).top;
        var mid = await dragPill(on(pill(2), 0.5), [on(pill(1), 0.5), on(pill(0), 0.5), on(pill(0), 0.1)], function () {
            var g = document.querySelector(".slot-ghost"), line = document.querySelector(".slot-insert");
            var src = pill(2), at = on(pill(0), 0.1);
            if (!g) throw new Error("no copy follows the pointer");
            if (!src.classList.contains("dragging") || getComputedStyle(src).opacity !== "0") throw new Error("the dragged pill is not clear");
            var gr = box(g), pr = box(src);
            if (Math.abs(gr.width - pr.width) > 0.5 || Math.abs(gr.height - pr.height) > 0.5) throw new Error("the copy is not the pill's size");
            if (!line || line.hidden) throw new Error("no line where the drop inserts");
            var lr = box(line);
            if (Math.abs(lr.top - (top0 - 2)) > 0.5 || Math.abs(lr.height - 3) > 0.5) throw new Error("the line stands at " + lr.top + ", " + lr.height + " tall, not at " + (top0 - 2) + ", 3 tall");
            if (document.querySelector("#slot-list .swap-target")) throw new Error("a pill is marked for a swap at an insert");
            return { ghostTop: gr.top, pointerY: at[1] };
        });
        var moves = sent("SlotMoveRequested");
        if (moves.length !== 1 || moves[0].arg.SourcePadIndex !== xbox[2] || moves[0].arg.TargetVisualPos !== 0 || sent("SlotSwapRequested").length)
            throw new Error("the move sent " + JSON.stringify(asked.got.map(function (g) { return [g.command, g.arg]; })));
        order = [xbox[2], xbox[0], xbox[1], ps];
        await settle(order, "the move");
        if (location.hash !== hash) throw new Error("the move's release opened " + location.hash);
        out.notes.push("the copy stood " + Math.round(mid.pointerY - mid.ghostTop) + " above the pointer at the drop");
        out.notes.push("the move of the third Xbox pill to the head sent SlotMoveRequested to place 0, and the box lists " + order.join(","));

        // The first pill onto the middle of the third: a swap.
        B.step("the swap");
        var before = sentCount();
        await dragPill(on(pill(0), 0.5), [on(pill(1), 0.5), on(pill(2), 0.5)], function () {
            var target = pill(2), line = document.querySelector(".slot-insert");
            if (!target.classList.contains("swap-target")) throw new Error("the pill under the pointer's middle is not marked");
            if (getComputedStyle(target).borderTopColor !== "rgb(255, 107, 44)") throw new Error("the marked pill's edge is " + getComputedStyle(target).borderTopColor);
            if (line && !line.hidden) throw new Error("the line shows at a swap");
        });
        var swaps = sent("SlotSwapRequested");
        if (sentCount() !== before + 1 || swaps.length !== 1 || swaps[0].arg.PadIndexA !== order[0] || swaps[0].arg.PadIndexB !== order[2])
            throw new Error("the swap sent " + JSON.stringify(asked.got.map(function (g) { return [g.command, g.arg]; })));
        order = [order[2], order[1], order[0], ps];
        await settle(order, "the swap");
        if (location.hash !== hash) throw new Error("the swap's release opened " + location.hash);
        out.notes.push("the swap of the pills at places 0 and 2 sent SlotSwapRequested, and the box lists " + order.join(","));

        // Onto the PlayStation pill, past the column, and Escape: nothing.
        B.step("the drops that do nothing");
        before = sentCount();
        await dragPill(on(pill(0), 0.5), [on(pill(2), 0.5), on(pill(3), 0.5)], function () {
            var line = document.querySelector(".slot-insert");
            if (document.querySelector("#slot-list .swap-target")) throw new Error("the PlayStation pill is marked for an Xbox pill's swap");
            if (line && !line.hidden) throw new Error("a line shows over the PlayStation pill");
        });
        var r0 = box(pill(0));
        await dragPill(on(pill(1), 0.5), [on(pill(0), 0.1), [r0.right + 40, r0.top + 2]], function () {
            var line = document.querySelector(".slot-insert");
            if (line && !line.hidden) throw new Error("a line shows past the column");
        });
        await dragPill(on(pill(2), 0.5), [on(pill(1), 0.5), on(pill(0), 0.1)], function () {
            var line = document.querySelector(".slot-insert");
            if (!line || line.hidden) throw new Error("no line before the Escape");
        }, true);
        if (sentCount() !== before) throw new Error("a drop that does nothing sent " + JSON.stringify(asked.got.slice(before).map(function (g) { return [g.command, g.arg]; })));
        await B.sleep(500);
        await settle(order, "the drops that do nothing");
        if (location.hash !== hash) throw new Error("a canceled drag's release opened " + location.hash);
        out.notes.push("a drop on the PlayStation pill, one past the column and one after Escape sent nothing and left the order");

        // Home: the first card onto the middle of the third swaps them.
        B.step("Home's swap");
        await B.waitFor(function () { return document.querySelectorAll(".home-card").length === 4; }, 8000, "four cards on Home");
        var cards = Array.prototype.slice.call(document.querySelectorAll(".home-card"));
        var cardPads = cards.map(function (el) { return +el.getAttribute("data-pad"); });
        if (!same(cardPads, order)) throw new Error("Home's cards stand in the order " + cardPads.join(",") + ", not the sidebar's " + order.join(","));
        function cardAt(el, sx, sy) { var r = box(el); return [r.left + r.width * sx, r.top + r.height * sy]; }
        before = sentCount();
        var h0 = cardAt(cards[0], 0.5, 0.15), h2 = cardAt(cards[2], 0.5, 0.15), h1 = cardAt(cards[1], 0.5, 0.15);
        await B.mouse("mouseMoved", h0[0], h0[1], 0);
        await B.mouse("mousePressed", h0[0], h0[1], 1);
        await B.mouse("mouseMoved", h0[0] + 8, h0[1], 1);
        await B.mouse("mouseMoved", h1[0], h1[1], 1);
        await B.mouse("mouseMoved", h2[0], h2[1], 1);
        var marked = document.querySelector(".home-card.swap-target");
        if (!marked || +marked.getAttribute("data-pad") !== order[2]) throw new Error("Home marks " + (marked ? "pad " + marked.getAttribute("data-pad") : "no card") + " for the swap");
        await B.mouse("mouseReleased", h2[0], h2[1], 0);
        await B.sleep(120);
        swaps = sent("SlotSwapRequested");
        if (sentCount() !== before + 1 || swaps.length !== 2 || swaps[1].arg.PadIndexA !== order[0] || swaps[1].arg.PadIndexB !== order[2])
            throw new Error("Home's swap sent " + JSON.stringify(asked.got.slice(before).map(function (g) { return [g.command, g.arg]; })));
        order = [order[2], order[1], order[0], ps];
        await settle(order, "Home's swap");
        if (location.hash !== hash) throw new Error("Home's drop opened " + location.hash);
        out.notes.push("on Home the card at place 0 dropped on the middle of the card at place 2 sent SlotSwapRequested, and the box lists " + order.join(","));

        // A click on a Home card opens its page.
        B.step("Home's click");
        await B.waitFor(function () { return document.querySelectorAll(".home-card").length === 4; }, 8000, "four cards on Home again");
        var card1 = document.querySelectorAll(".home-card")[1], hc = cardAt(card1, 0.5, 0.15);
        await B.mouse("mouseMoved", hc[0], hc[1], 0);
        await B.mouse("mousePressed", hc[0], hc[1], 1);
        await B.mouse("mouseReleased", hc[0], hc[1], 0);
        await B.waitFor(function () { return location.hash === "#/pad/" + (order[1] + 1); }, 4000, "Home's click's page");
        out.notes.push("a click on Home's card at place 1 opened its controller's page");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (asked) asked.stop();
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            left.sort(function (a, b) { return b - a; });
            for (var k = 0; k < left.length; k++) {
                var i = left[k];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i });
                await B.waitFor(function () { return !S.navItemOf(i); }, 10000, "slot " + (i + 1) + "'s delete");
            }
            location.hash = startHash;
            var f = await B.fresh(), r = f.obj(M.root().$id) || {}, main = deref(f, r.Main) || {};
            out.notes.push("clean-up: a fresh connection lists " + list(deref(f, main.NavControllerItems)).length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
