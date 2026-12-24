// Checks that Home keeps what it shows in place while the box changes
// another part of it. PadForge's Home is bound (HomePage.xaml), so a change
// sets the bound value and every other control stays the same object: a
// press that a change falls inside still ends on the control it began on.
//
// Each step holds the real mouse down on a control, has the box change
// another controller's card by turning that controller off or on
// (SlotEnabledToggled, MainWindow.xaml.cs 2480-2484 at bb59658c8), waits for Home to
// draw the change, and lets go. First on a Cards button (859-874): the
// click must set HomeCards, read on a fresh connection, and the button must
// be the node it was. Then on a card's stage (1055 detailed, 1230 compact),
// under Detailed, Compact and Auto: the release must open that
// controller's page (OpenSlot_Click, HomePage.xaml.cs 280-651), and the
// card and its picture must be the nodes they were. Then a Cards button
// that has the focus must keep it through such a change.
//
// The run needs two controllers and makes what is missing with no device,
// as Add a Controller's Xbox tile does (CreateController). It puts each
// controller's state and the Cards choice back and deletes what it made,
// however it ends. Copy the settings before and put them back after.
// It hands back booleans, counts and pad indexes only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Views/HomePage.xaml");
    var made = [], toggled = {}, cardsWas = null, engine = null;
    var CHOICES = ["Detailed", "Compact", "Auto"];
    var args = window.__boxClick || {};

    function slots() { return ((M.root().Live || {}).Slots || []).filter(Boolean); }
    function slotAt(pad) { return slots().filter(function (s) { return (s.PadIndex | 0) === pad; })[0] || null; }
    function frames() {
        return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(r, 150); }); }); });
    }
    function center(el) {
        var r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }
    function segment(i) { return document.querySelectorAll("#page-home .home-cards-choice .segment")[i] || null; }
    function card(pad) { return document.querySelector('#page-home .home-card[data-pad="' + pad + '"]'); }

    // Turns a controller off or on from the box, and waits until Home has
    // drawn it.
    async function toggle(pad) {
        var s = slotAt(pad), was = s.IsEnabled !== false;
        M.invoke(M.root(), "SlotEnabledToggled", { PadIndex: pad });
        toggled[pad] = !toggled[pad];
        await B.waitFor(function () { var t = slotAt(pad); return t && (t.IsEnabled !== false) !== was; }, 8000, "the box's change of controller " + pad);
        await frames();
    }

    async function setCards(choice) {
        if (engine.HomeCards === choice) return;
        M.set(engine, "HomeCards", choice);
        await B.waitFor(function () { return engine.HomeCards === choice; }, 5000, "Cards " + choice);
        await frames();
    }

    async function freshCards() {
        var g = await B.fresh();
        return g.get(engine.$id, "HomeCards");
    }

    try {
        B.deadline(110000);
        await B.waitFor(function () { var r = M.root(); return r && r.Live && r.Live.Engine && Array.isArray(r.Live.Slots); }, 20000, "the graph");
        engine = M.root().Live.Engine;
        cardsWas = engine.HomeCards;
        while (slots().length < 2) {
            var n = slots().length;
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return slots().length === n + 1; }, 10000, "the made controller");
            made.push(slots()[n].PadIndex | 0);
        }
        if (made.length) out.notes.push("made " + made.length + " controller(s) with no device");
        var a = slots()[0].PadIndex | 0, b = slots()[1].PadIndex | 0;
        await B.waitFor(function () { return card(a) && card(b); }, 10000, "both cards on Home");

        // A Cards button held while another card changes. With "cardsOnly"
        // set the run starts at the cards.
        await setCards("Auto");
        if (!args.cardsOnly) {
        var seg = await B.waitFor(function () { var e = segment(0); return e && B.reachable(e, "Detailed's button") && e; }, 5000, "Detailed's button");
        var at = center(seg);
        await B.mouse("mouseMoved", at.x, at.y, 0);
        await B.mouse("mousePressed", at.x, at.y, 1);
        await toggle(a);
        var kept = seg.isConnected;
        await B.mouse("mouseReleased", at.x, at.y, 0);
        await B.sleep(400);
        var box = await freshCards();
        out.notes.push("Cards button: kept " + kept + ", the box holds " + box);
        if (!kept || box !== "Detailed")
            throw new Error("a press on Detailed across a change of another card " + (kept ? "kept its button but " : "lost its button and ") + "left Cards " + box);
        out.records.push({ line: 859, check: "Detailed's button, held while the box turned another controller off and Home drew it, stayed the same button, and its release set HomeCards Detailed, read on a fresh connection" });
        }

        // A card's stage held while the other card changes, under each choice.
        for (var i = 0; i < CHOICES.length; i++) {
            var choice = CHOICES[i];
            if (location.hash !== "#/home") { S.go("#/home"); await B.waitFor(function () { return card(b) && B.reachable(card(b).querySelector(".home-stage"), "the stage"); }, 8000, "Home again"); }
            await setCards(choice);
            var c = await B.waitFor(function () { return card(b); }, 5000, "the card");
            var compact = c.classList.contains("compact");
            var st = c.querySelector(".home-stage"), art = c.querySelector(".home-picture-art");
            B.reachable(st, "the stage under " + choice);
            var p = center(st);
            await B.mouse("mouseMoved", p.x, p.y, 0);
            await B.mouse("mousePressed", p.x, p.y, 1);
            await toggle(a);
            var cardKept = c.isConnected, artKept = !art || art.isConnected;
            await B.mouse("mouseReleased", p.x, p.y, 0);
            var opened = false;
            try {
                await B.waitFor(function () { return location.hash === "#/pad/" + (b + 1); }, 3000, "the controller's page");
                opened = true;
            } catch (e) { opened = false; }
            out.notes.push(choice + (compact ? " (compact cards)" : " (detailed cards)") + ": card kept " + cardKept + ", picture kept " + artKept + " (" + (art ? "one" : "none") + "), page opened " + opened);
            if (!cardKept || !artKept || !opened)
                throw new Error("a press on a card's stage under " + choice + " across a change of another card: card kept " + cardKept + ", picture kept " + artKept + ", page opened " + opened);
            out.records.push({ line: compact ? 1230 : 1055, check: "under Cards " + choice + ", a press on a " + (compact ? "compact" : "detailed") + " card's stage, held while the box turned another controller off or on and Home drew it, kept the card and its picture, and its release opened the controller's page" });
        }
        S.go("#/home");
        await B.waitFor(function () { return segment(1) && B.reachable(segment(1), "Compact's button"); }, 8000, "Home again");

        // A Cards button with the focus keeps it through a change.
        var focusSeg = segment(1);
        focusSeg.focus({ preventScroll: true });
        await toggle(a);
        var focusKept = document.activeElement === focusSeg && focusSeg.isConnected;
        out.notes.push("focus kept " + focusKept);
        if (!focusKept) throw new Error("the focus left Compact's button when another card changed");
        out.records.push({ line: 864, check: "Compact's button, holding the focus while the box turned another controller off or on and Home drew it, kept the focus" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (location.hash !== "#/home") S.go("#/home");
            for (var k in toggled) {
                if (toggled[k] && slotAt(+k)) {
                    M.invoke(M.root(), "SlotEnabledToggled", { PadIndex: +k });
                    await B.sleep(300);
                }
            }
            if (engine && cardsWas != null && engine.HomeCards !== cardsWas) M.set(engine, "HomeCards", cardsWas);
            for (var j = made.length - 1; j >= 0; j--) {
                if (slotAt(made[j])) {
                    M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made[j] });
                    await B.sleep(500);
                }
            }
            var g = await B.fresh(), liveId = M.root().Live.$id;
            var left = (g.get(liveId, "Slots") || []).filter(Boolean).length;
            out.notes.push("clean-up: controllers " + left + ", Cards " + (engine ? g.get(engine.$id, "HomeCards") : "?"));
        } catch (e2) {
            out.notes.push("clean-up failed: " + String(e2 && e2.message || e2));
        }
    }
    return out;
})();
