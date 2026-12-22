// The Extended card's Clone Device 1:1 on a slot with no device, after
// extended-present.js has made the slot holding the wheel. It takes the
// wheel off the slot as the pill's X does once its question is answered
// (pages/pad.js askToUnassign, UnassignDeviceRequested), then presses Clone,
// which shows PadForge's notice for no device (PadPage.xaml.cs 5854-5860): a
// confirm with no action whose one button reads Close
// (ConfirmDialog.xaml.cs 33-37 and 67-74). Close shuts it and nothing on the
// slot changes. It hands back booleans and leaves the slot without its
// device, so restore the board's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    var failed = 0;
    function check(name, ok, got) {
        out.notes.push((ok ? "ok " : "FAIL ") + name + (got === undefined ? "" : ": " + JSON.stringify(got)));
        if (!ok) failed++;
    }
    // Strings.resx 2250 and 4674 at bb59658c8.
    var NO_DEVICE = "Select a device on this slot to clone.", CLOSE = "Close";

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 80000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (S.navItems().length !== 1) throw new Error("the box lists " + S.navItems().length + " controllers, not 1");
        var pi = S.navItems()[0].PadIndex;
        await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.OutputType === "Extended" && p.ExtendedConfig && p.ExtendedConfigBar && p;
        }, 15000, "the Extended slot's config and card");
        function pad() { return S.padOf(pi); }
        function cfg() { return pad().ExtendedConfig; }
        function counts() { var c = cfg(); return [c.Customize === true, c.ThumbstickCount, c.TriggerCount, c.PovCount, c.ButtonCount]; }
        location.hash = "#/pad/" + (pi + 1);
        var card = await B.waitFor(function () {
            var c = document.querySelector(".pm-ext-card");
            return c && !c.hidden && c.getBoundingClientRect().height > 0 && c;
        }, 15000, "the Extended card");

        var sel = pad().SelectedMappedDevice;
        if (!sel || typeof sel !== "object" || typeof sel.InstanceGuid !== "string") throw new Error("the slot has no selected device to take off");
        M.invoke(pad(), "UnassignDeviceRequested", { Device: sel.InstanceGuid });
        await B.waitFor(function () { var s = pad().SelectedMappedDevice; return !s || typeof s !== "object"; }, 10000, "the slot without its device");
        await B.sleep(800);
        check("the card still shows with no device on the slot", !card.hidden && card.getBoundingClientRect().height > 0);
        var before = counts();

        card.querySelector("button.pm-ext-clone").click();
        var d = await B.waitFor(function () { var c = pad().ConfirmDialog; return c && typeof c === "object" && c; }, 10000, "the notice");
        var frame = await B.waitFor(function () { return document.querySelector(".pr-dialog.cf-dialog"); }, 5000, "the notice drawn");
        await B.sleep(300);
        var buttons = frame.querySelectorAll("button.pr-dlg-button");
        check("the notice says no device, with no action and one Close",
            d.ActionButtonVisible === false && d.CancelButtonContent === CLOSE && d.Subtitle === NO_DEVICE &&
            buttons.length === 1 && buttons[0].textContent === CLOSE && !frame.querySelector("button.ember-primary"),
            [d.ActionButtonVisible === false, d.CancelButtonContent === CLOSE, d.Subtitle === NO_DEVICE, buttons.length]);
        buttons[0].click();
        await B.waitFor(function () { return !pad().ConfirmDialog && !document.querySelector(".pr-dialog.cf-dialog"); }, 10000, "the notice closed");
        await B.sleep(500);
        check("Close shuts it and the slot is unchanged", JSON.stringify(counts()) === JSON.stringify(before), counts());
        out.notes.push("failed checks: " + failed);
        out.ok = failed === 0;
    } catch (e) { out.ok = false; out.error = plain(e && e.message || e); }
    out.notes = out.notes.map(plain);
    return out;
})()
