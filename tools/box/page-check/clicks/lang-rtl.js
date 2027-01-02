// Reads the page under a right-to-left language: what
// PadForge keeps left to right there (its FlowDirection="LeftToRight"
// places, Common/TextDirection.cs and Common/BidiText.cs) against the page's
// counterparts.
//
// First a probe in a right-to-left box of this page: TextDirection's own
// examples as the browser draws them, then after BoxPageText.apply, the
// page's port of the rule. Then the box takes Arabic (or --set's "tag"),
// marked as tried so this page stays as it is (shell/shell.js,
// languageChanged), and a frame filling the window loads the page again
// in that language. On each page the frame reads the pinned parts'
// direction, the order of the stick pair and the tile face, the units
// the rule flips against those it would, and a picture is saved
// (cdpShot). What stands below the first screen is read a screen at a
// time.
//
// Three things are drawn only once something is set, so the run sets
// them: the Motion Server turned on, which puts Extras in Use and the line
// under it on Home, each extra's own page with its folds open, and Read
// Your Recording over a snapshot the run saves and deletes again.
//
// A slot shows a section only where its controller has something for it:
// Lights & Sound and Motion & Touch need a device under Driven by that has
// them. A section the slot does not offer has an empty page, so the run
// names it in the notes and does not read it. To have both read, put a
// controller with lights and motion under Driven by first.
//
// The clean-up, which also runs after a failure, removes the frame, puts
// back the language, the slot's tab, the settings group and the Motion
// Server the box held, and deletes that snapshot. A part of it that fails
// keeps none of the others from running. The notes give counts, PadForge's
// words and culture names only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Common/TextDirection.cs");
    var TAG = typeof args.tag === "string" && args.tag ? args.tag : "ar";
    var TRIED = "padforge-language-load";
    var s0 = null, g0 = null, tab0 = null, frame = null, padId = null;
    // The Motion Server's port while the run holds it on, and whether the
    // open review is the run's own.
    var dsu0 = null, saved = false, PORT = 26790;

    function list(v) { return Array.isArray(v) ? v : []; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function dash() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function review() { var r = M.root(); return (r && r.Main && r.Main.RecordingReview) || null; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function pad0() {
        var r = M.root();
        return list(r && r.Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null;
    }
    function shot(name) { if (typeof window.cdpShot === "function") window.cdpShot(JSON.stringify({ name: name })); }

    // Whether a text node's letters and digits stand left to right in its
    // order, from the index from to the index to.
    function readsLeftToRight(node, from, to) {
        var xs = [];
        for (var i = from; i < to; i++) {
            if (/\s/.test(node.nodeValue.charAt(i))) continue;
            var r = document.createRange();
            r.setStart(node, i);
            r.setEnd(node, i + 1);
            var b = r.getBoundingClientRect();
            if (b.width > 0) xs.push(b.left);
        }
        for (var j = 1; j < xs.length; j++) if (xs[j] < xs[j - 1] - 0.5) return false;
        return xs.length > 1;
    }

    // Whether a cut text shows its first letter inside its box.
    function showsStart(el) {
        var r = document.createRange();
        r.setStart(el.firstChild, 0);
        r.setEnd(el.firstChild, 1);
        var b = r.getBoundingClientRect(), box = el.getBoundingClientRect();
        return b.left >= box.left - 0.5 && b.right <= box.right + 0.5;
    }

    // Whether a box runs its number by itself, so that a sign stands before
    // it, with the digits at a side named outright.
    function numberReads(box, side) {
        var cs = box.ownerDocument.defaultView.getComputedStyle(box);
        return cs.unicodeBidi === "plaintext" && (side ? cs.textAlign === side : !/^(start|end)$/.test(cs.textAlign));
    }

    // -- The probe --
    // The examples of TextDirection.cs (11-31, 248-272) and of BidiText.cs:
    // a name with a year in brackets, a name and its license before Arabic,
    // a number label, a value with its minus, a sentence, a value and its
    // unit, in Arabic a file's name that begins with a number, without and
    // with brackets, a number before a name, a word that begins with a
    // number, such a name before a comma, and a cut name. Two numbers with
    // their units and a year before a name keep the line's order.
    function probe() {
        var host = document.createElement("div");
        host.dir = "rtl";
        host.style.cssText = "position:fixed;left:20px;top:20px;width:600px;z-index:100001;background:#000;color:#fff;font:14px sans-serif";
        document.body.appendChild(host);
        var arabic = String.fromCharCode(0x0639, 0x0631, 0x0628, 0x064A);
        var cases = [
            { key: "bracketed year", text: "Xbox One Controller (2015)" },
            { key: "license before Arabic", text: "Igor Budzhak (MIT) " + arabic, upTo: 18 },
            { key: "number label", text: "#1" },
            { key: "minus", text: "-6.5" },
            { key: "name with its number", text: arabic + " 64 Audio U12t.txt", from: 5 },
            { key: "the same with brackets", text: arabic + " 64 Audio U12t (1).txt", from: 5 },
            { key: "number before a name", text: arabic + " 360 Controller", from: 5 },
            { key: "word with its number", text: arabic + " 64-bit Windows 11", from: 5 },
            { key: "name before a comma", text: arabic + " 2.4 GHz Xbox 360, 2 " + arabic, from: 5, upTo: 21, keeps: true },
            { key: "size and rate", text: arabic + " 1920 x 1080 60 Hz", from: 5, keeps: true },
            { key: "year before a name", text: arabic + " 2021 Jan Schmidt", from: 5, keeps: true },
            { key: "sentence", text: "Choose your preferred display language." },
            { key: "value and unit", text: "100 Hz" },
            { key: "cut name", text: "Nintendo Switch Pro Controller", cut: true }
        ];
        var res = {};
        cases.forEach(function (c) {
            var el = document.createElement("div");
            el.textContent = c.text;
            if (c.cut) el.style.cssText = "width:90px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
            host.appendChild(el);
            var read = function () { return c.cut ? showsStart(el) : readsLeftToRight(el.firstChild, c.from || 0, c.upTo || c.text.length); };
            var r = { browser: read() };
            if (window.BoxPageText) {
                window.BoxPageText.apply(el);
                r.flipped = window.BoxPageText.flipped(el);
                // What keeps the line's order has no sign put into it.
                r.after = c.keeps ? el.textContent === c.text : read();
            }
            res[c.key] = r;
        });
        // A box that holds a number, at the side its text starts from and
        // at the other one.
        ["start", "end"].forEach(function (side) {
            var box = document.createElement("input");
            box.setAttribute("inputmode", "decimal");
            box.style.textAlign = side;
            box.value = "-6.5";
            host.appendChild(box);
            if (window.BoxPageText) window.BoxPageText.apply(box);
            res["box, " + side] = { after: numberReads(box, side === "start" ? "right" : "left") };
        });
        // A box for a color, which begins with a sign and holds letters.
        var color = document.createElement("input");
        color.setAttribute("data-number", "");
        color.value = "#FF4D1C";
        host.appendChild(color);
        if (window.BoxPageText) window.BoxPageText.apply(color);
        res["box of a color"] = { after: numberReads(color, "right") };
        // The dir attribute on a drawing, in a right-to-left box.
        var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("dir", "ltr");
        var plain = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        host.appendChild(svg);
        host.appendChild(plain);
        res.svgDir = getComputedStyle(svg).direction;
        res.svgPlain = getComputedStyle(plain).direction;
        host.remove();
        return res;
    }

    // -- The frame's reads --
    // What the rule leaves alone, as shell/text-direction.js does: the
    // native list's options, which the page's own list draws as its own
    // items, and parts that show no text.
    var SKIP = { SCRIPT: 1, STYLE: 1, TEMPLATE: 1, OPTION: 1, TEXTAREA: 1, TITLE: 1 };
    // A drawing's contents are pinned and its own box follows its row
    // (shell/shell.css).
    var PINS = [".sl-dir", ".pm-tag-dir", ".both-marks", ".tg-face", ".dv-stick", ".dv-stage-picture", ".home-picture", ".pr-symbol", "svg *"];

    function reads(fd, fw) {
        var r = { pins: {}, units: 0, flipped: 0, missed: [] };
        var boxes = qa('input[inputmode="decimal"], input[inputmode="numeric"], input[data-number]', fd);
        r.boxes = boxes.length;
        r.boxesOff = boxes.filter(function (b) { return !numberReads(b); }).length;
        PINS.forEach(function (sel) {
            var els = qa(sel, fd);
            if (!els.length) return;
            r.pins[sel] = els.filter(function (e) { return fw.getComputedStyle(e).direction === "ltr"; }).length + "/" + els.length;
        });
        var marks = qa(".both-marks .both-mark", fd);
        if (marks.length === 2) r.lBeforeR = marks[0].getBoundingClientRect().left < marks[1].getBoundingClientRect().left;
        var face = q(".tg-face", fd);
        if (face) {
            var pill = q(".tg-pill", face), dots = qa(".tg-dot", face);
            // The pill stands 20 in from the face's left as drawn, and 80 in
            // when the face is mirrored (TileFace, ThemeGallery.xaml 22-30).
            r.pillLeft = pill ? pill.getBoundingClientRect().left - face.getBoundingClientRect().left < 40 : null;
            r.dotsInOrder = dots.length === 3 && dots[0].getBoundingClientRect().left < dots[2].getBoundingClientRect().left;
        }
        var T = fw.BoxPageText;
        if (T) {
            var all = fd.body.getElementsByTagName("*");
            for (var i = 0; i < all.length; i++) {
                var el = all[i];
                if (el.namespaceURI !== "http://www.w3.org/1999/xhtml" || !el.childNodes.length || SKIP[el.tagName]) continue;
                var text = "", leaf = true;
                for (var k = 0; k < el.childNodes.length; k++) {
                    if (el.childNodes[k].nodeType !== 3) { leaf = false; break; }
                    text += el.childNodes[k].nodeValue;
                }
                if (!leaf || !el.parentElement || fw.getComputedStyle(el.parentElement).direction !== "rtl") continue;
                if (el.hasAttribute("dir") && !T.flipped(el)) continue;
                var want = T.wouldFlip(text, false) || (T.wouldFlip(text, true) && fw.getComputedStyle(el).textOverflow === "ellipsis");
                if (!want) continue;
                r.units++;
                if (T.flipped(el) && el.getAttribute("dir") === "ltr") r.flipped++;
                else if (r.missed.length < 6) r.missed.push((el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/)[0] : el.tagName.toLowerCase()));
            }
        }
        return r;
    }

    // -- The mirror --
    // PadForge's window under a right-to-left language mirrors its whole
    // layout: a Margin, a HorizontalAlignment, a Grid's columns and a
    // StackPanel's order take the other side, and a Path or a picture is
    // drawn mirrored, except inside a part set LeftToRight (WPF's
    // FlowDirection). The browser mirrors the flow of rows and of text
    // alone, and a side a style names as left or right stays put. So each
    // page is read with the same words twice: as it stands, right to left,
    // and with the frame's root set left to right for one synchronous read,
    // after which the root goes back and the page is read right to left
    // again. A page that moved between the two right-to-left reads is read
    // again. Each part's place in the box it is placed in (its parent, its
    // offset parent when absolute, the window when fixed) must mirror, or
    // stay as it is where its parent is kept left to right, as PadForge's
    // pinned parts are. A leaf's text counts as a part of that leaf.
    var XHTML = "http://www.w3.org/1999/xhtml";
    function keyOf(el) {
        if (!el || el.nodeType !== 1) return "window";
        var c = typeof el.className === "string" ? el.className.trim().split(/\s+/)[0] : (el.className && el.className.baseVal || "").split(/\s+/)[0];
        return el.tagName.toLowerCase() + (c ? "." + c : "") + (el.getAttribute("data-ui") ? "[" + el.getAttribute("data-ui") + "]" : "");
    }
    function mirror(fd, fw) {
        var root = fd.documentElement, W = fw.innerWidth, H = fw.innerHeight;
        // A unit the helper turned on the page before is no pinned part.
        function turned(x) { return !!(fw.BoxPageText && fw.BoxPageText.flipped(x)); }
        var parts = [], all = fd.body.getElementsByTagName("*");
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            var html = el.namespaceURI === XHTML;
            if (!html && el.tagName.toLowerCase() !== "svg") continue;
            var drawing = !html || el.tagName === "CANVAS" || el.tagName === "IMG";
            if (SKIP[el.tagName] || (html && el.closest("svg"))) continue;
            var b = el.getBoundingClientRect();
            if (b.width < 1 || b.height < 1 || b.bottom < 0 || b.top > H || b.right < 0 || b.left > W) continue;
            var cs = fw.getComputedStyle(el);
            if (cs.visibility === "hidden") continue;
            // A run inside a line stands where the bidi rules put it, as a
            // Run in a TextBlock does, and the mirror moves only boxes.
            if (html && !drawing && cs.display === "inline") continue;
            var ref = null;
            if (cs.position === "fixed") ref = null;
            else if (cs.position === "absolute") ref = html ? el.offsetParent : el.parentElement;
            else {
                ref = el.parentElement;
                while (ref && ref !== fd.body && ref.getBoundingClientRect().width < 1) ref = ref.parentElement;
            }
            var text = null;
            if (html && el.childNodes.length && /\S/.test(el.textContent)) {
                var leaf = true;
                for (var k = 0; k < el.childNodes.length; k++) if (el.childNodes[k].nodeType !== 3) { leaf = false; break; }
                if (leaf) { text = fd.createRange(); text.selectNodeContents(el); }
            }
            parts.push({
                el: el, ref: ref, text: text,
                refLtr: ref ? fw.getComputedStyle(ref).direction === "ltr" && !turned(ref) : false,
                ownLtr: cs.direction === "ltr" && !turned(el),
                placed: !!(el.style && (el.style.left || el.style.right || el.style.transform)),
                svg: drawing, flips: /matrix\(-/.test(cs.transform)
            });
        }
        function box(r) { return { l: r.left, r: r.right, w: r.width }; }
        function snap() {
            return parts.map(function (pt) {
                var t = pt.text ? pt.text.getBoundingClientRect() : null;
                return {
                    me: box(pt.el.getBoundingClientRect()),
                    ref: pt.ref ? box(pt.ref.getBoundingClientRect()) : { l: 0, r: W, w: W },
                    text: t && t.width > 0 ? box(t) : null
                };
            });
        }
        function same(x, y) {
            for (var i = 0; i < x.length; i++) if (Math.abs(x[i].me.l - y[i].me.l) > 0.5 || Math.abs(x[i].me.w - y[i].me.w) > 0.5) return false;
            return true;
        }
        // The page's text helper turns its units as the page's direction
        // stands (shell/text-direction.js). It watches only a page loaded
        // right to left, so the check runs it at each change.
        function retext() {
            var T = fw.BoxPageText;
            if (!T) return;
            var all = fd.body.getElementsByTagName("*");
            for (var i = 0; i < all.length; i++) T.apply(all[i]);
        }
        var dir0 = root.getAttribute("dir"), rtl, ltr, rtl2, tries = 0;
        do {
            retext();
            void root.offsetWidth;
            rtl = snap();
            root.setAttribute("dir", "ltr");
            retext();
            void root.offsetWidth;
            ltr = snap();
            root.setAttribute("dir", dir0);
            retext();
            void root.offsetWidth;
            rtl2 = snap();
        } while (!same(rtl, rtl2) && ++tries < 3);
        var res = { parts: parts.length, steady: same(rtl, rtl2), groups: {}, placed: {}, icons: {} };
        function off(pt, a, b, pa, pb) {
            // How far the part stands from where the mirror puts it.
            if (Math.abs(a.w - b.w) > 1.5) return null;
            return pt.refLtr ? (a.l - pa.l) - (b.l - pb.l) : (pa.r - a.r) - (b.l - pb.l);
        }
        function note(bag, key, d) {
            var g = bag[key] || (bag[key] = { n: 0, d: [] });
            g.n++;
            if (g.d.length < 3) g.d.push(Math.round(d));
        }
        parts.forEach(function (pt, i) {
            var a = rtl[i], b = ltr[i];
            var d = off(pt, a.me, b.me, a.ref, b.ref);
            var key = keyOf(pt.el) + " in " + keyOf(pt.ref);
            if (d != null && Math.abs(d) > 1.5) note(pt.placed ? res.placed : res.groups, key, d);
            if (a.text && b.text) {
                // A text the helper turned left to right keeps its side while
                // it fits, and a cut one starts at the left, its ellipsis at
                // its end (TextDirection.cs 349-369).
                var cut = fw.BoxPageText && fw.BoxPageText.flipped(pt.el) && a.text.w > a.me.w + 0.5;
                var dt = (pt.ownLtr || cut ? (a.text.l - a.me.l) - (b.text.l - b.me.l) : (a.me.r - a.text.r) - (b.text.l - b.me.l));
                if (Math.abs(a.text.w - b.text.w) <= 1.5 && Math.abs(dt) > 1.5) note(res.groups, "text of " + keyOf(pt.el), dt);
            }
            // A drawing in a mirrored part: PadForge draws a Path there
            // mirrored, and the page's drawing stays as drawn unless a
            // transform flips it.
            if (pt.svg && !pt.refLtr) note(res.icons, keyOf(pt.el) + (pt.flips ? " flipped" : "") + " in " + keyOf(pt.ref), 0);
        });
        function top(bag, n) {
            return Object.keys(bag).sort(function (x, y) { return bag[y].n - bag[x].n; }).slice(0, n).map(function (k) { return k + " x" + bag[k].n + " " + bag[k].d.join("/"); });
        }
        res.count = Object.keys(res.groups).reduce(function (t, k) { return t + res.groups[k].n; }, 0);
        res.list = top(res.groups, 60);
        res.placedList = top(res.placed, 20);
        res.iconList = top(res.icons, 40);
        delete res.groups; delete res.placed; delete res.icons;
        return res;
    }

    // -- The left-to-right snapshot --
    // With --set's "mode" "ltrsnap" each page is read as it stands, left to
    // right, as each part's place by its path from the body, so two runs on
    // two builds can be compared part by part.
    function snapshot(fd, fw) {
        var map = {}, H = fw.innerHeight, W = fw.innerWidth;
        (function walk(el, path) {
            var kids = el.children;
            for (var i = 0; i < kids.length; i++) {
                var c = kids[i], pth = path + "/" + i;
                if (SKIP[c.tagName]) continue;
                var b = c.getBoundingClientRect();
                if (b.width >= 1 && b.height >= 1 && b.bottom >= 0 && b.top <= H && b.right >= 0 && b.left <= W)
                    map[pth + ":" + keyOf(c)] = [b.left, b.top, b.width, b.height].map(function (v) { return Math.round(v * 4) / 4; }).join(",");
                if (c.namespaceURI === XHTML) walk(c, pth);
            }
        })(fd.body, "");
        return map;
    }

    try {
        B.deadline(args.limitMs || 500000);
        location.hash = "#/settings";
        var s = await B.waitFor(function () { return vm(); }, 20000, "Main.Settings");
        if (review()) throw new Error("a recording's review is open on the box at the start, and it covers every page this run reads");
        s0 = s.SelectedLanguage;
        if (typeof s0 !== "string" || !s0) throw new Error("SelectedLanguage is not a culture name on the box");
        // The tile face and the combo boxes this reads stand in General.
        g0 = s.SelectedSettingsGroup;
        if (g0 && g0 !== "General") {
            M.set(s, "SelectedSettingsGroup", "General");
            await B.waitFor(function () { return vm().SelectedSettingsGroup === "General"; }, 5000, "the General group");
        }
        var lang = list(s.AvailableLanguages).filter(function (l) { return l && l.Tag === TAG; })[0];
        if (!lang || lang.IsRightToLeft !== true) throw new Error("the catalog has no right-to-left " + TAG + " row");

        var p = probe();
        out.notes.push("probe: " + JSON.stringify(p));
        if (window.BoxPageText) {
            var bad = Object.keys(p).filter(function (k) { return p[k] && typeof p[k] === "object" && p[k].after === false; });
            if (bad.length) throw new Error("after the rule these still read wrong: " + bad.join(", "));
        }

        var pad = pad0();
        if (pad) { padId = pad.$id; tab0 = pad.SelectedConfigTab; }

        // With --set's "mode" "dir" the box keeps its language, so no other
        // page on the box changes: the frame loads in that language and its
        // root is set right to left, and only the mirror is read.
        var DIRONLY = args.mode === "dir" || args.mode === "ltrsnap", SNAP = args.mode === "ltrsnap";
        if (SNAP) out.snap = {};
        if (!DIRONLY) {
            sessionStorage.setItem(TRIED, lang.Culture);
            M.set(vm(), "SelectedLanguage", lang.Culture);
            await B.waitFor(function () { return vm().SelectedLanguage === lang.Culture; }, 10000, "SelectedLanguage " + lang.Culture);
        }

        // An extra on puts Extras in Use and the line under it on Home. The
        // Motion Server takes a port of the run's own, since another copy of
        // the program may hold the usual one.
        var engine = dash();
        if (!SNAP && (!Array.isArray(args.routes) || args.extras === true) && engine.EnableDsuMotionServer !== true) {
            dsu0 = engine.DsuMotionServerPort;
            M.set(engine, "DsuMotionServerPort", PORT);
            await B.waitFor(function () { return dash().DsuMotionServerPort === PORT; }, 8000, "the run's own port");
            M.set(engine, "EnableDsuMotionServer", true);
            await B.waitFor(function () { return dash().EnableDsuMotionServer === true; }, 8000, "the Motion Server on");
        }

        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;border:0;z-index:100000;background:#000";
        frame.src = "/#/home";
        document.body.appendChild(frame);
        var fw = function () { return frame.contentWindow; };
        if (DIRONLY) {
            await B.waitFor(function () { var w = fw(); return w && w.BoxWords && w.padforge && w.padforge.model && w.padforge.model.root(); }, 20000, "the frame's page");
            if (!SNAP) frame.contentDocument.documentElement.dir = "rtl";
        } else {
            await B.waitFor(function () { var w = fw(); return w && w.BoxWords && w.BoxWords.language && w.BoxWords.language.culture === lang.Culture; }, 20000, "the frame's page in " + TAG);
        }
        if (!SNAP && frame.contentDocument.documentElement.dir !== "rtl") throw new Error("the frame's page is not right to left");

        var ALL = [["home", "#/home"], ["devices", "#/devices"], ["profiles", "#/profiles"], ["settings", "#/settings"],
            ["about", "#/about"], ["extras", "#/extras"], ["pad", "#/pad/1"], ["pad-picture", "#/pad/1", 0], ["pad-mappings", "#/pad/1", 2],
            ["pad-output", "#/pad/1", 17], ["pad-sticks", "#/pad/1", 3], ["pad-rumble", "#/pad/1", 5], ["pad-lights", "#/pad/1", 7],
            ["pad-motion", "#/pad/1", 8], ["pad-macros", "#/pad/1", 1]];
        var ROUTES = Array.isArray(args.routes) ? args.routes : ALL;
        // The extras' own pages and the review are read with every page, or
        // with --set's "extras" and "review" beside a list of routes.
        var EXTRAS = Array.isArray(args.routes) ? args.extras === true : !SNAP;
        var REVIEW = Array.isArray(args.routes) ? args.review === true : !SNAP;
        var mirrorFails = 0;
        var fails = [];

        // The faults of one read of the mirror, added to the run's.
        function took(name, mr) {
            mirrorFails += mr.count;
            if (!mr.steady) fails.push(name + " moved between its right-to-left reads");
        }
        // What stands below the page's first screen, a screen at a time, by
        // the page's own bar.
        async function below(name) {
            var d = frame.contentDocument;
            var page = qa(".page", d).filter(function (p) { return !p.hidden; })[0], screens = 0;
            if (!page) return;
            for (var y = page.clientHeight; y < page.scrollHeight - 2; y += Math.max(200, page.clientHeight - 80)) {
                page.scrollTop = y - 80;
                await B.sleep(250);
                var mr = mirror(d, fw());
                screens++;
                if (mr.count || !mr.steady) out.notes.push(name + " " + Math.round(page.scrollTop) + " down: " + JSON.stringify({ parts: mr.parts, steady: mr.steady, count: mr.count, list: mr.list }));
                took(name + " " + Math.round(page.scrollTop) + " down", mr);
                if (page.scrollTop + page.clientHeight >= page.scrollHeight - 2) break;
            }
            page.scrollTop = 0;
            if (screens) out.notes.push(name + ": " + screens + " more screens read");
        }
        // Whether the slot's strip offers the section that holds a tab
        // (pages/pad.js, SECTION_TABS and tabShows). A strip that is not
        // drawn yet is waited for, and one that never comes fails the run.
        var SECTIONS = [[0, 2, 17], [3, 4, 14], [5, 9, 6, 11, 16], [8, 10, 13], [7, 12], [1, 15]], unread = [];
        async function offered(fp, tab) {
            var strip = await B.waitFor(function () {
                var b = qa("#page-pad .section-strip-button", frame.contentDocument);
                return b.length === SECTIONS.length && b;
            }, 15000, "the strip with its " + SECTIONS.length + " sections");
            var at = SECTIONS.findIndex(function (tabs) { return tabs.indexOf(tab) >= 0; });
            if (at < 0) throw new Error("no section holds the tab " + tab);
            return !strip[at].hidden && (tab !== 17 || fp.OutputTabVisible !== false);
        }
        for (var ri = 0; ri < ROUTES.length; ri++) {
            var name = ROUTES[ri][0];
            B.step("the frame's " + name);
            fw().location.hash = ROUTES[ri][1];
            if (ROUTES[ri].length > 2 && padId != null) {
                await B.sleep(1500);
                var fm = fw().padforge && fw().padforge.model, fp = fm && fm.byId(padId);
                if (fp && !await offered(fp, ROUTES[ri][2])) { unread.push(name); continue; }
                if (fp) fm.set(fp, "SelectedConfigTab", ROUTES[ri][2]);
            }
            await B.sleep(3000);
            var r = DIRONLY ? { pins: {}, units: 0, flipped: 0 } : reads(frame.contentDocument, fw());
            if (!DIRONLY) out.notes.push(name + ": " + JSON.stringify(r));
            if (SNAP) { out.snap[name] = snapshot(frame.contentDocument, fw()); continue; }
            var mr = mirror(frame.contentDocument, fw());
            out.notes.push(name + " mirror: " + JSON.stringify(mr));
            took(name, mr);
            shot("rtl-" + name);
            await B.sleep(800);
            await below(name);
            Object.keys(r.pins).forEach(function (sel) {
                var parts = r.pins[sel].split("/");
                if (parts[0] !== parts[1]) fails.push(name + " " + sel + " " + r.pins[sel]);
            });
            if (r.lBeforeR === false) fails.push(name + " the stick pair stands R before L");
            if (r.pillLeft === false || r.dotsInOrder === false) fails.push(name + " the tile face is mirrored");
            if (r.units !== r.flipped) fails.push(name + " " + (r.units - r.flipped) + " of " + r.units + " units not flipped");
            if (r.boxesOff) fails.push(name + " " + r.boxesOff + " of " + r.boxes + " boxes put a sign behind its number");
        }
        if (unread.length) out.notes.push("not read, since slot 1 does not offer them: " + unread.join(", "));
        if (EXTRAS) {
            var fd = frame.contentDocument;
            var catalog = function () { return q("#page-extras .ex-catalog", fd); };
            B.step("the frame's catalog");
            fw().location.hash = "#/extras";
            var keys = await B.waitFor(function () {
                var t = qa("#page-extras .ex-tile", fd);
                return shows(catalog()) && t.length > 0 && t.map(function (x) { return x.getAttribute("data-key"); });
            }, 15000, "the frame's catalog");
            for (var ki = 0; ki < keys.length; ki++) {
                var key = keys[ki], page = function () { return q('#page-extras .ex-extra-page[data-key="' + key + '"]', fd); };
                B.step("the frame's " + key + " page");
                q('#page-extras .ex-tile[data-key="' + key + '"] .ex-open', fd).click();
                await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 10000, key + "'s page in the frame");
                await B.sleep(500);
                var folds = qa('.fold-head[aria-expanded="false"]', page()).filter(shows);
                folds.forEach(function (f) { f.click(); });
                await B.sleep(700);
                var er = DIRONLY ? { units: 0, flipped: 0 } : reads(fd, fw()), em = mirror(fd, fw());
                out.notes.push(key + ": " + JSON.stringify({ units: er.units, flipped: er.flipped, missed: er.missed, folds: folds.length, parts: em.parts, steady: em.steady, count: em.count, list: em.list }));
                took(key, em);
                if (er.units !== er.flipped) fails.push(key + " " + (er.units - er.flipped) + " of " + er.units + " units not flipped");
                shot("rtl-extra-" + key);
                await B.sleep(500);
                await below(key);
                // The browser keeps which folds stand open, so they close again.
                folds.forEach(function (f) { if (f.isConnected && f.getAttribute("aria-expanded") === "true") f.click(); });
                q(".ex-crumb-link", page()).click();
                await B.waitFor(function () { return shows(catalog()); }, 8000, "the frame's catalog after " + key + "'s page");
            }
        }
        if (REVIEW) {
            B.step("the frame's review");
            saved = true;
            M.invoke(vm(), "SaveDiagSnapshot_Click", null);
            var rows = await B.waitFor(function () {
                var l = qa(".shell-dialog-frame.review .rv-line", frame.contentDocument);
                return review() && l.length > 5 && l;
            }, 20000, "the snapshot's review with its lines in the frame");
            await B.sleep(1500);
            var rr = DIRONLY ? { units: 0, flipped: 0 } : reads(frame.contentDocument, fw()), rm = mirror(frame.contentDocument, fw());
            out.notes.push("review: " + JSON.stringify({ lines: rows.length, units: rr.units, flipped: rr.flipped, missed: rr.missed, parts: rm.parts, steady: rm.steady, count: rm.count, list: rm.list }));
            took("the review", rm);
            if (rr.units !== rr.flipped) fails.push("the review " + (rr.units - rr.flipped) + " of " + rr.units + " units not flipped");
            shot("rtl-review");
            await B.sleep(500);
        }
        if (mirrorFails) fails.push(mirrorFails + " parts stand where PadForge's mirror would not put them");
        if (fails.length) throw new Error(fails.join("; "));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        var put = [], failed = [];
        var part = async function (what, back) {
            try { if (await back()) put.push(what); }
            catch (e) { failed.push(what + ": " + String(e && e.message || e)); }
        };
        if (frame) { frame.remove(); frame = null; }
        // American English goes back through the row's reset
        // (SettingResetCommands.cs 95-99), which leaves the saved
        // language empty as the box held it, and another start
        // language is set again.
        await part("SelectedLanguage", function () {
            if (!s0 || !vm() || vm().SelectedLanguage === s0) return false;
            sessionStorage.setItem(TRIED, s0);
            var english = list(vm().AvailableLanguages).filter(function (l) { return l && l.Tag === "en-US"; })[0];
            if (english && english.Culture === s0) M.invoke(vm(), "ResetSettingCommand", "SelectedLanguage");
            else M.set(vm(), "SelectedLanguage", s0);
            return true;
        });
        await part("SelectedConfigTab", function () {
            var pp = padId != null && tab0 != null ? M.byId(padId) : null;
            if (!pp || pp.SelectedConfigTab === tab0) return false;
            M.set(pp, "SelectedConfigTab", tab0);
            return true;
        });
        await part("SelectedSettingsGroup", function () {
            if (!g0 || !vm() || vm().SelectedSettingsGroup === g0) return false;
            M.set(vm(), "SelectedSettingsGroup", g0);
            return true;
        });
        await part("the Motion Server", async function () {
            if (dsu0 === null) return false;
            M.set(dash(), "EnableDsuMotionServer", false);
            await B.waitFor(function () { return dash().EnableDsuMotionServer === false; }, 8000, "the Motion Server off again");
            M.set(dash(), "DsuMotionServerPort", dsu0);
            await B.waitFor(function () { return dash().DsuMotionServerPort === dsu0; }, 8000, "its port put back");
            return true;
        });
        await part("the snapshot", async function () {
            if (!saved) return false;
            await B.dropRecording();
            return true;
        });
        await part("the start values", async function () {
            await B.sleep(2000);
            var f3 = await B.fresh(), still = [];
            if (s0 && f3.get(vm().$id, "SelectedLanguage") !== s0) still.push("SelectedLanguage");
            if (g0 && f3.get(vm().$id, "SelectedSettingsGroup") !== g0) still.push("SelectedSettingsGroup");
            if (padId != null && tab0 != null && f3.get(padId, "SelectedConfigTab") !== tab0) still.push("SelectedConfigTab");
            try { sessionStorage.removeItem(TRIED); } catch (e) { }
            out.notes.push("clean-up: put back " + (put.length ? put.join(", ") : "nothing") + ". A fresh connection reads "
                + (still.length ? "these still changed: " + still.join(", ") : "every start value"));
            if (still.length) throw new Error(still.join(", ") + " still changed");
            return false;
        });
        if (failed.length) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + failed.join("; ");
        }
    }
    out.records = [];
    return out;
})()
