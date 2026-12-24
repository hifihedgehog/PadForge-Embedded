// The Extras page's Overlays (PadForge's Views/ExtrasPage.xaml, OverlaysTile
// and OverlaysPage): the tile under On Screen and the page with its head, the
// card of what shows and the card of how long. The box draws the overlays on
// its own display (model/screen/OverlayLayers.cs), where PadForge draws them
// over the game.
//
// The Output row and its RivaTuner line are left out. RivaTuner Statistics
// Server draws inside a game on the PC it runs on, and the note in their place
// says so and where the overlays show here.
//
// pages/extras.js holds the catalog this extra joins and the parts every
// extra's page shares (BoxShell.extrasParts).
(function (window) {
    "use strict";

    var S = window.BoxShell, P = S.extrasParts;

    // PadForge's words (Strings.resx). The output's note reads the box's own,
    // and the last line is one only the box has. Both come with /words.js
    // (model/PlatformWords.cs).
    var W = BoxWords({
        Common_Seconds: "seconds",
        Extras_Tile_Overlays: "Show menus, layers, profile switches and device connections while you play.",
        Extras_Note_Overlays: "A menu\u2019s own place, size and opacity are set on the menu, in a controller\u2019s " +
            "[Macros & Menus] section.",
        Extras_Overlays_WhatShows: "What Shows",
        Extras_Overlays_MenuHint: "The ring, grid or bar of a menu while it is open.",
        Extras_Overlays_ShiftLayerHint: "The layer\u2019s name when a shift layer turns on, for the time that layer sets.",
        Extras_Overlays_ProfileHint: "The profile\u2019s name when the profile changes.",
        Extras_Overlays_ControllersOverlayHint: "Whether the virtual controllers just turned on or off, from the " +
            "shortcut or a macro.",
        Extras_Overlays_DeviceDisconnectedHint: "A mapped device\u2019s name when it disconnects.",
        Extras_Overlays_DeviceConnectedHint: "A mapped device\u2019s name and the virtual controllers it drives, when " +
            "it connects.",
        Extras_Overlays_UnmappedDeviceHint: "A device\u2019s name when it connects and no virtual controller uses it.",
        Extras_Overlays_UnmappedKinds: "Device Kinds",
        Extras_Overlays_DurationOutput: "Duration and Output",
        Extras_Overlays_Duration: "Duration",
        Extras_Overlays_DurationNote: "How long the profile, controller and device overlays stay. A disconnect, " +
            "and the note that a device watches this PC, stay twice as long. The Shift Layer Flyout stays as long as " +
            "its layer sets.",
        Extras_Overlays_OutputNote: "RivaTuner Statistics Server draws the overlays inside a game, exclusive " +
            "fullscreen included. The Menu Overlay always shows in PadForge\u2019s window.",
        Extras_Overlays_SavedInProfile: "Every setting on this page is saved in the profile, so each game\u2019s " +
            "profile keeps its own.",
        DeviceType_Gamepad: "Gamepad",
        DeviceType_Joystick: "Joystick",
        DeviceType_Wheel: "Wheel",
        DeviceType_Mouse: "Mouse",
        DeviceType_Keyboard: "Keyboard",
        Devices_Filter_Other: "Other",
        Pad_ResetSection_Format: "Reset {0}",
        Dashboard_MenuOverlay: "Menu Overlay",
        Dashboard_Overlays: "Overlays",
        Dashboard_OverlaysDescription: "On-screen indicators PadForge shows while you play. Turning one off never " +
            "changes behavior, only whether it is shown.",
        Dashboard_ShiftLayerFlyout: "Shift Layer Flyout",
        Dashboard_ProfileOverlay: "Profile Switch Overlay",
        Dashboard_ControllersOverlay: "Controllers On or Off",
        Dashboard_DeviceDisconnectedOverlay: "Device Disconnected Overlay",
        Dashboard_DeviceConnectedOverlay: "Device Connected Overlay",
        Dashboard_UnmappedDeviceOverlay: "Unmapped Device Overlay",
        Dashboard_MenuOverlayDescription: "Show the on-screen ring or grid while a radial or touch menu is engaged. " +
            "Menus still fire with the overlay off.",
        Box_Overlays_NoDisplay: "PadForge is not on a display now, so no overlay shows."
    });

    // The tab of a controller's page that holds its menus (MenusTabIndex in
    // ExtrasPage.xaml.cs).
    var MENUS_TAB = 15;

    // OverlaysTile. Navigation24 stands in for MDL2's E700, GlobalNavButton.
    // The overlays have a switch each and no single one, so the extra is on
    // while any of them is. The On Screen group stands before With Other
    // Programs, and the Overlays are its first.
    var catalog = S.extrasCatalog, at = 0;
    while (at < catalog.length && catalog[at].group !== "Screen" && catalog[at].group !== "Programs") at++;
    catalog.splice(at, 0, {
        key: "Overlays", group: "Screen", symbol: "Navigation24", title: W.Dashboard_Overlays,
        line: W.Extras_Tile_Overlays, switchLabel: W.Dashboard_Overlays, on: "OverlaysAnyEnabled",
        page: overlaysPage, resetCommand: "ResetOverlaysCommand"
    });

    // OverlaysPage: the crumb, the head with the switch, the two cards, the
    // line on profiles and the way to a menu's own settings.
    function overlaysPage(m, x) {
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(P.crumb(m, x.title));
        page.appendChild(P.pageHead(m, x, W.Dashboard_OverlaysDescription));
        page.appendChild(showsCard(m));
        page.appendChild(timingCard(m));
        page.appendChild(S.h("div", "ex-small ex-note", W.Extras_Overlays_SavedInProfile));
        page.appendChild(P.linkNote(W.Extras_Note_Overlays, function () { openMenus(m); }));
        // Asked now so it listens, for a press of the link by the keyboard.
        m.src.keyboardLast();
        return page;
    }

    // A card with its title and Reset All.
    function cardOf(m, title, command) {
        var card = S.h("div", "card-border ex-extra-card"), head = S.h("div", "ex-card-head");
        head.appendChild(S.h("h2", "ex-card-title", title));
        head.appendChild(m.kit.resetAllButton(m.src, m.vm, command,
            W.Pad_ResetSection_Format.replace("{0}", function () { return title; })));
        card.appendChild(head);
        return card;
    }

    // What Shows: a row for each overlay, with a drawing of what it turns on,
    // its name and what it shows, and under the last the kinds of device that
    // overlay names.
    function showsCard(m) {
        var card = cardOf(m, W.Extras_Overlays_WhatShows, "ResetOverlaysCommand");
        card.classList.add("ex-ov-shows");
        [
            ["EnableMenuOverlay", MENU, W.Dashboard_MenuOverlay, W.Extras_Overlays_MenuHint, W.Dashboard_MenuOverlayDescription],
            ["EnableShiftLayerFlyout", SHIFT, W.Dashboard_ShiftLayerFlyout, W.Extras_Overlays_ShiftLayerHint],
            ["EnableProfileOverlay", PROFILE, W.Dashboard_ProfileOverlay, W.Extras_Overlays_ProfileHint],
            ["EnableControllersOverlay", CONTROLLERS, W.Dashboard_ControllersOverlay, W.Extras_Overlays_ControllersOverlayHint],
            ["EnableDeviceDisconnectedOverlay", DISCONNECTED, W.Dashboard_DeviceDisconnectedOverlay, W.Extras_Overlays_DeviceDisconnectedHint],
            ["EnableDeviceConnectedOverlay", CONNECTED, W.Dashboard_DeviceConnectedOverlay, W.Extras_Overlays_DeviceConnectedHint],
            ["EnableUnmappedDeviceOverlay", UNMAPPED, W.Dashboard_UnmappedDeviceOverlay, W.Extras_Overlays_UnmappedDeviceHint]
        ].forEach(function (r) { card.appendChild(overlayRow(m, r[0], r[1], r[2], r[3], r[4])); });
        card.appendChild(kindsRow(m));
        return card;
    }

    function overlayRow(m, prop, shapes, name, hint, tip) {
        var r = m.kit.settingRow({ minHeight: 64 }), words = wordsColumn();
        var label = S.h("div", "ex-ov-name", name);
        if (tip) label.title = tip;
        words.appendChild(label);
        words.appendChild(S.h("div", "ex-small", hint));
        r.add(preview(shapes), words, m.kit.switchCheck(m.src, m.vm, prop, name, tip), P.reset(m, prop, name));
        return r;
    }

    function wordsColumn() {
        var words = S.h("div", "ex-ov-words");
        words.setAttribute("data-fills", "");
        return words;
    }

    // The kinds the unmapped device overlay names, in the Devices page's
    // words, which rest while that overlay is off.
    var KINDS = [["UnmappedOverlayGamepads", W.DeviceType_Gamepad], ["UnmappedOverlayJoysticks", W.DeviceType_Joystick],
        ["UnmappedOverlayWheels", W.DeviceType_Wheel], ["UnmappedOverlayKeyboards", W.DeviceType_Keyboard],
        ["UnmappedOverlayMice", W.DeviceType_Mouse], ["UnmappedOverlayOthers", W.Devices_Filter_Other]];
    function kindsRow(m) {
        var r = m.kit.settingRow(), words = wordsColumn(), wrap = S.h("div", "ex-ov-kinds");
        words.classList.add("ex-ov-kinds-column");
        words.appendChild(S.h("div", "ex-small", W.Extras_Overlays_UnmappedKinds));
        var boxes = KINDS.map(function (k) { return P.checkBox(m, k[0], k[1]); });
        boxes.forEach(function (b) { wrap.appendChild(b); });
        words.appendChild(wrap);
        function rests() {
            boxes.forEach(function (b) { b.setEnabled(m.vm.EnableUnmappedDeviceOverlay === true); });
        }
        m.src.watch(m.vm, "EnableUnmappedDeviceOverlay", rests);
        rests();
        r.add(S.h("div", "ex-ov-gap"), words, P.reset(m, "UnmappedDeviceOverlayKinds", W.Extras_Overlays_UnmappedKinds));
        return r;
    }

    // Duration and Output: the seconds an overlay stays, and where the
    // overlays show.
    function timingCard(m) {
        var card = cardOf(m, W.Extras_Overlays_DurationOutput, "ResetOverlayTimingCommand"), kit = m.kit;
        var name = W.Extras_Overlays_Duration, r = P.row(m, name);
        r.add(
            kit.uiSlider(m.src, m.vm, "OverlayDurationSeconds",
                { min: 1, max: 10, tick: 1, snap: true, small: 1, large: 1, int: true, label: name, cls: "ex-ov-slider" }),
            kit.valueEdit(m.src, m.vm, "OverlayDurationSeconds", { int: true, label: name, box: "dz-value-edit", cls: "ex-ov-edit" }),
            kit.unit(W.Common_Seconds), P.reset(m, "OverlayDurationSeconds", name));
        card.appendChild(r);
        card.appendChild(S.h("div", "ex-small ex-ov-note", W.Extras_Overlays_DurationNote));
        card.appendChild(S.h("div", "ex-small ex-ov-note", W.Extras_Overlays_OutputNote));
        card.appendChild(noDisplay(m));
        return card;
    }

    // The line that says why no overlay shows, while PadForge has no display
    // of the box's. Remote Play knows whether it has one. A box that does not
    // send it shows no line.
    function noDisplay(m) {
        var line = S.h("div", "ex-small ex-ov-note ex-ov-nodisplay"), data = window.padforge && window.padforge.model;
        var play = data && data.root && data.root() ? data.root().RemotePlay : null;
        line.setAttribute("aria-live", "polite");
        function shown() {
            var none = !!play && play.HasDisplay === false;
            line.hidden = !none;
            line.textContent = none ? W.Box_Overlays_NoDisplay : "";
        }
        if (play) m.src.watch(play, "HasDisplay", shown);
        shown();
        return line;
    }

    // OpenFirstControllerMenus: the first controller's page at its menus, with
    // the focus in it after a press by the keyboard, or Home, which offers to
    // add one, while there is no controller.
    function openMenus(m) {
        var first = (S.navItems() || [])[0], keys = m.src.keyboardLast();
        if (!first) {
            S.go("#/home");
            return;
        }
        var pad = S.padOf(first.PadIndex);
        if (pad) m.src.set(pad, "SelectedConfigTab", MENUS_TAB);
        if (keys) window.padforge.pad.takeSectionFocus();
        S.go("#/pad/" + (first.PadIndex + 1), keys);
    }

    // The drawings of the overlays (the OverlaysPreview pictures), each in a
    // frame of 84 by 48: a menu's ring with its pick, and the card or strip
    // each of the others draws, whose words are a bar. They keep PadForge's
    // colors in either theme and are not mirrored where text runs from the
    // right.
    var PANEL = "#2D2E2E", EDGE = "#3A475A", WORDS = "#A9B4C4", GOLD = "#FFB900";
    var MENU = [
        { d: "M27,24 A15,15 0 1 1 57,24 A15,15 0 1 1 27,24 Z", stroke: EDGE, width: 9 },
        { d: "M42,9 A15,15 0 0 1 57,24", stroke: "var(--EmberBrush)", width: 9 }
    ];
    var SHIFT = [
        { rect: [14, 14, 56, 20, 6], fill: PANEL, stroke: EDGE, width: 1 },
        { d: "M24,28 V22 L21,25 M24,22 L27,25", stroke: "#EEF2F7", width: 1.6, round: true },
        { rect: [34, 21.5, 28, 5, 2.5], fill: WORDS }
    ];
    function strip(sign) {
        return [{ rect: [10, 14, 64, 20, 6], fill: PANEL, stroke: EDGE, width: 1 }].concat(sign,
            [{ rect: [32, 21.5, 34, 5, 2.5], fill: WORDS }]);
    }
    var PROFILE = strip([{ d: "M22,19 C22.5,20.8 24.8,21.8 24.8,24.3 A2.8,2.8 0 0 1 19.2,24.3 C19.2,21.8 21.5,20.8 22,19 Z",
        fill: "var(--EmberBrush)" }]);
    var CONTROLLERS = strip([{ d: "M24.25,21.62 A3.5,3.5 0 1 1 19.75,21.62 M22,19.6 V24", stroke: "#E81B1C", width: 1.3, round: true }]);
    var DISCONNECTED = strip([
        { d: "M22,19.6 L26.2,27 H17.8 Z", stroke: GOLD, width: 1.3, round: true },
        { d: "M22,22.4 V24.3 M22,25.6 V25.7", stroke: GOLD, width: 1.1, round: true }
    ]);
    var CONNECTED = strip([{ d: "M18.4,24.2 L21.1,26.9 L26,20.9", stroke: "#37C852", width: 1.7, round: true }]);
    var UNMAPPED = strip([{ d: "M18.6,21.4 H25.4 A1.8,1.8 0 0 1 27.1,22.8 L27.6,25.6 A1.1,1.1 0 0 1 25.8,26.5 " +
        "L24.6,25.3 H19.4 L18.2,26.5 A1.1,1.1 0 0 1 16.4,25.6 L16.9,22.8 A1.8,1.8 0 0 1 18.6,21.4 Z",
        stroke: GOLD, width: 1.2, round: true }]);

    // OverlaysPreviewWell: the drawing in a well of its own.
    var SVG = "http://www.w3.org/2000/svg";
    function preview(shapes) {
        var well = S.h("div", "ex-ov-well"), svg = document.createElementNS(SVG, "svg");
        svg.setAttribute("viewBox", "0 0 84 48");
        svg.setAttribute("aria-hidden", "true");
        shapes.forEach(function (s) {
            var part = document.createElementNS(SVG, s.d ? "path" : "rect");
            if (s.d) part.setAttribute("d", s.d);
            else ["x", "y", "width", "height", "rx"].forEach(function (a, i) { part.setAttribute(a, s.rect[i]); });
            part.style.fill = s.fill || "none";
            if (s.stroke) {
                part.style.stroke = s.stroke;
                part.style.strokeWidth = s.width;
            }
            if (s.round) {
                part.style.strokeLinecap = "round";
                part.style.strokeLinejoin = "round";
            }
            svg.appendChild(part);
        });
        well.appendChild(svg);
        return well;
    }
})(window);
