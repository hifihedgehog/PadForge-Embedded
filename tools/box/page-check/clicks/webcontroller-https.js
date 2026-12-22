// The Web Controller over HTTPS and the Motion Server on the network.
// PadForge makes a self-signed
// certificate, keeps it in the machine store and binds it to the port with
// netsh (WebControllerTls.cs 8-25 at bb59658c8). The box keeps it in the
// service user's store and gives it to its own build of .NET's listener
// (model/shims/BoundaryHttpSys.cs, httplistener/HttpListener.Certificates.cs).
// The script turns the Web Controller and the Motion Server on through the
// box's Dashboard and checks that the address is HTTPS with no HTTPS warning
// and that each status is PadForge's words.
//
// Then it checks that a browser gets in without being asked for a
// certificate, as PadForge's binding asks for none (110-111). A socket opens
// first, with nothing loaded from the port before it. A browser cancels a
// socket that meets such a request. The phone page then loads in a frame and
// joins over a socket of its own. A browser that holds certificates waits
// there for its user to pick one, and the phone never joins. Each has 10 s,
// and the script fails when either does not get in. Run it in Edge on a PC
// that holds certificates, with box-click's --ignore-certificate-errors,
// which takes the self-signed certificate as a phone's user does. A browser
// that holds none answers a request by itself, so there only the first check
// can fail.
//
// Both servers then stay on for args.holdSeconds, 60 unless given, while a
// TLS client and a DSU client read the box from another machine. The script
// puts back every value it set and takes the phones' rows out again. Run it
// on a board with the settings copied first and compared after, or on a copy
// of the box, where args.port and args.dsuPort give the two servers ports of
// their own. The notes give booleans, ports, times and PadForge's words,
// never an address.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        listening: "Listening on port {0}", // 91
        stopped: "Stopped" // 85
    };
    var GETS_IN_MS = 10000;
    var set0 = null, t0 = Date.now(), before = null, ws = null, frame = null;
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function at() { return ((Date.now() - t0) / 1000).toFixed(1); }
    function str(v) { return typeof v === "string" ? v : ""; }
    function devices() { var r = M.root(); var d = r && r.Devices && r.Devices.Devices; return Array.isArray(d) ? d : []; }
    // The phones' rows: every device that was not there before the first joined.
    function rows() { return before ? devices().filter(function (d) { return d && before.indexOf(String(d.InstanceGuid)) < 0; }) : []; }
    function phones() { return (e().WebControllerPhones || []).length; }
    // How a socket fares: "opened", "failed" or "hung".
    function fares(socket) {
        return Promise.race([
            new Promise(function (r) { socket.onopen = function () { r("opened"); }; socket.onerror = function () { r("failed"); }; }),
            B.sleep(GETS_IN_MS).then(function () { return "hung"; })
        ]);
    }
    function leaveBrowser() {
        if (ws) { try { ws.close(); } catch (x) { } ws = null; }
        if (frame) { frame.remove(); frame = null; }
    }
    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        var hold = (args.holdSeconds || 60) * 1000;
        B.deadline(args.limitMs || hold + 90000);
        await B.waitFor(function () { return e() && typeof e().EnableWebController === "boolean" && typeof e().EnableDsuMotionServer === "boolean" && Array.isArray(M.root().Devices && M.root().Devices.Devices); }, 20000, "the box's Dashboard");
        set0 = { web: e().EnableWebController, port: e().WebControllerPort, dsu: e().EnableDsuMotionServer, dsuPort: e().DsuMotionServerPort };
        out.notes.push("before the run: the Web Controller " + (set0.web ? "on" : "off") + " on port " + set0.port +
            ", the Motion Server " + (set0.dsu ? "on" : "off") + " on port " + set0.dsuPort);
        var port = args.port || set0.port, dsuPort = args.dsuPort || set0.dsuPort;
        if (port !== set0.port) M.set(e(), "WebControllerPort", port);
        if (dsuPort !== set0.dsuPort) M.set(e(), "DsuMotionServerPort", dsuPort);
        if (!set0.web) M.set(e(), "EnableWebController", true);
        if (!set0.dsu) M.set(e(), "EnableDsuMotionServer", true);
        await B.waitFor(function () { return e().IsWebControllerRunning === true && new RegExp("^https?://.*:" + port + "$").test(str(e().WebControllerUrl)); }, 30000, "the Web Controller to serve on port " + port);
        await B.waitFor(function () { return e().IsDsuServerRunning === true; }, 15000, "the Motion Server to run");
        var url = str(e().WebControllerUrl), warning = str(e().WebControllerHttpsWarning);
        out.notes.push("the Web Controller serves at " + at() + " s: the address is " + (/^https:\/\//.test(url) ? "HTTPS" : "plain HTTP") +
            " on port " + e().WebControllerPort + ", the HTTPS warning " + (warning === "" ? "is empty" : "reads " + JSON.stringify(warning)) +
            ", the QR code " + (e().HasWebControllerQr === true ? "is there" : "is missing"));
        if (!/^https:\/\//.test(url)) throw new Error("the Web Controller's address is not HTTPS");
        if (warning !== "") throw new Error("the Web Controller shows an HTTPS warning");
        if (str(e().DsuServerStatus) !== W.listening.replace("{0}", String(dsuPort)))
            throw new Error("the Motion Server's status is not PadForge's words for its port");
        out.notes.push("the Motion Server's status " + JSON.stringify(W.listening.replace("{0}", String(dsuPort))));

        B.step("a browser gets in");
        before = devices().map(function (d) { return String(d.InstanceGuid); });
        var had = phones(), t1 = Date.now(), kept = [];
        ws = new WebSocket(url.replace(/^http/, "ws") + "/ws?id=boxclickhttps&layout=xbox360");
        var how = await fares(ws);
        out.notes.push("a wss socket with nothing loaded before it " + how + " after " + (Date.now() - t1) + " ms");
        if (how !== "opened") kept.push("a socket with nothing loaded before it " + how);
        else await B.waitFor(function () { return phones() === had + 1; }, 5000, "the box to list the first phone");
        var first = phones(), t2 = Date.now();
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:-2000px;top:0;width:400px;height:800px;border:0";
        frame.src = url + "/controller.html?layout=xbox360";
        document.body.appendChild(frame);
        var joined = await B.waitFor(function () { return phones() === first + 1; }, GETS_IN_MS, "the phone page").then(function () { return true; }, function () { return false; });
        out.notes.push("the phone page " + (joined ? "loaded and joined over a socket of its own after " : "had not joined after ") + (Date.now() - t2) + " ms, in " +
            (/Edg/.test(navigator.userAgent) ? "Edge" : "a browser other than Edge") + ", phones " + phones());
        if (!joined) kept.push("the phone page did not join in " + GETS_IN_MS / 1000 + " s");
        if (kept.length) throw new Error("a browser was kept out, as one is that is asked for a certificate: " + kept.join(", and "));
        leaveBrowser();
        await B.waitFor(function () { return phones() === had; }, 15000, "the phones to go");
        var end = Date.now() + hold;
        while (Date.now() < end) {
            await B.sleep(Math.min(5000, end - Date.now()));
            if (e().IsWebControllerRunning !== true) throw new Error("the Web Controller stopped during the hold");
            if (e().IsDsuServerRunning !== true) throw new Error("the Motion Server stopped during the hold");
        }
        out.notes.push("both ran through the " + hold / 1000 + " s hold, to " + at() + " s");
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            leaveBrowser();
            if (rows().length) {
                await B.waitFor(function () { return rows().every(function (d) { return d.IsOnline !== true; }); }, 15000, "the phones' devices to go offline");
                rows().forEach(function (d) { M.invoke(M.root().Devices, "RemoveDevice", d); });
                await B.waitFor(function () { return rows().length === 0; }, 10000, "the phones' rows to go");
            }
            if (set0) {
                if (e().EnableWebController !== set0.web) M.set(e(), "EnableWebController", set0.web);
                if (e().EnableDsuMotionServer !== set0.dsu) M.set(e(), "EnableDsuMotionServer", set0.dsu);
                if (!set0.web) await B.waitFor(function () { return e().IsWebControllerRunning !== true; }, 15000, "the Web Controller to stop");
                if (!set0.dsu) await B.waitFor(function () { return e().IsDsuServerRunning !== true; }, 15000, "the Motion Server to stop");
                if (e().WebControllerPort !== set0.port) M.set(e(), "WebControllerPort", set0.port);
                if (e().DsuMotionServerPort !== set0.dsuPort) M.set(e(), "DsuMotionServerPort", set0.dsuPort);
                await B.waitFor(function () { return e().WebControllerPort === set0.port && e().DsuMotionServerPort === set0.dsuPort; }, 5000, "the ports to go back");
            }
            out.notes.push("put back at " + at() + " s: switches " + (!!set0 && e().EnableWebController === set0.web && e().EnableDsuMotionServer === set0.dsu) +
                ", ports " + (!!set0 && e().WebControllerPort === set0.port && e().DsuMotionServerPort === set0.dsuPort) +
                ", the phones' rows gone " + (rows().length === 0) +
                ", the Motion Server's status " + (str(e().DsuServerStatus) === W.stopped ? JSON.stringify(W.stopped) : "other words"));
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    return out;
})()
