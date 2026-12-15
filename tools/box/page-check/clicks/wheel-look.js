// Leaves the Wheel group (pages/pad-rumble.js, PadPage.xaml 8122-8528) on
// screen for box-click.py's closing screenshot, and hands back the group's
// words: each visible text, tooltip and accessible name, for leftovers.py's
// --offline check. It is a look, not a test of writes: clicks/wheel.js is
// that. Run it on the board with the test wheel running with sweep
// (tools/linux-probe/uinput-wheel.c). It makes a controller
// holding the wheel, or takes the one a run before it left, sets Vehicle
// mode, opens More and waits for the live view. --set '{"view":"chart"}'
// puts the chart in the middle of the view, and anything else the group's
// top at the top. It leaves the controller and Vehicle mode in place, so
// restore the board's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    out.strings = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function group() { return document.querySelector('#pad-section-host .rumble-section [data-name="TabWheel"]'); }
    function card() { var g = group(); return g && g.querySelector(".centering-card"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }

    // The words a person can see or hear in the group: text under an
    // element that takes room, and the tooltips and accessible names of
    // the elements that do.
    function words(root) {
        var seen = new Set(), got = [];
        function add(kind, s) {
            s = (s || "").replace(/\s+/g, " ").trim();
            if (!s || seen.has(kind + "\u0000" + s)) return;
            seen.add(kind + "\u0000" + s);
            got.push({ kind: kind, text: s });
        }
        var walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (var n = walk.nextNode(); n; n = walk.nextNode()) {
            var p = n.parentElement;
            if (p && p.getClientRects().length && getComputedStyle(p).visibility !== "hidden") add("text", n.textContent);
        }
        Array.prototype.forEach.call(root.querySelectorAll("*"), function (e) {
            if (!e.getClientRects().length) return;
            add("tooltip", e.getAttribute("title"));
            add("name", e.getAttribute("aria-label"));
            add("help", e.getAttribute("aria-description"));
        });
        return got;
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        var pi;
        if (S.navItems().length === 0) {
            var wheels = list(M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === "PadForge Test Wheel";
            });
            if (wheels.length !== 1) throw new Error(wheels.length + " connected rows carry the test wheel's name, not 1");
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(wheels[0].InstanceGuid) });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
            out.notes.push("made a controller holding the test wheel");
        } else if (S.navItems().length === 1) {
            out.notes.push("took the controller a run before this one left");
        } else {
            throw new Error("the box lists " + S.navItems().length + " controllers");
        }
        pi = S.navItems()[0].PadIndex;
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasWheel === true && p;
        }, 15000, "the controller's wheel");
        location.hash = "#/pad/" + (pi + 1);
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button");
            return b.length > 4 && b;
        }, 10000, "the section strip");
        B.click(strip[2], "Rumble & Haptics");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Centering card");
        if (pad.CenteringMode !== 1) {
            var mode = card().querySelector('select[data-ui="ComboBox"]');
            await B.comboPick(mode, function (o) { return o.value === "1"; }, "Mode");
            await B.waitFor(function () { return M.byId(pad.$id).CenteringIsVehicle === true; }, 8000, "Vehicle mode");
        }
        var more = await B.waitFor(function () { return card().querySelector(".more-row"); }, 4000, "More");
        if (!more.classList.contains("expanded")) {
            B.click(more.querySelector(".fold-head"), "More's head");
            await B.waitFor(function () { return more.classList.contains("expanded"); }, 4000, "More to open");
        }
        await B.waitFor(function () { return M.byId(pad.$id).CenteringLiveShown === true; }, 8000, "the live view");
        await B.sleep(600);
        out.strings = words(group());
        out.notes.push("the group holds " + out.strings.length + " words, tooltips and names");
        if (args.view === "chart") card().querySelector("svg.steering-chart").scrollIntoView({ block: "center" });
        else group().scrollIntoView({ block: "start" });
        await B.sleep(600);
        var r = group().getBoundingClientRect();
        out.notes.push("the group spans x " + Math.round(r.left) + " to " + Math.round(r.right) + ", y " + Math.round(r.top) + " to "
            + Math.round(r.bottom) + " of the 1600 by 1000 view");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    }
    out.notes = out.notes.map(plain);
    return out;
})()
