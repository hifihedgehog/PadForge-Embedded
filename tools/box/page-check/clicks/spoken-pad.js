// Checks what a controller's page gives a screen reader (PadPage.xaml at
// bb59658c8) on a box, with the controller whose page is open, or with an
// Xbox one with no device that the run makes and deletes at the end. The
// slot's state word stays one element that is read out as it changes
// (2539). The picture has its name (3599). A trigger's curve editor
// (6348) is named by the caption above it and gives the point the keys act
// on as its value: Down lowers it by a percent, Insert adds a point, Delete
// takes it away again and Up puts the first one back (CurveEditor.xaml.cs
// 696-783), with the point marked and its numbers beside it while the
// keyboard is there. A drop-down keeps its name and its pick apart, and
// its open list points at the item the arrows are on.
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
        // The run's own browser has no system focus and raises no event.
        if (!document.hasFocus()) curve.dispatchEvent(new FocusEvent("focus"));
        await B.sleep(300);
        function value() { return curve.getAttribute("aria-valuetext"); }
        check(curve.getAttribute("role") === "slider" && curve.getAttribute("aria-label") === "Sensitivity" && curve.getAttribute("aria-roledescription") === "curve editor", "the curve editor has no name or kind");
        var start = value(), said = {};
        check(/^Point 1 of \d+, input 0%, output \d+%$/.test(start), "its value is " + JSON.stringify(start));
        check(curve.querySelectorAll(".ce-handle.hot").length === 1 && curve.querySelector(".curve-editor-readout").hidden === false, "the point the keys act on is not marked");
        [["end", "End"], ["down", "ArrowDown"], ["insert", "Insert"], ["delete", "Delete"], ["end again", "End"], ["up", "ArrowUp"], ["home", "Home"]].forEach(function (k) {
            press(curve, k[1]);
            said[k[0]] = value();
        });
        out.notes.push(start + " / " + Object.keys(said).map(function (k) { return k + ": " + said[k]; }).join(" / "));
        var last = /^Point (\d+) of (\d+)/.exec(said.end);
        check(last && last[1] === last[2], "End did not go to the last point");
        check(said.down !== said.end, "Down changed nothing");
        check(said.insert.indexOf(" of " + (Number(last[2]) + 1) + ",") > 0, "Insert added no point");
        check(said["delete"].indexOf(" of " + last[2] + ",") > 0, "Delete took no point");
        check(said.up === said.end && said.home === start, "the curve did not come back");

        // The Sensitivity drop-down beside it, opened, moved in and left.
        var box = await B.waitFor(function () { return q('#page-pad .ui-combo[aria-label="Sensitivity"]'); }, 5000, "the Sensitivity drop-down"), pick = box.textContent;
        function at() { return document.getElementById(box.getAttribute("aria-activedescendant") || "none"); }
        check(box.getAttribute("role") === "combobox" && pick !== "" && !at(), "the closed drop-down does not read as its name and pick");
        box.focus();
        B.click(box, "Sensitivity");
        var item = await B.waitFor(function () { return box.getAttribute("aria-expanded") === "true" && at(); }, 3000, "the open list's item");
        check(item.getAttribute("role") === "option" && item.getAttribute("aria-selected") === "true" && item.closest('[role="listbox"]').id === box.getAttribute("aria-controls"), "the open list does not start on its pick");
        press(box, "ArrowDown");
        check(at() && at() !== item, "Down moved to no other item");
        out.notes.push("Sensitivity reads " + pick + ", and Down in its list " + at().textContent);
        press(box, "Escape");
        await B.waitFor(function () { return box.getAttribute("aria-expanded") === "false" && !at(); }, 3000, "Escape to close the list");
        check(!box.hasAttribute("aria-controls") && box.textContent === pick, "Escape changed the pick");
        await B.sleep(500);
        out.records.push({ line: 2539, check: "The state word is read out, the picture and the curve editors have names, and the curve's point is their value after each key. A drop-down gives its name, its pick and the item the arrows are on" });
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
