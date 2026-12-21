// The Motion Server on the network.
// PadForge's Motion Server binds 127.0.0.1 (DsuMotionServer.cs 154 at
// bb59658c8), for an emulator on the same PC. The box is another machine
// than the emulator's. The script turns the
// Motion Server on through the box's Dashboard (EnableDsuMotionServer, the
// switch of Extras' Motion Server page), checks its status in PadForge's
// words and holds it on for args.holdSeconds while page-check/dsu-client.py
// reads it on this board and on the other one. Then it puts the switch back.
// Run it on a board with the settings copied first and compared after. The
// notes give booleans, ports, times and PadForge's words, never an address.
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
    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        var hold = (args.holdSeconds || 40) * 1000;
        B.deadline(args.limitMs || hold + 60000);
        await B.waitFor(function () { return e() && typeof e().EnableDsuMotionServer === "boolean"; }, 20000, "the box's Dashboard");
        set0 = { enabled: e().EnableDsuMotionServer, port: e().DsuMotionServerPort };
        out.notes.push("the Motion Server was " + (set0.enabled ? "on" : "off") + " on port " + set0.port);
        if (!set0.enabled) M.set(e(), "EnableDsuMotionServer", true);
        await B.waitFor(function () { return e().IsDsuServerRunning === true; }, 15000, "the Motion Server to run");
        if (String(e().DsuServerStatus || "") !== W.listening.replace("{0}", String(set0.port)))
            throw new Error("the Motion Server's status is not PadForge's words for its port");
        out.notes.push("the Motion Server runs at " + at() + " s, its status " + JSON.stringify(W.listening.replace("{0}", String(set0.port))));
        var end = Date.now() + hold;
        while (Date.now() < end) {
            await B.sleep(Math.min(5000, end - Date.now()));
            if (e().IsDsuServerRunning !== true) throw new Error("the Motion Server stopped during the hold");
        }
        out.notes.push("it ran through the " + hold / 1000 + " s hold, to " + at() + " s");
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            if (set0) {
                if (e().EnableDsuMotionServer !== set0.enabled) M.set(e(), "EnableDsuMotionServer", set0.enabled);
                if (!set0.enabled) await B.waitFor(function () { return e().IsDsuServerRunning !== true; }, 15000, "the Motion Server to stop");
            }
            out.notes.push("put back at " + at() + " s: switch " + (!!set0 && e().EnableDsuMotionServer === set0.enabled) +
                ", status " + (String(e().DsuServerStatus || "") === W.stopped ? JSON.stringify(W.stopped) : "other words"));
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    return out;
})()
