// TextDirection (Common/TextDirection.cs) for the page. Under a
// right-to-left language, a text with no Hebrew or Arabic-script letter
// that a right-to-left line draws differently reads left to right, and it
// stays where the layout put it (TextDirection.cs 11-31, 248-272, 349-369).
// A right-to-left line draws such a text differently where it has a
// bracket, anything but a letter first or anything but a letter or digit
// last, or where its block cuts it with an ellipsis, and it draws a number
// with a sign differently too, such as "#1" and "-6.5" (HasSignedNumber). A
// box that holds a number, or a color such as "#FF4D1C", is turned for the same
// reason (HoldsNumber).
//
// The unit is an element whose children are all text, the page's
// counterpart of a TextBlock, or text and runs: a child that lays out
// inline and holds only text is a Run, whose text is the block's
// (TextBlock.Text, 251). A unit the page pinned itself is left alone,
// as is one drawn turned (349-355). The browser's line breaking has the
// bracket-pair rule WPF lacks (TextDirection.cs 15-21), so Latin bracketed
// stretches inside right-to-left text need no runs of their own
// (BidiText.cs), and this leaves them to it. A name that begins with a
// number does need one (keepNames).
//
// UiLanguage sets TextDirection.Watch on every right-to-left window
// (UiLanguage.cs 180). Here the page's own direction decides, and the
// work runs once the change under way has finished, ahead of the next
// frame (208-219).
(function () {
    "use strict";

    var LETTER = /\p{L}/u, DIGIT = /\p{Nd}/u, BRACKETS = /[()[\]{}]/;
    var SKIP = { SCRIPT: 1, STYLE: 1, TEMPLATE: 1, OPTION: 1, TEXTAREA: 1, TITLE: 1 };
    var SVG = "http://www.w3.org/2000/svg";
    var flipped = new WeakMap();

    function isLetter(c) { return LETTER.test(c); }
    function isLetterOrDigit(c) { return LETTER.test(c) || DIGIT.test(c); }

    // InRightToLeftBlock, IsRightToLeftLetter and IsLeftToRight (BidiText.cs):
    // the Hebrew and Arabic blocks and their presentation forms, a letter in
    // them, and a letter or a digit that is in none of them.
    function inRightToLeftBlock(c) {
        var n = c.charCodeAt(0);
        return (n >= 0x0590 && n <= 0x08FF) || (n >= 0xFB1D && n <= 0xFDFF) || (n >= 0xFE70 && n <= 0xFEFF);
    }
    function rightToLeftLetter(c) { return inRightToLeftBlock(c) && isLetter(c); }
    function leftToRight(c) { return isLetterOrDigit(c) && !inRightToLeftBlock(c); }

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

    // NeedsLeftToRight(string) (286-292).
    function needsLeftToRight(text) {
        var t = (text || "").trim();
        if (!t.length) return false;
        if (BRACKETS.test(t)) return true;
        return !isLetter(t.charAt(0)) || !isLetterOrDigit(t.charAt(t.length - 1));
    }

    // HasSignedNumber: a sign before a number, a slot's "#1" or a value's
    // minus or plus, as in "-6.5". What stands between two numbers, as in
    // "10-20", is no sign.
    function hasSignedNumber(text) {
        for (var i = 0; i + 1 < text.length; i++) {
            if (!DIGIT.test(text.charAt(i + 1))) continue;
            var c = text.charAt(i);
            if (c === "#" || (c === "-" || c === "+" || c === "\u2212") && (i === 0 || !isLetterOrDigit(text.charAt(i - 1)))) return true;
        }
        return false;
    }

    // FindNumberedName (BidiText.cs): in text[first..last], which holds no
    // bracket and no right-to-left letter, the name that a right-to-left line
    // draws with its number on the other side, as [first, last], or null. It
    // ends before the next comma or full stop, with the numbers in it. It
    // begins with the first number where it is a file's, as in "64 Audio
    // U12t.txt", and where that number and a space stand before a name, as in
    // "360 Controller". Otherwise it begins with the word that has the first
    // letter, as in "64-bit Windows 11". A digit right before the letter stays
    // with it, and so does one sign between two digits. Numbers with their
    // units, such as "1920 x 1080", keep the line's order.
    var STOPS = ".,;:!?\u060C\u061B\u061F\u06D4";
    function numberedName(text, first, last) {
        function at(i) { return text.charAt(i); }
        function space(i) { return /\s/.test(at(i)); }
        // IsOfNumber: a digit, or the one sign between two of them.
        function ofNumber(i) { return DIGIT.test(at(i)) || "+-.,:/".indexOf(at(i)) >= 0 && DIGIT.test(at(i - 1)) && DIGIT.test(at(i + 1)); }
        while (first <= last && !leftToRight(at(first))) first++;
        var letter = first, end, k;
        while (letter <= last && !isLetter(at(letter))) letter++;
        if (letter > last || letter === first) return null;
        end = letter;
        while (end < last && !(STOPS.indexOf(at(end)) >= 0 && space(end + 1))) end++;
        while (!leftToRight(at(end))) end--;
        if (!endsInAnExtension() && !isNumberBeforeName()) {
            var start = letter;
            while (start > first && !space(start - 1)) start--;
            while (!leftToRight(at(start))) start++;
            first = start;
        }
        for (k = first; k < letter; k++) {
            if (!ofNumber(k)) return [first, end];
        }
        return null;

        // A point inside a word, then one to five letters and digits with a
        // letter among them.
        function endsInAnExtension() {
            var dot = end, named = false;
            for (; dot > first && isLetterOrDigit(at(dot)); dot--) named = named || isLetter(at(dot));
            return named && end - dot <= 5 && dot > first && at(dot) === "." && !space(dot - 1);
        }

        // A number, a space and a name, whose first word has a capital, then
        // small letters, and three letters at the least. Most units have not,
        // and the ones that have are in UNITS. A year before a name is none of
        // it, as in "2021 Jan Schmidt".
        function isNumberBeforeName() {
            var gap = letter, stop = letter, i, word;
            while (gap > first && space(gap - 1)) gap--;
            for (i = first; i < gap; i++) {
                if (!ofNumber(i)) return false;
            }
            while (stop <= end && isLetter(at(stop))) stop++;
            word = text.slice(letter, stop);
            return gap < letter && word.length >= 3 && /^\p{Lu}\p{Ll}/u.test(word)
                && !/^(19|20)\p{Nd}\p{Nd}$/u.test(text.slice(first, gap)) && !UNITS.test(word);
        }
    }
    var UNITS = /^([KMG]b(it|ps)|[KMGT]iB)$/;

    // The names of that kind in a text with right-to-left letters. The
    // browser draws "64 Audio U12t.txt" there as "Audio U12t.txt 64", as WPF
    // does. PadForge puts such a name into a left-to-right Run (Split,
    // BidiText.cs), and a name with a bracket pair goes there whole from its
    // number on. Here it goes between Unicode's two signs for that, so the
    // page keeps its own text nodes.
    var ISOLATE = "\u2066", POP = "\u2069";
    function keepNames(el) {
        for (var n = el.firstChild; n; n = n.nextSibling) {
            var t = n.nodeType === 3 ? n.nodeValue : "", out = "", done = 0, i = 0;
            if (!DIGIT.test(t) || t.indexOf(ISOLATE) >= 0) continue;
            while (i < t.length) {
                var j = i, from = i, cuts = [], open = [];
                // A bracket whose partner stands outside the stretch cuts it.
                for (; j < t.length && !rightToLeftLetter(t.charAt(j)); j++) {
                    if (/[([{]/.test(t.charAt(j))) open.push(j);
                    else if (/[)\]}]/.test(t.charAt(j)) && open.pop() === undefined) cuts.push(j);
                }
                cuts.concat(open, j).sort(function (a, b) { return a - b; }).forEach(function (cut) {
                    var name = nameIn(t, from, cut - 1);
                    if (name) {
                        out += t.slice(done, name[0]) + ISOLATE + t.slice(name[0], name[1] + 1) + POP;
                        done = name[1] + 1;
                    }
                    from = cut + 1;
                });
                i = j + 1;
            }
            if (done) n.nodeValue = out + t.slice(done);
        }
    }
    function nameIn(t, first, last) {
        while (first <= last && !leftToRight(t.charAt(first)) && !/[([{]/.test(t.charAt(first))) first++;
        while (last >= first && !leftToRight(t.charAt(last)) && !/[)\]}]/.test(t.charAt(last))) last--;
        if (!BRACKETS.test(t.slice(first, last + 1))) return numberedName(t, first, last);
        return DIGIT.test(t.charAt(first)) ? [first, last] : null;
    }

    // A box that holds a number or a color (HoldsNumber), which its inputmode
    // or its data-number says here. Its text runs as the browser runs a text by
    // itself, so a sign stands before its number, and it keeps the side it
    // stood at. The box keeps the page's direction, and its margins and
    // paddings with it.
    function holdsNumber(el) {
        return el.tagName === "INPUT" && (el.hasAttribute("data-number") || /^(decimal|numeric)$/.test(el.getAttribute("inputmode") || ""));
    }
    function turnBox(el) {
        if (flipped.has(el)) return;
        var align = getComputedStyle(el).textAlign;
        flipped.set(el, { unicodeBidi: el.style.unicodeBidi, textAlign: el.style.textAlign });
        el.style.unicodeBidi = "plaintext";
        if (align === "start") el.style.textAlign = "right";
        else if (align === "end") el.style.textAlign = "left";
    }
    function unturnBox(el) {
        var saved = flipped.get(el);
        if (!saved) return;
        flipped.delete(el);
        el.style.unicodeBidi = saved.unicodeBidi;
        el.style.textAlign = saved.textAlign;
    }

    // FirstStrongDirection (323-331): the direction of the text's first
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

    // Flip (349-369): left to right, its alignment and its sides kept where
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

    // Unflip (371-378).
    // A flip the page drew over is only forgotten.
    function unflip(el) {
        var saved = flipped.get(el);
        if (!saved) return;
        flipped.delete(el);
        if (el.getAttribute("dir") !== "ltr") return;
        el.removeAttribute("dir");
        Object.keys(saved).forEach(function (k) { el.style[k] = saved[k]; });
    }

    // Apply (248-280), for one unit.
    function apply(el) {
        if (!el || el.nodeType !== 1 || el.namespaceURI === SVG || SKIP[el.tagName]) return;
        var parent = el.parentElement;
        if (holdsNumber(el)) {
            if (parent && getComputedStyle(parent).direction === "rtl") turnBox(el);
            else unturnBox(el);
            return;
        }
        var text = ownText(el);
        if (text == null) { unflip(el); return; }
        if (!parent || getComputedStyle(parent).direction !== "rtl") { unflip(el); return; }
        if (wouldFlip(text, false) || (wouldFlip(text, true) && getComputedStyle(el).textOverflow === "ellipsis")) { flip(el); return; }
        unflip(el);
        if (letters(text).rtl) keepNames(el);
    }

    // Whether Apply flips a text (261-272), for a block that trims or not.
    function wouldFlip(text, trims) {
        text = text || "";
        var has = letters(text);
        if (has.rtl || !(has.ltr || hasSignedNumber(text))) return false;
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
        }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["dir", "inputmode", "data-number"] });
        scheduleTree(document.body);
    }

    window.BoxPageText = {
        firstStrong: firstStrong,
        wouldFlip: wouldFlip,
        apply: apply,
        flipped: function (el) { return flipped.has(el); }
    };
    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start);
})();
