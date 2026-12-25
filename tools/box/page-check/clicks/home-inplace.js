// Checks that a press on a Home card goes on through a change of that same
// card, and through Auto's measure while the cards are compact. PadForge's
// Home is bound (HomePage.xaml), so a change sets the bound values on the
// card and leaves its controls in place: a press that the change falls
// inside still ends on the control it began on. Auto measures detailed
// cards off the page (DetailedCardsHeight, HomePage.Cards.cs 191-217), so
// the compact cards on the page stay while it measures.
//
// Under Detailed and Compact the real mouse holds a card's stage (1055
// detailed, 1230 compact) while the box turns that card's own controller
// off or on (SlotEnabledToggled, MainWindow.xaml.cs 2480-2484 at bb59658c8). Home must
// draw the change on the card it holds, the card, its stage and its
// picture must be the nodes they were, and the release must open that
// controller's page (OpenSlot_Click, HomePage.xaml.cs 280-651). Under Auto
// the window is made short enough that detailed cards run past and the
// cards turn compact. The mouse holds a compact card's stage while the
// window changes height, which makes Auto measure again (ReadCardsFit,
// 148-174): no card may leave the grid or come into it, the measure must
// run off the page while compact cards fit, and the release must open the
// controller's page.
//
// The run needs two controllers and makes what is missing with no device,
// as Add a Controller's Xbox tile does (CreateController). It puts each
// controller's state, the Cards choice and the window's size back and
// deletes what it made, however it ends. Copy the settings before and put
// them back after. It hands back booleans, counts and pad indexes only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Views/HomePage.xaml");
    var made = [], toggled = {}, cardsWas = null, engine = null, sized = false;

    function slots() { return ((M.root().Live || {}).Slots || []).filter(Boolean); }
    function slotAt(pad) { return slots().filter(function (s) { return (s.PadIndex | 0) === pad; })[0] || null; }
    function frames() {
        return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(r, 150); }); }); });
    }
    function center(el) {
        var r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }
    function home() { return document.querySelector("#page-home"); }
    function grid() { return document.querySelector("#page-home .home-cards"); }
    function card(pad) { return document.querySelector('#page-home .home-cards > .home-card[data-pad="' + pad + '"]'); }
    // What a card's power pill shows of the controller's state.
    function shown(c) {
        var p = c.querySelector(".home-power"), w = p && p.querySelector(".home-power-word");
        return p ? [p.getAttribute("aria-pressed"), p.title, w ? w.textContent : "", p.className].join("|") : "";
    }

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

    // The window's size, as a person's smaller window gives it (cdp.py,
    // cdpView), and with no size the 1600 by 1000 the run started at. Auto
    // measures 120 after the size settles (HomePage.Cards.cs 55-57).
    async function windowSize(height) {
        var want = height || 1000;
        if (innerHeight !== want) {
            window.cdpView(JSON.stringify(height ? { width: 1600, height: height } : {}));
            sized = !!height;
            await B.waitFor(function () { return innerHeight === want; }, 5000, "the window at " + want + " high");
        }
        await B.sleep(500);
        await frames();
    }

    async function backHome(pad) {
        if (location.hash !== "#/home") {
            S.go("#/home");
            await B.waitFor(function () { var c = card(pad); return c && B.reachable(c.querySelector(".home-stage"), "the stage"); }, 8000, "Home again");
            await frames();
        }
    }

    try {
        B.deadline(150000);
        await B.waitFor(function () { var r = M.root(); return r && r.Live && r.Live.Engine && Array.isArray(r.Live.Slots); }, 20000, "the graph");
        engine = M.root().Live.Engine;
        cardsWas = engine.HomeCards;
        while (slots().length < 2) {
            var n = slots().length, fade = null;
            // The first card's picture comes to an empty card, so it fades in.
            if (n === 0 && location.hash === "#/home") fade = B.fadesIn(function () { return document.querySelector("#page-home .home-card .home-picture"); }, "the card's picture");
            if (fade) fade.catch(function () { });
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return slots().length === n + 1; }, 10000, "the made controller");
            made.push(slots()[n].PadIndex | 0);
            if (fade) out.notes.push(await fade);
        }
        if (made.length) out.notes.push("made " + made.length + " controller(s) with no device");
        var a = slots()[0].PadIndex | 0;
        await B.waitFor(function () { return card(a); }, 10000, "the card on Home");

        // A card's stage held while that card's own controller changes.
        var CHOICES = ["Detailed", "Compact"];
        for (var i = 0; i < CHOICES.length; i++) {
            var choice = CHOICES[i];
            await backHome(a);
            await setCards(choice);
            var c = await B.waitFor(function () { return card(a); }, 5000, "the card");
            var compact = c.classList.contains("compact");
            if (compact !== (choice === "Compact")) throw new Error("Cards " + choice + " drew " + (compact ? "compact" : "detailed") + " cards");
            var st = c.querySelector(".home-stage"), art = c.querySelector(".home-picture-art"), was = shown(c);
            B.reachable(st, "the stage under " + choice);
            var p = center(st);
            await B.mouse("mouseMoved", p.x, p.y, 0);
            await B.mouse("mousePressed", p.x, p.y, 1);
            await toggle(a);
            var drawn = shown(c) !== was, cardKept = c.isConnected && card(a) === c, stageKept = st.isConnected && c.contains(st);
            var artKept = !art || art.isConnected;
            await B.mouse("mouseReleased", p.x, p.y, 0);
            var opened = false;
            try {
                await B.waitFor(function () { return location.hash === "#/pad/" + (a + 1); }, 3000, "the controller's page");
                opened = true;
            } catch (e) { opened = false; }
            out.notes.push(choice + ": change drawn " + drawn + ", card kept " + cardKept + ", stage kept " + stageKept + ", picture kept " + artKept + " (" + (art ? "one" : "none") + "), page opened " + opened);
            if (!drawn || !cardKept || !stageKept || !artKept || !opened)
                throw new Error("a press on a card's stage under " + choice + " across its own controller's change: change drawn " + drawn + ", card kept " + cardKept + ", stage kept " + stageKept + ", picture kept " + artKept + ", page opened " + opened);
            out.records.push({ line: compact ? 1230 : 1055, check: "under Cards " + choice + ", a press on a " + (compact ? "compact" : "detailed") + " card's stage, held while the box turned that card's own controller off or on, saw Home draw the change on the same card, kept the card, its stage and its picture, and its release opened the controller's page" });
        }

        // Auto with compact cards: a press across Auto's measure.
        await backHome(a);
        await setCards("Auto");
        var heights = [760, 680, 600, 520, 440], at = 0;
        for (; at < heights.length; at++) {
            await windowSize(heights[at]);
            var g0 = grid();
            if (g0 && g0.classList.contains("compact")) break;
        }
        if (at === heights.length) throw new Error("no window height from 760 down to 440 made Auto draw compact cards");
        var height = heights[at];
        var ca = await B.waitFor(function () { return card(a); }, 5000, "the compact card");
        var sta = ca.querySelector(".home-stage"), arta = ca.querySelector(".home-picture-art"), g = grid();
        var gridChanges = 0, measured = 0;
        var watchGrid = new MutationObserver(function (list) {
            list.forEach(function (m) {
                Array.prototype.forEach.call(m.addedNodes, function (nd) { if (nd.classList && nd.classList.contains("home-card")) gridChanges++; });
                Array.prototype.forEach.call(m.removedNodes, function (nd) { if (nd.classList && nd.classList.contains("home-card")) gridChanges++; });
            });
        });
        var watchColumn = new MutationObserver(function (list) {
            list.forEach(function (m) {
                Array.prototype.forEach.call(m.addedNodes, function (nd) { if (nd.querySelector && nd.querySelector(".home-cards")) measured++; });
            });
        });
        watchGrid.observe(g, { childList: true });
        watchColumn.observe(g.parentNode, { childList: true });
        var pa = center(sta);
        await B.mouse("mouseMoved", pa.x, pa.y, 0);
        await B.mouse("mousePressed", pa.x, pa.y, 1);
        await windowSize(height - 24);
        await B.sleep(400);
        watchGrid.disconnect();
        watchColumn.disconnect();
        var root = home(), gr = grid();
        var top = gr.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
        var compactFits = top + gr.offsetHeight <= root.clientHeight + 0.5;
        var stillCompact = gr.classList.contains("compact");
        var keptA = ca.isConnected && card(a) === ca && sta.isConnected && (!arta || arta.isConnected);
        await B.mouse("mouseReleased", pa.x, pa.y, 0);
        var openedA = false;
        try {
            await B.waitFor(function () { return location.hash === "#/pad/" + (a + 1); }, 3000, "the controller's page");
            openedA = true;
        } catch (e) { openedA = false; }
        out.notes.push("Auto at " + height + " then " + (height - 24) + " high: compact " + stillCompact + ", compact cards fit " + compactFits +
            ", measured off the page " + measured + ", cards into or out of the grid " + gridChanges + ", card kept " + keptA + ", page opened " + openedA);
        if (!stillCompact || gridChanges !== 0 || !keptA || !openedA || (compactFits && measured < 1))
            throw new Error("a press on a compact card under Auto across a change of the window: compact " + stillCompact + ", measured " + measured +
                ", grid changes " + gridChanges + ", card kept " + keptA + ", page opened " + openedA);
        out.records.push({ line: 869, check: "under Cards Auto with the window short enough that detailed cards ran past, a press on a compact card's stage, held while the window changed height, saw Auto measure detailed cards off the page" +
            (compactFits ? "" : " (not, as the compact cards did not fit)") + " with no card leaving or entering the grid, kept the card, and its release opened the controller's page" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (sized) await windowSize(0);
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
            var fg = await B.fresh(), liveId = M.root().Live.$id;
            var left = (fg.get(liveId, "Slots") || []).filter(Boolean);
            var on = left.filter(function (s) { var o = typeof s === "object" ? s : fg.obj(s); return !!o && o.IsEnabled !== false; }).length;
            out.notes.push("clean-up: controllers " + left.length + ", on " + on + ", Cards " + (engine ? fg.get(engine.$id, "HomeCards") : "?"));
        } catch (e2) {
            out.notes.push("clean-up failed: " + String(e2 && e2.message || e2));
        }
    }
    return out;
})();
