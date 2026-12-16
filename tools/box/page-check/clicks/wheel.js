// Clicks the Rumble & Haptics section's Wheel group (pages/pad-rumble.js,
// PadPage.xaml 8122-8528) on a box with the test wheel running:
// tools/linux-probe/uinput-wheel.c, started with sweep. Its IDs
// are those of HIDMaestro's G29 profile, so PadForge takes it as a native
// wheel (WheelCenteringFacts.Of) and shows both cards. It reports a G29's
// force feedback, without which PadForge never steps the wheel's centering
// and the live view stays off (the fixture's own notes). Its X axis turns
// back and forth, so the wheel's angle moves. The run makes an Xbox
// controller holding the wheel, opens its Rumble & Haptics section and
// reads each write back on a fresh connection. What it checks:
// - The Wheel card. Set Rotation Range's switch writes false and rests the
//   Rotation Range row, and its reset writes true (SettingResetCommands.cs
//   757-760). Rotation Range's slider takes its ends from WheelRangeMinimum
//   and WheelRangeMaximum, its slider and its box write, a typed value under
//   the least is held to the least (PadViewModel.cs 4833-4837), and its
//   reset writes 900 (4896-4897). RPM Shift LEDs writes true and its reset
//   false (4904-4905). Reset All puts all three back (4908-4914).
// - The Centering card in Spring mode. Mode's first item reads
//   CenteringModeSpringLabel, and Auto Centering Strength's slider and box
//   write and its reset writes 0 (4900-4901).
// - Vehicle mode. The Vehicle rows show and the strength row hides. The
//   chart draws the box's samples as SteeringCharts.cs 182-308 draws them:
//   the field, 361 points on the reference line and on each edge of the
//   band, the first and the middle point where PadForge's X and Y put them,
//   the angle's and the torque's numbers at PadForge's steps, the wheel's
//   limit dashed with its words, and the chart's name. The legends and the
//   measures read the box's texts, and Peak Torque takes its over-limit
//   color and tooltip while the box says the car asks more than the wheel
//   has.
// - The live view (PadPage.xaml.cs 2713-2767, run on the box by
//   model/CenteringLive.cs). With the section shown the live
//   angle moves and the readouts and the mark show. With another section
//   shown CenteringLiveShown goes false and the angle stops. Back on the
//   section it moves again. With the box's window on Home the angle stops,
//   and back on the pad it moves again.
// - Vehicle, Speed and Steering Weight write, and their resets put back the
//   first car, From the Game and 100 (PadViewModel.Centering.cs 681-683).
//   The Wheel Range row stays hidden, since PadForge sets this wheel's
//   range (CenteringWheelRangeShown).
// - More's hint is CenteringMoreHint. On-Center Feel, Power Assist,
//   Damping, Friction, Grip, Fixed Speed and Wheel Torque write, and their
//   resets put back 100, 100, 100, 0.30, From the Game, the default speed
//   and the wheel's listed torque (684-702). Friction's box shows two
//   places, Fixed Speed's slider ends at CenteringFixedSpeedMost in the unit
//   shown beside it, and Wheel Torque moves the chart's limit.
// - The card's Reset All, from changed values, goes back to Spring mode with
//   the defaults (713-728).
// The Release Test is clicks/release-test.js's. The controller is deleted
// at the end, whatever happened before. Run it on the board with the settings
// copied first and put back after, and the test wheel running with sweep.
// The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, moreWasOpen = null, padHash = null;
    var MINUS = String.fromCharCode(0x2212), DEG = String.fromCharCode(0xb0), DOT = String.fromCharCode(0xb7);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        wheel: "Wheel", // 4203
        centering: "Centering", // 4209
        setRange: "Set Rotation Range", // 4119
        range: "Rotation Range", // 4118
        rpm: "RPM Shift LEDs", // 4122
        mode: "Mode", // 4212
        vehicleMode: "Vehicle", // 4215
        strength: "Auto Centering Strength", // 4121
        vehicle: "Vehicle", // 4216
        speed: "Speed", // 4223
        weight: "Steering Weight", // 4227
        wheelRange: "Wheel Range", // 4229
        more: "More", // 79
        onCenter: "On-Center Feel", // 4236
        assist: "Power Assist", // 4249
        damping: "Damping", // 4251
        friction: "Friction", // 4253
        grip: "Grip", // 4255
        fixedSpeed: "Fixed Speed", // 4261
        wheelTorque: "Wheel Torque", // 4263
        peakTip: "The most torque the car asks of the wheel, beside the most the wheel gives.", // 4243
        peakOver: "This car asks more torque than the wheel has, so the top of the curve is cut off.", // 4245
        limit: "Wheel limit {0} N" + DOT + "m" // 4234
    };
    // The chart's sizes (SteeringCharts.cs 16-22, 163 and 167, PadPage.xaml
    // 8348).
    var HEIGHT = 132, FOOT = 18, SIDE = 30, SAMPLES = 180;

    function list(v) { return Array.isArray(v) ? v : []; }
    // The records and notes go to a file and a Windows console, so
    // their words are plain ASCII: a hyphen for the minus sign, a period for
    // the middle dot, and no degree sign.
    function plain(s) { return String(s).replace(/\u2212/g, "-").replace(/\u00b7/g, ".").replace(/\u00b0/g, ""); }
    function rec(line, check) { out.records.push({ line: line, check: plain(check) }); }
    function note(s) { out.notes.push(plain(s)); }
    function P() { return M.byId(padId); }
    function rumble() { return document.querySelector("#pad-section-host .rumble-section"); }
    function group() { var r = rumble(); return r && r.querySelector('[data-name="TabWheel"]'); }
    function wheelCard() { var g = group(); return g && g.querySelector(".wheel-card"); }
    function card() { var g = group(); return g && g.querySelector(".centering-card"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function near(a, b) { return typeof a === "number" && Math.abs(a - b) < 1e-6; }
    function same(o, props, want) {
        return !!o && props.every(function (p, i) { return typeof want[i] === "number" ? near(o[p], want[i]) : o[p] === want[i]; });
    }

    // The pad's members hold want on the page's model, then on a fresh
    // connection.
    async function holds(props, want, what) {
        try {
            await B.waitFor(function () { return same(P(), props, want); }, 8000, what);
        } catch (e) {
            var c = P();
            throw new Error(String(e && e.message || e) + ": the page's model reads " + props.map(function (p) { return c && c[p]; }).join(","));
        }
        var f = await B.fresh(), o = f.obj(padId);
        if (!same(o, props, want))
            throw new Error(what + ": a fresh connection reads " + props.map(function (p) { return o && o[p]; }).join(","));
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // A row of a card by its label's words.
    function rowBy(scope, words) {
        var labels = scope ? scope.querySelectorAll(".dz-label, .ends-label") : [];
        for (var i = 0; i < labels.length; i++) if (labels[i].textContent === words) return labels[i].closest(".setting-row");
        throw new Error("no row " + words);
    }
    function sliderIn(row, what) { return one(row, "input.ui-slider", what + "'s slider"); }
    function boxIn(row, what) { return one(row, "input.field-value-edit", what + "'s box"); }
    function pickerIn(row, what) { return one(row, 'select[data-ui="ComboBox"]', what + "'s picker"); }
    function resetIn(row, what) {
        return one(row, 'button[data-ui="ResetButton"], button[data-ui="SettingResetButton"]', what + "'s reset");
    }
    function switchIn(row, what) { return one(row, "label.switch-check-box", what + "'s switch"); }
    async function pickValue(select, value, what) {
        await B.comboPick(select, function (o) { return o.value === String(value); }, what);
    }
    async function boxReads(input, text, what) {
        await B.waitFor(function () { return input.value === text; }, 4000, what + " to read " + text);
    }

    // How often the live angle changed on the page's connection in ms.
    async function angleChanges(ms) {
        var heard = B.tap(padId, ["CenteringAngleText"]);
        try { await B.sleep(ms); } finally { heard.stop(); }
        return heard.got.length;
    }

    // The chart's scale, from SteeringCharts.cs: NiceStep (82-89), Reach
    // (174-180), AngleStep (316-322) and Number (92-93).
    function niceStep(most) {
        if (!(most > 0)) return 1;
        var power = Math.pow(10, Math.floor(Math.log10(most / 2)));
        var times = [1, 2, 5, 10];
        for (var i = 0; i < times.length; i++) if (most / (times[i] * power) <= 4) return times[i] * power;
        return 10 * power;
    }
    function reachOf(l) {
        var top = Math.min(l.PeakTorque + l.Friction, l.WheelTorque);
        var limit = l.WheelTorque <= 2 * top;
        var reach = (limit ? Math.max(top, l.WheelTorque) : top) * 1.1;
        return { reach: reach > 0.01 ? reach : 1, limit: limit };
    }
    function angleStep(span) {
        var steps = [30, 20, 15, 10, 5, 2, 1];
        for (var i = 0; i < steps.length; i++) if (steps[i] <= span / 3 + 0.01) return steps[i];
        return 1;
    }
    function number(v, digits) { return (v < 0 ? MINUS : "") + Math.abs(v).toFixed(digits); }
    function points(d) {
        return (d.match(/[ML]-?[\d.]+,-?[\d.]+/g) || []).map(function (t) {
            var xy = t.slice(1).split(",");
            return [+xy[0], +xy[1]];
        });
    }
    function textsOf(chart, sel) {
        return Array.prototype.map.call(chart.querySelectorAll(sel), function (t) { return t.textContent; });
    }

    // The chart against the box's samples: what it draws and where.
    function chartHolds(what) {
        var p = P(), l = p.CenteringChartLines, chart = one(card(), "svg.steering-chart", "the chart");
        if (!l || typeof l !== "object") throw new Error(what + ": the box sent no chart lines");
        var w = chart.getBoundingClientRect().width, pw = Math.max(1, w - SIDE - 1), ph = Math.max(1, HEIGHT - FOOT);
        var span = l.SpanDegrees, sc = reachOf(l), reach = sc.reach;
        function X(deg) { return SIDE + (deg + span) / (2 * span) * pw; }
        function Y(t) { return (0.5 - t / (2 * reach)) * ph; }
        function held(t) { return Math.max(-l.WheelTorque, Math.min(l.WheelTorque, t)); }
        if (chart.getAttribute("aria-label") !== p.CenteringChartName) throw new Error(what + ": the chart's name is not CenteringChartName");
        var field = one(chart, "rect.sc-field", "the plot's field");
        if (+field.getAttribute("x") !== SIDE || +field.getAttribute("y") !== 0.5 || Math.abs(+field.getAttribute("width") - pw) > 1e-6
            || +field.getAttribute("height") !== ph - 1) throw new Error(what + ": the field is not the plot's");
        var ref = points(one(chart, "path.sc-reference", "the reference line").getAttribute("d"));
        var band = points(one(chart, "path.sc-band", "the band").getAttribute("d"));
        if (list(l.Reference).length !== 2 * SAMPLES + 1 || list(l.Curve).length !== 2 * SAMPLES + 1)
            throw new Error(what + ": the box sent " + list(l.Reference).length + " and " + list(l.Curve).length + " samples");
        if (ref.length !== 2 * SAMPLES + 1 || band.length !== 2 * (2 * SAMPLES + 1))
            throw new Error(what + ": the chart draws " + ref.length + " and " + band.length + " points");
        [[0, ref[0], l.Reference[0]], [SAMPLES, ref[SAMPLES], l.Reference[SAMPLES]]].forEach(function (c) {
            var deg = -span + span * c[0] / SAMPLES, want = [X(deg), Y(held(c[2]))];
            if (Math.abs(c[1][0] - want[0]) > 0.006 || Math.abs(c[1][1] - want[1]) > 0.006)
                throw new Error(what + ": reference point " + c[0] + " is at " + c[1].join(",") + ", not " + want.map(function (v) { return v.toFixed(2); }).join(","));
        });
        var top0 = [X(-span), Y(held(l.Curve[0] + l.Friction))], low0 = [X(-span), Y(held(l.Curve[0] - l.Friction))];
        var last = band[band.length - 1];
        if (Math.abs(band[0][1] - top0[1]) > 0.006 || Math.abs(last[1] - low0[1]) > 0.006 || Math.abs(last[0] - low0[0]) > 0.006)
            throw new Error(what + ": the band's ends are not the curve with the friction added and taken off");
        var aStep = angleStep(span), feet = [];
        for (var d = -Math.floor(span / aStep) * aStep; d <= span + 0.01; d += aStep) {
            if (Math.abs(d) < aStep / 2) d = 0;
            feet.push(number(d, 0) + DEG);
        }
        var tStep = niceStep(reach), digits = tStep < 1 ? (tStep < 0.1 ? 2 : 1) : 0, sides = [];
        for (var t = -Math.floor(reach / tStep) * tStep; t <= reach; t += tStep) {
            if (Math.abs(t) < tStep / 2) t = 0;
            sides.push(number(t, digits));
        }
        var gotFeet = textsOf(chart, ".sc-label.foot:not(.limit)"), gotSides = textsOf(chart, ".sc-label.side");
        if (gotFeet.join("|") !== feet.join("|")) throw new Error(what + ": the angle's numbers are " + gotFeet.join("|") + ", not " + feet.join("|"));
        if (gotSides.join("|") !== sides.join("|")) throw new Error(what + ": the torque's numbers are " + gotSides.join("|") + ", not " + sides.join("|"));
        var dashes = chart.querySelectorAll("line.sc-limit"), words = textsOf(chart, ".sc-label.limit");
        var limitWords = W.limit.replace("{0}", l.WheelTorque.toFixed(1));
        if (sc.limit) {
            if (dashes.length !== 2 || words.length !== 1 || words[0] !== limitWords)
                throw new Error(what + ": the limit draws " + dashes.length + " dashes and " + JSON.stringify(words) + ", not 2 and " + JSON.stringify(limitWords));
            // Each dash on the whole pixel nearest the limit, plus a half
            // (Crisp, 75).
            [-1, 1].forEach(function (side, i) {
                var y = +dashes[i].getAttribute("y1"), at = Y(side * l.WheelTorque);
                if (Math.abs(y - 0.5 - at) > 0.5 + 1e-6 || Math.abs(y - 0.5 - Math.round(y - 0.5)) > 1e-6)
                    throw new Error(what + ": a dash lies at " + y + ", not on the pixel of the limit at " + at.toFixed(2));
            });
        } else if (dashes.length || words.length) {
            throw new Error(what + ": the limit is drawn where it is off the plot");
        }
        return { feet: feet, sides: sides, limit: sc.limit ? limitWords : "none", lines: l };
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 420000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var wheels = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === "PadForge Test Wheel";
        });
        if (wheels.length !== 1) throw new Error(wheels.length + " connected rows carry the test wheel's name, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(wheels[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasWheel === true && p;
        }, 15000, "the controller's wheel");
        padId = pad.$id;
        note("made slot " + pi + ", whose device is a native wheel: hasWheel " + pad.SelectedDeviceCaps.hasWheel
            + ", hasGenericWheel " + pad.SelectedDeviceCaps.hasGenericWheel);
        await B.focusPage(true);
        focused = true;
        padHash = "#/pad/" + (pi + 1);
        location.hash = padHash;
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button");
            return b.length > 4 && b;
        }, 10000, "the section strip");
        B.click(strip[2], "Rumble & Haptics");
        await B.waitFor(function () { return shown(wheelCard()) && shown(card()); }, 10000, "the Wheel group's two cards");
        var start = {};
        ["WheelRotationRangeEnabled", "WheelRotationRange", "WheelRangeMinimum", "WheelRangeMaximum", "WheelRpmLeds", "WheelAutoCenter",
            "CenteringMode", "CenteringVehicle", "CenteringSpeedSource", "CenteringWeight", "CenteringOnCenter", "CenteringAssist",
            "CenteringDamping", "CenteringFrictionNm", "CenteringGrip", "CenteringFixedSpeedShown", "CenteringWheelTorqueNm",
            "CenteringFixedSpeedMost", "CenteringSpeedUnit"].forEach(function (k) { start[k] = P()[k]; });
        note("start: " + Object.keys(start).map(function (k) { return k + " " + start[k]; }).join(", "));
        await holds(["WheelRotationRangeEnabled", "WheelRotationRange", "WheelRpmLeds", "WheelAutoCenter", "CenteringMode"],
            [true, 900, false, 0, 0], "the Wheel group's defaults");
        if (one(wheelCard(), ".hero-card-title", "the Wheel card's title").textContent !== W.wheel
            || one(card(), ".hero-card-title", "the Centering card's title").textContent !== W.centering)
            throw new Error("the cards' titles are not Wheel and Centering");

        // -- The Wheel card --
        B.step("Set Rotation Range");
        var wc = wheelCard(), setRow = rowBy(wc, W.setRange), rangeRow = rowBy(wc, W.range), rpmRow = rowBy(wc, W.rpm);
        var rs = sliderIn(rangeRow, W.range), rb = boxIn(rangeRow, W.range), rr = resetIn(rangeRow, W.range);
        await realClick(switchIn(setRow, W.setRange), "Set Rotation Range's switch");
        await holds(["WheelRotationRangeEnabled"], [false], "Set Rotation Range off from its switch");
        await B.waitFor(function () { return rs.disabled && rb.disabled && rr.disabled; }, 3000, "the Rotation Range row to rest");
        B.click(resetIn(setRow, W.setRange), "Set Rotation Range's reset");
        await holds(["WheelRotationRangeEnabled"], [true], "Set Rotation Range's reset");
        await B.waitFor(function () { return !rs.disabled && !rb.disabled && !rr.disabled; }, 3000, "the Rotation Range row enabled again");
        rec(8159, "Set Rotation Range's switch writes false and rests the Rotation Range row's slider, box and reset, and its reset "
            + "writes true and enables them. Read on a fresh connection");

        B.step("Rotation Range");
        if (rs.min !== String(start.WheelRangeMinimum) || rs.max !== String(start.WheelRangeMaximum))
            throw new Error("Rotation Range's slider runs " + rs.min + " to " + rs.max + ", not the box's " + start.WheelRangeMinimum + " to " + start.WheelRangeMaximum);
        await B.slide(rs, 540, "Rotation Range's slider");
        await holds(["WheelRotationRange"], [540], "Rotation Range 540 from its slider");
        await B.typeThenLeave(rb, "720", "Rotation Range's box");
        await holds(["WheelRotationRange"], [720], "Rotation Range 720 from its box");
        await B.typeThenLeave(rb, "30", "Rotation Range's box");
        await holds(["WheelRotationRange"], [start.WheelRangeMinimum], "Rotation Range typed under its least");
        await boxReads(rb, String(start.WheelRangeMinimum), "Rotation Range's box");
        B.click(rr, "Rotation Range's reset");
        await holds(["WheelRotationRange"], [900], "Rotation Range's reset");
        await boxReads(rb, "900", "Rotation Range's box");
        rec(8167, "Rotation Range's slider runs from WheelRangeMinimum to WheelRangeMaximum (" + start.WheelRangeMinimum + " to "
            + start.WheelRangeMaximum + "), writes 540 from the slider and 720 from the box, a typed 30 is held to the least "
            + "and the box shows it, and its reset writes 900. Read on a fresh connection");

        B.step("RPM Shift LEDs");
        await realClick(switchIn(rpmRow, W.rpm), "RPM Shift LEDs' switch");
        await holds(["WheelRpmLeds"], [true], "RPM Shift LEDs on from its switch");
        B.click(resetIn(rpmRow, W.rpm), "RPM Shift LEDs' reset");
        await holds(["WheelRpmLeds"], [false], "RPM Shift LEDs' reset");
        rec(8181, "RPM Shift LEDs' switch writes true and its reset writes false. Read on a fresh connection");

        B.step("the Wheel card's Reset All");
        await B.slide(rs, 600, "Rotation Range's slider");
        await holds(["WheelRotationRange"], [600], "Rotation Range 600 from its slider");
        await realClick(switchIn(rpmRow, W.rpm), "RPM Shift LEDs' switch");
        await realClick(switchIn(setRow, W.setRange), "Set Rotation Range's switch");
        await holds(["WheelRotationRange", "WheelRotationRangeEnabled", "WheelRpmLeds"], [600, false, true], "the Wheel card changed");
        await realClick(one(wc, '.card-head button[data-ui="ResetAllButton"]', "the Wheel card's Reset All"), "the Wheel card's Reset All");
        await holds(["WheelRotationRange", "WheelRotationRangeEnabled", "WheelRpmLeds"], [900, true, false], "the Wheel card's Reset All");
        rec(8149, "the Wheel card's Reset All, from a range of 600 with Set Rotation Range off and the shift lights on, puts back "
            + "900, on and off. Read on a fresh connection");

        // -- The Centering card in Spring mode --
        B.step("Spring mode");
        var cc = card(), modeRow = rowBy(cc, W.mode), strengthRow = rowBy(cc, W.strength);
        var modePick = pickerIn(modeRow, W.mode);
        var vehiclePanel = rowBy(cc, W.vehicle).closest(".stack-panel");
        if (!shown(modeRow) || !shown(strengthRow) || shown(vehiclePanel)) throw new Error("Spring mode does not show Mode and the strength alone");
        if (modePick.options.length !== 2 || modePick.options[0].textContent !== P().CenteringModeSpringLabel
            || modePick.options[1].textContent !== W.vehicleMode)
            throw new Error("Mode's items are " + Array.prototype.map.call(modePick.options, function (o) { return o.textContent; }).join("|"));
        var ss = sliderIn(strengthRow, W.strength), sb = boxIn(strengthRow, W.strength);
        await B.slide(ss, 60, "the strength's slider");
        await holds(["WheelAutoCenter"], [60], "the strength 60 from its slider");
        await B.typeThenLeave(sb, "35", "the strength's box");
        await holds(["WheelAutoCenter"], [35], "the strength 35 from its box");
        B.click(resetIn(strengthRow, W.strength), "the strength's reset");
        await holds(["WheelAutoCenter"], [0], "the strength's reset");
        rec(8232, "Auto Centering Strength shows in Spring mode, writes 60 from its slider and 35 from its box, and its reset "
            + "writes 0. Read on a fresh connection");

        // -- Vehicle mode and the chart --
        B.step("Vehicle mode");
        await pickValue(modePick, 1, "Mode");
        await holds(["CenteringMode", "CenteringIsVehicle"], [1, true], "Mode Vehicle");
        await B.waitFor(function () { return shown(vehiclePanel) && !shown(strengthRow); }, 4000, "the Vehicle rows in place of the strength");
        await B.waitFor(function () {
            var l = P().CenteringChartLines;
            return l && typeof l === "object" && cc.querySelector("path.sc-band");
        }, 8000, "the chart's curves");
        await B.sleep(300);
        var drawn = chartHolds("the chart at the start");
        note("chart at the start: span " + drawn.lines.SpanDegrees + ", wheel torque " + drawn.lines.WheelTorque + ", peak "
            + drawn.lines.PeakTorque.toFixed(3) + ", friction " + drawn.lines.Friction + "; angles " + drawn.feet.join(" ") + "; torques "
            + drawn.sides.join(" ") + "; limit " + drawn.limit);
        var p0 = P();
        var pills = cc.querySelectorAll(".legend-pill .legend-pill-words");
        if (pills.length !== 2 || pills[0].textContent !== p0.CenteringSpeedLegend || pills[1].textContent !== p0.CenteringReferenceLegend)
            throw new Error("the legends do not read the box's");
        var cells = cc.querySelectorAll(".centering-measure");
        var figures = ["CenteringOnCenterFeelText", "CenteringStiffnessText", "CenteringLinearityText", "CenteringPeakText"];
        if (cells.length !== 4) throw new Error("the well has " + cells.length + " measures");
        figures.forEach(function (k, i) {
            if (one(cells[i], ".centering-measure-figure", "a measure's figure").textContent !== p0[k]) throw new Error("measure " + (i + 1) + " does not read " + k);
        });
        if (one(cells[3], ".centering-measure-unit", "Peak Torque's unit").textContent !== p0.CenteringPeakOfText)
            throw new Error("Peak Torque's unit does not read CenteringPeakOfText");
        var over = p0.CenteringPeakOverLimit === true;
        if (cells[3].classList.contains("over") !== over || cells[3].title !== (over ? W.peakOver : W.peakTip))
            throw new Error("Peak Torque's color or tooltip does not follow CenteringPeakOverLimit");
        var status = one(cc, ".centering-status", "the status line");
        if (shown(status) !== (p0.CenteringHasStatus === true)) throw new Error("the status line's showing does not follow CenteringHasStatus");
        if (shown(rowBy(cc, W.wheelRange)) || p0.CenteringWheelRangeShown !== false)
            throw new Error("Wheel Range shows for a wheel whose range PadForge sets");
        note("the status line " + (shown(status) ? "shows" : "is hidden") + ", Peak Torque over the limit " + over);

        // -- The live view --
        B.step("the live view");
        await B.waitFor(function () { return P().CenteringLiveShown === true; }, 8000, "CenteringLiveShown with the section shown");
        var live = one(cc, ".centering-live", "the live readings");
        await B.waitFor(function () { return shown(live) && cc.querySelector("circle.sc-live") && cc.querySelector("circle.sc-live-glow"); },
            3000, "the readings and the live mark");
        var moving = await angleChanges(1500);
        if (moving < 3) throw new Error("the live angle changed " + moving + " times in 1.5 s with the section shown");
        await B.waitFor(function () {
            return one(live, ".cold-figure", "the angle").textContent === P().CenteringAngleText
                && one(live, ".hot-figure", "the torque").textContent === P().CenteringTorqueText;
        }, 3000, "the readings to read CenteringAngleText and CenteringTorqueText");
        B.click(document.querySelectorAll(".section-strip-button")[0], "the Buttons section");
        await B.waitFor(function () { return P().CenteringLiveShown === false; }, 8000, "CenteringLiveShown false with another section shown");
        var away = await angleChanges(1500);
        if (away !== 0) throw new Error("the live angle changed " + away + " times in 1.5 s with another section shown");
        B.click(document.querySelectorAll(".section-strip-button")[2], "Rumble & Haptics");
        await B.waitFor(function () { return P().CenteringLiveShown === true; }, 8000, "CenteringLiveShown back on the section");
        var back = await angleChanges(1500);
        if (back < 3) throw new Error("the live angle changed " + back + " times in 1.5 s back on the section");
        // The shell hides a page it leaves and keeps it (shell.js, route).
        location.hash = "#/home";
        await B.waitFor(function () { return !shown(card()); }, 8000, "the Home page");
        await B.waitFor(function () { return M.root().Main.SelectedNavTag === "Home"; }, 8000, "the box's window on Home");
        await B.sleep(300);
        var home = await angleChanges(1500);
        if (home !== 0) throw new Error("the live angle changed " + home + " times in 1.5 s with the box's window on Home");
        location.hash = padHash;
        await B.waitFor(function () { return shown(card()) && M.root().Main.SelectedNavTag === "Pad" + (pi + 1); }, 10000, "the pad's page again");
        var again = await angleChanges(1500);
        if (again < 3) throw new Error("the live angle changed " + again + " times in 1.5 s back on the pad");
        note("live angle changes in 1.5 s: section shown " + moving + ", another section " + away + ", back " + back
            + ", window on Home " + home + ", back on the pad " + again);

        // The section drew again on the way back: its parts are new.
        cc = card();
        var vRow = rowBy(cc, W.vehicle), speedRow = rowBy(cc, W.speed), weightRow = rowBy(cc, W.weight);
        rec(8348, "the chart draws the box's 361 samples of each curve with its first and middle points where SteeringCharts.cs puts "
            + "them, the band the friction tall, the angles " + drawn.feet.join(", ") + " degrees, the torques " + drawn.sides.join(", ")
            + " N.m, the limit " + drawn.limit + " and the chart's name. The legends and measures read the box's texts. The live view runs "
            + "while the section shows, stops with another section shown (CenteringLiveShown false) and with the box's window on Home, "
            + "and runs again on each return, counted by the live angle's changes on the page's connection");

        // -- Vehicle, Speed and Steering Weight --
        B.step("Vehicle");
        var cars = list(P().CenteringVehicleOptions), vp = pickerIn(vRow, W.vehicle);
        if (vp.options.length !== cars.length || cars.length < 3) throw new Error("Vehicle lists " + vp.options.length + " cars, the box " + cars.length);
        for (var ci = 0; ci < cars.length; ci++) {
            if (vp.options[ci].value !== String(cars[ci].Value) || vp.options[ci].textContent !== cars[ci].Display)
                throw new Error("Vehicle's item " + (ci + 1) + " is not the box's car");
        }
        var refBefore = one(cc, "path.sc-reference", "the reference line").getAttribute("d");
        var bandBefore = one(cc, "path.sc-band", "the band").getAttribute("d");
        await pickValue(vp, cars[2].Value, "Vehicle");
        await holds(["CenteringVehicle"], [cars[2].Value], "Vehicle " + cars[2].Value);
        await B.waitFor(function () {
            var b = cc.querySelector("path.sc-band");
            return b && b.getAttribute("d") !== bandBefore;
        }, 8000, "the chart's band for the new car");
        await B.sleep(300);
        var drawn2 = chartHolds("the chart for the third car");
        B.click(resetIn(vRow, W.vehicle), "Vehicle's reset");
        await holds(["CenteringVehicle"], [cars[0].Value], "Vehicle's reset");
        await B.waitFor(function () { return one(cc, "path.sc-band", "the band").getAttribute("d") === bandBefore; }, 8000, "the first car's band again");
        rec(8244, "Vehicle lists the box's " + cars.length + " cars, writes the third, whose curves the chart then draws (peak "
            + drawn2.lines.PeakTorque.toFixed(3) + "), and its reset puts back the first and its curves. Read on a fresh connection");
        if (one(cc, "path.sc-reference", "the reference line").getAttribute("d") !== refBefore)
            note("the reference line moved with the car and came back with a different path");

        B.step("Speed");
        var sp = pickerIn(speedRow, W.speed), speedText = one(speedRow, ".centering-speed-text", "the speed"), speedUnit = one(speedRow, ".centering-speed-unit", "the speed's unit");
        await pickValue(sp, 1, "Speed");
        await holds(["CenteringSpeedSource"], [1], "Speed Fixed");
        await B.waitFor(function () {
            var p = P();
            return speedText.textContent === p.CenteringSpeedText && speedUnit.textContent === p.CenteringSpeedUnit
                && speedText.classList.contains("live") === (p.CenteringSpeedIsLive === true);
        }, 3000, "the speed beside Speed to read the box's");
        B.click(resetIn(speedRow, W.speed), "Speed's reset");
        await holds(["CenteringSpeedSource"], [0], "Speed's reset");
        rec(8257, "Speed writes Fixed, the speed beside it reads CenteringSpeedText and CenteringSpeedUnit and is cold only while "
            + "CenteringSpeedIsLive, and its reset puts back From the Game. Read on a fresh connection");

        B.step("Steering Weight");
        await B.slide(sliderIn(weightRow, W.weight), 150, "Steering Weight's slider");
        await holds(["CenteringWeight"], [150], "Steering Weight 150 from its slider");
        await B.typeThenLeave(boxIn(weightRow, W.weight), "80", "Steering Weight's box");
        await holds(["CenteringWeight"], [80], "Steering Weight 80 from its box");
        B.click(resetIn(weightRow, W.weight), "Steering Weight's reset");
        await holds(["CenteringWeight"], [100], "Steering Weight's reset");
        rec(8284, "Steering Weight writes 150 from its slider and 80 from its box, and its reset puts back 100. Read on a fresh connection");

        // -- More --
        B.step("More");
        var more = one(cc, ".more-row", "the card's More row");
        var mw = [one(more, ".fold-header", "More's header").textContent, one(more, ".fold-hint", "More's hint").textContent];
        if (mw[0] !== W.more || mw[1] !== P().CenteringMoreHint) throw new Error("More's words are " + JSON.stringify(mw));
        moreWasOpen = more.classList.contains("expanded");
        if (!moreWasOpen) {
            B.click(one(more, ".fold-head", "More's head"), "More's head");
            await B.waitFor(function () { return more.classList.contains("expanded") && shown(rowBy(more, W.onCenter)); }, 4000, "More to open");
        }
        var pct = [[W.onCenter, "CenteringOnCenter", 150, "slide", 8416], [W.assist, "CenteringAssist", 50, "slide", 8426],
            [W.damping, "CenteringDamping", 120, "type", 8436]];
        for (var k = 0; k < pct.length; k++) {
            var c = pct[k], row = rowBy(more, c[0]);
            B.step(c[0]);
            if (c[3] === "slide") await B.slide(sliderIn(row, c[0]), c[2], c[0] + "'s slider");
            else await B.typeThenLeave(boxIn(row, c[0]), String(c[2]), c[0] + "'s box");
            await holds([c[1]], [c[2]], c[0] + " " + c[2] + " from its " + (c[3] === "slide" ? "slider" : "box"));
            B.click(resetIn(row, c[0]), c[0] + "'s reset");
            await holds([c[1]], [100], c[0] + "'s reset");
            rec(c[4], c[0] + " writes " + c[2] + " from its " + (c[3] === "slide" ? "slider" : "box") + ", and its reset puts back 100. Read on a fresh connection");
        }

        B.step("Friction");
        var fRow = rowBy(more, W.friction), fb = boxIn(fRow, W.friction);
        if (!shown(fRow) || P().CenteringFrictionShown !== true) throw new Error("Friction does not show for a wheel with a friction effect");
        await boxReads(fb, start.CenteringFrictionNm.toFixed(2), "Friction's box");
        await B.slide(sliderIn(fRow, W.friction), 0.75, "Friction's slider");
        await holds(["CenteringFrictionNm"], [0.75], "Friction 0.75 from its slider");
        await boxReads(fb, "0.75", "Friction's box");
        await B.typeThenLeave(fb, "1.2", "Friction's box");
        await holds(["CenteringFrictionNm"], [1.2], "Friction 1.2 from its box");
        await boxReads(fb, "1.20", "Friction's box");
        B.click(resetIn(fRow, W.friction), "Friction's reset");
        await holds(["CenteringFrictionNm"], [0.3], "Friction's reset");
        await boxReads(fb, "0.30", "Friction's box");
        rec(8446, "Friction writes 0.75 from its slider and 1.2 from its box, which shows two places, and its reset, named "
            + "CenteringFriction where the row binds CenteringFrictionNm, puts back 0.30. Read on a fresh connection");

        B.step("Grip");
        var gRow = rowBy(more, W.grip);
        await pickValue(pickerIn(gRow, W.grip), 3, "Grip");
        await holds(["CenteringGrip"], [3], "Grip Snow");
        B.click(resetIn(gRow, W.grip), "Grip's reset");
        await holds(["CenteringGrip"], [0], "Grip's reset");
        rec(8456, "Grip writes Snow, and its reset puts back From the Game. Read on a fresh connection");

        B.step("Fixed Speed");
        var xRow = rowBy(more, W.fixedSpeed), xs = sliderIn(xRow, W.fixedSpeed);
        if (xs.max !== String(start.CenteringFixedSpeedMost)) throw new Error("Fixed Speed's slider ends at " + xs.max + ", not " + start.CenteringFixedSpeedMost);
        if (one(xRow, ".dz-percent", "Fixed Speed's unit").textContent !== start.CenteringSpeedUnit) throw new Error("Fixed Speed's unit is not CenteringSpeedUnit");
        await B.slide(xs, 150, "Fixed Speed's slider");
        await holds(["CenteringFixedSpeedShown"], [150], "Fixed Speed 150 from its slider");
        B.click(resetIn(xRow, W.fixedSpeed), "Fixed Speed's reset");
        await holds(["CenteringFixedSpeedShown"], [start.CenteringFixedSpeedShown], "Fixed Speed's reset");
        rec(8469, "Fixed Speed's slider ends at CenteringFixedSpeedMost (" + start.CenteringFixedSpeedMost + ") with the unit "
            + start.CenteringSpeedUnit + " beside it, writes 150, and its reset, named CenteringFixedSpeed where the row binds "
            + "CenteringFixedSpeedShown, puts back " + start.CenteringFixedSpeedShown + ". Read on a fresh connection");

        B.step("Wheel Torque");
        var tRow = rowBy(more, W.wheelTorque), tb = boxIn(tRow, W.wheelTorque);
        await boxReads(tb, start.CenteringWheelTorqueNm.toFixed(1), "Wheel Torque's box");
        await B.typeThenLeave(tb, "3.5", "Wheel Torque's box");
        await holds(["CenteringWheelTorqueNm"], [3.5], "Wheel Torque 3.5 from its box");
        var limit35 = W.limit.replace("{0}", "3.5");
        await B.waitFor(function () {
            var l = P().CenteringChartLines;
            return l && near(l.WheelTorque, 3.5) && textsOf(one(cc, "svg.steering-chart", "the chart"), ".sc-label.limit").join("|") === limit35;
        }, 8000, "the chart's limit at 3.5");
        var drawn3 = chartHolds("the chart at 3.5");
        // The reset writes CenteringWheelTorque 0, which shows the wheel's
        // listed torque (PadViewModel.Centering.cs 699-702), the start's.
        B.click(resetIn(tRow, W.wheelTorque), "Wheel Torque's reset");
        await holds(["CenteringWheelTorqueNm"], [start.CenteringWheelTorqueNm], "Wheel Torque's reset");
        await boxReads(tb, start.CenteringWheelTorqueNm.toFixed(1), "Wheel Torque's box");
        rec(8479, "Wheel Torque shows the wheel's listed " + start.CenteringWheelTorqueNm.toFixed(1) + ", writes 3.5 from its box "
            + "and the chart's limit reads " + drawn3.limit + ", and its reset, named CenteringWheelTorque where the row binds "
            + "CenteringWheelTorqueNm, puts back the listed torque. Read on a fresh connection");

        // -- The card's Reset All --
        B.step("the Centering card's Reset All");
        await B.slide(sliderIn(weightRow, W.weight), 150, "Steering Weight's slider");
        await pickValue(pickerIn(gRow, W.grip), 2, "Grip");
        await B.slide(sliderIn(rowBy(more, W.damping), W.damping), 140, "Damping's slider");
        await holds(["CenteringWeight", "CenteringGrip", "CenteringDamping", "CenteringMode"], [150, 2, 140, 1], "the Centering card changed");
        await realClick(one(cc, '.card-head button[data-ui="ResetAllButton"]', "the Centering card's Reset All"), "the Centering card's Reset All");
        await holds(["CenteringMode", "CenteringWeight", "CenteringGrip", "CenteringDamping", "WheelAutoCenter", "CenteringFrictionNm"],
            [0, 100, 0, 100, 0, 0.3], "the Centering card's Reset All");
        await B.waitFor(function () { return !shown(vehiclePanelOf(cc)) && shown(rowBy(cc, W.strength)); }, 4000, "Spring mode's rows again");
        rec(8213, "the Centering card's Reset All, from Vehicle mode with Steering Weight 150, Grip Wet and Damping 140, puts back "
            + "Spring mode, 100, From the Game, 100, a strength of 0 and a friction of 0.30, and the card shows Spring's rows. Read on "
            + "a fresh connection");
        rec(8219, "Mode lists CenteringModeSpringLabel and Vehicle, writes Vehicle, which shows the Vehicle rows in place of the "
            + "strength, and the card's Reset All puts back Spring. Read on a fresh connection");
        out.skipped.push({ line: 8297, why: "Wheel Range shows only where PadForge does not set the wheel's range "
            + "(CenteringWheelRangeShown), and the test wheel is one whose range it sets: the run checked that the row stays hidden" });
        out.skipped.push({ line: 8310, why: "the status line is a readout with no control: the run checked that it shows only "
            + "while CenteringHasStatus" });
        out.skipped.push({ line: 8492, why: "the Release Test is clicks/release-test.js's" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            // The slot's PadViewModel and the device's settings outlive the
            // controller, so a run that stopped part way puts the cards back.
            if (padId != null && !out.ok && P()) {
                M.invoke(P(), "ResetWheelAllCommand");
                M.invoke(P(), "ResetCenteringAllCommand");
            }
            // More sits in the Vehicle rows, which Spring mode hides, so it
            // is closed through the fold itself (controls/controls.js,
            // boxFold), which keeps its state as a click does.
            if (moreWasOpen === false) {
                var m2 = card() && card().querySelector(".more-row");
                if (m2 && m2.boxFold && m2.boxFold.expanded) m2.boxFold.expand(false);
            }
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var q = 0; q < left.length; q++) {
                var i2 = left[q];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            location.hash = startHash;
            note("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;

    function vehiclePanelOf(scope) { return rowBy(scope, W.vehicle).closest(".stack-panel"); }
})()
