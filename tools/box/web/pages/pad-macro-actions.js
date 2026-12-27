// The "Do" part of the macro editor in section 5 of the controller page:
// PadForge's Views/PadPage.xaml 14243-16203 (bb59658c8), a macro's numbered
// actions and the editor of the one picked, with the code behind its list
// (Views/PadPage.xaml.cs 6864-6992).
//
// The page decides nothing about an action. The box runs PadForge's
// MacroItem and MacroAction (ViewModels/MacroItem.cs), and a step's words,
// which of its fields show and the choices of its pickers are their
// members as the box sends them: DisplayText (6594-6789), the Is*Type
// flags (3118-3577), the lists each action carries under PadForge's names
// (ButtonOptions, VirtualKeyChoices and the others), the pad's
// SwitchLayerChoices, and the two static catalogs the box sends on the
// root, MacroTypeCatalog (MacroTypeCatalog.cs) and TriggerEffectCatalog
// (TriggerEffectCatalog.cs). A picker whose choices the markup lists as
// ComboBoxItems lists them here, in the markup's order and words. A field
// shows once the box sends its members.
//
// BoxMacroActions.mount(host, macro, pad) builds the Do part in host for
// macro, the picked MacroItem's graph object, and returns { unmount }.
// unmount takes away the part's element and every listener and timer it
// added, on the page and on the model, and may be called more than once.
// pages/pad-macros.js mounts it in the macro editor, inside the section's
// root, whose CSS shapes the rows (PadPage.xaml 13463-13480).
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI, K = global.BoxPadKit, KL = global.BoxKeyLights;
    var h = S.h, el = K.el, svg = K.svg;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var SW = BoxWords({
        Common_Remove: "Remove", // 66
        Common_Duplicate: "Duplicate", // 73
        Common_Stop: "Stop", // 105
        Common_Record: "Record", // 107
        Common_Clear: "Clear", // 109
        Common_Ms: "ms", // 121
        Macro_Dreamcast_Pictures: "Pictures", // 4855
        Macro_Dreamcast_AddPicture: "Add Picture" + String.fromCharCode(0x2026), // 4856
        Macro_Dreamcast_RemoveTooltip: "Remove Picture", // 4857
        Macro_Dreamcast_FrameTime: "Frame Time", // 4858
        Macro_Dreamcast_Repeat: "Repeat Count", // 4859
        MacroAction_ShowDreamcastScreen_Hint: "Each picture shows for a second at least. PadForge sends the adapter one " +
            "picture a second at most, since the adapter stores every picture it is sent in its own memory. Pictures " +
            "are 48 by 32 black and white pixels from a BMP or PNG, a VMU Animator .lcd file or a Dreamcast .vms icon.", // 4854
        MacroAction_ShowKeyboardScreen_Hint: "Pictures are fitted to the screen: 160 by 43 black and white pixels on a " +
            "monochrome screen, 320 by 240 on the G19" + String.fromCharCode(0x2019) + "s, and 480 by 320 for Arx Control " +
            "and the S.T.R.I.K.E. 7. A Screen Overlay keeps each picture" + String.fromCharCode(0x2019) + "s own shape, up " +
            "to 800 pixels on its longer side. A tenth of a second is the shortest frame time. A repeat count of 0 keeps " +
            "playing until another Show Keyboard Screen or Keyboard Screen Mode macro.", // 6104
        DreamcastScreen_PictureFilter: "Pictures (*.png, *.bmp, *.lcd, *.vms)|*.png;*.bmp;*.lcd;*.vms|All Files (*.*)|*.*", // 1621
        KeyboardScreen_PictureFilter: "Pictures (*.png, *.jpg, *.bmp, *.gif)|*.png;*.jpg;*.jpeg;*.bmp;*.gif|All Files (*.*)|*.*", // 6089
        Profiles_ShortcutMode_Next: "Next Profile", // 315
        Profiles_ShortcutMode_Previous: "Previous Profile", // 316
        Profiles_ShortcutMode_Specific: "Specific Profile", // 317
        Profiles_ShortcutMode_ToggleVCsDisabled: "Turn Virtual Controllers On or Off", // 319
        Settings_RecordProblem_SaveLastMinute: "Save the Last 60 Seconds", // 1353
        MacroAction_DisconnectController_Tooltip: "Drops the controller’s Bluetooth link so it goes to sleep. Bluetooth connections only.", // 1547
        MacroDisconnect_Target_Label: "Target", // 1549
        MacroDisconnect_TriggeringDevice: "Triggering Device", // 1550
        MacroDisconnect_SpecificDevice: "Specific Device", // 1551
        MacroDisconnect_SlotDevices: "All Devices on This Slot", // 1552
        MacroDisconnect_AllDevices: "All Bluetooth Devices", // 1553
        MacroDisconnect_Device_Label: "Device", // 1554
        MacroDisconnect_Caveat: "Bluetooth only. The controller sleeps once the link drops.", // 1555
        MacroAction_TextBlock_Tooltip: "Types the text as keystrokes when the macro runs. Any characters work, including accents, CJK, and emoji. Newlines press Enter. Pasted tab characters press Tab (typing Tab here moves to the next field). Use Key Press for key combos.", // 1565
        MacroAction_TextBlock_Text: "Text", // 1568
        MacroAction_TextBlock_Delay: "Delay Between Letters", // 1569
        MacroAction_TextBlock_Delay_Tooltip: "Milliseconds between typed characters, up to 1000. 0 types the whole text at once.", // 1570
        DreamcastScreen_Mode_Label: "Show", // 1603
        DreamcastScreen_Mode_ProfileName: "Profile Name", // 1605
        DreamcastScreen_Mode_ProfileNumber: "Profile Number", // 1606
        DreamcastScreen_Mode_ProfilePicture: "Profile Picture", // 1607
        DreamcastScreen_Mode_Clock: "Clock", // 1608
        DreamcastScreen_Mode_PlayTime: "Play Time", // 1609
        DreamcastScreen_Mode_Picture: "Chosen Picture", // 1610
        Pad_Lighting_RemoveColor: "Remove this color from the palette", // 2074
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
        Pad_Lighting_Mode_InputReactive: "Input Reactive: Random Color per Press", // 2127
        Pad_Lighting_Mode_InputReactiveCycle: "Input Reactive: Cycle Through Palette", // 2128
        Pad_Lighting_Mode_InputReactiveFixed: "Input Reactive: Single Color per Press", // 2129
        Pad_Lighting_AddColor: "Add Color", // 2183
        Pad_Lighting_KeyColors_Others: "Other Lights", // 2196
        Pad_Lighting_KeyColors_Others_Off: "Off", // 2200
        Pad_Lighting_KeyColors_Others_Color: "One Color", // 2201
        Pad_Lighting_KeyColors_SelectAllKeys: "All Keys", // 2205
        Pad_Lighting_KeyColors_SelectNumberRow: "Number Row", // 2206
        Pad_Lighting_KeyColors_SelectFunctionKeys: "F Keys", // 2207
        Pad_Lighting_KeyColors_SelectNumberPad: "Number Pad", // 2208
        Pad_Lighting_KeyColors_SelectArrows: "Arrow Keys", // 2209
        Pad_Lighting_KeyColors_SelectWasd: "WASD", // 2210
        Pad_Lighting_KeyColors_ClearSelection: "Clear Selection", // 2220
        Pad_Lighting_KeyColors_PickHint: "Press keys to select their lights, and press a selected key again to clear it. Ctrl+Tab moves on.", // 2202
        Pad_Lighting_KeyColors_PickByPressing: "Select by Pressing Keys", // 2221
        Pad_Lighting_KeyColors_PickByPressing_Tooltip: "While on, a key pressed with the picture in focus selects its lights, and pressing it again clears them. Ctrl+Tab leaves the picture.", // 2222
        Macro_Reset_Interval: "Reset Interval", // 2359
        Macro_Reset_SlowInterval: "Reset Slow Interval", // 2360
        Macro_Reset_RampStart: "Reset Ramp Start", // 2363
        Macro_Reset_RampEnd: "Reset Ramp End", // 2364
        Pad_ScrollUp: "Up", // 2597
        Pad_ScrollDown: "Down", // 2598
        Pad_ScrollLeft: "Left", // 2599
        Pad_ScrollRight: "Right", // 2600
        Macro_InputDevice: "Assigned Devices", // 2627
        Macro_OutputController: "Virtual Controller", // 2628
        Macro_Do_Header: "Do", // 2636
        Macro_AddAction: "Add Action", // 2637
        Macro_ActionType: "Type", // 2638
        Macro_Buttons: "Buttons", // 2662
        Macro_KeyCombo: "Key Combo", // 2663
        Macro_KeyComboTooltip: "Key combo in {Key1}{Key2} format. Editable.", // 2664
        Macro_KeyComboHint: "Select a key to add it. Example: {Control}{Alt}{Delete}", // 2665
        Macro_Duration: "Duration", // 2666
        Macro_Axis: "Axis", // 2667
        Macro_LeftStickX: "Left Stick X", // 2668
        Macro_LeftStickY: "Left Stick Y", // 2669
        Macro_RightStickX: "Right Stick X", // 2670
        Macro_RightStickY: "Right Stick Y", // 2671
        Macro_LeftTrigger: "Left Trigger", // 2672
        Macro_RightTrigger: "Right Trigger", // 2673
        Macro_AxisValue: "Value", // 2674
        Macro_MouseLeft: "Left", // 2681
        Macro_MouseRight: "Right", // 2682
        Macro_MouseMiddle: "Middle", // 2683
        Macro_MouseX1: "X1 (Back)", // 2684
        Macro_MouseX2: "X2 (Forward)", // 2685
        Common_None: "None", // 120
        MacroAction_AxisLatchRelease_Tooltip: "Clears latched axis values (latched steps and axis toggles) for the chosen axis, or all axes, across every macro on this slot, returning the axis to physical control.", // 5179
        MacroAction_AllAxes: "All Axes", // 5185
        Macro_AxisYieldToPhysical: "Yield to Physical Input", // 5189
        Macro_AxisYieldToPhysical_Tooltip: "When physical movement pushes the target past the threshold, the macro stops writing the axis for the rest of the activation.", // 5190
        Mouse_ScrollH: "Scroll Horizontal", // 3998
        DevObj_Pressure_Format: "{0} Pressure", // 3507
        Btn_DPadUp: "D-Pad Up", // 3811
        Btn_DPadDown: "D-Pad Down", // 3812
        Btn_DPadLeft: "D-Pad Left", // 3813
        Btn_DPadRight: "D-Pad Right", // 3814
        Macro_AxisFrom: "Axis From", // 2675
        Macro_SourceAxis: "Source Axis", // 2676
        Macro_Device: "Device", // 2677
        Macro_Sensitivity: "Sensitivity", // 2693
        MacroAction_LightbarColorClear_Tooltip: "Releases any active lightbar override on the assigned slot. Pair with a Sticky Set Lightbar Color action to undo it via another macro.", // 2727
        MacroAction_Type_LightbarModeCycle: "Cycle Lightbar Modes", // 2731
        Macro_LightbarHold_Label: "Hold", // 2736
        Macro_LightbarHold_Reactive: "Reactive (Fade)", // 2737
        Macro_LightbarHold_Sticky: "Sticky (Hold)", // 2738
        Macro_LightbarColorSource_Label: "Color", // 2739
        Macro_LightbarColorSource_Fixed: "Fixed", // 2740
        Macro_LightbarColorSource_RandomHue: "Random Hue", // 2741
        Macro_LightbarColorSource_PaletteStep: "Palette Step", // 2742
        Macro_LightbarFade_Label: "Fade", // 2744
        Macro_LightbarPalette_Label: "Palette", // 2745
        Macro_LightbarPalette_Empty: "An empty palette uses the palette on the slot’s Lighting card.", // 2746
        Macro_LightbarTargetMode_Label: "Mode", // 2747
        Macro_LightbarCycleModes_Hint: "Pick which lightbar modes the macro should cycle through. Each fire advances to the next checked mode.", // 2748
        Macro_SetGyroEngaged_Tooltip: "Sets the slot’s gyro engage state from a macro. Toggle flips the current state. On forces gyro engaged. Off forces it disengaged. Independent of the Aim Engage Button under Motion & Touch. The two sources OR-combine, so neither can disable what the other engaged.", // 2766
        Macro_SetGyroEngaged_Mode_Label: "Mode", // 2767
        Macro_SetGyroEngaged_Toggle: "Toggle", // 2768
        Macro_SetGyroEngaged_On: "On", // 2769
        Macro_SetGyroEngaged_Off: "Off", // 2770
        Macro_NudgeDx_Label: "Horizontal Offset", // 2793
        Macro_NudgeDy_Label: "Vertical Offset", // 2794
        Macro_RepeatInterval_Label: "Interval", // 2795
        Macro_RumbleHold_Label: "Hold", // 2803
        Macro_RumbleHold_Reactive: "Reactive (Fade)", // 2804
        Macro_RumbleHold_Sticky: "Sticky (Hold)", // 2805
        Macro_RumbleStrengthLeft_Label: "Left Motor", // 2806
        Macro_RumbleStrengthRight_Label: "Right Motor", // 2807
        Macro_RumbleFadeMs_Label: "Fade", // 2808
        Macro_MouseMoveHint: "Continuously maps the selected axis to mouse movement (or scroll). Use with “Always” trigger, or a button/axis trigger with “While Held” + “Until Release.” For stick-to-mouse, create two actions: one for X axis, one for Y axis.", // 3790
        Macro_InvertAxis: "Invert Axis", // 3791
        Macro_SwitchLayerName: "Shift Layer", // 4845
        Macro_GuideLedBrightnessName: "Guide LED Brightness", // 4846
        MacroAction_SetChromaColor_Hint: "For the duration above, paints this color on the Razer devices assigned to this virtual controller and on every other Razer device of their kinds, or on every Razer device when the Razer Chroma row is assigned. It overrides the lighting any virtual controller sets under Lights & Sound, then hands the lighting back. To hold the color for as long as the trigger is held, use While Held with Until Release. When two macros paint at once, the one lower in the list wins, so put a full-press macro below its soft-press twin. When macros on two virtual controllers paint the same kind of Razer device, the smaller player number wins. Needs Razer Synapse running.", // 4850
        Macro_SwitchLayer_Hint: "Jumps this slot to the chosen shift layer. The layer stays engaged until another switch, a Latch or Cycle activator, or a profile switch. Base returns to the base layer. Scope this macro to a layer above to make the same button jump differently per layer.", // 4862
        Macro_OpenMenuName: "Menu", // 4909
        Macro_OpenMenu_Hint: "Opens one of this slot\u2019s menus as if its Opens With had been pressed. The menu that was open on this slot closes, and the new one closes by its own settings. While its layer is not active, nothing happens. A Radial Ring, Touch Grid or Hotbar opens only when a device on this slot can steer it.", // 4929
        MacroAction_Type_GuideLedBrightness: "Set Guide LED Brightness", // 4875
        Macro_GuideLedBrightness_Hint: "Applies to Xbox controllers over USB, the 2015 Steam Controller, and Switch controllers with a Home button LED. Pair two of these actions to flash the LED when a macro starts and restore it when it ends.", // 4878
        Macro_TriggerHoldMs_Label: "Hold Time", // 5140
        Macro_PulseWhileLatched: "Pulse While Latched", // 5172
        Macro_PulseWhileLatched_Tooltip: "While latched, pulse the output on and off at the repeat interval instead of holding it solid.", // 5173
        MacroAction_ComboBreak_Tooltip: "The combo pauses here. Press the trigger again to continue. A held trigger must be released first.", // 5188
        Macro_CycleSteps_Label: "Steps", // 5194
        Macro_CycleWrap_Label: "Wrap", // 5195
        MacroAction_GyroRecenter_Tooltip: "Zeroes the pad’s accumulated gyro aim references on press. Smoothing history clears, the Motion Lean neutral re-captures, the gravity estimate re-seeds from the controller’s current pose, and the turn the Motion Pitch, Yaw, and Roll rows built is undone.", // 5198
        MacroAction_CenterMouseSteering_Tooltip: "Puts the wheel of every Mouse Travel input on this virtual controller back at center.", // 5200
        Macro_PressureScaledRate: "Pressure-Scaled Rate", // 5504
        Macro_PressureScaledRate_Tooltip: "The repeat rate follows how hard the selected analog source is pressed. A light press repeats at the Slow Interval, a full press at the Interval above, and everything between blends smoothly.", // 5505
        Macro_SlowInterval_Label: "Slow Interval", // 5506
        Macro_SlowInterval_Tooltip: "Repeat period at the lightest press. The Interval row above is the full-press period.", // 5507
        Macro_TurboRateCurve_Label: "Rate Curve", // 5508
        Macro_PressureTurboHint: "Pick the analog source the rate follows: a trigger, a DualShock 3 pressure axis (Axis 6-15), or the stick this macro triggers on. When the source is the trigger’s own axis, the pressure follows the trigger’s direction, so a stick reads 0 at center and 1 at full push either way.", // 5509
        Macro_PressureStart_Label: "Ramp Start", // 5511
        Macro_PressureStart_Tooltip: "Pressure where the ramp begins. Below this, the rate stays at the Slow Interval.", // 5512
        Macro_PressureEnd_Label: "Ramp End", // 5513
        Macro_PressureEnd_Tooltip: "Pressure where the ramp tops out. At and above this, the rate is the full-press Interval.", // 5514
        ResetLabel_HoldMode: "Hold Mode", // 5806
        KeyboardScreens_Kind_Monochrome: "Monochrome Screen", // 6027
        KeyboardScreens_Kind_Color: "Color Screen", // 6028
        KeyboardScreens_Kind_Overlay: "Screen Overlay",
        KeyboardScreens_Mode_Off: "Off", // 6031
        KeyboardScreens_Mode_Stopwatch: "Stopwatch", // 6032
        KeyboardScreens_Mode_Lightbar: "Lightbar Color", // 6033
        KeyboardScreens_Mode_OfflineDevices: "Offline Devices", // 6034
        MacroAction_KeyboardScreenMode_Hint: "The mode stays until another macro or the screen’s dialog changes it.", // 6108
        MacroAction_Stopwatch_StartPause: "Start or Pause Stopwatch", // 6111
        MacroAction_Stopwatch_Reset: "Reset Stopwatch", // 6112
        MacroAction_Stopwatch_Hint: "Reset stops the stopwatch and sets it back to zero. Every keyboard screen and Screen Overlay in Stopwatch mode shows the same stopwatch.", // 6113
        MacroAction_PanKeyboardScreen_Hint: "Moves each screen that feeds this slot and shows a chosen picture larger than itself. The window stops at the picture’s edges. A Screen Overlay moves when its zoom is above 100 percent, whichever slot runs the macro. A macro that names one overlay moves that overlay alone.", // 6117
        Macro_KeyboardScreen_Kind: "Screen", // 6118
        Macro_KeyboardScreen_Overlay: "Overlay",
        Macro_Crosshair: "Crosshair",
        Macro_Stopwatch_Action: "Action", // 6119
        Macro_Pan_Direction: "Direction", // 6120
        Macro_Pan_Step: "Step", // 6121
        Common_Pixels: "px", // 6122
        MacroAction_SoundStop_Tooltip: "Stops every macro sound on this pad. Pair with a looping Play Sound to end it from another macro.", // 4350
        Macro_Sound_File_Label: "Sound File", // 4353
        Macro_Sound_Browse: "Browse" + String.fromCharCode(0x2026), // 4354
        Macro_Sound_Preview: "Preview", // 4355
        Macro_Sound_Volume_Label: "Volume", // 4356
        Macro_Sound_Loop: "Loop Until Stopped", // 4357
        Macro_Sound_Loop_Tooltip: "Repeat the sound until a Stop Sounds action runs, or for While Held / Until Release macros, until the trigger is released", // 4358
        MacroAction_TriggerEffectStop_Tooltip: "Ends the adaptive trigger effect a macro holds on the chosen trigger. Pair it with an effect that holds until stopped.", // 6354
        MacroAction_TriggerEffect_Side: "Trigger", // 6355
        MacroAction_TriggerEffect_SideRight: "Right (R2)", // 6356
        MacroAction_TriggerEffect_SideLeft: "Left (L2)", // 6357
        MacroAction_TriggerEffect_SideBoth: "Both (L2 and R2)", // 6358
        MacroAction_TriggerEffect_Effect: "Effect", // 6359
        MacroAction_TriggerEffect_Invalid: "These values make no effect, so the action plays nothing. An end zone has to be past its start zone, and the second foot past the first.", // 6384
        MacroAction_TriggerEffect_Hold: "Holds", // 6385
        MacroAction_TriggerEffect_HoldRelease: "While the Macro’s Trigger Is Held", // 6386
        MacroAction_TriggerEffect_HoldDuration: "For a Set Time", // 6387
        MacroAction_TriggerEffect_HoldStopped: "Until Stopped", // 6388
        MacroAction_TriggerEffect_Duration: "Time", // 6389
        MacroAction_TriggerEffect_Hint: "Plays on every DualSense, DualSense Edge and Flydigi Apex on this slot. A game’s own trigger effect and a game mod’s come first, and the Adaptive Triggers card’s setting returns when the effect ends. Zones run from 0 at rest to 9 at full pull. Bow, Galloping and Machine are not official DualSense effects, and a firmware update could remove them. Xbox controllers with Translate Adaptive Trigger Vibrations on feel the vibrating effects as trigger rumble.", // 6390
        MacroAction_ClearKeyColors_Tooltip: "Ends the Set Key Colors actions running on this virtual controller that light one of the keys picked here, or every one when none is picked.", // 6398
        MacroAction_KeyColors_Keys: "Keys", // 6412
        MacroAction_KeyColors_AllLights: "Every Light", // 6413
        MacroAction_KeyColors_NoKeys: "No keys picked, so the action lights nothing.", // 6414
        MacroAction_KeyColors_Style: "Style", // 6415
        MacroAction_KeyColors_Steady: "Steady", // 6416
        MacroAction_KeyColors_Fade: "Fade Out", // 6417
        MacroAction_KeyColors_Countdown: "Countdown", // 6418
        MacroAction_KeyColors_Hold: "Holds", // 6419
        MacroAction_KeyColors_HoldDuration: "For a Set Time", // 6420
        MacroAction_KeyColors_HoldRelease: "While the Macro’s Trigger Is Held", // 6421
        MacroAction_KeyColors_HoldCleared: "Until Cleared", // 6422
        MacroAction_KeyColors_Duration: "Time", // 6423
        MacroAction_KeyColors_RestKeep: "Keep Their Colors", // 6424
        MacroAction_SetKeyColors_Hint: "The action lights the same keys on every keyboard this virtual controller lights, over the colors it sets for them under Lights & Sound. The numbers show the order picked. Countdown turns the keys off one at a time, the last one picked first, so pick 1 to 0 for a cooldown on the number row. A keyboard or mouse lights only while its Control This Device’s Lighting is on.", // 6425
        MacroAction_Type_ProfileShortcut: "Profile Shortcut", // 6581
        MacroAction_Type_ShowTouchControllerPad: "Show Touch Controller Pad",
        MacroAction_ShowTouchControllerPad_Named: "Pad by Name",
        MacroAction_ShowTouchControllerPad_Next: "Next Pad",
        MacroAction_ShowTouchControllerPad_Previous: "Previous Pad",
        MacroAction_Type_ProblemRecording: "Problem Recording", // 6584
        MacroAction_ProblemRecording_Toggle: "Start or Stop Recording", // 6586
        MacroAction_ProblemRecording_Mark: "Mark the Recording" // 6587
    });

    // Plumbing

    function model() { return global.padforge && global.padforge.model; }

    function root() {
        var m = model();
        return m && m.root ? m.root() : null;
    }

    // The same value as the box sends it: a name, a number, a flag, or an
    // object the graph gives one identity.
    function same(a, b) {
        if (a === b) return true;
        return !!a && !!b && typeof a === "object" && typeof b === "object" && a.$id !== undefined && a.$id === b.$id;
    }

    function indexOf(list, item) {
        for (var i = 0; i < list.length; i++) if (same(list[i], item)) return i;
        return -1;
    }

    // Every ComboBox in a part closes its list before the part goes, so no
    // list stays open over the page with its listeners on the document.
    function closeLists(node) {
        var selects = node.querySelectorAll("select");
        for (var i = 0; i < selects.length; i++) if (selects[i].boxCombo) selects[i].boxCombo.close();
    }

    // A Path of PadForge's markup with no Stretch, drawn at its own
    // coordinates in a box of its Width and Height, stroked in the
    // button's color with round caps.
    function pathIcon(d, size, stroke) {
        var s = svg("svg", { width: size, height: size, viewBox: "0 0 " + size + " " + size, "aria-hidden": "true", focusable: "false" });
        s.setAttribute("class", "macro-actions-path");
        svg("path", { d: d, fill: "none", stroke: "currentColor", "stroke-width": stroke, "stroke-linecap": "round", "stroke-linejoin": "round" }, s);
        return s;
    }

    // The picture steps (14897-14940 and 15033-15076)

    // The kinds of file a picture step's file dialog offers first, each as
    // its extension, from its Filter's second part (1621 and 6089). The
    // computer's file picker offers them, as the dialog does before All
    // Files.
    function filterKinds(filter) {
        var groups = String(filter).split("|");
        return groups.length < 2 ? "" : groups[1].split(";").map(function (p) { return p.trim(); })
            .filter(function (p) { return p.indexOf("*.") === 0 && p.length > 2; })
            .map(function (p) { return p.slice(1); }).join(",");
    }

    // A Show Dreamcast Screen picture as the VMU shows it (ToBitmap,
    // DreamcastScreenService.cs 632-646): 48 by 32, a set bit a dark pixel
    // on the LCD's pale green, 0xFF1F2A1C and 0xFFBFD0B4 as B, G, R, A
    // words, the bits in image order, the first pixel the
    // high bit of the first byte (BlissBoxScreen.IsDark). A part that is not
    // 192 bytes of base64 is no picture (DecodeFrames). Drawn 96 by 64,
    // nearest neighbor (14920-14921).
    function vmuPicture(part) {
        var bytes;
        try { bytes = global.atob(String(part).trim()); } catch (e) { return null; }
        if (bytes.length !== 192) return null;
        var c = h("canvas", "macro-actions-picture macro-actions-vmu");
        c.width = 48;
        c.height = 32;
        var g = c.getContext("2d"), img = g.createImageData(48, 32);
        for (var p = 0; p < 48 * 32; p++) {
            var dark = (bytes.charCodeAt(p >> 3) & (0x80 >> (p & 7))) !== 0, i = p * 4;
            img.data[i] = dark ? 0x1F : 0xBF;
            img.data[i + 1] = dark ? 0x2A : 0xD0;
            img.data[i + 2] = dark ? 0x1C : 0xB4;
            img.data[i + 3] = 255;
        }
        g.putImageData(img, 0, 0);
        return c;
    }

    // A keyboard screen's size (KeyboardScreenFormats.SizeOf): the
    // monochrome screen's 160 by 43, the G19's 320 by 240, Arx Control's
    // and the S.T.R.I.K.E. 7's 480 by 320, and the Screen Overlay's frames
    // up to 800 on a side (KeyboardScreenFormats.cs 32-45 and 54-61).
    var SCREEN_KINDS = ["Monochrome", "Color", "Arx", "Strike7", "Overlay"];
    function screenSize(kind) {
        if (typeof kind === "number") kind = SCREEN_KINDS[kind];
        return kind === "Monochrome" ? [160, 43] : kind === "Color" ? [320, 240] : kind === "Overlay" ? [800, 800] : [480, 320];
    }

    // A Show Keyboard Screen picture as the screen shows it (FrameImages,
    // KeyboardScreenService.cs 1271-1282, and ToBitmap,
    // KeyboardScreenRenderer.cs 226-256): a PNG at the kind's size, a
    // monochrome screen's dark pixels, those whose luminance is under half
    // (KeyboardScreenFormats.IsDark), dark on the LCD's pale field and the
    // rest pale, a color screen's pixels as they are. A Screen Overlay's
    // picture keeps its own shape (OverlayFrames). Drawn 160 by 108 at the
    // most, its shape kept, nearest neighbor (15055-15056). The editor
    // lists only the entries that hold a picture, and the remove counts
    // those (MacroItem.cs 5366-5377): an entry that is not base64
    // (FramePicture, KeyboardScreenService.cs 1284-1294) or that the
    // browser cannot decode is no picture. Resolves with the canvas, or
    // null. PadForge decodes a picture of another size to fit the kind's
    // (BoundedBitmap.FromBytes), which the page does not: the pictures
    // PadForge writes are at the kind's size (EncodeFrame).
    function screenPicture(part, a) {
        var text = String(part).trim();
        try { global.atob(text); } catch (e) { return Promise.resolve(null); }
        return new Promise(function (resolve) {
            var img = new global.Image();
            img.onerror = function () { resolve(null); };
            img.onload = function () {
                var c = h("canvas", "macro-actions-picture macro-actions-screen");
                var size = screenSize(a.ScreenKind), overlay = size[0] === 800;
                var w = overlay ? img.naturalWidth : size[0], ht = overlay ? img.naturalHeight : size[1];
                c.width = w;
                c.height = ht;
                var g = c.getContext("2d");
                g.drawImage(img, 0, 0);
                if ((a.ScreenKind === 0 || a.ScreenKind === "Monochrome") && w > 0 && ht > 0) {
                    var data = g.getImageData(0, 0, w, ht);
                    for (var i = 0; i < data.data.length; i += 4) {
                        var dark = ((data.data[i] * 299 + data.data[i + 1] * 587 + data.data[i + 2] * 114) / 1000 | 0) < 128;
                        data.data[i] = dark ? 0x1F : 0xBF;
                        data.data[i + 1] = dark ? 0x2A : 0xD0;
                        data.data[i + 2] = dark ? 0x1C : 0xB4;
                        data.data[i + 3] = 255;
                    }
                    g.putImageData(data, 0, 0);
                }
                resolve(c);
            };
            img.src = "data:image/png;base64," + text;
        });
    }

    // A picture step: Pictures, with Add Picture..., a plain Button padded
    // 8,2 and enabled while fewer than eight pictures are set (CanAdd...),
    // and the reset, which takes every picture away. Add Picture... opens
    // the computer's file picker for the kinds the step's file dialog
    // offers first, several at once (Multiselect), posts them and sends
    // the step's Click with their tokens, and PadForge's handler adds each
    // picture it reads, in order, while the step has room, and says on the
    // status line when one held no picture it reads (PadPage.xaml.cs
    // 2861-2885 and 2901-2926). The pictures, 202 in and 6 over the next
    // row, wrapping, each a Button padded 2 with 6 after it and under it,
    // named and tipped Remove Picture, which takes that picture away
    // (2887-2899 and 2928-2941). Frame Time in ms and Repeat Count, each
    // written when its box loses the focus, which the setters keep to
    // their ranges (MacroItem.cs 5150-5174 and 5304-5330), with their
    // resets. Then the hint. o: { frames, can, ms, repeat, add, remove,
    // filter, draw, hint, keyboard, pf }.
    function pictureStep(src, a, pad, o) {
        var part = K.stack();
        var head = part.appendChild(line());
        head.appendChild(label(SW.Macro_Dreamcast_Pictures));
        var add = h("button", "ui-button macro-actions-add-picture", SW.Macro_Dreamcast_AddPicture);
        add.type = "button";
        head.appendChild(tag(add, o.pf.add));
        var posting = false;
        function canAdd() { add.disabled = posting || a[o.can] !== true || !src.has(pad, o.add); }
        canAdd();
        src.watch(a, o.can, canAdd);
        add.addEventListener("click", function () {
            if (add.disabled) return;
            var input = h("input");
            input.type = "file";
            input.multiple = true;
            input.accept = filterKinds(o.filter);
            input.addEventListener("change", function () {
                var files = Array.prototype.slice.call(input.files || []);
                if (!files.length || src.closed) return;
                posting = true;
                canAdd();
                global.BoxBlissBox.postFiles(files, SW.Macro_Dreamcast_AddPicture).then(function (tokens) {
                    posting = false;
                    canAdd();
                    if (tokens.length && src.has(pad, o.add)) src.invoke(pad, o.add, { $ref: a.$id, tokens: tokens });
                });
            });
            input.click();
        });
        head.appendChild(settingReset(src, a, o.frames, SW.Macro_Dreamcast_Pictures, o.pf.reset));
        var pictures = part.appendChild(h("div", "macro-actions-pictures"));
        // Each entry's view, or a promise of it, then the pictures in order,
        // each with its place among the pictures as its index. A draw that a
        // later change overtakes draws nothing.
        var drawn = 0;
        function draw() {
            var mine = ++drawn;
            var views = String(a[o.frames] || "").split(",").filter(function (piece) { return piece.trim(); })
                .map(function (piece) { return o.draw(piece, a); });
            Promise.all(views).then(function (done) {
                if (mine !== drawn || src.closed) return;
                pictures.textContent = "";
                done.filter(function (view) { return !!view; }).forEach(function (view, at) {
                    var b = h("button", "ui-button macro-actions-picture-button");
                    b.type = "button";
                    b.title = SW.Macro_Dreamcast_RemoveTooltip;
                    b.setAttribute("aria-label", SW.Macro_Dreamcast_RemoveTooltip);
                    tag(b, o.pf.picture);
                    b.appendChild(view);
                    b.addEventListener("click", function () {
                        if (src.has(pad, o.remove)) src.invoke(pad, o.remove, { $ref: a.$id, index: at });
                    });
                    pictures.appendChild(b);
                });
                pictures.hidden = pictures.children.length === 0;
            });
        }
        draw();
        src.watch(a, o.frames, draw);
        if (o.keyboard) src.watch(a, "ScreenKind", draw);
        var ms = part.appendChild(line());
        ms.appendChild(label(SW.Macro_Dreamcast_FrameTime));
        ms.appendChild(tag(K.valueEdit(src, a, o.ms, { int: true, cls: "macros-field", label: SW.Macro_Dreamcast_FrameTime }), o.pf.ms));
        ms.appendChild(K.unit(SW.Common_Ms));
        ms.appendChild(settingReset(src, a, o.ms, SW.Macro_Dreamcast_FrameTime, o.pf.msReset));
        var repeat = part.appendChild(line());
        repeat.appendChild(label(SW.Macro_Dreamcast_Repeat));
        repeat.appendChild(tag(K.valueEdit(src, a, o.repeat, { int: true, cls: "macros-field", label: SW.Macro_Dreamcast_Repeat }), o.pf.repeat));
        repeat.appendChild(settingReset(src, a, o.repeat, SW.Macro_Dreamcast_Repeat, o.pf.repeatReset));
        part.appendChild(note(o.hint));
        return part;
    }

    // Rows
    // A row is a FlexLinePanel with the section's RowOptionLine style, its
    // label RowOptionLabel and its reset 10 after the control at the line's
    // end (13463-13476). The section's CSS draws all three, as
    // row-option-line, row-option-label, row-option-end and
    // row-option-reset.

    function line(cls) { return h("div", "row-option-line" + (cls ? " " + cls : "")); }

    function label(words, tip) {
        var t = h("span", "row-option-label", words);
        if (tip) t.title = tip;
        return t;
    }

    // reset:SettingResetButton with FlexLinePanel.AtEnd and
    // RowOptionResetMargin: ResetSettingCommand with the member's name, its
    // tooltip Reset and the row's label (SettingResetButton.cs 38-45).
    function resetPart(button) {
        var part = h("span", "row-option-end row-option-reset");
        part.appendChild(button);
        return part;
    }

    // pf, where given, is the line of PadForge's markup the reset ports
    // (tag, below).
    function settingReset(src, obj, member, words, pf) {
        var button = K.settingReset(src, obj, "ResetSettingCommand", words, member);
        if (pf) tag(button, pf);
        return resetPart(button);
    }

    // ui:Button with the ResetButton style (277-290), FlexLinePanel.AtEnd
    // and RowOptionResetMargin, running a command of the action's own,
    // with the markup's tooltip.
    function commandReset(src, obj, command, tip, pf) {
        var button = K.resetButton(src, obj, command, tip);
        if (pf) tag(button, pf);
        return resetPart(button);
    }

    // A control of the fields carries data-pf, the line of PadForge's
    // markup it ports, by which a test script finds it. A ComboBox
    // carries it on its select.
    function tag(node, pf) {
        node.setAttribute("data-pf", String(pf));
        return node;
    }

    // A TextBlock of the fields at 12, wrapped, in the secondary text
    // (FontSize 12, TextWrapping Wrap, TextFillColorSecondaryBrush).
    function note(words, cls) {
        return h("div", "macro-actions-note" + (cls ? " " + cls : ""), words);
    }

    // A note of a member's words, as a TextBlock whose Text is bound to it.
    function boundNote(src, obj, member, cls) {
        var node = note("", cls);
        function named(v) { node.textContent = v == null ? "" : String(v); }
        named(obj[member]);
        src.watch(obj, member, named);
        return node;
    }

    // BoolToVisibilityConverter: shown while the member is true, or with
    // invert, the ConverterParameter Invert, while it is false
    // (Converter/BoolToVisibilityConverter.cs 15-26). A member the box did
    // not send shows neither way.
    function showWhile(src, obj, member, node, invert) {
        function sync() { K.show(node, invert ? obj[member] === false : obj[member] === true); }
        sync();
        src.watch(obj, member, sync);
    }

    // A ComboBox whose ComboBoxItems the markup lists, in its order and
    // words, each with its Tag as the value SelectedValue writes: an
    // enum's name, as the box sends one. o: { minWidth, width, label, tip
    // (the ComboBox's own ToolTip), sizeToItems
    // (ComboBoxWidthBehavior.SizeToItems), byIndex (SelectedIndex bound,
    // the item's place its value) }.
    function fixedCombo(src, obj, prop, items, o) {
        var select = K.comboBox(src, obj, prop, items, o);
        if (o.tip) select.setAttribute("data-tip", o.tip);
        if (o.sizeToItems) select.setAttribute("data-size-to-items", "");
        return select;
    }

    // A TextBox bound with UpdateSourceTrigger=PropertyChanged: each change
    // of the text writes the member as it is typed. The box answers each
    // write with the member's value: an answer to a write still waiting
    // leaves the text alone, the last one puts the caret where WPF puts it
    // after reading the member back (pad-kit.js, textSelection), and a
    // value nobody here wrote replaces the text, as the macro's name box
    // does (pad-macros.js, nameBox). settle waits on the same list of
    // writes, so the list is emptied and never replaced. o: { multiline (AcceptsReturn with
    // TextWrapping Wrap: a textarea), width, height, tip, label }.
    function liveText(src, obj, prop, o) {
        var input = K.keyboardRing(src, h(o.multiline ? "textarea" : "input", "text-box macro-actions-text" + (o.multiline ? " macro-actions-multiline" : "")));
        if (!o.multiline) input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        if (o.width) input.style.width = o.width + "px";
        if (o.height) input.style.height = o.height + "px";
        if (o.tip) input.title = o.tip;
        if (o.label) input.setAttribute("aria-label", o.label);
        var put = K.textSelection(src, input), waiting = [], typed = 0;
        function words(v) { return v == null ? "" : String(v); }
        put(words(obj[prop]), false);
        input.addEventListener("input", function () {
            var t = input.value, round = ++typed;
            waiting.push(t);
            src.set(obj, prop, t);
            src.settle(obj, prop, function (now) {
                if (round !== typed) return;
                put(words(now), true);
            }, waiting);
        });
        src.watch(obj, prop, function (v) {
            var t = words(v), i = waiting.indexOf(t);
            if (i >= 0) {
                waiting.splice(0, i + 1);
                if (!waiting.length) put(t, true);
                return;
            }
            waiting.length = 0;
            put(t, false);
        });
        return input;
    }

    // A ComboBox over a list the box sends. o: { items (the list, or a
    // function that reads it), display and value (the item's members it
    // shows and writes, DisplayMemberPath and SelectedValuePath, Display
    // and Value unless set), group (the member it groups on, a
    // GroupStyle), tip (the member each item's tooltip reads), minWidth,
    // minHeight, width, label, cls, sizeToItems
    // (ComboBoxWidthBehavior.SizeToItems), watch ([obj, member] whose
    // change refills the list), item (SelectedItem bound), equals (with
    // item, the item's Equals where the list's items are made anew on each
    // read), boxTip (the ComboBox's own ToolTip), leftOut (true for an item
    // the list leaves out), byValue (true where the items depend on the
    // value obj[prop] holds, so each change of it fills the list again) }.
    // It shows the item whose value obj[prop] holds and writes the value of
    // the one picked, as the binding writes SelectedValue. With item, an
    // item is its own value: the picker shows the item obj[prop] names and
    // writes the one picked, which goes to the box as { $ref }, or whole
    // where the box sent it with no id (data/model.js, mention).
    function picker(src, obj, prop, o) {
        var select = h("select", o.cls || null);
        select.setAttribute("data-ui", "ComboBox");
        if (o.minWidth) select.style.minWidth = o.minWidth + "px";
        if (o.minHeight) select.style.minHeight = o.minHeight + "px";
        if (o.width) select.style.width = o.width + "px";
        if (o.label) select.setAttribute("aria-label", o.label);
        if (o.sizeToItems) select.setAttribute("data-size-to-items", "");
        if (o.boxTip) select.setAttribute("data-tip", o.boxTip);
        var display = o.display || "Display", value = o.value || "Value", values = [];
        function items() { return K.list(typeof o.items === "function" ? o.items() : o.items); }
        function words(v) { return v == null ? "" : String(v); }
        function fill() {
            select.textContent = "";
            values = [];
            var groups = Object.create(null);
            items().forEach(function (it) {
                if (!it || typeof it !== "object" || (o.leftOut && o.leftOut(it))) return;
                var into = select;
                if (o.group) {
                    var name = words(it[o.group]);
                    into = groups[name];
                    if (!into) {
                        into = groups[name] = el("optgroup", null, null, select);
                        into.label = name;
                    }
                }
                var opt = el("option", null, words(it[display]), into);
                opt.value = String(values.length);
                if (o.tip && it[o.tip]) opt.title = String(it[o.tip]);
                values.push(o.item ? it : it[value]);
            });
            pick(obj[prop]);
        }
        // A grouped list draws its items group by group, each group where
        // its first item stands, as a ListCollectionView with a
        // PropertyGroupDescription puts each item in the group of its name
        // and a new group last (wpf CollectionViewGroupRoot.cs 513-567), so
        // an option's place may differ from its item's: each option's
        // value is its item's place in values.
        function pick(v) {
            var at = -1, shown = -1;
            if (o.equals) {
                for (var i = 0; i < values.length && at < 0; i++) if (v && o.equals(values[i], v)) at = i;
            } else {
                at = indexOf(values, v);
            }
            for (var j = 0; at >= 0 && j < select.options.length; j++) {
                if (select.options[j].value === String(at)) { shown = j; break; }
            }
            if (select.selectedIndex !== shown) select.selectedIndex = shown;
            if (UI && UI.refresh) UI.refresh(select);
        }
        select.addEventListener("change", function () {
            var opt = select.options[select.selectedIndex];
            var i = opt ? Number(opt.value) : -1;
            if (!(i >= 0 && i < values.length)) return;
            src.set(obj, prop, values[i]);
            src.settle(obj, prop, pick);
        });
        K.endsRecording(src, select, obj, prop);
        src.watch(obj, prop, o.byValue ? fill : pick);
        if (o.watch) src.watch(o.watch[0], o.watch[1], fill);
        fill();
        return select;
    }

    // A picker whose list PadForge's page fills in a handler the markup
    // runs on the picker's Loaded and DropDownOpened (PadPage.xaml
    // 14630-14631, 14640-14641, 15959-15960 and 15969-15970). The page
    // asks the box to run the handler for the step a on the pad's page
    // (model/PageRoot.Macros.cs) as the picker is made, and each time its
    // list opens (controls/controls.js, dropdownopened). The pad lists the
    // call among its $commands while the box offers it.
    function fillOnOpen(src, pad, a, select, call) {
        function ask() { if (src.has(pad, call)) src.invoke(pad, call, { $ref: a.$id }); }
        select.addEventListener("dropdownopened", ask);
        ask();
    }

    // RecordButton (App.xaml 1083-1110) of a step's source (14642-14647
    // and 15971-15976): the ember dot, 7 across, and the word Record, the
    // dot a square and the word Stop while SourceRecordIcon is the stop
    // glyph, E71A (MacroItem.cs 6147). SourceRecordTooltip names it and is
    // its tooltip (6150-6152). It runs RecordSourceCommand (6160-6165).
    var GLYPH_STOP = String.fromCharCode(0xE71A);
    function recordSource(src, a) {
        var b = h("button", "ui-button macro-actions-record");
        b.type = "button";
        el("span", "macro-actions-record-mark", null, b);
        var word = el("span", null, SW.Common_Record, b);
        function draw() {
            var stopping = a.SourceRecordIcon === GLYPH_STOP;
            b.classList.toggle("stop", stopping);
            word.textContent = stopping ? SW.Common_Stop : SW.Common_Record;
            var tip = a.SourceRecordTooltip == null ? "" : String(a.SourceRecordTooltip);
            b.title = tip;
            if (tip) b.setAttribute("aria-label", tip);
            else b.removeAttribute("aria-label");
        }
        draw();
        b.setAttribute("data-records", "");
        src.watch(a, ["SourceRecordIcon", "SourceRecordTooltip"], draw);
        return K.commandButton(src, b, a, "RecordSourceCommand");
    }

    // Clear beside Record (14648-14656 and 15977-15985):
    // EmberIconButtonHot (App.xaml 666-706 and 798-800), 4 before it, its
    // E75C in the tertiary text at the button's 14 (wpfui Button.xaml 232,
    // Variables.xaml 17), drawn by its stand-in, named and tipped Clear.
    // It runs ClearSourceCommand, which stops a recording and empties the
    // device and the axis (MacroItem.cs 6171-6186).
    function clearSource(src, a) {
        var b = h("button", "ui-button icon icon-hot macro-actions-icon");
        b.type = "button";
        b.title = SW.Common_Clear;
        b.setAttribute("aria-label", SW.Common_Clear);
        var glyph = el("i", "macro-actions-glyph", null, b);
        glyph.setAttribute("data-ui", "SymbolIcon");
        glyph.setAttribute("data-symbol", "Eraser24");
        glyph.setAttribute("data-size", "14");
        return K.commandButton(src, b, a, "ClearSourceCommand");
    }

    // The Device and Axis rows of a step that reads a device's axis, in
    // the pressure turbo rows (14624-14658) and in Mouse Move
    // (15952-15987), into parent. The device: the devices of the pad's
    // slot by the name the Devices page shows, writing InstanceGuid, 200 wide at the least,
    // which PadForge's page lists in DeviceAxisPicker_DropDownOpened
    // (PadPage.xaml.cs 6472-6512). The axis: the device's axes by
    // DisplayName, writing InputIndex, 180 wide and 36 tall at the least,
    // listed by DeviceAxisIndexPicker_DropDownOpened (6518-6551) and
    // again by the box when the device changes (6644-6658), then Record
    // and Clear. The box runs both handlers and keeps the lists in the
    // step's SourcePickers (model/SourcePickers.cs). pf names the lines of
    // the device picker, its reset, the axis picker, Record, Clear and the
    // axis's reset. The part is made as it first shows
    // (Controls/ShownPart.cs), which is the pickers' Loaded, and WPF
    // raises Loaded on an element inside a collapsed panel too
    // (BroadcastEventHelper.cs 251-345), so the lists are asked for here.
    var SOURCE_MEMBERS = ["SourcePickers", "SourceDeviceGuid", "SourceDeviceAxisIndex", "SourceRecordIcon", "SourceRecordTooltip"];
    function sourceRows(src, a, pad, parent, pf) {
        var pickers = a.SourcePickers;
        var device = el("div", "row-option-line", null, parent);
        device.appendChild(label(SW.Macro_Device));
        var devices = device.appendChild(tag(picker(src, a, "SourceDeviceGuid", {
            items: function () { return pickers.Devices; },
            display: "Name", value: "InstanceGuid", minWidth: 200, label: SW.Macro_Device,
            watch: [pickers, "Devices"]
        }), pf.device));
        device.appendChild(settingReset(src, a, "SourceDeviceGuid", SW.Macro_Device, pf.deviceReset));
        var axis = el("div", "row-option-line", null, parent);
        axis.appendChild(label(SW.Macro_Axis));
        var axes = axis.appendChild(tag(picker(src, a, "SourceDeviceAxisIndex", {
            items: function () { return pickers.Axes; },
            display: "DisplayName", value: "InputIndex", minWidth: 180, minHeight: 36, label: SW.Macro_Axis,
            watch: [pickers, "Axes"]
        }), pf.axis));
        axis.appendChild(tag(recordSource(src, a), pf.record));
        axis.appendChild(tag(clearSource(src, a), pf.clear));
        axis.appendChild(settingReset(src, a, "SourceDeviceAxisIndex", SW.Macro_Axis, pf.axisReset));
        fillOnOpen(src, pad, a, devices, "DeviceAxisPicker_DropDownOpened");
        fillOnOpen(src, pad, a, axes, "DeviceAxisIndexPicker_DropDownOpened");
    }

    // The virtual controller's axes a Mouse Move step can follow: the
    // ComboBoxItems of 15941-15946 in their order and words, each Tag the
    // name of a MacroAxisTarget (MacroItem.cs 8047-8052).
    var OUTPUT_AXES = [
        { text: SW.Macro_LeftStickX, value: "LeftStickX" },
        { text: SW.Macro_LeftStickY, value: "LeftStickY" },
        { text: SW.Macro_RightStickX, value: "RightStickX" },
        { text: SW.Macro_RightStickY, value: "RightStickY" },
        { text: SW.Macro_LeftTrigger, value: "LeftTrigger" },
        { text: SW.Macro_RightTrigger, value: "RightTrigger" }
    ];

    // The Axis ComboBox of the axis steps (15614-15645 and 15666-15698):
    // FIRST, the six axes of OUTPUT_AXES, then the DualShock 3's ten button
    // pressures (#530), whose items show while the step CarriesPressure,
    // each named as MacroPressureLabels names it: DevObj_Pressure_Format
    // around the button's glyph or words (MacroItem.cs 8097-8113). The list
    // is built again when CarriesPressure changes. TIP is the ComboBox's
    // own ToolTip.
    var PRESSURES = [
        ["PressureButtonA", "\u2715"], ["PressureButtonB", "\u25CB"], ["PressureButtonX", "\u25FB"],
        ["PressureButtonY", "\u25B3"], ["PressureLeftShoulder", "L1"], ["PressureRightShoulder", "R1"],
        ["PressureDPadUp", SW.Btn_DPadUp], ["PressureDPadDown", SW.Btn_DPadDown],
        ["PressureDPadLeft", SW.Btn_DPadLeft], ["PressureDPadRight", SW.Btn_DPadRight]
    ];
    function axisCombo(src, a, first, pf, tip) {
        var holder = h("span", "macro-actions-axis");
        function build() {
            var items = first.concat(OUTPUT_AXES);
            if (a.CarriesPressure === true)
                items = items.concat(PRESSURES.map(function (p) {
                    return { text: SW.DevObj_Pressure_Format.replace("{0}", p[1]), value: p[0] };
                }));
            closeLists(holder);
            holder.textContent = "";
            holder.appendChild(tag(fixedCombo(src, a, "AxisTarget", items, { minWidth: 120, label: SW.Macro_Axis, tip: tip }), pf));
            // The first drawing is upgraded with the part.
            if (UI && UI.upgrade && holder.isConnected) UI.upgrade(holder);
        }
        build();
        src.watch(a, ["CarriesPressure"], build);
        return holder;
    }

    // The swatch under a step's color: a Border 80 by 20 with corners 3 in
    // a line of 1 in the disabled text color (14736-14745 and
    // 14798-14807), painted the color the three bytes make
    // (RgbToBrushConverter). cls sets its margin.
    function swatch(src, a, cls) {
        var box = h("div", "macro-actions-swatch" + (cls ? " " + cls : ""));
        function paint() {
            box.style.backgroundColor = "rgb(" + K.toByte(a.LightbarR) + ", " + K.toByte(a.LightbarG) + ", "
                + K.toByte(a.LightbarB) + ")";
        }
        paint();
        src.watch(a, ["LightbarR", "LightbarG", "LightbarB"], paint);
        return box;
    }

    // LogScaleConverter (Converter/LogScaleConverter.cs) with its
    // parameter as max: a whole number from 1 to max stands on a track of
    // 0 to 100 by its logarithm (18-23), and a place on the track goes back
    // as max raised to its hundredth part, the nearest whole number, a half
    // going to the even one (25-30).
    function logScale(max) {
        return {
            convert: function (v) { return 100 * Math.log(Math.min(Math.max(v, 1), max)) / Math.log(max); },
            convertBack: function (p) { return K.roundEven(Math.pow(max, Math.min(Math.max(p, 0), 100) / 100)); }
        };
    }

    // The Set Key Colors part's ComboBoxItems in their order and words,
    // each Tag the name of a MacroKeyColorStyle (14813-14815), a
    // MacroKeyColorHold (14824-14826) or a MacroKeyColorRest (14846-14848,
    // MacroKeyColorChoices.cs).
    var KEY_COLOR_STYLES = [
        { text: SW.MacroAction_KeyColors_Steady, value: "Steady" },
        { text: SW.MacroAction_KeyColors_Fade, value: "Fade" },
        { text: SW.MacroAction_KeyColors_Countdown, value: "Countdown" }
    ];
    var KEY_COLOR_HOLDS = [
        { text: SW.MacroAction_KeyColors_HoldDuration, value: "Duration" },
        { text: SW.MacroAction_KeyColors_HoldRelease, value: "UntilRelease" },
        { text: SW.MacroAction_KeyColors_HoldCleared, value: "UntilCleared" }
    ];
    var KEY_COLOR_RESTS = [
        { text: SW.MacroAction_KeyColors_RestKeep, value: "Keep" },
        { text: SW.Pad_Lighting_KeyColors_Others_Off, value: "Off" },
        { text: SW.Pad_Lighting_KeyColors_Others_Color, value: "Color" }
    ];

    // The Lightbar Color part's ComboBoxItems in their order and words,
    // each Tag the name of a MacroLightbarHoldMode (15152-15153) or a
    // MacroLightbarColorSource (15162-15164, MacroItem.cs 8008-8033).
    var LIGHTBAR_HOLDS = [
        { text: SW.Macro_LightbarHold_Reactive, value: "Reactive" },
        { text: SW.Macro_LightbarHold_Sticky, value: "Sticky" }
    ];
    var LIGHTBAR_SOURCES = [
        { text: SW.Macro_LightbarColorSource_Fixed, value: "Fixed" },
        { text: SW.Macro_LightbarColorSource_RandomHue, value: "RandomHue" },
        { text: SW.Macro_LightbarColorSource_PaletteStep, value: "PaletteStep" }
    ];
    // The Rumble part's ComboBoxItems in their order and words, each Tag
    // the name of a MacroRumbleHoldMode (15414-15415, MacroItem.cs
    // 7996-8005).
    var RUMBLE_HOLDS = [
        { text: SW.Macro_RumbleHold_Reactive, value: "Reactive" },
        { text: SW.Macro_RumbleHold_Sticky, value: "Sticky" }
    ];

    // The trigger effect parts' ComboBoxItems in their order and words,
    // each Tag the name of a MacroTriggerEffectSide (15484-15486 and
    // 15557-15559) or a MacroTriggerEffectHold (15527-15529,
    // TriggerEffectCatalog.cs 13-30).
    var TRIGGER_SIDES = [
        { text: SW.MacroAction_TriggerEffect_SideRight, value: "Right" },
        { text: SW.MacroAction_TriggerEffect_SideLeft, value: "Left" },
        { text: SW.MacroAction_TriggerEffect_SideBoth, value: "Both" }
    ];
    var TRIGGER_HOLDS = [
        { text: SW.MacroAction_TriggerEffect_HoldRelease, value: "UntilRelease" },
        { text: SW.MacroAction_TriggerEffect_HoldDuration, value: "Duration" },
        { text: SW.MacroAction_TriggerEffect_HoldStopped, value: "UntilStopped" }
    ];

    // The Lightbar Mode Set part's ComboBoxItems in their order and words,
    // each Tag the name of a LightbarMode (PadPage.xaml 15267-15284,
    // DeviceSlotConfig.cs 2232-2270). Left out, since the box cannot see
    // the PC's display: Screen Color (15275), which reads the picture on
    // it. A step from a PC that sets it leaves the lights dark here, so the
    // list shows Off, as the Lighting card does (pages/pad-lights.js,
    // shownLightbarMode), and the step keeps its mode.
    var LIGHTBAR_MODES = [
        { text: SW.Pad_Lighting_Mode_PlayerNumber, value: "PlayerNumber" },
        { text: SW.Pad_Lighting_Mode_Off, value: "Off" },
        { text: SW.Pad_Lighting_Mode_Static, value: "Static" },
        { text: SW.Pad_Lighting_Mode_Breathing, value: "Breathing" },
        { text: SW.Pad_Lighting_Mode_Strobe, value: "Strobe" },
        { text: SW.Pad_Lighting_Mode_Rainbow, value: "Rainbow" },
        { text: SW.Pad_Lighting_Mode_ColorCycle, value: "ColorCycle" },
        { text: SW.Pad_Lighting_Mode_Battery, value: "Battery" },
        { text: SW.Pad_Lighting_Mode_AudioPulse, value: "AudioPulse" },
        { text: SW.Pad_Lighting_Mode_AudioPulseRandom, value: "AudioPulseRandom" },
        { text: SW.Pad_Lighting_Mode_AudioPulseRainbow, value: "AudioPulseRainbow" },
        { text: SW.Pad_Lighting_Mode_AudioThresholds, value: "AudioThresholds" },
        { text: SW.Pad_Lighting_Mode_AudioGradient, value: "AudioGradient" },
        { text: SW.Pad_Lighting_Mode_AudioCrossFade, value: "AudioCrossFade" },
        { text: SW.Pad_Lighting_Mode_InputReactive, value: "InputReactive" },
        { text: SW.Pad_Lighting_Mode_InputReactiveCycle, value: "InputReactiveCycle" },
        { text: SW.Pad_Lighting_Mode_InputReactiveFixed, value: "InputReactiveFixed" }
    ];

    // A palette color (15202-15220): a Border of 1 in the disabled text
    // color with corners 4, 6 inside and 6 from the next. In it, the
    // remove button at the right, 4 over the picker: EmberIconButtonHot
    // (App.xaml 798-800) with E738 at 12 in the tertiary color, drawn as
    // pages/pad-sticks.js draws the same button. It runs the step's
    // RemoveLightbarPaletteColorCommand with the color as its parameter.
    // Then the color's picker, bound to its R, G and B.
    function paletteColor(src, a, entry) {
        var box = h("div", "macro-actions-palette-color");
        var remove = h("button", "ui-button icon icon-hot macro-actions-palette-remove");
        remove.type = "button";
        remove.title = SW.Pad_Lighting_RemoveColor;
        remove.setAttribute("aria-label", SW.Pad_Lighting_RemoveColor);
        var glyph = el("i", "macro-actions-palette-glyph", null, remove);
        glyph.setAttribute("data-ui", "SymbolIcon");
        glyph.setAttribute("data-symbol", "Subtract24");
        glyph.setAttribute("data-size", "16");
        box.appendChild(tag(K.commandButton(src, remove, a, "RemoveLightbarPaletteColorCommand", entry), 15206));
        box.appendChild(tag(K.colorPicker(src, entry, ["R", "G", "B"]), 15214));
        return box;
    }

    // The palette (15187-15226): its title semibold, 4 over its help, the
    // help 4 over the colors, the colors side by side and wrapping, 4 over
    // Add Color, a plain Button padded 8,2 at the left that runs
    // AddLightbarPaletteColorCommand. The whole stands 6 over what
    // follows. The list arrives whole each time a color comes or goes. An
    // ItemsControl keeps the container of an item that stays, so a color
    // that stays keeps its picker, and a color new to the list gets its
    // own, with its own Source.
    function lightbarPalette(src, a) {
        var part = K.stack("macro-actions-palette");
        showWhile(src, a, "IsLightbarPaletteVisible", part);
        el("div", "macro-actions-palette-title", SW.Macro_LightbarPalette_Label, part);
        part.appendChild(note(SW.Macro_LightbarPalette_Empty, "macro-actions-palette-help"));
        var wrap = el("div", "macro-actions-palette-colors", null, part), held = new Map();
        function fill() {
            var next = new Map();
            K.list(a.LightbarPalette).forEach(function (entry) {
                if (!entry || typeof entry !== "object" || entry.$id === undefined || next.has(entry.$id)) return;
                var kept = held.get(entry.$id);
                if (!kept || kept.entry !== entry) {
                    var csrc = new K.Source();
                    kept = { entry: entry, src: csrc, node: paletteColor(csrc, a, entry) };
                }
                next.set(entry.$id, kept);
                wrap.appendChild(kept.node);
            });
            held.forEach(function (kept, id) {
                if (next.get(id) === kept) return;
                kept.src.close();
                kept.node.remove();
            });
            held = next;
            // The first drawing is upgraded with the part.
            if (UI && UI.upgrade && wrap.isConnected) UI.upgrade(wrap);
        }
        fill();
        src.watch(a, "LightbarPalette", function () { src.frame(fill); });
        src.offs.push(function () { held.forEach(function (kept) { kept.src.close(); }); });
        var add = h("button", "ui-button macro-actions-palette-add", SW.Pad_Lighting_AddColor);
        add.type = "button";
        part.appendChild(tag(K.commandButton(src, add, a, "AddLightbarPaletteColorCommand"), 15223));
        return part;
    }

    // A plain Button of the Play Sound step, padded 8,2 with 6 before it
    // (15576-15579).
    function soundButton(words) {
        var b = h("button", "ui-button macro-actions-sound-button", words);
        b.type = "button";
        return b;
    }

    // A row of a Slider 220 wide from o.min, 0 unless set, to o.max with no
    // ticks, the box beside it at FieldValueEdit's own margin, written when
    // it loses the focus, its unit and its reset: Lightbar Color's times
    // (15231-15249), Rumble's motors and times (15420-15461) and the
    // trigger effect's Time (15533-15543). Each binds an int, which the
    // Slider's double reaches as WPF's binding converts it (pad-kit.js,
    // uiSlider), and each reads as the row's words, which its label and its
    // reset's SettingLabel carry alike (Common/AccessibleNames.cs 640-688).
    // The trigger effect's Slider and box carry the same words as names of
    // their own (15538 and 15540). o: { prop, words, min, max, unit,
    // slider, box, reset, and flag, the member the row shows while where
    // the markup binds its Visibility }.
    function wideRow(src, a, o) {
        var row = line();
        if (o.flag) showWhile(src, a, o.flag, row);
        row.appendChild(label(o.words));
        row.appendChild(tag(K.uiSlider(src, a, o.prop, {
            min: o.min == null ? 0 : o.min, max: o.max, int: true, cls: "macro-actions-wide-slider", label: o.words
        }), o.slider));
        row.appendChild(tag(K.valueEdit(src, a, o.prop, { int: true, label: o.words }), o.box));
        row.appendChild(K.unit(o.unit));
        row.appendChild(settingReset(src, a, o.prop, o.words, o.reset));
        return row;
    }

    // The Trigger row both trigger effect parts open with (15479-15489 and
    // 15552-15562): Trigger, 180 wide at the least, SelectedValue bound to
    // TriggerEffectSide by each item's Tag, named Trigger, with its reset.
    // pf: { combo, reset }, their lines.
    function triggerSide(src, a, pf) {
        var row = line();
        row.appendChild(label(SW.MacroAction_TriggerEffect_Side));
        row.appendChild(tag(fixedCombo(src, a, "TriggerEffectSide", TRIGGER_SIDES,
            { minWidth: 180, label: SW.MacroAction_TriggerEffect_Side }), pf.combo));
        row.appendChild(settingReset(src, a, "TriggerEffectSide", SW.MacroAction_TriggerEffect_Side, pf.reset));
        return row;
    }

    // The object whose Kinds is TriggerEffectCatalog.Kinds, the effects the
    // picker lists (TriggerEffectCatalog.cs 113-167), which the box sends
    // on the page's root (model/PageRoot.cs, TriggerEffectCatalog), or null
    // while it has not.
    function triggerCatalog() {
        var r = root(), c = r && r.TriggerEffectCatalog;
        return c && typeof c === "object" && K.sent(c, "Kinds") ? c : null;
    }

    // A parameter's row (15503-15514). Its Label comes first. The Slider
    // after it is 180 wide from the row's Min to its Max, snapped to whole
    // steps, and its keys move it by its SmallChange and LargeChange, both
    // 1. The box beside it, at FieldValueEdit's own margin, writes when it
    // loses the focus. The reset runs the row's ResetValueCommand. The
    // Slider and the box take the Label as their names, and the reset
    // takes it as its SettingLabel. Value is an int the setter holds to Min
    // through Max and writes into the step's values
    // (TriggerEffectCatalog.cs 213-249). A change of language raises Label
    // (MacroItem.cs 2952-2954).
    function triggerRow(src, row) {
        var node = tag(line(), 15503);
        var name = node.appendChild(label(""));
        var slider = node.appendChild(tag(K.uiSlider(src, row, "Value", {
            min: row.Min, max: row.Max, snap: true, tick: 1, small: 1, large: 1, int: true, cls: "macro-actions-slider"
        }), 15505));
        var box = node.appendChild(tag(K.valueEdit(src, row, "Value", { int: true }), 15509));
        var reset = tag(K.settingReset(src, row, "ResetValueCommand", ""), 15511);
        node.appendChild(resetPart(reset));
        function named(v) {
            var words = v == null ? "" : String(v);
            name.textContent = words;
            slider.setAttribute("aria-label", words);
            box.setAttribute("aria-label", words);
            reset.setAttribute("data-setting-label", words);
            if (reset.boxReset) reset.boxReset.sync();
        }
        named(row.Label);
        src.watch(row, "Label", named);
        return node;
    }

    // The parameters' rows (15500-15517): an ItemsControl over
    // TriggerEffectRows, one row per parameter of the effect in the
    // encoder's order, which a change of effect makes anew (MacroItem.cs
    // 4632-4653). The list arrives whole each time it changes. The same
    // rows in the same order leave the rows alone, so a box being typed in
    // keeps the focus. Otherwise a row that stays keeps its container, as
    // an ItemsControl keeps it, a new row gets its own, with its own
    // Source, and a row that goes takes its Source with it.
    function triggerRows(src, a) {
        var wrap = tag(h("div", null), 15500), held = new Map(), order = [];
        function fill() {
            var list = K.list(a.TriggerEffectRows).filter(function (row) {
                return row && typeof row === "object" && row.$id !== undefined;
            });
            if (list.length === order.length && list.every(function (row, i) { return row === order[i]; })) return;
            var next = new Map();
            list.forEach(function (row) {
                if (next.has(row.$id)) return;
                var kept = held.get(row.$id);
                if (!kept || kept.row !== row) {
                    var rsrc = new K.Source();
                    kept = { row: row, src: rsrc, node: triggerRow(rsrc, row) };
                }
                next.set(row.$id, kept);
                wrap.appendChild(kept.node);
            });
            held.forEach(function (kept, id) {
                if (next.get(id) === kept) return;
                kept.src.close();
                kept.node.remove();
            });
            held = next;
            order = list;
            // The first drawing is upgraded with the part.
            if (UI && UI.upgrade && wrap.isConnected) UI.upgrade(wrap);
        }
        fill();
        src.watch(a, "TriggerEffectRows", function () { src.frame(fill); });
        src.offs.push(function () { held.forEach(function (kept) { kept.src.close(); }); });
        return wrap;
    }

    // The step's key picker (MacroItem.cs 4742), or null where the box
    // sent none.
    function keyPicker(a) {
        var p = a.KeyTargetPicker;
        return p && typeof p === "object" ? p : null;
    }

    // The key picture (14765-14766 and 14873-14874): PadForge's
    // KeyLightsView of the picker, left-aligned and 4 over what follows it,
    // which a screen reader calls by the Keys label (pages/key-lights.js).
    // The box sends the picture as the step's KeyLights.Picture
    // (model/KeyLights.cs). Under it, while the picker picks by
    // pressing keys, the line that says how (14767-14769 and 14875-14877):
    // ember, wrapping, 4 over the buttons, in the window's 13.
    function keyPicture(src, part, a, picker, lines) {
        var holder = a.KeyLights && typeof a.KeyLights === "object" ? a.KeyLights : null;
        if (holder) part.appendChild(tag(KL.picture(src, holder, picker, SW.MacroAction_KeyColors_Keys), lines[0]));
        part.appendChild(tag(KL.pickHint(src, picker, SW.Pad_Lighting_KeyColors_PickHint, "macro-actions-pick-hint"), lines[1]));
    }

    // The picker's buttons (14770-14789 and 14878-14891): Buttons padded
    // 8,2 with 6 after each and under it, in a WrapPanel 6 over what
    // follows, each running one of the picker's commands. The groups pick
    // their keys in place of what was picked, in their lists' order
    // (KeyTargetPickerViewModel.cs 78-84 and 151-160,
    // KeyColorsCardViewModel.cs 66-72), All Keys every key of the picker's
    // map in its order, and Clear Selection none. A saved target the map
    // has no light for is kept (194 and 201-211), such as F13, which neither
    // full-size layout of the generic map has (255-275). Each entry is the
    // command, its words and its line. Last, Select by Pressing Keys
    // (pages/key-lights.js, pickToggle) at toggleLine, padded 8,2 with 6
    // after it and under it (14785-14788 and 14887-14890).
    function pickButtons(src, picker, buttons, toggleLine) {
        var wrap = h("div", "macro-actions-pick-buttons");
        for (var i = 0; i < buttons.length; i++) {
            var b = h("button", "ui-button macro-actions-pick-button", buttons[i][1]);
            b.type = "button";
            wrap.appendChild(tag(K.commandButton(src, b, picker, buttons[i][0]), buttons[i][2]));
        }
        wrap.appendChild(tag(KL.pickToggle(src, picker, SW.Pad_Lighting_KeyColors_PickByPressing,
            SW.Pad_Lighting_KeyColors_PickByPressing_Tooltip, "macro-actions-pick-toggle"), toggleLine));
        return wrap;
    }

    // WPF-UI's CheckBox (wpfui 4.3.0 CheckBox.xaml 29-224, PadForge's
    // implicit style App.xaml 1185-1187) for an option of a list the box
    // sends: its words the option's Label, its check the option's
    // IsChecked, which it writes as the TwoWay binding does. It is the
    // shared CheckBox (controls/controls.js), and a check the box sets
    // is drawn in as a press draws it.
    function optionBox(src, option) {
        var lab = h("label", "ui-check");
        lab.setAttribute("data-ui", "CheckBox");
        var input = el("input", null, null, lab);
        input.type = "checkbox";
        var words = el("span", "ui-check-text", null, lab);
        if (UI && UI.upgrade) UI.upgrade(lab);
        function shown(v) {
            input.checked = v === true;
            if (UI && UI.refresh) UI.refresh(input);
        }
        function named(v) { words.textContent = v == null ? "" : String(v); }
        shown(option.IsChecked);
        named(option.Label);
        input.addEventListener("change", function () {
            src.set(option, "IsChecked", input.checked);
            src.settle(option, "IsChecked", shown);
        });
        src.watch(option, "IsChecked", shown);
        src.watch(option, "Label", named);
        return lab;
    }

    // A mode cycle step's fields, the shape StepFieldsLightbarModeCycle
    // (15291-15315) and StepFieldsPointerModeCycle (15318-15342) share: the
    // step's name with the reset that runs the action's reset command with
    // no parameter, the hint 6 over the boxes, then a CheckBox for each of
    // the action's options in a WrapPanel. A box writes its option's
    // IsChecked, whose setter adds its mode to the action's cycle CSV or
    // takes it out. o: { options (the list's member), command (the
    // reset's), words (the step's name), hint, reset and box (their
    // PadPage.xaml lines), leftOut (the Modes whose boxes the page leaves
    // out, if any) }.
    function modeCycle(src, a, o) {
        var part = K.stack();
        var row = part.appendChild(line());
        row.appendChild(label(o.words));
        row.appendChild(resetPart(tag(K.settingReset(src, a, o.command, o.words), o.reset)));
        part.appendChild(note(o.hint, "macro-actions-cycle-hint"));
        var grid = el("div", "macro-actions-buttons macro-actions-cycle-modes", null, part), osrc = null;
        function fill() {
            if (osrc) osrc.close();
            osrc = new K.Source();
            grid.textContent = "";
            K.list(a[o.options]).forEach(function (option) {
                if (!option || typeof option !== "object" || option.$id === undefined) return;
                if (o.leftOut && o.leftOut.indexOf(option.Mode) >= 0) return;
                grid.appendChild(tag(optionBox(osrc, option), o.box));
            });
        }
        fill();
        src.watch(a, o.options, function () { src.frame(fill); });
        src.offs.push(function () { if (osrc) osrc.close(); });
        return part;
    }

    // The row that names one Screen Overlay or one crosshair by its number,
    // or every one of them, by the list the box sends in choices.
    function targetRow(src, a, member, choices, words, pf, reset) {
        var row = line();
        row.appendChild(label(words));
        row.appendChild(tag(picker(src, a, member, {
            items: function () { return a[choices]; }, watch: [a, choices],
            minWidth: 180, sizeToItems: true, label: words
        }), pf));
        row.appendChild(settingReset(src, a, member, words, reset));
        return row;
    }

    // The fields of the open step
    // StepFields (16031-16144): the Type row, then a ShownPart for each
    // group of fields, in the markup's order, each shown by a flag of the
    // action. A ShownPart builds its template the first time its flag is
    // on and keeps it, collapsed, while the flag is off (Controls/
    // ShownPart.cs). A part's members are listed beside it, and it is
    // built once the box sends every one of them and, where the part has
    // ready, once ready finds what the part reads from the page's root.
    var PARTS = [
        // StepFieldsDisconnectController (14273-14300), 6 under
        // it: the target, the device while the target is one device, and
        // the caveat. The device list is worked out on each read and raised
        // only with the step's type (MacroItem.cs 3070 and 5520-5556), so
        // the box is asked to read it as the part is made, where WPF reads
        // it.
        {
            flag: "IsDisconnectControllerType",
            members: ["DisconnectTarget", "IsDisconnectSpecificDevice", "DisconnectDeviceOptions", "DisconnectDeviceGuid"],
            build: function (src, a) {
                var part = K.stack("macro-actions-part");
                var row = el("div", "row-option-line", null, part);
                row.appendChild(label(SW.MacroDisconnect_Target_Label));
                row.appendChild(tag(fixedCombo(src, a, "DisconnectTarget", [
                    { text: SW.MacroDisconnect_TriggeringDevice, value: "TriggeringDevice" },
                    { text: SW.MacroDisconnect_SpecificDevice, value: "SpecificDevice" },
                    { text: SW.MacroDisconnect_SlotDevices, value: "SlotDevices" },
                    { text: SW.MacroDisconnect_AllDevices, value: "AllDevices" }
                ], {
                    minWidth: 220, sizeToItems: true, label: SW.MacroDisconnect_Target_Label,
                    tip: SW.MacroAction_DisconnectController_Tooltip
                }), 14277));
                row.appendChild(settingReset(src, a, "DisconnectTarget", SW.MacroDisconnect_Target_Label, 14286));
                // The device (14288-14295): the options by Name, writing
                // Guid, 220 wide.
                var device = el("div", "row-option-line", null, part);
                device.appendChild(label(SW.MacroDisconnect_Device_Label));
                device.appendChild(tag(picker(src, a, "DisconnectDeviceGuid", {
                    items: function () { return a.DisconnectDeviceOptions; },
                    display: "Name", value: "Guid", width: 220, label: SW.MacroDisconnect_Device_Label,
                    watch: [a, "DisconnectDeviceOptions"]
                }), 14290));
                device.appendChild(settingReset(src, a, "DisconnectDeviceGuid", SW.MacroDisconnect_Device_Label, 14294));
                src.reread(a, "DisconnectDeviceOptions");
                showWhile(src, a, "IsDisconnectSpecificDevice", device);
                part.appendChild(note(SW.MacroDisconnect_Caveat));
                return part;
            }
        },
        // Left out: StepFieldsRunProgram, the program, its arguments and its
        // working folder (PadPage.xaml 14301-14331), since the step starts a
        // program on the PC.

        // StepFieldsTextBlock (14339-14362), 6 under it: the text,
        // 220 by 64, written as it is typed, its label at the row's top 12
        // down, and the delay between letters in ms, written when its box
        // loses the focus.
        {
            flag: "IsTextBlockType",
            members: ["TextContent", "TextPerCharDelayMs"],
            build: function (src, a) {
                var part = K.stack("macro-actions-part");
                var row = el("div", "row-option-line", null, part);
                row.appendChild(label(SW.MacroAction_TextBlock_Text)).classList.add("macro-actions-label-top");
                row.appendChild(tag(liveText(src, a, "TextContent", {
                    multiline: true, width: 220, height: 64, label: SW.MacroAction_TextBlock_Text,
                    tip: SW.MacroAction_TextBlock_Tooltip
                }), 14343));
                row.appendChild(settingReset(src, a, "TextContent", SW.MacroAction_TextBlock_Text, 14348));
                var delay = el("div", "row-option-line", null, part);
                delay.appendChild(label(SW.MacroAction_TextBlock_Delay, SW.MacroAction_TextBlock_Delay_Tooltip));
                delay.appendChild(tag(K.valueEdit(src, a, "TextPerCharDelayMs", {
                    int: true, cls: "macros-field", label: SW.MacroAction_TextBlock_Delay,
                    tip: SW.MacroAction_TextBlock_Delay_Tooltip
                }), 14356));
                delay.appendChild(K.unit(SW.Common_Ms));
                delay.appendChild(settingReset(src, a, "TextPerCharDelayMs", SW.MacroAction_TextBlock_Delay, 14359));
                return part;
            }
        },
        // StepFieldsSetGyroEngaged (14364-14378): the mode.
        {
            flag: "IsSetGyroEngagedType",
            members: ["SetGyroEngagedMode"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.Macro_SetGyroEngaged_Mode_Label));
                row.appendChild(tag(fixedCombo(src, a, "SetGyroEngagedMode", [
                    { text: SW.Macro_SetGyroEngaged_Toggle, value: "Toggle" },
                    { text: SW.Macro_SetGyroEngaged_On, value: "On" },
                    { text: SW.Macro_SetGyroEngaged_Off, value: "Off" }
                ], {
                    minWidth: 160, sizeToItems: true, label: SW.Macro_SetGyroEngaged_Mode_Label,
                    tip: SW.Macro_SetGyroEngaged_Tooltip
                }), 14367));
                row.appendChild(settingReset(src, a, "SetGyroEngagedMode", SW.Macro_SetGyroEngaged_Mode_Label, 14376));
                return row;
            }
        },
        // StepFieldsGyroRecenter (14382-14388), StepFieldsComboBreak
        // (14392-14398) and StepFieldsCenterMouseSteering (14402-14408): a
        // note each, of what one fire does.
        { flag: "IsGyroRecenterType", members: [], build: function () { return note(SW.MacroAction_GyroRecenter_Tooltip); } },
        { flag: "IsComboBreakType", members: [], build: function () { return note(SW.MacroAction_ComboBreak_Tooltip); } },
        { flag: "IsCenterMouseSteeringType", members: [], build: function () { return note(SW.MacroAction_CenterMouseSteering_Tooltip); } },
        // Left out, since each places the pointer on the PC's screen:
        // StepFieldsMouseRecenter, StepFieldsMouseFixPosition,
        // StepFieldsMouseLimitRegion and
        // StepFieldsMoveMouseToScreenPosition (PadPage.xaml 14410-14516).

        // StepFieldsMouseNudge (14520-14536), 6 under it: the offsets
        // in pixels, signed, each written when its box loses the focus,
        // and the caveat. StringFormat F0 on an int shows the whole
        // number, as the box sends it.
        {
            flag: "IsMouseNudgeType",
            members: ["NudgeDx", "NudgeDy"],
            build: function (src, a) {
                var part = K.stack("macro-actions-part");
                var dx = el("div", "row-option-line", null, part);
                dx.appendChild(label(SW.Macro_NudgeDx_Label));
                dx.appendChild(tag(K.valueEdit(src, a, "NudgeDx", {
                    int: true, cls: "macros-field", label: SW.Macro_NudgeDx_Label
                }), 14524));
                dx.appendChild(settingReset(src, a, "NudgeDx", SW.Macro_NudgeDx_Label, 14525));
                var dy = el("div", "row-option-line", null, part);
                dy.appendChild(label(SW.Macro_NudgeDy_Label));
                dy.appendChild(tag(K.valueEdit(src, a, "NudgeDy", {
                    int: true, cls: "macros-field", label: SW.Macro_NudgeDy_Label
                }), 14529));
                dy.appendChild(settingReset(src, a, "NudgeDy", SW.Macro_NudgeDy_Label, 14530));
                return part;
            }
        },
        // StepFieldsCycleTapList (14540-14555), 6 under it: the
        // steps, 220 wide, written when the box loses the focus, and Wrap.
        {
            flag: "IsCycleTapListType",
            members: ["CycleStepsCsv", "CycleWrap"],
            build: function (src, a) {
                var part = K.stack("macro-actions-part");
                var row = el("div", "row-option-line", null, part);
                row.appendChild(label(SW.Macro_CycleSteps_Label));
                var steps = row.appendChild(tag(K.textEdit(src, a, "CycleStepsCsv", { cls: "macro-actions-text", label: SW.Macro_CycleSteps_Label }), 14544));
                steps.style.width = "220px";
                row.appendChild(settingReset(src, a, "CycleStepsCsv", SW.Macro_CycleSteps_Label, 14546));
                var wrap = el("div", "row-option-line", null, part);
                wrap.appendChild(label(SW.Macro_CycleWrap_Label));
                wrap.appendChild(tag(K.switchCheck(src, a, "CycleWrap", SW.Macro_CycleWrap_Label), 14550));
                wrap.appendChild(settingReset(src, a, "CycleWrap", SW.Macro_CycleWrap_Label, 14552));
                return part;
            }
        },
        // StepFieldsPulseCapable (14560-14567), for the four toggle
        // latches: Pulse While Latched, its tooltip on the label and on
        // the switch. Its setter raises IsRepeatIntervalType (MacroItem.cs
        // 5956-5970), which shows the Interval rows below.
        {
            flag: "IsPulseCapableType",
            members: ["PulseWhileLatched"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.Macro_PulseWhileLatched, SW.Macro_PulseWhileLatched_Tooltip));
                row.appendChild(tag(K.switchCheck(src, a, "PulseWhileLatched", SW.Macro_PulseWhileLatched,
                    SW.Macro_PulseWhileLatched_Tooltip), 14563));
                row.appendChild(settingReset(src, a, "PulseWhileLatched", SW.Macro_PulseWhileLatched, 14565));
                return row;
            }
        },
        // StepFieldsRepeatInterval (14571-14578): the interval in ms,
        // written when its box loses the focus, and a ResetButton running
        // the action's ResetIntervalMsCommand (MacroItem.cs 5992-5993).
        // The setter holds the interval to 10 through 1000 (5861-5869).
        {
            flag: "IsRepeatIntervalType",
            members: ["IntervalMs"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.Macro_RepeatInterval_Label));
                row.appendChild(tag(K.valueEdit(src, a, "IntervalMs", {
                    int: true, cls: "macros-field", label: SW.Macro_RepeatInterval_Label
                }), 14574));
                row.appendChild(K.unit(SW.Common_Ms));
                row.appendChild(commandReset(src, a, "ResetIntervalMsCommand", SW.Macro_Reset_Interval, 14576));
                return row;
            }
        },
        // StepFieldsRepeatInterval2 (14584-14591), shown by the same
        // flag: Pressure-Scaled Rate, its tooltip on the label and on the
        // switch.
        {
            flag: "IsRepeatIntervalType",
            members: ["PressureScaledRate"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.Macro_PressureScaledRate, SW.Macro_PressureScaledRate_Tooltip));
                row.appendChild(tag(K.switchCheck(src, a, "PressureScaledRate", SW.Macro_PressureScaledRate,
                    SW.Macro_PressureScaledRate_Tooltip), 14587));
                row.appendChild(settingReset(src, a, "PressureScaledRate", SW.Macro_PressureScaledRate, 14589));
                return row;
            }
        },
        // StepFieldsPressureTurboRows (14592-14663), shown while the repeat
        // rate follows a pressure (ShowsPressureTurboRows, MacroItem.cs
        // 6085): the slow interval in ms, the rate curve, the ramp's start
        // and end in percent, the device and the axis the rate follows, and
        // the hint. Each box writes when it loses the focus. The setters
        // hold the slow interval to 10 through 2000, the start to 0 through
        // 99 and the end to 1 through 100 (6025-6069), and the three
        // ResetButtons run the action's own commands (6071-6079 and
        // 6102-6107).
        {
            flag: "ShowsPressureTurboRows",
            members: ["SlowIntervalMs", "TurboRateCurveOptions", "TurboRateCurve", "PressureStartPercent", "PressureEndPercent"]
                .concat(SOURCE_MEMBERS),
            build: function (src, a, pad) {
                var part = K.stack("macro-actions-turbo");
                var slow = el("div", "row-option-line", null, part);
                slow.appendChild(label(SW.Macro_SlowInterval_Label, SW.Macro_SlowInterval_Tooltip));
                slow.appendChild(tag(K.valueEdit(src, a, "SlowIntervalMs", {
                    int: true, cls: "macros-field", label: SW.Macro_SlowInterval_Label
                }), 14596));
                slow.appendChild(K.unit(SW.Common_Ms));
                slow.appendChild(commandReset(src, a, "ResetSlowIntervalMsCommand", SW.Macro_Reset_SlowInterval, 14598));
                // The curve (14602-14606): the options by Display, writing
                // Value, 150 wide at the least.
                var curve = el("div", "row-option-line", null, part);
                curve.appendChild(label(SW.Macro_TurboRateCurve_Label));
                curve.appendChild(tag(picker(src, a, "TurboRateCurve", {
                    items: function () { return a.TurboRateCurveOptions; },
                    minWidth: 150, label: SW.Macro_TurboRateCurve_Label,
                    watch: [a, "TurboRateCurveOptions"]
                }), 14602));
                curve.appendChild(settingReset(src, a, "TurboRateCurve", SW.Macro_TurboRateCurve_Label, 14607));
                var start = el("div", "row-option-line", null, part);
                start.appendChild(label(SW.Macro_PressureStart_Label, SW.Macro_PressureStart_Tooltip));
                start.appendChild(tag(K.valueEdit(src, a, "PressureStartPercent", {
                    int: true, cls: "macros-field", label: SW.Macro_PressureStart_Label
                }), 14614));
                start.appendChild(K.unit("%"));
                start.appendChild(commandReset(src, a, "ResetPressureStartCommand", SW.Macro_Reset_RampStart, 14616));
                var end = el("div", "row-option-line", null, part);
                end.appendChild(label(SW.Macro_PressureEnd_Label, SW.Macro_PressureEnd_Tooltip));
                end.appendChild(tag(K.valueEdit(src, a, "PressureEndPercent", {
                    int: true, cls: "macros-field", label: SW.Macro_PressureEnd_Label
                }), 14620));
                end.appendChild(K.unit("%"));
                end.appendChild(commandReset(src, a, "ResetPressureEndCommand", SW.Macro_Reset_RampEnd, 14622));
                sourceRows(src, a, pad, part, { device: 14626, deviceReset: 14632, axis: 14636, record: 14642, clear: 14648, axisReset: 14657 });
                part.appendChild(note(SW.Macro_PressureTurboHint, "macro-actions-turbo-hint"));
                return part;
            }
        },
        // StepFieldsAnyVcButton (14667-14688), 6 under it: Buttons, its
        // reset running the action's ResetButtonSelectionCommand with no
        // parameter (MacroAction.ResetCollections.cs 8-16), then a
        // CheckBox for each of ButtonOptions in a WrapPanel (14673-14686).
        // A box writes its option's IsChecked, whose setter sets or clears
        // the option's bit of ButtonFlags (MacroItem.cs 8624-8635). The
        // macro's button style, button count and profile each make the
        // list anew (3602, 3624 and 3645), and the boxes are made anew
        // with it.
        {
            flag: "IsAnyVcButtonType",
            members: ["ButtonOptions"],
            build: function (src, a) {
                var part = K.stack("macro-actions-part");
                var row = el("div", "row-option-line", null, part);
                row.appendChild(label(SW.Macro_Buttons));
                row.appendChild(resetPart(tag(K.settingReset(src, a, "ResetButtonSelectionCommand", SW.Macro_Buttons), 14671)));
                var grid = el("div", "macro-actions-buttons", null, part), bsrc = null;
                function fill() {
                    if (bsrc) bsrc.close();
                    bsrc = new K.Source();
                    grid.textContent = "";
                    K.list(a.ButtonOptions).forEach(function (o) {
                        if (o && typeof o === "object" && o.$id !== undefined) grid.appendChild(tag(optionBox(bsrc, o), 14681));
                    });
                }
                fill();
                src.watch(a, "ButtonOptions", function () { src.frame(fill); });
                src.offs.push(function () { if (bsrc) bsrc.close(); });
                return part;
            }
        },
        // StepFieldsAnyKey (14690-14716), 6 under it: the key combo,
        // written as it is typed, then the key picker and Clear, and under
        // them the hint, both in the control column. A key picked is
        // added to the combo, and the setter puts the picker back at None
        // so the same key can be added again (MacroItem.cs 4072-4085).
        // Clear runs ClearKeyStringCommand (4097-4102).
        {
            flag: "IsAnyKeyType",
            members: ["KeyString", "VirtualKeyChoices", "SelectedKeyToAdd"],
            build: function (src, a) {
                var part = K.stack("macro-actions-part");
                var row = el("div", "row-option-line", null, part);
                row.appendChild(label(SW.Macro_KeyCombo));
                var combo = row.appendChild(tag(liveText(src, a, "KeyString", {
                    label: SW.Macro_KeyCombo, tip: SW.Macro_KeyComboTooltip
                }), 14694));
                combo.classList.add("macro-actions-key-combo");
                row.appendChild(settingReset(src, a, "KeyString", SW.Macro_KeyCombo, 14696));
                // The picker (14703-14708): the keys by DisplayName,
                // writing Key, 180 wide at the least, its open list 300
                // tall at the most. Clear (14709-14710) is a plain Button.
                var pick = el("div", "macro-actions-key-pick", null, part);
                var keys = pick.appendChild(tag(picker(src, a, "SelectedKeyToAdd", {
                    items: function () { return a.VirtualKeyChoices; },
                    display: "DisplayName", value: "Key", minWidth: 180, label: SW.Macro_KeyCombo,
                    watch: [a, "VirtualKeyChoices"]
                }), 14703));
                keys.setAttribute("data-max-drop-height", "300");
                var clear = h("button", "ui-button macro-actions-clear", SW.Common_Clear);
                clear.type = "button";
                pick.appendChild(tag(K.commandButton(src, clear, a, "ClearKeyStringCommand"), 14709));
                part.appendChild(note(SW.Macro_KeyComboHint, "macro-actions-key-hint"));
                return part;
            }
        },
        // StepFieldsDuration (14718-14725): the duration in ms, written
        // when its box loses the focus, as a TextBox's Text binds unless
        // told otherwise. The setter keeps it at 0 or more (MacroItem.cs
        // 4110-4118).
        {
            flag: "IsDurationType",
            members: ["DurationMs"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.Macro_Duration));
                row.appendChild(tag(K.valueEdit(src, a, "DurationMs", {
                    int: true, cls: "macros-field", label: SW.Macro_Duration
                }), 14721));
                row.appendChild(K.unit(SW.Common_Ms));
                row.appendChild(settingReset(src, a, "DurationMs", SW.Macro_Duration, 14723));
                return row;
            }
        },
        // StepFieldsSetChromaColor (14730-14750): the color, 4 over the
        // swatch, 6 over the hint. The color is the step's LightbarR,
        // LightbarG and LightbarB, each 255 until set (MacroItem.cs
        // 4335-4366). The StackPanel has no margin of its own.
        {
            flag: "IsSetChromaColorType",
            members: ["LightbarR", "LightbarG", "LightbarB"],
            build: function (src, a) {
                var part = K.stack("macro-actions-chroma");
                part.appendChild(tag(K.colorPicker(src, a, ["LightbarR", "LightbarG", "LightbarB"]), 14732));
                part.appendChild(swatch(src, a));
                part.appendChild(note(SW.MacroAction_SetChromaColor_Hint));
                return part;
            }
        },
        // StepFieldsSetKeyColors (14757-14864). Keys: its label, the Every
        // Light switch, which writes the picker's AllLights
        // (KeyTargetPickerViewModel.cs 107-117), and the reset of
        // KeyColorTargets. Then the key picture and the line under it
        // (keyPicture), and the picker's buttons with Select by Pressing
        // Keys last (pickButtons). The warning
        // that the action names no light (14790-14793) is 12 in the caution
        // color, 6 over the color, and the color is 4 over its swatch, which
        // is 8 over the rows. Then Style, Holds while the action is steady
        // (IsKeyColorHoldShown), Time while it runs for a time
        // (IsKeyColorTimed, MacroItem.cs 4775-4784) and Other Lights, each
        // picker 240 wide at the least. Time's Slider is 220 wide, 0 to 100
        // on LogScaleConverter with 600000, with no ticks and no snap. Its
        // keys move it by its SmallChange, 1, and its LargeChange, 10, and
        // its box writes when it loses the focus. The setter holds the time
        // to 1 through 600000 (4789-4797). Then, while Other
        // Lights is One Color (IsKeyRestColorShown), the other lights'
        // color, 202 in and 6 over the hint, its reset at its top beside
        // it. The resets put back no light, Steady, For a Set Time, 3000,
        // Keep Their Colors and black (SettingResetCommands.cs 1950-1981).
        {
            flag: "IsSetKeyColorsType",
            members: ["KeyTargetPicker", "KeyLights", "HasNoKeyColorTargets", "LightbarR", "LightbarG", "LightbarB", "KeyColorStyle",
                "IsKeyColorHoldShown", "KeyColorHold", "IsKeyColorTimed", "KeyColorMs", "KeyColorRest", "IsKeyRestColorShown",
                "KeyRestR", "KeyRestG", "KeyRestB"],
            build: function (src, a) {
                var part = K.stack("macro-actions-key-colors");
                var picker = keyPicker(a);
                var keys = el("div", "row-option-line", null, part);
                keys.appendChild(label(SW.MacroAction_KeyColors_Keys));
                if (picker) keys.appendChild(tag(K.switchCheck(src, picker, "AllLights", SW.MacroAction_KeyColors_AllLights), 14761));
                keys.appendChild(settingReset(src, a, "KeyColorTargets", SW.MacroAction_KeyColors_Keys, 14763));
                keyPicture(src, part, a, picker, [14765, 14767]);
                part.appendChild(pickButtons(src, picker, [
                    ["SelectAllKeysCommand", SW.Pad_Lighting_KeyColors_SelectAllKeys, 14771],
                    ["SelectNumberRowCommand", SW.Pad_Lighting_KeyColors_SelectNumberRow, 14773],
                    ["SelectFunctionKeysCommand", SW.Pad_Lighting_KeyColors_SelectFunctionKeys, 14775],
                    ["SelectNumberPadCommand", SW.Pad_Lighting_KeyColors_SelectNumberPad, 14777],
                    ["SelectArrowsCommand", SW.Pad_Lighting_KeyColors_SelectArrows, 14779],
                    ["SelectWasdCommand", SW.Pad_Lighting_KeyColors_SelectWasd, 14781],
                    ["ClearSelectionCommand", SW.Pad_Lighting_KeyColors_ClearSelection, 14783]
                ], 14785));
                var none = el("div", "macro-actions-caution", SW.MacroAction_KeyColors_NoKeys, part);
                showWhile(src, a, "HasNoKeyColorTargets", none);
                part.appendChild(tag(K.colorPicker(src, a, ["LightbarR", "LightbarG", "LightbarB"]), 14794));
                part.appendChild(swatch(src, a, "macro-actions-key-swatch"));
                var style = el("div", "row-option-line", null, part);
                style.appendChild(label(SW.MacroAction_KeyColors_Style));
                style.appendChild(tag(fixedCombo(src, a, "KeyColorStyle", KEY_COLOR_STYLES,
                    { minWidth: 240, label: SW.MacroAction_KeyColors_Style }), 14810));
                style.appendChild(settingReset(src, a, "KeyColorStyle", SW.MacroAction_KeyColors_Style, 14817));
                var hold = el("div", "row-option-line", null, part);
                showWhile(src, a, "IsKeyColorHoldShown", hold);
                hold.appendChild(label(SW.MacroAction_KeyColors_Hold));
                hold.appendChild(tag(fixedCombo(src, a, "KeyColorHold", KEY_COLOR_HOLDS,
                    { minWidth: 240, label: SW.MacroAction_KeyColors_Hold }), 14821));
                hold.appendChild(settingReset(src, a, "KeyColorHold", SW.MacroAction_KeyColors_Hold, 14828));
                var time = el("div", "row-option-line", null, part);
                showWhile(src, a, "IsKeyColorTimed", time);
                time.appendChild(label(SW.MacroAction_KeyColors_Duration));
                var scale = logScale(600000);
                time.appendChild(tag(K.uiSlider(src, a, "KeyColorMs", {
                    min: 0, max: 100, small: 1, large: 10, cls: "macro-actions-wide-slider",
                    label: SW.MacroAction_KeyColors_Duration, convert: scale.convert, convertBack: scale.convertBack
                }), 14832));
                time.appendChild(tag(K.valueEdit(src, a, "KeyColorMs", {
                    int: true, label: SW.MacroAction_KeyColors_Duration
                }), 14836));
                time.appendChild(K.unit(SW.Common_Ms));
                time.appendChild(settingReset(src, a, "KeyColorMs", SW.MacroAction_KeyColors_Duration, 14839));
                var rest = el("div", "row-option-line", null, part);
                rest.appendChild(label(SW.Pad_Lighting_KeyColors_Others));
                rest.appendChild(tag(fixedCombo(src, a, "KeyColorRest", KEY_COLOR_RESTS,
                    { minWidth: 240, label: SW.Pad_Lighting_KeyColors_Others }), 14843));
                rest.appendChild(settingReset(src, a, "KeyColorRest", SW.Pad_Lighting_KeyColors_Others, 14850));
                var restColor = el("div", "macro-actions-rest-color", null, part);
                showWhile(src, a, "IsKeyRestColorShown", restColor);
                restColor.appendChild(tag(K.colorPicker(src, a, ["KeyRestR", "KeyRestG", "KeyRestB"]), 14854));
                restColor.appendChild(tag(K.settingReset(src, a, "ResetSettingCommand", SW.Pad_Lighting_KeyColors_Others_Color,
                    "KeyRestColor"), 14858));
                part.appendChild(note(SW.MacroAction_SetKeyColors_Hint));
                return part;
            }
        },
        // StepFieldsClearKeyColors (14867-14896): Keys with the reset of
        // KeyColorTargets, the key picture and the line under it
        // (keyPicture), the picker's buttons with Select by Pressing Keys
        // last (pickButtons) and the hint. A step
        // that names no light ends every Set Key Colors running on the
        // virtual controller (MacroItem.cs 4693-4697).
        {
            flag: "IsClearKeyColorsType",
            members: ["KeyTargetPicker", "KeyLights"],
            build: function (src, a) {
                var part = K.stack("macro-actions-key-colors");
                var picker = keyPicker(a);
                var keys = el("div", "row-option-line", null, part);
                keys.appendChild(label(SW.MacroAction_KeyColors_Keys));
                keys.appendChild(settingReset(src, a, "KeyColorTargets", SW.MacroAction_KeyColors_Keys, 14871));
                keyPicture(src, part, a, picker, [14873, 14875]);
                part.appendChild(pickButtons(src, picker, [
                    ["SelectNumberRowCommand", SW.Pad_Lighting_KeyColors_SelectNumberRow, 14879],
                    ["SelectFunctionKeysCommand", SW.Pad_Lighting_KeyColors_SelectFunctionKeys, 14881],
                    ["SelectNumberPadCommand", SW.Pad_Lighting_KeyColors_SelectNumberPad, 14883],
                    ["ClearSelectionCommand", SW.Pad_Lighting_KeyColors_ClearSelection, 14885]
                ], 14887));
                part.appendChild(note(SW.MacroAction_ClearKeyColors_Tooltip));
                return part;
            }
        },
        // StepFieldsKeyboardScreenKind (14945-14958), which Show Keyboard
        // Screen and Keyboard Screen Mode share (IsKeyboardScreenKindType,
        // MacroItem.cs 3519): the kinds in their own order, 180 wide at the
        // least and sized to its items, SelectedIndex bound to
        // ScreenKindIndex, so the place is the kind (5280-5285 and
        // KeyboardScreenFormats.cs 9-16). The setter takes a kind out of
        // range as Monochrome (MacroItem.cs 5220-5230), and the reset puts
        // back Monochrome (SettingResetCommands.cs 2088-2092).
        //
        // Left out, each keeping its place so the kind after it keeps its
        // own: Arx Control and S.T.R.I.K.E. 7 (PadPage.xaml 14952-14953),
        // which PadForge reaches only through their makers' software on the
        // PC. A step that holds one of them shows no kind.
        {
            flag: "IsKeyboardScreenKindType",
            members: ["ScreenKindIndex"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.Macro_KeyboardScreen_Kind));
                row.appendChild(tag(fixedCombo(src, a, "ScreenKindIndex", [
                    { text: SW.KeyboardScreens_Kind_Monochrome },
                    { text: SW.KeyboardScreens_Kind_Color },
                    { leftOut: true },
                    { leftOut: true },
                    { text: SW.KeyboardScreens_Kind_Overlay }
                ], { byIndex: true, minWidth: 180, sizeToItems: true, label: SW.Macro_KeyboardScreen_Kind }), 14948));
                row.appendChild(settingReset(src, a, "ScreenKind", SW.Macro_KeyboardScreen_Kind, 14956));
                return row;
            }
        },
        // StepFieldsProfileShortcut (14961-14978): the Shortcuts card's
        // modes, 200 wide at the least, SelectedIndex bound to
        // ProfileShortcutModeIndex in SwitchProfileMode's order (MacroItem.cs
        // 4905-4911, SettingsService.cs 9994-10001). While the mode names a
        // profile (ShowsProfileShortcutName, MacroItem.cs 3431), the
        // profile's name follows 8 after it: an editable box 200 wide at the
        // least that offers the profiles' names (ProfileShortcutChoices,
        // 4927-4929), takes a name no profile has yet, and writes
        // ProfileShortcutName when the focus leaves it (pad-kit.js,
        // editCombo). No change is raised for the names, so the box is asked
        // to read them as the part is made, where WPF reads them. The reset
        // puts back Specific Profile with no name
        // (SettingResetCommands.cs 2067-2070).
        //
        // Left out, keeping its place so the mode after it keeps its own:
        // Show or Hide PadForge (PadPage.xaml 14969), since the box has no
        // window of PadForge's.
        {
            flag: "IsProfileShortcutType",
            members: ["ProfileShortcutModeIndex", "ShowsProfileShortcutName", "ProfileShortcutName", "ProfileShortcutChoices"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.MacroAction_Type_ProfileShortcut));
                row.appendChild(tag(fixedCombo(src, a, "ProfileShortcutModeIndex", [
                    { text: SW.Profiles_ShortcutMode_Specific },
                    { text: SW.Profiles_ShortcutMode_Next },
                    { text: SW.Profiles_ShortcutMode_Previous },
                    { leftOut: true },
                    { text: SW.Profiles_ShortcutMode_ToggleVCsDisabled }
                ], { byIndex: true, minWidth: 200, label: SW.MacroAction_Type_ProfileShortcut }), 14964));
                var name = row.appendChild(tag(K.editCombo(src, a, "ProfileShortcutName", {
                    items: function () { return a.ProfileShortcutChoices; },
                    watch: [a, "ProfileShortcutChoices"],
                    minWidth: 200, label: SW.Profiles_ShortcutMode_Specific, cls: "macro-actions-profile-name"
                }), 14972));
                src.reread(a, "ProfileShortcutChoices");
                showWhile(src, a, "ShowsProfileShortcutName", name);
                row.appendChild(settingReset(src, a, "ProfileShortcutMode", SW.MacroAction_Type_ProfileShortcut, 14976));
                return row;
            }
        },
        // StepFieldsProblemRecording (14981-14992): what the step does to a
        // problem recording, 200 wide at the least, SelectedIndex bound to
        // ProblemRecordingModeIndex in ProblemRecordingMode's order
        // (MacroItem.cs 5026-5032 and 7831-7839). The reset puts back Start
        // or Stop Recording (SettingResetCommands.cs 2071-2073).
        {
            flag: "IsProblemRecordingType",
            members: ["ProblemRecordingModeIndex"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.MacroAction_Type_ProblemRecording));
                row.appendChild(tag(fixedCombo(src, a, "ProblemRecordingModeIndex", [
                    { text: SW.MacroAction_ProblemRecording_Toggle },
                    { text: SW.MacroAction_ProblemRecording_Mark },
                    { text: SW.Settings_RecordProblem_SaveLastMinute }
                ], { byIndex: true, minWidth: 200, label: SW.MacroAction_Type_ProblemRecording }), 14984));
                row.appendChild(settingReset(src, a, "ProblemRecordingMode", SW.MacroAction_Type_ProblemRecording, 14990));
                return row;
            }
        },
        // StepFieldsScreenOverlayTarget, for Toggle Screen Overlay, Pan
        // Keyboard Screen Picture and the two keyboard screen types with the
        // Screen Overlay kind (IsScreenOverlayTargetType): Every Overlay and
        // the overlays by number (KeyboardScreenService.OverlayChoices), 180
        // wide at the least and sized to its items. The language changing
        // makes the list again. The reset puts back Every Overlay.
        {
            flag: "IsScreenOverlayTargetType",
            members: ["ScreenOverlayChoices", "ScreenOverlayNumber"],
            build: function (src, a) {
                return targetRow(src, a, "ScreenOverlayNumber", "ScreenOverlayChoices", SW.Macro_KeyboardScreen_Overlay, 14999, 15001);
            }
        },
        // StepFieldsCrosshairTarget, the row above for Toggle Crosshair
        // (IsCrosshairTargetType): Every Crosshair and the crosshairs by
        // number (CrosshairChoice.All).
        {
            flag: "IsCrosshairTargetType",
            members: ["CrosshairChoices", "CrosshairNumber"],
            build: function (src, a) {
                return targetRow(src, a, "CrosshairNumber", "CrosshairChoices", SW.Macro_Crosshair, 15009, 15011);
            }
        },
        // StepFieldsTouchControllerPad (PadPage.xaml, for Show Touch
        // Controller Pad): which pad of the Touch Controller the step shows,
        // 200 wide at the least, by TouchControllerPadStepIndex in
        // TouchControllerPadStep's order. While the step names a pad
        // (ShowsTouchControllerPadName), the pad's name follows 8 after it: an
        // editable box that offers the pads' names, as the profile's above
        // does. The reset puts back Next Pad with no name.
        {
            flag: "IsTouchControllerPadType",
            members: ["TouchControllerPadStepIndex", "ShowsTouchControllerPadName", "TouchControllerPadName", "TouchControllerPadChoices"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.MacroAction_Type_ShowTouchControllerPad));
                row.appendChild(tag(fixedCombo(src, a, "TouchControllerPadStepIndex", [
                    { text: SW.MacroAction_ShowTouchControllerPad_Named },
                    { text: SW.MacroAction_ShowTouchControllerPad_Next },
                    { text: SW.MacroAction_ShowTouchControllerPad_Previous }
                ], { byIndex: true, minWidth: 200, label: SW.MacroAction_Type_ShowTouchControllerPad }), 15020));
                var name = row.appendChild(tag(K.editCombo(src, a, "TouchControllerPadName", {
                    items: function () { return a.TouchControllerPadChoices; },
                    watch: [a, "TouchControllerPadChoices"],
                    minWidth: 200, label: SW.MacroAction_ShowTouchControllerPad_Named, cls: "macro-actions-profile-name"
                }), 15026));
                src.reread(a, "TouchControllerPadChoices");
                showWhile(src, a, "ShowsTouchControllerPadName", name);
                row.appendChild(settingReset(src, a, "TouchControllerPadStep", SW.MacroAction_Type_ShowTouchControllerPad, 15030));
                return row;
            }
        },

        // StepFieldsShowDreamcastScreen (14901-14940), for the
        // ShowDreamcastScreen type (IsShowDreamcastScreenType, MacroItem.cs
        // 3497), and StepFieldsShowKeyboardScreen (15036-15076), its shape
        // (pictureStep).
        {
            flag: "IsShowDreamcastScreenType",
            members: ["DreamcastFrames", "CanAddDreamcastFrame", "DreamcastFrameMs", "DreamcastRepeat"],
            build: function (src, a, pad) {
                return pictureStep(src, a, pad, {
                    frames: "DreamcastFrames", can: "CanAddDreamcastFrame", ms: "DreamcastFrameMs", repeat: "DreamcastRepeat",
                    add: "AddDreamcastFrame_Click", remove: "RemoveDreamcastFrame_Click", filter: SW.DreamcastScreen_PictureFilter,
                    draw: vmuPicture, hint: SW.MacroAction_ShowDreamcastScreen_Hint,
                    pf: { add: 14905, reset: 14908, picture: 14918, ms: 14928, msReset: 14930, repeat: 14934, repeatReset: 14935 }
                });
            }
        },
        {
            flag: "IsShowKeyboardScreenType",
            members: ["ScreenFrames", "CanAddScreenFrame", "ScreenFrameMs", "ScreenRepeat", "ScreenKind"],
            build: function (src, a, pad) {
                return pictureStep(src, a, pad, {
                    frames: "ScreenFrames", can: "CanAddScreenFrame", ms: "ScreenFrameMs", repeat: "ScreenRepeat",
                    add: "AddKeyboardScreenFrame_Click", remove: "RemoveKeyboardScreenFrame_Click", filter: SW.KeyboardScreen_PictureFilter,
                    draw: screenPicture, hint: SW.MacroAction_ShowKeyboardScreen_Hint, keyboard: true,
                    pf: { add: 15040, reset: 15043, picture: 15053, ms: 15063, msReset: 15065, repeat: 15069, repeatReset: 15070 }
                });
            }
        },
        // StepFieldsKeyboardScreenMode (15079-15102): Show, the modes in
        // their own order, 180 wide at the least and sized to its items,
        // SelectedIndex bound to ScreenModeIndex, so the place is the mode
        // (MacroItem.cs 5398-5402, KeyboardScreenService.cs 21-47), then the
        // hint. The setter takes a mode out of range as Lightbar Color, a new
        // step's mode, and the reset puts that back (MacroItem.cs 5379 and
        // 5387-5388, KeyboardScreenService.cs 74, SettingResetCommands.cs
        // 2108-2112).
        {
            flag: "IsKeyboardScreenModeType",
            members: ["ScreenModeIndex"],
            build: function (src, a) {
                var part = K.stack();
                var row = part.appendChild(line());
                row.appendChild(label(SW.DreamcastScreen_Mode_Label));
                row.appendChild(tag(fixedCombo(src, a, "ScreenModeIndex", [
                    { text: SW.KeyboardScreens_Mode_Off },
                    { text: SW.DreamcastScreen_Mode_ProfileName },
                    { text: SW.DreamcastScreen_Mode_ProfileNumber },
                    { text: SW.DreamcastScreen_Mode_ProfilePicture },
                    { text: SW.DreamcastScreen_Mode_Clock },
                    { text: SW.DreamcastScreen_Mode_PlayTime },
                    { text: SW.DreamcastScreen_Mode_Picture },
                    { text: SW.KeyboardScreens_Mode_Stopwatch },
                    { text: SW.KeyboardScreens_Mode_Lightbar },
                    { text: SW.KeyboardScreens_Mode_OfflineDevices }
                ], { byIndex: true, minWidth: 180, sizeToItems: true, label: SW.DreamcastScreen_Mode_Label }), 15083));
                row.appendChild(settingReset(src, a, "ScreenMode", SW.DreamcastScreen_Mode_Label, 15096));
                part.appendChild(note(SW.MacroAction_KeyboardScreenMode_Hint));
                return part;
            }
        },
        // StepFieldsStopwatch (15104-15119): Action, Start or Pause and
        // Reset, 180 wide at the least and sized to its items, SelectedIndex
        // bound to StopwatchActionIndex (MacroItem.cs 5420-5424,
        // KeyboardScreenService.cs 50-54), then the hint. The setter takes
        // an action out of range as Start or Pause, a new step's action, and
        // the reset puts that back (MacroItem.cs 5404 and 5411-5412,
        // SettingResetCommands.cs 2113-2117).
        {
            flag: "IsStopwatchType",
            members: ["StopwatchActionIndex"],
            build: function (src, a) {
                var part = K.stack();
                var row = part.appendChild(line());
                row.appendChild(label(SW.Macro_Stopwatch_Action));
                row.appendChild(tag(fixedCombo(src, a, "StopwatchActionIndex", [
                    { text: SW.MacroAction_Stopwatch_StartPause },
                    { text: SW.MacroAction_Stopwatch_Reset }
                ], { byIndex: true, minWidth: 180, sizeToItems: true, label: SW.Macro_Stopwatch_Action }), 15108));
                row.appendChild(settingReset(src, a, "StopwatchAction", SW.Macro_Stopwatch_Action, 15113));
                part.appendChild(note(SW.MacroAction_Stopwatch_Hint));
                return part;
            }
        },
        // StepFieldsPanKeyboardScreen (15121-15144): Direction, Left, Right,
        // Up and Down, 180 wide at the least and sized to its items,
        // SelectedIndex bound to PanDirectionIndex (MacroItem.cs 5443-5447,
        // KeyboardScreenService.cs 58-64). Then Step in pixels, written when
        // its box loses the focus, which the setter holds to 1 through 2048
        // (MacroItem.cs 5452-5460, KeyboardScreenRenderer.cs 23), then the
        // hint. A new step pans Right by 16, and the resets put those back
        // (MacroItem.cs 5426 and 5449-5450, SettingResetCommands.cs
        // 2118-2127). The setter takes a direction out of range as Right
        // (MacroItem.cs 5434-5435).
        {
            flag: "IsPanKeyboardScreenType",
            members: ["PanDirectionIndex", "PanStep"],
            build: function (src, a) {
                var part = K.stack();
                var row = part.appendChild(line());
                row.appendChild(label(SW.Macro_Pan_Direction));
                row.appendChild(tag(fixedCombo(src, a, "PanDirectionIndex", [
                    { text: SW.Pad_ScrollLeft },
                    { text: SW.Pad_ScrollRight },
                    { text: SW.Pad_ScrollUp },
                    { text: SW.Pad_ScrollDown }
                ], { byIndex: true, minWidth: 180, sizeToItems: true, label: SW.Macro_Pan_Direction }), 15125));
                row.appendChild(settingReset(src, a, "PanDirection", SW.Macro_Pan_Direction, 15132));
                var step = part.appendChild(line());
                step.appendChild(label(SW.Macro_Pan_Step));
                step.appendChild(tag(K.valueEdit(src, a, "PanStep", {
                    int: true, cls: "macros-field", label: SW.Macro_Pan_Step
                }), 15136));
                step.appendChild(K.unit(SW.Common_Pixels));
                step.appendChild(settingReset(src, a, "PanStep", SW.Macro_Pan_Step, 15138));
                part.appendChild(note(SW.MacroAction_PanKeyboardScreen_Hint));
                return part;
            }
        },
        // StepFieldsLightbar (15146-15251), for the LightbarColor type
        // (IsLightbarType, MacroItem.cs 3171). Hold: Reactive or Sticky, 140
        // wide at the least, SelectedValue bound to LightbarHoldMode by each
        // item's Tag, with its reset named Hold Mode, which names the
        // picker too (Common/AccessibleNames.cs 671-677). While the hold is
        // Reactive (IsLightbarReactiveHold, MacroItem.cs 3553-3555), Color:
        // the source, 160 wide at the least, bound to LightbarColorSource.
        // While the hold is Sticky or the source Fixed
        // (IsLightbarFixedColorVisible, 3569-3572), the color, 4 over its
        // swatch, the whole 6 over what follows. While the hold is Reactive
        // and the source Palette Step (IsLightbarPaletteVisible, 5629-5632),
        // the palette (lightbarPalette). While the hold is Reactive, Hold
        // Time and Fade (wideRow), which the setters hold to 0 through
        // 5000 (4410-4435). Type and the hold raise all three flags
        // (3027-3030 and 4378-4381), and the source the two it moves
        // (4399-4400). A new step holds Reactive, Fixed, white, 0 and 600
        // (4335-4421), and the resets put back Reactive, Fixed, 0 and 600
        // (SettingResetCommands.cs 1831-1850). The color has no reset.
        {
            flag: "IsLightbarType",
            members: ["LightbarHoldMode", "IsLightbarReactiveHold", "LightbarColorSource", "IsLightbarFixedColorVisible",
                "LightbarR", "LightbarG", "LightbarB", "IsLightbarPaletteVisible", "LightbarPalette", "LightbarHoldMs", "LightbarFadeMs"],
            build: function (src, a) {
                var part = K.stack();
                var hold = part.appendChild(line());
                hold.appendChild(label(SW.Macro_LightbarHold_Label));
                hold.appendChild(tag(fixedCombo(src, a, "LightbarHoldMode", LIGHTBAR_HOLDS,
                    { minWidth: 140, label: SW.ResetLabel_HoldMode }), 15150));
                hold.appendChild(settingReset(src, a, "LightbarHoldMode", SW.ResetLabel_HoldMode, 15155));
                var source = part.appendChild(line());
                showWhile(src, a, "IsLightbarReactiveHold", source);
                source.appendChild(label(SW.Macro_LightbarColorSource_Label));
                source.appendChild(tag(fixedCombo(src, a, "LightbarColorSource", LIGHTBAR_SOURCES,
                    { minWidth: 160, label: SW.Macro_LightbarColorSource_Label }), 15160));
                source.appendChild(settingReset(src, a, "LightbarColorSource", SW.Macro_LightbarColorSource_Label, 15166));
                var color = part.appendChild(K.stack("macro-actions-lightbar-color"));
                showWhile(src, a, "IsLightbarFixedColorVisible", color);
                color.appendChild(tag(K.colorPicker(src, a, ["LightbarR", "LightbarG", "LightbarB"]), 15171));
                color.appendChild(swatch(src, a));
                part.appendChild(lightbarPalette(src, a));
                part.appendChild(wideRow(src, a, {
                    flag: "IsLightbarReactiveHold", prop: "LightbarHoldMs", words: SW.Macro_TriggerHoldMs_Label, max: 5000, unit: SW.Common_Ms,
                    slider: 15233, box: 15236, reset: 15238
                }));
                part.appendChild(wideRow(src, a, {
                    flag: "IsLightbarReactiveHold", prop: "LightbarFadeMs", words: SW.Macro_LightbarFade_Label, max: 5000, unit: SW.Common_Ms,
                    slider: 15243, box: 15246, reset: 15248
                }));
                return part;
            }
        },
        // StepFieldsLightbarColorClear (15253-15259), for the
        // LightbarColorClear type (IsLightbarColorClearType, MacroItem.cs
        // 3471): a note of what one fire does.
        { flag: "IsLightbarColorClearType", members: [], build: function () { return note(SW.MacroAction_LightbarColorClear_Tooltip); } },
        // StepFieldsLightbarModeSet (15261-15289), for the LightbarModeSet
        // type (IsLightbarModeSetType, MacroItem.cs 3475): Mode, 280 wide at
        // the least, SelectedValue bound to LightbarTargetMode by each item's
        // Tag, with its reset. A new step holds Static (MacroItem.cs 5686),
        // and the reset puts it back (SettingResetCommands.cs 1851-1855).
        {
            flag: "IsLightbarModeSetType",
            members: ["LightbarTargetMode"],
            build: function (src, a) {
                var part = K.stack();
                var row = part.appendChild(line());
                row.appendChild(label(SW.Macro_LightbarTargetMode_Label));
                row.appendChild(tag(fixedCombo(src, a, "LightbarTargetMode", LIGHTBAR_MODES, {
                    minWidth: 280, label: SW.Macro_LightbarTargetMode_Label,
                    shownAs: function (v) { return v === "ScreenColor" ? "Off" : v; }
                }), 15265));
                row.appendChild(settingReset(src, a, "LightbarTargetMode", SW.Macro_LightbarTargetMode_Label, 15286));
                return part;
            }
        },
        // StepFieldsLightbarModeCycle (15291-15315), for the
        // LightbarModeCycle type (IsLightbarModeCycleType, MacroItem.cs
        // 3479), a mode cycle's fields (modeCycle): its reset runs
        // ResetLightbarCycleModesCommand (MacroAction.ResetCollections.cs
        // 19-25), and its boxes (15300-15313) are CycleModeOptions, made
        // once in the Lighting card's order (MacroItem.cs 3765-3790). An
        // option's IsChecked adds its mode to LightbarCycleModesCsv or takes
        // it out (9231-9254). Left out: Screen Color's box (3778), whose
        // mode reads the picture on the PC's display. A cycle that holds it
        // keeps it.
        {
            flag: "IsLightbarModeCycleType",
            members: ["CycleModeOptions"],
            build: function (src, a) {
                return modeCycle(src, a, {
                    options: "CycleModeOptions", command: "ResetLightbarCycleModesCommand", words: SW.MacroAction_Type_LightbarModeCycle,
                    hint: SW.Macro_LightbarCycleModes_Hint, reset: 15295, box: 15308, leftOut: ["ScreenColor"]
                });
            }
        },
        // Left out, since each sets how the IR pointer places the pointer on
        // the PC's screen: StepFieldsPointerModeCycle and
        // StepFieldsPointerModeSet (PadPage.xaml 15318-15363).

        // StepFieldsSwitchLayer (15371-15386), for the SwitchLayer type
        // (IsSwitchLayerType, MacroItem.cs 3487): the hint 6 over the row,
        // then Shift Layer, 240 wide, with its reset. Its items are the
        // pad's SwitchLayerChoices, the Base tab and each shift layer of
        // the slot as the tabs show them (PadViewModel.cs 2841, 2901-2907,
        // 3011 and 3038). It shows an item's LayerName and writes its
        // LayerMask to SwitchLayerMask, a string that holds Base in a new
        // step and after the reset (MacroItem.cs 6392-6401,
        // SettingResetCommands.cs 2037-2041). A mask no item holds leaves
        // the picker empty and the step's mask as it is: WPF coerces
        // SelectedValue to null inside the binding's transfer, which writes
        // nothing back (wpf Selector.cs 644-664 and 1743-1754,
        // BindingExpression.cs 1262-1275 and 1798-1806).
        {
            flag: "IsSwitchLayerType",
            members: ["SwitchLayerMask"],
            build: function (src, a, pad) {
                var part = K.stack();
                part.appendChild(note(SW.Macro_SwitchLayer_Hint, "macro-actions-row-hint"));
                var row = part.appendChild(line());
                row.appendChild(label(SW.Macro_SwitchLayerName));
                row.appendChild(tag(picker(src, a, "SwitchLayerMask", {
                    items: function () { return pad.SwitchLayerChoices; },
                    display: "LayerName", value: "LayerMask", width: 240, label: SW.Macro_SwitchLayerName,
                    watch: [pad, "SwitchLayerChoices"]
                }), 15378));
                row.appendChild(settingReset(src, a, "SwitchLayerMask", SW.Macro_SwitchLayerName, 15383));
                return part;
            }
        },
        // StepFieldsOpenMenu (15460-15475), for the OpenMenu type
        // (IsOpenMenuType, MacroItem.cs 3496): the hint 6 over the row, then
        // Menu, at least 240 wide and as wide as its widest item, with its
        // reset. The step holds its items, OpenMenuChoices (5043-5051): None,
        // the slot's menus by name in their order, and a number no menu of
        // the slot has, marked. The slot hands each step its menus
        // (PadViewModel.cs 7328-7334) and has it raise the list when a menu
        // comes, goes or takes another name (6524-6540). It shows an item's
        // Label and writes its Value to OpenMenuId: 0, no menu, in a new step
        // and after the reset (SettingResetCommands.cs 2061-2065).
        {
            flag: "IsOpenMenuType",
            members: ["OpenMenuId", "OpenMenuChoices"],
            build: function (src, a) {
                var part = K.stack();
                part.appendChild(note(SW.Macro_OpenMenu_Hint, "macro-actions-row-hint"));
                var row = part.appendChild(line());
                row.appendChild(label(SW.Macro_OpenMenuName));
                row.appendChild(tag(picker(src, a, "OpenMenuId", {
                    items: function () { return a.OpenMenuChoices; },
                    display: "Label", minWidth: 240, sizeToItems: true, label: SW.Macro_OpenMenuName,
                    watch: [a, "OpenMenuChoices"]
                }), 15467));
                row.appendChild(settingReset(src, a, "OpenMenuId", SW.Macro_OpenMenuName, 15472));
                return part;
            }
        },
        // StepFieldsGuideLedBrightness (15390-15404), for the
        // GuideLedBrightness type (IsGuideLedBrightnessType, MacroItem.cs
        // 3537): the hint 6 over the row, then Guide LED Brightness: the
        // Slider, 180 wide from 0 to 100 with no ticks, and its box, which
        // writes when it loses the focus, each named Set Guide LED
        // Brightness, then % and the reset. GuideLedPercent is an int the
        // setter holds to 0 through 100 (6436-6447), which the Slider's
        // double reaches as WPF's binding converts it (pages/pad-kit.js,
        // uiSlider). A new step holds 100, and the reset puts it back
        // (SettingResetCommands.cs 1816-1820).
        {
            flag: "IsGuideLedBrightnessType",
            members: ["GuideLedPercent"],
            build: function (src, a) {
                var part = K.stack();
                part.appendChild(note(SW.Macro_GuideLedBrightness_Hint, "macro-actions-row-hint"));
                var row = part.appendChild(line());
                row.appendChild(label(SW.Macro_GuideLedBrightnessName));
                row.appendChild(tag(K.uiSlider(src, a, "GuideLedPercent", {
                    min: 0, max: 100, int: true, cls: "macro-actions-slider", label: SW.MacroAction_Type_GuideLedBrightness
                }), 15397));
                row.appendChild(tag(K.valueEdit(src, a, "GuideLedPercent", { int: true, label: SW.MacroAction_Type_GuideLedBrightness }), 15399));
                row.appendChild(K.unit("%"));
                row.appendChild(settingReset(src, a, "GuideLedPercent", SW.Macro_GuideLedBrightnessName, 15401));
                return part;
            }
        },
        // StepFieldsAnyRumbleSet (15408-15463), for the Rumble and
        // RumbleTrigger types (IsAnyRumbleSetType, MacroItem.cs 3213), laid
        // out as the Lightbar Color part is. Hold: Reactive or Sticky, 140
        // wide at the least, SelectedValue bound to RumbleHoldMode by each
        // item's Tag, with its reset named Hold Mode, which names the
        // picker too. Then Left Motor and Right Motor, each 0 to 100 with %,
        // and while the hold is Reactive (IsRumbleReactiveHold, 3459-3461),
        // Hold Time and Fade, each 0 to 5000 with ms (wideRow). The setters
        // hold the motors to 0 through 100 and the times to 0 through 5000
        // (4464-4519). Type and the hold raise the flag (3078 and 4453). A
        // new step holds Reactive, 100, 100, 100 and 200, and the resets
        // put them back (SettingResetCommands.cs 1921-1925 and 1982-2001).
        {
            flag: "IsAnyRumbleSetType",
            members: ["RumbleHoldMode", "IsRumbleReactiveHold", "RumbleStrengthLeft", "RumbleStrengthRight", "RumbleHoldMs", "RumbleFadeMs"],
            build: function (src, a) {
                var part = K.stack();
                var hold = part.appendChild(line());
                hold.appendChild(label(SW.Macro_RumbleHold_Label));
                hold.appendChild(tag(fixedCombo(src, a, "RumbleHoldMode", RUMBLE_HOLDS,
                    { minWidth: 140, label: SW.ResetLabel_HoldMode }), 15412));
                hold.appendChild(settingReset(src, a, "RumbleHoldMode", SW.ResetLabel_HoldMode, 15417));
                part.appendChild(wideRow(src, a, {
                    prop: "RumbleStrengthLeft", words: SW.Macro_RumbleStrengthLeft_Label, max: 100, unit: "%",
                    slider: 15422, box: 15425, reset: 15427
                }));
                part.appendChild(wideRow(src, a, {
                    prop: "RumbleStrengthRight", words: SW.Macro_RumbleStrengthRight_Label, max: 100, unit: "%",
                    slider: 15432, box: 15435, reset: 15437
                }));
                part.appendChild(wideRow(src, a, {
                    flag: "IsRumbleReactiveHold", prop: "RumbleHoldMs", words: SW.Macro_TriggerHoldMs_Label, max: 5000, unit: SW.Common_Ms,
                    slider: 15445, box: 15448, reset: 15450
                }));
                part.appendChild(wideRow(src, a, {
                    flag: "IsRumbleReactiveHold", prop: "RumbleFadeMs", words: SW.Macro_RumbleFadeMs_Label, max: 5000, unit: SW.Common_Ms,
                    slider: 15455, box: 15458, reset: 15460
                }));
                return part;
            }
        },
        // StepFieldsAnyRumbleStop (15467-15473), for the RumbleStop and
        // RumbleTriggerStop types (IsAnyRumbleStopType, MacroItem.cs 3217):
        // a note of RumbleStopEditorBody, what stopping does, which Type
        // raises (3221-3223 and 3037).
        {
            flag: "IsAnyRumbleStopType",
            members: ["RumbleStopEditorBody"],
            build: function (src, a) { return boundNote(src, a, "RumbleStopEditorBody"); }
        },
        // StepFieldsTriggerEffect (15477-15548), for the TriggerEffect type
        // (IsTriggerEffectType, MacroItem.cs 3191). Trigger comes first
        // (triggerSide). Effect, 240 wide at the least, lists
        // TriggerEffectCatalog.Kinds by Display with SelectedItem bound to
        // TriggerEffectKind. It is named Effect and has the reset of
        // TriggerEffectMode. The kind's setter sets TriggerEffectMode, which
        // starts the values over and makes the rows anew (4535-4562). The
        // rows follow (triggerRows), then the note that the values make no
        // effect, 12, wrapped, 2 over it and 4 under it in the caution
        // color, shown while TriggerEffectIsValid is false (4655-4659).
        // Holds, 240 wide at the least, has SelectedValue bound to
        // TriggerEffectHold by each item's Tag, the name Holds and its
        // reset. Time shows while the effect holds for a set time
        // (IsTriggerEffectTimed, 4661-4675), from 1 to 60000 ms, which the
        // setter holds (4677-4687, wideRow). The hint stands 4 under the
        // rest. The part waits for the catalog (triggerCatalog) as it waits
        // for its members. A new step holds Right, Feedback with 3 and 6,
        // UntilRelease and 500, and the resets put them back, the Effect's
        // with Feedback's own values (4523-4564, 4661 and 4677,
        // SettingResetCommands.cs 1926-1949).
        {
            flag: "IsTriggerEffectType",
            members: ["TriggerEffectSide", "TriggerEffectKind", "TriggerEffectRows", "TriggerEffectIsValid", "TriggerEffectHold",
                "IsTriggerEffectTimed", "TriggerEffectMs"],
            ready: triggerCatalog,
            build: function (src, a) {
                var catalog = triggerCatalog(), part = K.stack();
                part.appendChild(triggerSide(src, a, { combo: 15481, reset: 15488 }));
                var effect = part.appendChild(line());
                effect.appendChild(label(SW.MacroAction_TriggerEffect_Effect));
                effect.appendChild(tag(picker(src, a, "TriggerEffectKind", {
                    items: function () { return catalog.Kinds; }, item: true, display: "Display",
                    minWidth: 240, label: SW.MacroAction_TriggerEffect_Effect, watch: [catalog, "Kinds"]
                }), 15492));
                effect.appendChild(settingReset(src, a, "TriggerEffectMode", SW.MacroAction_TriggerEffect_Effect, 15496));
                part.appendChild(triggerRows(src, a));
                var invalid = part.appendChild(tag(note(SW.MacroAction_TriggerEffect_Invalid, "macro-actions-trigger-invalid"), 15518));
                showWhile(src, a, "TriggerEffectIsValid", invalid, true);
                var hold = part.appendChild(line());
                hold.appendChild(label(SW.MacroAction_TriggerEffect_Hold));
                hold.appendChild(tag(fixedCombo(src, a, "TriggerEffectHold", TRIGGER_HOLDS,
                    { minWidth: 240, label: SW.MacroAction_TriggerEffect_Hold }), 15524));
                hold.appendChild(settingReset(src, a, "TriggerEffectHold", SW.MacroAction_TriggerEffect_Hold, 15531));
                part.appendChild(wideRow(src, a, {
                    flag: "IsTriggerEffectTimed", prop: "TriggerEffectMs", words: SW.MacroAction_TriggerEffect_Duration,
                    min: 1, max: 60000, unit: SW.Common_Ms, slider: 15535, box: 15539, reset: 15542
                }));
                part.appendChild(note(SW.MacroAction_TriggerEffect_Hint, "macro-actions-trigger-hint"));
                return part;
            }
        },
        // StepFieldsTriggerEffectStop (15550-15567), for the
        // TriggerEffectStop type (IsTriggerEffectStopType, MacroItem.cs
        // 3208): Trigger (triggerSide), then the note of what stopping does.
        {
            flag: "IsTriggerEffectStopType",
            members: ["TriggerEffectSide"],
            build: function (src, a) {
                var part = K.stack();
                part.appendChild(triggerSide(src, a, { combo: 15554, reset: 15561 }));
                part.appendChild(note(SW.MacroAction_TriggerEffectStop_Tooltip));
                return part;
            }
        },
        // StepFieldsPlaySound (15569-15596), for the PlaySound type
        // (IsPlaySoundType, MacroItem.cs 3225). Sound File: the step's
        // SoundFilePath in a TextBox 260 wide, written when it loses the
        // focus and tipped with the path, then Browse... and Preview, plain
        // Buttons padded 8,2 with 6 before each, and the reset. Browse...
        // opens Pick a Sound, or the computer's file picker where PadForge
        // opens its file dialog (pages/pad-pick-sound.js). Preview plays the
        // step's sound once on the pad's speakers (PadPage.xaml.cs
        // 3218-3226). Volume: a Slider from 0 to 100, 180 wide, and its box
        // in percent, which the setter keeps to 0 through 100 (MacroItem.cs
        // 4859-4870). Loop Until Stopped: a switch, its tooltip on the label
        // and on the switch. A new step plays no file, at 100 and once, and
        // each reset puts its value back (4825, 4856 and 4871,
        // SettingResetCommands.cs 2012-2024).
        {
            flag: "IsPlaySoundType",
            members: ["SoundFilePath", "SoundVolume", "SoundLoop"],
            build: function (src, a, pad) {
                var part = K.stack();
                var file = part.appendChild(line());
                file.appendChild(label(SW.Macro_Sound_File_Label));
                var path = tag(K.textEdit(src, a, "SoundFilePath", {
                    cls: "macro-actions-text macro-actions-sound-file", label: SW.Macro_Sound_File_Label
                }), 15573);
                function tip(v) { path.title = v == null ? "" : String(v); }
                tip(a.SoundFilePath);
                src.watch(a, "SoundFilePath", tip);
                file.appendChild(path);
                var browse = file.appendChild(tag(soundButton(SW.Macro_Sound_Browse), 15576));
                browse.addEventListener("click", function () {
                    if (global.BoxPickSound) global.BoxPickSound.browse(pad, a);
                });
                var preview = file.appendChild(tag(soundButton(SW.Macro_Sound_Preview), 15578));
                preview.addEventListener("click", function () {
                    if (src.has(pad, "PreviewSoundFile_Click")) src.invoke(pad, "PreviewSoundFile_Click", { $ref: a.$id });
                });
                file.appendChild(settingReset(src, a, "SoundFilePath", SW.Macro_Sound_File_Label, 15580));
                var volume = part.appendChild(line());
                volume.appendChild(label(SW.Macro_Sound_Volume_Label));
                volume.appendChild(tag(K.uiSlider(src, a, "SoundVolume", {
                    min: 0, max: 100, int: true, cls: "macro-actions-slider", label: SW.Macro_Sound_Volume_Label
                }), 15584));
                volume.appendChild(tag(K.valueEdit(src, a, "SoundVolume", { int: true, label: SW.Macro_Sound_Volume_Label }), 15586));
                volume.appendChild(K.unit("%"));
                volume.appendChild(settingReset(src, a, "SoundVolume", SW.Macro_Sound_Volume_Label, 15588));
                var loop = part.appendChild(line());
                loop.appendChild(label(SW.Macro_Sound_Loop, SW.Macro_Sound_Loop_Tooltip));
                loop.appendChild(tag(K.switchCheck(src, a, "SoundLoop", SW.Macro_Sound_Loop, SW.Macro_Sound_Loop_Tooltip), 15592));
                loop.appendChild(settingReset(src, a, "SoundLoop", SW.Macro_Sound_Loop, 15594));
                return part;
            }
        },
        // StepFieldsSoundStop (15599-15605), for the SoundStop type
        // (IsSoundStopType, MacroItem.cs 3227): the note of what stopping
        // does.
        {
            flag: "IsSoundStopType",
            members: [],
            build: function () { return note(SW.MacroAction_SoundStop_Tooltip); }
        },
        // StepFieldsAnyAxisValue (15610-15662), for the axis set, hold,
        // add and latch types (IsAnyAxisValueType): Axis (axisCombo), then
        // Value in percent, a double, which takes a fraction when its box
        // loses the focus and is shown whole (AxisValuePercent,
        // StringFormat F0). The view model keeps it to -100 through 100.
        {
            flag: "IsAnyAxisValueType",
            members: ["AxisTarget", "AxisValuePercent", "CarriesPressure"],
            build: function (src, a) {
                var part = K.stack();
                var axis = line();
                axis.appendChild(label(SW.Macro_Axis));
                axis.appendChild(axisCombo(src, a, [{ text: SW.Common_None, value: "None" }], 15614));
                axis.appendChild(settingReset(src, a, "AxisTarget", SW.Macro_Axis, 15646));
                part.appendChild(axis);
                var value = line();
                value.appendChild(label(SW.Macro_AxisValue));
                value.appendChild(tag(K.valueEdit(src, a, "AxisValuePercent", {
                    format: function (v) { return K.fixedF(v, 0); }, cls: "macros-field", label: SW.Macro_AxisValue
                }), 15655));
                value.appendChild(K.unit("%"));
                value.appendChild(settingReset(src, a, "AxisValuePercent", SW.Macro_AxisValue, 15657));
                part.appendChild(value);
                return part;
            }
        },
        // StepFieldsAxisLatchRelease (15663-15701), for Release Axis
        // Latches (IsAxisLatchReleaseType): Axis alone, its None read as
        // All Axes, with the action's note as the ComboBox's ToolTip.
        {
            flag: "IsAxisLatchReleaseType",
            members: ["AxisTarget", "CarriesPressure"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.Macro_Axis));
                row.appendChild(axisCombo(src, a, [{ text: SW.MacroAction_AllAxes, value: "None" }], 15666,
                    SW.MacroAction_AxisLatchRelease_Tooltip));
                row.appendChild(settingReset(src, a, "AxisTarget", SW.Macro_Axis, 15699));
                return row;
            }
        },
        // StepFieldsAxisYieldCapable (15704-15711), for the axis holds
        // (IsAxisYieldCapableType): Yield to Physical Input, its tooltip
        // on the label and on the switch.
        {
            flag: "IsAxisYieldCapableType",
            members: ["AxisYieldToPhysical"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.Macro_AxisYieldToPhysical, SW.Macro_AxisYieldToPhysical_Tooltip));
                row.appendChild(tag(K.switchCheck(src, a, "AxisYieldToPhysical", SW.Macro_AxisYieldToPhysical,
                    SW.Macro_AxisYieldToPhysical_Tooltip), 15707));
                row.appendChild(settingReset(src, a, "AxisYieldToPhysical", SW.Macro_AxisYieldToPhysical, 15709));
                return row;
            }
        },
        // StepFieldsAnyWheelTap (15715-15729), for the wheel tap and wheel
        // latch (IsAnyWheelTapType): Value, the signed tick count in
        // AxisValue, written when its box loses the focus, then Scroll
        // Horizontal (WheelHorizontal).
        {
            flag: "IsAnyWheelTapType",
            members: ["AxisValue", "WheelHorizontal"],
            build: function (src, a) {
                var part = K.stack();
                var value = line();
                value.appendChild(label(SW.Macro_AxisValue));
                value.appendChild(tag(K.valueEdit(src, a, "AxisValue", {
                    int: true, cls: "macros-field", label: SW.Macro_AxisValue
                }), 15719));
                value.appendChild(settingReset(src, a, "AxisValue", SW.Macro_AxisValue, 15720));
                part.appendChild(value);
                var scroll = line();
                scroll.appendChild(label(SW.Mouse_ScrollH));
                scroll.appendChild(tag(K.switchCheck(src, a, "WheelHorizontal", SW.Mouse_ScrollH), 15724));
                scroll.appendChild(settingReset(src, a, "WheelHorizontal", SW.Mouse_ScrollH, 15726));
                part.appendChild(scroll);
                return part;
            }
        },
        // Left out: StepFieldsSystemVolume and StepFieldsAppVolume, the axis
        // that sets the PC's master volume or one program's volume in its
        // mixer, with the program and the limit (PadPage.xaml 15730-15922),
        // since both drive the PC's own audio.

        // StepFieldsMouseMove (15924-16008), 6 under it, for the MouseMove
        // and MouseScroll types (IsMouseMoveType, MacroItem.cs 3163): Axis
        // From, 150 wide at the least, then the virtual controller's axis
        // while it is the source (IsOutputAxisSource, 3585) or the Device and
        // Axis rows while the assigned devices are (IsDeviceAxisSource,
        // 3581), whose StackPanel has no margin of its own. AxisSource's
        // setter raises both flags (6557-6569). Then Sensitivity, a float the
        // setter holds to 1 through 100 (6525-6533): the Slider, 180 wide
        // with no ticks and no snap, and its box, which shows it as F0 and
        // writes when it loses the focus. Then Invert Axis and the hint. The
        // resets put back OutputController, None, 10 and false
        // (SettingResetCommands.cs 1741-1748, 1821-1823 and 1861-1863). None
        // is no item of the axis picker, so the picker shows none, as
        // SelectedValue leaves it.
        {
            flag: "IsMouseMoveType",
            members: ["AxisSource", "IsOutputAxisSource", "IsDeviceAxisSource", "AxisTarget", "MouseSensitivity", "InvertAxis"]
                .concat(SOURCE_MEMBERS),
            build: function (src, a, pad) {
                var part = K.stack("macro-actions-part macro-actions-mouse-move");
                var from = el("div", "row-option-line", null, part);
                from.appendChild(label(SW.Macro_AxisFrom));
                from.appendChild(tag(fixedCombo(src, a, "AxisSource", [
                    { text: SW.Macro_OutputController, value: "OutputController" },
                    { text: SW.Macro_InputDevice, value: "InputDevice" }
                ], { minWidth: 150, label: SW.Macro_AxisFrom }), 15929));
                from.appendChild(settingReset(src, a, "AxisSource", SW.Macro_AxisFrom, 15934));
                var target = el("div", "row-option-line", null, part);
                showWhile(src, a, "IsOutputAxisSource", target);
                target.appendChild(label(SW.Macro_SourceAxis));
                target.appendChild(tag(fixedCombo(src, a, "AxisTarget", OUTPUT_AXES, { minWidth: 150, label: SW.Macro_SourceAxis }), 15939));
                target.appendChild(settingReset(src, a, "AxisTarget", SW.Macro_SourceAxis, 15948));
                var device = part.appendChild(K.stack());
                showWhile(src, a, "IsDeviceAxisSource", device);
                sourceRows(src, a, pad, device, { device: 15954, deviceReset: 15961, axis: 15965, record: 15971, clear: 15977, axisReset: 15986 });
                var speed = el("div", "row-option-line", null, part);
                speed.appendChild(label(SW.Macro_Sensitivity));
                speed.appendChild(tag(K.uiSlider(src, a, "MouseSensitivity", {
                    min: 1, max: 100, cls: "macro-actions-slider", label: SW.Macro_Sensitivity
                }), 15991));
                speed.appendChild(tag(K.valueEdit(src, a, "MouseSensitivity", {
                    format: K.upTo2, label: SW.Macro_Sensitivity
                }), 15995));
                speed.appendChild(settingReset(src, a, "MouseSensitivity", SW.Macro_Sensitivity, 15996));
                var invert = el("div", "row-option-line", null, part);
                invert.appendChild(label(SW.Macro_InvertAxis));
                invert.appendChild(tag(K.switchCheck(src, a, "InvertAxis", SW.Macro_InvertAxis), 16000));
                invert.appendChild(settingReset(src, a, "InvertAxis", SW.Macro_InvertAxis, 16002));
                part.appendChild(note(SW.Macro_MouseMoveHint));
                return part;
            }
        },
        // StepFieldsAnyMouseButton (16011-16027), for the mouse button
        // press, release and latch (IsAnyMouseButtonType): Buttons, the five
        // buttons in the markup's order and words, each Tag the name of a
        // MacroMouseButton. The reset puts back Left (SettingResetCommands.cs
        // 1856-1859).
        {
            flag: "IsAnyMouseButtonType",
            members: ["MouseButton"],
            build: function (src, a) {
                var row = line();
                row.appendChild(label(SW.Macro_Buttons));
                row.appendChild(tag(fixedCombo(src, a, "MouseButton", [
                    { text: SW.Macro_MouseLeft, value: "Left" },
                    { text: SW.Macro_MouseRight, value: "Right" },
                    { text: SW.Macro_MouseMiddle, value: "Middle" },
                    { text: SW.Macro_MouseX1, value: "X1" },
                    { text: SW.Macro_MouseX2, value: "X2" }
                ], { minWidth: 120, label: SW.Macro_Buttons }), 16015));
                row.appendChild(settingReset(src, a, "MouseButton", SW.Macro_Buttons, 16023));
                return row;
            }
        }
    ];

    function typeRow(fsrc, action) {
        var catalog = root() && root().MacroTypeCatalog;
        if (!K.sent(action, "Type") || !catalog || !K.sent(catalog, "Choices")) return null;
        var row = line();
        row.appendChild(label(SW.Macro_ActionType));
        // The ComboBox (16036-16062): the catalog's choices by Label under
        // their Category's head (InputGroupHead, 812-818), each with its
        // Tooltip, 150 wide at the least, writing Type. It has no name of
        // its own, so it reads as its row's reset names the setting, Type
        // (Common/AccessibleNames.cs 30-33 and 611-625).
        //
        // A step can hold a type the box leaves out of its list, as one in
        // settings brought from a PC does (model/PageRoot.cs, CatalogRoot).
        // That step's list has the type too, where PadForge's catalog has
        // it, so the picker shows PadForge's label for it. No other step's
        // list offers it, and the step's own loses it with the type.
        function choices() {
            var offered = K.list(catalog.Choices);
            if (!K.sent(catalog, "AllChoices")) return offered;
            var types = offered.map(function (c) { return c && c.Type; });
            return K.list(catalog.AllChoices).filter(function (c) {
                return !!c && (c.Type === action.Type || types.indexOf(c.Type) >= 0);
            });
        }
        row.appendChild(tag(picker(fsrc, action, "Type", {
            items: choices, byValue: true,
            display: "Label", value: "Type", group: "Category", tip: "Tooltip",
            minWidth: 150, label: SW.Macro_ActionType, watch: [catalog, "Choices"]
        }), 16036));
        row.appendChild(settingReset(fsrc, action, "Type", SW.Macro_ActionType, 16063));
        return row;
    }

    // An open step's fields: the Type row, then each part the step's
    // flags show. A part's build(src, action, pad) gets the pad the macro
    // is on, for the calls a part asks the box to run on the pad's page.
    function buildFields(action, pad) {
        var fsrc = new K.Source();
        var fields = h("div", "macro-actions-fields stack-panel");
        var type = typeRow(fsrc, action);
        if (type) fields.appendChild(type);
        PARTS.forEach(function (p) {
            var slot = null, built = false;
            function sync() {
                var on = K.isOn(action[p.flag]);
                if (on && !built && K.sentAll(action, p.members || []) && (!p.ready || p.ready())) {
                    built = true;
                    slot = p.build(fsrc, action, pad);
                    if (slot) {
                        fields.insertBefore(slot, placeholder);
                        if (UI && UI.upgrade) UI.upgrade(slot);
                    }
                }
                if (slot) K.show(slot, on);
            }
            // The part's place among the others, so a part built later
            // stands where the markup puts it.
            var placeholder = document.createComment(p.flag);
            fields.appendChild(placeholder);
            fsrc.watch(action, p.flag, sync);
            if (p.members) fsrc.watch(action, p.members, sync);
            sync();
        });
        return { node: fields, src: fsrc };
    }

    // The list

    // A PartList of StepItems (App.xaml 998-1010, PadPage.xaml 184-227),
    // one under the other, with no scroll view of its own, in parent:
    // the Do part's steps (ActionsList, 14255-14265) and a menu's cells
    // (CellsList, 16898-16901), which both lists draw alike. o: {
    //   owner: the object whose list it is, the ListBox's DataContext;
    //   items and selected: the members ItemsSource and SelectedItem bind;
    //   label: the list's name for a screen reader;
    //   name: the member an item is read by (StepItem 187, CellItem 236);
    //   head(isrc, item, head): fills an item's head from its
    //     ItemTemplate and gives back { picked: [buttons shown only on the
    //     picked item], tabs: [buttons that are Tab stops on it], place(i):
    //     what the item shows of its place, i from 0 };
    //   fields(item): the picked item's fields, { node, src }, made when it
    //     is picked and dropped when it is not (the StepFields template);
    //   move: for the Do part alone, { can(), run(from, to) }, the drag and
    //     Alt+Up and Alt+Down of ActionsList's handlers (PadPage.xaml.cs
    //     6870-6970), which CellsList has none of }.
    // Gives back { list, close }.
    function partList(src, parent, o) {
        var owner = o.owner, steps = new Map(), order = [], dragging = null;
        var list = el("div", "macro-actions-list", null, parent);
        list.setAttribute("role", "listbox");
        list.setAttribute("aria-label", o.label);

        function items() { return K.list(owner[o.items]); }
        function picked() { return owner[o.selected]; }

        function makeStep(item) {
            var isrc = new K.Source();
            var node = h("div", "macro-actions-step");
            node.setAttribute("role", "option");
            node.tabIndex = 0;
            // The head (199-206): what a press picks and a drag takes hold
            // of.
            var head = el("div", "macro-actions-step-head", null, node);
            head.draggable = canMove();
            var parts = o.head(isrc, item, head);
            var step = { item: item, node: node, head: head, parts: parts, src: isrc, fields: null };
            function named() {
                var t = item[o.name] == null ? "" : String(item[o.name]);
                node.setAttribute("aria-label", t);
            }
            named();
            isrc.watch(item, o.name, named);
            return step;
        }

        // StepFields_KeyDown (PadPage.xaml.cs 6896-6905), on both lists'
        // StepFields (16031, 16906): a key that would move the list's pick
        // stops at the fields when no field took it.
        function openFields(step) {
            var f = o.fields(step.item);
            f.node.addEventListener("keydown", function (e) {
                if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/.test(e.key)) e.stopPropagation();
            });
            step.fields = f;
            step.node.appendChild(f.node);
            if (UI && UI.upgrade) UI.upgrade(f.node);
        }

        function dropFields(step) {
            if (!step.fields) return;
            closeLists(step.fields.node);
            step.fields.src.close();
            step.fields.node.remove();
            step.fields = null;
        }

        function dropStep(step) {
            dropFields(step);
            step.src.close();
            step.node.remove();
        }

        // The items in the list's order, each kept while its object is in
        // the list, so an item that moves keeps its element and its focus.
        function render() {
            var now = items().filter(function (a) { return a && typeof a === "object" && a.$id !== undefined; });
            var keep = new Set(now.map(function (a) { return a.$id; }));
            steps.forEach(function (step, id) {
                if (!keep.has(id)) { dropStep(step); steps.delete(id); }
            });
            var focused = document.activeElement, refocus = null, made = [];
            now.forEach(function (a, i) {
                var step = steps.get(a.$id);
                if (!step) { step = makeStep(a); steps.set(a.$id, step); made.push(step); }
                if (step.node.contains(focused)) refocus = focused;
                if (step.parts.place) step.parts.place(i);
                if (list.children[i] !== step.node) list.insertBefore(step.node, list.children[i] || null);
            });
            // An item made here has its shared controls drawn once it
            // stands in the list.
            if (UI && UI.upgrade) made.forEach(function (step) { UI.upgrade(step.node); });
            order = now;
            // An item that moved keeps the focus, brought into view
            // (6956-6959).
            if (refocus && document.activeElement !== refocus && document.contains(refocus)) {
                refocus.focus({ preventScroll: true });
                refocus.scrollIntoView({ block: "nearest" });
            }
            pick();
        }

        // The picked item is open (216-222): an ember rim, the ember fill
        // on its head, its fields under the head, and the buttons its
        // template shows and makes Tab stops on the picked item alone.
        function pick() {
            var p = picked();
            steps.forEach(function (step) {
                var on = same(step.item, p);
                step.node.setAttribute("aria-selected", on ? "true" : "false");
                step.node.classList.toggle("picked", on);
                (step.parts.picked || []).forEach(function (b) { b.hidden = !on; });
                (step.parts.tabs || []).forEach(function (b) { b.tabIndex = on ? 0 : -1; });
                if (on && !step.fields) openFields(step);
                else if (!on && step.fields) dropFields(step);
            });
        }

        function stepOf(node) {
            var item = node && node.closest ? node.closest(".macro-actions-step") : null;
            if (!item || item.parentNode !== list) return null;
            for (var i = 0; i < order.length; i++) {
                var step = steps.get(order[i].$id);
                if (step && step.node === item) return step;
            }
            return null;
        }

        function choose(item) {
            if (!same(picked(), item)) src.set(owner, o.selected, item);
        }

        function focusStep(item) {
            var step = steps.get(item.$id);
            if (!step) return;
            step.node.focus({ preventScroll: true });
            step.node.scrollIntoView({ block: "nearest" });
        }

        function canMove() { return !!o.move && o.move.can(); }

        // A control inside an item takes its own press: a ButtonBase, a
        // TextBox, a ComboBox and the other controls mark it handled, and
        // the item never sees it (wpf ListBoxItem.cs 241-249).
        var CONTROL = "button, input, select, textarea, label, a[href], [tabindex], [contenteditable]";
        function takenByControl(step, node) {
            var c = node && node.closest ? node.closest(CONTROL) : null;
            return !!c && c !== step.node && step.node.contains(c);
        }

        // An item the keys or the pointer go to takes the focus, and the
        // pick unless Ctrl is held (ListBox.FocusItem and
        // MakeKeyboardSelection, ListBox.cs 898-913 and 970-980).
        var quiet = false;
        function navigate(item, ctrl) {
            if (!ctrl) choose(item);
            quiet = true;
            focusStep(item);
            quiet = false;
        }

        // A press on an item with the left or the right button gives it
        // the focus and the pick, and a press with Ctrl on the picked item
        // takes the pick away (ListBoxItem.cs 241-274, ListBox.cs
        // 691-716). With move, a left press on the head may start a drag
        // (PadPage.xaml.cs 6870-6893). Any other left press holds the list
        // until the button comes up, and the pointer goes to each item it
        // enters meanwhile (ListBox.cs 691-699 and 761-767, ListBoxItem.cs
        // 280-294).
        var pressedHead = null, holding = false;
        list.addEventListener("mousedown", function (e) {
            pressedHead = null;
            holding = false;
            if (e.button !== 0 && e.button !== 2) return;
            var step = stepOf(e.target);
            if (!step || takenByControl(step, e.target)) return;
            if (e.button === 0 && o.move && step.head.contains(e.target)) {
                pressedHead = step;
                // A drag starts from this press only while the box takes
                // the move.
                step.head.draggable = canMove();
            } else if (e.button === 0) {
                holding = true;
            }
            if (!same(picked(), step.item)) choose(step.item);
            else if (e.ctrlKey) src.set(owner, o.selected, null);
        });
        list.addEventListener("mouseover", function (e) {
            if (!holding) return;
            if (!(e.buttons & 1)) { holding = false; return; }
            var step = stepOf(e.target);
            if (step && !step.node.contains(e.relatedTarget)) navigate(step.item, e.ctrlKey);
        });
        src.listen(document, "mouseup", function (e) { if (e.button === 0) holding = false; }, true);

        // The focus the keys bring to an item from inside the list brings
        // the pick with it (ListBox.cs 575-603), so Tab and Shift+Tab pick
        // each item they reach from the one before.
        src.keyboardLast();
        list.addEventListener("focusin", function (e) {
            var step = stepOf(e.target);
            if (quiet || !step || e.target !== step.node || !src.keyboardLast()) return;
            if (e.relatedTarget && list.contains(e.relatedTarget)) choose(step.item);
        });

        // The drag (6907-6938), with move: an item taken by its head and
        // dropped on another moves there, or to the end when dropped
        // between items. Drag and drop draws no picture of the item, as
        // WPF's drag draws none: the drag's picture is a blank element, on
        // the page only while the drag starts.
        var blank = null;
        function dropBlank() {
            if (blank) { blank.remove(); blank = null; }
        }
        list.addEventListener("dragstart", function (e) {
            var step = stepOf(e.target);
            if (!step || step !== pressedHead || e.target !== step.head || !canMove()) { e.preventDefault(); return; }
            dragging = step.item;
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/x-padforge-macro-action", String(step.item.$id));
            dropBlank();
            blank = h("span", "macro-actions-drag-image");
            document.body.appendChild(blank);
            e.dataTransfer.setDragImage(blank, 0, 0);
            src.later(0, dropBlank);
        });
        list.addEventListener("dragover", function (e) {
            if (!dragging) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
        });
        list.addEventListener("drop", function (e) {
            if (!dragging) return;
            e.preventDefault();
            var from = indexOf(order, dragging);
            var target = stepOf(e.target);
            var to = target ? indexOf(order, target.item) : order.length - 1;
            var moved = dragging;
            dragging = null;
            if (from < 0 || to < 0 || to === from) return;
            o.move.run(from, to);
            choose(moved);
        });
        list.addEventListener("dragend", function () { dragging = null; pressedHead = null; });

        // Whether the open item's fields hold a control the focus can
        // reach.
        function fieldsHoldControl(step) {
            if (!step.fields) return false;
            var all = step.fields.node.querySelectorAll("button, input, select, textarea, [tabindex]");
            for (var i = 0; i < all.length; i++) {
                var c = all[i];
                if (!c.disabled && c.tabIndex >= 0 && c.getClientRects().length) return true;
            }
            return false;
        }

        // The keys (ListBox.OnKeyDown, wpf ListBox.cs 305-500, and, with
        // move, ActionsList_PreviewKeyDown, PadPage.xaml.cs 6943-6970). Up
        // and Down go to the item before or after, Home and PageUp to the
        // first, End and PageDown to the last: the list has no scroll view,
        // so a page is the whole list (ItemsControl.cs 2747-2853). Up past
        // the first and Down past the last leave the key to the page. Down
        // from one of the open item's buttons goes to the item itself,
        // since the nearest control that way is in its fields
        // (ItemsControl.cs 1919-2143). Space on an item gives it the pick,
        // and with Ctrl takes the pick from the picked item. With move,
        // Alt+Up and Alt+Down move the picked item one place while the item
        // itself has the focus, and it keeps the focus.
        list.addEventListener("keydown", function (e) {
            var step = stepOf(e.target);
            if (!step || (step.fields && step.fields.node.contains(e.target))) return;
            var onItem = e.target === step.node;
            if (o.move && e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                if (!onItem) return;
                e.preventDefault();
                var at0 = indexOf(order, picked());
                var to = at0 + (e.key === "ArrowUp" ? -1 : 1);
                if (!canMove() || at0 < 0 || to < 0 || to >= order.length) return;
                var moving = order[at0];
                o.move.run(at0, to);
                choose(moving);
                return;
            }
            // Space with Alt and not Ctrl is the window's (ListBox.cs
            // 391-438).
            if (e.key === " " && onItem && !(e.altKey && !e.ctrlKey) && !e.metaKey) {
                e.preventDefault();
                if (e.ctrlKey && same(picked(), step.item)) src.set(owner, o.selected, null);
                else choose(step.item);
                return;
            }
            if (e.altKey || e.metaKey) return;
            var at = indexOf(order, step.item);
            var next = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, PageUp: 0, End: order.length - 1, PageDown: order.length - 1 }[e.key];
            if (next === undefined) return;
            if (e.key === "ArrowDown" && !onItem && fieldsHoldControl(step)) next = at;
            if (next < 0 || next >= order.length) return;
            e.preventDefault();
            navigate(order[next], e.ctrlKey);
        });

        src.watch(owner, o.items, render);
        src.watch(owner, o.selected, pick);
        render();

        function close() {
            steps.forEach(dropStep);
            steps.clear();
            closeLists(list);
            dropBlank();
            list.remove();
        }
        return { list: list, close: close };
    }

    // A step's own button, or a cell's (StepButton, 230-233): a
    // QuietResetButton that is no Tab stop while its item is not picked.
    function stepButton(words) {
        var b = h("button", "ui-button quiet-reset macro-actions-step-button");
        b.type = "button";
        b.title = words;
        b.setAttribute("aria-label", words);
        b.tabIndex = -1;
        return b;
    }

    // The part

    function mount(host, macro, pad) {
        if (!host || !macro) return { unmount: function () { } };
        var src = new K.Source(), gone = false;

        // MacroDoBlock (14244-14246): an EditorBlock, a hairline over it and
        // 20 at its start, with its head, Do.
        var block = el("div", "macro-actions-block", null, host);
        el("div", "macro-actions-head", SW.Macro_Do_Header, block);

        // ActionsList (14255-14265). A ListBox with no name of its own
        // reads as the label before it, Do (Common/AccessibleNames.cs 85,
        // 360 and 611-625). Each step is read by what it does (187).
        var steps = partList(src, block, {
            owner: macro, items: "Actions", selected: "SelectedAction", label: SW.Macro_Do_Header, name: "DisplayText",
            // The item's template (16147-16187): the step's number, its
            // words, and its Duplicate and Remove. The open step has
            // Duplicate, and both its buttons are Tab stops (16181-16185).
            head: function (isrc, action, head) {
                var num = el("span", "macro-actions-step-number", null, head);
                var text = el("span", "macro-actions-step-text", null, head);
                var dup = stepButton(SW.Common_Duplicate);
                dup.classList.add("macro-actions-duplicate");
                // E8C8 at 13 (16166), Copy24 in its place. E8C8 inks 0.875
                // by 1 of its em (segmdl2.ttf) and Copy24 0.668 by 0.832 of
                // its box, so no one size inks both sides alike: at 16.3
                // the two ink the same area, 10.9 by 13.6 where E8C8 inks
                // 11.4 by 13, both centered in their boxes.
                dup.appendChild(UI.symbol("Copy24", 16.3));
                K.commandButton(isrc, dup, macro, "DuplicateActionCommand");
                head.appendChild(dup);
                var rem = stepButton(SW.Common_Remove);
                rem.classList.add("macro-actions-remove");
                rem.appendChild(pathIcon("M 3.5,3.5 L 10.5,10.5 M 10.5,3.5 L 3.5,10.5", 14, 1.3));
                K.commandButton(isrc, rem, macro, "RemoveStepCommand", action);
                head.appendChild(rem);
                function words() { text.textContent = action.DisplayText == null ? "" : String(action.DisplayText); }
                words();
                isrc.watch(action, "DisplayText", words);
                return {
                    picked: [dup], tabs: [dup, rem],
                    // OneBasedIndexConverter of the item's AlternationIndex
                    // (16156-16159, Converter/OneBasedIndexConverter.cs
                    // 16-17).
                    place: function (i) { num.textContent = String(i + 1); }
                };
            },
            fields: function (action) { return buildFields(action, pad); },
            // Actions.Move (PadPage.xaml.cs 6936, 6979): the box moves the
            // one step with the list's own Move, so the step keeps its pick
            // and its bindings, and the list's change comes back. Actions
            // has no setter, so the page runs the macro's command
            // Actions.Move with the two places, { From, To }, while the
            // macro lists it among its $commands. Until then no drag starts
            // and Alt+Up and Alt+Down do nothing.
            move: {
                can: function () { return src.has(macro, "Actions.Move"); },
                run: function (from, to) { if (src.has(macro, "Actions.Move")) src.invoke(macro, "Actions.Move", { From: from, To: to }); }
            }
        });

        // Add Action (16192-16201): a QuietTextButton drawn out 14, so its
        // plus stands at the steps' edge, running AddActionCommand.
        var add = h("button", "ui-button quiet macro-actions-quiet-text macro-actions-add");
        add.type = "button";
        add.setAttribute("aria-label", SW.Macro_AddAction);
        var plus = pathIcon("M 7,3 L 7,11 M 3,7 L 11,7", 14, 1.3);
        plus.classList.add("macro-actions-add-plus");
        add.appendChild(plus);
        el("span", null, SW.Macro_AddAction, add);
        K.commandButton(src, add, macro, "AddActionCommand");
        block.appendChild(add);
        if (UI && UI.upgrade) UI.upgrade(block);

        function unmount() {
            if (gone) return;
            gone = true;
            steps.close();
            closeLists(block);
            src.close();
            block.remove();
        }
        return { unmount: unmount };
    }

    global.BoxMacroActions = { mount: mount, picker: picker, partList: partList, stepButton: stepButton, pathIcon: pathIcon };
})(window);
