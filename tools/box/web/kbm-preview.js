// PadForge's picture of a Keyboard + Mouse slot, KBMPreviewView
// (PadForge.App/Views/KBMPreviewView.xaml and .xaml.cs, read at bb59658c8,
// the lines named here): the slot's keyboard as its board, with the lock
// lights where it has them, over its mouse. What the slot sends lights, and a
// click on a control asks to record for its row.
//
// Where the keys go, their legends and what each half can send are the box's
// (KbmPicture on the pad, model/KbmPicture.cs in the core branch), since
// PadForge's own lines work them out there. This file draws them as AddKey
// and BuildLedStrip do (422-545), the mouse as MouseGlyph does
// (mouse-glyph.js), and paints as OnRendering does (909-1049).
//
// The XAML gives the keyboard three parts of the height and the mouse two,
// each scaled to fit its room (KBMPreviewView.xaml 10-31). The styles are in
// kbm-preview.css.
(function (global) {
    "use strict";

    var NS = "http://www.w3.org/2000/svg";

    // A key's corner, the room its legend keeps clear at each side and the
    // legend's size (315-318, 434, 476). The note under a board starts 2
    // under it and takes 18 (404-419).
    var CORNER = 3, LEGEND_ROOM = 2, LEGEND = 8, NOTE_ROOM = 18, NOTE_GAP = 2;
    // The lock lights (491-520): a dot of 6, 4 down, its mark 8 to the right
    // and 2 down, and a room of 20 by 12 for the pointer, 3 to the left of
    // the dot and 1 down.
    var LIGHT = { size: 6, y: 4, markX: 8, markY: 2, hitX: -3, hitY: 1, hitW: 20, hitH: 12 };
    // The record flash's turn (838).
    var FLASH_MS = 400;
    // The mouse's buttons in the engine's order: left, right, the wheel,
    // upper side and lower side (639-645).
    var BUTTONS = ["lmb", "rmb", "wheel", "x1", "x2"];
    // The movement ring's targets by the way its arrow points, in degrees
    // from up (656-662, 879-884).
    var MOVES = { KbmMouseY: 0, KbmMouseX: 90, KbmMouseYNeg: 180, KbmMouseXNeg: 270 };

    var made = 0;

    function node(tag, attrs, parent) {
        var e = document.createElementNS(NS, tag);
        for (var k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }
    function points(list) { return list.map(function (p) { return p.join(","); }).join(" "); }

    // An element's tooltip, read when the pointer comes to it, so that it
    // names its row as the table does then.
    function tip(e, text) {
        e.addEventListener("pointerenter", function () {
            var t = e.querySelector("title") || node("title", {}, e), now = text() || "";
            if (t.textContent !== now) t.textContent = now;
        });
    }

    function glow(e, id) {
        if (e.kbmGlow === id) return;
        e.kbmGlow = id;
        if (id) e.setAttribute("filter", "url(#" + id + ")");
        else e.removeAttribute("filter");
    }

    // picture is the pad's KbmPicture ({ Board, Mouse, KeyboardShown,
    // MouseShown }). opts is { name, labelOf(target) for a row's name or null,
    // words: { movement, up, down, left, right } }. The view it hands back
    // takes the picture's Shown in apply, the row that records in flash, and
    // answers where a control is drawn in pickBounds. onRecordRequested hears
    // of the target a click asks for.
    function create(host, picture, opts) {
        made++;
        var board = picture.Board, has = picture.Mouse || {};
        var root = document.createElement("div");
        root.className = "kbm-view";
        root.dir = "ltr";
        root.setAttribute("role", "img");
        root.setAttribute("aria-label", opts.name);
        host.appendChild(root);

        var flashing = null, on = false, timer = 0, shown = null, painted = null;
        var keys = [], lights = [], mouse = null;

        var view = {
            el: root,
            onRecordRequested: null,
            apply: function (s) { shown = s || null; paint(); },
            // UpdateFlashTarget (823-842).
            flash: function (target) {
                var next = target ? String(target) : null;
                if (next === flashing) return;
                if (timer) { global.clearInterval(timer); timer = 0; }
                flashing = next;
                on = !!next;
                if (next) timer = global.setInterval(function () { on = !on; paint(); }, FLASH_MS);
                paint();
            },
            // TryGetPickBounds (237-266), in the host's own pixels. A half
            // that is not drawn, or a control the mouse lacks, has no box.
            pickBounds: function (target) {
                var part = null, round = false;
                keys.forEach(function (k) { if (!part && k.live && k.target === target) part = k.shape; });
                if (!part && mouse) {
                    var b = /^KbmMBtn([0-4])$/.exec(target || "");
                    if (b) part = mouse.hit[BUTTONS[+b[1]]];
                    else if (/^KbmScroll(H?)(Neg)?$/.test(target || "")) part = mouse.hit.wheel;
                    else if (/^KbmMouse/.test(target || "")) { part = mouse.ring; round = true; }
                }
                if (!part) return null;
                var r = part.getBoundingClientRect(), o = host.getBoundingClientRect();
                if (!(r.width > 0)) return null;
                return { x: r.left - o.left, y: r.top - o.top, width: r.width, height: r.height, round: round };
            },
            dispose: function () { view.flash(null); }
        };

        function record(e, target) {
            if (e.button !== 0 || !view.onRecordRequested) return;
            e.stopPropagation();
            view.onRecordRequested(target);
        }
        function rowName(target) { return (opts.labelOf && opts.labelOf(target)) || null; }

        // A half's canvas: scaled to fit its room, and cut at its bounds as
        // ClipToBounds has it, glows included.
        function canvas(cls, width, height) {
            var id = "kbm-" + cls + "-" + made;
            var outer = node("svg", { "class": "kbm-" + cls, viewBox: "0 0 " + width + " " + height, "aria-hidden": "true", focusable: "false" }, root);
            var defs = node("defs", {}, outer);
            node("rect", { x: 0, y: 0, width: width, height: height }, node("clipPath", { id: id + "-clip" }, defs));
            // Glow(12, 0.5) and Glow(8, 0.5) (97-98), as schematic.js draws
            // them.
            global.BoxSchematic.glowFilter(defs, id + "-glow", 4);
            global.BoxSchematic.glowFilter(defs, id + "-glow-small", 8 / 3);
            return { outer: outer, defs: defs, all: node("g", { "clip-path": "url(#" + id + "-clip)" }, outer),
                glow: id + "-glow", small: id + "-glow-small" };
        }

        if (picture.KeyboardShown !== false && board) buildKeyboard();
        if (picture.MouseShown !== false) buildMouse();
        root.classList.toggle("alone", !(picture.KeyboardShown !== false && board) || picture.MouseShown === false);

        function buildKeyboard() {
            var c = canvas("board", board.Width, board.Height);
            (board.Keys || []).forEach(function (k) {
                var g = node("g", { "class": k.Live ? "kbm-key live" : "kbm-key" }, c.all);
                var shape = node("rect", { "class": "kbm-cap", x: k.X, y: k.Y, width: k.Width, height: k.Height, rx: CORNER, ry: CORNER }, g);
                legend(g, k);
                var key = { vk: k.VKey, target: k.Target, live: k.Live === true, shape: shape, glow: c.glow };
                keys.push(key);
                tip(g, function () { return rowName(k.Target) || (k.Symbol ? null : k.Legend); });
                if (!key.live) return;
                // Under the pointer a key has an edge of 1.5 inside it, which
                // WPF draws within the key's bounds, unless a control records
                // (456-464).
                g.addEventListener("pointerenter", function () {
                    if (flashing) return;
                    edge.setAttribute("x", k.X + 0.75);
                    edge.setAttribute("y", k.Y + 0.75);
                    edge.setAttribute("width", k.Width - 1.5);
                    edge.setAttribute("height", k.Height - 1.5);
                    edge.style.display = "";
                });
                g.addEventListener("pointerleave", function () { edge.style.display = "none"; });
                g.addEventListener("click", function (e) { record(e, k.Target); });
            });
            var edge = node("rect", { "class": "kbm-edge", rx: CORNER - 0.75, ry: CORNER - 0.75 }, c.all);
            edge.style.display = "none";
            (board.Lights || []).forEach(function (l, i) { buildLight(c, l, i); });
            if (board.Note) node("text", { "class": "kbm-note", x: 0, y: board.Height - NOTE_ROOM + NOTE_GAP }, c.all).textContent = board.Note;
        }

        // Legend and its Viewbox (441-452, 470-480): the legend at 8, or as
        // small as the key's width less 2 at each side needs. A media key's
        // legend is a glyph of Segoe MDL2 Assets, which cannot ship, and a
        // Fluent icon stands in for it (controls.js, KindIcon).
        function legend(g, k) {
            var room = k.Width - 2 * LEGEND_ROOM, cx = k.X + k.Width / 2, cy = k.Y + k.Height / 2;
            if (k.Symbol) {
                var size = Math.min(LEGEND, room);
                var icon = global.BoxUI.kindIcon(k.Legend, null, size);
                icon.setAttribute("x", cx - size / 2);
                icon.setAttribute("y", cy - size / 2);
                icon.classList.add("kbm-legend");
                g.appendChild(icon);
                return;
            }
            if (!k.Legend) return;
            var t = node("text", { "class": "kbm-legend", x: cx, y: cy }, g);
            t.textContent = k.Legend;
            var wide = t.getComputedTextLength ? t.getComputedTextLength() : 0;
            if (wide > room) t.style.fontSize = LEGEND * room / wide + "px";
        }

        // BuildLedStrip (488-545).
        function buildLight(c, l, i) {
            var r = LIGHT.size / 2, dot = node("circle", { "class": "kbm-light", cx: l.X + r, cy: LIGHT.y + r, r: r }, c.all);
            node("text", { "class": "kbm-mark", x: l.X + LIGHT.markX, y: LIGHT.markY }, c.all).textContent = l.Mark;
            lights.push({ target: l.Target, bit: 1 << i, shape: dot, glow: c.small });
            if (l.Live !== true) { dot.classList.add("shown"); tip(dot, function () { return l.Name; }); return; }
            var hit = node("rect", { "class": "kbm-hit", x: l.X + LIGHT.hitX, y: LIGHT.hitY, width: LIGHT.hitW, height: LIGHT.hitH }, c.all);
            tip(hit, function () { return rowName(l.Target) || l.Name; });
            // A stroke of 1.5 inside the dot (524-533).
            hit.addEventListener("pointerenter", function () {
                if (flashing) return;
                dot.setAttribute("r", r - 0.75);
                dot.classList.add("hover");
            });
            hit.addEventListener("pointerleave", function () {
                dot.setAttribute("r", r);
                dot.classList.remove("hover");
            });
            hit.addEventListener("click", function (e) { record(e, l.Target); });
        }

        // BuildMouseCanvas and ApplyMouseCaps (598-746).
        function buildMouse() {
            var glyph = global.BoxMouseGlyph, art = glyph.art, w = opts.words;
            var c = canvas("mouse", art.W, art.H + 6);
            mouse = glyph.build(c.all, c.defs, true);
            mouse.small = c.small;

            function button(i, present) {
                var key = BUTTONS[i], hit = mouse.hit[key], wash = mouse.wash[key], target = "KbmMBtn" + i;
                // A side button the mouse lacks goes, and any other goes
                // faint, and neither takes a click (697-719).
                if (!present) {
                    if (i > 2) mouse[key].style.display = "none";
                    else if (!(i === 2 && has.Wheel)) mouse[key].style.opacity = 0.3;
                    hit.style.display = "none";
                    return;
                }
                hit.classList.add("live");
                tip(hit, function () { return rowName(target) || target; });
                hit.addEventListener("pointerenter", function () { if (!flashing) wash.style.display = ""; });
                hit.addEventListener("pointerleave", function () { wash.style.display = "none"; });
                hit.addEventListener("click", function (e) { record(e, target); });
            }
            [has.Left, has.Right, has.Middle, has.Back, has.Forward].forEach(function (v, i) { button(i, v !== false); });

            function arrow(e, target, row, word) {
                e.classList.add("live");
                tip(e, function () { return (rowName(row) || row) + " " + word; });
                e.addEventListener("pointerenter", function () { if (!flashing) e.classList.add("hover"); });
                e.addEventListener("pointerleave", function () { e.classList.remove("hover"); });
                e.addEventListener("click", function (ev) { record(ev, target); });
            }
            if (has.Wheel !== false) {
                arrow(mouse.up, "KbmScroll", "KbmScroll", w.up);
                arrow(mouse.down, "KbmScrollNeg", "KbmScroll", w.down);
            } else mouse.up.style.display = mouse.down.style.display = "none";
            // A mouse whose wheel tilts has an arrow at each side of it,
            // between the other two and over the line-work (721-745).
            if (has.Pan !== false) {
                var box = art.layers.filter(function (l) { return l[0] === "wheel"; })[0][2];
                var cy = (art.WHEEL_TOP + art.WHEEL_BOTTOM) / 2, x0 = box[0] + 3, x1 = box[0] + box[2] - 3;
                mouse.left = node("polygon", { "class": "dm-arrow", points: points([[x0, cy], [x0 + 7, cy - 4.5], [x0 + 7, cy + 4.5]]) }, c.all);
                mouse.right = node("polygon", { "class": "dm-arrow", points: points([[x1, cy], [x1 - 7, cy - 4.5], [x1 - 7, cy + 4.5]]) }, c.all);
                arrow(mouse.left, "KbmScrollHNeg", "KbmScrollH", w.left);
                arrow(mouse.right, "KbmScrollH", "KbmScrollH", w.right);
            }

            // The movement ring (615-634, 656-683): its line and an arrow
            // for the quarter under the pointer, which is what a click
            // records. The ring's line is 1.2 at first and 1.5 once the
            // pointer or a flash has left it.
            var half = art.MOVE / 2, tall = art.MOVE * 0.35;
            mouse.arrow = node("polygon", { "class": "kbm-way", points: points([[art.CX, art.CY - tall], [art.CX - 6, art.CY - tall * 0.5],
                [art.CX + 6, art.CY - tall * 0.5]]) }, mouse.over);
            mouse.arrow.style.display = "none";
            mouse.ringAt = function (line, cls) {
                mouse.ring.setAttribute("r", half - line / 2);
                mouse.ring.setAttribute("stroke-width", line);
                mouse.ring.classList.toggle("hover", cls === "hover");
                mouse.ring.classList.toggle("flash", cls === "flash");
            };
            mouse.point = function (target, cls) {
                mouse.arrow.style.display = target ? "" : "none";
                if (!target) return;
                mouse.arrow.classList.toggle("flash", cls === "flash");
                mouse.arrow.setAttribute("transform", "rotate(" + (MOVES[target] || 0) + " " + art.CX + " " + art.CY + ")");
            };
            mouse.ring.classList.add("live");
            tip(mouse.ring, function () { return w.movement; });
            mouse.ring.addEventListener("pointermove", function (e) {
                if (flashing) return;
                mouse.ringAt(2.5, "hover");
                mouse.point(moveAt(e), "hover");
            });
            mouse.ring.addEventListener("pointerleave", function () {
                if (flashing) return;
                mouse.ringAt(1.5, "");
                mouse.point(null);
            });
            mouse.ring.addEventListener("click", function (e) { record(e, moveAt(e)); });
        }

        // MoveTargetAt (760-766): up and down are the mouse's Y and its
        // negative, as the screen's Y runs down.
        function moveAt(e) {
            var r = mouse.ring.getBoundingClientRect();
            var x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
            return Math.abs(x) >= Math.abs(y) ? (x >= 0 ? "KbmMouseX" : "KbmMouseXNeg") : (y >= 0 ? "KbmMouseYNeg" : "KbmMouseY");
        }

        // A part's fill: the flash's while it records and the flash is on
        // (844-907), else the accent while the slot sends it (932-1048).
        function fill(e, lit, flash) {
            e.classList.toggle("flash", flash);
            e.classList.toggle("on", lit && !flash);
        }

        function paint() {
            var s = shown || {}, now = on ? flashing : null, down = s.Keys || [];
            // The pointer moves on most frames, and the keys on few.
            var mark = now + "|" + down.join(",");
            if (mark !== painted) {
                painted = mark;
                keys.forEach(function (k) {
                    var flash = now !== null && k.live && k.target === now, lit = k.live && down.indexOf(k.vk) >= 0;
                    fill(k.shape, lit, flash);
                    glow(k.shape, lit && !flash ? k.glow : null);
                });
            }
            // Lit from the LED report the computer last sent, and none
            // before it sends one (932-946). A light flashes with its key.
            lights.forEach(function (l) {
                var flash = now !== null && l.target === now, lit = s.Lights >= 0 && (s.Lights & l.bit) !== 0;
                fill(l.shape, lit, flash);
                glow(l.shape, lit && !flash ? l.glow : null);
            });
            if (!mouse) return;
            var buttons = s.Buttons || 0, scrolls = now !== null && now.indexOf("KbmScroll") === 0;
            BUTTONS.forEach(function (key, i) {
                fill(mouse[key], (buttons & (1 << i)) !== 0, now === "KbmMBtn" + i || (i === 2 && scrolls));
            });
            // The dot, while no direction records (990-1031).
            var moves = flashing !== null && flashing.indexOf("KbmMouse") === 0, art = global.BoxMouseGlyph.art;
            if (!moves) {
                var x = s.X || 0, y = s.Y || 0, reach = art.MOVE / 2 - 8, moving = x !== 0 || y !== 0;
                mouse.dot.setAttribute("cx", art.CX + x * reach);
                mouse.dot.setAttribute("cy", art.CY - y * reach);
                fill(mouse.dot, moving, false);
                glow(mouse.dot, moving ? mouse.small : null);
                if (mouse.marked) { mouse.marked = false; mouse.ringAt(1.5, ""); mouse.point(null); }
            } else {
                mouse.marked = true;
                mouse.ringAt(on ? 2.5 : 1.5, on ? "flash" : "");
                mouse.point(on ? flashing : null, "flash");
            }
            [[mouse.up, s.Scroll > 0, "KbmScroll"], [mouse.down, s.Scroll < 0, "KbmScrollNeg"],
                [mouse.left, s.Tilt < 0, "KbmScrollHNeg"], [mouse.right, s.Tilt > 0, "KbmScrollH"]].forEach(function (a) {
                if (!a[0]) return;
                // While one direction records, the others stand still
                // (1033-1048).
                var still = flashing !== null && flashing.indexOf("KbmScroll") === 0;
                fill(a[0], a[1] === true && !still, now === a[2]);
                glow(a[0], a[1] === true && !still ? mouse.small : null);
            });
        }

        view.apply(null);
        return view;
    }

    global.BoxKbmPreview = { create: create };
})(window);
