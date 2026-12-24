// Holds a key on a curve's point, on a Range thumb and on a slider while
// the box's answers come late (pages/pad-kit.js older, pages/pad-sticks.js
// curveEditor and triggerRange). A held key writes a step each 33 ms. Over
// Wi-Fi an answer can take longer than that, and an answer to an earlier
// step must not put the control back.
//
// The run makes a controller with no device, opens Sticks & Triggers and
// holds each of the box's changes back for 100 ms before the page gets
// them. Each control takes 20 steps and has to stand 20 steps on, on the
// page and on a fresh connection. A value from elsewhere still shows after
// them. The controller is deleted at the end.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = false, focused = false, STEPS = 20, LATE = 100;
    var receive = M && M.receive;

    function list(v) { return Array.isArray(v) ? v : []; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function padOf(root) { return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function cards() { return document.querySelectorAll("#pad-section-host .trigger-card"); }

    async function held(step) {
        for (var i = 0; i < STEPS; i++) {
            step();
            await B.sleep(33);
        }
        await B.sleep(1200);
    }
    function key(el, name) {
        el.dispatchEvent(new KeyboardEvent("keydown", { key: name, code: name, bubbles: true, cancelable: true, composed: true }));
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (list(root.Pads).length) throw new Error("the box lists a slot: the run needs a box with none");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        var pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1");
        made = true;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/1";
        var strip = await B.waitFor(function () { var b = document.querySelectorAll(".section-strip-button")[1]; return b && b.getBoundingClientRect().width > 0 && b; }, 15000, "the section strip");
        B.click(strip, "Sticks & Triggers");
        var item = await B.waitFor(function () { return deref(list(M.byId(pad.$id).TriggerConfigs)[0]); }, 8000, "the first trigger");
        await B.waitFor(function () { return cards().length && cards()[0].querySelector(".curve-editor"); }, 10000, "the first trigger's curve");
        await B.sleep(1500);
        M.receive = function (m) {
            if (m.op !== "change") receive(m);
            else setTimeout(function () { receive(m); }, LATE);
        };

        // A curve's point.
        B.step("the curve");
        var curve = cards()[0].querySelector(".curve-editor");
        curve.scrollIntoView({ block: "center" });
        curve.focus();
        M.set(item, "SensitivityCurve", "0,0;0.5,0.5;1,1");
        await B.waitFor(function () { return curve.querySelectorAll("circle.ce-handle").length === 3; }, 5000, "a point in the middle");
        key(curve, "ArrowRight");
        await B.sleep(600);
        await held(function () { key(curve, "ArrowUp"); });
        var f = await B.fresh(), got = f.get(item.$id, "SensitivityCurve"), said = curve.getAttribute("aria-valuetext");
        if (got !== "0.000,0.000;0.500,0.700;1.000,1.000" || !/70/.test(said)) throw new Error(STEPS + " steps up from 0.5 ended at " + got + ", the page says " + said);
        out.notes.push("the curve: " + got + ", " + said);
        M.set(item, "SensitivityCurve", "0,0;1,1");
        await B.waitFor(function () { return cards()[0].querySelectorAll("circle.ce-handle").length === 2; }, 3000, "a curve from elsewhere drawn");
        rec(6348, "a key held on a curve's point moves it a step each time while the answers come late");

        // A Range thumb.
        B.step("the range");
        var thumb = cards()[0].querySelectorAll(".first-rows .range-thumb")[0];
        thumb.focus();
        await held(function () { key(thumb, "ArrowRight"); });
        thumb.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true }));
        await B.sleep(600);
        f = await B.fresh();
        got = f.get(item.$id, "DeadZone");
        if (got !== STEPS || thumb.getAttribute("aria-valuenow") !== String(STEPS)) throw new Error(STEPS + " steps of the range ended at " + got + ", the thumb at " + thumb.getAttribute("aria-valuenow"));
        out.notes.push("the range: " + got);
        M.set(item, "DeadZone", 0);
        await B.waitFor(function () { return thumb.getAttribute("aria-valuenow") === "0"; }, 3000, "a range from elsewhere drawn");
        rec(6293, "a key held on a Range thumb moves it a step each time while the answers come late");

        // A slider. The browser's own key on it steps the value and raises
        // input and change, which a script's key does not.
        B.step("a slider");
        var slider = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll("#pad-section-host input.ui-slider"), function (s) {
                return !s.disabled && s.getClientRects().length && Number(s.max) - Number(s.value) > STEPS * Number(s.step || 1);
            })[0];
        }, 5000, "a slider with room for the steps");
        slider.focus();
        var from = Number(slider.value), want = Number((from + STEPS * Number(slider.step || 1)).toFixed(6));
        await held(function () {
            slider.stepUp();
            slider.dispatchEvent(new Event("input", { bubbles: true }));
            slider.dispatchEvent(new Event("change", { bubbles: true }));
        });
        if (Math.abs(Number(slider.value) - want) > 1e-6) throw new Error(STEPS + " steps of " + slider.getAttribute("aria-label") + " from " + from + " ended at " + slider.value + ", not " + want);
        out.notes.push("the slider " + slider.getAttribute("aria-label") + ": " + from + " to " + slider.value);
        rec(5531, "a key held on a slider moves it a step each time while the answers come late");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (receive) M.receive = receive;
            if (focused) await B.focusPage(false);
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
