// Makes an Extended slot holding a wheel and reads what the slot will
// present, for a check of the box's presentation of an Extended controller
// on the board's loopback USB controller (dummy_hcd, which the box's bridge
// takes as the board's first controller, gadget-run 22). It makes the
// controller as the Home page's Add a Controller does (home.js 440,
// CreateController), takes the wheel by its row's name, "PadForge Test Wheel"
// by default or --set '{"name":N}', and with {"preset":P} picks the preset
// whose Id is P as the header's Preset picker does (pad.js 542, a write of
// ProfileId). It hands back the slot's type, the preset choices whose Id or
// Name holds "wheel", the picked ProfileId and the ExtendedConfig's values,
// numbers and catalog ids only, and leaves the controller in place, so
// restore the board's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");

    function list(v) { return Array.isArray(v) ? v : []; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        var wheelName = typeof args.name === "string" && args.name ? args.name : "PadForge Test Wheel";
        B.deadline(args.limitMs || 60000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length === 0) {
            var wheels = list(M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === wheelName;
            });
            if (wheels.length !== 1) throw new Error(wheels.length + " connected rows carry the wheel's name, not 1");
            M.invoke(M.root(), "CreateController", { Type: "Extended", Device: String(wheels[0].InstanceGuid) });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
            out.notes.push("made an Extended controller holding the wheel");
        } else if (S.navItems().length === 1) {
            out.notes.push("took the controller a run before this one left");
        } else {
            throw new Error("the box lists " + S.navItems().length + " controllers");
        }
        var pi = S.navItems()[0].PadIndex;
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.ExtendedConfig && Array.isArray(p.PresetChoices) && p;
        }, 15000, "the slot's Extended config and preset choices");
        out.notes.push("OutputType " + JSON.stringify(pad.OutputType) + ", ProfileId " + JSON.stringify(pad.ProfileId)
            + ", " + pad.PresetChoices.length + " preset choices");
        var wheelChoices = pad.PresetChoices.filter(function (c) {
            return c && /wheel/i.test(String(c.Id) + " " + String(c.Name));
        }).map(function (c) { return String(c.Id); });
        out.notes.push("choices naming a wheel: " + (wheelChoices.join(", ") || "none"));
        if (typeof args.preset === "string" && args.preset) {
            var want = args.preset;
            if (!pad.PresetChoices.some(function (c) { return c && c.Id === want; }))
                throw new Error("no preset choice has the Id " + want);
            M.set(pad, "ProfileId", want);
            await B.waitFor(function () { var p = S.padOf(pi); return p && p.ProfileId === want; }, 10000, "the picked preset");
            out.notes.push("picked " + want);
            await B.sleep(1500);
        }
        var p2 = S.padOf(pi), c = p2.ExtendedConfig;
        out.notes.push("ExtendedConfig: Customize " + c.Customize + ", ForceFeedbackEnabled " + c.ForceFeedbackEnabled
            + ", sticks " + c.ThumbstickCount + ", triggers " + c.TriggerCount + ", POVs " + c.PovCount
            + ", buttons " + c.ButtonCount + ", VID override " + c.VendorId + ", PID override " + c.ProductId);
        out.notes.push("ShowExtendedCard " + p2.ShowExtendedCard + ", HasHMaestroProfileBar " + p2.HasHMaestroProfileBar);
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    }
    out.notes = out.notes.map(plain);
    return out;
})()
