// Reads the Devices page on a box that reads a stand-in for one of Konami's
// two arcade I/O boards on the board's loopback controller
// (tools/linux-probe/konami-board.c), whose controls go down
// for half a second and up for half a second, one after the other.
// With --set '{"phase":"p3io"}' it is the P3IO, 1CCF:8008. The stand-in
// works player 1's Start and up arrow, then player 2's menu up and right
// arrow, and the run checks:
// - The board is two dance pads under the names the SDL fork's driver gives
//   them, on two rows, and a fresh connection reads both.
// - With player 1's row picked, the Test Inputs card shows Start and the hat
//   up, and nothing else. With player 2's it shows Y, where the driver's
//   mapping puts menu up, and the hat right, and nothing else. So a side
//   moves its own row and not the other's.
// With --set '{"phase":"p4io"}' it is the P4IO, 1CCF:8010, whose word has
// bits 0, 17 and 31 set in turn, and the run checks that it is one device
// of 32 buttons and no hat, and that buttons 0, 17 and 31 are what moves.
// Each run waits at its end for the stand-in to be unplugged, and checks
// that the rows leave.
// Copy the box's settings before the run and restore them after, since
// PadForge remembers each device. Give box-click.py --limit 180.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    // The names, buttons and layouts the SDL fork gives the two boards
    // (SDL_hidapi_konami_p3io.c 227 and SDL_hidapi_konami_p4io_proto.c 78-96
    // at 7bd9f13988), and what the stand-in works, by the numbers PadForge
    // gives a gamepad's buttons and any other device's (SdlDeviceWrapper.cs
    // 2123-2189 at 7c6027999). A dance pad's mapping has five buttons beside the arrows,
    // and PadForge lists those alone (3588-3633): A, Y, LB, RB and Start.
    var BOARDS = {
        p3io: { product: 0x8008, gamepad: true, rows: [
            { name: "Konami P3IO DDR P1", buttons: 5, hats: 1, moves: ["button 7", "hat 0"] },
            { name: "Konami P3IO DDR P2", buttons: 5, hats: 1, moves: ["button 3", "hat 90"] }] },
        p4io: { product: 0x8010, gamepad: false, rows: [
            { name: "Konami P4IO", buttons: 32, hats: 0, moves: ["button 0", "button 17", "button 31"] }] }
    };
    var board = BOARDS[args.phase === "p4io" ? "p4io" : "p3io"];
    var startHash = location.hash, picked0 = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function devices() { var r = M.root(); return r && r.Devices && r.Devices.$id !== undefined ? r.Devices : null; }
    function named(vm, name) {
        return list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && r.DeviceName === name; });
    }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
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
    // What is held, by the box's values and as the card draws it.
    function sent(vm) {
        return list(vm.RawButtons).filter(function (b) { return b.IsPressed === true; }).map(function (b) { return "button " + b.Index; })
            .concat(list(vm.RawPovs).filter(function (p) { return p.IsCentered !== true; }).map(function (p) { return "hat " + p.AngleDegrees; }));
    }
    function drawn(card) {
        var held = [];
        card.querySelectorAll(".dv-buttoncell").forEach(function (c) { if (c.classList.contains("held")) held.push("button " + c.textContent); });
        card.querySelectorAll(".dv-pov g").forEach(function (g) {
            if (g.getAttribute("visibility") !== "hidden") held.push("hat " + parseFloat(/rotate\(([-\d.]+)/.exec(g.getAttribute("transform"))[1]));
        });
        return held;
    }
    // Watches the picked device over two rounds of the stand-in's, from a
    // moment at which nothing shows, since the frame of a new pick can still
    // draw the row before it. Every control it works shows alone, each is
    // let go, and no other shows.
    async function watch(vm, card, wanted, what) {
        await B.waitFor(function () { return !sent(vm).length && !drawn(card).length; }, 4000, what + " at rest");
        var box = {}, page = {}, rest = 0, end = performance.now() + 9500;
        while (performance.now() < end) {
            var now = sent(vm), here = drawn(card);
            if (now.length > 1 || here.length > 1) throw new Error(what + " shows two controls at once");
            if (!now.length && !here.length) rest++;
            if (now.length) box[now[0]] = true;
            if (here.length) page[here[0]] = true;
            await B.sleep(40);
        }
        var want = wanted.slice().sort().join(", ");
        var fromBox = Object.keys(box).sort().join(", "), onPage = Object.keys(page).sort().join(", ");
        check(fromBox === want, what + " moved " + (fromBox || "nothing") + " on the box, not " + want);
        check(onPage === want, what + " moved " + (onPage || "nothing") + " on the page, not " + want);
        check(rest > 10, what + " was never at rest");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 180000);
        await B.waitFor(function () { return devices(); }, 20000, "the graph");
        location.hash = "#/devices";
        var vm = devices();
        picked0 = vm.SelectedDevice || null;
        B.step("the rows");
        for (var i = 0; i < board.rows.length; i++) {
            var want = board.rows[i];
            want.row = await B.waitFor(function () { var r = named(vm, want.name)[0]; return r && rowElOf(r) ? r : null; }, 20000, want.name + "'s row");
            check(named(vm, want.name).length === 1, want.name + " has more than one row");
            check(want.row.VendorId === 0x1CCF && want.row.ProductId === board.product, want.name + " has other IDs");
            check(shown(rowElOf(want.row)) && rowElOf(want.row).textContent.indexOf(want.name) >= 0, want.name + " is not on the page");
        }
        var fr = await B.fresh();
        var rows = list(fr.get(vm.$id, "Devices")).map(function (r) { return r && r.$ref !== undefined ? fr.obj(r.$ref) : r; });
        board.rows.forEach(function (w) {
            check(rows.some(function (r) { return r && r.IsOnline === true && r.DeviceName === w.name; }), "a fresh connection does not read " + w.name);
        });
        out.records.push({ line: 375, check: "a stand-in for Konami's " + (board.gamepad ? "P3IO shows as its two dance pads" : "P4IO shows as one device")
            + ", under the names the SDL fork's driver gives, read on a fresh connection" });

        for (i = 0; i < board.rows.length; i++) {
            want = board.rows[i];
            B.step(want.name);
            await press(rowElOf(want.row).querySelector(".dv-namecell") || rowElOf(want.row), want.name + "'s row");
            await B.waitFor(function () { return vm.SelectedDevice === want.row && vm.PickedCount === 1; }, 8000, want.name + "'s pick");
            var card = await B.waitFor(function () {
                var c = document.querySelector("#page-devices .dv-test");
                return vm.ShowTestCard === true && shown(c) && list(vm.RawButtons).length === want.buttons ? c : null;
            }, 8000, want.name + "'s Test Inputs card");
            check((vm.ShowGamepadTest === true) === board.gamepad, want.name + " is " + (board.gamepad ? "no gamepad" : "a gamepad"));
            check(list(vm.RawPovs).length === want.hats, want.name + " has " + list(vm.RawPovs).length + " hats");
            var more = card.querySelector(".more-row");
            if (board.gamepad && !more.classList.contains("expanded")) {
                // The page draws the row for the new pick a frame after the box's values.
                await B.waitFor(function () { return shown(more.querySelector(".fold-head")); }, 4000, "More's head to show");
                B.click(more.querySelector(".fold-head"), "More's head");
                await B.waitFor(function () { return more.classList.contains("expanded"); }, 4000, "More to open");
            }
            await B.waitFor(function () { return card.querySelectorAll(".dv-buttoncell").length === want.buttons && shown(card.querySelector(".dv-buttoncell")); },
                5000, want.name + "'s button cells");
            await watch(vm, card, want.moves, want.name);
            out.notes.push(want.name + ": " + want.buttons + " buttons, " + want.hats + " hats, " + want.moves.join(" and ") + " moved and nothing else");
        }
        out.records.push({ line: 1633, check: "the button cells and the hat follow the controls the stand-in works, each on its own side's row alone" });

        B.step("unplugged");
        await B.waitFor(function () { return board.rows.every(function (w) { return !named(vm, w.name).length; }); }, 90000, "the rows to leave with the board");
        out.notes.push("the rows left as the board was unplugged");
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
