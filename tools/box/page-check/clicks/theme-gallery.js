// Checks the theme gallery under Settings' Theme row (pages/settings.js,
// themeGallery, and model/ThemeGallery.cs).
//
// It counts the tiles against the box's Shown, 13 by default (System,
// Light and Dark, then the 10 starters), checks that the picked tile is the
// one the settings name and wears the ring, and that each tile whose face
// holds a picture loads it from the box. Then it picks with the mouse and
// the keys as a person does, and reads the settings back each time: a click
// on the first starter, a drag from it to Dark, the right arrow, Ctrl with
// the left arrow (the focus moves and nothing is picked), Space, Ctrl with
// the down arrow, End, Ctrl with Home, and last the row's reset, which puts
// System back. The theme is every page's on the board, so the run puts the
// settings' pick back however it ends. Run it with the settings copied
// first and put back after. It makes no records, since the Theme row's
// unit (SettingsPage.xaml 394) stays absent until its three buttons work.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/SettingsPage.xaml");
    var settings = null, was = null, focused = false;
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

    // Each variable the box holds a color for, against the sheet's value
    // or against the page's live one.
    function compare(want) {
        var box = colors(), sh = sheet(), held = 0, differ = [];
        Object.keys(sh).forEach(function (n) {
            if (!rgba(sh[n]) || !(n in box)) return;
            held++;
            var got = want === "sheet" ? sh[n] : live(n);
            if (!same(box[n], got)) differ.push(n);
        });
        return { held: held, differ: differ };
    }

    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function shown() { var s = vm(), g = s && s.ThemeGallery; return g && typeof g === "object" ? g.Shown : null; }
    function tiles() { return Array.prototype.slice.call(document.querySelectorAll("#page-settings .tg-item")); }
    function picked() { return tiles().filter(function (t) { return t.getAttribute("aria-selected") === "true"; }); }
    function idOf(v) { return typeof v === "string" ? v : ""; }
    function state() { var s = vm(); return { index: s.SelectedThemeIndex, id: idOf(s.SelectedThemeId) }; }
    function ring(el) { return getComputedStyle(el.querySelector(".tg-ring")).borderTopColor; }
    function card() { return document.querySelector('#page-settings .st-card[data-card="Appearance"]'); }

    // A press and a release of the left button at the tile's ring, with the
    // real mouse.
    async function clickTile(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 48;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function at(el) { var r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + 48]; }

    // A key on the tile with the focus, with Ctrl or not, as the browser
    // reports it.
    async function key(k, ctrl) {
        var el = document.activeElement;
        if (!el || !el.classList.contains("tg-item")) throw new Error("no tile has the focus for " + k);
        var o = { key: k, code: k === " " ? "Space" : k, ctrlKey: !!ctrl, bubbles: true, cancelable: true, composed: true };
        var down = new KeyboardEvent("keydown", o);
        el.dispatchEvent(down);
        el.dispatchEvent(new KeyboardEvent("keyup", o));
        await B.sleep(0);
        return down.defaultPrevented;
    }

    // The settings name the pick, the box's Shown picks the same tile, and
    // that tile alone wears the ember ring.
    async function picks(index, id, tile, what) {
        await B.waitFor(function () { var s = state(); return s.index === index && s.id === id; }, 10000, what + ": the settings");
        await B.waitFor(function () { var p = picked(); return p.length === 1 && p[0] === tile; }, 5000, what + ": the ring");
        var n = tiles().indexOf(tile);
        if (shown().Picked !== n) throw new Error(what + ": the box's Shown picks " + shown().Picked + ", not " + n);
        await B.waitFor(function () { return same(ring(tile), live("EmberBrush")); }, 3000, what + ": the ember ring");
        var name = tile.querySelector(".tg-name");
        if (!same(getComputedStyle(name).color, live("TextFillColorPrimaryBrush"))) throw new Error(what + ": the picked name is not in the primary color");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(240000);
        await B.waitFor(function () { var l = look(); return vm() && l && Array.isArray(l.Colors) && l.Colors.length; }, 20000, "the box's Settings and look");
        settings = vm();
        if (String(settings.SelectedSettingsGroup || "General") !== "General") {
            B.click(document.querySelectorAll("#page-settings .st-group-list .st-group-button")[0], "General");
            await B.waitFor(function () { return vm().SelectedSettingsGroup === "General"; }, 5000, "the General group");
        }
        await B.waitFor(function () { var sh = shown(); return card() && sh && Array.isArray(sh.Tiles) && sh.Tiles.length && tiles().length === sh.Tiles.length; },
            10000, "the gallery's tiles");
        was = state();
        out.notes.push("at the start the theme index is " + was.index + (was.id ? ", with a theme picked" : ", with no theme picked") + ", and the look is " + look().Theme);
        if (was.id || look().Theme !== "Dark") throw new Error("the run starts on the Dark look with no theme picked");

        B.step("the tiles");
        var sh = shown(), els = tiles();
        var stock = sh.Tiles.filter(function (t) { return t.StockIndex >= 0; });
        out.notes.push(els.length + " tiles: " + stock.map(function (t) { return t.Name; }).join(", ") + ", then "
            + sh.Tiles.filter(function (t) { return t.StockIndex < 0 && !t.IsFile; }).length + " starters and "
            + sh.Tiles.filter(function (t) { return t.IsFile; }).length + " theme files");
        if (els.length !== 13 || stock.length !== 3) throw new Error("the gallery holds " + els.length + " tiles, " + stock.length + " of them stock");
        if (stock.map(function (t) { return t.StockIndex; }).join() !== "0,1,2" || sh.Tiles.indexOf(stock[2]) !== 2)
            throw new Error("System, Light and Dark do not come first in their order");
        els.forEach(function (el, i) {
            var t = sh.Tiles[i], nameEl = el.querySelector(".tg-name");
            if (!nameEl || nameEl.textContent !== String(t.Name || "")) throw new Error("tile " + i + "'s name differs from the box's");
            if (el.getAttribute("aria-label") !== String(t.SpokenName || "")) throw new Error("tile " + i + "'s spoken name differs from the box's");
            if (!!el.querySelector(".tg-look") !== (typeof t.Look === "string")) throw new Error("tile " + i + "'s look line differs from the box's");
            if (!!el.querySelector(".tg-fault") !== (typeof t.FaultText === "string")) throw new Error("tile " + i + "'s fault line differs from the box's");
            if (el.querySelectorAll(".tg-face").length !== (t.OtherFace ? 2 : 1)) throw new Error("tile " + i + " draws " + el.querySelectorAll(".tg-face").length + " faces");
        });
        out.notes.push("System draws " + els[0].querySelectorAll(".tg-face").length + " faces, Dark " + els[2].querySelectorAll(".tg-face").length);
        var start = els[sh.Picked];
        if (picked().length !== 1 || picked()[0] !== start) throw new Error("the ringed tile is not the one the box's Shown picks");
        var wantPick = was.id ? sh.Tiles.findIndex(function (t) { return t.StockIndex < 0 && t.Id === was.id; })
            : sh.Tiles.findIndex(function (t) { return t.StockIndex === was.index; });
        if (wantPick !== sh.Picked) throw new Error("the box's Shown picks " + sh.Picked + ", and the settings name " + wantPick);
        if ((typeof sh.Note !== "string") !== card().querySelector(".tg-note").hidden) throw new Error("the note's showing differs from the box's");
        out.notes.push("the picked tile is the one the settings name, and the note is " + (sh.Note ? "shown" : "hidden") + " as the box's is");

        B.step("the pictures");
        var withPic = [];
        sh.Tiles.forEach(function (t, i) { if (t.Face && t.Face.Picture) withPic.push(i); });
        out.notes.push(withPic.length + " tiles hold a picture in their face, the first at " + withPic[0]);
        if (!withPic.length) throw new Error("no tile holds a picture");
        if (els.some(function (el, i) { return !!el.querySelector(".tg-picture") !== (withPic.indexOf(i) >= 0); }))
            throw new Error("a tile's picture differs from the box's face");
        await B.waitFor(function () {
            return withPic.every(function (i) {
                var p = els[i].querySelector(".tg-picture");
                return p && /url\(/.test(p.style.backgroundImage) && p.style.backgroundSize && p.style.backgroundPosition;
            });
        }, 60000, "the tiles' pictures to load");
        var alphas = withPic.map(function (i) { var c = rgba(sh.Tiles[i].Face.Card); return c ? c.a.toFixed(2) : "none"; });
        out.notes.push("the cards over a picture have the alphas " + alphas.filter(function (a, i) { return alphas.indexOf(a) === i; }).join(", "));
        var url = sh.Tiles[withPic[0]].Face.Picture.Url;
        var r1 = await fetch(url), bytes = (await r1.arrayBuffer()).byteLength;
        var r2 = await fetch("/theme-picture/" + "0".repeat(64));
        out.notes.push("a picture: status " + r1.status + ", " + r1.headers.get("content-type") + ", nosniff " + (r1.headers.get("x-content-type-options") === "nosniff")
            + ", " + bytes + " bytes, cached " + r1.headers.get("cache-control") + ". An unknown key: status " + r2.status);
        if (r1.status !== 200 || !/^image\//.test(r1.headers.get("content-type") || "") || r2.status !== 404) throw new Error("the box's picture answers are not 200 and 404");

        B.step("a click on the first starter");
        var dark = els[2], first = els[3], firstId = first.boxTile.Id;
        var darkColors = colors();
        var rings = els.map(function (el) { return el.querySelector(".tg-ring"); });
        await clickTile(first, "the first starter");
        await picks(was.index, firstId, first, "the click");
        await B.waitFor(function () { var c = colors(); return Object.keys(c).some(function (k) { return c[k] !== darkColors[k]; }); }, 10000, "the starter's look");
        await B.waitFor(function () { return compare("page").differ.length === 0; }, 5000, "the page to carry the starter's colors");
        var changed = Object.keys(colors()).filter(function (k) { return colors()[k] !== darkColors[k]; }).length;
        var kept = tiles().filter(function (el, i) { return el.querySelector(".tg-ring") === rings[i]; }).length;
        out.notes.push("the click picks the first starter: the settings name it, " + changed + " of the look's colors change, the page carries them all, and "
            + kept + " of " + els.length + " tiles keep their parts");
        if (kept !== els.length) throw new Error("the pick drew " + (els.length - kept) + " tiles again");
        if (document.activeElement !== first) throw new Error("the click left the focus off the tile");

        B.step("a drag to Dark");
        var p0 = at(first), p1 = at(dark);
        await B.mouseDrag([p0, [(p0[0] + p1[0]) / 2, p0[1]], p1]);
        await picks(2, "", dark, "the drag");
        await B.waitFor(function () { return compare("sheet").differ.length === 0; }, 10000, "the Dark look after the drag");
        await B.waitFor(function () { return compare("page").differ.length === 0; }, 5000, "the page's Dark after the drag");
        out.notes.push("the drag from the starter to Dark picks Dark: the index is 2 and the id is cleared, and the dark control holds "
            + compare("sheet").held + " colors with 0 differing");

        B.step("the arrows");
        var lay = els.map(function (el) { return el.getBoundingClientRect(); });
        var perRow = lay.filter(function (r) { return Math.abs(r.top - lay[0].top) < 1; }).length;
        out.notes.push(perRow + " tiles to a line, " + Math.ceil(els.length / perRow) + " lines");
        if (perRow < 4) throw new Error("the first starter is not on Dark's line");
        if (!(await key("ArrowRight"))) throw new Error("the right arrow was not taken");
        await picks(2, firstId, first, "the right arrow");
        if (document.activeElement !== first) throw new Error("the right arrow left the focus elsewhere");
        await B.focusPage(true);
        focused = true;
        first.focus();
        if (!(await key("ArrowLeft", true))) throw new Error("Ctrl with the left arrow was not taken");
        await B.sleep(500);
        if (document.activeElement !== dark) throw new Error("Ctrl with the left arrow did not move the focus to Dark");
        var s1 = state();
        if (s1.index !== 2 || s1.id !== firstId || picked()[0] !== first) throw new Error("Ctrl with the left arrow picked a tile");
        if (!same(ring(dark), live("ColdBrush"))) throw new Error("the focused tile's ring is " + ring(dark) + ", not the cold color");
        out.notes.push("Ctrl with the left arrow moves the focus to Dark and picks nothing, and Dark's ring takes the cold color");
        if (!(await key(" "))) throw new Error("Space was not taken");
        await picks(2, "", dark, "Space");
        out.notes.push("Space picks Dark, and the id is cleared");
        var below = 2 + perRow;
        if (below < els.length) {
            if (!(await key("ArrowDown", true))) throw new Error("Ctrl with the down arrow was not taken");
            await B.sleep(300);
            if (document.activeElement !== els[below]) throw new Error("Ctrl with the down arrow moved the focus to tile " + els.indexOf(document.activeElement) + ", not " + below);
            if (state().id !== "" || picked()[0] !== dark) throw new Error("Ctrl with the down arrow picked a tile");
            out.notes.push("Ctrl with the down arrow moves the focus to tile " + below + ", under Dark, and picks nothing");
        }
        var last = els[els.length - 1];
        if (!(await key("End"))) throw new Error("End was not taken");
        await picks(2, last.boxTile.Id, last, "End");
        if (document.activeElement !== last) throw new Error("End left the focus elsewhere");
        if (!(await key("Home", true))) throw new Error("Ctrl with Home was not taken");
        await B.sleep(300);
        if (document.activeElement !== els[0] || state().id !== last.boxTile.Id) throw new Error("Ctrl with Home did not move the focus alone");
        if (!same(ring(els[0]), live("ColdBrush"))) throw new Error("System's ring is " + ring(els[0]) + " with the focus, not the cold color");
        if (els.filter(function (el) { return el.tabIndex === 0; }).length !== 1 || els[0].tabIndex !== 0) throw new Error("the list's one Tab stop is not the tile moved to last");
        out.notes.push("End picks the last tile, and Ctrl with Home moves the focus to System alone, which takes the list's one Tab stop");
        await B.focusPage(false);
        focused = false;

        B.step("the reset");
        var row = card().querySelector(".setting-row"), reset = row && row.querySelector(".quiet-reset");
        var label = row && row.querySelector(".st-label");
        if (!label || label.textContent !== "Theme") throw new Error("the row's label reads " + (label && label.textContent));
        B.click(reset, "the Theme row's reset");
        await picks(0, "", els[0], "the reset");
        out.notes.push("the row's reset puts System back: the index is 0, the id is cleared, and the ring moves to System. The look is " + look().Theme);
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (focused) await B.focusPage(false);
            if (settings && was) {
                var now = state();
                if (now.id !== was.id || now.index !== was.index) {
                    if (now.id !== was.id) M.set(settings, "SelectedThemeId", was.id);
                    if (now.index !== was.index) M.set(settings, "SelectedThemeIndex", was.index);
                    await B.waitFor(function () { var s = state(); return s.index === was.index && s.id === was.id; }, 8000, "the theme's clean-up");
                    out.notes.push("clean-up: the theme was put back");
                }
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + ". " : "") + "clean-up: " + String(e && e.message || e);
        }
        probe.remove();
    }
    return out;
})()
