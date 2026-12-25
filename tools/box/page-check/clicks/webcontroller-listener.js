// The Web Controller's listener while a phone is on it. PadForge has one
// listener for the Web Controller, for Remote Play and for the answer page.
// It starts anew, or only changes the pages it serves, as their switches turn
// (InputService.cs, ApplyWebPages, StartWebServerIfEnabled and
// StopWebServer). The script joins as a phone, as webcontroller-slot.js does,
// and then changes one thing after the other under it: the same phone comes a
// second time, the port changes, the plain address comes and goes, the switch
// goes off and on, and the engine stops and starts. After each it checks what
// the card says, which port answers, what became of the phone's socket, and
// that the phone is the same device when it is back.
//
// args.port gives the first of four ports to use, 8091 unless given. Run it
// with box-click's --ignore-certificate-errors, on a board with the settings
// copied first, or on a copy of the box. It puts back what it set. The notes
// give booleans, counts and times, never an address.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    var P1 = args.port || 8091, P2 = P1 + 1, PLAIN = P1 + 2;
    var STOPPED = "Stopped"; // Strings.resx, Common_Stopped
    var set0 = null, before = null, phone = null, device = null, t0 = Date.now();
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function main() { var r = M.root(); return r && r.Main; }
    function list(v) { return Array.isArray(v) ? v : []; }
    function devices() { var r = M.root(); return list(r && r.Devices && r.Devices.Devices); }
    function rows() { return devices().filter(function (d) { return d && before.indexOf(String(d.InstanceGuid)) < 0; }); }
    function phones() { return list(e().WebControllerPhones).length; }
    function at() { return ((Date.now() - t0) / 1000).toFixed(1); }
    function same(what, got, wanted) { if (got !== wanted) throw new Error(what + ": " + JSON.stringify(got) + ", not " + JSON.stringify(wanted)); }
    function host() { return new URL(String(e().WebControllerUrl)).hostname; }
    // Whether something answers there. A refused or silent port fails.
    function answers(scheme, name, port) {
        return Promise.race([
            fetch(scheme + "://" + name + ":" + port + "/", { mode: "no-cors", cache: "no-store" }).then(function () { return true; }, function () { return false; }),
            B.sleep(6000).then(function () { return false; })
        ]);
    }
    function join(name, port) {
        return new Promise(function (ok, no) {
            var s = new WebSocket("wss://" + name + ":" + port + "/ws?id=boxclicklistener&layout=xbox360");
            var p = { socket: s, closed: false };
            s.onmessage = function (m) { try { if (JSON.parse(m.data).type === "connected") ok(p); } catch (x) { } };
            s.onclose = function () { p.closed = true; no(new Error("the phone's socket failed")); };
            setTimeout(function () { no(new Error("nobody greeted the phone")); }, 8000);
        });
    }
    // The card can still show the listener from before a change, and a phone
    // tries again on its own (controller_client.js), so this one does too.
    async function comeIn(port, what) {
        var until = Date.now() + 15000;
        for (;;) {
            try { return await join(host(), port); }
            catch (x) {
                if (Date.now() > until) throw new Error(x.message + ", " + what);
                await B.sleep(200);
            }
        }
    }
    async function served(port, what) {
        await B.waitFor(function () { return e().IsWebControllerRunning === true && String(e().WebControllerUrl || "").endsWith(":" + port); }, 30000, "the Web Controller on its port, " + what);
        phone = await comeIn(port, what);
        await B.waitFor(function () { return e().WebControllerClientCount === 1 && phones() === 1 && rows().length === 1 && rows()[0].IsOnline === true; }, 10000, "one phone on the card and in the devices, " + what);
        if (device === null) device = String(rows()[0].InstanceGuid);
        same("the phone's device " + what, String(rows()[0].InstanceGuid) === device, true);
    }
    async function gone(old, what) {
        await B.waitFor(function () { return old.closed; }, 10000, "the phone's socket to end, " + what);
    }
    async function stopped(name, what) {
        await B.waitFor(function () { return e().IsWebControllerRunning === false; }, 15000, "the Web Controller to stop, " + what);
        await B.waitFor(function () { return phones() === 0 && rows().every(function (d) { return d.IsOnline !== true; }); }, 10000, "the phone to go, " + what);
        same("the card's status " + what, String(e().WebControllerStatus), STOPPED);
        same("its count " + what, e().WebControllerClientCount, 0);
        same("its address " + what, String(e().WebControllerUrl || ""), "");
        same("its QR code " + what, e().HasWebControllerQr === true, false);
        same("the port " + what, await answers("https", name, P2), false);
    }
    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { return e() && typeof e().EnableWebController === "boolean" && main() && main().IsEngineRunning === true && Array.isArray(M.root().Devices && M.root().Devices.Devices); }, 30000, "the box's Dashboard with the engine running");
        set0 = { on: e().EnableWebController, port: e().WebControllerPort, plain: e().EnableWebControllerPlainHttp, plainPort: e().WebControllerPlainHttpPort, local: e().WebControllerPlainHttpLocalOnly };
        before = devices().map(function (d) { return String(d.InstanceGuid); });

        B.step("the switch goes on, and a phone joins");
        if (set0.on) { M.set(e(), "EnableWebController", false); await B.waitFor(function () { return e().IsWebControllerRunning === false; }, 15000, "the Web Controller to stop first"); }
        if (set0.plain) M.set(e(), "EnableWebControllerPlainHttp", false);
        if (set0.port !== P1) M.set(e(), "WebControllerPort", P1);
        M.set(e(), "EnableWebController", true);
        await served(P1, "after the switch");
        out.notes.push("a phone is on at " + at() + " s");

        B.step("the same phone comes a second time");
        var first = phone;
        await served(P1, "after it came a second time");
        await gone(first, "after it came a second time");
        await B.sleep(1000);
        same("the phones", phones(), 1);
        same("the newer socket", phone.closed, false);
        same("the device's row online", rows()[0].IsOnline, true);
        out.notes.push("the older socket ended and the newer one stays, one phone, at " + at() + " s");

        B.step("the port changes");
        var name = host(), old = phone;
        M.set(e(), "WebControllerPort", P2);
        await gone(old, "after the port changed");
        await served(P2, "after the port changed");
        same("the old port", await answers("https", name, P1), false);
        out.notes.push("the phone went with the old port and is back on the new one, the same device, at " + at() + " s");

        B.step("the plain address comes");
        old = phone;
        M.set(e(), "WebControllerPlainHttpLocalOnly", false);
        M.set(e(), "WebControllerPlainHttpPort", PLAIN);
        M.set(e(), "EnableWebControllerPlainHttp", true);
        await gone(old, "as the plain address came");
        await served(P2, "with a plain address");
        await B.waitFor(function () { return String(e().WebControllerPlainUrl || "").indexOf(":" + PLAIN) > 0; }, 15000, "the plain address on the card");
        same("the plain port", await answers("http", name, PLAIN), true);
        out.notes.push("both addresses answer at " + at() + " s");

        B.step("the plain address goes");
        old = phone;
        M.set(e(), "EnableWebControllerPlainHttp", false);
        await gone(old, "as the plain address went");
        await served(P2, "without a plain address");
        same("the plain port", await answers("http", name, PLAIN), false);
        same("the plain address on the card", String(e().WebControllerPlainUrl || ""), "");
        out.notes.push("the plain address is gone and the main one answers at " + at() + " s");

        B.step("the switch goes off and on");
        old = phone;
        M.set(e(), "EnableWebController", false);
        await gone(old, "as the switch went off");
        await stopped(name, "with the switch off");
        M.set(e(), "EnableWebController", true);
        await served(P2, "after the switch went on again");
        out.notes.push("off and on again at " + at() + " s");

        B.step("the engine stops and starts");
        old = phone;
        M.invoke(e(), "EngineToggleRequested", null);
        await gone(old, "as the engine stopped");
        // IsEngineRunning goes off as the stop begins. A start before its end
        // does nothing (InputService.cs, Start).
        await B.waitFor(function () { return main().IsEngineRunning === false && e().EngineStateKey === "Stopped"; }, 20000, "the engine to stop");
        await stopped(name, "with the engine stopped");
        same("the switch", e().EnableWebController, true);
        M.invoke(e(), "EngineToggleRequested", null);
        await B.waitFor(function () { return main().IsEngineRunning === true; }, 20000, "the engine to run");
        await served(P2, "after the engine started again");
        out.notes.push("the engine took it down and brought it back at " + at() + " s");

        B.step("the phone leaves");
        phone.socket.close();
        await B.waitFor(function () { return phones() === 0 && e().WebControllerClientCount === 0 && rows()[0].IsOnline !== true; }, 15000, "the phone to go");
        same("the Web Controller", e().IsWebControllerRunning, true);
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            if (phone) { try { phone.socket.close(); } catch (x) { } }
            if (main() && main().IsEngineRunning === false) M.invoke(e(), "EngineToggleRequested", null);
            if (set0) {
                if (e().EnableWebControllerPlainHttp !== set0.plain) M.set(e(), "EnableWebControllerPlainHttp", set0.plain);
                if (e().WebControllerPlainHttpPort !== set0.plainPort) M.set(e(), "WebControllerPlainHttpPort", set0.plainPort);
                if (e().WebControllerPlainHttpLocalOnly !== set0.local) M.set(e(), "WebControllerPlainHttpLocalOnly", set0.local);
                if (e().EnableWebController !== set0.on) M.set(e(), "EnableWebController", set0.on);
                if (e().WebControllerPort !== set0.port) M.set(e(), "WebControllerPort", set0.port);
            }
            if (before && rows().length) {
                await B.waitFor(function () { return rows().every(function (d) { return d.IsOnline !== true; }); }, 15000, "the phone's device to go offline");
                rows().forEach(function (d) { M.invoke(M.root().Devices, "RemoveDevice", d); });
                await B.waitFor(function () { return rows().length === 0; }, 10000, "the phone's row to go");
            }
            out.notes.push("put back at " + at() + " s");
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    return out;
})()
