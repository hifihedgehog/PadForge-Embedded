// PadForge's MIDI picture, MidiPreviewView (PadForge.App/Views/
// MidiPreviewView.xaml and .xaml.cs, read at bb59658c8, the lines named
// here): a slider for each Control Change and a piano of the notes. The
// Devices page draws what a MIDI device sends, every note and every
// controller, in two pictures with no title in them (BindInput, 196-205).
// The controller page draws what a MIDI slot sends, by its MidiConfig, under
// both titles (Bind, 157-174), and takes a click on a control as a wish to
// record for it.
//
// The XAML puts the canvas in a Viewbox with Stretch="Uniform" and clips it
// to its bounds (MidiPreviewView.xaml 10-12), as schematic.js's is. The
// styles are in midi-preview.css.
(function (global) {
    "use strict";

    var NS = "http://www.w3.org/2000/svg";

    // Layout constants (101-109, 342-343).
    var WHITE_W = 28, WHITE_H = 120, BLACK_W = 18, BLACK_H = 75, CC_W = 20, CC_H = 100,
        SECTION_GAP = 20, LABEL_H = 16, PAD = 12, CC_PER_ROW = 32, OCTAVES_PER_ROW = 4;
    // The notes of an octave that are black keys (113), and their names
    // (MidiSlotConfig.cs 140-148).
    var BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];
    var LETTERS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    // The record flash's turn (643-648).
    var FLASH_MS = 400;

    var made = 0;

    function node(tag, attrs, parent) {
        var e = document.createElementNS(NS, tag);
        for (var k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }

    function pitchName(note) { return LETTERS[note % 12] + (Math.floor(note / 12) - 1); }

    // An empty canvas in host. The black keys stand over all else (575-577).
    function canvas(host, name) {
        made++;
        var glow = "midi-glow-" + made, clip = "midi-clip-" + made;
        var outer = node("svg", { "class": "midi-view", role: "img", "aria-label": name }, host);
        var defs = node("defs", {}, outer);
        // Glow(12, 0.5) (86), as schematic.js draws it.
        global.BoxSchematic.glowFilter(defs, glow, 4);
        var bounds = node("rect", { x: 0, y: 0, width: 0, height: 0 }, node("clipPath", { id: clip }, defs));
        var all = node("g", { "clip-path": "url(#" + clip + ")" }, outer);
        return { outer: outer, bounds: bounds, glow: "url(#" + glow + ")", under: node("g", {}, all), over: node("g", {}, all),
            keys: [], sliders: [] };
    }

    function size(c, width, height) {
        c.outer.setAttribute("viewBox", "0 0 " + width + " " + height);
        c.bounds.setAttribute("width", width);
        c.bounds.setAttribute("height", height);
    }

    // CreateLabel (798-814): words at 12 with tabular figures, their top left
    // corner at x, y.
    function title(c, text, x, y) {
        var t = node("text", { "class": "midi-title", x: x, y: y }, c.under);
        t.textContent = text;
        return x + (t.getComputedTextLength ? t.getComputedTextLength() : 0);
    }

    // CreateCcSlider (407-478): the bar, its fill from the bottom and its
    // number under it. WPF draws a shape's stroke inside its bounds, so the
    // bar is drawn half a stroke in, and a key as well.
    function slider(c, index, number, x, y) {
        var back = node("rect", { "class": "midi-bar", "data-cc": number, x: x + 0.5, y: y + 0.5, width: CC_W - 1, height: CC_H - 1, rx: 3, ry: 3 }, c.under);
        var fill = node("rect", { "class": "midi-fill", x: x + 2, y: y + CC_H - 2, width: CC_W - 4, height: 0, rx: 2, ry: 2 }, c.under);
        node("text", { "class": "midi-number", x: x + CC_W / 2, y: y + CC_H + 2 }, c.under).textContent = String(number);
        c.sliders.push({ target: "MidiCC" + index, number: number, shape: back, fill: fill, y: y, high: 0, pulse: "" });
    }

    // CreatePianoKey (552-624), and AddEdgeKey (533-550) for a white key that
    // is no note of the run: faint and with no name.
    function key(c, index, note, x, y, black) {
        var w = black ? BLACK_W : WHITE_W, h = black ? BLACK_H : WHITE_H, r = black ? 2 : 3;
        var shape = node("rect", { "class": black ? "midi-black" : "midi-white", "data-note": note, x: x + 0.5, y: y + 0.5, width: w - 1, height: h - 1,
            rx: r, ry: r }, black ? c.over : c.under);
        if (index < 0) { shape.classList.add("midi-edge"); return; }
        if (!black) node("text", { "class": "midi-name", x: x + w / 2, y: y + h + 2 }, c.under).textContent = pitchName(note);
        c.keys.push({ target: "MidiNote" + index, index: index, note: note, shape: shape, on: false });
    }

    // BuildPianoKeys and WhiteKeys (485-530) for a run of notes one after
    // the other: the white keys side by side, with the white key next to a
    // black note at either end, then each black key between its two. Hands
    // back how many white keys stand in the run.
    function piano(c, first, count, x, y) {
        var last = first + count - 1, whites = {}, at = 0, n;
        function white(note, index) {
            key(c, index, note, x + at * WHITE_W, y, false);
            whites[note] = x + at++ * WHITE_W;
        }
        if (BLACK[first % 12]) white(first - 1, -1);
        for (n = first; n <= last; n++) if (!BLACK[n % 12]) white(n, n - first);
        if (BLACK[last % 12]) white(last + 1, -1);
        for (n = first; n <= last; n++) if (BLACK[n % 12]) key(c, n - first, n, whites[n - 1] + WHITE_W - BLACK_W / 2, y, true);
        return at;
    }

    // A slider at a value of 0 to 127, and the color of an encoder's step
    // while one shows (717-748): the step floods the bar and the fill, and a
    // fill that shows none glows in the accent.
    function drawSlider(c, s, value, pulse) {
        var high = Math.min(1, Math.max(0, value / 127)) * (CC_H - 4);
        if (high !== s.high) {
            s.high = high;
            s.fill.setAttribute("height", high);
            s.fill.setAttribute("y", s.y + CC_H - 2 - high);
        }
        if (pulse !== s.pulse) {
            s.pulse = pulse;
            ["up", "down"].forEach(function (p) {
                s.shape.classList.toggle(p, p === pulse);
                s.fill.classList.toggle(p, p === pulse);
            });
        }
        glow(c, s.fill, high > 0 && !pulse);
    }

    // A key held or not (749-754, 782-792).
    function drawKey(c, k, on) {
        if (on === k.on) return;
        k.on = on;
        k.shape.classList.toggle("on", on);
        glow(c, k.shape, on);
    }

    function glow(c, e, on) {
        if (!!e.midiLit === on) return;
        e.midiLit = on;
        if (on) e.setAttribute("filter", c.glow);
        else e.removeAttribute("filter");
    }

    // The bytes of a byte array, which the box sends as base64.
    function bytesOf(text) {
        var raw = "";
        try { raw = typeof text === "string" ? global.atob(text) : ""; } catch (e) { raw = ""; }
        return raw;
    }
    function byteAt(raw, i) { return i < raw.length ? raw.charCodeAt(i) : 0; }

    // BuildInputLayout (345-401): every note, an octave of white keys after
    // the other in three rows, or every controller in four. apply takes the
    // device's MidiReadout ({ Notes, Cc, Up, Down }, model/
    // PageRoot.MidiReadout.cs in the core branch), or null for no message.
    function input(host, section, name) {
        var c = canvas(host, name), n;
        if (section === "notes") {
            var octave = 7 * WHITE_W, rowH = WHITE_H + LABEL_H + 8, octaves = Math.floor(127 / 12) + 1;
            for (n = 0; n < octaves; n++) {
                var first = n * 12;
                piano(c, first, Math.min(12, 128 - first), PAD + (n % OCTAVES_PER_ROW) * octave,
                    PAD + Math.floor(n / OCTAVES_PER_ROW) * rowH);
            }
            // A run of an octave begins on C, so a key's place in it is not
            // its note, which is what a device's keys go by (751).
            size(c, PAD + OCTAVES_PER_ROW * octave + PAD, PAD + Math.ceil(octaves / OCTAVES_PER_ROW) * rowH + PAD);
        } else {
            var ccH = CC_H + LABEL_H + 8;
            for (n = 0; n < 128; n++) slider(c, n, n, PAD + (n % CC_PER_ROW) * (CC_W + 6), PAD + Math.floor(n / CC_PER_ROW) * ccH);
            size(c, PAD + (CC_PER_ROW - 1) * (CC_W + 6) + CC_W + PAD, PAD + Math.ceil(128 / CC_PER_ROW) * ccH + PAD);
        }
        return {
            svg: c.outer,
            apply: function (m) {
                var held = {}, up = {}, down = {}, cc = bytesOf(m && m.Cc);
                ((m && m.Notes) || []).forEach(function (v) { held[v] = true; });
                ((m && m.Up) || []).forEach(function (v) { up[v] = true; });
                ((m && m.Down) || []).forEach(function (v) { down[v] = true; });
                c.keys.forEach(function (k) { drawKey(c, k, held[k.note] === true); });
                c.sliders.forEach(function (s) { drawSlider(c, s, byteAt(cc, s.number), up[s.number] ? "up" : down[s.number] ? "down" : ""); });
            }
        };
    }

    // The rest of RebuildLayout (262-309): a MIDI slot's controllers in one
    // row and its notes in another, each under its title. config is { startCc,
    // ccCount, startNote, noteCount } and words { cc, notes, name }. apply
    // takes the slot's MidiOutputSnapshot ({ CcValues, Notes }), whose places
    // are the slot's own and not the numbers sent (762-792). flash marks the
    // control a target names while it records (630-678), and onRecordRequested
    // hears of the target a click asks for (459-462, 607-611).
    function output(host, config, words) {
        var c = canvas(host, words.name), x = PAD, y = PAD, right = 0, n;
        if (config.ccCount > 0) {
            right = title(c, words.cc, x, y);
            y += LABEL_H + 4;
            for (n = 0; n < config.ccCount; n++) {
                slider(c, n, config.startCc + n, x, y);
                x += CC_W + 6;
            }
            y += CC_H + LABEL_H + SECTION_GAP;
        }
        if (config.noteCount > 0) {
            right = Math.max(right, title(c, words.notes, PAD, y));
            y += LABEL_H + 4;
            x = Math.max(x, PAD + piano(c, config.startNote, config.noteCount, PAD, y) * WHITE_W + PAD);
            y += WHITE_H + LABEL_H + 4;
        }
        size(c, Math.max(x, right) + PAD, y + PAD);

        var parts = c.sliders.concat(c.keys), marked = null, on = false, timer = 0;
        var view = {
            svg: c.outer,
            onRecordRequested: null,
            apply: function (m) {
                var cc = bytesOf(m && m.CcValues), notes = (m && m.Notes) || [];
                c.sliders.forEach(function (s, i) { drawSlider(c, s, byteAt(cc, i), ""); });
                c.keys.forEach(function (k) { drawKey(c, k, notes[k.index] === true); });
            },
            flash: function (target) {
                var next = target ? partOf(target) : null;
                if (next === marked) return;
                if (timer) { global.clearInterval(timer); timer = 0; }
                paint(false);
                marked = next;
                parts.forEach(function (p) { p.shape.classList.remove("hover"); });
                if (!marked) return;
                paint(true);
                timer = global.setInterval(function () { paint(!on); }, FLASH_MS);
            },
            // TryGetPickBounds (324-336), in the host's own pixels.
            pickBounds: function (target) {
                var p = target ? partOf(target) : null;
                if (!p) return null;
                var r = p.shape.getBoundingClientRect(), o = host.getBoundingClientRect();
                if (!(r.width > 0)) return null;
                return { x: r.left - o.left, y: r.top - o.top, width: r.width, height: r.height, round: false };
            },
            dispose: function () { view.flash(null); }
        };

        // A controller's target may end in Neg, for its lower half (331, 663).
        function partOf(target) {
            var name = String(target).replace(/^(MidiCC\d+)Neg$/, "$1");
            return parts.filter(function (p) { return p.target === name; })[0] || null;
        }
        // The flash paints a slider's fill, and a key whole (662-678).
        function paint(lit) {
            on = lit;
            if (marked) (marked.fill || marked.shape).classList.toggle("flash", lit);
        }

        // Under the pointer a control's edge takes the accent's light color,
        // 2 wide, unless one records (447-458, 595-606).
        parts.forEach(function (p) {
            p.shape.classList.add("midi-pick");
            p.shape.addEventListener("mouseenter", function () { if (!marked) p.shape.classList.add("hover"); });
            p.shape.addEventListener("mouseleave", function () { p.shape.classList.remove("hover"); });
            p.shape.addEventListener("click", function (e) {
                if (e.button !== 0 || !view.onRecordRequested) return;
                e.stopPropagation();
                view.onRecordRequested(p.target);
            });
        });
        view.apply(null);
        return view;
    }

    global.BoxMidiPreview = { input: input, output: output };
})(window);
