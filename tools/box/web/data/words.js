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
// as WPF does from a declared language (UiLanguage.cs 16-30), and its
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

    window.BoxWords = words;
    words.language = { tag: S.tag, culture: S.culture, dir: S.dir, aurebesh: S.aurebesh === true };
    words.mark = mark;

    var root = document.documentElement;
    root.lang = S.tag;
    root.dir = S.dir === "rtl" ? "rtl" : "ltr";
    root.classList.toggle("aurebesh", S.aurebesh === true);
})();
