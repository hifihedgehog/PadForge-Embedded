// Turns on the speaker of a Sony pad on a box, for a run that reads the box's
// log and what reaches the pad. AudioPassthroughService builds a sink for a
// Sony pad whose mirror is on (AudioPassthroughService.cs 3342-3417), a wired
// one through the sound card that shares its container (3865-3950) and a
// Bluetooth one through its HID node (3792-3846), and writes a SINK build
// line for each.
// With {"rig":true} the pad is the box's own: a PlayStation controller
// holding the Series pad that tools/linux-probe/uinput-series.c makes, whose DualSense
// the board's loopback USB host (dummy_hcd) enumerates with its sound card.
// Without it the pad is a stand-in already connected, such as the Bluetooth one
// of tools/linux-probe/btsony-standin.py. {"name":N} is the pad's
// name in the device list, "DualSense Wireless Controller" unless given. The
// pad goes on a Keyboard + Mouse controller of its own, which puts nothing on
// the port. The run switches the mirror on, sends the Sound Output card's
// Test {"tests":N} times, 2 unless given, a second apart, waits {"seconds":N},
// 8 unless given, and switches the mirror off. Then it deletes the
// controllers, whatever happened before. Run it where the box lists no
// controller, with the settings copied first and put back after. The notes
// name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var name = args.name || "DualSense Wireless Controller";
    var made = [], cfgId = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function online(test) {
        return list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && test(r.ProductName || "");
        });
    }
    // Makes a controller with a device, as Add a Controller's tiles do, and
    // hands back its number.
    async function make(type, guid) {
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        M.invoke(M.root(), "CreateController", { Type: type, Device: String(guid) });
        var fresh = await B.waitFor(function () {
            var now = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (i) { return before.indexOf(i) < 0; });
            return now.length === 1 && now;
        }, 10000, "the " + type + " controller in the sidebar");
        made.push(fresh[0]);
        return fresh[0];
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");

        if (args.rig) {
            B.step("the box's own DualSense");
            var series = await B.waitFor(function () {
                var d = online(function (n) { return /Xbox Series/.test(n); });
                return d.length === 1 && d;
            }, 15000, "one Series pad online");
            await make("PlayStation", series[0].InstanceGuid);
        }
        B.step("the pad");
        var pads = await B.waitFor(function () {
            var d = online(function (n) { return n === name; });
            return d.length === 1 && d;
        }, 25000, "one pad by its name online");
        var pi = await make("KeyboardMouse", pads[0].InstanceGuid);
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the pad's settings on its controller");
        cfgId = pad.DeviceConfig.$id;
        out.notes.push("the pad's controller has a speaker route: " + (pad.SelectedDeviceCaps && pad.SelectedDeviceCaps.hasAudio === true));

        B.step("the mirror");
        M.set(M.byId(cfgId), "AudioPassthroughEnabled", true);
        // The new controller's own values come first, 3.7 MB of them, which
        // takes a Wi-Fi link several seconds.
        await B.waitFor(function () { return M.byId(cfgId).AudioPassthroughEnabled === true; }, 30000, "the mirror on");
        out.notes.push("mirror on at " + new Date().toISOString());
        await B.sleep(3000);
        for (var t = 0; t < (args.tests === undefined ? 2 : args.tests); t++) {
            M.invoke(S.padOf(pi), "SoundTestCommand");
            out.notes.push("Test at " + new Date().toISOString());
            await B.sleep(1000);
        }
        await B.sleep((args.seconds === undefined ? 8 : args.seconds) * 1000);
        M.set(M.byId(cfgId), "AudioPassthroughEnabled", false);
        await B.waitFor(function () { return M.byId(cfgId).AudioPassthroughEnabled === false; }, 8000, "the mirror off");
        out.notes.push("mirror off at " + new Date().toISOString());
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    } finally {
        try {
            for (var j = made.length - 1; j >= 0; j--) {
                if (!S.navItemOf(made[j])) continue;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made[j] });
                await B.waitFor(function () { return !S.navItemOf(made[j]); }, 15000, "a controller's delete");
            }
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + plain(e && e.message || e);
        }
    }
    out.records = [];
    out.notes = out.notes.map(plain);
    return out;
})()
