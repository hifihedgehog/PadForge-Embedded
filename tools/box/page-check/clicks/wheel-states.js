// Reads which of the Wheel group's cards and rows show (pages/pad-rumble.js,
// PadPage.xaml 8122-8528) for the test wheel as it is started, and its live
// torque in Vehicle mode. Run it on the board with
// tools/linux-probe/uinput-wheel.c running: as a G29 by its
// IDs, or with generic as a wheel PadForge drives through SDL, with or
// without its spring or its constant force. What PadForge shows for each:
// - The group for a native or a generic wheel (PadPage.xaml.cs 1361), and
//   the Wheel card for a native wheel alone (1366).
// - Mode while the wheel can run Vehicle (8219-8220), its first choice
//   Spring, or Off on a wheel with no spring (CenteringModeSpringLabel,
//   PadViewModel.Centering.cs 144-146), and Auto Centering Strength in
//   Spring mode on a wheel with a spring (103, 8232-8233).
// - In Vehicle mode, Wheel Range where PadForge sets no range: a wheel it
//   does not drive, or one with Set Rotation Range off (337, 8297-8298),
//   the status line while something holds the force back (8310-8311), and
//   Friction under More on a wheel with a friction effect (414, 8446).
// A wheel with no wheel facts after 8 s is reported with its rumble and
// force feedback facts and whether the group shows. It makes a controller
// holding the wheel, or takes the one a run before it left. --set
// '{"seconds":S}' reads the live torque for S seconds, 3 by default, and
// '{"rangeOff":true}' turns Set Rotation Range off first. wants says which
// wheel the run is for, and the run fails on any other: "native" for the
// G29, "generic", "nospring", or "none" for a wheel with no constant force,
// which shows no Wheel group. Without wants it reports alone. It hands back
// booleans and numbers, and leaves the controller in place, so restore
// the board's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        off: "Off", // 78
        more: "More", // 79
        strength: "Auto Centering Strength", // 4121
        mode: "Mode", // 4212
        spring: "Spring", // 4214
        wheelRange: "Wheel Range", // 4229
        friction: "Friction", // 4253
        torqueUnset: "Wheel Torque is not set for this wheel, so its forces are held low. Enter it under More." // 4265
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function group() { return document.querySelector('#pad-section-host .rumble-section [data-name="TabWheel"]'); }
    function wheelCard() { var g = group(); return g && g.querySelector(".wheel-card"); }
    function card() { var g = group(); return g && g.querySelector(".centering-card"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function round(x, places) { var f = Math.pow(10, places); return Math.round(x * f) / f; }
    function note(s) { out.notes.push(plain(s)); }
    function rowBy(words) {
        var labels = card() ? card().querySelectorAll(".dz-label, .ends-label") : [];
        for (var i = 0; i < labels.length; i++) if (labels[i].textContent === words) return labels[i].closest(".setting-row");
        return null;
    }
    function rowShown(words) { return shown(rowBy(words)); }

    // What the page shows for the wheel wants names, against what was read.
    var WANTS = {
        native: { native: true, generic: false, group: true, first: "Spring", live: true },
        generic: { native: false, generic: true, group: true, first: "Spring", live: true },
        nospring: { native: false, generic: true, group: true, first: "Off", live: true },
        none: { native: false, generic: false, group: false }
    };
    function same(got) {
        if (args.wants === undefined) return;
        var want = WANTS[args.wants];
        if (!want) throw new Error("no such wheel to want: " + args.wants);
        Object.keys(want).forEach(function (k) {
            if (got[k] !== want[k]) throw new Error("for the wheel " + args.wants + ", " + k + " reads " + got[k] + " and not " + want[k]);
        });
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        var seconds = typeof args.seconds === "number" && args.seconds > 0 ? args.seconds : 3;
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
            note("made a controller holding the test wheel");
        } else if (S.navItems().length === 1) {
            note("took the controller a run before this one left");
        } else {
            throw new Error("the box lists " + S.navItems().length + " controllers");
        }
        var pi = S.navItems()[0].PadIndex;
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p;
        }, 15000, "the controller's device facts");
        function P() { return M.byId(pad.$id); }
        function isWheel() { var c = P().SelectedDeviceCaps; return c && (c.hasWheel === true || c.hasGenericWheel === true); }
        var end = performance.now() + 8000;
        while (!isWheel() && performance.now() < end) await B.sleep(100);
        if (!isWheel()) {
            var c0 = P().SelectedDeviceCaps;
            note("no wheel facts in 8 s: hasWheel " + (c0.hasWheel === true) + ", hasGenericWheel " + (c0.hasGenericWheel === true)
                + ", hasForceFeedback " + (c0.hasForceFeedback === true) + ", hasRumble " + (c0.hasRumble === true));
            location.hash = "#/pad/" + (pi + 1);
            await B.section(pi, "Rumble & Haptics");
            await B.sleep(1500);
            note("Wheel group shown " + shown(group()));
            same({ native: false, generic: false, group: shown(group()) });
            out.ok = true;
            out.notes = out.notes.map(plain);
            return out;
        }
        location.hash = "#/pad/" + (pi + 1);
        await B.section(pi, "Rumble & Haptics");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Centering card");
        var caps = P().SelectedDeviceCaps;
        note("hasWheel " + (caps.hasWheel === true) + ", hasGenericWheel " + (caps.hasGenericWheel === true)
            + "; group shown " + shown(group()) + ", Wheel card shown " + shown(wheelCard()) + ", Centering card shown " + shown(card()));
        note("CenteringVehicleAvailable " + String(P().CenteringVehicleAvailable) + ", CenteringSpringAvailable "
            + String(P().CenteringSpringAvailable) + ", CenteringListedTorque " + String(P().CenteringListedTorque)
            + ", CenteringFrictionShown " + String(P().CenteringFrictionShown));

        if (args.rangeOff === true) {
            M.set(pad, "WheelRotationRangeEnabled", false);
            await B.waitFor(function () { return P().WheelRotationRangeEnabled === false; }, 8000, "Set Rotation Range off");
            note("set WheelRotationRangeEnabled false");
        }

        // Spring mode, or Off.
        var modeRow = rowBy(W.mode);
        var picker = modeRow && modeRow.querySelector('select[data-ui="ComboBox"]');
        if (P().CenteringMode !== 0) {
            if (!shown(modeRow)) throw new Error("the wheel is in Vehicle mode and Mode does not show");
            await B.comboPick(picker, function (o) { return o.value === "0"; }, "Mode");
            await B.waitFor(function () { return P().CenteringIsVehicle === false; }, 8000, "the first mode");
        }
        await B.sleep(400);
        var first = picker && picker.options[0] ? picker.options[0].textContent : null;
        var firstRead = first === W.spring ? "Spring" : first === W.off ? "Off" : "something else", liveMoves = false;
        note("in the first mode: Mode shown " + shown(modeRow) + ", its first choice reads "
            + firstRead + ", Auto Centering Strength shown "
            + rowShown(W.strength) + " (CenteringStrengthShown " + (P().CenteringStrengthShown === true) + ")");

        if (!shown(modeRow)) {
            note("Vehicle mode cannot be chosen on this wheel");
        } else {
            await B.comboPick(picker, function (o) { return o.value === "1"; }, "Mode");
            await B.waitFor(function () { return P().CenteringIsVehicle === true; }, 8000, "Vehicle mode");
            var t0 = performance.now();
            var more = await B.waitFor(function () { return card().querySelector(".more-row"); }, 4000, "More");
            if (!more.classList.contains("expanded")) {
                B.click(more.querySelector(".fold-head"), "More's head");
                await B.waitFor(function () { return more.classList.contains("expanded"); }, 4000, "More to open");
            }
            await B.sleep(400);
            var status = card().querySelector(".centering-status");
            var statusText = status ? status.textContent : "";
            note("in Vehicle mode: Wheel Range shown " + rowShown(W.wheelRange) + " (CenteringWheelRangeShown "
                + (P().CenteringWheelRangeShown === true) + "), status line shown " + shown(status) + ", reading "
                + (statusText === W.torqueUnset ? "the unset torque line" : statusText ? "another line" : "nothing")
                + ", Friction shown " + rowShown(W.friction));
            var samples = [];
            while (performance.now() - t0 < seconds * 1000) {
                var p = P();
                samples.push({ t: performance.now() - t0, shown: p.CenteringLiveShown === true, torque: Number(p.CenteringLiveTorque), angle: Number(p.CenteringLiveAngle) });
                await B.sleep(20);
            }
            var live = samples.filter(function (s) { return s.shown; });
            var moving = live.filter(function (s) { return isFinite(s.torque) && Math.abs(s.torque) > 0.0005; });
            liveMoves = live.length > 0 && moving.length > 0;
            var last = live.length ? live[live.length - 1] : null;
            note("live view shown in " + live.length + " of " + samples.length + " readings over " + seconds + " s; torque other than 0 in "
                + moving.length + ", first at " + (moving.length ? Math.round(moving[0].t) : -1) + " ms; last torque "
                + (last ? round(last.torque, 3) : "none") + " N.m at " + (last ? round(last.angle, 1) : "none") + " degrees");
        }
        same({ native: shown(wheelCard()), generic: caps.hasGenericWheel === true, group: shown(group()), first: firstRead, live: liveMoves });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    }
    out.notes = out.notes.map(plain);
    return out;
})()
