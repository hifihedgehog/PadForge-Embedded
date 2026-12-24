// Checks Open in Steam Workshop, the one button Get Profiles' Community tab
// offers for a config of Steam's old format (CommunityConfigsPanel.xaml.cs
// 1025-1032, pages/profiles-get.js): a press opens the config's page in a new
// tab of this browser. The box needs a cache that holds such a config:
//   workshop-cache.py CACHE old
// Nothing leaves the box, and no tab opens: the page's window.open is noted
// and not run. The two settings the run turns on go back at its end.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {}, out = B.result("Views/CommunityConfigsPanel.xaml");
    var GAME = "page-check pads", was = null, opened = [], realOpen = window.open;
    window.open = function (url) { opened.push(String(url)); return null; };

    function list(v) { return Array.isArray(v) ? v : []; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function shown(n) { return !!n && n.getClientRects().length > 0 && !n.closest("[hidden]"); }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function dialog() { return settings().GetProfilesDialog; }
    function panel() { var d = dialog(); return d && d.CommunityPanelControl; }
    async function put(name, value) {
        if (settings()[name] === value) return;
        M.set(settings(), name, value);
        await B.waitFor(function () { return settings()[name] === value; }, 5000, name);
    }

    try {
        B.deadline(args.limitMs || 90000);
        await B.waitFor(settings, 15000, "the box's settings");
        was = { EnableCommunityConfigLookup: settings().EnableCommunityConfigLookup, ShowLegacyWorkshopConfigs: settings().ShowLegacyWorkshopConfigs };
        await put("EnableCommunityConfigLookup", true);
        await put("ShowLegacyWorkshopConfigs", true);
        location.hash = "#/profiles";
        B.click(await B.waitFor(function () { var b = q(".pr-head .pr-get"); return shown(b) && b; }, 15000, "Get Profiles"), "Get Profiles");
        var frame = await B.waitFor(function () { var f = q(".pr-dialog.gp-dialog"); return shown(f) && f.getAnimations().length === 0 && f; }, 10000, "Get Profiles to open");
        B.click(frame.querySelectorAll(".gp-tabs .segment")[1], "Community");
        var search = await B.waitFor(function () { var i = q(".gp-search-games input"); return shown(i) && i; }, 5000, "the search box");
        search.value = GAME;
        search.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: GAME }));
        B.click(await B.waitFor(function () { return list(panel().Games).length === 1 && q(".gp-game", frame); }, 15000, "the made-up game"), "the game");
        var row = await B.waitFor(function () { return list(panel().Configs).some(function (c) { return c.IsLegacy === true; }) && q(".gp-config", frame); }, 15000, "a config of the old format");
        row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
        await B.waitFor(function () { return panel().ManifestLegacyPanelVisible === true; }, 15000, "the pane for the old format");
        var button = Array.prototype.filter.call(frame.querySelectorAll(".gp-across button.gp-retry, .gp-retry"), shown)[0];
        B.click(button, "Open in Steam Workshop");
        await B.waitFor(function () { return opened.length > 0; }, 5000, "the config's page to open");
        if (opened.length !== 1 || !/^https:\/\/steamcommunity\.com\/sharedfiles\/filedetails\/\?id=\d+$/.test(opened[0])) throw new Error("opened " + opened.join());
        out.records.push({ line: 1025, check: "Open in Steam Workshop opens the config's own page in a new tab of the browser that pressed it" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        window.open = realOpen;
        try {
            var close = q(".pr-dialog.gp-dialog .pr-dlg-foot button");
            if (close) close.click();
            if (was) for (var k in was) await put(k, was[k]);
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
