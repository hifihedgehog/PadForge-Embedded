// Clicks the Sound Output card's rows for a pad that plays haptic tones
// (pages/pad-audio.js, engageRows, toneFilterRows and personaRows,
// PadPage.xaml 12883-13110) on a box. PadForge shows them by the picked
// device's IDs (HapticToneService.FamilyOf and HasSampledGrips), so the run
// takes a test joystick that carries a pad's IDs, which
// tools/linux-probe/uinput-joystick.c makes with those IDs given: 28de:1302,
// a Steam Controller 2026, whose grips take samples, or with args.pid
// 0x1102 the first Steam Controller, which plays tones. The run makes an Xbox controller holding it,
// opens Lights & Sound, opens the card's More and reads each write back on
// a fresh connection. What it checks:
// - The device facts: haptic tones, and the tone filter or sampled grips.
// - Play Mirrored Audio rests while the mirror is off and takes input once
//   it is on, writes Input, and its reset puts Always back. Release Delay
//   shows in a gated mode, writes a typed 750 and its reset puts 500 back.
// - Engage Input shows in Input mode: a pick writes the input's descriptor
//   to AudioMirrorEngageButton and shows its device under the row, its
//   reset empties it and the words read Unassigned, and Record starts a
//   recording, whose glyph turns to Stop, and a second press cancels it.
//   A picked input's name begins where Unassigned does and where the words
//   of the box above do.
// - For a pad that plays tones, High Tones writes Fold, Tone Limit shows
//   then and writes a typed 600, and the resets put 800 and Off back, which
//   hides Tone Limit. For sampled grips both are hidden.
// - Play DualSense Haptics on This Controller is on from the start for a
//   Steam Controller 2026 and off for every other pad, writes the other way,
//   and its reset puts the start back. Haptics Gain shows while it is on,
//   writes a typed 150, and its reset puts 100 back.
// - For sampled grips alone: Haptics Cutoff shows while the haptics are on,
//   writes a typed 2400 and its reset puts 3600 back, and Sound Cutoff writes
//   a typed 400 and its reset puts 250 back.
// The run deletes its controller at the end, whatever happened before. Run
// it with the settings copied first and put back after, where the
// box lists no controller, with the joystick running:
// uinput-joystick 600 28de:1302, or 28de:1102 (tools/linux-probe/uinput-joystick.c)
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var PID = args.pid || 0x1302, grips = PID === 0x1302, ids = "28de:" + PID.toString(16);
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, cfgId = null, moreWasOpen = null;
    var W = {
        engage: "Play Mirrored Audio", // 4360
        input: "While an Input Is Held", // 4367
        engageInput: "Engage Input", // 4369
        release: "Release Delay", // 4370
        unassigned: "Unassigned", // 126
        tones: "High Tones", // 4372
        fold: "Fold Them Down an Octave", // 4376
        limit: "Tone Limit", // 4377
        persona: "Play DualSense Haptics on This Controller", // 4378
        gain: "Haptics Gain", // 4380
        top: "Haptics Cutoff", // 4445
        lowPass: "Sound Cutoff", // 4447
        mirror: "Mirror System Audio to the Controller Speaker" // 4359
    };
    var STOP = String.fromCharCode(0xE71A), RECORD = String.fromCharCode(0xE7C8);

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(l, check) { out.records.push({ line: l, check: check }); }
    function P() { return M.byId(padId); }
    function C() { return M.byId(cfgId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function card() { return document.querySelector("#pad-section-host .lights-section .audio-card"); }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    // Where a row's slider ends (PadPage.xaml 13080 to 13113). A typed value goes past it.
    function ends(row, what, min, max) {
        var s = one(row, "input[type=range]", what + "'s slider");
        if (+s.min !== min || +s.max !== max) throw new Error(what + "'s slider goes from " + s.min + " to " + s.max);
    }
    function more() { return one(card(), ":scope > .more-row", "the card's More row"); }
    function rowBy(label) {
        var r = Array.prototype.slice.call(more().querySelectorAll(".setting-row")).filter(function (x) {
            var l = x.querySelector(".dz-label, .ends-label");
            return l && l.textContent === label;
        })[0];
        if (!r) throw new Error("no row " + label);
        return r;
    }
    // How far into its box a text begins.
    function starts(text, box) {
        var r = document.createRange();
        r.selectNodeContents(text);
        return r.getBoundingClientRect().left - box.getBoundingClientRect().left;
    }
    // A fold that is still opening moves the rows below it, so the click
    // waits until the part has stood still for 200 ms.
    async function atRest(el, what) {
        var was = "", since = 0;
        await B.waitFor(function () {
            var r = el.getBoundingClientRect(), now = r.left + "," + r.top;
            if (now !== was) { was = now; since = Date.now(); }
            return Date.now() - since > 200;
        }, 5000, what + " to stop moving");
    }
    async function realClick(el, what) {
        await atRest(el, what);
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function holds(obj, prop, value, what) {
        await B.waitFor(function () { return obj()[prop] === value; }, 8000, what);
        var f = await B.fresh();
        if (f.get(obj().$id, prop) !== value) throw new Error("a fresh connection reads " + what + " otherwise");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.VendorId === 0x28DE && r.ProductId === PID;
        });
        if (devs.length !== 1) throw new Error(devs.length + " connected rows carry " + ids + ", not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasAudio === true && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the controller's device with audio");
        padId = pad.$id;
        cfgId = pad.DeviceConfig.$id;
        if (pad.SelectedDeviceHasHapticTones !== true || pad.SelectedDeviceHasToneFilter !== !grips || pad.SelectedDeviceHasSampledGrips !== grips)
            throw new Error("the device's facts read tones " + pad.SelectedDeviceHasHapticTones + ", filter " + pad.SelectedDeviceHasToneFilter
                + ", sampled grips " + pad.SelectedDeviceHasSampledGrips);
        out.notes.push("made slot " + pi + " with the " + ids + " joystick: haptic tones, " + (grips ? "sampled grips" : "tone filter"));
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var lights = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button");
            return b.length > 4 && b[4].getBoundingClientRect().width > 0 && b[4];
        }, 10000, "Lights & Sound on the strip");
        B.click(lights, "Lights & Sound");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Sound Output card");
        await B.ownOffer();
        moreWasOpen = more().classList.contains("expanded");
        if (!moreWasOpen) B.click(one(more(), ":scope > .fold-line > .fold-head", "More's head"), "More's head");
        await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");

        // -- Play Mirrored Audio and Release Delay --
        B.step("Play Mirrored Audio");
        var engage = rowBy(W.engage), mode = one(engage, "select", "the engage picker");
        if (!mode.disabled) throw new Error("Play Mirrored Audio takes input while the mirror is off");
        var mirror = one(card(), 'label.switch-check-box input[aria-label="' + W.mirror + '"]', "the mirror's switch");
        await realClick(mirror.closest("label.switch-check-box"), "the mirror's switch");
        await holds(C, "AudioPassthroughEnabled", true, "the mirror on");
        await B.waitFor(function () { return !mode.disabled; }, 3000, "Play Mirrored Audio to take input");
        await B.comboPick(mode, function (o) { return o.textContent === W.input; }, "Play Mirrored Audio");
        await holds(C, "AudioMirrorEngageMode", "Input", "the engage mode Input");
        var release = rowBy(W.release);
        if (!shown(release)) throw new Error("Release Delay is hidden in Input mode");
        await B.typeThenLeave(one(release, "input.field-value-edit", "Release Delay's box"), "750", "Release Delay's box");
        await holds(C, "AudioMirrorEngageReleaseMs", 750, "Release Delay 750");
        B.click(one(release, ".quiet-reset", "Release Delay's reset"), "Release Delay's reset");
        await holds(C, "AudioMirrorEngageReleaseMs", 500, "Release Delay put back");
        rec(12847, "Release Delay shows in a gated mode, writes a typed 750 and its reset puts 500 back. Read on a fresh connection");

        // -- Engage Input --
        B.step("Engage Input");
        var inputRow = rowBy(W.engageInput);
        if (!shown(inputRow)) throw new Error("Engage Input is hidden in Input mode");
        var picker = one(inputRow, "select", "the input picker");
        if (!picker.options.length) throw new Error("the input picker lists no input");
        var box = picker.boxCombo.box, unassigned = starts(one(inputRow, ".picker-words", "Unassigned over the picker"), box);
        await B.comboPick(picker, function (o) { return o === picker.options[0]; }, "Engage Input");
        await B.waitFor(function () { return typeof C().AudioMirrorEngageButton === "string" && C().AudioMirrorEngageButton !== ""; }, 8000, "the input written");
        var f = await B.fresh();
        if (!f.get(cfgId, "AudioMirrorEngageButton")) throw new Error("a fresh connection reads no engage input");
        var device = one(inputRow.parentNode, ".audio-device-line", "the device line");
        await B.waitFor(function () { return shown(device) && device.textContent !== ""; }, 4000, "the input's device");
        await B.waitFor(function () { return B.comboShows(picker); }, 4000, "the picked input's name");
        var name = starts(one(box, ".ui-combo-text", "the picked input's name"), box);
        var above = starts(one(mode.boxCombo.box, ".ui-combo-text", "the mode's words"), mode.boxCombo.box);
        if (Math.abs(name - unassigned) > 0.6 || Math.abs(name - above) > 0.6)
            throw new Error("the picked input's name begins " + name.toFixed(1) + " into its box, Unassigned " + unassigned.toFixed(1)
                + " and the words of the box above " + above.toFixed(1));
        var record = one(inputRow, ".audio-record", "Record");
        if (P().MirrorEngageRecordButtonIcon !== RECORD) throw new Error("Record starts as another glyph");
        if (!record.hasAttribute("data-records")) throw new Error("Record is not marked for the keys (web/shell/recording.js)");
        B.click(record, "Record");
        await B.waitFor(function () { return P().MirrorEngageRecordButtonIcon === STOP; }, 5000, "the recording to start");
        B.click(record, "Record again");
        await B.waitFor(function () { return P().MirrorEngageRecordButtonIcon === RECORD; }, 5000, "the recording to stop");
        B.click(one(inputRow, ".quiet-reset", "Engage Input's reset"), "Engage Input's reset");
        await holds(C, "AudioMirrorEngageButton", "", "the engage input emptied");
        await B.waitFor(function () {
            var w = inputRow.querySelector(".picker-words");
            return w && shown(w) && w.textContent === W.unassigned && !shown(device);
        }, 4000, "Unassigned over the picker");
        out.notes.push("Engage Input picked its list's first input of " + picker.options.length);
        rec(12804, "Engage Input shows in Input mode: a pick writes the input to AudioMirrorEngageButton and shows its device, Record "
            + "starts a recording and a second press cancels it, and the reset empties the input, which reads Unassigned. Read on a fresh connection. "
            + "The picked input's name begins where Unassigned does");
        B.click(one(engage, ".quiet-reset", "Play Mirrored Audio's reset"), "Play Mirrored Audio's reset");
        await holds(C, "AudioMirrorEngageMode", "Always", "the engage mode put back");
        await B.waitFor(function () { return !shown(release) && !shown(inputRow); }, 3000, "Release Delay and Engage Input to hide");
        await realClick(mirror.closest("label.switch-check-box"), "the mirror's switch");
        await holds(C, "AudioPassthroughEnabled", false, "the mirror off");
        await B.waitFor(function () { return mode.disabled; }, 3000, "Play Mirrored Audio to rest");
        rec(12775, "Play Mirrored Audio takes input only while the mirror is on, writes Input, and its reset puts Always back, "
            + "which hides Engage Input and Release Delay. Read on a fresh connection");

        // -- High Tones and Tone Limit --
        B.step("High Tones");
        var tones = rowBy(W.tones), limit = rowBy(W.limit);
        if (grips) {
            if (shown(tones) || shown(limit)) throw new Error("High Tones shows for grips that take samples");
        } else {
            if (shown(limit)) throw new Error("Tone Limit shows while High Tones is Off");
            await B.comboPick(one(tones, "select", "the High Tones picker"), function (o) { return o.textContent === W.fold; }, "High Tones");
            await holds(C, "AudioToneFilterMode", "Fold", "High Tones Fold");
            await B.waitFor(function () { return shown(limit); }, 3000, "Tone Limit to show");
            await B.typeThenLeave(one(limit, "input.field-value-edit", "Tone Limit's box"), "600", "Tone Limit's box");
            await holds(C, "AudioToneLimitHz", 600, "Tone Limit 600");
            B.click(one(limit, ".quiet-reset", "Tone Limit's reset"), "Tone Limit's reset");
            await holds(C, "AudioToneLimitHz", 800, "Tone Limit put back");
            rec(12896, "Tone Limit shows with High Tones on, writes a typed 600 and its reset puts 800 back. Read on a fresh connection");
            B.click(one(tones, ".quiet-reset", "High Tones' reset"), "High Tones' reset");
            await holds(C, "AudioToneFilterMode", "Off", "High Tones put back");
            await B.waitFor(function () { return !shown(limit); }, 3000, "Tone Limit to hide");
            rec(12878, "High Tones writes Fold, which shows Tone Limit, and its reset puts Off back, which hides it. Read on a fresh connection");
        }

        // -- The persona's haptics and the two cutoffs --
        B.step("the persona's haptics");
        var persona = rowBy(W.persona), gain = rowBy(W.gain), top = rowBy(W.top), lowPass = rowBy(W.lowPass);
        var haptics = one(persona, "label.switch-check-box", "the persona's switch");
        async function plays(on, what) {
            await holds(P, "SelectedDevicePlaysHaptics", on, "the persona's haptics " + what);
            await B.waitFor(function () { return one(haptics, "input", "the switch's box").checked === on && shown(gain) === on && shown(top) === (on && grips); },
                3000, "the switch and the rows under it, " + what);
        }
        await plays(grips, "at the start");
        await realClick(haptics, "the persona's switch");
        await plays(!grips, "after a click");
        if (C()[grips ? "AudioPersonaHapticsOff" : "AudioPersonaHapticsEnabled"] !== true) throw new Error("the click is stored elsewhere");
        if (grips) {
            B.click(one(persona, ".quiet-reset", "the persona's reset"), "the persona's reset");
            await plays(true, "after the reset");
        }
        ends(gain, "Haptics Gain", 25, 300);
        await B.typeThenLeave(one(gain, "input.field-value-edit", "Haptics Gain's box"), "150", "Haptics Gain's box");
        await holds(C, "AudioPersonaHapticsGain", 150, "Haptics Gain 150");
        B.click(one(gain, ".quiet-reset", "Haptics Gain's reset"), "Haptics Gain's reset");
        await holds(C, "AudioPersonaHapticsGain", 100, "Haptics Gain put back");
        rec(13063, "Haptics Gain shows with the switch on, writes a typed 150 and its reset puts 100 back. Read on a fresh connection");
        if (grips) {
            ends(top, "Haptics Cutoff", 60, 3600);
            await B.typeThenLeave(one(top, "input.field-value-edit", "Haptics Cutoff's box"), "2400", "Haptics Cutoff's box");
            await holds(C, "AudioHapticsTopHz", 2400, "Haptics Cutoff 2400");
            B.click(one(top, ".quiet-reset", "Haptics Cutoff's reset"), "Haptics Cutoff's reset");
            await holds(C, "AudioHapticsTopHz", 3600, "Haptics Cutoff put back");
            rec(13079, "Haptics Cutoff shows with the switch on, writes a typed 2400 and its reset puts 3600 back. Read on a fresh connection");
        } else {
            B.click(one(persona, ".quiet-reset", "the persona's reset"), "the persona's reset");
            await plays(false, "after the reset");
        }
        rec(13054, "Play DualSense Haptics on This Controller starts " + (grips ? "on" : "off") + ", a click turns it round, which shows or hides Haptics Gain"
            + (grips ? " and Haptics Cutoff" : "") + ", and its reset puts the start back. Read on a fresh connection");
        if (shown(lowPass) !== grips) throw new Error("Sound Cutoff is " + (grips ? "hidden for a Steam Controller 2026" : "shown for a pad that plays tones"));
        if (grips) {
            ends(lowPass, "Sound Cutoff", 60, 1000);
            await B.typeThenLeave(one(lowPass, "input.field-value-edit", "Sound Cutoff's box"), "400", "Sound Cutoff's box");
            await holds(C, "AudioTritonLowPassHz", 400, "Sound Cutoff 400");
            B.click(one(lowPass, ".quiet-reset", "Sound Cutoff's reset"), "Sound Cutoff's reset");
            await holds(C, "AudioTritonLowPassHz", 250, "Sound Cutoff put back");
            rec(13096, "Sound Cutoff shows for a Steam Controller 2026, writes a typed 400 and its reset puts 250 back. Read on a fresh connection");
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (moreWasOpen === false && card()) {
                var m = card().querySelector(":scope > .more-row");
                if (m && m.boxFold && m.boxFold.expanded) m.boxFold.expand(false);
            }
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var q = 0; q < left.length; q++) {
                var i2 = left[q];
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
    if (!out.ok) out.records = [];
    return out;
})()
