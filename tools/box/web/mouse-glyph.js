// PadForge's mouse drawing, MouseGlyph (PadForge.App/Views/MouseGlyph.cs)
// over MouseArt (MouseArt.g.cs), read at bb59658c8, the lines named here.
// PadForge keeps one drawing of a mouse for its two places, the Devices
// page's readout (MousePreviewControl) and the picture of a Keyboard + Mouse
// slot (KBMPreviewView), and so does the page: pages/devices.js and
// kbm-preview.js. The art is Zergatul.Obs.InputOverlay's (MIT, Copyright (c)
// 2021 Igor Budzhak), which the box serves with its license from PadForge's
// 2DModels/MOUSE. Each control is a layer of the art used as an alpha mask
// over a flat fill (84-105), then the movement ring and its dot (193-223),
// the scroll arrows (170-190, 239-240) and the art's own line-work over all
// (245-248). Its grays are a set for each ground (mouse-glyph.css). Whoever
// draws it lights it.
(function (global) {
    "use strict";

    var NS = "http://www.w3.org/2000/svg";

    // MouseArt.g.cs 14-55, and MoveSize and MoveTop (MouseGlyph.cs 53-68).
    // A layer is its part, its file and its box on the canvas.
    var ART = {
        W: 211.6667, H: 296.3333, CX: 108.205, WHEEL_TOP: 29.209, WHEEL_BOTTOM: 88.126,
        BODY_TOP: 14.230, BODY_BOTTOM: 287.096, MOVE: 62,
        layers: [
            ["body", "mouse_body.png", [28.206, 14.230, 159.998, 272.866]],
            ["lmb", "mouse_lmb.png", [36.443, 8.488, 70.389, 167.015]],
            ["rmb", "mouse_rmb.png", [109.577, 8.488, 70.639, 167.015]],
            ["wheel", "mouse_wheel.png", [94.351, 29.209, 27.706, 58.917]],
            ["x1", "mouse_sideupper.png", [19.469, 94.118, 11.482, 40.693]],
            ["x2", "mouse_sidelower.png", [18.970, 136.808, 9.485, 39.694]]
        ]
    };
    ART.MOVE_TOP = ART.BODY_TOP + (ART.BODY_BOTTOM - ART.BODY_TOP) * 0.72 - ART.MOVE / 2;
    // The ring's middle.
    ART.CY = ART.MOVE_TOP + ART.MOVE / 2;

    // Where each control takes a click (MouseArt.g.cs, the hit regions). A
    // masked rectangle answers over its whole box and not its art, so a
    // control has a shape of its own for the pointer (MouseGlyph.cs 77-79).
    var HITS = {
        lmb: "M 82.62,8.74 L 79.37,9.24 L 71.14,11.48 L 53.17,18.22 L 48.92,20.72 L 46.18,23.47 L 43.93,27.21 L " +
            "42.93,31.46 L 40.69,46.43 L 37.94,72.40 L 36.69,91.87 L 36.94,111.59 L 38.19,116.34 L 40.44,118.58 L " +
            "43.18,120.58 L 53.17,126.57 L 73.38,137.56 L 79.87,141.80 L 82.12,144.05 L 83.12,146.04 L " +
            "88.61,162.77 L 91.61,169.26 L 94.35,171.51 L 98.35,173.51 L 102.34,174.75 L 105.33,175.00 L " +
            "106.08,174.75 L 106.33,173.51 L 106.33,153.28 L 105.83,146.04 L 103.59,143.30 L 99.59,140.55 L " +
            "97.35,138.31 L 96.85,137.31 L 93.10,121.08 L 90.11,102.61 L 89.11,93.12 L 88.61,82.13 L 88.11,41.69 " +
            "L 87.11,12.23 L 86.61,8.99 Z",
        rmb: "M 135.29,8.99 L 130.54,8.74 L 129.55,9.24 L 129.30,10.49 L 128.30,32.95 L 127.55,84.63 L " +
            "126.55,99.11 L 123.56,118.83 L 121.31,129.82 L 119.06,138.06 L 117.32,140.05 L 112.32,143.55 L " +
            "111.08,144.80 L 110.33,146.29 L 109.83,155.03 L 109.83,172.51 L 110.08,174.75 L 110.58,175.00 L " +
            "114.07,174.75 L 118.56,173.26 L 123.31,170.51 L 124.80,169.01 L 127.80,162.27 L 132.79,146.79 L " +
            "134.29,143.80 L 136.04,142.05 L 143.77,137.06 L 162.24,127.07 L 174.48,119.58 L 177.97,116.59 L " +
            "179.22,112.09 L 179.72,98.61 L 178.22,71.65 L 174.97,42.19 L 173.23,31.21 L 171.98,26.46 L " +
            "168.24,21.47 L 162.99,18.22 L 150.26,13.23 L 140.78,10.24 Z",
        wheel: "M 103.84,29.46 L 103.59,29.71 L 102.34,29.71 L 102.09,29.96 L 101.34,29.96 L 101.09,30.21 L " +
            "100.34,30.21 L 100.09,30.46 L 99.84,30.46 L 99.59,30.71 L 99.09,30.71 L 98.84,30.96 L 98.59,30.96 L " +
            "98.10,31.46 L 97.35,31.71 L 95.35,33.70 L 95.35,33.95 L 94.85,34.70 L 94.85,35.20 L 94.60,35.45 L " +
            "94.60,81.39 L 94.85,81.64 L 94.85,82.13 L 95.10,82.38 L 95.10,82.63 L 95.60,83.13 L 95.60,83.38 L " +
            "96.85,84.63 L 97.10,84.63 L 98.59,85.88 L 98.84,85.88 L 100.09,86.63 L 100.59,86.63 L 100.84,86.88 L " +
            "101.34,86.88 L 101.59,87.13 L 102.34,87.13 L 102.59,87.38 L 103.59,87.38 L 103.84,87.63 L " +
            "112.57,87.63 L 112.82,87.38 L 114.07,87.38 L 114.32,87.13 L 115.07,87.13 L 115.32,86.88 L " +
            "115.82,86.88 L 116.57,86.38 L 117.07,86.38 L 117.32,86.13 L 118.06,85.88 L 118.56,85.38 L " +
            "118.81,85.38 L 120.81,83.38 L 120.81,83.13 L 121.56,81.88 L 121.56,55.92 L 119.81,55.92 L " +
            "119.31,55.42 L 119.56,55.17 L 119.81,55.17 L 120.06,55.42 L 121.56,55.42 L 121.56,35.45 L " +
            "121.31,35.20 L 121.06,34.45 L 120.56,33.95 L 120.56,33.70 L 119.31,32.45 L 119.06,32.45 L " +
            "117.56,31.21 L 117.32,31.21 L 116.07,30.46 L 115.57,30.46 L 115.32,30.21 L 114.82,30.21 L " +
            "114.57,29.96 L 113.82,29.96 L 113.57,29.71 L 112.32,29.71 L 112.07,29.46 Z",
        x1: "M 24.96,94.37 L 24.71,94.62 L 23.71,94.62 L 23.21,95.12 L 23.21,95.62 L 22.96,95.87 L 22.96,96.36 L " +
            "22.71,96.61 L 22.71,97.36 L 22.46,97.61 L 22.46,98.61 L 22.22,98.86 L 22.22,100.11 L 21.97,100.36 L " +
            "21.97,101.86 L 21.72,102.11 L 21.72,103.60 L 21.47,103.85 L 21.47,105.60 L 21.22,105.85 L " +
            "21.22,107.85 L 20.97,108.10 L 20.97,110.10 L 20.72,110.34 L 20.72,112.59 L 20.47,112.84 L " +
            "20.47,115.34 L 20.22,115.59 L 20.22,118.58 L 19.97,118.83 L 19.97,122.83 L 19.72,123.08 L " +
            "19.72,131.32 L 19.97,131.57 L 19.97,132.56 L 20.22,132.81 L 20.22,133.06 L 20.47,133.31 L " +
            "20.72,133.31 L 20.97,133.56 L 21.22,133.56 L 21.47,133.81 L 22.46,133.81 L 22.71,134.06 L " +
            "24.21,134.06 L 24.46,134.31 L 27.96,134.31 L 27.96,133.81 L 28.21,133.56 L 28.21,126.32 L " +
            "28.46,126.07 L 28.46,120.08 L 28.70,119.83 L 28.70,115.34 L 28.95,115.09 L 28.95,111.84 L " +
            "29.20,111.59 L 29.20,108.60 L 29.45,108.35 L 29.45,105.85 L 29.70,105.60 L 29.70,103.35 L " +
            "29.95,103.11 L 29.95,100.86 L 30.20,100.61 L 30.20,98.36 L 30.45,98.11 L 30.45,94.87 L 29.20,94.87 L " +
            "28.95,94.62 L 26.96,94.62 L 26.71,94.37 Z",
        x2: "M 20.72,137.06 L 20.47,137.31 L 20.22,137.31 L 19.97,137.56 L 19.97,137.81 L 19.72,138.06 L " +
            "19.72,139.05 L 19.47,139.30 L 19.47,141.30 L 19.22,141.55 L 19.22,171.26 L 19.47,171.51 L " +
            "19.47,173.51 L 19.72,173.76 L 19.72,174.50 L 19.97,174.75 L 19.97,175.25 L 20.22,175.25 L " +
            "20.47,175.50 L 20.72,175.50 L 20.97,175.75 L 21.97,175.75 L 22.22,176.00 L 26.96,176.00 L " +
            "27.21,175.75 L 27.96,175.75 L 27.96,173.26 L 27.71,173.01 L 27.71,163.02 L 27.46,162.77 L " +
            "27.46,159.78 L 27.71,159.53 L 27.71,145.30 L 27.96,145.05 L 27.96,137.31 L 26.71,137.31 L " +
            "26.46,137.06 Z"
    };

    var made = 0;

    function node(tag, attrs, parent) {
        var e = document.createElementNS(NS, tag);
        for (var k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }

    function points(list) { return list.map(function (p) { return p.join(","); }).join(" "); }

    // Build (MouseGlyph.cs 107-243) and AddOutline (245-248), into svg with
    // what it defines in defs. Hands back the parts by name: lmb, rmb, wheel,
    // x1 and x2, the ring, its dot, and the arrows up and down. With picks,
    // each button and the wheel also has a wash in wash and a shape for the
    // pointer in hit, and over is the group under the line-work, for what a
    // picture draws between the two.
    function build(svg, defs, picks) {
        made++;
        var id = "mouse-glyph-" + made, p = { wash: {}, hit: {} };
        svg.classList.add("mouse-glyph");
        var shell = node("linearGradient", { id: id + "-shell", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
        node("stop", { offset: 0, "class": "dm-shell-top" }, shell);
        node("stop", { offset: 1, "class": "dm-shell-foot" }, shell);

        function mask(key, file, r) {
            var m = node("mask", { id: id + "-" + key, maskUnits: "userSpaceOnUse", x: r[0], y: r[1], width: r[2], height: r[3] }, defs);
            m.style.maskType = "alpha";
            node("image", { href: "/img/2DModels/MOUSE/" + file, x: r[0], y: r[1], width: r[2], height: r[3], preserveAspectRatio: "none" }, m);
        }
        function layer(key, r, cls) {
            return node("rect", { "class": cls, x: r[0], y: r[1], width: r[2], height: r[3], mask: "url(#" + id + "-" + key + ")" }, svg);
        }

        ART.layers.forEach(function (l) {
            mask(l[0], l[1], l[2]);
            p[l[0]] = layer(l[0], l[2], l[0] === "body" ? "dm-shell" : l[0] === "wheel" ? "dm-wheel" : "dm-button");
        });
        p.body.setAttribute("fill", "url(#" + id + "-shell)");
        // The hover washes, hidden until asked for (154-168).
        if (picks) ART.layers.slice(1).forEach(function (l) {
            p.wash[l[0]] = layer(l[0], l[2], "dm-wash");
            p.wash[l[0]].style.display = "none";
        });

        // WPF draws a shape's stroke inside its bounds, so the ring's line of
        // 1.2 is drawn half of it in.
        var half = ART.MOVE / 2;
        p.ring = node("circle", { "class": "dm-ring", cx: ART.CX, cy: ART.CY, r: half - 0.6, "stroke-width": 1.2 }, svg);
        [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (d) {
            node("line", { "class": "dm-tick", x1: ART.CX + d[0] * half * 0.76, y1: ART.CY + d[1] * half * 0.76,
                x2: ART.CX + d[0] * half * 0.98, y2: ART.CY + d[1] * half * 0.98, "stroke-width": 1.1 }, svg);
        });
        p.dot = node("circle", { "class": "dm-dot", cx: ART.CX, cy: ART.CY, r: 5 }, svg);

        // The arrows lie on the wheel, so they stand over its shape (236-240).
        if (picks) Object.keys(HITS).forEach(function (key) { p.hit[key] = node("path", { "class": "dm-hit", d: HITS[key] }, svg); });
        var wt = ART.WHEEL_TOP, wb = ART.WHEEL_BOTTOM;
        p.up = node("polygon", { "class": "dm-arrow", points: points([[ART.CX, wt + 5], [ART.CX - 4.5, wt + 12], [ART.CX + 4.5, wt + 12]]) }, svg);
        p.down = node("polygon", { "class": "dm-arrow", points: points([[ART.CX, wb - 5], [ART.CX - 4.5, wb - 12], [ART.CX + 4.5, wb - 12]]) }, svg);

        p.over = node("g", {}, svg);
        var whole = [0, 0, ART.W, ART.H];
        mask("line", "mouse_line.png", whole);
        layer("line", whole, "dm-line");
        return p;
    }

    global.BoxMouseGlyph = { art: ART, build: build };
})(window);
