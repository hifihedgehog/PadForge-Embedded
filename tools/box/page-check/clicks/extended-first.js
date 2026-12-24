// The Extended card's first change after the box starts with an Extended
// slot in its settings. Run it on a board after extended-present.js has made
// the slot and the box has restarted, so the slot comes from the settings.
// Its first action sets Customize off on the slot's config, as a profile
// switch writes it. PadForge's own listener (PadPage.xaml.cs 4611-4641 at bb59658c8)
// syncs the card's switch off first, and the box's listener then tells the
// page what changed against its record of what the page last heard
// (ExtendedCard.cs), so the switch's change reaches the page only if that
// record was taken with the pad's page in place. The Customize
// row's reset cannot show that: it writes the config under the sync guard
// (PadPage.SettingResets.cs 15-42), so the box's listener runs while the
// switch is still on and renews the record before 43 syncs the switch. The
// script checks that the switch follows the config: off, with the rows
// hidden, as SyncExtendedFields sets it (PadPage.xaml.cs 4713) and the
// rows' panel binds it (4458-4459). It then sets Customize on again, so the
// next run starts the same way. It hands back booleans only and leaves the
// slot in place, so restore the board's settings after it.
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
        function bar() { return pad().ExtendedConfigBar; }
        location.hash = "#/pad/" + (pi + 1);
        var card = await B.waitFor(function () {
            var c = document.querySelector(".pm-ext-card");
            return c && !c.hidden && c.getBoundingClientRect().height > 0 && c;
        }, 15000, "the Extended card");
        var switches = card.querySelectorAll(".switch-check-box input");
        var rows = card.querySelector(".stack-panel");
        function rowsShown() { return !!rows && !rows.hidden && rows.getBoundingClientRect().height > 0; }

        check("the slot came from the settings with Customize on, and the card shows it",
            cfg().Customize === true && bar().ExtendedCustomizeChkIsChecked === true && switches[0].checked === true && rowsShown(),
            [cfg().Customize === true, bar().ExtendedCustomizeChkIsChecked === true, switches[0].checked === true, rowsShown()]);

        // The first action since the start: Customize off on the config.
        M.set(cfg(), "Customize", false);
        await B.waitFor(function () { return cfg().Customize === false; }, 10000, "the config's Customize off");
        var heard = false;
        try {
            await B.waitFor(function () { return bar().ExtendedCustomizeChkIsChecked === false; }, 5000, "the card's switch off");
            heard = true;
        } catch (e) { heard = false; }
        await B.sleep(500);
        check("the card's switch follows the config off, and the rows hide",
            heard && switches[0].checked === false && !rowsShown(),
            [heard, switches[0].checked === false, !rowsShown()]);

        // Customize on again, through the config, for the next run.
        M.set(cfg(), "Customize", true);
        await B.waitFor(function () { return cfg().Customize === true; }, 10000, "the config's Customize on");
        var back = false;
        try {
            await B.waitFor(function () { return bar().ExtendedCustomizeChkIsChecked === true; }, 5000, "the card's switch on");
            back = true;
        } catch (e) { back = false; }
        check("Customize set on the config shows on the card", back && switches[0].checked === true, [back, switches[0].checked === true]);
        out.notes.push("failed checks: " + failed);
        out.ok = failed === 0;
    } catch (e) { out.ok = false; out.error = plain(e && e.message || e); }
    out.notes = out.notes.map(plain);
    return out;
})()
