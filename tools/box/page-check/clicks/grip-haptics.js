// Clicks what Rumble & Haptics has for a Steam Controller 2026's grips
// (pages/pad-rumble.js, forceCard and adaptiveCard, PadPage.xaml 6971-6977
// and 7764-7774) on a box: Steady Rumble in the Force Feedback card, and
// the Adaptive Triggers group with Trigger Effect Strength, since that pad's
// grips play every trigger effect. PadForge shows them by the picked
// device's IDs (HapticToneService.HasSampledGrips). The run takes a stand-in
// for that pad that logs every report it gets
// (tools/linux-probe/tone-personas.py), 28de:1302 on the cable or with
// args.pid 0x1304 its dongle, or with 0x1205 one for a Steam Deck, which
// rumbles and has none of these rows. The run makes an Xbox controller
// holding it, opens Rumble & Haptics and reads each write back on a fresh
// connection. What it checks:
// - The device's facts, and for the Steam Deck that Steady Rumble is hidden
//   and that there is no Adaptive Triggers group.
// - Steady Rumble starts on, a click writes off and its reset puts on back.
// - The group's title says in its tooltip that the grips play the effects.
// - The group is a place of its section: whoever was sent to it, went to
//   another section and came back stands there again.
// - Trigger Effect Strength reads 50, a typed 80 writes 80 and moves the
//   slider, and its reset puts 50 back.
// - The left trigger takes Weapon from its list, and the group's Reset All
//   puts the mode and the strength back.
// - Test Rumble, once with Steady Rumble on and once with it off, for the
//   stand-in's log to be read against: the first comes as a tone in the
//   sample stream, the second as the pad's own rumble report. The notes give
//   each time.
// - With args.pulls, for a stand-in that pulls its right trigger over and
//   over: Vibration at 100 Hz and then Weapon with the GameCube preset on
//   the right trigger, for some pulls each. Both come in the right grip's
//   samples alone.
// The run deletes its controller at the end, whatever happened before. Run
// it where the box lists no controller, with the stand-in running. The notes
// name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var PID = args.pid || 0x1302, grips = PID === 0x1302 || PID === 0x1304, ids = "28de:" + PID.toString(16);
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, cfgId = null, more = null, opened = false;
    var W = {
        section: "Rumble & Haptics",
        sticks: "Sticks & Triggers",
        steady: "Steady Rumble", // 3757
        strength: "Trigger Effect Strength", // 2063
        tip: "Its triggers have no motors, so the grip on the same side plays each effect", // 2031
        weapon: "Weapon", // 2056
        vibration: "Vibration", // 2057
        gameCube: "GameCube", // PadPage.xaml 8112
        frequency: "Frequency (Hz)", // 2065
        resetAll: "Reset All" // 2462
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(l, check) { out.records.push({ line: l, check: check }); }
    function P() { return M.byId(padId); }
    function C() { return M.byId(cfgId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function section() { return document.querySelector("#pad-section-host .rumble-section"); }
    function group() { var s = section(); return s && s.querySelector('.bare-group-box[data-name="TabAdaptiveTriggers"]'); }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function rowBy(scope, label) {
        return Array.prototype.filter.call(scope.querySelectorAll(".setting-row"), function (x) {
            var l = x.querySelector(".dz-label, .ends-label");
            return l && l.textContent === label;
        })[0];
    }
    async function holds(prop, value, what) {
        await B.waitFor(function () { return C()[prop] === value; }, 8000, what);
        var f = await B.fresh();
        if (f.get(cfgId, prop) !== value) throw new Error("a fresh connection reads " + what + " otherwise");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            // A Steam controller on a cable is a keyboard and a mouse as
            // well, which Devices lists by the same IDs.
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.VendorId === 0x28DE && r.ProductId === PID
                && r.DeviceType !== "Keyboard" && r.DeviceType !== "Mouse";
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
        if (pad.SelectedDeviceHasSampledGrips !== grips || pad.SelectedDeviceCaps.gripsPlayTriggers !== grips || pad.SelectedDeviceCaps.hasAdaptiveTriggers === true)
            throw new Error("the device's facts read sampled grips " + pad.SelectedDeviceHasSampledGrips + ", grips for triggers "
                + pad.SelectedDeviceCaps.gripsPlayTriggers + ", adaptive triggers " + pad.SelectedDeviceCaps.hasAdaptiveTriggers);
        out.notes.push("made slot " + pi + " with the stand-in for " + ids);
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        function strip(name) {
            return Array.prototype.filter.call(document.querySelectorAll(".section-strip-button"), function (b) {
                return shown(b) && b.textContent.trim() === name;
            })[0];
        }
        B.click(await B.waitFor(function () { return strip(W.section); }, 10000, W.section + " on the strip"), W.section);
        await B.waitFor(function () { return shown(section()); }, 10000, "the section");
        // Steady Rumble stands in the Force Feedback card's More.
        more = one(section(), ".force-card > .more-row", "the Force Feedback card's More");
        if (!more.classList.contains("expanded")) {
            B.click(one(more, ":scope > .fold-line > .fold-head", "More's head"), "More's head");
            opened = true;
        }
        await B.waitFor(function () { return more.classList.contains("expanded") && shown(more.querySelector(".setting-row")); }, 3000, "More to open");
        var steady = rowBy(section(), W.steady);

        if (!grips) {
            B.step("no row for the grips");
            if (shown(steady)) throw new Error("Steady Rumble shows for " + ids);
            if (shown(group())) throw new Error("the Adaptive Triggers group shows for " + ids);
            rec(6963, "Steady Rumble and the Adaptive Triggers group are hidden for a pad whose grips take no samples");
        } else {
            B.step("Steady Rumble");
            if (!shown(steady)) throw new Error("Steady Rumble is hidden");
            var box = one(steady, "label.switch-check-box input", "Steady Rumble's switch");
            if (box.checked !== true || C().SteadyGripRumble !== true) throw new Error("Steady Rumble does not start on");
            B.click(one(steady, "label.switch-check-box", "Steady Rumble's switch"), "Steady Rumble's switch");
            await holds("SteadyGripRumble", false, "Steady Rumble off");
            B.click(one(steady, ".quiet-reset", "Steady Rumble's reset"), "Steady Rumble's reset");
            await holds("SteadyGripRumble", true, "Steady Rumble put back");
            await B.waitFor(function () { return box.checked === true; }, 3000, "the switch to read on");
            rec(6963, "Steady Rumble shows for a Steam Controller 2026, starts on, a click writes off and its reset puts on back. Read on a fresh connection");

            B.step("Test Rumble both ways");
            var test = one(section(), ".motor-test", "Test Rumble");
            async function rumbles(way) {
                await B.waitFor(function () { return !test.disabled; }, 5000, "Test Rumble to take a click");
                // The grips read their settings four times a second.
                await B.sleep(700);
                out.notes.push("Test Rumble with Steady Rumble " + way + " at " + new Date().toISOString().slice(11, 23));
                B.click(test, "Test Rumble");
                await B.sleep(1600);
            }
            await rumbles("on");
            B.click(one(steady, "label.switch-check-box", "Steady Rumble's switch"), "Steady Rumble's switch");
            await holds("SteadyGripRumble", false, "Steady Rumble off for the pad's own rumble");
            await rumbles("off");
            B.click(one(steady, ".quiet-reset", "Steady Rumble's reset"), "Steady Rumble's reset");
            await holds("SteadyGripRumble", true, "Steady Rumble put back after the test");

            B.step("the group");
            await B.waitFor(function () { return shown(group()); }, 5000, "the Adaptive Triggers group");
            var card = one(group(), ".adaptive-card", "the card");
            var title = one(card, ".hero-card-title", "the card's title");
            if ((title.title || title.getAttribute("data-tip") || "").indexOf(W.tip) < 0)
                throw new Error("the title does not say that the grips play the effects");
            var row = rowBy(card, W.strength);
            if (!shown(row)) throw new Error("Trigger Effect Strength is hidden");
            var edit = one(row, "input.field-value-edit", "its box"), slider = one(row, 'input[type="range"]', "its slider");
            if (edit.value !== "50" || slider.value !== "50") throw new Error("Trigger Effect Strength reads " + edit.value + " and " + slider.value + ", not 50");
            await B.typeThenLeave(edit, "80", "its box");
            await holds("GripTriggerStrength", 80, "a typed 80");
            await B.waitFor(function () { return slider.value === "80"; }, 3000, "the slider at 80");
            B.click(one(row, ".quiet-reset", "its reset"), "its reset");
            await holds("GripTriggerStrength", 50, "the strength put back");
            rec(7756, "Trigger Effect Strength shows for a Steam Controller 2026 at 50, writes a typed 80, which moves its slider, and its reset puts 50 back. "
                + "Read on a fresh connection");

            B.step("the group's place");
            // Search sends a user to a group by this number (PadPage.xaml.cs 1497-1515).
            var ADAPTIVE = 6;
            M.set(P(), "SelectedConfigTab", ADAPTIVE);
            await B.waitFor(function () { return list(P().LastTabsOfSections)[2] === ADAPTIVE; }, 5000, "the box to note the group as the section's last place");
            B.click(strip(W.sticks), W.sticks);
            await B.waitFor(function () { return P().SelectedConfigTab !== ADAPTIVE && !shown(section()); }, 5000, "the other section");
            B.click(strip(W.section), W.section);
            await B.waitFor(function () { return shown(section()); }, 5000, "the section again");
            await B.sleep(400);
            if ((await B.fresh()).get(padId, "SelectedConfigTab") !== ADAPTIVE) throw new Error("the section opens on another group than the one it was left on");
            await B.waitFor(function () { return shown(group()); }, 5000, "the group after the way back");
            card = one(group(), ".adaptive-card", "the card");
            edit = one(rowBy(card, W.strength), "input.field-value-edit", "its box");
            rec(2425, "The Adaptive Triggers group of a pad without trigger motors is a place of Rumble & Haptics: the section opens on it again after another one");

            B.step("a trigger's effect and Reset All");
            var left = one(card, "select", "the left trigger's list");
            await B.comboPick(left, function (o) { return o.textContent === W.weapon; }, "the left trigger's effect");
            await holds("LeftTriggerMode", "Weapon", "the left trigger at Weapon");
            await B.typeThenLeave(edit, "30", "its box");
            await holds("GripTriggerStrength", 30, "a typed 30");
            var all = Array.prototype.filter.call(card.querySelectorAll("button"), function (b) {
                return shown(b) && (b.textContent.trim() === W.resetAll || b.getAttribute("aria-label") === W.resetAll);
            })[0];
            if (!all) throw new Error("no Reset All");
            B.click(all, "Reset All");
            await holds("LeftTriggerMode", "Off", "the left trigger put back");
            await holds("GripTriggerStrength", 50, "the strength put back by Reset All");
            rec(7756, "The left trigger takes Weapon, and Reset All puts its mode and Trigger Effect Strength back. Read on a fresh connection");

            if (args.pulls) {
                B.step("the right trigger's effects under a pull");
                var right = card.querySelectorAll("select")[1];
                await B.comboPick(right, function (o) { return o.textContent === W.vibration; }, "the right trigger's effect");
                await holds("RightTriggerMode", "Vibration", "the right trigger at Vibration");
                var hz = await B.waitFor(function () { return Array.prototype.filter.call(card.querySelectorAll(".setting-row"), function (x) {
                    return shown(x) && x.textContent.indexOf(W.frequency) >= 0;
                })[0]; }, 3000, "the frequency's row");
                await B.typeThenLeave(one(hz, "input.field-value-edit", "the frequency's box"), "100", "the frequency's box");
                await holds("RightFrequency", 100, "a typed 100");
                await B.sleep(4200);
                await B.comboPick(right, function (o) { return o.textContent === W.weapon; }, "the right trigger's effect");
                await holds("RightTriggerMode", "Weapon", "the right trigger at Weapon");
                // GameCube puts the break at 63 percent, at full strength, so
                // each pull has one hard knock.
                var cubes = Array.prototype.filter.call(card.querySelectorAll("button"), function (b) { return shown(b) && b.textContent.trim() === W.gameCube; });
                B.click(cubes[1], "the right trigger's GameCube");
                await holds("RightEndPosition", 160, "the right trigger's break");
                await B.sleep(6200);
                B.click(all, "Reset All");
                await holds("RightTriggerMode", "Off", "the right trigger put back");
                rec(7756, "The right trigger took Vibration at 100 Hz and Weapon while it was pulled, for the stand-in's log to be read against");
            }
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (opened && more && more.boxFold && more.boxFold.expanded) more.boxFold.expand(false);
            if (focused) await B.focusPage(false);
            var rest = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var q = 0; q < rest.length; q++) {
                var i2 = rest[q];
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
