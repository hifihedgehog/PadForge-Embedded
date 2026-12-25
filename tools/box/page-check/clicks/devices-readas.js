// Clicks the Devices page's Read as iCade Controller, Read as Keyboard, Read
// as Tekken Sticks and Read as Taiko Drums (pages/devices.js, the Settings
// card's device tools, DevicesPage.xaml 2760-2774) on a box that reads a
// stand-in for the device each is for.
// With --set '{"phase":"icade"}' the box reads a Bluetooth keyboard on uhid,
// 1234:5678, which types the letters of an iCade pad's first button, half a
// second held and half a second let go (tools/linux-probe/icade-keyboard.py
// on the board), and the run checks:
// - The keyboard's row shows Read as iCade Controller, tipped with PadForge's
//   words. It sends ReadAsICade_Click, the status line reads PadForge's
//   words, and the pad comes under the name the SDL fork's driver gives it,
//   with its Back pressed and let go as the letters are typed, which is
//   where the driver's mapping puts an iCade's button A.
// - The pad's row shows Read as Keyboard, which sends ReadAsKeyboard_Click:
//   the status line reads PadForge's words, the pad leaves, and the keyboard
//   is back and offers Read as iCade Controller again.
//   PadForge finds a keyboard that left or came this way on its 15 s look at
//   Raw Input's handles (InputManager.Step1.UpdateDevices.cs 146-152).
// With --set '{"phase":"usio"}' the box reads a stand-in for the Namco USIO,
// 0B9A:0910, on the board's loopback controller (tools/linux-probe/
// usio-board.c), whose first drum pad and first Tekken button go
// down for half a second and up for half a second, and the run checks:
// - The board is two Taiko drums. The first drum's row shows Read as Tekken
//   Sticks, tipped with PadForge's words, and its first pad is hit and let
//   go.
// - Read as Tekken Sticks sends UsioTekken_Click, the status line reads
//   PadForge's words, the drums leave and four Tekken sticks come, the first
//   with its first button, X on a gamepad, pressed and let go.
// - The stick's row shows Read as Taiko Drums, which sends UsioTaiko_Click
//   and brings the two drums back the same way.
// Copy the box's settings before the run and restore them after, since
// PadForge remembers each device. Give box-click.py --limit 180.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var phase = args.phase === "usio" ? "usio" : "icade";

    // PadForge's words (Resources/Strings/Strings.resx at bb59658c8, by
    // line).
    var ICADE = "Read as iCade Controller", KEYBOARD = "Read as Keyboard";                                    // 1576, 1578
    var ICADE_TIP = "For a pad in iCade mode, which pairs as a Bluetooth keyboard and types a letter for each press and each release. "
        + "PadForge reads it as a controller, and its letters still reach the program in the foreground.";     // 1577
    var TEKKEN = "Read as Tekken Sticks", TAIKO = "Read as Taiko Drums";                                       // 1579-1580
    var USIO_TIP = "Taiko no Tatsujin and Tekken cabinets use this board under one ID, each with its own layout. "
        + "The board opens again in the layout you pick.";                                                     // 1581
    var ST_TEKKEN = "Reading the Namco USIO as four Tekken sticks.", ST_TAIKO = "Reading the Namco USIO as two Taiko drums."; // 1693-1694
    var ST_ICADE = "Reading {0} as an iCade controller.", ST_KEYBOARD = "Reading {0} as a keyboard again.";    // 1695-1696
    // The names the SDL fork gives them (SDL_icadejoystick.c 1003 and
    // SDL_hidapi_usio_proto.c 62-73 at 7bd9f13988).
    var PAD = "iCade Controller (0x1234/0x5678)";
    var DRUMS = ["Namco USIO Taiko Drum P1", "Namco USIO Taiko Drum P2"];
    var STICKS = ["Namco USIO Tekken P1", "Namco USIO Tekken P2", "Namco USIO Tekken P3", "Namco USIO Tekken P4"];
    var OURS = [ICADE, KEYBOARD, TEKKEN, TAIKO];
    var startHash = location.hash, picked0 = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function text(v) { return JSON.stringify(v); }
    function devices() { var r = M.root(); return r ? known(r.Devices) : null; }
    function statusText() { var r = M.root(), m = r ? known(r.Main) : null; return m && typeof m.StatusText === "string" ? m.StatusText : ""; }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    function tools() {
        return Array.prototype.slice.call(document.querySelectorAll("#page-devices .dv-settings .dv-tools .dv-device-button")).filter(shown);
    }
    function tool(words) { return tools().filter(function (b) { return b.textContent === words; })[0] || null; }
    // The middle of el, once it has held still for 150 ms, then the mouse.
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
    // The tool pressed, heard as the one call it sends, and the status line
    // after it.
    async function use(vm, words, name, status) {
        var heard = B.asks([name]);
        try {
            await press(tool(words), words);
            await B.waitFor(function () { return heard.got.length > 0; }, 4000, words + "'s call");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === vm.$id, words + " sent " + heard.got.length + " calls");
        var seen = [], last = null;
        await B.waitFor(function () {
            var s = statusText();
            if (s !== last) seen.push(last = s);
            return s === status;
        }, 15000, "the status line after " + words).catch(function (e) {
            throw new Error(e.message + ", it read " + seen.length + " other lines");
        });
    }
    function online(vm, test) {
        return list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && test(r); });
    }
    function named(vm, name) { return online(vm, function (r) { return r.DeviceName === name; }); }
    async function rowNamed(vm, name) {
        return B.waitFor(function () { var r = named(vm, name)[0]; return r && rowElOf(r) ? r : null; }, 20000, name + "'s row");
    }
    // The row picked, with only the one tool of the four it should show,
    // tipped with PadForge's words.
    async function pick(vm, row, words, tip) {
        if (vm.SelectedDevice !== row || vm.PickedCount !== 1) {
            await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), "the row");
            await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, "the row's pick");
        }
        await B.waitFor(function () { return vm.ShowDeviceTools === true && tool(words); }, 10000, words);
        var mine = tools().map(function (b) { return b.textContent; }).filter(function (t) { return OURS.indexOf(t) >= 0; });
        check(mine.length === 1 && mine[0] === words, "the row shows " + text(mine));
        check((tool(words).title || "") === tip, words + " is not tipped with PadForge's words");
    }
    // The picked device's button at INDEX, pressed and let go while the
    // stand-in works it, with no other button down. PadForge numbers a
    // gamepad's buttons by their place on SDL's gamepad and any other
    // device's by its own order.
    async function works(vm, index, what) {
        function held() { return list(vm.RawButtons).filter(function (x) { return x && x.IsPressed === true; }).map(function (x) { return x.Index; }).join(" "); }
        await B.waitFor(function () { return list(vm.RawButtons).length > index && held() === ""; }, 5000, what + " let go");
        await B.waitFor(function () { return held() === String(index); }, 5000, what + " pressed alone");
        await B.waitFor(function () { return held() === ""; }, 5000, what + " let go again");
    }
    async function freshHas(vm, name, want, what) {
        var fr = await B.fresh();
        var rows = list(fr.get(vm.$id, "Devices")).map(function (r) { return r && r.$ref !== undefined ? fr.obj(r.$ref) : r; });
        var found = rows.some(function (r) { return r && r.IsOnline === true && r.DeviceName === name; });
        check(found === want, "a fresh connection " + (found ? "reads " : "does not read ") + what);
    }

    async function iCade(vm) {
        B.step("keyboard");
        var isKeyboard = function (r) { return r.VendorId === 0x1234 && r.ProductId === 0x5678 && r.DeviceName !== PAD; };
        var keyboard = await B.waitFor(function () { var r = online(vm, isKeyboard)[0]; return r && rowElOf(r) ? r : null; }, 20000, "the keyboard's row");
        check(keyboard.ShowReadAsICade === true && keyboard.ShowReadAsKeyboard !== true, "the keyboard's row flags are not a keyboard's");
        await pick(vm, keyboard, ICADE, ICADE_TIP);
        var name = keyboard.DeviceName;
        await use(vm, ICADE, "ReadAsICade_Click", ST_ICADE.replace("{0}", name));
        var pad = await rowNamed(vm, PAD);
        await B.waitFor(function () { return online(vm, isKeyboard).length === 0; }, 25000, "the keyboard to leave");
        await freshHas(vm, PAD, true, "the pad");
        await pick(vm, pad, KEYBOARD, "");
        await works(vm, 6, "the pad's Back");
        out.records.push({ line: 2760, check: "Read as iCade Controller shows on a Bluetooth keyboard's row, tipped with PadForge's words, and sends "
            + "ReadAsICade_Click: the status line reads PadForge's words, the keyboard leaves, and the pad comes under the name the SDL fork's driver "
            + "gives it, read on a fresh connection, with its Back pressed and let go as the letters are typed. The keyboard is a stand-in on uhid" });
        B.step("back");
        await use(vm, KEYBOARD, "ReadAsKeyboard_Click", ST_KEYBOARD.replace("{0}", pad.DeviceName));
        await B.waitFor(function () { return named(vm, PAD).length === 0; }, 10000, "the pad to leave");
        keyboard = await B.waitFor(function () { var r = online(vm, isKeyboard)[0]; return r && rowElOf(r) ? r : null; }, 25000, "the keyboard back");
        check(keyboard.DeviceName === name, "the keyboard came back under another name");
        await freshHas(vm, PAD, false, "the pad");
        await pick(vm, keyboard, ICADE, ICADE_TIP);
        out.records.push({ line: 2764, check: "Read as Keyboard shows on the pad's row and sends ReadAsKeyboard_Click: the status line reads PadForge's "
            + "words, the pad leaves, read on a fresh connection, and the keyboard is back and offers Read as iCade Controller again" });
    }

    async function usio(vm) {
        B.step("taiko");
        var drum = await rowNamed(vm, DRUMS[0]);
        await rowNamed(vm, DRUMS[1]);
        check(drum.VendorId === 0x0B9A && drum.ProductId === 0x0910 && drum.ShowUsioTekken === true && drum.ShowUsioTaiko !== true,
            "the drum's IDs or its row flags are not a Taiko board's");
        await pick(vm, drum, TEKKEN, USIO_TIP);
        await works(vm, 0, "the drum's first pad");
        await use(vm, TEKKEN, "UsioTekken_Click", ST_TEKKEN);
        for (var i = 0; i < STICKS.length; i++) await rowNamed(vm, STICKS[i]);
        check(!DRUMS.some(function (n) { return named(vm, n).length; }), "a drum stayed beside the sticks");
        await freshHas(vm, STICKS[3], true, "the fourth stick");
        out.records.push({ line: 2767, check: "Read as Tekken Sticks shows on a Taiko drum's row of a Namco USIO, tipped with PadForge's words, and sends "
            + "UsioTekken_Click: the status line reads PadForge's words, the two drums leave and four Tekken sticks come, read on a fresh connection. "
            + "The drum's first pad is hit and let go as the board reports it. The board is a stand-in on the loopback controller" });
        B.step("tekken");
        var stick = await rowNamed(vm, STICKS[0]);
        check(stick.ShowUsioTaiko === true && stick.ShowUsioTekken !== true, "the stick's row flags are not a Tekken board's");
        await pick(vm, stick, TAIKO, USIO_TIP);
        await works(vm, 2, "the stick's X");
        await use(vm, TAIKO, "UsioTaiko_Click", ST_TAIKO);
        await rowNamed(vm, DRUMS[0]);
        await rowNamed(vm, DRUMS[1]);
        check(!STICKS.some(function (n) { return named(vm, n).length; }), "a stick stayed beside the drums");
        await freshHas(vm, DRUMS[1], true, "the second drum");
        out.records.push({ line: 2771, check: "Read as Taiko Drums shows on a Tekken stick's row, tipped with PadForge's words, and sends UsioTaiko_Click: "
            + "the status line reads PadForge's words, the four sticks leave and the two drums come back, read on a fresh connection. The stick's X, "
            + "its first button, is pressed and let go as the board reports it" });
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 180000);
        await B.waitFor(function () { return devices(); }, 20000, "the graph");
        location.hash = "#/devices";
        var vm = devices();
        picked0 = vm.SelectedDevice || null;
        await (phase === "usio" ? usio : iCade)(vm);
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
    if (!out.ok) out.records = [];
    return out;
})()
