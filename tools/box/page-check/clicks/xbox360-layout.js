// Picks the Xbox 360 layout the box adds beside the HIDMaestro profile
// (pages/pad.js renderPreset, model/Xbox360Layout.cs), which PadForge does
// not have, since the choice is the user's: an Xbox
// 360 pad on the box's shared port presents its game controller interface
// alone or a retail pad's four. Run it on the board with dummy_hcd loaded, so
// the port is the loopback host's, the settings copied first and put back
// after, and the test joystick (uinput-joystick in the board's fixtures)
// running. It makes four Xbox slots on the joystick, each on the Xbox 360
// wired profile, since the pick shows only for a profile that presents
// HIDMaestro's wired XUSB function and PadForge's default Xbox profile is
// a Bluetooth one (InputManager.Step5.VirtualDevices.cs 2963 at 87cb34a07). Through
// the page's picker it puts each of the first three on the interface
// alone as it is made, so the fourth fits with its four: 7 IN and 6 OUT
// endpoints of the port's 7 and 7. It holds for holdMs while the board's host is
// read. Then it picks four interfaces on the first slot, which the port
// cannot hold beside the others, and checks that the picker shows the
// kept pick, picks the interface alone on the fourth, which the box
// presents, and holds again. With "race": true it writes each of the first
// three picks as the page's picker writes it right after the slot's profile
// changes, while the box makes the pad again, so the pick can reach the box
// before or after the create reads it (Xbox360Layouts.Pick and AfterPlug).
// With "burst": true it then sends two picks on the second slot at once,
// four interfaces and the interface alone, and then four, each as the
// page's picker writes it and before the box has answered the one before,
// so a relayout thread that still waits or still starts the bridge meets
// the later picks (BoxGadget.Relayout). It checks that the slot ends on
// each burst's last pick and holds after each while the host is read.
// The slots it made are deleted at the end, whatever happened before. The
// notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("tools/box/model/Xbox360Layout.cs");
    var startHash = location.hash, made = [], focused = false;
    var hold = typeof args.holdMs === "number" ? args.holdMs : 60000;
    var ALONE = "gamepad", FOUR = "four", WIRED = "xbox-360-wired";

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function bar(pi) { var p = S.padOf(pi); return p && p.Xbox360LayoutBar; }
    function nameOf(b, id) {
        var c = list(b && b.Choices).filter(function (x) { return x && x.Id === id; });
        return c.length === 1 ? c[0].Name : null;
    }
    function picker() {
        var sel = document.querySelector(".pad-layout-label + .pad-preset-picker select");
        return sel && sel.boxCombo && shown(sel.boxCombo.box) ? sel : null;
    }
    function label() {
        var l = document.querySelector(".pad-layout-label");
        return l && shown(l) ? l.textContent : null;
    }

    // Shows slot pi's page and waits for the box's layout pick on it.
    async function open(pi) {
        location.hash = "#/pad/" + (pi + 1);
        await B.waitFor(function () { var b = bar(pi); return b && b.Shown === true && picker() && b; }, 15000,
            "slot " + (pi + 1) + "'s layout pick");
        // The header draws again on the slot's first changes: wait for a
        // picker that stays.
        await B.sleep(800);
        return await B.waitFor(picker, 10000, "slot " + (pi + 1) + "'s layout picker after the first draws");
    }

    // Picks id on slot pi's picker and waits until the box answers with
    // want, the pick the box keeps. A pick the box keeps changes the
    // slot's Layout. A refused pick leaves it, and the box's answer draws
    // the kept item on the picker again over the one clicked.
    async function pickOn(pi, id, want) {
        var sel = await open(pi);
        var b = bar(pi);
        await B.comboPick(sel, function (o) { return o.value === id; }, "slot " + (pi + 1) + "'s layout picker");
        var clicked = B.comboShows(sel);
        if (id === want)
            await B.waitFor(function () { return bar(pi) && bar(pi).Layout === want; }, 10000,
                "the box's answer " + want + " on slot " + (pi + 1));
        else
            await B.waitFor(function () { var p = picker(); return p && B.comboShows(p) === nameOf(b, want); }, 10000,
                "the kept item drawn again on slot " + (pi + 1) + "'s picker");
        await B.sleep(1500);
        if (bar(pi).Layout !== want) throw new Error("slot " + (pi + 1) + " holds " + bar(pi).Layout + " after the pick, not " + want);
        var now = picker();
        if (!now || B.comboShows(now) !== nameOf(b, want))
            throw new Error("slot " + (pi + 1) + "'s picker shows the wrong item after the pick");
        out.notes.push("slot " + (pi + 1) + ": picked " + nameOf(b, id) + ", the picker showed "
            + (clicked === nameOf(b, id) ? "it" : "the other item") + " on the click, and the box keeps " + nameOf(b, want));
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 400000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        // A slot the box holds already stays as it is: the run uses the
        // slots it makes, and the port must be free of other devices.
        out.notes.push("the box lists " + S.navItems().length + " controllers at the start");
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === "PadForge Test Joystick";
        });
        if (devs.length !== 1) throw new Error(devs.length + " connected rows carry the test joystick's name, not 1");
        await B.focusPage(true);
        focused = true;

        for (var k = 0; k < 4; k++) {
            B.step("slot " + (k + 1) + " made");
            var before = S.navItems().map(function (n) { return n.PadIndex; });
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
            var pi = await B.waitFor(function () {
                var now = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; });
                return now.length === 1 ? now[0] + 1 : 0;
            }, 10000, "slot " + (k + 1) + " in the sidebar") - 1;
            made.push(pi);
            // The Xbox 360 wired profile, as the page's profile picker
            // writes it, and the pad made again on it.
            M.set(await B.waitFor(function () { return S.padOf(pi); }, 10000, "slot " + (pi + 1) + "'s pad in the graph"), "ProfileId", WIRED);
            if (args.race === true && k < 3) {
                var rb = await B.waitFor(function () { var b2 = bar(pi); return b2 && b2.Shown === true && b2; }, 15000,
                    "slot " + (pi + 1) + "'s layout pick");
                M.set(rb, "Layout", ALONE);
                await B.waitFor(function () { return bar(pi) && bar(pi).Layout === ALONE; }, 10000,
                    "the box's answer " + ALONE + " on slot " + (pi + 1));
                await B.sleep(8000);
                var rp = await open(pi);
                if (bar(pi).Layout !== ALONE || B.comboShows(rp) !== nameOf(bar(pi), ALONE))
                    throw new Error("slot " + (pi + 1) + " does not keep the interface alone written as it was made");
                out.notes.push("slot " + (pi + 1) + ": the interface alone written as the pad was made, and the box keeps it");
                continue;
            }
            await B.waitFor(function () { var p = S.padOf(pi), b2 = bar(pi); return p && p.ProfileId === WIRED && b2 && b2.Shown === true; },
                15000, "slot " + (pi + 1) + " on the Xbox 360 wired profile");
            await B.sleep(5000);
            var b = bar(pi);
            await open(pi);
            if (k === 0) {
                var words = [label(), nameOf(b, ALONE), nameOf(b, FOUR)];
                if (words[0] !== b.Label) throw new Error("the picker's label is not the box's");
                out.notes.push("the pick's words: " + words.join(", "));
                if (picker().options.length !== 2) throw new Error("the picker lists " + picker().options.length + " items, not 2");
            }
            if (b.Layout !== FOUR) throw new Error("slot " + (k + 1) + " starts at " + b.Layout + ", not " + FOUR);
            if (k < 3) {
                await pickOn(pi, ALONE, ALONE);
                // The bridge starts again on a thread of its own: let it
                // take the port before the next slot asks for it.
                await B.sleep(6000);
            }
        }
        out.notes.push("hold 1: 4 slots, the first 3 on the interface alone");
        await B.sleep(hold);

        B.step("the refused pick and the kept one");
        await pickOn(made[0], FOUR, ALONE);
        await pickOn(made[3], ALONE, ALONE);
        out.notes.push("hold 2: 4 slots, each on the interface alone");
        await B.sleep(hold);

        if (args.burst === true) {
            var bi = made[1];
            var bursts = [[FOUR, ALONE], [FOUR, ALONE, FOUR, ALONE]];
            for (var s = 0; s < bursts.length; s++) {
                B.step("burst " + (s + 1));
                await open(bi);
                var bb = bar(bi), picks = bursts[s], last = picks[picks.length - 1];
                if (bb.Layout !== ALONE) throw new Error("slot " + (bi + 1) + " holds " + bb.Layout + " before burst " + (s + 1));
                picks.forEach(function (id) { M.set(bb, "Layout", id); });
                await B.sleep(10000);
                var bp = await open(bi);
                if (bar(bi).Layout !== last || B.comboShows(bp) !== nameOf(bar(bi), last))
                    throw new Error("slot " + (bi + 1) + " does not end burst " + (s + 1) + " on its last pick");
                out.notes.push("burst " + (s + 1) + ": " + picks.length + " picks sent at once on slot " + (bi + 1)
                    + ", and the box keeps " + nameOf(bar(bi), last));
                out.notes.push("hold " + (s + 3) + ": 4 slots, each on the interface alone");
                await B.sleep(hold);
            }
        }

        if (args.race === true)
            out.records.push({ line: 303, check: "the Xbox 360 layout pick written as each of 3 Xbox slots was made again on the wired "
                + "profile on the loopback host, kept on each, beside a fourth slot's four interfaces, then a pick of four interfaces "
                + "the port refused with the kept pick shown, and the last slot moved to the interface alone (Xbox360Layouts.Pick, 238)" });
        else
            out.records.push({ line: 303, check: "the Xbox 360 layout pick beside the HIDMaestro profile on 4 Xbox slots on the loopback host: "
                + "the box's words, 3 picks of the interface alone, a pick of four interfaces the port refused with the kept pick shown, "
                + "and the last slot moved to the interface alone" });
        if (args.burst === true)
            out.records.push({ line: 303, check: "the Xbox 360 layout pick sent 2 and then 4 times at once on one of 4 Xbox slots on the loopback "
                + "host, each pick before the box answered the one before, and the slot ending on the last pick of each (BoxGadget.Relayout)" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
        out.records = [];
    } finally {
        try {
            if (focused) await B.focusPage(false);
            // From the highest index down: a delete moves the slots above
            // it down into the index it frees.
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            left.sort(function (x, y) { return y - x; });
            for (var q = 0; q < left.length; q++) {
                var i2 = left[q];
                // Each delete starts the port's bridge again for the
                // devices left, which can take the box several seconds.
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 30000, "slot " + (i2 + 1) + "'s delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.records = [];
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
