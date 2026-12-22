// Checks Remote Link's paired PC rows (Views/ExtrasPage.xaml 1409-1521 at
// bb59658c8) through the page, with the two boards paired with each other.
// args.mode picks the run:
// - "read": what the box holds, as counts and states, with nothing pressed.
// - "enable": Remote Link set to args.on through the model, the setup for
//   the pairing.
// - "auto": Auto-Reconnect set to args.auto through the model, the setup
//   for "connect", so neither board dials the other by itself.
// - "port": Remote Link Port set to args.port through the model, then
//   whether the old code clears and this device's code comes within
//   args.waitMs (InputService.cs 12342-12349 and 13265-13366), and the
//   status's kind. A port equal to the one held changes nothing
//   (DashboardViewModel.cs 1497-1501), so the run only waits for the code.
// - "connect": the other board's row offline and reachable shows Pair /
//   Connect (RemoteLinkTrustedPeer.cs 33 and 46). Pressed with the mouse,
//   the row comes online, its state PadForge's Connected (87), and the
//   button hides.
// - "rename": Rename puts the focus in the name with its text picked
//   (ExtrasPage.xaml.cs 201-206). A name typed with Enter is written
//   (623-636), and a fresh connection reads it. Escape over a typed name
//   brings the written one back. The name's reset puts back the name the
//   row had at the start.
// - "revoke": Revoke on the other board's row (InputService.cs 698-707):
//   the row goes, and a fresh connection holds no paired PC.
// - "revokeall": Revoke All at the card's head (InputService.cs 807-815):
//   the rows go, No paired PCs. shows, and Revoke All hides.
// The runs write the box's settings, so restore both boards' settings
// after them.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var FILE = "Views/ExtrasPage.xaml";
    // A word as the box serves it (data/words.js reads /words.js): the
    // box's own where PlatformWords.cs gives them, PadForge's otherwise.
    function served(key, english) {
        var w = window.BoxStrings && window.BoxStrings.words && window.BoxStrings.words[key];
        return w ? w[1] : english;
    }
    var out = B.result(FILE);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        rename: "Rename", // 74
        revoke: "Revoke", // 1069
        revokeAll: "Revoke All", // 1070
        connect: "Pair / Connect", // 1056
        connected: "Connected", // 1059
        offline: "Offline", // 4484
        noPaired: served("Extras_RemoteLink_NoPaired", "No paired PCs.") // 514
    };
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function rl() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function peers() { return list(rl() && rl().TrustedPeers); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function record(line, check) { out.records.push({ file: FILE, line: line, check: check }); }
    function remotePage() { return q('#page-extras .ex-extra-page[data-key="RemoteLink"]'); }
    function card() { return remotePage() ? q(".ex-paired", remotePage()) : null; }
    function rows() { return card() ? qa(".ex-peer", card()) : []; }
    function buttonOf(row, words) { return qa(".ex-peer-button", row).filter(function (b) { return b.textContent === words; })[0] || null; }
    function nameOf(row) { return q(".ex-peer-name", row); }
    function stateOf(row) { var s = q(".ex-peer-state", row); return s ? s.textContent : ""; }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0, 0);
        await B.mouse("mousePressed", x, y, 1, 0);
        await B.mouse("mouseReleased", x, y, 0, 0);
    }
    async function openRemoteLink() {
        if (!shows(remotePage())) {
            await B.waitFor(function () { return !!q('#page-extras .ex-tile[data-key="RemoteLink"] .ex-open'); }, 20000, "Remote Link's tile");
            await realClick(q('#page-extras .ex-tile[data-key="RemoteLink"] .ex-open'), "Remote Link's tile");
        }
        await B.waitFor(function () { return shows(remotePage()) && !!card(); }, 20000, "Remote Link's page");
    }
    function summary() {
        var p = peers();
        return "paired " + p.length + ", rows " + rows().length
            + ", online " + p.filter(function (x) { return x.IsOnline === true; }).length
            + ", can connect " + p.filter(function (x) { return x.CanConnect === true; }).length
            + ", assignment changes allowed " + p.filter(function (x) { return x.AllowRemoteAssignments === true; }).length
            + ", Remote Link on " + (e() && e().EnableRemoteLink === true)
            + ", Auto-Reconnect " + (e() && e().AutoReconnect === true);
    }
    // The one paired row the runs expect: the other board's.
    function onlyRow() {
        var r = rows(), p = peers();
        if (r.length !== 1 || p.length !== 1) throw new Error("the run expects one paired PC, the box holds " + p.length + " and the page shows " + r.length);
        return { row: r[0], p: p[0] };
    }
    async function freshPeers() {
        var g = await B.fresh();
        var s = g.obj(rl().$id);
        return s ? list(s.TrustedPeers).map(function (x) { return x && x.$ref !== undefined ? g.obj(x.$ref) : x; }).filter(Boolean) : null;
    }

    async function connectRun() {
        var o = onlyRow(), b = buttonOf(o.row, W.connect);
        if (o.p.IsOnline === true) throw new Error("the other board is online at the start");
        if (e().AutoReconnect === true) throw new Error("Auto-Reconnect is on, so the board could dial by itself");
        await B.waitFor(function () { return o.p.CanConnect === true && shows(b); }, 45000, "Pair / Connect to show on the other board's row");
        if (stateOf(o.row).indexOf(W.offline) !== 0) throw new Error("the row's state is not PadForge's Offline before the connect");
        out.notes.push("before: " + summary());
        var t0 = performance.now();
        await realClick(b, "Pair / Connect");
        // A wait on the row's object from before the press timed out while
        // the list read afresh held the PC online: the list's objects can be
        // new ones once the link is up (RefreshTrustedPeers,
        // SettingsViewModel.cs 511-528). So each read takes the list as it
        // is then.
        await B.waitFor(function () { var p = peers(); return p.length === 1 && p[0].IsOnline === true; }, 30000, "the other board online");
        out.notes.push("online after the press: " + Math.round((performance.now() - t0) / 100) / 10 + " s");
        await B.waitFor(function () {
            var r = rows();
            return r.length === 1 && stateOf(r[0]).indexOf(W.connected) === 0 && !shows(buttonOf(r[0], W.connect));
        }, 8000, "the row to read Connected with Pair / Connect hidden");
        out.notes.push("after: " + summary());
        record(1495, "a paired PC offline and reachable shows Pair / Connect, which pressed with the mouse brings it online, its state Connected and the button hidden");
    }

    async function renameRun() {
        var o = onlyRow(), name = nameOf(o.row), start = String(o.p.Name);
        var text = String(args.name || "PadForge peer");
        await realClick(buttonOf(o.row, W.rename), "Rename");
        await B.sleep(100);
        if (document.activeElement !== name) throw new Error("Rename left the focus off the name");
        if (name.selectionStart !== 0 || name.selectionEnd !== name.value.length || name.value !== start) throw new Error("Rename did not pick the name's text");
        record(1501, "Rename puts the focus in the name with its whole text picked");
        name.value = text;
        name.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        await B.press(name, "Enter", "the name");
        await B.waitFor(function () { return o.p.Name === text; }, 8000, "the typed name written");
        var f = await freshPeers();
        if (!f || f.length !== 1 || f[0].Name !== text) throw new Error("a fresh connection does not read the typed name");
        record(1483, "a name typed with Enter is written, and a fresh connection reads it");
        name.focus();
        name.value = "Not kept";
        name.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "Not kept" }));
        await B.press(name, "Escape", "the name");
        if (name.value !== text) throw new Error("Escape did not bring the written name back");
        await B.leave(name);
        await B.sleep(500);
        if (o.p.Name !== text) throw new Error("the name changed after Escape");
        record(1486, "Escape over a typed name brings the written name back and writes nothing");
        var reset = q(".ex-peer-name-line button", o.row);
        await B.waitFor(function () { return shows(reset); }, 5000, "the name's reset");
        await realClick(reset, "the name's reset");
        await B.waitFor(function () { return o.p.Name === start && name.value === start; }, 8000, "the name back at the start's");
        record(1482, "the name's reset puts back the name the row had at the start");
    }

    async function revokeRun() {
        var o = onlyRow();
        await realClick(buttonOf(o.row, W.revoke), "Revoke");
        await B.waitFor(function () { return peers().length === 0 && rows().length === 0; }, 10000, "the row to go");
        var f = await freshPeers();
        if (!f || f.length !== 0) throw new Error("a fresh connection still holds a paired PC");
        var none = q(".ex-none", card());
        if (!shows(none) || none.textContent !== W.noPaired) throw new Error("No paired PCs. is not shown");
        record(1505, "Revoke on a paired PC's row removes it, and a fresh connection holds none");
    }

    async function revokeAllRun() {
        if (peers().length < 1) throw new Error("the run needs a paired PC");
        var all = qa("button", q(".ex-card-head", card())).filter(function (b) { return b.textContent === W.revokeAll; })[0];
        if (!shows(all)) throw new Error("Revoke All is hidden with a PC paired");
        await realClick(all, "Revoke All");
        await B.waitFor(function () { return peers().length === 0 && rows().length === 0; }, 10000, "the rows to go");
        var f = await freshPeers();
        if (!f || f.length !== 0) throw new Error("a fresh connection still holds a paired PC");
        var none = q(".ex-none", card());
        if (!shows(none) || none.textContent !== W.noPaired) throw new Error("No paired PCs. is not shown");
        if (shows(all)) throw new Error("Revoke All shows with none paired");
        record(1416, "Revoke All removes every paired PC, No paired PCs. shows and Revoke All hides");
    }

    var mode = String(args.mode || "read");
    try {
        if (!B) throw new Error("the kit is missing");
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () { return !!(M && M.root() && rl() && e()); }, 20000, "the box's model");
        B.step(mode);
        await openRemoteLink();
        if (mode === "read") out.notes.push(summary());
        else if (mode === "enable") {
            M.set(e(), "EnableRemoteLink", args.on === true);
            await B.waitFor(function () { return e().EnableRemoteLink === (args.on === true); }, 8000, "Remote Link set");
            out.notes.push(summary());
        }
        else if (mode === "auto") {
            M.set(e(), "AutoReconnect", args.auto === true);
            await B.waitFor(function () { return e().AutoReconnect === (args.auto === true); }, 8000, "Auto-Reconnect set");
            out.notes.push(summary());
        }
        else if (mode === "port") {
            var want = Number(args.port), t0 = performance.now();
            var before = e().HasRemoteLinkMyCode === true, moved = e().RemoteLinkPort !== want;
            M.set(e(), "RemoteLinkPort", want);
            await B.waitFor(function () { return e().RemoteLinkPort === want; }, 8000, "the port set");
            // A new port stops Remote Link, which clears the code
            // (InputService.cs 12342-12349 and 13821-13825), before the start
            // mints the next one (13366). Wait for the clear, so the old code
            // is never counted as the new one.
            var cleared = null;
            if (before && moved) {
                cleared = true;
                try { await B.waitFor(function () { return e().HasRemoteLinkMyCode !== true; }, 8000, "the old code cleared"); }
                catch (x) { cleared = false; }
            }
            var came = true;
            try { await B.waitFor(function () { return e().HasRemoteLinkMyCode === true; }, Number(args.waitMs || 60000), "the code"); }
            catch (x) { came = false; }
            var st = String(e().RemoteLinkStatus || "");
            out.notes.push("port " + want + ": changed " + moved + ", code before " + before + ", old code cleared " + cleared
                + ", code " + came + " after " + Math.round((performance.now() - t0) / 1000) + " s, status listening " + /^Listening on /.test(st)
                + ", status names the port " + (st.indexOf(String(want)) >= 0) + ", Remote Link on " + (e().EnableRemoteLink === true));
        }
        else if (mode === "connect") await connectRun();
        else if (mode === "rename") await renameRun();
        else if (mode === "revoke") await revokeRun();
        else if (mode === "revokeall") await revokeAllRun();
        else throw new Error("no mode named " + mode);
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
        try { out.notes.push("at the end: " + summary()); } catch (x) { }
    }
    return out;
})()
