// The words of the language the box's interface is in. PadForge reads every
// word from its string table in the interface's culture (Strings.Designer.cs,
// Get), and the page keeps PadForge's English words in tables of its own,
// keyed by the same names. /words.js, which the box writes
// (model/PageWords.cs) and the page loads before this file, holds the
// culture's text for every name whose text differs from the English, beside
// a mark of the English it stands for. BoxWords puts that text in place of
// a table's entry when the entry's English carries the mark, so an entry the
// page words its own way keeps its words, and a name the translation leaves
// out stays English, as PadForge shows it (LanguageCatalog.cs 47-51).
//
// The page takes the language's tag, so the browser picks each script's font
// as WPF does from a declared language (UiLanguage.cs 16-30 at 87cb34a07), and its
// direction, which lays the page out right to left for Arabic, Persian, Urdu
// and Central Kurdish (UiLanguage.cs 32-35, LanguageCatalog.cs 199-202).
// Galactic Basic draws the body and display faces in Aurebesh
// (UiLanguage.cs 37-40 and 144-168, shell/shell.css).
(function () {
    "use strict";

    var given = window.BoxStrings;
    var S = given && typeof given === "object" && given.words && typeof given.words === "object"
        ? given : { tag: "en-US", culture: "en-US", dir: "ltr", aurebesh: false, words: {} };

    // FNV-1a over the text's UTF-16 code units, as eight hex digits, as
    // PageWords.Mark works it out.
    function mark(text) {
        var h = 0x811c9dc5;
        for (var i = 0; i < text.length; i++) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        return ("0000000" + h.toString(16)).slice(-8);
    }

    // Puts the language's words in place in a table and hands it back.
    function words(table) {
        for (var key in table) {
            if (!Object.prototype.hasOwnProperty.call(table, key)) continue;
            var own = S.words[key], english = table[key];
            if (own && typeof english === "string" && own[0] === mark(english)) table[key] = own[1];
        }
        return table;
    }

    // Where a sentence stops: a period, question mark or exclamation mark
    // before a space or the text's end, or the stop of a script that may
    // write no space after it: CJK's 3002, FF01 and FF1F, Devanagari's 0964,
    // Arabic's 061F, Urdu's 06D4, Ethiopic's 1362, Armenian's 0589, Khmer's
    // 17D4 and Burmese's 104B.
    var STOPS = "\u3002\uff01\uff1f\u0964\u061f\u06d4\u1362\u0589\u17d4\u104b";
    function stopAt(text, i) {
        var c = text.charAt(i);
        if (STOPS.indexOf(c) >= 0) return true;
        return (c === "." || c === "!" || c === "?") && (i + 1 === text.length || /\s/.test(text.charAt(i + 1)));
    }

    // Thai writes a space between sentences and no stop, and a space around
    // quotes and Latin words too, so these are the words that open the
    // sentences the pages leave out: "while", before the Keyboard style
    // (Strings.th.resx, Menu_Style_Caption), and "keep packages", before
    // PadForge.exe (Pad_Audio_Packages_Desc, Pad_Menus_IconPackages_Desc).
    var THAI_OPENERS = [" \u0e2a\u0e48\u0e27\u0e19", " \u0e40\u0e01\u0e47\u0e1a\u0e41\u0e1e\u0e47\u0e01\u0e40\u0e01\u0e08"];

    // A PadForge text less the sentence that holds needle, for a sentence
    // that is not true on a box. Every translation that carries the text
    // ends a sentence before the needle but Thai, whose sentence starts at
    // its opener and runs to the text's end.
    function withoutSentence(text, needle) {
        var at = typeof text === "string" ? text.indexOf(needle) : -1;
        if (at < 0) return text;
        var start = -1, end = text.length;
        for (var i = at - 1; i >= 0 && start < 0; i--) {
            if (stopAt(text, i)) start = i + 1;
        }
        if (start < 0) {
            THAI_OPENERS.forEach(function (o) { start = Math.max(start, text.lastIndexOf(o, at)); });
        }
        if (start < 0) return text;
        for (var j = at + needle.length; j < text.length; j++) {
            if (stopAt(text, j)) { end = j + 1; break; }
        }
        return text.slice(0, start) + text.slice(end);
    }

    // A PadForge text of several sentences up to the end of its first one.
    // Greek ends a question with its own mark, 037E, or with the semicolon
    // that looks the same. Thai writes no stop and parts its sentences with
    // a space, so its texts are cut at the last one.
    function firstSentence(text) {
        var language = S.tag.split("-")[0];
        if (language === "th") return text.lastIndexOf(" ") > 0 ? text.slice(0, text.lastIndexOf(" ")) : text;
        for (var i = 0; i < text.length; i++) {
            if (stopAt(text, i) || (language === "el" && /[;\u037e]/.test(text.charAt(i)))) return text.slice(0, i + 1);
        }
        return text;
    }

    // A PadForge text less its first aside in parentheses, plain or full
    // width, with the space before it, for an aside that is not true on a
    // box.
    function withoutAside(text) {
        return typeof text === "string" ? text.replace(/\s*[(\uff08][^()\uff08\uff09]*[)\uff09]/, "") : text;
    }

    window.BoxWords = words;
    words.language = { tag: S.tag, culture: S.culture, dir: S.dir, aurebesh: S.aurebesh === true };
    // The build of the program this page came from (model/PageWords.cs,
    // Build), which shell/shell.js compares after each lost connection.
    words.build = typeof S.build === "string" ? S.build : "";
    words.mark = mark;
    words.withoutSentence = withoutSentence;
    words.withoutAside = withoutAside;
    words.firstSentence = firstSentence;

    var root = document.documentElement;
    root.lang = S.tag;
    root.dir = S.dir === "rtl" ? "rtl" : "ltr";
    root.classList.toggle("aurebesh", S.aurebesh === true);
})();
