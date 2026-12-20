// The look in force on the box (root.Look, model/PageLook.cs):
// WPF UI's theme and every color and brush PadForge's resources hold. In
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
// Dark only (MainWindow.xaml 29-35 and MainWindow.xaml.cs 8061-8068). The box
// sends each look whole, as one change of the root's Look. Once a look's
// variables are set, the window gets a padforge-look-applied event, as
// ThemeManager raises Applied once it has put a look on (ThemeManager.cs 66
// and 346), for the parts the page draws in code in the look's colors.
(function () {
    "use strict";
    var M = window.padforge && window.padforge.model;
    if (!M) return;
    var names = null, set = [], queued = false;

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
        if (!look) { root.removeAttribute("data-theme"); return; }
        if (!names || !names.size) names = sheetNames();
        (Array.isArray(look.Colors) ? look.Colors : []).forEach(function (c) {
            if (!c || typeof c.Key !== "string") return;
            var stops = Array.isArray(c.Stops) && c.Stops.length ? c.Stops : null;
            var value = c.Value || (stops ? stops[stops.length - 1].Color : null);
            put(root, c.Key, value);
            if (/Brush$/.test(c.Key)) put(root, c.Key.replace(/Brush$/, "Top"), stops ? stops[0].Color : value);
        });
        root.setAttribute("data-theme", typeof look.Theme === "string" ? look.Theme : "");
        window.dispatchEvent(new Event("padforge-look-applied"));
    }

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
