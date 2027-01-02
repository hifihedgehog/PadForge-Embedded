// The Extras page's Magnifier (PadForge's Views/ExtrasPage.xaml, MagnifierTile
// and MagnifierPage): the tile under On Screen and the page with its head,
// status card and the cards of its settings. The box enlarges a PC's picture
// on its own display (model/screen/Magnifier.cs), where PadForge enlarges the
// PC's desktop.
//
// The Display row is left out. The box shows a PC's picture on one display at
// a time, and the magnifier is over that picture.
//
// pages/extras.js holds the catalog this extra joins and the parts every
// extra's page shares (BoxShell.extrasParts).
(function (window) {
    "use strict";

    var S = window.BoxShell, P = S.extrasParts;

    // PadForge's words (Strings.resx). The footer reads the box's own, since
    // PadForge's speaks of Windows, and the pointer's line is one only the
    // box has. Both come with /words.js (model/PlatformWords.cs).
    var W = BoxWords({
        Common_Pixels: "px",
        Extras_Tile_Magnifier: "A zoom lens, a full-screen zoom or a spotlight.",
        Extras_Crosshair_PickColor: "Show or hide the color picker",
        Extras_Magnifier_Title: "Magnifier",
        Extras_Magnifier_Description: "A lens like a sniper scope, the whole display zoomed in, or a spotlight that " +
            "darkens the rest.",
        Extras_Magnifier_Show: "Show Magnifier",
        Extras_Magnifier_Card_Main: "What It Shows",
        Extras_Magnifier_Mode: "Mode",
        Extras_Magnifier_Mode_Lens: "Lens",
        Extras_Magnifier_Mode_FullScreen: "Full Screen",
        Extras_Magnifier_Mode_Spotlight: "Spotlight",
        Extras_Magnifier_Follow: "Center On",
        Extras_Magnifier_Follow_Center: "Display Center",
        Extras_Magnifier_Follow_Pointer: "Pointer",
        Extras_Magnifier_Follow_Crosshair: "Crosshair",
        Extras_Magnifier_FollowHint: "Crosshair means the first crosshair that is on, offset included.",
        Extras_Magnifier_Zoom: "Zoom",
        Extras_Magnifier_Shape: "Shape",
        Extras_Magnifier_Shape_Circle: "Circle",
        Extras_Magnifier_Shape_Rectangle: "Rectangle",
        Extras_Magnifier_Size: "Size",
        Extras_Magnifier_Width: "Width",
        Extras_Magnifier_Height: "Height",
        Extras_Magnifier_Border: "Border",
        Extras_Magnifier_BorderWidth: "Border Width",
        Extras_Magnifier_BorderColor: "Border Color",
        Extras_Magnifier_SpotlightSize: "Circle Size",
        Extras_Magnifier_SpotlightDim: "Darkness",
        Extras_Magnifier_Footer: "The lens and the spotlight show over windowed and borderless games, and clicks " +
            "pass through them. Full Screen zooms the whole desktop with Windows\u2019 full-screen magnifier. A " +
            "macro can show or hide the magnifier, or show it only while held.",
        Box_Magnifier_Pointer: "This device does not know where the PC\u2019s pointer is, so Pointer is the display\u2019s center.",
        Pad_Lighting_HexTooltip: "Enter a six-digit hex color (RRGGBB or #RRGGBB) and press Enter or click away to apply.",
        Pad_ResetSection_Format: "Reset {0}"
    });

    // The place of Pointer in MagnifierFollow, which FollowIndex holds.
    var POINTER = 1;

    // MagnifierTile. ZoomIn24 stands in for MDL2's E8A3, ZoomIn. The tile
    // reads the switch from the Dashboard and the status from the magnifier.
    // The On Screen group stands before With Other Programs, so the extra
    // goes in before that group's first, where Home's tiles have it too.
    var catalog = S.extrasCatalog, at = 0;
    while (at < catalog.length && catalog[at].group !== "Programs") at++;
    catalog.splice(at, 0, {
        key: "Magnifier", group: "Screen", symbol: "ZoomIn24", title: W.Extras_Magnifier_Title,
        line: W.Extras_Tile_Magnifier, switchLabel: W.Extras_Magnifier_Show, on: "MagnifierEnabled",
        statusOf: function (vm) { return vm.Magnifier && vm.Magnifier.Status; },
        statusWatch: { obj: function (vm) { return vm.Magnifier; }, prop: "Status" },
        runs: function (vm) { return !!vm.Magnifier && vm.Magnifier.IsRunning === true; },
        page: magnifierPage
    });

    // MagnifierPage: the crumb, the head with the switch, the status card,
    // whose flame burns while the magnifier is there, the card of what it
    // shows, the card of the mode that is chosen, and the note. The parts of
    // the page bind the magnifier itself, its data context in PadForge.
    function magnifierPage(m, x) {
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(P.crumb(m, x.title));
        if (!m.vm.Magnifier) return page;
        var own = Object.create(m);
        own.vm = m.vm.Magnifier;
        page.appendChild(P.pageHead(own, { symbol: x.symbol, title: x.title, switchLabel: x.switchLabel, on: "Enabled" },
            W.Extras_Magnifier_Description));
        page.appendChild(P.statusCard(own, "Enabled", "IsRunning", "Status", { overPicture: true }));
        page.appendChild(mainCard(own));
        page.appendChild(lensCard(own));
        page.appendChild(spotlightCard(own));
        page.appendChild(S.h("div", "ex-small ex-note", W.Extras_Magnifier_Footer));
        return page;
    }

    // MagnifierMainCard: the mode, what the magnifier centers on, and the
    // zoom, which a spotlight has none of. Reset All puts every setting of
    // the page back, the switch too.
    function mainCard(m) {
        var card = S.h("div", "card-border ex-extra-card"), head = S.h("div", "ex-card-head");
        head.appendChild(S.h("h2", "ex-card-title", W.Extras_Magnifier_Card_Main));
        head.appendChild(m.kit.resetAllButton(m.src, m.vm, "ResetAllCommand",
            W.Pad_ResetSection_Format.replace("{0}", function () { return W.Extras_Magnifier_Title; })));
        card.appendChild(head);
        card.appendChild(pickRow(m, "ModeIndex", W.Extras_Magnifier_Mode,
            [W.Extras_Magnifier_Mode_Lens, W.Extras_Magnifier_Mode_FullScreen, W.Extras_Magnifier_Mode_Spotlight]));
        card.appendChild(pickRow(m, "FollowIndex", W.Extras_Magnifier_Follow,
            [W.Extras_Magnifier_Follow_Center, W.Extras_Magnifier_Follow_Pointer, W.Extras_Magnifier_Follow_Crosshair]));
        card.appendChild(S.h("div", "ex-small ex-mg-note", W.Extras_Magnifier_FollowHint));
        // The box is not told where the pointer of the PC stands, and the
        // page says so once Pointer is picked.
        var pointer = S.h("div", "ex-small ex-mg-note ex-mg-pointer", W.Box_Magnifier_Pointer);
        card.appendChild(pointer);
        showWhile(m, pointer, "FollowIndex", function () { return m.vm.FollowIndex === POINTER; });
        var zoom = sliderRow(m, "ZoomPercent", W.Extras_Magnifier_Zoom, { min: 125, max: 1600, small: 25, large: 100, unit: "%" });
        card.appendChild(zoom);
        showWhile(m, zoom, "HasZoom", function () { return m.vm.HasZoom === true; });
        return card;
    }

    // MagnifierLensCard, while the mode is Lens. A circle's one size is its
    // width. A rectangle names its width in that row and its height under it.
    // The border's width and color rest while it is off, and the picker of the
    // color stays as it is.
    function lensCard(m) {
        var card = modeCard(m, W.Extras_Magnifier_Mode_Lens, "IsLens");
        card.appendChild(pickRow(m, "LensShapeIndex", W.Extras_Magnifier_Shape,
            [W.Extras_Magnifier_Shape_Circle, W.Extras_Magnifier_Shape_Rectangle]));
        var size = { min: 80, max: 2000, small: 10, large: 100, unit: W.Common_Pixels };
        function round() { return m.vm.IsRound === true; }
        function oblong() { return !round(); }
        [["LensWidth", W.Extras_Magnifier_Size, round], ["LensWidth", W.Extras_Magnifier_Width, oblong],
            ["LensHeight", W.Extras_Magnifier_Height, oblong]].forEach(function (r) {
            var row = sliderRow(m, r[0], r[1], size);
            card.appendChild(row);
            showWhile(m, row, "IsRound", r[2]);
        });
        var border = P.row(m, W.Extras_Magnifier_Border);
        border.add(m.kit.switchCheck(m.src, m.vm, "Border", W.Extras_Magnifier_Border), P.reset(m, "Border", W.Extras_Magnifier_Border));
        card.appendChild(border);
        var width = sliderRow(m, "BorderThickness", W.Extras_Magnifier_BorderWidth, { min: 1, max: 20, small: 1, large: 2, unit: W.Common_Pixels });
        card.appendChild(width);
        var color = colorRow(m);
        card.appendChild(color);
        card.appendChild(color.picker);
        function rests() {
            [width, color].forEach(function (r) { r.setEnabled(m.vm.Border === true); });
        }
        m.src.watch(m.vm, "Border", rests);
        rests();
        return card;
    }

    // MagnifierSpotlightCard, while the mode is Spotlight: the circle that
    // stays bright and how dark the rest goes.
    function spotlightCard(m) {
        var card = modeCard(m, W.Extras_Magnifier_Mode_Spotlight, "IsSpotlight");
        card.appendChild(sliderRow(m, "SpotlightSize", W.Extras_Magnifier_SpotlightSize,
            { min: 40, max: 2000, small: 10, large: 100, unit: W.Common_Pixels }));
        card.appendChild(sliderRow(m, "SpotlightDimPercent", W.Extras_Magnifier_SpotlightDim,
            { min: 10, max: 95, small: 1, large: 5, unit: "%" }));
        return card;
    }

    // The card of one mode, there while the mode is chosen.
    function modeCard(m, title, prop) {
        var card = S.h("div", "card-border ex-extra-card");
        card.appendChild(S.h("h2", "ex-card-title ex-card-title-alone", title));
        showWhile(m, card, prop, function () { return m.vm[prop] === true; });
        return card;
    }

    function showWhile(m, part, prop, shows) {
        function shown() { part.hidden = !shows(); }
        m.src.watch(m.vm, prop, shown);
        shown();
    }

    // A choice by its place in the list, the ComboBox filling its row up to
    // 300, and its reset.
    function pickRow(m, prop, label, names) {
        var r = P.row(m, label);
        var combo = m.kit.comboBox(m.src, m.vm, prop, names.map(function (n) { return { text: n }; }), { label: label, byIndex: true });
        r.add(m.kit.fillsSlot(combo, 300), P.reset(m, prop, label));
        return r;
    }

    // A number on a slider 240 wide at the most whose ticks are as far apart
    // as its small steps, the number typed in place, its unit and its reset.
    function sliderRow(m, prop, label, o) {
        var r = P.row(m, label), kit = m.kit;
        var slider = kit.uiSlider(m.src, m.vm, prop,
            { min: o.min, max: o.max, tick: o.small, snap: true, small: o.small, large: o.large, int: true, label: label, cls: "ex-mg-slider" });
        var edit = kit.valueEdit(m.src, m.vm, prop, { int: true, label: label, box: "dz-value-edit", cls: "ex-mg-edit" });
        return rowOf(r, [slider, edit, kit.unit(o.unit), P.reset(m, prop, label)]);
    }

    // The border's color: a button in that color that shows and hides the
    // picker under the row, the color as RRGGBB, and its reset.
    var COLOR = ["BorderR", "BorderG", "BorderB"];
    function colorRow(m) {
        var r = P.row(m, W.Extras_Magnifier_BorderColor), kit = m.kit;
        var swatch = S.h("button", "ui-button ex-mg-swatch"), chip = S.h("span", "ex-mg-chip");
        swatch.type = "button";
        swatch.title = W.Extras_Crosshair_PickColor;
        swatch.setAttribute("aria-label", W.Extras_Magnifier_BorderColor);
        chip.setAttribute("aria-hidden", "true");
        swatch.appendChild(chip);
        function painted() {
            chip.style.backgroundColor = "rgb(" + COLOR.map(function (p) { return kit.toByte(m.vm[p]); }).join(", ") + ")";
        }
        m.src.watch(m.vm, COLOR, painted);
        painted();
        var picker = kit.colorPicker(m.src, m.vm, COLOR);
        picker.classList.add("ex-mg-picker");
        function open(on) {
            picker.hidden = !on;
            swatch.setAttribute("aria-pressed", on ? "true" : "false");
        }
        swatch.addEventListener("click", function () { open(picker.hidden); });
        swatch.setEnabled = function (on) { swatch.disabled = !on; };
        open(false);
        var hex = kit.textEdit(m.src, m.vm, "BorderHex",
            { cls: "dz-value-edit ex-mg-edit ex-mg-hex", number: true, label: W.Extras_Magnifier_BorderColor, tip: W.Pad_Lighting_HexTooltip });
        hex.addEventListener("keydown", function (e) { if (e.key === "Enter") hex.commit(); });
        rowOf(r, [swatch, hex, P.reset(m, "BorderHex", W.Extras_Magnifier_BorderColor)]);
        r.picker = picker;
        return r;
    }

    // Puts the parts in a row that can rest: its label in the disabled color
    // and every part of it that takes input disabled.
    function rowOf(r, parts) {
        r.add.apply(r, parts);
        r.setEnabled = function (on) {
            r.querySelector(".ex-label").classList.toggle("disabled", !on);
            parts.forEach(function (p) { if (p.setEnabled) p.setEnabled(on); });
        };
        return r;
    }
})(window);
