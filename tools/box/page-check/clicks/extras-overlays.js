// Checks the Overlays' tile and page (Views/ExtrasPage.xaml 476 and
// 1771-2007 at bb59658c8) through the page on a box whose overlays stand at
// their defaults: the menu, shift layer, profile and controllers overlays
// on, the three device overlays off, the unmapped overlay naming gamepads,
// joysticks and wheels, two seconds, PadForge's window.
//
// - The tile under On Screen: its words, its switch and its light read the
//   box's Dashboard. Its switch pressed with the mouse turns every overlay
//   off and back on, the same ones (OverlaysLastShown).
// - The crumb and Alt+Left go back to the catalog.
// - The page's switch with its state, its reset and What Shows' Reset All
//   (ResetOverlaysCommand). Each overlay's switch pressed and reset, beside
//   its drawing. The kind boxes rest while the unmapped overlay is off.
// - Duration typed and slid, its reset, and Duration and Output's Reset
//   All. Output shows PadForge's Window, the one choice the box offers, and
//   its reset brings it back from a RivaTuner choice a settings file holds.
// - The note's Macros & Menus link opens Home while no controller exists.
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
        line: "Show menus, layers, profile switches and device connections while you play.", // 452
        whatShows: "What Shows", // 481
        kinds: "Device Kinds", // 489
        timing: "Duration and Output", // 490
        duration: "Duration", // 491
        output: "Output", // 493
        windowOut: "PadForge\u2019s Window", // 494
        keyboard: "Keyboard", // 1538
        name: "Overlays", // 5273
        menusLink: "Macros & Menus" // 474, the link's words
    };
    var ROWS = [
        { prop: "EnableMenuOverlay", words: "Menu Overlay", line: 1823, on: true }, // 5272
        { prop: "EnableShiftLayerFlyout", words: "Shift Layer Flyout", line: 1839, on: true }, // 5275
        { prop: "EnableProfileOverlay", words: "Profile Switch Overlay", line: 1853, on: true }, // 5276
        { prop: "EnableControllersOverlay", words: "Controllers On or Off", line: 1869, on: true }, // 5277
        { prop: "EnableDeviceDisconnectedOverlay", words: "Device Disconnected Overlay", line: 1883, on: false }, // 5278
        { prop: "EnableDeviceConnectedOverlay", words: "Device Connected Overlay", line: 1897, on: false }, // 5279
        { prop: "EnableUnmappedDeviceOverlay", words: "Unmapped Device Overlay", line: 1912, on: false } // 5280
    ];
    var KINDS = ["UnmappedOverlayGamepads", "UnmappedOverlayJoysticks", "UnmappedOverlayWheels", "UnmappedOverlayKeyboards",
        "UnmappedOverlayMice", "UnmappedOverlayOthers"];
    var KINDS0 = [true, true, true, false, false, false];
    var e0 = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="Overlays"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="Overlays"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function inputOf(words, root) { return q('input[aria-label="' + words + '"]', root || page()); }
    function resetOf(words) { return q('button[data-setting-label="' + words + '"]', page()); }
    function cardOf(title) {
        return qa(".ex-extra-card", page()).filter(function (c) { return q(".ex-card-title", c).textContent === title; })[0];
    }
    function atDefaults() {
        return ROWS.every(function (r) { return e()[r.prop] === r.on; })
            && KINDS.every(function (k, i) { return e()[k] === KINDS0[i]; });
    }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function fresh(prop) { var f = await B.fresh(); return f.get(e().$id, prop); }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        e0 = { rows: ROWS.map(function (r) { return e()[r.prop]; }), kinds: KINDS.map(function (k) { return e()[k]; }),
               duration: e().OverlayDurationSeconds, output: e().OverlayOutputIndex };
        if (!atDefaults() || e0.duration !== 2 || e0.output !== 0) throw new Error("the run starts with the overlays at their defaults");
        if ((window.BoxShell.navItems() || []).length !== 0) throw new Error("the run starts with no controller");

        // -- The tile --
        B.step("the tile");
        var t = tile(), grid = t.closest(".ex-tiles"), group = grid.previousElementSibling;
        if (!group || group.textContent !== W.screen || grid.children[0] !== t) throw new Error("the tile is not the first under On Screen");
        if (q(".ex-tile-title", t).textContent !== W.name || q(".ex-tile-line", t).textContent !== W.line) throw new Error("the tile's words differ");
        function tileReads() {
            var on = e().OverlaysAnyEnabled === true;
            return inputOf(W.name, t).checked === on && t.classList.contains("lit") === (on && e().IsEngineOn === true)
                && q(".ex-state", t).textContent === (on ? W.on : W.off);
        }
        if (!tileReads()) throw new Error("the tile does not read the box's Dashboard");
        await realClick(inputOf(W.name, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().OverlaysAnyEnabled === false && ROWS.every(function (r) { return e()[r.prop] === false; }); }, 8000,
            "the tile's switch to turn every overlay off");
        await B.waitFor(tileReads, 8000, "the tile to read off");
        if (await fresh("OverlaysAnyEnabled") !== false) throw new Error("a fresh connection reads an overlay on");
        await realClick(inputOf(W.name, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return atDefaults(); }, 8000, "the tile's switch to bring back the same overlays");
        await B.waitFor(tileReads, 8000, "the tile to read on");
        out.records.push({ line: 476, check: "the tile, first under On Screen, shows PadForge's words and its switch. Its switch pressed with the mouse sets OverlaysAnyEnabled false, which turns every overlay off, read on a fresh connection, and true, which brings back the same four" });

        // -- Open and back --
        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "the Overlays' page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        if (document.activeElement !== q(".ex-open", tile())) throw new Error("the focus did not go back to the tile");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page again");
        page().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }));
        await B.waitFor(function () { return shows(catalog()); }, 5000, "Alt+Left to show the catalog");
        out.records.push({ line: 1781, check: "the tile's face opens the Overlays' page, and the crumb pressed with the mouse, and Alt+Left, show the catalog again with the focus on the tile" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page");

        // -- The page's switch, its reset and Reset All --
        B.step("the page's switch");
        var sw = inputOf(W.name, q(".ex-page-switch", page())), state = q(".ex-sw-state", page());
        if (!sw.checked || state.textContent !== W.on) throw new Error("the page's switch does not show On");
        await realClick(sw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().OverlaysAnyEnabled === false && state.textContent === W.off; }, 8000, "the page's switch off");
        await realClick(sw.closest("label"), "the page's switch");
        await B.waitFor(function () { return atDefaults() && state.textContent === W.on; }, 8000, "the page's switch on");
        out.records.push({ line: 1800, check: "the page's switch shows On or Off and, pressed with the mouse, sets OverlaysAnyEnabled false and true, which turn the overlays off and bring back the same ones" });
        M.set(e(), "EnableDeviceDisconnectedOverlay", true);
        M.set(e(), "EnableMenuOverlay", false);
        await B.waitFor(function () { return e().EnableDeviceDisconnectedOverlay === true && e().EnableMenuOverlay === false; }, 8000, "two overlays moved off their defaults");
        await realClick(resetOf(W.name), "the switch's reset");
        await B.waitFor(atDefaults, 8000, "the switch's reset to bring the defaults back");
        out.records.push({ line: 1804, check: "the switch's reset sends ResetOverlaysCommand: each overlay and the device kinds back to their defaults" });
        var card = cardOf(W.whatShows);
        M.set(e(), "EnableDeviceConnectedOverlay", true);
        M.set(e(), "UnmappedOverlayMice", true);
        await B.waitFor(function () { return e().EnableDeviceConnectedOverlay === true && e().UnmappedOverlayMice === true; }, 8000, "two settings moved off their defaults");
        var all = q(".reset-all", card);
        if (all.title !== "Reset " + W.whatShows) throw new Error("What Shows' Reset All's tooltip differs");
        await realClick(all, "What Shows' Reset All");
        await B.waitFor(atDefaults, 8000, "What Shows' Reset All");
        out.records.push({ line: 1812, check: "What Shows' Reset All, with Reset What Shows as its tooltip, sends ResetOverlaysCommand: the overlays and the device kinds back to their defaults" });

        // -- Each overlay --
        B.step("each overlay");
        if (qa(".ex-ov-well svg", card).length !== ROWS.length) throw new Error("a row lacks its drawing");
        for (var i = 0; i < ROWS.length; i++) {
            var r = ROWS[i], box = inputOf(r.words, card);
            if (box.checked !== r.on) throw new Error(r.words + " does not show the box's value");
            await realClick(box.closest("label"), r.words);
            await B.waitFor(function () { return e()[r.prop] === !r.on && box.checked === !r.on; }, 8000, r.words + " to turn");
            if (await fresh(r.prop) !== !r.on) throw new Error("a fresh connection reads " + r.words + " unturned");
            await realClick(resetOf(r.words), r.words + "'s reset");
            await B.waitFor(function () { return e()[r.prop] === r.on && box.checked === r.on; }, 8000, r.words + "'s reset");
            out.records.push({ line: r.line, check: r.words + ", beside the board's drawing of it, pressed with the mouse sets " + r.prop + ", read on a fresh connection, and its reset sends ResetSettingCommand " + r.prop + ": " + r.on });
        }

        // -- Device Kinds --
        B.step("device kinds");
        var keyboard = q('.ex-ov-boxes input', card);
        var boxes = qa(".ex-ov-boxes input", card);
        if (!boxes.every(function (b) { return b.disabled; })) throw new Error("the kind boxes do not rest while the unmapped overlay is off");
        M.set(e(), "EnableUnmappedDeviceOverlay", true);
        await B.waitFor(function () { return boxes.every(function (b) { return !b.disabled; }); }, 8000, "the kind boxes to wake");
        keyboard = boxes[3];
        if (keyboard.closest("label").textContent !== W.keyboard) throw new Error("the fourth box is not Keyboard");
        await realClick(keyboard.closest("label").querySelector(".ui-check-box") || keyboard.closest("label"), W.keyboard);
        await B.waitFor(function () { return e().UnmappedOverlayKeyboards === true && keyboard.checked; }, 8000, "Keyboard to be checked");
        if (await fresh("UnmappedOverlayKeyboards") !== true) throw new Error("a fresh connection reads Keyboard unchecked");
        await realClick(resetOf(W.kinds), "Device Kinds' reset");
        await B.waitFor(function () { return KINDS.every(function (k, j) { return e()[k] === KINDS0[j]; }); }, 8000, "Device Kinds' reset");
        M.set(e(), "EnableUnmappedDeviceOverlay", false);
        await B.waitFor(function () { return boxes.every(function (b) { return b.disabled; }); }, 8000, "the kind boxes to rest again");
        out.records.push({ line: 1929, check: "Device Kinds' boxes rest while the unmapped overlay is off. Keyboard pressed with the mouse sets UnmappedOverlayKeyboards, read on a fresh connection, and the reset sends ResetSettingCommand UnmappedDeviceOverlayKinds: gamepads, joysticks and wheels" });

        // -- Duration and Output --
        B.step("duration and output");
        var timing = cardOf(W.timing);
        var edit = q('input.dz-value-edit[aria-label="' + W.duration + '"]', timing);
        await B.typeThenLeave(edit, "4", W.duration);
        await B.waitFor(function () { return e().OverlayDurationSeconds === 4; }, 8000, "the typed duration");
        if (await fresh("OverlayDurationSeconds") !== 4) throw new Error("a fresh connection reads another duration");
        var slider = q('input.ui-slider', timing);
        await B.slide(slider, 7, W.duration);
        await B.waitFor(function () { return e().OverlayDurationSeconds === 7 && edit.value === "7"; }, 8000, "the slid duration");
        await realClick(resetOf(W.duration), "Duration's reset");
        await B.waitFor(function () { return e().OverlayDurationSeconds === 2 && edit.value === "2"; }, 8000, "Duration's reset");
        out.records.push({ line: 1972, check: "Duration typed in its box and slid set OverlayDurationSeconds, read on a fresh connection, the box and the slider following each other, and its reset sends ResetSettingCommand OverlayDurationSeconds: 2" });
        var output = q('select[aria-label="' + W.output + '"]', timing);
        if (output.options.length !== 1 || B.comboShows(output) !== W.windowOut) throw new Error("Output does not offer PadForge's Window alone");
        M.set(e(), "OverlayOutputIndex", 1);
        await B.waitFor(function () { return e().OverlayOutputIndex === 1 && B.comboShows(output) !== W.windowOut; }, 8000, "a RivaTuner choice to show no item");
        await realClick(resetOf(W.output), "Output's reset");
        await B.waitFor(function () { return e().OverlayOutputIndex === 0 && B.comboShows(output) === W.windowOut; }, 8000, "Output's reset");
        out.records.push({ line: 1986, check: "Output shows PadForge's Window, the one choice the box offers, shows none for a RivaTuner choice a settings file holds, and its reset sends ResetSettingCommand OverlayOutputIndex: PadForge's Window" });
        M.set(e(), "OverlayDurationSeconds", 9);
        await B.waitFor(function () { return e().OverlayDurationSeconds === 9; }, 8000, "the duration moved");
        var timingAll = q(".reset-all", timing);
        if (timingAll.title !== "Reset " + W.timing) throw new Error("Duration and Output's Reset All's tooltip differs");
        await realClick(timingAll, "Duration and Output's Reset All");
        await B.waitFor(function () { return e().OverlayDurationSeconds === 2 && e().OverlayOutputIndex === 0; }, 8000, "Duration and Output's Reset All");
        out.records.push({ line: 1961, check: "Duration and Output's Reset All, with Reset Duration and Output as its tooltip, sends ResetOverlayTimingCommand: two seconds and PadForge's Window" });

        // -- The menus link --
        B.step("the menus link");
        var link = qa(".ex-note .ex-inline-link", page())[0];
        if (!link || link.textContent !== W.menusLink) throw new Error("the note's link differs from PadForge's");
        await realClick(link, "the Macros & Menus link");
        await B.waitFor(function () { return location.hash.indexOf("#/home") === 0 && shows(q("#page-home")); }, 8000, "Home");
        out.records.push({ line: 2006, check: "the note's Macros & Menus link opens Home while no controller exists (OpenFirstControllerMenus). Not run: a controller's Menus tab" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            await B.sleep(1000);
            var d = e();
            if (d && e0) {
                ROWS.forEach(function (r, k) { M.set(d, r.prop, e0.rows[k]); });
                KINDS.forEach(function (k, j) { M.set(d, k, e0.kinds[j]); });
                M.set(d, "OverlayDurationSeconds", e0.duration);
                M.set(d, "OverlayOutputIndex", e0.output);
                await B.sleep(1000);
            }
        } catch (e2) { }
    }
    return out;
})()
