// The box's page. It lists every identity the box can present, switches
// between them, and draws the controller plugged into the box beside the
// controller the host sees, live, from the box's socket (/ws): PadForge's 2D
// art through its layout_view.js, the 3D models through viewer3d.js, and a
// schematic for an identity with neither. The access code came with the
// address once, and the cookie it set carries it from then on.
(function () {
    "use strict";

    function $(id) { return document.getElementById(id); }

    function h(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function clamp01(v) { return Math.max(0, Math.min(1, v || 0)); }

    // The box set its cookie when the page loaded with ?code=, so the code
    // leaves the address bar.
    if (/[?&]code=/.test(location.search)) history.replaceState(null, "", "/");

    var mode = localStorage.getItem("padforge.mode") === "3d" ? "3d" : "2d";
    var profiles = [];
    var status = null;
    var pending = null;
    var lastFailure = null;

    // Words

    var HOST_WORDS = {
        off: "Off", starting: "Starting", waiting: "Waiting for the host", connected: "Connected",
        reset: "Reset by the host", configured: "Ready", suspended: "Suspended", disconnected: "Unplugged"
    };
    var IDENTITY_WORDS = {
        stopped: "Stopped", switching: "Switching", starting: "Starting", running: "Running", failed: "Failed"
    };
    var TARGET_WORDS = {
        ButtonA: "A", ButtonB: "B", ButtonX: "X", ButtonY: "Y", LeftShoulder: "LB", RightShoulder: "RB",
        ButtonBack: "Back", ButtonStart: "Start", LeftThumbButton: "LS", RightThumbButton: "RS",
        ButtonGuide: "Guide", TouchpadClick: "Touchpad", ButtonShare: "Share", ButtonMute: "Mute",
        ButtonC: "C", RightPaddle: "Right paddle", LeftPaddle: "Left paddle", RightFunction: "Right Fn",
        LeftFunction: "Left Fn", DPadUp: "Up", DPadDown: "Down", DPadLeft: "Left", DPadRight: "Right"
    };
    var KIND_ONE = {
        gamepad: "Gamepad", wheel: "Wheel", arcadestick: "Arcade stick", hotas: "HOTAS", pedals: "Pedals",
        joystick: "Joystick", flightstick: "Flight stick", guitar: "Guitar", handbrake: "Handbrake",
        dancepad: "Dance pad", controlleradapter: "Adapter", remote: "Remote", motionwand: "Motion wand",
        singleaxisaccessory: "Single axis", shifter: "Shifter", unspecified: ""
    };
    var KIND_MANY = {
        gamepad: "Gamepads", wheel: "Wheels", arcadestick: "Arcade sticks", hotas: "HOTAS", pedals: "Pedals",
        joystick: "Joysticks", flightstick: "Flight sticks", guitar: "Guitars", handbrake: "Handbrakes",
        dancepad: "Dance pads", controlleradapter: "Adapters", remote: "Remotes", motionwand: "Motion wands",
        singleaxisaccessory: "Single-axis parts", shifter: "Shifters", unspecified: "Other devices"
    };
    var SLOT_WORDS = { lx: "LX", ly: "LY", rx: "RX", ry: "RY", lt: "LT", rt: "RT" };
    // Sony's face shapes as SVG paths about a button's center.
    var SONY_MARKS = {
        Cross: function (x, y) { return "M" + (x - 4.5) + " " + (y - 4.5) + "L" + (x + 4.5) + " " + (y + 4.5) + "M" + (x + 4.5) + " " + (y - 4.5) + "L" + (x - 4.5) + " " + (y + 4.5); },
        Circle: function (x, y) { return "M" + (x - 5) + " " + y + "A5 5 0 1 0 " + (x + 5) + " " + y + "A5 5 0 1 0 " + (x - 5) + " " + y; },
        Square: function (x, y) { return "M" + (x - 4.5) + " " + (y - 4.5) + "H" + (x + 4.5) + "V" + (y + 4.5) + "H" + (x - 4.5) + "Z"; },
        Triangle: function (x, y) { return "M" + x + " " + (y - 5.5) + "L" + (x + 5) + " " + (y + 3.5) + "L" + (x - 5) + " " + (y + 3.5) + "Z"; }
    };

    // The word for a target on one controller: its face labels where the
    // target is a face button, else the common word.
    function wordFor(target, info) {
        var ft = info && info.faceTargets;
        if (ft && info.faces) for (var i = 0; i < ft.length; i++) if (ft[i] === target && info.faces[i]) return info.faces[i];
        return TARGET_WORDS[target] || target;
    }

    function ago(seconds) {
        if (seconds < 60) return seconds + " s";
        var m = Math.floor(seconds / 60);
        if (m < 60) return m + " min";
        return Math.floor(m / 60) + " h " + (m % 60) + " min";
    }

    function toast(text) {
        var t = $("toast");
        t.textContent = text;
        t.hidden = false;
        clearTimeout(toast.timer);
        toast.timer = setTimeout(function () { t.hidden = true; }, 5000);
    }

    // A drawing of one controller

    function View(side) {
        this.side = side;
        this.stage = $(side + "-stage");
        this.note = $(side + "-note");
        this.info = null;
        this.key = "";
        this.pad = null;      // the 2D drawing's box
        this.drawing = null;  // PadForgeLayoutView.draw's result
        this.scale = 1;
        this.model = null;    // a BoxModel3D view
        this.schem = null;    // the schematic
        this.pose = null;
        var self = this;
        new ResizeObserver(function () { self.refit(); }).observe(this.stage);
    }

    View.prototype.clear = function () {
        if (this.model) { this.model.dispose(); this.model = null; }
        this.drawing = null;
        this.schem = null;
        this.pad = null;
        this.stage.textContent = "";
        this.note.textContent = "";
    };

    View.prototype.show = function (info, force) {
        var has3D = !!(info && info.model && window.BoxModel3D && window.BoxModel3D.supported());
        var want = !info ? "none" : mode === "3d" && has3D ? "3d" : info.layout ? "2d" : "schematic";
        var key = want + "|" + (info ? info.key : "");
        if (key === this.key && !force) return;
        this.key = key;
        this.info = info;
        this.clear();
        var self = this;
        if (want === "none") {
            this.stage.appendChild(h("div", "empty",
                this.side === "in" ? "No controller is plugged into the box." : "No identity is chosen."));
        } else if (want === "2d") {
            this.draw2D(info, mode === "3d" ? "No 3D model for this controller. This is its drawing." : "");
        } else if (want === "3d") {
            var canvas = h("canvas");
            this.stage.appendChild(canvas);
            this.model = window.BoxModel3D.create(canvas, info.model, {
                failed: function (why) {
                    if (self.key !== key) return;
                    self.clear();
                    if (info.layout) self.draw2D(info, "The 3D model did not load (" + why + "). This is the drawing.");
                    else self.drawSchematic(info);
                },
                ready: function () {
                    if (self.key === key && self.pose && self.model) self.model.pose(self.pose);
                }
            });
            this.note.textContent = "Drag to turn the model. Double-click to face it again.";
        } else {
            this.drawSchematic(info);
        }
        if (this.pose) this.apply(this.pose);
    };

    View.prototype.draw2D = function (info, note) {
        var self = this, key = this.key;
        this.pad = h("div");
        this.stage.appendChild(this.pad);
        this.note.textContent = note || "";
        PadForgeLayoutView.fetchLayout(info.layout, "", function (layout) {
            if (self.key !== key) return;
            self.drawing = PadForgeLayoutView.draw(self.pad, layout);
            self.refit();
        }, function () {
            if (self.key === key) self.note.textContent = "The drawing did not load.";
        });
    };

    View.prototype.drawSchematic = function (info) {
        this.schem = makeSchematic(info);
        this.stage.appendChild(this.schem.svg);
        this.note.textContent = this.side === "out"
            ? "No drawing for this identity. The schematic shows the gamepad state the box sends it."
            : "No drawing for this controller. The schematic shows what SDL reads from it.";
    };

    View.prototype.refit = function () {
        if (this.drawing) {
            var cs = getComputedStyle(this.stage);
            var w = this.stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
            var hgt = this.stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
            this.scale = PadForgeLayoutView.fit(this.pad, this.drawing.layout, Math.max(w, 10), Math.max(hgt, 10));
            if (this.pose) applyDrawing(this.drawing, this.scale, this.pose);
        }
        if (this.model) this.model.resize();
    };

    View.prototype.apply = function (p) {
        this.pose = p;
        if (this.drawing) applyDrawing(this.drawing, this.scale, p);
        else if (this.model) this.model.pose(p);
        else if (this.schem) this.schem.apply(p);
    };

    // PadForge's picture page (display_client.js: applyState, fill, move):
    // the press art lights, a trigger fills from the top with its pull, and
    // a stick cap moves its layout's travel, up positive on the wire. The
    // click art rides with its cap here, so a stick held over and pressed
    // lights where the cap is.
    function applyDrawing(d, scale, s) {
        var lit = {};
        (s.lit || []).forEach(function (t) { lit[t] = true; });
        var overlays = d.overlays;
        Object.keys(overlays).forEach(function (target) {
            var img = overlays[target];
            if (img.classList.contains("pf-press")) img.classList.toggle("active", !!lit[target]);
        });
        fill(overlays.LeftTrigger, s.lt);
        fill(overlays.RightTrigger, s.rt);
        var travel = d.layout.stickMaxTravel * scale;
        move(overlays.LeftThumbRing, s.lx, s.ly, travel);
        move(overlays.LeftThumbButton, s.lx, s.ly, travel);
        move(overlays.RightThumbRing, s.rx, s.ry, travel);
        move(overlays.RightThumbButton, s.rx, s.ry, travel);
    }

    function fill(img, fraction) {
        if (!img || !img.classList.contains("pf-trigger")) return;
        img.style.clipPath = "inset(" + ((1 - clamp01(fraction)) * 100) + "% 0 0 0)";
    }

    function move(img, x, y, travel) {
        if (!img) return;
        img.style.transform = "translate(" + ((x || 0) * travel) + "px, " + (-(y || 0) * travel) + "px)";
    }

    // The schematic

    var SVGNS = "http://www.w3.org/2000/svg";
    var BODY = "M150 44 C110 44 72 54 58 92 C38 150 24 228 48 268 C68 298 112 290 140 252 " +
        "C160 226 192 218 260 218 C328 218 360 226 380 252 C408 290 452 298 472 268 " +
        "C496 228 482 150 462 92 C448 54 410 44 370 44 Z";

    function svg(tag, attrs, parent) {
        var e = document.createElementNS(SVGNS, tag);
        for (var k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }

    // A plain gamepad drawn from the same lit names, sticks and triggers as
    // the art. The face buttons sit south, east, west and north, each with
    // the target and label the controller gives that position, so a press
    // lights where it is made and reads as the host names it.
    function makeSchematic(info) {
        var root = svg("svg", { viewBox: "0 0 520 300", "class": "schem", role: "img" });
        svg("path", { "class": "s-body", d: BODY }, root);
        var parts = {};
        function keep(target, node) { (parts[target] = parts[target] || []).push(node); }
        function text(g, x, y, words) {
            if (!words) return;
            var t = svg("text", { x: x, y: y + 3.5, "text-anchor": "middle" }, g);
            t.textContent = words;
        }
        function box(target, words, x, y, w, hh) {
            var g = svg("g", { "class": "s-btn" }, root);
            svg("rect", { x: x - w / 2, y: y - hh / 2, width: w, height: hh, rx: Math.min(7, hh / 2) }, g);
            text(g, x, y, words);
            keep(target, g);
        }
        function dot(target, words, x, y, r) {
            var g = svg("g", { "class": "s-btn" }, root);
            svg("circle", { cx: x, cy: y, r: r }, g);
            text(g, x, y, words);
            keep(target, g);
            return g;
        }
        function trigger(words, x, y, w, hh) {
            var g = svg("g", { "class": "s-trig" }, root);
            svg("rect", { x: x - w / 2, y: y - hh / 2, width: w, height: hh, rx: 5 }, g);
            var f = svg("rect", { "class": "fill", x: x - w / 2, y: y - hh / 2, width: 0, height: hh, rx: 5 }, g);
            text(g, x, y, words);
            return { fill: f, w: w };
        }
        function stick(clickTarget, x, y) {
            var g = svg("g", { "class": "s-stick" }, root);
            svg("circle", { "class": "well", cx: x, cy: y, r: 30 }, g);
            var cap = svg("g", { "class": "s-btn" }, g);
            svg("circle", { cx: x, cy: y, r: 14 }, cap);
            keep(clickTarget, cap);
            return cap;
        }

        var lt = trigger("LT", 135, 14, 74, 16);
        var rt = trigger("RT", 385, 14, 74, 16);
        box("LeftShoulder", "LB", 135, 34, 74, 14);
        box("RightShoulder", "RB", 385, 34, 74, 14);
        var ls = stick("LeftThumbButton", 150, 112);
        var rs = stick("RightThumbButton", 315, 182);
        var ft = info.faceTargets || ["ButtonA", "ButtonB", "ButtonX", "ButtonY"];
        var fl = info.faces || ["A", "B", "X", "Y"];
        var spots = [[370, 140], [398, 112], [342, 112], [370, 84]];
        for (var i = 0; i < 4; i++) {
            if (!ft[i]) continue;
            var shape = SONY_MARKS[fl[i]];
            var face = dot(ft[i], shape ? "" : fl[i] || "", spots[i][0], spots[i][1], 13);
            if (shape) svg("path", { "class": "mark", d: shape(spots[i][0], spots[i][1]) }, face);
        }
        box("DPadUp", "", 205, 163, 16, 18);
        box("DPadDown", "", 205, 197, 16, 18);
        box("DPadLeft", "", 188, 180, 18, 16);
        box("DPadRight", "", 222, 180, 18, 16);
        dot("ButtonGuide", "", 260, 64, 12);
        box("ButtonBack", "Back", 222, 94, 40, 14);
        box("ButtonStart", "Start", 298, 94, 40, 14);
        box("ButtonShare", "Share", 260, 120, 44, 14);
        box("TouchpadClick", "Touchpad", 260, 142, 64, 14);
        if (info.misc && info.misc !== "ButtonShare") box(info.misc, TARGET_WORDS[info.misc] || "", 260, 164, 44, 14);
        box("LeftPaddle", "LP", 92, 232, 30, 14);
        box("LeftFunction", "LF", 116, 256, 30, 14);
        box("RightFunction", "RF", 404, 256, 30, 14);
        box("RightPaddle", "RP", 428, 232, 30, 14);

        return {
            svg: root,
            apply: function (p) {
                var lit = {};
                (p.lit || []).forEach(function (t) { lit[t] = true; });
                Object.keys(parts).forEach(function (t) {
                    parts[t].forEach(function (g) { g.classList.toggle("on", !!lit[t]); });
                });
                lt.fill.setAttribute("width", lt.w * clamp01(p.lt));
                rt.fill.setAttribute("width", rt.w * clamp01(p.rt));
                ls.setAttribute("transform", "translate(" + (p.lx || 0) * 16 + " " + -(p.ly || 0) * 16 + ")");
                rs.setAttribute("transform", "translate(" + (p.rx || 0) * 16 + " " + -(p.ry || 0) * 16 + ")");
            }
        };
    }

    // Readouts under the drawings

    function setDial(id, x, y) {
        $(id).firstChild.style.transform = "translate(" + (x || 0) * 11 + "px, " + -(y || 0) * 11 + "px)";
    }

    function setBar(el, f) { el.firstChild.style.width = Math.round(clamp01(f) * 100) + "%"; }

    var shownLit = { "in": null, out: null };

    function readout(side, p, info) {
        setDial(side + "-ls", p.lx, p.ly);
        setDial(side + "-rs", p.rx, p.ry);
        setBar($(side + "-lt"), p.lt);
        setBar($(side + "-rt"), p.rt);
        var words = (p.lit || []).map(function (t) { return wordFor(t, info); });
        var joined = words.join("|");
        if (joined !== shownLit[side]) {
            shownLit[side] = joined;
            var box = $(side + "-lit");
            box.textContent = "";
            if (!words.length) box.appendChild(h("span", "quiet", "No button held."));
            words.forEach(function (w) { box.appendChild(h("span", "chip", w)); });
        }
    }

    var hidCells = [];

    function buildHid(count) {
        var grid = $("out-hid-grid");
        grid.textContent = "";
        hidCells = [];
        var shown = Math.min(count || 0, 48);
        for (var i = 1; i <= shown; i++) {
            var b = h("b", null, String(i));
            grid.appendChild(b);
            hidCells.push(b);
        }
        if (count > shown) grid.appendChild(h("span", "ml", "and " + (count - shown) + " more"));
        $("out-hid").hidden = !shown;
    }

    function outputExtras(p) {
        var bars = $("out-motors").querySelectorAll(".bar");
        var m = p.motors || [0, 0, 0, 0];
        for (var i = 0; i < bars.length; i++) setBar(bars[i], m[i]);
        var on = {};
        (p.hid || []).forEach(function (n) { on[n] = true; });
        for (var j = 0; j < hidCells.length; j++) hidCells[j].classList.toggle("on", !!on[j + 1]);
    }

    // Status

    var inView, outView;
    var shownIdentity = null;

    function onStatus(s) {
        status = s;
        var pad = s.pad;
        $("in-name").textContent = pad ? pad.name : "No controller";
        $("in-sub").textContent = pad ? pad.vidpid : "";
        inView.show(pad ? {
            key: pad.vidpid + "|" + pad.name, layout: pad.layout, model: pad.model,
            faceTargets: pad.faceTargets, faces: pad.faces, misc: pad.misc
        } : null);

        var id = s.identity;
        $("out-name").textContent = id ? id.name : "No identity";
        $("out-sub").textContent = id
            ? [id.vendor, KIND_ONE[id.kind] || "", id.vidpid, id.xinput ? "XInput" : ""].filter(Boolean).join(", ")
            : "";
        var cableLine = $("out-cable");
        cableLine.textContent = !id || id.connection !== "bluetooth" ? ""
            : id.cable ? "Bluetooth model. On the USB cable the host sees its USB model, " + id.cable.name + "."
                : "Bluetooth model, sent on the USB cable as it is.";
        cableLine.hidden = !cableLine.textContent;
        outView.show(id ? {
            key: id.id, layout: id.layout, model: id.model, faceTargets: id.faceTargets, faces: id.faces,
            misc: id.misc
        } : null);
        if (id && id.id !== shownIdentity) {
            shownIdentity = id.id;
            buildHid(id.xinput ? 0 : id.buttons);
            // An XInput pad has no HID axes: the host reads XInput's own
            // sticks and triggers.
            $("out-routes").textContent = id.xinput
                ? "The host reads this pad through XInput."
                : id.routes && id.routes.length
                    ? "Axes the host reads: " + id.routes.map(function (r) { return SLOT_WORDS[r[0]] + " to " + r[1]; }).join(", ")
                    : "";
        }

        var host = s.host;
        var hostOk = host.state === "configured";
        var hostWait = host.state === "starting" || host.state === "waiting" || host.state === "connected";
        $("host-dot").className = "dot" + (hostOk ? " ok" : hostWait ? " wait" : host.state === "off" ? "" : " bad");
        $("host-state").textContent = HOST_WORDS[host.state] || host.state;
        $("host-sub").textContent = (host.speed ? host.speed + " speed, " : "") + "for " + ago(host.since);
        $("rate").textContent = String(host.rate);
        $("event").textContent = host.event || "None yet.";

        var st = id ? id.state : "stopped";
        $("id-dot").className = "dot" + (st === "running" ? " ok" : st === "failed" ? " bad" : st === "stopped" ? "" : " wait");
        $("id-state").textContent = IDENTITY_WORDS[st] || st;
        $("id-sub").textContent = id && id.device ? id.device : id ? id.id : "";

        var veil = $("out-veil");
        if (id && (st === "switching" || st === "starting")) {
            veil.textContent = "Switching to " + id.name + "...";
            veil.hidden = false;
        } else if (id && st === "failed") {
            veil.textContent = "This identity did not start. The logs below say why.";
            veil.hidden = false;
        } else {
            veil.hidden = true;
        }

        if (pending && id && id.id === pending && st === "running") pending = null;
        markRows();

        // A failure opens the logs once.
        if (id && st === "failed" && lastFailure !== id.id) {
            lastFailure = id.id;
            openLogs();
        } else if (st === "running") {
            lastFailure = null;
        }
    }

    // The identities

    function loadProfiles() {
        fetch("/api/profiles", { credentials: "same-origin" }).then(function (r) {
            if (!r.ok) throw new Error("status " + r.status);
            return r.json();
        }).then(function (list) {
            profiles = list;
            fillKinds();
            renderList();
        }).catch(function () { setTimeout(loadProfiles, 3000); });
    }

    function fillKinds() {
        var counts = {};
        profiles.forEach(function (p) { counts[p.kind] = (counts[p.kind] || 0) + 1; });
        var sel = $("kind");
        Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).forEach(function (k) {
            var o = h("option", null, (KIND_MANY[k] || k) + " (" + counts[k] + ")");
            o.value = k;
            sel.appendChild(o);
        });
    }

    function renderList() {
        var words = $("search").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        var kind = $("kind").value;
        var list = $("list");
        list.textContent = "";
        var shown = 0, vendor = null;
        profiles.forEach(function (p) {
            if (kind && p.kind !== kind) return;
            var hay = (p.name + " " + p.vendor + " " + p.id + " " + p.vidpid + " " + (KIND_ONE[p.kind] || "")).toLowerCase();
            for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) < 0) return;
            if (p.vendor !== vendor) {
                vendor = p.vendor;
                list.appendChild(h("div", "vendor", vendor));
            }
            list.appendChild(row(p));
            shown++;
        });
        if (!shown) list.appendChild(h("div", "none", "No identity matches."));
        $("count").textContent = shown === profiles.length
            ? profiles.length + " identities"
            : shown + " of " + profiles.length + " identities";
        markRows();
    }

    function row(p) {
        var b = h("button", "row");
        b.type = "button";
        b.dataset.id = p.id;
        b.title = p.id;
        var n = h("span", "n");
        n.appendChild(h("span", "t", p.name));
        n.appendChild(h("span", "d", [KIND_ONE[p.kind] || "", p.vidpid].filter(Boolean).join(", ")));
        b.appendChild(n);
        if (p.connection === "bluetooth") {
            var bt = h("span", "tag", "BT");
            bt.title = p.cable ? "Bluetooth model. The cable carries its USB model." : "Bluetooth model.";
            b.appendChild(bt);
        }
        if (p.layout) b.appendChild(h("span", "tag", "2D"));
        if (p.model) b.appendChild(h("span", "tag", "3D"));
        b.addEventListener("click", function () { choose(p.id); });
        return b;
    }

    function markRows() {
        var cur = status && status.identity ? status.identity.id : null;
        var rows = $("list").querySelectorAll(".row");
        for (var i = 0; i < rows.length; i++) {
            var id = rows[i].dataset.id;
            rows[i].classList.toggle("current", id === cur);
            rows[i].classList.toggle("pending", id === pending && id !== cur);
        }
    }

    function choose(id) {
        var cur = status && status.identity;
        if (cur && cur.id === id && cur.state === "running") return;
        pending = id;
        markRows();
        fetch("/api/identity", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: id })
        }).then(function (r) {
            if (!r.ok) throw new Error("status " + r.status);
        }).catch(function (e) {
            pending = null;
            markRows();
            toast("The box refused the switch: " + e.message);
        });
    }

    // Logs

    function openLogs() {
        $("logs").hidden = false;
        fetch("/api/logs", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (l) {
            $("log-identity").textContent = (l.identity || []).join("\n") || "Nothing yet.";
            $("log-gadget").textContent = (l.gadget || []).join("\n") || "Nothing yet.";
            ["log-identity", "log-gadget"].forEach(function (id) { var e = $(id); e.scrollTop = e.scrollHeight; });
        }).catch(function () { toast("The logs did not load."); });
    }

    // The socket

    function setLink(up) {
        var l = $("link");
        l.classList.toggle("live", up);
        l.textContent = up ? "Live" : "Offline";
    }

    function connect() {
        var proto = location.protocol === "https:" ? "wss:" : "ws:";
        var ws = new WebSocket(proto + "//" + location.host + "/ws");
        ws.onopen = function () { setLink(true); };
        ws.onmessage = function (ev) {
            var m;
            try { m = JSON.parse(ev.data); } catch (e) { return; }
            if (m.type === "status") onStatus(m);
            else if (m.type === "input") {
                inView.apply(m);
                readout("in", m, inView.info);
            } else if (m.type === "output") {
                outView.apply(m);
                readout("out", m, outView.info);
                outputExtras(m);
            }
        };
        ws.onclose = function () {
            setLink(false);
            setTimeout(connect, 2000);
        };
        ws.onerror = function () { try { ws.close(); } catch (e) { } };
    }

    // Start

    function setMode(m) {
        mode = m;
        localStorage.setItem("padforge.mode", m);
        $("mode-2d").classList.toggle("on", m === "2d");
        $("mode-3d").classList.toggle("on", m === "3d");
        if (inView.info !== undefined) inView.show(inView.info, true);
        if (outView.info !== undefined) outView.show(outView.info, true);
    }

    inView = new View("in");
    outView = new View("out");
    $("mode-2d").addEventListener("click", function () { setMode("2d"); });
    $("mode-3d").addEventListener("click", function () { setMode("3d"); });
    $("mode-3d").hidden = !(window.BoxModel3D && window.BoxModel3D.supported());
    $("logs-button").addEventListener("click", openLogs);
    $("logs-refresh").addEventListener("click", openLogs);
    $("logs-close").addEventListener("click", function () { $("logs").hidden = true; });
    $("search").addEventListener("input", renderList);
    $("kind").addEventListener("change", renderList);
    if (mode === "3d" && $("mode-3d").hidden) mode = "2d";
    $("mode-2d").classList.toggle("on", mode === "2d");
    $("mode-3d").classList.toggle("on", mode === "3d");
    inView.show(null);
    outView.show(null);
    loadProfiles();
    connect();
})();
