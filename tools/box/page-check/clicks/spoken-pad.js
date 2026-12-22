// Checks what a controller's page gives a screen reader (PadPage.xaml at
// bb59658c8) on a box, with the controller whose page is open, or with an
// Xbox one with no device that the run makes and deletes at the end. The
// slot's state word stays one element that is read out as it changes
// (2539). The picture has its name (3599). A trigger's curve editor
// (6348) is named by the caption above it and gives the point the keys act
// on as its value: Down lowers it by a percent, Insert adds a point, Delete
// takes it away again and Up puts the first one back (CurveEditor.xaml.cs
// 696-783), with the point marked and its numbers beside it while the
// keyboard is there.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Views/PadPage.xaml"), made = -1, startHash = location.hash;
    function q(sel) { return document.querySelector(sel); }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function press(el, key) {
        el.dispatchEvent(new KeyboardEvent("keydown", { key: key, bubbles: true, cancelable: true }));
        el.dispatchEvent(new KeyboardEvent("keyup", { key: key, bubbles: true, cancelable: true }));
    }
    try {
        B.deadline(60000);
        await B.waitFor(function () { return M.root() && M.root().Main && S.navItems; }, 20000, "the graph");
        if (S.navItems().length === 0) {
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller");
            made = S.navItems()[0].PadIndex;
        }
        location.hash = "#/pad/" + (S.navItems()[0].PadIndex + 1);
        var strip = await B.waitFor(function () { var b = document.querySelectorAll("#page-pad .section-strip-button"); return b.length === 6 && b; }, 10000, "the sections");
        B.click(strip[0], "Mappings");
        var picture = await B.waitFor(function () { return q("#page-pad .pv-view"); }, 8000, "the picture");
        check(picture.getAttribute("role") === "group" && picture.getAttribute("aria-label") === "Picture", "the picture has no name");

        // Off and on again by the power button.
        var power = q("#page-pad .pad-power"), word = q("#page-pad .pad-power-word"), first = word.textContent;
        check(word.getAttribute("aria-live") === "polite", "the state word is not read out");
        B.click(power, "the power button");
        await B.waitFor(function () { return power.getAttribute("aria-pressed") === "false" && word.textContent !== first; }, 8000, "the controller off");
        check(word.isConnected, "the state word is another element");
        out.notes.push("the state word went from " + first + " to " + word.textContent + " in place");
        B.click(power, "the power button again");
        await B.waitFor(function () { return power.getAttribute("aria-pressed") === "true"; }, 8000, "the controller on");

        // The left trigger's curve, by the keys alone.
        B.click(strip[1], "Sticks & Triggers");
        var curve = await B.waitFor(function () { return q("#page-pad .trigger-curve"); }, 8000, "a trigger's curve");
        curve.scrollIntoView({ block: "center" });
        curve.focus();
        await B.sleep(300);
        function value() { return curve.getAttribute("aria-valuetext"); }
        check(curve.getAttribute("role") === "slider" && curve.getAttribute("aria-label") === "Sensitivity" && curve.getAttribute("aria-roledescription") === "curve editor", "the curve editor has no name or kind");
        var start = value(), steps = [start];
        check(/^Point 1 of \d+, input 0%, output \d+%$/.test(start), "its value is " + JSON.stringify(start));
        check(curve.querySelectorAll(".ce-handle.hot").length === 1 && curve.querySelector(".curve-editor-readout").hidden === false, "the point the keys act on is not marked");
        ["End", "Down", "Insert", "Delete", "End", "Up", "Home"].forEach(function (k) { press(curve, k); steps.push(k + ": " + value()); });
        out.notes.push(steps.join("; "));
        var last = /^Point (\d+) of (\d+)/.exec(steps[1].slice(5));
        check(last && last[1] === last[2], "End did not go to the last point");
        check(steps[2] !== steps[1].replace("End", "Down"), "Down changed nothing");
        check(new RegExp(" of " + (Number(last[2]) + 1) + ",").test(steps[3]), "Insert added no point");
        check(new RegExp(" of " + last[2] + ",").test(steps[4]), "Delete took no point");
        check(value() === start && steps[6].slice(4) === steps[1].slice(5), "the curve did not come back: " + steps[6]);
        await B.sleep(500);
        out.records.push({ line: 2539, check: "The state word is read out, the picture and the curve editors have names, and the curve's point is their value after each key" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e).replace(/[^\x20-\x7e]/g, "?");
        out.records = [];
    }
    try {
        if (made >= 0) {
            M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
            await B.waitFor(function () { return S.navItems().length === 0; }, 10000, "the controller's delete");
        }
        location.hash = startHash;
    } catch (e2) { out.ok = false; out.error = (out.error || "") + " clean-up: " + String(e2 && e2.message || e2); }
    return out;
})()
