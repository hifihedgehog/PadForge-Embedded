// Checks the filters over a game's configs on Get Profiles' Community tab
// (Views/CommunityConfigsPanel.xaml.cs 621-762 and 934-964 at bb59658c8):
// the direction turns the loaded rows around, a controller's chip and a
// search narrow the list to what Steam counts for them, and All and Escape
// bring the whole list back. It searches one well-known game and imports
// nothing. The box asks Steam once for the chip and once for the words, and
// reads its own cache for what it asked within the last 24 hours. The notes
// give counts and PadForge's words, and name no config and no author.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {}, out = B.result("Views/CommunityConfigsPanel.xaml");
    var GAME = "Portal 2", WORDS = args.words || "mouse", was = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function q(sel) { return document.querySelector(".pr-dialog.gp-dialog " + sel); }
    function qa(sel) { return Array.prototype.slice.call(document.querySelectorAll(".pr-dialog.gp-dialog " + sel)); }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function dialog() { return settings().GetProfilesDialog; }
    function panel() { var d = dialog(); return d && d.CommunityPanelControl; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function ids() { return list(panel().Configs).map(function (c) { return c.$id; }); }
    function found() { return q(".gp-found").textContent; }
    function total() { var m = / of ([\d,]+)/.exec(found()); return m ? parseInt(m[1].replace(/,/g, ""), 10) : -1; }
    function type(box, words) {
        for (var i = 0; i < words.length; i++) {
            box.value += words[i];
            box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: words[i] }));
        }
    }
    // The list of a new question: the old rows go, then the new ones stand.
    async function settled(what, old) {
        await B.waitFor(function () { return total() !== old && panel().ConfigsLoadingPanelVisible !== true && list(panel().Configs).length > 0; }, 40000, what);
        await B.sleep(300);
        check(panel().ConfigsErrorPanelVisible !== true, what + ": the box says Steam is unreachable");
        check(qa(".gp-config").length === list(panel().Configs).length, what + ": the page shows " + qa(".gp-config").length + " rows, not the box's " + list(panel().Configs).length);
    }

    try {
        if (!B || !M) throw new Error("no kit or no model");
        B.deadline(args.limitMs || 110000);
        await B.waitFor(function () { return settings(); }, 15000, "the box's settings");
        was = settings().EnableCommunityConfigLookup === true;
        B.click(await B.waitFor(function () { return document.querySelector(".pr-head .pr-get"); }, 15000, "Get Profiles"), "Get Profiles");
        await B.waitFor(function () { return qa(".gp-tabs .segment").length > 1; }, 10000, "the dialog");
        B.click(qa(".gp-tabs .segment")[1], "Community");
        await B.waitFor(function () { return panel(); }, 5000, "the Community tab");
        await B.waitFor(function () { return dialog().CommunityPanelVisible === true && document.querySelector(".pr-dialog.gp-dialog").getAnimations().length === 0; }, 5000, "the tab to stand");
        if (panel().ColdPanelVisible === true) B.click(await B.waitFor(function () { var b = q(".gp-enable"); return b && b.getClientRects().length && b; }, 5000, "Enable Community Configs"), "Enable Community Configs");
        type(await B.waitFor(function () { var i = q(".gp-search-games input"); return i && i.getClientRects().length && i; }, 5000, "the search box"), GAME.toLowerCase());
        var at = -1;
        await B.waitFor(function () { at = list(panel().Games).map(function (g) { return g.Name; }).indexOf(GAME); return at >= 0 && qa(".gp-game")[at]; }, 25000, GAME);
        B.click(qa(".gp-game")[at], GAME);
        await settled("the configs", -1);
        var all = total(), first = ids();
        check(all > first.length, "the foot counts " + all + " configs for " + first.length + " rows");

        // The direction, on the rows that are loaded.
        var dir = qa(".gp-sort .gp-chip")[1], down = dir.textContent;
        B.click(dir, "the direction");
        await B.waitFor(function () { return dir.textContent !== down && ids().join() === first.slice().reverse().join(); }, 5000, "the rows to turn around");
        B.click(dir, "the direction again");
        await B.waitFor(function () { return dir.textContent === down && ids().join() === first.join(); }, 5000, "the rows to turn back");
        out.notes.push("the direction turned " + first.length + " rows around and back");

        // A controller's chip, and All.
        var chips = qa(".gp-tags .gp-chip"), n = Math.min(chips.length - 1, args.chip || 2), label = chips[n].textContent;
        check(chips.length > 2 && chips[0].getAttribute("aria-pressed") === "true", "All is not on at first");
        B.click(chips[n], label);
        await settled("the chip " + label, all);
        check(qa(".gp-tags .gp-chip")[n].getAttribute("aria-pressed") === "true" && qa(".gp-tags .gp-chip")[0].getAttribute("aria-pressed") === "false", "the chip does not say it is on");
        var some = total();
        check(some < all, "the chip did not narrow the list");
        out.notes.push(label + ": " + JSON.stringify(found()) + ", of " + all);
        B.click(qa(".gp-tags .gp-chip")[0], "All");
        await settled("All", some);
        check(total() === all, "All counts " + total() + " configs, not " + all);

        // The search of these configs, and Escape in its box.
        var box = q(".gp-search-configs input") || q("input.gp-search-configs");
        box.focus();
        type(box, WORDS);
        box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
        await settled("the search", all);
        some = total();
        check(some < all, "the search did not narrow the list");
        out.notes.push(JSON.stringify(WORDS) + ": " + JSON.stringify(found()) + ", of " + all);
        box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        await settled("Escape", some);
        check(total() === all && box.value === "" && dialog(), "Escape did not bring the whole list back with the dialog open");
        out.records.push({ unit: "CommunityConfigsPanel", what: "direction, chips and search over a game's configs" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    }
    try {
        if (dialog()) M.invoke(dialog(), "Cancel");
        if (was !== null) {
            M.set(settings(), "EnableCommunityConfigLookup", was);
            await B.waitFor(function () { return (settings().EnableCommunityConfigLookup === true) === was; }, 5000, "the switch to go back");
        }
    } catch (e2) {
        out.ok = false;
        out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e2 && e2.message || e2);
    }
    return out;
})()
