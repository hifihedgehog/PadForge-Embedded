// Reads the Centering card's live torque (pages/pad-rumble.js, PadPage.xaml
// 8309-8354) as Vehicle mode comes on, for the box's centering runtime:
// PadForge's force comes in once the wheel has stayed within 5 degrees of
// one place for 300 ms, and then over a second (WheelCentering.cs, Start,
// CalmMs and SoftStartMs). Run it on the board with the test wheel running
// (tools/linux-probe/uinput-wheel.c), with hold N to stand the
// wheel still off center or with sweep. It makes a controller holding the
// wheel, or takes the one a run before it left, opens Rumble & Haptics in
// Spring mode, then sets Vehicle mode, which starts the centering afresh
// (WheelCenteringRuntime.cs 147), and reads CenteringLiveTorque and
// CenteringLiveAngle every 20 ms. --set '{"seconds":S}' reads for S
// seconds, 3 by default, and "name" takes the wheel by its row's name,
// "PadForge Test Wheel" by default. It hands back numbers only, and leaves the
// controller and Vehicle mode in place, so restore the board's settings after
// it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");

    function list(v) { return Array.isArray(v) ? v : []; }
    function group() { return document.querySelector('#pad-section-host .rumble-section [data-name="TabWheel"]'); }
    function card() { var g = group(); return g && g.querySelector(".centering-card"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function round(x, places) { var f = Math.pow(10, places); return Math.round(x * f) / f; }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        var seconds = typeof args.seconds === "number" && args.seconds > 0 ? args.seconds : 3;
        var wheelName = typeof args.name === "string" && args.name ? args.name : "PadForge Test Wheel";
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length === 0) {
            var wheels = list(M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === wheelName;
            });
            if (wheels.length !== 1) throw new Error(wheels.length + " connected rows carry the wheel's name, not 1");
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(wheels[0].InstanceGuid) });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
            out.notes.push("made a controller holding the test wheel");
        } else if (S.navItems().length === 1) {
            out.notes.push("took the controller a run before this one left");
        } else {
            throw new Error("the box lists " + S.navItems().length + " controllers");
        }
        var pi = S.navItems()[0].PadIndex;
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
        var mode = card().querySelector('select[data-ui="ComboBox"]');
        if (M.byId(pad.$id).CenteringMode !== 0) {
            await B.comboPick(mode, function (o) { return o.value === "0"; }, "Mode");
            await B.waitFor(function () { return M.byId(pad.$id).CenteringIsVehicle === false; }, 8000, "Spring mode");
            await B.sleep(1500);
            out.notes.push("set Spring mode first");
        }
        await B.comboPick(mode, function (o) { return o.value === "1"; }, "Mode");
        await B.waitFor(function () { return M.byId(pad.$id).CenteringIsVehicle === true; }, 8000, "Vehicle mode");
        var t0 = performance.now();
        var samples = [];
        while (performance.now() - t0 < seconds * 1000) {
            var p = M.byId(pad.$id);
            samples.push({ t: performance.now() - t0, shown: p.CenteringLiveShown === true, torque: Number(p.CenteringLiveTorque), angle: Number(p.CenteringLiveAngle) });
            await B.sleep(20);
        }
        var live = samples.filter(function (s) { return s.shown; });
        var firstShown = live.length ? live[0].t : -1;
        var moving = live.filter(function (s) { return isFinite(s.torque) && Math.abs(s.torque) > 0.0005; });
        var last = live.length ? live[live.length - 1] : null;
        var most = moving.reduce(function (m, s) { return Math.max(m, Math.abs(s.torque)); }, 0);
        var settled = -1;
        if (last && most > 0) {
            for (var i = 0; i < live.length; i++) {
                if (Math.abs(live[i].torque) >= 0.95 * Math.abs(last.torque) && Math.abs(last.torque) > 0.0005) { settled = live[i].t; break; }
            }
        }
        var torques = new Set(live.map(function (s) { return round(s.torque, 3); }));
        out.notes.push("read " + samples.length + " times over " + seconds + " s from the Vehicle readback; the live view showed from "
            + Math.round(firstShown) + " ms");
        out.notes.push("torque other than 0 in " + moving.length + " of " + live.length + " live readings; first at "
            + (moving.length ? Math.round(moving[0].t) : -1) + " ms, 95 percent of the last at " + Math.round(settled) + " ms");
        out.notes.push("last torque " + (last ? round(last.torque, 3) : "none") + " N.m at an angle of " + (last ? round(last.angle, 1) : "none")
            + " degrees; the largest " + round(most, 3) + "; " + torques.size + " distinct torques");
        var turns = [];
        for (var k = 1; k < samples.length; k++)
            if (samples[k].shown !== samples[k - 1].shown) turns.push((samples[k].shown ? "on" : "off") + " at " + Math.round(samples[k].t) + " ms");
        out.notes.push("the live view turned " + (turns.length ? turns.join(", ") : "neither on nor off after it first showed"));
        out.notes.push("status line shown " + (M.byId(pad.$id).CenteringHasStatus === true));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    }
    out.notes = out.notes.map(plain);
    return out;
})()
