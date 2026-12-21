// Plays the Audio group's sound on the grips of a Flydigi Apex 6 Pro on a
// box, a uhid stand-in for one on its receiver (apex6-receiver.persona,
// tools/linux-probe/uhid-persona.c). PadForge gives the pad's grips, voice
// coils that take samples, a haptic sink (HapticToneService.cs 135-142),
// and its Flydigi session writes the samples to the pad in 8 ms stream
// reports (FlydigiApexSession.cs 704-730 and 784-970), which the stand-in
// prints as it gets them. The run makes an Xbox controller holding the
// stand-in, as Add a Controller's tiles make one (MainWindow.xaml.cs
// 6264-6281), and then:
// - Opens Lights & Sound, where the Audio group shows for a pad with
//   haptic tones (PadPage.xaml.cs 1190-1195 and 1355), and presses the
//   Sound Output card's Test, which sends SoundTestCommand. PadForge plays
//   its test tone on the pad's sink first (PadViewModel.cs 7286-7299,
//   HapticToneService.cs 377-397). Stop All Sounds follows 2.5 s later.
// - Turns the mirror on for args.mirrorSeconds (8 unless given) and off
//   again, as its switch writes AudioPassthroughEnabled. The mirror plays
//   what the box's default output plays on the pad (HapticToneService.cs
//   1530-1600). The run's operator plays a tone there meanwhile.
// - Makes a sound macro with a Play Sound step, as sound-step.js makes
//   one, its file a quarter second of args.hz (100 unless given) at half
//   scale, a Delay step of a second after it, and runs it Always for
//   args.seconds (4 unless given). The engine plays a slot's macro sounds
//   on the slot's sinks (SoundMacroService.cs 370-437).
// The notes give each time, for the stand-in's reports to be read against.
// The macro and the controller are deleted at the end, whatever happened
// before, and the mirror is turned off. The file the step posts stays
// beside the box's program for the operator to delete. Run it on a board
// with the settings copied first and put back after, where the box lists
// no controller, with the stand-in running. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, cfgId = null, macroId = null, heard = null, moreWasOpen = null;
    var ownClick = HTMLInputElement.prototype.click;
    // Flydigi's IDs for the Apex 6 Pro's receiver, as the persona gives them.
    var VID = 0x37D7, PID = 0x2502;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        header: "Audio", // 4327
        section: "Lights & Sound", // 5294
        test: "Test", // 4337
        testTip: "Play a short beep on the selected output device", // 4338
        stopAll: "Stop All Sounds" // 4339
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function P() { return M.byId(padId); }
    function C() { return M.byId(cfgId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function lights() { return document.querySelector("#pad-section-host .lights-section"); }
    function card() { var l = lights(), g = l && l.querySelector('[data-name="TabAudio"]'); return g && g.querySelector(".audio-card"); }
    function pf(line) { return document.querySelector('.macro-actions-step.picked [data-pf="' + line + '"]'); }
    function stamp(what) { out.notes.push(what + " at " + new Date().toISOString().slice(11, 23)); }
    function asked(command) { return heard.got.filter(function (g) { return g.command === command && g.id === padId; }).length; }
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
    // A quarter second of a tone at half scale, 8000 Hz mono.
    function tone(hz) {
        var n = 2000, b = new Uint8Array(44 + 2 * n), d = new DataView(b.buffer);
        [82, 73, 70, 70].forEach(function (c, i) { b[i] = c; });
        d.setUint32(4, 36 + 2 * n, true);
        [87, 65, 86, 69, 102, 109, 116, 32].forEach(function (c, i) { b[8 + i] = c; });
        d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
        d.setUint32(24, 8000, true); d.setUint32(28, 16000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
        [100, 97, 116, 97].forEach(function (c, i) { b[36 + i] = c; });
        d.setUint32(40, 2 * n, true);
        for (var i = 0; i < n; i++) d.setInt16(44 + 2 * i, Math.round(16384 * Math.sin(2 * Math.PI * hz * i / 8000)), true);
        return b;
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var rows = await B.waitFor(function () {
            var d = list(M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.VendorId === VID && r.ProductId === PID;
            });
            return d.length === 1 && d;
        }, 15000, "one stand-in online by Flydigi's IDs");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(rows[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasAudio === true && p.DeviceConfig && typeof p.DeviceConfig === "object"
                && Array.isArray(p.Macros) && p;
        }, 20000, "the controller's device with the Audio group");
        padId = pad.$id;
        cfgId = pad.DeviceConfig.$id;
        out.notes.push("made slot " + pi + ", whose device has the Audio group, haptic tones " + pad.SelectedDeviceHasHapticTones);
        if (C().AudioPassthroughEnabled !== false) throw new Error("the mirror is on at the start");

        // -- The section and Test --
        heard = B.asks(["SoundTestCommand", "SoundStopAllCommand"]);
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
        await B.waitFor(function () { return strip.getAttribute("aria-checked") === "true"; }, 5000, "the Lights & Sound button pressed");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Sound Output card");
        var title = card().querySelector(".card-head .hero-card-title");
        if (!title || title.textContent !== W.header) throw new Error("the card's title reads " + (title && title.textContent));
        // The Test row stands in the card's More (pages/pad-audio.js), opened
        // here and closed again at the end where it was closed.
        var more = card().querySelector(".more-row");
        if (!more) throw new Error("no More row in the card");
        moreWasOpen = more.classList.contains("expanded");
        if (!moreWasOpen) {
            B.click(more.querySelector(".fold-head"), "More's head");
            await B.waitFor(function () { return more.classList.contains("expanded"); }, 4000, "More to open");
        }
        var buttons = card().querySelectorAll(".audio-test-row > button");
        await B.waitFor(function () { return buttons.length === 2 && shown(buttons[0]); }, 4000, "the Test row shown");
        if (buttons.length !== 2) throw new Error(buttons.length + " buttons in the Test row");
        var test = buttons[0], stop = buttons[1];
        if (test.textContent !== W.test || test.title !== W.testTip || stop.textContent !== W.stopAll)
            throw new Error("the Test row reads " + test.textContent + " / " + stop.textContent);
        B.step("Test");
        // Two seconds for the pad's sink to open after the slot is made.
        await B.sleep(2000);
        B.click(test, "Test");
        stamp("Test");
        await B.waitFor(function () { return asked("SoundTestCommand") === 1; }, 3000, "Test's command");
        await B.sleep(2500);
        B.click(stop, "Stop All Sounds");
        stamp("Stop All Sounds");
        await B.waitFor(function () { return asked("SoundStopAllCommand") === 1; }, 3000, "Stop All's command");

        // -- The mirror --
        B.step("the mirror");
        await B.sleep(1500);
        M.set(C(), "AudioPassthroughEnabled", true);
        await B.waitFor(function () { return C().AudioPassthroughEnabled === true; }, 5000, "the mirror on");
        stamp("the mirror on");
        await B.sleep((args.mirrorSeconds || 8) * 1000);
        M.set(C(), "AudioPassthroughEnabled", false);
        await B.waitFor(function () { return C().AudioPassthroughEnabled === false; }, 5000, "the mirror off");
        stamp("the mirror off");

        // -- A sound macro --
        B.step("the sound macro");
        await B.sleep(1500);
        M.invoke(P(), "AddSoundMacroCommand");
        var macro = await B.waitFor(function () {
            var p = P(), m = p && list(p.Macros)[0];
            return m && list(m.Actions).length === 1 && list(m.Actions)[0].Type === "PlaySound" && m;
        }, 10000, "the sound macro");
        macroId = macro.$id;
        var play = list(macro.Actions)[0];
        // The command takes the pad to the macro editor (PadViewModel.cs
        // 7365-7380), and the page follows the box's tab.
        M.set(macro, "SelectedAction", play);
        await B.waitFor(function () { return shown(pf(15576)); }, 10000, "the Play Sound step's Browse" + String.fromCharCode(0x2026));
        var hz = args.hz || 100;
        handFile(new File([tone(hz)], "pagecheck-tone-" + hz + ".wav", { type: "audio/wav" }));
        await realClick(pf(15576), "Browse" + String.fromCharCode(0x2026));
        await B.waitFor(function () {
            var s = M.byId(play.$id);
            return s && typeof s.SoundFilePath === "string" && s.SoundFilePath.slice(-("/pagecheck-tone-" + hz + ".wav").length) === "/pagecheck-tone-" + hz + ".wav";
        }, 8000, "the tone kept on the box as the step's file");
        M.invoke(M.byId(macroId), "AddActionCommand");
        var delay = await B.waitFor(function () { var m = M.byId(macroId); return list(m.Actions).length === 2 && list(m.Actions)[1]; }, 8000, "the second step");
        M.set(delay, "Type", "Delay");
        await B.waitFor(function () { return M.byId(delay.$id).Type === "Delay"; }, 8000, "the second step a Delay");
        M.set(M.byId(delay.$id), "DurationMs", 1000);
        await B.waitFor(function () { return M.byId(delay.$id).DurationMs === 1000; }, 8000, "the Delay at a second");
        M.set(M.byId(macroId), "TriggerMode", "Always");
        await B.waitFor(function () { return M.byId(macroId).TriggerMode === "Always"; }, 8000, "the macro set to Always");
        stamp("the macro Always");
        await B.sleep((args.seconds || 4) * 1000);
        M.set(M.byId(macroId), "TriggerMode", "OnPress");
        await B.waitFor(function () { return M.byId(macroId).TriggerMode === "OnPress"; }, 8000, "the macro back to On Press");
        stamp("the macro On Press");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        try {
            if (heard) heard.stop();
            if (cfgId && C() && C().AudioPassthroughEnabled) M.set(C(), "AudioPassthroughEnabled", false);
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
