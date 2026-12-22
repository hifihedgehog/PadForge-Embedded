// Gun Calibration: PadForge's GunCalibrationScreen (Views/
// GunCalibrationScreen.cs, bb59658c8), which Calibrate on a light gun's row
// opens (DevicesPage.xaml 2724-2728, pages/devices.js). The box runs the
// screen's own lines: they read the gun's shots, move the target and keep the
// range (model/GunCalibration.cs).
// The page draws the screen's window from the members the box sends.
//
// PadForge covers every monitor of the PC, since it cannot tell which one the
// gun is aimed at (85-91). A page is shown on one screen, and covers that
// one: the gun's screen is the one this browser's window is on.
//
// The range is what the gun reads at the picture's edges
// (GunCon2Calibration.cs 74-100), and a target stands at a fraction of the
// picture's width and height. So the targets mean what PadForge takes them
// for only where the page covers the whole screen. The press asks the
// browser for the full screen, and the box is asked for the calibration only
// once the browser has given it. A browser that gives none leaves Calibrate
// off (canOpen), and one that refuses the press gets no screen and takes no
// shot. Leaving the full screen, which Escape does in a browser, cancels, as
// Escape does in PadForge (140-144). So does a window that is no longer to be
// seen, since its targets are not either.
(function (global) {
    "use strict";

    var S = global.BoxShell;
    var h = S.h;
    var SVG = "http://www.w3.org/2000/svg";
    // How often the page tells the box that it draws the screen. The box
    // closes a screen after 5 s without it.
    var BEAT_MS = 1000;
    // How long the box has to answer the press with its screen.
    var ANSWER_MS = 4000;

    function model() { return global.padforge && global.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }

    // The screen this page asked for, or null, and the name of the last one
    // it gave up before the box had answered.
    var view = null, gaveUp = null;

    // A name for this press, so that of the pages that are open only this one
    // draws the box's screen, and only for this press.
    function name() {
        var n = new Uint32Array(4);
        global.crypto.getRandomValues(n);
        return Array.prototype.map.call(n, function (x) { return x.toString(16); }).join("-");
    }

    function canOpen() { return document.fullscreenEnabled === true; }

    // The target (Draw, 365-398): a ring 48 across and four arms from 8 to 36
    // out from the middle, black, their lines 3 wide. The middle stays open,
    // since the gun reads light. WPF draws an Ellipse's line inside its
    // bounds, so the ring's middle line is 22.5 out.
    function target() {
        var svg = document.createElementNS(SVG, "svg");
        svg.setAttribute("class", "gun-target");
        svg.setAttribute("viewBox", "-36 -36 72 72");
        svg.setAttribute("aria-hidden", "true");
        var ring = document.createElementNS(SVG, "circle");
        ring.setAttribute("r", "22.5");
        svg.appendChild(ring);
        [[-36, 0, -8, 0], [8, 0, 36, 0], [0, -36, 0, -8], [0, 8, 0, 36]].forEach(function (a) {
            var line = document.createElementNS(SVG, "line");
            ["x1", "y1", "x2", "y2"].forEach(function (n, i) { line.setAttribute(n, String(a[i])); });
            svg.appendChild(line);
        });
        return svg;
    }

    // The window (243-318): white, with no pointer, the instruction, the
    // target's number, what went wrong and what cancels one under the next
    // in the middle, and the target over them.
    function build(v) {
        v.el = h("div", "gun-screen");
        v.el.setAttribute("role", "dialog");
        v.el.tabIndex = -1;
        var text = h("div", "gun-text");
        v.instruction = h("div", "gun-instruction");
        v.progress = h("div", "gun-progress");
        v.message = h("div", "gun-message");
        v.cancelText = h("div", "gun-cancel");
        [v.instruction, v.progress, v.message, v.cancelText].forEach(function (e) { text.appendChild(e); });
        v.el.appendChild(text);
        v.target = target();
        v.el.appendChild(v.target);
        draw(v);
    }

    // Update (339-348) and Draw: the words as they are now and the target at
    // U and V of the window. Until the box answers, the window is white.
    function draw(v) {
        var o = v.obj;
        v.instruction.textContent = o ? str(o.Instruction) : "";
        v.progress.textContent = o ? str(o.Progress) : "";
        v.message.textContent = o ? str(o.Message) : "";
        v.message.hidden = !v.message.textContent;
        v.cancelText.textContent = o ? str(o.CancelText) : "";
        if (o) v.el.setAttribute("aria-label", str(o.Title));
        var there = !!o && typeof o.U === "number" && typeof o.V === "number";
        v.target.style.display = there ? "" : "none";
        if (there) {
            v.target.style.left = "calc(" + o.U * 100 + "% - 36px)";
            v.target.style.top = "calc(" + o.V * 100 + "% - 36px)";
        }
    }

    // GunCalibrate_Click (DevicesPage.xaml.cs 764-780), from the press on
    // Calibrate. The browser gives the full screen only to the press itself,
    // so it is asked first.
    function open(vm, button) {
        var M = model();
        if (view || !canOpen() || !S.link || !M) return;
        var v = view = { page: name(), obj: null, src: null, button: button, covers: false, stops: [], timers: [] };
        build(v);
        document.body.appendChild(v.el);
        hear(v, document, "fullscreenchange", function () { if (v.covers && !covering(v)) cancel(v); });
        hear(v, document, "visibilitychange", function () { if (document.hidden) cancel(v); });
        // The window has the keyboard: a key on it reaches no part of the
        // page under it.
        hear(v, global, "keydown", function (e) {
            e.stopPropagation();
            if (e.key !== "Escape") return;
            e.preventDefault();
            cancel(v);
        }, true);
        hear(v, global, "keyup", function (e) { e.stopPropagation(); }, true);
        v.stops.push(S.on("link", function (up) { if (!up) close(v); }));
        v.el.requestFullscreen({ navigationUI: "hide" }).then(function () {
            if (view !== v) return;
            v.covers = true;
            v.el.focus({ preventScroll: true });
            M.invoke(vm, "GunCalibrate_Click", { page: v.page });
            v.timers.push(global.setTimeout(function () { if (!v.obj) cancel(v); }, ANSWER_MS));
        }, function () { close(v); });
    }

    function covering(v) { return document.fullscreenElement === v.el; }

    function hear(v, target, type, fn, options) {
        target.addEventListener(type, fn, options);
        v.stops.push(function () { target.removeEventListener(type, fn, options); });
    }

    // Escape: the box closes its screen, which ends the calibration with the
    // range as it was. The page's window goes at once.
    function cancel(v) {
        if (view !== v) return;
        if (v.obj) model().invoke(v.obj, "Escape");
        else if (v.covers) gaveUp = v.page;
        close(v);
    }

    // The window goes: the full screen first, since a window taken out of the
    // page while it has the full screen takes the page's own full screen
    // along, and then the keyboard back to Calibrate, where PadForge's window
    // gives it back to its owner's focused control.
    function close(v) {
        if (view !== v) return;
        view = null;
        if (v.src) v.src.close();
        v.stops.forEach(function (stop) { stop(); });
        v.timers.forEach(function (t) { global.clearTimeout(t); global.clearInterval(t); });
        function gone() {
            if (v.el.parentNode) v.el.parentNode.removeChild(v.el);
            if (v.button && v.button.isConnected && !v.button.disabled) v.button.focus({ preventScroll: true });
        }
        if (covering(v)) document.exitFullscreen().then(gone, gone);
        else gone();
    }

    // -- Following the box --

    // The screen the Devices view model holds (root.Devices), from each graph
    // on. One this page asked for is drawn, one it gave up on is closed, and
    // another page's is not this page's to draw.
    function take(o) {
        var v = view;
        if (o && gaveUp !== null && o.Page === gaveUp) {
            gaveUp = null;
            model().invoke(o, "Escape");
            return;
        }
        if (!v || (o && v.obj === o)) return;
        if (!o || o.Page !== v.page) {
            if (v.obj) close(v);
            return;
        }
        v.obj = o;
        v.src = new global.BoxPadKit.Source();
        v.src.watch(o, "*", function () { draw(v); });
        draw(v);
        function beat() { model().invoke(o, "Shown"); }
        beat();
        v.timers.push(global.setInterval(beat, BEAT_MS));
    }

    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, holdSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (holdSrc) holdSrc.close();
            holdSrc = null;
            var Kit = global.BoxPadKit;
            if (!Kit) return;
            if (view) close(view);
            rootSrc = new Kit.Source();
            function follows() {
                if (holdSrc) holdSrc.close();
                holdSrc = new Kit.Source();
                var devices = known(root.Devices);
                function sync() { take(devices ? known(devices.GunCalibrationSurface) : null); }
                if (devices) holdSrc.watch(devices, "GunCalibrationSurface", sync);
                sync();
            }
            rootSrc.watch(root, "Devices", follows);
            follows();
        });
    }

    global.BoxGunCalibration = { canOpen: canOpen, open: open };
    follow();
})(window);
