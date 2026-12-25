// Checks the Lighting card's picture of the lit lightbar
// (pages/pad-lights.js lightbarPicture, PadForge's LightbarPreviewPanel and
// SyncLightbarPreview) on a box with one connected controller that has a
// lightbar, a DualSense's or, with "ds4": true in --set, a DualShock 4's.
// The run makes an Xbox controller holding that device, opens its Lights &
// Sound section and picks each mode. It reads the picture as the browser
// draws it: the strips' color, their fill, the group's opacity, and the
// loop with its period. A config that came from a PC with Screen Color
// keeps that mode, and the list and the picture show Off for it, which is
// how dark the lights are with no display to read. The controller is
// deleted at the end, whatever happened before. What the run saw goes in
// the notes.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], pad = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function cfg() { return pad.DeviceConfig; }
    function card() { return document.querySelector("#pad-section-host .lights-section .lighting-card"); }
    function lit() { return card() && card().querySelector(".lightbar-lit"); }
    function style() { return getComputedStyle(lit()); }
    function loop() { var a = lit().getAnimations(); return a.length ? a[0] : null; }
    function rgb(r, g, b) { return "rgb(" + r + ", " + g + ", " + b + ")"; }
    function bytes(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
    async function put(name, value) {
        if (cfg()[name] === value) return;
        M.set(cfg(), name, value);
        await B.waitFor(function () { return cfg()[name] === value; }, 6000, name + " " + value);
    }
    function still(what, color, opacity) {
        if (loop()) throw new Error(what + " runs a loop");
        if (style().color !== color) throw new Error(what + " lights the strips " + style().color + ", not " + color);
        if (Math.abs(+style().opacity - opacity) > 0.001) throw new Error(what + " has the opacity " + style().opacity + ", not " + opacity);
    }
    // The values the loop goes through over a period, read as it runs.
    async function seen(read, ms) {
        var got = [], until = performance.now() + ms;
        while (performance.now() < until) {
            got.push(read());
            await B.sleep(20);
        }
        return got;
    }
    function runs(what, period) {
        var a = loop();
        if (!a) throw new Error(what + " runs no loop");
        var t = a.effect.getTiming();
        if (t.duration !== period || t.iterations !== Infinity) throw new Error(what + " loops over " + t.duration + " ms, not " + period);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices); }, 20000, "the graph");
        var had = S.navItems().map(function (n) { return n.PadIndex; });
        var rows = await B.waitFor(function () {
            var on = list(M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && /dualsense|dualshock|ps[45]|wireless controller|padforge test/i.test(r.ProductName || "");
            });
            return on.length && on;
        }, 20000, "a connected controller with a lightbar");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(rows[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === had.length + 1; }, 10000, "the new controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (i) { return had.indexOf(i) < 0; });
        var pi = made[0];
        pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasLightbar === true && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the controller's device with a lightbar");
        if (pad.SelectedDeviceCaps.lightbarIsDs4 !== (args.ds4 === true)) throw new Error("the device's lightbar is the other family's");
        location.hash = "#/pad/" + (pi + 1);
        await B.section(pi, "Lights & Sound");
        await B.waitFor(function () { return lit() && lit().getBoundingClientRect().width > 0; }, 10000, "the picture");

        // -- The drawing --
        B.step("the drawing");
        var svg = card().querySelector(".lightbar-picture");
        await B.waitFor(function () { return svg.hasAttribute("viewBox"); }, 8000, "the drawing's layout");
        var files = Array.prototype.map.call(svg.querySelectorAll("image"), function (i) { return i.getAttribute("href"); });
        for (var i = 0; i < files.length; i++) {
            var got = await fetch(files[i]);
            if (got.status !== 200) throw new Error(files[i] + " answers " + got.status);
        }
        var strips = lit().querySelectorAll("rect").length;
        if (strips !== (args.ds4 ? 2 : 1)) throw new Error("the picture has " + strips + " strips");
        // The strips' masks, the body, two triggers and two stick caps.
        if (files.length !== strips + 5) throw new Error("the picture has " + files.length + " parts");
        if (svg.getAttribute("viewBox") !== (args.ds4 ? "0 0 1466 783" : "0 0 1467 816")) throw new Error("the drawing is " + svg.getAttribute("viewBox"));
        var box = svg.getBoundingClientRect(), well = svg.parentNode.getBoundingClientRect();
        if (Math.abs(box.width - 240) > 1) throw new Error("the picture is " + box.width + " wide");
        if (Math.abs((box.left + box.right) - (well.left + well.right)) > 2) throw new Error("the picture is not in the middle of its well");
        out.notes.push("the drawing " + svg.getAttribute("viewBox") + " with " + files.length + " parts and " + strips + " strips, " + Math.round(box.width) + " by " + Math.round(box.height)
            + ", " + (well.top < card().querySelector(".part-body-settings").getBoundingClientRect().bottom ? "beside" : "under") + " the settings");

        // -- The modes that hold still --
        await put("LightbarRed", 200); await put("LightbarGreen", 40); await put("LightbarBlue", 90);
        B.step("Player Number");
        await put("LightbarMode", "PlayerNumber");
        var want = pad.LightbarPlayerColor;
        if (!/^[0-9A-F]{6}$/.test(want)) throw new Error("the box sends the player's color as " + want);
        still("Player Number", rgb(parseInt(want.slice(0, 2), 16), parseInt(want.slice(2, 4), 16), parseInt(want.slice(4), 16)), 1);
        out.notes.push("Player Number is " + want + " on controller " + (pi + 1));
        B.step("Off, Static and Battery");
        await put("LightbarMode", "Off");
        still("Off", rgb(42, 46, 51), 0.25);
        await put("LightbarMode", "Static");
        still("Static", rgb(200, 40, 90), 1);
        await put("LightbarGreen", 140);
        still("Static with another green", rgb(200, 140, 90), 1);
        function picked() { return card().querySelector('.ui-combo[aria-label="Mode"]').textContent; }
        if (picked() !== "Static Color") throw new Error("the list shows " + JSON.stringify(picked()) + " for Static");
        await put("LightbarMode", "ScreenColor");
        still("Screen Color", rgb(42, 46, 51), 0.25);
        if (picked() !== "Off" || cfg().LightbarMode !== "ScreenColor") throw new Error("the list shows " + JSON.stringify(picked()) + " for " + cfg().LightbarMode);
        out.notes.push("Screen Color, the PC's own, shows as Off and stays in the config");
        await put("LightbarMode", "Battery");
        var d = pad.SelectedMappedDevice, text = d && d.BatteryText || "", m = /^\s*(\d+)\s*%/.exec(text), t = m ? Math.min(100, +m[1]) / 100 : 1, c = cfg();
        function mix(ch) { return Math.round(c["LightbarBatteryLow" + ch] + (c["LightbarBatteryHigh" + ch] - c["LightbarBatteryLow" + ch]) * t); }
        still("Battery", rgb(mix("R"), mix("G"), mix("B")), 1);
        out.notes.push("Battery is " + style().color + " at " + (m ? m[1] + " %" : "no known charge"));
        B.step("the audio modes");
        for (var name of ["AudioPulse", "AudioPulseRandom", "AudioThresholds", "AudioGradient", "AudioCrossFade"]) {
            await put("LightbarMode", name);
            still(name, rgb(200, 140, 90), 1);
            var ends = Array.prototype.map.call(svg.querySelectorAll("stop"), function (s) { return s.getAttribute("stop-color"); }).join(" ");
            if (!/^url\(/.test(style().fill) || ends !== "rgb(88, 182, 228) rgb(200, 140, 90)") throw new Error(name + " fills the strips with " + style().fill + ", " + ends);
        }

        // -- The modes that loop --
        await put("LightbarPeriodMs", 1000);
        B.step("Breathing");
        await put("LightbarMode", "Breathing");
        runs("Breathing", 1000);
        var o = await seen(function () { return +style().opacity; }, 1300), low = Math.min.apply(null, o), high = Math.max.apply(null, o);
        if (low < 0.149 || low > 0.3 || high < 0.9 || high > 1) throw new Error("Breathing goes from " + low + " to " + high);
        out.notes.push("Breathing went from " + low.toFixed(2) + " to " + high.toFixed(2) + " in a second");
        await put("LightbarPeriodMs", 2000);
        runs("Breathing at 2000", 2000);
        await put("LightbarPeriodMs", 1000);
        B.step("Strobe");
        await put("LightbarMode", "Strobe");
        runs("Strobe", 1000);
        o = await seen(function () { return +style().opacity; }, 1300);
        if (o.some(function (v) { return v !== 0 && v !== 1; }) || o.indexOf(0) < 0 || o.indexOf(1) < 0) throw new Error("Strobe shows " + Array.from(new Set(o)).join(", "));
        B.step("the hue wheel");
        for (var hue of ["ColorCycle", "AudioPulseRainbow", "Rainbow"]) {
            if (hue === "Rainbow") await put("LightbarRainbowBrightness", 50);
            await put("LightbarMode", hue);
            runs(hue, 1000);
            var top = hue === "Rainbow" ? 128 : 255, cs = (await seen(function () { return bytes(style().color); }, 1300));
            var peak = Math.max.apply(null, cs.map(function (x) { return Math.max.apply(null, x); }));
            var leads = new Set(cs.map(function (x) { return x.indexOf(Math.max.apply(null, x)); }));
            if (Math.abs(peak - top) > 2 || leads.size !== 3) throw new Error(hue + " peaks at " + peak + " and leads with " + leads.size + " channels");
        }
        out.notes.push("the hue wheel went round in Color Cycle, Audio Pulse Rainbow and, at half brightness, Rainbow");

        await put("LightbarMode", args.end || "Static");
        out.ok = true;
        await B.sleep(args.look || 0);
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (!args.keep) for (var k = 0; k < made.length; k++) {
                var gone = made[k];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: gone });
                await B.waitFor(function () { return !S.navItemOf(gone); }, 10000, "slot " + (gone + 1) + "'s delete");
            }
            if (!args.keep) location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
