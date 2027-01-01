// The controls of PadForge's 2D view, ControllerModel2DView
// (PadForge.App/Views/ControllerModel2DView.xaml.cs, read at bb59658c8, the
// lines named here), over the drawing PadForgeLayoutView makes
// (js/layout_view.js). A click on a control asks to record for its row. The
// control under the pointer shows its press art faintly, a stick the part a
// click would take, and the one whose row records flashes. A touchpad shows
// its click and the fingers on it.
//
// Where a control takes a click is its overlay's outline, which the box
// gives (GET /api/hits, model/WebLayouts.cs), or its whole box without one.
// Everything here is drawn in the drawing's own units.
(function (global) {
    "use strict";

    var NS = "http://www.w3.org/2000/svg";

    // The record flash's turn (1119), the strength of what the pointer shows
    // and of a stick's part (561, 992, 1018), the middle of a stick, which is
    // its click (950, 1057, 1141), and a finger's dot (643-662).
    var FLASH_MS = 400, FAINT = 0.4, CENTER = 0.3, DOT = 22, DOT_LINE = 1.5;
    var FINGERS = ["#FF6600", "#0066FF"], FINGER_FILL = 0.8;
    var NO_PULL = "inset(100% 0 0 0)";

    var made = 0;

    function node(tag, attrs, parent) {
        var e = document.createElementNS(NS, tag);
        for (var k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }
    function hasArt(ov) { return !!ov && !!ov.image && !/\/$/.test(ov.image); }
    function show(e, on) { e.style.display = on ? "" : "none"; }

    // BuildHitGeometry (727-753): the outline's polygons, points from 0 to 1
    // over the overlay's box, one under three points passed over. Returns
    // the path and its bounds, or the whole box for an overlay without one.
    function outline(ov, text) {
        var d = "", box = null;
        String(text || "").split(";").forEach(function (poly) {
            var pts = poly.split(" ").map(function (t) {
                var p = t.split(",");
                return [ov.x + p[0] * ov.w, ov.y + p[1] * ov.h];
            });
            if (pts.length < 3) return;
            d += "M" + pts.map(function (p) { return p.join(" "); }).join("L") + "Z";
            pts.forEach(function (p) {
                box = box || { l: p[0], t: p[1], r: p[0], b: p[1] };
                box.l = Math.min(box.l, p[0]);
                box.t = Math.min(box.t, p[1]);
                box.r = Math.max(box.r, p[0]);
                box.b = Math.max(box.b, p[1]);
            });
        });
        if (!box) {
            box = { l: ov.x, t: ov.y, r: ov.x + ov.w, b: ov.y + ov.h };
            d = "M" + box.l + " " + box.t + "H" + box.r + "V" + box.b + "H" + box.l + "Z";
        }
        return { d: d, bounds: { x: box.l, y: box.t, w: box.r - box.l, h: box.b - box.t } };
    }

    // The part of a stick's cap that a click takes (1056-1085, 1137-1169):
    // the middle, or a half of the cap without the middle.
    function part(ov, way) {
        var rx = ov.w / 2, ry = ov.h / 2, cx = ov.x + rx, cy = ov.y + ry, ix = rx * CENTER, iy = ry * CENTER;
        function arc(ax, ay, sweep, x, y) { return "A" + ax + " " + ay + " 0 0 " + sweep + " " + x + " " + y; }
        if (way === "middle")
            return "M" + cx + " " + (cy - iy) + arc(ix, iy, 1, cx, cy + iy) + arc(ix, iy, 1, cx, cy - iy) + "Z";
        // From one end of the half's straight side round the cap to the
        // other, and back round the middle.
        var s = way === "right" || way === "down" ? 1 : -1, across = way === "left" || way === "right";
        var a = across ? [cx, cy - ry * s] : [cx + rx * s, cy], b = across ? [cx, cy + ry * s] : [cx - rx * s, cy];
        var c = across ? [cx, cy + iy * s] : [cx - ix * s, cy], e = across ? [cx, cy - iy * s] : [cx + ix * s, cy];
        return "M" + a.join(" ") + arc(rx, ry, 1, b[0], b[1]) + "L" + c.join(" ") + arc(ix, iy, 0, e[0], e[1]) + "Z";
    }

    // PadTouchArea (Models2D/PadTouchArea.cs): the area a touchpad's click
    // art encloses, whatever its shape, found by flooding the clear pixels in
    // from the art's edge. Returns what pulls a point of 0 to 1 onto the pad,
    // along the line to the pad's middle, or null for no art or none
    // enclosed.
    function touchArea(img) {
        var w = img.naturalWidth, h = img.naturalHeight;
        if (w < 3 || h < 3 || w * h > 4000000) return null;
        var canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        var g = canvas.getContext("2d");
        g.drawImage(img, 0, 0);
        var px = g.getImageData(0, 0, w, h).data;
        var open = new Uint8Array(w * h), stack = [], x, y, i;
        function seed(k) {
            if (!open[k] && px[k * 4 + 3] <= 24) { open[k] = 1; stack.push(k); }
        }
        for (x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
        for (y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
        while (stack.length) {
            i = stack.pop();
            x = i % w;
            y = (i - x) / w;
            if (x > 0) seed(i - 1);
            if (x < w - 1) seed(i + 1);
            if (y > 0) seed(i - w);
            if (y < h - 1) seed(i + w);
        }
        var n = 0, sx = 0, sy = 0;
        for (i = 0; i < open.length; i++) {
            if (open[i]) continue;
            n++;
            sx += i % w;
            sy += Math.floor(i / w);
        }
        if (!n) return null;
        var cx = sx / n, cy = sy / n;
        function on(px1, py1) {
            var a = Math.round(px1), b = Math.round(py1);
            return a >= 0 && b >= 0 && a < w && b < h && !open[b * w + a];
        }
        return function (u, v) {
            var px1 = u * (w - 1), py1 = v * (h - 1);
            if (on(px1, py1)) return { x: u, y: v };
            var lo = 0, hi = 1;
            for (var k = 0; k < 16; k++) {
                var m = (lo + hi) / 2;
                if (on(cx + (px1 - cx) * m, cy + (py1 - cy) * m)) lo = m; else hi = m;
            }
            return { x: (cx + (px1 - cx) * lo) / (w - 1), y: (cy + (py1 - cy) * lo) / (h - 1) };
        };
    }

    // FingerPoint (Views/ControllerModel2DView.xaml.cs) and PadFrame.At
    // (Models2D/PadFrame.cs): the drawing's point a finger's reading, 0 to 1
    // from the pad's left and top, stands for. A reading runs along the pad's
    // own edges. A pad that lies at an angle has a frame, its middle, its size
    // along those edges and its turn clockwise in degrees. Every other pad's
    // edges are its box's. The point is pulled onto the touch area, where the
    // pad's art gave one.
    function fingerAt(pad, area, f) {
        var at = { x: f.x, y: f.y }, frame = pad.frame;
        if (frame) {
            var turn = frame.angle * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
            var across = (f.x - 0.5) * frame.w, down = (f.y - 0.5) * frame.h;
            at = { x: (frame.cx + across * cos - down * sin - pad.x) / pad.w, y: (frame.cy + across * sin + down * cos - pad.y) / pad.h };
        }
        if (area) at = area(at.x, at.y);
        return { x: pad.x + at.x * pad.w, y: pad.y + at.y * pad.h };
    }

    // Which ring a stick's axes and its button are drawn as
    // (ResolveFlashTarget, 1125-1132), and whether a target is one of a
    // stick's (1134-1135).
    function drawnAs(target) {
        if (target.indexOf("LeftThumbAxis") >= 0 || target === "LeftThumbButton") return "LeftThumbRing";
        if (target.indexOf("RightThumbAxis") >= 0 || target === "RightThumbButton") return "RightThumbRing";
        return target;
    }
    function ofStick(target) {
        return target.indexOf("ThumbAxis") >= 0 || target === "LeftThumbButton" || target === "RightThumbButton";
    }
    // A stick target's part (GetStickQuadrantClip, 1137-1169).
    function wayOf(target) {
        if (target === "LeftThumbButton" || target === "RightThumbButton") return "middle";
        var neg = /Neg$/.test(target);
        return target.indexOf("AxisX") >= 0 ? (neg ? "left" : "right") : (neg ? "up" : "down");
    }

    // The controls over a drawing. host is the picture's box, whose pixels
    // pickBounds counts in, box the drawing's, drawing what
    // PadForgeLayoutView.draw returned and hits the box's answer, or null.
    // how.profileId() is the slot's preset, by which a raw row's name is read,
    // and how.repaint() paints the drawing's live state again.
    function create(host, box, drawing, hits, how) {
        var layout = drawing.layout, art = drawing.overlays, id = ++made;
        var all = Array.isArray(layout.overlays) ? layout.overlays : [];
        var paths = (hits && hits.paths) || {};
        var byName = {}, bounds = {}, caps = {}, clicks = {}, areas = {}, dots = [];
        var hover = null, flashing = null, recording = null, flashOn = false, timer = 0;

        var svg = node("svg", { "class": "flat-picks", viewBox: "0 0 " + layout.baseWidth + " " + layout.baseHeight,
            preserveAspectRatio: "none", "aria-hidden": "true" }, box);
        var defs = node("defs", {}, svg);
        function layer(href, ov, cls) {
            var e = node("image", { "class": cls, x: ov.x, y: ov.y, width: ov.w, height: ov.h,
                preserveAspectRatio: "none", href: "/img/" + href }, svg);
            show(e, false);
            return e;
        }

        all.forEach(function (ov) { byName[ov.target] = ov; });

        // The two pads of a layout, or its one for both fingers, each pad's
        // click by the layouts' own naming, and its touch area by that
        // click's art (496-537).
        var pads = all.filter(function (ov) { return ov.type === "touchpad"; });
        var single = pads.filter(function (p) { return p.target !== "LeftTouchpad" && p.target !== "RightTouchpad"; }).pop() || null;
        var fingers = [byName.LeftTouchpad || single, byName.RightTouchpad || single];
        pads.forEach(function (pad) {
            var want = pad.target === "Touchpad" ? "TouchpadClick" : pad.target + "Click", c = byName[want];
            if (!c) return;
            clicks[pad.target] = want;
            if (!hasArt(c)) return;
            var img = new Image();
            img.onload = function () { areas[pad.target] = touchArea(img); };
            img.src = "/img/" + c.image;
        });

        // A stick's cap, of which a part shows (550-566). It lies on the
        // cap, so it moves with it (lean).
        all.forEach(function (ov) {
            if (ov.type !== "stickClick" || !hasArt(ov)) return;
            var clip = "flat-clip-" + id + "-" + ov.target;
            var shape = node("path", {}, node("clipPath", { id: clip }, defs));
            var img = layer(ov.image, ov, "flat-cap");
            img.setAttribute("clip-path", "url(#" + clip + ")");
            img.setAttribute("opacity", FAINT);
            caps[ov.target === "LeftThumbButton" ? "LeftThumbRing" : "RightThumbRing"] = {
                aim: function (way) { shape.setAttribute("d", part(ov, way)); },
                show: function (on) { show(img, on); },
                move: function (x, y) { img.setAttribute("transform", "translate(" + x + " " + y + ")"); }
            };
        });

        // The click of a drawing with one touchpad, and the fingers' dots
        // (BuildTouchpadPreview, 615-668).
        var press = fingers[0] && hits && hits.touchpad ? layer(hits.touchpad, byName.TouchpadClick || single || fingers[0], "flat-press") : null;
        if (fingers[0]) FINGERS.forEach(function (color) {
            var dot = node("circle", { "class": "flat-finger", r: DOT / 2 - DOT_LINE / 2, fill: color, "fill-opacity": FINGER_FILL,
                "stroke-width": DOT_LINE }, svg);
            show(dot, false);
            dots.push(dot);
        });
        function pressShows(strength) {
            show(press, strength > 0);
            press.setAttribute("opacity", strength);
        }

        // The hit areas, over everything (445-482).
        all.forEach(function (ov) {
            if (ov.type === "stickClick" || ov.type === "triggerBase" || ov.type === "decal") return;
            var traced = outline(ov, paths[ov.target]);
            bounds[ov.target] = traced.bounds;
            var shape = node("path", { "class": "flat-pick", "data-target": ov.target, d: traced.d }, svg);
            shape.addEventListener("pointerenter", function () { enter(ov); });
            shape.addEventListener("pointerleave", function () { leave(ov); });
            if (ov.type === "stickRing") shape.addEventListener("pointermove", function (e) { aim(ov, e); });
            shape.addEventListener("click", function (e) {
                if (e.button !== 0 || !view.onRecordRequested) return;
                e.stopPropagation();
                view.onRecordRequested(targetAt(ov, e));
            });
        });

        // The pointer's place from the middle of an overlay's box.
        function fromMiddle(ov, e) {
            var r = svg.getBoundingClientRect();
            return { dx: (e.clientX - r.left) / r.width * layout.baseWidth - ov.x - ov.w / 2,
                dy: (e.clientY - r.top) / r.height * layout.baseHeight - ov.y - ov.h / 2 };
        }

        // ClickTargetAt and DetermineAxisFromQuadrant (919-960). Down is the
        // positive end of a stick's Y.
        function targetAt(ov, e) {
            if (ov.type === "touchpad") return clicks[ov.target] || "TouchpadClick";
            if (ov.type !== "stickRing") return ov.target;
            var p = fromMiddle(ov, e), stick = ov.target === "LeftThumbRing" ? "LeftThumb" : "RightThumb";
            if (Math.sqrt(p.dx * p.dx + p.dy * p.dy) < Math.min(ov.w, ov.h) / 2 * CENTER) return stick + "Button";
            return Math.abs(p.dx) >= Math.abs(p.dy) ? stick + "AxisX" + (p.dx >= 0 ? "" : "Neg")
                : stick + "AxisY" + (p.dy >= 0 ? "" : "Neg");
        }

        // StickHitArea_MouseMove (1038-1087).
        function aim(ov, e) {
            var cap = caps[ov.target];
            if (!cap) return;
            var p = fromMiddle(ov, e), rx = ov.w / 2, ry = ov.h / 2;
            cap.aim(Math.sqrt(p.dx * p.dx / (rx * rx) + p.dy * p.dy / (ry * ry)) < CENTER ? "middle"
                : Math.abs(p.dx) >= Math.abs(p.dy) ? (p.dx >= 0 ? "right" : "left") : (p.dy >= 0 ? "down" : "up"));
            cap.show(true);
        }

        // A control's press art at this strength, a trigger's whole.
        function light(name, strength) {
            var img = art[name];
            img.style.opacity = String(strength);
            if (byName[name].type === "trigger") img.style.clipPath = "none";
        }

        // Its art at rest: a button's hidden, a trigger's with no pull.
        function rest(name) {
            var img = art[name], kind = byName[name] && byName[name].type;
            if (!img) return;
            img.style.opacity = kind === "trigger" || kind === "stickRing" ? "" : "0";
            if (kind === "trigger") img.style.clipPath = NO_PULL;
        }

        // HitArea_MouseEnter (966-1024): a stick shows nothing until the
        // pointer moves on it, a touchpad its click, or its own side's.
        function enter(ov) {
            if (ov.type === "stickRing" || flashing === ov.target) return;
            if (ov.type === "touchpad" || ov.target === "TouchpadClick") {
                if (press) {
                    hover = ov.target;
                    pressShows(FAINT);
                    return;
                }
                if (art[clicks[ov.target]]) {
                    hover = clicks[ov.target];
                    light(hover, FAINT);
                    return;
                }
            }
            if (!art[ov.target]) return;
            hover = ov.target;
            light(hover, FAINT);
        }

        // HitArea_MouseLeave (1026-1036).
        function leave(ov) {
            if (caps[ov.target]) caps[ov.target].show(false);
            var was = hover;
            hover = null;
            if (was && was !== flashing) rest(was);
            how.repaint();
        }

        // A row's name as the art draws it: a raw row's through the preset's
        // wire (585-589, 1098-1105).
        function named(target) {
            var name = target ? String(target) : null, map = global.BoxNintendoMap;
            if (name && name.indexOf("Raw") === 0) name = map ? map.artRole(map.toPreview(name, how.profileId())) : null;
            return name || null;
        }

        // FlashTick (1171-1226).
        function tick() {
            flashOn = !flashOn;
            var cap = ofStick(recording) && caps[flashing];
            if (cap) {
                cap.aim(wayOf(recording));
                cap.show(flashOn);
            } else if (flashing === "TouchpadClick" && press) {
                pressShows(flashOn ? 1 : 0);
            } else if (art[flashing]) {
                var kind = byName[flashing].type;
                if (kind === "stickRing") art[flashing].style.opacity = flashOn ? "1" : "0.2";
                else if (kind === "trigger" && !flashOn) rest(flashing);
                else light(flashing, flashOn ? 1 : 0);
            }
        }

        // StopFlash (1228-1275).
        function stopFlash() {
            if (timer) global.clearInterval(timer);
            timer = 0;
            var was = flashing;
            flashing = recording = null;
            flashOn = false;
            if (!was) return;
            if (caps[was]) caps[was].show(false);
            if (was === "TouchpadClick" && press) pressShows(0);
            rest(was);
            how.repaint();
        }

        var view = {
            el: svg,
            onRecordRequested: null,
            // Whether the pointer or the flash has this control's art, which
            // the drawing's live state then leaves alone (872-904).
            holds: function (name) { return name === hover || name === flashing; },
            // UpdateFlashTarget (1093-1123).
            flash: function (target) {
                stopFlash();
                recording = named(target);
                if (!recording) return;
                flashing = drawnAs(recording);
                tick();
                timer = global.setInterval(tick, FLASH_MS);
            },
            // UpdateTouchpadPreview and UpdateFingerDot (670-725): the
            // touchpad's click, and each finger pulled onto its pad.
            apply: function (touch) {
                if (press && hover !== "Touchpad" && hover !== "TouchpadClick" && flashing !== "TouchpadClick")
                    pressShows(touch && touch.click ? 1 : 0);
                dots.forEach(function (dot, i) {
                    var pad = fingers[i], f = touch && touch.fingers[i];
                    show(dot, !!pad && !!f && f.down);
                    if (!pad || !f || !f.down) return;
                    var at = fingerAt(pad, areas[pad.target], f);
                    dot.setAttribute("cx", at.x);
                    dot.setAttribute("cy", at.y);
                });
            },
            // Each stick's part where its cap stands, up positive on the
            // wire (_stickTransforms).
            lean: function (pose) {
                var travel = layout.stickMaxTravel || 0;
                if (caps.LeftThumbRing) caps.LeftThumbRing.move(pose.lx * travel, -pose.ly * travel);
                if (caps.RightThumbRing) caps.RightThumbRing.move(pose.rx * travel, -pose.ry * travel);
            },
            // TryGetPickBounds (575-602), in the host's own pixels. A stick is
            // round, and so is a button about as wide as it is tall.
            pickBounds: function (target) {
                var name = named(target);
                if (!name) return null;
                name = name.replace(/Neg$/, "");
                if (!bounds[name]) name = drawnAs(name);
                var b = bounds[name], r = svg.getBoundingClientRect(), o = host.getBoundingClientRect();
                if (!b || !(r.width > 0)) return null;
                var sx = r.width / layout.baseWidth, sy = r.height / layout.baseHeight, kind = byName[name].type, shape = b.w / b.h;
                return { x: r.left - o.left + b.x * sx, y: r.top - o.top + b.y * sy, width: b.w * sx, height: b.h * sy,
                    round: kind === "stickRing" || (kind === "button" && shape > 0.8 && shape < 1.25) };
            },
            dispose: function () {
                if (timer) global.clearInterval(timer);
                timer = 0;
                svg.remove();
            }
        };
        return view;
    }

    // The box's outlines for a drawing's folder, once for the page's life. A
    // box that does not answer leaves each control its whole box.
    var asked = {};
    function fetchHits(folder, done) {
        if (!asked[folder]) {
            asked[folder] = fetch("/api/hits?type=" + encodeURIComponent(folder)).then(function (r) {
                if (!r.ok) throw new Error(String(r.status));
                return r.json();
            }).catch(function () {
                delete asked[folder];
                return null;
            });
        }
        asked[folder].then(done);
    }

    global.BoxFlatPreview = { create: create, fetchHits: fetchHits };
})(window);
