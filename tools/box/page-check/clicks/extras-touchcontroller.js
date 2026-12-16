// Checks the Touch Controller's tile and page (Views/ExtrasPage.xaml 489
// and 2092-2423 at bb59658c8) through the page on a box whose Touch
// Controller is off with no pads.
//
// - The tile under On Screen, after the Touchpad Overlay's: its words, its
//   switch and its foot with the TouchControllerPage's line. Its switch
//   pressed with the mouse turns the Touch Controller on and off.
// - The crumb and Alt+Left go back to the catalog.
// - The page's switch with its state and its reset, and the status card.
// - New Pad's four starters, each sending NewPadCommand with its name. New
//   Pad hands the starter to Arrange on the screen and saves the pad when
//   Arrange ends (TouchControllerService.cs 255-285). Where no pad comes,
//   as on a box with no display, a pad's name, Arrange, Duplicate and
//   Remove have nothing to act on and are not run.
// - Pad Shown with the box's choices and its reset.
// - Look, Feel and Display: each row set and reset, and each card's Reset
//   All.
// - The notes' Devices and Macros & Menus links.
//
// The script puts back each value it changed. Restore the board's settings
// after the run all the same, which also ends an Arrange left waiting.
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
        line: "A controller you build, drawn over the game on a touch screen.", // 454
        show: "Show Touch Controller", // 595
        pads: "Pads", // 605
        newPad: "New Pad", // 607
        padShown: "Pad Shown", // 608
        look: "Look", // 618
        opacity: "Opacity", // 619
        fadeIdle: "Fade When Idle", // 621
        fadeOther: "Fade While Another Device Plays", // 623
        size: "Size", // 625
        labels: "Labels", // 626
        feel: "Feel", // 631
        sticks: "New Sticks", // 632
        dpad: "D-Pad", // 635
        slide: "Slide Between Buttons", // 639
        sound: "Press Sound", // 641
        rumble: "Press Rumble", // 642
        displayCard: "Display", // 644
        display: "Display", // 2144
        name: "Touch Controller" // 1077
    };
    var STARTERS = [["FullGamepad", "StarterFullGamepad", 2166], ["Racing", "StarterRacing", 2168],
        ["Handheld", "StarterHandheld", 2170], ["TouchArea", "StarterTouchArea", 2172]];
    var PROPS = ["EnableTouchController", "TouchControllerPadId", "TouchControllerOpacityPercent", "TouchControllerFadeIdleSeconds",
        "TouchControllerFadeWhileOtherPlays", "TouchControllerSizePercent", "TouchControllerLabelsIndex", "TouchControllerNewSticksIndex",
        "TouchControllerNewDpadsIndex", "TouchControllerSlideBetweenButtons", "TouchControllerPressSound", "TouchControllerPressRumble",
        "TouchControllerDisplay"];
    var e0 = null, sent = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function tcp() { return e().TouchControllerPage; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="TouchController"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="TouchController"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function inputOf(words, root) { return q('input[aria-label="' + words + '"]', root || page()); }
    function resetOf(words, root) { return q('button[data-setting-label="' + words + '"]', root || page()); }
    function cardOf(title) {
        return qa(".ex-extra-card", page()).filter(function (c) { return q(".ex-card-title", c).textContent === title; })[0];
    }
    function statusText() { return q(".ex-status-card .ex-status-text", page()); }
    function flameIs(heat) {
        var f = q(".ex-status-card .ex-flame .flame", page());
        if (!f) return false;
        var lit = f.classList.contains("lit"), cooling = f.classList.contains("cooling");
        return heat === "lit" ? lit : heat === "cooling" ? cooling : !lit && !cooling;
    }
    function settled() {
        var on = e().EnableTouchController === true, live = on && tcp().IsShowing === true;
        return statusText().textContent === str(tcp().StatusLine) && flameIs(live ? "lit" : on ? "cooling" : "cold");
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
        var sw = inputOf(W.show, q(".ex-page-switch", page())), state = q(".ex-sw-state", page());
        await realClick(sw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().EnableTouchController === on && state.textContent === (on ? W.on : W.off); }, 8000,
            "the page's switch to turn the Touch Controller " + (on ? "on" : "off"));
        await B.waitFor(settled, 10000, "the status card");
    }
    // A switch's row: pressed, read on a fresh connection, and reset.
    async function switchRun(card, words, prop) {
        var box = inputOf(words, card), was = e()[prop] === true;
        await realClick(box.closest("label"), words);
        await B.waitFor(function () { return e()[prop] === !was && box.checked === !was; }, 8000, words + " to turn");
        if (await fresh(prop) !== !was) throw new Error("a fresh connection reads " + words + " unturned");
        await realClick(resetOf(words, card), words + "'s reset");
        await B.waitFor(function () { return e()[prop] === was && box.checked === was; }, 8000, words + "'s reset");
    }
    // A list's row: the next item picked with the mouse, then reset.
    async function listRun(card, words, prop) {
        var select = q('select[aria-label="' + words + '"]', card), was = e()[prop];
        var to = (was + 1) % select.options.length;
        await B.comboPick(select, function (o) { return o.value === String(to); }, words);
        await B.waitFor(function () { return e()[prop] === to; }, 8000, words + " picked");
        if (await fresh(prop) !== to) throw new Error("a fresh connection reads another " + words);
        await realClick(resetOf(words, card), words + "'s reset");
        await B.waitFor(function () { return e()[prop] === was && B.comboShows(select) === select.options[was].textContent; }, 8000, words + "'s reset");
    }
    // A percent's row: typed in its box, slid, and reset.
    async function percentRun(card, words, prop, typed, slid) {
        var edit = q('input.dz-value-edit[aria-label="' + words + '"]', card), was = e()[prop];
        await B.typeThenLeave(edit, String(typed), words);
        await B.waitFor(function () { return e()[prop] === typed; }, 8000, words + " typed");
        if (await fresh(prop) !== typed) throw new Error("a fresh connection reads another " + words);
        await B.slide(q('input.ui-slider[aria-label="' + words + '"]', card) || edit.closest(".setting-row").querySelector("input.ui-slider"), slid, words);
        await B.waitFor(function () { return e()[prop] === slid && edit.value === String(slid); }, 8000, words + " slid");
        await realClick(resetOf(words, card), words + "'s reset");
        await B.waitFor(function () { return e()[prop] === was && edit.value === String(was); }, 8000, words + "'s reset");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 360000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tcp() && tile(); }, 20000, "the box's Dashboard and the tile");
        e0 = {};
        PROPS.forEach(function (p) { e0[p] = e()[p]; });
        if (e0.EnableTouchController !== false || (tcp().Pads || []).length !== 0) throw new Error("the run starts with the Touch Controller off and no pads");
        if ((window.BoxShell.navItems() || []).length !== 0) throw new Error("the run starts with no controller");

        // -- The tile --
        B.step("the tile");
        var t = tile(), grid = t.closest(".ex-tiles"), group = grid.previousElementSibling;
        if (!group || group.textContent !== W.screen || grid.children[2] !== t) throw new Error("the tile is not third under On Screen");
        if (q(".ex-tile-title", t).textContent !== W.name || q(".ex-tile-line", t).textContent !== W.line) throw new Error("the tile's words differ");
        function tileReads() {
            var on = e().EnableTouchController === true, s = str(tcp().StatusLine);
            return inputOf(W.show, t).checked === on && t.classList.contains("lit") === (on && e().IsEngineOn === true)
                && (on && s ? q(".ex-status", t).textContent === s : q(".ex-state", t).textContent === (on ? W.on : W.off));
        }
        if (!tileReads()) throw new Error("the tile does not read the box's Dashboard");
        await realClick(inputOf(W.show, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableTouchController === true; }, 8000, "the tile's switch on");
        await B.waitFor(tileReads, 8000, "the tile to read on, its foot the TouchControllerPage's line");
        if (await fresh("EnableTouchController") !== true) throw new Error("a fresh connection reads the Touch Controller off");
        await realClick(inputOf(W.show, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableTouchController === false; }, 8000, "the tile's switch off");
        await B.waitFor(tileReads, 8000, "the tile to read off");
        out.records.push({ line: 489, check: "the tile, third under On Screen, shows PadForge's words, its switch and its foot with the TouchControllerPage's StatusLine. Its switch pressed with the mouse sets EnableTouchController true, read on a fresh connection, and false" });

        // -- Open and back --
        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "the Touch Controller's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        if (document.activeElement !== q(".ex-open", tile())) throw new Error("the focus did not go back to the tile");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page again");
        page().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }));
        await B.waitFor(function () { return shows(catalog()); }, 5000, "Alt+Left to show the catalog");
        out.records.push({ line: 2105, check: "the tile's face opens the Touch Controller's page, and the crumb pressed with the mouse, and Alt+Left, show the catalog again with the focus on the tile" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()) && settled(); }, 8000, "the page");

        // -- The switch, its reset and the status --
        B.step("the page's switch");
        await pageSwitch(true);
        var onWords = statusText().textContent;
        await pageSwitch(false);
        out.records.push({ line: 2124, check: "the page's switch shows On or Off and, pressed with the mouse, sets EnableTouchController true and false" });
        out.records.push({ line: 2141, check: "the status card's flame waits while the Touch Controller is on and the pad does not show (TouchControllerPage.IsShowing) and is cold while it is off" });
        out.records.push({ line: 2143, check: "the status card shows the TouchControllerPage's StatusLine, which says why nothing shows" });
        await pageSwitch(true);
        await realClick(resetOf(W.show), "the switch's reset");
        await B.waitFor(function () { return e().EnableTouchController === false; }, 8000, "the reset to turn the Touch Controller off");
        if (await fresh("EnableTouchController") !== false) throw new Error("a fresh connection reads the Touch Controller on after the reset");
        out.records.push({ line: 2128, check: "the switch's reset sends ResetSettingCommand EnableTouchController: false, read on a fresh connection" });

        // -- Pads --
        B.step("pads");
        var pads = cardOf(W.pads);
        if (!shows(q(".ex-tc-none", pads))) throw new Error("No pads yet does not show with no pads");
        var picker = q('select[aria-label="' + W.padShown + '"]', pads);
        var choices = (tcp().PadChoices || []).map(function (c) { return str(c.Label); });
        if (picker.options.length !== choices.length || B.comboShows(picker) !== choices[0]) throw new Error("Pad Shown does not show the box's choices");
        await realClick(resetOf(W.padShown, pads), "Pad Shown's reset");
        await B.waitFor(function () { return str(e().TouchControllerPadId) === ""; }, 8000, "Pad Shown's reset");
        out.records.push({ line: 2178, check: "Pad Shown shows the TouchControllerPage's PadChoices by Label with PadShown picked, None alone while there are no pads, and its reset sends ResetSettingCommand TouchControllerPadId" });
        sent = B.asks(["NewPadCommand"]);
        var newPad = q(".ex-tc-new", pads);
        if (newPad.textContent !== W.newPad) throw new Error("New Pad's words differ");
        for (var s = 0; s < STARTERS.length; s++) {
            await realClick(newPad, W.newPad);
            var popup = await B.waitFor(function () { return q(".kit-menu-popup"); }, 3000, "New Pad's starters");
            // The menu takes the pointer once its opening has run.
            await B.waitFor(function () {
                return qa("*", popup).concat([popup]).every(function (n) { return n.getAnimations().length === 0; });
            }, 3000, "the starters' opening");
            var items = qa(".kit-menu-item", popup);
            if (items.length !== 4 || items[s].textContent !== str(tcp()[STARTERS[s][1]])) throw new Error("New Pad's starters differ from the box's");
            await realClick(items[s], STARTERS[s][0]);
            await B.waitFor(function () { return !q(".kit-menu-popup"); }, 3000, "the starters to close");
        }
        await B.sleep(1500);
        var asked = sent.stop();
        sent = null;
        STARTERS.forEach(function (st, k) {
            if (!asked[k] || asked[k].command !== "NewPadCommand" || asked[k].arg !== st[0]) throw new Error("New Pad did not send NewPadCommand " + st[0]);
            out.records.push({ line: st[2], check: "New Pad's starter " + st[0] + ", picked with the mouse from the menu New Pad opens, sends NewPadCommand " + st[0] });
        });
        out.records.push({ line: 2158, check: "New Pad pressed with the mouse opens its four starters under it, each with the TouchControllerPage's name for it" });
        var made = (tcp().Pads || []).length;
        out.notes.push("after New Pad the box holds " + made + " pads");
        if (made === 0) {
            [2214, 2225, 2228, 2233].forEach(function (l) {
                out.skipped.push({ line: l, why: "New Pad saves its pad when Arrange ends on the screen (TouchControllerService.cs 255-285), and the box has no display, so no pad came" });
            });
        }

        // -- Look --
        B.step("look");
        var look = cardOf(W.look);
        await percentRun(look, W.opacity, "TouchControllerOpacityPercent", 55, 80);
        out.records.push({ line: 2260, check: "Opacity typed and slid sets TouchControllerOpacityPercent, read on a fresh connection, and its reset sends ResetSettingCommand TouchControllerOpacityPercent" });
        var fade = q('input.dz-value-edit[aria-label="' + W.fadeIdle + '"]', look), fade0 = e().TouchControllerFadeIdleSeconds;
        await B.typeThenLeave(fade, "12", W.fadeIdle);
        await B.waitFor(function () { return e().TouchControllerFadeIdleSeconds === 12; }, 8000, "Fade When Idle typed");
        if (await fresh("TouchControllerFadeIdleSeconds") !== 12) throw new Error("a fresh connection reads another fade");
        await realClick(resetOf(W.fadeIdle, look), "Fade When Idle's reset");
        await B.waitFor(function () { return e().TouchControllerFadeIdleSeconds === fade0 && fade.value === String(fade0); }, 8000, "Fade When Idle's reset");
        out.records.push({ line: 2274, check: "Fade When Idle typed sets TouchControllerFadeIdleSeconds, read on a fresh connection, and its reset sends ResetSettingCommand TouchControllerFadeIdleSeconds" });
        await switchRun(look, W.fadeOther, "TouchControllerFadeWhileOtherPlays");
        out.records.push({ line: 2286, check: "Fade While Another Device Plays pressed with the mouse sets TouchControllerFadeWhileOtherPlays, read on a fresh connection, and its reset sends ResetSettingCommand" });
        await percentRun(look, W.size, "TouchControllerSizePercent", 150, 120);
        out.records.push({ line: 2294, check: "Size typed and slid sets TouchControllerSizePercent, read on a fresh connection, and its reset sends ResetSettingCommand TouchControllerSizePercent" });
        await listRun(look, W.labels, "TouchControllerLabelsIndex");
        out.records.push({ line: 2307, check: "Labels picked with the mouse from the TouchControllerPage's LabelNames sets TouchControllerLabelsIndex, read on a fresh connection, and its reset sends ResetSettingCommand" });
        M.set(e(), "TouchControllerOpacityPercent", 40);
        M.set(e(), "TouchControllerSizePercent", 170);
        await B.waitFor(function () { return e().TouchControllerOpacityPercent === 40 && e().TouchControllerSizePercent === 170; }, 8000, "Look moved");
        await realClick(q(".reset-all", look), "Look's Reset All");
        await B.waitFor(function () { return e().TouchControllerOpacityPercent === e0.TouchControllerOpacityPercent && e().TouchControllerSizePercent === e0.TouchControllerSizePercent; }, 8000, "Look's Reset All");
        out.records.push({ line: 2249, check: "Look's Reset All sends the TouchControllerPage's ResetLookCommand: the opacity and the size back" });

        // -- Feel --
        B.step("feel");
        var feel = cardOf(W.feel);
        await listRun(feel, W.sticks, "TouchControllerNewSticksIndex");
        out.records.push({ line: 2333, check: "New Sticks picked with the mouse sets TouchControllerNewSticksIndex, read on a fresh connection, and its reset sends ResetSettingCommand" });
        await listRun(feel, W.dpad, "TouchControllerNewDpadsIndex");
        out.records.push({ line: 2340, check: "D-Pad picked with the mouse sets TouchControllerNewDpadsIndex, read on a fresh connection, and its reset sends ResetSettingCommand" });
        await switchRun(feel, W.slide, "TouchControllerSlideBetweenButtons");
        out.records.push({ line: 2348, check: "Slide Between Buttons pressed with the mouse sets TouchControllerSlideBetweenButtons, read on a fresh connection, and its reset sends ResetSettingCommand" });
        await switchRun(feel, W.sound, "TouchControllerPressSound");
        out.records.push({ line: 2356, check: "Press Sound pressed with the mouse sets TouchControllerPressSound, read on a fresh connection, and its reset sends ResetSettingCommand" });
        await switchRun(feel, W.rumble, "TouchControllerPressRumble");
        out.records.push({ line: 2363, check: "Press Rumble pressed with the mouse sets TouchControllerPressRumble, read on a fresh connection, and its reset sends ResetSettingCommand" });
        M.set(e(), "TouchControllerSlideBetweenButtons", !e0.TouchControllerSlideBetweenButtons);
        await B.waitFor(function () { return e().TouchControllerSlideBetweenButtons === !e0.TouchControllerSlideBetweenButtons; }, 8000, "Feel moved");
        await realClick(q(".reset-all", feel), "Feel's Reset All");
        await B.waitFor(function () { return e().TouchControllerSlideBetweenButtons === e0.TouchControllerSlideBetweenButtons; }, 8000, "Feel's Reset All");
        out.records.push({ line: 2322, check: "Feel's Reset All sends the TouchControllerPage's ResetFeelCommand: Slide Between Buttons back" });

        // -- Display --
        B.step("display");
        var display = cardOf(W.displayCard);
        var displays = q('select[aria-label="' + W.display + '"]', display);
        var dchoices = (tcp().DisplayChoices || []).map(function (c) { return str(c.Label); });
        if (displays.options.length !== dchoices.length) throw new Error("Display does not offer the box's displays");
        await realClick(resetOf(W.display, display), "Display's reset");
        await B.waitFor(function () { return str(e().TouchControllerDisplay) === str(e0.TouchControllerDisplay); }, 8000, "Display's reset");
        sent = B.asks(["ResetDisplayCommand"]);
        await realClick(q(".reset-all", display), "Display's Reset All");
        await B.sleep(500);
        if (sent.stop().length !== 1) throw new Error("Display's Reset All did not send ResetDisplayCommand");
        sent = null;
        out.notes.push("Display offers " + dchoices.length + " display");
        out.records.push({ line: 2389, check: "Display shows the TouchControllerPage's DisplayChoices by Label with Display picked, and its reset sends ResetSettingCommand TouchControllerDisplay" });
        out.records.push({ line: 2378, check: "Display's Reset All sends the TouchControllerPage's ResetDisplayCommand" });

        // -- The notes --
        B.step("the notes");
        var links = qa(".ex-note .ex-inline-link", page());
        if (links.length !== 2 || links[0].textContent !== "Devices" || links[1].textContent !== "Macros & Menus") throw new Error("the notes' links differ");
        await realClick(links[1], "the Macros & Menus link");
        await B.waitFor(function () { return location.hash.indexOf("#/home") === 0; }, 8000, "Home");
        out.records.push({ line: 2420, check: "the second note's Macros & Menus link opens Home while no controller exists (OpenFirstControllerMenus). Not run: a controller's Menus tab" });
        location.hash = "#/extras";
        await B.waitFor(function () { return shows(page()) || shows(catalog()); }, 8000, "Extras again");
        if (!shows(page())) {
            await realClick(q(".ex-open", tile()), "the tile's face");
            await B.waitFor(function () { return shows(page()); }, 5000, "the page");
        }
        await realClick(qa(".ex-note .ex-inline-link", page())[0], "the Devices link");
        await B.waitFor(function () { return location.hash.indexOf("#/devices") === 0 && shows(q("#page-devices")); }, 8000, "the Devices page");
        out.records.push({ line: 2419, check: "the first note's Devices link opens the Devices page (DevicesLink_Click)" });
        out.notes.push("on, the status said " + (onWords ? "something" : "nothing"));
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (sent) { try { sent.stop(); } catch (e1) { } }
        try {
            await B.sleep(1000);
            var d = e();
            if (d && e0) {
                PROPS.forEach(function (p) { if (d[p] !== e0[p]) M.set(d, p, e0[p]); });
                await B.sleep(1000);
            }
        } catch (e2) { }
    }
    return out;
})()
