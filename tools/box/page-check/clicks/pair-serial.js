// Adds a serial controller in the Devices page's Pair dialog
// (Views/PairDeviceDialog.xaml 97-117 and 166-192 and .xaml.cs 288-346 at
// bb59658c8, pages/devices-pair.js) and watches its stick and buttons move
// on the Devices page. The box opens the port itself
// (tools/box/sdlbox/serial.c). The test setup has no serial
// controller, so the run needs a USB serial port on the board with
// tools/linux-probe/serial-pad.py at its other end, which plays a Gravis
// Stinger: a CDC-ACM gadget on the board's loopback controller gives the box
// ttyACM0 and the stand-in ttyGS0.
// args.run picks the run:
//   add     the serial family's title, paragraph, two lists with their
//           resets and Add, the added controller's row, and its device,
//           which comes and moves.
//   kept    after a restart of the box, or with the port unplugged and
//           plugged in again: the dialog still lists the controller, and
//           its device is back and moves.
//   none    with no port on the board: the port list is empty, Add is off
//           and PadForge's line says so.
//   remove  Remove takes the controller off the list, and its device goes.
// Copy the box's settings before the first run and restore them after the
// last, since PadForge remembers the device. The notes give counts and
// PadForge's words.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var FILE = "Views/PairDeviceDialog.xaml", DEVICES = "Views/DevicesPage.xaml";
    var out = B.result(FILE);
    // PadForge's words (Strings.resx at bb59658c8, line by key), with this
    // device in Windows' place in the paragraph.
    var W = {
        cancel: "Cancel", remove: "Remove", // 63 and 66
        pairAController: "Pair a Controller", // 4613
        title: "Add a Serial Controller", // 4619
        family: "Controller Family", // 4621
        serial: "Serial Controller (COM Port)", // 4646
        paragraph: "This device cannot tell which controller is on a COM port. Pick the port and the controller, then add it. "
            + "PadForge opens that port from then on.", // 4647
        port: "Port", controller: "Controller", added: "Added Controllers", // 4648 to 4650
        success: "Added {0} on {1}.", // 4651
        noPorts: "No COM port is present." // 4652
    };
    // The controller the stand-in plays, and the first and the number of
    // the names PadForge offers (SerialControllers.cs 62-87).
    var NAME = "Gravis Stinger", FIRST = "SpaceTec Spaceball 1003, 2003, 3003, 4000 FLX", COUNT = 23;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function list(v) { return Array.isArray(v) ? v : []; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function bt() { var r = M.root(); return r && known(r.Bluetooth); }
    function pd() { var r = M.root(); return r && known(r.PairDevice); }
    function vm() { var r = M.root(); return r && known(r.Devices); }
    function dialog() { return q(".pr-dialog.bp-dialog"); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function part(sel) { return q(sel, dialog()); }
    function text(sel) { var e = part(sel); return e ? e.textContent : null; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function record(file, line, what) { out.records.push({ file: file, line: line, check: what }); }
    async function realClick(el, what) {
        B.reachable(el, what);
        await B.sleep(200);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    // -- The dialog --

    function portSelect() { return qa(".bp-serial select.bp-family", dialog())[0] || null; }
    function padSelect() { return qa(".bp-serial select.bp-family", dialog())[1] || null; }
    function resetOf(select) { return q(".quiet-reset", select.closest(".setting-row") || select.parentElement.parentElement); }
    function picked(select) { var o = select && select.options[select.selectedIndex]; return o ? o.textContent : null; }
    function rows() { return qa(".bp-serial-added .bp-row", dialog()); }
    async function openFamily() {
        B.step("open the dialog");
        var b = await B.waitFor(function () { var e = q("button.dv-pair"); return shows(e) && e; }, 20000, W.pairAController);
        await realClick(b, W.pairAController);
        await B.waitFor(function () { return bt().PairOpen === true && shows(dialog()) && !!pd(); }, 10000, "the dialog");
        var sel = part("select.bp-family");
        await B.waitFor(function () { return qa("option", sel).some(function (o) { return o.textContent === W.serial; }); }, 5000, W.serial);
        await B.comboPick(sel, function (o) { return o.textContent === W.serial; }, W.family);
        await B.waitFor(function () { return text(".pr-dlg-title") === W.title && !!portSelect() && !!portSelect().boxCombo && shows(portSelect().boxCombo.box); }, 5000, "the serial family's title and rows");
        return sel;
    }
    async function close() {
        await realClick(part(".bp-cancel"), W.cancel);
        await B.waitFor(function () { return bt().PairOpen === false && !dialog(); }, 10000, "Cancel to close the dialog");
    }

    // -- The device --

    function mine() { return list(vm().Devices).filter(function (r) { return r && r.DeviceName === NAME && r.IsOnline === true; })[0] || null; }
    async function device(ms) {
        var t0 = Date.now();
        var row = await B.waitFor(mine, ms, "the controller's device");
        out.notes.push("its device came within " + (Date.now() - t0) + " ms, IDs " + [row.VendorId, row.ProductId].map(function (n) { return Number(n).toString(16); }).join(":"));
        if (vm().SelectedDevice !== row) M.invoke(vm(), "SetPicked", [row]);
        await B.waitFor(function () { return vm().SelectedDevice === row && shows(q("#page-devices .dv-test")); }, 8000, "the device's Test Inputs card");
        return row;
    }
    // Watches what the page shows of the picked device while the stand-in
    // goes round twice: each axis's least and most, each button that lit,
    // and how many places each stick's picture told.
    async function watch(ms) {
        var card = q("#page-devices .dv-test"), more = q(".more-row", card), raw = q(".dv-raw", card);
        if (!shows(raw)) {
            B.click(q(".fold-head", more), "More's head");
            await B.waitFor(function () { return shows(raw); }, 4000, "the readout");
        }
        var low = [], high = [], lit = {}, places = [{}, {}], names = [];
        for (var end = Date.now() + ms; Date.now() < end; await B.sleep(20)) {
            qa(".dv-axis", raw).forEach(function (e, i) {
                var v = Number(q(".dv-axisraw", e).textContent);
                names[i] = q(".dv-axisname", e).textContent;
                low[i] = low[i] === undefined ? v : Math.min(low[i], v);
                high[i] = high[i] === undefined ? v : Math.max(high[i], v);
            });
            qa(".dv-buttoncell.held", raw).forEach(function (e) { lit[e.textContent] = true; });
            qa(".dv-stick", card).forEach(function (e, i) { if (shows(e)) places[i][e.getAttribute("aria-description")] = true; });
        }
        var full = low.map(function (v, i) { return v <= 100 && high[i] >= 65400; });
        var held = Object.keys(lit).map(Number).sort(function (a, b) { return a - b; });
        out.notes.push("axes to both ends: " + (full.filter(Boolean).length) + " of " + full.length + " ("
            + names.filter(function (n, i) { return full[i]; }).join(", ") + "), buttons that lit: " + held.join(" ")
            + ", places told by the sticks' pictures: " + places.map(function (p) { return Object.keys(p).length; }).join(" and "));
        return { full: full, held: held, places: places.map(function (p) { return Object.keys(p).length; }) };
    }
    function lit(seen, want) { return want.every(function (n) { return seen.held.indexOf(n) >= 0; }); }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 160000);
        await B.waitFor(function () { return bt() && bt().Words && vm(); }, 20000, "the box's graph");
        location.hash = "#/devices";
        var run = args.run, seen, row, round = args.watchMs || 10000;
        if (run === "add") {
            check(!mine(), "the controller's device is there before it is added");
            await openFamily();
            check(text(".bp-instructions") === W.paragraph, "the paragraph reads other words");
            check(q(".bp-steps", dialog()).hidden === true && !shows(part(".bp-live")), "the Wii's steps or a live line show");
            check(qa(".bp-serial .pr-dlg-label", dialog()).map(function (e) { return e.textContent; }).join("|") === W.port + "|" + W.controller,
                "the two rows' labels are wrong");
            check(portSelect().getAttribute("aria-label") === W.port && padSelect().getAttribute("aria-label") === W.controller, "a list has no name");
            check(text(".bp-pair") === "Add" && !part(".bp-pair").disabled, "Add is wrong");
            check(!shows(part(".bp-serial-added")), "Added Controllers shows with none added");
            record(FILE, 58, "picking Serial Controller (COM Port) titles the dialog Add a Serial Controller, shows its paragraph with this device "
                + "in Windows' place, the Port and Controller rows and Add, and hides the Wii's steps (PairDeviceDialog.xaml.cs 59-96)");
            B.step("the lists");
            await B.openList(portSelect().boxCombo.box, W.port);
            await B.waitFor(function () { return portSelect().options.length > 0; }, 5000, "a port in the list");
            var ports = qa("option", portSelect()).map(function (o) { return o.textContent; });
            out.notes.push("ports listed: " + ports.length + ", each with its COM number: " + ports.every(function (t) { return /COM[0-9]+/.test(t); }));
            await B.press(portSelect().boxCombo.box, "Escape", W.port);
            var want = ports.filter(function (t) { return !args.port || t.indexOf(args.port) >= 0; })[0];
            check(!!want, "no port of that name is listed");
            await B.comboPick(portSelect(), function (o) { return o.textContent === want; }, W.port);
            await B.waitFor(function () { return picked(portSelect()) === want; }, 5000, "the port to be picked");
            record(FILE, 104, "the Port list, read again as it opens, holds the board's serial port under its COM number, and a pick holds "
                + "(PairDeviceDialog.xaml.cs 288-305)");
            check(padSelect().options.length === COUNT && picked(padSelect()) === FIRST, "the controllers' list holds " + padSelect().options.length + " names");
            await B.comboPick(padSelect(), function (o) { return o.textContent === NAME; }, W.controller);
            await B.waitFor(function () { return picked(padSelect()) === NAME; }, 5000, NAME + " to be picked");
            await realClick(resetOf(padSelect()), "the controller's reset");
            await B.waitFor(function () { return picked(padSelect()) === FIRST; }, 5000, "the reset to pick the first controller");
            record(FILE, 115, "the Controller row's reset picks the first of the 23 again (DialogSettingResets.cs 130)");
            await B.comboPick(padSelect(), function (o) { return o.textContent === NAME; }, W.controller);
            await B.waitFor(function () { return picked(padSelect()) === NAME; }, 5000, NAME + " to be picked again");
            record(FILE, 112, "the Controller list holds PadForge's 23 serial controllers in its order, and a pick holds");
            B.step("add");
            await realClick(part(".bp-pair"), "Add");
            await B.waitFor(function () { return /^Added Gravis Stinger on COM[0-9]+\.$/.test(text(".bp-status") || ""); }, 5000, "the line for an added controller");
            check(part(".bp-status").classList.contains("success") && !!q(".bp-flame .flame.lit", dialog()), "the line is not in ember, or the flame is not lit");
            await B.waitFor(function () { return rows().length === 1 && shows(part(".bp-serial-added")); }, 5000, "the added controller's row");
            check(text(".bp-serial-added .pr-dlg-head3") === W.added && /^Gravis Stinger \(COM[0-9]+\)$/.test(text(".bp-serial-added .bp-name"))
                && text(".bp-serial-added .bp-remove") === W.remove, "the added controller's row is wrong");
            record(FILE, 44, "Add names the controller and its port in ember with the flame lit and lists it with Remove under Added Controllers "
                + "(PairDeviceDialog.xaml.cs 307-332)");
            await B.waitFor(mine, 15000, "the controller's device");
            await close();
            row = await device(5000);
            seen = await watch(round);
            check(seen.full.slice(0, 2).every(Boolean) && lit(seen, args.lit || [0, 1, 2, 3, 7]), "not every control moved");
            record(DEVICES, 1572, "a serial controller added by its port moves on the page: its stick to every end, and A, B, X, Y and Start. "
                + "The controller is a stand-in at the other end of a USB serial port on the board's own loopback");
        } else if (run === "kept") {
            row = await device(30000);
            seen = await watch(round);
            check(seen.full.slice(0, 2).every(Boolean), "the stick did not move");
            await openFamily();
            check(shows(part(".bp-serial-added")) && rows().length === 1 && /^Gravis Stinger \(COM[0-9]+\)$/.test(text(".bp-serial-added .bp-name")),
                "the added controller is not on the list");
            await close();
            record(FILE, 172, "the added serial controller stays on the list, its port is opened again by itself, and its device moves "
                + "(SettingsService.cs, SerialControllers)");
        } else if (run === "none") {
            check(!mine(), "the controller's device is there with no port on the board");
            await openFamily();
            await B.waitFor(function () { return portSelect().options.length === 0 && text(".bp-status") === W.noPorts; }, 5000, "the line for no port");
            check(part(".bp-pair").disabled, "Add takes a press with no port");
            await close();
            record(FILE, 104, "with no port the Port list is empty, Add is off and the line says that no COM port is present (PairDeviceDialog.xaml.cs 300-301)");
        } else if (run === "remove") {
            check(!!mine(), "the controller's device is not there");
            await openFamily();
            check(rows().length === 1, "the list holds " + rows().length + " controllers");
            await realClick(part(".bp-serial-added .bp-remove"), W.remove);
            await B.waitFor(function () { return !shows(part(".bp-serial-added")) && rows().length === 0; }, 5000, "the list to empty");
            var t0 = Date.now();
            await B.waitFor(function () { return !mine(); }, 10000, "the controller's device to go");
            out.notes.push("its device went within " + (Date.now() - t0) + " ms");
            await close();
            record(FILE, 184, "Remove takes the serial controller off the list, hides the empty list, closes its port, and its device goes "
                + "(PairDeviceDialog.xaml.cs 334-341)");
        } else {
            throw new Error("no such run: " + run);
        }
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
        out.records = [];
    } finally {
        if (pd()) { M.invoke(pd(), "Dismiss_Click"); out.notes.push("left dialog closed"); }
        await B.sleep(300);
    }
    return out;
})()
