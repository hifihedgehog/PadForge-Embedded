// A phone's web controller drives a slot. A socket
// opened from this page joins the box's Web Controller as PadForge's phone
// page joins it (controller_client.js 62-69 at bb59658c8), and sends that
// page's caps message (74) and its button messages (617 and 627), with A
// as button 0 (WebControllerServer.cs, _targetInputMap). The device the
// box makes for it goes to a new Xbox controller through PadForge's
// CreateController (MainWindow.xaml.cs 6264-6281), and A is held twice,
// for 2 s each, while a poller on the PC reads XInput. The controller,
// the device's row and any Web Controller value the run set are put back
// at the end. Run it on the board with the settings copied first and compared
// after. The notes give booleans, counts and times, never an address.
//
// The box serves the main address over HTTPS
// (model/shims/BoundaryHttpSys.cs), and the socket opens over wss, as the
// phone page's does on an HTTPS page (controller_client.js 55). Run it with
// box-click's --ignore-certificate-errors, which takes the box's
// self-signed certificate as a phone's user takes it past the warning.
// Over HTTPS the run loads the phone page from the Web Controller before
// the socket opens, as a phone does. .NET's listener on Linux asks every
// client for a certificate (HttpConnection.cs 106), and Chromium cancels a
// socket that meets that request before a load from the same port has
// settled the browser's answer to it.
// Run it with box-click's --browser and Chromium's
// headless shell, which answers the request with no certificate, as a
// phone that holds none does. Edge on the PC holds certificates
// it could send, so it waits on a picker no one answers.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    var PORT = 8081, made = [], ws = null, before = null, set0 = null, row = null, t0 = Date.now();
    function list(v) { return Array.isArray(v) ? v : []; }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function devices() { var r = M.root(); return list(r && r.Devices && r.Devices.Devices); }
    function at() { return ((Date.now() - t0) / 1000).toFixed(1); }
    function mapped(pad, r) {
        var p = S.padOf(pad);
        return !!p && list(p.MappedDevices).some(function (d) { return d && String(d.InstanceGuid) === String(r.InstanceGuid); });
    }
    function send(o) { ws.send(JSON.stringify(o)); }
    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () { var r = M.root(); return e() && r.Main && r.Devices && Array.isArray(r.Devices.Devices); }, 20000, "the box's graph");
        set0 = { enabled: e().EnableWebController, port: e().WebControllerPort };
        if (set0.port !== PORT) M.set(e(), "WebControllerPort", PORT);
        if (set0.enabled !== true) M.set(e(), "EnableWebController", true);
        await B.waitFor(function () { return e().IsWebControllerRunning === true && e().WebControllerPort === PORT; }, 20000, "the Web Controller to serve on " + PORT);
        var url = String(e().WebControllerUrl || "");
        var https = /^https:\/\//.test(url);
        if (!https && !/^http:\/\//.test(url)) throw new Error("the Web Controller's address is neither HTTP nor HTTPS");
        out.notes.push("the Web Controller serves " + (https ? "HTTPS" : "plain HTTP") + ", set by the run: port " + (set0.port !== PORT) + ", switch " + (set0.enabled !== true));
        if (https) {
            var page = await fetch(url + "/controller.html?layout=xbox360", { mode: "no-cors" }).then(function () { return true; }, function () { return false; });
            if (!page) throw new Error("the phone page did not load from the Web Controller");
            out.notes.push("the phone page loaded from the Web Controller at " + at() + " s");
        }

        B.step("the phone joins");
        before = devices().map(function (r) { return String(r.InstanceGuid); });
        var slots0 = S.navItems().length;
        ws = new WebSocket(url.replace(/^http/, "ws") + "/ws?id=boxclickwebslot&layout=xbox360");
        var opened = new Promise(function (ok, no) { ws.onopen = ok; ws.onerror = function () { no(new Error("the socket failed")); }; });
        var greeting = new Promise(function (ok) { ws.onmessage = function (m) { try { var d = JSON.parse(m.data); if (d.type === "connected") ok(true); } catch (x) { } }; });
        await opened;
        send({ type: "caps", vibrate: false });
        var greeted = await Promise.race([greeting, B.sleep(5000).then(function () { return false; })]);
        row = await B.waitFor(function () {
            return devices().filter(function (r) { return r && r.IsOnline === true && before.indexOf(String(r.InstanceGuid)) < 0; })[0];
        }, 15000, "the phone's device in the list");
        var phones = list(e().WebControllerPhones).length;
        out.notes.push("the socket opened over " + (https ? "wss" : "ws") + " at " + at() + " s, the box greeted it " + greeted + ", its device is listed online, phones " + phones);

        B.step("a controller for the phone");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(row.InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === slots0 + 1; }, 10000, "the new controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p, i, a) { return a.indexOf(p) === i; });
        var pad = made[made.length - 1];
        made = [pad];
        await B.waitFor(function () { return mapped(pad, row); }, 10000, "slot " + pad + " to hold the phone's device");
        out.notes.push("slot " + pad + " holds the phone's device at " + at() + " s, the box lists " + S.navItems().length + " controllers");

        B.step("A held twice");
        await B.sleep(9000);
        for (var k = 0; k < 2; k++) {
            out.notes.push("A down at " + at() + " s");
            send({ type: "input", kind: "button", code: 0, value: 1 });
            await B.sleep(2000);
            send({ type: "input", kind: "button", code: 0, value: 0 });
            out.notes.push("A up at " + at() + " s");
            await B.sleep(2000);
        }
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            if (ws) { try { ws.close(); } catch (x) { } }
            for (var i = 0; i < made.length; i++) {
                var p = made[i];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: p });
                await B.waitFor(function () { return !S.navItemOf(p); }, 10000, "slot " + p + "'s delete");
            }
            if (row) {
                await B.waitFor(function () {
                    var r = devices().filter(function (d) { return String(d.InstanceGuid) === String(row.InstanceGuid); })[0];
                    return !r || r.IsOnline !== true;
                }, 15000, "the phone's device to go offline");
                var vm = M.root().Devices;
                var left = devices().filter(function (d) { return String(d.InstanceGuid) === String(row.InstanceGuid); });
                left.forEach(function (d) { M.invoke(vm, "RemoveDevice", d); });
                await B.waitFor(function () { return devices().every(function (d) { return String(d.InstanceGuid) !== String(row.InstanceGuid); }); }, 10000, "the phone's row to go");
            }
            if (set0) {
                if (e().EnableWebController !== set0.enabled) M.set(e(), "EnableWebController", set0.enabled);
                if (e().WebControllerPort !== set0.port) M.set(e(), "WebControllerPort", set0.port);
                await B.sleep(1500);
            }
            out.notes.push("clean-up at " + at() + " s: controllers " + S.navItems().length + ", devices " + devices().length
                + ", switch put back " + (e().EnableWebController === (set0 && set0.enabled)) + ", port put back " + (e().WebControllerPort === (set0 && set0.port)));
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    return out;
})()
