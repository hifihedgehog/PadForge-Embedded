// Section 4 of the controller page, Lights & Sound: PadForge's section 4
// (Views/PadPage.xaml 10640-13449, bb59658c8). Its groups stand as tiles,
// two to a row where each has 600: Lighting (10688-12670), for a device
// with a lightbar, a Guide button LED or lighting of a mouse, keyboard or
// vendor row, and Audio (12673-13445), for a device with a speaker or
// haptic tones.
//
// Ported so far: the Lighting group, its game mod line, the Lighting
// card's head, the mode card's Mode, Period and Brightness rows, and the
// Guide Button LED line in the card's tray. The rest of the group and the
// Audio group follow.
//
// The section reads PadForge's own objects as the box sends them: the
// slot's entry in Pads, a PadViewModel, and the entry's DeviceConfig, the
// DeviceSlotConfig of the device picked in Driven by (PadViewModel.cs
// 879-907), which the box replaces when another device is picked. Every
// value the section shows is one of their members, read through a Source
// of the section kit (pages/pad-kit.js). Which groups and lines show is
// SyncTabVisibility's rule (PadPage.xaml.cs 1289-1355) on the facts the
// box sends as the entry's SelectedDeviceCaps.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // The section kit (pages/pad-kit.js), which the pad sections share.
    var K = global.BoxPadKit;
    var el = K.el, Source = K.Source, sentAll = K.sentAll, show = K.show,
        deviceFacts = K.deviceFacts, rowLabel = K.rowLabel, unit = K.unit, chipSteel = K.chipSteel,
        resetButton = K.resetButton, resetAllButton = K.resetAllButton, valueEdit = K.valueEdit,
        uiSlider = K.uiSlider, comboBox = K.comboBox, fillsSlot = K.fillsSlot, cardBorder = K.cardBorder,
        bareGroup = K.bareGroup, settingRow = K.settingRow, tileGrid = K.tileGrid, foldTray = K.foldTray,
        foldCard = K.foldCard;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var SW = {
        Pad_Section_Lights: "Lights & Sound", // 5294
        Pad_Lighting_Header: "Lighting", // 2017
        Pad_Lighting_Subtitle: "Set the lightbar base color and audio behavior on the assigned physical controller. " +
            "Game writes always win. User settings apply when no game is driving the lightbar.", // 2018
        Pad_Lighting_PlayerIdle_Hint: "While set to Player Number, the pad idles showing its virtual controller" +
            String.fromCharCode(0x2019) + "s player identity: the Sony player color on the lightbar (1 blue, 2 red, " +
            "3 green, 4 pink) and the matching player pips on a DualSense. Every device on the same virtual " +
            "controller shows the same number. A game takes over whenever it writes lighting. Any other mode set " +
            "here replaces the player color, and Off turns a light fully dark.", // 2019
        Pad_Lighting_PeripheralSubtitle: "This virtual controller lights the device with the same modes a " +
            "DualSense lightbar has, set here for this controller alone. On a PlayStation virtual controller, a " +
            "game that writes the lightbar takes over the way it does on a DualSense.", // 2020
        Pad_Scope_Device: "This device", // 1981
        Pad_ResetLightbar: "Reset Lightbar", // 2083
        Pad_Lighting_Mode: "Mode", // 2110
        Pad_Lighting_Mode_Off: "Off", // 2111
        Pad_Lighting_Mode_PlayerNumber: "Player Number (Default)", // 2112
        Pad_Lighting_Mode_Static: "Static Color", // 2113
        Pad_Lighting_Mode_Breathing: "Breathing (Single Color Fades)", // 2114
        Pad_Lighting_Mode_Rainbow: "Rainbow Cycle", // 2115
        Pad_Lighting_Mode_ColorCycle: "Color Cycle", // 2116
        Pad_Lighting_Mode_AudioPulse: "Audio Pulse: Static Color", // 2117
        Pad_Lighting_Mode_AudioPulseRandom: "Audio Pulse: Random Color per Beat", // 2118
        Pad_Lighting_Mode_AudioPulseRainbow: "Audio Pulse: Rainbow Cycle", // 2119
        Pad_Lighting_Mode_AudioThresholds: "Audio Bands: Three Colors, Hard Transitions", // 2120
        Pad_Lighting_Mode_AudioGradient: "Audio Bands: Three Colors, Smooth Gradient", // 2121
        Pad_Lighting_Mode_AudioCrossFade: "Audio Bands: Three Colors, Crossfade at Boundaries", // 2122
        Pad_Lighting_Mode_Battery: "Battery: Gradient by Charge Level", // 2123
        Pad_Lighting_Mode_Strobe: "Strobe: Square-Wave Flash", // 2124
        Pad_Lighting_Period: "Period", // 2140
        Pad_Lighting_RainbowBrightness: "Brightness", // 2141
        Common_Ms: "ms", // 121
        Pad_ResetLightbarMode: "Reset Lightbar Mode", // 3748
        Pad_ResetLightbarPeriod: "Reset Period", // 3752
        Pad_ResetLightbarRainbowBrightness: "Reset Brightness", // 3753
        Pad_Lighting_GuideLed: "Guide Button LED", // 4863
        Pad_GuideLed_FoldHint: "The glow of the Guide or Home button", // 4864
        Pad_Lighting_GuideLed_Subtitle: "Brightness of the glowing Guide or Home button. Xbox One and later " +
            "controllers accept it over USB. The 2015 Steam Controller accepts it on any connection, and all " +
            "Steam Controllers share one brightness. Switch Pro Controllers and right Joy-Cons (alone, paired, " +
            "or in the charging grip) accept it on any connection.", // 4865
        Pad_Lighting_GuideLed_Mode_Tooltip: "Device Default leaves the LED exactly as the controller firmware " +
            "set it. Fixed Brightness holds the level below. Battery Level makes a fuller battery brighter and " +
            "never drops below 10%. Xbox controllers accept Guide LED commands over USB only, so this setting " +
            "has no effect on a Bluetooth connection. Switch controllers accept Home LED commands on any " +
            "connection.", // 4866
        Pad_Lighting_GuideLed_DeviceDefault: "Device Default", // 4867
        Pad_Lighting_GuideLed_Fixed: "Fixed Brightness", // 4868
        Pad_Lighting_GuideLed_Battery: "Battery Level", // 4869
        Pad_Lighting_GuideLed_Brightness: "Brightness", // 4870
        Pad_Lighting_GuideLed_Brightness_Tooltip: "Guide button LED brightness from 0% (off) to 100% (full). " +
            "Applies while the mode is Fixed Brightness.", // 4871
        Pad_ResetGuideLed: "Reset Guide Button LED", // 4872
        Pad_ResetGuideLedMode: "Reset Guide LED Mode", // 4873
        Pad_ResetGuideLedBrightness: "Reset Guide LED Brightness" // 4874
    };

    // The Lighting group (PadPage.xaml 10688-12670)

    // GameModLightsLine (10691-10694): the line a game mod's hold on these
    // lights puts here, in ember, wrapping, 12 over what follows, shown
    // while it has words (StringToVisibility, App.xaml 1687,
    // Converter/StringToVisibilityConverter.cs 13-18). The box writes it as
    // PadViewModel's own (PadViewModel.cs 5045-5047).
    function gameModLine(src, pad) {
        var line = h("div", "game-mod-line");
        function shown(v) {
            var words = typeof v === "string" ? v : "";
            line.textContent = words;
            show(line, words !== "");
        }
        shown(pad.GameModLightsLine);
        src.watch(pad, "GameModLightsLine", shown);
        return line;
    }

    // The Lighting card's title (10716-10732): the group's name, its
    // tooltip what the group's paragraphs say. The lightbar's two show for
    // a pad with a lightbar, the peripheral's one for a mouse, keyboard or
    // vendor row, and a device with neither, a Guide button LED alone, gets
    // no tooltip, which would open empty (PadPage.xaml.cs 1333-1345). The
    // paragraphs stand a line apart, as the tooltips of other sections join
    // theirs.
    function lightingTitle(fact) {
        var title = h("span", "hero-card-title", SW.Pad_Lighting_Header);
        var lightbar = fact("hasLightbar"), peripheral = fact("hasPeripheralLighting");
        var parts = [];
        if (lightbar) parts.push(SW.Pad_Lighting_Subtitle, SW.Pad_Lighting_PlayerIdle_Hint);
        if (peripheral) parts.push(SW.Pad_Lighting_PeripheralSubtitle);
        if (lightbar || peripheral) title.title = parts.join("\n\n");
        return title;
    }

    // The head (10714-10740): the lights' glyph (PartIconGlyph,
    // ControllerIcons.xaml 747-755, E781 at 24, drawn by the shared
    // KindIcon's stand-in), the title, the device chip, and Reset All at
    // the end, shown with the card's mode body (LightbarModeCard), for a
    // device with a lightbar or a lit peripheral (PadPage.xaml.cs
    // 1297-1299). Its command is the device's config's (DeviceSlotConfig.cs
    // 1736).
    function lightingHead(src, cfg, fact) {
        var head = h("div", "card-head");
        var mark = el("span", "part-icon-glyph", null, head);
        if (UI && UI.kindIcon) mark.appendChild(UI.kindIcon(String.fromCharCode(0xE781), null, 24));
        head.appendChild(lightingTitle(fact));
        var chip = chipSteel(SW.Pad_Scope_Device);
        chip.classList.add("card-head-chip");
        head.appendChild(chip);
        var reset = resetAllButton(src, cfg, "ResetLightbarAllCommand", SW.Pad_ResetLightbar);
        reset.classList.add("card-head-end");
        show(reset, fact("hasLightbar") || fact("hasPeripheralLighting"));
        head.appendChild(reset);
        return head;
    }

    // LightbarModeCard (10741-11916), the card's body for a device with a
    // lightbar or a lit peripheral (PadPage.xaml.cs 1297-1299): its
    // settings, and the lit lightbar beside or under them
    // (LightbarPreviewPanel, 11909-11915). Ported so far: the Mode, Period
    // and Brightness rows. The picture, which PadForge builds in code, is
    // not ported, and a PartBodyPanel whose live view is collapsed gives
    // the settings its whole width (PartBodyPanel.cs 128-133, 151-155).
    // Null where it does not show, or where the box has not sent the
    // members it binds.
    var LIGHTBAR = ["LightbarMode", "LightbarPeriodMs", "LightbarRainbowBrightness"];

    // The picker's items in its order (10770-10784), each the LightbarMode
    // its Tag names (DeviceSlotConfig.cs 2232-2262), which SelectedValue
    // binds by name. The legacy values 11 to 13 have no item, so a config
    // holding one shows none picked. Left out on the box, as it
    // needs the PC: Screen Color (10778), which reads the
    // picture on the PC's display, and
    // the rows that mode shows (10831-10952). A config holding it shows
    // none picked as well.
    var LIGHTBAR_MODES = [
        ["PlayerNumber", "Pad_Lighting_Mode_PlayerNumber"], ["Off", "Pad_Lighting_Mode_Off"],
        ["Static", "Pad_Lighting_Mode_Static"], ["Breathing", "Pad_Lighting_Mode_Breathing"],
        ["Strobe", "Pad_Lighting_Mode_Strobe"], ["Rainbow", "Pad_Lighting_Mode_Rainbow"],
        ["ColorCycle", "Pad_Lighting_Mode_ColorCycle"], ["Battery", "Pad_Lighting_Mode_Battery"],
        ["AudioPulse", "Pad_Lighting_Mode_AudioPulse"],
        ["AudioPulseRandom", "Pad_Lighting_Mode_AudioPulseRandom"],
        ["AudioPulseRainbow", "Pad_Lighting_Mode_AudioPulseRainbow"],
        ["AudioThresholds", "Pad_Lighting_Mode_AudioThresholds"],
        ["AudioGradient", "Pad_Lighting_Mode_AudioGradient"],
        ["AudioCrossFade", "Pad_Lighting_Mode_AudioCrossFade"]
    ];

    // EnumEqualityVisibilityConverter (Converter/
    // EnumEqualityVisibilityConverter.cs 23-35): shown while the value's
    // name is one of the names given, in any case, and hidden with no value.
    function modeIs(v, names) {
        if (v == null) return false;
        var name = String(v).toLowerCase();
        return names.some(function (n) { return n.toLowerCase() === name; });
    }

    function lightbarModeBody(src, cfg, fact) {
        if (!(fact("hasLightbar") || fact("hasPeripheralLighting")) || !sentAll(cfg, LIGHTBAR)) return null;
        var body = h("div", "part-body-panel");
        var settings = el("div", "stack-panel", null, body);

        // The mode (10744-10787): the row's room up to 444, standing at its
        // left as wide as its words, 120 at the least.
        var picker = comboBox(src, cfg, "LightbarMode", LIGHTBAR_MODES.map(function (m) {
            return { text: SW[m[1]], value: m[0] };
        }), { minWidth: 120, label: SW.Pad_Lighting_Mode });
        picker.style.maxWidth = "444px";
        settings.appendChild(settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Lighting_Mode),
            fillsSlot(picker, 444),
            resetButton(src, cfg, "ResetLightbarModeCommand", SW.Pad_ResetLightbarMode)));

        // The period (10799-10809), for the modes that run on a clock: from
        // 250 to 10000 ms in steps of 250, which the setter also holds it to
        // (DeviceSlotConfig.cs 985-989).
        var period = settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Lighting_Period),
            uiSlider(src, cfg, "LightbarPeriodMs", {
                min: 250, max: 10000, tick: 250, snap: true, int: true, cls: "dz-slider", label: SW.Pad_Lighting_Period
            }),
            valueEdit(src, cfg, "LightbarPeriodMs", { int: true, label: SW.Pad_Lighting_Period }),
            unit(SW.Common_Ms),
            resetButton(src, cfg, "ResetLightbarPeriodCommand", SW.Pad_ResetLightbarPeriod));
        settings.appendChild(period);

        // The brightness (10813-10823), for Rainbow alone: a whole percent
        // from 0 to 100 (DeviceSlotConfig.cs 1137-1141).
        var brightness = settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Lighting_RainbowBrightness),
            uiSlider(src, cfg, "LightbarRainbowBrightness", {
                min: 0, max: 100, tick: 1, snap: true, int: true, cls: "dz-slider",
                label: SW.Pad_Lighting_RainbowBrightness
            }),
            valueEdit(src, cfg, "LightbarRainbowBrightness", { int: true, label: SW.Pad_Lighting_RainbowBrightness }),
            unit("%"),
            resetButton(src, cfg, "ResetLightbarRainbowBrightnessCommand", SW.Pad_ResetLightbarRainbowBrightness));
        settings.appendChild(brightness);

        function shown(v) {
            show(period, modeIs(v, ["Breathing", "Rainbow", "ColorCycle", "AudioPulseRainbow", "Strobe"]));
            show(brightness, modeIs(v, ["Rainbow"]));
        }
        shown(cfg.LightbarMode);
        src.watch(cfg, "LightbarMode", shown);
        return body;
    }

    // The Guide Button LED line (12262-12316), shown for a device whose
    // Guide or Home button lights (PadPage.xaml.cs 1110-1113, 1346-1347):
    // its icon, E706 at 18, and its Reset All. The icon is steel, since no
    // IsOn is bound (FoldPart.cs 183-184). BrightnessHigh24 stands in for
    // E706 (web/tools/symbols.py) at 21.63, where its ink, 14.98 square at
    // 18, matches E706's 18 square in Segoe Fluent Icons, the font the
    // line's glyph names first (ControllerIcons.xaml 886-887). Null where
    // it does not show, or where the box has not sent the members it binds.
    var GUIDE = ["GuideLedMode", "IsGuideLedFixed", "GuideLedBrightness"];

    function guideLedLine(src, cfg, fact) {
        if (!fact("hasGuideLed") || !sentAll(cfg, GUIDE)) return null;
        var line = foldCard(src, {
            key: "Pad.Lights.Guide", header: SW.Pad_Lighting_GuideLed, hint: SW.Pad_GuideLed_FoldHint,
            description: SW.Pad_Lighting_GuideLed_Subtitle, symbol: "BrightnessHigh24", size: 21.63,
            action: resetAllButton(src, cfg, "ResetGuideLedAllCommand", SW.Pad_ResetGuideLed)
        });
        var body = line.body;

        // The mode (12287-12300): the picker by the enum's names in its
        // order, DeviceDefault, Fixed and Battery (DeviceSlotConfig.cs
        // 2158-2167), as SelectedIndex binds it through EnumIndexConverter
        // (Converter/EnumIndexConverter.cs 17-32). It takes the row's room
        // up to 340 and stands at its left as wide as its words, 120 at the
        // least. Its tooltip stays on the select until the shared ComboBox
        // shows a select's own (web/README.md, Coming next).
        var picker = comboBox(src, cfg, "GuideLedMode", [
            { text: SW.Pad_Lighting_GuideLed_DeviceDefault, value: "DeviceDefault" },
            { text: SW.Pad_Lighting_GuideLed_Fixed, value: "Fixed" },
            { text: SW.Pad_Lighting_GuideLed_Battery, value: "Battery" }
        ], { minWidth: 120, label: SW.Pad_Lighting_Mode });
        picker.style.maxWidth = "340px";
        picker.title = SW.Pad_Lighting_GuideLed_Mode_Tooltip;
        body.appendChild(settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Lighting_Mode),
            fillsSlot(picker, 340),
            resetButton(src, cfg, "ResetGuideLedModeCommand", SW.Pad_ResetGuideLedMode)));

        // The brightness (12302-12314), while the mode is Fixed
        // (BoolToVisibilityConverter, Converter/BoolToVisibilityConverter.cs
        // 15-26): a whole percent from 0 to 100 by the slider, its ticks 1
        // apart, and typed in the box, which writes when it loses focus.
        // The member is an int, which the setter holds to 0 to 100
        // (DeviceSlotConfig.cs 847-856).
        var brightness = settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Lighting_GuideLed_Brightness),
            uiSlider(src, cfg, "GuideLedBrightness", {
                min: 0, max: 100, tick: 1, snap: true, int: true, cls: "dz-slider",
                label: SW.Pad_Lighting_GuideLed_Brightness, tip: SW.Pad_Lighting_GuideLed_Brightness_Tooltip
            }),
            valueEdit(src, cfg, "GuideLedBrightness", { int: true, label: SW.Pad_Lighting_GuideLed_Brightness }),
            unit("%"),
            resetButton(src, cfg, "ResetGuideLedBrightnessCommand", SW.Pad_ResetGuideLedBrightness));
        function fixedMode(v) { show(brightness, v === true); }
        fixedMode(cfg.IsGuideLedFixed);
        src.watch(cfg, "IsGuideLedFixed", fixedMode);
        body.appendChild(brightness);
        return line;
    }

    // The Lighting card (10706-12319): its head, the mode card, then the
    // lights' lines in the card's tray, PartTray (ControllerIcons.xaml
    // 835-847).
    function lightingCard(src, cfg, fact) {
        var card = cardBorder();
        card.classList.add("lighting-card");
        card.appendChild(lightingHead(src, cfg, fact));
        var mode = lightbarModeBody(src, cfg, fact);
        if (mode) card.appendChild(mode);
        var tray = foldTray();
        card.appendChild(tray);
        var guide = guideLedLine(src, cfg, fact);
        if (guide) tray.appendChild(guide);
        return card;
    }

    // The group, shown for a device with a lightbar, a Guide button LED or
    // a lit mouse, keyboard or vendor row (PadPage.xaml.cs 1289-1291), once
    // the box has sent the picked device's config, which every card in it
    // reads. PadForge's is never null (PadViewModel.cs 894).
    function lightingGroup(src, pad, fact) {
        var group = bareGroup(SW.Pad_Lighting_Header, "TabLighting");
        var cfg = pad.DeviceConfig && typeof pad.DeviceConfig === "object" ? pad.DeviceConfig : null;
        var lit = fact("hasLightbar") || fact("hasGuideLed") || fact("hasPeripheralLighting");
        show(group, lit && !!cfg);
        if (!lit || !cfg) return group;
        var stack = el("div", "stack-panel", null, group);
        stack.appendChild(gameModLine(src, pad));
        stack.appendChild(lightingCard(src, cfg, fact));
        return group;
    }

    // The section (PadPage.xaml 10642-10680): its groups as tiles of at
    // least 600, 16 apart, as few columns as still need no more rows, a
    // group alone taking the row.
    function build(src, root, pad) {
        var fact = deviceFacts(pad);
        var tiles = tileGrid(src, el("div", "lights-tiles", null, root), { min: 600, gap: 16, rowGap: 0, balance: true });
        tiles.appendChild(lightingGroup(src, pad, fact));
        tiles.relayout();
    }

    // The section shown: its root, the entry it shows and the Source of
    // what it drew. A device picked in Driven by brings another config
    // (PadViewModel.cs 888-907) and other facts, and the section draws
    // again whole.
    var shown = null;

    function redraw() {
        if (!shown) return;
        if (shown.src) shown.src.close();
        var src = shown.src = new Source();
        shown.root.textContent = "";
        build(src, shown.root, shown.pad);
        var caps = shown.pad.SelectedDeviceCaps;
        if (caps && typeof caps === "object") src.watch(caps, "*", function () { shown.watch.frame(redraw); });
        if (UI && UI.upgrade) UI.upgrade(shown.root);
    }

    function unmount() {
        if (!shown) return;
        if (shown.src) shown.src.close();
        shown.watch.close();
        shown = null;
    }

    function mount(host, pad) {
        unmount();
        if (!pad || typeof pad !== "object") {
            // No state yet: the section's frame and title, as pages/pad.js
            // draws a section with none.
            var frame = h("div", "pad-section-frame");
            frame.appendChild(h("h2", "pad-section-title", SW.Pad_Section_Lights));
            host.appendChild(frame);
            return;
        }
        // The section's ScrollViewer (10643): 36 at its sides and its name
        // for a screen reader. pad.css gives the scroll bar's gutter as
        // --pad-gutter. pad-kit marks the root the kit's styles draw under
        // (pages/pad-kit.css).
        var root = h("div", "pad-kit lights-section");
        root.setAttribute("role", "region");
        root.setAttribute("aria-label", SW.Pad_Section_Lights);
        host.appendChild(root);
        shown = { root: root, pad: pad, src: null, watch: new Source() };
        shown.watch.watch(pad, ["DeviceConfig", "SelectedDeviceCaps"], function () { shown.watch.frame(redraw); });
        redraw();
    }

    global.padforge = global.padforge || {};
    if (global.padforge.pad && global.padforge.pad.section) global.padforge.pad.section(4, { mount: mount, unmount: unmount });
})(window);
