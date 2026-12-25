// Checks Game Telemetry's tile and page (Views/ExtrasPage.xaml 431 and
// 1047-1172 at bb59658c8) through the page on a box whose telemetry is off
// at its defaults. The caller sends 92-byte OutGauge packets, BeamNG's
// (TelemetryDecoders.cs 301-316), from the box to its own port 20777, so
// the status flame can burn while a game's data arrives.
//
// - The tile under More Ways to Play, after Head Tracking's: its words, its
//   switch, its foot and its light read the box's Dashboard. Its switch
//   pressed with the mouse turns telemetry on and off.
// - The tile's face opens the page, and the crumb and Alt+Left go back to
//   the catalog, the focus on the tile.
// - The head's line with its tooltip, the page's switch with its state and
//   its reset. The status card shows the box's GameTelemetryStatus, its
//   flame lit while data arrives, and the hint while the game sends to a
//   port.
// - The game picker rests while telemetry is off. Picked with the mouse,
//   Project CARS 2 moves the port to 5606, Assetto Corsa rests the ports
//   and hides the hint, and the reset brings back Auto-Detect and 20777.
// - Under More: the two ports and Full Speed typed and reset.
// - The note's Devices link opens the Devices page.
//
// The script puts back each value it changed. Restore the board's settings
// after the run all the same.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    // The words the box serves for a key of PadForge's (data/words.js): the
    // box's own where PlatformWords.cs gives them, PadForge's otherwise.
    function served(key, english) {
        var w = window.BoxStrings && window.BoxStrings.words && window.BoxStrings.words[key];
        return w ? w[1] : english;
    }
    var out = B.result("Views/ExtrasPage.xaml");
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        on: "On", // 77
        off: "Off", // 78
        play: "More Ways to Play", // 441
        line: "Map speed, pedals and gears from driving games.", // 447
        pageLine: "Map the speed, pedals and gears a driving game sends, like any input.", // 466
        hint: served("Extras_StatusHint_GameTelemetry", "Turn on telemetry output in the game and point it at this PC and port."), // 469
        name: "Game Telemetry", // 6215
        enable: "Listen for Game Telemetry", // 6217
        game: "Game", // 6218
        port: "Game Telemetry Port", // 6220
        forward: "Forward to Port", // 6221
        speed: "Full Speed (km/h)" // 6223
    };
    var PORT = 20777;
    var e0 = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="GameTelemetry"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="GameTelemetry"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function more() { return q(".ex-more", page()); }
    function inputOf(words, root) { return q('input[aria-label="' + words + '"]', root || page()); }
    function resetOf(words) { return q('button[data-setting-label="' + words + '"]', page()); }
    function picker() { return q('select[aria-label="' + W.game + '"]', page()); }
    function statusText() { return q(".ex-status-card .ex-status-text", page()); }
    function hint() { return q(".ex-status-card .ex-status-hint", page()); }
    function flameIs(heat) {
        var f = q(".ex-status-card .ex-flame .flame", page());
        if (!f) return false;
        var lit = f.classList.contains("lit"), cooling = f.classList.contains("cooling");
        return heat === "lit" ? lit : heat === "cooling" ? cooling : !lit && !cooling;
    }
    function flameReads() {
        var on = e().EnableGameTelemetry === true, live = on && e().IsGameTelemetryReceiving === true;
        return flameIs(live ? "lit" : on ? "cooling" : "cold");
    }
    function settled() {
        return statusText().textContent === str(e().GameTelemetryStatus) && flameReads()
            && shows(hint()) === (e().GameTelemetryReadsUdp === true);
    }
    function option(format) {
        return (e().GameTelemetryOptions || []).filter(function (o) { return o && o.Format === format; })[0];
    }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function fresh(prop) { var f = await B.fresh(); return f.get(e().$id, prop); }
    async function typeNumber(box, value) {
        B.reachable(box, box.getAttribute("aria-label"));
        box.focus();
        box.value = String(value);
        box.dispatchEvent(new Event("input", { bubbles: true }));
        await B.leave(box);
    }
    async function setByTyping(words, prop, value) {
        await typeNumber(inputOf(words), value);
        await B.waitFor(function () { return e()[prop] === value; }, 8000, words + " to reach the box");
        if (await fresh(prop) !== value) throw new Error("a fresh connection reads another " + words);
    }
    async function resetTo(words, prop, value) {
        await realClick(resetOf(words), words + "'s reset");
        await B.waitFor(function () { return e()[prop] === value && inputOf(words).value === String(value); }, 8000, words + "'s reset");
        if (await fresh(prop) !== value) throw new Error("a fresh connection reads another " + words + " after the reset");
    }
    async function pageSwitch(on) {
        var sw = inputOf(W.enable, q(".ex-page-switch", page())), state = q(".ex-sw-state", page());
        await realClick(sw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().EnableGameTelemetry === on && state.textContent === (on ? W.on : W.off); }, 8000,
            "the page's switch to turn telemetry " + (on ? "on" : "off"));
    }
    async function pick(format, what) {
        var o = option(format);
        if (!o) throw new Error("the box lists no " + what);
        await B.comboPick(picker(), function (opt) { return opt.textContent === o.Display; }, W.game);
        await B.waitFor(function () { return e().GameTelemetryFormat === format && B.comboShows(picker()) === o.Display; }, 8000, what + " to be picked");
        if (await fresh("GameTelemetryFormat") !== format) throw new Error("a fresh connection reads another game than " + what);
        return o;
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        e0 = { on: e().EnableGameTelemetry, port: e().GameTelemetryPort, forward: e().GameTelemetryForwardPort,
               speed: e().GameTelemetryFullSpeed, format: e().GameTelemetryFormat };
        if (e0.on !== false || e0.port !== PORT || e0.forward !== 0 || e0.speed !== 300 || e0.format !== "Auto")
            throw new Error("the run starts with telemetry off at its defaults");

        // -- The tile --
        B.step("the tile");
        var t = tile(), grid = t.closest(".ex-tiles"), group = grid.previousElementSibling;
        if (!group || group.textContent !== W.play) throw new Error("the tile's group title differs from PadForge's");
        if (grid.children[3] !== t || grid.children[2].getAttribute("data-key") !== "HeadTracking") throw new Error("the tile does not follow Head Tracking's");
        if (q(".ex-tile-title", t).textContent !== W.name || q(".ex-tile-line", t).textContent !== W.line) throw new Error("the tile's words differ");
        function tileReads() {
            var on = e().EnableGameTelemetry === true, lit = on && e().IsEngineOn === true, s = str(e().GameTelemetryStatus);
            return inputOf(W.enable, t).checked === on && t.classList.contains("lit") === lit && !q(".ex-action", t)
                && (on && s ? shows(q(".ex-status", t)) && q(".ex-status", t).textContent === s : q(".ex-state", t).textContent === (on ? W.on : W.off));
        }
        if (!tileReads()) throw new Error("the tile does not read the box's Dashboard");
        await realClick(inputOf(W.enable, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableGameTelemetry === true; }, 8000, "the tile's switch to turn telemetry on");
        await B.waitFor(tileReads, 8000, "the tile to read telemetry on");
        if (await fresh("EnableGameTelemetry") !== true) throw new Error("a fresh connection reads telemetry off");
        await realClick(inputOf(W.enable, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableGameTelemetry === false; }, 8000, "the tile's switch to turn telemetry off");
        await B.waitFor(tileReads, 8000, "the tile to read telemetry off");
        out.records.push({ line: 431, check: "the tile under More Ways to Play, after Head Tracking's, shows PadForge's words, its switch and its foot with the box's GameTelemetryStatus. Its switch pressed with the mouse sets EnableGameTelemetry true, read on a fresh connection, and false" });

        // -- Open and back --
        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "Game Telemetry's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        if (document.activeElement !== q(".ex-open", tile())) throw new Error("the focus did not go back to the tile");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page again");
        page().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }));
        await B.waitFor(function () { return shows(catalog()); }, 5000, "Alt+Left to show the catalog");
        out.records.push({ line: 1056, check: "the tile's face opens Game Telemetry's page, and the crumb pressed with the mouse, and Alt+Left, show the catalog again with the focus on the tile" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()) && settled(); }, 8000, "the page");

        // -- The head, the switch, its reset and the status --
        B.step("the page's switch");
        var said = q(".ex-line", page());
        if (said.textContent !== W.pageLine || said.title.indexOf("Puts the telemetry driving games send") !== 0) throw new Error("the head's line or its tooltip differs");
        if (!picker().disabled || !inputOf(W.port).disabled || !inputOf(W.speed).disabled) throw new Error("the game and More's rows do not rest while telemetry is off");
        if (hint().textContent !== W.hint || !shows(hint())) throw new Error("the status card's hint differs or is hidden");
        await pageSwitch(true);
        await B.waitFor(function () { return e().IsGameTelemetryReceiving === true; }, 15000, "a game's data to arrive");
        await B.waitFor(settled, 8000, "the status card to show the data arriving");
        if (!flameIs("lit")) throw new Error("the flame is not lit while data arrives");
        if (picker().disabled || inputOf(W.port).disabled) throw new Error("the game and the port still rest while telemetry is on");
        var beam = /BeamNG/.test(statusText().textContent);
        await pageSwitch(false);
        await B.waitFor(settled, 8000, "the status card to show telemetry off");
        out.notes.push("an OutGauge packet on the box's port 20777 lit the flame, and the status named BeamNG " + beam);
        out.records.push({ line: 1076, check: "the page's switch shows On or Off and, pressed with the mouse, sets EnableGameTelemetry true and false, and the game picker and More's rows wake and rest with it" });
        out.records.push({ line: 1093, check: "the status card shows the box's GameTelemetryStatus, with the flame lit while a game's data arrives (IsGameTelemetryReceiving) and cold while telemetry is off, over the hint while the game sends to a port" });
        await pageSwitch(true);
        await realClick(resetOf(W.enable), "the switch's reset");
        await B.waitFor(function () { return e().EnableGameTelemetry === false; }, 8000, "the reset to turn telemetry off");
        if (await fresh("EnableGameTelemetry") !== false) throw new Error("a fresh connection reads telemetry on after the reset");
        out.records.push({ line: 1081, check: "the switch's reset sends ResetSettingCommand EnableGameTelemetry: false, read on a fresh connection" });

        // -- The game --
        B.step("the game");
        await pageSwitch(true);
        if (B.comboShows(picker()) !== option("Auto").Display) throw new Error("the picker does not show Auto-Detect");
        await pick("ProjectCars2", "Project CARS 2");
        await B.waitFor(function () { return e().GameTelemetryPort === 5606 && inputOf(W.port).value === "5606"; }, 8000, "the port to follow the game");
        // Assetto Corsa and the truck simulators keep their data on the PC,
        // so the list has neither. Settings from a PC can have picked one,
        // which then shows until another game is picked.
        function offers(o) { return Array.prototype.some.call(picker().options, function (x) { return x.textContent === o.Display; }); }
        var ac = option("AssettoCorsa"), trucks = option("TruckSimulator");
        if (offers(ac) || offers(trucks)) throw new Error("the list offers a game whose data stays on the PC");
        M.set(e(), "SelectedGameTelemetryOption", ac);
        await B.waitFor(function () { return e().GameTelemetryFormat === "AssettoCorsa" && offers(ac) && !offers(trucks) && B.comboShows(picker()) === ac.Display; }, 8000,
            "the game that a PC's settings picked");
        await B.waitFor(function () { return e().GameTelemetryReadsUdp === false && inputOf(W.port).disabled && inputOf(W.forward).disabled && !shows(hint()); }, 8000,
            "the ports to rest and the hint to go for " + ac.Display);
        if (inputOf(W.speed).disabled) throw new Error("Full Speed rests with the ports");
        await realClick(resetOf(W.game), "the game's reset");
        await B.waitFor(function () { return e().GameTelemetryFormat === "Auto" && B.comboShows(picker()) === option("Auto").Display && e().GameTelemetryPort === PORT; }, 8000,
            "the game's reset");
        if (await fresh("GameTelemetryFormat") !== "Auto") throw new Error("a fresh connection reads another game after the reset");
        if (offers(ac)) throw new Error("the list still offers Assetto Corsa after the reset");
        out.notes.push("Project CARS 2 set port 5606, Assetto Corsa rested the ports and hid the hint, and the reset gave Auto-Detect and " + PORT);
        out.records.push({ line: 1110, check: "the game picker shows the box's SelectedGameTelemetryOption and rests while telemetry is off. Picked with the mouse, Project CARS 2 sets GameTelemetryFormat and port 5606, read on a fresh connection. The list leaves out Assetto Corsa and the truck simulators, whose data stays on the PC. Picked by a PC's settings, Assetto Corsa shows, rests the ports and hides the hint, and the reset sends ResetGameTelemetryGameCommand: Auto-Detect and port 20777" });

        // -- More --
        B.step("More");
        if (!more().classList.contains("expanded")) {
            B.click(q(".fold-head", more()), "More");
            await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");
        }
        await setByTyping(W.port, "GameTelemetryPort", 20778);
        await resetTo(W.port, "GameTelemetryPort", PORT);
        out.records.push({ line: 1134, check: "Game Telemetry Port typed sets GameTelemetryPort, read on a fresh connection, and its reset sends ResetGameTelemetryPortCommand: 20777" });
        await setByTyping(W.forward, "GameTelemetryForwardPort", 20800);
        await resetTo(W.forward, "GameTelemetryForwardPort", 0);
        out.records.push({ line: 1143, check: "Forward to Port typed sets GameTelemetryForwardPort, read on a fresh connection, and its reset sends ResetGameTelemetryForwardPortCommand: 0" });
        await setByTyping(W.speed, "GameTelemetryFullSpeed", 250);
        await resetTo(W.speed, "GameTelemetryFullSpeed", 300);
        out.records.push({ line: 1152, check: "Full Speed typed sets GameTelemetryFullSpeed, read on a fresh connection, and its reset sends ResetGameTelemetryFullSpeedCommand: 300" });
        await pageSwitch(false);

        // -- The note's link --
        B.step("the Devices link");
        var link = q(".ex-note .ex-inline-link", page());
        if (!link || link.textContent !== "Devices" || link.parentNode.textContent.indexOf("The values are the Game Telemetry row on Devices.") !== 0)
            throw new Error("the note or its link differs from PadForge's");
        await realClick(link, "the Devices link");
        await B.waitFor(function () { return location.hash.indexOf("#/devices") === 0 && shows(q("#page-devices")); }, 8000, "the Devices page");
        out.records.push({ line: 1175, check: "the note's Devices link opens the Devices page (DevicesLink_Click)" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        // The page's copy can trail the box's by a send, so the values go
        // back after a pause, each whether or not it reads changed.
        try {
            await B.sleep(1000);
            var d = e();
            if (d && e0) {
                var auto = option(e0.format);
                if (auto) M.set(d, "SelectedGameTelemetryOption", auto);
                M.set(d, "GameTelemetryPort", e0.port);
                M.set(d, "GameTelemetryForwardPort", e0.forward);
                M.set(d, "GameTelemetryFullSpeed", e0.speed);
                M.set(d, "EnableGameTelemetry", e0.on);
            }
        } catch (e2) { }
    }
    return out;
})()
