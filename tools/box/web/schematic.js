// The raw surface's rig, ported from PadForge's ControllerSchematicView
// (PadForge.App/Views/ControllerSchematicView.xaml and .xaml.cs, read at
// bb59658c8). PadForge's pad page shows it for an Extended slot whose
// profile has no art of its own (PadPage.xaml.cs 834-852). It lays out
// what RebuildLayout (lines 193-263) lays out and paints what OnRendering
// (lines 816-914) paints from the slot's raw output. What serves only to
// record a mapping is left out: the hover ring and arrow, the click
// targets and the record flash. The page records nothing.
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
        var x = PAD;
        var topY = PAD + LABEL_H;

        // Sticks (lines 211-216, CreateStickWidget 295-427).
        for (var i = 0; i < sticks; i++) {
            ring(svg, "rig-well", x, topY, STICK, 1.5);
            node("line", { "class": "rig-cross", x1: x + 4, y1: topY + STICK / 2, x2: x + STICK - 4, y2: topY + STICK / 2 }, svg);
            node("line", { "class": "rig-cross", x1: x + STICK / 2, y1: topY + 4, x2: x + STICK / 2, y2: topY + STICK - 4 }, svg);
            var dot = node("circle", { "class": "rig-dot", cx: x + STICK / 2, cy: topY + STICK / 2, r: 5 }, svg);
            label(svg, stickWord(i + 1), x, topY - LABEL_H);
            stickParts.push({ ax: stickX[i], ay: stickY[i], dot: dot, x: x, y: topY });
            x += STICK + GAP;
        }

        // Triggers (lines 220-225, CreateTriggerWidget 433-497). Each takes
        // the room its label needs, as label.DesiredSize.Width gives it.
        for (var t = 0; t < triggers; t++) {
            node("rect", {
                "class": "rig-well", x: x + 0.5, y: topY + 0.5, width: TRIGGER_W - 1, height: TRIGGER_H - 1,
                rx: 3, ry: 3, "stroke-width": 1
            }, svg);
            var fill = node("rect", {
                "class": "rig-fill", x: x + 2, y: topY + TRIGGER_H - 2, width: TRIGGER_W - 4, height: 0, rx: 2, ry: 2
            }, svg);
            var tl = label(svg, triggerWord(t + 1), x, topY - LABEL_H);
            var labelWidth = tl.getComputedTextLength ? tl.getComputedTextLength() : 0;
            triggerParts.push({ ax: trigger[t], fill: fill, y: topY });
            x += Math.max(TRIGGER_W, labelWidth) + GAP;
        }

        // Hats (lines 228-233, CreatePovWidget 503-622).
        for (var p = 0; p < povs; p++) {
            ring(svg, "rig-well", x, topY, POV, 1.5);
            var arrowTip = POV * 0.35, arrowBase = POV * 0.15;
            var turn = node("g", {}, svg);
            var arrow = node("polygon", {
                "class": "rig-arrow",
                points: [
                    [x + POV / 2, topY + POV / 2 - arrowTip],
                    [x + POV / 2 - 6, topY + POV / 2 - arrowBase],
                    [x + POV / 2 + 6, topY + POV / 2 - arrowBase]
                ].map(function (pt) { return pt.join(","); }).join(" ")
            }, turn);
            arrow.style.display = "none";
            label(svg, povs === 1 ? W.Preview_DPad : povWord(p + 1), x, topY - LABEL_H);
            povParts.push({ arrow: arrow, turn: turn, cx: x + POV / 2, cy: topY + POV / 2, last: null });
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
            var circle = ring(svg, "rig-well", bx, by, BUTTON, 1.5);
            var num = node("text", { "class": "rig-num", x: bx + BUTTON / 2, y: by + BUTTON / 2 }, svg);
            num.textContent = String(b + 1);
            buttonParts.push({ circle: circle, last: null });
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
            // (lines 875-900).
            povParts.forEach(function (h, k) {
                var v = hats && k < hats.length ? hats[k] : -1;
                if (v === h.last) return;
                h.last = v;
                var engaged = v >= 0 && v <= 36000;
                h.arrow.style.display = engaged ? "" : "none";
                if (engaged) h.turn.setAttribute("transform", "rotate(" + (v / 100) + " " + h.cx + " " + h.cy + ")");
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

        apply(null);
        return { svg: outer, apply: apply, width: width, height: height };
    }

    global.BoxSchematic = { create: create, glowFilter: glowFilter };
})(window);
