// A sound card that comes, is muted, goes while it plays and comes back, on a
// box with a DualSense, with no restart. The card is the stand-in that
// tools/linux-probe/usb-sound-card.py plugs in, and the DualSense
// the test one that uhid-persona.c makes there. A person or a script at the
// box plugs the card in once the run waits for it, moves its switch, unplugs
// it 3 s after it plays and plugs it in again 9 s later. What the page
// checks:
// - The card's microphone comes as a row on Devices, drawn and online, where
//   the box had none of it. PadForge walks its microphones again on Windows'
//   endpoint notice (InputManager.Step1.UpdateDevices.cs 2936-3008) and else
//   once in 10 minutes, so a row that comes in seconds comes by the notice.
// - Mute LED Mode at Follow Audio Device lists the card's two devices as the
//   list opens, and one is picked (PadPage.xaml 12162-12194). The device's own
//   log carries the mute LED at byte 9 of its output report 0x02.
// - Bass Shakers play to the card: Output Device lists it as the list opens,
//   and the status line reads Playing to and its name.
// - With the card gone the line reads PadForge's words for a missing device
//   in the caution color, and the row goes offline (RumbleAudioService.cs,
//   ReconcileCore, PadPage.xaml.cs 2865-2871). The pick stays.
// - With the card back the line reads Playing to its name again and the row
//   is online.
// The controller is deleted at the end, whatever happened before, and the
// others are left alone. Run it with the box's settings copied first and put
// back after. The notes give each step's time in UTC, for the board's log.
// --set '{"card": "the card's ID", "mic": "its microphone's row"}' names
// another card, and --set '{"pad": false}' leaves the DualSense and the mute
// LED out.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var CARD = args.card || "Sound", MIC = args.mic || "Test Sound:USB Audio", PAD = args.pad !== false;
    var startHash = location.hash, made = [], focused = false, padId = null, cfgId = null;
    // The names SDL gives the test DualSense: its PS5 driver's own, or the
    // persona's strings.
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    // The card's speaker, as the box names it (model/shims/
    // BoundaryAudioEndpoints.cs, Id).
    var ID = "playback:plughw:CARD=" + CARD + ",DEV=0";
    // Strings.resx 5367 and 5365.
    var PLAYING = "Playing to " + MIC + ".";
    var MISSING = "The selected output device is unavailable. Audio stays off until it returns.";

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function stamp(what) { out.notes.push(new Date().toISOString().slice(11, 23) + " " + what); }
    function C() { return M.byId(cfgId); }
    function P() { return M.byId(padId); }
    function devices() { var r = M.root(); return list(r && r.Devices && r.Devices.Devices); }
    function mic() { return devices().filter(function (r) { return r && r.DeviceTypeKey === "Microphone" && r.DeviceName === MIC; })[0] || null; }
    function online() { var r = mic(); return !!r && r.IsOnline === true; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function rowElOf(row) {
        return Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-row"), function (r) {
            return r.boxRowView && r.boxRowView.row === row;
        })[0] || null;
    }
    function bass() { return document.querySelector("#pad-section-host .rumble-section .bass-card"); }
    function status() { var s = bass() && bass().querySelector(".bass-status"); return s ? s.textContent : null; }
    function caution() { return bass().querySelector(".bass-status").classList.contains("caution"); }
    async function holds(o, prop, want, what) {
        await B.waitFor(function () { return o()[prop] === want; }, 6000, what);
        var f = await B.fresh(), got = f.get(o().$id, prop);
        if (got !== want) throw new Error("a fresh connection reads " + what + " " + JSON.stringify(got));
    }
    // A list that asks the box for its items as it opens, then a pick of the
    // card's speaker in it. An option's value is its place in the list.
    async function pickCard(select, what, refresh, items) {
        function at() { return items().map(function (o) { return o && o.Id; }).indexOf(ID); }
        var asked = B.asks([refresh]);
        try {
            await B.openList(select.boxCombo.box, what);
            await B.waitFor(function () { return at() >= 0 && select.options.length === items().length; }, 6000, "the card in " + what);
            await B.press(select.boxCombo.box, "Escape", what);
            await B.waitFor(function () { return !document.querySelector(".ui-combo-popup"); }, 3000, what + " to close");
        } finally {
            asked.stop();
        }
        if (asked.got.length !== 1) throw new Error(what + "'s opening sent " + asked.got.length + " calls");
        return B.comboPick(select, function (o) { return o.value === String(at()); }, what);
    }

    // Mute LED Mode at Follow Audio Device, with the card's speaker picked.
    async function follow(pi, pad) {
        await B.section(pi, "Lights & Sound");
        B.step("Follow Audio Device");
        cfgId = pad.DeviceConfig.$id;
        var ln = await B.waitFor(function () {
            var l = document.querySelector('#pad-section-host .lights-section .lighting-card [data-ui="FoldCard"][data-state-key="Pad.Lights.Indicators"]');
            return shown(l) && l;
        }, 10000, "the Indicator LEDs line");
        var head = one(ln, ".fold-line > .fold-head", "the line's head");
        if (head.getAttribute("aria-expanded") !== "true") B.click(head, "the line's head");
        var rows = await B.waitFor(function () {
            var r = ln.querySelectorAll(".fold-stack > .setting-row");
            return head.getAttribute("aria-expanded") === "true" && r.length === 4 && r;
        }, 3000, "the line to open");
        await B.comboPick(one(rows[2], 'select[data-ui="ComboBox"]', "Mute LED Mode"), function (o) { return o.value === "FollowDeviceMute"; }, "Mute LED Mode");
        await holds(C, "MicLedMode", "FollowDeviceMute", "Mute LED Mode");
        await B.waitFor(function () { return shown(rows[3]); }, 3000, "the Audio Device row");
        // The list has the card's microphone too (AudioMuteService.cs 67-96).
        var picked = await pickCard(one(rows[3], 'select[data-ui="ComboBox"]', "Audio Device"), "Audio Device", "MicLedDevicePicker_DropDownOpened",
            function () { return list(C().MicLedAvailableDevices); });
        await holds(C, "MicLedFollowDeviceId", ID, "Audio Device");
        stamp("the mute LED follows " + picked);
        rec(12177, "Audio Device lists a sound card that came while the box ran, and picks its playback device as MicLedFollowDeviceId. Read on a fresh connection");
        await B.sleep(args.muteMs || 11000);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 170000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        location.hash = "#/devices";

        // -- The card comes --
        B.step("the card");
        if (online()) throw new Error("the card is there at the start");
        stamp("no microphone of the card is online, " + devices().filter(function (r) { return r.DeviceTypeKey === "Microphone"; }).length + " rows of others");
        await B.waitFor(online, 60000, "the card's microphone");
        stamp("the card's microphone is online");
        await B.waitFor(function () { return shown(rowElOf(mic())); }, 5000, "the microphone's row drawn");
        out.notes.push("the row's words: " + rowElOf(mic()).textContent.replace(/\s+/g, " ").trim().slice(0, 80));

        // -- The controller --
        B.step("making the controller");
        var pads = devices().filter(function (r) { return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0; });
        if (PAD && pads.length !== 1) throw new Error(pads.length + " connected rows carry the test DualSense's names, not 1");
        M.invoke(M.root(), "CreateController", PAD ? { Type: "Xbox", Device: String(pads[0].InstanceGuid) } : { Type: "Xbox" });
        made = await B.waitFor(function () {
            var added = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; });
            return added.length === 1 && added;
        }, 10000, "the controller in the sidebar");
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.RumbleAudioTabVisible === true && (!PAD || (p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasIndicatorLeds === true
                && p.DeviceConfig && typeof p.DeviceConfig === "object")) && p;
        }, 15000, "the controller" + (PAD ? "'s device with indicator LEDs" : ""));
        padId = pad.$id;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);

        if (PAD) await follow(pi, pad);

        // -- Bass Shakers on the card --
        await B.section(pi, "Rumble & Haptics");
        B.step("Bass Shakers");
        var c = await B.waitFor(function () { return shown(bass()) && bass(); }, 10000, "the Bass Shakers card");
        var more = one(c, ":scope > .more-row", "the card's More row");
        if (!more.classList.contains("expanded")) B.click(one(more, ":scope > .fold-line > .fold-head", "More's head"), "More's head");
        await B.waitFor(function () { return more.classList.contains("expanded"); }, 3000, "More to open");
        var sw = one(c, ":scope > .setting-row .switch-check-box input", "the switch");
        B.click(sw.closest("label.switch-check-box"), "the switch");
        await holds(P, "RumbleAudioEnabled", true, "RumbleAudioEnabled");
        var row = Array.prototype.filter.call(more.querySelectorAll(".fold-body .setting-row"), function (x) {
            var l = x.querySelector(".dz-label");
            return l && l.textContent === "Output Device";
        })[0];
        await pickCard(one(row, "select", "the Output Device list"), "Output Device", "RefreshRumbleAudioEndpoints",
            function () { return list(P().RumbleAudioEndpointOptions); });
        await holds(P, "RumbleAudioEndpointId", ID, "RumbleAudioEndpointId");
        await B.waitFor(function () { return status() === PLAYING && !caution(); }, 15000, "the status line to read " + PLAYING);
        stamp("the status line reads " + status());

        // -- The card goes as it plays --
        B.step("the card's removal");
        var gone = B.waitFor(function () { return !online(); }, 40000, "the microphone's row to go offline").then(function () { stamp("the card's microphone is offline"); });
        await B.waitFor(function () { return status() === MISSING; }, 40000, "the status line to read a missing device");
        stamp("the status line reads the device missing");
        if (!caution()) throw new Error("the missing device's words are not in the caution color");
        await gone;
        await holds(P, "RumbleAudioEndpointId", ID, "RumbleAudioEndpointId");
        rec(8604, "with the sound card it plays on taken away, the status line reads PadForge's words for a missing device in the caution color, and the pick stays. Read on a fresh connection");

        // -- The card comes back --
        B.step("the card's return");
        var back = B.waitFor(online, 40000, "the microphone's row to come back").then(function () { stamp("the card's microphone is online again"); });
        await B.waitFor(function () { return status() === PLAYING && !caution(); }, 40000, "the status line to read " + PLAYING + " again");
        stamp("the status line reads " + status());
        await back;
        await B.sleep(1500);
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
        out.notes.push("the status line reads " + status() + ", the microphone is " + (online() ? "online" : mic() ? "offline" : "absent"));
    } finally {
        try {
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var q = 0; q < left.length; q++) {
                var i2 = left[q];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            location.hash = startHash;
            stamp("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
