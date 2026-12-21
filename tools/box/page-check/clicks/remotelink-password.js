// Checks Remote Link's password dialog (Views/RemoteLinkPasswordDialog.xaml
// and .xaml.cs at bb59658c8) through the page, in two phases with a restart
// of the box between them.
//
// args.phase "set", on a box whose Remote Link listens with the Secure
// identity:
// - Portable: Password Protected picked in Pairing Identity opens Set a
//   Password over the page (InputService.cs 743-778): its words, both
//   rows, no error line, the focus in Password. A write elsewhere is
//   refused while it is up.
// - OK pressed with the mouse and nothing typed says Enter a password. and
//   puts the focus back in Password. Two passwords that differ, sent by
//   Enter in Type It Again, say the passwords don't match and leave the
//   focus there. args.password twice, sent by Enter in Password, closes the
//   dialog, and PadForge says Identity protection updated.
// - Secure picked again protects the key on the box with no dialog. The
//   dialog opened again and closed by Escape, then by Cancel pressed with
//   the mouse, puts the picker back on Secure.
// - With args.leave "password", the run ends with args.password set, for
//   the unlock phase after a restart. Otherwise it ends on Secure.
//
// args.phase "unlock", after a restart with the password identity:
// - Unlock Remote Link is up in the page's first graph, since the box asks
//   once pages are served (model/RemoteLinkPassword.cs): its words, one
//   row, the focus in Password.
// - A wrong password closes it, and PadForge says the password is
//   incorrect and leaves Remote Link off. The page's switch turned off and
//   on opens the dialog again inside that write. Escape closes it and the
//   server stays off. Off and on again, args.password sent with OK pressed
//   with the mouse unlocks the identity and the server listens.
// - Secure picked again ends the run on the box's protection.
//
// args.phase "invoke", after a restart with the password identity:
// - Unlock Remote Link is up in the first graph. Escape closes it, and the
//   identity stays locked. The engine turned off and on from the page, an
//   invoke, opens the dialog again inside that call, since the engine's
//   start asks (InputService.cs 2547 and 13161-13168). args.password sent
//   by Enter unlocks the identity, and the engine runs and the server
//   listens.
// - Secure picked again ends the run on the box's protection.
//
// args.password comes from a file on the PC through box-click.py's
// --set-file, so no command line carries it, and nothing printed or kept
// carries it or the wrong one. Copy the board's settings before the set
// phase and put them back after the last phase.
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
    var FILE = "Views/RemoteLinkPasswordDialog.xaml";
    var out = B.result(FILE);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        cancel: "Cancel", // 63
        ok: "OK", // 67
        on: "On", // 77
        off: "Off", // 78
        enable: "Enable Remote Link Server", // 1053
        identity: "Pairing Identity", // 4440
        confirm: "Type It Again", // 4449
        setTitle: "Set a Password", // 4450
        unlockTitle: "Unlock Remote Link", // 4451
        label: "Password", // 4452
        empty: "Enter a password.", // 4456
        mismatch: "The passwords don\u2019t match.", // 4459
        secure: served("RemoteLink_IdentityModeSecure", "Secure: This PC Only"), // 4462
        password: "Portable: Password Protected", // 4465
        hintPassword: "Your identity travels on this drive and unlocks with your password on any PC. A lost drive is useless without it.", // 4471
        hintSecure: served("RemoteLink_IdentityHintSecure", "Locked to this PC (works for every Windows account on it). Can\u2019t be moved to another machine."), // 4477
        setPrompt: served("RemoteLink_PasswordSetPrompt", "The password protects this PC\u2019s pairing identity."), // 4498
        updated: "Identity protection updated.", // 4501
        unlockPrompt: "Enter your Remote Link password to unlock this identity.", // 4504
        wrong: "Remote Link password is incorrect.", // 4511
        listening: "Listening on {0}" // 4520
    };
    var PORT = 27500;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function rl() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function dlg() { var d = e() && e().RemoteLinkPasswordDialog; return d && d.$id !== undefined ? d : null; }
    function frame() { return q(".pr-dialog.rpw-dialog"); }
    function layerOf(f) { return f ? f.closest(".pr-dialog-layer") : null; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function boxes() { return qa("input.rpw-box", frame()); }
    function errorLine() { return q(".rpw-error", frame()); }
    function tile() { return q('#page-extras .ex-tile[data-key="RemoteLink"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="RemoteLink"]'); }
    function more() { return q(".ex-more", page()); }
    function combo() { return q('select[aria-label="' + W.identity + '"]', more()); }
    function record(line, check) { out.records.push({ file: FILE, line: line, check: check }); }
    function fmt(words, a) { return words.replace("{0}", String(a)); }
    // A password no one typed, as wrong as any other.
    function wrongPassword() {
        var a = new Uint8Array(12);
        crypto.getRandomValues(a);
        var s = Array.prototype.map.call(a, function (b) { return (b % 36).toString(36); }).join("");
        return s === args.password ? s + "x" : s;
    }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // Types into a box as the browser does, with no leave: a password box
    // sends nothing until OK.
    function typeIn(box, text) {
        box.focus();
        box.value = text;
        box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: null }));
    }
    async function openPage() {
        if (page() && shows(page())) return;
        await B.waitFor(function () { return !!tile(); }, 20000, "Remote Link's tile");
        await realClick(q(".ex-open", tile()), "Remote Link's tile");
        await B.waitFor(function () { return !!page() && shows(page()); }, 8000, "Remote Link's page");
        if (!more().classList.contains("expanded")) {
            B.click(q(".fold-head", more()), "More");
            await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");
        }
    }
    async function pick(value, what) {
        await B.comboPick(combo(), function (o) { return o.value === String(value); }, what);
    }
    // The dialog up on the page and in the box, drawn for the mode.
    async function dialogUp(what, setMode) {
        await B.waitFor(function () { return !!dlg() && !!frame(); }, 20000, what);
        var d = dlg(), f = frame(), bx = boxes();
        await B.waitFor(function () { return document.activeElement === bx[0]; }, 5000, "the focus in Password");
        var labels = qa(".pr-dlg-label", f).map(function (l) { return l.textContent; }).join("|");
        var foot = qa(".pr-dlg-button", f).map(function (b) { return b.textContent; }).join("|");
        var words = q(".pr-dlg-title", f).textContent === (setMode ? W.setTitle : W.unlockTitle)
            && q(".pr-dlg-subtitle", f).textContent === (setMode ? W.setPrompt : W.unlockPrompt)
            && labels === [W.label, W.confirm].join("|") && foot === [W.cancel, W.ok].join("|")
            && bx[0].getAttribute("aria-label") === W.label && bx[1].getAttribute("aria-label") === W.confirm
            && bx[0].type === "password" && bx[1].type === "password";
        var rows = shows(bx[0]) && shows(bx[1]) === setMode && d.ConfirmRowVisible === setMode;
        var quiet = !shows(errorLine()) && d.ErrorTextVisible === false && bx[0].value === "" && bx[1].value === "";
        var modal = f.getAttribute("role") === "dialog" && f.getAttribute("aria-modal") === "true" && document.body.lastElementChild === layerOf(f);
        out.notes.push(what + ": words " + words + ", rows " + rows + ", no error " + quiet + ", focus in Password " + (d.FocusBox === "PwBox") + ", modal " + modal);
        if (!words || !rows || !quiet || !modal) throw new Error("the dialog does not show what the box holds");
        return d;
    }
    async function closed(what) {
        await B.waitFor(function () { return !dlg() && !frame(); }, 10000, what);
    }
    // OK turned down: the error line says why and the focus goes where
    // PadForge's lines put it.
    async function turnedDown(d, asks, words, boxName, what) {
        var bx = boxes(), box = boxName === "ConfirmBox" ? bx[1] : bx[0];
        await B.waitFor(function () {
            return d.FocusAsks === asks && d.FocusBox === boxName && d.ErrorTextVisible === true && d.ErrorTextText === words
                && shows(errorLine()) && errorLine().textContent === words && document.activeElement === box;
        }, 8000, what);
        out.notes.push(what + ": the error line said so and the focus went to " + boxName);
    }
    async function pageSwitch(on) {
        var psw = q('input[aria-label="' + W.enable + '"]', q(".ex-page-switch", page()));
        await realClick(psw.closest("label"), "the page's switch");
        await B.waitFor(function () { return e().EnableRemoteLink === on; }, 8000, "the page's switch to turn Remote Link " + (on ? "on" : "off"));
    }

    var left = false;
    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        if (typeof args.password !== "string" || args.password.length < 8) throw new Error("the run needs args.password");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { return e() && e().$id !== undefined && rl() && rl().$id !== undefined; }, 20000, "the Dashboard and Settings");
        out.notes.push("dialog in the first graph " + !!dlg());

        if (args.phase === "set") {
            // -- Set a Password --
            B.step("set a password");
            await B.waitFor(function () { return e().IsRemoteLinkRunning === true; }, 20000, "the server to listen");
            if (rl().IdentityProtectionModeIndex !== 0 || e().RemoteLinkPort !== PORT) throw new Error("the run starts with the Secure identity on port " + PORT);
            await openPage();
            await pick(1, W.identity);
            var d = await dialogUp("Set a Password", true);
            out.notes.push("the picker shows " + (B.comboShows(combo()) === W.password ? "Portable: Password Protected" : "another mode"));
            var auto = e().AutoReconnect;
            M.set(e(), "AutoReconnect", !auto);
            await B.sleep(800);
            out.notes.push("a write elsewhere refused " + (e().AutoReconnect === auto));
            record(24, "Portable: Password Protected picked opens Set a Password over the page with Password and Type It Again, each a row with its label and box, Cancel and OK under them, and the focus in Password");

            // -- OK with nothing typed --
            B.step("ok with nothing typed");
            var asks = d.FocusAsks;
            await realClick(q(".rpw-ok", frame()), "OK");
            await turnedDown(d, asks + 1, W.empty, "PwBox", "OK with nothing typed");
            record(18, "OK pressed with the mouse with nothing typed sends Ok_Click, which says Enter a password. under the rows and puts the focus in Password");

            // -- Two that differ --
            B.step("two that differ");
            var bx = boxes();
            typeIn(bx[0], args.password);
            typeIn(bx[1], wrongPassword());
            await B.press(bx[1], "Enter", "Type It Again");
            await turnedDown(d, asks + 2, W.mismatch, "ConfirmBox", "two that differ");
            record(38, "Enter in Type It Again with two passwords that differ sends OK, which says the passwords don't match in the error line and leaves the focus in Type It Again");

            // -- The same twice --
            B.step("the same twice");
            typeIn(bx[1], args.password);
            await B.press(bx[0], "Enter", "Password");
            await closed("the dialog to close on two that match");
            await B.waitFor(function () {
                return rl().IdentityProtectionModeIndex === 1 && str(e().RemoteLinkStatus) === W.updated
                    && B.comboShows(combo()) === W.password && q(".ex-row-note", more()).textContent === W.hintPassword;
            }, 10000, "the identity protected by the password");
            out.notes.push("the same twice: the dialog closed, Identity protection updated, the server still listens " + (e().IsRemoteLinkRunning === true));
            record(28, "Password and Type It Again typed alike and sent by Enter in Password close the dialog, and PadForge protects the same key with the password and says Identity protection updated");

            // -- Secure again, then Escape and Cancel --
            B.step("escape and cancel");
            await pick(0, W.identity);
            await B.waitFor(function () { return rl().IdentityProtectionModeIndex === 0 && str(e().RemoteLinkStatus) === W.updated && !dlg(); }, 10000,
                "Secure to protect the key on the box with no dialog");
            await pick(1, W.identity);
            d = await dialogUp("Set a Password again", true);
            await B.press(boxes()[0], "Escape", "Password");
            await closed("Escape to close the dialog");
            await B.waitFor(function () { return rl().IdentityProtectionModeIndex === 0 && B.comboShows(combo()) === W.secure; }, 8000, "the picker back on Secure after Escape");
            out.notes.push("Escape closed the dialog and the picker went back to Secure");
            await pick(1, W.identity);
            d = await dialogUp("Set a Password a third time", true);
            await realClick(q(".pr-dlg-button", frame()), "Cancel");
            await closed("Cancel to close the dialog");
            await B.waitFor(function () { return rl().IdentityProtectionModeIndex === 0 && B.comboShows(combo()) === W.secure; }, 8000, "the picker back on Secure after Cancel");
            out.notes.push("Cancel closed the dialog and the picker went back to Secure");
            record(16, "Cancel pressed with the mouse, and Escape, close the dialog with no answer, and PadForge puts the picker back on the mode it had");

            if (args.leave === "password") {
                B.step("leave the password set");
                await pick(1, W.identity);
                d = await dialogUp("Set a Password to leave", true);
                bx = boxes();
                typeIn(bx[0], args.password);
                typeIn(bx[1], args.password);
                await realClick(q(".rpw-ok", frame()), "OK");
                await closed("the dialog to close");
                await B.waitFor(function () { return rl().IdentityProtectionModeIndex === 1 && str(e().RemoteLinkStatus) === W.updated; }, 10000, "the password set");
                out.notes.push("left with the password identity");
            }
        } else if (args.phase === "unlock") {
            // -- Unlock at the start --
            B.step("unlock at the start");
            var u = await dialogUp("Unlock Remote Link at the start", false);
            out.notes.push("at the start: Remote Link on " + (e().EnableRemoteLink === true) + ", listening " + (e().IsRemoteLinkRunning === true));
            record(31, "the box asks to unlock a password identity once it serves pages, and the page shows Unlock Remote Link with Password alone, Type It Again left out");

            // -- A wrong password --
            B.step("a wrong password");
            typeIn(boxes()[0], wrongPassword());
            await realClick(q(".rpw-ok", frame()), "OK");
            await closed("the dialog to close on a wrong password");
            await B.waitFor(function () { return str(e().RemoteLinkStatus) === W.wrong; }, 10000, "PadForge to say the password is incorrect");
            out.notes.push("a wrong password: the dialog closed, the password is incorrect, listening " + (e().IsRemoteLinkRunning === true));

            // -- Off and on, then Escape --
            B.step("off and on, escape");
            await openPage();
            await pageSwitch(false);
            await pageSwitch(true);
            u = await dialogUp("Unlock Remote Link after the switch", false);
            await B.press(boxes()[0], "Escape", "Password");
            await closed("Escape to close the dialog");
            await B.sleep(1000);
            out.notes.push("Escape: the dialog closed, listening " + (e().IsRemoteLinkRunning === true));

            // -- Off and on, then the password --
            B.step("off and on, the password");
            await pageSwitch(false);
            await pageSwitch(true);
            u = await dialogUp("Unlock Remote Link once more", false);
            typeIn(boxes()[0], args.password);
            await realClick(q(".rpw-ok", frame()), "OK");
            await closed("the dialog to close on the password");
            await B.waitFor(function () { return e().IsRemoteLinkRunning === true && str(e().RemoteLinkStatus) === fmt(W.listening, PORT); }, 20000,
                "the server to listen once unlocked");
            out.notes.push("the password: the dialog closed and the server listens on " + PORT);
            record(25, "Password typed and OK pressed with the mouse unlock the identity, and Remote Link starts. A wrong one leaves it off and says so, and Escape leaves it off");

            // -- Secure again --
            B.step("secure again");
            await pick(0, W.identity);
            await B.waitFor(function () { return rl().IdentityProtectionModeIndex === 0 && str(e().RemoteLinkStatus) === W.updated && !dlg(); }, 10000,
                "Secure to protect the key on the box");
            out.notes.push("Secure again with no dialog");
        } else if (args.phase === "invoke") {
            // -- Escape at the start --
            B.step("escape at the start");
            await dialogUp("Unlock Remote Link at the start", false);
            await B.press(boxes()[0], "Escape", "Password");
            await closed("Escape to close the dialog");
            await B.sleep(1000);
            out.notes.push("Escape at the start: listening " + (e().IsRemoteLinkRunning === true) + ", engine on " + (e().IsEngineOn === true));

            // -- The engine off and on --
            B.step("the engine off and on");
            M.invoke(e(), "EngineToggleRequested");
            await B.waitFor(function () { return e().IsEngineOn === false; }, 20000, "the engine to stop");
            M.invoke(e(), "EngineToggleRequested");
            var v = await dialogUp("Unlock Remote Link inside the engine's start", false);
            out.notes.push("the dialog came inside the engine's start, engine on " + (e().IsEngineOn === true));
            typeIn(boxes()[0], args.password);
            await B.press(boxes()[0], "Enter", "Password");
            await closed("the dialog to close on the password");
            await B.waitFor(function () {
                return e().IsEngineOn === true && e().IsRemoteLinkRunning === true && str(e().RemoteLinkStatus) === fmt(W.listening, PORT);
            }, 30000, "the engine to run and the server to listen");
            out.notes.push("the password by Enter: the engine runs and the server listens on " + PORT);
            record(20, "OK, the default, sent by Enter in Password unlocks the identity inside the engine's start from the page, and the engine runs and Remote Link listens");

            // -- Secure again --
            B.step("secure again");
            await openPage();
            await pick(0, W.identity);
            await B.waitFor(function () { return rl().IdentityProtectionModeIndex === 0 && str(e().RemoteLinkStatus) === W.updated && !dlg(); }, 10000,
                "Secure to protect the key on the box");
            out.notes.push("Secure again with no dialog");
        } else {
            throw new Error("no phase named " + args.phase);
        }
        left = true;
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (!left && dlg()) {
            M.invoke(dlg(), "Cancel");
            out.notes.push("left dialog canceled");
        }
    }
    return out;
})()
