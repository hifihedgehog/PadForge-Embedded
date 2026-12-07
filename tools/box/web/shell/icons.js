// The drawings the shell and the pages share: PadForge's own line icons
// and shapes (bb59658c8), and the type icons of the seven controller types.
//
//   Line icons: PadForge.App/Resources/Shell.xaml 15-59, each on a 24 by 24
//   grid, drawn as Controls/DecorativeIcons.cs 42-112 draws them (a round
//   stroke whose width is on the grid).
//   The flame: FlameOuterGeometry, App.xaml 270, from Material Design Icons
//   "fire" (Apache-2.0).
//   Nintendo: SwitchSvgPath, Common/ControllerIcons.cs 17-22, from
//   Gamepad-Asset-Pack (MIT).
//   Extended: ExtendedSvgPath, Common/ControllerIcons.cs 13-15, Jam Icons
//   "joystick-f" (MIT).
//   The stick: ZackslyStickGeometry, Resources/ControllerIcons.xaml 27-42,
//   after Zacksly (CC BY 3.0).
//   Xbox, PlayStation, Keyboard + Mouse, MIDI and VR: PadForge draws the
//   first two from SVG Repo logos whose license is not stated and the other
//   three from Segoe MDL2 Assets, which cannot ship. Fluent UI System Icons
//   (MIT, controls/symbols.js) stand in for all five.
(function (global) {
    "use strict";

    var NS = "http://www.w3.org/2000/svg";

    var LINES = {
        home: "M4 11.5 L12 5 l8 6.5 V19 a1 1 0 0 1 -1 1 h-4.5 v-5.5 h-5 V20 H5 a1 1 0 0 1 -1 -1 z",
        devices: "M7 8 h10 a4.5 4.5 0 0 1 4.4 3.6 l0.9 4.6 a2.4 2.4 0 0 1 -4.2 2 L16.5 16 h-9 l-1.6 2.2 a2.4 2.4 0 0 1 -4.2 -2 l0.9 -4.6 A4.5 4.5 0 0 1 7 8 z M8 10.5 v3 M6.5 12 h3",
        profiles: "M12 4 l8 4 l-8 4 l-8 -4 z M4 12 l8 4 l8 -4 M4 16 l8 4 l8 -4",
        extras: "M5.5 4 h3.5 a1.5 1.5 0 0 1 1.5 1.5 v3.5 a1.5 1.5 0 0 1 -1.5 1.5 h-3.5 a1.5 1.5 0 0 1 -1.5 -1.5 v-3.5 a1.5 1.5 0 0 1 1.5 -1.5 z M15 4 h3.5 a1.5 1.5 0 0 1 1.5 1.5 v3.5 a1.5 1.5 0 0 1 -1.5 1.5 h-3.5 a1.5 1.5 0 0 1 -1.5 -1.5 v-3.5 a1.5 1.5 0 0 1 1.5 -1.5 z M5.5 13.5 h3.5 a1.5 1.5 0 0 1 1.5 1.5 v3.5 a1.5 1.5 0 0 1 -1.5 1.5 h-3.5 a1.5 1.5 0 0 1 -1.5 -1.5 v-3.5 a1.5 1.5 0 0 1 1.5 -1.5 z M16.75 14 v5.5 M14 16.75 h5.5",
        settings: "M4 7 h8 M18 7 h2 M4 12 h2 M12 12 h8 M4 17 h10 M13 7 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M7 12 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M15 17 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0",
        about: "M3.5 12 a8.5 8.5 0 1 0 17 0 a8.5 8.5 0 1 0 -17 0 M12 11 v5 M12 8 h0.01",
        plus: "M12 5 v14 M5 12 h14",
        close: "M6 6 L18 18 M18 6 L6 18",
        bluetooth: "M7 7 L17 17 L12 22 V2 L17 7 L7 17",
        search: "M5 11 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M16 16 l4 4",
        // The controller page's sections (Shell.xaml 39-47).
        sectionButtons: "M3.5 12 a8.5 8.5 0 1 0 17 0 a8.5 8.5 0 1 0 -17 0 M9.5 15.5 L12 8.5 l2.5 7 M10.4 13.4 h3.2",
        sectionRumble: "M10 5 h4 a2 2 0 0 1 2 2 v10 a2 2 0 0 1 -2 2 h-4 a2 2 0 0 1 -2 -2 v-10 a2 2 0 0 1 2 -2 z M4.5 9 v6 M2 10.5 v3 M19.5 9 v6 M22 10.5 v3",
        sectionMotion: "M20 12 a8 8 0 1 1 -2.6 -5.9 M20 4 v4 h-4",
        sectionLights: "M9.5 18 h5 M10.5 21 h3 M12 3 a6 6 0 0 0 -3.5 10.9 c0.6 0.5 1 1.2 1 2 V16 h5 v-0.1 c0 -0.8 0.4 -1.5 1 -2 A6 6 0 0 0 12 3 z",
        sectionMacros: "M13 3 L5 13.5 h5.5 L10 21 l8.5 -11 H13 z"
    };

    // The stick whole (ControllerIcons.xaml 27-42): the outer ring of
    // Zacksly's "Xbox Series Button Icons and Controls" stick (CC BY 3.0,
    // https://zacksly.itch.io/xbox-series-button-icons-and-controls) around
    // a plain disc, filled with the nonzero rule. Sticks & Triggers wears it.
    var STICK = "M256,83A173,173,0,1,0,429,256,173,173,0,0,0,256,83Zm0,294.29A121.25,121.25,0,1,1,377.25,256,121.38,121.38,0,0,1,256,377.25Z"
        + " M256,152.93 A103.07,103.07,0,1,1,256,359.06 A103.07,103.07,0,1,1,256,152.93 Z";

    var FLAME = "M17.66 11.2C17.43 10.9 17.15 10.64 16.89 10.38C16.22 9.78 15.46 9.35 14.82 8.72C13.33 7.26 13 4.85 13.95 3C13 3.23 12.17 3.75 11.46 4.32C8.87 6.4 7.85 10.07 9.07 13.22C9.11 13.32 9.15 13.42 9.15 13.55C9.15 13.77 9 13.97 8.8 14.05C8.57 14.15 8.33 14.09 8.14 13.93C8.08 13.88 8.04 13.83 8 13.76C6.87 12.33 6.69 10.28 7.45 8.64C5.78 10 4.87 12.3 5 14.47C5.06 14.97 5.12 15.47 5.29 15.97C5.43 16.57 5.7 17.17 6 17.7C7.08 19.43 8.95 20.67 10.96 20.92C13.1 21.19 15.39 20.8 17.03 19.32C18.86 17.66 19.5 15 18.56 12.72L18.43 12.46C18.22 12 17.66 11.2 17.66 11.2M14.5 17.5C14.22 17.74 13.76 18 13.4 18.1C12.28 18.5 11.16 17.94 10.5 17.28C11.69 17 12.4 16.12 12.61 15.23C12.78 14.43 12.46 13.77 12.33 13C12.21 12.26 12.23 11.63 12.5 10.94C12.69 11.32 12.89 11.7 13.13 12C13.9 13 15.11 13.44 15.37 14.8C15.41 14.94 15.43 15.08 15.43 15.23C15.46 16.05 15.1 16.95 14.5 17.5Z";

    var SWITCH = "M 21.661,0 C 20.071,0 18.746,0.02 18.726,0.046 C 18.699,0.066 18.679,7.248 18.679,16.007 C 18.679,30.458 18.686,31.922 18.785,31.962 C 18.964,32.028 24.106,32.001 24.742,31.935 C 27.432,31.63 29.804,29.994 31.096,27.562 C 31.261,27.251 31.48,26.727 31.592,26.403 C 32.01,25.157 31.997,25.488 31.997,15.968 C 31.997,8.368 31.983,7.235 31.891,6.751 C 31.235,3.3 28.604,0.696 25.146,0.099 C 24.682,0.02 23.966,0 21.661,0 L 21.661,0 M 13.635,0.006 C 13.077,0.004 12.342,0.005 11.371,0.007 C 8.218,0.013 7.27,0.033 6.853,0.106 C 3.666,0.676 1.102,3.035 0.293,6.135 C 0.002,7.255 -0.018,7.911 0.015,16.597 C 0.035,24.574 0.042,24.76 0.174,25.376 C 0.91,28.695 3.268,31.061 6.621,31.842 C 7.058,31.942 7.615,31.962 11.199,31.981 C 14.909,32.008 15.294,32.001 15.393,31.902 C 15.492,31.803 15.499,30.524 15.499,16.027 C 15.499,5.281 15.479,0.219 15.433,0.126 C 15.383,0.036 15.307,0.01 13.635,0.006 L 13.635,0.006 M 12.849,2.584 L 12.849,16.007 L 12.849,29.431 L 10.152,29.397 C 7.668,29.371 7.403,29.358 6.906,29.232 C 4.772,28.682 3.189,27.039 2.745,24.899 C 2.599,24.23 2.599,7.745 2.738,7.089 C 3.136,5.228 4.428,3.684 6.17,2.988 C 7.045,2.637 7.449,2.597 10.285,2.591 L 12.849,2.584 M 7.967,6.575 C 7.787,6.577 7.605,6.596 7.423,6.632 C 7.005,6.712 6.369,7.03 6.031,7.328 C 5.335,7.931 4.991,8.785 5.044,9.793 C 5.071,10.316 5.104,10.455 5.316,10.879 C 5.627,11.522 6.097,11.992 6.74,12.31 C 7.184,12.529 7.297,12.555 7.873,12.575 C 8.396,12.595 8.582,12.575 8.933,12.456 C 10.371,11.972 11.239,10.574 10.994,9.143 C 10.74,7.627 9.43,6.557 7.967,6.575 M 25.025,14.374 C 25.283,14.376 25.543,14.41 25.802,14.477 C 26.835,14.748 27.683,15.537 28.028,16.544 C 28.247,17.167 28.24,18.081 28.021,18.651 C 27.617,19.698 26.822,20.433 25.802,20.705 C 24.145,21.135 22.383,20.135 21.899,18.492 C 21.754,17.988 21.76,17.14 21.926,16.623 C 22.345,15.254 23.637,14.361 25.025,14.374 L 25.025,14.374";

    var EXTENDED = "M11.915 15H13V9.874A4.002 4.002 0 0 1 14 2a4 4 0 0 1 1 7.874V15h2a3 3 0 0 1 3 3v4H4v-4a3 3 0 0 1 3-3h.085A1.5 1.5 0 0 1 8.5 14h2a1.5 1.5 0 0 1 1.415 1z";

    // A slot type's icon: PadForge's shape, or a Fluent icon in its
    // place. WPF parses path markup with the even-odd
    // rule, a font's outline with the nonzero one.
    var TYPES = {
        xbox: { symbol: "Games24" },
        playstation: { symbol: "Games24" },
        nintendo: { data: SWITCH, evenOdd: true },
        extended: { data: EXTENDED, evenOdd: true },
        keyboardmouse: { symbol: "Keyboard24" },
        midi: { symbol: "MusicNote224" },
        vr: { symbol: "HeadsetVr24" }
    };

    function svg(size, viewBox, cls) {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", size);
        s.setAttribute("height", size);
        s.setAttribute("viewBox", viewBox);
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        if (cls) s.setAttribute("class", cls);
        return s;
    }

    function path(d, evenOdd) {
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d);
        if (evenOdd) p.setAttribute("fill-rule", "evenodd");
        return p;
    }

    // A line icon at size, its stroke width on the 24 grid.
    function line(name, size, strokeWidth) {
        var s = svg(size || 18, "0 0 24 24", "stroke-icon");
        s.setAttribute("stroke-width", strokeWidth == null ? 1.7 : strokeWidth);
        s.appendChild(path(LINES[name] || name));
        return s;
    }

    // A geometry's bounds, as WPF's Stretch="Uniform" measures them: the
    // shape's own extent, not a view box. Measured once in a hidden drawing.
    var bounds = {};
    var meter = null;
    function boundsOf(d) {
        if (bounds[d]) return bounds[d];
        if (!meter) {
            meter = svg(0, "0 0 1 1");
            meter.setAttribute("style", "position:absolute;width:0;height:0;visibility:hidden;overflow:hidden");
            document.body.appendChild(meter);
        }
        var p = path(d);
        meter.appendChild(p);
        var b = p.getBBox();
        meter.removeChild(p);
        return (bounds[d] = { x: b.x, y: b.y, w: b.width, h: b.height });
    }

    // A filled shape stretched uniformly into size by size, centered. A
    // stroke, when given, keeps its width in pixels, as a WPF Shape's does,
    // and the shape shrinks by it so the stroke stays inside the box.
    function shape(d, size, opts) {
        opts = opts || {};
        var b = boundsOf(d);
        var stroke = opts.stroke || 0;
        var span = Math.max(b.w, b.h) || 1;
        var inner = Math.max(size - stroke, 1);
        var pad = stroke / 2 * span / inner;
        var side = span + 2 * pad;
        var x = b.x - pad - (span - b.w) / 2, y = b.y - pad - (span - b.h) / 2;
        var s = svg(size, [x, y, side, side].join(" "), "shape-icon" + (opts.cls ? " " + opts.cls : ""));
        var p = path(d, opts.evenOdd);
        if (stroke) {
            p.setAttribute("stroke-width", stroke);
            p.setAttribute("vector-effect", "non-scaling-stroke");
        }
        s.appendChild(p);
        return s;
    }

    // The flame at size: lit, cooling or cold (MainWindow.xaml.cs 4123-4144).
    // The cold outline's width differs by place: 1.1 on a pill, 1.2 on the
    // engine's ring and the page's power pill.
    function flame(size, heat, coldStroke) {
        var cls = "flame" + (heat === "lit" ? " lit" : heat === "cooling" ? " cooling" : "");
        return shape(FLAME, size, { evenOdd: true, stroke: heat === "lit" || heat === "cooling" ? 0 : (coldStroke || 1.2), cls: cls });
    }

    // A slot type's icon fitted into size.
    function type(slotType, size) {
        var t = TYPES[slotType];
        if (!t) return svg(size, "0 0 1 1", "shape-icon");
        if (t.symbol) return shape(global.BoxSymbols.regular[t.symbol], size);
        return shape(t.data, size, { evenOdd: t.evenOdd });
    }

    global.BoxIcons = { line: line, shape: shape, flame: flame, type: type, LINES: LINES, STICK: STICK };
})(window);
