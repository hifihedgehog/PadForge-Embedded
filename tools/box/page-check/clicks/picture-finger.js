// Puts a finger on the 3D picture of the controller page (viewer3d.js,
// touchDown, touchMove, touchUp and the canvas's click). PadForge's view
// keeps touches for turning and zooming, since a PC has a mouse beside them.
// A phone has none, so here a tap picks as a click does. It proves:
// - A tap on a control asks once to record the row that a click with the
//   mouse at the same place asks for.
// - A finger that slips six pixels still taps.
// - A finger that moves twelve pixels, which the browser still calls a tap,
//   asks for nothing, and neither does a long one. Both turn the model.
// - Reset View puts the model back, and a tap picks as before.
// It makes an Xbox controller with no device, which records nothing, and
// deletes it. Run it where the box lists no controller.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/ControllerModelView.xaml"), startHash = location.hash, touching = false, flat = false;
    function check(ok, why) { if (!ok) throw new Error(why); }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function pads() { return list(M.root() && M.root().Pads); }
    function settings() { return M.root().Main.Settings; }
    function shown(el) { return !!el && el.getClientRects().length > 0; }
    function canvas() { return document.querySelector(".pv-stage canvas"); }
    function button(words) {
        return Array.prototype.filter.call(document.querySelectorAll(".model-corner-tools button"), function (b) { return b.textContent === words && shown(b); })[0];
    }
    async function click(at) {
        await B.mouse("mouseMoved", at[0], at[1], 0);
        await B.mouse("mousePressed", at[0], at[1], 1);
        await B.mouse("mouseReleased", at[0], at[1], 0);
        await B.sleep(300);
    }
    // What the page asks to record while act runs.
    async function asked(act) {
        var heard = B.asks(["ControllerElementRecordRequested"]);
        try { await act(); await B.sleep(300); } finally { heard.stop(); }
        return heard.got.map(function (g) { return g.arg; });
    }
    // Whether a control is at a place, by the hand the pointer takes over one
    // (updateHoverHighlight). The run makes these many moves itself. The
    // clicks and the finger are the browser's.
    function over(x, y) {
        canvas().dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true, pointerType: "mouse", pointerId: 1 }));
        return canvas().style.cursor === "pointer";
    }
    function overControls() {
        var r = canvas().getBoundingClientRect(), hit = {};
        for (var y = r.top + 6; y < r.bottom; y += 12) for (var x = r.left + 6; x < r.right; x += 12)
            if (document.elementFromPoint(x, y) === canvas() && over(x, y)) hit[Math.round(x) + "," + Math.round(y)] = [x, y];
        over(r.left + 2, r.bottom - 2);
        return hit;
    }
    // A place on one of the four buttons on the right, with nine pixels of it
    // on every side, so a slip stays on it.
    function onButton() {
        var r = canvas().getBoundingClientRect(), best = null, midX = r.left + r.width * 0.65, midY = r.top + r.height * 0.55;
        for (var y = midY - r.height * 0.2; y < midY + r.height * 0.2; y += 5) for (var x = midX - r.height * 0.3; x < midX + r.height * 0.3; x += 5) {
            var far = Math.hypot(x - midX, y - midY), room = !best || far < best.far;
            for (var i = 0; i < 8 && room; i++) room = over(x + 9 * Math.cos(i * Math.PI / 4), y + 9 * Math.sin(i * Math.PI / 4));
            if (room && over(x, y)) best = { at: [x, y], far: far };
        }
        over(r.left + 2, r.bottom - 2);
        check(best, "no button has room for a finger");
        return best.at;
    }
    function apart(a, b) {
        return Object.keys(a).filter(function (k) { return !b[k]; }).length + Object.keys(b).filter(function (k) { return !a[k]; }).length;
    }

    try {
        B.deadline((window.__boxClick || {}).limitMs || 120000);
        await B.waitFor(function () { return M.root() && M.root().Main && M.root().Main.Settings; }, 20000, "the graph");
        check(!pads().length, "the box lists a controller, and this run makes its own");
        window.BoxShell.expectMove(false);
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return pads().length === 1 && list(pads()[0].Mappings).length; }, 15000, "the controller");
        location.hash = "#/pad/1";
        if (settings().Use2DControllerView === true) {
            B.click(await B.waitFor(function () { var t = document.querySelector(".pv-toggle"); return shown(t) && t; }, 20000, "the 2D/3D button"), "the 2D/3D button");
            flat = true;
        }
        await B.waitFor(function () { return shown(canvas()) && button("Reset View"); }, 30000, "the 3D picture");
        await B.viewSize(1600, 1400);
        await B.sleep(1500);

        // The bar of a picked row makes the picture lower, so one is picked
        // before the places are read.
        B.step("a place on a button");
        await click(onButton());
        await B.waitFor(function () { return shown(document.querySelector(".pv-bar")); }, 5000, "the bar of the picked row");
        await B.sleep(500);
        var rest = overControls(), at = onButton(), want = await asked(function () { return click(at); });
        check(want.length === 1 && /^Button/.test(want[0]), "a click asked for " + (want.join(", ") || "nothing") + ", not for a button");
        want = want[0];
        check(apart(rest, overControls()) === 0, "a second click moved the picture");
        out.notes.push(Object.keys(rest).length + " places of the grid are over a control, and the mouse picks " + want + " at one of them");

        B.step("the finger");
        await B.touchScreen(true);
        touching = true;
        var tap = await asked(function () { return B.touchDrag([at]); });
        check(tap.join() === want, "a tap asked for " + (tap.join(", ") || "nothing") + ", not " + want);
        var slip = await asked(function () { return B.touchDrag([at, [at[0] + 6, at[1]]]); });
        check(slip.join() === want, "a tap that slipped six pixels asked for " + (slip.join(", ") || "nothing") + ", not " + want);
        B.click(button("Reset View"), "Reset View");
        await B.sleep(400);
        check(apart(rest, overControls()) === 0, "Reset View did not put the model back after the slip");
        out.notes.push("a tap, and one that slipped six pixels, asked for " + want + " once each");

        var turned = [];
        for (var d = 0; d < 2; d++) {
            var far = [12, 120][d], none = await asked(function () { return B.touchDrag([at, [at[0] + far, at[1]]]); });
            check(!none.length, "a finger that moved " + far + " pixels asked for " + none.join(", "));
            var now = apart(rest, overControls());
            check(now > 0, "a finger that moved " + far + " pixels did not turn the model");
            turned.push(far + " pixels changed " + now + " places");
            B.click(button("Reset View"), "Reset View");
            await B.sleep(400);
            check(apart(rest, overControls()) === 0, "Reset View did not put the model back after " + far + " pixels");
        }
        out.notes.push("moves asked for nothing and turned the model: " + turned.join(", "));
        tap = await asked(function () { return B.touchDrag([at]); });
        check(tap.join() === want, "a tap after Reset View asked for " + (tap.join(", ") || "nothing") + ", not " + want);
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (touching) await B.touchScreen(false);
            await B.viewSize();
            if (flat) B.click(document.querySelector(".pv-toggle"), "the 2D/3D button");
            if (pads().length) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: pads()[0].PadIndex });
                await B.waitFor(function () { return !pads().length; }, 10000, "the controller's delete");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
