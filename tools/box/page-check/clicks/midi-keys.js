// Drives PadForge's MIDI picture (midi-preview.js) in its two places on a
// box: a MIDI device's readout under Test Inputs on the Devices page
// (Views/DevicesPage.xaml 1946-1971 at b09a9a31c), and a MIDI slot's picture on its
// controller page (Views/PadPage.xaml 3603).
//
// The test setup has no MIDI keyboard, so the run follows a stand-in played on
// the board: tools/linux-probe/midi-keys.py on the core branch, "PadForge Test
// Keys" by default or --set '{"name":N}'. In turns of three seconds it holds
// notes 60 and 61 with controller 7 at 100 and sends controller 20 one step
// up, then lets go with controller 7 at 32 and sends one step down. Start it
// before the run and leave it on until the run is over. The run checks:
// - The readout holds the two pictures under Note Outputs and CC Outputs,
//   with a key for each of the 128 notes and a bar for each of the 128
//   controllers, and no axes and no buttons.
// - The keys lit are the box's Notes, bar 7 is filled to its value, and
//   a step floods bar 20 for a moment, up in one color and down in the other.
// - A device of another kind, where one is connected, hides the pictures.
// - A MIDI slot made on the device draws its sliders and keys by its own
//   MidiConfig, and draws them again when CC Count changes.
// - Under the pointer a key's edge lights. A click on it records for its row
//   and the key flashes. What the stand-in plays next is the row's source,
//   and the key then lights with the slot's own note. The ring stands around
//   the key while it is picked.
// It ends with its slot deleted.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var PAD = "Views/PadPage.xaml";
    var made = -1;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function check(line, what, ok, detail, file) {
        if (!ok) throw new Error(what + (detail !== undefined ? " (" + JSON.stringify(detail) + ")" : ""));
        out.records.push(file ? { file: file, line: line, check: what } : { line: line, check: what });
    }
    function lit(svg) {
        return Array.prototype.map.call(svg.querySelectorAll("[data-note].on"), function (k) { return +k.getAttribute("data-note"); })
            .sort(function (a, b) { return a - b; });
    }
    function ccOf(text, n) { return atob(text).charCodeAt(n); }

    try {
        B.deadline(args.limitMs || 110000);
        var name = typeof args.name === "string" && args.name ? args.name : "PadForge Test Keys";
        location.hash = "#/devices";
        var vm = await B.waitFor(function () { var r = M.root(); return r && r.Devices; }, 20000, "Root.Devices");
        var row = await B.waitFor(function () {
            return list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && r.DeviceName === name; })[0];
        }, 20000, "the stand-in's row");
        M.invoke(vm, "SetPicked", [row]);
        await B.waitFor(function () { return vm.SelectedDevice === row && vm.IsMidiDevice === true; }, 8000, "the pick");

        B.step("the readout");
        var part = await B.waitFor(function () {
            var p = document.querySelector("#page-devices .dv-midi");
            return shown(p) && p.querySelectorAll(".midi-view").length === 2 && p;
        }, 8000, "the two pictures");
        var words = Array.prototype.map.call(part.querySelectorAll(".dv-rawlabel"), function (l) { return l.textContent; });
        check(1961, "the labels read Note Outputs and CC Outputs", words.join("|") === "Note Outputs|CC Outputs", words);
        var notes = part.querySelectorAll(".midi-view")[0], bars = part.querySelectorAll(".midi-view")[1];
        check(1963, "a key for each of the 128 notes, 230 tall", notes.querySelectorAll("[data-note]").length === 128
            && Math.abs(notes.getBoundingClientRect().height - 230) < 1, notes.querySelectorAll("[data-note]").length);
        check(1969, "a bar for each of the 128 controllers, 230 tall", bars.querySelectorAll("[data-cc]").length === 128
            && Math.abs(bars.getBoundingClientRect().height - 230) < 1, bars.querySelectorAll("[data-cc]").length);
        var raw = part.closest(".dv-raw");
        check(1946, "no axes and no buttons beside them", !shown(raw.querySelector(".dv-axes > *")) && !shown(raw.querySelector(".dv-buttons > *")));

        B.step("the keys and the bars");
        var bar7 = bars.querySelector('[data-cc="7"]'), bar20 = bars.querySelector('[data-cc="20"]');
        async function half(held, value, step) {
            await B.waitFor(function () {
                return list(vm.MidiReadout.Notes).join() === held.join() && ccOf(vm.MidiReadout.Cc, 7) === value
                    && lit(notes).join() === held.join() && Math.abs(+bar7.nextSibling.getAttribute("height") - value / 127 * 96) < 0.01;
            }, 6000, "the keys " + (held.join(" and ") || "none") + " and bar 7 at " + value);
            return B.waitFor(function () { return bar20.classList.contains(step); }, 6000, "bar 20's step " + step);
        }
        await half([60, 61], 100, "up");
        await half([], 32, "down");
        await half([60, 61], 100, "up");
        check(1963, "the keys lit are the notes the box holds, 60 and 61, and none when they are let go", true);
        check(1969, "bar 7 stands at 100 and at 32 of 127 as the box does", true);
        await B.waitFor(function () { return !bar20.classList.contains("up") && !bar20.classList.contains("down"); }, 2000, "the step to go out");
        check(1969, "an encoder's step floods bar 20 up and down in turn, and goes out", true);

        var other = list(vm.Devices).filter(function (r) { return r && r !== row && r.IsOnline === true && r.IsHiddenFromList !== true; })[0];
        if (other) {
            M.invoke(vm, "SetPicked", [other]);
            await B.waitFor(function () { return vm.SelectedDevice === other && !shown(part); }, 8000, "the pictures to hide for another device");
            check(1950, "a device of another kind hides the pictures", vm.IsMidiDevice !== true);
        } else out.skipped.push("no second device was connected, so hiding the pictures was not seen");

        B.step("a MIDI slot's picture");
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        M.invoke(M.root(), "CreateController", { Type: "Midi", Device: String(row.InstanceGuid) });
        var item = await B.waitFor(function () {
            return S.navItems().filter(function (n) { return before.indexOf(n.PadIndex) < 0; })[0];
        }, 15000, "the MIDI controller in the sidebar");
        made = item.PadIndex;
        var pad = await B.waitFor(function () { var p = S.padOf(made); return p && p.OutputType === "Midi" && p.MidiConfig && p; }, 10000, "the MIDI slot");
        location.hash = "#/pad/" + (made + 1);
        function view() {
            var v = document.querySelector(".pv-stage svg.midi-view");
            return shown(v) ? v : null;
        }
        function count(sel) { var v = view(); return v ? v.querySelectorAll(sel).length : -1; }
        var cfg = pad.MidiConfig;
        await B.waitFor(function () { return count("[data-cc]") === cfg.CcCount; }, 15000, "a slider for each of the slot's controllers");
        check(3603, "the slot's sliders and keys are its MidiConfig's, under both titles", count("[data-note].midi-pick") === cfg.NoteCount
            && Array.prototype.map.call(view().querySelectorAll(".midi-title"), function (t) { return t.textContent; }).join("|") === "CC Outputs|Note Outputs",
            [cfg.CcCount, count("[data-cc]"), cfg.NoteCount, count("[data-note].midi-pick")], PAD);
        var had = cfg.CcCount;
        M.set(cfg, "CcCount", had + 2);
        await B.waitFor(function () { return cfg.CcCount === had + 2 && count("[data-cc]") === had + 2; }, 6000, "two sliders more");
        M.set(cfg, "CcCount", had);
        await B.waitFor(function () { return count("[data-cc]") === had; }, 6000, "the first count again");
        check(3603, "the picture follows CC Count", true, undefined, PAD);

        B.step("a click on a key");
        function first() { return view().querySelector('[data-note="' + cfg.StartNote + '"].midi-pick'); }
        var at = first().getBoundingClientRect(), x = at.left + at.width * 0.3, y = at.top + at.height * 0.85;
        await B.mouse("mouseMoved", x - 1, y, 0);
        await B.mouse("mouseMoved", x, y, 0);
        check(3603, "a key's edge lights under the pointer", first().classList.contains("hover"), undefined, PAD);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
        await B.waitFor(function () { return pad.CurrentRecordingTarget === "MidiNote0"; }, 4000, "the recording for the first note");
        await B.waitFor(function () { return first().classList.contains("flash"); }, 1500, "the key to flash");
        check(3603, "a click on the first key records for its row, and the key flashes", true, undefined, PAD);
        await B.waitFor(function () { return !pad.CurrentRecordingTarget; }, 9000, "the stand-in's next turn to be recorded");
        var line = list(pad.Mappings).filter(function (r) { return r.TargetSettingName === "MidiNote0"; })[0];
        await B.waitFor(function () { return /^Midi /.test(String(line.SourceDescriptor || "")); }, 4000, "the row's source");
        out.notes.push("recorded " + line.SourceDescriptor + " for the first note");
        await B.waitFor(function () { return !first().classList.contains("flash"); }, 2000, "the flash to end");
        function sent() { return !!pad.MidiOutputSnapshot && list(pad.MidiOutputSnapshot.Notes)[0] === true; }
        await B.waitFor(function () { return sent() && first().classList.contains("on"); }, 8000, "the slot's note and its key lit");
        await B.waitFor(function () { return !sent() && !first().classList.contains("on"); }, 8000, "the slot's note and its key out");
        check(3603, "the recorded source plays the slot's first note, and its key lights with it", true, undefined, PAD);
        await B.waitFor(function () {
            var ring = document.querySelector(".pv-ring-line");
            if (!shown(ring)) return false;
            var r = ring.getBoundingClientRect(), k = first().getBoundingClientRect();
            return r.left <= k.left && r.right >= k.right && r.top <= k.top && r.bottom >= k.bottom && r.width < k.width + 24;
        }, 4000, "the ring around the picked key");
        check(3617, "the ring stands around the picked key", true, undefined, PAD);
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (made >= 0) {
            try {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !S.navItems().some(function (n) { return n.PadIndex === made; }); }, 8000, "the slot to go");
            } catch (e2) { out.notes.push("the slot made was not taken away: " + e2.message); }
        }
    }
    return out;
})()
