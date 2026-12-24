// Plays known tones on a pad whose haptics PadForge plays sound on as tones
// (HapticToneService.cs FamilyOf, 83-143), on a box with a stand-in for the
// pad that logs every report it gets. tools/linux-probe/tone-personas.py
// writes the stand-ins and tone-read.py reads the tones back out of a log.
// args.vid and args.pid name the pad. The run makes an Xbox controller
// holding it, as Add a Controller's tiles make one (MainWindow.xaml.cs
// 6264-6281), and then:
// - Opens Lights & Sound and presses the Sound Output card's Test, which
//   plays PadForge's test tone, 880 Hz for 350 ms, on the pad's sink
//   (PadViewModel.cs 7286-7299, HapticToneService.cs 377-397).
// - Makes a sound macro with a Play Sound step, as haptic-sound.js makes
//   one, whose file holds args.tones one after another, each a frequency, a
//   level, its seconds and the silence after it. Without args.tones they are
//   320 Hz and 160 Hz at half scale and 160 Hz at a quarter, a second each
//   with a second of silence after. A Delay step longer than the file
//   follows it, and the macro runs Always for the file's length and a
//   second more.
// - With args.unplug, sets the macro to Always again and waits for the pad
//   to go and to come back, which the run's operator does while a tone
//   plays, and then for one more pass of the file.
// The notes give each time, for the stand-in's log to be read against. The
// macro and the controller are deleted at the end, whatever happened before.
// The file the step posts goes with the box's next start
// (model/PageRoot.Packages.cs, SweepKept). Run it where the box lists no
// controller, with the stand-in running. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, macroId = null, heard = null, moreWasOpen = null;
    var ownClick = HTMLInputElement.prototype.click;
    var tones = args.tones || [[320, 0.5, 1, 1], [160, 0.5, 1, 1], [160, 0.25, 1, 1]];
    var NAME = "pagecheck-tones.wav";
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        section: "Lights & Sound", // 5294
        test: "Test", // 4337
        testTip: "Play a short beep on the selected output device" // 4338
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function P() { return M.byId(padId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function card() {
        var l = document.querySelector("#pad-section-host .lights-section"), g = l && l.querySelector('[data-name="TabAudio"]');
        return g && g.querySelector(".audio-card");
    }
    function pf(line) { return document.querySelector('.macro-actions-step.picked [data-pf="' + line + '"]'); }
    function stamp(what) { out.notes.push(what + " at " + new Date().toISOString().slice(11, 23)); }
    // The pad's own rows. A Steam controller on a cable is a keyboard and a
    // mouse as well, which Devices lists by the same IDs.
    function rows() {
        return list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsHiddenFromList !== true && r.VendorId === args.vid && r.ProductId === args.pid
                && r.DeviceType !== "Keyboard" && r.DeviceType !== "Mouse";
        });
    }
    function online() { return rows().filter(function (r) { return r.IsOnline === true; }); }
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
    // The tones in one file, 8000 Hz mono, 16 bits a sample.
    function wave() {
        var rate = 8000, samples = [];
        tones.forEach(function (t) {
            for (var i = 0; i < rate * t[2]; i++) samples.push(Math.round(32767 * t[1] * Math.sin(2 * Math.PI * t[0] * i / rate)));
            for (i = 0; i < rate * t[3]; i++) samples.push(0);
        });
        var n = samples.length, b = new Uint8Array(44 + 2 * n), d = new DataView(b.buffer);
        [82, 73, 70, 70].forEach(function (c, i) { b[i] = c; });
        d.setUint32(4, 36 + 2 * n, true);
        [87, 65, 86, 69, 102, 109, 116, 32].forEach(function (c, i) { b[8 + i] = c; });
        d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
        d.setUint32(24, rate, true); d.setUint32(28, 2 * rate, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
        [100, 97, 116, 97].forEach(function (c, i) { b[36 + i] = c; });
        d.setUint32(40, 2 * n, true);
        samples.forEach(function (v, i) { d.setInt16(44 + 2 * i, v, true); });
        return b;
    }
    async function trigger(mode) {
        M.set(M.byId(macroId), "TriggerMode", mode);
        await B.waitFor(function () { return M.byId(macroId).TriggerMode === mode; }, 8000, "the macro set to " + mode);
        stamp("the macro " + mode);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        if (!args.vid || !args.pid) throw new Error("args.vid and args.pid name the pad");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        await B.waitFor(function () { return online().length > 0; }, 15000, "the stand-in online by its IDs");
        // A second device by the same IDs would show within a few seconds.
        await B.sleep(3000);
        if (online().length !== 1) throw new Error(online().length + " devices online by the stand-in's IDs");
        out.notes.push("rows by the pad's IDs " + rows().length + ", online 1");
        var row = online()[0];

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(row.InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasAudio === true && Array.isArray(p.Macros) && p;
        }, 20000, "the controller's device with the Audio group");
        padId = pad.$id;
        out.notes.push("made slot " + pi + ", whose device has the Audio group, haptic tones " + pad.SelectedDeviceHasHapticTones);

        // -- Test --
        heard = B.asks(["SoundTestCommand"]);
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var strip = await B.waitFor(function () {
            var b = Array.prototype.filter.call(document.querySelectorAll(".section-strip-button"), function (x) {
                var n = x.querySelector(".section-name");
                return n && n.textContent === W.section && shown(x);
            });
            return b.length === 1 && b[0];
        }, 10000, "the Lights & Sound button");
        var restFrom = Date.now(), lastTab = pad.SelectedConfigTab;
        await B.waitFor(function () {
            if (pad.SelectedConfigTab !== lastTab) { lastTab = pad.SelectedConfigTab; restFrom = Date.now(); }
            return window.padforge.pad.sentTab(pad) === -1 && Date.now() - restFrom >= 1000;
        }, 10000, "the controller's tab at rest");
        B.click(strip, W.section);
        await B.waitFor(function () { return shown(card()); }, 10000, "the Sound Output card");
        var more = card().querySelector(".more-row");
        if (!more) throw new Error("no More row in the card");
        moreWasOpen = more.classList.contains("expanded");
        if (!moreWasOpen) {
            B.click(more.querySelector(".fold-head"), "More's head");
            await B.waitFor(function () { return more.classList.contains("expanded"); }, 4000, "More to open");
        }
        var test = await B.waitFor(function () {
            var b = card().querySelector(".audio-test-row > button");
            return shown(b) && b;
        }, 4000, "the Test row shown");
        if (test.textContent !== W.test || test.title !== W.testTip) throw new Error("the Test button reads " + test.textContent);
        B.step("Test");
        // Four seconds for the pad's sink, which PadForge looks to open
        // every three (HapticToneService.cs 904-923).
        await B.sleep(4000);
        B.click(test, "Test");
        stamp("Test");
        await B.waitFor(function () { return heard.got.some(function (g) { return g.command === "SoundTestCommand" && g.id === padId; }); }, 3000, "Test's command");
        await B.sleep(1500);

        // -- The sound macro --
        B.step("the sound macro");
        M.invoke(P(), "AddSoundMacroCommand");
        var macro = await B.waitFor(function () {
            var p = P(), m = p && list(p.Macros)[0];
            return m && list(m.Actions).length === 1 && list(m.Actions)[0].Type === "PlaySound" && m;
        }, 10000, "the sound macro");
        macroId = macro.$id;
        var play = list(macro.Actions)[0];
        M.set(macro, "SelectedAction", play);
        await B.waitFor(function () { return shown(pf(15576)); }, 10000, "the Play Sound step's Browse" + String.fromCharCode(0x2026));
        handFile(new File([wave()], NAME, { type: "audio/wav" }));
        await realClick(pf(15576), "Browse" + String.fromCharCode(0x2026));
        await B.waitFor(function () {
            var s = M.byId(play.$id);
            return s && typeof s.SoundFilePath === "string" && s.SoundFilePath.slice(-(NAME.length + 1)) === "/" + NAME;
        }, 8000, "the tones kept on the box as the step's file");
        var seconds = tones.reduce(function (n, t) { return n + t[2] + t[3]; }, 0);
        M.invoke(M.byId(macroId), "AddActionCommand");
        var delay = await B.waitFor(function () { var m = M.byId(macroId); return list(m.Actions).length === 2 && list(m.Actions)[1]; }, 8000, "the second step");
        M.set(delay, "Type", "Delay");
        await B.waitFor(function () { return M.byId(delay.$id).Type === "Delay"; }, 8000, "the second step a Delay");
        var pause = 1000 * seconds + 1500;
        M.set(M.byId(delay.$id), "DurationMs", pause);
        await B.waitFor(function () { return M.byId(delay.$id).DurationMs === pause; }, 8000, "the Delay longer than the file");
        await trigger("Always");
        await B.sleep(1000 * seconds + 1000);
        await trigger("OnPress");

        // -- The pad unplugged while a tone plays --
        if (args.unplug) {
            B.step("the pad unplugged");
            await B.sleep(1500);
            await trigger("Always");
            await B.waitFor(function () { return online().length === 0; }, 20000, "the pad gone");
            stamp("the pad gone");
            await B.waitFor(function () { return online().length === 1; }, 30000, "the pad back");
            stamp("the pad back");
            out.notes.push("rows by the pad's IDs " + rows().length);
            await B.sleep(2 * pause);
            await trigger("OnPress");
            var p2 = S.padOf(pi);
            out.notes.push("after the return the controller's device has haptic tones " + (p2 && p2.SelectedDeviceHasHapticTones));
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        try {
            if (heard) heard.stop();
            if (moreWasOpen === false && card()) {
                var m2 = card().querySelector(".more-row");
                if (m2 && m2.classList.contains("expanded")) B.click(m2.querySelector(".fold-head"), "More's head");
            }
            var p = padId && P();
            if (p && macroId && list(p.Macros).some(function (m) { return m.$id === macroId; })) {
                M.set(p, "SelectedMacro", M.byId(macroId));
                await B.waitFor(function () { var x = P(); return x.SelectedMacro && x.SelectedMacro.$id === macroId; }, 4000, "the macro picked");
                M.invoke(P(), "RemoveMacroCommand");
                await B.waitFor(function () { return list(P().Macros).length === 0; }, 4000, "the macro removed");
            }
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (q) { return made.indexOf(q) >= 0; });
            for (var j = 0; j < left.length; j++) {
                var i2 = left[j];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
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
