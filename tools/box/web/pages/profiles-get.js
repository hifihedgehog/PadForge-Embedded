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
// Left out: the Community tab past its cold state. The games a search
// finds, a game's configs and its manifest, and Community's Save Profile
// and Save and Apply wait for a piece of their own, and so does the search
// field beside the tabs, which shows only past the cold state (UpdateSearchField,
// 113-115). The window's resize by its edges (ResizeMode, 9) is left out,
// as the page's other dialogs keep their size.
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
        Profiles_DropTile: "Drop a profile file here", // 3579
        Profiles_DropTileFormats: "PadForge, reWASD, DS4Windows or DSX", // 3580
        Profiles_Import: "Import\u2026", // 4393
        GetProfiles_Intro: "Start from a ready-made profile, a community config or a file from another tool.", // 4949
        GetProfiles_Starters: "Starters", // 4950
        GetProfiles_Community: "Community", // 4951
        GetProfiles_File: "Import a File", // 4952
        GetProfiles_SaveHint: "Saving adds an ordinary profile you can edit.", // 4953
        Workshop_ColdTitle: "The Forge Is Cold", // 4954
        Workshop_ColdBody: "Browsing community configs connects PadForge directly to Steam, only when you search, never on startup.", // 4955
        Workshop_EnableButton: "Enable Community Configs", // 4956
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
    // open marks a file for the Open dialog,
    // which offers All Files, so the box takes a file of any name.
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
    // place, and the box saves it (199-204). The arrows, Home and End move
    // the pick (ListBox.cs 342-387, wpf at 3cff265), Space picks the row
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
            var at = picked();
            rows.forEach(function (r, i) {
                var on = i === at;
                r.classList.toggle("picked", on);
                r.setAttribute("aria-selected", on ? "true" : "false");
                r.tabIndex = on || (at < 0 && i === 0) ? 0 : -1;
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
        box.addEventListener("keydown", function (e) {
            if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
            var at = rows.indexOf(document.activeElement), now = picked();
            var from = at >= 0 ? at : now;
            switch (e.key) {
                case "ArrowUp": pick(Math.max(0, from - 1)); break;
                case "ArrowDown": pick(Math.min(rows.length - 1, from + 1)); break;
                case "Home": pick(0); break;
                case "End": pick(rows.length - 1); break;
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
        // FocusStart (192-195): Enable Community Configs while the panel
        // is cold.
        v.focusCommunity = function () {
            if (panel.ColdPanelVisible === true) enable.focus({ preventScroll: true });
        };
        return cold;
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
        if (panel) coldPanel(v, panel, community);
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
