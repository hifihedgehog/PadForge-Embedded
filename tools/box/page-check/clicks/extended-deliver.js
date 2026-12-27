// Sets members of the Extended slot's ExtendedConfig and reads them back,
// for a check that each reaches what the box presents: run it on a board with
// the loopback USB controller loaded, after extended-present.js made the
// slot, and read the presented device on the board's own USB host. Step 5
// builds the slot's controller from these members while Customize is on
// (InputManager.Step5.VirtualDevices.cs 3488-3608 at 068605b91). --set
// '{"members":{"Customize":true,"ProductString":"...","VendorId":N,...}}'
// writes the members in the order given, as the card's controls write them
// (PadPage.xaml 4428-4526), and waits until each reads back. It hands back
// the values read after a pause for the controller's rebuild, numbers,
// booleans and the product string only, and leaves them set, so restore
// the board's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");

    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }

    var NAMES = ["Customize", "OemNameOverride", "ProductString", "VendorId", "ProductId",
                 "ThumbstickCount", "TriggerCount", "PovCount", "ButtonCount", "ForceFeedbackEnabled"];

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 60000);
        var members = args.members && typeof args.members === "object" ? args.members : null;
        if (!members) throw new Error("no members to set");
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems);
        }, 20000, "the graph's controllers");
        if (S.navItems().length !== 1) throw new Error("the box lists " + S.navItems().length + " controllers, not 1");
        var pi = S.navItems()[0].PadIndex;
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.OutputType === "Extended" && p.ExtendedConfig && p;
        }, 15000, "the Extended slot's config");
        Object.keys(members).forEach(function (k) {
            if (NAMES.indexOf(k) < 0) throw new Error("not a member the card sets: " + k);
        });
        for (var k in members) {
            var want = members[k];
            M.set(pad.ExtendedConfig, k, want);
            await B.waitFor(function () {
                var c = S.padOf(pi).ExtendedConfig;
                return c && c[k] === want;
            }, 10000, k + " read back");
            out.notes.push("set " + k + " to " + JSON.stringify(want));
        }
        await B.sleep(args.settleMs || 4000);
        var c = S.padOf(pi).ExtendedConfig;
        out.notes.push("read back: " + NAMES.map(function (n) { return n + " " + JSON.stringify(c[n]); }).join(", "));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    }
    out.notes = out.notes.map(plain);
    return out;
})()
