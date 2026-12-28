// A game's haptics on a Steam Controller 2026's grips, from the computer's
// end to the pad's: the run makes a PlayStation virtual controller, which is
// a DualSense with a sound card, holding a stand-in for that pad that logs
// every report it gets (tools/linux-probe/tone-personas.py). It needs a
// computer on the box's USB port that plays a track of four channels to that
// sound card once it finds it, as a game does. The page's part is short:
// - Play DualSense Haptics on This Controller is on from the start for this
//   pad, with Haptics Gain at 100 and Haptics Cutoff at its top.
// - It then waits args.seconds, 16 unless given, for the game to play. The
//   stand-in's log says what reached each grip.
// args.pid picks the stand-in: 28de:1302 on the cable, or with 0x1304 its
// dongle. The run deletes its controller at the end, whatever happened
// before. Run it where the box lists no controller. The notes name no
// device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var PID = args.pid || 0x1302, ids = "28de:" + PID.toString(16);
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, more = null, opened = false;
    var W = {
        section: "Lights & Sound",
        play: "Play DualSense Haptics on This Controller",
        gain: "Haptics Gain",
        cutoff: "Haptics Cutoff"
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function row(label) {
        return Array.prototype.filter.call(document.querySelectorAll("#pad-section-host .setting-row"), function (x) {
            var l = x.querySelector(".dz-label, .ends-label");
            return shown(x) && l && l.textContent === label;
        })[0];
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 120000);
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
        M.invoke(M.root(), "CreateController", { Type: "PlayStation", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceHasSampledGrips === true && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the controller's device with grips that take samples");
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var tab = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll(".section-strip-button"), function (b) {
                return shown(b) && b.textContent.trim() === W.section;
            })[0];
        }, 10000, W.section + " on the strip");
        B.click(tab, W.section);

        B.step("the rows");
        // They stand in the Sound Output card's More.
        more = await B.waitFor(function () {
            var switches = document.querySelector("#pad-section-host .audio-persona-switch");
            var fold = switches && switches.closest(".more-row");
            return fold && shown(fold) && fold;
        }, 10000, "the Sound Output card's More");
        if (!more.classList.contains("expanded")) {
            B.click(more.querySelector(":scope > .fold-line > .fold-head"), "More's head");
            opened = true;
        }
        var play = await B.waitFor(function () { return row(W.play); }, 5000, W.play);
        var box = play.querySelector("label.switch-check-box input");
        if (!box || box.checked !== true || pad.SelectedDevicePlaysHaptics !== true) throw new Error("the game's haptics do not start on");
        var gain = row(W.gain), cutoff = row(W.cutoff);
        if (!gain || !cutoff) throw new Error((gain ? W.cutoff : W.gain) + " is hidden");
        var edit = gain.querySelector("input.field-value-edit");
        if (!edit || edit.value !== "100") throw new Error(W.gain + " reads " + (edit && edit.value) + ", not 100");
        if (pad.DeviceConfig.AudioHapticsTopHz !== 3600) throw new Error(W.cutoff + " is " + pad.DeviceConfig.AudioHapticsTopHz + ", not 3600");
        out.records.push({ line: 4378, check: "Play DualSense Haptics on This Controller is on from the start for a Steam Controller 2026, with Haptics Gain at 100 "
            + "and Haptics Cutoff at its top" });

        B.step("the game's turn");
        await B.sleep(1000 * (args.seconds || 16));
        if (box.checked !== true) throw new Error("the switch went off while the game played");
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
