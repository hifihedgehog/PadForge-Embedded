// Clicks the Devices page's Controller Screen (pages/devices.js, the
// Settings card's device tools, DevicesPage.xaml 2813-2816) and its dialog
// (pages/devices-flydigi.js) on a box that reads a uhid stand-in for a
// Flydigi Apex 6 Pro (tools/linux-probe/uhid-persona.c). Without --set the
// stand-in is on its receiver (apex6-receiver.persona), and the run checks:
// - Another row's card shows no Controller Screen. Picking the stand-in's
//   row, found by Flydigi's IDs, shows it, tipped with PadForge's tooltip,
//   while the row's ShowFlydigiScreen and the view model's ShowDeviceTools
//   hold. PadForge sets ShowFlydigiScreen on the picked row only
//   (InputService.cs 6468-6476).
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
// Each step reads the box's values on a fresh connection too. The run
// changes no setting, and it ends with the dialog closed and the page where
// it started.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var wired = args.wired === true, leave = args.leave === true;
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
        if (wired) await onCable(vm, row);
        else await onReceiver(vm, row);
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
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
