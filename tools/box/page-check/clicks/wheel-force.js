// Enters a value in one of the Centering card's boxes for a wheel PadForge
// drives through SDL, and leaves the wheel's answer to the test wheel's
// closing line (tools/linux-probe/uinput-wheel.c, run with
// generic and hold N). --set '{"spring":P}' sets Spring mode and types P in
// Auto Centering Strength's box (PadPage.xaml 8231-8240): PadForge then
// holds a spring whose coefficients on the wheel's first axis are P x 32767
// / 100 (ForceFeedbackState.cs 957-958 and 1082-1083 at bb59658c8).
// --set '{"torque":T}' sets Vehicle mode and types T in Wheel Torque's box
// under More, then reads the live torque for "seconds" (4 by default): the
// constant force's level is the force over the wheel's torque, times 32767
// (WheelCentering.cs 463-468). It makes a controller holding the wheel, or
// takes the one a run before it left, hands back numbers only, and leaves
// the controller and its settings in place, so restore the board's settings
// after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    // PadForge's words (Strings.resx at bb59658c8).
    var W = {
        more: "More", // 79
        strength: "Auto Centering Strength", // 4121
        wheelTorque: "Wheel Torque" // 4263
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function group() { return document.querySelector('#pad-section-host .rumble-section [data-name="TabWheel"]'); }
    function card() { var g = group(); return g && g.querySelector(".centering-card"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function round(x, places) { var f = Math.pow(10, places); return Math.round(x * f) / f; }
    function one(scope, sel, what) {
        var el = scope && scope.querySelector(sel);
        if (!el) throw new Error("no " + what);
        return el;
    }
    function rowBy(scope, words) {
        var labels = scope ? scope.querySelectorAll(".dz-label, .ends-label") : [];
        for (var i = 0; i < labels.length; i++) if (labels[i].textContent === words) return labels[i].closest(".setting-row");
        throw new Error("no row " + words);
    }
    function boxIn(row, what) { return one(row, "input.field-value-edit", what + "'s box"); }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        var spring = typeof args.spring === "number" ? args.spring : null;
        var torque = typeof args.torque === "number" ? args.torque : null;
        if ((spring === null) === (torque === null)) throw new Error("give spring or torque, not both or neither");
        var seconds = typeof args.seconds === "number" && args.seconds > 0 ? args.seconds : 4;
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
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
        var pi = S.navItems()[0].PadIndex;
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            var caps = p && p.SelectedDeviceCaps;
            return caps && caps.hasGenericWheel === true && p;
        }, 15000, "the controller's generic wheel");
        location.hash = "#/pad/" + (pi + 1);
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button");
            return b.length > 4 && b;
        }, 10000, "the section strip");
        B.click(strip[2], "Rumble & Haptics");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Centering card");
        var mode = card().querySelector('select[data-ui="ComboBox"]');
        var want = spring !== null ? "0" : "1";
        if (String(M.byId(pad.$id).CenteringMode) !== want) {
            await B.comboPick(mode, function (o) { return o.value === want; }, "Mode");
            await B.waitFor(function () { return M.byId(pad.$id).CenteringIsVehicle === (want === "1"); }, 8000, "the mode");
        }
        out.notes.push("in " + (want === "1" ? "Vehicle" : "Spring") + " mode");

        if (spring !== null) {
            var sb = boxIn(rowBy(card(), W.strength), W.strength);
            await B.typeThenLeave(sb, String(spring), "the strength's box");
            await B.waitFor(function () { return M.byId(pad.$id).WheelAutoCenter === spring; }, 8000, "the strength " + spring);
            await B.sleep(seconds * 1000);
            out.notes.push("WheelAutoCenter " + M.byId(pad.$id).WheelAutoCenter + "; PadForge's spring for it is "
                + Math.floor(spring * 32767 / 100));
        } else {
            var more = await B.waitFor(function () { return card().querySelector(".more-row"); }, 4000, "More");
            if (!more.classList.contains("expanded")) {
                B.click(more.querySelector(".fold-head"), "More's head");
                await B.waitFor(function () { return more.classList.contains("expanded"); }, 4000, "More to open");
            }
            var before = M.byId(pad.$id);
            out.notes.push("before: CenteringWheelTorqueNm " + before.CenteringWheelTorqueNm + ", CenteringTorqueUnset "
                + (before.CenteringTorqueUnset === true));
            var tb = boxIn(rowBy(more, W.wheelTorque), W.wheelTorque);
            await B.typeThenLeave(tb, String(torque), "Wheel Torque's box");
            await B.waitFor(function () { return Math.abs(Number(M.byId(pad.$id).CenteringWheelTorqueNm) - torque) < 1e-6; },
                8000, "Wheel Torque " + torque);
            var t0 = performance.now(), samples = [];
            while (performance.now() - t0 < seconds * 1000) {
                var p = M.byId(pad.$id);
                samples.push({ t: performance.now() - t0, shown: p.CenteringLiveShown === true, torque: Number(p.CenteringLiveTorque),
                    angle: Number(p.CenteringLiveAngle) });
                await B.sleep(20);
            }
            var live = samples.filter(function (s) { return s.shown; });
            var last = live.length ? live[live.length - 1] : null;
            var after = M.byId(pad.$id);
            out.notes.push("after: CenteringWheelTorqueNm " + after.CenteringWheelTorqueNm + ", CenteringTorqueUnset "
                + (after.CenteringTorqueUnset === true) + ", status line shown " + (after.CenteringHasStatus === true));
            out.notes.push("live view shown in " + live.length + " of " + samples.length + " readings; last torque "
                + (last ? round(last.torque, 3) : "none") + " N.m at " + (last ? round(last.angle, 1) : "none") + " degrees; "
                + "that over " + torque + " N.m times 32767 is " + (last ? Math.round(last.torque / torque * 32767) : "none"));
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    }
    out.notes = out.notes.map(plain);
    return out;
})()
