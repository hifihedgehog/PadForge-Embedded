// Section 0 of the controller page, Mappings (Keys & Mouse, Notes & Controls
// or Hands by the slot's type): PadForge's section 0 (Views/PadPage.xaml
// 2952-4980, bb59658c8) in its Picture view, where the card's head stands
// over a page that scrolls under it, and the picture leads that page.
//
// The box has no mapping state yet, so the section holds what the box has:
// its picture, which is two. On the left is the controller plugged into the
// box, and on the right the controller the host sees, each drawn live from
// the box's socket. The host's side shows the picture PadForge's pad page
// shows for the identity's slot (PadPage.xaml.cs, ApplyViewMode, 869-939):
// the raw controls of an Extended slot without art of its own
// (schematic.js), and otherwise the controller's model, PadForge's 2D art
// through its layout_view.js or the 3D model through viewer3d.js. Under the
// card are the box's logs.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, line by key), and
    // the box's own.
    var MW = {
        Pad_View_Picture: "Picture",                 // 395
        Pad_SwitchTo2D: "Switch to 2D view",         // 2389
        Pad_SwitchTo3D: "Switch to 3D view",         // 2390
        Common_Refresh: "Refresh",                   // 70
        View: "View",
        In: "Plugged into the box",
        Out: "The host sees",
        NoController: "No controller",
        NoIdentity: "No identity",
        NoPadPlugged: "No controller is plugged into the box.",
        NoIdentityChosen: "No identity is chosen.",
        LeftStick: "Left stick",
        RightStick: "Right stick",
        NoButton: "No button held.",
        Rumble: "Rumble from the host",
        Large: "Large",
        Small: "Small",
        HidButtons: "Buttons the host reads",
        AndMore: "and {0} more",
        ReadsXInput: "The host reads this pad through XInput.",
        ReadsAxes: "Axes the host reads: ",
        AxisTo: "{0} to {1}",
        BluetoothCable: "Bluetooth model. On the USB cable the host sees its USB model, {0}.",
        BluetoothSame: "Bluetooth model, sent on the USB cable as it is.",
        Switching: "Switching to {0}...",
        Failed: "This identity did not start. The logs below say why.",
        Drag: "Drag to turn the model. Double-click to face it again.",
        No3D: "No 3D model for this controller. This is its drawing.",
        No3DLoad: "The 3D model did not load ({0}). This is the drawing.",
        NoDrawingLoad: "The drawing did not load.",
        Logs: "Logs",
        LogsDesc: "What the identity and the gadget bridge wrote last.",
        LogIdentity: "Identity",
        LogGadget: "Gadget bridge",
        NothingYet: "Nothing yet.",
        LogsFailed: "The logs did not load."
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
    var SLOT_WORDS = { lx: "LX", ly: "LY", rx: "RX", ry: "RY", lt: "LT", rt: "RT" };

    // The note under a picture that shows only a name: a view this page
    // does not draw yet, or a controller with no picture.
    var NAME_NOTES = {
        kbm: "The keyboard and mouse picture is not on this page yet.",
        midi: "The MIDI picture is not on this page yet.",
        vr: "The VR picture is not on this page yet.",
        model: "There is no picture for this identity.",
        schematic: "The box sent no layout for this identity's controls.",
        input: "No drawing for this controller."
    };

    function clamp01(v) { return Math.max(0, Math.min(1, v || 0)); }

    // A controller at rest: sticks centered, triggers out, nothing held.
    var REST = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, lit: [], motors: [0, 0, 0, 0], hid: [] };

    // The word for a target on one controller: its face's label where the
    // target is a face button, else the common word.
    function wordFor(target, info) {
        var ft = info && info.faceTargets;
        if (ft && info.faces) for (var i = 0; i < ft.length; i++) if (ft[i] === target && info.faces[i]) return info.faces[i];
        return TARGET_WORDS[target] || target;
    }

    // 2D or 3D for a controller's model, one choice for every picture, as
    // PadForge keeps one Use2DControllerView setting (PadPage.xaml.cs
    // 822-829). PadForge starts in 3D (SettingsViewModel.cs 2373).
    var mode = global.localStorage && localStorage.getItem("padforge.mode") === "2d" ? "2d" : "3d";

    function can3D() { return !!(global.BoxModel3D && global.BoxModel3D.supported()); }

    // The 2D/3D button of a model's picture: PadForge's ViewModeToggle
    // (PadPage.xaml 3634-3642), at the picture's top left. It shows the
    // picture it switches to, a flat picture in 3D and a cube in 2D
    // (PadPage.xaml.cs 935-938), drawn here because the Segoe MDL2 Assets
    // glyphs PadForge uses cannot ship.
    var ICON_FLAT = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/>'
        + '<path d="M3.5 11.5l3.2-3.6 2.3 2.4 1.6-1.6 2.9 2.8"/><circle cx="10.8" cy="5.6" r="1.1"/></svg>';
    var ICON_CUBE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l5.8 3.2v6.6L8 14.5l-5.8-3.2V4.7z"/>'
        + '<path d="M2.2 4.7L8 7.9l5.8-3.2M8 7.9v6.6"/></svg>';

    // One picture's elements: its head, the stage, the note under it and
    // the readouts. The host's side adds the cable line, the veil, the
    // rumble bars, the buttons a HID host reads and the axes it reads.
    function buildSide(side) {
        var v = { side: side };
        v.card = h("section", "pv-view pv-" + side);
        v.card.setAttribute("aria-label", side === "in" ? MW.In : MW.Out);
        var head = h("div", "pv-head");
        head.appendChild(h("div", "pv-label", side === "in" ? MW.In : MW.Out));
        v.name = h("div", "pv-name");
        head.appendChild(v.name);
        v.sub = h("div", "pv-sub");
        head.appendChild(v.sub);
        if (side === "out") {
            v.cable = h("div", "pv-sub");
            v.cable.hidden = true;
            head.appendChild(v.cable);
        }
        v.card.appendChild(head);
        v.stage = h("div", "pv-stage");
        v.card.appendChild(v.stage);
        v.note = h("div", "pv-note");
        v.card.appendChild(v.note);
        if (side === "out") {
            v.veil = h("div", "pv-veil");
            v.veil.hidden = true;
            v.card.appendChild(v.veil);
        }
        var readout = h("div", "pv-readout");
        var meters = h("div", "pv-meters");
        v.ls = dial(meters, MW.LeftStick);
        v.rs = dial(meters, MW.RightStick);
        v.lt = bar(meters, "LT", false);
        v.rt = bar(meters, "RT", false);
        readout.appendChild(meters);
        v.lit = h("div", "pv-chips");
        readout.appendChild(v.lit);
        if (side === "out") {
            var motors = h("div", "pv-motors");
            motors.appendChild(h("span", "pv-ml", MW.Rumble));
            v.motors = [MW.Large, MW.Small, "LT", "RT"].map(function (w) { return bar(motors, w, true); });
            readout.appendChild(motors);
            v.hid = h("div", "pv-hid");
            v.hid.hidden = true;
            v.hid.appendChild(h("span", "pv-ml", MW.HidButtons));
            v.hidGrid = h("span", "pv-hid-grid");
            v.hid.appendChild(v.hidGrid);
            readout.appendChild(v.hid);
            v.routes = h("div", "pv-routes");
            readout.appendChild(v.routes);
        }
        v.card.appendChild(readout);
        return v;
    }

    function dial(parent, label) {
        var meter = h("span", "pv-meter");
        var d = h("span", "pv-dial");
        d.appendChild(h("i"));
        meter.appendChild(d);
        meter.appendChild(h("span", "pv-ml", label));
        parent.appendChild(meter);
        return d;
    }

    function bar(parent, label, cold) {
        var meter = h("span", "pv-meter");
        meter.appendChild(h("span", "pv-ml", label));
        var b = h("span", "pv-bar" + (cold ? " cold" : ""));
        b.appendChild(h("i"));
        meter.appendChild(b);
        parent.appendChild(meter);
        return b;
    }

    // A picture of one controller

    function View(els, onToggle) {
        this.side = els.side;
        this.els = els;
        this.stage = els.stage;
        this.note = els.note;
        this.toggle = h("button", "pv-toggle");
        this.toggle.type = "button";
        this.toggle.addEventListener("click", onToggle);
        this.info = null;
        this.key = "";
        this.pad = null;      // the 2D drawing's box
        this.drawing = null;  // PadForgeLayoutView.draw's result
        this.scale = 1;
        this.model = null;    // a BoxModel3D view
        this.rig = null;      // a BoxSchematic rig
        this.pose = null;
        this.shownLit = null;
        var self = this;
        this.observer = new ResizeObserver(function () { self.refit(); });
        this.observer.observe(this.stage);
    }

    View.prototype.clear = function () {
        if (this.model) { this.model.dispose(); this.model = null; }
        this.drawing = null;
        this.rig = null;
        this.pad = null;
        this.stage.textContent = "";
        this.note.textContent = "";
    };

    View.prototype.dispose = function () {
        this.observer.disconnect();
        this.key = "";
        this.clear();
    };

    // The picture for info, in ApplyViewMode's order (PadPage.xaml.cs
    // 869-939), from the view the box names for the identity's slot. A
    // controller plugged into the box has no slot and gets its model.
    View.prototype.show = function (info, force) {
        var want = "none", view = "model", has2D = false, has3D = false;
        if (info) {
            view = info.view || "model";
            if (view === "schematic") want = info.schematic ? "schematic" : "name";
            else if (view !== "model") want = "name";
            else {
                // Never ask for a drawing without a layout key: the layout
                // API answers an unknown or missing key with the Xbox 360
                // pad's (Box.cs 927-928).
                has2D = !!info.layout;
                has3D = !!info.model && can3D();
                want = has3D && (mode === "3d" || !has2D) ? "3d" : has2D ? "2d" : "name";
            }
        }
        var key = want + "|" + (info ? info.key : "");
        if (key === this.key && !force) return;
        this.key = key;
        this.info = info;
        this.clear();
        var self = this;
        // With no controller there is nothing to read out, and the last
        // pose must not come back with the next one.
        this.els.card.classList.toggle("none", want === "none");
        if (want === "none") {
            this.pose = null;
            this.readout(REST);
            this.stage.appendChild(h("div", "pv-empty", this.side === "in" ? MW.NoPadPlugged : MW.NoIdentityChosen));
        } else if (want === "name") {
            this.drawName(info, this.side === "in" ? "input" : view);
        } else if (want === "2d") {
            this.draw2D(info, mode === "3d" && !has3D ? MW.No3D : "");
        } else if (want === "3d") {
            var canvas = h("canvas");
            this.stage.appendChild(canvas);
            this.model = global.BoxModel3D.create(canvas, info.model, {
                failed: function (why) {
                    if (self.key !== key) return;
                    self.clear();
                    if (info.layout) self.draw2D(info, S.format(MW.No3DLoad, why));
                    else self.drawName(info, self.side === "in" ? "input" : "model");
                },
                ready: function () {
                    if (self.key === key && self.pose && self.model) self.model.pose(self.pose);
                }
            });
            this.note.textContent = MW.Drag;
        } else {
            this.rig = global.BoxSchematic.create(this.stage, info.schematic);
        }
        // The 2D/3D button shows on a model's picture only (PadPage.xaml.cs
        // 887-933), and here only where the controller has both.
        if ((want === "2d" || want === "3d") && has2D && has3D) {
            this.toggle.innerHTML = mode === "3d" ? ICON_FLAT : ICON_CUBE;
            this.toggle.title = mode === "3d" ? MW.Pad_SwitchTo2D : MW.Pad_SwitchTo3D;
            this.toggle.setAttribute("aria-label", this.toggle.title);
            this.stage.appendChild(this.toggle);
        }
        if (this.pose) this.apply(this.pose);
    };

    View.prototype.drawName = function (info, why) {
        if (this.toggle.parentNode) this.toggle.parentNode.removeChild(this.toggle);
        this.stage.appendChild(h("div", "pv-empty pv-only-name", info.name || ""));
        this.note.textContent = NAME_NOTES[why] || "";
    };

    View.prototype.draw2D = function (info, note) {
        var self = this, key = this.key;
        this.pad = h("div");
        this.stage.appendChild(this.pad);
        this.note.textContent = note || "";
        global.PadForgeLayoutView.fetchLayout(info.layout, "", function (layout) {
            if (self.key !== key) return;
            self.drawing = global.PadForgeLayoutView.draw(self.pad, layout);
            self.refit();
        }, function () {
            if (self.key === key) self.note.textContent = MW.NoDrawingLoad;
        });
    };

    View.prototype.refit = function () {
        if (this.drawing) {
            var cs = getComputedStyle(this.stage);
            var w = this.stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
            var hgt = this.stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
            this.scale = global.PadForgeLayoutView.fit(this.pad, this.drawing.layout, Math.max(w, 10), Math.max(hgt, 10));
            if (this.pose) applyDrawing(this.drawing, this.scale, this.pose);
        }
        if (this.model) this.model.resize();
    };

    View.prototype.apply = function (p) {
        this.pose = p;
        if (this.drawing) applyDrawing(this.drawing, this.scale, p);
        else if (this.model) this.model.pose(p);
        else if (this.rig) this.rig.apply(p.raw);
    };

    // The readouts under the picture: the sticks, the triggers and the
    // buttons held, by this controller's names.
    View.prototype.readout = function (p) {
        var e = this.els;
        setDial(e.ls, p.lx, p.ly);
        setDial(e.rs, p.rx, p.ry);
        setBar(e.lt, p.lt);
        setBar(e.rt, p.rt);
        var info = this.info;
        var words = (p.lit || []).map(function (t) { return wordFor(t, info); });
        var joined = words.join("|");
        if (joined === this.shownLit) return;
        this.shownLit = joined;
        e.lit.textContent = "";
        if (!words.length) e.lit.appendChild(h("span", "pv-quiet", MW.NoButton));
        words.forEach(function (w) { e.lit.appendChild(h("span", "pv-chip", w)); });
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

    function setDial(el, x, y) {
        el.firstChild.style.transform = "translate(" + (x || 0) * 11 + "px, " + -(y || 0) * 11 + "px)";
    }

    function setBar(el, f) { el.firstChild.style.width = Math.round(clamp01(f) * 100) + "%"; }

    // The section while it shows

    var els = null;        // the section's elements while it is mounted
    var views = null;      // { in, out }
    var offs = [];         // what stops the shell's calls
    var shownIdentity = null;
    var hidCells = [];
    var lastFailure = null;   // the identity whose failure opened the logs

    function setMode(m) {
        mode = m;
        try { localStorage.setItem("padforge.mode", m); } catch (e) { }
        if (!views) return;
        views["in"].show(views["in"].info, true);
        views.out.show(views.out.info, true);
    }

    function toggleMode() { setMode(mode === "3d" ? "2d" : "3d"); }

    function buildHid(count) {
        var out = views.out.els;
        out.hidGrid.textContent = "";
        hidCells = [];
        var shown = Math.min(count || 0, 48);
        for (var i = 1; i <= shown; i++) {
            var b = h("b", null, String(i));
            out.hidGrid.appendChild(b);
            hidCells.push(b);
        }
        if (count > shown) out.hidGrid.appendChild(h("span", "pv-ml", S.format(MW.AndMore, count - shown)));
        out.hid.hidden = !shown;
    }

    function outputExtras(p) {
        var m = p.motors || [0, 0, 0, 0];
        views.out.els.motors.forEach(function (b, i) { setBar(b, m[i]); });
        var on = {};
        (p.hid || []).forEach(function (n) { on[n] = true; });
        for (var j = 0; j < hidCells.length; j++) hidCells[j].classList.toggle("on", !!on[j + 1]);
    }

    function onStatus(s) {
        if (!views || !s) return;
        var pad = s.pad;
        var inside = views["in"].els;
        inside.name.textContent = pad ? pad.name : MW.NoController;
        inside.sub.textContent = pad ? pad.vidpid : "";
        views["in"].show(pad ? {
            key: pad.vidpid + "|" + pad.name, name: pad.name, layout: pad.layout, model: pad.model,
            faceTargets: pad.faceTargets, faces: pad.faces, misc: pad.misc
        } : null);

        var id = s.identity;
        var out = views.out.els;
        out.name.textContent = id ? id.name : MW.NoIdentity;
        out.name.title = id ? (id.device || id.id) : "";
        out.sub.textContent = id
            ? [id.vendor, KIND_ONE[id.kind] || "", id.vidpid, id.xinput ? "XInput" : ""].filter(Boolean).join(", ")
            : "";
        out.cable.textContent = !id || id.connection !== "bluetooth" ? ""
            : id.cable ? S.format(MW.BluetoothCable, id.cable.name) : MW.BluetoothSame;
        out.cable.hidden = !out.cable.textContent;
        views.out.show(id ? {
            key: id.id, view: id.view, name: id.name, layout: id.layout, model: id.model,
            schematic: id.schematic, faceTargets: id.faceTargets, faces: id.faces, misc: id.misc
        } : null);
        // The gamepad readouts (sticks, triggers and held buttons by a
        // gamepad's names) go with a gamepad's picture, not with a slot's
        // own preview.
        out.card.classList.toggle("no-pad", !!id && (id.view || "model") !== "model");
        if (!id && shownIdentity !== null) {
            shownIdentity = null;
            buildHid(0);
            out.routes.textContent = "";
            outputExtras(REST);
        } else if (id && id.id !== shownIdentity) {
            shownIdentity = id.id;
            buildHid(id.xinput ? 0 : id.buttons);
            // An XInput pad has no HID axes: the host reads XInput's own
            // sticks and triggers.
            out.routes.textContent = id.xinput ? MW.ReadsXInput
                : id.routes && id.routes.length
                    ? MW.ReadsAxes + id.routes.map(function (r) { return S.format(MW.AxisTo, SLOT_WORDS[r[0]] || r[0], r[1]); }).join(", ")
                    : "";
        }

        var st = id ? id.state : "stopped";
        if (id && (st === "switching" || st === "starting")) {
            out.veil.textContent = S.format(MW.Switching, id.name);
            out.veil.hidden = false;
        } else if (id && st === "failed") {
            out.veil.textContent = MW.Failed;
            out.veil.hidden = false;
        } else {
            out.veil.hidden = true;
        }

        // A failure opens the logs once.
        if (id && st === "failed" && lastFailure !== id.id) {
            lastFailure = id.id;
            openLogs();
        } else if (st === "running") {
            lastFailure = null;
        }
    }

    function onInput(m) {
        if (!views) return;
        views["in"].apply(m);
        views["in"].readout(m);
    }

    function onOutput(m) {
        if (!views) return;
        views.out.apply(m);
        views.out.readout(m);
        outputExtras(m);
    }

    // The logs: what the identity and the gadget bridge wrote last
    // (/api/logs), in a CardExpander under the picture's card.

    function openLogs() {
        if (!els) return;
        if (els.logs.boxExpander && !els.logs.boxExpander.expanded) els.logs.boxExpander.expand(true);
        else loadLogs();
    }

    function loadLogs() {
        fetch("/api/logs", { credentials: "same-origin" }).then(function (r) {
            if (!r.ok) throw new Error("status " + r.status);
            return r.json();
        }).then(function (l) {
            if (!els) return;
            [[els.logIdentity, l.identity], [els.logGadget, l.gadget]].forEach(function (p) {
                p[0].textContent = (p[1] || []).join("\n") || MW.NothingYet;
                p[0].scrollTop = p[0].scrollHeight;
            });
        }).catch(function () { S.message(MW.LogsFailed, true); });
    }

    function buildLogs() {
        var logs = h("div", "ui-expander pv-logs");
        logs.setAttribute("data-ui", "CardExpander");
        var head = h("div", "ui-card");
        var titles = h("div", "ui-card-head");
        titles.appendChild(h("div", "ui-card-header", MW.Logs));
        titles.appendChild(h("div", "ui-card-desc", MW.LogsDesc));
        head.appendChild(titles);
        var content = h("div", "ui-card-content");
        var refresh = h("button", "ui-button", MW.Common_Refresh);
        refresh.type = "button";
        refresh.addEventListener("click", loadLogs);
        content.appendChild(refresh);
        head.appendChild(content);
        logs.appendChild(head);
        var body = h("div", "ui-expander-body pv-logs-body");
        var a = h("div");
        a.appendChild(h("div", "pv-label", MW.LogIdentity));
        var identity = h("pre", "pv-log", MW.NothingYet);
        a.appendChild(identity);
        var b = h("div");
        b.appendChild(h("div", "pv-label", MW.LogGadget));
        var gadget = h("pre", "pv-log", MW.NothingYet);
        b.appendChild(gadget);
        body.appendChild(a);
        body.appendChild(b);
        logs.appendChild(body);
        logs.addEventListener("toggle", function (e) { if (e.detail && e.detail.expanded) loadLogs(); });
        return { logs: logs, identity: identity, gadget: gadget };
    }

    // The picture's height (PictureHeightFor, PadPage.xaml.cs 1743-1774):
    // what the page's viewport has left after the room under the page (24)
    // and the folded cards under the picture, in whole screen pixels and
    // two less than fits, and 200 at least. An open card leaves the
    // picture as it was, and the page under it grows and scrolls.
    var PICTURE_MIN = 200, PAGE_FOOT = 24, PAGE_SIDE = 36;

    function sizePicture() {
        if (!els) return;
        // The bar's gutter comes off the right padding (pad-mappings.css,
        // .pv-scroll), so the page ends where the head ends.
        var gutter = els.scroll.offsetWidth - els.scroll.clientWidth;
        var right = Math.max(0, PAGE_SIDE - gutter) + "px";
        if (els.scroll.style.paddingRight !== right) els.scroll.style.paddingRight = right;
        var viewport = els.scroll.clientHeight;
        if (viewport <= 0) return;
        var head = els.logs.querySelector(".ui-card");
        var folded = head ? head.offsetHeight + parseFloat(getComputedStyle(els.logs).marginTop || "0") : 0;
        var ratio = global.devicePixelRatio > 0 ? global.devicePixelRatio : 1;
        var pixels = Math.floor((viewport - PAGE_FOOT - folded) * ratio + 0.001) - 2;
        els.ground.style.height = Math.max(PICTURE_MIN, pixels / ratio) + "px";
    }

    function mount(el) {
        // pad, the slot's entry in the state, is not read yet: the box
        // sends no mapping state, and the picture reads the box's status.
        var root = h("div", "pv-section");

        // The card's head (PadPage.xaml 2977-2995): the Picture and List
        // switch. The box has no list to show, so its one segment is
        // Picture.
        var head = h("div", "pv-card-head");
        var track = h("div", "segment-track");
        track.setAttribute("role", "radiogroup");
        track.setAttribute("aria-label", MW.View);
        var picture = h("button", "segment", MW.Pad_View_Picture);
        picture.type = "button";
        picture.setAttribute("role", "radio");
        picture.setAttribute("aria-checked", "true");
        track.appendChild(picture);
        head.appendChild(track);
        root.appendChild(head);

        // The page under the head scrolls (ButtonsScroll, 3507-3511). The
        // card's body holds the picture on the page's ground (3539-3585).
        var scroll = h("div", "pv-scroll");
        var page = h("div", "pv-page");
        var body = h("div", "pv-card-body");
        var ground = h("div", "pv-ground");
        var inside = buildSide("in"), outside = buildSide("out");
        ground.appendChild(inside.card);
        ground.appendChild(outside.card);
        body.appendChild(ground);
        page.appendChild(body);
        var logs = buildLogs();
        page.appendChild(logs.logs);
        scroll.appendChild(page);
        root.appendChild(scroll);
        el.appendChild(root);

        els = { root: root, scroll: scroll, ground: ground, logs: logs.logs, logIdentity: logs.identity, logGadget: logs.gadget };
        UI.upgrade(root);
        views = { "in": new View(inside, toggleMode), out: new View(outside, toggleMode) };
        views["in"].show(null);
        views.out.show(null);
        shownIdentity = null;
        hidCells = [];
        els.sizer = new ResizeObserver(sizePicture);
        els.sizer.observe(scroll);
        offs = [
            S.on("status", onStatus),
            S.on("input", onInput),
            S.on("output", onOutput)
        ];
        if (S.status) onStatus(S.status);
    }

    function unmount() {
        offs.forEach(function (off) { off(); });
        offs = [];
        if (views) {
            views["in"].dispose();
            views.out.dispose();
            views = null;
        }
        if (els) {
            els.sizer.disconnect();
            els = null;
        }
    }

    // The page under the card's head scrolls inside the section.
    global.padforge.pad.section(0, { mount: mount, unmount: unmount, scrolls: true });
})(window);
