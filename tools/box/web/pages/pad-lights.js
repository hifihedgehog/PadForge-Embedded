// Section 4 of the controller page, Lights & Sound: PadForge's section 4
// (Views/PadPage.xaml 10640-13449, bb59658c8). Its groups stand as tiles,
// two to a row where each has 600: Lighting (10688-12670), for a device
// with a lightbar, a Guide button LED or lighting of a mouse, keyboard or
// vendor row, and Audio (12673-13445), for a device with a speaker or
// haptic tones.
//
// This file draws the Lighting group: its game mod line and lighting
// route line, the Lighting card with its head, the mode card's settings
// but for Screen Color's rows, and the Indicator LEDs, Lighting Control
// and Guide Button LED lines in its tray, the LED Strips card and the Key
// Colors card. The picture of the lit lightbar (11909-11915) is not
// drawn. The Audio group is pages/pad-audio.js.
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
        foldCard = K.foldCard, colorPicker = K.colorPicker, toByte = K.toByte, textEdit = K.textEdit,
        switchCheck = K.switchCheck, settingReset = K.settingReset, commandButton = K.commandButton,
        partBody = K.partBody, animationsOn = K.animationsOn,
        fixedF = K.fixedF, list = K.list, format = K.format, sent = K.sent, keyboardRing = K.keyboardRing;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var SW = BoxWords({
        Pad_Section_Lights: "Lights & Sound", // 5294
        Pad_Lighting_Header: "Lighting", // 2017
        Pad_Lighting_Subtitle: "Set the lightbar base color and audio behavior on the assigned physical controller. " +
            "User settings apply when no game is driving the lightbar.", // 2018
        Pad_Lighting_PlayerIdle_Hint: "While set to Player Number, the pad idles showing its virtual controller" +
            String.fromCharCode(0x2019) + "s player identity: the Sony player color on the lightbar (1 blue, 2 red, " +
            "3 green, 4 pink) and the matching player pips on a DualSense. Every device on the same virtual " +
            "controller shows the same number. Any other mode set here replaces the player color, and Off turns a " +
            "light fully dark.", // 2019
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
        Pad_Lighting_ColorCycleSmooth: "Blend Smoothly Between Palette Colors", // 2182
        Pad_Lighting_PaletteHeader: "Palette", // 2181
        Pad_Lighting_RemoveColor: "Remove this color from the palette", // 2074
        Pad_Lighting_Hex: "Hex", // 2072
        Pad_Lighting_HexTooltip: "Enter a six-digit hex color (RRGGBB or #RRGGBB) and press Enter or click away to apply.", // 2073
        Pad_Lighting_AddColor: "Add Color", // 2183
        Pad_Lighting_ResetPalette: "Reset Palette", // 2184
        Pad_Lighting_ResetPaletteTooltip: "Replace the current palette with the four default colors (red, green, blue, yellow).", // 2185
        Pad_Lighting_AudioLightbar_Sensitivity: "Sensitivity", // 2103
        Pad_ResetAudioLightbarSensitivity: "Reset Sensitivity", // 3756
        Pad_Lighting_AudioLightbar_LowToMid: "Low-to-Mid Boundary", // 2108
        Pad_ResetAudioLowToMidPercent: "Reset Low-to-Mid Boundary", // 3757
        Pad_Lighting_AudioLightbar_MidToHigh: "Mid-to-High Boundary", // 2109
        Pad_ResetAudioMidToHighPercent: "Reset Mid-to-High Boundary", // 3758
        Pad_Lighting_AudioLightbar_CrossFadeWidth: "Crossfade Width", // 2104
        Pad_ResetAudioCrossFadePercent: "Reset Crossfade Width", // 3759
        Pad_ResetLightbarRed: "Reset Red", // 3760
        Pad_ResetLightbarGreen: "Reset Green", // 3761
        Pad_ResetLightbarBlue: "Reset Blue", // 3762
        Pad_Lighting_BatteryLowColor: "Low Battery", // 2125
        Pad_Lighting_BatteryHighColor: "Full Battery", // 2126
        Pad_Lighting_KeyColors_LightColor_Format: "{0}: {1}", // 2232
        Pad_Lighting_AudioLightbar_LowColor: "Quiet Color", // 2105
        Pad_Lighting_AudioLightbar_MidColor: "Medium Color", // 2106
        Pad_Lighting_AudioLightbar_HighColor: "Loud Color", // 2107
        ResetLabel_LowColor: "Low Color", // 5803
        ResetLabel_MidColor: "Mid Color", // 5804
        ResetLabel_HighColor: "High Color", // 5805
        Pad_ResetAudioLowR: "Reset Low Band Red", // 3763
        Pad_ResetAudioLowG: "Reset Low Band Green", // 3764
        Pad_ResetAudioLowB: "Reset Low Band Blue", // 3765
        Pad_ResetAudioMidR: "Reset Mid Band Red", // 3766
        Pad_ResetAudioMidG: "Reset Mid Band Green", // 3767
        Pad_ResetAudioMidB: "Reset Mid Band Blue", // 3768
        Pad_ResetAudioHighR: "Reset High Band Red", // 3769
        Pad_ResetAudioHighG: "Reset High Band Green", // 3770
        Pad_ResetAudioHighB: "Reset High Band Blue", // 3771
        Pad_Lighting_InputReactive: "Input Reactive", // 2132
        Pad_Lighting_InputReactive_Off: "Off", // 2133
        Pad_Lighting_InputReactive_Random: "Random Color per Press", // 2134
        Pad_Lighting_InputReactive_Cycle: "Cycle Through Palette", // 2135
        Pad_Lighting_InputReactive_Fixed: "Base Color per Press", // 2136
        Pad_ResetInputReactive: "Reset Input Reactive", // 2137
        Pad_Lighting_InputHold: "Pulse Hold", // 2234
        Pad_ResetLightbarInputHold: "Reset Pulse Hold", // 3754
        Pad_Lighting_InputDecay: "Pulse Decay", // 2235
        Pad_ResetLightbarInputDecay: "Reset Pulse Decay", // 3755
        Pad_Lighting_InputReactive_FixedColor: "Per-Press Flash Color", // 2138
        Pad_Lighting_GamesWin_Hint: "Games take over whenever they write lighting.", // 2071
        Pad_Lighting_GameColorHold: "Keep the Game" + String.fromCharCode(0x2019) + "s Color", // 2128
        // The box sends its own words for this one, without the two sentences
        // on Until the Game Closes (model/PlatformWords.cs).
        Pad_Lighting_GameColorHold_Tooltip: "How long this device keeps the lighting a game set, counted from the game" +
            String.fromCharCode(0x2019) + "s last output of any kind, rumble included. Then the player color returns. " +
            String.fromCharCode(0x201C) + "Until the Game Closes" + String.fromCharCode(0x201D) + " keeps it for as long as " +
            "the game" + String.fromCharCode(0x2019) + "s program runs, and for at least 15 seconds after the game" +
            String.fromCharCode(0x2019) + "s last output. If PadForge cannot tell which program that is, the lighting " +
            "stays for those 15 seconds.", // 2129
        Pad_Lighting_IndicatorLeds: "Indicator LEDs", // 2080
        Pad_IndicatorLeds_FoldHint: "LED Brightness, Player Pattern, Mute LED Mode", // 2081
        Pad_Lighting_IndicatorLeds_Subtitle: "Player number row (5 LEDs below the touchpad) and the mute LED " +
            "above the mic. The brightness control physically only affects the player row. The firmware exposes " +
            "mute LED states (Off / Solid / Pulse) but no separate mute brightness register.", // 2082
        Pad_ResetIndicatorLeds: "Reset Indicator LEDs", // 2084
        Pad_Lighting_LedBrightness: "LED Brightness", // 2092
        Pad_Lighting_PlayerLed_Brightness_High: "High", // 2100
        Pad_Lighting_PlayerLed_Brightness_Medium: "Medium", // 2101
        Pad_Lighting_PlayerLed_Brightness_Low: "Low", // 2102
        Pad_ResetLedBrightness: "Reset LED Brightness", // 3749
        Pad_Lighting_PlayerPattern: "Player Pattern", // 2090
        Pad_Lighting_PlayerLed_PlayerNumber: "Player Number (Default)", // 2094
        Pad_Lighting_PlayerLed_Off: "Off", // 2093
        Pad_Lighting_PlayerLed_P1: "Player 1", // 2095
        Pad_Lighting_PlayerLed_P2: "Player 2", // 2096
        Pad_Lighting_PlayerLed_P3: "Player 3", // 2097
        Pad_Lighting_PlayerLed_P4: "Player 4", // 2098
        Pad_Lighting_PlayerLed_All: "All", // 2099
        Pad_ResetPlayerPattern: "Reset Player Pattern", // 3750
        Pad_Lighting_MuteLedMode: "Mute LED Mode", // 2091
        Pad_Lighting_MicLed_Off: "Off", // 2075
        Pad_Lighting_MicLed_Solid: "Solid", // 2076
        Pad_Lighting_MicLed_Pulse: "Pulse", // 2077
        Pad_Lighting_MicLed_FollowDevice: "Follow Audio Device", // 2078
        Pad_ResetMuteLedMode: "Reset Mute LED Mode", // 3751
        Pad_Lighting_MicLed_FollowDevice_Picker: "Audio Device", // 2079
        Pad_Lighting_ControlCard: "Lighting Control", // 2022
        Pad_LightingControl_FoldHint: "Control This Device" + String.fromCharCode(0x2019) + "s Lighting, Lighting Hold", // 2023
        Pad_Lighting_ControlDevice: "Control This Device" + String.fromCharCode(0x2019) + "s Lighting", // 2021
        Pad_Lighting_ControlDevice_Tooltip: "Off stops this virtual controller from lighting the device. A vendor row, " +
            "or another device of its kind lit through the same software, can still set its color. A Set Chroma " +
            "Color macro on this virtual controller still paints a Razer device.", // 2024
        Pad_Lighting_ClaimLevel: "Lighting Hold", // 2025
        Pad_Lighting_ClaimLevel_Colors: "Colors Only", // 2026
        Pad_Lighting_ClaimLevel_Power: "Colors and Lighting Power", // 2027
        Pad_Lighting_ClaimLevel_HostMode: "Colors, Lighting Power, and On-Board Memory Mode Off", // 2028
        Pad_Lighting_ClaimLevel_Tooltip: "Colors Only leaves the device" + String.fromCharCode(0x2019) + "s power " +
            "saving and its saved profile alone. Choose Colors and Lighting Power when the device" +
            String.fromCharCode(0x2019) + "s own idle effect takes the color away. The device then stops dimming its " +
            "lights by itself. Choose the last option when the device shows its own profile" +
            String.fromCharCode(0x2019) + "s lighting over the color. Its on-board memory mode then goes off while it " +
            "is lit and back on when it stops, and while it is off the profile saved on the device (its buttons, " +
            "DPI, and report rate) does not apply.", // 2029
        Pad_Lighting_ClaimLevel_TooltipNoHostMode: "Colors Only leaves the device" + String.fromCharCode(0x2019) +
            "s power saving and its saved profile alone. Choose Colors and Lighting Power when the device" +
            String.fromCharCode(0x2019) + "s own idle effect takes the color away. The device then stops dimming its " +
            "lights by itself.", // 2030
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
        Pad_ResetGuideLedBrightness: "Reset Guide LED Brightness", // 4874
        Pad_Lighting_LedStrips: "LED Strips", // 2187
        Pad_Lighting_LedStrips_Description: "How many LEDs each addressable header drives. With a count, each LED " +
            "takes its own color. At 0, the header lights without one.", // 2188
        Pad_Lighting_LedStrips_Tooltip: "The number of LEDs on what is plugged into this header. Leave it at 0 " +
            "if you do not know.", // 2190
        Pad_Lighting_LedStrips_ResetAll: "Reset the LED count of every header", // 2191
        Pad_Lighting_KeyColors_ResetAll_Tooltip: "Remove the colors from every layer.", // 2195
        Pad_Lighting_KeyColors_Others: "Other Lights", // 2196
        Pad_Lighting_KeyColors_Others_Tooltip: "What lights without their own color show on this layer.", // 2197
        Pad_Lighting_KeyColors_PickHint: "Press keys to select their lights, and press a selected key again to clear it. " +
            "Ctrl+Tab moves on.", // 2202
        Pad_Lighting_KeyColors_SelectAllKeys: "All Keys", // 2205
        Pad_Lighting_KeyColors_SelectNumberRow: "Number Row", // 2206
        Pad_Lighting_KeyColors_SelectFunctionKeys: "F Keys", // 2207
        Pad_Lighting_KeyColors_SelectNumberPad: "Number Pad", // 2208
        Pad_Lighting_KeyColors_SelectArrows: "Arrow Keys", // 2209
        Pad_Lighting_KeyColors_SelectWasd: "WASD", // 2210
        Pad_Lighting_KeyColors_Edge: "Edge", // 2211
        Pad_Lighting_KeyColors_Logo: "Logo", // 2213
        Pad_Lighting_KeyColors_SelectAllLights: "All Lights", // 2219
        Pad_Lighting_KeyColors_ClearSelection: "Clear Selection", // 2220
        Pad_Lighting_KeyColors_PickByPressing: "Select by Pressing Keys", // 2221
        Pad_Lighting_KeyColors_PickByPressing_Tooltip: "While on, a key pressed with the picture in focus selects its " +
            "lights, and pressing it again clears them. Ctrl+Tab leaves the picture.", // 2222
        Pad_Lighting_KeyColors_ApplyColor: "Apply Color", // 2223
        Pad_Lighting_KeyColors_ApplyColor_Tooltip: "Give the selected lights the color above.", // 2224
        Pad_Lighting_KeyColors_RemoveColor: "Remove Color", // 2225
        Pad_Lighting_KeyColors_RemoveColor_Tooltip: "Take the selected lights" + String.fromCharCode(0x2019) + " colors away on this " +
            "layer, so they show what Other Lights says.", // 2226
        Pad_Lighting_KeyColors_ClearLayer: "Remove All Colors", // 2227
        Pad_Lighting_KeyColors_ClearLayer_Tooltip: "Remove every color from this layer and set Other Lights back to how " +
            "the layer starts." // 2228
    });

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
    // (LightbarPreviewPanel, 11909-11915), which shows for a device with a
    // lightbar alone. The settings are ported but for Screen Color's. A
    // PartBodyPanel whose live view is collapsed gives the settings its
    // whole width (PartBodyPanel.cs 128-133, 151-155). Null
    // where it does not show, or where the box has not sent the members the
    // Mode, Period and Brightness rows bind. A later part whose members the
    // box has not sent is not drawn.
    var LIGHTBAR = ["LightbarMode", "LightbarPeriodMs", "LightbarRainbowBrightness"];

    // The picker's items in its order (10770-10784), each the LightbarMode
    // its Tag names (DeviceSlotConfig.cs 2232-2262), which SelectedValue
    // binds by name. The legacy values 11 to 13 have no item, so a config
    // holding one shows none picked. Left out, since the box cannot see the
    // PC's display: Screen Color (10778), which reads the picture on it,
    // and the rows that mode shows (10831-10952). A config holding it shows
    // Off (shownLightbarMode).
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

    // Screen Color is black until the display's first picture
    // (ScreenColorSource.cs 103-105), and the box gets none. The lights are
    // as dark as with Off, so the list shows Off for it. The config keeps
    // its mode until another is picked, for the PC it came from.
    function shownLightbarMode(v) { return v === "ScreenColor" ? "Off" : v; }

    // The modes each part of the card shows for, by the names its
    // EnumEqualityVisibilityConverter is given.
    var PERIOD_MODES = ["Breathing", "Rainbow", "ColorCycle", "AudioPulseRainbow", "Strobe"]; // 10800
    var AUDIO_MODES = ["AudioPulse", "AudioPulseRandom", "AudioPulseRainbow", "AudioThresholds", "AudioGradient",
        "AudioCrossFade"]; // 11060
    var BAND_MODES = ["AudioThresholds", "AudioGradient", "AudioCrossFade"]; // 11072, 11484
    var SINGLE_MODES = ["Static", "Breathing", "AudioPulse", "Strobe"]; // 11118

    // EnumEqualityVisibilityConverter (Converter/
    // EnumEqualityVisibilityConverter.cs 23-35): shown while the value's
    // name is one of the names given, in any case, and hidden with no value.
    function modeIs(v, names) {
        if (v == null) return false;
        var name = String(v).toLowerCase();
        return names.some(function (n) { return n.toLowerCase() === name; });
    }

    // -- The color parts --

    // ChannelRedBrush, ChannelGreenBrush and ChannelBlueBrush
    // (EmberTheme.cs 235-237) by the letters DzLabelTight shows.
    var CHANNELS = [["R", "red"], ["G", "green"], ["B", "blue"]];

    // An RGB row's parts: DzLabelTight (PadPage.xaml 295-300) in the
    // channel's color, DzRgbSlider (306-314), whole steps from 0 to 255,
    // and DzValueEditTight (315-322), WPF-UI's TextBox, which writes the
    // byte typed when it loses the focus.
    function rgbParts(src, obj, prop, letter, channel) {
        return [
            h("span", "dz-label-tight " + channel, letter),
            uiSlider(src, obj, prop, { min: 0, max: 255, tick: 1, snap: true, label: letter, cls: "dz-rgb-slider" }),
            valueEdit(src, obj, prop, { int: true, lo: 0, hi: 255, box: "text-box", cls: "dz-value-edit-tight", label: letter })
        ];
    }

    // A color's three RGB rows, each a SettingRow 44 high at the least with
    // its reset (ResetButtonTight, 325). resets[i] is channel i's command
    // and tooltip.
    function rgbRows(src, obj, props, resets) {
        return CHANNELS.map(function (c, i) {
            var row = settingRow({ minHeight: 44 });
            row.add.apply(row, rgbParts(src, obj, props[i], c[0], c[1]));
            row.add(resetButton(src, obj, resets[i][0], resets[i][1]));
            return row;
        });
    }

    // RgbToBrushConverter (Converter/RgbToBrushConverter.cs): a swatch in
    // the color the three members make, each read as a byte.
    function swatchOf(src, obj, props, cls) {
        var swatch = h("span", cls);
        function paint() {
            swatch.style.backgroundColor = "rgb(" + toByte(obj[props[0]]) + ", " + toByte(obj[props[1]]) + ", " +
                toByte(obj[props[2]]) + ")";
        }
        paint();
        src.watch(obj, props, paint);
        return swatch;
    }

    // A color as PadPage's code writes it in a hex box, two capital hex
    // digits a channel, $"{r:X2}{g:X2}{b:X2}" (PadPage.xaml.cs 4923, 4989
    // and 5558).
    function hexText(r, g, b) {
        return [r, g, b].map(function (v) {
            var s = toByte(v).toString(16).toUpperCase();
            return s.length < 2 ? "0" + s : s;
        }).join("");
    }

    // A color as LightbarHexBox_Apply and AudioHexBox_Apply read one
    // (PadPage.xaml.cs 5539-5548, 4964-4973): the text trimmed as
    // String.Trim trims it, one # taken off its front, and then six
    // characters, each pair a byte as byte.TryParse reads it with
    // NumberStyles.HexNumber: one or two hex digits, white space (a space,
    // or 9 to 13) before or after them, and NULs at the end
    // (TryParseBinaryIntegerHexNumberStyle, Number.Parsing.cs 516-716,
    // IsWhite and TrailingZeros, Number.Parsing.Common.cs 302-309). Null
    // for any other text.
    var HEX_PAIR = /^[\t\n\v\f\r ]*([0-9A-Fa-f]{1,2})[\t\n\v\f\r ]*\0*$/;
    function hexColor(text) {
        var t = UI.netTrim(String(text));
        if (t.charAt(0) === "#") t = t.slice(1);
        if (t.length !== 6) return null;
        var out = [];
        for (var i = 0; i < 6; i += 2) {
            var m = HEX_PAIR.exec(t.slice(i, i + 2));
            if (!m) return null;
            out.push(parseInt(m[1], 16));
        }
        return out;
    }

    // A hex box that PadPage's code fills and reads (LightbarHexBox,
    // 11285-11290, and each audio band's, 11519-11523): WPF-UI's TextBox
    // in tabular figures, its text the color as RRGGBB, set when the
    // section draws (PadPage.xaml.cs 549 and 780, through
    // SyncLightbarHexBox, 4985-4990, and SyncOneAudioHex, 4918-4924) and
    // when one of the color's members changes while the box does not hold
    // the keyboard (4845-4849, 4873-4890). Enter and leaving the box apply
    // its text (5523-5532, 4946-4956): a color hexColor reads goes to the
    // three members, and the box shows the color as RRGGBB whatever the
    // text was (5555-5558, 4978). sync() sets the text from the
    // members, as the Sync methods do, and put(text) sets it.
    function hexBox(src, obj, props, cls) {
        var input = K.keyboardRing(src, h("input", "text-box " + cls));
        var put = K.textSelection(src, input);
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("data-number", "");
        input.title = SW.Pad_Lighting_HexTooltip;
        input.setAttribute("aria-label", SW.Pad_Lighting_Hex);
        function current() { return hexText(obj[props[0]], obj[props[1]], obj[props[2]]); }
        function sync() { put(current(), false); }
        function apply() {
            var c = hexColor(input.value);
            if (c) props.forEach(function (p, i) { src.set(obj, p, c[i]); });
            put(c ? hexText(c[0], c[1], c[2]) : current(), false);
        }
        sync();
        src.watch(obj, props, function () { if (global.document.activeElement !== input) sync(); });
        input.addEventListener("keydown", function (e) { if (e.key === "Enter") apply(); });
        input.addEventListener("blur", apply);
        input.sync = sync;
        input.put = function (text) { put(text, false); };
        return input;
    }

    // A plain button holding a glyph and its words, 10 by 4 inside, the
    // glyph 6 before the words (11040-11054): E710 at 12, Add24 at 16
    // standing in, and E72C at 12, ArrowClockwise24 at 16 standing in
    // (web/tools/symbols.py).
    function glyphButton(words, symbol, cls, size) {
        var b = h("button", "ui-button " + cls);
        b.type = "button";
        var glyph = el("i", null, null, b);
        glyph.setAttribute("data-ui", "SymbolIcon");
        glyph.setAttribute("data-symbol", symbol);
        glyph.setAttribute("data-size", size || "16");
        el("span", null, words, b);
        return b;
    }

    // -- The card's parts, in its order --

    // Blend Smoothly (10954-10960), for Color Cycle: its words at the
    // row's start (EndsLabel), and at its end the switch, its words its
    // name, and its SettingResetButton.
    function smoothRow(src, cfg) {
        if (!sent(cfg, "LightbarColorCycleSmooth")) return null;
        return settingRow({ ends: true, minHeight: 44 }).add(
            rowLabel("ends-label", SW.Pad_Lighting_ColorCycleSmooth),
            switchCheck(src, cfg, "LightbarColorCycleSmooth", SW.Pad_Lighting_ColorCycleSmooth),
            settingReset(src, cfg, "ResetLightbarColorCycleSmoothCommand", SW.Pad_Lighting_ColorCycleSmooth));
    }

    // A palette color (10983-11036, 11742-11795): a box on the control fill
    // inside the control stroke with corners 8, 10 inside and 8 to its
    // right and under it, holding its remove button at the right
    // (EmberIconButtonHot, App.xaml 798-800, E738 at 12 in the tertiary
    // color, Subtract24 standing in) 4 over the picker, the picker 8 over
    // the hex line, and the three RGB lines, each 4 over the next. The hex
    // line is the color 36 by 28 with corners 4 inside the control stroke
    // and the entry's Hex, 6 after it, padded 6 by 2 in tabular figures,
    // which writes when it loses the focus (LightbarPaletteEntry.Hex,
    // DeviceSlotConfig.cs 2196-2219).
    var RGB = ["R", "G", "B"];

    function paletteEntry(src, cfg, entry, removeCommand) {
        var box = h("div", "lighting-palette-entry");
        var remove = h("button", "ui-button icon icon-hot lighting-palette-remove");
        remove.type = "button";
        remove.title = SW.Pad_Lighting_RemoveColor;
        remove.setAttribute("aria-label", SW.Pad_Lighting_RemoveColor);
        var glyph = el("i", "lighting-palette-remove-glyph", null, remove);
        glyph.setAttribute("data-ui", "SymbolIcon");
        glyph.setAttribute("data-symbol", "Subtract24");
        glyph.setAttribute("data-size", "16");
        box.appendChild(commandButton(src, remove, cfg, removeCommand, entry));
        box.appendChild(colorPicker(src, entry, RGB));
        var line = el("div", "lighting-entry-hex-line", null, box);
        line.appendChild(swatchOf(src, entry, RGB, "lighting-entry-swatch"));
        line.appendChild(textEdit(src, entry, "Hex", { cls: "lighting-entry-hex", number: true, label: SW.Pad_Lighting_Hex, tip: SW.Pad_Lighting_HexTooltip }));
        CHANNELS.forEach(function (c) {
            var row = el("div", "lighting-rgb-line", null, box);
            rgbParts(src, entry, c[0], c[0], c[1]).forEach(function (part) { row.appendChild(part); });
        });
        return box;
    }

    // A palette (10973-11056 for Color Cycle's, 11730-11815 for Input
    // Reactive's own, DeviceSlotConfig.cs 1345-1374): shown while its
    // member says so (ShowPaletteForBase and ShowPaletteForOverlay,
    // 921-938), its title semibold 6 over the colors, the colors side by
    // side, wrapping, 8 over its buttons, and Add Color and Reset Palette 8
    // apart, 8 over what follows. The colors are drawn again whole when the
    // list changes, each with its own Source.
    var BASE_PALETTE = {
        list: "LightbarPalette", shown: "ShowPaletteForBase", add: "AddPaletteColorCommand",
        remove: "RemovePaletteColorCommand", reset: "ResetPaletteCommand"
    };
    var OVERLAY_PALETTE = {
        list: "LightbarInputReactivePalette", shown: "ShowPaletteForOverlay",
        add: "AddInputReactivePaletteColorCommand", remove: "RemoveInputReactivePaletteColorCommand",
        reset: "ResetInputReactivePaletteCommand"
    };

    function palette(src, cfg, o) {
        if (!sentAll(cfg, [o.list, o.shown])) return null;
        var col = h("div", "stack-panel lighting-palette");
        el("div", "lighting-palette-title", SW.Pad_Lighting_PaletteHeader, col);
        var wrap = el("div", "lighting-palette-wrap", null, col);
        var inner = null;
        function draw() {
            if (inner) inner.close();
            inner = new Source();
            wrap.textContent = "";
            list(cfg[o.list]).forEach(function (entry) {
                if (entry && typeof entry === "object") wrap.appendChild(paletteEntry(inner, cfg, entry, o.remove));
            });
            // The first drawing is upgraded with the section.
            if (UI && UI.upgrade && wrap.isConnected) UI.upgrade(wrap);
        }
        draw();
        src.watch(cfg, o.list, function () { src.frame(draw); });
        src.offs.push(function () { if (inner) inner.close(); });
        var buttons = el("div", "lighting-palette-buttons", null, col);
        buttons.appendChild(commandButton(src, glyphButton(SW.Pad_Lighting_AddColor, "Add24", "lighting-palette-add"), cfg, o.add));
        var reset = glyphButton(SW.Pad_Lighting_ResetPalette, "ArrowClockwise24", "lighting-palette-reset");
        reset.title = SW.Pad_Lighting_ResetPaletteTooltip;
        buttons.appendChild(commandButton(src, reset, cfg, o.reset));
        function shown(v) { show(col, v === true); }
        shown(cfg[o.shown]);
        src.watch(cfg, o.shown, shown);
        return col;
    }

    // A row of a value on a slider (11059-11106, 11702-11721): its label,
    // the slider growing in the row, the value typed in place, its unit
    // where it has one, and its reset. o: { label, prop, min, max, tick,
    // int, digits, unit, command, tip }, digits the decimals of the box's
    // StringFormat F where it has one.
    function sliderRow(src, cfg, o) {
        var row = settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", o.label),
            uiSlider(src, cfg, o.prop, { min: o.min, max: o.max, tick: o.tick, snap: true, int: !!o.int, cls: "dz-slider", label: o.label }),
            valueEdit(src, cfg, o.prop, {
                int: !!o.int, label: o.label,
                format: typeof o.digits === "number" ? function (v) { return fixedF(v, o.digits); } : undefined
            }));
        if (o.unit) row.add(unit(o.unit));
        row.add(resetButton(src, cfg, o.command, o.tip));
        return row;
    }

    // The audio modes' rows (11059-11106): Sensitivity for every audio
    // mode, a gain from 1 to 20 in tenths (DeviceSlotConfig.cs 1550-1554),
    // the two band boundaries for the three band modes, whole percents
    // from 0 to 100 (1601-1615), and Crossfade Width for Crossfade at
    // Boundaries, from 0 to 50 in halves (1625-1629). Each is a double.
    var AUDIO_ROWS = ["AudioLightbarSensitivity", "AudioLowToMidPercent", "AudioMidToHighPercent", "AudioCrossFadePercent"];

    function audioRows(src, cfg) {
        if (!sentAll(cfg, AUDIO_ROWS)) return null;
        var sensitivity = sliderRow(src, cfg, {
            label: SW.Pad_Lighting_AudioLightbar_Sensitivity, prop: "AudioLightbarSensitivity", min: 1, max: 20,
            tick: 0.1, digits: 1, command: "ResetAudioLightbarSensitivityCommand", tip: SW.Pad_ResetAudioLightbarSensitivity
        });
        var bounds = h("div", "stack-panel");
        bounds.appendChild(sliderRow(src, cfg, {
            label: SW.Pad_Lighting_AudioLightbar_LowToMid, prop: "AudioLowToMidPercent", min: 0, max: 100, tick: 1,
            digits: 0, unit: "%", command: "ResetAudioLowToMidPercentCommand", tip: SW.Pad_ResetAudioLowToMidPercent
        }));
        bounds.appendChild(sliderRow(src, cfg, {
            label: SW.Pad_Lighting_AudioLightbar_MidToHigh, prop: "AudioMidToHighPercent", min: 0, max: 100, tick: 1,
            digits: 0, unit: "%", command: "ResetAudioMidToHighPercentCommand", tip: SW.Pad_ResetAudioMidToHighPercent
        }));
        var crossfade = sliderRow(src, cfg, {
            label: SW.Pad_Lighting_AudioLightbar_CrossFadeWidth, prop: "AudioCrossFadePercent", min: 0, max: 50,
            tick: 0.5, digits: 1, unit: "%", command: "ResetAudioCrossFadePercentCommand", tip: SW.Pad_ResetAudioCrossFadePercent
        });
        return [[sensitivity, AUDIO_MODES], [bounds, BAND_MODES], [crossfade, ["AudioCrossFade"]]];
    }

    // The swatches (11136-11265): eight ClickBorders 24 square, corners 6,
    // 6 apart, on the steel raised fill inside the soft steel line, which
    // turns cold under the pointer, each its color 3 in from its edge at
    // corners 3, and its tooltip the color's hex. A press of the left
    // button (ClickMode Press, ClickBorder.cs 82-87), which gives the
    // swatch no focus, or Enter or Space while it has the focus with no
    // modifier held (96-105), runs pick with the swatch's color as RRGGBB:
    // LightbarSwatch_Click (PadPage.xaml.cs 5568-5586) on the Lightbar card,
    // and KeyColorSwatch_Click (5498-5502) on the Key Colors card.
    var SWATCHES = ["0000FF", "FF0000", "00FF00", "FF00FF", "FFBF00", "00FFFF", "FFFFFF", "FF6B2C"];

    function swatchRow(pick) {
        var row = h("div", "lightbar-swatches");
        SWATCHES.forEach(function (tag) {
            var b = el("div", "lightbar-swatch", null, row);
            b.tabIndex = 0;
            b.setAttribute("role", "button");
            b.title = "#" + tag;
            b.setAttribute("aria-label", "#" + tag);
            var fill = el("span", "lightbar-swatch-fill", null, b);
            fill.style.backgroundColor = "#" + tag;
            function click() { pick(tag); }
            b.addEventListener("mousedown", function (e) {
                if (e.button !== 0) return;
                e.preventDefault();
                click();
            });
            b.addEventListener("keydown", function (e) {
                if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    click();
                }
            });
        });
        return row;
    }

    // The single color (11115-11311), for Static, Breathing, Audio Pulse
    // and Strobe: in a box as wide as what it holds, on the control fill
    // inside the control stroke with corners 8, 12 inside and 8 over what
    // follows. The swatches stand 2 under the picker's 12 and 10 over the
    // hex line, and the hex line stands 10 over the three RGB rows. The hex
    // line is a grid of 64, 60 and the rest: the color 48 by 36 with
    // corners 4 inside the control stroke, the word Hex 8 into its column
    // in the secondary color, and LightbarHexBox, 100 wide and padded 6 by
    // 4.
    var SINGLE = ["LightbarRed", "LightbarGreen", "LightbarBlue"];

    function singleColor(src, cfg) {
        if (!sentAll(cfg, SINGLE)) return null;
        var box = h("div", "lighting-color-box lighting-single");
        box.appendChild(colorPicker(src, cfg, SINGLE));
        var hex = hexBox(src, cfg, SINGLE, "lightbar-hex");
        // LightbarSwatch_Click: the color goes to the three members and the
        // hex box shows it.
        box.appendChild(swatchRow(function (tag) {
            var c = hexColor(tag);
            SINGLE.forEach(function (p, i) { src.set(cfg, p, c[i]); });
            hex.put(tag);
        }));
        var line = el("div", "lightbar-hex-line", null, box);
        line.appendChild(swatchOf(src, cfg, SINGLE, "lightbar-hex-swatch"));
        el("span", "lightbar-hex-label", SW.Pad_Lighting_Hex, line);
        line.appendChild(hex);
        rgbRows(src, cfg, SINGLE, [["ResetLightbarRedCommand", SW.Pad_ResetLightbarRed],
            ["ResetLightbarGreenCommand", SW.Pad_ResetLightbarGreen],
            ["ResetLightbarBlueCommand", SW.Pad_ResetLightbarBlue]]).forEach(function (r) { box.appendChild(r); });
        return box;
    }

    // A color block of Battery's and the audio bands' (Low Battery's,
    // 11328-11401, and the four like it): a group named by its title,
    // holding a box on the control fill inside the control stroke with
    // corners 8, 12 inside and 8 to its right and under it. Its title
    // stands semibold 8 over the picker, the picker 8 over the swatch line,
    // and the swatch line 8 over the three RGB rows. The swatch is 36 by 28
    // with corners 4 inside the control stroke. o: { title, props, resets,
    // dock }: dock, where given, stands 6 after the swatch and takes the
    // rest of the line (11517-11524).
    function colorBlock(src, cfg, o) {
        var group = bareGroup(o.title);
        var box = el("div", "lighting-color-box lighting-block", null, group);
        el("div", "lighting-block-title", o.title, box);
        box.appendChild(colorPicker(src, cfg, o.props));
        var line = el("div", "lighting-block-line", null, box);
        line.appendChild(swatchOf(src, cfg, o.props, "lighting-block-swatch"));
        if (o.dock) line.appendChild(o.dock);
        rgbRows(src, cfg, o.props, o.resets).forEach(function (r) { box.appendChild(r); });
        return group;
    }

    // Battery's colors (11322-11477), Low Battery and Full Battery, side by
    // side while the card has the room and wrapping when it has not, 4
    // under the row above. Each channel's reset is tipped with the block's
    // title and the channel's reset, "{0}: {1}" (FormatTextConverter,
    // Converter/FoldSummaryConverters.cs 141-155).
    var BATTERY = [
        { title: "Pad_Lighting_BatteryLowColor", props: ["LightbarBatteryLowR", "LightbarBatteryLowG", "LightbarBatteryLowB"],
            resets: ["ResetLightbarBatteryLowRCommand", "ResetLightbarBatteryLowGCommand", "ResetLightbarBatteryLowBCommand"] },
        { title: "Pad_Lighting_BatteryHighColor", props: ["LightbarBatteryHighR", "LightbarBatteryHighG", "LightbarBatteryHighB"],
            resets: ["ResetLightbarBatteryHighRCommand", "ResetLightbarBatteryHighGCommand", "ResetLightbarBatteryHighBCommand"] }
    ];
    var CHANNEL_RESETS = ["Pad_ResetLightbarRed", "Pad_ResetLightbarGreen", "Pad_ResetLightbarBlue"];

    // A titled block's resets, each command with its tooltip.
    function titledResets(title, commands) {
        return commands.map(function (command, i) {
            return [command, format(SW.Pad_Lighting_KeyColors_LightColor_Format, [title, SW[CHANNEL_RESETS[i]]])];
        });
    }

    function batteryColors(src, cfg) {
        if (!BATTERY.every(function (b) { return sentAll(cfg, b.props); })) return null;
        var wrap = h("div", "lighting-block-wrap");
        BATTERY.forEach(function (b) {
            var title = SW[b.title];
            wrap.appendChild(colorBlock(src, cfg, { title: title, props: b.props, resets: titledResets(title, b.resets) }));
        });
        return wrap;
    }

    // The audio bands' colors (11488-11671), Quiet, Medium and Loud, side
    // by side while the card has the room and wrapping when it has not,
    // each with its hex box filling the line and, docked at the line's
    // end, a SettingResetButton named by the band's color. The reset gives
    // the band its first color back, green, yellow or red, and then sets
    // each band's box from its color (ResetAudioColor_Click and
    // ResetAudioColor, PadPage.SettingResets.cs 117-135).
    var BANDS = [
        { title: "Pad_Lighting_AudioLightbar_LowColor", label: "ResetLabel_LowColor", first: [0, 255, 0], props: ["AudioLowR", "AudioLowG", "AudioLowB"],
            resets: [["ResetAudioLowRCommand", "Pad_ResetAudioLowR"], ["ResetAudioLowGCommand", "Pad_ResetAudioLowG"],
                ["ResetAudioLowBCommand", "Pad_ResetAudioLowB"]] },
        { title: "Pad_Lighting_AudioLightbar_MidColor", label: "ResetLabel_MidColor", first: [255, 255, 0], props: ["AudioMidR", "AudioMidG", "AudioMidB"],
            resets: [["ResetAudioMidRCommand", "Pad_ResetAudioMidR"], ["ResetAudioMidGCommand", "Pad_ResetAudioMidG"],
                ["ResetAudioMidBCommand", "Pad_ResetAudioMidB"]] },
        { title: "Pad_Lighting_AudioLightbar_HighColor", label: "ResetLabel_HighColor", first: [255, 0, 0], props: ["AudioHighR", "AudioHighG", "AudioHighB"],
            resets: [["ResetAudioHighRCommand", "Pad_ResetAudioHighR"], ["ResetAudioHighGCommand", "Pad_ResetAudioHighG"],
                ["ResetAudioHighBCommand", "Pad_ResetAudioHighB"]] }
    ];

    function bandColors(src, cfg) {
        if (!BANDS.every(function (b) { return sentAll(cfg, b.props); })) return null;
        var wrap = h("div", "lighting-block-wrap");
        var boxes = BANDS.map(function (b) { return hexBox(src, cfg, b.props, "band-hex"); });
        BANDS.forEach(function (b, i) {
            var dock = h("span", "band-hex-dock");
            dock.appendChild(boxes[i]);
            var reset = h("button", "ui-button quiet-reset");
            reset.type = "button";
            reset.setAttribute("data-ui", "SettingResetButton");
            reset.setAttribute("data-setting-label", SW[b.label]);
            reset.addEventListener("click", function () {
                b.props.forEach(function (p, k) { src.set(cfg, p, b.first[k]); });
                boxes.forEach(function (x) { x.sync(); });
                boxes[i].put(hexText(b.first[0], b.first[1], b.first[2]));
            });
            dock.appendChild(reset);
            wrap.appendChild(colorBlock(src, cfg, {
                title: SW[b.title], props: b.props, dock: dock,
                resets: b.resets.map(function (r) { return [r[0], SW[r[1]]]; })
            }));
        });
        return wrap;
    }

    // Input Reactive (11681-11692): the overlay's picker, shown always, by
    // the enum's names in its order, Off, Random, Cycle and Fixed
    // (DeviceSlotConfig.cs 2347-2362), as SelectedIndex binds it through
    // EnumIndexConverter (Converter/EnumIndexConverter.cs 17-32). It takes
    // the row's room up to 444 and stands at its left as wide as its words,
    // 120 at the least.
    function reactiveRow(src, cfg) {
        if (!sent(cfg, "InputReactiveMode")) return null;
        var picker = comboBox(src, cfg, "InputReactiveMode", [
            { text: SW.Pad_Lighting_InputReactive_Off, value: "Off" },
            { text: SW.Pad_Lighting_InputReactive_Random, value: "Random" },
            { text: SW.Pad_Lighting_InputReactive_Cycle, value: "Cycle" },
            { text: SW.Pad_Lighting_InputReactive_Fixed, value: "Fixed" }
        ], { minWidth: 120, label: SW.Pad_Lighting_InputReactive });
        picker.style.maxWidth = "444px";
        return settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Lighting_InputReactive),
            fillsSlot(picker, 444),
            resetButton(src, cfg, "ResetInputReactiveModeCommand", SW.Pad_ResetInputReactive));
    }

    // Pulse Hold and Pulse Decay (11701-11722), while the overlay is on
    // (IsInputReactiveActive, DeviceSlotConfig.cs 915): whole ms from 0 to
    // 5000 in steps of 50 (1503-1519).
    function pulseRows(src, cfg) {
        if (!sentAll(cfg, ["IsInputReactiveActive", "LightbarInputHoldMs", "LightbarInputDecayMs"])) return null;
        var rows = h("div", "stack-panel");
        rows.appendChild(sliderRow(src, cfg, {
            label: SW.Pad_Lighting_InputHold, prop: "LightbarInputHoldMs", min: 0, max: 5000, tick: 50, int: true,
            unit: SW.Common_Ms, command: "ResetLightbarInputHoldCommand", tip: SW.Pad_ResetLightbarInputHold
        }));
        rows.appendChild(sliderRow(src, cfg, {
            label: SW.Pad_Lighting_InputDecay, prop: "LightbarInputDecayMs", min: 0, max: 5000, tick: 50, int: true,
            unit: SW.Common_Ms, command: "ResetLightbarInputDecayCommand", tip: SW.Pad_ResetLightbarInputDecay
        }));
        function shown(v) { show(rows, v === true); }
        shown(cfg.IsInputReactiveActive);
        src.watch(cfg, "IsInputReactiveActive", shown);
        return rows;
    }

    // Per-Press Flash Color (11821-11878), while the overlay is Fixed
    // (IsInputReactiveFixed, DeviceSlotConfig.cs 950-951): a group named by
    // its title, holding a box as wide as what it holds on the control
    // fill inside the control stroke with corners 8, 12 inside and 8 over
    // what follows. Its title stands semibold 8 over the picker, and the
    // picker 12 over the three RGB rows, whose resets are tipped as
    // Battery's are.
    var FLASH = ["InputReactiveR", "InputReactiveG", "InputReactiveB"];
    var FLASH_RESETS = ["ResetInputReactiveRCommand", "ResetInputReactiveGCommand", "ResetInputReactiveBCommand"];

    function flashColor(src, cfg) {
        if (!sentAll(cfg, FLASH.concat(["IsInputReactiveFixed"]))) return null;
        var title = SW.Pad_Lighting_InputReactive_FixedColor;
        var group = bareGroup(title);
        var box = el("div", "lighting-color-box lighting-flash", null, group);
        el("div", "lighting-block-title", title, box);
        box.appendChild(colorPicker(src, cfg, FLASH));
        rgbRows(src, cfg, FLASH, titledResets(title, FLASH_RESETS)).forEach(function (r) { box.appendChild(r); });
        function shown(v) { show(group, v === true); }
        shown(cfg.IsInputReactiveFixed);
        src.watch(cfg, "IsInputReactiveFixed", shown);
        return group;
    }

    // Keep the Game's Color, the first row of GameColorHoldHost, which shows
    // where a game's color reaches the picked device (the fact gameColorHold):
    // how long the device keeps it, in Player Number with the overlay off. The
    // picker looks like the mode's and lists the times by their Label
    // (GameColorHoldChoice, DeviceSlotConfig.cs 2389-2423). The box leaves
    // Until the Game Closes out of them (model/PageRoot.cs, GameColorHoldRoot).
    // A device that holds it, from a PC's settings, shows it as its choice.
    function holdRow(src, cfg) {
        var md = src.model(), times = md && md.root() && md.root().GameColorHold;
        if (!sentAll(cfg, ["GameColorHoldSeconds", "IsInputReactiveActive"]) || !times || !sent(times, "Choices")) return null;
        var offered = list(times.Choices).map(function (c) { return c.Seconds; });
        var all = sent(times, "AllChoices") ? list(times.AllChoices) : list(times.Choices);
        var picker = comboBox(src, cfg, "GameColorHoldSeconds", all.map(function (c) {
            return { text: c.Label, value: c.Seconds, collapsed: offered.indexOf(c.Seconds) < 0 };
        }), { minWidth: 120, label: SW.Pad_Lighting_GameColorHold, numbers: true });
        picker.style.maxWidth = "444px";
        picker.setAttribute("data-tip", SW.Pad_Lighting_GameColorHold_Tooltip);
        var row = settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Lighting_GameColorHold, SW.Pad_Lighting_GameColorHold_Tooltip),
            fillsSlot(picker, 444),
            settingReset(src, cfg, "ResetGameColorHoldCommand", SW.Pad_Lighting_GameColorHold));
        function shown() { show(row, cfg.LightbarMode === "PlayerNumber" && cfg.IsInputReactiveActive === false); }
        shown();
        src.watch(cfg, ["LightbarMode", "IsInputReactiveActive"], shown);
        return row;
    }

    // LightbarGamesLine, under that row in the same host: 13 in the tertiary
    // color, wrapping, 4 over and under and 8 short of the right, shown while
    // the mode is Player Number and the overlay is off.
    function gamesLine(src, cfg) {
        if (!sent(cfg, "IsInputReactiveActive")) return null;
        var line = h("div", "lightbar-games-line", SW.Pad_Lighting_GamesWin_Hint);
        function shown() { show(line, cfg.LightbarMode === "PlayerNumber" && cfg.IsInputReactiveActive === false); }
        shown();
        src.watch(cfg, ["LightbarMode", "IsInputReactiveActive"], shown);
        return line;
    }

    // The lit lightbar (BuildLightbarPreview and SyncLightbarPreview,
    // PadPage.xaml.cs), 240 wide in the middle of a LiveWell
    // (LightbarPreviewPanel). It is the 2D drawing of the
    // controller at rest, a DualShock 4's or a DualSense's, with its strips
    // lit as the mode lights them. The strips keep the places PadForge
    // measured against the drawing: file, x, y, width and height.
    var STRIPS = {
        ds4: ["DS4", [["DS4_Lightbar_Front.png", 510, 228, 446, 5], ["DS4_Lightbar_Rear.png", 495, 111, 474, 28]]],
        dualsense: ["DualSense", [["DualSense_Lightbar.png", 411, 189, 647, 293]]]
    };
    // The members SyncLightbarPreview reads, each of which runs it again
    // (OnDeviceConfigChanged).
    var PREVIEW = ["LightbarMode", "LightbarRed", "LightbarGreen", "LightbarBlue", "LightbarPeriodMs", "LightbarRainbowBrightness",
        "LightbarBatteryLowR", "LightbarBatteryLowG", "LightbarBatteryLowB",
        "LightbarBatteryHighR", "LightbarBatteryHighG", "LightbarBatteryHighB"];
    // The cold blue, and the steel Off leaves on the strips.
    var COLD_BLUE = [0x58, 0xB6, 0xE4], OFF_STEEL = [0x2A, 0x2E, 0x33];
    // The hue wheel, a full turn a period.
    var WHEEL = [[255, 0, 0], [255, 255, 0], [0, 255, 0], [0, 255, 255], [0, 0, 255], [255, 0, 255], [255, 0, 0]];
    var pictures = 0;

    function rgbOf(c) { return "rgb(" + c.join(", ") + ")"; }

    // WPF moves a color between two keyframes in linear light (Color's
    // operators work on its scRGB values), and a browser on the bytes. So
    // each leg of the wheel goes in eighths, worked out as WPF does.
    function inLinear(from, to, t) {
        return from.map(function (a, i) {
            function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
            var v = lin(a) + (lin(to[i]) - lin(a)) * t;
            return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
        });
    }
    function wheelFrames(share) {
        var wheel = WHEEL.map(function (c) { return c.map(function (v) { return Math.round(v * share); }); }), frames = [];
        for (var i = 0; i < 48; i++) frames.push({ offset: i / 48, color: rgbOf(inLinear(wheel[i >> 3], wheel[(i >> 3) + 1], (i % 8) / 8)) });
        frames.push({ offset: 1, color: rgbOf(wheel[6]) });
        return frames;
    }

    // Breathing: up from 0.15 to 1 and back within a period, each way on a
    // SineEase in and out.
    function breathFrames() {
        var frames = [];
        for (var i = 0; i <= 32; i++) frames.push({ offset: i / 32, opacity: 0.15 + 0.85 * (1 - Math.cos(2 * Math.PI * i / 32)) / 2 });
        return frames;
    }

    function lightbarPicture(src, cfg, pad, isDs4) {
        var NS = "http://www.w3.org/2000/svg";
        function node(tag, attrs, parent) {
            var e = document.createElementNS(NS, tag);
            for (var k in attrs) e.setAttribute(k, attrs[k]);
            if (parent) parent.appendChild(e);
            return e;
        }
        var type = isDs4 ? "ds4" : "dualsense", folder = "/img/2DModels/" + STRIPS[type][0] + "/", id = "lightbar-picture-" + (++pictures);
        var well = h("div", "live-well lightbar-well");
        // It says nothing to a screen reader, as PadForge's pictures of
        // decoration do not, and it does not mirror.
        var svg = node("svg", { "class": "lightbar-picture", "aria-hidden": "true" }, well);
        var defs = node("defs", {}, svg), under = node("g", {}, svg), body = node("g", {}, svg), over = node("g", {}, svg);
        // The lit group. Its glow is WPF's DropShadowEffect with no offset,
        // BlurRadius 48 and Opacity 0.55, in currentColor (pad-lights.css),
        // and the strips take the same color unless a mode fills them
        // otherwise. The group's opacity dims the glow with the strips.
        var lit = node("g", { "class": "lightbar-lit" }, svg);
        var wash = node("linearGradient", { id: id + "-wash" }, defs);
        node("stop", { offset: 0, "stop-color": rgbOf(COLD_BLUE) }, wash);
        var warm = node("stop", { offset: 1 }, wash);
        STRIPS[type][1].forEach(function (s, i) {
            var at = { x: s[1], y: s[2], width: s[3], height: s[4] };
            var mask = node("mask", Object.assign({ id: id + "-" + i, maskUnits: "userSpaceOnUse" }, at), defs);
            mask.style.maskType = "alpha";
            node("image", Object.assign({ href: folder + s[0], preserveAspectRatio: "none" }, at), mask);
            node("rect", Object.assign({ mask: "url(#" + id + "-" + i + ")" }, at), lit);
        });
        // The drawing's own parts (AddLightbarRestParts): the triggers under
        // the body and the stick caps over it.
        function image(href, x, y, w, hgt, into) {
            node("image", { href: "/img/" + href, x: x, y: y, width: w, height: hgt, preserveAspectRatio: "none" }, into);
        }
        function drawn(layout) {
            svg.setAttribute("viewBox", "0 0 " + layout.baseWidth + " " + layout.baseHeight);
            image(layout.basePath, 0, 0, layout.baseWidth, layout.baseHeight, body);
            list(layout.overlays).forEach(function (o) {
                if (o.type === "triggerBase") image(o.image, o.x, o.y, o.w, o.h, under);
                else if (o.type === "stickRing") image(o.image, o.x, o.y, o.w, o.h, over);
            });
        }
        // A layout that did not come is asked for once more, after a moment.
        global.PadForgeLayoutView.fetchLayout(type, "", drawn, function () {
            setTimeout(function () {
                if (svg.isConnected) global.PadForgeLayoutView.fetchLayout(type, "", drawn);
            }, 2000);
        });

        function color(names) { return names.map(function (n) { return toByte(cfg[n]); }); }
        // Battery's share between its low and its high color: the picked
        // device's percent, and full without one.
        function charge() {
            var d = pad.SelectedMappedDevice, text = d && typeof d.BatteryText === "string" ? d.BatteryText : "";
            var m = /^\s*([+-]?\d+)\s*%/.exec(text);
            return m ? Math.min(100, Math.max(0, +m[1])) / 100 : 1;
        }
        var running = null;
        function sync() {
            if (running) running.cancel();
            running = null;
            var motion = animationsOn();
            // The synthesizer's floor: a full cycle a period.
            var period = Math.max(+cfg.LightbarPeriodMs || 0, 250);
            var base = color(["LightbarRed", "LightbarGreen", "LightbarBlue"]), shade = base, fill = "currentColor", opacity = 1, frames = null;
            switch (shownLightbarMode(cfg.LightbarMode)) {
                case "PlayerNumber":
                    // The box works this color out (LightbarPlayerColor,
                    // model/SelectedDeviceCaps.cs).
                    shade = hexColor(pad.LightbarPlayerColor) || COLD_BLUE;
                    break;
                case "Off":
                    shade = OFF_STEEL;
                    opacity = 0.25;
                    break;
                case "Breathing":
                    if (motion) frames = breathFrames();
                    else opacity = 0.6;
                    break;
                case "Rainbow":
                case "ColorCycle":
                case "AudioPulseRainbow":
                    if (motion) frames = wheelFrames(cfg.LightbarMode === "Rainbow" ? Math.min(100, Math.max(0, +cfg.LightbarRainbowBrightness || 0)) / 100 : 1);
                    break;
                case "Strobe":
                    if (motion) frames = [{ offset: 0, opacity: 1, easing: "steps(1, end)" }, { offset: 0.5, opacity: 0, easing: "steps(1, end)" }, { offset: 1, opacity: 0 }];
                    break;
                case "Battery":
                    var low = color(["LightbarBatteryLowR", "LightbarBatteryLowG", "LightbarBatteryLowB"]), t = charge();
                    shade = color(["LightbarBatteryHighR", "LightbarBatteryHighG", "LightbarBatteryHighB"]).map(function (v, i) {
                        return Math.round(low[i] + (v - low[i]) * t);
                    });
                    break;
                case "AudioPulse":
                case "AudioPulseRandom":
                case "AudioThresholds":
                case "AudioGradient":
                case "AudioCrossFade":
                    // The page does not have the sound's peak, as PadForge's
                    // does not: the cold blue to the color.
                    warm.setAttribute("stop-color", rgbOf(base));
                    fill = "url(#" + id + "-wash)";
                    break;
            }
            lit.style.color = rgbOf(shade);
            lit.style.fill = fill;
            lit.style.opacity = opacity;
            if (!frames) return;
            running = lit.animate(frames, { duration: period, iterations: Infinity });
            // Each loop keeps to the clock, so a slider's drag that runs this
            // again and again does not hold it at its start.
            running.startTime = document.timeline.currentTime - Date.now() % 86400000 % period;
        }
        sync();
        src.watch(cfg, PREVIEW, sync);
        src.watch(pad, "LightbarPlayerColor", function () { if (cfg.LightbarMode === "PlayerNumber") sync(); });
        // Battery alone reads the device, so another mode's loop does not
        // start over with each percent (OnSelectedDeviceInfoChanged).
        var device = null;
        function follow() {
            if (device) device.close();
            device = new Source();
            if (pad.SelectedMappedDevice && typeof pad.SelectedMappedDevice === "object")
                device.watch(pad.SelectedMappedDevice, "BatteryText", function () { if (cfg.LightbarMode === "Battery") sync(); });
        }
        follow();
        src.watch(pad, "SelectedMappedDevice", function () { follow(); sync(); });
        src.offs.push(function () {
            if (running) running.cancel();
            device.close();
        });
        return well;
    }

    function lightbarModeBody(src, cfg, pad, fact) {
        if (!(fact("hasLightbar") || fact("hasPeripheralLighting")) || !sentAll(cfg, LIGHTBAR)) return null;
        var settings = h("div", "stack-panel"), body;
        if (fact("hasLightbar")) {
            // PartBodyPanel's own sizes (Controls/PartBodyPanel.cs).
            body = partBody(src, settings, lightbarPicture(src, cfg, pad, fact("lightbarIsDs4")), {
                settingsWidth: function () { return 660; }, liveLeast: function () { return 318; }
            });
        } else {
            body = h("div", "part-body-panel");
            body.appendChild(settings);
        }
        // The parts that show for some modes, each with its modes.
        var byMode = [];
        function add(part, modes) {
            if (!part) return;
            settings.appendChild(part);
            if (modes) byMode.push([part, modes]);
        }

        // The mode (10744-10787): the row's room up to 444, standing at its
        // left as wide as its words, 120 at the least.
        var picker = comboBox(src, cfg, "LightbarMode", LIGHTBAR_MODES.map(function (m) {
            return { text: SW[m[1]], value: m[0] };
        }), { minWidth: 120, label: SW.Pad_Lighting_Mode, shownAs: shownLightbarMode });
        picker.style.maxWidth = "444px";
        add(settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Lighting_Mode),
            fillsSlot(picker, 444),
            resetButton(src, cfg, "ResetLightbarModeCommand", SW.Pad_ResetLightbarMode)));

        // The period (10799-10809), for the modes that run on a clock: from
        // 250 to 10000 ms in steps of 250, which the setter also holds it to
        // (DeviceSlotConfig.cs 985-989).
        add(sliderRow(src, cfg, {
            label: SW.Pad_Lighting_Period, prop: "LightbarPeriodMs", min: 250, max: 10000, tick: 250, int: true,
            unit: SW.Common_Ms, command: "ResetLightbarPeriodCommand", tip: SW.Pad_ResetLightbarPeriod
        }), PERIOD_MODES);

        // The brightness (10813-10823), for Rainbow alone: a whole percent
        // from 0 to 100 (DeviceSlotConfig.cs 1137-1141).
        add(sliderRow(src, cfg, {
            label: SW.Pad_Lighting_RainbowBrightness, prop: "LightbarRainbowBrightness", min: 0, max: 100, tick: 1,
            int: true, unit: "%", command: "ResetLightbarRainbowBrightnessCommand", tip: SW.Pad_ResetLightbarRainbowBrightness
        }), ["Rainbow"]);

        add(smoothRow(src, cfg), ["ColorCycle"]);
        add(palette(src, cfg, BASE_PALETTE));
        (audioRows(src, cfg) || []).forEach(function (r) { add(r[0], r[1]); });
        add(singleColor(src, cfg), SINGLE_MODES);
        add(batteryColors(src, cfg), ["Battery"]);
        add(bandColors(src, cfg), BAND_MODES);
        add(reactiveRow(src, cfg));
        add(pulseRows(src, cfg));
        add(palette(src, cfg, OVERLAY_PALETTE));
        add(flashColor(src, cfg));
        // The card's foot, where a game's color reaches the picked device.
        if (fact("gameColorHold")) { add(holdRow(src, cfg)); add(gamesLine(src, cfg)); }

        function shown(v) { byMode.forEach(function (m) { show(m[0], modeIs(v, m[1])); }); }
        shown(cfg.LightbarMode);
        src.watch(cfg, "LightbarMode", shown);
        return body;
    }

    // The Indicator LEDs line (11927-12190)

    // LED Brightness's items (11966-11968): PlayerLedBrightness's names in
    // its order, High, Medium and Low (DeviceSlotConfig.cs 2146-2151), as
    // SelectedIndex binds them through EnumIndexConverter
    // (Converter/EnumIndexConverter.cs 17-32). The line's summary reads the
    // same names (11939-11946).
    var LED_BRIGHTNESS = [
        { text: SW.Pad_Lighting_PlayerLed_Brightness_High, value: "High" },
        { text: SW.Pad_Lighting_PlayerLed_Brightness_Medium, value: "Medium" },
        { text: SW.Pad_Lighting_PlayerLed_Brightness_Low, value: "Low" }
    ];

    // Player Pattern's items (12013-12154), each the PlayerLedMode its Tag
    // names (DeviceSlotConfig.cs 2122-2142), as SelectedValue binds them by
    // SelectedValuePath Tag (11991-11992), and the five pips its template
    // draws: o lit (LedPipOn), - unlit (LedPipOff) and a an ember outline,
    // the pattern following the player's number (LedPipAuto). Battery's
    // words are the Guide LED's Battery Level (12132-12136).
    var LED_PATTERNS = [
        { text: SW.Pad_Lighting_PlayerLed_PlayerNumber, value: "PlayerNumber", pips: "aaaaa" },
        { text: SW.Pad_Lighting_PlayerLed_Off, value: "Off", pips: "-----" },
        { text: SW.Pad_Lighting_PlayerLed_P1, value: "Player1", pips: "--o--" },
        { text: SW.Pad_Lighting_PlayerLed_P2, value: "Player2", pips: "-o-o-" },
        { text: SW.Pad_Lighting_PlayerLed_P3, value: "Player3", pips: "o-o-o" },
        { text: SW.Pad_Lighting_PlayerLed_P4, value: "Player4", pips: "oo-oo" },
        { text: SW.Pad_Lighting_PlayerLed_All, value: "All", pips: "ooooo" },
        { text: SW.Pad_Lighting_GuideLed_Battery, value: "Battery", pips: "ooo--" }
    ];

    // Mute LED Mode's items (12162-12165): MicLedMode's names in its order
    // (DeviceSlotConfig.cs 2085-2091), by EnumIndexConverter.
    var MIC_LED_MODES = [
        { text: SW.Pad_Lighting_MicLed_Off, value: "Off" },
        { text: SW.Pad_Lighting_MicLed_Solid, value: "Solid" },
        { text: SW.Pad_Lighting_MicLed_Pulse, value: "Pulse" },
        { text: SW.Pad_Lighting_MicLed_FollowDevice, value: "FollowDeviceMute" }
    ];

    // A Player Pattern item as its ContentTemplate draws it, in the open
    // list and in the closed box alike (the select's boxItemView,
    // controls/controls.js): a row of five pips, 6 before the words, each
    // pip 6 round with 3 after it (11995-12012). pad-lights.css draws them.
    function pipRow(pips, words) {
        var row = h("span", "led-pattern");
        var set = el("span", "led-pips", null, row);
        for (var i = 0; i < pips.length; i++) {
            var c = pips.charAt(i);
            el("span", "led-pip " + (c === "o" ? "on" : c === "a" ? "auto" : "off"), null, set);
        }
        el("span", "led-pattern-words", words, row);
        return row;
    }

    // The Audio Device picker (12180-12186): the endpoints in
    // MicLedAvailableDevices by Display, writing the picked one's Id to
    // MicLedFollowDeviceId (DisplayMemberPath and SelectedValuePath), as a
    // macro step's pickers do (pages/pad-macro-actions.js, picker). An Id
    // the list does not hold shows no item. A new list shows at once, and
    // showing it writes nothing. Each time the list opens, the page asks
    // the box to run MicLedDevicePicker_DropDownOpened (PadPage.xaml.cs
    // 6451-6467) on the pad's page, which makes the list again
    // (DeviceSlotConfig.cs 770-774) and keeps the picked Id. The pad lists
    // the call among its $commands while the box offers it
    // (model/PageRoot.cs). The box's list holds ALSA's playback and capture
    // devices (model/shims/BoundaryAudioEndpoints.cs).
    function audioDevicePicker(src, cfg, pad) {
        var select = h("select");
        select.setAttribute("data-ui", "ComboBox");
        select.style.minWidth = "120px";
        select.style.maxWidth = "340px";
        select.setAttribute("aria-label", SW.Pad_Lighting_MicLed_FollowDevice_Picker);
        var ids = [];
        function pick(v) {
            var at = ids.indexOf(v);
            if (select.selectedIndex !== at) select.selectedIndex = at;
            if (UI && UI.refresh) UI.refresh(select);
        }
        function fill() {
            select.textContent = "";
            ids = [];
            list(cfg.MicLedAvailableDevices).forEach(function (it) {
                if (!it || typeof it !== "object") return;
                var opt = el("option", null, it.Display == null ? "" : String(it.Display), select);
                opt.value = String(ids.length);
                ids.push(it.Id);
            });
            pick(cfg.MicLedFollowDeviceId);
        }
        select.addEventListener("change", function () {
            var i = select.selectedIndex;
            if (i < 0 || i >= ids.length) return;
            src.set(cfg, "MicLedFollowDeviceId", ids[i]);
            src.settle(cfg, "MicLedFollowDeviceId", pick);
        });
        select.addEventListener("dropdownopened", function () {
            if (src.has(pad, "MicLedDevicePicker_DropDownOpened")) src.invoke(pad, "MicLedDevicePicker_DropDownOpened");
        });
        src.watch(cfg, "MicLedFollowDeviceId", pick);
        src.watch(cfg, "MicLedAvailableDevices", fill);
        fill();
        return select;
    }

    // The line, shown for a device with a player row and a mute LED: a
    // DualSense or a DualSense Edge, or a relayed device that reports them,
    // such as a phone drawing a DualSense (PadPage.xaml.cs 1166, 1168-1182
    // and 1373-1374). Its icon is EF31 at 18, its summary the brightness by
    // its name, and it has a Reset All. The icon is steel, since no IsOn is bound (FoldPart.cs 183-184).
    // EF31 is a traffic light, which Fluent lacks, and GridCircles24 stands
    // in for it (web/tools/symbols.py) at 20.83: EF31 inks 0.870 by 1.0 of
    // its em in Segoe Fluent Icons and GridCircles24 0.752 by 0.752 of its
    // box, so 18 grows by the lesser ratio. Its rows are the brightness,
    // the pattern, the mute LED's mode and, while that follows an audio
    // device, the device. Null where it does not show, or where the box
    // has not sent the members it binds.
    var INDICATOR = ["PlayerLedBrightness", "PlayerLedMode", "MicLedMode", "IsMicLedFollowDevice",
        "MicLedFollowDeviceId", "MicLedAvailableDevices"];

    function indicatorLedsLine(src, cfg, pad, fact) {
        if (!fact("hasIndicatorLeds") || !sentAll(cfg, INDICATOR)) return null;
        var line = foldCard(src, {
            key: "Pad.Lights.Indicators", header: SW.Pad_Lighting_IndicatorLeds, hint: SW.Pad_IndicatorLeds_FoldHint,
            description: SW.Pad_Lighting_IndicatorLeds_Subtitle, symbol: "GridCircles24", size: 20.83,
            action: resetAllButton(src, cfg, "ResetIndicatorLedsAllCommand", SW.Pad_ResetIndicatorLeds)
        });
        var body = line.body;

        // The summary (11939-11946): IndexTextConverter's name for the
        // brightness's place, nothing for a place the list lacks
        // (Converter/FoldSummaryConverters.cs 111-130).
        function summary(v) {
            var at = LED_BRIGHTNESS.map(function (b) { return b.value; }).indexOf(v);
            line.setSummary(at >= 0 ? LED_BRIGHTNESS[at].text : "");
        }
        summary(cfg.PlayerLedBrightness);
        src.watch(cfg, "PlayerLedBrightness", summary);

        // Each picker takes the row's room up to 340 and stands at its left
        // as wide as its words, 120 at the least.
        function row(labelWords, picker, reset) {
            picker.style.maxWidth = "340px";
            return settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
                rowLabel("dz-label", labelWords), fillsSlot(picker, 340), reset);
        }
        body.appendChild(row(SW.Pad_Lighting_LedBrightness,
            comboBox(src, cfg, "PlayerLedBrightness", LED_BRIGHTNESS, { minWidth: 120, label: SW.Pad_Lighting_LedBrightness }),
            resetButton(src, cfg, "ResetPlayerLedBrightnessCommand", SW.Pad_ResetLedBrightness)));

        var pattern = comboBox(src, cfg, "PlayerLedMode", LED_PATTERNS, { minWidth: 120, label: SW.Pad_Lighting_PlayerPattern });
        pattern.boxItemView = function (opt, i) { return pipRow(LED_PATTERNS[i] ? LED_PATTERNS[i].pips : "", opt.textContent); };
        body.appendChild(row(SW.Pad_Lighting_PlayerPattern, pattern,
            resetButton(src, cfg, "ResetPlayerLedModeCommand", SW.Pad_ResetPlayerPattern)));

        body.appendChild(row(SW.Pad_Lighting_MuteLedMode,
            comboBox(src, cfg, "MicLedMode", MIC_LED_MODES, { minWidth: 120, label: SW.Pad_Lighting_MuteLedMode }),
            resetButton(src, cfg, "ResetMicLedModeCommand", SW.Pad_ResetMuteLedMode)));

        // The Audio Device row (12177-12189), while the mute LED follows an
        // audio device (IsMicLedFollowDevice, BoolToVisibilityConverter),
        // its reset ResetSettingCommand for MicLedFollowDeviceId.
        var device = row(SW.Pad_Lighting_MicLed_FollowDevice_Picker, audioDevicePicker(src, cfg, pad),
            settingReset(src, cfg, "ResetSettingCommand", SW.Pad_Lighting_MicLed_FollowDevice_Picker, "MicLedFollowDeviceId"));
        function follows(v) { show(device, v === true); }
        follows(cfg.IsMicLedFollowDevice);
        src.watch(cfg, "IsMicLedFollowDevice", follows);
        body.appendChild(device);
        return line;
    }

    // The Lighting Control line (12192-12260)

    // Lighting Hold's items (12253-12255): PeripheralClaimLevel's names in
    // its order, Colors, Power and HostMode (DeviceSlotConfig.cs
    // 2397-2409), as SelectedIndex binds them through EnumIndexConverter.
    var HOLDS = [
        { text: SW.Pad_Lighting_ClaimLevel_Colors, value: "Colors" },
        { text: SW.Pad_Lighting_ClaimLevel_Power, value: "Power" },
        { text: SW.Pad_Lighting_ClaimLevel_HostMode, value: "HostMode" }
    ];

    // SizeLightingHold (PadPage.xaml.cs 288-309): the picker's cap is its
    // widest option in the language, the hidden one too, its words rounded
    // up with the closed box's 52 and 8 of slack (LightingHoldCap,
    // 274-286), in place of the markup's 534, which holds the Spanish last
    // option. The box is measured in its own face once it is drawn and
    // again once the page's fonts have loaded, as the shared ComboBox
    // measures a box sized to its items (controls/controls.js).
    var HOLD_MAX = 534, PICKER_CHROME = 52, PICKER_SLACK = 8;
    var holdMeter = null;

    function capHold(src, picker, slot) {
        function size() {
            var box = picker.boxCombo && picker.boxCombo.box;
            if (src.closed || !box || !box.isConnected) return;
            var cs = getComputedStyle(box);
            holdMeter = holdMeter || document.createElement("canvas").getContext("2d");
            holdMeter.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
            var widest = 0;
            HOLDS.forEach(function (o) { if (o.text) widest = Math.max(widest, holdMeter.measureText(o.text).width); });
            if (widest <= 0) return;
            var cap = Math.ceil(widest) + PICKER_CHROME + PICKER_SLACK;
            box.style.maxWidth = cap + "px";
            slot.style.setProperty("--MaxWidth", cap + "px");
        }
        src.frame(size);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(size);
    }

    // The line, shown for a lit mouse or keyboard and never for a vendor or
    // unit row, which lighting is all of (PadPage.xaml.cs 1304-1308). Its
    // icon, E7E8 at 18, is Power24 at 22.17, as the Motion section's
    // Engage line draws it, lit while the switch is on (IsOn). The switch
    // and its reset stand on the line, open or closed (FoldCard.Switch,
    // 12205-12213). The switch is SwitchCheckBox, which draws no words:
    // its Content is its name for a screen reader (ControllerIcons.xaml
    // 993-1003). The line opens to the Lighting Hold row for a device that
    // offers a hold, and a device that offers none has the line alone,
    // which does not open, with no hint (ShowLightingControlLine, 687-702).
    // The hold offered is the box's, OfferedLightingHold's (633-639), as
    // the device facts carry it (offeredHold). Null where it does not
    // show, or where the box has not sent the members it binds.
    var CONTROL = ["PeripheralLightingEnabled", "PeripheralClaimLevel"];

    function lightingControlLine(src, cfg, pad, fact) {
        if (!fact("hasPeripheralLighting") || fact("vendorLightingRow") || !sentAll(cfg, CONTROL)) return null;
        var caps = pad.SelectedDeviceCaps;
        var offered = caps && typeof caps === "object" && typeof caps.offeredHold === "number" ? caps.offeredHold : 0;
        var sw = h("span", "fold-switch");
        sw.appendChild(switchCheck(src, cfg, "PeripheralLightingEnabled", SW.Pad_Lighting_ControlDevice,
            SW.Pad_Lighting_ControlDevice_Tooltip));
        sw.appendChild(settingReset(src, cfg, "ResetPeripheralLightingEnabledCommand", SW.Pad_Lighting_ControlDevice));
        var line = foldCard(src, {
            key: "Pad.Lights.Control", header: SW.Pad_Lighting_ControlCard,
            hint: offered >= 1 ? SW.Pad_LightingControl_FoldHint : "", symbol: "Power24", size: 22.17, sw: sw
        });
        function lit(v) { line.setOn(v === true); }
        lit(cfg.PeripheralLightingEnabled);
        src.watch(cfg, "PeripheralLightingEnabled", lit);
        if (offered < 1) {
            line.setAttribute("data-can-open", "false");
            return line;
        }

        // The Lighting Hold row (12244-12258), for a device that offers a
        // hold (ShowLightingHold, 641-685). The last option shows only
        // where the device offers it. Elsewhere it is collapsed and
        // disabled, so a choice of it saved earlier still shows as the
        // pick, and the tooltip stops before the sentences that name it.
        // Typing a letter selects nothing (IsTextSearchEnabled). The picker
        // takes the row's room up to its cap, standing at its left as wide
        // as its words, 120 at the least. The label takes the section's
        // label column (DzLabel).
        var picker = comboBox(src, cfg, "PeripheralClaimLevel", HOLDS.map(function (o, i) {
            return { text: o.text, value: o.value, collapsed: i === 2 && offered < 2 };
        }), { minWidth: 120, label: SW.Pad_Lighting_ClaimLevel });
        picker.setAttribute("data-text-search", "off");
        picker.setAttribute("data-tip", offered >= 2 ? SW.Pad_Lighting_ClaimLevel_Tooltip
            : SW.Pad_Lighting_ClaimLevel_TooltipNoHostMode);
        picker.style.maxWidth = HOLD_MAX + "px";
        var slot = fillsSlot(picker, HOLD_MAX);
        capHold(src, picker, slot);
        line.body.appendChild(settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Lighting_ClaimLevel), slot,
            settingReset(src, cfg, "ResetPeripheralClaimLevelCommand", SW.Pad_Lighting_ClaimLevel)));
        return line;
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
        // least. Its tooltip is the markup's, which the shared ComboBox
        // shows on its box (data-tip).
        var picker = comboBox(src, cfg, "GuideLedMode", [
            { text: SW.Pad_Lighting_GuideLed_DeviceDefault, value: "DeviceDefault" },
            { text: SW.Pad_Lighting_GuideLed_Fixed, value: "Fixed" },
            { text: SW.Pad_Lighting_GuideLed_Battery, value: "Battery" }
        ], { minWidth: 120, label: SW.Pad_Lighting_Mode });
        picker.style.maxWidth = "340px";
        picker.setAttribute("data-tip", SW.Pad_Lighting_GuideLed_Mode_Tooltip);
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
    function lightingCard(src, cfg, pad, fact) {
        var card = cardBorder();
        card.classList.add("lighting-card");
        card.appendChild(lightingHead(src, cfg, fact));
        var mode = lightbarModeBody(src, cfg, pad, fact);
        if (mode) card.appendChild(mode);
        var tray = foldTray();
        card.appendChild(tray);
        var indicators = indicatorLedsLine(src, cfg, pad, fact);
        if (indicators) tray.appendChild(indicators);
        var control = lightingControlLine(src, cfg, pad, fact);
        if (control) tray.appendChild(control);
        var guide = guideLedLine(src, cfg, fact);
        if (guide) tray.appendChild(guide);
        return card;
    }

    // The LED Strips card (12321-12358), under the Lighting card, shown
    // while the box's SyncLedStripsCard shows its card (PadPage.xaml.cs
    // 5470-5484), as the device facts carry it (ledStripsCard): for a lit
    // device whose map lists strips only their user can size
    // (PeripheralLightMaps.WithStrips). The head (12331-12342): the strip
    // card's glyph (PartIconGlyph, E7E8 at 24, drawn by the shared
    // KindIcon's stand-in), the title with the card's paragraph as its
    // tooltip, the device chip, and Reset All, 12 after the chip at the
    // least, docked at the end (QuietResetButton, App.xaml 741), which
    // clears every strip's count (DeviceSlotConfig.cs 1997-1999). Then a
    // row per strip of the pad's LedStrips (LedStripsCardViewModel.cs
    // 23-40) as the box sends its Rows, drawn again when they change. The
    // box keeps a strip's row while its strips stay the same (32-34), so a
    // box being typed in keeps its focus.
    function ledStripsCard(src, pad, cfg) {
        var card = cardBorder();
        card.classList.add("led-strips-card");
        var head = el("div", "card-head", null, card);
        var mark = el("span", "part-icon-glyph", null, head);
        if (UI && UI.kindIcon) mark.appendChild(UI.kindIcon(String.fromCharCode(0xE7E8), null, 24));
        el("span", "hero-card-title", SW.Pad_Lighting_LedStrips, head).title = SW.Pad_Lighting_LedStrips_Description;
        var chip = chipSteel(SW.Pad_Scope_Device);
        chip.classList.add("card-head-chip");
        head.appendChild(chip);
        el("span", "led-strips-room", null, head);
        head.appendChild(resetAllButton(src, cfg, "ResetLedStripCountsCommand", SW.Pad_Lighting_LedStrips_ResetAll));
        var rows = el("div", "led-strips-rows", null, card);
        var strips = pad.LedStrips && typeof pad.LedStrips === "object" ? pad.LedStrips : null;
        var rowSrc = null;
        function draw() {
            if (rowSrc) rowSrc.close();
            rowSrc = new Source();
            rows.textContent = "";
            list(strips && strips.Rows).forEach(function (row) {
                if (row && typeof row === "object") rows.appendChild(stripRow(rowSrc, row));
            });
            if (UI && UI.upgrade) UI.upgrade(rows);
        }
        if (strips) src.watch(strips, "Rows", function () { src.frame(draw); });
        src.offs.push(function () { if (rowSrc) rowSrc.close(); });
        draw();
        return card;
    }

    // An answer from the box to one of the row's own writes, which moves
    // nothing: the writes it answered are dropped. Any other value drops
    // them all, and the box shows it.
    function ours(sent, now) {
        var at = sent.indexOf(now);
        if (at < 0) {
            sent.length = 0;
            return false;
        }
        sent.splice(0, at + 1);
        return true;
    }

    // A strip's row (12346-12353): a SettingRow that grows, 44 tall at the
    // least, with a value column of 80. Its label is the box's words for
    // the strip (LedStripRow.Label, Pad_Lighting_LedStrips_Header_Format)
    // in the 170 column (DzLabel). Then WPF-UI's NumberBox in its own
    // style, with its clear button and inline spin buttons, which gives
    // way in the row up to 200 and stands at its left as wide as it is,
    // 120 at the least (SettingRow.Fills, MinWidth, MaxWidth and
    // HorizontalAlignment Left), from 0 to the strip's Maximum by 1. Its
    // Value is bound both ways to the row's Leds and written whenever the
    // box takes a value (UpdateSourceTrigger PropertyChanged). No value,
    // which the clear button leaves, writes null, which Leds takes as none
    // (LedStripsCardViewModel.cs 79-91). Leds rounds to the nearest whole
    // count within 0 and the Maximum, and the box's value shows again a
    // moment later (settle). Last, the row's reset (ResetCountCommand),
    // named for the strip.
    function stripRow(src, row) {
        var label = typeof row.Label === "string" ? row.Label : "";
        var box = h("span", "led-strip-box");
        box.setAttribute("data-ui", "NumberBox");
        box.setAttribute("data-min", "0");
        box.setAttribute("data-max", String(typeof row.Maximum === "number" ? row.Maximum : 0));
        box.setAttribute("data-step", "1");
        box.setAttribute("data-clear", "");
        box.title = SW.Pad_Lighting_LedStrips_Tooltip;
        var input = keyboardRing(src, el("input", null, null, box), box);
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", label);
        input.value = typeof row.Leds === "number" ? String(row.Leds) : "";
        var sent = [];
        function shown(now) {
            if (box.boxNumber) box.boxNumber.set(typeof now === "number" ? now : null);
        }
        input.addEventListener("change", function () {
            var value = box.boxNumber ? box.boxNumber.value : null;
            sent.push(value);
            src.set(row, "Leds", value);
            src.settle(row, "Leds", shown, sent);
        });
        src.watch(row, "Leds", function (now) { if (!ours(sent, now)) shown(now); });
        return settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", label), fillsSlot(box, 200), settingReset(src, row, "ResetCountCommand", label));
    }

    // -- The Key Colors card (12379-12666) --

    function str(v) { return typeof v === "string" ? v : ""; }

    // The colors of the card's two boxes (12465-12514 and 12563-12637).
    var KEY_BACKGROUND = ["BackgroundRed", "BackgroundGreen", "BackgroundBlue"];
    var KEY_PAINT = ["PaintRed", "PaintGreen", "PaintBlue"];

    // A part shown while a member of the card is true
    // (BoolToVisibilityConverter).
    function shownWhile(src, obj, prop, part) {
        function shown(v) { show(part, v === true); }
        shown(obj[prop]);
        src.watch(obj, prop, shown);
    }

    // The layers (12417-12451), shown while the slot has shift layers
    // (HasLayers): a chip for each layer in a WrapPanel, 8 over what
    // follows. A chip is WPF-UI's RadioButton (ShiftLayerTabChip, 518-519,
    // adds nothing to it), 4 to its right and under it, padded 10 by 4, with
    // the layer's color in a dot 8 across 6 before its name, but on Base.
    // Its IsChecked is bound two ways to the layer's IsSelected, and a click
    // runs KeyColorLayer_Click (PadPage.xaml.cs 5489-5493), which sets the
    // card's SelectedLayerMask to the chip's layer. That setter sets every
    // layer's IsSelected from the mask (KeyColorsCardViewModel.cs 136-147),
    // over what the binding wrote, so the page writes the mask alone. A
    // check unchecks the group's other chips at once (GroupName,
    // RadioButton.cs 131-161 and 233-238), and each chip is a tab stop of
    // its own. The chips are drawn again whole when Layers changes, each
    // with its own Source.
    function layerChips(src, kc) {
        var wrap = h("div", "key-colors-layers");
        var inner = null;
        function synced() {
            Array.prototype.forEach.call(wrap.querySelectorAll("input"), function (radio) {
                radio.checked = !!radio.boxLayer && radio.boxLayer.IsSelected === true;
            });
        }
        function chip(item) {
            var label = h("label", "ui-radio key-colors-layer");
            var radio = el("input", null, null, label);
            radio.type = "radio";
            radio.boxLayer = item;
            el("span", "ui-radio-ring", null, label);
            var text = el("span", "ui-radio-text", null, label);
            // HexToBrushConverter fills the dot (12434-12435). The Base
            // layer's is collapsed (12439-12441).
            if (item.IsBase !== true) el("span", "key-colors-layer-dot", null, text).style.background = K.hexToCss(item.Color);
            el("span", null, str(item.LayerName), text);
            radio.checked = item.IsSelected === true;
            inner.watch(item, "IsSelected", function (v) { radio.checked = v === true; });
            radio.addEventListener("change", function () {
                if (!radio.checked) return;
                Array.prototype.forEach.call(wrap.querySelectorAll("input"), function (other) {
                    if (other !== radio) other.checked = false;
                });
                src.set(kc, "SelectedLayerMask", item.LayerMask);
                src.settle(kc, "SelectedLayerMask", synced);
            });
            return label;
        }
        function draw() {
            if (inner) inner.close();
            inner = new Source();
            wrap.textContent = "";
            list(kc.Layers).forEach(function (item) {
                if (item && typeof item === "object") wrap.appendChild(chip(item));
            });
        }
        draw();
        src.watch(kc, "Layers", function () { src.frame(draw); });
        src.offs.push(function () { if (inner) inner.close(); });
        shownWhile(src, kc, "HasLayers", wrap);
        return wrap;
    }

    // Other Lights (12455-12464): its words in DzLabel and a ComboBox 340
    // wide over the layer's BackgroundChoices, each shown by its Label, its
    // pick written to the card's BackgroundRule (SelectedValuePath Rule,
    // TwoWay), with its tooltip, 8 over what follows. The card keeps one
    // list while its rules and labels hold (KeyColorsCardViewModel.cs
    // 161-194), and the page draws the box again, with its own Source, only
    // when they change.
    function othersRow(src, kc) {
        var row = h("div", "key-colors-others");
        el("span", "dz-label", SW.Pad_Lighting_KeyColors_Others, row);
        var slot = el("span", "key-colors-others-slot", null, row);
        var inner = null, drawn = null;
        function choices() {
            return list(kc.BackgroundChoices).filter(function (c) { return !!c && typeof c === "object"; }).map(function (c) {
                return { text: str(c.Label), value: str(c.Rule) };
            });
        }
        function draw() {
            var items = choices(), key = JSON.stringify(items);
            if (key === drawn) return;
            drawn = key;
            if (inner) inner.close();
            inner = new Source();
            slot.textContent = "";
            var picker = comboBox(inner, kc, "BackgroundRule", items, { width: 340, label: SW.Pad_Lighting_KeyColors_Others });
            picker.setAttribute("data-tip", SW.Pad_Lighting_KeyColors_Others_Tooltip);
            slot.appendChild(picker);
            // The first drawing is upgraded with the section.
            if (UI && UI.upgrade && slot.isConnected) UI.upgrade(slot);
        }
        draw();
        src.watch(kc, "BackgroundChoices", function () { src.frame(draw); });
        src.offs.push(function () { if (inner) inner.close(); });
        return row;
    }

    // One of the card's color boxes (12465-12514 and 12563-12637): the
    // control fill inside the control stroke, corners 8, 12 inside, at the
    // left as wide as what it holds. Its ColorPickerControl stands 12 over
    // what follows, then the swatches where it has them, then the hex line
    // as the single color's (lightbar-hex-line) 10 over the RGB lines, each
    // a horizontal StackPanel 4 over the next. The hex box is a TextBox
    // bound two ways to hex with UpdateSourceTrigger LostFocus, and Enter
    // writes it too (KeyColorsHexBox_KeyDown, PadPage.xaml.cs 5507-5511).
    function keyColorBox(src, kc, props, hex, swatches) {
        var box = h("div", "lighting-color-box key-colors-box");
        box.appendChild(colorPicker(src, kc, props));
        if (swatches) box.appendChild(swatches);
        var line = el("div", "lightbar-hex-line", null, box);
        line.appendChild(swatchOf(src, kc, props, "lightbar-hex-swatch"));
        el("span", "lightbar-hex-label", SW.Pad_Lighting_Hex, line);
        var input = textEdit(src, kc, hex, { cls: "lightbar-hex", number: true, label: SW.Pad_Lighting_Hex, tip: SW.Pad_Lighting_HexTooltip });
        input.addEventListener("keydown", function (e) { if (e.key === "Enter") input.commit(); });
        line.appendChild(input);
        CHANNELS.forEach(function (c, i) {
            var row = el("div", "lighting-rgb-line", null, box);
            rgbParts(src, kc, props[i], c[0], c[1]).forEach(function (part) { row.appendChild(part); });
        });
        return box;
    }

    // A Key Colors button (KeyColorButton, 12398-12401): WPF-UI's Button
    // padded 10 by 4, 6 to its right and under it.
    function keyButton(words) {
        var b = h("button", "ui-button key-colors-button", words);
        b.type = "button";
        return b;
    }

    // Selecting (12526-12560), a WrapPanel 6 over the color the selection
    // takes, each button running its command of the card's: All Keys,
    // Number Row, F Keys, Number Pad, Arrow Keys and WASD while the device
    // has keys, Edge while it has edge lights, Logo while it has a logo, and
    // All Lights and Clear Selection always. Select by Pressing Keys, a
    // ToggleButton spaced as the buttons, stands last while the device has
    // keys.
    var KEY_SELECTING = [
        ["Pad_Lighting_KeyColors_SelectAllKeys", "SelectAllKeysCommand", "HasKeys"],
        ["Pad_Lighting_KeyColors_SelectNumberRow", "SelectNumberRowCommand", "HasKeys"],
        ["Pad_Lighting_KeyColors_SelectFunctionKeys", "SelectFunctionKeysCommand", "HasKeys"],
        ["Pad_Lighting_KeyColors_SelectNumberPad", "SelectNumberPadCommand", "HasKeys"],
        ["Pad_Lighting_KeyColors_SelectArrows", "SelectArrowsCommand", "HasKeys"],
        ["Pad_Lighting_KeyColors_SelectWasd", "SelectWasdCommand", "HasKeys"],
        ["Pad_Lighting_KeyColors_Edge", "SelectEdgeCommand", "HasEdge"],
        ["Pad_Lighting_KeyColors_Logo", "SelectLogoCommand", "HasLogo"],
        ["Pad_Lighting_KeyColors_SelectAllLights", "SelectAllLightsCommand", null],
        ["Pad_Lighting_KeyColors_ClearSelection", "ClearSelectionCommand", null]
    ];

    function selectingButtons(src, kc, KL) {
        var wrap = h("div", "key-colors-buttons key-colors-selecting");
        KEY_SELECTING.forEach(function (s) {
            var b = commandButton(src, keyButton(SW[s[0]]), kc, s[1]);
            wrap.appendChild(b);
            if (s[2]) shownWhile(src, kc, s[2], b);
        });
        if (KL) {
            var toggle = KL.pickToggle(src, kc, SW.Pad_Lighting_KeyColors_PickByPressing,
                SW.Pad_Lighting_KeyColors_PickByPressing_Tooltip, "key-colors-toggle");
            wrap.appendChild(toggle);
            shownWhile(src, kc, "HasKeys", toggle);
        }
        return wrap;
    }

    // Coloring (12640-12664): a WrapPanel of three of the card's buttons,
    // each a glyph 6 before its words, with its tooltip. Apply Color, E790,
    // and Remove Color, E738, are enabled while lights are selected
    // (HasSelection), and Remove All Colors, E74D, always. The glyphs are
    // Segoe MDL2 Assets at 12 (12645, 12653 and 12660), which cannot ship.
    // Each stand-in is drawn at the size where its ink fits its glyph's by
    // the lesser ratio: Color24 at 14.46 and Delete24 at 11.75, and
    // Subtract24 at 16 as for E738 at 12 elsewhere on the page
    // (pad-sticks.js, the steering lock's palette).
    function coloringButtons(src, kc) {
        var wrap = h("div", "key-colors-buttons key-colors-coloring");
        var apply = glyphButton(SW.Pad_Lighting_KeyColors_ApplyColor, "Color24", "key-colors-button key-colors-apply", "14.46");
        apply.title = SW.Pad_Lighting_KeyColors_ApplyColor_Tooltip;
        var remove = glyphButton(SW.Pad_Lighting_KeyColors_RemoveColor, "Subtract24", "key-colors-button key-colors-remove");
        remove.title = SW.Pad_Lighting_KeyColors_RemoveColor_Tooltip;
        var clear = glyphButton(SW.Pad_Lighting_KeyColors_ClearLayer, "Delete24", "key-colors-button key-colors-clear", "11.75");
        clear.title = SW.Pad_Lighting_KeyColors_ClearLayer_Tooltip;
        wrap.appendChild(commandButton(src, apply, kc, "ApplyColorCommand"));
        wrap.appendChild(commandButton(src, remove, kc, "ClearSelectedColorsCommand"));
        wrap.appendChild(commandButton(src, clear, kc, "ClearLayerCommand"));
        function selected(v) {
            apply.setEnabled(v === true);
            remove.setEnabled(v === true);
        }
        selected(kc.HasSelection);
        src.watch(kc, "HasSelection", selected);
        return wrap;
    }

    // The Key Colors card (#557), Zone Colors for a device whose lights are
    // zones, shown while SyncKeyColorsCard finds the device's lights one by
    // one (PadPage.xaml.cs 5448-5462), the keyColorsCard fact the box sends
    // (model/SelectedDeviceCaps.cs). It reads the entry's KeyColors, the
    // KeyColorsCardViewModel the box attaches to the device's config, and
    // draws the picture the entry's KeyColorsLights holds (model/KeyLights.cs
    // on the box). Its parts stand in a StackPanel: the head and the
    // description, the layers, Other Lights and the color it shows, the
    // picture and the two lines under it, the selecting buttons, the color
    // the selection takes, and the coloring buttons.
    function keyColorsCard(src, pad, cfg) {
        var card = cardBorder();
        card.classList.add("key-colors-card");
        var kc = pad.KeyColors && typeof pad.KeyColors === "object" ? pad.KeyColors : null;
        // The head (12404-12413): E765 in PartIconGlyph, the card's title in
        // HeroCardTitle, the device's chip 10 after it and Reset All 12 after
        // the chip, all docked at the left (LastChildFill False), and the
        // description under it (12414).
        var head = el("div", "card-head", null, card);
        var mark = el("span", "part-icon-glyph", null, head);
        if (UI && UI.kindIcon) mark.appendChild(UI.kindIcon(String.fromCharCode(0xE765), null, 24));
        var title = el("span", "hero-card-title", null, head);
        var chip = chipSteel(SW.Pad_Scope_Device);
        chip.classList.add("card-head-chip");
        head.appendChild(chip);
        var reset = resetAllButton(src, cfg, "ResetKeyLightingCommand", SW.Pad_Lighting_KeyColors_ResetAll_Tooltip);
        reset.classList.add("key-colors-reset");
        head.appendChild(reset);
        var description = el("div", "card-description", null, card);
        if (!kc) return card;
        var KL = global.BoxKeyLights;
        var picture = null;
        function words() {
            title.textContent = str(kc.Title);
            description.textContent = str(kc.Description);
            if (picture) picture.setAttribute("aria-label", str(kc.Title));
        }
        card.appendChild(layerChips(src, kc));
        card.appendChild(othersRow(src, kc));
        // The color Other Lights shows, while it is Color (12465-12468), 12
        // over the picture.
        var background = keyColorBox(src, kc, KEY_BACKGROUND, "BackgroundHex", null);
        background.classList.add("key-colors-background");
        shownWhile(src, kc, "BackgroundIsColor", background);
        card.appendChild(background);
        // The picture (12517-12518), named by the card's title, then the
        // hint while Select by Pressing Keys is on (12519-12521), and the
        // selection's summary in the secondary color, 8 over the buttons
        // (12522-12523).
        var holder = pad.KeyColorsLights && typeof pad.KeyColorsLights === "object" ? pad.KeyColorsLights : null;
        if (KL && holder) card.appendChild(picture = KL.picture(src, holder, kc, str(kc.Title)));
        if (KL) card.appendChild(KL.pickHint(src, kc, SW.Pad_Lighting_KeyColors_PickHint, "key-colors-hint"));
        var summary = el("div", "key-colors-summary", null, card);
        function summed() { summary.textContent = str(kc.SelectionSummary); }
        summed();
        src.watch(kc, "SelectionSummary", summed);
        words();
        src.watch(kc, ["Title", "Description"], words);
        card.appendChild(selectingButtons(src, kc, KL));
        // The color the selection takes (12563-12637), 8 over the coloring
        // buttons, with the Lightbar card's swatches (KeyColorSwatch,
        // 12382-12397, and 12571-12596). A swatch's color goes to the card's
        // PaintHex (KeyColorSwatch_Click, PadPage.xaml.cs 5498-5502).
        var paint = keyColorBox(src, kc, KEY_PAINT, "PaintHex", swatchRow(function (tag) { src.set(kc, "PaintHex", tag); }));
        paint.classList.add("key-colors-paint");
        card.appendChild(paint);
        card.appendChild(coloringButtons(src, kc));
        return card;
    }

    // PeripheralLightingPanel (10696-10704), for a lit mouse, keyboard or
    // vendor row (PadPage.xaml.cs 1302-1303): the route line, in ember,
    // wrapping, 12 over what follows, shown while it has words (1328-1329).
    // Its words are the box's, PeripheralRouteText.Lighting's (1316-1330),
    // as the device facts carry them (peripheralLightingRoute). Null for
    // any other device. setRoute writes the line's words.
    function routePanel(fact) {
        if (!fact("hasPeripheralLighting")) return null;
        var panel = h("div", "peripheral-lighting-panel");
        var line = el("div", "peripheral-route", null, panel);
        panel.setRoute = function (words) {
            line.textContent = words;
            show(line, words !== "");
        };
        return panel;
    }

    // The route line's words in the entry's device facts, or none.
    function routeOf(pad) {
        var caps = pad.SelectedDeviceCaps;
        return caps && typeof caps === "object" && typeof caps.peripheralLightingRoute === "string"
            ? caps.peripheralLightingRoute : "";
    }

    // The group, shown for a device with a lightbar, a Guide button LED or
    // a lit mouse, keyboard or vendor row (PadPage.xaml.cs 1289-1291), once
    // the box has sent the picked device's config, which every card in it
    // reads. PadForge's is never null (PadViewModel.cs 894). boxRoute is
    // its route panel, or null.
    function lightingGroup(src, pad, fact) {
        var group = bareGroup(SW.Pad_Lighting_Header, "TabLighting");
        group.boxRoute = null;
        var cfg = pad.DeviceConfig && typeof pad.DeviceConfig === "object" ? pad.DeviceConfig : null;
        var lit = fact("hasLightbar") || fact("hasGuideLed") || fact("hasPeripheralLighting");
        show(group, lit && !!cfg);
        if (!lit || !cfg) return group;
        var stack = el("div", "stack-panel", null, group);
        stack.appendChild(gameModLine(src, pad));
        var route = routePanel(fact);
        if (route) {
            route.setRoute(routeOf(pad));
            stack.appendChild(route);
            group.boxRoute = route;
        }
        stack.appendChild(lightingCard(src, cfg, pad, fact));
        if (fact("ledStripsCard")) stack.appendChild(ledStripsCard(src, pad, cfg));
        if (fact("keyColorsCard")) stack.appendChild(keyColorsCard(src, pad, cfg));
        return group;
    }

    // The section (PadPage.xaml 10642-10680): its groups as tiles of at
    // least 600, 16 apart, as few columns as still need no more rows, a
    // group alone taking the row: Lighting, then Audio (pages/pad-audio.js).
    // Returns the lighting route panel, or null.
    function build(src, root, pad) {
        var fact = deviceFacts(pad);
        var tiles = tileGrid(src, el("div", "lights-tiles", null, root), { min: 600, gap: 16, rowGap: 0, balance: true });
        var lighting = lightingGroup(src, pad, fact);
        tiles.appendChild(lighting);
        if (global.BoxPadAudio) tiles.appendChild(global.BoxPadAudio.group(src, pad, fact));
        tiles.relayout();
        return lighting.boxRoute;
    }

    // The section shown: its root, the entry it shows, the Source of what
    // it drew and the config and facts it drew from. A device picked in
    // Driven by brings another config (PadViewModel.cs 888-907) and other
    // facts, and the section draws again whole. New words for the lighting
    // route line alone, which the Control This Device's Lighting switch and
    // the Lighting Hold bring (PadPage.xaml.cs 4891-4897), rewrite that
    // line, as PadForge's page writes its text (1328-1329), and the switch
    // keeps the focus.
    var shown = null;

    // The facts the section draws from: each member of the entry's device
    // facts but the route line's words.
    function shapeOf(caps) {
        if (!caps || typeof caps !== "object") return "";
        return JSON.stringify(Object.keys(caps).filter(function (k) {
            return k.charAt(0) !== "$" && k !== "peripheralLightingRoute";
        }).sort().map(function (k) { return [k, caps[k]]; }));
    }

    // Follows the members of the entry's device facts, which the box may
    // send anew or change in place.
    function watchCaps() {
        if (shown.capsSrc) shown.capsSrc.close();
        var caps = shown.caps = shown.pad.SelectedDeviceCaps;
        shown.capsSrc = new Source();
        if (caps && typeof caps === "object") shown.capsSrc.watch(caps, "*", function () { shown.watch.frame(changed); });
    }

    function redraw() {
        if (!shown) return;
        if (shown.src) shown.src.close();
        var src = shown.src = new Source();
        shown.root.textContent = "";
        shown.config = shown.pad.DeviceConfig;
        shown.shape = shapeOf(shown.pad.SelectedDeviceCaps);
        shown.route = build(src, shown.root, shown.pad);
        watchCaps();
        if (UI && UI.upgrade) UI.upgrade(shown.root);
    }

    function changed() {
        if (!shown) return;
        if (shown.pad.DeviceConfig !== shown.config || shapeOf(shown.pad.SelectedDeviceCaps) !== shown.shape) {
            redraw();
            return;
        }
        if (shown.pad.SelectedDeviceCaps !== shown.caps) watchCaps();
        if (shown.route) shown.route.setRoute(routeOf(shown.pad));
    }

    function unmount() {
        if (!shown) return;
        if (shown.src) shown.src.close();
        if (shown.capsSrc) shown.capsSrc.close();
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
        shown = { root: root, pad: pad, src: null, capsSrc: null, caps: null, config: null, shape: "", route: null,
            watch: new Source() };
        shown.watch.watch(pad, ["DeviceConfig", "SelectedDeviceCaps"], function () { shown.watch.frame(changed); });
        redraw();
        // The box reads the Audio group's lists again as the section comes
        // on the page with that group (RefreshAudioGroup, PadViewModel.cs
        // 8631-8651), as PadForge's page asks when the section opens on
        // another of its groups (PadPage.xaml.cs 4460-4472) and the slot's
        // tab asks when it is the group's (PadViewModel.cs 8626). A page
        // that loads with the section open has had neither, so the page
        // asks whatever the tab. The pad lists the call among its
        // $commands while the box offers it (model/PageRoot.cs).
        if (deviceFacts(pad)("hasAudio") && shown.watch.has(pad, "RefreshAudioGroup"))
            shown.watch.invoke(pad, "RefreshAudioGroup");
    }

    global.padforge = global.padforge || {};
    if (global.padforge.pad && global.padforge.pad.section) global.padforge.pad.section(4, { mount: mount, unmount: unmount });
})(window);
