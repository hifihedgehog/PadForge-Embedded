// Adds a DJI remote by its address in the Devices page's Pair dialog
// (Views/PairDeviceDialog.xaml 119-130 and 194-220 and .xaml.cs 354-390 at
// bb59658c8, pages/devices-pair.js) and watches its sticks, wheels and
// buttons move on the Devices page. The box connects to the address itself
// (tools/box/sdlbox/djinet.c). The test setup has no DJI
// remote, so the run needs a stand-in on the board, which moves one control
// after another: tools/linux-probe/dji-remote.py --model rm330 --cycle 250.
// args.run picks the run:
//   add     the DJI family's title, paragraph, address row, reset and Add:
//           a wrong address gets PadForge's line, 127.0.0.1 joins the
//           added remotes, and its device comes and moves, as a gamepad and
//           then with Force Raw Joystick Mode on.
//   kept    after a restart of the box: the dialog still lists the remote,
//           and its device is back and moves.
//   remove  Remove takes the remote off the list, and its device goes.
//   usb     the DJI RC on a USB cable, which needs no dialog. Its stand-in
//           is tools/linux-probe/djirc-board.c 250 on dummy_udc.1.
// Copy the box's settings before the first run and restore them after the
// last, since PadForge remembers the device. The notes give counts and
// PadForge's words.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var FILE = "Views/PairDeviceDialog.xaml", DEVICES = "Views/DevicesPage.xaml";
    var out = B.result(FILE);
    var R = String.fromCharCode(0x2019);
    // PadForge's words (Strings.resx at bb59658c8, line by key), with this
    // device in this PC's place in the paragraph.
    var W = {
        cancel: "Cancel", remove: "Remove", // 63 and 66
        pairAController: "Pair a Controller", // 4613
        title: "Add a DJI Remote", // 4620
        family: "Controller Family", // 4621
        dji: "DJI RC or RC 2 (Network)", // 4654
        paragraph: "Put the remote and this device on the same network, then add the remote" + R + "s IPv4 address. The remote serves its "
            + "sticks on port 40007 only on firmware from before DJI closed that port.", // 4655
        address: "Address", added: "Added Remotes", // 4656 and 4657
        success: "Added the remote at {0}.", // 4658
        invalid: /^Enter an IPv4 address such as [0-9.]+, with the port after a colon when it is not 40007\.$/ // 4659
    };
    // The remote's name, from SDL_dji_remote_proto.c 173 at a322fcfced.
    var NAME = "DJI RC (RM330)", HOST = "127.0.0.1", KEY = "127.0.0.1:40007";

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

    function addressBox() { return part(".bp-dji input"); }
    function rows() { return qa(".bp-dji-added .bp-row", dialog()); }
    async function openFamily() {
        B.step("open the dialog");
        var b = await B.waitFor(function () { var e = q("button.dv-pair"); return shows(e) && e; }, 20000, W.pairAController);
        await realClick(b, W.pairAController);
        await B.waitFor(function () { return bt().PairOpen === true && shows(dialog()) && !!pd(); }, 10000, "the dialog");
        var sel = part("select.bp-family");
        await B.waitFor(function () { return qa("option", sel).some(function (o) { return o.textContent === W.dji; }); }, 5000, W.dji);
        await B.comboPick(sel, function (o) { return o.textContent === W.dji; }, W.family);
        await B.waitFor(function () { return text(".pr-dlg-title") === W.title && shows(addressBox()); }, 5000, "the DJI family's title and row");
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
        var row = await B.waitFor(mine, ms, "the remote's device");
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
    function first(n, seen) { return seen.full.slice(0, n).every(Boolean) && seen.full.length >= n; }
    function lit(seen, want) { return want.every(function (n) { return seen.held.indexOf(n) >= 0; }); }
    async function raw(row, on) {
        M.set(row, "ForceRawJoystickMode", on);
        M.invoke(vm(), "HidingToggle_Click");
        await B.waitFor(function () { return row.ForceRawJoystickMode === on; }, 5000, "Force Raw Joystick Mode");
        await B.sleep(1500);
        return device(15000);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 160000);
        await B.waitFor(function () { return bt() && bt().Words && vm(); }, 20000, "the box's graph");
        location.hash = "#/devices";
        var run = args.run, seen, sel, row, round = args.watchMs || 12000;
        if (run === "add") {
            check(!mine(), "the remote's device is there before it is added");
            sel = await openFamily();
            check(text(".bp-instructions") === W.paragraph, "the paragraph reads other words");
            check(q(".bp-steps", dialog()).hidden === true && !shows(part(".bp-live")), "the Wii's steps or a live line show");
            check(text(".bp-dji .pr-dlg-label") === W.address && text(".bp-pair") === "Add" && !part(".bp-pair").disabled, "the address row or Add is wrong");
            check(!shows(part(".bp-dji-added")), "Added Remotes shows with none added");
            record(FILE, 59, "picking DJI RC or RC 2 (Network) titles the dialog Add a DJI Remote, shows its paragraph with this device in this PC's place, "
                + "the Address row and Add, and hides the Wii's steps (PairDeviceDialog.xaml.cs 59-96)");
            B.step("a wrong address");
            await B.typeThenLeave(addressBox(), "remote", W.address);
            await realClick(part(".bp-pair"), "Add");
            await B.waitFor(function () { return shows(part(".bp-status")) && part(".bp-status").classList.contains("error"); }, 5000, "the line for a wrong address");
            check(W.invalid.test(text(".bp-status")) && addressBox().value === "remote" && !shows(part(".bp-dji-added")), "a wrong address was taken");
            record(FILE, 44, "Add with a text that is no address shows PadForge's line in the danger ink, keeps the text and adds nothing (PairDeviceDialog.xaml.cs 357)");
            await realClick(part(".bp-dji .quiet-reset"), "the address's reset");
            await B.waitFor(function () { return addressBox().value === ""; }, 5000, "the reset to empty the address");
            record(FILE, 128, "the address's reset empties it (DialogSettingResets.cs 131)");
            B.step("add");
            await B.typeThenLeave(addressBox(), HOST, W.address);
            await realClick(part(".bp-pair"), "Add");
            await B.waitFor(function () { return text(".bp-status") === W.success.replace("{0}", KEY); }, 5000, "the line for an added remote");
            check(part(".bp-status").classList.contains("success") && !!q(".bp-flame .flame.lit", dialog()), "the line is not in ember, or the flame is not lit");
            await B.waitFor(function () { return addressBox().value === "" && rows().length === 1; }, 5000, "the empty box and the added remote's row");
            check(text(".bp-dji-added .pr-dlg-head3") === W.added && text(".bp-dji-added .bp-name") === KEY && text(".bp-dji-added .bp-remove") === W.remove,
                "the added remote's row is wrong");
            record(FILE, 126, "the Address box keeps a text that is no address and empties once Add takes one (PairDeviceDialog.xaml.cs 373)");
            record(FILE, 44, "Add with an address says it was added in ember with the flame lit, empties the box and lists the address with Remove "
                + "under Added Remotes (PairDeviceDialog.xaml.cs 354)");
            await B.waitFor(mine, 15000, "the remote's device");
            await close();
            row = await device(5000);
            seen = await watch(round);
            check(first(4, seen) && lit(seen, [0, 1, 2, 3, 4, 5, 10]) && seen.places.every(function (n) { return n >= 5; }), "not every control moved as a gamepad's");
            record(DEVICES, 1572, "a DJI RC added by address moves on the page: both sticks to every end, its first wheel as B and Y, and its buttons. "
                + "The remote is a stand-in on the board's own loopback");
            row = await raw(row, true);
            seen = await watch(round);
            var six = first(6, seen) && seen.full.length === 6 && lit(seen, [0, 1, 2, 3, 4, 5, 9, 10, 11]);
            await raw(row, false);
            check(six, "not every control moved with Force Raw Joystick Mode on");
            record(DEVICES, 1572, "with Force Raw Joystick Mode on, the DJI RC's four stick axes and both wheels reach both ends, and its buttons and "
                + "flight modes light");
        } else if (run === "kept") {
            row = await device(30000);
            seen = await watch(round);
            check(first(4, seen), "the sticks did not move");
            await openFamily();
            check(shows(part(".bp-dji-added")) && rows().length === 1 && text(".bp-dji-added .bp-name") === KEY, "the added remote is not on the list");
            await close();
            record(FILE, 200, "after a restart of the box the added DJI remote is on the list, connects by itself and moves (SettingsService.cs 2739-2747)");
        } else if (run === "remove") {
            check(!!mine(), "the remote's device is not there");
            await openFamily();
            check(rows().length === 1, "the list holds " + rows().length + " remotes");
            await realClick(part(".bp-dji-added .bp-remove"), W.remove);
            await B.waitFor(function () { return !shows(part(".bp-dji-added")) && rows().length === 0 && !shows(part(".bp-live")); }, 5000, "the list to empty");
            var t0 = Date.now();
            await B.waitFor(function () { return !mine(); }, 10000, "the remote's device to go");
            out.notes.push("its device went within " + (Date.now() - t0) + " ms");
            await close();
            record(FILE, 214, "Remove takes the DJI remote off the list, hides the empty list, and its device goes (PairDeviceDialog.xaml.cs 378)");
        } else if (run === "usb") {
            row = await device(20000);
            check(row.VendorId === 0x2CA3 && row.ProductId === 0x1023, "the device is not the DJI RC on USB");
            seen = await watch(round);
            check(first(4, seen) && lit(seen, [1, 3]), "not every control moved as a gamepad's");
            row = await raw(row, true);
            seen = await watch(round);
            var all = first(6, seen);
            await raw(row, false);
            check(all, "not every axis moved with Force Raw Joystick Mode on");
            record(DEVICES, 1572, "a DJI RC on a USB cable moves on the page: both sticks and both wheels to both ends, and its first wheel as B and Y. "
                + "The remote is a stand-in on the board's loopback controller");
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
