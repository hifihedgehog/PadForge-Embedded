// Checks the look the box sends (root.Look, model/PageLook.cs)
// and the page's variables that follow it (shell/look.js).
//
// Dark comes first as the control. The sheets' :root values are the dark
// look as PadForge draws it, so with the box on Dark each variable the box
// holds a color for must equal the sheet's own value. The run lists every
// one that differs, and every color variable the box holds nothing for.
// Then it sets Settings' theme to Light (SelectedThemeIndex 1,
// SettingsViewModel.cs 43-51), as the Theme row's picker does, waits for
// the box's Light look, checks that every variable the box holds a color
// for now carries the box's color, and reads a few of them. Last it puts the
// theme back and checks the Dark look again. The theme is every page's on
// the board, so the run puts it back however it ends. Run it there with
// the settings copied first and put back after: the pick is saved. It makes
// no records, since the Theme row's unit is still absent.
//
// Under Light, and then under the gallery's first starter, it also lists
// the drawn elements of the page it runs on whose computed colors still
// show a color of the dark sheet that the look in force holds nowhere in
// any alpha: a color written into a page's sheet where PadForge takes a
// key. PadForge's Light keeps EmberColor, so an ember written into a sheet
// shows only under the starter. Run it with --route set to the page to scan,
// and on a controller's page with --set {"section": N} to open the strip's
// Nth section first (0 the mappings, 1 Sticks & Triggers, 2 Rumble, 3
// Motion, 4 Lights & Sound, 5 Macros). A filter's flood and a gradient's
// stops are read too, since they draw no box of their own. With a section,
// or with "folds" set on any page, every fold on the page is opened the
// way Settings' search opens one, which saves no fold's state, and closed
// again at the end. With "make" set
// as well, the run makes an Xbox controller holding the test DualSense, as
// audio-eq.js does, opens its page, and deletes it at the end, since
// Motion & Touch and Lights & Sound show only for a device that has them.
// The settings go back from the copy after such a run, with the test
// DualSense stopped first. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Views/SettingsPage.xaml");
    var args = window.__boxClick || {};
    var settings = null, was = null, wasId = null, made = [], startHash = location.hash, opened = [];
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    function idOf(v) { return typeof v === "string" ? v : ""; }
    var probe = document.createElement("i");
    probe.style.display = "none";
    document.body.appendChild(probe);

    // A color as numbers, through the page's own parser.
    function rgba(v) {
        probe.style.color = "";
        probe.style.color = v;
        if (!probe.style.color) return null;
        var m = getComputedStyle(probe).color.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        var p = m[1].split(",").map(function (x) { return parseFloat(x); });
        return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    }
    function same(x, y) {
        var a = rgba(x), b = rgba(y);
        return !!a && !!b && a.r === b.r && a.g === b.g && a.b === b.b && Math.abs(a.a - b.a) <= 0.004;
    }

    // The :root rules' own values, a var() of another followed to its value.
    function sheet() {
        var raw = {};
        for (var i = 0; i < document.styleSheets.length; i++) {
            var rules;
            try { rules = document.styleSheets[i].cssRules; } catch (e) { continue; }
            for (var j = 0; rules && j < rules.length; j++) {
                var r = rules[j];
                if (r.selectorText !== ":root" || !r.style) continue;
                for (var k = 0; k < r.style.length; k++) {
                    var n = r.style[k];
                    if (n.indexOf("--") === 0) raw[n.slice(2)] = r.style.getPropertyValue(n).trim();
                }
            }
        }
        function value(n, depth) {
            var v = raw[n];
            var m = v && v.match(/^var\(--([A-Za-z0-9]+)\)$/);
            return m && depth < 8 ? value(m[1], depth + 1) : v;
        }
        var outv = {};
        Object.keys(raw).forEach(function (n) { outv[n] = value(n, 0); });
        return outv;
    }

    function look() { var r = M.root(); return r && r.Look; }
    function colors() {
        var map = {};
        (look().Colors || []).forEach(function (c) {
            var s = Array.isArray(c.Stops) && c.Stops.length ? c.Stops : null;
            map[c.Key] = c.Value || (s ? s[s.length - 1].Color : null);
        });
        return map;
    }
    function live(n) { return getComputedStyle(document.documentElement).getPropertyValue("--" + n).trim(); }

    // A color as one string of its red, green and blue, or null for none
    // or for one with no alpha.
    function tag(c) { return c && c.a > 0 ? [Math.round(c.r), Math.round(c.g), Math.round(c.b)].join(",") : null; }
    // A color that changes with the look can fade to it (HaloFade), so a
    // scan waits for the page's transitions to end first.
    async function settle() {
        await Promise.race([
            Promise.all(document.getAnimations().filter(function (a) { return a instanceof CSSTransition; })
                .map(function (a) { return a.finished.catch(function () {}); })),
            new Promise(function (r) { setTimeout(r, 5000); }),
        ]);
        await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
    }
    // The colors written in a computed value: rgb() and rgba(), and the
    // color(srgb) Chrome gives a color-mix() as.
    function colorsIn(v) {
        var found = [];
        (v.match(/rgba?\([^)]+\)/g) || []).forEach(function (x) { found.push(rgba(x)); });
        (v.match(/color\(srgb [^)]+\)/g) || []).forEach(function (x) {
            var p = x.slice(11, -1).replace("/", " ").split(/\s+/).filter(Boolean).map(parseFloat);
            found.push({ r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 });
        });
        return found;
    }
    var PROPS = ["color", "backgroundColor", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor",
                 "outlineColor", "boxShadow", "backgroundImage", "fill", "stroke"];
    // A scan with its control: an element painted in the dark sheet's
    // EmberColor stands on the page while it runs, and the scan must count
    // it, else a dark color in a page's sheet could not have shown.
    function leaks(lookColors) {
        var ctl = document.createElement("b");
        ctl.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;background-color:" + sheet().EmberColor;
        document.body.appendChild(ctl);
        try {
            var r = scan(lookColors);
            r.control = r.hits.has(ctl);
            if (r.control) { r.count--; r.lines = r.lines.filter(function (l) { return l.indexOf("b backgroundColor ") !== 0; }); }
            return r;
        } finally {
            ctl.remove();
        }
    }
    function scan(lookColors) {
        var lightTags = new Set(), dark = new Map(), sh = sheet();
        Object.keys(lookColors).forEach(function (n) { var t = tag(rgba(lookColors[n])); if (t) lightTags.add(t); });
        Object.keys(sh).forEach(function (n) { var t = tag(rgba(sh[n])); if (t && !lightTags.has(t) && !dark.has(t)) dark.set(t, n); });
        var count = 0, seen = new Map(), hits = new Set();
        document.querySelectorAll("body *").forEach(function (el) {
            if (!el.getClientRects().length) return;
            // A gallery tile's face draws its own theme in that theme's
            // colors, which the box sends for it (ThemeGallery.xaml).
            if (el.closest(".tg-box")) return;
            var cs = getComputedStyle(el), hit = false;
            if (cs.visibility !== "visible") return;
            PROPS.forEach(function (pr) {
                // Only an SVG shape draws its fill and stroke.
                if ((pr === "fill" || pr === "stroke") && !(el instanceof SVGGeometryElement || el instanceof SVGTextContentElement)) return;
                colorsIn(cs[pr] || "").forEach(function (c) {
                    var t = tag(c);
                    if (!t || !dark.has(t)) return;
                    hit = true;
                    var cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join(".") : "";
                    var line = el.tagName.toLowerCase() + (cls ? "." + cls : "") + " " + pr + " " + t + " (the sheet's " + dark.get(t) + ")";
                    seen.set(line, (seen.get(line) || 0) + 1);
                });
            });
            if (hit) { count++; hits.add(el); }
        });
        document.querySelectorAll("body feFlood, body stop").forEach(function (el) {
            if (el.closest(".tg-box")) return;
            var pr = el.localName === "feFlood" ? "floodColor" : "stopColor";
            colorsIn(getComputedStyle(el)[pr] || "").forEach(function (c) {
                var t = tag(c);
                if (!t || !dark.has(t)) return;
                var line = el.localName + " " + pr + " " + t + " (the sheet's " + dark.get(t) + ")";
                seen.set(line, (seen.get(line) || 0) + 1);
                if (!hits.has(el)) { count++; hits.add(el); }
            });
        });
        var lines = [];
        seen.forEach(function (n, line) { if (lines.length < 20) lines.push(line + (n > 1 ? " x" + n : "")); });
        return { count: count, colors: dark.size, lines: lines, hits: hits };
    }

    // The stick glows' floods take EmberColor, EmberDotGlowColor or
    // ColdInputColor (pages/pad-sticks.js glow). A flood that lost its
    // color draws black, which no scan for dark colors would show, so the
    // run counts the floods in one of the three as the page holds them.
    function floodsFollow() {
        var cs = getComputedStyle(document.documentElement);
        var want = new Set(["EmberColor", "EmberDotGlowColor", "ColdInputColor"].map(function (k) {
            return tag(rgba(cs.getPropertyValue("--" + k).trim()));
        }).filter(Boolean));
        var fl = Array.prototype.filter.call(document.querySelectorAll("body feFlood"), function (f) { return !f.closest(".tg-box"); });
        var ok = fl.filter(function (f) { return want.has(tag(rgba(getComputedStyle(f).floodColor))); }).length;
        return ok + " of " + fl.length;
    }

    // Every fold on the page opened the way Settings' search opens one.
    // A page is built once its parts arrive, so the wait is first for
    // its count of folds to hold still.
    async function openFolds() {
        var last = -1, still = 0;
        for (var t = 0; t < 40 && still < 4; t++) {
            await B.sleep(250);
            var n = document.querySelectorAll(".fold-part").length;
            still = n === last ? still + 1 : 0;
            last = n;
        }
        // A fold opened inside another shows once the outer one is
        // open, so the pass repeats while it finds closed ones.
        for (var round = 0; round < 4; round++) {
            var closed = Array.prototype.filter.call(document.querySelectorAll(".fold-part"), function (f) {
                return f.boxFold && !f.boxFold.expanded && f.getAttribute("data-can-open") !== "false" && f.getClientRects().length > 0;
            });
            if (!closed.length) break;
            closed.forEach(function (f) { f.boxFold.showForSearch(true); opened.push(f); });
            await B.sleep(400);
        }
        await settle();
        out.notes.push("opened " + opened.length + " folds, with " + document.querySelectorAll(".fold-part:not(.expanded)").length + " still closed, "
            + document.querySelectorAll('.fold-part[data-can-open="false"]').length + " of them shut while their feature is off ("
            + Array.prototype.map.call(document.querySelectorAll('.fold-part[data-can-open="false"]'), function (f) { return f.getAttribute("data-state-key") || "no key"; }).join(", ") + ")");
    }

    // Each variable the box holds a color for, against the wanted value.
    function compare(want) {
        var box = colors(), sh = sheet(), held = 0, differ = [], none = [];
        Object.keys(sh).forEach(function (n) {
            if (!rgba(sh[n])) return;
            if (!(n in box)) { none.push(n); return; }
            held++;
            var w = want === "sheet" ? sh[n] : box[n];
            var got = want === "sheet" ? box[n] : live(n);
            if (!same(w, got)) differ.push(n + " " + (want === "sheet" ? "sheet " + sh[n] + " box " + box[n] : "box " + box[n] + " page " + got));
        });
        return { held: held, differ: differ, none: none };
    }

    try {
        B.deadline(100000);
        await B.waitFor(function () { var l = look(); return l && Array.isArray(l.Colors) && l.Colors.length; }, 15000, "the box's look");
        settings = M.root().Main.Settings;
        was = settings.SelectedThemeIndex;
        wasId = idOf(settings.SelectedThemeId);
        if (wasId) throw new Error("the run starts with no theme picked");
        out.notes.push("theme index at the start " + was + ", look " + look().Theme + ", " + look().Colors.length + " colors");
        if (look().Theme !== "Dark") throw new Error("the run starts on Dark, and the look is " + look().Theme);
        if (args.make) {
            await B.waitFor(function () {
                var r = M.root();
                return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
            }, 20000, "the graph's controllers and devices");
            var before = S.navItems().map(function (n) { return n.PadIndex; });
            var devs = M.root().Devices.Devices.filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
            });
            if (devs.length !== 1) throw new Error(devs.length + " connected rows carry the test DualSense's names, not 1");
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
            await B.waitFor(function () { return S.navItems().length === before.length + 1; }, 10000, "the controller in the sidebar");
            made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; });
            await B.waitFor(function () {
                var p = S.padOf(made[0]);
                return p && p.SelectedDeviceHasDspChain === true && p.DeviceConfig && typeof p.DeviceConfig === "object";
            }, 15000, "the controller's device with its settings");
            location.hash = "#/pad/" + (made[0] + 1);
            out.notes.push("made a controller for the test DualSense in slot " + made[0] + ", with " + before.length + " there before");
        }
        if (typeof args.section === "number") {
            var strip = await B.waitFor(function () {
                var b = document.querySelectorAll(".section-strip-button");
                return b.length > args.section && b[args.section].getClientRects().length > 0 && b;
            }, 10000, "the section strip");
            B.click(strip[args.section], "section " + args.section);
            await B.waitFor(function () { return strip[args.section].getAttribute("aria-checked") === "true"; }, 5000, "the section open");
            await openFolds();
            out.notes.push("opened the controller page's section " + args.section + ", with " + document.querySelectorAll("body feFlood").length
                + " floods and " + document.querySelectorAll("body stop").length + " stops on the page");
        }

        B.step("the dark control");
        if (args.folds && typeof args.section !== "number") await openFolds();
        out.notes.push("Dark, floods in the look's glow colors: " + floodsFollow() + ", gradient stops in drawn pictures: "
            + Array.prototype.filter.call(document.querySelectorAll("body stop"), function (st) { var o = st.ownerSVGElement; return o && o.getClientRects().length > 0; }).length
            + ", the mouse picture drawn: " + !!Array.prototype.some.call(document.querySelectorAll(".dv-mouse"), function (m) { return m.getClientRects().length > 0; }));
        var d1 = compare("sheet");
        out.notes.push("Dark, box against the sheet: " + d1.held + " held, " + d1.differ.length + " differ");
        d1.differ.forEach(function (s) { out.notes.push("  differs: " + s); });
        out.notes.push("color variables the box holds nothing for: " + d1.none.length + (d1.none.length ? " (" + d1.none.join(", ") + ")" : ""));
        var p1 = compare("page");
        out.notes.push("Dark, page against the box: " + p1.differ.length + " differ");
        p1.differ.forEach(function (s) { out.notes.push("  differs: " + s); });

        B.step("Light");
        M.set(settings, "SelectedThemeIndex", 1);
        await B.waitFor(function () { return look().Theme === "Light" && settings.SelectedThemeIndex === 1; }, 10000, "the Light look");
        await B.waitFor(function () { return document.documentElement.getAttribute("data-theme") === "Light"; }, 5000, "the page's Light");
        var p2 = compare("page");
        out.notes.push("Light, page against the box: " + p2.held + " held, " + p2.differ.length + " differ");
        p2.differ.forEach(function (s) { out.notes.push("  differs: " + s); });
        var box = colors();
        ["SteelWindowBrush", "WindowBackground", "ApplicationBackgroundBrush", "CardBackgroundFillColorDefaultBrush", "CardStrokeColorDefaultBrush",
         "TextFillColorPrimaryBrush", "AccentFillColorDefaultBrush", "ButtonBackground", "ControlFillColorDefaultBrush", "TextOnAccentFillColorPrimary",
         "ComboBoxBorderBrushFocused", "SystemAccentColorSecondary"].forEach(function (n) {
            out.notes.push("Light " + n + ": box " + (box[n] || "none") + ", page " + (live(n) || "no variable"));
        });
        out.notes.push("Light page ground: " + getComputedStyle(document.body).backgroundColor);
        await settle();
        var lk = leaks(box);
        out.notes.push("Light, drawn elements showing a dark color the Light look holds nowhere: " + lk.count + " (" + lk.colors + " such colors, the control counted " + lk.control + ", " + document.querySelectorAll(".fold-part:not(.expanded)").length + " folds closed)");
        out.notes.push("Light, floods in the look's glow colors: " + floodsFollow());
        var mice = Array.prototype.filter.call(document.querySelectorAll(".dv-mouse"), function (m) { return m.getClientRects().length > 0; });
        if (mice.length) out.notes.push("Light, the mouse picture's stops: " + Array.prototype.map.call(mice[0].querySelectorAll("stop"), function (st) { return getComputedStyle(st).stopColor; }).join(", ")
            + ", its buttons: " + Array.prototype.map.call(mice[0].querySelectorAll(".dm-button"), function (b) { return getComputedStyle(b).fill; }).slice(0, 1).join(""));
        lk.lines.forEach(function (s) { out.notes.push("  shows: " + s); });
        if (p2.differ.length) throw new Error(p2.differ.length + " variables do not carry the box's Light colors");

        B.step("back");
        M.set(settings, "SelectedThemeIndex", was);
        await B.waitFor(function () { return look().Theme === "Dark" && settings.SelectedThemeIndex === was; }, 10000, "the Dark look again");
        await B.waitFor(function () { return document.documentElement.getAttribute("data-theme") === "Dark"; }, 5000, "the page's Dark again");
        var d3 = compare("sheet"), p3 = compare("page");
        out.notes.push("Dark again: " + d3.differ.length + " differ from the sheet, " + p3.differ.length + " from the box");
        out.notes.push("Dark page ground: " + getComputedStyle(document.body).backgroundColor);
        if (p3.differ.length) throw new Error(p3.differ.length + " variables do not carry the box's Dark colors");

        B.step("a starter");
        var g = settings.ThemeGallery, gs = g && g.Shown;
        var starter = gs && Array.isArray(gs.Tiles) ? gs.Tiles.filter(function (t) { return t && idOf(t.Id); })[0] : null;
        if (!starter) throw new Error("the box's gallery shows no starter");
        var darkBox = colors();
        M.invoke(g, "Tiles_SelectionChanged", { StockIndex: starter.StockIndex, Id: starter.Id });
        await B.waitFor(function () { return idOf(settings.SelectedThemeId) === starter.Id; }, 10000, "the starter's pick");
        await B.waitFor(function () { var c = colors(); return Object.keys(c).some(function (k) { return c[k] !== darkBox[k]; }); }, 10000, "the starter's look");
        await B.waitFor(function () { return compare("page").differ.length === 0; }, 5000, "the page to carry the starter's colors");
        await settle();
        var ls = leaks(colors());
        out.notes.push("the first starter, drawn elements showing a dark color its look holds nowhere: " + ls.count + " (" + ls.colors + " such colors, the control counted " + ls.control + ", " + document.querySelectorAll(".fold-part:not(.expanded)").length + " folds closed)");
        out.notes.push("the first starter, floods in the look's glow colors: " + floodsFollow());
        if (!ls.control) throw new Error("the starter's scan did not count its control");
        // The Devices rows' Halo is a picture the page draws in code in the
        // look's EmberColor (pages/devices.js, halo), made again on a new look.
        var dv = document.getElementById("page-devices"), dvh = dv ? dv.style.getPropertyValue("--dv-halo") : "";
        if (dvh) {
            var ember = getComputedStyle(document.documentElement).getPropertyValue("--EmberColor").trim();
            var carries = dvh.indexOf(encodeURIComponent(ember)) >= 0;
            out.notes.push("the Devices rows' Halo carries the starter's EmberColor: " + carries);
            if (!carries) throw new Error("the Devices rows' Halo is not in the starter's EmberColor");
        }
        ls.lines.forEach(function (s) { out.notes.push("  shows: " + s); });
        M.set(settings, "SelectedThemeId", wasId);
        // A starter's look can be Dark too, so the wait is for the stock
        // look's own colors.
        await B.waitFor(function () { return idOf(settings.SelectedThemeId) === wasId && look().Theme === "Dark" && compare("sheet").differ.length === 0; }, 10000, "no theme again");
        await B.waitFor(function () { return compare("page").differ.length === 0; }, 5000, "the page to carry the Dark colors again");
        out.notes.push("no theme again: " + compare("sheet").differ.length + " differ from the sheet");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (settings && wasId !== null && idOf(settings.SelectedThemeId) !== wasId) {
                M.set(settings, "SelectedThemeId", wasId);
                await B.waitFor(function () { return idOf(settings.SelectedThemeId) === wasId; }, 8000, "the theme's clean-up");
                out.notes.push("clean-up: no theme is picked again");
            }
            if (settings && was !== null && settings.SelectedThemeIndex !== was) {
                M.set(settings, "SelectedThemeIndex", was);
                await B.waitFor(function () { return settings.SelectedThemeIndex === was; }, 8000, "the theme's clean-up");
                out.notes.push("clean-up: the theme was put back");
            }
            opened.forEach(function (f) { if (f.isConnected) f.boxFold.endSearch(); });
            for (var j = 0; j < made.length; j++) {
                var i2 = made[j];
                if (!S.navItemOf(i2)) continue;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            if (made.length) {
                location.hash = startHash;
                out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
        probe.remove();
    }
    return out;
})()
