// The Profiles page (Views/ProfilesPage.xaml and ProfilesPage.xaml.cs,
// bb59658c8): the head with New Profile, then a card for each profile. It
// shows root.Main.Settings, PadForge's SettingsViewModel, as the box sends
// it: ProfileItems, a ProfileListItem for each profile, and the commands a
// card runs on its item (SettingsViewModel.cs 2537-2611).
//
// Get Profiles, See All and the drop tile after the cards open the Get
// Profiles dialog, which pages/profiles-get.js draws. A profile file
// dropped on the cards imports.
//
// Left out: switching profiles by the game in front on the PC, which a box
// cannot see. That takes the Automatic Switching card with its In front
// now line, the cards' game line and the Profile dialog's Games That Load
// It. A profile's games stay in its saved settings, so one brought from
// PadForge on Windows keeps them. A shortcut's actions leave out Show or
// Hide PadForge, since the box has no window.
(function (global) {
    "use strict";

    var S = global.BoxShell;
    var UI = global.BoxUI;
    var Icons = global.BoxIcons;

    function model() { return global.padforge && global.padforge.model; }

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var W = BoxWords({
        Common_Save: "Save",                                         // 62
        Common_Cancel: "Cancel",                                     // 63
        Common_Delete: "Delete",                                     // 64
        Common_Copy: "Copy",                                         // 71
        Common_More: "More",                                         // 79
        Common_SeeAll: "See All",                                    // 80
        Common_Stop: "Stop",                                         // 105
        Common_Record: "Record",                                     // 107
        Common_Clear: "Clear",                                       // 109
        Common_Ms: "ms",                                             // 121
        Common_Hz: "Hz",                                             // 125
        Profiles_Shortcuts: "Shortcuts",                             // 312
        Profiles_ShortcutsDescription: "Assign button combos to switch profiles from any controller.", // 313
        Profiles_AddShortcut: "Add Shortcut",                        // 314
        Profiles_ExternalControlTitle: "External Control",           // 3568
        Profiles_ExternalControlDescription: "A launcher or a script can switch profiles through Automation. A profile switched this way stays until the program releases it or you switch profiles yourself.", // 3569
        Profiles_OpenAutomation: "Open Automation",                  // 3575
        Profiles_Shortcut_When: "when",                              // 325
        Profiles_Shortcut_On: "on",                                  // 326
        Common_MoreCount_Format: "+{0}",                             // 349
        Dashboard_SlotCard_Configure: "Configure this controller",   // 385
        Pad_ScopeDevice: "Device",                                   // 387
        Pad_ResetSection_Format: "Reset {0}",                        // 2087
        Macro_RepeatMode: "Mode",                                    // 2687
        Profiles_Subtitle: "A profile is a full setup: its controllers, mappings and tuning.", // 3560
        Profiles_NoSlots: "No controllers",                          // 3577
        Profiles_DropToImport: "Drop to Import Profile",             // 3578
        Profiles_Starters: "Starter Profiles",                       // 3561
        Profiles_StartersHint: "Ready-made profiles for a whole genre. Pick one, assign any controller, and play.", // 3562
        Profiles_DropTile: "Drop a profile file here",               // 3579
        Profiles_DropTileFormats: "PadForge, reWASD, DS4Windows or DSX", // 3580
        Profiles_New: "New Profile",                                 // 3581
        Profiles_SaveAs: "Save As\u2026",                             // 3582
        Profiles_SaveHere: "Save Current Setup Here",                // 3583
        Profiles_Edit: "Edit\u2026",                                  // 3584
        Profiles_Load: "Load",                                       // 3585
        Profiles_BuiltIn: "Built-in",                                // 3586
        Profiles_Active: "Active",                                   // 3590
        Profiles_CardMore_Format: "More for {0}",                    // 3591
        Profiles_DeleteConfirmTitle_Format: "Delete {0}?",           // 3592
        Profiles_DeleteConfirmNoGames: "The profile is removed. This cannot be undone.", // 3594
        Profiles_SaveHereConfirm_Format: "Replace the setup saved in \u201c{0}\u201d with the current one? Its name and its games stay.", // 3595
        Profiles_SaveHereConfirm_Action: "Replace",                  // 3596
        ProfileDialog_ProfileName: "Name",                           // 3602
        ProfileDialog_PollingRate: "Polling Rate",                   // 3605
        ProfileDialog_SaveAsDescription: "Saves every controller\u2019s mappings and settings under one name. It loads by itself when one of its games is in front.", // 3608
        ProfileDialog_EditDescription: "A profile loads by itself when one of its games is in front.", // 3609
        ProfileDialog_NewDescription: "Starts with no controllers. It loads by itself when one of its games is in front.", // 3610
        ProfileDialog_MoreHint: "Polling rate while this profile is loaded", // 3614
        Profile_GameLook: "Wear the Game\u2019s Look",                 // 3615
        Profile_GameLook_Tip: "While this profile is active, PadForge shows the game\u2019s picture and colors. Your theme returns when another profile is active.", // 3616
        Profile_GameLook_GetPicture: "Get the Picture",              // 3618
        CopyFrom_Title: "Copy From",                                 // 3622
        Profiles_Export: "Export\u2026",                              // 4392
        Common_Close: "Close",                                       // 4674
        GetProfiles_Title: "Get Profiles",                           // 4948
        GetProfiles_File: "Import a File",                           // 4952
        Workshop_StatClean: "Clean",                                 // 5061
        Workshop_StatPartial: "Partial",                             // 5062
        Workshop_StatSkipped: "Skipped",                             // 5063
        ResetLabel_Profile: "Profile",                               // 5796
        Import_DialogTitle: "Import Profile",                        // 6493
        Import_Confirm: "Import",                                    // 6496
        Import_NeedsALook: "Needs a Look",                           // 6497
        Import_ImportedCleanly: "Imported Cleanly",                  // 6498
        Settings_PollingRateCustomBox: "Custom polling rate in hertz" // 7245
    });

    var NS = "http://www.w3.org/2000/svg";

    // The download line (DownloadLineGeometry, Shell.xaml 52), which Get
    // Profiles and the drop tile wear.
    var DOWNLOAD = "M12 4 v11 M7.5 11 L12 15.5 L16.5 11 M5 19.5 h14";

    // The tab Get Profiles and See All open Get Profiles on, their
    // CommandParameter (ProfilesPage.xaml 218 and 539).
    var STARTERS_TAB = "Starters";

    function h(tag, cls, text) { return S.h(tag, cls, text); }
    function el(tag, cls, text, parent) {
        var e = h(tag, cls, text);
        parent.appendChild(e);
        return e;
    }
    function fmt(f) { return S.format.apply(null, arguments); }
    function str(v) { return typeof v === "string" ? v : ""; }
    function button(cls, text) {
        var b = h("button", "ui-button " + cls, text);
        b.type = "button";
        return b;
    }
    function animationsOn() {
        return !(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }

    // Listeners that go together, taken off at once.
    function Bag() { this.offs = []; }
    Bag.prototype.listen = function (target, type, fn, options) {
        target.addEventListener(type, fn, options);
        this.offs.push(function () { target.removeEventListener(type, fn, options); });
    };
    Bag.prototype.close = function () {
        this.offs.forEach(function (off) { off(); });
        this.offs = [];
    };

    // The page's state: the Settings model the cards show, a card for each
    // of its ProfileItems in their order, and the listeners on the model.
    var page = { grid: null, settings: null, cards: [], follows: [], shown: false };

    // -- Running the cards' commands --

    // Whether the box offers a command of obj's ($commands, model/Graph.cs).
    function offers(obj, command) {
        return !!obj && Array.isArray(obj.$commands) && obj.$commands.indexOf(command) >= 0;
    }

    // Runs one of Settings's commands on the box, with a card's item as its
    // argument. The item goes as a mention of its $id (data/model.js).
    function run(command, item) {
        var s = page.settings, m = model();
        if (!m || !offers(s, command)) return;
        m.invoke(s, command, item);
    }

    // Whether the item is still one of the profiles.
    function listed(item) {
        var s = page.settings;
        return !!s && Array.isArray(s.ProfileItems) && s.ProfileItems.indexOf(item) >= 0;
    }

    // LoadProfileCommand (SettingsViewModel.cs 2546-2548) runs on a
    // profile that is not the active one, Default's card included, which
    // the command turns into a return to the default (2554-2560).
    function load(item) {
        if (item.IsActive === true) return;
        run("LoadProfileCommand", item);
    }

    // PadForge asks on the question card when a program presses Delete or
    // Save Current Setup Here (MainWindow.xaml.cs 7103 and 7148), Import
    // (7297-7298) or the Profile dialog's Save (ProfileDialog.xaml.cs 104)
    // in its window, with what the press would turn on that listens on the
    // network (Reach.Starts). The box draws no window, so a program has no
    // such button to press there (model/BoxAssistantCatalog.cs). It
    // imports a profile with a call of its own, import_profile, whose question
    // names the same (MainWindow.Assistant.cs 562-602), and
    // shell/automation.js draws that card.
    //
    // The shared confirm (Views/ConfirmDialog.xaml 9-23, .cs 56-65): the
    // question as its title, what happens under it, and Cancel first with
    // the first focus, so Enter and Esc both land on it. Both of the
    // page's confirms keep the action's danger look (ConfirmKind's
    // default, Destructive).
    function confirm(title, message, action) {
        return askConfirm({ title: title, subtitle: message, cancel: W.Common_Cancel, action: action });
    }

    // A line of PadForge's up to the end of its first sentence, where a
    // question mark or a full stop meets the space before the next one.
    function firstSentence(text) {
        var m = /^.*?[.?](?= )/.exec(text);
        return m ? m[0] : text;
    }

    // OnDeleteProfile (MainWindow.xaml.cs 7081-7105): the question names
    // the profile. The line under it is the one PadForge gives a profile
    // with no games. The auto-switch rule it names for one with games is
    // left out, since a box cannot see which game is in front on the PC.
    // Then DeleteProfileCommand on the card's item.
    function confirmDelete(item) {
        confirm(fmt(W.Profiles_DeleteConfirmTitle_Format, str(item.Name)),
            W.Profiles_DeleteConfirmNoGames,
            W.Common_Delete).then(function (yes) {
            if (yes && listed(item)) run("DeleteProfileCommand", item);
        });
    }

    // OnSaveSetupHere (MainWindow.xaml.cs 7133-7151): Save Current Setup
    // Here as the question, the profile named in the line under it, and
    // Replace. Then SaveSetupHereCommand on the card's item. The line keeps
    // its first sentence, cut where it ends: "Its name and its games stay."
    // is left out, since the page shows no profile's games. The box still
    // keeps them.
    function confirmSaveHere(item) {
        confirm(W.Profiles_SaveHere, fmt(firstSentence(W.Profiles_SaveHereConfirm_Format), str(item.Name)),
            W.Profiles_SaveHereConfirm_Action).then(function (yes) {
            if (yes && listed(item)) run("SaveSetupHereCommand", item);
        });
    }

    // -- The head (204-234) --

    // ProfilesHead, a FlexLinePanel with 12 between its parts and its
    // lines: the title over what a profile is, a block that gives way down
    // to 240 before the buttons leave its line, and the buttons at its top
    // edge.
    function head() {
        var row = h("div", "pr-head");
        var titles = el("div", "pr-titles", null, row);
        el("h1", "page-title", S.words.Profiles_Title, titles);
        el("div", "pr-subtitle", W.Profiles_Subtitle, titles);
        var buttons = el("div", "pr-head-buttons", null, row);
        // GetProfilesButton (217-224): the plain Button, 36 tall at the
        // least with 14 at its sides, its download line at 15 drawn 1.8
        // wide. GetProfilesCommand with "Starters" opens Get Profiles on
        // its Starters tab (SettingsViewModel.cs 2143-2146, MainWindow.xaml.cs
        // 7237-7270), which pages/profiles-get.js draws.
        var get = button("pr-get");
        get.appendChild(Icons.line(DOWNLOAD, 15, 1.8));
        get.appendChild(document.createTextNode(W.GetProfiles_Title));
        get.addEventListener("click", function () { run("GetProfilesCommand", STARTERS_TAB); });
        buttons.appendChild(get);
        // NewProfileButton (225-232): EmberPrimaryButton, 12 after Get
        // Profiles, with 14 at its sides and the plus at 14 drawn 2.2 wide.
        // NewProfileCommand asks for the profile dialog (SettingsViewModel.cs
        // 2537-2541, MainWindow.xaml.cs 7037).
        var add = button("ember-primary pr-new");
        add.appendChild(Icons.line("plus", 14, 2.2));
        add.appendChild(document.createTextNode(W.Profiles_New));
        add.addEventListener("click", function () { run("NewProfileCommand"); });
        buttons.appendChild(add);
        return row;
    }

    // -- The More menu --

    // A card's More opens its ContextMenu under itself (CardMore_Click,
    // ProfilesPage.xaml.cs 123-130), WPF-UI's menu by PadForge's implicit
    // style (App.xaml 1565-1567), with Placement Bottom, which the pad
    // kit's menus use too (pad-kit.js placePopup): the menu's top left at
    // the button's bottom left, above the button where the viewport has
    // no room under it, and moved inside the viewport at an edge it
    // passes. The popup is the menu with 30 around it for its shadow
    // (EffectThicknessDecorator.cs), which WPF leaves out when it lines
    // the menu up.
    //
    // As WPF's menu does: the focus goes to the menu itself with no item
    // current (ContextMenu.cs 510-530 and 592-622). Down then goes to the
    // first item and Up to the last (ContextMenu.cs 407-440), and Tab and
    // the arrows go round its enabled items (ContextMenu.xaml 41-43). Enter
    // runs the current item (MenuItem.cs 1915-1921). Space, Home and End do
    // nothing. The pointer over an enabled item makes it current, and
    // leaving it lets it go. Escape closes the menu (MenuBase.cs 438-455).
    // A press of the left or right button outside it closes it and goes no
    // further, since the menu holds the mouse (MenuBase.cs 151-180), and so
    // does a release out there of a press on the menu. The wheel scrolls
    // nothing under it while it is open, and it closes as the page's window
    // loses the focus (pad-kit.js, holdMouse). Closed, the focus goes back
    // to where it was.

    var SEPARATOR = {};
    var openMenu = null;   // { close } of the menu that is open
    var swallow = null;    // what ends the rest of the press that closed one

    function endSwallow() {
        if (!swallow) return;
        var done = swallow;
        swallow = null;
        done();
    }

    // The rest of a press that ends at a menu, taken as
    // BoxUI.restOfPress takes it. The release and click of a left press
    // that closed it reach nothing, since the press went to the menu
    // (MenuBase.cs 151-180) and a button clicks only on a release while its
    // own press holds it (ButtonBase.cs 413-471 and 477-497). The right
    // release that picks an item raises no context menu, as the item
    // handles it (MenuItem.cs 1489-1532). press is the event that began it,
    // and endSoon is for a mouse's release already under way. The rest of a
    // press outside is the kit's (pad-kit.js, holdMouse).
    function swallowRest(press, endSoon) {
        endSwallow();
        var b = press.button;
        swallow = UI.restOfPress(b === 0 ? "click" : b === 2 ? "contextmenu" : "auxclick", endSoon, press);
    }

    function contextMenu(anchor, items) {
        if (openMenu) openMenu.close();
        var bag = new Bag(), before = document.activeElement;
        var popup = h("div", "pr-menu-popup");
        var menu = el("div", "pr-menu", null, popup);
        menu.setAttribute("role", "menu");
        menu.tabIndex = -1;
        var entries = [], current = null;
        items.forEach(function (it) {
            if (it.hidden) return;
            if (it.separator) {
                el("div", "pr-menu-separator", null, menu).setAttribute("role", "separator");
                return;
            }
            var node = el("div", "pr-menu-item" + (it.danger ? " danger" : ""), null, menu);
            node.setAttribute("role", "menuitem");
            node.tabIndex = -1;
            el("span", null, it.words, node);
            if (!it.enabled) node.setAttribute("aria-disabled", "true");
            entries.push({ node: node, it: it });
        });
        document.body.appendChild(popup);

        global.BoxPadKit.placePopup(popup, anchor, "bottom", null, 30);
        if (animationsOn()) menu.classList.add("opening");

        function enabled() { return entries.filter(function (e) { return e.it.enabled; }); }

        function setCurrent(e) {
            if (current) current.node.classList.remove("current");
            current = e;
            if (e) {
                e.node.classList.add("current");
                e.node.focus({ preventScroll: true });
            } else {
                menu.focus({ preventScroll: true });
            }
        }

        function step(by) {
            var list = enabled();
            if (!list.length) return;
            var i = current ? list.indexOf(current) : -1;
            if (i < 0) setCurrent(by > 0 ? list[0] : list[list.length - 1]);
            else setCurrent(list[(i + by + list.length) % list.length]);
        }

        function runItem(e) {
            close();
            e.it.run();
        }

        function close() {
            if (openMenu !== api) return;
            openMenu = null;
            var had = popup.contains(document.activeElement);
            bag.close();
            letGo();
            popup.remove();
            anchor.setAttribute("aria-expanded", "false");
            if (had && before && before.isConnected && typeof before.focus === "function") before.focus({ preventScroll: true });
        }

        bag.listen(menu, "keydown", function (e) {
            switch (e.key) {
                case "ArrowDown": step(1); break;
                case "ArrowUp": step(-1); break;
                case "Tab": step(e.shiftKey ? -1 : 1); break;
                case "Enter": if (current) runItem(current); break;
                case "Escape": close(); break;
                case " ": case "Home": case "End": case "ArrowLeft": case "ArrowRight": case "PageUp": case "PageDown": break;
                default: return;
            }
            e.preventDefault();
            e.stopPropagation();
        });
        // A right press inside the menu, released on an enabled item, runs
        // it, and the rest of the press then reaches nothing. WPF clicks an
        // item on the right button's release only inside a ContextMenu
        // (MenuItem.cs 1455-1463 and 1496-1513, InsideContextMenu
        // 2225-2240, which ContextMenu.cs 473 sets). Each menu drawn here
        // stands for a PadForge ContextMenu whose items open no submenu, so
        // every item takes the right button. WPF opens a context menu on
        // the right button's release (PopupControlService.cs 190-210), so
        // the release of the press that opened this menu runs nothing,
        // where a browser can raise contextmenu on the press. A context
        // menu asked for inside the menu, by the right button, Shift+F10 or
        // the Menu key, opens none: its items have none of their own
        // (PopupControlService.cs 213-247). A press anywhere on the menu,
        // by any button, moves no focus: an item takes the keyboard as the
        // pointer enters it (setCurrent), and a Separator, disabled from
        // the start (Separator.cs 23), takes none.
        var rightDown = false;
        entries.forEach(function (e) {
            bag.listen(e.node, "mouseenter", function () { if (e.it.enabled) setCurrent(e); });
            bag.listen(e.node, "mouseleave", function () { if (current === e) setCurrent(null); });
            bag.listen(e.node, "click", function () { if (e.it.enabled) runItem(e); });
            bag.listen(e.node, "mouseup", function (ev) {
                if (ev.button !== 2 || !rightDown) return;
                rightDown = false;
                if (!e.it.enabled) return;
                swallowRest(ev, true);
                runItem(e);
            });
        });
        bag.listen(menu, "mousedown", function (ev) {
            ev.preventDefault();
            if (ev.button === 2) rightDown = true;
        });
        bag.listen(popup, "contextmenu", function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
        });
        var letGo = global.BoxPadKit.holdMouse(menu, close);

        var api = { close: close };
        openMenu = api;
        anchor.setAttribute("aria-expanded", "true");
        menu.focus({ preventScroll: true });
        return api;
    }

    // The menu of a card's More (369-388), on the card's own profile:
    // Edit, Save As, Save Current Setup Here and Export, then a separator
    // and Delete in the danger ink. Export shows on every card, and the
    // others by their gates on the item. Each runs its command on the item
    // (ProfileMenu_Click, ProfilesPage.xaml.cs 133-147), and Save Here and
    // Delete ask first (MainWindow.xaml.cs 7081-7151). On the box, Export
    // is the call ExportProfile, which hands the page the file
    // (model/PageRoot.Profiles.cs).
    function menuItems(item) {
        var edit = item.CanEdit === true;
        return [
            { words: W.Profiles_Edit, hidden: !edit, enabled: offers(page.settings, "EditProfileCommand"),
                run: function () { run("EditProfileCommand", item); } },
            { words: W.Profiles_SaveAs, hidden: item.ShowsSaveAs !== true, enabled: offers(page.settings, "SaveAsProfileCommand"),
                run: function () { run("SaveAsProfileCommand", item); } },
            { words: W.Profiles_SaveHere, hidden: item.ShowsSaveHere !== true, enabled: offers(page.settings, "SaveSetupHereCommand"),
                run: function () { confirmSaveHere(item); } },
            { words: W.Profiles_Export, enabled: offers(page.settings, "ExportProfile"),
                run: function () { run("ExportProfile", item); } },
            { separator: true, hidden: !edit },
            { words: W.Common_Delete, danger: true, hidden: !edit, enabled: offers(page.settings, "DeleteProfileCommand"),
                run: function () { confirmDelete(item); } }
        ];
    }

    // The three dots of More (365-367), 16 by 4.
    function dots() {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", "16");
        s.setAttribute("height", "4");
        s.setAttribute("viewBox", "0 0 18 4");
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", "M0,2 a2,2 0 1 0 4,0 a2,2 0 1 0 -4,0 M7,2 a2,2 0 1 0 4,0 a2,2 0 1 0 -4,0 M14,2 a2,2 0 1 0 4,0 a2,2 0 1 0 -4,0");
        p.setAttribute("fill", "currentColor");
        s.appendChild(p);
        return s;
    }

    // -- A profile's card (308-505) --

    // StillRowPanel (Controls/StillRowPanel.cs): pictures 186 wide while
    // they all fit, narrower down to 96, past that as many as fit at 96,
    // 10 apart, each 126 tall for 186 wide. The row leaves 170 of what it
    // is given to the name and the count beside it (Reserve, 419).
    var STILL_FULL = 186, STILL_LEAST = 96, STILL_GAP = 10, STILL_RESERVE = 170, STILL_SHAPE = 126 / 186;

    // Plan (StillRowPanel.cs 92-102): how many of count pictures a room
    // shows, and how wide each is.
    function plan(room, count) {
        if (count <= 0) return { shown: 0, width: 0 };
        room = Math.max(0, room);
        var each = (room - STILL_GAP * (count - 1)) / count;
        if (each >= STILL_LEAST) return { shown: count, width: Math.min(STILL_FULL, each) };
        var shown = Math.min(count, Math.floor((room + STILL_GAP) / (STILL_LEAST + STILL_GAP)));
        if (shown <= 0) return { shown: 0, width: 0 };
        return { shown: shown, width: Math.min(STILL_FULL, (room - STILL_GAP * (shown - 1)) / shown) };
    }

    // The icon key of a controller type, which the box sends by its name.
    function typeKey(type) { return S.typeOf(typeof type === "string" ? type : ""); }

    // -- The controllers' pictures --

    // Which picture a controller shows: PictureOf (InputService.cs
    // 4361-4380), as RefreshProfilePictures asks it for each controller of
    // each card (4413-4423). While the pad page shows the 3D view it is the
    // still of the 3D model StillFor names (Common/StagePictures.cs
    // 141-146), in the finish the controller's own store names, and in the
    // 2D view, or where the model cannot be drawn, the 2D art. An Xbox and
    // a PlayStation controller always have a body, a Nintendo and an
    // Extended one only with art of its own, and the other types none
    // (HasBody, 130-135). The page draws the still, as Home and Devices do.
    // The box makes the 2D art in either view and sends its address as
    // Picture, null for a type with no body.
    var noModel = {}, noArt = {};
    var made = new Set();

    function pictureOf(ctl) {
        var models = global.BoxModel3D, type = str(ctl.Type), art = str(ctl.Picture);
        if (!(page.settings && page.settings.Use2DControllerView === true) && models && models.supported()) {
            var folders = models.assetFolders(ctl.PresetId, type);
            if (type === "Xbox" || type === "PlayStation" || ((type === "Nintendo" || type === "Extended") && folders.dedicated)) {
                var key = models.colorwayKey(folders.name3D, ctl.Finishes);
                // The colorways' list, which names the bundle, is on its way.
                if (key === null) return { kind: "wait", key: "" };
                if (!noModel[key]) return { kind: "3d", key: key };
            }
        }
        return art && !noArt[art] ? { kind: "2d", key: art } : null;
    }

    // Draws a controller's picture in its room. The type's symbol shows
    // while there is no picture and none is on its way (HasPicture,
    // SettingsViewModel.cs 2890-2893). A picture that arrives in an empty
    // room fades in (Appear.When, ProfilesPage.xaml 94), and one made since
    // the page loaded shows at once. None is asked for while another page
    // shows (IsProfilesPageVisible, InputService.cs 4395-4405).
    function drawPicture(s) {
        if (!page.shown) return;
        var choice = pictureOf(s.ctl), id = choice ? choice.kind + "|" + choice.key : null;
        s.symbol.hidden = !!choice;
        if (s.picture && s.picture.id === id) return;
        dropPicture(s);
        if (!choice || choice.kind === "wait") return;
        var p = s.picture = { id: id, el: h("img", "pr-picture"), dropped: false };
        var fresh = !made.has(id);
        p.el.alt = "";
        p.el.draggable = false;
        // Hidden until it is drawn, so it never shows half made.
        if (fresh) p.el.style.visibility = "hidden";
        s.stage.appendChild(p.el);
        function show(url) {
            if (p.dropped) return;
            p.el.src = url;
            p.el.decode().then(function () {
                if (p.dropped) return;
                made.add(id);
                if (!fresh) return;
                p.el.style.visibility = "";
                // Appear (Controls/Appear.cs 31-46): from clear over 200 ms
                // on QuadraticEase's ease out. Not with motion reduced.
                if (p.el.isConnected && !global.matchMedia("(prefers-reduced-motion: reduce)").matches)
                    p.el.animate([{ opacity: 0 }], { duration: 200, easing: "cubic-bezier(0.3333, 0.6667, 0.6667, 1)" });
            }, failed);
        }
        function failed() {
            if (p.dropped) return;
            (choice.kind === "3d" ? noModel : noArt)[choice.key] = true;
            drawPicture(s);
        }
        if (choice.kind === "3d") global.BoxModel3D.still(choice.key, function (made3D) { show(made3D.url); }, failed);
        else show(choice.key);
    }

    function dropPicture(s) {
        if (!s.picture) return;
        s.picture.dropped = true;
        s.picture.el.remove();
        s.picture = null;
    }

    function drawPictures() {
        page.cards.forEach(function (c) { c.stills.forEach(drawPicture); });
    }

    // One controller of the profile (ProfileStill, 66-157): a stage with
    // its floor light and its cool light, then its picture, fit whole in a
    // room of 8 by 6 from the stage's edge, or the type's symbol at 64 at
    // the most, kept 6 inside that room (94-110). Under the stage, 6 down
    // and centered, the type's symbol on its tile of 20, the type's name,
    // which trims, and the number, which does not (125-143). On the active
    // profile's card the stage is lit and opens the controller's page
    // (116-121, 145-156).
    function still(c, ctl) {
        var s = { ctl: ctl, picture: null, off: null };
        var node = s.el = h("div", "pr-still");
        node.setAttribute("role", "listitem");
        var box = s.box = el("div", "pr-stage-box", null, node);
        var stage = s.stage = el("div", "pr-stage", null, box);
        el("div", "pr-floor", null, stage);
        el("div", "pr-cool", null, stage);
        s.symbol = el("div", "pr-symbol", null, stage);
        // Left to right in any language (ProfilesPage.xaml 94).
        s.symbol.dir = "ltr";
        // Open (116-121): a ClickBorder over the stage, corners 10, Tab's
        // stop after the card's foot, named by the type and number, and
        // tipped Configure this controller. A click or Enter or Space
        // raises ControllerOpenRequested with the slot, which opens its
        // page as its Home card does (ProfilesPage.xaml.cs 152-158,
        // MainWindow.xaml.cs 2526-2532), taking the focus when a key
        // opened it.
        if (c.item.IsActive === true) {
            var open = el("div", "pr-open", null, box);
            open.tabIndex = 0;
            open.setAttribute("role", "button");
            open.setAttribute("aria-label", str(ctl.SpokenName));
            open.title = W.Dashboard_SlotCard_Configure;
            open.setAttribute("data-focus-key", "still-" + ctl.Slot);
            var go = function (fromKey) {
                if (typeof ctl.Slot === "number" && ctl.Slot >= 0) S.go("#/pad/" + (ctl.Slot + 1), fromKey);
            };
            open.addEventListener("click", function () { go(false); });
            open.addEventListener("keydown", function (e) {
                if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    go(true);
                }
            });
        }
        var label = el("div", "pr-still-label", null, node);
        var tile = el("span", "pr-tile", null, label);
        tile.appendChild(Icons.type(typeKey(ctl.Type), 12));
        var name = el("span", "pr-type-name", str(ctl.TypeName), label);
        name.title = str(ctl.TypeName);
        el("span", "pr-number", str(ctl.Number), label);
        var m = model();
        if (m && ctl.$id !== undefined) s.off = m.on(ctl, "Picture", function () { drawPicture(s); });
        drawPicture(s);
        return s;
    }

    function dropStill(s) {
        if (s.off) s.off();
        s.off = null;
        dropPicture(s);
    }

    // Sizes the shown pictures to the plan, each stage as tall as its
    // width gives (StillRowPanel.cs 110-131), and the symbol in it.
    function sizeStill(s, width) {
        var height = Math.round(width * STILL_SHAPE);
        s.el.style.width = width + "px";
        s.box.style.height = height + "px";
        var side = Math.max(0, Math.min(64, width - 30, height - 26));
        if (s.side === side) return;
        s.side = side;
        s.symbol.textContent = "";
        if (side > 0) s.symbol.appendChild(Icons.type(typeKey(s.ctl.Type), side));
    }

    // Lays a card's row of pictures out for the room the card gives it: a
    // DockPanel docks More, then the count, then the row at its end, each
    // measured in what the ones before it left (CardRows, 354-422). The
    // count shows how many the row left out, so the room depends on the
    // count, which depends on the room: the layout runs until the two
    // agree, as WPF measures again when the count changes.
    function layoutCard(c) {
        var count = c.stills.length;
        var inner = c.rows.clientWidth;
        if (!inner) return;
        var more = c.more.offsetWidth + 6;
        var result = plan(0, 0);
        for (var pass = 0; pass < 3; pass++) {
            var counted = c.count.hidden ? 0 : c.count.offsetWidth + 8;
            result = count ? plan(inner - more - counted - 18 - STILL_RESERVE, count) : plan(0, 0);
            var hidden = count - result.shown;
            var text = hidden > 0 ? fmt(W.Common_MoreCount_Format, hidden) : "";
            if (c.count.textContent === text && c.count.hidden === (hidden === 0)) break;
            c.count.textContent = text;
            c.count.hidden = hidden === 0;
        }
        c.stills.forEach(function (s, i) {
            var shown = i < result.shown;
            s.el.hidden = !shown;
            if (shown) sizeStill(s, result.width);
        });
        c.row.hidden = result.shown === 0;
    }

    // Builds the card's row of pictures again for its item's controllers,
    // keeping the focus on the same controller's stage when it had it.
    function fillStills(c) {
        var key = focusKey(c.row);
        c.stills.forEach(dropStill);
        c.row.textContent = "";
        var list = Array.isArray(c.item.Controllers) ? c.item.Controllers : [];
        c.stills = list.filter(function (ctl) { return ctl && typeof ctl === "object"; }).map(function (ctl) {
            var s = still(c, ctl);
            c.row.appendChild(s.el);
            return s;
        });
        layoutCard(c);
        refocus(c.row, key);
    }

    function focusKey(within) {
        var a = document.activeElement;
        return a && within.contains(a) ? a.getAttribute("data-focus-key") : null;
    }

    function refocus(within, key) {
        if (!key) return;
        var target = within.querySelector('[data-focus-key="' + key + '"]');
        if (target) target.focus({ preventScroll: true });
    }

    function card(item) {
        var c = { item: item, stills: [], offs: [], active: null };
        var node = c.el = h("div", "pr-card");
        node.setAttribute("role", "listitem");
        // ActiveWash (335-343): a warm light from the card's upper corner
        // while the profile is the active one. The light around the card
        // (ActiveLight, 333-334) and its ember edge (314-326) are the
        // card's own (profiles.css).
        el("div", "pr-wash", null, node);

        // CardRows (354): 20 at the start, 18 over, 12 at the end and 14
        // under, the name's block first, then the pictures, the count and
        // More, which the keyboard reaches in that order.
        var rows = c.rows = el("div", "pr-card-rows", null, node);
        var main = el("div", "pr-card-main", null, rows);

        // The name, with Built-in after it on Default (437-445). The line
        // is as wide as the two, and the name trims, its whole text in its
        // tooltip.
        var nameLine = el("div", "pr-name-line", null, main);
        c.name = el("span", "pr-name", null, nameLine);
        c.builtIn = el("span", "pr-tag", W.Profiles_BuiltIn, nameLine);

        // The game line (447-475), No game set or the games that load the
        // profile, is left out, since the box does not switch profiles by
        // the game in front.

        // No controllers (479-482), where a profile with some shows them at
        // the card's end.
        c.noSlots = el("div", "pr-no-slots", null, main);
        el("span", null, W.Profiles_NoSlots, c.noSlots);

        // The foot (486-500), 14 under the rest and 32 tall at the least:
        // Active with the flame on the active card, Load on the others.
        el("div", "pr-fill", null, main);
        var foot = el("div", "pr-foot", null, main);
        c.activeMark = el("div", "pr-active", null, foot);
        c.activeMark.appendChild(Icons.flame(16, "lit"));
        el("span", null, W.Profiles_Active, c.activeMark);
        c.load = button("pr-load", W.Profiles_Load);
        c.load.setAttribute("data-focus-key", "load");
        c.load.addEventListener("click", function () { load(item); });
        foot.appendChild(c.load);

        // The row of pictures (414-422), 18 after the name's block, then
        // the count of those it had no room for (392-410), at the
        // pictures' middle.
        c.row = el("div", "pr-stills", null, rows);
        c.row.setAttribute("role", "list");
        c.count = el("span", "pr-more-count", null, rows);
        c.count.hidden = true;

        // More (355-389): CardIconButton, tipped More and named for the
        // profile, at the end's foot, which opens the card's menu.
        c.more = button("quiet-reset pr-more");
        c.more.title = W.Common_More;
        c.more.setAttribute("aria-haspopup", "menu");
        c.more.setAttribute("aria-expanded", "false");
        c.more.setAttribute("data-focus-key", "more");
        c.more.appendChild(dots());
        c.more.addEventListener("click", function () { contextMenu(c.more, menuItems(item)); });
        rows.appendChild(c.more);

        // A double click on the card loads its profile, as Load does, and
        // a button's own press goes no further (ProfileCard_MouseLeftButtonDown,
        // ProfilesPage.xaml.cs 111-118).
        node.addEventListener("mousedown", function (e) {
            if (e.button !== 0 || e.detail !== 2 || e.target.closest("button")) return;
            if (item.IsActive === true || !offers(page.settings, "LoadProfileCommand")) return;
            e.preventDefault();
            load(item);
        });

        var m = model();
        if (m && item.$id !== undefined) {
            c.offs.push(m.on(item, "*", function (value, prop) { update(c, prop); }));
        }
        update(c, null);
        return c;
    }

    // Shows the item's members on its card. A change of the controllers
    // or of the profile's being active builds the pictures again.
    function update(c, prop) {
        var item = c.item, node = c.el;
        var active = item.IsActive === true;
        node.classList.toggle("active", active);

        var name = str(item.Name);
        c.name.textContent = name;
        c.name.title = name;
        c.builtIn.hidden = item.IsDefault !== true;

        c.noSlots.hidden = item.HasNoSlots !== true;

        var key = focusKey(node);
        c.activeMark.hidden = !active;
        c.load.hidden = item.ShowsLoad !== true;

        c.more.setAttribute("aria-label", fmt(W.Profiles_CardMore_Format, name));

        if (prop === null || prop === "Controllers" || c.active !== active) {
            c.active = active;
            fillStills(c);
        } else {
            layoutCard(c);
        }
        if (key && !node.contains(document.activeElement)) refocus(node, key);
    }

    function dropCard(c) {
        c.offs.forEach(function (off) { off(); });
        c.offs = [];
        c.stills.forEach(dropStill);
        c.el.remove();
    }

    // -- The profile's dialog --

    // ProfileDialog (Views/ProfileDialog.xaml and .xaml.cs), the window New
    // Profile, Save As and Edit open over the main window
    // (MainWindow.xaml.cs 7037, 7060 and 7494). Settings.ProfileDialog is
    // the open dialog or null, with its title, the line under it and what
    // its controls held when it opened (model/Profiles.cs). What the page
    // changes in it stays here until Save, which sends all of it at once
    // (model/PageRoot.Profiles.cs 42-68). The game's look is the one part
    // that goes to the box as it is switched, since the box gets the
    // picture and the dialog says how that goes. The box closes the dialog
    // by setting Settings.ProfileDialog to null. A new graph brings a new dialog object, so after a reconnect
    // the dialog is built again from the box's values, and what was typed
    // since it opened is gone. The dialog shows over any page, as the
    // window opens over the whole main window, so the page follows it from
    // the time it loads.
    //
    // Left out: the custom rate box's clear button (wpfui NumberBox.xaml
    // 110-126).
    //
    // Left out, since a box cannot see the PC's programs: Games That Load
    // It (41-53), the games whose program in front on the PC loads the
    // profile, with its chips, Add a Running Game and Browse. Save sends
    // the games the dialog opened with, so the profile keeps them.

    var dlg = null;          // the open dialog's view
    var dlgSettings = null;  // the Settings model it hangs from
    var dlgFollows = [];
    var kitWait = false;

    // string.IsNullOrWhiteSpace, which Save asks of the name (428-434):
    // every character white space as Char.IsWhiteSpace counts it.
    function blank(text) {
        for (var i = 0; i < text.length; i++) {
            var c = text.charCodeAt(i);
            if (!(c === 32 || (c >= 9 && c <= 13) || c === 133 || c === 160 || c === 5760 ||
                (c >= 8192 && c <= 8202) || c === 8232 || c === 8233 || c === 8239 || c === 8287 || c === 12288)) return false;
        }
        return true;
    }

    function strokeGlyph(d, size, width) {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", String(size));
        s.setAttribute("height", String(size));
        s.setAttribute("viewBox", "0 0 " + size + " " + size);
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d);
        p.setAttribute("fill", "none");
        p.setAttribute("stroke", "currentColor");
        p.setAttribute("stroke-width", String(width));
        p.setAttribute("stroke-linecap", "round");
        p.setAttribute("stroke-linejoin", "round");
        s.appendChild(p);
        return s;
    }

    // SaveButton_Click on the box with what the dialog holds now. Save
    // keeps the dialog open with the focus in the name when the name is
    // blank (428-434), and the box closes it otherwise. While a game's look
    // is made Save is off (ProfileDialog.xaml.cs 398), and Enter with it.
    function saveDialog(v) {
        if (dlg !== v || v.obj.SaveButtonIsEnabled === false) return;
        var m = model(), held = v.number.boxNumber ? v.number.boxNumber.value : null;
        if (m && offers(v.obj, "SaveButton_Click")) {
            m.invoke(v.obj, "SaveButton_Click", {
                NameBoxText: v.name.value,
                ExecutablePaths: v.staged.slice(),
                PollingRateBoxSelectedIndex: v.select.selectedIndex,
                PollingCustomBoxText: v.input.value,
                CustomPollingHz: typeof held === "number" && isFinite(held) ? held : null
            });
        }
        if (blank(v.name.value)) v.name.focus();
    }

    // Cancel, and Escape, since Cancel is IsCancel (20-21).
    function cancelDialog(v) {
        if (dlg !== v) return;
        var m = model();
        if (m && offers(v.obj, "Cancel")) m.invoke(v.obj, "Cancel");
    }

    // PressLandedOnSomethingClickable (Views/DialogWindow.cs 111-127): a
    // press stays with what it lands on when that is a ButtonBase (a
    // button, a check box, a switch, or a label, which hands its press to
    // its control as a CheckBox's words are the CheckBox), a TextBoxBase, a
    // Selector (a list and its rows, a tab strip), a ScrollBar or its
    // Thumb, a ComboBox, a Slider, a MenuItem, a ScrollViewer other than
    // the body's own (PART_BodyScroll), or anything that shows the hand
    // (118-123). A press a control marks handled never reaches the drag,
    // which a plain handler starts (61-65): here a control whose mousedown
    // stops before the layer.
    var CLICKABLE = "button, input, select, textarea, label, a[href], [contenteditable], [role=button], [role=checkbox], [role=radio], " +
        "[role=switch], [role=listbox], [role=option], [role=tablist], [role=tab], [role=scrollbar], [role=slider], [role=menuitem], " +
        ".ui-scrollbar, .ui-combo, [data-ui=NumberBox]";
    function pressable(target, frame, scroller) {
        for (var n = target; n && n !== frame; n = n.parentNode) {
            if (n.nodeType !== 1) continue;
            if (n.matches(CLICKABLE)) return true;
            if (n !== scroller && n.getAttribute("data-ui") === "ScrollViewer") return true;
            if (getComputedStyle(n).cursor === "pointer") return true;
        }
        return false;
    }

    // CenterOwner (DialogWindow.cs 56) puts the dialog in the middle of the
    // window, here the browser's, and the dialog keeps its top as its
    // height changes. It is as tall as its content up to the window's
    // height less 64, past which the body scrolls (147-152). The page also
    // keeps the dialog inside the browser's window, which has no screen
    // around it to drag the dialog onto.
    function placeDialog(v, center) {
        var f = v.frame, vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        var cap = vh - 64;
        f.style.maxHeight = cap > 200 ? cap + "px" : "none";
        var w = f.offsetWidth, tall = f.offsetHeight;
        if (center) {
            v.left = (vw - w) / 2;
            v.top = (vh - tall) / 2;
        }
        v.left = Math.max(0, Math.min(v.left, vw - w));
        v.top = Math.max(0, Math.min(v.top, vh - tall));
        f.style.left = Math.round(v.left) + "px";
        f.style.top = Math.round(v.top) + "px";
    }

    // The keyboard's stops in the dialog, in order.
    function tabStops(frame) {
        return Array.prototype.filter.call(frame.querySelectorAll("button, input, select, textarea, a[href], [tabindex]"), function (x) {
            return x.tabIndex >= 0 && !x.disabled && x.getClientRects().length > 0;
        });
    }

    // A window's Tab goes round its stops (KeyboardNavigation's Cycle):
    // past the last to the first, and back.
    function cycleTab(v, e) {
        var stops = tabStops(v.frame);
        e.preventDefault();
        if (!stops.length) return;
        var at = document.activeElement, i = stops.indexOf(at);
        if (i < 0) {
            (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
            return;
        }
        stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    }

    // Enter goes to the default button, Save in the profile's dialog,
    // unless the element it lands on takes it first, as WPF gives it to the
    // default button only when nothing handled it (AccessKeyManager.cs
    // 194-200 and 301-323): a button clicks itself (ButtonBase.cs 27 and
    // 620-633), and an open list takes its highlighted item (ComboBox.cs
    // 1383-1389). A closed list, the name and the custom rate's box leave
    // Enter alone, and the NumberBox reads its text only when Enter comes up
    // (wpfui NumberBox.cs 280-302), after Save has read it. A text box that
    // takes Enter as a new line, marked data-accepts-return, keeps it, as
    // its EnterBreak command takes the key when AcceptsReturn is on
    // (TextEditorTyping.cs 1012-1043). A dialog with no
    // default button, v.enter null, does nothing on Enter. Escape goes to
    // the dialog's cancel when nothing took it: an open list closes on it
    // instead (1375-1381).
    //
    // A layer put on the page after the window, such as the icon picker or
    // a list's popup, keeps its keys: a WPF Popup is a window of its own
    // (Popup.cs 3326-3352), and Enter and Escape look for
    // their buttons in the source of the element that has the focus
    // (AccessKeyManager.cs 429 and 439-457).
    function overWindow(v, t) {
        var n = t;
        while (n && n.parentNode !== document.body) n = n.parentNode;
        return !!n && n !== v.layer && (v.layer.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    }
    function dialogKeys(v) {
        v.src.listen(document, "keydown", function (e) {
            if (!v.live || e.isComposing || v.layer.hasAttribute("inert") || overWindow(v, e.target)) return;
            if (!v.layer.contains(e.target)) {
                // A window beside the page has no claim on a key pressed
                // while the focus is on the page or in another window
                // (mountBeside).
                if (v.beside) return;
                // The focus is on no element in the dialog: the key is the
                // dialog's own, at its root.
                e.preventDefault();
                e.stopPropagation();
                v.frame.focus({ preventScroll: true });
                if (e.key === "Escape") v.cancel();
                else if (e.key === "Enter" && v.enter) v.enter();
                else if (e.key === "Tab") cycleTab(v, e);
                return;
            }
            if (e.key !== "Enter" || !v.enter) return;
            var t = e.target, list = t.closest(".ui-combo");
            if (list ? list.classList.contains("open") : t.closest("button, [role=button], a[href], [data-accepts-return]")) return;
            e.preventDefault();
            e.stopPropagation();
            v.enter();
        }, true);
        // The window under the dialog takes no key from it.
        v.src.listen(v.layer, "keydown", function (e) {
            e.stopPropagation();
            if (!v.live || e.defaultPrevented || e.isComposing) return;
            if (e.key === "Escape") {
                e.preventDefault();
                v.cancel();
            } else if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {
                cycleTab(v, e);
            }
        });
    }

    // What takes the keyboard on a right press in a dialog: a text box and
    // a ComboBox (dialogPointer).
    var TAKES_RIGHT_PRESS = 'input:not([type]), input[type="text"], input[type="search"], input[type="number"], input[type="password"], textarea, .ui-combo';

    // DialogWindow's move (DialogWindow.cs 57-65): a press on any part of
    // the dialog that takes no click drags it, and leaves the focus where
    // it was. The window under it takes no press while it is open.
    function dialogPointer(v) {
        v.src.listen(v.layer, "mousedown", function (e) {
            if (!v.frame.contains(e.target)) {
                e.preventDefault();
                return;
            }
            // A right press inside moves the keyboard only to a text box or
            // a ComboBox, which take it on any button (TextEditorMouse.cs
            // 179-193, ComboBox.cs 48 and 1687-1697). A button takes it on
            // the left button only (ButtonBase.cs 413-422), DialogWindow
            // moves nothing on a right press, and a list's row takes it by
            // its own handler (cfPointer).
            if (e.button === 2) {
                if (!e.target.closest(TAKES_RIGHT_PRESS)) e.preventDefault();
                return;
            }
            if (e.button !== 0 || pressable(e.target, v.frame, v.body)) return;
            e.preventDefault();
            // DragMove (Window.cs 244-253) runs the system's move loop, which
            // holds the mouse: nothing in the window sees the pointer move
            // until the release, which the loop keeps for itself. So the
            // drag takes every move at the window, ahead of everything else.
            // A press that a control took without marking it handled, such
            // as the color plate's (ColorPickerControl.xaml.cs 103-108),
            // keeps the color at the press point. In PadForge the loop's end
            // takes the plate's capture away (HwndMouseInputProvider.cs
            // 720-735), and the plate's drag ends on the next move with the
            // button up (110-119). The page lets the release through, so the
            // plate's pointerup ends it at once, with the same color.
            var x0 = e.clientX, y0 = e.clientY, left = v.left, top = v.top;
            function hold(ev) { ev.stopImmediatePropagation(); }
            function move(ev) {
                ev.stopImmediatePropagation();
                v.left = left + ev.clientX - x0;
                v.top = top + ev.clientY - y0;
                placeDialog(v, false);
            }
            function up() {
                global.removeEventListener("pointermove", hold, true);
                global.removeEventListener("mousemove", move, true);
                global.removeEventListener("mouseup", up, true);
                v.drop = null;
            }
            global.addEventListener("pointermove", hold, true);
            global.addEventListener("mousemove", move, true);
            global.addEventListener("mouseup", up, true);
            v.drop = up;
        });
        v.src.listen(v.layer, "contextmenu", function (e) {
            if (!v.frame.contains(e.target)) e.preventDefault();
        });
    }

    // A MoreRow in the DialogMoreRow style, which ProfileDialog.xaml 85-87
    // and ShiftActivatorDialog.xaml 208-210 use: a line that names its
    // header and its hint and opens what it holds, site, under itself.
    // o.id names site, o.expanded opens it at the start, and the returned
    // expand and hint change it later.
    function moreRow(parent, o) {
        var more = el("div", "pr-dlg-more", null, parent);
        var toggle = el("button", "pr-dlg-more-toggle", null, more);
        toggle.type = "button";
        toggle.setAttribute("aria-label", o.header);
        toggle.appendChild(strokeGlyph("M 3.5,5.25 L 7,8.75 L 10.5,5.25", 14, 1.2));
        el("span", "pr-dlg-more-header", o.header, toggle);
        var hintLine = el("span", "pr-dlg-more-hint", null, toggle);
        var site = el("div", "pr-dlg-more-site", null, more);
        site.id = o.id;
        toggle.setAttribute("aria-controls", site.id);
        function expand(open) {
            more.classList.toggle("expanded", open);
            toggle.setAttribute("aria-expanded", open ? "true" : "false");
            site.hidden = !open;
        }
        function hint(text) {
            hintLine.textContent = text;
            toggle.setAttribute("aria-description", text);
        }
        hint(o.hint);
        expand(o.expanded === true);
        toggle.addEventListener("click", function () { expand(!more.classList.contains("expanded")); });
        return { node: more, toggle: toggle, site: site, expand: expand, hint: hint };
    }

    // A Steam profile's look (55-78), for a profile that knows its game: a
    // row 44 tall at the least with the label, the switch and its reset, and
    // under it the line that says how the picture goes, with the button that
    // gets it (ShowLookState, ProfileDialog.xaml.cs 364-371). The box
    // switches it and tells the dialog what came of it.
    function gameLook(v, Kit) {
        var obj = v.obj, src = v.src;
        var panel = h("div", "pr-look");
        var row = Kit.settingRow({ minHeight: 44 });
        var label = h("div", "pr-dlg-label", W.Profile_GameLook);
        label.title = W.Profile_GameLook_Tip;
        // ResetGameLook_Click (Views/DialogSettingResets.cs 52): no look.
        var reset = button("quiet-reset");
        reset.setAttribute("data-ui", "SettingResetButton");
        reset.setAttribute("data-setting-label", W.Profile_GameLook);
        reset.addEventListener("click", function () { src.set(obj, "GameLookSwitchIsChecked", false); });
        row.add(label, Kit.switchCheck(src, obj, "GameLookSwitchIsChecked", W.Profile_GameLook, W.Profile_GameLook_Tip), reset);
        panel.appendChild(row);

        var line = el("div", "pr-look-line", null, panel);
        var note = el("div", "pr-look-note", null, line);
        note.setAttribute("aria-live", "polite");
        var get = Kit.commandButton(src, button("pr-look-get", W.Profile_GameLook_GetPicture), obj, "GameLookGet_Click");
        line.appendChild(get);
        function shown() {
            panel.hidden = obj.GameLookPanelVisible !== true;
            line.hidden = obj.GameLookLineVisible !== true;
            note.textContent = str(obj.GameLookStatusText);
            get.hidden = obj.GameLookGetButtonVisible !== true;
        }
        shown();
        src.watch(obj, ["GameLookPanelVisible", "GameLookLineVisible", "GameLookStatusText", "GameLookGetButtonVisible"], shown);
        return panel;
    }

    // The body (33-114) in its order: the name, the game's look, then More
    // with the polling rate under it.
    function dialogBody(v, Kit) {
        var obj = v.obj, src = v.src;
        var stack = h("div", "pr-dlg-stack");

        // The name (34-39): a row 44 tall at the least, the label and the
        // name's box, which takes the rest of the row.
        var nameRow = Kit.settingRow({ minHeight: 44 });
        var name = v.name = Kit.keyboardRing(src, h("input", "text-box pr-dlg-name"));
        name.type = "text";
        name.spellcheck = false;
        name.autocomplete = "off";
        name.setAttribute("data-fills", "");
        name.setAttribute("aria-label", W.ProfileDialog_ProfileName);
        name.value = str(obj.NameBoxText);
        nameRow.add(h("div", "pr-dlg-label", W.ProfileDialog_ProfileName), name);
        stack.appendChild(nameRow);

        // The games the dialog opened with, which Save sends back
        // unchanged. Games That Load It is left out (see above).
        v.staged = (Array.isArray(obj.ExecutablePaths) ? obj.ExecutablePaths : []).filter(function (p) { return typeof p === "string"; });

        stack.appendChild(gameLook(v, Kit));

        // More (85-87): it opens the polling rate under itself, as the box's
        // dialog has it, and nothing about it is kept.
        var site = moreRow(stack, {
            id: "pr-dlg-more-site",
            header: W.Common_More,
            hint: W.ProfileDialog_MoreHint,
            expanded: obj.ProfileMoreIsExpanded === true
        }).site;

        // The polling rate (88-112): its label, the list of PollingRateChoice
        // entries, the custom rate's box while Custom rate is picked, and
        // the reset.
        var rateRow = Kit.settingRow({ minHeight: 44 });
        rateRow.classList.add("pr-rate-row");
        var choices = Array.isArray(obj.PollingRateBoxItems) ? obj.PollingRateBoxItems : [];
        var select = v.select = h("select", "pr-rate-select");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", W.ProfileDialog_PollingRate);
        select.style.minWidth = "262px";
        choices.forEach(function (c, i) {
            var line = !!c && c.IsSeparator === true;
            var o = h("option", line ? "pr-rate-line" : null, line || !c ? "" : str(c.Name));
            o.value = String(i);
            o.disabled = line;
            select.appendChild(o);
        });
        var at = obj.PollingRateBoxSelectedIndex;
        select.selectedIndex = typeof at === "number" && at >= 0 && at < choices.length ? at : -1;
        select.boxItemView = function (o, i) { return Kit.rateView(choices[i]); };

        var custom = h("span", "pr-rate-custom");
        var number = v.number = el("span", "pr-rate-box", null, custom);
        number.setAttribute("data-ui", "NumberBox");
        number.setAttribute("data-min", String(Kit.RATE_LEAST));
        number.setAttribute("data-max", String(Kit.RATE_MOST));
        var input = v.input = Kit.keyboardRing(src, el("input", null, null, number), number);
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", W.Settings_PollingRateCustomBox);
        input.value = typeof obj.PollingCustomBoxText === "string" ? obj.PollingCustomBoxText : "";
        el("span", "pr-rate-unit", W.Common_Hz, custom);
        var ms = el("span", "pr-rate-interval", null, custom);

        // PollingRateBox_SelectionChanged (66-69): Custom rate shows its box.
        v.showCustom = function () {
            var c = choices[select.selectedIndex];
            custom.hidden = !(c && c.IsCustom === true);
        };
        // PollingRateMsConverter (18-24) over the box's text and value
        // (Kit.rateInterval).
        v.interval = function () {
            ms.textContent = Kit.rateInterval(input.value, number.boxNumber ? number.boxNumber.value : null, W.Common_Ms);
        };
        select.addEventListener("change", v.showCustom);
        input.addEventListener("input", v.interval);
        input.addEventListener("change", v.interval);

        // ResetPollingRate_Click (Views/DialogSettingResets.cs 49): the
        // first entry, Use the global rate.
        var reset = button("quiet-reset");
        reset.setAttribute("data-ui", "SettingResetButton");
        reset.setAttribute("data-setting-label", W.ProfileDialog_PollingRate);
        reset.addEventListener("click", function () {
            select.selectedIndex = choices.length ? 0 : -1;
            if (UI && UI.refresh) UI.refresh(select);
            v.showCustom();
        });

        rateRow.add(h("div", "pr-dlg-label", W.ProfileDialog_PollingRate), select, custom, reset);
        site.appendChild(rateRow);
        return stack;
    }

    // The window (DialogWindow.cs, Dialogs.xaml 593-694) has three parts.
    // The head holds the title, the line under it and, where the dialog
    // shows it, the X (ShowClose, 622-629 and 649-651). The body scrolls,
    // and the foot holds the buttons. A Wide dialog is 680 wide with its own paddings, a title of 20
    // and the line under it in the secondary text (IsWide, 644-648 and
    // 687-692). The X closes the dialog as Escape does (DialogWindow.cs
    // 99-102).
    function dialogWindow(v, title, o) {
        var layer = v.layer = h("div", "pr-dialog-layer");
        var frame = v.frame = el("div", "pad-kit pr-dialog" + (o.wide ? " wide" : "") + (o.cls ? " " + o.cls : ""), null, layer);
        frame.setAttribute("role", "dialog");
        frame.setAttribute("aria-modal", "true");
        frame.tabIndex = -1;

        var head = el("div", "pr-dlg-head", null, frame);
        var titles = el("div", "pr-dlg-titles", null, head);
        var t = el("div", "pr-dlg-title", title, titles);
        t.id = o.id + "-title";
        t.setAttribute("role", "heading");
        t.setAttribute("aria-level", "1");
        frame.setAttribute("aria-labelledby", t.id);
        v.subtitle = el("div", "pr-dlg-subtitle", null, titles);
        if (o.close) {
            var x = button("quiet-reset pr-dlg-close");
            x.title = W.Common_Close;
            x.setAttribute("aria-label", W.Common_Close);
            x.appendChild(strokeGlyph("M 4,4 L 12,12 M 12,4 L 4,12", 16, 1.2));
            x.addEventListener("click", function () { v.cancel(); });
            head.appendChild(x);
        }

        var body = v.body = el("div", "pr-dlg-body", null, frame);
        body.setAttribute("data-ui", "ScrollViewer");
        // HorizontalScrollBarVisibility Disabled (631-632): the body never
        // scrolls sideways, not even to show a focused part that runs past
        // its edge.
        v.src.listen(body, "scroll", function () { if (body.scrollLeft) body.scrollLeft = 0; });
        v.foot = el("div", "pr-dlg-foot", null, frame);
    }

    // The windows on the page, bottom to top, what their mounts turned off,
    // and where the focus was on the page as the first one opened. A window
    // the box raises carries the rank of its place in the box's Refuses
    // (model/PageRoot.Profiles.cs): Remote Link's pairing dialog 5,
    // its password dialog 4, a Bluetooth request 3 and the Pair dialog 2,
    // over the icon picker's 1 (mountLayer). Every other window is 0.
    // While several are up the box answers only the highest, so that one
    // sits on top in whatever order they open, and only it takes keys and
    // presses.
    var openViews = [], turnedOff = [], mounts = 0, pageFocus = null;

    // Turns off every window but the top one, and gives back what a mount
    // turned off once no window opened since that mount is still up. A
    // window that goes under another keeps the element that had the focus
    // in it, as a window that loses the focus keeps the element that had it
    // (HwndKeyboardInputProvider.cs 331-353), for when it comes back on top
    // (wakeTop).
    function restack() {
        var top = openViews[openViews.length - 1], had = document.activeElement;
        openViews.forEach(function (o) {
            if (o === top) {
                o.layer.removeAttribute("inert");
                return;
            }
            if (!o.layer.hasAttribute("inert")) o.lastFocus = o.layer.contains(had) ? had : null;
            o.layer.setAttribute("inert", "");
        });
        turnedOff = turnedOff.filter(function (t) {
            var held = openViews.some(function (o) { return o.seq >= t.since; });
            if (!held) t.el.removeAttribute("inert");
            return held;
        });
    }

    // The window that comes back on top takes the focus where it had it as
    // it went under, as a window that is active again gives the focus back
    // to the element that had it, or to its root when none did
    // (HwndKeyboardInputProvider.cs 456-485). A window that opened under
    // another and never had the focus puts it where it puts it as it opens
    // (v.wake).
    function wakeTop() {
        var t = openViews[openViews.length - 1];
        if (!t || t.layer.contains(document.activeElement)) return;
        var f = t.lastFocus;
        if (f && t.layer.contains(f) && !f.closest("[hidden]")) f.focus({ preventScroll: true });
        if (!t.layer.contains(document.activeElement) && t.wake) t.wake();
        if (!t.layer.contains(document.activeElement)) t.frame.focus({ preventScroll: true });
    }

    // Puts the window over the page, under any window of a higher rank.
    // The rest of the page takes no focus and no press while it is open,
    // and a file dropped on it goes nowhere, as the window under a dialog
    // is turned off (Window.cs 344-355). Only what is on the page as it
    // mounts is turned off: a layer put on later, such as the icon picker,
    // stays live, and keeps its keys (dialogKeys).
    function mountWindow(v) {
        if (!openViews.length) pageFocus = document.activeElement;
        v.seq = ++mounts;
        Array.prototype.forEach.call(document.body.children, function (c) {
            if (c === v.layer || c.tagName === "SCRIPT" || c.id === "live-said" || c.hasAttribute("inert")) return;
            if (openViews.some(function (o) { return o.layer === c; })) return;
            c.setAttribute("inert", "");
            turnedOff.push({ el: c, since: v.seq });
        });
        var at = 0;
        while (at < openViews.length && openViews[at].rank <= v.rank) at++;
        document.body.insertBefore(v.layer, at < openViews.length ? openViews[at].layer : null);
        openViews.splice(at, 0, v);
        restack();
        if (UI && UI.upgrade) UI.upgrade(v.layer);
        refuseDrops(v.layer);
    }

    // Puts a layer that is no window, such as the icon picker, on the page
    // at its rank: under the open windows of a higher rank, turned off
    // until they have all gone, or over everything when none is open. Its
    // owner takes it away.
    function mountLayer(layer, rank) {
        var at = 0;
        while (at < openViews.length && openViews[at].rank <= rank) at++;
        if (at === openViews.length) {
            document.body.appendChild(layer);
            return;
        }
        var since = openViews.slice(at).reduce(function (m, o) { return Math.min(m, o.seq); }, Infinity);
        document.body.insertBefore(layer, openViews[at].layer);
        layer.setAttribute("inert", "");
        turnedOff.push({ el: layer, since: since });
    }

    // The keys, the presses and the window's place, with its parts in.
    function runWindow(v) {
        v.live = true;
        dialogKeys(v);
        dialogPointer(v);
        placeDialog(v, true);
        if (global.ResizeObserver) {
            var sizer = new ResizeObserver(function () { if (v.live) placeDialog(v, false); });
            sizer.observe(v.frame);
            v.src.offs.push(function () { sizer.disconnect(); });
        }
        v.src.listen(global, "resize", function () { placeDialog(v, false); });
    }

    // Takes the window away. When restore is set and the window was on top,
    // the focus goes back to what had it when the window opened, or, with
    // that gone and no window left, to what had it on the page as the
    // first window opened, as a dialog that closes makes the window active
    // that was active before it (Window.cs 4460-4471). The window left on
    // top then takes the focus (wakeTop).
    function unmountWindow(v, restore) {
        if (v.beside) {
            unmountBeside(v, restore);
            return;
        }
        var wasTop = openViews[openViews.length - 1] === v;
        v.live = false;
        if (v.drop) v.drop();
        closeLists(v.layer);
        if (v.body.boxBar && v.body.boxBar.stop) v.body.boxBar.stop();
        v.src.close();
        v.layer.remove();
        var at = openViews.indexOf(v);
        if (at >= 0) openViews.splice(at, 1);
        restack();
        var b = v.before, page = pageFocus;
        if (!openViews.length) pageFocus = null;
        if (!restore || !wasTop) return;
        if (!(b && b.isConnected) && !openViews.length) b = page;
        if (b && b.isConnected && typeof b.focus === "function") b.focus({ preventScroll: true });
        wakeTop();
    }

    // -- Windows beside the page --
    // A window PadForge opens with Show, not ShowDialog, such as Remote
    // Link's Assign Shared Devices (RemoteAssignmentsDialog.xaml 10-14,
    // InputService.cs 721-730). It stands over the page as a window the main
    // window owns stands over it, and the page stays live beside it: the
    // window turns nothing off, and takes only the presses that land on it
    // and the keys pressed while the focus is in it. Each one that opens
    // goes on top of those already up. A press on one brings it on top with
    // the focus where it had it, as a press on a window that is not active
    // activates it (wine dlls/win32u/message.c 2828-2856), an activated
    // window goes on top (reactos win32ss/user/ntuser/focus.c 473-490), and
    // it gives the focus back to the element that had it
    // (HwndKeyboardInputProvider.cs 456-485). A press on the page takes the
    // focus back to the page. A window ShowDialog opens turns these off as
    // it turns off the page, and they stay under it (mountWindow,
    // mountLayer). besideViews holds them bottom to top, and pageLast the
    // element that had the focus on the page as it last left the page for
    // one of them.
    var besideViews = [], pageLast = null;

    // Whether n is on the page, in PadForge's main window, where it can
    // take the focus now.
    function onPage(n) {
        var shell = document.getElementById("shell");
        return !!n && !!shell && shell.contains(n) && !n.closest("[inert]");
    }

    function besideOf(n) {
        for (var i = besideViews.length - 1; i >= 0; i--) if (n && besideViews[i].layer.contains(n)) return besideViews[i];
        return null;
    }

    // Puts a window beside the page on top of the others beside it, or,
    // while a dialog is open, under it and turned off until it goes
    // (mountLayer). The page then runs it (runWindow) and gives it the
    // focus.
    function mountBeside(v) {
        v.beside = true;
        v.layer.classList.add("beside");
        v.frame.removeAttribute("aria-modal");
        if (onPage(document.activeElement)) pageLast = document.activeElement;
        besideViews.push(v);
        mountLayer(v.layer, -1);
        if (UI && UI.upgrade) UI.upgrade(v.layer);
        refuseDrops(v.layer);
    }

    // A window beside the page that takes the focus again takes it where it
    // had it, or at its root.
    function wakeBeside(w) {
        var f = w.lastFocus;
        if (f && f.isConnected && w.layer.contains(f) && !f.closest("[hidden]")) f.focus({ preventScroll: true });
        if (!w.layer.contains(document.activeElement)) w.frame.focus({ preventScroll: true });
    }

    // Takes a window beside the page away. When it had the focus and
    // restore is set, the focus goes to the window under it, as Windows
    // activates the next window down when the active one closes (wine
    // dlls/win32u/window.c 4420-4459, reactos win32ss/user/ntuser/winpos.c
    // 397-470): the window beside the page under it, or else the page, with
    // the element that had the focus there. Windows tries a popup window's
    // owner first, and a WPF window is never a popup window (Window.cs
    // 2632-2638).
    function unmountBeside(v, restore) {
        var had = v.layer.contains(document.activeElement);
        v.live = false;
        if (v.drop) v.drop();
        closeLists(v.layer);
        if (v.body.boxBar && v.body.boxBar.stop) v.body.boxBar.stop();
        v.src.close();
        v.layer.remove();
        var at = besideViews.indexOf(v);
        if (at >= 0) besideViews.splice(at, 1);
        turnedOff = turnedOff.filter(function (t) { return t.el !== v.layer; });
        if (!restore || !had) return;
        var under = besideViews[besideViews.length - 1];
        if (under && !under.layer.hasAttribute("inert")) {
            wakeBeside(under);
            return;
        }
        var b = onPage(pageLast) ? pageLast : v.before;
        if (b && b.isConnected && typeof b.focus === "function") b.focus({ preventScroll: true });
    }

    // Moves a layer before another, its parts scrolled where they were, as
    // an element that leaves the page loses its scroll offset (chromium
    // third_party/blink/renderer/core/dom/element.cc 4541-4573).
    function moveBefore(layer, mark) {
        var kept = [];
        Array.prototype.forEach.call(layer.querySelectorAll("*"), function (n) {
            if (n.scrollTop || n.scrollLeft) kept.push([n, n.scrollTop, n.scrollLeft]);
        });
        mark.before(layer);
        kept.forEach(function (k) {
            k[0].scrollTop = k[1];
            k[0].scrollLeft = k[2];
        });
    }

    // A press moves the focus between the page and the windows beside it.
    // Before the press moves it, the window or the page it leaves keeps the
    // element that had it. A press on a window brings the window on top,
    // and gives it the focus unless the press gives it to the part
    // pressed, and the press goes on to that part, as a window activated by
    // a press takes the press too (wine dlls/win32u/message.c 2848-2850).
    // The windows over it move under it, not it over them, since the
    // browser drops the click of a press whose element leaves the page
    // before the release (chromium third_party/blink/renderer/core/input/
    // mouse_event_manager.cc 495-509). A press on the page from a window
    // gives the page the focus back.
    document.addEventListener("mousedown", function (e) {
        if (!besideViews.length || !(e.target instanceof Element)) return;
        var had = document.activeElement, from = besideOf(had), to = besideOf(e.target);
        if (from) from.lastFocus = had;
        else if (onPage(had)) pageLast = had;
        if (to) {
            if (to.layer.hasAttribute("inert") || !to.frame.contains(e.target)) return;
            var at = besideViews.indexOf(to);
            if (at < besideViews.length - 1) {
                besideViews.slice(at + 1).forEach(function (o) { moveBefore(o.layer, to.layer); });
                besideViews.splice(at, 1);
                besideViews.push(to);
            }
            if (!to.layer.contains(document.activeElement)) wakeBeside(to);
            return;
        }
        if (!from || !onPage(e.target)) return;
        if (onPage(pageLast)) pageLast.focus({ preventScroll: true });
        else if (had && typeof had.blur === "function") had.blur();
    }, true);

    // The keyboard's stops on the page and in every window over it, in the
    // page's order. A radio button that is not checked is no stop while
    // another of its group is, as Tab takes a group's checked one.
    function pageStops() {
        return Array.prototype.filter.call(document.body.querySelectorAll("button, input, select, textarea, a[href], [tabindex]"), function (x) {
            if (x.tabIndex < 0 || x.disabled || x.closest("[inert]") || !x.getClientRects().length) return false;
            if (x.type !== "radio" || x.checked || !x.name) return true;
            return !document.querySelector('input[type="radio"][name="' + x.name + '"]:checked');
        });
    }

    // Tab on the page goes round the page's own stops, as the main window's
    // Tab goes round its own (KeyboardNavigation Cycle, Window.cs 62), and
    // never into a window beside the page, which is a window of its own.
    // Those windows come after the page in the page's order, so only a Tab
    // past the page's last stop needs turning back to its first. While a
    // dialog is open the dialog takes Tab (dialogKeys), and while one of
    // the shell's dialogs is, the shell does (shell/shell.js, cycle).
    document.addEventListener("keydown", function (e) {
        if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || e.isComposing) return;
        if (!besideViews.length || openViews.length) return;
        var at = document.activeElement, pages = document.getElementById("pages");
        if (besideOf(at) || (at && at.closest && at.closest(".pr-dialog-layer")) || (pages && pages.hasAttribute("inert"))) return;
        // The stop the browser's Tab takes next: the first after the focus,
        // or the first of all with nothing focused, and Shift+Tab's the
        // last before it, or the last of all.
        var stops = pageStops(), next = null, none = !at || at === document.body;
        for (var i = 0; i < stops.length; i++) {
            if (stops[i] === at) continue;
            var after = none || (at.compareDocumentPosition(stops[i]) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
            if (e.shiftKey ? none || !after : after) {
                next = stops[i];
                if (!e.shiftKey) break;
            }
        }
        if (!next || !besideOf(next)) return;
        var own = stops.filter(function (x) { return !x.closest(".pr-dialog-layer"); });
        e.preventDefault();
        if (own.length) (e.shiftKey ? own[own.length - 1] : own[0]).focus();
    }, true);

    function windowView(obj, before) {
        return { obj: obj, src: new global.BoxPadKit.Source(), before: before, rank: 0, seq: 0, lastFocus: null, wake: null, drop: null, left: 0, top: 0, live: false, enter: null };
    }

    // Sets the line under the title, which a window may change while it is
    // open (Subtitle, DialogWindow.cs 68-69). No text hides the line.
    function setSubtitle(v, text) {
        v.subtitle.textContent = text || "";
        v.subtitle.hidden = !text;
    }

    // PadForge's shared confirm (Views/ConfirmDialog.xaml and .xaml.cs) in
    // the window's frame: a DialogWindow 560 wide with no X (DialogWindow.cs
    // 31-32). The question is the title, what happens is the line under it
    // (.cs 26-27), and the thing at stake, when the caller names one, is the
    // body, 13 in the secondary text and wrapping (28-32, xaml 29), which is
    // padded 22,14,22,18 (7). The foot holds Cancel, then the action in
    // DialogDangerButton (22), or in DialogPrimaryButton for a step forward
    // (.cs 41-42). A notice has no action (33-37). Cancel is the default and
    // the cancel and takes the first focus (19-21, .cs 45), so Enter and
    // Escape answer Cancel, and the action runs on a click, or on Enter once
    // Tab has brought the focus to it. w holds the words: title, subtitle,
    // detail (shown when given), cancel, action (none for a notice) and
    // primary. The page sets v.cancel first, and act runs for the action.
    // Returns Cancel, which takes the focus once the window runs.
    function confirmFrame(v, w, act) {
        dialogWindow(v, w.title, { id: "cf-dlg", cls: "cf-dialog" });
        setSubtitle(v, w.subtitle);
        var detail = el("div", "cf-detail", w.detail || "", v.body);
        detail.hidden = !w.detail;
        var cancel = button("pr-dlg-button", w.cancel);
        cancel.addEventListener("click", function () { v.cancel(); });
        v.foot.appendChild(cancel);
        if (w.action != null) {
            var a = button((w.primary ? "ember-primary" : "ember-destructive") + " pr-dlg-button", w.action);
            a.addEventListener("click", act);
            v.foot.appendChild(a);
        }
        v.enter = function () { v.cancel(); };
        return cancel;
    }

    // The confirm for a question the page asks itself, where PadForge's
    // handler calls ConfirmDialog.Show and acts on the answer
    // (ConfirmDialog.xaml.cs 56-65). Resolves to true for the action and to
    // false for Cancel, Enter or Escape, once the window has gone and the
    // focus is back where it was.
    function askConfirm(w) {
        return new Promise(function (resolve) {
            var v = windowView(null, document.activeElement), done = false;
            function answer(yes) {
                if (done) return;
                done = true;
                unmountWindow(v, true);
                resolve(yes);
            }
            v.cancel = function () { answer(false); };
            var cancel = confirmFrame(v, w, function () { answer(true); });
            mountWindow(v);
            runWindow(v);
            cancel.focus({ preventScroll: true });
        });
    }

    // The window for other pages, used as the profile's dialogs use it.
    // view(obj, before) makes v, and the page sets v.cancel and v.enter,
    // which may stay null. frame(v, title, { id, wide, close, cls }) draws
    // the window, and the page fills v.body and v.foot and sets the line
    // under the title with subtitle(v, text). mount(v) then run(v) show
    // it, and unmount(v, restore) takes it away and closes v.src, the
    // window's Source. A window the box raises sets v.rank before mount
    // (openViews), and one that can open under another sets v.wake, which
    // puts the focus where the window puts it as it opens (wakeTop).
    // layer(el, rank) puts a layer that is no window at its rank
    // (mountLayer). beside(v) in place of mount(v) shows a window PadForge
    // opens with Show, beside the page (mountBeside), which unmount takes
    // away as well. moreRow(parent, o) draws a DialogMoreRow.
    // confirm(v, w, act) draws PadForge's confirm in place of frame, and
    // ask(w) asks one and resolves to the answer (confirmFrame and
    // askConfirm).
    global.BoxDialogWindow = {
        view: windowView,
        frame: dialogWindow,
        mount: mountWindow,
        beside: mountBeside,
        layer: mountLayer,
        run: runWindow,
        unmount: unmountWindow,
        subtitle: setSubtitle,
        moreRow: moreRow,
        confirm: confirmFrame,
        ask: askConfirm
    };

    // The line under the dialog's title as the box sets it
    // (ProfileDialog.xaml 10, ProfileDialog.xaml.cs 90 and 183), less its
    // sentence about games in front, which is left out, since a box cannot
    // see them. Edit's line is that sentence alone and goes whole. New's
    // and Save As's keep their first sentence.
    function dialogSubtitle(text) {
        if (text === W.ProfileDialog_EditDescription) return "";
        if (text === W.ProfileDialog_NewDescription || text === W.ProfileDialog_SaveAsDescription) return firstSentence(text);
        return text;
    }

    // The profile's dialog: its title and the line under it, the body, and
    // the foot with Cancel and Save (18-31).
    function openDialog(obj, before) {
        var v = dlg = windowView(obj, before);
        v.cancel = function () { cancelDialog(v); };
        v.enter = function () { saveDialog(v); };
        dialogWindow(v, str(obj.Title), { id: "pr-dlg" });
        setSubtitle(v, dialogSubtitle(str(obj.Subtitle)));
        v.body.appendChild(dialogBody(v, global.BoxPadKit));

        var cancel = button("pr-dlg-button", W.Common_Cancel);
        cancel.addEventListener("click", function () { cancelDialog(v); });
        v.foot.appendChild(cancel);
        var save = button("ember-primary pr-dlg-button", W.Common_Save);
        save.addEventListener("click", function () { saveDialog(v); });
        v.foot.appendChild(save);
        function saves() { save.disabled = obj.SaveButtonIsEnabled === false; }
        saves();
        v.src.watch(obj, "SaveButtonIsEnabled", saves);

        mountWindow(v);
        if (typeof obj.CustomPollingHz === "number" && isFinite(obj.CustomPollingHz) && v.number.boxNumber &&
            v.number.boxNumber.value !== obj.CustomPollingHz) v.number.boxNumber.set(obj.CustomPollingHz);
        v.showCustom();
        v.interval();
        runWindow(v);

        // The constructor's NameBox.Focus and SelectAll (78-80).
        v.name.focus({ preventScroll: true });
        v.name.select();
    }

    function closeDialog(restore) {
        var v = dlg;
        if (!v) return;
        dlg = null;
        unmountWindow(v, restore);
    }

    // -- Import Profile --

    // ImportConfigDialog (Views/ImportConfigDialog.xaml and .xaml.cs), the
    // window another tool's config opens when it is dropped on the cards
    // (MainWindow.xaml.cs 7292-7303). Settings.ImportConfigDialog is the
    // open one or null, with what its lines set its controls to
    // (model/Profiles.cs), which stays as it is while it is open. Its title
    // and its buttons' words are its XAML's (8, 24 and 26). Import and
    // Cancel go to the box, which closes it, and a file dropped while it is
    // open waits on the box until it closes.

    var imp = null;   // the open Import Profile's view

    // The brush SetTile gave a count's number, by its key (117-125):
    // WaitBrush for a count of bindings that did not come across whole,
    // which also gives the tile the wait look and its label WaitMutedBrush,
    // TextFillColorTertiaryBrush for a zero, and TextFillColorPrimaryBrush
    // for any other count.
    var TILE_LOOKS = {
        WaitBrush: "wait",
        TextFillColorTertiaryBrush: "zero",
        TextFillColorPrimaryBrush: "count"
    };

    // A count's tile (42-62): the number at 20 in the display face with
    // figures of one width, over its label in the note's look.
    function statTile(row, text, key, label) {
        var look = typeof key === "string" && TILE_LOOKS.hasOwnProperty(key) ? TILE_LOOKS[key] : "";
        var tile = el("div", "pr-imp-tile" + (look ? " " + look : ""), null, row);
        el("div", "pr-imp-num", text, tile);
        el("div", "pr-imp-label", label, tile);
    }

    // SourceText (18, written at 60-71): the runs in order. The one with a
    // size of its own, 13, is the file's name, in the primary text (66-67).
    // The others keep the line's 14.
    function sourceLine(line, runs) {
        (Array.isArray(runs) ? runs : []).forEach(function (run) {
            if (!run || typeof run !== "object") return;
            var text = str(run.Text);
            if (typeof run.FontSize === "number" && run.FontSize > 0) {
                var name = el("span", "pr-imp-file", text, line);
                name.style.fontSize = run.FontSize + "px";
            } else {
                line.appendChild(document.createTextNode(text));
            }
        });
    }

    function rows(list) {
        return (Array.isArray(list) ? list : []).filter(function (r) { return r && typeof r === "object"; });
    }

    function head3(words, parent) {
        var e = el("div", "pr-dlg-head3 pr-imp-head", words, parent);
        e.setAttribute("role", "heading");
        e.setAttribute("aria-level", "2");
        return e;
    }

    // The body (31-121): the three counts, the bindings that need a look,
    // those that came across cleanly, and the note.
    function importBody(v) {
        var obj = v.obj;
        var stack = h("div", "pr-imp-stack");
        // BodyPanel's foot, 12 with no note (95-97).
        var bottom = obj.BodyPanelMarginBottom;
        stack.style.paddingBottom = (typeof bottom === "number" && isFinite(bottom) && bottom > 0 ? bottom : 0) + "px";

        // The counts (32-63): three tiles of one width 10 apart, 16 under
        // the head and 24 in from the sides.
        var stats = el("div", "pr-imp-stats", null, stack);
        statTile(stats, str(obj.StatCleanNumText), obj.StatCleanNumForeground, W.Workshop_StatClean);
        statTile(stats, str(obj.StatPartialNumText), obj.StatPartialNumForeground, W.Workshop_StatPartial);
        statTile(stats, str(obj.StatSkippedNumText), obj.StatSkippedNumForeground, W.Workshop_StatSkipped);

        // Needs a Look (65-86): its head in the wait color, then a box for
        // each binding, its name over the reason in full.
        var look = el("div", "pr-imp-look", null, stack);
        look.hidden = obj.NeedsLookBlockVisible !== true;
        head3(W.Import_NeedsALook, look);
        rows(obj.NeedsLookListItems).forEach(function (row) {
            var box = el("div", "pr-imp-wait", null, look);
            var line = el("div", "pr-imp-line", null, box);
            el("span", "pr-imp-source", str(row.Source), line);
            line.appendChild(document.createTextNode(" "));
            el("span", "pr-imp-aside", str(row.Arrow), line);
            line.appendChild(document.createTextNode(" "));
            el("span", "pr-imp-aside", str(row.Target), line);
            el("div", "pr-imp-detail", str(row.Detail), box);
        });

        // Imported Cleanly (88-116): two to a line, the file's name for the
        // binding in the cold color, then what it became.
        var clean = el("div", "pr-imp-clean", null, stack);
        clean.hidden = obj.CleanBlockVisible !== true;
        head3(W.Import_ImportedCleanly, clean);
        var grid = el("div", "pr-imp-grid", null, clean);
        rows(obj.CleanListItems).forEach(function (row) {
            var cell = el("div", "pr-imp-cell", null, grid);
            el("span", "pr-imp-from", str(row.Source), cell);
            el("span", "pr-imp-to", str(row.Target), cell);
        });

        // The note (118-120): what the profile starts and takes when it
        // loads, or that the file maps nothing.
        var note = el("div", "pr-imp-note", str(obj.NoteTextText), stack);
        note.hidden = obj.NoteTextVisible !== true;
        return stack;
    }

    // Import (25-27): Import_Click on the box, which a disabled button does
    // not raise.
    function importNow(v) {
        if (imp !== v || v.obj.ImportButtonIsEnabled !== true) return;
        var m = model();
        if (m && offers(v.obj, "Import_Click")) m.invoke(v.obj, "Import_Click");
    }

    // Cancel (23), which is IsCancel, so Escape and the X do the same.
    function cancelImport(v) {
        if (imp !== v) return;
        var m = model();
        if (m && offers(v.obj, "Cancel")) m.invoke(v.obj, "Cancel");
    }

    function openImport(obj, before) {
        var v = imp = windowView(obj, before);
        v.cancel = function () { cancelImport(v); };
        dialogWindow(v, W.Import_DialogTitle, { id: "pr-imp", wide: true, close: true, cls: "pr-import" });
        sourceLine(v.subtitle, obj.SourceTextInlines);
        v.body.appendChild(importBody(v));

        var cancel = button("pr-dlg-button", W.Common_Cancel);
        cancel.addEventListener("click", function () { cancelImport(v); });
        v.foot.appendChild(cancel);
        var go = button("ember-primary pr-dlg-button", W.Import_Confirm);
        go.disabled = obj.ImportButtonIsEnabled !== true;
        go.addEventListener("click", function () { importNow(v); });
        v.foot.appendChild(go);

        mountWindow(v);
        runWindow(v);
        // Import takes the focus when there is something to import, and
        // Cancel when there is not (109-111).
        (go.disabled ? cancel : go).focus({ preventScroll: true });
    }

    function closeImport(restore) {
        var v = imp;
        if (!v) return;
        imp = null;
        unmountWindow(v, restore);
    }

    // -- Copy From --

    // CopyFromDialog (Views/CopyFromDialog.xaml and .xaml.cs), which Copy
    // From opens on a pad and on its Macros tab (MainWindow.xaml.cs 8744
    // and 8933). Settings.CopyFromDialog is the open one or null, with the
    // line under its title, its rows and the row picked on open
    // (model/CopyFrom.cs). The page picks a row as DeviceList does, and
    // Copy, a double click or Cancel goes to the box with the picked row's
    // index. The box then closes it. The list scrolls by pixels, where
    // PadForge's scrolls by whole rows.

    var cf = null;   // the open Copy From's view

    // Whether a key was the input the page took last, which PadForge reads
    // as InputManager's MostRecentInputDevice (Common/KeyboardPopup.cs 27):
    // a key going down or up makes it the keyboard, a mouse button or the
    // wheel the mouse (KeyboardDevice.cs 730 and 746, MouseDevice.cs 1721,
    // 1757 and 1765). The page follows its input from the start, since the
    // key that opens a dialog comes before the dialog.
    var keyLast = false;
    ["keydown", "keyup"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = true; }, true);
    });
    ["pointerdown", "pointerup", "wheel"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = false; }, { capture: true, passive: true });
    });

    // The rows in the box's order, each with its index there.
    function cfRows(list) {
        var out = [];
        (Array.isArray(list) ? list : []).forEach(function (entry, index) {
            if (entry && typeof entry === "object") out.push({ entry: entry, index: index, node: null });
        });
        return out;
    }

    // A row (CopyFromRow, 19-21, on DialogRadioListItem, Dialogs.xaml
    // 315-343 and 344-366): 46 tall at the least, 12 at its sides and 6
    // over and under, with a line over it but the first, the row-hover
    // fill under the pointer and no picked fill. Its radio mark shows
    // whether it is picked and takes no press, and its words follow 12
    // after the mark: the Name over the Detail at 13 in the tertiary text,
    // gone when empty, each cut short with an ellipsis (38-59). The row is
    // read by its ReadName (20, CopyFromDialog.xaml.cs 41).
    function cfRow(row) {
        var node = row.node = h("div", "pr-cf-row");
        node.setAttribute("role", "option");
        node.setAttribute("aria-selected", "false");
        node.tabIndex = -1;
        el("span", "pr-cf-mark", null, node);
        var words = el("div", "pr-cf-words", null, node);
        var name = str(row.entry.Name), detail = str(row.entry.Detail);
        el("div", "pr-cf-name", name, words);
        el("div", "pr-cf-detail", detail, words).hidden = !detail;
        node.setAttribute("aria-label", detail ? name + ", " + detail : name);
        return node;
    }

    // The picked row, one at most (SelectionMode Single, 34), its mark
    // filled.
    function cfPick(v, row) {
        v.sel = row ? row.index : -1;
        v.rows.forEach(function (r) { r.node.setAttribute("aria-selected", r === row ? "true" : "false"); });
    }

    // The list's one tab stop, as the list tabs in once to its row with
    // the focus (KeyboardNavigation.TabNavigation Once, ListBox.cs 61-63):
    // the row that had the focus last, the picked one at first.
    function cfStop(v, row) {
        v.stop = row;
        v.rows.forEach(function (r) { r.node.tabIndex = r === row ? 0 : -1; });
    }

    function cfRowOf(v, target) {
        for (var i = 0; i < v.rows.length; i++) if (v.rows[i].node.contains(target)) return v.rows[i];
        return null;
    }

    // BringIntoView, which a row runs as it takes the keyboard focus
    // (FrameworkElement.cs 5378-5384), and which the list runs on the row
    // with the focus before a key moves from it (ItemsControl.cs 1886-1905
    // and 2193-2213).
    function cfShow(row) {
        row.node.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    // FocusItem as ListBox runs it (ListBox.cs 898-932 and 965-976): the
    // focus to the row, which brings it into view, and the row picked
    // unless Control is down.
    function cfGo(v, row, ctrl) {
        cfStop(v, row);
        row.node.focus({ preventScroll: true });
        cfShow(row);
        if (!ctrl) cfPick(v, row);
    }

    // The last row whole in the list's view going down, or the first going
    // up (GetFirstItemOnCurrentPage, ItemsControl.cs 2747-2853).
    function cfEdge(v, down) {
        var view = v.list.getBoundingClientRect(), edge = null;
        for (var i = 0; i < v.rows.length; i++) {
            var r = v.rows[i].node.getBoundingClientRect();
            if (r.top < view.top - 0.5 || r.bottom > view.bottom + 0.5) continue;
            if (!down) return v.rows[i];
            edge = v.rows[i];
        }
        return edge;
    }

    // Page Up and Page Down (NavigateByPage, ItemsControl.cs 2193-2323):
    // from the row with the focus, brought into view, to the first or the
    // last row on the page. When the focus is there already, the list
    // scrolls a page and the focus goes to the first or the last row on
    // that page.
    function cfPage(v, row, down) {
        cfShow(row);
        var edge = cfEdge(v, down);
        if (edge === row) {
            var list = v.list, before = list.scrollTop;
            list.scrollTop = before + (down ? list.clientHeight : -list.clientHeight);
            if (list.scrollTop !== before) edge = cfEdge(v, down);
        }
        return edge || row;
    }

    // DeviceList's keys (OnKeyDown, ListBox.cs 300-480). Up and Down go a
    // row and stop at the ends, as the list keeps its arrows inside
    // (KeyboardNavigation.DirectionalNavigation Contained, 61-63). Home and
    // End go to the first and the last row, and Page Up and Page Down go a
    // page. Each brings the row with the focus into view first. With
    // Control the keys move the focus alone. Space picks the row with the
    // focus, and with Control lets a picked one go. Enter is left to Copy,
    // as the list does not take it (AcceptsReturn, 391-398). Keys with Alt
    // reach the list as system keys, which it leaves. The list's text
    // search reads each row's type name (TextSearch.cs), which the box
    // does not send, so the page leaves it out.
    function cfKeys(v) {
        v.list.addEventListener("keydown", function (e) {
            var row = cfRowOf(v, e.target);
            if (!row || e.altKey || e.metaKey || e.isComposing) return;
            var rows = v.rows, i = rows.indexOf(row), next = null;
            switch (e.key) {
                case "ArrowUp":
                case "ArrowDown":
                    cfShow(row);
                    next = rows[e.key === "ArrowUp" ? i - 1 : i + 1] || null;
                    if (!next) return;
                    break;
                case "Home": next = rows[0]; break;
                case "End": next = rows[rows.length - 1]; break;
                case "PageUp": next = cfPage(v, row, false); break;
                case "PageDown": next = cfPage(v, row, true); break;
                case " ":
                    e.preventDefault();
                    cfPick(v, e.ctrlKey && v.sel === row.index ? null : row);
                    return;
                default:
                    return;
            }
            e.preventDefault();
            cfGo(v, next, e.ctrlKey);
        });
        // The theme's focus visual on a row (Aero2.NormalColor.xaml
        // 2240-2248, as on the Macros tab's list) while the keyboard
        // brought the focus there, or once Alt goes down
        // (FrameworkElement.cs 5344-5366, KeyboardNavigation.cs 832-847).
        v.list.addEventListener("focusin", function (e) {
            var row = cfRowOf(v, e.target);
            if (!row) return;
            cfStop(v, row);
            row.node.classList.toggle("kb", keyLast);
            cfShow(row);
        });
        v.list.addEventListener("focusout", function (e) {
            var row = cfRowOf(v, e.target);
            if (row) row.node.classList.remove("kb");
        });
        v.list.addEventListener("keydown", function (e) {
            var row = cfRowOf(v, e.target);
            if (row && (e.key === "Alt" || e.key === "AltGraph")) row.node.classList.add("kb");
        });
    }

    // A press of the left or right button on a row (ListBoxItem.cs
    // 241-274, ListBox.cs NotifyListItemClicked): the row takes the focus
    // and is picked, or with Control let go when it was picked. Held, the
    // left button picks each row it passes over, as the list holds the
    // mouse (OnMouseMove, ListBox.cs 543). A press whose count is two, a
    // second press of the same button anywhere on the list within the
    // system's double-click time and distance (MouseDevice.cs 2164-2200),
    // is the list's MouseDoubleClick (Control.cs 28-31 and 555-582), which
    // copies the picked row (36). The browser's own menu stays off the
    // list, which has none.
    function cfPointer(v) {
        v.listFrame.addEventListener("mousedown", function (e) {
            if (e.button !== 0 && e.button !== 2) return;
            var row = cfRowOf(v, e.target);
            if (row) {
                e.preventDefault();
                cfStop(v, row);
                row.node.focus({ preventScroll: true });
                cfShow(row);
                if (v.sel !== row.index) cfPick(v, row);
                else if (e.ctrlKey) cfPick(v, null);
                if (e.button === 0) v.pressing = true;
            }
            if (e.detail === 2) cfCopy(v, "DeviceList_MouseDoubleClick");
        });
        v.list.addEventListener("mouseover", function (e) {
            if (!v.pressing) return;
            var row = cfRowOf(v, e.target);
            if (!row || document.activeElement === row.node) return;
            cfStop(v, row);
            row.node.focus({ preventScroll: true });
            cfShow(row);
            cfPick(v, row);
        });
        v.src.listen(document, "mouseup", function (e) { if (e.button === 0) v.pressing = false; }, true);
        v.listFrame.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    }

    // Copy (28), which is IsDefault so Enter runs it too, and the double
    // click (36): the handler on the box with the picked row, which closes
    // the dialog. With no row picked neither does anything (64-72 and
    // 79-87), so nothing goes.
    function cfCopy(v, command) {
        if (cf !== v || v.sel < 0) return;
        var m = model();
        if (m && offers(v.obj, command)) m.invoke(v.obj, command, { index: v.sel });
    }

    // Cancel (26-27), which is IsCancel, so Escape does the same.
    function cfCancel(v) {
        if (cf !== v) return;
        var m = model();
        if (m && offers(v.obj, "CancelButton_Click")) m.invoke(v.obj, "CancelButton_Click");
    }

    // The window (1-62): not wide and with no X, its body 18 over its foot
    // (BodyPadding, 8), the list in the body, and Cancel and Copy in the
    // foot (24-31). The list sits in DialogList, a box with a line of 1 and
    // corners of 8 on the band's fill that clips what it holds, and scrolls
    // up and down in a view of its own, never sideways, at most 322 tall
    // (33-37, Dialogs.xaml 252-276).
    function openCopyFrom(obj, before) {
        var v = cf = windowView(obj, before);
        v.sel = -1;
        v.stop = null;
        v.pressing = false;
        v.cancel = function () { cfCancel(v); };
        v.enter = function () { cfCopy(v, "OkButton_Click"); };
        dialogWindow(v, W.CopyFrom_Title, { id: "pr-cf", cls: "pr-copyfrom" });
        setSubtitle(v, str(obj.Subtitle));

        var frame = v.listFrame = el("div", "pr-cf-list", null, v.body);
        var list = v.list = el("div", "pr-cf-scroll", null, frame);
        list.setAttribute("role", "listbox");
        list.setAttribute("aria-label", W.CopyFrom_Title);
        list.setAttribute("data-ui", "ScrollViewer");
        v.rows = cfRows(obj.DeviceListItems);
        var picked = null;
        v.rows.forEach(function (row) {
            list.appendChild(cfRow(row));
            if (row.index === obj.DeviceListSelectedIndex) picked = row;
        });
        cfPick(v, picked);
        if (v.rows.length) cfStop(v, picked || v.rows[0]);
        cfKeys(v);
        cfPointer(v);

        var cancel = button("pr-dlg-button", W.Common_Cancel);
        cancel.addEventListener("click", function () { cfCancel(v); });
        v.foot.appendChild(cancel);
        var copy = button("ember-primary pr-dlg-button", W.Common_Copy);
        copy.addEventListener("click", function () { cfCopy(v, "OkButton_Click"); });
        v.foot.appendChild(copy);

        var fromKeyboard = keyLast;
        mountWindow(v);
        runWindow(v);
        // InitialFocus.First on the list (33, Common/InitialFocus.cs
        // 34-48): when a key opened the dialog, the list's row takes the
        // focus, and when the mouse did, nothing does.
        if (fromKeyboard && v.stop && !v.frame.contains(document.activeElement)) v.stop.node.focus({ preventScroll: true });
    }

    function closeCopyFrom(restore) {
        var v = cf;
        if (!v) return;
        cf = null;
        v.pressing = false;
        if (v.list.boxBar && v.list.boxBar.stop) v.list.boxBar.stop();
        unmountWindow(v, restore);
    }

    // -- Following the dialogs the box has open --

    function known(d) { return d && typeof d === "object" && d.$id !== undefined ? d : null; }

    // Shows each dialog the box has open: a new one in place of the one
    // shown, none when it has none. The box opens one at a time, as it
    // takes no call past an open dialog.
    function syncDialogs() {
        if (!global.BoxPadKit) {
            if (!kitWait) {
                kitWait = true;
                document.addEventListener("DOMContentLoaded", function () {
                    kitWait = false;
                    syncDialogs();
                });
            }
            return;
        }
        var s = dlgSettings;
        var d = known(s ? s.ProfileDialog : null);
        if (dlg ? dlg.obj !== d : d) {
            var before = dlg ? dlg.before : document.activeElement;
            if (dlg) closeDialog(!d);
            if (d) openDialog(d, before);
        }
        var i = known(s ? s.ImportConfigDialog : null);
        if (imp ? imp.obj !== i : i) {
            var was = imp ? imp.before : document.activeElement;
            if (imp) closeImport(!i);
            if (i) openImport(i, was);
        }
        var c = known(s ? s.CopyFromDialog : null);
        if (cf ? cf.obj !== c : c) {
            var from = cf ? cf.before : document.activeElement;
            if (cf) closeCopyFrom(!c);
            if (c) openCopyFrom(c, from);
        }
    }

    function followDialog(root) {
        dlgFollows.forEach(function (off) { off(); });
        dlgFollows = [];
        dlgSettings = null;
        var m = model(), main = root && root.Main;
        if (m && main && main.$id !== undefined) {
            dlgFollows.push(m.on(main, "Settings", function () { followDialog(root); }));
            var s = main.Settings;
            if (s && s.$id !== undefined) {
                dlgSettings = s;
                dlgFollows.push(m.on(s, "ProfileDialog", function () { syncDialogs(); }));
                dlgFollows.push(m.on(s, "ImportConfigDialog", function () { syncDialogs(); }));
                dlgFollows.push(m.on(s, "CopyFromDialog", function () { syncDialogs(); }));
            }
        }
        syncDialogs();
    }

    // -- The cards --

    // A card for each of ProfileItems, in its order, each kept while its
    // item stays one of them.
    function fill() {
        var s = page.settings;
        var items = s && Array.isArray(s.ProfileItems) ? s.ProfileItems : [];
        var kept = new Map();
        page.cards.forEach(function (c) { kept.set(c.item, c); });
        var next = [];
        items.forEach(function (item) {
            if (!item || typeof item !== "object" || item.$id === undefined) return;
            var c = kept.get(item);
            if (c) kept.delete(item);
            else c = card(item);
            next.push(c);
        });
        kept.forEach(dropCard);
        next.forEach(function (c, i) {
            if (page.grid.children[i] !== c.el) page.grid.insertBefore(c.el, page.grid.children[i] || null);
        });
        page.cards = next;
        layout();
    }

    // The cards' grid (297): a TileGridPanel of columns 470 wide at
    // the least with 16 between (Controls/TileGridPanel.cs 76-86), a card
    // keeping its column's width in a row that is not full. Then each
    // card's row of pictures for its new width.
    function layout() {
        layoutWays();
        var grid = page.grid;
        if (!grid || !grid.clientWidth) return;
        var columns = Math.max(1, Math.floor((grid.clientWidth + 16) / (470 + 16)));
        grid.style.setProperty("--cols", columns);
        page.cards.forEach(layoutCard);
    }

    // The page follows the Settings model the box sends: its ProfileItems,
    // a new Settings, and the graph that replaces it on each connection,
    // which drops every listener (data/model.js, receive).
    function follow(root) {
        stopFollowing();
        page.cards.forEach(dropCard);
        page.cards = [];
        var m = model(), main = root && root.Main;
        page.settings = null;
        if (m && main && main.$id !== undefined) {
            page.follows.push(m.on(main, "Settings", function () { follow(root); }));
            var s = main.Settings;
            if (s && s.$id !== undefined) {
                page.settings = s;
                page.follows.push(m.on(s, "ProfileItems", function () { fill(); }));
                // The pad page's 2D or 3D view is every picture's
                // (RefreshPictures, InputService.cs 4468-4475).
                page.follows.push(m.on(s, "Use2DControllerView", drawPictures));
            }
        }
        fill();
        followWays(root);
        var pv = root && root.ProfilesPage;
        if (m && pv && pv.$id !== undefined) page.follows.push(m.on(pv, "StarterTilesItems", function () { fillStarters(root); }));
        starters.key = null;
        fillStarters(root);
    }

    function stopFollowing() {
        page.follows.forEach(function (off) { off(); });
        page.follows = [];
    }

    // -- The starter profiles (530-577) --

    // StartersHead (530-548), 28 under the cards and 12 over the tiles,
    // its parts 12 apart and 6 between lines: the title, PageSectionTitle
    // (ControllerIcons.xaml 120-127), a heading of level 2 at 15 in
    // SemiBold, and the hint, which takes the rest of the line from a basis
    // of 260, 2 lower, at 13 in the tertiary text and wrapping. See All
    // (538-548), a LinkButton 1 lower (App.xaml 968-989): its words at 13
    // in the hot ember, underlined, on a line of 18.85, in the link's
    // hover color under the pointer. It is read with its section's name,
    // and GetProfilesCommand with "Starters" opens Get Profiles on its
    // Starters tab (pages/profiles-get.js).
    //
    // StarterTiles (550-577): the ProfilesPage's tiles (StarterTilesItems,
    // the catalog's four the page shows, ShowStarters), in a TileGridPanel
    // of columns 230 wide at the least, 12 apart, its rows sharing the whole
    // width and as few columns as still need no more rows (FillRows and
    // Balance, Controls/TileGridPanel.cs). A tile is StarterTile
    // (ProfilesPage.xaml 162-187): corners 12, a line of 1 in the card's
    // stroke, 16,14 inside on the band's fill, the row-hover fill and the
    // steel line under the pointer and the raised fill pressed. In it the
    // starter's Name at 14 in SemiBold, cut short, on lines 20.3 tall, its
    // OutputLabel in a SmallTag (48-56), corners 5, padded 7,1, a line of 1
    // in the pill line, at 12 in the tertiary text, 6 under the name, and
    // its Description at 13 in the tertiary text, wrapping on lines 18.85
    // tall, 6 under the tag. The tile is read by its Name with its
    // Description as its help. A click sends StarterTile_Click on the
    // starter, whose lines add its profile but for a second click of a
    // double click (ProfilesPage.xaml.cs 88-103), and MainWindow adds it.
    var starters = { head: null, grid: null, src: null, key: null };

    function buildStarters(column) {
        var Kit = global.BoxPadKit;
        var headRow = starters.head = el("div", "pr-starters-head", null, column);
        var title = el("div", "pr-section-title", W.Profiles_Starters, headRow);
        title.setAttribute("role", "heading");
        title.setAttribute("aria-level", "2");
        el("div", "pr-starters-hint", W.Profiles_StartersHint, headRow);
        var all = button("pr-see-all", W.Common_SeeAll);
        all.classList.remove("ui-button");
        all.setAttribute("aria-label", W.Profiles_Starters + ": " + W.Common_SeeAll);
        all.addEventListener("click", function () { run("GetProfilesCommand", STARTERS_TAB); });
        headRow.appendChild(all);
        var grid = starters.grid = el("div", "pr-starters", null, column);
        grid.setAttribute("role", "list");
        grid.setAttribute("aria-label", W.Profiles_Starters);
        if (Kit) {
            starters.src = new Kit.Source();
            Kit.tileGrid(starters.src, grid, { min: 230, gap: 12, balance: true });
        }
    }

    function starterTile(info) {
        var b = h("button", "pr-starter");
        b.type = "button";
        b.setAttribute("role", "listitem");
        var name = typeof info.Name === "string" ? info.Name : "";
        var said = typeof info.Description === "string" ? info.Description : "";
        b.setAttribute("aria-label", name);
        if (said) b.setAttribute("aria-description", said);
        el("div", "pr-starter-name", name, b);
        el("div", "pr-starter-tag", typeof info.OutputLabel === "string" ? info.OutputLabel : "", b);
        el("div", "pr-starter-description", said, b);
        b.addEventListener("click", function () {
            var m = model();
            if (m && Array.isArray(info.$commands) && info.$commands.indexOf("StarterTile_Click") >= 0) m.invoke(info, "StarterTile_Click");
        });
        return b;
    }

    // The tiles the box sends, made again when the list changes.
    function fillStarters(root) {
        var grid = starters.grid;
        if (!grid) return;
        var view = root && root.ProfilesPage, list = view && Array.isArray(view.StarterTilesItems) ? view.StarterTilesItems : [];
        var key = list.map(function (i) { return i && i.$id; }).join(",");
        if (key === starters.key) return;
        starters.key = key;
        grid.textContent = "";
        list.forEach(function (info) { if (info && typeof info === "object") grid.appendChild(starterTile(info)); });
        if (grid.relayout) grid.relayout();
    }

    // -- The ways a profile loads by itself (579-855) --

    // WaysRow (584-855), 28 under the cards: of its three CardBorders,
    // Shortcuts, in a TileGridPanel of columns 300 wide at the least with
    // 16 between, whose rows share the whole width (FillRows), every card
    // of a row as tall as the row's tallest (Controls/TileGridPanel.cs
    // 76-111). layout() sets --cols. Shortcuts shows the Settings the cards
    // above show. Automatic Switching is left out (followWays). What the
    // card starts goes through one Source, and each shortcut's row has one
    // of its own. All of it stops when the graph or the Settings is
    // replaced.
    var ways = { box: null, src: null, shortcuts: null };

    // The stop glyph a shortcut's LearnButtonIcon holds while it records
    // (ProfileShortcutViewModel.cs 469).
    var STOP_GLYPH = String.fromCharCode(0xE71A);

    // Every ComboBox under node closes its list before node goes, so no
    // list stays open over the page with its listeners on the document
    // (pages/pad-macro-actions.js, closeLists).
    function closeLists(node) {
        var selects = node.querySelectorAll("select");
        for (var i = 0; i < selects.length; i++) if (selects[i].boxCombo) selects[i].boxCombo.close();
    }

    // A card of the row (637): CardBorder (ControllerIcons.xaml
    // 204-219), 20 in at its left, 16 over and under and 12 at its right,
    // with no margin of its own.
    function wayCard(Kit) {
        var card = Kit.cardBorder();
        card.classList.add("pr-way");
        return card;
    }

    // A card's title (640-642): CardTitle
    // (ControllerIcons.xaml 221-226), a heading of level 2, with the
    // tooltip the markup gives it.
    function wayTitle(words, tip) {
        var t = h("div", "pr-way-title", words);
        t.setAttribute("role", "heading");
        t.setAttribute("aria-level", "2");
        if (tip) t.title = tip;
        return t;
    }

    // Shortcuts (637-816): the head, a row for each of ProfileShortcuts,
    // and Add Shortcut. The head (639-658) holds the title, its tooltip the
    // card's description, and Reset All docked at the head's end
    // (QuietResetButton, App.xaml 741), its tooltip Reset Shortcuts. The
    // rows (663-801) are out of the screen reader's tree while there are
    // none (665-676). Each row is kept while its shortcut stays in the list.
    function shortcutsCard(Kit, src, s) {
        var card = wayCard(Kit);
        var head = el("div", "pr-way-head", null, card);
        head.appendChild(wayTitle(W.Profiles_Shortcuts, W.Profiles_ShortcutsDescription));
        var resetAll = Kit.resetAllButton(src, s, "ResetShortcutsCommand", fmt(W.Pad_ResetSection_Format, W.Profiles_Shortcuts));
        resetAll.classList.add("pr-way-end");
        head.appendChild(resetAll);
        var state = ways.shortcuts = { list: el("div", "pr-sc-rows", null, card), rows: [] };
        state.list.setAttribute("role", "list");
        function fillRows() {
            var kept = new Map(), next = [], made = [];
            state.rows.forEach(function (r) { kept.set(r.item, r); });
            Kit.list(s.ProfileShortcuts).forEach(function (item) {
                if (!item || typeof item !== "object" || item.$id === undefined) return;
                var r = kept.get(item);
                if (r) kept.delete(item);
                else made.push(r = shortcutRow(Kit, item));
                next.push(r);
            });
            kept.forEach(dropRow);
            next.forEach(function (r, i) {
                if (state.list.children[i] !== r.el) state.list.insertBefore(r.el, state.list.children[i] || null);
            });
            state.rows = next;
            state.list.hidden = next.length === 0;
            made.forEach(function (r) {
                if (UI && UI.upgrade) UI.upgrade(r.el);
                fitKeys(r.keys);
            });
        }
        fillRows();
        src.watch(s, "ProfileShortcuts", fillRows);
        // Add Shortcut (805-814): AddShortcut_Click (ProfilesPage.xaml.cs
        // 237-245) adds a shortcut to the next profile with no buttons.
        var add = button("quiet pr-quiet-text pr-sc-add", null);
        add.setAttribute("aria-label", W.Profiles_AddShortcut);
        add.appendChild(plusIcon());
        el("span", null, W.Profiles_AddShortcut, add);
        card.appendChild(Kit.commandButton(src, add, s, "AddShortcut_Click"));
        return card;
    }

    // Add Shortcut's plus (809-811): a Path 14 by 14 at its own
    // coordinates, stroked 1.3 with round ends in the button's color.
    function plusIcon() {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", "14");
        s.setAttribute("height", "14");
        s.setAttribute("viewBox", "0 0 14 14");
        s.setAttribute("class", "stroke-icon pr-sc-plus-icon");
        s.setAttribute("stroke-width", "1.3");
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", "M 7,3 L 7,11 M 3,7 L 11,7");
        s.appendChild(p);
        return s;
    }

    // A shortcut's row (691-798), which reads as a sentence: the action,
    // the profile for Specific Profile, when and the buttons, on and the
    // device, then Delete. Each picker's reset stands right after it. The
    // parts wrap on a narrow card (FlexLinePanel, pages/profiles.css).
    function shortcutRow(Kit, item) {
        var src = new Kit.Source();
        var r = { item: item, src: src, pickers: [], el: h("div", "pr-sc-row"), keys: null };
        r.el.setAttribute("role", "listitem");
        function part() { return el("div", "pr-sc-part", null, r.el); }
        function picker(at, prop, o) {
            var select = listPicker(Kit, src, item, prop, o);
            r.pickers.push(select);
            at.appendChild(select);
            var reset = Kit.settingReset(src, item, "ResetSettingCommand", o.label, prop);
            reset.classList.add("pr-sc-reset");
            at.appendChild(reset);
        }

        // The action (692-706), named Mode for a screen reader. Each item
        // shows its name cut with an ellipsis, its tooltip the whole name
        // (697-701). Show or Hide PadForge (ProfileShortcutViewModel.cs
        // 115) is left out.
        picker(part(), "SwitchMode", {
            items: "SwitchModes", value: "Mode", minWidth: 200, maxWidth: 280, label: W.Macro_RepeatMode, tips: true,
            leftOut: function (it) { return it.Mode === "ToggleWindow"; }
        });

        // The profile, for Specific Profile only (708-718). Its list is
        // made again as it opens (ProfileChoices_DropDownOpened,
        // ProfilesPage.xaml.cs 277-281).
        var profile = part();
        picker(profile, "TargetProfileId", {
            items: "ProfileChoices", value: "ProfileId", minWidth: 160, maxWidth: 240,
            label: W.ResetLabel_Profile, opened: "ProfileChoices_DropDownOpened"
        });
        function specific() { profile.hidden = item.IsSpecificMode !== true; }
        specific();
        src.watch(item, "IsSpecificMode", specific);

        // when, the buttons as keys, what stands after them, Record and
        // Clear (725-782). The keys' tooltip and their name for a screen
        // reader are the shortcut's buttons as one line
        // (ButtonComboDisplay).
        var combo = part();
        el("span", "pr-sc-word", W.Profiles_Shortcut_When, combo);
        var keys = r.keys = el("div", "pr-sc-keys", null, combo);
        keys.setAttribute("role", "list");
        var note = el("span", "pr-sc-note", null, combo);
        // A key for each of ComboParts (727-754): the input's name and the
        // device after it, two spaces in, with a + before every key but
        // the first.
        function drawKeys() {
            keys.textContent = "";
            var n = 0;
            Kit.list(item.ComboParts).forEach(function (p) {
                if (!p || typeof p !== "object") return;
                var key = el("div", "pr-sc-key", null, keys);
                key.setAttribute("role", "listitem");
                if (n++ > 0) el("span", "pr-sc-plus", "+", key);
                var chip = el("span", "pr-sc-chip", null, key);
                el("span", null, str(p.Name), chip);
                el("span", "pr-sc-tail", str(p.DeviceTail), chip);
            });
            fitKeys(keys);
        }
        function drawTip() {
            var t = str(item.ButtonComboDisplay);
            if (t) {
                keys.title = t;
                keys.setAttribute("aria-label", t);
            } else {
                keys.removeAttribute("title");
                keys.removeAttribute("aria-label");
            }
        }
        // What stands after the keys (755-771): None while there are none,
        // and the seconds left while it records, shown only while it says
        // something (StringToVisibilityConverter.cs 13-17).
        function drawNote() {
            var text = str(item.ComboNote);
            note.textContent = text;
            note.hidden = !text;
            note.classList.toggle("recording", item.IsRecording === true);
            note.classList.toggle("after-keys", item.HasCombo === true);
        }
        drawKeys();
        drawTip();
        drawNote();
        src.watch(item, "ComboParts", drawKeys);
        src.watch(item, "ButtonComboDisplay", drawTip);
        src.watch(item, ["ComboNote", "IsRecording", "HasCombo"], drawNote);

        // Record (772-774): RecordButton (App.xaml 1083-1110), which
        // records the shortcut's buttons, and stops while it records
        // (ShortcutLearn_Click, ProfilesPage.xaml.cs 306-355). Its face is
        // the ember dot and Record, the dot a square and the word Stop
        // while its glyph is the stop glyph. LearnButtonText names it.
        var record = button("pr-sc-record", null);
        el("span", "pr-sc-mark", null, record);
        var word = el("span", null, W.Common_Record, record);
        function drawRecord() {
            var stopping = item.LearnButtonIcon === STOP_GLYPH;
            record.classList.toggle("stop", stopping);
            word.textContent = stopping ? W.Common_Stop : W.Common_Record;
            if (item.LearnButtonText) record.setAttribute("aria-label", str(item.LearnButtonText));
            else record.removeAttribute("aria-label");
        }
        drawRecord();
        src.watch(item, ["LearnButtonIcon", "LearnButtonText"], drawRecord);
        combo.appendChild(Kit.commandButton(src, record, item, "ShortcutLearn_Click"));

        // Clear (775-781): CardIconButton, named and tipped Clear, its
        // glyph CloseLineGeometry (Resources/Shell.xaml 22) at 16 stroked
        // 1.8, which empties the buttons.
        var clear = button("quiet-reset pr-sc-clear", null);
        clear.title = W.Common_Clear;
        clear.setAttribute("aria-label", W.Common_Clear);
        clear.appendChild(UI.strokeIcon("M6 6 L18 18 M18 6 L6 18", 16, 1.8));
        combo.appendChild(Kit.commandButton(src, clear, item, "ClearCommand"));

        // on, the device (784-794), named Device for a screen reader. Its
        // list is made again as it opens (DeviceChoices_DropDownOpened,
        // ProfilesPage.xaml.cs 283-287).
        var device = part();
        el("span", "pr-sc-word", W.Profiles_Shortcut_On, device);
        picker(device, "TriggerDeviceGuid", {
            items: "DeviceChoices", value: "DeviceGuid", minWidth: 200, maxWidth: 280,
            label: W.Pad_ScopeDevice, opened: "DeviceChoices_DropDownOpened"
        });

        // Delete (795-797): QuietTextButton, against the end of its line.
        var end = part();
        end.classList.add("pr-sc-end");
        end.appendChild(Kit.commandButton(src, button("quiet pr-quiet-text pr-sc-delete", W.Common_Delete), item, "DeleteCommand"));
        return r;
    }

    function dropRow(r) {
        closeLists(r.el);
        r.src.close();
        r.pickers.forEach(function (p) { p.closeNames(); });
        r.el.remove();
    }

    // A ComboBox over one of a shortcut's lists (693-702, 710-714 and
    // 786-790), as pages/pad-macro-actions.js's picker draws one: the list
    // is ItemsSource, each item shows its DisplayName, and the box shows,
    // and a pick writes, the item's value member (SelectedValuePath and
    // SelectedValue). A new list the box sends shows at once, and so does
    // an item's new name, as the items rename in place
    // (ProfileShortcutViewModel.cs 57-82, 196-202 and 535-593). Showing a
    // list writes nothing, as the box makes a list again and puts the
    // shortcut's value back itself (146-165 and 211-240): only a pick
    // writes. o: { items, value, minWidth, maxWidth, label, tips (each
    // item shows its name through an ItemTemplate whose tooltip is the
    // name, as the box and the open list show an item through
    // select.boxItemView, controls/controls.js), opened (the call that
    // makes the list again as it opens, DropDownOpened), leftOut (true for
    // an item the list leaves out) }.
    function listPicker(Kit, src, obj, prop, o) {
        var select = h("select");
        select.setAttribute("data-ui", "ComboBox");
        select.style.minWidth = o.minWidth + "px";
        select.style.maxWidth = o.maxWidth + "px";
        select.setAttribute("aria-label", o.label);
        if (o.tips) select.boxItemView = function (opt) {
            var t = h("span", null, opt.textContent);
            t.title = opt.textContent;
            return t;
        };
        var values = [], names = null;
        function pick(v) {
            var at = values.indexOf(v);
            if (select.selectedIndex !== at) select.selectedIndex = at;
            if (UI && UI.refresh) UI.refresh(select);
        }
        function fill() {
            if (names) names.close();
            names = new Kit.Source();
            select.textContent = "";
            values = [];
            Kit.list(obj[o.items]).forEach(function (it) {
                if (!it || typeof it !== "object" || (o.leftOut && o.leftOut(it))) return;
                var opt = el("option", null, str(it.DisplayName), select);
                opt.value = String(values.length);
                values.push(it[o.value]);
                names.watch(it, "DisplayName", function (v) {
                    opt.textContent = str(v);
                    if (UI && UI.refresh) UI.refresh(select);
                });
            });
            pick(obj[prop]);
        }
        select.addEventListener("change", function () {
            var i = select.selectedIndex;
            if (i < 0 || i >= values.length) return;
            src.set(obj, prop, values[i]);
            src.settle(obj, prop, pick);
        });
        if (o.opened) select.addEventListener("dropdownopened", function () {
            if (src.has(obj, o.opened)) src.invoke(obj, o.opened);
        });
        src.watch(obj, prop, pick);
        src.watch(obj, o.items, fill);
        select.closeNames = function () {
            if (names) names.close();
            names = null;
        };
        fill();
        return select;
    }

    // The keys' WrapPanel (733-737) is as wide as its widest line (wpf
    // WrapPanel.cs 210-261), so Record stands right after the keys. A box
    // that wraps in CSS keeps all of its 420 once it wraps, so while the
    // keys take more than one line the box is set to the widest line's
    // width, rounded up. Each line keeps its keys: none is wider than the
    // widest, and a key that did not fit in 420 does not fit in less.
    function fitKeys(keys) {
        keys.style.width = "";
        var kids = keys.children;
        if (kids.length < 2) return;
        var left = keys.getBoundingClientRect().left, top = null, wraps = false, right = 0;
        for (var i = 0; i < kids.length; i++) {
            var b = kids[i].getBoundingClientRect();
            if (top === null) top = b.top;
            else if (Math.abs(b.top - top) > 0.5) wraps = true;
            right = Math.max(right, b.right - left);
        }
        if (wraps && right > 0) keys.style.width = Math.ceil(right) + "px";
    }

    // External Control (817-854): what Automation allows a launcher or a
    // script now, in the row at least 36 tall under the title, and Open
    // Automation, which shows Automation's page among the extras
    // (OpenAutomation_Click, MainWindow.xaml.cs 405).
    function externalCard(Kit, src, engine) {
        var card = wayCard(Kit);
        card.appendChild(wayTitle(W.Profiles_ExternalControlTitle, W.Profiles_ExternalControlDescription));
        var row = el("div", "pr-ext-row", null, card);
        var line = el("span", "pr-ext-line", null, row);
        function allows() { line.textContent = str(engine.AutomationAllowsLine); }
        allows();
        src.watch(engine, "AutomationAllowsLine", allows);
        var open = button("pr-ext-open", W.Profiles_OpenAutomation);
        open.addEventListener("click", function () { S.openAutomation(); });
        row.appendChild(open);
        return card;
    }

    // The row's columns for its width (TileGridPanel.cs 76-85), and the
    // shortcuts' keys again, whose fit a page put away could not measure.
    function layoutWays() {
        var box = ways.box;
        if (!box || !box.clientWidth) return;
        box.style.setProperty("--cols", Math.max(1, Math.floor((box.clientWidth + 16) / (300 + 16))));
        if (ways.shortcuts) ways.shortcuts.rows.forEach(function (r) { fitKeys(r.keys); });
    }

    // The row follows the Settings and the Dashboard of each graph, made
    // again when the Settings is replaced (follow).
    function followWays(root) {
        stopWays();
        var Kit = global.BoxPadKit, box = ways.box;
        if (!Kit || !box) return;
        var main = root && root.Main, s = main && main.Settings;
        var src = ways.src = new Kit.Source();
        // Automatic Switching (585-634), with its In front now line, is left
        // out: it switches by the game in front on the PC, which a box
        // cannot see.
        if (s && s.$id !== undefined) box.appendChild(shortcutsCard(Kit, src, s));
        // External Control works through Automation, so it shows only where
        // the box offers outside programs (S.outsidePrograms).
        var engine = root && root.Live && root.Live.Engine;
        if (S.outsidePrograms() && engine && engine.$id !== undefined && engine.AutomationAllowsLine !== undefined) box.appendChild(externalCard(Kit, src, engine));
        if (UI && UI.upgrade) UI.upgrade(box);
        layoutWays();
    }

    function stopWays() {
        if (ways.shortcuts) ways.shortcuts.rows.forEach(dropRow);
        ways.shortcuts = null;
        if (ways.src) ways.src.close();
        ways.src = null;
        if (ways.box) {
            closeLists(ways.box);
            ways.box.textContent = "";
        }
    }

    // -- A profile file dropped on the cards (ProfilesPage.xaml.cs 172-225) --

    // ProfileDropOverlay's Rectangle (513-515): corners 12, the cold wash
    // inside a cold line 1.5 thick, drawn inside the host's bounds
    // (Rectangle.cs 159-170), its dashes and gaps 4 and 3 times its
    // thickness (DashStyle.cs 34).
    function dashedRim() {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var r = document.createElementNS(NS, "rect");
        r.setAttribute("x", "0.75");
        r.setAttribute("y", "0.75");
        r.setAttribute("width", "calc(100% - 1.5px)");
        r.setAttribute("height", "calc(100% - 1.5px)");
        r.setAttribute("rx", "12");
        s.appendChild(r);
        return s;
    }

    // The drop tile (255-286): a cell of the cards' grid after the last
    // card (the CompositeCollection, 249-253), 190 tall at the least and
    // read by its words. In it a ClickBorder with corners 12 and the hand,
    // clear at rest and the card fill under the pointer, tipped Import a
    // File, a dashed line of 1 in DashLineBrush, 4 on and 3 off, and in its
    // middle, 16 in, the download line at 22 drawn 1.7 wide in the
    // secondary text, the words at 14 in SemiBold 6 under it and the kinds
    // at 13 in the tertiary text 6 under them, each centered and wrapping.
    // A click, Enter or Space (ClickBorder.cs 89-104) sends DropTile_Click
    // on root.ProfilesPage, which opens Get Profiles on Import a File
    // (ProfilesPage.xaml.cs 160-162).
    function dropTile() {
        var cell = h("div", "pr-tile-cell");
        cell.setAttribute("role", "listitem");
        cell.setAttribute("aria-label", W.Profiles_DropTile);
        var b = el("div", "pr-drop-tile", null, cell);
        b.setAttribute("role", "button");
        b.tabIndex = 0;
        b.title = W.GetProfiles_File;
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("class", "pr-tile-dash");
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var r = document.createElementNS(NS, "rect");
        r.setAttribute("x", "0.5");
        r.setAttribute("y", "0.5");
        r.setAttribute("width", "calc(100% - 1px)");
        r.setAttribute("height", "calc(100% - 1px)");
        r.setAttribute("rx", "12");
        s.appendChild(r);
        b.appendChild(s);
        var middle = el("div", "pr-tile-middle", null, b);
        middle.appendChild(Icons.line(DOWNLOAD, 22, 1.7));
        el("div", "pr-tile-words", W.Profiles_DropTile, middle);
        el("div", "pr-tile-kinds", W.Profiles_DropTileFormats, middle);
        function press() {
            var m = model(), root = m && m.root ? m.root() : null, pv = root && root.ProfilesPage;
            if (m && offers(pv, "DropTile_Click")) m.invoke(pv, "DropTile_Click");
        }
        b.addEventListener("click", press);
        b.addEventListener("keydown", function (e) {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            press();
        });
        return cell;
    }

    // IsImportableFile (175-178): a .pfprofile (ProfileTransfer.cs 24), or
    // a name another tool's config can have (ForeignConfigReader.cs 36-42),
    // whose content then decides.
    var IMPORTABLE = /\.(pfprofile|rewasd|xml|dsx)$/i;

    // The drop's files go to the box one at a time, in the order they were
    // dropped, as ImportDroppedFiles imports them in turn (218-225), and a
    // later drop's files go after them.
    var uploads = Promise.resolve();

    // Whether a drag carries a file. A browser shows a file's name only at
    // the drop, so while the drag is over the cards any file counts, where
    // PadForge asks for one it can import (IsProfileFileDrag, 181-186).
    function carriesFile(data) {
        if (!data) return false;
        if (data.items && data.items.length) {
            return Array.prototype.some.call(data.items, function (item) { return item.kind === "file"; });
        }
        return Array.prototype.indexOf.call(data.types || [], "Files") >= 0;
    }

    // Hands the box one dropped file: its bytes go to /transfer/ under its
    // name, and the token the box answers with goes to ImportDroppedFiles
    // on root.ProfilesPage, which runs PadForge's drop lines on it. A file
    // the box refuses, or one that does not reach it, is left out with no
    // word, as PadForge has none for it.
    function upload(file) {
        return fetch("/transfer/", {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            headers: { "X-PadForge-File": encodeURIComponent(file.name) },
            body: file
        }).then(function (r) {
            return r.status === 200 ? r.json() : null;
        }).then(function (answer) {
            var token = answer && typeof answer.token === "string" ? answer.token : null;
            var m = model(), r = m && m.root ? m.root() : null;
            var pageView = r && r.ProfilesPage;
            if (token && m && offers(pageView, "ImportDroppedFiles")) m.invoke(pageView, "ImportDroppedFiles", { token: token });
        });
    }

    // ImportDroppedFiles (218-225): each file Import a File takes.
    function importDropped(files) {
        files.forEach(function (file) {
            if (!file || !IMPORTABLE.test(file.name)) return;
            uploads = uploads.then(function () { return upload(file); }).catch(function () { });
        });
    }

    // ProfileGridHost (245-249) takes a drag that carries a file, and shows
    // ProfileDropOverlay while the drag is over it (ProfileList_DragEnter,
    // DragOver and DragLeave, 188-205). WPF raises a leave on the part the
    // pointer left before an enter on the part it reached (DragDrop.cs
    // 971-997), so the cue stays up while the pointer moves from one card
    // to the next. A browser raises the two the other way round, so the
    // cue goes only when the pointer leaves the host for something outside
    // it. A drop takes the cue away and imports the files (ProfileList_Drop,
    // 207-213).
    function dropHost(host, overlay) {
        host.addEventListener("dragenter", function (e) {
            var file = carriesFile(e.dataTransfer);
            if (file) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
            }
            overlay.hidden = !file;
        });
        host.addEventListener("dragover", function (e) {
            if (!carriesFile(e.dataTransfer)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            overlay.hidden = false;
        });
        host.addEventListener("dragleave", function (e) {
            if (e.relatedTarget && host.contains(e.relatedTarget)) return;
            overlay.hidden = true;
        });
        host.addEventListener("drop", function (e) {
            overlay.hidden = true;
            if (!carriesFile(e.dataTransfer)) return;
            e.preventDefault();
            importDropped(Array.prototype.slice.call(e.dataTransfer.files || []));
        });
    }

    // The page takes no drop outside the host, as only the host allows one
    // (AllowDrop, 245): a file dropped there is no file the browser opens
    // in the page's place.
    function refuseDrops(target) {
        target.addEventListener("dragover", function (e) {
            if (e.defaultPrevented || !carriesFile(e.dataTransfer)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "none";
        });
        target.addEventListener("drop", function (e) {
            if (!e.defaultPrevented && carriesFile(e.dataTransfer)) e.preventDefault();
        });
    }

    // ShowProfile (SearchNavigator.cs), for a result of Search: the profile's
    // card, which the page brings into view (shell/landing.js).
    global.padforge = global.padforge || {};
    global.padforge.profiles = {
        show: function (item) {
            var c = page.cards.filter(function (card) { return card.item === item; })[0];
            return c && c.el.isConnected ? c.el : null;
        }
    };

    S.page("profiles", {
        build: function (root) {
            var column = h("div", "page-column wide pr-page");
            column.appendChild(head());
            // ProfileGridHost (245-299), 20 under the head: the cards, read
            // as a list named Profiles, and over them the cue a dragged file
            // shows (ProfileDropOverlay, 512-519).
            var host = el("div", "pr-drop-host", null, column);
            page.grid = el("div", "pr-cards", null, host);
            page.grid.setAttribute("role", "list");
            page.grid.setAttribute("aria-label", S.words.Profiles_Title);
            page.grid.appendChild(dropTile());
            var overlay = el("div", "pr-drop-overlay", null, host);
            overlay.hidden = true;
            overlay.appendChild(dashedRim());
            el("span", null, W.Profiles_DropToImport, overlay);
            dropHost(host, overlay);
            buildStarters(column);
            ways.box = el("div", "pad-kit pr-ways", null, column);
            refuseDrops(column);
            root.appendChild(column);
            if (document.fonts && document.fonts.ready) document.fonts.ready.then(layoutWays);
            if (global.ResizeObserver) new ResizeObserver(layout).observe(page.grid);
            // The models wait for the colorways' list (pictureOf).
            if (global.BoxModel3D && global.BoxModel3D.colorways) global.BoxModel3D.colorways().then(drawPictures);
            var m = model();
            if (m && m.onGraph) m.onGraph(follow);
        },
        show: function () {
            page.shown = true;
            drawPictures();
            layout();
        },
        hide: function () { page.shown = false; }
    });

    var start = model();
    if (start && start.onGraph) start.onGraph(followDialog);
})(window);
