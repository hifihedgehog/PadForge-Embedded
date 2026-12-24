// Checks that PadForge's battery walk runs on the box while no page is
// connected. The walk runs every 5 s on PadForge's UI timer, which keeps it
// even while the window cannot draw (InputService.cs 3684-3692,
// InputService.UiPark.cs 16-21), and it writes Battery Alerts'
// Notify at or Below to every device row as BatteryLowAt
// (UpdateBatteryIndicators, InputService.cs 5731-5738), whether or not a
// device has a battery. The box's loop runs PadForge's timers with no page
// (model/CoreHost.cs, Run).
//
// A row's BatteryLowAt raises no change of its own (DeviceRowViewModel.Board.cs
// 46-56), so a connected page never hears it, and each read is a fresh
// connection's first graph.
// - With the page connected, the threshold is set one up, and fresh reads a
//   second apart wait for every row's BatteryLowAt to follow: the walk ran,
//   within about a second of the read that saw it.
// - At once the threshold is set one more and the page's socket closes. The
//   shell's reconnects fail for 12 s, so no page is connected while two
//   walks are due, and the walk that saw the first value has no other due
//   before the page closed.
// - A fresh connection's first graph then reads every row's BatteryLowAt at
//   the new threshold: the walk ran with no page connected.
//
// The notes give numbers and booleans. The threshold goes back to where it
// was. Restore the board's settings after the run all the same.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");
    var RealSocket = window.WebSocket, ownSend = WebSocket.prototype.send;
    var t0 = null;

    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function rows() { var r = M.root(); return ((r && r.Devices && r.Devices.Devices) || []).filter(Boolean); }
    function allAt(list, n) { return list.length > 0 && list.every(function (d) { return d.BatteryLowAt === n; }); }
    // The rows and the threshold on a fresh connection's first graph.
    async function freshRows() {
        var f = await B.fresh();
        var devs = f.obj(M.root().Devices.$id), list = [];
        ((devs && devs.Devices) || []).forEach(function (d) {
            if (d && d.$ref !== undefined) d = f.obj(d.$ref);
            if (d) list.push(d);
        });
        return { rows: list, threshold: f.get(settings().$id, "BatteryNotifyThreshold") };
    }

    try {
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return settings() && rows().length > 0; }, 20000, "the box's settings and its device rows");
        t0 = settings().BatteryNotifyThreshold;
        var start = await freshRows();
        if (!allAt(start.rows, t0)) throw new Error("the rows' BatteryLowAt differ from the threshold at the start");
        var up = t0 + 1, next = t0 + 2;

        // The walk, with the page connected.
        B.step("the walk with the page");
        M.set(settings(), "BatteryNotifyThreshold", up);
        var seen = null, began = performance.now();
        while (performance.now() - began < 12000) {
            var r = await freshRows();
            if (allAt(r.rows, up)) { seen = r; break; }
            await B.sleep(1000);
        }
        if (!seen) throw new Error("no row's BatteryLowAt followed the threshold in 12 s with the page connected");
        var ranAt = performance.now();

        // At once: the next value, and no page.
        B.step("no page");
        var sock = null;
        WebSocket.prototype.send = function () { sock = this; return ownSend.apply(this, arguments); };
        M.set(settings(), "BatteryNotifyThreshold", next);
        WebSocket.prototype.send = ownSend;
        if (!sock) throw new Error("the threshold's set went out on no socket");
        window.WebSocket = function () {
            var fake = { readyState: 3, send: function () { }, close: function () { } };
            setTimeout(function () { if (fake.onclose) fake.onclose({ code: 1006 }); }, 500);
            return fake;
        };
        sock.close();
        var closedAt = performance.now();
        await B.sleep(12000);
        window.WebSocket = RealSocket;
        var after = await freshRows(), seenRows = after.rows, threshold = after.threshold;
        if (threshold !== next) throw new Error("a fresh connection reads the threshold " + threshold + ", not " + next);
        if (!allAt(seenRows, next)) throw new Error("a fresh connection reads rows at " + seenRows.map(function (d) { return d.BatteryLowAt; }).join("/") + ", not " + next);
        out.notes.push("the page closed " + Math.round(closedAt - began) + " ms after the threshold's first set, " + Math.round(closedAt - ranAt) +
            " ms after the read that saw its walk, stayed closed 12 s, and a fresh connection read all " +
            seenRows.length + " rows' BatteryLowAt at " + next + ": the battery walk ran with no page connected");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        window.WebSocket = RealSocket;
        WebSocket.prototype.send = ownSend;
        try {
            if (t0 !== null) {
                await B.waitFor(function () { return window.BoxShell ? window.BoxShell.link === true : true; }, 15000, "the page to connect again");
                if (settings() && settings().BatteryNotifyThreshold !== t0) M.set(settings(), "BatteryNotifyThreshold", t0);
            }
        } catch (e2) { }
    }
    return out;
})()
