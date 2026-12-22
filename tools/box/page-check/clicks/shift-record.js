// Clicks the two Record buttons of the Shift Layer window
// (Views/ShiftActivatorDialog.xaml 136-138 and 167-169, pages/pad-shift.js,
// recordButton) on a box with an Xbox pad that presses A over and over:
// tools/linux-probe/uinput-series.c run with pulse, or labpad.py on a lab
// copy. The run makes slot 1 holding that pad, opens Add Layer's window and
// reads each change back on a fresh connection. What it checks:
// - Record stands between the input's picker and Clear, reads Record with a
//   round mark, and is named Record for a screen reader (App.xaml
//   1089-1102, ShiftActivatorDialog.xaml.cs 778-782).
// - A press sends InputRecord_Click and the button reads Stop with a square
//   mark. The pad's A then lands in the picker, and the button reads Record
//   again with no call from the page: the box tells it
//   (model/ShiftDialog.cs, HearRecording).
// - A second press while it records ends it with the picker as it was
//   (726). The pad may press A between the two, so the run clears the
//   picker and tries again until Stop came first.
// - With Chord picked the second input's Record does the same for its own
//   picker (743-752).
// - Cancel while it records ends the recording (450-455): the next window
//   opens with Record at rest and takes no input by itself.
// The run saves no layer. It closes the window and deletes the controller at
// the end, whatever happened before. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var WIN = "Views/ShiftActivatorDialog.xaml";
    var out = B.result(WIN);
    var made = [], padId = null, focused = false, startHash = location.hash;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = { stop: "Stop", /* 105 */ record: "Record", /* 107 */ clear: "Clear" /* 109 */ };
    var DOT = String.fromCharCode(0xE7C8), SQUARE = String.fromCharCode(0xE71A);
    // The pad's A as the recorder names it: button 0 in SDL's gamepad order.
    var A = "Button 0";

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function rec(l, check) { out.records.push({ file: WIN, line: l, check: check }); }
    function shown(e) { return !!e && e.getClientRects().length > 0; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function P() { return M.byId(padId); }
    function win() { var w = deref(P() && P().ShiftDialog); return w && typeof w === "object" ? w : null; }
    function dlg() { return document.querySelector(".sh-dialog"); }
    function parts(at) {
        var d = dlg(), b = d && d.querySelectorAll(".sh-record")[at];
        if (!b) throw new Error("the window draws no Record " + (at + 1));
        return { button: b, mark: b.querySelector(".sh-record-mark"), select: d.querySelectorAll("select.sh-input-chip")[at], after: b.nextElementSibling, before: b.previousElementSibling };
    }
    function radius(p) { return getComputedStyle(p.mark).borderTopLeftRadius; }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // Every word the button shows from now on, in order. each runs at every
    // change, once the page has drawn it whole.
    function words(b, each) {
        var seen = [];
        var o = new MutationObserver(function () { var t = b.textContent; if (t && seen[seen.length - 1] !== t) seen.push(t); each(); });
        o.observe(b, { childList: true, subtree: true, characterData: true });
        return { seen: seen, stop: function () { o.disconnect(); return seen; } };
    }
    function fresh(f) {
        function d(v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
        var w = d(f.get(padId, "ShiftDialog"));
        return w && typeof w === "object" ? { w: w, picked: function (m) { return d(w[m]); } } : null;
    }
    async function openWindow() {
        B.click(await B.waitFor(function () { var b = document.querySelector(".pm-addlayer"); return shown(b) && !b.disabled && b; }, 8000, "Add Layer"), "Add Layer");
        await B.waitFor(win, 8000, "the pad's ShiftDialog");
        await B.waitFor(function () { return shown(dlg()) && shown(dlg().querySelector(".sh-record")); }, 5000, "the window with its Record");
        await B.sleep(300);
    }

    // One Record button's own run: at rest, a press, the pad's A in the
    // picker, and the button at rest again with no call from the page.
    async function records(at, glyph, picked, command) {
        var p = parts(at), w = win();
        if (!shown(p.button)) throw new Error("Record " + (at + 1) + " is not shown");
        if (p.button.textContent !== W.record || p.button.getAttribute("aria-label") !== W.record || p.button.classList.contains("stop") || w[glyph] !== DOT)
            throw new Error("Record " + (at + 1) + " at rest reads " + text([p.button.textContent, p.button.getAttribute("aria-label")]));
        if (radius(p) !== "3.5px") throw new Error("the mark's corners are " + radius(p) + " at rest");
        if (!p.after || !p.after.querySelector("[aria-label=" + W.clear + "]")) throw new Error("Clear does not follow Record");
        if (!p.before || !p.before.contains(p.select)) throw new Error("the picker does not stand before Record");
        if (w[picked]) throw new Error("the picker holds an input before the recording");
        // An input held when a recording starts does not count as pressed
        // (Services/RecorderService.cs 339 and 1067, the baseline), and the
        // pad holds A half the time. Then nothing lands, and the run ends
        // that recording with a second click and starts another.
        var calls, seen, square, took = false, tries = 0;
        function mark() { if (!square && p.button.classList.contains("stop")) square = [radius(p), p.button.getAttribute("aria-label")]; }
        function landed() { return !!win()[picked] && win()[glyph] === DOT && p.button.textContent === W.record; }
        while (!took && tries < 10) {
            tries++;
            calls = B.asks([command]);
            square = null;
            seen = words(p.button, mark);
            await realClick(p.button, "Record " + (at + 1));
            await B.waitFor(function () { return square; }, 4000, "the button to read Stop");
            for (var end = Date.now() + 2500; !(took = landed()) && Date.now() < end;) await B.sleep(20);
            calls.stop();
            seen.stop();
            if (took) break;
            await realClick(p.button, "Stop " + (at + 1));
            await B.waitFor(function () { return win()[glyph] === DOT; }, 12000, "the recording to end");
            if (win()[picked]) throw new Error("the pad's A landed later than 2.5 s into a recording");
        }
        if (!took) throw new Error("in " + tries + " recordings the pad's A never landed");
        out.notes.push("Record " + (at + 1) + " took the pad's A on try " + tries);
        if (calls.got.length !== 1 || calls.got[0].id !== w.$id) throw new Error("the page sent " + command + " " + calls.got.length + " times");
        if (seen.seen.join() !== [W.stop, W.record].join()) throw new Error("the button read " + text(seen.seen) + ", not Stop and then Record");
        if (!square || square[0] !== "1px" || square[1] !== W.stop) throw new Error("while it recorded the mark and the name were " + text(square));
        var it = deref(win()[picked]);
        if (it.Descriptor !== A) throw new Error("the picker holds " + text(it.Descriptor) + ", not the pad's A");
        await B.waitFor(function () { return B.comboShows(p.select) === it.DisplayName; }, 3000, "the picker's box to show the input");
        var f = fresh(await B.fresh());
        if (!f || f.w[glyph] !== DOT || !f.picked(picked) || f.picked(picked).Descriptor !== A) throw new Error("a fresh connection reads the recording otherwise");
        return p;
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var devs = await B.waitFor(function () {
            var l = list(M.root().Devices.Devices).map(deref).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && /xbox/i.test(String(r.ProductName));
            });
            return l.length && l;
        }, 15000, "an Xbox pad on the box");
        if (devs.length !== 1) throw new Error(devs.length + " connected rows name an Xbox pad, not 1");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        padId = (await B.waitFor(function () { var p = S.padOf(made[0]); return p && Array.isArray(p.LayerTabs) && p; }, 15000, "the controller's pad")).$id;
        var tabs = list(P().LayerTabs).length;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (made[0] + 1);
        var strip = await B.waitFor(function () { var b = document.querySelectorAll(".section-strip-button")[0]; return shown(b) && b; }, 15000, "the section strip");
        B.click(strip, "the Buttons section");
        var views = await B.waitFor(function () { var t = document.querySelector(".pm-lead > .segment-track"); return t && shown(t.children[1]) && t; }, 8000, "Picture and List");
        B.click(views.children[1], "List");

        B.step("Record");
        await openWindow();
        if (shown(parts(1).button)) throw new Error("the second Record shows for a plain button");
        var first = await records(0, "InputRecordButtonContent", "InputComboSelectedItem", "InputRecord_Click");
        rec(136, "Record, between the input's picker and Clear, sends InputRecord_Click and reads Stop with a square mark. The pad's A lands in the picker and "
            + "the button reads Record with its dot again, told by the box alone. Read on a fresh connection");

        // -- a second press ends it --
        B.step("Stop");
        var tries = 0, ended = false;
        while (!ended && tries < 15) {
            tries++;
            M.invoke(win(), "InputClear_Click");
            await B.waitFor(function () { return !win().InputComboSelectedItem && win().InputRecordButtonContent === DOT; }, 4000, "the picker cleared");
            var t = B.tap(win().$id, ["InputRecordButtonContent", "InputComboSelectedItem"]);
            await realClick(first.button, "Record");
            await realClick(first.button, "Stop");
            await B.sleep(1600);            // the pad presses A in this time
            t.stop();
            var sent = t.got.filter(function (g) { return g.prop === "InputRecordButtonContent"; }).map(function (g) { return g.value; });
            ended = !win().InputComboSelectedItem && win().InputRecordButtonContent === DOT && sent.indexOf(SQUARE) >= 0;
            // The input came first, and the second press began a recording of
            // its own, which the pad's next A ended.
            if (!ended) await B.waitFor(function () { return win().InputRecordButtonContent === DOT; }, 4000, "the recording to end");
        }
        if (!ended) throw new Error("in " + tries + " tries no second press ended a recording with the picker empty");
        if (first.button.textContent !== W.record) throw new Error("the button reads " + text(first.button.textContent) + " after Stop");
        out.notes.push("a second press ended the recording with the picker left empty, on try " + tries);

        // -- a Chord's second input --
        B.step("Chord");
        if (win().ShiftMoreIsExpanded !== true) {
            B.click(dlg().querySelector(".pr-dlg-more-toggle"), "More");
            await B.waitFor(function () { return win().ShiftMoreIsExpanded === true; }, 5000, "More open");
            await B.sleep(300);
        }
        var row = await B.waitFor(function () {
            return [].filter.call(dlg().querySelectorAll(".setting-row"), function (r) {
                var l = r.querySelector(".pr-dlg-label");
                return shown(r) && l && l.textContent === "Activator Kind"; // Pad_Shift_Kind 4093
            })[0];
        }, 4000, "the Activator Kind row");
        var kinds = list(win().KindComboItems).map(deref).map(function (k) { return k && k.Value; });
        await B.comboPick(row.querySelector("select"), function (o) { return o.value === String(kinds.indexOf("Chord")); }, "the kind picker");
        await B.waitFor(function () { return win().ChordSecondRowVisible === true && shown(parts(1).button); }, 5000, "the second input's row");
        await records(1, "ChordSecondRecordButtonContent", "ChordSecondComboSelectedItem", "ChordSecondRecord_Click");
        if (win().InputComboSelectedItem) throw new Error("the second input's recording filled the first picker");
        rec(167, "with Chord picked the second input's Record sends ChordSecondRecord_Click, reads Stop, takes the pad's A into its own picker with the first one "
            + "left empty, and reads Record again. Read on a fresh connection");

        // -- Cancel while it records --
        B.step("Cancel");
        var cancel = dlg().querySelector(".pr-dlg-foot .pr-dlg-button:not(.ember-primary)");
        await realClick(first.button, "Record");
        B.click(cancel, "Cancel");
        await B.waitFor(function () { return !win() && !dlg(); }, 8000, "the window closed");
        await openWindow();
        if (win().InputRecordButtonContent !== DOT || win().InputComboSelectedItem) throw new Error("the next window opens recording or with an input");
        await B.sleep(1600);
        if (win().InputRecordButtonContent !== DOT || win().InputComboSelectedItem) throw new Error("the canceled window's recording reached the next one");
        if (list(P().LayerTabs).length !== tabs) throw new Error("the run saved a layer");
        out.notes.push("Cancel while recording ended it, and the next window took none of the pad's presses");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (padId != null && P() && win()) {
                M.invoke(win(), "Cancel");
                await B.waitFor(function () { return !win(); }, 5000, "the window closed at the end");
            }
            if (focused) await B.focusPage(false);
            for (var j = 0; j < made.length; j++) {
                var at = made[j];
                if (!S.navItemOf(at)) continue;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: at });
                await B.waitFor(function () { return !S.navItemOf(at); }, 10000, "slot " + (at + 1) + "'s delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
