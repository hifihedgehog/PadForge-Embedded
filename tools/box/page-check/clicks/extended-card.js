// Drives the Extended card under the picture (pages/pad-mappings.js,
// PadPage.xaml 4428-4526) through its own controls, on the one Extended
// slot that extended-present.js made, and checks what the card shows and
// what the slot's config holds after each step against what PadForge's
// lines do (PadPage.xaml.cs 4910-5057, 5872-5929 and 6050-6086 at 068605b91,
// PadPage.SettingResets.cs 10-44). The headless page raises no focus
// events, so the script raises a box's blur by hand. The preset is
// padforge-custom, whose ids are 0xBEEF and 0xF000 and whose product string
// is "PadForge Game Controller". --set '{"preset":ID,"presetVid":"0x....",
// "presetPid":"0x...."}' then picks another preset and checks the card
// fills from it, and "finalVid":"0xBEEE" leaves that VID typed in the
// card at the end, for a read on the host. It hands back
// booleans, numbers and the texts the boxes show, and leaves the slot in
// place, so restore the board's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    var failed = 0;
    function check(name, ok, got) {
        out.notes.push((ok ? "ok " : "FAIL ") + name + (got === undefined ? "" : ": " + JSON.stringify(got)));
        if (!ok) failed++;
    }
    function hex(v) { return "0x" + ("000" + v.toString(16).toUpperCase()).slice(-4); }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 170000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (S.navItems().length !== 1) throw new Error("the box lists " + S.navItems().length + " controllers, not 1");
        var pi = S.navItems()[0].PadIndex;
        await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.OutputType === "Extended" && p.ExtendedConfig && p.ExtendedConfigBar && p;
        }, 15000, "the Extended slot's config and card");
        function pad() { return S.padOf(pi); }
        function cfg() { return pad().ExtendedConfig; }
        location.hash = "#/pad/" + (pi + 1);
        var card = await B.waitFor(function () {
            var c = document.querySelector(".pm-ext-card");
            return c && !c.hidden && c.getBoundingClientRect().height > 0 && c;
        }, 15000, "the Extended card");
        var boxes = card.querySelectorAll("input.text-box");
        var switches = card.querySelectorAll(".switch-check-box input");
        var resets = card.querySelectorAll('[data-ui="SettingResetButton"]');
        var resetAll = card.querySelector('[data-ui="ResetAllButton"]');
        // The card stands 16 under what is over it (its Margin, 4427).
        function over() {
            for (var o = card.previousElementSibling; o; o = o.previousElementSibling) if (o.getBoundingClientRect().height > 0) return o;
            return null;
        }
        check("the card stands 16 under the card over it", over() && Math.abs(card.getBoundingClientRect().top - over().getBoundingClientRect().bottom - 16) < 0.6,
            over() && card.getBoundingClientRect().top - over().getBoundingClientRect().bottom);
        check("parts: 7 boxes, 2 switches, 9 resets and Reset All",
            boxes.length === 7 && switches.length === 2 && resets.length === 9 && !!resetAll,
            [boxes.length, switches.length, resets.length, !!resetAll]);
        var PRODUCT = 0, VID = 1, PID = 2, STICKS = 3, TRIGGERS = 4, BUTTONS = 6;
        var rows = card.querySelector(".stack-panel");
        function rowsShown() { return !!rows && !rows.hidden && rows.getBoundingClientRect().height > 0; }
        function ground() { var g = document.querySelector(".pv-ground"); return g ? g.getBoundingClientRect().height : -1; }

        async function until(what, fn) { await B.waitFor(fn, 10000, what); await B.sleep(300); }
        // Text typed in a box, then its blur or Enter, as a person leaves it.
        async function typeIn(i, text, how) {
            var input = boxes[i];
            if (text !== null) {
                input.value = text;
                input.dispatchEvent(new Event("input", { bubbles: true }));
            }
            if (how === "enter") input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
            else input.dispatchEvent(new FocusEvent("blur"));
            await B.sleep(700);
        }
        async function click(el) { el.click(); await B.sleep(700); }

        // Customize on, as the slot was made (the card's rows show).
        if (cfg().Customize !== true) {
            await click(switches[0]);
            await until("Customize on", function () { return cfg().Customize === true; });
        }
        check("Customize on: the rows show and Reset All is enabled", rowsShown() && !resetAll.disabled);
        var start = { sticks: cfg().ThumbstickCount, triggers: cfg().TriggerCount, povs: cfg().PovCount, buttons: cfg().ButtonCount };
        out.notes.push("start: " + JSON.stringify(start) + ", boxes " + JSON.stringify(Array.prototype.map.call(boxes, function (b) { return plain(b.value); })));
        check("VID and PID show the preset's ids with no override",
            cfg().VendorId !== 0 || boxes[VID].value === "0xBEEF", boxes[VID].value);

        // 1. The VID box left with no typing, or with the preset's own id
        // typed: neither is an override of the user's
        // (ExtendedSlotConfig.TakeVendorId).
        if (cfg().VendorId === 0) {
            await typeIn(VID, null, "blur");
            check("an untouched VID box, left, writes no override", cfg().VendorId === 0 && boxes[VID].value === "0xBEEF",
                [cfg().VendorId, boxes[VID].value]);
            await typeIn(VID, "0x1234", "blur");
            await until("a typed override", function () { return cfg().VendorId === 0x1234; });
            await typeIn(VID, "0xBEEF", "blur");
            await until("the preset's own id typed", function () { return cfg().VendorId === 0; });
            check("the preset's own id typed is no override", boxes[VID].value === "0xBEEF", boxes[VID].value);
            await typeIn(VID, "0x1234", "blur");
            await until("an override again", function () { return cfg().VendorId === 0x1234; });
        }
        // 2. "zz" parses to 0 (ParseHexId), a change, so the card syncs and
        // the box shows the preset's id again.
        await typeIn(VID, "zz", "blur");
        await until("the override cleared", function () { return cfg().VendorId === 0; });
        check("zz over an override clears it and shows 0xBEEF", boxes[VID].value === "0xBEEF", boxes[VID].value);
        // 3. "zz" again: 0 again, which stores nothing, and the card syncs after
        // every entry (ExtendedOverride_Changed), so the box shows the preset's
        // id once more.
        await typeIn(VID, "zz", "blur");
        check("zz over no override gives way to 0xBEEF", cfg().VendorId === 0 && boxes[VID].value === "0xBEEF",
            [cfg().VendorId, boxes[VID].value]);
        // 4. The VID row's reset writes 0 and syncs the card (SettingResets.cs
        // 23 and 43).
        await click(resets[2]);
        await until("the box synced", function () { return boxes[VID].value === "0xBEEF"; });
        check("the VID reset shows 0xBEEF again", cfg().VendorId === 0, boxes[VID].value);

        // 5. Sticks "abc": no number, no write, and every count box shows its
        // count again (ApplyExtendedCustomValues).
        await typeIn(STICKS, "abc", "blur");
        await until("Sticks shown again", function () { return boxes[STICKS].value === String(cfg().ThumbstickCount); });
        check("abc in Sticks shows the count again", cfg().ThumbstickCount === start.sticks, boxes[STICKS].value);
        // 6. Sticks "99": the config's setter clamps it.
        await typeIn(STICKS, "99", "blur");
        await until("Sticks clamped", function () { return cfg().ThumbstickCount !== start.sticks || boxes[STICKS].value !== "99"; });
        check("99 in Sticks is clamped and shown as the config holds it",
            cfg().ThumbstickCount < 99 && boxes[STICKS].value === String(cfg().ThumbstickCount),
            [cfg().ThumbstickCount, boxes[STICKS].value]);
        // 7. Triggers 0 with Enter (ExtendedCustomValue_KeyDown).
        await typeIn(TRIGGERS, "0", "enter");
        await until("no triggers", function () { return cfg().TriggerCount === 0; });
        check("Enter in Triggers writes 0", boxes[TRIGGERS].value === "0", boxes[TRIGGERS].value);
        // 8. A count written on the config itself reaches the card through
        // its handler for the config.
        M.set(cfg(), "ButtonCount", 20);
        await until("Buttons 20 on the card", function () { return boxes[BUTTONS].value === "20"; });
        check("ButtonCount set on the config shows in the card", cfg().ButtonCount === 20, boxes[BUTTONS].value);
        // 9. The product string with Enter (ExtendedOverride_KeyDown).
        await typeIn(PRODUCT, "Card Test Wheel", "enter");
        await until("the product string", function () { return cfg().ProductString === "Card Test Wheel"; });
        check("Enter in Product String writes it", boxes[PRODUCT].value === "Card Test Wheel", plain(boxes[PRODUCT].value));

        // 10. Customize off: the rows hide, Reset All is disabled, and the
        // picture keeps its height, which counts the card folded
        // (FoldedSlotCardHeight).
        var before = ground();
        await click(switches[0]);
        await until("Customize off", function () { return cfg().Customize === false; });
        await B.sleep(500);
        check("Customize off hides the rows and disables Reset All", !rowsShown() && resetAll.disabled);
        check("the picture keeps its height", Math.abs(ground() - before) < 0.5, [before, ground()]);
        await click(switches[0]);
        await until("Customize on again", function () { return cfg().Customize === true; });
        await B.sleep(500);
        check("Customize on shows the rows again", rowsShown() && !resetAll.disabled);

        // 11. Force Feedback binds the config, and its reset sets it to what
        // the preset has (SettingResets.cs 25-43). Custom has it.
        var ffb = cfg().ForceFeedbackEnabled === true;
        await click(switches[1]);
        await until("Force Feedback flipped", function () { return cfg().ForceFeedbackEnabled === !ffb; });
        check("the Force Feedback switch flips the config", switches[1].checked === !ffb);
        await click(resets[8]);
        await until("Force Feedback on", function () { return cfg().ForceFeedbackEnabled === true; });
        check("the Force Feedback reset turns it on", switches[1].checked === true);
        var tipped = switches[1].closest("label"), label = switches[1].closest(".setting-row").querySelector(".pm-ext-label");
        function tipOf(el) { return el.title || el.getAttribute("data-tip") || ""; }
        check("the label and the switch say that a change gives the plain report",
            /DirectInput force feedback/.test(tipOf(tipped)) && tipOf(label) === tipOf(tipped), [plain(tipOf(tipped)), plain(tipOf(label))]);

        // 12. Reset All: no name and no ids of the user's, no OEM override
        // and the preset's counts, shown again (ExtendedResetDefaults_Click).
        await click(resetAll);
        await until("Reset All", function () {
            return cfg().ProductString === "" && cfg().ButtonCount === start.buttons;
        });
        var c = cfg();
        check("Reset All puts the preset's values back",
            c.ThumbstickCount === start.sticks && c.TriggerCount === start.triggers && c.PovCount === start.povs &&
            c.VendorId === 0 && c.ProductId === 0 && c.OemNameOverride === false,
            [c.ThumbstickCount, c.TriggerCount, c.PovCount, c.ButtonCount, c.VendorId, c.ProductId, c.OemNameOverride]);
        check("the card shows them",
            boxes[PRODUCT].value === "PadForge Game Controller" && boxes[STICKS].value === String(start.sticks) &&
            boxes[TRIGGERS].value === String(start.triggers) && boxes[BUTTONS].value === String(start.buttons) &&
            boxes[VID].value === "0xBEEF" && boxes[PID].value === "0xF000",
            Array.prototype.map.call(boxes, function (b) { return plain(b.value); }));

        // 13. Customize's reset turns it off (SettingResets.cs 20), and the
        // switch then turns it on again.
        await click(resets[0]);
        await until("Customize reset", function () { return cfg().Customize === false; });
        check("the Customize reset turns it off", switches[0].checked === false && !rowsShown());
        await click(switches[0]);
        await until("Customize on again", function () { return cfg().Customize === true; });

        // 14. On a preset whose report PadForge lays out itself, the counts,
        // the force feedback, their resets and the clone are off
        // (PadViewModel.CanChangeReport), and the next preset has them again.
        async function report(preset, on) {
            M.set(pad(), "ProfileId", preset);
            await until("the preset " + preset, function () { return pad().ProfileId === preset && pad().CanChangeReport === on; });
            var b = card.querySelectorAll("input.text-box"), s = card.querySelectorAll(".switch-check-box input"), r = card.querySelectorAll('[data-ui="SettingResetButton"]');
            var changing = [b[3], b[4], b[5], b[6], s[1], r[4], r[5], r[6], r[7], r[8], card.querySelector(".pm-ext-clone")];
            var others = [b[0], b[1], b[2], s[0], r[0], r[1], r[2], r[3]];
            check(preset + (on ? " lets" : " does not let") + " the card change its report",
                changing.every(function (el) { return el.disabled === !on; }) && others.every(function (el) { return !el.disabled; }),
                [changing.map(function (el) { return el.disabled; }), others.map(function (el) { return el.disabled; })]);
        }
        var custom = pad().ProfileId;
        await report("steam-controller-2", false);
        await report("logitech-g29", true);
        await report("sinput", false);
        await report(custom, true);

        // 15. Another preset (the header's Preset writes ProfileId): the card's
        // boxes fill again. With no override set the ids are the
        // preset's, the counts are what the preset seeds (PadViewModel.cs
        // 446 and 528-586 at bb59658c8), and the product string is the
        // preset's own, since the user has set none.
        if (typeof args.preset === "string") {
            M.set(pad(), "ProfileId", args.preset);
            await until("the preset's ids", function () { return boxes[VID].value === args.presetVid; });
            c = cfg();
            check("another preset fills the ids and the counts",
                pad().ProfileId === args.preset && boxes[PID].value === args.presetPid &&
                c.ProductString === "" && boxes[PRODUCT].value !== "" && boxes[PRODUCT].value !== "PadForge Game Controller" &&
                boxes[STICKS].value === String(c.ThumbstickCount) && boxes[TRIGGERS].value === String(c.TriggerCount) &&
                boxes[BUTTONS].value === String(c.ButtonCount),
                [boxes[VID].value, boxes[PID].value, c.ThumbstickCount, c.TriggerCount, c.PovCount, c.ButtonCount]);
        }
        if (typeof args.finalVid === "string") {
            await typeIn(VID, args.finalVid, "blur");
            await until("the final VID", function () { return cfg().VendorId !== 0; });
            out.notes.push("final VID typed: " + hex(cfg().VendorId) + ", box " + plain(boxes[VID].value));
        }
        out.notes.push("failed checks: " + failed);
        out.ok = failed === 0;
    } catch (e) { out.ok = false; out.error = plain(e && e.message || e); }
    out.notes = out.notes.map(plain);
    return out;
})()
