// Reads the vendor USB devices that PadForge reads on Windows, each as it is
// plugged into a box: the Ergodex DX1, the CH Products Multi-Function Panel,
// the Tacx T1932 and T1904, the NaturalPoint TrackIR 2 and 3, and the music
// keys of the Creative Prodikeys PC-MIDI.
// The test setup has none of them. Each is a stand-in, vendor-board
// (tools/linux-probe/vendor-board.c), on the board's loopback controller, and
// vendor-play.sh beside it plugs them in one after another in the order of
// --set '{"devices":["ergodex","chmfp","tacx1932","tacx1904","trackir2",
// "trackir3","prodikeys"]}', which is also the order without it. Start it
// before the run. The first comes 7 s after the page connects, and each stays
// for about 22 s while the loop sends it two lines in turn, 0.8 s apart, one
// that holds a control and one that lets it go. A stay of 16 s was too short.
//   ergodex    "send 3 1 1 5" and "send 3 1 1 0"
//   chmfp      "send 10 0 0 0 0 0 0 0" and "send 0 0 0 0 0 0 0 0"
//   tacx1932   "set c 78 4" with "set 12 0 4", and "set c 78 0" with
//   tacx1904   "set 12 0 c", after "set 20 e8 3", "set 2c 5a", "set 26 9c ff"
//   trackir2   "dot 40 40 2" and "dot"
//   trackir3
//   prodikeys  "send 3 54 40 0 0 0 0" and "send 3 94 0 0 0 0 0"
// For each device the run checks:
// - One connected row comes under the name PadForge gives the device on
//   Windows, with its IDs, and the page shows that name. A keyboard in the
//   same device, as the Ergodex and the Prodikeys have, is a row of its own.
// - Picked, its Test Inputs card has the axes and buttons the SDL fork's
//   driver gives it, and no gamepad test, since SDL maps none to a gamepad.
// - The control held shows as the one button held, on the page and in the
//   box's values, with the axes the lines give, and then no button is held.
// - A fresh connection reads the row, and the row goes as the device is
//   unplugged.
// Copy the box's settings before the run and restore them after, since
// PadForge remembers each device. Give box-click.py --limit 240.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");

    // The names are PadForge's (Services/VendorUsbDriverInstaller.cs 153-159
    // and 320 at bb59658c8), and the SDL fork's drivers give the same. The
    // button and the axes are where the fork's protocol sources put what the
    // lines send, at a322fcfced (src/joystick/hidapi/SDL_hidapi_*_proto.c),
    // with PadForge's 32768 added to each axis (SdlDeviceWrapper.cs 2515).
    // A TrackIR's axes and the Prodikeys' velocity keep their last value.
    var KNOWN = {
        ergodex: { name: "Ergodex DX1", vendor: 0x1603, product: 0x0002, buttons: 52, button: 4, held: [], rest: [] },
        chmfp: { name: "CH Products Multi-Function Panel", vendor: 0x068E, product: 0x00F0, buttons: 102, button: 4, held: [], rest: [] },
        tacx1932: { name: "Tacx T1932", vendor: 0x3561, product: 0x1932, buttons: 4, button: 2,
            held: [1024, 33768, 44288, 48128, 32668], rest: [3072, 33768, 44288, 48128, 32668] },
        tacx1904: { name: "Tacx T1904", vendor: 0x3561, product: 0x1904, buttons: 4, button: 2,
            held: [1024, 33768, 44288, 48128, 32668], rest: [3072, 33768, 44288, 48128, 32668] },
        trackir2: { name: "NaturalPoint TrackIR 2", vendor: 0x131D, product: 0x0150, buttons: 1, button: 0,
            held: [49024, 49024, 32793], rest: [49024, 49024, 32793] },
        trackir3: { name: "NaturalPoint TrackIR 3", vendor: 0x131D, product: 0x0155, buttons: 1, button: 0,
            held: [55929, 52074, 32793], rest: [55929, 52074, 32793] },
        prodikeys: { name: "Creative Prodikeys PC-MIDI", vendor: 0x041E, product: 0x2801, buttons: 152, button: 60, held: [16448], rest: [16448] }
    };
    var startHash = location.hash, picked0 = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function devices() { var r = M.root(); return r ? known(r.Devices) : null; }
    function qa(sel) { return Array.prototype.slice.call(document.querySelectorAll("#page-devices " + sel)); }
    function rowElOf(row) { return qa(".dv-row").filter(function (e) { return e.boxRowView && e.boxRowView.row === row; })[0] || null; }
    async function press(el, what) {
        B.reachable(el, what);
        var r = null, still = 0;
        await B.waitFor(function () {
            var now = el.getBoundingClientRect();
            still = r && now.left === r.left && now.top === r.top && now.width === r.width ? still + 1 : 0;
            r = now;
            return still >= 3;
        }, 5000, what + " to hold still");
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function online(vm, d) {
        return list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && r.VendorId === d.vendor && r.ProductId === d.product && r.DeviceName === d.name; });
    }
    // The buttons held and the axes, in the box's values and on the page.
    function box(vm) {
        return { held: list(vm.RawButtons).filter(function (b) { return b && b.IsPressed === true; }).map(function (b) { return b.Index; }),
            axes: list(vm.RawAxes).map(function (a) { return a.RawValue; }) };
    }
    function page() {
        var cells = qa(".dv-buttoncell").filter(shown);
        return { held: cells.map(function (c, i) { return c.classList.contains("held") ? i : -1; }).filter(function (i) { return i >= 0; }),
            axes: qa(".dv-axisraw").filter(shown).map(function (e) { return parseInt(e.textContent.replace(/[^0-9]/g, ""), 10); }) };
    }
    // A TrackIR's axis is a share of the picture, so it may round either way.
    function reads(got, held, axes) {
        return got.held.join() === held.join() && got.axes.length === axes.length
            && axes.every(function (a, i) { return Math.abs(got.axes[i] - a) <= 1; });
    }
    async function moves(vm, held, axes, what) {
        await B.waitFor(function () { return reads(box(vm), held, axes) && reads(page(), held, axes); }, 8000, what).catch(function (e) {
            var b = box(vm), p = page();
            throw new Error(e.message + ", the box has buttons [" + b.held + "] and axes [" + b.axes + "], and the page [" + p.held + "] and [" + p.axes + "]");
        });
    }

    async function device(vm, d) {
        var row = await B.waitFor(function () { var r = online(vm, d)[0]; return r && rowElOf(r) ? r : null; }, 60000, d.name + "'s row");
        check(online(vm, d).length === 1, "more than one row is named " + d.name);
        var cell = rowElOf(row).querySelector(".dv-namecell");
        check(!!cell && cell.querySelector(".dv-name").textContent === d.name, "the page does not show " + d.name);
        await press(cell, d.name + "'s row");
        await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, d.name + "'s pick");
        await B.waitFor(function () {
            return list(vm.RawAxes).length === d.held.length && list(vm.RawButtons).length === d.buttons
                && qa(".dv-buttoncell").filter(shown).length === d.buttons;
        }, 8000, d.name + "'s " + d.held.length + " axes and " + d.buttons + " buttons").catch(function (e) {
            throw new Error(e.message + ", the box has " + list(vm.RawAxes).length + " and " + list(vm.RawButtons).length);
        });
        check(vm.ShowTestCard === true && vm.ShowGamepadTest !== true, d.name + " shows as a gamepad");
        await moves(vm, [d.button], d.held, d.name + "'s control held");
        await moves(vm, [], d.rest, d.name + "'s control let go");
        await moves(vm, [d.button], d.held, d.name + "'s control held again");
        var fr = await B.fresh();
        var there = list(fr.get(vm.$id, "Devices")).map(function (r) { return r && r.$ref !== undefined ? fr.obj(r.$ref) : r; })
            .some(function (r) { return r && r.IsOnline === true && r.DeviceName === d.name; });
        check(there, "a fresh connection does not read " + d.name);
        await B.waitFor(function () { return online(vm, d).length === 0; }, 60000, d.name + " to leave as it is unplugged");
        out.notes.push(d.name + ": one row, " + d.held.length + " axes and " + d.buttons + " buttons, button " + d.button + " held and let go"
            + (d.held.length ? ", the axes at " + d.held.join(" ") : "") + ", and gone when unplugged");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return devices(); }, 20000, "the graph");
        location.hash = "#/devices";
        var vm = devices(), names = Array.isArray(args.devices) ? args.devices : Object.keys(KNOWN);
        picked0 = vm.SelectedDevice || null;
        for (var i = 0; i < names.length; i++) {
            B.step(names[i]);
            check(!!KNOWN[names[i]], "no device is called " + names[i]);
            await device(vm, KNOWN[names[i]]);
        }
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        try {
            var dv = devices();
            if (dv && picked0 && list(dv.Devices).indexOf(picked0) >= 0) M.invoke(dv, "SetPicked", [picked0]);
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", and " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    return out;
})()
