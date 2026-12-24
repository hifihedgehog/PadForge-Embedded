// Steps for the check of the box's composite port on a board's loopback
// (dummy_hcd), each noted with the PC's time so the box's journal can be
// read against it. {"phase":1}: a Keyboard + Mouse controller on the device
// whose row carries the name ("PadForge Test Wheel" by default, or {"name":N}),
// with its keyboard on hp-usb-keyboard and its mouse on Windows input. Then
// an Xbox controller on the same device, which the port should refuse beside
// a keyboard. Then that controller changed to Extended, which it should
// take. {"phase":2}: the second controller changed to PlayStation, which it
// should refuse. {"phase":3}: the PlayStation controller changed back to
// Keyboard + Mouse, which takes its saved keyboard again. Creates as Add a Controller's
// tiles do (shell/shell.js, CreateController), type changes as the type picker does (ChangeSlotType),
// the keyboard as the slot's device picker does (KbmSlotConfig). It leaves
// the controllers in place, so restore the box's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");

    function list(v) { return Array.isArray(v) ? v : []; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function note(text) { out.notes.push(new Date().toISOString() + " " + text); }
    function pads() { return S.navItems().map(function (n) { return n.PadIndex; }); }
    function typeOf(pi) { var p = S.padOf(pi); return p ? p.OutputType : null; }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        var name = typeof args.name === "string" && args.name ? args.name : "PadForge Test Wheel";
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        var rows = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === name;
        });
        if (rows.length !== 1) throw new Error(rows.length + " connected rows carry the device's name, not 1");
        var device = String(rows[0].InstanceGuid);
        if (args.phase === 3) {
            var ps = pads().filter(function (p) { return typeOf(p) === "PlayStation"; });
            if (ps.length !== 1) throw new Error(ps.length + " PlayStation controllers, not 1");
            note("changing the PlayStation controller to Keyboard + Mouse");
            M.invoke(M.root(), "ChangeSlotType", { PadIndex: ps[0], Type: "KeyboardMouse" });
            await B.waitFor(function () { return typeOf(ps[0]) === "KeyboardMouse"; }, 15000, "the new type");
            await B.sleep(10000);
            note("after 10 s: types " + pads().map(typeOf).join(", "));
            out.ok = true;
            out.notes = out.notes.map(plain);
            return out;
        }
        if (args.phase === 2) {
            if (pads().length !== 2) throw new Error("phase 2 wants the two controllers phase 1 left, and the box lists " + pads().length);
            var second = pads()[1];
            note("changing the second controller from " + typeOf(second) + " to PlayStation");
            M.invoke(M.root(), "ChangeSlotType", { PadIndex: second, Type: "PlayStation" });
            await B.waitFor(function () { return typeOf(second) === "PlayStation"; }, 15000, "the new type");
            await B.sleep(10000);
            note("after 10 s: types " + pads().map(typeOf).join(", "));
            out.ok = true;
            out.notes = out.notes.map(plain);
            return out;
        }
        if (pads().length !== 0) throw new Error("phase 1 wants no controllers, and the box lists " + pads().length);
        note("making the Keyboard + Mouse controller");
        M.invoke(M.root(), "CreateController", { Type: "KeyboardMouse", Device: device });
        await B.waitFor(function () { return pads().length === 1; }, 10000, "the first controller");
        var first = pads()[0];
        var cfg = await B.waitFor(function () { var p = S.padOf(first); return p && p.KbmConfig; }, 10000, "its Keyboard + Mouse config");
        M.set(cfg, "KeyboardDevice", "hp-usb-keyboard");
        M.set(cfg, "MouseDevice", "");
        await B.waitFor(function () { var c = S.padOf(first).KbmConfig; return c && c.KeyboardDevice === "hp-usb-keyboard"; }, 10000, "the keyboard pick");
        await B.sleep(8000);
        note("keyboard picked, 8 s on");
        note("making the Xbox controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: device });
        await B.waitFor(function () { return pads().length === 2; }, 10000, "the second controller");
        var secondPad = pads().filter(function (p) { return p !== first; })[0];
        await B.sleep(10000);
        note("Xbox made, 10 s on: types " + pads().map(typeOf).join(", "));
        note("changing the second controller to Extended");
        M.invoke(M.root(), "ChangeSlotType", { PadIndex: secondPad, Type: "Extended" });
        await B.waitFor(function () { return typeOf(secondPad) === "Extended"; }, 15000, "the Extended type");
        await B.sleep(12000);
        note("Extended, 12 s on: types " + pads().map(typeOf).join(", "));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    }
    out.notes = out.notes.map(plain);
    return out;
})()
