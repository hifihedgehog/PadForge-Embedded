// Checks the Release Test (PadPage.xaml 8491-8523 and
// Views/ReleaseTestDialog.xaml at bb59658c8) through the page on a box, with
// the test wheel (tools/linux-probe/uinput-wheel.c) run with
// generic and no sweep or hold. PadForge drives that wheel through SDL, and
// it never moves, so a test ends with the line that the wheel did not move
// (ReleaseTest.cs 363-376).
//
// The run makes a controller holding the wheel, or takes the one a run
// before it left. The card's foot is hidden in Spring mode and shows in
// Vehicle mode with the test's name, what it does and its state. Then:
// - The foot pressed with the mouse (cdp.py's real mouse) sends one
//   CenteringReleaseTest_Click on the pad (PadPage.xaml.cs 2772-2781). The
//   window shows the box's title, the line under it, Ready, and Start
//   with Cancel, and nothing in it holds the focus
//   (ReleaseTestDialog.xaml.cs 57-65).
// - Enter, with the focus on no control in the window, presses Start, the
//   default button (115-117). The line reads Measuring, then the line that
//   the wheel did not move, with Start back (Poll, 199-226).
// - Cancel pressed with the mouse closes the window.
// - The foot pressed by a key: Start takes the focus (57-63). Start pressed
//   from the keyboard hands the focus to Stop, and Stop hands it back to
//   Start as the line reads Stopped (105-119). Escape closes the window
//   (IsCancel, 23), and the focus goes back to the foot.
// Each close is read on a fresh connection. A key a script raises runs no
// action of the browser's, so a key's press on a button is the key's
// events, then the click the browser raises for it.
//
// The notes give numbers, booleans and PadForge's words. The run leaves the
// controller and its settings in place, so restore the board's settings after
// it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var PAGE = "Views/PadPage.xaml", WIN = "Views/ReleaseTestDialog.xaml";
    var out = B.result(WIN);
    // PadForge's words (Strings.resx at bb59658c8).
    var W = {
        test: "Release Test", // 4268
        desc: "Measures this wheel and sets damping so it returns without overshoot", // 4269
        notRun: "Not run yet", // 4270
        measured: "Measured", // 4271
        ready: "Ready", // 84
        stopped: "Stopped", // 4278
        noMotion: "The wheel did not move.", // 4280, its first sentence
        subtitle: "Take your hands off the wheel. PadForge turns it to ", // 4272, up to the angle
        before: "Before", // 4274
        after: "After", // 4275
        start: "Start", // 106
        stop: "Stop", // 105
        cancel: "Cancel", // 63
        apply: "Apply", // 4290
        again: "Run Again" // 4289
    };
    var padId = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function P() { return M.byId(padId); }
    function win() {
        var p = P(), w = p && deref(p.ReleaseTestDialog);
        return w && typeof w === "object" && w.$id !== undefined ? M.byId(w.$id) : null;
    }
    function group() { return document.querySelector('#pad-section-host .rumble-section [data-name="TabWheel"]'); }
    function card() { var g = group(); return g && g.querySelector(".centering-card"); }
    function foot() { var c = card(); return c && c.querySelector(".card-foot-link"); }
    function dlg() { return document.querySelector(".rt-dialog"); }
    function inDlg(sel) { var d = dlg(); return d ? d.querySelector(sel) : null; }
    function button(words) {
        var d = dlg();
        return d ? [].filter.call(d.querySelectorAll(".pr-dlg-foot button"), function (b) { return b.textContent === words; })[0] || null : null;
    }
    function visible(b) { return !!b && !b.hidden && b.getClientRects().length > 0; }
    function line() { var s = inDlg(".release-status"); return s ? s.textContent : null; }
    function where() {
        var a = document.activeElement;
        return !a || a === document.body ? "no control" : plain(a.textContent || a.className || a.tagName).slice(0, 40);
    }
    function record(file, at, check) { out.records.push({ file: file, line: at, check: check }); }

    // The sets and calls the page sends while act runs, in order.
    async function heard(act) {
        var ownSet = M.set, ownInvoke = M.invoke, got = [];
        M.set = function (obj, prop, value) { got.push({ op: "set", id: obj && obj.$id, prop: prop }); return ownSet.apply(this, arguments); };
        M.invoke = function (obj, command, arg) { got.push({ op: "invoke", id: obj && obj.$id, command: command, arg: arg }); return ownInvoke.apply(this, arguments); };
        try { await act(); } finally { M.set = ownSet; M.invoke = ownInvoke; }
        return got;
    }
    function said(got) { return got.map(function (g) { return g.op === "set" ? "set " + g.prop : g.command; }).join(", "); }
    function one(got, command, id, what) {
        if (got.length !== 1 || got[0].op !== "invoke" || got[0].command !== command || got[0].id !== id)
            throw new Error(what + " sent " + (said(got) || "nothing") + ", not one " + command);
    }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // A key's events on a target, as the browser raises them. Gives back
    // whether a handler took the key.
    async function key(target, name) {
        var o = { key: name, code: name, bubbles: true, cancelable: true, composed: true };
        var down = new KeyboardEvent("keydown", o);
        target.dispatchEvent(down);
        target.dispatchEvent(new KeyboardEvent("keyup", o));
        await B.sleep(0);
        return down.defaultPrevented;
    }

    async function opened(what) {
        var w = await B.waitFor(win, 8000, "the pad's ReleaseTestDialog after " + what);
        await B.waitFor(function () {
            var t = inDlg(".pr-dlg-title");
            return shown(dlg()) && t && t.textContent === w.Title && visible(button(W.start));
        }, 5000, "the window to show after " + what);
        return w;
    }
    async function closed(what) {
        await B.waitFor(function () { return !win(); }, 8000, "the pad's ReleaseTestDialog null after " + what);
        await B.waitFor(function () { return !dlg(); }, 3000, "the window to go after " + what);
        var f = await B.fresh();
        if (f.get(padId, "ReleaseTestDialog")) throw new Error("a fresh connection reads the window open after " + what);
    }
    // The four foot buttons that come and go, as shown.
    function buttons() {
        return [W.start, W.stop, W.again, W.apply].map(function (w) { return visible(button(w)) ? w : null; }).filter(Boolean).join("+");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length === 0) {
            var wheels = list(M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === "PadForge Test Wheel";
            });
            if (wheels.length !== 1) throw new Error(wheels.length + " connected rows carry the test wheel's name, not 1");
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(wheels[0].InstanceGuid) });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
            out.notes.push("made a controller holding the test wheel");
        } else if (S.navItems().length === 1) {
            out.notes.push("took the controller a run before this one left");
        } else {
            throw new Error("the box lists " + S.navItems().length + " controllers");
        }
        var pi = S.navItems()[0].PadIndex;
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            var caps = p && p.SelectedDeviceCaps;
            return caps && caps.hasGenericWheel === true && p;
        }, 15000, "the controller's generic wheel");
        padId = pad.$id;
        // A window an earlier run left open is canceled when the last page
        // closes (model/PageRoot.ReleaseTest.cs).
        if (win()) throw new Error("a Release Test window is open as the run starts");
        location.hash = "#/pad/" + (pi + 1);
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button");
            return b.length > 4 && b;
        }, 10000, "the section strip");
        B.click(strip[2], "Rumble & Haptics");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Centering card");

        // The foot: hidden in Spring mode, shown in Vehicle mode (8491-8523).
        B.step("the foot");
        var mode = card().querySelector('select[data-ui="ComboBox"]');
        if (String(P().CenteringMode) !== "0") {
            await B.comboPick(mode, function (o) { return o.value === "0"; }, "Mode");
            await B.waitFor(function () { return P().CenteringIsVehicle === false; }, 8000, "Spring mode");
        }
        await B.sleep(200);
        if (shown(foot())) throw new Error("the Release Test shows in Spring mode");
        await B.comboPick(mode, function (o) { return o.value === "1"; }, "Mode");
        await B.waitFor(function () { return P().CenteringIsVehicle === true; }, 8000, "Vehicle mode");
        var f0 = await B.waitFor(function () { var b = foot(); return shown(b) && b; }, 5000, "the Release Test in Vehicle mode");
        var state0 = P().CenteringReleaseStatus;
        var name = f0.querySelector(".foot-name"), desc = f0.querySelector(".foot-desc"), state = f0.querySelector(".foot-state");
        if (!name || name.textContent !== W.test) throw new Error("the foot's name reads " + plain(name && name.textContent));
        if (!desc || desc.textContent !== W.desc) throw new Error("the foot's line reads " + plain(desc && desc.textContent));
        if (!state || state.textContent !== state0 || (state0 !== W.notRun && state0 !== W.measured))
            throw new Error("the foot's state reads " + plain(state && state.textContent) + " for the box's " + plain(state0));
        var described = (f0.getAttribute("aria-describedby") || "").split(" ");
        if (f0.getAttribute("aria-label") !== W.test || described[0] !== desc.id || described[1] !== state.id)
            throw new Error("the foot's name and description are not its words");
        out.notes.push("the foot is hidden in Spring mode and shows in Vehicle mode, its state " + plain(state0));

        // Opened with the mouse.
        B.step("the mouse");
        var g0 = await heard(function () { return realClick(f0, "the Release Test"); });
        one(g0, "CenteringReleaseTest_Click", padId, "a press on the foot");
        var w = await opened("a press on the foot");
        var sub = inDlg(".pr-dlg-subtitle"), chart = inDlg("svg.release-chart");
        if (!sub || sub.textContent !== w.Subtitle || w.Subtitle.indexOf(W.subtitle) !== 0)
            throw new Error("the line under the title reads " + plain(sub && sub.textContent));
        // The chart takes its name as it draws, at the next frame.
        try {
            await B.waitFor(function () { return chart && w.ChartName && chart.getAttribute("aria-label") === w.ChartName; }, 3000, "the chart's name");
        } catch (e) {
            var label = chart && chart.getAttribute("aria-label");
            throw new Error("the chart's name: the page's " + (label == null ? "none" : label.length + " letters") + ", the box's "
                + (typeof w.ChartName === "string" ? w.ChartName.length + " letters" : typeof w.ChartName));
        }
        if (line() !== W.ready || w.StatusTextText !== W.ready) throw new Error("the state reads " + plain(line()) + ", not Ready");
        var legends = [].map.call(dlg().querySelectorAll(".legend-pill-words"), function (n) { return n.textContent; }).join("+");
        if (legends !== W.before + "+" + W.after) throw new Error("the legends read " + plain(legends));
        var figures = inDlg(".release-figures");
        if (!figures || getComputedStyle(figures).visibility !== "hidden") throw new Error("the figures show before a measurement");
        if ((inDlg(".release-result") || {}).textContent) throw new Error("the result line has words before a measurement");
        if (buttons() !== W.start || !visible(button(W.cancel))) throw new Error("the foot shows " + buttons() + ", not Start with Cancel");
        var focusedStart = document.activeElement === button(W.start);
        if (focusedStart) throw new Error("Start holds the focus in a window the mouse opened");
        if (!(await B.fresh()).get(padId, "ReleaseTestDialog")) throw new Error("a fresh connection reads no window");
        out.notes.push("opened by the mouse: " + plain(w.Title) + ", Ready, Start with Cancel, the focus on " + where());

        // Enter with the focus on no control presses Start.
        B.step("Enter");
        var target = dlg().contains(document.activeElement) ? document.activeElement : document.body;
        if (target.closest && target.closest("button")) throw new Error("a button in the window holds the focus");
        var g1 = await heard(function () { return key(target, "Enter"); });
        one(g1, "Start_Click", w.$id, "Enter");
        var seen = [], t0 = performance.now(), stopShown = false, most = -1;
        var end = await B.waitFor(function () {
            var s = line();
            if (s && seen[seen.length - 1] !== s) seen.push(s);
            var m = /^Measuring, (\d+)%$/.exec(s || "");
            if (m) {
                most = Math.max(most, Number(m[1]));
                if (visible(button(W.stop)) && !visible(button(W.start))) stopShown = true;
                return null;
            }
            return s && s !== W.ready && visible(button(W.start)) ? s : null;
        }, 30000, "the test's end");
        var took = (performance.now() - t0) / 1000;
        if (most < 0) throw new Error("no Measuring line came before " + plain(end));
        if (!stopShown) throw new Error("Stop did not take Start's place while the test ran");
        if (end.indexOf(W.noMotion) !== 0 || end !== win().StatusTextText) throw new Error("the test ended with " + plain(end));
        if (buttons() !== W.start || getComputedStyle(figures).visibility !== "hidden")
            throw new Error("after the test the foot shows " + buttons() + " and the figures " + getComputedStyle(figures).visibility);
        out.notes.push("Enter sent Start_Click. The state read Measuring up to " + most + "%, with Stop in Start's place, and after "
            + took.toFixed(1) + " s the line that the wheel did not move, with Start back. " + seen.length + " distinct lines");

        // Cancel with the mouse closes the window.
        B.step("Cancel");
        var g2 = await heard(function () { return realClick(button(W.cancel), "Cancel"); });
        one(g2, "Cancel", w.$id, "Cancel");
        await closed("Cancel");
        if (P().CenteringReleaseStatus !== state0 || foot().querySelector(".foot-state").textContent !== state0)
            throw new Error("the foot's state changed with no measurement kept");
        out.notes.push("Cancel closed the window, read on a fresh connection, and the foot's state stayed " + plain(state0)
            + ". The focus went to " + where());

        // Opened by a key: Start takes the focus, hands it to Stop, and
        // takes it back.
        B.step("the keyboard");
        var f1 = foot();
        f1.focus();
        if (document.activeElement !== f1) throw new Error("the foot did not take the focus");
        var g3 = await heard(async function () {
            await key(f1, "Enter");
            f1.click();
        });
        one(g3, "CenteringReleaseTest_Click", padId, "Enter on the foot");
        var w2 = await opened("Enter on the foot");
        var start = button(W.start);
        await B.waitFor(function () { return document.activeElement === start; }, 3000, "Start to hold the focus, not " + where());
        var g4 = await heard(async function () { start.click(); });
        one(g4, "Start_Click", w2.$id, "Start from the keyboard");
        var stop = await B.waitFor(function () { var b = button(W.stop); return visible(b) && b; }, 8000, "Stop");
        await B.waitFor(function () { return document.activeElement === stop; }, 3000, "Stop to hold the focus, not " + where());
        var g5 = await heard(async function () { stop.click(); });
        one(g5, "Stop_Click", w2.$id, "Stop from the keyboard");
        await B.waitFor(function () { return line() === W.stopped && visible(button(W.start)); }, 8000, "Stopped with Start back");
        await B.waitFor(function () { return document.activeElement === button(W.start); }, 3000, "Start to hold the focus again, not " + where());
        out.notes.push("Enter on the foot opened the window with Start holding the focus. Start pressed from it handed the focus to Stop, "
            + "and Stop handed it back to Start as the state read Stopped");

        // Escape closes the window, and the focus goes back to the foot.
        B.step("Escape");
        var took2;
        var g6 = await heard(async function () { took2 = await key(button(W.start), "Escape"); });
        if (!took2) throw new Error("Escape in the window was left to the browser");
        one(g6, "Cancel", w2.$id, "Escape");
        await closed("Escape");
        await B.waitFor(function () { return document.activeElement === foot(); }, 3000, "the foot to hold the focus, not " + where());
        out.notes.push("Escape sent Cancel and closed the window, read on a fresh connection, and the focus went back to the foot");

        record(PAGE, 8492, "The Release Test shows at the Centering card's foot in Vehicle mode, hidden in Spring mode, with its name, "
            + "what it does and its state, and a press on it, with the mouse or by Enter, runs CenteringReleaseTest_Click on the pad, "
            + "which opens the window. Read on a fresh connection");
        record(WIN, 25, "The window opens with Ready, the chart, Before and After, and Start with Cancel. Enter with no control focused "
            + "presses Start, and the test ran against a wheel that does not move: Measuring with Stop in Start's place, then "
            + "ReleaseTest_Fail_NoMotion with Start back and no figures");
        record(WIN, 28, "Stop ends a running test with Stopped. Opened by a key, Start holds the focus, hands it to Stop as the test "
            + "starts, and takes it back as the test stops");
        record(WIN, 23, "Cancel and Escape send Cancel, which closes the window, read on a fresh connection, and the focus goes back "
            + "to the card's foot");
        out.skipped.push({ line: 20, why: "Run Again shows only after a measurement, which needs a test wheel that moves" });
        out.skipped.push({ line: 31, why: "Apply shows only after a measurement, which needs a test wheel that moves" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    } finally {
        try {
            var left = padId !== null && win();
            if (left) {
                M.invoke(left, "Cancel");
                await B.waitFor(function () { return !win(); }, 8000, "the window's clean-up");
                out.notes.push("clean-up: an open Release Test window was canceled");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + plain(e && e.message || e);
        }
    }
    out.notes = out.notes.map(plain);
    if (!out.ok) out.records = [];
    return out;
})()
