// Checks the Overlays' tile and page (Views/ExtrasPage.xaml, OverlaysTile and
// OverlaysPage) through the page on a box whose overlays stand at their
// defaults: the menu, shift layer, profile and controllers overlays on, the
// three device overlays off, the unmapped overlay naming gamepads, joysticks
// and wheels, two seconds.
//
// - The tile under On Screen: its words, its switch and its light read the
//   box's Dashboard. Its switch pressed with the mouse turns every overlay
//   off and back on, the same ones (OverlaysLastShown), a mixed set too.
// - The crumb and Alt+Left go back to the catalog.
// - The page's switch with its state, its reset and What Shows' Reset All
//   (ResetOverlaysCommand). Each overlay's switch pressed and reset, beside
//   its drawing. The kind boxes rest while the unmapped overlay is off.
// - Duration typed and slid, a typed one past its ends, its reset, and
//   Duration and Output's Reset All. The note on where the overlays show, and
//   the line while PadForge has no display of the box's.
// - The note's Macros & Menus link: Home while no controller exists, and the
//   first controller's menus once there is one.
//
// The script puts back each value it changed and removes the controller it
// made.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    // PadForge's words (Strings.resx) and the box's two.
    var W = {
        on: "On",
        off: "Off",
        screen: "On Screen",
        line: "Show menus, layers, profile switches and device connections while you play.",
        whatShows: "What Shows",
        kinds: "Device Kinds",
        timing: "Duration and Output",
        duration: "Duration",
        keyboard: "Keyboard",
        name: "Overlays",
        menusLink: "Macros & Menus",
        output: "The overlays show on the display connected to this device, over PadForge\u2019s pages and over a PC\u2019s " +
            "picture. RivaTuner Statistics Server draws inside a game on a PC, so it is not an output here.",
        noDisplay: "PadForge is not on a display now, so no overlay shows."
    };
    var ROWS = [
        { prop: "EnableMenuOverlay", words: "Menu Overlay", line: 1823, on: true },
        { prop: "EnableShiftLayerFlyout", words: "Shift Layer Flyout", line: 1839, on: true },
        { prop: "EnableProfileOverlay", words: "Profile Switch Overlay", line: 1853, on: true },
        { prop: "EnableControllersOverlay", words: "Controllers On or Off", line: 1869, on: true },
        { prop: "EnableDeviceDisconnectedOverlay", words: "Device Disconnected Overlay", line: 1883, on: false },
        { prop: "EnableDeviceConnectedOverlay", words: "Device Connected Overlay", line: 1897, on: false },
        { prop: "EnableUnmappedDeviceOverlay", words: "Unmapped Device Overlay", line: 1912, on: false }
    ];
    var KINDS = ["UnmappedOverlayGamepads", "UnmappedOverlayJoysticks", "UnmappedOverlayWheels", "UnmappedOverlayKeyboards",
        "UnmappedOverlayMice", "UnmappedOverlayOthers"];
    var KINDS0 = [true, true, true, false, false, false];
    var e0 = null, made = -1;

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
    function overlaysAre(on) { return ROWS.every(function (r, i) { return e()[r.prop] === on[i]; }); }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function fresh(prop) { var f = await B.fresh(); return f.get(e().$id, prop); }
    async function freshPad(prop) { var f = await B.fresh(); return f.get(S.padOf(made).$id, prop); }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        e0 = { rows: ROWS.map(function (r) { return e()[r.prop]; }), kinds: KINDS.map(function (k) { return e()[k]; }),
               duration: e().OverlayDurationSeconds };
        if (!atDefaults() || e0.duration !== 2) throw new Error("the run starts with the overlays at their defaults");
        if ((S.navItems() || []).length !== 0) throw new Error("the run starts with no controller");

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
        // A set of its own comes back as it was, not the defaults.
        var mixed = [false, true, false, false, true, false, true];
        ROWS.forEach(function (r, k) { M.set(e(), r.prop, mixed[k]); });
        await B.waitFor(function () { return overlaysAre(mixed); }, 8000, "a set of overlays of the run's own");
        await realClick(sw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().OverlaysAnyEnabled === false; }, 8000, "the page's switch off again");
        await realClick(sw.closest("label"), "the page's switch");
        await B.waitFor(function () { return overlaysAre(mixed); }, 8000, "the page's switch to bring the run's own set back");
        out.records.push({ line: 1800, check: "the page's switch shows On or Off and, pressed with the mouse, sets OverlaysAnyEnabled false and true, which turn the overlays off and bring back the same ones, the defaults and a set of the run's own" });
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
        var wells = qa(".ex-ov-well svg", card);
        if (wells.length !== ROWS.length || !wells.every(function (w) { return shows(w) && w.querySelector("path"); })) throw new Error("a row lacks its drawing");
        for (var i = 0; i < ROWS.length; i++) {
            var r = ROWS[i], box = inputOf(r.words, card);
            if (box.checked !== r.on) throw new Error(r.words + " does not show the box's value");
            await realClick(box.closest("label"), r.words);
            await B.waitFor(function () { return e()[r.prop] === !r.on && box.checked === !r.on; }, 8000, r.words + " to turn");
            if (await fresh(r.prop) !== !r.on) throw new Error("a fresh connection reads " + r.words + " unturned");
            await realClick(resetOf(r.words), r.words + "'s reset");
            await B.waitFor(function () { return e()[r.prop] === r.on && box.checked === r.on; }, 8000, r.words + "'s reset");
            out.records.push({ line: r.line, check: r.words + ", beside its drawing, pressed with the mouse sets " + r.prop + ", read on a fresh connection, and its reset sends ResetSettingCommand " + r.prop + ": " + r.on });
        }

        // -- Device Kinds --
        B.step("device kinds");
        var boxes = qa(".ex-ov-kinds input", card);
        if (boxes.length !== KINDS.length || !boxes.every(function (b) { return b.disabled; })) throw new Error("the kind boxes do not rest while the unmapped overlay is off");
        M.set(e(), "EnableUnmappedDeviceOverlay", true);
        await B.waitFor(function () { return boxes.every(function (b) { return !b.disabled; }); }, 8000, "the kind boxes to wake");
        for (i = 0; i < KINDS.length; i++) {
            var kindBox = boxes[i], kind = KINDS[i], was = KINDS0[i];
            if (kindBox.checked !== was) throw new Error("a kind box does not show the box's " + kind);
            await realClick(q(".ui-check-box", kindBox.closest("label")), kindBox.closest("label").textContent);
            await B.waitFor(function () { return e()[kind] === !was && kindBox.checked === !was; }, 8000, kind + " to turn");
        }
        if (boxes[3].closest("label").textContent !== W.keyboard) throw new Error("the fourth box is not Keyboard");
        if (await fresh("UnmappedOverlayKeyboards") !== true) throw new Error("a fresh connection reads Keyboard unchecked");
        await realClick(resetOf(W.kinds), "Device Kinds' reset");
        await B.waitFor(function () { return KINDS.every(function (k, j) { return e()[k] === KINDS0[j]; }); }, 8000, "Device Kinds' reset");
        M.set(e(), "EnableUnmappedDeviceOverlay", false);
        await B.waitFor(function () { return boxes.every(function (b) { return b.disabled; }); }, 8000, "the kind boxes to rest again");
        out.records.push({ line: 1929, check: "Device Kinds' boxes rest while the unmapped overlay is off. Each pressed with the mouse turns its kind, read on a fresh connection for Keyboard, and the reset sends ResetSettingCommand UnmappedDeviceOverlayKinds: gamepads, joysticks and wheels" });

        // -- Duration and Output --
        B.step("duration and output");
        var timing = cardOf(W.timing);
        var edit = q('input.dz-value-edit[aria-label="' + W.duration + '"]', timing);
        await B.typeThenLeave(edit, "4", W.duration);
        await B.waitFor(function () { return e().OverlayDurationSeconds === 4; }, 8000, "the typed duration");
        if (await fresh("OverlayDurationSeconds") !== 4) throw new Error("a fresh connection reads another duration");
        await B.typeThenLeave(edit, "99", W.duration);
        await B.waitFor(function () { return e().OverlayDurationSeconds === 10 && edit.value === "10"; }, 8000, "a duration past the longest to come back as 10");
        await B.typeThenLeave(edit, "0", W.duration);
        await B.waitFor(function () { return e().OverlayDurationSeconds === 1 && edit.value === "1"; }, 8000, "a duration under the shortest to come back as 1");
        var slider = q("input.ui-slider", timing);
        await B.slide(slider, 7, W.duration);
        await B.waitFor(function () { return e().OverlayDurationSeconds === 7 && edit.value === "7"; }, 8000, "the slid duration");
        await realClick(resetOf(W.duration), "Duration's reset");
        await B.waitFor(function () { return e().OverlayDurationSeconds === 2 && edit.value === "2"; }, 8000, "Duration's reset");
        out.records.push({ line: 1972, check: "Duration typed in its box and slid set OverlayDurationSeconds, read on a fresh connection, the box and the slider following each other, 99 and 0 come back as 10 and 1, and its reset sends ResetSettingCommand OverlayDurationSeconds: 2" });
        var notes = qa(".ex-ov-note", timing);
        if (notes.length !== 3 || notes[1].textContent !== W.output || !shows(notes[1])) throw new Error("the note on where the overlays show differs");
        if (q("select", timing)) throw new Error("the card offers an output");
        var play = M.root().RemotePlay, none = !!play && play.HasDisplay === false;
        if (shows(notes[2]) !== none || notes[2].textContent !== (none ? W.noDisplay : "")) throw new Error("the line on a missing display does not follow the box");
        out.notes.push(!play ? "the box does not say whether it has a display, so the line on a missing one stays away"
            : none ? "the box has no display, and the page says that no overlay shows" : "the box has a display, and the line on a missing one stays away");
        M.set(e(), "OverlayDurationSeconds", 9);
        await B.waitFor(function () { return e().OverlayDurationSeconds === 9; }, 8000, "the duration moved");
        var timingAll = q(".reset-all", timing);
        if (timingAll.title !== "Reset " + W.timing) throw new Error("Duration and Output's Reset All's tooltip differs");
        await realClick(timingAll, "Duration and Output's Reset All");
        await B.waitFor(function () { return e().OverlayDurationSeconds === 2; }, 8000, "Duration and Output's Reset All");
        out.records.push({ line: 1961, check: "Duration and Output's Reset All, with Reset Duration and Output as its tooltip, sends ResetOverlayTimingCommand: two seconds" });

        // -- The menus link --
        B.step("the menus link");
        function link() { return qa(".ex-note .ex-inline-link", page())[0]; }
        if (!link() || link().textContent !== W.menusLink) throw new Error("the note's link differs from PadForge's");
        await realClick(link(), "the Macros & Menus link");
        await B.waitFor(function () { return location.hash.indexOf("#/home") === 0 && shows(q("#page-home")); }, 8000, "Home");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return (S.navItems() || []).length === 1; }, 20000, "the controller");
        made = S.navItems()[0].PadIndex;
        await B.waitFor(function () { return S.padOf(made); }, 8000, "the controller's settings");
        // Twice: before the controller's page was ever shown, and once it
        // stands at another section.
        for (i = 0; i < 2; i++) {
            location.hash = "#/extras";
            await B.waitFor(function () { return shows(page()) || shows(tile()); }, 8000, "Extras again");
            if (!shows(page())) await realClick(q(".ex-open", tile()), "the tile's face");
            await B.waitFor(function () { return shows(page()); }, 5000, "the page");
            await realClick(link(), "the Macros & Menus link");
            await B.waitFor(function () { return location.hash === "#/pad/" + (made + 1); }, 8000, "the first controller's page");
            await B.waitFor(function () { return S.padOf(made).SelectedConfigTab === 15; }, 8000, "the menus' tab");
            if (await freshPad("SelectedConfigTab") !== 15) throw new Error("a fresh connection reads another tab");
            await B.waitFor(function () { return qa(".macros-list-card").some(shows); }, 8000, "Macros & Menus to show");
            if (i > 0) break;
            await realClick(qa(".section-strip-button").filter(shows)[0], "the Buttons section");
            await B.waitFor(function () { return S.padOf(made).SelectedConfigTab === 0 && !qa(".macros-list-card").some(shows); }, 8000, "Buttons to show");
        }
        out.records.push({ line: 2006, check: "the note's Macros & Menus link opens Home while no controller exists, and with one its page at the menus, SelectedConfigTab 15 read on a fresh connection (OpenFirstControllerMenus), before that page was ever shown and once it stands at Buttons" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            await B.sleep(500);
            if (made >= 0) {
                location.hash = "#/home";
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !(S.navItems() || []).some(function (n) { return n.PadIndex === made; }); }, 15000, "the test controller to go");
            }
            var d = e();
            if (d && e0) {
                ROWS.forEach(function (r, k) { M.set(d, r.prop, e0.rows[k]); });
                KINDS.forEach(function (k, j) { M.set(d, k, e0.kinds[j]); });
                M.set(d, "OverlayDurationSeconds", e0.duration);
                await B.sleep(1000);
            }
        } catch (e2) { out.notes.push("the cleanup stopped: " + String(e2 && e2.message || e2)); }
    }
    return out;
})()
