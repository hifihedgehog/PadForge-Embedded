// Reads the head of a detailed card on Home (Controls/TitleAndPill.cs,
// pages/home.css and home.js, power): the controller's name and the line
// under it, and the state pill at the end. The run makes an Xbox controller
// with no device, gives its card another name, other words in the pill and
// under the name and other widths, all in the page alone. It checks:
// - A short state word stands whole, with no tooltip.
// - A word too long for the card is cut with an ellipsis and is its own
//   tooltip. The pill ends where it ended, 12 from the name, and the name is
//   whole.
// - A long line under the name takes nothing from the pill.
// - In a narrow card the pill is down to its flame and an ellipsis before the
//   name is cut, and it stays inside the card.
// The Cards choice goes back and the controller is deleted, however the run
// ends. Copy the settings before and put them back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Controls/TitleAndPill.cs");
    var LEAST = 58, GAP = 12;
    var made = -1, cardsWas = null, engine = null, card = null;

    function slots() { return ((M.root().Live || {}).Slots || []).filter(Boolean); }
    function part(cls) {
        var el = card.querySelector("." + cls);
        if (!el) throw new Error("the card has no " + cls);
        return el;
    }
    function at(cls) { return part(cls).getBoundingClientRect(); }
    function cut(cls) { var el = part(cls); return el.scrollWidth > el.clientWidth; }
    function fail(what) { throw new Error(what); }
    async function tip() {
        var r = at("home-power-word");
        await B.mouse("mouseMoved", r.left - 60, r.top - 40, 0);
        await B.sleep(60);
        await B.mouse("mouseMoved", Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2), 0);
        await B.sleep(60);
        return part("home-power-word").title;
    }

    try {
        B.deadline(60000);
        await B.waitFor(function () { var r = M.root(); return r && r.Live && r.Live.Engine && Array.isArray(r.Live.Slots); }, 20000, "the graph");
        engine = M.root().Live.Engine;
        cardsWas = engine.HomeCards;
        var before = slots().map(function (s) { return s.PadIndex | 0; });
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return slots().length === before.length + 1; }, 10000, "the made controller");
        made = slots().map(function (s) { return s.PadIndex | 0; }).filter(function (p) { return before.indexOf(p) < 0; })[0];
        if (engine.HomeCards !== "Detailed") M.set(engine, "HomeCards", "Detailed");
        if (location.hash !== "#/home") S.go("#/home");
        card = await B.waitFor(function () {
            var c = document.querySelector('#page-home .home-cards > .home-card.detailed[data-pad="' + made + '"]');
            return c && c.getClientRects().length > 0 && c;
        }, 10000, "the controller's detailed card");
        await B.sleep(600);

        part("home-type-name").textContent = "Keyboard + Mouse";
        part("home-power-word").textContent = "On";
        var end = at("home-power").right;
        if (cut("home-power-word") || cut("home-type-name")) fail("a short word or the name beside it is cut");
        var none = await tip();
        if (none) fail("a whole word has a tooltip");

        var LONG = "Waiting for every controller that this one is driven by, one after the other";
        part("home-power-word").textContent = LONG;
        var pill = at("home-power"), name = at("home-name-block");
        out.notes.push("a long word: the card is " + Math.round(card.getBoundingClientRect().width) + " wide, its name " + Math.round(name.width) + " and its pill " + Math.round(pill.width));
        if (cut("home-type-name")) fail("a long state word cuts the controller's name");
        if (!cut("home-power-word") || getComputedStyle(part("home-power-word")).textOverflow !== "ellipsis") fail("a long state word is not cut with an ellipsis");
        if (Math.abs(pill.right - end) > 0.5) fail("the pill ends " + (pill.right - end).toFixed(1) + " past its place");
        if (Math.abs(pill.left - name.right - GAP) > 0.5) fail("the pill stands " + (pill.left - name.right).toFixed(1) + " from the name");
        var whole = await tip();
        if (whole !== LONG) fail("a cut word has no tooltip with the whole of it");
        if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: "long" })); await B.sleep(400); }

        part("home-preset-run").textContent = "A preset with a name so long that no card of any width could ever show the whole of it";
        if (Math.abs(at("home-power").width - pill.width) > 0.5) fail("the line under the name takes " + (pill.width - at("home-power").width).toFixed(1) + " from the pill");

        var cutAt = 0;
        for (var wide = 420; wide >= 180 && !cutAt; wide -= 4) {
            card.style.flex = "0 0 " + wide + "px";
            var p = at("home-power"), c = card.getBoundingClientRect();
            if (p.right > c.right - 4 || p.width < LEAST - 0.5) fail("in a card " + wide + " wide the pill is " + p.width.toFixed(1) + " wide and ends " + (c.right - p.right).toFixed(1) + " before its edge");
            if (cut("home-type-name")) cutAt = wide;
            if (cutAt && p.width > LEAST + 0.5) fail("the name is cut while the pill is still " + p.width.toFixed(1) + " wide");
        }
        if (!cutAt) fail("no card is so narrow that the name is cut");
        out.notes.push("the name is cut from " + cutAt + " down, the pill " + Math.round(at("home-power").width) + " wide");
        if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: "narrow" })); await B.sleep(400); }
        out.records.push({ line: 1, check: "a long state word on a card is cut with an ellipsis and has the whole of it as its tooltip, while the controller's name stays whole. In a narrow card the name gives way only once the pill is down to its flame and an ellipsis" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
        out.records = [];
    }
    if (card) card.style.flex = "";
    try {
        if (cardsWas !== null && engine.HomeCards !== cardsWas) M.set(engine, "HomeCards", cardsWas);
        if (made >= 0) {
            M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
            await B.waitFor(function () { return !slots().some(function (s) { return (s.PadIndex | 0) === made; }); }, 20000, "the controller's delete");
        }
    } catch (e) { out.notes.push("the clean-up: " + String(e && e.message || e)); out.ok = false; }
    return out;
})();
