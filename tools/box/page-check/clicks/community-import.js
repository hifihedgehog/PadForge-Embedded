// Checks Get Profiles' Community tab past its cold state on a box
// (Views/CommunityConfigsPanel.xaml and its code at bb59658c8): a search
// for one well-known game, the game's configs, one config's pane and Save
// Profile, each through the page's own controls (pages/profiles-get.js).
// The box asks Steam as PadForge does, with no account, and only after
// Enable Community Configs. A run within 24 hours of the last one reads
// the box's own cache for all but the first connection (CacheTtls,
// SteamWorkshopCache.cs 14-30).
//
// args (window.__boxClick): keep: true leaves the imported profile and the
// switch, for a test that plays it. The clean-up deletes the profile and
// puts the switch back otherwise. The notes give counts, booleans and
// PadForge's words, and name the game, not a config or its author.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {}, out = B.result("Views/CommunityConfigsPanel.xaml");
    var GAME = "Portal 2", KEEP = args.keep === true;
    var LQ = String.fromCharCode(0x201C), RQ = String.fromCharCode(0x201D);
    var COLORS = { Clean: "#57C784", Partial: "#E3B341", Skipped: "#8B95A3" };
    var start = null, added = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? v : ""; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shown(n) { return !!n && n.getClientRects().length > 0 && !n.closest("[hidden]"); }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function dialog() { return settings().GetProfilesDialog; }
    function panel() { var d = dialog(); return d && d.CommunityPanelControl; }
    function frame() { return q(".pr-dialog.gp-dialog"); }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function note(s) { out.notes.push(s); }
    function picture(name) { if (typeof window.cdpShot === "function") window.cdpShot(JSON.stringify({ name: name })); return B.sleep(400); }
    // A profile's Delete, in its card's menu, and the confirm's
    // (get-profiles.js).
    async function remove(name) {
        var card = await B.waitFor(function () {
            return qa(".pr-card").filter(function (c) { var n = q(".pr-name", c); return n && n.textContent === name; })[0];
        }, 8000, "the imported profile's card");
        B.click(q(".pr-more", card), "the card's More");
        B.click(await B.waitFor(function () {
            return qa(".pr-menu-popup .pr-menu-item").filter(function (x) { return x.textContent === "Delete" && x.closest(".pr-menu").getAnimations().length === 0; })[0];
        }, 3000, "the menu's Delete"), "the menu's Delete");
        B.click(await B.waitFor(function () {
            return qa(".cf-dialog .pr-dlg-foot button").filter(function (x) { return x.textContent === "Delete"; })[0];
        }, 3000, "the confirm's Delete"), "the confirm's Delete");
        await B.waitFor(function () { return !list(settings().ProfileItems).some(function (p) { return p && p.Name === name; }); }, 8000, "the profile to go");
    }

    async function boxPanel() {
        var f = await B.fresh(), d = deref(f, f.get(settings().$id, "GetProfilesDialog"));
        return { f: f, d: d, p: d ? deref(f, d.CommunityPanelControl) : null };
    }

    try {
        if (!B || !M) throw new Error("no kit or no model");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return settings(); }, 15000, "the box's settings");
        var open = await B.waitFor(function () { var b = q(".pr-head .pr-get"); return shown(b) && b; }, 15000, "Get Profiles");
        start = { on: settings().EnableCommunityConfigLookup === true, ids: list(settings().ProfileItems).map(function (p) { return p.$id; }) };
        B.click(open, "Get Profiles");
        await B.waitFor(function () { return shown(frame()) && frame().getAnimations().length === 0; }, 10000, "Get Profiles to open");

        // The cold state, and Enable Community Configs.
        B.click(qa(".gp-tabs .segment", frame())[1], "Community");
        await B.waitFor(function () { return panel() && dialog().CommunityPanelVisible === true; }, 5000, "the Community tab");
        if (panel().ColdPanelVisible === true) {
            check(!shown(q(".gp-search-games")) && !shown(q(".gp-workshop")), "the cold panel does not stand alone");
            B.click(q(".gp-enable", frame()), "Enable Community Configs");
        }
        var search = await B.waitFor(function () { var i = q(".gp-search-games input"); return shown(i) && i; }, 5000, "the search box");
        check(shown(q(".gp-games")) && shown(q(".gp-across")) && !shown(q(".gp-cold")), "the games and the pane do not show past the cold state");
        check(document.activeElement === search, "the search box did not take the focus");
        check(text(panel().GamesCountTextText) === "" && list(panel().Games).length === 0, "the games are not empty before a search");
        check(text(q(".gp-across .gp-fill:not([hidden])").textContent) === "Pick a config to see what comes across.", "the pane does not read its idle line");
        await picture("community-1-empty");

        // The search, letter by letter, which runs once the typing settles.
        var asked = Date.now();
        for (var i = 0; i < GAME.length; i++) {
            search.value += GAME[i].toLowerCase();
            search.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: GAME[i].toLowerCase() }));
            await B.sleep(60);
        }
        await B.waitFor(function () { return list(panel().Games).length > 0 || panel().SearchErrorPanelVisible === true || panel().SearchHintTextVisible === true; }, 25000, "the games");
        check(panel().SearchErrorPanelVisible !== true, "the box says Steam is unreachable");
        note("games after " + (Date.now() - asked) + " ms: " + list(panel().Games).length + ", head " + JSON.stringify(q(".gp-games-head").textContent));
        await B.sleep(200);
        var rows = qa(".gp-game", frame()), at = list(panel().Games).map(function (g) { return g.Name; }).indexOf(GAME);
        check(rows.length === list(panel().Games).length, "the page shows " + rows.length + " games, not the box's " + list(panel().Games).length);
        check(at >= 0, GAME + " is not among the games");
        await B.waitFor(function () { return text(panel().GamesCountTextText) === rows.length + " found"; }, 5000, "the head's count to be the rows'");
        await B.waitFor(function () { return /config/.test(text(list(panel().Games)[at].SubLine)) && text(list(panel().Games)[at].Portrait); }, 40000, "the game's cover and its count of configs");
        await B.waitFor(function () { var art = q("img", rows[at]); return shown(art) && art.complete && art.naturalWidth > 0; }, 10000, "the cover on the page");
        note(GAME + " reads " + JSON.stringify(q(".gp-pick-line", rows[at]).textContent) + " with a cover of " + q("img", rows[at]).naturalWidth + " by " + q("img", rows[at]).naturalHeight);
        await picture("community-2-games");

        // The game's configs.
        B.click(rows[at], GAME);
        await B.waitFor(function () { return panel().ConfigsColumnVisible === true && (list(panel().Configs).length > 0 || panel().ConfigsErrorPanelVisible === true || panel().ConfigsEmptyPanelVisible === true); }, 40000, "the configs");
        check(panel().ConfigsErrorPanelVisible !== true, "the configs' fault: " + text(panel().ConfigsErrorBodyText));
        await B.waitFor(function () { return panel().ConfigsLoadingPanelVisible !== true; }, 40000, "the configs to be read");
        await B.sleep(200);
        var cfg = qa(".gp-config", frame());
        check(cfg.length === list(panel().Configs).length && cfg.length > 0, "the page shows " + cfg.length + " configs, not the box's " + list(panel().Configs).length);
        check(q(".gp-game-name").textContent === GAME, "the head does not name the game");
        note("configs: " + cfg.length + ", foot " + JSON.stringify(q(".gp-found").textContent) + ", head " + JSON.stringify(q(".gp-game-count").textContent)
            + ", order " + JSON.stringify(qa(".gp-sort .gp-chip").map(function (c) { return c.textContent.replace(/[^ -~]/g, "").trim(); })) + ", chips " + qa(".gp-tags .gp-chip").length);
        await picture("community-3-configs");

        // The first config with a file, picked by a press, and its pane.
        var pick = list(panel().Configs).findIndex(function (c) { return c.IsLegacy !== true; });
        check(pick >= 0, "every config is a legacy one");
        cfg[pick].dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
        await B.waitFor(function () { return panel().ConfigListSelectedIndex === pick; }, 5000, "the config to be picked");
        await B.waitFor(function () { return panel().ManifestResultPanelVisible === true || panel().ManifestErrorPanelVisible === true; }, 30000, "the pane's result");
        check(panel().ManifestErrorPanelVisible !== true, "the pane's fault: " + text(panel().ManifestErrorBodyText));
        await B.sleep(200);
        var stats = qa(".gp-stat-num", frame()).map(function (n) { return parseInt(n.textContent, 10); });
        var dots = { Clean: 0, Partial: 0, Skipped: 0 };
        list(panel().ManifestRows).forEach(function (r) { Object.keys(COLORS).forEach(function (k) { if (r.DotColor === COLORS[k]) dots[k]++; }); });
        // PadForge counts a row it makes clean after all as partial still
        // (ConfigTranslator.cs 8306-8314), so the counts and the rows agree
        // in their sum.
        check(stats[0] + stats[1] + stats[2] === dots.Clean + dots.Partial + dots.Skipped, "the counts " + stats + " are not the rows' " + JSON.stringify(dots));
        check(qa(".gp-binding", frame()).length === dots.Clean + dots.Partial + dots.Skipped, "the page does not show each binding");
        check(shown(q(".gp-across .segment-track")) && !q(".pr-dlg-foot .ember-primary:not([hidden])").disabled, "Becomes or Save Profile is not ready");
        note("the pane: " + stats.join(" clean, ").replace(/ clean, (\d+)$/, " partial, $1 skipped") + ", bindings " + qa(".gp-binding", frame()).length
            + ", heads " + qa(".gp-control", frame()).length + ", layers " + qa(".gp-layers .gp-chip", frame()).length);
        await picture("community-4-pane");

        // A layer's chip leaves its bindings out and takes them back
        // (PresetChip_Click), for a config with more than one.
        var layers = qa(".gp-layers .gp-chip", frame());
        if (layers.length > 1) {
            var whole = qa(".gp-binding", frame()).length, left = 0;
            B.click(layers[layers.length - 1], "a layer's chip");
            await B.waitFor(function () { left = qa(".gp-binding", frame()).length; return left > 0 && left < whole; }, 8000, "the layer's bindings to go");
            B.click(qa(".gp-layers .gp-chip", frame())[layers.length - 1], "the layer's chip again");
            await B.waitFor(function () { return qa(".gp-binding", frame()).length === whole; }, 8000, "the layer's bindings to come back");
            note("without its last layer the pane has " + left + " bindings of " + whole + ", rows " + JSON.stringify(dots));
        }

        // Becomes: PlayStation and back, for a config with a gamepad half.
        var seg = qa(".gp-across .segment", frame());
        if (!seg[1].disabled) {
            B.click(seg[1], "PlayStation");
            await B.waitFor(function () { return panel().Becomes_PlayStationIsChecked === true && panel().Becomes_XboxIsChecked !== true && seg[1].getAttribute("aria-checked") === "true"; }, 5000, "PlayStation to be picked");
            B.click(seg[0], "Xbox");
            await B.waitFor(function () { return panel().Becomes_XboxIsChecked === true && panel().Becomes_PlayStationIsChecked !== true; }, 5000, "Xbox to be picked again");
            note("Becomes moved to PlayStation and back");
        } else note("the config has only keys and mouse, so Becomes offers Keyboard + Mouse alone");

        // Save Profile, the message line, and the profile on a fresh
        // connection.
        var got = await boxPanel();
        check(got.p && got.p.StatCleanNumText === String(stats[0]), "a fresh connection reads other counts");
        B.click(q(".pr-dlg-foot .ember-primary:not([hidden])", frame()), "Save Profile");
        await B.waitFor(function () { return !frame(); }, 10000, "Get Profiles to close");
        var said = await B.waitFor(function () { var n = document.getElementById("message-line"); return n && /^Imported /.test(n.textContent) && n.textContent; }, 6000, "the message line");
        check(said.indexOf(LQ) > 0 && said.indexOf(RQ + ": " + stats[0] + " clean, " + stats[1] + " partial, " + stats[2] + " skipped") > 0, "the message line does not give the counts");
        var f = await B.fresh();
        added = list(deref(f, f.get(settings().$id, "ProfileItems"))).map(function (x) { return deref(f, x) || {}; }).filter(function (p) { return start.ids.indexOf(p.$id) < 0; });
        check(added.length === 1, "the import added " + added.length + " profiles, not 1");
        note("a fresh connection lists the imported profile, named as the message line says: " + (said.indexOf(LQ + added[0].Name + RQ) > 0));
        out.records.push({ unit: "CommunityConfigsPanel", what: "search, configs, pane, save" });
        await B.sleep(600);
        await picture("community-5-profiles");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
        await picture("community-fault");
    }
    // The clean-up.
    try {
        if (dialog()) M.invoke(dialog(), "Cancel");
        if (!KEEP && start) {
            if (added && added.length) {
                await remove(added[0].Name);
                check(!list(settings().ProfileItems).some(function (p) { return p.$id === added[0].$id; }), "the imported profile is still listed");
            }
            M.set(settings(), "EnableCommunityConfigLookup", start.on);
            await B.waitFor(function () { return (settings().EnableCommunityConfigLookup === true) === start.on; }, 5000, "the switch to go back");
        }
    } catch (e2) {
        out.ok = false;
        out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e2 && e2.message || e2);
    }
    if (!out.ok) out.records = [];
    return out;
})()
