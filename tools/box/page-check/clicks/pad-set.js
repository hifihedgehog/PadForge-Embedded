// Writes members of the one controller's pad, as a page's control does
// (padforge.model's set), and waits until the page's model reads them back.
// For a box-side measurement under a known setting, not a test of a
// control. --set '{"set":{"Member":value,...}}'. Run it where the box
// lists one controller, and restore the board's settings after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    try {
        var want = args.set || {};
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph");
        if (S.navItems().length !== 1) throw new Error("the box lists " + S.navItems().length + " controllers, not 1");
        var pad = await B.waitFor(function () { return S.padOf(S.navItems()[0].PadIndex); }, 10000, "the pad");
        Object.keys(want).forEach(function (k) { M.set(pad, k, want[k]); });
        await B.waitFor(function () {
            var p = M.byId(pad.$id);
            return Object.keys(want).every(function (k) { return p[k] === want[k]; });
        }, 8000, "the members to read back");
        out.notes.push("set " + Object.keys(want).map(function (k) { return k + " " + want[k]; }).join(", "));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    }
    return out;
})()
