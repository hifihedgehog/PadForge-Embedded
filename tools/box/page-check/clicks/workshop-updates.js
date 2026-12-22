// Checks Settings' two Community Configs buttons on a box
// (Views/SettingsPage.xaml 1843-1848 at bb59658c8): Check Imported Profiles
// for Updates and Clear Cached Configs (MainWindow.xaml.cs 7329-7448). The
// check asks Steam one question for every profile imported from the
// Workshop, and answers on the message line, or with Workshop Updates when
// one has a newer version. With Enable Community Configs off it asks
// nothing (7359-7363).
//
// args (window.__boxClick): expect: "current" (the default) for a box whose
// imported profiles are as new as Steam's, "none" for a box with no
// imported profile, or "newer" for one whose saved time_updated is older
// than Steam's. clear: true presses Clear Cached Configs at the end. The
// notes give PadForge's words and counts, and no profile's name.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {}, out = B.result("Views/SettingsPage.xaml");
    var EXPECT = args.expect || "current";
    // Strings.resx: Settings_CheckWorkshopUpdates 4945 and
    // Settings_ClearWorkshopCache 4944, Status_WorkshopCacheCleared 4946,
    // Status_WorkshopUpdatesOptInRequired and the check's own (5117-5122).
    var CHECK = "Check Imported Profiles for Updates", CLEAR = "Clear Cached Configs";
    var OFF = "Enable Community Configs to check for updates", NONE = "No profiles imported from the Steam Workshop yet";
    var CURRENT = /^Imported profiles are up to date \((\d+) checked\)$/, CLEARED = "Workshop cache cleared";
    var start = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shown(n) { return !!n && n.getClientRects().length > 0 && !n.closest("[hidden]"); }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function line() { var n = document.getElementById("message-line"); return n ? n.textContent : ""; }
    function button(text) { return qa(".st-community-buttons button").filter(function (b) { return b.textContent === text; })[0]; }
    function note(s) { out.notes.push(s); }
    async function press(text, want, ms) {
        var b = await B.waitFor(function () { var x = button(text); return shown(x) && x; }, 8000, text);
        var said = [], from = line();
        B.click(b, text);
        await B.waitFor(function () {
            var now = line();
            if (now && now !== said[said.length - 1] && (now !== from || said.length)) said.push(now);
            return want(said[said.length - 1] || "");
        }, ms, "the answer to " + text + ", the line read " + JSON.stringify(said));
        return said;
    }
    async function lookup(on) {
        M.set(settings(), "EnableCommunityConfigLookup", on);
        await B.waitFor(function () { return (settings().EnableCommunityConfigLookup === true) === on; }, 5000, "Enable Community Configs");
        await B.sleep(200);
    }

    try {
        if (!B || !M) throw new Error("no kit or no model");
        B.deadline(args.limitMs || 90000);
        await B.waitFor(function () { return settings(); }, 15000, "the box's settings");
        start = settings().EnableCommunityConfigLookup === true;
        var group = await B.waitFor(function () { return qa(".st-group-button").filter(function (x) { return /^Data/.test(x.textContent) && shown(x); })[0]; }, 15000, "Data & Privacy");
        B.click(group, "Data & Privacy");
        await B.waitFor(function () { return settings().SelectedSettingsGroup === "Data" && shown(button(CHECK)); }, 8000, "the Data group");

        // With the lookup off, the check names the switch and asks nothing.
        await lookup(false);
        await press(CHECK, function (s) { return s === OFF; }, 5000);
        note("with the lookup off: " + OFF);

        await lookup(true);
        var t = Date.now();
        if (EXPECT === "none") {
            await press(CHECK, function (s) { return s === NONE; }, 5000);
            note("with no imported profile: " + NONE);
        } else if (EXPECT === "current") {
            var said = await press(CHECK, function (s) { return CURRENT.test(s) || /could not|reach|working/i.test(s); }, 25000);
            var m = CURRENT.exec(said[said.length - 1]);
            if (!m) throw new Error("the check answered " + JSON.stringify(said));
            if (m[1] === "0") throw new Error("Steam answered for no profile");
            note("the check answered in " + (Date.now() - t) + " ms: " + said.join(" / "));
        } else {
            B.click(button(CHECK), CHECK);
            var d = await B.waitFor(function () { var x = q(".cf-dialog"); return shown(x) && x.getAnimations().length === 0 && x; }, 25000, "Workshop Updates");
            var words = d.textContent;
            if (words.indexOf("Workshop Updates") < 0 || words.indexOf("These imported profiles have newer versions on the Steam Workshop.") < 0)
                throw new Error("the dialog is another one");
            note("Workshop Updates came after " + (Date.now() - t) + " ms with " + (words.match(/\u00B7/g) || []).length + " profile");
            if (typeof window.cdpShot === "function") { window.cdpShot(JSON.stringify({ name: "workshop-updates" })); await B.sleep(400); }
            var go = qa(".pr-dlg-foot button", d).filter(function (x) { return x.textContent === "Browse Community Configs"; })[0];
            B.click(go, "Browse Community Configs");
            await B.waitFor(function () { var g = settings().GetProfilesDialog; return g && g.CommunityPanelVisible === true && shown(q(".pr-dialog.gp-dialog")); }, 8000, "Get Profiles on its Community tab");
            note("Browse Community Configs opened Get Profiles on its Community tab");
            await B.sleep(400);
            M.invoke(settings().GetProfilesDialog, "Cancel");
            await B.waitFor(function () { return !q(".pr-dialog.gp-dialog"); }, 5000, "Get Profiles to close");
        }
        out.records.push({ unit: "SettingsPage", what: "check imported profiles for updates, " + EXPECT });
        if (args.clear) {
            await press(CLEAR, function (s) { return s === CLEARED; }, 5000);
            note(CLEAR + ": " + CLEARED);
            out.records.push({ unit: "SettingsPage", what: "clear cached configs" });
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
        out.records = [];
        if (typeof window.cdpShot === "function") { window.cdpShot(JSON.stringify({ name: "workshop-updates-fault" })); await B.sleep(400); }
    }
    try { if (start !== null) await lookup(start); } catch (e2) { out.ok = false; out.error = (out.error || "") + " clean-up: " + String(e2 && e2.message || e2); }
    return out;
})()
