// Devices, from PadForge's Views/DevicesPage.xaml with DevicesPage.xaml.cs
// (bb59658c8). Line numbers are DevicesPage.xaml's unless a file is named.
//
// The page, top to bottom (608-905): the title row (616-647), the filter
// row (655-733) and the body (739-905), where the list card and the panel
// scroll on their own while the page is wide and the body scrolls whole
// while it is narrow (DevicesPage.xaml.cs 79-167).
//
// The list card (761-892) holds the table's head, the line that says no
// row matches, the main list in its parts, the Not Connected and Hidden
// folds and the drag hint. The panel (895-3236) holds the hint for no
// pick, the selected device's cards and the card for several picked
// devices (3037-3234). The selected device's cards: who it is (908-1279),
// Test Inputs (1281-2357), whose readout draws a MIDI device's keys and
// controllers through midi-preview.js, SDL Mapping
// (2359-2502), whose dialog pages/devices-sdl.js shows, Settings
// (2504-2828) and Details (2830-3035).
//
// Where the state comes from: Root.Devices, PadForge's DevicesViewModel,
// with its rows (DeviceRowViewModel) in Devices. The box runs PadForge's
// filter and grouping and sends the three lists as views: MainView as its
// parts, { Name, ItemCount, Items }, in DeviceFilter's order with no part
// for no rows, and NotConnectedView and HiddenView as rows. The page
// writes Filter, Connection and SearchText, and asks the box for the
// pick (SetPicked), a removal (RemoveDevice, or RemoveDevices for several)
// and the two commands of the title row. From the selected device's card it asks the box to rumble the
// device (IdentifyDevice), runs the card's commands and opens Add a
// Controller. The SDL Mapping card reads the view model's SdlMapping,
// PadForge's SdlMappingCard, and asks the box for its Copy, Paste, Find
// and Guess, its two commands and the controller it reads for. Until the
// graph holds a DevicesViewModel the page shows its title alone.
//
// A row's drag onto a controller in the sidebar (xaml.cs 1159-1287) and
// the hint that tells of it (887-890) follow the shell: the hint shows
// and a drag starts while BoxShell.takesDeviceDrops says the sidebar
// takes the drop, which the box's OnSidebarCardDrop assigns
// (shell/shell.js, takeDeviceDrops). A controller's pill let go over a
// row assigns the row's device (MainWindow.xaml.cs 5444-5474), which the
// shell finds through BoxShell.deviceAt.
//
// The card leaves out its two warnings of a program running on the PC
// (1098-1109), and the game mod's line with Clear Mod Effects (1125-1131),
// which need a game there. NOTICES gives each reason.
(function () {
    "use strict";

    var S = window.BoxShell;
    var UI = window.BoxUI;
    var Icons = window.BoxIcons;

    function model() { return window.padforge && window.padforge.model; }

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var W = BoxWords({
        Common_Cancel: "Cancel",                                     // 63
        Common_Remove: "Remove",                                     // 66
        Common_Refresh: "Refresh",                                   // 70
        Common_Copy: "Copy",                                         // 71
        Common_More: "More",                                         // 79
        Common_Unassign: "Unassign",                                 // 7352
        Pad_UnassignConfirmTitle: "Unassign Device",                 // 7349
        Pad_UnassignConfirm_Format: "{0} will stop driving {1}, and its inputs will be taken out of this controller\u2019s mappings.", // 7350
        Search_WhereSeparator: ", ",                                 // 176
        Common_None: "None",                                         // 120
        Home_Offer_Use: "Use It",                                    // 366
        Pad_Battery_Low: "Low",                                      // 394
        Devices_IdentifyTooltip: "Rumbles this device so you can tell which one it is.", // 1050
        DeviceType_Gamepad: "Gamepad",                               // 1531
        DeviceType_Joystick: "Joystick",                             // 1532
        DeviceType_Wheel: "Wheel",                                   // 1533
        DeviceType_Mouse: "Mouse",                                   // 1537
        DeviceType_Keyboard: "Keyboard",                             // 1538
        Devices_Dossier: "Details",                                  // 1573
        Devices_BlissBoxPressure: "DualShock 2 Pressure",            // 1596
        Devices_Title: "Devices",                                    // 1754
        Devices_ConnectedCount_Format: "{0} connected",              // 1755
        Devices_SearchPlaceholder: "Search devices",                 // 1756
        Devices_Filter_All: "All",                                   // 1757
        Devices_Filter_Other: "Other",                               // 1758
        Devices_Group_Connected: "Connected",                        // 1759
        Devices_Group_NotConnected: "Not Connected",                 // 1760
        Devices_NoMatch: "No devices match.",                        // 1761
        Devices_UsedBy: "Used By",                                   // 1765
        Devices_UsedBy_New: "New Controller",                        // 1766
        Devices_SettingsCard: "Settings",                            // 1767
        Devices_ReadAsICade: "Read as iCade Controller",             // 1576
        Devices_ReadAsICadeTooltip: "For a pad in iCade mode, which pairs as a Bluetooth keyboard and types a letter for each press and each release. PadForge reads it as a controller, and its letters still reach the program in the foreground.", // 1577
        Devices_ReadAsKeyboard: "Read as Keyboard",                  // 1578
        Devices_UsioTekken: "Read as Tekken Sticks",                 // 1579
        Devices_UsioTaiko: "Read as Taiko Drums",                    // 1580
        Devices_UsioLayoutTooltip: "Taiko no Tatsujin and Tekken cabinets use this board under one ID, each with its own layout. The board opens again in the layout you pick.", // 1581
        Nfc_ManageButton: "Register / Manage NFC Tags",              // 4684
        Voice_ManageButton: "Manage Voice Macros",                   // 5550
        TwitchChat_ManageButton: "Manage Chat Commands",             // 6257
        MapKeyLights_ManageButton: "Map Key Lights",                 // 4777
        Devices_BlissBoxPlayer: "Player Number\u2026",              // 1584
        Devices_BlissBoxPlayerTooltip: "Sets this port\u2019s player number, 1 to 4. The adapter stores it and reconnects as that player.", // 1585
        Devices_DreamcastScreen: "Dreamcast Screen\u2026",           // 1586
        Devices_DreamcastScreenTooltip: "Sets what the Dreamcast pad\u2019s VMU shows: the adapter\u2019s own picture, the active profile\u2019s name, number or picture, the clock, the play time, or a picture you choose.", // 1587
        Devices_PakBackup: "Back Up Controller Pak\u2026",           // 1590
        Devices_PakBackupTooltip: "Saves the Controller Pak in this N64 controller to a 32 KB .mpk file, the format N64 emulators read.", // 1591
        Devices_PakRestore: "Restore Controller Pak\u2026",          // 1592
        Devices_PakRestoreTooltip: "Writes a 32 KB .mpk file to the Controller Pak in this N64 controller, replacing every save on it.", // 1593
        BlissBoxPak_FileFilter: "Controller Pak Files (*.mpk)|*.mpk|All Files (*.*)|*.*", // 1671
        Devices_FlydigiScreen: "Controller Screen\u2026",            // 1588
        Devices_FlydigiScreenTooltip: "Sends a picture to the controller\u2019s screen: a picture or GIF you choose, or the active profile\u2019s picture, name or number. The controller keeps it until the next one.", // 1589
        Devices_More_TestInputs: "Every axis, button and sensor",    // 1768
        Devices_More_ScriptNames: "Its controls by the names scripts use", // 1769
        Devices_ScriptId: "Script ID",                               // 7138
        Devices_Details_FoldHint: "IDs, path, capabilities, Force Raw Joystick Mode", // 1771
        Devices_Details_FoldHintShort: "IDs, path, capabilities",    // 1772
        Devices_CopyDetails: "Copy Details",                         // 1773
        Devices_Detail_Product: "Product",                           // 1774
        Devices_Detail_Type: "Type",                                 // 1775
        Devices_Detail_Capabilities: "Capabilities",                 // 1776
        Devices_Detail_Link: "Link",                                 // 1779
        Devices_Detail_Battery: "Battery",                           // 1780
        Devices_Detail_Path: "Path",                                 // 1781
        Devices_Detail_Serial: "Serial Number",                      // 1782
        Devices_Detail_AppGuid: "App GUID",                          // 1783
        Devices_Detail_SdlGuid: "SDL GUID",                          // 1784
        Devices_Detail_Firmware: "Firmware",                         // 1785
        Devices_Detail_Revision: "Revision",                         // 1786
        Devices_RemoveTooltip: "Remove this device and its settings", // 1849
        Devices_RemoveConfirmTitle: "Remove Device",                 // 1850
        Devices_RemoveConfirm_Format: "{0} will be removed from the device list and its saved settings forgotten.", // 1851
        Devices_DragAssignHint: "Drag a device onto a controller in the sidebar to assign it.", // 1852
        Devices_SubmitMapping: "Submit Device Mapping",              // 1853
        Devices_ToggleAssignment: "Assigns this device to this controller, or takes it off.", // 1854
        Devices_ForceRaw: "Force Raw Joystick Mode (Bypass Gamepad Remapping)", // 1855
        Devices_ForceRawTooltip: "Read raw HID indices instead of SDL\u2019s gamepad mapping. Use when SDL misidentifies button/axis layout.", // 1856
        Devices_RawInputState: "Test Inputs",                        // 1862
        Devices_EmptyHint: "Select a device to see its settings and test its inputs.", // 1863
        Devices_Axes: "Axes",                                        // 1864
        Devices_Buttons: "Buttons",                                  // 1865
        Devices_Keyboard: "Keyboard",                                // 1866
        Devices_AnalogKeys: "Key Depth",                             // 1867
        Devices_AnalogKeysHint: "Press a key to see how far down it goes.", // 1868
        Devices_Mouse: "Mouse",                                      // 1869
        Devices_DPadPOV: "D-Pad / POV",                              // 1870
        Preview_NoteOutputs: "Note Outputs",                         // 4017
        Preview_CCOutputs: "CC Outputs",                             // 4016
        Devices_POV: "POV ",                                         // 1871
        Devices_Gyroscope: "Gyroscope",                              // 1872
        Devices_Accelerometer: "Accelerometer",                      // 1873
        Pad_ResetSection_Format: "Reset {0}",                        // 2087
        Devices_AccelAux: "Aux Accelerometer",                       // 3170
        Devices_GyroAux: "Aux Gyroscope",                            // 3171
        Devices_MouseDpi: "Mouse DPI",                               // 3460
        Devices_MouseDpi_Tooltip: "The counts this mouse reports for each inch it moves, as its maker\u2019s software sets it.", // 3461
        Devices_MouseDpi_Note: "With the DPI set, Mouse Travel also shows its travel in centimeters. 0 means not set.", // 3462
        Devices_IdleDisconnect: "Idle Disconnect",                    // 1571
        Devices_IdleDisconnectNever: "0 means never",                // 1572
        Devices_IdleDisconnectTooltip: "Disconnects this Bluetooth controller after this many minutes without input, so it sleeps and saves battery. 0 turns it off. Never fires over USB.", // 1714
        Common_Min: "min",                                           // 122
        Devices_QuickCharge: "Disconnect Bluetooth When Plugged In over USB", // 1574
        Devices_QuickChargeTooltip: "Quick Charge. When this controller reports it is charging while connected over Bluetooth, the Bluetooth link is dropped so it charges without powering the radio. Any USB power source counts, including wall chargers. If you turn Bluetooth back on while the cable stays in, it is left alone until the next unplug.", // 1575
        Devices_NativeArrows: "Read Arrows One by One",              // 1594
        Devices_NativeArrowsTooltip: "Asks this PlayStation pad for its directions directly, so left and right, or up and down, register together on a dance mat from the first step. They arrive as the Up, Down, Left, and Right Arrow buttons, which firmware 3.34 also sends on its own once opposite directions have been pressed, and PadForge stops asking then. Until then the adapter skips most of its own reads of the pad.", // 1595
        Devices_GunCalibration: "Gun Calibration",                   // 1699
        Devices_GunCalibrate: "Calibrate",                           // 1700
        Pad_TestRumble: "Test Rumble",                               // 3697
        Btn_LeftTrigger: "Left Trigger",                             // 3815
        Btn_RightTrigger: "Right Trigger",                           // 3816
        Stick_LeftThumbstick: "Left Thumbstick",                     // 3817
        Stick_RightThumbstick: "Right Thumbstick",                   // 3818
        Pad_Shift_KindButton: "Button",                              // 4094
        Devices_Pair: "Pair a Controller",                           // 4613
        Nfc_Title: "NFC Tags",                                       // 4675
        Handheld_Title: "Hidden Buttons",                            // 4756
        Handheld_NoneLearned: "No buttons learned yet.",             // 4770
        Voice_Title: "Voice Macros",                                 // 5548
        Devices_FalconHandle: "Handle",                              // 6125
        Falcon_Calibrate: "Calibrate Reach",                         // 6210
        Falcon_Calibrate_Tooltip: "Measures how far the handle travels. Move it to every edge of its reach for the " +
            "four seconds the sweep runs. The forces rest meanwhile.", // 6211
        SdlMapping_Title: "SDL Mapping",                             // 6917
        SdlMapping_ReadAs: "Read as",                                // 6918
        SdlMapping_From: "From",                                     // 6919
        SdlMapping_Id: "ID",                                         // 6920
        SdlMapping_Gamepad_Format: "A gamepad, \u201C{0}\u201D",     // 6921
        SdlMapping_Copy: "Copy SDL Mapping",                         // 6934
        SdlMapping_CopyTip: "Puts the device\u2019s mapping on the clipboard as a row of the community database, under the device\u2019s ID with its checksum and version zeroed.", // 6935
        SdlMapping_Paste: "Paste SDL Mapping\u2026",                 // 6936
        SdlMapping_PasteTip: "Takes a row for this device, checks it, keeps it as yours and applies it at once.", // 6937
        SdlMapping_Find: "Find a Mapping\u2026",                     // 6938
        SdlMapping_FindTip: "Searches every row PadForge carries by name and applies the one you pick to this device, for a clone whose IDs differ.", // 6939
        SdlMapping_Guess: "Guess a Layout",                          // 6940
        SdlMapping_GuessTip: "Guesses a gamepad layout from the device\u2019s axes, buttons and hats, for a device no database knows. Check it in Test Inputs.", // 6941
        SdlMapping_RemoveMine: "Remove Mine",                        // 6942
        SdlMapping_RemoveMineNote: "Remove Mine puts back the row and the controller rows from before.", // 6943
        SdlMapping_MapAgain: "Map Again",                            // 6944
        SdlMapping_MapAgainTip: "Makes the device\u2019s rows on each controller it is on again from SDL\u2019s layout, as assigning it does.", // 6945
        SdlMapping_CommunityLink: "Community Database Page",         // 6946
        SdlMapping_Controller: "Controller",                         // 6949
        SdlMapping_Col_InputNow: "Its input now",                    // 6951
        SdlMapping_Col_RowSays: "SDL\u2019s row says",               // 6952
        SdlMapping_TheRow: "The row",                                // 6956
        Devices_HideFromList: "Hide from List",                      // 7272
        Devices_ShowInList: "Show in List",                          // 7273
        Devices_HideFromListTooltip: "Moves to the Hidden fold at the end of the list. A hidden device keeps working for its controllers, macros, scripts and recordings.", // 7274
        Devices_Group_Hidden: "Hidden",                              // 7275
        Devices_RemoveDevices: "Remove Devices",                     // 7276
        Devices_RemoveDevicesConfirm_Format: "{0} devices will be removed from the device list and their saved settings forgotten." // 7277
    });

    // The link marks (Resources/Shell.xaml 24 and 36-38), on the 24 grid.
    var LINK_MARKS = {
        Bluetooth: Icons.LINES.bluetooth,
        Usb: "M10.5 5.5 L12 3 L13.5 5.5 Z M12 5.5 V18.5 M10.75 19.5 a1.25 1.25 0 1 0 2.5 0 a1.25 1.25 0 1 0 -2.5 0 M12 15.5 L7 11.5 V9.5 M6.25 8.25 a0.75 0.75 0 1 0 1.5 0 a0.75 0.75 0 1 0 -1.5 0 M12 12.5 L17 9 V7.5 M16.25 5.75 h1.5 v1.5 h-1.5 z",
        I2c: "M6 2.5 h12 a2.5 2.5 0 0 1 2.5 2.5 v14 a2.5 2.5 0 0 1 -2.5 2.5 h-12 a2.5 2.5 0 0 1 -2.5 -2.5 v-14 a2.5 2.5 0 0 1 2.5 -2.5 z M7.5 6.5 v8.5 M10.3 6.7 a1.2 1.2 0 1 1 2 1.1 l-2 1.8 h2.6 M17 6.5 h-3 v8.5 h3 M7.5 18.3 h9",
        Ps2: "M3 12 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M10.75 3.2 v1.6 h2.5 v-1.6 M10.75 7.5 h2.5 v5.5 h-2.5 z M7.75 8.5 h0.01 M16.25 8.5 h0.01 M6.75 12.5 h0.01 M17.25 12.5 h0.01 M9.5 16.5 h0.01 M14.5 16.5 h0.01"
    };

    // The community database's page on making a row
    // (ControllerDatabaseController.Devices.cs 118), which Community
    // Database Page opens (DevicesPage.xaml.cs 979-986).
    var SDL_COMMUNITY_PAGE = "https://github.com/mdqinc/SDL_GameControllerDB#create-new-mappings";

    // The rumble section's line (SectionRumbleGeometry, Resources/Shell.xaml
    // 44), on the 24 grid.
    var RUMBLE_LINE = "M10 5 h4 a2 2 0 0 1 2 2 v10 a2 2 0 0 1 -2 2 h-4 a2 2 0 0 1 -2 -2 v-10 a2 2 0 0 1 2 -2 z M4.5 9 v6 M2 10.5 v3 M19.5 9 v6 M22 10.5 v3";

    // A slot badge's type (VirtualControllerType), sent by its name, and
    // the shell's key for its icon. A number is the enum's value.
    var TYPE_KEYS = { Xbox: "xbox", PlayStation: "playstation", Extended: "extended", Midi: "midi",
        KeyboardMouse: "keyboardmouse", Nintendo: "nintendo", Vr: "vr" };
    var TYPE_ORDER = ["Xbox", "PlayStation", "Extended", "Midi", "KeyboardMouse", "Nintendo", "Vr"];

    function typeKey(vc) {
        if (typeof vc === "number") vc = TYPE_ORDER[vc];
        return Object.prototype.hasOwnProperty.call(TYPE_KEYS, vc) ? TYPE_KEYS[vc] : null;
    }

    // A part's name (DeviceGroup, 510-553): the word of its kind, and Other
    // for any part the triggers do not name.
    var GROUP_WORDS = { Gamepad: W.DeviceType_Gamepad, Joystick: W.DeviceType_Joystick, Wheel: W.DeviceType_Wheel,
        Keyboard: W.DeviceType_Keyboard, Mouse: W.DeviceType_Mouse };

    // The Show segments (667-713) and the connection segments (716-732),
    // by their Tags.
    var FILTERS = [["All", W.Devices_Filter_All], ["Gamepad", W.DeviceType_Gamepad], ["Joystick", W.DeviceType_Joystick],
        ["Wheel", W.DeviceType_Wheel], ["Keyboard", W.DeviceType_Keyboard], ["Mouse", W.DeviceType_Mouse],
        ["Other", W.Devices_Filter_Other]];
    var CONNECTIONS = [["All", W.Devices_Filter_All], ["Connected", W.Devices_Group_Connected],
        ["NotConnected", W.Devices_Group_NotConnected]];

    // The layout (DevicesPage.xaml.cs 79-114).
    var PAGE_SIDE = 36, LIST_MIN = 520, BODY_GAP = 16, PANEL_WIDTH = 372, TABLE_MIN = 696;
    function isStacked(pageWidth) { return pageWidth - 2 * PAGE_SIDE < LIST_MIN + BODY_GAP + PANEL_WIDTH; }
    function searchWidth(rowWidth, segmentWidth) {
        return rowWidth >= 220 + 16 + segmentWidth ? Math.min(320, rowWidth - 16 - segmentWidth) : Math.min(320, Math.max(0, rowWidth));
    }
    function segmentsWidth(rowWidth, showWidth, connectionWidth) {
        return rowWidth >= 220 + 16 + showWidth + 16 + connectionWidth ? showWidth + 16 + connectionWidth : showWidth;
    }
    function isWide(listWidth) { return listWidth >= TABLE_MIN; }

    // How long after the last letter the search box shows the box's words
    // again, as pages/pad-mappings.js does.
    var SETTLE_MS = 400;
    // How far a held press moves before Windows calls it a drag
    // (SystemParameters.MinimumHorizontalDragDistance and its vertical
    // twin, 4 at every scale).
    var DRAG_DISTANCE = 4;
    // The drag's two formats (xaml.cs 1238-1242), lowercased, as a browser
    // keeps a drag's types: the first device's Guid, and every device's.
    var DEVICE_GUID = "deviceinstanceguid", DEVICE_GUIDS = "deviceinstanceguids";
    // The drag card stands below and to the right of the pointer, clear of
    // its arrow (DeviceDragCard.cs 42-43).
    var CARD_X = 14, CARD_Y = 12;
    // A clear image of one pixel. PadForge gives Windows no drag image
    // (xaml.cs 1249-1271), so the card alone follows the pointer, and
    // this takes the place of the browser's own picture of the row.
    var BLANK_GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    var blank = null;

    // The three lists in the order they stand (xaml.cs 197-199).
    var LISTS = ["main", "nc", "hidden"];

    // The Halo behind a row's tile (466-476): a light around the tile's
    // rounded edge, its strength at the edge falling with the square of the
    // distance to its reach, in nine stops (Controls/Halo.cs 296-336), drawn
    // as four sides and four corners outside the tile (339-412). The tile
    // is 36 square, the Halo's corner 11, its reach 19.5 and its strength
    // 0.2. The light is the look's EmberColor (Halo.cs 151), so the picture
    // is made again in it whenever a look is put on (shell/look.js). The
    // pieces' shared edges are put on whole pixels, as Halo.cs's guideline
    // set puts them.
    var halos = {};
    function emberColor() {
        return getComputedStyle(document.documentElement).getPropertyValue("--EmberColor").trim() || "#FF6B2C";
    }
    function halo(color) {
        if (!halos[color]) halos[color] = haloPicture(color);
        return halos[color];
    }
    function haloPicture(color) {
        var w = 36, corner = 11, reach = 19.5, strength = 0.2, steps = 8;
        var radius = corner + reach;
        function stops(start) {
            var out = [];
            function stop(offset, alpha) {
                out.push('<stop offset="' + offset + '" stop-color="' + color + '" stop-opacity="' + (Math.round(Math.min(Math.max(alpha, 0), 1) * 255) / 255) + '"/>');
            }
            if (start > 0) stop(0, strength);
            for (var i = 0; i <= steps; i++) {
                var t = i / steps;
                stop(start + (1 - start) * t, strength * (1 - t) * (1 - t));
            }
            return out.join("");
        }
        var side = stops(0), round = stops(corner / radius);
        var defs = [], parts = [];
        function sideBrush(id, x1, y1, x2, y2) {
            defs.push('<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '">' + side + "</linearGradient>");
        }
        function cornerBrush(id, cx, cy) {
            defs.push('<radialGradient id="' + id + '" gradientUnits="userSpaceOnUse" cx="' + cx + '" cy="' + cy + '" fx="' + cx + '" fy="' + cy + '" r="' + radius + '">' + round + "</radialGradient>");
        }
        function piece(id, x, y, pw, ph) {
            parts.push('<rect x="' + x + '" y="' + y + '" width="' + pw + '" height="' + ph + '" fill="url(#' + id + ')" shape-rendering="crispEdges"/>');
        }
        sideBrush("t", 0, 0, 0, -reach); piece("t", corner, -reach, w - 2 * corner, reach);
        sideBrush("b", 0, w, 0, w + reach); piece("b", corner, w, w - 2 * corner, reach);
        sideBrush("l", 0, 0, -reach, 0); piece("l", -reach, corner, reach, w - 2 * corner);
        sideBrush("r", w, 0, w + reach, 0); piece("r", w, corner, reach, w - 2 * corner);
        cornerBrush("tl", corner, corner); piece("tl", -reach, -reach, radius, radius);
        cornerBrush("tr", w - corner, corner); piece("tr", w - corner, -reach, radius, radius);
        cornerBrush("bl", corner, w - corner); piece("bl", -reach, w - corner, radius, radius);
        cornerBrush("br", w - corner, w - corner); piece("br", w - corner, w - corner, radius, radius);
        var all = -reach, span = w + 2 * reach;
        var outside = "M" + all + "," + all + "h" + span + "v" + span + "h" + (-span) + "Z"
            + "M" + corner + ",0H" + (w - corner) + "A" + corner + "," + corner + " 0 0 1 " + w + "," + corner
            + "V" + (w - corner) + "A" + corner + "," + corner + " 0 0 1 " + (w - corner) + "," + w
            + "H" + corner + "A" + corner + "," + corner + " 0 0 1 0," + (w - corner)
            + "V" + corner + "A" + corner + "," + corner + " 0 0 1 " + corner + ",0Z";
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + span + '" height="' + span + '" viewBox="' + all + " " + all + " " + span + " " + span + '">'
            + "<defs>" + defs.join("") + '<clipPath id="c"><path clip-rule="evenodd" d="' + outside + '"/></clipPath></defs>'
            + '<g clip-path="url(#c)">' + parts.join("") + "</g></svg>";
        return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
    }

    // The view's own state, kept while another page shows, as PadForge
    // keeps the page for the window's life (MainWindow.xaml 456): where the
    // three scrollers stood, each list's anchor and active row, by the
    // row's InstanceGuid, and the picture the stage holds, PadForge's
    // SelectedPicture (DevicesViewModel.Board.cs 70), or null for none.
    var view = { scroll: { list: 0, panel: 0, body: 0, page: 0 }, anchor: {}, active: {}, picture: null };
    // The page's parts while it shows, with what to undo when it leaves.
    var mounted = null;

    function str(v) { return typeof v === "string" ? v : v == null ? "" : String(v); }
    function arr(v) { return Array.isArray(v) ? v : []; }
    function hasCommand(obj, name) { return !!obj && Array.isArray(obj.$commands) && obj.$commands.indexOf(name) >= 0; }
    // Sets an element's words only when they change.
    function setText(el, s) { if (el.textContent !== s) el.textContent = s; }

    function listen(m, el, type, fn, options) {
        el.addEventListener(type, fn, options);
        m.undo.push(function () { el.removeEventListener(type, fn, options); });
    }

    // -- The title row (616-647) --

    // HeaderRow, a FlexLinePanel 36 from the sides and 26 from the top with
    // 16 between its parts and 12 between its lines: the title over the
    // count, basis 200 and the rest of the line, then Pair a Controller and
    // Refresh, all at the line's foot.
    function headRow(m) {
        var row = S.h("div", "dv-headrow");
        var titles = S.h("div", "dv-titles");
        titles.appendChild(S.h("h1", "page-title", W.Devices_Title));
        m.count = S.h("div", "dv-small dv-count");
        titles.appendChild(m.count);
        row.appendChild(titles);

        // PairButton (633-641): a WPF-UI Button 36 tall at least with 14 at
        // its sides and corners 8, the Bluetooth symbol at 16 before its
        // words.
        m.pair = S.h("button", "ui-button dv-pair");
        m.pair.type = "button";
        m.pair.appendChild(UI.symbol("Bluetooth24", 16));
        m.pair.appendChild(S.h("span", null, W.Devices_Pair));
        listen(m, m.pair, "click", function () { if (m.vm) model().invoke(m.vm, "PairCommand"); });
        row.appendChild(m.pair);

        // RefreshButton (642-646): 38 wide and 36 tall at least, 10 at its
        // sides, corners 8, the clockwise arrow at 16, Refresh as its
        // tooltip.
        m.refresh = S.h("button", "ui-button dv-refresh");
        m.refresh.type = "button";
        m.refresh.title = W.Common_Refresh;
        m.refresh.setAttribute("aria-label", W.Common_Refresh);
        m.refresh.appendChild(UI.symbol("ArrowClockwise24", 16));
        listen(m, m.refresh, "click", function () { if (m.vm) model().invoke(m.vm, "RefreshCommand"); });
        row.appendChild(m.refresh);
        return row;
    }

    // -- The filter row (655-733) --

    // DeviceSearchBox (657-672): WPF-UI's TextBox (wpfui
    // Controls/TextBox/TextBox.xaml 123-280 at 153baade, PadForge's
    // implicit style over it, App.xaml 1620-1623) with the search line at
    // 14 as its icon, 36 tall at least, 10 inside at its sides, corners 8.
    // The icon stands 10 in, the text's column 10 after it, the
    // placeholder 1 into the column and the text 2 into it, where WPF's
    // text view stands it (TextBoxView.cs 35-36). The clear button stands 4
    // from the end while the box has the focus and text (TextBox.cs
    // 207-244). The accent line lies over the box's foot.
    function searchBox(m) {
        var box = S.h("div", "dv-search");
        var icon = UI.strokeIcon(Icons.LINES.search, 14, 2);
        icon.classList.add("dv-search-icon");
        box.appendChild(icon);
        var slot = S.h("div", "dv-search-slot");
        var hint = S.h("span", "dv-search-hint", W.Devices_SearchPlaceholder);
        hint.setAttribute("aria-hidden", "true");
        var input = S.h("input", "dv-search-input");
        input.type = "text";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.setAttribute("aria-label", W.Devices_SearchPlaceholder);
        slot.appendChild(hint);
        slot.appendChild(input);
        box.appendChild(slot);
        var clear = S.h("button", "dv-search-clear");
        clear.type = "button";
        clear.tabIndex = -1;
        clear.hidden = true;
        clear.setAttribute("aria-hidden", "true");
        clear.appendChild(UI.symbol("Dismiss24", 14));
        box.appendChild(clear);
        box.appendChild(S.h("span", "dv-search-accent"));
        m.search = { box: box, input: input, hint: hint, clear: clear, timer: 0 };

        // The text goes to SearchText as each letter lands (Mode=TwoWay,
        // UpdateSourceTrigger=PropertyChanged, 662). While the box has the
        // focus it keeps what was typed, and a moment after the last
        // letter, or when it lets the focus go, it shows the box's words
        // again, as a binding reads its source back (pages/pad-mappings.js,
        // readSearchLater).
        function typed() {
            if (m.vm) model().set(m.vm, "SearchText", input.value);
            showHint(m);
            syncClear(m);
            readLater(m);
        }
        listen(m, input, "input", typed);
        listen(m, input, "focus", function () {
            box.classList.add("focused");
            input.classList.toggle("kb", m.keys);
            syncClear(m);
            // OnGotFocus (TextBox.cs 207-214): the caret goes to the end. A
            // browser selects the whole text on a keyboard focus after the
            // focus event, so the caret is put back a moment later.
            if (m.keys) {
                window.clearTimeout(m.search.caret);
                m.search.caret = window.setTimeout(function () {
                    m.search.caret = 0;
                    if (mounted === m && document.activeElement === input) input.setSelectionRange(input.value.length, input.value.length);
                }, 0);
            }
        });
        listen(m, input, "blur", function () {
            box.classList.remove("focused");
            input.classList.remove("kb");
            syncClear(m);
            syncSearch(m, false);
        });
        // The clear button (TextBox.xaml 175-204) empties the box and keeps
        // the focus in it.
        listen(m, clear, "mousedown", function (e) { e.preventDefault(); });
        listen(m, clear, "click", function () {
            input.value = "";
            typed();
            input.focus();
        });
        return box;
    }

    function showHint(m) { m.search.hint.hidden = m.search.input.value !== ""; }

    function syncClear(m) {
        var s = m.search;
        s.clear.hidden = !(document.activeElement === s.input && s.input.value !== "");
    }

    function readLater(m) {
        window.clearTimeout(m.search.timer);
        m.search.timer = window.setTimeout(function () {
            m.search.timer = 0;
            if (mounted === m) syncSearch(m, true);
        }, SETTLE_MS);
    }

    function syncSearch(m, settled) {
        var s = m.search, words = m.vm ? str(m.vm.SearchText) : "";
        if (s.input.value === words) return;
        if (!settled && document.activeElement === s.input) return;
        s.input.value = words;
        showHint(m);
        syncClear(m);
    }

    // A segment track (SegmentTrack and SegmentRadio, ControllerIcons.xaml
    // 391-430): a radio for each Tag. Checking one writes the view model's
    // property (Filter_Checked and Connection_Checked, xaml.cs 172-188). A
    // checked radio raises no Checked again. The track has no name of its
    // own (673 and 714).
    function segments(m, choices, prop) {
        var track = S.h("div", "segment-track dv-segments");
        track.setAttribute("role", "radiogroup");
        var buttons = {};
        choices.forEach(function (c) {
            var b = S.h("button", "segment", c[1]);
            b.type = "button";
            b.setAttribute("role", "radio");
            b.setAttribute("aria-checked", "false");
            listen(m, b, "click", function () {
                if (!m.vm || b.getAttribute("aria-checked") === "true") return;
                model().set(m.vm, prop, c[0]);
            });
            buttons[c[0]] = b;
            track.appendChild(b);
        });
        return { el: track, buttons: buttons };
    }

    function filterRow(m) {
        var row = S.h("div", "dv-filters");
        row.appendChild(searchBox(m));
        m.show = segments(m, FILTERS, "Filter");
        m.conn = segments(m, CONNECTIONS, "Connection");
        row.appendChild(m.show.el);
        row.appendChild(m.conn.el);
        return row;
    }

    // -- The list card (761-892) --

    // ListHead (773-832): the main list's name over the names, then Link
    // and Battery while a row has one and the table is wide, then Used By.
    // The X's column has no name.
    function tableHead(m) {
        var head = S.h("div", "dv-thead");
        head.setAttribute("aria-hidden", "true");
        m.mainHeading = S.h("div", "dv-label dv-label-name", W.Devices_Group_Connected);
        m.linkLabel = S.h("div", "dv-label dv-label-link", W.Devices_Detail_Link);
        m.batteryLabel = S.h("div", "dv-label dv-label-battery", W.Devices_Detail_Battery);
        head.appendChild(m.mainHeading);
        head.appendChild(m.linkLabel);
        head.appendChild(m.batteryLabel);
        head.appendChild(S.h("div", "dv-label dv-label-usedby", W.Devices_UsedBy));
        return head;
    }

    // A list (DeviceList, 577-601): its rows only, picked several at a
    // time with Ctrl and Shift.
    function listEl(m, key, name) {
        var el = S.h("div", "dv-list");
        el.setAttribute("role", "listbox");
        el.setAttribute("aria-multiselectable", "true");
        if (name) el.setAttribute("aria-label", name);
        el.boxList = key;
        // Home, End, Page Up, Page Down and the text search are the shared
        // list's (controls/controls.js, listKeys). The list has no scroll
        // view of its own (579-585), so a page is the whole list. The search
        // reads the row's ToString, its device's name and then its status in
        // brackets (DeviceRowViewModel.cs, ToString).
        UI.listKeys(el, {
            whole: true,
            on: function () { return !!m.vm; },
            rows: function () { return m.order[key].map(function (r) { return m.rows.get(r.$id).el; }); },
            words: function (i) { return str(m.order[key][i].DeviceName) + " [" + str(m.order[key][i].StatusText) + "]"; },
            go: function (i, e) {
                var row = m.order[key][i];
                focusRow(m, row);
                keyboardPick(m, key, row, modsOf(e));
            }
        });
        return el;
    }

    // A fold (854-886): a FoldCard whose line is the board's 52, its
    // chevron under the rows' tiles and its title under their names. Its
    // rows take back the fold's padding (the ListBox's margin, -20,0,-12,-12,
    // cancels ExpandSite's 20,0,12,12), and a hairline lies over its top.
    function fold(m, key, stateKey, header) {
        var wrap = S.h("div", "dv-fold-wrap");
        wrap.hidden = true;
        var part = S.h("div", "dv-fold");
        part.setAttribute("data-ui", "FoldCard");
        part.setAttribute("data-state-key", stateKey);
        part.setAttribute("data-header", header);
        part.setAttribute("data-hint", "");
        var list = listEl(m, key, header);
        part.appendChild(list);
        wrap.appendChild(part);
        wrap.appendChild(S.h("div", "dv-fold-hairline"));
        return { wrap: wrap, part: part, list: list };
    }

    function listCard(m) {
        var card = S.h("div", "card-border dv-card");
        card.appendChild(tableHead(m));
        // NoMatchLine (833-836).
        m.noMatch = S.h("div", "dv-small dv-nomatch", W.Devices_NoMatch);
        m.noMatch.hidden = true;
        card.appendChild(m.noMatch);
        // MainList (840-847), named by the main heading.
        m.lists = {};
        m.lists.main = { key: "main", el: listEl(m, "main", null) };
        card.appendChild(m.lists.main.el);
        var nc = fold(m, "nc", "Devices.NotConnected", W.Devices_Group_NotConnected);
        var hid = fold(m, "hidden", "Devices.Hidden", W.Devices_Group_Hidden);
        m.lists.nc = { key: "nc", el: nc.list, fold: nc };
        m.lists.hidden = { key: "hidden", el: hid.list, fold: hid };
        card.appendChild(nc.wrap);
        card.appendChild(hid.wrap);
        // The drag hint (887-890): its words in a Border, while a drag can
        // land.
        m.dragHint = S.h("div", "dv-draghint");
        m.dragHint.appendChild(S.h("div", "dv-small", W.Devices_DragAssignHint));
        m.dragHint.hidden = !m.drops;
        card.appendChild(m.dragHint);
        return card;
    }

    // -- A row (DeviceRowContainer 202-243, DeviceRowTemplate 336-505) --

    // DeviceLinkFact (248-269): the link's mark at 15 on a stroke of 2 in
    // the tertiary color, then its word 7 after it, 13 in the secondary.
    function linkFact() {
        var f = S.h("span", "dv-fact dv-linkfact");
        f.markRoom = S.h("span", "dv-mark");
        f.word = S.h("span", "dv-linkword");
        f.appendChild(f.markRoom);
        f.appendChild(f.word);
        f.d = null;
        return f;
    }

    function drawLinkFact(f, row) {
        var d = Object.prototype.hasOwnProperty.call(LINK_MARKS, row.Link) ? LINK_MARKS[row.Link] : null;
        if (f.d !== d) {
            f.d = d;
            f.markRoom.textContent = "";
            if (d) f.markRoom.appendChild(UI.strokeIcon(d, 15, 2));
        }
        f.word.textContent = str(row.LinkText);
    }

    // DeviceBatteryFact (273-295): the meter, the percentage 7 after it in
    // tabular figures, cold or gold while low, then Low 7 after it.
    function batteryFact() {
        var f = S.h("span", "dv-fact dv-batteryfact");
        f.meter = S.h("span");
        f.meter.setAttribute("data-ui", "BatteryMeter");
        f.text = S.h("span", "dv-batterytext");
        f.low = S.h("span", "dv-batterylow", W.Pad_Battery_Low);
        f.appendChild(f.meter);
        f.appendChild(f.text);
        f.appendChild(f.low);
        UI.upgrade(f);
        return f;
    }

    function drawBatteryFact(f, row) {
        var percent = typeof row.BatteryPercent === "number" ? String(row.BatteryPercent) : "-1";
        var charging = row.BatteryCharging === true ? "true" : "false";
        var low = row.BatteryLow === true ? "true" : "false";
        if (f.meter.getAttribute("data-percent") !== percent || f.meter.getAttribute("data-charging") !== charging
            || f.meter.getAttribute("data-low") !== low) {
            f.meter.setAttribute("data-percent", percent);
            f.meter.setAttribute("data-charging", charging);
            f.meter.setAttribute("data-low", low);
            UI.refresh(f.meter);
        }
        f.text.textContent = str(row.BatteryText);
        f.text.classList.toggle("low", row.BatteryLow === true);
        f.low.hidden = row.BatteryLow !== true;
    }

    function makeRow(m, row) {
        var v = { row: row, key: null, pillsKey: null, glyphKey: null };
        var el = v.el = S.h("div", "dv-row");
        el.setAttribute("role", "option");
        el.tabIndex = -1;
        el.draggable = m.drops;
        el.boxRowView = v;
        el.appendChild(S.h("span", "dv-ring"));

        // The tile (466-481) on its Halo, the kind's icon at 18.
        var tileCell = S.h("div", "dv-tilecell");
        tileCell.appendChild(S.h("span", "dv-halo"));
        v.tile = S.h("span", "dv-tile");
        v.glyph = UI.kindIcon(null, null, 18);
        v.tile.appendChild(v.glyph);
        tileCell.appendChild(v.tile);
        el.appendChild(tileCell);

        // NameAndType (485-500).
        v.nameCell = S.h("div", "dv-namecell");
        v.name = S.h("div", "dv-name");
        var typeLine = S.h("div", "dv-typeline");
        v.type = S.h("span", "dv-small dv-type");
        typeLine.appendChild(v.type);
        var facts = S.h("span", "dv-facts");
        v.factLink = linkFact();
        v.factBattery = batteryFact();
        facts.appendChild(v.factLink);
        facts.appendChild(v.factBattery);
        typeLine.appendChild(facts);
        v.nameCell.appendChild(v.name);
        v.nameCell.appendChild(typeLine);
        el.appendChild(v.nameCell);

        // LinkCell and BatteryCell (502-508).
        v.linkCell = S.h("div", "dv-linkcell");
        v.cellLink = linkFact();
        v.linkCell.appendChild(v.cellLink);
        el.appendChild(v.linkCell);
        v.batteryCell = S.h("div", "dv-batterycell");
        v.cellBattery = batteryFact();
        v.batteryCell.appendChild(v.cellBattery);
        el.appendChild(v.batteryCell);

        // Used By (509-577): the pills, or Use It.
        var usedBy = v.usedBy = S.h("div", "dv-usedby");
        v.pills = S.h("div", "dv-pills");
        usedBy.appendChild(v.pills);
        v.use = S.h("button", "ui-button ember-outline dv-use", W.Home_Offer_Use);
        v.use.type = "button";
        v.use.tabIndex = -1;
        usedBy.appendChild(v.use);
        el.appendChild(usedBy);

        // RowRemoveButton (580-586): the X, named for a screen reader.
        v.x = S.h("button", "ui-button card-close dv-x");
        v.x.type = "button";
        v.x.tabIndex = -1;
        v.x.title = W.Devices_RemoveTooltip;
        v.x.setAttribute("aria-label", W.Devices_RemoveTooltip);
        v.x.appendChild(Icons.line("close", 14, 1.8));
        el.appendChild(v.x);

        // The row's name for a screen reader, its line as the help text and
        // the controllers that use it as its status (203-205).
        v.line = S.h("span", null);
        v.line.id = "dv-line-" + row.$id;
        v.line.hidden = true;
        v.status = S.h("span", null);
        v.status.id = "dv-status-" + row.$id;
        v.status.hidden = true;
        el.appendChild(v.line);
        el.appendChild(v.status);
        el.setAttribute("aria-describedby", v.line.id + " " + v.status.id);
        return v;
    }

    // A pill for each controller that uses the device (522-550): the type's
    // icon in 13 square, the label 6 after it, 12 SemiBold.
    function drawPills(v) {
        var badges = arr(v.row.SlotBadges).filter(function (b) { return b && typeof b === "object"; });
        var key = badges.map(function (b) { return [b.$id, b.VcType, b.Label].join(":"); }).join("|");
        if (key === v.pillsKey) return false;
        v.pillsKey = key;
        v.pills.textContent = "";
        v.pills.style.width = "";
        badges.forEach(function (b) {
            var pill = S.h("span", "dv-pill");
            var icon = S.h("span", "dv-pillicon");
            var k = typeKey(b.VcType);
            if (k) icon.appendChild(Icons.type(k, 13));
            icon.classList.toggle("fills", !b.TypeGlyph);
            pill.appendChild(icon);
            pill.appendChild(S.h("span", "dv-pilllabel", str(b.Label)));
            v.pills.appendChild(pill);
        });
        return true;
    }

    // The pills' WrapPanel is as wide as its widest line (WrapPanel's
    // MeasureOverride), within the ItemsControl's 260 at most.
    function fitPills(v) {
        var pills = v.pills;
        var kids = pills.children;
        for (var k = 0; k < kids.length; k++) fitWidth(kids[k].lastChild, 6);
        pills.style.width = "";
        if (kids.length < 2 || kids[0].offsetTop === kids[kids.length - 1].offsetTop) return;
        var widest = 0, start = pills.getBoundingClientRect().left;
        for (var i = 0; i < kids.length; i++) {
            var r = kids[i].getBoundingClientRect();
            widest = Math.max(widest, r.right + parseFloat(getComputedStyle(kids[i]).marginRight) - start);
        }
        pills.style.width = widest + "px";
    }

    // The Used By cell stands in the middle of the row (399), and WPF
    // rounds its place to the device pixel, a half to the even one
    // (FrameworkElement.cs 4747-4770 in dotnet/wpf 3cff265). A line of
    // pills, 45 device pixels at 1.5 in a row of 94, stands 24 under the
    // row's top, where Chrome would set it at 24.5.
    function fitUsedBy(v) {
        var cell = v.usedBy, px = window.devicePixelRatio || 1;
        cell.style.alignSelf = "";
        cell.style.marginTop = "";
        if (!cell.getClientRects().length) return;
        var edge = parseFloat(getComputedStyle(v.el).borderTopWidth) || 0;
        var row = roundEven((v.el.getBoundingClientRect().height - edge) * px) / px;
        var ink = roundEven(cell.getBoundingClientRect().height * px) / px;
        var top = roundEven((row - ink) * 0.5 * px) / px;
        cell.style.alignSelf = "start";
        cell.style.marginTop = Math.max(0, top + 0.0001) + "px";
    }

    function drawRow(m, v) {
        var r = v.row, el = v.el, vm = m.vm;
        el.classList.toggle("offline", r.IsOnline !== true);
        el.classList.toggle("sending", r.IsSending === true);
        el.setAttribute("aria-label", str(r.DeviceName));
        v.line.textContent = str(r.RowLine);
        v.status.textContent = str(r.RowStatus);
        var glyphKey = str(r.KindGlyph) + "|" + str(r.DeviceTypeKey);
        if (glyphKey !== v.glyphKey) {
            v.glyphKey = glyphKey;
            if (r.KindGlyph) v.glyph.setAttribute("data-glyph", r.KindGlyph);
            else v.glyph.removeAttribute("data-glyph");
            if (r.DeviceTypeKey) v.glyph.setAttribute("data-kind", r.DeviceTypeKey);
            else v.glyph.removeAttribute("data-kind");
            UI.refresh(v.glyph);
        }
        v.name.textContent = str(r.DeviceName);
        v.name.title = str(r.DeviceName);
        v.type.textContent = str(r.DeviceType);
        // The name runs on into the columns the row has nothing in (608-614).
        v.nameCell.style.gridColumnEnd = "span " + (r.HasLinkOrBattery !== true ? 3 : r.HasLink !== true ? 2 : 1);
        v.linkCell.hidden = r.HasLink !== true;
        v.factLink.hidden = r.HasLink !== true;
        drawLinkFact(v.cellLink, r);
        drawLinkFact(v.factLink, r);
        v.batteryCell.hidden = r.HasBattery !== true;
        v.factBattery.hidden = r.HasBattery !== true;
        drawBatteryFact(v.cellBattery, r);
        drawBatteryFact(v.factBattery, r);
        var unused = r.IsAssigned !== true;
        if (v.pills.hidden !== unused) {
            v.pills.hidden = unused;
            m.fit.add(v);
        }
        if (drawPills(v)) m.fit.add(v);
        // Use It (548-566): a connected game controller nothing uses, while
        // a slot is free.
        var noUse = !(r.OffersUse === true && !!vm && vm.CanAddController === true);
        if (v.use.hidden !== noUse) {
            v.use.hidden = noUse;
            m.fit.add(v);
        }
    }

    // -- A part of the main list (DeviceGroup, 510-553) --

    function makeGroup(name) {
        var g = { name: name, el: S.h("div", "dv-group") };
        g.el.setAttribute("role", "group");
        var head = S.h("div", "dv-grouphead");
        head.setAttribute("aria-hidden", "true");
        var word = Object.prototype.hasOwnProperty.call(GROUP_WORDS, name) ? GROUP_WORDS[name] : W.Devices_Filter_Other;
        g.el.setAttribute("aria-label", word);
        head.appendChild(S.h("span", "dv-groupname", word));
        g.count = S.h("span", "dv-groupcount");
        head.appendChild(g.count);
        g.el.appendChild(head);
        return g;
    }

    // Puts the children in parent in this order, moving only the ones out
    // of place, and takes out the rest after them.
    function arrange(parent, children, keepFirst) {
        var cur = parent.firstChild;
        for (var k = 0; k < keepFirst && cur; k++) cur = cur.nextSibling;
        children.forEach(function (n) {
            if (n === cur) { cur = cur.nextSibling; return; }
            parent.insertBefore(n, cur);
        });
        while (cur) {
            var next = cur.nextSibling;
            parent.removeChild(cur);
            cur = next;
        }
    }

    // -- Drawing --

    function rowView(m, row) {
        var v = m.rows.get(row.$id);
        if (!v || v.row !== row) {
            v = makeRow(m, row);
            m.rows.set(row.$id, v);
            m.dirtyRows.add(v);
        }
        return v;
    }

    // The three lists from the views the box sent. A row the views no
    // longer hold leaves the page.
    function drawLists(m) {
        var vm = m.vm, seen = new Set();
        var focused = document.activeElement;
        m.order = { main: [], nc: [], hidden: [] };
        m.where = new Map();
        var groups = arr(vm.MainView).filter(function (g) { return g && typeof g === "object"; });
        var groupEls = groups.map(function (g) {
            var gv = m.groups.get(g.Name) || makeGroup(g.Name);
            m.groups.set(g.Name, gv);
            gv.count.textContent = typeof g.ItemCount === "number" ? String(g.ItemCount) : "";
            var rowEls = arr(g.Items).filter(function (r) { return r && typeof r === "object"; }).map(function (r) {
                var v = rowView(m, r);
                seen.add(r.$id);
                m.order.main.push(r);
                m.where.set(r.$id, "main");
                return v.el;
            });
            arrange(gv.el, rowEls, 1);
            return gv.el;
        });
        arrange(m.lists.main.el, groupEls, 0);
        m.groups.forEach(function (gv, name) {
            if (!groups.some(function (g) { return g.Name === name; })) m.groups.delete(name);
        });
        [["nc", vm.NotConnectedView], ["hidden", vm.HiddenView]].forEach(function (p) {
            var els = arr(p[1]).filter(function (r) { return r && typeof r === "object"; }).map(function (r) {
                var v = rowView(m, r);
                seen.add(r.$id);
                m.order[p[0]].push(r);
                m.where.set(r.$id, p[0]);
                return v.el;
            });
            arrange(m.lists[p[0]].el, els, 0);
        });
        m.rows.forEach(function (v, id) {
            if (!seen.has(id)) {
                m.rows.delete(id);
                m.dirtyRows.delete(v);
            }
        });
        LISTS.forEach(function (k) {
            m.order[k].forEach(function (r) { m.rows.get(r.$id).key = k; });
        });
        // A row that moved while it had the focus takes it back.
        if (focused && focused !== document.activeElement && focused.isConnected && focused.boxRowView) focused.focus({ preventScroll: true });
        drawTabStops(m);
    }

    // Each list is one stop of the Tab key (ListBox's TabNavigation Once):
    // the row it last acted on or that last had the focus, else its first.
    function drawTabStops(m) {
        LISTS.forEach(function (k) {
            var order = m.order[k], want = view.active[k];
            var stop = null;
            for (var i = 0; i < order.length && !stop; i++) if (order[i].InstanceGuid === want) stop = order[i];
            if (!stop && order.length) stop = order[0];
            order.forEach(function (r) { m.rows.get(r.$id).el.tabIndex = r === stop ? 0 : -1; });
        });
    }

    function drawSelection(m) {
        LISTS.forEach(function (k) {
            m.order[k].forEach(function (r) {
                var on = m.sel[k].has(r.$id), el = m.rows.get(r.$id).el;
                el.classList.toggle("selected", on);
                el.setAttribute("aria-selected", on ? "true" : "false");
            });
        });
    }

    function drawVm(m) {
        var vm = m.vm;
        var any = !!vm;
        m.filters.hidden = !any;
        m.body.hidden = !any;
        m.pair.hidden = !hasCommand(vm, "PairCommand");
        m.refresh.hidden = !hasCommand(vm, "RefreshCommand");
        m.count.textContent = any && typeof vm.ConnectedTotal === "number" ? S.format(W.Devices_ConnectedCount_Format, vm.ConnectedTotal) : "";
        if (!any) return;
        FILTERS.forEach(function (c) { m.show.buttons[c[0]].setAttribute("aria-checked", vm.Filter === c[0] ? "true" : "false"); });
        CONNECTIONS.forEach(function (c) { m.conn.buttons[c[0]].setAttribute("aria-checked", vm.Connection === c[0] ? "true" : "false"); });
        syncSearch(m, false);
        // MainHeading (790-801): Not Connected under that segment.
        var heading = vm.Connection === "NotConnected" ? W.Devices_Group_NotConnected : W.Devices_Group_Connected;
        m.mainHeading.textContent = heading;
        m.lists.main.el.setAttribute("aria-label", heading);
        m.linkLabel.classList.toggle("shown", vm.ShowLinkColumn === true);
        m.batteryLabel.classList.toggle("shown", vm.ShowBatteryColumn === true);
        m.noMatch.hidden = vm.ShowNoMatch !== true;
        drawFold(m.lists.nc.fold, vm.HasNotConnected === true, str(vm.NotConnectedHint));
        drawFold(m.lists.hidden.fold, vm.HasHidden === true, str(vm.HiddenHint));
        // EmptyCard (900-904).
        m.empty.hidden = vm.HasNoPick !== true;
    }

    function drawFold(f, shown, hint) {
        f.wrap.hidden = !shown;
        if (f.part.getAttribute("data-hint") !== hint) {
            f.part.setAttribute("data-hint", hint);
            UI.refresh(f.part);
        }
    }

    function schedule(m) {
        if (!m.frame) m.frame = window.requestAnimationFrame(function () { m.frame = 0; flush(m); });
    }

    function flush(m) {
        if (mounted !== m) return;
        var d = m.dirty;
        m.dirty = {};
        if (d.vm) drawVm(m);
        if (m.vm && d.lists) {
            drawLists(m);
            m.rows.forEach(function (v) { m.dirtyRows.add(v); });
        }
        if (m.vm && (d.lists || d.pick)) syncListSelection(m);
        if (m.vm && d.useIt) m.rows.forEach(function (v) { m.dirtyRows.add(v); });
        if (m.vm && d.panel) drawPanel(m);
        if (m.vm && (d.panel || d.test)) drawTest(m);
        if (m.vm && (d.panel || d.sdl)) drawSdl(m);
        if (d.panel || d.settings) drawSettings(m);
        if (d.panel) drawDetails(m);
        if (d.batch) drawBatch(m);
        m.dirtyRows.forEach(function (v) { if (m.rows.get(v.row.$id) === v) drawRow(m, v); });
        m.dirtyRows.clear();
        measure(m);
        if (m.vm && !m.restored) {
            m.restored = true;
            m.listScroll.scrollTop = view.scroll.list;
            m.panelScroll.scrollTop = view.scroll.panel;
            m.body.scrollTop = view.scroll.body;
            m.root.scrollTop = view.scroll.page;
        }
        revealPicked(m);
    }

    // -- The layout (xaml.cs 37, 121-168) --

    function measure(m) {
        var root = m.root;
        if (root.hidden || !root.isConnected) return;
        // The pills fit again at a new scale, since WPF rounds to the
        // device pixel.
        var px = window.devicePixelRatio || 1;
        if (m.px !== px) {
            m.px = px;
            m.rows.forEach(function (v) { m.fit.add(v); });
        }
        m.fit.forEach(function (v) {
            if (!v.el.isConnected) return;
            fitPills(v);
            fitUsedBy(v);
        });
        m.fit.clear();
        var stacked = isStacked(root.clientWidth);
        if (m.stacked !== stacked) {
            m.stacked = stacked;
            root.classList.toggle("dv-stacked", stacked);
        }
        // The search box takes what the line leaves beside the segments
        // (FilterRow_SizeChanged, 162-164).
        if (!m.filters.hidden) {
            var rowWidth = m.filters.getBoundingClientRect().width;
            var width = searchWidth(rowWidth, segmentsWidth(rowWidth, m.show.el.getBoundingClientRect().width,
                m.conn.el.getBoundingClientRect().width));
            if (m.searchWidth !== width) {
                m.searchWidth = width;
                m.search.box.style.width = width + "px";
            }
        }
        // The card's width picks the table's form (ListCard_SizeChanged,
        // 128-133).
        if (!m.body.hidden) {
            var wide = isWide(m.card.getBoundingClientRect().width);
            if (m.wide !== wide) {
                m.wide = wide;
                m.card.classList.toggle("narrow", !wide);
            }
        }
        if (!m.body.hidden && !m.selected.hidden) fitCard(m);
        if (!m.body.hidden && !m.batch.el.hidden) fitBatch(m);
        // WPF-UI lays a scroll bar over its padding (wpfui
        // Controls/ScrollViewer/ScrollViewer.xaml 38-54). Here each
        // scroller keeps its bar's gutter, which its padding gives back.
        [["--dv-gutter-list", m.listScroll], ["--dv-gutter-panel", m.panelScroll], ["--dv-gutter-body", m.body]].forEach(function (g) {
            var gutter = (g[1].offsetWidth - g[1].clientWidth) + "px";
            if (root.style.getPropertyValue(g[0]) !== gutter) root.style.setProperty(g[0], gutter);
        });
    }

    // -- The pick (xaml.cs 190-277) --

    // SyncListSelection (248-267): each list shows picked the rows of it
    // the view model's pick holds.
    function syncListSelection(m) {
        var picked = arr(m.vm.PickedDevices);
        LISTS.forEach(function (k) {
            var set = new Set();
            picked.forEach(function (r) { if (r && m.where.get(r.$id) === k) set.add(r.$id); });
            m.sel[k] = set;
        });
        drawSelection(m);
    }

    function picksAnything(m) {
        return (!!m.vm && m.vm.PickedCount > 0) || LISTS.some(function (k) { return m.sel[k].size > 0; });
    }

    // The view model's pick (PickedDevices, Pick.cs 37). In PadForge a
    // press changes it before the press is over (SetPicked inside
    // SelectionChanged, 227), and the press and a drag read it new
    // (1177, 1215). Here the page asks the box, so until the box answers
    // the pick is the one the page asked for last.
    function pickNow(m) {
        return m.picked || arr(m.vm.PickedDevices);
    }

    function askPick(m, rows) {
        m.picked = rows ? rows.slice() : [];
        model().invoke(m.vm, "SetPicked", rows);
    }

    // DeviceList_SelectionChanged (202-235), for a change a list made. With
    // no Ctrl or Shift the rows just picked are the pick and the other
    // lists let go. An arrow onto one of several picked rows picks nothing
    // new, and what the list still holds is the pick then. With Ctrl or
    // Shift every list's picked rows are, in the lists' order. A list that
    // only drops rows that have left it changes no pick. The box answers
    // with the pick, which SyncListSelection draws.
    function selectionChanged(m, key, before, mods) {
        var after = m.sel[key], added = [], removed = [];
        after.forEach(function (id) { if (!before.has(id)) added.push(id); });
        before.forEach(function (id) { if (!after.has(id)) removed.push(id); });
        if (!added.length && !removed.length) return;
        drawSelection(m);
        if (!added.length && removed.every(function (id) { return m.where.get(id) !== key; })) return;
        var adding = mods.ctrl || mods.shift, takesAll = adding || !added.length;
        var picked = [];
        LISTS.forEach(function (k) {
            if (!adding && k !== key) return;
            m.order[k].forEach(function (r) {
                if (takesAll ? m.sel[k].has(r.$id) : added.indexOf(r.$id) >= 0) picked.push(r);
            });
        });
        askPick(m, picked);
        if (!adding) {
            LISTS.forEach(function (k) { if (k !== key) m.sel[k] = new Set(); });
            drawSelection(m);
        }
        m.reveal = m.stacked === true && (!adding || added.length > 0) ? picked : null;
    }

    // The handler's last step (230-234): in the stacked layout a pick
    // brings the panel's first card into view, unless Ctrl or Shift only
    // took rows out of it. That is the card for several devices while
    // several are picked, else the device's own card, the least way, as
    // focusRow does. ScrollViewer brings it after the layout that shows the
    // card. Here that waits for the box's answer: the pick asked for, then
    // the card that shows it. A pick the box answers otherwise brings
    // nothing. While the button that picked the row is held the page stays
    // where it is, since a row that moved from under the pointer could not
    // be dragged.
    function revealPicked(m) {
        var want = m.reveal;
        if (!want || m.picked || m.arm) return;
        var have = m.vm ? arr(m.vm.PickedDevices) : [];
        if (have.length !== want.length || want.some(function (r, i) { return have[i] !== r; })) {
            m.reveal = null;
            return;
        }
        var card = want.length > 1 ? m.batch.el : m.ident.el;
        if (!card.getClientRects().length) return;
        m.reveal = null;
        card.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    // WPF's ListBox in its Extended mode (wpf ListBox.cs 691-753 and
    // 773-930 at 3cff265): the anchor, a single pick, a toggle and a range.
    function anchorOf(m, key) {
        var order = m.order[key], want = view.anchor[key];
        for (var i = 0; i < order.length; i++) if (order[i].InstanceGuid === want) return i;
        return -1;
    }

    function setAnchor(m, key, row) {
        view.anchor[key] = row.InstanceGuid;
        view.active[key] = row.InstanceGuid;
        drawTabStops(m);
    }

    function single(m, key, row) {
        m.sel[key] = new Set([row.$id]);
        setAnchor(m, key, row);
    }

    function toggle(m, key, row) {
        var set = new Set(m.sel[key]);
        if (set.has(row.$id)) set.delete(row.$id);
        else set.add(row.$id);
        m.sel[key] = set;
        setAnchor(m, key, row);
    }

    // MakeAnchorSelection (793-874): the rows from the anchor to this one.
    // With no anchor it is the last row picked, else the first row.
    function range(m, key, row, clearCurrent) {
        var order = m.order[key];
        var at = anchorOf(m, key);
        if (at < 0) {
            var last = null;
            m.sel[key].forEach(function (id) { last = id; });
            at = 0;
            for (var i = 0; i < order.length; i++) if (order[i].$id === last) at = i;
            if (!order.length) return;
            view.anchor[key] = order[at].InstanceGuid;
        }
        var here = order.indexOf(row);
        var start = Math.min(here, at), end = Math.max(here, at);
        var set = new Set();
        if (!clearCurrent) m.sel[key].forEach(function (id) { set.add(id); });
        for (var j = start; j <= end; j++) set.add(order[j].$id);
        m.sel[key] = set;
    }

    function modsOf(e) { return { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }; }

    // NotifyListItemClicked (691-753): what a press on a row does.
    function pressed(m, key, row, button, mods) {
        var before = new Set(m.sel[key]);
        if (button === 0) {
            if (mods.ctrl && mods.shift) range(m, key, row, false);
            else if (mods.ctrl) toggle(m, key, row);
            else if (mods.shift) range(m, key, row, true);
            else single(m, key, row);
        } else if (button === 2) {
            if (mods.ctrl || mods.shift) return;
            if (m.sel[key].has(row.$id)) setAnchor(m, key, row);
            else single(m, key, row);
        }
        selectionChanged(m, key, before, mods);
    }

    // MakeKeyboardSelection (898-931): Shift takes the range, clearing the
    // rest unless Ctrl is down too. Ctrl alone moves the focus only.
    function keyboardPick(m, key, row, mods) {
        var before = new Set(m.sel[key]);
        view.active[key] = row.InstanceGuid;
        if (mods.shift) range(m, key, row, !mods.ctrl);
        else if (!mods.ctrl) single(m, key, row);
        drawTabStops(m);
        selectionChanged(m, key, before, mods);
    }

    // FocusItem by the keyboard: the row takes the focus and comes into
    // view the least way, as BringIntoView brings it.
    function focusRow(m, row) {
        var el = m.rows.get(row.$id).el;
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    // OnKeyDown (wpf ListBox.cs 305-500) on a list, and Esc on any list
    // (DeviceList_PreviewKeyDown, xaml.cs 271-277).
    function listKey(m, e) {
        var listEl = e.target.closest(".dv-list");
        if (!listEl || !m.vm) return;
        var key = listEl.boxList;
        if (e.key === "Escape") {
            if (!picksAnything(m)) return;
            askPick(m, null);
            LISTS.forEach(function (k) { m.sel[k] = new Set(); });
            drawSelection(m);
            e.preventDefault();
            return;
        }
        var rowEl = e.target.closest(".dv-row");
        if (!rowEl || e.altKey) return;
        var v = rowEl.boxRowView, order = m.order[key], at = order.indexOf(v.row);
        if (at < 0) return;
        var mods = modsOf(e), onRow = e.target === rowEl, to = null;
        switch (e.key) {
            case "ArrowUp": to = order[at - 1]; break;
            case "ArrowDown": to = order[at + 1]; break;
            case " ":
                if (!onRow) return;
                var before = new Set(m.sel[key]);
                if (mods.ctrl && !mods.shift) toggle(m, key, v.row);
                else if (mods.shift && !mods.ctrl) range(m, key, v.row, true);
                else if (!mods.shift) single(m, key, v.row);
                else return;
                e.preventDefault();
                selectionChanged(m, key, before, mods);
                return;
            case "a": case "A": case "/":
                if (!(mods.ctrl && !mods.shift) || !onRow) return;
                var all = new Set(m.sel[key]);
                order.forEach(function (r) { all.add(r.$id); });
                var was = m.sel[key];
                m.sel[key] = all;
                e.preventDefault();
                selectionChanged(m, key, was, mods);
                return;
            case "\\":
                if (!(mods.ctrl && !mods.shift) || !onRow) return;
                var prior = new Set(m.sel[key]);
                single(m, key, v.row);
                e.preventDefault();
                selectionChanged(m, key, prior, mods);
                return;
            default:
                return;
        }
        e.preventDefault();
        if (!to) return;
        focusRow(m, to);
        keyboardPick(m, key, to, mods);
    }

    // A press on a row (ListBoxItem.OnMouseLeftButtonDown and
    // OnMouseRightButtonDown, wpf ListBoxItem.cs 241-274), and the drag's
    // start (DeviceCard_MouseDown, xaml.cs 1171-1192). A left press on one
    // of the row's buttons is the button's. Any other left press arms the
    // drag. A plain left press on a row that is one of several picked
    // waits for the release, so the pick stays whole for a drag.
    function rowPress(m, e) {
        m.arm = null;
        var rowEl = e.target.closest(".dv-row");
        if (!rowEl || !m.vm || (e.button !== 0 && e.button !== 2)) return;
        var v = rowEl.boxRowView, key = v.key;
        if (!key) return;
        var inButton = !!e.target.closest("button");
        m.release = null;
        if (e.button === 0 && inButton) return;
        var mods = modsOf(e);
        if (e.button === 0) m.arm = { el: rowEl, row: v.row, x: e.clientX, y: e.clientY };
        var picked = pickNow(m);
        if (e.button === 0 && picked.length > 1 && picked.indexOf(v.row) >= 0 && !mods.ctrl && !mods.shift) {
            // The press is the row's own (e.Handled, 1182), so the row
            // takes no focus. A browser starts no drag from a press whose
            // default is stopped, so while a drag can start the row takes
            // the focus and the drag gives it back (giveFocusBack).
            m.release = { row: v.row, focus: document.activeElement, active: view.active[key] };
            if (!m.drops) e.preventDefault();
            return;
        }
        leavePanel(m);
        view.active[key] = v.row.InstanceGuid;
        pressed(m, key, v.row, e.button, mods);
    }

    // DeviceCard_MouseMove (1200-1222): an armed press that moves past
    // the drag distance starts the drag, which lets the wait go. While a
    // drag can land, the browser starts it (rowDragStart), and the
    // pointer's last place is where the card first stands (1258). While
    // none can, the press lets the wait go there and nothing more comes
    // of it.
    function rowMove(m, e) {
        var a = m.arm;
        if (!a || !(e.buttons & 1)) return;
        a.at = { x: e.clientX, y: e.clientY };
        if (m.drops) return;
        if (Math.abs(e.clientX - a.x) <= DRAG_DISTANCE && Math.abs(e.clientY - a.y) <= DRAG_DISTANCE) return;
        m.arm = null;
        m.release = null;
        revealPicked(m);
    }

    // DeviceCard_MouseLeave (1186-1198): leaving the row before the drag
    // has begun ends it.
    function rowOut(m, e) {
        var a = m.arm;
        if (a && a.el.contains(e.target) && !(e.relatedTarget && a.el.contains(e.relatedTarget))) {
            m.arm = null;
            revealPicked(m);
        }
    }

    // DeviceCard_MouseUp (1224-1236): the release disarms the drag, and
    // on the row that waited it makes that row the only pick and gives it
    // the focus.
    function rowRelease(m, e) {
        var r = m.release;
        m.release = null;
        m.arm = null;
        revealPicked(m);
        if (!r || e.button !== 0) return;
        var rowEl = e.target.closest(".dv-row");
        if (!rowEl || rowEl.boxRowView.row !== r.row || !m.vm) return;
        var key = rowEl.boxRowView.key;
        askPick(m, [r.row]);
        LISTS.forEach(function (k) { m.sel[k] = k === key ? new Set([r.row.$id]) : new Set(); });
        drawSelection(m);
        view.active[key] = r.row.InstanceGuid;
        drawTabStops(m);
        rowEl.focus({ preventScroll: true });
    }

    // -- A row's drag onto a controller in the sidebar (xaml.cs 1159-1287) --

    // The browser starts the drag once the armed press has moved past its
    // drag distance. A drag nothing armed, or that left its row first,
    // does not start. The drag carries the device, and a picked device
    // carries every picked device, itself first (1212-1216), in the two
    // formats (1217-1219), offered as a link (1264).
    function rowDragStart(m, e) {
        var a = m.arm;
        var rowEl = e.target && e.target.closest ? e.target.closest(".dv-row") : null;
        m.arm = null;
        if (!a || a.el !== rowEl || !m.drops || !m.vm || m.drag) {
            e.preventDefault();
            return;
        }
        // The list and the controllers stay in sight for the drop.
        m.reveal = null;
        var hold = m.release;
        m.release = null;
        if (hold) giveFocusBack(m, rowEl, hold);
        var device = a.row, rows = [device], picked = pickNow(m);
        if (picked.indexOf(device) >= 0) picked.forEach(function (r) { if (r && r !== device) rows.push(r); });
        var data = e.dataTransfer;
        data.effectAllowed = "link";
        data.setData(DEVICE_GUID, str(device.InstanceGuid));
        data.setData(DEVICE_GUIDS, JSON.stringify(rows.map(function (r) { return str(r.InstanceGuid); })));
        if (blank) data.setDragImage(blank, 0, 0);
        var at = a.at || { x: e.clientX, y: e.clientY };
        startCard(m, rowEl, device, rows.length, at.x, at.y);
    }

    // The held-back press left the focus where it was in PadForge. Here
    // the press gave it to the row, and the drag puts it back.
    function giveFocusBack(m, rowEl, hold) {
        if (document.activeElement !== rowEl) return;
        var to = hold.focus;
        if (to && to !== rowEl && to !== document.body && to.isConnected && typeof to.focus === "function") to.focus({ preventScroll: true });
        else rowEl.blur();
        var key = rowEl.boxRowView.key;
        if (!key) return;
        if (hold.active === undefined) delete view.active[key];
        else view.active[key] = hold.active;
        drawTabStops(m);
    }

    // DragDevices (1244-1271): the card goes on the window at the pointer,
    // moves with each drag event as GiveFeedback moves it (1260), and goes
    // when the drag ends (1266-1270). The source row hears the drag, since
    // the row can leave the list while it runs, and the next press, or the
    // first move with the button up, ends a drag whose row was never told
    // (shell/shell.js, dragGone).
    function startCard(m, rowEl, device, count, x, y) {
        var card = dragCard(device, count);
        document.body.appendChild(card);
        var d = m.drag = { card: card, source: rowEl };
        d.follow = function (e) {
            // A drag event with no place, as a browser sends at the drop.
            if (e.screenX === 0 && e.screenY === 0 && e.clientX === 0 && e.clientY === 0) return;
            moveCard(card, e.clientX, e.clientY);
        };
        d.end = function () { endCard(m); };
        rowEl.addEventListener("drag", d.follow);
        rowEl.addEventListener("dragend", d.end);
        d.stopWait = S.dragGone(d.end);
        moveCard(card, x, y);
    }

    function moveCard(card, x, y) {
        card.style.left = (x + CARD_X) + "px";
        card.style.top = (y + CARD_Y) + "px";
    }

    function endCard(m) {
        var d = m.drag;
        if (!d) return;
        m.drag = null;
        d.source.removeEventListener("drag", d.follow);
        d.source.removeEventListener("dragend", d.end);
        d.stopWait();
        if (d.card.parentNode) d.card.parentNode.removeChild(d.card);
    }

    // DeviceDragCard.Build (DeviceDragCard.cs 55-149): the first device's
    // tile and name, and while the drag carries several, a stack behind it
    // and the count at its corner.
    function dragCard(device, count) {
        var card = S.h("div", "dv-dragcard");
        card.setAttribute("aria-hidden", "true");
        for (var behind = Math.min(2, count - 1); behind >= 1; behind--) {
            card.appendChild(S.h("div", "dv-dragback " + (behind === 1 ? "near" : "far")));
        }
        var front = S.h("div", "dv-dragfront");
        var tile = S.h("span", "dv-dragtile");
        tile.appendChild(UI.kindIcon(str(device.KindGlyph), str(device.DeviceTypeKey), 18));
        front.appendChild(tile);
        front.appendChild(S.h("span", "dv-dragname", str(device.DeviceName)));
        card.appendChild(front);
        if (count > 1) card.appendChild(S.h("span", "dv-dragcount", String(count)));
        return card;
    }

    // Whether the sidebar takes a dropped device: the hint and the rows'
    // drag follow the shell's word.
    function drawDrops(m) {
        m.dragHint.hidden = !m.drops;
        m.rows.forEach(function (v) { v.el.draggable = m.drops; });
    }

    // TryAssignDeviceFromSidebarDrop's hit test (MainWindow.xaml.cs
    // 5452-5473): the device of the row under a point of the window while
    // this page shows, or null. A row of a list is the only part of the
    // page whose DataContext is a device (DevicesPage.xaml, its lists'
    // rows), so a point anywhere else finds none.
    S.deviceAt = function (x, y) {
        var m = mounted;
        if (!m) return null;
        var hit = document.elementFromPoint(x, y);
        var rowEl = hit && hit.closest ? hit.closest(".dv-row") : null;
        if (!rowEl || !m.root.contains(rowEl) || !rowEl.boxRowView) return null;
        var row = rowEl.boxRowView.row;
        return row && typeof row === "object" ? row : null;
    };

    // Use It and the X (UseIt_Click 355-360, RemoveDevice_Click 571-588).
    function rowClick(m, e) {
        var rowEl = e.target.closest(".dv-row");
        if (!rowEl || !m.vm) return;
        var row = rowEl.boxRowView.row;
        var use = e.target.closest(".dv-use");
        if (use) {
            S.openAddController(use, str(row.InstanceGuid));
            return;
        }
        if (e.target.closest(".dv-x")) confirmRemove(m, row);
    }

    // The shared confirm (Views/ConfirmDialog.xaml 9-23, .cs 45): the
    // question as its title, what happens under it, Cancel first with the
    // first focus, so Enter and Esc both land on it. Then RemoveDevice for
    // the row's device. The pairing clears that follow a DualShock 3's or
    // a PS Move's removal (RemoveRows, 622-672) are Windows' own.
    function confirmRemove(m, row) {
        var vm = m.vm;
        window.BoxDialogWindow.ask({
            title: W.Devices_RemoveConfirmTitle,
            subtitle: S.format(W.Devices_RemoveConfirm_Format, str(row.DeviceName)),
            cancel: W.Common_Cancel,
            action: W.Common_Remove
        }).then(function (yes) {
            if (!yes || mounted !== m || m.vm !== vm || arr(vm.Devices).indexOf(row) < 0) return;
            model().invoke(vm, "RemoveDevice", row);
        });
    }

    // -- The selected device's card (IdentityCard, 908-1279) --

    // The one device picked, which the panel's cards show (SelectedPanel,
    // 905-906), or null.
    function selectedRow(m) {
        var r = m.vm && m.vm.HasSelectedDevice === true ? m.vm.SelectedDevice : null;
        return r && typeof r === "object" ? r : null;
    }

    // IdentityCard (913): a CardBorder with no padding, 12 over the card
    // after it. The stage, then the body, 20 in at its sides, 16 over and
    // 18 under (1024): the device's name, the type line, what PadForge
    // says about the device, its link and battery on tiles, and the
    // controllers that use it.
    function identityCard(m) {
        var c = m.ident = {};
        c.el = S.h("div", "card-border dv-identity");
        c.el.appendChild(stage(m));
        var body = S.h("div", "dv-idbody");
        // DeviceNameHeading (1025-1030): 20 SemiBold in the display face on
        // lines of 29, wrapping, a heading of the second level.
        c.heading = S.h("h2", "dv-heading");
        body.appendChild(c.heading);
        body.appendChild(typeLine(m));
        notices(m, body);
        body.appendChild(tiles(m));
        body.appendChild(usedBy(m));
        c.el.appendChild(body);
        return c.el;
    }

    // DeviceStage (923-1016): 150 tall with the card's top corners, the
    // ground's fill over a hairline in the pane line, and what stands in it
    // drawn in order: the light on its floor (928-949), ember from below
    // while the device is connected and a controller uses it, the cool
    // light behind the picture (953-960), the picture's box, 206 by 115 in
    // the middle (969-997), and the device's kind at 60 in the middle while
    // the stage has no picture and none is on its way (1000-1014).
    function stage(m) {
        var c = m.ident;
        var st = S.h("div", "dv-stage");
        c.floor = S.h("div", "dv-stage-floor");
        st.appendChild(c.floor);
        st.appendChild(S.h("div", "dv-stage-cool"));
        c.room = S.h("div", "dv-stage-picture");
        c.room.dir = "ltr";
        st.appendChild(c.room);
        c.kindWrap = S.h("div", "dv-stage-kind");
        c.kind = UI.kindIcon(null, null, 60);
        c.kindWrap.appendChild(c.kind);
        st.appendChild(c.kindWrap);
        st.appendChild(grayFilter());
        c.kindKey = null;
        return st;
    }

    // The offline picture (982-996): the gray copy under the colors at 0.1.
    // MakeGray (StagePictures.cs 397-421) weighs red, green and blue by 77,
    // 150 and 29 in 256ths, and where the picture is opaque the two copies
    // make one color matrix (pages/home.js, grayMix). The filter lives in
    // the stage and leaves with the page.
    function grayFilter() {
        var NS = "http://www.w3.org/2000/svg";
        var svg = document.createElementNS(NS, "svg");
        svg.setAttribute("class", "dv-graydefs");
        svg.setAttribute("width", "0");
        svg.setAttribute("height", "0");
        svg.setAttribute("aria-hidden", "true");
        var filter = document.createElementNS(NS, "filter");
        filter.setAttribute("id", "dv-gray-offline");
        filter.setAttribute("color-interpolation-filters", "sRGB");
        var matrix = document.createElementNS(NS, "feColorMatrix");
        matrix.setAttribute("type", "matrix");
        var weights = [77 / 256, 150 / 256, 29 / 256], rows = [];
        for (var r = 0; r < 3; r++) {
            rows.push(weights.map(function (w, k) { return (0.9 * w + (k === r ? 0.1 : 0)).toFixed(5); }).join(" ") + " 0 0");
        }
        rows.push("0 0 0 1 0");
        matrix.setAttribute("values", rows.join(" "));
        filter.appendChild(matrix);
        svg.appendChild(filter);
        return svg;
    }

    // The type line (1031-1076): the type in the star column, wrapping, in
    // the line's middle, then Test Rumble, then Hide from List or Show in
    // List in the last column. Each button: 30 tall at least, 11 at its
    // sides, 13, corners 8, 10 after what stands before it, in the line's
    // middle.
    function typeLine(m) {
        var c = m.ident;
        var row = S.h("div", "dv-typeline-id");
        c.type = S.h("div", "dv-small dv-idtype");
        row.appendChild(c.type);
        // TestRumbleButton (1040-1050): the rumble line at 14 on a stroke of
        // 1.8, then its words. It rumbles the selected device
        // (IdentifyDevice_Click, xaml.cs 559-565).
        c.rumble = cardButton(m, "dv-rumble", UI.strokeIcon(RUMBLE_LINE, 14, 1.8), W.Pad_TestRumble, W.Devices_IdentifyTooltip, function () {
            var r = selectedRow(m);
            if (r) model().invoke(m.vm, "IdentifyDevice", str(r.InstanceGuid));
        });
        row.appendChild(c.rumble);
        // HideFromListButton and ShowInListButton (1055-1075): the closed
        // eye and the open eye at 16, each its command.
        c.hide = cardButton(m, "dv-hide", UI.symbol("EyeOff24", 16), W.Devices_HideFromList, W.Devices_HideFromListTooltip, function () {
            if (m.vm) model().invoke(m.vm, "HideFromListCommand");
        });
        row.appendChild(c.hide);
        c.show = cardButton(m, "dv-show", UI.symbol("Eye24", 16), W.Devices_ShowInList, null, function () {
            if (m.vm) model().invoke(m.vm, "ShowInListCommand");
        });
        row.appendChild(c.show);
        return row;
    }

    // A button with its icon 8 before its words, which stand in an element
    // of their own: the shared button takes the 8 away from an icon that
    // is its only element (controls/controls.css, .ui-button).
    function cardButton(m, cls, icon, words, tip, click) {
        var b = S.h("button", "ui-button " + cls);
        b.type = "button";
        if (icon) b.appendChild(icon);
        b.appendChild(S.h("span", null, words));
        if (tip) b.title = tip;
        listen(m, b, "click", click);
        return b;
    }

    // What PadForge says about the device (1078-1131), each line while it
    // has words: the board's small text, wrapping, secondary, 8 under what
    // stands before it (DeviceNotice, 104-108), or the same in the
    // text-safe ember (DeviceWarning, 109-111). The row's lines, then the
    // view model's three status lines, which a screen reader hears as they
    // change (Common/LiveText.cs). The Razer board's line that asks for
    // Razer Synapse (1094-1097) stays, since the box reads analog
    // keyboards. Left out, since each warns of a program running on the
    // Windows PC: the handheld maker's tool that still reacts to its
    // buttons (1098-1102), and Flydigi's software on the interface the pad
    // is read through (1103-1109). Left out, since both need a game on the
    // PC: the game mod's line (1125-1126) and Clear Mod Effects
    // (1127-1131), which shows with it.
    var NOTICES = [
        { on: "row", text: "BlissBoxLine" },                                         // 1080-1081
        { on: "row", text: "PluginAddedBy" },                                        // 1083-1087
        { on: "row", text: "KeyboardScreenLine" },                                   // 1089-1090
        { on: "row", text: "FalconLine" },                                           // 1092-1093
        { on: "row", text: "AnalogKeyboardLine", warning: true },                    // 1096-1097
        { on: "vm", text: "HeadTrackerStatus", polite: true },                       // 1116-1117
        { on: "vm", text: "GameTelemetryStatus", polite: true },                     // 1118-1119
        { on: "vm", text: "TwitchChatStatus", polite: true }                         // 1120-1121
    ];

    function notices(m, body) {
        var c = m.ident;
        c.notices = NOTICES.map(function (n) {
            var el = S.h("div", "dv-small dv-notice" + (n.warning ? " warning" : ""));
            if (n.polite) el.setAttribute("aria-live", "polite");
            el.hidden = true;
            body.appendChild(el);
            return { spec: n, el: el };
        });
    }

    // DeviceTiles (1137-1211): two columns of one width, which the tiles
    // that show fill in order, 12 under what stands before them and 5 past
    // the body at each side, which the tiles' own 5 give back. A tile
    // (DeviceTile, 563-570): the ground's fill inside the pane line,
    // corners 10, 12 in at its sides and 10 over and under, its label
    // (DeviceLabel, 556-561) over its fact, 4 under it.
    function tiles(m) {
        var c = m.ident;
        var grid = c.tiles = S.h("div", "dv-tiles");
        // LinkTile (1139-1171): the link's mark at 17 on a stroke of 2 in
        // the cold blue, 8 before its word, 14 SemiBold.
        c.linkTile = S.h("div", "dv-devtile");
        c.linkTile.appendChild(S.h("div", "dv-tilelabel", W.Devices_Detail_Link));
        var linkRow = S.h("div", "dv-tilefact");
        c.linkMark = S.h("span", "dv-tilemark");
        c.linkText = S.h("span", "dv-tilelink");
        linkRow.appendChild(c.linkMark);
        linkRow.appendChild(c.linkText);
        c.linkTile.appendChild(linkRow);
        c.linkD = null;
        grid.appendChild(c.linkTile);
        // BatteryTile (1172-1210), its edge gold while the charge is low:
        // the meter at 14 tall in the line's middle, the percentage 8 after
        // it at the line's foot, 16 SemiBold in tabular figures, cold or
        // gold while low, spoken as BatterySpoken, then Low 8 after it and 1
        // over the foot, 13 SemiBold, gold, while low.
        c.batteryTile = S.h("div", "dv-devtile");
        c.batteryTile.appendChild(S.h("div", "dv-tilelabel", W.Devices_Detail_Battery));
        var batteryRow = S.h("div", "dv-tilefact dv-tilebatteryrow");
        c.meter = S.h("span");
        c.meter.setAttribute("data-ui", "BatteryMeter");
        c.meter.setAttribute("data-height", "14");
        c.batteryText = S.h("span", "dv-tilebattery");
        c.batteryText.setAttribute("aria-hidden", "true");
        c.batterySpoken = S.h("span", "dv-spoken");
        c.batteryLow = S.h("span", "dv-tilelow", W.Pad_Battery_Low);
        batteryRow.appendChild(c.meter);
        batteryRow.appendChild(c.batteryText);
        batteryRow.appendChild(c.batterySpoken);
        batteryRow.appendChild(c.batteryLow);
        c.batteryTile.appendChild(batteryRow);
        grid.appendChild(c.batteryTile);
        return grid;
    }

    // UsedByChips (1222-1276): a list on a WrapPanel, 14 under the tiles,
    // that takes back the 8 under its last line. Its label leads the
    // chips on their line (UsedByLabel, 1226-1228): the board's small
    // label, 10 before the first chip, 26 tall at least with 5 over its
    // words. A screen reader passes over the label, and the list takes its
    // words as its name (Controls/ListLabel.cs). A chip for each
    // controller follows, then New Controller while a slot is free
    // (1235-1241), each 8 before the next and 8 over the next line. The
    // entries are numbered for a screen reader, the label left out
    // (NumberUsedBy, xaml.cs 59-69; Common/ListItemPeers.cs 111-134).
    function usedBy(m) {
        var c = m.ident;
        var list = c.chips = S.h("div", "dv-chips");
        list.setAttribute("role", "list");
        list.setAttribute("aria-label", W.Devices_UsedBy);
        var label = c.chipsLabel = S.h("div", "dv-chipslabel", W.Devices_UsedBy);
        label.setAttribute("aria-hidden", "true");
        list.appendChild(label);
        // NewControllerChip (174-195, 1237-1240) in its holder, which a
        // screen reader hears by the button's words: a dashed edge, 4 on and
        // 3 off, round at 13, that fills under the pointer, and the words 11
        // in from it, 12 in the secondary color. It opens Add a Controller
        // for the selected device (NewController_Click, xaml.cs 364-368).
        c.newItem = S.h("div", "dv-chipitem");
        c.newItem.setAttribute("role", "listitem");
        c.newItem.setAttribute("aria-label", W.Devices_UsedBy_New);
        c.newItem.hidden = true;
        var b = S.h("button", "dv-newchip");
        b.type = "button";
        var NS = "http://www.w3.org/2000/svg";
        var edge = document.createElementNS(NS, "svg");
        edge.setAttribute("class", "dv-dash");
        edge.setAttribute("aria-hidden", "true");
        edge.appendChild(document.createElementNS(NS, "rect"));
        b.appendChild(edge);
        c.newWords = S.h("span", null, W.Devices_UsedBy_New);
        b.appendChild(c.newWords);
        listen(m, b, "click", function () {
            var r = selectedRow(m);
            if (r) S.openAddController(b, str(r.InstanceGuid));
        });
        c.newItem.appendChild(b);
        list.appendChild(c.newItem);
        listen(m, list, "click", function (e) { chipClick(m, e); });
        return list;
    }

    // A controller's chip (UsedByChip, 133-169; its template 1255-1274): a
    // toggle 26 tall at least, round at 13, 8 before its mark and 10 after
    // its name, the type's mark in 13 square and the controller's name 6
    // after it, 12. Not in use, it is raised steel in the steel line with
    // the sub-row text, lifting under the pointer. In use, it is ember with
    // dark words in SemiBold, a lighter ember under the pointer. Its name
    // for a screen reader is the controller's. command is the one its
    // click runs: ToggleSlotCommand for the selected device's chips, and
    // BatchToggleSlotCommand for those of the card for several devices
    // (batchChips).
    function makeChip(item, command) {
        var v = { item: item, command: command, checked: item.IsAssigned === true, typeKey: undefined };
        v.wrap = S.h("div", "dv-chipitem");
        v.wrap.setAttribute("role", "listitem");
        var b = v.button = S.h("button", "dv-chip");
        b.type = "button";
        b.title = W.Devices_ToggleAssignment;
        b.boxChip = v;
        v.icon = S.h("span", "dv-chipicon");
        v.label = S.h("span", "dv-chipname");
        b.appendChild(v.icon);
        b.appendChild(v.label);
        v.wrap.appendChild(b);
        return v;
    }

    function drawChip(m, v) {
        var item = v.item, k = typeKey(item.VcType);
        if (k !== v.typeKey) {
            v.typeKey = k;
            v.icon.textContent = "";
            if (k) v.icon.appendChild(Icons.type(k, 13));
        }
        // A type's geometry stretches to the mark's rounded box (1265). A
        // glyph keeps its font's size whatever the box rounds to (1267), so
        // its stand-in keeps the 13 it was drawn at.
        v.icon.classList.toggle("fills", !item.TypeGlyph);
        setText(v.label, str(item.Label));
        v.button.setAttribute("aria-label", str(item.Label));
        v.button.classList.toggle("checked", v.checked);
        v.button.setAttribute("aria-pressed", v.checked ? "true" : "false");
        // A chip of the card for several devices has an ember edge and
        // words while some of them are on its controller and some are not
        // (the IsPartly trigger, 3166-3175, which RefreshBatchSlots sets,
        // Pick.cs 194-199).
        v.button.classList.toggle("partly", v.command === "BatchToggleSlotCommand" && item.IsPartly === true);
        // Each command's CanExecute holds while its card shows:
        // ToggleSlotCommand's HasSelectedDevice (DevicesViewModel.cs 1328)
        // and BatchToggleSlotCommand's IsBatch (Pick.cs 226). A box that
        // does not take the command leaves the chip unable to act.
        v.button.disabled = !hasCommand(m.vm, v.command);
    }

    // The chips follow ActiveSlotItems (DevicesViewModel.cs 1316). The
    // same items keep their chips, so a chip pressed from the keyboard
    // keeps the focus (RefreshSlotButtons, 1403-1407).
    function drawChips(m) {
        var c = m.ident, vm = m.vm;
        var items = arr(vm.ActiveSlotItems).filter(function (item) { return item && typeof item === "object"; });
        var keep = new Set(items);
        m.chips.forEach(function (v, item) { if (!keep.has(item)) m.chips.delete(item); });
        var entries = items.map(function (item) {
            var v = m.chips.get(item);
            if (!v) {
                v = makeChip(item, "ToggleSlotCommand");
                m.chips.set(item, v);
            }
            drawChip(m, v);
            return v.wrap;
        });
        var canAdd = vm.CanAddController === true;
        c.newItem.hidden = !canAdd;
        arrange(c.chips, entries.concat([c.newItem]), 1);
        var count = entries.length + (canAdd ? 1 : 0);
        entries.concat(canAdd ? [c.newItem] : []).forEach(function (el, i) {
            el.setAttribute("aria-posinset", String(i + 1));
            el.setAttribute("aria-setsize", String(count));
        });
        if (!canAdd) {
            c.newItem.removeAttribute("aria-posinset");
            c.newItem.removeAttribute("aria-setsize");
        }
    }

    // ToggleButton.OnClick: the chip turns before its command runs and
    // shows what it turned to until its item's IsAssigned changes, to which
    // it is bound one way (1257, 3160). The command takes the controller's
    // pad index (1258-1259, 3161-3162).
    function chipClick(m, e) {
        var b = e.target.closest(".dv-chip");
        if (!b || b.disabled || !m.vm) return;
        var v = b.boxChip;
        if (v.item.IsAssigned === true) askToUnassign(m, v);
        else turnChip(m, v);
    }

    function turnChip(m, v) {
        v.checked = !v.checked;
        drawChip(m, v);
        schedule(m);
        model().invoke(m.vm, v.command, v.item.PadIndex);
    }

    // A click on a lit chip takes its devices off the controller and their
    // inputs out of its mappings, so it asks what the X on the controller's
    // page asks (AskToUnassign, DevicesPage.xaml.cs 611-624, and MayUnassign,
    // DevicesViewModel.cs 1327-1334). The page asks before it runs the
    // command, and the chip stays lit meanwhile. The detail on hiding is left
    // out for the reason that pages/pad.js gives at its askToUnassign.
    function askToUnassign(m, v) {
        var vm = m.vm, item = v.item, chips = v.command === "BatchToggleSlotCommand" ? m.batchChips : m.chips;
        function devices() {
            var one = selectedRow(m);
            return v.command === "BatchToggleSlotCommand" ? arr(vm.PickedDevices).slice() : one ? [one] : [];
        }
        var picked = devices();
        window.BoxDialogWindow.ask({
            title: W.Pad_UnassignConfirmTitle,
            subtitle: S.format(W.Pad_UnassignConfirm_Format, picked.map(function (r) { return str(r.DeviceName); }).join(W.Search_WhereSeparator), str(item.Label)),
            cancel: W.Common_Cancel,
            action: W.Common_Unassign
        }).then(function (yes) {
            var same = devices();
            if (!yes || m.vm !== vm || chips.get(item) !== v || item.IsAssigned !== true
                || same.length !== picked.length || same.some(function (r, i) { return r !== picked[i]; })) return;
            turnChip(m, v);
        });
    }

    // Listens to each controller's item, once for each list the box sends:
    // ActiveSlotItems for the selected device's chips, and BatchSlotItems
    // for those of the card for several devices.
    function hearChipItems(m, items, chipsKey, dirty) {
        var md = model(), stops = [];
        arr(items).forEach(function (item) {
            if (!item || typeof item !== "object" || item.$id === undefined) return;
            stops.push(md.on(item, "*", function (value, prop) {
                var v = m[chipsKey].get(item);
                if (v && prop === "IsAssigned") v.checked = item.IsAssigned === true;
                m.dirty[dirty] = true;
                schedule(m);
            }));
        });
        return stops;
    }

    function hearSlots(m) {
        m.slotSubs.forEach(function (stop) { stop(); });
        m.slotSubs = hearChipItems(m, m.vm.ActiveSlotItems, "chips", "panel");
    }

    function hearBatchSlots(m) {
        m.batchSlotSubs.forEach(function (stop) { stop(); });
        m.batchSlotSubs = hearChipItems(m, m.vm.BatchSlotItems, "batchChips", "batch");
    }

    // A KindIcon bound to a row's KindGlyph and KindShape, the shape by the
    // key the box sends, DeviceTypeKey (controls/controls.js, kindIcon),
    // drawn again when either changes. v keeps the key it was drawn for.
    function setKind(v, icon, r) {
        var key = str(r.KindGlyph) + "|" + str(r.DeviceTypeKey);
        if (key === v.kindKey) return;
        v.kindKey = key;
        if (r.KindGlyph) icon.setAttribute("data-glyph", r.KindGlyph);
        else icon.removeAttribute("data-glyph");
        if (r.DeviceTypeKey) icon.setAttribute("data-kind", r.DeviceTypeKey);
        else icon.removeAttribute("data-kind");
        UI.refresh(icon);
    }

    function drawPanel(m) {
        var vm = m.vm, c = m.ident, r = selectedRow(m);
        m.selected.hidden = !r;
        // With no device picked the stage keeps its picture for the next
        // one (UpdateSelectedDevicePicture, InputService.cs 4488-4489).
        if (!r) return;
        var online = r.IsOnline === true;
        c.el.classList.toggle("offline", !online);
        // StageFloorLight (928-949).
        c.floor.classList.toggle("lit", online && r.IsAssigned === true);
        // StageKind (1000-1014): the row's kind, by its glyph and its
        // shape, secondary, the steel mark while not connected.
        setKind(c, c.kind, r);
        drawPicture(m);
        setText(c.heading, str(r.DeviceName));
        setText(c.type, str(r.DeviceType));
        c.rumble.hidden = r.HasRumble !== true;
        c.hide.hidden = !(vm.CanHidePicked === true && hasCommand(vm, "HideFromListCommand"));
        c.show.hidden = !(vm.CanShowPicked === true && hasCommand(vm, "ShowInListCommand"));
        c.notices.forEach(function (n) {
            var from = n.spec.on === "vm" ? vm : r, text = str(from[n.spec.text]);
            n.el.hidden = text === "";
            setText(n.el, text);
        });
        drawTiles(c, r);
        drawChips(m);
    }

    function drawTiles(c, r) {
        c.tiles.hidden = r.HasLinkOrBattery !== true;
        c.linkTile.hidden = r.HasLink !== true;
        // StageLinkMark (1146-1166): the mark of the row's link.
        var d = Object.prototype.hasOwnProperty.call(LINK_MARKS, r.Link) ? LINK_MARKS[r.Link] : null;
        if (c.linkD !== d) {
            c.linkD = d;
            c.linkMark.textContent = "";
            if (d) c.linkMark.appendChild(UI.strokeIcon(d, 17, 2));
        }
        setText(c.linkText, str(r.LinkText));
        var low = r.BatteryLow === true;
        c.batteryTile.hidden = r.HasBattery !== true;
        c.batteryTile.classList.toggle("low", low);
        var percent = typeof r.BatteryPercent === "number" ? String(r.BatteryPercent) : "-1";
        var charging = r.BatteryCharging === true ? "true" : "false";
        if (c.meter.getAttribute("data-percent") !== percent || c.meter.getAttribute("data-charging") !== charging
            || c.meter.getAttribute("data-low") !== String(low)) {
            c.meter.setAttribute("data-percent", percent);
            c.meter.setAttribute("data-charging", charging);
            c.meter.setAttribute("data-low", String(low));
            UI.refresh(c.meter);
        }
        setText(c.batteryText, str(r.BatteryText));
        c.batteryText.classList.toggle("low", low);
        setText(c.batterySpoken, str(r.BatterySpoken));
        c.batteryLow.hidden = !low;
    }

    // A TextBlock on a set line height (BlockLineHeight) is its lines times
    // the line height, rounded to the device pixel as a whole, a half to the
    // even one (FrameworkElement.cs 4456-4461 in dotnet/wpf 3cff265), a
    // hair over so that Chrome's 1/64 pixel units land on it. The card's
    // name is on lines of 29 (1027), its type and its notices on the small
    // text's 18.85 (92-96).
    function roundEven(x) {
        var r = Math.round(x);
        return Math.abs(x - Math.trunc(x)) === 0.5 && r % 2 !== 0 ? r - 1 : r;
    }

    // An element out of the layout has nothing to measure, so it waits
    // until it shows.
    function fitLines(el, lineHeight) {
        var px = window.devicePixelRatio || 1;
        var key = el.textContent + "|" + el.clientWidth + "|" + px;
        if (el.boxFit === key || !el.getClientRects().length) return;
        el.boxFit = key;
        el.style.height = "";
        var lines = Math.max(1, Math.round(el.getBoundingClientRect().height / lineHeight));
        el.style.height = (roundEven(lines * lineHeight * px) / px + 0.0001) + "px";
    }

    // WPF rounds an element's desired width the same way, its margins
    // included (FrameworkElement.cs 4330-4336 in dotnet/wpf 3cff265), and
    // in the Used By list that decides where the chips wrap: a chip's name
    // with the 6 before it (1271), the label with the 10 after it (1226)
    // and New Controller's words with the 11 at each side (185) each take
    // whole device pixels, as a row pill's name does with its 6 (428-429).
    // The marks' 13 squares round in devices.css (--dv-typemark).
    function fitWidth(el, extra, more) {
        var px = window.devicePixelRatio || 1;
        var key = el.textContent + "|" + px + "|" + (more || "");
        if (el.boxFitW === key || !el.getClientRects().length) return;
        el.boxFitW = key;
        el.style.width = "";
        var w = el.getBoundingClientRect().width;
        el.style.width = (roundEven((w + extra) * px) / px - extra + 0.0001) + "px";
    }

    function fitCard(m) {
        var c = m.ident;
        fitLines(c.heading, 29);
        fitLines(c.type, 18.85);
        c.notices.forEach(function (n) { if (!n.el.hidden) fitLines(n.el, 18.85); });
        fitWidth(c.chipsLabel, 10);
        m.chips.forEach(function (v) {
            // A chip in use sets its name in SemiBold.
            fitWidth(v.label, 6, v.checked);
        });
        if (!c.newItem.hidden) fitWidth(c.newWords, 22);
    }

    // -- The stage's picture (961-997) --

    // The picture is the device's own controller where PadForge has art
    // for it (StagePictures.ForDevice, StagePictures.cs 91-113), whose
    // folder and family the box sends as SelectedPictureArt
    // (model/DevicesPicture.cs). As UpdateSelectedDevicePicture gives it
    // (InputService.cs 4486-4519), it is the still of the 3D model while
    // the pad page shows the 3D view, and the 2D art while it shows the 2D
    // view or the model cannot be drawn. The page draws the still, whose
    // model it finds by the family's name in lowercase. The box makes the
    // 2D art in either view and sends its address as SelectedPicture.
    //
    // It fades in when the stage goes from no picture to one (Appear.When,
    // 971; Controls/Appear.cs), and a picture made once since the page
    // loaded comes back at once, as PadForge keeps a still or a piece of
    // art once made (StagePictures.TryGetStill and Color): a picked device
    // whose picture is made takes the stage from the one before with no
    // fade, and one whose picture is still to be made leaves the stage
    // empty until it is.
    // A picture that failed is not asked for again until the box sends a new
    // graph (attach): one lost with the connection shows after the next.
    var noModel = {}, noArt = {};
    var made = new Set();

    // The 2D/3D choice of the pad page, PadForge's Use2DControllerView
    // (pages/home.js, pictureMode).
    function pictureMode() {
        var md = model(), root = md && md.root ? md.root() : null;
        var s = root && root.Main && root.Main.Settings;
        return s && typeof s === "object" && s.Use2DControllerView === true ? "2d" : "3d";
    }

    function can3D() { return !!(window.BoxModel3D && BoxModel3D.supported()); }

    function pictureChoice(vm) {
        var art = vm.SelectedPictureArt;
        if (!art || typeof art !== "object") return null;
        var family = str(art.Family).toLowerCase(), flat = str(vm.SelectedPicture);
        if (pictureMode() !== "2d" && family && !noModel[family] && can3D()) return { kind: "3d", key: family };
        return flat && !noArt[flat] ? { kind: "2d", key: flat } : null;
    }

    // m.pic is the picture the box's art asks for, m.picShown the one on
    // the stage. They differ while a picture is being made.
    function drawPicture(m) {
        var choice = pictureChoice(m.vm);
        // The stage shows the device's kind while it has no picture and
        // none is on its way (ShowSelectedKind, DevicesViewModel.Board.cs
        // 76-78). The box's own ShowSelectedKind says so of the 2D art, so
        // the page asks the picture it draws.
        m.ident.kindWrap.hidden = !!choice;
        var id = choice ? choice.kind + "|" + choice.key : null;
        if (m.pic && m.pic.id === id) return;
        if (m.pic && m.pic !== m.picShown) dropPicture(m.pic);
        m.pic = null;
        if (!choice) {
            if (m.picShown) dropPicture(m.picShown);
            m.picShown = null;
            view.picture = null;
            return;
        }
        if (!made.has(id)) {
            if (m.picShown) dropPicture(m.picShown);
            m.picShown = null;
            view.picture = null;
        }
        m.pic = makePicture(m, choice, id);
    }

    function makePicture(m, choice, id) {
        var p = { id: id, el: S.h("div", "dv-picture-art"), img: S.h("img", "dv-still"), dropped: false, shown: false };
        // Hidden until it is drawn, so it never shows half made.
        p.el.style.visibility = "hidden";
        p.img.alt = "";
        p.img.draggable = false;
        p.el.appendChild(p.img);
        m.ident.room.appendChild(p.el);
        function show(url) {
            if (p.dropped) return;
            p.img.src = url;
            p.img.decode().then(function () { if (!p.dropped) arrive(m, p); }, failed);
        }
        function failed() {
            if (p.dropped) return;
            (choice.kind === "3d" ? noModel : noArt)[choice.key] = true;
            pictureFailed(m, p);
        }
        if (choice.kind === "3d") BoxModel3D.still(choice.key, function (s) { show(s.url); }, failed);
        else show(choice.key);
        return p;
    }

    // A model that cannot be drawn leaves the 2D art, and art that cannot
    // be had leaves no picture (UpdateSelectedDevicePicture, 4505-4517).
    function pictureFailed(m, p) {
        if (m.pic !== p) return;
        dropPicture(p);
        m.pic = null;
        if (mounted === m) drawPicture(m);
    }

    // Appear (Controls/Appear.cs 31-46): from no picture to one, the box
    // rises from clear to its own opacity over 200 ms on QuadraticEase's
    // ease out, cubic-bezier(1/3, 2/3, 2/3, 1). Not with motion reduced.
    function arrive(m, p) {
        if (m.pic !== p || p.shown) return;
        p.shown = true;
        var fade = view.picture === null;
        if (m.picShown && m.picShown !== p) dropPicture(m.picShown);
        m.picShown = p;
        p.el.style.visibility = "";
        view.picture = p.id;
        made.add(p.id);
        var room = m.ident.room;
        if (fade && room.isConnected && room.animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
            room.animate([{ opacity: 0, offset: 0 }], { duration: 200, easing: "cubic-bezier(0.3333, 0.6667, 0.6667, 1)" });
    }

    function dropPicture(p) {
        p.dropped = true;
        if (p.el.parentNode) p.el.parentNode.removeChild(p.el);
    }

    function dropPictures(m) {
        if (m.pic) dropPicture(m.pic);
        if (m.picShown) dropPicture(m.picShown);
        m.pic = m.picShown = null;
    }

    // -- Test Inputs (1281-2357) --

    // The lists the card draws, each a list of objects whose own members
    // change as the device moves.
    var TEST_LISTS = ["RawAxes", "RawButtons", "RawPovs", "KeyboardKeys", "AnalogKeys", "BlissBoxPressure",
        "NfcTags", "ConsumerButtons", "HandheldButtons", "VoicePhrases"];
    // The kinds of device whose readout shows no axes (1477-1511,
    // 1524-1558) and no numbered buttons (1595-1629, 1637-1671). Each has
    // a view of its own, or none.
    var NO_AXES = ["IsKeyboardDevice", "IsMouseDevice", "IsTouchpadDevice", "IsMidiDevice", "IsAnalogKeyboardDevice",
        "IsNfcDevice", "IsMicrophoneDevice", "IsConsumerDevice", "IsHeadsetMotionDevice", "ShowNamedButtons", "IsSystemMotionDevice"];
    var NO_BUTTONS = ["IsKeyboardDevice", "IsMouseDevice", "IsMidiDevice", "IsAnalogKeyboardDevice", "IsNfcDevice",
        "IsMicrophoneDevice", "IsConsumerDevice", "IsHeadsetMotionDevice", "ShowNamedButtons", "IsSystemMotionDevice", "IsHeadTrackerDevice"];
    // The touchpad dots' fills (2175-2184, 2201-2210), and the Falcon's
    // (1467). XAML writes the alpha first and CSS last: #CCFF6600 is
    // #FF6600CC here.
    var TOUCH_FILLS = ["#FF6600CC", "#0066FFCC", "#4CAF50CC", "#BA68C8CC", "#FFEB3BCC"];

    var SVG_NS = "http://www.w3.org/2000/svg";
    function svgEl(tag, attrs, parent) {
        var e = document.createElementNS(SVG_NS, tag);
        if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
        if (parent) parent.appendChild(e);
        return e;
    }
    function setAttr(e, name, value) {
        var v = String(value);
        if (e.getAttribute(name) !== v) e.setAttribute(name, v);
    }
    function anyOf(vm, names) { return names.some(function (n) { return vm[n] === true; }); }
    function num(v) { return typeof v === "number" && isFinite(v) ? v : 0; }
    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

    // The standard formats F3 and P0 as .NET writes them in English, from
    // the kit's F (pages/pad-kit.js, fixedF): P0 is the value's F2 with
    // its point taken out, as pages/pad-rumble.js writes it.
    function fixed3(v) {
        var K = window.BoxPadKit;
        return typeof v === "number" && isFinite(v) && K ? K.fixedF(v, 3) : "";
    }
    function percent(v) {
        var K = window.BoxPadKit;
        if (typeof v !== "number" || !isFinite(v) || !K) return "";
        var n = parseInt(K.fixedF(Math.abs(v), 2).replace(".", ""), 10);
        return (v < 0 || (v === 0 && 1 / v < 0) ? "-" : "") + n + "%";
    }

    // ActivityBar (App.xaml 1254-1275) in the cold blue, as the card sets
    // each one: a track 6 tall on the field fill inside a soft hairline,
    // corners 3, the indicator 1 in with corners 2. A ProgressBar from 0
    // to 1: the indicator takes the value's share of the track. name is
    // the bar's name for a screen reader.
    function activityBar(name) {
        var bar = S.h("div", "dv-activity");
        bar.setAttribute("role", "progressbar");
        if (name) bar.setAttribute("aria-label", name);
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", "1");
        var fill = S.h("div", "dv-activity-fill");
        bar.appendChild(fill);
        bar.share = null;
        bar.draw = function (v) {
            var t = clamp(num(v), 0, 1);
            if (bar.share === t) return;
            bar.share = t;
            fill.style.setProperty("--share", String(t));
            bar.setAttribute("aria-valuenow", String(t));
        };
        bar.draw(0);
        return bar;
    }

    // RawSectionLabel (126-128): DeviceSectionTitle, the board's heading of
    // the second level, 8 over it and 6 under it.
    function rawLabel(text) {
        var e = S.h("h2", "dv-rawlabel", text || "");
        return e;
    }

    // TestCard (1293-2357): a CardBorder 12 over the next card, shown while
    // ShowTestCard holds. Its title at 15 on lines of 21.75, 4 over what
    // follows, then the gamepad test, the full readout's own place, and
    // More. The readout stands under More for a device in SDL's gamepad
    // layout and in its own place for any other (PlaceRawView, xaml.cs
    // 374-380).
    function testCard(m) {
        var t = m.test = { lists: {} };
        t.el = S.h("div", "card-border dv-test");
        t.el.appendChild(S.h("div", "dv-test-title", W.Devices_RawInputState));
        t.el.appendChild(gamepadTest(t));
        // RawPlainHost (2323).
        t.plainHost = S.h("div", "dv-rawhost");
        t.el.appendChild(t.plainHost);
        t.raw = rawView(t);
        // TestMore (2328-2355): a gamepad's full readout, which its hint
        // names (2335-2337), and the device's controls by the names scripts
        // use (2350-2353, DeviceRowViewModel.ScriptId.cs 20-47), which the
        // hint names for a device whose readout is the card's body (2333).
        // One with neither shows no More (2338-2344). The names show only
        // where the box offers scripts (S.outsidePrograms).
        t.more = S.h("div");
        t.more.setAttribute("data-ui", "MoreRow");
        t.more.setAttribute("data-state-key", "Devices.TestInputs.More");
        t.more.setAttribute("data-header", W.Common_More);
        t.more.setAttribute("data-hint", W.Devices_More_TestInputs);
        var stack = S.h("div", "dv-morestack");
        // RawMoreHost (2349).
        t.moreHost = S.h("div", "dv-rawhost");
        stack.appendChild(t.moreHost);
        t.names = S.h("div", "dv-scriptnames");
        stack.appendChild(t.names);
        t.more.appendChild(stack);
        t.el.appendChild(t.more);
        t.plainHost.appendChild(t.raw);
        t.gamepad = false;
        return t.el;
    }

    // GamepadTest (1299-1450): 8 over it, 8 from the end and 4 under it,
    // shown while ShowGamepadTest holds. A FlexLinePanel (Gap 16, LineGap
    // 14) holds the two sticks and the triggers, which take 130 at the
    // least and the rest of the line. Then the buttons held now.
    function gamepadTest(t) {
        t.pad = S.h("div", "dv-gamepad");
        var line = S.h("div", "dv-testline");
        t.left = stickRing(W.Stick_LeftThumbstick);
        t.right = stickRing(W.Stick_RightThumbstick);
        line.appendChild(t.left.el);
        line.appendChild(t.right.el);
        var triggers = S.h("div", "dv-triggers");
        t.lt = triggerRow(W.Btn_LeftTrigger);
        t.rt = triggerRow(W.Btn_RightTrigger);
        triggers.appendChild(t.lt.el);
        triggers.appendChild(t.rt.el);
        line.appendChild(triggers);
        t.pad.appendChild(line);
        // PressedLine (1429-1449): a WrapPanel 14 under the line, the lead
        // and the tail of its format around the names, each name on a chip,
        // and None while nothing is held.
        var pressed = S.h("div", "dv-pressed");
        t.lead = S.h("div", "dv-devlabel dv-pressed-lead");
        t.chips = S.h("div", "dv-pressed-chips");
        t.none = S.h("div", "dv-pressed-none", W.Common_None);
        t.tail = S.h("div", "dv-devlabel dv-pressed-tail");
        pressed.appendChild(t.lead);
        pressed.appendChild(t.chips);
        pressed.appendChild(t.none);
        pressed.appendChild(t.tail);
        t.chipsKey = null;
        t.pad.appendChild(pressed);
        return t.pad;
    }

    // A stick (1311-1337, 1338-1364): a picture named for the stick whose
    // help text says where the stick is, "X {0:P0}, Y {1:P0}". In a square
    // of 84, the ring 80 across in the ground's fill inside a line of 1.5,
    // a cross and a half-way ring at 1 in the soft line, then a line from
    // the middle to the stick's place, cold at 0.6 on 1.5 with round ends,
    // and the dot, 12 across in cold. NormToCanvasConverter
    // (Converter/NormToCanvasConverter.cs) puts the line's end at the
    // value times 80, held to the square, and the dot's corner at the value
    // times 80 less 6, held to 0 and 68. WPF draws a shape's line inside
    // its box, so the ring's circle stands half its line in.
    function stickRing(name) {
        var r = { x: null, y: null, help: null };
        r.el = S.h("div", "dv-stick");
        // Left to right in any language (1318 and 1342).
        r.el.dir = "ltr";
        r.el.setAttribute("role", "img");
        r.el.setAttribute("aria-label", name);
        var s = svgEl("svg", { width: 84, height: 84, viewBox: "0 0 84 84", "aria-hidden": "true", focusable: "false" }, r.el);
        var g = svgEl("g", { transform: "translate(2 2)" }, s);
        svgEl("circle", { "class": "dv-stick-ring", cx: 40, cy: 40, r: 39.25 }, g);
        svgEl("path", { "class": "dv-stick-marks", d: "M40,4 V76 M4,40 H76 M60,40 A20,20 0 1 1 20,40 A20,20 0 1 1 60,40" }, g);
        r.line = svgEl("line", { "class": "dv-stick-line", x1: 40, y1: 40, x2: 0, y2: 0 }, g);
        r.dot = svgEl("circle", { "class": "dv-stick-dot", cx: 6, cy: 6, r: 6 }, g);
        return r;
    }

    function drawStick(r, x, y) {
        if (r.x === x && r.y === y) return;
        r.x = x;
        r.y = y;
        // The converter answers 0 for a value that is not a number.
        var nx = typeof x === "number" ? x : NaN, ny = typeof y === "number" ? y : NaN;
        setAttr(r.line, "x2", isNaN(nx) ? 0 : clamp(nx * 80, 0, 80));
        setAttr(r.line, "y2", isNaN(ny) ? 0 : clamp(ny * 80, 0, 80));
        setAttr(r.dot, "cx", (isNaN(nx) ? 0 : clamp(nx * 80 - 6, 0, 68)) + 6);
        setAttr(r.dot, "cy", (isNaN(ny) ? 0 : clamp(ny * 80 - 6, 0, 68)) + 6);
        var help = "X " + percent(x) + ", Y " + percent(y);
        if (r.help !== help) {
            r.help = help;
            r.el.setAttribute("aria-description", help);
        }
    }

    // A trigger (1368-1425): its name in DeviceLabel, trimmed, and how far
    // it is pulled as a whole percent at 12 with tabular figures, 8 from
    // the name, cold while it is pulled at all and tertiary at 0. The bar
    // spans both, 6 under them. The first trigger stands 12 over the
    // second.
    function triggerRow(name) {
        var r = { value: null };
        r.el = S.h("div", "dv-trigger");
        r.name = S.h("div", "dv-devlabel dv-trigger-name", name);
        r.text = S.h("div", "dv-trigger-value");
        r.bar = activityBar(name);
        r.el.appendChild(r.name);
        r.el.appendChild(r.text);
        r.el.appendChild(r.bar);
        return r;
    }

    function drawTrigger(r, v) {
        if (r.value === v) return;
        r.value = v;
        r.bar.draw(v);
        setText(r.text, percent(v));
        r.text.classList.toggle("rest", v === 0);
    }

    // RawFullView (1454-2321): the readout of every axis, button and
    // sensor, 6 over it and 8 from the end. Each part shows for the kinds
    // of device whose readout it is.
    function rawView(t) {
        var v = S.h("div", "dv-raw");
        // The Falcon's handle (1458-1470): a square of 100 on the field fill
        // inside the line, corners 6, the handle a dot 14 across.
        t.falcon = S.h("div", "dv-rawpart");
        t.falcon.appendChild(rawLabel(W.Devices_FalconHandle));
        t.falconBox = S.h("div", "dv-rawfield dv-falconbox");
        t.falconDot = touchDot(0);
        t.falconBox.appendChild(t.falconDot);
        t.falcon.appendChild(t.falconBox);
        v.appendChild(t.falcon);
        // Axes (1473-1585): each axis's name in a column as wide as the
        // longest, 56 at the least and 160 at the most, then its bar and
        // its raw value in a column of 52.
        t.axesLabel = rawLabel(W.Devices_Axes);
        v.appendChild(t.axesLabel);
        t.axes = S.h("div", "dv-axes");
        v.appendChild(t.axes);
        // Buttons (1591-1700): a round cell 24 across for each, 1 around
        // it, its number at 12, tipped "Button n".
        t.buttonsLabel = rawLabel(W.Devices_Buttons);
        v.appendChild(t.buttonsLabel);
        t.buttons = S.h("div", "dv-wrap dv-buttons");
        v.appendChild(t.buttons);
        // NFC tags (1703-1738).
        t.nfc = S.h("div", "dv-rawpart");
        t.nfc.appendChild(rawLabel(W.Nfc_Title));
        t.nfcRows = S.h("div", "dv-namedrows");
        t.nfc.appendChild(t.nfcRows);
        v.appendChild(t.nfc);
        // Consumer Control (1740-1766): a chip for each named button.
        t.consumer = S.h("div", "dv-rawpart");
        t.consumer.appendChild(rawLabel(W.Devices_Buttons));
        t.consumerChips = S.h("div", "dv-wrap");
        t.consumer.appendChild(t.consumerChips);
        v.appendChild(t.consumer);
        // Key Depth (1771-1810): the hint until a key has been pressed, then
        // a chip for each key with its depth.
        t.analog = S.h("div", "dv-rawpart");
        t.analog.appendChild(rawLabel(W.Devices_AnalogKeys));
        t.analogHint = S.h("div", "dv-analoghint", W.Devices_AnalogKeysHint);
        t.analog.appendChild(t.analogHint);
        t.analogChips = S.h("div", "dv-wrap");
        t.analog.appendChild(t.analogChips);
        v.appendChild(t.analog);
        // DualShock 2 Pressure (1821-1857).
        t.bliss = S.h("div", "dv-rawpart");
        t.bliss.appendChild(rawLabel(W.Devices_BlissBoxPressure));
        t.blissChips = S.h("div", "dv-wrap");
        t.bliss.appendChild(t.blissChips);
        v.appendChild(t.bliss);
        // Keyboard (1859-1909): the layout's keys on a canvas of 556 by 136
        // in a Viewbox that only shrinks it, at the readout's start.
        t.keyboardLabel = rawLabel(W.Devices_Keyboard);
        v.appendChild(t.keyboardLabel);
        t.keyboard = svgEl("svg", { "class": "dv-keyboard", viewBox: "0 0 556 136", role: "img", "aria-label": W.Devices_Keyboard }, v);
        t.keyboardKeys = svgEl("g", null, t.keyboard);
        // Mouse (1911-1941): the mouse's drawing in a Viewbox 280 tall at
        // the most that only shrinks it, at the readout's start.
        t.mouseLabel = rawLabel(W.Devices_Mouse);
        v.appendChild(t.mouseLabel);
        t.mouse = mousePicture();
        v.appendChild(t.mouse.el);
        // The keys and the controllers of a MIDI device (1950-1971), each
        // picture 230 tall under its own label. drawMidi fills them.
        t.midi = S.h("div", "dv-rawpart dv-midi");
        v.appendChild(t.midi);
        // D-Pad / POV (1973-2033): a compass 36 across for each hat, then
        // its name, 12 apart.
        t.povsLabel = rawLabel(W.Devices_DPadPOV);
        v.appendChild(t.povsLabel);
        t.povs = S.h("div", "dv-wrap dv-povs");
        v.appendChild(t.povs);
        // The motion sensors (2035-2156): X, Y and Z in three columns on the
        // field fill, each to three places.
        t.gyro = xyzPart(v, W.Devices_Gyroscope, "Gyro");
        t.accel = xyzPart(v, W.Devices_Accelerometer, "Accel");
        t.accelAux = xyzPart(v, W.Devices_AccelAux, "AccelAux");
        t.gyroAux = xyzPart(v, W.Devices_GyroAux, "GyroAux");
        // The touchpads (2158-2212): 100 tall on the field fill, a dot for
        // each finger down.
        t.pad1 = touchPart(v, "Touchpad");
        t.pad2 = touchPart(v, "Pad2");
        // Named buttons (2214-2281): a handheld's learned buttons, and the
        // named rows of other devices.
        t.named = S.h("div", "dv-rawpart");
        t.namedLabel = rawLabel(W.Devices_Buttons);
        t.named.appendChild(t.namedLabel);
        t.namedNone = S.h("div", "dv-namednone", W.Handheld_NoneLearned);
        t.named.appendChild(t.namedNone);
        t.namedRows = S.h("div", "dv-namedrows dv-handheldrows");
        t.named.appendChild(t.namedRows);
        v.appendChild(t.named);
        // Voice Macros (2283-2320).
        t.voice = S.h("div", "dv-rawpart");
        t.voice.appendChild(rawLabel(W.Voice_Title));
        t.voiceRows = S.h("div", "dv-namedrows");
        t.voice.appendChild(t.voiceRows);
        v.appendChild(t.voice);
        return v;
    }

    // A dot 14 across, its corner at the value times the box's width or
    // height less 7 (UpdateTouchpadDots and UpdateFalconDot, xaml.cs
    // 472-528). The box's line is a hairline, so the width the dot reads
    // is the padding box's and two hairlines.
    function touchDot(i) {
        var d = S.h("div", "dv-touchdot");
        d.style.background = TOUCH_FILLS[i];
        d.place = null;
        return d;
    }

    function placeDot(d, x, y) {
        var key = num(x) + "," + num(y);
        if (d.place === key) return;
        d.place = key;
        d.style.setProperty("--x", String(num(x)));
        d.style.setProperty("--y", String(num(y)));
    }

    function xyzPart(parent, word, prefix) {
        var p = { prefix: prefix, values: [] };
        p.label = rawLabel(word);
        parent.appendChild(p.label);
        p.box = S.h("div", "dv-rawfield dv-xyz");
        ["X", "Y", "Z"].forEach(function (axis) {
            var col = S.h("div", "dv-xyzcol");
            col.appendChild(S.h("div", "dv-xyzname", axis));
            var value = S.h("div", "dv-xyzvalue");
            col.appendChild(value);
            p.box.appendChild(col);
            p.values.push(value);
        });
        parent.appendChild(p.box);
        return p;
    }

    function drawXyz(vm, p) {
        var shown = vm["Has" + p.prefix + "Data"] === true;
        p.label.hidden = !shown;
        p.box.hidden = !shown;
        if (!shown) return;
        ["X", "Y", "Z"].forEach(function (axis, i) { setText(p.values[i], fixed3(vm[p.prefix + axis])); });
    }

    function touchPart(parent, prefix) {
        var p = { prefix: prefix, dots: [] };
        p.label = rawLabel("");
        parent.appendChild(p.label);
        p.box = S.h("div", "dv-rawfield dv-touchbox");
        for (var i = 0; i < 5; i++) {
            var d = touchDot(i);
            p.box.appendChild(d);
            p.dots.push(d);
        }
        parent.appendChild(p.box);
        return p;
    }

    function drawTouch(vm, p) {
        var first = p.prefix === "Touchpad";
        var shown = vm[first ? "HasTouchpadData" : "HasSecondTouchpadData"] === true;
        p.label.hidden = !shown;
        p.box.hidden = !shown;
        if (!shown) return;
        setText(p.label, str(vm[first ? "TouchpadLabel" : "Touchpad2Label"]));
        p.dots.forEach(function (d, i) {
            d.hidden = vm[p.prefix + "Down" + i] !== true;
            if (!d.hidden) placeDot(d, vm[p.prefix + "X" + i], vm[p.prefix + "Y" + i]);
        });
    }

    // Keeps a list's views in the order of its objects, making a view for
    // an object new to the list and dropping one whose object left it.
    function syncList(lists, key, box, items, make) {
        var held = lists[key] || (lists[key] = new Map());
        var keep = new Set(), views = [];
        items.forEach(function (item) {
            if (!item || typeof item !== "object") return;
            keep.add(item);
            var v = held.get(item);
            if (!v) {
                v = make(item);
                v.item = item;
                held.set(item, v);
            }
            views.push(v);
        });
        held.forEach(function (v, item) {
            if (keep.has(item)) return;
            if (v.el.parentNode) v.el.parentNode.removeChild(v.el);
            held.delete(item);
        });
        views.forEach(function (v, i) {
            if (box.children[i] !== v.el) box.insertBefore(v.el, box.children[i] || null);
        });
        return views;
    }

    // An axis (1561-1583): its name at 13 in the tertiary color, trimmed
    // and tipped with itself, its bar 4 from each side, and its raw value
    // at 13 in cold, right-aligned with tabular figures.
    function axisView(item) {
        var v = { el: S.h("div", "dv-axis") };
        v.name = S.h("div", "dv-axisname");
        v.bar = activityBar("");
        v.raw = S.h("div", "dv-axisraw");
        v.el.appendChild(v.name);
        v.el.appendChild(v.bar);
        v.el.appendChild(v.raw);
        return v;
    }

    function drawAxis(v) {
        var name = str(v.item.Name);
        if (v.name.textContent !== name) {
            v.name.textContent = name;
            v.name.title = name;
            v.bar.setAttribute("aria-label", name);
        }
        v.bar.draw(v.item.NormalizedValue);
        setText(v.raw, str(v.item.RawValue));
    }

    // A raw cell's edge and words turn cold while its button is held
    // (RawCellBorder and RawCellLabel, 20-53), and a named row's while it
    // is lit (RawCellBorderActive, 35-44).
    function buttonView(item) {
        var v = { el: S.h("div", "dv-rawcell dv-buttoncell") };
        v.num = S.h("div", "dv-cellword");
        v.el.appendChild(v.num);
        return v;
    }

    function drawButton(v) {
        var n = str(v.item.DisplayNumber);
        if (v.num.textContent !== n) {
            v.num.textContent = n;
            v.el.title = W.Pad_Shift_KindButton + " " + n;
        }
        v.el.classList.toggle("held", v.item.IsPressed === true);
    }

    // A named row (1711-1734, 2254-2277, 2293-2316): corners 4, 1 over and
    // under it, 8 and 5 inside, its name at 12, cold while lit, and its
    // UID at 12 in the tertiary color, 8 from the name. A handheld's UID
    // is 220 wide at the most.
    function namedView(item) {
        var v = { el: S.h("div", "dv-rawcell dv-namedrow") };
        v.name = S.h("div", "dv-namedname");
        v.uid = S.h("div", "dv-nameduid");
        v.el.appendChild(v.name);
        v.el.appendChild(v.uid);
        return v;
    }

    function drawNamed(v) {
        setText(v.name, str(v.item.Name));
        setText(v.uid, str(v.item.Uid));
        v.el.classList.toggle("lit", v.item.IsActive === true);
    }

    // A Consumer Control chip (1752-1760): corners 4, 2 around it, 8 and 4
    // inside, its name at 12 in the raw cell's words.
    function consumerView(item) {
        var v = { el: S.h("div", "dv-rawcell dv-consumerchip") };
        v.name = S.h("div", "dv-cellword");
        v.el.appendChild(v.name);
        return v;
    }

    function drawConsumer(v) {
        setText(v.name, str(v.item.Name));
        v.el.classList.toggle("held", v.item.IsPressed === true);
    }

    // A key depth chip (1785-1806): corners 4, 2 around it, 6 and 4
    // inside, 84 wide at the least, the key's name trimmed beside its
    // depth, 4 apart, and the bar 3 under them. A DualShock 2 chip
    // (1833-1853) is 142 wide at the least with its name alone on its
    // line and the bar beside the depth, 6 apart, 2 under the name.
    function depthView(bliss) {
        return function () {
            var v = { el: S.h("div", "dv-rawcell " + (bliss ? "dv-blisschip" : "dv-depthchip")) };
            v.name = S.h("div", "dv-cellword dv-depthname");
            v.depth = S.h("div", "dv-depthtext");
            v.bar = activityBar("");
            if (bliss) {
                v.el.appendChild(v.name);
                var row = S.h("div", "dv-depthrow");
                row.appendChild(v.bar);
                row.appendChild(v.depth);
                v.el.appendChild(row);
            } else {
                var head = S.h("div", "dv-depthrow");
                head.appendChild(v.name);
                head.appendChild(v.depth);
                v.el.appendChild(head);
                v.el.appendChild(v.bar);
            }
            return v;
        };
    }

    function drawDepth(v) {
        var name = str(v.item.Name);
        if (v.name.textContent !== name) {
            v.name.textContent = name;
            v.bar.setAttribute("aria-label", name);
        }
        setText(v.depth, str(v.item.DepthText));
        v.bar.draw(v.item.Depth);
        v.el.classList.toggle("held", v.item.IsPressed === true);
    }

    // A hat (1997-2030): a compass 36 across on the field fill inside the
    // line, a dot 4 across at its middle, and a line of 2.5 in cold from
    // the middle 13 up with a round end, turned to the hat's angle and
    // hidden while the hat is centered. Then "POV " and its number at 12
    // in the tertiary color, 6 from the compass.
    function povView(item) {
        var v = { el: S.h("div", "dv-pov") };
        var s = svgEl("svg", { width: 36, height: 36, viewBox: "0 0 36 36", "aria-hidden": "true", focusable: "false" }, v.el);
        svgEl("circle", { "class": "dv-pov-ring", cx: 18, cy: 18, r: 17.5 }, s);
        svgEl("circle", { "class": "dv-pov-middle", cx: 18, cy: 18, r: 2 }, s);
        // The hand's end is round and its start square: a line with square
        // ends and a dot of its width at the end.
        v.hand = svgEl("g", null, s);
        svgEl("line", { "class": "dv-pov-line", x1: 18, y1: 18, x2: 18, y2: 5 }, v.hand);
        svgEl("circle", { "class": "dv-pov-end", cx: 18, cy: 5, r: 1.25 }, v.hand);
        var name = S.h("div", "dv-povname");
        name.appendChild(document.createTextNode(W.Devices_POV));
        v.index = document.createTextNode("");
        name.appendChild(v.index);
        v.el.appendChild(name);
        v.angle = null;
        return v;
    }

    function drawPov(v) {
        var i = str(v.item.Index);
        if (v.index.data !== i) v.index.data = i;
        var centered = v.item.IsCentered === true;
        if (centered) v.hand.setAttribute("visibility", "hidden");
        else v.hand.removeAttribute("visibility");
        var a = num(v.item.AngleDegrees);
        if (v.angle !== a) {
            v.angle = a;
            v.hand.setAttribute("transform", "rotate(" + a + " 18 18)");
        }
    }

    // A key (1897-1906): the key's place and size from the layout, corners
    // 3, the raw cell's fill and edge, its label at 8 in the middle, tipped
    // with itself. The edge is a line of 1 inside the key.
    function keyView(item) {
        var v = { el: svgEl("g", { "class": "dv-key" }) };
        v.rect = svgEl("rect", { rx: 2.5, ry: 2.5 }, v.el);
        v.text = svgEl("text", { "text-anchor": "middle" }, v.el);
        v.tip = svgEl("title", null, v.el);
        v.box = null;
        return v;
    }

    function drawKey(v) {
        var it = v.item, x = num(it.X), y = num(it.Y), w = num(it.KeyWidth), hgt = num(it.KeyHeight);
        var box = x + "," + y + "," + w + "," + hgt;
        if (v.box !== box) {
            v.box = box;
            setAttr(v.rect, "x", x + 0.5);
            setAttr(v.rect, "y", y + 0.5);
            setAttr(v.rect, "width", Math.max(0, w - 1));
            setAttr(v.rect, "height", Math.max(0, hgt - 1));
            // A TextBlock at 8 in the key's middle: its line is 8 times the
            // face's line spacing tall, 2724 over 2048, and its baseline the
            // face's ascent under the line's top, 2210 over 2048.
            setAttr(v.text, "x", x + w / 2);
            setAttr(v.text, "y", y + (hgt - 8 * 2724 / 2048) / 2 + 8 * 2210 / 2048);
        }
        var label = str(it.Label);
        if (v.text.textContent !== label) {
            v.text.textContent = label;
            v.tip.textContent = label;
        }
        v.el.classList.toggle("held", it.IsPressed === true);
    }

    // MousePreviewControl (MousePreviewControl.xaml.cs): PadForge's one mouse
    // drawing (mouse-glyph.js) on a canvas of the art's width and its height
    // and 6. A held control and a moving dot are the cold input color, and
    // the dot and the arrows carry its glow, blur 8 at 0.45
    // (ThemeLook.InputGlow), while lit.
    function mousePicture() {
        var p = { lit: {} }, glyph = window.BoxMouseGlyph;
        p.el = S.h("div", "dv-mouse");
        p.el.setAttribute("role", "img");
        p.el.setAttribute("aria-label", W.Devices_Mouse);
        var s = svgEl("svg", { viewBox: "0 0 " + glyph.art.W + " " + (glyph.art.H + 6), "aria-hidden": "true", focusable: "false" }, p.el);
        var defs = svgEl("defs", null, s);
        var glow = svgEl("filter", { id: "dv-mouse-glow", x: "-100%", y: "-100%", width: "300%", height: "300%",
            "color-interpolation-filters": "sRGB" }, defs);
        svgEl("feGaussianBlur", { "in": "SourceAlpha", stdDeviation: 8 / 3, result: "b" }, glow);
        svgEl("feFlood", { "class": "dv-mouse-glowcolor", "flood-opacity": 0.45, result: "c" }, glow);
        svgEl("feComposite", { "in": "c", in2: "b", operator: "in", result: "g" }, glow);
        var merge = svgEl("feMerge", null, glow);
        svgEl("feMergeNode", { "in": "g" }, merge);
        svgEl("feMergeNode", { "in": "SourceGraphic" }, merge);
        var parts = glyph.build(s, defs, false);
        Object.keys(parts).forEach(function (k) { p[k] = parts[k]; });
        p.key = null;
        return p;
    }

    // OnRendering (MousePreviewControl.xaml.cs 104-187): the buttons are
    // the first five raw buttons, left, middle, right, back and forward.
    // The dot moves 23 from the ring's middle at a full motion, and lights
    // past 0.01. A scroll lights its arrow at 0.3 and 0.7 of its strength,
    // grown by 0.4 of it about the arrow.
    function drawMouse(vm, p) {
        var b = arr(vm.RawButtons);
        function held(i) { return !!b[i] && b[i].IsPressed === true; }
        var mx = num(vm.MouseMotionX), my = num(vm.MouseMotionY), scroll = num(vm.MouseScrollIntensity);
        var key = [held(0), held(1), held(2), held(3), held(4), mx, my, scroll].join(",");
        if (p.key === key) return;
        p.key = key;
        var cold = "var(--ColdInputBrush)", ART = window.BoxMouseGlyph.art;
        p.lmb.style.fill = held(0) ? cold : "";
        p.rmb.style.fill = held(2) ? cold : "";
        p.wheel.style.fill = held(1) ? cold : "";
        p.x1.style.fill = held(3) ? cold : "";
        p.x2.style.fill = held(4) ? cold : "";
        var deflect = ART.MOVE / 2 - 8;
        p.dot.setAttribute("cx", ART.CX + mx * deflect);
        p.dot.setAttribute("cy", ART.CY - my * deflect);
        var moving = Math.abs(mx) > 0.01 || Math.abs(my) > 0.01;
        p.dot.style.fill = moving ? cold : "";
        if (moving) p.dot.setAttribute("filter", "url(#dv-mouse-glow)");
        else p.dot.removeAttribute("filter");
        var strength = Math.min(Math.abs(scroll), 1);
        function arrow(e, lit, y) {
            if (lit) {
                e.style.fill = cold;
                e.setAttribute("opacity", 0.3 + 0.7 * strength);
                var k = 1 + 0.4 * strength;
                e.setAttribute("transform", "translate(" + ART.CX + " " + y + ") scale(" + k + ") translate(" + (-ART.CX) + " " + (-y) + ")");
                e.setAttribute("filter", "url(#dv-mouse-glow)");
            } else {
                e.style.fill = "";
                e.removeAttribute("opacity");
                e.removeAttribute("transform");
                e.removeAttribute("filter");
            }
        }
        arrow(p.up, scroll > 0.01, ART.WHEEL_TOP + 9);
        arrow(p.down, scroll < -0.01, ART.WHEEL_BOTTOM - 9);
    }

    // Listens to each object of the card's lists, once for each list the
    // box sends.
    function hearTest(m) {
        m.testSubs.forEach(function (stop) { stop(); });
        m.testSubs = [];
        var md = model(), vm = m.vm;
        if (!vm) return;
        TEST_LISTS.forEach(function (key) {
            arr(vm[key]).forEach(function (item) {
                if (!item || typeof item !== "object" || item.$id === undefined) return;
                m.testSubs.push(md.on(item, "*", function () {
                    m.dirty.test = true;
                    schedule(m);
                }));
            });
        });
    }

    function drawTest(m) {
        var vm = m.vm, t = m.test, r = selectedRow(m);
        t.el.hidden = !(r && vm.ShowTestCard === true);
        if (t.el.hidden) return;
        var gamepad = vm.ShowGamepadTest === true;
        // PlaceRawView (xaml.cs 374-380).
        if (t.gamepad !== gamepad || !t.raw.parentNode) {
            t.gamepad = gamepad;
            (gamepad ? t.moreHost : t.plainHost).appendChild(t.raw);
        }
        t.pad.hidden = !gamepad;
        if (gamepad) {
            drawStick(t.left, vm.TestLeftX, vm.TestLeftY);
            drawStick(t.right, vm.TestRightX, vm.TestRightY);
            drawTrigger(t.lt, vm.TestLeftTrigger);
            drawTrigger(t.rt, vm.TestRightTrigger);
            setText(t.lead, str(vm.TestPressedLead));
            setText(t.tail, str(vm.TestPressedTail));
            t.none.hidden = vm.NothingPressed !== true;
            var names = arr(vm.TestPressed).map(str);
            var chipsKey = names.join("\n");
            if (t.chipsKey !== chipsKey) {
                t.chipsKey = chipsKey;
                t.chips.textContent = "";
                names.forEach(function (n) {
                    var chip = S.h("div", "dv-pressed-chip");
                    chip.appendChild(S.h("div", "dv-pressed-word", n));
                    t.chips.appendChild(chip);
                });
            }
        }
        drawRaw(m, vm, t);
        // TestMore (2331-2346).
        var named = S.outsidePrograms() && r.HasScriptControlNames === true;
        t.more.hidden = !gamepad && !named;
        t.names.hidden = !named;
        setText(t.names, str(r.ScriptControlNames));
        var hint = gamepad ? W.Devices_More_TestInputs : W.Devices_More_ScriptNames;
        if (t.more.getAttribute("data-hint") !== hint) {
            t.more.setAttribute("data-hint", hint);
            UI.refresh(t.more);
        }
    }

    function drawRaw(m, vm, t) {
        var lists = t.lists;
        t.falcon.hidden = vm.IsFalconDevice !== true;
        if (!t.falcon.hidden) placeDot(t.falconDot, vm.FalconDotX, vm.FalconDotY);

        var noAxes = anyOf(vm, NO_AXES), noButtons = anyOf(vm, NO_BUTTONS);
        t.axesLabel.hidden = vm.HasRawData !== true || noAxes;
        t.axes.hidden = noAxes;
        if (!noAxes) syncList(lists, "axes", t.axes, arr(vm.RawAxes), axisView).forEach(drawAxis);
        t.buttonsLabel.hidden = vm.HasRawData !== true || noButtons;
        t.buttons.hidden = noButtons;
        if (!noButtons) syncList(lists, "buttons", t.buttons, arr(vm.RawButtons), buttonView).forEach(drawButton);

        t.nfc.hidden = vm.IsNfcDevice !== true;
        if (!t.nfc.hidden) syncList(lists, "nfc", t.nfcRows, arr(vm.NfcTags), namedView).forEach(drawNamed);
        t.consumer.hidden = vm.IsConsumerDevice !== true;
        if (!t.consumer.hidden) syncList(lists, "consumer", t.consumerChips, arr(vm.ConsumerButtons), consumerView).forEach(drawConsumer);
        t.analog.hidden = vm.IsAnalogKeyboardDevice !== true;
        if (!t.analog.hidden) {
            t.analogHint.hidden = vm.HasAnalogKeys === true;
            syncList(lists, "analog", t.analogChips, arr(vm.AnalogKeys), depthView(false)).forEach(drawDepth);
        }
        t.bliss.hidden = vm.HasBlissBoxPressure !== true;
        if (!t.bliss.hidden) syncList(lists, "bliss", t.blissChips, arr(vm.BlissBoxPressure), depthView(true)).forEach(drawDepth);

        var keyboard = vm.IsKeyboardDevice === true;
        t.keyboardLabel.hidden = !keyboard;
        // An SVG element has no hidden property, and its attribute takes
        // the page's rule for it (shell.css, [hidden]).
        if (keyboard) t.keyboard.removeAttribute("hidden");
        else t.keyboard.setAttribute("hidden", "");
        if (keyboard) syncList(lists, "keys", t.keyboardKeys, arr(vm.KeyboardKeys), keyView).forEach(drawKey);

        var mouse = vm.IsMouseDevice === true;
        t.mouseLabel.hidden = !mouse;
        t.mouse.el.hidden = !mouse;
        if (mouse) drawMouse(vm, t.mouse);

        drawMidi(vm, t);

        var povs = arr(vm.RawPovs);
        t.povsLabel.hidden = povs.length === 0;
        syncList(lists, "povs", t.povs, povs, povView).forEach(drawPov);

        drawXyz(vm, t.gyro);
        drawXyz(vm, t.accel);
        drawXyz(vm, t.accelAux);
        drawXyz(vm, t.gyroAux);
        drawTouch(vm, t.pad1);
        drawTouch(vm, t.pad2);

        t.named.hidden = vm.ShowNamedButtons !== true;
        if (!t.named.hidden) {
            var handheld = vm.IsHandheldDevice === true, rows = arr(vm.HandheldButtons);
            setText(t.namedLabel, handheld ? W.Handheld_Title : W.Devices_Buttons);
            t.namedNone.hidden = !(handheld && rows.length === 0);
            syncList(lists, "named", t.namedRows, rows, namedView).forEach(drawNamed);
        }
        t.voice.hidden = vm.ShowVoicePhrases !== true;
        if (!t.voice.hidden) syncList(lists, "voice", t.voiceRows, arr(vm.VoicePhrases), namedView).forEach(drawNamed);
    }

    // The two pictures of a MIDI device, made when the first one is picked,
    // as BindInput builds them (DevicesPage.xaml.cs 427-441). MidiReadout is
    // what the box sees each frame of what they read there.
    function drawMidi(vm, t) {
        t.midi.hidden = vm.IsMidiDevice !== true;
        if (t.midi.hidden) return;
        if (!t.midiParts) {
            t.midiParts = [["notes", W.Preview_NoteOutputs], ["controls", W.Preview_CCOutputs]].map(function (p) {
                t.midi.appendChild(rawLabel(p[1]));
                return BoxMidiPreview.input(t.midi, p[0], p[1]);
            });
        }
        t.midiParts.forEach(function (p) { p.apply(vm.MidiReadout); });
    }

    // -- SDL Mapping (2359-2502) --

    // The card's view model, the device view model's SdlMapping (the card's
    // DataContext, 2367), PadForge's SdlMappingCard, or null.
    function sdlOf(m) {
        var c = m.vm ? m.vm.SdlMapping : null;
        return c && typeof c === "object" && c.$id !== undefined ? c : null;
    }

    // A detail row (DockPanel, Margin 0,5): DetailKey (114-120), then
    // DetailValue (121-125), which takes the rest of the row.
    function detailRow(parent, key) {
        var row = S.h("div", "dv-detail");
        row.appendChild(S.h("div", "dv-small dv-detail-key", key));
        var value = S.h("div", "dv-small dv-detail-value");
        row.appendChild(value);
        parent.appendChild(row);
        return { row: row, value: value };
    }

    // A DeviceButton (57-62) on the card, its tooltip as its title. A click
    // goes to the card the page shows.
    function sdlButton(m, line, words, tip, act) {
        var b = cardButton(m, "dv-devbutton", null, words, tip, function () {
            var card = sdlOf(m);
            if (card) act(card);
        });
        line.appendChild(b);
        return b;
    }

    function sdlCall(card, command) {
        if (hasCommand(card, command)) model().invoke(card, command);
    }

    // SdlMappingCard (2366-2502): a CardBorder 20 in at the left, 14 over,
    // 12 at the right and under, and 12 over the card after it, shown while
    // ShowCard holds. Its title at 15 on lines of 21.75, 8 over what
    // follows (2370-2372). Then Read as, From while ShowFrom holds, in the
    // text-safe ember while the row is the user's own (FromIsYours), and
    // the ID while ShowId holds (2373-2395). Then the buttons (2396-2421),
    // the note that Remove Mine puts back the rows from before while the
    // row is the user's own (2422-2425), the result, which a screen reader
    // hears as it changes (2426-2429, Common/LiveText.cs), and More
    // (2430-2500).
    function sdlCard(m) {
        var c = m.sdl = { choices: [], choicesKey: null, pickedAt: null, placesKey: null, settle: 0 };
        c.el = S.h("div", "card-border dv-sdl");
        c.el.hidden = true;
        c.el.appendChild(S.h("div", "dv-test-title", W.SdlMapping_Title));
        c.readAs = detailRow(c.el, W.SdlMapping_ReadAs);
        c.from = detailRow(c.el, W.SdlMapping_From);
        // The ID is the same token in every language (2391).
        c.id = detailRow(c.el, W.SdlMapping_Id);

        // The buttons (FlexLinePanel, Gap 8, LineGap 8, 10 under the rows).
        // Copy SDL Mapping runs the card's CopyCommand through the box's
        // Copy, which sends the row to this page's clipboard when the copy
        // lands. Remove Mine is the card's RemoveMineCommand, and Paste,
        // Find and Guess open the dialog (DevicesPage.xaml.cs 950-977),
        // which pages/devices-sdl.js shows.
        var line = S.h("div", "dv-sdl-line");
        c.copy = sdlButton(m, line, W.SdlMapping_Copy, W.SdlMapping_CopyTip, function (card) { sdlCall(card, "Copy"); });
        c.removeMine = sdlButton(m, line, W.SdlMapping_RemoveMine, W.SdlMapping_RemoveMineNote, function (card) {
            sdlCall(card, "RemoveMineCommand");
        });
        c.paste = sdlButton(m, line, W.SdlMapping_Paste, W.SdlMapping_PasteTip, sdlPaste);
        c.find = sdlButton(m, line, W.SdlMapping_Find, W.SdlMapping_FindTip, function (card) { sdlCall(card, "SdlFind_Click"); });
        c.guess = sdlButton(m, line, W.SdlMapping_Guess, W.SdlMapping_GuessTip, function (card) { sdlCall(card, "SdlGuess_Click"); });
        c.el.appendChild(line);
        c.mineNote = S.h("div", "dv-small dv-sdl-note", W.SdlMapping_RemoveMineNote);
        c.el.appendChild(c.mineNote);
        c.result = S.h("div", "dv-small dv-sdl-note dv-sdl-result");
        c.result.setAttribute("aria-live", "polite");
        c.el.appendChild(c.result);

        // More (2430-2434), kept open or closed under its StateKey, with
        // the card's MoreHint as its hint, shown while ShowMore holds. What
        // it holds stands 4 over and under and 8 from the end (2435).
        c.more = S.h("div");
        c.more.setAttribute("data-ui", "MoreRow");
        c.more.setAttribute("data-state-key", "Devices.SdlMapping.More");
        c.more.setAttribute("data-header", W.Common_More);
        c.more.setAttribute("data-hint", "");
        var stack = S.h("div", "dv-sdl-morestack");

        // The controller the places are read for (2436-2439): a ComboBox of
        // the controllers the device is on, by their names
        // (SdlControllerChoice.ToString, SdlMappingCard.cs 28-31), its pick
        // the card's PickedController, at the left, 160 wide at the least
        // and 10 over what follows, shown while ShowControllerPicker holds.
        c.pickerWrap = S.h("div", "dv-sdl-picker");
        c.picker = S.h("select");
        c.picker.setAttribute("data-ui", "ComboBox");
        c.picker.setAttribute("aria-label", W.SdlMapping_Controller);
        c.picker.style.minWidth = "160px";
        c.pickerWrap.appendChild(c.picker);
        stack.appendChild(c.pickerWrap);
        listen(m, c.picker, "change", function () { sdlPick(m); });

        // The places' head (2440-2451), shown while ShowPlaces holds: three
        // columns of one width, each a DetailKey as wide as its words.
        c.head = S.h("div", "dv-sdl-places-head");
        c.placesHeader = S.h("div", "dv-small dv-detail-key");
        c.head.appendChild(c.placesHeader);
        c.head.appendChild(S.h("div", "dv-small dv-detail-key", W.SdlMapping_Col_InputNow));
        c.head.appendChild(S.h("div", "dv-small dv-detail-key", W.SdlMapping_Col_RowSays));
        stack.appendChild(c.head);
        // The places (2452-2478), 4 under the head (drawSdlPlaces).
        c.places = S.h("div", "dv-sdl-places");
        stack.appendChild(c.places);
        // The row's fields no control of SDL's layout takes (2479-2482),
        // shown while ShowUnused holds: DeviceSmall in the secondary text,
        // wrapping, 8 under the places.
        c.unused = S.h("div", "dv-small dv-sdl-unused");
        stack.appendChild(c.unused);
        // The row (2483-2487), shown while ShowRow holds: its label, a
        // DetailKey as wide as its words, 10 over it and 4 under it, then
        // the row as a DetailValue.
        c.rowLabel = S.h("div", "dv-small dv-detail-key dv-sdl-rowlabel", W.SdlMapping_TheRow);
        stack.appendChild(c.rowLabel);
        c.rowText = S.h("div", "dv-small dv-detail-value");
        stack.appendChild(c.rowText);
        // Map Again, the card's MapAgainCommand, shown while ShowMapAgain
        // holds, and Community Database Page, which opens the community's
        // page on this computer, where DevicesPage.xaml.cs 979-986 opens it
        // in the PC's browser (2488-2498).
        var line2 = S.h("div", "dv-sdl-line");
        c.mapAgain = sdlButton(m, line2, W.SdlMapping_MapAgain, W.SdlMapping_MapAgainTip, function (card) {
            sdlCall(card, "MapAgainCommand");
        });
        c.community = sdlButton(m, line2, W.SdlMapping_CommunityLink, null, function () {
            window.open(SDL_COMMUNITY_PAGE, "_blank", "noopener,noreferrer");
        });
        stack.appendChild(line2);
        c.more.appendChild(stack);
        c.el.appendChild(c.more);
        return c.el;
    }

    // Paste SDL Mapping (2407-2411, DevicesPage.xaml.cs 950-956). The
    // dialog opens with the clipboard's text when that text passes the
    // check (SdlMappingDialog.xaml.cs 97-105). This computer's clipboard,
    // where the browser lets the page read it, goes on the box's first
    // (SetClipboardText), as a paste on Windows reads what another
    // program copied. Where the browser does not, or the read or its
    // upload fails, the dialog takes what the box's clipboard holds.
    function sdlPaste(card) {
        var md = model(), root = md ? md.root() : null, clip = navigator.clipboard;
        if (!md || !hasCommand(card, "SdlPaste_Click")) return;
        function open() { md.invoke(card, "SdlPaste_Click"); }
        if (!window.isSecureContext || !clip || !clip.readText || !hasCommand(root, "SetClipboardText")) {
            open();
            return;
        }
        clip.readText().then(function (text) {
            return fetch("/transfer/", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                headers: { "X-PadForge-Paste": "1" },
                body: text
            }).then(function (r) {
                return r.status === 200 ? r.json() : null;
            }).then(function (answer) {
                if (answer && typeof answer.token === "string") md.invoke(root, "SetClipboardText", { token: answer.token });
            });
        }).then(open, open);
    }

    // A controller picked in the list: PickedController on the card, as
    // its TwoWay binding writes it (2436). The list shows the box's pick
    // again a moment later, as a binding reads its source back after
    // writing it, since a set the box cannot apply comes back with nothing
    // (pages/pad-kit.js, Source.settle).
    function sdlPick(m) {
        var c = m.sdl, card = sdlOf(m), i = c.picker.selectedIndex;
        if (!card || i < 0 || i >= c.choices.length) return;
        model().set(card, "PickedController", c.choices[i]);
        window.clearTimeout(c.settle);
        c.settle = window.setTimeout(function () {
            if (mounted !== m) return;
            c.pickedAt = null;
            m.dirty.sdl = true;
            schedule(m);
        }, SETTLE_MS);
    }

    // A button shows while its Visibility binding holds, and takes a click
    // while the box offers what it runs.
    function sdlShow(b, shown, offered) {
        b.hidden = !shown;
        b.disabled = !offered;
    }

    // What Read as says. A row SDL makes for a device one of its own drivers
    // reads is named "*", which stands for the device's own name
    // (SDL_GetGamepadName), so the page says that name in its place.
    function sdlReadAs(m, card) {
        var said = str(card.ReadAsText), row = m.vm.SelectedDevice;
        var name = row && typeof row === "object" ? str(row.DeviceName) : "";
        return name && said === S.format(W.SdlMapping_Gamepad_Format, "*") ? S.format(W.SdlMapping_Gamepad_Format, name) : said;
    }

    function drawSdl(m) {
        var c = m.sdl, card = sdlOf(m);
        c.el.hidden = !(card && card.ShowCard === true);
        if (c.el.hidden) return;
        setText(c.readAs.value, sdlReadAs(m, card));
        c.from.row.hidden = card.ShowFrom !== true;
        setText(c.from.value, str(card.FromText));
        c.from.value.classList.toggle("yours", card.FromIsYours === true);
        c.id.row.hidden = card.ShowId !== true;
        setText(c.id.value, str(card.IdText));
        sdlShow(c.copy, card.ShowCopy === true, hasCommand(card, "Copy"));
        sdlShow(c.removeMine, card.HasMine === true, hasCommand(card, "RemoveMineCommand"));
        sdlShow(c.paste, card.ShowPaste === true, hasCommand(card, "SdlPaste_Click"));
        sdlShow(c.find, true, hasCommand(card, "SdlFind_Click"));
        sdlShow(c.guess, card.ShowGuess === true, hasCommand(card, "SdlGuess_Click"));
        c.mineNote.hidden = card.HasMine !== true;
        c.result.hidden = card.ShowResult !== true;
        setText(c.result, str(card.Result));
        c.more.hidden = card.ShowMore !== true;
        var hint = str(card.MoreHint);
        if (c.more.getAttribute("data-hint") !== hint) {
            c.more.setAttribute("data-hint", hint);
            UI.refresh(c.more);
        }
        drawSdlPicker(c, card);
        var places = card.ShowPlaces === true;
        c.head.hidden = !places;
        c.places.hidden = !places;
        setText(c.placesHeader, str(card.PlacesHeader));
        drawSdlPlaces(c, arr(card.Places));
        c.unused.hidden = card.ShowUnused !== true;
        setText(c.unused, str(card.UnusedText));
        c.rowLabel.hidden = card.ShowRow !== true;
        c.rowText.hidden = card.ShowRow !== true;
        setText(c.rowText, str(card.RowText));
        sdlShow(c.mapAgain, card.ShowMapAgain === true, hasCommand(card, "MapAgainCommand"));
    }

    // The list's controllers, made again when they change, and its pick,
    // the one PickedController names. SdlControllerChoice is a record, so
    // a choice of the same slot and name is the same choice, as WPF's
    // Selector finds the item it equals.
    function drawSdlPicker(c, card) {
        c.pickerWrap.hidden = card.ShowControllerPicker !== true;
        var choices = arr(card.Controllers).filter(function (x) { return x && typeof x === "object" && x.$id !== undefined; });
        var key = choices.map(function (x) { return x.$id + ":" + str(x.Name); }).join("|");
        if (key !== c.choicesKey) {
            c.choicesKey = key;
            c.choices = choices;
            while (c.picker.firstChild) c.picker.removeChild(c.picker.firstChild);
            choices.forEach(function (x, i) {
                var o = S.h("option", null, str(x.Name));
                o.value = String(i);
                c.picker.appendChild(o);
            });
            c.pickedAt = null;
        }
        var picked = card.PickedController, at = choices.indexOf(picked);
        if (at < 0 && picked && typeof picked === "object") {
            for (var i = 0; i < choices.length; i++) {
                if (choices[i].Slot === picked.Slot && choices[i].Name === picked.Name) {
                    at = i;
                    break;
                }
            }
        }
        if (c.pickedAt !== at) {
            c.pickedAt = at;
            c.picker.selectedIndex = at;
            UI.refresh(c.picker);
        }
    }

    // The places (2452-2478): for each of the picked controller's rows,
    // its target, its input now and what SDL's row says, three columns of
    // one width in DetailValue, the last in WaitBrush where they differ,
    // each row 3 over and under and read by its ReadName. A place does not
    // change once made (SdlPlaceRow's members are init-only,
    // SdlMappingCard.cs 16-25), so the rows are made again only when the
    // list holds other places.
    function drawSdlPlaces(c, places) {
        var rows = places.filter(function (p) { return p && typeof p === "object" && p.$id !== undefined; });
        var key = rows.map(function (p) { return p.$id; }).join("|");
        if (key === c.placesKey) return;
        c.placesKey = key;
        while (c.places.firstChild) c.places.removeChild(c.places.firstChild);
        rows.forEach(function (p) {
            var row = S.h("div", "dv-sdl-place");
            row.setAttribute("role", "group");
            row.setAttribute("aria-label", str(p.ReadName));
            row.appendChild(S.h("div", "dv-small dv-detail-value", str(p.Target)));
            row.appendChild(S.h("div", "dv-small dv-detail-value", str(p.Input)));
            var says = S.h("div", "dv-small dv-detail-value", str(p.RowSays));
            says.classList.toggle("differs", p.Differs === true);
            row.appendChild(says);
            c.places.appendChild(row);
        });
    }

    // Listens to the card, once for each card the box sends. A place and a
    // controller do not change once made (drawSdlPicker, drawSdlPlaces), so
    // a change in either list comes as the card's.
    function hearSdl(m) {
        m.sdlSubs.forEach(function (stop) { stop(); });
        m.sdlSubs = [];
        var card = sdlOf(m);
        if (!card) return;
        m.sdlSubs.push(model().on(card, "*", function () {
            m.dirty.sdl = true;
            schedule(m);
        }));
    }

    // -- Settings (2504-2828) --

    // SettingsCard (2508-2828): a CardBorder with Padding 20,14,12,10, 12
    // over the card after it, its parts one under the next with their
    // margins added (StackPanel, 2510). Its head (2511-2527) is a DockPanel
    // 4 over what follows: the title, CardTitle at 15 on lines of 21.75,
    // and Reset All docked right 12 from it (QuietResetButton's Dock,
    // App.xaml 741), the view model's ResetSettingsCardCommand, shown while
    // HasResettableSettings holds, its tooltip Reset and the title
    // (2521-2524).
    //
    // Of the card's parts the page draws Mouse DPI (2633-2647), the power
    // rows (2657-2697), Native Arrows (2701-2712), a light gun's rows
    // (2721-2736) and the device tools named below. The others are off the
    // page, each for its reason:
    // - Consume Mapped Inputs (Hooks) and its line (2568-2590), with the
    //   warning its switch opens (DevicesPage.xaml.cs 684-744 and 817-909),
    //   are left out: the box has no screen and runs no game, so nothing on
    //   it takes a keyboard's or a mouse's input. The box's image keeps
    //   Linux from acting on their keys (tools/box-install/install.sh).
    // - Hide from Games and the tablet's line (2535-2567) work through
    //   HidHide, and the driver switches and the touchpad's line
    //   (2600-2626) take a device from Windows. Each is Windows only and
    //   left out, with nothing in its place.
    // - Of the device tools (2751-2826) these are drawn: Read as iCade
    //   Controller, Read as Keyboard and the Namco USIO's two layouts
    //   (2760-2774), Register / Manage NFC Tags (2775-2777), Manage Voice
    //   Macros (2778-2780), Manage Chat Commands (2781-2783), Map Key Lights
    //   (2787-2789), a Bliss-Box port's Player Number, Dreamcast Screen,
    //   Back Up Controller Pak and Restore Controller Pak (2790-2809), a
    //   keyboard screen's dialog (2810-2812), Controller Screen (2813-2816)
    //   and a Novint Falcon's Calibrate Reach (2817-2820). On the box no
    //   other tool's flag can turn true, or the tool would do nothing there.
    //   The driver switch and its undo (2754, 2757) and Learn / Manage
    //   Hidden Buttons (2784) are Windows only.
    // So the card shows while ShowSettingsCard holds and a part it draws
    // shows.
    function settingsCard(m) {
        var c = m.settings = { src: null, vm: null, row: null, commands: null };
        c.el = S.h("div", "card-border pad-kit dv-settings");
        c.el.hidden = true;
        return c.el;
    }

    // The card is made again for each device and each view model, as the
    // bindings follow SelectedDevice. Its Source closes first, so a box
    // that loses the focus as it goes writes nothing to the device it
    // showed.
    function settingsDrop(c) {
        if (c.src) c.src.close();
        c.src = null;
        while (c.el.firstChild) c.el.removeChild(c.el.firstChild);
    }

    function drawSettings(m) {
        var c = m.settings, vm = m.vm, row = selectedRow(m), K = window.BoxPadKit;
        var commands = vm ? vm.$commands : null;
        if (c.vm !== vm || c.row !== row || c.commands !== commands) {
            settingsDrop(c);
            c.vm = vm;
            c.row = row;
            c.commands = commands;
        }
        var dpi = !!row && row.ShowMouseDpi === true;
        var power = !!row && row.ShowPowerSection === true;
        var idle = power && row.ShowIdleDisconnect === true, quick = power && row.ShowQuickCharge === true;
        var arrows = !!row && row.ShowNativeArrows === true;
        var gun = !!row && row.ShowGunCalibration === true;
        var iCade = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowReadAsICade === true;
        var keyboard = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowReadAsKeyboard === true;
        var tekken = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowUsioTekken === true;
        var taiko = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowUsioTaiko === true;
        var readAs = iCade || keyboard || tekken || taiko;
        var nfc = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowRegisterNfcTag === true;
        var voice = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowManageVoicePhrases === true;
        var chat = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowManageChatCommands === true;
        var keyLights = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowMapKeyLights === true;
        var screen = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowKeyboardScreen === true;
        var flydigi = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowFlydigiScreen === true;
        var falcon = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowFalconCalibrate === true;
        var player = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowBlissBoxPlayer === true;
        var dreamcast = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowDreamcastScreen === true;
        var pak = !!vm && vm.ShowDeviceTools === true && !!row && row.ShowControllerPak === true;
        var bliss = player || dreamcast || pak;
        c.el.hidden = !(vm && vm.ShowSettingsCard === true && (dpi || idle || quick || arrows || gun || readAs || nfc || voice || chat || keyLights || bliss || screen || flydigi || falcon));
        if (c.el.hidden || !K) return;
        if (!c.src) settingsBuild(c, K);
        c.resetAll.hidden = vm.HasResettableSettings !== true;
        c.dpi.hidden = !dpi;
        c.idle.hidden = !idle;
        c.quick.hidden = !quick;
        c.arrows.hidden = !arrows;
        // Calibrate is on while the gun is connected (CanCalibrateGun, 2727)
        // and the browser gives a page the full screen. Its tooltip and the
        // line under it are the row's, by the kind of gun.
        c.gun.hidden = !gun;
        var Gun = window.BoxGunCalibration;
        c.gunCalibrate.disabled = !gun || row.CanCalibrateGun !== true || !Gun || !Gun.canOpen();
        c.gunCalibrate.title = gun ? str(row.GunCalibrateTooltip) : "";
        var range = gun ? str(row.GunCalibrationStatus) : "";
        if (c.gunRange.textContent !== range) c.gunRange.textContent = range;
        c.tools.hidden = !(readAs || nfc || voice || chat || keyLights || bliss || screen || flydigi || falcon);
        c.iCadeTool.hidden = !iCade;
        c.keyboardTool.hidden = !keyboard;
        c.tekkenTool.hidden = !tekken;
        c.taikoTool.hidden = !taiko;
        c.nfcTool.hidden = !nfc;
        c.voiceTool.hidden = !voice;
        c.chatTool.hidden = !chat;
        c.keyLightsTool.hidden = !keyLights;
        c.playerTool.hidden = !player;
        c.dreamcastTool.hidden = !dreamcast;
        c.pakBackupTool.hidden = c.pakRestoreTool.hidden = !pak;
        // Each is on while the port runs no job (BlissBoxIdle, 2792,
        // 2797, 2802 and 2807), and a restore's file is off to the box.
        var idlePort = bliss && row.BlissBoxIdle === true;
        c.playerTool.disabled = c.dreamcastTool.disabled = c.pakBackupTool.disabled = !idlePort;
        c.pakRestoreTool.disabled = !idlePort || c.pakPosting === true;
        c.screenTool.hidden = !screen;
        var screenWords = screen ? str(row.KeyboardScreenButtonText) : "";
        if (c.screenTool.textContent !== screenWords) c.screenTool.textContent = screenWords;
        c.flydigiTool.hidden = !flydigi;
        c.falconTool.hidden = c.falconReach.hidden = !falcon;
        var reachWords = falcon ? str(row.FalconCalibrationStatus) : "";
        if (c.falconReach.textContent !== reachWords) c.falconReach.textContent = reachWords;
    }

    function settingsBuild(c, K) {
        var src = c.src = new K.Source(), vm = c.vm, row = c.row;
        var head = S.h("div", "dv-settings-head");
        head.appendChild(S.h("div", "dv-test-title", W.Devices_SettingsCard));
        c.resetAll = K.resetAllButton(src, vm, "ResetSettingsCardCommand", K.format(W.Pad_ResetSection_Format, [W.Devices_SettingsCard]));
        head.appendChild(c.resetAll);
        c.el.appendChild(head);

        // MouseDpiRows (2633-2647): a SettingRow 44 tall at the least,
        // tipped Devices_MouseDpi_Tooltip, of the label, which fills
        // (DeviceRowLabel, 71-80), the box, DeviceNumberBox (81-89) bound
        // to the row's MouseDpi and written when it loses the focus, and
        // the row's reset, ResetSelectedDeviceSettingCommand with
        // MouseDpi. Then the note. The box's LostFocus runs
        // MouseDpi_LostFocus (DevicesPage.xaml.cs 784-792), which saves
        // the row: the box's call, after its write.
        c.dpi = S.h("div", "dv-settings-dpi");
        var line = K.settingRow({ minHeight: 44 });
        line.title = W.Devices_MouseDpi_Tooltip;
        var label = S.h("span", "dv-settings-label", W.Devices_MouseDpi);
        label.setAttribute("data-fills", "");
        var box = K.valueEdit(src, row, "MouseDpi", { int: true, box: "text-box", cls: "dv-number", label: W.Devices_MouseDpi });
        box.addEventListener("blur", function () {
            if (src.has(vm, "MouseDpi_LostFocus")) src.invoke(vm, "MouseDpi_LostFocus");
        });
        line.add(label, box, K.settingReset(src, vm, "ResetSelectedDeviceSettingCommand", W.Devices_MouseDpi, "MouseDpi"));
        c.dpi.appendChild(line);
        c.dpi.appendChild(S.h("div", "dv-small dv-settings-note", W.Devices_MouseDpi_Note));
        c.el.appendChild(c.dpi);

        // PowerRows (2657-2697), shown with the row's ShowPowerSection.
        // IdleRow (2663-2680), shown with ShowIdleDisconnect and tipped
        // Devices_IdleDisconnectTooltip: the label over "0 means never",
        // which fills, the box bound to the row's IdleDisconnectMinutes and
        // written when it loses the focus, "min", and the row's reset. The
        // box's LostFocus runs IdleDisconnect_LostFocus (DevicesPage.xaml.cs
        // 794-811), which saves the row: the box's call, after its write.
        c.idle = K.settingRow({ minHeight: 44 });
        c.idle.title = W.Devices_IdleDisconnectTooltip;
        var idleWords = S.h("div", "dv-settings-label");
        idleWords.setAttribute("data-fills", "");
        idleWords.appendChild(S.h("div", null, W.Devices_IdleDisconnect));
        idleWords.appendChild(S.h("div", "dv-small", W.Devices_IdleDisconnectNever));
        var idleBox = K.valueEdit(src, row, "IdleDisconnectMinutes", { int: true, box: "text-box", cls: "dv-number", label: W.Devices_IdleDisconnect });
        idleBox.addEventListener("blur", function () {
            if (src.has(vm, "IdleDisconnect_LostFocus")) src.invoke(vm, "IdleDisconnect_LostFocus");
        });
        c.idle.add(idleWords, idleBox, S.h("span", "dv-small dv-settings-unit", W.Common_Min),
            K.settingReset(src, vm, "ResetSelectedDeviceSettingCommand", W.Devices_IdleDisconnect, "IdleDisconnectMinutes"));
        c.el.appendChild(c.idle);
        // The Quick Charge row (2685-2696), shown with ShowQuickCharge: the
        // label and the switch, tipped Devices_QuickChargeTooltip, the switch
        // bound to the row's QuickChargeEnabled, and the reset. Its Click
        // runs QuickCharge_Click (746-756), which saves the row after the
        // switch has written it.
        c.quick = settingsSwitch(src, vm, row, "QuickChargeEnabled", W.Devices_QuickCharge, W.Devices_QuickChargeTooltip, "QuickCharge_Click");
        c.el.appendChild(c.quick);
        // The native arrows row (2701-2712), shown with ShowNativeArrows: the
        // same shape over BlissBoxNativeArrows, whose Click runs
        // NativeArrows_Click (1046-1047), the Bliss-Box request.
        c.arrows = settingsSwitch(src, vm, row, "BlissBoxNativeArrows", W.Devices_NativeArrows, W.Devices_NativeArrowsTooltip, "NativeArrows_Click");
        c.el.appendChild(c.arrows);
        // GunRows (2721-2736), shown with the row's ShowGunCalibration for a
        // GunCon 2 and a Wii Remote: a SettingRow 44 tall at the least of the
        // label, which fills, Calibrate, a button 36 tall at the least with
        // 14 each side and corners 6, 10 before the reset, and the reset.
        // Then the range in use, DeviceSmall in the secondary text, wrapping,
        // 8 over what follows. Calibrate runs GunCalibrate_Click
        // (DevicesPage.xaml.cs 764-780): the four-target screen, which the
        // page draws over the screen it is on (pages/devices-gun.js).
        c.gun = S.h("div", "dv-settings-gun");
        var gunLine = K.settingRow({ minHeight: 44 });
        var gunLabel = S.h("span", "dv-settings-label", W.Devices_GunCalibration);
        gunLabel.setAttribute("data-fills", "");
        c.gunCalibrate = S.h("button", "ui-button dv-gun-calibrate", W.Devices_GunCalibrate);
        c.gunCalibrate.type = "button";
        c.gunCalibrate.addEventListener("click", function () {
            if (!c.gunCalibrate.disabled && src.has(vm, "GunCalibrate_Click")) window.BoxGunCalibration.open(vm, c.gunCalibrate);
        });
        gunLine.add(gunLabel, c.gunCalibrate, K.settingReset(src, vm, "ResetSelectedDeviceSettingCommand", W.Devices_GunCalibration, "GunCalibration"));
        c.gun.appendChild(gunLine);
        c.gunRange = S.h("div", "dv-small dv-settings-note");
        c.gun.appendChild(c.gunRange);
        c.el.appendChild(c.gun);
        // DeviceTools (2751-2826), shown with the view model's
        // ShowDeviceTools: its tools in a row that wraps, 8 apart either
        // way, 8 over it and 4 under (FlexLinePanel).
        c.tools = S.h("div", "dv-tools");
        function tool(words, tip, name) {
            var b = S.h("button", "ui-button dv-device-button", words);
            b.type = "button";
            if (tip) b.title = tip;
            if (name) b.addEventListener("click", function () {
                if (!b.disabled && src.has(vm, name)) src.invoke(vm, name);
            });
            c.tools.appendChild(b);
            return b;
        }
        // Read as iCade Controller, for a Bluetooth keyboard that may be a
        // pad in iCade mode, and Read as Keyboard, for a pad read as one
        // (2760-2766), then the Namco USIO's two layouts, each for a board
        // read in the other (2767-2774). They are DeviceButtons shown with
        // the row's flags (InputService.cs 17965-17983), and their Clicks
        // (DevicesPage.xaml.cs 1020-1030) ask the main window for the
        // change (MainWindow.xaml.cs 2952-2997).
        c.iCadeTool = tool(W.Devices_ReadAsICade, W.Devices_ReadAsICadeTooltip, "ReadAsICade_Click");
        c.keyboardTool = tool(W.Devices_ReadAsKeyboard, null, "ReadAsKeyboard_Click");
        c.tekkenTool = tool(W.Devices_UsioTekken, W.Devices_UsioLayoutTooltip, "UsioTekken_Click");
        c.taikoTool = tool(W.Devices_UsioTaiko, W.Devices_UsioLayoutTooltip, "UsioTaiko_Click");
        // Register / Manage NFC Tags (2775-2777), shown with the row's
        // ShowRegisterNfcTag for an NFC reader and for a Switch controller
        // that reads tags (DeviceRowViewModel.cs 1610-1619), is a
        // DeviceButton whose Click runs RegisterNfcTag_Click
        // (DevicesPage.xaml.cs 993-997): the NFC Tags dialog, which the box
        // holds as the Devices view model's and the page draws in
        // pages/devices-record.js.
        c.nfcTool = tool(W.Nfc_ManageButton, null, "RegisterNfcTag_Click");
        // Manage Voice Macros (2778-2780), shown with the row's
        // ShowManageVoicePhrases for a microphone and for a Bluetooth pad
        // with one, is a DeviceButton whose Click runs
        // ManageVoicePhrases_Click (DevicesPage.xaml.cs 1086-1090): the Voice
        // Macros dialog, which the box holds as the Devices view model's and
        // the page draws in pages/devices-record.js.
        c.voiceTool = tool(W.Voice_ManageButton, null, "ManageVoicePhrases_Click");
        // Manage Chat Commands (2781-2783), shown for the Twitch Chat row, is
        // a DeviceButton (57-62), whose Click runs ManageChatCommands_Click
        // (DevicesPage.xaml.cs 1092-1096): the chat commands dialog, which
        // the box holds as the Dashboard's and the page shows from there
        // (pages/extras.js).
        c.chatTool = tool(W.TwitchChat_ManageButton, null, "ManageChatCommands_Click");
        // Map Key Lights (2787-2789), shown with the row's ShowMapKeyLights,
        // is a DeviceButton whose Click runs MapKeyLights_Click
        // (DevicesPage.xaml.cs 1073-1082): the Map Key Lights dialog for the
        // selected device, which the box holds as the Devices view model's
        // and the page draws in pages/devices-keylights.js.
        c.keyLightsTool = tool(W.MapKeyLights_ManageButton, null, "MapKeyLights_Click");
        // A Bliss-Box port's four tools (2790-2809), DeviceButtons each
        // tipped with its own words, shown with the row's
        // ShowBlissBoxPlayer, ShowDreamcastScreen and ShowControllerPak
        // (DeviceRowViewModel.cs 1328-1352) and on with its BlissBoxIdle
        // (1373). Each Click asks the main window for the action
        // (DevicesPage.xaml.cs 1034-1044, MainWindow.BlissBox.cs 24-168).
        // Player Number and Dreamcast Screen open their dialogs, which the
        // box holds as the settings' and the page draws in
        // pages/devices-bliss.js. Back Up Controller Pak saves the pak
        // through the save dialog, whose file the box hands the page
        // once the backup has written it. Restore Controller Pak
        // opens the computer's file picker for the kinds its open dialog
        // offers first (BlissBoxPak_FileFilter, MainWindow.BlissBox.cs
        // 128), posts the file and sends the Click with its token, and
        // PadForge's lines confirm before they write it (142-145). The
        // press is for the port selected as it came (26), so it is dropped
        // when another row is selected by the time the file is posted.
        c.playerTool = tool(W.Devices_BlissBoxPlayer, W.Devices_BlissBoxPlayerTooltip, "BlissBoxPlayer_Click");
        c.dreamcastTool = tool(W.Devices_DreamcastScreen, W.Devices_DreamcastScreenTooltip, "DreamcastScreen_Click");
        c.pakBackupTool = tool(W.Devices_PakBackup, W.Devices_PakBackupTooltip, "PakBackup_Click");
        var restore = c.pakRestoreTool = tool(W.Devices_PakRestore, W.Devices_PakRestoreTooltip, null);
        restore.addEventListener("click", function () {
            var B = window.BoxBlissBox;
            var row = c.row;
            if (restore.disabled || !B || !src.has(vm, "PakRestore_Click")) return;
            B.pickFile(W.BlissBoxPak_FileFilter, false, function (files) {
                if (!files.length || src.closed || c.row !== row) return;
                c.pakPosting = true;
                restore.disabled = true;
                B.postFiles(files, W.Devices_PakRestore).then(function (tokens) {
                    c.pakPosting = false;
                    restore.disabled = !(c.row && c.row.BlissBoxIdle === true);
                    if (tokens.length && !src.closed && c.row === row && src.has(vm, "PakRestore_Click"))
                        src.invoke(vm, "PakRestore_Click", { token: tokens[0] });
                });
            });
        });
        // A keyboard screen's button (2810-2812), shown with the row's
        // ShowKeyboardScreen, is a DeviceButton that reads the row's
        // KeyboardScreenButtonText, which names the kind of screen
        // (DeviceRowViewModel.cs 1391-1396), with no tooltip. Its Click runs
        // KeyboardScreen_Click (DevicesPage.xaml.cs 1051-1052): the request
        // the main window answers with the dialog that sets what the screen
        // shows (MainWindow.KeyboardScreens.cs 63-76), which the page draws
        // in pages/extras.js.
        c.screenTool = tool("", null, "KeyboardScreen_Click");
        // Controller Screen (2813-2816), shown with the row's
        // ShowFlydigiScreen, is a DeviceButton tipped
        // Devices_FlydigiScreenTooltip, whose Click runs FlydigiScreen_Click
        // (DevicesPage.xaml.cs 1054-1055): the request the main window
        // answers with the pad's Controller Screen dialog
        // (MainWindow.FlydigiScreen.cs 15-59), which the page draws in
        // pages/devices-flydigi.js.
        c.flydigiTool = tool(W.Devices_FlydigiScreen, W.Devices_FlydigiScreenTooltip, "FlydigiScreen_Click");
        // Calibrate Reach (2817-2820), shown with the row's
        // ShowFalconCalibrate for an open Novint Falcon, is a DeviceButton
        // whose Click runs FalconCalibrate_Click (DevicesPage.xaml.cs
        // 1057-1058): a sweep of four seconds that measures how far the
        // handle travels (MainWindow.Falcon.cs 58-81). Under the tools, 8
        // on, stands the row's FalconCalibrationStatus (2822-2825), the
        // reach in use or how the sweep went, at 13 in the secondary color,
        // read out politely and shown with the button.
        c.falconTool = tool(W.Falcon_Calibrate, W.Falcon_Calibrate_Tooltip, "FalconCalibrate_Click");
        c.el.appendChild(c.tools);
        c.falconReach = S.h("div", "dv-small dv-falcon-reach");
        c.falconReach.setAttribute("aria-live", "polite");
        c.falconReach.hidden = true;
        c.el.appendChild(c.falconReach);
        UI.upgrade(c.el);
    }

    // A Settings card row of a label, a switch bound to the row's PROP and
    // its reset, both tipped TIP, whose Click runs HANDLER on the box after
    // the switch has written PROP (the switch's own listener runs first).
    // With no HANDLER the caller listens. The switch stands 10 before the
    // reset (Margin 0,0,10,0, 2572 and 2690).
    function settingsSwitch(src, vm, row, prop, words, tip, handler) {
        var K = window.BoxPadKit, line = K.settingRow({ minHeight: 44 });
        var label = S.h("span", "dv-settings-label", words);
        label.title = tip;
        label.setAttribute("data-fills", "");
        var sw = K.switchCheck(src, row, prop, words, tip);
        sw.classList.add("dv-settings-switch");
        // The CheckBox's Click runs once its binding has set the value:
        // WPF's ToggleButton.OnClick toggles IsChecked and then raises Click
        // (ToggleButton.cs 245-249, dotnet/wpf at 3cff265). So the handler
        // goes from the box's change, after the switch's own set, and not
        // from the label's click, which runs before it.
        if (handler) sw.querySelector("input").addEventListener("change", function () {
            if (src.has(vm, handler)) src.invoke(vm, handler);
        });
        line.add(label, sw, K.settingReset(src, vm, "ResetSelectedDeviceSettingCommand", words, prop));
        return line;
    }

    // The focus leaves the panel, as it does when a row takes it before
    // the press picks the row (ListBoxItem.cs 267-274): a box in the
    // panel writes what it holds for its own device first.
    function leavePanel(m) {
        var held = document.activeElement;
        if (held && m.selected && m.selected.contains(held)) held.blur();
    }

    // -- Details (2830-3035) --

    // The card of a plugin's device (PluginDeviceCard, 2830-2858) is left
    // out: it holds the settings a plugin declared for its device, and
    // shows while there are any (2838). The two plugins inside PadForge
    // declare none for theirs (PluginsController.cs 787-788, 552-555), and
    // the box starts no other maker's (extras-plugins.js).
    //
    // DetailsCard (2863-3034): a FoldList with no gap under it holding one
    // FoldCard, DetailsFold, named Details and kept open or closed under
    // its StateKey, Devices.Details. Its hint names Force Raw Joystick
    // Mode too while the device's ShowInputModeSection holds (2867-2876).
    // Open, a StackPanel 4 under the line and 2 over the fold's foot
    // (2877) holds the device's rows (DockPanel, Margin 0,5, detailRow),
    // Force Raw Joystick Mode and the actions on the record. The values
    // wrap, a path anywhere (2859-2862). A row bound to a string shows
    // while it has text (StringToVisibility, StringToVisibilityConverter.cs
    // 13-18).
    function detailsCard(m) {
        var c = m.details = { src: null, vm: null, row: null, commands: null, linkKey: null, batteryKey: null };
        c.el = S.h("div", "fold-list dv-details");
        c.fold = S.h("div");
        c.fold.setAttribute("data-ui", "FoldCard");
        c.fold.setAttribute("data-state-key", "Devices.Details");
        c.fold.setAttribute("data-header", W.Devices_Dossier);
        c.fold.setAttribute("data-hint", W.Devices_Details_FoldHintShort);
        var stack = S.h("div", "dv-details-stack");
        // Product, Type and Capabilities (2878-2899). Under the
        // capabilities, while HasPaddleNote holds, an Xbox Elite's note on
        // its paddles, 4 under them in the tertiary text.
        c.product = detailRow(stack, W.Devices_Detail_Product);
        c.type = detailRow(stack, W.Devices_Detail_Type);
        c.caps = detailRow(stack, W.Devices_Detail_Capabilities);
        c.capsText = S.h("div");
        c.paddle = S.h("div", "dv-details-paddle");
        c.caps.value.appendChild(c.capsText);
        c.caps.value.appendChild(c.paddle);
        // VID:PID while HasVidPid (2900-2909), the same token in every
        // language.
        c.vidPid = detailRow(stack, "VID:PID");
        // Link while HasLink (2910-2921) and Battery while HasBattery
        // (2922-2934), drawn by drawDetailLink and drawDetailBattery.
        c.link = detailRow(stack, W.Devices_Detail_Link);
        c.battery = detailRow(stack, W.Devices_Detail_Battery);
        // The path HidHide hides, then a bridged device's connection path,
        // which is empty whenever the first shows (2935-2949).
        c.path = detailRow(stack, W.Devices_Detail_Path);
        c.connPath = detailRow(stack, W.Devices_Detail_Path);
        // Serial Number, Firmware and Revision (2950-2970), App GUID
        // (2971-2974) and SDL GUID (2975-2979).
        c.serial = detailRow(stack, W.Devices_Detail_Serial);
        c.firmware = detailRow(stack, W.Devices_Detail_Firmware);
        c.revision = detailRow(stack, W.Devices_Detail_Revision);
        c.appGuid = detailRow(stack, W.Devices_Detail_AppGuid);
        c.sdlGuid = detailRow(stack, W.Devices_Detail_SdlGuid);
        // Script ID (2980-2998), the name a script finds the device by, the
        // same in every run (DeviceRowViewModel.ScriptId.cs 13-16), with
        // the note Copy leaves after it and Copy at the row's end. It shows
        // only where the box offers scripts (S.outsidePrograms).
        c.scriptId = detailRow(stack, W.Devices_ScriptId);
        c.scriptId.row.classList.add("dv-detail-script");
        c.scriptIdText = S.h("span");
        c.scriptId.value.appendChild(c.scriptIdText);
        c.scriptIdNote = S.h("span", "dv-script-note");
        c.scriptIdNote.setAttribute("aria-live", "polite");
        c.scriptId.value.appendChild(c.scriptIdNote);
        c.scriptCopy = cardButton(m, "dv-devbutton", null, W.Common_Copy, null, function () {
            var r = selectedRow(m);
            if (hasCommand(r, "CopyScriptIdCommand")) model().invoke(r, "CopyScriptIdCommand");
        });
        c.scriptCopy.setAttribute("aria-description", W.Devices_ScriptId);
        c.scriptId.row.appendChild(c.scriptCopy);
        // Force Raw Joystick Mode (2999-3015), drawn for the row it stands
        // in (detailsBuild).
        c.raw = S.h("div", "pad-kit dv-details-raw");
        c.raw.hidden = true;
        stack.appendChild(c.raw);
        // The actions (3016-3031). Copy Details runs CopyDossier_Click
        // (DevicesPage.xaml.cs 1109-1129), which puts the picked devices'
        // details on the box's clipboard and so on this page's. Submit
        // Device Mapping, shown while ShowSubmitMapping holds, runs
        // SubmitMapping_Click (911-943), whose address for the device the
        // box sends this page to open. Remove Device asks the shared
        // confirm and removes the selected device (RemoveDevice_Click,
        // 571-588, confirmRemove), its tooltip Devices_RemoveTooltip.
        var line = S.h("div", "dv-details-line");
        c.copy = cardButton(m, "dv-devbutton", null, W.Devices_CopyDetails, null, function () {
            detailsCall(m, "CopyDossier_Click");
        });
        c.submit = cardButton(m, "dv-devbutton", null, W.Devices_SubmitMapping, null, function () {
            detailsCall(m, "SubmitMapping_Click");
        });
        c.remove = cardButton(m, "ember-destructive", null, W.Devices_RemoveConfirmTitle, W.Devices_RemoveTooltip, function () {
            var r = selectedRow(m);
            if (r) confirmRemove(m, r);
        });
        [c.copy, c.submit, c.remove].forEach(function (b) { line.appendChild(b); });
        stack.appendChild(line);
        c.fold.appendChild(stack);
        c.el.appendChild(c.fold);
        return c.el;
    }

    function detailsCall(m, command) {
        if (m.vm && hasCommand(m.vm, command)) model().invoke(m.vm, command);
    }

    // Force Raw's row is made again for each device and each view model,
    // as its bindings follow SelectedDevice.
    function detailsDrop(c) {
        if (c.src) c.src.close();
        c.src = null;
        while (c.raw.firstChild) c.raw.removeChild(c.raw.firstChild);
    }

    function drawDetails(m) {
        var c = m.details, vm = m.vm, r = selectedRow(m), K = window.BoxPadKit;
        var commands = vm ? vm.$commands : null;
        if (c.vm !== vm || c.row !== r || c.commands !== commands) {
            detailsDrop(c);
            c.vm = vm;
            c.row = r;
            c.commands = commands;
        }
        if (!r) return;
        var hint = r.ShowInputModeSection === true ? W.Devices_Details_FoldHint : W.Devices_Details_FoldHintShort;
        if (c.fold.getAttribute("data-hint") !== hint) {
            c.fold.setAttribute("data-hint", hint);
            UI.refresh(c.fold);
        }
        setText(c.product.value, str(r.ProductName));
        setText(c.type.value, str(r.DeviceType));
        setText(c.capsText, str(r.CapabilitiesSummary));
        setText(c.paddle, str(r.PaddleNote));
        c.paddle.hidden = r.HasPaddleNote !== true;
        c.vidPid.row.hidden = r.HasVidPid !== true;
        setText(c.vidPid.value, str(r.VendorIdHex) + ":" + str(r.ProductIdHex));
        c.link.row.hidden = r.HasLink !== true;
        drawDetailLink(c, r);
        c.battery.row.hidden = r.HasBattery !== true;
        drawDetailBattery(c, r);
        detailText(c.path, r.HidHideInstancePath);
        detailText(c.connPath, r.DossierConnectionPath);
        detailText(c.serial, r.SerialNumber);
        detailText(c.firmware, r.FirmwareVersion);
        detailText(c.revision, r.ProductRevision);
        setText(c.appGuid.value, str(r.InstanceGuid));
        detailText(c.sdlGuid, r.SdlGuid);
        c.scriptId.row.hidden = !S.outsidePrograms();
        setText(c.scriptIdText, str(r.ScriptId));
        setText(c.scriptIdNote, str(r.ScriptIdNote));
        c.scriptCopy.disabled = !hasCommand(r, "CopyScriptIdCommand");
        var raw = r.ShowInputModeSection === true;
        c.raw.hidden = !raw;
        if (raw && K && vm && !c.src) detailsBuild(c, K);
        // A button takes a click while the box offers what it runs.
        c.copy.disabled = !hasCommand(vm, "CopyDossier_Click");
        c.submit.hidden = r.ShowSubmitMapping !== true;
        c.submit.disabled = !hasCommand(vm, "SubmitMapping_Click");
        c.remove.disabled = !hasCommand(vm, "RemoveDevice");
    }

    function detailText(d, v) {
        var s = typeof v === "string" ? v : "";
        d.row.hidden = !s;
        setText(d.value, s);
    }

    // The link (2917-2920): LinkMarkText, a Bluetooth link's glyph (U+E702
    // of Segoe MDL2 Assets, which cannot ship, so Fluent's Bluetooth
    // stands in at the value's 13, centered on the line) and a space, then
    // LinkText, the value's name for a screen reader (2918).
    function drawDetailLink(c, r) {
        var mark = str(r.LinkMarkText), words = str(r.LinkText), key = mark + "|" + words;
        if (c.linkKey === key) return;
        c.linkKey = key;
        var v = c.link.value;
        v.textContent = "";
        if (mark && mark.codePointAt(0) === 0xE702) {
            var sym = UI.symbol("Bluetooth24", 13);
            sym.classList.add("dv-details-glyph");
            v.appendChild(sym);
            mark = mark.slice(1);
        }
        v.appendChild(document.createTextNode(mark + words));
    }

    // The battery (2928-2933): BatteryGlyph, a glyph of Segoe MDL2 Assets
    // for the level, for which Fluent's battery stands in (BoxShell's
    // batterySymbol) at the value's 13, centered on the line, then
    // BatteryGap, BatteryText in tabular figures and LineTail. A screen
    // reader reads the words, as BatteryLine names the value (2929).
    function drawDetailBattery(c, r) {
        var glyph = str(r.BatteryGlyph), tail = str(r.BatteryGap) + str(r.BatteryText) + str(r.LineTail);
        var key = glyph + "|" + tail;
        if (c.batteryKey === key) return;
        c.batteryKey = key;
        var v = c.battery.value;
        v.textContent = "";
        var sym = S.batterySymbol ? S.batterySymbol(glyph) : null;
        if (sym) {
            var pic = UI.symbol(sym, 13);
            pic.classList.add("dv-details-glyph");
            v.appendChild(pic);
        }
        v.appendChild(document.createTextNode(tail));
    }

    // Force Raw Joystick Mode (3004-3015): a SettingRow 44 tall at the
    // least and 6 under the rows, of the label (DeviceRowLabel, 71-80),
    // which fills and carries the tooltip, the switch (SwitchCheckBox), 10
    // before the reset, bound to the row's ForceRawJoystickMode with the
    // same tooltip, and the row's reset, ResetSelectedDeviceSettingCommand
    // with ForceRawJoystickMode. The switch's Click runs HidingToggle_Click
    // (DevicesPage.xaml.cs 684-721), which saves the row: the box's call,
    // after the switch's write, since the switch toggles before it raises
    // Click (wpf ToggleButton.cs 245-249).
    function detailsBuild(c, K) {
        var src = c.src = new K.Source(), vm = c.vm, row = c.row;
        var line = K.settingRow({ minHeight: 44 });
        var label = S.h("span", "dv-settings-label", W.Devices_ForceRaw);
        label.setAttribute("data-fills", "");
        label.title = W.Devices_ForceRawTooltip;
        var sw = K.switchCheck(src, row, "ForceRawJoystickMode", W.Devices_ForceRaw, W.Devices_ForceRawTooltip);
        sw.classList.add("dv-details-switch");
        sw.querySelector("input").addEventListener("change", function () {
            if (src.has(vm, "HidingToggle_Click")) src.invoke(vm, "HidingToggle_Click");
        });
        line.add(label, sw, K.settingReset(src, vm, "ResetSelectedDeviceSettingCommand", W.Devices_ForceRaw, "ForceRawJoystickMode"));
        c.raw.appendChild(line);
        UI.upgrade(c.raw);
    }

    // -- Several devices picked (BatchCard, 3037-3234) --

    // BatchCard (3044-3045): a CardBorder with no padding and no margin
    // that shows while IsBatch holds (DevicesViewModel.Pick.cs 46), after
    // the selected device's cards, which hide meanwhile since SelectedDevice
    // is none (Pick.cs 62). The stage, then the body, 20 in at its sides,
    // 16 over and 18 under (3096): how many devices, their kinds, the first
    // ones by name, Used By for all of them, then what can be done to all
    // of them at once.
    function batchCard(m) {
        var c = m.batch = { tiles: [], names: [] };
        c.el = S.h("div", "card-border dv-batch");
        c.el.hidden = true;
        // BatchStage (3047-3095): the device's stage (stage) with its cool
        // light (3051-3058) and the picked devices' tiles in one cell in
        // its middle (3061-3093), drawn by drawBatchStack.
        var st = S.h("div", "dv-stage");
        st.appendChild(S.h("div", "dv-stage-cool"));
        c.stack = S.h("div", "dv-batch-stack");
        st.appendChild(c.stack);
        c.el.appendChild(st);
        var body = S.h("div", "dv-idbody");
        // BatchHeading (3097-3102): BatchTitle as the device's name stands
        // (1025-1030).
        c.heading = S.h("h2", "dv-heading");
        body.appendChild(c.heading);
        // BatchKinds (3103-3105): the board's small text, tertiary,
        // wrapping.
        c.kinds = S.h("div", "dv-small dv-batch-kinds");
        body.appendChild(c.kinds);
        // The first ones by name and how many more (3106-3132): 10 under
        // the kinds, the ground's fill inside the pane line, corners 10, 12
        // in at its sides and 8 over and under. The names, drawn by
        // drawBatchNames, stand before BatchMore, 22 in and 2 under them,
        // 13, tertiary, which shows while HasBatchMore holds.
        c.nameBox = S.h("div", "dv-batch-names");
        c.more = S.h("div", "dv-batch-more");
        c.more.hidden = true;
        c.nameBox.appendChild(c.more);
        body.appendChild(c.nameBox);
        body.appendChild(batchChips(m));
        body.appendChild(batchActions(m));
        c.el.appendChild(body);
        return c.el;
    }

    // BatchUsedByChips (3141-3189): the selected device's Used By list
    // (usedBy) without New Controller, which takes one device. It shows
    // while a controller exists (HasBatchSlots, Pick.cs 206). Each chip
    // puts every picked device on its controller, or takes all of them off
    // while all are on it (BatchToggleSlotCommand, Pick.cs 217-226).
    // PadForge numbers only the selected device's chips for a screen
    // reader (NumberUsedBy, xaml.cs 64-69). This list's chips are numbered
    // by WPF from the list's items (wpf ItemAutomationPeer.cs 320-332),
    // the label among them, so the first chip reads as the second. Here
    // the label is no entry, and the browser numbers the chips alone.
    function batchChips(m) {
        var c = m.batch;
        var list = c.chips = S.h("div", "dv-chips");
        list.setAttribute("role", "list");
        list.setAttribute("aria-label", W.Devices_UsedBy);
        list.hidden = true;
        var label = c.chipsLabel = S.h("div", "dv-chipslabel", W.Devices_UsedBy);
        label.setAttribute("aria-hidden", "true");
        list.appendChild(label);
        listen(m, list, "click", function (e) { chipClick(m, e); });
        return list;
    }

    // What can be done to all of them at once (3190-3231): 18 under Used
    // By, under a hairline in the pane line with 16 between it and what
    // follows. Hide from List and Show in List (3197-3217), each its
    // command, as on the device's own card (typeLine), shown while
    // CanHidePicked and CanShowPicked hold, each with 8 under it. Then a
    // line of Copy Details, which runs CopyDossier_Click (xaml.cs
    // 1109-1129) for every picked device, and Remove Devices
    // (confirmRemoveAll).
    function batchActions(m) {
        var c = m.batch;
        var box = S.h("div", "dv-batch-actions");
        c.hide = cardButton(m, "dv-batch-hide", UI.symbol("EyeOff24", 16), W.Devices_HideFromList, W.Devices_HideFromListTooltip, function () {
            if (m.vm) model().invoke(m.vm, "HideFromListCommand");
        });
        box.appendChild(c.hide);
        c.show = cardButton(m, "dv-batch-show", UI.symbol("Eye24", 16), W.Devices_ShowInList, null, function () {
            if (m.vm) model().invoke(m.vm, "ShowInListCommand");
        });
        box.appendChild(c.show);
        var line = S.h("div", "dv-batch-line");
        c.copy = cardButton(m, "dv-devbutton", null, W.Devices_CopyDetails, null, function () {
            detailsCall(m, "CopyDossier_Click");
        });
        c.remove = cardButton(m, "ember-destructive", null, W.Devices_RemoveDevices, null, function () {
            confirmRemoveAll(m);
        });
        line.appendChild(c.copy);
        line.appendChild(c.remove);
        box.appendChild(line);
        return box;
    }

    // RemoveDevices_Click (xaml.cs 591-603): the shared confirm once for
    // the devices picked when it opens, with their count, then the box's
    // RemoveDevices with those devices, which runs RemoveRows once with all
    // of them as the handler does (PageRoot.cs).
    function confirmRemoveAll(m) {
        var vm = m.vm;
        if (!vm || vm.IsBatch !== true) return;
        var rows = arr(vm.PickedDevices).slice();
        window.BoxDialogWindow.ask({
            title: W.Devices_RemoveDevices,
            subtitle: S.format(W.Devices_RemoveDevicesConfirm_Format, rows.length),
            cancel: W.Common_Cancel,
            action: W.Common_Remove
        }).then(function (yes) {
            if (!yes || mounted !== m || m.vm !== vm) return;
            model().invoke(vm, "RemoveDevices", rows);
        });
    }

    function drawBatch(m) {
        var c = m.batch, vm = m.vm;
        c.el.hidden = !(vm && vm.IsBatch === true);
        if (c.el.hidden) return;
        drawBatchStack(m);
        setText(c.heading, str(vm.BatchTitle));
        setText(c.kinds, str(vm.BatchKinds));
        drawBatchNames(m);
        c.chips.hidden = vm.HasBatchSlots !== true;
        drawBatchChips(m);
        c.hide.hidden = !(vm.CanHidePicked === true && hasCommand(vm, "HideFromListCommand"));
        c.show.hidden = !(vm.CanShowPicked === true && hasCommand(vm, "ShowInListCommand"));
        c.copy.disabled = !hasCommand(vm, "CopyDossier_Click");
        c.remove.disabled = !hasCommand(vm, "RemoveDevices");
    }

    // BatchStack (Pick.cs 108-120): up to three tiles in one cell, the
    // first picked in front at the lower left, each moved by its X and Y
    // and stacked by its Z (3068-3079). A tile (3075-3090): 64 square,
    // corners 16, the field's fill inside the soft steel line, its row's
    // kind at 30 in its middle, tertiary. The front one is raised steel
    // inside the steel line, its kind primary. The box writes the list
    // anew on each read, its tiles without ids, and each tile's Row is the
    // row itself.
    function drawBatchStack(m) {
        var c = m.batch;
        var tiles = arr(m.vm.BatchStack).filter(function (t) { return t && typeof t === "object" && t.Row && typeof t.Row === "object"; });
        while (c.tiles.length > tiles.length) c.stack.removeChild(c.tiles.pop().el);
        tiles.forEach(function (t, i) {
            var v = c.tiles[i];
            if (!v) {
                v = c.tiles[i] = { el: S.h("div", "dv-batch-tile"), kindKey: null };
                v.icon = UI.kindIcon(null, null, 30);
                v.el.appendChild(v.icon);
                c.stack.appendChild(v.el);
            }
            setKind(v, v.icon, t.Row);
            v.el.classList.toggle("front", t.IsFront === true);
            v.el.style.transform = "translate(" + num(t.X) + "px, " + num(t.Y) + "px)";
            v.el.style.zIndex = String(num(t.Z));
        });
    }

    // BatchNames (Pick.cs 94), the first picked devices (3110-3127). The
    // box writes the list anew on each read, its rows as copies without
    // their ids, so each name is drawn from its row in Devices, found by
    // its InstanceGuid, as WPF's items are the rows and follow them. A name
    // (3113-3123): 2 over and under, its row's kind at 14 at the start of
    // a column of 22, tertiary, then DeviceName at 13, secondary, cut with
    // an ellipsis, with DeviceName as its tooltip, both in the line's
    // middle.
    function drawBatchNames(m) {
        var c = m.batch, vm = m.vm, devices = arr(vm.Devices);
        var rows = arr(vm.BatchNames).filter(function (n) { return n && typeof n === "object"; }).map(function (n) {
            if (n.$id !== undefined) return n;
            for (var i = 0; i < devices.length; i++) {
                if (devices[i] && devices[i].InstanceGuid === n.InstanceGuid) return devices[i];
            }
            return n;
        });
        while (c.names.length > rows.length) c.nameBox.removeChild(c.names.pop().el);
        rows.forEach(function (r, i) {
            var v = c.names[i];
            if (!v) {
                v = c.names[i] = { el: S.h("div", "dv-batch-name"), kindKey: null };
                v.icon = UI.kindIcon(null, null, 14);
                v.text = S.h("span", "dv-batch-nametext");
                v.el.appendChild(v.icon);
                v.el.appendChild(v.text);
                c.nameBox.insertBefore(v.el, c.more);
            }
            setKind(v, v.icon, r);
            var name = str(r.DeviceName);
            setText(v.text, name);
            if (v.text.title !== name) v.text.title = name;
        });
        c.more.hidden = vm.HasBatchMore !== true;
        setText(c.more, str(vm.BatchMore));
    }

    // The chips follow BatchSlotItems (Pick.cs 132), whose items stay while
    // the controllers stay the same (RefreshBatchSlots, 171-193), so a chip
    // pressed from the keyboard keeps the focus.
    function drawBatchChips(m) {
        var c = m.batch;
        var items = arr(m.vm.BatchSlotItems).filter(function (item) { return item && typeof item === "object"; });
        var keep = new Set(items);
        m.batchChips.forEach(function (v, item) { if (!keep.has(item)) m.batchChips.delete(item); });
        arrange(c.chips, items.map(function (item) {
            var v = m.batchChips.get(item);
            if (!v) {
                v = makeChip(item, "BatchToggleSlotCommand");
                m.batchChips.set(item, v);
            }
            drawChip(m, v);
            return v.wrap;
        }), 1);
    }

    // The heading and the kinds take whole lines as the device's own card's
    // do, and the chips' names their rounded widths (fitCard).
    function fitBatch(m) {
        var c = m.batch;
        fitLines(c.heading, 29);
        fitLines(c.kinds, 18.85);
        if (c.chips.hidden) return;
        fitWidth(c.chipsLabel, 10);
        m.batchChips.forEach(function (v) { fitWidth(v.label, 6, v.checked); });
    }

    // -- The model --

    function stopSubs(m) {
        m.subs.forEach(function (stop) { stop(); });
        m.subs = [];
        m.testSubs.forEach(function (stop) { stop(); });
        m.testSubs = [];
        m.rowSubs.forEach(function (stops) { stops.forEach(function (stop) { stop(); }); });
        m.rowSubs = new Map();
        m.slotSubs.forEach(function (stop) { stop(); });
        m.slotSubs = [];
        m.batchSlotSubs.forEach(function (stop) { stop(); });
        m.batchSlotSubs = [];
        m.sdlSubs.forEach(function (stop) { stop(); });
        m.sdlSubs = [];
    }

    // Listens to each row and its badges, once.
    function hearRows(m) {
        var md = model(), keep = new Set();
        arr(m.vm.Devices).forEach(function (r) {
            if (!r || typeof r !== "object" || r.$id === undefined) return;
            keep.add(r.$id);
            var held = m.rowSubs.get(r.$id);
            if (held && held.row === r && held.badges === r.SlotBadges) return;
            if (held) held.forEach(function (stop) { stop(); });
            var stops = [md.on(r, "*", function (value, prop) {
                var v = m.rows.get(r.$id);
                if (prop === "SlotBadges") hearRows(m);
                // The selected device's card follows its row whether or not
                // a list shows the row.
                if (m.vm && r === m.vm.SelectedDevice) {
                    m.dirty.panel = true;
                    m.dirty.test = true;
                    schedule(m);
                }
                // The card for several devices draws the picked rows'
                // kinds and names.
                if (m.vm && m.vm.IsBatch === true && arr(m.vm.PickedDevices).indexOf(r) >= 0) {
                    m.dirty.batch = true;
                    schedule(m);
                }
                if (v && v.row === r) {
                    m.dirtyRows.add(v);
                    schedule(m);
                }
            })];
            arr(r.SlotBadges).forEach(function (b) {
                if (!b || typeof b !== "object" || b.$id === undefined) return;
                stops.push(md.on(b, "*", function () {
                    var v = m.rows.get(r.$id);
                    if (!v || v.row !== r) return;
                    v.pillsKey = null;
                    m.dirtyRows.add(v);
                    schedule(m);
                }));
            });
            stops.row = r;
            stops.badges = r.SlotBadges;
            m.rowSubs.set(r.$id, stops);
        });
        m.rowSubs.forEach(function (stops, id) {
            if (keep.has(id)) return;
            stops.forEach(function (stop) { stop(); });
            m.rowSubs.delete(id);
        });
    }

    var LIST_PROPS = { MainView: 1, NotConnectedView: 1, HiddenView: 1 };
    // What the selected device's card reads from the view model.
    var PANEL_PROPS = { HasSelectedDevice: 1, SelectedDevice: 1, SelectedPictureArt: 1, SelectedPicture: 1,
        CanHidePicked: 1, CanShowPicked: 1, HeadTrackerStatus: 1, GameTelemetryStatus: 1, TwitchChatStatus: 1,
        ActiveSlotItems: 1, CanAddController: 1, $commands: 1 };
    // What the card for several devices reads from it (batchCard).
    var BATCH_PROPS = { IsBatch: 1, BatchTitle: 1, BatchKinds: 1, BatchNames: 1, HasBatchMore: 1, BatchMore: 1,
        BatchStack: 1, BatchSlotItems: 1, HasBatchSlots: 1, CanHidePicked: 1, CanShowPicked: 1, Devices: 1, $commands: 1 };

    function attach(m, root) {
        stopSubs(m);
        noModel = {};
        noArt = {};
        m.rows.forEach(function (v) { if (v.el.parentNode) v.el.parentNode.removeChild(v.el); });
        m.rows = new Map();
        m.groups.forEach(function (g) { if (g.el.parentNode) g.el.parentNode.removeChild(g.el); });
        m.groups = new Map();
        m.order = { main: [], nc: [], hidden: [] };
        m.where = new Map();
        m.sel = { main: new Set(), nc: new Set(), hidden: new Set() };
        m.picked = null;
        m.arm = null;
        m.release = null;
        m.chips.forEach(function (v) { if (v.wrap.parentNode) v.wrap.parentNode.removeChild(v.wrap); });
        m.chips = new Map();
        m.batchChips.forEach(function (v) { if (v.wrap.parentNode) v.wrap.parentNode.removeChild(v.wrap); });
        m.batchChips = new Map();
        m.reveal = null;
        var vm = root && root.Devices && typeof root.Devices === "object" ? root.Devices : null;
        m.vm = vm;
        m.dirty = { vm: true, lists: true, pick: true, panel: true, test: true, sdl: true, settings: true, batch: true };
        if (vm) {
            m.subs.push(model().on(vm, "*", function (value, prop) {
                // The box's pick is newer than the one the page asked for.
                if (prop === "PickedDevices") m.picked = null;
                if (LIST_PROPS[prop]) m.dirty.lists = true;
                else if (prop === "PickedDevices" || prop === "SelectedDevice") {
                    m.dirty.pick = true;
                    // The panel's binding to a picked row's ShowMapKeyLights
                    // reads it anew (DevicesPage.xaml 2792). A keyboard's
                    // lights can come after its row, and the box tells of
                    // them for the picked row alone (DevicesViewModel.cs
                    // 31-37), so this page would keep what it read before.
                    if (prop === "SelectedDevice" && value && value.$id !== undefined) model().reread(value, "ShowMapKeyLights");
                }
                else if (prop === "Devices") hearRows(m);
                else if (prop === "CanAddController") m.dirty.useIt = true;
                else if (prop === "ActiveSlotItems") hearSlots(m);
                else if (prop === "BatchSlotItems") hearBatchSlots(m);
                if (PANEL_PROPS[prop]) m.dirty.panel = true;
                if (BATCH_PROPS[prop]) m.dirty.batch = true;
                if (prop === "ShowSettingsCard" || prop === "HasResettableSettings" || prop === "ShowDeviceTools") m.dirty.settings = true;
                if (TEST_LISTS.indexOf(prop) >= 0) hearTest(m);
                if (prop === "SdlMapping") {
                    hearSdl(m);
                    m.dirty.sdl = true;
                }
                m.dirty.test = true;
                m.dirty.vm = true;
                schedule(m);
            }));
            hearRows(m);
            hearSlots(m);
            hearBatchSlots(m);
            hearTest(m);
            hearSdl(m);
        }
        // A switch between the 3D view and the 2D one gives the panel the
        // other picture now (MainWindow.xaml.cs 645-646).
        var settings = root && root.Main && root.Main.Settings;
        if (settings && typeof settings === "object" && settings.$id !== undefined) {
            m.subs.push(model().on(settings, "Use2DControllerView", function () {
                m.dirty.panel = true;
                schedule(m);
            }));
        }
        schedule(m);
    }

    // -- Mount --

    function mount(root) {
        var m = {
            root: root, undo: [], subs: [], rowSubs: new Map(), rows: new Map(), groups: new Map(),
            dirtyRows: new Set(), fit: new Set(), dirty: {}, frame: 0, vm: null,
            order: { main: [], nc: [], hidden: [] }, where: new Map(),
            sel: { main: new Set(), nc: new Set(), hidden: new Set() },
            keys: false, release: null, arm: null, picked: null, drag: null,
            drops: S.takesDeviceDrops === true,
            stacked: null, wide: null, searchWidth: null, restored: false,
            ident: null, chips: new Map(), slotSubs: [], pic: null, picShown: null,
            test: null, testSubs: [], sdl: null, sdlSubs: [],
            batch: null, batchChips: new Map(), batchSlotSubs: [], reveal: null
        };
        mounted = m;
        root.classList.add("dv-page");
        root.appendChild(headRow(m));
        m.filters = filterRow(m);
        m.filters.hidden = true;
        root.appendChild(m.filters);

        // BodyScroll (739-905): the list's scroller and the panel's, side
        // by side while the page is wide.
        m.body = S.h("div", "dv-body");
        m.body.hidden = true;
        m.listScroll = S.h("div", "dv-listscroll");
        m.card = listCard(m);
        m.listScroll.appendChild(m.card);
        m.panelScroll = S.h("div", "dv-panelscroll");
        var panel = S.h("div", "dv-panel");
        m.empty = S.h("div", "card-border dv-empty");
        m.empty.appendChild(S.h("div", "dv-small", W.Devices_EmptyHint));
        m.empty.hidden = true;
        panel.appendChild(m.empty);
        // SelectedPanel (905-906): the selected device's cards.
        m.selected = S.h("div", "dv-selected");
        m.selected.hidden = true;
        m.selected.appendChild(identityCard(m));
        m.selected.appendChild(testCard(m));
        m.selected.appendChild(sdlCard(m));
        m.selected.appendChild(settingsCard(m));
        m.selected.appendChild(detailsCard(m));
        panel.appendChild(m.selected);
        panel.appendChild(batchCard(m));
        m.panelScroll.appendChild(panel);
        m.body.appendChild(m.listScroll);
        m.body.appendChild(m.panelScroll);
        root.appendChild(m.body);
        UI.upgrade(root);

        // The lists' presses, drags, keys and clicks.
        listen(m, m.card, "mousedown", function (e) { rowPress(m, e); });
        listen(m, m.card, "mousemove", function (e) { rowMove(m, e); });
        listen(m, m.card, "mouseout", function (e) { rowOut(m, e); });
        listen(m, m.card, "mouseup", function (e) { rowRelease(m, e); });
        listen(m, m.card, "dragstart", function (e) { rowDragStart(m, e); });
        listen(m, m.card, "click", function (e) { rowClick(m, e); });
        // A fold that opens shows rows whose pills had no layout to fit.
        listen(m, m.card, "toggle", function (e) {
            if (!e.detail || !e.detail.expanded) return;
            m.rows.forEach(function (v) { if (e.target.contains(v.el)) m.fit.add(v); });
            schedule(m);
        });
        m.undo.push(S.on("deviceDrops", function () {
            var drops = S.takesDeviceDrops === true;
            if (mounted !== m || drops === m.drops) return;
            m.drops = drops;
            drawDrops(m);
        }));
        listen(m, m.card, "keydown", function (e) { listKey(m, e); });
        listen(m, m.card, "focusin", function (e) {
            var rowEl = e.target.closest && e.target.closest(".dv-row");
            if (!rowEl || e.target !== rowEl || !rowEl.boxRowView.key) return;
            view.active[rowEl.boxRowView.key] = rowEl.boxRowView.row.InstanceGuid;
            drawTabStops(m);
        });

        // Whether a key was the input used last (KeyboardNavigation.cs
        // 832-847), for the search box's ring (EmberFocusVisual, App.xaml
        // 1537-1553), as pages/pad-formula.js reads it.
        var capture = { capture: true, passive: true };
        listen(m, document, "keydown", function (e) {
            m.keys = true;
            if (e.key === "Alt" && document.activeElement === m.search.input) m.search.input.classList.add("kb");
        }, capture);
        listen(m, document, "keyup", function () { m.keys = true; }, capture);
        ["pointerdown", "pointerup", "wheel"].forEach(function (type) {
            listen(m, document, type, function () { m.keys = false; }, capture);
        });

        // The page itself scrolls where it is narrow (devices.css). Its
        // element outlives the mount and comes back at its top, which the
        // browser tells as a scroll before the place kept is set again.
        [["list", m.listScroll], ["panel", m.panelScroll], ["body", m.body], ["page", root]].forEach(function (s) {
            listen(m, s[1], "scroll", function () { if (m.restored) view.scroll[s[0]] = s[1].scrollTop; }, { passive: true });
        });

        var watch = new ResizeObserver(function () { if (mounted === m) measure(m); });
        [root, m.filters, m.show.el, m.conn.el, m.card].forEach(function (el) { watch.observe(el); });
        m.undo.push(function () { watch.disconnect(); });

        var md = model();
        if (md) m.undo.push(md.onGraph(function (r) { if (mounted === m) attach(m, r); }));
        measure(m);
    }

    function unmount() {
        var m = mounted;
        if (!m) return;
        mounted = null;
        if (m.frame) window.cancelAnimationFrame(m.frame);
        m.frame = 0;
        window.clearTimeout(m.search.timer);
        window.clearTimeout(m.search.caret);
        window.clearTimeout(m.sdl.settle);
        leavePanel(m);
        settingsDrop(m.settings);
        detailsDrop(m.details);
        endCard(m);
        dropPictures(m);
        stopSubs(m);
        m.undo.forEach(function (undo) { undo(); });
        m.undo = [];
        m.root.classList.remove("dv-page", "dv-stacked");
        ["--dv-gutter-list", "--dv-gutter-panel", "--dv-gutter-body"].forEach(function (p) { m.root.style.removeProperty(p); });
        while (m.root.firstChild) m.root.removeChild(m.root.firstChild);
    }

    // ShowDevice (DevicesPage.xaml.cs 283-308), for a result of Search
    // (shell/landing.js). pick empties the segments and the search box where
    // they hide the row and makes it the picked device. False while the page
    // is not drawn. show opens the folded list that holds the row and gives its
    // line, or null until the box has picked it.
    window.padforge = window.padforge || {};
    window.padforge.devices = {
        pick: function (row) {
            var m = mounted;
            if (!m || !m.vm || !m.where) return false;
            if (!m.where.has(row.$id)) {
                model().set(m.vm, "SearchText", "");
                model().set(m.vm, "Filter", "All");
                model().set(m.vm, "Connection", "All");
            }
            askPick(m, [row]);
            return true;
        },
        show: function (row) {
            var m = mounted, v = m && m.vm && m.rows.get(row.$id);
            if (!v || !v.el.isConnected || m.vm.SelectedDevice !== row) return null;
            var fold = v.el.closest(".fold-part");
            if (fold && fold.boxFold && !fold.boxFold.expanded) fold.boxFold.expand(true);
            return v.el;
        }
    };

    S.page("devices", {
        build: function (root) {
            root.style.setProperty("--dv-halo", halo(emberColor()));
            window.addEventListener("padforge-look-applied", function () { root.style.setProperty("--dv-halo", halo(emberColor())); });
            if (!blank) {
                blank = new Image();
                blank.src = BLANK_GIF;
            }
        },
        show: function (root) {
            unmount();
            mount(root);
        },
        hide: function () {
            unmount();
        }
    });
})();
