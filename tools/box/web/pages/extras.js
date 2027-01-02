// Extras (Views/ExtrasPage.xaml at bb59658c8): the catalog of optional
// features, a tile for each, and each feature's own page (382-536 and
// 537-793). The page shows the catalog until a tile opens an extra, as
// PadForge's view holds the extra that shows (CurrentExtra,
// ExtrasPage.xaml.cs 74-115). Its crumb, Alt+Left, the keyboard's Back key
// and the mouse's back button go back to the catalog (40-54 and 141-160).
//
// Each extra the page carries has a tile and a page of its own, such as
// the Web Controller's tile (416-423) and page (537-793). EXTRAS lists
// them and says which of PadForge's extras are left out. The page binds
// the Dashboard view model, which the box gives as the live root's Engine.
(function () {
    "use strict";

    var S = window.BoxShell, Icons = window.BoxIcons, UI = window.BoxUI;

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = BoxWords({
        Common_Save: "Save",                                         // 62
        Common_Cancel: "Cancel",                                     // 63
        Common_Delete: "Delete",                                     // 64
        Common_Add: "Add",                                           // 65
        Common_Remove: "Remove",                                     // 66
        Common_OK: "OK",                                             // 67
        Common_Refresh: "Refresh",                                   // 70
        Common_Copy: "Copy",                                         // 71
        Common_Duplicate: "Duplicate",                               // 73
        Common_Rename: "Rename",                                     // 74
        Common_On: "On",                                             // 77
        Common_Off: "Off",                                           // 78
        Common_More: "More",                                         // 79
        Home_ShowQr: "Show QR",                                      // 364
        Dashboard_Slot: "Slot",                                      // 386
        Pad_Tab_Preview: "Preview",                                  // 437
        Extras_Title: "Extras",                                      // 438
        Box_WaitsForPicture: "Shows once a PC\u2019s picture is on this device\u2019s own display.",
        Extras_Subtitle: "Optional features. Each one stays out of the way until you turn it on.", // 439
        Extras_OnCount_Format: "{0} of {1} on",                    // 440
        Extras_Group_Play: "More Ways to Play",                      // 441
        Extras_Group_Send: "Send It Elsewhere",                      // 442
        Extras_Group_Screen: "On Screen",                            // 443
        Extras_Group_Programs: "With Other Programs",                // 444
        Extras_Tile_WebController: "Use a phone or tablet as a controller.", // 445
        Extras_RemotePlay_Title: "Remote Play",
        Extras_Tile_HeadTracking: "Look around with a head tracker or VR headset.", // 446
        Extras_Tile_GameTelemetry: "Map speed, pedals and gears from driving games.", // 447
        Extras_Tile_TwitchChat: "Let viewers press buttons by typing in chat.", // 448
        Extras_Tile_RemoteLink: "Drive the virtual controllers on another PC.", // 449
        Extras_Tile_MotionServer: "Send controller motion to emulators.", // 450
        Extras_Tile_Automation: "Let launchers, scripts and assistants work with PadForge.", // 458
        Extras_More_WebController: "Port, plain HTTP, access code",  // 460
        Extras_More_RemoteLink: "Auto-Reconnect, port, pairing identity, connect by address", // 461
        Extras_More_GameTelemetry: "Ports, Full Speed, Custom Formats", // 463
        Extras_PageLine_HeadTracking: "Look around with a head tracker or VR headset while both thumbs stay on the " +
            "buttons.",                                              // 465
        Extras_PageLine_GameTelemetry: "Map the speed, pedals and gears a driving game sends, like any input.", // 466
        Extras_PageLine_MotionServer: "Send controller motion to emulators that read a DSU motion source.", // 467
        Extras_StatusHint_GameTelemetry: "Turn on telemetry output in the game and point it at this PC and port.", // 469
        Extras_StatusHint_MotionServer: "In an emulator on this PC, add a motion source at 127.0.0.1 and this port.", // 470
        Extras_Note_HeadTracking: "The head pose is the Head Tracker row on [Devices]. Map head yaw to a stick axis " +
            "in a controller\u2019s Mappings section.",                // 472
        Extras_Note_GameTelemetry: "The values are the Game Telemetry row on [Devices]. Map them in a " +
            "controller\u2019s Mappings section or use them to trigger macros.", // 473
        Extras_HeadTracking_Sources: "Sources",                      // 475
        Extras_HeadTracking_UdpHint: "OpenTrack and any program that sends OpenTrack\u2019s UDP format.", // 476
        Extras_HeadTracking_Range: "Range",                          // 477
        Extras_HeadTracking_AxisNote: "Per-Axis Range. Zero follows the range above.", // 478
        Extras_GameTelemetry_UnknownGames: "Games PadForge Does Not Know", // 479
        Extras_CopyAddress: "Copy Address",                          // 500
        Extras_WebController_ConnectTitle: "Connect a Phone",        // 502
        Extras_WebController_Step1: "Put the phone on the same network as this PC.", // 503
        Extras_WebController_Step2: "Scan the code with its camera.", // 504
        Extras_WebController_Step3: "Pick a controller layout.",     // 505
        Extras_WebController_Phones: "Phones",                       // 506
        Extras_WebController_NoPhones: "No phones connected.",       // 507
        Extras_WebController_PhonesHint: "A phone that connects shows here and on the Devices page, where you " +
            "assign it to a controller.",                            // 508
        Extras_TwitchChat_ChannelPlaceholder: "Your channel",        // 509
        Extras_TwitchChat_Words: "Words Viewers Can Type",           // 510
        Extras_TwitchChat_Words_Tooltip: "A viewer types a word like !a, and PadForge presses what !a is mapped to on the " +
            "Twitch Chat row of the Devices page. Assign that row to a controller like any device.", // 511
        Extras_TwitchChat_LiveTitle: "While You Are Live",           // 512
        Extras_TwitchChat_DisplayTitle: "Picture for Your Broadcast", // 513
        Extras_RemoteLink_NoPaired: "No paired PCs.",                // 514
        Extras_RemoteLink_PairAnother: "Pair Another PC",            // 515
        Extras_RemoteLink_NoNearby: "No unpaired PCs nearby.",       // 516
        Extras_RemoteLink_PairHowTo: "Turn Remote Link on in PadForge on the other PC. It shows here, and you " +
            "compare a short code on both screens.",                 // 517
        Extras_Automation_Title: "Automation",                       // 653
        Extras_Automation_Switch: "Allow Outside Programs",          // 654
        Dashboard_MotionServer: "Motion Server",                     // 799
        Dashboard_DsuDescription: "DSU/CemuHook Motion Provider protocol server for gyro and accelerometer data.", // 800
        Dashboard_EnableDsu: "Enable DSU Motion Server (CemuHook Motion Provider Protocol)", // 801
        Dashboard_Port: "Port",                                      // 802
        Dashboard_WebControllerPort: "Web Controller Port",          // 803
        Dashboard_RemoteLinkPort: "Remote Link Port",                // 804
        Dashboard_MotionServerPort: "Motion Server Port",            // 805
        Dashboard_DsuFooter: "Provides gyro and accelerometer data to Cemu, Dolphin, Yuzu, etc.", // 806
        Dashboard_HeadTrackingFooter: "Works with OpenTrack and any tracker that sends OpenTrack\u2019s UDP output or " +
            "writes FreeTrack 2.0 shared memory, and with an OpenXR runtime on this machine that can run a session in " +
            "the background.",                                       // 1018
        Dashboard_WebController: "Web Controller",                   // 1038
        Dashboard_WebDescription: "Use a phone or tablet as a controller. Nothing to install on the phone.", // 1039
        Dashboard_EnableWeb: "Enable Web Controller Server",         // 1040
        Dashboard_WebPlainTitle: "Plain HTTP Address",               // 1041
        Dashboard_WebPlainDescription: "A second address without HTTPS, for browsers that refuse PadForge\u2019s " +
            "certificate and for a tunnel or reverse proxy that brings its own. Phone motion needs HTTPS, so here " +
            "it works only through a tunnel or proxy that serves HTTPS.", // 1042
        Dashboard_WebPlainEnable: "Also Serve Plain HTTP",           // 1043
        Dashboard_WebPlainPort: "Plain HTTP Port",                   // 1044
        Dashboard_WebPlainLocalOnly: "This PC Only",                 // 1045
        Dashboard_WebPlainLocalOnlyHint: "For a tunnel or reverse proxy on this PC. Other devices cannot open " +
            "the plain address.",                                    // 1046
        Dashboard_WebAccessCode: "Access Code",                      // 1047
        Dashboard_WebAccessCodeHint: "The plain address opens only with this code, and the link below includes " +
            "it. A new code disconnects everyone on the plain address.", // 1048
        Dashboard_WebNewAccessCode: "New Code",                      // 1049
        Dashboard_RemoteLink: "Remote Link",                         // 1051
        Dashboard_RemoteLinkDescription: "Drive the virtual controllers on another PC. After a one-time " +
            "pairing, a trusted PC reconnects automatically.",       // 1052
        Dashboard_EnableRemoteLink: "Enable Remote Link Server",     // 1053
        Dashboard_RemoteLinkFooter: "A paired PC can drive this one\u2019s gamepad output, and unless you " +
            "limit it, its keyboard, mouse, and macros too.",        // 1054
        Dashboard_RemoteLinkConnect: "Connect by Address",           // 1055
        Dashboard_RemoteLinkConnectButton: "Pair / Connect",         // 1056
        RemoteLink_PairTitle: "Pair with Another PC?",               // 1060
        RemoteLink_PairPrompt: "Check that both screens show the same code.", // 1061
        RemoteLink_Pair: "Pair",                                     // 1062
        RemoteLink_Reject: "Reject",                                 // 1063
        RemoteLink_GamepadOnly: "Gamepad Only",                      // 1064
        RemoteLink_Identity: "Identity",                             // 1065
        RemoteLink_ConsentWarning: "A paired PC can drive this PC\u2019s gamepad output, and unless you " +
            "limit it, its keyboard, mouse, and macros too.",        // 1066
        RemoteLink_PairedPeers: "Paired PCs",                        // 1067
        RemoteLink_PairedPeersDescription: "PCs you have paired with for Remote Link. Revoke one to stop it " +
            "connecting. It would have to pair again.",              // 1068
        RemoteLink_Revoke: "Revoke",                                 // 1069
        RemoteLink_RevokeAll: "Revoke All",                          // 1070
        DreamcastScreen_Mode_Label: "Show",                          // 1603
        DreamcastScreen_Mode_Picture: "Chosen Picture",              // 1610
        DreamcastScreen_ChoosePicture: "Choose Picture\u2026",       // 1618
        DreamcastScreen_RemoveProfilePicture: "Remove Profile Picture", // 1620
        Pad_ResetSection_Format: "Reset {0}",                        // 2087
        Pad_ResetAll: "Reset All",                                   // 2400
        Macro_Name: "Name",                                          // 2603
        RemoteLink_IdentityTitle: "Pairing Identity",                // 4440
        RemoteLink_IdentityDescription: "How this PC\u2019s pairing identity is stored. Choose a portable mode " +
            "to carry your pairings on a thumb drive between machines.", // 4443
        RemoteLink_PasswordConfirm: "Type It Again",                 // 4449
        RemoteLink_PasswordLabel: "Password",                        // 4452
        RemoteLink_AutoReconnect: "Auto-Reconnect",                  // 4519
        Common_Close: "Close",                                       // 4674
        Dashboard_HeadTracking: "Head Tracking",                     // 4713
        Dashboard_HeadTrackingDesc: "Reads a head pose from OpenTrack\u2019s UDP output, from the FreeTrack 2.0 " +
            "shared memory, or from a VR headset through an OpenXR runtime, and exposes it as six axes on a Head " +
            "Tracker device: yaw, pitch, roll, and the three translations. Map head yaw to a stick axis to look " +
            "around while both thumbs stay on the buttons.",          // 4714
        Dashboard_HeadTrackingEnable: "Enable UDP Tracking Input",   // 4715
        Dashboard_HeadTrackingEnable_Tooltip: "Receive head tracking over UDP. FreeTrack input can be enabled " +
            "separately.",                                           // 4716
        Dashboard_HeadTrackingPort: "UDP Port",                      // 4732
        Dashboard_HeadTrackingPort_Tooltip: "The port OpenTrack\u2019s \u201cUDP over network\u201d output sends to. " +
            "OpenTrack\u2019s default is 4242.",                      // 4733
        Dashboard_HeadTrackingRotationRange: "Rotation Range (degrees)", // 4734
        Dashboard_HeadTrackingRotationRange_Tooltip: "Head rotation that moves the yaw, pitch, and roll axes to " +
            "full deflection.",                                      // 4735
        Dashboard_HeadTrackingTranslationRange: "Translation Range (cm)", // 4736
        Dashboard_HeadTrackingTranslationRange_Tooltip: "Head travel that moves the X, Y, and Z axes to full " +
            "deflection.",                                           // 4737
        Dashboard_HeadTrackingAxisRanges: "Per-Axis Range",          // 4738
        Dashboard_HeadTrackingAxisRangesDesc: "Set one axis on its own. Zero follows the range above. Rotation is " +
            "in degrees, travel in centimeters.",                    // 4739
        Dashboard_HeadTrackingAxisRange_Tooltip: "Movement on this axis at full deflection. Zero follows the shared " +
            "range above.",                                          // 4740
        Dashboard_HeadTrackingAxisYaw: "Yaw",                        // 4741
        Dashboard_HeadTrackingAxisPitch: "Pitch",                    // 4742
        Dashboard_HeadTrackingAxisRoll: "Roll",                      // 4743
        Dashboard_HeadTrackingAxisX: "Lean Left and Right",          // 4744
        Dashboard_HeadTrackingAxisY: "Rise and Crouch",              // 4745
        Dashboard_HeadTrackingAxisZ: "Lean Forward and Back",        // 4746
        Dashboard_RemoteLinkMyCode: "This PC\u2019s Code",                  // 5517
        Dashboard_RemoteLinkMyCode_Hint: "Swap codes with the other person: paste theirs into Connect by " +
            "Address, under More, while they paste yours, then you both click Pair / Connect. That opens a direct " +
            "path across the internet, no VPN needed. The code refreshes while Remote Link runs.", // 5518
        RemoteLink_AllowAssignments: "Allow Remote Assignment Changes", // 5725
        RemoteLink_AssignmentPermissionDescription: "Lets this peer assign its shared devices to this PC\u2019s " +
            "existing virtual controllers. Turning this off preserves existing assignments.", // 5728
        RemoteLink_AssignDevices: "Assign Shared Devices",            // 5731
        RemoteLink_AssignmentDescription: "Pick a device, then the controllers on that PC it should drive.", // 5737
        RemoteLink_SharedFromThisPc: "Shared from This PC",          // 5740
        KeyboardScreen_PictureFilter: "Pictures (*.png, *.jpg, *.bmp, *.gif)|*.png;*.jpg;*.jpeg;*.bmp;*.gif|All " +
            "Files (*.*)|*.*",                                       // 6089
        KeyboardScreen_Pan_Label: "Pan",                             // 6090
        KeyboardScreen_PanX: "Pan X",                                // 6091
        KeyboardScreen_PanY: "Pan Y",                                // 6092
        KeyboardScreen_Subtitle: "Pick what it shows. Nothing changes until you save.", // 6093
        Dashboard_GameTelemetry: "Game Telemetry",                   // 6215
        Dashboard_GameTelemetryDescription: "Puts the telemetry driving games send, and Assetto Corsa\u2019s shared " +
            "memory, on the Game Telemetry row of the Devices page. Map its speed, pedals and gears like any input, " +
            "trigger macros with them, or test them in a Custom Expression. While it listens, a wheel\u2019s RPM shift " +
            "LEDs read the game from here too.",                     // 6216
        Dashboard_EnableGameTelemetry: "Listen for Game Telemetry",  // 6217
        Dashboard_GameTelemetryGame: "Game",                         // 6218
        Dashboard_GameTelemetryGame_Tooltip: "Auto-Detect tells the game from its packets. Picking Project CARS 2 " +
            "and Automobilista 2, or the truck simulators, also sets the port those games always send to.", // 6219
        Dashboard_GameTelemetryPort: "Game Telemetry Port",          // 6220
        Dashboard_GameTelemetryForwardPort: "Forward to Port",       // 6221
        Dashboard_GameTelemetryForwardPort_Tooltip: "Copies every packet to this port on this PC, so another program " +
            "such as SimHub keeps receiving it. 0 forwards nothing.", // 6222
        Dashboard_GameTelemetryFullSpeed: "Full Speed (km/h)",       // 6223
        Dashboard_GameTelemetryFullSpeed_Tooltip: "The speed that moves the Speed axis all the way.", // 6224
        Dashboard_GameTelemetryFormats: "Custom Formats\u2026",      // 6225
        Dashboard_GameTelemetryFormats_Tooltip: "Describes the packets of a game PadForge does not know, field by field.", // 6226
        Dashboard_GameTelemetryFooter: "Turn on telemetry output in each game and point it at this PC and port. F1, " +
            "the Codemasters games and EA SPORTS WRC use 20777 unless changed, Project CARS 2 and Automobilista 2 " +
            "always use 5606, and MrHokss\u2019s plugin for the truck simulators uses 49001. Assetto Corsa and ACC need " +
            "no port.",                                              // 6227
        Dashboard_TwitchChat: "Twitch Chat",                         // 6229
        Dashboard_TwitchChatDescription: "Let the people watching your stream play by typing in its chat. PadForge " +
            "reads the chat without signing in and never posts in it.", // 6230
        Dashboard_EnableTwitchChat: "Read Twitch Chat",              // 6231
        Dashboard_TwitchChatChannel: "Channel",                      // 6232
        Dashboard_TwitchChatChannel_Tooltip: "Your channel\u2019s name or its twitch.tv address.", // 6233
        Dashboard_TwitchChatClaimApproval: "Who Approves !claim",    // 6234
        Dashboard_TwitchChatClaimApproval_Tooltip: "Who can give a viewer the sole control they ask for with " +
            "!claim, by typing !accept @name. Two viewers can be one person with spare accounts.", // 6235
        TwitchChat_Approval_Streamer: "Only You",                    // 6236
        TwitchChat_Approval_Moderators: "You and Your Moderators",   // 6237
        TwitchChat_Approval_Viewers: "You, Your Moderators or Two Other Viewers", // 6238
        TwitchChat_Pause: "Pause",                                   // 6239
        TwitchChat_Resume: "Resume",                                 // 6240
        TwitchChat_Pause_Tooltip: "Stops the command playing, clears the line and ignores chat commands until you " +
            "resume.",                                               // 6241
        TwitchChat_Skip: "Skip",                                     // 6242
        TwitchChat_Skip_Tooltip: "Stops the command playing. The next one in line starts.", // 6243
        TwitchChat_ClearLine: "Clear Line",                          // 6244
        TwitchChat_ClearLine_Tooltip: "Drops the commands waiting in line. The one playing finishes.", // 6245
        TwitchChat_EndClaim: "End Claim",                            // 6246
        TwitchChat_EndClaim_Tooltip: "Ends the sole control a viewer took with !claim.", // 6247
        Dashboard_TwitchChatDisplay: "Add this address to OBS as a browser source.", // 6254
        Dashboard_TwitchChatDisplayOff: "The picture needs the Web Controller and its plain HTTP address. Turn on " +
            "Also Serve Plain HTTP on the Web Controller page, under More. This PC Only is enough for OBS on this PC.", // 6255
        Dashboard_TwitchChatFooter: "Viewers take turns with !claim and skip a command with !skip. The newest 20 " +
            "commands wait in line, and a command runs for at most 10 seconds.", // 6256
        TwitchChat_ManageButton: "Manage Chat Commands",             // 6257
        TwitchChat_DialogTitle: "Chat Commands",                     // 6258
        TwitchChat_DialogSubtitle: "Each word is a button on the Twitch Chat row. A viewer types it with an " +
            "exclamation mark.",                                     // 6259
        TwitchChat_DialogHint: "Viewers type ! and a word in your stream\u2019s chat, like !jump. Each word is a button " +
            "on the Twitch Chat row, mapped like any input. !a500ms holds A for 500 ms, !a+b presses both, and !a b " +
            "presses one after the other.",                          // 6260
        TwitchChat_WordLabel: "Word",                                // 6261
        TwitchChat_WordPlaceholder: "jump",                          // 6262
        TwitchChat_AddButton: "Add",                                 // 6263
        TwitchChat_ListHeader: "Words",                              // 6264
        TwitchChat_RestoreButton: "Restore Usual Words",             // 6265
        TwitchChat_RestoreButton_Tooltip: "Adds back any of the preset words you removed: a, b, x, y, lb, rb, lt, rt, " +
            "select, start, ls, rs, up, down, left and right.",      // 6266
        Telemetry_Formats_Title: "Custom Formats",                   // 6290
        Telemetry_Formats_Description: "Describe the telemetry packets of a game PadForge does not know.", // 6291
        Telemetry_Formats_Add: "Add Format",                         // 6292
        Telemetry_Formats_Name: "Name",                              // 6294
        Telemetry_Formats_Kind: "Packets",                           // 6295
        Telemetry_Formats_Length: "Length (bytes)",                  // 6298
        Telemetry_Formats_Length_Tooltip: "Only packets of exactly this many bytes are read with this format. With 0, " +
            "any packet is read, and Auto-Detect leaves the format alone, so pick it by name.", // 6299
        Telemetry_Formats_Key: "Required Key",                       // 6300
        Telemetry_Formats_Key_Tooltip: "Only JSON packets that carry this key are read with this format. Left empty, any " +
            "packet is read, and Auto-Detect leaves the format alone, so pick it by name.", // 6301
        Telemetry_Formats_ByteOrder: "Byte Order",                   // 6302
        Telemetry_Formats_ByteOrder_Tooltip: "Little-Endian puts each number\u2019s least significant byte first, as games " +
            "on a PC almost always do. Big-Endian puts the most significant byte first.", // 6303
        Telemetry_Formats_GearValues: "Gear Values",                 // 6306
        Telemetry_Formats_GearValues_Tooltip: "The gear field has its own numbers for reverse and neutral, as Forza\u2019s 0 " +
            "and 11 are. When this is off, a negative gear is reverse and 0 is neutral.", // 6307
        Telemetry_Formats_GearReverse: "Reverse",                    // 6308
        Telemetry_Formats_GearNeutral: "Neutral",                    // 6309
        Telemetry_Formats_More: "Required Key for JSON packets, gear values", // 6310
        Telemetry_Formats_Fields: "Fields",                          // 6311
        Telemetry_Formats_FieldsHint: "Each field reads a number at its offset, or under its key in JSON (dots reach into " +
            "nested objects), and multiplies it by the scale. After the scale, speed is in km/h, the pedals run from 0 to 1, " +
            "and steering from -1 at full left to 1 at full right. A variable\u2019s axis runs from its Min at rest to its " +
            "Max at full.",                                          // 6312
        Telemetry_Formats_ColTarget: "Reads Into",                   // 6313
        Telemetry_Formats_ColName: "Variable Name",                  // 6314
        Telemetry_Formats_ColOffset: "Offset",                       // 6315
        Telemetry_Formats_ColType: "Type",                           // 6316
        Telemetry_Formats_ColKey: "JSON Key",                        // 6317
        Telemetry_Formats_ColScale: "Scale",                         // 6318
        Telemetry_Formats_ColMin: "Min",                             // 6319
        Telemetry_Formats_ColMax: "Max",                             // 6320
        Telemetry_Formats_AddField: "Add Field",                     // 6321
        Telemetry_Formats_RemoveField: "Remove Field",               // 6322
        KeyboardScreen_Zoom_Label: "Zoom",                           // 6451
    });

    var mounted = null, shownKey = null;
    function model() { return window.padforge && window.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }

    // An extra's glyph: Fluent's in place of PadForge's MDL2, which cannot
    // ship (shell/icons.js).
    function glyph(name, size) { return Icons.shape(window.BoxSymbols.regular[name], size); }

    // The catalog's extras the page carries, in PadForge's order, with what
    // each tile binds (416-533). Globe24 stands in for MDL2's E774.
    //
    // Game Mods (464-470 and 1691-1770) is left out, since it needs a game on
    // the PC: a DSX mod in that game sends to 127.0.0.1 port 6969, and
    // PadForge names each sender by the process that owns its port on that PC
    // (GameModServer.cs 1-25), so no mod reaches the box.
    //
    // Automation (520-526 and 3109-3571), Plugins (527-533 and 3572-3962)
    // and the Magnifier (508-514 and 2882-3107) each have their page in a
    // file of its own (pages/extras-automation.js, pages/extras-plugins.js
    // and pages/extras-magnifier.js). Automation shows only where the box
    // offers outside programs (S.outsidePrograms).
    //
    // The On Screen group (473-515) shows on the box's own display, over a
    // PC's picture. The page of the Overlays (476-481 and 1771-2007) is in
    // pages/extras-overlays.js, those of the Touchpad Overlay (482-488 and
    // 2009-2088) and the Touch Controller (489-495 and 2092-2423) are in
    // pages/extras-touch.js, and those of the Screen Overlay and the
    // Crosshair are in pages/extras-onscreen.js.
    var EXTRAS = [
        {
            key: "WebController", group: "Play", symbol: "Globe24", title: W.Dashboard_WebController,
            line: W.Extras_Tile_WebController, switchLabel: W.Dashboard_EnableWeb, action: W.Home_ShowQr,
            on: "EnableWebController", status: "WebControllerStatus", page: webControllerPage
        },
        // PadForge's Remote Play shows the PC it runs on, and the box is on the
        // other side: it shows such a PC. So this one is an object of the box's
        // own (model/PageRoot.RemotePlay.cs). There is nothing to turn on, so
        // it has no switch and counts neither as on nor as off.
        // PhoneDesktop24 stands in for MDL2's EA6C. pages/extras-remoteplay.js
        // draws the page.
        {
            key: "RemotePlay", group: "Play", symbol: "PhoneDesktop24", title: W.Extras_RemotePlay_Title,
            of: remotePlay, on: "IsReady", status: "StatusText",
            get line() { var o = remotePlay(); return o && o.Words ? str(o.Words.Tile) : ""; },
            offered: function () { return !!remotePlay(); },
            page: function (m, x) { return S.remotePlayPage(m, x); }
        },
        // Person24 stands in for MDL2's E77B, Contact, as for the head
        // tracker's device kind (controls/controls.js, E77B). The switch's
        // reset is ResetHeadTrackingSourcesCommand (842).
        {
            key: "HeadTracking", group: "Play", symbol: "Person24", title: W.Dashboard_HeadTracking,
            line: W.Extras_Tile_HeadTracking, switchLabel: W.Dashboard_HeadTracking,
            on: "HeadTrackingAnyEnabled", status: "HeadTrackingStatus", page: headTrackingPage,
            resetCommand: "ResetHeadTrackingSourcesCommand"
        },
        // Gauge24 stands in for MDL2's EC4A, SpeedHigh, as for the telemetry
        // device kind (controls/controls.js, EC4A).
        {
            key: "GameTelemetry", group: "Play", symbol: "Gauge24", title: W.Dashboard_GameTelemetry,
            line: W.Extras_Tile_GameTelemetry, switchLabel: W.Dashboard_EnableGameTelemetry,
            on: "EnableGameTelemetry", status: "GameTelemetryStatus", page: gameTelemetryPage
        },
        // ChatMultiple24 stands in for MDL2's E8F2, ChatBubbles, as for the
        // Twitch chat device kind (controls/controls.js, E8F2).
        {
            key: "TwitchChat", group: "Play", symbol: "ChatMultiple24", title: W.Dashboard_TwitchChat,
            line: W.Extras_Tile_TwitchChat, switchLabel: W.Dashboard_EnableTwitchChat,
            on: "EnableTwitchChat", status: "TwitchChatStatus", page: twitchChatPage
        },
        // Router24 stands in for MDL2's E969, a device sending.
        {
            key: "RemoteLink", group: "Send", symbol: "Router24", title: W.Dashboard_RemoteLink,
            line: W.Extras_Tile_RemoteLink, switchLabel: W.Dashboard_EnableRemoteLink,
            on: "EnableRemoteLink", status: "RemoteLinkStatus", page: remoteLinkPage
        },
        // ArrowRotateClockwise24 stands in for MDL2's E7AD, Rotate, as on the
        // Gyro card (controls/controls.js, E7AD).
        {
            key: "MotionServer", group: "Send", symbol: "ArrowRotateClockwise24", title: W.Dashboard_MotionServer,
            line: W.Extras_Tile_MotionServer, switchLabel: W.Dashboard_EnableDsu,
            on: "EnableDsuMotionServer", status: "DsuServerStatus", page: motionServerPage
        },
        // SettingsCogMultiple24 stands in for MDL2's E9F5, Processing, two
        // gears that turn each other. pages/extras-automation.js draws the
        // page.
        {
            key: "Automation", group: "Programs", symbol: "SettingsCogMultiple24", title: W.Extras_Automation_Title,
            line: W.Extras_Tile_Automation, switchLabel: W.Extras_Automation_Switch,
            on: "EnableAutomation", status: "AutomationStatus",
            offered: function () { return S.outsidePrograms(); },
            page: function (m, x) { return S.automationPage(m, x); }
        }
    ];
    // The extras the box offers, which Home's Extras in Use tiles read too
    // (home.js, extrasOf). extras-plugins.js joins the catalog as it loads.
    S.extrasCatalog = EXTRAS;
    S.extrasOffered = function () { return EXTRAS.filter(function (x) { return !x.offered || x.offered(); }); };
    function remotePlay() {
        var md = model(), r = md && md.root(), o = r && r.RemotePlay;
        return o && o.$id !== undefined ? o : null;
    }
    // The Magnifier, the Touchpad Overlay and the Touch Controller (x.runs)
    // show over a PC's picture on the box's display and nowhere else. PadForge
    // calls one Running once its window is open, which on a PC is when it
    // shows. Here the status says what it waits for until a PC is on the
    // display. A box that does not say so changes nothing.
    function waitsForPicture() {
        var play = remotePlay();
        return !!play && play.ShowsPc === false;
    }
    function onPicture(m, update) {
        var play = remotePlay();
        if (play) m.src.watch(play, "ShowsPc", update);
    }
    S.extraStatus = function (x, vm) {
        if (x.runs && x.runs(vm) && waitsForPicture()) return W.Box_WaitsForPicture;
        return x.statusOf ? x.statusOf(vm) : (x.of ? x.of() : vm)[x.status];
    };
    // What an extra binds: the Dashboard, or the object that x.of gives, whose
    // extra has no switch.
    function boundTo(m, x) { return x.of ? x.of() : m.vm; }
    var GROUPS = [
        { key: "Play", words: W.Extras_Group_Play },
        { key: "Send", words: W.Extras_Group_Send },
        { key: "Screen", words: W.Extras_Group_Screen },
        { key: "Programs", words: W.Extras_Group_Programs }
    ];

    // -- The page --

    function mount(root) {
        var Kit = window.BoxPadKit;
        var m = { root: root, kit: Kit, src: new Kit.Source(), page: new Kit.Source(), vm: null, off: null };
        mounted = m;
        // The gutter: 36 at the sides and the foot, 26 over the title, text
        // with no size of its own at 14 (379-380).
        m.column = S.h("div", "page-column wide pad-kit ex-page");
        root.appendChild(m.column);
        // Alt+Left and the keyboard's Back key (46-54).
        m.page.listen(root, "keydown", function (e) {
            if (!shownKey) return;
            var back = (e.key === "ArrowLeft" && e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey) || e.key === "BrowserBack";
            if (!back) return;
            e.preventDefault();
            showCatalog(m);
        });
        // The mouse's back button (154-160).
        m.page.listen(root, "mousedown", function (e) {
            if (e.button !== 3 || !shownKey) return;
            e.preventDefault();
            showCatalog(m);
        });
        var md = model();
        if (md) m.off = md.onGraph(function (r) { if (mounted === m) attach(m, r); });
    }

    // The graph's Dashboard. The page is drawn again for each graph, and
    // keeps the extra that shows.
    function attach(m, r) {
        m.src.close();
        m.src = new m.kit.Source();
        m.vm = r && r.Live && r.Live.Engine && r.Live.Engine.$id !== undefined ? r.Live.Engine : null;
        m.column.textContent = "";
        if (!m.vm) {
            m.column.appendChild(S.h("h1", "page-title ex-title", W.Extras_Title));
            return;
        }
        m.catalog = catalog(m);
        m.column.appendChild(m.catalog);
        m.pages = {};
        S.extrasOffered().forEach(function (x) {
            var p = x.page(m, x);
            p.hidden = true;
            m.pages[x.key] = p;
            m.column.appendChild(p);
        });
        show(m, shownKey);
        UI.upgrade(m.column);
        openAsked(m);
    }

    // The extra a tile of Home's Extras in Use asked for
    // (ExtraInUse_OpenRequested, HomePage.xaml.cs 152): its page, as
    // Tile_OpenRequested opens it here.
    function openAsked(m) {
        var key = S.extrasOpenKey;
        if (!key || !m || !m.pages || !m.pages[key]) return;
        S.extrasOpenKey = null;
        open(m, key);
    }

    // Show (97-115): one extra's page, or the catalog for null, and the
    // page scrolled to its top.
    function show(m, key) {
        if (key && !m.pages[key]) key = null;
        m.catalog.hidden = !!key;
        Object.keys(m.pages).forEach(function (k) { m.pages[k].hidden = k !== key; });
        shownKey = key;
        m.root.scrollTop = 0;
        tellShown(m);
    }

    // The extra whose page shows, for what PadForge does as one comes on or
    // goes (Show, ExtrasPage.xaml.cs 97-115): the box hears its key through
    // ExtraShown, or null for the catalog and for another page, once for
    // each change.
    var toldKey = null, toldRoot = null;
    function tellShown(m) {
        var M = model(), r = M && M.root(), key = m && !m.root.hidden ? shownKey : null;
        if (!r || !m || !m.src.has(r, "ExtraShown") || (toldRoot === r && toldKey === key)) return;
        toldRoot = r;
        toldKey = key;
        M.invoke(r, "ExtraShown", { key: key });
    }

    // ShowCatalog (86-92): back from an extra's page, the focus goes to
    // that extra's tile.
    function showCatalog(m) {
        var from = shownKey;
        show(m, null);
        var tile = from && m.catalog.querySelector('.ex-tile[data-key="' + from + '"] .ex-open');
        if (tile) tile.focus();
    }

    // Tile_OpenRequested (141-149): the extra's page, and the focus on its
    // first control.
    function open(m, key) {
        show(m, key);
        var first = m.pages[key] && m.pages[key].querySelector("button, input, select, [tabindex]");
        if (first) first.focus();
    }

    // -- The catalog (382-536) --

    function catalog(m) {
        var view = S.h("div", "ex-catalog");
        // The head (397-411): the title and the line under it, and how many
        // extras are on at its end, the number in the display face.
        var head = S.h("div", "ex-head");
        var titles = S.h("div", "ex-head-titles");
        titles.appendChild(S.h("h1", "page-title ex-title", W.Extras_Title));
        titles.appendChild(S.h("div", "ex-line ex-subtitle", W.Extras_Subtitle));
        head.appendChild(titles);
        var count = S.h("div", "ex-count");
        count.setAttribute("role", "status");
        head.appendChild(count);
        view.appendChild(head);
        // The count is PadForge's ExtrasOnLead, ExtrasOnNumber, ExtrasOnTail
        // and ExtrasOnSpoken (DashboardViewModel.Home.cs 301-317):
        // Extras_OnCount_Format split around the number as SplitAroundPlace
        // splits it (SettingsViewModel.cs 2363-2371). The number and the
        // total are the catalog's, in place of PadForge's fifteen, as Home
        // counts (home.js, extrasOf), since the box leaves some out. A left
        // out extra whose switch is on counts on neither page.
        var offered = S.extrasOffered(), switched = offered.filter(function (x) { return !x.of; });
        function counted() {
            var on = String(switched.filter(function (x) { return m.vm[x.on] === true; }).length);
            var total = String(switched.length), f = W.Extras_OnCount_Format, at = f.indexOf("{0}");
            function place(t) { return t.split("{1}").join(total); }
            count.textContent = "";
            count.appendChild(document.createTextNode(place(at < 0 ? f : f.substring(0, at))));
            count.appendChild(S.h("span", "ex-count-number", on));
            count.appendChild(document.createTextNode(place(at < 0 ? "" : f.substring(at + 3))));
            count.setAttribute("aria-label", place(f.split("{0}").join(on)));
        }
        m.src.watch(m.vm, switched.map(function (x) { return x.on; }), counted);
        counted();
        GROUPS.forEach(function (g) {
            var extras = offered.filter(function (x) { return x.group === g.key; });
            if (!extras.length) return;
            view.appendChild(S.h("h2", "ex-section-title", g.words));
            var grid = S.h("div", "ex-tiles");
            extras.forEach(function (x) { grid.appendChild(tile(m, x)); });
            view.appendChild(grid);
        });
        return view;
    }

    // ExtraTile (Controls/ExtraTile.cs, ControllerIcons.xaml 1092-1240):
    // the glyph on its square, the name, the switch at the head's end, one
    // line, and the foot: Off, or a dot and the live status (On while it
    // reports none). The face is one button under the rest that opens the
    // extra's page. Show QR stands at the foot's end while the tile is lit,
    // and opens the page too. A tile is lit while its extra is on and the
    // engine runs (Heat.IsLive, IsEngineOn, 396). One without a switch always
    // shows its status.
    function tile(m, x) {
        var vm = m.vm, kit = m.kit, of = boundTo(m, x);
        var t = S.h("div", "card-border ex-tile");
        t.setAttribute("data-key", x.key);
        var face = S.h("button", "ex-open");
        face.type = "button";
        face.setAttribute("aria-label", x.title);
        face.setAttribute("aria-description", x.line);
        face.addEventListener("click", function () { open(m, x.key); });
        t.appendChild(face);
        var parts = S.h("div", "ex-parts");
        var square = S.h("div", "ex-square");
        square.appendChild(glyph(x.symbol, 19));
        parts.appendChild(square);
        parts.appendChild(S.h("div", "ex-tile-title", x.title));
        if (!x.of) parts.appendChild(kit.switchCheck(m.src, vm, x.on, x.switchLabel));
        parts.appendChild(S.h("div", "ex-tile-line", x.line));
        var foot = S.h("div", "ex-foot");
        var dot = S.h("span", "ex-dot");
        dot.setAttribute("aria-hidden", "true");
        var word = S.h("span", "ex-state", W.Common_Off);
        var status = S.h("span", "ex-status");
        foot.appendChild(dot);
        foot.appendChild(word);
        foot.appendChild(status);
        var action = null;
        if (x.action) {
            action = S.h("button", "ui-button ex-action", x.action);
            action.type = "button";
            action.addEventListener("click", function () { open(m, x.key); });
            foot.appendChild(action);
        }
        parts.appendChild(foot);
        t.appendChild(parts);
        function update() {
            var on = of[x.on] === true, lit = on && vm.IsEngineOn === true;
            var words = str(S.extraStatus(x, vm));
            t.classList.toggle("on", on);
            t.classList.toggle("lit", lit);
            word.textContent = on ? W.Common_On : W.Common_Off;
            var says = (on || !!x.of) && words !== "";
            word.hidden = says;
            status.hidden = !says;
            status.textContent = words;
            face.title = says ? words : "";
            if (says) face.setAttribute("aria-description", x.line + " " + words);
            else face.setAttribute("aria-description", x.line);
            if (action) action.hidden = !lit;
        }
        m.src.watch(of, [x.on, x.status], update);
        m.src.watch(vm, "IsEngineOn", update);
        if (x.statusWatch && x.statusWatch.obj(vm)) m.src.watch(x.statusWatch.obj(vm), x.statusWatch.prop, update);
        if (x.runs) onPicture(m, update);
        update();
        return t;
    }

    // -- Parts an extra's page shares --

    // The crumb atop each extra's page, as 549-555 draw the Web Controller's:
    // Extras, a slash, the extra's name. ExtrasCrumb is LinkButton (69,
    // App.xaml 968-989): its words at 13 in the hot ember, underlined, in
    // the link's hover color under the pointer.
    function crumb(m, name) {
        var c = S.h("div", "ex-crumb");
        var back = S.h("button", "ex-link ex-crumb-link", W.Extras_Title);
        back.type = "button";
        back.addEventListener("click", function () { showCatalog(m); });
        c.appendChild(back);
        c.appendChild(S.h("span", "ex-crumb-text ex-crumb-slash", "/"));
        c.appendChild(S.h("span", "ex-crumb-text", name));
        return c;
    }

    // ExtraBadge (ExtraMarks.cs 12-45, ControllerIcons.xaml 1246-1268): the
    // glyph on the raised steel 40 square while the extra is off, and in
    // ember on the warm well while it is on.
    function badge(m, x) {
        var b = S.h("div", "ex-badge");
        b.setAttribute("aria-hidden", "true");
        b.appendChild(glyph(x.symbol, 18));
        var of = boundTo(m, x);
        function update() { b.classList.toggle("on", of[x.on] === true); }
        m.src.watch(of, x.on, update);
        update();
        return b;
    }

    // StatusFlame (ExtraMarks.cs 47-80, ControllerIcons.xaml 1273-1305): an
    // outline while the extra is off, gold while it is on and waits, ember
    // while it works, which pausedProp, where given, holds back (1229-1240).
    // overPicture: the extra shows over a PC's picture alone.
    function statusFlame(m, onProp, liveProp, pausedProp, overPicture) {
        var box = S.h("span", "ex-flame");
        box.setAttribute("aria-hidden", "true");
        function update() {
            var on = m.vm[onProp] === true, live = on && m.vm[liveProp] === true && !(pausedProp && m.vm[pausedProp] === true)
                && !(overPicture && waitsForPicture());
            box.textContent = "";
            box.appendChild(Icons.flame(12, live ? "lit" : on ? "cooling" : "cold", 1.2));
            box.classList.toggle("wait", on && !live);
        }
        m.src.watch(m.vm, pausedProp ? [onProp, liveProp, pausedProp] : [onProp, liveProp], update);
        if (overPicture) onPicture(m, update);
        update();
        return box;
    }

    // A warning line with the gold flame before it (638-642 and 761-775).
    function warnLine(text) {
        var d = S.h("div", "ex-warn");
        var f = S.h("span", "ex-flame wait");
        f.setAttribute("aria-hidden", "true");
        f.appendChild(Icons.flame(16, "cooling"));
        d.appendChild(f);
        var t = S.h("span", "ex-warn-text");
        d.appendChild(t);
        d.text = t;
        return d;
    }

    // A row of an extra's page (SettingRow, MinHeight 44) whose label is
    // the page's DzLabel, 230 wide (545-547).
    function row(m, label, tip) {
        var r = m.kit.settingRow({ minHeight: 44 });
        r.add(m.kit.rowLabel("ex-label", label, tip));
        return r;
    }

    function reset(m, prop, label) {
        return m.kit.settingReset(m.src, m.vm, "ResetSettingCommand", label, prop);
    }

    function commandReset(m, command, label) {
        return m.kit.settingReset(m.src, m.vm, command, label);
    }

    // What the page wrote and the box has not answered yet: an answer to
    // one of the page's own writes moves nothing.
    function ours(sent, v) {
        var at = sent.indexOf(v);
        if (at < 0) {
            sent.length = 0;
            return false;
        }
        sent.splice(0, at + 1);
        return true;
    }

    // A number as the boards draw one (ExtraNumberBox and ExtraPortBox,
    // 153-171). WPF-UI's NumberBox takes typed text as its value on Enter
    // and when it loses the focus (NumberBox.cs 280-315), and the shared
    // NumberBox says "change" then (controls/controls.js, kinds.NumberBox).
    // A binding's Delay holds the write that long after Enter. Here a write
    // that waits goes out as the focus leaves, so it cannot come after the
    // press on the number's reset. o: { min, max, delay, tip }.
    function numberBox(m, prop, label, o) {
        var box = S.h("span", "ex-number");
        box.setAttribute("data-ui", "NumberBox");
        box.setAttribute("data-min", String(o.min));
        box.setAttribute("data-max", String(o.max));
        if (o.tip) box.title = o.tip;
        var input = m.kit.keyboardRing(m.src, S.h("input", "text-box"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", label);
        var v = m.vm[prop];
        input.value = typeof v === "number" ? String(v) : "";
        box.appendChild(input);
        var sent = [], timer = 0;
        function shown(now) { if (box.boxNumber && typeof now === "number") box.boxNumber.set(now); }
        function write() {
            window.clearTimeout(timer);
            timer = 0;
            var value = box.boxNumber ? box.boxNumber.value : null;
            if (typeof value === "number" && isFinite(value)) {
                var whole = m.kit.roundEven(value);
                if (whole !== m.vm[prop]) {
                    sent.push(whole);
                    m.src.set(m.vm, prop, whole);
                }
            }
            m.src.settle(m.vm, prop, shown, sent);
        }
        input.addEventListener("change", function () {
            window.clearTimeout(timer);
            timer = 0;
            if (o.delay && document.activeElement === input) timer = window.setTimeout(write, o.delay);
            else write();
        });
        // focusout comes after blur, so the text has been read by then.
        input.addEventListener("focusout", function () { if (timer) write(); });
        m.src.watch(m.vm, prop, function (now) { if (!ours(sent, now)) shown(now); });
        box.setEnabled = function (on) {
            input.disabled = !on;
            box.classList.toggle("disabled", !on);
        };
        return box;
    }

    // A port: 1024 to 65535, written a second after Enter (Delay=1000, 702,
    // 720, 1585 and 1682).
    function portBox(m, prop, label) {
        return numberBox(m, prop, label, { min: 1024, max: 65535, delay: 1000 });
    }

    // An extra's head, as 556-575 draw the Web Controller's: the badge, the
    // title and its line, with a tooltip where PadForge gives one, then the
    // switch with its state and its reset, ResetSettingCommand or the
    // extra's own command, unless there is nothing to turn on (x.of).
    function pageHead(m, x, line, lineTip) {
        var vm = m.vm, kit = m.kit;
        var head = S.h("div", "ex-page-head");
        var lead = S.h("div", "ex-page-lead");
        lead.appendChild(badge(m, x));
        var titles = S.h("div", "ex-page-titles");
        titles.appendChild(S.h("h1", "ex-title", x.title));
        var said = S.h("div", "ex-line", line);
        if (lineTip) said.title = lineTip;
        titles.appendChild(said);
        lead.appendChild(titles);
        head.appendChild(lead);
        if (x.of) return head;
        var sw = S.h("div", "ex-page-switch");
        var on = kit.switchCheck(m.src, vm, x.on, x.switchLabel);
        // SwitchLook.ShowState (569 and 1382, ControllerIcons.xaml
        // 1013-1036): On or Off 10 before the track, in the secondary
        // color, and in the hot ember while on.
        var state = S.h("span", "ex-sw-state");
        state.setAttribute("aria-hidden", "true");
        on.insertBefore(state, on.firstChild);
        function stateShown() {
            var lit = vm[x.on] === true;
            state.textContent = lit ? W.Common_On : W.Common_Off;
            state.classList.toggle("on", lit);
        }
        m.src.watch(vm, x.on, stateShown);
        stateShown();
        sw.appendChild(on);
        sw.appendChild(x.resetCommand ? commandReset(m, x.resetCommand, x.switchLabel) : reset(m, x.on, x.switchLabel));
        head.appendChild(sw);
        return head;
    }

    // -- The Web Controller's page (537-793) --

    function webControllerPage(m, x) {
        var kit = m.kit;
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(crumb(m, W.Dashboard_WebController));

        // The head (556-575).
        page.appendChild(pageHead(m, x, W.Dashboard_WebDescription));

        // Connect a Phone and Phones side by side while both fit (577-691).
        var cards = S.h("div", "ex-cards");
        cards.appendChild(connectCard(m));
        cards.appendChild(phonesCard(m));
        page.appendChild(cards);

        // More (693-791): the port, and the plain HTTP address with its own
        // port, This PC Only and the access code. Each extra's More is a
        // MoreCardRow (ControllerIcons.xaml 680-737), a card of its own in
        // a FoldList, with no margin and no hairline over it.
        var folds = S.h("div", "fold-list ex-folds");
        var more = kit.moreRow("Extras.WebController.More", W.Common_More, W.Extras_More_WebController);
        more.classList.add("more-card-row", "ex-more");
        moreRows(m, more.body);
        folds.appendChild(more);
        page.appendChild(folds);
        return page;
    }

    // Connect a Phone (581-646): the QR code while the server serves, three
    // numbered steps, then the address with Copy Address, or why there is
    // none, and the line on why phone motion is off when the main address
    // fell back to plain HTTP.
    function connectCard(m) {
        var vm = m.vm, kit = m.kit;
        var card = S.h("div", "card-border ex-card ex-connect");
        card.appendChild(S.h("h2", "ex-card-title", W.Extras_WebController_ConnectTitle));
        var line = S.h("div", "ex-connect-line");
        // The code, white so it scans in either theme (586-593), from the
        // box's PNG of PadForge's own bitmap (model/WebControllerQr.cs).
        var qr = S.h("div", "ex-qr");
        var img = S.h("img");
        img.alt = "";
        qr.appendChild(img);
        line.appendChild(qr);
        var side = S.h("div", "ex-connect-side");
        [W.Extras_WebController_Step1, W.Extras_WebController_Step2, W.Extras_WebController_Step3].forEach(function (s, i) {
            var step = S.h("div", "ex-step");
            step.appendChild(S.h("span", "ex-step-number", (i + 1) + "."));
            step.appendChild(S.h("span", "ex-status-text", s));
            side.appendChild(step);
        });
        var address = S.h("div", "ex-address-line");
        var url = S.h("span", "ex-address");
        address.appendChild(url);
        var copy = S.h("button", "ui-button ex-copy", W.Extras_CopyAddress);
        copy.type = "button";
        kit.commandButton(m.src, copy, vm, "CopyWebControllerUrlCommand");
        address.appendChild(copy);
        side.appendChild(address);
        var why = S.h("div", "ex-why");
        why.appendChild(statusFlame(m, "EnableWebController", "IsWebControllerRunning"));
        var whyText = S.h("span", "ex-status-text");
        whyText.setAttribute("aria-live", "polite");
        why.appendChild(whyText);
        side.appendChild(why);
        var https = warnLine();
        side.appendChild(https);
        line.appendChild(side);
        card.appendChild(line);
        function update() {
            var has = vm.HasWebControllerQr === true, png = str(vm.WebControllerQrPng);
            qr.hidden = !has;
            if (has && png && img.getAttribute("src") !== png) img.src = png;
            img.alt = str(vm.WebControllerUrl);
            address.hidden = !has;
            url.textContent = str(vm.WebControllerUrl);
            why.hidden = has;
            whyText.textContent = str(vm.WebControllerStatus);
            https.hidden = str(vm.WebControllerHttpsWarning) === "";
            https.text.textContent = str(vm.WebControllerHttpsWarning);
        }
        m.src.watch(vm, ["HasWebControllerQr", "WebControllerQrPng", "WebControllerUrl", "WebControllerStatus", "WebControllerHttpsWarning"], update);
        update();
        return card;
    }

    // Phones (647-690): each phone connected now with a lit flame and its
    // name, or the line that none is, and the hint under them.
    function phonesCard(m) {
        var vm = m.vm;
        var card = S.h("div", "card-border ex-card ex-phones");
        card.appendChild(S.h("h2", "ex-card-title", W.Extras_WebController_Phones));
        var body = S.h("div", "ex-phones-body");
        var rows = S.h("div", "ex-phone-list");
        rows.setAttribute("role", "list");
        var none = S.h("div", "ex-status-text", W.Extras_WebController_NoPhones);
        body.appendChild(rows);
        body.appendChild(none);
        body.appendChild(S.h("div", "ex-small ex-phones-hint", W.Extras_WebController_PhonesHint));
        card.appendChild(body);
        function update() {
            rows.textContent = "";
            var phones = list(vm.WebControllerPhones);
            phones.forEach(function (p) {
                var r = S.h("div", "ex-phone");
                r.setAttribute("role", "listitem");
                var f = S.h("span", "ex-flame");
                f.setAttribute("aria-hidden", "true");
                f.appendChild(Icons.flame(12, "lit"));
                r.appendChild(f);
                r.appendChild(S.h("span", "ex-phone-name", str(p.Name)));
                rows.appendChild(r);
            });
            rows.hidden = phones.length === 0;
            none.hidden = phones.length !== 0;
        }
        m.src.watch(vm, "WebControllerPhones", update);
        update();
        return card;
    }

    // Under More (698-789).
    function moreRows(m, into) {
        var vm = m.vm, kit = m.kit;
        // The port (699-705).
        var port = row(m, W.Dashboard_WebControllerPort);
        port.add(portBox(m, "WebControllerPort", W.Dashboard_WebControllerPort),
            commandReset(m, "ResetWebPortCommand", W.Dashboard_WebControllerPort));
        into.appendChild(port);
        // Also Serve Plain HTTP (708-716).
        var plain = row(m, W.Dashboard_WebPlainEnable, W.Dashboard_WebPlainDescription);
        plain.add(kit.switchCheck(m.src, vm, "EnableWebControllerPlainHttp", W.Dashboard_WebPlainEnable, W.Dashboard_WebPlainDescription),
            reset(m, "EnableWebControllerPlainHttp", W.Dashboard_WebPlainEnable));
        into.appendChild(plain);
        // Plain HTTP Port (717-723).
        var plainPort = row(m, W.Dashboard_WebPlainPort);
        plainPort.add(portBox(m, "WebControllerPlainHttpPort", W.Dashboard_WebPlainPort),
            commandReset(m, "ResetWebPlainPortCommand", W.Dashboard_WebPlainPort));
        into.appendChild(plainPort);
        // This PC Only (724-732).
        var local = row(m, W.Dashboard_WebPlainLocalOnly, W.Dashboard_WebPlainLocalOnlyHint);
        local.add(kit.switchCheck(m.src, vm, "WebControllerPlainHttpLocalOnly", W.Dashboard_WebPlainLocalOnly, W.Dashboard_WebPlainLocalOnlyHint),
            reset(m, "WebControllerPlainHttpLocalOnly", W.Dashboard_WebPlainLocalOnly));
        into.appendChild(local);
        // The access code, read only, and New Code (735-746).
        var code = row(m, W.Dashboard_WebAccessCode, W.Dashboard_WebAccessCodeHint);
        var field = S.h("input", "text-box ex-field");
        field.type = "text";
        field.readOnly = true;
        field.title = W.Dashboard_WebAccessCodeHint;
        field.setAttribute("aria-label", W.Dashboard_WebAccessCode);
        var renew = S.h("button", "ui-button ex-renew", W.Dashboard_WebNewAccessCode);
        renew.type = "button";
        renew.title = W.Dashboard_WebAccessCodeHint;
        kit.commandButton(m.src, renew, vm, "NewWebAccessCodeCommand");
        code.add(field, renew);
        into.appendChild(code);
        function codeShown() { field.value = str(vm.WebControllerAccessCode); }
        m.src.watch(vm, "WebControllerAccessCode", codeShown);
        codeShown();
        // The plain address while the server runs with it asked for: the
        // address and Copy Address while it serves, why while it does not,
        // and its code on the network (747-788).
        var plainPart = S.h("div", "ex-plain");
        var addr = row(m, W.Dashboard_WebPlainTitle);
        var slot = S.h("div", "ex-plain-slot");
        slot.setAttribute("data-fills", "");
        var served = S.h("div", "ex-address-line");
        var plainUrl = S.h("span", "ex-address");
        served.appendChild(plainUrl);
        var copyPlain = S.h("button", "ui-button ex-copy", W.Extras_CopyAddress);
        copyPlain.type = "button";
        kit.commandButton(m.src, copyPlain, vm, "CopyWebControllerPlainUrlCommand");
        served.appendChild(copyPlain);
        slot.appendChild(served);
        var plainWhy = warnLine();
        plainWhy.text.setAttribute("aria-live", "polite");
        slot.appendChild(plainWhy);
        addr.add(slot);
        plainPart.appendChild(addr);
        var plainQr = S.h("div", "ex-qr ex-plain-qr");
        var plainImg = S.h("img");
        plainImg.alt = "";
        plainQr.appendChild(plainImg);
        plainPart.appendChild(plainQr);
        into.appendChild(plainPart);
        function plainShown() {
            var status = str(vm.WebControllerPlainStatus), u = str(vm.WebControllerPlainUrl);
            plainPart.hidden = status === "";
            served.hidden = u === "";
            plainUrl.textContent = u;
            plainWhy.hidden = vm.WebControllerPlainUrl !== null && vm.WebControllerPlainUrl !== undefined;
            plainWhy.text.textContent = status;
            var has = vm.HasWebControllerPlainQr === true, png = str(vm.WebControllerPlainQrPng);
            plainQr.hidden = !has;
            if (has && png && plainImg.getAttribute("src") !== png) plainImg.src = png;
            plainImg.alt = u;
        }
        m.src.watch(vm, ["WebControllerPlainStatus", "WebControllerPlainUrl", "HasWebControllerPlainQr", "WebControllerPlainQrPng"], plainShown);
        plainShown();
    }

    // -- Head Tracking's page (794-1046) --
    // Its board draws the labels 300 wide (806-809) and a row's note at the
    // control column (810-814). The page's switch is on while any of the
    // three inputs is (HeadTrackingAnyEnabled). The FreeTrack and OpenXR
    // inputs, OpenXR's runtime and Set Neutral, which acts on the headset
    // alone (Strings.resx 4748), are Windows-only, so the page draws the UDP
    // input, the ranges, the UDP port and the note.

    function headTrackingPage(m, x) {
        var vm = m.vm, kit = m.kit;
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(crumb(m, W.Dashboard_HeadTracking));
        page.appendChild(pageHead(m, x, W.Extras_PageLine_HeadTracking, W.Dashboard_HeadTrackingDesc));

        // The Head Tracker row's source line (845-863): the flame, which
        // burns while a pose arrives, and the status.
        var status = S.h("div", "card-border ex-status-card");
        status.appendChild(statusFlame(m, "HeadTrackingAnyEnabled", "IsHeadTrackingReceiving"));
        var words = S.h("span", "ex-status-text");
        words.setAttribute("aria-live", "polite");
        status.appendChild(words);
        page.appendChild(status);
        function statusShown() { words.textContent = str(vm.HeadTrackingStatus); }
        m.src.watch(vm, "HeadTrackingStatus", statusShown);
        statusShown();

        // Sources (864-911): the UDP input with its note.
        var sources = headCard(m, W.Extras_HeadTracking_Sources, W.Dashboard_HeadTrackingFooter, "ResetHeadTrackingSourcesCommand");
        var udp = row(m, W.Dashboard_HeadTrackingEnable, W.Dashboard_HeadTrackingEnable_Tooltip);
        udp.add(kit.switchCheck(m.src, vm, "HeadTrackingEnabled", W.Dashboard_HeadTrackingEnable, W.Dashboard_HeadTrackingEnable_Tooltip),
            commandReset(m, "ResetHeadTrackingEnabledCommand", W.Dashboard_HeadTrackingEnable));
        sources.appendChild(udp);
        sources.appendChild(S.h("div", "ex-small ex-ht-note", W.Extras_HeadTracking_UdpHint));
        page.appendChild(sources);

        // Range (912-950): the rotation and translation that reach full
        // deflection.
        var range = headCard(m, W.Extras_HeadTracking_Range, "", "ResetHeadTrackingRangesCommand");
        range.appendChild(rangeRow(m, "HeadTrackingRotationRange", W.Dashboard_HeadTrackingRotationRange,
            W.Dashboard_HeadTrackingRotationRange_Tooltip, 1, 180, "ResetHeadTrackingRotationRangeCommand"));
        range.appendChild(rangeRow(m, "HeadTrackingTranslationRange", W.Dashboard_HeadTrackingTranslationRange,
            W.Dashboard_HeadTrackingTranslationRange_Tooltip, 1, 500, "ResetHeadTrackingTranslationRangeCommand"));
        page.appendChild(range);

        // More (951-1040): the UDP port, which rests while the UDP input is
        // off (964-974), then the per-axis ranges under their note. The hint
        // names the settings under More (955-962), two of them here.
        var folds = S.h("div", "fold-list ex-folds");
        var more = kit.moreRow("Extras.HeadTracking.More", W.Common_More,
            W.Dashboard_HeadTrackingPort + ", " + W.Dashboard_HeadTrackingAxisRanges);
        more.classList.add("more-card-row", "ex-more");
        var portRow = row(m, W.Dashboard_HeadTrackingPort, W.Dashboard_HeadTrackingPort_Tooltip);
        var port = numberBox(m, "HeadTrackingUdpPort", W.Dashboard_HeadTrackingPort,
            // From 1024 on, as every port here: the box's user may open none
            // below, which on Windows anybody may.
            { min: 1024, max: 65535, delay: 1000, tip: W.Dashboard_HeadTrackingPort_Tooltip });
        port.classList.add("ex-w72");
        var portReset = commandReset(m, "ResetHeadTrackingPortCommand", W.Dashboard_HeadTrackingPort);
        portRow.add(port, portReset);
        more.body.appendChild(portRow);
        function portOn() {
            var on = vm.HeadTrackingEnabled === true;
            port.setEnabled(on);
            portReset.setEnabled(on);
            var label = portRow.querySelector(".ex-label");
            if (label) label.classList.toggle("disabled", !on);
        }
        m.src.watch(vm, "HeadTrackingEnabled", portOn);
        portOn();
        var note = S.h("div", "ex-small ex-ht-axis-note", W.Extras_HeadTracking_AxisNote);
        note.title = W.Dashboard_HeadTrackingAxisRangesDesc;
        more.body.appendChild(note);
        [["HeadTrackingRangeYaw", W.Dashboard_HeadTrackingAxisYaw, 180, "ResetHeadTrackingRangeYawCommand"],
            ["HeadTrackingRangePitch", W.Dashboard_HeadTrackingAxisPitch, 180, "ResetHeadTrackingRangePitchCommand"],
            ["HeadTrackingRangeRoll", W.Dashboard_HeadTrackingAxisRoll, 180, "ResetHeadTrackingRangeRollCommand"],
            ["HeadTrackingRangeX", W.Dashboard_HeadTrackingAxisX, 500, "ResetHeadTrackingRangeXCommand"],
            ["HeadTrackingRangeY", W.Dashboard_HeadTrackingAxisY, 500, "ResetHeadTrackingRangeYCommand"],
            ["HeadTrackingRangeZ", W.Dashboard_HeadTrackingAxisZ, 500, "ResetHeadTrackingRangeZCommand"]].forEach(function (a) {
            more.body.appendChild(rangeRow(m, a[0], a[1], W.Dashboard_HeadTrackingAxisRange_Tooltip, 0, a[2], a[3], true));
        });
        folds.appendChild(more);
        page.appendChild(folds);

        // The note (1042-1044): Devices in its brackets is a link to the
        // Devices page (DevicesLink_Click, ExtrasPage.xaml.cs 174-175).
        page.appendChild(linkNote(W.Extras_Note_HeadTracking, "#/devices"));
        return page;
    }

    // An ExtraCard with a head (865-911 and 913-950): the title, with its
    // tooltip where PadForge gives one, and Reset All at its end with Reset
    // and the title as its tooltip (Pad_ResetSection_Format), 4 over the
    // rows.
    function headCard(m, title, tip, command, holder) {
        var card = S.h("div", "card-border ex-extra-card");
        var head = S.h("div", "ex-card-head");
        var words = S.h("h2", "ex-card-title", title);
        if (tip) words.title = tip;
        head.appendChild(words);
        var all = S.h("button", "ui-button quiet-reset reset-all", W.Pad_ResetAll);
        all.type = "button";
        all.title = W.Pad_ResetSection_Format.replace("{0}", title);
        m.kit.commandButton(m.src, all, holder || m.vm, command);
        head.appendChild(all);
        card.appendChild(head);
        return card;
    }

    // A range's row (928-948 and 990-1037): its label, its NumberBox 72
    // wide with its tooltip, written on Enter and when the focus leaves,
    // and its reset. The per-axis rows' labels carry no tooltip.
    function rangeRow(m, prop, label, tip, min, max, command, axis) {
        var r = row(m, label, axis ? "" : tip);
        var box = numberBox(m, prop, label, { min: min, max: max, tip: tip });
        box.classList.add("ex-w72");
        r.add(box, commandReset(m, command, label));
        return r;
    }

    // -- Game Telemetry's page (1047-1172) --

    function gameTelemetryPage(m, x) {
        var vm = m.vm, kit = m.kit;
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(crumb(m, W.Dashboard_GameTelemetry));
        page.appendChild(pageHead(m, x, W.Extras_PageLine_GameTelemetry, W.Dashboard_GameTelemetryDescription));

        // The row's status line (1084-1103): the flame, which burns while a
        // game's data arrives, and what to do in the game while the picked
        // game sends to a port (GameTelemetryReadsUdp).
        page.appendChild(statusCard(m, "EnableGameTelemetry", "IsGameTelemetryReceiving", "GameTelemetryStatus",
            { hint: W.Extras_StatusHint_GameTelemetry, hintWhile: "GameTelemetryReadsUdp" }));

        // The game picker (1104-1119), which rests while the switch is off:
        // GameTelemetryOptions by Display, the pick bound as SelectedItem.
        // Two of them give their data to the PC they run on and to nothing
        // else: Assetto Corsa and ACC share it in memory, and the truck
        // simulators' plugin sends it to 127.0.0.1. The list leaves them out,
        // but for one that settings from a PC have picked.
        var card = S.h("div", "card-border ex-extra-card");
        card.appendChild(S.h("h2", "ex-card-title ex-card-title-alone", W.Dashboard_GameTelemetryGame));
        var gameRow = row(m, W.Dashboard_GameTelemetryGame, W.Dashboard_GameTelemetryGame_Tooltip);
        var pick = window.BoxMacroActions.picker(m.src, vm, "SelectedGameTelemetryOption", {
            items: function () { return vm.GameTelemetryOptions; }, display: "Display", item: true, byValue: true,
            leftOut: function (o) { return (o.Format === "AssettoCorsa" || o.Format === "TruckSimulator") && o !== vm.SelectedGameTelemetryOption; },
            minWidth: 320, minHeight: 34, label: W.Dashboard_GameTelemetryGame, watch: [vm, "GameTelemetryOptions"]
        });
        pick.setAttribute("data-tip", W.Dashboard_GameTelemetryGame_Tooltip);
        var gameReset = commandReset(m, "ResetGameTelemetryGameCommand", W.Dashboard_GameTelemetryGame);
        gameRow.add(pick, gameReset);
        card.appendChild(gameRow);
        page.appendChild(card);

        // More (1120-1169): the two ports, which rest while Assetto Corsa is
        // picked, and Full Speed, all three resting while the switch is off.
        var folds = S.h("div", "fold-list ex-folds");
        var more = kit.moreRow("Extras.GameTelemetry.More", W.Common_More, W.Extras_More_GameTelemetry);
        more.classList.add("more-card-row", "ex-more");
        var portRow = row(m, W.Dashboard_GameTelemetryPort, W.Dashboard_GameTelemetryFooter);
        var port = numberBox(m, "GameTelemetryPort", W.Dashboard_GameTelemetryPort,
            { min: 1024, max: 65535, delay: 1000, tip: W.Dashboard_GameTelemetryFooter });
        port.classList.add("ex-narrow");
        var portReset = commandReset(m, "ResetGameTelemetryPortCommand", W.Dashboard_GameTelemetryPort);
        portRow.add(port, portReset);
        more.body.appendChild(portRow);
        var forwardRow = row(m, W.Dashboard_GameTelemetryForwardPort, W.Dashboard_GameTelemetryForwardPort_Tooltip);
        var forward = numberBox(m, "GameTelemetryForwardPort", W.Dashboard_GameTelemetryForwardPort,
            { min: 0, max: 65535, delay: 1000, tip: W.Dashboard_GameTelemetryForwardPort_Tooltip });
        forward.classList.add("ex-narrow");
        var forwardReset = commandReset(m, "ResetGameTelemetryForwardPortCommand", W.Dashboard_GameTelemetryForwardPort);
        forwardRow.add(forward, forwardReset);
        more.body.appendChild(forwardRow);
        var speedRow = row(m, W.Dashboard_GameTelemetryFullSpeed, W.Dashboard_GameTelemetryFullSpeed_Tooltip);
        var speed = numberBox(m, "GameTelemetryFullSpeed", W.Dashboard_GameTelemetryFullSpeed,
            { min: 10, max: 1000, tip: W.Dashboard_GameTelemetryFullSpeed_Tooltip });
        speed.classList.add("ex-narrow");
        var speedReset = commandReset(m, "ResetGameTelemetryFullSpeedCommand", W.Dashboard_GameTelemetryFullSpeed);
        speedRow.add(speed, speedReset);
        more.body.appendChild(speedRow);
        // Games PadForge Does Not Know (1162-1169), outside the part the
        // switch rests, so its button stays live with the switch off:
        // ExtraButton, which opens CustomTelemetryFormatsDialog
        // (GameTelemetryFormatsButton_Click, ExtrasPage.xaml.cs 182-188), and
        // the box holds it as the Dashboard's CustomTelemetryFormatsDialog
        // until it closes (Custom Formats, below).
        var formatsRow = row(m, W.Extras_GameTelemetry_UnknownGames);
        var formats = S.h("button", "ui-button ex-button", W.Dashboard_GameTelemetryFormats);
        formats.type = "button";
        formats.title = W.Dashboard_GameTelemetryFormats_Tooltip;
        formats.addEventListener("click", function () { m.src.invoke(vm, "GameTelemetryFormatsButton_Click"); });
        formatsRow.add(formats);
        more.body.appendChild(formatsRow);
        function rests() {
            var on = vm.EnableGameTelemetry === true, udp = on && vm.GameTelemetryReadsUdp === true;
            pick.disabled = !on;
            if (UI && UI.refresh) UI.refresh(pick);
            gameReset.setEnabled(on);
            restLabel(gameRow, on);
            [[portRow, port, portReset], [forwardRow, forward, forwardReset]].forEach(function (r) {
                r[1].setEnabled(udp);
                r[2].setEnabled(udp);
                restLabel(r[0], udp);
            });
            speed.setEnabled(on);
            speedReset.setEnabled(on);
            restLabel(speedRow, on);
        }
        m.src.watch(vm, ["EnableGameTelemetry", "GameTelemetryReadsUdp"], rests);
        rests();
        folds.appendChild(more);
        page.appendChild(folds);

        // The note (1170-1171), its Devices a link to the Devices page.
        page.appendChild(linkNote(W.Extras_Note_GameTelemetry, "#/devices"));
        return page;
    }

    // A row's label in the disabled color while its row rests (ExtraLabel,
    // 129-139).
    function restLabel(r, on) {
        var label = r.querySelector(".ex-label");
        if (label) label.classList.toggle("disabled", !on);
    }

    // An ExtraStatusCard (106-109): the flame, lit while the extra works
    // and o.paused does not hold (1229-1240), and the status. o.hint puts a
    // gray line under the status, with o.hintTip as its tooltip, shown while
    // o.hintWhile holds where given, and stands the flame 1 down at their top
    // (1655-1671 and 1084-1103). With none, the flame and the status are
    // centered (1394-1405).
    function statusCard(m, onProp, liveProp, statusProp, o) {
        var vm = m.vm;
        o = o || {};
        var card = S.h("div", "card-border ex-status-card" + (o.hint ? " ex-status-top" : ""));
        card.appendChild(statusFlame(m, onProp, liveProp, o.paused, o.overPicture));
        var words = S.h(o.hint ? "div" : "span", "ex-status-text");
        words.setAttribute("aria-live", "polite");
        function statusShown() {
            words.textContent = o.overPicture && vm[liveProp] === true && waitsForPicture() ? W.Box_WaitsForPicture : str(vm[statusProp]);
        }
        m.src.watch(vm, statusProp, statusShown);
        if (o.overPicture) onPicture(m, statusShown);
        statusShown();
        if (!o.hint) {
            card.appendChild(words);
            return card;
        }
        var stack = S.h("div", "ex-status-stack");
        stack.appendChild(words);
        var hint = S.h("div", "ex-small ex-status-hint", o.hint);
        if (o.hintTip) hint.title = o.hintTip;
        stack.appendChild(hint);
        card.appendChild(stack);
        if (o.hintWhile) {
            var hintShown = function () { hint.hidden = vm[o.hintWhile] !== true; };
            m.src.watch(vm, o.hintWhile, hintShown);
            hintShown();
        }
        return card;
    }

    // An ExtraNote whose words in brackets are a link (1044 and 1171,
    // BracketPartConverter): the words before, the link, the words after.
    // The link goes to route, as DevicesLink_Click opens Devices
    // (ExtrasPage.xaml.cs 174-175), or runs it where it is a function.
    function linkNote(text, route) {
        var foot = S.h("div", "ex-small ex-note");
        var a = text.indexOf("["), b = a < 0 ? -1 : text.indexOf("]", a + 1);
        if (a < 0 || b < 0) {
            foot.textContent = text;
            return foot;
        }
        foot.appendChild(document.createTextNode(text.slice(0, a)));
        foot.appendChild(S.inlineLink("ex-link ex-inline-link", text.slice(a + 1, b), function () {
            if (typeof route === "function") route();
            else S.go(route);
        }));
        foot.appendChild(document.createTextNode(text.slice(b + 1)));
        return foot;
    }

    // -- Twitch Chat's page (1178-1355) --
    // Its board draws the labels 200 wide (1188-1193).

    function twitchChatPage(m, x) {
        var vm = m.vm, kit = m.kit;
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(crumb(m, W.Dashboard_TwitchChat));
        page.appendChild(pageHead(m, x, W.Dashboard_TwitchChatDescription));

        // The row's status line (1221-1244): the flame burns while the chat
        // is read, and waits while it is paused or has no channel.
        page.appendChild(statusCard(m, "EnableTwitchChat", "IsTwitchChatRunning", "TwitchChatStatus", { paused: "TwitchChatPaused" }));

        // The channel and who approves a claim (1245-1285), which rest
        // while the switch is off.
        var channelCard = S.h("div", "card-border ex-extra-card");
        channelCard.appendChild(S.h("h2", "ex-card-title ex-card-title-alone", W.Dashboard_TwitchChatChannel));
        var channelRow = row(m, W.Dashboard_TwitchChatChannel, W.Dashboard_TwitchChatChannel_Tooltip);
        var channel = textField(m, "TwitchChatChannel", W.Dashboard_TwitchChatChannel,
            { placeholder: W.Extras_TwitchChat_ChannelPlaceholder, tip: W.Dashboard_TwitchChatChannel_Tooltip, delay: 1000 });
        channel.classList.add("ex-tw-channel");
        channelRow.add(channel);
        channelCard.appendChild(channelRow);
        var approvalRow = row(m, W.Dashboard_TwitchChatClaimApproval, W.Dashboard_TwitchChatClaimApproval_Tooltip);
        var approval = kit.comboBox(m.src, vm, "TwitchChatClaimApprovalIndex",
            [{ text: W.TwitchChat_Approval_Streamer, value: 0 }, { text: W.TwitchChat_Approval_Moderators, value: 1 },
             { text: W.TwitchChat_Approval_Viewers, value: 2 }],
            { minWidth: 300, label: W.Dashboard_TwitchChatClaimApproval, byIndex: true });
        approval.setAttribute("data-tip", W.Dashboard_TwitchChatClaimApproval_Tooltip);
        var approvalReset = reset(m, "TwitchChatClaimApprovalIndex", W.Dashboard_TwitchChatClaimApproval);
        approvalRow.add(approval, approvalReset);
        channelCard.appendChild(approvalRow);
        // Words Viewers Can Type (1274-1283), outside the part the switch
        // rests (1251), so its button stays live with the switch off:
        // ExtraButton, which opens ChatCommandsDialog
        // (ManageChatCommands_Click, ExtrasPage.xaml.cs 192-196), and the
        // box holds it as the Dashboard's ChatCommandsDialog until it closes
        // (Chat Commands, below).
        var wordsRow = row(m, W.Extras_TwitchChat_Words, W.Extras_TwitchChat_Words_Tooltip);
        var manage = S.h("button", "ui-button ex-button", W.TwitchChat_ManageButton);
        manage.type = "button";
        manage.title = W.Extras_TwitchChat_Words_Tooltip;
        manage.addEventListener("click", function () { m.src.invoke(vm, "ManageChatCommands_Click"); });
        wordsRow.add(manage);
        channelCard.appendChild(wordsRow);
        page.appendChild(channelCard);
        function channelRests() {
            var on = vm.EnableTwitchChat === true;
            channel.disabled = !on;
            restLabel(channelRow, on);
            approval.disabled = !on;
            if (UI && UI.refresh) UI.refresh(approval);
            approvalReset.setEnabled(on);
            restLabel(approvalRow, on);
        }
        m.src.watch(vm, "EnableTwitchChat", channelRests);
        channelRests();

        // While You Are Live (1286-1316): Pause, which reads Resume while
        // the chat is paused, Skip, Clear Line and End Claim, live while the
        // row is open (IsTwitchChatOpen), 12 apart on lines 44 tall at the
        // least and 8 apart, and the footer.
        var live = S.h("div", "card-border ex-extra-card");
        live.appendChild(S.h("h2", "ex-card-title ex-card-title-alone", W.Extras_TwitchChat_LiveTitle));
        var line = S.h("div", "ex-tw-live");
        function liveButton(words, tip, command) {
            var b = S.h("button", "ui-button ex-button", words);
            b.type = "button";
            b.title = tip;
            kit.commandButton(m.src, b, vm, command);
            line.appendChild(b);
            return b;
        }
        var pause = liveButton(W.TwitchChat_Pause, W.TwitchChat_Pause_Tooltip, "TwitchChatPauseCommand");
        pause.classList.add("ex-tw-pause");
        var buttons = [pause,
            liveButton(W.TwitchChat_Skip, W.TwitchChat_Skip_Tooltip, "TwitchChatSkipCommand"),
            liveButton(W.TwitchChat_ClearLine, W.TwitchChat_ClearLine_Tooltip, "TwitchChatClearCommand"),
            liveButton(W.TwitchChat_EndClaim, W.TwitchChat_EndClaim_Tooltip, "TwitchChatEndClaimCommand")];
        live.appendChild(line);
        live.appendChild(S.h("div", "ex-small ex-tw-footer", W.Dashboard_TwitchChatFooter));
        page.appendChild(live);
        function liveShown() {
            pause.textContent = vm.TwitchChatPaused === true ? W.TwitchChat_Resume : W.TwitchChat_Pause;
            var open = vm.IsTwitchChatOpen === true;
            buttons.forEach(function (b) { b.setEnabled(open); });
        }
        m.src.watch(vm, ["TwitchChatPaused", "IsTwitchChatOpen"], liveShown);
        liveShown();

        // Picture for Your Broadcast (1317-1354): the address of the
        // controller picture on the plain address with Copy Address, or why
        // there is none.
        var display = S.h("div", "card-border ex-extra-card");
        display.appendChild(S.h("h2", "ex-card-title ex-card-title-alone", W.Extras_TwitchChat_DisplayTitle));
        var shown = S.h("div", "ex-tw-display");
        shown.appendChild(S.h("div", "ex-tw-display-words", W.Dashboard_TwitchChatDisplay));
        var addressLine = S.h("div", "ex-tw-address-line");
        var address = S.h("span", "ex-address");
        address.setAttribute("aria-label", W.Dashboard_TwitchChatDisplay);
        addressLine.appendChild(address);
        var copy = S.h("button", "ui-button ex-copy", W.Extras_CopyAddress);
        copy.type = "button";
        kit.commandButton(m.src, copy, vm, "CopyTwitchChatDisplayUrlCommand");
        addressLine.appendChild(copy);
        shown.appendChild(addressLine);
        display.appendChild(shown);
        var off = S.h("div", "ex-small ex-tw-display-off", W.Dashboard_TwitchChatDisplayOff);
        display.appendChild(off);
        page.appendChild(display);
        function displayShown() {
            var url = str(vm.TwitchChatDisplayUrl);
            address.textContent = url;
            shown.hidden = url === "";
            off.hidden = vm.TwitchChatDisplayUrl != null;
        }
        m.src.watch(vm, "TwitchChatDisplayUrl", displayShown);
        displayShown();
        return page;
    }

    // -- Chat Commands --
    // PadForge's ChatCommandsDialog (Views/ChatCommandsDialog.xaml and
    // .xaml.cs), which Words Viewers Can Type's button opens. The box runs
    // the dialog's own lines and holds it as the Dashboard's
    // ChatCommandsDialog until it closes (model/ChatCommands.cs). The page
    // draws the dialog from the members the box sends and sends each press
    // as a call, and the box sends what each call changed.
    // BoxDialogWindow (pages/profiles.js) draws the window, 560 wide
    // with no X (DialogWindow.cs 29-32). While it is open the box refuses
    // every set and call outside it.
    //
    // The list scrolls by pixels where PadForge's scrolls by whole rows (wpf
    // Aero2.NormalColor.xaml 2531 and ScrollViewer.cs 1342-1356,
    // CanContentScroll). The Devices page's
    // Twitch Chat row opens the same dialog (DevicesPage.xaml.cs 1092-1096,
    // pages/devices.js).

    // The dialog drawn now, or null.
    var chatShown = null;

    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }

    // A call on the dialog, while it is the one drawn.
    function chatCall(v, name, arg) {
        if (chatShown === v) v.src.invoke(v.obj, name, arg);
    }

    // The list's one stop for Tab (TabNavigation Once, wpf ListBox.cs 62):
    // the row that had the focus last, the first at the start. A row is a
    // group of its own for Tab (TabNavigation Local, ListBoxItem.cs 46), so
    // Tab goes from the row to its Remove and then past the list. Another
    // row's Remove takes no Tab.
    function chatStop(v) {
        if (v.rows.indexOf(v.stop) < 0) v.stop = v.rows[0] || null;
        v.rows.forEach(function (r) {
            var on = r === v.stop;
            r.node.tabIndex = on ? 0 : -1;
            r.remove.tabIndex = on ? 0 : -1;
        });
    }

    // A row (WordItem on DialogListItem, 18-20, and the template, 62-75):
    // read by the word as viewers type it, which stands 12 before Remove,
    // DialogSmallQuietButton, whose Tag is the row's word (70-72). Remove
    // gives the Word box the focus, as the row and its button go (97). The
    // theme's focus visual shows on a row the keyboard brought the focus to
    // (Aero2.NormalColor.xaml 2240-2248).
    function chatRow(v, item) {
        var node = S.h("div", "cc-row");
        node.setAttribute("role", "listitem");
        node.setAttribute("aria-label", str(item.Display));
        node.appendChild(S.h("span", "cc-row-word", str(item.Display)));
        var remove = S.h("button", "ui-button cc-quiet cc-small", W.Common_Remove);
        remove.type = "button";
        remove.addEventListener("click", function () {
            chatCall(v, "RemoveButton_Click", item);
            v.word.focus({ preventScroll: true });
        });
        node.appendChild(remove);
        node.addEventListener("focus", function () { node.classList.toggle("kb", v.src.keyboardLast()); });
        node.addEventListener("blur", function () { node.classList.remove("kb"); });
        return { node: node, item: item, remove: remove };
    }

    // WordListBox's rows (RefreshList, 117-123), which the box makes anew
    // each time it fills the list, so the rows go and come whole. The stop
    // stays on the same word where it is still listed.
    function chatRows(v) {
        var was = v.stop ? str(v.stop.item.Word) : null;
        v.scroll.textContent = "";
        v.rows = list(v.obj.WordListItems).filter(known).map(function (item) {
            var r = chatRow(v, item);
            v.scroll.appendChild(r.node);
            return r;
        });
        v.stop = v.rows.filter(function (r) { return str(r.item.Word) === was; })[0] || null;
        chatStop(v);
    }

    // The presses and keys the list takes: a press on a row away from its
    // Remove gives the row the focus (ListBoxItem.cs 241-274), the row or
    // the Remove with the focus makes its row the stop, and the arrow keys
    // move the focus from row to row (wpf ListBox.cs 342-389). Home, End,
    // Page Up, Page Down and the text search are the shared list's
    // (controls/controls.js, listKeys). The search reads the word with its
    // mark, the row's ToString (ChatCommandsDialog.xaml.cs 20-26).
    function chatListInput(v) {
        function rowOf(t) { return v.rows.filter(function (r) { return r.node.contains(t); })[0] || null; }
        v.src.listen(v.scroll, "mousedown", function (e) {
            if (e.button !== 0 && e.button !== 2) return;
            var r = rowOf(e.target);
            if (!r || e.target.closest("button")) return;
            e.preventDefault();
            v.stop = r;
            chatStop(v);
            r.node.focus({ preventScroll: true });
        });
        v.src.listen(v.scroll, "focusin", function (e) {
            var r = rowOf(e.target);
            if (!r) return;
            v.stop = r;
            chatStop(v);
            if (e.target === r.node) r.node.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
        UI.listKeys(v.scroll, {
            rows: function () { return v.rows.map(function (r) { return r.node; }); },
            words: function (i) { return str(v.rows[i].item.Display); },
            go: function (i) { v.rows[i].node.focus({ preventScroll: true }); }
        });
        v.src.listen(v.scroll, "keydown", function (e) {
            if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
            var r = rowOf(e.target);
            if (!r) return;
            var i = v.rows.indexOf(r), to = null;
            if (e.key === "ArrowDown") to = v.rows[i + 1] || r;
            else if (e.key === "ArrowUp") to = v.rows[i - 1] || r;
            else return;
            e.preventDefault();
            to.node.focus({ preventScroll: true });
        });
        v.src.listen(v.scroll, "contextmenu", function (e) { e.preventDefault(); });
    }

    // The body (34-79). The Word row is a SettingRow 44 tall at the least,
    // with the label, the Word box taking the rest and Add 10 after it.
    // The line under it is read out politely and takes no room while it
    // says nothing. The heading and the list are gone while there is no
    // word. The Word box holds 24 letters at the most (39). Its text goes to
    // the box as it is typed, as WordBoxText, which Add and Enter read (48),
    // and Enter in it runs WordBox_KeyDown, which takes Enter as Add
    // (108-115). An answer to a text still waiting leaves the box alone,
    // and a text nobody here typed replaces it. When an add takes a word,
    // the box empties the Word box and gives it the focus (67-68). The page
    // reads WordBoxText again 400 ms after each text and each press, as a
    // binding reads its source back (pages/pad-kit.js, settle), since a
    // press that comes in the flush of the last key brings no change back.
    function chatBody(v, Kit) {
        var d = v.obj, sent = [], typed = 0;
        var wordRow = Kit.settingRow({ minHeight: 44 });
        var word = v.word = Kit.keyboardRing(v.src, S.h("input", "text-box pr-dlg-name cc-word"));
        word.type = "text";
        word.spellcheck = false;
        word.autocomplete = "off";
        word.maxLength = 24;
        word.placeholder = W.TwitchChat_WordPlaceholder;
        word.title = W.TwitchChat_DialogHint;
        word.setAttribute("aria-label", W.TwitchChat_WordLabel);
        word.setAttribute("data-fills", "");
        var add = S.h("button", "ui-button ember-primary cc-add", W.TwitchChat_AddButton);
        add.type = "button";
        wordRow.add(S.h("div", "pr-dlg-label cc-label", W.TwitchChat_WordLabel), word, add);
        v.body.appendChild(wordRow);
        function textShown(now) {
            var t = str(now);
            if (word.value === t) return;
            word.value = t;
            if (t === "") word.focus({ preventScroll: true });
        }
        function readBack() {
            var round = ++typed;
            v.src.settle(d, "WordBoxText", function (now) {
                if (round !== typed) return;
                sent.length = 0;
                textShown(now);
            }, sent);
        }
        function press(name) {
            chatCall(v, name);
            readBack();
        }
        word.addEventListener("input", function () {
            if (chatShown !== v) return;
            sent.push(word.value);
            v.src.set(d, "WordBoxText", word.value);
            readBack();
        });
        word.addEventListener("keydown", function (e) {
            if (e.key !== "Enter" || e.isComposing) return;
            e.preventDefault();
            press("WordBox_KeyDown");
        });
        add.addEventListener("click", function () { press("AddButton_Click"); });
        v.src.watch(d, "WordBoxText", function (now) { if (!ours(sent, now)) textShown(now); });

        var message = S.h("div", "cc-message");
        message.setAttribute("aria-live", "polite");
        v.body.appendChild(message);
        function messageShown() {
            message.textContent = str(d.MessageTextText);
            message.hidden = d.MessageTextVisible !== true;
        }
        messageShown();
        v.src.watch(d, ["MessageTextText", "MessageTextVisible"], messageShown);

        var block = S.h("div", "cc-words");
        var head = S.h("div", "pr-dlg-head3", W.TwitchChat_ListHeader);
        head.setAttribute("role", "heading");
        head.setAttribute("aria-level", "2");
        block.appendChild(head);
        var frame = S.h("div", "pr-cf-list");
        var scroll = v.scroll = S.h("div", "cc-scroll");
        scroll.setAttribute("role", "list");
        scroll.setAttribute("aria-label", W.TwitchChat_ListHeader);
        scroll.setAttribute("data-ui", "ScrollViewer");
        frame.appendChild(scroll);
        block.appendChild(frame);
        v.body.appendChild(block);
        function blockShown() { block.hidden = d.WordsBlockVisible !== true; }
        blockShown();
        v.src.watch(d, "WordsBlockVisible", blockShown);
        chatRows(v);
        v.src.watch(d, "WordListItems", function () { chatRows(v); });
        chatListInput(v);
    }

    // The foot (23-32): Restore Usual Words, DialogQuietButton, leading it,
    // and Close, DialogButton, against its end (DialogFootPanel, EndsApart,
    // FlexLinePanel.cs 227-251). Close is IsCancel with no handler, so it
    // and Escape send Cancel. There is no default button, so Enter outside
    // the Word box does nothing.
    function chatFoot(v) {
        var restore = S.h("button", "ui-button pr-dlg-button cc-quiet cc-restore", W.TwitchChat_RestoreButton);
        restore.type = "button";
        restore.title = W.TwitchChat_RestoreButton_Tooltip;
        restore.addEventListener("click", function () { chatCall(v, "RestoreButton_Click"); });
        var close = S.h("button", "ui-button pr-dlg-button", W.Common_Close);
        close.type = "button";
        close.addEventListener("click", function () { v.cancel(); });
        v.foot.appendChild(restore);
        v.foot.appendChild(close);
    }

    function openChat(d, before) {
        var Kit = window.BoxPadKit, Win = window.BoxDialogWindow;
        var v = chatShown = Win.view(d, before);
        v.rows = [];
        v.stop = null;
        v.cancel = function () { chatCall(v, "Cancel"); };
        v.enter = null;
        // The rows' focus visual reads which input came last, which the
        // Source follows from its first call on.
        v.src.keyboardLast();
        Win.frame(v, W.TwitchChat_DialogTitle, { id: "cc-dlg", cls: "cc-dialog" });
        Win.subtitle(v, W.TwitchChat_DialogSubtitle);
        chatBody(v, Kit);
        chatFoot(v);
        Win.mount(v);
        Win.run(v);
        // Loaded gives the Word box the focus (35).
        v.word.focus({ preventScroll: true });
    }

    function closeChat(restore) {
        var v = chatShown;
        if (!v) return;
        chatShown = null;
        if (v.scroll.boxBar && v.scroll.boxBar.stop) v.scroll.boxBar.stop();
        window.BoxDialogWindow.unmount(v, restore);
    }

    // -- Remote Link pairing --
    // PadForge's RemoteLinkPairDialog (Views/RemoteLinkPairDialog.xaml and
    // .xaml.cs), which the box opens as Live.Engine.RemoteLinkPairDialog
    // when another PC pairs for the first time, and holds until it is
    // answered (model/RemoteLinkPair.cs). A DialogWindow at its defaults:
    // 560 wide, no X, the body padded 22,14,22,16 (DialogWindow.cs 31-38).
    // Its title and the line under it (8-9). The body (28-62): the code in
    // DialogCodeBox, the identity, the consent warning in DialogWaitBox,
    // the two boxes, each with its reset, and the note under them. The foot
    // (17-26) holds Reject, DialogButton, then Pair, DialogPrimaryButton.
    // Reject is the default and the cancel and takes the focus as the
    // dialog opens (19, .xaml.cs 19-21), so Enter and Escape answer Reject,
    // and Pair runs on a click, or on Enter once Tab has brought the focus
    // to it.
    var pairShown = null;

    function pairCall(v, name, arg) {
        var M = model();
        if (v.live && M) M.invoke(v.obj, name, arg);
    }

    // A box's row (47-51 and 55-59): a SettingRow at least 36 tall, the
    // first 10 under the wait box, the box at the row's edge, since the
    // check box keeps 11 before its mark, which the row takes back, and its
    // reset, whose Tag names the box (DialogSettingResets.cs 137-142).
    function pairCheckRow(v, Kit, prop, words, tag) {
        var row = Kit.settingRow({ minHeight: 36 });
        row.classList.add("rp-row");
        var box = checkBox({ vm: v.obj, src: v.src }, prop, words);
        box.classList.add("rp-check");
        var reset = Kit.settingReset(v.src, v.obj, "ResetSetting_Click", words, { tag: tag });
        row.add(box, reset);
        return row;
    }

    function openPair(d, before) {
        var Kit = window.BoxPadKit, Win = window.BoxDialogWindow;
        var v = pairShown = Win.view(d, before);
        v.cancel = function () { pairCall(v, "Reject_Click"); };
        v.enter = function () { pairCall(v, "Reject_Click"); };
        Win.frame(v, W.RemoteLink_PairTitle, { id: "rp-dlg", cls: "rp-dialog" });
        Win.subtitle(v, W.RemoteLink_PairPrompt);
        // The code, compared by eye with the other PC's screen (29-32).
        var code = S.h("div", "rp-code");
        var codeText = S.h("span", "rp-code-text");
        code.appendChild(codeText);
        v.body.appendChild(code);
        // The other PC's identity, 8 under the code (34-38).
        var who = S.h("div", "rp-identity");
        who.appendChild(S.h("span", "rp-note rp-identity-label", W.RemoteLink_Identity));
        var idText = S.h("span", "rp-note rp-figure");
        who.appendChild(idText);
        v.body.appendChild(who);
        function texts() {
            codeText.textContent = str(d.SasTextText);
            idText.textContent = str(d.IdentityTextText);
        }
        texts();
        v.src.watch(d, ["SasTextText", "IdentityTextText"], texts);
        // What a paired PC can do, 12 under the identity (40-43).
        v.body.appendChild(S.h("div", "rp-wait", W.RemoteLink_ConsentWarning));
        var first = pairCheckRow(v, Kit, "GamepadOnlyChecked", W.RemoteLink_GamepadOnly, "GamepadOnly");
        first.classList.add("rp-first");
        v.body.appendChild(first);
        v.body.appendChild(pairCheckRow(v, Kit, "AssignmentsChecked", W.RemoteLink_AllowAssignments, "AllowAssignments"));
        // What Allow Remote Assignment Changes lets the other PC do (60-61).
        v.body.appendChild(S.h("div", "rp-note rp-assign-note", W.RemoteLink_AssignmentPermissionDescription));
        var reject = S.h("button", "ui-button pr-dlg-button rp-reject", W.RemoteLink_Reject);
        reject.type = "button";
        reject.addEventListener("click", function () { pairCall(v, "Reject_Click"); });
        var pair = S.h("button", "ui-button ember-primary pr-dlg-button rp-pair", W.RemoteLink_Pair);
        pair.type = "button";
        pair.addEventListener("click", function () { pairCall(v, "Pair_Click"); });
        v.foot.appendChild(reject);
        v.foot.appendChild(pair);
        v.rank = 5;
        Win.mount(v);
        Win.run(v);
        reject.focus({ preventScroll: true });
    }

    function closePair(restore) {
        var v = pairShown;
        if (!v) return;
        pairShown = null;
        window.BoxDialogWindow.unmount(v, restore);
    }

    // -- Remote Link password --
    // PadForge's RemoteLinkPasswordDialog (Views/RemoteLinkPasswordDialog.xaml
    // and .xaml.cs), which the box opens as
    // Live.Engine.RemoteLinkPasswordDialog to set the pairing identity's
    // password or to unlock it, and holds until it is answered
    // (model/RemoteLinkPassword.cs). A DialogWindow at its defaults: 560
    // wide, no X (DialogWindow.cs 31-38). The box sets the title and the
    // line under it for the mode (.xaml.cs 21-22). The body (24-40):
    // Password, then Type It Again while a password is being set (23), each
    // a row 44 tall at the least with its label and its box, and the line
    // that says why the password was not taken. The foot (14-22): Cancel,
    // DialogButton, then OK, DialogPrimaryButton. OK is the default, so
    // Enter in either box sends OK, and Cancel is the cancel, so Escape
    // sends Cancel. OK sends what the boxes hold. The box answers by
    // closing the dialog, or by the error line and the box it focuses,
    // which the page follows (FocusBox and FocusAsks).
    var pwShown = null;

    function pwCall(v, name, arg) {
        var M = model();
        if (v.live && M) M.invoke(v.obj, name, arg);
    }

    // A row (25-36): a SettingRow at least 44 tall, the label in
    // DialogLabel (Dialogs.xaml 124-130) and the box in DialogPasswordBox
    // (171-176), which takes the rest of the row (SettingRow.Fills).
    function pwRow(v, Kit, words) {
        var row = Kit.settingRow({ minHeight: 44 });
        var box = Kit.keyboardRing(v.src, S.h("input", "text-box rpw-box"));
        box.type = "password";
        box.autocomplete = "off";
        box.spellcheck = false;
        box.setAttribute("data-fills", "");
        box.setAttribute("aria-label", words);
        row.add(S.h("div", "pr-dlg-label", words), box);
        v.body.appendChild(row);
        return { row: row, box: box };
    }

    function openPassword(d, before) {
        var Kit = window.BoxPadKit, Win = window.BoxDialogWindow;
        var v = pwShown = Win.view(d, before);
        v.cancel = function () { pwCall(v, "Cancel"); };
        v.enter = function () { pwCall(v, "Ok_Click", { password: pw.box.value, confirm: confirm.box.value }); };
        Win.frame(v, str(d.TitleText), { id: "rpw-dlg", cls: "rpw-dialog" });
        Win.subtitle(v, str(d.SubtitleText));
        var pw = pwRow(v, Kit, W.RemoteLink_PasswordLabel);
        var confirm = pwRow(v, Kit, W.RemoteLink_PasswordConfirm);
        function confirmShown() { confirm.row.hidden = d.ConfirmRowVisible !== true; }
        confirmShown();
        v.src.watch(d, "ConfirmRowVisible", confirmShown);
        // Why the password was not taken (37-39), read out as it changes
        // (LiveText.Polite).
        var error = S.h("div", "rpw-error");
        error.setAttribute("aria-live", "polite");
        v.body.appendChild(error);
        function errorShown() {
            error.textContent = str(d.ErrorTextText);
            error.hidden = d.ErrorTextVisible !== true;
        }
        errorShown();
        v.src.watch(d, ["ErrorTextText", "ErrorTextVisible"], errorShown);
        var cancel = S.h("button", "ui-button pr-dlg-button", W.Common_Cancel);
        cancel.type = "button";
        cancel.addEventListener("click", function () { v.cancel(); });
        var ok = S.h("button", "ui-button ember-primary pr-dlg-button rpw-ok", W.Common_OK);
        ok.type = "button";
        ok.addEventListener("click", function () { v.enter(); });
        v.foot.appendChild(cancel);
        v.foot.appendChild(ok);
        v.rank = 4;
        v.wake = focusShown;
        Win.mount(v);
        Win.run(v);
        // The box PadForge's lines focus: Password as the window loads
        // (.xaml.cs 24), and the one at fault after OK (35 and 41).
        function focusShown() {
            var box = d.FocusBox === "ConfirmBox" ? confirm.box : d.FocusBox === "PwBox" ? pw.box : null;
            if (box && !box.closest("[hidden]")) box.focus({ preventScroll: true });
        }
        focusShown();
        v.src.watch(d, "FocusAsks", focusShown);
    }

    function closePassword(restore) {
        var v = pwShown;
        if (!v) return;
        pwShown = null;
        window.BoxDialogWindow.unmount(v, restore);
    }

    // -- Remote Link: Assign Shared Devices --
    // PadForge's RemoteAssignmentsDialog (Views/RemoteAssignmentsDialog.xaml
    // and .xaml.cs), which a paired PC's Assign Shared Devices opens while
    // that PC is online (ExtrasPage.xaml 1497-1499), a new one for each
    // press (InputService.cs 721-730). The box runs the window's own lines
    // and holds each one up in the Dashboard's RemoteAssignmentsDialogs
    // until it closes (model/RemoteAssignments.cs). PadForge shows it with
    // Show, so it stands beside the main window, which stays live
    // (BoxDialogWindow.beside, pages/profiles.js). A DialogWindow at
    // its defaults: 560 wide, no X, the body padded 22,14,22,16
    // (DialogWindow.cs 31-38). The title names the other PC (.xaml.cs 37),
    // and the line under it says what to do (8). The body (33-78): the
    // devices this PC shares, the other PC's controllers with a box each
    // that has the picked device drive it, and the line that says what the
    // other PC answered. The foot (22-31): Refresh, DialogQuietButton, and
    // Close, DialogButton, which is the cancel, so Escape closes the
    // window. There is no default button. Opened by a key or the mouse, the
    // window keeps the focus at its root, since the lists are off or
    // collapsed while the first refresh waits (34, Common/InitialFocus.cs
    // 34-48).
    //
    // The devices' list scrolls by pixels, where
    // PadForge's scrolls by whole rows, since the theme's ListBox sets
    // CanContentScroll and the list's scroll view takes it (wpf
    // Aero2.NormalColor.xaml 2531, ScrollViewer.cs 1342-1356). The
    // controllers' list scrolls by pixels in both. A press on a list or a
    // box while it is off moves the window in PadForge, since the press
    // goes to the first part over it that is on (wpf UIElement.cs
    // 2024-2075), here the window (DialogWindow.cs 57-65). Here it does
    // nothing, as on Controller Presets' list (pages/pad-presets.js). Each
    // change the box sends comes in a message of its own, so as the other
    // PC's answer comes in, Refresh can stand on for a moment while the
    // line under the lists still says the window waits, where PadForge
    // draws the answer in one pass.
    var raShown = [], raCount = 0;

    function raCall(v, name, arg) {
        if (v.live && raShown.indexOf(v) >= 0) v.src.invoke(v.obj, name, arg);
    }

    // A change to what the window shows that takes away, or turns off, the
    // part with the focus leaves the focus at the window's root, as WPF
    // moves it to the first part over that one that takes it
    // (KeyboardDevice.cs 572-645), which in this window is the window
    // itself, its body's scroll view taking none (Dialogs.xaml 631).
    function raKeep(v, fn) {
        return function () {
            var had = v.layer.contains(document.activeElement);
            fn();
            var f = document.activeElement;
            if (!had || !v.live || v.layer.hasAttribute("inert")) return;
            if (!v.layer.contains(f) || f.disabled || f.closest("[hidden]") || (v.list.contains(f) && v.obj.DevicesBoxIsEnabled !== true))
                v.frame.focus({ preventScroll: true });
        };
    }

    // The devices' rows (DevicesBox, 37-40): DeviceRow on
    // DialogRadioListItemLinks (17-19, Dialogs.xaml 315-343 and 364-367),
    // each with its place in the box's list. A row's radio mark shows
    // whether it is picked, and the device's Name (DisplayMemberPath, 38)
    // follows it on one line, cut at the row's end. A row is read by the
    // device's name (18).
    function raDeviceRows(v) {
        var items = Array.isArray(v.obj.DevicesItems) ? v.obj.DevicesItems : [];
        v.list.textContent = "";
        v.rows = [];
        items.forEach(function (item, index) {
            if (!known(item)) return;
            var node = S.h("div", "pr-cf-row ra-device");
            node.setAttribute("role", "option");
            node.tabIndex = -1;
            node.appendChild(S.h("span", "pr-cf-mark"));
            var name = str(item.Name);
            node.appendChild(S.h("span", "ra-device-name", name));
            node.setAttribute("aria-label", name);
            node.addEventListener("focus", function () { node.classList.toggle("kb", v.src.keyboardLast()); });
            node.addEventListener("blur", function () { node.classList.remove("kb"); });
            v.list.appendChild(node);
            v.rows.push({ node: node, index: index, name: name });
        });
        v.stop = null;
        raPicked(v, v.obj.DevicesSelectedIndex);
    }

    function raRowOf(v, t) {
        return v.rows.filter(function (r) { return r.node.contains(t); })[0] || null;
    }

    // The picked row, one at most (SelectionMode Single), its mark filled,
    // and the list's one Tab stop (TabNavigation Once, wpf ListBox.cs
    // 61-63): the row that had the focus last, the picked one at first. A
    // list that is off takes no focus.
    function raPicked(v, at) {
        v.rows.forEach(function (r) { r.node.setAttribute("aria-selected", r.index === at ? "true" : "false"); });
        if (!v.stop || v.rows.indexOf(v.stop) < 0) v.stop = v.rows.filter(function (r) { return r.index === at; })[0] || v.rows[0] || null;
        var on = v.obj.DevicesBoxIsEnabled === true;
        v.rows.forEach(function (r) { r.node.tabIndex = on && r === v.stop ? 0 : -1; });
    }

    // While the window waits for the other PC, the list is off (49).
    function raDevicesOn(v) {
        var on = v.obj.DevicesBoxIsEnabled === true;
        v.devicesFrame.classList.toggle("disabled", !on);
        v.list.setAttribute("aria-disabled", on ? "false" : "true");
        raPicked(v, v.obj.DevicesSelectedIndex);
    }

    // A pick (DeviceChanged, 136-139): the row is picked at once, as the
    // list's selection changes before its handler runs, and the box, which
    // asks the other PC about the device, answers with what it holds. A
    // pick of -1 lets the picked row go. The page reads the pick back 400
    // ms later, as a binding reads its source back (pages/pad-kit.js,
    // settle).
    function raPick(v, index) {
        if (v.obj.DevicesBoxIsEnabled !== true || index === v.obj.DevicesSelectedIndex) return;
        raPicked(v, index);
        raCall(v, "DeviceChanged", { index: index });
        v.src.settle(v.obj, "DevicesSelectedIndex", function (now) { raPicked(v, now); });
    }

    // FocusItem as ListBox runs it (wpf ListBox.cs 898-932 and 965-976):
    // the focus to the row, which brings it into view, and the row picked
    // unless Control is down.
    function raGo(v, row, ctrl) {
        v.stop = row;
        raPicked(v, v.obj.DevicesSelectedIndex);
        row.node.focus({ preventScroll: true });
        row.node.scrollIntoView({ block: "nearest", inline: "nearest" });
        if (!ctrl) raPick(v, row.index);
    }

    // The presses and keys the list takes, as Copy From's do
    // (pages/profiles.js, cfPointer and cfKeys). A press of the left or the
    // right button on a row gives it the focus and picks it, or with
    // Control lets it go when it was picked (wpf ListBoxItem.cs 241-274,
    // ListBox.cs 691-712). Up and Down go a row and stop at the ends. Home,
    // End, Page Up, Page Down and the text search on the Name
    // (DisplayMemberPath, 38) are the shared list's (controls/controls.js,
    // listKeys). Each picks the row it goes to unless Control is down.
    // Space picks the row with the focus,
    // and with Control lets a picked one go (ListBox.cs 300-480). A pick
    // turns the list off until the other PC answers, which also ends a
    // press held over the rows (wpf MouseDevice.cs 694-760).
    function raDeviceInput(v) {
        v.src.listen(v.list, "mousedown", function (e) {
            if (e.button !== 0 && e.button !== 2) return;
            var r = raRowOf(v, e.target);
            if (!r) return;
            e.preventDefault();
            if (v.obj.DevicesBoxIsEnabled !== true) return;
            v.stop = r;
            raPicked(v, v.obj.DevicesSelectedIndex);
            r.node.focus({ preventScroll: true });
            r.node.scrollIntoView({ block: "nearest", inline: "nearest" });
            if (v.obj.DevicesSelectedIndex !== r.index) raPick(v, r.index);
            else if (e.ctrlKey) raPick(v, -1);
        });
        UI.listKeys(v.list, {
            on: function () { return v.obj.DevicesBoxIsEnabled === true; },
            rows: function () { return v.rows.map(function (r) { return r.node; }); },
            words: function (i) { return v.rows[i].name; },
            go: function (i, e) { raGo(v, v.rows[i], e.ctrlKey); }
        });
        v.src.listen(v.list, "keydown", function (e) {
            var r = raRowOf(v, e.target);
            if (!r || e.altKey || e.metaKey || e.isComposing || v.obj.DevicesBoxIsEnabled !== true) return;
            var i = v.rows.indexOf(r), next = null;
            switch (e.key) {
                case "ArrowUp":
                case "ArrowDown":
                    r.node.scrollIntoView({ block: "nearest", inline: "nearest" });
                    next = v.rows[e.key === "ArrowUp" ? i - 1 : i + 1] || null;
                    if (!next) return;
                    break;
                case " ":
                    e.preventDefault();
                    if (v.obj.DevicesSelectedIndex !== r.index) raPick(v, r.index);
                    else if (e.ctrlKey) raPick(v, -1);
                    return;
                default:
                    return;
            }
            e.preventDefault();
            raGo(v, next, e.ctrlKey);
        });
        v.src.listen(v.list, "focusin", function (e) {
            var r = raRowOf(v, e.target);
            if (!r || r === v.stop) return;
            v.stop = r;
            raPicked(v, v.obj.DevicesSelectedIndex);
        });
        v.src.listen(v.list, "contextmenu", function (e) { e.preventDefault(); });
    }

    // The other PC's controllers (SlotsList, 52-69): a row for each, a
    // Border at least 42 tall with 12 at its sides and 4 over and under and
    // a line over it but the first, holding a CheckBox with the
    // controller's Name, checked while the device drives it (Assigned,
    // OneWay) and on while Enabled and the list is (59, 50). The box stands
    // 11 back into the row's side, since the check box keeps 11 before its
    // mark (-11,0,0,0). A click turns the box over as WPF's does before its
    // Click (ToggleButton.cs 245-249) and sends AssignmentClicked with the
    // controller's Index (126-134). The box asks the other PC and answers
    // with new rows. A click the box did not take, with no new rows and the
    // list still on 400 ms later, gets its row back as the box holds it.
    function raSlotRows(v) {
        var d = v.obj, items = Array.isArray(d.SlotsItems) ? d.SlotsItems : [];
        v.slots.textContent = "";
        v.boxes = [];
        items.forEach(function (slot) {
            if (!known(slot)) return;
            var row = S.h("div", "ra-slot");
            var lab = S.h("label", "ui-check ra-check");
            lab.setAttribute("data-ui", "CheckBox");
            var input = document.createElement("input");
            input.type = "checkbox";
            input.checked = slot.Assigned === true;
            lab.appendChild(input);
            lab.appendChild(S.h("span", "ui-check-text", str(slot.Name)));
            row.appendChild(lab);
            v.slots.appendChild(row);
            input.addEventListener("change", function () {
                var was = d.SlotsItems;
                raCall(v, "AssignmentClicked", { index: slot.Index });
                v.src.later(400, function () {
                    if (d.SlotsItems === was && d.SlotsListIsEnabled === true) raKeep(v, function () { raSlotRows(v); })();
                });
            });
            v.boxes.push({ input: input, lab: lab, slot: slot });
        });
        if (UI && UI.upgrade) UI.upgrade(v.slots);
        raSlotsOn(v);
    }

    function raSlotsOn(v) {
        var on = v.obj.SlotsListIsEnabled === true;
        v.boxes.forEach(function (b) {
            var en = on && b.slot.Enabled === true;
            b.input.disabled = !en;
            b.lab.classList.toggle("disabled", !en);
        });
    }

    // The body (33-78) in its order.
    function raBody(v) {
        var d = v.obj;
        // Shared from This PC (34-35): DialogHead3 with nothing over it.
        var head = S.h("div", "pr-dlg-head3 ra-head", W.RemoteLink_SharedFromThisPc);
        head.setAttribute("role", "heading");
        head.setAttribute("aria-level", "2");
        v.body.appendChild(head);
        // DevicesFrame (36-41): DialogList around the devices' list, at most
        // 210 tall in a scroll view of its own, read by the heading's words
        // (40). It shows once a refresh found a device (.xaml.cs 41 and 82).
        var frame = v.devicesFrame = S.h("div", "pr-cf-list ra-devices");
        var listEl = v.list = S.h("div", "ra-scroll");
        listEl.setAttribute("role", "listbox");
        listEl.setAttribute("aria-label", W.RemoteLink_SharedFromThisPc);
        listEl.setAttribute("data-ui", "ScrollViewer");
        frame.appendChild(listEl);
        v.body.appendChild(frame);
        // ControllersBlock (44-72): the heading that names the other PC
        // beside the profile it has loaded, 8 apart and wrapping as a
        // FlexLinePanel does (45-49), 12 under the devices and 8 over the
        // controllers' list, which is DialogList around a scroll view at
        // most 210 tall. It shows while the other PC's answer lists a
        // controller at least (.xaml.cs 64-68).
        var block = v.block = S.h("div", "ra-controllers");
        var line = S.h("div", "ra-controllers-head");
        var on = S.h("div", "pr-dlg-head3 ra-controllers-on");
        on.setAttribute("role", "heading");
        on.setAttribute("aria-level", "2");
        var profile = S.h("div", "ra-profile");
        line.appendChild(on);
        line.appendChild(profile);
        block.appendChild(line);
        var slotsFrame = S.h("div", "pr-cf-list");
        var slots = v.slots = S.h("div", "ra-scroll");
        slots.setAttribute("data-ui", "ScrollViewer");
        slotsFrame.appendChild(slots);
        block.appendChild(slotsFrame);
        v.body.appendChild(block);
        // StatusText (76-77): 8 under the lists, 13 in the secondary text,
        // wrapping, read out as it changes, and gone while it says nothing
        // (.xaml.cs 56-60).
        var status = S.h("div", "ra-status");
        status.setAttribute("aria-live", "polite");
        v.body.appendChild(status);

        function shown() {
            frame.hidden = d.DevicesFrameVisible !== true;
            block.hidden = d.ControllersBlockVisible !== true;
        }
        function texts() {
            on.textContent = str(d.ControllersOnTextText);
            profile.textContent = str(d.ProfileTextText);
            status.textContent = str(d.StatusTextText);
            status.hidden = d.StatusTextVisible !== true;
        }
        v.rows = [];
        v.boxes = [];
        raDeviceRows(v);
        raDevicesOn(v);
        raSlotRows(v);
        shown();
        texts();
        raDeviceInput(v);
        // A press on a box that is off moves no focus.
        v.src.listen(slots, "mousedown", function (e) {
            var lab = e.target.closest(".ui-check");
            var input = lab && lab.querySelector("input");
            if (input && input.disabled) e.preventDefault();
        });
        v.src.watch(d, "DevicesItems", raKeep(v, function () { raDeviceRows(v); }));
        v.src.watch(d, "DevicesSelectedIndex", function (now) { raPicked(v, now); });
        v.src.watch(d, "DevicesBoxIsEnabled", raKeep(v, function () { raDevicesOn(v); }));
        v.src.watch(d, ["DevicesFrameVisible", "ControllersBlockVisible"], raKeep(v, shown));
        v.src.watch(d, ["ControllersOnTextText", "ProfileTextText", "StatusTextText", "StatusTextVisible"], texts);
        v.src.watch(d, "SlotsItems", raKeep(v, function () { raSlotRows(v); }));
        v.src.watch(d, "SlotsListIsEnabled", raKeep(v, function () { raSlotsOn(v); }));
    }

    // The foot (22-31): Refresh leads it, and Close stands against its end
    // (DialogFootPanel, EndsApart, Dialogs.xaml 27-31). Refresh asks the
    // other PC again (140), and is off while the window waits (51). Close
    // closes the window (141).
    function raFoot(v) {
        var d = v.obj;
        var refresh = S.h("button", "ui-button pr-dlg-button ra-quiet ra-refresh", W.Common_Refresh);
        refresh.type = "button";
        refresh.addEventListener("click", function () { raCall(v, "RefreshClicked"); });
        var close = S.h("button", "ui-button pr-dlg-button", W.Common_Close);
        close.type = "button";
        close.addEventListener("click", function () { v.cancel(); });
        v.foot.appendChild(refresh);
        v.foot.appendChild(close);
        function refreshOn() { refresh.disabled = d.RefreshButtonIsEnabled !== true; }
        refreshOn();
        v.src.watch(d, "RefreshButtonIsEnabled", raKeep(v, refreshOn));
    }

    function openRa(d) {
        var Win = window.BoxDialogWindow;
        var v = Win.view(d, document.activeElement);
        raShown.push(v);
        v.cancel = function () { raCall(v, "CloseClicked"); };
        v.enter = null;
        // The rows' focus visual reads which input came last, which the
        // Source follows from its first call on.
        v.src.keyboardLast();
        Win.frame(v, str(d.TitleText), { id: "ra-dlg-" + (++raCount), cls: "ra-dialog" });
        Win.subtitle(v, W.RemoteLink_AssignmentDescription);
        var title = v.frame.querySelector(".pr-dlg-title");
        v.src.watch(d, "TitleText", function (now) { title.textContent = str(now); });
        raBody(v);
        raFoot(v);
        Win.beside(v);
        Win.run(v);
        if (!v.layer.hasAttribute("inert")) v.frame.focus({ preventScroll: true });
    }

    function closeRa(v, restore) {
        var at = raShown.indexOf(v);
        if (at < 0) return;
        raShown.splice(at, 1);
        [v.list, v.slots].forEach(function (s) { if (s && s.boxBar && s.boxBar.stop) s.boxBar.stop(); });
        window.BoxDialogWindow.unmount(v, restore);
    }

    // The windows up, from the Dashboard's list: a window whose object left
    // it closes, and one new to it opens on top, in the list's order.
    function syncRa(engine) {
        var now = engine ? list(engine.RemoteAssignmentsDialogs).filter(known) : [];
        raShown.slice().forEach(function (v) { if (now.indexOf(v.obj) < 0) closeRa(v, true); });
        now.forEach(function (d) {
            if (!raShown.some(function (v) { return v.obj === d; })) openRa(d);
        });
    }

    // The dialogs the Dashboard holds (root.Live.Engine), from each graph
    // on, as pages/pad-presets.js follows Controller Presets: a new dialog
    // in place of the one shown, none when it goes back to null. Each shows
    // wherever the page is, as a dialog stays over PadForge's window.
    function followDialogs() {
        var M = model();
        if (!M || !M.onGraph) return;
        var followed = [
            { prop: "ChatCommandsDialog", shown: function () { return chatShown; }, open: openChat, close: closeChat },
            { prop: "CustomTelemetryFormatsDialog", shown: function () { return tfShown; }, open: openTf, close: closeTf },
            // The pairing and password dialogs go over the others by their
            // ranks, whatever order they open in (pages/profiles.js,
            // openViews).
            { prop: "RemoteLinkPasswordDialog", shown: function () { return pwShown; }, open: openPassword, close: closePassword },
            { prop: "RemoteLinkPairDialog", shown: function () { return pairShown; }, open: openPair, close: closePair }
        ];
        var rootSrc = null, liveSrc = null, engineSrc = null;
        M.onGraph(function (root) {
            [rootSrc, liveSrc, engineSrc].forEach(function (s) { if (s) s.close(); });
            liveSrc = engineSrc = null;
            followed.forEach(function (f) { f.close(false); });
            raShown.slice().forEach(function (v) { closeRa(v, false); });
            var Kit = window.BoxPadKit;
            if (!Kit || !window.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var engine = null;
            function sync(f) {
                var d = engine ? known(engine[f.prop]) : null, s = f.shown();
                if (s ? s.obj === d : !d) return;
                var before = s ? s.before : document.activeElement;
                f.close(!d);
                if (d) f.open(d, before);
            }
            function followEngine(live) {
                if (engineSrc) engineSrc.close();
                engineSrc = new Kit.Source();
                engine = live ? known(live.Engine) : null;
                if (engine) followed.forEach(function (f) { engineSrc.watch(engine, f.prop, function () { sync(f); }); });
                // Remote Link's Assign Shared Devices windows, beside the
                // page (syncRa).
                if (engine) engineSrc.watch(engine, "RemoteAssignmentsDialogs", function () { syncRa(engine); });
                followed.forEach(sync);
                syncRa(engine);
            }
            function followLive() {
                if (liveSrc) liveSrc.close();
                liveSrc = new Kit.Source();
                var live = known(root.Live);
                if (live) liveSrc.watch(live, "Engine", function () { followEngine(live); });
                followEngine(live);
            }
            rootSrc.watch(root, "Live", followLive);
            followLive();
        });
    }

    // -- Custom Formats --
    // PadForge's CustomTelemetryFormatsDialog
    // (Views/CustomTelemetryFormatsDialog.xaml and .xaml.cs), which Games
    // PadForge Does Not Know's button opens. The box runs the dialog's own
    // lines and holds it as the Dashboard's CustomTelemetryFormatsDialog
    // until it closes (model/TelemetryFormats.cs). The page draws the dialog
    // from the members the box sends, sets the picked format's members and
    // its fields' as the XAML binds them, and sends each press as a call.
    // BoxDialogWindow (pages/profiles.js) draws the window, wide, 1040 by
    // 680 and with no X, its body still and each column scrolling by itself
    // (10-12 and 22).
    //
    // A Scale, Min or Max that is no number keeps its text and leaves the
    // field as it was, where WPF also draws the box's validation error.

    // The dialog drawn now, or null.
    var tfShown = null;

    // A call on the dialog, while it is the one drawn.
    function tfCall(v, name, arg) {
        if (tfShown === v) v.src.invoke(v.obj, name, arg);
    }

    // The pickers' choices (TelemetryChoices, CustomTelemetryFormatEditor.cs
    // 289-336), which the box gives as its root's TelemetryChoices.
    function tfChoices(name) {
        var M = model(), r = M && M.root(), c = r && r.TelemetryChoices;
        return list(c && c[name]).map(function (x) { return { text: str(x.Display), value: x.Value }; });
    }

    // What the shared parts read for a member of the picked format or of
    // one of its fields: the object, the editor's Source and the kit.
    function tfBind(v, obj) { return { vm: obj, src: v.ed, kit: window.BoxPadKit }; }

    // A picker bound by SelectedValue to a choice's Value (125-127, 142-146,
    // 225-228 and 233-237): an enum by its name or a bool, which the box
    // takes as the member's own type.
    function tfSelect(v, obj, prop, items, label, tip) {
        var select = S.h("select", "tf-select");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", label);
        if (tip) select.setAttribute("data-tip", tip);
        items.forEach(function (it, i) {
            var opt = S.h("option", null, it.text);
            opt.value = String(i);
            select.appendChild(opt);
        });
        function pick(now) {
            var at = -1;
            items.forEach(function (it, i) { if (it.value === now) at = i; });
            select.selectedIndex = at;
            if (UI && UI.refresh) UI.refresh(select);
        }
        pick(obj[prop]);
        select.addEventListener("change", function () {
            var it = items[Number(select.value)];
            if (!it) return;
            v.ed.set(obj, prop, it.value);
            v.ed.settle(obj, prop, function (now) { pick(now); });
        });
        v.ed.watch(obj, prop, function (now) { pick(now); });
        return select;
    }

    // A double in a TextBox bound with UpdateSourceTrigger=LostFocus
    // (242-252): its text goes to the box as a number when the box loses
    // the focus holding another value, and the box's value shows again once
    // it has answered. A text that is no number stays and sends nothing.
    function tfDouble(v, obj, prop, label) {
        var kit = window.BoxPadKit, input = kit.commaIsPoint(kit.keyboardRing(v.ed, S.h("input", "text-box tf-cell")));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("data-number", "");
        input.setAttribute("aria-label", label);
        function shown() { input.value = typeof obj[prop] === "number" ? String(obj[prop]) : ""; }
        shown();
        input.addEventListener("blur", function () {
            var t = input.value.trim(), n = t === "" ? NaN : Number(t);
            if (!isFinite(n) || n === obj[prop]) return;
            v.ed.set(obj, prop, n);
            v.ed.settle(obj, prop, shown);
        });
        v.ed.watch(obj, prop, function () { if (document.activeElement !== input) shown(); });
        return input;
    }

    // An X or a plus drawn as a stroke, as the XAML's Paths draw them
    // (257-259 and 273-276).
    function tfStroke(d) {
        var NS = "http://www.w3.org/2000/svg";
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", "14");
        s.setAttribute("height", "14");
        s.setAttribute("viewBox", "0 0 14 14");
        s.setAttribute("aria-hidden", "true");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d);
        p.setAttribute("fill", "none");
        p.setAttribute("stroke", "currentColor");
        p.setAttribute("stroke-width", "1.2");
        p.setAttribute("stroke-linecap", "round");
        s.appendChild(p);
        return s;
    }

    // A part shown while a member holds, as BoolToVisibilityConverter
    // collapses it.
    function tfShows(v, obj, prop, node) {
        function shown() { node.hidden = obj[prop] !== true; }
        shown();
        v.ed.watch(obj, prop, shown);
    }

    // A field row (202-261) in the heads' columns: its name, enabled for a
    // variable, what it reads into, the offset and the type for a binary
    // format or the key across both for a JSON one, the scale, Min and
    // Max, the last two enabled for a variable, and its remove.
    function tfFieldRow(v, field) {
        var b = tfBind(v, field);
        var r = S.h("div", "tf-cols tf-row");
        var name = textField(b, "Name", W.Telemetry_Formats_ColName, {});
        name.classList.add("tf-cell", "tf-c-name");
        var target = tfSelect(v, field, "Target", tfChoices("Targets"), W.Telemetry_Formats_ColTarget);
        target.classList.add("tf-c-target");
        var offset = numberBox(b, "Offset", W.Telemetry_Formats_ColOffset, { min: 0, max: 65506 });
        offset.classList.add("tf-number", "tf-c-offset");
        // The list hides behind the box that is drawn for it, so the two come
        // and go in a part of their own.
        var type = S.h("div", "tf-c-type");
        type.appendChild(tfSelect(v, field, "Type", tfChoices("Types"), W.Telemetry_Formats_ColType));
        var key = textField(b, "Key", W.Telemetry_Formats_ColKey, {});
        key.classList.add("tf-cell", "tf-c-key");
        var scale = tfDouble(v, field, "Scale", W.Telemetry_Formats_ColScale);
        scale.classList.add("tf-c-scale");
        var min = tfDouble(v, field, "Min", W.Telemetry_Formats_ColMin);
        min.classList.add("tf-c-min");
        var max = tfDouble(v, field, "Max", W.Telemetry_Formats_ColMax);
        max.classList.add("tf-c-max");
        var remove = S.h("button", "ui-button quiet-reset tf-remove");
        remove.type = "button";
        remove.title = W.Telemetry_Formats_RemoveField;
        remove.setAttribute("aria-label", W.Telemetry_Formats_RemoveField);
        remove.appendChild(tfStroke("M 3.5,3.5 L 10.5,10.5 M 10.5,3.5 L 3.5,10.5"));
        remove.addEventListener("click", function () { tfCall(v, "RemoveFieldButton_Click", field); });
        [name, target, offset, type, key, scale, min, max, remove].forEach(function (x) { r.appendChild(x); });
        tfShows(v, field, "IsBinary", offset);
        tfShows(v, field, "IsBinary", type);
        tfShows(v, field, "IsJson", key);
        function variable() {
            var on = field.IsVariable === true;
            name.disabled = min.disabled = max.disabled = !on;
        }
        variable();
        v.ed.watch(field, "IsVariable", variable);
        return r;
    }

    // The editor (106-330) for the picked format, drawn again when another
    // is picked. Hidden keeps its room while no format is picked (42).
    function tfEditor(v) {
        var Kit = window.BoxPadKit, d = v.obj;
        if (v.ed) v.ed.close();
        v.ed = new Kit.Source();
        v.editor.textContent = "";
        v.editor.classList.toggle("tf-hidden", d.EditorScrollVisible !== true);
        var fmt = known(d.EditorPanelDataContext);
        if (!fmt) return;
        var b = tfBind(v, fmt);

        // Name (109-115): a row 42 tall at the least, the box taking the
        // rest of it.
        var nameRow = Kit.settingRow({ minHeight: 42 });
        var name = textField(b, "Name", W.Telemetry_Formats_Name, {});
        name.classList.add("tf-fill");
        name.setAttribute("data-fills", "");
        nameRow.add(S.h("div", "tf-label", W.Telemetry_Formats_Name), name);
        v.editor.appendChild(nameRow);

        // What the packets are (117-148): Packets, and Length and Byte
        // Order for a binary format, each with its label, on lines 42 tall
        // at the least that wrap, 22 apart.
        var line = S.h("div", "tf-line");
        var kindPart = S.h("div", "tf-part");
        kindPart.appendChild(S.h("div", "tf-label", W.Telemetry_Formats_Kind));
        kindPart.appendChild(tfSelect(v, fmt, "Kind", tfChoices("Kinds"), W.Telemetry_Formats_Kind));
        var lengthPart = S.h("div", "tf-part");
        lengthPart.appendChild(S.h("div", "tf-inline", W.Telemetry_Formats_Length));
        var length = numberBox(b, "Length", W.Telemetry_Formats_Length, { min: 0, max: 65507, tip: W.Telemetry_Formats_Length_Tooltip });
        length.classList.add("tf-number", "tf-w90");
        lengthPart.appendChild(length);
        var orderPart = S.h("div", "tf-part");
        orderPart.appendChild(S.h("div", "tf-inline", W.Telemetry_Formats_ByteOrder));
        orderPart.appendChild(tfSelect(v, fmt, "BigEndian", tfChoices("ByteOrders"), W.Telemetry_Formats_ByteOrder,
            W.Telemetry_Formats_ByteOrder_Tooltip));
        [kindPart, lengthPart, orderPart].forEach(function (x) { line.appendChild(x); });
        tfShows(v, fmt, "IsBinary", lengthPart);
        tfShows(v, fmt, "IsBinary", orderPart);
        v.editor.appendChild(line);

        // Fields (152-155), DialogHead3 14 under the line, with what a field
        // reads as its tooltip, and the column heads 8 under it in the rows'
        // columns (160-197): Offset and Type for a binary format, JSON Key
        // across both for a JSON one.
        var head = S.h("div", "pr-dlg-head3 tf-head", W.Telemetry_Formats_Fields);
        head.title = W.Telemetry_Formats_FieldsHint;
        head.setAttribute("role", "heading");
        head.setAttribute("aria-level", "2");
        v.editor.appendChild(head);
        var heads = S.h("div", "tf-cols tf-heads");
        [["tf-c-name", W.Telemetry_Formats_ColName], ["tf-c-target", W.Telemetry_Formats_ColTarget],
         ["tf-c-offset", W.Telemetry_Formats_ColOffset, "IsBinary"], ["tf-c-type", W.Telemetry_Formats_ColType, "IsBinary"],
         ["tf-c-key", W.Telemetry_Formats_ColKey, "IsJson"], ["tf-c-scale", W.Telemetry_Formats_ColScale],
         ["tf-c-min", W.Telemetry_Formats_ColMin], ["tf-c-max", W.Telemetry_Formats_ColMax]].forEach(function (c) {
            var t = S.h("div", "tf-subhead " + c[0], c[1]);
            heads.appendChild(t);
            if (c[2]) tfShows(v, fmt, c[2], t);
        });
        v.editor.appendChild(heads);
        var rows = S.h("div", "tf-rows");
        v.editor.appendChild(rows);
        function rowsShown() {
            rows.textContent = "";
            list(fmt.Fields).filter(known).forEach(function (f) { rows.appendChild(tfFieldRow(v, f)); });
            if (v.live && UI && UI.upgrade) UI.upgrade(rows);
        }
        rowsShown();
        v.ed.watch(fmt, "Fields", rowsShown);

        // Add Field (269-280): the quiet button 8 under the rows, pulled 16
        // left so its plus stands on the column's edge.
        var addField = S.h("button", "ui-button tf-quiet tf-add-field");
        addField.type = "button";
        addField.setAttribute("aria-label", W.Telemetry_Formats_AddField);
        addField.appendChild(tfStroke("M 7,2.9 L 7,11.1 M 2.9,7 L 11.1,7"));
        addField.appendChild(S.h("span", null, W.Telemetry_Formats_AddField));
        addField.addEventListener("click", function () { tfCall(v, "AddFieldButton_Click"); });
        v.editor.appendChild(addField);

        // More (285-328), 14 under Add Field: Required Key for a JSON
        // format, and the gear values, Reverse and Neutral live while Gear
        // Values is on. It opens by itself for a format that uses either
        // (47), and its opening goes to the box as FormatMoreIsExpanded.
        var Win = window.BoxDialogWindow;
        var more = Win.moreRow(v.editor, { id: "tf-more", header: W.Common_More, hint: W.Telemetry_Formats_More,
            expanded: d.FormatMoreIsExpanded === true });
        more.node.classList.add("tf-more");
        more.toggle.addEventListener("click", function () {
            v.ed.set(d, "FormatMoreIsExpanded", more.node.classList.contains("expanded"));
        });
        v.ed.watch(d, "FormatMoreIsExpanded", function () { more.expand(d.FormatMoreIsExpanded === true); });
        var keyRow = Kit.settingRow({ minHeight: 42 });
        var keyLabel = S.h("div", "tf-label", W.Telemetry_Formats_Key);
        keyLabel.title = W.Telemetry_Formats_Key_Tooltip;
        var key = textField(b, "Key", W.Telemetry_Formats_Key, { tip: W.Telemetry_Formats_Key_Tooltip });
        key.classList.add("tf-fill");
        key.setAttribute("data-fills", "");
        keyRow.add(keyLabel, key);
        tfShows(v, fmt, "IsJson", keyRow);
        more.site.appendChild(keyRow);
        var gear = S.h("div", "tf-line");
        var gearPart = S.h("div", "tf-part");
        var gearLabel = S.h("div", "tf-label", W.Telemetry_Formats_GearValues);
        gearLabel.title = W.Telemetry_Formats_GearValues_Tooltip;
        gearPart.appendChild(gearLabel);
        gearPart.appendChild(Kit.switchCheck(v.ed, fmt, "UseGearValues", W.Telemetry_Formats_GearValues,
            W.Telemetry_Formats_GearValues_Tooltip));
        gear.appendChild(gearPart);
        var gearBoxes = [["GearReverse", W.Telemetry_Formats_GearReverse], ["GearNeutral", W.Telemetry_Formats_GearNeutral]].map(function (g) {
            var part = S.h("div", "tf-part");
            part.appendChild(S.h("div", "tf-inline", g[1]));
            var box = numberBox(b, g[0], g[1], { min: -1000, max: 1000 });
            box.classList.add("tf-number", "tf-w90");
            part.appendChild(box);
            gear.appendChild(part);
            return box;
        });
        function gearLive() {
            var on = fmt.UseGearValues === true;
            gearBoxes.forEach(function (x) { x.setEnabled(on); });
        }
        gearLive();
        v.ed.watch(fmt, "UseGearValues", gearLive);
        more.site.appendChild(gear);
        if (v.live && UI && UI.upgrade) UI.upgrade(v.editor);
    }

    // The list's one stop for Tab (TabNavigation Once, wpf ListBox.cs 62):
    // the picked row, the first while none is picked.
    function tfStop(v) {
        var stop = UI.listStop(v.rows, v.obj.FormatListSelectedIndex);
        v.rows.forEach(function (r, i) { r.tabIndex = i === stop ? 0 : -1; });
    }

    // Picks the format at a place in the list, as a press or a key picks
    // the row (57-58), and gives its row the focus.
    function tfPick(v, at) {
        if (at < 0 || at >= v.rows.length) return;
        v.rows[at].focus({ preventScroll: true });
        if (v.obj.FormatListSelectedIndex !== at) v.src.set(v.obj, "FormatListSelectedIndex", at);
    }

    // The formats (75-88): PartList's rows, each read by its name and cut
    // short with an ellipsis, 4 apart, the picked one on the ember fill.
    // A press picks a row, and the arrow keys move the pick (wpf ListBox.cs
    // 342-389). Home, End, Page Up, Page Down and the text search are the
    // shared list's (controls/controls.js, listKeys). PartList has no scroll
    // view of its own (App.xaml 998-1010), so a page is the whole list.
    // TelemetryFormatEdit has no words of its own, so the search reads the
    // name of its type on every row.
    function tfRows(v) {
        if (v.ls) v.ls.close();
        v.ls = new window.BoxPadKit.Source();
        v.list.textContent = "";
        v.rows = list(v.obj.FormatListItems).filter(known).map(function (f, i) {
            var r = S.h("div", "tf-item");
            r.setAttribute("role", "option");
            var t = S.h("span", "tf-item-name");
            r.appendChild(t);
            function named() {
                t.textContent = str(f.Name);
                r.setAttribute("aria-label", str(f.Name));
            }
            named();
            v.ls.watch(f, "Name", named);
            r.addEventListener("mousedown", function (e) {
                if (e.button !== 0) return;
                e.preventDefault();
                tfPick(v, i);
            });
            r.addEventListener("focus", function () { r.classList.toggle("kb", v.src.keyboardLast()); });
            r.addEventListener("blur", function () { r.classList.remove("kb"); });
            v.list.appendChild(r);
            return r;
        });
        tfPicked(v);
    }

    function tfPicked(v) {
        var at = v.obj.FormatListSelectedIndex;
        v.rows.forEach(function (r, i) {
            r.classList.toggle("picked", i === at);
            r.setAttribute("aria-selected", i === at ? "true" : "false");
        });
        tfStop(v);
    }

    function tfListKeys(v) {
        UI.listKeys(v.list, {
            whole: true,
            rows: function () { return v.rows; },
            words: function () { return "PadForge.ViewModels.TelemetryFormatEdit"; },
            go: function (i, e) {
                if (e.ctrlKey) v.rows[i].focus({ preventScroll: true });
                else tfPick(v, i);
            }
        });
        v.src.listen(v.list, "keydown", function (e) {
            if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
            var i = v.rows.indexOf(e.target), to = -1;
            if (i < 0) return;
            if (e.key === "ArrowDown") to = Math.min(i + 1, v.rows.length - 1);
            else if (e.key === "ArrowUp") to = Math.max(i - 1, 0);
            else return;
            e.preventDefault();
            tfPick(v, to);
        });
    }

    // The window: the formats' column 230 wide with Add, Duplicate and
    // Delete under the list (70-104), 20 before the editor's column
    // (106-330), and the foot (51-61): the first problem that stops a save,
    // in the wait color, taking the room the buttons leave, then Cancel and
    // Save, the default, so Enter saves. Save first takes the focus, which
    // sends the text a box still holds, as 143-153 push it.
    function openTf(d, before) {
        var Win = window.BoxDialogWindow;
        var v = tfShown = Win.view(d, before);
        v.rows = [];
        v.ed = null;
        v.ls = null;
        v.src.keyboardLast();
        Win.frame(v, W.Telemetry_Formats_Title, { id: "tf-dlg", wide: true, cls: "tf-dialog" });
        Win.subtitle(v, W.Telemetry_Formats_Description);
        var body = S.h("div", "tf-body");
        var left = S.h("div", "tf-column");
        left.setAttribute("data-ui", "ScrollViewer");
        v.list = S.h("div", "tf-list");
        v.list.setAttribute("role", "listbox");
        v.list.setAttribute("aria-label", W.Telemetry_Formats_Title);
        left.appendChild(v.list);
        var buttons = S.h("div", "tf-buttons");
        var add = S.h("button", "ui-button tf-add", W.Common_Add);
        add.type = "button";
        add.setAttribute("aria-label", W.Telemetry_Formats_Add);
        add.addEventListener("click", function () { tfCall(v, "AddFormatButton_Click"); });
        var duplicate = S.h("button", "ui-button tf-quiet tf-small", W.Common_Duplicate);
        duplicate.type = "button";
        duplicate.addEventListener("click", function () { tfCall(v, "DuplicateFormatButton_Click"); });
        var del = S.h("button", "ui-button tf-quiet tf-small danger", W.Common_Delete);
        del.type = "button";
        del.addEventListener("click", function () { tfCall(v, "DeleteFormatButton_Click"); });
        [add, duplicate, del].forEach(function (x) { buttons.appendChild(x); });
        left.appendChild(buttons);
        v.editor = S.h("div", "tf-column tf-editor");
        v.editor.setAttribute("data-ui", "ScrollViewer");
        body.appendChild(left);
        body.appendChild(v.editor);
        v.body.appendChild(body);
        function enabled() {
            duplicate.disabled = d.DuplicateFormatButtonIsEnabled !== true;
            del.disabled = d.DeleteFormatButtonIsEnabled !== true;
        }
        enabled();
        v.src.watch(d, ["DuplicateFormatButtonIsEnabled", "DeleteFormatButtonIsEnabled"], enabled);
        tfRows(v);
        v.src.watch(d, "FormatListItems", function () { tfRows(v); });
        v.src.watch(d, "FormatListSelectedIndex", function () { tfPicked(v); });
        tfListKeys(v);
        tfEditor(v);
        v.src.watch(d, "EditorPanelDataContext", function () { tfEditor(v); });
        v.src.watch(d, "EditorScrollVisible", function () { v.editor.classList.toggle("tf-hidden", d.EditorScrollVisible !== true); });

        var problem = S.h("div", "tf-problem");
        problem.setAttribute("aria-live", "polite");
        function problemShown() { problem.textContent = str(d.ProblemTextText); }
        problemShown();
        v.src.watch(d, "ProblemTextText", problemShown);
        var cancel = S.h("button", "ui-button pr-dlg-button", W.Common_Cancel);
        cancel.type = "button";
        cancel.addEventListener("click", function () { v.cancel(); });
        var save = S.h("button", "ui-button ember-primary pr-dlg-button", W.Common_Save);
        save.type = "button";
        save.addEventListener("click", function () { v.enter(); });
        [problem, cancel, save].forEach(function (x) { v.foot.appendChild(x); });
        v.cancel = function () { tfCall(v, "CancelButton_Click"); };
        v.enter = function () {
            if (document.activeElement !== save) save.focus({ preventScroll: true });
            tfCall(v, "SaveButton_Click");
        };
        Win.mount(v);
        Win.run(v);
        // The first part that takes the focus gets it (InitialFocus.First,
        // 63): the list's stop, or Add with no format.
        var first = v.rows.filter(function (r) { return r.tabIndex === 0; })[0] || add;
        first.focus({ preventScroll: true });
    }

    function closeTf(restore) {
        var v = tfShown;
        if (!v) return;
        tfShown = null;
        if (v.ed) v.ed.close();
        if (v.ls) v.ls.close();
        window.BoxDialogWindow.unmount(v, restore);
    }

    // -- Choose What It Shows --
    // PadForge's KeyboardScreenDialog (Views/KeyboardScreenDialog.xaml and
    // .xaml.cs), which a keyboard screen's row opens through MainWindow's
    // ConfigureKeyboardScreen and a Screen Overlay's Choose through
    // ConfigureScreenOverlay, both by ConfigureScreen
    // (MainWindow.KeyboardScreens.cs 63-76 and 100-110). The box
    // runs the dialog's own lines and holds it as the settings'
    // KeyboardScreenDialog until it closes (model/KeyboardScreens.cs). The
    // page draws the dialog from the members the box sends and sends each
    // press as a call. An overlay's preview is its own view in PadForge
    // (60-61). The box draws that view and sends it as a picture too.
    // BoxDialogWindow (pages/profiles.js) draws the window, 700 wide with
    // no X (10).

    // The dialog drawn now, or null.
    var ksShown = null;

    // A call on the dialog, while it is the one drawn.
    function ksCall(v, name, arg) {
        if (ksShown === v) v.src.invoke(v.obj, name, arg);
    }

    // A picker over the box's items by their Name, bound by SelectedIndex
    // (71-73 and 100-103), which the box takes as the list's pick.
    function ksSelect(v, itemsProp, indexProp, label) {
        var d = v.obj, select = S.h("select", "ks-select");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", label);
        function pick() {
            select.selectedIndex = typeof d[indexProp] === "number" ? d[indexProp] : -1;
            if (UI && UI.refresh) UI.refresh(select);
        }
        function fill() {
            select.textContent = "";
            list(d[itemsProp]).forEach(function (it, i) {
                var o = S.h("option", null, str(it.Name));
                o.value = String(i);
                select.appendChild(o);
            });
            pick();
        }
        fill();
        select.addEventListener("change", function () {
            v.src.set(d, indexProp, Number(select.value));
            v.src.settle(d, indexProp, pick);
        });
        v.src.watch(d, itemsProp, fill);
        v.src.watch(d, indexProp, pick);
        return select;
    }

    // The window (44-135): the preview's frame, 300 by 190 with corners 8,
    // black inside an edge in the pill line, 20 before the column of rows,
    // with the screen as it will look in its middle. Show, the mode's
    // picker with its reset, then the hint 4 under it and 8 over what
    // follows. For Chosen Picture, Choose Picture with its reset, and with a
    // picture an overlay's zoom and the pan. For Profile Picture, the
    // profile's Choose Picture, and Remove Profile Picture while the profile
    // has one. The slot's row for an overlay's Lightbar. The foot holds
    // Cancel and Save, the default, so Enter saves.
    function openKs(d, before) {
        var Kit = window.BoxPadKit, Win = window.BoxDialogWindow;
        var v = ksShown = Win.view(d, before);
        v.cancel = function () { ksCall(v, "Cancel"); };
        // Enter leaves the box being typed in focused, and Save reads the
        // zoom's box and the pan's itself (ReadBoxes), so it sends them while
        // one of their rows shows. The box leaves out those that do not.
        v.enter = function () {
            ksCall(v, "SaveButton_Click", d.PanRowVisible === true || d.ZoomRowVisible === true ? boxTexts() : undefined);
        };
        Win.frame(v, str(d.Title), { id: "ks-dlg", cls: "ks-dialog" });
        Win.subtitle(v, W.KeyboardScreen_Subtitle);
        var body = S.h("div", "ks-body");
        // PreviewImage (58-59), at the size the box gives it
        // (KeyboardScreenDialog.xaml.cs 108-112): the whole screen, a
        // monochrome one's pixels square-edged.
        var frame = S.h("div", "ks-preview");
        var img = S.h("img", "ks-preview-image");
        img.alt = W.Pad_Tab_Preview;
        frame.appendChild(img);
        body.appendChild(frame);
        function previewed() {
            var png = str(d.PreviewPng);
            img.hidden = !png;
            img.style.width = (Number(d.PreviewImageWidth) || 0) + "px";
            img.style.height = (Number(d.PreviewImageHeight) || 0) + "px";
            img.classList.toggle("ks-sharp", d.PreviewImageSharp === true);
            if (png && img.getAttribute("src") !== png) img.src = png;
        }
        previewed();
        v.src.watch(d, ["PreviewPng", "PreviewImageWidth", "PreviewImageHeight", "PreviewImageSharp"], previewed);
        var col = S.h("div", "ks-column");
        var modeRow = Kit.settingRow({ minHeight: 44 });
        var mode = ksSelect(v, "ModeBoxItems", "ModeBoxSelectedIndex", W.DreamcastScreen_Mode_Label);
        modeRow.add(S.h("div", "ks-label", W.DreamcastScreen_Mode_Label), mode,
            Kit.settingReset(v.src, d, "ResetMode_Click", W.DreamcastScreen_Mode_Label));
        col.appendChild(modeRow);
        var hint = S.h("div", "ks-hint");
        hint.setAttribute("aria-live", "polite");
        col.appendChild(hint);
        function hinted() { hint.textContent = str(d.HintTextText); }
        hinted();
        v.src.watch(d, "HintTextText", hinted);

        // Choose Picture and the profile's: the computer's file picker for
        // the kinds the dialog's file dialog offers first (PickPicture,
        // 227), the file posted, and the Click sent with its token, as the
        // Dreamcast Screen dialog's are (pages/devices-bliss.js). A file
        // that holds no picture brings PadForge's notice up over the dialog
        // (233).
        var posting = false;
        function choose(b, name) {
            b.type = "button";
            b.addEventListener("click", function () {
                var files = window.BoxBlissBox;
                if (posting || !files) return;
                files.pickFile(W.KeyboardScreen_PictureFilter, false, function (picked) {
                    if (!picked.length || ksShown !== v) return;
                    posting = true;
                    files.postFiles(picked, str(d.Title)).then(function (tokens) {
                        posting = false;
                        if (tokens.length) ksCall(v, name, { tokens: tokens });
                    });
                });
            });
        }
        var pictureRow = Kit.settingRow({ minHeight: 44 });
        var choosePicture = S.h("button", "ui-button ks-button", W.DreamcastScreen_ChoosePicture);
        choose(choosePicture, "ChoosePicture_Click");
        pictureRow.add(choosePicture, Kit.settingReset(v.src, d, "ResetPicture_Click", W.DreamcastScreen_Mode_Picture));
        col.appendChild(pictureRow);
        function pictureShown() { pictureRow.hidden = d.PictureRowVisible !== true; }
        pictureShown();
        v.src.watch(d, "PictureRowVisible", pictureShown);

        // The profile's own picture (85-92): its button names the profile,
        // 330 wide at the most, cut short with its tooltip whole.
        var profile = S.h("div", "ks-profile");
        var chooseProfile = S.h("button", "ui-button ks-button ks-choose-profile");
        var chooseWords = S.h("span", "ks-choose-words");
        chooseProfile.appendChild(chooseWords);
        choose(chooseProfile, "ChooseProfilePicture_Click");
        profile.appendChild(chooseProfile);
        var remove = S.h("button", "ui-button ks-button", W.DreamcastScreen_RemoveProfilePicture);
        remove.type = "button";
        remove.addEventListener("click", function () { ksCall(v, "RemoveProfilePicture_Click"); });
        profile.appendChild(remove);
        col.appendChild(profile);
        function profiled() {
            profile.hidden = d.ProfilePicturePanelVisible !== true;
            chooseWords.textContent = str(d.ChooseProfilePictureText);
            chooseProfile.title = str(d.ChooseProfilePictureText);
            remove.hidden = d.RemoveProfilePictureButtonVisible !== true;
        }
        profiled();
        v.src.watch(d, ["ProfilePicturePanelVisible", "ChooseProfilePictureText", "RemoveProfilePictureButtonVisible"], profiled);
        var slotRow = Kit.settingRow({ minHeight: 44 });
        slotRow.add(S.h("div", "ks-label", W.Dashboard_Slot), ksSelect(v, "LightbarSlotBoxItems", "LightbarSlotBoxSelectedIndex", W.Dashboard_Slot),
            Kit.settingReset(v.src, d, "ResetLightbarSlot_Click", W.Dashboard_Slot));
        col.appendChild(slotRow);
        function slotShown() { slotRow.hidden = d.LightbarSlotRowVisible !== true; }
        slotShown();
        v.src.watch(d, "LightbarSlotRowVisible", slotShown);

        // The zoom, which makes an overlay's picture larger than its window
        // (108-116): a box as the pan's, its percent and the reset. Then
        // where the screen's window sits on a picture larger than the
        // screen, in the picture's pixels (117-132): Pan, then X at the end
        // of the label's column and Y, each before a box 72 wide with its
        // digits at the right, and the reset. Leaving a box sends them all
        // (PanBox_LostFocus and ZoomBox_LostFocus), and each shows what the
        // box holds then.
        var zoomRow = Kit.settingRow({ minHeight: 44 });
        var panRow = Kit.settingRow({ minHeight: 44 });
        function panBox(prop, label, left) {
            var input = Kit.keyboardRing(v.src, S.h("input", "text-box ks-number"));
            input.type = "text";
            input.spellcheck = false;
            input.autocomplete = "off";
            input.setAttribute("data-number", "");
            input.setAttribute("aria-label", label);
            function shown() { if (document.activeElement !== input) input.value = str(d[prop]); }
            input.addEventListener("blur", function () {
                ksCall(v, left || "PanBox_LostFocus", boxTexts());
                v.src.settle(d, prop, shown);
            });
            shown();
            v.src.watch(d, prop, shown);
            return input;
        }
        var zoom = panBox("ZoomBoxText", W.KeyboardScreen_Zoom_Label, "ZoomBox_LostFocus");
        var panX = panBox("PanXBoxText", W.KeyboardScreen_PanX), panY = panBox("PanYBoxText", W.KeyboardScreen_PanY);
        function boxTexts() { return { zoom: zoom.value, x: panX.value, y: panY.value }; }
        zoomRow.add(S.h("div", "ks-label", W.KeyboardScreen_Zoom_Label), zoom, S.h("span", "ks-unit", "%"),
            Kit.settingReset(v.src, d, "ResetZoom_Click", W.KeyboardScreen_Zoom_Label));
        col.appendChild(zoomRow);
        function zoomShown() { zoomRow.hidden = d.ZoomRowVisible !== true; }
        zoomShown();
        v.src.watch(d, "ZoomRowVisible", zoomShown);
        panRow.add(S.h("div", "ks-label ks-pan-label", W.KeyboardScreen_Pan_Label), S.h("span", "ks-pan-axis ks-pan-x", "X"), panX,
            S.h("span", "ks-pan-axis ks-pan-y", "Y"), panY,
            Kit.settingReset(v.src, d, "ResetPan_Click", W.KeyboardScreen_Pan_Label));
        col.appendChild(panRow);
        function panShown() { panRow.hidden = d.PanRowVisible !== true; }
        panShown();
        v.src.watch(d, "PanRowVisible", panShown);
        body.appendChild(col);
        v.body.appendChild(body);
        var cancel = S.h("button", "ui-button pr-dlg-button", W.Common_Cancel);
        cancel.type = "button";
        cancel.addEventListener("click", function () { v.cancel(); });
        var save = S.h("button", "ui-button ember-primary pr-dlg-button", W.Common_Save);
        save.type = "button";
        save.addEventListener("click", function () { v.enter(); });
        v.foot.appendChild(cancel);
        v.foot.appendChild(save);
        Win.mount(v);
        Win.run(v);
        // The first part that takes the focus gets it (InitialFocus.First,
        // 44): the mode's picker, the shared ComboBox's button.
        var first = modeRow.querySelector(".ui-combo") || mode;
        first.focus({ preventScroll: true });
    }

    function closeKs(restore) {
        var v = ksShown;
        if (!v) return;
        ksShown = null;
        window.BoxDialogWindow.unmount(v, restore);
    }

    // The dialog the settings hold (root.Main.Settings), from each graph on,
    // as pages/pad-presets.js follows Controller Presets.
    function followSettingsDialog() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, mainSrc = null, setSrc = null;
        M.onGraph(function (root) {
            [rootSrc, mainSrc, setSrc].forEach(function (s) { if (s) s.close(); });
            mainSrc = setSrc = null;
            closeKs(false);
            var Kit = window.BoxPadKit;
            if (!Kit || !window.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var settings = null;
            function sync() {
                var d = settings ? known(settings.KeyboardScreenDialog) : null;
                if (ksShown ? ksShown.obj === d : !d) return;
                var before = ksShown ? ksShown.before : document.activeElement;
                closeKs(!d);
                if (d) openKs(d, before);
            }
            function followSettings(main) {
                if (setSrc) setSrc.close();
                setSrc = new Kit.Source();
                settings = main ? known(main.Settings) : null;
                if (settings) setSrc.watch(settings, "KeyboardScreenDialog", sync);
                sync();
            }
            function followMain() {
                if (mainSrc) mainSrc.close();
                mainSrc = new Kit.Source();
                var main = known(root.Main);
                if (main) mainSrc.watch(main, "Settings", function () { followSettings(main); });
                followSettings(main);
            }
            rootSrc.watch(root, "Main", followMain);
            followMain();
        });
    }

    // A TextBox as the boards draw one (ExtraField, 172-180), whose text
    // goes to the box o.delay after the last key (Delay=1000, 1256), with
    // its placeholder and tooltip. o: { placeholder, tip, delay }.
    function textField(m, prop, label, o) {
        var input = m.kit.keyboardRing(m.src, S.h("input", "text-box ex-field"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", label);
        if (o.placeholder) input.placeholder = o.placeholder;
        if (o.tip) input.title = o.tip;
        var sent = [], timer = 0;
        function write() {
            window.clearTimeout(timer);
            timer = 0;
            if (input.value !== str(m.vm[prop])) {
                sent.push(input.value);
                m.src.set(m.vm, prop, input.value);
            }
        }
        input.addEventListener("input", function () {
            window.clearTimeout(timer);
            timer = window.setTimeout(write, o.delay || 0);
        });
        function shown() { if (document.activeElement !== input) input.value = str(m.vm[prop]); }
        m.src.watch(m.vm, prop, function (now) { if (!ours(sent, now)) shown(); });
        shown();
        return input;
    }

    // The shared CheckBox (controls/controls.js, kinds.CheckBox) over a
    // member of the Dashboard, with its words.
    function checkBox(m, prop, words) {
        var lab = S.h("label", "ui-check ex-check");
        lab.setAttribute("data-ui", "CheckBox");
        var input = document.createElement("input");
        input.type = "checkbox";
        lab.appendChild(input);
        lab.appendChild(S.h("span", "ui-check-text", words));
        function checked(on) {
            input.checked = on === true;
            if (UI && UI.refresh) UI.refresh(input);
        }
        checked(m.vm[prop]);
        input.addEventListener("change", function () {
            m.src.set(m.vm, prop, input.checked);
            m.src.settle(m.vm, prop, checked);
        });
        m.src.watch(m.vm, prop, checked);
        lab.setEnabled = function (on) {
            input.disabled = !on;
            lab.classList.toggle("disabled", !on);
        };
        return lab;
    }

    // -- Remote Link's page (1357-1622) --
    // Remote Link's model is the Settings view model (DashboardViewModel.cs
    // 1473), which the page has as the main view model's Settings.

    function remoteLinkPage(m, x) {
        var kit = m.kit, rl = model().root().Main.Settings;
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(crumb(m, W.Dashboard_RemoteLink));
        page.appendChild(pageHead(m, x, W.Dashboard_RemoteLinkDescription));

        // Serving or not, and why not (1394-1405): ExtraStatusCard with the
        // flame 14 before the status (statusCard).
        page.appendChild(statusCard(m, "EnableRemoteLink", "IsRemoteLinkRunning", "RemoteLinkStatus"));

        page.appendChild(pairedCard(m, rl));
        page.appendChild(pairCard(m, rl));

        // More (1569-1618).
        var folds = S.h("div", "fold-list ex-folds");
        var more = kit.moreRow("Extras.RemoteLink.More", W.Common_More, W.Extras_More_RemoteLink);
        more.classList.add("more-card-row", "ex-more");
        remoteMore(m, rl, more.body);
        folds.appendChild(more);
        page.appendChild(folds);
        // ExtraNote under it (1620).
        page.appendChild(S.h("div", "ex-small ex-note", W.Dashboard_RemoteLinkFooter));
        return page;
    }

    // Paired PCs (1409-1521): the title with Revoke All at its end while a
    // PC is paired, the line that none is, and a PC to a line under a
    // hairline but the first.
    function pairedCard(m, rl) {
        var kit = m.kit;
        var card = S.h("div", "card-border ex-card ex-paired");
        var head = S.h("div", "ex-card-head");
        var title = S.h("h2", "ex-card-title", W.RemoteLink_PairedPeers);
        title.title = W.RemoteLink_PairedPeersDescription;
        head.appendChild(title);
        var all = S.h("button", "ui-button quiet-reset reset-all", W.RemoteLink_RevokeAll);
        all.type = "button";
        kit.commandButton(m.src, all, rl, "RevokeAllPeersCommand");
        head.appendChild(all);
        card.appendChild(head);
        var none = S.h("div", "ex-status-text ex-none", W.Extras_RemoteLink_NoPaired);
        card.appendChild(none);
        var rows = S.h("div", "ex-peers");
        card.appendChild(rows);
        // A row stays while the box keeps its PC's object, with what is being
        // typed into its name (RefreshTrustedPeers, SettingsViewModel.cs
        // 529-544 at 87cb34a07). A row that goes writes nothing more, since the
        // box has let go of its object by then. The rows that go leave before
        // the others are placed: one that is moved loses the focus.
        var made = new Map();
        function ownRow(p) {
            var own = Object.create(m);
            own.src = new kit.Source();
            return { el: pairedRow(own, p), src: own.src };
        }
        m.src.offs.push(function () { made.forEach(function (row) { row.src.close(); }); });
        function update() {
            var peers = list(rl.TrustedPeers), here = new Map();
            peers.forEach(function (p) { here.set(p, made.get(p) || ownRow(p)); });
            made.forEach(function (row, p) {
                if (here.has(p)) return;
                row.src.close();
                row.el.remove();
            });
            made = here;
            peers.forEach(function (p, i) {
                var el = here.get(p).el;
                el.classList.toggle("ex-rule", i > 0);
                if (rows.children[i] !== el) rows.insertBefore(el, rows.children[i] || null);
            });
            all.hidden = peers.length === 0;
            none.hidden = peers.length !== 0;
            rows.hidden = peers.length === 0;
            UI.upgrade(rows);
        }
        m.src.watch(rl, "TrustedPeers", update);
        update();
        return card;
    }

    // A paired PC (1455-1517): its flame, lit while it is connected, its name
    // typed over in place with its reset and its state under it, then
    // Pair / Connect while it can connect, Watch while it can show its screen,
    // Assign Shared Devices while it is online, Rename and Revoke, and its
    // switch for assignment changes. PadForge shows that screen in a window of
    // its own. Here a new tab does.
    function pairedRow(m, p) {
        var kit = m.kit;
        var row = S.h("div", "ex-peer");
        var line = S.h("div", "ex-peer-line");
        var flame = S.h("span", "ex-flame");
        flame.setAttribute("aria-hidden", "true");
        line.appendChild(flame);
        var who = S.h("div", "ex-peer-who");
        var nameLine = S.h("div", "ex-peer-name-line");
        var name = S.h("input", "text-box ex-peer-name");
        name.type = "text";
        name.maxLength = 40;
        name.setAttribute("aria-label", W.Macro_Name);
        nameLine.appendChild(name);
        nameLine.appendChild(kit.settingReset(m.src, p, "ResetSettingCommand", W.Macro_Name, "Name"));
        who.appendChild(nameLine);
        var state = S.h("div", "ex-peer-state");
        who.appendChild(state);
        line.appendChild(who);
        function button(cls, words, command) {
            var b = S.h("button", cls, words);
            b.type = "button";
            if (command) kit.commandButton(m.src, b, p, command);
            line.appendChild(b);
            return b;
        }
        var connect = button("ui-button ember-primary ex-peer-button", W.Dashboard_RemoteLinkConnectButton, "ConnectCommand");
        var play = (model().root() || {}).RemotePlay;
        var watch = button("ui-button ex-peer-button", str(play && play.Words.Watch));
        watch.title = str(play && play.Words.WatchTip);
        watch.setAttribute("aria-description", watch.title);
        watch.addEventListener("click", function () { window.open("/play?pc=" + encodeURIComponent(str(p.ShortId).toLowerCase()), "_blank"); });
        var assign = button("ui-button ex-peer-button", W.RemoteLink_AssignDevices, "AssignmentsCommand");
        // Rename puts the focus in the name with its text picked
        // (PeerRename_Click, ExtrasPage.xaml.cs 201-206).
        var rename = button("ui-button quiet ex-peer-button", W.Common_Rename);
        rename.addEventListener("click", function () { name.focus(); name.select(); });
        button("ui-button quiet ex-peer-button", W.RemoteLink_Revoke, "RevokeCommand");
        row.appendChild(line);
        var allow = m.kit.settingRow({ minHeight: 44 });
        allow.add(kit.rowLabel("ex-label", W.RemoteLink_AllowAssignments, W.RemoteLink_AssignmentPermissionDescription),
            kit.switchCheck(m.src, p, "AllowRemoteAssignments", W.RemoteLink_AllowAssignments, W.RemoteLink_AssignmentPermissionDescription),
            kit.settingReset(m.src, p, "ResetSettingCommand", W.RemoteLink_AllowAssignments, "AllowRemoteAssignments"));
        row.appendChild(allow);
        // The name is written when the focus leaves and on Enter, and Escape
        // brings back the PC's own (PeerName_KeyDown, ExtrasPage.xaml.cs
        // 623-636).
        function nameShown() { if (document.activeElement !== name) name.value = str(p.Name); }
        function commit() { if (name.value !== str(p.Name)) m.src.set(p, "Name", name.value); }
        name.addEventListener("blur", commit);
        name.addEventListener("keydown", function (e) {
            if (e.key === "Enter") { commit(); e.preventDefault(); }
            else if (e.key === "Escape") { name.value = str(p.Name); e.preventDefault(); e.stopPropagation(); }
        });
        function update() {
            var on = p.IsOnline === true;
            flame.textContent = "";
            flame.appendChild(Icons.flame(12, on ? "lit" : "cold", 1.2));
            state.textContent = str(p.StateText);
            who.title = str(p.HostName) + (p.FingerprintDisplay ? "  " + str(p.FingerprintDisplay) : "");
            connect.hidden = p.CanConnect !== true;
            watch.hidden = p.CanWatch !== true;
            watch.setAttribute("aria-label", watch.textContent + ", " + str(p.Name));
            assign.hidden = !on;
            nameShown();
        }
        m.src.watch(p, ["IsOnline", "StateText", "HostName", "FingerprintDisplay", "CanConnect", "CanWatch", "Name"], update);
        update();
        return row;
    }

    // Pair Another PC (1526-1567): the PCs nearby to pair with, each its
    // name over its address with its button, the line that none is, how
    // to pair, this PC's code with Copy while it has one, and the network's
    // warning.
    function pairCard(m, rl) {
        var vm = m.vm, kit = m.kit;
        var card = S.h("div", "card-border ex-card ex-pair");
        card.appendChild(S.h("h2", "ex-card-title ex-pair-title", W.Extras_RemoteLink_PairAnother));
        var near = S.h("div", "ex-nearby");
        card.appendChild(near);
        var none = S.h("div", "ex-status-text ex-none", W.Extras_RemoteLink_NoNearby);
        card.appendChild(none);
        card.appendChild(S.h("div", "ex-small ex-howto", W.Extras_RemoteLink_PairHowTo));
        var code = m.kit.settingRow({ minHeight: 44 });
        var codeText = S.h("span", "ex-address ex-code");
        var copy = S.h("button", "ui-button ex-copy", W.Common_Copy);
        copy.type = "button";
        copy.title = W.Dashboard_RemoteLinkMyCode_Hint;
        kit.commandButton(m.src, copy, vm, "CopyRemoteLinkCodeCommand");
        var slot = S.h("div", "ex-address-line ex-code-line");
        slot.setAttribute("data-fills", "");
        slot.appendChild(codeText);
        slot.appendChild(copy);
        code.add(kit.rowLabel("ex-label", W.Dashboard_RemoteLinkMyCode, W.Dashboard_RemoteLinkMyCode_Hint), slot);
        card.appendChild(code);
        var nat = warnLine();
        card.appendChild(nat);
        function nearShown() {
            near.textContent = "";
            list(rl.NearbyUnpaired).forEach(function (n) {
                var r = S.h("div", "ex-near");
                var who = S.h("div", "ex-near-who");
                who.appendChild(S.h("div", "ex-near-name", str(n.DisplayName)));
                who.appendChild(S.h("div", "ex-near-host", str(n.HostPort)));
                r.appendChild(who);
                var b = S.h("button", "ui-button ex-near-button", str(n.ButtonLabel));
                b.type = "button";
                kit.commandButton(m.src, b, n, "PairCommand");
                if (n.CanPair !== true) b.setEnabled(false);
                r.appendChild(b);
                near.appendChild(r);
            });
            var has = rl.HasNearbyUnpaired === true;
            near.hidden = !has;
            none.hidden = has;
        }
        m.src.watch(rl, ["NearbyUnpaired", "HasNearbyUnpaired"], nearShown);
        nearShown();
        function codeShown() {
            code.hidden = vm.HasRemoteLinkMyCode !== true;
            codeText.textContent = str(vm.RemoteLinkMyCode);
            nat.hidden = str(vm.RemoteLinkNatWarning) === "";
            nat.text.textContent = str(vm.RemoteLinkNatWarning);
        }
        m.src.watch(vm, ["HasRemoteLinkMyCode", "RemoteLinkMyCode", "RemoteLinkNatWarning"], codeShown);
        codeShown();
        return card;
    }

    // Under More (1574-1616): Auto-Reconnect, the port, the pairing
    // identity with its hint under it, and connect by address. PadForge's
    // address box shows an example address as its placeholder (1609), which
    // the page leaves out.
    function remoteMore(m, rl, into) {
        var vm = m.vm, kit = m.kit;
        var auto = row(m, W.RemoteLink_AutoReconnect);
        auto.add(kit.switchCheck(m.src, vm, "AutoReconnect", W.RemoteLink_AutoReconnect),
            reset(m, "AutoReconnect", W.RemoteLink_AutoReconnect));
        into.appendChild(auto);
        var port = row(m, W.Dashboard_RemoteLinkPort);
        var box = portBox(m, "RemoteLinkPort", W.Dashboard_RemoteLinkPort);
        box.classList.add("ex-narrow");
        port.add(box, commandReset(m, "ResetRemoteLinkPortCommand", W.Dashboard_RemoteLinkPort));
        into.appendChild(port);
        var ident = row(m, W.RemoteLink_IdentityTitle, W.RemoteLink_IdentityDescription);
        var modes = list(rl.IdentityProtectionModes).map(function (o, i) { return { text: str(o.Display), value: i }; });
        var combo = kit.comboBox(m.src, rl, "IdentityProtectionModeIndex", modes,
            { minWidth: 260, label: W.RemoteLink_IdentityTitle, byIndex: true });
        combo.title = W.RemoteLink_IdentityDescription;
        ident.add(combo, kit.settingReset(m.src, rl, "ResetSettingCommand", W.RemoteLink_IdentityTitle, "IdentityProtectionModeIndex"));
        into.appendChild(ident);
        // The hint under the picker (IdentityProtectionHint,
        // SettingsViewModel.cs 597-602). Secure's aside, which says the
        // identity works for every Windows account on the PC
        // (RemoteLink_IdentityHintSecure, Strings.resx 4477), is left out:
        // the box's key is readable by the box's own user alone
        // (model/engine-linux/DataProtection.cs).
        var hint = S.h("div", "ex-small ex-row-note");
        into.appendChild(hint);
        function hintShown() {
            var i = rl.IdentityProtectionModeIndex, t = str(rl.IdentityProtectionHint);
            hint.textContent = i === 1 || i === 2 ? t : BoxWords.withoutAside(t);
        }
        m.src.watch(rl, ["IdentityProtectionHint", "IdentityProtectionModeIndex"], hintShown);
        hintShown();
        var connect = row(m, W.Dashboard_RemoteLinkConnect);
        var slot = S.h("div", "ex-address-line ex-connect-host");
        slot.setAttribute("data-fills", "");
        var host = S.h("input", "text-box ex-field ex-host");
        host.type = "text";
        host.spellcheck = false;
        host.setAttribute("aria-label", W.Dashboard_RemoteLinkConnect);
        host.addEventListener("input", function () { m.src.set(vm, "RemoteLinkConnectHost", host.value); });
        slot.appendChild(host);
        var go = S.h("button", "ui-button ex-go", W.Dashboard_RemoteLinkConnectButton);
        go.type = "button";
        kit.commandButton(m.src, go, vm, "ConnectToPeerCommand");
        slot.appendChild(go);
        connect.add(slot);
        into.appendChild(connect);
        function hostShown() { if (document.activeElement !== host) host.value = str(vm.RemoteLinkConnectHost); }
        m.src.watch(vm, "RemoteLinkConnectHost", hostShown);
        hostShown();
    }

    // -- Motion Server's page (1623-1690) --

    function motionServerPage(m, x) {
        var kit = m.kit;
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(crumb(m, W.Dashboard_MotionServer));
        page.appendChild(pageHead(m, x, W.Extras_PageLine_MotionServer, W.Dashboard_DsuDescription));

        // Serving or not (1655-1671): ExtraStatusCard with the flame 14
        // before the status and 1 down at their top, and the hint 2 under
        // the status, with its tooltip (statusCard). PadForge's hint names
        // 127.0.0.1, the one address its server answers on
        // (DsuMotionServer.cs 154). The box's server answers on every
        // address (its copy of that line, model/lines.json), and the
        // emulator runs on the PC the page is read on, so the hint names the
        // box's address in 127.0.0.1's place, as the box puts Linux in
        // Windows' place in PadForge's words (model/PlatformWords.cs). Every
        // translation carries 127.0.0.1 as written. Some emulators take
        // numbers alone, so a page that was opened by the box's name asks the
        // box for them (SendAccessCode, model/PageServer.cs). The name stays
        // on the setup network, where the answer has it too.
        var serving = statusCard(m, "EnableDsuMotionServer", "IsDsuServerRunning", "DsuServerStatus",
            { hint: W.Extras_StatusHint_MotionServer.replace("127.0.0.1", location.hostname), hintTip: W.Dashboard_DsuFooter });
        page.appendChild(serving);
        if (!/^[\d.]+$/.test(location.hostname)) {
            fetch("/api/access-code", { credentials: "same-origin", cache: "no-store" }).then(function (a) {
                return a.ok ? a.json() : {};
            }).then(function (a) {
                var host = str(a.address) && new URL(a.address).hostname;
                if (host) serving.querySelector(".ex-status-hint").textContent = W.Extras_StatusHint_MotionServer.replace("127.0.0.1", host);
            }, function () { });
        }

        // More (1673-1688): the port, in ExtraPortBox at its own 96.
        var folds = S.h("div", "fold-list ex-folds");
        var more = kit.moreRow("Extras.MotionServer.More", W.Common_More, W.Dashboard_Port);
        more.classList.add("more-card-row", "ex-more");
        var port = row(m, W.Dashboard_MotionServerPort);
        var box = portBox(m, "DsuMotionServerPort", W.Dashboard_MotionServerPort);
        box.classList.add("ex-port");
        port.add(box, commandReset(m, "ResetDsuPortCommand", W.Dashboard_MotionServerPort));
        more.body.appendChild(port);
        folds.appendChild(more);
        page.appendChild(folds);
        return page;
    }

    // The parts an extra's page shares, for the pages drawn in files of their
    // own (pages/extras-automation.js, pages/extras-plugins.js,
    // pages/extras-magnifier.js, pages/extras-remoteplay.js,
    // pages/extras-onscreen.js, pages/extras-touch.js and
    // pages/extras-overlays.js).
    S.extrasParts = {
        crumb: crumb, pageHead: pageHead, statusCard: statusCard, row: row, reset: reset, open: open, badge: badge,
        linkNote: linkNote, checkBox: checkBox, waitsForPicture: waitsForPicture, onPicture: onPicture
    };

    // The page of an extra while it shows, for Search's landing
    // (shell/landing.js).
    window.padforge = window.padforge || {};
    window.padforge.extras = {
        page: function (key) {
            var p = mounted && mounted.pages && mounted.pages[key];
            return p && !p.hidden ? p : null;
        }
    };

    S.page("extras", {
        build: function (root) { mount(root); },
        show: function () {
            openAsked(mounted);
            tellShown(mounted);
        },
        hide: function () { tellShown(mounted); }
    });
    followDialogs();
    followSettingsDialog();
})();
