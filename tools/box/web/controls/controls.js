// The shared controls: WPF-UI 4.3.0's controls as PadForge's pages use them
// (PadForge bb59658c8), and PadForge's own (PadForge.App/Controls), each
// named after its class, so a page can port its XAML element by element.
// A page writes a control's HTML and calls BoxUI.upgrade(root) once
// that HTML is in the document. Button, CardControl, the plain
// ToggleSwitch, and PadForge's CardBorder, SettingRow and FoldList are CSS
// alone (controls.css). A Slider takes its fill here. The others take
// their behavior here, from the element's data-ui attribute.
(function (global) {
    "use strict";

    var NS = "http://www.w3.org/2000/svg";
    var UI = {};
    var kinds = {};

    function h(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function fire(el, name, detail) {
        el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: detail }));
    }

    // SymbolIcon (wpfui Controls/IconElement/SymbolIcon.cs): one glyph of
    // the Fluent icon font, as wide and tall as its font size. The glyphs
    // come as outlines from controls/symbols.js, whose box is the font's
    // em, so an icon with no size of its own follows the text around it.
    function symbol(name, size, filled) {
        var set = global.BoxSymbols;
        var d = set && (filled ? set.filled : set.regular)[name];
        var s = document.createElementNS(NS, "svg");
        var box = set ? set.box : [500, 500];
        s.setAttribute("width", size ? size : "1em");
        s.setAttribute("height", size ? size : "1em");
        s.setAttribute("viewBox", "0 0 " + box[0] + " " + box[1]);
        s.setAttribute("class", "ui-symbol");
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        if (d) {
            var p = document.createElementNS(NS, "path");
            p.setAttribute("d", d);
            s.appendChild(p);
        } else if (global.console) {
            console.warn("No outline for " + name + (filled ? " (filled)" : "") + ": add it with web/tools/symbols.py.");
        }
        return s;
    }
    UI.symbol = symbol;

    // A SymbolIcon at FontWeight Bold, which FontIcon hands to its
    // TextBlock (wpfui Controls/IconElement/FontIcon.cs 118-137). The
    // Fluent face has no bold, so DirectWrite thickens the glyph with its
    // bold simulation, whose Windows code is not public. Wine's DirectWrite
    // widens the outline by a 24th of the em, all of it to the right, and
    // the advance by a 50th (wine dlls/dwrite/freetype.c 424-430 and font.c
    // 1278-1284, over FreeType's src/base/ftoutln.c 954-955 and 1057-1058).
    // The icon takes the wider advance, and its path carries the outline
    // twice, the second a 24th of the em to the right, which widens it as
    // much. One path fills each pixel once, so a see-through color, as a
    // disabled check's is, stays even where the two overlap. The outlines
    // use M, L, Q and Z alone, each with whole x and y pairs.
    function boldSymbol(name, size) {
        var s = symbol(name, size);
        var p = s.firstChild;
        if (!p) return s;
        var box = global.BoxSymbols.box, wide = box[0] + box[0] / 50, dx = box[0] / 24;
        s.setAttribute("width", size * wide / box[0]);
        s.setAttribute("viewBox", "0 0 " + wide + " " + box[1]);
        var d = p.getAttribute("d"), n = 0;
        p.setAttribute("d", d + d.replace(/[MLQZ]|-?[\d.]+/g, function (t) {
            if (/[MLQZ]/.test(t)) { n = 0; return t; }
            return n++ % 2 ? t : String(+t + dx);
        }));
        return s;
    }

    // An icon takes the place of the element that asked for it, with its
    // classes, its id and its tooltip.
    function replace(el, s) {
        for (var i = 0; i < el.classList.length; i++) s.classList.add(el.classList[i]);
        if (el.id) s.id = el.id;
        if (el.title) {
            var t = document.createElementNS(NS, "title");
            t.textContent = el.title;
            s.insertBefore(t, s.firstChild);
        }
        el.parentNode.replaceChild(s, el);
    }

    kinds.SymbolIcon = function (el) {
        replace(el, symbol(el.getAttribute("data-symbol"), el.getAttribute("data-size"), el.hasAttribute("data-filled")));
    };

    // DecorativeSymbolIcon (PadForge Controls/DecorativeIcons.cs 28-40): a
    // SymbolIcon that only decorates. Every icon here is hidden from screen
    // readers already, so the two draw alike.
    kinds.DecorativeSymbolIcon = kinds.SymbolIcon;

    // DecorativeStrokeIcon (PadForge Controls/DecorativeIcons.cs 42-112):
    // one geometry on a 24 by 24 grid, scaled to a square of data-size (18
    // unless set), with a round stroke data-width wide on the grid (1.7
    // unless set) in the text's color. The geometry is data-d, as path
    // markup, or data-icon, the name of one of the shell's geometries
    // (BoxIcons.LINES, from Resources/Shell.xaml).
    function strokeIcon(d, size, width) {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", size || 18);
        s.setAttribute("height", size || 18);
        s.setAttribute("viewBox", "0 0 24 24");
        s.setAttribute("class", "stroke-icon");
        s.setAttribute("stroke-width", width == null || width === "" ? 1.7 : width);
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d || "");
        s.appendChild(p);
        return s;
    }
    UI.strokeIcon = strokeIcon;

    kinds.DecorativeStrokeIcon = function (el) {
        var name = el.getAttribute("data-icon");
        var lines = global.BoxIcons && global.BoxIcons.LINES;
        var d = el.getAttribute("data-d") || (name && lines && lines[name]);
        if (!d && global.console) console.warn("No geometry for " + (name || "a DecorativeStrokeIcon"));
        replace(el, strokeIcon(d, el.getAttribute("data-size"), el.getAttribute("data-width")));
    };

    // CardExpander (wpfui Controls/CardExpander/CardExpander.xaml): a card's
    // head that opens the content under it. A click or Enter or Space on
    // the head turns it, and the expander says "toggle" with
    // detail.expanded.
    kinds.CardExpander = function (el) {
        var head = el.querySelector(".ui-card");
        var body = el.querySelector(".ui-expander-body");
        if (!head || !body) return;
        head.setAttribute("role", "button");
        if (!head.hasAttribute("tabindex")) head.tabIndex = 0;
        if (!head.querySelector(".ui-expander-chevron")) {
            var chevron = h("span", "ui-expander-chevron");
            chevron.appendChild(symbol("ChevronDown24", 16));
            head.appendChild(chevron);
        }
        function set(open) {
            open = !!open;
            el.classList.toggle("expanded", open);
            head.setAttribute("aria-expanded", open ? "true" : "false");
            body.hidden = !open;
        }
        el.boxExpander = {
            expand: function (open) {
                var was = el.classList.contains("expanded");
                set(open);
                if (was !== !!open) fire(el, "toggle", { expanded: !!open });
            },
            get expanded() { return el.classList.contains("expanded"); }
        };
        set(el.hasAttribute("data-expanded"));
        head.addEventListener("click", function (e) {
            // A control inside the head keeps its own click.
            if (e.target.closest("button, a, input, select, .ui-combo, .ui-toggle") && e.target.closest(".ui-card-content")) return;
            el.boxExpander.expand(!el.boxExpander.expanded);
        });
        head.addEventListener("keydown", function (e) {
            if (e.target !== head || (e.key !== "Enter" && e.key !== " ")) return;
            e.preventDefault();
            el.boxExpander.expand(!el.boxExpander.expanded);
        });
    };

    // ToggleSwitch (wpfui Controls/ToggleSwitch/ToggleSwitch.xaml) with its
    // OnContent and OffContent: the words after the switch follow it.
    kinds.ToggleSwitch = function (el) {
        var input = el.querySelector("input");
        var text = el.querySelector(".ui-toggle-text");
        if (!input || !text) return;
        function sync() {
            var w = el.getAttribute(input.checked ? "data-on" : "data-off");
            if (w != null) text.textContent = w;
        }
        input.addEventListener("change", sync);
        el.boxToggle = { sync: sync };
        sync();
    };

    // CheckBox (wpfui 4.3.0 Controls/CheckBox/CheckBox.xaml 29-224, with
    // PadForge's corners of 4, App.xaml 1180-1187). The page writes a label
    // around its box and its words, and the square goes between them as
    // the bullet of the template's BulletDecorator. Only the square and the
    // words take the pointer, the decorator being the template's only
    // background (65-69), so a press on the control's padding, or on the
    // room its MinWidth leaves past the words, lands on what lies beneath.
    // The check is Checkmark48 at 13 and Bold (84-105). Each time the box
    // is checked while it shows, by a press or by the page, the check is
    // drawn in from its left over a quarter second with CubicEase EaseOut
    // (131-151), clipped as ClipConverter clips it. A box checked as it is
    // made, or while it is hidden, shows its check whole, since the
    // template seeks the storyboard's end on Loaded and on turning visible
    // (153-161). No PadForge check box has a third state (IsThreeState
    // appears nowhere in PadForge.App), so its dash is not drawn.
    kinds.CheckBox = function (el) {
        var input = el.querySelector("input");
        if (!input) return;
        var bullet = h("span", "ui-check-bullet");
        var box = h("span", "ui-check-box");
        var stroke = h("span", "ui-check-stroke");
        var check = boldSymbol("Checkmark48", 13);
        check.classList.add("ui-check-glyph");
        stroke.appendChild(check);
        box.appendChild(stroke);
        bullet.appendChild(box);
        var words = el.querySelector(".ui-check-text");
        if (words) bullet.appendChild(words);
        el.insertBefore(bullet, input.nextSibling);
        var shown = input.checked, loaded = false;
        requestAnimationFrame(function () { loaded = true; });
        function sync() {
            var now = input.checked;
            if (now && !shown && loaded && el.getClientRects().length) {
                check.classList.remove("slide");
                void check.getBoundingClientRect();
                check.classList.add("slide");
            }
            shown = now;
        }
        function done() { check.classList.remove("slide"); }
        check.addEventListener("animationend", done);
        check.addEventListener("animationcancel", done);
        input.addEventListener("change", sync);
        // CheckBox.OnKeyDown (wpf CheckBox.cs 65-85): plus checks the box
        // and minus clears it, from the main keys or the number pad, and
        // neither goes further. The keys are the layout's VK_OEM_PLUS,
        // VK_OEM_MINUS, VK_ADD and VK_SUBTRACT (wpf KeyInterop.cs 355, 363,
        // 582 and 590), which keyCode gives: 187, 189, 107 and 109, and
        // Firefox's own numbers for the first two, 61 or 171 and 173. In
        // other browsers 171 and 173 are the Favorites and the Mute key,
        // which type no character. No modifier is asked for, so with Ctrl held the box takes the keys
        // the browser zooms with. A key pressed with Alt and not Ctrl comes
        // as a system key (wine server/queue.c 2401-2409), which WPF names
        // System (wpf KeyboardDevice.cs 920-923), so the box takes neither.
        // AltGr is Ctrl and Alt together. A key that changes the box raises
        // input and then change, as the browser does for a press.
        input.addEventListener("keydown", function (e) {
            if (e.altKey && !e.ctrlKey) return;
            var types = Array.from(e.key).length === 1;
            var on = e.keyCode === 187 || e.keyCode === 107 || (types && (e.keyCode === 61 || e.keyCode === 171)) ? true :
                e.keyCode === 189 || e.keyCode === 109 || (types && e.keyCode === 173) ? false : null;
            if (on === null) return;
            e.preventDefault();
            e.stopPropagation();
            if (input.checked === on) return;
            input.checked = on;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            input.dispatchEvent(new Event("change", { bubbles: true }));
        });
        el.boxCheck = { sync: sync };
    };

    // Numbers as .NET reads them in a culture, by its NumberFormatInfo. The
    // page's words are English (index.html lang="en"), so a NumberBox reads
    // its text as en-US does under .NET 10 (PadForge.App.csproj 5), which
    // takes the culture from ICU on Windows. These are that runtime's
    // PositiveSign, NegativeSign, NumberDecimalSeparator,
    // NumberGroupSeparator, PositiveInfinitySymbol, NegativeInfinitySymbol,
    // NaNSymbol and NumberNegativePattern for en-US. Its minus is the ASCII
    // one, so AllowHyphenDuringParsing is off.
    var EN_US = {
        positiveSign: "+", negativeSign: "-", decimalSeparator: ".", groupSeparator: ",",
        positiveInfinity: String.fromCharCode(0x221E), negativeInfinity: "-" + String.fromCharCode(0x221E),
        nan: "NaN", negativePattern: 1, hyphen: false
    };

    // char.IsWhiteSpace (Char.cs 404-412): the characters String.Trim takes
    // off both ends of a text.
    function netWhite(c) {
        return (c >= 9 && c <= 13) || c === 32 || c === 0x85 || c === 0xA0 || c === 0x1680 ||
            (c >= 0x2000 && c <= 0x200A) || c === 0x2028 || c === 0x2029 || c === 0x202F ||
            c === 0x205F || c === 0x3000;
    }
    function netTrim(s) {
        var a = 0, b = s.length;
        while (a < b && netWhite(s.charCodeAt(a))) a++;
        while (b > a && netWhite(s.charCodeAt(b - 1))) b--;
        return s.slice(a, b);
    }

    // OrdinalIgnoreCase: the same length, and each character the same as
    // the other's once both are in upper case.
    function sameIgnoringCase(a, b) {
        if (a.length !== b.length) return false;
        for (var i = 0; i < a.length; i++) {
            var x = a.charAt(i), y = b.charAt(i);
            if (x === y) continue;
            var X = x.toUpperCase(), Y = y.toUpperCase();
            if (X.length !== 1 || X !== Y) return false;
        }
        return true;
    }
    function startsIgnoringCase(a, b) { return a.length >= b.length && sameIgnoringCase(a.slice(0, b.length), b); }

    // TryParseFloat's last tries at text that is not a number
    // (Number.Parsing.cs 954-1024): the culture's infinity or NaN in any
    // case, the infinity or NaN after the plus sign, and NaN after the
    // minus sign.
    function parseSymbol(s, f) {
        var t = netTrim(s);
        if (sameIgnoringCase(t, f.positiveInfinity)) return Infinity;
        if (sameIgnoringCase(t, f.negativeInfinity)) return -Infinity;
        if (sameIgnoringCase(t, f.nan)) return NaN;
        if (startsIgnoringCase(t, f.positiveSign)) {
            t = t.slice(f.positiveSign.length);
            if (sameIgnoringCase(t, f.positiveInfinity)) return Infinity;
            return sameIgnoringCase(t, f.nan) ? NaN : null;
        }
        if (startsIgnoringCase(t, f.negativeSign)) {
            if (sameIgnoringCase(t.slice(f.negativeSign.length), f.nan)) return NaN;
            if (f.hyphen && t.charCodeAt(0) === 45 && sameIgnoringCase(t.slice(1), f.nan)) return NaN;
        }
        return null;
    }

    // double.TryParse(text, out d), which WPF-UI's NumberBox reads its text
    // with (ValidateNumberFormatter.cs 35-37): NumberStyles.Float and
    // AllowThousands (Double.cs 415) in the culture f, en-US unless given.
    // TryParseNumber (Number.Parsing.Common.cs 13-278) takes white space and
    // a sign, then digits with group separators after the first digit and
    // before the decimal separator, one decimal separator, an exponent and
    // white space. Past that the text may hold only U+0000
    // (TryStringToNumber and TrailingZeros, 280-307). Number() rounds the
    // digits to the nearest double, as NumberToFloat does. Returns the
    // number, or null when the text holds none.
    function parseDouble(text, f) {
        f = f || EN_US;
        var s = String(text), n = s.length;
        function at(i) { return i < n ? s.charCodeAt(i) : 0; }
        // IsWhite (309).
        function white(c) { return c === 32 || (c >= 9 && c <= 13); }
        function digit(c) { return c >= 48 && c <= 57; }
        // MatchChars (336-372): a plain space stands for a no-break space
        // in the culture's words (IsSpaceReplacingChar, 320).
        function match(i, w) {
            if (!w) return -1;
            for (var k = 0; k < w.length; k++, i++) {
                var cp = at(i), v = w.charCodeAt(k);
                if (cp !== v && !((v === 0xA0 || v === 0x202F) && cp === 32)) return -1;
            }
            return i;
        }
        // MatchNegativeSignChars (323-334).
        function matchMinus(i) {
            var r = match(i, f.negativeSign);
            return r < 0 && f.hyphen && at(i) === 45 ? i + 1 : r;
        }
        var p = 0, ch = at(0), next, minus = false, signed = false;
        var any = false, nonZero = false, point = false, digits = "", scale = 0;
        // White space and one sign. White space after the sign is taken
        // only in the "- n" pattern (2).
        for (;;) {
            if (!white(ch) || (signed && f.negativePattern !== 2)) {
                if (signed) break;
                if ((next = match(p, f.positiveSign)) < 0) {
                    if ((next = matchMinus(p)) < 0) break;
                    minus = true;
                }
                signed = true;
                p = next - 1;
            }
            ch = at(++p);
        }
        // The digits, as 0.digits times ten to the scale. Zeros ahead of
        // the first other digit only move the scale.
        for (;;) {
            if (digit(ch)) {
                any = true;
                if (ch !== 48 || nonZero) {
                    digits += String.fromCharCode(ch);
                    if (!point) scale++;
                    nonZero = true;
                } else if (point) {
                    scale--;
                }
            } else if (!point && (next = match(p, f.decimalSeparator)) >= 0) {
                point = true;
                p = next - 1;
            } else if (any && !point && (next = match(p, f.groupSeparator)) >= 0) {
                p = next - 1;
            } else {
                break;
            }
            ch = at(++p);
        }
        if (!any) return parseSymbol(s, f);
        // The exponent. An E with no digits after it is not one, and the
        // text is read again from the E. Past nine digits the exponent is
        // int.MaxValue on a scale of 0.
        if (ch === 69 || ch === 101) {
            var back = p, below = false;
            ch = at(++p);
            if ((next = match(p, f.positiveSign)) >= 0) {
                ch = at(p = next);
            } else if ((next = matchMinus(p)) >= 0) {
                ch = at(p = next);
                below = true;
            }
            if (digit(ch)) {
                var exp = 0;
                do {
                    if (exp >= 100000000) {
                        exp = 2147483647;
                        scale = 0;
                        while (digit(ch)) ch = at(++p);
                        break;
                    }
                    exp = exp * 10 + ch - 48;
                    ch = at(++p);
                } while (digit(ch));
                scale += below ? -exp : exp;
            } else {
                ch = at(p = back);
            }
        }
        while (white(ch)) ch = at(++p);
        for (; p < n; p++) if (s.charCodeAt(p) !== 0) return parseSymbol(s, f);
        if (!nonZero) return minus ? -0 : 0;
        return Number((minus ? "-0." : "0.") + digits + "e" + scale);
    }

    // Math.Round(value, digits), which rounds half to even (Math.cs
    // 1352-1356): a value whose size is under 1e16 is scaled by the power of
    // ten from the table, rounded to a whole number and scaled back (35-39
    // and 1393-1406). Round (1308-1349) adds 2^52 with the value's sign and
    // takes it away again, which leaves the nearest whole number, ties to
    // even, as a double's sum rounds.
    var POW10 = [1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15];
    function copySign(x, s) { return s < 0 || (s === 0 && 1 / s < 0) ? -Math.abs(x) : Math.abs(x); }
    function netRound(v, digits) {
        if (!(Math.abs(v) < 1e16)) return v;
        var a = v * POW10[digits];
        if (Math.abs(a) < 4503599627370496) {
            var t = copySign(4503599627370496, a);
            a = copySign((a + t) - t, a);
        }
        return a / POW10[digits];
    }

    // double.ToString("G") in the culture f, en-US unless given, which
    // WPF-UI writes a NumberBox's value with (ValidateNumberFormatter.cs
    // 17-20). NaN and the infinities are the culture's words
    // (Number.Formatting.cs 567-591). Another number is written from the
    // fewest digits that read back as the same double, which toExponential
    // gives, as "G" takes them with no precision (474-486). The number is
    // written out in full unless it has more than 17 digits before the
    // point (633) or more than 3 zeros between the point and its first
    // digit. Then it is one digit, the rest after the point, and an E with
    // a sign and at least two digits (FormatGeneral and FormatExponent,
    // Number.Formatting.Common.cs 933-1008). A negative number, -0 too,
    // starts with the culture's minus (222-256).
    function formatDouble(v, f) {
        f = f || EN_US;
        if (v !== v) return f.nan;
        if (v === Infinity) return f.positiveInfinity;
        if (v === -Infinity) return f.negativeInfinity;
        var digits = "", scale = 0;
        if (v !== 0) {
            var e = Math.abs(v).toExponential(), at = e.indexOf("e");
            digits = e.slice(0, at).replace(".", "");
            scale = parseInt(e.slice(at + 1), 10) + 1;
        }
        var out = v < 0 || 1 / v < 0 ? f.negativeSign : "";
        var pos = scale, i = 0, sci = pos > Math.max(digits.length, 17) || pos < -3;
        if (sci) pos = 1;
        if (pos > 0) {
            do {
                out += i < digits.length ? digits.charAt(i++) : "0";
            } while (--pos > 0);
        } else {
            out += "0";
        }
        if (i < digits.length || pos < 0) {
            out += f.decimalSeparator;
            for (; pos < 0; pos++) out += "0";
            out += digits.slice(i);
        }
        if (sci) {
            var x = scale - 1;
            out += "E" + (x < 0 ? f.negativeSign : f.positiveSign) + (Math.abs(x) < 10 ? "0" : "") + Math.abs(x);
        }
        return out;
    }

    // NumberBox (wpfui Controls/NumberBox/NumberBox.xaml 17-24, 128-196):
    // a field with the up and down buttons inline, each 24 square with a 14
    // chevron, 4 from the edge. The buttons and the Up and Down keys step
    // the value by data-step, the SmallChange, 1 unless set, and Page Up and
    // Page Down by the LargeChange, 10 (NumberBox.cs 62-77, 249-277 and
    // 340-341). When Enter comes up and when the focus leaves, the text is
    // read as ValidateInput reads it (465-496): blank text leaves the box
    // with no value, text that holds no number puts the value's text back,
    // and a number is held to data-min and data-max, which are the double's
    // whole range when the page sets none (Minimum and Maximum, 79-91).
    // Escape coming up puts the value's text back (280-302). The value is
    // kept as read, and its text is the value rounded to data-decimals
    // places, the MaxDecimalPlaces, 6 unless set (54-59), and written as
    // "G" writes it (UpdateTextToValue, 448-458). The input says "change"
    // when the value changes. With data-clear the box has the clear
    // button of WPF-UI's own NumberBox style (below).
    kinds.NumberBox = function (el) {
        var input = el.querySelector("input");
        if (!input) return;
        var min = parseFloat(el.getAttribute("data-min"));
        var max = parseFloat(el.getAttribute("data-max"));
        if (isNaN(min)) min = -Number.MAX_VALUE;
        if (isNaN(max)) max = Number.MAX_VALUE;
        var small = parseFloat(el.getAttribute("data-step")) || 1, large = 10;
        var decimals = el.hasAttribute("data-decimals") ? parseInt(el.getAttribute("data-decimals"), 10) : 6;
        // Math.Round takes 0 to 15 places and throws past them (Math.cs 30
        // and 1395-1398).
        if (!(decimals >= 0 && decimals <= 15)) throw new RangeError("data-decimals runs from 0 to 15");
        var last = null;
        // NaN is neither over nor under a limit, so it passes, as in
        // ValidateInput (486-494).
        function clamp(v) {
            if (v == null) return null;
            if (v > max) v = max;
            if (v < min) v = min;
            return v;
        }
        function shown(v) { return v == null ? "" : formatDouble(netRound(v, decimals)); }
        // MoveCaretToTextEnd (499-502).
        function toEnd() {
            var n = input.value.length;
            input.setSelectionRange(n, n);
        }
        // UpdateTextToValue sets the text (448-458), and a TextBox whose
        // text is set puts the caret at its start (wpf TextBox.cs
        // 1648-1656). Setting the same text changes nothing.
        function write(text) {
            if (input.value === text) return;
            input.value = text;
            input.setSelectionRange(0, 0);
            syncClear();
        }
        // ClearButtonEnabled, which WPF-UI's own NumberBox style turns on
        // (NumberBox.xaml 48): with data-clear a clear button stands before
        // the spin buttons, 24 square with a 14 Dismiss, 4 from the edge
        // (110-126). It shows while the input has the keyboard and holds
        // text, as RevealClearButton and HideClearButton set
        // ShowClearButton on each change of the text and of the focus
        // (TextBox.cs 177-244, NumberBox.xaml 224-227). It takes no focus
        // (122). Its click empties the text (OnClearButtonClick, 249-255),
        // which is read as no value on Enter or when the focus leaves. The
        // input says "input", as it does for a typed change of the text.
        var clear = null;
        function syncClear() {
            if (clear) clear.hidden = !(document.activeElement === input && input.value.length > 0);
        }
        // Equals on two double? values (481), where NaN equals NaN.
        function same(a, b) { return a === b || (a !== a && b !== b); }
        // SetCurrentValue, then OnValueChanged (380-408): a new value
        // rewrites the text and says "change". The value the box holds
        // already changes nothing, the text included, since WPF calls a
        // property back only when its value changes (wpf DependencyObject.cs
        // 1512, 3375-3387).
        function commit(v) {
            v = clamp(v);
            if (same(v, last)) return;
            last = v;
            write(shown(v));
            input.dispatchEvent(new Event("change", { bubbles: true }));
        }
        // ValidateInput (465-496).
        function validate() {
            var text = netTrim(input.value);
            if (!text) {
                commit(null);
                return;
            }
            var v = parseDouble(text);
            if (v === null || same(v, last)) write(shown(last));
            else commit(v);
        }
        // StepValue (424-446): the text is read first, and the step goes
        // from the value, or from 0 when there is none. A step that would
        // leave data-min..data-max is not taken. The caret goes to the end
        // either way.
        function stepBy(change) {
            validate();
            var v = (last == null ? 0 : last) + change;
            if (v >= min && v <= max) commit(v);
            toEnd();
        }
        var start = netTrim(input.value);
        last = clamp(start ? parseDouble(start) : null);
        input.value = shown(last);
        input.setAttribute("inputmode", decimals ? "decimal" : "numeric");
        input.setAttribute("role", "spinbutton");
        // The buttons are RepeatButtons (NumberBox.xaml 162-195). A press
        // steps at once (ClickMode Press, RepeatButton.cs 25). While the
        // button is held it steps again after the Delay and then every
        // Interval, but only while the pointer is over it (IsPressed,
        // ButtonBase.cs 146-161 and 503-513), and letting go or losing the
        // window stops it (RepeatButton.cs 107-146 and 208-244). Delay and
        // Interval come from the keyboard's repeat settings (153-176):
        // 500 ms and 33 ms at Windows' defaults. A click with no press
        // behind it, such as a script's or an assistive tool's, steps once.
        // A press leaves the focus in the box, as WPF-UI's RepeatButton is
        // not Focusable (Button.xaml 20-33 and 488), so ButtonBase's Focus
        // call does nothing (ButtonBase.cs 420-422).
        if (el.hasAttribute("data-clear") && !el.querySelector(".ui-clear")) {
            clear = h("button", "ui-clear");
            clear.type = "button";
            clear.tabIndex = -1;
            clear.setAttribute("aria-hidden", "true");
            clear.appendChild(symbol("Dismiss24", 14));
            clear.addEventListener("mousedown", function (e) { e.preventDefault(); });
            clear.addEventListener("click", function () {
                if (input.value.length > 0) {
                    input.value = "";
                    input.dispatchEvent(new Event("input", { bubbles: true }));
                }
                syncClear();
            });
            el.appendChild(clear);
            syncClear();
            input.addEventListener("input", syncClear);
            input.addEventListener("focus", syncClear);
        }
        if (!el.querySelector(".ui-spin")) {
            [["ChevronUp24", small], ["ChevronDown24", -small]].forEach(function (b) {
                var btn = h("button", "ui-spin");
                btn.type = "button";
                btn.tabIndex = -1;
                btn.setAttribute("aria-hidden", "true");
                btn.appendChild(symbol(b[0], 14));
                btn.addEventListener("mousedown", function (e) {
                    e.preventDefault();
                    if (e.button !== 0) return;
                    var over = true, timer = 0;
                    function enter() { over = true; }
                    function leave() { over = false; }
                    // A button taken off the page loses the mouse, which
                    // stops it (OnLostMouseCapture, 235-239).
                    function tick() {
                        if (!btn.isConnected) return stop();
                        if (over) stepBy(b[1]);
                        timer = setTimeout(tick, 33);
                    }
                    // Only the left button's release stops it
                    // (OnMouseLeftButtonUp, 221-229).
                    function stop(e) {
                        if (e && e.type === "mouseup" && e.button !== 0) return;
                        clearTimeout(timer);
                        btn.removeEventListener("mouseenter", enter);
                        btn.removeEventListener("mouseleave", leave);
                        document.removeEventListener("mouseup", stop, true);
                        window.removeEventListener("blur", stop);
                    }
                    btn.addEventListener("mouseenter", enter);
                    btn.addEventListener("mouseleave", leave);
                    document.addEventListener("mouseup", stop, true);
                    window.addEventListener("blur", stop);
                    stepBy(b[1]);
                    timer = setTimeout(tick, 500);
                });
                btn.addEventListener("click", function (e) { if (e.detail === 0) stepBy(b[1]); });
                el.appendChild(btn);
            });
        }
        input.addEventListener("keydown", function (e) {
            var n = { ArrowUp: small, ArrowDown: -small, PageUp: large, PageDown: -large }[e.key];
            if (n) { e.preventDefault(); stepBy(n); }
        });
        // OnPreviewKeyUp (280-302): Enter coming up reads the text and puts
        // the caret at its end, and Escape coming up puts the value's text
        // back. The box takes both.
        input.addEventListener("keyup", function (e) {
            if (e.key === "Enter") {
                validate();
                toEnd();
            } else if (e.key === "Escape") {
                write(shown(last));
            } else {
                return;
            }
            e.stopPropagation();
        });
        input.addEventListener("blur", validate);
        input.addEventListener("blur", syncClear);
        // OnClipboardPaste (414-422, hooked at 245): the text is read, as
        // ValidateInput reads it, before the pasted text goes in. Where
        // that rewrote the text, the paste lands at the start.
        input.addEventListener("paste", validate);
        // The change event the browser raises for typing is replaced by the
        // one commit raises.
        input.addEventListener("change", function (e) { if (!e.isTrusted) return; e.stopImmediatePropagation(); }, true);
        el.boxNumber = {
            get value() { return last; },
            set: function (v) { last = clamp(v); write(shown(last)); }
        };
    };

    // ComboBox (wpfui Controls/ComboBox/ComboBox.xaml; App.xaml 305-318).
    // The page writes a <select>, which keeps the value: the select hides
    // and a box drawn as WPF-UI draws one takes its place. A pick sets the
    // select's value and the select says "change". After the page changes
    // the options or the value itself, it calls BoxUI.refresh(select).
    // With data-closed-keys="ignore" the arrow, Page, Home and End keys do
    // nothing while the list is closed, as PadForge's Preset picker does
    // (PadPage.xaml.cs 5662-5672), so a stray key cannot change the pick.
    // data-closed-keys="mappings" is the guard of PadForge's mapping
    // pickers (MappingComboBox_PreviewKeyDown and KeyStaysOutOfMappings,
    // 5722-5747): on a closed box those keys, with Alt too, and the letter
    // and digit keys, the numpad's included, do nothing and go no further.
    // data-text-search="off" is IsTextSearchEnabled="False" (wpf
    // ItemsControl.cs 1098-1115): typed characters search nothing.
    // data-tip is the ComboBox's own ToolTip, which the closed ComboBox
    // shows in place of the picked item's words. data-size-to-items is
    // ComboBoxWidthBehavior.SizeToItems (below), and data-width-group its
    // WidthGroup (widthGroup). data-max-drop-height is
    // the markup's MaxDropDownHeight (open). When its list opens, the
    // select says "dropdownopened", as the ComboBox raises DropDownOpened
    // (wpf ComboBox.cs 264), and "dropdownclosed" once its popup is
    // gone (close), and a list that is open when the page refreshes the
    // select after changing its options is made again from them
    // (refresh).
    //
    // select.boxItemView is the markup's ItemTemplate: a function the page
    // sets before the upgrade, given an option and its index, that returns
    // the node the option shows. The open list shows each option through
    // it, and the closed box shows the pick through it, as WPF shows the
    // SelectionBoxItem through the ItemTemplate (wpf ComboBox.cs 847-946).
    // The option's words stay its name for a screen reader and its tooltip,
    // and its class names go to its item, as an ItemContainerStyle styles
    // the item's container. With data-box-words the closed box shows the
    // pick's words and not its view, as a template whose box shows
    // SelectedItem.(TextSearch.Text) does (PadPage.xaml 603, the Adaptive
    // Triggers pickers).
    //
    // data-popup-class names classes the open list's popup takes, for a
    // template that draws its own popup, which takes no least width from
    // the box, data-popup-animation="fade" is that Popup's PopupAnimation
    // Fade, and data-drop-gap its VerticalOffset under the box (PadPage.xaml
    // 612-613). A select with data-columns lays its items out in that
    // many columns of equal cells, as an ItemsPanel UniformGrid does (571),
    // in a list that does not scroll, as a popup with no ScrollViewer has
    // none (612-617). Its keys move through the open list as WPF's do
    // there. Up, Down, Left and Right go to the nearest enabled item that
    // way by KeyboardNavigation's rule, and nowhere past the list's edge,
    // as the items stand in a Contained scope (NavigateByLine,
    // ItemsControl.cs 1919-2143, with KeyboardNavigation.cs 1283-1297,
    // 2529-2700 and 2817-2955). Page Up and Page Down go to the item at the
    // list's top or foot nearest the highlighted one's column, as with no
    // ScrollViewer the page is the whole list (in ItemsControl.cs,
    // NavigateByPageInternal 2227-2323 and GetFirstItemOnCurrentPage
    // 2747-2853, with FindElementAtViewportEdge and ComputeRangeScore,
    // KeyboardNavigation.cs 2974-3088 and 3094-3130). Home and End go to
    // the first and the last enabled item.
    //
    // A select with data-pick-template has PadForge's PickTemplateSelector
    // for its ItemTemplateSelector (Controls/PickTemplateSelector.cs, with
    // ShiftActivatorDialog.xaml 54-67): the open list shows each option's
    // words in SemiBold over its data-description, as PickInList does, and
    // the closed box its words alone, as PickClosed does. Its words stay
    // its name for a screen reader, as ChoiceOption.ToString gives its Name
    // (ShiftActivatorDialog.xaml.cs 668-678). Without that attribute the
    // open list shows no description unless the page sets
    // select.boxItemView, as it does for the input picker's template
    // (PadPage.xaml 761-809). The pad page's other described pickers have
    // templates of their own (1607-1628, 1720-1734, 4676-4687 and
    // 4818-4829), which are not drawn.
    //
    // A disabled option is a ComboBoxItem whose IsEnabled is false. The
    // keys step over it: Up, Down, Left, Right, Home and End on the closed
    // box walk to the next enabled option that way and pick nothing where
    // none is left (SelectItemHelper and IsSelectableHelper, wpf
    // ComboBox.cs 1504-1567). In the open list the highlight is the keyboard
    // focus, which only an enabled container takes: by line, by page and at
    // the ends (ItemsControl.cs 2106-2108, 2457-2500 and 2560-2582). The
    // pointer counts as over the nearest enabled element
    // (wpf System/Windows/UIElement.cs 2062-2076, MouseDevice.cs 1502, 1506
    // and 1687), so a disabled item takes no MouseEnter highlight
    // (ComboBoxItem.cs 121-129) and no click, and shows the arrow. WPF-UI
    // draws it in ComboBoxForegroundDisabled (wpfui 4.3.0 ComboBox.xaml
    // 139-141).
    //
    // A hidden option is a collapsed ComboBoxItem: the open list leaves it
    // out, and a pick of it still shows its words in the closed box, since
    // the selection box shows a ComboBoxItem's Content whatever its
    // visibility (wpf ComboBox.cs 847-864). Hidden alone, the keys still
    // reach it, so the page disables it too, as PadForge's code does for
    // such an item (PadPage.xaml.cs 641-685). It is out of the list a
    // screen reader counts, which PadForge reaches by giving the other
    // items their count (ItemAutomationPeer.cs 297-351).
    var openCombo = null;

    // While its list is open the ComboBox holds the mouse (wpf ComboBox.cs
    // 219-220), and it closes the list rather than let the mouse go
    // (1651-1686), so a press of any button outside the list and the box
    // goes to the ComboBox, which closes the list and handles the press
    // (1688-1709): nothing under the pointer has it. The release then goes
    // to what is under the pointer. After any press but a right one it
    // raises no click there, since a button is pressed by its own press and
    // clicks only on a release while pressed (ButtonBase.cs 413-471 and
    // 477-497). After a right press it can open the context menu of what
    // is under the pointer (PopupControlService.cs 190-210), so its release
    // goes on. outsidePress takes the press, and the rest of any but a
    // right one (restOfPress).
    var eating = null;
    function outsidePress(e, close) {
        e.stopPropagation();
        e.preventDefault();
        close();
        if (eating) eating();
        eating = e.button === 2 ? null : restOfPress(e.button === 0 ? "click" : "auxclick", false, e);
    }

    // The rest of a press that a list, a menu or a popup took while it held
    // the mouse: the release, and the click, middle click or context menu
    // that comes of it (last). None of it reaches the page. press is the
    // event that began the taking, the press itself or, for a list, its
    // release. A person's press raises trusted events, and only those are
    // taken, so a click that no press raised, as from a script's click() or
    // a key, goes on. A script's press raises no trusted events, so for one
    // the script's own events are taken instead, until the task that
    // pressed ends. A person's mouse press is taken until its release has run:
    // Chromium (at 971a7443) raises the release's click or middle click with
    // the release, and a right press's context menu with the release on
    // Windows but with the press on macOS and Linux, where the release comes
    // after it (context_menu_on_mouse_up, web_preferences.h 64, read in
    // web_frame_widget_impl.cc 1200-1211 and 1264-1269, and the click in
    // pointer_event_manager.cc 1272-1286). A touch's click comes after its
    // release, so a touch or a pen waits for last. The taking ends as well
    // when the press is canceled or at the next press. With endSoon it ends
    // once the events of the moment have run, for a mouse's release already
    // under way. Returns what ends the taking at once.
    function restOfPress(last, endSoon, press) {
        var types = ["mousedown", "pointerup", "mouseup", "click", "auxclick", "contextmenu"], over = false;
        var person = press.isTrusted, mouse = press.pointerType === "mouse";
        function eat(ev) {
            if (ev.isTrusted !== person) return;
            if (person && (ev.type === "click" || ev.type === "auxclick") && ev.detail === 0) return;
            ev.stopPropagation();
            ev.preventDefault();
            if (person && mouse) {
                if (ev.type === "pointerup") setTimeout(done, 0);
            } else if (ev.type === last) {
                done();
            }
        }
        function done() {
            if (over) return;
            over = true;
            types.forEach(function (t) { global.removeEventListener(t, eat, true); });
            global.removeEventListener("pointerdown", done, true);
            global.removeEventListener("pointercancel", done, true);
        }
        types.forEach(function (t) { global.addEventListener(t, eat, true); });
        global.addEventListener("pointerdown", done, true);
        global.addEventListener("pointercancel", done, true);
        if (endSoon || !person) setTimeout(done, 0);
        return done;
    }

    // ItemsControl's AutoScrollTimeout: four fifths of the double-click time
    // (ItemsControl.cs 3306-3316), which is 500 ms unless the person changed
    // Windows' own. A browser does not tell a page its double-click time.
    var AUTOSCROLL_MS = 400;

    // Where the left button went down, while it is held, for the release of
    // the click that opens a list (watchRelease). A release within
    // PLAIN_CLICK pixels of its press is a plain click: 4 is Windows'
    // MinimumHorizontalDragDistance, from which on a move is a drag.
    var PLAIN_CLICK = 4, heldFrom = null;
    document.addEventListener("pointerdown", function (e) { if (e.button === 0) heldFrom = { x: e.clientX, y: e.clientY }; }, true);
    ["pointerup", "pointercancel"].forEach(function (t) {
        document.addEventListener(t, function (e) { if (t !== "pointerup" || e.button === 0) heldFrom = null; }, true);
    });

    // What the left button's release does while a list is open. Over an
    // item it picks the item and closes the list, wherever the press went
    // down (ComboBoxItem.cs 108-117, ComboBox.cs 1238-1247). A part that
    // handles the release itself keeps it from the ComboBox, whose own
    // handler takes no handled release (Generated/UIElement.cs 731): the
    // box, which is the ToggleButton WPF-UI lays over the ComboBox and
    // handles every one (ButtonBase.cs 477-497), and the list's scroll bar,
    // whose arrows and track are RepeatButtons and whose thumb handles one
    // only while it drags (Thumb.cs 253-264). takes(target) says whether a
    // part of the box handles it. The text of an editable box handles one
    // only while it holds the mouse (TextEditorMouse.cs 327-333), which the
    // ComboBox holds while its list is open. A release anywhere else, off
    // the items, closes the list with nothing picked once the pointer has
    // been over the items since the list opened (OnMouseLeftButtonUp,
    // ComboBox.cs 1745-1760, OnMouseMove, 1762-1802, and the reset as the
    // list opens, 208). The release that picks or closes, and the click
    // that comes of it, reach nothing else. Returns what stops the watch.
    //
    // Once the pointer has been over the items, the left button held off the
    // list scrolls it: on each move (OnMouseMove, 1779-1801) and on a timer
    // that runs while the ComboBox holds the mouse (1186-1211 and
    // 1849-1856). line(way) moves the light a line "Up" or "Down" as the
    // arrow keys do, and says whether it moved: up while the pointer is over
    // the list's top, down from its foot on, and where that moves nothing
    // "Left" or "Right" from its sides on (DoAutoScroll, ItemsControl.cs
    // 3323-3371). A press that a scroll bar's part or an item view's button
    // took holds the mouse itself, so the ComboBox scrolls nothing (Thumb.cs
    // 220, ButtonBase.cs 413-471). The press that opens the list comes
    // before this watch, so the button is read from each move.
    //
    // One release over an item picks nothing here: that of the plain click
    // that opened the list, where the list has moved up over its box and an
    // item now lies under the pointer. WPF picks that item, but its list has
    // the whole monitor to open in, where the page's has only the page's own
    // view, so in a browser a click that only opens a list would pick from
    // it far more often. A press held and moved to an item still picks it.
    function watchRelease(list, choose, shut, takes, line) {
        var entered = false, held = false, taken = false, at = null, opener = heldFrom;
        function overItems(t) { return t !== list && list.contains(t); }
        function pressed(e) {
            opener = null;
            held = e.button === 0;
            taken = held && !!e.target.closest && !!list.parentNode && list.parentNode.contains(e.target)
                && !!e.target.closest(".ui-scrollbar-line, .ui-scrollbar-track, .ui-scrollbar-thumb, [data-own-press]");
        }
        function released() { held = taken = false; }
        function scroll() {
            if (!entered || !held || taken || !at) return;
            var r = list.getBoundingClientRect();
            if (at.y < r.top ? line("Up") : at.y >= r.bottom && line("Down")) return;
            if (at.x < r.left) line("Left");
            else if (at.x >= r.right) line("Right");
        }
        function barTakes(t, e) {
            var part = t.closest(".ui-scrollbar-line, .ui-scrollbar-track, .ui-scrollbar-thumb");
            if (!part || !list.parentNode || !list.parentNode.contains(part)) return false;
            return !part.classList.contains("ui-scrollbar-thumb") || part.hasPointerCapture(e.pointerId);
        }
        function moved(e) {
            if (overItems(e.target)) entered = true;
            held = (e.buttons & 1) !== 0;
            at = { x: e.clientX, y: e.clientY };
            scroll();
        }
        function up(e) {
            var t = e.target;
            if (e.button !== 0 || !t || !t.closest) return;
            var it = t.closest(".ui-combo-item");
            if (it && list.contains(it)) {
                if (it.getAttribute("aria-disabled")) return;
                // A button an item view holds, marked data-own-press, keeps
                // its press: a ButtonBase marks the press handled, so the
                // ComboBoxItem is not picked and the list stays open
                // (ButtonBase.cs 413-418, ComboBoxItem.cs 93-117).
                if (t.closest("[data-own-press]")) return;
                e.stopPropagation();
                restOfPress("click", e.pointerType === "mouse", e);
                var plain = opener && Math.abs(e.clientX - opener.x) < PLAIN_CLICK && Math.abs(e.clientY - opener.y) < PLAIN_CLICK;
                opener = null;
                if (plain) return;
                choose(+it.dataset.index);
            } else if (entered && !overItems(t) && !takes(t) && !barTakes(t, e)) {
                e.stopPropagation();
                restOfPress("click", e.pointerType === "mouse", e);
                shut();
            }
        }
        document.addEventListener("pointerdown", pressed, true);
        document.addEventListener("pointermove", moved, true);
        document.addEventListener("pointerup", released, true);
        document.addEventListener("pointercancel", released, true);
        document.addEventListener("pointerup", up, true);
        var timer = global.setInterval(scroll, AUTOSCROLL_MS);
        return function () {
            global.clearInterval(timer);
            document.removeEventListener("pointerdown", pressed, true);
            document.removeEventListener("pointermove", moved, true);
            document.removeEventListener("pointerup", released, true);
            document.removeEventListener("pointercancel", released, true);
            document.removeEventListener("pointerup", up, true);
        };
    }

    // ComboBoxWidthBehavior.WidthGroup (Common/ComboBoxWidthBehavior.cs
    // 35-37 and 223-246): each member of a group sized to its items keeps
    // its own measure, and every member on the page, hidden ones included,
    // since ReapplyGroup tests IsLoaded and not visibility, takes the
    // group's widest measure, no wider than its own MaxWidth. A member not
    // measured yet counts once it is.
    // A combo box's open list, placed as WPF places a ComboBox's Popup (wpf
    // Popup.cs, Placement Bottom), with the page's view for the monitor.
    // gap is the Popup's VerticalOffset, which moves the box's corners down
    // first (2298 and 2343). margin is the popup's round the list, at its
    // sides and foot and not over it: WPF-UI gives its list 30
    // (LIST_MARGIN), and a template's own popup may have none.
    //
    // First the popup, its margin with it, is held to the taller of the
    // room under the box and the room over it, to the view's width, and to
    // three quarters of the view's area (GetPopupRootLimits and
    // RestrictSize, 2222-2263 and 2618-2645, PopupRoot.cs 137-200). The
    // list then scrolls in what is left. Then the list goes under the box,
    // its top left on the box's bottom left, or over it, its bottom left on
    // the box's top left (2513-2514): over it only where more of the list
    // itself shows there, by more than Popup's tolerance of 0.01
    // (2046-2113 and 2899). Under a right-to-left line the box's corners
    // come through its mirrored transform, so the right edges meet
    // (2345-2358). Last the popup, margin and all, moves onto the view,
    // from its right edge or else its left, and from its foot or else its
    // top (2123-2206).
    //
    // least is the width the list takes from its box, or 0. A box wider than
    // the view leaves for the list keeps the list to that room, where WPF
    // cuts off what is past it.
    var LIST_MARGIN = 30;
    function placeList(popup, list, box, gap, margin, least) {
        var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        var r = box.getBoundingClientRect(), top = r.top + gap, bottom = r.bottom + gap;
        var room = Math.max(0, vw - 2 * margin);
        popup.style.maxWidth = room + "px";
        popup.style.minWidth = least > 0 ? Math.min(least, room) + "px" : "";
        // The list's own height, from its style's cap or the markup's, kept
        // while a shorter view holds it to less.
        var scrolled = list.scrollTop;
        if (list.boxCap === undefined) list.boxCap = list.style.maxHeight;
        list.style.maxHeight = list.boxCap;
        popup.classList.remove("cut");
        // The browser fits a popup to the room right of its left edge, and
        // WPF measures it with no limit.
        popup.style.left = "0px";
        var size = popup.getBoundingClientRect(), w = size.width, h = size.height;
        var limit = Math.max(0, Math.min(vh, 0.75 * vw * vh / (w + 2 * margin), Math.max(vh - bottom, top)));
        if (h + margin - limit > 0.01) {
            var rest = h - list.getBoundingClientRect().height;
            list.style.maxHeight = Math.max(0, limit - margin - rest) + "px";
            popup.classList.add("cut");
            h = popup.getBoundingClientRect().height;
            list.scrollTop = scrolled;
        }
        var left = getComputedStyle(box).direction === "rtl" ? r.right - w : r.left;
        function shows(y) {
            return Math.max(0, Math.min(left + w, vw) - Math.max(left, 0)) * Math.max(0, Math.min(y + h, vh) - Math.max(y, 0));
        }
        var above = shows(bottom) < w * h - 0.01 && shows(top - h) - shows(bottom) > 0.01;
        var y = above ? top - h : bottom;
        if (left + w + margin > vw) left = vw - w - margin;
        else if (left - margin < 0) left = margin;
        if (y + h + margin > vh) y = vh - h - margin;
        else if (y < 0) y = 0;
        popup.classList.toggle("above", above);
        popup.style.left = left + "px";
        popup.style.top = y + "px";
    }

    // WPF places an open popup again each time its content's size changes
    // (Popup.cs 1871-1876), as when a script's font comes in after a list
    // that names each language in its own opens. Gives back what ends the
    // watch.
    function placeAgainOnResize(popup, place) {
        if (typeof ResizeObserver !== "function") return function () { };
        var w = popup.offsetWidth, h = popup.offsetHeight;
        var ro = new ResizeObserver(function () {
            if (popup.offsetWidth === w && popup.offsetHeight === h) return;
            w = popup.offsetWidth;
            h = popup.offsetHeight;
            place();
        });
        ro.observe(popup);
        return function () { ro.disconnect(); };
    }

    function widthGroup(name) {
        var boxes = [], most = 0;
        var selects = document.querySelectorAll("select[data-width-group][data-size-to-items]");
        for (var i = 0; i < selects.length; i++) {
            var b = selects[i].getAttribute("data-width-group") === name && selects[i].boxCombo ? selects[i].boxCombo.box : null;
            if (!b || !b.isConnected || !(b.boxMeasured > 0)) continue;
            boxes.push(b);
            if (b.boxMeasured > most) most = b.boxMeasured;
        }
        boxes.forEach(function (b) {
            var max = parseFloat(getComputedStyle(b).maxWidth);
            b.style.width = (isFinite(max) ? Math.min(most, max) : most) + "px";
        });
    }

    // While a ComboBox's list is open, the ComboBox holds the mouse (wpf
    // ComboBox.cs 219-220), so every wheel comes to it, and it takes each
    // one (OnMouseWheel, 1161-1167). Over the list, the list's ScrollViewer
    // takes the wheel and scrolls if it can (ScrollViewer.cs 1101-1117).
    // Nothing else on the page scrolls by the wheel then. Returns the
    // listener for the document while the list is open.
    function holdWheel(list) {
        return function (e) {
            if (list.contains(e.target) && e.deltaY &&
                (e.deltaY < 0 ? list.scrollTop > 0 : list.scrollTop + list.clientHeight < list.scrollHeight - 0.5)) return;
            e.preventDefault();
        };
    }

    // String.StartsWith with ignoreCase in the current culture
    // (TextSearch.cs 425).
    var anyCase = new Intl.Collator(undefined, { sensitivity: "accent" });

    // How much of word matches typed from its start, in any case, or -1
    // where word does not start with typed
    // (GetMatchingPrefixAndRemainingTextLength, TextSearch.cs 290-342).
    function prefixLength(word, typed) {
        if (!typed || !word) return -1;
        if (word.length < typed.length) return anyCase.compare(word, typed) === 0 ? word.length : -1;
        for (var i = typed.length, j = i + 1; i >= 1 || j <= word.length; i--, j++) {
            if (i >= 1 && anyCase.compare(word.slice(0, i), typed) === 0) return i;
            if (j <= word.length && anyCase.compare(word.slice(0, j), typed) === 0) return j;
        }
        return -1;
    }

    // TextSearch (wpf TextSearch.cs 179-256 and 367-490), which a ComboBox
    // and a ListBox turn on (ComboBox.cs 45, ListBox.cs 65) and ItemsControl
    // runs on each character typed (ItemsControl.cs 1640-1658). The search
    // starts at the last match while one is held, else at the first item,
    // goes round the list once, and takes the first item whose words start
    // with what was typed, in any case. A repeated character that matches
    // nothing longer goes on to the next item that starts with what was
    // typed before it. A match is held for twice the double-click time
    // (692-701), 1 s at Windows' default, which a page cannot read.
    //
    // count() is how many items there are, words(i) an item's words for the
    // search, and go(i, e) takes the match, with the event the character
    // came by. An item's words are what GetPrimaryText reads (563-600): its
    // TextSearch.Text, its TextPath or DisplayMemberPath member, its
    // content's text, else its ToString, which is the name of its type for
    // an item that has none of its own. An item with no words matches
    // nothing.
    //
    // A list whose items' words the page does not hold gives far(start,
    // next, prior, done) in place of words. It runs look() where the words
    // are and calls done(at, used) with what that gives. The keys typed
    // before the answer wait for it, as they do for WPF's own search.
    function textSearch(count, words, go, far) {
        var held = false, prefix = "", chars = [], at = -1, timer = 0, waiting = null, round = 0;
        function reset() {
            clearTimeout(timer);
            waiting = null;
            round++;
            held = false;
            prefix = "";
            chars = [];
            at = -1;
        }
        function hold() {
            clearTimeout(timer);
            timer = setTimeout(reset, 1000);
        }
        // FindMatchingPrefix (367-490): the item whose words start with
        // next, from start on and round the list, else the first past start
        // whose words start with prior, which is empty when no character
        // repeats.
        function look(start, next, prior) {
            var total = count(), fallback = -1;
            for (var i = start; i < total; ) {
                var text = words(i);
                if (prefixLength(text, next) >= 0) return { at: i, used: true };
                if (prior && fallback < 0 && i !== start && prefixLength(text, prior) >= 0) fallback = i;
                if (++i >= total) i = 0;
                if (i === start) break;
            }
            return { at: fallback, used: false };
        }
        // DoSearch (178-252).
        function type(ch, e) {
            // A held match past the end of a list made shorter finds
            // nothing, as FindMatchingPrefix's loop does not run (414).
            var start = held ? at : 0;
            var last = chars[chars.length - 1];
            var repeated = last !== undefined && anyCase.compare(last, ch) === 0;
            var next = prefix + ch;
            function take(found, used) {
                if (found >= 0) {
                    if (!held || found !== start) {
                        go(found, e);
                        at = found;
                    }
                    if (used) {
                        prefix = next;
                        chars.push(ch);
                    }
                    held = true;
                }
                if (held) hold();
            }
            if (!far) {
                var r = look(start, next, repeated ? prefix : "");
                take(r.at, r.used);
                return;
            }
            clearTimeout(timer);
            waiting = [];
            var mine = ++round;
            far(start, next, repeated ? prefix : "", function (found, used) {
                if (mine !== round) return;
                var keys = waiting;
                waiting = null;
                take(found, used);
                keys.forEach(function (k) { k(); });
            });
        }
        // DeleteLastCharacter (262-283).
        function back() {
            if (!held || !chars.length) return;
            prefix = prefix.slice(0, prefix.length - chars.pop().length);
            hold();
        }
        // Runs a key now, or after the keys the search still owes.
        function turn(key) {
            if (waiting) waiting.push(function () { turn(key); });
            else key();
        }
        return {
            // Whether characters are held, when a Space joins them.
            typing: function () { return prefix !== "" || !!waiting; },
            type: function (ch, e) { turn(function () { type(ch, e); }); },
            back: function () { turn(back); },
            // A key of the list's own, in its turn.
            turn: turn,
            reset: reset
        };
    }

    // Within a thousandth counts as equal, as DoubleUtil's closeness does
    // for WPF's layout.
    var CLOSE = 1e-3;

    // ComputeRangeScore (KeyboardNavigation.cs 3094-3130): how much two
    // spans share, less than nothing by the gap where they part.
    function spanShare(a0, a1, b0, b1) {
        if (a0 > b0 + CLOSE) {
            var t0 = a0, t1 = a1;
            a0 = b0; a1 = b1; b0 = t0; b1 = t1;
        }
        return a1 < b1 - CLOSE ? a1 - b0 : b1 - b0;
    }

    // GetFirstItemOnCurrentPage with no ScrollViewer (ItemsControl.cs
    // 2747-2853): FindElementAtViewportEdge (KeyboardNavigation.cs
    // 2974-3088) takes the item with the highest top for Page Up, or the
    // lowest foot for Page Down, and of those the one that shares the most
    // of the span across of the item the key goes from, whose rectangle is
    // s. all holds the items, each { at, r }, its place and its rectangle.
    function listEdge(all, s, down) {
        var best = -1, bestEdge = 0, bestShare = 0;
        all.forEach(function (c) {
            var edge = down ? c.r.bottom : -c.r.top;
            var share = spanShare(s.left, s.right, c.r.left, c.r.right);
            if (best < 0 || edge > bestEdge + CLOSE ||
                (Math.abs(edge - bestEdge) <= CLOSE && share > bestShare + CLOSE)) {
                best = c.at;
                bestEdge = edge;
                bestShare = share;
            }
        });
        return best;
    }

    // The last row whole in the list's view going down, or the first going
    // up (GetFirstItemOnCurrentPage, ItemsControl.cs 2747-2853).
    function wholeRow(list, rows, down) {
        var view = list.getBoundingClientRect(), last = -1;
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i].getBoundingClientRect();
            if (r.top < view.top - 0.5 || r.bottom > view.bottom + 0.5) continue;
            if (!down) return i;
            last = i;
        }
        return last;
    }

    // Page Up and Page Down in a list with a scroll view of its own
    // (NavigateByPage, ItemsControl.cs 2193-2323): from the row the key
    // comes from, brought into view, to the first or the last row on the
    // page. When it is there already, the list scrolls a page and the key
    // goes to the first or the last row on that page.
    function pageRow(list, rows, at, down) {
        rows[at].scrollIntoView({ block: "nearest", inline: "nearest" });
        var to = wholeRow(list, rows, down);
        if (to === at) {
            var before = list.scrollTop;
            list.scrollTop = before + (down ? list.clientHeight : -list.clientHeight);
            if (list.scrollTop !== before) to = wholeRow(list, rows, down);
        }
        return to < 0 ? at : to;
    }

    // The keys a ListBox takes that a page's list would otherwise write out
    // for itself (OnKeyDown, wpf ListBox.cs 305-500, and ItemsControl.cs
    // 1640-1679): the letters of its text search, Backspace, which takes the
    // last of them off, Home and End, and Page Up and Page Down. The arrows,
    // Space and the presses are the page's own, and Space is the search's
    // while letters are held (412-423).
    //
    // rows() gives the rows' elements in their order. words(i) is a row's
    // words for the search (textSearch). go(i, e) moves the focus to a row,
    // brings it into view and picks it as the list's selection mode does
    // (FocusItem, 898-932 and 965-976). on() says whether the list takes
    // keys, when it can be off. whole is true for a list with no scroll view
    // of its own, whose page is the whole list.
    //
    // The keys are taken on their way down, so a row's own handler never
    // sees one the list has used. A character counts only on a row itself,
    // since only text from the list or an item's container is searched
    // (1645-1646). AltGr is Control and Alt together. A key with Alt alone
    // reaches a ListBox as a system key, which it leaves.
    //
    // The row that takes the focus is the list's one tab stop from then on,
    // picked or not (TabNavigation Once, ListBox.cs 62, and
    // KeyboardNavigation.cs, GetActiveElement), and is brought into view.
    function listKeys(list, o) {
        function go(to, e) {
            o.go(to, e);
            var rows = o.rows(), at = rows[to];
            if (!at || document.activeElement !== at) return;
            if (at.tabIndex !== 0) rows.forEach(function (r) { r.tabIndex = r === at ? 0 : -1; });
            at.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
        var search = textSearch(function () { return o.rows().length; }, o.words, go);
        list.addEventListener("keydown", function (e) {
            if (e.isComposing || e.metaKey || (e.altKey && !e.ctrlKey) || (o.on && !o.on())) return;
            var rows = o.rows(), at = -1, k = e.key, to = -1;
            for (var i = 0; i < rows.length && at < 0; i++) if (rows[i].contains(e.target)) at = i;
            if (at < 0) return;
            if (k === "Backspace") {
                search.back();
                return;
            }
            if (Array.from(k).length === 1) {
                if (e.target !== rows[at] || e.ctrlKey !== e.altKey) return;
                if (k === " " && (e.shiftKey || e.ctrlKey || !search.typing())) return;
                e.preventDefault();
                e.stopPropagation();
                search.type(k, e);
                return;
            }
            if (e.altKey) return;
            if (k === "Home") to = 0;
            else if (k === "End") to = rows.length - 1;
            else if (k !== "PageUp" && k !== "PageDown") return;
            else if (!o.whole) to = pageRow(list, rows, at, k === "PageDown");
            else to = listEdge(rows.map(function (r, n) { return { at: n, r: r.getBoundingClientRect() }; }),
                rows[at].getBoundingClientRect(), k === "PageDown");
            e.preventDefault();
            e.stopPropagation();
            go(to, e);
        }, true);
    }

    // The place in rows of the one stop Tab makes in a list drawn with row
    // at picked, or none at -1: the row with the focus, which a key with
    // Control can have moved off the picked one, else the picked row, else
    // the first (GetActiveElement, as above).
    function listStop(rows, at) {
        var on = rows.indexOf(document.activeElement);
        return on >= 0 ? on : at >= 0 && at < rows.length ? at : 0;
    }

    kinds.ComboBox = function (select) {
        var box = h("button", "ui-combo");
        box.type = "button";
        for (var i = 0; i < select.classList.length; i++) box.classList.add(select.classList[i]);
        box.style.cssText = select.style.cssText;
        // A ComboBox gives a screen reader its name and its value apart, the
        // value its pick's text (ComboBoxAutomationPeer.cs, IValueProvider).
        // A button named by its label would hide the pick.
        box.setAttribute("role", "combobox");
        box.setAttribute("aria-haspopup", "listbox");
        box.setAttribute("aria-expanded", "false");
        var label = select.getAttribute("aria-label");
        if (label) box.setAttribute("aria-label", label);
        var text = h("span", "ui-combo-text");
        var chevron = h("span", "ui-combo-chevron");
        chevron.appendChild(symbol("ChevronDown24", 11));
        box.appendChild(text);
        box.appendChild(chevron);
        select.hidden = true;
        select.tabIndex = -1;
        select.parentNode.insertBefore(box, select.nextSibling);

        var popup = null, list = null, items = [], hi = -1, made = null, marked = -1, wheel = null, resized = null;
        var guardsMappings = select.getAttribute("data-closed-keys") === "mappings";
        var ignoreClosedKeys = guardsMappings || select.getAttribute("data-closed-keys") === "ignore";
        // IsTextSearchEnabled, true on a ComboBox (wpf ComboBox.cs 45).
        var searches = select.getAttribute("data-text-search") !== "off";
        // A UniformGrid's columns, or 0 for the stock list (data-columns).
        var columns = parseInt(select.getAttribute("data-columns"), 10) || 0;
        var boxWords = select.hasAttribute("data-box-words");
        // A template's own popup (data-popup-class), and its PopupAnimation
        // where data-popup-animation is "fade". The popup that fades out
        // after its list closes, while it does.
        var popupLooks = select.getAttribute("data-popup-class") || "";
        var fades = select.getAttribute("data-popup-animation") === "fade";
        var fading = null;

        function refresh() {
            var o = select.options[select.selectedIndex];
            text.textContent = o ? o.textContent : (select.getAttribute("data-placeholder") || "");
            if (o && select.boxItemView && !boxWords) {
                text.textContent = "";
                text.appendChild(select.boxItemView(o, select.selectedIndex));
            }
            text.classList.toggle("placeholder", !o);
            box.disabled = select.disabled;
            box.title = select.hasAttribute("data-tip") ? select.getAttribute("data-tip") : (o ? o.textContent : "");
            sizeToItems();
            // An ItemsControl takes a new ItemsSource as its items, in an
            // open list too (wpf ItemsControl.cs 180-208), so an open list
            // whose options changed is made again, the picked item
            // highlighted as when it opens.
            if (popup && optionsNow() !== made) {
                makeItems();
                place();
                highlightPicked();
            } else if (popup && select.selectedIndex !== marked) {
                // OnSelectionChanged (wpf ComboBox.cs 547-560): a pick made
                // from outside while the list is open, over the same items,
                // moves the selected mark, and NavigateToItem brings the new
                // pick into view by the least scroll and takes the highlight
                // to it (ItemsControl.cs 2529-2558, ComboBox.cs 1073-1084).
                // A disabled pick is scrolled to and takes no highlight, as
                // when the list opens (highlightPicked).
                markPicked();
                var at = select.selectedIndex;
                if (items[at]) {
                    if (select.options[at].disabled) intoView(items[at]);
                    else highlight(at);
                }
            }
        }

        // The options as the open list shows them: each one's group, words,
        // whether it is disabled or hidden and its description. Where the
        // page draws the items itself (boxItemView) the value counts too,
        // since such an item acts on the object its value names.
        function optionsNow() {
            var all = [];
            for (var i = 0; i < select.options.length; i++) {
                var o = select.options[i];
                var g = o.parentNode && o.parentNode.tagName === "OPTGROUP" ? o.parentNode.label : null;
                all.push([g, o.textContent, o.disabled, o.hidden, o.getAttribute("data-description"), select.boxItemView ? o.value : null]);
            }
            return JSON.stringify(all);
        }

        // ComboBoxWidthBehavior.SizeToItems (Common/ComboBoxWidthBehavior.cs
        // 199-213 and 246-275): the box is as wide as the words of its
        // widest item, rounded up, and the closed box's chrome, 52 (42), no
        // narrower than its MinWidth and no wider than 420 (48) or its
        // MaxWidth, whichever item is picked. It is measured again each time
        // the page refreshes it, which the page does after it changes the
        // options, and once the page's fonts have loaded.
        var measure = null;
        function sizeToItems() {
            if (!select.hasAttribute("data-size-to-items") || !box.isConnected) return;
            var cs = getComputedStyle(box);
            measure = measure || document.createElement("canvas").getContext("2d");
            measure.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
            var widest = 0;
            for (var i = 0; i < select.options.length; i++) {
                var words = select.options[i].textContent;
                if (words) widest = Math.max(widest, measure.measureText(words).width);
            }
            if (widest <= 0) return;
            var w = Math.ceil(widest) + 52;
            var min = parseFloat(cs.minWidth), max = parseFloat(cs.maxWidth);
            if (isFinite(min) && w < min) w = min;
            if (w > 420) w = 420;
            if (isFinite(max) && w > max) w = max;
            box.boxMeasured = w;
            var group = select.getAttribute("data-width-group");
            if (group) widthGroup(group);
            else box.style.width = w + "px";
        }
        if (select.hasAttribute("data-size-to-items")) {
            requestAnimationFrame(sizeToItems);
            if (document.fonts && document.fonts.ready) document.fonts.ready.then(sizeToItems);
        }

        function pick(index) {
            if (index < 0 || index >= select.options.length) return;
            var changed = select.selectedIndex !== index;
            select.selectedIndex = index;
            refresh();
            if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));
        }

        // The first enabled option from index on, walking by step (1 or
        // -1), or -1 where none is left that way (SelectItemHelper).
        function usable(index, step) {
            for (var i = index; i >= 0 && i < select.options.length; i += step)
                if (!select.options[i].disabled) return i;
            return -1;
        }

        // The enabled option nearest a target the page keys aim at, past it
        // in the keys' direction first, then before it.
        function usableNear(index, step) {
            var at = usable(index, step);
            return at >= 0 ? at : usable(index, -step);
        }

        // SelectNext and SelectPrev (ComboBox.cs 1504-1534): the next enabled
        // option after the pick, or the one before it. With no pick, forward
        // goes to the first enabled option and back goes nowhere.
        function stepPick(dir) {
            var at = select.selectedIndex;
            if (dir > 0 ? at >= select.options.length - 1 : at <= 0) return;
            pick(usable(at + dir, dir));
        }

        function highlight(index) {
            if (!items.length) return;
            index = Math.max(0, Math.min(items.length - 1, index));
            if (items[hi]) items[hi].classList.remove("highlight");
            hi = index;
            items[hi].classList.add("highlight");
            // The highlighted item takes the keyboard's focus in WPF, which
            // reads it out. Here the box keeps the focus and points at it.
            box.setAttribute("aria-activedescendant", items[hi].id);
            intoView(items[hi]);
        }

        // The light moved a line as a held button off the list moves it
        // (watchRelease): the first item where nothing is lit
        // (NavigateByLineInternal, ItemsControl.cs 1928-1935), the next
        // enabled one that way, or in columns the one the arrow keys take.
        // A list of one column has none to its sides.
        function line(way) {
            var to = hi < 0 ? usable(0, 1)
                : columns > 0 ? gridLine(hi, way)
                : way === "Down" ? usable(hi + 1, 1)
                : way === "Up" ? usable(hi - 1, -1) : -1;
            if (to < 0 || to === hi) return false;
            highlight(to);
            return true;
        }

        // An item scrolled into the open list's view, by the least that
        // shows it whole.
        function intoView(item) {
            var top = item.offsetTop, bottom = top + item.offsetHeight;
            if (top < list.scrollTop) list.scrollTop = top - 4;
            else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4;
        }

        // The selected mark on the open list's item of the pick.
        function markPicked() {
            marked = select.selectedIndex;
            for (var i = 0; i < items.length; i++) {
                var on = i === marked;
                items[i].classList.toggle("selected", on);
                if (on) items[i].setAttribute("aria-selected", "true");
                else items[i].removeAttribute("aria-selected");
            }
        }

        function place() {
            // The popup's gap below the box: 1, or the markup's
            // VerticalOffset where data-drop-gap gives one.
            var gap = parseFloat(select.getAttribute("data-drop-gap"));
            if (!(gap >= 0)) gap = 1;
            // WPF-UI's list is as wide as the box at the least (wpfui 4.3.0
            // ComboBox.xaml 279), in a margin of 30 (LIST_MARGIN). A
            // template's own popup sets no MinWidth and has no margin, as
            // the mode picker's (PadPage.xaml 612-617).
            if (popupLooks) placeList(popup, list, box, gap, 0, 0);
            else placeList(popup, list, box, gap, LIST_MARGIN, box.getBoundingClientRect().width);
        }

        // While its list is open the ComboBox holds the mouse (wpf
        // ComboBox.cs 219-220). The mouse lets go of an element that turns
        // disabled, stops showing or leaves its window (MouseDevice.cs
        // 688-760, 787-801 and 833-861), and the ComboBox then closes its
        // list (ComboBox.cs 1651-1686). The page hears of the box leaving
        // the page or no longer showing from a ResizeObserver, which sizes
        // it 0 then, and of the select turning disabled from its attribute.
        // The list also closes as the page's window loses the focus, since
        // the keyboard's focus then leaves the ComboBox
        // (HwndKeyboardInputProvider.cs 325-363 and 697-726,
        // KeyboardDevice.cs 949-959, ComboBox.cs 1109-1128).
        var held = null, unwatch = null;
        function hold() {
            function lost() {
                if (popup && (!box.isConnected || !box.getClientRects().length || select.disabled)) close();
            }
            var size = new ResizeObserver(lost), state = new MutationObserver(lost);
            size.observe(box);
            state.observe(select, { attributes: true, attributeFilter: ["disabled"] });
            held = function () {
                size.disconnect();
                state.disconnect();
            };
        }

        function open() {
            if (popup || box.disabled) return;
            if (openCombo) openCombo.close();
            if (fading) {
                fading.remove();
                fading = null;
            }
            popup = h("div", "ui-combo-popup");
            var looks = popupLooks.split(/\s+/);
            for (var c = 0; c < looks.length; c++) if (looks[c]) popup.classList.add(looks[c]);
            if (fades) popup.classList.add("ui-combo-fade");
            list = h("div", "ui-combo-list");
            list.setAttribute("role", "listbox");
            list.id = "ui-combo-list";
            box.setAttribute("aria-controls", list.id);
            if (columns > 0) {
                // A UniformGrid of equal cells, the widest item's width and
                // the tallest's height, with no scroll view around it.
                list.classList.add("ui-combo-grid");
                list.style.gridTemplateColumns = "repeat(" + columns + ", 1fr)";
            } else {
                // MaxDropDownHeight caps the list's scroll view (wpfui
                // 4.3.0 ComboBox.xaml 300-301): 200 for every picker
                // (App.xaml 307), or the markup's own where
                // data-max-drop-height gives one.
                var tallest = parseFloat(select.getAttribute("data-max-drop-height"));
                if (tallest > 0) list.style.maxHeight = tallest + "px";
                // The list scrolls in a DynamicScrollViewer (ComboBox.xaml
                // 300-310).
                list.setAttribute("data-ui", "DynamicScrollViewer");
            }
            popup.appendChild(list);
            makeItems();
            list.addEventListener("mousemove", function (e) {
                var it = e.target.closest(".ui-combo-item");
                if (it && !it.getAttribute("aria-disabled")) highlight(+it.dataset.index);
            });
            list.addEventListener("mousedown", function (e) { e.preventDefault(); });
            // The release over an item picks it (watchRelease), and so does
            // a click that no press raised, as from a script's click().
            list.addEventListener("click", function (e) {
                if (e.isTrusted && e.detail > 0) return;
                var it = e.target.closest(".ui-combo-item");
                if (!it || it.getAttribute("aria-disabled") || e.target.closest("[data-own-press]")) return;
                close();
                pick(+it.dataset.index);
            });
            unwatch = watchRelease(list, function (at) { close(); pick(at); }, close,
                function (t) { return box.contains(t); }, line);
            document.body.appendChild(popup);
            UI.upgrade(list);
            place();
            resized = placeAgainOnResize(popup, place);
            highlightPicked();
            box.classList.add("open");
            box.setAttribute("aria-expanded", "true");
            openCombo = api;
            hold();
            document.addEventListener("pointerdown", outside, true);
            window.addEventListener("resize", close);
            window.addEventListener("blur", close);
            document.addEventListener("scroll", scrolled, true);
            wheel = holdWheel(list);
            document.addEventListener("wheel", wheel, { capture: true, passive: false });
            fire(select, "dropdownopened");
        }

        // The open list's items, made from the select's options.
        function makeItems() {
            list.textContent = "";
            items = [];
            hi = -1;
            box.removeAttribute("aria-activedescendant");
            // An optgroup is a group of PadForge's GroupStyle: its name in
            // InputGroupHead (PadPage.xaml 812-818) over its items, which
            // WPF's GroupItem sets 5 in (Aero2.NormalColor.xaml 2382-2393).
            // items keeps the options alone, in their order.
            var group = null, into = list;
            for (var i = 0; i < select.options.length; i++) {
                var o = select.options[i];
                var g = o.parentNode && o.parentNode.tagName === "OPTGROUP" ? o.parentNode : null;
                if (g !== group) {
                    group = g;
                    into = list;
                    if (g) {
                        into = h("div", "ui-combo-group");
                        into.setAttribute("role", "group");
                        into.setAttribute("aria-label", g.label);
                        var head = h("div", "ui-combo-head", g.label);
                        head.setAttribute("aria-hidden", "true");
                        into.appendChild(head);
                        list.appendChild(into);
                    }
                }
                var view = select.boxItemView;
                var picks = !view && select.hasAttribute("data-pick-template");
                var item = h("div", "ui-combo-item", view || picks ? null : o.textContent);
                if (view) {
                    item.appendChild(view(o, i));
                    if (o.textContent) item.setAttribute("aria-label", o.textContent);
                    for (var c = 0; c < o.classList.length; c++) item.classList.add(o.classList[c]);
                } else if (picks) {
                    // PickInList (ShiftActivatorDialog.xaml 59-66).
                    var pick = h("div", "ui-combo-pick");
                    pick.appendChild(h("div", "ui-combo-pick-name", o.textContent));
                    pick.appendChild(h("div", "ui-combo-pick-description", o.getAttribute("data-description") || ""));
                    item.appendChild(pick);
                    if (o.textContent) item.setAttribute("aria-label", o.textContent);
                }
                // An ItemContainerStyle's ToolTip (PadPage.xaml 16618-16622):
                // the option's title is its item's.
                if (o.title) item.title = o.title;
                item.setAttribute("role", "option");
                item.id = "ui-combo-item-" + i;
                item.dataset.index = i;
                if (i === select.selectedIndex) {
                    item.classList.add("selected");
                    item.setAttribute("aria-selected", "true");
                }
                if (o.disabled) item.setAttribute("aria-disabled", "true");
                if (o.hidden) item.hidden = true;
                into.appendChild(item);
                items.push(item);
            }
            made = optionsNow();
            marked = select.selectedIndex;
        }

        // The picked item highlighted and scrolled to the list's middle, or
        // the first item where none is picked. A disabled pick takes no
        // highlight and is still scrolled to.
        function highlightPicked() {
            hi = -1;
            var at = Math.max(0, select.selectedIndex);
            if (select.options[at] && select.options[at].disabled) {
                var it = items[at];
                if (select.selectedIndex >= 0 && it) list.scrollTop = Math.max(0, it.offsetTop - (list.clientHeight - it.offsetHeight) / 2);
                return;
            }
            highlight(at);
            if (select.selectedIndex >= 0 && items[hi]) list.scrollTop = Math.max(0, items[hi].offsetTop - (list.clientHeight - items[hi].offsetHeight) / 2);
        }

        // The grid's keys (data-columns), on the items' rectangles in the
        // page, enabled and shown items alone, as only an enabled container
        // takes the focus.
        function gridRects() {
            var all = [];
            for (var i = 0; i < items.length; i++)
                if (!select.options[i].disabled && !items[i].hidden) all.push({ at: i, r: items[i].getBoundingClientRect() });
            return all;
        }

        // GetDistance (KeyboardNavigation.cs 2553-2591): from the source's
        // corner that leads that way to the same corner of the target.
        function gridDistance(s, t, way) {
            var sx = way === "Left" ? s.right : s.left, tx = way === "Left" ? t.right : t.left;
            var sy = way === "Up" ? s.bottom : s.top, ty = way === "Up" ? t.bottom : t.top;
            return Math.sqrt((sx - tx) * (sx - tx) + (sy - ty) * (sy - ty));
        }

        // FindNextInDirection (KeyboardNavigation.cs 2817-2872) from the
        // highlighted item, which MoveNext measures the range from
        // (2874-2955): an item counts that lies wholly that way
        // (IsInDirection, 2595-2610) or overlaps the source across that way
        // and lies past its near edge (IsInRange, 2649-2700). One in range
        // scores its distance straight that way (GetPerpDistance,
        // 2529-2548), any other the corners' distance. The lowest score
        // wins, the nearer corner breaks a tie, and the first in the list's
        // order keeps a full tie. None found, the Contained scope keeps the
        // highlight where it is (2932-2933).
        function gridLine(from, way) {
            var s = items[from].getBoundingClientRect();
            var across = way === "Left" || way === "Right";
            var lo = across ? s.top : s.left, hi2 = across ? s.bottom : s.right;
            var best = -1, bestRect = null, bestScore = 0;
            gridRects().forEach(function (c) {
                if (c.at === from) return;
                var t = c.r;
                var inWay = way === "Right" ? s.right <= t.left + CLOSE
                    : way === "Left" ? s.left >= t.right - CLOSE
                    : way === "Up" ? s.top >= t.bottom - CLOSE
                    : s.bottom <= t.top + CLOSE;
                var inRange = across
                    ? t.bottom > lo + CLOSE && t.top < hi2 - CLOSE &&
                        (way === "Right" ? t.left > s.left + CLOSE : t.right < s.right - CLOSE)
                    : t.right > lo + CLOSE && t.left < hi2 - CLOSE &&
                        (way === "Down" ? t.top > s.top + CLOSE : t.bottom < s.bottom - CLOSE);
                if (!inWay && !inRange) return;
                var score = !inRange ? gridDistance(s, t, way)
                    : way === "Right" ? t.left - s.left
                    : way === "Left" ? s.right - t.right
                    : way === "Up" ? s.bottom - t.bottom
                    : t.top - s.top;
                if (best < 0 || score < bestScore - CLOSE ||
                    (Math.abs(score - bestScore) <= CLOSE && gridDistance(s, bestRect, way) > gridDistance(s, t, way))) {
                    best = c.at;
                    bestRect = t;
                    bestScore = score;
                }
            });
            return best;
        }

        function close() {
            if (!popup) return;
            if (resized) { resized(); resized = null; }
            // A popup that fades goes on showing for the fade's 150, and
            // takes no pointer (wpf Popup.cs 1668-1695, 1698-1720 and 2901).
            // The select says "dropdownclosed" once the popup is gone, as the
            // ComboBox raises DropDownClosed when its Popup closes (ComboBox.cs
            // 306-309, Popup.cs 1633-1648). A list opened again while its
            // popup fades cuts the fade short and is no close, as the Popup
            // then drops the destroy it had waiting (Popup.cs 344-357).
            if (fades) {
                var gone = fading = popup;
                gone.classList.add("closing");
                setTimeout(function () {
                    if (fading !== gone) return;
                    gone.remove();
                    fading = null;
                    fire(select, "dropdownclosed");
                }, 150);
            } else {
                popup.remove();
                fire(select, "dropdownclosed");
            }
            popup = list = null;
            items = [];
            hi = -1;
            box.classList.remove("open");
            box.setAttribute("aria-expanded", "false");
            box.removeAttribute("aria-controls");
            box.removeAttribute("aria-activedescendant");
            if (openCombo === api) openCombo = null;
            if (held) {
                held();
                held = null;
            }
            if (unwatch) {
                unwatch();
                unwatch = null;
            }
            document.removeEventListener("pointerdown", outside, true);
            window.removeEventListener("resize", close);
            window.removeEventListener("blur", close);
            document.removeEventListener("scroll", scrolled, true);
            document.removeEventListener("wheel", wheel, true);
            wheel = null;
        }

        function outside(e) {
            if (popup && !popup.contains(e.target) && !box.contains(e.target)) outsidePress(e, close);
        }

        function scrolled(e) {
            if (popup && !popup.contains(e.target)) close();
        }

        // The text search (textSearch) goes over every option, disabled or
        // not. A match picks the item while the list is closed and
        // highlights it while the list is open (FocusItem, ComboBox.cs
        // 1073-1104). ComboBox takes Backspace no further than its own keys
        // (1304-1307), so Backspace leaves the search as it is. An item's
        // words are the option's unless its data-search-text gives others,
        // and an empty data-search-text matches nothing, as a null member
        // does.
        var search = textSearch(function () { return select.options.length; }, function (i) {
            var o = select.options[i];
            return o.hasAttribute("data-search-text") ? o.getAttribute("data-search-text") : o.textContent;
        }, function (i) {
            if (popup) highlight(i);
            else pick(i);
        });

        // A left press on the box opens or closes the list as it goes down,
        // since the box is the ToggleButton that WPF-UI lays over the
        // ComboBox, which presses with ClickMode Press (ComboBox.xaml
        // 242-250, ButtonBase.cs 413-471). A press of any button takes the
        // focus to the box (OnMouseButtonDown, ComboBox.cs 1688-1709). A
        // click that no press raised, as from a script's click(), opens or
        // closes the list as well.
        box.addEventListener("pointerdown", function (e) {
            box.focus({ preventScroll: true });
            if (e.button !== 0) return;
            if (popup) close();
            else open();
        });
        box.addEventListener("click", function (e) {
            if (e.isTrusted && e.detail > 0) return;
            if (popup) close();
            else open();
        });
        // KeyDownHandler (wpf ComboBox.cs 1309-1502). Up or Down with Alt,
        // and F4 without it, open a closed list, and close an open one with
        // its highlighted item picked (KeyboardToggleDropDown, 1807-1838).
        box.addEventListener("keydown", function (e) {
            var k = e.key;
            var toggles = e.altKey ? k === "ArrowUp" || k === "ArrowDown" : k === "F4";
            // A character typed, AltGr's too, which WPF raises as TextInput.
            var typed = k.length === 1 && !e.metaKey &&
                (!(e.ctrlKey || e.altKey) || e.getModifierState("AltGraph"));
            if (!popup) {
                if (guardsMappings && (/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|PageUp|PageDown|Home|End)$/.test(k) ||
                    /^(Key[A-Z]|Digit[0-9]|Numpad[0-9])$/.test(e.code || ""))) {
                    e.preventDefault();
                    e.stopPropagation();
                } else if (toggles) {
                    e.preventDefault();
                    open();
                } else if (k === "Enter") {
                    // A ComboBox takes Enter only while the list is open
                    // (1383-1389), and Enter does not press the box as a
                    // button.
                    e.preventDefault();
                } else if (/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|PageUp|PageDown|Home|End)$/.test(k)) {
                    // Page Up and Page Down are not a closed ComboBox's
                    // (wpf ComboBox.cs 1467-1481). They go on to the page,
                    // which scrolls, as WPF's ScrollViewer takes them
                    // (ScrollViewer.cs 1007-1010, 1077-1084).
                    if ((k === "PageUp" || k === "PageDown") && !ignoreClosedKeys) return;
                    e.preventDefault();
                    // With Alt held, Left, Right, Home and End pick nothing
                    // (1391-1465).
                    if (ignoreClosedKeys || e.altKey) return;
                    if (k === "Home") pick(usable(0, 1));
                    else if (k === "End") pick(usable(select.options.length - 1, -1));
                    else stepPick(k === "ArrowUp" || k === "ArrowLeft" ? -1 : 1);
                } else if (typed && (searches || k === " ")) {
                    // A character, Space too, goes to the search, which picks
                    // its match with the list closed. Space does not press
                    // the box as a button, whether the search is on or off.
                    e.preventDefault();
                    if (searches) search.type(k, e);
                }
                return;
            }
            if (toggles || k === "Enter") {
                // KeyboardCloseDropDown(true) (1815-1838): the highlighted
                // item becomes the pick, disabled or not, as a Selector
                // refuses only a Separator (Selector.cs 1843-1851 and
                // 2496-2497).
                e.preventDefault();
                var index = hi;
                close();
                pick(index);
            } else if (k === "Escape" || k === "Tab") {
                if (k !== "Tab") e.preventDefault();
                close();
            } else if (columns > 0 && /^(ArrowDown|ArrowUp|ArrowLeft|ArrowRight|PageDown|PageUp|Home|End)$/.test(k)) {
                // The grid's keys (ComboBox.cs 1325-1481). Left, Right, Home
                // and End are not the list's while Alt is held. With nothing
                // highlighted a line key goes to the first item
                // (NavigateByLineInternal, ItemsControl.cs 1928-1935) and a
                // page key nowhere (2731-2745 and 2851-2852).
                if (e.altKey && /^(ArrowLeft|ArrowRight|Home|End)$/.test(k)) return;
                e.preventDefault();
                var go = -1;
                if (k === "Home") go = usable(0, 1);
                else if (k === "End") go = usable(items.length - 1, -1);
                else if (hi < 0) go = /^Arrow/.test(k) ? usable(0, 1) : -1;
                else if (k === "PageUp" || k === "PageDown") go = listEdge(gridRects(), items[hi].getBoundingClientRect(), k === "PageDown");
                else go = gridLine(hi, k.slice(5));
                if (go >= 0) highlight(go);
            } else if (/^(ArrowDown|ArrowUp|PageDown|PageUp|Home|End)$/.test(k)) {
                e.preventDefault();
                var end = items.length - 1, to = -1;
                if (k === "ArrowDown") to = usable(hi + 1, 1);
                else if (k === "ArrowUp") to = usable(hi - 1, -1);
                else if (k === "PageDown") to = usableNear(Math.max(0, Math.min(end, hi + 8)), 1);
                else if (k === "PageUp") to = usableNear(Math.max(0, Math.min(end, hi - 8)), -1);
                else if (k === "Home") to = usable(0, 1);
                else to = usable(end, -1);
                if (to >= 0) highlight(to);
            }
            else if (typed && (searches || k === " ")) {
                e.preventDefault();
                if (searches) search.type(k, e);
            }
        });
        // OnMouseWheel (ComboBox.cs 1133-1169, registered at 51 to run for
        // a handled wheel too): while the box holds the keyboard focus, the
        // wheel steps a closed box's pick, down to the next option and up
        // to the one before, and goes no further. Without the focus it goes
        // on to the page, unless the list is open. PadForge's own handler
        // for the Polling Rate list steps the same way (PollingRateListKeys.cs
        // 57-64). A wheel with no up or down in it is left alone.
        box.addEventListener("wheel", function (e) {
            if (!e.deltaY) return;
            if (document.activeElement === box) {
                if (!popup) stepPick(e.deltaY > 0 ? 1 : -1);
                e.preventDefault();
            } else if (popup) e.preventDefault();
        }, { passive: false });
        box.addEventListener("blur", function () { setTimeout(function () { if (document.activeElement !== box) close(); }, 0); });

        var api = { refresh: refresh, open: open, close: close, box: box };
        select.boxCombo = api;
        refresh();
    };

    // ComboBox with IsEditable="True" (wpfui 4.3.0 ComboBox.xaml 28-57 and
    // 148-405, under PadForge's App.xaml 305-318, and wpf ComboBox.cs). The
    // page writes a span with data-ui="EditableComboBox" around an input,
    // the ComboBox's PART_EditableTextBox, and sets input.comboItems to the
    // words its ItemsSource holds. The span becomes the closed box, the
    // input where a plain box shows the picked item's words, then the
    // chevron. The rest of the box is the ToggleButton under the TextBox
    // (ComboBox.xaml 195-262), so a press there opens or closes the list
    // (ClickMode Press) and brings the focus to the words
    // (OnMouseButtonDown, 1688-1709). The list is the plain box's, and one
    // list is open at a time.
    //
    // The words and the pick follow each other as ComboBox.cs 515-845
    // keeps them. Typing at the end of the words completes them to the
    // first item they start, in any case, with the rest of the item's
    // words selected (TextUpdated, 662-769, UpdateTextBox, 792-799, and
    // TextSearch.cs 290-342 and 496-525). Typing anywhere else, or
    // deleting, leaves the words as typed. Either way the first item they
    // start is the pick, and none is where they start none. A pick from
    // the list, by the keys or by the wheel puts the item's words in the
    // box, all selected (SelectedItemUpdated, 575-601, and
    // UpdateEditableTextBox, 816-838). Words the page sets, the source's,
    // pick the first item they start only where the two are the same, and
    // the caret goes to the start (TextUpdated, and TextBox.cs 1576 and
    // 1648-1659).
    // Each change the person makes raises "textchanged" on the input, and
    // the page's binding writes the words when the focus leaves
    // (pages/pad-kit.js, editCombo). After changing comboItems, the page
    // calls BoxUI.refresh(input). It sets the source's words with
    // input.boxCombo.setText.
    //
    // Keys (KeyDownHandler, 1309-1502). Up and Down pick the item before
    // or after the pick (SelectPrev and SelectNext, 1504-1534), or in an
    // open list the one before or after the highlighted item, the first
    // when none is highlighted (FocusItem, 1073-1103, which picks in an
    // editable box, and ItemsControl.cs 1919-1935). Alt with Up or Down,
    // and F4, open or close the list, and a close picks the highlighted
    // item (KeyboardToggleDropDown, 1820-1838). Enter closes it with that
    // pick, and Escape without. Page Up and Page Down move through an open
    // list as the plain box's do. Ctrl with the backslash key brings the
    // pick into view in an open list. Home, End, Left and Right stay with
    // the words. The wheel over the box picks the item before or after
    // while the focus is in the box and the list is closed (OnMouseWheel,
    // 1133-1170). The words take the focus all selected (OnGotFocus,
    // 1047-1068). A first press in them takes the focus without moving the
    // caret, and a press in them with the list open closes it
    // (OnPreviewMouseButtonDown, 1711-1738). Losing the focus closes the
    // list (OnIsKeyboardFocusWithinChanged, 1109-1128). The list opens
    // with every word selected and the pick highlighted, or none
    // (OnIsDropDownOpenChanged, 204-304).
    kinds.EditableComboBox = function (box) {
        var input = box.querySelector("input");
        if (!input) return;
        box.classList.add("ui-combo", "ui-combo-edit");
        input.classList.add("ui-combo-input");
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("role", "combobox");
        input.setAttribute("aria-autocomplete", "inline");
        input.setAttribute("aria-haspopup", "listbox");
        input.setAttribute("aria-expanded", "false");
        var chevron = h("span", "ui-combo-chevron");
        chevron.appendChild(symbol("ChevronDown24", 11));
        box.appendChild(chevron);

        // words: the items' words. picked: the pick's place, -1 for none.
        // hi: the highlighted item's place in the open list. text: the
        // words the page last heard of. before: where the selection
        // started before an edit (_textBoxSelectionStart, 634-640). away:
        // the window lost the focus while the words had it.
        var words = [], picked = -1, hi = -1, text = input.value, before = 0, composing = false, away = false;
        var popup = null, list = null, items = [], wheel = null, resized = null;
        // String.Equals with CurrentCulture (ComboBox.cs 733-742).
        var sameWords = new Intl.Collator(undefined, { sensitivity: "variant" });

        // The first item whose words start with typed, -1 for none or for
        // no words (FindMatchingPrefix, TextSearch.cs 367-491 and 496-525).
        function firstStarting(typed) {
            if (!typed) return -1;
            for (var i = 0; i < words.length; i++) if (prefixLength(words[i], typed) >= 0) return i;
            return -1;
        }

        // The item whose words are the same as t, as TextUpdated asks when
        // Text is set (733-742): the first item t starts, if its words are
        // t's.
        function same(t) {
            var at = firstStarting(t);
            return at >= 0 && sameWords.compare(t, words[at]) === 0 ? at : -1;
        }

        // Words the person changed, which the page hears of once.
        function changed() {
            if (input.value === text) return;
            text = input.value;
            fire(input, "textchanged");
        }

        // The open list's marks: the pick's accent bar and the highlight.
        function marks() {
            for (var i = 0; i < items.length; i++) {
                items[i].classList.toggle("selected", i === picked);
                if (i === picked) items[i].setAttribute("aria-selected", "true");
                else items[i].removeAttribute("aria-selected");
            }
        }

        function highlight(index) {
            if (!items.length) return;
            index = Math.max(0, Math.min(items.length - 1, index));
            if (items[hi]) items[hi].classList.remove("highlight");
            hi = index;
            items[hi].classList.add("highlight");
            var top = items[hi].offsetTop, bottom = top + items[hi].offsetHeight;
            if (top < list.scrollTop) list.scrollTop = top - 4;
            else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4;
        }

        // The light moved a line by a button held off the list
        // (watchRelease). It picks nothing, since an editable box picks the
        // item it moves to for the keyboard alone (FocusItem, ComboBox.cs
        // 1073-1104).
        function line(way) {
            if (way !== "Down" && way !== "Up") return false;
            var to = hi < 0 ? 0 : hi + (way === "Down" ? 1 : -1);
            if (to < 0 || to >= items.length) return false;
            highlight(to);
            return true;
        }

        // The pick highlighted and brought into view in an open list
        // (NavigateToItem, which OnSelectionChanged runs while the list is
        // open, 552-560).
        function showPick() {
            if (popup && picked >= 0) highlight(picked);
        }

        // The pick that typing or the page's words make, which leaves the
        // words alone (SelectedIndex set by TextUpdated).
        function pickFromWords(at) {
            if (at === picked) return;
            picked = at;
            marks();
            showPick();
        }

        // A pick by the list, the keys or the wheel: the item's words,
        // all selected, where they differ from the box's
        // (SelectedItemUpdated and UpdateEditableTextBox).
        function pick(at) {
            if (at < 0 || at >= words.length || at === picked) return;
            picked = at;
            marks();
            showPick();
            if (input.value !== words[at]) {
                input.value = words[at];
                input.select();
                before = 0;
                changed();
            }
        }

        // Typing (TextUpdated with textBoxUpdated true).
        function typed() {
            var now = input.value, at = firstStarting(now);
            if (at >= 0) {
                var start = input.selectionStart;
                if (start === now.length && start > before) {
                    var word = words[at];
                    input.value = word;
                    input.setSelectionRange(prefixLength(word, now), word.length);
                }
            }
            before = input.selectionStart || 0;
            pickFromWords(at);
            changed();
        }

        // The source's words (TextUpdated with textBoxUpdated false). The
        // same Text again raises nothing.
        function setText(t) {
            t = t == null ? "" : String(t);
            if (t === text && t === input.value) return;
            text = t;
            pickFromWords(same(t));
            if (input.value !== t) {
                input.value = t;
                if (document.activeElement === input) input.setSelectionRange(0, 0);
                before = 0;
            }
        }

        function refresh() {
            words = (input.comboItems || []).map(function (w) { return w == null ? "" : String(w); });
            picked = same(input.value);
            if (popup) {
                makeItems();
                popup.classList.toggle("empty", !words.length);
                place();
                hi = -1;
                showPick();
            }
        }

        function makeItems() {
            list.textContent = "";
            items = [];
            hi = -1;
            for (var i = 0; i < words.length; i++) {
                var item = h("div", "ui-combo-item", words[i]);
                item.setAttribute("role", "option");
                item.dataset.index = i;
                list.appendChild(item);
                items.push(item);
            }
            marks();
        }

        // As the plain box's list stands, with WPF-UI's VerticalOffset of 1
        // (wpfui 4.3.0 ComboBox.xaml 272).
        function place() {
            placeList(popup, list, box, 1, LIST_MARGIN, box.getBoundingClientRect().width);
        }

        // The list closes as the box leaves the page, stops showing or
        // turns disabled, as the plain box's does (kinds.ComboBox, hold).
        var held = null, unwatch = null;
        function hold() {
            function lost() {
                if (popup && (!box.isConnected || !box.getClientRects().length || input.disabled)) close();
            }
            var size = new ResizeObserver(lost), state = new MutationObserver(lost);
            size.observe(box);
            state.observe(input, { attributes: true, attributeFilter: ["disabled"] });
            held = function () {
                size.disconnect();
                state.disconnect();
            };
        }

        function open() {
            if (popup || input.disabled) return;
            if (openCombo) openCombo.close();
            popup = h("div", "ui-combo-popup");
            list = h("div", "ui-combo-list");
            var tallest = parseFloat(box.getAttribute("data-max-drop-height"));
            if (tallest > 0) list.style.maxHeight = tallest + "px";
            list.setAttribute("role", "listbox");
            list.setAttribute("data-ui", "DynamicScrollViewer");
            popup.appendChild(list);
            makeItems();
            // With no item the list keeps its least height, 32
            // (ComboBox.xaml 363-365, ComboBoxPopupMinHeight at 26).
            popup.classList.toggle("empty", !words.length);
            list.addEventListener("mousemove", function (e) {
                var it = e.target.closest(".ui-combo-item");
                if (it) highlight(+it.dataset.index);
            });
            list.addEventListener("mousedown", function (e) { e.preventDefault(); });
            // NotifyComboBoxItemMouseUp (1238-1247): the pick, then the
            // list closes, on the release over an item (watchRelease) or on
            // a click that no press raised, as from a script's click(). The
            // box's text lets a release go on to the ComboBox
            // (TextEditorMouse.cs 327-333).
            list.addEventListener("click", function (e) {
                if (e.isTrusted && e.detail > 0) return;
                var it = e.target.closest(".ui-combo-item");
                if (!it) return;
                pick(+it.dataset.index);
                close();
            });
            unwatch = watchRelease(list, function (at) { pick(at); close(); }, close,
                function (t) { return box.contains(t) && t !== input; }, line);
            document.body.appendChild(popup);
            UI.upgrade(list);
            place();
            resized = placeAgainOnResize(popup, place);
            input.select();
            before = 0;
            hi = -1;
            if (picked >= 0) {
                highlight(picked);
                list.scrollTop = Math.max(0, items[hi].offsetTop - (list.clientHeight - items[hi].offsetHeight) / 2);
            }
            box.classList.add("open");
            input.setAttribute("aria-expanded", "true");
            openCombo = api;
            hold();
            document.addEventListener("pointerdown", outside, true);
            window.addEventListener("resize", close);
            document.addEventListener("scroll", scrolled, true);
            wheel = holdWheel(list);
            document.addEventListener("wheel", wheel, { capture: true, passive: false });
            fire(input, "dropdownopened");
        }

        function close() {
            if (!popup) return;
            if (resized) { resized(); resized = null; }
            popup.remove();
            popup = list = null;
            items = [];
            hi = -1;
            box.classList.remove("open");
            input.setAttribute("aria-expanded", "false");
            if (openCombo === api) openCombo = null;
            if (held) {
                held();
                held = null;
            }
            if (unwatch) {
                unwatch();
                unwatch = null;
            }
            document.removeEventListener("pointerdown", outside, true);
            window.removeEventListener("resize", close);
            document.removeEventListener("scroll", scrolled, true);
            document.removeEventListener("wheel", wheel, true);
            wheel = null;
        }

        function outside(e) {
            if (popup && !popup.contains(e.target) && !box.contains(e.target)) outsidePress(e, close);
        }

        function scrolled(e) {
            if (popup && !popup.contains(e.target)) close();
        }

        // A close by the keys picks the highlighted item.
        function toggle() {
            if (!popup) { open(); return; }
            var at = hi;
            close();
            pick(at);
        }

        // A move through the open list, which picks as it goes. A line
        // past either end moves nothing (NavigateByLineInternal,
        // ItemsControl.cs 1919-1935 and after).
        function move(at) {
            highlight(at);
            pick(hi);
        }

        box.addEventListener("mousedown", function (e) {
            if (e.button !== 0) return;
            if (e.target === input) {
                if (popup) { close(); return; }
                if (document.activeElement !== input) {
                    e.preventDefault();
                    input.focus();
                }
                return;
            }
            e.preventDefault();
            if (document.activeElement !== input) input.focus();
            if (popup) close();
            else open();
        });
        // A window that loses the focus leaves the words the logical focus,
        // so coming back raises no GotFocus and selects nothing, while the
        // list closes as the keyboard's focus leaves. The window lost it
        // where the browser raises a blur while the page has no focus.
        input.addEventListener("focus", function () {
            if (away) { away = false; return; }
            input.select();
            before = 0;
        });
        input.addEventListener("blur", function (e) {
            if (e.isTrusted && !document.hasFocus()) away = true;
            close();
        });
        // A composition keeps the start it had before it began
        // (OnEditableTextBoxSelectionChanged, 634-640).
        input.addEventListener("beforeinput", function (e) { if (!e.isComposing) before = input.selectionStart || 0; });
        input.addEventListener("input", function (e) {
            if (e.isComposing) { composing = true; return; }
            composing = false;
            typed();
        });
        input.addEventListener("compositionend", function () {
            if (!composing) return;
            composing = false;
            typed();
        });
        input.addEventListener("keydown", function (e) {
            var k = e.key, alt = e.altKey, done = true;
            if (k === "ArrowUp" || k === "ArrowDown") {
                var down = k === "ArrowDown";
                if (alt) toggle();
                else if (popup) {
                    var to = hi < 0 ? 0 : hi + (down ? 1 : -1);
                    if (to >= 0 && to < words.length) move(to);
                }
                else if (down) { if (picked < words.length - 1) pick(picked + 1); }
                else if (picked > 0) pick(picked - 1);
            } else if (k === "F4" && !alt) toggle();
            else if (k === "Escape" && popup) close();
            else if (k === "Enter" && popup) toggle();
            else if ((k === "PageUp" || k === "PageDown") && popup) move(hi < 0 ? 0 : hi + (k === "PageDown" ? 8 : -8));
            else if (e.code === "Backslash" && e.ctrlKey && !alt && !e.shiftKey && !e.metaKey) showPick();
            else done = false;
            if (done) {
                e.preventDefault();
                e.stopPropagation();
            }
        });
        box.addEventListener("wheel", function (e) {
            if (!e.deltaY) return;
            if (document.activeElement === input) {
                if (!popup) {
                    if (e.deltaY > 0) { if (picked < words.length - 1) pick(picked + 1); }
                    else if (picked > 0) pick(picked - 1);
                }
                e.preventDefault();
            } else if (popup) e.preventDefault();
        }, { passive: false });

        var api = { refresh: refresh, setText: setText, open: open, close: close, box: box, input: input };
        input.boxCombo = api;
        refresh();
    };

    // InfoBar (wpfui Controls/InfoBar/InfoBar.xaml 39-150): the severity's
    // filled icon goes in front unless the page put one there, and the
    // dismiss button hides the bar and says "close".
    var SEVERITY = { "": "Info24", success: "CheckmarkCircle24", warning: "ErrorCircle24", error: "DismissCircle24" };

    kinds.InfoBar = function (el) {
        var sev = el.classList.contains("success") ? "success" : el.classList.contains("warning") ? "warning"
            : el.classList.contains("error") ? "error" : "";
        if (!el.querySelector(":scope > .ui-symbol")) el.insertBefore(symbol(SEVERITY[sev], 16, true), el.firstChild);
        var close = el.querySelector(".ui-infobar-close");
        if (close && !close.firstChild) close.appendChild(symbol("Dismiss24", 14));
        if (close) close.addEventListener("click", function () {
            el.hidden = true;
            fire(el, "close");
        });
    };

    // Flyout (wpfui Controls/Flyout/Flyout.xaml): a popup over its target,
    // which data-target names by id. A click on the target opens or closes
    // it, and a click elsewhere or Escape closes it.
    kinds.Flyout = function (el) {
        var target = document.getElementById(el.getAttribute("data-target"));
        el.hidden = true;
        el.setAttribute("role", "dialog");
        if (target) target.addEventListener("click", function () {
            if (el.hidden) UI.Flyout.show(el, target, el.getAttribute("data-placement"));
            else UI.Flyout.hide(el);
        });
    };

    UI.Flyout = {
        // Shows el by target: above it unless placement is "bottom", or
        // there is no room above.
        show: function (el, target, placement) {
            if (el.parentNode !== document.body) document.body.appendChild(el);
            el.classList.add("ui-flyout");
            el.hidden = false;
            var r = target.getBoundingClientRect();
            var w = el.offsetWidth, t = el.offsetHeight;
            var left = Math.min(Math.max(4, r.left + (r.width - w) / 2), window.innerWidth - 4 - w);
            var top = placement === "bottom" || r.top - t - 4 < 4 ? r.bottom + 4 : r.top - t - 4;
            el.style.left = left + "px";
            el.style.top = top + "px";
            function away(e) { if (!el.contains(e.target) && !target.contains(e.target)) UI.Flyout.hide(el); }
            function key(e) { if (e.key === "Escape") { UI.Flyout.hide(el); target.focus(); } }
            // The flyout's popup does not stay open (Flyout.xaml 29), so it
            // closes as the app is deactivated (Popup.cs 1752-1758 and
            // 1790-1801): here, as the page's window loses the focus.
            function gone() { UI.Flyout.hide(el); }
            el._boxOff = function () {
                document.removeEventListener("mousedown", away, true);
                document.removeEventListener("keydown", key, true);
                window.removeEventListener("blur", gone);
            };
            document.addEventListener("mousedown", away, true);
            document.addEventListener("keydown", key, true);
            window.addEventListener("blur", gone);
            fire(el, "open");
        },
        hide: function (el) {
            if (el.hidden) return;
            el.hidden = true;
            if (el._boxOff) el._boxOff();
            fire(el, "close");
        }
    };

    // CardFoldState (PadForge Common/CardFoldState.cs): the keys of the fold
    // parts that are open, one set for the whole page and apart from any
    // profile. PadForge saves it with its own settings. Here it is kept in
    // the browser's storage under padforge.cardFoldState, so a part opened
    // once is open at the next visit. set() stores a real change only
    // (48-56). snapshot() lists the keys in ordinal order (58-63). load()
    // replaces the set, and every part on the page reads its key again
    // (65-79). Storage is the set's file here, so load() also writes the
    // set it was given there. A change made in another tab reaches this
    // one the way a load does.
    var FOLD_STORE = "padforge.cardFoldState";

    function keySet(keys) {
        var set = new Set();
        if (Array.isArray(keys)) keys.forEach(function (k) { if (typeof k === "string" && k) set.add(k); });
        return set;
    }

    function storedKeys() {
        try { return keySet(JSON.parse(global.localStorage.getItem(FOLD_STORE) || "[]")); }
        catch (e) { return new Set(); }
    }

    var openKeys = storedKeys();

    function saveKeys() {
        try { global.localStorage.setItem(FOLD_STORE, JSON.stringify(UI.CardFoldState.snapshot())); }
        catch (e) { /* Storage refused: the set lasts as long as the page. */ }
    }

    function rereadParts() {
        var parts = document.querySelectorAll(".fold-part");
        for (var i = 0; i < parts.length; i++) if (parts[i].boxFold) parts[i].boxFold.read();
    }

    UI.CardFoldState = {
        isOpen: function (key) { return !!key && openKeys.has(key); },
        set: function (key, open) {
            if (!key || openKeys.has(key) === !!open) return;
            if (open) openKeys.add(key);
            else openKeys.delete(key);
            saveKeys();
        },
        snapshot: function () { return Array.from(openKeys).sort(); },
        load: function (keys) {
            openKeys = keySet(keys);
            saveKeys();
            rereadParts();
        }
    };

    global.addEventListener("storage", function (e) {
        if (e.key !== null && e.key !== FOLD_STORE) return;
        openKeys = storedKeys();
        rereadParts();
    });

    // The chevron of a fold part (ControllerIcons.xaml 552-557): a 10 by 10
    // path, stroked 1.4 with round ends.
    function foldChevron() {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("class", "fold-chevron");
        s.setAttribute("viewBox", "0 0 10 10");
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", "M 3,1 L 7,5 L 3,9");
        s.appendChild(p);
        return s;
    }

    // A geometry as WPF's Path draws one with Stretch="Uniform" in a square
    // (wpf src/.../System/Windows/Shapes/Shape.cs 574-673): the geometry's
    // bounds scaled to the square less the stroke, set at its top left in
    // by half the stroke, and the stroke not scaled. A shape with no stroke
    // fills the square.
    var boundsSeen = {};

    function pathBounds(d) {
        if (boundsSeen[d]) return boundsSeen[d];
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("style", "position:absolute;left:-10000px;top:0;width:1px;height:1px;visibility:hidden");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d);
        s.appendChild(p);
        document.body.appendChild(s);
        var b = p.getBBox();
        s.remove();
        return (boundsSeen[d] = { x: b.x, y: b.y, width: b.width, height: b.height });
    }

    function shapeIcon(d, size, stroke) {
        var b = pathBounds(d);
        var room = Math.max(size - stroke, 0);
        var sx = b.width > 0 ? room / b.width : Infinity, sy = b.height > 0 ? room / b.height : Infinity;
        var scale = Math.min(sx, sy);
        if (!isFinite(scale) || scale <= 0) scale = 1;
        var unit = 1 / scale;
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", size);
        s.setAttribute("height", size);
        s.setAttribute("viewBox", [b.x - stroke / 2 * unit, b.y - stroke / 2 * unit, size * unit, size * unit].join(" "));
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d);
        if (stroke) {
            p.setAttribute("fill", "none");
            p.setAttribute("stroke", "currentColor");
            p.setAttribute("stroke-width", stroke);
            p.setAttribute("stroke-linecap", "round");
            p.setAttribute("stroke-linejoin", "round");
            p.setAttribute("vector-effect", "non-scaling-stroke");
        } else {
            p.setAttribute("fill", "currentColor");
        }
        s.appendChild(p);
        return s;
    }
    UI.shapeIcon = shapeIcon;

    // FoldPart (PadForge Controls/FoldPart.cs 11-146): a part that opens in
    // place. With data-state-key it opens as CardFoldState holds and stores
    // what the user does. With none it opens closed and is not stored
    // (20-22). Reading the stored state stores nothing (33-35, 64-71).
    // showForSearch() opens or closes it without storing, and endSearch()
    // puts it back (73-88). A closed part's settings are hidden from screen
    // readers too (110-145). The part says "toggle" with detail.expanded.
    var foldCount = 0;

    function foldPart(el, head, body, sync) {
        var reading = false;
        el.classList.add("fold-part");
        body.id = body.id || "fold-body-" + (++foldCount);
        head.setAttribute("aria-controls", body.id);

        function show(open) {
            open = !!open;
            var was = el.classList.contains("expanded");
            el.classList.toggle("expanded", open);
            head.setAttribute("aria-expanded", open ? "true" : "false");
            body.hidden = !open;
            if (was === open) return;
            if (!reading) UI.CardFoldState.set(el.getAttribute("data-state-key"), open);
            fire(el, "toggle", { expanded: open });
        }

        function quietly(open) {
            reading = true;
            try { show(open); } finally { reading = false; }
        }

        function read() {
            var key = el.getAttribute("data-state-key");
            if (key) quietly(UI.CardFoldState.isOpen(key));
        }

        el.boxFold = {
            expand: show,
            get expanded() { return el.classList.contains("expanded"); },
            read: read,
            showForSearch: quietly,
            endSearch: function () {
                if (el.getAttribute("data-state-key")) read();
                else quietly(false);
            },
            sync: sync
        };
        head.addEventListener("click", function () {
            if (el.getAttribute("data-can-open") === "false") return;
            show(!el.classList.contains("expanded"));
        });
        sync();
        quietly(false);
        read();
    }

    // What the page wrote inside a part: its Reset All (data-part="action"),
    // its switch (data-part="switch") and the rest, its settings.
    function foldPieces(el) {
        var pieces = { action: null, sw: null, body: h("div", "fold-body") };
        while (el.firstChild) {
            var c = el.firstChild;
            var part = c.nodeType === 1 ? c.getAttribute("data-part") : null;
            if (part === "action" && !pieces.action) pieces.action = el.removeChild(c);
            else if (part === "switch" && !pieces.sw) pieces.sw = el.removeChild(c);
            else pieces.body.appendChild(c);
        }
        return pieces;
    }

    function foldLine() {
        var line = h("div", "fold-line");
        var head = h("button", "fold-head");
        head.type = "button";
        line.appendChild(head);
        return { line: line, head: head };
    }

    // The words of a part's line and its button's names for a screen
    // reader: the title as its name, the hint as its help and the
    // description as its tooltip (ControllerIcons.xaml 537-543).
    function foldWords(el, head, header, hint, summary) {
        var title = el.getAttribute("data-header") || "";
        header.textContent = title;
        hint.textContent = el.getAttribute("data-hint") || "";
        if (summary) summary.textContent = el.getAttribute("data-summary") || "";
        head.setAttribute("aria-label", title);
        var help = el.getAttribute("data-hint");
        if (help) head.setAttribute("aria-description", help);
        else head.removeAttribute("aria-description");
        var tip = el.getAttribute("data-description");
        if (tip) head.title = tip;
        else head.removeAttribute("title");
    }

    // Who reads the line to a screen reader: its button, which carries the
    // title and the hint, or, on a line that cannot open, the words
    // themselves, since that line offers no way to open it (FoldPart.cs
    // 129-134) and its name still stands.
    function foldVoice(head, words, byHead) {
        if (byHead) head.removeAttribute("aria-hidden");
        else head.setAttribute("aria-hidden", "true");
        words.forEach(function (w) {
            if (byHead) w.setAttribute("aria-hidden", "true");
            else w.removeAttribute("aria-hidden");
        });
    }

    // FoldCard (FoldPart.cs 148-317; ControllerIcons.xaml 507-609, and
    // PartLine, 849-987, with the part-line class).
    kinds.FoldCard = function (el) {
        var pieces = foldPieces(el);
        var parts = foldLine();
        var line = parts.line, head = parts.head;
        var partLine = el.classList.contains("part-line");
        var icon = partLine ? h("span", "fold-icon") : null;
        var chevron = foldChevron();
        var header = h("span", "fold-header");
        var hint = h("span", "fold-hint");
        var summary = h("span", "fold-summary");
        var end = h("span", "fold-end");
        if (pieces.action) end.appendChild(pieces.action);
        if (pieces.sw) end.appendChild(pieces.sw);
        if (icon) line.appendChild(icon);
        if (!partLine) line.appendChild(chevron);
        [header, hint, summary, end].forEach(function (e) { line.appendChild(e); });
        if (partLine) line.appendChild(chevron);
        el.appendChild(line);
        el.appendChild(pieces.body);
        el.classList.add("fold-card");

        // The icon of a feature line (884-894): a Fluent symbol in the
        // glyph's place (data-symbol), centered in the 20 square. It is 18
        // high, the glyph's font size, unless data-size sets the height at
        // which a stand-in's ink matches the glyph's, as the reset
        // stand-in's 16 does for 12. Or a geometry 17 square (data-d),
        // filled, or stroked 1.5 with data-stroked.
        var drawn = null;
        function drawIcon() {
            if (!icon) return;
            var want = [el.getAttribute("data-symbol") || "", el.getAttribute("data-size") || "",
                el.getAttribute("data-d") || "", el.hasAttribute("data-stroked")].join("|");
            if (want === drawn) return;
            drawn = want;
            icon.textContent = "";
            var name = el.getAttribute("data-symbol"), d = el.getAttribute("data-d");
            if (name) icon.appendChild(symbol(name, parseFloat(el.getAttribute("data-size")) || 18));
            if (d) icon.appendChild(shapeIcon(d, 17, el.hasAttribute("data-stroked") ? 1.5 : 0));
            icon.hidden = !name && !d;
        }

        // data-can-open="false" is a line with nothing to open: no
        // chevron, no settings under it, and its name takes no click and
        // no Tab stop (973-982).
        function sync() {
            foldWords(el, head, header, hint, summary);
            drawIcon();
            var canOpen = el.getAttribute("data-can-open") !== "false";
            head.tabIndex = canOpen ? 0 : -1;
            foldVoice(head, [header, hint], canOpen);
        }

        foldPart(el, head, pieces.body, sync);
    };

    // MoreRow (FoldPart.cs 319-338; ControllerIcons.xaml 611-678): the row
    // at a card's foot that opens the rest of its settings under itself.
    // The more-card-row class gives MoreCardRow (680-737). data-foot="false"
    // is IsFoot off.
    kinds.MoreRow = function (el) {
        var body = h("div", "fold-body");
        while (el.firstChild) body.appendChild(el.firstChild);
        var parts = foldLine();
        var header = h("span", "fold-header");
        var hint = h("span", "fold-hint");
        parts.line.appendChild(foldChevron());
        parts.line.appendChild(header);
        parts.line.appendChild(hint);
        el.appendChild(parts.line);
        el.appendChild(body);
        el.classList.add("more-row");
        foldPart(el, parts.head, body, function () {
            foldWords(el, parts.head, header, hint, null);
            foldVoice(parts.head, [header, hint], true);
        });
    };

    // PadForge's words by their Strings.resx key, from the shell when it is
    // there, else the English ones.
    var ENGLISH = BoxWords({
        Common_Reset: "Reset",                      // Strings.resx 4446
        Pad_ResetSection_Format: "Reset {0}",       // 2087
        Pad_ResetAll: "Reset All"                   // 2400
    });
    function word(key) {
        var w = global.BoxShell && global.BoxShell.words;
        return (w && w[key]) || ENGLISH[key];
    }

    // The glyph E72C (Segoe MDL2 Assets, which cannot ship) drawn at 12 is
    // 12 across. ArrowClockwise24 stands in, its ink 0.76 of its box, so 16.
    var RESET_GLYPH = 16;

    // SettingResetButton.cs 38-45: "Reset" and the setting's label, its
    // closing colon or ellipsis taken off, or "Reset" alone.
    function resetTip(label) {
        label = (label || "").trim();
        if (!label) return word("Common_Reset");
        label = label.replace(/[:\uff1a\u2026]+$/, "").trim();
        if (label.slice(-3) === "...") label = label.slice(0, -3).trim();
        return word("Pad_ResetSection_Format").replace("{0}", function () { return label; });
    }

    // ResetButton (PadPage.xaml 277-290) and SettingResetButton (App.xaml
    // 753-764, Controls/SettingResetButton.cs): a quiet reset holding the
    // reset glyph. Its tooltip is "Reset", or "Reset" and data-setting-label
    // (SettingLabel), or the title the page wrote. A screen reader reads the
    // tooltip (App.xaml 756). Write it as a button.ui-button.quiet-reset.
    function resetButton(el) {
        if (!el.querySelector(".ui-symbol")) el.appendChild(symbol("ArrowClockwise24", RESET_GLYPH));
        // boxResetTip is the tooltip this code last wrote, so a title the
        // page wrote is never taken for one and replaced.
        function sync() {
            if (el.hasAttribute("data-setting-label")) el.title = el.boxResetTip = resetTip(el.getAttribute("data-setting-label"));
            else if (!el.title || el.boxResetTip === el.title) el.title = el.boxResetTip = resetTip("");
            el.setAttribute("aria-label", el.title);
        }
        el.boxReset = { sync: sync };
        sync();
    }
    kinds.ResetButton = resetButton;
    kinds.SettingResetButton = resetButton;

    // ResetAllNameConverter.cs 33-53: the section a tooltip names where the
    // format holds {0}, or the tooltip whole when the format does not fit.
    function resetSection(tip, format) {
        var at = format.indexOf("{0}");
        if (at < 0) return tip;
        var lead = format.slice(0, at), tail = format.slice(at + 3);
        if (tip.length > lead.length + tail.length && tip.indexOf(lead) === 0 && tip.slice(tip.length - tail.length) === tail)
            return tip.slice(lead.length, tip.length - tail.length);
        return tip;
    }

    // AccessibleNames.cs 480-483, 814-815, 871-877: readable words of at
    // most 48 characters with no sentence end in them.
    function isPhrase(text) {
        return !!text && !!text.trim() && text !== "%" && !/[\ue000-\uf8ff]/.test(text) &&
            text.length <= 48 && !/[.!?\u3002\uff01\uff1f\u061f\u0964]/.test(text);
    }

    // ResetAllButton (App.xaml 765-796): the quiet look in words. A screen
    // reader reads its words and then the section its tooltip names,
    // "Reset All, Left Thumbstick", so one card's from the next
    // (ResetAllNameConverter.cs 27-39). With other words, or a tooltip that
    // is a sentence or missing, it reads its words. Write it as a
    // button.ui-button.quiet-reset.reset-all, its tooltip in its title.
    kinds.ResetAllButton = function (el) {
        function sync() {
            var words = el.textContent.trim(), tip = el.title;
            var name = "";
            if (words && tip && tip.trim() && words === word("Pad_ResetAll")) {
                var section = resetSection(tip, word("Pad_ResetSection_Format"));
                if (section !== tip || isPhrase(tip)) name = words + ", " + section;
            }
            if (name) el.setAttribute("aria-label", name);
            else el.removeAttribute("aria-label");
        }
        el.boxReset = { sync: sync };
        sync();
    };

    // A data attribute read as a flag: present and not "false".
    function flag(el, name) {
        return el.hasAttribute(name) && el.getAttribute(name) !== "false";
    }

    // BatteryMeter (Controls/BatteryMeter.cs, its style ControllerIcons.xaml
    // 139-155): a battery drawn as a meter, an outline with a cap and a bar
    // as long as the charge. data-percent is the charge from 0 to 100, or
    // under zero or missing for no battery, which draws nothing and takes no
    // room (187-198). data-charging puts the cold bolt after the cap,
    // breathing until the level reads 100. data-low turns it gold.
    // data-height sizes it, 12 unless set, the width following: 26 by 12,
    // 34.5 by 12 while it charges. It is a picture beside the percentage,
    // which carries the number, so screen readers skip it. After changing
    // its data, call BoxUI.refresh(el).
    var BATTERY = {
        width: 26, height: 12,            // UnitWidth, UnitHeight, 35
        room: 17.5, least: 2.5,           // BarRoom, BarLeast, 39
        boltRoom: 8.5,                    // BoltRoom, 44
        bolt: "32.14,0 27.5,6.55 31.05,6.55 29.14,12 34.05,5.18 30.5,5.18"   // Bolt.Points, 284-287
    };

    // BarLength (176-177): in proportion to the charge, never under 2.5
    // while there is any, and none for an empty or unknown battery.
    function batteryBar(percent) {
        return percent <= 0 ? 0 : Math.max(BATTERY.least, BATTERY.room * Math.min(percent, 100) / 100);
    }

    kinds.BatteryMeter = function (el) {
        el.classList.add("battery-meter");
        el.setAttribute("aria-hidden", "true");
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("focusable", "false");
        function part(tag, cls, attrs) {
            var e = document.createElementNS(NS, tag);
            e.setAttribute("class", cls);
            for (var k in attrs) e.setAttribute(k, attrs[k]);
            s.appendChild(e);
            return e;
        }
        // OnRender (206-220): the outline on a 1.5 pen, the cap, the bar.
        part("rect", "battery-outline", { x: 0.75, y: 0.75, width: 21.5, height: 10.5, rx: 2.75 });
        part("rect", "battery-cap", { x: 23.5, y: 3.5, width: 2, height: 5, rx: 1 });
        var bar = part("rect", "battery-bar", { x: 2.75, y: 2.75, width: 0, height: 6.5, rx: 1.25 });
        var bolt = part("polygon", "battery-bolt", { points: BATTERY.bolt });
        el.appendChild(s);
        function sync() {
            var percent = parseInt(el.getAttribute("data-percent"), 10);
            if (isNaN(percent)) percent = -1;
            var charging = flag(el, "data-charging");
            var tall = parseFloat(el.getAttribute("data-height"));
            if (!(tall > 0)) tall = BATTERY.height;
            var units = BATTERY.width + (charging ? BATTERY.boltRoom : 0);   // UnitsWide, 181
            s.setAttribute("viewBox", "0 0 " + units + " " + BATTERY.height);
            s.setAttribute("width", tall * units / BATTERY.height);
            s.setAttribute("height", tall);
            var len = batteryBar(percent);
            bar.setAttribute("width", len);
            bar.style.display = len > 0 ? "" : "none";
            bolt.style.display = charging ? "" : "none";
            el.classList.toggle("no-battery", percent < 0);
            el.classList.toggle("low", flag(el, "data-low"));
            // BreathesAt (185): while it charges and reads under 100.
            el.classList.toggle("breathing", charging && percent >= 0 && percent < 100);
        }
        el.boxBattery = { sync: sync };
        sync();
    };

    // KindIcon (Controls/KindIcon.cs): the icon of a kind of device.
    // BoxUI.kindIcon(glyph, kind, size) draws one, and an element with
    // data-ui="KindIcon" gives its place to one drawn from its data-glyph,
    // data-kind and data-size. glyph is the kind's glyph in Segoe MDL2
    // Assets, the character the box sends as TypeGlyph (DeviceTypeGlyph.For,
    // Common/DeviceTypeGlyph.cs 24-51) or its code in hex. kind is the
    // kind's key, TypeKey (KeyFor, 94-126): a wheel, a joystick and a flight
    // stick draw DeviceTypeGlyph's own lines (ShapeFor, 59-74), which win
    // over a glyph as Shape does (KindIcon.cs 31-35). size is the font size
    // (FontSize), 1em when missing. The icon takes the text color
    // (Foreground), and screen readers pass over it (121-130). After
    // changing its data, call BoxUI.refresh on the icon.

    // The lines on a grid of 24 and their bounds, x, y, width and height
    // (DeviceTypeGlyph.cs 70 and 74).
    var KIND_SHAPES = {
        Wheel: { d: "M5,12 A7,7 0 1 1 19,12 A7,7 0 1 1 5,12 Z M10.1,12 A1.9,1.9 0 1 1 13.9,12 A1.9,1.9 0 1 1 10.1,12 Z M10.1,12 L5,12 M13.9,12 L19,12 M12,13.9 L12,19",
            box: [5, 5, 14, 14] },
        Joystick: { d: "M9,7 A3,3 0 1 1 15,7 A3,3 0 1 1 9,7 Z M12,10 L12,15.5 M7,15.5 L17,15.5 A2,2 0 0 1 19,17.5 A2,2 0 0 1 17,19.5 L7,19.5 A2,2 0 0 1 5,17.5 A2,2 0 0 1 7,15.5 Z",
            box: [5, 4, 14, 15.5] }
    };
    KIND_SHAPES.FlightStick = KIND_SHAPES.Joystick;

    // Segoe MDL2 Assets is a Windows font and cannot ship, so a Fluent
    // symbol from symbols.js stands in for each kind's glyph, the one
    // nearest the glyph's own shape. The glyphs' names are
    // DeviceTypeGlyph.cs 27-50's. E781, an LED giving light, takes the
    // bulb with its filament lit, and E877, a phone shaking, the phone with
    // the same waves at its sides. PadForge draws its rumble and lights
    // section lines (PadPage.xaml 2898 and 2914) apart from these glyphs
    // (6785 and 10715). E7AD, an arrow turning clockwise around a dot (8792
    // and 9552), takes the clockwise arrow without the dot, E767, the
    // Audio group's speaker (12682), the speaker with two waves, E7E8,
    // the LED Strips card's power button (12332), the power symbol, as the
    // Motion section's Engage line draws it (pages/pad-motion.js), E7F5,
    // the Bass Shakers card's speaker cabinet with two drivers (8544), the
    // speaker box, E8EC, the controller views' Mapping Annotations button
    // (ControllerModelView.xaml 80), the tag, E711, the cross on a theme
    // file's Remove (ThemeGallery.xaml 100), the dismiss cross, and E7BA,
    // the warning on the Devices page's hiding flyout (DevicesPage.xaml.cs
    // 822-823), the warning triangle. ink is the
    // box the glyph inks, in 32nds of the em from its top left, read from
    // segmdl2.ttf. That font's line is one em and every glyph one em wide,
    // so a GlyphText of it, and the icon, is a square of the font size.
    var KIND_GLYPHS = {
        E7FC: { symbol: "Games24", ink: [0, 6, 32, 26] },          // Game
        E765: { symbol: "Keyboard24", ink: [0, 6, 30, 24] },       // KeyboardClassic
        E962: { symbol: "CursorClick24", ink: [4, 0, 26, 32] },    // Mouse
        EFA5: { symbol: "Tablet24", ink: [0, 4, 30, 28] },         // Touchpad
        E8D6: { symbol: "MusicNote224", ink: [2, 2, 30, 30] },     // the MIDI badge glyph
        E9A1: { symbol: "ArrowSwap24", ink: [0, 0, 32, 32] },      // TapAndSend
        EA69: { symbol: "MoviesAndTv24", ink: [0, 2, 32, 30] },    // Media
        E7F6: { symbol: "Headphones24", ink: [4, 2, 28, 28] },     // Headphone
        E720: { symbol: "Mic24", ink: [4, 0, 26, 32] },            // Microphone
        E7F8: { symbol: "Laptop24", ink: [2, 6, 32, 26] },         // DeviceLaptopNoPic
        E77B: { symbol: "Person24", ink: [2, 0, 30, 32] },         // Contact
        F119: { symbol: "HeadsetVr24", ink: [0, 6, 32, 24] },      // VR controller
        F0E2: { symbol: "Grid24", ink: [0, 0, 30, 30] },           // GridView
        E781: { symbol: "LightbulbFilament24", ink: [0, 0, 30, 32] }, // the Lighting group's glyph
        E767: { symbol: "Speaker224", ink: [0, 1.86, 31.98, 30.14] }, // the Audio group's glyph
        E877: { symbol: "PhoneVibrate24", ink: [0, 0, 32, 32] },   // the Force Feedback group's glyph
        E7AD: { symbol: "ArrowRotateClockwise24", ink: [0, 0, 32, 32] }, // the Gyro card's glyph
        E7E8: { symbol: "Power24", ink: [2, 0, 30, 32] },          // the LED Strips card's glyph
        E7F5: { symbol: "SpeakerBox24", ink: [6, 2, 26, 32] },     // the Bass Shakers card's glyph
        EC4A: { symbol: "Gauge24", ink: [0, 0, 30, 30] },          // SpeedHigh
        E8F2: { symbol: "ChatMultiple24", ink: [0, 0, 32, 30] },   // ChatBubbles
        E943: { symbol: "Braces24", ink: [2, 0, 30, 30] },         // Code
        E8EC: { symbol: "Tag24", ink: [0, 0, 30, 30] },            // Tag, the Mapping Annotations button
        E711: { symbol: "Dismiss24", ink: [3.8, 3.8, 28.2, 28.2] }, // Cancel, a theme file's Remove
        E7BA: { symbol: "Warning24", ink: [0, 0, 30, 30] },        // Warning, the hiding flyout's
        // The media and browser keys of a keyboard's picture (MediaGlyph,
        // KBMPreviewView.xaml.cs 551-572).
        E74F: { symbol: "SpeakerMute24", ink: [0, 4, 27.7, 28] },  // Mute
        E993: { symbol: "Speaker124", ink: [0, 4, 20, 28] },       // Volume1, Volume Down
        E995: { symbol: "Speaker224", ink: [0, 1.86, 32, 30.14] }, // Volume3, Volume Up
        E768: { symbol: "Play24", ink: [8, 2, 28, 30] },           // Play
        E71A: { symbol: "Stop24", ink: [2, 2, 30, 30] },           // Stop
        E892: { symbol: "Previous24", ink: [4, 4, 28, 28] },       // Previous
        E893: { symbol: "Next24", ink: [4, 4, 28, 28] },           // Next
        E8EF: { symbol: "Calculator24", ink: [4, 0, 26, 32] },     // Calculator
        E715: { symbol: "Mail24", ink: [0, 6, 32, 26] },           // Mail
        E8B7: { symbol: "Folder24", ink: [4, 0, 30, 32] },         // Folder, File Browser
        E721: { symbol: "Search24", ink: [0, 0, 32, 32] },         // Search
        E80F: { symbol: "Home24", ink: [1.3, 2.58, 30.7, 30] },    // Home
        E72B: { symbol: "ArrowLeft24", ink: [0.09, 1.3, 32, 30.7] }, // Back
        E72A: { symbol: "ArrowRight24", ink: [0, 1.3, 31.91, 30.7] }, // Forward
        E72C: { symbol: "ArrowClockwise24", ink: [0, 0, 32, 32] }, // Refresh
        E734: { symbol: "Star24", ink: [0, 0, 32, 32] }            // FavoriteStar
    };

    // The box an outline from symbols.js inks: its end points, and the
    // turning point of each curve that bulges past its ends. The path data
    // holds only absolute M, L, Q and Z (tools/symbols.py, svg_path).
    var symbolInks = {};
    function symbolInk(name, d) {
        if (symbolInks[name]) return symbolInks[name];
        var box = [Infinity, Infinity, -Infinity, -Infinity];
        function grow(axis, v) {
            if (v < box[axis]) box[axis] = v;
            if (v > box[axis + 2]) box[axis + 2] = v;
        }
        function turn(a, c, b) {
            var den = a - 2 * c + b, t = den ? (a - c) / den : -1;
            return t > 0 && t < 1 ? (1 - t) * (1 - t) * a + 2 * t * (1 - t) * c + t * t * b : null;
        }
        var p = d.match(/[MLQZ]|-?[\d.]+/g) || [], x = 0, y = 0, i = 0;
        while (i < p.length) {
            var op = p[i++];
            if (op === "M" || op === "L") {
                x = +p[i++];
                y = +p[i++];
            } else if (op === "Q") {
                var tx = turn(x, +p[i], +p[i + 2]), ty = turn(y, +p[i + 1], +p[i + 3]);
                if (tx !== null) grow(0, tx);
                if (ty !== null) grow(1, ty);
                x = +p[i + 2];
                y = +p[i + 3];
                i += 4;
            } else continue;
            grow(0, x);
            grow(1, y);
        }
        return (symbolInks[name] = box);
    }

    // The view of a stand-in in a square one em wide. At the icon's size a
    // stand-in has the glyph's line, 2/32 of the em: a Fluent icon's line
    // is 1.5 on its grid of 24. A stand-in is drawn as large as fits in the
    // glyph's ink box. One whose ink falls short of the glyph's grows, its
    // lines thickening with it, as ArrowClockwise24 stands in for E72C at 16
    // where PadForge draws 12. One whose ink runs past the glyph's shrinks,
    // its lines thinning. Either way its ink is centered on the glyph's. ink
    // is the stand-in's, in its own units, em of them to the em.
    function standInView(ink, glyphInk, em) {
        var grow = Math.min(
            (glyphInk[2] - glyphInk[0]) / 32 / ((ink[2] - ink[0]) / em),
            (glyphInk[3] - glyphInk[1]) / 32 / ((ink[3] - ink[1]) / em));
        var side = em / grow;
        return [(ink[0] + ink[2]) / 2 - (glyphInk[0] + glyphInk[2]) / 64 * side,
            (ink[1] + ink[3]) / 2 - (glyphInk[1] + glyphInk[3]) / 64 * side, side, side];
    }

    function drawKind(s) {
        var size = parseFloat(s.getAttribute("data-size"));
        function len(v) { return size > 0 ? String(v * size) : v + "em"; }
        var glyph = s.getAttribute("data-glyph") || "";
        var code = (glyph.length === 1 ? glyph.charCodeAt(0).toString(16) : glyph).toUpperCase();
        var shape = Object.prototype.hasOwnProperty.call(KIND_SHAPES, s.getAttribute("data-kind")) ? KIND_SHAPES[s.getAttribute("data-kind")] : null;
        var stand = !shape && Object.prototype.hasOwnProperty.call(KIND_GLYPHS, code) ? KIND_GLYPHS[code] : null;
        var d = "", view = null, line = 0, wide = 1, tall = 1;
        if (shape) {
            // OnRender (97-119): a square of 17/18 of the size (MeasureOverride,
            // 89-95), the drawing's bounds filling it less one line of 1.5 in
            // 17, centered, round ends. In the drawing's own units that view is
            // its longest side over 15.5/17, and the line 1.5/15.5 of that side.
            var longest = Math.max(shape.box[2], shape.box[3]), room = longest * 17 / 15.5;
            view = [shape.box[0] + shape.box[2] / 2 - room / 2, shape.box[1] + shape.box[3] / 2 - room / 2, room, room];
            d = shape.d;
            line = longest * 1.5 / 15.5;
            wide = tall = 17 / 18;
        } else if (!glyph) {
            // An empty GlyphText: no width, one line tall.
            wide = 0;
        } else if (stand) {
            var set = global.BoxSymbols;
            d = set && set.regular[stand.symbol] || "";
            if (d) view = standInView(symbolInk(stand.symbol, d), stand.ink, set.box[0]);
        }
        // A glyph with no stand-in here, or whose drawing this page lacks,
        // keeps its room and draws nothing.
        for (var c = s.firstChild, next; c; c = next) {
            next = c.nextSibling;
            if (c.nodeName !== "title") s.removeChild(c);
        }
        s.setAttribute("width", len(wide));
        s.setAttribute("height", len(tall));
        if (view && d) {
            s.setAttribute("viewBox", view.join(" "));
            var p = document.createElementNS(NS, "path");
            p.setAttribute("d", d);
            s.appendChild(p);
        } else s.removeAttribute("viewBox");
        if (line && d) s.setAttribute("stroke-width", line);
        else s.removeAttribute("stroke-width");
        s.classList.toggle("stroke-icon", line > 0);
        s.classList.toggle("ui-symbol", !line);
    }

    function kindIcon(glyph, kind, size) {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("class", "kind-icon");
        s.setAttribute("data-ui", "KindIcon");
        s.setAttribute("data-ui-done", "");
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        if (glyph != null && glyph !== "") s.setAttribute("data-glyph", glyph);
        if (kind != null && kind !== "") s.setAttribute("data-kind", kind);
        if (size != null && size !== "") s.setAttribute("data-size", size);
        s.boxKind = { sync: function () { drawKind(s); } };
        drawKind(s);
        return s;
    }
    UI.kindIcon = kindIcon;

    kinds.KindIcon = function (el) {
        replace(el, kindIcon(el.getAttribute("data-glyph"), el.getAttribute("data-kind"), el.getAttribute("data-size")));
    };

    // ColorPickerControl (Views/ColorPickerControl.xaml and .xaml.cs): a
    // square of saturation across and value down, 200 by 200, and a strip
    // of hue, 24 by 200, 20 to its right, each in a line of 1 in the
    // disabled text color (xaml 5-74). The square is the hue under a white
    // fade across and a black fade down (24-42), with a ring of 14 on the
    // color (44-46). The strip runs from red at the top through the hues to
    // red at the foot (55-67), with a bar of 28 by 3 on the hue, 2 past the
    // strip on each side (68-71). A shape's line lies inside its bounds
    // (wpf Ellipse.cs 109-116, Rectangle.cs 163-170), so the ring is a line
    // of 2 inside its 14 and the bar is white through. Neither frame clips
    // the marks. The color is three bytes, data-r, data-g and data-b: red
    // 0, green 0 and blue 255 where none is set (xaml.cs 31-42). The marks
    // follow each byte that changes, one at a time in that order, and the
    // hue stays where the color has no saturation (89-97, 198-207). A press
    // of the left button in the square or the strip, and a move with it
    // held, set the color from the pointer, and a move without it ends the
    // drag (103-176). The control then writes the bytes that changed to its
    // data attributes and fires colorchange, whose detail is { rgb, changed
    // }, and the marks stay where the pointer put them (182-196). Screen
    // readers pass over it (21-29), and it takes no focus. After setting
    // its data, call BoxUI.refresh(el).
    var PICKER_KEYS = ["data-r", "data-g", "data-b"], PICKER_START = [0, 0, 255];

    // Math.Round (264): a half goes to the even byte.
    function roundHalfEven(x) {
        var f = Math.floor(x), d = x - f;
        return d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f;
    }

    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

    // HsvToRgb (244-265): hue in degrees, saturation and value from 0 to 1.
    function hsvToRgb(hue, sat, val) {
        hue = ((hue % 360) + 360) % 360;
        sat = clamp01(sat);
        val = clamp01(val);
        var c = val * sat, hp = hue / 60, x = c * (1 - Math.abs(hp % 2 - 1)), m = val - c, k;
        if (hp < 1) k = [c, x, 0];
        else if (hp < 2) k = [x, c, 0];
        else if (hp < 3) k = [0, c, x];
        else if (hp < 4) k = [0, x, c];
        else if (hp < 5) k = [x, 0, c];
        else k = [c, 0, x];
        return [roundHalfEven((k[0] + m) * 255), roundHalfEven((k[1] + m) * 255), roundHalfEven((k[2] + m) * 255)];
    }

    // RgbToHsv (267-285): [hue, saturation, value].
    function rgbToHsv(r, g, b) {
        var rf = r / 255, gf = g / 255, bf = b / 255;
        var max = Math.max(rf, Math.max(gf, bf)), min = Math.min(rf, Math.min(gf, bf)), delta = max - min;
        var sat = max === 0 ? 0 : delta / max, hue;
        if (delta === 0) return [0, sat, max];
        if (max === rf) hue = 60 * (((gf - bf) / delta) % 6);
        else if (max === gf) hue = 60 * (((bf - rf) / delta) + 2);
        else hue = 60 * (((rf - gf) / delta) + 4);
        if (hue < 0) hue += 360;
        return [hue, sat, max];
    }

    kinds.ColorPickerControl = function (el) {
        el.classList.add("ui-color-picker");
        el.setAttribute("aria-hidden", "true");
        var svFrame = h("div", "ui-color-frame"), sv = h("div", "ui-color-sv"), hueLayer = h("div", "ui-color-hue");
        var ring = h("div", "ui-color-ring");
        sv.appendChild(hueLayer);
        sv.appendChild(h("div", "ui-color-white"));
        sv.appendChild(h("div", "ui-color-black"));
        sv.appendChild(ring);
        svFrame.appendChild(sv);
        var stripFrame = h("div", "ui-color-frame"), strip = h("div", "ui-color-strip"), bar = h("div", "ui-color-bar");
        strip.appendChild(bar);
        stripFrame.appendChild(strip);
        el.appendChild(svFrame);
        el.appendChild(stripFrame);
        var rgb = PICKER_START.slice(), hue = 0, sat = 0, val = 0;

        // RecomputeHsvFromRgb (198-207).
        function recompute() {
            var hsv = rgbToHsv(rgb[0], rgb[1], rgb[2]);
            if (hsv[1] > 0) hue = hsv[0];
            sat = hsv[1];
            val = hsv[2];
        }
        // RefreshHueLayer (216-221).
        function paintHue() {
            hueLayer.style.backgroundColor = "rgb(" + hsvToRgb(hue, 1, 1).join(", ") + ")";
        }
        // RefreshCursors (225-238), each mark's place rounded as the
        // layout rounds a child's offset (wpf FrameworkElement.cs
        // 4765-4770).
        function place() {
            var w = sv.clientWidth || 200, sh = sv.clientHeight || 200, hh = strip.clientHeight || 200;
            ring.style.left = snap(sat * w - 7) + "px";
            ring.style.top = snap((1 - val) * sh - 7) + "px";
            bar.style.top = snap(hue / 360 * hh - 1.5) + "px";
        }
        // WriteRgbFromHsv (182-196): only a byte that changes is written,
        // as a dependency property set to the value it holds changes
        // nothing.
        function write() {
            var next = hsvToRgb(hue, sat, val), changed = [false, false, false], any = false;
            for (var i = 0; i < 3; i++) {
                if (next[i] === rgb[i]) continue;
                rgb[i] = next[i];
                el.setAttribute(PICKER_KEYS[i], String(next[i]));
                changed[i] = any = true;
            }
            if (any) fire(el, "colorchange", { rgb: rgb.slice(), changed: changed });
        }
        // The pointer's place on a part, in its own pixels.
        function at(part, e) {
            var r = part.getBoundingClientRect();
            var kx = r.width ? part.clientWidth / r.width : 1, ky = r.height ? part.clientHeight / r.height : 1;
            return [(e.clientX - r.left) * kx, (e.clientY - r.top) * ky];
        }
        // UpdateSvFromMouse (130-138).
        function svFrom(e) {
            var p = at(sv, e);
            sat = clamp01(p[0] / (sv.clientWidth || 200));
            val = clamp01(1 - p[1] / (sv.clientHeight || 200));
            write();
            place();
        }
        // UpdateHueFromMouse (169-176).
        function hueFrom(e) {
            hue = clamp01(at(strip, e)[1] / (strip.clientHeight || 200)) * 360;
            write();
            paintHue();
            place();
        }
        // The handlers of either part (103-128, 144-167).
        function drag(part, from) {
            var on = false;
            function end(e) {
                on = false;
                if (part.hasPointerCapture(e.pointerId)) part.releasePointerCapture(e.pointerId);
            }
            part.addEventListener("pointerdown", function (e) {
                if (e.button !== 0) return;
                on = true;
                try { part.setPointerCapture(e.pointerId); } catch (x) { /* a pointer already gone */ }
                from(e);
            });
            part.addEventListener("pointermove", function (e) {
                if (!(e.buttons & 1)) {
                    if (on) end(e);
                    return;
                }
                if (on) from(e);
            });
            part.addEventListener("pointerup", function (e) {
                if (e.button === 0) end(e);
            });
        }
        // OnRgbChanged (89-97) for each byte set on the element that
        // differs from the one held.
        function sync() {
            var moved = false;
            for (var i = 0; i < 3; i++) {
                var a = el.getAttribute(PICKER_KEYS[i]), v = a == null || a === "" ? NaN : +a;
                if (!(v >= 0 && v <= 255 && v === Math.floor(v)) || v === rgb[i]) continue;
                rgb[i] = v;
                recompute();
                moved = true;
            }
            if (moved) {
                paintHue();
                place();
            }
        }
        drag(sv, svFrom);
        drag(strip, hueFrom);
        sync();
        // Loaded (81-86).
        recompute();
        paintHue();
        place();
        el.boxColor = { sync: sync };
    };

    // Slider (EmberSlider, PadForge App.xaml 1277-1367): the side before
    // the thumb is filled to the value. --fill is the value's place from 0
    // to 1. It follows the user's drag and keys through the input event,
    // and a value set in script through the slider's value and
    // valueAsNumber, which upgrade wraps. After changing min or max, call
    // BoxUI.refresh(slider).
    var inputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    var inputNumber = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "valueAsNumber");

    function sliderFill(el) {
        var min = parseFloat(el.min), max = parseFloat(el.max), v = parseFloat(inputValue.get.call(el));
        if (isNaN(min)) min = 0;
        if (isNaN(max)) max = 100;
        var f = max > min ? (v - min) / (max - min) : 0;
        el.style.setProperty("--fill", String(isNaN(f) ? 0 : Math.min(1, Math.max(0, f))));
    }

    function slider(el) {
        if (!el.boxSlider) {
            el.boxSlider = true;
            Object.defineProperty(el, "value", {
                configurable: true,
                get: function () { return inputValue.get.call(this); },
                set: function (v) { inputValue.set.call(this, v); sliderFill(this); }
            });
            Object.defineProperty(el, "valueAsNumber", {
                configurable: true,
                get: function () { return inputNumber.get.call(this); },
                set: function (v) { inputNumber.set.call(this, v); sliderFill(this); }
            });
            el.addEventListener("keydown", sliderKey);
        }
        sliderFill(el);
    }

    document.addEventListener("input", function (e) {
        var t = e.target;
        if (t && t.classList && t.classList.contains("ui-slider")) sliderFill(t);
    }, true);

    // The Slider's keys (wpf Slider.cs 127-201 and 1337-1385). With no
    // modifier held, Up and Right raise the value by SmallChange, Down and
    // Left lower it by SmallChange, Page Up and Page Down move it by
    // LargeChange, Home sets the least and End the most. Left and Right
    // trade places on a slider laid out right to left (187-197). The
    // slider takes each of these keys whether or not the value moves, so
    // nothing past it sees one (CommandManager.cs 421-425, UIElement.cs
    // 1934-1947). A key pressed with a modifier is not the slider's (173):
    // the value stays, and the key goes on. SmallChange and LargeChange
    // are the slider's data-small-change and data-large-change, 0.1 and 1
    // where it carries none (RangeBase.cs 260-265, 271-274 and 298-301). A
    // step that is a number snaps the value to ticks that far apart from
    // the least, as a drag does, and a step of "any" does not snap, the
    // ticks then 1 apart (TickFrequency, Slider.cs 486-489). A key that
    // changes the value raises input and then change, as the browser does
    // for its own keys.
    var SLIDER_KEYS = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 2, PageDown: -2, Home: -3, End: 3 };

    function sliderKey(e) {
        if (!Object.prototype.hasOwnProperty.call(SLIDER_KEYS, e.key)) return;
        e.preventDefault();
        if (e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
        e.stopPropagation();
        var el = e.currentTarget, kind = SLIDER_KEYS[e.key];
        if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && getComputedStyle(el).direction === "rtl") kind = -kind;
        var min = parseFloat(el.min), max = parseFloat(el.max), v = parseFloat(inputValue.get.call(el)), to;
        if (isNaN(min)) min = 0;
        if (isNaN(max)) max = 100;
        if (max < min) max = min;
        if (kind === -3) to = min;
        else if (kind === 3) to = max;
        else {
            var step = el.getAttribute("step"), snap = !(step && step.trim().toLowerCase() === "any");
            var tick = parseFloat(step);
            if (!(tick > 0)) tick = 1;
            var d = kind === 1 || kind === -1 ? sliderChange(el, "data-small-change", 0.1)
                : sliderChange(el, "data-large-change", 1);
            to = moveToNextTick(v, min, max, snap, tick, kind < 0 ? -d : d);
        }
        if (to === v) return;
        var was = inputValue.get.call(el);
        el.value = String(Math.max(min, Math.min(max, to)));
        if (inputValue.get.call(el) === was) return;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function sliderChange(el, name, def) {
        var a = el.getAttribute(name), v = a == null ? NaN : parseFloat(a);
        return isFinite(v) && v >= 0 ? v : def;
    }

    // DoubleUtil (wpf Shared/MS/Internal/DoubleUtil.cs 23, 41-49, 99-105
    // and 144-147).
    var DBL_EPSILON = 2.2204460492503131e-16;

    function areClose(a, b) {
        if (a === b) return true;
        var eps = (Math.abs(a) + Math.abs(b) + 10) * DBL_EPSILON, delta = a - b;
        return -eps < delta && eps > delta;
    }

    function greaterThanZero(v) { return v >= 10 * DBL_EPSILON; }

    // Math.Round(double) (dotnet/runtime Math.cs 1307-1349): to the nearest
    // whole number, a half to the even one.
    function roundEven(a) {
        var edge = 4503599627370496;
        if (Math.abs(a) >= edge) return a;
        var neg = a < 0 || (a === 0 && 1 / a < 0), t = neg ? -edge : edge;
        var r = Math.abs((a + t) - t);
        return neg ? -r : r;
    }

    // SnapToTick (Slider.cs 1143-1193) on a slider with no Ticks list.
    function snapToTick(v, min, max, tick) {
        var previous = min, next = max;
        if (greaterThanZero(tick)) {
            previous = min + roundEven((v - min) / tick) * tick;
            next = Math.min(max, previous + tick);
        }
        var half = (previous + next) * 0.5;
        return v > half || areClose(v, half) ? next : previous;
    }

    // MoveToNextTick (Slider.cs 1198-1261) on a slider with no Ticks list:
    // where a move by direction lands, the value itself where it stays.
    function moveToNextTick(v, min, max, snap, tick, direction) {
        if (direction === 0) return v;
        var up = direction > 0, next = Math.max(min, Math.min(max, v + direction));
        if (snap) next = snapToTick(next, min, max, tick);
        if (next === v && !(up && v === max) && !(!up && v === min) && greaterThanZero(tick)) {
            next = min + (roundEven((v - min) / tick) + (up ? 1 : -1)) * tick;
        }
        return next;
    }

    // ScrollViewer and DynamicScrollViewer: a box that scrolls, with
    // PadForge's bar over its right 14 in place of the browser's, which
    // controls.css hides. ScrollViewer is wpfui's plain viewer
    // (ScrollViewer.xaml 13-72) with its bar (ScrollBar.xaml 20-232,
    // 356-376): at rest only the thumb, 6 wide, and under the pointer the
    // track's fill, the two carets and a thumb 8 wide, over 0.16 s.
    // DynamicScrollViewer is wpfui's DynamicScrollViewer.xaml with the bar
    // App.xaml 1453-1523 gives it: the track's fill and a 6-wide thumb
    // always, no carets, nothing under the pointer. Either lays its content
    // under the bar. The bar shows while the box can scroll, or always when
    // the box's overflow-y is scroll, WPF's Visible. Its parts take no
    // focus (ScrollBar.xaml 28, 84-85, 100-101). The box keeps the
    // browser's own scrolling. The bar is the box's next sibling, placed on
    // the box by anchor positioning, and goes when the box leaves the
    // document. While it shows, the box carries data-ui-bar.
    var barCount = 0;
    var anchored = !!(global.CSS && CSS.supports && CSS.supports("anchor-name: --a"));

    // A length as WPF's layout rounding leaves it: whole device pixels, a
    // half going to the even one (UIElement.cs 1079-1101).
    function snap(v) {
        var d = global.devicePixelRatio || 1, x = v * d, f = Math.floor(x);
        var r = Math.abs(x - f - 0.5) < 1e-6 ? (f % 2 === 0 ? f : f + 1) : Math.round(x);
        return r / d;
    }

    function scrollViewer(box, dynamic) {
        var n = ++barCount;
        var bar = h("div", "ui-scrollbar" + (dynamic ? " dynamic" : ""));
        bar.setAttribute("aria-hidden", "true");
        bar.hidden = true;
        var fill = h("div", "ui-scrollbar-fill");
        var track = h("div", "ui-scrollbar-track");
        var thumb = h("div", "ui-scrollbar-thumb");
        track.appendChild(thumb);
        bar.appendChild(fill);
        var up = null, down = null;
        if (!dynamic) {
            up = h("div", "ui-scrollbar-line up");
            up.appendChild(symbol("CaretUp24", 11, true));
            down = h("div", "ui-scrollbar-line down");
            down.appendChild(symbol("CaretDown24", 11, true));
            bar.appendChild(up);
            bar.appendChild(down);
        }
        bar.appendChild(track);
        box.parentNode.insertBefore(bar, box.nextSibling);
        if (anchored) {
            box.style.setProperty("anchor-name", "--ui-scroll-" + n);
            bar.style.setProperty("position-anchor", "--ui-scroll-" + n);
        }

        // What the bar last drew, for the pointer to work against.
        var now = { enabled: false, length: 0, len: 0, range: 0 };

        // Track.cs 599-660: the thumb is the track times the viewport over
        // the extent, at least half the system's scroll button (17, so 8),
        // and the track hides when there is nothing to scroll or the thumb
        // would not fit. The rows over and under the track are 14 at most
        // (ScrollBar.xaml 117-121, App.xaml 1455-1459).
        function update() {
            if (!box.isConnected) {
                stop();
                return;
            }
            var style = getComputedStyle(box);
            var view = box.clientHeight, extent = box.scrollHeight, range = extent - view;
            var drawn = box.getClientRects().length > 0;
            var on = drawn && (style.overflowY === "scroll" || (style.overflowY === "auto" && range > 0));
            bar.hidden = !on;
            if (on) box.setAttribute("data-ui-bar", "");
            else box.removeAttribute("data-ui-bar");
            if (!on) return;
            bar.style.zIndex = style.zIndex;
            if (!anchored) {
                var parent = bar.offsetParent || document.documentElement;
                var pr = parent.getBoundingClientRect(), br = box.getBoundingClientRect(), ps = getComputedStyle(parent);
                bar.style.left = br.right - pr.left - parseFloat(ps.borderLeftWidth) + parent.scrollLeft - 14 + "px";
                bar.style.top = br.top - pr.top - parseFloat(ps.borderTopWidth) + parent.scrollTop + "px";
                bar.style.height = br.height + "px";
            }
            // The bar is disabled while there is nothing to scroll
            // (ScrollBar.cs 190-194), so the pointer wakes nothing.
            now.enabled = range > 0;
            if (!now.enabled) bar.classList.remove("over", "out");
            var height = box.getBoundingClientRect().height;
            var row = snap(Math.min(14, height / 2));
            var length = Math.max(0, height - 2 * row);
            track.style.top = row + "px";
            track.style.height = length + "px";
            // The 12 wide parts stand 1 in from the bar's edge, and each
            // caret's 12 square in the middle of its row, at offsets layout
            // rounds to whole device pixels (FrameworkElement.cs 4765-4770).
            // The track's 4 in is whole at every Windows scale.
            var inset = snap(1);
            fill.style.left = inset + "px";
            if (up) {
                var pad = snap((row - 12) / 2);
                up.style.left = down.style.left = inset + "px";
                up.style.top = pad + "px";
                down.style.bottom = pad + "px";
            }
            var len = now.enabled ? Math.max(8, length * view / extent) : 0;
            now.length = length;
            now.range = range;
            if (!now.enabled || len > length) {
                thumb.hidden = true;
                now.len = 0;
                return;
            }
            thumb.hidden = false;
            now.len = len;
            var at = (length - len) * Math.min(1, Math.max(0, box.scrollTop / range));
            thumb.style.top = snap(at) + "px";
            thumb.style.height = snap(len) + "px";
        }

        // The box scrolls to put the thumb's top at y in the track.
        function thumbTo(y) {
            var room = now.length - now.len;
            box.scrollTop = room > 0 ? now.range * Math.min(1, Math.max(0, y / room)) : 0;
        }

        // The thumb follows the pointer, and goes back to where it was
        // while the pointer is more than 150 to the side (ScrollBar.cs
        // 316-357, 739).
        function drag(e, grab) {
            var x0 = e.clientX, start = box.scrollTop;
            thumb.setPointerCapture(e.pointerId);
            function move(ev) {
                if (Math.abs(ev.clientX - x0) > 150) box.scrollTop = start;
                else thumbTo(ev.clientY - track.getBoundingClientRect().top - grab);
            }
            function end() {
                thumb.removeEventListener("pointermove", move);
                thumb.removeEventListener("lostpointercapture", end);
            }
            thumb.addEventListener("pointermove", move);
            thumb.addEventListener("lostpointercapture", end);
        }

        // A RepeatButton (RepeatButton.cs 153-175): a step on the press,
        // then one every 33 ms after 500 while the pointer stays on the
        // part it pressed, as at Windows' default keyboard delay and speed.
        // Each step redraws the bar at once, so the next test of where the
        // thumb is does not wait for the scroll event.
        function repeat(e, part, step, inside) {
            var x = e.clientX, y = e.clientY, timer = 0;
            part.setPointerCapture(e.pointerId);
            step();
            update();
            function tick() {
                if (inside(x, y)) {
                    step();
                    update();
                }
                timer = setTimeout(tick, 33);
            }
            timer = setTimeout(tick, 500);
            function move(ev) { x = ev.clientX; y = ev.clientY; }
            function end() {
                clearTimeout(timer);
                part.removeEventListener("pointermove", move);
                part.removeEventListener("lostpointercapture", end);
            }
            part.addEventListener("pointermove", move);
            part.addEventListener("lostpointercapture", end);
        }

        function within(el, x, y) {
            var r = el.getBoundingClientRect();
            return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
        }

        bar.addEventListener("mousedown", function (e) { e.preventDefault(); });
        bar.addEventListener("pointerdown", function (e) {
            if (e.button !== 0 || !now.enabled) return;
            var t = e.target;
            // A line, 16 (ScrollViewer.cs 2866).
            if (up && up.contains(t)) {
                repeat(e, up, function () { box.scrollTop -= 16; }, function (x, y) { return within(up, x, y); });
                return;
            }
            if (down && down.contains(t)) {
                repeat(e, down, function () { box.scrollTop += 16; }, function (x, y) { return within(down, x, y); });
                return;
            }
            if (!track.contains(t) || thumb.hidden) return;
            var tr = track.getBoundingClientRect();
            // Shift puts the thumb's middle under the pointer (ScrollBar.cs
            // 133-160), and a drag goes on from there if the press was on
            // the thumb.
            if (e.shiftKey) {
                thumbTo(e.clientY - tr.top - now.len / 2);
                update();
                if (thumb.contains(t)) drag(e, e.clientY - thumb.getBoundingClientRect().top);
                return;
            }
            if (thumb.contains(t)) {
                drag(e, e.clientY - thumb.getBoundingClientRect().top);
                return;
            }
            // A page, the viewport's height, toward the pointer, while the
            // pointer stays between the thumb and the track's end.
            var dir = e.clientY < thumb.getBoundingClientRect().top ? -1 : 1;
            repeat(e, track, function () { box.scrollTop += dir * box.clientHeight; }, function (x, y) {
                var r = track.getBoundingClientRect(), m = thumb.getBoundingClientRect();
                if (x < r.left || x >= r.right || y < r.top || y >= r.bottom || thumb.hidden) return false;
                return dir < 0 ? y < m.top : y >= m.bottom;
            });
        });
        // The wheel over the bar scrolls the box, as it would over the bar
        // inside WPF's viewer.
        bar.addEventListener("wheel", function (e) {
            e.preventDefault();
            var unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.clientHeight : 1;
            box.scrollBy(0, e.deltaY * unit);
        }, { passive: false });
        if (!dynamic) {
            bar.addEventListener("mouseenter", function () {
                if (!now.enabled) return;
                bar.classList.remove("out");
                bar.classList.add("over");
            });
            bar.addEventListener("mouseleave", function () {
                if (!bar.classList.contains("over")) return;
                bar.classList.remove("over");
                bar.classList.add("out");
            });
        }

        var sizes = new ResizeObserver(update);
        sizes.observe(box);
        for (var c = box.firstElementChild; c; c = c.nextElementSibling) sizes.observe(c);
        var kids = new MutationObserver(function (records) {
            records.forEach(function (r) {
                r.addedNodes.forEach(function (k) { if (k.nodeType === 1) sizes.observe(k); });
                r.removedNodes.forEach(function (k) { if (k.nodeType === 1) sizes.unobserve(k); });
            });
            update();
        });
        kids.observe(box, { childList: true });
        box.addEventListener("scroll", update, { passive: true });

        function stop() {
            sizes.disconnect();
            kids.disconnect();
            box.removeEventListener("scroll", update);
            bar.remove();
        }

        update();
        return { bar: bar, update: update, stop: stop };
    }

    kinds.ScrollViewer = function (el) { el.boxBar = scrollViewer(el, false); };
    kinds.DynamicScrollViewer = function (el) { el.boxBar = scrollViewer(el, true); };

    // Upgrades every control under root, root itself included, that has
    // not been upgraded yet, and every slider.
    UI.upgrade = function (root) {
        root = root || document;
        var els = Array.prototype.slice.call(root.querySelectorAll("[data-ui]"));
        if (root.matches && root.matches("[data-ui]")) els.unshift(root);
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (el.hasAttribute("data-ui-done")) continue;
            var kind = kinds[el.getAttribute("data-ui")];
            el.setAttribute("data-ui-done", "");
            if (kind) kind(el);
            else if (global.console) console.warn("No control named " + el.getAttribute("data-ui"));
        }
        if (root.matches && root.matches("input.ui-slider")) slider(root);
        var sliders = root.querySelectorAll("input.ui-slider");
        for (var k = 0; k < sliders.length; k++) slider(sliders[k]);
    };

    // Redraws a control from what the page set on it: a Slider after its
    // min or max changed, a ComboBox's select after its options or value
    // changed, a ToggleSwitch or a CheckBox after its box was checked in
    // code, a FoldCard or MoreRow after its data attributes changed, a
    // reset button after its label, title or words changed, a
    // BatteryMeter, a KindIcon or a ColorPickerControl after its data
    // changed, a ScrollViewer or DynamicScrollViewer after a change its
    // observers do not see, such as its overflow set in code.
    UI.refresh = function (el) {
        if (el.classList && el.classList.contains("ui-slider") && el.tagName === "INPUT") slider(el);
        else if (el.boxReset) el.boxReset.sync();
        else if (el.boxBattery) el.boxBattery.sync();
        else if (el.boxKind) el.boxKind.sync();
        else if (el.boxColor) el.boxColor.sync();
        else if (el.boxFold) el.boxFold.sync();
        else if (el.boxCombo) el.boxCombo.refresh();
        else if (el.boxBar) el.boxBar.update();
        else if (el.closest && el.closest(".ui-toggle") && el.closest(".ui-toggle").boxToggle) el.closest(".ui-toggle").boxToggle.sync();
        else if (el.boxToggle) el.boxToggle.sync();
        else if (el.closest && el.closest(".ui-check") && el.closest(".ui-check").boxCheck) el.closest(".ui-check").boxCheck.sync();
    };

    // The arrows in a radiogroup, such as a SegmentTrack: the focus goes to
    // the nearest of its buttons that way and picks nothing, and Space
    // picks, as WPF's directional navigation does for a RadioButton, which
    // leaves the arrows alone (KeyboardNavigation.cs 1220-1237). WPF goes on
    // past the group's end to what stands beyond. Here the focus stays in
    // the group. A group with arrows of its own takes the key first
    // (pages/settings.js, the theme tiles).
    document.addEventListener("keydown", function (e) {
        if (e.defaultPrevented || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || !/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
        var from = e.target.closest && e.target.closest('button[role="radio"]'), group = from && from.closest('[role="radiogroup"]');
        if (!group) return;
        var across = e.key === "ArrowLeft" || e.key === "ArrowRight", forth = e.key === "ArrowRight" || e.key === "ArrowDown";
        var s = from.getBoundingClientRect(), best = null, least = Infinity;
        group.querySelectorAll('button[role="radio"]').forEach(function (b) {
            if (b === from || b.disabled || !b.getClientRects().length) return;
            var t = b.getBoundingClientRect();
            var ahead = across ? (forth ? t.left - s.right : s.left - t.right) : forth ? t.top - s.bottom : s.top - t.bottom;
            var beside = across ? Math.min(s.bottom, t.bottom) - Math.max(s.top, t.top) : Math.min(s.right, t.right) - Math.max(s.left, t.left);
            if (ahead < -2 || beside <= 0 || ahead >= least) return;
            least = ahead;
            best = b;
        });
        if (!best) return;
        e.preventDefault();
        best.focus();
    });

    UI.kinds = kinds;
    // String.Trim, for a page that reads typed text as PadForge's code
    // does (pages/pad-lights.js, the hex boxes).
    UI.netTrim = netTrim;
    // A ListBox's text search, paging, Home and End, for a list a page
    // draws itself.
    UI.listKeys = listKeys;
    UI.textSearch = textSearch;
    UI.listStop = listStop;
    // Whether a ComboBox's list is open.
    UI.listOpen = function () { return !!openCombo; };
    // The keyboard's stops under a part, in the page's order. A radio
    // button that is not checked is no stop while another of its group is,
    // as Tab takes a group's checked one.
    UI.tabStops = function (part) {
        return Array.prototype.filter.call(part.querySelectorAll("button, input, select, textarea, a[href], [tabindex]"), function (x) {
            if (x.tabIndex < 0 || x.disabled || x.closest("[inert]") || !x.getClientRects().length || getComputedStyle(x).visibility === "hidden") return false;
            if (x.type !== "radio" || x.checked || !x.name) return true;
            return !document.querySelector('input[type="radio"][name="' + x.name + '"]:checked');
        });
    };
    UI.restOfPress = restOfPress;
    global.BoxUI = UI;
})(window);
