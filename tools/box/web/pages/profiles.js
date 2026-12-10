// The Profiles page (Views/ProfilesPage.xaml and ProfilesPage.xaml.cs,
// bb59658c8): the head with New Profile, then a card for each profile. It
// shows root.Main.Settings, PadForge's SettingsViewModel, as the box sends
// it: ProfileItems, a ProfileListItem for each profile, and the commands a
// card runs on its item (SettingsViewModel.cs 2537-2611).
//
// Left out until the box carries them: Get
// Profiles and the drop tile, which import a file, and Export, which
// writes one. The controllers' pictures are left out too, and their place
// shows the type's symbol, as PadForge's does for a type with no picture.
(function (global) {
    "use strict";

    var S = global.BoxShell;
    var UI = global.BoxUI;
    var Icons = global.BoxIcons;

    function model() { return global.padforge && global.padforge.model; }

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var W = {
        Common_Cancel: "Cancel",                                     // 63
        Common_Delete: "Delete",                                     // 64
        Common_More: "More",                                         // 79
        Common_MoreCount_Format: "+{0}",                             // 349
        Dashboard_SlotCard_Configure: "Configure this controller",   // 385
        Profiles_Subtitle: "A profile is a full setup: its controllers, mappings and tuning.", // 3560
        Profiles_NoSlots: "No controllers",                          // 3577
        Profiles_New: "New Profile",                                 // 3581
        Profiles_SaveAs: "Save As\u2026",                             // 3582
        Profiles_SaveHere: "Save Current Setup Here",                // 3583
        Profiles_Edit: "Edit\u2026",                                  // 3584
        Profiles_Load: "Load",                                       // 3585
        Profiles_BuiltIn: "Built-in",                                // 3586
        Profiles_Card_NoGame: "No game set",                         // 3587
        Profiles_Active: "Active",                                   // 3590
        Profiles_CardMore_Format: "More for {0}",                    // 3591
        Profiles_DeleteConfirmTitle_Format: "Delete {0}?",           // 3592
        Profiles_DeleteConfirmGames: "The profile and its auto-switch rule are removed. This cannot be undone.", // 3593
        Profiles_DeleteConfirmNoGames: "The profile is removed. This cannot be undone.", // 3594
        Profiles_SaveHereConfirm_Format: "Replace the setup saved in \u201c{0}\u201d with the current one? Its name and its games stay.", // 3595
        Profiles_SaveHereConfirm_Action: "Replace"                   // 3596
    };

    var NS = "http://www.w3.org/2000/svg";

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
    var page = { grid: null, settings: null, cards: [], follows: [] };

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

    // The shared confirm (Views/ConfirmDialog.xaml 9-23, .cs 56-65): the
    // question as its title, what happens under it, and Cancel first with
    // the first focus, so Enter and Esc both land on it. Both of the
    // page's confirms keep the action's danger look (ConfirmKind's
    // default, Destructive).
    function confirm(title, message, action) {
        var asked = UI.ContentDialog.show({
            title: title,
            content: message,
            primaryButtonText: action,
            primaryAppearance: "ember-destructive",
            closeButtonText: W.Common_Cancel
        });
        var smokes = document.querySelectorAll(".ui-dialog-smoke");
        var foot = smokes.length ? smokes[smokes.length - 1].querySelector(".ui-dialog-foot") : null;
        if (foot && foot.children.length > 1) {
            var cancel = foot.lastElementChild;
            foot.insertBefore(cancel, foot.firstElementChild);
            cancel.focus();
        }
        return asked;
    }

    // OnDeleteProfile (MainWindow.xaml.cs 7081-7105): the question names
    // the profile, and the line under it names the auto-switch rule only
    // for a profile that has games. Then DeleteProfileCommand on the card's
    // item.
    function confirmDelete(item) {
        confirm(fmt(W.Profiles_DeleteConfirmTitle_Format, str(item.Name)),
            str(item.ExecutablePaths) ? W.Profiles_DeleteConfirmGames : W.Profiles_DeleteConfirmNoGames,
            W.Common_Delete).then(function (result) {
            if (result === "primary" && listed(item)) run("DeleteProfileCommand", item);
        });
    }

    // OnSaveSetupHere (MainWindow.xaml.cs 7133-7151): Save Current Setup
    // Here as the question, the profile named in the line under it, and
    // Replace. Then SaveSetupHereCommand on the card's item.
    function confirmSaveHere(item) {
        confirm(W.Profiles_SaveHere, fmt(W.Profiles_SaveHereConfirm_Format, str(item.Name)),
            W.Profiles_SaveHereConfirm_Action).then(function (result) {
            if (result === "primary" && listed(item)) run("SaveSetupHereCommand", item);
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
    // style (App.xaml 1565-1567): Placement Bottom puts the popup's top
    // left at the button's bottom left, above the button where the
    // viewport has no room under it, and moves it left where it would pass
    // the viewport's right edge. The popup is the menu with 30 around it
    // (EffectThicknessDecorator.cs), so the menu stands 30 right of and
    // under that corner.
    //
    // As WPF's menu does: the focus goes to the menu itself with no item
    // current (ContextMenu.cs 510-530 and 592-622). Down then goes to the
    // first item and Up to the last (ContextMenu.cs 407-440), and Tab and
    // the arrows go round its enabled items (ContextMenu.xaml 41-43). Enter
    // runs the current item (MenuItem.cs 1915-1921). Space, Home and End do
    // nothing. The pointer over an enabled item makes it current, and
    // leaving it lets it go. Escape closes the menu (MenuBase.cs 438-455).
    // A press of the left or right button outside it closes it and goes no
    // further, since the menu holds the mouse (MenuBase.cs 151-181), and so
    // the wheel scrolls nothing under it while it is open. Closed, the
    // focus goes back to where it was.

    var SEPARATOR = {};
    var openMenu = null;   // { close } of the menu that is open
    var swallow = null;    // the rest of the press that closed one

    function endSwallow() {
        if (!swallow) return;
        var s = swallow;
        swallow = null;
        s.types.forEach(function (type) { global.removeEventListener(type, s.eat, true); });
        global.removeEventListener("pointerdown", s.next, true);
        global.removeEventListener("keydown", s.next, true);
    }

    // The release, click and context menu of the press that closed a menu
    // reach nothing, as the menu's capture took them. They end with the
    // left button's click or the right button's context menu, or with the
    // next press or key.
    function swallowRest(which) {
        endSwallow();
        var last = which === 2 ? "contextmenu" : "click";
        var s = swallow = {
            types: ["pointerup", "mouseup", "click", "auxclick", "contextmenu"],
            eat: function (e) {
                e.stopPropagation();
                e.preventDefault();
                if (e.type === last && swallow === s) endSwallow();
            },
            next: function () { if (swallow === s) endSwallow(); }
        };
        s.types.forEach(function (type) { global.addEventListener(type, s.eat, true); });
        global.addEventListener("pointerdown", s.next, true);
        global.addEventListener("keydown", s.next, true);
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

        var r = anchor.getBoundingClientRect();
        var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        var x = r.left, y = r.bottom;
        if (y + popup.offsetHeight > vh) y = Math.max(0, r.top - popup.offsetHeight);
        if (x + popup.offsetWidth > vw) x = Math.max(0, vw - popup.offsetWidth);
        popup.style.left = x + "px";
        popup.style.top = y + "px";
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
        entries.forEach(function (e) {
            bag.listen(e.node, "mouseenter", function () { if (e.it.enabled) setCurrent(e); });
            bag.listen(e.node, "mouseleave", function () { if (current === e) setCurrent(null); });
            bag.listen(e.node, "mousedown", function (ev) { ev.preventDefault(); });
            bag.listen(e.node, "click", function () { if (e.it.enabled) runItem(e); });
        });
        bag.listen(global, "pointerdown", function (e) {
            if (menu.contains(e.target)) return;
            e.stopPropagation();
            e.preventDefault();
            if (e.button !== 0 && e.button !== 2) return;
            close();
            swallowRest(e.button);
        }, true);
        bag.listen(global, "wheel", function (e) {
            if (!menu.contains(e.target)) e.preventDefault();
        }, { capture: true, passive: false });

        var api = { close: close };
        openMenu = api;
        anchor.setAttribute("aria-expanded", "true");
        menu.focus({ preventScroll: true });
        return api;
    }

    // The menu of a card's More (369-388), on the card's own profile:
    // Edit, Save As, Save Current Setup Here, then a separator and Delete
    // in the danger ink, each shown by its gate on the item. Each runs its
    // command on the item (ProfileMenu_Click, ProfilesPage.xaml.cs
    // 133-147), and Save Here and Delete ask first (MainWindow.xaml.cs
    // 7081-7151). Export (379-380) is left out.
    function menuItems(item) {
        var edit = item.CanEdit === true;
        return [
            { words: W.Profiles_Edit, hidden: !edit, enabled: offers(page.settings, "EditProfileCommand"),
                run: function () { run("EditProfileCommand", item); } },
            { words: W.Profiles_SaveAs, hidden: item.ShowsSaveAs !== true, enabled: offers(page.settings, "SaveAsProfileCommand"),
                run: function () { run("SaveAsProfileCommand", item); } },
            { words: W.Profiles_SaveHere, hidden: item.ShowsSaveHere !== true, enabled: offers(page.settings, "SaveSetupHereCommand"),
                run: function () { confirmSaveHere(item); } },
            { separator: true, hidden: !edit },
            { words: W.Common_Delete, danger: true, hidden: !edit, enabled: offers(page.settings, "DeleteProfileCommand"),
                run: function () { confirmDelete(item); } }
        ];
    }

    // Whether a card's menu holds an item. With Export left out, Default's
    // card has none while another profile is the active one, and its More
    // is left out then.
    function hasMenu(item) {
        return item.CanEdit === true || item.ShowsSaveAs === true || item.ShowsSaveHere === true;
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

    // One controller of the profile (ProfileStill, 66-157): a stage with
    // its floor light and its cool light, and the type's symbol at 64 at
    // the most, kept 6 inside the picture's room of 8 by 6 from the
    // stage's edge (94-110). Under the stage, 6 down and centered, the
    // type's symbol on its tile of 20, the type's name, which trims, and
    // the number, which does not (125-143). On the active profile's card
    // the stage is lit and opens the controller's page (116-121, 145-156).
    function still(c, ctl) {
        var s = { ctl: ctl };
        var node = s.el = h("div", "pr-still");
        node.setAttribute("role", "listitem");
        var box = s.box = el("div", "pr-stage-box", null, node);
        var stage = el("div", "pr-stage", null, box);
        el("div", "pr-floor", null, stage);
        el("div", "pr-cool", null, stage);
        s.symbol = el("div", "pr-symbol", null, stage);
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
        return s;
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
        var more = c.more.hidden ? 0 : c.more.offsetWidth + 6;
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

        // The game line (450-475): No game set, or the games that load the
        // profile, the count of the rest in a cell of its own, which never
        // trims, and every game in the tooltip.
        c.noGame = el("div", "pr-game", W.Profiles_Card_NoGame, main);
        c.games = el("div", "pr-game pr-games", null, main);
        c.lead = el("span", "pr-game-lead", null, c.games);
        c.gameNames = el("span", "pr-game-names", null, c.games);
        c.extra = el("span", "pr-game-extra", null, c.games);
        c.tail = el("span", "pr-game-tail", null, c.games);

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

        var games = item.HasExecutables === true;
        c.noGame.hidden = games;
        c.games.hidden = !games;
        var all = str(item.Executables);
        if (all) c.games.title = all;
        else c.games.removeAttribute("title");
        c.lead.textContent = str(item.GameLead);
        c.gameNames.textContent = str(item.GameNames);
        c.extra.textContent = str(item.GameExtra);
        c.extra.hidden = !str(item.GameExtra);
        c.tail.textContent = str(item.GameTail);

        c.noSlots.hidden = item.HasNoSlots !== true;

        var key = focusKey(node);
        c.activeMark.hidden = !active;
        c.load.hidden = item.ShowsLoad !== true;

        c.more.hidden = !hasMenu(item);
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
        c.el.remove();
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
            }
        }
        fill();
    }

    function stopFollowing() {
        page.follows.forEach(function (off) { off(); });
        page.follows = [];
    }

    S.page("profiles", {
        build: function (root) {
            var column = h("div", "page-column wide pr-page");
            column.appendChild(head());
            // ProfileGridHost (245-299), 20 under the head: the cards, read
            // as a list named Profiles.
            page.grid = el("div", "pr-cards", null, column);
            page.grid.setAttribute("role", "list");
            page.grid.setAttribute("aria-label", S.words.Profiles_Title);
            root.appendChild(column);
            if (global.ResizeObserver) new ResizeObserver(layout).observe(page.grid);
            var m = model();
            if (m && m.onGraph) m.onGraph(follow);
        },
        show: function () { layout(); }
    });
})(window);
