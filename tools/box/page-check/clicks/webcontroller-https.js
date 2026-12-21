// The Web Controller over HTTPS and the Motion Server on the network.
// PadForge makes a self-signed
// certificate, keeps it in the machine store and binds it to the port with
// netsh (WebControllerTls.cs 8-25 at bb59658c8). The box keeps it in the
// service user's store and hands it to the listener itself
// (model/shims/BoundaryHttpSys.cs). The script turns the Web Controller and
// the Motion Server on through the box's Dashboard, checks that the address
// is HTTPS with no HTTPS warning and that each status is PadForge's words,
// and holds both on for args.holdSeconds while a TLS client and a DSU client
// read the box from the other board. Then it puts both switches back. Run it
// on the board with the settings copied first and compared after. The notes
// give booleans, ports, times and PadForge's words, never an address.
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
    var set0 = null, t0 = Date.now();
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function at() { return ((Date.now() - t0) / 1000).toFixed(1); }
    function str(v) { return typeof v === "string" ? v : ""; }
    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        var hold = (args.holdSeconds || 60) * 1000;
        B.deadline(args.limitMs || hold + 90000);
        await B.waitFor(function () { return e() && typeof e().EnableWebController === "boolean" && typeof e().EnableDsuMotionServer === "boolean"; }, 20000, "the box's Dashboard");
        set0 = { web: e().EnableWebController, port: e().WebControllerPort, dsu: e().EnableDsuMotionServer, dsuPort: e().DsuMotionServerPort };
        out.notes.push("before the run: the Web Controller " + (set0.web ? "on" : "off") + " on port " + set0.port +
            ", the Motion Server " + (set0.dsu ? "on" : "off") + " on port " + set0.dsuPort);
        if (!set0.web) M.set(e(), "EnableWebController", true);
        if (!set0.dsu) M.set(e(), "EnableDsuMotionServer", true);
        await B.waitFor(function () { return e().IsWebControllerRunning === true && /^https?:\/\//.test(str(e().WebControllerUrl)); }, 30000, "the Web Controller to serve");
        await B.waitFor(function () { return e().IsDsuServerRunning === true; }, 15000, "the Motion Server to run");
        var url = str(e().WebControllerUrl), warning = str(e().WebControllerHttpsWarning);
        out.notes.push("the Web Controller serves at " + at() + " s: the address is " + (/^https:\/\//.test(url) ? "HTTPS" : "plain HTTP") +
            " on port " + e().WebControllerPort + ", the HTTPS warning " + (warning === "" ? "is empty" : "reads " + JSON.stringify(warning)) +
            ", the QR code " + (e().HasWebControllerQr === true ? "is there" : "is missing"));
        if (!/^https:\/\//.test(url)) throw new Error("the Web Controller's address is not HTTPS");
        if (warning !== "") throw new Error("the Web Controller shows an HTTPS warning");
        if (str(e().DsuServerStatus) !== W.listening.replace("{0}", String(set0.dsuPort)))
            throw new Error("the Motion Server's status is not PadForge's words for its port");
        out.notes.push("the Motion Server's status " + JSON.stringify(W.listening.replace("{0}", String(set0.dsuPort))));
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
            if (set0) {
                if (e().EnableWebController !== set0.web) M.set(e(), "EnableWebController", set0.web);
                if (e().EnableDsuMotionServer !== set0.dsu) M.set(e(), "EnableDsuMotionServer", set0.dsu);
                if (!set0.web) await B.waitFor(function () { return e().IsWebControllerRunning !== true; }, 15000, "the Web Controller to stop");
                if (!set0.dsu) await B.waitFor(function () { return e().IsDsuServerRunning !== true; }, 15000, "the Motion Server to stop");
            }
            out.notes.push("put back at " + at() + " s: switches " + (!!set0 && e().EnableWebController === set0.web && e().EnableDsuMotionServer === set0.dsu) +
                ", the Motion Server's status " + (str(e().DsuServerStatus) === W.stopped ? JSON.stringify(W.stopped) : "other words"));
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    return out;
})()
