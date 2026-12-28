// Checks Remote Link's first-contact pairing dialog
// (Views/RemoteLinkPairDialog.xaml and .xaml.cs at bb59658c8) through the
// page, with the two boards pairing with each other. One board's run
// presses Pair on the other in Pair Another PC's list (ExtrasPage.xaml
// 1538-1540), and each board's run answers its own dialog, since PadForge
// asks on both PCs (LinkConnection.cs 137-149).
//
// - The dialog shows over the page, wherever the page is, once the box
//   opens it, and in the first graph of a page that loads while it is up.
// - Its words, the code as three digits, a space and three digits, the
//   identity as four groups of four hex digits, both boxes unchecked, and
//   Reject with the focus.
// - The box args.choose names is pressed with the mouse, its reset puts
//   it back, and it is pressed again. The other stays unchecked. While the
//   dialog is up, a write elsewhere is refused.
// - Its answer, by args.answer: "pair" presses Pair, "escape" and "enter"
//   answer Reject by those keys, and "keep" leaves the dialog up with the
//   code and identity veiled by placeholder digits for the end screenshot.
//   A no on one board closes the other board's dialog too (InputService.cs,
//   ShowPairDialog). So one board of a refused pairing answers args.holdMs
//   later, and the other board's answer is "other", which waits for that no.
//   After a third no a board asks nothing for 30 s (PairingQuestions.cs).
// - With args.over "chat", Chat Commands is open first: the pairing dialog
//   goes over it and takes the keys, Chat Commands takes no write while it
//   is up, and once it closes Chat Commands is live again and closes.
//
// The notes give booleans, numbers and PadForge's words, never the code,
// the identity, a name or an address. A dialog left up is rejected at the
// end but for "keep". A pairing is saved, so restore both boards' settings
// after the runs.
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
    var FILE = "Views/RemoteLinkPairDialog.xaml";
    var out = B.result(FILE);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        title: served("RemoteLink_PairTitle", "Pair with Another PC?"), // 1060
        prompt: "Check that both screens show the same code.", // 1061
        pair: "Pair", // 1062
        reject: "Reject", // 1063
        gamepadOnly: "Gamepad Only", // 1064
        identity: "Identity", // 1065
        consent: served("RemoteLink_ConsentWarning", "A paired PC can drive this PC\u2019s gamepad output, and unless you limit it, its keyboard, mouse, and macros too."), // 1066
        assignments: "Allow Remote Assignment Changes", // 5725
        assignNote: served("RemoteLink_AssignmentPermissionDescription", "Lets this peer assign its shared devices to this PC\u2019s existing virtual controllers. Turning this off preserves existing assignments.") // 5728
    };
    var BOXES = {
        gamepadOnly: { prop: "GamepadOnlyChecked", words: W.gamepadOnly, line: 48, resetLine: 50 },
        assignments: { prop: "AssignmentsChecked", words: W.assignments, line: 56, resetLine: 58 }
    };

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function rl() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function list(v) { return Array.isArray(v) ? v : []; }
    function dlg() { var d = e() && e().RemoteLinkPairDialog; return d && d.$id !== undefined ? d : null; }
    function frame() { return q(".pr-dialog.rp-dialog"); }
    function chatFrame() { return q(".pr-dialog.cc-dialog"); }
    function layerOf(f) { return f ? f.closest(".pr-dialog-layer") : null; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function record(line, check) { out.records.push({ file: FILE, line: line, check: check }); }
    function boxOf(words) { return q('label.ui-check[data-ui="CheckBox"] input', rowOf(words)); }
    function rowOf(words) {
        return qa(".rp-row", frame()).filter(function (r) { var t = q(".ui-check-text", r); return t && t.textContent === words; })[0] || null;
    }
    function resetOf(words) { return q('button[data-setting-label="' + words + '"]', frame()); }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function pressBox(words) {
        var input = boxOf(words);
        if (!input) throw new Error("no box for " + words);
        await realClick(input.closest("label").querySelector(".ui-check-box"), words);
    }

    var answered = false;
    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { return e() && e().$id !== undefined && rl() && rl().$id !== undefined; }, 20000, "the Dashboard and Settings");
        await B.waitFor(function () { return e().IsRemoteLinkRunning === true; }, 20000, "the server to listen");
        out.notes.push("dialog in the first graph " + !!dlg());

        // -- Chat Commands first --
        if (args.over === "chat") {
            B.step("chat commands first");
            M.invoke(e(), "ManageChatCommands_Click");
            await B.waitFor(function () { return !!chatFrame(); }, 10000, "Chat Commands to show");
            out.notes.push("Chat Commands open");
        }

        // -- The press on the other board --
        if (args.press) {
            B.step("press Pair on the other board");
            var re = new RegExp("^" + String(args.peer || "pi400") + "$", "i");
            await B.waitFor(function () { return !!q('#page-extras .ex-tile[data-key="RemoteLink"] .ex-open'); }, 20000, "Remote Link's tile");
            await realClick(q('#page-extras .ex-tile[data-key="RemoteLink"] .ex-open'), "Remote Link's tile");
            var near = function () {
                return qa('#page-extras .ex-extra-page[data-key="RemoteLink"] .ex-near').filter(function (r) {
                    var n = q(".ex-near-name", r);
                    return n && re.test(n.textContent);
                })[0] || null;
            };
            await B.waitFor(function () { return !!near(); }, 30000, "the other board in Pair Another PC");
            var button = q(".ex-near-button", near());
            await realClick(button, "the other board's Pair");
        }

        // -- The dialog --
        B.step("the dialog");
        await B.waitFor(function () { return !!dlg() && !!frame(); }, args.dialogMs || 60000, "this board's pairing dialog on the page");
        var d = dlg(), f = frame();
        if (args.press) {
            out.records.push({ file: "Views/ExtrasPage.xaml", line: 1538,
                check: "the other board's row in Pair Another PC pressed with the mouse sends its PairCommand, and the handshake opens the pairing dialog on both boards" });
        }
        await B.waitFor(function () { return q(".rp-code-text", f).textContent !== ""; }, 5000, "the code drawn");
        var layer = layerOf(f);
        var words = q(".pr-dlg-title", f).textContent === W.title && q(".pr-dlg-subtitle", f).textContent === W.prompt
            && q(".rp-identity-label", f).textContent === W.identity && q(".rp-wait", f).textContent === W.consent
            && q(".rp-assign-note", f).textContent === W.assignNote
            && q(".ui-check-text", rowOf(W.gamepadOnly)).textContent === W.gamepadOnly
            && q(".ui-check-text", rowOf(W.assignments)).textContent === W.assignments
            && q(".rp-reject", f).textContent === W.reject && q(".rp-pair", f).textContent === W.pair;
        out.notes.push("words " + words);
        var code = q(".rp-code-text", f).textContent, ident = q(".rp-figure", f).textContent;
        out.notes.push("code shape ddd ddd " + /^\d{3} \d{3}$/.test(code) + ", as the box holds it " + (code === d.SasTextText));
        out.notes.push("identity shape 4x4 hex " + /^[0-9A-F]{4}( [0-9A-F]{4}){3}$/i.test(ident) + ", as the box holds it " + (ident === d.IdentityTextText));
        out.notes.push("boxes at open " + boxOf(W.gamepadOnly).checked + " " + boxOf(W.assignments).checked);
        out.notes.push("Reject has the focus " + (document.activeElement === q(".rp-reject", f)));
        out.notes.push("modal " + (f.getAttribute("role") === "dialog" && f.getAttribute("aria-modal") === "true"));
        out.notes.push("last on the page " + (document.body.lastElementChild === layer));
        if (!words || code !== d.SasTextText || ident !== d.IdentityTextText) throw new Error("the dialog does not show what the box holds");

        // -- Chat Commands under it --
        if (args.over === "chat") {
            B.step("chat commands under it");
            var cl = layerOf(chatFrame());
            var under = (cl.compareDocumentPosition(layer) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
            out.notes.push("pairing dialog after Chat Commands " + under + ", Chat Commands inert " + cl.hasAttribute("inert"));
            var chat = e().ChatCommandsDialog, before = chat && chat.WordBoxText;
            M.set(chat, "WordBoxText", "refusedword");
            await B.sleep(800);
            out.notes.push("a write to Chat Commands refused " + (e().ChatCommandsDialog.WordBoxText === before));
        }

        // -- The boxes --
        B.step("the boxes");
        var pick = BOXES[args.choose || "gamepadOnly"], other = pick === BOXES.gamepadOnly ? BOXES.assignments : BOXES.gamepadOnly;
        await pressBox(pick.words);
        await B.waitFor(function () { return d[pick.prop] === true && boxOf(pick.words).checked; }, 8000, pick.words + " to check");
        await realClick(resetOf(pick.words), pick.words + "'s reset");
        await B.waitFor(function () { return d[pick.prop] === false && !boxOf(pick.words).checked; }, 8000, pick.words + "'s reset");
        await pressBox(pick.words);
        await B.waitFor(function () { return d[pick.prop] === true && boxOf(pick.words).checked; }, 8000, pick.words + " to check again");
        record(pick.line, pick.words + " pressed with the mouse sets the box's " + pick.prop + " and checks the box");
        record(pick.resetLine, pick.words + "'s reset, which sends ResetSetting_Click with its Tag, clears the box");
        out.notes.push(pick.words + " on, reset, on: true; " + other.words + " " + d[other.prop]);
        var auto = e().AutoReconnect;
        M.set(e(), "AutoReconnect", !auto);
        await B.sleep(800);
        out.notes.push("a write elsewhere refused " + (e().AutoReconnect === auto));

        // -- The answer --
        B.step("the answer");
        var answer = args.answer || "pair";
        // Time for the other board to come through its own steps.
        await B.sleep(args.holdMs || 0);
        if (answer === "keep") {
            q(".rp-code-text", f).textContent = "000 000";
            q(".rp-figure", f).textContent = "0000 0000 0000 0000";
            out.notes.push("left up, the code and identity veiled");
            answered = true;
        } else {
            if (answer === "pair") {
                await realClick(q(".rp-pair", f), "Pair");
                record(22, "Pair pressed with the mouse sends Pair_Click, which closes the dialog with true, so the box pairs");
            } else if (answer === "escape") {
                await B.press(q(".rp-reject", f), "Escape", "Reject");
                record(19, "Escape, the cancel's key, sends Reject_Click, which closes the dialog with false, so the box rejects the pairing");
            } else if (answer === "enter") {
                await B.press(f, "Enter", "the dialog's frame");
                record(19, "Enter on the dialog, the default's key, sends Reject_Click, which closes the dialog with false");
            } else if (answer === "other") {
                await B.waitFor(function () { return !dlg() && !frame(); }, 20000, "the other board's no to close the dialog");
                out.notes.push("the other board's no closed the dialog");
            } else {
                throw new Error("no answer named " + answer);
            }
            answered = true;
            await B.waitFor(function () { return !dlg() && !frame(); }, 10000, "the dialog to close");
            out.notes.push(answer + ": the dialog closed");
            if (args.over === "chat") {
                var cf = chatFrame();
                out.notes.push("Chat Commands back, not inert " + (!!cf && !layerOf(cf).hasAttribute("inert")));
                M.invoke(e().ChatCommandsDialog, "Cancel");
                await B.waitFor(function () { return !e().ChatCommandsDialog && !chatFrame(); }, 10000, "Chat Commands to close");
                out.notes.push("Chat Commands closed");
            }
            var seen = [], t0 = Date.now();
            while (Date.now() - t0 < (args.watchMs || 12000)) {
                var s = String(e().RemoteLinkStatus || "");
                var k = /^Peer .* connected, /.test(s) ? "peer-connected" : /^Link rejected: /.test(s) ? "rejected"
                    : /^Connect failed: /.test(s) ? "connect-failed" : /^Listening on /.test(s) ? "listening" : "other";
                if (seen[seen.length - 1] !== k) seen.push(k);
                await B.sleep(100);
            }
            var paired = list(rl().TrustedPeers);
            out.notes.push("status kinds: " + seen.join(" ") + "; paired " + paired.length);
            if (paired.length) {
                var p = paired[paired.length - 1];
                out.notes.push("row GamepadOnly " + (p.GamepadOnly === true) + ", AllowRemoteAssignments " + (p.AllowRemoteAssignments === true));
            }
        }
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (!answered && dlg()) {
            M.invoke(dlg(), "Reject_Click");
            out.notes.push("left dialog rejected");
        }
    }
    return out;
})()
