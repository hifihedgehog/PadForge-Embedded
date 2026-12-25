// Drives a MIDI slot's card (PadPage.xaml 4538-4628 at b09a9a31c) through its own
// controls on a box: the Channel box and the five boxes under More, their
// resets and Reset All, which the box runs as PadForge's handlers
// (model/MidiCard.cs on the core branch). With no controller listed, the
// run makes a MIDI one on the device whose row carries the name, "PadForge
// Test Wheel" by default or --set '{"name":N}', as Add a Controller does
// (CreateController), so restore the settings after it. The config's
// setters clamp Channel to 1 through 16 and a count to 128 less its start,
// and the resets put back Channel 1, CC Count 6 and Start CC 1
// (PadPage.SettingResets.cs 69-89).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function check(what, ok, detail) {
        if (!ok) throw new Error(what + (detail !== undefined ? " (" + plain(JSON.stringify(detail)) + ")" : ""));
        out.records.push({ line: 4538, check: what });
    }
    try {
        B.deadline(args.limitMs || 120000);
        var name = typeof args.name === "string" && args.name ? args.name : "PadForge Test Wheel";
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length === 0) {
            var rows = (M.root().Devices.Devices || []).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === name;
            });
            if (rows.length !== 1) throw new Error(rows.length + " connected rows carry the device's name, not 1");
            M.invoke(M.root(), "CreateController", { Type: "Midi", Device: String(rows[0].InstanceGuid) });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
            out.notes.push("made a MIDI controller holding the device");
        }
        var pi = S.navItems()[0].PadIndex;
        await B.waitFor(function () { var p = S.padOf(pi); return p && p.OutputType === "Midi"; }, 10000, "a MIDI slot");
        function cfg() { return S.padOf(pi).MidiConfig || {}; }
        location.hash = "#/pad/" + (pi + 1);
        var card = await B.waitFor(function () {
            var c = document.querySelector(".pm-midi-card");
            return c && !c.hidden && c.getBoundingClientRect().height > 0 && c;
        }, 15000, "the MIDI card");
        var boxes = card.querySelectorAll("input.text-box");
        var resets = card.querySelectorAll('[data-ui="SettingResetButton"]');
        var resetAll = card.querySelector('[data-ui="ResetAllButton"]');
        // The card stands 16 under what is over it (its Margin, 4542).
        function over() {
            for (var o = card.previousElementSibling; o; o = o.previousElementSibling) if (o.getBoundingClientRect().height > 0) return o;
            return null;
        }
        check("the card stands 16 under the card over it", over() && Math.abs(card.getBoundingClientRect().top - over().getBoundingClientRect().bottom - 16) < 0.6,
            over() && card.getBoundingClientRect().top - over().getBoundingClientRect().bottom);
        check("parts: 6 boxes, 6 resets and Reset All", boxes.length === 6 && resets.length === 6 && !!resetAll,
            [boxes.length, resets.length, !!resetAll]);
        var CH = 0, CCN = 1, SCC = 2;
        async function until(what, fn) { await B.waitFor(fn, 10000, what); await B.sleep(300); }
        async function typeIn(i, text, how) {
            var input = boxes[i];
            input.value = text;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            if (how === "enter") input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
            else input.dispatchEvent(new FocusEvent("blur"));
            await B.sleep(700);
        }
        async function click(el) { el.click(); await B.sleep(700); }
        check("the boxes show the slot's config", boxes[CH].value === String(cfg().Channel)
            && boxes[CCN].value === String(cfg().CcCount) && boxes[SCC].value === String(cfg().StartCc),
            [boxes[CH].value, cfg().Channel, boxes[CCN].value, cfg().CcCount]);
        await typeIn(CH, "5", "blur");
        await until("Channel 5", function () { return cfg().Channel === 5; });
        check("Channel 5 typed and left reaches the config", boxes[CH].value === "5", boxes[CH].value);
        await typeIn(CH, "99", "enter");
        await until("Channel clamped", function () { return cfg().Channel === 16; });
        check("Channel 99 with Enter is clamped to 16 and shown", boxes[CH].value === "16", boxes[CH].value);
        await click(resets[CH]);
        await until("Channel reset", function () { return cfg().Channel === 1; });
        check("the Channel reset puts back 1", boxes[CH].value === "1", boxes[CH].value);
        await typeIn(SCC, "125", "blur");
        await until("Start CC 125", function () { return cfg().StartCc === 125; });
        check("Start CC 125 holds CC Count under 128 less it", cfg().CcCount === 3 && boxes[CCN].value === "3",
            [cfg().CcCount, boxes[CCN].value]);
        await click(resetAll);
        await until("Reset All", function () { return cfg().StartCc === 1 && cfg().CcCount === 6 && cfg().Channel === 1; });
        check("Reset All puts back Start CC 1 and CC Count 6", boxes[SCC].value === "1" && boxes[CCN].value === "6",
            [boxes[SCC].value, boxes[CCN].value]);
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    }
    return out;
})()
