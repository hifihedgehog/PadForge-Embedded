// Checks that the letters of the page's language stand whole. The letters of
// Burmese, Khmer or Kannada reach further above and below the line than Latin
// ones, so a line that is tall enough for English can cut them or let them run
// into the next line (--TallLine and --NameCut, shell/shell.css).
// - No box cuts the letters of a word above or below.
// - The letters of two words on different lines do not meet.
// Each page is measured in a window that is tall enough for all of it, 360 and
// 1280 pixels wide: Home, Devices, Profiles, Extras and each extra's own page,
// each group of Settings, About, and each section of a controller's page with
// its folds open.
// What a word covers comes from a canvas (actualBoundingBoxAscent and
// actualBoundingBoxDescent) with the word's own font, so this is for Chromium.
// Lines whose height the font sets are left alone where they are one text's,
// but for the verse on About, whose vowel marks stand far over the letters.
// --set takes "widths", and "least", the pixels from which a cut counts. The
// run makes a controller and deletes it. The notes give the page's own class
// names, the places and the count of words.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {}, widths = args.widths || [360, 1280], LEAST = args.least || 1.5, MEET = 2.5;
    var out = B.result("shell/shell.css"), startHash = location.hash, made = -1, words = 0, found = {};
    var ctx = document.createElement("canvas").getContext("2d");
    var letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

    function name(e) {
        var c = typeof e.className === "string" ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
        return [e.tagName.toLowerCase()].concat(c).join(".");
    }
    // The boxes that cut what stands in them. The window and the frames that
    // scroll a page cut whatever is half scrolled away.
    function frames(el) {
        var list = [];
        for (var p = el; p && p !== document.body; p = p.parentElement) {
            var c = getComputedStyle(p);
            if (c.overflowY === "visible" || c.display === "inline" || c.display === "contents") continue;
            var r = p.getBoundingClientRect(), top = r.top + p.clientTop, left = r.left + p.clientLeft;
            list.push({ el: p, top: top, bottom: top + p.clientHeight, left: left, right: left + p.clientWidth,
                scrolls: /auto|scroll/.test(c.overflowY) || p.matches(".pad-section-host, .page") });
        }
        return list;
    }
    function ink(node, from, to, ascent) {
        var range = document.createRange(), m = ctx.measureText(node.nodeValue.slice(from, to));
        range.setStart(node, from);
        range.setEnd(node, to);
        return Array.from(range.getClientRects()).filter(function (r) { return r.width > 0; }).map(function (r) {
            var base = r.top + ascent;
            return { left: r.left, right: r.right, base: base, top: base - m.actualBoundingBoxAscent, bottom: base + m.actualBoundingBoxDescent };
        });
    }
    function gather() {
        var walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), list = [], n, m;
        while ((n = walk.nextNode())) {
            var el = n.parentElement;
            if (!n.nodeValue.trim() || !el || !el.getClientRects().length) continue;
            if (el.closest("svg, option, script, style, .ui-symbol, .fluent, .message-line, [hidden]")) continue;
            var c = getComputedStyle(el);
            if (c.visibility !== "visible" || +c.opacity === 0 || c.textIndent.indexOf("-") === 0) continue;
            ctx.font = c.fontStyle + " " + c.fontWeight + " " + c.fontSize + " " + c.fontFamily;
            var ascent = Math.round(ctx.measureText("x").fontBoundingBoxAscent), cut = frames(el), word = /\S+/g;
            while ((m = word.exec(n.nodeValue))) {
                for (var b of ink(n, m.index, m.index + m[0].length, ascent)) {
                    if (b.right < 0 || b.left > innerWidth || b.bottom < 0) continue;
                    // A word whose line is outside a frame is out of sight on purpose.
                    if (cut.some(function (k) { return b.base < k.top || b.base > k.bottom + (k.scrolls ? 0 : -1) || b.right < k.left || b.left > k.right; })) continue;
                    b.el = el; b.node = n; b.at = m.index; b.text = m[0]; b.font = ctx.font; b.ascent = ascent; b.cut = cut;
                    b.own = c.lineHeight === "normal";
                    b.over = el.closest("#pane, .ui-popup, .shell-dialog-frame, .pr-dialog");
                    list.push(b);
                }
            }
        }
        return list;
    }
    function parts(b) {
        if (b.parts) return b.parts;
        ctx.font = b.font;
        b.parts = [];
        for (var s of letters.segment(b.text)) {
            for (var x of ink(b.node, b.at + s.index, b.at + s.index + s.segment.length, b.ascent)) if (Math.abs(x.base - b.base) < 2) b.parts.push(x);
        }
        return b.parts;
    }
    function note(what, by, place) {
        var f = found[what] = found[what] || { by: 0, place: "" };
        if (by > f.by) { f.by = by; f.place = place + " at " + innerWidth; }
    }
    function look(place) {
        var list = gather().sort(function (a, b) { return a.top - b.top; });
        words += list.length;
        list.forEach(function (b, i) {
            var k = b.cut.filter(function (c) { return !c.scrolls; })[0];
            if (k) {
                var by = Math.max(b.bottom - k.bottom, k.top - b.top);
                if (by > LEAST) note(name(k.el) + " cuts " + name(b.el), by, place);
            }
            for (var j = i + 1; j < list.length && list[j].top < b.bottom - MEET; j++) {
                var o = list[j], worst = 0;
                if (b.over !== o.over || Math.abs(b.base - o.base) < 2 || Math.min(b.right, o.right) - Math.max(b.left, o.left) <= 1) continue;
                if (b.el === o.el && b.own && !b.el.matches(".about-verse")) continue;
                parts(b).forEach(function (x) {
                    parts(o).forEach(function (y) {
                        if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1) worst = Math.max(worst, Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top));
                    });
                });
                if (worst > MEET) note(b.el === o.el ? "the lines of " + name(b.el) + " meet" : name(b.el) + " meets " + name(o.el), worst, place);
            }
        });
    }
    function unfold() {
        document.querySelectorAll(".page:not([hidden]) .fold-part:not(.expanded) > .fold-line > .fold-head").forEach(function (h) { if (h.getClientRects().length) h.click(); });
    }
    async function at(place) {
        B.step(place);
        for (var i = 0; i < 2; i++) { unfold(); await B.sleep(300); }
        for (var w of widths) { await B.viewSize(w, 9000); await B.sleep(300); look(place); }
    }
    async function go(hash) { location.hash = hash; await B.sleep(600); }
    function shown(selector) { return Array.from(document.querySelectorAll(selector)).filter(function (e) { return e.getClientRects().length; }); }

    try {
        await document.fonts.ready;
        for (var p of ["home", "devices", "profiles", "extras", "about"]) { await go("#/" + p); await at(p); }
        await go("#/extras");
        for (var key of shown("#page-extras .ex-tile").map(function (t) { return t.getAttribute("data-key"); })) {
            document.querySelector('#page-extras .ex-tile[data-key="' + key + '"] .ex-open').click();
            await B.sleep(400);
            await at("the extra " + key);
            document.querySelector("#page-extras .ex-link").click();
            await B.sleep(300);
        }
        await go("#/settings");
        for (var g = 0; g < shown("#page-settings .st-group-button").length; g++) {
            shown("#page-settings .st-group-button")[g].click();
            await B.sleep(400);
            await at("settings " + g);
        }
        B.step("a controller");
        M.invoke(M.root(), "CreateController", { Type: "PlayStation", Device: null });
        await B.waitFor(function () { return S.navItems().length > 0; }, 10000, "a controller");
        made = S.navItems()[0].PadIndex;
        await go("#/pad/1");
        for (var s = 0; s < shown("#page-pad .section-strip-button").length; s++) {
            shown("#page-pad .section-strip-button")[s].click();
            await B.sleep(500);
            await at("section " + s);
        }
        if (words < 1000) throw new Error("only " + words + " words were found");
        var faults = Object.keys(found).sort(function (a, b) { return found[b].by - found[a].by; }).map(function (k) { return k + " by " + found[k].by.toFixed(1) + " (" + found[k].place + ")"; });
        if (faults.length) throw new Error(faults.length + ": " + faults.join(" || "));
        out.notes.push(words + " words measured at " + widths.join(" and "));
        out.records.push({ line: 0, check: "every letter on the pages stands whole and apart from the next line" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (made >= 0) M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
        await B.sleep(500);
        await B.viewSize();
        location.hash = startHash;
    }
    return out;
})()
