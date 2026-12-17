// Makes one controller holding a test device and sets its output type, for a
// survey of what the box presents for each PadForge output type on the board's
// loopback USB controller (dummy_hcd, which the box's bridge takes as the
// board's first controller, gadget-run 22). With no controller listed it
// makes one as the Home page's Add a Controller does (home.js 440,
// CreateController), with the device whose row carries the name, "PadForge Test
// Wheel" by default or --set '{"name":N}'. With one listed it changes that
// slot's type as the type picker does (ChangeSlotType). {"type":T} names the
// type: Xbox, PlayStation, Nintendo, Extended, KeyboardMouse, Midi or Vr.
// For a Keyboard + Mouse slot, {"keyboard":K} and {"mouse":M} pick the
// HIDMaestro profiles its halves type and point through, as the slot's
// device pickers do (KbmSlotConfig.KeyboardDevice and MouseDevice), and an
// empty string picks Windows input. It hands back the slot's type and
// profile ids and leaves the controller in place, so restore the board's
// settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");

    function list(v) { return Array.isArray(v) ? v : []; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        var name = typeof args.name === "string" && args.name ? args.name : "PadForge Test Wheel";
        var type = typeof args.type === "string" && args.type ? args.type : "Xbox";
        B.deadline(args.limitMs || 60000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length === 0) {
            var rows = list(M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === name;
            });
            if (rows.length !== 1) throw new Error(rows.length + " connected rows carry the device's name, not 1");
            M.invoke(M.root(), "CreateController", { Type: type, Device: String(rows[0].InstanceGuid) });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
            out.notes.push("made a " + type + " controller holding the device");
        } else if (S.navItems().length !== 1) {
            throw new Error("the box lists " + S.navItems().length + " controllers");
        }
        var pi = S.navItems()[0].PadIndex;
        var first = await B.waitFor(function () { return S.padOf(pi); }, 15000, "the slot's pad");
        if (first.OutputType !== type) {
            out.notes.push("changing the slot from " + first.OutputType + " to " + type);
            M.invoke(M.root(), "ChangeSlotType", { PadIndex: pi, Type: type });
        }
        await B.waitFor(function () { var p = S.padOf(pi); return p && p.OutputType === type; }, 15000, "the slot's new type");
        await B.sleep(1500);
        var pad = S.padOf(pi);
        if (type === "KeyboardMouse" && (typeof args.keyboard === "string" || typeof args.mouse === "string")) {
            var cfg = await B.waitFor(function () { var p = S.padOf(pi); return p && p.KbmConfig; }, 10000, "the slot's Keyboard + Mouse config");
            if (typeof args.keyboard === "string") M.set(cfg, "KeyboardDevice", args.keyboard);
            if (typeof args.mouse === "string") M.set(cfg, "MouseDevice", args.mouse);
            await B.waitFor(function () {
                var c = S.padOf(pi).KbmConfig;
                return c && (typeof args.keyboard !== "string" || c.KeyboardDevice === args.keyboard)
                    && (typeof args.mouse !== "string" || c.MouseDevice === args.mouse);
            }, 10000, "the picked devices");
            await B.sleep(3000);
            pad = S.padOf(pi);
        }
        out.notes.push("OutputType " + JSON.stringify(pad.OutputType) + ", ProfileId " + JSON.stringify(pad.ProfileId)
            + (pad.KbmConfig ? ", KeyboardDevice " + JSON.stringify(pad.KbmConfig.KeyboardDevice)
               + ", MouseDevice " + JSON.stringify(pad.KbmConfig.MouseDevice) : ""));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    }
    out.notes = out.notes.map(plain);
    return out;
})()
