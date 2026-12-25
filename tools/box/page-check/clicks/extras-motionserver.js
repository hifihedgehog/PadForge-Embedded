// Checks Motion Server's tile and page (Views/ExtrasPage.xaml 457 and
// 1623-1690 at bb59658c8) through the page on a box whose motion server
// is off at its default port.
//
// - The tile under Send It Elsewhere: its words, its switch, its foot and
//   its light read the box's Dashboard. Its switch pressed with the mouse
//   turns the server on and off.
// - The tile's face opens the page, and the crumb and Alt+Left go back to
//   the catalog, the focus on the tile.
// - The head's line with its tooltip. The page's switch shows On or Off and
//   turns the server on and off, and its reset turns it off. The status
//   card shows the box's DsuServerStatus, its flame lit while the server
//   runs and cold while it is off, and the hint with its tooltip.
// - Under More: the port typed, which moves the server, and its reset.
//
// PadForge's server answers on 127.0.0.1 alone (DsuMotionServer.cs 154).
// The box's answers on every address, and the
// hint names the box's own address in numbers in 127.0.0.1's place, also
// where the page was opened by the box's name (pages/extras.js). This script reads no motion: dsu-client.py reads it
// from another board. The script puts back each value it changed. Restore
// the board's settings after the run all the same.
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
        listening: "Listening on port {0}", // 91
        send: "Send It Elsewhere", // 442
        line: "Send controller motion to emulators.", // 450
        pageLine: "Send controller motion to emulators that read a DSU motion source.", // 467
        hint: served("Extras_StatusHint_MotionServer", "In an emulator on this PC, add a motion source at 127.0.0.1 and this port."), // 470
        name: "Motion Server", // 799
        description: "DSU/CemuHook Motion Provider protocol server for gyro and accelerometer data.", // 800
        enable: "Enable DSU Motion Server (CemuHook Motion Provider Protocol)", // 801
        portHint: "Port", // 802
        port: "Motion Server Port", // 805
        footer: "Provides gyro and accelerometer data to Cemu, Dolphin, Yuzu, etc." // 806
    };
    var PORT = 26760, MOVED = 26761;
    var e0 = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function fmt(words, a) { return words.replace("{0}", String(a)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="MotionServer"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="MotionServer"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function more() { return q(".ex-more", page()); }
    function switchIn(root, words) { return q('input[aria-label="' + words + '"]', root); }
    function resetOf(words) { return q('button[data-setting-label="' + words + '"]', page()); }
    function statusText() { return q(".ex-status-card .ex-status-text", page()); }
    function flameIs(heat) {
        var f = q(".ex-status-card .ex-flame .flame", page());
        if (!f) return false;
        var lit = f.classList.contains("lit"), cooling = f.classList.contains("cooling");
        return heat === "lit" ? lit : heat === "cooling" ? cooling : !lit && !cooling;
    }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function fresh(prop) { var f = await B.fresh(); return f.get(e().$id, prop); }
    // The server running or stopped, and the page drawn for it.
    async function running(on) {
        await B.waitFor(function () { return e().IsDsuServerRunning === on; }, 20000, "the server " + (on ? "to run" : "to stop"));
        if (!page() || !shows(page())) return;
        await B.waitFor(function () {
            return statusText().textContent === str(e().DsuServerStatus) && flameIs(on ? "lit" : "cold");
        }, 10000, "the page drawn for the server " + (on ? "running" : "stopped"));
        await B.sleep(300);
    }
    async function typePort(box, value) {
        box.focus();
        box.value = String(value);
        box.dispatchEvent(new Event("input", { bubbles: true }));
        box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
        box.dispatchEvent(new Event("change", { bubbles: true }));
        box.blur();
    }
    async function pageSwitch(on) {
        var sw = switchIn(q(".ex-page-switch", page()), W.enable), state = q(".ex-sw-state", page());
        await realClick(sw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().EnableDsuMotionServer === on && state.textContent === (on ? W.on : W.off); }, 8000,
            "the page's switch to turn the server " + (on ? "on" : "off"));
        await running(on);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        e0 = { enabled: e().EnableDsuMotionServer, port: e().DsuMotionServerPort };
        if (e0.enabled !== false || e0.port !== PORT) throw new Error("the run starts with the motion server off at port " + PORT);
        await running(false);

        // -- The tile --
        B.step("the tile");
        var t = tile(), group = t.closest(".ex-tiles").previousElementSibling;
        if (!group || group.textContent !== W.send) throw new Error("the tile's group title differs from PadForge's");
        if (q(".ex-tile-title", t).textContent !== W.name || q(".ex-tile-line", t).textContent !== W.line) throw new Error("the tile's words differ");
        function tileReads() {
            var on = e().EnableDsuMotionServer === true, lit = on && e().IsEngineOn === true, s = str(e().DsuServerStatus);
            return switchIn(t, W.enable).checked === on && t.classList.contains("lit") === lit && !q(".ex-action", t)
                && (on && s ? shows(q(".ex-status", t)) && q(".ex-status", t).textContent === s : q(".ex-state", t).textContent === (on ? W.on : W.off));
        }
        if (!tileReads()) throw new Error("the tile does not read the box's Dashboard");
        await realClick(switchIn(t, W.enable).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableDsuMotionServer === true; }, 8000, "the tile's switch to turn the server on");
        await running(true);
        await B.waitFor(tileReads, 5000, "the tile to read the server on");
        if (await fresh("EnableDsuMotionServer") !== true) throw new Error("a fresh connection reads the server off");
        var litOn = t.classList.contains("lit");
        await realClick(switchIn(t, W.enable).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableDsuMotionServer === false; }, 8000, "the tile's switch to turn the server off");
        await running(false);
        await B.waitFor(tileReads, 5000, "the tile to read the server off");
        out.notes.push("the tile reads the box: its switch, its foot, lit " + litOn + " while on");
        out.records.push({ line: 457, check: "the tile under Send It Elsewhere shows PadForge's words, its switch and its foot with the box's DsuServerStatus, and is lit while the server is on and the engine runs. Its switch pressed with the mouse sets EnableDsuMotionServer true, read on a fresh connection, and false, and the server runs and stops" });

        // -- Open and back --
        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "Motion Server's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        if (document.activeElement !== q(".ex-open", tile())) throw new Error("the focus did not go back to the tile");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page again");
        page().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }));
        await B.waitFor(function () { return shows(catalog()); }, 5000, "Alt+Left to show the catalog");
        out.records.push({ line: 1628, check: "the tile's face opens Motion Server's page, and the crumb pressed with the mouse, and Alt+Left, show the catalog again with the focus on the tile" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page");

        // -- The head, the switch, its reset and the status --
        B.step("the page's switch");
        var said = q(".ex-line", page());
        if (said.textContent !== W.pageLine || said.title !== W.description) throw new Error("the head's line or its tooltip differs from PadForge's");
        var hint = q(".ex-status-card .ex-status-hint", page());
        // The box names itself in the answer that the Access Code card reads.
        var own = new URL((await (await fetch("/api/access-code", { credentials: "same-origin", cache: "no-store" })).json()).address).hostname;
        await B.waitFor(function () { return shows(hint) && hint.textContent === W.hint.replace("127.0.0.1", own); }, 8000,
            "the status card's hint to name the box's address");
        if (hint.title !== W.footer) throw new Error("the hint's tooltip differs from PadForge's");
        out.notes.push("the hint names " + (/^[\d.]+$/.test(own) ? "the box's address in numbers" : "the box's name"));
        var sw = switchIn(q(".ex-page-switch", page()), W.enable), state = q(".ex-sw-state", page());
        if (sw.checked || state.textContent !== W.off) throw new Error("the page's switch does not show Off");
        var offWords = statusText().textContent;
        await pageSwitch(true);
        if (statusText().textContent !== fmt(W.listening, PORT)) throw new Error("the status card does not say Listening on port " + PORT);
        await pageSwitch(false);
        out.notes.push("off, the status card said " + JSON.stringify(offWords) + " beside a cold flame. On, it said Listening on port " + PORT + " beside a lit flame");
        out.records.push({ line: 1648, check: "the page's switch shows On or Off and, pressed with the mouse, sets EnableDsuMotionServer true and false, and the server runs and stops" });
        out.records.push({ line: 1663, check: "the status card shows the box's DsuServerStatus, Listening on port 26760 while the server runs, with the flame lit while it runs (IsDsuServerRunning) and cold while it is off, over PadForge's hint with the page's address in 127.0.0.1's place, and its tooltip" });
        await pageSwitch(true);
        await realClick(resetOf(W.enable), "the switch's reset");
        await B.waitFor(function () { return e().EnableDsuMotionServer === false; }, 8000, "the reset to turn the server off");
        await running(false);
        if (await fresh("EnableDsuMotionServer") !== false) throw new Error("a fresh connection reads the server on after the reset");
        out.records.push({ line: 1651, check: "the switch's reset sends ResetSettingCommand EnableDsuMotionServer: false, read on a fresh connection, and the server stops" });

        // -- The port --
        B.step("the port");
        await pageSwitch(true);
        if (!more().classList.contains("expanded")) {
            B.click(q(".fold-head", more()), "More");
            await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");
        }
        var pb = switchIn(more(), W.port);
        if (pb.value !== String(PORT)) throw new Error("the port box reads " + pb.value);
        await typePort(pb, MOVED);
        await B.waitFor(function () { return e().DsuMotionServerPort === MOVED && str(e().DsuServerStatus) === fmt(W.listening, MOVED); }, 20000,
            "the server to run on the typed port");
        await running(true);
        if (statusText().textContent !== fmt(W.listening, MOVED)) throw new Error("the status card does not say the typed port");
        await realClick(resetOf(W.port), "the port's reset");
        await B.waitFor(function () { return e().DsuMotionServerPort === PORT && str(e().DsuServerStatus) === fmt(W.listening, PORT); }, 20000,
            "the reset to move the server back");
        await running(true);
        if (pb.value !== String(PORT)) throw new Error("the port box reads " + pb.value + " after the reset");
        if (await fresh("DsuMotionServerPort") !== PORT) throw new Error("a fresh connection reads another port after the reset");
        out.notes.push("port " + MOVED + " moved the server, the status said so, and the reset gave " + PORT);
        out.records.push({ line: 1679, check: "Motion Server Port typed and entered sets DsuMotionServerPort, and the server runs on that port, which the status says. The reset sends ResetDsuPortCommand: 26760, read on a fresh connection" });
        await pageSwitch(false);
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            var d = e();
            if (d && e0) {
                if (d.DsuMotionServerPort !== e0.port) M.set(d, "DsuMotionServerPort", e0.port);
                if (d.EnableDsuMotionServer !== e0.enabled) M.set(d, "EnableDsuMotionServer", e0.enabled);
            }
        } catch (e2) { }
    }
    return out;
})()
