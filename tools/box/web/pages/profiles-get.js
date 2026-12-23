// The Get Profiles dialog: PadForge's GetProfilesDialog
// (Views/GetProfilesDialog.xaml and GetProfilesDialog.xaml.cs, bb59658c8),
// which Get Profiles, See All and the drop tile on the Profiles page open
// (ProfilesPage.xaml 217-224, 255-286 and 538-548, pages/profiles.js)
// through the settings' GetProfilesCommand and MainWindow's
// ShowGetProfiles (MainWindow.xaml.cs 7237-7270). The box runs the
// dialog's own lines and holds it as the settings' GetProfilesDialog until
// it closes (model/GetProfiles.cs). The page draws it from the members the
// box sends and sends each press as a call.
//
// BoxDialogWindow (pages/profiles.js) draws the window: Wide, with the X,
// and a body that does not scroll (ScrollsBody, Dialogs.xaml 661-663), so
// the starters' list scrolls itself. The window takes the tab's size
// (SizeFor, GetProfilesDialog.xaml.cs 63-64), held inside 95% of the
// browser's window, and a change of tab that changes the size centers the
// window again (ApplySize, 147-168).
//
// Left out: the window's resize by its edges (ResizeMode, 9), as the
// page's other dialogs keep their size.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI, Icons = global.BoxIcons;
    var h = S.h;
    var NS = "http://www.w3.org/2000/svg";

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the dialog's markup names and the box does not send. The
    // title and the starters come from the box.
    var W = BoxWords({
        Common_Cancel: "Cancel", // 63
        ControllerType_Xbox: "Xbox", // 130
        ControllerType_PlayStation: "PlayStation", // 131
        ControllerType_KeyboardMouse: "Keyboard + Mouse", // 134
        Profiles_DropTile: "Drop a profile file here", // 3579
        Profiles_DropTileFormats: "PadForge, reWASD, DS4Windows or DSX", // 3580
        Profile_GameLook: "Wear the Game\u2019s Look", // 3615
        Profile_GameLook_Tip: "While this profile is active, PadForge shows the game\u2019s picture and colors. Your theme returns when another profile is active.", // 3616
        Profiles_Import: "Import\u2026", // 4393
        GetProfiles_Intro: "Start from a ready-made profile, a community config or a file from another tool.", // 4949
        GetProfiles_Starters: "Starters", // 4950
        GetProfiles_Community: "Community", // 4951
        GetProfiles_File: "Import a File", // 4952
        GetProfiles_SaveHint: "Saving adds an ordinary profile you can edit.", // 4953
        Workshop_ColdTitle: "The Forge Is Cold", // 4954
        Workshop_ColdBody: "Browsing community configs connects PadForge directly to Steam, only when you search, never on startup.", // 4955
        Workshop_EnableButton: "Enable Community Configs", // 4956
        Workshop_SearchPlaceholder: "Search Games", // 4957
        Workshop_Games: "Games", // 4958
        Workshop_SearchingSteam: "Searching Steam\u2026", // 4960
        Workshop_ReadingConfigs: "Reading Configs from Steam\u2026", // 4961
        Workshop_ReadingConfig: "Reading Config from Steam\u2026", // 4962
        Workshop_SortedBy: "Sorted By", // 4963
        Workshop_SearchConfigs: "Search These Configs", // 4964
        Workshop_BackToSearch: "Search Games", // 4980
        Workshop_EmptyTitle: "No Configs for This Game Yet", // 4991
        Workshop_ErrorTitle: "Steam Is Unreachable", // 4993
        Workshop_ErrorBody: "Couldn\u2019t reach Steam. Check your connection. Profiles you\u2019ve already imported keep working: they live on this PC.", // 4994
        Workshop_Retry: "Retry", // 4995
        Workshop_LegacyBody: "Steam lists no file to download for this config, and no copy of it is in your Steam folder. Subscribe to it in Steam, and PadForge reads it from there.", // 4996
        Workshop_LegacyOpenButton: "Open in Steam Workshop", // 4997
        Workshop_LegacyTag: "Legacy", // 4998
        Workshop_ManifestIdle: "Pick a config to see what comes across.", // 5056
        Workshop_WhatComesAcross: "What Comes Across", // 5057
        Workshop_Becomes: "Becomes", // 5058
        Workshop_Becomes_Tip: "Picks the virtual controller that gets the config\u2019s buttons and sticks. Its keys and mouse always go to a Keyboard + Mouse controller.", // 5059
        Workshop_Layers: "Layers", // 5060
        Workshop_StatClean: "Clean", // 5061
        Workshop_StatPartial: "Partial", // 5062
        Workshop_StatSkipped: "Skipped", // 5063
        Workshop_SaveProfile: "Save Profile", // 5064
        Workshop_SaveAndApply: "Save and Apply" // 5065
    });

    // The hosts the cold panel names, one to a line, a literal of the
    // panel's markup (CommunityConfigsPanel.xaml 262-265).
    var HOSTS = ["store.steampowered.com", "api.steampowered.com", "steamcommunity.com", "cdn.steamusercontent.com", "cdn.cloudflare.steamstatic.com"];

    // The Open dialog's kinds (ChooseFile, GetProfilesDialog.xaml.cs
    // 278-284): the four a profile can come in first, with All Files
    // among the rest, which the browser's own dialog offers beside them.
    var KINDS = ".pfprofile,.rewasd,.xml,.dsx";

    // A drop takes only the files the page's drop takes (DropFiles, 330,
    // IsImportableFile, ProfilesPage.xaml.cs 175-178).
    var IMPORTABLE = /\.(pfprofile|rewasd|xml|dsx)$/i;

    // The download line (DownloadLineGeometry, Shell.xaml 52).
    var DOWNLOAD = "M12 4 v11 M7.5 11 L12 15.5 L16.5 11 M5 19.5 h14";

    // The search and the back lines (SearchLineGeometry and
    // BackLineGeometry, Shell.xaml 48 and 53).
    var SEARCH = "M5 11 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M16 16 l4 4", BACK = "M14.5 6 L8.5 12 L14.5 18";

    // The tabs by their Tag (68-76).
    var TABS = [["Starters", "StartersTabIsChecked"], ["Community", "CommunityTabIsChecked"], ["File", "FileTabIsChecked"]];

    function model() { return global.padforge && global.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v : []; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function el(tag, cls, text, parent) {
        var e = h(tag, cls, text);
        if (parent) parent.appendChild(e);
        return e;
    }
    function button(cls, text) {
        var b = h("button", "ui-button " + cls, text);
        b.type = "button";
        return b;
    }

    // The dialog drawn now, or null.
    var shown = null;

    // A call on the dialog or its panel, while the dialog is the one drawn.
    function call(v, obj, name, arg) {
        if (shown === v && obj && v.src.has(obj, name)) v.src.invoke(obj, name, arg);
    }

    // A file goes to the box at /transfer/, and its token comes back.
    // open marks a file for the Open dialog, which offers All Files, so the
    // box takes a file of any name.
    function upload(file, open) {
        var head = { "X-PadForge-File": encodeURIComponent(file.name) };
        if (open) head["X-PadForge-Open"] = "1";
        return fetch("/transfer/", {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            headers: head,
            body: file
        }).then(function (r) {
            return r.status === 200 ? r.json() : null;
        }).then(function (answer) {
            return answer && typeof answer.token === "string" ? answer.token : null;
        }, function () { return null; });
    }

    // The tab's size (SizeFor, 63-64), held inside 95% of the browser's
    // window (ApplySize, 151-156).
    function sizeFor(community) {
        var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        return {
            w: Math.min(community ? 1100 : 680, vw * 0.95),
            h: Math.min(community ? 780 : 568, vh * 0.95)
        };
    }

    // -- The tabs (62-76) --

    // SegmentTrack (ControllerIcons.xaml 392-399) with a DialogSegmentRadio
    // for each tab (Dialogs.xaml 448-451): 30 tall at the least, 14 at its
    // sides. A click on a tab that is not checked sends Tab_Checked with
    // its Tag, and a checked one raises no Checked (ToggleButton.cs
    // 153-167).
    function tabs(v, parent) {
        var d = v.obj, track = el("div", "segment-track gp-tabs", null, parent);
        track.setAttribute("role", "radiogroup");
        var words = { Starters: W.GetProfiles_Starters, Community: W.GetProfiles_Community, File: W.GetProfiles_File };
        TABS.forEach(function (t) {
            var b = el("button", "segment", words[t[0]], track);
            b.type = "button";
            b.setAttribute("role", "radio");
            function sync() { b.setAttribute("aria-checked", d[t[1]] === true ? "true" : "false"); }
            sync();
            v.src.watch(d, t[1], sync);
            b.addEventListener("click", function () {
                if (d[t[1]] !== true) call(v, d, "Tab_Checked", { tab: t[0] });
            });
        });
        return track;
    }

    // -- Starters (99-127) --

    // StarterList: a ListBox with no line or fill, a row for each starter
    // the box sends, each a StarterItem (21-32) on DialogOptionItem
    // (Dialogs.xaml 374-397): 14,12 inside, corners 8, a clear line of 1,
    // the hover fill under the pointer and the picked fill inside the
    // ember edge on the picked row, and the hand. In it the Name at 14 in
    // SemiBold, cut short, its OutputLabel in a DialogTag 10 after it
    // (PillChip, App.xaml 1140, on ChipSteel, ControllerIcons.xaml 91-101),
    // and under them the Description at 13 in the secondary text, 2 lower
    // and wrapping (109-125). While the list's bar shows, a row ends 16
    // before the list's edge (26-31). A row is read by its Name (23).
    //
    // A click picks the row (StarterListSelectedIndex, which the box takes
    // as the list's pick and SelectionChanged runs UpdateFoot, 197). A
    // double click on a row sends StarterList_MouseDoubleClick with its
    // place, and the box saves it (199-204). The arrows move the pick
    // (ListBox.cs 342-387, wpf at 3cff265). Home, End, Page Up, Page Down and
    // the text search are the shared list's (controls/controls.js,
    // listKeys). StarterProfileInfo has no words of its own, so the search
    // reads the name of its type on every row. Space picks the row
    // with the focus (389-440), and Enter sends StarterList_KeyDown, which
    // saves the picked row (206-211).
    function starters(v, parent) {
        var d = v.obj, rows = [];
        var box = el("div", "gp-starters", null, parent);
        box.setAttribute("role", "listbox");
        box.setAttribute("aria-label", W.GetProfiles_Starters);
        box.setAttribute("data-ui", "ScrollViewer");
        function picked() { return typeof d.StarterListSelectedIndex === "number" ? d.StarterListSelectedIndex : -1; }
        function pick(i) {
            if (i < 0 || i >= rows.length) return;
            rows[i].focus({ preventScroll: false });
            if (picked() === i) return;
            v.src.set(d, "StarterListSelectedIndex", i);
            v.src.settle(d, "StarterListSelectedIndex", mark);
            mark();
        }
        function mark() {
            var at = picked(), stop = UI.listStop(rows, at);
            rows.forEach(function (r, i) {
                var on = i === at;
                r.classList.toggle("picked", on);
                r.setAttribute("aria-selected", on ? "true" : "false");
                r.tabIndex = i === stop ? 0 : -1;
            });
        }
        function fill() {
            box.textContent = "";
            rows = list(d.StarterListItems).map(function (info, i) {
                var r = el("div", "gp-starter", null, box);
                r.setAttribute("role", "option");
                r.setAttribute("aria-label", info && typeof info.Name === "string" ? info.Name : "");
                var line = el("div", "gp-starter-line", null, r);
                el("div", "gp-starter-name", info ? str(info.Name) : "", line);
                el("div", "gp-starter-tag", info ? str(info.OutputLabel) : "", line);
                el("div", "gp-starter-description", info ? str(info.Description) : "", r);
                r.addEventListener("mousedown", function (e) {
                    if (e.button === 0) pick(i);
                });
                r.addEventListener("dblclick", function (e) {
                    if (e.button === 0) call(v, d, "StarterList_MouseDoubleClick", { index: i });
                });
                return r;
            });
            mark();
            if (box.boxBar && box.boxBar.update) box.boxBar.update();
        }
        global.BoxUI.listKeys(box, {
            rows: function () { return rows; },
            words: function () { return "PadForge.Services.StarterProfileInfo"; },
            go: function (i, e) {
                if (e.ctrlKey) rows[i].focus();
                else pick(i);
            }
        });
        box.addEventListener("keydown", function (e) {
            if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
            var at = rows.indexOf(document.activeElement), now = picked();
            var from = at >= 0 ? at : now;
            switch (e.key) {
                case "ArrowUp": pick(Math.max(0, from - 1)); break;
                case "ArrowDown": pick(Math.min(rows.length - 1, from + 1)); break;
                case " ": if (at >= 0) pick(at); break;
                case "Enter": call(v, d, "StarterList_KeyDown", { key: "Enter" }); break;
                default: return;
            }
            e.preventDefault();
            e.stopPropagation();
        });
        fill();
        v.src.watch(d, "StarterListItems", fill);
        v.src.watch(d, "StarterListSelectedIndex", mark);
        // The picked row's container takes the focus as the tab shows
        // (ShowTab, 101-103), or the list with none.
        v.focusStarters = function () {
            var r = rows[picked()];
            (r || rows[0] || box).focus({ preventScroll: true });
        };
        return box;
    }

    // -- Community's cold state (CommunityConfigsPanel.xaml 238-269) --

    // ColdPanel, in the middle of the panel while Community Configs is
    // off: a round badge of 44 in the steel line, its fill a radial
    // gradient from #3A4557 to #1A212C about a point at 0.35 by 0.3, and in
    // it the unlit flame, 18 by 21 stretched uniformly, its outline 1.1 in
    // white at 0x8B. Then The Forge Is Cold at 14 in SemiBold 12 under the
    // badge, the line under it at 12 in the secondary text, centered and
    // wrapping at 320, 8 lower, the hosts at 12 in the tertiary text on
    // lines of 18, 10 lower, and Enable Community Configs,
    // EmberPrimaryButton 90 wide at the least, 14 lower. Its click sends
    // EnableCommunityConfigs_Click on the panel (242-246 of the panel's
    // code), which turns the lookup on and shows the games.
    function coldPanel(v, panel, parent) {
        var cold = el("div", "gp-cold", null, parent);
        var badge = document.createElementNS(NS, "svg");
        badge.setAttribute("class", "gp-badge");
        badge.setAttribute("width", "44");
        badge.setAttribute("height", "44");
        badge.setAttribute("viewBox", "0 0 44 44");
        badge.setAttribute("aria-hidden", "true");
        badge.setAttribute("focusable", "false");
        var grad = document.createElementNS(NS, "radialGradient");
        grad.setAttribute("id", "gp-badge-fill");
        grad.setAttribute("cx", "0.5");
        grad.setAttribute("cy", "0.5");
        grad.setAttribute("r", "0.5");
        grad.setAttribute("fx", "0.35");
        grad.setAttribute("fy", "0.3");
        [["0", "#3A4557"], ["1", "#1A212C"]].forEach(function (s) {
            var stop = document.createElementNS(NS, "stop");
            stop.setAttribute("offset", s[0]);
            stop.setAttribute("stop-color", s[1]);
            grad.appendChild(stop);
        });
        var defs = document.createElementNS(NS, "defs");
        defs.appendChild(grad);
        badge.appendChild(defs);
        var inner = document.createElementNS(NS, "circle");
        inner.setAttribute("cx", "22");
        inner.setAttribute("cy", "22");
        inner.setAttribute("r", "21");
        inner.setAttribute("fill", "url(#gp-badge-fill)");
        badge.appendChild(inner);
        var rim = document.createElementNS(NS, "circle");
        rim.setAttribute("class", "gp-badge-rim");
        rim.setAttribute("cx", "22");
        rim.setAttribute("cy", "22");
        rim.setAttribute("r", "21.5");
        badge.appendChild(rim);
        var badgeBox = el("div", "gp-badge-box", null, cold);
        badgeBox.appendChild(badge);
        var fire = Icons.flame(21, "cold", 1.1);
        fire.classList.add("gp-flame");
        badgeBox.appendChild(fire);
        el("div", "gp-cold-title", W.Workshop_ColdTitle, cold);
        el("div", "gp-cold-body", W.Workshop_ColdBody, cold);
        var hosts = el("div", "gp-cold-hosts", null, cold);
        HOSTS.forEach(function (x) { el("div", null, x, hosts); });
        var enable = button("ember-primary gp-enable", W.Workshop_EnableButton);
        enable.addEventListener("click", function () { call(v, panel, "EnableCommunityConfigs_Click"); });
        cold.appendChild(enable);
        function sync() { cold.hidden = panel.ColdPanelVisible !== true; }
        sync();
        v.src.watch(panel, "ColdPanelVisible", sync);
        // ShowTab (107-110): FocusStart (192-195) while the panel is cold,
        // and the search box past it.
        v.focusCommunity = function () {
            if (panel.ColdPanelVisible === true) enable.focus({ preventScroll: true });
            else if (v.search) v.search.focus({ preventScroll: true });
        };
        return cold;
    }

    // -- Community's search, games, configs and pane --

    // A box whose text a TextChanged handler of the box's reads as it is
    // typed, as the SDL dialog's boxes are (pages/devices-sdl.js, liveBox):
    // each change of the text goes to the box, an answer to a text still
    // waiting leaves the text alone, the last one puts the caret where WPF
    // puts it after the set (pad-kit.js, textSelection), and a text nobody
    // here typed replaces it.
    function liveText(src, obj, prop, input) {
        var put = global.BoxPadKit.textSelection(src, input), waiting = [];
        put(str(obj[prop]), false);
        input.addEventListener("input", function () {
            waiting.push(input.value);
            src.set(obj, prop, input.value);
        });
        src.watch(obj, prop, function () {
            var t = str(obj[prop]), i = waiting.indexOf(t);
            if (i >= 0) {
                waiting.splice(0, i + 1);
                if (waiting.length) return;
                put(t, true);
            } else {
                waiting = [];
                put(t, false);
            }
        });
    }

    // A search field: the search line at 14 drawn 2 wide in the secondary
    // text, 8 before a text box with no line or fill of its own, whose name
    // and placeholder are the same words.
    function searchBox(v, obj, prop, cls, words, parent) {
        var field = el("div", "gp-search " + cls, null, parent);
        field.appendChild(Icons.line(SEARCH, 14, 2));
        var input = el("input", null, null, field);
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.placeholder = words;
        input.setAttribute("aria-label", words);
        liveText(v.src, obj, prop, input);
        // A press on the field beside the text goes to the text.
        field.addEventListener("mousedown", function (e) {
            if (e.target === input) return;
            e.preventDefault();
            input.focus({ preventScroll: true });
        });
        return { field: field, input: input };
    }

    // SearchField (GetProfilesDialog.xaml 78-99), beside the tabs past the
    // cold state (UpdateSearchField, 113-115). The box searches Steam once
    // the typing settles. Enter searches now or opens the picked game, and
    // Down moves into the games (SearchKeyDown of the panel, 266-290).
    function searchField(v, panel, parent) {
        var d = v.obj, s = searchBox(v, d, "SearchBoxText", "gp-search-games", W.Workshop_SearchPlaceholder, parent);
        v.search = s.input;
        s.input.addEventListener("keydown", function (e) {
            if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey || (e.key !== "Enter" && e.key !== "ArrowDown")) return;
            e.preventDefault();
            e.stopPropagation();
            call(v, d, "SearchBox_KeyDown", { key: e.key === "Enter" ? "Enter" : "Down" });
            if (e.key === "ArrowDown" && panel.GamesColumnVisible === true && v.focusGame) v.focusGame();
        });
        function sync() { s.field.hidden = d.SearchFieldVisible !== true; }
        sync();
        v.src.watch(d, "SearchFieldVisible", sync);
        // OnCommunityStateChanged (136-144): the games came into view, and
        // the search box takes the focus.
        v.src.watch(panel, "GamesColumnVisible", function () {
            if (panel.GamesColumnVisible === true && d.CommunityPanelVisible === true) s.input.focus({ preventScroll: true });
        });
    }

    // The forge bar (ForgeBarTemplate, CommunityConfigsPanel.xaml 13-71):
    // the ember segment sweeps the track while it shows, and holds still at
    // the left with animations off (profiles-get.css).
    function forgeBar(parent) {
        el("div", null, null, el("div", "gp-forge", null, parent));
    }

    // A fill of a list's room: what stands in its middle while visible says
    // so.
    function fill(v, panel, visible, parent, build) {
        var f = el("div", "gp-fill", null, parent);
        build(f);
        function sync() { f.hidden = panel[visible] !== true; }
        sync();
        v.src.watch(panel, visible, sync);
        return f;
    }

    function textOf(v, panel, prop, e) {
        function sync() { e.textContent = str(panel[prop]); }
        sync();
        v.src.watch(panel, prop, sync);
        return e;
    }

    // Steam Is Unreachable, why, and Retry.
    function fault(v, panel, body, name) {
        return function (f) {
            el("div", "gp-fill-title", W.Workshop_ErrorTitle, f);
            var why = el("div", "gp-fill-body", body ? null : W.Workshop_ErrorBody, f);
            if (body) textOf(v, panel, body, why);
            var again = button("gp-retry", W.Workshop_Retry);
            again.addEventListener("click", function () { call(v, panel, name); });
            f.appendChild(again);
        };
    }

    function loading(words) {
        return function (f) {
            forgeBar(f);
            el("div", "gp-fill-caption", words, f);
        };
    }

    // The rows of the games or of the configs (PickRow, 142-193), a list
    // box with one row picked at a time. A row is kept while its item stays
    // in the list, so its focus and the scroll hold while more come. The
    // arrows move the pick with the focus (ListBox.cs 342-387), and Space
    // picks the row with the focus. Home, End, Page Up, Page Down and the
    // text search are the shared list's (controls/controls.js, listKeys). The
    // items have no words of their own (CommunityConfigsPanel.xaml.cs, their
    // classes), so the search reads the name of their type, o.type, on every
    // row.
    function pickList(v, panel, o, parent) {
        var src = v.src, Kit = global.BoxPadKit, rows = [];
        var box = el("div", "gp-list " + o.cls, null, parent);
        box.setAttribute("role", "listbox");
        box.setAttribute("aria-label", o.label);
        box.setAttribute("data-ui", "ScrollViewer");
        function picked() { return typeof panel[o.index] === "number" ? panel[o.index] : -1; }
        function mark() {
            var at = picked(), stop = UI.listStop(rows.map(function (r) { return r.el; }), at);
            rows.forEach(function (r, i) {
                r.el.classList.toggle("picked", i === at);
                r.el.setAttribute("aria-selected", i === at ? "true" : "false");
                r.el.tabIndex = i === stop ? 0 : -1;
            });
        }
        function pick(i) {
            if (i < 0 || i >= rows.length) return;
            rows[i].el.focus();
            if (picked() !== i) src.set(panel, o.index, i);
        }
        function sync() {
            var old = rows, next = box.firstChild;
            rows = list(panel[o.items]).filter(known).map(function (item) {
                var r = old.filter(function (x) { return x.item === item; })[0];
                if (!r) {
                    r = { item: item, src: new Kit.Source(), el: el("div", "gp-pick " + o.row) };
                    r.el.setAttribute("role", "option");
                    o.draw(r);
                    r.el.addEventListener("mousedown", function (e) {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        pick(rows.indexOf(r));
                    });
                    if (o.click) r.el.addEventListener("click", function () { o.click(item); });
                }
                if (r.el !== next) box.insertBefore(r.el, next);
                else next = next.nextSibling;
                return r;
            });
            old.forEach(function (r) {
                if (rows.indexOf(r) >= 0) return;
                r.src.close();
                r.el.remove();
            });
            mark();
            if (o.changed) o.changed(box);
        }
        global.BoxUI.listKeys(box, {
            rows: function () { return rows.map(function (r) { return r.el; }); },
            words: function () { return o.type; },
            go: function (i, e) {
                if (e.ctrlKey) rows[i].el.focus();
                else pick(i);
            }
        });
        box.addEventListener("keydown", function (e) {
            if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
            var at = rows.map(function (r) { return r.el; }).indexOf(document.activeElement);
            if (at < 0) return;
            switch (e.key) {
                case "ArrowUp": pick(at - 1); break;
                case "ArrowDown": pick(at + 1); break;
                case " ": pick(at); break;
                case "Enter": if (!o.enter) return; o.enter(); break;
                default: return;
            }
            e.preventDefault();
            e.stopPropagation();
        });
        sync();
        src.watch(panel, o.items, sync);
        src.watch(panel, o.index, mark);
        src.offs.push(function () { rows.forEach(function (r) { r.src.close(); }); });
        return { box: box, focus: function () { pick(Math.max(picked(), 0)); } };
    }

    // The games (277-425): their head with how many the search found, and a
    // row for each: its cover, 30 by 45, the steel tile and the initial
    // under the art, cut to fill or whole when header art stands in
    // (IsLetterbox), the name and the line under it. A click or Enter opens
    // the game.
    function games(v, panel, parent) {
        var column = el("div", "gp-column", null, parent);
        var head = el("div", "gp-games-head", null, column);
        el("span", "gp-head-name", W.Workshop_Games, head);
        head.appendChild(document.createTextNode(" "));
        textOf(v, panel, "GamesCountTextText", el("span", null, null, head));
        var room = el("div", "gp-room", null, column);
        var games = pickList(v, panel, {
            cls: "gp-games", row: "gp-game", type: "PadForge.Views.WorkshopGameItem", label: W.Workshop_Games, items: "Games", index: "ShelfListSelectedIndex",
            click: function (game) { call(v, panel, "ShelfList_MouseLeftButtonUp", game); },
            enter: function () { call(v, panel, "ShelfList_KeyDown", { key: "Enter" }); },
            draw: function (r) {
                var g = r.item;
                r.el.setAttribute("aria-label", str(g.Name));
                var cover = el("div", "gp-cover", null, r.el);
                el("span", null, str(g.Initial), cover);
                var art = el("img", null, null, cover);
                art.alt = "";
                art.draggable = false;
                var words = el("div", "gp-pick-words", null, r.el);
                el("div", "gp-pick-name", str(g.Name), words).title = str(g.Name);
                var line = el("div", "gp-pick-line", null, words);
                function sync() {
                    art.hidden = !str(g.Portrait);
                    if (!art.hidden && art.getAttribute("src") !== g.Portrait) art.src = g.Portrait;
                    art.classList.toggle("whole", g.IsLetterbox === true);
                    line.textContent = str(g.SubLine);
                }
                sync();
                r.src.watch(g, ["Portrait", "IsLetterbox", "SubLine"], sync);
            }
        }, room);
        v.focusGame = games.focus;
        fill(v, panel, "SearchLoadingPanelVisible", room, loading(W.Workshop_SearchingSteam));
        fill(v, panel, "SearchHintTextVisible", room, function (f) {
            textOf(v, panel, "SearchHintTextText", el("div", "gp-hint", null, f));
        });
        fill(v, panel, "SearchErrorPanelVisible", room, fault(v, panel, null, "SearchRetry_Click")).classList.add("wide");
        function sync() { column.hidden = panel.GamesColumnVisible !== true; }
        sync();
        v.src.watch(panel, "GamesColumnVisible", sync);
    }

    // A chip (WsFilterChip and WsPresetChip, 77-132), a ClickBorder: a
    // button, which says it is on where it can be on or off.
    function chip(parent, click) {
        var b = el("button", "gp-chip", null, parent);
        b.type = "button";
        b.addEventListener("click", click);
        return b;
    }

    // The chips of a list the panel keeps, each on by its own member.
    function chips(v, panel, items, on, name, parent) {
        var drawn = [], Kit = global.BoxPadKit;
        function sync() {
            var focus = drawn.map(function (c) { return c.el; }).indexOf(document.activeElement);
            drawn.forEach(function (c) { c.src.close(); c.el.remove(); });
            drawn = list(panel[items]).filter(known).map(function (item) {
                var c = { src: new Kit.Source(), el: chip(parent, function () { call(v, panel, name, item); }) };
                c.el.textContent = str(item.Label);
                function mark() { c.el.setAttribute("aria-pressed", item[on] === true ? "true" : "false"); }
                mark();
                c.src.watch(item, on, mark);
                return c;
            });
            if (focus >= 0 && drawn[focus]) drawn[focus].el.focus({ preventScroll: true });
        }
        sync();
        v.src.watch(panel, items, sync);
        v.src.offs.push(function () { drawn.forEach(function (c) { c.src.close(); }); });
    }

    // A game's configs (428-554): the game's name and count with Search
    // Games back to the games, the search of these configs, the order and
    // its direction, the controller chips, the configs, each with its
    // title, its controller tags, Legacy for one with no file to download
    // and the line under them, and the list's foot. Near the list's end the
    // box asks Steam for the next page (ConfigList_ScrollChanged, 811-821),
    // which measures in one unit, here the page's.
    function configs(v, panel, parent) {
        var src = v.src, column = el("div", "gp-column", null, parent);
        var head = el("div", "gp-game-head", null, column);
        textOf(v, panel, "GameNameTextText", el("div", "gp-game-name", null, head));
        textOf(v, panel, "GameCountTextText", el("div", "gp-game-count", null, head));
        var back = button("gp-back", null);
        back.appendChild(Icons.line(BACK, 14, 2));
        el("span", null, W.Workshop_BackToSearch, back);
        back.addEventListener("click", function () { call(v, panel, "BackToSearch_Click"); });
        head.appendChild(back);
        var search = searchBox(v, panel, "ConfigSearchBoxText", "gp-search-configs", W.Workshop_SearchConfigs, column).input;
        search.addEventListener("keydown", function (e) {
            if (e.isComposing || (e.key !== "Enter" && !(e.key === "Escape" && search.value))) return;
            e.preventDefault();
            e.stopPropagation();
            call(v, panel, "ConfigSearch_KeyDown", { key: e.key });
        });
        var sort = el("div", "gp-chips gp-sort", null, column);
        el("span", "gp-sort-words", W.Workshop_SortedBy, sort);
        var by = chip(sort, function () { call(v, panel, "SortChip_Click"); });
        textOf(v, panel, "SortChipTextText", el("span", null, null, by));
        el("span", "gp-sort-mark", String.fromCharCode(0x25BE), by).setAttribute("aria-hidden", "true");
        textOf(v, panel, "SortDirTextText", chip(sort, function () { call(v, panel, "SortDir_Click"); }));
        chips(v, panel, "TagChips", "IsActive", "TagChip_Click", el("div", "gp-chips gp-tags", null, column));
        var room = el("div", "gp-room", null, column), box = null;
        function scrolled() {
            if (!box || !box.clientHeight || box.scrollHeight - box.scrollTop - 2 * box.clientHeight > 0) return;
            call(v, panel, "ConfigList_ScrollChanged", { offset: Math.max(0, box.scrollTop), extent: box.scrollHeight, viewport: box.clientHeight });
        }
        box = pickList(v, panel, {
            cls: "gp-configs", row: "gp-config", type: "PadForge.Views.WorkshopConfigItem", label: W.GetProfiles_Community, items: "Configs", index: "ConfigListSelectedIndex",
            changed: function () { src.frame(scrolled); },
            draw: function (r) {
                var c = r.item;
                r.el.setAttribute("aria-label", str(c.Title));
                var line = el("div", "gp-config-line", null, r.el);
                el("div", "gp-pick-name", str(c.Title), line).title = str(c.Title);
                list(c.Tags).forEach(function (t) {
                    el("span", "gp-tag" + (t && t.IsCold === true ? " cold" : ""), t ? str(t.Label) : "", line);
                });
                if (c.IsLegacy === true) el("span", "gp-tag legacy", W.Workshop_LegacyTag, line);
                var meta = el("div", "gp-pick-line", null, r.el);
                function sync() { meta.textContent = meta.title = str(c.MetaLine); }
                sync();
                r.src.watch(c, "MetaLine", sync);
            }
        }, room).box;
        box.addEventListener("scroll", function () { src.frame(scrolled); }, { passive: true });
        fill(v, panel, "ConfigsLoadingPanelVisible", room, loading(W.Workshop_ReadingConfigs));
        fill(v, panel, "ConfigsEmptyPanelVisible", room, function (f) {
            el("div", "gp-fill-title", W.Workshop_EmptyTitle, f);
            textOf(v, panel, "ConfigsEmptyBodyText", el("div", "gp-fill-body", null, f));
        });
        fill(v, panel, "ConfigsErrorPanelVisible", room, fault(v, panel, "ConfigsErrorBodyText", "ConfigsRetry_Click"));
        textOf(v, panel, "ConfigsFoundTextText", el("div", "gp-found", null, column));
        var more = el("div", "gp-more", null, column);
        forgeBar(more);
        function sync() {
            column.hidden = panel.ConfigsColumnVisible !== true;
            more.hidden = panel.ConfigsMorePanelVisible !== true;
            if (!column.hidden) src.frame(scrolled);
        }
        sync();
        src.watch(panel, ["ConfigsColumnVisible", "ConfigsMorePanelVisible"], sync);
    }

    // Becomes (590-616): the virtual controller the config's gamepad half
    // lands on, a segment for each, on as the box says. The arrows move the
    // choice among those that are on, as they do in WPF's radio group.
    function becomes(v, panel, parent) {
        var group = el("div", "gp-group", null, parent);
        el("span", "gp-group-words", W.Workshop_Becomes, group);
        var track = el("div", "segment-track gp-tabs", null, group);
        track.title = W.Workshop_Becomes_Tip;
        track.setAttribute("role", "radiogroup");
        track.setAttribute("aria-label", W.Workshop_Becomes);
        [["Xbox", W.ControllerType_Xbox], ["PlayStation", W.ControllerType_PlayStation], ["KeyboardMouse", W.ControllerType_KeyboardMouse]].forEach(function (t) {
            var b = el("button", "segment", t[1], track), on = "Becomes_" + t[0] + "IsChecked", can = "Becomes_" + t[0] + "IsEnabled";
            b.type = "button";
            b.setAttribute("role", "radio");
            function sync() {
                b.setAttribute("aria-checked", panel[on] === true ? "true" : "false");
                b.disabled = panel[can] !== true;
            }
            sync();
            v.src.watch(panel, [on, can], sync);
            b.addEventListener("click", function () {
                if (panel[on] !== true) call(v, panel, "Becomes_Checked", { tag: t[0] });
            });
        });
        return group;
    }

    // The controller preview (WorkshopControllerPreview): the pad a config
    // was made for, its bound controls lit in the callout tone, and beside it
    // what each of them does. The box's Render picks the body, the lit
    // controls and the words (ControllerPreviewPicture), and this draws them
    // and places the words by the frame's size (LayoutCallouts).
    //
    // The sizes are PadForge's: the words at 12, a line every 16 where the
    // frame has the room, a leader's level run of 14 and its tick of 5, the
    // art's margins of 150, 4, 150 and 8, and the lit art's glow, a
    // DropShadowEffect with BlurRadius 26, whose deviation is a third of it.
    var CALLOUT_FONT = 12, CALLOUT_PITCH = 16, LEADER_RUN = 14, TICK = 5;
    var ART_SIDE = 150, ART_TOP = 4, ART_FOOT = 8;
    // PadForge's window is 900 wide at the least, where the pad is still
    // about 66 wide between its margins. The page's can be narrower. The pad
    // keeps that width there, and the words get what is left.
    var ART_LEAST = 66;
    var pictures = 0;

    function svgNode(tag, attrs, parent) {
        var e = document.createElementNS(NS, tag);
        for (var k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }

    // The body and the lit controls in the art's own units. A lit control's
    // art is the mask over a fill of the callout tone (LoadTinted). The glow
    // goes round the masked shape, so it is on a group of its own. The
    // leaders' runs over the pad lie between the two.
    function previewArt(pic, id, defs, body, lit) {
        function place(o) { return { x: o.x, y: o.y, width: o.w, height: o.h }; }
        function image(href, at, parent) {
            svgNode("image", Object.assign({ href: "/img/" + href, preserveAspectRatio: "none" }, at), parent);
        }
        image(pic.Image, place({ x: 0, y: 0, w: pic.Width, h: pic.Height }), body);
        list(pic.Callouts).forEach(function (c, i) {
            if (!c || !str(c.Image)) return;
            var at = place({ x: c.X, y: c.Y, w: c.Width, h: c.Height });
            var mask = svgNode("mask", Object.assign({ id: id + "-" + i, maskUnits: "userSpaceOnUse" }, at), defs);
            mask.style.maskType = "alpha";
            image(c.Image, at, mask);
            svgNode("rect", Object.assign({ mask: "url(#" + id + "-" + i + ")" }, at), svgNode("g", { "class": "gp-lit" }, lit));
        });
    }

    // LayoutCallouts: each callout goes on the side its control is nearest,
    // level with it, and walks down to clear the one above. A column too long
    // for the frame is pulled up to end inside it, its lines closer, down to
    // the words' own size.
    function layoutCallouts(pic, pad, scale, width, height, lines, over, words) {
        [true, false].forEach(function (left) {
            var side = list(pic.Callouts).filter(Boolean).map(function (c) {
                return { text: str(c.Text), left: pad.x + c.X * scale, right: pad.x + (c.X + c.Width) * scale, middle: pad.y + (c.Y + c.Height / 2) * scale };
            }).filter(function (p) {
                return ((p.left + p.right) / 2 < pad.x + pad.w / 2) === left;
            }).sort(function (a, b) { return a.middle - b.middle; });
            if (!side.length) return;
            var pitch = Math.max(CALLOUT_FONT, Math.min(CALLOUT_PITCH, height / side.length)), half = pitch / 2, rows = [], i;
            for (i = 0; i < side.length; i++) rows[i] = Math.max(side[i].middle, i === 0 ? half : rows[i - 1] + pitch);
            for (i = side.length - 1; i >= 0; i--) rows[i] = Math.max(half, Math.min(rows[i], i === side.length - 1 ? height - half : rows[i + 1] - pitch));
            var edge = left ? pad.x : pad.x + pad.w, room = (left ? edge : width - edge) - LEADER_RUN;
            if (room <= 0) return;
            side.forEach(function (p, n) {
                var text = el("span", "gp-callout", p.text, words);
                text.style.maxWidth = room + "px";
                text.style.top = rows[n] + "px";
                if (left) text.style.right = width - edge + LEADER_RUN + "px";
                else text.style.left = edge + LEADER_RUN + "px";
                var end = left ? p.left : p.right;
                svgNode("line", { "class": "gp-leader", x1: left ? edge - LEADER_RUN + 4 : edge + LEADER_RUN - 4, y1: rows[n], x2: edge, y2: rows[n] }, over);
                svgNode("line", { "class": "gp-leader", x1: edge, y1: rows[n], x2: end, y2: p.middle }, lines);
                svgNode("circle", { "class": "gp-tick", cx: end, cy: p.middle, r: TICK / 2 }, over);
            });
        });
    }

    // ControllerPreviewFrame: 200 tall, corners 8, 8 in, the card's fill
    // inside the soft steel line, shown while the preview has a control to
    // light. The drawing says nothing to a screen reader (DecorativeImage),
    // which reads its words, and it does not mirror in a language read from
    // the right (FlowDirection, LeftToRight).
    function preview(v, panel, parent) {
        var frame = el("div", "gp-preview", null, parent);
        var stage = el("div", "gp-preview-stage", null, frame);
        var svg = svgNode("svg", { "class": "gp-preview-art", "aria-hidden": "true", focusable: "false" }, stage);
        var defs = svgNode("defs", {}, svg), body = svgNode("g", { "class": "gp-preview-body" }, svg);
        var lines = svgNode("g", {}, svg), lit = svgNode("g", {}, svg), over = svgNode("g", {}, svg);
        var words = el("div", null, null, stage), id = "gp-preview-" + (++pictures), pic = null;
        function place() {
            lines.textContent = over.textContent = words.textContent = "";
            var width = stage.clientWidth, height = stage.clientHeight;
            if (!pic || !width || !height) return;
            var margin = Math.max(0, Math.min(ART_SIDE, (width - ART_LEAST) / 2));
            var w = width - 2 * margin, tall = height - ART_TOP - ART_FOOT;
            var scale = Math.min(1, w / pic.Width, tall / pic.Height);
            if (!(scale > 0)) return;
            var pad = { w: pic.Width * scale, h: pic.Height * scale };
            pad.x = margin + (w - pad.w) / 2;
            pad.y = ART_TOP + (tall - pad.h) / 2;
            var at = "translate(" + pad.x + " " + pad.y + ") scale(" + scale + ")";
            body.setAttribute("transform", at);
            lit.setAttribute("transform", at);
            layoutCallouts(pic, pad, scale, width, height, lines, over, words);
        }
        function sync() {
            pic = known(panel.ControllerPreviewPicture);
            frame.hidden = !pic;
            defs.textContent = body.textContent = lit.textContent = "";
            if (pic) previewArt(pic, id, defs, body, lit);
            place();
        }
        sync();
        v.src.watch(panel, "ControllerPreviewPicture", sync);
        // A new size of the frame lays it out again, and the pane's first
        // showing gives it its first size. The watch ends with the frame.
        if (global.ResizeObserver) new ResizeObserver(place).observe(stage);
    }

    // What Comes Across (556-729): the head with Becomes and the game
    // look's switch and its line, which a screen reader hears, the layers,
    // and one fill: the counts and each binding, the idle line, the
    // reading, a config with no file to download, or the fault. The
    // controller preview stands over the counts.
    function across(v, panel, parent) {
        var src = v.src, Kit = global.BoxPadKit;
        var pane = el("div", "gp-across", null, parent);
        var head = el("div", "gp-across-head", null, pane);
        var title = el("div", "gp-across-title", W.Workshop_WhatComesAcross, head);
        title.setAttribute("role", "heading");
        title.setAttribute("aria-level", "2");
        var become = becomes(v, panel, head);
        var wear = el("div", "gp-group", null, head);
        el("span", "gp-group-words", W.Profile_GameLook, wear);
        wear.appendChild(Kit.switchCheck(src, panel, "GameLookSwitchIsChecked", W.Profile_GameLook, W.Profile_GameLook_Tip));
        var says = el("div", "gp-across-status", null, head);
        says.setAttribute("aria-live", "polite");
        var layers = el("div", "gp-layers", null, pane);
        el("span", "gp-group-words", W.Workshop_Layers, layers);
        chips(v, panel, "PresetChips", "IsIncluded", "PresetChip_Click", el("div", "gp-chips", null, layers));
        var room = el("div", "gp-room", null, pane);
        var result = el("div", "gp-list gp-result", null, room);
        result.setAttribute("data-ui", "ScrollViewer");
        preview(v, panel, result);
        var stats = el("div", "gp-stats", null, result);
        [["StatCleanNumText", W.Workshop_StatClean], ["StatPartialNumText", W.Workshop_StatPartial], ["StatSkippedNumText", W.Workshop_StatSkipped]].forEach(function (s) {
            var card = el("div", "gp-stat", null, stats);
            textOf(v, panel, s[0], el("div", "gp-stat-num", null, card));
            el("div", "gp-stat-words", s[1], card);
        });
        var bindings = el("div", null, null, result);
        // A layer's band, a control's head with a hairline after it, and a
        // binding: its dot, the Steam binding, the PadForge binding it
        // becomes, and the reason for anything not clean (194-235).
        function fillBindings() {
            bindings.textContent = "";
            list(panel.ManifestRows).forEach(function (row) {
                if (!row) return;
                if (row.$type === "WorkshopManifestLayerItem") {
                    var band = el("div", "gp-band", null, bindings);
                    el("span", "gp-band-name", str(row.Name), band);
                    el("span", "gp-band-count", str(row.CountText), band);
                } else if (row.$type === "WorkshopManifestGroupItem") {
                    el("span", null, str(row.Name), el("div", "gp-control", null, bindings));
                } else {
                    var line = el("div", "gp-binding", null, bindings);
                    el("span", "gp-dot", null, line).style.background = str(row.DotColor);
                    el("span", "gp-binding-source", str(row.Source), line);
                    el("span", "gp-binding-target", str(row.Target), line);
                    if (str(row.Reason)) el("span", "gp-binding-reason", str(row.Reason), line).title = str(row.Reason);
                }
            });
        }
        fillBindings();
        src.watch(panel, "ManifestRows", fillBindings);
        fill(v, panel, "ManifestIdlePanelVisible", room, function (f) { el("div", "gp-hint", W.Workshop_ManifestIdle, f); });
        fill(v, panel, "ManifestLoadingPanelVisible", room, loading(W.Workshop_ReadingConfig));
        fill(v, panel, "ManifestLegacyPanelVisible", room, function (f) {
            el("span", "gp-tag legacy", W.Workshop_LegacyTag, f);
            el("div", "gp-fill-body", W.Workshop_LegacyBody, f);
            var open = button("gp-retry", W.Workshop_LegacyOpenButton);
            open.addEventListener("click", function () { call(v, panel, "OpenInSteam_Click"); });
            f.appendChild(open);
        }).classList.add("pane");
        fill(v, panel, "ManifestErrorPanelVisible", room, fault(v, panel, "ManifestErrorBodyText", "ManifestRetry_Click")).classList.add("pane");
        function sync() {
            pane.hidden = panel.ManifestPaneVisible !== true;
            become.hidden = panel.BecomesGroupVisible !== true;
            wear.hidden = panel.GameLookGroupVisible !== true;
            layers.hidden = panel.LayersRowVisible !== true;
            if (result.hidden !== (panel.ManifestResultPanelVisible !== true)) {
                result.hidden = !result.hidden;
                result.scrollTop = 0;
            }
            // The line speaks while it shows.
            says.textContent = panel.GameLookStatusVisible === true ? str(panel.GameLookStatusText) : "";
            says.hidden = !says.textContent;
        }
        sync();
        src.watch(panel, ["ManifestPaneVisible", "BecomesGroupVisible", "GameLookGroupVisible", "LayersRowVisible",
            "ManifestResultPanelVisible", "GameLookStatusVisible", "GameLookStatusText"], sync);
    }

    function workshop(v, panel, parent) {
        var room = el("div", "gp-workshop", null, parent);
        games(v, panel, room);
        configs(v, panel, room);
        across(v, panel, room);
        function sync() { room.hidden = panel.ColdPanelVisible === true; }
        sync();
        v.src.watch(panel, "ColdPanelVisible", sync);
    }

    // -- Import a File (135-178) --

    // FileDropZone: a ClickBorder filling the body, corners 12, the hand,
    // clear at rest and the hover fill under the pointer, a dashed line of
    // 1 in DashLineBrush, 4 on and 3 off, and in its middle, 16 in, the
    // download line at 22 drawn 1.7 wide in the secondary text, the words at
    // 14 in SemiBold 6 under it and the kinds at 13 in the tertiary text 6
    // under them, each centered and wrapping. A click, Enter or Space on
    // it opens the Open dialog (ClickBorder.cs 89-104, FileDropZone_Click,
    // 271): the page asks this computer for a file, sends it to the box
    // marked for an open dialog, and sends FileDropZone_Click with its
    // token. A drop sends the files the page's drop takes, in their order,
    // and FileDropZone_Drop with their tokens (320-337). A file the box
    // refuses goes under the tile in the wait gold, which the box sends
    // (FileProblemText, 174-177 and 296-302).
    function fileBody(v, parent) {
        var d = v.obj;
        var zone = el("div", "gp-drop", null, parent);
        zone.setAttribute("role", "button");
        zone.tabIndex = 0;
        zone.setAttribute("aria-label", W.Profiles_DropTile);
        var dash = document.createElementNS(NS, "svg");
        dash.setAttribute("class", "gp-dash");
        dash.setAttribute("aria-hidden", "true");
        dash.setAttribute("focusable", "false");
        var rect = document.createElementNS(NS, "rect");
        rect.setAttribute("x", "0.5");
        rect.setAttribute("y", "0.5");
        rect.setAttribute("width", "calc(100% - 1px)");
        rect.setAttribute("height", "calc(100% - 1px)");
        rect.setAttribute("rx", "12");
        dash.appendChild(rect);
        zone.appendChild(dash);
        var middle = el("div", "gp-drop-middle", null, zone);
        middle.appendChild(Icons.line(DOWNLOAD, 22, 1.7));
        el("div", "gp-drop-words", W.Profiles_DropTile, middle);
        el("div", "gp-drop-kinds", W.Profiles_DropTileFormats, middle);
        var problem = el("div", "gp-problem", null, parent);
        problem.setAttribute("aria-live", "polite");
        function syncProblem() {
            problem.textContent = str(d.FileProblemTextText);
            problem.hidden = d.FileProblemTextVisible !== true;
        }
        syncProblem();
        v.src.watch(d, ["FileProblemTextText", "FileProblemTextVisible"], syncProblem);
        zone.addEventListener("click", function () { v.chooseFile("FileDropZone_Click"); });
        zone.addEventListener("keydown", function (e) {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            e.stopPropagation();
            v.chooseFile("FileDropZone_Click");
        });
        // FileDropZone_DragOver (313-317): a drag that carries a file may
        // drop. A browser shows a file's name only at the drop.
        function carriesFile(data) {
            if (!data) return false;
            if (data.items && data.items.length) return Array.prototype.some.call(data.items, function (it) { return it.kind === "file"; });
            return Array.prototype.indexOf.call(data.types || [], "Files") >= 0;
        }
        ["dragenter", "dragover"].forEach(function (type) {
            zone.addEventListener(type, function (e) {
                if (!carriesFile(e.dataTransfer)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
            });
        });
        zone.addEventListener("drop", function (e) {
            if (!carriesFile(e.dataTransfer)) return;
            e.preventDefault();
            var files = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f) { return IMPORTABLE.test(f.name); });
            if (!files.length || v.busy) return;
            v.busy = true;
            files.reduce(function (p, f) {
                return p.then(function (tokens) {
                    return upload(f, false).then(function (t) { if (t) tokens.push(t); return tokens; });
                });
            }, Promise.resolve([])).then(function (tokens) {
                v.busy = false;
                if (tokens.length) call(v, d, "FileDropZone_Drop", { tokens: tokens });
            });
        });
        v.focusFile = function () { zone.focus({ preventScroll: true }); };
        return zone;
    }

    // -- The window --

    // The foot (35-56): DialogFootPanel (Dialogs.xaml 27-31), the note
    // first, taking the room the buttons leave from a basis of 160
    // (DialogFootNote, 159-163), then Cancel, Save and Apply on Community,
    // Save Profile on Starters and Community, and Import... on Import a
    // File, each shown and on as the box says (UpdateFoot, 127-134).
    function foot(v) {
        var d = v.obj;
        el("div", "gp-foot-note", W.GetProfiles_SaveHint, v.foot);
        var cancel = button("pr-dlg-button", W.Common_Cancel);
        cancel.addEventListener("click", function () { v.cancel(); });
        v.foot.appendChild(cancel);
        function shownBy(b, visible, enabled) {
            function sync() {
                b.hidden = d[visible] !== true;
                if (enabled) b.disabled = d[enabled] !== true;
            }
            sync();
            v.src.watch(d, enabled ? [visible, enabled] : [visible], sync);
        }
        var apply = button("pr-dlg-button", W.Workshop_SaveAndApply);
        apply.addEventListener("click", function () { call(v, d, "SaveApply_Click"); });
        shownBy(apply, "SaveApplyButtonVisible", "SaveApplyButtonIsEnabled");
        v.foot.appendChild(apply);
        var save = button("ember-primary pr-dlg-button", W.Workshop_SaveProfile);
        save.addEventListener("click", function () { call(v, d, "Save_Click"); });
        shownBy(save, "SaveButtonVisible", "SaveButtonIsEnabled");
        v.foot.appendChild(save);
        var imp = button("ember-primary pr-dlg-button", W.Profiles_Import);
        imp.addEventListener("click", function () { v.chooseFile("Import_Click"); });
        shownBy(imp, "ImportButtonVisible", null);
        v.foot.appendChild(imp);
    }

    function openDialog(d, before) {
        var Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        v.rank = -1;
        v.cancel = function () { call(v, d, "Cancel"); };
        v.busy = false;
        // Import... and the drop tile's click (ChooseFile, 276-291): the
        // file goes to the box first, then the call with its token. WPF's
        // Open dialog holds the window until it closes, so a second press
        // waits for the first file.
        v.chooseFile = function (name) {
            if (v.busy || !v.src.has(d, name)) return;
            var input = h("input");
            input.type = "file";
            input.accept = KINDS;
            input.addEventListener("change", function () {
                var file = input.files && input.files[0];
                if (!file) return;
                v.busy = true;
                upload(file, true).then(function (token) {
                    v.busy = false;
                    if (token) call(v, d, name, { token: token });
                });
            });
            input.click();
        };
        Win.frame(v, str(d.Title), { id: "gp-dlg", cls: "gp-dialog", wide: true, close: true });
        Win.subtitle(v, W.GetProfiles_Intro);
        var head = el("div", "gp-head", null, v.body);
        tabs(v, head);
        var startersBody = el("div", "gp-pane gp-starters-body", null, v.body);
        starters(v, startersBody);
        var community = el("div", "gp-pane gp-community", null, v.body);
        var panel = known(d.CommunityPanelControl);
        if (panel) {
            searchField(v, panel, head);
            coldPanel(v, panel, community);
            workshop(v, panel, community);
        }
        var file = el("div", "gp-pane gp-file", null, v.body);
        fileBody(v, file);
        foot(v);

        // ShowTab (89-122): the tab's body, its size and its first focus.
        var was = null;
        function showTab(first) {
            startersBody.hidden = d.StartersBodyVisible !== true;
            community.hidden = d.CommunityPanelVisible !== true;
            file.hidden = d.FileBodyVisible !== true;
            var big = d.CommunityPanelVisible === true;
            var size = sizeFor(big);
            v.frame.style.width = size.w + "px";
            v.frame.style.height = size.h + "px";
            v.frame.classList.toggle("community", big);
            var tab = d.StartersBodyVisible === true ? "Starters" : big ? "Community" : d.FileBodyVisible === true ? "File" : null;
            if (!first && was !== null && tab !== null && tab !== was) {
                var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
                v.left = (vw - size.w) / 2;
                v.top = (vh - size.h) / 2;
                v.frame.style.left = Math.round(Math.max(0, v.left)) + "px";
                v.frame.style.top = Math.round(Math.max(0, v.top)) + "px";
            }
            if (tab !== was && tab !== null) {
                was = tab;
                if (!first) focusTab(tab);
            }
            var box = startersBody.querySelector(".gp-starters");
            if (box && box.boxBar && box.boxBar.update) box.boxBar.update();
        }
        function focusTab(tab) {
            if (tab === "Starters" && v.focusStarters) v.focusStarters();
            else if (tab === "Community" && v.focusCommunity) v.focusCommunity();
            else if (tab === "File" && v.focusFile) v.focusFile();
        }
        showTab(true);
        v.src.watch(d, ["StartersBodyVisible", "CommunityPanelVisible", "FileBodyVisible"], function () { showTab(false); });
        // A phone that is turned, or a browser window made smaller, sizes
        // the window again, so its foot stays on the page. Win.run then
        // puts it in its place.
        v.src.listen(window, "resize", function () { showTab(true); });
        v.wake = function () { if (was) focusTab(was); };
        Win.mount(v);
        Win.run(v);
        if (was) focusTab(was);
    }

    function closeDialog(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- Following the box --

    // The dialog the settings hold (root.Main.Settings), from each graph on,
    // as pages/devices-flydigi.js follows the Controller Screen dialog.
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, mainSrc = null, setSrc = null;
        M.onGraph(function (root) {
            [rootSrc, mainSrc, setSrc].forEach(function (s) { if (s) s.close(); });
            mainSrc = setSrc = null;
            closeDialog(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var settings = null;
            function sync() {
                var d = settings ? known(settings.GetProfilesDialog) : null;
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeDialog(!d);
                if (d) openDialog(d, before);
            }
            function followSettings(main) {
                if (setSrc) setSrc.close();
                setSrc = new Kit.Source();
                settings = main ? known(main.Settings) : null;
                if (settings) setSrc.watch(settings, "GetProfilesDialog", sync);
                sync();
            }
            function followMain() {
                if (mainSrc) mainSrc.close();
                mainSrc = new Kit.Source();
                var main = known(root.Main);
                if (main) mainSrc.watch(main, "Settings", function () { followSettings(main); });
                followSettings(main);
            }
            rootSrc.watch(root, "Main", followMain);
            followMain();
        });
    }

    follow();
})(window);
