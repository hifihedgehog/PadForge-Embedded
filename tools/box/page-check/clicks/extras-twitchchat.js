// Checks Twitch Chat's tile and page (Views/ExtrasPage.xaml 438 and
// 1178-1355 at bb59658c8) through the page on a box whose Twitch Chat is
// off with no channel.
//
// - The tile under More Ways to Play, after Game Telemetry's: its words,
//   its switch, its foot and its light read the box's Dashboard. Its
//   switch pressed with the mouse turns the chat on and off.
// - The tile's face opens the page, and the crumb and Alt+Left go back to
//   the catalog, the focus on the tile.
// - The page's switch with its state and its reset. Who Approves !claim
//   picked and reset. The channel typed, which opens the row: PadForge
//   joins that channel's chat without signing in (TwitchChatClient.cs
//   144-178 and 315-317). The run types a made-up name no one streams on,
//   whose JOIN Twitch drops without a word, so the row reads no chat
//   (164-170) and the flame waits. The flame burning while a chat is read
//   needs a live channel and is not run here.
// - While You Are Live: Pause and Resume, Skip, Clear Line and End Claim
//   pressed with the mouse while the row is open.
// - Picture for Your Broadcast: why there is none while the plain address
//   is off, then, with the Web Controller and its plain address on, the
//   address and Copy Address, which the script catches. The address holds
//   the plain address's access code, so the notes give booleans only.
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
        line: "Let viewers press buttons by typing in chat.", // 448
        copy: "Copy Address", // 500
        name: "Twitch Chat", // 6229
        enable: "Read Twitch Chat", // 6231
        channel: "Channel", // 6232
        approval: "Who Approves !claim", // 6234
        moderators: "You and Your Moderators", // 6237
        streamer: "Only You", // 6236
        pause: "Pause", // 6239
        resume: "Resume", // 6240
        skip: "Skip", // 6242
        clear: "Clear Line", // 6244
        endClaim: "End Claim", // 6246
        displayOff: "The picture needs the Web Controller and its plain HTTP address." // 6255, its start
    };
    // The main address moves off the port the box's page holds, 8080 on a
    // box from before the page moved to 8088, and off 8081, the
    // plain address's own default port.
    var CHANNEL = "qv93tzx81bx", WEB_PORT = 8082;
    var copies = [];
    var ownExec = document.execCommand, clip = navigator.clipboard, ownWrite = clip && clip.writeText, ownRead = clip && clip.readText;
    var e0 = null, sent = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="TwitchChat"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="TwitchChat"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function inputOf(words, root) { return q('input[aria-label="' + words + '"]', root || page()); }
    function resetOf(words) { return q('button[data-setting-label="' + words + '"]', page()); }
    function buttonOf(words) { return qa(".ex-tw-live button", page()).filter(function (b) { return b.textContent === words; })[0]; }
    function statusText() { return q(".ex-status-card .ex-status-text", page()); }
    function flameIs(heat) {
        var f = q(".ex-status-card .ex-flame .flame", page());
        if (!f) return false;
        var lit = f.classList.contains("lit"), cooling = f.classList.contains("cooling");
        return heat === "lit" ? lit : heat === "cooling" ? cooling : !lit && !cooling;
    }
    function flameReads() {
        var on = e().EnableTwitchChat === true, live = on && e().IsTwitchChatRunning === true && e().TwitchChatPaused !== true;
        return flameIs(live ? "lit" : on ? "cooling" : "cold");
    }
    function settled() { return statusText().textContent === str(e().TwitchChatStatus) && flameReads(); }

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
        await B.waitFor(function () { return e().EnableTwitchChat === on && state.textContent === (on ? W.on : W.off); }, 8000,
            "the page's switch to turn the chat " + (on ? "on" : "off"));
        await B.waitFor(settled, 10000, "the status card for the chat " + (on ? "on" : "off"));
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        document.execCommand = function (cmd) {
            if (String(cmd).toLowerCase() === "copy") { var s = window.getSelection(); copies.push(s ? String(s) : ""); return true; }
            return ownExec.apply(document, arguments);
        };
        if (clip) {
            clip.writeText = function (t) { copies.push(String(t)); return Promise.resolve(); };
            clip.readText = function () { return Promise.resolve(""); };
        }
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        e0 = { on: e().EnableTwitchChat, channel: str(e().TwitchChatChannel), approval: e().TwitchChatClaimApprovalIndex, paused: e().TwitchChatPaused,
               web: e().EnableWebController, webPort: e().WebControllerPort, plain: e().EnableWebControllerPlainHttp };
        if (e0.on !== false || e0.channel !== "" || e0.paused === true) throw new Error("the run starts with the chat off and no channel");
        if (e0.web === true || e0.plain === true) throw new Error("the run starts with the Web Controller off");

        // -- The tile --
        B.step("the tile");
        var t = tile(), grid = t.closest(".ex-tiles"), group = grid.previousElementSibling;
        if (!group || group.textContent !== W.play) throw new Error("the tile's group title differs from PadForge's");
        if (grid.children[3] !== t || grid.children[2].getAttribute("data-key") !== "GameTelemetry") throw new Error("the tile does not follow Game Telemetry's");
        if (q(".ex-tile-title", t).textContent !== W.name || q(".ex-tile-line", t).textContent !== W.line) throw new Error("the tile's words differ");
        function tileReads() {
            var on = e().EnableTwitchChat === true, lit = on && e().IsEngineOn === true, s = str(e().TwitchChatStatus);
            return inputOf(W.enable, t).checked === on && t.classList.contains("lit") === lit && !q(".ex-action", t)
                && (on && s ? shows(q(".ex-status", t)) && q(".ex-status", t).textContent === s : q(".ex-state", t).textContent === (on ? W.on : W.off));
        }
        if (!tileReads()) throw new Error("the tile does not read the box's Dashboard");
        await realClick(inputOf(W.enable, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableTwitchChat === true; }, 8000, "the tile's switch to turn the chat on");
        await B.waitFor(tileReads, 8000, "the tile to read the chat on");
        if (await fresh("EnableTwitchChat") !== true) throw new Error("a fresh connection reads the chat off");
        await realClick(inputOf(W.enable, t).closest("label"), "the tile's switch");
        await B.waitFor(function () { return e().EnableTwitchChat === false; }, 8000, "the tile's switch to turn the chat off");
        await B.waitFor(tileReads, 8000, "the tile to read the chat off");
        out.records.push({ line: 438, check: "the tile under More Ways to Play, after Game Telemetry's, shows PadForge's words, its switch and its foot with the box's TwitchChatStatus. Its switch pressed with the mouse sets EnableTwitchChat true, read on a fresh connection, and false" });

        // -- Open and back --
        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "Twitch Chat's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        if (document.activeElement !== q(".ex-open", tile())) throw new Error("the focus did not go back to the tile");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the page again");
        page().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", code: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }));
        await B.waitFor(function () { return shows(catalog()); }, 5000, "Alt+Left to show the catalog");
        out.records.push({ line: 1195, check: "the tile's face opens Twitch Chat's page, and the crumb pressed with the mouse, and Alt+Left, show the catalog again with the focus on the tile" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()) && settled(); }, 8000, "the page");

        // -- The switch and its reset --
        B.step("the page's switch");
        if (!inputOf(W.channel).disabled || !q('select[aria-label="' + W.approval + '"]', page()).disabled) throw new Error("the channel and the approval do not rest while the chat is off");
        if (!buttonOf(W.pause).disabled) throw new Error("Pause does not rest while the row is closed");
        await pageSwitch(true);
        if (!flameIs("cooling")) throw new Error("the flame does not wait while there is no channel");
        if (inputOf(W.channel).disabled) throw new Error("the channel still rests while the chat is on");
        var noChannel = statusText().textContent;
        await pageSwitch(false);
        out.records.push({ line: 1214, check: "the page's switch shows On or Off and, pressed with the mouse, sets EnableTwitchChat true and false, and the channel and the approval wake and rest with it" });
        await pageSwitch(true);
        await realClick(resetOf(W.enable), "the switch's reset");
        await B.waitFor(function () { return e().EnableTwitchChat === false; }, 8000, "the reset to turn the chat off");
        if (await fresh("EnableTwitchChat") !== false) throw new Error("a fresh connection reads the chat on after the reset");
        out.records.push({ line: 1218, check: "the switch's reset sends ResetSettingCommand EnableTwitchChat: false, read on a fresh connection" });

        // -- Who approves --
        B.step("who approves");
        await pageSwitch(true);
        var approval = q('select[aria-label="' + W.approval + '"]', page());
        await B.comboPick(approval, function (o) { return o.textContent === W.moderators; }, W.approval);
        await B.waitFor(function () { return e().TwitchChatClaimApprovalIndex === 1 && B.comboShows(approval) === W.moderators; }, 8000, "the approval picked");
        if (await fresh("TwitchChatClaimApprovalIndex") !== 1) throw new Error("a fresh connection reads another approval");
        await realClick(resetOf(W.approval), "the approval's reset");
        await B.waitFor(function () { return e().TwitchChatClaimApprovalIndex === 0 && B.comboShows(approval) === W.streamer; }, 8000, "the approval's reset");
        out.records.push({ line: 1263, check: "Who Approves !claim picked with the mouse sets TwitchChatClaimApprovalIndex, read on a fresh connection, and its reset sends ResetSettingCommand TwitchChatClaimApprovalIndex: Only You" });

        // -- The channel and the flame --
        B.step("the channel");
        await B.typeLive(inputOf(W.channel), CHANNEL, W.channel, 30);
        await B.waitFor(function () { return str(e().TwitchChatChannel) === CHANNEL; }, 8000, "the channel to reach the box a second after the last key");
        if (await fresh("TwitchChatChannel") !== CHANNEL) throw new Error("a fresh connection reads another channel");
        await B.waitFor(function () { return e().IsTwitchChatOpen === true; }, 15000, "the row to open on the channel");
        await B.waitFor(function () { return settled() && statusText().textContent !== noChannel; }, 15000, "the status card to show the open row");
        if (!flameIs("cooling") || e().IsTwitchChatRunning === true) throw new Error("the flame does not wait while no chat is read");
        out.notes.push("with no channel the flame waited and the status said " + (noChannel ? "something" : "nothing") +
            "; the made-up channel opened the row, whose status moved on while the flame waited");
        out.records.push({ line: 1254, check: "Channel typed sets TwitchChatChannel a second after the last key, read on a fresh connection, and the row opens on it (IsTwitchChatOpen)" });
        out.records.push({ line: 1230, check: "the status card shows the box's TwitchChatStatus, with the flame waiting while the chat is on with no channel, with no chat read and while paused, and cold while it is off. Not run: the flame lit while a channel's chat is read, which needs a live channel" });

        // -- While You Are Live --
        B.step("while you are live");
        var pause = buttonOf(W.pause);
        if (!pause || pause.disabled) throw new Error("Pause rests while the row is open");
        await realClick(pause, W.pause);
        await B.waitFor(function () { return e().TwitchChatPaused === true && pause.textContent === W.resume; }, 8000, "Pause to pause the chat");
        await B.waitFor(function () { return settled() && flameIs("cooling"); }, 10000, "the flame to wait while paused");
        await realClick(pause, W.resume);
        await B.waitFor(function () { return e().TwitchChatPaused === false && pause.textContent === W.pause; }, 8000, "Resume to resume the chat");
        await B.waitFor(settled, 10000, "the status card after Resume");
        out.records.push({ line: 1294, check: "Pause pressed with the mouse while the row is open sets TwitchChatPaused through TwitchChatPauseCommand, reads Resume, and the status card shows the pause, and Resume undoes it" });
        sent = B.asks(["TwitchChatSkipCommand", "TwitchChatClearCommand", "TwitchChatEndClaimCommand"]);
        await realClick(buttonOf(W.skip), W.skip);
        await realClick(buttonOf(W.clear), W.clear);
        await realClick(buttonOf(W.endClaim), W.endClaim);
        await B.sleep(500);
        var asked = sent.stop().map(function (a) { return a.command; });
        sent = null;
        ["TwitchChatSkipCommand", "TwitchChatClearCommand", "TwitchChatEndClaimCommand"].forEach(function (c) {
            if (asked.filter(function (a) { return a === c; }).length !== 1) throw new Error(c + " was not sent once");
        });
        out.records.push({ line: 1307, check: "Skip pressed with the mouse while the row is open sends TwitchChatSkipCommand" });
        out.records.push({ line: 1310, check: "Clear Line pressed with the mouse while the row is open sends TwitchChatClearCommand" });
        out.records.push({ line: 1313, check: "End Claim pressed with the mouse while the row is open sends TwitchChatEndClaimCommand" });
        await B.typeThenLeave(inputOf(W.channel), "", W.channel);
        await B.waitFor(function () { return str(e().TwitchChatChannel) === ""; }, 8000, "the channel cleared");
        await pageSwitch(false);

        // -- Picture for Your Broadcast --
        B.step("the picture");
        var off = q(".ex-tw-display-off", page()), shown = q(".ex-tw-display", page());
        if (!shows(off) || off.textContent.indexOf(W.displayOff) !== 0 || shows(shown)) throw new Error("why there is no picture does not show");
        if (e().WebControllerPort === (Number(location.port) || 80)) M.set(e(), "WebControllerPort", WEB_PORT);
        M.set(e(), "EnableWebController", true);
        M.set(e(), "EnableWebControllerPlainHttp", true);
        await B.waitFor(function () { return str(e().TwitchChatDisplayUrl) !== "" && shows(shown) && !shows(off); }, 20000, "the picture's address");
        var address = q(".ex-tw-display .ex-address", page());
        if (address.textContent !== str(e().TwitchChatDisplayUrl)) throw new Error("the address differs from the box's");
        copies.length = 0;
        await realClick(q(".ex-tw-display .ex-copy", page()), W.copy);
        await B.waitFor(function () { return copies.length > 0; }, 5000, "Copy Address to put the address on the clipboard");
        if (copies.length !== 1 || copies[0] !== str(e().TwitchChatDisplayUrl)) throw new Error("Copy Address put other text on the clipboard");
        copies.length = 0;
        out.notes.push("with the plain address off the card said why, and on, it showed the box's address and Copy Address gave it");
        out.records.push({ line: 1333, check: "Picture for Your Broadcast shows the box's TwitchChatDisplayUrl while the plain address serves, or why there is none, and Copy Address sends CopyTwitchChatDisplayUrlCommand: the page's clipboard gets the address" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (sent) { try { sent.stop(); } catch (e1) { } }
        document.execCommand = ownExec;
        if (clip) { clip.writeText = ownWrite; clip.readText = ownRead; }
        try {
            await B.sleep(1000);
            var d = e();
            if (d && e0) {
                M.set(d, "EnableWebControllerPlainHttp", e0.plain);
                M.set(d, "EnableWebController", e0.web);
                M.set(d, "WebControllerPort", e0.webPort);
                M.set(d, "TwitchChatChannel", e0.channel);
                M.set(d, "TwitchChatClaimApprovalIndex", e0.approval);
                M.set(d, "TwitchChatPaused", e0.paused === true);
                M.set(d, "EnableTwitchChat", e0.on);
                await B.sleep(1500);
            }
        } catch (e2) { }
    }
    return out;
})()
