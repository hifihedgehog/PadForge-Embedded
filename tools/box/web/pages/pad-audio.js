// The Audio group of the controller page's section 4, Lights & Sound:
// PadForge's TabAudio (Views/PadPage.xaml 12673-13445, bb59658c8), shown
// for a device with a speaker or haptic tones (PadPage.xaml.cs 1354-1355).
// pages/pad-lights.js draws it as the section's tile after Lighting.
//
// Ported: the Sound Output card (12679-13056), with the rows of a pad that
// plays haptic tones (12768-12968), and of the card's fold list
// (13057-13439), every line: Crossfeed, Parametric EQ, Limiter, Sound
// Macros and Sound Packages.
//
// The group reads PadForge's own objects as the box sends them: the slot's
// PadViewModel, whose SelectedDeviceHas members say which rows show
// (PadViewModel.cs 6592-6745), and its DeviceConfig, the DeviceSlotConfig
// of the device picked in Driven by. PadForge raises those members when
// the picked device changes or is rewritten in place (1877-1929 and
// 1961-1987), and each row follows its own.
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
        format = K.format, sentAll = K.sentAll, foldTray = K.foldTray, foldCard = K.foldCard, fixed = K.fixed,
        svg = K.svg, roundEven = K.roundEven, settingReset = K.settingReset, keyboardRing = K.keyboardRing,
        clamp = K.clamp;

    var RSQUO = String.fromCharCode(0x2019);

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var SW = BoxWords({
        Pad_Audio_Header: "Audio", // 4327
        Pad_Audio_Subtitle: "Macro sounds and mirrored system audio play through the built-in speaker of the " +
            "device picked under Driven by, over USB or Bluetooth. Every setting here follows that device.", // 4328
        Pad_Audio_Output_Desc: "Sounds route to the selected controller automatically. Over USB the pad" + RSQUO +
            "s own audio endpoint is matched by hardware container. Over Bluetooth the audio is streamed in " +
            "Sony HID frames.", // 4330
        Pad_Scope_Device: "This device", // 1981
        Pad_ResetSection_Format: "Reset {0}", // 2087
        Pad_Audio_NoSpeakerRoute: "PadForge has no path to a speaker on the selected device over this " +
            "connection. Macro sounds for this pad play on the system default output.", // 4387, which the box words its own way
        Pad_Audio_MasterVolume: "Master Volume", // 4335
        Pad_Audio_Reset_MasterVolume: "Reset Master Volume", // 4336
        Pad_Audio_Mirror: "Mirror System Audio to the Controller Speaker", // 4359
        Pad_Audio_Mirror_Tooltip: "Copies whatever the system default output plays to this controller" + RSQUO +
            "s built-in speaker, in parallel. Works over USB and Bluetooth.", // 4386, which the box words its own way
        Pad_ResetAudioMirror: "Reset Audio Mirror", // 4882
        Common_More: "More", // 79
        Common_Cancel: "Cancel", // 63
        Common_Paste: "Paste", // 72
        Import_Confirm: "Import", // 6496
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
        Common_Ms: "ms", // 121
        Common_Unassigned: "Unassigned", // 126
        Pad_Audio_Engage_Label: "Play Mirrored Audio", // 4360
        Pad_ResetMirrorEngageMode: "Reset Engage Mode", // 4361
        Pad_ResetMirrorEngageInput: "Reset Engage Input", // 4363
        Pad_ResetMirrorEngageRelease: "Reset Release Delay", // 4364
        Pad_Audio_Engage_Tooltip: "When the mirrored audio plays as haptic tones. Gate it on a held input or on game " +
            "rumble so music does not buzz the controller all the time.", // 4365
        Pad_Audio_Engage_Always: "Always", // 4366
        Pad_Audio_Engage_Input: "While an Input Is Held", // 4367
        Pad_Audio_Engage_Rumble: "While the Game Rumbles", // 4368
        Pad_Audio_EngageInput_Label: "Engage Input", // 4369
        Pad_Audio_EngageRelease_Label: "Release Delay", // 4370
        Pad_Audio_EngageRelease_Tooltip: "How long the mirror keeps playing after the engage source drops, so the tone " +
            "does not clip off instantly.", // 4371
        Pad_Audio_ToneFilter_Label: "High Tones", // 4372
        Pad_Audio_ToneFilter_Tooltip: "What happens to tones above the limit. High-pitched beeps can be cut off, or " +
            "folded down an octave at a time so they keep their character at a lower pitch. Folding is recommended. " +
            "Applies to mirrored audio, macro sounds, and the test tone.", // 4373
        Pad_Audio_ToneFilter_Off: "Off", // 4374
        Pad_Audio_ToneFilter_Cut: "Cut Them Off", // 4375
        Pad_Audio_ToneFilter_Fold: "Fold Them Down an Octave", // 4376
        Pad_Audio_ToneLimit_Label: "Tone Limit", // 4377
        Pad_Audio_PersonaHaptics_Label: "Play DualSense Haptics on This Controller", // 4378
        Pad_Audio_PersonaHaptics_Tooltip: "When a game drives this slot as a virtual DualSense with authored " +
            "haptic audio, play that track on this controller" + RSQUO + "s actuators. A Steam Controller 2026 on this PC " +
            "and a Flydigi Apex 6 Pro play the track itself. Every other controller gets tones derived from the " +
            "audio, which approximate the designer" + RSQUO + "s feel rather than reproduce it.", // 4443
        Pad_Audio_PersonaHapticsGain_Label: "Haptics Gain", // 4380
        Pad_Audio_HapticsCutoff_Label: "Haptics Cutoff", // 4445
        Pad_Audio_HapticsCutoff_Tooltip: "Keeps a game" + RSQUO + "s haptics on this controller below this frequency. At " +
            "3600 Hz they play whole. Lower it if you hear the grips more than you feel them.", // 4446
        Pad_Audio_TritonLowPass_Label: "Sound Cutoff", // 4447
        Pad_Audio_TritonLowPass_Tooltip: "Keeps the sounds PadForge plays on this controller, its own and this " +
            "PC" + RSQUO + "s, below this frequency, so the grips vibrate instead of audibly playing sound. Around 250 Hz " +
            "the actuators start to become audible. Raise it for sharper detail, lower it for quieter play.", // 4448
        Pad_Audio_ToneLimit_Tooltip: "Tones above this frequency are cut or folded. The default 800 Hz keeps engine " +
            "and impact rumble while catching high-pitched beeps.", // 4383
        Pad_ResetToneFilterMode: "Reset High Tones", // 4384
        Pad_ResetToneLimit: "Reset Tone Limit", // 4385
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
        Pad_Audio_Reset_LimiterCeiling: "Reset Ceiling", // 5485
        Common_Enabled: "Enabled", // 75
        Pad_AT_Frequency: "Frequency (Hz)", // 2006
        Pad_Audio_Eq: "Parametric EQ", // 5446
        Pad_Audio_Eq_Tooltip: "Per-band filters over the controller audio. Applied before the audio is encoded, " +
            "so the limiter below keeps a boosted band from clipping.", // 5447
        Pad_AudioEq_FoldHint: "Preamp, bands, import", // 5448
        Pad_Audio_EqPreamp: "Preamp", // 5449
        Pad_Audio_EqPreamp_Tooltip: "Overall level before the bands. AutoEq profiles ship a negative preamp so " +
            "their boosts do not clip, and importing one sets this for you.", // 5450
        Pad_Audio_EqCol_On: "On", // 5451
        Pad_Audio_EqCol_Type: "Type", // 5452
        Pad_Audio_EqType_Peaking: "Peak", // 5453
        Pad_Audio_EqType_LowShelf: "Low Shelf", // 5454
        Pad_Audio_EqType_HighShelf: "High Shelf", // 5455
        Pad_Audio_EqType_HighPass: "High Pass", // 5456
        Pad_Audio_EqType_LowPass: "Low Pass", // 5457
        Pad_Audio_EqType_Notch: "Notch", // 5458
        Pad_Audio_EqCol_Freq: "Frequency (Hz)", // 5459
        Pad_Audio_EqCol_Gain: "Gain (dB)", // 5460
        Pad_Audio_EqCol_Q: "Q", // 5461
        Pad_Audio_EqAdd: "Add Band", // 5462
        Pad_Audio_EqRemove: "Remove Band", // 5463
        Pad_Audio_EqClear: "Clear", // 5464
        Pad_Audio_EqImport: "Import from Clipboard", // 5465
        Pad_Audio_EqImport_Tooltip: "Copy an AutoEq profile for your headphones, then click. Replaces the bands " +
            "and sets the preamp. Nothing readable in the clipboard leaves the current EQ alone.", // 5466
        Pad_Audio_EqImportFile: "Import from File" + String.fromCharCode(0x2026), // 5467
        Pad_Audio_EqImportFile_Tooltip: "Pick the .txt AutoEq downloaded. This is the one to use: autoeq.app " +
            "hands you a file rather than text you can copy.", // 5469
        Pad_Audio_EqHowTo: "For a correction matched to your headphones: open autoeq.app, choose your model, " +
            "pick Custom Parametric Eq and download it, then Import from File.", // 5470
        Pad_Audio_Reset_Eq: "Reset Parametric EQ", // 5482
        Pad_Audio_Reset_EqPreamp: "Reset Preamp", // 5483
        Pad_Audio_EqCurve_Tooltip: "Drag a point to move its frequency and gain. Roll the wheel over a point to " +
            "widen or narrow it.", // 5486
        Pad_Audio_Macros_Header: "Sound Macros", // 4341
        Pad_Audio_Macros_Desc: "Sounds are played by macros: a trigger (button press, release, hold, or formula) " +
            "plus a Play Sound action. Build them here or under Macros & Menus. Delays, repeats, and toggles all " +
            "work.", // 4342
        Pad_Audio_NewSoundMacro: "New Sound Macro", // 4343
        Pad_Audio_NoSoundMacros: "No sound macros yet. Create one and pick a sound file and a trigger.", // 4344
        Pad_Audio_OpenMacro_Tooltip: "Open this macro under Macros & Menus", // 4345
        Common_Remove: "Remove", // 66
        Pad_Audio_Packages_Header: "Sound Packages", // 4397
        Pad_SoundPackages_FoldHint: "Zip files of sounds for sound macros", // 4398
        Pad_Audio_Packages_Desc: "A sound package is one zip file of sounds with the .pfsounds extension. Add one " +
            "here, then pick its sounds in any sound macro. PadForge reads straight from the file and never unpacks " +
            "it. Keep packages next to PadForge.exe to stay portable.", // 4399
        Pad_Audio_Packages_Add: "Add Package" + String.fromCharCode(0x2026), // 4400
        Pad_Audio_Packages_Add_Tooltip: "Add an existing .pfsounds file to the list.", // 4401
        Pad_Audio_Packages_Create: "Create Package" + String.fromCharCode(0x2026), // 4402
        Pad_Audio_Packages_Create_Tooltip: "Pick sound files and save them as a new .pfsounds package.", // 4403
        Pad_Audio_Packages_Remove_Tooltip: "Remove the selected package from the list. The file is not deleted.", // 4404, which the box words its own way
        Pad_Audio_Packages_Empty: "No sound packages added." // 4405
    });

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
    // offers it (model/PageRoot.cs). The list is System Default, the box's
    // sound outputs and the computer's USB sound, and a saved Id the box no
    // longer has reads (Unavailable Device). An item keeps its
    // place when the list is made again and takes a new Name in place
    // (7160-7183), and the page writes its words again.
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

    // A haptic-tone pad's rows (12768-12968)

    // A control's IsEnabled bound to the config's AudioPassthroughEnabled,
    // the mirror's switch (12781, 12811, 12819 and 12861): the controls
    // rest while the mirror is off.
    function whileMirrored(src, cfg, parts) {
        function sync() {
            var on = cfg.AudioPassthroughEnabled === true;
            parts.forEach(function (p) { if (p && p.setEnabled) p.setEnabled(on); });
        }
        sync();
        src.watch(cfg, "AudioPassthroughEnabled", sync);
    }

    // Whether a part shows by a string member: shown unless it holds one of
    // the values, or only while it holds one (only).
    function byValue(src, obj, prop, values, only, part) {
        function sync() {
            var hit = values.indexOf(obj[prop]) >= 0;
            show(part, only ? hit : !hit);
        }
        sync();
        src.watch(obj, prop, sync);
        return part;
    }

    // A ComboBox of fixed items picked by their Tag (SelectedValuePath Tag),
    // taking the row's room from 120 up to 260 at its left
    // (SettingRow.Fills), its tooltip the markup's.
    function tagPicker(src, obj, prop, items, words, tip) {
        var select = comboBox(src, obj, prop, items, { minWidth: 120, label: words });
        if (tip) select.setAttribute("data-tip", tip);
        select.setEnabled = function (on) {
            select.disabled = !on;
            if (UI && UI.refresh) UI.refresh(select);
        };
        return fillsSlot(select, 260);
    }

    // The record button's glyph (12829-12836): Segoe MDL2's Record or Stop
    // in ember (MirrorEngageRecordButtonIcon, PadViewModel.cs 6875), drawn
    // by the stand-ins pages/pad-motion.js draws the Aim Engage button's
    // with (RECORD_GLYPHS), at the same sizes.
    var RECORD_GLYPHS = {};
    RECORD_GLYPHS[String.fromCharCode(0xE7C8)] = { symbol: "Record24", size: 10.5 };
    RECORD_GLYPHS[String.fromCharCode(0xE71A)] = { symbol: "RecordStop24", size: 14.7 };

    function words(v) { return v == null ? "" : String(v); }

    // Engage Input (12804-12844), in Input mode: the slot's inputs by
    // DisplayName, each device's under its name (SlotAvailableInputsView,
    // grouped on DeviceLabel), 260 wide at the least and padded 4,2, the
    // saved input in words over it while the list has no item for it
    // (PickerWords and InputWordsConverter, made by the box in
    // model/InputWords.cs, or Unassigned), Record, the reset, and the picked input's device under
    // the row, 182 in. The input picked is MirrorEngageSelectedInput, which
    // the box sends as a mention of the list's entry, and a pick writes the
    // entry. As the Aim Engage picker does (pages/pad-motion.js,
    // engageButtonRows), the picker leaves out the inputs the page leaves
    // out and those the slot's device filter hides. Record's words are the
    // box's (MirrorEngageRecordButtonText).
    function engageInputRows(src, pad, cfg) {
        var col = el("div", "stack-panel");
        var select = h("select", "audio-input-picker");
        select.setAttribute("data-ui", "ComboBox");
        select.style.minWidth = "260px";
        select.setAttribute("aria-label", SW.Pad_Audio_EngageInput_Label);
        function choose() {
            var c = pad.MirrorEngageSelectedInput;
            var want = c && typeof c === "object" && c.$id !== undefined ? String(c.$id) : null, at = -1;
            for (var i = 0; i < select.options.length; i++) if (select.options[i].value === want) { at = i; break; }
            if (select.selectedIndex !== at) select.selectedIndex = at;
            if (UI && UI.refresh) UI.refresh(select);
        }
        function fill() {
            select.textContent = "";
            var groups = Object.create(null);
            var leftOut = global.padforge && global.padforge.pad && global.padforge.pad.leftOutInput;
            var filter = global.padforge.pad.pickerFilter, now = filter.of(pad);
            list(pad.SlotAvailableInputs).forEach(function (c) {
                if (!c || typeof c !== "object" || c.$id === undefined || (leftOut && leftOut(c))) return;
                if (!filter.matches(c, now)) return;
                var label = words(c.DeviceLabel), g = groups[label];
                if (!g) {
                    g = groups[label] = el("optgroup", null, null, select);
                    g.label = label;
                }
                el("option", null, words(c.DisplayName), g).value = String(c.$id);
            });
            choose();
        }
        fill();
        select.addEventListener("change", function () {
            var c = list(pad.SlotAvailableInputs).filter(function (x) {
                return !!x && typeof x === "object" && String(x.$id) === select.value;
            })[0];
            if (!c) return;
            src.set(pad, "MirrorEngageSelectedInput", c);
            src.settle(pad, "MirrorEngageSelectedInput", choose);
        });
        K.endsRecording(src, select, pad, "MirrorEngageSelectedInput");
        src.watch(pad, "SlotAvailableInputs", fill);
        src.offs.push(global.padforge.pad.pickerFilter.follow(pad, fill));
        src.watch(pad, "MirrorEngageSelectedInput", choose);
        select.setEnabled = function (on) {
            select.disabled = !on;
            if (UI && UI.refresh) UI.refresh(select);
        };
        var grid = h("div", "picker-grid");
        grid.appendChild(select);
        var saved = el("span", "picker-words", null, grid);
        saved.setEnabled = function (on) { saved.classList.toggle("disabled", !on); };
        var record = h("button", "ui-button icon icon-hot audio-record");
        record.setAttribute("data-records", "");
        record.type = "button";
        var drawn = null;
        function drawRecord() {
            var g = RECORD_GLYPHS[pad.MirrorEngageRecordButtonIcon] || null;
            if (g !== drawn) {
                drawn = g;
                record.textContent = "";
                if (g && UI && UI.symbol) {
                    var sym = UI.symbol(g.symbol, g.size);
                    sym.classList.add("audio-record-glyph");
                    record.appendChild(sym);
                }
            }
            var tip = pad.MirrorEngageRecordButtonText;
            if (typeof tip === "string" && tip) record.title = tip;
            else record.removeAttribute("title");
        }
        drawRecord();
        src.watch(pad, ["MirrorEngageRecordButtonIcon", "MirrorEngageRecordButtonText"], drawRecord);
        commandButton(src, record, pad, "MirrorEngageRecordCommand");
        col.appendChild(settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label dz-sub-label", SW.Pad_Audio_EngageInput_Label), grid, record,
            resetButton(src, pad, "ResetMirrorEngageInputCommand", SW.Pad_ResetMirrorEngageInput)));
        var device = el("div", "audio-device-line", null, col);
        function drawWords() {
            var c = pad.MirrorEngageSelectedInput, picked = !!c && typeof c === "object";
            show(saved, !picked);
            saved.textContent = picked ? "" : (typeof pad.AudioMirrorEngageButtonWords === "string" && pad.AudioMirrorEngageButtonWords
                ? pad.AudioMirrorEngageButtonWords : SW.Common_Unassigned);
            show(device, picked);
            device.textContent = picked ? words(c.DeviceLabel) : "";
        }
        drawWords();
        src.watch(pad, ["MirrorEngageSelectedInput", "AudioMirrorEngageButtonWords"], drawWords);
        whileMirrored(src, cfg, [select, saved]);
        return byValue(src, cfg, "AudioMirrorEngageMode", ["Input"], true, col);
    }

    // The mirror's Engage gate (12768-12866), for a pad that plays haptic
    // tones, 8 over what follows: Play Mirrored Audio, Always, While an
    // Input Is Held or While the Game Rumbles (AudioMirrorEngageMode), then
    // in Input mode the Engage Input rows, and in any gated mode Release
    // Delay in ms. The controls rest while the mirror is off, and the
    // resets do not.
    function engageRows(src, pad, cfg) {
        var box = el("div", "stack-panel audio-gate");
        var mode = tagPicker(src, cfg, "AudioMirrorEngageMode", [
            { text: SW.Pad_Audio_Engage_Always, value: "Always" },
            { text: SW.Pad_Audio_Engage_Input, value: "Input" },
            { text: SW.Pad_Audio_Engage_Rumble, value: "Rumble" }
        ], SW.Pad_Audio_Engage_Label, SW.Pad_Audio_Engage_Tooltip);
        box.appendChild(settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label dz-sub-label", SW.Pad_Audio_Engage_Label), mode,
            resetButton(src, pad, "ResetMirrorEngageModeCommand", SW.Pad_ResetMirrorEngageMode)));
        box.appendChild(engageInputRows(src, pad, cfg));
        var release = valueEdit(src, cfg, "AudioMirrorEngageReleaseMs", { int: true, label: SW.Pad_Audio_EngageRelease_Label });
        box.appendChild(byValue(src, cfg, "AudioMirrorEngageMode", ["Always"], false,
            settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
                rowLabel("dz-label dz-sub-label", SW.Pad_Audio_EngageRelease_Label, SW.Pad_Audio_EngageRelease_Tooltip),
                release, unit(SW.Common_Ms),
                resetButton(src, pad, "ResetMirrorEngageReleaseMsCommand", SW.Pad_ResetMirrorEngageRelease))));
        whileMirrored(src, cfg, [mode.firstChild, release]);
        return gated(src, pad, "SelectedDeviceHasHapticTones", box);
    }

    // The high-tone filter (12868-12917), for a pad that reduces what it
    // plays to one pitch a tick: High Tones, Off, Cut Them Off or Fold Them
    // Down an Octave (AudioToneFilterMode), and Tone Limit from 100 to 1300
    // Hz, hidden while Off. Neither rests with the mirror off: macro sounds
    // and Test go through the filter too.
    function toneFilterRows(src, pad, cfg) {
        var box = el("div", "stack-panel");
        box.appendChild(settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Audio_ToneFilter_Label),
            tagPicker(src, cfg, "AudioToneFilterMode", [
                { text: SW.Pad_Audio_ToneFilter_Off, value: "Off" },
                { text: SW.Pad_Audio_ToneFilter_Cut, value: "Cut" },
                { text: SW.Pad_Audio_ToneFilter_Fold, value: "Fold" }
            ], SW.Pad_Audio_ToneFilter_Label, SW.Pad_Audio_ToneFilter_Tooltip),
            resetButton(src, pad, "ResetToneFilterModeCommand", SW.Pad_ResetToneFilterMode)));
        box.appendChild(byValue(src, cfg, "AudioToneFilterMode", ["Off"], false, wholeRow(src, {
            obj: cfg, prop: "AudioToneLimitHz", label: SW.Pad_Audio_ToneLimit_Label,
            labelTip: SW.Pad_Audio_ToneLimit_Tooltip, min: 100, max: 1300, tick: 0.1, unit: SW.Common_Hz,
            resetObj: pad, command: "ResetToneLimitHzCommand", tip: SW.Pad_ResetToneLimit
        })));
        return gated(src, pad, "SelectedDeviceHasToneFilter", box);
    }

    // A whole number's row whose reset is a SettingResetButton named for
    // the row (12948-12949 and 12965-12966). o: as wholeRow's.
    function namedRow(src, o) {
        var row = settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", o.label, o.labelTip),
            uiSlider(src, o.obj, o.prop, { min: o.min, max: o.max, tick: o.tick, snap: true, int: true, cls: "dz-slider", label: o.label }),
            valueEdit(src, o.obj, o.prop, { int: true, label: o.label }));
        row.add(unit(o.unit));
        row.add(settingReset(src, o.resetObj, o.command, o.label));
        return row;
    }

    // The persona's haptic track and a 2026 Steam Controller's two cutoffs
    // (13035-13102), for a pad that plays haptic tones, 8 over what follows: Play
    // DualSense Haptics on This Controller, a switch with its words in the
    // secondary color, which starts on for a 2026 Steam Controller
    // (SelectedDevicePlaysHaptics). While it is on, Haptics Gain from 25 to
    // 300 percent and, for the grips of that controller
    // (SelectedDeviceHasSampledGrips), Haptics Cutoff from 60 to 3600 Hz,
    // where the haptics play whole. Then, for the same grips, Sound Cutoff
    // from 60 to 1000 Hz over the sounds PadForge plays on them.
    function personaRows(src, pad, cfg) {
        var box = el("div", "stack-panel audio-gate"), played = el("div", "stack-panel");
        var sw = switchCheck(src, pad, "SelectedDevicePlaysHaptics", SW.Pad_Audio_PersonaHaptics_Label,
            SW.Pad_Audio_PersonaHaptics_Tooltip);
        sw.classList.add("audio-persona-switch");
        box.appendChild(settingRow({ ends: true, minHeight: 44 }).add(
            rowLabel("ends-label", SW.Pad_Audio_PersonaHaptics_Label), sw,
            settingReset(src, pad, "ResetPersonaHapticsCommand", SW.Pad_Audio_PersonaHaptics_Label)));
        played.appendChild(namedRow(src, {
            obj: cfg, prop: "AudioPersonaHapticsGain", label: SW.Pad_Audio_PersonaHapticsGain_Label,
            min: 25, max: 300, tick: 0.1, unit: "%", resetObj: pad, command: "ResetPersonaHapticsGainCommand"
        }));
        played.appendChild(gated(src, pad, "SelectedDeviceHasSampledGrips", namedRow(src, {
            obj: cfg, prop: "AudioHapticsTopHz", label: SW.Pad_Audio_HapticsCutoff_Label,
            labelTip: SW.Pad_Audio_HapticsCutoff_Tooltip, min: 60, max: 3600, tick: 0.1, unit: SW.Common_Hz,
            resetObj: cfg, command: "ResetHapticsTopCommand"
        })));
        box.appendChild(gated(src, pad, "SelectedDevicePlaysHaptics", played));
        box.appendChild(gated(src, pad, "SelectedDeviceHasSampledGrips", namedRow(src, {
            obj: cfg, prop: "AudioTritonLowPassHz", label: SW.Pad_Audio_TritonLowPass_Label,
            labelTip: SW.Pad_Audio_TritonLowPass_Tooltip, min: 60, max: 1000, tick: 0.1, unit: SW.Common_Hz,
            resetObj: pad, command: "ResetTritonLowPassCommand"
        })));
        return gated(src, pad, "SelectedDeviceHasHapticTones", box);
    }

    // A plain Button (App.xaml 320-329) with words that run a command,
    // padded 10 by 4 as the markup sets it (13048-13053).
    function plainButton(src, cls, words, tip, obj, command) {
        var b = h("button", "ui-button audio-test-button" + (cls ? " " + cls : ""), words);
        b.type = "button";
        if (tip) b.title = tip;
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
        // A haptic-tone pad's rows (12768-12968).
        body.appendChild(engageRows(src, pad, cfg));
        body.appendChild(toneFilterRows(src, pad, cfg));
        body.appendChild(personaRows(src, pad, cfg));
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
        // (model/Channel.cs), so the page follows HasSelectedDevice for
        // the button's state.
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
    // two ratios of ink, width to width and height to height, as for every
    // stand-in on the page.

    // What the first three lines read and write, for a Sony pad whose audio
    // runs the chain (SelectedDeviceHasDspChain, PadViewModel.cs 6731-6745):
    // the settings on the device's config, and the bands and commands on the
    // pad. An output that another PC is heard on has the same lines on the box
    // (pages/extras-remoteplay.js). There one object has both, and its names
    // stand without Audio (SoundShapeViewModel.cs). o: { of, by, name, key (of
    // the folds), crossfeedTip, eqTip, limiterTip }.
    function padSound(pad, cfg) {
        return {
            of: cfg, by: pad, name: function (n) { return "Audio" + n; }, key: "Pad.Sound.",
            crossfeedTip: SW.Pad_Audio_Crossfeed_Tooltip, eqTip: SW.Pad_Audio_Eq_Tooltip, limiterTip: SW.Pad_Audio_Limiter_Tooltip
        };
    }
    function namesOf(o, names) { return names.map(function (n) { return o.name(n); }); }

    // The Crossfeed line (13058-13180).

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

    var CROSSFEED_MEMBERS = ["CrossfeedLevel", "CrossfeedIsCustom", "CrossfeedCutHz", "CrossfeedFeedDb"];

    // The line: E7F6, Headphone, at 18, for which Headphones24 stands in at
    // 18.93 (E7F6 inks 0.875 by 0.875 of its em, Headphones24 0.832 by
    // 0.832 of its box). No IsOn is bound, so its icon stays steel
    // (FoldPart.cs 183-184). Closed, it shows the level's name, and nothing
    // for a level the list lacks (IndexTextConverter,
    // Converter/FoldSummaryConverters.cs 111-130). Null where the box has
    // not sent the members it binds.
    function crossfeedLine(src, o) {
        var cfg = o.of, pad = o.by, names = namesOf(o, CROSSFEED_MEMBERS), level = names[0];
        if (!sentAll(cfg, names)) return null;
        var line = foldCard(src, {
            key: o.key + "Crossfeed", header: SW.Pad_Audio_Crossfeed, description: o.crossfeedTip,
            symbol: "Headphones24", size: 18.93
        });
        function summary(v) {
            var at = typeof v === "number" && v % 1 === 0 ? v : -1;
            line.setSummary(at >= 0 && at < CROSSFEED.length ? CROSSFEED[at].text : "");
        }
        summary(cfg[level]);
        src.watch(cfg, level, summary);

        // The level's row (13080-13145): its picker by place (SelectedIndex),
        // taking the row's room up to 340 and standing at its left as wide as
        // its words, 120 at the least, and its reset to Off.
        var picker = comboBox(src, cfg, level, CROSSFEED.map(function (c) {
            return { text: c.text + c.spec };
        }), { byIndex: true, minWidth: 120, label: SW.Pad_Audio_Crossfeed });
        picker.boxItemView = function (opt, i) { return crossfeedItem(i); };
        picker.setAttribute("data-tip", o.crossfeedTip);
        picker.style.maxWidth = "340px";
        line.body.appendChild(settingRow({ grow: true, valueWidth: 80, minHeight: 44 }).add(
            rowLabel("dz-label", SW.Pad_Audio_Crossfeed, o.crossfeedTip),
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
            obj: cfg, prop: names[2], label: SW.Pad_Audio_CrossfeedCut,
            labelTip: SW.Pad_Audio_CrossfeedCut_Tooltip, sub: true, min: 300, max: 2000, tick: 0.1,
            unit: SW.Common_Hz, resetObj: pad, command: "ResetCrossfeedCutCommand", tip: SW.Pad_Audio_Reset_CrossfeedCut
        }));
        custom.appendChild(realRow(src, {
            obj: cfg, prop: names[3], label: SW.Pad_Audio_CrossfeedFeed,
            labelTip: SW.Pad_Audio_CrossfeedFeed_Tooltip, sub: true, min: 1, max: 15, tick: 0.1,
            format: function (v) { return fixed(v, 1); }, unit: "dB", resetObj: pad,
            command: "ResetCrossfeedFeedCommand", tip: SW.Pad_Audio_Reset_CrossfeedFeed
        }));
        function isCustom(v) { show(custom, v === true); }
        isCustom(cfg[names[1]]);
        src.watch(cfg, names[1], isCustom);
        return line;
    }

    // The Parametric EQ line (13181-13338).

    // EqBandType's values in their order, Peaking to Notch
    // (PadForge.Engine/Sound/EqBand.cs 7-15), which the band's picker lists
    // (EqBandTypeValues, PadPage.xaml 25-29) by the names
    // EqBandTypeNameConverter gives them (Converter/
    // EqBandTypeNameConverter.cs 20-31).
    var EQ_TYPES = [
        { text: SW.Pad_Audio_EqType_Peaking, value: "Peaking" },
        { text: SW.Pad_Audio_EqType_LowShelf, value: "LowShelf" },
        { text: SW.Pad_Audio_EqType_HighShelf, value: "HighShelf" },
        { text: SW.Pad_Audio_EqType_HighPass, value: "HighPass" },
        { text: SW.Pad_Audio_EqType_LowPass, value: "LowPass" },
        { text: SW.Pad_Audio_EqType_Notch, value: "Notch" }
    ];
    // The types whose gain the handle stands at (GainForHandle,
    // Controls/EqCurveControl.cs 237-246) and a drag writes (286-291).
    var EQ_GAIN_TYPES = ["Peaking", "LowShelf", "HighShelf"];

    // EqResponse (PadForge.Engine/Sound): a band's linear magnitude at one
    // frequency, from the RBJ cookbook coefficients the filters are built
    // with, at the chain's rate, 48000 (EqBand.EditorSampleRate, 44), and
    // the summed response of the enabled bands in dB. A band's members are
    // floats on the box, so each is read as the float it is (Math.fround),
    // and the clamps' bounds are floats as C# writes them. The highest
    // frequency is 0.45 of the rate as a float (EqBand.MaxFrequencyHz,
    // 247-261).
    var EQ_RATE = 48000, EQ_MAX_HZ = Math.fround(EQ_RATE * Math.fround(0.45));
    function eqMagnitude(b, hz) {
        var w0 = 2 * Math.PI * clamp(Math.fround(b.FrequencyHz), 10, EQ_MAX_HZ) / EQ_RATE;
        var q = clamp(Math.fround(b.Q), Math.fround(0.05), 20);
        var alpha = Math.sin(w0) / (2 * q), cw = Math.cos(w0);
        var A = Math.pow(10, clamp(Math.fround(b.GainDb), -30, 30) / 40);
        var b0, b1, b2, a0, a1, a2, s2;
        switch (b.Type) {
            case "LowShelf":
                s2 = 2 * Math.sqrt(A) * alpha;
                b0 = A * ((A + 1) - (A - 1) * cw + s2);
                b1 = 2 * A * ((A - 1) - (A + 1) * cw);
                b2 = A * ((A + 1) - (A - 1) * cw - s2);
                a0 = (A + 1) + (A - 1) * cw + s2;
                a1 = -2 * ((A - 1) + (A + 1) * cw);
                a2 = (A + 1) + (A - 1) * cw - s2;
                break;
            case "HighShelf":
                s2 = 2 * Math.sqrt(A) * alpha;
                b0 = A * ((A + 1) + (A - 1) * cw + s2);
                b1 = -2 * A * ((A - 1) + (A + 1) * cw);
                b2 = A * ((A + 1) + (A - 1) * cw - s2);
                a0 = (A + 1) - (A - 1) * cw + s2;
                a1 = 2 * ((A - 1) - (A + 1) * cw);
                a2 = (A + 1) - (A - 1) * cw - s2;
                break;
            case "LowPass":
                b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2;
                a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha;
                break;
            case "HighPass":
                b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2;
                a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha;
                break;
            case "Notch":
                b0 = 1; b1 = -2 * cw; b2 = 1;
                a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha;
                break;
            default:
                b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A;
                a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A;
        }
        var w = 2 * Math.PI * clamp(hz, 1, EQ_RATE * 0.5 - 1) / EQ_RATE;
        var cos1 = Math.cos(w), sin1 = Math.sin(w), cos2 = Math.cos(2 * w), sin2 = Math.sin(2 * w);
        var numR = b0 + b1 * cos1 + b2 * cos2, numI = -(b1 * sin1 + b2 * sin2);
        var denR = a0 + a1 * cos1 + a2 * cos2, denI = -(a1 * sin1 + a2 * sin2);
        var num = Math.sqrt(numR * numR + numI * numI), den = Math.sqrt(denR * denR + denI * denI);
        return den < 1e-12 ? 1 : num / den;
    }
    function eqMagnitudeDb(bands, hz) {
        if (!bands.length) return 0;
        var total = 1;
        bands.forEach(function (b) { if (b.Enabled === true) total *= eqMagnitude(b, hz); });
        return 20 * Math.log10(Math.max(total, 1e-6));
    }

    // A float in the custom format "0.##" or "0.###", as a band row's box
    // shows it: the number to 7 significant digits, a float's precision
    // for a custom format (Single.cs 2245 and Number.Formatting.cs 596-599
    // in dotnet/runtime), then to the format's last digit by the kit's
    // fixed, with no trailing zero. .NET takes a half at the 7th digit to
    // the even digit where toPrecision takes it up, which only a float
    // whose exact value ends in a 5 right after its 7th digit can show.
    function floatText(v, digits) {
        if (typeof v !== "number" || !isFinite(v)) return "";
        var f = Math.fround(v);
        if (f === 0) return 1 / f < 0 ? "-0" : "0";
        var t = fixed(Number(f.toPrecision(7)), digits);
        return t.indexOf(".") < 0 ? t : t.replace(/0+$/, "").replace(/\.$/, "");
    }
    // The custom format "0.#" of a double, as the Preamp's box shows it.
    function tenths(v) {
        var t = fixed(v, 1);
        return /\.0$/.test(t) ? t.slice(0, -2) : t;
    }

    // The curve (13208-13211): EqCurveControl (Controls/EqCurveControl.cs),
    // 190 tall and 8 over the grid under it, with its tooltip. It draws, on
    // a dark ground, the grid of frequencies and of 12 dB steps with their
    // numbers, the response of the bands as a line of the look's curve
    // color, and a handle at each band, hollow while the band is off (178-
    // 235). A drag of a handle moves the band's frequency, and its gain for
    // the types that have one (283-294), and the wheel over a handle widens
    // or narrows it, Q times or over 1.15 (322-330). Frequency runs from 20
    // to 20000 on a log scale and gain from -24 to 24 dB (32-34, 159-174).
    // The box writes each change as PadForge's setters take it, so a
    // dragged handle and a wheeled Q are drawn from what the page sent
    // until the box's own values have come back (the kit's settle). Low
    // frequencies stay on the left whatever the reading order (102-105).
    // It takes the focus as a press on a handle gives it (270-281), and
    // from the keyboard, which draws the look's ring (App.xaml 1537-1553,
    // pad-lights.css).
    var EQ_MIN_HZ = 20, EQ_TOP_HZ = 20000, EQ_MAX_DB = 24, EQ_HANDLE_R = 6, EQ_CURVE_HEIGHT = 190;
    var EQ_GRID_HZ = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

    function eqCurve(src, pad) {
        var host = h("div", "eq-curve-host");
        host.tabIndex = 0;
        host.title = SW.Pad_Audio_EqCurve_Tooltip;
        keyboardRing(src, host);
        var root = svg("svg", { "class": "eq-curve", height: EQ_CURVE_HEIGHT, dir: "ltr", "aria-hidden": "true" }, host);
        var width = 0, drag = null, captured = false, hover = null, sizes = {};
        // What the page sent and the box has not yet answered: by band id,
        // { FrequencyHz, GainDb, Q }.
        var pending = {};
        function bandsNow() {
            return list(pad.EqBands).filter(function (b) { return b && typeof b === "object"; });
        }
        // The same band, by the id the box gave it.
        function same(a, b) { return !!a && !!b && a.$id === b.$id; }
        function listed(b) { return bandsNow().some(function (x) { return same(x, b); }); }
        function valueOf(b, prop) {
            var p = pending[b.$id];
            return p && p[prop] !== undefined ? p[prop] : b[prop];
        }
        function asBand(b) {
            return {
                Enabled: b.Enabled === true, Type: b.Type, FrequencyHz: valueOf(b, "FrequencyHz"),
                GainDb: valueOf(b, "GainDb"), Q: valueOf(b, "Q")
            };
        }
        var logMin = Math.log10(EQ_MIN_HZ), logSpan = Math.log10(EQ_TOP_HZ) - Math.log10(EQ_MIN_HZ);
        function xOf(hz) { return (Math.log10(clamp(hz, EQ_MIN_HZ, EQ_TOP_HZ)) - logMin) / logSpan * width; }
        function hzOf(x) { return Math.pow(10, logMin + clamp(x / Math.max(1, width), 0, 1) * logSpan); }
        function yOf(db) { return (0.5 - clamp(db, -EQ_MAX_DB, EQ_MAX_DB) / (2 * EQ_MAX_DB)) * EQ_CURVE_HEIGHT; }
        function dbOf(y) { return (0.5 - clamp(y / Math.max(1, EQ_CURVE_HEIGHT), 0, 1)) * 2 * EQ_MAX_DB; }
        function gainForHandle(b) {
            var one = asBand(b);
            if (EQ_GAIN_TYPES.indexOf(one.Type) >= 0) return Math.fround(one.GainDb);
            return eqMagnitudeDb([one], Math.fround(one.FrequencyHz));
        }
        // A label 12 high in the body face, placed by its top left as
        // DrawText places it, its width and height measured once a width.
        function label(words, place) {
            var t = svg("text", { "class": "eq-label" }, root);
            t.textContent = words;
            var size = sizes[words];
            if (!size) {
                var box = t.getBBox();
                size = sizes[words] = { w: t.getComputedTextLength(), h: box.height };
            }
            var at = place(size);
            if (!at) return void t.remove();
            t.setAttribute("x", at[0]);
            t.setAttribute("y", at[1]);
        }
        function draw() {
            root.textContent = "";
            var w = width, hgt = EQ_CURVE_HEIGHT;
            if (w <= 1) return;
            svg("rect", { x: 0, y: 0, width: w, height: hgt, "class": "eq-ground" }, root);
            // The last label stands before its line, the curve's edge, so a
            // narrow curve has no room for it beside the one of 10 kHz (204-217).
            var taken = -Infinity;
            EQ_GRID_HZ.forEach(function (hz) {
                var x = roundEven(xOf(hz)) + 0.5;
                svg("line", { x1: x, y1: 0, x2: x, y2: hgt, "class": "eq-grid" }, root);
                var words = hz >= 1000 ? tenths(hz / 1000) + "k" : String(hz);
                label(words, function (size) {
                    var left = Math.min(x + 3, w - size.w - 3);
                    if (left < taken + 4) return null;
                    taken = left + size.w;
                    return [left, hgt - size.h - 1];
                });
            });
            for (var db = -EQ_MAX_DB; db <= EQ_MAX_DB; db += 12) {
                var y = roundEven(yOf(db)) + 0.5;
                svg("line", { x1: 0, y1: y, x2: w, y2: y, "class": Math.abs(db) < 0.01 ? "eq-zero" : "eq-grid" }, root);
                if (Math.abs(db) > 0.01) label((db > 0 ? "+" : "") + String(db), function () { return [3, y + 1]; });
            }
            var bands = bandsNow();
            if (!bands.length) return;
            var shaped = bands.map(asBand);
            var steps = Math.max(64, Math.floor(w)), d = [];
            for (var i = 0; i <= steps; i++) {
                var px = i * w / steps;
                d.push((i ? "L" : "M") + px.toFixed(2) + "," + yOf(eqMagnitudeDb(shaped, hzOf(px))).toFixed(2));
            }
            // The look's curve colors (ThemeLook.cs 60-61), read through the
            // sheet so a new look reaches them at once.
            svg("path", { d: d.join(" "), "class": "eq-line", style: "stroke: var(--EmberCurveColor)" }, root);
            bands.forEach(function (b) {
                var hot = same(b, hover) || same(b, drag);
                var fill = b.Enabled !== true ? "none" : hot ? "var(--EmberCurveHotColor)" : "var(--EmberCurveColor)";
                svg("circle", {
                    cx: xOf(Math.fround(valueOf(b, "FrequencyHz"))), cy: yOf(gainForHandle(b)), r: EQ_HANDLE_R,
                    style: "fill: " + fill, "class": "eq-handle"
                }, root);
            });
        }
        function redraw() { src.frame(draw); }
        // The handle nearest the point, within 15 of it (HitTest, 256-268).
        function hitTest(x, y) {
            var best = null, bestD = EQ_HANDLE_R * 2.5;
            bandsNow().forEach(function (b) {
                var dx = x - xOf(Math.fround(valueOf(b, "FrequencyHz"))), dy = y - yOf(gainForHandle(b));
                var dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < bestD) { bestD = dist; best = b; }
            });
            return best;
        }
        function at(e) {
            var r = root.getBoundingClientRect();
            return [e.clientX - r.left, e.clientY - r.top];
        }
        // A write of the page's, drawn at once and sent in the next frame,
        // the latest of each member alone.
        var sends = {};
        function write(b, prop, value) {
            var p = pending[b.$id] || (pending[b.$id] = {});
            p[prop] = value;
            sends[b.$id + " " + prop] = [b, prop, value];
            src.frame(flush);
            redraw();
        }
        function flush() {
            var now = sends;
            sends = {};
            Object.keys(now).forEach(function (k) {
                var s = now[k];
                src.set(s[0], s[1], s[2]);
                src.settle(s[0], s[1], function () {
                    var p = pending[s[0].$id];
                    if (p && p[s[1]] === s[2] && !(same(s[0], drag) && captured)) delete p[s[1]];
                    redraw();
                });
            });
        }
        root.addEventListener("pointerdown", function (e) {
            if (e.button !== 0) return;
            var p = at(e);
            drag = hitTest(p[0], p[1]);
            if (drag) {
                root.setPointerCapture(e.pointerId);
                captured = true;
                host.focus({ preventScroll: true });
            }
            redraw();
        });
        // A press takes the focus only on a handle, as above, and selects
        // none of the numbers.
        root.addEventListener("mousedown", function (e) { e.preventDefault(); });
        root.addEventListener("pointermove", function (e) {
            var p = at(e);
            if (drag && captured) {
                write(drag, "FrequencyHz", Math.fround(hzOf(p[0])));
                if (EQ_GAIN_TYPES.indexOf(drag.Type) >= 0) write(drag, "GainDb", Math.fround(dbOf(p[1])));
                return;
            }
            var hit = hitTest(p[0], p[1]);
            if (!same(hit, hover) && (hit || hover)) {
                hover = hit;
                root.style.cursor = hit ? "move" : "";
                redraw();
            }
        });
        function release() {
            var was = drag;
            drag = null;
            captured = false;
            if (was) Object.keys(pending[was.$id] || {}).forEach(function (prop) {
                src.settle(was, prop, function () {
                    var p = pending[was.$id];
                    if (p && p[prop] !== undefined && !same(was, drag)) delete p[prop];
                    redraw();
                });
            });
            redraw();
        }
        root.addEventListener("pointerup", function (e) {
            if (e.button !== 0) return;
            if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
            release();
        });
        // A drag the browser ends lets the handle go, as its release does.
        root.addEventListener("lostpointercapture", function () {
            captured = false;
            if (drag) release();
        });
        root.addEventListener("pointerleave", function () {
            if (captured) return;
            hover = null;
            root.style.cursor = "";
            redraw();
        });
        root.addEventListener("wheel", function (e) {
            if (!e.deltaY) return;
            var p = at(e), b = hitTest(p[0], p[1]);
            if (!b) return;
            e.preventDefault();
            var f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
            write(b, "Q", Math.fround(clamp(Math.fround(valueOf(b, "Q")) * f, 0.05, 20)));
        }, { passive: false });

        var inner = null;
        function watchBands() {
            if (inner) inner.close();
            inner = new Source();
            bandsNow().forEach(function (b) {
                inner.watch(b, ["Enabled", "Type", "FrequencyHz", "GainDb", "Q"], redraw);
            });
            if (hover && !listed(hover)) hover = null;
            if (drag && !listed(drag)) { drag = null; captured = false; }
            redraw();
        }
        watchBands();
        src.watch(pad, "EqBands", watchBands);
        src.offs.push(function () { if (inner) inner.close(); });
        var sizer = new ResizeObserver(function (entries) {
            width = entries[0].contentRect.width;
            sizes = {};
            redraw();
        });
        sizer.observe(root);
        src.offs.push(function () { sizer.disconnect(); });
        return host;
    }

    // The grid's six columns, the header's and each row's alike: 78, 150,
    // 108, 100, 102 and the rest.
    function eqGrid(cls) { return h("div", "eq-grid-row" + (cls ? " " + cls : "")); }

    // A field of a band with its name over it (EqFieldName), which shows
    // where a band takes two lines. Remove Band has an empty one, as high as
    // the names beside it.
    function eqCell(row, name, part) {
        var cell = el("div", "eq-cell", null, row), over = el("div", "eq-field-name", name || "\u00A0", cell);
        if (!name) over.setAttribute("aria-hidden", "true");
        cell.appendChild(part);
    }

    // A box and its reset in a column (13269-13295): the reset docked at the
    // right, the box filling the rest and taking Tab first (TabIndex 0,
    // KeyboardNavigation.TabNavigation Local), 6 before the next column.
    // The box is the part with the eq-fill class, which the shared
    // ComboBox's box takes from its select.
    function eqDock(part, reset) {
        var dock = h("div", "eq-dock");
        dock.appendChild(part);
        dock.appendChild(reset);
        return dock;
    }

    // WPF-UI's CheckBox with no words, named Enabled for a screen reader
    // (13262), the shared one (controls/controls.js).
    function bandCheck(src, band) {
        var lab = h("label", "ui-check");
        lab.setAttribute("data-ui", "CheckBox");
        var input = el("input", null, null, lab);
        input.type = "checkbox";
        input.setAttribute("aria-label", SW.Common_Enabled);
        function shown(v) {
            input.checked = v === true;
            if (UI && UI.refresh) UI.refresh(input);
        }
        shown(band.Enabled);
        input.addEventListener("change", function () {
            src.set(band, "Enabled", input.checked);
            src.settle(band, "Enabled", shown);
        });
        src.watch(band, "Enabled", shown);
        return lab;
    }

    // A band's row (13246-13302): On with its reset in a SettingRow 44
    // tall, then Type, Frequency, Gain and Q, each with its reset, which
    // runs the band's ResetSettingCommand for its member
    // (SettingResetCommands.cs 1333-1380), and Remove Band, which runs the
    // pad's RemoveEqBandCommand with the band (PadViewModel.AudioDsp.cs
    // 78-86). Each box writes as it loses the focus, and the band's setter
    // holds Frequency to 10 to 21600, Gain to -30 to 30 and Q to 0.05 to 20
    // (331-357). The boxes show Frequency and Gain as "0.##" and Q as
    // "0.###".
    function bandRow(src, pad, band) {
        var row = eqGrid("eq-band");
        eqCell(row, SW.Pad_Audio_EqCol_On, settingRow({ minHeight: 44 }).add(
            bandCheck(src, band),
            settingReset(src, band, "ResetSettingCommand", SW.Common_Enabled, "Enabled")));
        var type = comboBox(src, band, "Type", EQ_TYPES, {});
        type.classList.add("eq-fill");
        eqCell(row, SW.Pad_Audio_EqCol_Type, eqDock(type, settingReset(src, band, "ResetSettingCommand", SW.Pad_Audio_EqCol_Type, "Type")));
        [["FrequencyHz", SW.Pad_AT_Frequency, 2, SW.Pad_Audio_EqCol_Freq], ["GainDb", SW.Pad_Audio_EqCol_Gain, 2], ["Q", SW.Pad_Audio_EqCol_Q, 3]].forEach(function (c) {
            var box = valueEdit(src, band, c[0], { box: "text-box", cls: "eq-fill", format: function (v) { return floatText(v, c[2]); } });
            eqCell(row, c[3] || c[1], eqDock(box, settingReset(src, band, "ResetSettingCommand", c[1], c[0])));
        });
        var remove = h("button", "ui-button eq-remove");
        remove.type = "button";
        remove.title = SW.Pad_Audio_EqRemove;
        remove.setAttribute("aria-label", SW.Pad_Audio_EqRemove);
        var glyph = el("i", null, null, remove);
        glyph.setAttribute("data-ui", "DecorativeSymbolIcon");
        glyph.setAttribute("data-symbol", "Delete24");
        eqCell(row, null, commandButton(src, remove, pad, "RemoveEqBandCommand", band));
        return row;
    }

    // The rows (13243-13305), one for each band in EqBands, in its order. A
    // band that stays keeps its row, as an ItemsControl keeps an item's
    // container, so a box being typed in keeps what it holds while another
    // band comes or goes. Each row's watches end with the row.
    function bandRows(src, pad) {
        var box = h("div", "eq-bands");
        var rows = {};
        function sync() {
            var bands = list(pad.EqBands).filter(function (b) { return b && typeof b === "object"; });
            var keep = {};
            bands.forEach(function (b) { keep[b.$id] = true; });
            Object.keys(rows).forEach(function (id) {
                if (keep[id]) return;
                rows[id].src.close();
                if (rows[id].row.parentNode) rows[id].row.parentNode.removeChild(rows[id].row);
                delete rows[id];
            });
            bands.forEach(function (b, i) {
                var r = rows[b.$id];
                var made = !r;
                if (made) {
                    var own = new Source();
                    r = rows[b.$id] = { src: own, row: bandRow(own, pad, b) };
                }
                if (box.children[i] !== r.row) box.insertBefore(r.row, box.children[i] || null);
                // The section's upgrade draws the rows it finds. A row made
                // after it is drawn here.
                if (made && box.isConnected && UI && UI.upgrade) UI.upgrade(r.row);
            });
        }
        sync();
        src.watch(pad, "EqBands", sync);
        src.offs.push(function () {
            Object.keys(rows).forEach(function (id) { rows[id].src.close(); });
            rows = {};
        });
        return box;
    }

    // Import from File (13313-13315): the computer's own file picker, which
    // offers AutoEq's text files first and every file after them, as the
    // dialog's filter does (FileDialog_AutoEqFilter, Strings.resx 3639),
    // then the file to the box at /transfer/ marked for an open dialog, and
    // its token to ImportAutoEqFile, which runs PadForge's command with the
    // file as the dialog's pick (model/PageRoot.AudioFolds.cs). WPF's file
    // dialog holds the window until it closes, so a second press waits for
    // the first file to reach the box.
    function importFromFile(src, pad, state) {
        if (state.uploading || !src.has(pad, "ImportAutoEqFile")) return;
        var input = h("input");
        input.type = "file";
        input.accept = ".txt";
        input.addEventListener("change", function () {
            var file = input.files && input.files[0];
            if (!file || src.closed) return;
            state.uploading = true;
            global.BoxShell.postFiles([file], { title: SW.Pad_Audio_EqImportFile }).then(function (tokens) {
                state.uploading = false;
                if (tokens.length) src.invoke(pad, "ImportAutoEqFile", { token: tokens[0] });
            });
        });
        input.click();
    }

    // Import from Clipboard (13316-13318): PadForge's command reads the
    // clipboard (PadViewModel.AudioDsp.cs 213-232), which on the box is the
    // box's own, so this computer's text goes there first (importText). A
    // browser gives a page its computer's clipboard over https alone, and
    // the box's page is on http. There, and where the browser refuses the
    // read, a window takes the paste (askForText).
    function importFromClipboard(src, pad) {
        var clip = global.navigator.clipboard;
        function ask() { askForText(src, pad); }
        if (!global.isSecureContext || !clip || !clip.readText) ask();
        else clip.readText().then(function (text) { importText(src, pad, text); }, ask);
    }

    // The text on the box's clipboard (SetClipboardText), and the import. A
    // text that does not reach the box imports nothing, and a notice says so
    // (shell/shell.js, postText).
    function importText(src, pad, text) {
        var md = src.model(), root = md ? md.root() : null;
        global.BoxShell.postText(text, SW.Pad_Audio_EqImport).then(function (token) {
            if (!token || !src.has(root, "SetClipboardText") || !src.has(pad, "ImportAutoEqCommand")) return;
            src.invoke(root, "SetClipboardText", { token: token });
            src.invoke(pad, "ImportAutoEqCommand");
        });
    }

    // The window that takes the paste, drawn as the SDL mapping dialog's row
    // box is (pages/devices-sdl.js), and named by the button that opens it.
    // The box's connection made again ends the page's Source, and the window
    // goes with it.
    var asked = null;
    function askForText(src, pad) {
        var Win = global.BoxDialogWindow;
        if (asked || !Win) return;
        var v = asked = Win.view({}, document.activeElement);
        function close() {
            if (asked !== v) return;
            asked = null;
            Win.unmount(v, true);
        }
        v.cancel = close;
        src.offs.push(close);
        Win.frame(v, SW.Pad_Audio_EqImport, { id: "eq-paste", wide: true, cls: "sdl-dialog" });
        Win.subtitle(v, "");
        var box = keyboardRing(v.src, h("textarea", "text-box sdl-rowbox"));
        box.rows = 9;
        box.spellcheck = false;
        box.setAttribute("autocomplete", "off");
        box.setAttribute("autocapitalize", "off");
        box.setAttribute("data-accepts-return", "");
        box.setAttribute("aria-label", SW.Common_Paste);
        box.placeholder = SW.Common_Paste;
        v.body.appendChild(box);
        var no = h("button", "ui-button pr-dlg-button", SW.Common_Cancel);
        no.type = "button";
        no.addEventListener("click", close);
        var yes = h("button", "ui-button ember-primary pr-dlg-button", SW.Import_Confirm);
        yes.type = "button";
        yes.disabled = true;
        box.addEventListener("input", function () { yes.disabled = box.value.trim() === ""; });
        yes.addEventListener("click", function () {
            var text = box.value;
            close();
            importText(src, pad, text);
        });
        v.foot.appendChild(no);
        v.foot.appendChild(yes);
        Win.mount(v);
        Win.run(v);
        box.focus({ preventScroll: true });
    }

    var EQ_PAD_MEMBERS = ["EqBands", "EqImportStatus", "HasEqImportStatus"];
    var EQ_CONFIG_MEMBERS = ["EqEnabled", "EqPreampDb"];

    // The line: F404 at 18, for which DataBarVertical24 stands in at 20.89
    // (F404 inks 0.875 by 0.875 of its em, DataBarVertical24 0.728 by
    // 0.754 of its box). Its switch and reset stand on the line, open or
    // closed (13185-13194). Its icon lights while the EQ is on (IsOn), and
    // the line opens only then (CanOpen), its settings shown then too
    // (13196). The reset turns the EQ off, sets the preamp to 0 and clears
    // the bands (PadViewModel.AudioDsp.cs 259-268). Under the line: Preamp,
    // a double in dB from -30 to 12 on DzSlider's tenths, its box "0.#"
    // (DeviceSlotConfig.cs 448-456, reset to 0, 254-257), the curve, the
    // grid's head and its rows, the buttons, the last import's words in the
    // secondary color while there are any, and the steps to an AutoEq
    // profile in the tertiary color, 620 wide at the most. Null where the
    // box has not sent the members it binds.
    function eqLine(src, o) {
        var cfg = o.of, pad = o.by, names = namesOf(o, EQ_CONFIG_MEMBERS);
        if (!sentAll(pad, EQ_PAD_MEMBERS) || !sentAll(cfg, names)) return null;
        var sw = h("span", "fold-switch");
        sw.appendChild(switchCheck(src, cfg, names[0], SW.Pad_Audio_Eq, o.eqTip));
        sw.appendChild(resetButton(src, pad, "ResetEqCommand", SW.Pad_Audio_Reset_Eq));
        var line = foldCard(src, {
            key: o.key + "Eq", header: SW.Pad_Audio_Eq, hint: SW.Pad_AudioEq_FoldHint,
            description: o.eqTip, symbol: "DataBarVertical24", size: 20.89, sw: sw
        });
        var body = el("div", "eq-body", null, line.body);
        body.appendChild(realRow(src, {
            obj: cfg, prop: names[1], label: SW.Pad_Audio_EqPreamp, labelTip: SW.Pad_Audio_EqPreamp_Tooltip,
            min: -30, max: 12, tick: 0.1, format: tenths, unit: "dB", resetObj: pad, command: "ResetEqPreampCommand",
            tip: SW.Pad_Audio_Reset_EqPreamp
        }));
        body.appendChild(eqCurve(src, pad));
        var head = eqGrid("eq-head");
        [SW.Pad_Audio_EqCol_On, SW.Pad_Audio_EqCol_Type, SW.Pad_Audio_EqCol_Freq, SW.Pad_Audio_EqCol_Gain, SW.Pad_Audio_EqCol_Q].forEach(function (w) {
            el("span", "eq-col-head", w, head);
        });
        body.appendChild(head);
        body.appendChild(bandRows(src, pad));

        // The buttons (13306-13321): Add Band, Import from File..., Import
        // from Clipboard and Clear, padded 10 by 4, 6 apart.
        var buttons = el("div", "eq-buttons", null, body);
        buttons.appendChild(plainButton(src, null, SW.Pad_Audio_EqAdd, null, pad, "AddEqBandCommand"));
        var state = { uploading: false };
        var fromFile = h("button", "ui-button audio-test-button", SW.Pad_Audio_EqImportFile);
        fromFile.type = "button";
        fromFile.title = SW.Pad_Audio_EqImportFile_Tooltip;
        function fileOn() { fromFile.disabled = !src.has(pad, "ImportAutoEqFile"); }
        fileOn();
        fromFile.addEventListener("click", function () { importFromFile(src, pad, state); });
        buttons.appendChild(fromFile);
        var fromClip = h("button", "ui-button audio-test-button", SW.Pad_Audio_EqImport);
        fromClip.type = "button";
        fromClip.title = SW.Pad_Audio_EqImport_Tooltip;
        fromClip.disabled = !src.has(pad, "ImportAutoEqCommand");
        fromClip.addEventListener("click", function () { importFromClipboard(src, pad); });
        buttons.appendChild(fromClip);
        buttons.appendChild(plainButton(src, null, SW.Pad_Audio_EqClear, null, pad, "ClearEqBandsCommand"));

        // The last import's words (13327-13329), shown while there are any.
        var status = el("div", "eq-status", null, body);
        function statusShown() {
            status.textContent = typeof pad.EqImportStatus === "string" ? pad.EqImportStatus : "";
            show(status, pad.HasEqImportStatus === true);
        }
        statusShown();
        src.watch(pad, ["EqImportStatus", "HasEqImportStatus"], statusShown);
        el("div", "eq-how-to", SW.Pad_Audio_EqHowTo, body);

        function on(v) {
            var yes = v === true;
            line.setOn(yes);
            line.setAttribute("data-can-open", yes ? "true" : "false");
            show(body, yes);
            if (UI && UI.refresh) UI.refresh(line);
        }
        on(cfg[names[0]]);
        src.watch(cfg, names[0], on);
        return line;
    }

    // The Limiter line (13339-13366): EC48 at 18, for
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
    var LIMITER_MEMBERS = ["LimiterEnabled", "LimiterCeiling"];

    function limiterLine(src, o) {
        var cfg = o.of, pad = o.by, names = namesOf(o, LIMITER_MEMBERS);
        if (!sentAll(cfg, names)) return null;
        var sw = h("span", "fold-switch");
        sw.appendChild(switchCheck(src, cfg, names[0], SW.Pad_Audio_Limiter, o.limiterTip));
        sw.appendChild(resetButton(src, pad, "ResetLimiterCommand", SW.Pad_Audio_Reset_Limiter));
        var line = foldCard(src, {
            key: o.key + "Limiter", header: SW.Pad_Audio_Limiter, description: o.limiterTip,
            symbol: "TopSpeed24", size: 16.51, sw: sw
        });
        var ceiling = wholeRow(src, {
            obj: cfg, prop: names[1], label: SW.Pad_Audio_LimiterCeiling,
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
        on(cfg[names[0]]);
        src.watch(cfg, names[0], on);
        return line;
    }

    // The Sound Macros line (13367-13400), for every device the group shows
    // for: EC4F at 18, for which MusicNote124 stands in at 18.55 (EC4F inks
    // 0.688 by 1.0 of its em, MusicNote124 0.667 by 0.834 of its box).
    // Closed, it shows how many of the pad's macros play a sound
    // (SoundMacros.Count). Under it stands New Sound Macro, a Button padded
    // 14 by 0 at the left, 4 under the line and 8 over what follows, which
    // runs AddSoundMacroCommand. That makes a macro named Sound Macro and
    // the next number, holding one Play Sound step, and opens it picked
    // under Macros & Menus (PadViewModel.cs 7360-7380). While there are no
    // sound macros, a line says so (HasNoSoundMacros, CardDescription).
    // Each sound macro has a Button as wide as the line, its words at the
    // left, padded 8 by 5 and 4 over the next, holding EC4F at 13, the
    // macro's name in SemiBold and its sound files 10 after in the tertiary
    // color at 12. A press runs SoundMacroRow_Click with the macro, which
    // opens it under Macros & Menus (model/PageRoot.AudioFolds.cs). The
    // list is PadViewModel's, made again whenever a macro or a step's type
    // changes (7230-7284). Null where the box has not sent the members it
    // binds.
    var MACROS_MEMBERS = ["SoundMacros", "HasNoSoundMacros"];

    function soundMacrosLine(src, pad) {
        if (!sentAll(pad, MACROS_MEMBERS)) return null;
        var line = foldCard(src, {
            key: "Pad.Sound.Macros", header: SW.Pad_Audio_Macros_Header, description: SW.Pad_Audio_Macros_Desc,
            symbol: "MusicNote124", size: 18.55
        });
        var body = line.body;
        var add = h("button", "ui-button sound-macro-new", SW.Pad_Audio_NewSoundMacro);
        add.type = "button";
        body.appendChild(commandButton(src, add, pad, "AddSoundMacroCommand"));
        var none = el("div", "card-description", SW.Pad_Audio_NoSoundMacros, body);
        var rows = el("div", "sound-macro-rows", null, body);
        var inner = null;
        function macros() { return list(pad.SoundMacros).filter(function (m) { return m && typeof m === "object"; }); }
        function row(macro) {
            var b = h("button", "ui-button sound-macro-row");
            b.type = "button";
            b.title = SW.Pad_Audio_OpenMacro_Tooltip;
            var glyph = el("i", "sound-macro-glyph", null, b);
            glyph.setAttribute("data-ui", "SymbolIcon");
            glyph.setAttribute("data-symbol", "MusicNote124");
            glyph.setAttribute("data-size", "13.4");
            var name = el("span", "sound-macro-name", null, b);
            var files = el("span", "sound-macro-files", null, b);
            function words() {
                name.textContent = macro.Name == null ? "" : String(macro.Name);
                files.textContent = macro.SoundFilesSummary == null ? "" : String(macro.SoundFilesSummary);
            }
            words();
            inner.watch(macro, ["Name", "SoundFilesSummary"], words);
            // No change is raised for the files (MacroItem.cs 1922-1935), so
            // the box is asked to read them as the row is made, where WPF
            // reads them.
            inner.reread(macro, "SoundFilesSummary");
            function on() { b.disabled = !src.has(pad, "SoundMacroRow_Click"); }
            on();
            b.addEventListener("click", function () {
                if (src.has(pad, "SoundMacroRow_Click")) src.invoke(pad, "SoundMacroRow_Click", macro);
            });
            return b;
        }
        function fill() {
            if (inner) inner.close();
            inner = new Source();
            rows.textContent = "";
            var all = macros();
            all.forEach(function (m) { rows.appendChild(row(m)); });
            line.setSummary(String(all.length));
            show(none, pad.HasNoSoundMacros === true);
            if (rows.isConnected && UI && UI.upgrade) UI.upgrade(rows);
        }
        fill();
        src.watch(pad, ["SoundMacros", "HasNoSoundMacros"], fill);
        src.offs.push(function () { if (inner) inner.close(); });
        return line;
    }

    // The Sound Packages line (13401-13438), for every device the group
    // shows for: E8B7 at 18, for which Folder24 stands in at 21.00 (E8B7
    // inks 1.0 by 0.875 of its em, Folder24 0.832 by 0.750 of its box).
    // Its body is the kit's (pad-kit.js, packageBody) over the root's
    // SoundPackages: Add Package... takes PadForge's sound packages first
    // (FileDialog_SoundPackageFilter_Format, Strings.resx 3637) and Create
    // Package... its audio files (FileDialog_AudioFilter, 3636), and a row's
    // glyph is E8D6 at 13, for which MusicNote224 stands in at 14.89 (E8D6
    // inks 0.812 by 0.993, MusicNote224 0.710 by 0.833). The list is named
    // Sound Packages for a screen reader (13422). The description's last
    // sentence, which tells the user to keep packages next to PadForge.exe
    // to stay portable (Strings.resx 4399), is left out: the box keeps
    // every package beside its own program itself
    // (model/PageRoot.Packages.cs).
    function soundPackagesLine(src) {
        var line = foldCard(src, {
            key: "Pad.Sound.Packages", header: SW.Pad_Audio_Packages_Header, hint: SW.Pad_SoundPackages_FoldHint,
            description: BoxWords.withoutSentence(SW.Pad_Audio_Packages_Desc, "PadForge.exe"), symbol: "Folder24", size: 21
        });
        line.body.appendChild(K.packageBody(src, {
            type: "PadForge.Common.SoundPackageManager+PackageRef",
            member: "SoundPackages", add: "PackageAdd_Click", create: "PackageCreate_Click", remove: "PackageRemove_Click",
            addAccept: ".pfsounds", createAccept: ".wav,.mp3,.m4a,.aac,.wma,.flac,.ogg",
            words: {
                add: SW.Pad_Audio_Packages_Add, addTip: SW.Pad_Audio_Packages_Add_Tooltip,
                create: SW.Pad_Audio_Packages_Create, createTip: SW.Pad_Audio_Packages_Create_Tooltip,
                remove: SW.Common_Remove, removeTip: SW.Pad_Audio_Packages_Remove_Tooltip,
                empty: SW.Pad_Audio_Packages_Empty, label: SW.Pad_Audio_Packages_Header
            },
            symbol: "MusicNote224", size: 14.89
        }));
        return line;
    }

    // The tray with the folds the page draws, in the markup's order.
    function soundTray(src, pad, cfg) {
        var tray = foldTray(), o = padSound(pad, cfg);
        tray.classList.add("sound-lines");
        [crossfeedLine, eqLine, limiterLine].map(function (make) {
            var line = make(src, o);
            return line && gated(src, pad, "SelectedDeviceHasDspChain", line);
        }).concat(soundMacrosLine(src, pad), soundPackagesLine(src)).forEach(function (line) {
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

    global.BoxPadAudio = { group: audioGroup, crossfeedLine: crossfeedLine, eqLine: eqLine, limiterLine: limiterLine };
})(window);
