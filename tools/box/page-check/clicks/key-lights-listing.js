// Checks the box's side of the Key Colors card with a lit stand-in: the box
// lists the stand-in's HID collections, PadForge's Ducky family finds its
// lights, and the keyboard row links to them through the container both
// share (shims/BoxHidDevices.cs). Made a controller's device, the keyboard
// row carries hasPeripheralLighting and keyColorsCard, as SyncKeyColorsCard
// sets them for a row whose linked unit has a light for each key
// (PadPage.xaml.cs 5448-5462), read on a fresh connection as well. It does
// not read what the card draws (PadPage.xaml 12379).
// Run it on a board with its settings copied first and put back
// after, with the Ducky One 2 RGB stand-in served on dummy_udc.0. The run
// makes an Xbox controller with the keyboard row and deletes it at the end,
// whatever happened before, and leaves every controller it found alone.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function standIn(r) {
        return r && r.IsOnline === true && r.VendorId === 0x04D9 && r.ProductId === 0x0348 && r.DeviceTypeKey === "Keyboard";
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 90000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        var before = S.navItems().map(function (n) { return n.PadIndex; });

        B.step("the stand-in's keyboard row");
        var rows = await B.waitFor(function () {
            var found = list(M.root().Devices.Devices).filter(standIn);
            return found.length ? found : null;
        }, 15000, "a connected keyboard row with the stand-in's IDs");
        out.notes.push("connected keyboard rows with 04D9:0348: " + rows.length);
        if (rows.length !== 1) throw new Error(rows.length + " connected keyboard rows carry the stand-in's IDs, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(rows[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === before.length + 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; });
        if (made.length !== 1) throw new Error(made.length + " new controllers in the sidebar, not 1");
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && typeof p.SelectedDeviceCaps === "object" && p;
        }, 15000, "the controller's device facts");
        try {
            await B.waitFor(function () { return pad.SelectedDeviceCaps.keyColorsCard === true; }, 20000, "keyColorsCard on the keyboard row");
        } catch (e) {
            var c = pad.SelectedDeviceCaps;
            throw new Error("keyColorsCard reads " + JSON.stringify(c.keyColorsCard) + ", hasPeripheralLighting "
                + JSON.stringify(c.hasPeripheralLighting) + ", route " + JSON.stringify(c.peripheralLightingRoute));
        }
        var caps = pad.SelectedDeviceCaps;
        if (caps.hasPeripheralLighting !== true) throw new Error("hasPeripheralLighting reads " + JSON.stringify(caps.hasPeripheralLighting));
        var f = await B.fresh();
        var fcaps = f.get(pad.$id, "SelectedDeviceCaps");
        if (!fcaps || fcaps.keyColorsCard !== true || fcaps.hasPeripheralLighting !== true)
            throw new Error("a fresh connection reads keyColorsCard or hasPeripheralLighting otherwise");
        out.notes.push("keyColorsCard true, hasPeripheralLighting true, route " + JSON.stringify(caps.peripheralLightingRoute)
            + ", ledStripsCard " + (caps.ledStripsCard === true) + ", read again on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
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
