// The Record a Gesture dialog: PadForge's TouchpadGestureRecorderDialog
// (Views/TouchpadGestureRecorderDialog.xaml and .xaml.cs, bb59658c8) as the
// box holds it open for a pad. The Touchpad card's Record asks the pad's
// page for it (PadViewModel.Touchpad.cs 815-826, PadPage.xaml.cs
// 4796-4812), and the pad's TouchpadRecorder then holds the dialog
// (model/TouchpadRecorder.cs) until it closes, when it goes back to null.
// The box runs the dialog's own handlers: the page draws the dialog from
// the members the box sends, and sends each change as a set and each click
// and mouse event as a call. The box answers a set with the member's
// value, and sends every other member the handler changed after a set or a
// call (model/TouchpadRecorder.cs, Changed).
//
// The surface shows what the dialog's canvas holds (Marks): each finger's
// stroke and, while the finger is down, the mark at its end (BeginFinger,
// 304-336). Record opens the dialog only for a slot whose picked device has
// a touchpad (PadPage.xaml.cs 1109 and 1353, PadViewModel.Touchpad.cs 818
// and 1609-1662), so the engine's ticks draw the touchpad's fingers on the
// box (ApplyEngineTick, 157-212). With no device the dialog draws from the
// mouse, a pen or a finger on the surface, which only a call of the command
// on a slot with no touchpad device reaches, as in PadForge. For that path
// the page sends the mouse, as WPF raises MouseDown, MouseMove and MouseUp
// on the canvas (46-48). It sends no pen and no finger: on Windows the
// canvas's StylusDown handler starts a stroke for them that no handler
// ends (257-263), which model/TouchpadRecorder.cs traces.
//
// BoxDialogWindow (pages/profiles.js) draws the window, and the section
// kit (pages/pad-kit.js) its rows. While the window is open the box
// refuses every set and call outside it, and the page under it takes no
// press and no focus.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the markup names. The title, the line under it, the hint
    // beside More and every line the dialog writes come from the box.
    var SW = BoxWords({
        Common_Clear: "Clear", // 109
        Common_Cancel: "Cancel", // 63
        Common_Save: "Save", // 62
        Recorder_NameLabel: "Name", // 3145
        Recorder_NamePlaceholder: "Name this gesture", // 3146
        Common_More: "More", // 79
        Recorder_SampleCount_Label: "Samples to Capture", // 3142
        Recorder_SampleCount_Hint: "3 is the standard. More samples give a surer match, and fewer are quicker to record." // 3144
    });

    var NS = "http://www.w3.org/2000/svg";

    function model() { return global.padforge && global.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v : []; }
    function num(v) { return typeof v === "number" && isFinite(v) ? v : 0; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function el(tag, cls, text, parent) {
        var e = h(tag, cls, text);
        if (parent) parent.appendChild(e);
        return e;
    }
    function button(cls, text) {
        var b = h("button", "ui-button " + cls, text);
        b.type = "button";
        return b;
    }
    function refresh(e) { if (UI && UI.refresh) UI.refresh(e); }

    // Whether a key was the input the page took last, which InitialFocus
    // reads as KeyboardPopup.FromKeyboard (Common/KeyboardPopup.cs 27), as
    // pages/devices-pair.js follows it. The key that opens the dialog comes
    // before the dialog, so the page follows its input from the start.
    var keyLast = false;
    ["keydown", "keyup"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = true; }, true);
    });
    ["pointerdown", "pointerup", "wheel"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = false; }, { capture: true, passive: true });
    });

    // The window drawn now, or null.
    var shown = null;

    // -- The surface --

    // The dialog draws every stroke with round caps and joins (317-319),
    // which is all the page names. SVG has one cap for both ends of a line.
    var CAPS = { Round: "round" };
    var JOINS = { Round: "round" };

    // One mark (model/TouchpadRecorder.cs, RecorderMark): a Polyline
    // through its points in its stroke, or an Ellipse in its fill, at its
    // place on the canvas (Canvas.Left and Canvas.Top) and its size.
    function markShape(m) {
        if (m.Kind === "Polyline") {
            var pts = list(m.Points), text = [];
            for (var i = 0; i + 1 < pts.length; i += 2) text.push(num(pts[i]) + "," + num(pts[i + 1]));
            var line = document.createElementNS(NS, "polyline");
            line.setAttribute("points", text.join(" "));
            line.setAttribute("fill", "none");
            line.setAttribute("stroke-width", String(num(m.StrokeThickness)));
            line.style.stroke = str(m.Stroke) || "none";
            var cap = CAPS[m.StrokeStartLineCap], join = JOINS[m.StrokeLineJoin];
            if (cap) line.setAttribute("stroke-linecap", cap);
            if (join) line.setAttribute("stroke-linejoin", join);
            return line;
        }
        if (m.Kind === "Ellipse") {
            var w = num(m.Width), ht = num(m.Height);
            var dot = document.createElementNS(NS, "ellipse");
            dot.setAttribute("cx", String(num(m.Left) + w / 2));
            dot.setAttribute("cy", String(num(m.Top) + ht / 2));
            dot.setAttribute("rx", String(w / 2));
            dot.setAttribute("ry", String(ht / 2));
            dot.style.fill = str(m.Fill) || "none";
            return dot;
        }
        return null;
    }

    // The bit of each button in a pointer event's buttons, by its number in
    // button: 0 the main button, 1 the middle, 2 the second, 3 back and 4
    // forward, which the box names as WPF does (model/PageRoot.TouchpadRecorder.cs,
    // ButtonOf).
    var BUTTON_BITS = [1, 4, 2, 8, 16];

    // The mouse on the canvas while the strokes come from it. A press and a
    // release go for every button, as WPF raises MouseDown and MouseUp for
    // each, and the handlers act on the left one only (268 and 288). A move
    // goes while the left button is down, since the handler does nothing
    // with it up (278). Each goes with its point in the canvas's units and
    // whether the left button is down after it (DrawingCanvas_MouseDown,
    // MouseMove and MouseUp, 265-292). The canvas holds the mouse from the
    // left press to the left release (CaptureMouse and ReleaseMouseCapture,
    // 271 and 290), so a stroke goes on past the surface's edge, its points
    // off the canvas as GetPosition gives them. A button that goes down or
    // up while another is held raises a move that names it (Pointer Events,
    // chorded buttons), which goes as a press or a release.
    //
    // The left press is the canvas's, and no drag of the window starts from
    // it (272, pages/profiles.js dialogPointer). A press leaves the focus
    // where it is, as a press on the canvas, which takes no focus, leaves it.
    // The canvas has no menu. While the strokes come from a touchpad
    // (HasLiveDevice) the handlers return at once, so the page sends
    // nothing, and a left press on the surface moves the window as a press
    // on any part that takes no click does (DialogWindow.cs 61-65 and
    // 111-127).
    function mouse(v, canvas) {
        var d = v.obj, src = v.src;
        function sends(e) { return e.pointerType === "mouse" && d.HasLiveDevice !== true && shown === v; }
        function send(name, e, which) {
            if (!src.has(d, name)) return;
            var r = canvas.getBoundingClientRect();
            var sx = r.width > 0 ? num(d.SurfaceWidth) / r.width : 1, sy = r.height > 0 ? num(d.SurfaceHeight) / r.height : 1;
            var arg = { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy, left: (e.buttons & 1) !== 0 };
            if (which != null) arg.button = which;
            src.invoke(d, name, arg);
        }
        function hold(e) {
            if (e.button === 0 && !canvas.hasPointerCapture(e.pointerId)) canvas.setPointerCapture(e.pointerId);
        }
        function release(e) {
            if (e.button === 0 && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
        }
        canvas.addEventListener("pointerdown", function (e) {
            if (!sends(e) || !(e.button >= 0 && e.button < BUTTON_BITS.length)) return;
            hold(e);
            send("DrawingCanvas_MouseDown", e, e.button);
        });
        canvas.addEventListener("pointermove", function (e) {
            if (!sends(e)) return;
            if (e.button >= 0) {
                if (e.button >= BUTTON_BITS.length) return;
                if ((e.buttons & BUTTON_BITS[e.button]) !== 0) {
                    hold(e);
                    send("DrawingCanvas_MouseDown", e, e.button);
                } else {
                    send("DrawingCanvas_MouseUp", e, e.button);
                    release(e);
                }
                return;
            }
            if ((e.buttons & 1) !== 0) send("DrawingCanvas_MouseMove", e, null);
        });
        canvas.addEventListener("pointerup", function (e) {
            if (!sends(e) || !(e.button >= 0 && e.button < BUTTON_BITS.length)) return;
            send("DrawingCanvas_MouseUp", e, e.button);
        });
        canvas.addEventListener("mousedown", function (e) {
            e.preventDefault();
            if (e.button === 0 && d.HasLiveDevice !== true) e.stopPropagation();
        });
        canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    }

    // The surface (35-54): a Border 220 tall with corners 8 and a line of 1
    // in the soft steel line on the steel field. In it the canvas, which
    // clips what it draws to its own box and keeps left to right in every
    // language (39-42), and over the canvas the line that says where the
    // strokes come from, which takes no press (DeviceLabel, 50-52). The
    // marks are drawn in the canvas's units, which the box gives it
    // (SurfaceWidth and SurfaceHeight).
    function surface(v) {
        var d = v.obj, src = v.src;
        var border = h("div", "rc-surface");
        var grid = el("div", "rc-grid", null, border);
        var canvas = el("div", "rc-canvas", null, grid);
        canvas.dir = "ltr";
        var svg = document.createElementNS(NS, "svg");
        svg.setAttribute("class", "rc-marks");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        svg.setAttribute("preserveAspectRatio", "none");
        canvas.appendChild(svg);
        var label = el("div", "rc-device", null, grid);
        function labelShown() { label.textContent = str(d.DeviceLabelText); }
        labelShown();
        src.watch(d, "DeviceLabelText", labelShown);
        function draw() {
            svg.setAttribute("viewBox", "0 0 " + num(d.SurfaceWidth) + " " + num(d.SurfaceHeight));
            svg.textContent = "";
            list(d.Marks).forEach(function (m) {
                var shape = m && typeof m === "object" ? markShape(m) : null;
                if (shape) svg.appendChild(shape);
            });
        }
        draw();
        src.watch(d, ["Marks", "SurfaceWidth", "SurfaceHeight"], draw);
        mouse(v, canvas);
        return border;
    }

    // -- The rows --

    // What to do next and how many samples are taken (56-67): StatusText,
    // read out politely, and beside it SamplesText (DialogFigureNote).
    function statusLine(v) {
        var d = v.obj, src = v.src;
        var line = h("div", "rc-status-line");
        var status = el("div", "rc-status", null, line);
        status.setAttribute("aria-live", "polite");
        var samples = el("div", "rc-samples", null, line);
        function sync() {
            status.textContent = str(d.StatusTextText);
            samples.textContent = str(d.SamplesTextText);
        }
        sync();
        src.watch(d, ["StatusTextText", "SamplesTextText"], sync);
        return line;
    }

    // The name row (69-76): its label (DialogLabelNarrow) and the name box
    // (DialogTextBox), which takes the rest of the row. The box's text is
    // the dialog's own, and each change of it runs NameBox_TextChanged
    // (417-418), which says on the line under it what stops a save and
    // turns Save on or off (ValidateSave, 420-438). So the page sets the
    // text on the box as it is typed, as pages/pad-macros.js sends a
    // macro's name (nameBox). The box answers each set with the text. An
    // answer to a set still waiting leaves the text alone, and a text
    // nobody here typed replaces it. settle waits on the same list of sets,
    // so the list is emptied and never replaced.
    function nameRow(v, Kit) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        row.classList.add("rc-name-row");
        var input = v.name = Kit.keyboardRing(src, h("input", "text-box pr-dlg-name rc-name"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.placeholder = SW.Recorder_NamePlaceholder;
        input.setAttribute("aria-label", SW.Recorder_NameLabel);
        input.setAttribute("data-fills", "");
        var put = Kit.textSelection(src, input), waiting = [], typed = 0;
        put(str(d.NameBoxText), false);
        input.addEventListener("input", function () {
            var t = input.value, round = ++typed;
            waiting.push(t);
            src.set(d, "NameBoxText", t);
            src.settle(d, "NameBoxText", function (now) {
                if (round !== typed) return;
                put(str(now), true);
            }, waiting);
        });
        src.watch(d, "NameBoxText", function (now) {
            var t = str(now), i = waiting.indexOf(t);
            if (i >= 0) {
                waiting.splice(0, i + 1);
                if (!waiting.length) put(t, true);
                return;
            }
            waiting.length = 0;
            put(t, false);
        });
        row.add(h("div", "pr-dlg-label rc-label", SW.Recorder_NameLabel), input);
        return row;
    }

    // ValidationText (79-80): why the gesture cannot be saved, read out
    // politely, taking no room while it is collapsed (ShowProblem,
    // 442-446).
    function validationLine(v) {
        var d = v.obj, src = v.src;
        var line = h("div", "rc-validation");
        line.setAttribute("aria-live", "polite");
        function sync() {
            line.textContent = str(d.ValidationTextText);
            line.hidden = d.ValidationTextVisible !== true;
        }
        sync();
        src.watch(d, ["ValidationTextText", "ValidationTextVisible"], sync);
        return line;
    }

    // More (82-101): DialogMoreRow, open where the box has it open, its
    // hint the dialog's, and the page tells the box when it opens or
    // closes. In it the sample count's row, 44 tall at the least: its label
    // (DialogLabel), the picker of 1, 3 and 5 by place (SelectedIndex,
    // SampleCountBox_SelectionChanged 216-224) and its reset
    // (ResetSampleCount_Click, DialogSettingResets.cs 145-151), which shows
    // and works as the picker does (96). Under the row the note (DialogNote).
    function moreRow(v, Kit, Win, parent) {
        var d = v.obj, src = v.src;
        var more = Win.moreRow(parent, {
            id: "rc-dlg-more-site", header: SW.Common_More, hint: str(d.GestureMoreHint), expanded: d.GestureMoreIsExpanded === true
        });
        more.toggle.addEventListener("click", function () {
            src.set(d, "GestureMoreIsExpanded", more.node.classList.contains("expanded"));
            src.settle(d, "GestureMoreIsExpanded", function (now) { more.expand(now === true); });
        });
        src.watch(d, "GestureMoreIsExpanded", function (now) { more.expand(now === true); });
        src.watch(d, "GestureMoreHint", function (t) { more.hint(str(t)); });
        var row = Kit.settingRow({ minHeight: 44 });
        var items = list(d.SampleCountBoxItems).map(function (t) { return { text: str(t) }; });
        var picker = Kit.comboBox(src, d, "SampleCountBoxSelectedIndex", items,
            { byIndex: true, minWidth: 72, label: SW.Recorder_SampleCount_Label });
        picker.classList.add("rc-select");
        var slot = h("span", "rc-picker-slot");
        slot.appendChild(picker);
        var reset = Kit.settingReset(src, d, "ResetSampleCount_Click", SW.Recorder_SampleCount_Label);
        function state() {
            var on = d.SampleCountBoxIsEnabled === true, visible = d.SampleCountBoxVisible === true;
            picker.disabled = !on;
            refresh(picker);
            slot.hidden = !visible;
            reset.setEnabled(on);
            reset.hidden = !visible;
        }
        state();
        src.watch(d, ["SampleCountBoxIsEnabled", "SampleCountBoxVisible"], state);
        row.add(h("div", "pr-dlg-label", SW.Recorder_SampleCount_Label), slot, reset);
        more.site.appendChild(row);
        el("div", "rc-note", SW.Recorder_SampleCount_Hint, more.site);
        return more;
    }

    // -- The window --

    // The foot (19-30): Clear leads it (DialogQuietButton), which starts the
    // samples over (TryAgainBtn_Click, 402-413), and Cancel, the dialog's
    // cancel, and Save stand at its end. Save is on while the box says
    // (SaveBtn.IsEnabled, ValidateSave 420-438), and closes the dialog once
    // the gesture is kept (SaveBtn_Click, 462-483).
    function foot(v, Kit) {
        var d = v.obj, src = v.src;
        var clear = Kit.commandButton(src, button("rc-clear", SW.Common_Clear), d, "TryAgainBtn_Click");
        var cancel = button("pr-dlg-button", SW.Common_Cancel);
        cancel.addEventListener("click", function () { v.cancel(); });
        var save = button("ember-primary pr-dlg-button", SW.Common_Save);
        function saveShown() { save.disabled = d.SaveBtnIsEnabled !== true || !src.has(d, "SaveBtn_Click"); }
        saveShown();
        src.watch(d, "SaveBtnIsEnabled", saveShown);
        save.addEventListener("click", function () {
            if (shown === v && d.SaveBtnIsEnabled === true && src.has(d, "SaveBtn_Click")) src.invoke(d, "SaveBtn_Click");
        });
        [clear, cancel, save].forEach(function (e) { v.foot.appendChild(e); });
    }

    // The body (32-102) in its order: the surface, the status line, the
    // name row, the line under it and More. Escape and Cancel close the
    // dialog with no gesture kept (IsCancel, 24). No button is the default,
    // so Enter does nothing of the window's.
    function openWindow(pad, d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        var src = v.src;
        v.pad = pad;
        v.cancel = function () {
            if (shown === v && src.has(d, "Cancel")) src.invoke(d, "Cancel");
        };
        Win.frame(v, str(d.Title), { id: "rc-dlg", cls: "rc-dialog" });
        function subtitle() { Win.subtitle(v, str(d.Subtitle)); }
        subtitle();
        src.watch(d, "Subtitle", subtitle);
        var stack = el("div", "pr-dlg-stack", null, v.body);
        stack.appendChild(surface(v));
        stack.appendChild(statusLine(v));
        stack.appendChild(nameRow(v, Kit));
        stack.appendChild(validationLine(v));
        moreRow(v, Kit, Win, stack);
        foot(v, Kit);
        var fromKeyboard = keyLast;
        Win.mount(v);
        Win.run(v);
        // InitialFocus.First on the body (32, Common/InitialFocus.cs
        // 34-48): when a key opened the dialog, its first control takes the
        // focus, the name box, and when the mouse did, nothing does.
        if (fromKeyboard && !v.frame.contains(document.activeElement)) v.name.focus({ preventScroll: true });
    }

    function closeWindow(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- Following the box --

    // The dialog of the first pad whose TouchpadRecorder holds one, from
    // each graph on. The box opens one at a time, since it refuses every
    // other call while one is open.
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, padsSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (padsSrc) padsSrc.close();
            padsSrc = null;
            closeWindow(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            function sync() {
                var pad = list(root.Pads).filter(function (p) { return known(p) && known(p.TouchpadRecorder); })[0];
                var d = pad ? pad.TouchpadRecorder : null;
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeWindow(!d);
                if (d) openWindow(pad, d, before);
            }
            function pads() {
                if (padsSrc) padsSrc.close();
                padsSrc = new Kit.Source();
                list(root.Pads).forEach(function (p) {
                    if (known(p)) padsSrc.watch(p, "TouchpadRecorder", sync);
                });
                sync();
            }
            rootSrc.watch(root, "Pads", pads);
            pads();
        });
    }

    follow();
})(window);
