// Checks PadForge's Wii, DualShock 3 and Move families in the Devices
// page's Pair dialog (Views/PairDeviceDialog.xaml and .xaml.cs at
// bb59658c8, pages/devices-pair.js), which the box runs as PadForge's own
// dialog (root.PairDevice), with a stand-in pad on uhid for the runs ds3,
// close, switch and move: a DualShock 3 or a Move on its USB cable. Start it
// on the box beside the run, with DELAY long enough for the dialog to be
// open on the pad's family before the pad comes:
//   sudo python3 tools/linux-probe/sony-standin.py ds3|move SECONDS STATEFILE DELAY
// For args.pad "held" add the word held. For "back" run it once with seed=N
// and keep and pair it, then again with the same seed=N and other.
// The runs ds3, close, switch and move need BlueZ 5.83 or later on the box.
// With an earlier one its radio would refuse these controllers, so the dialog
// says that and offers no Pair (PairDevice.cs, PickFamily), which the run
// words checks on a box that has an earlier one.
// args.run picks the run:
//   ds3     the DualShock 3 family: BlueZ's request to allow the stand-in
//           on its cable is held for the dialog and not drawn, Pair answers
//           it, and the verdict, the step above it, the flame and Done.
//           args.pad says how the stand-in starts: "held" with this
//           radio's address in it and no record in BlueZ, "back" with
//           another host's address and a record BlueZ kept from an
//           earlier run, which it asks nothing about, or "late" with its
//           request answered no by a pick of the Wii family and back, so
//           Pair finds none held and says to connect the pad.
//   close   the DualShock 3 family, the request held, then Cancel: the
//           box answers the request no, and none is drawn after.
//   switch  the DualShock 3 family, the request held, then the Wii
//           family: the box answers it no, and the Wii's steps show.
//   move    the Move family: Pair writes the stand-in and stops at the
//           register step, which BlueZ cannot do for a Move.
//   wii     the Wii family with no remote near: Pair searches, the list
//           takes no pick while it does, and Cancel ends the search.
//   words   the DualShock 3's and the Move's paragraphs and the Wii's
//           second step, which say this device where PadForge says this PC.
//   wiiremote  the Wii family with a stand-in remote on another board
//           (tools/linux-probe/wii-standin.py): the search finds
//           it by name and lists it under Found, and its PIN pairing
//           runs. The stand-in has no HID service, so the HID step fails,
//           and the line then shows the branch PadForge takes on the next
//           pass: looking, or paired when the link from the pairing still
//           reads connected.
// Where BlueZ asks nothing that would tell of the stand-in (move, and ds3
// with "back"), the run waits args.standinWaitMs for it. The notes give
// booleans, counts and PadForge's words, never an address or a name.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var FILE = "Views/PairDeviceDialog.xaml";
    var out = B.result(FILE);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        cancel: "Cancel", // 63
        pairAController: "Pair a Controller", // 4613
        wiiTitle: "Pair a Wii Remote", // 4614
        step1: "Open the battery cover and press the red SYNC button.", // 4615
        ds3Title: "Pair a DualShock 3", // 4617
        moveTitle: "Pair a Move or Navigation Controller", // 4618
        family: "Controller Family", // 4621
        wii: "Nintendo Wii", // 4622
        pair: "Pair", // 4624
        searching: "Looking for a remote.", // 4625
        // The Wii stand-in's name, a Wii Remote's own (WiiPairingService.cs 47-51).
        remote: "Nintendo RVL-CNT-01",
        paired: "Paired {0}. It will show up in your device list.", // 4628
        nothingYet: "No controllers found yet. Make sure the blue lights are blinking.", // 4627
        done: "Done", // 4632
        ds3: "Sony DualShock 3", // 4633
        move: "PlayStation Move / Navigation", // 4645
        serial: "Serial Controller (COM Port)", // 4646
        dji: "DJI RC or RC 2 (Network)", // 4654
        ds3Success: "Ready. Unplug the controller and press the PS button. It will appear in your device list.", // 4665
        ds3NoUsb: "No DualShock 3 found on USB. Connect it with a USB cable and try again.", // 4666
        ds3Failed: "Pairing did not complete. The step that failed is shown above." // 4671
    };

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function root() { return M.root(); }
    function bt() { var r = root(); return r && r.Bluetooth; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function pd() { var r = root(); return r && known(r.PairDevice); }
    function question() { var r = root(); return r && known(r.PairQuestion); }
    function prompt() { var b = bt(); return b && known(b.Prompt); }
    function dialog() { return q(".pr-dialog.bp-dialog"); }
    function ask() { return q(".pr-dialog.bq-dialog"); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function text(sel) { var e = q(sel, dialog()); return e ? e.textContent : null; }
    // A record goes in only when the checks it names held. One that did
    // not is listed, and the run ends not ok.
    var failed = [];
    function record(file, line, check, held) {
        if (held === true) out.records.push({ file: file, line: line, check: check });
        else failed.push(file.replace(/^.*\//, "") + " " + line);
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

    async function open() {
        B.step("open the dialog");
        var b = null;
        await B.waitFor(function () { return !!(b = q("button.dv-pair")) && shows(b); }, 20000, "Pair a Controller");
        await realClick(b, W.pairAController);
        await B.waitFor(function () { return bt().PairOpen === true && shows(dialog()) && !!pd(); }, 10000, "the Pair dialog and PadForge's in it");
        var sel = q("select.bp-family", dialog());
        await B.waitFor(function () { return sel.options.length === 6; }, 5000, "the six families");
        var names = qa("option", sel).map(function (o) { return o.textContent; });
        var ok = names[0] === (bt().Words || {}).Family && names[1] === W.wii && names[2] === W.ds3 && names[3] === W.move && names[4] === W.serial && names[5] === W.dji;
        out.notes.push("families: the box's then PadForge's five in its order " + ok);
        record(FILE, 55, "the family list holds the box's Bluetooth Controller, then PadForge's Nintendo Wii, Sony DualShock 3, PlayStation Move / Navigation, Serial Controller (COM Port) and DJI RC or RC 2 (Network)",
            ok && names.length === 6);
        return sel;
    }

    // Waits up to ms for cond without failing, so a check that reads the
    // page after it reads what the page settled on.
    async function settle(cond, ms) {
        var end = Date.now() + ms;
        while (Date.now() < end) { if (cond()) return true; await B.sleep(50); }
        return cond();
    }

    // The model takes the family first and the dialog redraws after it, so
    // the pick waits for the title as well.
    async function pick(sel, value, words, title) {
        await B.comboPick(sel, function (o) { return o.value === String(value); }, W.family);
        await B.waitFor(function () { var p = pd(); return !!p && p.BoxFamily === false && p.Family === value; }, 5000, "the dialog to show " + words);
        await settle(function () { return text(".pr-dlg-title") === title; }, 3000);
    }

    async function waitQuestion() {
        await B.waitFor(function () { return !!question(); }, args.questionMs || 90000, "BlueZ's request held for the dialog");
        await B.sleep(1000);
        var held = !!question() && question() === prompt();
        var top = document.body.lastElementChild === dialog().closest(".pr-dialog-layer");
        out.notes.push("request held at " + at() + ": the box's held request " + held + ", none drawn " + !ask() + ", the dialog on top " + top);
        return held && !ask() && top;
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 260000);
        await B.waitFor(function () { return bt() && bt().$id !== undefined && bt().IsAvailable === true; }, 20000, "the box's Bluetooth");
        var sel = await open();
        var run = args.run;
        if (/^(ds3|close|switch|move)$/.test(run)) {
            await pick(sel, 1, W.ds3, W.ds3Title);
            if (q(".bp-pair", dialog()).disabled) throw new Error("the run needs BlueZ 5.83 or later on the box");
            await pick(sel, 0, W.wii, W.wiiTitle);
        }
        if (run === "ds3" || run === "close" || run === "switch") {
            await pick(sel, 1, W.ds3, W.ds3Title);
            var p = pd();
            var shown = [text(".pr-dlg-title") === W.ds3Title, text(".bp-instructions") === p.InstructionsTextText,
                text(".bp-instructions").indexOf("this PC") < 0 && /this device/i.test(text(".bp-instructions")), q(".bp-steps", dialog()).hidden === true,
                text(".bp-pair") === W.pair && !q(".bp-pair", dialog()).disabled];
            out.notes.push("DualShock 3 shown: title " + shown[0] + ", paragraph PadForge's " + shown[1] + ", this device in this PC's place " + shown[2]
                + ", Wii steps hidden " + shown[3] + ", Pair " + shown[4]);
            record(FILE, 56, "picking Sony DualShock 3 titles the dialog Pair a DualShock 3 and shows its paragraph, with this device in this PC's place (PairDeviceDialog.xaml.cs 69)",
                shown.every(function (b) { return b === true; }));
            var heldOk;
            if (args.pad === "back") {
                // BlueZ asks nothing, so the run waits for the stand-in alone.
                await B.sleep(args.standinWaitMs || 15000);
                heldOk = !question() && !ask();
                out.notes.push("no request held or drawn at " + at() + ": " + heldOk);
            } else heldOk = await waitQuestion();
            if (run === "ds3" && args.pad === "late") {
                B.step("switch to the Wii and back, then pair");
                await pick(sel, 0, W.wii, W.wiiTitle);
                await B.waitFor(function () { return !question() && !prompt(); }, 10000, "the box to answer the request no");
                await pick(sel, 1, W.ds3, W.ds3Title);
                await B.sleep(1000);
                heldOk = heldOk && !question() && !ask();
                out.notes.push("back on the DualShock 3 with no request held or drawn at " + at() + ": " + heldOk);
                await realClick(q(".bp-pair", dialog()), W.pair);
                await B.waitFor(function () { var l = q(".bp-status", dialog()); return l && l.classList.contains("error"); }, 60000, "the verdict");
                var sl = q(".bp-status", dialog());
                var lv = [sl.textContent === W.ds3NoUsb, !q(".bp-pair", dialog()).hidden, !sel.disabled, text(".bp-cancel") === W.cancel];
                out.notes.push("verdict at " + at() + ": " + (lv[0] ? "PadForge's line to connect the pad" : sl.textContent === W.ds3Failed ? "PadForge's failed line" : "other")
                    + ", Pair back " + lv[1] + ", list takes a pick again " + lv[2] + ", Cancel " + lv[3]);
                record(FILE, 44, "Pair on a DualShock 3 whose cable request is gone from BlueZ says to connect it with a USB cable, and Pair comes back (PairDeviceDialog.xaml.cs 179)",
                    heldOk && lv.every(function (b) { return b === true; }));
                await realClick(q(".bp-cancel", dialog()), W.cancel);
                await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "Cancel to close the dialog");
            } else if (run === "ds3") {
                B.step("pair");
                await realClick(q(".bp-pair", dialog()), W.pair);
                await B.waitFor(function () { var s = q(".bp-status", dialog()); return s && (s.classList.contains("success") || s.classList.contains("error")); }, 60000, "the verdict");
                var s = q(".bp-status", dialog());
                var v = [s.textContent === W.ds3Success, s.classList.contains("success"), !q(".bp-last-step", dialog()).hidden,
                    /^Registering the controller with Linux Bluetooth/.test(text(".bp-last-step")), !!q(".bp-flame .flame.lit", dialog()),
                    !prompt(), q(".bp-pair", dialog()).hidden === true, text(".bp-cancel") === W.done];
                out.notes.push("verdict at " + at() + ": " + (v[0] ? "PadForge's Ready line" : s.textContent === W.ds3Failed ? "PadForge's failed line" : "other")
                    + ", in ember " + v[1] + ", step above shown " + v[2] + ", step above is the register step " + v[3]
                    + ", flame lit " + v[4] + ", request gone " + v[5] + ", Pair hidden " + v[6] + ", Cancel reads Done " + v[7]);
                record(FILE, 44, args.pad === "held" ? "Pair on a DualShock 3 that holds this radio's address while BlueZ has no record of it answers BlueZ's request, BlueZ keeps the pad, and the live line says Ready (PairDeviceDialog.xaml.cs 159)"
                    : args.pad === "back" ? "Pair on a DualShock 3 BlueZ keeps a record of, back from another host, writes this radio's address into it again, and the live line says Ready (PairDeviceDialog.xaml.cs 159)"
                    : "Pair on a DualShock 3 runs the pairing: the pad holds this radio's address, BlueZ keeps its record, and the live line says Ready in ember with the register step above it (PairDeviceDialog.xaml.cs 159)",
                    heldOk && v.every(function (b) { return b === true; }));
                await realClick(q(".bp-cancel", dialog()), W.done);
                await B.waitFor(function () { return bt().PairOpen === false && !dialog() && !pd(); }, 10000, "Done to close the dialog");
                out.notes.push("closed with Done");
            } else if (run === "close") {
                B.step("cancel with the request held");
                await realClick(q(".bp-cancel", dialog()), W.cancel);
                await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "Cancel to close the dialog");
                await B.sleep(2000);
                out.notes.push("after Cancel: request answered and gone " + !prompt() + ", none drawn " + !ask() + ", no question named " + !question());
                record(FILE, 41, "Cancel with BlueZ's cable request held closes the dialog, and the box answers the request no, since Pair was never pressed (PairDeviceDialog.xaml.cs 392)",
                    heldOk && !prompt() && !ask() && !question());
            } else {
                B.step("switch to the Wii with the request held");
                await pick(sel, 0, W.wii, W.wiiTitle);
                await B.sleep(2000);
                var sw2 = [!prompt(), !ask(), text(".pr-dlg-title") === W.wiiTitle,
                    !q(".bp-steps", dialog()).hidden && q(".bp-step-text", dialog()).textContent === W.step1];
                out.notes.push("after the switch: request answered and gone " + sw2[0] + ", none drawn " + sw2[1] + ", title " + sw2[2] + ", Wii steps shown " + sw2[3]);
                record(FILE, 53, "picking another family with BlueZ's cable request held has the box answer it no, and the Wii's steps show (PairDeviceDialog.xaml.cs 59)",
                    heldOk && sw2.every(function (b) { return b === true; }));
                await realClick(q(".bp-cancel", dialog()), W.cancel);
                await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "Cancel to close the dialog");
            }
        } else if (run === "move") {
            await pick(sel, 2, W.move, W.moveTitle);
            var mshown = text(".pr-dlg-title") === W.moveTitle && text(".bp-instructions").indexOf("this PC") < 0;
            out.notes.push("Move shown: title " + (text(".pr-dlg-title") === W.moveTitle) + ", no this PC " + (text(".bp-instructions").indexOf("this PC") < 0));
            await B.sleep(args.standinWaitMs || 30000);
            B.step("pair");
            await realClick(q(".bp-pair", dialog()), W.pair);
            await B.waitFor(function () { var s = q(".bp-status", dialog()); return s && (s.classList.contains("success") || s.classList.contains("error")); }, 60000, "the verdict");
            var sm = q(".bp-status", dialog());
            var mv = [sm.textContent === W.ds3Failed, sm.classList.contains("error"), /^Registering the controller with Linux Bluetooth/.test(text(".bp-last-step")),
                !q(".bp-flame .flame.lit", dialog()), !q(".bp-pair", dialog()).hidden, !sel.disabled];
            out.notes.push("verdict at " + at() + ": " + (mv[0] ? "PadForge's failed line" : sm.textContent === W.ds3Success ? "PadForge's Ready line" : "other")
                + ", in danger ink " + mv[1] + ", step above is the register step " + mv[2] + ", flame unlit " + mv[3]
                + ", Pair back " + mv[4] + ", list takes a pick again " + mv[5]);
            record(FILE, 44, "Pair on a Move writes this radio into it and reads it back, then stops at the register step with PadForge's failed line, since BlueZ keeps no Move record (PairDeviceDialog.xaml.cs 177)",
                mshown && mv.every(function (b) { return b === true; }));
            await realClick(q(".bp-cancel", dialog()), W.cancel);
            await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "Cancel to close the dialog");
        } else if (run === "wii") {
            await pick(sel, 0, W.wii, W.wiiTitle);
            out.notes.push("Wii shown: title " + (text(".pr-dlg-title") === W.wiiTitle) + ", steps " + !q(".bp-steps", dialog()).hidden
                + ", second step without this PC " + (qa(".bp-step-text", dialog())[1].textContent.indexOf("this PC") < 0) + ", search stopped " + (bt().IsSearching === false));
            B.step("search");
            await realClick(q(".bp-pair", dialog()), W.pair);
            await B.waitFor(function () { var s = q(".bp-status", dialog()); return s && (s.textContent === W.searching || s.textContent === W.nothingYet || s.classList.contains("error")); }, 20000, "the search's line");
            await B.sleep(args.searchMs || 12000);
            var sw = q(".bp-status", dialog());
            var looking = sw.textContent === W.nothingYet || sw.textContent === W.searching;
            out.notes.push("searching at " + at() + ": line " + (sw.textContent === W.nothingYet ? "nothing yet" : sw.textContent === W.searching ? "looking" : sw.classList.contains("error") ? "error" : "other")
                + ", Pair hidden " + q(".bp-pair", dialog()).hidden + ", list takes no pick " + sel.disabled + ", found rows " + qa(".bp-row", dialog()).length);
            record(FILE, 44, "Pair on the Wii family searches: the list and Pair stand down and the live line says it is looking (PairDeviceDialog.xaml.cs 195)",
                looking && q(".bp-pair", dialog()).hidden === true && sel.disabled === true);
            await realClick(q(".bp-cancel", dialog()), W.cancel);
            await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "Cancel to close the dialog");
            out.notes.push("closed with Cancel during the search");
        } else if (run === "words") {
            // The words that call the box this PC on Windows: the DualShock
            // 3's and the Move's paragraphs (79-80) and the Wii's second
            // step (PairDeviceDialog.xaml 82), read with no pad near.
            await pick(sel, 1, W.ds3, W.ds3Title);
            var p3 = pd();
            var refuses = q(".bp-pair", dialog()).disabled === true;
            out.notes.push(refuses ? "the box takes these controllers on their cable alone" : "the box takes these controllers over Bluetooth");
            if (refuses !== /yet\./.test(text(".bp-instructions"))) throw new Error("the dialog offers a pairing that it says cannot be, or the other way round");
            var d3 = [text(".pr-dlg-title") === W.ds3Title, text(".bp-instructions") === p3.InstructionsTextText,
                text(".bp-instructions").indexOf("this PC") < 0 && /this device/i.test(text(".bp-instructions"))];
            out.notes.push("DualShock 3: title " + d3[0] + ", paragraph the model's " + d3[1] + ", this device in this PC's place " + d3[2]);
            record(FILE, 56, "picking Sony DualShock 3 titles the dialog Pair a DualShock 3 and shows its paragraph, with this device in this PC's place (PairDeviceDialog.xaml.cs 69)",
                d3.every(function (b) { return b === true; }));
            await pick(sel, 2, W.move, W.moveTitle);
            var pm = pd();
            var dm = [text(".pr-dlg-title") === W.moveTitle, text(".bp-instructions") === pm.InstructionsTextText,
                text(".bp-instructions").indexOf("this PC") < 0 && /this device/i.test(text(".bp-instructions"))];
            out.notes.push("Move: title " + dm[0] + ", paragraph the model's " + dm[1] + ", this device in this PC's place " + dm[2]);
            record(FILE, 57, "picking PlayStation Move / Navigation titles the dialog Pair a Move or Navigation Controller and shows its paragraph, with this device in this PC's place (PairDeviceDialog.xaml.cs 79)",
                dm.every(function (b) { return b === true; }));
            await pick(sel, 0, W.wii, W.wiiTitle);
            var st = qa(".bp-step-text", dialog());
            var dw = [!q(".bp-steps", dialog()).hidden, st.length === 2 && st[0].textContent === W.step1,
                st.length === 2 && st[1].textContent.indexOf("this PC") < 0 && st[1].textContent.indexOf("this device") >= 0];
            out.notes.push("Wii: steps shown " + dw[0] + ", first step PadForge's " + dw[1] + ", second step with this device in this PC's place " + dw[2]);
            record(FILE, 82, "the Wii's second step reads this device in this PC's place",
                dw.every(function (b) { return b === true; }));
            await realClick(q(".bp-cancel", dialog()), W.cancel);
            await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "Cancel to close the dialog");
            out.notes.push("closed with Cancel");
        } else if (run === "wiiremote") {
            await pick(sel, 0, W.wii, W.wiiTitle);
            B.step("search with the stand-in remote on");
            await realClick(q(".bp-pair", dialog()), W.pair);
            // The page draws two Found lists, the box family's and
            // PadForge's, so the test reads the row that holds the name.
            var listed = await settle(function () {
                return qa(".bp-found .bp-name", dialog()).some(function (e) { return e.textContent === W.remote && shows(e); });
            }, args.foundMs || 90000);
            out.notes.push("remote listed " + listed + " at " + at());
            record(FILE, 160, "Pair on the Wii family lists a remote its search finds by name under Found (PairDeviceDialog.xaml.cs 235)", listed);
            await B.sleep(args.afterFoundMs || 20000);
            var sr = q(".bp-status", dialog());
            var paired = sr.textContent === W.paired.replace("{0}", W.remote);
            var looking = sr.textContent === W.searching;
            out.notes.push("after the remote at " + at() + ": line looking " + looking + ", paired line " + paired + ", success ink " + sr.classList.contains("success")
                + ", error line " + sr.classList.contains("error") + ", Pair hidden " + (q(".bp-pair", dialog()).hidden === true)
                + ", Cancel reads Done " + (text(".bp-cancel") === W.done) + ", list takes no pick " + (sel.disabled === true));
            if (paired) {
                record(FILE, 150, "A remote that reads connected on a later pass counts as paired: PadForge's line names it in success ink, Pair stands down and Cancel reads Done (PairDeviceDialog.xaml.cs 243 and 274-275)",
                    sr.classList.contains("success") && q(".bp-pair", dialog()).hidden === true && text(".bp-cancel") === W.done);
                await realClick(q(".bp-cancel", dialog()), W.done);
                await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "Done to close the dialog");
                out.notes.push("closed with Done");
            } else {
                record(FILE, 150, "Pair on the Wii family keeps looking while a listed remote's HID service is not on (PairDeviceDialog.xaml.cs 247)",
                    looking && q(".bp-pair", dialog()).hidden === true && sel.disabled === true);
                await realClick(q(".bp-cancel", dialog()), W.cancel);
                await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "Cancel to close the dialog");
                out.notes.push("closed with Cancel during the search");
            }
        } else {
            throw new Error("no such run: " + run);
        }
        out.ok = failed.length === 0;
        if (failed.length) out.notes.push("checks that did not hold: " + failed.join(", "));
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (pd()) { M.invoke(pd(), "Dismiss_Click"); out.notes.push("left dialog closed"); }
        else if (bt() && bt().PairOpen) { M.invoke(bt(), "ClosePair"); out.notes.push("left dialog closed"); }
        await B.sleep(500);
        if (prompt()) { M.invoke(prompt(), "Reject"); out.notes.push("left request rejected"); }
    }
    return out;
})()
