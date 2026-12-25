// Clicks the Bass Shakers group (pages/pad-rumble.js, bassGroup, PadPage.xaml
// 8534-8714 at 87cb34a07) on a box and reads each write back on a fresh connection. Run
// it with the box's settings copied first and put back after, where the
// box lists no controller: the run makes an Xbox controller with no device,
// whose virtual controller takes game feedback (RumbleAudioTabVisible), and
// deletes it at the end, whatever happened before. What it checks:
// - The head's words, the whole controller's chip and Reset All, and the
//   status line the box's meter timer writes once the section is on the
//   page (PadPage.xaml.cs 2807-2879): Audio output is not running. With the
//   switch on, the box's reconcile opens its renderer on the default device
//   (RumbleAudioService.cs 334-380 and 509-539), and the line reads Playing
//   to and that device's name. A box that lists no playback device says that
//   the device is unavailable, in the caution color, and the rest of the card
//   works the same. Nothing speaks of Bluetooth audio, which the box does not have.
// - The switch writes RumbleAudioEnabled, the card's controls rest while it
//   is off, and its reset turns it off.
// - Opening Output Device sends RefreshRumbleAudioEndpoints, and the list
//   holds System Default and then the box's playback devices, which ALSA's
//   cards give it (model/shims/BoundaryAudioEndpoints.cs). The run picks
//   System Default.
// - Channel Mode, Master Gain, Minimum Output, Response Curve, the Low Motor
//   voice's switch, frequency and gain, each written and put back by its
//   reset, and Reset All. A number past an end is held to it.
// - Minimum Output's Test, which plays the weakest rumble, the voice's Test,
//   Frequency Sweep and Stop send their commands. The voice's runs once the
//   voice is back at 40 Hz, and the sweep runs for 2.5 s. The notes give
//   each command's time, for reading a recording of the box's output made
//   during the run.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, moreWasOpen = null, padId = null;
    var W = {
        header: "Bass Shakers", // 5296
        desc: "Works with Xbox, DualShock 3, DualShock 4 / DualSense, and Nintendo Switch Pro virtual controllers, plus Extended virtual controllers with force feedback, such as racing wheels. It also works with the Steam Deck Controller (Composite), the SInput Gamepad and the Joypad-OS Steam Input Gamepad. Game feedback and Test Rumble play through the audio output. Macro rumble stays on the controller.", // 5299
        scope: "Whole controller", // 1982
        resetAll: "Reset All", // 2400
        inactive: "Audio output is not running.", // 5307
        active: "Playing to {0}.", // 5308
        missing: "The selected output device is unavailable. Audio stays off until it returns.", // 5376
        systemDefault: "System Default", // 4333
        stereo: "Controller Stereo", // 5314
        mono: "Mono (All Channels)", // 5313
        low: "Low Motor" // 5319
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function words(n) { return n ? n.textContent : null; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function P() { return M.byId(padId); }
    function card() { return document.querySelector("#pad-section-host .rumble-section .bass-card"); }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function more() { return one(card(), ":scope > .more-row", "the card's More row"); }
    function rows() { return Array.prototype.slice.call(more().querySelectorAll(".fold-body .setting-row")); }
    function rowBy(label) {
        var r = rows().filter(function (x) { var l = x.querySelector(".dz-label"); return l && words(l) === label; })[0];
        if (!r) throw new Error("no row " + label);
        return r;
    }
    function voiceRows() { return Array.prototype.slice.call(more().querySelectorAll(".bass-voices > .stack-panel")); }
    async function holds(obj, prop, value, what) {
        await B.waitFor(function () { return obj[prop] === value; }, 5000, what + " to read " + JSON.stringify(value));
        var f = await B.fresh();
        var got = f.get(obj.$id, prop);
        if (got !== value) throw new Error("a fresh connection reads " + what + " " + JSON.stringify(got) + ", not " + JSON.stringify(value));
    }
    async function typeInto(input, text, what) {
        await B.typeThenLeave(input, text, what);
    }
    function stamp(what) { out.notes.push(what + " at " + new Date().toISOString().slice(11, 23)); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems);
        }, 20000, "the graph's controllers");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox" });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.RumbleAudioTabVisible === true && Array.isArray(p.RumbleAudioVoices) && p.RumbleAudioVoices.length === 4 && p;
        }, 15000, "the controller's Bass Shakers members");
        padId = pad.$id;
        out.notes.push("made slot " + pi + " with no device");
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var rumble;
        try {
            rumble = await B.waitFor(function () {
                var b = document.querySelectorAll(".section-strip-button");
                return b.length > 2 && b[2].getBoundingClientRect().width > 0 && b[2];
            }, 10000, "Rumble & Haptics on the strip");
        } catch (e) {
            var b = Array.prototype.slice.call(document.querySelectorAll(".section-strip-button"));
            out.notes.push("strip: " + b.map(function (x) { return (x.hidden ? "hidden " : "") + Math.round(x.getBoundingClientRect().width); }).join(", ")
                + ", hash " + location.hash + ", OutputType " + JSON.stringify(P().OutputType) + ", tab " + JSON.stringify(P().SelectedConfigTab));
            throw e;
        }
        B.click(rumble, "Rumble & Haptics");

        // -- The head and the status line --
        B.step("the head");
        var c = await B.waitFor(function () { return card(); }, 10000, "the Bass Shakers card");
        var head = one(c, ".card-head", "the head");
        var title = one(head, ".hero-card-title", "the title");
        if (words(title) !== W.header || title.title !== W.desc) throw new Error("the title reads otherwise");
        if (words(one(head, ".chip-steel", "the chip")) !== W.scope) throw new Error("the chip reads " + words(head.querySelector(".chip-steel")));
        var resetAll = one(head, 'button[data-ui="ResetAllButton"]', "Reset All");
        if (words(resetAll) !== W.resetAll) throw new Error("Reset All reads " + words(resetAll));
        var status = await B.waitFor(function () {
            var s = c.querySelector(".bass-status");
            return s && words(s) === W.inactive && s;
        }, 5000, "the status line's words");
        if (status.classList.contains("caution")) throw new Error("the status line takes the caution color");
        if (/bluetooth/i.test(c.textContent)) throw new Error("the card speaks of Bluetooth audio");
        rec(8604, "the status line shows the box's meter timer's words, Audio output is not running., in the secondary color, once the section is on the page");

        // -- The switch, and the controls that rest while it is off --
        B.step("the switch");
        var enableRow = one(c, ":scope > .setting-row", "the switch's row");
        var sw = one(enableRow, ".switch-check-box input", "the switch");
        if (sw.checked || P().RumbleAudioEnabled !== false) throw new Error("the switch starts on");
        moreWasOpen = more().classList.contains("expanded");
        if (!moreWasOpen) B.click(one(more(), ":scope > .fold-line > .fold-head", "More's head"), "More's head");
        await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open");
        var master = one(rowBy("Master Gain"), "input.field-value-edit", "Master Gain's box");
        if (!master.disabled) throw new Error("Master Gain takes input while the switch is off");
        await realClick(sw.closest("label.switch-check-box"), "the switch");
        await holds(P(), "RumbleAudioEnabled", true, "RumbleAudioEnabled");
        await B.waitFor(function () { return !master.disabled; }, 3000, "Master Gain to take input");
        var head0 = W.active.slice(0, W.active.indexOf("{0}")), tail0 = W.active.slice(W.active.indexOf("{0}") + 3);
        var missing = false;
        await B.waitFor(function () {
            var t = words(c.querySelector(".bass-status")) || "";
            missing = t === W.missing;
            return missing || t.length > head0.length + tail0.length && t.indexOf(head0) === 0 && t.slice(-tail0.length) === tail0;
        }, 12000, "the status line to read Playing to a device");
        if (c.querySelector(".bass-status").classList.contains("caution") !== missing) throw new Error("the status line " + (missing ? "names no device without" : "plays in") + " the caution color");
        stamp(missing ? "No device" : "Playing");
        rec(8604, missing ? "with the switch on and no playback device, the status line says that the device is unavailable, in the caution color"
            : "with the switch on, the status line reads Playing to and the box's default device's name, in the secondary color, once the box's reconcile has opened its renderer");

        // -- Output Device --
        B.step("Output Device");
        var endpoint = one(rowBy("Output Device"), "select", "the Output Device list");
        var heard = B.asks(["RefreshRumbleAudioEndpoints"]);
        var picked = await B.comboPick(endpoint, function (o) { return o.textContent === W.systemDefault; }, "Output Device");
        await B.sleep(800);
        heard.stop();
        if (heard.got.length !== 1 || heard.got[0].id !== padId) throw new Error("opening the list sent " + heard.got.length + " refreshes");
        var options = list(P().RumbleAudioEndpointOptions);
        if (options.length < 1 || options[0].Id !== "" || options[0].Name !== W.systemDefault || endpoint.options.length !== options.length)
            throw new Error("the list holds " + options.length + " options, the page " + endpoint.options.length);
        if (missing !== (options.length === 1)) throw new Error("the list holds " + (options.length - 1) + " playback devices, and the status line says " + (missing ? "that there is none" : "that one plays"));
        var devices = options.slice(1).filter(function (o) { return typeof o.Id === "string" && o.Id.indexOf("playback:") === 0 && o.Name; });
        if (devices.length !== options.length - 1) throw new Error((options.length - 1 - devices.length) + " options are not the box's playback devices");
        await holds(P(), "RumbleAudioEndpointId", "", "RumbleAudioEndpointId");
        out.notes.push("Output Device lists " + picked + " and " + devices.length + " playback devices");
        rec(8584, "opening Output Device sends RefreshRumbleAudioEndpoints, and the list holds System Default and then the box's playback devices, picked as RumbleAudioEndpointId empty. Read on a fresh connection");

        // -- Channel Mode --
        B.step("Channel Mode");
        var modeRow = rowBy("Channel Mode");
        await B.comboPick(one(modeRow, "select", "the Channel Mode list"), function (o) { return o.textContent === W.stereo; }, "Channel Mode");
        await holds(P(), "RumbleAudioChannelMode", "Stereo", "RumbleAudioChannelMode");
        B.click(one(modeRow, ".quiet-reset", "Channel Mode's reset"), "Channel Mode's reset");
        await holds(P(), "RumbleAudioChannelMode", "", "RumbleAudioChannelMode");
        if (B.comboShows(one(modeRow, "select", "the Channel Mode list")) !== W.mono) throw new Error("the list does not show Mono after the reset");
        rec(8612, "Channel Mode writes Stereo for Controller Stereo, and its reset puts Mono back, an empty mode. Read on a fresh connection");

        // -- Master Gain --
        B.step("Master Gain");
        await typeInto(master, "30", "Master Gain's box");
        await holds(P(), "RumbleAudioMasterGain", 30, "RumbleAudioMasterGain");
        B.click(one(rowBy("Master Gain"), ".quiet-reset", "Master Gain's reset"), "Master Gain's reset");
        await holds(P(), "RumbleAudioMasterGain", 50, "RumbleAudioMasterGain");
        rec(8628, "Master Gain writes a typed 30, and its reset puts 50 back. Read on a fresh connection");

        // -- Minimum Output --
        B.step("Minimum Output");
        var leastRow = rowBy("Minimum Output"), leastBox = one(leastRow, "input.field-value-edit", "Minimum Output's box");
        await holds(P(), "RumbleAudioMinimumOutput", 0, "RumbleAudioMinimumOutput");
        await typeInto(leastBox, "12", "Minimum Output's box");
        await holds(P(), "RumbleAudioMinimumOutput", 12, "RumbleAudioMinimumOutput");
        if (leastRow.querySelector("input.ui-slider").value !== "12") throw new Error("the slider stands at " + leastRow.querySelector("input.ui-slider").value);
        await typeInto(leastBox, "80", "Minimum Output's box");
        await holds(P(), "RumbleAudioMinimumOutput", 50, "RumbleAudioMinimumOutput");
        await B.waitFor(function () { return leastBox.value === "50"; }, 3000, "the box to read 50 after a typed 80");
        var weakest = B.asks(["TestCommand", "RumbleAudioTestMinimumCommand"]);
        stamp("Minimum Output's Test");
        B.click(one(leastRow, ".bass-test", "Minimum Output's Test"), "Minimum Output's Test");
        await B.sleep(1800);
        weakest.stop();
        if (weakest.got.length !== 1 || weakest.got[0].command !== "RumbleAudioTestMinimumCommand" || weakest.got[0].id !== padId)
            throw new Error("Minimum Output's Test sent " + weakest.got.map(function (g) { return g.command; }).join(","));
        B.click(one(leastRow, ".quiet-reset", "Minimum Output's reset"), "Minimum Output's reset");
        await holds(P(), "RumbleAudioMinimumOutput", 0, "RumbleAudioMinimumOutput");
        rec(8648, "Minimum Output writes a typed 12, holds a typed 80 to 50, sends RumbleAudioTestMinimumCommand with its Test, and its reset puts 0 back. Read on a fresh connection");

        // -- Response Curve --
        B.step("Response Curve");
        var curveRow = rowBy("Response Curve"), curveBox = one(curveRow, "input.field-value-edit", "Response Curve's box");
        await holds(P(), "RumbleAudioResponseCurve", 1, "RumbleAudioResponseCurve");
        if (curveBox.value !== "1.00") throw new Error("Response Curve's box reads " + curveBox.value);
        await typeInto(curveBox, "0.55", "Response Curve's box");
        await holds(P(), "RumbleAudioResponseCurve", 0.55, "RumbleAudioResponseCurve");
        await typeInto(curveBox, "0.1", "Response Curve's box");
        await holds(P(), "RumbleAudioResponseCurve", 0.2, "RumbleAudioResponseCurve");
        await B.waitFor(function () { return curveBox.value === "0.20"; }, 3000, "the box to read 0.20 after a typed 0.1");
        B.click(one(curveRow, ".quiet-reset", "Response Curve's reset"), "Response Curve's reset");
        await holds(P(), "RumbleAudioResponseCurve", 1, "RumbleAudioResponseCurve");
        rec(8665, "Response Curve writes a typed 0.55, holds a typed 0.1 to 0.20, and its reset puts 1.00 back. Read on a fresh connection");

        // -- The Low Motor voice --
        B.step("the Low Motor voice");
        var voice = list(P().RumbleAudioVoices)[0];
        var vr = voiceRows()[0];
        var lines = vr.querySelectorAll(":scope > .setting-row");
        if (lines.length !== 2) throw new Error("the voice has " + lines.length + " rows");
        var check = one(lines[0], ".bass-voice-check", "the voice's check box");
        if (words(check.querySelector(".ui-check-text")) !== W.low) throw new Error("the voice reads " + words(check));
        await realClick(check, "the voice's check box");
        await holds(voice, "Enabled", false, "the voice's Enabled");
        await typeInto(one(lines[0], "input.field-value-edit", "the frequency's box"), "55", "the frequency's box");
        await holds(voice, "FrequencyHz", 55, "the voice's FrequencyHz");
        await typeInto(one(lines[1], "input.field-value-edit", "the gain's box"), "70", "the gain's box");
        await holds(voice, "GainPercent", 70, "the voice's GainPercent");
        var meter = one(lines[1], ".activity-bar.bass-meter", "the voice's meter");
        if (meter.getAttribute("aria-valuenow") !== "0") throw new Error("the meter reads " + meter.getAttribute("aria-valuenow") + " with no game feedback");
        rec(8674, "a voice's gain writes a typed 70, with its meter at 0 with no game feedback. Read on a fresh connection");
        var test = one(lines[0], ".bass-test", "the voice's Test");
        var asked = B.asks(["TestCommand", "RumbleAudioSweepCommand", "RumbleAudioStopTestCommand"]);
        B.click(one(lines[0], ".quiet-reset", "the voice's reset"), "the voice's reset");
        await holds(voice, "Enabled", true, "the voice's Enabled");
        await holds(voice, "FrequencyHz", 40, "the voice's FrequencyHz");
        await holds(voice, "GainPercent", 100, "the voice's GainPercent");
        stamp("Test");
        B.click(test, "the voice's Test");
        await B.sleep(2000);
        rec(8652, "a voice's switch writes Enabled off and its frequency a typed 55, its reset puts it back whole, on, 40 Hz and 100, and Test then sends TestCommand. Read on a fresh connection");

        // -- Check the Shakers --
        B.step("Check the Shakers");
        var check2 = rowBy("Check the Shakers");
        stamp("Frequency Sweep");
        B.click(one(check2, ".bass-sweep", "Frequency Sweep"), "Frequency Sweep");
        await B.sleep(2500);
        stamp("Stop");
        B.click(one(check2, ".bass-stop", "Stop"), "Stop");
        await B.sleep(800);
        asked.stop();
        var names = asked.got.map(function (g) { return g.command; }).join(",");
        if (names !== "TestCommand,RumbleAudioSweepCommand,RumbleAudioStopTestCommand") throw new Error("the buttons sent " + names);
        if (asked.got[0].id !== voice.$id || asked.got[1].id !== padId || asked.got[2].id !== padId) throw new Error("a command went to another object");
        rec(8694, "Frequency Sweep and Stop send RumbleAudioSweepCommand and RumbleAudioStopTestCommand to the controller, whose renderer plays on the box's default device");

        // -- Reset All --
        B.step("Reset All");
        await typeInto(master, "30", "Master Gain's box");
        await holds(P(), "RumbleAudioMasterGain", 30, "RumbleAudioMasterGain");
        await B.comboPick(one(modeRow, "select", "the Channel Mode list"), function (o) { return o.textContent === W.stereo; }, "Channel Mode");
        await holds(P(), "RumbleAudioChannelMode", "Stereo", "RumbleAudioChannelMode");
        await typeInto(leastBox, "12", "Minimum Output's box");
        await typeInto(curveBox, "0.55", "Response Curve's box");
        await holds(P(), "RumbleAudioMinimumOutput", 12, "RumbleAudioMinimumOutput");
        await holds(P(), "RumbleAudioResponseCurve", 0.55, "RumbleAudioResponseCurve");
        B.click(resetAll, "Reset All");
        await holds(P(), "RumbleAudioMasterGain", 50, "RumbleAudioMasterGain");
        await holds(P(), "RumbleAudioChannelMode", "", "RumbleAudioChannelMode");
        await holds(P(), "RumbleAudioMinimumOutput", 0, "RumbleAudioMinimumOutput");
        await holds(P(), "RumbleAudioResponseCurve", 1, "RumbleAudioResponseCurve");
        if (P().RumbleAudioEnabled !== true) throw new Error("Reset All turned the switch off");
        rec(8552, "Reset All puts Master Gain 30 back to 50, Channel Mode back to Mono, Minimum Output back to 0 and Response Curve back to 1, and leaves the switch on. Read on a fresh connection");

        // -- The switch's reset --
        B.step("the switch's reset");
        B.click(one(enableRow, ".quiet-reset", "the switch's reset"), "the switch's reset");
        await holds(P(), "RumbleAudioEnabled", false, "RumbleAudioEnabled");
        await B.waitFor(function () { return master.disabled && !sw.checked; }, 3000, "the card's controls to rest");
        rec(8559, "the switch writes RumbleAudioEnabled on, the card's controls take input only while it is on, and its reset turns it off. Read on a fresh connection");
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
