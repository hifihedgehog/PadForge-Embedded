// Reads the page under a right-to-left language: what
// PadForge keeps left to right there (its FlowDirection="LeftToRight"
// places and Common/TextDirection.cs at bb59658c8) against the page's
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
// (cdpShot). The clean-up puts back the language, the slot's tab and the
// settings group the box held, and removes the frame. The notes give
// counts, PadForge's words and culture names only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Common/TextDirection.cs");
    var TAG = typeof args.tag === "string" && args.tag ? args.tag : "ar";
    var TRIED = "padforge-language-load";
    var s0 = null, tab0 = null, frame = null, padId = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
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

    // -- The probe --
    // TextDirection's examples (TextDirection.cs 17-31, 216-241): a name
    // with a year in brackets, a name and its license before Arabic, a
    // number label, a sentence, a value and its unit, and a cut name.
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
            var read = function () { return c.cut ? showsStart(el) : readsLeftToRight(el.firstChild, 0, c.upTo || c.text.length); };
            var r = { browser: read() };
            if (window.BoxPageText) {
                window.BoxPageText.apply(el);
                r.flipped = window.BoxPageText.flipped(el);
                r.after = read();
            }
            res[c.key] = r;
        });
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
    var PINS = [".sl-dir", ".pm-tag-dir", ".both-marks", ".tg-face", ".dv-stick", ".dv-stage-picture", ".home-picture", ".pr-symbol", "svg"];

    function reads(fd, fw) {
        var r = { pins: {}, units: 0, flipped: 0, missed: [] };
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

    try {
        B.deadline(240000);
        location.hash = "#/settings";
        var s = await B.waitFor(function () { return vm(); }, 20000, "Main.Settings");
        s0 = s.SelectedLanguage;
        if (typeof s0 !== "string" || !s0) throw new Error("SelectedLanguage is not a culture name on the box");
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

        sessionStorage.setItem(TRIED, lang.Culture);
        M.set(vm(), "SelectedLanguage", lang.Culture);
        await B.waitFor(function () { return vm().SelectedLanguage === lang.Culture; }, 10000, "SelectedLanguage " + lang.Culture);

        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;border:0;z-index:100000;background:#000";
        frame.src = "/#/home";
        document.body.appendChild(frame);
        var fw = function () { return frame.contentWindow; };
        await B.waitFor(function () { var w = fw(); return w && w.BoxWords && w.BoxWords.language && w.BoxWords.language.culture === lang.Culture; }, 20000, "the frame's page in " + TAG);
        if (frame.contentDocument.documentElement.dir !== "rtl") throw new Error("the frame's page is not right to left");

        var ROUTES = [["home", "#/home"], ["devices", "#/devices"], ["profiles", "#/profiles"], ["settings", "#/settings"], ["pad", "#/pad/1"], ["pad-sticks", "#/pad/1", 3]];
        var fails = [];
        for (var ri = 0; ri < ROUTES.length; ri++) {
            var name = ROUTES[ri][0];
            B.step("the frame's " + name);
            fw().location.hash = ROUTES[ri][1];
            if (ROUTES[ri].length > 2 && padId != null) {
                await B.sleep(1500);
                var fm = fw().padforge && fw().padforge.model, fp = fm && fm.byId(padId);
                if (fp) fm.set(fp, "SelectedConfigTab", ROUTES[ri][2]);
            }
            await B.sleep(3000);
            var r = reads(frame.contentDocument, fw());
            out.notes.push(name + ": " + JSON.stringify(r));
            shot("rtl-" + name);
            await B.sleep(800);
            Object.keys(r.pins).forEach(function (sel) {
                var parts = r.pins[sel].split("/");
                if (parts[0] !== parts[1]) fails.push(name + " " + sel + " " + r.pins[sel]);
            });
            if (r.lBeforeR === false) fails.push(name + " the stick pair stands R before L");
            if (r.pillLeft === false || r.dotsInOrder === false) fails.push(name + " the tile face is mirrored");
            if (r.units !== r.flipped) fails.push(name + " " + (r.units - r.flipped) + " of " + r.units + " units not flipped");
        }
        if (fails.length) throw new Error(fails.join("; "));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (frame) { frame.remove(); frame = null; }
            var put = [];
            if (padId != null && tab0 != null) {
                var pp = M.byId(padId);
                if (pp && pp.SelectedConfigTab !== tab0) { M.set(pp, "SelectedConfigTab", tab0); put.push("SelectedConfigTab"); }
            }
            // American English goes back through the row's reset
            // (SettingResetCommands.cs 95-99), which leaves the saved
            // language empty as the box held it, and another start
            // language is set again.
            if (s0 && vm() && vm().SelectedLanguage !== s0) {
                sessionStorage.setItem(TRIED, s0);
                var english = list(vm().AvailableLanguages).filter(function (l) { return l && l.Tag === "en-US"; })[0];
                if (english && english.Culture === s0) M.invoke(vm(), "ResetSettingCommand", "SelectedLanguage");
                else M.set(vm(), "SelectedLanguage", s0);
                put.push("SelectedLanguage");
            }
            await B.sleep(2000);
            var f3 = await B.fresh(), still = [];
            if (s0 && f3.get(vm().$id, "SelectedLanguage") !== s0) still.push("SelectedLanguage");
            if (padId != null && tab0 != null && f3.get(padId, "SelectedConfigTab") !== tab0) still.push("SelectedConfigTab");
            try { sessionStorage.removeItem(TRIED); } catch (e) { }
            out.notes.push("clean-up: put back " + (put.length ? put.join(", ") : "nothing") + ". A fresh connection reads "
                + (still.length ? "these still changed: " + still.join(", ") : "every start value"));
            if (still.length) throw new Error("the clean-up left " + still.join(", ") + " changed");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    out.records = [];
    return out;
})()
