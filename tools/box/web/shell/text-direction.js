// TextDirection (Common/TextDirection.cs at bb59658c8) for the page. Under a
// right-to-left language, a text with no Hebrew or Arabic-script letter
// that a right-to-left line draws differently reads left to right, and it
// stays where the layout put it (TextDirection.cs 11-31, 170-195, 264-283).
// A right-to-left line draws such a text differently where it has a
// bracket, anything but a letter first or anything but a letter or digit
// last, or where its block cuts it with an ellipsis (208-228), and it draws
// a number label such as "#1" differently too (230-241).
//
// The unit is an element whose children are all text, the page's
// counterpart of a TextBlock, or text and runs: a child that lays out
// inline and holds only text is a Run, whose text is the block's
// (TextBlock.Text, 173). A unit the page pinned itself is left alone,
// as is one drawn turned (264-270). The browser's line breaking has the
// bracket-pair rule WPF lacks (TextDirection.cs 15-21), so Latin bracketed
// stretches inside right-to-left text need no runs of their own
// (BidiText.cs), and this leaves them to it.
//
// UiLanguage sets TextDirection.Watch on every right-to-left window
// (UiLanguage.cs 32-35). Here the page's own direction decides, and the
// work runs once the change under way has finished, ahead of the next
// frame (107-168).
(function () {
    "use strict";

    var LETTER = /\p{L}/u, DIGIT = /\p{Nd}/u, BRACKETS = /[()[\]{}]/;
    var SKIP = { SCRIPT: 1, STYLE: 1, TEMPLATE: 1, OPTION: 1, TEXTAREA: 1, TITLE: 1 };
    var SVG = "http://www.w3.org/2000/svg";
    var flipped = new WeakMap();

    function isLetter(c) { return LETTER.test(c); }
    function isLetterOrDigit(c) { return LETTER.test(c) || DIGIT.test(c); }

    // IsRightToLeftLetter (394-395): a letter in the Hebrew and Arabic
    // blocks and their presentation forms.
    function rightToLeftLetter(c) {
        var n = c.charCodeAt(0);
        return isLetter(c) && ((n >= 0x0590 && n <= 0x08FF) || (n >= 0xFB1D && n <= 0xFDFF) || (n >= 0xFE70 && n <= 0xFEFF));
    }

    // What the text holds: a right-to-left letter, another letter.
    function letters(text) {
        var rtl = false, ltr = false;
        for (var i = 0; i < text.length; i++) {
            var c = text.charAt(i);
            if (rightToLeftLetter(c)) rtl = true;
            else if (isLetter(c)) ltr = true;
        }
        return { rtl: rtl, ltr: ltr };
    }

    // NeedsLeftToRight(string) (208-215).
    function needsLeftToRight(text) {
        var t = (text || "").trim();
        if (!t.length) return false;
        if (BRACKETS.test(t)) return true;
        return !isLetter(t.charAt(0)) || !isLetterOrDigit(t.charAt(t.length - 1));
    }

    // HasNumberSign (230-241).
    function hasNumberSign(text) {
        for (var i = 0; i + 1 < text.length; i++) {
            if (text.charAt(i) === "#" && DIGIT.test(text.charAt(i + 1))) return true;
        }
        return false;
    }

    // FirstStrongDirection (243-251): the direction of the text's first
    // letter, null for a text with no letter.
    function firstStrong(text) {
        text = text || "";
        for (var i = 0; i < text.length; i++) {
            var c = text.charAt(i);
            if (!isLetter(c)) continue;
            return rightToLeftLetter(c) ? "rtl" : "ltr";
        }
        return null;
    }

    // The unit's text, or null where a child is neither text nor a Run.
    function ownText(el) {
        var kids = el.childNodes, text = "";
        if (!kids.length) return null;
        for (var i = 0; i < kids.length; i++) {
            var k = kids[i];
            if (k.nodeType === 3) { text += k.nodeValue; continue; }
            if (!isRun(k)) return null;
            text += k.textContent;
        }
        return text;
    }

    // A Run: an inline element of text only. One the page pinned is not.
    function isRun(el) {
        if (el.nodeType !== 1 || el.namespaceURI === SVG || SKIP[el.tagName]) return false;
        if (el.hasAttribute("dir") && !flipped.has(el)) return false;
        var kids = el.childNodes;
        for (var i = 0; i < kids.length; i++) {
            if (kids[i].nodeType !== 3) return false;
        }
        return getComputedStyle(el).display === "inline";
    }

    // Flip (264-283): left to right, its alignment and its sides kept where
    // they stood. A start or end alignment is mirrored, and padding and
    // margins that follow the element's own direction are kept on the
    // sides they had.
    function flip(el) {
        if (flipped.has(el)) {
            if (el.getAttribute("dir") === "ltr") return;
            // The page drew the element again in place, over the flip.
            flipped.delete(el);
        }
        if (el.hasAttribute("dir")) return;
        var cs = getComputedStyle(el);
        if (cs.transform && cs.transform !== "none") return;
        var before = {
            align: cs.textAlign,
            pl: cs.paddingLeft, pr: cs.paddingRight, ml: cs.marginLeft, mr: cs.marginRight
        };
        var saved = {
            textAlign: el.style.textAlign, paddingLeft: el.style.paddingLeft, paddingRight: el.style.paddingRight,
            marginLeft: el.style.marginLeft, marginRight: el.style.marginRight
        };
        flipped.set(el, saved);
        el.dir = "ltr";
        if (before.align === "start") el.style.textAlign = "right";
        else if (before.align === "end") el.style.textAlign = "left";
        var now = getComputedStyle(el);
        if (now.paddingLeft !== before.pl || now.paddingRight !== before.pr) {
            el.style.paddingLeft = before.pl;
            el.style.paddingRight = before.pr;
        }
        if (now.marginLeft !== before.ml || now.marginRight !== before.mr) {
            el.style.marginLeft = before.ml;
            el.style.marginRight = before.mr;
        }
    }

    // Unflip (285-292).
    // A flip the page drew over is only forgotten.
    function unflip(el) {
        var saved = flipped.get(el);
        if (!saved) return;
        flipped.delete(el);
        if (el.getAttribute("dir") !== "ltr") return;
        el.removeAttribute("dir");
        Object.keys(saved).forEach(function (k) { el.style[k] = saved[k]; });
    }

    // Apply (170-206), for one unit.
    function apply(el) {
        if (!el || el.nodeType !== 1 || el.namespaceURI === SVG || SKIP[el.tagName]) return;
        var text = ownText(el);
        if (text == null) { unflip(el); return; }
        var parent = el.parentElement;
        if (!parent || getComputedStyle(parent).direction !== "rtl") { unflip(el); return; }
        if (wouldFlip(text, false) || (wouldFlip(text, true) && getComputedStyle(el).textOverflow === "ellipsis")) { flip(el); return; }
        unflip(el);
    }

    // Whether Apply flips a text (183-195), for a block that trims or not.
    function wouldFlip(text, trims) {
        text = text || "";
        var has = letters(text);
        if (has.rtl || !(has.ltr || hasNumberSign(text))) return false;
        return needsLeftToRight(text) || (!!trims && text.trim().length > 0);
    }

    var pending = new Set(), queued = false;

    function schedule(el) {
        if (!el) return;
        pending.add(el);
        if (queued) return;
        queued = true;
        requestAnimationFrame(run);
    }

    function run() {
        queued = false;
        var batch = Array.from(pending);
        pending.clear();
        batch.forEach(function (el) { if (el.isConnected) apply(el); });
    }

    function scheduleTree(node) {
        if (node.nodeType === 3) { schedule(node.parentElement); return; }
        if (node.nodeType !== 1) return;
        schedule(node);
        var all = node.getElementsByTagName("*");
        for (var i = 0; i < all.length; i++) schedule(all[i]);
    }

    function start() {
        if (document.documentElement.dir !== "rtl") return;
        new MutationObserver(function (records) {
            records.forEach(function (r) {
                var at = r.target.nodeType === 1 ? r.target : r.target.parentElement;
                if (r.type === "attributes") { schedule(at); return; }
                schedule(at);
                if (at) schedule(at.parentElement);
                if (r.type === "characterData") return;
                r.addedNodes.forEach(scheduleTree);
            });
        }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["dir"] });
        scheduleTree(document.body);
    }

    window.BoxPageText = {
        firstStrong: firstStrong,
        needsLeftToRight: needsLeftToRight,
        wouldFlip: wouldFlip,
        apply: apply,
        flipped: function (el) { return flipped.has(el); }
    };
    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start);
})();
