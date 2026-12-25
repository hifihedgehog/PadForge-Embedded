// Checks that the two links at the foot of Home's first page (Views/HomePage.xaml
// 475-573) lead where their words say, also after a controller was plugged in
// or taken away while the page showed. The page draws the part again then and
// sets the new words on the nodes it has (pages/home.js, morph). Pair a
// Bluetooth controller goes to Devices. Start from a ready-made profile opens
// Get Profiles over Home with its source on Starters (GetProfilesCommand with
// "Starters"), and its Cancel leaves Home there.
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
    // Get Profiles as the page draws it, and the source picked in it. Its
    // group Becomes, under Community, looks the same and is no source.
    function dialogs() { return document.querySelectorAll(".pr-dialog.gp-dialog"); }
    function source() {
        var on = Array.from(document.querySelectorAll('.gp-dialog .gp-tabs [aria-checked="true"]')).filter(function (b) { return !b.closest(".gp-group"); });
        return on.length === 1 ? on[0].textContent : on.length + " sources";
    }
    // Where each link leads, pressed on the panel as it stands. Coming back
    // to Home draws the panel anew, so each press has a change before it.
    async function leads(there, at) {
        await plug(!there);
        await plug(there);
        var words = links();
        if (words.length !== 2) throw new Error("the foot has " + words.length + " links, not 2");
        B.click(document.querySelectorAll(".home-first-foot .home-link")[at], "the link " + words[at]);
        await B.waitFor(function () { return location.hash !== "#/home" || dialogs().length; }, 5000, "what stands behind " + words[at]);
        if (dialogs().length) {
            var frame = dialogs()[0];
            await B.waitFor(function () { return frame.querySelectorAll(".gp-starter").length > 0; }, 5000, "the starters in Get Profiles");
            var led = "Get Profiles on " + source();
            if (dialogs().length !== 1 || location.hash !== "#/home") led += ", " + dialogs().length + " times, over " + location.hash;
            B.click(Array.from(frame.querySelectorAll(".pr-dlg-foot button")).filter(function (b) { return b.textContent === "Cancel"; })[0], "Get Profiles' Cancel");
            await B.waitFor(function () { return !dialogs().length && document.querySelector(".home-first"); }, 5000, "Home under Get Profiles");
            return led;
        }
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
        if (got.join() !== "#/devices,Get Profiles on Starters,#/devices,Get Profiles on Starters")
            throw new Error("Pair and Profile after a controller came, then after one went, led to " + got.join(", "));
        out.records.push({ line: 569, check: "the first page's Pair a Bluetooth controller opens Devices and Start from a ready-made profile opens Get Profiles on its Starters, after a controller came and after one went" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (engine) MEMBERS.forEach(function (m) { M.reread(engine, m); });
        location.hash = "#/home";
    }
    return out;
})()
