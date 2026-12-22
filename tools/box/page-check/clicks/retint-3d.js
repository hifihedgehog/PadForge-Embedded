// Checks that the controller page's 3D view makes its glows again in the
// accent of a look put on while it shows (viewer3d.js onLook and
// retintAccentHighlights, ControllerModelBase.cs 637-659 and
// ControllerModelView.xaml.cs 152-159). The run opens the first
// controller's page in 3D, with the 2D/3D button put back after, and moves
// the pointer over a grid of points. A lit part's color is one only the
// frame with it lit hands to WebGL. It takes one point whose lit frame
// adds that color alone, and up to six, spread out, whose lit frame draws
// the accent. The color must be the look's accent under Dark, on a part
// held lit while the gallery's first starter goes on, and on the first
// point lit anew under the starter and again with no theme. Without the
// retint a part would take the material its model was built with, in the
// dark accent. Run it with no theme picked at the start and the settings
// copied first and put back after. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/ControllerModelView.xaml");
    var switched = false, settings = null, wasId = null, was = null;
    var proto = WebGL2RenderingContext.prototype, ownUniform = proto.uniform4fv, recording = null;
    function idOf(v) { return typeof v === "string" ? v : ""; }
    function view2D() { var r = M.root(), s = r && r.Main && r.Main.Settings; return !!(s && s.Use2DControllerView === true); }
    function frames(n) {
        return new Promise(function (resolve) {
            var k = 0;
            (function next() { if (++k > n) resolve(); else requestAnimationFrame(next); })();
        });
    }

    // Every opaque color the view hands to WebGL, as "r,g,b" bytes.
    proto.uniform4fv = function (loc, v) {
        if (recording && v && v.length === 4 && v[3] > 0.999)
            recording.push([0, 1, 2].map(function (k) { return Math.round(v[k] * 255); }).join(","));
        return ownUniform.apply(this, arguments);
    };
    async function record() {
        recording = [];
        await frames(5);
        var r = recording;
        recording = null;
        return r;
    }
    function accentTag() {
        var v = getComputedStyle(document.documentElement).getPropertyValue("--AccentFillColorDefaultBrush").trim();
        var m = /^#([0-9a-f]{6})/i.exec(v);
        if (!m) return null;
        var n = parseInt(m[1], 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(",");
    }
    function canvasOf() {
        return Array.prototype.filter.call(document.querySelectorAll("#pad-section-host canvas"), function (c) {
            return c.getClientRects().length > 0 && c.clientWidth > 100 && c.clientHeight > 100;
        })[0] || null;
    }
    function move(c, x, y) {
        var r = c.getBoundingClientRect();
        c.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: r.left + x, clientY: r.top + y, pointerType: "mouse", isPrimary: true }));
    }
    // The colors a frame with the part lit draws that one without it does
    // not, and the two frames' counts of colors handed over.
    async function lit(c, p) {
        // A pointer already over the part draws nothing new, so it leaves
        // first.
        move(c, 1, 1);
        await frames(3);
        move(c, p.x, p.y);
        var on = await record();
        move(c, 1, 1);
        var off = await record();
        var o = new Set(off);
        return { only: Array.from(new Set(on.filter(function (t) { return !o.has(t); }))), on: on.length, off: off.length };
    }

    try {
        B.deadline(170000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && r.Main.Settings && r.Look; }, 15000, "the box's settings and look");
        settings = M.root().Main.Settings;
        was = settings.SelectedThemeIndex;
        wasId = idOf(settings.SelectedThemeId);
        if (wasId) throw new Error("the run starts with no theme picked");
        if (M.root().Look.Theme !== "Dark") throw new Error("the run starts on Dark");
        if (location.hash !== "#/pad/1") location.hash = "#/pad/1";
        var toggle = await B.waitFor(function () { return document.querySelector(".pv-toggle"); }, 20000, "the 2D/3D button");
        if (view2D()) { B.click(toggle, "the 2D/3D button"); switched = true; }
        var c = await B.waitFor(canvasOf, 30000, "the 3D view's canvas");
        await B.sleep(3000);

        B.step("a point that lights a part");
        var dark = accentTag(), cands = [], found = null, tried = 0;
        out.notes.push("the dark accent read: " + (dark !== null));
        // found: a point whose lit frame adds only the part's color, for
        // the lit-anew steps. cands: points whose lit frame draws the
        // accent, at least 0.12 of the view apart, for the held step.
        for (var gy = 0.25; gy <= 0.8 && (cands.length < 6 || !found); gy += 0.05) {
            for (var gx = 0.15; gx <= 0.85 && (cands.length < 6 || !found); gx += 0.05) {
                var p = { x: c.clientWidth * gx, y: c.clientHeight * gy };
                move(c, p.x, p.y);
                await frames(2);
                if (c.style.cursor !== "pointer") continue;
                tried++;
                var r = await lit(c, p);
                if (!found && r.on === r.off && r.only.length === 1) found = { p: p, r: r };
                var apart = cands.every(function (q) {
                    return Math.abs(q.p.x - p.x) >= c.clientWidth * 0.12 || Math.abs(q.p.y - p.y) >= c.clientHeight * 0.12;
                });
                if (cands.length < 6 && apart && r.only.indexOf(dark) >= 0) cands.push({ p: p, r: r });
            }
        }
        out.notes.push("points that lit something: " + tried + ", taken for the held step: " + cands.length + ", one with only its own color: " + !!found);
        if (!found || !cands.length) throw new Error("no point lights a part in the accent with no mesh of its own");
        out.notes.push("Dark, the lit part's color is the accent: " + (found.r.only[0] === dark));
        if (found.r.only[0] !== dark) throw new Error("the lit part under Dark is not in the accent");

        B.step("a starter");
        var g = settings.ThemeGallery, gs = g && g.Shown;
        var starter = gs && Array.isArray(gs.Tiles) ? gs.Tiles.filter(function (t) { return t && idOf(t.Id); })[0] : null;
        if (!starter) throw new Error("the box's gallery shows no starter");
        var applied = false;
        window.addEventListener("padforge-look-applied", function () { applied = true; });
        // A part held lit while the look goes on is drawn in the new
        // material when its geometry holds the highlight itself
        // (ControllerModelBase.cs 654-655). A stick's ring and a bumper
        // glow in a material of their own (ModelGlow.cs 182-239),
        // which keeps the old accent until the part is lit again, in
        // PadForge as here. So each point is held lit across a look change
        // in turn, until one draws the new accent.
        var heldBy = -1;
        for (var k = 0; k < cands.length && heldBy < 0; k++) {
            move(c, 1, 1);
            await frames(3);
            move(c, cands[k].p.x, cands[k].p.y);
            await frames(3);
            applied = false;
            // Nothing draws a held part until the look asks, so the colors
            // recorded from here are the look's frames.
            recording = [];
            M.invoke(g, "Tiles_SelectionChanged", { StockIndex: starter.StockIndex, Id: starter.Id });
            await B.waitFor(function () { return idOf(settings.SelectedThemeId) === starter.Id && applied && accentTag() !== dark; }, 10000, "the starter's look");
            await frames(5);
            var held = recording;
            recording = null;
            if (held.indexOf(accentTag()) >= 0) heldBy = k;
            M.set(settings, "SelectedThemeId", wasId);
            await B.waitFor(function () { return idOf(settings.SelectedThemeId) === wasId && M.root().Look.Theme === "Dark" && accentTag() === dark; }, 10000, "no theme again");
            await frames(3);
        }
        out.notes.push("points held lit across the starter's look: " + (heldBy < 0 ? cands.length : heldBy + 1) + ", one drew the new accent: " + (heldBy >= 0));
        if (heldBy < 0) throw new Error("no part held lit while the look went on drew the new accent");
        applied = false;
        M.invoke(g, "Tiles_SelectionChanged", { StockIndex: starter.StockIndex, Id: starter.Id });
        await B.waitFor(function () { return idOf(settings.SelectedThemeId) === starter.Id && applied && accentTag() !== dark; }, 10000, "the starter's look");
        await frames(3);
        var r2 = await lit(c, found.p);
        var now = accentTag();
        out.notes.push("the starter, its accent differs from Dark's: " + (now !== dark) + ", the lit part's color is its accent: " + (r2.only[0] === now)
            + ", colors only the lit frame draws: " + r2.only.length);
        if (r2.only.length !== 1 || r2.only[0] !== now) throw new Error("the lit part under the starter is not in its accent");

        M.set(settings, "SelectedThemeId", wasId);
        await B.waitFor(function () { return idOf(settings.SelectedThemeId) === wasId && M.root().Look.Theme === "Dark" && accentTag() === dark; }, 10000, "no theme again");
        await frames(3);
        var r3 = await lit(c, found.p);
        out.notes.push("no theme again, the lit part's color is the dark accent: " + (r3.only[0] === dark));
        if (r3.only[0] !== dark) throw new Error("the lit part is not in the dark accent again");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        proto.uniform4fv = ownUniform;
        try {
            if (settings && wasId !== null && idOf(settings.SelectedThemeId) !== wasId) {
                M.set(settings, "SelectedThemeId", wasId);
                await B.waitFor(function () { return idOf(settings.SelectedThemeId) === wasId; }, 8000, "the theme's clean-up");
                out.notes.push("clean-up: no theme is picked again");
            }
            if (settings && was !== null && settings.SelectedThemeIndex !== was) {
                M.set(settings, "SelectedThemeIndex", was);
                await B.waitFor(function () { return settings.SelectedThemeIndex === was; }, 8000, "the theme's clean-up");
            }
            var t = document.querySelector(".pv-toggle");
            if (switched && t) {
                B.click(t, "the 2D/3D button back");
                await B.waitFor(function () { return view2D(); }, 8000, "the box's 2D view again");
                out.notes.push("clean-up: the 2D view again");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + " | " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
