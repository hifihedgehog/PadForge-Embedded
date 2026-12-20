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
// no records, since the Theme row is not drawn yet.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/SettingsPage.xaml");
    var settings = null, was = null;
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
        out.notes.push("theme index at the start " + was + ", look " + look().Theme + ", " + look().Colors.length + " colors");
        if (look().Theme !== "Dark") throw new Error("the run starts on Dark, and the look is " + look().Theme);

        B.step("the dark control");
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
        if (p2.differ.length) throw new Error(p2.differ.length + " variables do not carry the box's Light colors");

        B.step("back");
        M.set(settings, "SelectedThemeIndex", was);
        await B.waitFor(function () { return look().Theme === "Dark" && settings.SelectedThemeIndex === was; }, 10000, "the Dark look again");
        await B.waitFor(function () { return document.documentElement.getAttribute("data-theme") === "Dark"; }, 5000, "the page's Dark again");
        var d3 = compare("sheet"), p3 = compare("page");
        out.notes.push("Dark again: " + d3.differ.length + " differ from the sheet, " + p3.differ.length + " from the box");
        out.notes.push("Dark page ground: " + getComputedStyle(document.body).backgroundColor);
        if (p3.differ.length) throw new Error(p3.differ.length + " variables do not carry the box's Dark colors");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (settings && was !== null && settings.SelectedThemeIndex !== was) {
                M.set(settings, "SelectedThemeIndex", was);
                await B.waitFor(function () { return settings.SelectedThemeIndex === was; }, 8000, "the theme's clean-up");
                out.notes.push("clean-up: the theme was put back");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
        probe.remove();
    }
    return out;
})()
