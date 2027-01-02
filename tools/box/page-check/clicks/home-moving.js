// Checks that the picture on Home's card moves with the controller, as the
// 2D art (LiveArtStage.OnRender, Controls/LiveArtStage.cs 61-117) and as the
// 3D model (LiveStage). It needs one connected gamepad that holds one
// control at a time with a rest between: each stick to a side, a trigger
// half way and all the way, the buttons and the hat. The run makes an Xbox
// controller holding it, opens Home and watches the card for the given time
// in the 2D view and then in the 3D view (Use2DControllerView):
// - 2D: the card draws a layer for each the box lists (the summary's
//   LiveArt), at the layer's place. A stick's layer shifts by the art's
//   stick travel at full tilt, measured on the page against where it rests,
//   in the direction the stick went, and its click layer shifts with it,
//   shown or not. A trigger's layer shows its lower half
//   at half pull and all of itself at full pull, and nothing at rest. A
//   button's layer and a stick's click layer show only while held.
// - 3D: the card's model is told each pose, and draws other pixels with a
//   stick to its side than at rest.
// Both sticks, both triggers and every button the pad holds must have been
// seen. The run deletes the controller it made and puts the view back. Copy
// the settings first and put them back after, and load the loopback host
// before it, since the card moves only while its controller is on a host.
// window.__boxClick: name (the pad's row, by ProductName, else the one
// connected gamepad), seconds (30 for each view), only ("2D" or "3D" for
// one view alone), force (true to have a browser that draws in software
// show the moving model too).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/HomePage.xaml");
    var made = null, viewWas = null, startHash = location.hash, focused = false, ownCreate = null;
    // The buttons the pad holds, by PadForge's roles (ControllerModelView.xaml.cs 718-752).
    var HELD = ["ButtonA", "ButtonB", "ButtonX", "ButtonY", "LeftShoulder", "RightShoulder", "ButtonBack", "ButtonStart",
        "LeftThumbButton", "RightThumbButton", "DPadUp", "DPadDown", "DPadLeft", "DPadRight"];

    function list(v) { return Array.isArray(v) ? v : []; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    async function setView(flat) {
        var s = settings();
        if ((s.Use2DControllerView === true) === flat) return;
        M.set(s, "Use2DControllerView", flat);
        await B.waitFor(function () { return (settings().Use2DControllerView === true) === flat; }, 8000, "Use2DControllerView " + flat);
    }
    function summary() {
        var live = M.root().Live;
        return list(live && live.Slots).filter(function (s) { return s && s.PadIndex === made; })[0] || null;
    }
    function card() { return document.querySelector('#page-home .home-card[data-pad="' + made + '"]'); }
    function near(a, b, by) { return Math.abs(a - b) <= by; }
    function round(v) { return Math.round(v * 100) / 100; }

    // Runs look at each frame until it says it has seen all it needs, or the
    // time is up.
    async function watch(seconds, look) {
        var until = performance.now() + seconds * 1000;
        while (performance.now() < until) {
            await new Promise(function (r) { requestAnimationFrame(r); });
            if (look() === true) return true;
        }
        return false;
    }

    async function flat() {
        await setView(true);
        var s = summary();
        await B.waitFor(function () { s = summary(); return s && s.LiveArt && list(s.LiveArt.Layers).length > 0; }, 15000, "the summary's LiveArt");
        var art = s.LiveArt, layers = art.Layers;
        var box = await B.waitFor(function () { var c = card(); return c && c.querySelector(".home-flat"); }, 10000, "the 2D art on the card");
        var imgs = Array.prototype.slice.call(box.querySelectorAll("img"));
        if (imgs.length !== layers.length) throw new Error("the card draws " + imgs.length + " layers of " + layers.length);
        await B.waitFor(function () { return imgs.every(function (i) { return i.complete && i.naturalWidth > 0; }); }, 15000, "the layers' pictures");
        layers.forEach(function (l, i) {
            if (imgs[i].naturalWidth !== l.Width || imgs[i].naturalHeight !== l.Height)
                throw new Error("layer " + i + " is " + imgs[i].naturalWidth + " by " + imgs[i].naturalHeight + ", not " + l.Width + " by " + l.Height);
        });
        await B.waitFor(function () { return summary().Heat === "Forging"; }, 30000, "the controller to forge");
        await B.sleep(600);
        // Where each layer stands, in the art's units from the art's corner.
        function place(i) {
            var b = box.getBoundingClientRect(), r = imgs[i].getBoundingClientRect(), k = art.Width / b.width;
            return { x: (r.left - b.left) * k, y: (r.top - b.top) * k, w: r.width * k, h: r.height * k };
        }
        var roles = window.BoxModel3D.buttonRoles, wrong = [], checked = 0;
        var seen = { leftX: {}, leftY: {}, rightX: {}, rightY: {}, left: {}, right: {}, held: {} };
        var stick = {}, resting = 0;
        await watch(args.seconds || 30, function () {
            if (wrong.length > 5) return true;
            var pose = summary().StagePose;
            if (!pose) return false;
            checked++;
            var held = 0;
            layers.forEach(function (l, i) {
                var p = place(i), st = getComputedStyle(imgs[i]);
                if (l.Kind === "Stick") {
                    var ax = l.Left ? pose.LeftX : pose.RightX, ay = l.Left ? pose.LeftY : pose.RightY;
                    var dx = p.x - l.X, dy = p.y - l.Y;
                    if (!near(dx, ax / 32767 * art.StickTravel, 1) || !near(dy, -ay / 32767 * art.StickTravel, 1))
                        wrong.push((l.Left ? "left" : "right") + " stick at " + ax + "," + ay + " stands " + round(dx) + "," + round(dy) + " from its rest");
                    var side = l.Left ? "left" : "right";
                    if (ax > 30000) { seen[side + "X"].plus = true; stick[side + " X plus"] = round(dx); }
                    if (ax < -30000) { seen[side + "X"].minus = true; stick[side + " X minus"] = round(dx); }
                    if (ay > 30000) { seen[side + "Y"].plus = true; stick[side + " Y plus"] = round(dy); }
                    if (ay < -30000) { seen[side + "Y"].minus = true; stick[side + " Y minus"] = round(dy); }
                    return;
                }
                var on = l.Kind === "StickClick";
                var wantX = l.X + (on ? (l.Left ? pose.LeftX : pose.RightX) / 32767 * art.StickTravel : 0);
                var wantY = l.Y - (on ? (l.Left ? pose.LeftY : pose.RightY) / 32767 * art.StickTravel : 0), by = on ? 1 : 0.6;
                if (!near(p.x, wantX, by) || !near(p.y, wantY, by) || !near(p.w, l.Width, 0.6) || !near(p.h, l.Height, 0.6))
                    wrong.push("layer " + i + " (" + l.Kind + ") stands at " + [p.x, p.y, p.w, p.h].map(round).join(",") + ", not " + [wantX, wantY, l.Width, l.Height].map(round).join(","));
                var visible = st.visibility !== "hidden";
                if (l.Kind === "Trigger") {
                    var pull = l.Left ? pose.LeftPull : pose.RightPull;
                    if (visible !== pull > 0) wrong.push("a trigger at " + pull + " is " + (visible ? "shown" : "hidden"));
                    var cut = /inset\(([\d.]+)%/.exec(st.clipPath), top = cut ? +cut[1] : /inset\(0px/.test(st.clipPath) ? 0 : -1;
                    if (visible && !near(top, 100 * (1 - pull), 0.6)) wrong.push("a trigger at " + pull + " is cut " + st.clipPath);
                    if (pull > 0.4 && pull < 0.6) seen[l.Left ? "left" : "right"].half = true;
                    if (pull === 1) seen[l.Left ? "left" : "right"].full = true;
                } else if (l.Kind === "Button" || l.Kind === "StickClick") {
                    var down = Math.floor(pose.Held / Math.pow(2, l.Bit)) % 2 === 1;
                    if (visible !== down) wrong.push(roles[l.Bit] + " is " + (visible ? "shown" : "hidden") + " while " + (down ? "held" : "not held"));
                    if (down) { seen.held[roles[l.Bit]] = true; held++; }
                } else if (!visible) wrong.push("layer " + i + " (" + l.Kind + ") is hidden");
            });
            if (!held && !pose.LeftX && !pose.LeftY && !pose.RightX && !pose.RightY && !pose.LeftPull && !pose.RightPull) resting++;
            return seen.leftX.plus && seen.leftX.minus && seen.leftY.plus && seen.rightX.plus && seen.rightY.minus && seen.left.half && seen.left.full
                && seen.right.full && resting > 0 && HELD.every(function (r) { return seen.held[r] || !drawn(r); });
        });
        function drawn(role) { return layers.some(function (l) { return l.Bit >= 0 && roles[l.Bit] === role; }); }
        if (wrong.length) throw new Error("2D: " + wrong.slice(0, 4).join(", "));
        var lacks = [];
        if (!seen.leftX.plus || !seen.leftX.minus || !seen.leftY.plus) lacks.push("the left stick");
        if (!seen.rightX.plus || !seen.rightY.minus) lacks.push("the right stick");
        if (!seen.left.half || !seen.left.full || !seen.right.full) lacks.push("the triggers");
        HELD.forEach(function (r) { if (drawn(r) && !seen.held[r]) lacks.push(r); });
        if (!resting) lacks.push("a rest");
        if (lacks.length) throw new Error("2D: in " + checked + " frames the run never saw " + lacks.join(", "));
        var kinds = {};
        layers.forEach(function (l) { kinds[l.Kind] = (kinds[l.Kind] || 0) + 1; });
        out.notes.push("2D: " + layers.length + " layers " + JSON.stringify(kinds) + " on a picture of " + art.Width + " by " + art.Height
            + ", " + checked + " frames checked, stick travel " + round(art.StickTravel) + ", shifts " + JSON.stringify(stick));
        out.notes.push("2D: held layers seen " + Object.keys(seen.held).join(", ") + ", and buttons with no art here " + (HELD.filter(function (r) { return !drawn(r); }).join(", ") || "none"));
        return layers.length;
    }

    // The model's canvas as a few numbers. Its pixels last only for the
    // frame it is drawn in.
    function digest(canvas) {
        var c = document.createElement("canvas");
        c.width = 48; c.height = 32;
        var g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(canvas, 0, 0, c.width, c.height);
        return g.getImageData(0, 0, c.width, c.height).data;
    }
    function apart(a, b) {
        var n = 0;
        for (var i = 0; i < a.length; i += 4)
            if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]) > 24) n++;
        return n;
    }

    async function model() {
        if (!window.BoxModel3D.supported()) { out.notes.push("3D: this browser draws no 3D"); return; }
        var hardware = window.BoxModel3D.drawsIn3D(), poses = [], rest = null, tilted = null;
        ownCreate = window.BoxModel3D.create;
        window.BoxModel3D.create = function (canvas) {
            var m = ownCreate.apply(this, arguments), ownPose = m.pose;
            m.pose = function (p) {
                poses.push(p);
                var answer = ownPose.apply(m, arguments);
                // The model draws in the next frame, by a callback asked for
                // before this one.
                requestAnimationFrame(function () {
                    var idle = !p.leftX && !p.leftY && !p.rightX && !p.rightY && !p.leftPull && !p.rightPull && !p.held.length;
                    if (idle) rest = digest(canvas);
                    else if (rest && p.leftX > 30000) tilted = apart(rest, digest(canvas));
                });
                return answer;
            };
            return m;
        };
        await setView(false);
        await B.waitFor(function () { var c = card(); var i = c && c.querySelector(".home-still"); return i && i.complete && i.naturalWidth > 0; }, 30000, "the card's still");
        if (!hardware) { out.notes.push("3D: the card shows the model's still, " + "since this browser draws 3D in software (LiveStage.DrawsIn3D)"); return; }
        await B.waitFor(function () { var c = card(); return c && c.querySelector(".home-live canvas") && c.querySelector(".moving"); }, 30000, "the moving model on the card");
        await watch(args.seconds || 30, function () { return tilted > 0; });
        var drawn = rest ? rest.filter(function (v, i) { return i % 4 === 3 && v > 0; }).length : 0;
        var told = { sticks: poses.some(function (p) { return p.leftX > 30000; }), pulls: poses.some(function (p) { return p.leftPull === 1; }), held: poses.some(function (p) { return p.held.length > 0; }) };
        out.notes.push("3D: the model was told " + poses.length + " poses " + JSON.stringify(told) + ", and " + tilted + " of 1536 samples differ between rest and the left stick to the right, with " + drawn + " samples of the picture drawn at rest");
        if (!told.sticks) throw new Error("3D: the model was never told the left stick's tilt");
        if (!(tilted > 0)) throw new Error("3D: the model draws the same with the stick to its side");
    }

    try {
        if (!B || !M || !window.BoxModel3D || !window.BoxShell) throw new Error("the kit, the page's model, the 3D viewer or the shell is missing");
        B.deadline(args.limitMs || 170000);
        await B.focusPage(true);
        focused = true;
        var root = await B.waitFor(function () { var r = M.root(); return r && r.Main && r.Main.Settings && r.Devices && Array.isArray(r.Devices.Devices) && r; }, 20000, "the graph");
        viewWas = settings().Use2DControllerView === true;
        var pads = await B.waitFor(function () {
            var found = list(M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && (args.name ? r.ProductName === args.name : r.DeviceTypeKey === "Gamepad");
            });
            return found.length && found;
        }, 20000, "a connected gamepad");
        if (pads.length !== 1) throw new Error(pads.length + " connected gamepads, not 1");
        var before = list(root.Pads).map(function (p) { return p.PadIndex; });
        B.step("the controller");
        window.BoxShell.expectMove(false);
        M.invoke(root, "CreateController", { Type: "Xbox", Device: String(pads[0].InstanceGuid) });
        var pad = await B.waitFor(function () { return list(M.root().Pads).filter(function (p) { return before.indexOf(p.PadIndex) < 0; })[0]; }, 10000, "the new controller");
        made = pad.PadIndex;
        // The box opens the new controller's page (MainWindow.xaml.cs
        // 6338-6342) and the page follows, as after Add a Controller. The
        // box reads what is held for the cards only while it shows Home
        // (InputService.cs 3039), so Home comes after that move.
        await B.waitFor(function () { return location.hash === "#/pad/" + (made + 1); }, 10000, "the controller's page");
        location.hash = "#/home";
        await B.waitFor(function () { return M.root().Main.SelectedNavTag === "Home" && card() && summary(); }, 10000, "the controller's card");
        if (args.force) window.BoxForceLiveModel = true;
        if (args.only !== "3D") {
            B.step("the 2D art");
            await flat();
        }
        if (args.only !== "2D") {
            B.step("the 3D model");
            await model();
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (ownCreate) window.BoxModel3D.create = ownCreate;
            delete window.BoxForceLiveModel;
            if (viewWas !== null) await setView(viewWas);
            if (made !== null) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !list(M.root().Pads).some(function (p) { return p.PadIndex === made; }); }, 10000, "the controller's delete");
            }
            if (focused) await B.focusPage(false);
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + ", " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
