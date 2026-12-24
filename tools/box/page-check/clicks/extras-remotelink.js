// Checks Remote Link's tile and page (Views/ExtrasPage.xaml 450 and
// 1357-1622 at bb59658c8) through the page on a box whose Remote Link
// listens.
//
// - The tile under Send It Elsewhere: its words, its switch, its foot and
//   its light read the box's Dashboard. Its switch pressed with the mouse
//   turns Remote Link off and on.
// - The tile's face opens the page, and the crumb and Alt+Left go back to
//   the catalog, the focus on the tile.
// - The page's switch shows On or Off and turns the server off and on, and
//   its reset turns it off. The status card shows the box's
//   RemoteLinkStatus, its flame lit while the server listens and cold
//   while it is off.
// - Paired PCs with none: the line that says so, and Revoke All hidden.
// - Pair Another PC lists every PadForge PC the box hears on its network,
//   and this run puts none there. PadForge empties that list when the
//   server stops (InputService.StopRemoteLink), so the line for no PC
//   nearby is read then. While the server listens the card must read as
//   the box's list does: a row for each PC with its name, its address and
//   Pair, or the line again where nothing is heard.
// - This PC's Code with Copy, which the script catches. The script never
//   prints the code.
// - Under More: Auto-Reconnect and its reset. The port typed, which moves
//   the server, and its reset. The pairing identity picked as Portable: No
//   Password, with its hint and PadForge's status, then its reset back to
//   Secure, which protects the same key again on the box. Connect by
//   Address typed as a closed port on the box itself, and Pair / Connect,
//   which dials it and says the connect failed.
//
// A paired PC needs a second PadForge that may be paired, so its rows (1415
// and 1471-1507) and a press of Pair are not run here. The notes give
// booleans, numbers and PadForge's words, never the code, and of a PC the
// box hears its count alone. The script puts back each value it changed.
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
        copy: "Copy", // 71
        on: "On", // 77
        off: "Off", // 78
        stopped: "Stopped", // 85
        send: "Send It Elsewhere", // 442
        line: served("Extras_Tile_RemoteLink", "Drive the virtual controllers on another PC."), // 449
        noPaired: served("Extras_RemoteLink_NoPaired", "No paired PCs."), // 514
        noNearby: served("Extras_RemoteLink_NoNearby", "No unpaired PCs nearby."), // 516
        port: "Remote Link Port", // 804
        name: "Remote Link", // 1051
        enable: "Enable Remote Link Server", // 1053
        connect: "Connect by Address", // 1055
        pair: "Pair",
        go: "Pair / Connect", // 1056
        identity: "Pairing Identity", // 4440
        secure: served("RemoteLink_IdentityModeSecure", "Secure: This PC Only"), // 4462
        password: "Portable: Password Protected", // 4465
        open: "Portable: No Password", // 4468
        hintOpen: "Your identity travels on this drive with no prompt. Anyone holding the drive can use it, so keep it safe.", // 4474
        // Secure's hint less its aside on Windows accounts (pages/extras.js), 4477.
        hintSecure: served("RemoteLink_IdentityHintSecure", "Locked to this PC. Can\u2019t be moved to another machine."),
        updated: "Identity protection updated.", // 4501
        failed: "Connect failed: {0}", // 4529
        listening: "Listening on {0}", // 4520
        auto: "Auto-Reconnect", // 4519
        myCode: served("Dashboard_RemoteLinkMyCode", "This PC\u2019s Code") // 5517
    };
    // The port the run moves the server to skips 27501, PadForge's LAN
    // discovery port (LinkDiscovery.cs 33), whose socket binds it with
    // ReuseAddress (74-77): on the box that socket then takes the address
    // probe's answers, and no code comes.
    var PORT = 27500, MOVED = 27502, HOST = "127.0.0.1", CLOSED = 1;
    var copies = [];
    var ownExec = document.execCommand, clip = navigator.clipboard, ownWrite = clip && clip.writeText, ownRead = clip && clip.readText;
    var e0 = null, status = null;
    // Whether the box has heard a PC on its network while the server ran.
    var heard = false;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function rl() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function fmt(words, a, b) { return words.replace("{0}", String(a)).replace("{1}", String(b)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="RemoteLink"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="RemoteLink"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function more() { return q(".ex-more", page()); }
    function switchIn(root, words) { return q('input[aria-label="' + words + '"]', root); }
    function resetOf(words) { return q('button[data-setting-label="' + words + '"]', page()); }
    function statusText() { return q(".ex-status-card .ex-status-text", page()); }
    function flame() { return q(".ex-status-card .ex-flame", page()); }
    function codeText() { return q(".ex-pair .ex-code", page()); }
    // Pair Another PC against the box's list of the PCs it hears.
    function nearReads() {
        var card = q(".ex-pair", page()), none = q(".ex-none", card), box = q(".ex-nearby", card);
        var pcs = (rl().NearbyUnpaired || []).filter(Boolean), rows = qa(".ex-near", box);
        if (rl().HasNearbyUnpaired !== (pcs.length > 0)) return false;
        if (!pcs.length) return shows(none) && none.textContent === W.noNearby && !shows(box) && !rows.length;
        return shows(box) && !shows(none) && rows.length === pcs.length && rows.every(function (r, i) {
            var pc = pcs[i], b = q(".ex-near-button", r);
            return pc.CanPair === true && shows(r) && q(".ex-near-name", r).textContent === str(pc.DisplayName)
                && q(".ex-near-host", r).textContent === str(pc.HostPort) && b.textContent === W.pair && !b.disabled;
        });
    }
    // A PC on the network says every two seconds that it is there
    // (LinkDiscovery), so one that is there is heard within the wait.
    async function hears(ms) {
        try { await B.waitFor(function () { return rl().HasNearbyUnpaired === true; }, ms, "a PC nearby"); return true; }
        catch (err) { return false; }
    }
    // The status flame's heat (icons.js flame): lit, cooling, or cold,
    // which is the flame with neither.
    function flameIs(heat) {
        var f = q(".flame", flame());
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
    async function fresh(obj, prop) { var f = await B.fresh(); return f.get(obj.$id, prop); }
    // The server listening or stopped, its code minted or gone, and the
    // page drawn for it, so a press below the Pair card does not span the
    // code's row coming or going.
    async function running(on) {
        await B.waitFor(function () { return e().IsRemoteLinkRunning === on; }, 20000, "the server " + (on ? "to listen" : "to stop"));
        await B.waitFor(function () { return (e().HasRemoteLinkMyCode === true) === on; }, 60000, on ? "this PC's code" : "the code to go");
        if (!page() || !shows(page())) return;
        await B.waitFor(function () {
            return statusText().textContent === str(e().RemoteLinkStatus) && shows(codeText()) === on
                && flameIs(on ? "lit" : "cold");
        }, 10000, "the page drawn for the server " + (on ? "listening" : "stopped"));
        // The row of a PC heard before comes back after each start and moves
        // what stands under it, so it is waited for as well.
        if (on && heard) await hears(5000);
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
        var psw = switchIn(q(".ex-page-switch", page()), W.enable), state = q(".ex-sw-state", page());
        await realClick(psw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().EnableRemoteLink === on && state.textContent === (on ? W.on : W.off); }, 8000,
            "the page's switch to turn the server " + (on ? "on" : "off"));
        await running(on);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 340000);
        document.execCommand = function (cmd) {
            if (String(cmd).toLowerCase() === "copy") { var s = window.getSelection(); copies.push(s ? String(s) : ""); return true; }
            return ownExec.apply(document, arguments);
        };
        if (clip) {
            clip.writeText = function (t) { copies.push(String(t)); return Promise.resolve(); };
            clip.readText = function () { return Promise.resolve(""); };
        }
        await B.waitFor(function () { return e() && e().$id !== undefined && rl() && rl().$id !== undefined && tile(); }, 20000,
            "the box's Dashboard, its Settings and the tile");
        e0 = { enabled: e().EnableRemoteLink, auto: e().AutoReconnect, port: e().RemoteLinkPort, host: str(e().RemoteLinkConnectHost),
               mode: rl().IdentityProtectionModeIndex };
        if (e0.enabled !== true || e0.mode !== 0 || e0.auto !== true)
            throw new Error("the run starts with Remote Link on, Auto-Reconnect on and the Secure identity");
        // The run starts at PadForge's own port. The clean-up puts back
        // another one that the box was set to.
        if (e0.port !== PORT) {
            M.set(e(), "RemoteLinkPort", PORT);
            await B.waitFor(function () { return e().RemoteLinkPort === PORT && str(e().RemoteLinkStatus) === fmt(W.listening, PORT); }, 20000,
                "the server to listen on port " + PORT);
        }
        await running(true);

        // -- The tile --
        B.step("the tile");
        var t = tile(), group = t.closest(".ex-tiles").previousElementSibling;
        if (!group || group.textContent !== W.send) throw new Error("the tile's group title differs from PadForge's");
        if (q(".ex-tile-title", t).textContent !== W.name || q(".ex-tile-line", t).textContent !== W.line) throw new Error("the tile's words differ");
        function tileReads() {
            var on = e().EnableRemoteLink === true, lit = on && e().IsEngineOn === true, s = str(e().RemoteLinkStatus);
            return switchIn(t, W.enable).checked === on && t.classList.contains("lit") === lit && !q(".ex-action", t)
                && (on && s ? shows(q(".ex-status", t)) && q(".ex-status", t).textContent === s : q(".ex-state", t).textContent === (on ? W.on : W.off));
        }
        if (!tileReads()) throw new Error("the tile does not read the box's Dashboard");
        await realClick(switchIn(t, W.enable).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableRemoteLink === false; }, 8000, "the tile's switch to turn Remote Link off");
        await running(false);
        await B.waitFor(tileReads, 5000, "the tile to read Remote Link off");
        if (await fresh(e(), "EnableRemoteLink") !== false) throw new Error("a fresh connection reads Remote Link on");
        await realClick(switchIn(t, W.enable).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableRemoteLink === true; }, 8000, "the tile's switch to turn Remote Link on");
        await running(true);
        await B.waitFor(tileReads, 5000, "the tile to read Remote Link on");
        out.notes.push("the tile reads the box: its switch, its foot with the status " + (str(e().RemoteLinkStatus) === fmt(W.listening, PORT) ? "Listening on " + PORT : "in other words") +
            ", lit " + t.classList.contains("lit"));
        out.records.push({ line: 450, check: "the tile under Send It Elsewhere shows PadForge's words, its switch and its foot with the box's RemoteLinkStatus, and is lit while Remote Link is on and the engine runs. Its switch pressed with the mouse sets EnableRemoteLink false and true, read on a fresh connection, and the server stops and listens" });

        // -- Open and back --
        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "Remote Link's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        if (document.activeElement !== q(".ex-open", tile())) throw new Error("the focus did not go back to the tile");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page again");
        page().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }));
        await B.waitFor(function () { return shows(catalog()); }, 5000, "Alt+Left to show the catalog");
        out.records.push({ line: 1363, check: "the tile's face opens Remote Link's page, and the crumb pressed with the mouse, and Alt+Left, show the catalog again with the focus on the tile" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page");
        await running(true);

        // -- The page's switch, its reset and the status --
        B.step("the page's switch");
        var psw = switchIn(q(".ex-page-switch", page()), W.enable), state = q(".ex-sw-state", page());
        if (!psw.checked || state.textContent !== W.on) throw new Error("the page's switch does not show On");
        if (statusText().textContent !== fmt(W.listening, PORT)) throw new Error("the status card does not say Listening on " + PORT);
        await pageSwitch(false);
        var stoppedWords = statusText().textContent === W.stopped;
        if (flame().classList.contains("wait")) throw new Error("the flame is gold while Remote Link is off");
        await pageSwitch(true);
        if (statusText().textContent !== fmt(W.listening, PORT)) throw new Error("the status card does not say Listening on " + PORT + " again");
        out.notes.push("off, the status card said Stopped " + stoppedWords + " beside a cold flame. On, it said Listening on " + PORT + " beside a lit flame");
        out.records.push({ line: 1382, check: "the page's switch shows On or Off and, pressed with the mouse, sets EnableRemoteLink false and true, and the server stops and listens" });
        out.records.push({ line: 1400, check: "the status card shows the box's RemoteLinkStatus, Stopped and Listening on the port, with the flame cold while Remote Link is off and lit while the server runs (IsRemoteLinkRunning)" });
        await realClick(resetOf(W.enable), "the switch's reset");
        await B.waitFor(function () { return e().EnableRemoteLink === false; }, 8000, "the reset to turn Remote Link off");
        await running(false);
        if (await fresh(e(), "EnableRemoteLink") !== false) throw new Error("a fresh connection reads Remote Link on after the reset");
        out.records.push({ line: 1386, check: "the switch's reset sends ResetSettingCommand EnableRemoteLink: false, read on a fresh connection, and the server stops" });

        // -- Pair Another PC with none nearby, while the server is stopped --
        B.step("no PC nearby");
        await B.waitFor(function () { return rl().HasNearbyUnpaired === false && nearReads(); }, 5000,
            "Pair Another PC to say that no PC is nearby while the server is stopped");
        M.set(e(), "EnableRemoteLink", true);
        await running(true);

        // -- Paired PCs with none --
        B.step("no paired PC");
        var paired = q(".ex-paired", page());
        if ((rl().TrustedPeers || []).length !== 0) throw new Error("the box has a PC paired, and this run starts with none");
        if (!shows(q(".ex-none", paired)) || q(".ex-none", paired).textContent !== W.noPaired || shows(q(".reset-all", paired)) || shows(q(".ex-peers", paired)))
            throw new Error("Paired PCs with none differs from PadForge's");
        out.notes.push("with no PC paired or nearby, both cards say so and Revoke All is hidden");

        // -- The PCs the box hears on its network --
        B.step("the PCs nearby");
        heard = await hears(5000);
        await B.waitFor(nearReads, 5000, "Pair Another PC to read as the box's list of PCs nearby");
        var others = (rl().NearbyUnpaired || []).length;
        out.notes.push("PCs the box hears on its network: " + others);
        if (others) out.records.push({ line: 1538, check: "each PC the box hears on its network has a row in Pair Another PC with its name, its address and Pair, and the line for none is hidden" });

        // -- This PC's Code --
        B.step("this PC's code");
        if (codeText().textContent !== str(e().RemoteLinkMyCode)) throw new Error("the code differs from the box's");
        var label = codeText().closest(".setting-row").querySelector(".ex-label");
        if (!label || label.textContent !== W.myCode) throw new Error("the code's label differs from PadForge's");
        var nat = q(".ex-pair .ex-warn", page());
        if (shows(nat) !== (str(e().RemoteLinkNatWarning) !== "")) throw new Error("the network's warning shows against the box's");
        copies.length = 0;
        var copy = q(".ex-pair .ex-copy", page());
        if (copy.textContent !== W.copy) throw new Error("Copy's words differ");
        await realClick(copy, W.copy);
        await B.waitFor(function () { return copies.length > 0; }, 5000, "Copy to put the code on the clipboard");
        if (copies.length !== 1 || copies[0] !== str(e().RemoteLinkMyCode)) throw new Error("Copy put other text on the clipboard");
        copies.length = 0;
        out.notes.push("the code shows as the box's, Copy gave the box's code, and the network's warning shows " + shows(nat));
        out.records.push({ line: 1548, check: "This PC's Code shows the box's RemoteLinkMyCode while it has one, and Copy sends CopyRemoteLinkCodeCommand: the page's clipboard gets the box's code" });

        // -- Auto-Reconnect --
        B.step("Auto-Reconnect");
        if (!more().classList.contains("expanded")) {
            B.click(q(".fold-head", more()), "More");
            await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");
        }
        var auto = switchIn(more(), W.auto);
        if (!auto.checked) throw new Error("Auto-Reconnect does not show on");
        await realClick(auto.closest("label"), W.auto);
        await B.waitFor(function () { return e().AutoReconnect === false && !auto.checked; }, 8000, "Auto-Reconnect to turn off");
        if (await fresh(e(), "AutoReconnect") !== false) throw new Error("a fresh connection reads Auto-Reconnect on");
        await realClick(resetOf(W.auto), "Auto-Reconnect's reset");
        await B.waitFor(function () { return e().AutoReconnect === true && auto.checked; }, 8000, "the reset to turn Auto-Reconnect on");
        if (await fresh(e(), "AutoReconnect") !== true) throw new Error("a fresh connection reads Auto-Reconnect off after the reset");
        out.records.push({ line: 1575, check: "Auto-Reconnect pressed with the mouse sets AutoReconnect false, and its reset sends ResetSettingCommand AutoReconnect: true, each read on a fresh connection" });

        // -- The port --
        B.step("the port");
        var pb = switchIn(more(), W.port);
        if (pb.value !== String(PORT)) throw new Error("the port box reads " + pb.value);
        await typePort(pb, MOVED);
        await B.waitFor(function () { return e().RemoteLinkPort === MOVED && str(e().RemoteLinkStatus) === fmt(W.listening, MOVED); }, 20000,
            "the server to listen on the typed port");
        await running(true);
        if (statusText().textContent !== fmt(W.listening, MOVED)) throw new Error("the status card does not say the typed port");
        await realClick(resetOf(W.port), "the port's reset");
        await B.waitFor(function () { return e().RemoteLinkPort === PORT && str(e().RemoteLinkStatus) === fmt(W.listening, PORT); }, 20000,
            "the reset to move the server back");
        await running(true);
        if (pb.value !== String(PORT)) throw new Error("the port box reads " + pb.value + " after the reset");
        if (await fresh(e(), "RemoteLinkPort") !== PORT) throw new Error("a fresh connection reads another port after the reset");
        out.notes.push("port " + MOVED + " moved the server, the status said so, and the reset gave " + PORT);
        out.records.push({ line: 1582, check: "Remote Link Port typed and entered sets RemoteLinkPort, and the server listens on that port, which the status says. The reset sends ResetRemoteLinkPortCommand: 27500, read on a fresh connection" });

        // -- The pairing identity --
        B.step("the pairing identity");
        var combo = q('select[aria-label="' + W.identity + '"]', more());
        var hint = q(".ex-row-note", more());
        var words = Array.prototype.map.call(combo.options, function (o) { return o.textContent; }).join("|");
        if (words !== [W.secure, W.password, W.open].join("|")) throw new Error("the modes' words differ from PadForge's");
        if (B.comboShows(combo) !== W.secure || hint.textContent !== W.hintSecure) throw new Error("the Secure mode and its hint do not show");
        await B.comboPick(combo, function (o) { return o.value === "2"; }, W.identity);
        await B.waitFor(function () {
            return rl().IdentityProtectionModeIndex === 2 && B.comboShows(combo) === W.open && hint.textContent === W.hintOpen
                && str(e().RemoteLinkStatus) === W.updated && statusText().textContent === W.updated;
        }, 10000, "Portable: No Password to protect the identity again");
        if (await fresh(rl(), "IdentityProtectionModeIndex") !== 2) throw new Error("a fresh connection reads another mode");
        // A restart moves the status off the words, so the reset's own
        // words can be seen to come.
        await pageSwitch(false);
        await pageSwitch(true);
        if (statusText().textContent !== fmt(W.listening, PORT)) throw new Error("the status card does not say Listening on " + PORT + " in the open mode");
        await realClick(resetOf(W.identity), "the pairing identity's reset");
        await B.waitFor(function () {
            return rl().IdentityProtectionModeIndex === 0 && B.comboShows(combo) === W.secure && hint.textContent === W.hintSecure
                && str(e().RemoteLinkStatus) === W.updated && statusText().textContent === W.updated;
        }, 10000, "the reset to protect the identity on the box again");
        if (await fresh(rl(), "IdentityProtectionModeIndex") !== 0) throw new Error("a fresh connection reads another mode after the reset");
        out.notes.push("Portable: No Password and the reset to Secure each said Identity protection updated, and the hint followed the mode");
        out.records.push({ line: 1590, check: "Pairing Identity shows PadForge's three modes and the box's IdentityProtectionModeIndex with its hint. Picked with the mouse, Portable: No Password protects the same key again and says so, and the reset sends ResetSettingCommand IdentityProtectionModeIndex: 0, which protects it on the box again and says so, each read on a fresh connection" });

        // -- Connect by Address --
        B.step("connect by address");
        var host = q('input[aria-label="' + W.connect + '"]', more()), go = q(".ex-go", more());
        if (go.textContent !== W.go) throw new Error("Pair / Connect's words differ");
        var target = HOST + ":" + CLOSED;
        await B.typeLive(host, target, W.connect, 20);
        await B.waitFor(function () { return str(e().RemoteLinkConnectHost) === target; }, 8000, "the typed address to reach the box");
        if (await fresh(e(), "RemoteLinkConnectHost") !== target) throw new Error("a fresh connection reads another address");
        // PadForge says Connecting to the host and port (InputService.cs
        // 14064), then Connect failed with the socket's words (LinkServer.cs
        // 775-778). A closed port on the box itself refuses at once, so both
        // land inside one of the channel's sends, which carries a member's
        // value as it stands then, and the page shows the
        // second, as PadForge's window draws the last of two changes made
        // before its next frame. A refusal shows the box dialed the typed
        // port: at 27500 its own server answers.
        var before = str(e().RemoteLinkStatus);
        status = B.asks(["ConnectToPeerCommand"]);
        await realClick(go, W.go);
        var failedLead = W.failed.replace("{0}", "");
        await B.waitFor(function () { return str(e().RemoteLinkStatus).indexOf(failedLead) === 0; }, 20000, "the connect to fail");
        var sent = status.stop();
        status = null;
        if (sent.length !== 1 || sent[0].id !== e().$id) throw new Error("Pair / Connect sent ConnectToPeerCommand " + sent.length + " times");
        if (before.indexOf(failedLead) === 0) throw new Error("the status said Connect failed before the press");
        await B.waitFor(function () { return statusText().textContent === str(e().RemoteLinkStatus); }, 5000, "the status card to say the connect failed");
        if (e().IsRemoteLinkRunning !== true) throw new Error("the server stopped after the failed connect");
        out.notes.push("Pair / Connect sent its command once, the status said Connect failed, refused " +
            /refused/i.test(str(e().RemoteLinkStatus)) + ", and the server kept listening");
        await B.typeThenLeave(host, "", W.connect);
        await B.waitFor(function () { return str(e().RemoteLinkConnectHost) === ""; }, 8000, "the address cleared");
        out.records.push({ line: 1605, check: "Connect by Address typed sets RemoteLinkConnectHost, read on a fresh connection, and Pair / Connect sends ConnectToPeerCommand: the box dials the typed host and port, and for a closed port on the box itself the status says Connect failed while the server keeps listening" });
        out.skipped.push({ line: 1415, why: "Revoke All shows only while a PC is paired, which needs a second PadForge" });
        out.skipped.push({ line: 1471, why: "a paired PC's row needs a second PadForge" });
        out.skipped.push({ line: 1538, why: "a press of Pair on a nearby PC's row needs a second PadForge that may be paired" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (status) { try { status.stop(); } catch (e1) { } }
        document.execCommand = ownExec;
        if (clip) { clip.writeText = ownWrite; clip.readText = ownRead; }
        try {
            var d = e(), s = rl();
            if (d && e0) {
                if (s && s.IdentityProtectionModeIndex !== e0.mode) M.set(s, "IdentityProtectionModeIndex", e0.mode);
                if (str(d.RemoteLinkConnectHost) !== e0.host) M.set(d, "RemoteLinkConnectHost", e0.host);
                if (d.AutoReconnect !== e0.auto) M.set(d, "AutoReconnect", e0.auto);
                if (d.RemoteLinkPort !== e0.port) M.set(d, "RemoteLinkPort", e0.port);
                if (d.EnableRemoteLink !== e0.enabled) M.set(d, "EnableRemoteLink", e0.enabled);
            }
        } catch (e2) { }
    }
    return out;
})()
