// Checks the Touchpad Overlay's tile and page (Views/ExtrasPage.xaml 482
// and 2009-2088 at bb59658c8) through the page on a box whose overlay is
// off at 25 percent opacity.
//
// - The tile under On Screen, after the Overlays': its words, its switch,
//   its foot and its light read the box's Dashboard. Its switch pressed
//   with the mouse turns the overlay on and off.
// - The crumb and Alt+Left go back to the catalog.
// - The page's switch with its state and its reset. The status card shows
//   the box's TouchpadOverlayStatus, its flame as IsTouchpadOverlayRunning
//   has it.
// - Look and Place: the opacity typed as a percent and slid, its reset,
//   Reset Position, and Reset All.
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
        line: "An on-screen touch surface for PlayStation touchpad games.", // 453
        place: "Place on Screen", // 501
        look: "Look and Place", // 518
        hint: "Drag it with the right mouse button or three fingers to move it.", // 519
        name: "Touchpad Overlay", // 1071
        enable: "Enable Touchpad Overlay", // 1073
        opacity: "Opacity", // 1074
        resetPosition: "Reset Position" // 1075
    };
    var e0 = null, sent = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="TouchpadOverlay"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="TouchpadOverlay"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function inputOf(words, root) { return q('input[aria-label="' + words + '"]', root || page()); }
    function resetOf(words) { return q('button[data-setting-label="' + words + '"]', page()); }
    function statusText() { return q(".ex-status-card .ex-status-text", page()); }
    function flameIs(heat) {
        var f = q(".ex-status-card .ex-flame .flame", page());
        if (!f) return false;
        var lit = f.classList.contains("lit"), cooling = f.classList.contains("cooling");
        return heat === "lit" ? lit : heat === "cooling" ? cooling : !lit && !cooling;
    }
    function settled() {
        var on = e().EnableTouchpadOverlay === true, live = on && e().IsTouchpadOverlayRunning === true;
        return statusText().textContent === str(e().TouchpadOverlayStatus) && flameIs(live ? "lit" : on ? "cooling" : "cold");
    }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function fresh(prop) { var f = await B.fresh(); return f.get(e().$id, prop); }
    async function pageSwitch(on) {
        var sw = inputOf(W.enable, q(".ex-page-switch", page())), state = q(".ex-sw-state", page());
        await realClick(sw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().EnableTouchpadOverlay === on && state.textContent === (on ? W.on : W.off); }, 8000,
            "the page's switch to turn the overlay " + (on ? "on" : "off"));
        await B.waitFor(settled, 10000, "the status card for the overlay " + (on ? "on" : "off"));
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        e0 = { on: e().EnableTouchpadOverlay, opacity: e().TouchpadOverlayOpacity };
        if (e0.on !== false || e0.opacity !== 0.25) throw new Error("the run starts with the overlay off at 25 percent");

        // -- The tile --
        B.step("the tile");
        var t = tile(), grid = t.closest(".ex-tiles"), group = grid.previousElementSibling;
        if (!group || group.textContent !== W.screen || grid.children[1] !== t) throw new Error("the tile is not second under On Screen");
        if (q(".ex-tile-title", t).textContent !== W.name || q(".ex-tile-line", t).textContent !== W.line) throw new Error("the tile's words differ");
        function tileReads() {
            var on = e().EnableTouchpadOverlay === true, s = str(e().TouchpadOverlayStatus);
            return inputOf(W.enable, t).checked === on && t.classList.contains("lit") === (on && e().IsEngineOn === true)
                && (on && s ? q(".ex-status", t).textContent === s : q(".ex-state", t).textContent === (on ? W.on : W.off));
        }
        if (!tileReads()) throw new Error("the tile does not read the box's Dashboard");
        await realClick(inputOf(W.enable, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableTouchpadOverlay === true; }, 8000, "the tile's switch to turn the overlay on");
        await B.waitFor(tileReads, 8000, "the tile to read on");
        if (await fresh("EnableTouchpadOverlay") !== true) throw new Error("a fresh connection reads the overlay off");
        var running = e().IsTouchpadOverlayRunning === true;
        await realClick(inputOf(W.enable, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableTouchpadOverlay === false; }, 8000, "the tile's switch to turn the overlay off");
        await B.waitFor(tileReads, 8000, "the tile to read off");
        out.notes.push("on the box the overlay's window reads running " + running + " while on");
        out.records.push({ line: 482, check: "the tile, second under On Screen, shows PadForge's words, its switch and its foot with the box's TouchpadOverlayStatus. Its switch pressed with the mouse sets EnableTouchpadOverlay true, read on a fresh connection, and false" });

        // -- Open and back --
        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "the Touchpad Overlay's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        if (document.activeElement !== q(".ex-open", tile())) throw new Error("the focus did not go back to the tile");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page again");
        page().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }));
        await B.waitFor(function () { return shows(catalog()); }, 5000, "Alt+Left to show the catalog");
        out.records.push({ line: 2013, check: "the tile's face opens the Touchpad Overlay's page, and the crumb pressed with the mouse, and Alt+Left, show the catalog again with the focus on the tile" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()) && settled(); }, 8000, "the page");

        // -- The switch, its reset and the status --
        B.step("the page's switch");
        await pageSwitch(true);
        var runningWords = statusText().textContent;
        await pageSwitch(false);
        out.records.push({ line: 2032, check: "the page's switch shows On or Off and, pressed with the mouse, sets EnableTouchpadOverlay true and false" });
        out.records.push({ line: 2047, check: "the status card shows the box's TouchpadOverlayStatus, with the flame as the overlay's window runs (IsTouchpadOverlayRunning) while on, and cold while off" });
        await pageSwitch(true);
        await realClick(resetOf(W.enable), "the switch's reset");
        await B.waitFor(function () { return e().EnableTouchpadOverlay === false; }, 8000, "the reset to turn the overlay off");
        if (await fresh("EnableTouchpadOverlay") !== false) throw new Error("a fresh connection reads the overlay on after the reset");
        out.notes.push("on, the status said " + (runningWords ? "something" : "nothing"));
        out.records.push({ line: 2035, check: "the switch's reset sends ResetSettingCommand EnableTouchpadOverlay: false, read on a fresh connection" });

        // -- Look and Place --
        B.step("look and place");
        var card = qa(".ex-extra-card", page())[0];
        if (q(".ex-card-title", card).textContent !== W.look || q(".ex-rownote", card).textContent !== W.hint) throw new Error("Look and Place's words differ");
        var edit = q('input.dz-value-edit[aria-label="' + W.opacity + '"]', card);
        if (edit.value !== "25") throw new Error("the opacity box reads " + edit.value);
        await B.typeThenLeave(edit, "40", W.opacity);
        await B.waitFor(function () { return e().TouchpadOverlayOpacityPercent === 40 && Math.abs(e().TouchpadOverlayOpacity - 0.4) < 1e-9; }, 8000, "the typed opacity");
        if (await fresh("TouchpadOverlayOpacityPercent") !== 40) throw new Error("a fresh connection reads another opacity");
        await B.slide(q("input.ui-slider", card), 0.7, W.opacity);
        await B.waitFor(function () { return e().TouchpadOverlayOpacityPercent === 70 && edit.value === "70"; }, 8000, "the slid opacity");
        await realClick(resetOf(W.opacity), "the opacity's reset");
        await B.waitFor(function () { return e().TouchpadOverlayOpacity === 0.25 && edit.value === "25"; }, 8000, "the opacity's reset");
        out.records.push({ line: 2071, check: "Opacity typed as a percent sets TouchpadOverlayOpacityPercent, read on a fresh connection, and slid sets TouchpadOverlayOpacity, the box and the slider following each other, and its reset sends ResetOpacityCommand: 25 percent" });
        sent = B.asks(["ResetTouchpadOverlayPositionCommand", "ResetTouchpadOverlayCardCommand"]);
        var put = qa(".ex-button", card).filter(function (b) { return b.textContent === W.resetPosition; })[0];
        await realClick(put, W.resetPosition);
        await B.sleep(300);
        M.set(e(), "TouchpadOverlayOpacity", 0.6);
        await B.waitFor(function () { return e().TouchpadOverlayOpacityPercent === 60; }, 8000, "the opacity moved");
        var all = q(".reset-all", card);
        if (all.title !== "Reset " + W.look) throw new Error("Look and Place's Reset All's tooltip differs");
        await realClick(all, "Look and Place's Reset All");
        await B.waitFor(function () { return e().TouchpadOverlayOpacity === 0.25; }, 8000, "Look and Place's Reset All");
        var asked = sent.stop().map(function (a) { return a.command; });
        sent = null;
        if (asked.join(",") !== "ResetTouchpadOverlayPositionCommand,ResetTouchpadOverlayCardCommand") throw new Error("the commands sent were " + asked.join(","));
        out.records.push({ line: 2082, check: "Reset Position pressed with the mouse sends ResetTouchpadOverlayPositionCommand" });
        out.records.push({ line: 2058, check: "Look and Place's Reset All, with Reset Look and Place as its tooltip, sends ResetTouchpadOverlayCardCommand: the opacity back to 25 percent and the place reset" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (sent) { try { sent.stop(); } catch (e1) { } }
        try {
            await B.sleep(1000);
            var d = e();
            if (d && e0) {
                M.set(d, "TouchpadOverlayOpacity", e0.opacity);
                M.set(d, "EnableTouchpadOverlay", e0.on);
                await B.sleep(1000);
            }
        } catch (e2) { }
    }
    return out;
})()
