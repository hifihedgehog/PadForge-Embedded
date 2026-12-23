// Checks Get Profiles (Views/GetProfilesDialog.xaml at bb59658c8) on a
// box, with the three ways the Profiles page opens it, Get Profiles, the
// drop tile and See All (ProfilesPage.xaml 217-224, 255-286 and 538-548),
// and the Settings page's Community Configs card (SettingsPage.xaml
// 1775-1855). The box runs PadForge's dialog by its own lines and holds it
// as the settings' GetProfilesDialog until it closes (model/GetProfiles.cs,
// pages/profiles-get.js). Each value here is read back on a fresh
// connection.
//
// The run adds three starter profiles, by Save Profile, a double click and
// Enter, and two profiles from DS4Windows files, by Import... and by a
// drop on the drop zone, the files made here as profile-import.js makes
// them. A file that is no profile shows PadForge's refusal under the drop
// zone. Community's cold panel turns Community Configs on, which builds
// the panel's clients and reaches no server before a search
// (CommunityConfigsPanel.xaml.cs 199-246), and the Settings card turns it
// off again. Clear Cached Configs and Check Imported Profiles for Updates
// answer on the message line, and with no profile from the Workshop the
// check reaches no server either (MainWindow.xaml.cs 7329-7370). The
// clean-up closes what is open, deletes every profile the run added, puts
// back the two settings and the settings group, and reads them on a fresh
// connection. The notes give counts, booleans and PadForge's words, and
// name no profile but the run's own.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var DLG = "Views/GetProfilesDialog.xaml", PAGE = "Views/ProfilesPage.xaml", SET = "Views/SettingsPage.xaml";
    var out = B.result(DLG);
    var LQ = String.fromCharCode(0x201C), RQ = String.fromCharCode(0x201D), DOTS = String.fromCharCode(0x2026);

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Cancel: "Cancel",                                                   // 63
        Import: "Import" + DOTS,                                            // 4393
        ImportFailed: "The file is not a readable PadForge profile.",       // 4396
        CommunityConfigs: "Community Configs",                              // 4937
        WhatIsSent: "What Is Sent",                                         // 4940
        Enable: "Enable Community Configs",                                 // 4941 and 4956
        Legacy: "Show Legacy Workshop Configs",                             // 4942
        ClearCache: "Clear Cached Configs",                                 // 4944
        CheckUpdates: "Check Imported Profiles for Updates",                // 4945
        CacheCleared: "Workshop cache cleared",                             // 4946
        Title: "Get Profiles",                                              // 4948
        Intro: "Start from a ready-made profile, a community config or a file from another tool.", // 4949
        Starters: "Starters",                                               // 4950
        Community: "Community",                                             // 4951
        File: "Import a File",                                              // 4952
        SaveHint: "Saving adds an ordinary profile you can edit.",          // 4953
        ColdTitle: "The Forge Is Cold",                                     // 4954
        SaveProfile: "Save Profile",                                        // 5064
        SaveAndApply: "Save and Apply",                                     // 5065
        OptInRequired: "Enable Community Configs to check for updates",     // 5117
        NoImported: "No profiles imported from the Steam Workshop yet"      // 5118
    };
    // Status_StarterImported_Format (5395) and Status_WorkshopImported_Format
    // (5067), as ShowGetProfiles and ImportProfileFile fill them
    // (MainWindow.xaml.cs 7261-7262 and 7299-7302).
    function starterLine(name) { return "Added starter profile " + LQ + name + "." + RQ; }
    function importedLine(name, d) {
        return "Imported " + LQ + name + RQ + ": " + d.StatCleanNumText + " clean, " + d.StatPartialNumText + " partial, "
            + d.StatSkippedNumText + " skipped";
    }
    // The hosts the cold panel names (CommunityConfigsPanel.xaml 262-265).
    var HOSTS = ["store.steampowered.com", "api.steampowered.com", "steamcommunity.com", "cdn.steamusercontent.com", "cdn.cloudflare.steamstatic.com"];
    // The tabs in their order (GetProfilesDialog.xaml 68-76): the box's
    // members for each tab's radio and body, and the page's pane.
    var TABS = [
        { tag: "Starters", words: W.Starters, checked: "StartersTabIsChecked", body: "StartersBodyVisible", pane: ".gp-starters-body" },
        { tag: "Community", words: W.Community, checked: "CommunityTabIsChecked", body: "CommunityPanelVisible", pane: ".gp-community" },
        { tag: "File", words: W.File, checked: "FileTabIsChecked", body: "FileBodyVisible", pane: ".gp-file" }
    ];
    // The settings group buttons in their order, Drivers left out
    // (pages/settings.js).
    var GROUPS = ["General", "Input", "Hardware", "Data"];

    // The test files, made as PadForge's own test writes one
    // (Ds4WindowsImportTests.cs 30-44), as profile-import.js does.
    var NAME1 = "page-check get", NAME2 = "page-check get 2";
    var FILE1 = NAME1 + ".xml", FILE2 = NAME2 + ".xml", NOTES = "page-check notes.txt", BROKEN = "page-check broken.pfprofile";
    var XML = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<DS4Windows app_version=\"3.2.19\" config_version=\"5\">"
        + "<TouchpadOutputMode>Controls</TouchpadOutputMode><LSDeadZone>0</LSDeadZone><RSDeadZone>0</RSDeadZone>"
        + "<LSAntiDeadZone>0</LSAntiDeadZone><RSAntiDeadZone>0</RSAntiDeadZone>"
        + "<GyroMouseStickOutputStick>RightStick</GyroMouseStickOutputStick>"
        + "<GyroMouseStickOutputStickAxes>XY</GyroMouseStickOutputStickAxes>"
        + "<LightbarMode>Passthru</LightbarMode><LSMaxOutput>90</LSMaxOutput></DS4Windows>";

    var plainFetch = window.fetch, ownClick = HTMLInputElement.prototype.click;
    var posts = [], asked = null, heard = null, base = -1, startIds = null, start = null, added = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? v : ""; }
    function show(v) { return typeof v === "string" ? JSON.stringify(v) : String(v); }
    function words(n) { return n ? n.textContent : null; }
    function shown(n) { return !!n && n.getClientRects().length > 0 && !n.closest("[hidden]"); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function items() { var s = settings(); return list(s && s.ProfileItems); }
    function named(name) { return items().filter(function (p) { return p && p.Name === name; }); }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function each(f, v) { return list(deref(f, v)).map(function (x) { return deref(f, x) || {}; }); }
    function gpFrame() { return q(".pr-dialog.gp-dialog"); }
    function impFrame() { return q(".pr-dialog.pr-import"); }
    function getButton() { return q(".pr-head .pr-get"); }
    function seeAll() { return q(".pr-starters-head .pr-see-all"); }
    function dropTile() { return q(".pr-drop-tile"); }
    function rows() { return qa(".gp-starter", gpFrame()); }
    function tab(tag) { return TABS.filter(function (t) { return t.tag === tag; })[0]; }
    function tabButton(tag) { return qa(".gp-tabs .segment", gpFrame())[TABS.indexOf(tab(tag))]; }
    function statusLine() { return words(document.getElementById("message-line")); }
    function invoked(command) { return asked.got.filter(function (a) { return a.command === command; }); }
    function footOf(frame, name) {
        var all = frame ? qa(".pr-dlg-foot button", frame) : [];
        for (var i = 0; i < all.length; i++) if (words(all[i]) === name) return all[i];
        throw new Error("the dialog's foot has no " + name);
    }

    // What the box holds, on a fresh connection.
    async function boxState() {
        var f = await B.fresh(), s = settings();
        var d = deref(f, f.get(s.$id, "GetProfilesDialog")) || null;
        return {
            f: f,
            set: f.obj(s.$id),
            d: d,
            panel: d ? deref(f, d.CommunityPanelControl) || null : null,
            imp: deref(f, f.get(s.$id, "ImportConfigDialog")) || null,
            items: each(f, f.get(s.$id, "ProfileItems"))
        };
    }
    // The profiles a fresh connection lists that the start did not.
    function newItems(got) { return got.items.filter(function (p) { return startIds.indexOf(p.$id) < 0; }); }
    // The one profile a step added, which the run deletes at the end.
    function landedOne(got, what) {
        var fresh = newItems(got).filter(function (p) { return added.indexOf(text(p.Name)) < 0; });
        if (fresh.length !== 1) throw new Error(what + " added " + fresh.length + " profiles, not 1");
        if (got.items.length !== base + added.length + 1) throw new Error("a fresh connection lists " + got.items.length + " profiles after " + what);
        added.push(text(fresh[0].Name));
        return fresh[0];
    }

    // The posts the page makes to /transfer/, each with the name it sent,
    // whether it marked the file for an open dialog, and the box's answer.
    function watchPosts() {
        window.fetch = function (url, init) {
            var p = plainFetch.apply(window, arguments);
            if (url === "/transfer/" && init && init.method === "POST") {
                var head = init.headers || {};
                var rec = { name: head["X-PadForge-File"] || null, open: head["X-PadForge-Open"] === "1", status: 0 };
                posts.push(rec);
                p.then(function (r) { rec.status = r.status; }, function () { rec.status = -1; });
            }
            return p;
        };
    }

    // The browser's file picker, answered with these files when the page
    // opens it (packages.js, handFiles).
    function handFiles(files) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            var dt = new DataTransfer(), input = this;
            files.forEach(function (f) { dt.items.add(f); });
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }
    function fileOf(name) {
        if (name === NOTES) return new File(["notes"], name, { type: "text/plain" });
        if (name === BROKEN) return new File(["not a profile"], name, { type: "application/octet-stream" });
        return new File([XML], name, { type: "text/xml" });
    }

    // A drag as the browser raises one over a part, with its files.
    function raise(type, target, dt) {
        var r = target.getBoundingClientRect();
        var e = new DragEvent(type, {
            bubbles: true, cancelable: true, composed: true, dataTransfer: dt,
            clientX: r.left + r.width / 2, clientY: r.top + r.height / 2
        });
        target.dispatchEvent(e);
        return e;
    }

    // The real mouse at a part's middle (kit.js, mouse), and a double
    // click: a press and release, then a second with the click count 2,
    // which raises the browser's dblclick.
    function middle(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
    }
    async function pressAt(el, what) {
        var at = middle(el, what);
        await B.mouse("mouseMoved", at[0], at[1], 0);
        await B.mouse("mousePressed", at[0], at[1], 1);
        await B.mouse("mouseReleased", at[0], at[1], 0);
    }
    function raw(type, x, y, buttons, count) {
        var name = type === "mousePressed" ? "pointerdown" : "pointerup";
        var seen = new Promise(function (resolve) {
            var timer = setTimeout(function () { window.removeEventListener(name, on, true); resolve(false); }, 5000);
            function on(e) {
                if (!e.isTrusted) return;
                clearTimeout(timer);
                window.removeEventListener(name, on, true);
                resolve(true);
            }
            window.addEventListener(name, on, true);
        });
        window.cdpMouse(JSON.stringify({ type: type, x: x, y: y, button: "left", buttons: buttons, clickCount: count, modifiers: 0 }));
        return seen.then(function (ok) { if (!ok) throw new Error("the page had no " + name + " 5 seconds after the mouse's " + type); });
    }
    async function doubleAt(el, what) {
        var at = middle(el, what), seen = false;
        function on(e) { if (e.isTrusted) seen = true; }
        window.addEventListener("dblclick", on, true);
        try {
            await B.mouse("mouseMoved", at[0], at[1], 0);
            for (var n = 1; n <= 2; n++) {
                await raw("mousePressed", at[0], at[1], 1, n);
                await raw("mouseReleased", at[0], at[1], 0, n);
            }
            await B.waitFor(function () { return seen; }, 2000, "the browser's double click on " + what);
        } finally {
            window.removeEventListener("dblclick", on, true);
        }
    }

    // A window that has come and stands still.
    async function settled(frame, what) {
        await B.waitFor(function () {
            return shown(frame) && frame.getAnimations().length === 0 && frame.parentNode.getAnimations().length === 0;
        }, 5000, what + " to stand still");
    }
    async function opened(what) {
        var frame = await B.waitFor(function () { var x = gpFrame(); return x && shown(x) ? x : null; }, 10000, "Get Profiles to open " + what);
        await settled(frame, "Get Profiles " + what);
        return frame;
    }
    async function closes(what) {
        await B.waitFor(function () { return !gpFrame(); }, 10000, "Get Profiles to close after " + what);
        var got = await boxState();
        if (got.d) throw new Error("a fresh connection still sees Get Profiles open after " + what);
        if (got.imp) throw new Error("a fresh connection still sees Import Profile open after " + what);
        return got;
    }
    async function impOpened(file) {
        var frame = await B.waitFor(function () {
            var x = impFrame();
            return x && shown(x) && words(q(".pr-imp-file", x)) === file ? x : null;
        }, 20000, "Import Profile for " + file);
        await settled(frame, "Import Profile");
        return frame;
    }
    // The box's message line, heard on the page's connection, and the
    // page's line reading it.
    function hear() { heard = B.tap(M.root().Main.$id, ["StatusText"]); }
    async function said(want, what) {
        await B.waitFor(function () { return statusLine() === want; }, 6000, "the message line to read " + what);
        var got = heard.stop();
        heard = null;
        if (!got.some(function (c) { return c.value === want; })) throw new Error("the box's message line did not read " + what);
    }

    // The page's Get Profiles against the box's, read on a fresh
    // connection, on a tab: the title and the line under it, the tabs and
    // their bodies, the foot (UpdateFoot, GetProfilesDialog.xaml.cs
    // 127-134) and the window's size (SizeFor and ApplySize, 63-64 and
    // 147-168).
    function matches(got, tag, what) {
        var d = got.d, frame = gpFrame();
        if (!d) throw new Error("a fresh connection sees no Get Profiles " + what);
        if (qa(".pr-dialog.gp-dialog").length !== 1) throw new Error("the page does not show one Get Profiles " + what);
        var mine = settings().GetProfilesDialog;
        if (!mine || mine.$id !== d.$id) throw new Error("the page shows another dialog than the box's " + what);
        if (text(d.Title) !== W.Title || words(q(".pr-dlg-title", frame)) !== W.Title) throw new Error("the title is not Get Profiles " + what);
        if (words(q(".pr-dlg-subtitle", frame)) !== W.Intro) throw new Error("the line under the title is not PadForge's " + what);
        TABS.forEach(function (t) {
            var on = t.tag === tag, b = tabButton(t.tag);
            if (!b || words(b) !== t.words) throw new Error("the " + t.tag + " tab does not read " + t.words);
            if ((d[t.checked] === true) !== on || (d[t.body] === true) !== on)
                throw new Error("the box's " + t.tag + " tab reads checked " + d[t.checked] + " with its body shown " + d[t.body] + " " + what);
            if (b.getAttribute("aria-checked") !== String(on)) throw new Error("the page's " + t.tag + " tab is not as the box's " + what);
            if (shown(q(t.pane, frame)) !== on) throw new Error("the page's " + t.tag + " pane is not as the box's " + what);
        });
        if (d.SearchFieldVisible === true) throw new Error("the box shows the search field " + what);
        var cancel = footOf(frame, W.Cancel), save = footOf(frame, W.SaveProfile), apply = footOf(frame, W.SaveAndApply),
            imp = footOf(frame, W.Import);
        if (!shown(cancel)) throw new Error("Cancel does not show " + what);
        [[save, "SaveButtonVisible", "SaveButtonIsEnabled", tag !== "File"],
         [apply, "SaveApplyButtonVisible", "SaveApplyButtonIsEnabled", tag === "Community"],
         [imp, "ImportButtonVisible", null, tag === "File"]].forEach(function (p) {
            if ((d[p[1]] === true) !== p[3]) throw new Error("the box's " + p[1] + " reads " + d[p[1]] + " on " + tag + " " + what);
            if (shown(p[0]) !== p[3]) throw new Error(words(p[0]) + " is " + (shown(p[0]) ? "shown" : "hidden") + " on " + tag + " " + what);
            if (p[2] && p[3] && p[0].disabled !== (d[p[2]] !== true)) throw new Error(words(p[0]) + "'s state is not the box's " + what);
        });
        if (words(q(".gp-foot-note", frame)) !== W.SaveHint) throw new Error("the foot's note is not PadForge's " + what);
        var r = frame.getBoundingClientRect(), big = tag === "Community";
        var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        var w = Math.min(big ? 1100 : 680, vw * 0.95), h = Math.min(big ? 780 : 568, vh * 0.95);
        if (Math.abs(r.width - w) > 1 || Math.abs(r.height - h) > 1)
            throw new Error("the window is " + r.width.toFixed(1) + " by " + r.height.toFixed(1) + " on " + tag + ", not " + w.toFixed(1) + " by " + h.toFixed(1));
        return { rect: r, save: save, apply: apply, imp: imp, cancel: cancel };
    }

    // The page's starters against the box's StarterListItems, and the pick.
    function startersMatch(got, what) {
        var box = each(got.f, got.d.StarterListItems), rs = rows();
        if (!box.length) throw new Error("the box lists no starters " + what);
        if (rs.length !== box.length) throw new Error("the page shows " + rs.length + " starters and the box lists " + box.length + " " + what);
        box.forEach(function (info, i) {
            var r = rs[i];
            if (words(q(".gp-starter-name", r)) !== text(info.Name) || words(q(".gp-starter-tag", r)) !== text(info.OutputLabel)
                || words(q(".gp-starter-description", r)) !== text(info.Description))
                throw new Error("starter " + (i + 1) + " does not read as the box's " + what);
        });
        var at = got.d.StarterListSelectedIndex;
        rs.forEach(function (r, i) {
            if (r.classList.contains("picked") !== (i === at)) throw new Error("the page's picked starter is not the box's " + (at + 1) + " " + what);
        });
        return box.map(function (info) { return text(info.Name); });
    }
    async function picked(i, what) {
        await B.waitFor(function () {
            var d = settings().GetProfilesDialog, r = rows()[i];
            return d && d.StarterListSelectedIndex === i && r && r.classList.contains("picked") && document.activeElement === r;
        }, 5000, "starter " + (i + 1) + " to be picked with the focus after " + what);
        var got = await boxState();
        if (got.d.StarterListSelectedIndex !== i)
            throw new Error("a fresh connection reads starter " + (got.d.StarterListSelectedIndex + 1) + " picked after " + what + ", not " + (i + 1));
        startersMatch(got, "after " + what);
        return got;
    }
    async function tabShows(tag) {
        var t = tab(tag);
        await B.waitFor(function () {
            var d = settings().GetProfilesDialog;
            return d && d[t.checked] === true && d[t.body] === true && shown(q(t.pane, gpFrame()));
        }, 5000, "the " + tag + " tab to show");
        await settled(gpFrame(), "Get Profiles on " + tag);
        var got = await boxState();
        return { got: got, m: matches(got, tag, "on the " + tag + " tab") };
    }

    // The settings page's parts (settings-flydigi.js).
    function card(title) { return q('.st-card[data-card="' + title + '"]'); }
    function panelOf(key) { return qa(".st-groups > section.st-group")[GROUPS.indexOf(key)]; }
    function groupButton(key) { return qa(".st-group-list .st-group-button")[GROUPS.indexOf(key)]; }
    function switchOf(label) { var i = q('.st-card input[type="checkbox"][aria-label="' + label + '"]'); return i && i.closest("label"); }
    function itemOf(label) { var s = switchOf(label); return s && s.closest(".st-item"); }
    function resetOf(label) { return q('button[data-setting-label="' + label + '"]'); }
    function cardButton(name) {
        var c = card(W.CommunityConfigs);
        return c ? qa(".st-community-buttons .ui-button", c).filter(function (b) { return words(b) === name; })[0] : null;
    }
    async function boxReads(prop, want, what) {
        await B.waitFor(function () { return settings()[prop] === want; }, 8000, prop + " " + show(want) + " on the page's model " + what);
        var f = await B.fresh(), got = f.get(settings().$id, prop);
        if (got !== want) throw new Error("a fresh connection reads " + prop + " " + show(got) + ", not " + show(want) + ", " + what);
    }

    // A profile's delete, through its card's menu and the confirm
    // (profile-import.js).
    function cardOf(name) {
        var cards = qa(".pr-card");
        for (var i = 0; i < cards.length; i++) if (words(q(".pr-name", cards[i])) === name) return cards[i];
        return null;
    }
    async function remove(name) {
        var c = await B.waitFor(function () { return cardOf(name); }, 8000, "a test profile's card");
        var more = q(".pr-more", c);
        B.reachable(more, "the card's More");
        more.focus();
        B.click(more, "the card's More");
        var entry = await B.waitFor(function () {
            var all = qa(".pr-menu-popup .pr-menu-item");
            for (var i = 0; i < all.length; i++) {
                if (words(all[i]) !== "Delete") continue;
                var menu = all[i].closest(".pr-menu");
                return menu && menu.getAnimations().length === 0 ? all[i] : null;
            }
            return null;
        }, 3000, "the menu's Delete");
        B.click(entry, "the menu's Delete");
        var yes = await B.waitFor(function () {
            var all = qa(".cf-dialog .pr-dlg-foot button");
            for (var i = 0; i < all.length; i++) if (words(all[i]) === "Delete") return all[i];
            return null;
        }, 3000, "the confirm's Delete");
        B.click(yes, "the confirm's Delete");
        await B.waitFor(function () { return named(name).length === 0; }, 8000, "a test profile's removal");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        if (typeof window.cdpMouse !== "function") throw new Error("cdp.py's mouse binding is not on the page");
        B.deadline(args.limitMs || 400000);
        if (location.hash !== "#/profiles") location.hash = "#/profiles";
        await B.waitFor(function () {
            var s = settings();
            return s && Array.isArray(s.ProfileItems) && getButton() && dropTile() && seeAll();
        }, 20000, "the Profiles page with Get Profiles, the drop tile and See All");
        var s0 = settings();
        if (s0.GetProfilesDialog || s0.ImportConfigDialog || s0.ProfileDialog || s0.CopyFromDialog) throw new Error("the box has a dialog open before the run");
        if (named(NAME1).length || named(NAME2).length) throw new Error("a test profile is left from an earlier run");
        if (typeof s0.EnableCommunityConfigLookup !== "boolean" || typeof s0.ShowLegacyWorkshopConfigs !== "boolean")
            throw new Error("the box sends the two Community Configs settings as no bools");
        if (s0.EnableCommunityConfigLookup) throw new Error("Community Configs is on at the start, and the run starts with it off");
        if (s0.ShowLegacyWorkshopConfigs) throw new Error("Show Legacy Workshop Configs is on at the start, and the run starts with it off");
        if (s0.SettingsSearchText) throw new Error("the box holds search words, so a settings row may be filtered out");
        var page = M.root().ProfilesPage;
        if (!page || page.$id === undefined) throw new Error("the box sends no ProfilesPage");
        var got = await boxState();
        start = { lookup: s0.EnableCommunityConfigLookup, legacy: s0.ShowLegacyWorkshopConfigs, group: s0.SelectedSettingsGroup };
        base = got.items.length;
        startIds = got.items.map(function (p) { return p.$id; });
        var active0 = got.set.ActiveProfileInfo;
        out.notes.push("the box lists " + base + " profiles before the run");
        watchPosts();
        asked = B.asks(["GetProfilesCommand", "DropTile_Click", "Tab_Checked", "StarterList_MouseDoubleClick", "StarterList_KeyDown",
            "Save_Click", "SaveApply_Click", "Cancel", "Import_Click", "FileDropZone_Click", "FileDropZone_Drop",
            "EnableCommunityConfigs_Click", "ClearWorkshopCacheCommand", "CheckWorkshopUpdatesCommand"]);

        // -- Get Profiles, on Starters --
        B.step("Get Profiles");
        B.click(getButton(), "Get Profiles");
        await opened("from Get Profiles");
        var sent = invoked("GetProfilesCommand");
        if (sent.length !== 1 || sent[0].id !== s0.$id || sent[0].arg !== "Starters") throw new Error("Get Profiles did not send GetProfilesCommand with Starters once");
        got = await boxState();
        var m = matches(got, "Starters", "from Get Profiles");
        if (got.d.StarterListSelectedIndex !== 0) throw new Error("the box picks starter " + (got.d.StarterListSelectedIndex + 1) + " first, not the first");
        var names = startersMatch(got, "from Get Profiles"), n = names.length;
        if (n < 3) throw new Error("the box lists " + n + " starters, fewer than the run's picks need");
        if (document.activeElement !== rows()[0]) throw new Error("the first starter does not have the focus as the window opens");
        if (!shown(q(".pr-dlg-close", gpFrame()))) throw new Error("the window has no X");
        if (m.save.disabled) throw new Error("Save Profile is off with a starter picked");
        var size = Math.round(m.rect.width) + " by " + Math.round(m.rect.height);
        out.records.push({ line: 217, file: PAGE, check: "Get Profiles sends GetProfilesCommand with Starters, and the box opens Get Profiles on its Starters tab "
            + "with the first of its " + n + " starters picked, read on a fresh connection, which the page shows " + size + " with each starter's name, "
            + "tag and description as the box lists them and the first with the focus" });

        // -- The starters' picks --
        B.step("the starters' picks");
        await pressAt(rows()[1], "the second starter");
        await picked(1, "a press on the second starter");
        if (!(await B.press(rows()[1], "ArrowDown", "the second starter"))) throw new Error("the list did not take ArrowDown");
        await picked(2, "ArrowDown");
        if (!(await B.press(rows()[2], "End", "the third starter"))) throw new Error("the list did not take End");
        await picked(n - 1, "End");
        if (!(await B.press(rows()[n - 1], "Home", "the last starter"))) throw new Error("the list did not take Home");
        got = await picked(0, "Home");

        // -- Cancel --
        B.step("Cancel");
        var first = got.d.$id;
        B.click(footOf(gpFrame(), W.Cancel), "Cancel");
        got = await closes("Cancel");
        if (invoked("Cancel").filter(function (a) { return a.id === first; }).length !== 1) throw new Error("Cancel did not send Cancel on Get Profiles once");
        if (got.items.length !== base) throw new Error("Cancel changed the profiles");

        // -- See All, then Save Profile --
        B.step("See All and Save Profile");
        B.click(seeAll(), "See All");
        await opened("from See All");
        sent = invoked("GetProfilesCommand");
        if (sent.length !== 2 || sent[1].id !== s0.$id || sent[1].arg !== "Starters") throw new Error("See All did not send GetProfilesCommand with Starters");
        got = await boxState();
        matches(got, "Starters", "from See All");
        if (got.d.StarterListSelectedIndex !== 0) throw new Error("See All opens with starter " + (got.d.StarterListSelectedIndex + 1) + " picked");
        startersMatch(got, "from See All");
        out.records.push({ line: 538, file: PAGE, check: "See All sends GetProfilesCommand with Starters, and the box opens Get Profiles on its Starters tab with the first starter "
            + "picked, read on a fresh connection" });
        hear();
        B.click(footOf(gpFrame(), W.SaveProfile), "Save Profile");
        got = await closes("Save Profile");
        if (invoked("Save_Click").length !== 1) throw new Error("Save Profile did not send Save_Click once");
        var one = landedOne(got, "Save Profile");
        await said(starterLine(text(one.Name)), "the first starter's save");
        if (active0 !== undefined && got.set.ActiveProfileInfo !== active0) throw new Error("Save Profile changed the profile in force");
        var asNamed = [text(one.Name).indexOf(names[0]) === 0];

        // -- A double click, then Enter --
        B.step("a double click");
        B.click(getButton(), "Get Profiles");
        await opened("for the double click");
        got = await boxState();
        matches(got, "Starters", "for the double click");
        hear();
        await doubleAt(rows()[1], "the second starter");
        got = await closes("the double click");
        var dbl = invoked("StarterList_MouseDoubleClick");
        if (dbl.length !== 1 || !dbl[0].arg || dbl[0].arg.index !== 1) throw new Error("the double click did not send StarterList_MouseDoubleClick with the second's place once");
        var two = landedOne(got, "the double click");
        await said(starterLine(text(two.Name)), "the double click's save");
        asNamed.push(text(two.Name).indexOf(names[1]) === 0);

        B.step("Enter");
        B.click(getButton(), "Get Profiles");
        await opened("for Enter");
        if (!(await B.press(rows()[0], "End", "the first starter"))) throw new Error("the list did not take End");
        await picked(n - 1, "End");
        hear();
        if (!(await B.press(rows()[n - 1], "Enter", "the last starter"))) throw new Error("the list did not take Enter");
        got = await closes("Enter");
        var keys = invoked("StarterList_KeyDown");
        if (keys.length !== 1 || !keys[0].arg || keys[0].arg.key !== "Enter") throw new Error("Enter did not send StarterList_KeyDown with Enter once");
        var three = landedOne(got, "Enter");
        await said(starterLine(text(three.Name)), "Enter's save");
        asNamed.push(text(three.Name).indexOf(names[n - 1]) === 0);
        out.notes.push("each starter's profile is named for the starter saved: " + JSON.stringify(asNamed));
        out.records.push({ line: 107, file: DLG, check: "a press on a starter picks it, and ArrowDown, End and Home move the pick, each the box's StarterListSelectedIndex "
            + "read on a fresh connection and shown on the page with the focus on the picked row. A double click on the second sends "
            + "StarterList_MouseDoubleClick with its place and Enter on the last sends StarterList_KeyDown, and the box adds each as a profile and closes "
            + "Get Profiles, read on a fresh connection, with PadForge's line for it on the message line" });
        out.records.push({ line: 48, file: DLG, check: "Save Profile sends Save_Click, and the box adds the picked starter as a profile of its own, closes Get Profiles and "
            + "leaves the profile in force, read on a fresh connection, and reads PadForge's line for it on the message line" });

        // -- The drop tile, on Import a File, and the tabs --
        B.step("the drop tile");
        B.click(dropTile(), "the drop tile");
        await opened("from the drop tile");
        var tiles = invoked("DropTile_Click");
        if (tiles.length !== 1 || tiles[0].id !== page.$id) throw new Error("the drop tile did not send DropTile_Click on the Profiles page once");
        got = await boxState();
        matches(got, "File", "from the drop tile");
        if (got.d.FileProblemTextVisible === true || shown(q(".gp-problem", gpFrame()))) throw new Error("a line shows under the drop zone as the window opens");
        if (document.activeElement !== q(".gp-drop", gpFrame())) throw new Error("the drop zone does not have the focus as Import a File opens");
        out.records.push({ line: 263, file: PAGE, check: "a click on the drop tile sends DropTile_Click on the Profiles page, and the box opens Get Profiles on Import a File "
            + "with Import... in the foot and Save Profile hidden, read on a fresh connection, and the drop zone has the focus" });

        B.step("the tabs");
        B.click(tabButton("Starters"), "the Starters tab");
        await tabShows("Starters");
        B.click(tabButton("Community"), "the Community tab");
        var cm = await tabShows("Community");
        var rc = cm.m.rect, vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        if (Math.abs(rc.left - (vw - rc.width) / 2) > 1 || Math.abs(rc.top - (vh - rc.height) / 2) > 1)
            throw new Error("the window does not stand in the middle after Community's size");
        var big = Math.round(rc.width) + " by " + Math.round(rc.height);
        var panel = cm.got.panel;
        if (!panel || panel.ColdPanelVisible !== true || panel.GamesColumnVisible === true || panel.ConfigsColumnVisible === true || panel.ManifestPaneVisible === true)
            throw new Error("a fresh connection does not read the cold panel alone on Community: " + (panel ? ["ColdPanelVisible", "GamesColumnVisible",
                "ConfigsColumnVisible", "ManifestPaneVisible"].map(function (k) { return k + " " + panel[k]; }).join(", ") : "no panel"));
        var cold = q(".gp-cold", gpFrame());
        if (!shown(cold) || words(q(".gp-cold-title", cold)) !== W.ColdTitle) throw new Error("the page does not show the cold panel with PadForge's title");
        if (JSON.stringify(qa(".gp-cold-hosts > div", cold).map(words)) !== JSON.stringify(HOSTS)) throw new Error("the cold panel does not list PadForge's hosts");
        var enable = q(".gp-enable", cold);
        if (words(enable) !== W.Enable) throw new Error("the cold panel's button does not read " + W.Enable);
        if (document.activeElement !== enable) throw new Error("Enable Community Configs does not have the focus on the cold panel");
        if (!cm.m.save.disabled || !cm.m.apply.disabled) throw new Error("Save Profile or Save and Apply is on with the cold panel");
        B.click(tabButton("File"), "the Import a File tab");
        await tabShows("File");
        var checkedTabs = invoked("Tab_Checked").map(function (a) { return a.arg && a.arg.tab; });
        if (JSON.stringify(checkedTabs) !== JSON.stringify(["Starters", "Community", "File"])) throw new Error("the tabs sent " + JSON.stringify(checkedTabs));
        B.click(tabButton("File"), "the checked tab");
        await B.sleep(400);
        if (invoked("Tab_Checked").length !== 3) throw new Error("a click on the checked tab sent Tab_Checked");
        out.records.push({ line: 68, file: DLG, check: "the three tabs send Tab_Checked with their Tag, and the box checks the tab, shows its body and the foot it takes, each "
            + "read on a fresh connection, with the window " + size + " on Starters and Import a File and " + big + " on Community, in the middle again after "
            + "the change. A click on the checked tab sends nothing" });
        // The panel (132) holds the cold panel and its button
        // (CommunityConfigsPanel.xaml 239-269). Its record is pushed
        // with Enable Community Configs' below.
        var coldCheck = "Community with Community Configs off shows the panel's cold panel alone (CommunityConfigsPanel.xaml 239), the box's "
            + "ColdPanelVisible read on a fresh connection, with PadForge's title, the five hosts and Enable Community Configs, which has the focus, "
            + "and Save Profile and Save and Apply shown and off";

        // -- A file that is no profile, by the drop zone's click --
        B.step("a refused file");
        handFiles([fileOf(BROKEN)]);
        var p0 = posts.length;
        B.click(q(".gp-drop", gpFrame()), "the drop zone");
        await B.waitFor(function () { var d = settings().GetProfilesDialog; return d && d.FileProblemTextVisible === true; }, 10000, "the box's line on the refused file");
        if (posts.length !== p0 + 1 || !posts[p0].open || posts[p0].name !== encodeURIComponent(BROKEN) || posts[p0].status !== 200)
            throw new Error("the refused file was not posted once, marked for an open dialog");
        var zc = invoked("FileDropZone_Click");
        if (zc.length !== 1 || !zc[0].arg || typeof zc[0].arg.token !== "string") throw new Error("the drop zone did not send FileDropZone_Click with a token once");
        got = await boxState();
        if (!got.d || got.d.FileProblemTextVisible !== true || text(got.d.FileProblemTextText) !== W.ImportFailed)
            throw new Error("a fresh connection does not read PadForge's refusal under the drop zone");
        var problem = q(".gp-problem", gpFrame());
        if (!shown(problem) || words(problem) !== W.ImportFailed) throw new Error("the page does not show the box's refusal under the drop zone");
        var gold = document.createElement("span");
        gold.style.color = "var(--WaitBrush)";
        document.body.appendChild(gold);
        var goldColor = getComputedStyle(gold).color;
        gold.remove();
        if (getComputedStyle(problem).color !== goldColor) throw new Error("the refusal is not in the wait gold");
        if (got.items.length !== base + added.length) throw new Error("the refused file changed the profiles");
        matches(got, "File", "after the refused file");

        // -- Import..., Import Profile's Cancel, then its Import --
        B.step("Import... and Cancel");
        handFiles([fileOf(FILE1)]);
        B.click(footOf(gpFrame(), W.Import), "Import...");
        await impOpened(FILE1);
        var ic = invoked("Import_Click");
        if (ic.length !== 1 || !ic[0].arg || typeof ic[0].arg.token !== "string") throw new Error("Import... did not send Import_Click with a token once");
        if (!posts[posts.length - 1].open) throw new Error("Import... posted its file unmarked");
        got = await boxState();
        if (!got.imp || !got.d) throw new Error("a fresh connection does not see Import Profile over Get Profiles");
        if (!gpFrame()) throw new Error("Get Profiles left the page under Import Profile");
        if (qa(".pr-dialog-layer").pop() !== impFrame().parentNode) throw new Error("Import Profile is not the top window");
        B.click(footOf(impFrame(), W.Cancel), "Import Profile's Cancel");
        await B.waitFor(function () { return !impFrame(); }, 8000, "Import Profile to close");
        await B.waitFor(function () { var d = settings().GetProfilesDialog; return d && d.FileProblemTextVisible === false; }, 5000, "the refusal to go");
        got = await boxState();
        if (got.imp) throw new Error("a fresh connection still sees Import Profile after its Cancel");
        if (!got.d) throw new Error("Get Profiles closed with Import Profile's Cancel");
        if (got.d.FileProblemTextVisible === true || shown(q(".gp-problem", gpFrame()))) throw new Error("the refusal stayed after a file that was read");
        if (got.items.length !== base + added.length) throw new Error("Import Profile's Cancel changed the profiles");
        matches(got, "File", "after Import Profile's Cancel");

        B.step("Import... and Import");
        handFiles([fileOf(FILE1)]);
        B.click(footOf(gpFrame(), W.Import), "Import...");
        await impOpened(FILE1);
        got = await boxState();
        if (!got.imp) throw new Error("a fresh connection does not see Import Profile for the second Import...");
        var line1 = importedLine(NAME1, got.imp);
        hear();
        B.click(footOf(impFrame(), "Import"), "Import Profile's Import");
        got = await closes("Import Profile's Import");
        var four = landedOne(got, "Import Profile's Import");
        if (text(four.Name) !== NAME1) throw new Error("the import's profile is not named after its file");
        await said(line1, "the import");
        out.records.push({ line: 52, file: DLG, check: "Import... opens this computer's file picker, the file goes to the box marked for an open dialog, and Import_Click "
            + "with its token has the box read it. A DS4Windows file opens Import Profile over Get Profiles: its Cancel leaves Get Profiles open with no line "
            + "under the drop zone and no profile added, and its Import adds the profile under the file's name and closes both, each read on a fresh "
            + "connection, with the import's counts on the message line" });

        // -- A drop on the drop zone: two files and a note --
        B.step("a drop");
        B.click(dropTile(), "the drop tile");
        await opened("for the drop");
        got = await boxState();
        matches(got, "File", "for the drop");
        var zone = B.reachable(q(".gp-drop", gpFrame()), "the drop zone");
        var plain = new DataTransfer();
        plain.setData("text/plain", "words");
        if (raise("dragover", zone, plain).defaultPrevented) throw new Error("the drop zone took a drag of words");
        var dt = new DataTransfer();
        [FILE1, NOTES, FILE2].forEach(function (name) { dt.items.add(fileOf(name)); });
        if (!raise("dragenter", zone, dt).defaultPrevented || !raise("dragover", zone, dt).defaultPrevented) throw new Error("the drop zone did not take a drag of files");
        var p1 = posts.length;
        if (!raise("drop", zone, dt).defaultPrevented) throw new Error("the drop zone left the drop to the browser");
        await impOpened(FILE1);
        await B.waitFor(function () { return posts.length === p1 + 2 && posts[p1 + 1].status === 200; }, 10000, "the drop's posts");
        if (posts[p1].open || posts[p1 + 1].open || posts[p1].name !== encodeURIComponent(FILE1) || posts[p1 + 1].name !== encodeURIComponent(FILE2))
            throw new Error("the drop's posts are not its two files in order, unmarked");
        var drops = invoked("FileDropZone_Drop");
        if (drops.length !== 1 || !drops[0].arg || !Array.isArray(drops[0].arg.tokens) || drops[0].arg.tokens.length !== 2)
            throw new Error("the drop did not send FileDropZone_Drop with two tokens once");
        B.click(footOf(impFrame(), W.Cancel), "the first file's Cancel");
        await impOpened(FILE2);
        got = await boxState();
        if (!got.d || !got.imp) throw new Error("a fresh connection does not see the second file's Import Profile over Get Profiles");
        if (got.items.length !== base + added.length) throw new Error("the first file's Cancel changed the profiles");
        var line2 = importedLine(NAME2, got.imp);
        hear();
        B.click(footOf(impFrame(), "Import"), "the second file's Import");
        got = await closes("the second file's Import");
        var five = landedOne(got, "the drop");
        if (text(five.Name) !== NAME2) throw new Error("the drop's profile is not named after the second file");
        await said(line2, "the drop's import");
        out.records.push({ line: 141, file: DLG, check: "a click on the drop zone opens this computer's file picker and FileDropZone_Click with the file's token has the box "
            + "read it. A drop takes a drag of files and leaves one of words: of two DS4Windows files and a note it posts the two in order and sends "
            + "FileDropZone_Drop with both tokens, the first file's Import Profile opens and its Cancel brings the second's, whose Import adds its profile "
            + "and closes Get Profiles, each read on a fresh connection" });
        out.records.push({ line: 171, file: DLG, check: "a file that is no profile keeps Get Profiles open with PadForge's refusal under the drop zone in the wait gold, "
            + "the box's FileProblemText read on a fresh connection, and the next file that is read takes it away" });

        // -- Escape and the X --
        B.step("Escape and the X");
        B.click(getButton(), "Get Profiles");
        await opened("for Escape");
        got = await boxState();
        var escId = got.d.$id;
        if (!(await B.press(rows()[0], "Escape", "the first starter"))) throw new Error("the window did not take Escape");
        got = await closes("Escape");
        if (!invoked("Cancel").some(function (a) { return a.id === escId; })) throw new Error("Escape did not send Cancel on Get Profiles");
        B.click(getButton(), "Get Profiles");
        await opened("for the X");
        got = await boxState();
        var xId = got.d.$id;
        B.click(q(".pr-dlg-close", gpFrame()), "the X");
        got = await closes("the X");
        if (!invoked("Cancel").some(function (a) { return a.id === xId; })) throw new Error("the X did not send Cancel on Get Profiles");
        if (got.items.length !== base + added.length) throw new Error("Escape or the X changed the profiles");
        out.records.push({ line: 40, file: DLG, check: "Cancel, Escape and the X each send Cancel, and the box closes Get Profiles with no profile added, read on a fresh "
            + "connection" });

        // -- Enable Community Configs on the cold panel --
        B.step("Enable Community Configs");
        B.click(getButton(), "Get Profiles");
        await opened("for Community");
        B.click(tabButton("Community"), "the Community tab");
        cm = await tabShows("Community");
        var panelId = cm.got.panel.$id;
        B.click(q(".gp-enable", gpFrame()), "Enable Community Configs");
        await B.waitFor(function () { return settings().EnableCommunityConfigLookup === true; }, 8000, "the box to turn Community Configs on");
        await B.waitFor(function () { return !shown(q(".gp-cold", gpFrame())); }, 5000, "the cold panel to go");
        got = await boxState();
        var en = invoked("EnableCommunityConfigs_Click");
        if (en.length !== 1 || en[0].id !== panelId) throw new Error("Enable Community Configs did not send EnableCommunityConfigs_Click on the panel once");
        if (got.set.EnableCommunityConfigLookup !== true) throw new Error("a fresh connection reads Community Configs off after Enable");
        if (!got.panel || got.panel.ColdPanelVisible === true || got.panel.GamesColumnVisible !== true || got.panel.ManifestPaneVisible !== true)
            throw new Error("a fresh connection does not read the panel on its games after Enable");
        if (got.d.SearchFieldVisible !== true) throw new Error("a fresh connection does not read the search field shown after Enable");
        if (got.d.SaveButtonVisible !== true || got.d.SaveButtonIsEnabled === true || got.d.SaveApplyButtonVisible !== true || got.d.SaveApplyButtonIsEnabled === true)
            throw new Error("the box's foot after Enable is not Save Profile and Save and Apply, both off");
        out.records.push({ line: 132, file: DLG, check: coldCheck + ". Enable Community Configs (266) sends EnableCommunityConfigs_Click on the panel, "
            + "and the box turns EnableCommunityConfigLookup on and puts the panel on its games with the search field shown and Save Profile and Save "
            + "and Apply off, read on a fresh connection. The page hides the cold panel" });
        B.click(footOf(gpFrame(), W.Cancel), "Cancel");
        got = await closes("Cancel on Community");

        // -- Settings: the Community Configs card --
        B.step("the Community Configs card");
        location.hash = "#/settings";
        await B.waitFor(function () { return card(W.CommunityConfigs) && panelOf("Data"); }, 10000, "the Community Configs card");
        if (panelOf("Data").hidden) {
            B.click(groupButton("Data"), "Data & Privacy's button");
            await boxReads("SelectedSettingsGroup", "Data", "after Data & Privacy's button");
        }
        var cc = card(W.CommunityConfigs);
        if (qa(".st-card", panelOf("Data"))[0] !== cc) throw new Error("Community Configs is not the Data group's first card");
        var enSw = switchOf(W.Enable), lgSw = switchOf(W.Legacy);
        if (!enSw || !cc.contains(enSw) || !lgSw || !cc.contains(lgSw)) throw new Error("the card lacks its two switches");
        if (q("input", enSw).checked !== true) throw new Error("the card's switch does not show Community Configs on");
        if (!shown(itemOf(W.Legacy))) throw new Error("Show Legacy Workshop Configs does not show with Community Configs on");
        B.click(lgSw, "Show Legacy Workshop Configs' switch");
        await boxReads("ShowLegacyWorkshopConfigs", true, "after its switch");
        if (q("input", lgSw).checked !== true) throw new Error("the legacy switch does not show on");
        B.click(resetOf(W.Legacy), "Show Legacy Workshop Configs' reset");
        await boxReads("ShowLegacyWorkshopConfigs", false, "after its reset");
        if (q("input", lgSw).checked !== false) throw new Error("the legacy switch does not show off after its reset");

        var fold = q(".st-quiet-toggle", cc), account = q(".st-what-is-sent", cc);
        if (words(fold) !== W.WhatIsSent || fold.getAttribute("aria-expanded") !== "false" || shown(account)) throw new Error("What Is Sent does not start closed");
        B.click(fold, "What Is Sent");
        if (fold.getAttribute("aria-expanded") !== "true" || !shown(account) || words(account) !== cc.getAttribute("data-terms"))
            throw new Error("What Is Sent does not open the card's account under it");
        B.click(fold, "What Is Sent");
        if (fold.getAttribute("aria-expanded") !== "false" || shown(account)) throw new Error("What Is Sent does not close again");

        hear();
        B.click(cardButton(W.ClearCache), "Clear Cached Configs");
        await said(W.CacheCleared, "Clear Cached Configs");
        hear();
        B.click(cardButton(W.CheckUpdates), "Check Imported Profiles for Updates");
        await said(W.NoImported, "the check with Community Configs on");
        B.click(enSw, "Enable Community Configs' switch");
        await boxReads("EnableCommunityConfigLookup", false, "after its switch");
        if (q("input", enSw).checked !== false) throw new Error("the card's switch does not show Community Configs off");
        await B.waitFor(function () { return !shown(itemOf(W.Legacy)); }, 3000, "Show Legacy Workshop Configs to go with Community Configs off");
        hear();
        B.click(cardButton(W.CheckUpdates), "Check Imported Profiles for Updates");
        await said(W.OptInRequired, "the check with Community Configs off");
        var cmds = asked.got.filter(function (a) { return /Workshop/.test(a.command); }).map(function (a) { return a.command; });
        if (JSON.stringify(cmds) !== JSON.stringify(["ClearWorkshopCacheCommand", "CheckWorkshopUpdatesCommand", "CheckWorkshopUpdatesCommand"]))
            throw new Error("the card's buttons sent " + JSON.stringify(cmds));
        out.records.push({ line: 1787, file: SET, check: "Enable Community Configs' switch shows EnableCommunityConfigLookup on after the cold panel's Enable Community "
            + "Configs and turns it off, read on a fresh connection" });
        out.records.push({ line: 1797, file: SET, check: "Show Legacy Workshop Configs shows only while Community Configs is on, its switch sets "
            + "ShowLegacyWorkshopConfigs true and its reset puts it back to false, read on a fresh connection" });
        out.records.push({ line: 1816, file: SET, check: "What Is Sent opens and closes the account under it, Clear Cached Configs sends ClearWorkshopCacheCommand "
            + "and the box reads PadForge's line for it on the message line, and Check Imported Profiles for Updates sends CheckWorkshopUpdatesCommand, "
            + "which reads PadForge's line for no Workshop profile with Community Configs on and its opt-in line with it off" });
        out.records.push({ line: 1, file: DLG, check: "Get Profiles opens " + size + ", Wide with the X, titled Get Profiles with PadForge's line under it, its three tabs, "
            + "the foot's note and Cancel, read against the box's dialog on a fresh connection each time it opened" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        // A file still on its way reaches the box before the clean-up.
        try {
            await B.waitFor(function () { return posts.every(function (r) { return r.status !== 0; }); }, 10000, "the posts");
            await B.sleep(400);
        } catch (e) { }
        window.fetch = plainFetch;
        HTMLInputElement.prototype.click = ownClick;
        if (asked) asked.stop();
        if (heard) heard.stop();
        try {
            if (location.hash !== "#/profiles") {
                location.hash = "#/profiles";
                await B.waitFor(function () { return getButton(); }, 10000, "the Profiles page at clean-up");
            }
            for (var k = 0; k < 6 && (impFrame() || gpFrame()); k++) {
                var top = impFrame() || gpFrame();
                B.click(footOf(top, W.Cancel), "Cancel at clean-up");
                await B.waitFor(function () { return (impFrame() || gpFrame()) !== top; }, 8000, "a dialog to close at clean-up");
                await B.sleep(500);
            }
            if (startIds) {
                var now = await boxState();
                var extra = newItems(now).map(function (p) { return text(p.Name); });
                for (var i = 0; i < extra.length; i++) await remove(extra[i]);
                var after = await boxState();
                if (after.items.length !== base || newItems(after).length) throw new Error("a fresh connection lists " + after.items.length + " profiles, not " + base);
                out.notes.push("clean-up: deleted " + extra.length + " profiles the run added, and a fresh connection lists " + after.items.length);
            }
            if (start) {
                var put = [];
                [["EnableCommunityConfigLookup", start.lookup], ["ShowLegacyWorkshopConfigs", start.legacy]].forEach(function (p) {
                    if (settings()[p[0]] !== p[1]) { put.push(p[0]); M.set(settings(), p[0], p[1]); }
                });
                if (typeof start.group === "string" && start.group && settings().SelectedSettingsGroup !== start.group) {
                    put.push("SelectedSettingsGroup");
                    M.set(settings(), "SelectedSettingsGroup", start.group);
                }
                await B.sleep(1500);
                var f3 = await B.fresh(), id3 = settings().$id, left = [];
                if (f3.get(id3, "EnableCommunityConfigLookup") !== start.lookup) left.push("EnableCommunityConfigLookup");
                if (f3.get(id3, "ShowLegacyWorkshopConfigs") !== start.legacy) left.push("ShowLegacyWorkshopConfigs");
                if (typeof start.group === "string" && start.group && f3.get(id3, "SelectedSettingsGroup") !== start.group) left.push("SelectedSettingsGroup");
                out.notes.push("clean-up: put back " + (put.length ? put.join(", ") : "nothing") + ". A fresh connection reads "
                    + (left.length ? "these still changed: " + left.join(", ") : "the start's settings"));
                if (left.length) throw new Error("the clean-up left " + left.join(", ") + " changed");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
