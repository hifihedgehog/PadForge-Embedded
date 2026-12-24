// Checks the Record a Gesture window (Views/TouchpadGestureRecorderDialog.xaml)
// through the page on a box. The box runs PadForge's dialog as the pad's
// TouchpadRecorder (model/TouchpadRecorder.cs) and the page
// draws it (pages/pad-recorder.js).
//
// mode "card" is the path a person takes. Record New Gesture shows only
// for a slot whose device has a touchpad (PadPage.xaml.cs 1109 and 1353),
// and then the dialog mirrors that touchpad from the engine's ticks
// (TouchpadGestureRecorderDialog.xaml.cs 154-212). The run needs the test
// DualSense that tools/linux-probe/uhid-persona.c makes, run
// as "stroke 33": its finger comes down every 1.5 s at 20 percent of the
// pad and moves in a straight line to 80 percent over 0.6 s. The run makes
// an Xbox controller holding that device, as Add a Controller's tiles make
// one (MainWindow.xaml.cs 6264-6281 at bb59658c8), turns its gestures on, opens Custom
// Gestures under Motion & Touch and presses Record New Gesture (PadPage.xaml
// 10518). In the window it checks the words, the label's form (never the
// device's name), a stroke as the box draws it from the touchpad, the
// samples it takes, Clear, the name's checks key by key, More and the
// sample count with its reset, a left press on the surface that moves the
// window, a write to the pad that the box refuses while the window is open,
// and Save, which adds the gesture to the slot's list. Remove (10508) then
// takes it away, and Cancel and Escape close the window with nothing kept.
//
// mode "direct" is the dialog's other branch: no touchpad device, where the
// surface takes the mouse, a pen or a finger (232-292). PadForge's page
// never opens the dialog there, since its card shows only for a touchpad.
// The run reaches it by a direct call of RecordTouchpadGestureCommand on a
// slot with no touchpad device, draws three samples with the real mouse,
// saves the gesture and deletes it by a direct call of
// DeleteTouchpadGestureCommand. Its records say so.
//
// At the end the run closes the window, deletes the gesture it saved, puts
// back what it set and removes the slot it made, whatever happened before.
// Run it on the board with the settings copied first and put back after. The
// notes name no slot, device or gesture: they give counts and PadForge's
// own words.
//
// window.__boxClick holds the run's settings: mode ("card" or "direct") and
// slot, the direct mode's slot (1 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var PAGE = "Views/PadPage.xaml", WIN = "Views/TouchpadGestureRecorderDialog.xaml";
    var out = B.result(WIN);
    var mode = args.mode === "direct" ? "direct" : "card";
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    var NAME = "PageCheckR";
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        title: "Record a Gesture", // 3130
        subtitle: "Draw the shape on the controller\u2019s touchpad. It becomes an input you can map.", // 3131
        waiting: "Draw the gesture here.", // 3132
        waitingDevice: "Draw on the touchpad. The canvas mirrors it live.", // 3133
        labelStart: "Recording from ", labelEnd: ", touchpad 1", // 3134, "Recording from {0}, touchpad {1}"
        none: "Touchpad unavailable. Draw here with the mouse, a pen or a finger.", // 3136
        drawing: "Drawing\u2026", // 3137
        complete: "All samples captured. Name the gesture and click Save.", // 3138
        next: "Sample {0} of {1}", // 3139
        samples: "{0} / {1} samples", // 3140
        samplesOne: "{0} / {1} sample", // 3141
        nameEmpty: "Name required", // 3147
        nameLong: "Name too long (max 64 chars)", // 3148
        nameChar: "Name contains invalid characters", // 3149
        recordNew: "+ Record New Gesture" // 2958
    };
    // The first finger's color, ColdBrush, which the box's dialog takes from
    // App.xaml (model/lines.json, TouchpadGestureRecorderDialog.Values.cs).
    var COLD = "#7CC7EA";
    var padId = null, made = null, startHash = location.hash, gesturesOnWas = null, foldWas = null, fold = null;
    var cooldown0 = null, cooldownSet = false, focused = false, savedItem = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function P() { return M.byId(padId); }
    function rec() { var r = deref(P().TouchpadRecorder); return r && typeof r === "object" && r.$id !== undefined ? M.byId(r.$id) : null; }
    function q(sel) { return document.querySelector(sel); }
    function dlg() { return q(".rc-dialog"); }
    function inDlg(sel) { var d = dlg(); return d ? d.querySelector(sel) : null; }
    function record(file, line, check) { out.records.push({ file: file, line: line, check: check }); }
    function fmt(s, a, b) { return s.replace("{0}", String(a)).replace("{1}", String(b)); }
    function samplesWords(n, target) { return fmt(target === 1 ? W.samplesOne : W.samples, n, target); }
    function samplesNow() { var m = /^(\d+) \//.exec(String(rec().SamplesTextText)); return m ? +m[1] : -1; }
    function gestures() { return list(P().CustomTouchpadGestures).map(deref).filter(Boolean); }
    function named(name) { return gestures().filter(function (g) { return g.Name === name; })[0] || null; }
    function holders() { return list(M.root().Pads).map(deref).filter(function (p) { return p && p.TouchpadRecorder; }).map(function (p) { return p.$id; }); }
    function marks() { return list(rec().Marks); }
    function strokes() { return marks().filter(function (m) { return m && m.Kind === "Polyline"; }); }
    function dots() { return marks().filter(function (m) { return m && m.Kind === "Ellipse"; }); }
    function near(a, b, d) { return Math.abs(a - b) <= d; }

    // What a fresh connection reads.
    function fDeref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function fRec(f) { var r = fDeref(f, f.get(padId, "TouchpadRecorder")); return r && typeof r === "object" ? r : null; }
    function fNamed(f, name) {
        return list(f.get(padId, "CustomTouchpadGestures")).map(function (g) { return fDeref(f, g); }).filter(function (g) { return g && g.Name === name; })[0] || null;
    }
    async function boxReads(what, check) {
        var f = await B.fresh();
        var bad = check(f);
        if (bad) throw new Error("a fresh connection " + bad + " " + what);
        return f;
    }

    // The sets and calls the page sends while act runs, in order.
    async function heard(act) {
        var ownSet = M.set, ownInvoke = M.invoke, got = [];
        M.set = function (obj, prop, value) { got.push({ op: "set", id: obj && obj.$id, prop: prop, value: value }); return ownSet.apply(this, arguments); };
        M.invoke = function (obj, command, arg) { got.push({ op: "invoke", id: obj && obj.$id, command: command, arg: arg }); return ownInvoke.apply(this, arguments); };
        try { await act(); } finally { M.set = ownSet; M.invoke = ownInvoke; }
        return got;
    }
    function said(got) { return got.map(function (g) { return g.op === "set" ? "set " + g.prop : g.command; }).join(", "); }

    // A press on a button: it takes the keyboard, the part that held it
    // loses it, and then the click comes (clicks/shift-window.js).
    async function press(node, what) {
        B.reachable(node, what);
        var had = document.activeElement, left = false;
        function seen() { left = true; }
        var other = !!had && had !== node && had !== document.body;
        if (other) had.addEventListener("blur", seen);
        node.focus();
        await B.sleep(0);
        if (other) {
            had.removeEventListener("blur", seen);
            if (!left) had.dispatchEvent(new FocusEvent("blur", { relatedTarget: node }));
        }
        B.click(node, what);
    }

    async function windowShown(what) {
        var w = await B.waitFor(rec, 8000, "the pad's TouchpadRecorder on the page's model after " + what);
        await B.waitFor(function () {
            var t = inDlg(".pr-dlg-title");
            return shown(dlg()) && shown(inDlg(".rc-canvas")) && t && t.textContent === rec().Title;
        }, 5000, "the window to show after " + what);
        var hold = holders();
        if (hold.length !== 1 || hold[0] !== padId) throw new Error(hold.length + " pads hold a TouchpadRecorder after " + what + ", not the slot alone");
        return w;
    }
    async function windowClosed(what) {
        await B.waitFor(function () { return !P().TouchpadRecorder; }, 8000, "the pad's TouchpadRecorder null on the page's model after " + what);
        await B.waitFor(function () { return !dlg(); }, 3000, "the window to go after " + what);
        await boxReads("after " + what, function (f) { if (fRec(f)) return "still reads the recorder open"; });
    }

    // The words the window shows against the box's: the status, the
    // samples and the line under the name.
    function pageMatches() {
        var r = rec(), v = inDlg(".rc-validation");
        return !!r && inDlg(".rc-status").textContent === r.StatusTextText && inDlg(".rc-samples").textContent === r.SamplesTextText
            && !!v && v.hidden === (r.ValidationTextVisible !== true) && (r.ValidationTextVisible !== true || v.textContent === r.ValidationTextText);
    }
    async function lineReads(words, what) {
        await B.waitFor(function () {
            var r = rec();
            return r && (words === null ? r.ValidationTextVisible === false : r.ValidationTextVisible === true && r.ValidationTextText === words) && pageMatches();
        }, 6000, what + " on the page's model and the page");
    }

    // A name typed over the name box's text with one input event, as a
    // paste puts it there.
    function putName(t) {
        var box = inDlg("input.rc-name");
        box.focus();
        box.value = t;
        box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste", data: t }));
    }

    // The stroke as the box drew it: one stroke and its mark, the stroke's
    // look, the mark at its last point, and the points in surface units.
    function strokeLook(m, dot) {
        if (m.Stroke !== COLD) return "the stroke's color " + text(m.Stroke);
        if (m.StrokeThickness !== 5) return "the stroke's thickness " + text(m.StrokeThickness);
        if (m.StrokeLineJoin !== "Round" || m.StrokeStartLineCap !== "Round" || m.StrokeEndLineCap !== "Round") return "the stroke's joins and caps";
        var pts = list(m.Points), n = pts.length / 2;
        if (!dot) return "no mark with the stroke";
        if (dot.Fill !== COLD || dot.Width !== 16 || dot.Height !== 16) return "the mark's look";
        if (!near(dot.Left + 8, pts[2 * n - 2], 0.02) || !near(dot.Top + 8, pts[2 * n - 1], 0.02)) return "the mark off the stroke's last point";
        return null;
    }
    // The page's drawing of the box's marks, read with the box's.
    function pageDraws() {
        var svg = inDlg("svg.rc-marks"), s = strokes(), d = dots();
        if (!svg || s.length !== 1 || d.length !== 1) return false;
        var lines = svg.querySelectorAll("polyline"), rings = svg.querySelectorAll("ellipse");
        if (lines.length !== 1 || rings.length !== 1) return false;
        var pairs = (lines[0].getAttribute("points") || "").trim().split(/\s+/).length;
        var r = rings[0];
        return pairs === list(s[0].Points).length / 2 && lines[0].getAttribute("stroke-width") === "5"
            && near(+r.getAttribute("cx"), d[0].Left + 8, 0.02) && near(+r.getAttribute("cy"), d[0].Top + 8, 0.02)
            && svg.getAttribute("viewBox") === "0 0 " + rec().SurfaceWidth + " " + rec().SurfaceHeight;
    }

    function strip() { return [].slice.call(document.querySelectorAll(".section-strip-button")); }
    async function toSection(i, what) {
        await B.section(made, what);
        await B.waitFor(function () { return strip()[i].getAttribute("aria-checked") === "true"; }, 6000, what + " shown");
    }
    function recordButton() { return fold && fold.querySelector(".record-gesture"); }

    // -- The card mode --

    async function card() {
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
        });
        if (devs.length !== 1) throw new Error(devs.length + " connected rows carry the test DualSense's names, not 1");
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        var pi = await B.waitFor(function () {
            var add = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; });
            return add.length === 1 ? add[0] + 1 : false;
        }, 10000, "the new controller in the sidebar") - 1;
        made = pi;
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasTouchpad === true && Array.isArray(p.CustomTouchpadGestures) && p;
        }, 15000, "the controller's device with a touchpad");
        padId = pad.$id;
        if (named(NAME)) throw new Error("the slot lists a gesture with the run's name before the run");
        var count0 = gestures().length;
        cooldown0 = P().TouchpadCooldownMs;
        gesturesOnWas = P().TouchpadGesturesEnabled;
        if (gesturesOnWas !== true) {
            M.set(P(), "TouchpadGesturesEnabled", true);
            await B.waitFor(function () { return P().TouchpadCustomSectionEnabled === true; }, 8000, "Custom Gestures on with the gestures");
        }
        out.notes.push("made a slot holding the test DualSense, with " + count0 + " custom gestures and gestures " + (gesturesOnWas === true ? "on" : "turned on"));

        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        await B.waitFor(function () { return strip().length > 5; }, 10000, "the section strip");
        await toSection(3, "Motion & Touch");
        fold = await B.waitFor(function () {
            var f = q('#pad-section-host [data-name="TabTouchpad"] .fold-card[data-state-key="Pad.Touch.Custom"]');
            return shown(f) && f;
        }, 10000, "the Custom Gestures fold");
        foldWas = fold.classList.contains("expanded");
        if (!foldWas) {
            B.click(fold.querySelector(":scope > .fold-line > .fold-head"), "the Custom Gestures fold's head");
            await B.waitFor(function () { return fold.classList.contains("expanded"); }, 5000, "Custom Gestures open");
        }
        var button = await B.waitFor(function () { var b = recordButton(); return shown(b) && !b.disabled && b; }, 8000, "Record New Gesture enabled");
        if (button.textContent !== W.recordNew) throw new Error("the button reads " + text(button.textContent));

        // Record New Gesture: the window opens on the slot's touchpad.
        B.step("Record New Gesture");
        var g0 = await heard(function () { return press(button, "Record New Gesture"); });
        if (said(g0) !== "RecordTouchpadGestureCommand" || g0[0].id !== padId) throw new Error("Record New Gesture sent " + said(g0) + ", not RecordTouchpadGestureCommand on the slot");
        var r0 = await windowShown("Record New Gesture");
        if (rec().Title !== W.title || rec().Subtitle !== W.subtitle) throw new Error("the window's title or the line under it are not PadForge's words");
        if (inDlg(".pr-dlg-subtitle").textContent !== W.subtitle) throw new Error("the page shows another line under the title");
        if (rec().HasLiveDevice !== true) throw new Error("the box reads no touchpad for the dialog");
        var label = String(rec().DeviceLabelText);
        var labelForm = label.indexOf(W.labelStart) === 0 && label.slice(-W.labelEnd.length) === W.labelEnd && label.length > W.labelStart.length + W.labelEnd.length;
        if (!labelForm) throw new Error("the label does not read Recorder_TargetDevice_Format with a name and touchpad 1");
        if (inDlg(".rc-device").textContent !== label) throw new Error("the page's label differs from the box's");
        if (rec().SampleCountBoxSelectedIndex !== 1 || list(rec().SampleCountBoxItems).join("|") !== "1|3|5") throw new Error("the sample count does not list 1, 3 and 5 with 3 picked");
        await boxReads("after Record New Gesture", function (f) {
            var w = fRec(f);
            if (!w) return "reads no recorder";
            if (w.HasLiveDevice !== true || w.DeviceLabelText !== label) return "reads another label or no touchpad";
        });
        record(PAGE, 10518, "Record New Gesture, enabled once the slot's gestures are on, sends RecordTouchpadGestureCommand on the slot: the slot alone holds a TouchpadRecorder, read on a fresh connection, " +
            "and the page shows the window titled " + text(W.title) + " with the line under it, the label in Recorder_TargetDevice_Format's form for touchpad 1, and 1, 3 and 5 samples with 3 picked");

        // A left press on the surface moves the window, since the dialog's
        // mouse handlers return at once with a touchpad (265-292) and
        // DialogWindow moves on a press nothing handled (DialogWindow.cs
        // 57-65). The box hears no mouse. The window's move takes every
        // pointer move ahead of the rest of the page (pages/profiles.js,
        // dialogPointer), so the moves go to cdp.py's binding a short wait
        // apart, as clicks/remote-assignments.js sends them, not through the
        // kit's mouse, which waits to see each one.
        B.step("a press on the surface");
        var c = inDlg(".rc-canvas").getBoundingClientRect(), f0 = dlg().getBoundingClientRect();
        var x0 = Math.round(c.left + c.width / 2), y0 = Math.round(c.top + c.height / 2);
        var g1 = await heard(async function () {
            await B.mouse("mouseMoved", x0, y0, 0);
            await B.mouse("mousePressed", x0, y0, 1);
            for (var s = 1; s <= 5; s++) {
                window.cdpMouse(JSON.stringify({ type: "mouseMoved", x: x0 + 8 * s, y: y0 + 5 * s, button: "left", buttons: 1, clickCount: 0, modifiers: 0 }));
                await B.sleep(60);
            }
            await B.mouse("mouseReleased", x0 + 40, y0 + 25, 0);
            await B.sleep(100);
        });
        var f1 = dlg().getBoundingClientRect();
        if (g1.some(function (g) { return /^DrawingCanvas_/.test(g.command || ""); })) throw new Error("the press on the surface sent " + said(g1));
        if (!near(f1.left - f0.left, 40, 1.5) || !near(f1.top - f0.top, 25, 1.5)) throw new Error("the window moved by " + Math.round(f1.left - f0.left) + "," + Math.round(f1.top - f0.top) + " under a drag of 40,25");
        record(WIN, 46, "with a touchpad, a left press on the surface and a drag of 40 by 25 move the window by that much and send the box no mouse call, as the handlers return at once (265-292) and DialogWindow moves on a press nothing handled");

        // A write to the pad while the window is open: the box refuses it
        // and answers with the value it holds (PageRoot.Refuses).
        B.step("a write behind the window");
        var other = cooldown0 === 250 ? 300 : 250;
        M.set(P(), "TouchpadCooldownMs", other);
        await B.sleep(700);
        if (P().TouchpadCooldownMs !== cooldown0) throw new Error("the page's model reads " + text(P().TouchpadCooldownMs) + " after a write behind the window");
        await boxReads("after a write behind the window", function (f) { if (f.get(padId, "TouchpadCooldownMs") !== cooldown0) return "reads the write taken"; });

        // Clear, in the gap after a sample and before the next stroke. The
        // touchpad strokes from the moment the window opens, so samples
        // have come in by now. Clear starts them over, and the status waits
        // for the touchpad again (402-413, 552-572).
        B.step("Clear");
        var live = B.tap(r0.$id, ["StatusTextText", "SamplesTextText", "Marks"]);
        var n0 = samplesNow();
        await B.waitFor(function () { return samplesNow() > n0 && rec().StatusTextText !== W.drawing; }, 6000, "a sample taken");
        var since = performance.now();
        var g2 = await heard(function () { return press(inDlg(".pr-dlg-foot .rc-clear"), "Clear"); });
        if (said(g2) !== "TryAgainBtn_Click" || g2[0].id !== r0.$id) throw new Error("Clear sent " + said(g2));
        await B.waitFor(function () { return rec().SamplesTextText === samplesWords(0, 3); }, 6000, "no samples after Clear");
        var waited = live.got.some(function (g) { return g.t >= since && g.prop === "StatusTextText" && g.value === W.waitingDevice; });
        if (!waited) throw new Error("the status did not go back to Recorder_Waiting_Device after Clear");
        if (rec().ValidationTextVisible !== true || rec().ValidationTextText !== W.nameEmpty || rec().SaveBtnIsEnabled !== false) throw new Error("Clear with no name does not leave Name required with Save off");

        // The first stroke after Clear, read while the finger is down.
        B.step("a stroke");
        var drawn = await B.waitFor(function () {
            var s = strokes();
            return s.length === 1 && list(s[0].Points).length >= 12 && rec().StatusTextText === W.drawing && pageDraws() && { s: s[0], d: dots()[0] };
        }, 8000, "a stroke of six points or more from the touchpad, drawn on the page");
        var bad = strokeLook(drawn.s, drawn.d);
        if (bad) throw new Error(bad);
        var sw = rec().SurfaceWidth, sh = rec().SurfaceHeight, pts = list(drawn.s.Points), lastX = -1;
        for (var i = 0; i < pts.length; i += 2) {
            var fx = pts[i] / sw, fy = pts[i + 1] / sh;
            if (fx < 0.195 || fx > 0.805 || fy < 0.195 || fy > 0.805 || !near(fx, fy, 0.01) || pts[i] <= lastX)
                throw new Error("point " + (i / 2 + 1) + " stands at " + fx.toFixed(3) + "," + fy.toFixed(3) + " of the surface, off the stroke the touchpad drew");
            lastX = pts[i];
        }
        record(WIN, 39, "the touchpad's finger, from 20 to 80 percent of the pad, draws one stroke and its mark on the box's surface of " + sw + " by " + sh + ": " + (pts.length / 2) + " points read while it was down, each where the finger was " +
            "(within 1 percent), in ColdBrush " + COLD + " at 5 with round joins and caps, the mark 16 by 16 on the last point, and Recorder_Drawing in the status line. The page drew the same points and mark");

        // Its sample: the stroke goes, the count and the status move on.
        B.step("the first sample");
        await B.waitFor(function () { return samplesNow() >= 1 && rec().StatusTextText !== W.drawing; }, 6000, "a sample taken");
        var k1 = samplesNow();
        if (k1 !== 1) throw new Error(k1 + " samples after the first stroke since Clear");
        if (rec().SamplesTextText !== samplesWords(1, 3) || rec().StatusTextText !== fmt(W.next, 2, 3)) throw new Error("the lines read " + text(rec().SamplesTextText) + " and " + text(rec().StatusTextText));
        if (marks().length) throw new Error("the surface keeps " + marks().length + " marks after the sample");
        if (rec().ValidationTextVisible !== true || rec().ValidationTextText !== W.nameEmpty || rec().SaveBtnIsEnabled !== false) throw new Error("the sample with no name does not show Name required with Save off");
        await B.waitFor(pageMatches, 3000, "the page's lines to read the box's");
        await boxReads("after the first sample", function (f) {
            var w = fRec(f), m = /^(\d+) \/ 3 samples$/.exec(String(w.SamplesTextText));
            if (!m || +m[1] < 1) return "reads " + text(w.SamplesTextText);
        });
        record(WIN, 21, "Clear sends TryAgainBtn_Click: " + text(samplesWords(0, 3)) + " and the status back to " + text(W.waitingDevice) + " before the next stroke. That stroke's end takes a sample: " +
            text(samplesWords(1, 3)) + ", " + text(fmt(W.next, 2, 3)) + ", the surface emptied and Name required with Save off for the empty name, read on a fresh connection");

        // The name's checks, as the box makes them on each change of the
        // text (417-460).
        B.step("the name");
        var nameTap = B.tap(r0.$id, ["ValidationTextVisible", "ValidationTextText", "SaveBtnIsEnabled"]);
        var g3 = await heard(function () { return B.typeLive(inDlg("input.rc-name"), "PageCheck<", "the name box", 40); });
        var sets = g3.filter(function (g) { return g.op === "set" && g.prop === "NameBoxText"; }).map(function (g) { return g.value; });
        if (sets.join("|") !== "P|Pa|Pag|Page|PageC|PageCh|PageChe|PageChec|PageCheck|PageCheck<") throw new Error("the name box sent " + text(sets));
        await lineReads(W.nameChar, "Name contains invalid characters");
        nameTap.stop();
        var vis = nameTap.got.filter(function (g) { return g.prop === "ValidationTextVisible"; }).map(function (g) { return g.value; });
        if (vis.join(",") !== "false,true") throw new Error("the line under the name went " + text(vis) + " over the keys, not hidden at the first and shown at the last");
        if (rec().SaveBtnIsEnabled !== false) throw new Error("Save is on with a name the box refuses");
        putName(new Array(66).join("a"));
        await lineReads(W.nameLong, "Name too long");
        putName("");
        await lineReads(W.nameEmpty, "Name required");
        putName(NAME);
        await lineReads(null, "the line under the name hidden");
        await B.waitFor(function () { return rec().SaveBtnIsEnabled === (samplesNow() > 0); }, 4000, "Save on with a sample taken and off with none");
        await boxReads("after the name", function (f) {
            var w = fRec(f);
            if (w.NameBoxText !== NAME || w.ValidationTextVisible !== false) return "reads another name or the line under it shown";
        });
        record(WIN, 79, "the name box sends each key's text, and the line under it follows: hidden at the first key, " + text(W.nameChar) + " at <, " + text(W.nameLong) + " at 65 letters, " +
            text(W.nameEmpty) + " emptied and hidden for a name, with Save off while it shows, read on a fresh connection");

        // More and the sample count (82-96).
        B.step("More and the sample count");
        if (rec().GestureMoreIsExpanded !== true) {
            var g4 = await heard(function () { return press(inDlg(".pr-dlg-more-toggle"), "More"); });
            if (said(g4) !== "set GestureMoreIsExpanded" || g4[0].value !== true) throw new Error("More sent " + said(g4));
            await B.waitFor(function () { return rec().GestureMoreIsExpanded === true; }, 6000, "More open on the page's model");
        }
        var select = await B.waitFor(function () { var s = inDlg(".rc-picker-slot select"); return s && shown(inDlg(".rc-picker-slot")) && s; }, 4000, "the sample count picker");
        var words = await B.comboPick(select, function (o) { return o.value === "0"; }, "the sample count picker");
        if (words !== "1") throw new Error("the picker's first item reads " + text(words));
        await B.waitFor(function () { var r = rec(); return r.SampleCountBoxSelectedIndex === 0 && r.SamplesTextText === samplesWords(samplesNow(), 1); }, 6000, "one sample to capture");
        var oneForm = rec().SamplesTextText;
        var g5 = await heard(function () { return press(inDlg('.quiet-reset[data-ui="SettingResetButton"]'), "the sample count's reset"); });
        if (said(g5) !== "ResetSampleCount_Click") throw new Error("the reset sent " + said(g5));
        await B.waitFor(function () { var r = rec(); return r.SampleCountBoxSelectedIndex === 1 && r.SamplesTextText === samplesWords(samplesNow(), 3); }, 6000, "three samples to capture after the reset");
        await boxReads("after the reset", function (f) { if (fRec(f).SampleCountBoxSelectedIndex !== 1 || fRec(f).GestureMoreIsExpanded !== true) return "reads another count or More closed"; });
        record(WIN, 96, "More opens the row, 1 picked sends SampleCountBoxSelectedIndex 0 and the count reads " + text(oneForm) + ", Recorder_Samples_One_Format, " +
            "and the reset sends ResetSampleCount_Click: 3 picked again, read on a fresh connection");

        // Three samples, then Save: the gesture joins the slot's list.
        B.step("three samples and Save");
        await B.waitFor(function () { return samplesNow() >= 3 && rec().StatusTextText === W.complete; }, 12000, "three samples taken");
        if (rec().SaveBtnIsEnabled !== true) throw new Error("Save is off with three samples and a name");
        var k3 = samplesNow();
        var g6 = await heard(function () { return press(inDlg(".pr-dlg-foot .ember-primary.pr-dlg-button"), "Save"); });
        if (said(g6) !== "SaveBtn_Click") throw new Error("Save sent " + said(g6));
        await windowClosed("Save");
        live.stop();
        savedItem = await B.waitFor(function () { return named(NAME); }, 8000, "the gesture in the slot's list");
        if (gestures().length !== count0 + 1) throw new Error("the slot lists " + gestures().length + " custom gestures after Save");
        await boxReads("after Save", function (f) { if (!fNamed(f, NAME)) return "reads no gesture with the name"; });
        await B.waitFor(function () {
            return [].some.call(fold.querySelectorAll(".custom-gesture-name"), function (n) { return n.textContent === NAME; });
        }, 4000, "the gesture's row in Custom Gestures");
        record(WIN, 26, "with " + k3 + " samples, " + text(W.complete) + " and a name, Save sends SaveBtn_Click: the window closes and the slot lists one gesture more, with the name typed, " +
            "read on a fresh connection, and Custom Gestures shows its row");

        // The write the box refused now takes.
        M.set(P(), "TouchpadCooldownMs", other);
        cooldownSet = true;
        await B.waitFor(function () { return P().TouchpadCooldownMs === other; }, 6000, "the write taken with the window closed");
        await boxReads("after the write with the window closed", function (f) { if (f.get(padId, "TouchpadCooldownMs") !== other) return "reads the write refused"; });
        M.set(P(), "TouchpadCooldownMs", cooldown0);
        await B.waitFor(function () { return P().TouchpadCooldownMs === cooldown0; }, 6000, "the value put back");
        cooldownSet = false;
        record(WIN, 10, "while the window is open the box refuses a write to the slot's TouchpadCooldownMs and answers with its value, read on a fresh connection, and takes the same write once the window has closed");

        // Cancel and Escape close the window with nothing kept.
        B.step("Cancel");
        await press(recordButton(), "Record New Gesture, a second time");
        await windowShown("Record New Gesture, a second time");
        await B.waitFor(function () { return samplesNow() === 0; }, 3000, "a new window with no samples");
        var g7 = await heard(function () { return press(inDlg(".pr-dlg-foot > .pr-dlg-button:not(.ember-primary)"), "Cancel"); });
        if (said(g7) !== "Cancel") throw new Error("Cancel sent " + said(g7));
        await windowClosed("Cancel");
        B.step("Escape");
        await press(recordButton(), "Record New Gesture, a third time");
        await windowShown("Record New Gesture, a third time");
        var took;
        var g8 = await heard(async function () { took = await B.press(inDlg("input.rc-name"), "Escape", "the name box"); });
        if (!took) throw new Error("Escape in the window was left to the browser");
        if (said(g8) !== "Cancel") throw new Error("Escape sent " + said(g8));
        await windowClosed("Escape");
        if (gestures().length !== count0 + 1) throw new Error("Cancel or Escape changed the slot's list");
        record(WIN, 24, "Cancel and Escape in the name box each send Cancel: the window closes with no gesture added, read on a fresh connection");

        // Remove on the gesture's row (PadPage.xaml 10508).
        B.step("Remove");
        var row = [].filter.call(fold.querySelectorAll(".custom-gesture"), function (r) { return r.querySelector(".custom-gesture-name").textContent === NAME; })[0];
        var g9 = await heard(function () { return press(row.querySelector(".custom-gesture-remove"), "Remove"); });
        if (said(g9) !== "DeleteTouchpadGestureCommand" || !g9[0].arg || g9[0].arg.$id !== savedItem.$id) throw new Error("Remove sent " + said(g9) + ", not DeleteTouchpadGestureCommand with the gesture");
        await B.waitFor(function () { return !named(NAME) && gestures().length === count0; }, 8000, "the gesture gone from the slot's list");
        savedItem = null;
        await boxReads("after Remove", function (f) { if (fNamed(f, NAME)) return "still reads the gesture"; });
        record(PAGE, 10508, "Remove on the gesture's row sends DeleteTouchpadGestureCommand with the gesture: the slot lists " + count0 + " custom gestures again, read on a fresh connection");
    }

    // -- The direct mode --

    async function direct() {
        var slot = args.slot || 1;
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        var pad = list(root.Pads).map(deref).filter(function (p) { return p && p.PadIndex === slot - 1; })[0];
        if (!pad) throw new Error("slot " + slot + " is not listed");
        padId = pad.$id;
        if (pad.SelectedDeviceCaps && pad.SelectedDeviceCaps.hasTouchpad === true) throw new Error("the slot's device has a touchpad: the direct mode is for a slot with none");
        if (named(NAME)) throw new Error("the slot lists a gesture with the run's name before the run");
        var count0 = gestures().length;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + slot;
        await B.waitFor(function () { return strip().length > 5; }, 10000, "the section strip");

        B.step("RecordTouchpadGestureCommand");
        M.invoke(P(), "RecordTouchpadGestureCommand");
        var r0 = await windowShown("a direct call of RecordTouchpadGestureCommand");
        if (rec().HasLiveDevice !== false) throw new Error("the box reads a touchpad for a slot with none");
        if (rec().DeviceLabelText !== W.none || inDlg(".rc-device").textContent !== W.none) throw new Error("the label does not read Recorder_TargetDevice_None");
        if (rec().StatusTextText !== W.waiting || !pageMatches()) throw new Error("the status reads " + text(rec().StatusTextText));
        record(WIN, 50, "a direct call of RecordTouchpadGestureCommand on a slot with no touchpad device, which PadForge's page does not make, opens the window with " + text(W.none) + " and " + text(W.waiting));

        // A stroke with the real mouse: the box's points stand where the
        // page's surface was pressed, in the box's surface units, and a
        // drag past the edge keeps adding points (CaptureMouse, 271).
        B.step("a stroke with the mouse");
        var c = inDlg(".rc-canvas").getBoundingClientRect(), sw = rec().SurfaceWidth, sh = rec().SurfaceHeight;
        function at(fx, fy) { return [Math.round(c.left + fx * c.width), Math.round(c.top + fy * c.height)]; }
        function unit(p) { return [(p[0] - c.left) * sw / c.width, (p[1] - c.top) * sh / c.height]; }
        var path = [at(0.25, 0.25), at(0.35, 0.3), at(0.45, 0.4), at(0.55, 0.45), at(0.65, 0.55), at(0.75, 0.6)];
        var g1 = await heard(async function () {
            await B.mouse("mouseMoved", path[0][0], path[0][1], 0);
            await B.mouse("mousePressed", path[0][0], path[0][1], 1);
            for (var i = 1; i < path.length; i++) await B.mouse("mouseMoved", path[i][0], path[i][1], 1);
        });
        var sent = said(g1);
        if (!/^DrawingCanvas_MouseDown(, DrawingCanvas_MouseMove)+$/.test(sent)) throw new Error("the stroke sent " + sent);
        var down = g1[0].arg, u0 = unit(path[0]);
        if (down.button !== 0 || down.left !== true || !near(down.x, u0[0], 0.6) || !near(down.y, u0[1], 0.6)) throw new Error("the press went as " + text(down));
        var drawn = await B.waitFor(function () {
            var s = strokes();
            return s.length === 1 && list(s[0].Points).length === 2 * path.length && pageDraws() && { s: s[0], d: dots()[0] };
        }, 6000, "the stroke's " + path.length + " points on the box and the page");
        var bad = strokeLook(drawn.s, drawn.d);
        if (bad) throw new Error(bad);
        var pts = list(drawn.s.Points);
        for (var i = 0; i < path.length; i++) {
            var u = unit(path[i]);
            if (!near(pts[2 * i], u[0], 0.6) || !near(pts[2 * i + 1], u[1], 0.6)) throw new Error("point " + (i + 1) + " stands at " + pts[2 * i] + "," + pts[2 * i + 1] + ", not where the mouse was");
        }
        if (rec().StatusTextText !== W.drawing) throw new Error("the status reads " + text(rec().StatusTextText) + " while drawing");
        var past = [Math.round(c.right + 24), path[path.length - 1][1]];
        await B.mouse("mouseMoved", past[0], past[1], 1);
        await B.waitFor(function () { var s = strokes(); return s.length === 1 && list(s[0].Points).length === 2 * path.length + 2; }, 4000, "a point past the surface's edge");
        var p2 = list(strokes()[0].Points);
        if (!(p2[p2.length - 2] > sw)) throw new Error("the point past the edge stands at " + p2[p2.length - 2] + " of " + sw);
        var g2 = await heard(function () { return B.mouse("mouseReleased", past[0], past[1], 0); });
        if (said(g2) !== "DrawingCanvas_MouseUp" || g2[0].arg.button !== 0 || g2[0].arg.left !== false) throw new Error("the release sent " + said(g2) + " " + text(g2[0] && g2[0].arg));
        await B.waitFor(function () { return samplesNow() === 1 && !marks().length && pageMatches(); }, 6000, "the first sample taken");
        if (rec().StatusTextText !== fmt(W.next, 2, 3)) throw new Error("the status reads " + text(rec().StatusTextText) + " after the first sample");
        record(WIN, 47, "on that branch a left press and moves on the page's surface send DrawingCanvas_MouseDown and MouseMove at the box's surface units: the box's stroke holds a point where each event was " +
            "(within 0.6 of " + sw + " by " + sh + "), in ColdBrush " + COLD + " at 5 with round joins and caps and its 16 by 16 mark on the last point, a move past the edge adds a point beyond it, " +
            "and the release sends DrawingCanvas_MouseUp: " + text(samplesWords(1, 3)) + " and " + text(fmt(W.next, 2, 3)));

        // A right press draws nothing (265-273).
        var mid = at(0.5, 0.5);
        await B.mouse("mouseMoved", mid[0], mid[1], 0);
        await B.mouse("mousePressed", mid[0], mid[1], 2, 0, "right");
        await B.mouse("mouseReleased", mid[0], mid[1], 0, 0, "right");
        await B.sleep(400);
        if (marks().length || samplesNow() !== 1) throw new Error("a right press drew or took a sample");

        // Two more samples, the name and Save.
        B.step("two more samples and Save");
        await B.mouseDrag([at(0.25, 0.3), at(0.4, 0.4), at(0.6, 0.5), at(0.75, 0.62)]);
        await B.waitFor(function () { return samplesNow() === 2; }, 6000, "the second sample");
        await B.mouseDrag([at(0.24, 0.26), at(0.42, 0.38), at(0.58, 0.52), at(0.76, 0.6)]);
        await B.waitFor(function () { return samplesNow() === 3 && rec().StatusTextText === W.complete; }, 6000, "the third sample");
        if (rec().SaveBtnIsEnabled !== false || rec().ValidationTextText !== W.nameEmpty) throw new Error("three samples with no name do not show Name required with Save off");
        await B.typeLive(inDlg("input.rc-name"), NAME, "the name box", 40);
        await lineReads(null, "the line under the name hidden");
        await B.waitFor(function () { return rec().SaveBtnIsEnabled === true; }, 4000, "Save on");
        var g3 = await heard(function () { return press(inDlg(".pr-dlg-foot .ember-primary.pr-dlg-button"), "Save"); });
        if (said(g3) !== "SaveBtn_Click") throw new Error("Save sent " + said(g3));
        await windowClosed("Save");
        savedItem = await B.waitFor(function () { return named(NAME); }, 8000, "the gesture in the slot's list");
        if (gestures().length !== count0 + 1) throw new Error("the slot lists " + gestures().length + " custom gestures after Save");
        await boxReads("after Save", function (f) { if (!fNamed(f, NAME)) return "reads no gesture with the name"; });
        record(WIN, 28, "on that branch three samples and a name, then Save: SaveBtn_Click closes the window and the slot lists one gesture more with the name typed, read on a fresh connection");

        B.step("DeleteTouchpadGestureCommand");
        M.invoke(P(), "DeleteTouchpadGestureCommand", savedItem);
        await B.waitFor(function () { return !named(NAME) && gestures().length === count0; }, 8000, "the gesture gone from the slot's list");
        savedItem = null;
        await boxReads("after the delete", function (f) { if (fNamed(f, NAME)) return "still reads the gesture"; });
        out.notes.push("a direct call of DeleteTouchpadGestureCommand with the gesture took it away, read on a fresh connection");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        if (mode === "card") await card();
        else await direct();
        out.notes.push(mode === "card" ? "card mode: the path through Record New Gesture with the test DualSense's touchpad"
            : "direct mode: the no-touchpad branch, reached by a direct call that PadForge's page does not make");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (padId !== null && M.byId(padId)) {
                var w9 = rec();
                if (w9) {
                    M.invoke(w9, "Cancel");
                    await B.waitFor(function () { return !P().TouchpadRecorder; }, 8000, "the window's clean-up");
                    out.notes.push("clean-up: an open window was canceled");
                }
                var g9 = named(NAME);
                if (g9) {
                    M.invoke(P(), "DeleteTouchpadGestureCommand", g9);
                    await B.waitFor(function () { return !named(NAME); }, 8000, "the gesture's clean-up");
                    out.notes.push("clean-up: the saved gesture was deleted");
                }
                if (cooldownSet || (cooldown0 !== null && P().TouchpadCooldownMs !== cooldown0)) {
                    M.set(P(), "TouchpadCooldownMs", cooldown0);
                    await B.waitFor(function () { return P().TouchpadCooldownMs === cooldown0; }, 6000, "the cooldown's clean-up");
                }
                if (fold && foldWas === false && fold.classList.contains("expanded")) B.click(fold.querySelector(":scope > .fold-line > .fold-head"), "the fold's clean-up");
                if (gesturesOnWas !== null && gesturesOnWas !== true && P().TouchpadGesturesEnabled === true) M.set(P(), "TouchpadGesturesEnabled", gesturesOnWas);
            }
            if (made !== null && S.padOf(made)) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !S.navItems().some(function (n) { return n.PadIndex === made; }); }, 10000, "the slot's delete");
                out.notes.push("clean-up: the slot the run made was deleted");
            }
            if (focused) await B.focusPage(false);
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
