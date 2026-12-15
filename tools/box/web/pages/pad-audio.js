// The Audio group of the controller page's section 4, Lights & Sound:
// PadForge's TabAudio (Views/PadPage.xaml 12673-13445, bb59658c8), shown
// for a device with a speaker or haptic tones (PadPage.xaml.cs 1354-1355).
// pages/pad-lights.js draws it as the section's tile after Lighting.
//
// Ported so far: the Sound Output card (12679-13056) but for the rows of
// a pad that plays haptic tones: the mirror's Engage rows (12768-12866),
// the tone filter (12868-12917), and the persona haptics and the Steam
// Controller 2026's low-pass (12918-12968). Those rows and the card's fold
// list (Crossfeed, Equalizer, Limiter, Sound Macros and Sound Packages,
// 13057-13443) follow.
//
// The group reads PadForge's own objects as the box sends them: the slot's
// PadViewModel, whose SelectedDeviceHas members say which rows show
// (PadViewModel.cs 6592-6745), and its DeviceConfig, the DeviceSlotConfig
// of the device picked in Driven by. PadForge raises those members when
// the picked device changes or is rewritten in place (1877-1929 and
// 1961-1987), and each row follows its own. The box has no Windows audio endpoints, so the mirror
// copies nothing and Test plays nothing on it. The settings still write
// as PadForge writes them.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // The section kit (pages/pad-kit.js), which the pad sections share.
    var K = global.BoxPadKit;
    var el = K.el, Source = K.Source, show = K.show, rowLabel = K.rowLabel, unit = K.unit,
        chipSteel = K.chipSteel, resetButton = K.resetButton, resetAllButton = K.resetAllButton,
        valueEdit = K.valueEdit, uiSlider = K.uiSlider, comboBox = K.comboBox, fillsSlot = K.fillsSlot,
        cardBorder = K.cardBorder, bareGroup = K.bareGroup, settingRow = K.settingRow,
        switchCheck = K.switchCheck, commandButton = K.commandButton, moreRow = K.moreRow, list = K.list,
        format = K.format, sentAll = K.sentAll;

    var RSQUO = String.fromCharCode(0x2019);

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var SW = {
        Pad_Audio_Header: "Audio", // 4327
        Pad_Audio_Subtitle: "Macro sounds and mirrored system audio play through the built-in speaker of the " +
            "device picked under Driven by, over USB or Bluetooth. Every setting here follows that device.", // 4328
        Pad_Audio_Output_Desc: "Sounds route to the selected controller automatically. Over USB the pad" + RSQUO +
            "s own audio endpoint is matched by hardware container. Over Bluetooth the audio is streamed in " +
            "Sony HID frames.", // 4330
        Pad_Scope_Device: "This device", // 1981
        Pad_ResetSection_Format: "Reset {0}", // 2087
        Pad_Audio_NoSpeakerRoute: "PadForge has no path to a speaker on the selected device over this " +
            "connection. Macro sounds for this pad play on the system default output.", // 4387
        Pad_Audio_MasterVolume: "Master Volume", // 4335
        Pad_Audio_Reset_MasterVolume: "Reset Master Volume", // 4336
        Pad_Audio_Mirror: "Mirror System Audio to the Controller Speaker", // 4359
        Pad_Audio_Mirror_Tooltip: "Copies whatever the system default output plays to this controller" + RSQUO +
            "s built-in speaker, in parallel. Works over USB and Bluetooth.", // 4386
        Pad_ResetAudioMirror: "Reset Audio Mirror", // 4882
        Common_More: "More", // 79
        Pad_More_SoundOutput: "Mirror Source, Headphone Volume, buffer, Output Path", // 4329
        Pad_Audio_MirrorSource_Label: "Mirror Source", // 4331
        Pad_Audio_MirrorSource_Tooltip: "Which playback device to mirror to the controller speaker. Games that " +
            "send specific sounds to a separate playback device can target this one.", // 4332
        Pad_ResetMirrorSource: "Reset Mirror Source", // 4362
        Pad_Audio_HeadphoneVolume: "Headphone Volume", // 5422
        Pad_Audio_HeadphoneVolume_Tooltip: "Hardware volume of the controller" + RSQUO + "s headset jack. " +
            "Written to the pad, so it holds with no app in the loop.", // 5423
        Pad_ResetHeadphoneVolume: "Reset Headphone Volume", // 5424
        Pad_Audio_BufferLength: "Audio Buffer Length", // 2367
        Pad_Audio_BufferLength_Tooltip: "Advanced. Sets the Bluetooth audio buffer this controller uses for " +
            "speaker sound, haptics, and microphone capture together, not the speaker alone. Lower values cut " +
            "the delay on all three and leave less room for Bluetooth timing to wobble, so dropouts become more " +
            "likely. 48 is the default, which is what the reference implementation ships. Measured on one " +
            "setup: about 223 ms of speaker delay at 255, 110 ms at 64, and 70 ms at 32, with frequent " +
            "dropouts appearing at 16. Somewhere around 32 to 64 is a practical starting point, but the right " +
            "value depends on your adapter and surroundings. Takes effect a few seconds after you change it.", // 2368
        Pad_Audio_Reset_BufferLength: "Reset Audio Buffer Length", // 2369
        Pad_Audio_OutputPath: "Output Path", // 5487
        Pad_Audio_OutputPath_Tooltip: "Where the controller plays its audio. Default keeps the firmware" + RSQUO +
            "s own routing and plays PadForge sounds on the speaker. Headphones + Speaker plays mono on the " +
            "headset side, a firmware limit. Over Bluetooth this mode plays through the headphones only. " +
            "Follow Headphone Jack switches to headphones when something is plugged into the controller and " +
            "back to the speaker when unplugged. With no jack reading available it behaves like Default.", // 5488
        Pad_Audio_OutputPath_Auto: "Default", // 5489
        Pad_Audio_OutputPath_Stereo: "Headphones (Stereo)", // 5490
        Pad_Audio_OutputPath_Mono: "Headphones (Mono)", // 5491
        Pad_Audio_OutputPath_Both: "Headphones + Speaker", // 5492
        Pad_Audio_OutputPath_SpeakerOnly: "Speaker Only", // 5493
        Pad_Audio_OutputPath_FollowJack: "Follow Headphone Jack", // 5495
        Pad_ResetOutputPath: "Reset Output Path", // 5494
        Pad_Audio_Test: "Test", // 4337
        Pad_Audio_Test_Tooltip: "Play a short beep on the selected output device", // 4338
        Pad_Audio_StopAll: "Stop All Sounds", // 4339
        Pad_Audio_StopAll_Tooltip: "Stop every macro sound on this pad" // 4340
    };

    // A part shown while a member of the PadViewModel is true
    // (BoolToVisibilityConverter, Converter/BoolToVisibilityConverter.cs
    // 15-26). A member the box has not sent hides it.
    function gated(src, pad, prop, part) {
        function sync() { show(part, pad[prop] === true); }
        sync();
        src.watch(pad, prop, sync);
        return part;
    }

    // The title (12683-12697): the group's name, its tooltip the group's
    // paragraph and, for a device with the sound chain (#347), how its sound
    // travels, the two a line apart, as the Lighting card's are
    // (pages/pad-lights.js, lightingTitle).
    function titleOf(src, pad) {
        var title = h("span", "hero-card-title", SW.Pad_Audio_Header);
        function tip() {
            var parts = [SW.Pad_Audio_Subtitle];
            if (pad.SelectedDeviceHasDspChain === true) parts.push(SW.Pad_Audio_Output_Desc);
            title.title = parts.join("\n\n");
        }
        tip();
        src.watch(pad, "SelectedDeviceHasDspChain", tip);
        return title;
    }

    // The head (12681-12710): the speaker glyph (PartIconGlyph,
    // ControllerIcons.xaml 747-755, E767 at 24, drawn by the shared
    // KindIcon's stand-in), the title, the device chip, and Reset All at the
    // end, which resets the whole card (ResetSoundOutputAllCommand,
    // PadViewModel.cs 7310-7358). Its tooltip is "Reset {0}" with the
    // group's name (FormatTextConverter, Converter/FoldSummaryConverters.cs
    // 141-158).
    function head(src, pad) {
        var row = h("div", "card-head");
        var mark = el("span", "part-icon-glyph", null, row);
        if (UI && UI.kindIcon) mark.appendChild(UI.kindIcon(String.fromCharCode(0xE767), null, 24));
        row.appendChild(titleOf(src, pad));
        var chip = chipSteel(SW.Pad_Scope_Device);
        chip.classList.add("card-head-chip");
        row.appendChild(chip);
        var reset = resetAllButton(src, pad, "ResetSoundOutputAllCommand", format(SW.Pad_ResetSection_Format, [SW.Pad_Audio_Header]));
        reset.classList.add("card-head-end");
        row.appendChild(reset);
        return row;
    }

    // A row of a whole number on a slider (12716-12723, 12977-13014): its
    // label, the slider growing in the row, the value typed in place, its
    // unit where it has one, and its reset. The slider is DzSlider
    // (10664-10671), which snaps to a tenth unless the markup sets its
    // ticks, and the member is an int, which takes the slider's value as
    // WPF's binding converts it. o: { obj, prop, label, labelTip, sliderTip,
    // min, max, tick, unit, resetObj, command, tip }.
    function wholeRow(src, o) {
        var row = settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", o.label, o.labelTip),
            uiSlider(src, o.obj, o.prop, {
                min: o.min, max: o.max, tick: o.tick, snap: true, int: true, cls: "dz-slider", label: o.label,
                tip: o.sliderTip
            }),
            valueEdit(src, o.obj, o.prop, { int: true, label: o.label }));
        if (o.unit) row.add(unit(o.unit));
        row.add(resetButton(src, o.resetObj, o.command, o.tip));
        return row;
    }

    // Mirror Source's picker (12752-12763): the box's MirrorSourceOptions
    // by Name, writing the picked one's Id to SelectedMirrorSourceId
    // (DisplayMemberPath and SelectedValuePath), enabled while the mirror is
    // on. An Id the list does not hold shows no item. Each time its list
    // opens, the page asks the box to run MirrorSource_DropDownOpened
    // (PadPage.xaml.cs 2681-2684), which makes the list again in place and
    // keeps the picked Id (RefreshMirrorSources, PadViewModel.cs
    // 7130-7191). The pad lists the call among its $commands while the box
    // offers it (model/PageRoot.cs). The list is System
    // Default and the system's playback devices, and a saved Id the system
    // no longer has reads (Unavailable Device). The box has no Windows
    // playback devices (7145-7155), so its list is System Default alone. An
    // item keeps its place when the list is made again and takes a new Name
    // in place (7160-7183), and the page writes its words again.
    function mirrorSourcePicker(src, pad, cfg) {
        var select = h("select");
        select.setAttribute("data-ui", "ComboBox");
        select.style.minWidth = "120px";
        select.style.maxWidth = "380px";
        select.setAttribute("aria-label", SW.Pad_Audio_MirrorSource_Label);
        select.setAttribute("data-tip", SW.Pad_Audio_MirrorSource_Tooltip);
        var ids = [], inner = null;
        function refresh() { if (UI && UI.refresh) UI.refresh(select); }
        function pick() {
            var at = ids.indexOf(pad.SelectedMirrorSourceId);
            if (select.selectedIndex !== at) select.selectedIndex = at;
            refresh();
        }
        function words(item) { return item.Name == null ? "" : String(item.Name); }
        function fill() {
            if (inner) inner.close();
            inner = new Source();
            select.textContent = "";
            ids = [];
            list(pad.MirrorSourceOptions).forEach(function (item) {
                if (!item || typeof item !== "object") return;
                var opt = el("option", null, words(item), select);
                opt.value = String(ids.length);
                ids.push(item.Id);
                inner.watch(item, "Name", function () {
                    opt.textContent = words(item);
                    refresh();
                });
            });
            pick();
        }
        select.addEventListener("change", function () {
            var i = select.selectedIndex;
            if (i < 0 || i >= ids.length) return;
            src.set(pad, "SelectedMirrorSourceId", ids[i]);
            src.settle(pad, "SelectedMirrorSourceId", pick);
        });
        select.addEventListener("dropdownopened", function () {
            if (src.has(pad, "RefreshMirrorSources")) src.invoke(pad, "RefreshMirrorSources");
        });
        function enabled() {
            select.disabled = cfg.AudioPassthroughEnabled !== true;
            refresh();
        }
        src.watch(pad, "SelectedMirrorSourceId", pick);
        src.watch(pad, "MirrorSourceOptions", fill);
        src.watch(cfg, "AudioPassthroughEnabled", enabled);
        src.offs.push(function () { if (inner) inner.close(); });
        fill();
        enabled();
        return select;
    }

    // Output Path's items (13036-13042) by EnumIndexConverter: the
    // AudioOutputPath each one's place names (DeviceSlotConfig.cs 2109-2125
    // at 04fa34486), which the box sends and takes by name. Headphones +
    // Speaker collapses for a device without that path and keeps its place
    // (13039-13040).
    var OUTPUT_PATHS = [
        { text: SW.Pad_Audio_OutputPath_Auto, value: "Automatic" },
        { text: SW.Pad_Audio_OutputPath_Stereo, value: "StereoHeadset" },
        { text: SW.Pad_Audio_OutputPath_Mono, value: "MonoHeadset" },
        { text: SW.Pad_Audio_OutputPath_Both, value: "HeadsetAndSpeaker" },
        { text: SW.Pad_Audio_OutputPath_SpeakerOnly, value: "SpeakerOnly" },
        { text: SW.Pad_Audio_OutputPath_FollowJack, value: "FollowHeadphoneJack" }
    ];

    // The Output Path row (13029-13045): the picker takes the row's room up
    // to 340 and stands at its left, 120 at the least, and its tooltip
    // states the DualSense's firmware limits, so it shows for that family
    // alone (ToolTipService.IsEnabled, 13035). The collapsed item is the
    // shared ComboBox's hidden option (controls/controls.js).
    function outputPathRow(src, pad, cfg) {
        var picker = comboBox(src, cfg, "AudioOutputPath", OUTPUT_PATHS, { minWidth: 120, label: SW.Pad_Audio_OutputPath });
        picker.style.maxWidth = "340px";
        function both() {
            var o = picker.options[3], on = pad.SelectedDeviceHasHeadsetAndSpeakerPath === true;
            if (o) o.hidden = o.disabled = !on;
            if (UI && UI.refresh) UI.refresh(picker);
        }
        function tip() {
            picker.setAttribute("data-tip", pad.SelectedDeviceIsDualSenseFamily === true ? SW.Pad_Audio_OutputPath_Tooltip : "");
            if (UI && UI.refresh) UI.refresh(picker);
        }
        both();
        tip();
        src.watch(pad, "SelectedDeviceHasHeadsetAndSpeakerPath", both);
        src.watch(pad, "SelectedDeviceIsDualSenseFamily", tip);
        return settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Audio_OutputPath),
            fillsSlot(picker, 340),
            resetButton(src, cfg, "ResetAudioOutputPathCommand", SW.Pad_ResetOutputPath));
    }

    // A plain Button (App.xaml 320-329) with words that run a command,
    // padded 10 by 4 as the markup sets it (13048-13053).
    function plainButton(src, cls, words, tip, obj, command) {
        var b = h("button", "ui-button audio-test-button" + (cls ? " " + cls : ""), words);
        b.type = "button";
        b.title = tip;
        return commandButton(src, b, obj, command);
    }

    // The More row (12739-12743, 13056), not the card's foot since the fold
    // list follows it: Mirror Source, Headphone Volume, the buffer, Output
    // Path, and Test with Stop All Sounds. Each row shows for the device
    // that has its part.
    function soundOutputMore(src, pad, cfg) {
        var more = moreRow("Pad.Sound.Output.More", SW.Common_More, SW.Pad_More_SoundOutput, false);
        var body = more.body;
        // Mirror Source (12745-12766), for a device with a speaker.
        var picker = mirrorSourcePicker(src, pad, cfg);
        body.appendChild(gated(src, pad, "SelectedDeviceHasSpeaker",
            settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
                rowLabel("dz-label dz-sub-label", SW.Pad_Audio_MirrorSource_Label),
                fillsSlot(picker, 380),
                resetButton(src, pad, "ResetMirrorSourceCommand", SW.Pad_ResetMirrorSource))));
        // Headphone Volume (12970-12988), a whole percent the pad keeps
        // (DeviceSlotConfig.cs 667-677 at 04fa34486), for a DualSense, a
        // DualSense Edge, or a DualShock 4 over Bluetooth.
        body.appendChild(gated(src, pad, "SelectedDeviceHasHeadphoneJack", wholeRow(src, {
            obj: cfg, prop: "HeadphoneVolume", label: SW.Pad_Audio_HeadphoneVolume,
            labelTip: SW.Pad_Audio_HeadphoneVolume_Tooltip, min: 0, max: 100, tick: 1, unit: "%",
            resetObj: cfg, command: "ResetHeadphoneVolumeCommand", tip: SW.Pad_ResetHeadphoneVolume
        })));
        // Audio Buffer Length (12990-13014), 16 to 255 (695-705), for a
        // DualSense over Bluetooth, the one transport that reads it.
        body.appendChild(gated(src, pad, "SelectedDeviceHasDs5AudioBuffer", wholeRow(src, {
            obj: cfg, prop: "Ds5AudioBufferLength", label: SW.Pad_Audio_BufferLength,
            labelTip: SW.Pad_Audio_BufferLength_Tooltip, sliderTip: SW.Pad_Audio_BufferLength_Tooltip,
            min: 16, max: 255, tick: 1, resetObj: cfg, command: "ResetDs5AudioBufferLengthCommand",
            tip: SW.Pad_Audio_Reset_BufferLength
        })));
        // Output Path (13016-13045).
        body.appendChild(gated(src, pad, "SelectedDeviceHasOutputPath", outputPathRow(src, pad, cfg)));
        // Test and Stop All Sounds side by side, 6 apart (13047-13054).
        // Test plays on the selected device alone and can run while a
        // device is picked (PadViewModel.cs 7287-7300). The box lists a
        // command whatever its CanExecute and refuses it when run
        // (model/Channel.cs), so the page follows
        // HasSelectedDevice for the button's state.
        var buttons = el("div", "audio-test-row", null, body);
        var test = plainButton(src, null, SW.Pad_Audio_Test, SW.Pad_Audio_Test_Tooltip, pad, "SoundTestCommand");
        function canTest() { test.setEnabled(pad.HasSelectedDevice === true); }
        canTest();
        src.watch(pad, "HasSelectedDevice", canTest);
        buttons.appendChild(test);
        buttons.appendChild(plainButton(src, "audio-stop-all", SW.Pad_Audio_StopAll, SW.Pad_Audio_StopAll_Tooltip, pad, "SoundStopAllCommand"));
        return more;
    }

    // The members the card binds. A card whose members the box has not
    // sent is not drawn.
    var PAD_MEMBERS = ["SoundMasterVolume", "SelectedMirrorSourceId", "MirrorSourceOptions"];
    var CONFIG_MEMBERS = ["AudioPassthroughEnabled", "HeadphoneVolume", "Ds5AudioBufferLength", "AudioOutputPath"];

    // The Sound Output card (12677-13056): its head, the line for a device
    // with no speaker route (12712-12714), Master Volume, a whole percent
    // per pad (PadViewModel.cs 7209-7228), the mirror's switch for a device
    // with a speaker (12725-12737), and the More row.
    function soundOutputCard(src, pad, cfg) {
        var card = cardBorder();
        card.classList.add("audio-card");
        card.appendChild(head(src, pad));
        card.appendChild(gated(src, pad, "SelectedDeviceHasNoSpeaker", h("div", "card-description", SW.Pad_Audio_NoSpeakerRoute)));
        card.appendChild(wholeRow(src, {
            obj: pad, prop: "SoundMasterVolume", label: SW.Pad_Audio_MasterVolume, min: 0, max: 100, tick: 0.1,
            unit: "%", resetObj: pad, command: "ResetSoundMasterVolumeCommand", tip: SW.Pad_Audio_Reset_MasterVolume
        }));
        card.appendChild(gated(src, pad, "SelectedDeviceHasSpeaker", settingRow({ ends: true, minHeight: 44 }).add(
            rowLabel("ends-label", SW.Pad_Audio_Mirror),
            switchCheck(src, cfg, "AudioPassthroughEnabled", SW.Pad_Audio_Mirror, SW.Pad_Audio_Mirror_Tooltip),
            resetButton(src, pad, "ResetAudioMirrorCommand", SW.Pad_ResetAudioMirror))));
        card.appendChild(soundOutputMore(src, pad, cfg));
        return card;
    }

    // The group (12673-12675), shown for a device with a speaker or haptic
    // tones (PadPage.xaml.cs 1354-1355) once the box has sent the picked
    // device's config, which PadForge's is never without (PadViewModel.cs
    // 894).
    function audioGroup(src, pad, fact) {
        var group = bareGroup(SW.Pad_Audio_Header, "TabAudio");
        var cfg = pad.DeviceConfig && typeof pad.DeviceConfig === "object" ? pad.DeviceConfig : null;
        var on = fact("hasAudio") === true && !!cfg && sentAll(pad, PAD_MEMBERS) && sentAll(cfg, CONFIG_MEMBERS);
        show(group, on);
        if (!on) return group;
        var stack = el("div", "stack-panel", null, group);
        stack.appendChild(soundOutputCard(src, pad, cfg));
        return group;
    }

    global.BoxPadAudio = { group: audioGroup };
})(window);
