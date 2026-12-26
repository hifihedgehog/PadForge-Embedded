// Drags a curve's point and a Parametric EQ band's handle with a finger, and
// takes the point out by resting on it
// (pages/pad-sticks.js curveEditor, pages/pad-audio.js eqCurve). The two
// charts keep the finger (touch-action: none, pad-sticks.css and
// pad-lights.css), so the page does not take the drag for a scroll.
//
// The run makes a controller with no device. The page shows the EQ for a
// controller with sound alone, so the run gives the page, and not the box,
// the facts of one. Each handle has to end where the finger does, and no
// handle stays lit after a drag the browser ends. The controller is deleted
// at the end.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = false, focused = false, touching = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function padOf(root) { return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function center(el) { var r = el.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; }
    function upBy(from, d) { return [from, [from[0], from[1] - d]]; }
    async function section(at) {
        var strip = await B.waitFor(function () { var b = document.querySelectorAll(".section-strip-button")[at]; return b && b.getBoundingClientRect().width > 0 && b; }, 15000, "the section strip");
        B.click(strip, "a section");
        await B.sleep(800);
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
        await section(1);
        await B.touchScreen(true);
        touching = true;

        // A curve's point, up by 60.
        B.step("the curve");
        var item = await B.waitFor(function () { return deref(list(M.byId(pad.$id).TriggerConfigs)[0]); }, 8000, "the first trigger");
        M.set(item, "SensitivityCurve", "0,0;0.5,0.5;1,1");
        var canvas = await B.waitFor(function () {
            var c = document.querySelector("#pad-section-host .trigger-card .curve-editor-canvas");
            return c && c.querySelectorAll("circle.ce-handle").length === 3 && c;
        }, 8000, "the curve with three points");
        canvas.scrollIntoView({ block: "center" });
        await B.sleep(400);
        await B.touchDrag(upBy(center(canvas.querySelectorAll("circle.ce-handle")[1]), 60));
        var want = 0.5 + 60 / canvas.clientHeight;
        await B.sleep(600);
        var f = await B.fresh(), got = Number(f.get(item.$id, "SensitivityCurve").split(";")[1].split(",")[1]);
        if (Math.abs(got - want) > 0.02) throw new Error("a finger's drag of 60 up took the point to " + got + ", not " + want.toFixed(3));
        out.notes.push("the curve's point: " + got + " for " + want.toFixed(3));
        rec(6348, "a finger drags a curve's point to where it lifts");
        // A finger that rests beside the point takes it out, since a finger
        // has no right button, and one that slips away meanwhile does not.
        // The point went up by 60, and the finger comes 14 beside it.
        function points() { return canvas.querySelectorAll("circle.ce-handle").length; }
        async function rest(slip) {
            var at = center(canvas.querySelectorAll("circle.ce-handle")[1]), heard = B.hearFinger();
            try {
                await window.cdpTouch(JSON.stringify({ type: "touchStart", x: at[0] + 14, y: at[1] }));
                await B.waitFor(function () { return heard.down; }, 5000, "the page to hear the finger");
                if (slip) {
                    await window.cdpTouch(JSON.stringify({ type: "touchMove", x: at[0] + 14, y: at[1] - 20 }));
                    await B.waitFor(function () { return heard.moved; }, 5000, "the page to hear the slip");
                }
                await B.sleep(900);
                await window.cdpTouch(JSON.stringify({ type: "touchEnd", x: at[0] + 14, y: at[1] }));
                await B.waitFor(function () { return heard.up; }, 5000, "the page to hear the finger lift");
            } finally {
                heard.stop();
            }
            await B.sleep(400);
            return heard;
        }
        var slip = await rest(true);
        if (points() !== 3) throw new Error("a finger that slipped 20 away after " + Math.round(slip.moved - slip.down) + " ms, by the page, took the point out");
        await rest(false);
        f = await B.fresh();
        if (points() !== 2 || f.get(item.$id, "SensitivityCurve").split(";").length !== 2)
            throw new Error("a finger that rests on a point leaves the curve at " + f.get(item.$id, "SensitivityCurve"));
        out.notes.push("a finger's rest took the point out: " + f.get(item.$id, "SensitivityCurve"));
        rec(6348, "a finger that rests on an inner point of a curve takes it out, as a right click does");

        // An EQ band's handle, up by 48, which is 12.1 dB of 48 in 190.
        B.step("the EQ");
        pad = M.byId(pad.$id);
        M.receive({ op: "change", id: pad.$id, prop: "SelectedDeviceCaps", value: { hasAudio: true } });
        M.receive({ op: "change", id: pad.$id, prop: "SelectedDeviceHasDspChain", value: true });
        M.set(pad.DeviceConfig, "AudioEqEnabled", true);
        M.invoke(pad, "AddEqBandCommand", null);
        var tab = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll(".section-strip-button"), function (b) { return /Lights|Sound/.test(b.textContent + b.title + (b.getAttribute("aria-label") || "")); })[0];
        }, 8000, "Lights & Sound");
        B.click(tab, "Lights & Sound");
        var line = await B.waitFor(function () { return document.querySelector('#pad-section-host .fold-card[data-state-key="Pad.Sound.Eq"]'); }, 8000, "the EQ line");
        await B.waitFor(function () { return line.getAttribute("data-can-open") === "true"; }, 5000, "the EQ line able to open");
        await B.sleep(400);
        if (!line.querySelector("svg.eq-curve") || !line.querySelector("svg.eq-curve").getClientRects().length)
            B.click(line.querySelector(":scope > .fold-line > .fold-head"), "the EQ line's head");
        var handle = await B.waitFor(function () {
            var c = line.querySelector("circle.eq-handle");
            return c && c.getClientRects().length && c;
        }, 8000, "the band's handle");
        line.querySelector("svg.eq-curve").scrollIntoView({ block: "center" });
        await B.sleep(600);
        handle = line.querySelector("circle.eq-handle");
        var band = deref(list(pad.EqBands)[0]);
        await B.touchDrag(upBy(center(handle), 48));
        await B.sleep(800);
        got = (await B.fresh()).get(band.$id, "GainDb");
        want = 48 / 190 * 48;
        var fill = line.querySelector("circle.eq-handle").style.fill;
        if (Math.abs(got - want) > 0.5) throw new Error("a finger's drag of 48 up took the band to " + got + " dB, not " + want.toFixed(2) + ", its handle " + fill);
        if (/Hot/.test(fill)) throw new Error("the band's handle stays lit after the finger's drag");
        out.notes.push("the band's gain: " + got + " dB for " + want.toFixed(2) + ", its handle " + fill);
        // A drag the browser ends lets the handle go.
        var svg = line.querySelector("svg.eq-curve"), at = center(line.querySelector("circle.eq-handle")), id = null;
        function down(e) { id = e.pointerId; }
        svg.addEventListener("pointerdown", down);
        await B.mouse("mouseMoved", at[0], at[1], 0);
        await B.mouse("mousePressed", at[0], at[1], 1);
        await B.mouse("mouseMoved", at[0], at[1] + 2, 1);
        svg.releasePointerCapture(id);
        await B.mouse("mouseMoved", at[0] + 200, at[1], 1);
        await B.mouse("mouseMoved", at[0] + 200, at[1] + 4, 1);
        await B.sleep(200);
        fill = line.querySelector("circle.eq-handle").style.fill;
        await B.mouse("mouseReleased", at[0] + 200, at[1], 0);
        svg.removeEventListener("pointerdown", down);
        if (/Hot/.test(fill)) throw new Error("a drag the browser ended leaves the band's handle lit");
        rec(13210, "a finger drags an EQ band's handle to where it lifts, and a drag the browser ends lets the handle go");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (touching) await B.touchScreen(false);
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
