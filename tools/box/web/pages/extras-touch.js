// The Extras page's Touchpad Overlay and Touch Controller (PadForge's
// Views/ExtrasPage.xaml, TouchpadOverlayTile and TouchpadOverlayPage,
// TouchControllerTile and TouchControllerPage): their tiles under On Screen
// and their pages. The box draws both on its own display, over a PC's picture,
// for the fingers on a touch screen (model/screen/BoxTouch.cs). With no touch
// screen there, the status says so in one line.
//
// Left out: the Touch Controller's Display card. The box has one display, a
// screen recorder of Windows is on no box, and neither are Windows' gestures.
// Arrange is drawn by pages/extras-arrange.js.
//
// pages/extras.js holds the catalog these extras join and the parts every
// extra's page shares (BoxShell.extrasParts).
(function (window) {
    "use strict";

    var S = window.BoxShell, UI = window.BoxUI, Icons = window.BoxIcons, P = S.extrasParts;

    // PadForge's words (Strings.resx). DragHint, NoPads and Footer read the
    // box's own, since PadForge's speak of a mouse at the screen and of games
    // on the PC, and Box_NoTouchScreen is one only the box has. They come
    // with /words.js (model/PlatformWords.cs).
    var W = BoxWords({
        Common_Duplicate: "Duplicate",
        Common_Remove: "Remove",
        Dashboard_EnableTouchpadOverlay: "Enable Touchpad Overlay",
        Dashboard_TouchController: "Touch Controller",
        Dashboard_TouchpadOverlay: "Touchpad Overlay",
        Dashboard_TouchpadOverlayDescription: "An on-screen touch surface for PlayStation touchpad games, for a touch screen.",
        Dashboard_TouchpadOverlayOpacity: "Opacity",
        Dashboard_TouchpadOverlayResetPosition: "Reset Position",
        Extras_Note_TouchController: "The pad is the Touch Controller row on [Devices], mapped like any controller.",
        Extras_Note_TouchController_Macros: "Toggle Touch Controller, Show Touch Controller Pad and Touch Controller " +
            "(While Held) are steps in a controller\u2019s [Macros & Menus].",
        Extras_PlaceOnScreen: "Place on Screen",
        Extras_Tile_TouchController: "A controller you build, drawn over the game on a touch screen.",
        Extras_Tile_TouchpadOverlay: "An on-screen touch surface for PlayStation touchpad games.",
        Extras_TouchController_Arrange: "Arrange",
        Extras_TouchController_Card_Feel: "Feel",
        Extras_TouchController_Card_Look: "Look",
        Extras_TouchController_Card_Pads: "Pads",
        Extras_TouchController_DPad: "D-Pad",
        Extras_TouchController_Description: "A pad you build, over the game on a touch screen. Its controls map like " +
            "any controller\u2019s.",
        Extras_TouchController_FadeIdle: "Fade When Idle",
        Extras_TouchController_FadeIdleNote: "The pad fades this long after the last touch. The first touch brings it back.",
        Extras_TouchController_FadeWhileOther: "Fade While Another Device Plays",
        Extras_TouchController_FadeWhileOtherNote: "The pad fades while another device on the same virtual controller " +
            "sends input, such as a handheld\u2019s built-in pad.",
        Extras_TouchController_Footer: "The pad shows over windowed and borderless games. A game in exclusive full " +
            "screen hides it, so run it windowed or borderless.",
        Extras_TouchController_Labels: "Labels",
        Extras_TouchController_LabelsNote: "Follow Mapping shows what each control does on the controller it is mapped " +
            "to, in that controller\u2019s own glyphs.",
        Extras_TouchController_NewNote: "New Pad and Arrange give new sticks and D-pads these. A placed control keeps " +
            "its own, which Arrange changes.",
        Extras_TouchController_NewPad: "New Pad",
        Extras_TouchController_NewSticks: "New Sticks",
        Extras_TouchController_NoPads: "No pads yet. New Pad makes one from a starter and opens Arrange on the " +
            "screen.",
        Extras_TouchController_Opacity: "Opacity",
        Extras_TouchController_OpacityNote: "How solid the controls are at rest. A pressed control lights at full strength.",
        Extras_TouchController_PadName: "Pad Name",
        Extras_TouchController_PadShown: "Pad Shown",
        Extras_TouchController_PadShownNote: "Each profile keeps its own. A pad made with New Pad becomes the pad shown.",
        Extras_TouchController_PressRumble: "Press Rumble",
        Extras_TouchController_PressRumbleNote: "A short pulse on the rumble devices assigned to the same virtual " +
            "controller, such as a handheld\u2019s built-in pad.",
        Extras_TouchController_PressSound: "Press Sound",
        Extras_TouchController_Show: "Show Touch Controller",
        Extras_TouchController_Size: "Size",
        Extras_TouchController_Slide: "Slide Between Buttons",
        Extras_TouchController_SlideNote: "A thumb that slides off a button onto another lets go of the first and " +
            "presses the second.",
        Extras_TouchpadOverlay_DragHint: "Drag it with the right mouse button or three fingers to move it.",
        Extras_TouchpadOverlay_LookAndPlace: "Look and Place",
        Pad_ResetSection_Format: "Reset {0}",
        Settings_SecondsZeroNever: "seconds (0 = never)",
        Box_NoTouchScreen: "This shows on a touch screen connected to this device by HDMI and USB, while Use a Display is on.",
        Box_WaitsForPicture: "Shows once a PC\u2019s picture is on this device\u2019s own display."
    });

    // The tab of a controller's page that holds its macros and menus
    // (MenusTabIndex in ExtrasPage.xaml.cs).
    var MENUS_TAB = 15;

    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }

    // The two tiles. TapSingle24 stands in for MDL2's EDA4 and Games24 for its
    // E7FC, Game. They stand after the Overlays, where those are, at the head
    // of On Screen. While no touch screen is there, a tile that is on says so.
    // It looks again for that as for its status.
    function seen(words) {
        return function (vm) { return vm.HasTouchScreen === true ? str(words(vm)) : W.Box_NoTouchScreen; };
    }
    var catalog = S.extrasCatalog, at = 0;
    while (at < catalog.length && catalog[at].group !== "Screen" && catalog[at].group !== "Programs") at++;
    if (at < catalog.length && catalog[at].key === "Overlays") at++;
    catalog.splice(at, 0, {
        key: "TouchpadOverlay", group: "Screen", symbol: "TapSingle24", title: W.Dashboard_TouchpadOverlay,
        line: W.Extras_Tile_TouchpadOverlay, switchLabel: W.Dashboard_EnableTouchpadOverlay, on: "EnableTouchpadOverlay",
        status: "HasTouchScreen", statusOf: seen(function (vm) { return vm.TouchpadOverlayStatus; }),
        statusWatch: { obj: function (vm) { return vm; }, prop: "TouchpadOverlayStatus" }, page: touchpadOverlayPage,
        runs: function (vm) { return vm.HasTouchScreen === true && vm.IsTouchpadOverlayRunning === true; }
    }, {
        key: "TouchController", group: "Screen", symbol: "Games24", title: W.Dashboard_TouchController,
        line: W.Extras_Tile_TouchController, switchLabel: W.Extras_TouchController_Show, on: "EnableTouchController",
        status: "HasTouchScreen", statusOf: seen(function (vm) { return vm.TouchControllerPage && vm.TouchControllerPage.StatusLine; }),
        statusWatch: { obj: function (vm) { return vm.TouchControllerPage; }, prop: "StatusLine" }, page: touchControllerPage,
        runs: function (vm) { return vm.HasTouchScreen === true && !!vm.TouchControllerPage && vm.TouchControllerPage.IsShowing === true; }
    });

    // The status card. Its flame burns while the extra is on the screen and
    // takes touches. live(): whether its window is open. words(): PadForge's
    // own status. Both show over a PC's picture alone, and the line says so
    // while there is none (extras.js, waitsForPicture).
    function statusCard(m, on, watch, live, words) {
        var vm = m.vm, card = S.h("div", "card-border ex-status-card"), flame = S.h("span", "ex-flame");
        flame.setAttribute("aria-hidden", "true");
        card.appendChild(flame);
        var line = S.h("span", "ex-status-text");
        line.setAttribute("aria-live", "polite");
        card.appendChild(line);
        function shown() {
            var open = vm.HasTouchScreen === true && live(), waits = open && P.waitsForPicture();
            var lit = vm[on] === true && open && !waits;
            flame.textContent = "";
            flame.appendChild(Icons.flame(12, lit ? "lit" : vm[on] === true ? "cooling" : "cold", 1.2));
            flame.classList.toggle("wait", vm[on] === true && !lit);
            line.textContent = waits ? W.Box_WaitsForPicture : vm.HasTouchScreen === true ? str(words()) : W.Box_NoTouchScreen;
        }
        m.src.watch(vm, [on, "HasTouchScreen"], shown);
        m.src.watch(watch[0], watch[1], shown);
        P.onPicture(m, shown);
        shown();
        return card;
    }

    // A card with its title and Reset All.
    function cardOf(m, title, command, holder) {
        var card = S.h("div", "card-border ex-extra-card"), head = S.h("div", "ex-card-head");
        head.appendChild(S.h("h2", "ex-card-title", title));
        head.appendChild(m.kit.resetAllButton(m.src, holder || m.vm, command,
            W.Pad_ResetSection_Format.replace("{0}", function () { return title; })));
        card.appendChild(head);
        return card;
    }

    function note(words) { return S.h("div", "ex-small ex-to-note", words); }

    // -- The Touchpad Overlay's page --

    function touchpadOverlayPage(m, x) {
        var vm = m.vm, kit = m.kit, page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(P.crumb(m, x.title));
        page.appendChild(P.pageHead(m, x, W.Dashboard_TouchpadOverlayDescription));
        page.appendChild(statusCard(m, x.on, [vm, ["IsTouchpadOverlayRunning", "TouchpadOverlayStatus"]],
            function () { return vm.IsTouchpadOverlayRunning === true; }, function () { return vm.TouchpadOverlayStatus; }));

        // Look and Place: the opacity on its slider and typed as a percent,
        // and the surface put back in the middle.
        var card = cardOf(m, W.Extras_TouchpadOverlay_LookAndPlace, "ResetTouchpadOverlayCardCommand");
        var opacity = P.row(m, W.Dashboard_TouchpadOverlayOpacity);
        opacity.add(
            kit.uiSlider(m.src, vm, "TouchpadOverlayOpacity",
                { min: 0, max: 1, small: 0.05, large: 0.1, label: W.Dashboard_TouchpadOverlayOpacity, cls: "ex-to-slider" }),
            kit.valueEdit(m.src, vm, "TouchpadOverlayOpacityPercent",
                { int: true, label: W.Dashboard_TouchpadOverlayOpacity, box: "dz-value-edit", cls: "ex-to-edit" }),
            kit.unit("%"), kit.settingReset(m.src, vm, "ResetOpacityCommand", W.Dashboard_TouchpadOverlayOpacity));
        card.appendChild(opacity);
        var place = P.row(m, W.Extras_PlaceOnScreen), put = S.h("button", "ui-button ex-button", W.Dashboard_TouchpadOverlayResetPosition);
        put.type = "button";
        kit.commandButton(m.src, put, vm, "ResetTouchpadOverlayPositionCommand");
        place.add(put);
        card.appendChild(place);
        card.appendChild(note(W.Extras_TouchpadOverlay_DragHint));
        page.appendChild(card);
        return page;
    }

    // -- The Touch Controller's page --
    // Its own view model is the Dashboard's TouchControllerPage.

    function touchControllerPage(m, x) {
        var vm = m.vm, own = vm.TouchControllerPage, page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(P.crumb(m, x.title));
        page.appendChild(P.pageHead(m, x, W.Extras_TouchController_Description));
        if (!own) return page;
        page.appendChild(statusCard(m, x.on, [own, ["IsShowing", "StatusLine"]],
            function () { return own.IsShowing === true; }, function () { return own.StatusLine; }));
        page.appendChild(padsCard(m, own));
        page.appendChild(lookCard(m, own));
        page.appendChild(feelCard(m, own));
        page.appendChild(P.linkNote(W.Extras_Note_TouchController, "#/devices"));
        var macros = P.linkNote(W.Extras_Note_TouchController_Macros, function () { openMenus(m); });
        macros.classList.add("ex-to-next");
        page.appendChild(macros);
        page.appendChild(S.h("div", "ex-small ex-note", W.Extras_TouchController_Footer));
        // Asked now so it listens, for a press of the links by the keyboard.
        m.src.keyboardLast();
        S.touchArrange(m, page);
        return page;
    }

    // OpenFirstControllerMenus: the first controller of the sidebar opens at
    // its menus, or Home where there is none.
    function openMenus(m) {
        var first = S.navItems()[0], keys = S.keyboardLast();
        if (!first) {
            S.go("#/home");
            return;
        }
        var pad = first.PadIndex >= 0 ? S.padOf(first.PadIndex) : null;
        if (pad) m.src.set(pad, "SelectedConfigTab", MENUS_TAB);
        if (keys) window.padforge.pad.takeSectionFocus();
        S.go("#/pad/" + (first.PadIndex + 1), keys);
    }

    // Pads: New Pad at the head opens the starters, Pad Shown is the profile's
    // choice, and each pad has a line with its picture.
    function padsCard(m, own) {
        var kit = m.kit, card = S.h("div", "card-border ex-extra-card"), head = S.h("div", "ex-card-head");
        head.appendChild(S.h("h2", "ex-card-title", W.Extras_TouchController_Card_Pads));
        var add = S.h("button", "ui-button ex-button ex-to-new");
        add.type = "button";
        add.setAttribute("aria-haspopup", "menu");
        add.appendChild(Icons.shape(Icons.LINES.plus, 14, { stroke: 2, cls: "line-shape" }));
        add.appendChild(S.h("span", null, W.Extras_TouchController_NewPad));
        add.addEventListener("click", function () {
            kit.contextMenu(add, ["FullGamepad", "Racing", "Handheld", "TouchArea"].map(function (starter) {
                return { words: str(own["Starter" + starter]), enabled: m.src.has(own, "NewPadCommand"),
                    run: function () { m.src.invoke(own, "NewPadCommand", starter); } };
            }));
        });
        head.appendChild(add);
        card.appendChild(head);
        var shown = P.row(m, W.Extras_TouchController_PadShown);
        shown.add(kit.fillsSlot(window.BoxMacroActions.picker(m.src, own, "PadShown", {
            items: function () { return own.PadChoices; }, display: "Label", value: "Id",
            label: W.Extras_TouchController_PadShown, watch: [own, "PadChoices"]
        }), 300), P.reset(m, "TouchControllerPadId", W.Extras_TouchController_PadShown));
        card.appendChild(shown);
        card.appendChild(note(W.Extras_TouchController_PadShownNote));
        var none = S.h("div", "ex-small ex-to-none", W.Extras_TouchController_NoPads);
        card.appendChild(none);
        // A pad keeps its line while it is in the list, so a name that is being
        // typed and the button that was pressed stay as they are.
        var lines = S.h("div", "ex-to-pads"), kept = new Map();
        card.appendChild(lines);
        function filled() {
            var now = list(own.Pads);
            kept.forEach(function (line, p) {
                if (now.indexOf(p) >= 0) return;
                line.src.close();
                line.el.remove();
                kept.delete(p);
            });
            now.forEach(function (p, i) {
                var line = kept.get(p);
                if (!line) {
                    kept.set(p, line = padLine(m, p));
                    if (UI && UI.upgrade) UI.upgrade(line.el);
                }
                if (lines.children[i] !== line.el) lines.insertBefore(line.el, lines.children[i] || null);
            });
            none.hidden = own.HasNoPads !== true;
        }
        m.src.watch(own, ["Pads", "HasNoPads"], filled);
        m.src.offs.push(function () { kept.forEach(function (line) { line.src.close(); }); });
        filled();
        return card;
    }

    // A pad's line: its picture on a well, its name typed over in place with
    // Pad Shown under it while the profile shows it, then Arrange, Duplicate
    // and Remove.
    function padLine(m, p) {
        var kit = m.kit, src = new kit.Source(), line = S.h("div", "ex-to-pad");
        var well = S.h("div", "ex-to-well"), picture = S.h("img");
        picture.draggable = false;
        well.appendChild(picture);
        line.appendChild(well);
        var who = S.h("div", "ex-to-who"), name = S.h("input", "text-box ex-peer-name ex-to-name");
        name.type = "text";
        name.maxLength = 40;
        name.setAttribute("aria-label", W.Extras_TouchController_PadName);
        who.appendChild(name);
        var chosen = S.h("div", "ex-to-chosen", W.Extras_TouchController_PadShown);
        who.appendChild(chosen);
        line.appendChild(who);
        var buttons = S.h("div", "ex-to-buttons");
        [[W.Extras_TouchController_Arrange, "ArrangeCommand"], [W.Common_Duplicate, "DuplicateCommand"],
            [W.Common_Remove, "RemoveCommand"]].forEach(function (b) {
            var button = S.h("button", "ui-button ex-button", b[0]);
            button.type = "button";
            buttons.appendChild(kit.commandButton(src, button, p, b[1]));
        });
        line.appendChild(buttons);
        // The name is written when the focus leaves and on Enter, and Escape
        // brings back the pad's own (PeerName_KeyDown).
        function commit() { if (name.value !== str(p.Name)) src.set(p, "Name", name.value); }
        name.addEventListener("blur", commit);
        name.addEventListener("keydown", function (e) {
            if (e.key === "Enter") commit();
            else if (e.key === "Escape") {
                name.value = str(p.Name);
                e.stopPropagation();
            } else return;
            e.preventDefault();
        });
        function update() {
            if (document.activeElement !== name) name.value = str(p.Name);
            picture.alt = str(p.Name);
            chosen.hidden = p.IsChosen !== true;
            var url = str(p.Picture);
            picture.hidden = !url;
            if (url && picture.getAttribute("src") !== url) picture.src = url;
        }
        src.watch(p, ["Name", "IsChosen", "Picture"], update);
        update();
        return { el: line, src: src };
    }

    function lookCard(m, own) {
        var kit = m.kit, card = cardOf(m, W.Extras_TouchController_Card_Look, "ResetLookCommand", own);
        card.appendChild(percentRow(m, "TouchControllerOpacityPercent", W.Extras_TouchController_Opacity, 10, 100));
        card.appendChild(note(W.Extras_TouchController_OpacityNote));
        var fade = P.row(m, W.Extras_TouchController_FadeIdle);
        fade.add(
            kit.valueEdit(m.src, m.vm, "TouchControllerFadeIdleSeconds",
                { int: true, label: W.Extras_TouchController_FadeIdle, box: "dz-value-edit", cls: "ex-to-edit ex-to-first" }),
            kit.unit(W.Settings_SecondsZeroNever), P.reset(m, "TouchControllerFadeIdleSeconds", W.Extras_TouchController_FadeIdle));
        card.appendChild(fade);
        card.appendChild(note(W.Extras_TouchController_FadeIdleNote));
        card.appendChild(switchRow(m, "TouchControllerFadeWhileOtherPlays", W.Extras_TouchController_FadeWhileOther));
        card.appendChild(note(W.Extras_TouchController_FadeWhileOtherNote));
        card.appendChild(percentRow(m, "TouchControllerSizePercent", W.Extras_TouchController_Size, 50, 200));
        card.appendChild(pickRow(m, own.LabelNames, "TouchControllerLabelsIndex", W.Extras_TouchController_Labels));
        card.appendChild(note(W.Extras_TouchController_LabelsNote));
        return card;
    }

    function feelCard(m, own) {
        var card = cardOf(m, W.Extras_TouchController_Card_Feel, "ResetFeelCommand", own);
        card.appendChild(pickRow(m, own.StickNames, "TouchControllerNewSticksIndex", W.Extras_TouchController_NewSticks));
        card.appendChild(pickRow(m, own.DpadNames, "TouchControllerNewDpadsIndex", W.Extras_TouchController_DPad));
        card.appendChild(note(W.Extras_TouchController_NewNote));
        card.appendChild(switchRow(m, "TouchControllerSlideBetweenButtons", W.Extras_TouchController_Slide));
        card.appendChild(note(W.Extras_TouchController_SlideNote));
        card.appendChild(switchRow(m, "TouchControllerPressSound", W.Extras_TouchController_PressSound));
        card.appendChild(switchRow(m, "TouchControllerPressRumble", W.Extras_TouchController_PressRumble));
        card.appendChild(note(W.Extras_TouchController_PressRumbleNote));
        return card;
    }

    // A percent on a slider 240 wide at the most, typed in place, and its
    // reset.
    function percentRow(m, prop, label, min, max) {
        var kit = m.kit, r = P.row(m, label);
        r.add(
            kit.uiSlider(m.src, m.vm, prop,
                { min: min, max: max, tick: 1, snap: true, small: 5, large: 10, int: true, label: label, cls: "ex-to-slider" }),
            kit.valueEdit(m.src, m.vm, prop, { int: true, label: label, box: "dz-value-edit", cls: "ex-to-edit" }),
            kit.unit("%"), P.reset(m, prop, label));
        return r;
    }

    function switchRow(m, prop, label) {
        var r = P.row(m, label);
        r.add(m.kit.switchCheck(m.src, m.vm, prop, label), P.reset(m, prop, label));
        return r;
    }

    // A choice by its place in a list of names, up to 300 wide.
    function pickRow(m, names, prop, label) {
        var r = P.row(m, label);
        var combo = m.kit.comboBox(m.src, m.vm, prop, list(names).map(function (n) { return { text: str(n) }; }), { label: label, byIndex: true });
        r.add(m.kit.fillsSlot(combo, 300), P.reset(m, prop, label));
        return r;
    }
})(window);
