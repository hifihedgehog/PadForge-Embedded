// Checks that the two links at the foot of Home's first page (Views/HomePage.xaml
// 475-573) lead where their words say, also after a controller was plugged in
// or taken away while the page showed. The page draws the part again then and
// sets the new words on the nodes it has (pages/home.js, morph).
//
// The run needs a box with no virtual controller. It hands the page the box's
// changes for a controller that comes and goes itself, so it needs none, and
// asks the box for the real values at its end.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/HomePage.xaml");
    var engine = null;
    var MEMBERS = ["EngineStateKey", "FirstRunDeviceGuid", "FirstRunDeviceName"];

    function change(prop, value) { M.receive({ op: "change", id: engine.$id, prop: prop, value: value }); }
    function links() {
        return Array.from(document.querySelectorAll(".home-first-foot .home-link")).map(function (a) { return a.textContent; });
    }
    async function plug(there) {
        change("EngineStateKey", "Idle");
        change("FirstRunDeviceGuid", there ? "11111111-2222-3333-4444-555555555555" : null);
        change("FirstRunDeviceName", there ? "A controller" : "");
        await B.waitFor(function () { return !!document.querySelector(".home-first-card.device") === there; }, 5000, "the panel " + (there ? "with" : "without") + " a controller");
    }
    // Where each link leads, pressed on the panel as it stands. Coming back
    // to Home draws the panel anew, so each press has a change before it.
    async function leads(there, at) {
        await plug(!there);
        await plug(there);
        var words = links();
        if (words.length !== 2) throw new Error("the foot has " + words.length + " links, not 2");
        B.click(document.querySelectorAll(".home-first-foot .home-link")[at], "the link " + words[at]);
        await B.waitFor(function () { return location.hash !== "#/home"; }, 5000, "the page behind " + words[at]);
        var hash = location.hash;
        location.hash = "#/home";
        await B.waitFor(function () { return location.hash === "#/home" && document.querySelector(".home-first"); }, 5000, "Home again");
        return hash;
    }

    try {
        B.deadline(args.limitMs || 60000);
        engine = await B.waitFor(function () { var r = M.root(); return r && r.Live && r.Live.Engine; }, 20000, "the graph with the engine");
        if ((M.root().Pads || []).length) throw new Error("the box lists a controller, so Home shows no first page");
        if (location.hash !== "#/home") location.hash = "#/home";
        await B.waitFor(function () { return document.querySelector(".home-first"); }, 8000, "the first page");
        var got = [];
        for (var i = 0; i < 2; i++) {
            got.push(await leads(i === 0, 0), await leads(i === 0, 1));
        }
        out.notes.push("the links led to " + got.join(", "));
        if (got.join() !== "#/devices,#/profiles,#/devices,#/profiles")
            throw new Error("Pair and Profile after a controller came, then after one went, led to " + got.join(", "));
        out.records.push({ line: 569, check: "the first page's Pair a Bluetooth Controller opens Devices and Start From a Ready-made Profile opens Profiles, after a controller came and after one went" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (engine) MEMBERS.forEach(function (m) { M.reread(engine, m); });
        location.hash = "#/home";
    }
    return out;
})()
