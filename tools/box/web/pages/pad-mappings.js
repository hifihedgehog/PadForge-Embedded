// Section 0 of the controller page, Mappings (Keys & Mouse, Notes & Controls
// or Hands by the slot's type): PadForge's section 0 (Views/PadPage.xaml
// 2952-4318, bb59658c8). The card's head stays put over the view: the
// Picture and List switch, the layer tabs, the list's tools, Map All and
// More. Under it stand the list's chips, then the view.
//
// The Picture view is PadForge's picture (3544-3648): on the page's ground
// and its ember floor, the slot's own controller in the view ApplyViewMode
// picks (PadPage.xaml.cs 869-939). That is the raw controls of an Extended
// slot without art of its own (schematic.js), the sliders and keys of a MIDI
// slot (midi-preview.js), the keyboard and mouse of a Keyboard + Mouse slot
// (kbm-preview.js), and otherwise the controller's model, PadForge's 2D art
// through its layout_view.js or the 3D model through viewer3d.js, with the
// 2D/3D toggle. The view and its pose follow the pad's own members, as
// PadForge's views bind the pad. The VR view is not ported, and its ground
// stays empty.
// Under the picture stand the line a recording shows and the bar of the
// picked control with its row's lines (3650-3820).
//
// The List view is PadForge's mapping table (3828-4318): a band for each
// kind of output in a gamepad's list, a row for each output, a cell in the
// row under each device's column, and in the cell a tag for each input of
// that device that drives the output. The rows, columns, cells and tags are
// PadForge's own objects as the box sends them (data/model.js), and the
// commands go to the box. The search and the devices the pickers hide are
// the slot's own (MappingInputSearch, PickerDeviceFilterEntries), and every
// section's pickers go by them (padforge.pad.pickerFilter in pages/pad.js).
// What only steers this viewer's view is held here for each slot, as
// PadForge holds it in its page or view model and never saves it: the
// view, the scope, the picked control, the folded groups, the open row, the
// not-connected fold and the sideways scroll.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI, Icons = global.BoxIcons, Kit = global.BoxPadKit;
    var h = S.h;
    var NS = "http://www.w3.org/2000/svg";

    // PadForge's words (Resources/Strings/Strings.resx, line by key).
    var MW = BoxWords({
        Pad_View_Picture: "Picture",                 // 395
        Pad_View_List: "List",                       // 396
        Pad_SwitchTo2D: "Switch to 2D view",         // 2389
        Pad_SwitchTo3D: "Switch to 3D view",         // 2390
        Pad_ToggleAnnotations: "Mapping Annotations", // 3801
        Mapping_CapSenseLeftStickTouch: "Left Stick Touch",     // 3187
        Mapping_CapSenseRightStickTouch: "Right Stick Touch",   // 3188
        Mapping_CapSenseLeftGripTouch: "Left Grip Touch",       // 3189
        Mapping_CapSenseRightGripTouch: "Right Grip Touch",     // 3190
        Mapping_FilterSearch_Placeholder: "Filter outputs and inputs",                                       // 5341
        Mapping_FilterSearch_Tooltip: "Shows only the rows and inputs that match. Press Ctrl+F to type here.", // 5342
        Mapping_FilterDevices_Tooltip: "Choose which devices’ inputs the pickers offer",                     // 5343
        Mapping_FilterDevices_Header: "Shown in the Picker",                                                 // 5344
        Pad_Mapping_Scope_Tooltip: "Narrow the table to keyboard rows or mouse rows.",                       // 5703
        Pad_Mapping_Scope_All: "All",                // 5694
        Pad_Mapping_Scope_Mouse: "Mouse",            // 5700
        Pad_Mapping_Scope_Keyboard: "Keyboard",      // 5697
        Menu_TypesThrough: "Types Through",          // 6778
        DeviceType_Keyboard: "Keyboard",             // 1538
        DeviceType_Mouse: "Mouse",                   // 1537
        Pad_Kbm_Device_Keyboard_Tooltip: "Windows input types each key through Windows, and programs can tell it came from software. A keyboard model types it on a virtual keyboard that programs see as that hardware. The mapping table hides the keys the model cannot send.", // 5667
        Pad_Kbm_Device_Mouse_Tooltip: "Windows input moves the pointer through Windows, and programs can tell it came from software. A mouse model moves it with a virtual mouse that programs see as that hardware. The mapping table hides the buttons and wheels the model does not have.", // 5670
        Pad_MapAll: "Map All",                       // 2393
        Pad_MapAllOneByOne: "Sequentially record all mappings one by one",                                  // 2395
        Common_More: "More",                         // 79
        Common_Copy: "Copy",                         // 71
        Pad_CopyTooltip: "Copy all mappings and settings to clipboard",                                     // 2396
        Common_Paste: "Paste",                       // 72
        Pad_PasteTooltip: "Paste mappings and settings from clipboard",                                     // 2397
        Pad_CopyFrom: "Copy From…",                  // 2398
        Pad_CopyFromTooltip: "Copy settings from another configured device",                                // 2399
        Pad_ClearAll: "Clear All",                   // 2401
        Pad_ClearMappings: "Clear Mappings",         // 2088
        Pad_ClearMappingsConfirm: "Every mapping on this layer will be cleared. Source assignments, extra sources, and combine settings reset to defaults.", // 2089
        Common_Cancel: "Cancel",                     // 63
        Common_Save: "Save",                         // 62
        Pad_Shift_AddLayer: "Add Layer",             // 4038
        Pad_Shift_AddLayer_Tooltip: "Add a shift layer. A second mapping table that activates while a button is held or toggled.", // 4039
        Pad_Shift_Configure: "Configure Activator…",  // 4068
        Pad_Shift_Rename: "Rename Layer…",           // 4069
        Pad_Shift_Copy: "Copy Layer Rows",           // 4074
        Pad_Shift_Paste: "Paste Rows into Layer",    // 4075
        Pad_Shift_Clear: "Clear Layer Rows",         // 4076
        Pad_Shift_Delete: "Delete Layer",            // 4077
        Pad_Shift_LayerName: "Layer Name",           // 4045
        Pad_Chip_Curve: "Curve",                     // 432
        Pad_Gyro: "Gyro",                            // 3213
        Pad_Chip_ShiftLayers: "Shift Layers",        // 433
        Pad_Chip_Inverted: "Inverted",               // 434
        Pad_Sticks_Section_DeadZone: "Deadzone",     // 2581
        Pad_List_GamesSee: "Games see",              // 2403
        Pad_Mappings: "Mappings",                    // 1901
        Pad_CombineChip_Tooltip: "How this row’s sources merge when more than one is active. Open the row to change it under Combine.", // 3383
        Pad_HeaderOptions: "Options",                // 2417
        Common_Clear: "Clear",                       // 109
        Pad_List_Scroll: "Scroll the devices sideways",                                                     // 2407
        Preview_Buttons: "Buttons",                  // 4021
        Preview_DPad: "D-Pad",                       // 4020
        Preview_CCOutputs: "CC Outputs",             // 4016
        Preview_NoteOutputs: "Note Outputs",         // 4017
        Pad_MouseMovement: "Mouse Movement",         // 2596
        Pad_ScrollUp: "Up",                          // 2597
        Pad_ScrollDown: "Down",                      // 2598
        Pad_ScrollLeft: "Left",                      // 2599
        Pad_ScrollRight: "Right",                    // 2600
        Pad_Triggers: "Triggers",                    // 1903
        Menu_Host_LeftStick: "Left Stick",           // 5213
        Menu_Host_RightStick: "Right Stick",         // 5214
        Pad_Touchpad: "Touchpad",                    // 2914
        Pad_Band_Motion: "Motion",                   // 399
        Pad_Band_Count_One_Format: "{0} output",     // 397
        Pad_Band_Count_Format: "{0} outputs",        // 398
        Pad_List_Cell_Tooltip: "Click, then press the input on this device that should drive {0}",          // 2406
        Home_Device_NotConnected: "Not connected",   // 343
        Pad_List_ShowNotConnected_Tooltip: "Show a column for each device that is not connected",           // 2405
        Pad_Mapping_RapidTrigger_Distance: "Distance", // 2425
        Pad_Mapping_RapidTrigger_Distance_Tooltip: "How far the input must rise to release, or push back down to press again, as a percent of its full travel. It applies while the input stays past the deadzone.", // 2426
        Pad_Mapping_Rate: "Rate", // 2434
        Pad_Mapping_Rate_Tooltip: "Sweep speed in units per second. 0.5 = full range in 2 s. 2 = full range in 0.5 s.", // 2435
        Pad_Mapping_Sticky: "Sticky", // 2436
        Pad_Mapping_Sticky_Tooltip: "When checked, the accumulator holds its value after release (cruise control). When unchecked, it snaps back to Min on release.", // 2437
        Pad_Mapping_Min: "Min", // 2438
        Pad_Mapping_Min_Tooltip: "Lower bound of the accumulator. -1 = full negative for bipolar axis targets. 0 = unipolar.", // 2439
        Pad_Mapping_Max: "Max", // 2440
        Pad_Mapping_Max_Tooltip: "Upper bound of the accumulator. 1 = full positive.", // 2441
        Pad_Mapping_Ramp_Attack: "Attack", // 2443
        Pad_Mapping_Ramp_Attack_Tooltip: "Seconds to reach full deflection while the matching key is held. 0 = instant.", // 2444
        Pad_Mapping_Ramp_Release: "Release", // 2445
        Pad_Mapping_Ramp_Release_Tooltip: "Seconds to return to center after release. 0 = instant.", // 2446
        Pad_Mapping_Ramp_Reverse: "Reverse", // 2447
        Pad_Mapping_Ramp_Reverse_Tooltip: "How much faster the axis returns to center when you press the opposite key before it settles. 1 = no speed-up.", // 2448
        Pad_Mapping_Ramp_Autocenter: "Autocenter", // 2449
        Pad_Mapping_Ramp_Autocenter_Tooltip: "When checked, the axis ramps back to center on release. When unchecked, it holds its last position.", // 2450
        Pad_Invert: "Invert", // 2419
        Pad_InvertOutput_Tooltip: "Reverses this input’s result. On a half-axis source the Invert box selects which half of the axis is read, so this is the control that flips the output direction.", // 3786
        Pad_InvertOutput: "Flip Output", // 3783
        Mapping_GyroSensitivity: "Sensitivity", // 3349
        Mapping_GyroSensitivity_Tooltip: "Per-source gyro sensitivity multiplier. 1.0 = the engine’s default (500°/s → full deflection). Values above 1.0 are more sensitive. Values below 1.0 are less sensitive.", // 3369
        Mapping_LeanSensitivity_Tooltip: "Per-source tilt sensitivity multiplier. 1.0 = 90° of tilt for full deflection. Values above 1.0 reach full deflection with less tilt.", // 3370
        Pad_Mapping_Accel: "Acceleration", // 3784
        Pad_Mapping_Accel_Tooltip: "Fast motion on this input is amplified, slow motion passes through unchanged. 0 keeps the response flat. Imports carry Steam’s mouse acceleration here on stick-hosted rows.", // 3785
        Mapping_MouseSpeedSensitivity_Tooltip: "How much of the stick a speed gives. At 1.00 the stick reaches full deflection at 16,000 counts a second, at every polling rate and mouse report rate.", // 3441
        Mapping_MouseSpeedSensitivity: "Sensitivity", // 3440
        Mapping_MouseBackToCenter_Tooltip: "Once the mouse slows or stops, the stick comes back no faster than this. 0 lets it come back with the mouse.", // 3443
        Mapping_MouseBackToCenter: "Back to Center", // 3442
        Common_Seconds: "seconds", // 123
        Mapping_AxisRelative_Tooltip: "For a trackball or a spinner that reports how far it turned. When on, the axis holds a position as Mouse Travel does and takes the travel settings. SDL reads a generic controller through DirectInput, which reads every axis as a position, so this switch says which axes move this way.", // 3447
        Mapping_AxisRelative: "Moves Relatively", // 3446
        Mapping_MouseTravelCounts_Tooltip: "How far the mouse or the wheel moves from center to full lock, in the counts it reports. A higher number steers finer and takes more hand travel.", // 3409
        Mapping_MouseTravelCounts_Tooltip_Dpi: "With the mouse’s DPI set on its device panel, the travel also shows in centimeters.", // 3410
        Mapping_MouseTravelCounts: "Travel to Full Lock", // 3408
        Mapping_MouseTravelCentering_Tooltip: "Off holds the wheel where the hand left it. Spring brings it back over Return Time. From Telemetry pulls it back as a car’s steering does at the game’s speed and grip: steeply near center and softer further out, still at a standstill, firmer with speed, light when the tires slide. With no game sending telemetry it pulls as at 100 km/h on a dry road. From the Game’s Force lets a virtual wheel’s own force feedback turn it.", // 3413
        Mapping_MouseTravelCentering: "Centering", // 3412
        Mapping_MouseTravelReturnTime_Tooltip: "How long Spring takes to bring the wheel 95% of the way back. 0 centers it at once. From Telemetry takes this long from near center at 100 km/h on a dry road.", // 3419
        Mapping_MouseTravelReturnTime: "Return Time", // 3418
        Mapping_MouseTravelSteer_Tooltip: "Always lets the mouse steer at all times. While Held and Center lets it steer only while the Steer Input is held, then brings it back to center, by Centering where the source has one and at once where it has none. While Held and Stay lets it steer only while the input is held and leaves it where it was let go. Toggle turns steering on or off with each press of the Steer Input. So one mouse can steer and look around.", // 3421
        Mapping_MouseTravelSteer: "Steer", // 3420
        Mapping_MouseTravelSteerInput_Tooltip: "The button that lets the mouse steer, on any device of this slot. With none picked, the mouse always steers.", // 3426
        Mapping_MouseTravelSteerInput: "Steer Input", // 3425
        Mapping_MouseTravelSmoothing_Tooltip: "Evens out a mouse that reports unevenly. The stick trails the hand by about this long. 0 is off.", // 3428
        Mapping_MouseTravelSmoothing: "Smoothing", // 3427
        Common_Ms: "ms", // 121
        Mapping_MouseTravelLockAtSpeed_Tooltip: "With Game Telemetry on, how much of the lock is left at 200 km/h. At 100% the whole lock is there at every speed.", // 3430
        Mapping_MouseTravelLockAtSpeed: "Lock at Speed", // 3429
        Mapping_IrPointerSensitivity: "Sensitivity", // 3470
        Mapping_IrPointerSensitivity_Tooltip: "Per-source IR pointer sensitivity. 1.0 reaches full stick deflection at the edge of the camera’s field of view. Values above 1.0 reach full deflection with less aim travel. Values below 1.0 need more.", // 3471
        Mapping_MouseMotionSensitivity_Tooltip: "Sensitivity of the mouse motion per source. 1.0 reaches full deflection at the same speed a real mouse would, values above 1.0 need less motion, values below need more.", // 3473
        Mapping_Gate_Tooltip: "This source counts only while this input also reads as pressed on the same controller. A zone test from an import reads as the stick or trigger range it checks.", // 3351
        Mapping_Gate: "Only While", // 3350
        Mapping_Gate_Pick: "Change Input", // 3354
        Mapping_Gate_Pick_Tooltip: "Picks another input to wait on.", // 3355
        Mapping_Gate2_Tooltip: "A second input this source also waits on.", // 3353
        Mapping_Gate2: "And While", // 3352
        Mapping_SourceCurve_Tooltip: "Raises this input’s reading to this power before it drives the output. 0 and 1 leave it straight. Above 1 is slower near the center.", // 3357
        Mapping_SourceCurve: "Curve", // 3356
        Mapping_SourceOuterRange_Tooltip: "The output reaches full at this much of the travel. 100% is off.", // 3359
        Mapping_SourceOuterRange: "Outer Range", // 3358
        Mapping_SourceAntiDeadzone_Tooltip: "The output starts at this much as soon as the input moves. 0 is off.", // 3361
        Mapping_SourceAntiDeadzone: "Anti-Deadzone", // 3360
        Mapping_SourceDeadZoneShape_Tooltip: "Off leaves the read alone. Axial measures this axis alone. Radial measures the stick pair together.", // 3363
        Mapping_SourceDeadZoneShape: "Deadzone Shape", // 3362
        Mapping_SourceInnerDeadzone_Tooltip: "Below this much of the travel the input reads as centered.", // 3368
        Mapping_SourceInnerDeadzone: "Inner Deadzone", // 3367
        Pad_Row_TrimStick: "Trim Stick", // 2413
        Pad_Row_Mode: "Mode", // 2409
        Pad_Mapping_Kind_Tooltip: "Direct - read the source descriptor. Toggle - one press holds the output on and the next press releases it. Rapid Trigger - past the deadzone, a small rise releases and a small push presses again. Incremental - ramp an accumulator via Up/Down buttons. Invert On Hold - flip the row’s output while a modifier button is held. Ramp - a time-based axis envelope (attack and release) driven by Up/Down direction keys.", // 2429
        Pad_HeaderSource: "Source", // 2402
        Pad_Mapping_ExtraSourcePickerTooltip: "Pick the source from any device assigned to this slot.", // 2549
        Mapping_Preview: "Preview", // 3449
        Mapping_Preview_Tooltip: "Shows how this family follows your own mouse. Nothing is mapped until you pick it.", // 3450
        Mapping_Preview_Moving: "Previewing. Move your mouse.", // 3451
        Pad_Row_Up: "Up", // 2410
        Pad_Mapping_Up_IconTooltip: "Button that ramps the accumulator upward while held", // 2430
        ResetLabel_UpInput: "Up Input", // 5800
        Pad_Mapping_Up_PickerTooltip: "Up: button that ramps the accumulator upward while held.", // 2431
        Pad_Row_Down: "Down", // 2411
        Pad_Mapping_Down_IconTooltip: "Button that ramps the accumulator downward while held", // 2432
        ResetLabel_DownInput: "Down Input", // 5801
        Pad_Mapping_Down_PickerTooltip: "Down: button that ramps the accumulator downward while held.", // 2433
        Pad_Row_Modifier: "Modifier", // 2412
        Pad_Mapping_Modifier_IconTooltip: "Button that inverts the row’s output while held", // 2451
        ResetLabel_ModifierInput: "Modifier Input", // 5802
        Pad_Mapping_Modifier_PickerTooltip: "Modifier: while held, the row’s output flips sign.", // 2452
        Pad_Half: "Half", // 2420
        Pad_Either_Tooltip: "When Half is on, fire on deflection past the deadzone in either direction from center (Invert has no effect).", // 3787
        Pad_Either: "Bidirectional", // 3782
        Common_Remove: "Remove", // 66
        Pad_Mapping_RemoveSource_Tooltip: "Remove this source", // 2455
        Pad_HeaderDeadZone: "Axis-to-Button Deadzone", // 2418
        Common_Unassigned: "Unassigned", // 126
        Pad_Row_Device: "Device", // 2408
        Pad_Mapping_AddSource: "Add Source", // 2453
        Pad_Mapping_AddSource_Tooltip: "Add another physical input to this row", // 2454
        Pad_Mapping_AddOppositeDir: "+ Opposite Direction", // 2550
        Pad_Mapping_AddOppositeDir_Tooltip: "Only one direction of this row is mapped. Click to add the same input again for the opposite direction.", // 2551
        Pad_Combine_Label: "Combine", // 2457
        Pad_Combine_Tooltip: "How to merge sources on this row.", // 2458
        Pad_Shift_NoInherit_Tooltip: "When checked, this layer’s target stays off instead of falling through to the Base row.", // 4081
        Pad_Shift_NoInherit: "Do Not Inherit", // 4080
        Pad_HeaderValue: "Value", // 2415
        Pad_Mapping_TrimDeadzone: "Trim Deadzone", // 4889
        Pad_Mapping_TrimDeadzone_Tooltip: "Stick deflection below this percentage is ignored, so steering with the same stick never nudges the held trigger level. Only the stick’s stronger vertical pushes adjust it.", // 4892
        Pad_Mapping_TrimRate: "Trim Speed", // 4895
        Pad_Mapping_TrimRate_Tooltip: "How fast a fully deflected stick slides the held level, in percent of the trigger range per second. 100 sweeps from empty to full in one second.", // 4898
        Pad_Mapping_TrimReset: "Reset on Release", // 4919
        Pad_Mapping_TrimReset_Tooltip: "When checked, releasing the trigger snaps the held level back to 100% so the next press starts full. Unchecked keeps the trimmed level across releases until you adjust it again.", // 4922
        Pad_Mapping_MotionMode: "Motion Mode", // 4901
        Pad_Mapping_MotionMode_Tooltip: "How deflection moves the virtual controller. Speed turns it, Angle leans it.", // 4902
        Pad_Mapping_MotionTopSpeed: "Top Speed", // 4907
        Pad_Mapping_MotionTopSpeed_Tooltip: "Turn speed at full deflection, in degrees per second.", // 4908
        Pad_Mapping_MotionStartSpeed: "Start Speed", // 4909
        Pad_Mapping_MotionStartSpeed_Tooltip: "Turn speed just past the deadzone, in degrees per second. Cemu and eden slowly subtract a held turn slower than about 20 degrees per second as drift, so keep held turns above that there.", // 4910
        Pad_Mapping_MotionLeanAngle: "Lean Angle", // 4911
        Pad_Mapping_MotionLeanAngle_Tooltip: "Lean at full deflection, in degrees.", // 4912
        Pad_Mapping_MotionDeadzone: "Motion Deadzone", // 4913
        Pad_Mapping_MotionDeadzone_Tooltip: "Deflection below this percentage reads as rest, so stick drift does not turn the controller.", // 4914
        Common_Record: "Record", // 107
        Common_Stop: "Stop", // 105
        Pad_ResetSection_Format: "Reset {0}", // 2087
        Pad_PictureHint: "Click a control, then press the input that should drive it.", // 400
        Pad_PictureHint_Kbm: "Click a key or a mouse button, then press the input that should drive it.", // 401
        Pad_PictureHint_Midi: "Click a note or a slider, then press the input that should drive it.", // 402
        Pad_Listening_Format: "Listening for {0}. Press the input on your device.", // 404
        Common_Close: "Close", // 4674
        Pad_Picked_Row: "Output", // 2414
        Pad_Kind_FaceButton: "Face button", // 405
        Pad_Kind_ShoulderButton: "Shoulder button", // 406
        Pad_Kind_SystemButton: "System button", // 407
        Pad_Kind_Button: "Button", // 408
        Pad_Kind_DPad: "Directional pad", // 409
        Pad_Kind_Stick: "Stick", // 410
        Pad_Kind_Trigger: "Trigger", // 411
        Pad_Kind_Touchpad: "Touchpad", // 412
        Pad_Kind_Motion: "Motion sensor", // 413
        Pad_Kind_Key: "Keyboard key", // 414
        Pad_Kind_MouseButton: "Mouse button", // 415
        Pad_Kind_MouseMovement: "Mouse movement", // 416
        Pad_Kind_ScrollWheel: "Scroll wheel", // 417
        Pad_Kind_ControlChange: "Control change", // 418
        Pad_Kind_TouchSensor: "Touch sensor", // 419
        Pad_Kind_AnalogPull: "Analog pull", // 420
        Pad_Kind_LeftHand_Format: "{0}, left hand", // 421
        Pad_Kind_RightHand_Format: "{0}, right hand", // 422
        // The output cards (PadPage.xaml 4630-4977).
        Pad_Tab_Output: "Output", // 5287
        Pad_Socd_FoldTitle: "SOCD", // 424
        Pad_Socd_FoldHint: "Which press games see when both buttons of a pair are held", // 423
        Pad_Socd_Card_Desc: "Resolves paired buttons held at the same time on this slot’s virtual controller output. When both buttons of a pair are down, the chosen rule decides which press the game sees.", // 2371
        Pad_Socd_ResetCard_Tooltip: "Reset Simultaneous Opposite Cardinal Directions", // 2372
        Pad_Socd_Mode_Label: "Mode", // 2373
        Pad_Socd_Mode_Tooltip: "How a held pair resolves. Applies to the slot’s final combined output, so physical, mapped, and macro presses are all cleaned.", // 2374
        Pad_Socd_ResetMode_Tooltip: "Reset Mode", // 2375
        Pad_Socd_Pairs_Label: "Button Pairs", // 2380
        Pad_Socd_Pairs_Tooltip: "The button pairs the rule cleans. Each pair is tracked on its own.", // 2381
        Pad_Socd_ButtonA_Tooltip: "First button of the pair.", // 2382
        Pad_Socd_ButtonB_Tooltip: "Second button of the pair.", // 2383
        Pad_Socd_IndexA_Tooltip: "First raw button index of the pair, 0 to 127. Index 0 is Button 1 in the mapping grid.", // 2384
        Pad_Socd_IndexB_Tooltip: "Second raw button index of the pair, 0 to 127. Index 0 is Button 1 in the mapping grid.", // 2385
        Pad_Socd_RemovePair_Tooltip: "Removes this button pair.", // 2388
        Pad_Socd_AddPair_Tooltip: "Adds another button pair.", // 2387
        Pad_Socd_AddPair: "Add Pair", // 2386
        Pad_Kbm_Socd_FoldHint: "Which press games see when both keys of a pair are held", // 425
        Pad_Kbm_Socd_Card_Desc: "Resolves paired keys held at the same time on this slot’s virtual keyboard output, like Snap Tap. When both keys of a pair are down, the chosen rule decides which press the game sees.", // 2316
        Pad_Kbm_Socd_Tooltip: "Resolves both keys of an opposing pair being held at once, like Snap Tap. Applies to this slot’s virtual keyboard output.", // 2315
        Pad_Kbm_Socd_Pairs_Label: "Key Pairs", // 2317
        Pad_Kbm_Socd_Pairs_Tooltip: "The key pairs the rule cleans. Each pair is tracked on its own.", // 2318
        Pad_Kbm_Socd_KeyA_Tooltip: "First key of the opposing pair.", // 2330
        Pad_Kbm_Socd_KeyB_Tooltip: "Second key of the opposing pair.", // 2331
        Pad_Kbm_Socd_RemovePair_Tooltip: "Removes this key pair.", // 2329
        Pad_Kbm_Socd_AddPair_Tooltip: "Adds another opposing key pair.", // 2328
        Pad_Kbm_Socd_AddPair: "Add Pair", // 2327
        Pad_KeepAwake_Card_Header: "Keep Controller Awake", // 2332
        Pad_KeepAwake_FoldHint: "Holds a small stick deflection so games keep showing controller prompts", // 426
        Pad_KeepAwake_Card_Desc: "Some games stop vibration and switch their button prompts the moment they see mouse or keyboard input. Holding a small stick deflection keeps the game treating this controller as the active device. The hold engages only while both axes of that stick sit below the held level, so a drifting stick still counts as resting. Input past the level on either axis releases it and passes through unchanged. Keep the deflection below the game’s own dead zone so nothing moves in-game.", // 2333
        Pad_KeepAwake_Enable: "Keep Awake", // 2334
        Pad_KeepAwake_Reset_Enable: "Reset Keep Awake", // 2366
        Pad_KeepAwake_ResetCard_Tooltip: "Reset Keep Controller Awake", // 2370
        Pad_KeepAwake_Motion: "Add Motion", // 2339
        Pad_KeepAwake_Motion_Tooltip: "Some games send vibration only while the stick is moving, not while it is held over. This sweeps the held level gently instead of parking it, so those games keep vibrating. Leave it off otherwise. A steady hold is quieter.", // 2340
        Pad_KeepAwake_Reset_Motion: "Reset Add Motion", // 2343
        Pad_KeepAwake_Axis_Label: "Held Axis", // 2335
        Pad_KeepAwake_Axis_Tooltip: "Which output axis holds the deflection. Pick one the game reads as movement rather than camera, so a value under the game’s dead zone stays invisible.", // 2336
        Pad_KeepAwake_Reset_Axis: "Reset Held Axis", // 2341
        Pad_KeepAwake_Deflection_Label: "Deflection", // 2337
        Pad_KeepAwake_Deflection_Tooltip: "Held level as a percent of full stick travel. 25% keeps most games engaged while sitting under their movement dead zone. Raise it if the game still switches away. Lower it if the character drifts.", // 2338
        Pad_KeepAwake_Reset_Deflection: "Reset Deflection", // 2342
        Pad_ExtendedCard_Title: "Extended Controller", // 2244
        Pad_MidiChannel: "Channel", // 2299
        Pad_MidiOutput_Title: "MIDI Output", // 2300
        Pad_MidiChannelTooltip: "MIDI channel (1-16)", // 2301
        Pad_MidiCCCount: "CC Count", // 2302
        Pad_MidiCCCountTooltip: "Number of CC outputs (max depends on Start CC)", // 2303
        Pad_MidiStartCC: "Start CC", // 2304
        Pad_MidiStartCCTooltip: "First CC number (0-127). Higher values reduce max CC Count.", // 2305
        Pad_MidiNoteCount: "Note Count", // 2306
        Pad_MidiNoteCountTooltip: "Number of note outputs (max depends on Start Note)", // 2307
        Pad_MidiStartNote: "Start Note", // 2308
        Pad_MidiStartNoteTooltip: "First MIDI note number (0-127, 60 = Middle C). Higher values reduce max Note Count.", // 2309
        Pad_MidiVelocity: "Velocity", // 2310
        Pad_MidiVelocityTooltip: "Note-on velocity (1-127). How hard virtual keys are pressed.", // 2311
        Pad_ExtendedResetDefaultsTooltip: "Snap every override field back to the current profile\u2019s catalog values (Product String, VID, PID, stick/trigger/POV/button counts, Force Feedback) and clear the OEM override flag.", // 2291
        Pad_ExtendedImportFromDevice: "Controller Presets\u2026", // 2243
        Pad_ExtendedImportFromDeviceTooltip: "Manage the controller presets you added: import one from a file or a connected device, export one to JSON, or delete one you no longer need.", // 2245
        Pad_ExtendedCloneDevice: "Clone Device 1:1", // 2246
        Pad_ExtendedCloneDeviceTooltip: "Map every axis, button, and hat on the selected device straight through to the same-numbered virtual output. Sizes the layout to the device and replaces this device’s rows on the slot with a 1:1 passthrough.", // 2247
        Pad_ExtendedCustomize: "Customize",          // 2289
        Pad_ExtendedCustomizeTooltip: "Enable the identity and layout override fields below. When off, the virtual controller uses the selected profile’s built-in identity and HID descriptor exactly as shipped by HIDMaestro.", // 2290
        Pad_ExtendedProductString: "Product String", // 2292
        Pad_ExtendedProductStringTooltip: "Overrides the iProduct string the OS reports to games and joy.cpl. Drives the Device Manager FriendlyName when no separate description is set.", // 2293
        Pad_ExtendedVid: "VID",                      // 2296
        Pad_ExtendedPid: "PID",                      // 2297
        Pad_ExtendedSticks: "Sticks",                // 2239
        Pad_ExtendedTriggers: "Triggers",            // 2240
        Pad_ExtendedPOVs: "POVs",                    // 2241
        Pad_ExtendedButtons: "Buttons",              // 2242
        Pad_ExtendedForceFeedback: "Force Feedback", // 2298
        Pad_ExtendedForceFeedbackTooltip: "Adds DirectInput force feedback. Changing this or one of the counts replaces the preset\u2019s own HID report with a plain one."
    });

    function clamp01(v) { return Math.max(0, Math.min(1, v || 0)); }

    // 2D or 3D for a controller's model: PadForge's one Use2DControllerView
    // setting (SettingsViewModel.cs 2373-2380), Main.Settings in the box's
    // graph, which ViewModeToggle flips (PadPage.xaml.cs 824-830) and the
    // box saves with the other settings (SettingsService.cs 2985 and 5619).
    // PadForge starts in 3D (2373).
    function settingsVm() {
        var m = bm(), root = m && m.root ? m.root() : null;
        var s = root && root.Main && root.Main.Settings;
        return s && typeof s === "object" && s.$id !== undefined ? s : null;
    }
    function mode() {
        var s = settingsVm();
        return s && s.Use2DControllerView === true ? "2d" : "3d";
    }

    function can3D() { return !!(global.BoxModel3D && global.BoxModel3D.supported()); }

    // The pad's members that bring the picture round (onPadChange): what
    // picks the controller's view, and the sticks and triggers it is posed
    // by.
    var VIEW_MEMBERS = ["OutputType", "ProfileId", "RawThumbLX", "RawThumbLY", "RawThumbRX", "RawThumbRY",
        "LeftTrigger", "RightTrigger"];

    // How long a picture that did not load waits for its second try.
    var PICTURE_AGAIN_MS = 2000;

    // How far the pointer may move during a press that is still a click
    // (DragThreshold, ControllerModelView.xaml.cs 100).
    var CLICK_REACH = 5;

    // The slot's own controller in PictureHost (3590-3605): stage is the
    // host, and the view in it is the one show picks. The page sets
    // onRecord(target), called when a click on a control of the picture
    // asks to record for it, onBare(), called for a click on the picture
    // that lands on no control, and onChange(), called when the view or
    // where it draws its controls changes.
    function View(stage, onToggle) {
        var self = this;
        this.stage = stage;
        // The 2D/3D button of a model's picture: PadForge's ViewModeToggle
        // (PadPage.xaml 3634-3642), at the picture's top left. It shows the
        // picture it switches to, a flat picture in 3D and a cube in 2D
        // (PadPage.xaml.cs 935-938). Those are Segoe MDL2 Assets' E8B9 and
        // F158 at 16, which cannot ship, and WPF-UI's Image24 and Cube24
        // stand in for them (controls/symbols.js), each at the size where
        // its ink fits the glyph's by the lesser ratio, measured on pixels
        // drawn at 400: E8B9 inks 1.0 by 0.75 of its em and Image24 0.75 by
        // 0.752 of its box, so 15.96, and F158 inks 0.812 by 0.913 and
        // Cube24 0.832 by 0.815, so 15.62.
        this.toggle = h("button", "pv-toggle");
        this.toggle.type = "button";
        // On the flat picture that stands in for a model that did not load,
        // the button tries the model again.
        this.toggle.addEventListener("click", function () {
            if (self.info && self.failed3D === self.info.key && mode() === "3d") {
                self.failed3D = null;
                self.showAgain();
            } else onToggle();
        });
        this.failed3D = null; // the key of the info whose model did not load, twice
        this.retried = null;  // the key of the info that had its second try
        this.later = 0;       // the timer of that try
        // Whether a click on a control of this picture reaches the page to
        // record for its row (OnModelRecordRequested, PadPage.xaml.cs
        // 1680-1697): the page's 3D view's does (model), and that of every
        // picture taken (live).
        this.records = false;
        this.info = null;
        this.key = "";
        this.pad = null;      // the 2D drawing's box
        this.drawing = null;  // PadForgeLayoutView.draw's result, whose controls are live's
        this.scale = 1;
        this.model = null;    // a BoxModel3D view
        this.rig = null;      // a BoxSchematic rig
        this.midi = null;     // a MIDI slot's picture
        this.kbm = null;      // a Keyboard + Mouse slot's
        this.live = null;     // the picture that takes clicks, but the 3D view
        this.legend = null;   // the 2D view's legend layer and chips
        this.legendOn = true; // AnnotationsEnabled
        this.legendButton = null;
        this.corner = null;   // the 2D view's corner tools, and what watches their size
        this.pose = null;
        this.onRecord = null;
        this.onBare = null;
        this.onChange = null;
        // The ring on the picked control (PickRingLayer, PadPage.xaml
        // 3617-3632): a line around the control with a soft band outside
        // it, over the picture and under the 2D/3D button. It takes no
        // clicks and draws nothing past the picture.
        this.ring = h("div", "pv-ring-layer");
        this.ringBand = this.ring.appendChild(h("div", "pv-ring-band"));
        this.ringLine = this.ring.appendChild(h("div", "pv-ring-line"));
        this.ringBand.hidden = this.ringLine.hidden = true;
        // The touch sensors' capsules (TouchSensors, PadPage.xaml
        // 3607-3613), over the picture and under the ring, which the page
        // fills (drawTouch).
        this.strip = h("div", "pv-touch-strip");
        this.strip.hidden = true;
        this.touch = { key: null, caps: {}, hovered: {}, flash: null, on: false, timer: 0 };
        this.row = null;
        this.observer = new ResizeObserver(function () { self.refit(); });
        this.observer.observe(this.stage);
        // A click on the picture that lands on no control lets go of the
        // picked one (PictureHost_MouseLeftButtonUp, PadPage.xaml.cs
        // 355-369). The 3D view keeps the click on a control, and the one
        // that ends a turn, to itself (viewer3d.js, the click's hit test).
        // A button, a list or a box over the picture keeps its own click
        // (IsBarePicture and IsAControlOverThePicture, 371-390). Only a
        // picture whose controls take clicks lets go this way.
        // A press that acted on a control, or that left a click's reach
        // while it was held, is no such click (_pictureClickActed and
        // _pictureDragged, 318-356). A capsule picks its control at the
        // press, the bar of the pick then moves the picture, and the button
        // comes up beside the capsule.
        this.press = null;
        stage.addEventListener("pointerdown", function (e) { self.press = { x: e.clientX, y: e.clientY, spent: false }; }, true);
        stage.addEventListener("pointermove", function (e) {
            var p = self.press;
            if (p && e.buttons && Math.hypot(e.clientX - p.x, e.clientY - p.y) > CLICK_REACH) p.spent = true;
        }, true);
        stage.addEventListener("click", function (e) {
            if (!self.records || e.button !== 0 || !self.onBare || !self.press || self.press.spent) return;
            var t = e.target;
            if (t && t.closest && t.closest("button, select, input, textarea, [role=slider], [role=listbox], [data-ui=ComboBox]")) return;
            self.onBare();
        });
    }

    // A picture that did not load is asked for once more, after a moment, and
    // a request lost on the way comes through then. True when this info had
    // its second try already.
    View.prototype.tryAgain = function (info) {
        if (this.retried === info.key) return true;
        var self = this;
        this.retried = info.key;
        clearTimeout(this.later);
        this.later = setTimeout(function () { if (self.info === info) self.showAgain(); }, PICTURE_AGAIN_MS);
        return false;
    };

    // The picture made anew, in the colorway the pad has by now, which a 3D
    // view follows without a new info.
    View.prototype.showAgain = function () { this.show(sec && sec.pad ? infoOf(sec.pad) : this.info, true); };

    View.prototype.clear = function () {
        clearTimeout(this.later);
        this.clearLegend();
        this.legend = null;
        this.legendButton = null;
        if (this.corner) { this.corner.watch.disconnect(); this.corner = null; }
        if (this.model) { this.model.dispose(); this.model = null; }
        if (this.live) { this.live.dispose(); this.live = null; }
        this.drawing = this.rig = this.midi = this.kbm = null;
        this.pad = this.colorways = null;
        this.records = false;
        this.ringBand.hidden = this.ringLine.hidden = true;
        this.stage.textContent = "";
    };

    // TryGetPickBounds on the view that shows: where it draws the control
    // a mapping target names, in the stage's own pixels, or null.
    View.prototype.pickBounds = function (target) {
        var capsule = touchBounds(this, target);
        if (capsule) return capsule;
        if (this.live) return this.live.pickBounds(target);
        return this.model ? this.model.pickBounds(target) : null;
    };

    // Takes the clicks of a picture the page draws: a click on a control
    // asks to record for its row, and the one that records flashes
    // (PadPage.xaml.cs 1640-1642). The 2D view's come once the box has said
    // where its controls are.
    View.prototype.take = function (live) {
        var self = this, key = this.key, pad = sec && sec.pad;
        this.live = live;
        live.onRecordRequested = function (target) { if (self.key === key && self.onRecord) self.onRecord(target); };
        live.flash(pad ? pad.CurrentRecordingTarget : null);
        this.records = true;
    };

    // The ring layer's size: the picture's.
    View.prototype.ringSize = function () { return { w: this.stage.clientWidth, h: this.stage.clientHeight }; };

    // PutPickRing (PadPage.xaml.cs 532-540), or both parts hidden with no
    // place.
    View.prototype.putRing = function (place) {
        var parts = [[this.ringLine, place && place.line, place && place.lineRadius],
            [this.ringBand, place && place.band, place && place.bandRadius]];
        parts.forEach(function (p) {
            var el = p[0], at = p[1];
            el.hidden = !at;
            if (!at) return;
            el.style.left = at.x + "px";
            el.style.top = at.y + "px";
            el.style.width = at.w + "px";
            el.style.height = at.h + "px";
            el.style.borderRadius = p[2] + "px";
        });
    };

    View.prototype.dispose = function () {
        stopTouchFlash(this.touch);
        this.observer.disconnect();
        this.key = "";
        this.clear();
    };

    // The view for info, the one ApplyViewMode picks for the pad
    // (PadPage.xaml.cs 869-939, infoOf). A view this page does not draw, or
    // a model with no art, leaves the host empty.
    View.prototype.show = function (info, force) {
        var want = "none", has2D = false, has3D = false;
        if (info) {
            var view = info.view || "model";
            if (view === "schematic") want = info.schematic ? "schematic" : "none";
            else if (view === "midi") want = info.midi ? "midi" : "none";
            else if (view === "kbm") want = info.kbm ? "kbm" : "none";
            else if (view === "model") {
                // Never ask for a drawing without a layout key: the layout
                // API answers an unknown or missing key with the Xbox 360
                // pad's.
                has2D = !!info.layout;
                has3D = !!info.model && can3D();
                if (mode() === "2d") this.failed3D = null;
                // The flat picture stands in for a model that did not load.
                var in3D = mode() === "3d" && this.failed3D !== info.key;
                want = has3D && (in3D || !has2D) ? "3d" : has2D ? "2d" : "none";
            }
        }
        var pad = sec && sec.pad;
        var key = want + "|" + (info ? info.key : "");
        // The drawing is made again when the colorway it shows changes, as
        // EnsureModel's guard holds the colorway beside the folder
        // (ControllerModel2DView.xaml.cs 220). The 3D view follows the
        // pad's colorway itself.
        if (want === "2d") key += "|" + (info.colorway ? info.colorway.Id : "");
        if (key === this.key && !force) {
            // A pick of a colorway this view has no art for changes the
            // picker alone.
            if (want === "2d") this.showColorways(info);
            return;
        }
        this.key = key;
        this.info = info;
        this.clear();
        var self = this;
        // With no controller the last pose must not come back with the
        // next one.
        if (!info) this.pose = null;
        if (want === "2d") {
            this.draw2D(info);
        } else if (want === "3d") {
            // The view picks the pad's model itself and follows the pad,
            // its pose included. A click on a control asks to record for
            // it, and the view says when it draws its controls elsewhere,
            // which moves the ring (PadPage.xaml.cs 147-148 and 1669-1670).
            var v = this.model = global.BoxModel3D.view(this.stage);
            v.onRecordRequested = function (target) { if (self.key === key && self.onRecord) self.onRecord(target); };
            // The view's first word of where its controls are drawn says that
            // the model is there.
            v.onPickBoundsChanged = function () {
                if (self.key !== key) return;
                self.retried = null;
                if (self.onChange) self.onChange();
            };
            v.onFailed = function () {
                if (self.key !== key || !self.tryAgain(self.info) || !has2D) return;
                self.failed3D = self.info.key;
                self.retried = null;
                self.showAgain();
            };
            v.onRestored = function () { if (self.key === key) self.showAgain(); };
            // The legend's chip picks its control, and its toggle writes the
            // pad's state back. The view takes that state when it binds
            // (PadPage.xaml.cs 1672-1676, OnAnnotationChipNavigate and
            // OnAnnotationsToggled, 1718-1737).
            v.onAnnotationChipNavigate = function (target) {
                var p = sec && sec.pad;
                if (self.key === key && p && rowOfTarget(p, target)) pick(target);
            };
            v.pickedTargets = function () { return self.key === key && sec && sec.pad && !isList() ? pickedTargets() : []; };
            v.onAnnotationsToggled = function (on) {
                var p = sec && sec.pad;
                if (p) write(p, "AnnotationOverlayEnabled", on);
            };
            v.bind(pad);
            if (v.setAnnotationsEnabled) v.setAnnotationsEnabled(pad.AnnotationOverlayEnabled !== false);
            this.records = true;
        } else if (want === "schematic") {
            this.take(this.rig = global.BoxSchematic.create(this.stage, info.schematic));
        } else if (want === "midi") {
            this.take(this.midi = global.BoxMidiPreview.output(this.stage, info.midi,
                { cc: MW.Preview_CCOutputs, notes: MW.Preview_NoteOutputs, name: MW.Pad_View_Picture }));
        } else if (want === "kbm") {
            this.take(this.kbm = global.BoxKbmPreview.create(this.stage, info.kbm, {
                name: MW.Pad_View_Picture,
                labelOf: function (target) {
                    var row = rowOfTarget(sec && sec.pad, target);
                    return row && isText(row.TargetLabel) ? row.TargetLabel : null;
                },
                words: { movement: MW.Pad_MouseMovement, up: MW.Pad_ScrollUp, down: MW.Pad_ScrollDown,
                    left: MW.Pad_ScrollLeft, right: MW.Pad_ScrollRight }
            }));
        }
        // The 2D/3D button shows on a model's picture only (PadPage.xaml.cs
        // 887-933), and here only where the controller has both.
        if ((want === "2d" || want === "3d") && has2D && has3D) {
            this.toggle.textContent = "";
            var glyph = this.toggle.appendChild(h("span", "pv-toggle-glyph"));
            var is3D = want === "3d";
            glyph.appendChild(is3D ? UI.symbol("Image24", 15.96) : UI.symbol("Cube24", 15.62));
            this.toggle.title = is3D ? MW.Pad_SwitchTo2D : MW.Pad_SwitchTo3D;
            this.toggle.setAttribute("aria-label", this.toggle.title);
            this.stage.appendChild(this.toggle);
        }
        var over = this.toggle.parentNode === this.stage ? this.toggle : null;
        this.stage.insertBefore(this.strip, over);
        this.stage.insertBefore(this.ring, over);
        this.refit();
        if (this.pose) this.apply(this.pose);
        if (this.onChange) this.onChange();
    };

    View.prototype.draw2D = function (info) {
        var self = this, key = this.key, pad = sec && sec.pad;
        this.pad = h("div");
        this.stage.appendChild(this.pad);
        // The legend takes the pad's state when the view binds.
        this.legendOn = !pad || pad.AnnotationOverlayEnabled !== false;
        var lg = this.legendLayer();
        lg.layer.hidden = !this.legendOn;
        this.stage.appendChild(lg.layer);
        this.stage.appendChild(cornerTools2D(this, info, this.legendToggle()));
        this.legendButton.classList.toggle("on", this.legendOn);
        global.PadForgeLayoutView.fetchLayout(info.layout, "", function (layout) {
            if (self.key !== key) return;
            self.retried = null;
            if (info.colorway) layout = withColorway(layout, info.layout, info.colorway);
            var drawing = self.drawing = global.PadForgeLayoutView.draw(self.pad, layout);
            self.refit();
            global.BoxFlatPreview.fetchHits(info.layout, function (hits) {
                if (self.key !== key || self.drawing !== drawing) return;
                self.take(global.BoxFlatPreview.create(self.stage, self.pad, drawing, hits, {
                    profileId: function () { return sec && sec.pad ? sec.pad.ProfileId : null; },
                    repaint: function () { if (self.drawing === drawing && self.pose) self.apply(self.pose); }
                }));
                if (self.pose) self.apply(self.pose);
                if (self.onChange) self.onChange();
            });
            if (self.legend !== lg) return;
            lg.anchors = legendAnchors(layout);
            self.rebuildLegend();
        }, function () { if (self.key === key) self.tryAgain(info); });
    };

    // The 2D view's colorway and its art: the shell's colorwayOf and
    // withColorway (shell/shell.js), which Home's cards share.
    var colorwayOf = S.colorwayOf, withColorway = S.withColorway;

    // The 2D view's corner tools (ControllerModel2DView.xaml 30-59): a row of
    // buttons at the view's top right, and a line of text under it. The
    // colorway picker comes first, with its reset and the menu beside it, as
    // in the 3D view (shell-picker.js). It lists the colorways this view has
    // art for, and the pad's own when only the 3D view can show it, which the
    // line then says (UpdateAppearancePicker, ControllerModel2DView.xaml.cs
    // 271-276). A pick writes the pad's store through the box, whose change
    // draws the view again. The legend's toggle ends the row (46-53). The
    // labels make room for the corner as it grows
    // (ControllerModel2DView.xaml.cs 141).
    function cornerTools2D(view, info, toggle) {
        var tools = h("div", "pv-corner-tools"), buttons = tools.appendChild(h("div", "pv-corner-buttons"));
        view.colorways = global.BoxShellPicker ? global.BoxShellPicker.create({ pad: function () { return sec && sec.pad; } }) : null;
        if (view.colorways) {
            buttons.appendChild(view.colorways.el);
            tools.appendChild(view.colorways.note);
            view.colorways.takeDrops(view.stage);
        }
        buttons.appendChild(toggle);
        UI.upgrade(tools);
        view.showColorways(info);
        view.corner = { tools: tools, buttons: buttons, watch: new ResizeObserver(function () { view.layoutLegend(); }) };
        view.corner.watch.observe(tools);
        return tools;
    }

    // The 2D view's picker, on the family the 3D view would show, whose
    // colorways the two views share. The models' own list has to be there
    // first.
    View.prototype.showColorways = function (info) {
        var picker = this.colorways, self = this, M3 = global.BoxModel3D;
        if (!picker || !info || !M3) return;
        M3.colorways().then(function () {
            var pad = sec && sec.pad;
            if (self.colorways !== picker || !pad) return;
            var family = M3.assetFolders(pad.ProfileId, typeOf(pad)).name3D;
            picker.show(global.BoxShellPicker.for2D(family, info.layout, pad.Model3DAppearances));
        });
    };

    // The 2D view's legend (ControllerModel2DView.Annotations.cs): a steel
    // chip for each row with a source whose control the drawing places, at
    // the picture's edge, with a cold leader to the control, lit by the
    // control's output. The chip picks its row. Hovered, it shows the row's
    // wiring in a strip at the picture's foot. On while the pad's
    // AnnotationOverlayEnabled is, which PadForge gives the view when it
    // binds (PadPage.xaml.cs 1665) and the toggle writes back
    // (OnAnnotationsToggled, 1718-1722), on at first (PadViewModel.cs
    // 8665-8675). The chip's tooltip holds the same readout, shown as the
    // pipeline's chips show theirs.
    var LEGEND_GLYPH = String.fromCharCode(0xE8EC); // Tag (ControllerModel2DView.xaml 48-49)

    function legendKit() { return global.BoxModel3D || null; }

    // SetAnnotationAnchors (143-156): each control's middle in the
    // drawing's own units, but a trigger's rest art's.
    function legendAnchors(layout) {
        var out = {};
        arr(layout && layout.overlays).forEach(function (ov) {
            if (!ov || ov.type === "triggerBase" || typeof ov.target !== "string") return;
            out[ov.target] = { x: (+ov.x || 0) + (+ov.w || 0) / 2, y: (+ov.y || 0) + (+ov.h || 0) / 2 };
        });
        return out;
    }

    // ResolveAnnotationAnchor (158-181): a raw row's name read as the
    // control the art draws, then the control's own anchor, and for a
    // stick axis its ring's.
    function legendAnchorOf(anchors, pad, target) {
        var t = target;
        if (t.indexOf("Raw") === 0) {
            var map = global.BoxNintendoMap;
            t = map ? map.toPreview(t, pad.ProfileId) : null;
            if (t == null) return null;
        }
        if (anchors[t]) return anchors[t];
        var ring = t === "LeftThumbAxisX" || t === "LeftThumbAxisY" ? "LeftThumbRing"
            : t === "RightThumbAxisX" || t === "RightThumbAxisY" ? "RightThumbRing" : null;
        return ring && anchors[ring] ? anchors[ring] : null;
    }

    // GetAnnotationButtonState (870-911): a button's output.
    var LEGEND_BUTTONS = ["ButtonA", "ButtonB", "ButtonX", "ButtonY", "LeftShoulder", "RightShoulder", "ButtonBack",
        "ButtonStart", "ButtonGuide", "ButtonShare", "ButtonC", "ButtonMute", "LeftPaddle", "RightPaddle", "LeftFunction",
        "RightFunction", "DPadUp", "DPadDown", "DPadLeft", "DPadRight", "LeftThumbButton", "RightThumbButton"];
    function legendButton(pad, control) {
        if (control === "TouchpadClick") return pad.TouchpadClickPressed === true;
        return LEGEND_BUTTONS.indexOf(control) >= 0 && pad[control] === true;
    }

    // ChipStep (853-868): the step a chip is lit at, a raw row's name read
    // as the control it is drawn as.
    function legendStep(pad, target) {
        var kit = legendKit();
        if (!kit || !pad || !target) return 0;
        var control = target;
        if (control.indexOf("Raw") === 0) {
            var map = global.BoxNintendoMap;
            control = map ? map.toPreview(control, pad.ProfileId) : null;
            if (control == null) return 0;
        }
        var level = kit.tag.analogLevel(pad, control);
        return kit.tag.stepOf(level != null ? level : (legendButton(pad, control) ? 1 : 0));
    }

    // The toggle (43-49, AnnotationToggle_Click 90-94 and
    // UpdateAnnotationToggleChrome 99-113): an EmberIconButton with the tag
    // glyph at 14, cold glyph and edge while the legend is on.
    View.prototype.legendToggle = function () {
        var self = this;
        var b = h("button", "ui-button icon pv-legend-toggle");
        b.type = "button";
        b.title = MW.Pad_ToggleAnnotations;
        b.setAttribute("aria-label", MW.Pad_ToggleAnnotations);
        if (UI && UI.kindIcon) b.appendChild(UI.kindIcon(LEGEND_GLYPH, null, 14));
        b.addEventListener("click", function (e) {
            e.stopPropagation();
            self.setLegend(!self.legendOn);
            var pad = sec && sec.pad;
            if (pad) write(pad, "AnnotationOverlayEnabled", self.legendOn);
        });
        this.legendButton = b;
        return b;
    };

    // AnnotationsEnabled (70-88): on, the layer shows and the chips are
    // made again. Off, they go.
    View.prototype.setLegend = function (on) {
        this.legendOn = !!on;
        if (this.legendButton) this.legendButton.classList.toggle("on", this.legendOn);
        if (this.legend) this.legend.layer.hidden = !this.legendOn;
        this.rebuildLegend();
    };

    // The layer (ControllerModel2DView.xaml 20-24): over the drawing and
    // the ring, outside the drawing's scale, so a chip's words stay 12 and
    // a leader 1 at any size, and only the chips take the pointer.
    View.prototype.legendLayer = function () {
        if (this.legend) return this.legend;
        var layer = h("div", "pv-legend");
        var lines = document.createElementNS(NS, "svg");
        lines.setAttribute("class", "pv-legend-lines");
        lines.setAttribute("aria-hidden", "true");
        layer.appendChild(lines);
        var strip = h("div", "pv-legend-strip");
        strip.hidden = true;
        layer.appendChild(strip);
        this.legend = { layer: layer, lines: lines, strip: strip, chips: [], anchors: {}, offs: [], queued: false };
        return this.legend;
    };

    // The control of the chip that has the keyboard, and the keyboard back
    // on that control's chip once the chips are built again.
    function heldChip(lg) {
        var at = lg && lg.chips.filter(function (c) { return c.el === document.activeElement; })[0];
        return at ? at.row.TargetSettingName : null;
    }
    function holdChip(lg, target) {
        if (!target) return;
        lg.chips.forEach(function (c) { if (c.row.TargetSettingName === target) c.el.focus({ preventScroll: true }); });
    }

    // ClearAnnotationVisuals (246-253).
    View.prototype.clearLegend = function () {
        var lg = this.legend;
        if (!lg) return;
        stop(lg.offs);
        lg.offs = [];
        lg.chips.forEach(function (c) {
            if (c.el.parentNode) c.el.parentNode.removeChild(c.el);
            if (c.leader.parentNode) c.leader.parentNode.removeChild(c.leader);
        });
        lg.chips = [];
        lg.strip.hidden = true;
    };

    // RebuildAnnotations (190-233): a chip for each row with a source
    // whose control has an anchor. Every anchored row is heard, with a
    // source or not, and the rows of the pad's Mappings, so a row that
    // takes its first source brings the chips round again
    // (OnAnnotationRowPropertyChanged, 258-286, and QueueAnnotationRebuild,
    // 288-298). A row's wording changes only its readout.
    View.prototype.rebuildLegend = function () {
        var held = heldChip(this.legend);
        this.clearLegend();
        var lg = this.legend, pad = sec && sec.pad, self = this;
        if (!lg || !this.legendOn || !pad || !this.drawing) return;
        var anchors = lg.anchors;
        if (!Object.keys(anchors).length) return;
        function queue() {
            if (lg.queued) return;
            lg.queued = true;
            setTimeout(function () {
                lg.queued = false;
                if (self.legend === lg) self.rebuildLegend();
            }, 0);
        }
        hear(pad, "Mappings", queue, lg.offs);
        arr(pad.Mappings).forEach(function (row) {
            if (!row || !row.TargetSettingName) return;
            var anchor = legendAnchorOf(anchors, pad, row.TargetSettingName);
            if (!anchor) return;
            ["SourceDescriptor", "IsMapped", "HasAnySource"].forEach(function (m) { hear(row, m, queue, lg.offs); });
            hear(row, "SourceDisplayText", function () { if (lg.shown === row) self.showLegendDetail(row); }, lg.offs);
            if (row.HasAnySource !== true) return;
            lg.chips.push(self.legendChip(row, anchor));
        });
        this.layoutLegend();
        holdChip(lg, held);
    };

    // CreateAnnotationChip (659-710) and AnnotationChip_MouseLeftButtonUp
    // (712-719): the chip's words are its output's name (CompactChipLabel,
    // 588-591). A click picks the chip's control, which lets go of nothing
    // (OnAnnotationChipNavigate, PadPage.xaml.cs 1727-1737). The keyboard
    // reaches a chip too, and shows its readout as the pointer does.
    View.prototype.legendChip = function (row, anchor) {
        var lg = this.legend, self = this;
        var el = h("div", "pv-legend-chip");
        el.wiringOf = row; // for its tooltip (tipOwnerAt)
        var words = el.appendChild(h("span", "pv-legend-words", String(row.TargetLabel || "").trim()));
        var leader = document.createElementNS(NS, "line");
        leader.setAttribute("class", "pv-legend-leader");
        lg.lines.appendChild(leader);
        lg.layer.appendChild(el);
        el.addEventListener("click", function (e) {
            e.stopPropagation();
            var pad = sec && sec.pad, target = row.TargetSettingName;
            if (!pad || !rowOfTarget(pad, target)) return;
            pick(target);
        });
        el.addEventListener("mouseenter", function () { self.showLegendDetail(row); });
        el.addEventListener("mouseleave", function () { self.hideLegendDetail(); });
        el.tabIndex = 0;
        el.setAttribute("role", "button");
        el.addEventListener("keydown", pressOnKey);
        el.addEventListener("focus", function () { self.showLegendDetail(row); });
        el.addEventListener("blur", function () { self.hideLegendDetail(); });
        var chip = { row: row, anchor: anchor, el: el, words: words, leader: leader, step: -1, at: null };
        this.lightChip(chip, legendStep(sec && sec.pad, row.TargetSettingName));
        return chip;
    };

    // ShowAnnotationDetail and PositionAnnotationDetailStrip (621-657): the
    // readout in the steel strip at the picture's foot, centered, as wide
    // as it needs up to the picture less its margins, its words wrapping
    // inside.
    View.prototype.showLegendDetail = function (row) {
        var lg = this.legend, kit = legendKit();
        if (!lg || !kit) return;
        var w = lg.layer.clientWidth, edge = kit.legend.edgeMargin;
        var budget = Math.max(104, Math.max(120, w - 2 * edge) - 16);
        lg.strip.textContent = "";
        lg.strip.appendChild(kit.annotationDetail(row, sec && sec.pad, budget));
        lg.strip.style.maxWidth = Math.max(120, w - 2 * edge) + "px";
        lg.strip.hidden = false;
        lg.strip.style.left = Math.max(8, (w - lg.strip.offsetWidth) / 2) + "px";
        lg.strip.style.top = kit.legend.detailTop(lg.layer.clientHeight, lg.strip.offsetHeight, this.row) + "px";
        lg.shown = row;
    };

    View.prototype.hideLegendDetail = function () {
        if (!this.legend) return;
        this.legend.strip.hidden = true;
        this.legend.shown = null;
    };

    // LayoutAnnotations (736-778): each anchor taken through the drawing's
    // scale and place, a chip shown only for a control inside the picture, and
    // each in the column of its half of the art. The half does not come from
    // the place it is laid out at, which is rounded to whole pixels.
    View.prototype.layoutLegend = function () {
        var lg = this.legend, kit = legendKit();
        if (!lg || !kit || !this.legendOn || !this.drawing || !this.pad) return;
        var w = lg.layer.clientWidth, hgt = lg.layer.clientHeight;
        if (w < 40 || hgt < 40) return;
        var at = this.pad.getBoundingClientRect(), from = lg.layer.getBoundingClientRect(), scale = this.scale || 1;
        lg.lines.setAttribute("width", w);
        lg.lines.setAttribute("height", hgt);
        var left = [], right = [], middle = (+this.drawing.layout.baseWidth || 0) / 2;
        lg.chips.forEach(function (chip) {
            var x = at.left - from.left + chip.anchor.x * scale, y = at.top - from.top + chip.anchor.y * scale;
            var shown = x >= 0 && x <= w && y >= 0 && y <= hgt;
            chip.el.hidden = !shown;
            chip.leader.style.display = shown ? "" : "none";
            if (!shown) return;
            chip.at = { x: x, y: y };
            (chip.anchor.x < middle ? left : right).push(chip);
        });
        var corner = kit.legend.corner(this.corner && this.corner.tools, this.corner && this.corner.buttons);
        var picked = sec && sec.pad && !isList() ? pickedTargets() : [];
        kit.legend.needs(lg.layer, Math.max(kit.legend.layoutColumn(left, true, w, hgt, corner.left, this.row, picked),
            kit.legend.layoutColumn(right, false, w, hgt, corner.right, this.row, picked)));
    };

    // UpdateAnnotationChipLights and LightChip (833-851): each chip lit by
    // its control's output, its brushes changed only when its step does.
    View.prototype.lightChip = function (chip, step) {
        var kit = legendKit();
        if (!kit || chip.step === step) return;
        chip.step = step;
        kit.tag.paint(chip.el, chip.words, step);
    };

    View.prototype.lightLegend = function () {
        var lg = this.legend, pad = sec && sec.pad, self = this;
        if (!lg || !this.legendOn || !pad) return;
        lg.chips.forEach(function (chip) { self.lightChip(chip, legendStep(pad, chip.row.TargetSettingName)); });
    };

    // The room the 2D view keeps clear around its art, as the 3D view's
    // camera does around the model (PictureRoom, ControllerModelFraming.cs
    // 251-258, and MeasureOverride, ControllerModel2DView.xaml.cs 171-176):
    // 8 percent of the height above and below, at least 46 above, where the
    // row of buttons lies, and 50 below, and 5 percent of the width at each
    // side. A row of touch sensors on two lines takes more below (foot). A
    // view too short for it keeps none.
    function pictureRoom(w, hgt, foot) {
        var top = Math.max(46, 0.08 * hgt), bottom = Math.max(50, 0.08 * hgt, foot);
        return top + bottom >= hgt ? { top: 0, bottom: 0, side: 0 } : { top: top, bottom: bottom, side: 0.05 * w };
    }

    // The touch sensors' capsules stand centered at the picture's foot, 8
    // above it. A row wider than the picture less 8 at each side breaks into
    // two lines, the sticks over the grips, and where those do not fit either
    // the capsules stand one under the other (CapsuleLines,
    // TouchSensorStrip.cs). Returns where it lies, in the stage's pixels: its
    // sides, how far up from the foot it reaches, and the room it takes from
    // the art, which ends 6 above it. Null without a row.
    var ROW_EDGE = 8, ROW_GAP = 6;
    View.prototype.placeTouch = function () {
        var row = this.strip, width = this.stage.clientWidth;
        row.classList.remove("two", "each");
        if (row.hidden || !row.isConnected || !(width > 0)) return null;
        ["two", "each"].forEach(function (lines) { if (row.offsetWidth > width - 2 * ROW_EDGE) row.classList.add(lines); });
        var side = (width - row.offsetWidth) / 2, height = row.offsetHeight + ROW_EDGE;
        return { left: side, right: width - side, height: height, room: height + ROW_GAP };
    };

    View.prototype.refit = function () {
        this.row = this.placeTouch();
        if (this.model) this.model.keepClear(this.row);
        if (this.drawing) {
            var w = this.stage.clientWidth, hgt = this.stage.clientHeight, room = pictureRoom(w, hgt, this.row ? this.row.room : 0);
            this.scale = global.PadForgeLayoutView.fit(this.pad, this.drawing.layout,
                Math.max(w - 2 * room.side, 10), Math.max(hgt - room.top - room.bottom, 10));
            // The stage centers the art, so this puts it in the room's middle.
            this.pad.style.marginBottom = (room.bottom - room.top) + "px";
            if (this.pose) applyDrawing(this.drawing, this.scale, this.pose, this.live);
            this.layoutLegend();
        }
        // The page's view follows its host's size itself (SizeChanged,
        // ControllerModelView.xaml.cs 202-208). The ring moves with the
        // picture (PictureHost_SizeChanged, PadPage.xaml.cs 452).
        if ((this.model || this.live) && this.onChange) this.onChange();
    };

    // The pose poseOf reads from the pad, for every picture but the 3D
    // view, which reads the pad itself.
    View.prototype.apply = function (p) {
        this.pose = p;
        if (this.drawing) {
            applyDrawing(this.drawing, this.scale, p, this.live);
            if (this.live) {
                this.live.apply(p.touchpad);
                this.live.lean(p);
            }
            this.lightLegend();
        } else if (this.rig) this.rig.apply(p.raw);
        else if (this.midi) this.midi.apply(p.midi);
        else if (this.kbm) this.kbm.apply(p.kbm);
    };

    // PadForge's picture page (display_client.js: applyState, fill, move):
    // the press art lights, a trigger fills from the top with its pull, and
    // a stick cap moves its layout's travel, up positive on the wire. The
    // click art lies on the cap, so it moves with it, as the part of a stick
    // the pointer or the record flash lights does (lean, flat-preview.js). A
    // cap only touched shows its click art at StickTouchOpacity
    // (SetStickCapVisible, ControllerModel2DView.xaml.cs 866-879). Art the
    // pointer or the record flash has is left to it (live, flat-preview.js).
    function applyDrawing(d, scale, s, live) {
        var lit = {}, touched = {};
        (s.lit || []).forEach(function (t) { lit[t] = true; });
        (s.touch || []).forEach(function (t) { touched[t] = true; });
        var overlays = d.overlays;
        Object.keys(overlays).forEach(function (target) {
            var img = overlays[target];
            if (!img.classList.contains("pf-press") || (live && live.holds(target))) return;
            var shown = !!lit[target] || !!touched[target];
            img.classList.toggle("active", shown);
            img.style.opacity = shown && !lit[target] ? String(STICK_TOUCH_OPACITY) : "";
        });
        if (!live || !live.holds("LeftTrigger")) fill(overlays.LeftTrigger, s.lt);
        if (!live || !live.holds("RightTrigger")) fill(overlays.RightTrigger, s.rt);
        var travel = d.layout.stickMaxTravel * scale;
        move(overlays.LeftThumbRing, s.lx, s.ly, travel);
        move(overlays.LeftThumbButton, s.lx, s.ly, travel);
        move(overlays.RightThumbRing, s.rx, s.ry, travel);
        move(overlays.RightThumbButton, s.rx, s.ry, travel);
    }

    function fill(img, fraction) {
        if (!img || !img.classList.contains("pf-trigger")) return;
        img.style.clipPath = "inset(" + ((1 - clamp01(fraction)) * 100) + "% 0 0 0)";
    }

    function move(img, x, y, travel) {
        if (!img) return;
        img.style.transform = "translate(" + ((x || 0) * travel) + "px, " + (-(y || 0) * travel) + "px)";
    }

    // The picture while it shows

    var els = null;        // the picture's elements while it shows
    var picture = null;    // the slot's View

    // ViewModeToggle_Click (PadPage.xaml.cs 824-830): the setting flips,
    // and the picture follows it when the box sends it back (buildPicture).
    // Until then a second click flips the value the page wrote, as two
    // clicks flip the setting twice (828).
    var viewWritten = null;
    function toggleMode() {
        var s = settingsVm();
        if (!s) return;
        viewWritten = !(viewWritten !== null ? viewWritten : s.Use2DControllerView === true);
        write(s, "Use2DControllerView", viewWritten);
    }

    // The number of an object the box sent, a new one for each: a board of
    // a hundred keys is told from the next by it.
    var stamps = new WeakMap(), stamped = 0;
    function stampOf(o) {
        if (!o || typeof o !== "object") return 0;
        if (!stamps.has(o)) stamps.set(o, ++stamped);
        return stamps.get(o);
    }

    // The view ApplyViewMode picks for the pad (PadPage.xaml.cs 869-939):
    // a Keyboard + Mouse slot's, a VR slot's, which this page does not
    // draw, a MIDI slot's, the schematic for an Extended slot whose preset has no art of
    // its own (IsExtended, 832-852, by HasDedicatedArt,
    // HMaestroProfileCatalog.cs 987-992), and the controller's model for
    // every other slot. The model's 2D art and 3D model are the preset's by
    // ResolveAssetFolders (HMaestroProfileCatalog.cs 900-983, ported as
    // BoxModel3D.assetFolders), and a model goes by its bundle's name,
    // the family in lower case (viewer3d.js, bundleKey). Null with no pad,
    // or before the box has sent the pad's type, which PadForge's pad always
    // has.
    function infoOf(pad) {
        var type = typeOf(pad);
        if (!type) return null;
        if (type === "KeyboardMouse") {
            // What the picture lays out (RebuildLayout and
            // ApplySurfaceVisibility, KBMPreviewView.xaml.cs 218-235 and
            // 268-303), which the box works out.
            var kbm = pad.KbmPicture && pad.KbmPicture.Board ? pad.KbmPicture : null;
            return { key: [type].concat(kbm ? [stampOf(kbm.Board), stampOf(kbm.Mouse), kbm.KeyboardShown, kbm.MouseShown] : []).join("|"),
                view: "kbm", kbm: kbm };
        }
        if (type === "Midi") {
            // What the picture lays out (RebuildLayout, MidiPreviewView.xaml.cs
            // 260-300).
            var cfg = pad.MidiConfig, midi = cfg ? { startCc: cfg.StartCc | 0, ccCount: cfg.CcCount | 0,
                startNote: cfg.StartNote | 0, noteCount: cfg.NoteCount | 0 } : null;
            return { key: type + "|" + JSON.stringify(midi), view: "midi", midi: midi };
        }
        var folders = global.BoxModel3D.assetFolders(pad.ProfileId, type);
        if (type === "Extended" && !folders.dedicated) {
            var schematic = schematicOf(pad.ExtendedConfig);
            return { key: type + "|" + JSON.stringify(schematic), view: "schematic", schematic: schematic };
        }
        if (type === "Vr") return { key: type, view: "vr" };
        return { key: type + "|" + folders.name2D + "|" + folders.name3D, view: "model",
            layout: folders.name2D, model: folders.name3D.toLowerCase(), colorway: colorwayOf(pad, folders.name2D) };
    }

    // What the schematic lays out from the slot's ExtendedConfig
    // (RebuildLayout, ControllerSchematicView.xaml.cs 193-263): the stick,
    // trigger, hat and button counts, and the raw axis of each stick's X
    // and Y and of each trigger by ComputeAxisLayout (ExtendedSlotConfig.cs
    // 187-209). Null without a config, for which RebuildLayout draws
    // nothing (203).
    function schematicOf(cfg) {
        if (!cfg) return null;
        var sticks = cfg.ThumbstickCount | 0, triggers = cfg.TriggerCount | 0;
        var stickX = [], stickY = [], trigger = [], g, i;
        var interleave = Math.min(sticks, triggers);
        for (g = 0; g < interleave; g++) {
            stickX[g] = g * 3;
            stickY[g] = g * 3 + 1;
            trigger[g] = g * 3 + 2;
        }
        var offset = interleave * 3;
        for (i = interleave; i < sticks; i++) {
            stickX[i] = offset;
            stickY[i] = offset + 1;
            offset += 2;
        }
        for (i = interleave; i < triggers; i++) trigger[i] = offset++;
        return { sticks: sticks, triggers: triggers, povs: cfg.PovCount | 0, buttons: cfg.ButtonCount | 0,
            stickX: stickX, stickY: stickY, trigger: trigger };
    }

    // The press art the 2D view shows by the pad's member of its name
    // (UpdateButtons, ControllerModel2DView.xaml.cs 802-835), and the
    // strength of a cap only touched (866).
    var PRESS = ["ButtonA", "ButtonB", "ButtonX", "ButtonY", "DPadUp", "DPadDown", "DPadLeft", "DPadRight",
        "LeftShoulder", "RightShoulder", "ButtonBack", "ButtonStart", "ButtonGuide", "ButtonShare", "ButtonMute",
        "LeftPaddle", "RightPaddle", "LeftFunction", "RightFunction", "ButtonC", "LeftThumbButton",
        "RightThumbButton", "ButtonQuickAccess", "Paddle1", "Paddle2", "Paddle3", "Paddle4", "LeftGrip",
        "RightGrip", "LeftTouchpadClick", "RightTouchpadClick"];
    var STICK_TOUCH_OPACITY = 0.4;

    // The pad's members the pose reads that the view is not picked by.
    // The legend's lights read the output sticks and the touchpad's click
    // too (TagLight.AnalogLevel, GetAnnotationButtonState).
    var POSE_MEMBERS = PRESS.concat(["LeftStickTouch", "RightStickTouch", "RawHidOutputSnapshot", "MidiOutputSnapshot",
        "ThumbLX", "ThumbLY", "ThumbRX", "ThumbRY", "TouchpadClickPressed",
        "TouchpadFinger0Down", "TouchpadFinger0X", "TouchpadFinger0Y", "TouchpadFinger1Down", "TouchpadFinger1X", "TouchpadFinger1Y"]);

    // What the pictures read from the pad on each frame. The 2D view: the
    // press art, a stick cap's touch (UpdateButtons and SetStickCapVisible,
    // ControllerModel2DView.xaml.cs 802-835 and 872-879), the triggers'
    // pulls (837-841), each stick's raw axes over 32767 (843-861), and the
    // touchpad's click and fingers (UpdateTouchpadPreview, 670-695). The
    // schematic: the slot's raw output (OnRendering,
    // ControllerSchematicView.xaml.cs 816-914, from 837). A MIDI slot's
    // picture: what the slot sends (MidiPreviewView.xaml.cs 766). A keyboard
    // and mouse's: what is lit, which the box reads (KBMPreviewView.xaml.cs
    // 909-1049).
    function poseOf(pad) {
        var touch = [];
        if (pad.LeftStickTouch === true) touch.push("LeftThumbButton");
        if (pad.RightStickTouch === true) touch.push("RightThumbButton");
        return {
            lx: (+pad.RawThumbLX || 0) / 32767, ly: (+pad.RawThumbLY || 0) / 32767,
            rx: (+pad.RawThumbRX || 0) / 32767, ry: (+pad.RawThumbRY || 0) / 32767,
            lt: +pad.LeftTrigger || 0, rt: +pad.RightTrigger || 0,
            lit: PRESS.filter(function (n) { return pad[n] === true; }),
            touch: touch,
            touchpad: { click: pad.TouchpadClickPressed === true, fingers: [
                { down: pad.TouchpadFinger0Down === true, x: +pad.TouchpadFinger0X || 0, y: +pad.TouchpadFinger0Y || 0 },
                { down: pad.TouchpadFinger1Down === true, x: +pad.TouchpadFinger1X || 0, y: +pad.TouchpadFinger1Y || 0 }] },
            raw: rawOf(pad.RawHidOutputSnapshot),
            midi: pad.MidiOutputSnapshot || null,
            kbm: (pad.KbmPicture && pad.KbmPicture.Shown) || null
        };
    }

    // A RawHidState (GamepadTypes.cs 119-206) as schematic.js reads it: the
    // axes, the hats, and the buttons held, by IsButtonPressed's rule over
    // the 32-bit words (163-170).
    function rawOf(raw) {
        if (!raw) return null;
        var words = arr(raw.Buttons), held = [];
        for (var k = 0; k < words.length * 32; k++) {
            if (((words[k >> 5] >>> (k & 31)) & 1) === 1) held.push(k);
        }
        return { axes: Array.isArray(raw.Axes) ? raw.Axes : null, povs: Array.isArray(raw.Povs) ? raw.Povs : null, buttons: held };
    }

    // The pose is read once a frame, as PadForge's views read the pad on
    // their rendering pass (ControllerModel2DView.xaml.cs 782-800,
    // ControllerSchematicView.xaml.cs 816-837).
    function queuePose() {
        if (!els || els.poseFrame) return;
        els.poseFrame = global.requestAnimationFrame(function () {
            if (!els) return;
            els.poseFrame = 0;
            if (picture && sec && sec.pad) picture.apply(poseOf(sec.pad));
        });
    }

    // The picture follows the pad: the view infoOf picks (View.show).
    // The schematic also follows the slot's ExtendedConfig, as PadForge's
    // schematic listens to it (ControllerSchematicView.xaml.cs 129 and
    // 183-187), a MIDI slot's picture its MidiConfig (MidiPreviewView.
    // xaml.cs 171 and 239-242), and a keyboard and mouse's the box's
    // KbmPicture, whose Shown moves with what the slot sends.
    function followView() {
        if (!picture || !els) return;
        var pad = sec && sec.pad;
        var type = pad ? typeOf(pad) : null;
        var cfg = (type === "Extended" ? pad.ExtendedConfig : type === "Midi" ? pad.MidiConfig
            : type === "KeyboardMouse" ? pad.KbmPicture : null) || null;
        if (cfg !== els.config) {
            stop(els.configOffs);
            els.config = cfg;
            hear(cfg, "*", function (value, prop) {
                if (prop === "Shown") queuePose();
                else followView();
            }, els.configOffs);
        }
        picture.show(infoOf(pad));
        drawTouch();
        queuePose();
    }

    // MappingTargetOf (PadPage.xaml.cs 1699-1712): the row a picture's
    // control names. A Nintendo slot, and an Extended slot on a Valve
    // lettered profile (MacroItem.cs 8923-8924), ride the raw surface: the
    // art speaks the Xbox names and the rows are RawBtn, RawAxis and RawPov,
    // so the name is translated (NintendoPreviewMap.ToRaw, nintendo-map.js).
    // Null for a control with no raw counterpart.
    function mappingTargetOf(pad, target) {
        var map = global.BoxNintendoMap, type = typeOf(pad);
        if (map && (type === "Nintendo" || (type === "Extended" && map.usesValveRoles(pad.ProfileId))))
            return map.toRaw(target, pad.ProfileId);
        return target;
    }

    // OnModelRecordRequested (PadPage.xaml.cs 1680-1697): a click on a
    // control of the picture makes its row the picked one, whether or not
    // a recording starts for it, and asks the box to record for it. The box
    // passes over a name with no row of the slot's. Where nothing can be
    // recorded, the box says why in the words it may hold already from the
    // click before, and it sends no words that stay the same. The pick has
    // taken them off the line, so the page asks for them again.
    function onPictureRecord(target) {
        if (picture && picture.press) picture.press.spent = true;
        if (!sec || !sec.pad) return;
        var t = mappingTargetOf(sec.pad, target);
        if (t == null) return;
        pick(t);
        run(sec.pad, "ControllerElementRecordRequested", t);
        var m = bm();
        if (m && m.reread) m.reread(sec.pad, "RecordRefusal");
    }

    // TouchSensorStrip (Views/TouchSensorStrip.cs, PadPage.xaml 3607-3613):
    // a Valve slot's capacitive sensors, the stick tops on the Steam Deck
    // and the 2026 pad and the grips on the 2026 pad, as capsules side by
    // side at the picture's foot, 8 above it and centered, over whichever
    // picture shows. An Extended slot shows a capsule for each touch role
    // its profile's wire table carries, and any other slot none
    // (RolesFor, 94-101). A capsule, 3 at its sides, corners 10, a line of
    // 1 and 9,2,9,3 inside, carries its label at 12 and as its tooltip
    // (185-197). It fills in the accent while its output is on, in the
    // accent's flash color every other 400 ms while its row records, and
    // takes the accent's light on its line under the pointer and while it
    // flashes (Paint, UpdateFlash and StopFlash, 229-263). A press on it records its
    // row as a press on a control of the picture does (202-206,
    // onPictureRecord), and its click lets go of nothing. The capsules come
    // first when the ring looks for the picked control (PicturesWithPick,
    // PadPage.xaml.cs 436-448), and a capsule's ends are round (216-224).
    var TOUCH_ROLES = ["LeftStickTouch", "RightStickTouch", "LeftGripTouch", "RightGripTouch"];
    var TOUCH_WORDS = {
        LeftStickTouch: MW.Mapping_CapSenseLeftStickTouch, RightStickTouch: MW.Mapping_CapSenseRightStickTouch,
        LeftGripTouch: MW.Mapping_CapSenseLeftGripTouch, RightGripTouch: MW.Mapping_CapSenseRightGripTouch
    };

    function touchRoles(pad) {
        var map = global.BoxNintendoMap, roles = [];
        if (!pad || !map || typeOf(pad) !== "Extended" || !isText(pad.ProfileId)) return roles;
        TOUCH_ROLES.forEach(function (role) { if (map.indexOf(pad.ProfileId, role) >= 0) roles.push(role); });
        return roles;
    }

    // RoleOf (103-113): the role a target names, through the wire table
    // for a raw row.
    function touchRoleOf(target, profileId) {
        if (!isText(target)) return null;
        var map = global.BoxNintendoMap;
        var role = target.indexOf("Raw") === 0 ? (map ? map.toPreview(target, profileId) : null) : target;
        return TOUCH_ROLES.indexOf(role) >= 0 ? role : null;
    }

    function touchBounds(view, target) {
        if (view.strip.hidden || !view.strip.isConnected) return null;
        var role = touchRoleOf(target, sec && sec.pad ? sec.pad.ProfileId : null);
        var cap = role ? view.touch.caps[role] : null;
        if (!cap) return null;
        var r = cap.getBoundingClientRect(), o = view.ring.getBoundingClientRect();
        if (!(r.width > 0)) return null;
        return { x: r.left - o.left, y: r.top - o.top, width: r.width, height: r.height, round: true };
    }

    function paintTouch(st, role) {
        var cap = st.caps[role];
        if (!cap) return;
        var flashing = st.flash === role && st.on;
        cap.classList.toggle("flash", flashing);
        cap.classList.toggle("lit", !flashing && !!sec && !!sec.pad && sec.pad[role] === true);
        cap.classList.toggle("edge", st.hovered[role] === true || st.flash === role);
    }

    function stopTouchFlash(st) {
        if (st.timer) global.clearInterval(st.timer);
        st.timer = 0;
        var was = st.flash;
        st.flash = null;
        st.on = false;
        if (was) paintTouch(st, was);
    }

    function flashTouch(st, target) {
        var role = sec && sec.pad ? touchRoleOf(target, sec.pad.ProfileId) : null;
        if (role === st.flash) return;
        stopTouchFlash(st);
        if (!role || !st.caps[role]) return;
        st.flash = role;
        st.on = true;
        st.timer = global.setInterval(function () {
            st.on = !st.on;
            paintTouch(st, st.flash);
        }, 400);
        paintTouch(st, role);
    }

    // Rebuild (175-213), for the slot's type and profile: the capsules
    // again when the roles change, then their look.
    function drawTouch() {
        if (!picture) return;
        var st = picture.touch, pad = sec && sec.pad, roles = touchRoles(pad), key = roles.join("|");
        if (key !== st.key) {
            stopTouchFlash(st);
            picture.strip.textContent = "";
            st.caps = {};
            st.hovered = {};
            // The sticks, then the grips, a line of their own each where one
            // line does not fit (placeTouch).
            var lines = [0, 1].map(function () { return picture.strip.appendChild(h("div", "pv-touch-line")); });
            roles.forEach(function (role) {
                var cap = lines[/Stick/.test(role) ? 0 : 1].appendChild(h("div", "pv-touch", TOUCH_WORDS[role]));
                cap.title = TOUCH_WORDS[role];
                cap.setAttribute("aria-label", TOUCH_WORDS[role]);
                cap.setAttribute("data-role", role);
                cap.addEventListener("mouseenter", function () { st.hovered[role] = true; paintTouch(st, role); });
                cap.addEventListener("mouseleave", function () { st.hovered[role] = false; paintTouch(st, role); });
                cap.addEventListener("mousedown", function (e) {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    onPictureRecord(role);
                });
                cap.addEventListener("click", function (e) { e.stopPropagation(); });
                st.caps[role] = cap;
            });
            st.key = key;
            picture.strip.hidden = roles.length === 0;
            picture.refit();
            queueRing();
        }
        flashTouch(st, pad ? pad.CurrentRecordingTarget : null);
        roles.forEach(function (role) { paintTouch(st, role); });
    }

    // PickedTargets (PadViewModel.Sections.cs 298-314): the picked row's
    // target, and for a row of a D-pad or a stick those of every row of
    // that control.
    function pickedTargets() {
        var row = rowOfTarget(sec.pad, sec.st.picked);
        if (!row) return [];
        if (familyOf(row) === null) return [row.TargetSettingName];
        return arr(sec.pad.Mappings).filter(function (m) { return !!m && sameControl(m, row); })
            .map(function (m) { return m.TargetSettingName; });
    }

    // PicturePick's ring (PicturePick.cs 34-71): its line 3 off the
    // control and 2 wide, the band 4 outside it. A round control's ring is
    // as round as its box allows, any other's corners a fifth of its
    // shorter side, from 6 to 14. Whole pixels, grown outward, and the line
    // cut to the picture: a control outside it has no ring.
    var RING_GAP = 3, RING_LINE = 2, RING_BAND = 4;
    function grown(r, by) { return { x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by }; }
    function placeRing(c, round, within) {
        var left = Math.floor(c.x), top = Math.floor(c.y);
        var line = grown({ x: left, y: top, w: Math.ceil(c.x + c.width) - left, h: Math.ceil(c.y + c.height) - top },
            RING_GAP + RING_LINE);
        if (within.w > 0 && within.h > 0) {
            var x0 = Math.max(line.x, 0), y0 = Math.max(line.y, 0);
            var x1 = Math.min(line.x + line.w, within.w), y1 = Math.min(line.y + line.h, within.h);
            if (x1 < x0 || y1 < y0) return null;
            line = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
            if (line.w <= 2 * RING_LINE || line.h <= 2 * RING_LINE) return null;
        }
        var shorter = Math.min(line.w, line.h);
        var radius = round ? shorter / 2 : Math.min(14, Math.max(6, shorter * 0.2));
        return { line: line, lineRadius: radius, band: grown(line, RING_BAND), bandRadius: radius + RING_BAND };
    }

    // RingAround (PadPage.xaml.cs 493-513): the ring around the controls
    // the targets name, on the picture that shows. A D-pad's directions
    // and a stick's axes are ringed as the one control they are, and a
    // ring around several parts is round.
    function ringAround(targets) {
        var at = null, round = false, parts = 0;
        targets.forEach(function (target) {
            var b = picture.pickBounds(target);
            if (!b) return;
            if (!at) { at = b; round = !!b.round; parts = 1; }
            else if (b.x !== at.x || b.y !== at.y || b.width !== at.width || b.height !== at.height) {
                var x = Math.min(at.x, b.x), y = Math.min(at.y, b.y);
                at = { x: x, y: y, width: Math.max(at.x + at.width, b.x + b.width) - x,
                    height: Math.max(at.y + at.height, b.y + b.height) - y };
                parts++;
            }
        });
        if (parts > 1) round = true;
        return at ? placeRing(at, round, picture.ringSize()) : null;
    }

    // SyncPickRing (PadPage.xaml.cs 469-491): the ring on the picked
    // control, or none with nothing picked, in the list, on a picture that
    // does not draw the control, or while a control records, which the
    // picture marks with its own flash.
    function syncRing() {
        if (!picture) return;
        var place = null;
        if (sec && sec.pad && els && !isList() && !isText(sec.pad.CurrentRecordingTarget)) place = ringAround(pickedTargets());
        picture.putRing(place);
    }

    // QueuePickRingSync (454-467): one placement, once the layout has
    // settled, for every request made before it runs.
    var ringQueued = false;
    function queueRing() {
        if (ringQueued) return;
        ringQueued = true;
        global.requestAnimationFrame(function () {
            ringQueued = false;
            syncRing();
        });
    }

    // The picture's height (PictureHeightFor and SyncButtonsLayout,
    // PadPage.xaml.cs 1768-1774, 1989-2029): what the page's viewport has
    // left after the room under the page (24) and a Keyboard + Mouse slot's
    // foot, the bar under the picture with one plain source, and the output
    // cards folded with an Extended slot's card over them (FoldedSlotCardHeight,
    // 1800-1822), in whole screen pixels and two less than fits, and 200
    // at least. A MIDI slot's card is not counted (foldedSlotCardHeight).
    // The line a recording shows is a row the page grows by, and takes no
    // room.
    var PICTURE_MIN = 200, PAGE_FOOT = 24;

    // PictureBarBaseHeight, _barMeasured and _foldedOutputMeasured
    // (1825-1834): the bar's height with one plain source, 251 until a
    // plain row is measured, and the output cards' folded height, none
    // until they are measured. One measurement of each serves every slot,
    // as it does on PadForge's one page.
    var BAR_BASE = 251;
    var measured = { bar: BAR_BASE, folded: NaN };

    // PlainBarHeight (1843-1852): the bar's height while it shows one row
    // whose one source is plain, and otherwise not a number.
    function plainBarHeight() {
        if (els.bar.hidden || els.barRows.length !== 1) return NaN;
        var hgt = els.bar.getBoundingClientRect().height;
        if (!(hgt > 0)) return NaN;
        return isPlainOneSource(rowOfTarget(sec.pad, sec.st.picked)) ? hgt : NaN;
    }

    // SteadyFoldedHeight (1886-1893), for the bar and for the output cards:
    // nothing while the bar is hidden or the slot's type has no cards, the
    // last measurement while there is none to take, and a measurement
    // within two of the last one is the last one.
    function steadyFoldedHeight(shown, now, key) {
        if (!shown) return 0;
        var last = measured[key];
        if (isNaN(now)) return isNaN(last) ? 0 : last;
        if (Math.abs(now - last) < 2) return last;
        measured[key] = now;
        return now;
    }

    function sizePicture() {
        if (!els) return;
        // The bar's gutter comes off the end padding (pad-mappings.css,
        // .pv-scroll), so the page ends where the head ends.
        var gutter = els.scroll.offsetWidth - els.scroll.clientWidth;
        var side = parseFloat(getComputedStyle(els.scroll).paddingInlineStart) || 0;
        var right = Math.max(0, side - gutter) + "px";
        if (els.scroll.style.paddingInlineEnd !== right) els.scroll.style.paddingInlineEnd = right;
        var viewport = els.scroll.clientHeight;
        // On a narrow page the page scrolls and not this part of it
        // (pad.css), so the picture has what the page shows under the
        // sections' line and the card's head.
        if (getComputedStyle(els.scroll).overflowY === "visible") {
            var page = sec.root.closest(".page");
            viewport = page.clientHeight;
            [page.querySelector(".section-band"), sec.root.querySelector(".pv-card-head")].forEach(function (el) { if (el) viewport -= el.offsetHeight; });
        }
        if (viewport <= 0) return;
        // In a window too short for all of it the cards leave the view first,
        // then labels, and the bar's foot only once the picture has its least
        // height.
        var around = PAGE_FOOT + kbmFootHeight();
        var bar = steadyFoldedHeight(!els.bar.hidden, plainBarHeight(), "bar");
        // A type has cards when the output group is its (OutputTabVisible),
        // an Extended slot among them. A MIDI slot's own card (ShowMidiCard)
        // is not counted.
        var folded = steadyFoldedHeight(!!sec.pad && sec.pad.OutputTabVisible === true, foldedOutputHeight(), "folded");
        var ratio = global.devicePixelRatio > 0 ? global.devicePixelRatio : 1;
        function fits(room) { return (Math.floor(room * ratio + 0.001) - 2) / ratio; }
        // The height the labels need (viewer3d.js, legendNeeds) and the line
        // under the ground, up to the next whole pixel. While the bar shows it
        // counts only as far as the bar stays in view, since the bar is where
        // the picked control's source is chosen.
        var layer = els.ground.querySelector(".pv-legend:not([hidden])"), least = layer && layer.boxNeeds || 0;
        if (least > 0) least += parseFloat(getComputedStyle(els.ground).borderBottomWidth) || 0;
        least = Math.ceil(least * ratio - 0.001) / ratio;
        if (bar > 0) least = Math.min(least, fits(viewport - around - bar));
        els.ground.style.height = Math.max(PICTURE_MIN, least, fits(viewport - around - bar - folded)) + "px";
    }

    // The page under the head scrolls (ButtonsScroll, 3507-3511). The
    // card's body (3539-3542) holds the page's ground (PictureGround,
    // 3564-3575), on it the ember floor (3576-3585), and over the floor
    // PictureHost (3590-3605), which reads as the picture (3599, 3601).
    // Under the ground stand the line a recording
    // shows (3660-3687), the bar of the picked control (3737-3820) and the
    // output cards in the card's tray (4630-4977).
    function buildPicture() {
        var scroll = h("div", "pv-scroll");
        var page = h("div", "pv-page");
        var body = h("div", "pv-card-body");
        var ground = h("div", "pv-ground");
        var floor = h("div", "pv-view");
        floor.setAttribute("role", "group");
        floor.setAttribute("aria-label", MW.Pad_View_Picture);
        var host = h("div", "pv-stage");
        floor.appendChild(host);
        ground.appendChild(floor);
        body.appendChild(ground);
        els = { scroll: scroll, ground: ground, barKey: "", barRows: [], barHeight: -1, out: null,
            config: null, configOffs: [], modeOffs: [], poseFrame: 0 };
        buildLine(body);
        buildBar(body);
        els.kbm = buildKbm(body);
        buildOutput(body);
        page.appendChild(body);
        buildExtended(page);
        buildMidi(page);
        scroll.appendChild(page);
        sec.root.appendChild(scroll);

        picture = new View(host, toggleMode);
        picture.onRecord = onPictureRecord;
        picture.onBare = letGo;
        // The ring follows the picture. The hint under the picture follows
        // whether its clicks record.
        var recorded = false;
        picture.onChange = function () {
            queueRing();
            if (picture && picture.records !== recorded) {
                recorded = picture.records;
                schedule("head");
            }
        };
        picture.show(null);
        // The outer box: the padding sizePicture sets would otherwise
        // resize what is watched inside the same notification.
        els.sizer = new ResizeObserver(sizePicture);
        els.ground.addEventListener("legendneeds", sizePicture);
        els.sizer.observe(scroll, { box: "border-box" });
        els.sizer.observe(sec.root.closest(".page"));
        // The bar sizes the picture again when its height changes while it
        // shows (PictureBar_SizeChanged, 2035-2038).
        els.barSizer = new ResizeObserver(function () {
            if (!els) return;
            var hgt = els.bar.hidden ? 0 : els.bar.getBoundingClientRect().height;
            if (hgt === els.barHeight) return;
            els.barHeight = hgt;
            if (!els.bar.hidden) sizePicture();
        });
        els.barSizer.observe(els.bar);
        // The foot sizes the picture again when it comes, goes or wraps
        // (ButtonsFoot_SizeChanged and ButtonsFoot_IsVisibleChanged,
        // 2059-2066).
        els.kbm.height = -1;
        els.kbm.sizer = new ResizeObserver(function () {
            if (!els || !els.kbm) return;
            var hgt = els.kbm.el.hidden ? 0 : els.kbm.el.getBoundingClientRect().height;
            if (hgt === els.kbm.height) return;
            els.kbm.height = hgt;
            syncFoot();
            sizePicture();
        });
        els.kbm.sizer.observe(els.kbm.el);
        renderKbm(els.kbm, true);
        // The output cards are drawn on the page, which renderPicked then
        // lays out and sizes the picture for.
        drawOutput(true);
        drawExtended(true);
        drawMidi(true);
        renderPicked();
        followView();
        // The view mode, which ApplyViewMode applies once it flips (824-830).
        hear(settingsVm(), "Use2DControllerView", function () {
            viewWritten = null;
            if (picture) picture.show(picture.info, true);
        }, els.modeOffs);
    }

    function dropPicture() {
        if (picture) {
            picture.dispose();
            picture = null;
        }
        if (els) {
            if (els.poseFrame) global.cancelAnimationFrame(els.poseFrame);
            stop(els.configOffs);
            stop(els.modeOffs);
            viewWritten = null;
            dropEditor();
            dropOutput();
            dropExtended();
            dropMidi();
            dropKbm(els.kbm);
            els.sizer.disconnect();
            els.barSizer.disconnect();
            if (els.scroll.parentNode) els.scroll.parentNode.removeChild(els.scroll);
            els = null;
        }
    }

    // The line under the picture (PictureLineRow, PadPage.xaml 3660-3687):
    // over the hairline under the picture, with a hairline of its own
    // under it. While a recording waits for an input it says which control
    // and has Stop, after a dot in ember. After a recording the box could
    // not start it says why, after the info glyph, with no Stop. The words
    // are read out as they change (LiveText.Polite).
    function buildLine(body) {
        var row = h("div", "pv-linerow");
        row.hidden = true;
        var line = h("div", "pv-line");
        var dot = h("span", "pv-linedot");
        // E946, Info, at 14 (3676): Info24 stands in at 16 (pad-mappings.css).
        var glyph = h("span", "pv-lineglyph");
        glyph.appendChild(UI.symbol("Info24", 16));
        var text = h("span", "pv-linetext");
        text.setAttribute("aria-live", "polite");
        var stopButton = h("button", "ui-button pv-linestop", MW.Common_Stop);
        stopButton.type = "button";
        stopButton.addEventListener("click", listeningStop);
        line.appendChild(dot);
        line.appendChild(glyph);
        line.appendChild(text);
        line.appendChild(stopButton);
        row.appendChild(line);
        body.appendChild(row);
        els.lineRow = row;
        els.lineDot = dot;
        els.lineGlyph = glyph;
        els.lineText = text;
        els.lineStop = stopButton;
    }

    // The bar under the picture (PictureBar, 3737-3820): the picked
    // control's head with its name, its kind, a segment for each of its
    // rows where it has more than one, and the cross that lets go of it.
    // Under the head the chosen row's lines, the body an open row of the
    // list shows (MappingRowPanel, 3805-3818).
    function buildBar(body) {
        var bar = h("div", "pv-bar");
        bar.hidden = true;
        var head = h("div", "pv-pickedhead");
        var name = h("span", "pv-pickedname");
        var kind = h("span", "pv-pickedkind");
        var fill = h("div", "pv-pickedfill");
        var track = h("div", "segment-track pv-pickedtrack");
        track.setAttribute("role", "radiogroup");
        track.setAttribute("aria-label", MW.Pad_Picked_Row);
        fill.appendChild(track);
        // PickedLetGo (3745-3753): RowIconButton's cross, a Tab stop after
        // the segments.
        var letGoButton = h("button", "pm-rowbtn pv-letgo");
        letGoButton.type = "button";
        letGoButton.title = MW.Common_Close;
        letGoButton.setAttribute("aria-label", MW.Common_Close);
        letGoButton.appendChild(pathIcon("M 4,4 L 12,12 M 12,4 L 4,12", 16, 16, 1.2));
        letGoButton.addEventListener("click", letGo);
        head.appendChild(name);
        head.appendChild(kind);
        head.appendChild(fill);
        head.appendChild(letGoButton);
        var lines = h("div", "pv-pickedlines");
        bar.appendChild(head);
        bar.appendChild(lines);
        body.appendChild(bar);
        els.bar = bar;
        els.pickedName = name;
        els.pickedKind = kind;
        els.track = track;
        els.lines = lines;
    }

    // The bar and the line follow the pick, the view and the rows
    // (RaisePickedChanged, PadViewModel.Sections.cs 470-480). Under the
    // picture a pick that names no row is no pick, and is forgotten, as is
    // the table's selection with the table's rows (ApplyMappingPickerFilter,
    // PadViewModel.cs 1708-1733). The picture is sized again for the bar
    // (PadPage.xaml.cs 4495-4504).
    function renderPicked() {
        if (!els) return;
        var st = sec.st;
        var row = rowOfTarget(sec.pad, st.picked);
        if (st.picked !== null && !row) {
            st.picked = null;
            st.open = null;
        }
        renderBar(row);
        renderLine();
        syncFoot();
        sizePicture();
    }

    function renderBar(row) {
        els.bar.hidden = !row;
        if (!row) {
            if (sec.ed && els.lines.contains(sec.ed.el)) dropEditor();
            els.barKey = "";
            els.barRows = [];
            els.track.textContent = "";
            return;
        }
        // PickedName and PickedKind (Sections.cs 324-345, 3754-3761).
        els.pickedName.textContent = pickedName(sec.type, row);
        var kind = kindOf(sec.type, row);
        els.pickedKind.textContent = kind;
        els.pickedKind.hidden = !kind;
        // PickedRowsView (Sections.cs 540-592): a segment for each row of
        // the picked control, its BarLabel, checked on the picked row,
        // which is the table's selected one (3788-3794). A click makes its
        // row the picked one (PickedRow_Click, PadPage.xaml.cs 2125-2129).
        var rows = barRows(sec.pad, row);
        var key = rows.map(function (r) { return r.$id; }).join(",");
        if (key !== els.barKey) {
            els.barKey = key;
            els.track.textContent = "";
            rows.forEach(function (r) {
                var target = r.TargetSettingName;
                els.track.appendChild(segment("", function () { if (sec && els) pick(target); }));
            });
        }
        els.barRows = rows;
        rows.forEach(function (r, i) {
            var b = els.track.children[i];
            var words = r.BarLabel == null ? "" : String(r.BarLabel);
            if (b.textContent !== words) b.textContent = words;
            b.setAttribute("aria-checked", String(r === row));
        });
        // The track hides with no row or one (3768-3779).
        els.track.hidden = rows.length < 2;
        var body = editorFor(row);
        if (body.parentNode !== els.lines) els.lines.appendChild(body);
    }

    function isText(v) { return typeof v === "string" && v.length > 0; }

    // IsListening (PadViewModel.Sections.cs 690-691): a recording waits
    // for an input on this slot, one control's or Map All's.
    function isListening(pad) { return !!pad && (isText(pad.CurrentRecordingTarget) || isText(pad.MapAllPromptText)); }

    // The box's word on why the last recording could not start, while the
    // line says it (RecordRefusal, ShowRecordRefusal and ClearRecordRefusal,
    // Sections.cs 731-763): a pick or a recording that starts since takes it
    // off the line, and a word the box sends again puts it back.
    function shownRefusal() {
        var r = sec.pad ? sec.pad.RecordRefusal : null;
        return isText(r) && !sec.st.refusalHidden ? r : null;
    }

    // PictureLineText (Sections.cs 703-713): Map All's prompt, the control
    // being recorded, the refusal, or how to map a control.
    function pictureLineText(pad) {
        if (isText(pad.MapAllPromptText)) return pad.MapAllPromptText;
        var row = rowOfTarget(pad, pad.CurrentRecordingTarget);
        if (row) return S.format(MW.Pad_Listening_Format, row.TargetLabel == null ? "" : String(row.TargetLabel));
        var refusal = shownRefusal();
        if (refusal !== null) return refusal;
        return pictureHintText(sec.type);
    }

    // ShowPictureLine (Sections.cs 697) and the line's parts (3667-3684):
    // the dot and Stop while listening, the glyph otherwise. Stop acts
    // through what the box offers (canStop).
    function renderLine() {
        var pad = sec.pad, on = isListening(pad);
        els.lineRow.hidden = !(on || shownRefusal() !== null);
        if (els.lineRow.hidden) return;
        els.lineDot.hidden = !on;
        els.lineGlyph.hidden = on;
        els.lineStop.hidden = !on;
        els.lineStop.disabled = !canStop(pad);
        var text = pictureLineText(pad);
        if (els.lineText.textContent !== text) els.lineText.textContent = text;
    }

    // ListeningStop_Click (PadPage.xaml.cs 2103-2114): Stop ends Map All
    // while it runs, and otherwise cancels the one recording the way a
    // second click on its control does, through the page's record event
    // (ControllerElementRecordRequested).
    function canStop(pad) {
        if (pad.IsMapAllActive === true) return offers(pad, "StopMapAll");
        return isText(pad.CurrentRecordingTarget) && offers(pad, "ControllerElementRecordRequested");
    }

    function listeningStop() {
        if (!sec || !sec.pad) return;
        var pad = sec.pad;
        if (pad.IsMapAllActive === true) { run(pad, "StopMapAll"); return; }
        if (isText(pad.CurrentRecordingTarget)) run(pad, "ControllerElementRecordRequested", pad.CurrentRecordingTarget);
    }

    // A Keyboard + Mouse slot's foot (KbmDeviceBar, 4327-4411), shown while
    // ShowKbmFoot holds (Sections.cs 431), under the picture's bar and under
    // the list: Types Through in the tertiary text at 13, then each half the
    // slot drives (KbmKeyboardDeviceVisible and KbmMouseDeviceVisible,
    // PadViewModel.cs 1175-1179), its name 8 before its device picker, the
    // reset 4 after the picker, and what the picked model can send as ghost
    // chips (KbmKeyboardCapabilities and KbmMouseCapabilities, 1181-1215).
    // A picker lists the KbmConfig's AvailableKeyboardDevices or
    // AvailableMouseDevices by Name and writes the picked one's Value into
    // KbmKeyboardDevice or KbmMouseDevice (KbmSlotConfig.cs 249-259), with
    // PadForge's tooltip, and keeps the mapping pickers' closed keys
    // (MappingComboBox_PreviewKeyDown). The foot has a hairline over it but
    // for right under the picture, which has its own (4331-4343).
    var KBM_MEMBERS = ["ShowKbmFoot", "KbmConfig", "KbmKeyboardDevice", "KbmMouseDevice", "KbmKeyboardDeviceVisible",
        "KbmMouseDeviceVisible", "KbmKeyboardCapabilities", "KbmMouseCapabilities"];

    function buildKbm(parent) {
        var k = { el: h("div", "pv-kbm"), halves: [], pad: null, cfg: null, src: null, cfgOffs: [] };
        k.el.hidden = true;
        k.el.appendChild(h("span", "pv-kbm-says", MW.Menu_TypesThrough));
        [["Keyboard", MW.DeviceType_Keyboard, MW.Pad_Kbm_Device_Keyboard_Tooltip],
            ["Mouse", MW.DeviceType_Mouse, MW.Pad_Kbm_Device_Mouse_Tooltip]].forEach(function (d) {
            var half = { key: d[0], words: d[1], part: h("span", "pv-kbm-half"), list: undefined, value: undefined, chipWords: "" };
            half.part.appendChild(h("span", "pv-kbm-name", d[1]));
            half.select = h("select", "pv-kbm-combo");
            half.select.setAttribute("data-ui", "ComboBox");
            half.select.setAttribute("data-closed-keys", "mappings");
            half.select.setAttribute("data-tip", d[2]);
            half.select.setAttribute("aria-label", d[1]);
            half.select.addEventListener("change", function () {
                if (k.pad) write(k.pad, "Kbm" + half.key + "Device", half.select.value);
            });
            half.part.appendChild(half.select);
            half.reset = h("span", "pv-kbm-reset");
            half.part.appendChild(half.reset);
            half.chips = h("span", "pv-kbm-chips");
            half.part.appendChild(half.chips);
            k.el.appendChild(half.part);
            k.halves.push(half);
        });
        parent.appendChild(k.el);
        UI.upgrade(k.el);
        return k;
    }

    function dropKbm(k) {
        if (!k) return;
        stop(k.cfgOffs);
        if (k.src) k.src.close();
        k.src = null;
        if (k.sizer) k.sizer.disconnect();
    }

    // The picker's choices by Name, the one whose Value is value picked, or
    // none (as pad.js fills the Preset's).
    function fillKbm(half, list, value) {
        list = Array.isArray(list) ? list : [];
        var want = value == null ? null : String(value);
        if (list === half.list && want === half.value) return;
        if (list !== half.list) {
            half.list = list;
            half.select.textContent = "";
            list.forEach(function (c) {
                var o = h("option", null, c && typeof c.Name === "string" ? c.Name : "");
                o.value = c && c.Value != null ? String(c.Value) : "";
                half.select.appendChild(o);
            });
        }
        half.value = want;
        var at = -1;
        for (var i = 0; i < half.select.options.length; i++) if (half.select.options[i].value === want) { at = i; break; }
        half.select.selectedIndex = at;
        UI.refresh(half.select);
    }

    function renderKbm(k, underPicture) {
        if (!k) return;
        var pad = sec.pad, on = !!pad && pad.ShowKbmFoot === true;
        k.el.hidden = !on;
        k.el.classList.toggle("flush", !!underPicture && els.bar.hidden);
        if (!on) return;
        if (k.pad !== pad) {
            if (k.src) k.src.close();
            k.src = new Kit.Source();
            k.pad = pad;
            k.halves.forEach(function (half) {
                half.reset.textContent = "";
                half.reset.appendChild(Kit.settingReset(k.src, pad, "ResetSettingCommand", half.words, "Kbm" + half.key + "Device"));
                half.list = half.value = undefined;
            });
            UI.upgrade(k.el);
        }
        var cfg = pad.KbmConfig && typeof pad.KbmConfig === "object" ? pad.KbmConfig : null;
        if (cfg !== k.cfg) {
            stop(k.cfgOffs);
            k.cfg = cfg;
            if (cfg) hear(cfg, "*", function () { schedule("kbm"); }, k.cfgOffs);
        }
        k.halves.forEach(function (half) {
            half.part.hidden = pad["Kbm" + half.key + "DeviceVisible"] === false;
            fillKbm(half, cfg ? cfg["Available" + half.key + "Devices"] : null, pad["Kbm" + half.key + "Device"]);
            var caps = pad["Kbm" + half.key + "Capabilities"];
            var words = (Array.isArray(caps) ? caps : []).map(function (c) { return c == null ? "" : String(c); });
            var key = JSON.stringify(words);
            if (key === half.chipWords) return;
            half.chipWords = key;
            half.chips.textContent = "";
            words.forEach(function (w) { half.chips.appendChild(h("span", "pv-kbm-chip", w)); });
        });
    }

    function renderKbms() {
        if (els) renderKbm(els.kbm, true);
        if (sec.list) renderKbm(sec.list.kbm, false);
    }

    function kbmFootShown() { return !!els && !!els.kbm && !els.kbm.el.hidden; }

    // ButtonsFootHeight (PadPage.xaml.cs 2050-2054): the foot with its
    // margins, 1 under it, where the card body's own hairline is drawn
    // here.
    function kbmFootHeight() {
        if (!kbmFootShown()) return 0;
        var body = els.kbm.el.parentNode;
        var under = body ? parseFloat(getComputedStyle(body).borderBottomWidth) || 0 : 0;
        return els.kbm.el.getBoundingClientRect().height + under;
    }

    // ShowOutputGroup (Sections.cs 149): the output cards' group under the
    // picture (drawOutput).
    function outputGroupShown() { return !!els && !!els.out && !els.out.group.hidden; }

    // PictureIsCardFoot (Sections.cs 468): with no bar, no foot and no
    // output group under it, the picture is the card's foot and takes its
    // lower corners. The last part shown lies over the card's bottom
    // hairline, as WPF lays the card's body and its rows over each other in
    // one grid (3535-3542). The output group's list keeps 1 clear of the
    // body's foot (4642), where the body draws its hairline under the
    // group, which then has the last part over it, even with no card
    // showing (FoldList.cs 15-19 and 151).
    function syncFoot() {
        var barShown = !els.bar.hidden, outShown = outputGroupShown();
        els.ground.classList.toggle("foot", !barShown && !kbmFootShown() && !outShown);
        var last = els.ground;
        [els.ground, els.lineRow, els.bar].forEach(function (el) {
            el.classList.remove("pv-last");
            if (!el.hidden) last = el;
        });
        if (!outShown && !kbmFootShown()) last.classList.add("pv-last");
    }

    // A MIDI slot's own card (MidiConfigBar, 4538-4628), drawn after the
    // Extended card (buildMidi).
    // Its Output Port row (4554-4567) is left out: it picks an existing
    // port under the legacy Windows MIDI API.
    //
    // The output cards (OutputGroup, PadPage.xaml 4630-4977): what shapes
    // the slot's virtual controller output right before it is sent, one
    // line each in the card's tray under the picture, in a group that
    // draws nothing (BareGroupBox, 401-411) and gives them one name. The
    // tray is the page's FoldList, a PartTray (419, ControllerIcons.xaml
    // 840-847) with corners 9 and 1 clear of the card body's sides and foot
    // (4642), the body's hairline here. Each card is a PartLine (420): SOCD
    // over a gamepad slot's buttons (4651-4785), its twin over a Keyboard +
    // Mouse slot's keys (4793-4893), and Keep Controller Awake (4906-4974).
    // The group shows in the picture's view on every type but MIDI and VR
    // (ShowOutputGroup, Sections.cs 149, and OutputTabVisible,
    // PadViewModel.cs 7589) once the box has sent the cards' gates. A card
    // shows where its gate is on and the box has sent every member it
    // binds. The cards are drawn again whole when a gate, the keyboard's
    // config or the commands the box offers change, or a member one waits
    // for arrives.
    var OUT_GATES = ["SocdCardVisible", "KbmSocdEditorVisible", "KeepAwakeCardVisible"];
    // What TextSearch reads from an item of the SOCD and combine-mode
    // pickers. Their items are drawn by a template, and the pickers name
    // no TextPath or DisplayMemberPath (4669, 4811, 1601 and 1715), so the
    // search reads each item's ToString (wpf TextSearch.cs 563-600), which
    // is its class's name: neither SocdModeOption (KbmSlotConfig.cs 6-20)
    // nor MappingItem.CombineModeOption (MappingItem.cs 11-21, 2223-2232)
    // writes a ToString of its own.
    var SOCD_SEARCH = "PadForge.ViewModels.SocdModeOption";
    var COMBINE_SEARCH = "PadForge.ViewModels.MappingItem+CombineModeOption";
    var SOCD_MEMBERS = ["SocdSummary", "SocdMode", "AvailableSlotSocdModes", "SocdPairItems"];
    var KBM_SOCD_MEMBERS = ["SocdSummary", "SocdMode", "AvailableSocdModes", "SocdPairItems"];
    var AWAKE_MEMBERS = ["KeepAwakeEnabled", "KeepAwakeMotion", "KeepAwakeAxis", "AvailableKeepAwakeAxes",
        "KeepAwakeDeflection"];

    // What only the cards read on the pad (onPadChange).
    var OUT_PAD = ["OutputTabVisible", "KbmSocdCardVisible", "SocdUsesRawIndices", "SocdButtonOptions"]
        .concat(OUT_GATES, SOCD_MEMBERS, AWAKE_MEMBERS);

    // The lines' glyphs, drawn at 18 in Segoe Fluent Icons
    // (ControllerIcons.xaml 884-889): E8AB, two arrows that swap, and E706,
    // a sun. Fluent outlines stand in (controls/symbols.js), each drawn at
    // the height where its ink is as large as the glyph's, measured on
    // pixels drawn at 400: E8AB inks 0.75 by 1.0 of its em and ArrowSwap24
    // 0.625 by 0.835 of its box, so 18 by the lesser ratio, 1.1976, is
    // 21.56. BrightnessHigh24 at 21.63 is the Guide Button LED line's
    // (pad-lights.js).
    var SOCD_ICON = "ArrowSwap24", SOCD_SIZE = 21.56;
    var AWAKE_ICON = "BrightnessHigh24", AWAKE_SIZE = 21.63;

    // The group and its tray, under the bar (Grid.Row 5, 4636). Its list
    // takes no room while no card shows (FoldList.cs 151). The group sizes
    // the picture again when its height changes (OutputGroup_SizeChanged,
    // PadPage.xaml.cs 2074-2077).
    function buildOutput(body) {
        var group = Kit.bareGroup(MW.Pad_Tab_Output);
        group.classList.add("pad-kit", "pm-outgroup");
        group.hidden = true;
        var tray = group.appendChild(Kit.foldTray());
        body.appendChild(group);
        var o = els.out = { group: group, tray: tray, src: null, watch: new Kit.Source(), lines: [], height: -1, sizer: null };
        if (sec.pad) o.watch.watch(sec.pad, ["OutputTabVisible", "KbmConfig", "$commands"].concat(OUT_GATES), askOutput);
        o.sizer = new ResizeObserver(function () {
            if (!els || els.out !== o) return;
            var hgt = group.hidden ? 0 : group.getBoundingClientRect().height;
            if (hgt === o.height) return;
            o.height = hgt;
            sizePicture();
        });
        o.sizer.observe(group);
    }

    function askOutput() { if (els && els.out) els.out.watch.frame(redrawOutput); }
    function redrawOutput() { drawOutput(false); }

    // The cards drawn again whole, each line on the one Source closed
    // before the next drawing. The first drawing leaves the foot and the
    // picture's height to renderPicked.
    function drawOutput(first) {
        var o = els && els.out;
        if (!o) return;
        if (o.src) o.src.close();
        var src = o.src = new Kit.Source();
        o.tray.textContent = "";
        o.lines = [];
        var pad = sec.pad;
        var on = !!pad && pad.OutputTabVisible === true && Kit.sentAll(pad, OUT_GATES);
        if (on) {
            [socdLine, kbmSocdLine, keepAwakeLine].forEach(function (make) {
                var line = make(src, pad);
                if (!line) return;
                o.tray.appendChild(line);
                o.lines.push(line);
            });
            UI.upgrade(o.tray);
        }
        o.group.hidden = !on;
        if (first) return;
        syncFoot();
        sizePicture();
    }

    function dropOutput() {
        var o = els && els.out;
        if (!o) return;
        if (o.src) o.src.close();
        o.watch.close();
        o.sizer.disconnect();
        els.out = null;
    }

    // An Extended slot's card (ExtendedConfigBar, PadPage.xaml 4423-4521),
    // in the row under the card's body (ButtonsSlotCardRow, Grid.Row 6,
    // 3523), while ShowExtendedCard holds (PadViewModel.Sections.cs 159). It
    // is a CardBorder 16 under the row above it (4423-4425): its title
    // (CardTitle) with Reset All docked at its end, 12 after the title and
    // enabled while Customize is checked (4427-4435), the Customize row
    // (4448-4456), and the rows Customize shows while it is checked
    // (4458-4520). Between the head and Customize, a WrapPanel 4 over and
    // under holds Controller Presets... and Clone Device 1:1 (4436-4446). The
    // box runs PadForge's handlers for them on the pad's page
    // (model/ExtendedCard.cs): the switch and the boxes' text are the card's
    // members, and a box's LostFocus and Enter and the buttons are its calls.
    // Clone's notices and confirm show as the pad's ConfirmDialog
    // (pad-shift.js), and Controller Presets... opens the dialog
    // pad-presets.js draws. Force Feedback binds the slot's config
    // (4516). OEM Name Override (4467-4475) is left out: it writes a label
    // in the registry of the PC that runs PadForge
    // (InputManager.Step5.VirtualDevices.cs 452-453 and 628-629), which a
    // host of the box never reads. The card sizes the picture again when
    // its height changes, as it carries OutputGroup_SizeChanged (4424,
    // PadPage.xaml.cs 2074-2077).
    var EXT_PAD = ["ShowExtendedCard", "ExtendedConfigBar"];
    // Each box's row (4461-4511): its x:Name, its label, the label's
    // tooltip, its width, its reset's Tag and whether it changes the
    // report the controller sends. The product string's box is
    // WPF-UI's TextBox 280 wide and 34 tall at the least (4463), the two
    // ids CardNumberBox at 78 (4478 and 4484) and the counts CardNumberBox
    // (240-249).
    var EXT_BOXES = [
        ["ExtendedProductStringBox", "Pad_ExtendedProductString", "Pad_ExtendedProductStringTooltip", "pm-ext-name", "ProductString"],
        ["ExtendedVidBox", "Pad_ExtendedVid", null, "pm-ext-number pm-ext-id", "VendorId"],
        ["ExtendedPidBox", "Pad_ExtendedPid", null, "pm-ext-number pm-ext-id", "ProductId"],
        ["RawStickCountBox", "Pad_ExtendedSticks", null, "pm-ext-number", "ThumbstickCount", true],
        ["ExtendedTriggerCountBox", "Pad_ExtendedTriggers", null, "pm-ext-number", "TriggerCount", true],
        ["RawPovCountBox", "Pad_ExtendedPOVs", null, "pm-ext-number", "PovCount", true],
        ["RawButtonCountBox", "Pad_ExtendedButtons", null, "pm-ext-number", "ButtonCount", true]
    ];

    function buildExtended(page) {
        var card = Kit.cardBorder();
        card.classList.add("pad-kit", "pm-ext-card");
        card.hidden = true;
        page.appendChild(card);
        var x = els.ext = { card: card, rows: null, src: null, watch: new Kit.Source(), height: -1, sizer: null };
        if (sec.pad) x.watch.watch(sec.pad, EXT_PAD.concat(["ExtendedConfig"]), askExtended);
        x.sizer = new ResizeObserver(function () {
            if (!els || els.ext !== x) return;
            var hgt = card.hidden ? 0 : card.getBoundingClientRect().height;
            if (hgt === x.height) return;
            x.height = hgt;
            sizePicture();
        });
        x.sizer.observe(card);
    }

    function askExtended() { if (els && els.ext) els.ext.watch.frame(redrawExtended); }
    function redrawExtended() { drawExtended(false); }

    // The card drawn again whole on one Source, closed before the next
    // drawing. The first drawing leaves the picture's height to
    // renderPicked.
    function drawExtended(first) {
        var x = els && els.ext;
        if (!x) return;
        if (x.src) x.src.close();
        var src = x.src = new Kit.Source();
        x.card.textContent = "";
        x.rows = null;
        var pad = sec.pad, bar = pad && pad.ExtendedConfigBar, cfg = pad && pad.ExtendedConfig;
        var on = !!pad && pad.ShowExtendedCard === true && !!bar && typeof bar === "object" && !!cfg && typeof cfg === "object";
        if (on) fillExtended(src, x, bar, cfg);
        x.card.hidden = !on;
        if (first) return;
        sizePicture();
    }

    function dropExtended() {
        var x = els && els.ext;
        if (!x) return;
        if (x.src) x.src.close();
        x.watch.close();
        x.sizer.disconnect();
        els.ext = null;
    }

    function fillExtended(src, x, bar, cfg) {
        // The head (4426-4435): a DockPanel 4 over the rows.
        var head = h("div", "card-head pm-ext-head");
        head.appendChild(h("span", "pm-ext-title", MW.Pad_ExtendedCard_Title));
        var resetAll = Kit.resetAllButton(src, bar, "ExtendedResetDefaults_Click", MW.Pad_ExtendedResetDefaultsTooltip);
        resetAll.classList.add("card-head-end");
        head.appendChild(resetAll);
        x.card.appendChild(head);
        // What is done to the slot as a whole (4436-4446): a WrapPanel 4
        // over and under. Controller Presets... (4438-4441), 8 before the
        // next button, runs ExtendedImportBtn_Click on the box, and Clone
        // Device 1:1 (4442-4445) ExtendedCloneBtn_Click.
        var whole = h("div", "pm-ext-whole");
        var presets = h("button", "ui-button pm-ext-import", MW.Pad_ExtendedImportFromDevice);
        presets.type = "button";
        presets.title = MW.Pad_ExtendedImportFromDeviceTooltip;
        whole.appendChild(Kit.commandButton(src, presets, bar, "ExtendedImportBtn_Click"));
        var clone = h("button", "ui-button pm-ext-clone", MW.Pad_ExtendedCloneDevice);
        clone.type = "button";
        clone.title = MW.Pad_ExtendedCloneDeviceTooltip;
        whole.appendChild(Kit.commandButton(src, clone, bar, "ExtendedCloneBtn_Click"));
        // What changes the report the controller sends is off on a preset
        // whose report PadForge lays out itself (PadViewModel.CanChangeReport):
        // the clone, the counts, the force feedback and their resets.
        var changing = [clone];
        x.card.appendChild(whole);
        // Customize (4448-4456): the label and the switch tipped alike.
        var customize = Kit.settingRow({ minHeight: 44 });
        customize.add(Kit.rowLabel("pm-ext-label", MW.Pad_ExtendedCustomize, MW.Pad_ExtendedCustomizeTooltip),
            Kit.switchCheck(src, bar, "ExtendedCustomizeChkIsChecked", MW.Pad_ExtendedCustomize, MW.Pad_ExtendedCustomizeTooltip),
            Kit.settingReset(src, bar, "ResetExtendedSetting_Click", MW.Pad_ExtendedCustomize, { tag: "Customize" }));
        x.card.appendChild(customize);
        // What Customize shows (4458-4520): the boxes, then Force Feedback,
        // whose switch binds the slot's config (4512-4519).
        var rows = x.rows = Kit.stack();
        EXT_BOXES.forEach(function (b) {
            var words = MW[b[1]];
            var row = Kit.settingRow({ minHeight: 44 }), box = extBox(src, bar, b[0], b[3], words);
            var reset = Kit.settingReset(src, bar, "ResetExtendedSetting_Click", words, { tag: b[4] });
            if (b[5]) changing.push(box, reset);
            row.add(Kit.rowLabel("pm-ext-label", words, b[2] ? MW[b[2]] : null), box, reset);
            rows.appendChild(row);
        });
        var ffb = Kit.settingRow({ minHeight: 44 });
        var force = Kit.switchCheck(src, cfg, "ForceFeedbackEnabled", MW.Pad_ExtendedForceFeedback, MW.Pad_ExtendedForceFeedbackTooltip);
        var forceReset = Kit.settingReset(src, bar, "ResetExtendedSetting_Click", MW.Pad_ExtendedForceFeedback, { tag: "ForceFeedbackEnabled" });
        changing.push(force, forceReset);
        ffb.add(Kit.rowLabel("pm-ext-label", MW.Pad_ExtendedForceFeedback, MW.Pad_ExtendedForceFeedbackTooltip), force, forceReset);
        rows.appendChild(ffb);
        x.card.appendChild(rows);
        function customized() {
            var on = bar.ExtendedCustomizeChkIsChecked === true;
            rows.hidden = !on;
            resetAll.setEnabled(on);
        }
        customized();
        src.watch(bar, "ExtendedCustomizeChkIsChecked", customized);
        function changeable() {
            var on = sec.pad.CanChangeReport === true;
            changing.forEach(function (el) { el.setEnabled(on); });
        }
        changeable();
        src.watch(sec.pad, "CanChangeReport", changeable);
        // The buttons follow the calls the box offers on the card.
        src.watch(bar, "$commands", askExtended);
        UI.upgrade(x.card);
    }

    // A MIDI slot's card (MidiConfigBar, PadPage.xaml 4538-4628), in the row
    // under the card's body (Grid.Row 6) while ShowMidiCard holds (4540): its
    // title (CardTitle) with Reset All docked at its end, 12 after the title
    // (4542-4553), the Channel row (4568-4575), and a More row
    // (Pad.Buttons.Midi.More, 4583-4626) whose hint names the five settings
    // it holds: CC Count, Start CC, Note Count, Start Note and Velocity
    // (4590-4625). Its boxes have no binding: the box runs PadForge's
    // handlers for them on the pad's page (model/MidiCard.cs), whose boxes'
    // text are the card's members, and a box's LostFocus and Enter and the
    // resets are its calls (extBox). The card sizes the picture again when
    // its height changes, as it carries OutputGroup_SizeChanged (4539).
    var MIDI_PAD = ["ShowMidiCard", "MidiConfigBar"];
    // Each box's row: its x:Name, its label, the label's tooltip and its
    // reset's Tag (4568-4625), every box CardNumberBox (240-249).
    var MIDI_MORE = [
        ["MidiCcCountBox", "Pad_MidiCCCount", "Pad_MidiCCCountTooltip", "CcCount"],
        ["MidiStartCcBox", "Pad_MidiStartCC", "Pad_MidiStartCCTooltip", "StartCc"],
        ["MidiNoteCountBox", "Pad_MidiNoteCount", "Pad_MidiNoteCountTooltip", "NoteCount"],
        ["MidiStartNoteBox", "Pad_MidiStartNote", "Pad_MidiStartNoteTooltip", "StartNote"],
        ["MidiVelocityBox", "Pad_MidiVelocity", "Pad_MidiVelocityTooltip", "Velocity"]
    ];

    function buildMidi(page) {
        var card = Kit.cardBorder();
        card.classList.add("pad-kit", "pm-ext-card", "pm-midi-card");
        card.hidden = true;
        page.appendChild(card);
        var x = els.midi = { card: card, src: null, watch: new Kit.Source(), height: -1, sizer: null };
        if (sec.pad) x.watch.watch(sec.pad, MIDI_PAD, askMidi);
        x.sizer = new ResizeObserver(function () {
            if (!els || els.midi !== x) return;
            var hgt = card.hidden ? 0 : card.getBoundingClientRect().height;
            if (hgt === x.height) return;
            x.height = hgt;
            sizePicture();
        });
        x.sizer.observe(card);
    }

    function askMidi() { if (els && els.midi) els.midi.watch.frame(function () { drawMidi(false); }); }

    function drawMidi(first) {
        var x = els && els.midi;
        if (!x) return;
        if (x.src) x.src.close();
        var src = x.src = new Kit.Source();
        x.card.textContent = "";
        var pad = sec.pad, bar = pad && pad.MidiConfigBar;
        var on = !!pad && pad.ShowMidiCard === true && !!bar && typeof bar === "object";
        if (on) fillMidi(src, x, bar);
        x.card.hidden = !on;
        if (first) return;
        sizePicture();
    }

    function dropMidi() {
        var x = els && els.midi;
        if (!x) return;
        if (x.src) x.src.close();
        x.watch.close();
        x.sizer.disconnect();
        els.midi = null;
    }

    function fillMidi(src, x, bar) {
        var head = h("div", "card-head pm-ext-head");
        head.appendChild(h("span", "pm-ext-title", MW.Pad_MidiOutput_Title));
        var resetAll = Kit.resetAllButton(src, bar, "ResetMidiAll_Click",
            Kit.format(MW.Pad_ResetSection_Format, [MW.Pad_MidiOutput_Title]));
        resetAll.classList.add("card-head-end");
        head.appendChild(resetAll);
        x.card.appendChild(head);
        function row(name, label, tip, tag) {
            var words = MW[label];
            var r = Kit.settingRow({ minHeight: 44 });
            r.add(Kit.rowLabel("pm-ext-label", words, MW[tip]),
                extBox(src, bar, name, "pm-ext-number", words),
                Kit.settingReset(src, bar, "ResetMidiSetting_Click", words, { tag: tag }));
            return r;
        }
        x.card.appendChild(row("MidiChannelBox", "Pad_MidiChannel", "Pad_MidiChannelTooltip", "Channel"));
        var hint = MIDI_MORE.map(function (b) { return MW[b[1]]; }).join(", ");
        var more = Kit.moreRow("Pad.Buttons.Midi.More", MW.Common_More, hint, true);
        MIDI_MORE.forEach(function (b) { more.body.appendChild(row(b[0], b[1], b[2], b[3])); });
        x.card.appendChild(more);
        src.watch(bar, "$commands", askMidi);
        UI.upgrade(x.card);
    }

    // One of the card's boxes: a TextBox with no binding, whose handlers
    // the XAML attaches to its LostFocus and its KeyDown (4464-4509). Its
    // text is the card's member, the box's x:Name and Text. Text typed
    // here goes to the box when the box loses the focus or takes Enter,
    // and the handler runs after it, on each loss of the focus, typed or
    // not, as WPF raises LostFocus. The text the box holds shows whenever
    // it changes, as the card's lines set the box's Text.
    function extBox(src, bar, name, cls, words) {
        var prop = name + "Text";
        var input = Kit.keyboardRing(src, h("input", "text-box " + cls));
        var put = Kit.textSelection(src, input);
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("data-number", "");
        input.setAttribute("aria-label", words);
        var dirty = false;
        function shown(t) {
            put(t == null ? "" : String(t), false);
            dirty = false;
        }
        shown(bar[prop]);
        function typed() {
            if (!dirty) return;
            dirty = false;
            src.set(bar, prop, input.value);
        }
        input.addEventListener("input", function () { dirty = true; });
        input.addEventListener("blur", function () {
            typed();
            if (src.has(bar, "LostFocus")) src.invoke(bar, "LostFocus", { box: name });
        });
        input.addEventListener("keydown", function (e) {
            if (e.key !== "Enter") return;
            typed();
            if (src.has(bar, "KeyDown")) src.invoke(bar, "KeyDown", { box: name, key: "Enter" });
        });
        src.watch(bar, prop, shown);
        input.setEnabled = function (on) { input.disabled = !on; };
        return input;
    }

    // FoldedSlotCardHeight (PadPage.xaml.cs 1800-1822), its Extended branch:
    // the card with its margins, less what Customize shows while it shows.
    // Nothing while the card is hidden or not laid out.
    function foldedSlotCardHeight() {
        var x = els && els.ext;
        if (!x || x.card.hidden || !x.card.getClientRects().length) return 0;
        var cs = getComputedStyle(x.card);
        var card = x.card.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
        if (x.rows && !x.rows.hidden) card -= x.rows.getBoundingClientRect().height;
        return Math.max(0, card);
    }

    // FoldedOutputHeight (PadPage.xaml.cs 1785-1798): the group with its
    // list's 1 under it, here the body's hairline, less what each open card
    // shows under its line (ExpandSite, ControllerIcons.xaml 926-928), and
    // the slot's own card folded (foldedSlotCardHeight). While the group is
    // hidden or not laid out, the slot's card alone, or not a number with
    // none.
    function foldedOutputHeight() {
        var own = foldedSlotCardHeight();
        var o = els && els.out;
        if (!o || o.group.hidden || !o.group.getClientRects().length) return own > 0 ? own : NaN;
        var body = o.group.parentNode;
        var height = o.group.getBoundingClientRect().height + (parseFloat(getComputedStyle(body).borderBottomWidth) || 0);
        o.lines.forEach(function (line) {
            if (line.hidden || !line.classList.contains("expanded")) return;
            var site = line.querySelector(":scope > .fold-body");
            if (site) height -= site.getBoundingClientRect().height;
        });
        return Math.max(0, height) + own;
    }

    // Whether the box has sent every one of members on obj. Where it has
    // not, the cards are drawn again when one arrives.
    function awaitMembers(src, obj, members) {
        var missing = members.filter(function (m) { return !Kit.sent(obj, m); });
        if (missing.length) src.watch(obj, missing, askOutput);
        return !missing.length;
    }

    // A ComboBox over a list the box sends (ItemsSource): each item by the
    // words its DisplayMemberPath or ItemTemplate shows, the pick by its
    // SelectedValuePath. Where the template adds a line under a name in the
    // open list, the line goes on the item's option as data-description,
    // which the shared ComboBox draws only on a select with
    // data-pick-template. A pick writes the item's own value, and the box's
    // value shows again once it has answered. A value no item has picks
    // none, as WPF's ComboBox picks none. search is the text TextSearch
    // reads from each item where it is not the words shown. o: { list,
    // value, text, describe, search, minWidth, cls, tip, label }, label the
    // words beside it, which name it for a screen reader
    // (AccessibleNames.cs, NameInput). Without them its tooltip does.
    function listPicker(src, obj, prop, o) {
        var s = h("select", o.cls || null);
        s.setAttribute("data-ui", "ComboBox");
        if (o.minWidth) s.style.minWidth = o.minWidth + "px";
        if (o.label) s.setAttribute("aria-label", o.label);
        if (o.tip) s.setAttribute("data-tip", o.tip);
        function items() { return arr(obj[o.list]).filter(function (it) { return !!it && typeof it === "object"; }); }
        function fill() {
            s.textContent = "";
            items().forEach(function (it) {
                var opt = h("option", null, it[o.text] == null ? "" : String(it[o.text]));
                opt.value = it[o.value] == null ? "" : String(it[o.value]);
                if (o.describe && it[o.describe]) opt.setAttribute("data-description", String(it[o.describe]));
                if (o.search != null) opt.setAttribute("data-search-text", o.search);
                s.appendChild(opt);
            });
            chooseValue(s, obj[prop]);
        }
        fill();
        s.addEventListener("change", function () {
            var it = items().filter(function (x) { return String(x[o.value]) === s.value; })[0];
            if (!it) return;
            src.set(obj, prop, it[o.value]);
            src.settle(obj, prop, function (now) { chooseValue(s, now); });
        });
        src.watch(obj, prop, function (v) { chooseValue(s, v); });
        src.watch(obj, o.list, fill);
        return s;
    }

    // A row of a card's settings: a horizontal StackPanel 6 under the row
    // before it, its parts at their middles.
    function outRow(parts) {
        var row = h("div", "pm-outrow");
        parts.forEach(function (p) { row.appendChild(p); });
        return row;
    }

    // A setting's name in the cards' label column, 140 wide.
    function outLabel(words, tip) {
        var t = h("span", "pm-outlabel", words);
        if (tip) t.title = tip;
        return t;
    }

    // ResetButton (PadPage.xaml 277-290) 8 after what it resets.
    function outReset(src, obj, command, tip) {
        var b = Kit.resetButton(src, obj, command, tip);
        b.classList.add("pm-outreset");
        return b;
    }

    // A line's value while it is closed (Summary).
    function summaryOf(src, line, obj, prop) {
        function words(v) { line.setSummary(v == null ? "" : String(v)); }
        words(obj[prop]);
        src.watch(obj, prop, words);
    }

    // The SOCD card's settings (4662-4784, 4804-4892): the mode, then the
    // pairs, each with its remove button, and Add Pair under them. The
    // pairs stand on one line however many there are: their WrapPanel lies
    // in a horizontal StackPanel, which gives it no end to wrap at (WPF's
    // StackPanel measures its parts with an endless width), and the row
    // is cut where the card's settings end. The pairs are drawn again whole
    // when the list changes, each drawing with its own Source. o: the
    // card's words, members and commands, and pair(src, item), a pair's
    // two halves or null.
    function socdBody(src, body, obj, o) {
        body.appendChild(outRow([
            outLabel(MW.Pad_Socd_Mode_Label, o.modeTip),
            listPicker(src, obj, "SocdMode", {
                list: o.modes, value: "Value", text: "Name", describe: "Description", search: SOCD_SEARCH,
                minWidth: 170, tip: o.modeTip, label: MW.Pad_Socd_Mode_Label
            }),
            outReset(src, obj, o.resetMode, MW.Pad_Socd_ResetMode_Tooltip)
        ]));

        // The pairs' label stands at the middle of the first pair's
        // pickers, in a band as tall as a picker (34).
        var row = h("div", "pm-pairsrow");
        var band = h("div", "pm-pairsband");
        var label = h("span", null, o.pairsLabel);
        label.title = o.pairsTip;
        band.appendChild(label);
        row.appendChild(band);
        var col = h("div", "pm-pairs");
        var wrap = h("div", "pm-pairwrap");
        col.appendChild(wrap);
        // Add Pair: the plain button at the left, 10 by 4 inside, E710 at
        // 12 and 6 before the words. Add24 at 16 inks E710's 12 with 2 to
        // spare at each side.
        var add = h("button", "ui-button pm-addpair");
        add.type = "button";
        add.title = o.addTip;
        var plus = h("i");
        plus.setAttribute("data-ui", "SymbolIcon");
        plus.setAttribute("data-symbol", "Add24");
        plus.setAttribute("data-size", "16");
        add.appendChild(plus);
        add.appendChild(h("span", null, o.addWords));
        col.appendChild(Kit.commandButton(src, add, obj, o.add));
        row.appendChild(col);
        body.appendChild(row);

        var inner = null;
        function draw() {
            if (inner) inner.close();
            inner = new Kit.Source();
            wrap.textContent = "";
            arr(obj.SocdPairItems).forEach(function (item) {
                if (!item || typeof item !== "object" || item.$id === undefined) return;
                var halves = o.pair(inner, item);
                if (!halves) return;
                var pair = h("div", "pm-pair");
                pair.appendChild(halves);
                pair.appendChild(removePair(inner, obj, o.remove, item, o.removeTip));
                wrap.appendChild(pair);
            });
            // The first drawing is upgraded with the tray.
            if (wrap.isConnected) UI.upgrade(wrap);
        }
        draw();
        src.watch(obj, "SocdPairItems", function () { src.frame(draw); });
        src.offs.push(function () { if (inner) inner.close(); });
    }

    // A pair's remove button (4761-4770, 4869-4878): EmberIconButtonHot
    // (App.xaml 666-706, 798-800), 2 after the pair's second half, E74D in
    // the tertiary text at the button's 14 (wpfui Button.xaml 34). Delete24
    // stands in at the size where its ink fits E74D's by the lesser ratio,
    // as the lines' glyphs do: E74D inks 0.812 by 1.0 of its em in Segoe
    // MDL2 Assets and Delete24 0.83 by 0.852 of its box, measured on pixels
    // drawn at 400, so 14 by 0.812 / 0.83 is 13.7, and the trash can stands
    // 2.3 shorter than PadForge's. Its name for a screen reader is its
    // tooltip.
    var REMOVE_SIZE = 13.7;
    function removePair(src, owner, command, item, tip) {
        var b = h("button", "ui-button icon icon-hot pm-pairremove");
        b.type = "button";
        b.title = tip;
        b.setAttribute("aria-label", tip);
        var glyph = h("i", "pm-pairremove-glyph");
        glyph.setAttribute("data-ui", "SymbolIcon");
        glyph.setAttribute("data-symbol", "Delete24");
        glyph.setAttribute("data-size", String(REMOVE_SIZE));
        b.appendChild(glyph);
        return Kit.commandButton(src, b, owner, command, item);
    }

    // A gamepad slot's pair (SlotSocdPairItem, PadViewModel.cs 8360-8456):
    // two pickers of the slot's button targets, MinWidth 72, a slash
    // between them in the tertiary text 3 from each, or on a pair of raw
    // indices (IsExtended) two TextBoxes 48 wide, padded 2 by 1, that
    // write when they lose the focus. Null until the box has sent what the
    // pair binds.
    function gamepadPair(src, item) {
        if (!Kit.sent(item, "IsExtended")) return null;
        var halves;
        if (item.IsExtended === true) {
            if (!Kit.sentAll(item, ["IndexA", "IndexB"])) return null;
            halves = h("div", "pm-pairhalves pm-raw");
            halves.appendChild(Kit.valueEdit(src, item, "IndexA", { int: true, box: "text-box", cls: "pm-pairindex", tip: MW.Pad_Socd_IndexA_Tooltip }));
            halves.appendChild(h("span", "pm-pairslash", "/"));
            halves.appendChild(Kit.valueEdit(src, item, "IndexB", { int: true, box: "text-box", cls: "pm-pairindex", tip: MW.Pad_Socd_IndexB_Tooltip }));
            return halves;
        }
        if (!Kit.sentAll(item, ["TargetA", "TargetB", "ButtonOptions"])) return null;
        halves = h("div", "pm-pairhalves");
        halves.appendChild(listPicker(src, item, "TargetA", { list: "ButtonOptions", value: "Value", text: "Display", minWidth: 72, tip: MW.Pad_Socd_ButtonA_Tooltip }));
        halves.appendChild(h("span", "pm-pairslash", "/"));
        halves.appendChild(listPicker(src, item, "TargetB", { list: "ButtonOptions", value: "Value", text: "Display", minWidth: 72, tip: MW.Pad_Socd_ButtonB_Tooltip }));
        return halves;
    }

    // A Keyboard + Mouse slot's pair (SocdPairItem, KbmSlotConfig.cs
    // 78-114): two pickers of the keys, by Vk and Label, MinWidth 72.
    function keyPair(src, item) {
        if (!Kit.sentAll(item, ["VkA", "VkB", "KeyOptions"])) return null;
        var halves = h("div", "pm-pairhalves");
        halves.appendChild(listPicker(src, item, "VkA", { list: "KeyOptions", value: "Vk", text: "Label", minWidth: 72, tip: MW.Pad_Kbm_Socd_KeyA_Tooltip }));
        halves.appendChild(h("span", "pm-pairslash", "/"));
        halves.appendChild(listPicker(src, item, "VkB", { list: "KeyOptions", value: "Vk", text: "Label", minWidth: 72, tip: MW.Pad_Kbm_Socd_KeyB_Tooltip }));
        return halves;
    }

    // The SOCD card (4651-4785) on the pad, shown on an Xbox, PlayStation,
    // Nintendo or Extended slot (SocdCardVisible, PadViewModel.cs
    // 7924-7928). Its value while closed is the mode's name (SocdSummary,
    // Sections.cs 770-780).
    function socdLine(src, pad) {
        if (pad.SocdCardVisible !== true || !awaitMembers(src, pad, SOCD_MEMBERS)) return null;
        var line = Kit.foldCard(src, {
            key: "Pad.Output.Socd", header: MW.Pad_Socd_FoldTitle, hint: MW.Pad_Socd_FoldHint,
            description: MW.Pad_Socd_Card_Desc, symbol: SOCD_ICON, size: SOCD_SIZE,
            action: Kit.resetAllButton(src, pad, "ResetSocdCardCommand", MW.Pad_Socd_ResetCard_Tooltip)
        });
        summaryOf(src, line, pad, "SocdSummary");
        socdBody(src, line.body, pad, {
            modeTip: MW.Pad_Socd_Mode_Tooltip, modes: "AvailableSlotSocdModes", resetMode: "ResetSocdModeCommand",
            pairsLabel: MW.Pad_Socd_Pairs_Label, pairsTip: MW.Pad_Socd_Pairs_Tooltip, pair: gamepadPair,
            remove: "RemoveSocdPairCommand", removeTip: MW.Pad_Socd_RemovePair_Tooltip,
            add: "AddSocdPairCommand", addWords: MW.Pad_Socd_AddPair, addTip: MW.Pad_Socd_AddPair_Tooltip
        });
        return line;
    }

    // Its twin (4793-4893) on the pad's KbmConfig, shown on a Keyboard +
    // Mouse slot whose keyboard half is on (KbmSocdEditorVisible,
    // PadViewModel.cs 7940-7942).
    function kbmSocdLine(src, pad) {
        if (pad.KbmSocdEditorVisible !== true || !awaitMembers(src, pad, ["KbmConfig"])) return null;
        var cfg = pad.KbmConfig;
        if (!cfg || typeof cfg !== "object" || cfg.$id === undefined) return null;
        if (!awaitMembers(src, cfg, KBM_SOCD_MEMBERS)) return null;
        src.watch(cfg, "$commands", askOutput);
        var line = Kit.foldCard(src, {
            key: "Pad.Output.KbmSocd", header: MW.Pad_Socd_FoldTitle, hint: MW.Pad_Kbm_Socd_FoldHint,
            description: MW.Pad_Kbm_Socd_Card_Desc, symbol: SOCD_ICON, size: SOCD_SIZE,
            action: Kit.resetAllButton(src, cfg, "ResetSocdCommand", MW.Pad_Socd_ResetCard_Tooltip)
        });
        summaryOf(src, line, cfg, "SocdSummary");
        socdBody(src, line.body, cfg, {
            modeTip: MW.Pad_Kbm_Socd_Tooltip, modes: "AvailableSocdModes", resetMode: "ResetSocdModeCommand",
            pairsLabel: MW.Pad_Kbm_Socd_Pairs_Label, pairsTip: MW.Pad_Kbm_Socd_Pairs_Tooltip, pair: keyPair,
            remove: "RemoveSocdPairCommand", removeTip: MW.Pad_Kbm_Socd_RemovePair_Tooltip,
            add: "AddSocdPairCommand", addWords: MW.Pad_Kbm_Socd_AddPair, addTip: MW.Pad_Kbm_Socd_AddPair_Tooltip
        });
        return line;
    }

    // Keep Controller Awake (4906-4974), shown on an Xbox or PlayStation
    // slot (KeepAwakeCardVisible, PadViewModel.cs 7972-7974). Its icon is
    // ember while the hold is on (IsOn), and its own switch with that
    // switch's reset stands at the line's end. Under the line: Add Motion,
    // the held axis, and the deflection from 1 to 90 by the page's
    // DzSlider (PadPage.xaml 51-58), 160 wide with its ticks 1 apart, the
    // App's DzValueEdit and its percent (App.xaml 1393-1442).
    function keepAwakeLine(src, pad) {
        if (pad.KeepAwakeCardVisible !== true || !awaitMembers(src, pad, AWAKE_MEMBERS)) return null;
        var sw = h("span", "pm-lineswitch");
        sw.appendChild(Kit.switchCheck(src, pad, "KeepAwakeEnabled", MW.Pad_KeepAwake_Enable));
        sw.appendChild(Kit.resetButton(src, pad, "ResetKeepAwakeEnabledCommand", MW.Pad_KeepAwake_Reset_Enable));
        var line = Kit.foldCard(src, {
            key: "Pad.Output.KeepAwake", header: MW.Pad_KeepAwake_Card_Header, hint: MW.Pad_KeepAwake_FoldHint,
            description: MW.Pad_KeepAwake_Card_Desc, symbol: AWAKE_ICON, size: AWAKE_SIZE,
            action: Kit.resetAllButton(src, pad, "ResetKeepAwakeCardCommand", MW.Pad_KeepAwake_ResetCard_Tooltip),
            sw: sw
        });
        function lit(v) { line.setOn(v === true); }
        lit(pad.KeepAwakeEnabled);
        src.watch(pad, "KeepAwakeEnabled", lit);
        var body = line.body;
        body.appendChild(outRow([
            outLabel(MW.Pad_KeepAwake_Motion, MW.Pad_KeepAwake_Motion_Tooltip),
            Kit.switchCheck(src, pad, "KeepAwakeMotion", MW.Pad_KeepAwake_Motion, MW.Pad_KeepAwake_Motion_Tooltip),
            outReset(src, pad, "ResetKeepAwakeMotionCommand", MW.Pad_KeepAwake_Reset_Motion)
        ]));
        body.appendChild(outRow([
            outLabel(MW.Pad_KeepAwake_Axis_Label, MW.Pad_KeepAwake_Axis_Tooltip),
            listPicker(src, pad, "KeepAwakeAxis", {
                list: "AvailableKeepAwakeAxes", value: "Value", text: "Display", minWidth: 170, cls: "pm-plainpicker",
                tip: MW.Pad_KeepAwake_Axis_Tooltip, label: MW.Pad_KeepAwake_Axis_Label
            }),
            outReset(src, pad, "ResetKeepAwakeAxisCommand", MW.Pad_KeepAwake_Reset_Axis)
        ]));
        body.appendChild(outRow([
            outLabel(MW.Pad_KeepAwake_Deflection_Label, MW.Pad_KeepAwake_Deflection_Tooltip),
            Kit.uiSlider(src, pad, "KeepAwakeDeflection", { min: 1, max: 90, tick: 1, snap: true, int: true, cls: "pm-awakeslider", label: MW.Pad_KeepAwake_Deflection_Label }),
            Kit.valueEdit(src, pad, "KeepAwakeDeflection", { int: true, box: "dz-value-edit", label: MW.Pad_KeepAwake_Deflection_Label }),
            h("span", "dz-percent", "%"),
            Kit.resetButton(src, pad, "ResetKeepAwakeDeflectionCommand", MW.Pad_KeepAwake_Reset_Deflection)
        ]));
        return line;
    }

    // LetGoOfThePick (PadPage.xaml.cs 397-409): under the picture, not
    // while Map All runs, with a row picked. A lone recording is canceled
    // first, as the line's Stop cancels it.
    function letGo() {
        if (!sec || !sec.pad || isList() || sec.pad.IsMapAllActive === true) return;
        if (!rowOfTarget(sec.pad, sec.st.picked)) return;
        var recording = sec.pad.CurrentRecordingTarget;
        if (isText(recording)) run(sec.pad, "ControllerElementRecordRequested", recording);
        pick(null);
    }

    // EscapeBelongsToTheBox (425-428): a box typed into keeps its Escape.
    function typesText(el) {
        if (!el || el.nodeType !== 1) return false;
        if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
        return el.tagName === "INPUT" && /^(text|search|number|password|email|url|tel)$/i.test(el.type);
    }

    // PadPage_KeyDown (416-424): Escape on the page lets go of the picked
    // control, not while a control records or Map All runs, not by the key
    // that was recorded, which can still be held (shell/recording.js), and
    // not from a box typed into. An Escape a control took first is its own.
    function onPageKey(e) {
        if (e.key !== "Escape" || e.defaultPrevented || !sec || !sec.pad) return;
        var t = e.target;
        if (t !== document.body && !(t && t.closest && t.closest(".pad-page"))) return;
        if (typesText(t)) return;
        if (isList() || !rowOfTarget(sec.pad, sec.st.picked)) return;
        if (global.BoxRecording.isInput(e) || sec.pad.IsMapAllActive === true || isText(sec.pad.CurrentRecordingTarget)) return;
        pick(null);
        e.preventDefault();
    }

    // The box's state

    function bm() { return global.padforge && global.padforge.model; }
    function arr(v) { return Array.isArray(v) ? v : []; }

    // Whether the box offers a command on obj: the box lists the commands
    // an object answers in its "$commands".
    function offers(obj, command) { return !!obj && arr(obj.$commands).indexOf(command) >= 0; }

    function run(obj, command, arg) {
        var m = bm();
        if (m && offers(obj, command)) m.invoke(obj, command, arg);
    }

    function write(obj, prop, value) {
        var m = bm();
        if (m && obj && obj.$id !== undefined) m.set(obj, prop, value);
    }

    function hear(obj, prop, fn, into) {
        var m = bm();
        if (m && obj && obj.$id !== undefined) into.push(m.on(obj, prop, fn));
    }

    function stop(list) {
        while (list.length) {
            try { list.pop()(); } catch (e) { if (global.console) console.error(e); }
        }
    }

    var EMPTY_GUID = "00000000-0000-0000-0000-000000000000";

    // VirtualControllerType and MappingCategory in their order, for a box
    // that sends an enum as its number.
    var TYPES = ["Xbox", "PlayStation", "Extended", "Midi", "KeyboardMouse", "Nintendo", "Vr"];
    var CATEGORIES = ["Buttons", "DPad", "Triggers", "LeftStick", "RightStick", "Touchpad", "Motion"];

    // The slot's type: the pad's OutputType, or none before the box has
    // sent it.
    function typeOf(pad) {
        var t = pad && pad.OutputType;
        if (typeof t === "number") return TYPES[t] || "";
        return typeof t === "string" ? t : "";
    }

    function categoryOf(row) {
        var c = row.Category;
        return typeof c === "number" ? CATEGORIES[c] || "" : typeof c === "string" ? c : "";
    }

    // The band's name by the category's place in MappingCategory (the
    // IndexTextConverter's list, PadPage.xaml 3996-4005).
    var CATEGORY_WORDS = [MW.Preview_Buttons, MW.Preview_DPad, MW.Pad_Triggers, MW.Menu_Host_LeftStick,
        MW.Menu_Host_RightStick, MW.Pad_Touchpad, MW.Pad_Band_Motion];

    // HasGamepadRows (PadViewModel.Sections.cs 638-641): every type but
    // Keyboard + Mouse, MIDI, VR, Extended and Nintendo has the gamepad's
    // rows, and its list stands in groups (ListIsGrouped, 646).
    function hasGamepadRows(type) {
        return !!type && ["KeyboardMouse", "Midi", "Vr", "Extended", "Nintendo"].indexOf(type) < 0;
    }

    // RowMatchesSearch (PadViewModel.cs 1656-1666): the output's name or its
    // chosen input's name holds the text, in any case.
    function rowMatchesSearch(r, search) {
        if (!search) return true;
        var s = search.toLowerCase();
        if (typeof r.TargetLabel === "string" && r.TargetLabel.toLowerCase().indexOf(s) >= 0) return true;
        var sel = r.SelectedInput;
        return !!sel && typeof sel.DisplayName === "string" && sel.DisplayName.toLowerCase().indexOf(s) >= 0;
    }

    // KbmSurfaceOf (PadViewModel.cs 3510-3520) and the scope's part of
    // RowMatchesSurface (1617-1636). The slot's surface mode and what its
    // keyboard and mouse can send are the box's to apply, and it names the
    // rows they leave out (KbmRows.cs, rowIsLeftOut).
    function kbmSurfaceOf(name) {
        if (typeof name !== "string" || !name) return null;
        if (name.indexOf("KbmKey") === 0) return "Keyboard";
        if (name.indexOf("KbmMBtn") === 0 || name.indexOf("KbmMouse") === 0 || name.indexOf("KbmScroll") === 0) return "Mouse";
        return null;
    }

    function rowMatchesScope(r, scope) {
        var kind = kbmSurfaceOf(r.TargetSettingName);
        if (!kind) return true;
        if (scope === "Keyboard") return kind === "Keyboard";
        if (scope === "Mouse") return kind === "Mouse";
        return true;
    }

    function rowIsLeftOut(pad, r) {
        return arr(pad.KbmRowsLeftOut).indexOf(r.TargetSettingName) >= 0;
    }

    // The picked control (PadViewModel.Sections.cs 265-627)

    function lower(v) { return typeof v === "string" ? v.toLowerCase() : null; }
    function controlOf(m) { return m.Control == null ? null : m.Control; }

    // RowOfTarget (596-606): the row a target names, by its own name or by
    // its opposite direction's, in any case.
    function rowOfTarget(pad, target) {
        var t = lower(target);
        if (!pad || !t) return null;
        var rows = arr(pad.Mappings);
        for (var i = 0; i < rows.length; i++) {
            var m = rows[i];
            if (m && (lower(m.TargetSettingName) === t || lower(m.NegSettingName) === t)) return m;
        }
        return null;
    }

    // IsFamilyCategory (612-613): a stick's two axes and the D-pad's four
    // directions are one control on the picture.
    function isFamilyCategory(cat) { return cat === "DPad" || cat === "LeftStick" || cat === "RightStick"; }

    // FamilyOf (506-516): the control a row is part of, by its category, or
    // for a stick's click by its stick. Null for a row that is a control by
    // itself.
    function familyOf(m) {
        if (!m) return null;
        var cat = categoryOf(m);
        if (isFamilyCategory(cat)) return cat;
        var name = m.Role != null ? m.Role : m.TargetSettingName;
        if (name === "LeftThumbButton" || name === "VrLStickClick") return "LeftStick";
        if (name === "RightThumbButton" || name === "VrRStickClick") return "RightStick";
        return null;
    }

    // SameControl (496-498).
    function sameControl(a, b) {
        var family = familyOf(a);
        return family !== null && familyOf(b) === family && controlOf(a) === controlOf(b);
    }

    // RowMatchesPick (621-627): the picked row, or a row of the picked
    // row's control.
    function rowMatchesPick(m, target, family, control) {
        if (!m || !target) return false;
        if (lower(m.TargetSettingName) === lower(target)) return true;
        return family !== null && familyOf(m) === family && controlOf(m) === control;
    }

    // The bar's rows (PickedRowsView, IsBarRow and BarOrder, 522-592): the
    // picked control's own rows in the list's order, then a row that joins
    // it from another group, as a stick's click joins its axes, without the
    // rows a Keyboard + Mouse slot leaves out (IsBarRow 573).
    function barRows(pad, picked) {
        if (!picked) return [];
        var target = picked.TargetSettingName, family = familyOf(picked), control = controlOf(picked);
        var own = [], joins = [];
        arr(pad.Mappings).forEach(function (m) {
            if (!m || rowIsLeftOut(pad, m) || !rowMatchesPick(m, target, family, control)) return;
            (!isFamilyCategory(categoryOf(m)) && familyOf(m) !== null ? joins : own).push(m);
        });
        return own.concat(joins);
    }

    // PickedName (324-339): a stick and the D-pad by the list's group's
    // name, whichever of their rows was picked. A control of a slot with
    // several to a category, a keyboard and mouse slot's, and every
    // one-row control by the row's name for the bar.
    function pickedName(type, row) {
        if (!row) return "";
        var own = typeof row.BarLabel === "string" ? row.BarLabel : "";
        if (row.Control != null || type === "KeyboardMouse") return own;
        var family = familyOf(row);
        return family === "DPad" ? MW.Preview_DPad
            : family === "LeftStick" ? MW.Menu_Host_LeftStick
                : family === "RightStick" ? MW.Menu_Host_RightStick : own;
    }

    // MappingSetMigrator.PressureTargets and IsPressureTarget
    // (PadForge.Engine/Data/MappingSetMigrator.cs 66-87): a DualShock 3's
    // ten pressure rows, a name matched exactly.
    var PRESSURE_TARGETS = ["PressureButtonA", "PressureButtonB", "PressureButtonX", "PressureButtonY",
        "PressureLeftShoulder", "PressureRightShoulder",
        "PressureDPadUp", "PressureDPadDown", "PressureDPadLeft", "PressureDPadRight"];

    // KindOf (356-398): what kind of control a row is an output of, in the
    // words of the bar's small line.
    function kindOf(type, row) {
        if (!row) return "";
        var target = typeof row.TargetSettingName === "string" ? row.TargetSettingName : "";
        if (type === "KeyboardMouse") {
            if (target.indexOf("KbmKey") === 0) return MW.Pad_Kind_Key;
            if (target.indexOf("KbmMBtn") === 0) return MW.Pad_Kind_MouseButton;
            if (target.indexOf("KbmScroll") === 0) return MW.Pad_Kind_ScrollWheel;
            if (target.indexOf("KbmMouse") === 0) return MW.Pad_Kind_MouseMovement;
            return "";
        }
        if (type === "Midi") {
            if (row.PictureName != null) return typeof row.TargetLabel === "string" ? row.TargetLabel : "";
            return target.indexOf("MidiCC") === 0 ? MW.Pad_Kind_ControlChange : "";
        }
        if (type === "Vr") return vrKindOf(target);
        var family = familyOf(row);
        if (family === "DPad") return MW.Pad_Kind_DPad;
        if (family === "LeftStick" || family === "RightStick") return MW.Pad_Kind_Stick;
        var cat = categoryOf(row);
        if (cat === "Triggers") return PRESSURE_TARGETS.indexOf(target) >= 0 ? "" : MW.Pad_Kind_Trigger;
        if (cat === "Touchpad") return MW.Pad_Kind_Touchpad;
        if (cat === "Motion") return MW.Pad_Kind_Motion;
        switch (row.Role != null ? row.Role : target) {
            case "ButtonA": case "ButtonB": case "ButtonX": case "ButtonY": return MW.Pad_Kind_FaceButton;
            case "LeftShoulder": case "RightShoulder": return MW.Pad_Kind_ShoulderButton;
            case "ButtonBack": case "ButtonStart": case "ButtonGuide": case "ButtonShare": case "ButtonMute":
            case "ButtonC": case "ButtonQuickAccess": return MW.Pad_Kind_SystemButton;
            case "LeftTrigger": case "RightTrigger": return MW.Pad_Kind_Trigger;
            case "TouchpadClick": case "LeftTouchpadClick": case "RightTouchpadClick": return MW.Pad_Kind_Touchpad;
            default: return MW.Pad_Kind_Button;
        }
    }

    // VrKindOf (403-416): a VR control's kind and the hand it is in.
    function vrKindOf(target) {
        if (target.length < 4 || target.indexOf("Vr") !== 0) return "";
        var part = target.substring(3), kind;
        if (part === "A" || part === "B" || part === "System" || part === "GripClick" || part === "TriggerClick") kind = MW.Pad_Kind_Button;
        else if (part === "ATouch" || part === "BTouch") kind = MW.Pad_Kind_TouchSensor;
        else if (part === "Trigger" || part === "Grip") kind = MW.Pad_Kind_AnalogPull;
        else kind = part.indexOf("Stick") === 0 ? MW.Pad_Kind_Stick : "";
        if (!kind) return "";
        return S.format(target.charAt(2) === "L" ? MW.Pad_Kind_LeftHand_Format : MW.Pad_Kind_RightHand_Format, kind);
    }

    // PictureHintText (457-462): how to map a control, in the words of what
    // the slot's picture holds.
    function pictureHintText(type) {
        return type === "KeyboardMouse" ? MW.Pad_PictureHint_Kbm : type === "Midi" ? MW.Pad_PictureHint_Midi : MW.Pad_PictureHint;
    }

    // ShowPickedValue (426) and ShowRowValue (PadViewModel.List.cs 362): a
    // row's live value shows in the list, and under the picture on every
    // slot but a Keyboard + Mouse or a MIDI slot.
    function showRowValue() {
        return isList() || (sec.type !== "KeyboardMouse" && sec.type !== "Midi");
    }

    // IsPlainOneSource (PadPage.xaml.cs 1856-1861): one source read through
    // its own input with nothing under it, when the bar is at its least.
    function isPlainOneSource(row) {
        return !!row && arr(row.ExtraSources).length === 0 && row.IsPrimaryDirect === true
            && row.IsDeadZoneApplicable !== true && row.ShouldShowCustomExpression !== true && row.IsMotionAxisRow !== true
            && row.IsInvertOutputApplicable !== true && row.IsGyroSource !== true && row.IsGyroLeanSource !== true
            && row.IsParamAccelApplicable !== true && row.IsShapingShown !== true && row.IsMouseCursorSource !== true && row.IsIrPointerSource !== true
            && row.IsMouseMotionSource !== true && row.ShouldShowEmptyDirectionHint !== true;
    }

    // HexToBrushConverter, the section kit's (pad-kit.js).
    var hexToCss = Kit.hexToCss;

    var measurer = null;
    function textWidth(text, font) {
        if (!measurer) measurer = document.createElement("canvas").getContext("2d");
        measurer.font = font;
        return Math.ceil(measurer.measureText(text || "").width);
    }

    function svgEl(tag, attrs) {
        var e = document.createElementNS(NS, tag);
        Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
        return e;
    }

    // A Path with a Width and Height of its own and no stretch: the geometry
    // at its own coordinates in a box that size, stroked round in the text's
    // color.
    function pathIcon(d, w, ht, stroke) {
        var s = svgEl("svg", { width: w, height: ht, viewBox: "0 0 " + w + " " + ht, "aria-hidden": "true", focusable: "false" });
        s.appendChild(svgEl("path", {
            d: d, fill: "none", stroke: "currentColor", "stroke-width": stroke,
            "stroke-linecap": "round", "stroke-linejoin": "round"
        }));
        return s;
    }

    // The chip's flame: LivenessFlameBase (App.xaml 274-283), 9 wide and 11
    // tall with the shape stretched uniformly inside its 1.1 outline. The
    // shell draws it in an 11 square, so the sides come off its view box.
    function chipFlame(lit) {
        var f = Icons.flame(11, lit ? "lit" : "cold", 1.1);
        var vb = f.getAttribute("viewBox").split(" ").map(Number);
        var w = vb[2] * 9 / 11;
        vb[0] += (vb[2] - w) / 2;
        vb[2] = w;
        f.setAttribute("viewBox", vb.join(" "));
        f.setAttribute("width", 9);
        return f;
    }

    // LevelBar (Controls/LevelBar.cs): the fill from the start to the level,
    // or on a centered bar from the middle to the level.
    function setLevelBar(barEl, level, centered) {
        var at = Math.max(0, Math.min(1, +level || 0)) * 100;
        var start = centered ? Math.min(50, at) : 0;
        var width = centered ? Math.abs(at - 50) : at;
        var b = barEl.firstChild;
        b.style.left = start + "%";
        b.style.width = width + "%";
        b.hidden = width <= 0;
    }

    // What the page holds for each slot, by PadIndex, from one mount to the
    // next. PadForge starts each as written here: the picture
    // (PadViewModel.Sections.cs 139-145), All (PadViewModel.cs 1591-1612),
    // the sticks' groups folded (Sections.cs 663-666), nothing open or
    // picked (Sections.cs 272), the fold closed and the cells at their
    // start (PadViewModel.List.cs 266-289). refusalHidden is the page's
    // ClearRecordRefusal (Sections.cs 756-763): a pick or a recording that
    // starts takes the box's refusal off the line until the box sends
    // another.
    var held = {};

    function stateOf(pad) {
        var k = pad && pad.PadIndex != null ? pad.PadIndex : 0;
        return held[k] || (held[k] = {
            tab: 0, scope: "All", closed: { LeftStick: true, RightStick: true },
            room: 0, sentRoom: -1, sentPad: null, offset: 0, open: null, picked: null, chipCycle: {},
            refusalHidden: false
        });
    }

    // The pickers' filter is the slot's, and pages/pad.js applies it
    // (padforge.pad.pickerFilter). The list's rows go by the same search
    // (RowMatchesSearch, PadViewModel.cs 1656-1666).
    function pickerFilter() { return global.padforge.pad.pickerFilter; }
    function filterOf() { return pickerFilter().of(sec && sec.pad); }
    function listSearch(pad) { return pad && typeof pad.MappingInputSearch === "string" ? pad.MappingInputSearch : ""; }

    var sec = null;   // the section while it is mounted

    function hasList(pad) { return !!pad && Array.isArray(pad.Mappings); }
    function isList() { return !!sec && sec.st.tab === 2 && hasList(sec.pad); }

    // Changes from the box arrive one by one. The parts they touch are drawn
    // again once, before the next frame.
    function schedule() {
        if (!sec) return;
        for (var i = 0; i < arguments.length; i++) sec.flags[arguments[i]] = true;
        if (!sec.frame) sec.frame = global.requestAnimationFrame(flush);
    }

    function flush() {
        if (!sec) return;
        sec.frame = 0;
        var f = sec.flags;
        sec.flags = {};
        if (isList() !== !!sec.list) { showView(); return; }
        if (f.head) renderHead();
        if (f.chips) renderChips();
        if (f.list && sec.list) renderList();
        else if (f.layout && sec.list) layoutList();
        // The bar and the line are the picture's. The list has neither: its
        // open row is the pick's, and a row shows its own recording.
        if (els) {
            if (f.picked) {
                renderPicked();
                // In a picture too low for all labels the picked control's own
                // comes first (ControllerModel2DView.xaml.cs, OnVmPropertyChanged).
                if (picture) picture.layoutLegend();
            } else if (f.line) {
                renderLine();
                syncFoot();
            }
            // A pick and a recording move the ring (SyncPickRing's
            // callers, PadPage.xaml.cs 454-467).
            if (f.picked || f.line) queueRing();
        }
        // The foot under the picture drops its hairline with the bar
        // (renderPicked), so it follows a pick too.
        if (f.kbm || f.picked) renderKbms();
    }

    // The card's head (PadPage.xaml 2977-3236)

    function segment(text, onClick) {
        var b = h("button", "segment", text);
        b.type = "button";
        b.setAttribute("role", "radio");
        b.setAttribute("aria-checked", "false");
        b.addEventListener("click", onClick);
        return b;
    }

    // The list's More (3209-3232): the header More's first four, through
    // the same commands, and Clear All after a separator. Paste reads this
    // computer's clipboard where the browser lets it, and the box's
    // otherwise (pad-kit.js pasteFromComputer).
    var MENU = [
        { cmd: "CopySettingsCommand", word: MW.Common_Copy, tip: MW.Pad_CopyTooltip },
        { cmd: "PasteSettingsCommand", text: "PasteSettingsText", word: MW.Common_Paste, tip: MW.Pad_PasteTooltip },
        { cmd: "CopyFromCommand", word: MW.Pad_CopyFrom, tip: MW.Pad_CopyFromTooltip },
        null,
        { cmd: "ClearAllMappings_Click", word: MW.Pad_ClearAll, tip: MW.Pad_ClearMappings, danger: true, asks: true }
    ];

    var DOTS = "M0,1.6 a1.6,1.6 0 1 0 3.2,0 a1.6,1.6 0 1 0 -3.2,0 M6.5,1.6 a1.6,1.6 0 1 0 3.2,0 a1.6,1.6 0 1 0 -3.2,0"
        + " M13,1.6 a1.6,1.6 0 1 0 3.2,0 a1.6,1.6 0 1 0 -3.2,0";

    function buildHead() {
        var H = {};
        H.el = h("div", "pv-card-head");
        var row = h("div", "pm-headrow");
        var lead = h("div", "pm-lead"), trail = h("div", "pm-trail");

        // Picture and List (2983-3006), the Preview and Mappings parts'
        // own buttons, tabs 0 and 2.
        H.views = h("div", "segment-track");
        H.views.setAttribute("role", "radiogroup");
        H.picture = segment(MW.Pad_View_Picture, function () { goTab(0); });
        H.list = segment(MW.Pad_View_List, function () { goTab(2); });
        H.views.appendChild(H.picture);
        H.views.appendChild(H.list);
        lead.appendChild(H.views);

        // The layer tabs (3012-3099), shown while the slot has layers
        // beyond Base.
        H.layers = h("div", "segment-track pm-layertabs");
        H.layers.setAttribute("role", "radiogroup");
        H.layers.hidden = true;
        lead.appendChild(H.layers);

        // Add Layer (AddShiftLayerButton, 3103-3113): a QuietButton in the
        // primary text color with a plus, shown with the list, where a new
        // layer's rows are edited.
        H.add = h("button", "ui-button quiet pm-addlayer");
        H.add.type = "button";
        H.add.title = MW.Pad_Shift_AddLayer_Tooltip;
        H.add.appendChild(UI.strokeIcon(Icons.LINES.plus, 14, 2));
        H.add.appendChild(h("span", null, MW.Pad_Shift_AddLayer));
        H.add.hidden = true;
        lead.appendChild(H.add);

        // How to map a control, over the picture (PictureHint, 3114-3118).
        H.hint = h("div", "pm-hint");
        H.hint.hidden = true;
        lead.appendChild(H.hint);

        // The list's tools (3124-3194).
        H.tools = h("div", "pm-tools");
        H.field = h("div", "ui-field pm-search");
        H.field.title = MW.Mapping_FilterSearch_Tooltip;
        H.field.appendChild(UI.symbol("Search24", 16));
        H.search = h("input");
        H.search.type = "text";
        H.search.spellcheck = false;
        H.search.autocomplete = "off";
        H.search.placeholder = MW.Mapping_FilterSearch_Placeholder;
        H.search.setAttribute("aria-label", MW.Mapping_FilterSearch_Placeholder);
        H.search.value = listSearch(sec.pad);
        H.searchTimer = 0;
        H.field.appendChild(H.search);
        // WPF-UI's TextBox clear button: while the box has the focus and
        // words, out of the Tab order.
        H.clear = h("button", "pm-search-clear");
        H.clear.type = "button";
        H.clear.tabIndex = -1;
        H.clear.hidden = true;
        H.clear.appendChild(UI.symbol("Dismiss24", 14));
        H.field.appendChild(H.clear);
        H.tools.appendChild(H.field);

        H.filter = h("button", "pm-toggle");
        H.filter.type = "button";
        H.filter.title = MW.Mapping_FilterDevices_Tooltip;
        H.filter.setAttribute("aria-label", MW.Mapping_FilterDevices_Tooltip);
        H.filter.setAttribute("aria-pressed", "false");
        H.filter.appendChild(UI.symbol("Filter24", 16));
        H.tools.appendChild(H.filter);
        H.pop = h("div", "pm-filter-pop");
        H.pop.setAttribute("role", "dialog");
        H.pop.setAttribute("aria-label", MW.Mapping_FilterDevices_Header);
        H.pop.hidden = true;

        H.scope = h("span", "pm-scope");
        H.scope.title = MW.Pad_Mapping_Scope_Tooltip;
        H.scopeSel = h("select");
        H.scopeSel.setAttribute("data-ui", "ComboBox");
        H.scopeSel.setAttribute("aria-label", MW.Pad_Mapping_Scope_Tooltip);
        [["All", MW.Pad_Mapping_Scope_All], ["Mouse", MW.Pad_Mapping_Scope_Mouse], ["Keyboard", MW.Pad_Mapping_Scope_Keyboard]]
            .forEach(function (o) {
                var opt = h("option", null, o[1]);
                opt.value = o[0];
                H.scopeSel.appendChild(opt);
            });
        H.scopeSel.value = sec.st.scope;
        H.scope.appendChild(H.scopeSel);
        H.tools.appendChild(H.scope);
        trail.appendChild(H.tools);

        // Map All (3199-3202), in both views.
        H.mapAll = h("button", "ui-button pm-mapall");
        H.mapAll.type = "button";
        trail.appendChild(H.mapAll);

        // More (3209-3232), with the list.
        H.more = h("button", "ui-button pm-more");
        H.more.type = "button";
        H.more.title = MW.Common_More;
        H.more.setAttribute("aria-label", MW.Common_More);
        H.more.setAttribute("aria-haspopup", "menu");
        var dots = svgEl("svg", { "class": "pm-dots", width: "16.2", height: "3.2", viewBox: "0 0 16.2 3.2", "aria-hidden": "true", focusable: "false" });
        dots.appendChild(svgEl("path", { d: DOTS }));
        H.more.appendChild(dots);
        trail.appendChild(H.more);

        row.appendChild(lead);
        row.appendChild(trail);
        H.el.appendChild(row);
        sec.head = H;

        // The box is the slot's MappingInputSearch (PadViewModel.cs
        // 1561-1572), written as each letter lands (Mode=TwoWay,
        // UpdateSourceTrigger=PropertyChanged, PadPage.xaml 3141). Its
        // setter narrows the rows and the pickers, and the page follows the
        // box's answer (onPadChange). A moment after the last letter the box
        // shows the box's words again, as a binding reads its source back.
        H.search.addEventListener("input", function () {
            if (!sec || !sec.pad) return;
            write(sec.pad, "MappingInputSearch", H.search.value);
            syncClear();
            readSearchLater();
        });
        H.search.addEventListener("focus", syncClear);
        H.search.addEventListener("blur", function () { syncClear(); syncSearch(); });
        H.clear.addEventListener("mousedown", function (e) { e.preventDefault(); });
        H.clear.addEventListener("click", function () {
            if (!sec || !sec.pad) return;
            H.search.value = "";
            write(sec.pad, "MappingInputSearch", "");
            syncClear();
            readSearchLater();
            H.search.focus();
        });
        function syncClear() { H.clear.hidden = !(document.activeElement === H.search && H.search.value); }
        function readSearchLater() {
            if (H.searchTimer) global.clearTimeout(H.searchTimer);
            H.searchTimer = global.setTimeout(function () {
                H.searchTimer = 0;
                if (sec && sec.head === H) syncSearch(true);
            }, SETTLE_MS);
        }

        H.filter.addEventListener("click", function (e) { toggleFilter(e.detail === 0); });
        // DeviceFilterPopup_KeyDown (PadPage.xaml.cs 2392-2400), on the
        // popup's Border (PadPage.xaml 3157): Escape inside the popup
        // closes it and gives the focus back to the button. Neither WPF's
        // Popup nor its ToggleButton handles Escape, so Escape on the
        // button leaves the popup open.
        H.pop.addEventListener("keydown", function (e) {
            if (e.key !== "Escape" || !sec || sec.head !== H) return;
            e.preventDefault();
            e.stopPropagation();
            closeFilter();
            H.filter.focus();
        });
        H.pop.addEventListener("keydown", cycleTab);

        // MappingSurfaceScope's setter (PadViewModel.cs 1597-1611): All,
        // Mouse or Keyboard.
        H.scopeSel.addEventListener("change", function () {
            if (!sec) return;
            var v = H.scopeSel.value;
            sec.st.scope = v === "Keyboard" || v === "Mouse" ? v : "All";
            schedule("list");
        });

        // AddShiftLayer_Click (PadPage.xaml.cs 3239-3291) on the box, which
        // opens the Shift Layer window that pad-shift.js draws.
        H.add.addEventListener("click", function () {
            if (sec && sec.pad) run(sec.pad, "AddShiftLayer_Click");
        });

        // MapAllToggle_Click (PadPage.xaml.cs 4374-4383): Stop while Map All
        // runs, else Map All.
        H.mapAll.addEventListener("click", function () {
            if (!sec || !sec.pad) return;
            if (sec.pad.IsMapAllActive === true) run(sec.pad, "StopMapAll");
            else run(sec.pad, "MapAllCommand");
        });

        // A press on More while its menu is open closes the menu and goes no
        // further (pad-kit.js holdMouse), so a click here always opens it.
        H.more.addEventListener("click", function () { if (sec) openMore(); });
    }

    function renderHead() {
        var H = sec.head, pad = sec.pad, st = sec.st, list = isList();
        stop(sec.headOffs);

        H.list.hidden = !hasList(pad);
        H.picture.setAttribute("aria-checked", String(!list));
        H.list.setAttribute("aria-checked", String(list));

        // A tab is checked while its layer is the one the table edits
        // (ShiftLayerInfo.IsActive follows ActiveLayerMask, PadViewModel.cs
        // RebuildLayerTabs). A click picks it (ShiftLayerTab_Click,
        // PadPage.xaml.cs 3303-3310).
        //
        // A tab keeps its button while LayerTabs holds its object, as an
        // ItemsControl drops an item's container only when its list drops
        // the item or is cleared (ItemContainerGenerator.cs 2383-2436 and
        // 2763-2773). Drawing the head again for another member leaves the
        // focus, and an open menu's way back to it, where they are. Only
        // RebuildLayerTabs changes the list, clearing it and adding new
        // objects (PadViewModel.cs 2883-2955), and then the row is drawn
        // anew. The focus a tab held goes with it, as WPF moves it to the
        // window and drops the window's hold on the old tab
        // (KeyboardDevice.cs 586-596 and 636-643, FocusManager.cs 128-151).
        H.layers.hidden = !(pad && pad.HasShiftLayers === true);
        var tabs = H.layers.hidden ? [] : arr(pad.LayerTabs).filter(function (tab) { return !!tab; });
        var drawn = H.layers.children, same = drawn.length === tabs.length;
        for (var i = 0; same && i < tabs.length; i++) same = tabs[i].$id !== undefined && drawn[i].pmTabId === tabs[i].$id;
        if (!same) {
            H.layers.textContent = "";
            tabs.forEach(function (tab) { H.layers.appendChild(makeTab(tab)); });
        }
        tabs.forEach(function (tab, i) {
            fillTab(drawn[i], tab, pad);
            hear(tab, "*", function () { schedule("head"); }, sec.headOffs);
        });
        // The rename popup stands under its tab, which this has just drawn
        // again.
        syncRename();

        // The hint shows under the picture once a click on a control there
        // asks the box to record for its row.
        H.hint.textContent = pictureHintText(sec.type);
        H.hint.hidden = list || !offers(pad, "ControllerElementRecordRequested") || !(picture && picture.records === true);

        // Add Layer shows with the list (IsButtonsListView, 3109) and
        // stands disabled while the box does not offer its command.
        H.add.hidden = !list;
        H.add.disabled = !offers(pad, "AddShiftLayer_Click");

        H.tools.hidden = !list;
        // The search box shows while the box sends the slot's search, and
        // the device filter while it sends an entry's shown state.
        H.field.hidden = !searchable(pad);
        syncSearch(false);
        H.filter.hidden = !filterable(pad);
        if (!list || H.filter.hidden) closeFilter();
        H.scope.hidden = !(pad && pad.KbmSurfaceScopeVisible === true);
        // The scope goes back to All when its box leaves
        // (NotifyKbmSurfacesChanged, PadViewModel.cs 1141-1148).
        if (H.scope.hidden && st.scope !== "All") {
            st.scope = "All";
            schedule("list");
        }
        if (H.scopeSel.value !== st.scope) {
            H.scopeSel.value = st.scope;
            UI.refresh(H.scopeSel);
        }

        H.mapAll.hidden = !offers(pad, "MapAllCommand");
        H.mapAll.textContent = (pad && pad.MapAllButtonText) || MW.Pad_MapAll;
        H.mapAll.title = (pad && pad.MapAllButtonTooltip) || MW.Pad_MapAllOneByOne;

        H.more.hidden = !list || !MENU.some(function (it) { return it && offers(pad, it.cmd); });
        if (H.more.hidden) closeMenu();
    }

    function searchable(pad) { return !!pad && typeof pad.MappingInputSearch === "string"; }

    function filterable(pad) {
        return !!pad && arr(pad.PickerDeviceFilterEntries).some(function (en) { return !!en && typeof en.IsShown === "boolean"; });
    }

    // The box shows the slot's search while it is not typed into, and once
    // the typing has settled (readSearchLater) whatever the box holds.
    function syncSearch(settled) {
        var H = sec.head, words = listSearch(sec.pad);
        if (H.search.value === words) return;
        if (!settled && document.activeElement === H.search) return;
        H.search.value = words;
        H.clear.hidden = !(document.activeElement === H.search && H.search.value);
    }

    // The device filter (3147-3171): which devices' inputs the pickers
    // offer, a box for each of the slot's PickerDeviceFilterEntries bound
    // two ways to its IsShown (3161-3168). The entry's setter hides or shows
    // its device in every picker of the slot and saves the slot's hidden
    // keys (OnPickerEntryToggled, PadViewModel.cs 1808-1814, 1824-1828), and
    // the pickers follow the entries (mount).
    function toggleFilter(byKeys) {
        var H = sec.head;
        if (!H.pop.hidden) { closeFilter(); return; }
        fillFilter();
        if (H.pop.parentNode !== document.body) document.body.appendChild(H.pop);
        H.pop.classList.add("ui-flyout");
        H.pop.hidden = false;
        // Placement Bottom with no offset (PadPage.xaml 3153-3155), whose
        // child, a FlyoutSurface Border, has no margin (App.xaml
        // 1575-1580): the popup's top left on the button's bottom left, or
        // its bottom left on the button's top left where it shows more of
        // itself there, as the kit's placePopup puts a popup (wpf Popup.cs
        // 1999-2217). A Popup places itself again when its size changes
        // while it is open (OnWindowResize and Reposition, Popup.cs
        // 1855-1877 and 1920-1927), as when the box changes the entries
        // under it (fillFilter).
        function place() { if (!H.pop.hidden) Kit.placePopup(H.pop, H.filter, "bottom", null, 0); }
        place();
        H.sizer = new ResizeObserver(place);
        H.sizer.observe(H.pop);
        // StaysOpen False (PadPage.xaml 3155): while it is open the popup
        // holds the mouse, so a press outside it closes it and goes no
        // further, the wheel scrolls nothing outside it, and the window's
        // deactivation closes it (pad-kit.js holdMouse, Popup.cs
        // 1102-1132). A press on the button closes it too, and the button's
        // click never comes.
        H.letGo = Kit.holdMouse(H.pop, closeFilter);
        H.filter.setAttribute("aria-pressed", "true");
        // DeviceFilterPopup_Opened (PadPage.xaml.cs 2384-2390): a keyboard
        // that opened it goes to the first box. A pointer leaves the focus.
        if (byKeys) {
            var first = H.pop.querySelector("input");
            if (first) first.focus();
        }
    }

    // The ToggleButton's IsChecked going false closes the Popup, whose
    // IsOpen is bound to it (PadPage.xaml 3153): from the button, a press
    // outside, Escape inside, the window's deactivation, or the list going
    // away.
    function closeFilter() {
        var H = sec && sec.head;
        if (!H || H.pop.hidden) return;
        H.pop.hidden = true;
        if (H.letGo) { H.letGo(); H.letGo = null; }
        if (H.sizer) { H.sizer.disconnect(); H.sizer = null; }
        H.filter.setAttribute("aria-pressed", "false");
        dropFilter();
    }

    // The popup's boxes, drawn again when the entries change while it is
    // open, as its ItemsControl follows the collection. A box shows the
    // entry's IsShown, and a moment after a click whatever the box holds.
    function fillFilter() {
        var H = sec.head;
        var boxes = H.pop.querySelectorAll("input");
        var focusAt = Array.prototype.indexOf.call(boxes, document.activeElement);
        dropFilter();
        H.pop.textContent = "";
        H.pop.appendChild(h("div", "pm-filter-head", MW.Mapping_FilterDevices_Header));
        arr(sec.pad && sec.pad.PickerDeviceFilterEntries).forEach(function (en) {
            if (!en || typeof en.IsShown !== "boolean") return;
            var label = h("label", "pm-check");
            var input = h("input");
            input.type = "checkbox";
            input.checked = en.IsShown === true;
            function shown() { input.checked = en.IsShown === true; }
            input.addEventListener("change", function () {
                write(en, "IsShown", input.checked);
                var id = global.setTimeout(function () {
                    if (!sec) return;
                    var at = sec.popTimers.indexOf(id);
                    if (at >= 0) sec.popTimers.splice(at, 1);
                    shown();
                }, SETTLE_MS);
                sec.popTimers.push(id);
            });
            hear(en, "IsShown", shown, sec.popOffs);
            var box = h("span", "pm-check-box");
            box.appendChild(UI.symbol("Checkmark48", 13));
            label.appendChild(input);
            label.appendChild(box);
            label.appendChild(h("span", "pm-check-words", en.Label || ""));
            H.pop.appendChild(label);
        });
        boxes = H.pop.querySelectorAll("input");
        if (focusAt >= 0 && boxes.length) boxes[Math.min(focusAt, boxes.length - 1)].focus();
    }

    function dropFilter() {
        if (!sec) return;
        stop(sec.popOffs);
        sec.popTimers.forEach(function (id) { global.clearTimeout(id); });
        sec.popTimers = [];
    }

    // KeyboardNavigation.TabNavigation="Cycle" (3157): Tab stays among the
    // boxes.
    function cycleTab(e) {
        if (e.key !== "Tab") return;
        var boxes = sec.head.pop.querySelectorAll("input");
        if (!boxes.length) return;
        var first = boxes[0], last = boxes[boxes.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    // MoreMenu_Click (PadPage.xaml.cs 2226-2233): the list's More opens its
    // ContextMenu (3214-3229) under itself through the kit's menu, as the
    // header's More opens the same menu with Delete after it (pad.js
    // openMore). A command the box does not offer stands disabled. The
    // menu gives the keyboard back to More as it closes (ContextMenu.cs
    // 592-622), so More has it again once the confirm Clear All opens has
    // gone.
    function openMore() {
        closeMenu();
        var pad = sec.pad;
        sec.menu = Kit.contextMenu(sec.head.more, MENU.map(function (it) {
            if (!it) return Kit.MENU_SEPARATOR;
            return {
                words: it.word, tip: it.tip, danger: !!it.danger,
                enabled: offers(pad, it.cmd),
                run: function () {
                    if (!sec) return;
                    if (it.asks) confirmClear();
                    else if (it.text) Kit.pasteFromComputer(sec.pad, it.text, it.cmd);
                    else run(sec.pad, it.cmd);
                }
            };
        }));
    }

    function closeMenu() {
        if (!sec || !sec.menu) return;
        var menu = sec.menu;
        sec.menu = null;
        menu.close();
    }

    // How long a finger rests on a tab before its menu opens, and how far it
    // may slip meanwhile. A browser that raises contextmenu for a finger's
    // hold does so sooner, after half a second at most.
    var HOLD_MS = 600, HOLD_SLIP = 10;

    // A tab's button, the template's RadioButton (PadPage.xaml 3026-3095),
    // made once for its ShiftLayerInfo. fillTab writes what the template
    // binds each time the head is drawn, and the button reads its mask
    // when it is used, since LayerMask can change (ShiftLayerInfo.cs
    // 19-24).
    function makeTab(tab) {
        var b = h("button", "segment");
        b.type = "button";
        b.setAttribute("role", "radio");
        b.pmTabId = tab.$id;
        b.appendChild(h("span", null, ""));
        b.addEventListener("click", function () { if (sec && sec.pad) write(sec.pad, "ActiveLayerMask", b.pmMask); });
        // The tab's menu (3066-3094) opens at the pointer when a press
        // raised it, and centered on the tab when the keyboard did
        // (pad-kit.js, menuPlace).
        b.addEventListener("contextmenu", function (e) {
            e.preventDefault();
            layerMenu(b.pmMask, b, Kit.menuPlace(e));
        });
        // A finger has no right button. One that rests on the tab opens the
        // menu, as Windows takes a finger's press and hold for a right
        // click, and its release then presses nothing. Safari on an iPhone
        // raises no contextmenu for a hold.
        var hold = 0, from = null;
        function letGo() {
            clearTimeout(hold);
            hold = 0;
        }
        b.addEventListener("pointerdown", function (e) {
            letGo();
            if (e.pointerType !== "touch" || !e.isPrimary) return;
            from = { x: e.clientX, y: e.clientY };
            hold = setTimeout(function () {
                hold = 0;
                UI.restOfPress("click", false, e);
                layerMenu(b.pmMask, b, from);
            }, HOLD_MS);
        });
        b.addEventListener("pointermove", function (e) {
            if (hold && Math.hypot(e.clientX - from.x, e.clientY - from.y) > HOLD_SLIP) letGo();
        });
        ["pointerup", "pointercancel", "pointerleave", "contextmenu"].forEach(function (t) { b.addEventListener(t, letGo); });
        // A right press leaves no keyboard on the tab: the window clears it on
        // the press (shell/shell.js, clearKeyboard), and a RadioButton takes
        // it on the left button only (ButtonBase.cs 412-422, RadioButton.cs
        // 253-258). Once the menu has gone, the window hands the keyboard to
        // the control that held it last (Shell.keyboardBack).
        return b;
    }

    // The dot shows on every tab but Base (IsBase, 3036-3049), before the
    // layer's name.
    function fillTab(b, tab, pad) {
        var mask = tab.LayerMask;
        b.pmMask = mask;
        b.setAttribute("data-mask", mask == null ? "" : String(mask));
        b.setAttribute("aria-checked", String(mask === pad.ActiveLayerMask));
        var dot = b.querySelector(".pm-layer-dot");
        if (tab.IsBase === true) {
            if (dot) b.removeChild(dot);
        } else {
            if (!dot) b.insertBefore(dot = h("span", "pm-layer-dot"), b.firstChild);
            dot.style.background = hexToCss(tab.Color);
        }
        b.lastChild.textContent = tab.LayerName || "";
    }

    // A tab's menu (3052-3094), on every tab, Base too, each item on the
    // tab's mask (Tag, 3031): Configure and Rename, Copy, Paste and Clear,
    // then Delete. Configure opens the Shift Layer window
    // (ShiftLayer_Configure_Click, PadPage.xaml.cs 3394-3538), which
    // pad-shift.js draws, on Base the window of Base's name and color
    // (3403-3420). Rename opens the rename popup (3648-3688). On Base the
    // box runs Configure for it (3654-3658) and opens no popup, so the page
    // sets no renameMask. Delete runs ShiftLayer_Delete_Click, which asks
    // PadForge's confirm (ConfirmAndDeleteLayer, 3914-3972) on the box, and
    // pad-shift.js draws it. Copy, Paste and Clear run at once for a person
    // (3801-3912). Copy keeps the layer's rows in a list every slot shares,
    // never the clipboard (3321-3324, 3801-3819), and Paste puts that list on
    // the layer (3821-3822), or does nothing while nothing has been copied
    // (PasteLayer, 3829-3840). An item the box does not offer stands disabled.
    function layerMenu(mask, tabButton, at) {
        var pad = sec && sec.pad;
        if (!pad) return;
        var pop = pad.RenameLayerPopup, base = mask === "Base";
        function on(command, go) {
            return function () { if (sec && sec.pad === pad && offers(pad, command)) go(); };
        }
        Kit.contextMenu(tabButton, [
            {
                words: MW.Pad_Shift_Configure, enabled: offers(pad, "ShiftLayer_Configure_Click"),
                run: on("ShiftLayer_Configure_Click", function () { run(pad, "ShiftLayer_Configure_Click", { mask: mask }); })
            },
            {
                words: MW.Pad_Shift_Rename,
                enabled: (base || (!!pop && typeof pop === "object")) && offers(pad, "ShiftLayer_Rename_Click"),
                run: on("ShiftLayer_Rename_Click", function () {
                    if (base) run(pad, "ShiftLayer_Rename_Click", { mask: mask });
                    else renameLayer(mask);
                })
            },
            Kit.MENU_SEPARATOR,
            {
                words: MW.Pad_Shift_Copy, enabled: offers(pad, "ShiftLayer_Copy_Click"),
                run: on("ShiftLayer_Copy_Click", function () { run(pad, "ShiftLayer_Copy_Click", { mask: mask }); })
            },
            {
                words: MW.Pad_Shift_Paste, enabled: offers(pad, "ShiftLayer_Paste_Click"),
                run: on("ShiftLayer_Paste_Click", function () { run(pad, "ShiftLayer_Paste_Click", { mask: mask }); })
            },
            {
                words: MW.Pad_Shift_Clear, enabled: offers(pad, "ShiftLayer_Clear_Click"),
                run: on("ShiftLayer_Clear_Click", function () { run(pad, "ShiftLayer_Clear_Click", { mask: mask }); })
            },
            Kit.MENU_SEPARATOR,
            {
                words: MW.Pad_Shift_Delete, enabled: offers(pad, "ShiftLayer_Delete_Click"),
                run: on("ShiftLayer_Delete_Click", function () { run(pad, "ShiftLayer_Delete_Click", { mask: mask }); })
            }
        ], at);
    }

    // The rename popup (RenameLayerPopup, PadPage.xaml 3694-3723), which
    // shows while the box's RenameLayerPopup is open: Layer Name over
    // RenameLayerBox, the hint RenameLayerHint while the box shows it, and
    // Save and Cancel. Save, and Enter in the box (RenameLayerBox_KeyDown,
    // PadPage.xaml.cs 3690-3702), send the box's text to
    // RenameLayerSave_Click. Cancel, Escape and a press outside the popup
    // (StaysOpen False, which holds the mouse, pad-kit.js holdMouse) run
    // RenameLayerCancel_Click. The popup opens and closes with the box's
    // IsOpen, never before, so each of these reaches the box.
    //
    // A Popup under its target (Placement Bottom) on FlyoutSurface (App.xaml
    // 1575-1580) with 10 inside and a stack 240 wide at the least, fading
    // in and out over 150 (PopupAnimation Fade, Popup.cs 1705-1710 and
    // 2901-2902, PopupRoot.cs 290-294). Its target is the tab Rename came
    // from, or the row of tabs (3675-3678), and it follows the target as
    // the tabs are drawn again. Tab goes round its three controls, as a
    // popup's own window cannot pass the focus on (KeyboardNavigation.cs
    // 1012-1034).
    function renameLayer(mask) {
        sec.renameMask = mask;
        run(sec.pad, "ShiftLayer_Rename_Click", { mask: mask });
    }

    function renamePopup() {
        var pop = sec && sec.pad && sec.pad.RenameLayerPopup;
        return pop && typeof pop === "object" && pop.$id !== undefined ? pop : null;
    }

    function tabOf(mask) {
        var H = sec && sec.head;
        if (!H || mask == null) return null;
        var tabs = H.layers.children;
        for (var i = 0; i < tabs.length; i++) if (tabs[i].getAttribute("data-mask") === mask) return tabs[i];
        return null;
    }

    function syncRename() {
        if (!sec || !sec.head) return;
        var pop = renamePopup(), open = !!pop && pop.IsOpen === true, r = sec.rename;
        if (open && (!r || r.closing)) {
            if (r) dropRename();
            openRename(pop);
        } else if (!open && r && !r.closing) {
            closeRename();
        } else if (r && !r.closing) {
            r.hint.textContent = pop.HintText == null ? "" : String(pop.HintText);
            r.hint.hidden = pop.HintVisible !== true;
            placeRename();
        }
    }

    function openRename(pop) {
        var r = sec.rename = { closing: false, timer: 0 };
        var el = r.el = h("div", "ui-flyout pad-kit pm-rename-pop");
        el.setAttribute("role", "dialog");
        el.setAttribute("aria-label", MW.Pad_Shift_LayerName);
        if (!Kit.animationsOn()) el.classList.add("still");
        var stack = h("div", "pm-rename-stack");
        stack.appendChild(h("div", "pm-rename-label", MW.Pad_Shift_LayerName));
        r.src = new Kit.Source();
        var input = r.input = Kit.keyboardRing(r.src, h("input", "text-box pm-rename-box"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", MW.Pad_Shift_LayerName);
        // RenameLayerBox.Text as the box set it when it opened (3669-3672).
        input.value = pop.Text == null ? "" : String(pop.Text);
        stack.appendChild(input);
        r.hint = h("div", "pm-rename-hint");
        r.hint.setAttribute("aria-live", "polite");
        r.hint.textContent = pop.HintText == null ? "" : String(pop.HintText);
        r.hint.hidden = pop.HintVisible !== true;
        stack.appendChild(r.hint);
        var foot = h("div", "pm-rename-buttons");
        var save = r.save = h("button", "ui-button ember-primary pm-rename-save", MW.Common_Save);
        save.type = "button";
        var cancel = r.cancel = h("button", "ui-button pm-rename-cancel", MW.Common_Cancel);
        cancel.type = "button";
        foot.appendChild(save);
        foot.appendChild(cancel);
        stack.appendChild(foot);
        el.appendChild(stack);
        document.body.appendChild(el);

        save.addEventListener("click", saveRename);
        cancel.addEventListener("click", cancelRename);
        // Enter while an input method composes is the method's.
        input.addEventListener("keydown", function (e) {
            if (e.key !== "Enter" || e.isComposing) return;
            e.preventDefault();
            saveRename();
        });
        el.addEventListener("keydown", function (e) {
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                cancelRename();
            } else if (e.key === "Tab") {
                var ring = [input, save, cancel], i = ring.indexOf(document.activeElement);
                e.preventDefault();
                ring[(i < 0 ? 0 : i + (e.shiftKey ? ring.length - 1 : 1)) % ring.length].focus();
            }
        });
        r.letGo = Kit.holdMouse(el, cancelRename);
        placeRename();
        // A phone that is turned moves the tab it stands under.
        r.src.listen(global, "resize", placeRename);
        // Focus and SelectAll once the popup is laid out (3680-3686).
        input.focus({ preventScroll: true });
        input.select();
    }

    function placeRename() {
        var r = sec && sec.rename;
        if (!r || r.closing) return;
        Kit.placePopup(r.el, tabOf(sec.renameMask) || sec.head.layers, "bottom", null, 0);
    }

    // Save: the box's handler shows a hint and keeps the popup open, or
    // renames the layer and closes it (3704-3748). On a hint it gives the
    // box the focus (3712), and on a name another layer has it also
    // selects the text (3729-3732), the hint for a name left after the
    // trim. A rename that closes the popup takes the focus with it.
    function saveRename() {
        var r = sec && sec.rename;
        if (!r || r.closing) return;
        var text = r.input.value;
        run(sec.pad, "RenameLayerSave_Click", { text: text });
        r.input.focus({ preventScroll: true });
        if (text.trim()) r.input.select();
    }

    function cancelRename() {
        var r = sec && sec.rename;
        if (!r || r.closing) return;
        // The press outside goes no further, and the next one is the page's.
        if (r.letGo) { r.letGo(); r.letGo = null; }
        run(sec.pad, "RenameLayerCancel_Click");
    }

    // The box closed it: the popup fades out. A focus it holds stays in it
    // while it fades and leaves with it, after Save as after Cancel. A
    // Popup keeps its window until the fade ends (Popup.cs 1668-1695), and
    // when the window goes WPF finds nothing above the box to take the
    // focus and gives it to the main window itself (KeyboardDevice.cs
    // 586-596 and 636-643). The window remembers the box as its focused
    // element and lets go of it, now that the box is in no window
    // (FrameworkElement.cs 5321-5340, FocusManager.cs 128-151), so no
    // control holds the focus after, the tab included.
    function closeRename() {
        var r = sec.rename;
        r.closing = true;
        if (r.letGo) { r.letGo(); r.letGo = null; }
        r.src.close();
        sec.renameMask = null;
        if (r.el.classList.contains("still")) dropRename();
        else {
            r.el.classList.add("closing");
            r.timer = global.setTimeout(function () { if (sec && sec.rename === r) dropRename(); }, 150);
        }
    }

    function dropRename() {
        var r = sec && sec.rename;
        if (!r) return;
        sec.rename = null;
        if (r.timer) global.clearTimeout(r.timer);
        if (r.letGo) r.letGo();
        if (!r.closing) r.src.close();
        if (r.el.contains(document.activeElement)) document.activeElement.blur();
        if (r.el.parentNode) r.el.parentNode.removeChild(r.el);
    }

    // ClearAllMappings_Click (PadPage.xaml.cs 4402-4423): the shared confirm
    // first, then ClearMappingsCommand. The confirm (Views/ConfirmDialog.xaml
    // 19-23, .cs 45) puts Cancel first, with the first focus, so Enter and
    // Escape both land on Cancel. The box runs what follows the yes, which on
    // the Base layer also cancels a mapping a Bliss-Box port still owes.
    function confirmClear() {
        var pad = sec.pad;
        global.BoxDialogWindow.ask({
            title: MW.Pad_ClearMappings,
            subtitle: MW.Pad_ClearMappingsConfirm,
            cancel: MW.Common_Cancel,
            action: MW.Pad_ClearAll
        }).then(function (yes) {
            if (yes && sec && sec.pad === pad) run(pad, "ClearAllMappings_Click");
        });
    }

    // Ctrl+F (MappingsTabRoot_PreviewKeyDown, PadPage.xaml.cs 4388-4400)
    // puts the caret in the filter box, and from the picture brings the
    // list first.
    function onRootKey(e) {
        if (!e.ctrlKey || e.code !== "KeyF" || !sec || !hasList(sec.pad) || !searchable(sec.pad)) return;
        e.preventDefault();
        if (!isList()) goTab(2);
        sec.head.search.focus();
    }

    // The list's chips (3240-3497): one for each pipeline that rewires the
    // slot's input, in a word, with a flame lit while an owning row's value
    // is live.

    var CHIPS = [
        { kind: "Curve", word: MW.Pad_Chip_Curve },
        { kind: "Gyro", word: MW.Pad_Gyro },
        { kind: "Shift", word: MW.Pad_Chip_ShiftLayers },
        { kind: "Invert", word: MW.Pad_Chip_Inverted },
        { kind: "DeadZone", word: MW.Pad_Sticks_Section_DeadZone }
    ];

    // CurveStringForTarget (PadViewModel.cs 2417-2458): the six named
    // targets read the pad's own curves, and a RawAxis target, which an
    // Extended or Nintendo slot's rows carry, reads the curve of the stick
    // or trigger config that holds its axis index.
    var NAMED_CURVES = {
        LeftThumbAxisX: "LeftSensitivityCurveX", LeftThumbAxisY: "LeftSensitivityCurveY",
        RightThumbAxisX: "RightSensitivityCurveX", RightThumbAxisY: "RightSensitivityCurveY",
        LeftTrigger: "LeftTriggerSensitivityCurve", RightTrigger: "RightTriggerSensitivityCurve"
    };
    function curveForTarget(pad, target) {
        if (typeof target !== "string") return null;
        if (Object.prototype.hasOwnProperty.call(NAMED_CURVES, target)) return pad[NAMED_CURVES[target]];
        var raw = /^RawAxis\s*([+-]?\d+)\s*$/.exec(target);
        if (!raw) return null;
        var axis = Number(raw[1]), sticks = arr(pad.StickConfigs), triggers = arr(pad.TriggerConfigs), i;
        for (i = 0; i < sticks.length; i++) {
            var st = sticks[i];
            if (!st) continue;
            if (st.AxisXIndex === axis) return st.SensitivityCurveX;
            if (st.AxisYIndex === axis) return st.SensitivityCurveY;
        }
        for (i = 0; i < triggers.length; i++) {
            if (triggers[i] && triggers[i].AxisIndex === axis) return triggers[i].SensitivityCurve;
        }
        return null;
    }

    // The rows that own a pipeline (PadViewModel.cs 2380-2415).
    var OWNERS = {
        // IsCurvePipelineRow (2410-2415): the target's curve is not linear
        // (CurveLut.IsLinear, CurveLut.cs 87-96).
        Curve: function (m, pad) {
            var curve = curveForTarget(pad, m.TargetSettingName);
            return curve != null && !global.BoxSticks.CurveLut.isLinear(curve);
        },
        Gyro: function (m) {
            if (m.IsGyroSource === true) return true;
            return arr(m.ExtraSources).some(function (s) {
                return !!s && typeof s.Descriptor === "string" && s.Descriptor.indexOf("Gyro ") === 0;
            });
        },
        Invert: function (m) { return m.IsMapped === true && m.IsInverted === true; },
        DeadZone: function (m) { return m.IsDeadZoneApplicable === true && m.MappingDeadZone !== 50; }
    };

    function buildChips() {
        var C = { el: h("div", "pm-chips"), inner: h("div", "pm-chips-in") };
        C.el.appendChild(C.inner);
        C.el.hidden = true;
        C.inner.addEventListener("click", onChipClick);
        C.inner.addEventListener("keydown", pressOnKey);
        return C;
    }

    // Enter and Space press the chip that has the keyboard, the list's or
    // the legend's.
    function pressOnKey(e) {
        var chip = e.target;
        if (chip.getAttribute("role") !== "button" || e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        if (!e.repeat) chip.click();
    }

    // A chip's tooltip (3326-3336, 3362-3372, 3399-3401, 3427-3437 and
    // 3464-3474): the cold flame and the chip's word over the rows PadForge
    // lists under it (PipelineTipRowTemplate, 3281-3319), or Shift Layers'
    // summary. pad-mappings.css draws them.
    var TIP_ARROW = String.fromCharCode(0x2190);

    function chipTipRows(pad, kind) {
        return arr(pad["Pipeline" + kind + "TipRows"]).filter(Boolean);
    }

    // What a chip's tooltip shows, as one string, to tell when it changes.
    // PadForge swaps a listing only when it differs, so an open tooltip is
    // drawn again only then (PadViewModel.cs 2567-2580).
    function chipTipKey(pad, kind) {
        if (kind === "Shift") return typeof pad.PipelineShiftSummary === "string" ? pad.PipelineShiftSummary : "";
        return JSON.stringify(chipTipRows(pad, kind).map(function (r) {
            return [r.IsHeader === true, r.IsTail === true, r.Text || "", r.Output || "", r.Detail || ""];
        }));
    }

    function chipTipContent(pad, chip) {
        if (chip.kind === "Shift") return h("div", "pm-tip-shift", chipTipKey(pad, "Shift"));
        var box = h("div");
        var title = h("div", "pm-tip-title");
        title.appendChild(chipFlame(false));
        title.appendChild(h("span", null, chip.word));
        box.appendChild(title);
        var rows = h("div", "pm-tip-rows");
        chipTipRows(pad, chip.kind).forEach(function (r) {
            // TipHeader (3283): a device's header, or the tail that counts
            // the rows past the cap, across the three columns.
            if (r.IsHeader === true || r.IsTail === true) {
                rows.appendChild(h("div", r.IsTail === true ? "pm-tip-head tail" : "pm-tip-head", r.Text || ""));
                return;
            }
            rows.appendChild(h("span", "pm-tip-out", r.Output || ""));
            rows.appendChild(h("span", "pm-tip-arrow", TIP_ARROW));
            rows.appendChild(h("span", "pm-tip-detail", r.Detail || ""));
        });
        box.appendChild(rows);
        return box;
    }

    function renderChips() {
        var C = sec.chips, pad = sec.pad;
        C.el.hidden = !isList();
        C.inner.hidden = !(pad && pad.HasAnyPipelineChips === true);
        var show = C.el.hidden || C.inner.hidden ? [] : CHIPS.filter(function (chip) { return pad["Pipeline" + chip.kind + "Active"] === true; });
        // The chips stay put while the row holds the same kinds, so a press
        // and its release land on one element. Only a flame that lights or
        // goes out is drawn again.
        var drawn = C.inner.children;
        if (drawn.length !== show.length || show.some(function (chip, i) { return drawn[i].getAttribute("data-kind") !== chip.kind; })) {
            // The keyboard stays on the chip of the kind it was on.
            var at = document.activeElement, held = at && C.inner.contains(at) ? at.getAttribute("data-kind") : null;
            C.inner.textContent = "";
            show.forEach(function (chip) {
                var el = h("span", "pm-chip");
                el.setAttribute("role", "button");
                el.tabIndex = 0;
                el.setAttribute("data-kind", chip.kind);
                el.appendChild(h("span", null, chip.word));
                C.inner.appendChild(el);
                if (chip.kind === held) el.focus({ preventScroll: true });
            });
        }
        show.forEach(function (chip, i) {
            var el = drawn[i], lit = pad["Pipeline" + chip.kind + "Live"] === true;
            if (el.pmLit === lit) return;
            if (el.pmLit !== undefined) el.removeChild(el.firstChild);
            el.pmLit = lit;
            el.insertBefore(chipFlame(lit), el.firstChild);
        });
        tipFollow();
    }

    // PipelineChip_Click (PadPage.xaml.cs 2278-2326 at 87cb34a07): Shift
    // Layers moves to the next layer tab. Another chip opens the next row
    // that owns its pipeline and brings it into view, starting again at the
    // first when the owning rows change. The row's folded group opens here,
    // since a row that is picked already is no new pick for setOpen.
    function onChipClick(e) {
        var chip = e.target.closest(".pm-chip");
        if (!chip || !sec || !sec.pad) return;
        var kind = chip.getAttribute("data-kind"), pad = sec.pad;
        if (kind === "Shift") {
            var tabs = arr(pad.LayerTabs).filter(Boolean);
            if (tabs.length < 2) return;
            var cur = 0;
            for (var i = 0; i < tabs.length; i++) {
                if (tabs[i].LayerMask === pad.ActiveLayerMask) { cur = i; break; }
            }
            write(pad, "ActiveLayerMask", tabs[(cur + 1) % tabs.length].LayerMask);
            return;
        }
        var owns = OWNERS[kind];
        if (!owns) return;
        var rows = arr(pad.Mappings).filter(function (m) { return !!m && owns(m, pad); });
        if (!rows.length) return;
        // SameChipRowSet (2259-2265): the cycle goes on only while the same
        // row objects own the pipeline, in the same order. The page's model
        // keeps one object for each of the box's (data/model.js), so a row
        // the box makes again, or another pad's, starts the cycle over.
        var prev = sec.st.chipCycle[kind];
        var same = !!prev && prev.rows.length === rows.length && prev.rows.every(function (r, i) { return r === rows[i]; });
        var next = same ? (prev.cursor + 1) % rows.length : 0;
        sec.st.chipCycle[kind] = { rows: rows, cursor: next };
        openGroupOf(rows[next]);
        setOpen(rows[next].TargetSettingName);
    }

    // The chips' tooltips, run as WPF's tooltip service runs a tooltip
    // (PopupControlService.cs in dotnet/wpf at 3cff265, the same file as
    // on .NET 10's release branch, which PadForge builds on). A chip is a
    // tooltip's owner, known by its kind, since the page draws the row of
    // chips again when its kinds change. A move onto another
    // element asks for that element's owner (OnMouseMove, 131-159). An ask
    // for an owner the pointer has not left since its last ask goes no
    // further, nor does one for an owner whose tooltip is up or waiting
    // (BeginShowToolTip, 298-319). A tooltip then opens 1000 after the ask
    // (InitialShowDelay, ToolTipService.cs 393-397), at once in the 100
    // after another closed (BetweenShowDelay, 426-430, and CloseToolTip,
    // 602-614), or, while another is up, 73 after the pointer last moved
    // (ShortDelay, 1732, and 323-393). An open one stays while the pointer
    // stays inside the convex hull of its chip and its popup, margin and
    // all (SetSafeArea, 834-908, and ToolTip.GetScreenRect, ToolTip.cs
    // 563-573), and time never closes it (ShowDuration Int32.MaxValue,
    // ToolTipService.cs 360-364). A press or a release anywhere closes it,
    // as does a move with a button held (44-50, 117-120 and 190-192), and so
    // does the pointer's leaving the window, which also forgets the last
    // owner (87-100). No key opens one, as PadForge's chips hold no focus.
    // The chips of the picture's legend, 2D and 3D, have their tooltips here
    // too, each known by its element, and it holds the row's wiring as the
    // legend's strip does (BuildAnnotationDetailContent), up to 480 wide.
    var TIP_DELAY = 1000, TIP_BETWEEN = 100, TIP_SHORT = 73, TIP_FADE = 150, TIP_MARGIN = 15;
    // The tooltip goes under the pointer's box (Popup.cs 2697-2715), which
    // runs from 1 pixel over the pointer to 1 pixel past the cursor's foot,
    // the cursor's height under its hot spot, as GetMouseCursorSize reads it
    // from the cursor itself (2724-2840). A page cannot read the cursor. On Windows' hand, which
    // the chips show (3263), those steps read 32 rows of 48 at 150 percent
    // with the hot spot on the top row, 33 device pixels under the pointer,
    // which is 22 on the page. The box is under the pointer's box, or over
    // it where the screen has no room below (Bottom's pairs for Mouse,
    // 2503-2515), placed by Kit.placePopup.
    var TIP_UNDER = 22;
    var tip = { over: null, owner: null, pending: null, current: null, closing: null, quick: false, quickTimer: 0, seen: false, x: 0, y: 0 };

    function tipOwnerAt(node) {
        var wired = node && node.closest ? node.closest(".pv-legend-chip") : null;
        if (wired) return wired.wiringOf && sec && legendKit() ? wired : null;
        var chip = node && node.closest ? node.closest(".pm-chip") : null;
        return chip && sec && sec.chips && sec.chips.inner.contains(chip) ? chip.getAttribute("data-kind") : null;
    }

    function chipEl(kind) {
        if (typeof kind !== "string") return kind && kind.isConnected ? kind : null;
        return sec && sec.chips ? sec.chips.inner.querySelector('.pm-chip[data-kind="' + kind + '"]') : null;
    }

    function onTipMove(e) {
        if (!sec) return;
        if (e.buttons & 3) { tipDismissAll(); return; }
        tip.seen = true;
        tip.x = e.clientX;
        tip.y = e.clientY;
        if (tip.current && (!chipEl(tip.current.owner) || !inHull(tip.current.hull, tip.x, tip.y))) tipDismissCurrent();
        if (e.target !== tip.over) {
            tip.over = e.target;
            tipBegin(tipOwnerAt(e.target));
        } else if (tip.pending && tip.pending.short) {
            global.clearTimeout(tip.pending.timer);
            if (!tip.current) tipPromote();
            else tip.pending.timer = global.setTimeout(tipPromote, TIP_SHORT);
        }
    }

    function onTipOut(e) {
        if (e.relatedTarget) return;
        tipDismissAll();
        tip.over = null;
        tip.owner = null;
        tip.seen = false;
    }

    function tipBegin(o) {
        if (o === tip.owner) return;
        tip.owner = o;
        if (tip.pending && tip.pending.owner !== o) tipDismissPending();
        if (o === null || (tip.pending && tip.pending.owner === o) || (tip.current && tip.current.owner === o)) return;
        var short = !tip.quick && !!tip.current;
        tip.pending = { owner: o, short: short, timer: 0 };
        if (tip.quick) tipPromote();
        else tip.pending.timer = global.setTimeout(tipPromote, short ? TIP_SHORT : TIP_DELAY);
    }

    // PromotePendingToolTipToCurrent and ShowToolTip (396-485): what is up
    // or waiting closes, a tooltip still fading out goes at once, and the
    // chip's tooltip opens at the pointer.
    function tipPromote() {
        var o = tip.pending ? tip.pending.owner : null;
        tipDismissAll();
        if (o !== null) tipShow(o);
    }

    function tipShow(o) {
        tipResetQuick();
        tipForceClose();
        var chip = null, el = chipEl(o);
        CHIPS.forEach(function (c) { if (c.kind === o) chip = c; });
        if ((!chip && typeof o === "string") || !el || !sec.pad) return;
        var popup = h("div", "pm-tip-popup"), box = h("div", "pm-tip"), inner = h("div", "pm-tip-in");
        popup.appendChild(box);
        box.appendChild(inner);
        inner.appendChild(chip ? chipTipContent(sec.pad, chip) : legendKit().annotationDetail(o.wiringOf, sec.pad, 480));
        document.body.appendChild(popup);
        var at = { left: tip.x, top: tip.y - 1 / (global.devicePixelRatio || 1), right: tip.x, bottom: tip.y + TIP_UNDER };
        var target = { getBoundingClientRect: function () { return at; } };
        Kit.placePopup(popup, target, "bottom", null, TIP_MARGIN);
        if (Kit.animationsOn()) popup.classList.add("opening");
        tip.current = {
            owner: o, chip: chip, popup: popup, inner: inner, target: target, key: chip ? chipTipKey(sec.pad, o) : "",
            size: sizeOf(popup), hull: hullOf([el.getBoundingClientRect(), popup.getBoundingClientRect()])
        };
    }

    function sizeOf(node) {
        var r = node.getBoundingClientRect();
        return r.width + "x" + r.height;
    }

    function tipDismissPending() {
        if (!tip.pending) return;
        global.clearTimeout(tip.pending.timer);
        tip.pending = null;
    }

    // CloseToolTip (562-617): the tooltip fades out and goes, and for the
    // 100 after another opens at once.
    function tipDismissCurrent() {
        var c = tip.current;
        if (!c) return;
        tip.current = null;
        tipForceClose();
        if (Kit.animationsOn()) {
            c.popup.classList.remove("opening");
            c.popup.classList.add("closing");
            tip.closing = { popup: c.popup, timer: global.setTimeout(tipForceClose, TIP_FADE) };
        } else if (c.popup.parentNode) {
            c.popup.parentNode.removeChild(c.popup);
        }
        tipResetQuick();
        tip.quick = true;
        tip.quickTimer = global.setTimeout(tipResetQuick, TIP_BETWEEN);
    }

    function tipDismissAll() {
        tipDismissPending();
        tipDismissCurrent();
    }

    function tipForceClose() {
        var c = tip.closing;
        if (!c) return;
        tip.closing = null;
        global.clearTimeout(c.timer);
        if (c.popup.parentNode) c.popup.parentNode.removeChild(c.popup);
    }

    function tipResetQuick() {
        global.clearTimeout(tip.quickTimer);
        tip.quickTimer = 0;
        tip.quick = false;
    }

    // At unmount the chips leave the page, and their tooltip goes with
    // them, where WPF closes it at the next move once its owner has left
    // the window (MouseHasLeftSafeArea, 910-924).
    function tipReset() {
        tipDismissPending();
        var c = tip.current;
        tip.current = null;
        if (c && c.popup.parentNode) c.popup.parentNode.removeChild(c.popup);
        tipForceClose();
        tipResetQuick();
        tip.over = null;
        tip.owner = null;
        tip.seen = false;
    }

    // After the chips are drawn again, an open tooltip shows the box's rows
    // anew where they changed. It is placed again only when that changes
    // its size, on the pointer's box it opened on (OnWindowResize, Popup.cs
    // 1855-1875, with the box kept from the opening, 2304-2315). Then the
    // element under a still pointer is asked again, as WPF moves the mouse
    // in place when what lies under it may have changed (MouseDevice.cs
    // 862-866, through Synchronize, 872-910).
    function tipFollow() {
        var c = tip.current;
        if (c && c.chip && sec.pad) {
            var key = chipTipKey(sec.pad, c.owner);
            if (key !== c.key) {
                c.key = key;
                c.inner.textContent = "";
                c.inner.appendChild(chipTipContent(sec.pad, c.chip));
                var size = sizeOf(c.popup);
                if (size !== c.size) {
                    c.size = size;
                    Kit.placePopup(c.popup, c.target, "bottom", null, TIP_MARGIN);
                }
            }
        }
        if (!tip.seen) return;
        var node = document.elementFromPoint(tip.x, tip.y);
        if (node !== tip.over) {
            tip.over = node;
            tipBegin(tipOwnerAt(node));
        }
    }

    // The convex hull of the rectangles' corners, by Andrew's monotone
    // chain, the region WPF's ConvexHull holds (1352-1660), and whether a
    // point lies in it or on its edge.
    function hullOf(rects) {
        var pts = [];
        rects.forEach(function (r) {
            pts.push([r.left, r.top], [r.right, r.top], [r.right, r.bottom], [r.left, r.bottom]);
        });
        pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
        function turn(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
        function chain(list) {
            var out = [];
            list.forEach(function (p) {
                while (out.length >= 2 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
                out.push(p);
            });
            out.pop();
            return out;
        }
        return chain(pts).concat(chain(pts.slice().reverse()));
    }

    function inHull(hull, x, y) {
        for (var i = 0; i < hull.length; i++) {
            var a = hull[i], b = hull[(i + 1) % hull.length];
            if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false;
        }
        return true;
    }

    // The list (3828-4318)

    // ListColumn.MinWidth and FoldWidth (PadViewModel.List.cs).
    var COLUMN_MIN = 180, FOLD_WIDTH = 150;

    function buildList() {
        var L = {};
        L.page = h("div", "pm-page");
        L.card = h("div", "pm-card");
        L.head = h("div", "pm-listhead");
        var line = h("div", "pm-line");
        L.gamesSee = h("div", "pm-gamessee", MW.Pad_List_GamesSee);
        L.headCells = h("div", "pm-cells");
        L.headIn = h("div", "pm-cells-in");
        L.headCells.appendChild(L.headIn);
        line.appendChild(L.gamesSee);
        line.appendChild(L.headCells);
        line.appendChild(h("div"));
        L.head.appendChild(line);
        L.wrap = h("div", "pm-tablewrap");
        L.table = h("div", "pm-table");
        L.table.setAttribute("role", "list");
        L.table.setAttribute("aria-label", MW.Pad_Mappings);
        L.hscroll = h("div", "pm-hscroll");
        L.hscroll.setAttribute("aria-label", MW.Pad_List_Scroll);
        L.hscroll.hidden = true;
        L.hinner = h("div");
        L.hscroll.appendChild(L.hinner);
        L.wrap.appendChild(L.table);
        L.wrap.appendChild(L.hscroll);
        L.card.appendChild(L.head);
        L.card.appendChild(L.wrap);
        L.kbm = buildKbm(L.card);
        L.page.appendChild(L.card);
        sec.root.appendChild(L.page);

        L.hscroll.addEventListener("scroll", function () {
            if (!sec || sec.list !== L) return;
            var v = Math.abs(L.hscroll.scrollLeft);
            if (Math.abs(v - sec.st.offset) < 0.5) return;
            sec.st.offset = v;
            L.card.style.setProperty("--pm-off", v + "px");
        });
        swipeCells(L);
        L.table.addEventListener("mousedown", onTableDown);
        L.table.addEventListener("mouseup", onTableUp);
        L.table.addEventListener("click", onTableClick);
        L.table.addEventListener("keydown", onTableKey);
        L.head.addEventListener("click", function (e) {
            // The fold's head runs OpenAwayColumnsCommand (2224,
            // PadViewModel.List.cs 311-321): each device that is not
            // connected gets its column back, which the columns' IsShown
            // brings to the page.
            if (!e.target.closest(".pm-foldhead") || !sec || !sec.pad) return;
            run(sec.pad, "OpenAwayColumnsCommand");
        });
        L.sizer = new ResizeObserver(function () { schedule("layout"); });
        L.sizer.observe(L.table);
        sec.list = L;
        L.page.addEventListener("pointerenter", sendRoom);
        global.addEventListener("focus", sendRoom);
        document.addEventListener("visibilitychange", sendRoom);
    }

    // The box holds one width for a slot's list, the last a page sent, and
    // folds the columns to it. With the list open on two pages, the one in
    // use sends its width again as the person comes to it. The box passes
    // over a width it holds already.
    function sendRoom() {
        if (!sec || !sec.list || document.hidden) return;
        sec.st.sentRoom = -1;
        schedule("layout");
    }

    // A finger drawn sideways over the cells moves them as the bar does. A
    // touch screen draws that bar only while it moves.
    function swipeCells(L) {
        var from = null;
        L.card.addEventListener("pointerdown", function (e) {
            from = e.pointerType === "touch" && !L.hscroll.hidden && e.target.closest(".pm-cells")
                ? { id: e.pointerId, x: e.clientX, left: L.hscroll.scrollLeft } : null;
        });
        L.card.addEventListener("pointermove", function (e) {
            if (from && e.pointerId === from.id) L.hscroll.scrollLeft = from.left + from.x - e.clientX;
        });
        ["pointerup", "pointercancel"].forEach(function (t) { L.card.addEventListener(t, function () { from = null; }); });
    }

    function dropList() {
        if (!sec.list) return;
        dropEditor();
        stop(sec.listOffs);
        dropKbm(sec.list.kbm);
        sec.list.sizer.disconnect();
        global.removeEventListener("focus", sendRoom);
        document.removeEventListener("visibilitychange", sendRoom);
        if (sec.list.page.parentNode) sec.list.page.parentNode.removeChild(sec.list.page);
        sec.list = null;
        sec.rows = [];
        sec.cols = [];
    }

    // The columns: the pad's ListColumns, or the columns the first row's
    // cells hold when the box sends none (FlushList hands every row the same
    // column objects, PadViewModel.List.cs 176-219).
    function columnsOf(pad, rows) {
        if (Array.isArray(pad.ListColumns)) return pad.ListColumns.filter(Boolean);
        var first = rows[0];
        return first ? arr(first.Cells).map(function (c) { return c && c.Column; }).filter(Boolean) : [];
    }

    // A row's open state goes by its output, which is one row's alone.
    function indexOfTarget(target) {
        for (var i = 0; i < sec.rows.length; i++) if (sec.rows[i].TargetSettingName === target) return i;
        return -1;
    }

    var ROW_SHAPE = {
        TargetLabel: 1, TargetSettingName: 1, Cells: 1, ShowsCombine: 1, CombineModeDisplayName: 1,
        Category: 1, SelectedInput: 1, IsRecordable: 1, $commands: 1
    };

    function renderList() {
        var L = sec.list, pad = sec.pad, st = sec.st;
        stop(sec.listOffs);
        var focus = focusKeyOf(document.activeElement);

        var rows = arr(pad.Mappings).filter(Boolean);
        var cols = columnsOf(pad, rows);
        var search = listSearch(pad);
        var shown = rows.filter(function (r) {
            return rowMatchesSearch(r, search) && rowMatchesScope(r, st.scope) && !rowIsLeftOut(pad, r);
        });
        sec.cols = cols;
        sec.rows = shown;
        // A row the search or the scope hides is no longer selected.
        if (st.open !== null && indexOfTarget(st.open) < 0) st.open = null;

        // The name's column (CompactRowOutput) is as wide as the widest name
        // and the 12 after it, and 212 at least. The row's end (ListRowEnd)
        // is Clear and the chevron, 12 before each, and on a closed row
        // whose sources combine, the combine tag 8 before them.
        var family = getComputedStyle(L.table).fontFamily;
        var name = Math.max(212, textWidth(MW.Pad_List_GamesSee, "600 12px " + family) + 12);
        var end = 88;
        shown.forEach(function (r) {
            name = Math.max(name, textWidth(r.TargetLabel || "", "14px " + family) + 12);
            if (r.ShowsCombine === true && st.open !== r.TargetSettingName) {
                end = Math.max(end, 88 + 26 + textWidth(r.CombineModeDisplayName || "", "12px " + family));
            }
        });
        L.card.style.setProperty("--pm-name", name + "px");
        L.card.style.setProperty("--pm-end", end + "px");

        // The head shows while the table has rows (3836-3838).
        L.head.hidden = !shown.length;
        L.table.hidden = !shown.length;
        L.headIn.textContent = "";
        cols.forEach(function (c, i) { L.headIn.appendChild(headCell(c, i)); });

        // The open row's element stays in the table while the rest is drawn
        // again around it, so its body never leaves the page: a picker open
        // in it stays open and the focus stays where it is.
        var keep = sec.ed && sec.ed.el.parentNode;
        if (!keep || keep.parentNode !== L.table) keep = null;
        Array.prototype.slice.call(L.table.childNodes).forEach(function (n) { if (n !== keep) L.table.removeChild(n); });
        sec.keepRow = keep;
        sec.edUsed = false;
        var placed = false;
        function place(el) {
            if (el === keep) placed = true;
            else if (keep && !placed) L.table.insertBefore(el, keep);
            else L.table.appendChild(el);
        }
        var built = [];
        if (hasGamepadRows(sec.type)) {
            // The groups, in the order their rows first come (a
            // PropertyGroupDescription on Category), each with the count of
            // its rows the filter leaves.
            var order = [], byCat = {};
            shown.forEach(function (r, ri) {
                var cat = categoryOf(r);
                if (!byCat[cat]) { byCat[cat] = []; order.push(cat); }
                byCat[cat].push(ri);
            });
            order.forEach(function (cat) {
                place(bandEl(cat, byCat[cat].length));
                if (st.closed[cat] === true) return;
                byCat[cat].forEach(function (ri) { place(built[ri] = rowEl(shown[ri], ri)); });
            });
        } else {
            shown.forEach(function (r, ri) { place(built[ri] = rowEl(r, ri)); });
        }
        sec.keepRow = null;
        if (!sec.edUsed) dropEditor();
        if (keep && !placed && keep.parentNode) keep.parentNode.removeChild(keep);

        // Live state changes in place. A change to what a line holds draws
        // the list again.
        shown.forEach(function (r, ri) {
            var el = built[ri] || null;
            hear(r, "*", function (v, prop) {
                if (prop === "IsInputActive") { if (el) el.classList.toggle("input", v === true); }
                else if (prop === "IsRowRecording") { if (el) el.classList.toggle("recording", v === true); }
                else if (ROW_SHAPE[prop]) schedule("list");
            }, sec.listOffs);
        });
        cols.forEach(function (c) {
            hear(c, "*", function (v, prop) {
                // A column the box folds or opens is laid out again, and
                // anything else it changes draws the list again.
                if (prop === "IsShown") schedule("layout");
                else schedule("list");
            }, sec.listOffs);
        });

        L.shownKey = null;
        layoutList();
        restoreFocus(focus);
    }

    // ListColumnHead (2199-2254): the device's light, its name, and under it
    // its kind or that it is not connected. The fold's head says how many
    // devices it holds, its Name, which ApplyListFold words
    // (PadViewModel.List.cs 345, Pad_List_NotConnected_Format).
    function headCell(c, i) {
        var away = c.IsAway === true;
        var cell = h("div", "pm-hcell" + (away ? " away" : ""));
        cell.setAttribute("data-col", i);
        if (c.IsFold === true) {
            var b = h("button", "ui-button pm-foldhead");
            b.type = "button";
            b.title = MW.Pad_List_ShowNotConnected_Tooltip;
            var words = typeof c.Name === "string" ? c.Name : "";
            b.setAttribute("aria-label", words);
            b.appendChild(h("span", null, words));
            b.appendChild(pathIcon("M 3,1 L 7,5 L 3,9", 10, 10, 1.4));
            cell.appendChild(b);
            return cell;
        }
        var dev = h("div", "pm-hdev");
        var light = h("span", "pm-light" + (c.Device && c.Device.IsSending === true ? " sending" : ""));
        dev.appendChild(light);
        if (c.Device) hear(c.Device, "IsSending", function (v) { light.classList.toggle("sending", v === true); }, sec.listOffs);
        var stack = h("div", "pm-hstack");
        var name = h("div", "pm-hname", c.Name || "");
        name.title = c.Name || "";
        stack.appendChild(name);
        if (c.ShowsType === true) {
            var type = h("div", "pm-htype");
            // KindIcon (2212-2213): the column's glyph, or the drawing a
            // device column copies from its device (PadViewModel.List.cs
            // 200-204), which KindIcon draws from the device's TypeKey.
            var device = c.Kind === "Device" || c.Kind === 0 ? c.Device : null;
            type.appendChild(UI.kindIcon(c.TypeGlyph, device ? device.TypeKey : null, 12));
            type.appendChild(h("span", null, c.TypeName || ""));
            stack.appendChild(type);
        }
        if (away) stack.appendChild(h("div", "pm-haway", MW.Home_Device_NotConnected));
        dev.appendChild(stack);
        cell.appendChild(dev);
        return cell;
    }

    // A group's band (3945-4021), a button that folds and opens the group.
    function bandEl(cat, count) {
        var b = h("button", "pm-band");
        b.type = "button";
        b.setAttribute("data-cat", cat);
        b.setAttribute("aria-expanded", String(sec.st.closed[cat] !== true));
        b.appendChild(pathIcon("M 3.5,5.25 L 7,8.75 L 10.5,5.25", 14, 14, 1.2));
        var at = CATEGORIES.indexOf(cat);
        var title = at >= 0 ? CATEGORY_WORDS[at] : "";
        b.setAttribute("aria-label", title);
        b.appendChild(h("span", "pm-band-title", title));
        b.appendChild(h("span", "pm-band-count", S.format(count === 1 ? MW.Pad_Band_Count_One_Format : MW.Pad_Band_Count_Format, count)));
        return b;
    }

    // A row's line (4084-4147): the output's name, a cell under each
    // column, the combine tag on a closed row whose sources combine, Clear
    // and the chevron, and the rowfire under the line.
    function rowEl(r, ri) {
        var open = sec.st.open === r.TargetSettingName;
        // The open row keeps its element, and with it its body.
        var keep = open && sec.keepRow && sec.ed && sec.ed.row === r ? sec.keepRow : null;
        var row = keep || h("div");
        row.className = "pm-row" + (open ? " open" : "") + (r.IsInputActive === true ? " input" : "")
            + (r.IsRowRecording === true ? " recording" : "");
        row.setAttribute("role", "listitem");
        row.tabIndex = 0;
        row.setAttribute("data-r", ri);
        row.setAttribute("aria-label", r.TargetLabel || "");
        // Enter opens and closes the row that has the keyboard (onTableKey).
        row.setAttribute("aria-expanded", String(open));
        var band = h("div", "pm-lineband");
        var line = h("div", "pm-line");
        line.appendChild(h("div", "pm-name", r.TargetLabel || ""));
        var cells = h("div", "pm-cells"), inner = h("div", "pm-cells-in");
        arr(r.Cells).forEach(function (c, ci) { if (c) inner.appendChild(cellEl(r, c, ci)); });
        cells.appendChild(inner);
        line.appendChild(cells);

        var end = h("div", "pm-end");
        if (r.ShowsCombine === true && !open) {
            var tag = h("span", "pm-combine", r.CombineModeDisplayName || "");
            tag.title = MW.Pad_CombineChip_Tooltip;
            end.appendChild(tag);
        }
        // Clear (RowActionButton, 81-91) is a Tab stop on the open row only.
        var clear = h("button", "pm-rowbtn pm-clear");
        clear.type = "button";
        clear.title = MW.Common_Clear;
        clear.setAttribute("aria-label", MW.Common_Clear);
        clear.tabIndex = open ? 0 : -1;
        clear.disabled = !offers(r, "ClearCommand");
        clear.appendChild(pathIcon("M 4,4 L 12,12 M 12,4 L 4,12", 16, 16, 1.2));
        end.appendChild(clear);
        // The chevron (RowIconButton, 76-80): down on a closed row, up on an
        // open one, never a Tab stop.
        var chevron = h("button", "pm-rowbtn pm-chevron");
        chevron.type = "button";
        chevron.title = MW.Pad_HeaderOptions;
        chevron.setAttribute("aria-label", MW.Pad_HeaderOptions);
        chevron.setAttribute("aria-expanded", String(open));
        chevron.tabIndex = -1;
        chevron.appendChild(pathIcon("M 1,3 L 5,7 L 9,3", 10, 10, 1.4));
        end.appendChild(chevron);
        line.appendChild(end);

        band.appendChild(line);
        band.appendChild(h("div", "pm-fire"));
        var old = keep ? keep.querySelector(":scope > .pm-lineband") : null;
        if (old) row.replaceChild(band, old);
        else row.insertBefore(band, row.firstChild);
        // The open row's options stand under its line (RowDetailsTemplate,
        // 4272-4284).
        if (open) {
            var body = editorFor(r);
            if (body.parentNode !== row) row.appendChild(body);
        }
        return row;
    }

    // ListCell (2148-2193). A click on a cell of a connected device asks the
    // box to record for the row from that device, so the hand and the
    // tooltip show once the box offers it.
    function cellEl(r, c, ci) {
        var col = c.Column, at = sec.cols.indexOf(col);
        var away = !!col && col.IsAway === true, fold = !!col && col.IsFold === true;
        var el = h("div", "pm-cell" + (away ? " away" : ""));
        el.setAttribute("data-c", ci);
        el.setAttribute("data-col", at);
        if (!away && !fold && offers(sec.pad, "ListCellRecordRequested")) {
            el.classList.add("records");
            el.title = S.format(MW.Pad_List_Cell_Tooltip, r.TargetLabel || "");
        }
        var tags = h("div", "pm-tags");
        arr(c.Tags).forEach(function (t, ti) { if (t) tags.appendChild(tagEl(t, ti)); });
        el.appendChild(tags);
        if (c.HasCount === true) el.appendChild(h("span", "pm-count", String(c.Count)));
        hear(c, "*", function () { schedule("list"); }, sec.listOffs);
        return el;
    }

    // ListTag (2104-2140): a key's word, the input's name and a direction
    // in the pill, then the live level's bar and number, then the mode.
    function tagEl(t, ti) {
        var el = h("span", "pm-tag");
        el.setAttribute("data-t", ti);
        var name = h("span", "pm-tag-name");
        if (t.Word) name.appendChild(h("span", "pm-tag-word", t.Word));
        name.appendChild(h("span", "pm-tag-text", t.Text || ""));
        // The direction reads left to right in any language (2122).
        if (t.Direction) name.appendChild(h("span", "pm-tag-dir", t.Direction)).dir = "ltr";
        el.appendChild(name);
        var barEl = null, level = null;
        if (t.ShowsLevel === true) {
            barEl = h("span", "pm-bar");
            barEl.appendChild(h("b"));
            if (t.IsCentered === true) barEl.appendChild(h("i"));
            setLevelBar(barEl, t.Level, t.IsCentered === true);
            el.appendChild(barEl);
            level = h("span", "pm-tag-level", t.LevelText || "");
            el.appendChild(level);
        }
        if (t.Mode) el.appendChild(h("span", "pm-tag-mode", t.Mode));
        hear(t, "*", function (v, prop) {
            if (prop === "Level") { if (barEl) setLevelBar(barEl, v, t.IsCentered === true); }
            else if (prop === "LevelText") { if (level) level.textContent = v || ""; }
            else schedule("list");
        }, sec.listOffs);
        return el;
    }

    // The room the row's cells have goes to the box as the head cells' width
    // (ListHeadCells_SizeChanged, PadPage.xaml.cs 2193-2200), where
    // ApplyListFold folds the columns of the devices that are not connected
    // when they do not fit (PadViewModel.List.cs 323-357), and the columns'
    // IsShown say which the page draws. Then ListCellsPanel's widths: a
    // column with a fixed width keeps it, and the rest share what is left,
    // 180 each at least. When the columns need more than the room, the cells
    // scroll sideways under one bar (4292-4318).
    function layoutList() {
        var L = sec.list, st = sec.st, cols = sec.cols || [];
        if (!L) return;
        // The head ends where the rows end (SyncListHeadInset, PadPage.xaml.cs
        // 2212-2221).
        var inset = Math.max(0, L.table.offsetWidth - L.table.clientWidth);
        if (L.head.style.paddingInlineEnd !== inset + "px") L.head.style.paddingInlineEnd = inset + "px";
        if (!L.head.hidden) {
            var w = L.headCells.clientWidth;
            if (w > 0) st.room = w;
        }
        var room = st.room || 0;
        // A new graph brings the pad anew, from a box that may have started
        // again with no width, so the width goes again.
        if (room > 0 && sec.pad && (Math.abs(room - st.sentRoom) >= 0.5 || st.sentPad !== sec.pad)) {
            st.sentRoom = room;
            st.sentPad = sec.pad;
            run(sec.pad, "ListHeadCells_SizeChanged", { width: room });
        }

        var all = 0, away = 0, folded = false;
        cols.forEach(function (c) {
            if (c.IsFold === true) {
                folded = c.IsShown === true;
                return;
            }
            all++;
            if (c.IsAway === true) away++;
        });
        var shown = cols.map(function (c) { return c.IsShown !== false; });

        var fixed = 0, sharing = 0;
        cols.forEach(function (c, i) {
            if (!shown[i]) return;
            if (typeof c.FixedWidth === "number") fixed += c.FixedWidth;
            else sharing++;
        });
        var each = sharing ? Math.max(COLUMN_MIN, (room - fixed) / sharing) : 0;
        var widths = [];
        cols.forEach(function (c, i) {
            if (shown[i]) widths.push((typeof c.FixedWidth === "number" ? c.FixedWidth : each) + "px");
        });
        L.card.style.setProperty("--pm-cols", widths.length ? widths.join(" ") : "none");

        var flags = shown.join(",");
        if (flags !== L.shownKey) {
            L.shownKey = flags;
            Array.prototype.forEach.call(L.headIn.children, function (el) { el.hidden = !shown[+el.getAttribute("data-col")]; });
            Array.prototype.forEach.call(L.table.querySelectorAll(".pm-cell"), function (el) {
                var at = +el.getAttribute("data-col");
                el.hidden = !(at >= 0 && shown[at]);
            });
        }

        var count = all - (folded ? away : 0);
        var needs = count * COLUMN_MIN + (folded ? FOLD_WIDTH : 0);
        var max = room > 0 ? Math.max(0, needs - room) : 0;
        if (max < 0.5) max = 0;
        if (st.offset > max) st.offset = max;
        var scrolls = max > 0;
        L.card.classList.toggle("hscroll", scrolls);
        L.hscroll.hidden = !scrolls;
        if (scrolls) {
            // The bar stands under the cells, whose heads show whenever a
            // column does.
            var rtl = getComputedStyle(L.hscroll).direction === "rtl";
            var over = L.wrap.getBoundingClientRect(), cells = L.headCells.getBoundingClientRect();
            var before = cells.left - over.left, after = over.right - cells.right;
            L.hscroll.style.insetInlineStart = (rtl ? after : before) + "px";
            L.hscroll.style.insetInlineEnd = (rtl ? before : after) + "px";
            L.hinner.style.width = (room + max) + "px";
            // A right-to-left bar counts its offset down from 0.
            var sign = rtl ? -1 : 1;
            if (Math.abs(L.hscroll.scrollLeft - sign * st.offset) > 0.5) L.hscroll.scrollLeft = sign * st.offset;
        }
        L.card.style.setProperty("--pm-off", st.offset + "px");
    }

    // The row a key or a click reached, and what part of it held the focus,
    // so the focus comes back to the same place when the list is drawn again.
    function focusKeyOf(el) {
        var L = sec.list;
        if (!L || !el || !L.card.contains(el)) return null;
        // The open row's body stays in the page, and what holds the focus in
        // it keeps it.
        if (sec.ed && sec.ed.el.contains(el)) return { editor: el };
        var band = el.closest(".pm-band");
        if (band) return { band: band.getAttribute("data-cat") };
        if (el.closest(".pm-foldhead")) return { fold: true };
        var row = el.closest(".pm-row");
        if (!row) return null;
        var r = sec.rows[+row.getAttribute("data-r")];
        if (!r) return null;
        return {
            target: r.TargetSettingName,
            part: el.classList.contains("pm-clear") ? "clear" : el.classList.contains("pm-chevron") ? "chevron" : "row"
        };
    }

    function restoreFocus(k) {
        if (!k) return;
        var L = sec.list, el = null;
        if (k.editor) {
            if (k.editor.isConnected && document.activeElement !== k.editor) el = k.editor;
        } else if (k.band) {
            Array.prototype.some.call(L.table.querySelectorAll(".pm-band"), function (b) {
                if (b.getAttribute("data-cat") === k.band) { el = b; return true; }
                return false;
            });
        } else if (k.fold) {
            el = L.head.querySelector(".pm-foldhead");
        } else {
            var ri = indexOfTarget(k.target);
            var row = ri >= 0 ? L.table.querySelector('.pm-row[data-r="' + ri + '"]') : null;
            if (row) el = k.part === "clear" ? row.querySelector(".pm-clear") : k.part === "chevron" ? row.querySelector(".pm-chevron") : row;
        }
        if (el && !el.disabled && !el.hidden) el.focus({ preventScroll: true });
    }

    // Opening a row selects it and makes it the picked one
    // (MappingDataGrid_SelectionChanged, PadPage.xaml.cs 6768-6805), and
    // brings it into view. Closing it leaves the pick as it is (6786). One
    // row is open at a time. A new pick in the list opens the folded group
    // that holds the row (SyncPickedRowSelection, 1899-1915, run on
    // PickedTarget's change, 4483-4486).
    function setOpen(target) {
        var st = sec.st;
        st.open = target || null;
        if (st.open && pick(st.open) && isList()) syncPicked();
        renderList();
        if (!st.open) return;
        var ri = indexOfTarget(st.open);
        var row = ri >= 0 ? sec.list.table.querySelector('.pm-row[data-r="' + ri + '"]') : null;
        if (row) row.scrollIntoView({ block: "nearest" });
    }

    // PickedTarget's setter (PadViewModel.Sections.cs 272-291): the same
    // name changes nothing. Another takes the box's refusal off the line
    // (ClearRecordRefusal), and under the picture the hidden table's rows
    // become the picked control's, so its selection is the picked row or
    // none (followPick). The bar and the line follow (RaisePickedChanged,
    // 470-480). True when the pick changed.
    function pick(target) {
        var st = sec.st;
        var t = typeof target === "string" && target ? target : null;
        if (st.picked === t) return false;
        st.picked = t;
        st.refusalHidden = true;
        if (!isList()) followPick();
        schedule("picked");
        return true;
    }

    // Under the picture the table holds the picked control's rows and no
    // others (ApplyMappingPickerFilter, PadViewModel.cs 1708-1733), and its
    // selection is the picked row (SyncPickedRowSelection), or none with no
    // pick.
    function followPick() {
        var row = rowOfTarget(sec.pad, sec.st.picked);
        sec.st.open = row ? row.TargetSettingName : null;
    }

    // RowOption (SearchNavigator.cs): the row a row option's result opens,
    // with its details shown. A row the list hides empties the list's box and
    // its scope first, and a folded group that holds it opens. The body of the
    // open row, which holds its options, or null until it is there: Search
    // asks each frame (shell/landing.js).
    global.padforge.mappings = {
        openRow: function (row) {
            if (!row || !sec || !isList() || !sec.list) return null;
            var target = row.TargetSettingName;
            if (!rowOfTarget(sec.pad, target)) return null;
            if (!rowMatchesSearch(row, listSearch(sec.pad)) || !rowMatchesScope(row, sec.st.scope)) {
                sec.st.scope = "All";
                if (listSearch(sec.pad)) write(sec.pad, "MappingInputSearch", "");
                renderHead();
                return null;
            }
            if (openGroupOf(row) || sec.st.open !== target) setOpen(target);
            return sec.ed && sec.ed.row === row && sec.ed.el.isConnected ? sec.ed.el : null;
        }
    };

    // OpenGroupOf (PadPage.xaml.cs 1911-1920 at 87cb34a07): opens the folded
    // group that holds a row. True when it was folded.
    function openGroupOf(row) {
        var cat = categoryOf(row);
        if (!hasGamepadRows(sec.type) || sec.st.closed[cat] !== true) return false;
        sec.st.closed[cat] = false;
        return true;
    }

    // SyncPickedRowSelection (PadPage.xaml.cs 1899-1915) in the list: the
    // picked row opens, and a folded group that holds it opens. A row the
    // search or the scope hides is left as it is. True when anything
    // changed.
    function syncPicked() {
        var st = sec.st;
        var r = rowOfTarget(sec.pad, st.picked);
        if (!r || !rowMatchesSearch(r, listSearch(sec.pad)) || !rowMatchesScope(r, st.scope) || rowIsLeftOut(sec.pad, r)) return false;
        var changed = openGroupOf(r);
        if (st.open !== r.TargetSettingName) {
            st.open = r.TargetSettingName;
            changed = true;
        }
        return changed;
    }

    // CurrentRecordingTarget's setter (PadViewModel.cs 8728-8747): a
    // recording that starts picks its control and takes the box's refusal
    // off the line. In the list the picked row opens (SyncPickedRowSelection
    // after the pick, PadPage.xaml.cs 4483-4486), except for the recording a
    // cell's click asked for, which leaves its row as it is (2160-2165,
    // keepClosed). The line follows a recording that starts or ends.
    function onRecordingTarget(value) {
        if (isText(value)) {
            var keep = sec.keepClosed;
            sec.keepClosed = null;
            var changed = pick(value);
            sec.st.refusalHidden = true;
            if (changed && isList()) {
                var row = rowOfTarget(sec.pad, value);
                var kept = !!keep && keep.until >= Date.now() && !!row && row.TargetSettingName === keep.target;
                if (!kept && syncPicked()) schedule("list");
            }
        }
        schedule("line");
    }

    // The keys a keyboard-mapped slot uses (KeyStaysOutOfMappings,
    // PadPage.xaml.cs 5742-5747): they do nothing on a row.
    function staysOut(e) {
        var c = e.code || "";
        return /^Arrow(Up|Down|Left|Right)$/.test(c) || c === "PageUp" || c === "PageDown" || c === "Home" || c === "End"
            || /^Key[A-Z]$/.test(c) || /^Digit[0-9]$/.test(c) || /^Numpad[0-9]$/.test(c);
    }

    // MappingRow_PreviewMouseLeftButtonDown (PadPage.xaml.cs 6703-6714): a
    // click on a closed row's line opens it, but not on its buttons or its
    // cells. The click leaves no focus on the row, so a key the slot maps,
    // pressed to test the mapping, never reaches the table.
    function onTableDown(e) {
        if (e.button !== 0 || !sec) return;
        var t = e.target;
        // A click on an open row is its controls' own.
        if (t.closest(".pm-details")) { sec.cellDown = null; return; }
        var cell = t.closest(".pm-cell");
        sec.cellDown = cell;
        var row = t.closest(".pm-row");
        if (!row || t.closest("button, input, select, textarea, a")) return;
        e.preventDefault();
        var active = document.activeElement;
        if (active && active !== document.body && sec.list.table.contains(active)) active.blur();
        if (row.classList.contains("open") || cell) return;
        var r = sec.rows[+row.getAttribute("data-r")];
        if (r) setOpen(r.TargetSettingName);
    }

    // ListCell_MouseLeftButtonUp (PadPage.xaml.cs 2151-2173): a click that
    // began and ended on one cell asks to record for the row from the
    // cell's device, on a tag that input again. The fold's cell, a cell of
    // a device that is not connected and a row that cannot record ask
    // nothing.
    function onTableUp(e) {
        if (e.button !== 0 || !sec) return;
        var down = sec.cellDown;
        sec.cellDown = null;
        var cellNode = e.target.closest(".pm-cell");
        if (!cellNode || cellNode !== down) return;
        var row = cellNode.closest(".pm-row");
        var r = row ? sec.rows[+row.getAttribute("data-r")] : null;
        var c = r ? arr(r.Cells)[+cellNode.getAttribute("data-c")] : null;
        var col = c && c.Column;
        if (!col || r.IsRecordable !== true || col.IsFold === true || col.IsAway === true) return;
        if (!offers(sec.pad, "ListCellRecordRequested")) return;
        var tagNode = e.target.closest(".pm-tag");
        var tag = tagNode && cellNode.contains(tagNode) ? arr(c.Tags)[+tagNode.getAttribute("data-t")] : null;
        var dev = col.Device;
        // The recording makes the row the picked one and leaves it closed or
        // open as it is (_keepPickedRowClosed, 2160-2165). PadForge's
        // recording starts inside the click. The box's answer comes a moment
        // later, so the row stays as it is for the answer that comes within
        // that moment.
        sec.keepClosed = { target: r.TargetSettingName, until: Date.now() + SETTLE_MS };
        bm().invoke(sec.pad, "ListCellRecordRequested", {
            Row: { $ref: r.$id },
            Tag: tag && tag.$id !== undefined ? { $ref: tag.$id } : null,
            Device: dev && dev.InstanceGuid ? dev.InstanceGuid : EMPTY_GUID
        });
    }

    function onTableClick(e) {
        if (!sec) return;
        var t = e.target;
        if (t.closest(".pm-details")) return;
        var band = t.closest(".pm-band");
        if (band) {
            // ListGroup_Toggled: the band folds or opens its group.
            var cat = band.getAttribute("data-cat");
            sec.st.closed[cat] = sec.st.closed[cat] !== true;
            renderList();
            return;
        }
        var row = t.closest(".pm-row");
        var r = row ? sec.rows[+row.getAttribute("data-r")] : null;
        if (!r) return;
        // MappingRowToggle_Click (6738-6742): the chevron opens the row, and
        // closes the open one.
        if (t.closest(".pm-chevron")) setOpen(sec.st.open === r.TargetSettingName ? null : r.TargetSettingName);
        // Clear empties the row and leaves it open or closed as it is.
        else if (t.closest(".pm-clear")) run(r, "ClearCommand");
    }

    // MappingRow_PreviewKeyDown (PadPage.xaml.cs 6751-6766): on the row
    // itself, Enter or Space opens and closes it, and the keys a slot maps
    // do nothing. Alt+Space is not Space.
    function onTableKey(e) {
        if (!sec) return;
        var row = e.target;
        if (!row.classList || !row.classList.contains("pm-row")) return;
        if (staysOut(e)) { e.preventDefault(); return; }
        if (e.key !== "Enter" && !(e.key === " " && !e.altKey)) return;
        e.preventDefault();
        var r = sec.rows[+row.getAttribute("data-r")];
        if (r) setOpen(sec.st.open === r.TargetSettingName ? null : r.TargetSettingName);
    }

    // The open row's body (MappingRowPanel, PadPage.xaml 1537-2077)
    //
    // It stands under the open row's line (RowDetailsTemplate, 4272-4284):
    // the head that names the columns once, a line for each source
    // (SourceLine, 1276-1530), Add Source, and the output. It lives while
    // its row stays open, and the list drawn again puts the same body back,
    // so nothing in it loses its place or its focus. Values change in
    // place. A source's line is the source itself, the row for the row's
    // first source, with its mode kept on its ModeHolder and its shaping on
    // its ShapingHolder, as the box sends them.

    var GLYPH_GAMEPAD = String.fromCharCode(0xE7FC), GLYPH_STOP = String.fromCharCode(0xE71A);

    // SourceLinePanel's widths (Controls/SourceLinePanel.cs 51-86): a box
    // narrower than the columns at their widths, with Source at its least,
    // is narrow, and in it the device's column is 230.
    var SL_LETTER = 30, SL_DEVICE = 262, SL_NARROW_DEVICE = 230, SL_MODE = 208, SL_REMOVE = 84;
    // Source's least on the line: its picker at 140, Record, Clear and the
    // space around them. In PadForge's 240 the picker is cut there.
    var SL_PICKER = 140, SL_PARTS = 288;

    // What Source and Remove need beside each other: those widths, or more
    // where the page's language has a longer word for Record or Remove.
    function lineNeeds(ed) {
        function width(selector) {
            var part = ed.linesEl ? ed.linesEl.querySelector(selector) : null;
            return part ? Math.ceil(part.getBoundingClientRect().width) : 0;
        }
        return {
            source: Math.max(SL_PARTS, SL_PICKER + 8 + width(".sl-ownrecord") + 8 + width(".sl-own > .pm-lineclear") + 12),
            remove: Math.max(SL_REMOVE, width(".sl-remove") + 8)
        };
    }

    function narrowBelow(letters, needs) {
        return (letters ? SL_LETTER : 0) + SL_DEVICE + SL_MODE + needs.source + 92 + 92 + 112 + needs.remove;
    }

    // What a part of the body holds open: the box's listeners, its command
    // buttons, the objects whose commands it follows, and its pickers of
    // inputs.
    function newBag() { return { offs: [], cmds: [], watched: [], pickers: [] }; }

    function dropBag(bag) {
        stop(bag.offs);
        bag.cmds = [];
        bag.watched = [];
        bag.pickers = [];
    }

    // A control that asked the box to write shows the box's value again a
    // moment later, as a WPF binding reads its source back. The box answers
    // a set it applies with the value the member then holds, and drops one
    // it cannot apply with no answer, which would leave the control at a
    // value the box never took.
    var SETTLE_MS = 400;

    // Runs fn that moment later, while the body still stands.
    function settle(ed, fn) {
        var id = global.setTimeout(function () {
            var at = ed.timers.indexOf(id);
            if (at >= 0) ed.timers.splice(at, 1);
            if (sec && sec.ed === ed) fn();
        }, SETTLE_MS);
        ed.timers.push(id);
    }

    function edWrite(ed, obj, prop, value, redraw) {
        write(obj, prop, value);
        settle(ed, function () { redraw(obj[prop]); });
    }

    // A button for a command: usable while the box offers the command and
    // the button's own condition, when it has one, holds.
    function cmdButton(bag, b, obj, cmd, arg, when) {
        var c = { el: b, obj: obj, cmd: cmd, when: when || null };
        bag.cmds.push(c);
        syncCmd(c);
        b.addEventListener("click", function () { run(obj, cmd, arg); });
        if (obj && bag.watched.indexOf(obj) < 0) {
            bag.watched.push(obj);
            hear(obj, "$commands", function () { bag.cmds.forEach(syncCmd); }, bag.offs);
        }
        return b;
    }

    function syncCmd(c) {
        c.el.disabled = !(offers(c.obj, c.cmd) && (!c.when || c.when()));
    }

    // SettingResetButton (Controls/SettingResetButton.cs): the shared reset,
    // its tooltip Reset and the setting's name. ResetSettingCommand takes the
    // setting's name. The other resets have commands of their own. Two
    // resets on one line that run one command take their AutomationIds as
    // their keys.
    function resetButton(bag, obj, cmd, arg, label, ek) {
        var b = h("button", "ui-button quiet-reset");
        b.type = "button";
        b.setAttribute("data-ui", "SettingResetButton");
        b.setAttribute("data-setting-label", label || "");
        b.setAttribute("data-ek", ek || "reset-" + (arg || cmd));
        return cmdButton(bag, b, obj, cmd, arg);
    }

    function shownBy(bag, el, obj, prop) {
        function draw() { el.hidden = !obj || obj[prop] !== true; }
        draw();
        hear(obj, prop, draw, bag.offs);
    }

    // SwitchCheckBox (ControllerIcons.xaml 1004-1044): a check box drawn as
    // a 40 by 22 switch, its words its name for a screen reader.
    function switchBox(ed, bag, obj, prop, words) {
        var lab = h("label", "switch-check-box");
        var input = h("input");
        input.type = "checkbox";
        input.setAttribute("aria-label", words);
        var track = h("span", "sw-track");
        track.appendChild(h("span", "sw-knob"));
        lab.appendChild(input);
        lab.appendChild(track);
        function shown(v) { input.checked = v === true; }
        shown(obj[prop]);
        input.addEventListener("change", function () { edWrite(ed, obj, prop, input.checked, shown); });
        hear(obj, prop, shown, bag.offs);
        lab.input = input;
        lab.setEnabled = function (on) {
            input.disabled = !on;
            lab.classList.toggle("disabled", !on);
        };
        return lab;
    }

    // LinePicker (PadPage.xaml 728-734): the shared ComboBox, 34 tall at the
    // least, on which the keys a slot maps do nothing while it is closed
    // (#61): the arrows, Page Up and Down, Home, End, the letters and the
    // digits (MappingComboBox_PreviewKeyDown and KeyStaysOutOfMappings,
    // PadPage.xaml.cs 5722-5747). LineInputPicker (735-752) is 36.
    function linePicker(cls, label, tip) {
        var s = h("select", cls);
        s.setAttribute("data-ui", "ComboBox");
        s.setAttribute("data-closed-keys", "mappings");
        if (label) s.setAttribute("aria-label", label);
        if (tip) s.setAttribute("data-tip", tip);
        return s;
    }

    // A plain ComboBox on a line, with Padding 4,2 (1184, 1250). The keys
    // change the pick of a closed one, as on any WPF ComboBox.
    function plainPicker(label, tip) {
        var s = h("select", "pm-plainpicker");
        s.setAttribute("data-ui", "ComboBox");
        if (label) s.setAttribute("aria-label", label);
        if (tip) s.setAttribute("data-tip", tip);
        return s;
    }

    // Chooses the option whose value is v, or none.
    function chooseValue(s, v) {
        var want = v == null ? null : String(v), at = -1;
        for (var i = 0; i < s.options.length; i++) {
            if (s.options[i].value === want) { at = i; break; }
        }
        if (s.selectedIndex !== at) s.selectedIndex = at;
        UI.refresh(s);
    }

    // A picker of values (SelectedValuePath="Value"): an option for each
    // item of obj[listProp] by its name, and in the open list the item's
    // line under it where the picker's template shows one. A LinePicker
    // unless it is plain. o.search is the text TextSearch reads from each
    // item where it is not the name.
    function valuePicker(ed, bag, obj, prop, listProp, o) {
        var s = o.plain ? plainPicker(o.label, o.tip) : linePicker("pm-linepicker", o.label, o.tip);
        if (o.ek) s.setAttribute("data-ek", o.ek);
        if (o.minWidth) s.style.minWidth = o.minWidth + "px";
        // A template that names each choice over its line shows the name in
        // the closed box too, inside its StackPanel (pad-mappings.css).
        if (o.describe) s.classList.add("pm-described");
        var nameKey = o.name || "Name";
        function fill() {
            s.textContent = "";
            arr(obj[listProp]).forEach(function (it) {
                if (!it) return;
                var opt = h("option", null, it[nameKey] == null ? "" : String(it[nameKey]));
                opt.value = it.Value == null ? "" : String(it.Value);
                if (o.describe && it.Description) opt.setAttribute("data-description", it.Description);
                if (o.search != null) opt.setAttribute("data-search-text", o.search);
                s.appendChild(opt);
            });
            chooseValue(s, obj[prop]);
        }
        fill();
        s.addEventListener("change", function () {
            var it = arr(obj[listProp]).filter(function (x) { return !!x && String(x.Value) === s.value; })[0];
            if (it) edWrite(ed, obj, prop, it.Value, function (now) { chooseValue(s, now); });
        });
        hear(obj, prop, function (v) { chooseValue(s, v); }, bag.offs);
        hear(obj, listProp, fill, bag.offs);
        return s;
    }

    // The choices a picker of inputs offers (ApplyMappingPickerFilter,
    // PadViewModel.cs 1676-1693): the slot's device filter, and its search
    // while the list shows, narrow what it offers, never what the source
    // holds (padforge.pad.pickerFilter). Each device's choices stand under its
    // name (InputGroupHead, 811-818) in the order the devices first come.
    // The Source picker's entries carry a mouse family's line, where it has
    // one, under its name (SourceInputChoice). The Steer Input picker's
    // list is a line's own (MouseTravelLine.SteerInputs), which no filter
    // narrows. No picker offers the inputs the page leaves out, on every row
    // or on the source's own (padforge.pad.leftOutInput in pages/pad.js).
    function fillChoices(p) {
        var s = p.select;
        var filter = p.unfiltered ? null : filterOf();
        var leftOut = global.padforge && global.padforge.pad && global.padforge.pad.leftOutInput;
        s.textContent = "";
        var groups = Object.create(null);
        arr(p.list()).forEach(function (c) {
            if (!c || c.$id === undefined || (leftOut && leftOut(c, p.target))) return;
            if (filter && !pickerFilter().matches(c, filter)) return;
            var label = c.DeviceLabel == null ? "" : String(c.DeviceLabel);
            var g = groups[label];
            if (!g) {
                g = groups[label] = h("optgroup");
                g.label = label;
                s.appendChild(g);
            }
            var opt = h("option", null, c.DisplayName == null ? "" : String(c.DisplayName));
            opt.value = String(c.$id);
            if (p.describe && c.HasDescription === true && c.Description) opt.setAttribute("data-description", c.Description);
            g.appendChild(opt);
        });
        chooseChoice(s, p.chosen());
    }

    function chooseChoice(s, c) { chooseValue(s, c && c.$id !== undefined ? c.$id : null); }

    function refillPickers(ed) { ed.lines.pickers.forEach(fillChoices); }

    function syncPickerFilter(ed) {
        var k = filterOf().key;
        if (k === ed.filterKey) return;
        ed.filterKey = k;
        refillPickers(ed);
    }

    // SourceInputChoice (PadPage.xaml 761-809): an entry of the Source
    // picker, at most 460 wide. Its name is cut short with an ellipsis. In
    // the open list a mouse family's entry shows under its name what the
    // family does (DescriptionLine, 789-790), at 12 in the secondary text,
    // 1 under the name, and 12 to the right of its words its Preview
    // (765-769): 28 tall at the least, padded 12,2, its word at 13. While
    // Preview pins the family the gauge stands there instead (770-786),
    // 132 wide, padded 8, corners 6, a line of 1 in the soft steel line on
    // the steel ground: the line that it previews, at 12 in the secondary
    // text, a track of half a circle drawn 6 wide in the steel line with
    // the lit arc over it in ember (776-779), and the words of where the
    // family holds the stick, read out as they change. The closed box shows
    // the name alone, as the parts under it bind to a ComboBoxItem only
    // the open list has (data-box-words).
    //
    // Preview keeps its press, as a button in a ComboBoxItem marks it
    // handled (ButtonBase.cs 413-418), so the entry is not picked and the
    // list stays open, and it sends MousePreview_Click with the entry and
    // the picker's line (PadPage.xaml.cs 5674-5690). The box pins the
    // family, or lets it go when it is pinned already (PinCommand,
    // MouseFamilyPreview.cs 103-120), and MouseFamilyPreview on the root
    // then names the pinned entry, its value and its words. The entry's
    // IsPreviewing, which the markup reads, is true while the preview pins
    // it (Pin and Stop, 122-163).
    var previewViews = [];

    function sourceItemView(line) {
        return function (o) {
            var m = bm(), c = m && m.byId ? m.byId(+o.value) : null;
            var dock = h("div", "pm-src-item");
            var words = dock.appendChild(h("div", "pm-src-words"));
            words.appendChild(h("div", "pm-src-name", o.textContent));
            var said = o.getAttribute("data-description");
            if (said) words.appendChild(h("div", "pm-src-description", said));
            if (c && c.HasPreview === true) {
                var side = dock.appendChild(h("div", "pm-src-side"));
                var button = side.appendChild(h("button", "ui-button pm-src-preview", MW.Mapping_Preview));
                button.type = "button";
                button.tabIndex = -1;
                button.title = MW.Mapping_Preview_Tooltip;
                button.setAttribute("aria-label", MW.Mapping_Preview);
                button.setAttribute("data-own-press", "");
                button.addEventListener("click", function () {
                    if (sec && sec.pad && line && line.$id !== undefined)
                        run(sec.pad, "MousePreview_Click", { $ref: c.$id, line: { $ref: line.$id } });
                });
                var gauge = side.appendChild(h("div", "pm-src-gauge"));
                gauge.appendChild(h("div", "pm-src-gauge-words", MW.Mapping_Preview_Moving));
                var art = svgEl("svg", { width: 114, height: 60, viewBox: "0 0 114 60", "class": "pm-src-gauge-art", "aria-hidden": "true" });
                art.appendChild(svgEl("path", { d: "M 10,52 A 47,47 0 0 1 104,52", "class": "pm-src-gauge-track" }));
                var arc = art.appendChild(svgEl("path", { d: "", "class": "pm-src-gauge-arc" }));
                gauge.appendChild(art);
                var caption = gauge.appendChild(h("div", "pm-src-gauge-words"));
                caption.setAttribute("aria-live", "polite");
                var view = { choice: c, button: button, gauge: gauge, arc: arc, caption: caption };
                previewViews.push(view);
                syncPreview(view);
            }
            return dock;
        };
    }

    // ArcOf (MouseFamilyPreview.cs 287-306), the Path the gauge's lit arc
    // binds (Arc, 96-99): a half circle of radius 47 centered at (57, 52), lit
    // from its top toward the side the value leans, a quarter of the circle
    // at full deflection, and nothing under 0.005.
    function previewArc(value) {
        var cx = 57, cy = 52, r = 47;
        var v = typeof value === "number" && isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
        if (Math.abs(v) < 0.005) return "";
        var a = v * Math.PI / 2;
        return "M " + cx + "," + (cy - r) + " A " + r + "," + r + " 0 0 " + (v > 0 ? 1 : 0) + " "
            + (cx + r * Math.sin(a)) + "," + (cy - r * Math.cos(a));
    }

    function syncPreview(view) {
        var m = bm(), root = m && m.root ? m.root() : null, fp = root ? root.MouseFamilyPreview : null;
        var pinned = !!fp && !!fp.Pinned && fp.Pinned.$id === view.choice.$id;
        view.button.hidden = pinned;
        view.gauge.hidden = !pinned;
        if (!pinned) return;
        view.arc.setAttribute("d", previewArc(fp.Value));
        var words = typeof fp.Caption === "string" ? fp.Caption : "";
        if (view.caption.textContent !== words) view.caption.textContent = words;
    }

    // The open list's entries follow the preview. An entry a list no longer
    // shows goes from previewViews here, and as its list closes.
    function syncPreviews() {
        dropPreviews();
        previewViews.forEach(syncPreview);
    }

    function dropPreviews() { previewViews = previewViews.filter(function (view) { return view.gauge.isConnected; }); }

    // A LineInputPicker over a list of inputs, choosing obj[prop]
    // (SelectedItem). A list of the line's own is drawn again when the line
    // sends it.
    function inputPicker(ed, obj, prop, listOf, o) {
        var bag = ed.lines;
        var s = linePicker("pm-inputpicker", o.label, o.tip);
        if (o.width) s.classList.add("fixed");
        if (o.width) s.style.width = o.width + "px";
        if (o.ek) s.setAttribute("data-ek", o.ek);
        var p = { select: s, list: listOf, chosen: function () { return obj[prop]; }, describe: !!o.describe, unfiltered: !!o.unfiltered,
            target: o.source && ed.row ? ed.row.TargetSettingName : null };
        if (o.source) {
            // The Source picker's entries (SourceInputChoice), the closed
            // box showing the name alone, and DropDownClosed, which ends a
            // Preview (PadPage.xaml 1362-1368, PadPage.xaml.cs 5692-5694).
            s.setAttribute("data-box-words", "");
            s.boxItemView = sourceItemView(obj);
            s.addEventListener("dropdownclosed", function () {
                dropPreviews();
                if (sec) run(sec.pad, "SourcePicker_DropDownClosed");
            });
        }
        bag.pickers.push(p);
        fillChoices(p);
        s.addEventListener("change", function () {
            var c = arr(listOf()).filter(function (x) { return !!x && String(x.$id) === s.value; })[0];
            if (c) edWrite(ed, obj, prop, c, function (now) { chooseChoice(s, now); });
        });
        s.addEventListener("pickedagain", function () { run(obj, "PickedAgain", prop); });
        hear(obj, prop, function (v) { chooseChoice(s, v); }, bag.offs);
        if (o.listProp) hear(obj, o.listProp, function () { fillChoices(p); }, bag.offs);
        return s;
    }

    // RecordButton (App.xaml 1083-1110) on a source's line: the ember dot
    // and Record, the dot a square and the word Stop while the line's glyph
    // says it records. It can record while the line says so.
    function recordButton(ed, line, cls, ek) {
        var bag = ed.lines;
        var b = h("button", "ui-button pm-record" + (cls ? " " + cls : ""));
        b.type = "button";
        b.setAttribute("data-ek", ek);
        b.setAttribute("data-records", "");
        var word = h("span", null, MW.Common_Record);
        b.appendChild(h("span", "pm-record-mark"));
        b.appendChild(word);
        function draw() {
            var stopping = line.LineRecordIcon === GLYPH_STOP;
            b.classList.toggle("stop", stopping);
            word.textContent = stopping ? MW.Common_Stop : MW.Common_Record;
            if (line.LineRecordText) b.setAttribute("aria-label", line.LineRecordText);
            else b.removeAttribute("aria-label");
        }
        draw();
        hear(line, "LineRecordIcon", draw, bag.offs);
        hear(line, "LineRecordText", draw, bag.offs);
        cmdButton(bag, b, line, "LineRecordCommand", undefined, function () { return line.CanLineRecord === true; });
        hear(line, "CanLineRecord", function () { bag.cmds.forEach(syncCmd); }, bag.offs);
        return b;
    }

    // Clear beside the input (1351-1358): RowIconButton's cross. It empties
    // the source and keeps it.
    function clearButton(bag, line, ek) {
        var b = h("button", "pm-rowbtn pm-lineclear");
        b.type = "button";
        b.title = MW.Common_Clear;
        b.setAttribute("aria-label", MW.Common_Clear);
        b.setAttribute("data-ek", ek);
        b.appendChild(pathIcon("M 4,4 L 12,12 M 12,4 L 4,12", 16, 16, 1.2));
        return cmdButton(bag, b, line, "LineClearCommand");
    }

    // The head names each column once (1543-1557), its line 30 tall at the
    // least. In a narrow box the switches carry their own names instead.
    function headLine() {
        var g = h("div", "pm-sl pm-sl-head");
        [["hd-device", MW.Pad_Row_Device], ["hd-mode", MW.Pad_Row_Mode], ["hd-source", MW.Pad_HeaderSource],
            ["hd-invert sl-switchhead", MW.Pad_Invert], ["hd-half sl-switchhead", MW.Pad_Half],
            ["hd-either sl-switchhead", MW.Pad_Either]].forEach(function (c) {
            g.appendChild(h("div", "sl-head " + c[0], c[1]));
        });
        return g;
    }

    // The device (1284-1326, 1508-1528): its light, lit while the device
    // sends, its kind, its name on two lines at most, that it is not
    // connected, and the source's marks. A source on a device that is not
    // connected is dimmed and keeps every setting. A source with no input
    // and no device says so.
    function deviceCell(line, offs) {
        var dev = h("div", "sl-device");
        var light = h("span", "sl-light"), kind = h("span", "sl-kind");
        var names = h("div", "sl-names"), stack = h("div", "sl-namestack");
        var name = h("div", "sl-devname"), away = h("div", "sl-away", MW.Home_Device_NotConnected);
        var marks = h("div", "sl-marks");
        var dir = h("span", "sl-badge sl-dir"), trim = h("span", "sl-badge", MW.Pad_Row_TrimStick);
        // The direction reads left to right in any language (1316).
        dir.dir = "ltr";
        stack.appendChild(name);
        stack.appendChild(away);
        marks.appendChild(dir);
        marks.appendChild(trim);
        names.appendChild(stack);
        names.appendChild(marks);
        dev.appendChild(light);
        dev.appendChild(kind);
        dev.appendChild(names);
        var devOffs = [], shownGlyph = null;
        offs.push(function () { stop(devOffs); });
        function draw() {
            var d = line.LineDevice || null;
            var isAway = line.IsLineAway === true, none = line.IsLineUnassigned === true;
            dev.classList.toggle("away", isAway);
            dev.classList.toggle("unassigned", none);
            name.textContent = none ? MW.Common_Unassigned : (line.LineDeviceLabel || "");
            away.hidden = !isAway;
            light.classList.toggle("sending", !!d && d.IsSending === true);
            // KindIcon's Glyph binding: the device's glyph, the gamepad's
            // with no device or no glyph (FallbackValue, TargetNullValue).
            // Its Shape is the device's drawing, which KindIcon draws from
            // the device's TypeKey (1290-1294).
            var glyph = d && d.TypeGlyph != null ? d.TypeGlyph : GLYPH_GAMEPAD;
            var typeKey = d && typeof d.TypeKey === "string" ? d.TypeKey : "";
            if (glyph + "|" + typeKey !== shownGlyph) {
                shownGlyph = glyph + "|" + typeKey;
                kind.textContent = "";
                kind.appendChild(UI.kindIcon(glyph, typeKey || null, 14));
            }
            dir.textContent = line.LineDirection || "";
            dir.hidden = !line.LineDirection;
            trim.hidden = line.IsTrimStick !== true;
        }
        function follow() {
            stop(devOffs);
            if (line.LineDevice) hear(line.LineDevice, "*", draw, devOffs);
            draw();
        }
        follow();
        ["LineDeviceLabel", "IsLineAway", "IsLineUnassigned", "LineDirection", "IsTrimStick"].forEach(function (p) {
            hear(line, p, draw, offs);
        });
        hear(line, "LineDevice", follow, offs);
        return dev;
    }

    // On a narrow page the parts of a source stand under each other, each
    // under its own name, where the head over the columns has it otherwise
    // (pad-mappings.css).
    function partName(word) { return h("span", "pm-linelabel sl-partname", word); }

    // Mode and its reset (1328-1343), from where the source keeps its mode.
    // The modes are the source's own list.
    function modeCell(ed, hold) {
        var bag = ed.lines;
        var cell = h("div", "sl-mode");
        if (!hold) return cell;
        cell.appendChild(partName(MW.Pad_Row_Mode));
        cell.appendChild(valuePicker(ed, bag, hold, "Kind", "ModeChoices",
            { label: MW.Pad_Row_Mode, tip: MW.Pad_Mapping_Kind_Tooltip, ek: "mode" }));
        cell.appendChild(resetButton(bag, hold, "ResetSettingCommand", "Kind", MW.Pad_Row_Mode));
        return cell;
    }

    // A key a mode reads where the input stands (1378-1424): its short name,
    // its picker and its reset, shown while the mode uses it.
    function keyGroup(ed, hold, flag, k) {
        var bag = ed.lines;
        var g = h("div", "sl-keygroup");
        var word = h("span", "pm-linelabel", k.word);
        word.title = k.wordTip;
        g.appendChild(word);
        g.appendChild(inputPicker(ed, hold, k.prop, function () { return ed.row[k.list]; },
            { label: k.label, tip: k.tip, width: k.width, ek: k.prop }));
        g.appendChild(resetButton(bag, hold, "ResetSettingCommand", k.prop, k.label));
        shownBy(bag, g, hold, flag);
        return g;
    }

    // Source (1345-1439): the input, picked from every input of the slot's
    // devices, with Record and Clear beside it. A mode that reads keys of
    // its own shows them there instead: Up and Down, or the modifier, then
    // one Record that takes them in turn, and Clear.
    function sourceCell(ed, line, hold) {
        var bag = ed.lines, r = ed.row;
        var cell = h("div", "sl-source");
        cell.appendChild(partName(MW.Pad_HeaderSource));
        var own = h("div", "sl-own");
        own.appendChild(inputPicker(ed, line, "SelectedInput", function () { return r.AvailableInputs; },
            { label: MW.Pad_HeaderSource, tip: MW.Pad_Mapping_ExtraSourcePickerTooltip, ek: "input", describe: true, source: true }));
        own.appendChild(recordButton(ed, line, "sl-ownrecord", "record"));
        own.appendChild(clearButton(bag, line, "clear"));
        cell.appendChild(own);

        var keys = h("div", "sl-keys");
        if (hold) {
            keys.appendChild(keyGroup(ed, hold, "UsesUpDownKeys", {
                word: MW.Pad_Row_Up, wordTip: MW.Pad_Mapping_Up_IconTooltip, prop: "ParamUpInputChoice",
                list: "KeyInputs", label: MW.ResetLabel_UpInput, tip: MW.Pad_Mapping_Up_PickerTooltip, width: 150
            }));
            keys.appendChild(keyGroup(ed, hold, "UsesUpDownKeys", {
                word: MW.Pad_Row_Down, wordTip: MW.Pad_Mapping_Down_IconTooltip, prop: "ParamDownInputChoice",
                list: "KeyInputs", label: MW.ResetLabel_DownInput, tip: MW.Pad_Mapping_Down_PickerTooltip, width: 150
            }));
            keys.appendChild(keyGroup(ed, hold, "IsInvertOnHoldKind", {
                word: MW.Pad_Row_Modifier, wordTip: MW.Pad_Mapping_Modifier_IconTooltip, prop: "ParamModifierInputChoice",
                list: "ParamInputs", label: MW.ResetLabel_ModifierInput, tip: MW.Pad_Mapping_Modifier_PickerTooltip, width: 180
            }));
        }
        var tail = h("div", "sl-keytail");
        tail.appendChild(recordButton(ed, line, "", "keyrecord"));
        tail.appendChild(clearButton(bag, line, "keyclear"));
        keys.appendChild(tail);
        cell.appendChild(keys);

        function draw() {
            var k = line.IsLineKeyMode === true;
            own.hidden = k;
            keys.hidden = !k;
        }
        draw();
        hear(line, "IsLineKeyMode", draw, bag.offs);
        return cell;
    }

    // A switch and its reset (1441-1471). A switch that cannot be set is
    // dimmed, never hidden. In a narrow box it carries its name.
    function switchPart(ed, line, s) {
        var bag = ed.lines;
        var part = h("div", "sl-switch " + s.cls);
        if (s.tip) part.title = s.tip;
        part.appendChild(h("span", "pm-linelabel sl-switchname", s.word));
        var sw = switchBox(ed, bag, line, s.prop, s.word);
        sw.input.setAttribute("data-ek", s.prop);
        part.appendChild(sw);
        part.appendChild(resetButton(bag, line, "ResetSettingCommand", s.prop, s.word));
        function able() { sw.setEnabled(line[s.enabledBy] === true); }
        able();
        hear(line, s.enabledBy, able, bag.offs);
        return part;
    }

    // Each can be set only where the row reads it from its source
    // (SourceSwitches.cs): Bidirectional also needs Half on, Invert an input
    // that can be inverted, Half an axis.
    var SWITCHES = [
        { cls: "sl-invert", prop: "LineInvert", word: "Pad_Invert", enabledBy: "IsInvertApplicable" },
        { cls: "sl-half", prop: "LineHalf", word: "Pad_Half", enabledBy: "IsHalfAxisApplicable" },
        { cls: "sl-either", prop: "LineBidirectional", word: "Pad_Either", enabledBy: "IsBidirectionalApplicable", tip: "Pad_Either_Tooltip" }
    ];

    // The value box's words for a number, as .NET writes a double under a
    // custom format (StringFormat 0.00, 0.00# and 0.0 and 0): read to 15
    // significant digits, then rounded half away from zero at the last
    // place shown. A whole number with no format shows as it is.
    function placesOf(v, places) {
        var s = Math.abs(v).toPrecision(15);
        if (s.indexOf("e") >= 0) return v.toFixed(places);
        var dot = s.indexOf("."), whole = dot < 0 ? s : s.slice(0, dot), frac = dot < 0 ? "" : s.slice(dot + 1);
        while (frac.length <= places) frac += "0";
        var digits = (whole + frac.slice(0, places)).split("").map(Number);
        if (frac.charAt(places) >= "5") {
            for (var i = digits.length - 1; i >= 0; i--) {
                if (digits[i] < 9) { digits[i]++; break; }
                digits[i] = 0;
                if (i === 0) digits.unshift(1);
            }
        }
        var all = digits.join(""), cut = all.length - places;
        var out = all.slice(0, cut).replace(/^0+(?=\d)/, "") + (places ? "." + all.slice(cut) : "");
        return (v < 0 && /[1-9]/.test(out) ? "-" : "") + out;
    }

    function fmtNum(v, fmt) {
        if (typeof v !== "number" || !isFinite(v)) return v == null ? "" : String(v);
        if (fmt === "0.00#") {
            var s = placesOf(v, 3);
            return /\.\d\d0$/.test(s) ? s.slice(0, -1) : s;
        }
        if (fmt === "0.##") return placesOf(v, 2).replace(/\.?0+$/, "");
        var places = { "0.00": 2, "0": 0 }[fmt];
        return places === undefined ? String(v) : placesOf(v, places);
    }

    // What typed words read as, by the binding's own conversion
    // (System.Convert, en-US): a double as NumberStyles.Float with group
    // separators, a whole number as NumberStyles.Integer. Null for words
    // that are no number.
    var DOUBLE_WORDS = /^[\t\n\v\f\r ]*[+-]?(?:\d[\d,]*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[\t\n\v\f\r ]*$/;
    var WHOLE_WORDS = /^[\t\n\v\f\r ]*[+-]?\d+[\t\n\v\f\r ]*$/;

    function parseNum(text, whole) {
        if (whole) {
            if (!WHOLE_WORDS.test(text)) return null;
            var n = parseInt(text, 10);
            return n >= -2147483648 && n <= 2147483647 ? n : null;
        }
        if (!DOUBLE_WORDS.test(text)) return null;
        var v = parseFloat(text.replace(/,/g, ""));
        return isFinite(v) ? v : null;
    }

    function wordsOf(key) {
        if (Array.isArray(key)) return key.map(function (k) { return MW[k]; }).join("\n\n");
        return key ? MW[key] : "";
    }

    // LineSlider and LineDeadzoneSlider (PadPage.xaml 721-727): EmberSlider,
    // 120 wide. Its binding writes on every move, so the box's answers to
    // the moves wait until a moment after the last one, and then the slider
    // shows the box's value. One that snaps to its ticks steps by whole
    // numbers, and so does one bound to a whole-number member: its binding
    // writes the member a whole number and then shows the member's value
    // (BindingExpressionBase.EndSourceUpdate, dotnet/wpf 3cff265, 1298-1330).
    // Its SmallChange and LargeChange ride along for the keys.
    function lineSlider(ed, bag, obj, sl, label, ek) {
        var el = h("input", "ui-slider pm-lineslider");
        el.type = "range";
        el.min = String(sl.min);
        el.max = String(sl.max);
        el.step = sl.whole ? "1" : "any";
        el.setAttribute("data-small-change", String(sl.small));
        el.setAttribute("data-large-change", String(sl.large));
        el.setAttribute("aria-label", label);
        if (sl.tip) el.title = wordsOf(sl.tip);
        el.setAttribute("data-ek", ek);
        var moved = 0, moves = 0;
        function show(v) { if (typeof v === "number" && isFinite(v)) el.value = String(v); }
        function read() { var v = parseFloat(el.value); return sl.whole ? Math.round(v) : v; }
        show(obj[sl.prop]);
        el.addEventListener("input", function () {
            moved = Date.now();
            moves++;
            write(obj, sl.prop, read());
        });
        el.addEventListener("change", function () {
            var at = moves;
            settle(ed, function () { if (moves === at) show(obj[sl.prop]); });
        });
        hear(obj, sl.prop, function (v) { if (Date.now() - moved >= SETTLE_MS) show(v); }, bag.offs);
        return el;
    }

    // DzValueEdit (App.xaml 1380-1433), this page's own copy: the value at
    // the right of a box as wide as its words and 20 at the least, in
    // tabular figures, on the raised fill under the pointer and on the
    // field's fill inside a cold edge while it has the focus.
    // Its binding writes when it loses the focus after an edit. Words that
    // are no number write nothing and stay, inside the red edge of WPF's
    // default ErrorTemplate, until the box shows a value again. Counts go
    // to the box as words, which it reads itself.
    var FIELD_SIZING = !!(global.CSS && CSS.supports && CSS.supports("field-sizing", "content"));

    function valueBox(ed, bag, obj, bx, label, ek) {
        var el = h("input", "dz-value-edit");
        el.type = "text";
        el.spellcheck = false;
        el.autocomplete = "off";
        el.setAttribute("data-number", "");
        el.setAttribute("aria-label", label);
        if (bx.tip) el.title = wordsOf(bx.tip);
        el.setAttribute("data-ek", ek);
        // A comma typed into a decimal number is its point (DecimalComma.cs).
        // Words and whole numbers keep theirs.
        if (!bx.text && !bx.whole) Kit.commaIsPoint(el);
        var edited = false;
        function fit() { if (!FIELD_SIZING) el.size = Math.max(1, el.value.length); }
        function show(v) {
            if (edited) return;
            el.value = bx.text ? (v == null ? "" : String(v)) : fmtNum(v, bx.fmt);
            el.classList.remove("invalid");
            fit();
        }
        show(obj[bx.prop]);
        el.addEventListener("input", function () { edited = true; fit(); });
        el.addEventListener("blur", function () {
            if (!edited) return;
            edited = false;
            var v = bx.text ? el.value : parseNum(el.value, bx.whole);
            if (v === null) { el.classList.add("invalid"); return; }
            el.classList.remove("invalid");
            edWrite(ed, obj, bx.prop, v, show);
        });
        hear(obj, bx.prop, show, bag.offs);
        return el;
    }

    // DzPercent (App.xaml 1434-1442): the unit right after its number.
    function unitText(bag, obj, unit) {
        var el = h("span", "dz-percent");
        function draw() { el.textContent = obj[unit.prop] == null ? "" : String(obj[unit.prop]); }
        if (unit.prop) {
            draw();
            hear(obj, unit.prop, draw, bag.offs);
        } else {
            el.textContent = unit.word ? MW[unit.word] : unit.text;
        }
        return el;
    }

    // A gate's picker (SourceShaping, 1178-1213): a plain ComboBox, 150 at
    // the least, of every input of the slot under its device's name, which
    // the device filter and the search narrow. GatePick reads null, so the
    // picker never holds a pick, and the input waited on stands in its
    // words' place (PickerWords, 434-451), 260 at the most.
    function gatePicker(ed, obj, gate, ek) {
        var bag = ed.lines, r = ed.row;
        var grid = h("div", "pm-pickergrid");
        var s = plainPicker(MW.Mapping_Gate_Pick, MW.Mapping_Gate_Pick_Tooltip);
        s.classList.add("pm-gatepicker");
        s.setAttribute("data-ek", ek);
        var p = { select: s, list: function () { return r.ParamInputs; }, chosen: function () { return null; } };
        bag.pickers.push(p);
        fillChoices(p);
        s.addEventListener("change", function () {
            var c = arr(r.ParamInputs).filter(function (x) { return !!x && String(x.$id) === s.value; })[0];
            chooseChoice(s, null);
            if (c) write(obj, gate.pick, c);
        });
        var words = h("span", "pm-pickerwords");
        function draw() { words.textContent = obj[gate.text] == null ? "" : String(obj[gate.text]); }
        draw();
        hear(obj, gate.text, draw, bag.offs);
        grid.appendChild(s);
        grid.appendChild(words);
        return grid;
    }

    // A setting on a source's line or on the output's (LineGroup, 675-683):
    // its name, its control and its reset, shown where it applies. g names
    // the XAML's parts in their order, its id the reset's AutomationId. A
    // source's line holds its parts in the lines' bag, which a new set of
    // lines drops, and the output holds them in the body's.
    function underGroup(ed, obj, g, bag) {
        bag = bag || ed.lines;
        var el = h("div", "pm-linegroup");
        if (g.tip) el.title = wordsOf(g.tip);
        var label = MW[g.word];
        var name = h("span", "pm-linelabel", label);
        if (g.wordTip) name.title = MW[g.wordTip];
        el.appendChild(name);
        if (g.slider) el.appendChild(lineSlider(ed, bag, obj, g.slider, label, g.id + "-slider"));
        if (g.box) el.appendChild(valueBox(ed, bag, obj, g.box, label, g.id + "-box"));
        if (g.unit) el.appendChild(unitText(bag, obj, g.unit));
        if (g.sw) {
            var sw = switchBox(ed, bag, obj, g.sw.prop, label);
            sw.input.setAttribute("data-ek", g.id + "-switch");
            if (g.sw.tip) sw.title = MW[g.sw.tip];
            el.appendChild(sw);
        }
        if (g.pick) {
            el.appendChild(valuePicker(ed, bag, obj, g.pick.prop, g.pick.list, {
                name: g.pick.name || "Display", label: label, ek: g.id + "-pick", plain: g.pick.plain, minWidth: g.pick.min,
                describe: g.pick.describe, search: g.pick.search, tip: g.pick.tip ? MW[g.pick.tip] : ""
            }));
        }
        if (g.inputs) {
            el.appendChild(inputPicker(ed, obj, g.inputs.prop, function () { return obj[g.inputs.list]; },
                { label: label, width: g.inputs.width, ek: g.id + "-pick", unfiltered: true, listProp: g.inputs.list }));
        }
        if (g.gate) el.appendChild(gatePicker(ed, obj, g.gate, g.id + "-pick"));
        if (g.reset) el.appendChild(resetButton(bag, obj, g.reset[0], g.reset[1], label, g.id));
        if (g.flag) shownBy(bag, el, obj, g.flag);
        return el;
    }

    // One of FlexLinePanel's parts under a source: a template's settings.
    function underBlock(ed, obj, groups, cls) {
        var block = h("div", "sl-ublock " + cls);
        groups.forEach(function (g) { block.appendChild(underGroup(ed, obj, g)); });
        return block;
    }

    var PERCENT = { text: "%" }, TIMES = { text: String.fromCharCode(0xD7) };
    var SECONDS = { word: "Common_Seconds" }, MS = { word: "Common_Ms" };

    // The settings of a source's mode (SourceModeSettings, 829-920), on
    // where the source keeps its mode: Rapid Trigger's distance,
    // Incremental's rate and ends, Ramp's times, and the Invert an
    // Incremental or Ramp source was saved with.
    var MODE_SETTINGS = [
        { id: "Reset_MappingSourceItem_ParamRapidTriggerDistance_4316", flag: "IsRapidTriggerKind", word: "Pad_Mapping_RapidTrigger_Distance",
            slider: { prop: "ParamRapidTriggerDistance", min: 1, max: 50, small: 1, large: 5, whole: true, tip: "Pad_Mapping_RapidTrigger_Distance_Tooltip" },
            box: { prop: "ParamRapidTriggerDistance", whole: true, tip: "Pad_Mapping_RapidTrigger_Distance_Tooltip" },
            unit: PERCENT, reset: ["ResetSettingCommand", "ParamRapidTriggerDistance"] },
        { id: "Reset_MappingSourceItem_ParamRate_4305", flag: "IsIncrementalKind", word: "Pad_Mapping_Rate",
            slider: { prop: "ParamRate", min: 0.05, max: 5, small: 0.05, large: 0.5, tip: "Pad_Mapping_Rate_Tooltip" },
            box: { prop: "ParamRate", fmt: "0.00" }, reset: ["ResetSettingCommand", "ParamRate"] },
        { id: "Reset_MappingSourceItem_ParamSticky_4308", flag: "IsIncrementalKind", word: "Pad_Mapping_Sticky",
            sw: { prop: "ParamSticky", tip: "Pad_Mapping_Sticky_Tooltip" }, reset: ["ResetSettingCommand", "ParamSticky"] },
        { id: "Reset_MappingSourceItem_ParamMin_4311", flag: "IsIncrementalKind", word: "Pad_Mapping_Min",
            box: { prop: "ParamMin", fmt: "0.00", tip: "Pad_Mapping_Min_Tooltip" }, reset: ["ResetSettingCommand", "ParamMin"] },
        { id: "Reset_MappingSourceItem_ParamMax_4314", flag: "IsIncrementalKind", word: "Pad_Mapping_Max",
            box: { prop: "ParamMax", fmt: "0.00", tip: "Pad_Mapping_Max_Tooltip" }, reset: ["ResetSettingCommand", "ParamMax"] },
        { id: "Reset_MappingSourceItem_ParamAttackTime_4288", flag: "IsRampedKind", word: "Pad_Mapping_Ramp_Attack",
            slider: { prop: "ParamAttackTime", min: 0, max: 5, small: 0.05, large: 0.25, tip: "Pad_Mapping_Ramp_Attack_Tooltip" },
            box: { prop: "ParamAttackTime", fmt: "0.00" }, reset: ["ResetSettingCommand", "ParamAttackTime"] },
        { id: "Reset_MappingSourceItem_ParamReleaseTime_4292", flag: "IsRampedKind", word: "Pad_Mapping_Ramp_Release",
            slider: { prop: "ParamReleaseTime", min: 0, max: 5, small: 0.05, large: 0.25, tip: "Pad_Mapping_Ramp_Release_Tooltip" },
            box: { prop: "ParamReleaseTime", fmt: "0.00" }, reset: ["ResetSettingCommand", "ParamReleaseTime"] },
        { id: "Reset_MappingSourceItem_ParamReverseMultiplier_4296", flag: "IsRampedKind", word: "Pad_Mapping_Ramp_Reverse",
            slider: { prop: "ParamReverseMultiplier", min: 1, max: 10, small: 1, large: 1, tip: "Pad_Mapping_Ramp_Reverse_Tooltip" },
            box: { prop: "ParamReverseMultiplier", fmt: "0.##" }, reset: ["ResetSettingCommand", "ParamReverseMultiplier"] },
        { id: "Reset_MappingSourceItem_ParamAutocenter_4299", flag: "IsRampedKind", word: "Pad_Mapping_Ramp_Autocenter",
            sw: { prop: "ParamAutocenter", tip: "Pad_Mapping_Ramp_Autocenter_Tooltip" }, reset: ["ResetSettingCommand", "ParamAutocenter"] },
        { id: "KeyInvert", flag: "IsKeyInvertShown", word: "Pad_Invert", sw: { prop: "Invert" } }
    ];

    // The deadzone past which an axis presses a button (1490-1500), on the
    // line itself: DzSlider from 1, snapped to whole percents.
    var DEADZONE = { id: "Reset_Mapping_LineDeadZone", flag: "ShowsLineDeadZone", word: "Pad_HeaderDeadZone",
        slider: { prop: "LineDeadZone", min: 1, max: 100, small: 0.1, large: 1, whole: true },
        box: { prop: "LineDeadZone", whole: true }, unit: PERCENT, reset: ["ResetDeadZoneCommand"] };

    // The dials of a source's own input (SourceDials, 922-1163): Flip
    // Output where the engine reads it, and the sensitivity, the mouse's
    // and the travel's settings that fit the kind of input.
    //
    // Left out: the two dials only a Mouse Position source shows, its
    // Sensitivity (981-992) and Start Where Steering Began (1106-1112),
    // since that source reads the PC's cursor. The page offers no Mouse
    // Position input (padforge.pad.leftOutInput in pages/pad.js).
    var DIALS = [
        { id: "Reset_MappingItem_InvertOutput_5776", flag: "IsInvertOutputApplicable", word: "Pad_InvertOutput", tip: "Pad_InvertOutput_Tooltip",
            sw: { prop: "InvertOutput" }, reset: ["ResetSettingCommand", "InvertOutput"] },
        { id: "Reset_Mapping_GyroSensitivity", flag: "IsGyroSource", word: "Mapping_GyroSensitivity",
            slider: { prop: "GyroSensitivity", min: 0.1, max: 10, small: 0.1, large: 1, tip: "Mapping_GyroSensitivity_Tooltip" },
            box: { prop: "GyroSensitivity", fmt: "0.00" }, unit: TIMES, reset: ["ResetGyroSensitivityCommand"] },
        { id: "Reset_Mapping_LeanSensitivity", flag: "IsGyroLeanSource", word: "Mapping_GyroSensitivity",
            slider: { prop: "Sensitivity", min: 0.001, max: 5, small: 0.1, large: 1, tip: "Mapping_LeanSensitivity_Tooltip" },
            box: { prop: "Sensitivity", fmt: "0.00#" }, unit: TIMES, reset: ["ResetSensitivityCommand"] },
        { id: "Reset_Mapping_ParamAccel", flag: "IsParamAccelApplicable", word: "Pad_Mapping_Accel", wordTip: "Pad_Mapping_Accel_Tooltip",
            slider: { prop: "ParamAccel", min: 0, max: 5, small: 0.05, large: 0.5, tip: "Pad_Mapping_Accel_Tooltip" },
            box: { prop: "ParamAccel", fmt: "0.00" }, reset: ["ResetParamAccelCommand"] },
        { id: "Reset_MappingItem_ParamMouseSpeedSensitivity", flag: "IsMouseSpeedSource", word: "Mapping_MouseSpeedSensitivity",
            tip: "Mapping_MouseSpeedSensitivity_Tooltip",
            slider: { prop: "ParamMouseSpeedSensitivity", min: 0.1, max: 10, small: 0.05, large: 0.5 },
            box: { prop: "ParamMouseSpeedSensitivity", fmt: "0.00" }, unit: TIMES, reset: ["ResetSettingCommand", "ParamMouseSpeedSensitivity"] },
        { id: "Reset_MappingItem_ParamMouseBackToCenter", flag: "IsMouseSpeedSource", word: "Mapping_MouseBackToCenter",
            tip: "Mapping_MouseBackToCenter_Tooltip",
            slider: { prop: "ParamMouseBackToCenter", min: 0, max: 2, small: 0.05, large: 0.25 },
            box: { prop: "ParamMouseBackToCenter", fmt: "0.00" }, unit: SECONDS, reset: ["ResetSettingCommand", "ParamMouseBackToCenter"] },
        { id: "Reset_MappingItem_ParamAxisRelative", flag: "IsAxisRelativeApplicable", word: "Mapping_AxisRelative", tip: "Mapping_AxisRelative_Tooltip",
            sw: { prop: "ParamAxisRelative" }, reset: ["ResetSettingCommand", "ParamAxisRelative"] },
        { id: "Reset_MappingItem_ParamTravelCounts", flag: "IsMouseTravelSource", word: "Mapping_MouseTravelCounts",
            tip: ["Mapping_MouseTravelCounts_Tooltip", "Mapping_MouseTravelCounts_Tooltip_Dpi"],
            slider: { prop: "ParamTravelCountsDial", min: 0, max: 100, small: 1, large: 5 },
            box: { prop: "ParamTravelCountsText", text: true }, unit: { prop: "TravelCountsUnit" },
            reset: ["ResetSettingCommand", "ParamTravelCounts"] },
        { id: "Reset_MappingItem_ParamTravelCentering", flag: "IsMouseTravelSource", word: "Mapping_MouseTravelCentering",
            tip: "Mapping_MouseTravelCentering_Tooltip",
            pick: { prop: "ParamTravelCentering", list: "ParamTravelCenteringChoices", min: 150 }, reset: ["ResetSettingCommand", "ParamTravelCentering"] },
        { id: "Reset_MappingItem_ParamTravelReturnTime", flag: "IsTravelReturnTimeShown", word: "Mapping_MouseTravelReturnTime",
            tip: "Mapping_MouseTravelReturnTime_Tooltip",
            slider: { prop: "ParamTravelReturnTime", min: 0, max: 5, small: 0.05, large: 0.25 },
            box: { prop: "ParamTravelReturnTime", fmt: "0.00" }, unit: SECONDS, reset: ["ResetSettingCommand", "ParamTravelReturnTime"] },
        { id: "Reset_MappingItem_ParamTravelSteer", flag: "IsMouseSteerSource", word: "Mapping_MouseTravelSteer", tip: "Mapping_MouseTravelSteer_Tooltip",
            pick: { prop: "ParamTravelSteer", list: "ParamTravelSteerChoices", min: 180 }, reset: ["ResetSettingCommand", "ParamTravelSteer"] },
        { id: "Reset_MappingItem_TravelSteerInputChoice", flag: "IsTravelSteerInputShown", word: "Mapping_MouseTravelSteerInput",
            tip: "Mapping_MouseTravelSteerInput_Tooltip",
            inputs: { prop: "TravelSteerInputChoice", list: "TravelSteerInputs", width: 150 }, reset: ["ResetSettingCommand", "TravelSteerInputChoice"] },
        { id: "Reset_MappingItem_ParamTravelSmoothingMs", flag: "IsMouseSteerSource", word: "Mapping_MouseTravelSmoothing",
            tip: "Mapping_MouseTravelSmoothing_Tooltip",
            slider: { prop: "ParamTravelSmoothingMs", min: 0, max: 100, small: 1, large: 10 },
            box: { prop: "ParamTravelSmoothingMs", fmt: "0" }, unit: MS, reset: ["ResetSettingCommand", "ParamTravelSmoothingMs"] },
        { id: "Reset_MappingItem_ParamTravelLockAtSpeed", flag: "IsTravelLockAtSpeedShown", word: "Mapping_MouseTravelLockAtSpeed",
            tip: "Mapping_MouseTravelLockAtSpeed_Tooltip",
            slider: { prop: "ParamTravelLockAtSpeed", min: 20, max: 100, small: 1, large: 5 },
            box: { prop: "ParamTravelLockAtSpeed", fmt: "0" }, unit: PERCENT, reset: ["ResetSettingCommand", "ParamTravelLockAtSpeed"] },
        { id: "Reset_Mapping_IrPointerSensitivity", flag: "IsIrPointerSource", word: "Mapping_IrPointerSensitivity",
            slider: { prop: "IrPointerSensitivity", min: 0.1, max: 5, small: 0.1, large: 0.5, tip: "Mapping_IrPointerSensitivity_Tooltip" },
            box: { prop: "IrPointerSensitivity", fmt: "0.00" }, unit: TIMES, reset: ["ResetIrPointerSensitivityCommand"] },
        { id: "Reset_Mapping_MouseMotionSensitivity", flag: "IsMouseMotionSource", word: "Mapping_IrPointerSensitivity",
            slider: { prop: "IrPointerSensitivity", min: 0.1, max: 5, small: 0.1, large: 0.5, tip: "Mapping_MouseMotionSensitivity_Tooltip" },
            box: { prop: "IrPointerSensitivity", fmt: "0.00" }, unit: TIMES, reset: ["ResetIrPointerSensitivityCommand"] }
    ];

    // A source's own shaping and the inputs it waits on (SourceShaping,
    // 1165-1266), on its ShapingHolder.
    var SHAPING = [
        { id: "Reset_Mapping_GateDescriptor", flag: "IsGateShown", word: "Mapping_Gate", tip: "Mapping_Gate_Tooltip",
            gate: { pick: "GatePick", text: "GateText" }, reset: ["ResetGateDescriptorCommand"] },
        { id: "Reset_Mapping_Gate2Descriptor", flag: "HasGate2", word: "Mapping_Gate2", tip: "Mapping_Gate2_Tooltip",
            gate: { pick: "Gate2Pick", text: "Gate2Text" }, reset: ["ResetGate2DescriptorCommand"] },
        { id: "Reset_Mapping_ParamCurveExponent", flag: "IsShapingShown", word: "Mapping_SourceCurve", tip: "Mapping_SourceCurve_Tooltip",
            slider: { prop: "ParamCurveExponent", min: 0, max: 5, small: 0.05, large: 0.25 },
            box: { prop: "ParamCurveExponent", fmt: "0.00" }, reset: ["ResetParamCurveExponentCommand"] },
        { id: "Reset_Mapping_ParamRangeOuter", flag: "IsShapingShown", word: "Mapping_SourceOuterRange", tip: "Mapping_SourceOuterRange_Tooltip",
            slider: { prop: "ParamRangeOuterPercent", min: 1, max: 100, small: 1, large: 5 },
            box: { prop: "ParamRangeOuterPercent", fmt: "0.##" }, unit: PERCENT, reset: ["ResetParamRangeOuterCommand"] },
        { id: "Reset_Mapping_ParamAntiDeadzone", flag: "IsShapingShown", word: "Mapping_SourceAntiDeadzone", tip: "Mapping_SourceAntiDeadzone_Tooltip",
            slider: { prop: "ParamAntiDeadzonePercent", min: 0, max: 99, small: 1, large: 5 },
            box: { prop: "ParamAntiDeadzonePercent", fmt: "0.##" }, unit: PERCENT, reset: ["ResetParamAntiDeadzoneCommand"] },
        { id: "Reset_Mapping_ParamStickDeadZoneShape", flag: "IsDeadZoneShapingShown", word: "Mapping_SourceDeadZoneShape",
            tip: "Mapping_SourceDeadZoneShape_Tooltip",
            pick: { prop: "ParamStickDeadZoneShape", list: "ParamStickDeadZoneShapeChoices", min: 110, plain: true },
            reset: ["ResetParamStickDeadZoneShapeCommand"] },
        { id: "Reset_Mapping_ParamStickDeadZoneInner", flag: "IsDeadZoneShapingShown", word: "Mapping_SourceInnerDeadzone",
            tip: "Mapping_SourceInnerDeadzone_Tooltip",
            slider: { prop: "ParamStickDeadZoneInnerPercent", min: 0, max: 99, small: 1, large: 5 },
            box: { prop: "ParamStickDeadZoneInnerPercent", fmt: "0.##" }, unit: PERCENT, reset: ["ResetParamStickDeadZoneInnerCommand"] }
    ];

    // Under the source, from Mode's column on (1481-1505): the settings of
    // its mode, the deadzone past which an axis presses a button, the dials
    // of its input, which a mode that reads keys leaves unread, and its
    // shaping. Each shows where it applies, and the line is gone when none
    // does.
    function underLine(ed, line, hold) {
        var bag = ed.lines;
        var under = h("div", "sl-under");
        if (hold) under.appendChild(underBlock(ed, hold, MODE_SETTINGS, "sl-modeset"));
        under.appendChild(underGroup(ed, line, DEADZONE));
        var dials = underBlock(ed, line, DIALS, "sl-dials");
        function drawDials() { dials.hidden = line.IsLineKeyMode === true; }
        drawDials();
        hear(line, "IsLineKeyMode", drawDials, bag.offs);
        under.appendChild(dials);
        if (line.ShapingHolder) under.appendChild(underBlock(ed, line.ShapingHolder, SHAPING, "sl-shaping"));
        return under;
    }

    // A source's line (SourceLine, 1276-1530), with the hairline over it.
    function sourceLine(ed, line, li) {
        var bag = ed.lines, offs = bag.offs;
        var hold = line.ModeHolder || null;
        var wrap = h("div", "pm-srcline");
        wrap.setAttribute("data-line", li);
        var g = h("div", "pm-sl");
        wrap.appendChild(g);

        // The letter a Custom formula knows the source by.
        var letter = h("div", "sl-letter");
        function drawLetter() { letter.textContent = line.LineLetter || ""; }
        drawLetter();
        hear(line, "LineLetter", drawLetter, offs);
        g.appendChild(letter);

        g.appendChild(deviceCell(line, offs));
        g.appendChild(modeCell(ed, hold));
        g.appendChild(sourceCell(ed, line, hold));

        // A mode that reads keys has no input of its own, so none of the
        // three switches shows on its line.
        var sw = h("div", "sl-switches");
        SWITCHES.forEach(function (s) {
            sw.appendChild(switchPart(ed, line, {
                cls: s.cls, prop: s.prop, word: MW[s.word], enabledBy: s.enabledBy, tip: s.tip ? MW[s.tip] : ""
            }));
        });
        g.appendChild(sw);

        // Remove takes the source off the row.
        var remove = h("button", "ui-button quiet pm-quiet-text sl-remove", MW.Common_Remove);
        remove.type = "button";
        remove.title = MW.Pad_Mapping_RemoveSource_Tooltip;
        remove.setAttribute("data-ek", "remove");
        cmdButton(bag, remove, line, "LineRemoveCommand");
        g.appendChild(remove);

        // Under the source, from Mode's column on: what its mode and its
        // input are tuned by.
        g.appendChild(underLine(ed, line, hold));

        function drawKeys() {
            var keys = line.IsLineKeyMode === true;
            g.classList.toggle("keys", keys);
            sw.hidden = keys;
        }
        drawKeys();
        hear(line, "IsLineKeyMode", drawKeys, offs);
        return wrap;
    }

    // Where the focus was among the lines: the line and the control, so a
    // line drawn again takes it back.
    function lineFocusKey(ed) {
        var a = document.activeElement;
        if (!a || !ed.linesEl.contains(a)) return null;
        var line = a.closest("[data-line]");
        var target = a.classList.contains("ui-combo") ? a.previousElementSibling : a;
        var ek = target && target.getAttribute ? target.getAttribute("data-ek") : null;
        return line && ek ? { line: line.getAttribute("data-line"), ek: ek } : null;
    }

    function restoreLineFocus(ed, k) {
        if (!k) return;
        var line = ed.linesEl.querySelector('[data-line="' + k.line + '"]');
        var el = line ? line.querySelector('[data-ek="' + k.ek + '"]') : null;
        if (el && el.tagName === "SELECT") el = el.nextElementSibling;
        if (el && !el.disabled && el.offsetParent) el.focus({ preventScroll: true });
    }

    // What the lines are drawn from: where the row's first source keeps its
    // mode and its shaping, and the added sources. The box may send one of
    // them again unchanged, as RaiseLineFacts does with ShapingHolder, and
    // that draws nothing again, so no edit in progress is lost.
    function linesShape(r) { return [r.ModeHolder || null, r.ShapingHolder || null].concat(arr(r.ExtraSources)); }

    function sameShape(a, b) {
        return !!a && a.length === b.length && a.every(function (x, i) { return x === b[i]; });
    }

    // The sources' lines: the row's first, then each added one (1559-1563).
    function fillLines(ed) {
        var r = ed.row, focus = lineFocusKey(ed);
        ed.shape = linesShape(r);
        dropBag(ed.lines);
        ed.linesEl.textContent = "";
        ed.linesEl.appendChild(sourceLine(ed, r, 0));
        arr(r.ExtraSources).forEach(function (s, i) { if (s) ed.linesEl.appendChild(sourceLine(ed, s, i + 1)); });
        UI.upgrade(ed.linesEl);
        restoreLineFocus(ed, focus);
    }

    // Add Source, and beside it the offer to map the other direction of a
    // stick's axis that a button pushes one way (1565-1588).
    function addSourceRow(ed) {
        var r = ed.row, bag = ed.body;
        var row = h("div", "pm-addrow");
        var add = h("button", "ui-button quiet pm-quiet-text pm-addsource");
        add.type = "button";
        add.title = MW.Pad_Mapping_AddSource_Tooltip;
        add.setAttribute("aria-label", MW.Pad_Mapping_AddSource);
        add.appendChild(pathIcon("M 7,3 L 7,11 M 3,7 L 11,7", 14, 14, 1.3));
        add.appendChild(h("span", null, MW.Pad_Mapping_AddSource));
        cmdButton(bag, add, r, "AddExtraSourceCommand");
        row.appendChild(add);
        var opposite = h("button", "ui-button pm-opposite", MW.Pad_Mapping_AddOppositeDir);
        opposite.type = "button";
        opposite.title = MW.Pad_Mapping_AddOppositeDir_Tooltip;
        cmdButton(bag, opposite, r, "AddOppositeDirectionCommand");
        shownBy(bag, opposite, r, "ShouldShowEmptyDirectionHint");
        row.appendChild(opposite);
        return row;
    }

    // The live value (1643-1668), at the output line's end: a stick's axis
    // rests in the middle of its bar, and a button reads its own 0 or 1. It
    // shows where the row's value does (ShowRowValue, 1646) and while the
    // box sends the row's level.
    function valuePart(ed) {
        var r = ed.row, bag = ed.body;
        var part = h("div", "pm-valuepart");
        part.appendChild(h("span", "pm-linelabel", MW.Pad_HeaderValue));
        var bar = h("span", "pm-bar pm-valuebar");
        var tick = h("i");
        bar.appendChild(h("b"));
        bar.appendChild(tick);
        var text = h("span", "pm-valuetext");
        part.appendChild(bar);
        part.appendChild(text);
        function draw() {
            part.hidden = !showRowValue() || typeof r.LiveBarLevel !== "number";
            var centered = r.IsCenteredValue === true;
            tick.hidden = !centered;
            setLevelBar(bar, r.LiveBarLevel, centered);
            var t = r.IsTargetDiscrete === true ? r.CurrentValueText : r.CurrentPercentText;
            text.textContent = t == null ? "" : String(t);
        }
        draw();
        ["LiveBarLevel", "IsCenteredValue", "IsTargetDiscrete", "CurrentPercentText", "CurrentValueText"].forEach(function (p) {
            hear(r, p, draw, bag.offs);
        });
        return part;
    }

    // Stick Trim's settings (1676-1698), each with a reset of its own. The
    // deadzone and the speed are whole numbers the row keeps in range
    // (MappingItem.cs 2180-2206).
    var TRIM = [
        { id: "Reset_Mapping_TrimDeadzone", word: "Pad_Mapping_TrimDeadzone",
            slider: { prop: "TrimDeadzone", min: 0, max: 95, small: 1, large: 5, whole: true, tip: "Pad_Mapping_TrimDeadzone_Tooltip" },
            box: { prop: "TrimDeadzone", whole: true }, unit: PERCENT, reset: ["ResetTrimDeadzoneCommand"] },
        { id: "Reset_Mapping_TrimRate", word: "Pad_Mapping_TrimRate",
            slider: { prop: "TrimRate", min: 1, max: 1000, small: 10, large: 50, whole: true, tip: "Pad_Mapping_TrimRate_Tooltip" },
            box: { prop: "TrimRate", whole: true }, unit: { text: "%/s" }, reset: ["ResetTrimRateCommand"] },
        { id: "Reset_Mapping_TrimResetOnRelease", word: "Pad_Mapping_TrimReset",
            sw: { prop: "TrimResetOnRelease", tip: "Pad_Mapping_TrimReset_Tooltip" }, reset: ["ResetTrimResetOnReleaseCommand"] }
    ];

    // The Motion Pitch, Yaw and Roll rows' settings (1709-1773): Motion Mode
    // on pitch and roll only, its choices named over their lines, then the
    // Speed or the Angle settings, and the deadzone. Each shows where the
    // row has it, and the members are whole numbers the row keeps in range
    // (MappingItem.MotionRows.cs 20-80).
    var DEGREES = String.fromCharCode(0xB0);
    var MOTION = [
        { id: "Reset_MappingItem_MotionResponse_4614", flag: "CanUseMotionAngle", word: "Pad_Mapping_MotionMode",
            pick: { prop: "MotionResponse", list: "MotionResponseOptions", min: 140, name: "Name", describe: true, search: COMBINE_SEARCH,
                tip: "Pad_Mapping_MotionMode_Tooltip" },
            reset: ["ResetSettingCommand", "MotionResponse"] },
        { id: "Reset_MappingItem_MotionSpeed_4624", flag: "ShowMotionSpeedSettings", word: "Pad_Mapping_MotionTopSpeed",
            slider: { prop: "MotionSpeed", min: 1, max: 1600, small: 10, large: 100, whole: true, tip: "Pad_Mapping_MotionTopSpeed_Tooltip" },
            box: { prop: "MotionSpeed", whole: true }, unit: { text: DEGREES + "/s" }, reset: ["ResetSettingCommand", "MotionSpeed"] },
        { id: "Reset_MappingItem_MotionMinSpeed_4630", flag: "ShowMotionSpeedSettings", word: "Pad_Mapping_MotionStartSpeed",
            slider: { prop: "MotionMinSpeed", min: 0, max: 1600, small: 1, large: 10, whole: true, tip: "Pad_Mapping_MotionStartSpeed_Tooltip" },
            box: { prop: "MotionMinSpeed", whole: true }, unit: { text: DEGREES + "/s" }, reset: ["ResetSettingCommand", "MotionMinSpeed"] },
        { id: "Reset_MappingItem_MotionAngle_4639", flag: "ShowMotionAngleSettings", word: "Pad_Mapping_MotionLeanAngle",
            slider: { prop: "MotionAngle", min: 1, max: 90, small: 1, large: 5, whole: true, tip: "Pad_Mapping_MotionLeanAngle_Tooltip" },
            box: { prop: "MotionAngle", whole: true }, unit: { text: DEGREES }, reset: ["ResetSettingCommand", "MotionAngle"] },
        { id: "Reset_MappingItem_MotionDeadzone_4646", flag: "IsMotionAxisRow", word: "Pad_Mapping_MotionDeadzone",
            slider: { prop: "MotionDeadzone", min: 0, max: 90, small: 1, large: 5, whole: true, tip: "Pad_Mapping_MotionDeadzone_Tooltip" },
            box: { prop: "MotionDeadzone", whole: true }, unit: PERCENT, reset: ["ResetSettingCommand", "MotionDeadzone"] }
    ];

    // The output (1590-1669). How the sources combine shows with two sources
    // or more, and with one Incremental or Ramp source. Do Not Inherit shows
    // while the layer being authored inherits what it leaves unmapped. The
    // live value ends the line.
    function outputZone(ed) {
        var r = ed.row, bag = ed.body;
        var zone = h("div", "pm-outzone");
        var line = h("div", "pm-outline");
        zone.appendChild(line);

        var combine = h("div", "pm-linegroup");
        combine.appendChild(h("span", "pm-linelabel", MW.Pad_Combine_Label));
        var pick = valuePicker(ed, bag, r, "CombineMode", "AvailableCombineModes",
            { label: MW.Pad_Combine_Label, tip: MW.Pad_Combine_Tooltip, describe: true, search: COMBINE_SEARCH, ek: "combine" });
        pick.style.minWidth = "200px";
        combine.appendChild(pick);
        combine.appendChild(resetButton(bag, r, "ResetSettingCommand", "CombineMode", MW.Pad_Combine_Label));
        shownBy(bag, combine, r, "IsMultiSource");
        line.appendChild(combine);

        var inherit = h("div", "pm-linegroup");
        inherit.title = MW.Pad_Shift_NoInherit_Tooltip;
        inherit.appendChild(h("span", "pm-linelabel", MW.Pad_Shift_NoInherit));
        inherit.appendChild(switchBox(ed, bag, r, "NoInherit", MW.Pad_Shift_NoInherit));
        inherit.appendChild(resetButton(bag, r, "ResetSettingCommand", "NoInherit", MW.Pad_Shift_NoInherit));
        shownBy(bag, inherit, sec.pad, "IsActiveLayerInheriting");
        line.appendChild(inherit);

        line.appendChild(valuePart(ed));

        // Stick Trim (1671-1700): with Stick Trim picked on a trigger row of
        // two sources or more (ShouldShowTrimSettings, MappingItem.cs 2178).
        // The row's last source is the trim stick, and the ones before it
        // gate the trigger.
        var trim = h("div", "pm-outflex pm-trimline");
        TRIM.forEach(function (g) { trim.appendChild(underGroup(ed, r, g, bag)); });
        shownBy(bag, trim, r, "ShouldShowTrimSettings");
        zone.appendChild(trim);

        // The note (1701-1706): a Motion row holding a source it cannot
        // read, any other row holding a Motion source it cannot read, or a
        // preset whose report carries no motion. The row words it
        // (MotionRowNote, MappingItem.MotionRows.cs 117-145).
        var note = h("div", "pm-motionnote");
        function drawNote() { note.textContent = r.MotionRowNote == null ? "" : String(r.MotionRowNote); }
        drawNote();
        hear(r, "MotionRowNote", drawNote, bag.offs);
        shownBy(bag, note, r, "ShowMotionRowNote");
        zone.appendChild(note);

        // Motion Pitch, Yaw and Roll (1708-1774). A row with none of them
        // shows no part of the line, and the line takes no room.
        var motion = h("div", "pm-outflex pm-motionline");
        MOTION.forEach(function (g) { motion.appendChild(underGroup(ed, r, g, bag)); });
        zone.appendChild(motion);

        // FormulaEditor (1776-2071), last in the zone: pad-formula.js draws
        // it, and it shows while the row shows its Custom formula
        // (ShouldShowCustomExpression, 1784). The row's body takes it away
        // with itself (dropEditor), and a new graph builds a new body.
        if (global.BoxFormula) ed.formula = global.BoxFormula.mount(zone, r);
        return zone;
    }

    // SourceBox's answer for its inner width (SourceLinePanel.cs 153-174,
    // 325-336): narrow under the columns' least, and in a narrow box Source
    // takes a line of its own where the line would leave it under its least.
    // The formula's letters open a column before Device.
    function planBox(ed) {
        var letters = ed.row.ShouldShowCustomExpression === true, w = ed.width, needs = lineNeeds(ed);
        var narrow = w > 0 && w < narrowBelow(letters, needs);
        var under = (letters ? SL_LETTER : 0) + SL_NARROW_DEVICE;
        var room = Math.max(under + SL_MODE, w - needs.remove) - under - SL_MODE;
        ed.box.style.setProperty("--sl-remove", needs.remove + "px");
        ed.box.classList.toggle("letters", letters);
        ed.box.classList.toggle("narrow", narrow);
        ed.box.classList.toggle("srcoff", narrow && room < needs.source);
    }

    function buildEditor(r) {
        var ed = { row: r, body: newBag(), lines: newBag(), timers: [], width: 0, filterKey: filterOf().key, formula: null };
        ed.el = h("div", "pm-details");
        var box = ed.box = h("div", "pm-srcbox");
        ed.el.appendChild(box);
        // A mark across the box's top, which no answer resizes, carries its
        // inner width.
        var mark = h("div", "pm-srcbox-mark");
        box.appendChild(mark);
        ed.sizer = new ResizeObserver(function (entries) {
            var w = entries[entries.length - 1].contentRect.width;
            if (w === ed.width) return;
            ed.width = w;
            planBox(ed);
        });
        ed.sizer.observe(mark);

        box.appendChild(headLine());
        ed.linesEl = h("div", "pm-lines");
        box.appendChild(ed.linesEl);
        fillLines(ed);
        box.appendChild(addSourceRow(ed));
        box.appendChild(outputZone(ed));

        var offs = ed.body.offs;
        hear(r, "ShouldShowCustomExpression", function () { planBox(ed); }, offs);
        ["ExtraSources", "ModeHolder", "ShapingHolder"].forEach(function (p) {
            hear(r, p, function () { if (!sameShape(ed.shape, linesShape(r))) fillLines(ed); }, offs);
        });
        ["AvailableInputs", "KeyInputs", "ParamInputs"].forEach(function (p) {
            hear(r, p, function () { refillPickers(ed); }, offs);
        });
        planBox(ed);
        UI.upgrade(ed.el);
        return ed;
    }

    // The body of the open row r: the one it has, or a new one.
    function editorFor(r) {
        sec.edUsed = true;
        if (sec.ed && sec.ed.row === r) {
            syncPickerFilter(sec.ed);
            return sec.ed.el;
        }
        dropEditor();
        sec.ed = buildEditor(r);
        return sec.ed.el;
    }

    function dropEditor() {
        var ed = sec && sec.ed;
        if (!ed) return;
        sec.ed = null;
        if (ed.formula) ed.formula.unmount();
        ed.formula = null;
        dropBag(ed.body);
        dropBag(ed.lines);
        ed.timers.forEach(function (id) { global.clearTimeout(id); });
        ed.timers = [];
        ed.sizer.disconnect();
        if (ed.el.parentNode) ed.el.parentNode.removeChild(ed.el);
    }

    // The view

    // TabBtn_Click (PadPage.xaml.cs 2326-2330): GoToTab writes the slot's
    // tab on a box the page follows (padforge.pad.goToTab), and the view
    // changes at once.
    function goTab(tab) {
        if (!sec) return;
        global.padforge.pad.goToTab(sec.pad, tab);
        showTab(tab);
    }

    // Shows the picture, tab 0, or the list, tab 2. Under the picture the
    // table's rows become the picked control's, and its selection the
    // picked row or none (OnButtonsViewChanged, 1968-1975).
    function showTab(tab) {
        if (!sec || sec.st.tab === tab) return;
        sec.st.tab = tab;
        if (!isList()) followPick();
        showView();
    }

    function showView() {
        var list = isList();
        // The pickers take the list's search while the list shows
        // (ApplyMappingPickerFilter, PadViewModel.cs 1670-1674).
        pickerFilter().setListShown(sec.pad, list);
        if (list) {
            dropPicture();
            if (!sec.list) buildList();
            syncPicked();
            renderList();
            if (sec.st.open) {
                var ri = indexOfTarget(sec.st.open);
                var row = ri >= 0 ? sec.list.table.querySelector('.pm-row[data-r="' + ri + '"]') : null;
                if (row) row.scrollIntoView({ block: "nearest" });
            }
        } else {
            dropList();
            if (!picture) buildPicture();
        }
        renderHead();
        renderChips();
        renderKbms();
    }

    // What the card's head reads (renderHead, fillTab and syncRename) and
    // what the chips and their tooltips read (renderChips and chipTipKey),
    // but for the members onPadChange names itself.
    var HEAD_MEMBERS = ["HasShiftLayers", "LayerTabs", "ActiveLayerMask", "RenameLayerPopup", "KbmSurfaceScopeVisible",
        "MapAllButtonText", "MapAllButtonTooltip"];
    var CHIP_MEMBER = /^(HasAnyPipelineChips|PipelineShiftSummary|Pipeline[A-Za-z]+(Active|Live|TipRows))$/;

    function onPadChange(value, prop) {
        if (!sec) return;
        if (prop === "Mappings" || prop === "ListColumns" || prop === "OutputType") {
            // Rows built again, or another type: the bar reads the picked
            // row again (ApplyMappingPickerFilter, PadViewModel.cs
            // 1757-1760).
            sec.type = typeOf(sec.pad);
            schedule("head", "chips", "list", "picked");
            if (prop === "OutputType") followView();
        } else if (prop === "KbmRowsLeftOut") {
            // Another surface mode, keyboard or mouse: the table and the bar
            // follow (NotifyKbmSurfacesChanged, PadViewModel.cs 1115-1140).
            schedule("head", "list", "picked");
        } else if (prop === "ProfileId" || prop === "ExtendedConfig" || prop === "MidiConfig" || prop === "KbmPicture" ||
            prop === "Model3DAppearances") {
            // What picks the view, and the colorway store the 2D view follows
            // (OnVmPropertyChanged, ControllerModel2DView.xaml.cs 176-184).
            followView();
        } else if (VIEW_MEMBERS.indexOf(prop) >= 0) {
            // The sticks and triggers, up to 30 times a second. They move
            // the picture and pick none. The 3D view follows them itself.
            queuePose();
        } else if (POSE_MEMBERS.indexOf(prop) >= 0) {
            queuePose();
            if (picture && TOUCH_ROLES.indexOf(prop) >= 0) paintTouch(picture.touch, prop);
        } else if (prop === "LeftGripTouch" || prop === "RightGripTouch") {
            if (picture) paintTouch(picture.touch, prop);
        } else if (prop === "CurrentRecordingTarget") {
            if (picture) flashTouch(picture.touch, value);
            if (picture && picture.live) picture.live.flash(value);
            onRecordingTarget(value);
        } else if (prop === "MapAllPromptText") {
            schedule("line");
        } else if (prop === "IsMapAllActive") {
            schedule("head", "line");
        } else if (prop === "RecordRefusal") {
            // ShowRecordRefusal (PadViewModel.Sections.cs 739-752): a word
            // the box sends shows on the line, also after a pick took the
            // last one off. A click on the picture asks for it again
            // (onPictureRecord).
            if (isText(value)) sec.st.refusalHidden = false;
            schedule("line");
        } else if (prop === "MappingInputSearch") {
            // MappingInputSearch's setter (PadViewModel.cs 1564-1572): the
            // list's rows follow the search, and so do the pickers (mount).
            schedule("head", "list");
        } else if (prop === "PickerDeviceFilterEntries") {
            if (sec.head && !sec.head.pop.hidden) fillFilter();
            schedule("head");
        } else if (KBM_MEMBERS.indexOf(prop) >= 0) {
            // What the Keyboard + Mouse foot reads (renderKbm).
            schedule("kbm");
        } else if (OUT_PAD.indexOf(prop) >= 0 || EXT_PAD.indexOf(prop) >= 0) {
            // What only the output cards and the Extended card read, which
            // follow it themselves (drawOutput and drawExtended).
        } else if (prop === "IsButtonsListView") {
            // The box's view of Buttons (PadViewModel.Sections.cs 139-145),
            // which a click here, a tab set elsewhere or the box itself
            // changed, followed on a box the page follows
            // (OnButtonsViewChanged, PadPage.xaml.cs 4479-4482). One sent
            // before the box answered the page's last tab is older than it.
            var bp = global.padforge.pad;
            if (typeof value === "boolean" && bp.followsBox(sec.pad) && bp.sentTab(sec.pad) < 0) showTab(value ? 2 : 0);
        } else if (HEAD_MEMBERS.indexOf(prop) >= 0) {
            schedule("head");
        } else if (CHIP_MEMBER.test(prop)) {
            schedule("chips");
        }
        // Any other member draws nothing here. The pad's live numbers, such
        // as the motion's, change 30 times a second.
    }

    function mount(el, pad) {
        var root = h("div", "pv-section");
        sec = {
            pad: pad || null, st: stateOf(pad), root: root, type: "", rows: [], cols: [],
            padOffs: [], listOffs: [], headOffs: [], popOffs: [], popTimers: [], flags: {}, frame: 0,
            head: null, chips: null, list: null, menu: null, cellDown: null, keepClosed: null,
            renameOffs: [], rename: null, renameMask: null
        };
        sec.type = typeOf(sec.pad);
        buildHead();
        sec.chips = buildChips();
        root.appendChild(sec.head.el);
        root.appendChild(sec.chips.el);
        root.addEventListener("keydown", onRootKey, true);
        document.addEventListener("keydown", onPageKey);
        document.addEventListener("pointermove", onTipMove, true);
        document.addEventListener("pointerdown", tipDismissAll, true);
        document.addEventListener("pointerup", tipDismissAll, true);
        document.addEventListener("pointerout", onTipOut, true);
        el.appendChild(root);
        UI.upgrade(sec.head.el);
        if (sec.pad) hear(sec.pad, "*", onPadChange, sec.padOffs);
        // The user's own colorways can change while one shows
        // (ShellCatalog.Changed, ControllerModel2DView.xaml.cs 114-126). The
        // 3D view hears of it itself.
        hear(bm() && bm().root ? bm().root() : null, "Shells", function () { if (picture) picture.showColorways(picture.info); }, sec.padOffs);
        sec.padOffs.push(pickerFilter().follow(sec.pad, function () { if (sec && sec.ed) syncPickerFilter(sec.ed); }));
        var mroot = bm() && bm().root ? bm().root() : null;
        if (mroot && mroot.MouseFamilyPreview) hear(mroot.MouseFamilyPreview, "*", syncPreviews, sec.padOffs);
        // The rename popup follows the box's, from the head's first drawing
        // on (renderHead).
        var rename = renamePopup();
        if (rename) hear(rename, "*", syncRename, sec.renameOffs);
        // On a box the page follows, the view of the tab the page has just
        // written, else the view the box holds for this slot.
        var bp = global.padforge.pad, sentTab = bp.sentTab(sec.pad);
        if (sec.pad && bp.followsBox(sec.pad)) {
            if (sentTab === 0 || sentTab === 2 || sentTab === 17) sec.st.tab = sentTab === 2 ? 2 : 0;
            else if (typeof sec.pad.IsButtonsListView === "boolean") sec.st.tab = sec.pad.IsButtonsListView ? 2 : 0;
        }
        showView();
    }

    function unmount() {
        if (!sec) return;
        document.removeEventListener("keydown", onPageKey);
        document.removeEventListener("pointermove", onTipMove, true);
        document.removeEventListener("pointerdown", tipDismissAll, true);
        document.removeEventListener("pointerup", tipDismissAll, true);
        document.removeEventListener("pointerout", onTipOut, true);
        tipReset();
        stop(sec.padOffs);
        stop(sec.headOffs);
        if (sec.frame) global.cancelAnimationFrame(sec.frame);
        sec.frame = 0;
        closeMenu();
        if (sec.head) {
            closeFilter();
            if (sec.head.pop.parentNode) sec.head.pop.parentNode.removeChild(sec.head.pop);
            if (sec.head.searchTimer) global.clearTimeout(sec.head.searchTimer);
            sec.head.searchTimer = 0;
        }
        dropFilter();
        dropList();
        dropPicture();
        stop(sec.renameOffs);
        dropRename();
        previewViews = [];
        sec = null;
    }

    // The page under the card's head scrolls inside the section. On a box
    // the page does not follow, a section that leaves the strip while it
    // shows gives way to the picture, tab 0 (EnsureSelectedTabAvailable,
    // PadPage.xaml.cs 1601-1608), through toFirstTab before the page mounts
    // this one. On a box it follows, the box's tab moves and its view
    // comes with IsButtonsListView.
    global.padforge.pad.section(0, {
        mount: mount, unmount: unmount, scrolls: true,
        toFirstTab: function (pad) { stateOf(pad).tab = 0; }
    });
})(window);
