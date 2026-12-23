// Section 5, Macros & Menus, of the controller page: PadForge's section 5
// (Views/PadPage.xaml 13450-17437, bb59658c8). This file ports the
// section's frame and the looks of its rows (13450-13482), the card of the
// slot's macros (13485-13548 and 13592-13593), the editor's card
// (13594-13613) with its empty state (13614-13634) and the macro editor's
// head (13635-13694), with the code behind them (Views/PadPage.xaml.cs
// 2226-2243 and 2326-2365) and the members they bind
// (ViewModels/PadViewModel.cs 6311-6375, PadViewModel.Sections.cs 181-207,
// ViewModels/MacroItem.cs 84-175). The editor's Do part (14243-16203) is
// pages/pad-macro-actions.js, which the editor mounts where PadForge
// puts it.
//
// The macro editor's When block (13695-14242) and More fold
// (16204-16361) are whenBlock and moreFold. The menus' part ports its
// list (13549-13591) and the menu editor's head, its Opens and Cells
// blocks (16456-17086) and its More fold (17156-17373), whose own left-out
// rows menuMore names. Left out, since the on-screen keyboard is a window
// on the PC's screen: the menu editor's Keyboard block (17087-17155) and
// the template of its control rows, KeyboardControlRowTemplate
// (16393-16433), which only that block uses.
//
// Copy, Paste and Copy From are the list's More (13500-13516), and Copy is
// in the head's More too (13656). The box runs MainWindow's handlers for
// them (model/PageRoot.Clipboard.cs). Paste reads this computer's
// clipboard where the browser lets it, and the box's otherwise (pad-kit.js
// pasteFromComputer).
//
// The box runs PadForge's PadViewModel and MacroItem. The page shows their
// members as the box sends them, writes the ones the markup binds two
// ways, and runs a command while the box offers it ($commands).
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI, K = global.BoxPadKit;
    var h = S.h, el = K.el, svg = K.svg, Source = K.Source;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var SW = BoxWords({
        Common_Delete: "Delete", // 64
        Common_Remove: "Remove", // 66
        Common_Copy: "Copy", // 71
        Common_Paste: "Paste", // 72
        Common_Duplicate: "Duplicate", // 73
        Common_Rename: "Rename", // 74
        Common_Enabled: "Enabled", // 75
        Common_More: "More", // 79
        Common_Stop: "Stop", // 105
        Common_Record: "Record", // 107
        Macro_RecordHint: "Press buttons or move an axis/trigger to record. Axes are detected when deflected past " +
            "50%.", // 3774
        Common_Clear: "Clear", // 109
        Common_Ms: "ms", // 121
        Macro_EmptyHint: "Pick a macro in the list, or press + beside Macros to make one.", // 429
        Pad_Macros: "Macros", // 1899
        Pad_ResetSection_Format: "Reset {0}", // 2087
        Menu_Reset_Style: "Reset Style", // 2344
        Menu_Reset_CustomX: "Reset Custom X", // 2347
        Menu_Reset_CustomY: "Reset Custom Y", // 2348
        Menu_Reset_HostHalf: "Reset Pad Half", // 2350
        Menu_Reset_Cell: "Reset Cell", // 2354
        Common_Reset_DeadZone: "Reset Deadzone", // 2356
        Macro_Reset_HoldTime: "Reset Hold Time", // 2357
        Macro_Reset_PressWindow: "Reset Press Window", // 2358
        Macro_Reset_Interval: "Reset Interval", // 2359
        Pad_Reset_AxisToButtonDeadZone: "Reset Axis-to-Button Deadzone", // 2365
        Pad_CopyFrom: "Copy From" + String.fromCharCode(0x2026), // 2398
        Pad_CopyFromTooltip: "Copy settings from another configured device", // 2399
        Pad_HeaderDeadZone: "Axis-to-Button Deadzone", // 2418
        Pad_Invert: "Invert", // 2419
        Pad_Half: "Half", // 2420
        Pad_Formula_Insert: "Insert", // 2474
        Pad_Formula_StarterRecipes: "Starter Recipes", // 2475
        Pad_Formula_Status_And: "and", // 2483
        Pad_Formula_Chip_Add: "Add", // 2488
        Pad_Formula_Chip_Subtract: "Subtract", // 2489
        Pad_Formula_Chip_Multiply: "Multiply", // 2490
        Pad_Formula_Chip_Divide: "Divide", // 2491
        Pad_Formula_Chip_NegateA: "Negate the first source", // 2492
        Pad_Formula_Chip_OpenGroup: "Open group", // 2493
        Pad_Formula_Chip_CloseGroup: "Close group", // 2494
        Pad_Formula_Chip_Half: "0.5: half", // 2495
        Pad_Formula_Chip_LessThan: "Less than", // 2496
        Pad_Formula_Chip_GreaterThan: "Greater than", // 2497
        Pad_Formula_Chip_LessOrEqual: "Less than or equal", // 2498
        Pad_Formula_Chip_GreaterOrEqual: "Greater than or equal", // 2499
        Pad_Formula_Chip_Equal: "Equal to", // 2500
        Pad_Formula_Chip_NotEqual: "Not equal to", // 2501
        Pad_Formula_Chip_BothConditions: "Both conditions true", // 2502
        Pad_Formula_Chip_EitherCondition: "Either condition true", // 2503
        Pad_Formula_Chip_FlipBool: "Flip true/false", // 2504
        Pad_Formula_Chip_If: "If, with pattern (condition) ? then : else", // 2505
        Pad_Formula_Chip_Else: "Else half of an if-then-else", // 2506
        Pad_Formula_Chip_And_Face: "and", // 2507
        Pad_Formula_Chip_Or_Face: "or", // 2508
        Pad_Formula_Chip_Not_Face: "not", // 2509
        Pad_Formula_Chip_If_Face: "if?", // 2510
        Pad_Formula_Chip_Else_Face: "else:", // 2511
        Pad_Formula_Chip_Abs: "Magnitude (drops the sign)", // 2512
        Pad_Formula_Chip_Min: "Smaller of two values", // 2513
        Pad_Formula_Chip_Max: "Larger of two values", // 2514
        Pad_Formula_Chip_Clamp: "Keep within a range: clamp(value, low, high)", // 2515
        Pad_Formula_Chip_Sign: "-1, 0, or +1 from input’s sign", // 2516
        Pad_Formula_Chip_Lerp: "Blend two values: lerp(a, b, mix0to1)", // 2517
        Pad_Formula_Chip_Round: "Round to nearest whole number", // 2518
        Pad_Formula_Chip_Sqrt: "Square root", // 2519
        Pad_Formula_Chip_Pow: "Raise to a power: pow(value, exponent). A response curve.", // 2520
        Pad_Formula_Chip_Hypot: "Distance from center for a pair: hypot(x, y). The input to a radial dead zone.", // 2521
        Pad_Formula_Chip_Deadzone: "Rescale past a dead zone: deadzone(value, inner, outer). Inside inner reads 0, outer reads full, sign kept.", // 2522
        Pad_Formula_Chip_Floor: "Round down: floor(value).", // 2523
        Pad_Formula_Chip_Ceil: "Round up: ceil(value).", // 2524
        Pad_Formula_Chip_Sin: "Sine of an angle in radians: sin(angle).", // 2525
        Pad_Formula_Chip_Cos: "Cosine of an angle in radians: cos(angle).", // 2526
        Pad_Formula_Chip_Tan: "Tangent of an angle in radians: tan(angle).", // 2527
        Pad_Formula_Chip_Atan2: "Angle of a pair in radians: atan2(y, x). Pairs with hypot for stick direction.", // 2528
        Pad_Formula_Preset_HalfScale_Name: "Half Scale", // 2529
        Pad_Formula_Preset_HalfScale_Tooltip: "A at half strength", // 2530
        Pad_Formula_Preset_QuarterScale_Name: "Quarter Scale", // 2531
        Pad_Formula_Preset_QuarterScale_Tooltip: "A at quarter strength", // 2532
        Pad_Formula_Preset_ReverseA_Name: "Reverse a", // 2533
        Pad_Formula_Preset_ReverseA_Tooltip: "Flip A’s sign", // 2534
        Pad_Formula_Preset_CapTo1_Name: "Cap to ±1", // 2535
        Pad_Formula_Preset_CapTo1_Tooltip: "Sum A + B but never exceed ±1", // 2536
        Pad_Formula_Preset_WeightedBlend_Name: "Weighted Blend", // 2537
        Pad_Formula_Preset_WeightedBlend_Tooltip: "70% of A + 30% of B", // 2538
        Pad_Formula_Preset_Difference_Name: "Difference", // 2539
        Pad_Formula_Preset_Difference_Tooltip: "A minus B", // 2540
        Pad_Formula_Preset_AUnlessIdle_Name: "a Unless Idle", // 2541
        Pad_Formula_Preset_AUnlessIdle_Tooltip: "Use A, but if A is at rest, fall back to B", // 2542
        Pad_Formula_Preset_ThresholdGate_Name: "Threshold Gate", // 2543
        Pad_Formula_Preset_ThresholdGate_Tooltip: "Fire fully if A is past halfway, otherwise zero. Turns an axis into a button.", // 2544
        Pad_Formula_Preset_BothPressed_Name: "Both Pressed", // 2545
        Pad_Formula_Preset_BothPressed_Tooltip: "Fire only when A and B are both pushed", // 2546
        Pad_Formula_Preset_StrongerWins_Name: "Stronger Wins", // 2547
        Pad_Formula_Preset_StrongerWins_Tooltip: "Whichever of A or B is pushed harder, with sign", // 2548
        Pad_Sticks_Section_DeadZone: "Deadzone", // 2581
        Macro_Name: "Name", // 2603
        Macro_When_Header: "When", // 2604
        Macro_Fire: "Fire", // 2605
        Macro_OnPress: "On Press", // 2606
        Macro_OnRelease: "On Release", // 2607
        Macro_WhileHeld: "While Held", // 2608
        Macro_Always: "Always", // 2609
        Macro_CustomExpression: "Custom Expression", // 2610
        Macro_Expression_Header: "Trigger Formula", // 2611
        Macro_Expression_Tooltip: "Reference variables as a, b, c, … (or s[0], s[1], …). Supports + - * / && || ?: and every function on the chip row below. The macro fires on the rising edge when the formula’s value crosses 0.5.", // 2612
        Macro_Expression_Variables: "Variables", // 2613
        Macro_Expression_AddVariable: "+ Add Variable", // 2614
        Macro_Expression_Hint: "Each row defines one variable letter (a, b, c, …). Choose Assigned Devices to bind a button, POV, or axis on a physical device, or Virtual Controller to read a channel on the slot’s combined virtual controller output.", // 2615
        Macro_Expression_Recipe_Single: "a alone", // 2616
        Macro_Expression_Recipe_Single_Tooltip: "Fire when variable a goes from 0 to 1.", // 2617
        Macro_Expression_Recipe_Both: "a and b", // 2618
        Macro_Expression_Recipe_Both_Tooltip: "Fire only when both a and b are active. Classic chord.", // 2619
        Macro_Expression_Recipe_Either: "a or b", // 2620
        Macro_Expression_Recipe_Either_Tooltip: "Fire when either a OR b is active.", // 2621
        Macro_Expression_Recipe_AButNotB: "a but not b", // 2622
        Macro_Expression_Recipe_AButNotB_Tooltip: "Fire when a is active and b is not.", // 2623
        Macro_Expression_Recipe_AxisOverHalf: "Axis past 50%", // 2624
        Macro_Expression_Recipe_AxisOverHalf_Tooltip: "Fire when stick axis a is deflected more than 50% from rest.", // 2625
        Macro_Source: "Source", // 2626
        Macro_InputDevice: "Assigned Devices", // 2627
        Macro_OutputController: "Virtual Controller", // 2628
        Macro_Threshold: "Threshold", // 2629
        Macro_ConsumeTrigger: "Consume Trigger Buttons (Hide from Game)", // 2630
        Macro_ConsumeTrigger_Tooltip: "Eats the trigger input so the game never sees it. Works for virtual controller buttons, raw device buttons, and touchpad or gyro style inputs. Axis-threshold, POV, and gesture triggers are not consumed.", // 2631
        Macro_Layer: "Layer", // 2632
        Macro_Layer_Tooltip: "Which shift layer this macro belongs to. Any layer fires regardless of the engaged layer. Base and named layers fire only while that layer is engaged, exactly like a mapping row.", // 2633
        Macro_AlwaysDesc: "Runs continuously while this virtual controller is active. No trigger button required.", // 2635
        Macro_Repeat: "Repeat", // 2686
        Macro_RepeatMode: "Mode", // 2687
        Macro_Once: "Once", // 2688
        Macro_FixedCount: "Fixed Count", // 2689
        Macro_UntilRelease: "Until Release", // 2690
        Macro_Count: "Count", // 2691
        Macro_DelayMs: "Delay", // 2692
        Macro_NewMacro: "New Macro", // 2694
        Macro_NotSet: "Not set. Click Record.", // 2697
        Macro_RepeatInterval_Label: "Interval", // 2795
        Macro_AddTriggerFromList: "Add from List", // 3775
        Macro_ClearTrigger: "Clear Trigger", // 3776
        Macro_AddTriggerFromList_Tooltip: "Pick a trigger input from the slot’s devices instead of recording it. Touchpad gestures turned on under Motion & Touch appear here.", // 3777
        Macro_RemoveTriggerInput: "Remove Input", // 3778
        Pad_Either: "Bidirectional", // 3782
        Pad_Either_Tooltip: "When Half is on, fire on deflection past the deadzone in either direction from center (Invert has no effect).", // 3787
        Macro_AxisDirection: "Direction", // 3793
        Macro_AxisDirection_Any: "Any", // 3794
        Macro_AxisDirection_Positive: "Positive", // 3795
        Macro_AxisDirection_Negative: "Negative", // 3796
        Menu_Binding_Macro: "Macro", // 4407
        Menu_MacroPicker_Tip: "The macro this cell triggers. The macro’s own trigger mode applies while the cell is fired.", // 4408
        Menu_ChooseIcon_Tip: "Choose this cell’s icon: an emoji, an entry from an icon package, or an image file.", // 4409
        Menu_Icon_None: "No Icon", // 4410
        Menu_Icon_PickTitle: "Pick an Icon", // 4411
        IconPicker_Emoji: "Emoji", // 4412
        IconPicker_Images: "Images", // 4413
        IconPicker_NoPackages: "No icon packages added yet. Use Browse Files for an image or an icon package.", // 4414
        Macro_Sound_BrowseFiles: "Browse Files" + String.fromCharCode(0x2026), // 4538
        FileDialog_IconPickerFilter: "Images and icon packages|*.png;*.jpg;*.jpeg;*.bmp;*.gif;*.pficons|Icon packages (*.pficons)|*.pficons", // 3640
        Macro_HoldForMs: "On Long Press", // 5124
        Macro_ShortPress: "On Short Press", // 5125
        Macro_ShortPress_Tooltip: "Fires once when the trigger is released before the hold time elapses. Holding past the threshold fires nothing, so pairing it with On Long Press on the same button gives tap-vs-hold.", // 5126
        Macro_HoldForMs_Tooltip: "Fires once after the trigger has been held continuously for the hold time. A shorter tap does nothing.", // 5127
        Macro_DoublePress: "On Double Press", // 5128
        Macro_DoublePress_Tooltip: "Fires when the trigger is pressed twice within the press window. If held on the second press, it stays active until release.", // 5129
        Macro_SinglePress: "On Single Press", // 5130
        Macro_SinglePress_Tooltip: "Fires when a press is not followed by a second press within the press window, so it can share a button with Double or Triple Press. On Press fires instantly instead.", // 5131
        Macro_TriplePress: "On Triple Press", // 5132
        Macro_TriplePress_Tooltip: "Fires when the trigger is pressed three times within the press window. If held on the third press, it stays active until release.", // 5133
        Macro_Toggle: "Toggle", // 5134
        Macro_Toggle_Tooltip: "First press latches the actions on. Press again to release. Holds and repeats stay active until the second press.", // 5135
        Macro_Turbo: "Turbo", // 5136
        Macro_Turbo_Tooltip: "Repeats the actions at the interval below for as long as the trigger is held.", // 5137
        Macro_TriggerDoublePressMs_Label: "Press Window", // 5139
        Macro_TriggerHoldMs_Label: "Hold Time", // 5140
        Pad_Menus: "Menus", // 5202
        Menu_EmptyHint: "Menus turn a physical stick or touchpad into an on-screen ring or grid. Press + beside Menus to make one, pick what opens it, then give each cell a name and an action.", // 5203
        Menu_NewMenu: "New Menu", // 5204
        Menu_Name: "Menu Name", // 5206
        Menu_Enabled: "Enabled", // 5207
        Menu_Opens_Header: "Opens", // 5208
        Menu_Style: "Style", // 5209
        Menu_HostHalf: "Pad Half", // 5216
        Menu_Cells: "Cells", // 5225
        Menu_AddCell: "Add Cell", // 5232
        Menu_RemoveLastCell: "Remove Last Cell", // 5233
        Menu_EditCell: "Edit Cell", // 5234
        Menu_Cell_Name: "Name", // 5235
        Menu_Cell_Action: "Action", // 5236
        Menu_Cell_Icon: "Icon", // 5237
        Menu_Binding_Key: "Keyboard Key", // 5240
        Menu_Binding_Button: "Controller Button", // 5241
        Menu_Style_Tip: "Radial Ring picks a cell by direction, like a weapon wheel. Touch Grid picks a cell by position: where the finger sits on the pad, or where the stick points. Hotbar shows a row of cells, steps along it and fires the selected cell, each with its own control.", // 5242
        Menu_HostHalf_Tip: "Limit this menu to one half of the trackpad, so two menus can share the pad.", // 5244
        Menu_CellLabel_Tip: "Text shown on this cell in the overlay.", // 5258
        Menu_BindingKind_Tip: "What this cell does when it fires: “Keyboard Key” presses a keyboard key, “Controller Button” presses a button on this slot’s virtual controller. A cell set to “None” still fires as a menu-item source for mappings and macro triggers.", // 5259
        Menu_CustomX: "Steer X", // 5262
        Menu_CustomY: "Steer Y", // 5263
        Menu_CustomAxis_Tip: "Record any two axes to steer the menu, each pushed past the Engage Deadzone. While Opens With is empty, that push opens the menu too. This is how joysticks, wheels, and other non-gamepad devices host menus.", // 5264
        Pad_Section_Macros: "Macros & Menus", // 5295
        ResetLabel_OutputChannel: "Output Channel", // 5798
        Macro_GameTelemetry: "Game Telemetry", // 6339
        Macro_ScriptValue: "Script Value", // 6340
        Macro_DeviceConnection: "Device Connection", // 6341
        Macro_UntilNextPress: "Until Next Press", // 6592
        Menu_Hotbar_Show: "Show or Hide", // 6733
        Menu_Hotbar_Show_Tip: "Shows the bar, and hides it on the next press. A bar hidden this way opens on its middle cell next time.", // 6734
        Menu_Hotbar_Previous: "Previous", // 6735
        Menu_Hotbar_Previous_Tip: "Selects the cell to the left, skipping cells with nothing set.", // 6736
        Menu_Hotbar_Next: "Next", // 6737
        Menu_Hotbar_Next_Tip: "Selects the cell to the right, skipping cells with nothing set.", // 6738
        Menu_Hotbar_Fire: "Fire", // 6739
        Menu_Hotbar_Fire_Tip: "Fires the selected cell, as Fire Mode says.", // 6740
        Menu_Hotbar_Caption: "Show or Hide brings up a row of cells, Previous and Next step along it, and Fire fires the selected cell. A control left empty takes the Opens With direction: down, left, right or up.", // 6741
        Menu_Hotbar_Wrap: "Wrap Around", // 6742
        Menu_Hotbar_Wrap_Tip: "Stepping past the last cell goes to the first, and back. Off, the selection stops at either end.", // 6743
        Menu_Hotbar_DismissOnFire: "Hide After Firing", // 6744
        Menu_Hotbar_DismissOnFire_Tip: "Fire hides the bar. Off, the bar stays up and the same cell can fire again.", // 6745
        Menu_Hotbar_Recenter: "Re-Center Each Time", // 6746
        Menu_Hotbar_Recenter_Tip: "While the bar is hidden, the selection goes back to the middle cell. Off, a bar that Fire hid opens on the cell it fired.", // 6747
        Menu_Reset_HotbarControl: "Reset Control", // 6748
        Menu_Style_Caption: "Radial Ring, Touch Grid and Hotbar fire their cells’ actions. Keyboard types the keys of the Windows layout in use.", // 6753
        Menu_Keyboard_OpensWith: "Opens With", // 6760
        Menu_Reset_OpensWith: "Reset Opens With", // 6762
        Menu_Keyboard_OpenPress: "Opens On", // 6824
        Menu_Reset_OpenPress: "Reset Opens On", // 6826
        Menu_Layer: "Layer", // 5706
        Menu_Layer_Tip: "Choose the layer that permits this menu. Any Layer and Base both allow it under other active layers. A named layer must match the currently active layer.", // 5707
        Menu_LayerHoldsOpen: "Layer Holds the Menu Open", // 5709
        Menu_LayerHoldsOpen_Tip: "Keep this menu open while its named layer is active. The selected physical input steers the highlight. Any Layer and Base open the menu the way its Opens rows set.", // 5710
        Menu_ShowOnWebController: "Show on Web Controller", // 5253
        Menu_ShowOnWebController_Tip: "Shows this menu as a page of the web controller’s Web Menus layout, where a tap on a tile fires its cell.", // 5254
        Menu_ClickInput: "Click Input", // 5265
        Menu_ClickInput_Tip: "The button the On Click and On Click Release fire modes use, recordable from any assigned device. Empty keeps the host’s default: the stick click or the trackpad click. Custom Axes openers have no default, so record one to use those fire modes.", // 5266
        Menu_Reset_Click: "Reset Click", // 2349
        Menu_FireMode: "Fire Mode", // 5220
        Menu_FireMode_Tip: "When the highlighted cell fires its binding. Each choice is explained below.", // 5245
        Menu_Reset_FireMode: "Reset Fire Mode", // 2351
        Menu_HasCenter: "Center Cell", // 5226
        Menu_HasCenter_Tip: "Adds a center cell, selected while the stick or finger rests inside the Engage Deadzone.", // 5250
        Menu_Deadzone: "Engage Deadzone", // 5230
        Menu_Deadzone_Tip: "For sticks, how far to push before ring cells highlight, and before the menu opens while Opens With is empty. On radial menus it is also the center region for both sticks and touchpads: inside it, the center cell is selected when one exists.", // 5251
        Menu_Reset_Deadzone: "Reset Engage Deadzone", // 2352
        Dashboard_MenuOverlay: "Menu Overlay", // 5272
        Menu_ShowLabels: "Show Labels", // 5227
        Menu_ShowLabels_Tip: "Draw each cell\u2019s label on the on-screen overlay.", // 5252
        Menu_Reset_Geometry: "Reset Menu Geometry", // 2353
        ResetLabel_PositionX: "Screen Position X", // 5807
        ResetLabel_PositionY: "Screen Position Y", // 5808
        Menu_Position_Tip: "Where the overlay\u2019s center sits on screen, in percent. 50 and 50 is the middle.", // 5255
        Menu_Scale: "Size", // 5228
        Menu_Scale_Tip: "Overlay size, in percent of its normal size.", // 5256
        Menu_Opacity: "Opacity", // 5229
        Menu_Opacity_Tip: "Overlay opacity. 100% is fully solid.", // 5257
        Menu_IconScale: "Icon Size", // 5715
        Menu_IconScale_Tip: "Icon size relative to the menu\u2019s normal icon size, from 25% to 200%. Clearing the icon " +
            "resets it to 100%.", // 5716
        Pad_Menus_IconPackages_Header: "Icon Packages", // 4423
        Pad_IconPackages_FoldHint: "Zip files of images for menu cells", // 4424
        Pad_Menus_IconPackages_Desc: "An icon package is one zip file of images with the .pficons extension. Add " +
            "one here, then pick its icons on any menu cell. PadForge reads straight from the file and never " +
            "unpacks it. Keep packages next to PadForge.exe to stay portable.", // 4425
        Pad_Menus_IconPackages_Add: "Add Package" + String.fromCharCode(0x2026), // 4426
        Pad_Menus_IconPackages_Add_Tooltip: "Add an existing .pficons file to the list.", // 4427
        Pad_Menus_IconPackages_Create: "Create Package" + String.fromCharCode(0x2026), // 4428
        Pad_Menus_IconPackages_Create_Tooltip: "Pick image files and save them as a new .pficons package.", // 4429
        Pad_Menus_IconPackages_Remove_Tooltip: "Remove the selected package from the list. The file is not " +
            "deleted.", // 4430
        Pad_Menus_IconPackages_Empty: "No icon packages added." // 4431
    });

    // The markup's Paths: New Macro's plus (13496), the pencil (13689) and
    // More's three dots (13650-13652).
    var PLUS = "M 8,3 L 8,13 M 3,8 L 13,8";
    var PENCIL = "M 3,13 L 3.6,10.2 L 10.8,3 L 13,5.2 L 5.8,12.4 Z M 9.4,4.4 L 11.6,6.6";
    var DOTS = "M0,2 a2,2 0 1 0 4,0 a2,2 0 1 0 -4,0 M7,2 a2,2 0 1 0 4,0 a2,2 0 1 0 -4,0 M14,2 a2,2 0 1 0 4,0 a2,2 0 1 0 -4,0";

    // Plumbing

    // The same value as the box sends it: a name, a number, a flag, or an
    // object the graph gives one identity.
    function same(a, b) {
        if (a === b) return true;
        return !!a && !!b && typeof a === "object" && typeof b === "object" && a.$id !== undefined && a.$id === b.$id;
    }

    // Every ComboBox in a part closes its list before the part goes, so no
    // list stays open over the page with its listeners on the document.
    function closeLists(node) {
        var selects = node.querySelectorAll("select");
        for (var i = 0; i < selects.length; i++) if (selects[i].boxCombo) selects[i].boxCombo.close();
    }

    // A Path with no Stretch, at its own coordinates in a square of its
    // Width and Height (16 unless size is given), stroked in the button's
    // Foreground with round caps, and round joins where the markup sets
    // them.
    function strokeIcon(d, width, roundJoin, size) {
        size = size || 16;
        var s = svg("svg", { width: size, height: size, viewBox: "0 0 " + size + " " + size, "class": "macros-path", "aria-hidden": "true", focusable: "false" });
        var a = { d: d, fill: "none", stroke: "currentColor", "stroke-width": width, "stroke-linecap": "round" };
        if (roundJoin) a["stroke-linejoin"] = "round";
        svg("path", a, s);
        return s;
    }

    // More's dots, Stretch Uniform into 16 by 4 and filled in the button's
    // Foreground. The geometry spans 18 by 4, so Uniform draws it 16 by
    // 3.56, centered, as the view box does.
    function dotsIcon() {
        var s = svg("svg", { width: 16, height: 4, viewBox: "0 0 18 4", "class": "macros-path", "aria-hidden": "true", focusable: "false" });
        svg("path", { d: DOTS, fill: "currentColor" }, s);
        return s;
    }

    // MacrosPartIndex (PadViewModel.Sections.cs 181-184): 0 while the
    // macros' part shows and 1 while the menus' does. The head's switch is
    // checked at first (13518) and follows it after (PadPage.xaml.cs
    // 2463-2484).
    function macrosPart(pad) {
        return pad.MacrosPartIndex === 0 || typeof pad.MacrosPartIndex !== "number";
    }

    // Menus are the pad kit's ContextMenu (pad-kit.js contextMenu).
    var contextMenu = K.contextMenu, SEPARATOR = K.MENU_SEPARATOR;

    // The list of the slot's macros and menus

    // A part's switch in a list head: a RadioButton with ListHeadSwitch,
    // named by its words. A click, and a check by any other means, go to
    // the part: GoToTab with its Tag, which sets SelectedConfigTab
    // (TabBtn_Click and TabBtn_Checked, PadPage.xaml.cs 2326-2365, GoToTab
    // 2441-2462), through the pad page's own goToTab where the box sends
    // the tabs it follows (padforge.pad.goToTab, pages/pad.js). A RadioButton
    // takes Space and not Enter (ButtonBase.cs
    // 27, RadioButton.cs 29). It is checked while on(pad) holds
    // (PadPage.xaml.cs 2463-2484).
    function partSwitch(src, pad, words, tab, on) {
        var part = h("div", "macros-list-switch", words);
        part.setAttribute("role", "radio");
        part.tabIndex = 0;
        K.keyboardRing(src, part);
        function partShown() { part.setAttribute("aria-checked", on(pad) ? "true" : "false"); }
        function goToPart() {
            part.setAttribute("aria-checked", "true");
            var P = global.padforge && global.padforge.pad;
            if (P && P.followsBox && P.followsBox(pad)) P.goToTab(pad, tab);
            else if (K.sent(pad, "SelectedConfigTab")) src.set(pad, "SelectedConfigTab", tab);
        }
        var spaceDown = false;
        part.addEventListener("click", goToPart);
        part.addEventListener("keydown", function (e) {
            if (e.key !== " " || e.ctrlKey || e.altKey || e.metaKey) return;
            e.preventDefault();
            spaceDown = true;
        });
        part.addEventListener("keyup", function (e) {
            if (e.key !== " " || !spaceDown) return;
            e.preventDefault();
            spaceDown = false;
            goToPart();
        });
        part.addEventListener("blur", function () { spaceDown = false; });
        src.watch(pad, "MacrosPartIndex", partShown);
        partShown();
        return part;
    }

    // A list head's add button: ListHeadButton in ember, named and tipped
    // by its words, running the pad's command.
    function addButton(src, pad, words, command) {
        var add = h("button", "ui-button quiet-reset macros-path-button macros-list-add");
        add.type = "button";
        add.title = words;
        add.setAttribute("aria-label", words);
        add.appendChild(strokeIcon(PLUS, 1.6, false));
        K.commandButton(src, add, pad, command);
        return add;
    }

    // MacrosListCard (13485-13593): the macros' head over their list, then
    // the menus' head over theirs. The macros' list shows the pad's Macros
    // and picks ListedMacro (13524-13525), which is SelectedMacro while
    // the macros' part shows and takes a picked one as SelectedMacro,
    // showing the macros' part (PadViewModel.Sections.cs 192-207). The
    // menus' list does the same with Menus and ListedMenu (13569-13570,
    // PadViewModel.Sections.cs 209-220).
    function listCard(src, pad, board) {
        var card = el("div", "card-border macros-list-card", null, board);

        // The head (13489-13522): TabNavigation Local, the switch first
        // (TabIndex 0) and New Macro after it (TabIndex 2).
        var head = el("div", "macros-list-head", null, card);

        // TabMacros (13517-13521), Tag 1, MacrosTabIndex
        // (PadViewModel.Sections.cs 187).
        head.appendChild(partSwitch(src, pad, SW.Pad_Macros, 1, macrosPart));

        // More (13500-13516): ListHeadButton, named and tipped More, docked
        // before New Macro (TabIndex 1). Its menu (MoreMenu_Click) holds
        // Copy, Paste and Copy From, the last tipped Pad_CopyFromTooltip,
        // each enabled while the box offers its command.
        var more = h("button", "ui-button quiet-reset macros-path-button macros-list-more");
        more.type = "button";
        more.title = SW.Common_More;
        more.setAttribute("aria-label", SW.Common_More);
        more.setAttribute("aria-haspopup", "menu");
        more.setAttribute("aria-expanded", "false");
        more.appendChild(dotsIcon());
        more.addEventListener("click", function () {
            contextMenu(more, [
                {
                    words: SW.Common_Copy,
                    enabled: src.has(pad, "CopyMacroCommand"),
                    run: function () { src.invoke(pad, "CopyMacroCommand"); }
                },
                {
                    words: SW.Common_Paste,
                    enabled: src.has(pad, "PasteMacroCommand"),
                    run: function () { K.pasteFromComputer(pad, "PasteMacroText", "PasteMacroCommand"); }
                },
                {
                    words: SW.Pad_CopyFrom,
                    tip: SW.Pad_CopyFromTooltip,
                    enabled: src.has(pad, "CopyMacroFromCommand"),
                    run: function () { src.invoke(pad, "CopyMacroFromCommand"); }
                }
            ]);
        });
        head.appendChild(more);

        // New Macro (13490-13499): AddMacroCommand (PadViewModel.cs
        // 6331-6345).
        head.appendChild(addButton(src, pad, SW.Macro_NewMacro, "AddMacroCommand"));

        var macros = partList(src, pad, card, {
            items: "Macros", listed: "ListedMacro", label: SW.Pad_Macros, row: macroRow
        });

        // The menus' head (13549-13567): a rule over it, the card's stroke
        // 1 on top, 8 above and 4 inside (13549), and the same head as the
        // macros', with TabMenus (TabIndex 0) and New Menu (TabIndex 1).
        var rule = el("div", "macros-list-rule", null, card);
        var menusHead = el("div", "macros-list-head", null, rule);
        // TabMenus (13561-13565), Tag 15, MenusTabIndex
        // (PadViewModel.Sections.cs 190), checked while MacrosPartIndex is 1.
        menusHead.appendChild(partSwitch(src, pad, SW.Pad_Menus, 15, function (p) { return p.MacrosPartIndex === 1; }));
        // New Menu (13551-13560): AddMenuCommand.
        menusHead.appendChild(addButton(src, pad, SW.Menu_NewMenu, "AddMenuCommand"));

        var menus = partList(src, pad, card, {
            items: "Menus", listed: "ListedMenu", label: SW.Pad_Menus, row: menuRow
        });

        return {
            close: function () {
                macros.close();
                menus.close();
            }
        };
    }

    // A macro's item (13528-13547): the dot, ember while IsEnabled and
    // quiet while not, the name, and Layer at the end while HasLayerScope.
    function macroRow(rs, macro, node) {
        var dot = el("span", "macros-list-dot", null, node);
        var name = el("span", "macros-list-name", null, node);
        var layer = el("span", "macros-list-end", SW.Macro_Layer, node);
        function draw() {
            var words = macro.Name == null ? "" : String(macro.Name);
            name.textContent = words;
            node.setAttribute("aria-label", words);
            dot.classList.toggle("off", macro.IsEnabled === false);
            K.show(layer, macro.HasLayerScope === true);
        }
        draw();
        rs.watch(macro, ["Name", "IsEnabled", "HasLayerScope"], draw);
    }

    // A menu's item (13573-13590): the dot, ember while Enabled and quiet
    // while not, the name, and the menu's style, KindLabel, at the end.
    function menuRow(rs, menu, node) {
        var dot = el("span", "macros-list-dot", null, node);
        var name = el("span", "macros-list-name", null, node);
        var kind = el("span", "macros-list-end", null, node);
        function draw() {
            var words = menu.Name == null ? "" : String(menu.Name);
            name.textContent = words;
            node.setAttribute("aria-label", words);
            dot.classList.toggle("off", menu.Enabled === false);
            kind.textContent = menu.KindLabel == null ? "" : String(menu.KindLabel);
        }
        draw();
        rs.watch(menu, ["Name", "Enabled", "KindLabel"], draw);
    }

    // A ListBox with PartList and PartListItem (13523-13548 and
    // 13568-13591), named by o.label, which tabs in once to its item with
    // the focus (KeyboardNavigation.TabNavigation Once). It shows the pad's
    // o.items and picks o.listed, two ways. o.row(src, item, node) draws an
    // item.
    function partList(src, pad, card, o) {
        var list = el("div", "macros-list", null, card);
        list.setAttribute("role", "listbox");
        list.setAttribute("aria-label", o.label);

        var rows = new Map(), order = [], stop = null, pressing = false;

        // An item (PartListItem, App.xaml 1014-1047), read by its name
        // (1017), each with its own Source for its members.
        function makeRow(item) {
            var row = { item: item, src: new Source(), node: h("div", "macros-list-item") };
            row.node.setAttribute("role", "option");
            row.node.tabIndex = -1;
            o.row(row.src, item, row.node);
            K.keyboardRing(src, row.node);
            return row;
        }

        function dropRow(row) {
            row.src.close();
            row.node.remove();
            if (stop === row) stop = null;
        }

        // The one tab stop: the item that had the focus last, the picked
        // one, or the first.
        function setStop(row) {
            stop = row;
            order.forEach(function (r) { r.node.tabIndex = r === row ? 0 : -1; });
        }

        function highlight() {
            var picked = null;
            order.forEach(function (r) {
                var on = same(r.item, pad[o.listed]);
                r.node.classList.toggle("selected", on);
                r.node.setAttribute("aria-selected", on ? "true" : "false");
                if (on) picked = r;
            });
            var next = stop && order.indexOf(stop) >= 0 ? stop : picked || order[0] || null;
            if (next) setStop(next);
        }

        function fill() {
            var keep = new Map();
            order = [];
            K.list(pad[o.items]).forEach(function (m) {
                if (!m || typeof m !== "object") return;
                var key = m.$id !== undefined ? m.$id : m;
                if (keep.has(key)) return;
                var row = rows.get(key);
                if (row && row.item !== m) {
                    dropRow(row);
                    row = null;
                }
                if (!row) row = makeRow(m);
                keep.set(key, row);
                order.push(row);
            });
            rows.forEach(function (row, key) { if (keep.get(key) !== row) dropRow(row); });
            rows = keep;
            order.forEach(function (row) { list.appendChild(row.node); });
            if (search.matched >= order.length) searchReset();
            highlight();
        }

        // Picking writes the item to o.listed, as the two-way
        // SelectedItem binding does, and shows the box's answer
        // (BindingExpressionBase.cs 1300-1326). The item is picked here at
        // once, as the ListBox picks it before its binding writes.
        function pick(row) {
            if (same(row.item, pad[o.listed])) return;
            order.forEach(function (r) {
                r.node.classList.toggle("selected", r === row);
                r.node.setAttribute("aria-selected", r === row ? "true" : "false");
            });
            src.set(pad, o.listed, row.item);
            src.settle(pad, o.listed, highlight);
        }

        // A picked item let go writes null, which the setters of
        // ListedMacro and ListedMenu pass over (PadViewModel.Sections.cs
        // 201-203 and 216), and the box's answer picks the item again.
        function unpick(row) {
            row.node.classList.remove("selected");
            row.node.setAttribute("aria-selected", "false");
            src.set(pad, o.listed, null);
            src.settle(pad, o.listed, highlight);
        }

        // NavigateToItem (ItemsControl.cs 2506-2524, ListBox.cs 898-930):
        // the focus to the item, brought into view, and with Single
        // selection the item picked, unless Control is down.
        function navigate(row, ctrl) {
            setStop(row);
            row.node.focus({ preventScroll: true });
            row.node.scrollIntoView({ block: "nearest", inline: "nearest" });
            if (!ctrl) pick(row);
        }

        function rowOf(target) {
            for (var i = 0; i < order.length; i++) if (order[i].node.contains(target)) return order[i];
            return null;
        }

        // TextSearch (TextSearch.cs 179-290, 360-500 and 640-700), which a
        // ListBox runs (ListBox.cs 65) on its items' Name (13526, 13571): a typed
        // character goes to the first item, from the one it matched last
        // while a search runs, whose name starts with what was typed, in
        // any case. The same character again goes on to the next item that
        // starts with what was typed before it. Backspace takes the last
        // character off. A search ends a second, two double-click times,
        // after its last key.
        var search = { prefix: "", chars: [], active: false, matched: -1, round: 0 };

        function searchReset() {
            search.prefix = "";
            search.chars = [];
            search.active = false;
            search.matched = -1;
            search.round++;
        }

        function searchTimeout() {
            var round = ++search.round;
            src.later(1000, function () { if (round === search.round) searchReset(); });
        }

        function lower(s) { return String(s).toLocaleLowerCase(); }

        function doSearch(ch) {
            var count = order.length;
            if (!count) return false;
            var repeated = search.chars.length > 0 && lower(search.chars[search.chars.length - 1]) === lower(ch);
            var start = search.active ? Math.max(0, search.matched) : 0;
            var prefix = lower(search.prefix), wanted = lower(search.prefix + ch);
            var match = -1, fallback = -1, used = false, first = true;
            for (var i = start; i < count;) {
                var name = order[i].item.Name, text = typeof name === "string" ? lower(name) : null;
                if (text !== null && text.indexOf(wanted) === 0) {
                    used = true;
                    match = i;
                    break;
                }
                if (repeated) {
                    if (!first && prefix !== "") {
                        if (text !== null && fallback < 0 && text.indexOf(prefix) === 0) fallback = i;
                    } else {
                        first = false;
                    }
                }
                i++;
                if (i >= count) i = 0;
                if (i === start) break;
            }
            if (match < 0 && fallback >= 0) match = fallback;
            if (match >= 0) {
                if (!search.active || match !== start) {
                    navigate(order[match], false);
                    search.matched = match;
                }
                if (used) {
                    search.prefix += ch;
                    search.chars.push(ch);
                }
                search.active = true;
            }
            if (search.active) searchTimeout();
            return match >= 0;
        }

        // The ListBox's keys (OnKeyDown, ListBox.cs 305). Up and Down go a
        // line, and past the first or the last item they go to the page.
        // Home, End, Page Up and Page Down go to the first or the last, as
        // the list has no scroll view of its own. Space picks the item with
        // the focus, or with Control lets a picked one go, unless a search
        // has typed something. With Control the keys move the focus alone.
        list.addEventListener("keydown", function (e) {
            var row = rowOf(e.target);
            if (!row || e.altKey || e.metaKey) return;
            var i = order.indexOf(row), next = -1;
            switch (e.key) {
                case "ArrowUp":
                    if (i <= 0) return;
                    next = i - 1;
                    break;
                case "ArrowDown":
                    if (i >= order.length - 1) return;
                    next = i + 1;
                    break;
                case "Home": case "PageUp": next = 0; break;
                case "End": case "PageDown": next = order.length - 1; break;
                case "Backspace":
                    if (search.active && search.chars.length) {
                        var last = search.chars.pop();
                        search.prefix = search.prefix.slice(0, search.prefix.length - last.length);
                        searchTimeout();
                    }
                    e.preventDefault();
                    return;
                case " ":
                    e.preventDefault();
                    if (search.prefix) {
                        if (!e.ctrlKey) doSearch(" ");
                    } else if (e.ctrlKey && same(row.item, pad[o.listed])) {
                        unpick(row);
                    } else {
                        pick(row);
                    }
                    return;
                default:
                    if (e.key.length === 1 && !e.ctrlKey) {
                        doSearch(e.key);
                        e.preventDefault();
                    }
                    return;
            }
            e.preventDefault();
            if (next >= 0) navigate(order[next], e.ctrlKey);
        });

        // A press of the left or right button (ListBoxItem.cs 241-274): the
        // item takes the focus and is picked, or with Control let go when
        // it was picked. Held, the left button picks each item it passes
        // over, as the ListBox holds the mouse (OnMouseMove, ListBox.cs 543).
        list.addEventListener("mousedown", function (e) {
            var row = rowOf(e.target);
            if (!row || (e.button !== 0 && e.button !== 2)) return;
            e.preventDefault();
            setStop(row);
            row.node.focus({ preventScroll: true });
            if (same(row.item, pad[o.listed])) {
                if (e.ctrlKey) unpick(row);
            } else {
                pick(row);
            }
            if (e.button === 0) pressing = true;
        });
        list.addEventListener("mouseover", function (e) {
            if (!pressing) return;
            var row = rowOf(e.target);
            if (!row || document.activeElement === row.node) return;
            setStop(row);
            row.node.focus({ preventScroll: true });
            pick(row);
        });
        src.listen(document, "mouseup", function (e) { if (e.button === 0) pressing = false; }, true);
        list.addEventListener("focusin", function (e) {
            var row = rowOf(e.target);
            if (row) setStop(row);
        });

        src.watch(pad, o.items, function () { src.frame(fill); });
        src.watch(pad, o.listed, highlight);
        fill();

        return {
            close: function () {
                rows.forEach(dropRow);
                rows.clear();
                order = [];
                searchReset();
            }
        };
    }

    // The editor's card

    // MacrosEditorColumn and MacrosEditorCard (13598-13613): a
    // ContentTabControl that shows the part MacrosPartIndex names and
    // loads only that one (13594-13597). The macros' part (13611-13613)
    // holds the empty state and the editor of SelectedMacro, the one shown
    // while HasSelectedMacro is true (13620-13621 and 13635-13638). The
    // menus' part holds the same for SelectedMenu and HasSelectedMenu
    // (16436-16458).
    function editorCard(src, pad, board) {
        var column = el("div", "macros-editor-column", null, board);
        keysHeldNote(src, pad, column);
        var card = el("div", "card-border macros-editor-card", null, column);
        var macros = editorPart(src, pad, card, {
            shown: macrosPart, hint: SW.Macro_EmptyHint,
            has: "HasSelectedMacro", selected: "SelectedMacro",
            // The editor (13635-16359): the head, When, the Do part and
            // More, one under the other. after holds what waits for the
            // shared controls to be built.
            build: function (es, macro, host) {
                var after = [];
                host.appendChild(editorHead(es, pad, macro));
                host.appendChild(whenBlock(es, pad, macro, after));
                // The Do part (14243-16203), mounted bare where PadForge
                // puts it.
                var doHost = el("div", "macros-do-host", null, host);
                host.appendChild(moreFold(es, pad, macro, after));
                if (UI && UI.upgrade) UI.upgrade(host);
                after.forEach(function (fn) { fn(); });
                var actions = global.BoxMacroActions ? global.BoxMacroActions.mount(doHost, macro, pad) : null;
                return actions ? function () { actions.unmount(); } : null;
            }
        });
        var menus = editorPart(src, pad, card, {
            shown: function (p) { return p.MacrosPartIndex === 1; }, hint: SW.Menu_EmptyHint,
            has: "HasSelectedMenu", selected: "SelectedMenu",
            // MenuEditorHost (16456-17373): the head, Opens, Cells and
            // More, one under the other.
            build: function (es, menu, host) {
                host.appendChild(menuHead(es, pad, menu));
                host.appendChild(menuOpens(es, pad, menu));
                if (UI && UI.upgrade) UI.upgrade(host);
                var cells = menuCells(es, menu, host);
                host.appendChild(menuMore(es, pad, menu));
                if (UI && UI.upgrade) UI.upgrade(host);
                return cells;
            }
        });
        var icons = iconPackagesBlock(src, pad, column);
        return {
            close: function () {
                macros.close();
                menus.close();
                icons.close();
            }
        };
    }

    // The box's own line over the editor: what keeps the keys, text and
    // mouse input of the slot's macros and menus from the computer, while
    // the box's USB port has no room for a keyboard and a mouse beside the
    // slot's controller (KeysHeldNote, model/shims/BoxInput.cs). PadForge
    // types on the PC it runs on and has no such line. The box sends the
    // words, and none while nothing is kept. It is the kit's InfoBar
    // (controls.js), with the warning's look and no dismiss button.
    function keysHeldNote(src, pad, column) {
        var bar = el("div", "ui-infobar warning macros-keys-held", null, column);
        bar.setAttribute("data-ui", "InfoBar");
        bar.setAttribute("role", "status");
        var words = el("div", "ui-infobar-text", null, bar);
        function sync() {
            words.textContent = textOf(pad.KeysHeldNote);
            K.show(bar, !!pad.KeysHeldNote);
        }
        src.watch(pad, "KeysHeldNote", sync);
        sync();
    }

    // The Icon Packages block (17379-17433), 16 under the editor's card,
    // while the menus' part shows a cell menu (MacrosPartIndex 1 and
    // SelectedMenu.IsCellMenu). It is a plain fold list by name
    // (CardFoldList, ControllerIcons.xaml 829-833) with one line, which
    // the page's own implicit style makes a feature line (PadPage.xaml
    // 419-420): EB9F at 18, for which Image24 stands in at 21.00 (EB9F
    // inks 0.875 by 0.875 of its em, Image24 0.750 by 0.750 of its box).
    // Its body is the kit's (pad-kit.js, packageBody) over the root's
    // IconPackages: Add Package... takes PadForge's icon packages first
    // (FileDialog_IconPackageFilter_Format, Strings.resx 3638) and Create
    // Package... pictures (KeyboardScreen_PictureFilter, 6089), and a row's
    // glyph is EB9F at 13, Image24 at 15.16. The box keeps, lists and makes
    // the packages itself. The description's last sentence, which tells the
    // user to keep packages next to PadForge.exe to stay portable
    // (Strings.resx 4425), is left out, since the box keeps every package
    // beside its own program.
    function iconPackagesBlock(src, pad, column) {
        var block = el("div", "icon-packages-block", null, column);
        var foldList = el("div", "fold-list", null, block);
        var line = K.foldCard(src, {
            key: "Pad.Menus.IconPackages", header: SW.Pad_Menus_IconPackages_Header, hint: SW.Pad_IconPackages_FoldHint,
            description: BoxWords.withoutSentence(SW.Pad_Menus_IconPackages_Desc, "PadForge.exe"), symbol: "Image24", size: 21
        });
        foldList.appendChild(line);
        line.body.appendChild(K.packageBody(src, {
            member: "IconPackages", add: "IconPackageAdd_Click", create: "IconPackageCreate_Click",
            remove: "IconPackageRemove_Click", addAccept: ".pficons", createAccept: ".png,.jpg,.jpeg,.bmp,.gif",
            words: {
                add: SW.Pad_Menus_IconPackages_Add, addTip: SW.Pad_Menus_IconPackages_Add_Tooltip,
                create: SW.Pad_Menus_IconPackages_Create, createTip: SW.Pad_Menus_IconPackages_Create_Tooltip,
                remove: SW.Common_Remove, removeTip: SW.Pad_Menus_IconPackages_Remove_Tooltip,
                empty: SW.Pad_Menus_IconPackages_Empty
            },
            symbol: "Image24", size: 15.16
        }));
        var menuSrc = null;
        function sync() {
            var menu = pad.SelectedMenu && typeof pad.SelectedMenu === "object" ? pad.SelectedMenu : null;
            K.show(block, pad.MacrosPartIndex === 1 && !!menu && menu.IsCellMenu === true);
        }
        function follow() {
            if (menuSrc) menuSrc.close();
            menuSrc = new Source();
            var menu = pad.SelectedMenu && typeof pad.SelectedMenu === "object" ? pad.SelectedMenu : null;
            if (menu) menuSrc.watch(menu, "IsCellMenu", sync);
            sync();
        }
        follow();
        src.watch(pad, "MacrosPartIndex", sync);
        src.watch(pad, "SelectedMenu", follow);
        return { close: function () { if (menuSrc) menuSrc.close(); } };
    }

    // A part of the editor's card: the empty state, and the editor of the
    // pad's o.selected, built by o.build(src, item, host) while o.shown(pad)
    // holds and torn down when it no longer does or another item comes.
    // o.build may return a function that undoes what it mounted.
    function editorPart(src, pad, card, o) {
        var part = el("div", "macros-part", null, card);

        // The empty state (13614-13634, 16436-16455): the cold flame
        // (FlameOuterGeometry, 34, stroke 1.2 in the tertiary color) over
        // the hint.
        var empty = el("div", "macros-empty", null, part);
        var stack = el("div", "macros-empty-stack", null, empty);
        stack.appendChild(global.BoxIcons.flame(34, "cold", 1.2));
        el("div", "macros-empty-hint", o.hint, stack);

        // The host (13635-13638, 16456-16458), whose DataContext is the
        // pad's o.selected.
        var host = el("div", "macros-editor-host", null, part);
        var ed = { item: null, src: null, undo: null };

        function tear() {
            K.closeContextMenu();
            if (ed.undo) {
                ed.undo();
                ed.undo = null;
            }
            if (ed.src) {
                ed.src.close();
                ed.src = null;
            }
            closeLists(host);
            host.textContent = "";
            ed.item = null;
        }

        function build(item) {
            ed.src = new Source();
            ed.item = item;
            ed.undo = o.build(ed.src, item, host) || null;
        }

        // A control of the head that had the focus has it again in the
        // head drawn for the next item, as WPF keeps the same controls and
        // gives them the new DataContext.
        function sync() {
            var on = o.shown(pad);
            K.show(part, on);
            var shows = pad[o.has] === true;
            K.show(empty, !shows);
            K.show(host, shows);
            var item = on && pad[o.selected] && typeof pad[o.selected] === "object" ? pad[o.selected] : null;
            if (item === ed.item) return;
            var active = document.activeElement;
            var key = active && host.contains(active) ? active.getAttribute("data-focus-key") : null;
            tear();
            if (item) build(item);
            if (key) {
                var again = host.querySelector('[data-focus-key="' + key + '"]');
                if (again) again.focus({ preventScroll: true });
            }
        }

        src.watch(pad, ["MacrosPartIndex", o.has, o.selected], sync);
        sync();
        return { close: tear };
    }

    // The macro editor's head

    // MacroNameBox (13682-13684) and MenuNameBox (16495-16497):
    // HeadNameEdit, bound two ways with UpdateSourceTrigger=PropertyChanged,
    // so each change of the text writes Name, which MacroItem keeps as
    // written (MacroItem.cs 84-92) and MenuEditorItem keeps with null as
    // empty (MenuEditorItem.cs 249-258). The box answers each write with
    // Name. An answer to a write still waiting leaves the text alone, the
    // last one puts the caret where WPF puts it after reading Name back
    // (pad-kit.js, textSelection), and a Name nobody here wrote replaces
    // the text. label names it.
    function nameBox(es, macro, label) {
        var input = h("input", "macros-name");
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", label);
        input.setAttribute("data-focus-key", "name");
        var put = K.textSelection(es, input), waiting = [], typed = 0;
        function words(v) { return v == null ? "" : String(v); }
        put(words(macro.Name), false);
        input.addEventListener("input", function () {
            var t = input.value, round = ++typed;
            waiting.push(t);
            es.set(macro, "Name", t);
            es.settle(macro, "Name", function (now) {
                if (round !== typed) return;
                waiting = [];
                put(words(now), true);
            });
        });
        es.watch(macro, "Name", function (v) {
            var t = words(v), i = waiting.indexOf(t);
            if (i >= 0) {
                waiting.splice(0, i + 1);
                if (!waiting.length) put(t, true);
                return;
            }
            waiting = [];
            put(t, false);
        });
        return input;
    }

    // The name and its pencil (13681-13693, 16494-16506): a FlexLinePanel
    // with the name box and the pencil, a QuietResetButton named and tipped
    // Rename. RenameName_Click (PadPage.xaml.cs 2238-2243) focuses the
    // name and selects all of it. A focus the keyboard brought puts back
    // the selection the box had a moment later (pad-kit.js,
    // textSelection), so the whole name is selected once more after it.
    function nameLine(es, obj, label, head) {
        var line = el("div", "macros-name-line", null, head);
        var name = nameBox(es, obj, label);
        line.appendChild(name);
        var pencil = h("button", "ui-button quiet-reset macros-path-button macros-rename");
        pencil.type = "button";
        pencil.title = SW.Common_Rename;
        pencil.setAttribute("aria-label", SW.Common_Rename);
        pencil.setAttribute("data-focus-key", "rename");
        pencil.appendChild(strokeIcon(PENCIL, 1.3, true));
        pencil.addEventListener("click", function () {
            name.focus();
            name.select();
            es.later(0, function () { if (document.activeElement === name) name.select(); });
        });
        line.appendChild(pencil);
        return line;
    }

    // More in an editor's head (13645-13670, 16464-16484): CardIconButton,
    // named and tipped More, which opens its menu. MoreMenu_Click gives the
    // menu the page's DataContext, the pad (PadPage.xaml.cs 2226-2233), so
    // items(): the menu's items as the pad kit's ContextMenu takes them.
    function headMore(items) {
        var more = h("button", "ui-button quiet-reset macros-path-button macros-head-more");
        more.type = "button";
        more.title = SW.Common_More;
        more.setAttribute("aria-label", SW.Common_More);
        more.setAttribute("aria-haspopup", "menu");
        more.setAttribute("aria-expanded", "false");
        more.setAttribute("data-focus-key", "more");
        more.appendChild(dotsIcon());
        more.addEventListener("click", function () { contextMenu(more, items()); });
        return more;
    }

    // The menu editor's head (16463-16507), in the macro head's order: the
    // name and its pencil, then Enabled, its switch, the switch's reset and
    // More. Tab goes name, pencil, switch, reset, More (TabNavigation
    // Local, TabIndex 0 to 3).
    function menuHead(es, pad, menu) {
        var head = h("div", "macros-head");
        nameLine(es, menu, SW.Menu_Name, head);

        // Enabled (16490-16491), the switch (16487-16489) and its reset
        // (16486), ResetSettingCommand with Enabled.
        el("span", "macros-head-enabled", SW.Menu_Enabled, head);
        var sw = K.switchCheck(es, menu, "Enabled", SW.Menu_Enabled);
        sw.querySelector("input").setAttribute("data-focus-key", "enabled");
        head.appendChild(sw);
        var reset = K.settingReset(es, menu, "ResetSettingCommand", SW.Menu_Enabled, "Enabled");
        reset.classList.add("macros-head-reset");
        reset.setAttribute("data-focus-key", "reset");
        head.appendChild(reset);

        // Duplicate and Remove run on the pad. Remove Last Cell runs on its
        // SelectedMenu, this menu, and shows while the menu is a cell menu,
        // IsCellMenu (16475-16477). Remove is in the danger ink (16479-16481).
        head.appendChild(headMore(function () {
            return [
                {
                    words: SW.Common_Duplicate,
                    enabled: es.has(pad, "DuplicateMenuCommand"),
                    run: function () { es.invoke(pad, "DuplicateMenuCommand"); }
                },
                {
                    words: SW.Menu_RemoveLastCell,
                    hidden: menu.IsCellMenu !== true,
                    enabled: es.has(menu, "RemoveLastCellCommand"),
                    run: function () { es.invoke(menu, "RemoveLastCellCommand"); }
                },
                SEPARATOR,
                {
                    words: SW.Common_Remove,
                    danger: true,
                    enabled: es.has(pad, "RemoveMenuCommand"),
                    run: function () { es.invoke(pad, "RemoveMenuCommand"); }
                }
            ];
        }));
        return head;
    }

    // The head (13639-13694): the name and its pencil, then Enabled, its
    // switch, the switch's reset and More. Tab goes name, pencil, switch,
    // reset, More (TabNavigation Local, TabIndex 0 to 3).
    function editorHead(es, pad, macro) {
        var head = h("div", "macros-head");

        nameLine(es, macro, SW.Macro_Name, head);

        // Enabled (13677-13678), the switch (13674-13676) and its reset
        // (13673), ResetSettingCommand with IsEnabled.
        el("span", "macros-head-enabled", SW.Common_Enabled, head);
        var sw = K.switchCheck(es, macro, "IsEnabled", SW.Common_Enabled);
        sw.querySelector("input").setAttribute("data-focus-key", "enabled");
        head.appendChild(sw);
        var reset = K.settingReset(es, macro, "ResetSettingCommand", SW.Common_Enabled, "IsEnabled");
        reset.classList.add("macros-head-reset");
        reset.setAttribute("data-focus-key", "reset");
        head.appendChild(reset);

        // More (13645-13670). Each item runs its command while the box
        // offers it. Clear Trigger shows for a macro fired by a recorded
        // trigger (13657-13663). Remove is in the danger ink (13666).
        head.appendChild(headMore(function () {
            return [
                {
                    words: SW.Common_Duplicate,
                    enabled: es.has(pad, "DuplicateMacroCommand"),
                    run: function () { es.invoke(pad, "DuplicateMacroCommand"); }
                },
                {
                    words: SW.Common_Copy,
                    enabled: es.has(pad, "CopyMacroCommand"),
                    run: function () { es.invoke(pad, "CopyMacroCommand"); }
                },
                {
                    words: SW.Macro_ClearTrigger,
                    hidden: macro.ShowsTriggerComboEditor !== true,
                    enabled: es.has(macro, "ClearTriggerCommand"),
                    run: function () { es.invoke(macro, "ClearTriggerCommand"); }
                },
                SEPARATOR,
                {
                    words: SW.Common_Remove,
                    danger: true,
                    enabled: es.has(pad, "RemoveMacroCommand"),
                    run: function () { es.invoke(pad, "RemoveMacroCommand"); }
                }
            ];
        }));
        return head;
    }

    // Rows of the editor's blocks

    // A row: a FlexLinePanel with RowOptionLine (13463-13468), its label
    // RowOptionLabel (657-663, 13469-13475) and its reset at the line's
    // end, 10 after the control (RowOptionResetMargin, 13476).
    function rowLine(parent) { return el("div", "row-option-line", null, parent); }

    function rowLabel(words, tip) {
        var t = h("span", "row-option-label", words);
        if (tip) t.title = tip;
        return t;
    }

    function rowReset(button) {
        var part = h("span", "row-option-end row-option-reset");
        part.appendChild(button);
        return part;
    }

    // SettingResetButton (SettingResetButton.cs 38-45): ResetSettingCommand
    // with the member's name, its tooltip Reset and the row's label.
    function settingResetPart(src, obj, member, words) {
        return rowReset(K.settingReset(src, obj, "ResetSettingCommand", words, member));
    }

    // ResetButton (PadPage.xaml 277-290) running a command of its own.
    function commandResetPart(src, obj, command, tip) {
        return rowReset(K.resetButton(src, obj, command, tip));
    }

    // BoolToVisibilityConverter: shown while the member is true, or with
    // invert while it is false. A member the box did not send shows
    // neither way.
    function showWhile(src, obj, member, node, invert) {
        function sync() { K.show(node, invert ? obj[member] === false : obj[member] === true); }
        sync();
        src.watch(obj, member, sync);
    }

    // A tooltip bound to a member of the box's (HoldTimeToolTip and the
    // others), which follows it.
    function tipFrom(src, obj, member, nodes) {
        function sync() {
            var t = obj[member];
            nodes.forEach(function (n) {
                if (typeof t === "string" && t) n.title = t;
                else n.removeAttribute("title");
            });
        }
        sync();
        src.watch(obj, member, sync);
    }

    // A ComboBox whose ComboBoxItems the markup lists, in its order and
    // words, each with its Tag as the value SelectedValue writes, or by
    // position where SelectedIndex is bound (byIndex). tip goes on the
    // option, and the shared ComboBox gives it to the item in the open
    // list.
    function itemsCombo(src, obj, prop, items, o) {
        var select = K.comboBox(src, obj, prop, items, o);
        items.forEach(function (it, i) { if (it.tip) select.options[i].title = it.tip; });
        if (o.cls) select.className = o.cls;
        return select;
    }

    // A ComboBox over a list the box sends: display and value are its
    // DisplayMemberPath and SelectedValuePath, and the pick writes the
    // picked item's value, as SelectedValue binds it two ways. The items
    // come from owner[list], and a new list fills it again.
    function listCombo(src, obj, prop, owner, list, display, value, o) {
        var select = h("select", o.cls || null);
        select.setAttribute("data-ui", "ComboBox");
        if (o.minWidth) select.style.minWidth = o.minWidth + "px";
        if (o.label) select.setAttribute("aria-label", o.label);
        var values = [];
        function pick() {
            var at = -1;
            for (var i = 0; i < values.length; i++) if (same(values[i], obj[prop])) { at = i; break; }
            select.selectedIndex = at;
            if (select.boxCombo && UI && UI.refresh) UI.refresh(select);
        }
        function fill() {
            select.textContent = "";
            values = [];
            K.list(owner[list]).forEach(function (it) {
                if (!it || typeof it !== "object") return;
                el("option", null, it[display] == null ? "" : String(it[display]), select).value = String(values.length);
                values.push(it[value]);
            });
            pick();
        }
        select.addEventListener("change", function () {
            var i = select.selectedIndex;
            if (i < 0) return;
            src.set(obj, prop, values[i]);
            src.settle(obj, prop, pick);
        });
        fill();
        if (owner !== obj || list !== prop) src.watch(owner, list, function () { src.frame(fill); });
        src.watch(obj, prop, pick);
        return select;
    }

    // A dead zone's row (13799-13808, 13813-13822): its label, the
    // RowOptionDeadzoneSlider (665-667 on DzSlider 51-58: 180 wide, 1 to
    // 100 in whole steps), its DzValueEdit and "%" (DzPercent, App.xaml
    // 1438-1442), and its reset, a command of the entry's.
    function deadZoneRow(src, entry, member, command, parent) {
        var line = rowLine(parent);
        line.appendChild(rowLabel(SW.Pad_Sticks_Section_DeadZone));
        line.appendChild(K.uiSlider(src, entry, member, {
            min: 1, max: 100, tick: 1, snap: true, int: true, cls: "dz-slider macros-dz-slider", label: SW.Pad_Sticks_Section_DeadZone
        }));
        line.appendChild(K.valueEdit(src, entry, member, { int: true, box: "dz-value-edit", label: SW.Pad_Sticks_Section_DeadZone }));
        var pct = K.unit("%");
        pct.classList.add("macros-dzpercent");
        line.appendChild(pct);
        line.appendChild(commandResetPart(src, entry, command, SW.Common_Reset_DeadZone));
    }

    // A switch's row: its label, SwitchCheckBox and its reset.
    function switchRow(src, obj, member, words, tip, parent) {
        var line = rowLine(parent);
        line.appendChild(rowLabel(words, tip));
        var sw = K.switchCheck(src, obj, member, words, tip);
        line.appendChild(sw);
        line.appendChild(settingResetPart(src, obj, member, words));
        return sw;
    }

    // The menu editor's Opens block

    function textOf(v) { return v == null ? "" : String(v); }

    // A ToolTip that stacks TextBlocks (16523-16529, 16654-16661,
    // 16737-16743): its parts that hold words, a blank line between two.
    function paragraphs(parts) {
        return parts.filter(function (p) { return p; }).join("\n\n");
    }

    // A ComboBox's own ToolTip bound to a member of the box's, which the
    // closed box shows (controls.js, data-tip).
    function boxTipFrom(src, obj, member, select) {
        function sync() {
            var t = textOf(obj[member]);
            if (t) select.setAttribute("data-tip", t);
            else select.removeAttribute("data-tip");
            if (UI && UI.refresh) UI.refresh(select);
        }
        sync();
        src.watch(obj, member, sync);
    }

    // A ComboBox that sets a menu's setting (16532-16537, 16612-16623,
    // 16664-16669, 16878-16883): 260 wide at the least and sized to its
    // widest item, in the width group MenuSettingCombos
    // (ComboBoxWidthBehavior.SizeToItems and WidthGroup), each item
    // showing its Label and the pick writing its Value. o adds to or
    // overrides those (pad-macro-actions.js, picker).
    function settingPicker(src, menu, prop, list, o) {
        var p = {
            items: function () { return menu[list]; }, display: "Label", value: "Value",
            minWidth: 260, sizeToItems: true, watch: [menu, list]
        };
        Object.keys(o).forEach(function (k) { p[k] = o[k]; });
        var select = global.BoxMacroActions.picker(src, menu, prop, p);
        select.setAttribute("data-width-group", "MenuSettingCombos");
        return select;
    }

    // An input's ComboBox (16575-16583 and those like it): 36 tall and
    // 260 wide at the least, its items grouped by DeviceLabel under
    // InputGroupHead (812-818), each showing its DisplayName, the pick
    // writing value of it. The box sends the view as a list of items in
    // its order, with no ids. The picker does not offer the inputs the page
    // leaves out (padforge.pad.leftOutInput in pages/pad.js).
    function inputPicker(src, obj, list, prop, value, o) {
        var p = {
            items: function () { return obj[list]; }, display: "DisplayName", value: value, group: "DeviceLabel",
            minWidth: 260, minHeight: 36, watch: [obj, list],
            leftOut: global.padforge && global.padforge.pad && global.padforge.pad.leftOutInput
        };
        Object.keys(o).forEach(function (k) { p[k] = o[k]; });
        return global.BoxMacroActions.picker(src, obj, prop, p);
    }

    // An input's row (16569-16604 and those like it): a FlexLinePanel 4
    // over and under, its label at the top with 8 over it, a vertical
    // StackPanel of the picker's line and what stands under it, and the
    // reset at the top with 2 over it.
    function inputRow(parent, label, parts, reset) {
        var line = rowLine(parent);
        line.classList.add("menus-input-line");
        label.classList.add("menus-label-top");
        line.appendChild(label);
        var stack = el("div", "menus-input-stack", null, line);
        parts.forEach(function (p) { stack.appendChild(p); });
        reset.classList.add("menus-reset-top");
        line.appendChild(reset);
        return line;
    }

    // The picker's line (16573-16585): a horizontal StackPanel of the
    // picker and its Record.
    function pickLine(select, record) {
        var line = h("div", "menus-input-pick");
        line.appendChild(select);
        line.appendChild(record);
        return line;
    }

    // RecordButton (App.xaml 1083-1110) beside an input's picker (16584,
    // 16670, 16691, 16716, 16757, 16793, 16819 and 16845): the ember dot,
    // 7 across, and the word Record, the dot a square and the word Stop
    // while its content, obj[icon], is the stop glyph, E71A
    // (MenuEditorItem.cs 1227). obj[text] names it. It runs the pad's
    // command, the TabItem's DataContext, with arg. A press starts the
    // recording and the next one stops it. The recorder hears only the
    // slot's own devices that are online (RecorderService.cs 301-340).
    var GLYPH_STOP = String.fromCharCode(0xE71A);
    function recordButton(src, pad, obj, icon, text, command, arg) {
        var b = h("button", "ui-button macro-actions-record");
        b.type = "button";
        el("span", "macro-actions-record-mark", null, b);
        var word = el("span", null, SW.Common_Record, b);
        function draw() {
            var stopping = obj[icon] === GLYPH_STOP;
            b.classList.toggle("stop", stopping);
            word.textContent = stopping ? SW.Common_Stop : SW.Common_Record;
            var name = textOf(obj[text]);
            if (name) b.setAttribute("aria-label", name);
            else b.removeAttribute("aria-label");
        }
        draw();
        src.watch(obj, [icon, text], draw);
        return K.commandButton(src, b, pad, command, arg);
    }

    // The line under a picker (16586-16598, 16694-16698): 12, 1 under it
    // and 4 in, cut short with an ellipsis, in the secondary text, and in
    // EmberTextBrush while the opener's row records (recorder).
    function underLine(src, obj, member, recorder) {
        var line = h("div", "menus-input-under");
        function words() { line.textContent = textOf(obj[member]); }
        words();
        src.watch(obj, member, words);
        if (recorder) {
            var ink = function () { line.classList.toggle("recording", recorder.IsRecording === true); };
            ink();
            src.watch(recorder, "IsRecording", ink);
        }
        return line;
    }

    // KeyboardThresholdTemplate (16369-16387): where an analog input
    // presses, shown while ShowsThreshold holds, 4 in and 4 under what is
    // over it. Axis-to-Button Deadzone in the secondary text at 12, 8
    // before the DzSlider (51-58), 120 wide from 1 to 99 in whole steps,
    // its DzValueEdit (App.xaml 1393) and "%" (DzPercent, 1438-1442), and
    // its reset. ThresholdName names the slider and the box for a screen
    // reader.
    function threshold(src, row) {
        var part = h("div", "menus-threshold");
        showWhile(src, row, "ShowsThreshold", part);
        el("span", "menus-threshold-label", SW.Pad_HeaderDeadZone, part);
        var slider = part.appendChild(K.uiSlider(src, row, "ThresholdPercent", {
            min: 1, max: 99, tick: 1, snap: true, int: true, cls: "dz-slider menus-threshold-slider"
        }));
        var edit = part.appendChild(K.valueEdit(src, row, "ThresholdPercent", { int: true, box: "dz-value-edit" }));
        var pct = K.unit("%");
        pct.classList.add("macros-dzpercent");
        part.appendChild(pct);
        part.appendChild(K.resetButton(src, row, "ResetThresholdCommand", SW.Pad_Reset_AxisToButtonDeadZone));
        function name() {
            var n = textOf(row.ThresholdName);
            [slider, edit].forEach(function (x) {
                if (n) x.setAttribute("aria-label", n);
                else x.removeAttribute("aria-label");
            });
        }
        name();
        src.watch(row, "ThresholdName", name);
        return part;
    }

    // What binds OpenRow, the menu's opener (16569 and 16747): built on
    // the row the box sends, and again if another comes. MenuEditorItem
    // keeps one row for the menu (MenuEditorItem.Keyboard.cs 443).
    function openRowPart(es, menu, host, build) {
        var rs = null, drawn;
        function draw() {
            var row = menu.OpenRow && typeof menu.OpenRow === "object" ? menu.OpenRow : null;
            if (rs && same(row, drawn)) return;
            closeLists(host);
            if (rs) rs.close();
            rs = new Source();
            drawn = row;
            host.textContent = "";
            if (row) build(rs, row);
            if (host.isConnected && UI && UI.upgrade) UI.upgrade(host);
        }
        draw();
        es.watch(menu, "OpenRow", function () { es.frame(draw); });
        es.offs.push(function () { if (rs) rs.close(); });
    }

    // A row of an input the menu records by its descriptor (16677-16726
    // and 16778-16855), shown while shownBy holds: its label and picker
    // tipped tip, the picker over key + ChoicesView writing key +
    // Selected by Descriptor, its Record, which runs
    // MenuRecordTargetCommand with key and shows key + RecordIcon and
    // key + RecordText, key + Subtitle under them, and its reset,
    // "Reset" + key + "Command".
    function targetRow(es, pad, menu, parent, shownBy, key, words, tip, resetTip) {
        var select = inputPicker(es, menu, key + "ChoicesView", key + "Selected", "Descriptor", { boxTip: tip, label: words });
        var record = recordButton(es, pad, menu, key + "RecordIcon", key + "RecordText", "MenuRecordTargetCommand", key);
        var line = inputRow(parent, rowLabel(words, tip), [pickLine(select, record), underLine(es, menu, key + "Subtitle")],
            commandResetPart(es, menu, "Reset" + key + "Command", resetTip));
        showWhile(es, menu, shownBy, line);
    }

    // MenuOpensBlock (16511-16887): an EditorBlock headed Opens, its rows
    // in the markup's order. Left out, since the on-screen keyboard is a
    // window on the PC's screen: the Keyboard style, and the rows only it
    // shows, Keyboard Layout with its reset and its description
    // (16540-16559) and Open for Text Boxes with its reset (16636-16642).
    function menuOpens(es, pad, menu) {
        var block = h("div", "macros-block menus-opens");
        el("div", "macros-block-head", SW.Menu_Opens_Header, block);

        // Style (16521-16539): its label tipped Menu_Style_Tip over
        // Menu_Style_Caption, less the caption's sentence on the Keyboard
        // style (pad-macro-actions.js, RULED_OUT), and its picker over
        // KindOptions writing KindIndex, less the Keyboard style, Value 2
        // (MenuKind.Keyboard, MenuDefinitionEntry.cs 11-16).
        var style = rowLine(block);
        style.appendChild(rowLabel(SW.Menu_Style,
            paragraphs([SW.Menu_Style_Tip, global.BoxMacroActions.lessRuled(SW.Menu_Style_Caption)])));
        style.appendChild(settingPicker(es, menu, "KindIndex", "KindOptions", {
            boxTip: SW.Menu_Style_Tip, label: SW.Menu_Style,
            leftOut: function (it) { return it.Value === 2; }
        }));
        style.appendChild(commandResetPart(es, menu, "ResetStyleCommand", SW.Menu_Reset_Style));

        // Opens With (16568-16604), shown while ShowsOpensWithRow holds:
        // the opener's row, its label and picker tipped OpenerTip, the
        // picker over ChoicesView writing SelectedKey by Key, its Record,
        // which runs MenuKeyboardRecordCommand with the row and shows the
        // row's RecordIcon and RecordText, the row's Subtitle under them
        // and its press point, and its reset, ResetInputCommand.
        var opensWith = el("div", null, null, block);
        showWhile(es, menu, "ShowsOpensWithRow", opensWith);
        openRowPart(es, menu, opensWith, function (rs, row) {
            var label = rowLabel(SW.Menu_Keyboard_OpensWith);
            tipFrom(rs, row, "OpenerTip", [label]);
            var select = inputPicker(rs, row, "ChoicesView", "SelectedKey", "Key", { label: SW.Menu_Keyboard_OpensWith });
            boxTipFrom(rs, row, "OpenerTip", select);
            var record = recordButton(rs, pad, row, "RecordIcon", "RecordText", "MenuKeyboardRecordCommand", row);
            inputRow(opensWith, label, [pickLine(select, record), underLine(rs, row, "Subtitle", row), threshold(rs, row)],
                commandResetPart(rs, row, "ResetInputCommand", SW.Menu_Reset_OpensWith));
        });

        // Opens On (16610-16635), shown while ShowsOpensOnRow holds: its
        // label and picker tipped OpenPressTip, the picker over
        // OpenPressOptions writing OpenPressIndex, each item tipped by its
        // Description (16617-16621). 12 after it, while ShowsOpenPressMs
        // holds, OpenPressMsLabel in the secondary text 8 before a
        // CardNumberBox (240-249) of OpenPressMs, tipped OpenPressTip and
        // written when it loses the focus, and ms (DzPercent, 6 after
        // it). Its reset, ResetOpenPressCommand.
        var opensOn = rowLine(block);
        showWhile(es, menu, "ShowsOpensOnRow", opensOn);
        var onLabel = opensOn.appendChild(rowLabel(SW.Menu_Keyboard_OpenPress));
        var onPick = opensOn.appendChild(settingPicker(es, menu, "OpenPressIndex", "OpenPressOptions", {
            tip: "Description", label: SW.Menu_Keyboard_OpenPress
        }));
        var ms = el("span", "menus-ms", null, opensOn);
        showWhile(es, menu, "ShowsOpenPressMs", ms);
        var msLabel = el("span", "menus-ms-label", null, ms);
        var msEdit = ms.appendChild(K.valueEdit(es, menu, "OpenPressMs", { int: true, box: "text-box", cls: "menus-number" }));
        ms.appendChild(K.unit(SW.Common_Ms));
        opensOn.appendChild(commandResetPart(es, menu, "ResetOpenPressCommand", SW.Menu_Reset_OpenPress));
        tipFrom(es, menu, "OpenPressTip", [onLabel, msEdit]);
        boxTipFrom(es, menu, "OpenPressTip", onPick);
        function msWords() {
            var t = textOf(menu.OpenPressMsLabel);
            msLabel.textContent = t;
            if (t) msEdit.setAttribute("aria-label", t);
            else msEdit.removeAttribute("aria-label");
        }
        msWords();
        es.watch(menu, "OpenPressMsLabel", msWords);

        // Steer With (16650-16673), shown while IsCellMenu holds: its
        // label HostInputLabel, tipped HostInputTip over HostInputCaption,
        // and the picker over HostOptions, 36 tall at the least and tipped
        // HostInputTip, whose SelectedItem is SelectedHost. HostOptions
        // are made anew on each read (MenuEditorItem.cs 643), so the item
        // shown is the one equal to SelectedHost as MenuHostOption.Equals
        // has it, by Descriptor and Label (18-28), and the one picked goes
        // whole to the box (data/model.js, mention). Its Record runs
        // MenuHostRecordCommand and shows HostRecordIcon and
        // HostRecordText. Its reset, ResetHostCommand, tipped HostResetTip.
        var steer = rowLine(block);
        showWhile(es, menu, "IsCellMenu", steer);
        var steerLabel = steer.appendChild(rowLabel(""));
        var steerPick = steer.appendChild(settingPicker(es, menu, "SelectedHost", "HostOptions", {
            item: true, minHeight: 36,
            equals: function (a, b) { return a.Descriptor === b.Descriptor && a.Label === b.Label; }
        }));
        steer.appendChild(recordButton(es, pad, menu, "HostRecordIcon", "HostRecordText", "MenuHostRecordCommand"));
        var steerReset = K.resetButton(es, menu, "ResetHostCommand", null);
        steer.appendChild(rowReset(steerReset));
        boxTipFrom(es, menu, "HostInputTip", steerPick);
        function steerWords() {
            var t = textOf(menu.HostInputLabel);
            steerLabel.textContent = t;
            if (t) steerPick.setAttribute("aria-label", t);
            else steerPick.removeAttribute("aria-label");
            var tip = paragraphs([textOf(menu.HostInputTip), textOf(menu.HostInputCaption)]);
            if (tip) steerLabel.title = tip;
            else steerLabel.removeAttribute("title");
            var reset = textOf(menu.HostResetTip);
            if (reset) steerReset.title = reset;
            else steerReset.removeAttribute("title");
            if (UI && UI.refresh) UI.refresh(steerReset);
        }
        steerWords();
        es.watch(menu, ["HostInputLabel", "HostInputTip", "HostInputCaption", "HostResetTip"], steerWords);

        // Steer X and Steer Y (16677-16726), shown while ShowsCustomAxesRows
        // holds.
        targetRow(es, pad, menu, block, "ShowsCustomAxesRows", "CustomX", SW.Menu_CustomX, SW.Menu_CustomAxis_Tip, SW.Menu_Reset_CustomX);
        targetRow(es, pad, menu, block, "ShowsCustomAxesRows", "CustomY", SW.Menu_CustomY, SW.Menu_CustomAxis_Tip, SW.Menu_Reset_CustomY);

        // The Hotbar's Show or Hide (16733-16777), shown while IsHotbar
        // holds: its label tipped Menu_Hotbar_Show_Tip over
        // Menu_Hotbar_Caption, then the opener's row as in Opens With, its
        // picker tipped Menu_Hotbar_Show_Tip and its Record the row's, and
        // its reset the row's ResetInputCommand, tipped Reset Control.
        var show = el("div", null, null, block);
        showWhile(es, menu, "IsHotbar", show);
        openRowPart(es, menu, show, function (rs, row) {
            var label = rowLabel(SW.Menu_Hotbar_Show, paragraphs([SW.Menu_Hotbar_Show_Tip, SW.Menu_Hotbar_Caption]));
            var select = inputPicker(rs, row, "ChoicesView", "SelectedKey", "Key", {
                boxTip: SW.Menu_Hotbar_Show_Tip, label: SW.Menu_Hotbar_Show
            });
            var record = recordButton(rs, pad, row, "RecordIcon", "RecordText", "MenuKeyboardRecordCommand", row);
            inputRow(show, label, [pickLine(select, record), underLine(rs, row, "Subtitle", row), threshold(rs, row)],
                commandResetPart(rs, row, "ResetInputCommand", SW.Menu_Reset_HotbarControl));
        });

        // Previous, Next and Fire (16778-16855), shown while IsHotbar
        // holds.
        targetRow(es, pad, menu, block, "IsHotbar", "HotbarPrevious", SW.Menu_Hotbar_Previous, SW.Menu_Hotbar_Previous_Tip, SW.Menu_Reset_HotbarControl);
        targetRow(es, pad, menu, block, "IsHotbar", "HotbarNext", SW.Menu_Hotbar_Next, SW.Menu_Hotbar_Next_Tip, SW.Menu_Reset_HotbarControl);
        targetRow(es, pad, menu, block, "IsHotbar", "HotbarFire", SW.Menu_Hotbar_Fire, SW.Menu_Hotbar_Fire_Tip, SW.Menu_Reset_HotbarControl);

        // Wrap Around, Hide After Firing and Re-Center Each Time
        // (16856-16873), shown while IsHotbar holds.
        [
            ["HotbarWrap", SW.Menu_Hotbar_Wrap, SW.Menu_Hotbar_Wrap_Tip],
            ["HotbarDismissOnFire", SW.Menu_Hotbar_DismissOnFire, SW.Menu_Hotbar_DismissOnFire_Tip],
            ["HotbarRecenter", SW.Menu_Hotbar_Recenter, SW.Menu_Hotbar_Recenter_Tip]
        ].forEach(function (s) {
            showWhile(es, menu, "IsHotbar", switchRow(es, menu, s[0], s[1], s[2], block).parentNode);
        });

        // Pad Half (16876-16885), shown while ShowsHostHalfRow holds: its
        // label and picker tipped Menu_HostHalf_Tip, the picker over
        // HostHalfOptions writing HostHalfIndex, and its reset,
        // ResetHostHalfCommand.
        var half = rowLine(block);
        showWhile(es, menu, "ShowsHostHalfRow", half);
        half.appendChild(rowLabel(SW.Menu_HostHalf, SW.Menu_HostHalf_Tip));
        half.appendChild(settingPicker(es, menu, "HostHalfIndex", "HostHalfOptions", {
            boxTip: SW.Menu_HostHalf_Tip, label: SW.Menu_HostHalf
        }));
        half.appendChild(commandResetPart(es, menu, "ResetHostHalfCommand", SW.Menu_Reset_HostHalf));
        return block;
    }

    // The menu editor's Cells block

    // MenuCellsBlock (16888-17087): an EditorBlock headed Cells, shown
    // while IsCellMenu holds, over the menu's cells, Add Cell and the
    // reset of how many cells the menu has. It is built into parent after
    // the editor's other controls, as the Do part is, since the list opens
    // the picked cell's fields as it is made (pad-macro-actions.js,
    // partList). Gives back what takes it down.
    function menuCells(es, menu, parent) {
        var A = global.BoxMacroActions;
        var block = el("div", "macros-block menus-cells", null, parent);
        showWhile(es, menu, "IsCellMenu", block);
        el("div", "macros-block-head", SW.Menu_Cells, block);

        // CellsList (16898-16901): a PartList of CellItems, the step's look
        // read by the cell's RowName (234-237), with the cell's fields and
        // head below. A ListBox with no name of its own reads as the label
        // before it, Cells (Common/AccessibleNames.cs 85, 360 and
        // 611-625). The list has no handlers of its own, so no drag and no
        // Alt+Up or Alt+Down: a cell's number is what a mapping or a macro
        // names it by (17059-17066).
        var cells = A.partList(es, block, {
            owner: menu, items: "Cells", selected: "SelectedCell", label: SW.Menu_Cells, name: "RowName",
            head: function (isrc, cell, head) { return cellHead(isrc, menu, cell, head); },
            fields: cellFields,
            move: null
        });

        // Add Cell and the count's reset (17067-17084): Add Cell a
        // QuietTextButton drawn out 14, so its plus stands at the cells'
        // edge, the plus 14 square with 8 after it, running AddCellCommand.
        // At the line's end, 2 down, the reset of CellCount, named by
        // Cells.
        var foot = el("div", "menus-cells-foot", null, block);
        var add = h("button", "ui-button quiet macro-actions-quiet-text macro-actions-add");
        add.type = "button";
        add.setAttribute("aria-label", SW.Menu_AddCell);
        var plus = A.pathIcon("M 7,3 L 7,11 M 3,7 L 11,7", 14, 1.3);
        plus.classList.add("macro-actions-add-plus");
        add.appendChild(plus);
        el("span", null, SW.Menu_AddCell, add);
        K.commandButton(es, add, menu, "AddCellCommand");
        foot.appendChild(add);
        var count = K.settingReset(es, menu, "ResetSettingCommand", SW.Menu_Cells, "CellCount");
        count.classList.add("menus-cells-count");
        foot.appendChild(count);
        if (UI && UI.upgrade) UI.upgrade(block);
        return function () {
            cells.close();
            closeLists(block);
            block.remove();
        };
    }

    // A cell's head, the list's ItemTemplate (17008-17055): the cell's
    // number, its Index, 18 wide with 10 after it, 13 in tabular figures
    // in the tertiary text (17018-17021); its name, RowName, cut short
    // with an ellipsis and in the tertiary text while IsPlaceName holds
    // (17023, 17045-17047); what it does, Summary, 13 in the tertiary
    // text, 10 after the name and 6 before the buttons, 320 wide at the
    // most and cut short (17025-17027); Reset Cell, a StepButton holding
    // E72C at 12, running the cell's ResetCellCommand (17028-17033); and
    // Edit Cell, a StepButton holding the pencil, 16 square in a line of
    // 1.3 round at its ends and joins, running the menu's EditCellCommand
    // with the cell (17034-17042), which opens the cell, or closes it when
    // it is the open one (MenuEditorItem.cs 1476-1477). The open cell
    // shows Reset Cell, and both buttons are Tab stops on it (17048-17053).
    function cellHead(isrc, menu, cell, head) {
        var A = global.BoxMacroActions;
        head.classList.add("menus-cell-head");
        var num = el("span", "macro-actions-step-number", null, head);
        var name = el("span", "menus-cell-name", null, head);
        var sum = el("span", "menus-cell-summary", null, head);
        var reset = A.stepButton(SW.Menu_Reset_Cell);
        reset.classList.add("menus-cell-reset");
        // ResetButton's look draws the reset glyph's stand-in at the size
        // of E72C at 12 (controls/controls.js).
        reset.setAttribute("data-ui", "ResetButton");
        reset.hidden = true;
        K.commandButton(isrc, reset, cell, "ResetCellCommand");
        head.appendChild(reset);
        var edit = A.stepButton(SW.Menu_EditCell);
        edit.classList.add("menus-cell-edit");
        edit.appendChild(strokeIcon(PENCIL, 1.3, true));
        K.commandButton(isrc, edit, menu, "EditCellCommand", cell);
        head.appendChild(edit);
        function draw() {
            num.textContent = textOf(cell.Index);
            name.textContent = textOf(cell.RowName);
            name.classList.toggle("place", cell.IsPlaceName === true);
            sum.textContent = textOf(cell.Summary);
        }
        draw();
        isrc.watch(cell, ["Index", "RowName", "IsPlaceName", "Summary"], draw);
        return { picked: [reset], tabs: [reset, edit] };
    }

    // A cell's ComboBox in its Action row (16920-16950): 140 wide at the
    // least, sized to its widest item, in its own width group, each item
    // showing its Label and the pick writing value of it. o adds to those
    // (pad-macro-actions.js, picker).
    function cellPicker(src, cell, prop, list, value, group, o) {
        var p = {
            items: function () { return cell[list]; }, display: "Label", value: value,
            minWidth: 140, sizeToItems: true, watch: [cell, list]
        };
        Object.keys(o).forEach(function (k) { p[k] = o[k]; });
        var select = global.BoxMacroActions.picker(src, cell, prop, p);
        select.setAttribute("data-width-group", group);
        return select;
    }

    // A cell's fields, the list's StepFields (16906-17005), which the open
    // cell shows under its head.
    function cellFields(cell) {
        var fsrc = new Source();
        var node = h("div", "macro-actions-fields stack-panel menus-cell-fields");

        // Name (16909-16914): its label and the TextBox, 260 wide, tipped
        // Menu_CellLabel_Tip, writing Label when it loses the focus, and
        // its reset. The box has no name of its own, so it reads as its
        // row's reset names the setting, Name (Common/AccessibleNames.cs
        // 30-33 and 611-625).
        var name = rowLine(node);
        name.appendChild(rowLabel(SW.Menu_Cell_Name, SW.Menu_CellLabel_Tip));
        name.appendChild(K.textEdit(fsrc, cell, "Label", { cls: "menus-cell-label", tip: SW.Menu_CellLabel_Tip, label: SW.Menu_Cell_Name }));
        name.appendChild(settingResetPart(fsrc, cell, "Label", SW.Menu_Cell_Name));

        // Action (16918-16952): its label tipped Menu_BindingKind_Tip, the
        // kind's picker over BindingKindOptions writing BindingKind, tipped
        // the same, then, 8 after it, the key's, the button's or the
        // macro's picker as ShowKeyPicker, ShowButtonPicker and
        // ShowMacroPicker show them, writing SelectedKeyVk by Vk,
        // SelectedButtonFlag by Value and SelectedMacroName by Descriptor,
        // and the reset of BindingKind. The kind's picker has no name of its
        // own and reads as the reset names the setting, Action. The other
        // three carry their names, and the macro's is tipped
        // Menu_MacroPicker_Tip.
        var act = rowLine(node);
        act.appendChild(rowLabel(SW.Menu_Cell_Action, SW.Menu_BindingKind_Tip));
        act.appendChild(cellPicker(fsrc, cell, "BindingKind", "BindingKindOptions", "Value", "MenuCellKindCombos", {
            boxTip: SW.Menu_BindingKind_Tip, label: SW.Menu_Cell_Action
        }));
        [
            ["ShowKeyPicker", "SelectedKeyVk", "KeyOptions", "Vk", "MenuCellKeyCombos", { label: SW.Menu_Binding_Key }],
            ["ShowButtonPicker", "SelectedButtonFlag", "ButtonOptions", "Value", "MenuCellButtonCombos", { label: SW.Menu_Binding_Button }],
            ["ShowMacroPicker", "SelectedMacroName", "MacroOptions", "Descriptor", "MenuCellMacroCombos", {
                label: SW.Menu_Binding_Macro, boxTip: SW.Menu_MacroPicker_Tip
            }]
        ].forEach(function (p) {
            var part = el("span", "menus-cell-pick", null, act);
            part.appendChild(cellPicker(fsrc, cell, p[1], p[2], p[3], p[4], p[5]));
            showWhile(fsrc, cell, p[0], part);
        });
        act.appendChild(settingResetPart(fsrc, cell, "BindingKind", SW.Menu_Cell_Action));

        // Icon (16957-16984): its label tipped Menu_ChooseIcon_Tip, then
        // what stands for the icon the cell carries, each 10 before what
        // follows: the picture it resolves to, 16 square, tipped IconName,
        // while there is one (16959-16963), whose address the box sends as
        // IconImage, or the emoji itself, 16 wide and centered, at 13 in the
        // emoji faces (Common/TextFaces.cs 28), while IsGlyphIcon holds
        // (16965-16969), or the picture's placeholder, E8B9 at 14 in the
        // secondary text, tipped IconName, while ShowIconGlyph holds
        // (16970-16975), or No Icon in the tertiary text while HasIcon is
        // false (16976-16978). Then Choose Icon (16979-16982), a button of
        // WPF-UI's showing EB9F at 14, named and tipped
        // Menu_ChooseIcon_Tip, whose Click opens the icon picker for the
        // cell under itself (MenuCellChooseIcon_Click, PadPage.xaml.cs
        // 3205-3216, and the icon picker below). It shows while the box
        // offers that call. Then the reset of IconName.
        var icon = rowLine(node);
        icon.appendChild(rowLabel(SW.Menu_Cell_Icon, SW.Menu_ChooseIcon_Tip));
        var picture = el("img", "menus-cell-picture", null, icon);
        picture.alt = "";
        picture.draggable = false;
        function iconPicture() { showPicture(picture, cell.IconImage); }
        iconPicture();
        fsrc.watch(cell, "IconImage", iconPicture);
        var emoji = el("span", "menus-cell-emoji", null, icon);
        var glyph = el("span", "menus-cell-glyph", null, icon);
        // Image24 stands in for E8B9 (controls/symbols.js). E8B9 inks 1.0
        // by 0.75 of its em and Image24 0.75 by 0.752 of its box, so at 14
        // the stand-in is 13.96, its ink fitting the glyph's by the lesser
        // ratio, as on the picture's 2D/3D button (pages/pad-mappings.js).
        glyph.appendChild(UI.symbol("Image24", 13.96));
        var none = el("span", "menus-cell-none", SW.Menu_Icon_None, icon);
        showWhile(fsrc, cell, "IsGlyphIcon", emoji);
        showWhile(fsrc, cell, "ShowIconGlyph", glyph);
        showWhile(fsrc, cell, "HasIcon", none, true);
        // Image24 at 13.96 stands in for EB9F as for E8B9 above: EB9F, a
        // picture too, inks 1.0 by 0.75 of its em in Segoe MDL2 Assets
        // (measured), as E8B9 does.
        var choose = el("button", "ui-button menus-cell-choose", null, icon);
        choose.type = "button";
        choose.title = SW.Menu_ChooseIcon_Tip;
        choose.setAttribute("aria-label", SW.Menu_ChooseIcon_Tip);
        choose.appendChild(UI.symbol("Image24", 13.96));
        K.show(choose, fsrc.has(cell, "MenuCellChooseIcon_Click"));
        choose.addEventListener("click", function () {
            openIconPicker(fsrc, cell, "MenuCellChooseIcon_Click", choose);
        });
        function iconName() {
            var t = textOf(cell.IconName);
            emoji.textContent = t;
            [picture, glyph].forEach(function (n) {
                if (t) n.title = t;
                else n.removeAttribute("title");
            });
        }
        iconName();
        fsrc.watch(cell, "IconName", iconName);
        icon.appendChild(settingResetPart(fsrc, cell, "IconName", SW.Menu_Cell_Icon));

        // Icon Size (16985-17003), which scales the cell's icon on the menu
        // overlay, shown while the cell has an icon, whether or not its
        // picture resolves: its label tipped Menu_IconScale_Tip, the
        // slider, 160 wide, from 25 to 200 with steps of 5 and 25 and no
        // snapping, tipped the same, the percent 42 wide at its end, and
        // its reset.
        var size = rowLine(node);
        showWhile(fsrc, cell, "HasIcon", size);
        size.appendChild(rowLabel(SW.Menu_IconScale, SW.Menu_IconScale_Tip));
        size.appendChild(K.uiSlider(fsrc, cell, "IconScalePercent", {
            min: 25, max: 200, small: 5, large: 25, int: true, cls: "menus-icon-scale",
            label: SW.Menu_IconScale, tip: SW.Menu_IconScale_Tip
        }));
        var percent = el("span", "menus-icon-percent", null, size);
        function scaled() { percent.textContent = typeof cell.IconScalePercent === "number" ? cell.IconScalePercent + "%" : ""; }
        scaled();
        fsrc.watch(cell, "IconScalePercent", scaled);
        size.appendChild(settingResetPart(fsrc, cell, "IconScalePercent", SW.Menu_IconScale));
        return { node: node, src: fsrc };
    }

    // A picture of the box's on an img, by the address the box sends for it
    // (model/PagePictures.cs), hidden while there is none
    // (NullToCollapsedConverter).
    function showPicture(img, address) {
        var u = typeof address === "string" ? address : "";
        if (!u) img.removeAttribute("src");
        else if (img.getAttribute("src") !== u) img.setAttribute("src", u);
        K.show(img, !!u);
    }

    // The icon picker

    // IconPicker (Views/IconPicker.xaml and IconPicker.xaml.cs), PadForge's
    // one picker for a menu cell's icon and a shift layer's icon, in the
    // popup IconPickerHost.Open opens under the button that asks for it
    // (IconPicker.xaml.cs 275-315). The box holds the open picker as the
    // pad's IconPicker and refuses every other call and set from the page
    // until it closes (model/IconPicker.cs, Popups), as WPF holds the mouse
    // for a popup that does not stay open (Popup.cs 1102-1132 and
    // 1134-1177). So the page draws the picker of any pad over everything,
    // whichever page shows, on a layer that keeps the pointer from all
    // under it, and a press outside the picker sends Dismiss, which closes
    // it (the kit's holdMouse). A pick, Clear or Escape closes it too, and
    // the pad's IconPicker goes back to null.
    //
    // BoxIconPicker.open(src, obj, call, anchor) opens it from a page: it
    // runs call on obj with no arg, and the picker the box then opens
    // stands under anchor. A cell's Choose Icon opens it so, and the Shift
    // Layer window's icon button opens it the same way with
    // IconPickerButton_Click (ShiftActivatorDialog.xaml.cs 1106-1115).
    var picker = { anchor: null, shown: null, last: null };

    function openIconPicker(src, obj, call, anchor) {
        picker.anchor = anchor || null;
        src.invoke(obj, call);
    }

    // The calls that close the picker through CloseToAnchor, which gives
    // the keyboard back to the button that opened it (IconPicker.xaml.cs
    // 289-303). A press outside leaves the focus where it was.
    var PICKER_TO_ANCHOR = ["Emoji_Click", "Image_Click", "Clear_Click", "Picker_PreviewKeyDown"];

    // Draws the picker pk that pad holds, its parts following the members
    // the box sends (model/IconPicker.cs, PageMembers).
    function drawIconPicker(pad, pk) {
        var ps = new Source();
        function send(call, arg) {
            picker.last = call;
            ps.invoke(pk, call, arg);
        }
        var layer = h("div", "icon-picker-layer");
        // The picker, 420 wide with corners of 12 on the card's fill inside
        // the pill line, its shadow 12 soft and 2 down at 0.30
        // (IconPicker.xaml 64-71).
        var box = el("div", "icon-picker", null, layer);
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        box.setAttribute("aria-label", SW.Menu_Icon_PickTitle);
        // The body, 22 in from the sides and 16 over and under (72).
        var body = el("div", "icon-picker-body", null, box);

        // The tab switch (74-82): Emoji and Images in a SegmentTrack, each a
        // SegmentRadio whose Checked runs SetTab (IconPicker.xaml.cs
        // 221-235). A press on the checked one raises no Checked
        // (ToggleButton.cs 153-167).
        var track = el("div", "segment-track icon-picker-tabs", null, body);
        track.setAttribute("role", "radiogroup");
        function tab(words, member, call) {
            var b = el("button", "segment", words, track);
            b.type = "button";
            b.setAttribute("role", "radio");
            b.addEventListener("click", function () {
                if (pk[member] !== true) send(call);
            });
            function sync() { b.setAttribute("aria-checked", pk[member] === true ? "true" : "false"); }
            sync();
            ps.watch(pk, member, sync);
            return b;
        }
        var emojiTab = tab(SW.IconPicker_Emoji, "EmojiTabButtonIsChecked", "EmojiTab_Checked");
        var imagesTab = tab(SW.IconPicker_Images, "ImagesTabButtonIsChecked", "ImagesTab_Checked");

        // Emoji (88-132): the categories' bar 12 under the switch and 8 over
        // the grid, each category a SegmentRadio 32 square, 4 before the
        // next, showing its own emoji at 16 in the emoji faces
        // (CategoryRadio, 53-61), tipped and named by its DisplayName and
        // checked while the grid shows it (ShownCategoryName). Its Checked
        // shows that category (IconPicker.xaml.cs 237-241), and a press on
        // the checked one
        // raises none. Then the grid, 180 tall, scrolling up and down with
        // its bar in the body's right inset (111-113): eight to a row
        // (TileGridPanel MinItemWidth 40, Gap 6, MaxColumns 8), each emoji
        // a tile at 18 in the emoji faces whose Click picks it
        // (IconPicker.xaml.cs 243-247).
        var emojiPanel = el("div", "icon-picker-emoji", null, body);
        var bar = el("div", "icon-picker-categories", null, emojiPanel);
        var emojiScroll = el("div", "icon-picker-scroll", null, emojiPanel);
        emojiScroll.setAttribute("data-ui", "ScrollViewer");
        var grid = el("div", "icon-picker-grid", null, emojiScroll);
        function categories() {
            bar.textContent = "";
            K.list(pk.EmojiCategoryBarItems).forEach(function (choice, i) {
                var c = choice && typeof choice === "object" ? choice.Category : null;
                if (!c || typeof c !== "object") return;
                var b = el("button", "segment icon-picker-category", textOf(c.Glyph), bar);
                b.type = "button";
                b.setAttribute("role", "radio");
                b.title = textOf(c.DisplayName);
                b.setAttribute("aria-label", textOf(c.DisplayName));
                b.categoryName = c.Name;
                b.addEventListener("click", function () {
                    if (pk.ShownCategoryName !== c.Name) send("EmojiCategory_Checked", { index: i });
                });
            });
            shownCategory();
        }
        function shownCategory() {
            Array.prototype.forEach.call(bar.children, function (b) {
                b.setAttribute("aria-checked", b.categoryName === pk.ShownCategoryName ? "true" : "false");
            });
        }
        // A choice (IconTile, 21-52): a 40 square with corners of 8 on the
        // raised fill inside the pill line, the lift fill under the
        // pointer, and the icon held now on the ember pick fill inside the
        // ember edge, under the pointer too (IsCurrent).
        function tile(parent, current) {
            var b = el("button", "icon-picker-tile", null, parent);
            b.type = "button";
            if (current) b.classList.add("current");
            return b;
        }
        function emojis() {
            grid.textContent = "";
            K.list(pk.EmojiGridItems).forEach(function (it) {
                if (!it || typeof it !== "object") return;
                var g = textOf(it.Glyph);
                var b = tile(grid, it.IsCurrent === true);
                b.classList.add("emoji");
                b.textContent = g;
                b.setAttribute("aria-label", g);
                b.addEventListener("click", function () {
                    if (g) send("Emoji_Click", { glyph: g });
                });
            });
            if (UI && UI.refresh) UI.refresh(emojiScroll);
        }

        // Images (136-175): 232 tall, scrolling up and down with its bar in
        // the body's right inset. The line for no packages, 13 in the
        // tertiary text and wrapping, 12 under the switch, while no package
        // is registered (NoPackagesTextVisible), then each package: its name
        // at 13 in the tertiary text, 12 over and 8 under it, cut with an
        // ellipsis and tipped with itself, over its entries eight to a row,
        // each a tile with its picture 3 inside it, fit whole (158-165),
        // tipped and named by its Name, whose Click picks its Reference
        // (IconPicker.xaml.cs 249-253). The browser asks the box for the
        // pictures of the tiles near the ones in view alone, since a package
        // may hold 2,048 (IconPackageManager.cs 195).
        var imagesPanel = el("div", "icon-picker-images", null, body);
        var imagesScroll = el("div", "icon-picker-scroll tall", null, imagesPanel);
        imagesScroll.setAttribute("data-ui", "ScrollViewer");
        var imagesStack = el("div", "icon-picker-stack", null, imagesScroll);
        var noPackages = el("div", "icon-picker-none", SW.IconPicker_NoPackages, imagesStack);
        var groups = el("div", null, null, imagesStack);
        function packages() {
            groups.textContent = "";
            K.list(pk.PackageGroupsItems).forEach(function (g) {
                if (!g || typeof g !== "object") return;
                var name = el("div", "icon-picker-package", textOf(g.Name), groups);
                name.title = textOf(g.Name);
                var icons = el("div", "icon-picker-grid", null, groups);
                K.list(g.Icons).forEach(function (it) {
                    if (!it || typeof it !== "object") return;
                    var b = tile(icons, it.IsCurrent === true);
                    b.classList.add("image");
                    var art = el("img", null, null, b);
                    art.alt = "";
                    art.draggable = false;
                    art.loading = "lazy";
                    if (typeof it.Image === "string") art.src = it.Image;
                    b.title = textOf(it.Name);
                    b.setAttribute("aria-label", textOf(it.Name));
                    var reference = textOf(it.Reference);
                    b.addEventListener("click", function () {
                        if (reference) send("Image_Click", { reference: reference });
                    });
                });
            });
            if (UI && UI.refresh) UI.refresh(imagesScroll);
        }
        // The package the box brings into view, by its place in the list
        // (ScrollToPackage, IconPicker.xaml.cs 204-212), scrolled no further
        // than it takes, as WPF scrolls
        // (ScrollContentPresenter.ComputeScrollOffsetWithMinimalScroll).
        function packageInView() {
            var name = pk.PackageInView >= 0 ? groups.querySelectorAll(".icon-picker-package")[pk.PackageInView] : null;
            if (!name || imagesPanel.hidden) return;
            var port = imagesScroll.getBoundingClientRect(), icons = name.nextElementSibling;
            var top = name.getBoundingClientRect().top - 12, bottom = (icons || name).getBoundingClientRect().bottom;
            var above = top < port.top && bottom < port.bottom, below = bottom > port.bottom && top > port.top;
            var larger = bottom - top > port.height;
            if ((above && !larger) || (below && larger)) imagesScroll.scrollTop += top - port.top;
            else if (above || below) imagesScroll.scrollTop += bottom - port.bottom;
        }
        function panels() {
            K.show(emojiPanel, pk.EmojiPanelVisible === true);
            K.show(imagesPanel, pk.ImagesPanelVisible === true);
            K.show(noPackages, pk.NoPackagesTextVisible === true);
            if (UI && UI.refresh) {
                UI.refresh(emojiScroll);
                UI.refresh(imagesScroll);
            }
        }

        // The foot (182-188), over a hairline in the soft steel line, 22 in
        // from the sides and 14 over and under: Clear, a quiet dialog button
        // 36 tall at the least with 16 at its sides, corners of 6 and its
        // words at 14 (DialogQuietButton, Dialogs.xaml 59-67), leading the
        // foot (DialogFootPanel, 27-31), in the words the box gives it
        // (ClearButtonContent, No Icon on a menu cell). Its Click clears the
        // icon (IconPicker.xaml.cs 255). Then Browse Files, the dialog button
        // at the foot's end (IconPicker.xaml 185-186): PadForge closes the
        // picker and opens a file dialog for one image or package
        // (IconPicker.xaml.cs 304-313 and 323-335). The computer's own file
        // picker takes that dialog's place, and the box's call follows it
        // with the file, or with none when the person picked none, and closes
        // the picker then.
        var foot = el("div", "icon-picker-foot", null, box);
        var clear = el("button", "ui-button quiet icon-picker-clear", null, foot);
        clear.type = "button";
        clear.addEventListener("click", function () { send("Clear_Click"); });
        function clearWords() { clear.textContent = textOf(pk.ClearButtonContent); }
        var files = global.BoxBlissBox;
        var browse = el("button", "ui-button icon-picker-browse", SW.Macro_Sound_BrowseFiles, foot);
        browse.type = "button";
        browse.addEventListener("click", function () {
            files.pickFile(SW.FileDialog_IconPickerFilter, false, function (picked) {
                files.postFiles(picked).then(function (tokens) {
                    if (tokens.length) send("Browse_Click", { tokens: tokens });
                    else send("Browse_Click");
                });
            }, function () { send("Browse_Click"); });
        });

        categories();
        emojis();
        packages();
        panels();
        clearWords();
        ps.watch(pk, "EmojiCategoryBarItems", categories);
        ps.watch(pk, "ShownCategoryName", shownCategory);
        ps.watch(pk, "EmojiGridItems", emojis);
        ps.watch(pk, "PackageGroupsItems", packages);
        ps.watch(pk, "PackageInView", packageInView);
        ps.watch(pk, ["EmojiPanelVisible", "ImagesPanelVisible", "NoPackagesTextVisible"], panels);
        ps.watch(pk, "ClearButtonContent", clearWords);

        // The open tab takes the keyboard focus (FocusOpenTab,
        // IconPicker.xaml.cs 93-97, run as the popup opens, 313-314), and the
        // focus stays in the picker.
        function focusOpenTab() {
            (pk.ImagesPanelVisible === true ? imagesTab : emojiTab).focus();
        }
        // Escape anywhere in the picker runs Picker_PreviewKeyDown with the
        // key (PreviewKeyDown, IconPicker.xaml 8, and IconPicker.xaml.cs
        // 259-264), and Tab
        // goes round the picker's parts and never out of it
        // (KeyboardNavigation.TabNavigation Cycle, 7).
        function focusables() {
            return Array.prototype.filter.call(box.querySelectorAll("button"), function (b) {
                return !b.disabled && b.getClientRects().length > 0;
            });
        }
        ps.listen(box, "keydown", function (e) {
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                send("Picker_PreviewKeyDown", { key: "Escape" });
            } else if (e.key === "Tab") {
                var all = focusables();
                if (!all.length) return;
                var at = all.indexOf(document.activeElement);
                if (e.shiftKey && at <= 0) {
                    e.preventDefault();
                    all[all.length - 1].focus();
                } else if (!e.shiftKey && at === all.length - 1) {
                    e.preventDefault();
                    all[0].focus();
                }
            }
        });
        ps.listen(document, "focusin", function (e) {
            if (!box.contains(e.target)) focusOpenTab();
        });

        // Placement Bottom under the button that opened it
        // (IconPicker.xaml.cs 279-288), by
        // the kit's placePopup, its height held to the room under the
        // button or over it, whichever is more (Popup.cs 2222-2263). One
        // the page did not open, or whose button is gone, stands in the
        // window's center, as a dialog does.
        function place() {
            var a = picker.anchor;
            var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
            if (a && a.isConnected && a.getClientRects().length > 0) {
                var r = a.getBoundingClientRect();
                box.style.maxHeight = Math.max(0, Math.max(vh - r.bottom, r.top)) + "px";
                K.placePopup(box, a, "bottom", null, 0);
            } else {
                box.style.maxHeight = vh + "px";
                var b = box.getBoundingClientRect();
                box.style.left = Math.max(0, (vw - b.width) / 2) + "px";
                box.style.top = Math.max(0, (vh - b.height) / 2) + "px";
            }
        }

        // Under any dialog the box raises, as the box answers those first
        // (pages/profiles.js, openViews).
        var Win = global.BoxDialogWindow;
        if (Win) Win.layer(layer, 1);
        else document.body.appendChild(layer);
        if (UI && UI.upgrade) UI.upgrade(layer);
        place();
        packageInView();
        ps.listen(global, "resize", place);
        var release = K.holdMouse(box, function () { send("Dismiss"); });
        // PopupAnimation Fade (285): the popup's opacity from 0 to 1 over
        // 150 ms as it opens, and back to 0 as it closes (PopupRoot.cs
        // 290-294, Popup.cs 2901-2902).
        if (K.animationsOn()) box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "linear" });
        focusOpenTab();
        picker.shown = { pad: pad, pk: pk, ps: ps, layer: layer, box: box, release: release };
    }

    // Takes the picker off the page. fade runs the closing fade, and a
    // close by a pick, Clear or Escape gives the focus back to the button
    // that opened it.
    function closeIconPicker(fade) {
        var s = picker.shown;
        if (!s) return;
        picker.shown = null;
        s.release();
        s.ps.close();
        var back = PICKER_TO_ANCHOR.indexOf(picker.last) >= 0 ? picker.anchor : null;
        // A package Browse Files adds with several entries opens the picker
        // again under the same button (IconPicker.xaml.cs 311-313).
        if (picker.last !== "Browse_Click") picker.anchor = null;
        picker.last = null;
        if (fade && K.animationsOn()) {
            s.layer.style.pointerEvents = "none";
            var a = s.box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: "linear", fill: "forwards" });
            a.onfinish = function () { s.layer.remove(); };
        } else s.layer.remove();
        if (back && back.isConnected && !back.disabled && back.getClientRects().length > 0) back.focus();
    }

    // Every pad's IconPicker, from each graph on: the picker of the first
    // pad that holds one is drawn. The box opens one at a time, since it
    // refuses every other call while one is open.
    function watchIconPickers() {
        var M = global.padforge && global.padforge.model;
        if (!M || !M.onGraph) return;
        var rs = null, padsSrc = null;
        M.onGraph(function (root) {
            if (rs) rs.close();
            if (padsSrc) padsSrc.close();
            padsSrc = null;
            closeIconPicker(false);
            rs = new Source();
            function sync() {
                var pad = K.list(root.Pads).filter(function (p) {
                    return p && typeof p === "object" && p.IconPicker && typeof p.IconPicker === "object";
                })[0];
                var pk = pad ? pad.IconPicker : null;
                if (picker.shown && picker.shown.pk === pk) return;
                closeIconPicker(!pk);
                if (pk) drawIconPicker(pad, pk);
            }
            function pads() {
                if (padsSrc) padsSrc.close();
                padsSrc = new Source();
                K.list(root.Pads).forEach(function (p) {
                    if (p && typeof p === "object") padsSrc.watch(p, "IconPicker", sync);
                });
                sync();
            }
            rs.watch(root, "Pads", pads);
            pads();
        });
    }

    // The menu editor's More fold

    // MenuMore (17156-17373): a MoreRow at the card's foot, with no
    // margin, whose hint names the rows it shows for this menu
    // (ShownNamesConverter, FoldSummaryConverters.cs 182-204): each name
    // whose rule holds, once, joined by ", ", and Menu Overlay last,
    // always (17166-17184).
    //
    // What stands under Menu Overlay's head reaches the menu the box draws
    // on its own display (model/screen/OverlayLayers.cs), and Show Labels
    // the web controller's Web Menus too (Services/WebMenusService.cs
    // 182). The head's tooltip is left out: it is enabled only on a
    // keyboard menu (17326-17327), a style the page leaves out. Show Labels
    // shows on every menu the page draws, since IsCellMenu is !IsKeyboard
    // (MenuEditorItem.Keyboard.cs 57).
    function menuMore(es, pad, menu) {
        var more = K.moreRow("Pad.Menus.More", SW.Common_More, "", true);
        more.classList.add("macros-more");
        var body = more.body;
        function hint() {
            var pairs = [
                [pad.HasShiftLayers, SW.Menu_Layer], [menu.ShowsLayerRow, SW.Menu_Layer],
                [menu.ShowLayerHold, SW.Menu_LayerHoldsOpen], [menu.ShowWebControllerRow, SW.Menu_ShowOnWebController],
                [menu.ShowsClickRow, SW.Menu_ClickInput], [menu.IsCellMenu, SW.Menu_FireMode],
                [menu.IsRadial, SW.Menu_HasCenter], [menu.IsCellMenu, SW.Menu_Deadzone]
            ], names = [];
            pairs.forEach(function (p) { if (p[0] === true && names.indexOf(p[1]) < 0) names.push(p[1]); });
            if (names.indexOf(SW.Dashboard_MenuOverlay) < 0) names.push(SW.Dashboard_MenuOverlay);
            more.setAttribute("data-hint", names.join(", "));
            if (more.hasAttribute("data-ui-done") && UI && UI.refresh) UI.refresh(more);
        }
        hint();
        es.watch(pad, "HasShiftLayers", hint);
        es.watch(menu, ["ShowsLayerRow", "ShowLayerHold", "ShowWebControllerRow", "ShowsClickRow", "IsCellMenu", "IsRadial"], hint);

        // Layer (17195-17225), shown while the slot has shift layers or the
        // menu carries a scope: its label and picker tipped
        // Menu_Layer_Tip, the picker over LayerChoices writing LayerMask
        // and showing LayerName, in MenuSettingCombos. The box keeps the
        // list's items and bumps LayerChoicesVersion when their names
        // change, so the picker fills again on either. Its reset,
        // ResetLayerCommand, a SettingResetButton named Layer.
        var layer = el("div", null, null, body);
        function layerShown() { K.show(layer, pad.HasShiftLayers === true || menu.ShowsLayerRow === true); }
        layerShown();
        es.watch(pad, "HasShiftLayers", layerShown);
        es.watch(menu, "ShowsLayerRow", layerShown);
        var lline = rowLine(layer);
        lline.appendChild(rowLabel(SW.Menu_Layer, SW.Menu_Layer_Tip));
        lline.appendChild(settingPicker(es, menu, "LayerMask", "LayerChoices", {
            display: "LayerName", value: "LayerMask", boxTip: SW.Menu_Layer_Tip, label: SW.Menu_Layer,
            watch: [menu, ["LayerChoices", "LayerChoicesVersion"]]
        }));
        lline.appendChild(rowReset(K.settingReset(es, menu, "ResetLayerCommand", SW.Menu_Layer)));

        // Layer Holds the Menu Open (17231-17236), shown while
        // ShowLayerHold holds: its switch and its reset,
        // ResetLayerHoldsOpenCommand.
        var hold = rowLine(body);
        showWhile(es, menu, "ShowLayerHold", hold);
        hold.appendChild(rowLabel(SW.Menu_LayerHoldsOpen, SW.Menu_LayerHoldsOpen_Tip));
        hold.appendChild(K.switchCheck(es, menu, "LayerHoldsOpen", SW.Menu_LayerHoldsOpen, SW.Menu_LayerHoldsOpen_Tip));
        hold.appendChild(rowReset(K.settingReset(es, menu, "ResetLayerHoldsOpenCommand", SW.Menu_LayerHoldsOpen)));

        // Show on Web Controller (17241-17246), shown while
        // ShowWebControllerRow holds.
        showWhile(es, menu, "ShowWebControllerRow",
            switchRow(es, menu, "ShowOnWebController", SW.Menu_ShowOnWebController, SW.Menu_ShowOnWebController_Tip, body).parentNode);

        // Click Input (17251-17275), shown while ShowsClickRow holds, laid
        // out as Steer X is (16677-16700).
        targetRow(es, pad, menu, body, "ShowsClickRow", "Click", SW.Menu_ClickInput, SW.Menu_ClickInput_Tip, SW.Menu_Reset_Click);

        // Fire Mode (17277-17292), shown while IsCellMenu holds: its label
        // and picker tipped Menu_FireMode_Tip, the picker over FireOptions
        // writing FireTypeIndex in MenuSettingCombos, each item tipped by
        // its Description, and its reset, ResetFireCommand. Under it the
        // caption of the mode picked (17297-17299): SelectedFireDescription
        // at 12 in the tertiary text, wrapped at 520, 202 in and 10 over
        // what follows.
        var fire = rowLine(body);
        showWhile(es, menu, "IsCellMenu", fire);
        fire.appendChild(rowLabel(SW.Menu_FireMode, SW.Menu_FireMode_Tip));
        fire.appendChild(settingPicker(es, menu, "FireTypeIndex", "FireOptions", {
            tip: "Description", boxTip: SW.Menu_FireMode_Tip, label: SW.Menu_FireMode
        }));
        fire.appendChild(commandResetPart(es, menu, "ResetFireCommand", SW.Menu_Reset_FireMode));
        var caption = el("div", "menus-fire-caption", null, body);
        showWhile(es, menu, "IsCellMenu", caption);
        function captionWords() { caption.textContent = textOf(menu.SelectedFireDescription); }
        captionWords();
        es.watch(menu, "SelectedFireDescription", captionWords);

        // Center Cell (17302-17307), shown while IsRadial holds.
        showWhile(es, menu, "IsRadial", switchRow(es, menu, "HasCenter", SW.Menu_HasCenter, SW.Menu_HasCenter_Tip, body).parentNode);

        // Engage Deadzone (17309-17320), shown while IsCellMenu holds: its
        // label tipped Menu_Deadzone_Tip, the RowOptionDeadzoneSlider (180
        // wide on DzSlider, PadPage.xaml 51-58 and 665-667) from 1 to 95 on
        // DzSlider's tenths, named Engage Deadzone and tipped as its
        // label, writing the int EngageDeadzonePercent (MenuEditorItem.cs
        // 1394) rounded as the binding converts it, its DzValueEdit and
        // "%", and its reset, ResetDeadzoneCommand.
        var dz = rowLine(body);
        showWhile(es, menu, "IsCellMenu", dz);
        dz.appendChild(rowLabel(SW.Menu_Deadzone, SW.Menu_Deadzone_Tip));
        dz.appendChild(K.uiSlider(es, menu, "EngageDeadzonePercent", {
            min: 1, max: 95, tick: 0.1, snap: true, int: true, cls: "dz-slider macros-dz-slider",
            label: SW.Menu_Deadzone, tip: SW.Menu_Deadzone_Tip
        }));
        dz.appendChild(K.valueEdit(es, menu, "EngageDeadzonePercent", { int: true, box: "dz-value-edit", label: SW.Menu_Deadzone }));
        var pct = K.unit("%");
        pct.classList.add("macros-dzpercent");
        dz.appendChild(pct);
        dz.appendChild(commandResetPart(es, menu, "ResetDeadzoneCommand", SW.Menu_Reset_Deadzone));

        // Menu Overlay (17324-17329): EditorSubHead's words in a line 44
        // tall at the least, 8 under what is over it, and at its end the
        // reset of all that stands under it, ResetGeometryCommand
        // (ViewModels/MenuEditorItem.cs 1433-1441).
        var overlay = el("div", "row-option-line menus-overlay-head", null, body);
        el("span", "macros-subhead", SW.Dashboard_MenuOverlay, overlay);
        overlay.appendChild(commandResetPart(es, menu, "ResetGeometryCommand", SW.Menu_Reset_Geometry));

        // Show Labels (17330-17335), shown while IsCellMenu holds.
        showWhile(es, menu, "IsCellMenu", switchRow(es, menu, "ShowLabels", SW.Menu_ShowLabels, SW.Menu_ShowLabels_Tip, body).parentNode);

        // Screen Position X and Y, Size and Opacity (17336-17371): where the
        // overlay's center stands, its size and how solid it is, each in
        // percent: a label, a CardNumberBox tipped as its label, which
        // writes when it loses the focus, its unit and its reset. The box
        // holds each to its range (ViewModels/MenuEditorItem.cs 1370-1392).
        [
            ["PosXPercent", SW.ResetLabel_PositionX, SW.Menu_Position_Tip],
            ["PosYPercent", SW.ResetLabel_PositionY, SW.Menu_Position_Tip],
            ["ScalePercent", SW.Menu_Scale, SW.Menu_Scale_Tip],
            ["OpacityPercent", SW.Menu_Opacity, SW.Menu_Opacity_Tip]
        ].forEach(function (r) {
            var line = rowLine(body);
            line.appendChild(rowLabel(r[1], r[2]));
            line.appendChild(K.valueEdit(es, menu, r[0], { int: true, box: "text-box", cls: "menus-number", label: r[1], tip: r[2] }));
            line.appendChild(K.unit("%"));
            line.appendChild(settingResetPart(es, menu, r[0], r[1]));
        });

        return more;
    }

    // When

    // An input of the combination (InputChipPart, PadPage.xaml 156-173):
    // InputChip (App.xaml 1056-1069) with its words, cut short when the
    // line is too narrow, and its remove (InputChipRemove, 148-155). The
    // macro builds the list anew on each read (MacroItem.cs 1556-1611), so
    // an input has no identity to be asked by. The page names the one it
    // removes by its place in the list, its words and the list's length, and
    // the box runs that input's RemoveCommand (model/PageRoot.Macros.cs).
    function inputChip(src, macro, item, at, count) {
        var chip = h("span", "macros-chip");
        el("span", "macros-chip-words", item.Label == null ? "" : String(item.Label), chip);
        var rm = h("button", "ui-button quiet-reset macros-path-button macros-chip-remove");
        rm.type = "button";
        rm.title = SW.Macro_RemoveTriggerInput;
        rm.setAttribute("aria-label", SW.Macro_RemoveTriggerInput);
        rm.appendChild(strokeIcon("M 3,3 L 9,9 M 9,3 L 3,9", 1.3, false, 12));
        chip.appendChild(K.commandButton(src, rm, macro, "TriggerInputItems.Remove", { Index: at, Label: item.Label, Count: count }));
        return chip;
    }

    // The settings of an input that has any (13765-13827): an axis's
    // Invert, Half, Bidirectional and dead zone, and the point an input
    // with a depth or a radius fires at, under the input's name.
    function inputSettings(src, item, parent) {
        function head() {
            el("div", "macros-entry-label", item.Label == null ? "" : String(item.Label), parent);
        }
        var ax = item.AxisEntry;
        if (item.IsAxis === true && ax && typeof ax === "object") {
            head();
            var inv = switchRow(src, ax, "Invert", SW.Pad_Invert, null, parent);
            var invOn = function () { inv.setEnabled(ax.IsInvertApplicable !== false); };
            invOn();
            src.watch(ax, "IsInvertApplicable", invOn);
            switchRow(src, ax, "HalfAxis", SW.Pad_Half, null, parent);
            var either = switchRow(src, ax, "Bidirectional", SW.Pad_Either, SW.Pad_Either_Tooltip, parent);
            var eitherOn = function () { either.setEnabled(ax.HalfAxis !== false); };
            eitherOn();
            src.watch(ax, "HalfAxis", eitherOn);
            deadZoneRow(src, ax, "DeadZone", "ResetDeadZoneCommand", parent);
        }
        var th = item.ThresholdEntry;
        if (item.HasThreshold === true && th && typeof th === "object") {
            head();
            deadZoneRow(src, th, "DescriptorThresholdPercent", "ResetDescriptorDeadZoneCommand", parent);
        }
    }

    // Add from List (13723-13754): a quiet ComboBox of the slot's trigger
    // choices, grouped by device (PadViewModel.cs 1848-1867), that shows
    // no pick, with its face drawn over it, the words and a chevron in the
    // text color. Picking one asks the box to add it
    // (MacroTriggerPick_SelectionChanged, PadPage.xaml.cs 3375-3392) and
    // clears the picker. The page runs the macro's command of that name
    // with the picked choice, so the picker works while the macro lists it
    // among its $commands. On the closed picker Down, Up, Home and End
    // open the list (3349-3362), and no typed character searches, Space
    // included, as text search is off (13736). The shared ComboBox draws
    // each group's name over its items. The list does not offer the inputs
    // the page leaves out (padforge.pad.leftOutInput in pages/pad.js).
    function addFromList(es, pad, macro, after) {
        var grid = h("span", "macros-addlist");
        var select = el("select", "macros-addlist-combo", null, grid);
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("data-text-search", "off");
        select.setAttribute("aria-label", SW.Macro_AddTriggerFromList);
        var face = el("span", "macros-addlist-face", null, grid);
        face.setAttribute("aria-hidden", "true");
        el("span", null, SW.Macro_AddTriggerFromList, face);
        face.appendChild(strokeIcon("M 1,3 L 5,7 L 9,3", 1.4, true, 10));
        var choices = [];
        function can() {
            return es.has(macro, "MacroTriggerPick_SelectionChanged");
        }
        function tip() {
            var box = select.boxCombo && select.boxCombo.box;
            if (box) box.title = SW.Macro_AddTriggerFromList_Tooltip;
        }
        function fill() {
            select.textContent = "";
            choices = [];
            var groups = [], byName = Object.create(null);
            var leftOut = global.padforge && global.padforge.pad && global.padforge.pad.leftOutInput;
            K.list(pad.SlotMacroTriggerChoices).forEach(function (c) {
                if (!c || typeof c !== "object" || (leftOut && leftOut(c))) return;
                var name = c.DeviceLabel == null ? "" : String(c.DeviceLabel);
                if (!byName[name]) {
                    byName[name] = { name: name, items: [] };
                    groups.push(byName[name]);
                }
                byName[name].items.push(c);
            });
            groups.forEach(function (g) {
                var og = el("optgroup", null, null, select);
                og.label = g.name;
                g.items.forEach(function (c) {
                    el("option", null, c.DisplayName == null ? "" : String(c.DisplayName), og).value = String(choices.length);
                    choices.push(c);
                });
            });
            select.selectedIndex = -1;
            select.disabled = !can();
            if (select.boxCombo && UI && UI.refresh) UI.refresh(select);
            tip();
        }
        select.addEventListener("change", function () {
            var choice = choices[select.selectedIndex];
            select.selectedIndex = -1;
            if (UI && UI.refresh) UI.refresh(select);
            tip();
            if (choice && can()) es.invoke(macro, "MacroTriggerPick_SelectionChanged", choice);
        });
        grid.addEventListener("keydown", function (e) {
            var combo = select.boxCombo;
            if (!combo || e.altKey || e.ctrlKey || e.metaKey) return;
            var open = combo.box.classList.contains("open"), k = e.key;
            if (!open && (k === "ArrowDown" || k === "ArrowUp" || k === "Home" || k === "End")) {
                e.preventDefault();
                e.stopPropagation();
                combo.open();
            } else if (!open && (k === "PageUp" || k === "PageDown")) {
                e.preventDefault();
                e.stopPropagation();
            } else if (k.length === 1 && k !== " ") {
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);
        fill();
        es.watch(pad, "SlotMacroTriggerChoices", function () { es.frame(fill); });
        es.watch(macro, "$commands", fill);
        after.push(tip);
        return grid;
    }

    // The way the macro fires (13829-13854): Fire, its picker of the
    // MacroTriggerMode values in the markup's order with their tooltips,
    // and its reset.
    function fireRow(es, macro, parent) {
        var line = rowLine(parent);
        line.appendChild(rowLabel(SW.Macro_Fire));
        line.appendChild(itemsCombo(es, macro, "TriggerMode", [
            { text: SW.Macro_OnPress, value: "OnPress" },
            { text: SW.Macro_SinglePress, value: "SinglePress", tip: SW.Macro_SinglePress_Tooltip },
            { text: SW.Macro_OnRelease, value: "OnRelease" },
            { text: SW.Macro_WhileHeld, value: "WhileHeld" },
            { text: SW.Macro_HoldForMs, value: "HoldForMs", tip: SW.Macro_HoldForMs_Tooltip },
            { text: SW.Macro_ShortPress, value: "ShortPress", tip: SW.Macro_ShortPress_Tooltip },
            { text: SW.Macro_DoublePress, value: "DoublePress", tip: SW.Macro_DoublePress_Tooltip },
            { text: SW.Macro_TriplePress, value: "TriplePress", tip: SW.Macro_TriplePress_Tooltip },
            { text: SW.Macro_Toggle, value: "Toggle", tip: SW.Macro_Toggle_Tooltip },
            { text: SW.Macro_Turbo, value: "Turbo", tip: SW.Macro_Turbo_Tooltip },
            { text: SW.Macro_Always, value: "Always" },
            { text: SW.Macro_CustomExpression, value: "CustomExpression" }
        ], { minWidth: 120, label: SW.Macro_Fire }));
        line.appendChild(settingResetPart(es, macro, "TriggerMode", SW.Macro_Fire));
    }

    // A value in milliseconds typed in a FieldValueEdit with no margin
    // (468-508), its unit ms (FieldUnit, 510-515) and its reset, tipped
    // by the member that says what the value does (13867-13895).
    function msRow(es, macro, shownBy, words, member, tipMember, command, resetTip, parent) {
        var line = rowLine(parent);
        showWhile(es, macro, shownBy, line);
        var label = line.appendChild(rowLabel(words));
        var edit = line.appendChild(K.valueEdit(es, macro, member, { int: true, cls: "macros-field", label: words }));
        line.appendChild(K.unit(SW.Common_Ms));
        line.appendChild(commandResetPart(es, macro, command, resetTip));
        tipFrom(es, macro, tipMember, [label, edit]);
    }

    // The letter of a variable (IndexToLetterConverter.cs 14-20) at its
    // place, which the list's AlternationCount of 32 counts round (14109).
    function letter(i) {
        var at = i % 32;
        return at < 26 ? String.fromCharCode(97 + at) : "s[" + at + "]";
    }

    // The chips (13961-14033), in their order: face, the text a click
    // puts in, the key of the tooltip, letter the index under which a
    // letter shows (IndexLessThanVisibilityConverter, ConverterParameter),
    // and gap the Border 6 wide between two groups.
    var CHIPS = [];
    "abcdefghijklmnopqrstuvwxyz".split("").forEach(function (c, i) { CHIPS.push({ face: c, tag: c, letter: i }); }); // 13963-13988
    CHIPS.push(
        { gap: true }, // 13989
        { face: "+", tag: " + ", tip: "Pad_Formula_Chip_Add" }, // 13990
        { face: "−", tag: " - ", tip: "Pad_Formula_Chip_Subtract" }, // 13991
        { face: "×", tag: " * ", tip: "Pad_Formula_Chip_Multiply" }, // 13992
        { face: "÷", tag: " / ", tip: "Pad_Formula_Chip_Divide" }, // 13993
        { face: "−a", tag: "-a", tip: "Pad_Formula_Chip_NegateA" }, // 13994
        { face: "(", tag: "(", tip: "Pad_Formula_Chip_OpenGroup" }, // 13995
        { face: ")", tag: ")", tip: "Pad_Formula_Chip_CloseGroup" }, // 13996
        { gap: true }, // 13997
        { face: "0", tag: "0" }, // 13998
        { face: "½", tag: "0.5", tip: "Pad_Formula_Chip_Half" }, // 13999
        { face: "1", tag: "1" }, // 14000
        { face: "2", tag: "2" }, // 14001
        { gap: true }, // 14002
        { face: "<", tag: " < ", tip: "Pad_Formula_Chip_LessThan" }, // 14003
        { face: ">", tag: " > ", tip: "Pad_Formula_Chip_GreaterThan" }, // 14004
        { face: "≤", tag: " <= ", tip: "Pad_Formula_Chip_LessOrEqual" }, // 14005
        { face: "≥", tag: " >= ", tip: "Pad_Formula_Chip_GreaterOrEqual" }, // 14006
        { face: "=", tag: " == ", tip: "Pad_Formula_Chip_Equal" }, // 14007
        { face: "≠", tag: " != ", tip: "Pad_Formula_Chip_NotEqual" }, // 14008
        { gap: true }, // 14009
        { faceKey: "Pad_Formula_Chip_And_Face", tag: " && ", tip: "Pad_Formula_Chip_BothConditions" }, // 14010
        { faceKey: "Pad_Formula_Chip_Or_Face", tag: " || ", tip: "Pad_Formula_Chip_EitherCondition" }, // 14011
        { faceKey: "Pad_Formula_Chip_Not_Face", tag: "!", tip: "Pad_Formula_Chip_FlipBool" }, // 14012
        { faceKey: "Pad_Formula_Chip_If_Face", tag: " ? ", tip: "Pad_Formula_Chip_If" }, // 14013
        { faceKey: "Pad_Formula_Chip_Else_Face", tag: " : ", tip: "Pad_Formula_Chip_Else" }, // 14014
        { gap: true }, // 14015
        { face: "abs", tag: "abs(", tip: "Pad_Formula_Chip_Abs" }, // 14016
        { face: "min", tag: "min(", tip: "Pad_Formula_Chip_Min" }, // 14017
        { face: "max", tag: "max(", tip: "Pad_Formula_Chip_Max" }, // 14018
        { face: "clamp", tag: "clamp(", tip: "Pad_Formula_Chip_Clamp" }, // 14019
        { face: "sign", tag: "sign(", tip: "Pad_Formula_Chip_Sign" }, // 14020
        { face: "lerp", tag: "lerp(", tip: "Pad_Formula_Chip_Lerp" }, // 14021
        { face: "round", tag: "round(", tip: "Pad_Formula_Chip_Round" }, // 14022
        { face: "pow", tag: "pow(", tip: "Pad_Formula_Chip_Pow" }, // 14023
        { face: "hypot", tag: "hypot(", tip: "Pad_Formula_Chip_Hypot" }, // 14024
        { face: "deadzone", tag: "deadzone(", tip: "Pad_Formula_Chip_Deadzone" }, // 14025
        { face: "floor", tag: "floor(", tip: "Pad_Formula_Chip_Floor" }, // 14026
        { face: "ceil", tag: "ceil(", tip: "Pad_Formula_Chip_Ceil" }, // 14027
        { face: "sin", tag: "sin(", tip: "Pad_Formula_Chip_Sin" }, // 14028
        { face: "cos", tag: "cos(", tip: "Pad_Formula_Chip_Cos" }, // 14029
        { face: "tan", tag: "tan(", tip: "Pad_Formula_Chip_Tan" }, // 14030
        { face: "atan2", tag: "atan2(", tip: "Pad_Formula_Chip_Atan2" }, // 14031
        { face: "sqrt", tag: "sqrt(", tip: "Pad_Formula_Chip_Sqrt" }, // 14032
        { face: ",", tag: ", " } // 14033
    );

    // The starter recipes (14048-14094): the key of each one's words, the
    // formula it puts in the box and the key of its tooltip.
    var RECIPES = [
        { name: "Macro_Expression_Recipe_Single", tag: "a", tip: "Macro_Expression_Recipe_Single_Tooltip" }, // 14048
        { name: "Macro_Expression_Recipe_Both", tag: "a && b", tip: "Macro_Expression_Recipe_Both_Tooltip" }, // 14051
        { name: "Macro_Expression_Recipe_Either", tag: "a || b", tip: "Macro_Expression_Recipe_Either_Tooltip" }, // 14054
        { name: "Macro_Expression_Recipe_AButNotB", tag: "a && !b", tip: "Macro_Expression_Recipe_AButNotB_Tooltip" }, // 14057
        { name: "Macro_Expression_Recipe_AxisOverHalf", tag: "abs(a - 0.5) > 0.25", tip: "Macro_Expression_Recipe_AxisOverHalf_Tooltip" }, // 14060
        { name: "Pad_Formula_Preset_HalfScale_Name", tag: "a * 0.5", tip: "Pad_Formula_Preset_HalfScale_Tooltip" }, // 14065
        { name: "Pad_Formula_Preset_QuarterScale_Name", tag: "a * 0.25", tip: "Pad_Formula_Preset_QuarterScale_Tooltip" }, // 14068
        { name: "Pad_Formula_Preset_ReverseA_Name", tag: "-a", tip: "Pad_Formula_Preset_ReverseA_Tooltip" }, // 14071
        { name: "Pad_Formula_Preset_CapTo1_Name", tag: "clamp(a + b, -1, 1)", tip: "Pad_Formula_Preset_CapTo1_Tooltip" }, // 14074
        { name: "Pad_Formula_Preset_WeightedBlend_Name", tag: "a * 0.7 + b * 0.3", tip: "Pad_Formula_Preset_WeightedBlend_Tooltip" }, // 14077
        { name: "Pad_Formula_Preset_Difference_Name", tag: "a - b", tip: "Pad_Formula_Preset_Difference_Tooltip" }, // 14080
        { name: "Pad_Formula_Preset_AUnlessIdle_Name", tag: "a != 0 ? a : b", tip: "Pad_Formula_Preset_AUnlessIdle_Tooltip" }, // 14083
        { name: "Pad_Formula_Preset_ThresholdGate_Name", tag: "(a > 0.5) ? 1 : 0", tip: "Pad_Formula_Preset_ThresholdGate_Tooltip" }, // 14086
        { name: "Pad_Formula_Preset_BothPressed_Name", tag: "(a > 0) && (b > 0) ? 1 : 0", tip: "Pad_Formula_Preset_BothPressed_Tooltip" }, // 14089
        { name: "Pad_Formula_Preset_StrongerWins_Name", tag: "max(abs(a), abs(b)) * sign(a + b)", tip: "Pad_Formula_Preset_StrongerWins_Tooltip" } // 14092
    ];

    // An icon button of a variable's row: EmberIconButtonHot (App.xaml
    // 666-706 and 798-800), 4 before it, its MDL2 glyph in the tertiary
    // text drawn by its Fluent stand-in.
    function iconButton(src, obj, command, arg, tip, symbol, size) {
        var b = h("button", "ui-button icon icon-hot macros-var-icon");
        b.type = "button";
        b.title = tip;
        b.setAttribute("aria-label", tip);
        var glyph = el("i", "macros-var-glyph", null, b);
        glyph.setAttribute("data-ui", "SymbolIcon");
        glyph.setAttribute("data-symbol", symbol);
        glyph.setAttribute("data-size", String(size));
        return K.commandButton(src, b, obj, command, arg);
    }

    // The name of a value a program sets (14145-14155): typed, or one of
    // those programs have set in this run (ScriptValueNames.Items, which
    // the box holds on the root). A name that leaves the list when its
    // program ends stays in the box (KeptComboText).
    function scriptValueName(src, v) {
        var root = S.root();
        return K.editCombo(src, v, "ScriptValue", {
            items: function () { return root ? root.ScriptValueNames : []; },
            watch: root ? [root, "ScriptValueNames"] : null,
            minWidth: 220, label: SW.Macro_ScriptValue, cls: "macros-var-pick"
        });
    }

    // A variable's row (14116-14226): its letter, where it reads from with
    // that setting's reset, then the control of that source with its
    // reset, the summary of an input device's binding, Record, Clear and
    // Delete.
    function variableRow(src, macro, v, i, parent) {
        var row = el("div", "macros-var", null, parent);
        el("span", "macros-var-letter", letter(i), row);
        // Script Value stands among them only where the box offers scripts
        // (S.outsidePrograms). A variable that holds it, from a PC's profile,
        // shows an empty source.
        var scripts = S.outsidePrograms();
        row.appendChild(itemsCombo(src, v, "Source", [
            { text: SW.Macro_InputDevice, value: "InputDevice" },
            { text: SW.Macro_OutputController, value: "OutputController" },
            { text: SW.Macro_GameTelemetry, value: "GameTelemetry" },
            { text: SW.Macro_ScriptValue, value: "ScriptValue" },
            { text: SW.Macro_DeviceConnection, value: "DeviceConnection" }
        ].filter(function (x) { return scripts || x.value !== "ScriptValue"; }), { minWidth: 140, label: SW.Macro_Source, cls: "macros-var-pick" }));
        var parts = [];
        function varReset(member, words) {
            var b = K.settingReset(src, v, "ResetSettingCommand", words, member);
            b.classList.add("macros-var-reset");
            return b;
        }
        row.appendChild(varReset("Source", SW.Macro_Source));
        // The controls of one source, together, so a picker's shared
        // ComboBox hides with its select.
        function only(source, nodes) {
            var part = el("span", "macros-var-part", null, row);
            nodes.forEach(function (n) { part.appendChild(n); });
            parts.push({ node: part, source: source });
        }
        // Game telemetry (14135-14144): TelemetryChannelOptions.Items is a
        // static list and TelemetryOption a member, neither of which the
        // box sends, so the picker has no items and no pick.
        only("GameTelemetry", [
            listCombo(src, v, "TelemetryOption", v, "TelemetryChannelOptions", "Display", "Value", { minWidth: 220, label: SW.Macro_GameTelemetry, cls: "macros-var-pick" }),
            varReset("TelemetryChannel", SW.Macro_GameTelemetry)
        ]);
        // A value a program sets by name (14145-14156).
        if (scripts) only("ScriptValue", [
            scriptValueName(src, v),
            varReset("ScriptValue", SW.Macro_ScriptValue)
        ]);
        // A device's connection (14157-14167). The devices are worked out on
        // each read and never raised (MacroItem.cs 8478-8510), so the box is
        // asked to read them as the row is made, where WPF reads them.
        src.reread(v, "ConnectionDeviceOptions");
        only("DeviceConnection", [
            listCombo(src, v, "DeviceGuid", v, "ConnectionDeviceOptions", "Name", "Guid", { minWidth: 220, label: SW.Macro_DeviceConnection, cls: "macros-var-pick" }),
            varReset("DeviceGuid", SW.Macro_DeviceConnection)
        ]);
        // An output channel (14168-14180), from the macro's
        // OutputChannelOptions. The ComboBox has no name of its own, so it
        // takes its reset's, Output Channel (Common/AccessibleNames.cs
        // 671-677).
        only("OutputController", [
            listCombo(src, v, "OutputChannel", macro, "OutputChannelOptions", "Name", "Value", { minWidth: 160, label: SW.ResetLabel_OutputChannel, cls: "macros-var-pick" }),
            varReset("OutputChannel", SW.ResetLabel_OutputChannel)
        ]);
        var summary = h("span", "macros-var-summary");
        function sum() { summary.textContent = v.DisplaySummary == null ? "" : String(v.DisplaySummary); }
        sum();
        src.watch(v, "DisplaySummary", sum);
        only("InputDevice", [summary]);
        // Record (14193-14198), for an input device's next press or move
        // and for the slot's next output: RecordButton, which reads Stop
        // while it records (RecordIcon, MacroItem.cs 8553), named and
        // tipped by RecordTooltip (8556). It runs the variable's
        // RecordCommand, which the box answers as PadForge's window does
        // (MainWindow.xaml.cs 8010-8021). DisplaySummary has the recorder's
        // words while it runs.
        var record = recordButton(src, v, v, "RecordIcon", "RecordTooltip", "RecordCommand");
        function recordTip() { record.title = textOf(v.RecordTooltip); }
        recordTip();
        src.watch(v, "RecordTooltip", recordTip);
        row.appendChild(record);
        row.appendChild(iconButton(src, v, "ClearBindingCommand", undefined, SW.Common_Clear, "Eraser24", 14));
        row.appendChild(iconButton(src, macro, "RemoveExpressionVariableCommand", v, SW.Common_Delete, "Delete24", 13.7));
        // EnumEqualityVisibilityConverter: each control shows while Source
        // is its source.
        function shown() {
            parts.forEach(function (p) { K.show(p.node, v.Source === p.source); });
            K.show(record, v.Source === "InputDevice" || v.Source === "OutputController");
        }
        shown();
        src.watch(v, "Source", shown);
    }

    // The custom expression's editor (13896-14234), shown in Custom
    // Expression mode: the formula's box with its reset, its check, the
    // chips to insert, the recipes, the variables and the hint.
    function formulaEditor(es, macro, parent) {
        var root = el("div", "macros-formula", null, parent);
        showWhile(es, macro, "IsCustomExpressionMode", root);
        el("div", "macros-subhead macros-formula-head", SW.Macro_Expression_Header, root);

        // The box (13907-13919): WPF-UI's TextBox, 34 tall at the least
        // with 8 by 4 inside, in tabular figures, and its reset docked at
        // its end, the box first in the Tab order. TriggerExpression is
        // written with each change (UpdateSourceTrigger=PropertyChanged),
        // and the box's answers are heard as the name's are.
        var line = el("div", "macros-formula-line", null, root);
        var box = el("input", "text-box macros-formula-box", null, line);
        box.type = "text";
        box.spellcheck = false;
        box.autocomplete = "off";
        box.setAttribute("autocapitalize", "off");
        box.setAttribute("aria-label", SW.Macro_Expression_Header);
        box.title = SW.Macro_Expression_Tooltip;
        K.keyboardRing(es, box);
        line.appendChild(K.settingReset(es, macro, "ResetSettingCommand", SW.Macro_Expression_Header, "TriggerExpression"));

        // The selection the box keeps while the focus is elsewhere, put
        // back when the keyboard brings the focus in (pad-formula.js
        // 244-246 and 404-417).
        var kept = [0, 0, "none"], waiting = [];
        function keep() { kept = [box.selectionStart || 0, box.selectionEnd || 0, box.selectionDirection || "none"]; }
        function show(t) {
            box.value = t;
            box.setSelectionRange(0, 0);
            keep();
        }
        function write(t) {
            waiting.push(t);
            es.set(macro, "TriggerExpression", t);
        }
        function words(v) { return v == null ? "" : String(v); }
        box.addEventListener("focus", function () {
            if (!es.keyboardLast()) return;
            var k = kept;
            es.later(0, function () { if (document.activeElement === box) box.setSelectionRange(k[0], k[1], k[2]); });
        });
        box.addEventListener("blur", keep);
        box.addEventListener("input", function () { write(box.value); });
        es.watch(macro, "TriggerExpression", function (v) {
            var t = words(v), at = waiting.indexOf(t);
            if (at >= 0) {
                waiting.splice(0, at + 1);
                if (waiting.length) return;
            } else {
                waiting = [];
            }
            if (t !== box.value) show(t);
        });
        show(words(macro.TriggerExpression));

        // FormulaChip_Click (PadPage.xaml.cs 6821-6831): the chip's text
        // at the caret, the caret after it and the focus to the box.
        function insert(tag) {
            var caret = Math.min(box.selectionStart || 0, box.value.length);
            var text = box.value.slice(0, caret) + tag + box.value.slice(caret);
            show(text);
            write(text);
            var to = Math.min(caret + tag.length, text.length);
            box.setSelectionRange(to, to);
            keep();
            box.focus();
        }

        // FormulaPreset_Click (6993-7001): the recipe replaces the formula,
        // the caret goes to its end and the box takes the focus. The same
        // formula again writes nothing.
        function replace(formula) {
            if (formula !== box.value) {
                show(formula);
                write(formula);
            }
            box.setSelectionRange(formula.length, formula.length);
            keep();
            box.focus();
        }

        // The check (13920-13942): 12, 6 under it, secondary, the caution
        // color with a warning and the critical one with an error, which
        // comes later and wins.
        var status = el("div", "macros-formula-status", null, root);
        function paintStatus() {
            status.textContent = words(macro.CustomExpressionStatus);
            status.classList.toggle("warning", macro.IsCustomExpressionWarning === true);
            status.classList.toggle("invalid", macro.IsCustomExpressionInvalid === true);
        }
        paintStatus();
        es.watch(macro, ["CustomExpressionStatus", "IsCustomExpressionWarning", "IsCustomExpressionInvalid"], paintStatus);

        // Insert and the chips (13944-14034), clicked to put their text in
        // at the caret or dragged into the box (FormulaChip_PreviewMouse*,
        // PadPage.xaml.cs 6833-6862).
        el("div", "macros-subhead macros-insert-head", SW.Pad_Formula_Insert, root);
        var chips = el("div", "macros-chips", null, root), letters = [];
        CHIPS.forEach(function (c) {
            if (c.gap) {
                el("span", "macros-chip-gap", null, chips);
                return;
            }
            var b = el("button", "ui-button", c.faceKey ? SW[c.faceKey] : c.face, chips);
            b.type = "button";
            if (c.tip) b.title = SW[c.tip];
            b.draggable = true;
            b.addEventListener("click", function () { insert(c.tag); });
            b.addEventListener("dragstart", function (e) {
                e.dataTransfer.setData("text/plain", c.tag);
                e.dataTransfer.effectAllowed = "copy";
            });
            if (c.letter !== undefined) letters.push({ node: b, index: c.letter });
        });
        function paintLetters() {
            var count = Number.isInteger(macro.VariableCount) ? macro.VariableCount : 0;
            letters.forEach(function (l) { K.show(l.node, l.index < count); });
        }
        paintLetters();
        es.watch(macro, "VariableCount", paintLetters);

        // Starter Recipes (14036-14095).
        el("div", "macros-subhead macros-recipes-head", SW.Pad_Formula_StarterRecipes, root);
        var recipes = el("div", "macros-recipes", null, root);
        RECIPES.forEach(function (r) {
            var b = el("button", "ui-button", SW[r.name], recipes);
            b.type = "button";
            b.title = SW[r.tip];
            b.addEventListener("click", function () { replace(r.tag); });
        });

        // Variables (14097-14228): the head with Add Variable, then a row
        // for each of TriggerExpressionVariables.
        var vhead = el("div", "macros-vars-head", null, root);
        el("span", "macros-vars-title", SW.Macro_Expression_Variables, vhead);
        var add = el("button", "ui-button macros-add-var", SW.Macro_Expression_AddVariable, vhead);
        add.type = "button";
        K.commandButton(es, add, macro, "AddExpressionVariableCommand");
        var vars = el("div", "macros-vars", null, root), vsrc = null;
        function drawVars() {
            closeLists(vars);
            if (vsrc) vsrc.close();
            vsrc = new Source();
            vars.textContent = "";
            K.list(macro.TriggerExpressionVariables).forEach(function (v, i) {
                if (v && typeof v === "object") variableRow(vsrc, macro, v, i, vars);
            });
            if (UI && UI.upgrade) UI.upgrade(vars);
        }
        drawVars();
        es.watch(macro, "TriggerExpressionVariables", function () { es.frame(drawVars); });
        es.offs.push(function () { if (vsrc) vsrc.close(); });

        el("div", "macros-expr-hint", SW.Macro_Expression_Hint, root);
    }

    // MacroWhenBlock (13695-14242): an EditorBlock headed When.
    function whenBlock(es, pad, macro, after) {
        var block = h("div", "macros-block macros-when");
        el("div", "macros-block-head", SW.Macro_When_Header, block);

        // The combination (13701-13828), shown while the way the macro
        // fires reads one: the inputs' line, then each input's settings.
        var combo = el("div", "macros-combo", null, block);
        showWhile(es, macro, "ShowsTriggerComboEditor", combo);

        // The inputs' line (13704-13755): a FlexLinePanel with 8 between
        // its parts and its lines and 6 under it. The inputs come first,
        // with "and" between two (InputChipAnd, 174-178), then the line's
        // own parts: Not set while there is no input, Record and Add from
        // List.
        var inputs = el("div", "macros-inputs", null, combo);
        var notSet = el("span", "macros-notset", SW.Macro_NotSet, inputs);
        showWhile(es, macro, "HasTriggerInputItems", notSet, true);
        // Record (13719-13722): RecordButton, 30 high at the least and no
        // margin, which reads Stop while it records (RecordTriggerIcon,
        // MacroItem.cs 1816-1820), named for a screen reader by
        // RecordTriggerButtonText and with the hint as its tooltip. It runs
        // the macro's RecordTriggerCommand, which turns IsRecordingTrigger
        // over and asks MainWindow's handler to start or stop the
        // recorder (2801-2807, MainWindow.xaml.cs 7959-7970), which the box
        // runs (model/lines.json, MainWindow.Services.cs). The
        // recorder takes the inputs the slot's devices make while it runs.
        var record = recordButton(es, macro, macro, "RecordTriggerIcon", "RecordTriggerButtonText", "RecordTriggerCommand");
        record.classList.add("macros-record");
        record.title = SW.Macro_RecordHint;
        inputs.appendChild(record);
        inputs.appendChild(addFromList(es, pad, macro, after));
        // While it records (13756-13764): the hint at 12 in the secondary
        // color, then what the recorder has so far in SemiBold
        // (RecordingLiveText, 1826), each 4 over what follows.
        var hint = el("div", "macros-record-hint", SW.Macro_RecordHint, combo);
        var live = el("div", "macros-record-live", null, combo);
        function liveWords() { live.textContent = textOf(macro.RecordingLiveText); }
        liveWords();
        es.watch(macro, "RecordingLiveText", liveWords);
        showWhile(es, macro, "IsRecordingTrigger", hint);
        showWhile(es, macro, "IsRecordingTrigger", live);
        var settings = el("div", "macros-input-settings", null, combo);
        var lead = [], isrc = null;
        // The hint and the live words stand between the line and the
        // inputs' settings (13756-13765).
        combo.insertBefore(hint, settings);
        combo.insertBefore(live, settings);
        function drawInputs() {
            closeLists(settings);
            if (isrc) isrc.close();
            isrc = new Source();
            lead.forEach(function (n) { n.remove(); });
            lead = [];
            settings.textContent = "";
            var items = K.list(macro.TriggerInputItems).filter(function (it) { return it && typeof it === "object"; });
            items.forEach(function (it, i) {
                if (i > 0) lead.push(h("span", "macros-and", SW.Pad_Formula_Status_And));
                lead.push(inputChip(isrc, macro, it, i, items.length));
                inputSettings(isrc, it, settings);
            });
            lead.forEach(function (n) { inputs.insertBefore(n, notSet); });
            if (UI && UI.upgrade) {
                UI.upgrade(inputs);
                UI.upgrade(settings);
            }
        }
        drawInputs();
        es.watch(macro, "TriggerInputItems", function () { es.frame(drawInputs); });
        es.offs.push(function () { if (isrc) isrc.close(); });

        fireRow(es, macro, block);

        // Hold Time (13855-13866): WPF-UI's TextBox 80 wide, ms in the
        // secondary color 4 after it, and its reset.
        var hold = rowLine(block);
        showWhile(es, macro, "ShowsHoldTimeRow", hold);
        var holdLabel = hold.appendChild(rowLabel(SW.Macro_TriggerHoldMs_Label));
        var holdEdit = hold.appendChild(K.valueEdit(es, macro, "TriggerHoldMs", { int: true, box: "text-box", cls: "macros-hold", label: SW.Macro_TriggerHoldMs_Label }));
        el("span", "macros-hold-unit", SW.Common_Ms, hold);
        hold.appendChild(commandResetPart(es, macro, "ResetTriggerHoldMsCommand", SW.Macro_Reset_HoldTime));
        tipFrom(es, macro, "HoldTimeToolTip", [holdLabel, holdEdit]);

        msRow(es, macro, "IsDoublePressMode", SW.Macro_TriggerDoublePressMs_Label, "TriggerDoublePressMs",
            "TriggerPressWindowToolTip", "ResetTriggerDoublePressMsCommand", SW.Macro_Reset_PressWindow, block);
        msRow(es, macro, "ShowsInlineIntervalRow", SW.Macro_RepeatInterval_Label, "RepeatDelayMs",
            "InlineIntervalToolTip", "ResetRepeatDelayMsCommand", SW.Macro_Reset_Interval, block);

        formulaEditor(es, macro, block);

        // The note of Always mode (14235-14240), shown while IsNotAlwaysMode
        // is false.
        var always = el("div", "macros-always", SW.Macro_AlwaysDesc, block);
        showWhile(es, macro, "IsNotAlwaysMode", always, true);
        return block;
    }

    // More

    // MacroMore (16204-16358): a MoreRow at the card's foot, with no
    // margin, whose hint names the rows it shows for this macro
    // (ShownNamesConverter, FoldSummaryConverters.cs 190-204): each name
    // whose flag is true, once, joined by ", ".
    function moreFold(es, pad, macro, after) {
        var more = K.moreRow("Pad.Macros.More", SW.Common_More, "", true);
        more.classList.add("macros-more");
        var body = more.body;
        function hint() {
            var pairs = [
                [pad.HasShiftLayers, SW.Macro_Layer], [macro.ShowsLayerRow, SW.Macro_Layer],
                [macro.ShowsTriggerComboEditor, SW.Macro_Source], [macro.ShowsLegacyAxisRows, SW.Macro_Threshold],
                [macro.ShowsLegacyAxisRows, SW.Macro_AxisDirection], [macro.ShowsTriggerComboEditor, SW.Macro_ConsumeTrigger],
                [macro.ShowsRepeatSection, SW.Macro_Repeat]
            ], names = [];
            pairs.forEach(function (p) { if (p[0] === true && names.indexOf(p[1]) < 0) names.push(p[1]); });
            more.setAttribute("data-hint", names.join(", "));
            if (more.hasAttribute("data-ui-done") && UI && UI.refresh) UI.refresh(more);
        }
        hint();
        es.watch(pad, "HasShiftLayers", hint);
        es.watch(macro, ["ShowsLayerRow", "ShowsTriggerComboEditor", "ShowsLegacyAxisRows", "ShowsRepeatSection"], hint);

        // Layer (16233-16266), shown while the slot has shift layers or the
        // macro carries a scope.
        var layer = el("div", null, null, body);
        function layerShown() { K.show(layer, pad.HasShiftLayers === true || macro.ShowsLayerRow === true); }
        layerShown();
        es.watch(pad, "HasShiftLayers", layerShown);
        es.watch(macro, "ShowsLayerRow", layerShown);
        var lline = rowLine(layer);
        lline.appendChild(rowLabel(SW.Macro_Layer, SW.Macro_Layer_Tooltip));
        lline.appendChild(listCombo(es, macro, "LayerMask", pad, "MacroLayerChoices", "LayerName", "LayerMask", { minWidth: 160, label: SW.Macro_Layer }));
        lline.appendChild(settingResetPart(es, macro, "LayerMask", SW.Macro_Layer));

        // The rest of the combination (16267-16317), shown with it.
        var rest = el("div", null, null, body);
        showWhile(es, macro, "ShowsTriggerComboEditor", rest);
        var sline = rowLine(rest);
        sline.appendChild(rowLabel(SW.Macro_Source));
        sline.appendChild(itemsCombo(es, macro, "TriggerSource", [
            { text: SW.Macro_InputDevice, value: "InputDevice" },
            { text: SW.Macro_OutputController, value: "OutputController" }
        ], { minWidth: 160, label: SW.Macro_Source }));
        sline.appendChild(settingResetPart(es, macro, "TriggerSource", SW.Macro_Source));

        // Threshold (16287-16298): a Slider 150 wide from 1 to 100 with no
        // steps, its value after it at 13 in tabular figures with "%", 6
        // after the slider. The value is an int, which the binding rounds
        // to.
        var tline = rowLine(rest);
        showWhile(es, macro, "HasLegacyAxisTrigger", tline);
        tline.appendChild(rowLabel(SW.Macro_Threshold));
        tline.appendChild(K.uiSlider(es, macro, "TriggerAxisThreshold", { min: 1, max: 100, int: true, cls: "macros-threshold-slider", label: SW.Macro_Threshold }));
        var reading = el("span", "macros-threshold-value", null, tline);
        var number = el("span", null, null, reading);
        reading.appendChild(K.unit("%"));
        function readOut() { number.textContent = K.numText(macro.TriggerAxisThreshold); }
        readOut();
        es.watch(macro, "TriggerAxisThreshold", readOut);
        tline.appendChild(settingResetPart(es, macro, "TriggerAxisThreshold", SW.Macro_Threshold));

        // Direction (16299-16308), picked by position.
        var dline = rowLine(rest);
        showWhile(es, macro, "HasLegacyAxisTrigger", dline);
        dline.appendChild(rowLabel(SW.Macro_AxisDirection));
        dline.appendChild(itemsCombo(es, macro, "TriggerAxisDirectionIndex", [
            { text: SW.Macro_AxisDirection_Any }, { text: SW.Macro_AxisDirection_Positive }, { text: SW.Macro_AxisDirection_Negative }
        ], { minWidth: 120, byIndex: true, label: SW.Macro_AxisDirection }));
        dline.appendChild(settingResetPart(es, macro, "TriggerAxisDirectionIndex", SW.Macro_AxisDirection));

        switchRow(es, macro, "ConsumeTriggerButtons", SW.Macro_ConsumeTrigger, SW.Macro_ConsumeTrigger_Tooltip, rest); // 16309-16316

        // Repeat (16318-16356), hidden in Turbo and Toggle: its head, Mode
        // (Until Release enabled while SupportsUntilReleaseRepeat), Count
        // and Delay, whose reset is tipped "Reset Delay (ms)" by
        // FormatTextConverter (FoldSummaryConverters.cs 141-155).
        var rhead = el("div", "macros-block-head macros-repeat-head", SW.Macro_Repeat, body);
        showWhile(es, macro, "ShowsRepeatSection", rhead);
        var mline = rowLine(body);
        showWhile(es, macro, "ShowsRepeatSection", mline);
        mline.appendChild(rowLabel(SW.Macro_RepeatMode));
        var mode = mline.appendChild(itemsCombo(es, macro, "RepeatMode", [
            { text: SW.Macro_Once, value: "Once" },
            { text: SW.Macro_FixedCount, value: "FixedCount" },
            { text: SW.Macro_UntilRelease, value: "UntilRelease" },
            { text: SW.Macro_UntilNextPress, value: "UntilNextPress" }
        ], { minWidth: 120, label: SW.Macro_RepeatMode }));
        function untilRelease() {
            mode.options[2].disabled = macro.SupportsUntilReleaseRepeat === false;
            if (mode.boxCombo && UI && UI.refresh) UI.refresh(mode);
        }
        untilRelease();
        es.watch(macro, "SupportsUntilReleaseRepeat", untilRelease);
        mline.appendChild(settingResetPart(es, macro, "RepeatMode", SW.Macro_RepeatMode));
        var cline = rowLine(body);
        showWhile(es, macro, "ShowsRepeatSection", cline);
        cline.appendChild(rowLabel(SW.Macro_Count));
        cline.appendChild(K.valueEdit(es, macro, "RepeatCount", { int: true, cls: "macros-field", label: SW.Macro_Count }));
        cline.appendChild(settingResetPart(es, macro, "RepeatCount", SW.Macro_Count));
        var yline = rowLine(body);
        showWhile(es, macro, "ShowsRepeatSection", yline);
        yline.appendChild(rowLabel(SW.Macro_DelayMs));
        yline.appendChild(K.valueEdit(es, macro, "RepeatDelayMs", { int: true, cls: "macros-field", label: SW.Macro_DelayMs }));
        yline.appendChild(K.unit(SW.Common_Ms));
        yline.appendChild(commandResetPart(es, macro, "ResetRepeatDelayMsCommand", K.format(SW.Pad_ResetSection_Format, [SW.Macro_DelayMs])));
        after.push(hint);
        return more;
    }

    // The section

    // The section shown: its host, the pad, the Source that waits for the
    // pad's macros, and, once they came, the root with its parts.
    var shown = null;

    function frame(host) {
        var f = h("div", "pad-section-frame");
        f.appendChild(h("h2", "pad-section-title", SW.Pad_Section_Macros));
        host.appendChild(f);
        return f;
    }

    // Until the box sends the pad's Macros, the section shows its frame and
    // title, as pages/pad.js draws a section with none, and draws itself
    // when they come.
    function draw() {
        var s = shown;
        if (!s || s.root) return;
        if (!K.sent(s.pad, "Macros")) {
            if (!s.frame) s.frame = frame(s.host);
            return;
        }
        if (s.frame) {
            s.frame.remove();
            s.frame = null;
        }
        // The section's ScrollViewer (13457), named Macros & Menus, and its
        // FlexLinePanel (13482). pad-kit marks the root the kit's styles
        // draw under (pages/pad-kit.css).
        var src = s.src = new Source();
        var root = s.root = h("div", "pad-kit macros-section");
        root.setAttribute("role", "region");
        root.setAttribute("aria-label", SW.Pad_Section_Macros);
        s.host.appendChild(root);
        var board = el("div", "macros-board", null, root);
        s.list = listCard(src, s.pad, board);
        s.editor = editorCard(src, s.pad, board);
        if (UI && UI.upgrade) UI.upgrade(root);
    }

    function unmount() {
        if (!shown) return;
        var s = shown;
        shown = null;
        K.closeContextMenu();
        K.dropMenuPress();
        if (s.editor) s.editor.close();
        if (s.list) s.list.close();
        if (s.root) closeLists(s.root);
        if (s.src) s.src.close();
        s.watch.close();
        if (s.root) s.root.remove();
        if (s.frame) s.frame.remove();
    }

    function mount(host, pad) {
        unmount();
        if (!pad || typeof pad !== "object") {
            frame(host);
            return;
        }
        shown = { host: host, pad: pad, watch: new Source(), src: null, root: null, frame: null, list: null, editor: null };
        shown.watch.watch(pad, "Macros", function () { if (shown) shown.watch.frame(draw); });
        draw();
    }

    watchIconPickers();
    global.BoxIconPicker = { open: openIconPicker };

    global.padforge = global.padforge || {};
    if (global.padforge.pad && global.padforge.pad.section) global.padforge.pad.section(5, { mount: mount, unmount: unmount });
})(window);
