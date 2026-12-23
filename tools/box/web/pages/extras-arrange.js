// The Touch Controller's Arrange (PadForge's Views/
// TouchControllerArrangeWindow.xaml and .xaml.cs), which Arrange and New Pad on
// its page open. PadForge covers the screen the pad is played on. The page
// draws that screen as large as it fits, with the tools over it.
//
// The box runs the window's own lines and its session: what a pointer picks,
// moves and sizes, the grid, the limits, and each control's picture
// (model/ArrangeOnPage.cs). The page puts the pictures where the box says, in
// the display's pixels, and sends the pointers, the keys and the tools.
//
// Escape is no Cancel here, as in PadForge: it would throw the arrangement
// away. A page that is loaded again draws the same Arrange again.
(function (window) {
    "use strict";

    var S = window.BoxShell, UI = window.BoxUI;
    var h = S.h;
    var SVG = "http://www.w3.org/2000/svg";
    // How often the page tells the box that it draws the window. The box
    // cancels one that no page has drawn for 90 s.
    var BEAT_MS = 1000;

    // PadForge's words (Strings.resx).
    var W = BoxWords({
        Common_Add: "Add",
        Common_Cancel: "Cancel",
        Common_Remove: "Remove",
        Extras_TouchController_Dpad_Eight: "Eight-Way",
        Extras_TouchController_Dpad_Four: "Four-Way",
        Extras_TouchController_PadName: "Pad Name",
        Extras_TouchController_Stick_Fixed: "Fixed",
        Extras_TouchController_Stick_Floating: "Floating",
        TouchController_Arrange_AutoFit: "Auto-Fit",
        TouchController_Arrange_AutoFitTooltip: "Drops this screen\u2019s own arrangement and fits the pad here from the " +
            "one made for the other way of holding the screen.",
        TouchController_Arrange_Done: "Done",
        TouchController_Arrange_Grid: "Grid",
        TouchController_Arrange_Label: "Label",
        TouchController_Arrange_Pill: "Pill",
        TouchController_Arrange_Press: "Press",
        TouchController_Arrange_Round: "Round",
        TouchController_Arrange_Slide: "Slide",
        TouchController_Arrange_Title: "Arrange"
    });

    // The picked control's two choices by its kind. A touch area has none.
    var CHOICES = {
        button: [W.TouchController_Arrange_Round, W.TouchController_Arrange_Pill],
        stick: [W.Extras_TouchController_Stick_Floating, W.Extras_TouchController_Stick_Fixed],
        dpad: [W.Extras_TouchController_Dpad_Eight, W.Extras_TouchController_Dpad_Four],
        slider: [W.TouchController_Arrange_Slide, W.TouchController_Arrange_Press]
    };
    var KEYS = ["PageDown", "PageUp", "Delete", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

    function str(v) { return typeof v === "string" ? v : ""; }
    function num(v) { return typeof v === "number" && isFinite(v) ? v : 0; }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }

    // Draws the Arrange the box has open while the extra's page, page, is the
    // one that shows and the box can be reached. m: the Extras page's own parts
    // (pages/extras.js).
    S.touchArrange = function (m, page) {
        var view = null;
        function sync() {
            var shows = S.link && !page.hidden && !m.root.hidden && page.isConnected;
            var win = shows ? known(m.vm.TouchControllerArrange) : null;
            if (view && view.win !== win) {
                view.close();
                view = null;
            }
            if (win && !view) view = draw(m, win);
        }
        m.src.watch(m.vm, "TouchControllerArrange", sync);
        var shown = new MutationObserver(sync);
        [page, m.root].forEach(function (p) { shown.observe(p, { attributes: true, attributeFilter: ["hidden"] }); });
        // A box that is reached again sends its state anew, and the Extras page
        // is made again from it.
        m.src.offs.push(S.on("link", function (up) { if (!up) sync(); }), function () {
            shown.disconnect();
            if (view) view.close();
            view = null;
        });
        m.src.later(0, sync);
    };

    function button(words, run, look) {
        var b = h("button", (look || "ui-button") + " pr-dlg-button", words);
        b.type = "button";
        b.addEventListener("click", run);
        return b;
    }

    function draw(m, win) {
        var kit = m.kit, src = new kit.Source(), before = document.activeElement;
        var el = h("div", "arr-view pad-kit");
        el.setAttribute("role", "dialog");
        el.setAttribute("aria-modal", "true");
        el.setAttribute("aria-label", W.TouchController_Arrange_Title);
        function ask(name, arg) { src.invoke(win, name, arg); }

        // The tools (ToolRow).
        var tools = h("div", "arr-tools");
        var add = button(W.Common_Add, function () { menu(list(win.AddList)); });
        add.setAttribute("aria-haspopup", "menu");
        var remove = button(W.Common_Remove, function () { ask("Remove"); });
        var grid = h("label", "ui-check arr-grid"), gridBox = h("input");
        grid.setAttribute("data-ui", "CheckBox");
        gridBox.type = "checkbox";
        gridBox.addEventListener("change", function () { ask("Grid", gridBox.checked); });
        grid.appendChild(gridBox);
        grid.appendChild(h("span", "ui-check-text", W.TouchController_Arrange_Grid));
        var name = textBox(W.Extras_TouchController_PadName, 40, "Name");
        var fit = button(W.TouchController_Arrange_AutoFit, function () { ask("AutoFit"); });
        fit.title = W.TouchController_Arrange_AutoFitTooltip;
        var end = h("div", "arr-end");
        var done = button(W.TouchController_Arrange_Done, function () { ask("Done"); }, "ui-button ember-primary");
        end.appendChild(done);
        end.appendChild(button(W.Common_Cancel, function () { ask("Cancel"); }));
        [add, remove, grid, name, fit, end].forEach(function (p) { tools.appendChild(p); });
        el.appendChild(tools);

        // The picked control (PickedRow): its choice and its label. The line
        // stays when nothing is picked, so that the pad does not jump under the
        // pointer that picks.
        var picked = h("div", "arr-tools arr-picked"), track = h("div", "segment-track");
        track.setAttribute("role", "radiogroup");
        var segments = [true, false].map(function (first) {
            var b = h("button", "segment");
            b.type = "button";
            b.setAttribute("role", "radio");
            b.addEventListener("click", function () { ask("Choose", first); });
            track.appendChild(b);
            return b;
        });
        picked.appendChild(track);
        var label = textBox(W.TouchController_Arrange_Label, 16, "Label");
        label.classList.add("arr-label");
        picked.appendChild(label);
        var notice = h("span", "arr-notice");
        notice.setAttribute("aria-live", "polite");
        picked.appendChild(notice);
        el.appendChild(picked);

        // The display, in its pixels.
        var room = h("div", "arr-room"), screen = h("div", "arr-screen");
        screen.tabIndex = 0;
        screen.setAttribute("role", "application");
        screen.setAttribute("aria-label", W.TouchController_Arrange_Title);
        var along = h("div", "arr-middle"), down = h("div", "arr-middle"), grip = gripMark();
        [along, down, grip].forEach(function (p) { screen.appendChild(p); });
        room.appendChild(screen);
        el.appendChild(room);
        document.body.appendChild(el);

        // A text the window has, sent as it is typed (TextChanged).
        function textBox(words, most, call) {
            var box = h("input", "text-box");
            box.type = "text";
            box.maxLength = most;
            box.spellcheck = false;
            box.autocomplete = "off";
            box.placeholder = words;
            box.setAttribute("aria-label", words);
            box.addEventListener("input", function () { ask(call, box.value); });
            return box;
        }
        // The page's own text stays while it is typed in.
        function said(box, words) { if (document.activeElement !== box && box.value !== words) box.value = words; }

        // Add's list. The page's menus open no menu of their own, so a group's
        // list opens in the place of the first.
        function menu(entries) {
            kit.contextMenu(add, entries.map(function (e) {
                var inner = list(e.Entries);
                return { words: str(e.Header), enabled: true, run: function () {
                    if (inner.length) menu(inner);
                    else ask("Add", { kind: e.Kind, code: e.Code });
                } };
            }));
        }

        // The scale the display fits its room at, and what is drawn by it.
        var scale = 1;
        function placed() {
            var w = Math.max(1, num(win.ScreenWidth)), t = Math.max(1, num(win.ScreenHeight));
            var has = room.getBoundingClientRect();
            scale = Math.max(0.05, Math.min(has.width / w, has.height / t));
            screen.style.width = w + "px";
            screen.style.height = t + "px";
            screen.style.transform = "translate(" + Math.max(0, (has.width - w * scale) / 2) + "px, " +
                Math.max(0, (has.height - t * scale) / 2) + "px) scale(" + scale + ")";
            // DrawGrid: a dot at each place a control's middle snaps to, and
            // the two lines through the screen's middle. The dots keep their
            // size on the page.
            var on = win.GridOn === true, step = num(win.GridStep), r = 1.25 / scale;
            screen.style.backgroundImage = on && step > 0
                ? "radial-gradient(circle at center, var(--SteelLineBrush) " + r + "px, transparent " + (r + 0.5 / scale) + "px)" : "";
            screen.style.backgroundSize = step + "px " + step + "px";
            screen.style.backgroundPosition = (num(win.GridX) - step / 2) + "px " + (num(win.GridY) - step / 2) + "px";
            var line = Math.max(num(win.MiddleLine), 1 / scale);
            box(along, 0, t / 2 - line / 2, w, line);
            box(down, w / 2 - line / 2, 0, line, t);
            along.hidden = down.hidden = !on;
        }
        function box(part, left, top, width, height) {
            part.style.left = left + "px";
            part.style.top = top + "px";
            part.style.width = width + "px";
            part.style.height = height + "px";
        }

        function gripped() {
            box(grip, num(win.GripLeft), num(win.GripTop), num(win.GripWidth), num(win.GripHeight));
            grip.style.borderRadius = num(win.GripHeight) / 2 + "px";
            grip.style.borderWidth = num(win.GripEdge) + "px";
            grip.classList.toggle("lit", win.GripLit === true);
        }

        // SyncPanel.
        function panel() {
            add.disabled = win.CanAdd !== true;
            remove.disabled = win.CanRemove !== true;
            fit.hidden = win.CanAutoFit !== true;
            gridBox.checked = win.GridOn === true;
            if (UI && UI.refresh) UI.refresh(gridBox);
            said(name, str(win.PadName));
            var kind = str(win.PickedKind), two = CHOICES[kind];
            track.hidden = !two;
            segments.forEach(function (b, i) {
                b.textContent = two ? two[i] : "";
                var held = win.FirstChoice === (i === 0);
                b.setAttribute("aria-checked", held ? "true" : "false");
                b.tabIndex = held ? 0 : -1;
            });
            label.hidden = !kind;
            said(label, str(win.PickedLabel));
            notice.textContent = str(win.NoticeLine);
        }

        // The controls, the lowest first, each a picture at its place.
        var marks = new Map();
        function controls() {
            var now = list(win.Controls);
            marks.forEach(function (one, c) {
                if (now.indexOf(c) >= 0) return;
                one.close();
                marks.delete(c);
            });
            now.forEach(function (c) { if (!marks.has(c)) marks.set(c, mark(c)); });
        }
        // A new picture takes the place of the one before once it is loaded, so
        // that nothing blinks. One is loaded at a time, since a control that is
        // being sized has a new one with every step.
        function mark(c) {
            var own = new kit.Source(), img = h("img"), shown = "", loads = false;
            img.hidden = true;
            screen.insertBefore(img, grip);
            function place() { return [num(c.Left), num(c.Top), num(c.Width), num(c.Height)]; }
            function put(at) { box(img, at[0], at[1], at[2], at[3]); }
            function picture() {
                var url = str(c.Picture);
                if (url === shown) put(place());
                if (url === shown || loads || !url) return;
                var next = h("img"), at = place();
                loads = true;
                next.alt = "";
                next.draggable = false;
                next.onload = next.onerror = function (e) {
                    loads = false;
                    if (!img.isConnected) return;
                    var last = str(c.Picture) === url;
                    if (e.type === "load") {
                        shown = url;
                        img.replaceWith(next);
                        img = next;
                        put(last ? place() : at);
                    }
                    // The box lets go of a picture that a newer one replaced.
                    if (!last) picture();
                };
                next.src = url;
            }
            // The box says a control's place, size and picture one after the
            // other.
            own.watch(c, ["Left", "Top", "Width", "Height", "Picture"], function () { own.frame(picture); });
            picture();
            return { close: function () { own.close(); img.remove(); } };
        }

        // The pointers on the pad, in the display's pixels. A move is sent once
        // a frame, the last one of it.
        var moves = Object.create(null), frame = 0;
        function point(e) {
            var r = screen.getBoundingClientRect();
            return { id: e.pointerId, touch: e.pointerType === "touch", x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
        }
        function moved() {
            if (frame) window.cancelAnimationFrame(frame);
            frame = 0;
            Object.keys(moves).forEach(function (id) { ask("Move", moves[id]); });
            moves = Object.create(null);
        }
        var held = Object.create(null); // whether each pointer down is a finger
        src.listen(screen, "pointerdown", function (e) {
            if (e.pointerType === "mouse" && e.button !== 0) return;
            e.preventDefault();
            // The keys work on the pad from here on, and not in a text box.
            screen.focus({ preventScroll: true });
            screen.setPointerCapture(e.pointerId);
            var p = point(e);
            held[e.pointerId] = p.touch;
            p.scale = scale;
            ask("Down", p);
        });
        src.listen(screen, "pointermove", function (e) {
            if (!(e.pointerId in held)) return;
            moves[e.pointerId] = point(e);
            if (!frame) frame = window.requestAnimationFrame(moved);
        });
        function lifted(id, how) {
            if (!(id in held)) return;
            var touch = held[id];
            delete held[id];
            moved();
            ask(how, { id: +id, touch: touch });
        }
        src.listen(screen, "pointerup", function (e) { lifted(e.pointerId, "Up"); });
        src.listen(screen, "pointercancel", function (e) { lifted(e.pointerId, "Lost"); });
        src.listen(screen, "lostpointercapture", function (e) { lifted(e.pointerId, "Lost"); });
        src.listen(screen, "contextmenu", function (e) { e.preventDefault(); });

        // The keys, while no text is typed (OnPreviewKeyDown): the arrows move
        // the picked control wherever else the focus stands. They reach nothing
        // of the page under the window.
        src.listen(el, "keydown", function (e) {
            e.stopPropagation();
            if (e.key === "Tab") {
                around(e);
                return;
            }
            var types = e.target instanceof HTMLInputElement && e.target.type === "text";
            if (types || KEYS.indexOf(e.key) < 0) return;
            if (!str(win.PickedKind) && e.key.indexOf("Page") !== 0) return;
            e.preventDefault();
            ask("Key", { key: e.key, shift: e.shiftKey });
        });
        // Tab stays inside the window.
        function around(e) {
            var all = Array.prototype.filter.call(el.querySelectorAll("button, input, [tabindex='0']"),
                function (p) { return !p.disabled && p.tabIndex >= 0 && p.offsetParent !== null; });
            if (!all.length) return;
            var i = all.indexOf(document.activeElement), last = all.length - 1;
            if (e.shiftKey ? i > 0 : i >= 0 && i < last) return;
            e.preventDefault();
            all[e.shiftKey ? last : 0].focus();
        }

        if (UI && UI.upgrade) UI.upgrade(el);
        src.watch(win, ["ScreenWidth", "ScreenHeight", "GridOn", "GridX", "GridY", "GridStep", "MiddleLine"], placed);
        src.watch(win, ["GripLeft", "GripTop", "GripWidth", "GripHeight", "GripEdge", "GripLit"], gripped);
        src.watch(win, ["CanAdd", "CanRemove", "CanAutoFit", "GridOn", "PadName", "PickedKind", "FirstChoice", "PickedLabel", "NoticeLine"], panel);
        src.watch(win, "Controls", controls);
        var sized = new ResizeObserver(placed);
        sized.observe(room);
        placed();
        gripped();
        panel();
        controls();
        ask("Shown", true);
        src.every(BEAT_MS, function () { ask("Shown"); });
        screen.focus({ preventScroll: true });

        return {
            win: win,
            close: function () {
                Object.keys(held).forEach(function (id) { lifted(id, "Lost"); });
                if (frame) window.cancelAnimationFrame(frame);
                sized.disconnect();
                marks.forEach(function (c) { c.close(); });
                src.close();
                el.remove();
                if (before && before.isConnected && typeof before.focus === "function") before.focus({ preventScroll: true });
            }
        };
    }

    // GripMark and its three dots (GripDots).
    function gripMark() {
        var grip = h("div", "arr-grip"), svg = document.createElementNS(SVG, "svg");
        svg.setAttribute("viewBox", "0 0 16.2 3.2");
        svg.setAttribute("aria-hidden", "true");
        [1.6, 8.1, 14.6].forEach(function (x) {
            var dot = document.createElementNS(SVG, "circle");
            dot.setAttribute("cx", String(x));
            dot.setAttribute("cy", "1.6");
            dot.setAttribute("r", "1.6");
            svg.appendChild(dot);
        });
        grip.appendChild(svg);
        return grip;
    }
})(window);
