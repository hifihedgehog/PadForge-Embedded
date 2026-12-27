// Clicks a stick's More in Sticks & Triggers (pages/pad-sticks.js stickMore,
// PadPage.xaml 5480-5849 at 6eb1a2d43), first on an Xbox controller, then on a Keyboard +
// Mouse one. It proves:
// - The charts of the X and the Y axis begin at one height where they stand
//   side by side.
// - Min Range Y (Down) writes the push down's range and Max Range Y (Up) the
//   push up's (MaxRangeDown and MaxRangeUp, 5694-5717), the raw value beside
//   each follows, and each reset puts back its own 100. The Y chart's line
//   bends in the half of the push whose range is cut and not in the other
//   (5846-5847).
// - Both of Keyboard + Mouse's stick cards, Mouse Movement and Scroll Wheel,
//   have the steering rows, and Winding shows its own rows (5718-5790). The
//   stick's dead zone among them shows two decimals at most.
// It makes both controllers and deletes them. Run it where the box lists no
// controller.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/PadPage.xaml"), startHash = location.hash, focused = false;
    // PadForge's words (Strings.resx).
    var DOWN = "Min Range Y (Down)", UP = "Max Range Y (Up)", STEERING = "Steering", MODE = "Steering Mode",
        WINDING = "Winding", OFF = "Off", RANGE = "Wind Range", DEAD = "Stick Deadzone";
    function check(ok, why) { if (!ok) throw new Error(why); }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function pads() { return list(M.root() && M.root().Pads); }
    function shown(el) { return !!el && el.getClientRects().length > 0; }
    function cards() { return Array.prototype.slice.call(document.querySelectorAll("#pad-section-host .stick-card")); }
    function rowOf(card, words) {
        var got = Array.prototype.filter.call(card.querySelectorAll(".setting-row"), function (r) {
            var l = r.querySelector(".dz-label");
            return l && l.textContent === words && shown(r);
        });
        check(got.length === 1, got.length + " rows named " + words);
        return got[0];
    }
    function boxes(row) { return row.querySelectorAll("input.field-value-edit"); }
    async function controller(type) {
        window.BoxShell.expectMove(false);
        M.invoke(M.root(), "CreateController", { Type: type, Device: null });
        var pad = await B.waitFor(function () { return pads().length === 1 && list(pads()[0].StickConfigs).length === 2 && pads()[0]; }, 15000, "the " + type + " controller");
        location.hash = "#/pad/1";
        await B.section(0, "Sticks & Triggers");
        await B.waitFor(function () { return cards().length === 2; }, 10000, "its two stick cards");
        return pad;
    }
    async function gone() {
        if (!pads().length) return;
        M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: pads()[0].PadIndex });
        await B.waitFor(function () { return !pads().length; }, 10000, "the controller's delete");
    }
    async function more(card) {
        var part = card.querySelector(".more-row");
        if (!part.classList.contains("expanded")) B.click(part.querySelector(".fold-head"), "More");
        await B.waitFor(function () { return part.classList.contains("expanded") && shown(part.querySelector(".more-curves")); }, 5000, "More open");
        await B.sleep(300);
        return part;
    }
    // The Y chart's line, its points as drawn.
    function bends(card) {
        var line = card.querySelector(".stick-curve.y .ce-curve"), d = line && line.getAttribute("points");
        check(d, "the Y chart has no line");
        return d;
    }
    async function writes(card, item, words, prop, digit, other) {
        var row = rowOf(card, words), before = bends(card);
        row.scrollIntoView({ block: "center" });
        await B.typeThenLeave(boxes(row)[0], "60", words);
        await B.waitFor(function () { return item[prop] === 60; }, 5000, words + " to write " + prop);
        check(item[other] === 100, words + " wrote " + other + " as well: " + item[other]);
        await B.waitFor(function () { return boxes(row)[1].value === String(item[digit]); }, 3000, "the raw value of " + words);
        var fresh = await B.fresh(), o = fresh.obj(item.$id);
        check(o && o[prop] === 60 && o[other] === 100, "a fresh connection reads " + (o && o[prop]) + " and " + (o && o[other]));
        await B.waitFor(function () { return bends(card) !== before; }, 3000, "the Y chart to follow " + words);
        var cut = bends(card), was = before.split(" "), is = cut.split(" "), middle = (was.length - 1) / 2;
        // The line runs from the push down on the left to the push up.
        var wrong = is.filter(function (p, i) { return p !== was[i] && (words === DOWN ? i > middle : i < middle); }).length;
        check(is.length === was.length && !wrong, words + " bends " + wrong + " points of the other push's half");
        B.click(row.querySelector('button[data-ui="ResetButton"]'), "the reset of " + words);
        await B.waitFor(function () { return item[prop] === 100; }, 5000, "the reset of " + words);
        await B.waitFor(function () { return bends(card) === before; }, 3000, "the Y chart after the reset");
        return cut;
    }

    try {
        B.deadline((window.__boxClick || {}).limitMs || 120000);
        await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        check(!pads().length, "the box lists a controller, and this run makes its own");
        await B.focusPage(true);
        focused = true;
        await B.viewSize(1440, 1200);

        B.step("the Xbox controller");
        var pad = await controller("Xbox"), card = cards()[0], item = list(pad.StickConfigs)[0];
        await more(card);
        var x = card.querySelector(".stick-curve.x").getBoundingClientRect(), y = card.querySelector(".stick-curve.y").getBoundingClientRect();
        check(y.left > x.right, "the two charts do not stand side by side at 1440");
        check(Math.abs(x.top - y.top) < 0.6, "the X chart begins at " + x.top + " and the Y chart at " + y.top);
        out.notes.push("the charts begin at " + x.top.toFixed(1) + " and " + y.top.toFixed(1));
        if (window.cdpShot) {
            card.querySelector(".more-curves").scrollIntoView({ block: "center" });
            await B.sleep(200);
            window.cdpShot(JSON.stringify({ name: "charts" }));
            await B.sleep(300);
        }
        [DOWN, UP].forEach(function (words) { B.click(rowOf(card, words).querySelector('button[data-ui="ResetButton"]'), "the reset of " + words); });
        await B.waitFor(function () { return item.MaxRangeDown === 100 && item.MaxRangeUp === 100; }, 5000, "both ranges at 100");
        await B.sleep(300);
        var down = await writes(card, item, DOWN, "MaxRangeDown", "MaxRangeDownDigit", "MaxRangeUp");
        var up = await writes(card, item, UP, "MaxRangeUp", "MaxRangeUpDigit", "MaxRangeDown");
        check(down !== up, "the Y chart is the same with the push up cut as with the push down cut");
        out.notes.push("Min Range Y (Down) writes MaxRangeDown and Max Range Y (Up) writes MaxRangeUp, and the Y chart follows each in its own half");
        await gone();

        B.step("the Keyboard + Mouse controller");
        pad = await controller("KeyboardMouse");
        for (var i = 0; i < 2; i++) {
            card = cards()[i];
            item = list(pad.StickConfigs)[i];
            card.scrollIntoView({ block: "start" });
            await more(card);
            var title = card.querySelector(".sub-title, .card-title, .stick-name");
            check(Array.prototype.some.call(card.querySelectorAll(".more-row *"), function (e) { return !e.children.length && e.textContent === STEERING && shown(e); }),
                "card " + (i + 1) + " has no head Steering");
            var picker = rowOf(card, MODE).querySelector("select");
            picker.closest(".setting-row").scrollIntoView({ block: "center" });
            await B.comboPick(picker, function (o) { return o.textContent === WINDING; }, MODE);
            await B.waitFor(function () { return item.SteeringModeIndex === 1; }, 5000, "Winding on card " + (i + 1));
            await B.waitFor(function () { return shown(card.querySelector(".more-row")) && Array.prototype.some.call(card.querySelectorAll(".dz-label"), function (l) { return l.textContent === RANGE && shown(l); }); }, 5000, "Winding's rows");
            var dead = boxes(rowOf(card, DEAD))[0], at = item.SteerStickDeadZone;
            M.set(item, "SteerStickDeadZone", 12.25);
            try { await B.waitFor(function () { return dead.value === "12.25"; }, 5000, DEAD); }
            catch (e) { throw new Error(DEAD + " reads " + dead.value + " for 12.25"); }
            M.set(item, "SteerStickDeadZone", at);
            if (window.cdpShot && i === 0) { window.cdpShot(JSON.stringify({ name: "steering" })); await B.sleep(300); }
            await B.comboPick(picker, function (o) { return o.textContent === OFF; }, MODE);
            await B.waitFor(function () { return item.SteeringModeIndex === 0; }, 5000, "Off on card " + (i + 1));
            out.notes.push("card " + (i + 1) + (title ? ", " + title.textContent : "") + ": the steering rows are there, and Winding shows its own");
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            await gone();
            await B.viewSize();
            if (focused) await B.focusPage(false);
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
