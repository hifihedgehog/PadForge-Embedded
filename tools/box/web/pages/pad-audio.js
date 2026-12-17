// The Audio group of the controller page's section 4, Lights & Sound:
// PadForge's TabAudio (Views/PadPage.xaml 12673-13445, bb59658c8), shown
// for a device with a speaker or haptic tones (PadPage.xaml.cs 1354-1355).
// pages/pad-lights.js draws it as the section's tile after Lighting.
//
// Ported so far: the Sound Output card (12679-13056) but for the rows of
// a pad that plays haptic tones: the mirror's Engage rows (12768-12866),
// the tone filter (12868-12917), and the persona haptics and the Steam
// Controller 2026's low-pass (12918-12968), and of the card's fold list
// (13057-13439) the Crossfeed and Limiter lines. Those rows and the
// Equalizer, Sound Macros and Sound Packages lines follow.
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
        format = K.format, sentAll = K.sentAll, foldTray = K.foldTray, foldCard = K.foldCard, fixed = K.fixed;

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
        Pad_Audio_StopAll_Tooltip: "Stop every macro sound on this pad", // 4340
        Common_Hz: "Hz", // 125
        Pad_Audio_Crossfeed: "Crossfeed", // 5429
        Pad_Audio_Crossfeed_Tooltip: "Mixes a little of each channel into the other, the way speakers reach both " +
            "ears. Eases hard-panned game audio over headphones. Skipped on the speaker paths, which carry a mono " +
            "mix.", // 5430
        Pad_Audio_Crossfeed_Off: "Off", // 5431
        Pad_Audio_Crossfeed_Low: "Low", // 5432
        Pad_Audio_Crossfeed_Middle: "Medium", // 5433
        Pad_Audio_Crossfeed_High: "High", // 5434
        Pad_Audio_Crossfeed_LowEasy: "Low (Easy)", // 5435
        Pad_Audio_Crossfeed_MiddleEasy: "Medium (Easy)", // 5436
        Pad_Audio_Crossfeed_HighEasy: "High (Easy)", // 5437
        Pad_Audio_Crossfeed_Custom: "Custom", // 5438
        Pad_Audio_Crossfeed_Bs2bDefault: "bs2b Default", // 5439
        Pad_Audio_CrossfeedCut: "Cutoff", // 5440
        Pad_Audio_CrossfeedCut_Tooltip: "Crossover frequency. Below it the channels blend toward mono, above it " +
            "they stay separated, so a lower cutoff crossfeeds less.", // 5441
        Pad_Audio_CrossfeedFeed: "Feed", // 5442
        Pad_Audio_CrossfeedFeed_Tooltip: "How many dB below the direct sound the opposite channel arrives under " +
            "the cutoff. A lower feed crossfeeds more, so the image narrows and sounds more like speakers in a " +
            "room.", // 5443
        Pad_Audio_Reset_CrossfeedCut: "Reset Cutoff", // 5444
        Pad_Audio_Reset_CrossfeedFeed: "Reset Feed", // 5445
        Pad_Audio_Limiter: "Limiter", // 5477
        Pad_Audio_Limiter_Tooltip: "Holds the signal under the ceiling. Worth leaving on whenever a band is " +
            "boosted, because the audio is encoded after this and clipping the encoder sounds far worse than the " +
            "boost sounds better.", // 5478
        Pad_Audio_LimiterCeiling: "Ceiling", // 5479
        Pad_Audio_LimiterCeiling_Tooltip: "Highest level the limiter allows through, as a percent of full " +
            "scale.", // 5480
        Pad_Audio_Reset_Crossfeed: "Reset Crossfeed", // 5481
        Pad_Audio_Reset_Limiter: "Reset Limiter", // 5484
        Pad_Audio_Reset_LimiterCeiling: "Reset Ceiling" // 5485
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
    // WPF's binding converts it. o: { obj, prop, label, labelTip, sub (the
    // label is DzSubLabel), sliderTip, min, max, tick, unit, resetObj,
    // command, tip }.
    function wholeRow(src, o) {
        var row = settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel(o.sub ? "dz-label dz-sub-label" : "dz-label", o.label, o.labelTip),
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

    // A row of a number with a fraction on a slider (13166-13177): as
    // wholeRow's, but the member is a double, which the slider writes at its
    // ticks and the box shows in its StringFormat. o: as wholeRow's, with
    // format, the box's text of a value.
    function realRow(src, o) {
        var row = settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel(o.sub ? "dz-label dz-sub-label" : "dz-label", o.label, o.labelTip),
            uiSlider(src, o.obj, o.prop, {
                min: o.min, max: o.max, tick: o.tick, snap: true, cls: "dz-slider", label: o.label,
                tip: o.sliderTip
            }),
            valueEdit(src, o.obj, o.prop, { label: o.label, format: o.format }));
        if (o.unit) row.add(unit(o.unit));
        row.add(resetButton(src, o.resetObj, o.command, o.tip));
        return row;
    }

    // The fold list (13057-13439): the card's foot under its More row. The
    // page's own implicit style makes it a part tray and each fold a feature
    // line (ControllerIcons.xaml 829-847 and 849-987), which pages/pad-kit.js
    // draws. Each line's glyph is Segoe Fluent Icons' at 18 (884-894), and
    // its Fluent stand-in (web/tools/symbols.py) is drawn at the size where
    // its ink matches the glyph's, 18 grown or shrunk by the lesser of the
    // two ratios of ink, width to width and height to height, as
    // web/README.md sets for every stand-in.

    // The Crossfeed line (13058-13180), for a Sony pad whose audio runs the
    // chain (SelectedDeviceHasDspChain, PadViewModel.cs 6731-6745).

    // The levels in the picker's order (13092-13141), AudioCrossfeedLevel's
    // 0 to 9 (DeviceSlotConfig.cs 387-400). After a preset's name come the
    // cutoff and feed libbs2b stores for it, two spaces on, in the tertiary
    // color. The markup leaves those words untranslated, and Jan Meier is a
    // name with no string.
    var MIDDOT = String.fromCharCode(0xB7);
    function specOf(parts) { return "  " + parts.join(" " + MIDDOT + " "); }
    var CROSSFEED = [
        { text: SW.Pad_Audio_Crossfeed_Off, spec: "" },
        { text: SW.Pad_Audio_Crossfeed_Low, spec: specOf(["360 Hz", "6.0 dB"]) },
        { text: SW.Pad_Audio_Crossfeed_Middle, spec: specOf(["500 Hz", "4.5 dB"]) },
        { text: SW.Pad_Audio_Crossfeed_High, spec: specOf(["700 Hz", "3.0 dB"]) },
        { text: SW.Pad_Audio_Crossfeed_LowEasy, spec: specOf(["360 Hz", "8.4 dB"]) },
        { text: SW.Pad_Audio_Crossfeed_MiddleEasy, spec: specOf(["500 Hz", "7.2 dB"]) },
        { text: SW.Pad_Audio_Crossfeed_HighEasy, spec: specOf(["C. Moy", "700 Hz", "6.0 dB"]) },
        { text: "Jan Meier", spec: specOf(["650 Hz", "9.5 dB"]) },
        { text: SW.Pad_Audio_Crossfeed_Bs2bDefault, spec: specOf(["700 Hz", "4.5 dB"]) },
        { text: SW.Pad_Audio_Crossfeed_Custom, spec: "" }
    ];

    // A level as its ComboBoxItem draws it, in the open list and in the
    // closed box alike (the select's boxItemView, controls/controls.js),
    // since the closed box shows a copy of the picked item when the item is
    // an element (wpf ComboBox.cs 869-927). pad-lights.css colors the spec.
    function crossfeedItem(at) {
        var it = CROSSFEED[at] || { text: "", spec: "" };
        var row = h("span", "crossfeed-item");
        el("span", null, it.text, row);
        if (it.spec) el("span", "crossfeed-spec", it.spec, row);
        return row;
    }

    var CROSSFEED_MEMBERS = ["AudioCrossfeedLevel", "AudioCrossfeedIsCustom", "AudioCrossfeedCutHz", "AudioCrossfeedFeedDb"];

    // The line: E7F6, Headphone, at 18, for which Headphones24 stands in at
    // 18.93 (E7F6 inks 0.875 by 0.875 of its em, Headphones24 0.832 by
    // 0.832 of its box). No IsOn is bound, so its icon stays steel
    // (FoldPart.cs 183-184). Closed, it shows the level's name, and nothing
    // for a level the list lacks (IndexTextConverter,
    // Converter/FoldSummaryConverters.cs 111-130). Null where the box has
    // not sent the members it binds.
    function crossfeedLine(src, pad, cfg) {
        if (!sentAll(cfg, CROSSFEED_MEMBERS)) return null;
        var line = foldCard(src, {
            key: "Pad.Sound.Crossfeed", header: SW.Pad_Audio_Crossfeed, description: SW.Pad_Audio_Crossfeed_Tooltip,
            symbol: "Headphones24", size: 18.93
        });
        function summary(v) {
            var at = typeof v === "number" && v % 1 === 0 ? v : -1;
            line.setSummary(at >= 0 && at < CROSSFEED.length ? CROSSFEED[at].text : "");
        }
        summary(cfg.AudioCrossfeedLevel);
        src.watch(cfg, "AudioCrossfeedLevel", summary);

        // The level's row (13080-13145): its picker by place (SelectedIndex),
        // taking the row's room up to 340 and standing at its left as wide as
        // its words, 120 at the least, and its reset to Off.
        var picker = comboBox(src, cfg, "AudioCrossfeedLevel", CROSSFEED.map(function (c) {
            return { text: c.text + c.spec };
        }), { byIndex: true, minWidth: 120, label: SW.Pad_Audio_Crossfeed });
        picker.boxItemView = function (opt, i) { return crossfeedItem(i); };
        picker.setAttribute("data-tip", SW.Pad_Audio_Crossfeed_Tooltip);
        picker.style.maxWidth = "340px";
        line.body.appendChild(settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Audio_Crossfeed, SW.Pad_Audio_Crossfeed_Tooltip),
            fillsSlot(picker, 340),
            resetButton(src, pad, "ResetCrossfeedCommand", SW.Pad_Audio_Reset_Crossfeed)));

        // The two knobs of the Custom level (13154-13178), shown while it is
        // picked (AudioCrossfeedIsCustom). Cutoff is a whole number of Hz on
        // DzSlider's tenths, 300 to 2000, and Feed dB to a tenth, 1 to 15,
        // the box showing it as "0.0" (DeviceSlotConfig.cs 405-428). Their
        // resets give libbs2b's defaults, 700 Hz and 4.5 dB
        // (PadViewModel.AudioDsp.cs 244-252).
        var custom = el("div", null, null, line.body);
        custom.appendChild(wholeRow(src, {
            obj: cfg, prop: "AudioCrossfeedCutHz", label: SW.Pad_Audio_CrossfeedCut,
            labelTip: SW.Pad_Audio_CrossfeedCut_Tooltip, sub: true, min: 300, max: 2000, tick: 0.1,
            unit: SW.Common_Hz, resetObj: pad, command: "ResetCrossfeedCutCommand", tip: SW.Pad_Audio_Reset_CrossfeedCut
        }));
        custom.appendChild(realRow(src, {
            obj: cfg, prop: "AudioCrossfeedFeedDb", label: SW.Pad_Audio_CrossfeedFeed,
            labelTip: SW.Pad_Audio_CrossfeedFeed_Tooltip, sub: true, min: 1, max: 15, tick: 0.1,
            format: function (v) { return fixed(v, 1); }, unit: "dB", resetObj: pad,
            command: "ResetCrossfeedFeedCommand", tip: SW.Pad_Audio_Reset_CrossfeedFeed
        }));
        function isCustom(v) { show(custom, v === true); }
        isCustom(cfg.AudioCrossfeedIsCustom);
        src.watch(cfg, "AudioCrossfeedIsCustom", isCustom);
        return gated(src, pad, "SelectedDeviceHasDspChain", line);
    }

    // The Limiter line (13339-13366), for the same pads: EC48 at 18, for
    // which TopSpeed24 stands in at 16.51 (EC48 inks 1.0 by 0.687 of its
    // em, TopSpeed24 0.832 by 0.749 of its box). Its switch and reset stand
    // on the line, open or closed (FoldCard.Switch, 13342-13351), the
    // switch SwitchCheckBox, which draws no words. Its icon lights while
    // the limiter is on (IsOn), and the line opens only then (CanOpen),
    // its Ceiling row shown then too: a whole percent of full scale, 5 to
    // 100 on DzSlider's tenths (DeviceSlotConfig.cs 468-474). The switch's
    // reset turns the limiter on and the row's gives 98
    // (PadViewModel.AudioDsp.cs 270-278). Null where the box has not sent
    // the members it binds.
    var LIMITER_MEMBERS = ["AudioLimiterEnabled", "AudioLimiterCeiling"];

    function limiterLine(src, pad, cfg) {
        if (!sentAll(cfg, LIMITER_MEMBERS)) return null;
        var sw = h("span", "fold-switch");
        sw.appendChild(switchCheck(src, cfg, "AudioLimiterEnabled", SW.Pad_Audio_Limiter, SW.Pad_Audio_Limiter_Tooltip));
        sw.appendChild(resetButton(src, pad, "ResetLimiterCommand", SW.Pad_Audio_Reset_Limiter));
        var line = foldCard(src, {
            key: "Pad.Sound.Limiter", header: SW.Pad_Audio_Limiter, description: SW.Pad_Audio_Limiter_Tooltip,
            symbol: "TopSpeed24", size: 16.51, sw: sw
        });
        var ceiling = wholeRow(src, {
            obj: cfg, prop: "AudioLimiterCeiling", label: SW.Pad_Audio_LimiterCeiling,
            labelTip: SW.Pad_Audio_LimiterCeiling_Tooltip, min: 5, max: 100, tick: 0.1, unit: "%",
            resetObj: pad, command: "ResetLimiterCeilingCommand", tip: SW.Pad_Audio_Reset_LimiterCeiling
        });
        line.body.appendChild(ceiling);
        function on(v) {
            var yes = v === true;
            line.setOn(yes);
            line.setAttribute("data-can-open", yes ? "true" : "false");
            show(ceiling, yes);
            if (UI && UI.refresh) UI.refresh(line);
        }
        on(cfg.AudioLimiterEnabled);
        src.watch(cfg, "AudioLimiterEnabled", on);
        return gated(src, pad, "SelectedDeviceHasDspChain", line);
    }

    // The tray with the folds the page draws, in the markup's order.
    function soundTray(src, pad, cfg) {
        var tray = foldTray();
        [crossfeedLine(src, pad, cfg), limiterLine(src, pad, cfg)].forEach(function (line) {
            if (line) tray.appendChild(line);
        });
        return tray;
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
        card.appendChild(soundTray(src, pad, cfg));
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
