// Two parts of the Gyro card (pages/pad-motion.js) and the number boxes of a
// controller:
// - With Units on Degrees per Screen Turn, the box beside each sensitivity
//   holds the degrees of one turn, with its sign, and takes them. On Multiplier
//   the first box stands there again (PadPage.xaml 8917-8942).
// - Beside Calibrate Magnetometer stands how the last calibration ended, and
//   nothing while one runs (9659-9675). The box keeps the words, and the run
//   tells the page some of its own.
// - A number box shows two decimals at the most ("0.##"), while the box keeps
//   the number as it is.
// The page is told of a gyroscope and a magnetometer that no device has. The
// run makes a controller with no device, on a box that lists none, and deletes
// it at the end.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = -1, focused = false, GYRO = 8;

    function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shown(el) { if (!el || el.closest("[hidden]")) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function need(ok, what) { if (!ok) throw new Error(what); }
    function P() { return S.padOf(made); }
    function rowOf(label) {
        return all(".motion-section .setting-row").filter(function (r) { var l = r.querySelector(".dz-label"); return l && l.textContent === label && shown(r); })[0];
    }
    function boxOf(row) { return all("input.field-value-edit", row).filter(shown); }
    function signOf(row) { return all("*", row).filter(function (e) { return !e.children.length && shown(e) && /^[\u00d7\u00b0]$/.test(e.textContent); }).map(function (e) { return e.textContent; }).join(); }
    async function units(name, sign) {
        M.set(P(), "GyroSensitivityUnits", name);
        await B.waitFor(function () { return P().GyroSensitivityUnits === name && ["Horizontal Sensitivity", "Vertical Sensitivity"].every(function (l) { return boxOf(rowOf(l)).length === 1 && signOf(rowOf(l)) === sign; }); },
            6000, "one box with its " + (sign === "\u00b0" ? "degree" : "times") + " sign in each row (they show " + boxOf(rowOf("Horizontal Sensitivity")).length + " and " + ascii(signOf(rowOf("Horizontal Sensitivity"))) + ")");
    }
    function ascii(s) { return String(s).replace(/[^\x20-\x7e]/g, function (c) { return "u" + c.charCodeAt(0).toString(16); }); }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph");
        need(!S.navItems().length, "the box lists a controller: run this where it lists none");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return S.navItems()[0]; }, 20000, "the controller");
        made = S.navItems()[0].PadIndex;
        var pad = await B.waitFor(function () { return P(); }, 8000, "the controller's settings");
        pad.SelectedDeviceCaps = Object.assign({}, pad.SelectedDeviceCaps, { hasGyro: true, hasGyroRate: true, hasS2Mag: true });
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (made + 1);
        await B.waitFor(function () { return typeof pad.SelectedConfigTab === "number"; }, 10000, "the controller's tab");
        M.set(pad, "SelectedConfigTab", GYRO);
        await B.waitFor(function () { return rowOf("Horizontal Sensitivity") && rowOf("Vertical Sensitivity"); }, 15000, "the two sensitivities");

        B.step("the units");
        await units("Multiplier", "\u00d7");
        var first = boxOf(rowOf("Horizontal Sensitivity"))[0].value;
        await units("DegPerScreenTurn", "\u00b0");
        var degrees = boxOf(rowOf("Horizontal Sensitivity"))[0];
        need(Math.abs(+degrees.value - 360 / P().GyroSensitivityH) < 1, "the box reads " + degrees.value + " at a sensitivity of " + P().GyroSensitivityH);
        await B.typeThenLeave(degrees, "180", "the horizontal degrees");
        await B.waitFor(function () { return P().GyroSensitivityH === 2 && boxOf(rowOf("Horizontal Sensitivity"))[0].value === "180"; }, 5000, "180 degrees as a sensitivity of 2");
        await B.typeThenLeave(boxOf(rowOf("Vertical Sensitivity"))[0], "90", "the vertical degrees");
        await B.waitFor(function () { return P().GyroSensitivityV === 4; }, 5000, "90 degrees as a sensitivity of 4");
        await units("Multiplier", "\u00d7");
        need(boxOf(rowOf("Horizontal Sensitivity"))[0].value === "2.00" && boxOf(rowOf("Vertical Sensitivity"))[0].value === "4.00", "the multipliers read otherwise");
        out.notes.push("the horizontal box read " + first + ", then degrees, then 2.00 after 180 degrees were typed");
        out.records.push({ line: 8917, check: "with Units on degrees each sensitivity's box shows the degrees of one turn and takes them, and on the multiplier the first box is back" });

        B.step("the magnetometer");
        need(typeof pad.MagCalibrationLabel === "string", "the box sends no word about the last calibration");
        var button = await B.waitFor(function () { return all(".motion-section .mag-calibrate")[0]; }, 8000, "Calibrate Magnetometer");
        for (var card = button.closest(".fold-card"); card; card = card.parentElement.closest(".fold-card")) {
            var head = card.querySelector(":scope > .fold-line > .fold-head");
            if (head && !card.classList.contains("expanded")) B.click(head, "the card's head");
        }
        await B.waitFor(function () { return shown(button); }, 5000, "Calibrate Magnetometer in its open card");
        var line = button.parentElement, ended = line.querySelector(".mag-ended"), words = button.textContent;
        need(shown(button) && ended && ended.textContent === pad.MagCalibrationLabel, "the line does not show the box's words");
        M.receive({ op: "change", id: pad.$id, prop: "MagCalibrationLabel", value: "" });
        M.receive({ op: "change", id: pad.$id, prop: "MagCalibrating", value: true });
        await B.waitFor(function () { return button.textContent !== words && ended.textContent === ""; }, 3000, "Stop, and no words, while it runs");
        for (var how of ["The calibration ended early in this test.", "The calibration is stored in this test."]) {
            M.receive({ op: "change", id: pad.$id, prop: "MagCalibrating", value: false });
            M.receive({ op: "change", id: pad.$id, prop: "MagCalibrationLabel", value: how });
            await B.waitFor(function () { return button.textContent === words && ended.textContent === how && shown(ended); }, 3000, "how it ended beside the button");
            var b = button.getBoundingClientRect(), e = ended.getBoundingClientRect(), l = line.getBoundingClientRect();
            need(e.right <= l.right + 1 && (e.left >= b.right + 11 || e.top >= b.bottom - 1), "the words lie over the button or past the card");
        }
        out.records.push({ line: 9659, check: "how the last calibration ended stands beside Calibrate Magnetometer, and nothing stands there while one runs" });

        B.step("a number box");
        await B.section(made, "Sticks & Triggers");
        var trigger = await B.waitFor(function () { var t = P().TriggerConfigs; return Array.isArray(t) && t[0] && typeof t[0] === "object" && t[0]; }, 8000, "the first trigger");
        M.set(trigger, "AntiDeadZone", 2.3000000000000003);
        var box = await B.waitFor(function () {
            return all("#pad-section-host input.field-value-edit").filter(function (i) { return shown(i) && i.getAttribute("aria-label") === "Anti-Deadzone" && i.value === "2.3"; })[0];
        }, 8000, "the trigger's Anti-Deadzone as 2.3");
        M.set(trigger, "AntiDeadZone", 12.3456);
        await B.waitFor(function () { return box.value === "12.35"; }, 5000, "12.3456 as 12.35 (it reads " + box.value + ")");
        M.set(trigger, "AntiDeadZone", 30);
        await B.waitFor(function () { return box.value === "30"; }, 5000, "30 as 30 (it reads " + box.value + ")");
        box.focus();
        await B.leave(box);
        M.set(trigger, "AntiDeadZone", 12.3456);
        await B.waitFor(function () { return box.value === "12.35"; }, 5000, "12.35 again");
        box.focus();
        await B.leave(box);
        await B.sleep(400);
        need(trigger.AntiDeadZone === 12.3456, "leaving the box wrote its shortened number: " + trigger.AntiDeadZone);
        out.records.push({ line: 6318, check: "a number box shows two decimals at the most, and leaving it untouched keeps the number as it is" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (focused) await B.focusPage(false);
            if (made >= 0) {
                location.hash = "#/home";
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !S.navItems().length; }, 15000, "the controller's delete");
            }
        } catch (e) {
            out.ok = false;
            out.notes.push("the clean-up: " + String(e && e.message || e));
        }
        location.hash = startHash;
    }
    if (!out.ok) out.records = [];
    return out;
})()
