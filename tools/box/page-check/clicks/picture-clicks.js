// Clicks the controls of the pictures the page draws itself: the 2D view
// (web/flat-preview.js, ControllerModel2DView.xaml.cs 433-1275), the raw
// picture of a custom Extended slot (web/schematic.js,
// ControllerSchematicView.xaml.cs 270-816) and the Keyboard + Mouse picture
// (web/kbm-preview.js, KBMPreviewView.xaml.cs 237-1049 at 068605b91). The run makes each
// controller with no device, as Add a Controller's tiles make one, with the
// real mouse over the pictures, and deletes each at its end. args.part takes
// one part alone: flat, touch, valve, turned, raw or kbm. What it checks:
// - The control under the pointer shows it: a button its press art at 0.4, a
//   trigger its whole art, a stick the half or the middle a click would take,
//   which lies on the cap and moves with it, a touchpad its click, a raw
//   control its edge and a direction its arrow, a key its edge.
// - A click asks once to record, for the row the control stands for, a stick's
//   middle, halves and ends included. The bar names the row, and the ring
//   stands around the control.
// - Leaving a control puts its art back at rest.
// - The control whose row records flashes, on and off, and rests after.
// - A finger on a touchpad shows its dot, inside the pad. On the pads of the
//   2026 Steam Controller, which lie at an angle, it runs along their edges,
//   and a finger in a corner stands in the pad's corner.
// - What a slot sends lights on the Keyboard + Mouse picture.
// - A click on the picture beside its controls lets go of the pick.
// The recordings, the touches and the keys sent are change messages handed to
// the page alone, so the box starts nothing for them. The notes give counts
// and yes or no.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, padId = null, slot = -1, wasFlat = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
    function one(sel) { return document.querySelector(sel); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function P() { return M.byId(padId); }
    function settings() { return M.root().Main.Settings; }
    function fail(text) { throw new Error(text); }
    function tell(prop, value) { M.receive({ op: "change", id: padId, prop: prop, value: value }); }
    function rowOf(target) { return list(P().Mappings).filter(function (m) { return m && m.TargetSettingName === target; })[0] || null; }

    // A controller of a type with no device, on its page.
    async function make(type, preset) {
        B.step("making a controller");
        var had = S.navItems().length;
        M.invoke(M.root(), "CreateController", { Type: type, Device: null });
        await B.waitFor(function () { return S.navItems().length === had + 1; }, 10000, "the new controller in the sidebar");
        slot = S.navItems().map(function (n) { return n.PadIndex; }).sort(function (a, b) { return b - a; })[0];
        var pad = await B.waitFor(function () { var p = S.padOf(slot); return p && p.OutputType === type && list(p.Mappings).length && p; }, 15000, "the new controller's rows");
        padId = pad.$id;
        location.hash = "#/pad/" + (slot + 1);
        await B.waitFor(function () { return shown(one(".pv-stage")); }, 15000, "the picture");
        if (preset !== undefined) {
            M.set(P(), "ProfileId", preset);
            await B.waitFor(function () { return (P().ProfileId || "") === preset; }, 10000, "the preset");
        }
    }

    async function drop() {
        if (slot < 0) return;
        var had = S.navItems().length, gone = slot;
        slot = -1;
        M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: gone });
        await B.waitFor(function () { return S.navItems().length === had - 1; }, 10000, "the controller's delete");
    }

    // The flat picture, by its button where the model shows.
    async function flat() {
        if (wasFlat === null) wasFlat = settings().Use2DControllerView === true;
        if (settings().Use2DControllerView !== true) {
            B.click(await B.waitFor(function () { var t = one(".pv-toggle"); return shown(t) && t; }, 20000, "the 2D/3D button"), "the 2D/3D button");
            await B.waitFor(function () { return settings().Use2DControllerView === true; }, 6000, "the flat picture chosen");
        }
        await B.waitFor(function () { return all(".pv-stage .flat-pick").length > 0; }, 20000, "the flat picture's controls");
        // The art loads after the outlines, and the picture settles with it.
        await B.waitFor(function () { return all(".pv-stage .pf-pad img").every(function (i) { return i.complete && i.naturalWidth > 0; }); }, 20000, "the drawing's art");
        await B.sleep(300);
    }

    // A place on a shape where a person's pointer meets the shape itself, the
    // one nearest to a wanted place, in the shape's box from 0 to 1.
    function placeOn(shape, u, v, what) {
        var r = shape.getBoundingClientRect(), best = null;
        for (var i = 1; i < 24; i++) for (var j = 1; j < 24; j++) {
            var x = r.left + r.width * i / 24, y = r.top + r.height * j / 24;
            if (document.elementFromPoint(x, y) !== shape) continue;
            var far = Math.pow(i / 24 - u, 2) + Math.pow(j / 24 - v, 2);
            if (!best || far < best.far) best = { x: x, y: y, far: far };
        }
        return best || fail(what + " is nowhere under the pointer");
    }

    // Takes the pointer off the controls. clear() says that what it lit is
    // dark again, which takes the browser a frame, and longer on a busy
    // computer. The caller reports what stays lit.
    async function rest(clear) {
        var r = one(".pv-stage").getBoundingClientRect();
        await B.mouse("mouseMoved", r.left + 3, r.bottom - 3, 0);
        if (clear) await B.waitFor(clear, 2000, "the picture at rest").catch(function () { });
        else await B.sleep(40);
    }

    // Moves onto a control, looks, clicks, and checks what the page asks,
    // names and rings. look() returns what is wrong with what shows, or
    // nothing. The ring goes around the control, near(shape) or the shape.
    async function press(shape, at, want, look, what, ringed) {
        B.step(what);
        await rest();
        // The bar under the picture moves it, so a place is read at each use.
        var p = placeOn(shape, at[0], at[1], what);
        await B.mouse("mouseMoved", p.x, p.y, 0);
        await B.mouse("mouseMoved", p.x + 0.5, p.y, 0);
        var wrong = "";
        if (look) await B.waitFor(function () { wrong = look() || ""; return !wrong; }, 2000, "the pointer over " + what)
            .catch(function (e) { fail(e.message + ": " + wrong); });
        var heard = B.asks(["ControllerElementRecordRequested"]);
        await B.mouse("mousePressed", p.x, p.y, 1);
        await B.mouse("mouseReleased", p.x, p.y, 0);
        await B.waitFor(function () { return heard.got.length > 0; }, 3000, "a click on " + what + " to ask for a recording").catch(function (e) { heard.stop(); throw e; });
        await B.sleep(250);
        heard.stop();
        if (heard.got.length !== 1 || heard.got[0].arg !== want || heard.got[0].id !== padId)
            fail("a click on " + what + " asked for " + heard.got.map(function (g) { return g.arg; }).join(", ") + ", not " + want);
        var row = rowOf(want) || rowOf(want.replace(/Neg$/, ""));
        if (!row) fail("the controller has no row for " + want);
        // A control with several rows, as a stick's, has its own name in the
        // bar and a segment for each row, the picked one's checked.
        await B.waitFor(function () {
            var name = one(".pv-pickedname"), part = one('.pv-pickedtrack:not([hidden]) [aria-checked="true"]');
            return shown(name) && name.textContent && (part || name).textContent === String(row.BarLabel || "");
        }, 4000, "the bar naming " + what);
        await B.waitFor(function () {
            var line = one(".pv-ring-line");
            if (!line || line.hidden || !shown(line)) return false;
            var l = line.getBoundingClientRect(), c = (ringed || shape).getBoundingClientRect();
            return l.left <= c.left + 1 && l.top <= c.top + 1 && l.right >= c.right - 1 && l.bottom >= c.bottom - 1
                && l.width < c.width + 60 && l.height < c.height + 60;
        }, 4000, "the ring around " + what);
        // A slot with no device records nothing. One that did is stopped.
        if (P().CurrentRecordingTarget) {
            M.invoke(P(), "ControllerElementRecordRequested", P().CurrentRecordingTarget);
            await B.waitFor(function () { return !P().CurrentRecordingTarget; }, 4000, "the recording stopped");
        }
    }

    // The record flash: on and off by turns while a row records, and at rest
    // after. state() reads the control as 1 on, 0 off.
    async function flashes(target, state, what) {
        B.step(what + "'s flash");
        await rest();
        var seen = {};
        tell("CurrentRecordingTarget", target);
        try {
            await B.waitFor(function () { seen[state()] = true; return seen[0] && seen[1]; }, 3000, what + " to flash on and off");
        } finally { tell("CurrentRecordingTarget", null); }
        await B.waitFor(function () { return !state(); }, 2000, what + " at rest after its flash");
        await B.sleep(900);
        if (state()) fail(what + " still flashes");
    }

    async function letsGo() {
        B.step("a click beside the controls");
        await rest();
        var r = one(".pv-stage").getBoundingClientRect(), x = r.left + 3, y = r.bottom - 3;
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
        await B.waitFor(function () { return !shown(one(".pv-bar")) && one(".pv-ring-line").hidden; }, 4000, "the pick let go");
    }

    function pick(name) { return one('.pv-stage .flat-pick[data-target="' + name + '"]') || fail("the picture has no " + name); }

    // The art of a control in the flat drawing, found by where the drawing
    // puts it, since PadForge's drawing gives its pictures no names.
    async function drawingOf() {
        var pad = P(), folder = window.BoxModel3D.assetFolders(pad.ProfileId, pad.OutputType).name2D;
        var got = await Promise.all(["/api/layout?type=", "/api/hits?type="].map(function (u) {
            return fetch(u + encodeURIComponent(folder), { cache: "no-store", credentials: "same-origin" }).then(function (r) {
                return r.ok ? r.json() : fail(u + " answered " + r.status);
            });
        }));
        var layout = got[0], hits = got[1], by = {};
        list(layout.overlays).forEach(function (o) { by[o.target] = o; });
        var art = all(".pv-stage .pf-pad > img.pf-ov").filter(function (i) { return !i.classList.contains("pf-trigger-base"); });
        return {
            hits: hits, by: by, layout: layout,
            art: function (name) {
                var o = by[name];
                return art.filter(function (i) {
                    return Math.abs(parseFloat(i.style.left) - o.x / layout.baseWidth * 100) < 0.001 && Math.abs(parseFloat(i.style.top) - o.y / layout.baseHeight * 100) < 0.001
                        && i.src.slice(-o.image.length) === o.image;
                }).pop() || fail("the drawing has no art for " + name);
            }
        };
    }
    function strength(img) { return parseFloat(getComputedStyle(img).opacity); }

    // -- The 2D view of a wired Xbox 360 pad --
    async function flatPart() {
        await make("Xbox", "xbox-360-wired");
        await flat();
        var d = await drawingOf();
        var want = list(d.layout.overlays).filter(function (o) { return ["stickClick", "triggerBase", "decal"].indexOf(o.type) < 0; }).map(function (o) { return o.target; });
        var have = all(".pv-stage .flat-pick").map(function (p) { return p.getAttribute("data-target"); });
        if (have.join() !== want.join()) fail("the picture takes clicks on " + have.length + " controls, not " + want.length);
        var traced = Object.keys(d.hits.paths).length;
        if (traced < 14) fail("the box gave " + traced + " outlines");

        var a = d.art("ButtonA"), lt = d.art("LeftTrigger"), cap = all(".pv-stage .flat-cap")[0];
        await press(pick("ButtonA"), [0.5, 0.5], "ButtonA", function () { return Math.abs(strength(a) - 0.4) < 0.01 ? "" : "A's art at " + strength(a); }, "A");
        await rest(function () { return strength(a) === 0; });
        if (strength(a) !== 0) fail("A's art stays at " + strength(a) + " after the pointer");
        await press(pick("LeftTrigger"), [0.5, 0.5], "LeftTrigger", function () {
            return Math.abs(strength(lt) - 0.4) < 0.01 && getComputedStyle(lt).clipPath === "none" ? "" : "the trigger at " + strength(lt) + " and " + getComputedStyle(lt).clipPath;
        }, "the left trigger");
        await rest(function () { return /^inset\(100%/.test(getComputedStyle(lt).clipPath); });
        if (!/^inset\(100%/.test(getComputedStyle(lt).clipPath)) fail("the trigger's art stays after the pointer: " + getComputedStyle(lt).clipPath);

        // The stick: its middle is its button, a half an axis, and down is
        // the positive end.
        var ways = [["LeftThumbButton", 0.5, 0.5], ["LeftThumbAxisX", 0.85, 0.5], ["LeftThumbAxisXNeg", 0.15, 0.5], ["LeftThumbAxisY", 0.5, 0.85], ["LeftThumbAxisYNeg", 0.5, 0.15]];
        var clip = one(".pv-stage .flat-picks clipPath path"), shapes = {};
        for (var i = 0; i < ways.length; i++) {
            await press(pick("LeftThumbRing"), [ways[i][1], ways[i][2]], ways[i][0], function () { return cap.style.display === "none" ? "the cap is hidden" : ""; }, "the left stick (" + ways[i][0] + ")");
            shapes[clip.getAttribute("d")] = true;
        }
        if (Object.keys(shapes).length !== 5) fail("the stick showed " + Object.keys(shapes).length + " parts for 5 places");
        await rest(function () { return cap.style.display === "none"; });
        if (cap.style.display !== "none") fail("the stick's cap stays after the pointer");

        // The stick held over: the part moves as far as the cap does.
        B.step("the stick held over");
        var ring = d.art("LeftThumbRing");
        async function both() {
            await rest();
            var p = placeOn(pick("LeftThumbRing"), 0.5, 0.5, "the left stick");
            await B.mouse("mouseMoved", p.x, p.y, 0);
            await B.mouse("mouseMoved", p.x + 0.5, p.y, 0);
            await B.waitFor(function () { return cap.style.display !== "none"; }, 2000, "the left stick's part");
            return [ring, cap].map(function (e) { var r = e.getBoundingClientRect(); return [r.left, r.top]; });
        }
        var still = await both();
        tell("RawThumbLX", 32767);
        tell("RawThumbLY", -32767);
        await B.waitFor(function () { return ring.getBoundingClientRect().left > still[0][0] + 1; }, 3000, "the cap held over");
        var over = await both(), went = over.map(function (p, i) { return [p[0] - still[i][0], p[1] - still[i][1]]; });
        tell("RawThumbLX", 0);
        tell("RawThumbLY", 0);
        if (!(went[0][0] > 1 && went[0][1] > 1)) fail("the cap held right and down went " + went[0].map(function (v) { return v.toFixed(1); }).join(", "));
        if (Math.abs(went[0][0] - went[1][0]) > 0.6 || Math.abs(went[0][1] - went[1][1]) > 0.6)
            fail("the cap went " + went[0].map(function (v) { return v.toFixed(1); }).join(", ") + " and its part " + went[1].map(function (v) { return v.toFixed(1); }).join(", "));
        await rest(function () { return cap.style.display === "none"; });
        await press(pick("DPadUp"), [0.5, 0.4], "DPadUp", null, "the D-pad's up");

        await flashes("ButtonA", function () { return strength(a) > 0.5 ? 1 : 0; }, "A");
        await flashes("LeftTrigger", function () { return getComputedStyle(lt).clipPath === "none" ? 1 : 0; }, "the left trigger");
        await flashes("LeftThumbAxisXNeg", function () { return cap.style.display !== "none" ? 1 : 0; }, "the left stick");
        await letsGo();
        out.notes.push("2D view: " + have.length + " controls, " + traced + " outlines, 8 clicks asked for their rows, 5 parts of the stick, which move with its cap, 3 flashes");
        await drop();
    }

    // -- One touchpad: a DualSense --
    async function touchPart() {
        await make("PlayStation", "dualsense");
        await flat();
        var click = one(".pv-stage .flat-press"), dots = all(".pv-stage .flat-finger");
        if (!click || dots.length !== 2) fail("the picture has " + (click ? 1 : 0) + " touchpad click and " + dots.length + " dots");
        var on = function () { return click.style.display !== "none" ? +click.getAttribute("opacity") : 0; };
        await press(pick("Touchpad"), [0.5, 0.5], "TouchpadClick", function () { return Math.abs(on() - 0.4) < 0.01 ? "" : "the click at " + on(); }, "the touchpad");
        await rest(function () { return on() === 0; });
        if (on() !== 0) fail("the touchpad's click stays at " + on() + " after the pointer");
        await flashes("TouchpadClick", function () { return on() > 0.5 ? 1 : 0; }, "the touchpad's click");

        B.step("the fingers");
        [["TouchpadFinger0X", 0.25], ["TouchpadFinger0Y", 0.5], ["TouchpadFinger1X", 1], ["TouchpadFinger1Y", 1], ["TouchpadFinger0Down", true], ["TouchpadFinger1Down", true]]
            .forEach(function (c) { tell(c[0], c[1]); });
        await B.waitFor(function () { return dots.every(function (d) { return d.style.display !== "none" && shown(d); }); }, 3000, "both fingers' dots");
        var pad = pick("Touchpad").getBoundingClientRect();
        var mid = dots.map(function (d) { var r = d.getBoundingClientRect(); return [(r.left + r.width / 2 - pad.left) / pad.width, (r.top + r.height / 2 - pad.top) / pad.height]; });
        if (Math.abs(mid[0][0] - 0.25) > 0.02 || Math.abs(mid[0][1] - 0.5) > 0.02) fail("the first finger stands at " + mid[0].map(function (v) { return v.toFixed(3); }).join());
        if (mid.some(function (m) { return m[0] < -0.02 || m[0] > 1.02 || m[1] < -0.05 || m[1] > 1.05; })) fail("a finger stands off its pad");
        tell("TouchpadFinger0Down", false);
        tell("TouchpadFinger1Down", false);
        await B.waitFor(function () { return dots.every(function (d) { return d.style.display === "none"; }); }, 3000, "the dots gone");
        tell("TouchpadClickPressed", true);
        await B.waitFor(function () { return on() === 1; }, 3000, "the touchpad's click lit");
        tell("TouchpadClickPressed", false);
        await B.waitFor(function () { return on() === 0; }, 3000, "the touchpad's click dark");
        out.notes.push("touchpad: its click asked for its row, flashed, lit and went dark, and two fingers showed, the second pulled onto the pad at " + mid[1].map(function (v) { return v.toFixed(2); }).join());
        await drop();
    }

    // -- Two pads, on the raw surface: a Steam Deck --
    async function valvePart() {
        await make("Extended", "steam-deck");
        await flat();
        var d = await drawingOf(), map = window.BoxNintendoMap;
        for (var i = 0; i < 2; i++) {
            var side = ["Left", "Right"][i], art = d.art(side + "TouchpadClick"), raw = map.toRaw(side + "TouchpadClick", P().ProfileId);
            if (!/^Raw/.test(String(raw))) fail("the map gives no raw row for the " + side + " pad's click");
            await press(pick(side + "Touchpad"), [0.5, 0.5], raw, function () { return Math.abs(strength(art) - 0.4) < 0.01 ? "" : "its click's art at " + strength(art); }, "the " + side.toLowerCase() + " pad");
            await rest(function () { return strength(art) === 0; });
            if (strength(art) !== 0) fail("the " + side + " pad's click stays after the pointer");
        }
        var paddle = map.toRaw("ButtonA", P().ProfileId), a = d.art("ButtonA");
        await flashes(paddle, function () { return strength(a) > 0.5 ? 1 : 0; }, "A by its raw row");
        out.notes.push("two pads: each pad's click asked for its raw row, and A flashed by its raw row");
        await drop();
    }

    // -- Two pads that lie at an angle: a 2026 Steam Controller --
    async function turnedPart() {
        await make("Extended", "steam-controller-2");
        await flat();
        var d = await drawingOf(), dots = all(".pv-stage .flat-finger"), near = 0, corners = 0;
        function told(i, x, y) { tell("TouchpadFinger" + i + "X", x); tell("TouchpadFinger" + i + "Y", y); }
        function dotAt(i) { return { x: +dots[i].getAttribute("cx"), y: +dots[i].getAttribute("cy") }; }
        B.step("the fingers on the pads at an angle");
        for (var i = 0; i < 2; i++) {
            var side = ["Left", "Right"][i], pad = list(d.layout.overlays).filter(function (o) { return o.target === side + "Touchpad"; })[0], frame = pad && pad.frame;
            if (!frame || !(Math.abs(frame.angle) > 5)) fail("the layout gives the " + side.toLowerCase() + " pad no turn");
            if (!(i ? frame.angle < 0 : frame.angle > 0)) fail("the " + side.toLowerCase() + " pad is turned by " + frame.angle);
            // The browser's own turn about the pad's middle.
            var place = new DOMMatrix().translate(frame.cx, frame.cy).rotate(frame.angle).scale(frame.w, frame.h).translate(-0.5, -0.5);
            tell("TouchpadFinger" + i + "Down", true);
            var inner = [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.5, 0.15], [0.5, 0.85], [0.3, 0.3], [0.7, 0.7]];
            for (var k = 0; k < inner.length; k++) {
                var want = place.transformPoint({ x: inner[k][0], y: inner[k][1] });
                told(i, inner[k][0], inner[k][1]);
                await B.waitFor(function () { var p = dotAt(i); return shown(dots[i]) && Math.hypot(p.x - want.x, p.y - want.y) < 1.5; }, 3000,
                    "the " + side.toLowerCase() + " pad's finger at " + inner[k].join() + ", " + Math.round(want.x) + "," + Math.round(want.y) + " in the drawing");
                near++;
            }
            // A corner of the reading is off the rounded pad, and the dot is
            // pulled toward the middle until it stands on it.
            for (k = 0; k < 4; k++) {
                var u = k % 2, v = k >> 1, corner = place.transformPoint({ x: u, y: v }), shape = pick(side + "Touchpad"), edge = 12;
                told(i, u, v);
                await B.sleep(200);
                var p = dotAt(i), off = Math.hypot(p.x - corner.x, p.y - corner.y);
                var on = [[0, 0], [edge, 0], [-edge, 0], [0, edge], [0, -edge]].some(function (o) { return shape.isPointInFill(new DOMPoint(p.x + o[0], p.y + o[1])); });
                if (!on) fail("the " + side.toLowerCase() + " pad's finger at " + u + "," + v + " stands off the pad");
                if (off > 0.2 * frame.w) fail("the " + side.toLowerCase() + " pad's finger at " + u + "," + v + " stands " + Math.round(off) + " from that corner");
                corners++;
            }
            tell("TouchpadFinger" + i + "Down", false);
        }
        await B.waitFor(function () { return dots.every(function (e) { return e.style.display === "none"; }); }, 3000, "the dots gone");
        out.notes.push("two pads at an angle: " + near + " places along their edges and " + corners + " corners stand where the pad's turn puts them");
        await drop();
    }

    // -- The raw picture --
    async function rawPart() {
        await make("Extended");
        if (!one(".pv-stage .rig-pick")) {
            M.set(P(), "ProfileId", "");
            await B.waitFor(function () { return one(".pv-stage .rig-pick"); }, 10000, "the raw picture");
        }
        var c = P().ExtendedConfig, picks = all(".pv-stage .rig-pick");
        var n = [c.ThumbstickCount, c.TriggerCount, c.PovCount, c.ButtonCount];
        if (picks.length !== n[0] + n[1] + n[2] + n[3]) fail("the picture has " + picks.length + " controls for " + n.join(", "));
        if (!n[0] || !n[1] || !n[2] || !n[3]) fail("the slot starts with " + n.join(", ") + " sticks, triggers, hats and buttons");
        var stick = picks[0], trigger = picks[n[0]], hat = picks[n[0] + n[1]], button = picks[n[0] + n[1] + n[2]], last = picks[picks.length - 1];
        function lit(shape, arrow) {
            return function () {
                if (!shape.classList.contains("hover")) return "no edge";
                return !arrow || all(".pv-stage .rig-arrow.hover, .pv-stage .rig-turn.hover").some(shown) ? "" : "no arrow";
            };
        }
        var today = [[stick, [0.85, 0.5], "RawAxis0", true, "the stick's right"], [stick, [0.15, 0.5], "RawAxis0Neg", true, "the stick's left"],
            [stick, [0.5, 0.85], "RawAxis1", true, "the stick's down"], [stick, [0.5, 0.15], "RawAxis1Neg", true, "the stick's up"],
            [trigger, [0.5, 0.5], "RawAxis2", false, "the trigger"], [hat, [0.5, 0.15], "RawPov0Up", true, "the hat's up"], [hat, [0.85, 0.5], "RawPov0Right", true, "the hat's right"],
            [hat, [0.5, 0.85], "RawPov0Down", true, "the hat's down"], [hat, [0.15, 0.5], "RawPov0Left", true, "the hat's left"],
            [button, [0.3, 0.3], "RawBtn0", false, "the first button"], [last, [0.3, 0.3], "RawBtn" + (n[3] - 1), false, "the last button"]];
        for (var i = 0; i < today.length; i++) await press(today[i][0], today[i][1], today[i][2], lit(today[i][0], today[i][3]), today[i][4]);
        var pointed = function () { return all(".pv-stage .rig-pick.hover").length > 0 || all(".pv-stage .rig-arrow, .pv-stage .rig-turn").some(shown); };
        await rest(function () { return !pointed(); });
        if (pointed()) fail("a control still shows the pointer");
        await flashes("RawBtn0", function () { return button.classList.contains("flash") ? 1 : 0; }, "the first button");
        await flashes("RawAxis2", function () { return trigger.classList.contains("flash") ? 1 : 0; }, "the trigger");
        await flashes("RawPov0Left", function () { return all(".pv-stage .rig-arrow.flash").some(shown) ? 1 : 0; }, "the hat's left");
        await letsGo();
        out.notes.push("raw picture: " + n.join(", ") + " sticks, triggers, hats and buttons, " + today.length + " clicks asked for their rows, 3 flashes");
        await drop();
    }

    // -- Keyboard + Mouse --
    async function kbmPart() {
        await make("KeyboardMouse");
        await B.waitFor(function () { return shown(one(".pv-stage .kbm-view")); }, 15000, "the keyboard and mouse picture");
        await B.sleep(400);
        var board = P().KbmPicture.Board, keys = all(".kbm-board .kbm-key"), live = all(".kbm-board .kbm-key.live");
        if (keys.length !== list(board.Keys).length || live.length !== list(board.Keys).filter(function (k) { return k.Live; }).length || live.length < 80)
            fail("the board draws " + keys.length + " keys, " + live.length + " of them live, for " + list(board.Keys).length);
        function keyOf(target) {
            var at = -1;
            list(board.Keys).forEach(function (k, i) { if (at < 0 && k.Live && k.Target === target) at = i; });
            return at < 0 ? fail("the board has no live " + target) : keys[at].querySelector(".kbm-cap");
        }
        // A key's words lie over its cap, so the pointer meets either.
        var edge = one(".kbm-board .kbm-edge");
        async function key(target, what) {
            var k = keyOf(target);
            await press(k, [0.2, 0.75], target, function () {
                var e = edge.getBoundingClientRect(), r = k.getBoundingClientRect();
                return shown(edge) && e.left >= r.left - 1 && e.right <= r.right + 1 && e.top >= r.top - 1 && e.bottom <= r.bottom + 1 ? "" : "no edge on the key";
            }, what);
        }
        await key("KbmKey41", "the A key");
        await key("KbmKeyA0", "the left Shift key");
        await rest(function () { return !shown(edge); });
        if (shown(edge)) fail("a key's edge stays after the pointer");
        var lights = all(".kbm-board .kbm-hit"), dots = all(".kbm-board .kbm-light");
        if (dots.length !== list(board.Lights).length) fail("the board draws " + dots.length + " lights for " + list(board.Lights).length);
        if (lights.length) await press(lights[0], [0.5, 0.5], list(board.Lights).filter(function (l) { return l.Live; })[0].Target,
            function () { return dots.some(function (d) { return d.classList.contains("hover"); }) ? "" : "no edge on the light"; }, "the first lock light",
            keyOf(list(board.Lights).filter(function (l) { return l.Live; })[0].Target));

        // The mouse: its buttons in the glyph's order, the wheel's two ways
        // and the ring's four.
        var hits = all(".kbm-mouse .dm-hit.live"), washes = all(".kbm-mouse .dm-wash"), arrows = all(".kbm-mouse .dm-arrow.live"), ring = one(".kbm-mouse .dm-ring.live"), way = one(".kbm-mouse .kbm-way");
        if (hits.length < 3 || arrows.length < 2 || !ring) fail("the mouse has " + hits.length + " live buttons and " + arrows.length + " arrows");
        var wash = function () { return washes.some(shown) ? "" : "no wash"; };
        await press(hits[0], [0.5, 0.6], "KbmMBtn0", wash, "the mouse's left button");
        await press(hits[1], [0.5, 0.6], "KbmMBtn1", wash, "the mouse's right button");
        await press(hits[2], [0.5, 0.5], "KbmMBtn2", wash, "the wheel's press");
        await press(arrows[0], [0.5, 0.7], "KbmScroll", function () { return arrows[0].classList.contains("hover") ? "" : "no light on the arrow"; }, "the wheel's up", hits[2]);
        await press(arrows[1], [0.5, 0.3], "KbmScrollNeg", function () { return arrows[1].classList.contains("hover") ? "" : "no light on the arrow"; }, "the wheel's down", hits[2]);
        var moves = [["KbmMouseX", 0.8, 0.5], ["KbmMouseXNeg", 0.2, 0.5], ["KbmMouseY", 0.5, 0.2], ["KbmMouseYNeg", 0.5, 0.8]];
        for (var i = 0; i < moves.length; i++) await press(ring, [moves[i][1], moves[i][2]], moves[i][0], function () { return shown(way) ? "" : "no arrow in the ring"; }, "the mouse's movement (" + moves[i][0] + ")");
        await rest(function () { return !washes.some(shown) && !shown(way); });
        if (washes.some(shown) || shown(way)) fail("the mouse still shows the pointer");

        var shift = keyOf("KbmKeyA0");
        await flashes("KbmKeyA0", function () { return shift.classList.contains("flash") ? 1 : 0; }, "the left Shift key");
        await flashes("KbmMouseXNeg", function () { return shown(way) ? 1 : 0; }, "the mouse's movement");

        // What the slot sends.
        B.step("what the slot sends");
        var pic = P().KbmPicture, resting = pic.Shown, dot = one(".kbm-mouse .dm-dot"), x0 = +dot.getAttribute("cx");
        function send(v) { M.receive({ op: "change", id: pic.$id, prop: "Shown", value: v }); }
        send({ Keys: [0xA0], Buttons: 1, X: 0.5, Y: 0, Scroll: 1, Tilt: 0, Lights: 2 });
        await B.waitFor(function () {
            return shift.classList.contains("on") && all(".kbm-board .kbm-cap.on").length === 1 && +dot.getAttribute("cx") > x0 + 2 && dot.classList.contains("on")
                && arrows[0].classList.contains("on") && dots.filter(function (d) { return d.classList.contains("on"); }).length === (dots.length ? 1 : 0);
        }, 3000, "Shift, the left button, the movement, the wheel and one light lit");
        send(resting || { Keys: [], Buttons: 0, X: 0, Y: 0, Scroll: 0, Tilt: 0, Lights: -1 });
        await B.waitFor(function () { return !all(".kbm-view .on").length && Math.abs(+dot.getAttribute("cx") - x0) < 0.01; }, 3000, "the picture dark again");
        await letsGo();
        out.notes.push("keyboard and mouse: " + keys.length + " keys, " + live.length + " live, " + dots.length + " lights, " + hits.length + " mouse buttons, " + arrows.length
            + " wheel arrows, " + (11 + (lights.length ? 1 : 0)) + " clicks asked for their rows, 2 flashes, and what the slot sends lit and went out");
        await drop();
    }

    var PARTS = { flat: flatPart, touch: touchPart, valve: valvePart, turned: turnedPart, raw: rawPart, kbm: kbmPart };
    try {
        if (!B || !M || !S || !window.BoxModel3D || !window.BoxNintendoMap) fail("the kit, the page's model, the shell, the models or the Nintendo map is missing");
        B.deadline(args.limitMs || 250000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (window.BoxShell.expectMove) window.BoxShell.expectMove(false);
        var run = args.part ? [args.part] : Object.keys(PARTS);
        for (var k = 0; k < run.length; k++) {
            if (!PARTS[run[k]]) fail("no part " + run[k]);
            try { await PARTS[run[k]](); } catch (e) { throw new Error(run[k] + ": " + (e && e.message || e)); }
        }
        out.records.push({ line: 3590, check: "the pictures the page draws take clicks: the parts run were " + run.join(", ") + ". The control under the pointer showed it, each click asked once to record "
            + "for the control's own row, the bar named the row and the ring stood around the control, the control whose row records flashed, and a click beside the controls let go of the pick" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (padId && P()) tell("CurrentRecordingTarget", null);
            await drop();
            if (wasFlat === false && settings().Use2DControllerView === true) {
                M.set(settings(), "Use2DControllerView", false);
                await B.waitFor(function () { return settings().Use2DControllerView === false; }, 6000, "the 3D view back");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
