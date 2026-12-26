// Checks what one finger does on a touch screen (kit.js, touchDrag):
// - A finger that scrolls Settings from a tile of the theme gallery picks
//   no theme, and a tap on a tile picks it once.
// - The scroll bar's thumb follows a finger, and the browser does not take
//   the finger away to scroll.
// - A finger dragged sideways on a Home card and on a sidebar pill keeps
//   sending its moves to the page, and one dragged up a Home card scrolls.
// It makes one Xbox controller and deletes it, and puts the theme back.
// Copy the settings first and put them back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/SettingsPage.xaml");
    var settings = null, was = null, made = null, startHash = location.hash;

    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function tiles() { return Array.prototype.slice.call(document.querySelectorAll("#page-settings .tg-item")); }
    function middle(el) { var r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
    function id(s) { return typeof s.SelectedThemeId === "string" ? s.SelectedThemeId : ""; }
    // The nearest part around el that scrolls up and down.
    function scroller(el) {
        for (var p = el.parentElement; p; p = p.parentElement)
            if (p.scrollHeight > p.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
        throw new Error("nothing around the part scrolls");
    }
    // Whether the page heard the finger to the end of its way. A busy
    // computer hands several moves over as one, so their count says nothing.
    function kept(heard, points) {
        var end = points[points.length - 1];
        return !heard.cancels && !!heard.at && Math.hypot(heard.at[0] - end[0], heard.at[1] - end[1]) < 3;
    }
    async function sideways(p, far, what) {
        var points = [p, [p[0] + far, p[1]]], heard = await B.touchDrag(points);
        if (!kept(heard, points)) throw new Error(what + " dragged sideways was heard to " + (heard.at ? heard.at.map(Math.round) : "nowhere") + " with " + heard.cancels + " cancels");
    }

    try {
        B.deadline(120000);
        await B.waitFor(function () { return vm() && tiles().length > 4; }, 20000, "the gallery's tiles");
        settings = vm();
        was = { index: settings.SelectedThemeIndex, id: id(settings) };
        await B.viewSize(800, 700);
        await B.touchScreen(true);

        B.step("a finger that scrolls from a tile");
        var tile = tiles().filter(function (t) { return t.getAttribute("aria-selected") !== "true"; })[2];
        var box = scroller(tile);
        tile.scrollIntoView({ block: "center" });
        await B.sleep(300);
        var picks = B.asks(["Tiles_SelectionChanged"]), p = middle(tile), top = box.scrollTop;
        await B.touchDrag([p, [p[0], p[1] - 200]]);
        await B.sleep(300);
        if (Math.abs(box.scrollTop - top) < 50) throw new Error("the finger did not scroll the page");
        if (picks.got.length) throw new Error("a scroll from a tile picked a theme");
        out.notes.push("a finger scrolled the page " + Math.round(Math.abs(box.scrollTop - top)) + " from a tile and picked nothing");

        B.step("a tap on a tile");
        tile.scrollIntoView({ block: "center" });
        await B.sleep(500);
        await B.touchDrag([middle(tile)]);
        await B.waitFor(function () { return tile.getAttribute("aria-selected") === "true"; }, 8000, "the tapped tile's pick");
        picks.stop();
        if (picks.got.length !== 1) throw new Error("a tap picked " + picks.got.length + " times");
        out.notes.push("a tap picked the tile once");

        B.step("the scroll bar");
        box.scrollTop = 0;
        await B.sleep(300);
        var thumb = Array.prototype.filter.call(document.querySelectorAll(".ui-scrollbar-thumb"), function (t) {
            var r = t.getBoundingClientRect();
            return r.height > 0 && r.left > box.getBoundingClientRect().right - 30 && r.right <= innerWidth;
        })[0];
        if (!thumb) throw new Error("the page shows no thumb");
        p = middle(thumb);
        var heard = await B.touchDrag([p, [p[0], p[1] + 100]]);
        if (heard.cancels || box.scrollTop < 100) throw new Error("the thumb's finger was canceled " + heard.cancels + " times and moved the page to " + box.scrollTop);
        out.notes.push("the thumb followed the finger, to " + Math.round(box.scrollTop));

        B.step("a card and a pill");
        await B.viewSize(1100, 500);
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return window.BoxShell.navItems().length === 1; }, 10000, "the controller");
        made = window.BoxShell.navItems()[0].PadIndex;
        location.hash = "#/home";
        await B.waitFor(function () { return document.querySelector("#page-home .home-card"); }, 8000, "Home's card");
        await B.sleep(1000);
        var card = document.querySelector("#page-home .home-card"), r = card.getBoundingClientRect();
        p = [r.left + r.width / 2, r.top + 40];
        await sideways(p, 120, "a card");
        var home = scroller(card);
        r = card.getBoundingClientRect();
        p = [r.left + r.width / 2, r.top + 40];
        top = home.scrollTop;
        await B.touchDrag([p, [p[0], Math.max(20, p[1] - 200)]]);
        if (Math.abs(home.scrollTop - top) < 20) throw new Error("a finger up a card did not scroll Home");
        var name = document.querySelector("#slot-list .slot-pill .slot-name");
        p = middle(name);
        await sideways(p, 60, "a pill");
        out.notes.push("a card and a pill dragged sideways kept the finger, and a finger up the card scrolled Home");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            await B.touchScreen(false);
            await B.viewSize();
            if (made !== null) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !window.BoxShell.navItems().length; }, 30000, "the controller to go");
            }
            if (settings && was && (id(settings) !== was.id || settings.SelectedThemeIndex !== was.index)) {
                if (id(settings) !== was.id) M.set(settings, "SelectedThemeId", was.id);
                if (settings.SelectedThemeIndex !== was.index) M.set(settings, "SelectedThemeIndex", was.index);
                await B.waitFor(function () { return id(settings) === was.id && settings.SelectedThemeIndex === was.index; }, 8000, "the theme's clean-up");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + ". " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
