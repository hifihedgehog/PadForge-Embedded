// The controller page's section kit: the parts every section of the pad
// page builds its cards from (pages/pad-sticks.js, pad-lights.js and the
// sections after them). A Source reads, watches, writes and runs commands
// through data/model.js for one drawing and stops all it started on
// close(). The rows, value boxes, sliders, switches, pickers, resets and
// panels port PadForge's own (Controls/SettingRow.cs, TileGridPanel.cs,
// PartBodyPanel.cs and FoldPart.cs, and the styles of App.xaml,
// Views/PadPage.xaml and Resources/ControllerIcons.xaml, bb59658c8), over
// the shared controls where those have a version (controls/). pad-kit.css
// draws them under a section root that has the class pad-kit.
//
// index.html loads this file after pages/pad.js and before the sections,
// which read it as window.BoxPadKit.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var SW = BoxWords({
        Pad_ResetAll: "Reset All" // 2400
    });

    // Plumbing

    var NS = "http://www.w3.org/2000/svg";

    function svg(tag, attrs, parent) {
        var e = document.createElementNS(NS, tag);
        if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }

    function el(tag, cls, text, parent) {
        var e = h(tag, cls, text);
        if (parent) parent.appendChild(e);
        return e;
    }

    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

    // .NET's Math.Round: a half goes to the even neighbor.
    function roundEven(x) {
        return Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : Math.round(x);
    }

    // .NET's Math.Round(value, digits).
    function round(x, digits) {
        var p = Math.pow(10, digits || 0);
        return roundEven(x * p) / p;
    }

    function format(s, args) {
        return s.replace(/\{(\d+)\}/g, function (m, i) { return args[+i]; });
    }

    // SystemParameters.ClientAreaAnimation, as the browser reports it.
    function animationsOn() {
        return !(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }

    // A value of the look as the page's sheet holds it (shell/shell.css),
    // which shell/look.js sets to the box's, or the fallback where the
    // sheet holds none. A part drawn once in such a value keeps it, so a
    // color that must follow a new look is read through var() instead.
    function look(name, fallback) {
        var v = getComputedStyle(document.documentElement).getPropertyValue("--" + name).trim();
        return v || fallback;
    }

    // The one Source
    // Every read, watch, write and command of the section goes through
    // here to data/model.js, and everything it starts it stops on close().

    function Source() {
        this.offs = [];
        this.jobs = [];
        this.raf = 0;
        this.timers = [];
        this.timeouts = [];
        this.listeners = [];
        this.inputs = null;
        this.closed = false;
    }

    Source.prototype.model = function () { return global.padforge && global.padforge.model; };

    // Calls fn(value, prop, obj) on each change of any of props on obj.
    Source.prototype.watch = function (obj, props, fn) {
        var m = this.model(), self = this;
        if (!m || !obj || obj.$id === undefined) return;
        (Array.isArray(props) ? props : [props]).forEach(function (p) { self.offs.push(m.on(obj, p, fn)); });
    };

    // Runs fn once in the next animation frame however often it is asked
    // before then: the live values arrive far faster than a screen draws.
    Source.prototype.frame = function (fn) {
        if (this.closed) return;
        if (this.jobs.indexOf(fn) < 0) this.jobs.push(fn);
        if (this.raf) return;
        var self = this;
        this.raf = global.requestAnimationFrame(function () {
            self.raf = 0;
            var jobs = self.jobs;
            self.jobs = [];
            jobs.forEach(function (job) { job(); });
        });
    };

    Source.prototype.set = function (obj, prop, value) {
        var m = this.model();
        if (m && obj && !this.closed) m.set(obj, prop, value);
    };

    Source.prototype.invoke = function (obj, command, arg) {
        var m = this.model();
        if (m && obj && !this.closed) m.invoke(obj, command, arg);
    };

    // Asks the box to read a member again, as WPF reads it each time a new
    // container binds it (data/model.js, reread). For a member PadForge
    // works out on each read and raises no change for, whose value on the
    // page is the one that came with its object.
    Source.prototype.reread = function (obj, prop) {
        var m = this.model();
        if (m && obj && obj.$id !== undefined && !this.closed) m.reread(obj, prop);
    };

    Source.prototype.every = function (ms, fn) {
        this.timers.push(global.setInterval(fn, ms));
    };

    Source.prototype.close = function () {
        this.closed = true;
        this.offs.forEach(function (off) { off(); });
        this.offs = [];
        this.jobs = [];
        if (this.raf) global.cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.timers.forEach(function (id) { global.clearInterval(id); });
        this.timers = [];
        this.timeouts.forEach(function (id) { global.clearTimeout(id); });
        this.timeouts = [];
        this.listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
        this.listeners = [];
    };

    // A listener on the page, outside the section, that the section
    // removes on close.
    Source.prototype.listen = function (target, type, fn, options) {
        if (this.closed) return;
        target.addEventListener(type, fn, options);
        this.listeners.push([target, type, fn, options]);
    };

    // Whether a key was the input the page took last, as WPF's
    // KeyboardNavigation.IsKeyboardMostRecentInputDevice asks
    // (KeyboardNavigation.cs 809-812): a key going down or up makes it the
    // keyboard, a mouse button or the wheel the mouse (KeyboardDevice.cs
    // 730 and 746, MouseDevice.cs 1721, 1757 and 1765). The section follows
    // the page's input from the first part that asks, and a part asks when
    // it is built, so the key that brings the focus to it is seen.
    Source.prototype.keyboardLast = function () {
        if (!this.inputs && !this.closed) {
            var inputs = this.inputs = { keys: false }, capture = { capture: true, passive: true }, self = this;
            ["keydown", "keyup"].forEach(function (type) {
                self.listen(document, type, function () { inputs.keys = true; }, capture);
            });
            ["pointerdown", "pointerup", "wheel"].forEach(function (type) {
                self.listen(document, type, function () { inputs.keys = false; }, capture);
            });
        }
        return !!this.inputs && this.inputs.keys;
    };

    // Rows and panels
    // A row is the shared SettingRow, a card the shared CardBorder, and the
    // parts that fold the shared MoreRow, FoldCard and FoldList
    // (controls/). PadForge's other panels (Controls/TileGridPanel.cs and
    // PartBodyPanel.cs) are laid out by pad-kit.css, with the little each
    // needs in script here, as are the row parts the section styles draw
    // (PadPage.xaml 277-325 and 455-515, App.xaml 666-800 and 1294-1363,
    // ControllerIcons.xaml 91-101, 204-261, 747-765 and 1004-1044). Each
    // takes PadForge's class name, so a shared one in controls/ can take
    // its place.

    // Double.ToString() as a TextBox bound to a double shows it: the
    // shortest text that reads back as the number, in E notation under
    // 1E-04 and from 1E+15 (.NET Core 3.0 and later).
    function numText(v) {
        if (typeof v !== "number") return v == null ? "" : String(v);
        if (v !== v) return "NaN";
        if (!isFinite(v)) return v > 0 ? "Infinity" : "-Infinity";
        if (v === 0) return 1 / v < 0 ? "-0" : "0";
        var a = Math.abs(v);
        if (a < 1e-4 || a >= 1e15) {
            var m = v.toExponential().split("e"), e = Math.abs(+m[1]);
            return m[0] + "E" + (+m[1] < 0 ? "-" : "+") + (e < 10 ? "0" : "") + e;
        }
        return String(v);
    }

    // A number in a format of .NET's, as PadForge's bindings write it, in
    // en-US (UiLanguage.cs 24-30). .NET takes the sign from the number's
    // sign bit (Number.Formatting.cs 602) and writes it however the number
    // rounds, so -0 and -0.4 show as -0 in the format "0".

    // A custom format of "0", "0.0" or "0.00": the number to 15
    // significant digits first (Number.Formatting.cs 417-421, 596-599 and
    // 638-640, Double.cs 2329), then to the format's last digit, a half
    // going away from zero, which is why 2.675, whose exact value is under
    // 2.675, shows 2.68, and 0.5 shows 1. .NET takes a half at the 15th
    // digit to the even digit (Number.Dragon4.cs 424-429) where
    // toPrecision takes it up, which changes no number under 1E+11 written
    // to two decimals or fewer.
    function fixed(v, digits) {
        if (typeof v !== "number" || !isFinite(v)) return "";
        var s = Math.abs(v).toPrecision(15), e = s.indexOf("e");
        if (e >= 0) {
            var m = s.slice(0, e).replace(".", ""), x = +s.slice(e + 1);
            s = x < 0 ? "0." + new Array(-x).join("0") + m
                : m.length > x + 1 ? m.slice(0, x + 1) + "." + m.slice(x + 1) : m + new Array(x + 2 - m.length).join("0");
        }
        var p = s.indexOf("."), whole = p < 0 ? s : s.slice(0, p), frac = p < 0 ? "" : s.slice(p + 1);
        var d = (whole + (frac + new Array(digits + 1).join("0")).slice(0, digits)).split("");
        if (frac.charAt(digits) >= "5") {
            var i = d.length - 1;
            while (i >= 0 && d[i] === "9") d[i--] = "0";
            if (i >= 0) d[i] = String(+d[i] + 1);
            else d.unshift("1");
        }
        var t = d.join(""), w = t.slice(0, t.length - digits).replace(/^0+(?=\d)/, "");
        return (v < 0 || 1 / v < 0 ? "-" : "") + (digits ? w + "." + t.slice(t.length - digits) : w);
    }

    // The custom format "0.##": two decimals at the most, and no zero at
    // their end (a controller's number boxes, PadPage.xaml 5126-6441).
    function upTo2(v) {
        return fixed(v, 2).replace(/\.?0+$/, "");
    }

    // The standard format "F" with digits, as F0 or F2: the exact value to
    // that many decimals (Number.Formatting.cs 459-471 and 606-611), a half
    // going to the even digit (Number.Dragon4.cs 424-429), so 0.5 shows 0.
    // toFixed takes the exact value too but takes a half up, so a number
    // exactly halfway, one that times 2 to the power digits + 1 is an odd
    // whole number, gets the even neighbor here. For numbers under 1E+21,
    // which toFixed writes out.
    function fixedF(v, digits) {
        if (typeof v !== "number" || !isFinite(v)) return "";
        var a = Math.abs(v), s = a.toFixed(digits);
        if ((a * Math.pow(2, digits + 1)) % 2 === 1) {
            var down = a.toFixed(digits + 1).slice(0, digits ? -1 : -2);
            if (+down.charAt(down.length - 1) % 2 === 0) s = down;
        }
        return (v < 0 || 1 / v < 0 ? "-" : "") + s;
    }

    // What a converter of PadForge's own reads back from typed text: a
    // double by NumberStyles.Float, as FractionToPercentConverter reads one
    // (PadPage.xaml.cs 7056-7065), an int by NumberStyles.Integer, in the
    // en-US form. Undefined for text that is not one, which the binding
    // keeps out of the source. A box bound with no converter reads typed
    // text as parseBound does.
    var TYPED_FLOAT = /^[\t\n\v\f\r ]*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[\t\n\v\f\r ]*$/;
    var TYPED_INT = /^[\t\n\v\f\r ]*[+-]?\d+[\t\n\v\f\r ]*$/;
    function parseTyped(text, isInt) {
        var t = text.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g, "");
        if (isInt) {
            if (!TYPED_INT.test(text)) return undefined;
            var n = Number(t);
            return n >= -2147483648 && n <= 2147483647 ? n : undefined;
        }
        if (!TYPED_FLOAT.test(text)) return undefined;
        var v = Number(t);
        return isFinite(v) ? v : undefined;
    }

    // What WPF's default converter reads back from text typed into a box
    // bound to a number with no converter (wpf DefaultValueConverter.cs,
    // TryParse 194-238 and SystemConvertConverter 452-463): the type's
    // Parse with NumberStyles.Any in the binding's culture, which on
    // PadForge writes numbers as en-US does (UiLanguage.cs 24-30, 66-70),
    // then System.Convert's parse, which takes no text Any refuses. So
    // "1,600", "$800", "(5)", "5-" and "1.6e3" are numbers, and "1600.5"
    // is no int. The scan is .NET's (dotnet runtime 591ede8,
    // Number.Parsing.Common.cs, TryParseNumber 13-278 and
    // TryStringToNumber 280-299) with en-US's signs, "$", "." and ",", and
    // an int is made from it as TryNumberBufferToBinaryInteger makes one
    // (Number.Parsing.cs 116-174): ten digits at most before the point,
    // only zeros after it, within the int's range, and for an unsigned
    // type no minus but that of a zero written with no point. A double is
    // the value scanned, rounded once, as .NET rounds it. .NET also takes
    // en-US's infinity and NaN words for a double (TryParseFloat 948-1028),
    // and a double too large to hold is infinity. A page's message carries
    // neither, so those give no number here. Undefined for text that is no
    // number, which the binding keeps out of the source and marks invalid.
    function anyWhite(c) { return c === 0x20 || (c >= 0x09 && c <= 0x0D); }
    function anyDigit(c) { return c >= 0x30 && c <= 0x39; }
    function scanAny(text) {
        var n = text.length, p = 0;
        function at(i) { return i < n ? text.charCodeAt(i) : 0; }
        var SIGN = 1, PARENS = 2, DIGITS = 4, NONZERO = 8, POINT = 16, CURRENCY = 32;
        var state = 0, negative = false, currency = true, c = at(0);
        // The white before a sign is passed over, and after one only once
        // "$" has come (NumberNegativePattern 1).
        for (;;) {
            if (!anyWhite(c) || ((state & SIGN) && !(state & CURRENCY))) {
                if (!(state & SIGN) && (c === 0x2B || c === 0x2D)) {
                    state |= SIGN;
                    if (c === 0x2D) negative = true;
                } else if (c === 0x28 && !(state & SIGN)) {
                    state |= SIGN | PARENS;
                    negative = true;
                } else if (currency && c === 0x24) {
                    state |= CURRENCY;
                    currency = false;
                } else break;
            }
            c = at(++p);
        }
        // The digits from the first that is not 0, and how many of them
        // stand before the point.
        var digits = "", scale = 0;
        for (;;) {
            if (anyDigit(c)) {
                state |= DIGITS;
                if (c !== 0x30 || (state & NONZERO)) {
                    digits += String.fromCharCode(c);
                    if (!(state & POINT)) scale++;
                    state |= NONZERO;
                } else if (state & POINT) scale--;
            } else if (!(state & POINT) && c === 0x2E) {
                state |= POINT;
            } else if (!((state & DIGITS) && !(state & POINT) && c === 0x2C)) break;
            c = at(++p);
        }
        if (!(state & DIGITS)) return null;
        if (c === 0x45 || c === 0x65) {
            var back = p, minus = false;
            c = at(++p);
            if (c === 0x2B) c = at(++p);
            else if (c === 0x2D) { minus = true; c = at(++p); }
            if (anyDigit(c)) {
                var exp = 0;
                do {
                    if (exp >= 100000000) {
                        exp = 2147483647;
                        scale = 0;
                        while (anyDigit(c)) c = at(++p);
                        break;
                    }
                    exp = exp * 10 + (c - 0x30);
                    c = at(++p);
                } while (anyDigit(c));
                scale += minus ? -exp : exp;
            } else {
                p = back;
                c = at(p);
            }
        }
        for (;;) {
            if (!anyWhite(c)) {
                if (!(state & SIGN) && (c === 0x2B || c === 0x2D)) {
                    state |= SIGN;
                    if (c === 0x2D) negative = true;
                } else if (c === 0x29 && (state & PARENS)) {
                    state &= ~PARENS;
                } else if (currency && c === 0x24) {
                    currency = false;
                } else break;
            }
            c = at(++p);
        }
        if (state & PARENS) return null;
        // What is left may only be NUL characters (TrailingZeros 302-307).
        for (; p < n; p++) if (text.charCodeAt(p) !== 0) return null;
        return { negative: negative, digits: digits, scale: digits ? scale : 0, point: !!(state & POINT) };
    }
    function parseBound(text, isInt, unsigned) {
        var s = scanAny(String(text));
        if (!s) return undefined;
        if (!isInt) {
            var v = s.digits ? Number((s.negative ? "-" : "") + "0." + s.digits + "e" + s.scale) : (s.negative ? -0 : 0);
            return isFinite(v) ? v : undefined;
        }
        // An int keeps ten digits and fails on any digit past them that
        // is not 0. A zero written with no point is not negative.
        var kept = s.digits.slice(0, 10), count = kept.replace(/0+$/, "").length;
        if (/[1-9]/.test(s.digits.slice(10))) return undefined;
        var negative = s.negative && (s.digits !== "" || s.point);
        if (s.scale > 10 || s.scale < count || (unsigned && negative)) return undefined;
        var whole = kept.slice(0, count);
        for (var i = count; i < s.scale; i++) whole += "0";
        var m = count ? Number(whole) : 0;
        if (negative ? m > 2147483648 : m > 2147483647) return undefined;
        return negative && m ? -m : m;
    }

    // A one-shot timer the section stops on close.
    Source.prototype.later = function (ms, fn) {
        if (this.closed) return;
        var self = this, id = global.setTimeout(function () {
            var i = self.timeouts.indexOf(id);
            if (i >= 0) self.timeouts.splice(i, 1);
            if (!self.closed) fn();
        }, ms);
        this.timeouts.push(id);
    };

    // A control that asked the box to write a value shows the box's value
    // again a moment later, as a WPF binding reads its source back after
    // writing it. The box answers every set it applies with the value the
    // member holds after it, taken, clamped or refused. A set it cannot
    // apply is logged and dropped with no answer, and without this the
    // control would keep a value the box never took. The page's model
    // changes only when an answer comes (data/model.js, set), so until
    // then it holds the value the write replaced. A control that keeps
    // its writes the box has not answered passes them as sent, and settle
    // waits while any is out, since the control shows nothing for its own
    // answer when it comes (ours). A box busy with a new controller can
    // answer a strip's count later than SETTLE_MS, and without the wait
    // the strip's number box would show the old count while the box holds
    // the new one. After SETTLE_TRIES checks the writes still out count
    // as dropped and the held value shows. Only the latest settle on a
    // list acts, so the wait runs from the last write.
    var SETTLE_MS = 400, SETTLE_TRIES = 10;
    Source.prototype.settle = function (obj, prop, fn, sent) {
        var self = this, tries = 0, round = 0;
        if (sent) round = sent.settling = (sent.settling || 0) + 1;
        function check() {
            if (sent && sent.settling !== round) return;
            if (sent && sent.length && ++tries < SETTLE_TRIES) {
                self.later(SETTLE_MS, check);
                return;
            }
            if (sent) sent.length = 0;
            fn(obj[prop]);
        }
        this.later(SETTLE_MS, check);
    };

    // Whether a value the box sent is older than what the page wrote last.
    // sent holds the page's writes of a member that the box has not answered,
    // oldest first. An answer to one of them drops it and those before it, and
    // shows only when none is left: a key held on a slider writes again before
    // the box has answered, and an older answer would put the slider back. A
    // value that is none of them came from elsewhere, or the box made it of a
    // write it did not take as it was. It drops them all and shows.
    function older(sent, v) {
        sent.splice(0, sent.indexOf(v) < 0 ? sent.length : sent.indexOf(v) + 1);
        return sent.length > 0;
    }

    // Whether the box offers a command on an object: the commands it can
    // run are named in the object's $commands. A button for a command the
    // box does not have stays disabled.
    Source.prototype.has = function (obj, command) {
        return !!obj && Array.isArray(obj.$commands) && obj.$commands.indexOf(command) >= 0;
    };

    // Whether the box sent a member of an object at all.
    function sent(obj, prop) {
        return !!obj && Object.prototype.hasOwnProperty.call(obj, prop);
    }

    function show(e, on) { e.hidden = !on; }

    // The pad and its device

    // VirtualControllerType by value, for a box that sends the number
    // (Common/VirtualControllerTypes.cs in PadForge.Engine).
    var TYPES = ["Xbox", "PlayStation", "Extended", "Midi", "KeyboardMouse", "Nintendo", "Vr"];

    // PadViewModel.OutputType, as IsKBM, IsMidi and IsVr read it
    // (PadPage.xaml.cs 854-867).
    function outputType(pad) {
        var t = pad.OutputType;
        return typeof t === "number" ? TYPES[t] : t;
    }

    // What SyncTabVisibility works out about the device picked in Driven
    // by (PadPage.xaml.cs 1017-1240), which the box works out as PadForge
    // does and sends as the entry's SelectedDeviceCaps, each fact under its
    // local's name. A fact the box does not send is false, as every one is
    // with no device picked.
    function deviceFacts(pad) {
        var c = pad.SelectedDeviceCaps;
        return function (name) { return !!c && typeof c === "object" && c[name] === true; };
    }

    // A list the box sent, or none.
    function list(v) { return Array.isArray(v) ? v : []; }

    // A number the box sent, or the control's own default where a binding
    // would have found none.
    function numberOr(v, fallback) { return typeof v === "number" && isFinite(v) ? v : fallback; }

    // Words on a row

    // DzLabel, DzFirstLabel and EndsLabel (PadPage.xaml 4994-5017,
    // 455-460): a row's label. One of more than 27 letters, as some
    // languages have, stands over its row on a phone (controls.css).
    function rowLabel(cls, words, tip) {
        var t = h("span", cls + (words && words.length > 27 ? " long-label" : ""), words);
        if (tip) t.title = tip;
        return t;
    }

    // DzPercent, FieldUnit (510-515): a value's unit, 6 after it.
    function unit(words) { return h("span", "dz-percent", words); }

    // CardDescription (ControllerIcons.xaml 255-261).
    function description(words) { return h("div", "card-description", words); }

    // A StackPanel: its parts one under the next, each margin kept whole.
    function stack(cls) { return h("div", "stack-panel" + (cls ? " " + cls : "")); }

    // ChipSteel (ControllerIcons.xaml 91-101): the card head's quiet tag.
    function chipSteel(words) {
        var c = h("span", "chip-steel");
        c.appendChild(h("span", null, words));
        return c;
    }

    // Buttons

    // A button that runs a command of the box's. It is enabled while the
    // box offers the command and nothing around it is disabled (setEnabled,
    // as a disabled row disables what it holds).
    function commandButton(src, b, obj, command, arg) {
        var outer = true;
        function sync() { b.disabled = !outer || !src.has(obj, command); }
        sync();
        b.addEventListener("click", function () {
            if (outer && src.has(obj, command)) src.invoke(obj, command, arg);
        });
        b.setEnabled = function (on) { outer = !!on; sync(); };
        return b;
    }

    // A list of inputs with a Record button beside it. A pick of another
    // entry ends that button's recording in the setter it reaches. A pick of
    // the entry the list already shows sets nothing, so the box hears of it
    // (InputListPick.cs, model/PageRoot.Pads.cs, PickedAgain).
    function endsRecording(src, select, obj, prop) {
        select.addEventListener("pickedagain", function () {
            if (src.has(obj, "PickedAgain")) src.invoke(obj, "PickedAgain", prop);
        });
    }

    // A Paste of PadForge's, run in the click. The box cannot read this
    // computer's clipboard. Where the browser offers
    // navigator.clipboard.readText (a page on https or localhost), the page
    // reads the text, posts it to /transfer/ with X-PadForge-Paste, and calls
    // textCommand with the token the box answers. That runs PadForge's paste
    // of given text (PadViewModel.cs 8867 and 6399). Where readText is
    // missing, or the browser refuses it, boxCommand runs PadForge's Paste on
    // the box's clipboard, which holds the box's last copy. A text that does
    // not reach the box, or that the box refuses, pastes nothing, and a
    // notice says so (shell/shell.js, postText).
    function pasteFromComputer(obj, textCommand, boxCommand) {
        var m = global.padforge && global.padforge.model;
        if (!m || !obj) return;
        var offered = list(obj.$commands), clip = global.navigator.clipboard;
        function fromBox() { if (offered.indexOf(boxCommand) >= 0) m.invoke(obj, boxCommand); }
        if (!global.isSecureContext || !clip || !clip.readText || offered.indexOf(textCommand) < 0) {
            fromBox();
            return;
        }
        clip.readText().then(function (text) {
            return global.BoxShell.postText(text).then(function (token) {
                if (token) m.invoke(obj, textCommand, { token: token });
            });
        }, fromBox);
    }

    // The package cards' body: Sound Packages (PadPage.xaml 13405-13437) and
    // Icon Packages (17385-17429). Add Package..., Create Package... and
    // Remove stand side by side, 6 apart and 8 over what follows. Under them
    // the line for an empty registry (CardDescription), shown while the
    // registry is empty (RefreshSoundPackages and RefreshIconPackages,
    // PadPage.xaml.cs 3088-3093 and 3151-3156), and the registry's ListBox
    // (SoundPackagesList, 13421, and IconPackagesList, 17416), 170 tall at
    // the most, its rows EmberSelectListItem (App.xaml
    // 1154-1177): the glyph 8 before the package's name in SemiBold and its
    // stored path 10 after in the tertiary color at 12. The list is the
    // root's o.member, which the box makes again on each change of the
    // registry (model/PageRoot.Packages.cs).
    //
    // A press on a row picks it and gives it the focus, and Up and Down move
    // the pick (ListBox.cs, single selection). Home, End, Page Up, Page Down
    // and the text search are the shared list's (controls/controls.js,
    // listKeys). PackageRef has no words of its own, so the search reads the
    // name of its type, o.type, on every row. The list is one
    // stop for Tab, at the picked row or the first. A row picked keeps its
    // pick when the list comes again with it, as a Selector keeps an item
    // the new items hold. Remove sends the picked package's name, and
    // nothing while none is picked (PadPage.xaml.cs 3135-3139 and
    // 3199-3203).
    //
    // Add Package... and Create Package... open the computer's own file
    // picker for several files, which offers the card's kind of file first,
    // as the dialog's filter does, and post each file to /transfer/ marked
    // for an open dialog, then send the call with the tokens in the order
    // the files were picked. The box keeps an added package beside its
    // program, and hands the page the package Create made, which the shell
    // saves (shell.js, saveTransfer). WPF's file dialog holds the window
    // until it closes, so a press waits for the files of the one before it
    // to reach the box.
    //
    // o: { member, add, create, remove (the root's calls), addAccept,
    // createAccept, words: { add, addTip, create, createTip, remove,
    // removeTip, empty, label (the list's name for a screen reader, or
    // none) }, symbol and size (the rows' glyph's stand-in), type (the name
    // of the rows' class) }.
    function packageBody(src, o) {
        var body = h("div", "pkg-body");
        var root = function () { var m = src.model(); return m ? m.root() : null; };
        var state = { uploading: false, picked: null, rows: [] };
        var buttons = el("div", "pkg-buttons", null, body);
        function post(files, call) {
            if (state.uploading || !files.length) return;
            state.uploading = true;
            global.BoxShell.postFiles(files, { title: call === o.add ? o.words.add : o.words.create, buttons: [add, create] }).then(function (tokens) {
                var r = root();
                if (tokens.length && r && src.has(r, call)) src.invoke(r, call, { tokens: tokens });
            }).then(function () { state.uploading = false; }, function () { state.uploading = false; });
        }
        function picker(accept, call) {
            if (state.uploading) return;
            var r = root();
            if (!r || !src.has(r, call)) return;
            var input = h("input");
            input.type = "file";
            input.multiple = true;
            input.accept = accept;
            input.addEventListener("change", function () {
                if (src.closed) return;
                post(Array.prototype.slice.call(input.files || []), call);
            });
            input.click();
        }
        function button(words, tip, run) {
            var b = el("button", "ui-button", words, buttons);
            b.type = "button";
            b.title = tip;
            b.addEventListener("click", run);
            return b;
        }
        var add = button(o.words.add, o.words.addTip, function () { picker(o.addAccept, o.add); });
        var create = button(o.words.create, o.words.createTip, function () { picker(o.createAccept, o.create); });
        var remove = button(o.words.remove, o.words.removeTip, function () {
            var r = root();
            if (state.picked !== null && r && src.has(r, o.remove)) src.invoke(r, o.remove, { name: state.picked });
        });
        var empty = el("div", "card-description pkg-empty", o.words.empty, body);
        var listBox = el("div", "pkg-list", null, body);
        listBox.setAttribute("role", "listbox");
        if (o.words.label) listBox.setAttribute("aria-label", o.words.label);
        function words(v) { return v == null ? "" : String(v); }
        function stop() {
            var at = -1;
            state.rows.forEach(function (row, i) { if (row.name === state.picked) at = i; });
            var stopAt = UI.listStop(state.rows.map(function (row) { return row.node; }), at);
            state.rows.forEach(function (row, i) {
                var on = row.name === state.picked;
                row.node.classList.toggle("selected", on);
                row.node.setAttribute("aria-selected", on ? "true" : "false");
                row.node.tabIndex = i === stopAt ? 0 : -1;
            });
        }
        function pick(i, focus) {
            var row = state.rows[i];
            if (!row) return;
            state.picked = row.name;
            stop();
            if (focus) {
                row.node.focus({ preventScroll: true });
                row.node.scrollIntoView({ block: "nearest", inline: "nearest" });
                stop();
            }
        }
        function fill() {
            var r = root();
            var items = list(r && r[o.member]).filter(function (p) { return p && typeof p === "object"; });
            listBox.textContent = "";
            state.rows = items.map(function (p) {
                var node = el("div", "pkg-row", null, listBox);
                node.setAttribute("role", "option");
                var line = el("div", "pkg-line", null, node);
                var glyph = el("i", "pkg-glyph", null, line);
                glyph.setAttribute("data-ui", "SymbolIcon");
                glyph.setAttribute("data-symbol", o.symbol);
                glyph.setAttribute("data-size", String(o.size));
                el("span", "pkg-name", words(p.Name), line);
                el("span", "pkg-path", words(p.Path), line);
                keyboardRing(src, node);
                return { node: node, name: words(p.Name) };
            });
            if (!state.rows.some(function (row) { return row.name === state.picked; })) state.picked = null;
            stop();
            show(empty, items.length === 0);
            if (listBox.isConnected && UI && UI.upgrade) UI.upgrade(listBox);
            var on = r && src.has(r, o.add);
            add.disabled = !on;
            create.disabled = !(r && src.has(r, o.create));
            remove.disabled = !(r && src.has(r, o.remove));
        }
        listBox.addEventListener("mousedown", function (e) {
            if (e.button !== 0) return;
            var at = -1;
            state.rows.forEach(function (row, i) { if (row.node.contains(e.target)) at = i; });
            if (at < 0) return;
            e.preventDefault();
            pick(at, true);
        });
        UI.listKeys(listBox, {
            rows: function () { return state.rows.map(function (row) { return row.node; }); },
            words: function () { return o.type; },
            go: function (i, e) {
                if (e.ctrlKey) state.rows[i].node.focus();
                else pick(i, true);
            }
        });
        listBox.addEventListener("keydown", function (e) {
            var at = -1;
            state.rows.forEach(function (row, i) { if (row.node === document.activeElement) at = i; });
            if (at < 0 || !state.rows.length) return;
            var to = e.key === "ArrowDown" ? Math.min(state.rows.length - 1, at + 1)
                : e.key === "ArrowUp" ? Math.max(0, at - 1) : -1;
            if (to < 0) return;
            e.preventDefault();
            pick(to, true);
        });
        fill();
        var r0 = root();
        if (r0) src.watch(r0, o.member, fill);
        return body;
    }

    // UiContextMenu
    // Where a menu opens: a More opens its ContextMenu under itself
    // (MoreMenu_Click, PadPage.xaml.cs 2226-2233), with Placement Bottom.
    // A right click opens an element's ContextMenu at the pointer
    // (MousePoint), and Shift+F10 or the Menu key opens it centered on the
    // element (Center, PopupControlService.cs 1006-1015). WPF-UI's menu
    // carries 30 around it for its shadow (EffectThicknessDecorator,
    // wpfui ContextMenu.xaml 29), which WPF leaves out when it lines the
    // menu up and keeps on the screen when it moves the menu (placePopup).
    // Here the page's viewport is the screen.
    //
    // As WPF's menu does: the focus goes to the menu itself with no item
    // current (ContextMenu.cs 510-530 and 592-622).
    // Down then goes to the first item and Up to the last
    // (ContextMenu.cs 407-440), and Tab and the arrows go round its
    // enabled items (ContextMenu.xaml 41-43). Enter runs the current item
    // (MenuItem.cs 1915-1921). Space, Home and End do nothing. The pointer
    // over an enabled item makes it current, and leaving it lets it go.
    // Escape closes the menu (MenuBase.cs 438-455). A press of the left or
    // right button outside it closes it and goes no further, since the
    // menu holds the mouse (MenuBase.cs 151-180), and so does a release out
    // there of a press on the menu (holdMouse). The wheel scrolls nothing
    // under it while it is open. Closed, the focus goes back to where it
    // was.

    var SEPARATOR = {};
    var openMenu = null;   // { close } of the menu that is open
    var swallow = null;    // what ends the rest of the press that closed one

    function endSwallow() {
        if (!swallow) return;
        var done = swallow;
        swallow = null;
        done();
    }

    // The rest of a press that ends at a menu or a held popup, taken as
    // BoxUI.restOfPress takes it. The release and click of a left press
    // that closed one reach nothing, since the press went to the menu or
    // popup (MenuBase.cs 151-180, Popup.cs 1102-1132) and a button clicks
    // only on a release while its own press holds it (ButtonBase.cs 413-471
    // and 477-497). The right release that picks an item raises no context
    // menu, as the item handles it (MenuItem.cs 1489-1532). A right press or
    // release that closes one is not eaten (holdMouse). A press of another
    // button outside goes to the menu or popup, which keeps the mouse, so
    // its release and middle click reach nothing either. The eating also
    // ends when the page part that opened it goes (dropMenuPress). press is
    // the event that began it, and endSoon is for a mouse's release already
    // under way.
    function swallowRest(press, endSoon) {
        endSwallow();
        var b = press.button;
        swallow = UI.restOfPress(b === 0 ? "click" : b === 2 ? "contextmenu" : "auxclick", endSoon, press);
    }

    // Places a popup as WPF's Popup does (UpdatePosition, Popup.cs
    // 1999-2217). Each of the placement's corner pairs puts a corner of the
    // popup's content on a corner of the target (GetPointCombination,
    // 2495-2589, with Windows' menus dropping right,
    // SystemParameters.MenuDropAlignment false). The first pair that keeps
    // the content whole on the screen wins, or else the one that shows the
    // most of it (2046-2113). The popup then moves inside the screen at
    // each edge it passes (2123-2206). The content is the popup inside its
    // margin: WPF lines up the content's own box (GetChildInterestPoints,
    // 2372-2412) and moves the whole popup, margin and all. mode "bottom"
    // puts the content under the target, then over it (Bottom). "point"
    // puts its top left at at.x, at.y, then its top right, bottom left and
    // bottom right (MousePoint). "center" puts its center on the target's
    // center (Center). Under a right-to-left line WPF takes a target's
    // corners through the target's mirrored transform and swaps the
    // content's where the two lines run differently (2345-2358 and
    // 2389-2396), so under a target that is an element the target's line
    // decides, and the content's top right goes on the target's bottom
    // right. At a point, or under the pointer's box, which is no element,
    // the corners are the screen's (2300-2327) and the content's own line
    // decides: its top right goes on the point or the box's bottom left.
    function placePopup(popup, target, mode, at, margin) {
        var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        var box = popup.getBoundingClientRect(), W = box.width, H = box.height;
        var w = Math.max(0, W - 2 * margin), h = Math.max(0, H - 2 * margin);
        var r = target.getBoundingClientRect(), tries;
        var element = !!target && target.nodeType === 1;
        var rtl = getComputedStyle(mode !== "point" && element ? target : popup).direction === "rtl";
        if (mode === "point") tries = rtl ? [[at.x - w, at.y], [at.x, at.y], [at.x - w, at.y - h], [at.x, at.y - h]]
            : [[at.x, at.y], [at.x - w, at.y], [at.x, at.y - h], [at.x - w, at.y - h]];
        else if (mode === "center") tries = [[r.left + (r.width - w) / 2, r.top + (r.height - h) / 2]];
        else {
            var x0 = !rtl ? r.left : element ? r.right - w : r.left - w;
            tries = [[x0, r.bottom], [x0, r.top - h]];
        }
        // 0.01 is Popup's tolerance on its arithmetic (Popup.cs 2899).
        var best = tries[0], shownBest = -1;
        for (var i = 0; i < tries.length; i++) {
            var x = tries[i][0], y = tries[i][1];
            var shown = Math.max(0, Math.min(x + w, vw) - Math.max(x, 0)) * Math.max(0, Math.min(y + h, vh) - Math.max(y, 0));
            if (shown - shownBest > 0.01) {
                best = tries[i];
                shownBest = shown;
                if (Math.abs(shown - w * h) < 0.01) break;
            }
        }
        var left = best[0] - margin, top = best[1] - margin;
        if (left + W > vw) left = vw - W;
        else if (left < 0) left = 0;
        if (top + H > vh) top = vh - H;
        else if (top < 0) top = 0;
        popup.style.left = left + "px";
        popup.style.top = top + "px";
    }

    // While a menu, or a popup that does not stay open, is up, it holds the
    // mouse (MenuBase.cs 806-823, Popup.cs 1134-1177). A press of the left
    // or right button outside holder closes it with close() and goes no
    // further (MenuBase.cs 151-180, Popup.cs 1064-1100 and 1102-1132). A
    // press of another button outside closes nothing and goes no further
    // either, and the wheel scrolls nothing outside holder.
    //
    // A left or right release outside closes it as well, after a press on
    // it (MenuBase.cs 53-54 and 155-178, Popup.cs 1085-1100), unless a part
    // of it took the mouse with that press, as a button, a check box, a text
    // box or a scroll bar's part does with the left one (HOLDS). A release
    // whose press came before it opened closes nothing, as a menu passes
    // over the release of the press that opened it (ContextMenu.cs
    // 518-527).
    //
    // The left release that closes it, and the click that comes of it, reach
    // nothing else. A right press or release that closes it lets the mouse
    // go first (MenuBase.cs 862-865, Popup.cs 1668-1695), so the release goes
    // on, and it raises the context menu of what is under the pointer
    // (PopupControlService.cs 190-210).
    //
    // It also closes as the page's window loses the focus, as both close
    // when the app is deactivated (Popup.cs 1753-1759 and 1790-1801,
    // ContextMenu.cs 505-508). While a dialog the box raises stands over
    // holder, holder is turned off (pages/profiles.js, openViews), and the
    // presses and the wheel are the dialog's. Returns what lets the mouse
    // go.
    //
    // HOLDS are the parts that take the mouse on a left press (ButtonBase.cs
    // 413-471, TextEditorMouse.cs 105-160, Thumb.cs 212-250, ListBox.cs
    // 689-699). A disabled one takes nothing, and no part takes a right
    // press.
    var HOLDS = "button, input, textarea, select, label, .ui-combo, .ui-scrollbar-line, .ui-scrollbar-track, .ui-scrollbar-thumb";
    function holdMouse(holder, close) {
        var ms = new Source(), pressed = null;
        function takes(e) {
            var part = e.button === 0 && e.target.closest ? e.target.closest(HOLDS) : null;
            if (!part || !holder.contains(part)) return false;
            return !(part.control || part).disabled;
        }
        ms.listen(global, "blur", function () { close(); });
        ms.listen(global, "pointerdown", function (e) {
            pressed = null;
            if (holder.closest("[inert]")) return;
            if (holder.contains(e.target)) {
                if ((e.button === 0 || e.button === 2) && !takes(e)) pressed = e.pointerId;
                return;
            }
            e.stopPropagation();
            e.preventDefault();
            if (e.button === 0 || e.button === 2) close();
            if (e.button !== 2) swallowRest(e);
        }, true);
        // A finger's events go to what it first touched, so what the release
        // is over is asked of the page.
        ms.listen(global, "pointerup", function (e) {
            var mine = pressed === e.pointerId;
            pressed = null;
            if (!mine || holder.closest("[inert]") || (e.button !== 0 && e.button !== 2)) return;
            var under = document.elementFromPoint(e.clientX, e.clientY);
            if (under && holder.contains(under)) return;
            if (e.button === 0) {
                e.stopPropagation();
                e.preventDefault();
                swallowRest(e, e.pointerType === "mouse");
            }
            close();
        }, true);
        ms.listen(global, "pointercancel", function () { pressed = null; }, true);
        ms.listen(global, "wheel", function (e) {
            if (!holder.contains(e.target) && !holder.closest("[inert]")) e.preventDefault();
        }, { capture: true, passive: false });
        return function () { ms.close(); };
    }

    // at, when given, opens the menu for a right click at the pointer,
    // { x, y }, or for the keyboard centered on button, "center". Without
    // it the menu opens under button, which then says it is expanded.
    function contextMenu(button, items, at) {
        if (openMenu) openMenu.close();
        var ms = new Source(), before = document.activeElement;
        var popup = h("div", "kit-menu-popup");
        var menu = el("div", "kit-menu", null, popup);
        menu.setAttribute("role", "menu");
        menu.tabIndex = -1;
        var entries = [], current = null;
        items.forEach(function (it) {
            if (it === SEPARATOR) {
                el("div", "kit-menu-separator", null, menu).setAttribute("role", "separator");
                return;
            }
            if (it.hidden) return;
            var node = el("div", "kit-menu-item" + (it.danger ? " danger" : ""), null, menu);
            node.setAttribute("role", "menuitem");
            node.tabIndex = -1;
            el("span", null, it.words, node);
            if (it.tip) node.title = it.tip;
            if (!it.enabled) node.setAttribute("aria-disabled", "true");
            entries.push({ node: node, it: it });
        });
        document.body.appendChild(popup);
        placePopup(popup, button, !at ? "bottom" : at === "center" ? "center" : "point", at, 30);
        if (animationsOn()) menu.classList.add("opening");

        function enabled() { return entries.filter(function (e) { return e.it.enabled; }); }

        function setCurrent(e) {
            if (current) current.node.classList.remove("current");
            current = e;
            if (e) {
                e.node.classList.add("current");
                e.node.focus({ preventScroll: true });
            } else {
                menu.focus({ preventScroll: true });
            }
        }

        function step(by) {
            var list = enabled();
            if (!list.length) return;
            var i = current ? list.indexOf(current) : -1;
            if (i < 0) setCurrent(by > 0 ? list[0] : list[list.length - 1]);
            else setCurrent(list[(i + by + list.length) % list.length]);
        }

        function run(e) {
            close();
            e.it.run();
        }

        function close() {
            if (openMenu !== api) return;
            openMenu = null;
            var had = popup.contains(document.activeElement);
            ms.close();
            letGo();
            popup.remove();
            if (!at) button.setAttribute("aria-expanded", "false");
            if (had && before && before.isConnected && typeof before.focus === "function") before.focus({ preventScroll: true });
            if (had) S.keyboardBack();
        }

        ms.listen(menu, "keydown", function (e) {
            switch (e.key) {
                case "ArrowDown": step(1); break;
                case "ArrowUp": step(-1); break;
                case "Tab": step(e.shiftKey ? -1 : 1); break;
                case "Enter": if (current) run(current); break;
                case "Escape": close(); break;
                case " ": case "Home": case "End": case "ArrowLeft": case "ArrowRight": case "PageUp": case "PageDown": break;
                default: return;
            }
            e.preventDefault();
            e.stopPropagation();
        });
        // A right press inside the menu, released on an enabled item, runs
        // it, and the rest of the press then reaches nothing. WPF clicks an
        // item on the right button's release only inside a ContextMenu
        // (MenuItem.cs 1455-1463 and 1496-1513, InsideContextMenu
        // 2225-2240, which ContextMenu.cs 473 sets). Each menu drawn here
        // stands for a PadForge ContextMenu whose items open no submenu, so
        // every item takes the right button. WPF opens a context menu on
        // the right button's release (PopupControlService.cs 190-210), so
        // the release of the press that opened this menu runs nothing,
        // where a browser can raise contextmenu on the press. A context
        // menu asked for inside the menu, by the right button, Shift+F10 or
        // the Menu key, opens none: its items have none of their own
        // (PopupControlService.cs 213-247). A press anywhere on the menu,
        // by any button, moves no focus: an item takes the keyboard as the
        // pointer enters it (setCurrent), and a Separator, disabled from
        // the start (Separator.cs 23), takes none.
        var rightDown = false;
        entries.forEach(function (e) {
            ms.listen(e.node, "mouseenter", function () { if (e.it.enabled) setCurrent(e); });
            ms.listen(e.node, "mouseleave", function () { if (current === e) setCurrent(null); });
            ms.listen(e.node, "click", function () { if (e.it.enabled) run(e); });
            ms.listen(e.node, "mouseup", function (ev) {
                if (ev.button !== 2 || !rightDown) return;
                rightDown = false;
                if (!e.it.enabled) return;
                swallowRest(ev, true);
                run(e);
            });
        });
        ms.listen(menu, "mousedown", function (ev) {
            ev.preventDefault();
            if (ev.button === 2) rightDown = true;
        });
        ms.listen(popup, "contextmenu", function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
        });
        // Its place was for the window's old size, as a list's was.
        ms.listen(global, "resize", close);
        var letGo = holdMouse(menu, close);

        var api = { close: close };
        openMenu = api;
        if (!at) button.setAttribute("aria-expanded", "true");
        menu.focus({ preventScroll: true });
        return api;
    }

    // Where a context menu opens, for contextMenu: at the pointer when a
    // press raised it, and centered on its button when the keyboard did, by
    // Shift+F10 or the Menu key, as WPF tells the two apart
    // (PopupControlService.cs 1006-1015). Here it is whether the page's last
    // press or key was a press. The window hears each first, so a press that
    // went to a menu or a popup it closed counts (holdMouse). The event does
    // not tell them apart: Edge names the keyboard's a mouse's too.
    var pointing = false;
    global.addEventListener("pointerdown", function () { pointing = true; }, true);
    global.addEventListener("keydown", function () { pointing = false; }, true);
    function menuPlace(e) { return pointing ? { x: e.clientX, y: e.clientY } : "center"; }

    // The reset buttons are the shared ones (controls/controls.js), which
    // draw the glyph and name the button for a screen reader once
    // BoxUI.upgrade reaches them.

    // ResetButton (PadPage.xaml 277-290): its tooltip the markup's, or
    // Common_Reset (280).
    function resetButton(src, obj, command, tip, arg) {
        var b = h("button", "ui-button quiet-reset");
        b.type = "button";
        b.setAttribute("data-ui", "ResetButton");
        if (tip) b.title = tip;
        return commandButton(src, b, obj, command, arg);
    }

    // SettingResetButton (App.xaml 753-764, Controls/SettingResetButton.cs):
    // its tooltip Reset and the setting's label.
    function settingReset(src, obj, command, label, arg) {
        var b = h("button", "ui-button quiet-reset");
        b.type = "button";
        b.setAttribute("data-ui", "SettingResetButton");
        b.setAttribute("data-setting-label", label || "");
        return commandButton(src, b, obj, command, arg);
    }

    // ResetAllButton (App.xaml 765-796): Reset All in words, docked at the
    // end of a card's head (QuietResetButton, 741), running command with
    // arg, as the Settings page's cards run ResetCardCommand with the
    // card's name. setTip changes its tooltip and the name a screen reader
    // reads from it.
    function resetAllButton(src, obj, command, tip, arg) {
        var b = h("button", "ui-button quiet-reset reset-all", SW.Pad_ResetAll);
        b.type = "button";
        b.setAttribute("data-ui", "ResetAllButton");
        b.setTip = function (t) {
            if (t) b.title = t;
            else b.removeAttribute("title");
            if (b.boxReset) b.boxReset.sync();
        };
        b.setTip(tip);
        return commandButton(src, b, obj, command, arg);
    }

    // The keyboard's focus visual, on WPF-UI's TextBox (pad-kit.css,
    // .text-box.kb) and on the switch (.switch-check-box.kb). WPF draws an
    // element's focus visual when it takes the keyboard focus while a key
    // was the input used last, and when Alt goes down (AltGr, the right
    // Alt, too), a key a text box and a check box leave to the window, and
    // takes it off when the focus leaves (FrameworkElement.cs 5344-5366,
    // KeyboardNavigation.cs 832-847, 1183-1184 and 1219-1226). The arrows
    // draw nothing: a text box's caret handles them (TextEditorSelection.cs
    // 44-45, 48-49 and 1967-1983), and the section's ScrollViewer handles a
    // switch's, moving the focus or scrolling (ScrollViewer.cs 914-1009 and
    // 1050-1075). With Windows' keyboard cues setting on, WPF draws it on
    // every focus (KeyboardNavigation.cs 825 and 844). A page cannot read
    // that setting, and the visual draws as WPF draws it with the setting
    // off. ring is the element marked, the input unless given.
    function keyboardRing(src, input, ring) {
        ring = ring || input;
        src.keyboardLast();
        input.addEventListener("focus", function () { ring.classList.toggle("kb", src.keyboardLast()); });
        input.addEventListener("keydown", function (e) {
            if (e.key === "Alt" || e.key === "AltGraph") ring.classList.add("kb");
        });
        input.addEventListener("blur", function () { ring.classList.remove("kb"); });
        return input;
    }

    // ChooseCaretIndex (TextBox.cs 1682-1779), as WPF's TextBox runs it:
    // the caret's place in a text that replaces the one it stood in.
    function chooseCaretIndex(oldIndex, oldText, newText) {
        var index = newText.indexOf(oldText);
        if (oldText.length > 0 && index >= 0) return index + oldIndex;
        if (oldIndex === 0) return 0;
        if (oldIndex === oldText.length) return newText.length;
        var prefix, suffix;
        for (prefix = 0; prefix < oldText.length && prefix < newText.length; ++prefix) {
            if (oldText.charAt(prefix) !== newText.charAt(prefix)) break;
        }
        for (suffix = 0; suffix < oldText.length && suffix < newText.length; ++suffix) {
            if (oldText.charAt(oldText.length - 1 - suffix) !== newText.charAt(newText.length - 1 - suffix)) break;
        }
        if (2 * (prefix + suffix) >= Math.min(oldText.length, newText.length)) {
            if (oldIndex <= prefix) return oldIndex;
            if (oldIndex >= oldText.length - suffix) return newText.length - (oldText.length - oldIndex);
        }
        var anchor = oldText.charAt(oldIndex - 1);
        var anchorIndex = newText.indexOf(anchor);
        var bestIndex = -1, bestLength = 1;
        while (anchorIndex >= 0) {
            var matchLength = 1;
            for (index = anchorIndex - 1; index >= 0 && oldIndex - (anchorIndex - index) >= 0; --index) {
                if (newText.charAt(index) !== oldText.charAt(oldIndex - (anchorIndex - index))) break;
                ++matchLength;
            }
            for (index = anchorIndex + 1; index < newText.length && oldIndex + (index - anchorIndex) < oldText.length; ++index) {
                if (newText.charAt(index) !== oldText.charAt(oldIndex + (index - anchorIndex))) break;
                ++matchLength;
            }
            if (matchLength > bestLength) {
                bestIndex = anchorIndex + 1;
                bestLength = matchLength;
            }
            anchorIndex = newText.indexOf(anchor, anchorIndex + 1);
        }
        return bestIndex < 0 ? newText.length : bestIndex;
    }

    // The selection of a WPF TextBox, which taking and losing the focus
    // leave as it is (TextEditor.cs 1656-1735), so the box shows again the
    // selection it had. A browser selects the whole text when Tab brings
    // the focus to a text input, after the focus event, so the box puts
    // back the selection it had a moment later, as the formula editor does
    // (pad-formula.js 404-413). A click puts the caret where it lands, in
    // both. A text set from the box collapses the selection to a caret
    // (TextBox.cs 1576 and 1648-1659): at the start, or, in the box's
    // answer to a value written from here, where ChooseCaretIndex puts it,
    // since WPF reads the source back after it writes
    // (BindingExpressionBase.cs 1300-1326, TextBox.cs 1630-1639). The same
    // text again changes nothing. Returns put(text, answer), which shows a
    // text.
    function textSelection(src, input) {
        var kept = [0, 0, "none"];
        src.keyboardLast();
        input.addEventListener("focus", function () {
            if (!src.keyboardLast()) return;
            var k = kept;
            src.later(0, function () {
                if (document.activeElement === input) input.setSelectionRange(k[0], k[1], k[2]);
            });
        });
        input.addEventListener("blur", function () {
            kept = [input.selectionStart || 0, input.selectionEnd || 0, input.selectionDirection || "none"];
        });
        return function put(text, answer) {
            if (text === input.value) return;
            var focused = document.activeElement === input;
            var caret = answer ? chooseCaretIndex(focused ? input.selectionStart || 0 : kept[0], input.value, text) : 0;
            input.value = text;
            kept = [caret, caret, "none"];
            if (focused) input.setSelectionRange(caret, caret);
        };
    }

    // A comma typed into a decimal number's box is its point (DecimalComma,
    // DecimalComma.cs). The boxes read numbers the en-US way in every
    // language, where a comma groups thousands, so "0,5" was read as 5, and
    // the number keys of a phone set to German have no point at all. Pasted
    // or dropped text gets the point too when it has one comma and no point,
    // unless the comma groups thousands, as in "1,000". Boxes for text and
    // whole numbers keep their commas.
    var THOUSANDS = /^\s*[+-]?[1-9][0-9]{0,2},[0-9]{3}\s*$/;
    function withPoint(text) {
        return text.split(",").length !== 2 || text.indexOf(".") >= 0 || THOUSANDS.test(text) ? text : text.replace(",", ".");
    }
    // The point goes in the way the comma did, so the selection and undo
    // work as for any other character. What an input method composed cannot
    // be stopped on its way in, so its comma is replaced where it stands.
    function commaIsPoint(input) {
        input.addEventListener("beforeinput", function (e) {
            if (typeof e.data !== "string" || !e.cancelable) return;
            var read = withPoint(e.data);
            if (read === e.data) return;
            e.preventDefault();
            document.execCommand("insertText", false, read);
        });
        input.addEventListener("compositionend", function (e) {
            var typed = e.data || "", read = withPoint(typed), end = input.selectionStart, start = end - typed.length;
            if (read !== typed && input.value.slice(start, end) === typed) input.setRangeText(read, start, end, "end");
        });
        return input;
    }

    // DzValueEdit (PadPage.xaml 5029, FieldValueEdit 468-508)
    // A value typed in place: it writes when it loses focus, and only text
    // the person changed (UpdateSourceTrigger=LostFocus), read as WPF's
    // default converter reads it (parseBound). Text that is not a number
    // stays, ringed red, and goes nowhere. A new value from the box
    // replaces the text. o: { int, lo, hi, format(v), convertBack(text),
    // box, cls, label, tip }: lo and hi the range of an integer type
    // narrower than an int, as a byte's 0 to 255, past which the type's
    // Parse fails as it does for text, a least of 0 marking the type
    // unsigned, and box the look, FieldValueEdit's unless set (text-box is
    // WPF-UI's TextBox, which DzValueEditTight is based on, PadPage.xaml
    // 315, and which takes the keyboard's ring). For a box bound through a
    // converter, format is its Convert and convertBack its ConvertBack: the
    // value the text goes to the box as, or undefined where the converter
    // gives Binding.DoNothing, which writes nothing and raises no error, so
    // the text stays and is not ringed (wpf BindingExpression.cs
    // 2129-2131).
    function valueEdit(src, obj, prop, o) {
        o = o || {};
        var input = h("input", (o.box || "field-value-edit") + (o.cls ? " " + o.cls : ""));
        if (o.box === "text-box") keyboardRing(src, input);
        var put = textSelection(src, input);
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("inputmode", o.int ? "numeric" : "decimal");
        // The one box with a convertBack holds a byte (pad-rumble.js).
        if (!o.int && !o.convertBack) commaIsPoint(input);
        if (o.tip) input.title = o.tip;
        if (o.label) input.setAttribute("aria-label", o.label);
        // answer: a value written from here waits for the box's answer.
        var dirty = false, answer = false;
        function text(v) {
            if (o.format) return typeof v === "number" ? o.format(v) : "";
            return o.int ? (v == null ? "" : String(v)) : numText(v);
        }
        function shown(v) {
            put(text(v), answer);
            answer = false;
            dirty = false;
            input.classList.remove("invalid");
            input.removeAttribute("aria-invalid");
        }
        shown(obj[prop]);
        input.addEventListener("input", function () { dirty = true; });
        function commit() {
            if (!dirty) return;
            if (o.convertBack) {
                var back = o.convertBack(input.value);
                if (back === undefined) return;
                dirty = false;
                answer = true;
                src.set(obj, prop, back);
                src.settle(obj, prop, function (now) { if (!dirty) shown(now); });
                return;
            }
            var v = parseBound(input.value, o.int, o.lo != null && o.lo >= 0);
            if (v !== undefined && ((o.lo != null && v < o.lo) || (o.hi != null && v > o.hi))) v = undefined;
            if (v === undefined) {
                input.classList.add("invalid");
                input.setAttribute("aria-invalid", "true");
                return;
            }
            input.classList.remove("invalid");
            input.removeAttribute("aria-invalid");
            dirty = false;
            answer = true;
            src.set(obj, prop, v);
            src.settle(obj, prop, function (now) { if (!dirty) shown(now); });
        }
        input.addEventListener("blur", commit);
        src.watch(obj, prop, shown);
        input.setEnabled = function (on) { input.disabled = !on; };
        // Writes the typed text now, as the focus leaving does: a window's
        // default button that Enter presses writes the focused box first
        // (ShiftActivatorDialog.xaml.cs 899-900, BindingExpression
        // UpdateSource).
        input.commit = commit;
        return input;
    }

    // Slider
    // The shared Slider (input.ui-slider, controls/controls.js), PadForge's
    // EmberSlider (App.xaml 1277-1367). Where the slider snaps to its ticks
    // (IsSnapToTickEnabled) its step is the tick, so every value it takes
    // lands on one, counted from its least. A value the person moves it to
    // goes to the box once a frame while it moves. The box's own value
    // shows again once no drag holds the thumb, and a moment after the
    // last value went (settle). o: { min, max, tick, snap, small, large,
    // label, tip, cls, int, convert, convertBack }. small and large are its
    // SmallChange and LargeChange where the markup sets them, the steps of
    // its keys (controls.js, the Slider's keys). With int the member is a
    // whole number, and the slider's value reaches it as WPF's binding
    // converts a double to one: the nearest, a half going to the even
    // neighbor (wpf
    // DefaultValueConverter.cs 458-464, dotnet/runtime Convert.cs 263-264
    // and 1054-1077). convert and convertBack are the binding's converter
    // where it has one: the member stands on the track where convert puts
    // it, and a place on the track goes to the box as convertBack makes it.
    // WPF reads the member again after each write and shows it through the
    // converter (wpf BindingExpressionBase.cs 1298-1330), as the box's
    // answer to the last write and settle do here (older).
    function uiSlider(src, obj, prop, o) {
        var input = h("input", "ui-slider" + (o.cls ? " " + o.cls : ""));
        input.type = "range";
        input.min = String(o.min);
        input.max = String(o.max);
        input.step = o.snap ? String(o.tick == null ? 1 : o.tick) : "any";
        if (o.small != null) input.setAttribute("data-small-change", String(o.small));
        if (o.large != null) input.setAttribute("data-large-change", String(o.large));
        if (o.label) input.setAttribute("aria-label", o.label);
        if (o.tip) input.title = o.tip;
        var lastSent = null, holding = false, waits = false, out = [];
        function shown(v) {
            if (holding || typeof v !== "number") return;
            input.value = String(o.convert ? o.convert(v) : v);
            lastSent = v;
        }
        function send() {
            waits = false;
            var v = parseFloat(input.value);
            if (o.convertBack && isFinite(v)) v = o.convertBack(v);
            else if (o.int && isFinite(v)) v = roundEven(v);
            if (!isFinite(v) || v === lastSent) return;
            lastSent = v;
            out.push(v);
            src.set(obj, prop, v);
        }
        input.addEventListener("pointerdown", function (e) { if (e.button === 0) holding = true; });
        input.addEventListener("input", function () { waits = true; src.frame(send); });
        // change comes when a drag ends and with each key.
        input.addEventListener("change", function () {
            holding = false;
            send();
            src.settle(obj, prop, shown, out);
        });
        // A press that moves the value nowhere raises no change. Chromium's
        // thumb takes the pointer and tells of its end with
        // lostpointercapture, Firefox and Safari tell of the release alone.
        // A drag back to where it began raises no change either, so a value
        // that still waits for its frame goes out here. An older answer from
        // the box could take its place before that.
        ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (t) {
            input.addEventListener(t, function () {
                if (!holding) return;
                holding = false;
                if (waits) send();
                src.settle(obj, prop, shown, out);
            });
        });
        shown(obj[prop]);
        src.watch(obj, prop, function (v) { if (!older(out, v)) shown(v); });
        input.setEnabled = function (on) { input.disabled = !on; };
        return input;
    }

    // RangeSlider (Controls/RangeSlider.cs, Themes/Generic.xaml 5-108)
    // Two thumbs on one track, each a Tab stop the keys move. opts: { min,
    // max, label, toWord, onLower(v), onUpper(v), done(), reflect(v) }:
    // toWord the words after the label in the upper thumb's name
    // (Common_To), and reflect, for ends bound through a converter, the
    // value the binding shows again as soon as it writes one, its
    // converter's Convert of its ConvertBack: WPF shows the member again
    // after every write (wpf BindingExpressionBase.cs 1298-1330), so a
    // dragged end lands there at once.

    var SmallStep = 1, LargeStep = 10;

    function rangeSlider(opts) {
        var min = opts.min || 0, max = opts.max == null ? 100 : opts.max;
        var lower = min, upper = max, active = null;
        var root = h("div", "range-slider");
        el("div", "range-slider-track", null, root);
        var fill = el("div", "range-slider-fill", null, root);
        var thumbs = [false, true].map(function (isUpper) {
            var t = el("div", "range-thumb", null, root);
            el("span", "range-thumb-dot", null, t);
            t.tabIndex = 0;
            t.setAttribute("role", "slider");
            t.setAttribute("aria-label", opts.label ? (isUpper ? opts.label + ", " + opts.toWord : opts.label) : "");
            t.isUpper = isUpper;
            return t;
        });

        function usable() { return root.clientWidth - 20; }

        function render() {
            var w = usable(), range = max - min;
            if (w <= 0 || range <= 0) return;
            var lo = (lower - min) / range * w, hi = (upper - min) / range * w;
            thumbs[0].style.left = lo + "px";
            thumbs[1].style.left = hi + "px";
            fill.style.left = (lo + 10) + "px";
            fill.style.width = Math.max(0, hi - lo) + "px";
            thumbs.forEach(function (t) {
                var b = bounds(t.isUpper);
                t.setAttribute("aria-valuenow", t.isUpper ? upper : lower);
                t.setAttribute("aria-valuemin", b[0]);
                t.setAttribute("aria-valuemax", b[1]);
            });
        }

        function bounds(isUpper) { return isUpper ? [lower, max] : [min, upper]; }

        // SetEnd (RangeSlider.cs 168-174).
        function setEnd(isUpper, v) {
            var b = bounds(isUpper);
            v = round(clamp(v, b[0], b[1]), 1);
            if (isUpper ? v === upper : v === lower) return;
            if (isUpper) upper = v;
            else lower = v;
            (isUpper ? opts.onUpper : opts.onLower)(v);
            if (opts.reflect) {
                // The coercion runs again on the value shown
                // (RangeSlider.cs 109-110).
                var back = opts.reflect(v);
                if (isUpper) upper = round(clamp(back, lower, max), 1);
                else lower = round(clamp(back, min, upper), 1);
            }
            render();
        }

        // Nudged (RangeSlider.cs 181-191): the slider reads left to right
        // in every language, so Left and Down always lower it.
        function nudged(v, key, least, most) {
            switch (key) {
                case "ArrowLeft": case "ArrowDown": return Math.max(least, v - SmallStep);
                case "ArrowRight": case "ArrowUp": return Math.min(most, v + SmallStep);
                case "PageDown": return Math.max(least, v - LargeStep);
                case "PageUp": return Math.min(most, v + LargeStep);
                case "Home": return least;
                case "End": return most;
            }
            return NaN;
        }

        thumbs.forEach(function (t) {
            var grab = 0;
            t.addEventListener("keydown", function (e) {
                var b = bounds(t.isUpper), next = nudged(t.isUpper ? upper : lower, e.key, b[0], b[1]);
                if (isNaN(next)) return;
                e.preventDefault();
                setEnd(t.isUpper, next);
                if (opts.done) opts.done();
            });
            // A press takes the keyboard focus to the thumb, as a Thumb's
            // does (wpf Thumb.cs 214-246), these being Tab stops
            // (Generic.xaml 29-30). The browser's own press focuses it, and
            // shows no ring, as WPF draws a focus visual only after the
            // keyboard (KeyboardNavigation.cs 832-899). A Thumb's DragDelta
            // is the pointer's distance from where it took the thumb, so
            // the thumb follows the pointer (wpf Thumb.cs 281-311,
            // RangeSlider.cs 204-220).
            t.addEventListener("pointerdown", function (e) {
                if (e.button !== 0) return;
                grab = e.clientX - t.getBoundingClientRect().left;
                active = t;
                t.classList.add("dragging");
                t.setPointerCapture(e.pointerId);
            });
            t.addEventListener("pointermove", function (e) {
                if (active !== t) return;
                var w = usable();
                if (w <= 0) return;
                var delta = (e.clientX - t.getBoundingClientRect().left - grab) / w * (max - min);
                var v = t.isUpper ? upper : lower, b = bounds(t.isUpper);
                setEnd(t.isUpper, round(clamp(v + delta, b[0], b[1]), 1));
            });
            function release() {
                if (active !== t) return;
                active = null;
                t.classList.remove("dragging");
                if (opts.done) opts.done();
            }
            t.addEventListener("pointerup", release);
            t.addEventListener("lostpointercapture", release);
        });

        var sizer = new ResizeObserver(render);
        sizer.observe(root);

        return {
            el: root,
            stop: function () { sizer.disconnect(); },
            // CoerceLowerValue and CoerceUpperValue (RangeSlider.cs
            // 88-104). The end under the pointer keeps its place while the
            // box answers.
            set: function (lo, hi) {
                var dragLower = active === thumbs[0], dragUpper = active === thumbs[1];
                if (!dragUpper) upper = round(Math.min(Math.max(hi, dragLower ? lower : Math.max(lo, min)), max), 1);
                if (!dragLower) lower = round(Math.min(Math.max(lo, min), upper), 1);
                render();
            }
        };
    }

    // SwitchCheckBox (ControllerIcons.xaml 1004-1044)
    // A check box drawn as a switch, 40 by 22. Its words are its name for
    // a screen reader and are not drawn. The keyboard draws the theme's
    // focus visual on it (pad-kit.css, .sw-focus).
    function switchCheck(src, obj, prop, words, tip) {
        var lab = h("label", "switch-check-box");
        if (tip) lab.title = tip;
        var input = el("input", null, null, lab);
        input.type = "checkbox";
        input.setAttribute("aria-label", words);
        var track = el("span", "sw-track", null, lab);
        el("span", "sw-knob", null, track);
        svg("rect", null, svg("svg", { "class": "sw-focus", "aria-hidden": "true" }, lab));
        keyboardRing(src, input, lab);
        function shown(v) { input.checked = !!v; }
        shown(obj[prop]);
        input.addEventListener("change", function () {
            src.set(obj, prop, input.checked);
            src.settle(obj, prop, shown);
        });
        src.watch(obj, prop, shown);
        lab.setEnabled = function (on) {
            input.disabled = !on;
            lab.classList.toggle("disabled", !on);
        };
        return lab;
    }

    // ComboBox
    // The shared ComboBox over a select. items: [{ text, value }]. By
    // index the select's value is the item's position, as SelectedIndex
    // binds it. An item { leftOut: true } draws nothing and keeps its
    // place, so the items after it keep their positions and a value at
    // its place shows no item. An item { collapsed: true } is a collapsed
    // and disabled ComboBoxItem: the open list leaves it out and the keys
    // step over it, and a value at it still shows its words in the closed
    // box (the ComboBox's hidden option, controls/controls.js). o: { width,
    // label, byIndex, numbers, shownAs }, numbers where the items' values are
    // numbers, and shownAs the value whose item a value the list has no item
    // for is shown by.
    function comboBox(src, obj, prop, items, o) {
        var select = h("select");
        select.setAttribute("data-ui", "ComboBox");
        if (o.width) select.style.width = o.width + "px";
        if (o.minWidth) select.style.minWidth = o.minWidth + "px";
        if (o.label) select.setAttribute("aria-label", o.label);
        items.forEach(function (it, i) {
            if (it.leftOut) return;
            var opt = el("option", null, it.text, select);
            opt.value = o.byIndex ? String(i) : String(it.value);
            if (it.collapsed) opt.hidden = opt.disabled = true;
        });
        function pick(v) {
            if (o.shownAs) v = o.shownAs(v);
            select.value = v == null ? "" : String(v);
            if (select.selectedIndex < 0 || (o.byIndex && (typeof v !== "number" || v < 0))) select.selectedIndex = -1;
            if (UI && UI.refresh) UI.refresh(select);
        }
        pick(obj[prop]);
        select.addEventListener("change", function () {
            var v = select.value;
            src.set(obj, prop, o.byIndex || o.numbers ? Number(v) : v);
            src.settle(obj, prop, pick);
        });
        src.watch(obj, prop, pick);
        return select;
    }

    // The Polling Rate list (Resources/PollingRateList.xaml), on the
    // Settings page and in a profile's dialog, as App.xaml and Dialogs.xaml
    // merge it. pad-kit.css draws its entries.

    // The rates the loop runs at (InputManager.cs 38) and its default (41).
    var RATE_LEAST = 60, RATE_MOST = 10000, RATE_DEFAULT = 1000;

    function str(v) { return typeof v === "string" ? v : ""; }

    // TypedRate (Converter/PollingRateMsConverter.cs 28-30): the text as
    // int.TryParse reads an integer with group separators in English, the
    // page's language: white space around it, a sign, then digits with
    // commas after the first. Null for text that is no rate the loop runs
    // at.
    function typedRate(text) {
        var s = str(text), a = 0, b = s.length;
        function white(c) { return c === 32 || (c >= 9 && c <= 13); }
        while (a < b && white(s.charCodeAt(a))) a++;
        while (b > a && white(s.charCodeAt(b - 1))) b--;
        s = s.slice(a, b);
        var sign = 1;
        if (s.charAt(0) === "+" || s.charAt(0) === "-") {
            if (s.charAt(0) === "-") sign = -1;
            s = s.slice(1);
        }
        if (!/^[0-9][0-9,]*$/.test(s)) return null;
        var hz = sign * parseInt(s.split(",").join(""), 10);
        return hz >= RATE_LEAST && hz <= RATE_MOST ? hz : null;
    }

    // HeldRate (32-37): the box's value rounded half to even, as
    // Math.Round does, and held to the loop's rates.
    function heldRate(v) {
        if (typeof v !== "number" || !isFinite(v)) return null;
        return Math.min(RATE_MOST, Math.max(RATE_LEAST, roundEven(v)));
    }

    // MsText (Common/Input/PollingRateLevels.cs 54-61): the time between
    // two passes in ms, two decimals at most from 1 ms up and three below,
    // and no trailing zero.
    function msText(hz) {
        var ms = 1000 / Math.max(1, hz);
        return String(Number(ms.toFixed(ms >= 1 ? 2 : 3)));
    }

    // PollingRateMsConverter (18-24) over the custom box's text and value:
    // the typed rate while it is one, else the box's value, else 1000, as
    // the time between two passes with ms after it.
    function rateInterval(text, held, ms) {
        var hz = typedRate(text);
        if (hz === null) hz = heldRate(held);
        if (hz === null) hz = RATE_DEFAULT;
        return msText(hz) + " " + ms;
    }

    // PollingRateChoiceTemplate (Resources/PollingRateList.xaml 26-58),
    // which the list's items and the closed box show: a line across for a
    // line between groups, else the name with its tag when it has one, then
    // the rate and the time between two passes.
    function rateView(choice) {
        var row = h("div", "pr-rate-view");
        if (!choice || choice.IsSeparator === true) {
            row.classList.add("line");
            return row;
        }
        var words = el("span", "pr-rate-words", null, row);
        el("span", null, str(choice.Name), words);
        if (choice.Tag !== null && choice.Tag !== undefined) el("span", "pr-rate-tag", str(choice.Tag), words);
        el("span", "pr-rate-hz", str(choice.HzText), row);
        el("span", "pr-rate-ms", str(choice.MsText), row);
        return row;
    }

    // ColorPickerControl (Views/ColorPickerControl.xaml.cs) as the shared
    // control draws it (controls/controls.js), its Red, Green and Blue
    // bound both ways to the members props names, in that order. A byte the
    // person picks goes to the box once a frame while the pointer moves,
    // and only when it changes. The box answers each with the value the
    // member then holds. An answer that carries a byte the picker sent
    // moves nothing, as the picker's own writes move nothing in PadForge
    // (182-196). Any other value moves the marks (89-97). Once the pointer
    // lets go, the box's values show again a moment after the last went
    // (settle). A member the box did not send keeps the picker's own value
    // and is not written.
    function colorPicker(src, obj, props) {
        var box = h("div", "ui-color-picker");
        box.setAttribute("data-ui", "ColorPickerControl");
        var keys = ["data-r", "data-g", "data-b"], last = [null, null, null], waiting = [[], [], []], holding = false;
        function isByte(v) { return typeof v === "number" && v >= 0 && v <= 255 && v === Math.floor(v); }
        function shown(i) { return box.hasAttribute(keys[i]) ? Number(box.getAttribute(keys[i])) : null; }
        // A value of the box's, handed to the picker as the binding would.
        function take(i, v) {
            waiting[i] = [];
            last[i] = v;
            box.setAttribute(keys[i], String(v));
            UI.refresh(box);
        }
        props.forEach(function (p, i) {
            if (!sent(obj, p) || !isByte(obj[p])) return;
            last[i] = obj[p];
            box.setAttribute(keys[i], String(obj[p]));
        });
        src.watch(obj, props, function (v, p) {
            var i = props.indexOf(p);
            if (i < 0 || !isByte(v)) return;
            var at = waiting[i].indexOf(v);
            if (at >= 0) waiting[i].splice(0, at + 1);
            else take(i, v);
        });
        function send() {
            props.forEach(function (p, i) {
                var v = shown(i);
                if (!sent(obj, p) || !isByte(v) || v === last[i]) return;
                last[i] = v;
                waiting[i].push(v);
                src.set(obj, p, v);
            });
        }
        function done() {
            if (!holding) return;
            holding = false;
            send();
            props.forEach(function (p, i) {
                if (!sent(obj, p)) return;
                src.settle(obj, p, function (now) {
                    if (holding) return;
                    // A byte sent twice within one pass is answered once,
                    // so what is still in the list waits for nothing.
                    waiting[i] = [];
                    if (isByte(now) && now !== shown(i)) take(i, now);
                });
            });
        }
        box.addEventListener("colorchange", function () {
            holding = true;
            src.frame(send);
        });
        box.addEventListener("pointerup", function (e) { if (e.button === 0) done(); });
        box.addEventListener("lostpointercapture", done);
        return box;
    }

    // CardBorder (ControllerIcons.xaml 204-219): a card.
    function cardBorder() { return h("div", "card-border"); }

    // BareGroupBox (PadPage.xaml 401-411): a group that draws nothing, with
    // one name for a screen reader. A group of a stacked section is given
    // its x:Name as data-name, by which pages/pad.js finds a tab's group
    // (GroupOfTab, PadPage.xaml.cs 1517-1526).
    function bareGroup(name, xName) {
        var g = h("div", "bare-group-box");
        g.setAttribute("role", "group");
        g.setAttribute("aria-label", name);
        if (xName) g.setAttribute("data-name", xName);
        return g;
    }

    // SettingRow (Controls/SettingRow.cs), in the shared control's markup
    // (controls/controls.css): data-grow for Grow, data-ends for Ends, the
    // resets docked at the row's end, and the row's value in a
    // span.setting-row-value as wide as ValueWidth. MinHeight is set on
    // each row in PadForge's markup, as here. o: { grow, ends, minHeight,
    // valueWidth }. The parts go in with add(), in the order written, over
    // one call or several.
    //
    // The part that gives way is the first marked data-fills, else the
    // first slider, and never a part docked right, a reset or one marked
    // data-dock="right" (FindFlex and IsTrailing, 179 and 212-225). What
    // follows it, but for the parts docked right, is the value (36-43 and
    // 393-406). The row picks that part when its parts go in, where
    // PadForge picks it at each measure and passes over a collapsed part,
    // so a part that fills and comes and goes in a row with a slider is
    // not ported here. A part marked data-folds makes the row one that
    // folds (foldingRow, below).
    function settingRow(o) {
        o = o || {};
        var row = h("div", "setting-row");
        if (o.grow) row.setAttribute("data-grow", "");
        if (o.ends) row.setAttribute("data-ends", "");
        if (o.minHeight) row.style.minHeight = o.minHeight + "px";
        if (o.valueWidth) row.style.setProperty("--ValueWidth", o.valueWidth + "px");
        var parts = [], value = null;
        function docked(part) {
            return part.classList.contains("quiet-reset") || part.getAttribute("data-dock") === "right";
        }
        function givesWay() {
            var slider = null;
            for (var i = 0; i < parts.length; i++) {
                if (docked(parts[i])) continue;
                if (parts[i].hasAttribute("data-fills")) return parts[i];
                if (!slider && parts[i].classList.contains("ui-slider")) slider = parts[i];
            }
            return slider;
        }
        // Each call lays out every part so far again, as appending moves a
        // part: the value's span stands where its first part does.
        row.add = function () {
            for (var i = 0; i < arguments.length; i++) if (arguments[i]) parts.push(arguments[i]);
            var flex = o.valueWidth ? givesWay() : null, after = false, placed = false;
            for (var j = 0; j < parts.length; j++) {
                var part = parts[j];
                if (after && !docked(part)) {
                    if (!value) value = h("span", "setting-row-value");
                    if (!placed) { row.appendChild(value); placed = true; }
                    value.appendChild(part);
                } else {
                    row.appendChild(part);
                }
                if (part === flex) after = true;
            }
            if (value && !placed && value.parentNode === row) row.removeChild(value);
            if (!row.hasAttribute("data-folding") && parts.some(function (p) { return p.hasAttribute("data-folds"); })) foldingRow(row);
            return row;
        };
        return row;
    }

    // A row with a part marked data-folds (SettingRow.Folds, 63-76 at
    // d4599970c, as the numbers in here are): when its parts have no room on
    // one line, the marked ones go to a line under the others. When even
    // then the label has less than 160 beside the controls, it has a line to
    // itself, its words come next, and the controls stand under them. A list
    // that stays first leaves out its tag. The parts are read at the widths
    // they ask for, and controls/controls.css (Folds) lays the lines out by
    // the classes and sizes set here. On the label, data-column is the width
    // it has on a row of one line, its margin with it (SettingRow.Column),
    // and on a marked part data-least is the least it keeps (its MinWidth).
    function foldingRow(row) {
        var ROOM = 160, GAP = 12, seen = [], last = "";   // FoldRoom, EndGap
        row.setAttribute("data-folding", "");
        function read() {
            row.classList.remove("folded", "label-over", "tag-out");
            row.classList.add("measuring");
            var parts = [];
            Array.prototype.forEach.call(row.children, function (el) {
                if (!el.getClientRects().length) return;
                var look = getComputedStyle(el), docked = el.classList.contains("quiet-reset") || el.getAttribute("data-dock") === "right";
                var margin = docked ? 0 : parseFloat(look.marginLeft) + parseFloat(look.marginRight);
                parts.push({
                    el: el, docked: docked, folds: !docked && el.hasAttribute("data-folds"), margin: margin, lift: parseFloat(look.marginTop),
                    fills: el.hasAttribute("data-fills") || el.classList.contains("ui-combo"),
                    width: el.offsetWidth + margin, column: +el.getAttribute("data-column") || 0, least: +el.getAttribute("data-least") || 0
                });
            });
            // What a list needs: all but its tag.
            row.classList.add("tag-out");
            parts.forEach(function (p) { p.bare = p.fills && !p.folds ? p.el.offsetWidth + p.margin : p.width; });
            row.classList.remove("tag-out", "measuring");
            return parts;
        }
        // The least the part that gives way takes (FoldLeast, 319-334).
        function leastOf(p) { return p.folds ? Math.max(p.least + p.margin, Math.min(ROOM + p.margin, p.width)) : p.bare; }
        function sum(parts) { return parts.reduce(function (n, p) { return n + p.width; }, 0); }

        // The widths the last look left the row and its parts with.
        function widths() {
            return [row].concat(Array.prototype.slice.call(row.children)).map(function (el) { return el.offsetWidth; }).join(" ");
        }

        // The row is looked at anew when its words or parts change, and when
        // it or a part takes another width than the last look left, as the
        // label does under the rules for a narrow page. One that is not
        // shown is looked at once it is.
        function layout() {
            last = "";
            if (!row.clientWidth) return;
            arrange(row.clientWidth);
            Array.prototype.forEach.call(row.children, function (el) {
                if (seen.indexOf(el) >= 0) return;
                seen.push(el);
                sizer.observe(el);
            });
            last = widths();
        }

        function arrange(width) {
            var parts = read(), label = parts[0], folded = false, over = false, bare = false;
            var ends = row.matches('[data-ends]:not([data-ends="false"]), [data-setting-row-ends] *:not([data-ends="false"])');
            var down = parts.filter(function (p) { return p.folds; }), docked = sum(parts.filter(function (p) { return p.docked; }));

            // One line of the row (MeasureLine and MeasureEnds): what stands
            // on it, whether its controls stand at its end, and whether its
            // parts at their least have the room.
            function line() {
                var on = parts.filter(function (p) { return !(over && p === label) && !(folded && p.folds); });
                var fills = on.filter(function (p) { return p.fills && !p.docked; });
                var fill = fills.filter(function (p) { return !p.folds; })[0] || fills[0] || null;
                var atEnd = ends || (folded && !fill), controls = on.filter(function (p) { return !p.docked && p !== label; });
                var gap = atEnd && controls.length && docked ? GAP : 0;
                var fixed = sum(controls.filter(function (p) { return p !== fill; })) + docked + gap;
                var lead = over ? 0 : atEnd ? Math.min(label.width, ROOM + label.margin) : label.column || label.width;
                bare = !!fill && !fill.folds && width - fixed - fill.width < lead - 0.5;
                var need = lead + fixed + (!fill ? 0 : fill.folds || bare ? leastOf(fill) : fill.width);
                return { fill: fill, atEnd: atEnd, gap: gap, controls: controls, fits: need <= width + 0.5 };
            }
            var now = line();
            if (!now.fits && down.length) { folded = true; now = line(); }
            if (!now.fits && now.atEnd) { over = true; now = line(); }
            row.classList.toggle("folded", folded);
            row.classList.toggle("label-over", over);
            row.classList.toggle("tag-out", bare);
            row.style.setProperty("--FoldKeep", (now.fill && now.fill.folds ? leastOf(now.fill) - now.fill.margin : 0) + "px");
            if (!folded && !over) return;

            // The columns: the label's takes the room, or on a row whose
            // controls do not stand at its end the list does.
            var grows = now.fill && !now.atEnd && !now.fill.folds;
            var count = now.controls.length + parts.filter(function (p) { return p.docked; }).length;
            // The second line (SecondLine, SecondEnd and ArrangeSecond):
            // words that bring a margin over themselves are the label's and
            // stand under it, and a control stands under the controls.
            var words = down.some(function (p) { return p.lift > 0; }), past = ends ? docked + now.gap : 0;
            var tail = ends && down.length ? parseFloat(getComputedStyle(down[down.length - 1].el).marginInlineEnd) || 0 : 0;
            var fill = down.filter(function (p) { return p.fills; })[0], others = sum(down.filter(function (p) { return p !== fill; }));
            var list = now.controls[now.controls.length - 1];
            var under = !list ? width : ends ? (bare && list === now.fill ? list.bare : list.width) - list.margin : width - label.width;
            var sizes = {
                "--FoldColumns": grows ? "auto minmax(0, 1fr)" + (count > 1 ? " repeat(" + (count - 1) + ", auto)" : "")
                    : "minmax(0, 1fr)" + (count > 0 ? " repeat(" + count + ", auto)" : ""),
                "--FoldLine": getComputedStyle(row).minHeight,
                "--FoldRow": !over ? 1 : folded && words ? 3 : 2,
                "--FoldSecond": over && !words ? 3 : 2,
                "--FoldGap": now.gap + "px",
                "--FoldPast": past + "px",
                "--FoldUnder": (fill ? 0 : Math.min(under, width - past)) + "px",
                "--FoldRest": (fill ? past - tail + others + fill.margin : 0) + "px",
                "--FoldDrop": "0px"
            };
            Object.keys(sizes).forEach(function (k) { row.style.setProperty(k, sizes[k]); });
            if (!words) return;
            // The margin over the words kept them off the row's edge. Under
            // the label they move up into it by the room the label leaves
            // under itself, and keep the rest.
            var first = down.filter(function (p) { return p.lift > 0; })[0], look = getComputedStyle(label.el);
            var room = first.el.getBoundingClientRect().top - row.getBoundingClientRect().top - label.el.offsetHeight - parseFloat(look.marginTop) - parseFloat(look.marginBottom);
            row.style.setProperty("--FoldDrop", Math.max(0, first.lift - Math.floor(Math.max(0, room) / 2)) + "px");
        }

        var sizer = new ResizeObserver(function () { if (widths() !== last) layout(); });
        sizer.observe(row);
        new MutationObserver(layout).observe(row, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
        row.addEventListener("input", layout);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
    }

    // SettingRow.Fills on a control the page's upgrade replaces, as the
    // shared ComboBox puts its box in its select's place: a slot marked
    // data-fills holds it and takes the row's room up to maxWidth
    // (SettingRow.cs 184-193, 227-233), and the control stands at the
    // slot's left as wide as it is, within its own least and most
    // (HorizontalAlignment Left).
    function fillsSlot(part, maxWidth) {
        var slot = h("span", "fills-slot");
        slot.setAttribute("data-fills", "");
        if (maxWidth) slot.style.setProperty("--MaxWidth", maxWidth + "px");
        slot.appendChild(part);
        return slot;
    }

    // TileGridPanel (Controls/TileGridPanel.cs 76-314)
    // Tiles in columns at least min wide, gap apart, as many as fit up to
    // maxColumns, each column an equal share. With balance, as few
    // columns as still need no more rows. o: { min, gap, rowGap,
    // maxColumns, balance }.
    function tileGrid(src, box, o) {
        box.classList.add("tile-grid");
        var gap = o.gap == null ? 16 : o.gap, down = o.rowGap == null ? gap : o.rowGap;
        var most = o.maxColumns || Infinity, last = 0;
        box.style.columnGap = gap + "px";
        box.style.rowGap = down + "px";
        function layout() {
            var width = box.clientWidth;
            var count = 0;
            for (var i = 0; i < box.children.length; i++) if (!box.children[i].hidden) count++;
            var columns = Math.max(1, Math.min(Math.floor((width + gap) / (o.min + gap)), Math.max(1, most)));
            if (o.balance && count > 0) {
                var rows = Math.ceil(count / columns);
                columns = Math.ceil(count / rows);
            }
            if (columns === last) return;
            last = columns;
            box.style.gridTemplateColumns = "repeat(" + columns + ", minmax(0, 1fr))";
        }
        var sizer = new ResizeObserver(layout);
        sizer.observe(box);
        src.offs.push(function () { sizer.disconnect(); });
        box.relayout = function () { last = 0; layout(); };
        layout();
        return box;
    }

    // PartBodyPanel (Controls/PartBodyPanel.cs 99-169)
    // The settings, then the live view beside them in a body at least 900
    // wide that leaves the view its least, or under them 10 down.
    // settingsWidth() and liveLeast() read the section's sizes.
    function partBody(src, settings, live, o) {
        var body = h("div", "part-body-panel");
        settings.classList.add("part-body-settings");
        live.classList.add("part-body-live");
        body.appendChild(settings);
        body.appendChild(live);
        // Widths (99-108): Gap 22, SideBySideWidth 900.
        function layout() {
            var width = body.clientWidth, gap = 22;
            var settingsWidth = Math.min(o.settingsWidth(), Math.max(0, width - gap));
            var on = width >= 900 && Math.max(0, width - gap - settingsWidth) >= o.liveLeast();
            body.classList.toggle("side", on);
            body.style.setProperty("--settings-width", settingsWidth + "px");
        }
        var sizer = new ResizeObserver(layout);
        sizer.observe(body);
        src.offs.push(function () { sizer.disconnect(); });
        return body;
    }

    // MoreRow, FoldCard and FoldList are the shared controls
    // (controls/controls.js), which keep their open state in
    // BoxUI.CardFoldState. Each is written here as its markup with the
    // settings inside, and BoxUI.upgrade builds it once the section is
    // in the page. The settings go in a column of their own, the
    // StackPanel PadForge's markup puts there, which the upgrade moves
    // under the line whole: body is that column.

    // MoreRow (FoldPart.cs 319-338): the row at a card's foot that opens
    // the rest of the card's settings under itself. A row with the card's
    // tray under it is not the card's foot (isFoot false).
    function moreRow(key, header, hint, isFoot) {
        var root = h("div");
        root.setAttribute("data-ui", "MoreRow");
        if (key) root.setAttribute("data-state-key", key);
        root.setAttribute("data-header", header || "");
        if (hint) root.setAttribute("data-hint", hint);
        if (isFoot === false) root.setAttribute("data-foot", "false");
        root.body = el("div", "fold-stack", null, root);
        return root;
    }

    // FoldList with the part-tray class: PartTray (ControllerIcons.xaml
    // 830-847), the foot of a part card.
    function foldTray() { return h("div", "fold-list part-tray"); }

    // FoldCard with the part-line class: PartLine (ControllerIcons.xaml
    // 849-987), a feature line in a part card's tray. o: { key, header,
    // hint, description, d (a geometry), stroked, symbol (a Fluent name),
    // size, action (its Reset All), sw (its switch) }. size is the height
    // at which the symbol, a stand-in for a Segoe glyph PadForge draws at
    // 18 (884-894), inks as large as the glyph does, 18 when not given.
    // setOn lights its icon, setSummary sets the value its line shows
    // while it is closed.
    function foldCard(src, o) {
        var root = h("div", "part-line");
        root.setAttribute("data-ui", "FoldCard");
        if (o.key) root.setAttribute("data-state-key", o.key);
        root.setAttribute("data-header", o.header || "");
        if (o.hint) root.setAttribute("data-hint", o.hint);
        if (o.description) root.setAttribute("data-description", o.description);
        if (o.symbol) root.setAttribute("data-symbol", o.symbol);
        if (o.size) root.setAttribute("data-size", String(o.size));
        if (o.d) root.setAttribute("data-d", o.d);
        if (o.stroked) root.setAttribute("data-stroked", "");
        if (o.action) {
            o.action.setAttribute("data-part", "action");
            root.appendChild(o.action);
        }
        if (o.sw) {
            o.sw.setAttribute("data-part", "switch");
            root.appendChild(o.sw);
        }
        root.body = el("div", "fold-stack", null, root);
        root.setOn = function (on) {
            if (on) root.setAttribute("data-on", "");
            else root.removeAttribute("data-on");
        };
        root.setSummary = function (words) {
            root.setAttribute("data-summary", words || "");
            if (UI && UI.refresh) UI.refresh(root);
        };
        return root;
    }

    // Whether the box sent every one of members on obj.
    function sentAll(obj, members) {
        return members.every(function (m) { return sent(obj, m); });
    }

    // OnOffTextConverter.IsOn (Converter/FoldSummaryConverters.cs): a bool,
    // or a number where anything but zero is on. Text is off.
    function isOn(flag) {
        if (typeof flag === "boolean") return flag;
        return typeof flag === "number" && flag !== 0;
    }

    // RgbToBrushConverter (Converter/RgbToBrushConverter.cs): each value as
    // Convert.ToByte reads it, rounded half to even, and 0 where it is no
    // byte.
    function toByte(v) {
        if (typeof v === "boolean") return v ? 1 : 0;
        if (typeof v !== "number" || !isFinite(v)) return 0;
        var r = roundEven(v);
        return r >= 0 && r <= 255 ? r : 0;
    }

    // HexToBrushConverter (Converter/HexToBrushConverter.cs): #RGB, #ARGB,
    // #RRGGBB or #AARRGGBB, alpha first, or a color's name. Anything else, a
    // blank included, is #555555.
    function hexToCss(v) {
        var s = typeof v === "string" ? v.trim() : "";
        var m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
        if (m) {
            var x = m[1];
            if (x.length <= 4) x = x.split("").map(function (c) { return c + c; }).join("");
            var a = x.length === 8 ? parseInt(x.slice(0, 2), 16) / 255 : 1;
            var rgb = x.slice(-6);
            return "rgba(" + parseInt(rgb.slice(0, 2), 16) + ", " + parseInt(rgb.slice(2, 4), 16) + ", "
                + parseInt(rgb.slice(4, 6), 16) + ", " + Math.round(a * 1000) / 1000 + ")";
        }
        if (/^[a-z]+$/i.test(s) && global.CSS && CSS.supports && CSS.supports("color", s)) return s;
        return "#555555";
    }

    // A text typed in place, a TextBox bound to a string with
    // UpdateSourceTrigger=LostFocus: it writes when it loses focus, and
    // only text the person changed. The setter puts the text in its own
    // form or keeps the old value (PadViewModel.cs 5304-5331,
    // DeviceSlotConfig.cs 2196-2219), and the box's value shows again once
    // the box has answered. o: { cls, label, tip, number: the text is a number
    // or a color (shell/text-direction.js) }.
    function textEdit(src, obj, prop, o) {
        var input = keyboardRing(src, h("input", "text-box" + (o.cls ? " " + o.cls : "")));
        var put = textSelection(src, input);
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        if (o.number) input.setAttribute("data-number", "");
        if (o.tip) input.title = o.tip;
        if (o.label) input.setAttribute("aria-label", o.label);
        // answer: a text written from here waits for the box's answer.
        var dirty = false, answer = false;
        function shown(v) {
            put(v == null ? "" : String(v), answer);
            answer = false;
            dirty = false;
        }
        shown(obj[prop]);
        input.addEventListener("input", function () { dirty = true; });
        function commit() {
            if (!dirty) return;
            dirty = false;
            answer = true;
            src.set(obj, prop, input.value);
            src.settle(obj, prop, function (now) { if (!dirty) shown(now); });
        }
        input.addEventListener("blur", commit);
        src.watch(obj, prop, shown);
        input.setEnabled = function (on) { input.disabled = !on; };
        // Writes the typed text now, as valueEdit's commit does.
        input.commit = commit;
        return input;
    }

    // ComboBox with IsEditable="True" whose Text binds with
    // UpdateSourceTrigger=LostFocus, as the Profile Shortcut step's name box
    // does (PadPage.xaml 14972-14975), drawn by the shared control
    // (controls/controls.js, EditableComboBox). The words write the member
    // when the focus leaves them, and only words the person changed by
    // typing, by the completion or by a pick, each of which sets the
    // ComboBox's Text (LostFocusEventManager.cs 98-106 and 163-166,
    // BindingExpression.cs 1797-1806 and 2477-2490). A value from the box
    // replaces the words and drops what was typed, as a transfer cleans
    // the binding (BindingExpression.cs 1249 and 1502). o: { items (reads
    // the list ItemsSource binds), watch ([obj, member] whose change reads
    // it again), minWidth, label, cls }.
    function editCombo(src, obj, prop, o) {
        var box = h("span", o.cls || null);
        box.setAttribute("data-ui", "EditableComboBox");
        if (o.minWidth) box.style.minWidth = o.minWidth + "px";
        var input = el("input", null, null, box);
        if (o.label) input.setAttribute("aria-label", o.label);
        var dirty = false;
        function words(v) { return v == null ? "" : String(v); }
        function shown(v) {
            dirty = false;
            if (input.boxCombo) input.boxCombo.setText(words(v));
            else input.value = words(v);
        }
        function fill() {
            input.comboItems = list(o.items()).map(words);
            if (input.boxCombo && UI && UI.refresh) UI.refresh(input);
        }
        shown(obj[prop]);
        fill();
        input.addEventListener("textchanged", function () { dirty = true; });
        input.addEventListener("blur", function () {
            if (!dirty) return;
            dirty = false;
            src.set(obj, prop, input.value);
            src.settle(obj, prop, function (now) { if (!dirty) shown(now); });
        });
        src.watch(obj, prop, shown);
        if (o.watch) src.watch(o.watch[0], o.watch[1], fill);
        return box;
    }

    // WPF-UI's Separator (Separator.xaml) with Margin 0,8,0,8.
    function separator() { return h("div", "separator"); }

    // A menu's items act on objects of the graph it opened on, so a new
    // graph closes it.
    var start = global.padforge && global.padforge.model;
    if (start && start.onGraph) start.onGraph(function () { if (openMenu) openMenu.close(); });

    global.BoxPadKit = {
        // Plumbing
        svg: svg, el: el, clamp: clamp, roundEven: roundEven, round: round, format: format,
        animationsOn: animationsOn, look: look, Source: Source, older: older,
        // Values
        numText: numText, fixed: fixed, fixedF: fixedF, upTo2: upTo2, parseTyped: parseTyped, sent: sent, sentAll: sentAll,
        isOn: isOn, toByte: toByte, hexToCss: hexToCss, show: show,
        // The pad and its device
        TYPES: TYPES, outputType: outputType, deviceFacts: deviceFacts, list: list, numberOr: numberOr,
        // Words on a row
        rowLabel: rowLabel, unit: unit, description: description, stack: stack, chipSteel: chipSteel,
        // Buttons
        commandButton: commandButton, endsRecording: endsRecording, pasteFromComputer: pasteFromComputer, resetButton: resetButton, settingReset: settingReset,
        packageBody: packageBody,
        // Menus
        contextMenu: contextMenu, menuPlace: menuPlace, MENU_SEPARATOR: SEPARATOR,
        closeContextMenu: function () { if (openMenu) openMenu.close(); }, dropMenuPress: endSwallow,
        placePopup: placePopup, holdMouse: holdMouse,
        resetAllButton: resetAllButton,
        // Values typed, slid, switched and picked
        valueEdit: valueEdit, textEdit: textEdit, editCombo: editCombo, keyboardRing: keyboardRing,
        textSelection: textSelection, commaIsPoint: commaIsPoint, uiSlider: uiSlider, rangeSlider: rangeSlider,
        switchCheck: switchCheck, comboBox: comboBox, colorPicker: colorPicker,
        // The Polling Rate list
        RATE_LEAST: RATE_LEAST, RATE_MOST: RATE_MOST, rateInterval: rateInterval, rateView: rateView,
        // Rows and panels
        cardBorder: cardBorder, bareGroup: bareGroup, settingRow: settingRow, fillsSlot: fillsSlot,
        tileGrid: tileGrid, partBody: partBody, moreRow: moreRow,
        foldTray: foldTray, foldCard: foldCard, separator: separator
    };
})(window);
