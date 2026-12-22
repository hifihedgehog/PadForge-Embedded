// The raw surface's rig, ported from PadForge's ControllerSchematicView
// (PadForge.App/Views/ControllerSchematicView.xaml and .xaml.cs, read at
// bb59658c8). PadForge's pad page shows it for an Extended slot whose
// profile has no art of its own (PadPage.xaml.cs 834-852). It lays out
// what RebuildLayout (lines 193-263) lays out and paints what OnRendering
// (lines 816-914) paints from the slot's raw output. A click on a control
// asks to record for its row, a control under the pointer has a wider edge,
// with an arrow on a stick or a hat for the quarter that records, and the
// row that records flashes (ApplyFlashState, 718-808).
//
// The XAML puts the canvas in a Viewbox with Stretch="Uniform"
// (ControllerSchematicView.xaml 10-12), which an SVG viewBox with its
// default preserveAspectRatio does.
(function (global) {
    "use strict";

    var NS = "http://www.w3.org/2000/svg";

    // Layout constants (ControllerSchematicView.xaml.cs 75-83).
    var STICK = 100, TRIGGER_W = 24, TRIGGER_H = 80, POV = 60, BUTTON = 22,
        GAP = 24, LABEL_H = 18, PAD = 12, PER_ROW = 8;
    // The record flash's turn (705), and a control's edge under the pointer
    // and while it flashes (375, 463, 750).
    var FLASH_MS = 400, EDGE = 2.5;

    // PadForge's words, in the interface's language (data/words.js).
    var W = global.BoxWords({
        Preview_Stick_Format: "Stick {0}",                // Strings.resx 4018
        Preview_Trigger_Format: "Trigger {0}",            // 4019
        Preview_DPad: "D-Pad",                            // 4020
        Preview_Buttons: "Buttons",                       // 4021
        Preview_POV_Format: "POV {0}"                     // 4022
    });
    function stickWord(n) { return W.Preview_Stick_Format.replace("{0}", n); }
    function triggerWord(n) { return W.Preview_Trigger_Format.replace("{0}", n); }
    function povWord(n) { return W.Preview_POV_Format.replace("{0}", n); }

    var made = 0;

    function node(tag, attrs, parent) {
        var e = document.createElementNS(NS, tag);
        for (var k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }

    // ThemeLook.Glow(blur, opacity) (Common/Themes/ThemeLook.cs) is a
    // DropShadowEffect in the accent with no offset. Here it is the same
    // shadow as an SVG filter: the shape's alpha, blurred, flooded in the
    // accent at the opacity, under the shape.
    function glowFilter(defs, id, deviation) {
        var f = node("filter", {
            id: id, x: "-100%", y: "-100%", width: "300%", height: "300%",
            "color-interpolation-filters": "sRGB"
        }, defs);
        node("feGaussianBlur", { "in": "SourceAlpha", stdDeviation: deviation, result: "b" }, f);
        node("feFlood", { "class": "rig-glow-color", result: "c" }, f);
        node("feComposite", { "in": "c", in2: "b", operator: "in", result: "s" }, f);
        var m = node("feMerge", {}, f);
        node("feMergeNode", { "in": "s" }, m);
        node("feMergeNode", { "in": "SourceGraphic" }, m);
    }

    // CreateLabel (lines 920-935): 12 px in the secondary text brush with
    // tabular figures, its top left corner at x, y.
    function label(svg, text, x, y) {
        var t = node("text", { "class": "rig-label", x: x, y: y }, svg);
        t.textContent = text;
        return t;
    }

    // WPF draws a shape's stroke inside its bounds, so an SVG shape is drawn
    // half a stroke in from the WPF shape's box.
    function ring(svg, cls, x, y, size, stroke) {
        return node("circle", {
            "class": cls, cx: x + size / 2, cy: y + size / 2, r: size / 2 - stroke / 2, "stroke-width": stroke
        }, svg);
    }

    // The arrow of a stick or a hat, its tip and its base this far up from
    // the middle (348-376, 511-540), in a group that turns about the middle.
    function wayArrow(svg, cls, cx, cy, tip, base) {
        var turn = node("g", { "class": "rig-way" }, svg);
        var arrow = node("polygon", { "class": cls, points: [[cx, cy - tip], [cx - 6, cy - base], [cx + 6, cy - base]]
            .map(function (pt) { return pt.join(","); }).join(" ") }, turn);
        arrow.style.display = "none";
        return { arrow: arrow, at: function (angle) { turn.setAttribute("transform", "rotate(" + angle + " " + cx + " " + cy + ")"); } };
    }

    function setGlow(e, id) {
        if (e._glow === id) return;
        e._glow = id;
        if (id) e.setAttribute("filter", "url(#" + id + ")");
        else e.removeAttribute("filter");
    }

    // Draws the rig for layout ({ sticks, triggers, povs, buttons, stickX,
    // stickY, trigger }, the status message's schematic) into host, which
    // must be in the document so the trigger labels can be measured.
    function create(host, layout) {
        made++;
        var glow = "rig-glow-" + made, glowSmall = "rig-glow-small-" + made, clip = "rig-clip-" + made;
        var outer = node("svg", { "class": "rig", role: "img", "aria-label": "Raw controls" }, host);
        var defs = node("defs", {}, outer);
        // Glow(12, 0.5) and Glow(8, 0.5) (lines 54-55). The deviation is a
        // third of WPF's blur radius.
        glowFilter(defs, glow, 4);
        glowFilter(defs, glowSmall, 8 / 3);
        // The canvas clips what it holds to its bounds, glows included
        // (ClipToBounds, ControllerSchematicView.xaml 11).
        var bounds = node("rect", { x: 0, y: 0, width: 0, height: 0 }, node("clipPath", { id: clip }, defs));
        var svg = node("g", { "clip-path": "url(#" + clip + ")" }, outer);

        var sticks = layout.sticks || 0, triggers = layout.triggers || 0;
        var povs = layout.povs || 0, buttons = layout.buttons || 0;
        var stickX = layout.stickX || [], stickY = layout.stickY || [], trigger = layout.trigger || [];

        var stickParts = [], triggerParts = [], povParts = [], buttonParts = [];
        var flashing = null, flashOn = false, timer = 0, last = null;
        var x = PAD;
        var topY = PAD + LABEL_H;

        // Sticks (lines 211-216, CreateStickWidget 295-427).
        for (var i = 0; i < sticks; i++) {
            var outerRing = ring(svg, "rig-well rig-pick", x, topY, STICK, 1.5);
            node("line", { "class": "rig-cross", x1: x + 4, y1: topY + STICK / 2, x2: x + STICK - 4, y2: topY + STICK / 2 }, svg);
            node("line", { "class": "rig-cross", x1: x + STICK / 2, y1: topY + 4, x2: x + STICK / 2, y2: topY + STICK - 4 }, svg);
            var dot = node("circle", { "class": "rig-dot", cx: x + STICK / 2, cy: topY + STICK / 2, r: 5 }, svg);
            var way = wayArrow(svg, "rig-turn", x + STICK / 2, topY + STICK / 2, STICK * 0.35, STICK * 0.35 * 0.5);
            label(svg, stickWord(i + 1), x, topY - LABEL_H);
            var stick = { ax: stickX[i], ay: stickY[i], dot: dot, x: x, y: topY, shape: outerRing, size: STICK, line: 1.5, way: way, round: true };
            stickParts.push(stick);
            compass(stick, [axisName(stickY[i], true), axisName(stickX[i], false), axisName(stickY[i], false), axisName(stickX[i], true)]);
            x += STICK + GAP;
        }

        // Triggers (lines 220-225, CreateTriggerWidget 433-497). Each takes
        // the room its label needs, as label.DesiredSize.Width gives it.
        for (var t = 0; t < triggers; t++) {
            var bar = node("rect", {
                "class": "rig-well rig-pick", x: x + 0.5, y: topY + 0.5, width: TRIGGER_W - 1, height: TRIGGER_H - 1,
                rx: 3, ry: 3, "stroke-width": 1
            }, svg);
            var fill = node("rect", {
                "class": "rig-fill", x: x + 2, y: topY + TRIGGER_H - 2, width: TRIGGER_W - 4, height: 0, rx: 2, ry: 2
            }, svg);
            var tl = label(svg, triggerWord(t + 1), x, topY - LABEL_H);
            var labelWidth = tl.getComputedTextLength ? tl.getComputedTextLength() : 0;
            var pull = { ax: trigger[t], fill: fill, x: x, y: topY, shape: bar, line: 1, round: false, target: axisName(trigger[t], false) };
            triggerParts.push(pull);
            plain(pull);
            x += Math.max(TRIGGER_W, labelWidth) + GAP;
        }

        // Hats (lines 228-233, CreatePovWidget 503-622).
        for (var p = 0; p < povs; p++) {
            var hatRing = ring(svg, "rig-well rig-pick", x, topY, POV, 1.5);
            var hatWay = wayArrow(svg, "rig-arrow", x + POV / 2, topY + POV / 2, POV * 0.35, POV * 0.15);
            label(svg, povs === 1 ? W.Preview_DPad : povWord(p + 1), x, topY - LABEL_H);
            var hat = { x: x, y: topY, shape: hatRing, size: POV, line: 1.5, way: hatWay, round: true, name: "RawPov" + p, last: null };
            povParts.push(hat);
            compass(hat, ["Up", "Right", "Down", "Left"].map(function (d) { return hat.name + d; }));
            x += POV + GAP;
        }

        // Buttons, wrapped eight to a row (lines 236-251, CreateButtonWidget
        // 628-678). The section's label is drawn with no buttons as well.
        var btnStartX = PAD;
        var btnStartY = topY + Math.max(STICK, TRIGGER_H) + GAP + LABEL_H;
        label(svg, W.Preview_Buttons, btnStartX, btnStartY - LABEL_H - 2);
        for (var b = 0; b < buttons; b++) {
            var bx = btnStartX + (b % PER_ROW) * (BUTTON + 6);
            var by = btnStartY + Math.floor(b / PER_ROW) * (BUTTON + 6);
            var circle = ring(svg, "rig-well rig-pick", bx, by, BUTTON, 1.5);
            var num = node("text", { "class": "rig-num", x: bx + BUTTON / 2, y: by + BUTTON / 2 }, svg);
            num.textContent = String(b + 1);
            var button = { circle: circle, x: bx, y: by, shape: circle, size: BUTTON, line: 1.5, round: true, target: "RawBtn" + b, last: null };
            buttonParts.push(button);
            plain(button);
        }

        // The canvas size the Viewbox scales (lines 254-259).
        var width = Math.max(x, btnStartX + PER_ROW * (BUTTON + 6)) + PAD;
        var rows = buttons > 0 ? Math.floor((buttons - 1) / PER_ROW) + 1 : 0;
        var height = btnStartY + rows * (BUTTON + 6) + PAD;
        outer.setAttribute("viewBox", "0 0 " + width + " " + height);
        bounds.setAttribute("width", width);
        bounds.setAttribute("height", height);

        // OnRendering (lines 837-913), from the output message's raw: eight
        // signed 16-bit axes, hats in hundredths of a degree (-1 centered),
        // and the held buttons counted from 0.
        function apply(raw) {
            last = raw;
            var axes = raw && raw.axes, hats = raw && raw.povs;
            var held = {};
            ((raw && raw.buttons) || []).forEach(function (n) { held[n] = true; });

            // A stick's dot sits at its axes' place in the ring, Y down as
            // the raw axis runs (lines 840-858).
            stickParts.forEach(function (s) {
                var nx = 0.5, ny = 0.5;
                if (axes) {
                    if (s.ax < axes.length) nx = (axes[s.ax] + 32768) / 65535;
                    if (s.ay < axes.length) ny = (axes[s.ay] + 32768) / 65535;
                }
                s.dot.setAttribute("cx", s.x + nx * (STICK - 10) + 5);
                s.dot.setAttribute("cy", s.y + ny * (STICK - 10) + 5);
                var deflected = Math.abs(nx - 0.5) > 0.02 || Math.abs(ny - 0.5) > 0.02;
                setGlow(s.dot, deflected ? glowSmall : null);
            });

            // A trigger fills from the bottom (lines 861-872).
            triggerParts.forEach(function (tr) {
                var value = 0;
                if (axes && tr.ax < axes.length) value = (axes[tr.ax] + 32768) / 65535;
                var fillH = Math.min(1, Math.max(0, value)) * (TRIGGER_H - 4);
                tr.fill.setAttribute("height", fillH);
                tr.fill.setAttribute("y", tr.y + TRIGGER_H - 2 - fillH);
                setGlow(tr.fill, fillH > 0 ? glow : null);
            });

            // A hat shows its arrow, turned to its angle, while engaged
            // (lines 875-900). One that records keeps its flash's arrow.
            povParts.forEach(function (h, k) {
                var v = hats && k < hats.length ? hats[k] : -1;
                if (v === h.last || (flashing && h === partOf(flashing))) return;
                h.last = v;
                var engaged = v >= 0 && v <= 36000;
                h.way.arrow.style.display = engaged ? "" : "none";
                h.way.arrow.classList.remove("hover");
                if (engaged) h.way.at(v / 100);
            });

            // A held button fills in the accent and glows (lines 904-913).
            buttonParts.forEach(function (c, k) {
                var on = !!held[k];
                if (on === c.last) return;
                c.last = on;
                c.circle.classList.toggle("on", on);
                setGlow(c.circle, on ? glow : null);
            });
        }

        // A control's name in the mapping table. An axis taken the other way
        // ends in Neg.
        function axisName(axis, neg) { return "RawAxis" + axis + (neg ? "Neg" : ""); }

        // A control's edge, wider under the pointer and while it flashes.
        // WPF draws it inside the control's bounds.
        function edge(c, cls) {
            var wide = cls ? EDGE : c.line;
            c.shape.setAttribute("stroke-width", wide);
            if (c.size) c.shape.setAttribute("r", c.size / 2 - wide / 2);
            else {
                c.shape.setAttribute("x", c.x + wide / 2);
                c.shape.setAttribute("y", c.y + wide / 2);
                c.shape.setAttribute("width", TRIGGER_W - wide);
                c.shape.setAttribute("height", TRIGGER_H - wide);
            }
            c.shape.classList.toggle("hover", cls === "hover");
            c.shape.classList.toggle("flash", cls === "flash");
        }

        function record(e, target) {
            if (e.button !== 0 || !view.onRecordRequested) return;
            e.stopPropagation();
            view.onRecordRequested(target);
        }

        // A trigger or a button (471-492, 653-675).
        function plain(c) {
            c.shape.addEventListener("pointerenter", function () { if (!flashing) edge(c, "hover"); });
            c.shape.addEventListener("pointerleave", function () { if (!flashing) edge(c, null); });
            c.shape.addEventListener("click", function (e) { record(e, c.target); });
        }

        // A stick or a hat (381-415, 570-622): the quarter under the pointer,
        // whose arrow shows, records. ways are its targets up, right, down
        // and left.
        function compass(c, ways) {
            c.ways = ways;
            function quarter(e) {
                var r = c.shape.getBoundingClientRect();
                var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
                return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
            }
            c.shape.addEventListener("pointermove", function (e) {
                if (flashing) return;
                edge(c, "hover");
                point(c, quarter(e), "hover");
            });
            c.shape.addEventListener("pointerleave", function () {
                if (flashing) return;
                edge(c, null);
                point(c, -1);
            });
            c.shape.addEventListener("click", function (e) { record(e, ways[quarter(e)]); });
        }

        // The arrow of the quarter, or none, after which a hat shows its own
        // again.
        function point(c, quarter, cls) {
            var a = c.way.arrow;
            a.style.display = quarter < 0 ? "none" : "";
            a.classList.toggle("hover", quarter >= 0 && cls === "hover");
            a.classList.toggle("flash", quarter >= 0 && cls === "flash");
            if (quarter >= 0) c.way.at(quarter * 90);
            if (quarter < 0 && c.name) { c.last = null; apply(last); }
        }

        // The control a target is drawn as (TryGetPickBounds, 270-290): a
        // stick has its two axes both ways, and a hat its four directions.
        function partOf(target) {
            var name = String(target);
            function whole(c) { return c.target === name || c.target + "Neg" === name; }
            return stickParts.concat(povParts).filter(function (c) { return c.ways.indexOf(name) >= 0; })[0]
                || triggerParts.filter(whole)[0] || buttonParts.filter(function (c) { return c.target === name; })[0] || null;
        }

        // ApplyFlashState (718-808): the edge, and on a stick or a hat the
        // arrow alone. A hat's edge does not flash (780-806).
        function paintFlash() {
            var c = flashing && partOf(flashing);
            if (!c) return;
            if (!c.name) edge(c, flashOn ? "flash" : null);
            if (c.ways) {
                c.way.arrow.style.display = flashOn ? "" : "none";
                c.way.arrow.classList.toggle("flash", flashOn);
                c.way.arrow.classList.remove("hover");
                c.way.at(c.ways.indexOf(flashing) * 90);
            }
        }

        var view = {
            svg: outer, apply: apply, width: width, height: height,
            onRecordRequested: null,
            flash: function (target) {
                var next = target ? String(target) : null;
                if (next === flashing) return;
                if (timer) { global.clearInterval(timer); timer = 0; }
                var was = flashing && partOf(flashing);
                flashing = null;
                if (was) {
                    edge(was, null);
                    if (was.ways) { was.way.arrow.classList.remove("flash"); point(was, -1); }
                }
                stickParts.concat(povParts, triggerParts, buttonParts).forEach(function (c) { if (c.shape.classList.contains("hover")) edge(c, null); });
                stickParts.forEach(function (c) { point(c, -1); });
                flashing = next;
                flashOn = !!next;
                if (!next) return;
                paintFlash();
                timer = global.setInterval(function () { flashOn = !flashOn; paintFlash(); }, FLASH_MS);
            },
            // In the host's own pixels. All but a trigger's bar are round.
            pickBounds: function (target) {
                var c = target ? partOf(target) : null;
                if (!c) return null;
                var r = c.shape.getBoundingClientRect(), o = host.getBoundingClientRect();
                if (!(r.width > 0)) return null;
                return { x: r.left - o.left, y: r.top - o.top, width: r.width, height: r.height, round: c.round };
            },
            dispose: function () { view.flash(null); }
        };
        apply(null);
        return view;
    }

    global.BoxSchematic = { create: create, glowFilter: glowFilter };
})(window);
