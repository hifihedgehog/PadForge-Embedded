// Checks Head Tracking's tile and page (Views/ExtrasPage.xaml 424 and
// 794-1046 at bb59658c8) through the page on a box whose head tracking is
// off at its defaults. The run sends OpenTrack's 48-byte poses to the
// box's own port 4242 from the box (the caller starts the sender), so the
// status flame can burn while a pose arrives.
//
// - The tile under More Ways to Play, after Remote Play's: its words, its
//   switch, its foot and its light read the box's Dashboard. Its switch
//   pressed with the mouse turns head tracking on, which starts the UDP
//   input alone, also after a settings file whose last input was a PC's
//   FreeTrack, and off.
// - The tile's face opens the page, and the crumb and Alt+Left go back to
//   the catalog, the focus on the tile.
// - The head's line with its tooltip, the page's switch with its state and
//   its reset (ResetHeadTrackingSourcesCommand). The status card shows the
//   box's HeadTrackingStatus, its flame lit while a pose arrives.
// - Sources: its title's tooltip, the UDP input's switch, which turns the
//   page's switch on and off with it, and reset, the note, and Reset All.
//   Range: the rotation and translation typed, each
//   reset, and Reset All.
// - Under More: the UDP port, resting while the UDP input is off, typed
//   and reset, and the six per-axis ranges typed and reset.
// - The note's Devices link opens the Devices page.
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
        play: "More Ways to Play", // 441
        line: "Look around with a head tracker.", // 446, in the box's words
        pageLine: "Look around with a head tracker while both thumbs stay on the buttons.", // 465, in the box's words
        sources: "Sources", // 475
        udpHint: "OpenTrack and any program that sends OpenTrack\u2019s UDP format.", // 476
        range: "Range", // 477
        axisNote: "Per-Axis Range. Zero follows the range above.", // 478
        resetAll: "Reset All", // 2400
        name: "Head Tracking", // 4713
        udp: "Enable UDP Tracking Input", // 4715
        port: "UDP Port", // 4732
        rotation: "Rotation Range (degrees)", // 4734
        translation: "Translation Range (cm)", // 4736
        axes: "Per-Axis Range" // 4738
    };
    var AXES = [["Yaw", "Yaw", 45], ["Pitch", "Pitch", 46], ["Roll", "Roll", 47],
        ["X", "Lean Left and Right", 101], ["Y", "Rise and Crouch", 102], ["Z", "Lean Forward and Back", 103]]; // 4741-4746
    var PORT = 4242, MOVED = 4243;
    var e0 = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="HeadTracking"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="HeadTracking"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function more() { return q(".ex-more", page()); }
    function inputOf(words, root) { return q('input[aria-label="' + words + '"]', root || page()); }
    function resetOf(words) { return q('button[data-setting-label="' + words + '"]', page()); }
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
    // The flame as the box's two members say: lit while a pose arrives,
    // cooling while an input is on and none does, cold while all are off.
    function flameReads() {
        var on = e().HeadTrackingAnyEnabled === true, live = on && e().IsHeadTrackingReceiving === true;
        return flameIs(live ? "lit" : on ? "cooling" : "cold");
    }
    function settled() { return statusText().textContent === str(e().HeadTrackingStatus) && flameReads(); }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function fresh(prop) { var f = await B.fresh(); return f.get(e().$id, prop); }
    // Types a number and leaves the box, which commits it at once.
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

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        e0 = { any: e().HeadTrackingAnyEnabled, udp: e().HeadTrackingEnabled, ft: e().HeadTrackingFreeTrack, xr: e().HeadTrackingOpenXr,
               last: e().HeadTrackingLastSources, port: e().HeadTrackingUdpPort, rot: e().HeadTrackingRotationRange, tr: e().HeadTrackingTranslationRange,
               axes: AXES.map(function (a) { return e()["HeadTrackingRange" + a[0]]; }) };
        if (e0.any !== false || e0.port !== PORT || e0.rot !== 90 || e0.tr !== 30 || e0.axes.some(function (v) { return v !== 0; }))
            throw new Error("the run starts with head tracking off at its defaults");

        // -- The tile --
        B.step("the tile");
        var t = tile(), grid = t.closest(".ex-tiles"), group = grid.previousElementSibling;
        if (!group || group.textContent !== W.play) throw new Error("the tile's group title differs from PadForge's");
        if (grid.children[2] !== t || grid.children[1].getAttribute("data-key") !== "RemotePlay") throw new Error("the tile does not follow Remote Play's");
        if (q(".ex-tile-title", t).textContent !== W.name || q(".ex-tile-line", t).textContent !== W.line) throw new Error("the tile's words differ");
        function tileReads() {
            var on = e().HeadTrackingAnyEnabled === true, lit = on && e().IsEngineOn === true, s = str(e().HeadTrackingStatus);
            return inputOf(W.name, t).checked === on && t.classList.contains("lit") === lit && !q(".ex-action", t)
                && (on && s ? shows(q(".ex-status", t)) && q(".ex-status", t).textContent === s : q(".ex-state", t).textContent === (on ? W.on : W.off));
        }
        if (!tileReads()) throw new Error("the tile does not read the box's Dashboard");
        // A settings file from a PC can name FreeTrack (2) as the input the
        // switch brings back. The box has UDP (1) alone.
        M.set(e(), "HeadTrackingLastSources", 2);
        for (var asked = Date.now(); await fresh("HeadTrackingLastSources") !== 1;) {
            if (Date.now() - asked > 8000) throw new Error("the switch would bring back " + await fresh("HeadTrackingLastSources") + ", not the UDP input");
            await B.sleep(100);
        }
        await realClick(inputOf(W.name, t).closest("label"), "the tile's switch");
        // The switch's change and the inputs' can reach the page in two
        // sends, so the run waits for the UDP input itself.
        await B.waitFor(function () { return e().HeadTrackingAnyEnabled === true && e().HeadTrackingEnabled === true; }, 8000,
            "the tile's switch to start the UDP input");
        await B.sleep(500);
        var started = { udp: e().HeadTrackingEnabled, ft: e().HeadTrackingFreeTrack, xr: e().HeadTrackingOpenXr };
        if (started.udp !== true || started.ft !== false || started.xr !== false) throw new Error("the switch started UDP " + started.udp + ", FreeTrack " + started.ft + ", OpenXR " + started.xr);
        if (await fresh("HeadTrackingFreeTrack") !== false || await fresh("HeadTrackingOpenXr") !== false) throw new Error("a fresh connection reads an input of a PC on");
        await B.waitFor(tileReads, 8000, "the tile to read head tracking on");
        if (await fresh("HeadTrackingAnyEnabled") !== true) throw new Error("a fresh connection reads head tracking off");
        await realClick(inputOf(W.name, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().HeadTrackingAnyEnabled === false && e().HeadTrackingEnabled === false; }, 8000, "the tile's switch to turn head tracking off");
        await B.waitFor(tileReads, 8000, "the tile to read head tracking off");
        out.notes.push("the tile's switch started UDP " + started.udp + ", FreeTrack " + started.ft + ", OpenXR " + started.xr + ", and turned them off");
        out.records.push({ line: 424, check: "the tile under More Ways to Play, after Remote Play's, shows PadForge's words, its switch and its foot with the box's HeadTrackingStatus. Its switch pressed with the mouse sets HeadTrackingAnyEnabled true, read on a fresh connection, which starts the UDP input, and false" });

        // -- Open and back --
        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "Head Tracking's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        if (document.activeElement !== q(".ex-open", tile())) throw new Error("the focus did not go back to the tile");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page again");
        page().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }));
        await B.waitFor(function () { return shows(catalog()); }, 5000, "Alt+Left to show the catalog");
        out.records.push({ line: 817, check: "the tile's face opens Head Tracking's page, and the crumb pressed with the mouse, and Alt+Left, show the catalog again with the focus on the tile" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()) && settled(); }, 8000, "the page");

        // -- The head, the switch, its reset and the status --
        B.step("the page's switch");
        var said = q(".ex-line", page());
        if (said.textContent !== W.pageLine || said.title.indexOf("Reads a head pose") !== 0) throw new Error("the head's line or its tooltip differs from PadForge's");
        var sw = inputOf(W.name, q(".ex-page-switch", page())), state = q(".ex-sw-state", page());
        if (sw.checked || state.textContent !== W.off || !flameIs("cold")) throw new Error("the page's switch does not show Off beside a cold flame");
        await realClick(sw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().HeadTrackingAnyEnabled === true && e().HeadTrackingEnabled === true && state.textContent === W.on; }, 8000, "the page's switch to turn head tracking on");
        await B.waitFor(function () { return e().IsHeadTrackingReceiving === true; }, 15000, "a pose to arrive");
        await B.waitFor(settled, 8000, "the status card to show the pose arriving");
        var liveWords = statusText().textContent.length > 0;
        if (!flameIs("lit")) throw new Error("the flame is not lit while a pose arrives");
        out.records.push({ line: 837, check: "the page's switch shows On or Off and, pressed with the mouse, sets HeadTrackingAnyEnabled true, which starts the UDP input, and false" });
        out.records.push({ line: 855, check: "the status card shows the box's HeadTrackingStatus, with the flame lit while a pose arrives on the UDP input (IsHeadTrackingReceiving) and cold while head tracking is off" });
        await realClick(resetOf(W.name), "the switch's reset");
        await B.waitFor(function () { return e().HeadTrackingAnyEnabled === false && e().HeadTrackingEnabled === false && e().HeadTrackingFreeTrack === false; }, 8000, "the reset to turn the inputs off");
        await B.waitFor(settled, 8000, "the status card to show head tracking off");
        if (!flameIs("cold")) throw new Error("the flame is not cold while head tracking is off");
        if (await fresh("HeadTrackingAnyEnabled") !== false) throw new Error("a fresh connection reads head tracking on after the reset");
        out.notes.push("a pose on the box's port 4242 lit the flame, the status said " + (liveWords ? "something" : "nothing") + ", and the reset turned every input off");
        out.records.push({ line: 842, check: "the switch's reset sends ResetHeadTrackingSourcesCommand: every input off, read on a fresh connection" });

        // -- Sources --
        B.step("Sources");
        var src = cardOf(W.sources);
        if (!src || q(".ex-card-title", src).title.indexOf("Works with OpenTrack") !== 0) throw new Error("Sources' title or its tooltip differs");
        if (q(".ex-ht-note", src).textContent !== W.udpHint) throw new Error("the UDP input's note differs");
        var udpBox = inputOf(W.udp, src);
        await realClick(udpBox.closest("label"), W.udp);
        await B.waitFor(function () { return e().HeadTrackingEnabled === true && udpBox.checked && q(".ex-page-switch input", page()).checked; }, 8000, "the UDP input on");
        if (await fresh("HeadTrackingEnabled") !== true) throw new Error("a fresh connection reads the UDP input off");
        await realClick(resetOf(W.udp), "the UDP input's reset");
        await B.waitFor(function () { return e().HeadTrackingEnabled === false && !udpBox.checked; }, 8000, "the UDP input's reset");
        out.records.push({ line: 883, check: "Enable UDP Tracking Input pressed with the mouse sets HeadTrackingEnabled true, read on a fresh connection, which turns the page's switch on, and its reset sends ResetHeadTrackingEnabledCommand: false" });
        await realClick(udpBox.closest("label"), W.udp);
        await B.waitFor(function () { return e().HeadTrackingEnabled === true && sw.checked; }, 8000, "the UDP input on again");
        // The one input off is head tracking off.
        await realClick(udpBox.closest("label"), W.udp);
        await B.waitFor(function () { return e().HeadTrackingAnyEnabled === false && !udpBox.checked && !sw.checked && state.textContent === W.off; }, 8000, "the UDP input to turn the page's switch off with it");
        if (await fresh("HeadTrackingAnyEnabled") !== false) throw new Error("a fresh connection reads head tracking on with its one input off");
        out.records.push({ line: 883, check: "Enable UDP Tracking Input pressed off turns the page's switch off, since it is the box's one input" });
        await realClick(udpBox.closest("label"), W.udp);
        await B.waitFor(function () { return e().HeadTrackingEnabled === true; }, 8000, "the UDP input on a third time");
        var all = q(".reset-all", src);
        if (all.textContent !== W.resetAll || all.title !== "Reset " + W.sources) throw new Error("Sources' Reset All or its tooltip differs");
        await realClick(all, "Sources' Reset All");
        await B.waitFor(function () { return e().HeadTrackingEnabled === false && e().HeadTrackingAnyEnabled === false; }, 8000, "Sources' Reset All");
        out.records.push({ line: 872, check: "Sources' Reset All, with Reset Sources as its tooltip, sends ResetHeadTrackingSourcesCommand: every input off" });

        // -- Range --
        B.step("Range");
        await setByTyping(W.rotation, "HeadTrackingRotationRange", 120);
        await resetTo(W.rotation, "HeadTrackingRotationRange", 90);
        out.records.push({ line: 931, check: "Rotation Range typed sets HeadTrackingRotationRange when the box loses the focus, read on a fresh connection, and its reset sends ResetHeadTrackingRotationRangeCommand: 90" });
        await setByTyping(W.translation, "HeadTrackingTranslationRange", 45);
        await resetTo(W.translation, "HeadTrackingTranslationRange", 30);
        out.records.push({ line: 940, check: "Translation Range typed sets HeadTrackingTranslationRange when the box loses the focus, read on a fresh connection, and its reset sends ResetHeadTrackingTranslationRangeCommand: 30" });
        await setByTyping(W.rotation, "HeadTrackingRotationRange", 100);
        await setByTyping(W.translation, "HeadTrackingTranslationRange", 40);
        var rangeAll = q(".reset-all", cardOf(W.range));
        if (rangeAll.title !== "Reset " + W.range) throw new Error("Range's Reset All's tooltip differs");
        await realClick(rangeAll, "Range's Reset All");
        await B.waitFor(function () { return e().HeadTrackingRotationRange === 90 && e().HeadTrackingTranslationRange === 30; }, 8000, "Range's Reset All");
        out.records.push({ line: 920, check: "Range's Reset All, with Reset Range as its tooltip, sends ResetHeadTrackingRangesCommand: the rotation back to 90 and the translation to 30" });

        // -- More: the port and the axes --
        B.step("More");
        if (!more().classList.contains("expanded")) {
            B.click(q(".fold-head", more()), "More");
            await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");
        }
        if (q(".fold-hint", more()).textContent !== W.port + ", " + W.axes) throw new Error("More's hint differs");
        var portBox = inputOf(W.port);
        if (!portBox.disabled || !resetOf(W.port).disabled) throw new Error("the UDP port does not rest while the UDP input is off");
        await realClick(udpBox.closest("label"), W.udp);
        await B.waitFor(function () { return e().HeadTrackingEnabled === true && !portBox.disabled; }, 8000, "the UDP port to wake");
        await setByTyping(W.port, "HeadTrackingUdpPort", MOVED);
        // The box's user may open no port below 1024.
        await typeNumber(portBox, 1023);
        await B.waitFor(function () { return e().HeadTrackingUdpPort === 1024 && portBox.value === "1024"; }, 8000, "a port below 1024 to become 1024");
        await resetTo(W.port, "HeadTrackingUdpPort", PORT);
        await realClick(udpBox.closest("label"), W.udp);
        await B.waitFor(function () { return e().HeadTrackingEnabled === false && portBox.disabled; }, 8000, "the UDP port to rest again");
        out.records.push({ line: 967, check: "UDP Port rests while the UDP input is off and wakes with it. Typed, it sets HeadTrackingUdpPort, read on a fresh connection, and its reset sends ResetHeadTrackingPortCommand: 4242" });
        if (q(".ex-ht-axis-note", more()).textContent !== W.axisNote) throw new Error("the per-axis note differs");
        var axisLines = { Yaw: 991, Pitch: 999, Roll: 1007, X: 1015, Y: 1023, Z: 1031 };
        for (var i = 0; i < AXES.length; i++) {
            var a = AXES[i];
            await setByTyping(a[1], "HeadTrackingRange" + a[0], a[2]);
            await resetTo(a[1], "HeadTrackingRange" + a[0], 0);
            out.records.push({ line: axisLines[a[0]], check: a[1] + " typed sets HeadTrackingRange" + a[0] + ", read on a fresh connection, and its reset sends ResetHeadTrackingRange" + a[0] + "Command: 0" });
        }

        // -- The note's link --
        B.step("the Devices link");
        var link = q(".ex-note .ex-inline-link", page());
        if (!link || link.textContent !== "Devices" || link.parentNode.textContent.indexOf("The head pose is the Head Tracker row on Devices.") !== 0)
            throw new Error("the note or its link differs from PadForge's");
        await realClick(link, "the Devices link");
        await B.waitFor(function () { return location.hash.indexOf("#/devices") === 0 && shows(q("#page-devices")); }, 8000, "the Devices page");
        out.records.push({ line: 1044, check: "the note's Devices link opens the Devices page (DevicesLink_Click)" });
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
                AXES.forEach(function (a, k) { M.set(d, "HeadTrackingRange" + a[0], e0.axes[k]); });
                M.set(d, "HeadTrackingRotationRange", e0.rot);
                M.set(d, "HeadTrackingTranslationRange", e0.tr);
                M.set(d, "HeadTrackingUdpPort", e0.port);
                M.set(d, "HeadTrackingOpenXr", e0.xr);
                M.set(d, "HeadTrackingFreeTrack", e0.ft);
                M.set(d, "HeadTrackingEnabled", e0.udp);
                M.set(d, "HeadTrackingLastSources", e0.last);
            }
        } catch (e2) { }
    }
    return out;
})()
