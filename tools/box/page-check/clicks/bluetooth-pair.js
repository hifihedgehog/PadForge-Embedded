// Checks the Devices page's Pair dialog with the box's Bluetooth family
// (Views/PairDeviceDialog.xaml at bb59658c8, pages/devices-pair.js) and a
// Bluetooth request, with the two boards pairing with each other. The
// "seek" run opens the dialog with Pair a Controller (DevicesPage.xaml
// 633-641), finds the peer (args.peer) among Found Controllers, picks it
// and presses Pair, answers its board's request, and with args.remove
// removes the pairing in the dialog's paired list, then closes the dialog
// with Cancel. The "answer" run waits on another route for its board's
// request and answers it, then removes the pairing through the page's
// model. Make the peer discoverable for the run only.
//
// The notes give booleans, counts and PadForge's and the box's words,
// never a name but the peer's, an address or a code. The found list holds
// the neighbors' devices, so a run that ends with the dialog up veils
// every name but the peer's before the end shot.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var FILE = "Views/PairDeviceDialog.xaml";
    var out = B.result(FILE);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        cancel: "Cancel", // 63
        remove: "Remove", // 66
        connected: "Connected", // 375
        pairAController: "Pair a Controller", // 4613
        family: "Controller Family", // 4621
        pair: "Pair", // 4624
        found: "Found Controllers", // 4626
        success: "Paired {0}. It will show up in your device list." // 4628
    };
    var re = new RegExp("^" + String(args.peer || "pi400") + "$", "i");

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function bt() { var r = M.root(); return r && r.Bluetooth; }
    function words() { return (bt() && bt().Words) || {}; }
    function list(v) { return Array.isArray(v) ? v : []; }
    function prompt() { var p = bt() && bt().Prompt; return p && p.$id !== undefined ? p : null; }
    function dialog() { return q(".pr-dialog.bp-dialog"); }
    function ask() { return q(".pr-dialog.bq-dialog"); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function fmt(w, a) { return String(w || "").replace("{0}", a); }
    function record(file, line, check) { out.records.push({ file: file, line: line, check: check }); }
    function peerRow(listSel) {
        return qa(listSel + " .bp-row", dialog()).filter(function (r) { var n = q(".bp-name", r); return n && re.test(n.textContent); })[0] || null;
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    var t0 = Date.now();
    function at() { return Math.round((Date.now() - t0) / 100) / 10 + " s"; }

    // The request over the page: its words for its kind, the code's shape,
    // Reject with the focus, then Pair pressed with the mouse.
    async function answer(peerName) {
        await B.waitFor(function () { return !!prompt() && shows(ask()); }, args.promptMs || 120000, "the request over the page");
        var p = prompt(), a = ask();
        var title = q(".pr-dlg-title", a).textContent, sub = q(".pr-dlg-subtitle", a).textContent;
        var code = q(".bq-code-text", a);
        out.notes.push("request " + p.Kind + " at " + at() + ", title as the box's words " + (title === fmt(words().ConfirmTitleFormat, peerName) || title === fmt(words().ConfirmTitleFormat, words().Unnamed))
            + ", line " + (sub === words().ConfirmLine) + ", code shape ddd ddd " + (!!code && /^\d{3} \d{3}$/.test(code.textContent))
            + ", Reject has the focus " + (document.activeElement === q(".bq-reject", a)) + ", last on the page " + (document.body.lastElementChild === a.closest(".pr-dialog-layer")));
        await realClick(q(".bq-accept", a), "the request's Pair");
        await B.waitFor(function () { return !prompt() && !ask(); }, 10000, "the request to close");
        out.notes.push("request answered and closed");
    }

    var leaveOpen = false;
    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 260000);
        await B.waitFor(function () { return bt() && bt().$id !== undefined && bt().IsAvailable === true; }, 20000, "the box's Bluetooth");
        if (args.role === "seek") {
            B.step("open the dialog");
            var open = q("button.dv-pair");
            await B.waitFor(function () { return !!(open = q("button.dv-pair")) && shows(open); }, 20000, "Pair a Controller");
            await realClick(open, W.pairAController);
            await B.waitFor(function () { return bt().PairOpen === true && shows(dialog()); }, 10000, "the Pair dialog");
            var d = dialog();
            var fam = q("select.bp-family", d);
            var famOk = q(".pr-dlg-label", d).textContent === W.family && !!fam && fam.options.length >= 1 && fam.options[0].textContent === words().Family;
            out.notes.push("dialog: title " + (q(".pr-dlg-title", d).textContent === words().Title) + ", family row " + famOk
                + ", paragraph " + (q(".bp-instructions", d).textContent === words().Instructions)
                + ", Cancel and Pair " + (q(".bp-cancel", d).textContent === W.cancel && q(".bp-pair", d).textContent === W.pair)
                + ", opened by the mouse with nothing focused in it " + !d.contains(document.activeElement) + ", Pair off with none picked " + q(".bp-pair", d).disabled);
            record("Views/DevicesPage.xaml", 633, "Pair a Controller pressed with the mouse sends PairCommand, which opens the Pair dialog, the box's Bluetooth family in it and its search running");
            await B.waitFor(function () { return bt().IsSearching === true; }, 10000, "the search to start");
            var line = q(".bp-status", d).textContent;
            out.notes.push("searching: line " + (line === words().Searching || line === words().NothingYet));

            B.step("find and pick the peer");
            await B.waitFor(function () { return !!peerRow(".bp-found"); }, args.findMs || 120000, "the peer among Found Controllers");
            out.notes.push("peer found at " + at() + ", head " + (q(".bp-panel .pr-dlg-head3", d).textContent === W.found) + ", rows " + qa(".bp-found .bp-row", d).length);
            await realClick(peerRow(".bp-found"), "the peer's row");
            await B.waitFor(function () { var r = peerRow(".bp-found"); return !!r && r.classList.contains("picked") && !q(".bp-pair", d).disabled; }, 5000, "the peer picked");
            await realClick(q(".bp-pair", d), W.pair);
            record(FILE, 42, "Pair pressed with the mouse pairs the picked device: the live line says Pairing, then the request comes over the dialog");
            await answer(args.peer);

            B.step("the verdict");
            await B.waitFor(function () { return !!peerRow(".bp-paired"); }, 30000, "the peer among the paired devices");
            await B.waitFor(function () {
                var s = q(".bp-status", d);
                return s && (s.classList.contains("success") || s.classList.contains("error"));
            }, 30000, "the verdict on the live line");
            var s = q(".bp-status", d), name = args.peer;
            var verdict = s.textContent === fmt(W.success, name) ? "paired and connected"
                : s.textContent === fmt(words().NotConnectedFormat, name) ? "paired, not connected"
                : s.textContent === fmt(words().FailedFormat, name) ? "failed" : "other";
            out.notes.push("verdict " + verdict + ", step above shown " + !q(".bp-last-step", d).hidden + ", flame lit " + !!q(".bp-flame .flame.lit", d)
                + ", paired head " + (qa(".bp-panel .pr-dlg-head3", d)[1].textContent === words().PairedHead));

            if (args.remove) {
                B.step("remove");
                await realClick(q(".bp-remove", peerRow(".bp-paired")), W.remove);
                await B.waitFor(function () { return !peerRow(".bp-paired"); }, 15000, "the pairing to go");
                var after = q(".bp-status", d).textContent;
                if (after !== words().Searching && after !== words().NothingYet) throw new Error("once the pairing is gone the live line still reads its verdict");
                out.notes.push("removed, paired " + list(bt().Paired).length + ", the live line back to the search's words");
            }
            if (args.keep) {
                // The neighbors' names veiled before the end shot.
                qa(".bp-found .bp-row .bp-name", d).forEach(function (n) { if (!re.test(n.textContent)) n.textContent = "Device"; });
                leaveOpen = true;
                out.notes.push("left open, other names veiled");
            } else {
                B.step("close");
                await realClick(q(".bp-cancel", d), W.cancel);
                await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "the dialog to close");
                await B.waitFor(function () { return bt().IsSearching === false; }, 10000, "the search to stop");
                out.notes.push("closed with Cancel, search stopped");
                record(FILE, 39, "Cancel pressed with the mouse sends ClosePair: the dialog closes, the search stops and the device list is read again");

                B.step("opened by a key");
                // A key as the last input (the kit's keys are the page's
                // own events), then PadForge's PairCommand.
                var open2 = q("button.dv-pair");
                await B.press(open2, "Tab", W.pairAController);
                M.invoke(M.root().Devices, "PairCommand");
                await B.waitFor(function () { return bt().PairOpen === true && shows(dialog()); }, 10000, "the Pair dialog again");
                var d2 = dialog(), fam2 = q("select.bp-family", d2);
                await B.waitFor(function () { return d2.contains(document.activeElement); }, 3000, "the first control to take the focus");
                var focused = document.activeElement;
                out.notes.push("opened by a key: the family picker has the focus " + (focused === fam2 || (!!fam2 && !!fam2.parentNode && fam2.parentNode.contains(focused))));
                await B.press(focused, "Escape", "the focused control");
                await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "Escape to close the dialog");
                out.notes.push("closed with Escape");
            }
        } else {
            await answer(args.peer);
            await B.waitFor(function () { return list(bt().Paired).some(function (x) { return re.test(String(x.Name || "")); }); }, 30000, "the peer among the paired devices");
            out.notes.push("peer paired");
            if (args.remove) {
                await B.sleep(args.holdMs || 6000);
                var peer = list(bt().Paired).filter(function (x) { return re.test(String(x.Name || "")); })[0];
                M.invoke(peer, "Remove");
                await B.waitFor(function () { return !list(bt().Paired).some(function (x) { return re.test(String(x.Name || "")); }); }, 15000, "the pairing to go");
                out.notes.push("removed, paired " + list(bt().Paired).length);
            }
        }
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (prompt()) { M.invoke(prompt(), "Reject"); out.notes.push("left request rejected"); }
        if (!leaveOpen && bt() && bt().PairOpen) { M.invoke(bt(), "ClosePair"); out.notes.push("left dialog closed"); }
    }
    return out;
})()
