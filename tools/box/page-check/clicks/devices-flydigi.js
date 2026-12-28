// Clicks the Devices page's Controller Screen (pages/devices.js, the
// Settings card's device tools, DevicesPage.xaml 2813-2816) and its dialog
// (pages/devices-flydigi.js) on a box that reads a uhid stand-in for a
// Flydigi Apex 6 Pro (tools/linux-probe/uhid-persona.c). Without --set the
// stand-in is on its receiver (apex6-receiver.persona), and the run checks:
// - Another row's card shows no Controller Screen. Picking the stand-in's
//   row, found by Flydigi's IDs, shows it, tipped with PadForge's tooltip,
//   while the row's ShowFlydigiScreen and the view model's ShowDeviceTools
//   hold. PadForge sets ShowFlydigiScreen on the picked row only
//   (InputService.cs 6468-6476 at bb59658c8).
// - Its click sends FlydigiScreen_Click, the box holds the dialog as the
//   settings' FlydigiScreenDialog, and the page shows it with PadForge's
//   title and the line under it, Show listing the four sources with Chosen
//   Picture picked and its hint, the fit's row, the note for a pad on its
//   cable, Close, and Send off with no picture chosen.
// - Picking Profile Name sets SourceBoxSelectedIndex 2: its hint, no fit
//   row, one frame and its time, and Send on.
// - Send stops at once with PadForge's words for a pad that is not on its
//   cable, and Close and Send read as before.
// - With --set '{"leave":true}' the stand-in's time runs out while the
//   dialog is open, and Send goes off as the pad's session goes
//   (FlydigiScreenDialog.xaml.cs 86-88 and 248-249).
// - Close closes the dialog.
// With --set '{"wired":true}' the stand-in is on its cable
// (apex6-wired.persona). Its send writes the screen's upgrade command and
// then waits for a port the box does not list, and the run checks:
// - Send turns Close to Cancel and the lists and Send off, shows the bar,
//   and the status line goes through PadForge's steps.
// - Cancel asks PadForge's question as the settings' confirm over the
//   dialog. Keep Sending leaves the dialog and the send, a second Cancel
//   asks again, and Stop closes the dialog.
// - The dialog opened again sends with no word of a send still running,
//   and the send left alone ends with PadForge's words for a port that did
//   not appear.
// - Two more sends end while the question is up: Close reads Close again
//   under it, Keep Sending then leaves the dialog with the port's words, and
//   Stop closes it (OnClosing, 386-401). Give box-click.py --limit 330.
// With --set '{"pictures":true}' the stand-in is on its receiver, and the
// run gives the dialog pictures. The computer's file picker is stood in for:
// the page gets the run's own files when it opens one. It checks:
// - Choose Picture takes a PNG, and the preview shows the frame PadForge
//   makes of it, pixel for pixel, for each of the three fits, worked out
//   here from FlydigiScreenFormat.cs 40-59, 72-88 and 96-152.
// - A GIF whose frames sit at places of their own, one of them see-through
//   and one cleared after it, makes PadForge's frames
//   (FlydigiScreenPictures.cs 77-118), which the page turns in their order
//   at the first frame's delay.
// - A file that holds no picture shows PadForge's notice over the dialog,
//   and the picture before it stays (251-261).
// - Profile Picture takes a picture for the active profile, which the
//   dialog shows again when it is opened again, and Remove Profile Picture
//   takes it away.
// With --set '{"port":true}' the stand-in is a pad on its cable whose screen's
// port comes (tools/linux-probe/flydigi-screen.py), and the run sends a PNG
// and then a GIF of four frames to it. It checks:
// - Send goes through PadForge's steps, each percent no lower than the one
//   before, and ends with PadForge's words for a picture that went.
// - Close reads Close again and Send is on for the next one.
// It notes the size and CRC-32 of the frames PadForge makes of each picture,
// worked out here from FlydigiScreenFormat.cs, which the stand-in prints of
// the bytes that came in at its end.
// The active profile must have no picture of its own when it starts.
// Each step reads the box's values on a fresh connection too. The run
// changes no setting, and it ends with the dialog closed and the page where
// it started.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var wired = args.wired === true, leave = args.leave === true, pictures = args.pictures === true, port = args.port === true;
    var out = B.result("Views/DevicesPage.xaml");
    var DLG = "Views/FlydigiScreenDialog.xaml";
    // PadForge's words (Resources/Strings/Strings.resx at bb59658c8, by
    // line): 1588, 1589, 1623, 1624, 1603, 1629, the sources 1610, 1607,
    // 1605 and 1606, the fits 1630-1632, the hints 1625 and 1627, 1635,
    // 1638, the steps 1641-1643, the failures 1651, 1652, 1655, 1661,
    // 1664, 1667 and 1668, 1634, 1669 and 1670, and Close 4674, Cancel 63
    // and Stop 105.
    var TOOL = "Controller Screen\u2026", TIP = "Sends a picture to the controller\u2019s screen: a picture or GIF you choose, or the active profile\u2019s picture, name or number. The controller keeps it until the next one.", TITLE = "Controller Screen", SUBTITLE = "Nothing reaches the controller until you send.", SHOW = "Show", FIT = "Fit";
    var SOURCES = ["Chosen Picture", "Profile Picture", "Profile Name", "Profile Number"], FITS = ["Fill the Screen", "Show the Whole Picture", "Stretch to the Screen"];
    var HINT_PICTURE = "A picture or GIF you choose, fitted to the screen\u2019s 160 by 80 pixels. The controller keeps it until you send another.", HINT_NAME = "The active profile\u2019s name as it is when you send. The controller keeps it through profile switches.", SIZE = "Frames: {0}. Sending takes about {1}.", NOTE = "Connect the controller by cable. It restarts on its own about 15 seconds after the picture is in.";
    var STEPS = ["Starting\u2026", "Switching the controller\u2026", "Waiting for the screen\u2019s port\u2026"];
    var NOT_WIRED = "Connect the controller by cable. Its screen takes a picture over USB only.", NO_PORT = "The screen\u2019s port did not appear. Switch the controller off and on with its own switch, connect it by cable, and send again.", NO_REPLY = "The screen stopped answering. Switch the controller off and on with its own switch and send again.", CANCELED = "Stopped. Switch the controller off and on with its own switch before you send again.";
    var BUSY = "A picture is already going to this controller. Wait for it to finish.", NOT_SENT = "The controller did not take the command that readies it, so nothing was sent. Check that it is connected and send again.", FAULT = "The send stopped on an error in PadForge. The log file has the details.";
    var SEND = "Send", ASK = "A picture is still going to the controller. Stop the send?", KEEP = "Keep Sending", CLOSE = "Close", CANCEL = "Cancel", STOP = "Stop";
    // One frame at the Apex 6 Pro's 7.3 s a frame, rounded up to whole
    // seconds (FlydigiScreenDialog.xaml.cs 216-218, FlydigiScreenSender.cs
    // 127-132).
    var SIZE_ONE = SIZE.replace("{0}", "1").replace("{1}", "0:08");
    // The picture parts' words, by line: 1618, 1619, 1620, 1622 and 437.
    var CHOOSE = "Choose Picture\u2026", CHOOSE_FOR = ["Choose Picture for ", "\u2026"], REMOVE = "Remove Profile Picture", FAILED = "That file holds no picture PadForge can read.", PREVIEW = "Preview";
    // Flydigi's IDs, which both persona files give the stand-in.
    var VID = 0x37D7, PID = 0x2502;
    var startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function settings() { var r = M.root(); return r && r.Main ? known(r.Main.Settings) : null; }
    function devices() { return M.root().Devices; }
    function dlg() { var s = settings(); return s ? known(s.FlydigiScreenDialog) : null; }
    function asked() { var s = settings(); return s ? known(s.ConfirmDialog) : null; }
    function dialogEl() { var d = q(".pr-dialog.fs-dialog"); return shown(d) ? d : null; }
    function confirmEl() { var d = q(".cf-dialog"); return shown(d) ? d : null; }
    function foot(d) { return Array.prototype.slice.call(d.querySelectorAll(".pr-dlg-foot > button")); }
    function words(d, sel) { var t = q(sel, d); return t ? t.textContent : null; }
    function lists(d) { return d.querySelectorAll("select.fs-select"); }
    function items(sel) { return Array.prototype.map.call(sel.options, function (o) { return o.textContent; }); }
    function same(a, b) { return a.length === b.length && a.every(function (x, i) { return x === b[i]; }); }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    async function press(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function tool() {
        return Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-settings .dv-tools .dv-device-button"),
            function (b) { return shown(b) && b.textContent === TOOL; })[0] || null;
    }
    // The status line's words, given in full when they are among the
    // words above, and by their length when not.
    function status(d) {
        var t = words(d, ".fs-status");
        var expected = [NOT_WIRED, NO_PORT, NO_REPLY, CANCELED, BUSY, NOT_SENT, FAULT].concat(STEPS);
        if (t === null) return "nothing";
        return expected.indexOf(t) >= 0 || t === "" ? JSON.stringify(t) : t.length + " letters of words outside this run's list";
    }

    // The stand-in's row picked and Controller Screen pressed. With other,
    // another row is picked first, whose card shows no Controller Screen.
    async function open(vm, row, other) {
        if (other) {
            var o = list(vm.Devices).filter(function (r) { return r && r !== row && r.IsOnline === true && rowElOf(r); })[0];
            if (o) {
                await press(rowElOf(o).querySelector(".dv-namecell") || rowElOf(o), "another row");
                await B.waitFor(function () { return vm.SelectedDevice === o && vm.PickedCount === 1; }, 8000, "the other row's pick");
                await B.sleep(500);
                check(!tool(), "Controller Screen shows on a row with no Flydigi screen");
                out.notes.push("another row's card shows no Controller Screen");
            } else {
                out.notes.push("no other online row to compare with");
            }
        }
        if (vm.SelectedDevice !== row || vm.PickedCount !== 1) {
            await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), "the stand-in's row");
            await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, "the stand-in's pick");
        }
        await B.waitFor(function () { return vm.ShowDeviceTools === true && row.ShowFlydigiScreen === true && tool(); }, 8000, "Controller Screen");
        // The card is made again as the pick's members arrive, so the
        // button is read again once it has settled.
        await B.sleep(600);
        var b = await B.waitFor(tool, 4000, "Controller Screen after the card settled");
        check(b.title === TIP, "Controller Screen is not tipped with PadForge's tooltip");
        var heard = B.asks(["FlydigiScreen_Click"]);
        try {
            await press(b, "Controller Screen");
            await B.waitFor(function () { return dlg() && dialogEl(); }, 8000, "the Controller Screen dialog");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === vm.$id, "Controller Screen sent " + heard.got.length + " calls");
        return dialogEl();
    }

    // Profile Name picked on Show, read on the page.
    async function pickName(d) {
        await B.comboPick(lists(d)[0], function (o) { return o.textContent === SOURCES[2]; }, "Show");
        await B.waitFor(function () {
            var x = dlg();
            return x && x.SourceBoxSelectedIndex === 2 && words(d, ".fs-hint") === HINT_NAME && words(d, ".fs-size") === SIZE_ONE;
        }, 8000, "Profile Name's hint and size");
    }

    async function onReceiver(vm, row) {
        var d = await open(vm, row, true), o = dlg();
        check(words(d, ".pr-dlg-title") === TITLE, "the dialog is not titled " + TITLE);
        check(words(d, ".pr-dlg-subtitle") === SUBTITLE, "the line under the title is not PadForge's");
        var sel = lists(d), f = foot(d);
        check(sel.length === 2, "the dialog has " + sel.length + " lists");
        check(same(items(sel[0]), SOURCES), "Show does not list PadForge's four sources");
        check(sel[0].selectedIndex === 0 && B.comboShows(sel[0]) === SOURCES[0], "Show does not show " + SOURCES[0]);
        var labels = Array.prototype.map.call(d.querySelectorAll(".fs-label"), function (l) { return l.textContent; });
        check(same(labels, [SHOW, FIT]), "the rows' labels are not Show and Fit");
        var body = q(".fs-body", d);
        check(body.scrollWidth <= body.clientWidth, "the window cuts " + (body.scrollWidth - body.clientWidth) + " of its rows' width");
        check(words(d, ".fs-hint") === HINT_PICTURE, "the hint is not Chosen Picture's");
        check(shown(sel[1].closest(".setting-row")) && same(items(sel[1]), FITS) && sel[1].selectedIndex === 0,
            "the fit's row does not show PadForge's three fits with Fill the Screen picked");
        check(words(d, ".fs-size") === "" && !shown(q(".fs-size", d)), "the size line shows with no picture");
        check(words(d, ".fs-model") === NOTE, "the note is not the one for a pad on its cable");
        check(!shown(q(".fs-progress", d)), "the bar shows before a send");
        check(f.length === 2 && f[0].textContent === CLOSE && f[1].textContent === SEND, "the foot is not Close then Send");
        check(f[1].disabled === true, "Send is on with no picture chosen");
        var fr = await B.fresh();
        check(fr.get(o.$id, "SendButtonIsEnabled") === false && fr.get(o.$id, "SourceBoxSelectedIndex") === 0
            && fr.get(o.$id, "FitRowVisible") === true && fr.get(o.$id, "SizeTextText") === "", "the box's dialog differs on a fresh connection");
        out.records.push({ line: 2813, check: "picking a Flydigi Apex 6 Pro's row shows the Settings card with Controller Screen, a DeviceButton "
            + "tipped with PadForge's tooltip, while the row's ShowFlydigiScreen and the view model's ShowDeviceTools hold, and another row's "
            + "card shows none. Its click sends FlydigiScreen_Click, the box holds the Controller Screen dialog as the settings' and the page "
            + "shows it, titled Controller Screen with PadForge's line under the title" });
        out.records.push({ line: 26, file: DLG, check: "the window is wide enough for the picture and the rows beside it" });
        out.records.push({ line: 79, file: DLG, check: "the note under the size line reads PadForge's words for a pad that uploads over its cable" });

        await pickName(d);
        check(!shown(sel[1].closest(".setting-row")), "the fit's row shows for Profile Name");
        check(f[1].disabled === false, "Send is off with Profile Name's frame");
        fr = await B.fresh();
        check(fr.get(o.$id, "SourceBoxSelectedIndex") === 2 && fr.get(o.$id, "SizeTextText") === SIZE_ONE
            && fr.get(o.$id, "SendButtonIsEnabled") === true && fr.get(o.$id, "FitRowVisible") === false
            && fr.get(o.$id, "HintTextText") === HINT_NAME, "the box's dialog differs after Profile Name on a fresh connection");
        out.records.push({ line: 49, file: DLG, check: "Show lists PadForge's four sources with Chosen Picture picked, and picking Profile Name "
            + "sets SourceBoxSelectedIndex 2, read on a fresh connection" });
        out.records.push({ line: 53, file: DLG, check: "the hint under Show reads Chosen Picture's words, then Profile Name's once it is picked" });
        out.records.push({ line: 55, file: DLG, check: "Fit's row shows for Chosen Picture with PadForge's three fits, Fill the Screen picked, and "
            + "goes for Profile Name, read on a fresh connection" });
        out.records.push({ line: 78, file: DLG, check: "the size line is empty with no picture and reads one frame and 0:08 for Profile Name's "
            + "frame on an Apex 6 Pro, read on a fresh connection" });

        var heard = B.asks(["SendButton_Click"]);
        try {
            await press(f[1], SEND);
            await B.waitFor(function () { return words(d, ".fs-status") === NOT_WIRED; }, 8000, "PadForge's words for a pad on its receiver");
        } catch (err) {
            throw new Error(String(err && err.message || err) + ", the status line holds " + status(d));
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === o.$id, "Send sent " + heard.got.length + " calls");
        await B.waitFor(function () { return f[0].textContent === CLOSE && f[1].disabled === false && !sel[0].disabled; }, 4000,
            "Close and Send as before the send");
        check(shown(q(".fs-progress", d)), "the bar does not show after Send");
        fr = await B.fresh();
        check(fr.get(o.$id, "StatusTextText") === NOT_WIRED && fr.get(o.$id, "CloseButtonContent") === CLOSE
            && fr.get(o.$id, "SendButtonIsEnabled") === true && fr.get(o.$id, "SendProgressVisible") === true,
            "the box's dialog differs after the send on a fresh connection");
        if (leave) {
            // The stand-in's time runs out with the dialog open. The pad's
            // session goes, and PadForge's hook posts UpdateButtons, which
            // turns Send off (86-88 and 248-249).
            var since = Date.now();
            await B.waitFor(function () { var x = dlg(); return x === o && x.SendButtonIsEnabled === false && f[1].disabled === true; },
                120000, "Send to go off as the pad's session goes");
            out.notes.push("Send went off " + Math.round((Date.now() - since) / 1000) + " s into the wait");
            fr = await B.fresh();
            check(fr.get(o.$id, "SendButtonIsEnabled") === false && fr.get(o.$id, "CloseButtonContent") === CLOSE,
                "the box's dialog differs after the session went on a fresh connection");
        }
        out.records.push({ line: 20, file: DLG, check: "Send sends SendButton_Click, which for a pad on its receiver ends at once with PadForge's "
            + "words to connect it by cable, and Send is on again" + (leave ? ", until the pad's session goes with the dialog open, which "
            + "turns Send off" : "") + ", read on a fresh connection" });
        out.records.push({ line: 82, file: DLG, check: "the status line reads PadForge's words for the send's end, read on a fresh connection" });

        var s = settings();
        await press(f[0], CLOSE);
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "the dialog to close");
        fr = await B.fresh();
        check(!fr.get(s.$id, "FlydigiScreenDialog"), "the box still holds the dialog on a fresh connection");
        out.records.push({ line: 18, file: DLG, check: "Close sends Cancel, which closes the dialog, and the settings hold none, read on a fresh "
            + "connection" });
    }

    async function onCable(vm, row) {
        var d = await open(vm, row, false), o = dlg();
        check(words(d, ".fs-model") === NOTE, "the note is not the one for a pad on its cable");
        await pickName(d);
        var sel = lists(d), f = foot(d);
        var heard = B.tap(o.$id, ["StatusTextText"]), seen = [];
        try {
            await press(f[1], SEND);
            await B.waitFor(function () { return words(d, ".fs-status") === STEPS[2]; }, 15000, "the step that waits for the port");
        } catch (err) {
            throw new Error(String(err && err.message || err) + ", the status line holds " + status(d));
        } finally {
            seen = heard.stop().map(function (c) { return c.value; });
        }
        var order = seen.filter(function (t) { return STEPS.indexOf(t) >= 0; }).map(function (t) { return STEPS.indexOf(t); });
        check(order.length === seen.length && order.every(function (n, i) { return i === 0 || n >= order[i - 1]; }),
            "the status line's steps came out of PadForge's order");
        out.notes.push("steps heard: " + order.map(function (n) { return ["Starting", "Switching", "Waiting"][n]; }).join(", "));
        check(f[0].textContent === CANCEL && f[1].disabled === true && sel[0].disabled === true, "the send left Close, Send or Show as they were");
        check(shown(q(".fs-progress", d)), "the bar does not show during the send");
        var fr = await B.fresh();
        check(fr.get(o.$id, "CloseButtonContent") === CANCEL && fr.get(o.$id, "SourceBoxIsEnabled") === false
            && fr.get(o.$id, "SendButtonIsEnabled") === false && fr.get(o.$id, "StatusTextText") === STEPS[2],
            "the box's dialog differs during the send on a fresh connection");

        async function ask(what) {
            await press(f[0], CANCEL);
            var c = await B.waitFor(confirmEl, 5000, "the question after " + what);
            check(words(c, ".pr-dlg-title") === TITLE && words(c, ".pr-dlg-subtitle") === ASK, "the question is not PadForge's after " + what);
            var cf = foot(c);
            check(cf.length === 2 && cf[0].textContent === KEEP && cf[1].textContent === STOP && cf[1].classList.contains("ember-destructive"),
                "the question's foot is not Keep Sending then Stop after " + what);
            var over = c.closest(".pr-dialog-layer"), under = d.closest(".pr-dialog-layer");
            check(!!over && !!under && (under.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
                && under.hasAttribute("inert") && !over.hasAttribute("inert"), "the question is not over the dialog after " + what);
            check(!!asked() && dlg() === o, "the box does not hold the question over the dialog after " + what);
            return cf;
        }
        var cf = await ask("the first Cancel");
        await press(cf[0], KEEP);
        await B.waitFor(function () { return !confirmEl() && !asked(); }, 5000, "the question to close on Keep Sending");
        await B.sleep(500);
        check(dlg() === o && dialogEl() === d && f[0].textContent === CANCEL, "Keep Sending did not keep the dialog and the send");
        fr = await B.fresh();
        check(fr.get(o.$id, "CloseButtonContent") === CANCEL && fr.get(o.$id, "StatusTextText") === STEPS[2],
            "the send did not go on after Keep Sending on a fresh connection");
        cf = await ask("a second Cancel");
        var s = settings();
        await press(cf[1], STOP);
        await B.waitFor(function () { return !confirmEl() && !asked() && !dlg() && !dialogEl(); }, 8000, "Stop to close the question and the dialog");
        fr = await B.fresh();
        check(!fr.get(s.$id, "FlydigiScreenDialog") && !fr.get(s.$id, "ConfirmDialog"),
            "the box still holds the dialog or the question on a fresh connection");
        out.records.push({ line: 80, file: DLG, check: "the send's bar shows from Send on" });

        d = await open(vm, row, false);
        o = dlg();
        await pickName(d);
        f = foot(d);
        var heard2 = B.tap(o.$id, ["StatusTextText"]), seen2 = [];
        try {
            await press(f[1], SEND);
            await B.waitFor(function () { return words(d, ".fs-status") === NO_PORT; }, 60000, "PadForge's words for a port that did not appear");
        } catch (err) {
            throw new Error(String(err && err.message || err) + ", the status line holds " + status(d));
        } finally {
            seen2 = heard2.stop().map(function (c) { return c.value; });
        }
        check(seen2.indexOf(BUSY) < 0, "the second send was refused as one already running");
        await B.waitFor(function () { return f[0].textContent === CLOSE && f[1].disabled === false; }, 4000, "Close and Send after the send");
        fr = await B.fresh();
        check(fr.get(o.$id, "StatusTextText") === NO_PORT && fr.get(o.$id, "CloseButtonContent") === CLOSE
            && fr.get(o.$id, "SendButtonIsEnabled") === true, "the box's dialog differs after the send on a fresh connection");

        // Two sends whose question is still up when they end. The send's
        // end runs in the question's frame, and the close then goes on with
        // no send to stop (393-401). NoPort comes 35 s after Send, the 5 s
        // settle and the 30 s wait (FlydigiScreenSender.cs 225-228 and
        // 239-250), so Cancel goes 31 s after Send.
        async function endUnderQuestion(answer) {
            var t0 = Date.now();
            await press(f[1], SEND);
            await B.waitFor(function () { return words(d, ".fs-status") === STEPS[2]; }, 15000, "the step that waits for the port");
            var wait = t0 + 31000 - Date.now();
            if (wait > 0) await B.sleep(wait);
            check(dlg() === o && o.CloseButtonContent === CANCEL, "the send ended before Cancel");
            var cf = await ask("Cancel late in a send");
            await B.waitFor(function () { var x = dlg(); return x === o && x.StatusTextText === NO_PORT && x.CloseButtonContent === CLOSE; },
                15000, "the send to end under the question");
            check(!!confirmEl() && !!asked(), "the question went away as the send ended");
            var s = settings(), fr = await B.fresh();
            check(fr.get(o.$id, "StatusTextText") === NO_PORT && fr.get(o.$id, "CloseButtonContent") === CLOSE
                && !!fr.get(s.$id, "ConfirmDialog"), "the box's dialog differs with the question up on a fresh connection");
            if (answer === KEEP) {
                await press(cf[0], KEEP);
                await B.waitFor(function () { return !confirmEl() && !asked(); }, 5000, "the question to close on Keep Sending");
                await B.sleep(500);
                check(dlg() === o && dialogEl() === d && f[0].textContent === CLOSE && f[1].disabled === false
                    && words(d, ".fs-status") === NO_PORT, "Keep Sending did not leave the dialog with Close and the port's words");
                fr = await B.fresh();
                check(fr.get(o.$id, "CloseButtonContent") === CLOSE && fr.get(o.$id, "SendButtonIsEnabled") === true
                    && !fr.get(s.$id, "ConfirmDialog"), "the box's dialog differs after Keep Sending on a fresh connection");
            } else {
                await press(cf[1], STOP);
                await B.waitFor(function () { return !confirmEl() && !asked() && !dlg() && !dialogEl(); }, 8000,
                    "Stop to close the question and the dialog");
                fr = await B.fresh();
                check(!fr.get(s.$id, "FlydigiScreenDialog") && !fr.get(s.$id, "ConfirmDialog"),
                    "the box still holds the dialog or the question on a fresh connection");
            }
        }
        await endUnderQuestion(KEEP);
        await endUnderQuestion(STOP);
        out.records.push({ line: 18, file: DLG, check: "while a send runs Close reads Cancel, and it asks PadForge's question as the settings' "
            + "confirm over the dialog: Keep Sending closes the question and the send goes on, and Stop closes the question and the dialog. "
            + "A send that ends while the question is up turns Close back under it, and then Keep Sending leaves the dialog with the port's "
            + "words and Stop closes it, read on a fresh connection" });
        out.records.push({ line: 82, file: DLG, check: "the status line goes through PadForge's steps for a pad on its cable, and a send "
            + "ends with PadForge's words for a port that did not appear, left alone or under the question, read on a fresh connection" });
    }

    // PadForge's rounding to the nearest, a half to the even one.
    function nearest(v) {
        var f = Math.floor(v), d = v - f;
        return d < 0.5 ? f : d > 0.5 ? f + 1 : f + f % 2;
    }
    // A channel as the pad holds it, five or six bits, and back.
    function five(v) { var q = Math.min(31, Math.floor((v + 4) / 8)); return (q << 3) | (q >> 2); }
    function six(v) { var q = Math.min(63, Math.floor((v + 2) / 4)); return (q << 2) | (q >> 4); }
    // The preview PadForge makes of a picture { w, h, rgb }: brought to 160
    // by 80 by the fit, then to the pad's colors and back.
    function preview(p, fit) {
        var sx = 0, sy = 0, sw = p.w, sh = p.h, dx = 0, dy = 0, dw = 160, dh = 80, s;
        if (fit === 0) {
            s = Math.max(160 / p.w, 80 / p.h);
            sw = Math.max(1, Math.min(p.w, nearest(160 / s)));
            sh = Math.max(1, Math.min(p.h, nearest(80 / s)));
            sx = Math.floor((p.w - sw) / 2);
            sy = Math.floor((p.h - sh) / 2);
        } else if (fit === 1) {
            s = Math.min(160 / p.w, 80 / p.h);
            dw = Math.max(1, nearest(p.w * s));
            dh = Math.max(1, nearest(p.h * s));
            dx = Math.floor((160 - dw) / 2);
            dy = Math.floor((80 - dh) / 2);
        }
        var o = new Uint8Array(160 * 80 * 3);
        for (var y = 0; y < dh; y++) {
            var y0 = sy + Math.floor(y * sh / dh), y1 = Math.max(y0 + 1, sy + Math.floor((y + 1) * sh / dh));
            for (var x = 0; x < dw; x++) {
                var x0 = sx + Math.floor(x * sw / dw), x1 = Math.max(x0 + 1, sx + Math.floor((x + 1) * sw / dw));
                var sum = [0, 0, 0], n = 0, at = ((dy + y) * 160 + dx + x) * 3;
                for (var py = y0; py < y1; py++)
                    for (var px = x0; px < x1; px++, n++)
                        for (var c = 0; c < 3; c++) sum[c] += p.rgb[(py * p.w + px) * 3 + c];
                for (var k = 0; k < 3; k++) o[at + k] = Math.floor(sum[k] / n);
            }
        }
        for (var i = 0; i < o.length; i += 3) {
            o[i] = five(o[i]);
            o[i + 1] = six(o[i + 1]);
            o[i + 2] = five(o[i + 2]);
        }
        return o;
    }
    // A picture with a color of its own at every place, and its PNG file.
    function many(w, h) {
        var rgb = new Uint8Array(w * h * 3);
        for (var y = 0; y < h; y++)
            for (var x = 0; x < w; x++) {
                var at = (y * w + x) * 3;
                rgb[at] = Math.floor(x * 255 / (w - 1));
                rgb[at + 1] = Math.floor(y * 255 / (h - 1));
                rgb[at + 2] = (x * 7) ^ (y * 5);
            }
        return { w: w, h: h, rgb: rgb };
    }
    function pngFile(name, p) {
        var c = document.createElement("canvas"), g = c.getContext("2d");
        c.width = p.w;
        c.height = p.h;
        var d = g.createImageData(p.w, p.h);
        for (var i = 0; i < p.w * p.h; i++) {
            d.data[i * 4] = p.rgb[i * 3];
            d.data[i * 4 + 1] = p.rgb[i * 3 + 1];
            d.data[i * 4 + 2] = p.rgb[i * 3 + 2];
            d.data[i * 4 + 3] = 255;
        }
        g.putImageData(d, 0, 0);
        var bin = atob(c.toDataURL("image/png").split(",")[1]), b = new Uint8Array(bin.length);
        for (var k = 0; k < bin.length; k++) b[k] = bin.charCodeAt(k);
        return new File([b], name, { type: "image/png" });
    }
    // The GIF's colors: 0 black, then five more.
    var COLORS = [[0, 0, 0], [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [200, 100, 50]];
    // Each frame's place, size, delay in hundredths, disposal, see-through
    // color or -1, and the color at each of its places.
    var GIF = [
        { x: 0, y: 0, w: 160, h: 80, wait: 12, after: 1, clear: -1, at: function (x, y) { return 1 + ((x >> 4) + (y >> 4)) % 2 * 4; } },
        { x: 40, y: 20, w: 80, h: 40, wait: 30, after: 2, clear: -1, at: function () { return 2; } },
        { x: 10, y: 5, w: 60, h: 60, wait: 5, after: 1, clear: 4, at: function (x, y) { return (x + y) % 3 ? 3 : 4; } },
        { x: 100, y: 50, w: 60, h: 30, wait: 5, after: 0, clear: -1, at: function (x) { return x < 30 ? 4 : 5; } }
    ];
    function gifFile(name) {
        var b = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];
        function two(v) { b.push(v & 255, v >> 8); }
        two(160);
        two(80);
        b.push(0xF6, 0, 0);
        for (var i = 0; i < 128; i++) b.push.apply(b, COLORS[i] || [0, 0, 0]);
        GIF.forEach(function (f) {
            b.push(0x21, 0xF9, 4, (f.after << 2) | (f.clear >= 0 ? 1 : 0));
            two(f.wait);
            b.push(Math.max(0, f.clear), 0, 0x2C);
            two(f.x);
            two(f.y);
            two(f.w);
            two(f.h);
            // Codes of 8 bits, a byte each: 0x80 clears the table, before it
            // grows past them, and 0x81 ends.
            b.push(0, 7);
            var codes = [];
            for (var n = 0; n < f.w * f.h; n++) {
                if (n % 120 === 0) codes.push(0x80);
                codes.push(f.at(n % f.w, Math.floor(n / f.w)));
            }
            codes.push(0x81);
            for (var c = 0; c < codes.length; c += 255) {
                var part = codes.slice(c, c + 255);
                b.push(part.length);
                b.push.apply(b, part);
            }
            b.push(0);
        });
        b.push(0x3B);
        return new File([new Uint8Array(b)], name, { type: "image/gif" });
    }
    // PadForge's canvas after each frame.
    function gifFrames() {
        var rgb = new Uint8Array(160 * 80 * 3);
        function put(x, y, c) { rgb.set(c, (y * 160 + x) * 3); }
        return GIF.map(function (f) {
            function each(what) { for (var y = 0; y < f.h; y++) for (var x = 0; x < f.w; x++) what(x, y); }
            each(function (x, y) { var c = f.at(x, y); if (c !== f.clear) put(f.x + x, f.y + y, COLORS[c]); });
            var now = { w: 160, h: 80, rgb: rgb.slice() };
            if (f.after === 2) each(function (x, y) { put(f.x + x, f.y + y, COLORS[0]); });
            return now;
        });
    }
    // How many of a drawn picture's pixels differ from the preview's.
    async function unlike(img, want) {
        await img.decode();
        check(img.naturalWidth === 160 && img.naturalHeight === 80, "the preview's picture is " + img.naturalWidth + " by " + img.naturalHeight);
        var c = document.createElement("canvas"), g = c.getContext("2d");
        c.width = 160;
        c.height = 80;
        g.drawImage(img, 0, 0);
        var d = g.getImageData(0, 0, 160, 80).data, n = 0;
        for (var i = 0; i < 160 * 80; i++)
            if (d[i * 4] !== want[i * 3] || d[i * 4 + 1] !== want[i * 3 + 1] || d[i * 4 + 2] !== want[i * 3 + 2]) n++;
        return n;
    }
    function pictureOf(src) {
        var i = new Image();
        i.src = src;
        return i;
    }
    var ownClick = HTMLInputElement.prototype.click, offered = null;
    // The computer's file picker answered with one file.
    function answerPicker(file) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownClick;
            offered = this.accept;
            var input = this, dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }
    function pngs(o) { return list(o.PreviewPngs); }
    function size(n, time) { return SIZE.replace("{0}", String(n)).replace("{1}", time); }

    async function withPictures(vm, row) {
        var d = await open(vm, row, false), o = dlg(), sel = lists(d);
        var img = q("img.fs-preview-image", d), choose = d.querySelectorAll(".fs-column > .fs-button");
        check(!!img && img.alt === PREVIEW && !shown(img) && pngs(o).length === 0, "the preview shows a picture before one is chosen");
        check(choose.length === 3 && shown(choose[0]) && !choose[0].disabled && choose[0].textContent === CHOOSE
            && !shown(choose[1]) && !shown(choose[2]), "Chosen Picture does not show Choose Picture alone");

        // One PNG through the three fits.
        async function fits(p, fit, what) {
            var want = preview(p, fit);
            await B.waitFor(function () { return pngs(o).length === 1 && shown(img) && img.src === pngs(o)[0]; }, 8000, what);
            var bad = await unlike(img, want);
            check(bad === 0, what + " differs from PadForge's in " + bad + " pixels");
            var f = await B.fresh(), first = list(f.get(o.$id, "PreviewPngs"))[0];
            check(await unlike(pictureOf(first), want) === 0, what + " differs from PadForge's on a fresh connection");
        }
        var p = many(200, 160);
        answerPicker(pngFile("box-click-one.png", p));
        await press(choose[0], CHOOSE);
        await fits(p, 0, "Fill the Screen's picture");
        check(offered === ".png,.jpg,.jpeg,.bmp,.gif", "the file picker offers " + offered);
        check(words(d, ".fs-size") === SIZE_ONE && foot(d)[1].disabled === false, "the size line or Send is not as for one frame");
        var box = img.getBoundingClientRect();
        check(Math.round(box.width) === 320 && Math.round(box.height) === 160, "the preview is " + box.width + " by " + box.height);
        for (var n = 1; n < 3; n++) {
            var before = pngs(o)[0];
            await B.comboPick(sel[1], (function (w) { return function (x) { return x.textContent === w; }; })(FITS[n]), FIT);
            await B.waitFor(function () { return o.FitBoxSelectedIndex === n && pngs(o)[0] !== before; }, 8000, FITS[n]);
            await fits(p, n, FITS[n] + "'s picture");
        }
        out.records.push({ line: 59, file: DLG, check: "picking each fit draws the picture again as PadForge's lines make it, pixel for pixel, "
            + "read on a fresh connection" });

        // The GIF, under Stretch, which its own size leaves as it is.
        answerPicker(gifFile("box-click-two.gif"));
        await press(choose[0], CHOOSE);
        await B.waitFor(function () { return pngs(o).length === GIF.length; }, 8000, "the GIF's frames");
        var want = gifFrames(), all = pngs(o).slice();
        for (var g = 0; g < all.length; g++) {
            var bad = await unlike(pictureOf(all[g]), preview(want[g], 2));
            check(bad === 0, "the GIF's frame " + (g + 1) + " differs from PadForge's in " + bad + " pixels");
        }
        var time = Math.ceil(GIF.length * 7.3);
        check(words(d, ".fs-size") === size(GIF.length, "0:" + (time < 10 ? "0" : "") + time), "the size line does not read the GIF's frames and time");
        check(o.PreviewIntervalMs === 120, "the frames' time is " + o.PreviewIntervalMs);
        var turns = [], watch = new MutationObserver(function () { turns.push({ at: performance.now(), n: all.indexOf(img.src) }); });
        watch.observe(img, { attributes: true, attributeFilter: ["src"] });
        await B.sleep(2000);
        watch.disconnect();
        check(turns.length >= 8 && turns.every(function (t, i) { return t.n >= 0 && (i === 0 || t.n === (turns[i - 1].n + 1) % all.length); }),
            "the page turned " + turns.length + " frames in 2 s, or out of their order");
        var each = (turns[turns.length - 1].at - turns[0].at) / (turns.length - 1);
        check(each > 100 && each < 160, "each frame shows " + Math.round(each) + " ms");
        out.notes.push("the GIF's frames show " + Math.round(each) + " ms each, for PadForge's 120");

        // A file that holds no picture.
        answerPicker(new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], "box-click-three.png", { type: "image/png" }));
        await press(choose[0], CHOOSE);
        var c = await B.waitFor(confirmEl, 8000, "PadForge's notice");
        check(words(c, ".pr-dlg-title") === TITLE && words(c, ".pr-dlg-subtitle") === FAILED, "the notice is not PadForge's");
        check(foot(c).length === 1 && dlg() === o, "the notice has " + foot(c).length + " buttons, or the dialog went");
        await press(foot(c)[0], "the notice's button");
        await B.waitFor(function () { return !confirmEl() && !asked(); }, 5000, "the notice to close");
        check(pngs(o).length === all.length && pngs(o)[0] === all[0] && dialogEl() === d, "the picture before did not stay");
        out.records.push({ line: 64, file: DLG, check: "Choose Picture shows for Chosen Picture, offers PadForge's kinds, and takes a PNG and an "
            + "animated GIF, whose time and frames the size line reads. A file that holds no picture shows PadForge's notice over the dialog, "
            + "and the picture before it stays" });
        out.records.push({ line: 35, file: DLG, check: "the preview is 320 by 160, named Preview, and shows each frame as PadForge's lines make it, "
            + "pixel for pixel: a PNG under the three fits, and a GIF of four frames with places of their own, a see-through color and a "
            + "cleared frame, which turn in their order at the first frame's delay" });

        // The active profile's picture.
        await B.comboPick(sel[0], function (x) { return x.textContent === SOURCES[1]; }, SHOW);
        await B.waitFor(function () { return o.SourceBoxSelectedIndex === 1 && shown(choose[1]); }, 8000, SOURCES[1]);
        check(!shown(choose[2]) && !shown(choose[0]) && !shown(sel[1].closest(".setting-row")), "the active profile has a picture already, or "
            + "the rows are not Profile Picture's");
        var text = choose[1].textContent;
        check(text.indexOf(CHOOSE_FOR[0]) === 0 && text.slice(-1) === CHOOSE_FOR[1] && choose[1].title === text
            && choose[1].getBoundingClientRect().width <= 300.5, "the profile's Choose Picture is not worded, tipped or sized as PadForge's");
        var LONG = CHOOSE_FOR[0] + "The Long Way Home: Complete Edition, Player Two" + CHOOSE_FOR[1];
        M.receive({ op: "change", id: o.$id, prop: "ChooseProfilePictureText", value: LONG });
        await B.waitFor(function () { return choose[1].textContent === LONG; }, 2000, "a profile's long name");
        await B.cutOnPhone(choose[1], q(".fs-choose-profile-text", choose[1]), "the profile's Choose Picture");
        M.receive({ op: "change", id: o.$id, prop: "ChooseProfilePictureText", value: text });
        check(pngs(o).length === 1, "the profile's name is not one frame");
        var name = pngs(o)[0], mine = many(160, 100);
        answerPicker(pngFile("box-click-four.png", mine));
        await press(choose[1], "the profile's Choose Picture");
        await B.waitFor(function () { return pngs(o)[0] !== name && shown(choose[2]); }, 8000, "the profile's picture");
        await fits(mine, 2, "the profile's picture");
        check(shown(sel[1].closest(".setting-row")) && choose[2].textContent === REMOVE, "the fit's row or Remove Profile Picture does not show");
        await press(foot(d)[0], CLOSE);
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "the dialog to close");
        out.records.push({ line: 71, file: DLG, check: "for Profile Picture the button names the active profile and takes a picture for it, which "
            + "the preview shows pixel for pixel, and which the dialog shows again when it is opened again" });

        d = await open(vm, row, false);
        o = dlg();
        sel = lists(d);
        img = q("img.fs-preview-image", d);
        choose = d.querySelectorAll(".fs-column > .fs-button");
        check(pngs(o).length === 0, "the dialog kept the chosen picture past its close");
        await B.comboPick(sel[0], function (x) { return x.textContent === SOURCES[1]; }, SHOW);
        await B.waitFor(function () { return o.SourceBoxSelectedIndex === 1 && shown(choose[2]); }, 8000, "Remove Profile Picture");
        await fits(mine, 0, "the profile's picture after the dialog opened again");
        await press(choose[2], REMOVE);
        await B.waitFor(function () { return !shown(choose[2]) && pngs(o).length === 1 && pngs(o)[0] === name; }, 8000, "the profile's name again");
        out.records.push({ line: 73, file: DLG, check: "Remove Profile Picture shows while the active profile has a picture, and takes it away: "
            + "the preview shows the profile's name again" });
        await press(foot(d)[0], CLOSE);
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "the dialog to close");
    }

    // The bytes PadForge sends for a preview, a frame at a time: its head,
    // then each pixel's 5, 6 and 5 bits, the high byte first
    // (FlydigiScreenFormat.cs EncodeFrame). A preview's channel holds the
    // bits at its top.
    function crcOf(shots) {
        var crc = 0xFFFFFFFF, count = 0;
        function add(b) {
            crc ^= b;
            for (var k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xEDB88320 : crc >>> 1;
            count++;
        }
        shots.forEach(function (o) {
            [0x04, 0x80, 0x02, 0x0A].forEach(add);
            for (var i = 0; i < o.length; i += 3) {
                var v = (o[i] >> 3) << 11 | (o[i + 1] >> 2) << 5 | o[i + 2] >> 3;
                add(v >> 8);
                add(v & 255);
            }
        });
        return count + " bytes, crc32 " + ("0000000" + ((crc ^ 0xFFFFFFFF) >>> 0).toString(16)).slice(-8);
    }
    async function toPort(vm, row) {
        // Strings.resx 1701 to 1703 and 1705.
        var ERASING = "Clearing room for the picture\u2026 ", WRITING = "Sending the picture\u2026 ", FINISHING = "Finishing\u2026", SENT = "Sent. The controller shows the picture once it has restarted.";
        var d = await open(vm, row, false), o = dlg(), sel = lists(d), choose = d.querySelectorAll(".fs-column > .fs-button"), f = foot(d);
        async function send(file, shots, fit, what) {
            answerPicker(file);
            await press(choose[0], CHOOSE);
            await B.waitFor(function () { return pngs(o).length === shots.length && f[1].disabled === false; }, 8000, what);
            var bad = 0;
            for (var i = 0; i < shots.length; i++) bad += await unlike(pictureOf(pngs(o)[i]), shots[i]);
            check(bad === 0, what + " differs from PadForge's in " + bad + " pixels");
            var heard = B.tap(o.$id, ["StatusTextText"]), seen = [], t0 = Date.now();
            try {
                await press(f[1], SEND);
                // The line keeps the last send's words until this one starts,
                // so only a Sent heard since the press ends the wait.
                await B.waitFor(function () {
                    var t = words(d, ".fs-status");
                    return t === SENT ? heard.got.some(function (c) { return c.value === SENT; })
                        : !!t && f[0].textContent === CLOSE && Date.now() - t0 > 3000;
                }, 120000, "the end of the send");
            } finally {
                seen = heard.stop().map(function (c) { return c.value; });
            }
            check(words(d, ".fs-status") === SENT, "the send ended with " + status(d));
            var steps = seen.map(function (t) {
                return t === SENT ? 6 : t === FINISHING ? 5 : t.indexOf(WRITING) === 0 ? 4 : t.indexOf(ERASING) === 0 ? 3 : STEPS.indexOf(t);
            });
            check(steps.every(function (n, i) { return n >= 0 && (i === 0 || n >= steps[i - 1]); }), "the steps came out of PadForge's order");
            check([0, 1, 2, 4, 6].every(function (n) { return steps.indexOf(n) >= 0; }), "the steps heard are " + steps.filter(function (n, i) { return i === 0 || n !== steps[i - 1]; }).join(","));
            var percents = seen.filter(function (t) { return /\d+%$/.test(t); }).map(function (t) { return parseInt(/(\d+)%$/.exec(t)[1], 10); });
            check(percents.every(function (n, i) { return i === 0 || n >= percents[i - 1]; }), "the percent went down");
            await B.waitFor(function () { return f[0].textContent === CLOSE && f[1].disabled === false && !sel[0].disabled; }, 4000, "Close and Send after the send");
            out.notes.push(what + " went in " + Math.round((Date.now() - t0) / 1000) + " s, meant as " + crcOf(shots));
        }
        var p = many(200, 160);
        await send(pngFile("box-click-one.png", p), [preview(p, 0)], 0, "the PNG");
        // The stand-in's port goes a second after the picture, as the pad's.
        await B.sleep(4000);
        await B.comboPick(sel[1], function (x) { return x.textContent === FITS[2]; }, FIT);
        await send(gifFile("box-click-two.gif"), gifFrames().map(function (g) { return preview(g, 2); }), 2, "the GIF");
        await press(f[0], CLOSE);
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "the dialog to close");
        out.records.push({ line: 82, file: DLG, check: "for a pad on its cable whose screen's port comes, the status line goes through every "
            + "step to PadForge's words for a picture that went, with a PNG and with a GIF of four frames" });
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 180000);
        await B.waitFor(function () { var r = M.root(); return r && r.Devices && Array.isArray(r.Devices.Devices) && settings(); }, 20000, "the graph");
        check(!dlg() && !asked(), "the run starts with a dialog open");
        location.hash = "#/devices";
        var vm = devices();
        var row = await B.waitFor(function () {
            return list(vm.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.VendorId === VID && r.ProductId === PID && rowElOf(r);
            })[0];
        }, 20000, "the stand-in's row drawn");
        if (port) await toPort(vm, row);
        else if (pictures) await withPictures(vm, row);
        else if (wired) await onCable(vm, row);
        else await onReceiver(vm, row);
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        try {
            if (dlg() && asked()) {
                M.invoke(asked(), "ActionButton_Click");
                await B.waitFor(function () { return !asked(); }, 8000, "the question to close in the clean-up");
            }
            if (dlg()) {
                M.invoke(dlg(), "Cancel");
                await B.sleep(500);
                if (asked()) M.invoke(asked(), "ActionButton_Click");
                await B.waitFor(function () { return !dlg(); }, 8000, "the dialog to close in the clean-up");
            }
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
