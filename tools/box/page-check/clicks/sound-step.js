// Plays a Play Sound step through PadForge's macro engine on a box
// (InputManager.Step4b.EvaluateMacros.cs), for a run that listens on the
// box's sound output. The engine runs a slot's macros only while a device
// is online (InputManager.cs 2436-2526 at 068605b91, BeginIdlePoll), so the run makes an
// Xbox controller holding the Series pad that
// tools/linux-probe/uinput-series.c makes, as Add a Controller's tiles make one
// (MainWindow.xaml.cs 6297-6314), makes a
// sound macro with New Sound Macro's command (PadViewModel.cs 7590-7605),
// gives its Play Sound step a file through Browse... (a quarter second of
// a 440 Hz tone at half scale), adds a Delay step of a second with Add
// Action (MacroItem.cs 2889-2895) and sets the macro to run Always. The
// engine starts an Always macro again each time it ends
// (EvaluateMacros.cs 683-684 and 840-841), so the tone plays once a
// second. The run waits the seconds window.__boxClick gives (4 unless
// given), then removes the macro and the controller, whatever happened
// before. The file it posts goes with the box's next start
// (model/PageRoot.Packages.cs, SweepKept). Run it on the board with the
// settings copied first and put back after, where the box lists no
// controller, with that pad running and the box's output recorded.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, macroId = null;
    var ownClick = HTMLInputElement.prototype.click;

    function list(v) { return Array.isArray(v) ? v : []; }
    function P() { return M.byId(padId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function pf(line) { return document.querySelector('.macro-actions-step.picked [data-pf="' + line + '"]'); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The page's file picker gets this file when it opens.
    function handFile(file) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            var input = this, dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }
    // A quarter second of a 440 Hz tone at half scale, 8000 Hz mono.
    function tone() {
        var n = 2000, b = new Uint8Array(44 + 2 * n), d = new DataView(b.buffer);
        [82, 73, 70, 70].forEach(function (c, i) { b[i] = c; });
        d.setUint32(4, 36 + 2 * n, true);
        [87, 65, 86, 69, 102, 109, 116, 32].forEach(function (c, i) { b[8 + i] = c; });
        d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
        d.setUint32(24, 8000, true); d.setUint32(28, 16000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
        [100, 97, 116, 97].forEach(function (c, i) { b[36 + i] = c; });
        d.setUint32(40, 2 * n, true);
        for (var i = 0; i < n; i++) d.setInt16(44 + 2 * i, Math.round(16384 * Math.sin(2 * Math.PI * 440 * i / 8000)), true);
        return b;
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var devs = await B.waitFor(function () {
            var d = list(M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && /Xbox Series/.test(r.ProductName || "");
            });
            return d.length === 1 && d;
        }, 15000, "one Series pad online");

        B.step("making the controller and the sound macro");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () { var p = S.padOf(pi); return p && Array.isArray(p.Macros) && p; }, 15000, "the controller's pad");
        padId = pad.$id;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        M.invoke(pad, "AddSoundMacroCommand");
        var macro = await B.waitFor(function () {
            var p = P(), m = p && list(p.Macros)[0];
            return m && list(m.Actions).length === 1 && list(m.Actions)[0].Type === "PlaySound" && m;
        }, 10000, "the sound macro");
        macroId = macro.$id;
        var play = list(macro.Actions)[0];
        M.set(macro, "SelectedAction", play);
        await B.waitFor(function () { return shown(pf(15576)); }, 10000, "the Play Sound step's Browse" + String.fromCharCode(0x2026));

        B.step("the step's file");
        handFile(new File([tone()], "pagecheck-tone.wav", { type: "audio/wav" }));
        await realClick(pf(15576), "Browse" + String.fromCharCode(0x2026));
        await B.waitFor(function () {
            var s = M.byId(play.$id);
            return s && typeof s.SoundFilePath === "string" && s.SoundFilePath.slice(-"/pagecheck-tone.wav".length) === "/pagecheck-tone.wav";
        }, 8000, "the tone kept on the box as the step's file");

        B.step("the Delay step and Always");
        M.invoke(M.byId(macroId), "AddActionCommand");
        var delay = await B.waitFor(function () { var m = M.byId(macroId); return list(m.Actions).length === 2 && list(m.Actions)[1]; }, 8000, "the second step");
        M.set(delay, "Type", "Delay");
        await B.waitFor(function () { return M.byId(delay.$id).Type === "Delay"; }, 8000, "the second step a Delay");
        M.set(M.byId(delay.$id), "DurationMs", 1000);
        await B.waitFor(function () { return M.byId(delay.$id).DurationMs === 1000; }, 8000, "the Delay at a second");
        var t0 = Date.now();
        M.set(M.byId(macroId), "TriggerMode", "Always");
        await B.waitFor(function () { return M.byId(macroId).TriggerMode === "Always"; }, 8000, "the macro set to Always");
        out.notes.push("the macro ran Always from " + new Date(t0).toISOString());
        await B.sleep((args.seconds || 4) * 1000);
        M.set(M.byId(macroId), "TriggerMode", "OnPress");
        await B.waitFor(function () { return M.byId(macroId).TriggerMode === "OnPress"; }, 8000, "the macro back to On Press");
        out.notes.push("and stopped at " + new Date().toISOString());
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        try {
            var p = padId && P();
            if (p && macroId && list(p.Macros).some(function (m) { return m.$id === macroId; })) {
                M.set(p, "SelectedMacro", M.byId(macroId));
                await B.waitFor(function () { var x = P(); return x.SelectedMacro && x.SelectedMacro.$id === macroId; }, 4000, "the macro picked");
                M.invoke(P(), "RemoveMacroCommand");
                await B.waitFor(function () { return list(P().Macros).length === 0; }, 4000, "the macro removed");
            }
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (q) { return made.indexOf(q) >= 0; });
            left.sort(function (x, y) { return y - x; });
            for (var j = 0; j < left.length; j++) {
                var count = S.navItems().length;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: left[j] });
                await B.waitFor(function () { return S.navItems().length === count - 1; }, 10000, "the slot's delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    out.records = [];
    return out;
})()
