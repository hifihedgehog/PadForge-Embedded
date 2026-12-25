// The look in force on the box (root.Look, model/PageLook.cs): WPF UI's
// theme and every color and brush PadForge's resources hold. In
// PadForge an element takes its colors by key and draws again when
// ThemeManager puts a look on (ThemeManager.cs 296-347). The page's sheets
// take the same keys as CSS variables, which their :root rules set to the
// dark look's values (shell/shell.css). This file sets each of those
// variables the box holds a color for to the box's color, inline on the
// document's root element, and takes back what it set before, so a variable
// the box holds nothing for keeps its sheet's value. A gradient brush sets
// its variable to its last stop, the color it holds below its lit part, and
// the variable of the same name with Top for Brush to its first stop, where
// the sheet has one (shell.css, CardStrokeColorDefaultTop). The root
// element's data-theme names the theme: PadForge shows its steel ground on
// Dark only (MainWindow.xaml 29-35 and MainWindow.xaml.cs 8061-8068 at bb59658c8). The box
// sends each look whole, as one change of the root's Look. Once a look's
// variables are set, the window gets an event named padforge-look-applied, as
// ThemeManager raises Applied once it has put a look on (ThemeManager.cs 66
// and 346), for the parts the page draws in code in the look's colors.
//
// The look's Picture is the address of ThemeManager.Picture (PageLook.cs),
// which ThemeBackdrop draws under every page (Controls/ThemeBackdrop.cs,
// MainWindow.xaml 443-445). This file draws it into a box at the page
// area's upper right, as wide as the area up to 1176 and 240 tall at that
// width (35 and 135-148). The picture keeps its shape: it is as tall as the
// box and stands at its right, and one wider than the box is cut at the
// box's left (149-155). Home shows all of it, and every other page its
// header strip, whole down to 66 and gone at 86 (39 and 118-131), as the
// move to a page sets IsWhole (MainWindow.xaml.cs 6962). Under a
// right-to-left language it is drawn at 0.6 (42 and 151-152). It takes no
// press (70). Home's engine card lets it show through by the look's
// HomeEngineCardBrush (ThemeManager.cs 363-389), as the box sets it.
(function () {
    "use strict";
    var M = window.padforge && window.padforge.model;
    if (!M) return;
    var names = null, set = [], queued = false;
    var backdrop = null, backdropUrl = null;

    // The variables the sheets' :root rules define, by name less its "--".
    function sheetNames() {
        var out = new Set();
        for (var i = 0; i < document.styleSheets.length; i++) {
            var rules;
            try { rules = document.styleSheets[i].cssRules; } catch (e) { continue; }
            if (!rules) continue;
            for (var j = 0; j < rules.length; j++) {
                var r = rules[j];
                if (r.selectorText !== ":root" || !r.style) continue;
                for (var k = 0; k < r.style.length; k++)
                    if (r.style[k].indexOf("--") === 0) out.add(r.style[k].slice(2));
            }
        }
        return out;
    }

    function put(root, name, value) {
        if (!names.has(name) || !value) return;
        root.style.setProperty("--" + name, value);
        set.push(name);
    }

    function apply() {
        queued = false;
        var root = document.documentElement, look = M.root() && M.root().Look;
        set.forEach(function (n) { root.style.removeProperty("--" + n); });
        set = [];
        if (!look) { root.removeAttribute("data-theme"); drawBackdrop(); return; }
        if (!names || !names.size) names = sheetNames();
        (Array.isArray(look.Colors) ? look.Colors : []).forEach(function (c) {
            if (!c || typeof c.Key !== "string") return;
            var stops = Array.isArray(c.Stops) && c.Stops.length ? c.Stops : null;
            var value = c.Value || (stops ? stops[stops.length - 1].Color : null);
            put(root, c.Key, value);
            if (/Brush$/.test(c.Key)) put(root, c.Key.replace(/Brush$/, "Top"), stops ? stops[0].Color : value);
        });
        root.setAttribute("data-theme", typeof look.Theme === "string" ? look.Theme : "");
        drawBackdrop();
        window.dispatchEvent(new Event("padforge-look-applied"));
    }

    // The backdrop, made the first time a look has a picture, under the
    // pages and the message line, which come after it in the page area.
    function drawBackdrop() {
        var look = M.root() && M.root().Look;
        var url = look && typeof look.Picture === "string" && look.Picture ? look.Picture : null;
        // Settings moves its search box off the picture (pages/settings.css).
        document.documentElement.toggleAttribute("data-picture", !!url);
        if (!backdrop) {
            var content = document.getElementById("content");
            if (!url || !content) return;
            backdrop = document.createElement("div");
            backdrop.className = "theme-backdrop";
            content.insertBefore(backdrop, content.firstChild);
        }
        if (url !== backdropUrl) {
            backdropUrl = url;
            if (!url) backdrop.style.backgroundImage = "";
            else {
                // The last picture stays until the new one is here, as
                // PadForge has the new one at once.
                var next = new Image();
                next.onload = next.onerror = function () {
                    if (backdropUrl === url) backdrop.style.backgroundImage = "url(\"" + url + "\")";
                };
                next.src = url;
            }
        }
        backdrop.hidden = !url;
        var home = document.getElementById("page-home");
        backdrop.classList.toggle("strip", !home || home.hidden);
        backdrop.classList.toggle("faint", document.documentElement.dir === "rtl");
    }

    // A move to another page shows it once the shell's own handler of the
    // move has swapped the pages, which runs after this file's.
    window.addEventListener("hashchange", function () { setTimeout(drawBackdrop, 0); });

    function later() {
        if (queued) return;
        queued = true;
        queueMicrotask(apply);
    }

    var off = null;
    M.onGraph(function (root) {
        if (off) off();
        off = M.on(root, "Look", later);
        later();
    });
})();
