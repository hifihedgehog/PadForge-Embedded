// Reads the Gyro card's live picture (pages/pad-motion.js, gyroLive, from
// PadPage.xaml 8899-8952 and Controls/LiveViews.cs) on a box while a pad
// changes between two poses, five seconds each:
// - A, its right side 30 degrees down and its nose 20 up, turning at 30
//   degrees a second in pitch, -60 in yaw and 90 in roll,
// - B, level and still.
// The pad and its controller come from outside, a stand-in DualSense on
// the board. The run takes the first controller it finds, makes nothing
// and puts the tab back. What it checks in each pose:
// - The horizon turns against the roll and drops by the pitch, 60 degrees
//   to the dial's edge (LiveViews.cs 85-94 and 118-131).
// - Each rate's number, and its bar's side and length, the square root of
//   the rate over 720 of half the bar (LiveViews.cs 178-180 and 217-221).
// - The accelerometer's line in g.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, pad = null, tabWas = null;
    var GYRO = 8;   // TabGyro, PadPage.xaml.cs 1497-1515
    var A = { name: "the leaning pose", roll: 30, pitch: 20, rates: [30, -60, 90], g: [-0.47, 0.81, -0.34] };
    var LEVEL = { name: "the level pose", roll: 0, pitch: 0, rates: [0, 0, 0], g: [0, 1, 0] };

    function all(scope, sel) { return Array.prototype.slice.call(scope.querySelectorAll(sel)); }
    function shown(el) { return !!el && el.getClientRects().length > 0; }
    function number(s) { return parseFloat(String(s).split(String.fromCharCode(0x2212)).join("-").replace(/[^0-9.+-]/g, "")); }
    function near(a, b, tol) { return Math.abs(a - b) <= tol; }
    function well() { return all(document, ".gyro-live").filter(shown)[0]; }
    function seen() {
        var w = well(), dial = w && w.querySelector(".gyro-horizon");
        if (!dial) return null;
        var turned = dial.querySelector(".gh-horizon").parentNode.getAttribute("transform") || "";
        var line = dial.querySelector(".gh-horizon"), face = dial.querySelector(".gh-face");
        return {
            roll: -parseFloat((/rotate\(([-0-9.e]+)/.exec(turned) || [0, "NaN"])[1]),
            pitch: (parseFloat(line.getAttribute("y1")) - parseFloat(face.getAttribute("cy"))) / parseFloat(face.getAttribute("r")) * 60,
            rates: all(w, ".rate-number").map(function (n) { return number(n.textContent); }),
            bars: all(w, ".center-bar").map(function (b) {
                var fill = b.querySelector(".cb-fill"), half = b.getBoundingClientRect().width / 2;
                var long = parseFloat(fill.getAttribute("width")) || 0, at = parseFloat(fill.getAttribute("x"));
                return long ? (at < half - 0.5 ? -1 : 1) * long / half : 0;
            }),
            g: ((w.querySelector(".live-accel") || {}).textContent || "").split(/\s[XYZ]\s/).slice(1).map(number)
        };
    }
    function reach(v) { return (v > 0 ? 1 : v < 0 ? -1 : 0) * Math.sqrt(Math.abs(v) / 720); }
    function holds(pose, v) {
        return !!v && near(v.roll, pose.roll, 1) && near(v.pitch, pose.pitch, 1) && v.rates.length === 3 && v.bars.length === 3 && v.g.length === 3
            && pose.rates.every(function (r, i) { return near(v.rates[i], r, 0.6) && near(v.bars[i], reach(r), 0.03); })
            && pose.g.every(function (r, i) { return near(v.g[i], r, 0.02); });
    }
    function said(v) {
        return v ? "roll " + v.roll.toFixed(1) + ", pitch " + v.pitch.toFixed(1) + ", rates " + v.rates.join(" ") + ", bars "
            + v.bars.map(function (b) { return b.toFixed(3); }).join(" ") + ", g " + v.g.join(" ") : "nothing";
    }

    try {
        B.deadline(args.limitMs || 90000);
        var nav = await B.waitFor(function () { return S.navItems().filter(function (n) { return typeof n.PadIndex === "number"; })[0]; }, 30000, "a controller in the sidebar");
        pad = await B.waitFor(function () { return S.padOf(nav.PadIndex); }, 10000, "its controller");
        location.hash = "#/pad/" + (nav.PadIndex + 1);
        await B.waitFor(function () { return typeof pad.SelectedConfigTab === "number"; }, 10000, "the controller's tab");
        tabWas = pad.SelectedConfigTab;
        M.set(pad, "SelectedConfigTab", GYRO);
        await B.waitFor(well, 15000, "the Gyro card's live picture");
        for (var i = 0; i < 2; i++) {
            for (var p of [A, LEVEL]) {
                B.step(p.name);
                var last = null;
                try {
                    await B.waitFor(function () { last = seen(); return holds(p, last); }, 16000, p.name);
                } catch (e) { throw new Error(p.name + " is not drawn, the picture has " + said(last)); }
                if (!i) out.notes.push(p.name + ": " + said(last));
            }
        }
        out.records.push({ line: 8895, check: "the Gyro card's horizon, rate bars, rates and accelerometer line follow a pad between two poses" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try { if (pad && tabWas !== null) M.set(pad, "SelectedConfigTab", tabWas); } catch (e) { /* the controller has gone */ }
        location.hash = startHash;
    }
    if (!out.ok) out.records = [];
    return out;
})()
