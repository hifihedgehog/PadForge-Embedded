// Checks how the controller page's picture gets over a load that fails and a
// graphics context the browser takes away (viewer3d.js, onFailed and
// onRestored, and pages/pad-mappings.js, View.tryAgain). The run makes an Xbox
// controller with no device and deletes it at the end. The failures are made in
// the page alone: its requests for a model or a layout are answered with an
// error, and the context goes by WEBGL_lose_context. args.part takes one part
// alone: once, twice, other, lost, gone, layout or race. What it checks:
// - once: a model whose first request fails is drawn after a second try.
// - twice: a model that fails twice gives way to the flat picture, with its
//   2D/3D button and its ring, and that button tries the model again.
// - other: over another preset's model, picked while the flat picture stood in,
//   the first press on that button shows the flat picture.
// - lost: a context lost and given back brings the model back.
// - gone: a context lost and not given back does too, after a moment.
// - layout: a flat picture whose layout fails once is drawn after a second try.
// - race: of two colorways picked in a row, the second one's textures stay,
//   though the first one's are decoded last.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ControllerModelView.xaml");
    var startHash = location.hash, padId = null, slot = -1, was2D = null;

    // The drawing calls and the pictures taken, for each canvas.
    var calls = new WeakMap(), taken = new WeakMap(), decoded = new WeakMap();
    var proto = WebGL2RenderingContext.prototype, drawElements = proto.drawElements, texImage2D = proto.texImage2D;
    proto.drawElements = function () {
        if (!this.isContextLost()) calls.set(this.canvas, (calls.get(this.canvas) || 0) + 1);
        return drawElements.apply(this, arguments);
    };
    proto.texImage2D = function () {
        taken.set(this.canvas, (taken.get(this.canvas) || []).concat(decoded.get(arguments[5])));
        return texImage2D.apply(this, arguments);
    };
    var bitmap = window.createImageBitmap, wait = function () { return { name: "", ms: 0 }; };
    window.createImageBitmap = function () {
        var w = wait();
        return bitmap.apply(window, arguments).then(async function (b) {
            decoded.set(b, w.name);
            if (w.ms) await B.sleep(w.ms);
            return b;
        });
    };
    var realFetch = window.fetch, refuse = 0, refused = 0;
    window.fetch = function (url) {
        if (refuse > 0 && /^\/models\/(?!index|appearances)/.test(String(url))) {
            refuse--;
            refused++;
            return Promise.resolve(new Response("", { status: 503 }));
        }
        return realFetch.apply(window, arguments);
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function one(sel) { return document.querySelector(sel); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function P() { return M.byId(padId); }
    function settings() { return M.root().Main.Settings; }
    function fail(text) { throw new Error(text); }
    function canvas() { return one(".pv-stage canvas"); }
    function model() { var c = canvas(); return c && (calls.get(c) || 0) > 0 && !c.getContext("webgl2").isContextLost() ? c : null; }
    function flat() { return one(".pv-stage .pf-pad img"); }

    async function preset(id) {
        M.set(P(), "ProfileId", id);
        await B.waitFor(function () { return P().ProfileId === id; }, 10000, "the preset " + id);
    }
    async function mode(flatOne) {
        if (was2D === null) was2D = settings().Use2DControllerView === true;
        if ((settings().Use2DControllerView === true) === flatOne) return;
        M.set(settings(), "Use2DControllerView", flatOne);
        await B.waitFor(function () { return (settings().Use2DControllerView === true) === flatOne; }, 6000, "the 2D/3D setting");
    }

    // A colorway of the Xbox Series model, by its place in the list.
    var xs = null;
    async function pick(i) {
        if (!xs) xs = (await (await realFetch("/models/appearances.json", { credentials: "same-origin" })).json()).XboxSeries;
        M.invoke(P(), "AppearancePicker_SelectionChanged", { family: "XboxSeries", id: xs.ids[i] });
        await B.waitFor(function () { return String(P().Model3DAppearances).indexOf("XboxSeries=" + xs.ids[i]) >= 0; }, 6000, "the pick");
    }

    async function make() {
        var had = S.navItems().length;
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return S.navItems().length === had + 1; }, 10000, "the new controller in the sidebar");
        slot = S.navItems().map(function (n) { return n.PadIndex; }).sort(function (a, b) { return b - a; })[0];
        var pad = await B.waitFor(function () { var p = S.padOf(slot); return p && p.OutputType === "Xbox" && list(p.Mappings).length && p; }, 15000, "the new controller's rows");
        padId = pad.$id;
        await mode(false);
        location.hash = "#/pad/" + (slot + 1);
        await B.waitFor(model, 30000, "the first model");
    }

    var PARTS = {
        once: async function () {
            refuse = 1; refused = 0;
            await preset("xbox-360-wired");
            await B.waitFor(function () { return refused === 1; }, 5000, "the refused request");
            await B.waitFor(model, 20000, "the model after a refused request");
        },
        twice: async function () {
            await preset("xbox-series-xs-bt");
            await B.waitFor(model, 20000, "the Xbox Series model");
            refuse = 2; refused = 0;
            await pick(3);
            await B.waitFor(function () { return refused === 2; }, 15000, "two refused requests");
            await B.waitFor(flat, 8000, "the flat picture in the model's place");
            var button = one(".pv-stage .pv-toggle");
            if (!shown(button)) fail("the flat picture has no 2D/3D button");
            if (!one(".pv-stage .pv-ring-layer")) fail("the flat picture has no ring");
            await B.sleep(500);
            if (canvas()) fail("the flat picture did not stay");
            B.click(button, "the 2D/3D button");
            await B.waitFor(model, 20000, "the model by the button");
            if (settings().Use2DControllerView === true) fail("the button that tried the model again changed the setting");
        },
        other: async function () {
            await preset("xbox-series-xs-bt");
            await B.waitFor(model, 20000, "the Xbox Series model");
            refuse = 2;
            await pick(4);
            await B.waitFor(flat, 20000, "the flat picture in the model's place");
            await preset("xbox-360-wired");
            await B.waitFor(model, 20000, "the other preset's model");
            try {
                B.click(one(".pv-stage .pv-toggle"), "the 2D/3D button");
                await B.waitFor(function () { return settings().Use2DControllerView === true && flat(); }, 6000, "the flat picture at the first press");
            } finally {
                await mode(false);
            }
        },
        lost: async function () {
            var c = await B.waitFor(model, 20000, "a model"), lose = c.getContext("webgl2").getExtension("WEBGL_lose_context");
            var from = performance.now();
            lose.loseContext();
            await B.sleep(100);
            lose.restoreContext();
            await B.waitFor(function () { var m = model(); return m && m !== c; }, 15000, "the model after the context came back");
            if (performance.now() - from > 1900) fail("the model came back by the clock and not with the context");
        },
        gone: async function () {
            var c = await B.waitFor(model, 20000, "a model");
            c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
            await B.waitFor(function () { var m = model(); return m && m !== c; }, 15000, "the model after a context that stayed away");
        },
        layout: async function () {
            await mode(false);
            var open = XMLHttpRequest.prototype.open, left = 1;
            XMLHttpRequest.prototype.open = function (verb, url) {
                if (left > 0 && String(url).indexOf("/api/layout") === 0) {
                    left--;
                    arguments[1] = "/api/no-such-layout";
                }
                return open.apply(this, arguments);
            };
            try {
                await mode(true);
                await B.waitFor(function () { return left === 0; }, 5000, "the refused layout");
                await B.waitFor(flat, 8000, "the flat picture after a refused layout");
            } finally {
                XMLHttpRequest.prototype.open = open;
                await mode(false);
            }
        },
        race: async function () {
            await preset("xbox-series-xs-bt");
            var c = await B.waitFor(model, 20000, "the Xbox Series model");
            async function pickAndDraw(i) {
                var name = "in turn " + i;
                wait = function () { return { name: name, ms: 0 }; };
                await pick(i);
                await B.waitFor(function () { return (taken.get(c) || []).indexOf(name) >= 0; }, 20000, "a colorway's textures");
            }
            // Both bundles in the page's hands, then the two picks.
            await pickAndDraw(1);
            await pickAndDraw(2);
            await pickAndDraw(0);
            var at = (taken.get(c) || []).length;
            wait = function () { return { name: "first", ms: 1500 }; };
            await pick(1);
            await B.sleep(200);
            wait = function () { return { name: "second", ms: 0 }; };
            await pick(2);
            await B.sleep(4000);
            var got = (taken.get(c) || []).slice(at);
            if (got.indexOf("second") < 0) fail("the second pick's textures were not taken");
            if (got[got.length - 1] !== "second") fail("the first pick's textures went over the second's");
        }
    };

    try {
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (S.expectMove) S.expectMove(false);
        await make();
        var run = args.part ? [args.part] : Object.keys(PARTS), wrong = [];
        for (var k = 0; k < run.length; k++) {
            B.step(run[k]);
            refuse = 0;
            try { await PARTS[run[k]](); out.notes.push(run[k] + ": yes"); }
            catch (e) { wrong.push(run[k] + ": " + (e && e.message || e)); }
        }
        if (wrong.length) fail(wrong.join("; "));
        out.records.push({ line: 1, check: "the picture came back after a load that failed and a lost graphics context: " + run.join(", ") });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (slot >= 0) {
                var had = S.navItems().length;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: slot });
                await B.waitFor(function () { return S.navItems().length === had - 1; }, 10000, "the controller's delete");
            }
            if (was2D) await mode(true);
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
