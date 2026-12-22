// Draws a still of every colorway the box's models list (appearances.json,
// pack3d.py) with the page's own still (viewer3d.js, still), and lays the
// stills out in a grid over the page, each under its key, for the end
// screenshot to show beside PadForge's screenshots/colorway-*.jpg. It
// checks that each bundle loads and draws a still, and notes the keys that
// do not. It writes nothing to the box, and no record: the colorway
// pickers' units are recorded by colorway-2d.js and colorway-3d.js.
// --set {"family":"XboxSeries"} draws one family's colorways alone.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var args = window.__boxClick || {};
    var out = B.result("Views/ControllerModelView.xaml");

    function stillOf(key) {
        return new Promise(function (resolve) {
            window.BoxModel3D.still(key, function (s) { resolve(s && s.url ? s.url : null); }, function () { resolve(null); });
        });
    }

    try {
        B.deadline(args.limitMs || 300000);
        var r = await fetch("/models/appearances.json", { cache: "no-store", credentials: "same-origin" });
        var looks = await r.json();
        var families = Object.keys(looks).sort().filter(function (f) { return !args.family || f === args.family; });
        var keys = [];
        families.forEach(function (f) { looks[f].keys.forEach(function (k, i) { keys.push({ key: k, family: f, id: looks[f].ids[i] }); }); });
        var grid = document.createElement("div");
        grid.style.cssText = "position:fixed;inset:0;z-index:9999;background:#0a0e15;display:grid;gap:4px;padding:4px;" +
            "grid-template-columns:repeat(" + (keys.length > 24 ? 7 : 6) + ",1fr);align-content:start;overflow:hidden";
        document.body.appendChild(grid);
        var failed = [];
        for (var i = 0; i < keys.length; i++) {
            var url = await stillOf(keys[i].key);
            var cell = document.createElement("div");
            cell.style.cssText = "display:flex;flex-direction:column;align-items:center;color:#a9b4c4;font:11px sans-serif";
            if (url) {
                var img = document.createElement("img");
                img.src = url;
                img.style.cssText = "width:100%;height:110px;object-fit:contain";
                cell.appendChild(img);
            } else {
                failed.push(keys[i].key);
                var none = document.createElement("div");
                none.textContent = "no still";
                none.style.cssText = "height:110px;line-height:110px;color:#ff6b2c";
                cell.appendChild(none);
            }
            var label = document.createElement("div");
            label.textContent = keys[i].family + " " + keys[i].id;
            cell.appendChild(label);
            grid.appendChild(cell);
        }
        await B.sleep(1500);
        out.notes.push("stills " + (keys.length - failed.length) + " of " + keys.length + (failed.length ? "; none for " + failed.join(", ") : ""));
        out.ok = failed.length === 0;
        if (failed.length) out.error = failed.length + " colorways drew no still";
    } catch (e) { out.ok = false; out.error = String(e && e.message || e); }
    return out;
})()
