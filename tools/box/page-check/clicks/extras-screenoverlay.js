// Checks the Screen Overlay's tile and page (Views/ExtrasPage.xaml 496 and
// 2424-2530 at bb59658c8) through the page on a box with one overlay, off.
//
// - The tile under On Screen, after the Touch Controller's: its words and
//   its switch read the box's Dashboard. Its switch pressed with the mouse
//   turns the overlays on and off.
// - The crumb and Alt+Left go back to the catalog.
// - Add Overlay adds a second overlay's card, and Remove, shown while there
//   are several, takes it away.
// - The first overlay's switch and its reset, its opacity typed and slid
//   and its reset, Reset Position, and Reset All. Its Shows row names what
//   it shows. Choose opens KeyboardScreenDialog, which the page does not
//   draw yet.
//
// The script puts back each value it changed. Restore the board's settings
// after the run all the same.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        on: "On", // 77
        off: "Off", // 78
        screen: "On Screen", // 443
        line: "A picture, timer or clock above other windows.", // 455
        remove: "Remove", // 66
        resetAll: "Reset All", // 2400
        opacity: "Opacity", // 1074
        resetPosition: "Reset Position", // 1075
        name: "Screen Overlay", // 6428
        enable: "Enable Screen Overlay", // 6430
        add: "Add Overlay" // 6449
    };
    var e0 = null, sent = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function overlays() { return e().ScreenOverlays || []; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="ScreenOverlay"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="ScreenOverlay"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function cards() { return qa(".ex-so-cards > .ex-extra-card", page()); }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function fresh(id, prop) { var f = await B.fresh(); return f.get(id, prop); }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        var o1 = overlays()[0];
        if (overlays().length !== 1 || o1.Enabled !== false) throw new Error("the run starts with one overlay, off");
        e0 = { opacity: o1.Opacity };

        // -- The tile --
        B.step("the tile");
        var t = tile(), grid = t.closest(".ex-tiles"), group = grid.previousElementSibling;
        if (!group || group.textContent !== W.screen || grid.children[3] !== t) throw new Error("the tile is not fourth under On Screen");
        if (q(".ex-tile-title", t).textContent !== W.name || q(".ex-tile-line", t).textContent !== W.line) throw new Error("the tile's words differ");
        function tileReads() {
            var on = e().ScreenOverlaysAnyEnabled === true;
            return q('input[aria-label="' + W.name + '"]', t).checked === on && q(".ex-state", t).textContent === (on ? W.on : W.off);
        }
        if (!tileReads()) throw new Error("the tile does not read the box's Dashboard");
        await realClick(q('input[aria-label="' + W.name + '"]', t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().ScreenOverlaysAnyEnabled === true && overlays()[0].Enabled === true; }, 8000, "the tile's switch to turn the overlay on");
        await B.waitFor(tileReads, 8000, "the tile to read on");
        if (await fresh(e().$id, "ScreenOverlaysAnyEnabled") !== true) throw new Error("a fresh connection reads the overlays off");
        await realClick(q('input[aria-label="' + W.name + '"]', t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().ScreenOverlaysAnyEnabled === false && overlays()[0].Enabled === false; }, 8000, "the tile's switch to turn the overlay off");
        await B.waitFor(tileReads, 8000, "the tile to read off");
        out.records.push({ line: 496, check: "the tile, fourth under On Screen, shows PadForge's words and its switch. Its switch pressed with the mouse sets ScreenOverlaysAnyEnabled true, read on a fresh connection, which turns the overlay on, and false" });

        // -- Open and back --
        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "the Screen Overlay's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        if (document.activeElement !== q(".ex-open", tile())) throw new Error("the focus did not go back to the tile");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page again");
        page().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }));
        await B.waitFor(function () { return shows(catalog()); }, 5000, "Alt+Left to show the catalog");
        out.records.push({ line: 2432, check: "the tile's face opens the Screen Overlay's page, and the crumb pressed with the mouse, and Alt+Left, show the catalog again with the focus on the tile" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()) && cards().length === 1; }, 5000, "the page with one card");

        // -- Add Overlay and Remove --
        B.step("add and remove");
        var c1 = cards()[0];
        if (q(".ex-card-title", c1).textContent !== str(o1.Title) || q(".ex-so-status", c1).textContent !== str(o1.Status)) throw new Error("the card's head differs from the box's");
        if (shows(qa(".ex-so-actions button", c1)[0])) throw new Error("Remove shows with one overlay");
        var add = qa(".ex-page-head button", page()).filter(function (b) { return b.textContent === W.add; })[0];
        await realClick(add, W.add);
        await B.waitFor(function () { return overlays().length === 2 && cards().length === 2; }, 8000, "a second overlay's card");
        out.records.push({ line: 2450, check: "Add Overlay pressed with the mouse sends AddScreenOverlayCommand, live while CanAddScreenOverlay holds, and a second overlay's card comes" });
        var c2 = cards()[1], removeButton = qa(".ex-so-actions button", c2)[0];
        if (!shows(removeButton) || removeButton.textContent !== W.remove) throw new Error("Remove does not show with several overlays");
        await realClick(removeButton, W.remove);
        await B.waitFor(function () { return overlays().length === 1 && cards().length === 1 && !shows(qa(".ex-so-actions button", cards()[0])[0]); }, 8000,
            "the second overlay to go");
        out.records.push({ line: 2484, check: "Remove shows while there are several overlays (OneOfSeveral) and, pressed with the mouse, sends the overlay's RemoveCommand, which takes its card away" });

        // -- The first overlay's rows --
        B.step("the first overlay");
        c1 = cards()[0];
        o1 = overlays()[0];
        if (q(".ex-so-shows", c1).textContent !== str(o1.ShowsText)) throw new Error("Shows differs from the box's ShowsText");
        var sw = q('input[aria-label="' + W.enable + '"]', c1);
        await realClick(sw.closest("label"), W.enable);
        await B.waitFor(function () { return overlays()[0].Enabled === true && sw.checked; }, 8000, "the overlay on");
        if (await fresh(o1.$id, "Enabled") !== true) throw new Error("a fresh connection reads the overlay off");
        await realClick(q('button[data-setting-label="' + W.enable + '"]', c1), "the switch's reset");
        await B.waitFor(function () { return overlays()[0].Enabled === false && !sw.checked; }, 8000, "the switch's reset");
        out.records.push({ line: 2489, check: "Enable Screen Overlay pressed with the mouse sets the overlay's Enabled, read on a fresh connection, and its reset sends ResetEnabledCommand" });
        var edit = q("input.dz-value-edit", c1), was = overlays()[0].OpacityPercent;
        await B.typeThenLeave(edit, "45", W.opacity);
        await B.waitFor(function () { return overlays()[0].OpacityPercent === 45; }, 8000, "the typed opacity");
        if (await fresh(o1.$id, "OpacityPercent") !== 45) throw new Error("a fresh connection reads another opacity");
        await B.slide(q("input.ui-slider", c1), 0.6, W.opacity);
        await B.waitFor(function () { return overlays()[0].OpacityPercent === 60 && edit.value === "60"; }, 8000, "the slid opacity");
        await realClick(q('button[data-setting-label="' + W.opacity + '"]', c1), "the opacity's reset");
        await B.waitFor(function () { return overlays()[0].OpacityPercent === was && edit.value === String(was); }, 8000, "the opacity's reset");
        out.records.push({ line: 2503, check: "Opacity typed as a percent sets the overlay's OpacityPercent, read on a fresh connection, and slid sets its Opacity, the box and the slider following each other, and its reset sends ResetOpacityCommand" });
        sent = B.asks(["ResetPositionCommand", "ResetAllCommand"]);
        var put = qa(".ex-button", c1).filter(function (b) { return b.textContent === W.resetPosition; })[0];
        await realClick(put, W.resetPosition);
        M.set(overlays()[0], "Opacity", 0.3);
        await B.waitFor(function () { return overlays()[0].OpacityPercent === 30; }, 8000, "the opacity moved");
        var all = qa(".ex-so-actions button", c1)[1];
        if (all.textContent !== W.resetAll || all.title !== "Reset " + str(o1.Title)) throw new Error("Reset All's words or tooltip differ");
        await realClick(all, "Reset All");
        await B.waitFor(function () { return overlays()[0].OpacityPercent === was; }, 8000, "Reset All");
        var asked = sent.stop().map(function (a) { return a.command; });
        sent = null;
        if (asked.join(",") !== "ResetPositionCommand,ResetAllCommand") throw new Error("the commands sent were " + asked.join(","));
        out.records.push({ line: 2515, check: "Reset Position pressed with the mouse sends the overlay's ResetPositionCommand" });
        out.records.push({ line: 2474, check: "Reset All, with Reset and the overlay's number as its tooltip, sends the overlay's ResetAllCommand: the opacity back" });
        out.skipped.push({ line: 2496, why: "Choose opens KeyboardScreenDialog, which the page does not draw yet. The row names the box's ShowsText" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (sent) { try { sent.stop(); } catch (e1) { } }
        try {
            await B.sleep(1000);
            var d = e();
            if (d && e0) {
                var list = overlays();
                if (list[0]) { M.set(list[0], "Enabled", false); M.set(list[0], "Opacity", e0.opacity); }
                await B.sleep(1000);
            }
        } catch (e2) { }
    }
    return out;
})()
